"""M2-WP03 browser replay: python tests/browser_register.py <evidence-dir>.

Uses installed Chrome and the local websockets Python package. No test data is
seeded into the application; each temporary Chrome profile is deleted at exit.
"""
import base64
import functools
import http.server
import json
import pathlib
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request

from websockets.sync.client import connect

ROOT = pathlib.Path(__file__).resolve().parents[1]
CHROME = pathlib.Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")
KEY = "videobelajar.demoAccount.v1"
OUTPUT = pathlib.Path(sys.argv[1]).resolve()
OUTPUT.mkdir(parents=True, exist_ok=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


class Browser:
    def __init__(self, profile):
        self.profile = profile
        active = profile / "DevToolsActivePort"
        active.unlink(missing_ok=True)
        self.process = subprocess.Popen([
            str(CHROME), "--headless=new", "--no-first-run", "--no-default-browser-check",
            "--remote-debugging-port=0", "--remote-allow-origins=http://localhost",
            f"--user-data-dir={profile}", "about:blank",
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            if active.exists():
                break
            time.sleep(.1)
        assert active.exists(), "Chrome did not expose DevTools"
        port = active.read_text().splitlines()[0]
        version = json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json/version"))
        self.version = version["Browser"]
        self.ws = connect(version["webSocketDebuggerUrl"], origin="http://localhost")
        self.seq = 0
        target = self.call("Target.createTarget", {"url": "about:blank"})["targetId"]
        self.session = self.call("Target.attachToTarget", {"targetId": target, "flatten": True})["sessionId"]
        self.call("Page.enable", session=True)
        self.call("Runtime.enable", session=True)

    def call(self, method, params=None, session=False):
        self.seq += 1
        message = {"id": self.seq, "method": method, "params": params or {}}
        if session:
            message["sessionId"] = self.session
        self.ws.send(json.dumps(message))
        while True:
            result = json.loads(self.ws.recv(timeout=15))
            if result.get("id") == self.seq:
                assert "error" not in result, result
                return result.get("result", {})

    def js(self, expression):
        result = self.call("Runtime.evaluate", {
            "expression": expression, "returnByValue": True, "awaitPromise": True,
        }, session=True)
        assert "exceptionDetails" not in result, result
        return result["result"].get("value")

    def goto(self, url):
        self.call("Page.navigate", {"url": url}, session=True)
        for _ in range(100):
            if self.js("document.readyState") == "complete":
                return
            time.sleep(.05)
        raise AssertionError(f"Page did not load: {url}")

    def viewport(self, width, height):
        self.call("Emulation.setDeviceMetricsOverride", {
            "width": width, "height": height, "deviceScaleFactor": 1, "mobile": False,
        }, session=True)

    def screenshot(self, filename):
        image = self.call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": True}, session=True)
        (OUTPUT / filename).write_bytes(base64.b64decode(image["data"]))

    def close(self):
        try:
            self.call("Browser.close")
        except Exception:
            pass
        self.ws.close()
        try:
            self.process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            self.process.terminate()
            self.process.wait(timeout=10)


def submit(browser, values, keyboard=False):
    script = """(() => {
      const values = VALUES;
      for (const [name, value] of Object.entries(values)) {
        const field = document.querySelector(`[name="${name}"]`);
        if (name === 'gender' && value === 'Lain') {
          field.add(new Option('Lain', 'Lain'));
        }
        field.value = value;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (!KEYBOARD) document.querySelector('#register-form').requestSubmit();
      else document.querySelector('.account-primary').focus();
    })()""".replace("VALUES", json.dumps(values))
    script = script.replace("KEYBOARD", "true" if keyboard else "false")
    browser.js(script)
    if keyboard:
        browser.call("Input.dispatchKeyEvent", {"type": "keyDown", "key": "Enter", "code": "Enter", "windowsVirtualKeyCode": 13, "text": "\r", "unmodifiedText": "\r"}, session=True)
        browser.call("Input.dispatchKeyEvent", {"type": "keyUp", "key": "Enter", "code": "Enter", "windowsVirtualKeyCode": 13}, session=True)
    return state(browser)


def state(browser):
    return browser.js("""(() => ({
      url: location.pathname,
      feedback: document.querySelector('#register-feedback').textContent,
      feedbackState: document.querySelector('#register-feedback').dataset.state || null,
      feedbackHidden: document.querySelector('#register-feedback').hidden,
      invalid: [...document.querySelectorAll('[aria-invalid="true"]')].map(x => x.name),
      record: localStorage.getItem('videobelajar.demoAccount.v1'),
      storageKeys: Object.keys(localStorage),
      requestUrls: performance.getEntriesByType('resource').map(x => new URL(x.name).pathname),
      scrollWidth: document.documentElement.scrollWidth,
      viewportWidth: innerWidth,
      genderOptions: [...document.querySelector('[name="gender"]').options].map(x => x.value),
      registerButtonType: document.querySelector('.account-primary').type,
      googleDeferred: document.querySelector('.account-google').getAttribute('aria-disabled'),
      focus: document.activeElement?.name || document.activeElement?.tagName,
    }))()""")


def expect_failure(browser, values, expected_field):
    browser.js("localStorage.clear()")
    result = submit(browser, values, keyboard=True)
    assert result["feedbackState"] == "error" and result["feedback"]
    assert result["invalid"] == [expected_field] and result["focus"] == expected_field
    assert result["record"] is None and result["storageKeys"] == []
    return result


def main():
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_port}"
    valid = {"name": "Demo Siswa", "email": "demo@example.test", "gender": "Wanita",
             "phone": "81234567890", "password": "demo-password", "passwordConfirmation": "demo-password"}
    observations = {"origin": origin, "browser": "Chrome headless", "scenarios": {}}
    with tempfile.TemporaryDirectory(prefix="m2-wp03-", ignore_cleanup_errors=True) as temp:
        profile1 = pathlib.Path(temp) / "context-one"
        browser = Browser(profile1)
        try:
            observations["browser"] = browser.version
            browser.viewport(1440, 900)
            browser.goto(origin + "/")
            browser.js("document.querySelector('.register-link').click()")
            for _ in range(100):
                if browser.js("location.pathname") == "/register/":
                    break
                time.sleep(.05)
            assert browser.js("location.pathname") == "/register/"
            initial = state(browser)
            assert initial["feedbackHidden"] and initial["record"] is None
            assert initial["genderOptions"] == ["Wanita", "Pria"]
            observations["scenarios"]["empty"] = initial

            for field, value in [("name", " "), ("email", "bad-email"),
                                 ("gender", "Lain"), ("phone", "abc"),
                                 ("password", ""), ("passwordConfirmation", "")]:
                bad = valid | {field: value}
                result = expect_failure(browser, bad, field)
                observations["scenarios"][f"invalid-{field}"] = result
                if field == "email":
                    browser.screenshot("register-error-desktop.png")
            mismatch = expect_failure(browser, valid | {"passwordConfirmation": "different"}, "passwordConfirmation")
            observations["scenarios"]["confirmation-mismatch"] = mismatch

            # Storage denial is injected at the actual form submit boundary.
            browser.js("""Storage.prototype.setItem = function () { throw new DOMException('denied', 'SecurityError'); }""")
            denied = submit(browser, valid)
            assert denied["feedbackState"] == "error" and denied["record"] is None
            observations["scenarios"]["storage-denied-empty"] = denied
            browser.goto(origin + "/register")

            success = submit(browser, valid)
            record = json.loads(success["record"])
            assert success["feedback"] == "Register Berhasil" and success["feedbackState"] == "success"
            assert success["url"] == "/register/" and success["storageKeys"] == [KEY]
            assert record == {"version": 1, "name": valid["name"], "email": valid["email"],
                              "gender": "Wanita", "phone": valid["phone"], "password": valid["password"]}
            observations["scenarios"]["valid-wanita"] = success | {"record": record}
            browser.screenshot("register-success-desktop.png")

            keyboard = submit(browser, valid, keyboard=True)
            assert keyboard["feedback"] == "Register Berhasil" and keyboard["record"] == success["record"]
            assert keyboard["focus"] == "BUTTON" and keyboard["storageKeys"] == [KEY]
            observations["scenarios"]["keyboard-repeat"] = keyboard | {"record": record}

            browser.js("""Storage.prototype.setItem = function () { throw new DOMException('denied', 'SecurityError'); }""")
            prior_denied = submit(browser, valid | {"name": "Other"})
            assert prior_denied["feedbackState"] == "error" and prior_denied["record"] == success["record"]
            observations["scenarios"]["storage-denied-prior"] = prior_denied | {"record": record}

            browser.goto(origin + "/register")
            reloaded = state(browser)
            assert reloaded["feedbackHidden"] and reloaded["record"] == success["record"]
            observations["scenarios"]["reload"] = reloaded | {"record": record}
            browser.goto(origin + "/login")
            assert browser.js("localStorage.getItem('videobelajar.demoAccount.v1')") == success["record"]
            browser.goto(origin + "/")
            assert browser.js("localStorage.getItem('videobelajar.demoAccount.v1')") == success["record"]
            observations["scenarios"]["route-handoff"] = {"visited": ["/register", "/login", "/"], "record": record}
        finally:
            browser.close()

        # Independent browser profile, then restart that exact profile.
        profile2 = pathlib.Path(temp) / "context-two"
        browser = Browser(profile2)
        try:
            browser.viewport(390, 900)
            browser.goto(origin + "/register")
            assert state(browser)["record"] is None
            error = expect_failure(browser, valid | {"phone": "bad"}, "phone")
            observations["scenarios"]["mobile-error"] = error
            browser.screenshot("register-error-mobile.png")
            success = submit(browser, valid | {"gender": "Pria"})
            record = json.loads(success["record"])
            assert record["gender"] == "Pria" and success["feedback"] == "Register Berhasil"
            assert success["scrollWidth"] <= success["viewportWidth"]
            observations["scenarios"]["valid-pria-mobile"] = success | {"record": record}
            browser.screenshot("register-success-mobile.png")
        finally:
            browser.close()
        browser = Browser(profile2)
        try:
            browser.goto(origin + "/register")
            restarted = state(browser)
            assert json.loads(restarted["record"])["gender"] == "Pria" and restarted["feedbackHidden"]
            observations["scenarios"]["persistent-restart"] = restarted | {"record": json.loads(restarted["record"])}
        finally:
            browser.close()
    server.shutdown()
    (OUTPUT / "observations.json").write_text(json.dumps(observations, indent=2), encoding="utf-8")
    print("PASS: valid/invalid, storage denial, two genders, routes, restart, desktop/mobile captures")


if __name__ == "__main__":
    main()
