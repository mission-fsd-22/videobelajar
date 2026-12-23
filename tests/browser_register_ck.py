"""Independent CK-001.a replay: python tests/browser_register_ck.py <evidence-dir>."""

import functools
import http.server
import json
import pathlib
import subprocess
import sys
import tempfile
import threading

from playwright.sync_api import sync_playwright


ROOT = pathlib.Path(__file__).resolve().parents[1]
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
KEY = "videobelajar.demoAccount.v1"
VALID = dict(name="Demo Siswa", email="demo@example.test", gender="Wanita",
             phone="81234567890", password="demo-password",
             passwordConfirmation="demo-password")


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def observe(page):
    return page.evaluate("""key => {
      const feedback = document.querySelector('#register-feedback');
      return {
        path: location.pathname, message: feedback.textContent,
        state: feedback.dataset.state || null, hidden: feedback.hidden,
        record: localStorage.getItem(key), keys: Object.keys(localStorage),
        invalid: [...document.querySelectorAll('[aria-invalid="true"]')].map(x => x.name),
        focus: document.activeElement?.name || document.activeElement?.tagName,
        scrollWidth: document.documentElement.scrollWidth, viewportWidth: innerWidth,
        statusRole: feedback.getAttribute('role'),
        genderOptions: [...document.querySelector('[name="gender"]').options].map(x => x.value),
        submitType: document.querySelector('.account-primary').type,
        googleDeferred: document.querySelector('.account-google').getAttribute('aria-disabled')
      };
    }""", KEY)


def submit(page, values, keyboard=False):
    for name, value in values.items():
        control = page.locator(f'[name="{name}"]')
        if name == "gender":
            if value == "Lain":
                page.evaluate("document.querySelector('[name=gender]').add(new Option('Lain','Lain'))")
            control.select_option(value)
        else:
            control.fill(value)
    if keyboard:
        page.locator('.account-primary').focus()
        page.keyboard.press('Enter')
    else:
        page.locator('.account-primary').click()
    return observe(page)


def assert_error(result, field=None, prior=None):
    assert result['state'] == 'error' and result['message'] and result['path'] == '/register/'
    assert result['record'] == prior and (field is None or result['invalid'] == [field])
    if field:
        assert result['focus'] == field
    assert 'Logged in' not in result['message']


