"""Testa o modelo e a exportação com uma base sintética."""
import io
import json
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pipeline import modelo  # noqa: E402
from pipeline.ingestao import duckdb  # noqa: E402

MES = "2026-12"


class Modelo(unittest.TestCase):
    def test_treina_exporta_e_nao_publica_cnpj(self):
        with tempfile.TemporaryDirectory() as d:
            dados, projeto = Path(d) / "dados", Path(d) / "projeto"
            agregado, tratado = dados / "agregado" / MES, dados / "tratado" / MES / "cnaes"
            for p in (agregado, tratado, dados / "referencias", projeto):
                p.mkdir(parents=True)
            con = duckdb.connect()
            # divisão 47 com dois perfis bem separados; 68 fora do escopo; 10 pequena demais
            con.execute(f"""COPY (
                SELECT lpad(i::VARCHAR, 8, '0') AS cnpj_basico, '0001' AS cnpj_ordem, true AS matriz,
                  CASE WHEN i % 2 = 0 THEN DATE '2025-01-01' ELSE DATE '1995-01-01' END AS data_inicio,
                  CASE WHEN i < 2000 THEN '4781400' WHEN i < 2600 THEN '6822600' ELSE '1091102' END AS cnae_principal,
                  CASE WHEN i % 2 = 0 THEN 0 ELSE 8 END AS n_secundarios,
                  'SP' AS uf, '7099' AS municipio_tom, '3549904' AS municipio_ibge,
                  CASE WHEN i % 2 = 0 THEN '01' ELSE '05' END AS porte, '2062' AS natureza_juridica,
                  CASE WHEN i % 2 = 0 THEN 1000.0 ELSE 5000000.0 END AS capital_social,
                  1 AS n_estabelecimentos, i % 2 = 0 AS simples, false AS mei
                FROM range(2700) t(i)
            ) TO '{(agregado / "estabelecimentos.parquet").as_posix()}' (FORMAT parquet)""")
            for nome, chaves in (("setor_uf", "'SP' AS uf"), ("setor_municipio", "'SP' AS uf, '3549904' AS municipio_ibge")):
                con.execute(f"""COPY (SELECT {chaves}, '4781400' AS cnae_principal, 2000 AS ativas, 0.0 AS parte_mei,
                    0.5 AS parte_simples, 16.0 AS idade_mediana, 2500500.0 AS capital_mediano)
                    TO '{(agregado / f"{nome}.parquet").as_posix()}' (FORMAT parquet)""")
            con.execute(f"""COPY (SELECT '4781400' AS codigo, 'Comércio de vestuário' AS descricao)
                TO '{(tratado / "Cnaes.parquet").as_posix()}' (FORMAT parquet)""")
            con.close()
            (dados / "referencias" / "ibge_municipios.json").write_text(json.dumps([
                {"id": 3549904, "nome": "São José dos Campos", "microrregiao": {"mesorregiao": {"UF": {"sigla": "SP"}}}},
                {"id": 5101837, "nome": "Boa Esperança do Norte", "microrregiao": None,
                 "regiao-imediata": {"regiao-intermediaria": {"UF": {"sigla": "MT"}}}},
            ]), encoding="utf-8")

            with redirect_stdout(io.StringIO()):
                self.assertEqual(modelo.main(["--dados", str(dados), "--projeto", str(projeto),
                                              "--memoria", "1GB", "--mes", MES]), 0)
            site = projeto / "site" / "dados"
            modelos = json.loads((site / "modelos.json").read_text(encoding="utf-8"))["divisoes"]
            self.assertEqual(list(modelos), ["47"])
            self.assertAlmostEqual(sum(g["parte"] for g in modelos["47"]["grupos"]), 1, places=2)
            self.assertIn("47", (projeto / "docs" / "AVALIACAO_MODELO.md").read_text(encoding="utf-8"))
            self.assertEqual(json.loads((site / "setores" / "47.json").read_text())["SP"]["4781400"][0], 2000)
            self.assertIn("3549904", json.loads((site / "municipios" / "SP.json").read_text()))
            tudo = "".join(p.read_text(encoding="utf-8") for p in site.rglob("*.json"))
            self.assertNotIn("cnpj", tudo.lower().replace("do cnpj", ""))
            self.assertFalse((projeto / "site" / "dados.novo").exists())


if __name__ == "__main__":
    unittest.main()
