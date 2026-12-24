"""Servidor local do site: http://localhost:8000"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

# no Windows o tipo de .js às vezes vem errado e o navegador bloqueia o módulo
SimpleHTTPRequestHandler.extensions_map[".js"] = "text/javascript"
pasta = Path(__file__).resolve().parents[1] / "site"
print("Abra http://localhost:8000 (Ctrl+C para parar)")
ThreadingHTTPServer(("127.0.0.1", 8000), partial(SimpleHTTPRequestHandler, directory=pasta)).serve_forever()
