"""M2-WP04 browser replay: python tests/browser_login.py <evidence-dir>."""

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
ACCOUNT = "videobelajar.demoAccount.v1"
MARKER = "videobelajar.demoLoggedIn.v1"
USER = dict(name="Demo Siswa", email="demo@example.test", gender="Wanita",
            phone="81234567890", password="demo-password",
            passwordConfirmation="demo-password")


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


def state(page):
    return page.evaluate("""([accountKey, markerKey]) => {
      const feedback = document.querySelector('#login-feedback');
      const links = document.querySelector('#public-links');
      const avatar = document.querySelector('#demo-avatar');
      const read = key => { try { return localStorage.getItem(key); } catch { return 'READ_DENIED'; } };
      return {
        path: location.pathname,
        account: read(accountKey), marker: read(markerKey),
        message: feedback?.textContent || '', feedbackHidden: feedback?.hidden ?? null,
        invalid: [...document.querySelectorAll('[aria-invalid="true"]')].map(x => x.name),
        focus: document.activeElement?.name || document.activeElement?.tagName,
        avatarVisible: avatar ? !avatar.hidden && getComputedStyle(avatar).display !== 'none' : false,
        publicVisible: links ? !links.hidden && getComputedStyle(links).display !== 'none' : false,
        loginLinks: links?.querySelectorAll('a').length || 0,
        menuVisible: document.querySelector('.menu-toggle') ?
          getComputedStyle(document.querySelector('.menu-toggle')).display !== 'none' : false,
        scrollWidth: document.documentElement.scrollWidth, viewportWidth: innerWidth,
        cards: document.querySelectorAll('.course-card').length,
        googleDeferred: document.querySelector('.account-google')?.getAttribute('aria-disabled') || null
      };
    }""", [ACCOUNT, MARKER])


def login(page, email=USER['email'], password=USER['password'], keyboard=False, success=False):
    page.locator('[name="email"]').fill(email)
    page.locator('[name="password"]').fill(password)
    if keyboard:
        page.locator('.account-primary').focus()
        page.keyboard.press('Enter')
    else:
        page.locator('.account-primary').click()
    if success:
        page.wait_for_url(page.context._origin + '/')
        page.locator('.course-card').first.wait_for()
    return state(page)


def register(page):
    page.goto(page.context._origin + '/register')
    for name, value in USER.items():
        control = page.locator(f'[name="{name}"]')
        control.select_option(value) if name == 'gender' else control.fill(value)
    page.locator('.account-primary').click()
    assert page.locator('#register-feedback').inner_text() == 'Register Berhasil'


