"""Junta as tabelas, converte o código de município e gera agregados por setor e local.

Grupos com menos de 10 empresas não são gravados (privacidade).
Uso:  uv run python -m pipeline.perfil
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import sys
from pathlib import Path

from pipeline.ingestao import DADOS, conectar, mes_mais_recente, sql_texto

MINIMO_POR_GRUPO = 10


def ler_de_para(caminho: Path) -> list[tuple[str, str]]:
    """Retorna (código TOM, código IBGE). As colunas são reconhecidas pelo conteúdo."""
    bruto = caminho.read_bytes()
    try:
        texto = bruto.decode("utf-8-sig")
    except UnicodeDecodeError:
        texto = bruto.decode("latin-1")
    pares = []
    for linha in csv.reader(io.StringIO(texto), delimiter=";"):
        campos = [c.strip() for c in linha]
        ibge = next((c for c in campos if c.isdigit() and len(c) == 7), None)
        tom = next((c for c in campos if c.isdigit() and len(c) <= 4), None)
        if ibge and tom:
            pares.append((tom.zfill(4), ibge))
    return pares


def montar(con, tratado: Path, de_para: list[tuple[str, str]], saida: Path) -> dict:
    ler = lambda grupo: f"read_parquet({sql_texto((tratado / grupo / '*.parquet').as_posix())})"
    con.execute("CREATE OR REPLACE TEMP TABLE de_para (tom VARCHAR, ibge VARCHAR)")
    if de_para:
        con.executemany("INSERT INTO de_para VALUES (?, ?)", de_para)
    saida.mkdir(parents=True, exist_ok=True)
    base = saida / "estabelecimentos.parquet"
    con.execute(f"""
        COPY (
          WITH filiais AS (
            SELECT cnpj_basico, count(*) AS n_estabelecimentos FROM {ler('estabelecimentos')} GROUP BY 1
          ),
          empresas_unicas AS (
            SELECT * FROM {ler('empresas')} SEMI JOIN filiais USING (cnpj_basico)
            QUALIFY row_number() OVER (PARTITION BY cnpj_basico
              ORDER BY capital_social DESC NULLS LAST, natureza_juridica, porte) = 1
          ),
          simples_unico AS (
            SELECT * FROM {ler('simples')} SEMI JOIN filiais USING (cnpj_basico)
            QUALIFY row_number() OVER (PARTITION BY cnpj_basico ORDER BY mei DESC, simples DESC) = 1
          )
          SELECT e.cnpj_basico, e.cnpj_ordem, e.matriz, e.data_inicio, e.cnae_principal, e.n_secundarios,
                 e.uf, lpad(e.municipio, 4, '0') AS municipio_tom, d.ibge AS municipio_ibge,
                 m.porte, m.natureza_juridica, m.capital_social, f.n_estabelecimentos,
                 coalesce(s.simples, false) AS simples, coalesce(s.mei, false) AS mei
          FROM {ler('estabelecimentos')} e
          JOIN filiais f USING (cnpj_basico)
          LEFT JOIN empresas_unicas m USING (cnpj_basico)
          LEFT JOIN simples_unico s USING (cnpj_basico)
          LEFT JOIN de_para d ON d.tom = lpad(e.municipio, 4, '0')
        ) TO {sql_texto(base.as_posix())} (FORMAT parquet, COMPRESSION zstd)
    """)
    tabela = f"read_parquet({sql_texto(base.as_posix())})"
    medidas = """count(*) AS ativas,
        round(avg(mei::INT), 4) AS parte_mei,
        round(avg((simples AND NOT mei)::INT), 4) AS parte_simples,
        round(median(date_diff('year', data_inicio, current_date)), 1) AS idade_mediana,
        median(capital_social) AS capital_mediano"""
    for nome, chaves in (("setor_uf", "uf, cnae_principal"),
                         ("setor_municipio", "uf, municipio_ibge, cnae_principal")):
        con.execute(f"""
            COPY (SELECT {chaves}, {medidas} FROM {tabela} WHERE uf <> 'EX'
                  GROUP BY {chaves} HAVING count(*) >= {MINIMO_POR_GRUPO} ORDER BY {chaves})
            TO {sql_texto((saida / f'{nome}.parquet').as_posix())} (FORMAT parquet, COMPRESSION zstd)
        """)

    um = lambda sql: con.execute(sql).fetchone()[0]
    total = um(f"SELECT count(*) FROM {tabela}")
    resumo = {
        "estabelecimentos_ativos": total,
        "esperado_pela_ingestao": um(f"SELECT count(*) FROM {ler('estabelecimentos')}"),
        "sem_empresa": um(f"SELECT count(*) FROM {tabela} WHERE natureza_juridica IS NULL"),
        "sem_municipio_ibge": um(f"SELECT count(*) FROM {tabela} WHERE municipio_ibge IS NULL AND uf <> 'EX'"),
        "parte_mei": um(f"SELECT round(avg(mei::INT), 4) FROM {tabela}"),
        "grupos_setor_uf": um(f"SELECT count(*) FROM read_parquet({sql_texto((saida / 'setor_uf.parquet').as_posix())})"),
        "grupos_setor_municipio": um(
            f"SELECT count(*) FROM read_parquet({sql_texto((saida / 'setor_municipio.parquet').as_posix())})"),
    }
    for grupo in ("empresas", "simples"):
        resumo[f"cnpj_repetido_{grupo}"] = um(
            f"SELECT count(*) - count(DISTINCT cnpj_basico) FROM {ler(grupo)}")
    problemas = []
    for grupo in ("empresas", "simples"):
        # poucas repetições vêm da própria Receita; muitas indicam arquivo carregado em dobro
        if resumo[f"cnpj_repetido_{grupo}"] > max(1, 0.0001 * total):
            problemas.append(f"muitos CNPJ repetidos em {grupo}")
    if total != resumo["esperado_pela_ingestao"]:
        problemas.append("a junção mudou a quantidade de linhas")
    for chave in ("sem_empresa", "sem_municipio_ibge"):
        if total and resumo[chave] > 0.01 * total:
            problemas.append(f"{chave} acima de 1%")
    resumo["problemas"] = problemas
    (saida / "qualidade.json").write_text(json.dumps(resumo, indent=2, ensure_ascii=False), encoding="utf-8")
    return resumo


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dados", default=DADOS)
    ap.add_argument("--mes")
    ap.add_argument("--memoria", default="16GB")
    args = ap.parse_args(argv)
    dados = Path(args.dados)
    mes = args.mes or mes_mais_recente(dados)
    tabela = dados / "referencias" / "rfb_municipios_tom_ibge.csv"
    de_para = ler_de_para(tabela) if tabela.exists() else []
    if len(de_para) < 5000:
        print(f"Aviso: só {len(de_para)} municípios reconhecidos em {tabela}")
    temp = dados / "temp"
    temp.mkdir(parents=True, exist_ok=True)
    resumo = montar(conectar(args.memoria, temp), dados / "tratado" / mes, de_para, dados / "agregado" / mes)
    for chave, valor in resumo.items():
        print(f"{chave:28} {valor}")
    return 1 if resumo["problemas"] else 0


if __name__ == "__main__":
    sys.exit(main())
