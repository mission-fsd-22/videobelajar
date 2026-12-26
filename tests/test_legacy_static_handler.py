"""HTTP route checks for the legacy browser replay server."""

import functools
import http.server
import pathlib
import threading
import unittest
import urllib.error
import urllib.request

from legacy_static_handler import QuietHandler


ROOT = pathlib.Path(__file__).resolve().parents[1]


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, _request, _fp, _code, _message, _headers, _url):
        return None


class LegacyStaticRoutes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        handler = functools.partial(QuietHandler, directory=str(ROOT))
        cls.server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.origin = f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def request(self, method, path):
        opener = urllib.request.build_opener(NoRedirect)
        request = urllib.request.Request(self.origin + path, method=method)
        try:
            response = opener.open(request)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            return response.status, response.headers, response.read()

    def test_canonical_route_and_retired_file(self):
        for method in ('GET', 'HEAD'):
            with self.subTest(method=method, path='/beranda/index.html'):
                status, _, body = self.request(method, '/beranda/index.html')
                self.assertEqual(status, 404)
                self.assertNotIn(b'<!doctype html>', body)
                self.assertNotIn(b'Videobelajar', body)
            with self.subTest(method=method, path='/beranda'):
                status, headers, body = self.request(method, '/beranda')
                self.assertEqual(status, 200)
                self.assertIn('text/html', headers['Content-Type'])
                if method == 'GET':
                    self.assertIn(b'<!doctype html>', body)
                else:
                    self.assertEqual(body, b'')
            for path in ('/', '/beranda/'):
                with self.subTest(method=method, path=path):
                    status, headers, body = self.request(method, path)
                    self.assertEqual(status, 302)
                    self.assertEqual(headers['Location'], '/beranda')
                    self.assertEqual(body, b'')


if __name__ == '__main__':
    unittest.main()
