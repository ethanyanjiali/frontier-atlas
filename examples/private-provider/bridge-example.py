"""Optional standard-library bridge lifecycle example; does not implement model inference."""
import argparse
import hmac
import json
import os
import secrets
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--port', type=int, default=9000)
parser.add_argument('--token-file', default='~/.atlas-example-bridge/token')
args = parser.parse_args()
path = Path(args.token_file).expanduser()
path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
try:
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as file:
        file.write(secrets.token_urlsafe(32))
except FileExistsError:
    pass
token = path.read_text().strip()

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass  # Never log Authorization headers or prompts.

    def do_GET(self):
        authorized = hmac.compare_digest(self.headers.get('Authorization', ''), 'Bearer ' + token)
        self.send_response(200 if authorized and self.path == '/health' else 401)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(json.dumps({'ready': authorized, 'exampleOnly': True}).encode())

    def do_POST(self):
        self.send_response(501)
        self.end_headers()
        self.wfile.write(b'Implement your private provider transport here.')

print('Example bridge starting; inference transport is not implemented.', flush=True)
ThreadingHTTPServer(('127.0.0.1', args.port), Handler).serve_forever()
