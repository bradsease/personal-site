"""Serve the portfolio locally. Open /#missions to enter the atlas directly."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PUBLIC = Path(__file__).resolve().parents[2] / 'index' / 'public'


if __name__ == '__main__':
    handler = partial(SimpleHTTPRequestHandler, directory=PUBLIC)
    with ThreadingHTTPServer(('127.0.0.1', 8001), handler) as server:
        print('Orbital atlas at http://127.0.0.1:8001/#missions', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
