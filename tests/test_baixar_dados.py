"""Testa o downloader contra um servidor WebDAV simulado (não acessa a internet)."""
import base64, gzip, io, os, sys, tempfile, threading, unittest, zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
os.environ["RT_ESPERA"] = "0"
import baixar_dados as bd


def um_zip(nome: str) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr(nome.replace(".zip", ".csv"), "a;b\n" * 500)
    return buf.getvalue()


ARQ = {n: um_zip(n) for n in bd.OBRIGATORIOS}
RANGES: list[str] = []


class Falso(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def responder(self, codigo, corpo):
        self.send_response(codigo)
        self.send_header("Content-Length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def do_PROPFIND(self):
        p = self.path.rstrip("/")
        def item(href, tam=None):
            tipo = "<d:resourcetype><d:collection/></d:resourcetype>" if tam is None else \
                f"<d:getcontentlength>{tam}</d:getcontentlength><d:resourcetype/>"
            return f"<d:response><d:href>{href}</d:href><d:propstat><d:prop>{tipo}</d:prop></d:propstat></d:response>"
        if p == "/dav":
            itens = [item("/dav/"), item("/dav/2026-11/"), item("/dav/2026-12/")]
        elif p == "/dav/2026-11":
            itens = [item("/dav/2026-11/")] + [item(f"/dav/2026-11/{n}", len(b)) for n, b in ARQ.items()]
        elif p == "/dav/2026-12":  # mês ainda sendo publicado
            itens = [item("/dav/2026-12/"), item("/dav/2026-12/Cnaes.zip", 10)]
        else:
            return self.responder(404, b"")
        self.responder(207, f'<d:multistatus xmlns:d="DAV:">{"".join(itens)}</d:multistatus>'.encode())

    def do_GET(self):
        nome = self.path.rsplit("/", 1)[-1]
        if nome == "ref.json":
            return self.responder(200, gzip.compress(b'[{"id": 1}]'))
        if nome == "bloqueado.csv":
            return self.responder(200, b"<html>erro</html>")
        dados = ARQ[nome]
        r = self.headers.get("Range")
        if r:
            RANGES.append(r)
            return self.responder(206, dados[int(r[6:-1]):])
        self.responder(200, dados)


class Testes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = ThreadingHTTPServer(("127.0.0.1", 0), Falso)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.srv.server_port}"
        bd.BASE_RFB = cls.url + "/dav"

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()

    def test_escolhe_mes_completo(self):
        caminho, arquivos = bd.competencia_completa()
        self.assertEqual(caminho, "2026-11")
        self.assertEqual(len(arquivos), len(bd.OBRIGATORIOS))

    def test_baixa_tudo_e_retoma(self):
        with tempfile.TemporaryDirectory() as d:
            pasta = Path(d) / "cnpj" / "2026-11"
            pasta.mkdir(parents=True)
            (pasta / "Simples.zip.part").write_bytes(ARQ["Simples.zip"][:40])
            RANGES.clear()
            self.assertEqual(bd.main(["--destino", d, "--sem-referencias"]), 0)
            self.assertIn("bytes=40-", RANGES)
            for n, b in ARQ.items():
                self.assertEqual((pasta / n).read_bytes(), b)
            self.assertTrue((pasta / "manifesto.json").exists())
            self.assertEqual(list(pasta.glob("*.part")), [])

    def test_listar_nao_grava(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(bd.main(["--destino", d, "--listar"]), 0)
            self.assertEqual(list(Path(d).iterdir()), [])

    def test_referencia_gzip_e_html(self):
        refs = {"a.json": self.url + "/ref.json", "b.csv": self.url + "/bloqueado.csv"}
        with tempfile.TemporaryDirectory() as d, mock.patch.object(bd, "REFERENCIAS", refs):
            self.assertEqual(bd.main(["--destino", d, "--so-referencias"]), 1)
            self.assertTrue((Path(d) / "referencias" / "a.json").exists())
            self.assertFalse((Path(d) / "referencias" / "b.csv").exists())


if __name__ == "__main__":
    unittest.main()
