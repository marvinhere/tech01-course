#!/usr/bin/env python3
"""Open TECH01 through HTTP so that embedded videos have a real referring origin."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import threading
import webbrowser

class CourseHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Referrer-Policy', 'strict-origin-when-cross-origin')
        super().end_headers()

def main():
    parser = argparse.ArgumentParser(description='Iniciar TECH01 en este equipo.')
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--no-browser', action='store_true')
    args = parser.parse_args()
    handler = partial(CourseHandler, directory=str(Path(__file__).resolve().parent))
    try:
        server = ThreadingHTTPServer(('127.0.0.1', args.port), handler)
    except OSError:
        if args.port == 0:
            raise
        server = ThreadingHTTPServer(('127.0.0.1', 0), handler)
    address = 'http://127.0.0.1:' + str(server.server_address[1]) + '/index.html'
    print('TECH01 está listo: ' + address, flush=True)
    print('Mantén esta ventana abierta mientras usas el curso. Para salir, presiona Ctrl+C.', flush=True)
    if not args.no_browser:
        threading.Timer(0.5, lambda: webbrowser.open(address)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nCurso cerrado.')
    finally:
        server.server_close()

if __name__ == '__main__':
    main()
