#!/usr/bin/env python3
"""Serves the web app for testing in a desktop browser: python3 tools/preview.py [port]"""
import http.server, os, sys, functools
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'web')
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript', '.js': 'text/javascript'}
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(H, directory=root)).serve_forever()
