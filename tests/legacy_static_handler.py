"""Legacy M2 browser replay server with the current Beranda route."""

import http.server


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def do_GET(self):
        if self.path.split('?', 1)[0] in ('/', '/beranda/'):
            self.send_response(302)
            self.send_header('Location', '/beranda')
            self.end_headers()
            return
        if self.path.split('?', 1)[0] == '/beranda':
            self.path = '/beranda/index.html'
        if self.path == '/api/session':
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(b'{"authenticated":false}')
            return
        super().do_GET()

    def do_HEAD(self):
        if self.path.split('?', 1)[0] in ('/', '/beranda/'):
            self.send_response(302)
            self.send_header('Location', '/beranda')
            self.end_headers()
            return
        if self.path.split('?', 1)[0] == '/beranda':
            self.path = '/beranda/index.html'
        super().do_HEAD()
