"""Testa o pipeline com ZIPs sintéticos no formato da Receita (Latin-1, ';', sem cabeçalho)."""
import io
import json
import sys
import tempfile
import unittest
import zipfile
from contextlib import redirect_stdout
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pipeline import ingestao, perfil  # noqa: E402

MES = "2026-11"


def linha(*campos):
    return ";".join(f'"{c}"' for c in campos) + "\r\n"


def estabelecimento(base, situacao="02", municipio="7099", cnae="6920601", secundarios="6911701,8599604"):
    c = [""] * 30
    c[0], c[1], c[2], c[3], c[5] = base, "0001", "00", "1", situacao
    c[4] = 'ESCRITÓRIO "AÇÃO"\x00'.replace('"', '""')
    c[10], c[11], c[12], c[19], c[20] = "20180315", cnae, secundarios, "SP", municipio
    c[27] = "contato@exemplo.com"
    return linha(*c)


class Pipeline(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dados = Path(self.tmp.name)
        origem = self.dados / "cnpj" / MES
        origem.mkdir(parents=True)
        bases = [f"{i:08d}" for i in range(1, 13)]
        arquivos = {
            # 12 ativas na mesma atividade e cidade, 1 baixada e 3 de uma atividade rara
            "Estabelecimentos0": "".join(estabelecimento(b) for b in bases)
            + estabelecimento("99999999", situacao="08")
            + "".join(estabelecimento(f"{i:08d}", cnae="0111301", secundarios="") for i in range(13, 16)),
            "Empresas0": "".join(linha(f"{i:08d}", "JOÃO DA SILVA 12345678900", "2062", "49", "1000,50", "01", "")
                                 for i in range(1, 16)),
            "Simples": "".join(linha(b, "S", "20200101", "00000000", "S" if i < 3 else "N", "", "")
                               for i, b in enumerate(bases)),
        }
        for nome, texto in arquivos.items():
            with zipfile.ZipFile(origem / f"{nome}.zip", "w") as z:
                z.writestr("K3241.CSV", texto.encode("latin-1"))
        ref = self.dados / "referencias"
        ref.mkdir()
        (ref / "rfb_municipios_tom_ibge.csv").write_bytes(
            "CÓDIGO TOM;CÓDIGO IBGE;NOME TOM;NOME IBGE;UF\r\n"
            "7099;3549904;SAO JOSE DOS CAMPOS;São José dos Campos;SP\r\n".encode("latin-1"))

    def tearDown(self):
        self.tmp.cleanup()

    def rodar(self, modulo):
        saida = io.StringIO()
        with redirect_stdout(saida):
            codigo = modulo.main(["--dados", str(self.dados), "--memoria", "1GB"])
        return codigo, saida.getvalue()

    def consultar(self, arquivo, sql="SELECT *"):
        con = ingestao.duckdb.connect()
        r = con.execute(f"{sql} FROM read_parquet('{arquivo.as_posix()}')")
        nomes = [d[0] for d in r.description]
        linhas = [dict(zip(nomes, x)) for x in r.fetchall()]
        con.close()
        return linhas

    def test_ingestao_e_perfil(self):
        self.assertEqual(self.rodar(ingestao)[0], 0)
        tratado = self.dados / "tratado" / MES
        estab = self.consultar(tratado / "estabelecimentos" / "Estabelecimentos0.parquet")
        self.assertEqual(len(estab), 15)  # a baixada fica de fora
        self.assertNotIn("email", estab[0])
        self.assertNotIn("nome_fantasia", estab[0])
        empresas = self.consultar(tratado / "empresas" / "Empresas0.parquet")
        self.assertNotIn("razao_social", empresas[0])
        self.assertEqual(empresas[0]["capital_social"], 1000.5)
        self.assertEqual(list((self.dados / "temp").glob("*.csv")), [])

        self.assertIn("já convertido", self.rodar(ingestao)[1])

        codigo, texto = self.rodar(perfil)
        self.assertEqual(codigo, 0, texto)
        agregado = self.dados / "agregado" / MES
        grupos = self.consultar(agregado / "setor_municipio.parquet")
        self.assertEqual(len(grupos), 1)  # a atividade com 3 empresas não aparece
        self.assertEqual((grupos[0]["ativas"], grupos[0]["municipio_ibge"]), (12, "3549904"))
        self.assertAlmostEqual(grupos[0]["parte_mei"], 3 / 12, places=4)
        self.assertAlmostEqual(grupos[0]["parte_simples"], 9 / 12, places=4)
        qualidade = json.loads((agregado / "qualidade.json").read_text(encoding="utf-8"))
        self.assertEqual(qualidade["problemas"], [])

    def test_cnpj_repetido_nao_duplica_estabelecimento(self):
        origem = self.dados / "cnpj" / MES
        with zipfile.ZipFile(origem / "Empresas1.zip", "w") as z:
            z.writestr("x.CSV", linha("00000001", "REPETIDA", "2062", "49", "5,00", "01", "").encode("latin-1"))
        self.rodar(ingestao)
        codigo, texto = self.rodar(perfil)
        self.assertEqual(codigo, 0, texto)
        q = json.loads((self.dados / "agregado" / MES / "qualidade.json").read_text(encoding="utf-8"))
        self.assertEqual(q["estabelecimentos_ativos"], q["esperado_pela_ingestao"])
        self.assertEqual((q["cnpj_repetido_empresas"], q["cnpj_repetido_simples"]), (1, 0))

    def test_aspas_soltas_e_ponto_e_virgula_nao_engolem_linhas(self):
        nomes = ['"COMEÇA COM ASPAS', 'TERMINA COM ASPAS"', 'LOJA "X" CENTRO', "A;B", "BARRA\\", ""]
        texto = "".join(linha(f"{i:08d}", nome, "2062", "49", "1,00", "01", "") for i, nome in enumerate(nomes))
        alvo = self.dados / "cnpj" / MES / "Empresas0.zip"
        with zipfile.ZipFile(alvo, "w") as z:
            z.writestr("x.CSV", texto.rstrip("\r\n").encode("latin-1"))
        self.assertEqual(self.rodar(ingestao)[0], 0)
        r = self.consultar(self.dados / "tratado" / MES / "empresas" / "Empresas0.parquet")
        self.assertEqual(sorted(x["cnpj_basico"] for x in r), [f"{i:08d}" for i in range(6)])
        self.assertEqual({(x["natureza_juridica"], x["porte"]) for x in r}, {("2062", "01")})

    def test_arquivo_quebrado_falha_e_nao_deixa_lixo(self):
        alvo = self.dados / "cnpj" / MES / "Simples.zip"
        with zipfile.ZipFile(alvo, "w") as z:
            z.writestr("x.CSV", "um;dois\r\n" * 5)
        with self.assertRaises(ValueError):
            self.rodar(ingestao)
        self.assertEqual(list((self.dados / "temp").glob("*.csv")), [])
        self.assertEqual(list((self.dados / "tratado").rglob("Simples.parquet")), [])


if __name__ == "__main__":
    unittest.main()