def main(output):
    output.mkdir(parents=True, exist_ok=True)
    server = http.server.ThreadingHTTPServer(
        ('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_port}'
    code_commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    evidence = {'codeCommit': code_commit, 'origin': origin, 'scenarios': {}, 'requests': []}
    try:
        with sync_playwright() as playwright, tempfile.TemporaryDirectory(prefix='m2-wp04-') as temp:
            browser = playwright.chromium.launch(executable_path=CHROME, headless=True)
            evidence['browser'] = browser.version

            def context(width=1440, height=900):
                ctx = browser.new_context(viewport={'width': width, 'height': height})
                ctx._origin = origin
                return ctx

            def page_at_login(ctx):
                page = ctx.new_page()
                page.on('request', lambda request: evidence['requests'].append(request.url))
                page.goto(origin + '/login')
                return page

            empty = context()
            page = empty.new_page()
            page.goto(origin + '/')
            page.locator('.menu-toggle').is_hidden()
            page.locator('.course-card').first.wait_for()
            first = state(page)
            assert not first['avatarVisible'] and first['publicVisible'] and first['cards'] == 9
            evidence['scenarios']['first-use-public'] = first
            page.locator('.login-link').click()
            missing = login(page)
            assert missing['path'] == '/login/' and missing['message'] and missing['marker'] is None
            evidence['scenarios']['missing-record'] = missing
            page.screenshot(path=str(output / 'login-error-desktop.png'), full_page=True)
            empty.close()

            mobile_error_context = context(390)
            page = page_at_login(mobile_error_context)
            mobile_error = login(page)
            assert mobile_error['path'] == '/login/' and mobile_error['message']
            assert mobile_error['scrollWidth'] <= mobile_error['viewportWidth']
            evidence['scenarios']['mobile-failure'] = mobile_error
            page.screenshot(path=str(output / 'login-error-mobile.png'), full_page=True)
            mobile_error_context.close()

            for label, email, password in [('invalid-email', 'bad', USER['password']),
                                           ('empty-email', '', USER['password']),
                                           ('empty-password', USER['email'], ''),
                                           ('wrong-email', 'other@example.test', USER['password']),
                                           ('wrong-password', USER['email'], 'incorrect')]:
                ctx = context()
                page = page_at_login(ctx)
                if label.startswith('wrong'):
                    register(page)
                    page.goto(origin + '/login')
                result = login(page, email, password)
                assert result['path'] == '/login/' and result['message'] and result['marker'] is None
                page.goto(origin + '/')
                home = state(page)
                assert not home['avatarVisible'] and home['publicVisible']
                evidence['scenarios'][label] = {'login': result, 'home': home}
                ctx.close()

            for label, value in [('malformed-json', '{'),
                                 ('malformed-schema', json.dumps({'version': 1, 'email': USER['email']}))]:
                ctx = context()
                page = page_at_login(ctx)
                page.evaluate('([key, value]) => localStorage.setItem(key, value)', [ACCOUNT, value])
                result = login(page)
                assert result['path'] == '/login/' and result['message'] and result['marker'] is None
                page.goto(origin + '/')
                assert not state(page)['avatarVisible']
                evidence['scenarios'][label] = result
                ctx.close()

            ctx = context()
            page = page_at_login(ctx)
            register(page)
            page.goto(origin + '/login')
            page.evaluate("() => { Storage.prototype.getItem = () => { throw new DOMException('denied', 'SecurityError') }; }")
            denied_read = login(page)
            assert denied_read['path'] == '/login/' and denied_read['message']
            evidence['scenarios']['denied-read'] = {'path': denied_read['path'], 'message': denied_read['message']}
            page.reload()
            page.evaluate("() => { Storage.prototype.setItem = () => { throw new DOMException('denied', 'SecurityError') }; }")
            denied_write = login(page)
            assert denied_write['path'] == '/login/' and denied_write['message'] and denied_write['marker'] is None
            evidence['scenarios']['denied-write'] = denied_write
            ctx.close()

            for width, label in [(1440, 'desktop'), (390, 'mobile')]:
                ctx = context(width)
                page = ctx.new_page()
                page.on('request', lambda request: evidence['requests'].append(request.url))
                page.goto(origin + '/')
                if width == 390:
                    assert state(page)['menuVisible']
                    page.locator('.menu-toggle').click()
                    assert state(page)['publicVisible']
                    page.locator('.register-link').click()
                else:
                    page.locator('.register-link').click()
                assert page.url.endswith('/register/')
                for name, value in USER.items():
                    control = page.locator(f'[name="{name}"]')
                    control.select_option(value) if name == 'gender' else control.fill(value)
                page.locator('.account-primary').click()
                assert page.locator('#register-feedback').inner_text() == 'Register Berhasil'
                page.goto(origin + '/login')
                result = login(page, keyboard=True, success=True)
                page.locator('.course-card').first.wait_for()
                assert result['path'] == '/' and json.loads(result['marker']) == {'version': 1, 'email': USER['email']}
                assert result['avatarVisible'] and not result['publicVisible'] and result['cards'] == 9
                assert result['scrollWidth'] <= result['viewportWidth']
                page.screenshot(path=str(output / f'logged-in-{label}.png'), full_page=True)
                page.locator('.course-tab[data-category-id="desain"]').click()
                assert page.locator('.course-card').count() > 0
                evidence['scenarios'][f'flow-{label}'] = result
                page.reload()
                reloaded = state(page)
                assert reloaded['avatarVisible'] and not reloaded['publicVisible']
                evidence['scenarios'][f'reload-{label}'] = reloaded
                ctx.close()

            ctx = context()
            page = page_at_login(ctx)
            register(page)
            page.goto(origin + '/login')
            login(page, success=True)
            page.evaluate('key => localStorage.removeItem(key)', ACCOUNT)
            page.reload()
            stale = state(page)
            assert not stale['avatarVisible'] and stale['publicVisible']
            evidence['scenarios']['stale-marker'] = stale
            ctx.close()

            ctx = context()
            page = page_at_login(ctx)
            register(page)
            page.goto(origin + '/login')
            login(page, success=True)
            page.evaluate('key => localStorage.setItem(key, "{")', MARKER)
            page.reload()
            malformed_marker = state(page)
            assert not malformed_marker['avatarVisible'] and malformed_marker['publicVisible']
            evidence['scenarios']['malformed-marker'] = malformed_marker
            page.evaluate('([key, value]) => localStorage.setItem(key, value)',
                          [MARKER, json.dumps({'version': 1, 'email': 'stale@example.test'})])
            page.reload()
            mismatched_marker = state(page)
            assert not mismatched_marker['avatarVisible'] and mismatched_marker['publicVisible']
            evidence['scenarios']['mismatched-marker'] = mismatched_marker
            ctx.close()

            ctx = context()
            ctx.add_init_script("Storage.prototype.getItem = () => { throw new DOMException('denied', 'SecurityError') }")
            page = ctx.new_page()
            page.goto(origin + '/')
            denied_home = state(page)
            assert not denied_home['avatarVisible'] and denied_home['publicVisible']
            evidence['scenarios']['denied-home-read'] = denied_home
            ctx.close()

            profile = pathlib.Path(temp) / 'profile'
            persistent = playwright.chromium.launch_persistent_context(
                str(profile), executable_path=CHROME, headless=True)
            persistent._origin = origin
            page = persistent.pages[0] if persistent.pages else persistent.new_page()
            register(page)
            page.goto(origin + '/login')
            login(page, success=True)
            persistent.close()
            persistent = playwright.chromium.launch_persistent_context(
                str(profile), executable_path=CHROME, headless=True)
            page = persistent.pages[0] if persistent.pages else persistent.new_page()
            page.goto(origin + '/')
            restarted = state(page)
            assert restarted['avatarVisible'] and not restarted['publicVisible']
            evidence['scenarios']['restart'] = restarted
            persistent.close()
            browser.close()
            assert all(url.startswith(origin + '/') for url in evidence['requests'] if url.startswith(('http:', 'https:')))
    finally:
        server.shutdown()
    (output / 'observations.json').write_text(json.dumps(evidence, indent=2), encoding='utf-8')
    print('PASS M2-WP04 browser replay')


if __name__ == '__main__':
    main(pathlib.Path(sys.argv[1]).resolve())