def main(output):
    output.mkdir(parents=True, exist_ok=True)
    server = http.server.ThreadingHTTPServer(
        ('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_port}'
    code_commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    evidence = {'codeCommit': code_commit, 'origin': origin, 'scenarios': {}}
    try:
        with sync_playwright() as playwright, tempfile.TemporaryDirectory(prefix='m2-wp03-ck-') as temp:
            browser = playwright.chromium.launch(executable_path=CHROME, headless=True)
            evidence['browser'] = browser.version
            context = browser.new_context(viewport={'width': 1440, 'height': 900})
            page = context.new_page()
            requests = []
            page.on('request', lambda request: requests.append(request.url))
            page.goto(origin + '/')
            page.locator('.register-link').click()
            assert page.url.endswith('/register/')
            empty = observe(page)
            assert empty['hidden'] and empty['record'] is None and empty['keys'] == []
            assert empty['genderOptions'] == ['Wanita', 'Pria'] and empty['submitType'] == 'submit'
            evidence['scenarios']['empty'] = empty

            for field, value in [('name', ' '), ('email', 'bad-email'), ('gender', 'Lain'),
                                 ('phone', 'abc'), ('password', ''), ('passwordConfirmation', '')]:
                page.evaluate('localStorage.clear()')
                result = submit(page, VALID | {field: value}, keyboard=True)
                assert_error(result, field)
                evidence['scenarios'][f'invalid-{field}'] = result
                if field == 'email':
                    page.screenshot(path=str(output / 'register-error-desktop.png'), full_page=True)
            page.evaluate('localStorage.clear()')
            mismatch = submit(page, VALID | {'passwordConfirmation': 'different'}, keyboard=True)
            assert_error(mismatch, 'passwordConfirmation')
            evidence['scenarios']['confirmation-mismatch'] = mismatch

            page.evaluate("() => { Storage.prototype.setItem = () => { throw new DOMException('denied', 'SecurityError') } }")
            denied = submit(page, VALID)
            assert_error(denied)
            evidence['scenarios']['storage-denied-empty'] = denied
            page.reload()
            success = submit(page, VALID)
            record = json.loads(success['record'])
            expected = {'version': 1, **{k: VALID[k] for k in ('name', 'email', 'gender', 'phone', 'password')}}
            assert record == expected and success['message'] == 'Register Berhasil'
            assert success['state'] == 'success' and success['keys'] == [KEY]
            assert success['path'] == '/register/' and success['scrollWidth'] <= success['viewportWidth']
            evidence['scenarios']['valid-wanita'] = success
            page.screenshot(path=str(output / 'register-success-desktop.png'), full_page=True)
            repeated = submit(page, VALID, keyboard=True)
            assert repeated['message'] == 'Register Berhasil' and repeated['record'] == success['record']
            evidence['scenarios']['keyboard-repeat'] = repeated
            page.evaluate("() => { Storage.prototype.setItem = () => { throw new DOMException('denied', 'SecurityError') } }")
            denied_prior = submit(page, VALID | {'name': 'Other'})
            assert_error(denied_prior, prior=success['record'])
            evidence['scenarios']['storage-denied-prior'] = denied_prior
            page.reload()
            reloaded = observe(page)
            assert reloaded['hidden'] and reloaded['record'] == success['record']
            evidence['scenarios']['reload'] = reloaded
            for path in ('/login', '/'):
                page.goto(origin + path)
                assert page.evaluate('key => localStorage.getItem(key)', KEY) == success['record']
            evidence['scenarios']['route-handoff'] = {'paths': ['/register/', '/login', '/'], 'record': success['record']}
            assert all(url.startswith(origin + '/') for url in requests if url.startswith(('http:', 'https:'))), requests
            evidence['requests'] = requests
            context.close()
            browser.close()

            profile = pathlib.Path(temp) / 'persistent-profile'
            persistent = playwright.chromium.launch_persistent_context(
                str(profile), executable_path=CHROME, headless=True,
                viewport={'width': 390, 'height': 900})
            page = persistent.pages[0] if persistent.pages else persistent.new_page()
            page.goto(origin + '/register')
            assert observe(page)['record'] is None
            mobile_error = submit(page, VALID | {'phone': 'bad'}, keyboard=True)
            assert_error(mobile_error, 'phone')
            assert mobile_error['scrollWidth'] <= mobile_error['viewportWidth']
            evidence['scenarios']['mobile-error'] = mobile_error
            page.screenshot(path=str(output / 'register-error-mobile.png'), full_page=True)
            mobile_success = submit(page, VALID | {'gender': 'Pria'})
            assert json.loads(mobile_success['record'])['gender'] == 'Pria'
            assert mobile_success['message'] == 'Register Berhasil'
            assert mobile_success['scrollWidth'] <= mobile_success['viewportWidth']
            evidence['scenarios']['valid-pria-mobile'] = mobile_success
            page.screenshot(path=str(output / 'register-success-mobile.png'), full_page=True)
            persistent.close()
            persistent = playwright.chromium.launch_persistent_context(
                str(profile), executable_path=CHROME, headless=True)
            page = persistent.pages[0] if persistent.pages else persistent.new_page()
            page.goto(origin + '/register')
            restarted = observe(page)
            assert restarted['hidden'] and json.loads(restarted['record'])['gender'] == 'Pria'
            evidence['scenarios']['persistent-restart'] = restarted
            persistent.close()
    finally:
        server.shutdown()
    (output / 'observations.json').write_text(json.dumps(evidence, indent=2), encoding='utf-8')
    print('PASS CK-001.a: independent Playwright browser replay')


if __name__ == '__main__':
    main(pathlib.Path(sys.argv[1]).resolve())
