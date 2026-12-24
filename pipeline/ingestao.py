"""Converte os ZIPs do CNPJ em Parquet, um arquivo por vez.

Só as colunas usadas são gravadas: razão social, endereço, telefone e e-mail
ficam de fora (LGPD). Uso, na pasta do projeto:
  uv run python -m pipeline.ingestao
  uv run python -m pipeline.ingestao --mes 2026-11 --memoria 16GB
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
import time
import zipfile
from pathlib import Path

import duckdb

DADOS = os.getenv("RT_DADOS", r"C:\projetos\DadosBrutos")
LIMITE_REJEITADAS = 0.001  # acima de 0,1% de linhas perdidas, a carga falha

# nomes das colunas na ordem do leiaute da Receita (os arquivos não têm cabeçalho)
LEIAUTE = {
    "Empresas": "cnpj_basico razao_social natureza_juridica qualificacao capital_social porte ente_federativo",
    "Estabelecimentos": "cnpj_basico cnpj_ordem cnpj_dv matriz_filial nome_fantasia situacao data_situacao "
    "motivo_situacao cidade_exterior pais data_inicio cnae_principal cnae_secundaria tipo_logradouro "
    "logradouro numero complemento bairro cep uf municipio ddd1 telefone1 ddd2 telefone2 ddd_fax fax "
    "email situacao_especial data_situacao_especial",
    "Simples": "cnpj_basico opcao_simples data_simples data_exclusao_simples opcao_mei data_mei data_exclusao_mei",
    "Cnaes": "codigo descricao",
    "Municipios": "codigo descricao",
    "Naturezas": "codigo descricao",
}

SELECAO = {
    "Empresas": "cnpj_basico, natureza_juridica, "
    "try_cast(replace(capital_social, ',', '.') AS DOUBLE) AS capital_social, porte",
    "Estabelecimentos": "cnpj_basico, cnpj_ordem, matriz_filial = '1' AS matriz, "
    "try_strptime(data_inicio, '%Y%m%d')::DATE AS data_inicio, cnae_principal, "
    "CASE WHEN coalesce(cnae_secundaria, '') = '' THEN 0 "
    "ELSE len(string_split(cnae_secundaria, ',')) END AS n_secundarios, uf, municipio",
    "Simples": "cnpj_basico, opcao_simples = 'S' AS simples, opcao_mei = 'S' AS mei",
    "Cnaes": "codigo, descricao",
    "Municipios": "codigo, descricao",
    "Naturezas": "codigo, descricao",
}
FILTRO = {"Estabelecimentos": "WHERE situacao = '02'"}  # só ativos


def grupo_de(nome_zip: str) -> str:
    return re.sub(r"\d*\.zip$", "", nome_zip)


SEPARADOR = "\x1f"


def normalizar(texto: str) -> str:
    """Troca o separador '";"' por um caractere de controle e tira as aspas das pontas.

    A Receita não escapa aspas dentro dos campos, então um leitor de CSV comum
    engole linhas inteiras quando um nome começa ou termina com aspas.
    """
    texto = "\n" + texto.replace("\x00", "").replace(SEPARADOR, "").replace("\r\n", "\n")
    return texto.replace('";"', SEPARADOR).replace('"\n', "\n").replace('\n"', "\n")[1:]


def extrair_utf8(zip_path: Path, destino: Path) -> None:
    """Extrai o único CSV do ZIP, de Latin-1 para UTF-8, já normalizado."""
    with zipfile.ZipFile(zip_path) as z:
        nomes = z.namelist()
        if len(nomes) != 1:
            raise ValueError(f"{zip_path.name}: esperava 1 arquivo, há {len(nomes)}")
        with z.open(nomes[0]) as origem, destino.open("wb") as saida:
            resto = b""
            while bloco := origem.read(8 * 1024 * 1024):
                # só processa linhas completas
                completo, quebra, sobra = (resto + bloco).rpartition(b"\n")
                if not quebra:
                    resto = sobra
                    continue
                saida.write(normalizar((completo + quebra).decode("latin-1")).encode("utf-8"))
                resto = sobra
            if resto:
                saida.write(normalizar(resto.decode("latin-1") + "\n").encode("utf-8"))


def sql_texto(valor: str) -> str:
    return "'" + valor.replace("'", "''") + "'"


def converter(con: duckdb.DuckDBPyConnection, zip_path: Path, saida: Path, temp: Path) -> dict:
    grupo = grupo_de(zip_path.name)
    csv = temp / (zip_path.stem + ".csv")
    parcial = saida.with_suffix(".parquet.part")
    colunas = ", ".join(f"'{c}': 'VARCHAR'" for c in LEIAUTE[grupo].split())
    try:
        extrair_utf8(zip_path, csv)
        con.execute("DROP TABLE IF EXISTS reject_errors")
        con.execute("DROP TABLE IF EXISTS reject_scans")
        con.execute(
            f"CREATE OR REPLACE TEMP TABLE bruto AS SELECT * FROM read_csv({sql_texto(csv.as_posix())}, "
            f"delim={sql_texto(SEPARADOR)}, quote='', escape='', header=false, auto_detect=false, columns={{{colunas}}}, "
            "strict_mode=false, store_rejects=true)"
        )
        lidas = con.execute("SELECT count(*) FROM bruto").fetchone()[0]
        rejeitadas = con.execute("SELECT count(DISTINCT line) FROM reject_errors").fetchone()[0]
        if lidas == 0 or rejeitadas > LIMITE_REJEITADAS * (lidas + rejeitadas):
            raise ValueError(f"{zip_path.name}: {lidas} linhas lidas e {rejeitadas} rejeitadas")
        con.execute(
            f"COPY (SELECT {SELECAO[grupo]} FROM bruto {FILTRO.get(grupo, '')}) "
            f"TO {sql_texto(parcial.as_posix())} (FORMAT parquet, COMPRESSION zstd)"
        )
        gravadas = con.execute(f"SELECT count(*) FROM read_parquet({sql_texto(parcial.as_posix())})").fetchone()[0]
        con.execute("DROP TABLE bruto")
        parcial.replace(saida)
        return {"lidas": lidas, "rejeitadas": rejeitadas, "gravadas": gravadas}
    finally:
        csv.unlink(missing_ok=True)
        parcial.unlink(missing_ok=True)


def mes_mais_recente(dados: Path) -> str:
    meses = sorted(p.name for p in (dados / "cnpj").glob("????-??") if p.is_dir())
    if not meses:
        raise SystemExit(f"Nenhum mês em {dados / 'cnpj'}. Rode scripts/baixar_dados.py.")
    return meses[-1]


def conectar(memoria: str, temp: Path) -> duckdb.DuckDBPyConnection:
    con = duckdb.connect()
    con.execute(f"SET memory_limit={sql_texto(memoria)}")
    con.execute(f"SET temp_directory={sql_texto(temp.as_posix())}")
    con.execute("SET preserve_insertion_order=false")
    return con


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dados", default=DADOS)
    ap.add_argument("--mes")
    ap.add_argument("--memoria", default="16GB")
    args = ap.parse_args(argv)

    dados = Path(args.dados)
    mes = args.mes or mes_mais_recente(dados)
    origem = dados / "cnpj" / mes
    zips = sorted(p for p in origem.glob("*.zip") if grupo_de(p.name) in LEIAUTE)
    if not zips:
        raise SystemExit(f"Nenhum ZIP em {origem}")

    destino = dados / "tratado" / mes
    temp = dados / "temp"
    temp.mkdir(parents=True, exist_ok=True)
    livre = shutil.disk_usage(temp).free
    if livre < 30e9:
        print(f"Aviso: só {livre / 1e9:.0f} GB livres; o processamento usa espaço temporário.")
    manifesto_path = destino / "manifesto.json"
    manifesto = json.loads(manifesto_path.read_text(encoding="utf-8")) if manifesto_path.exists() else {}

    con = conectar(args.memoria, temp)
    for i, z in enumerate(zips, 1):
        pasta = destino / grupo_de(z.name).lower()
        pasta.mkdir(parents=True, exist_ok=True)
        saida = pasta / f"{z.stem}.parquet"
        if saida.exists() and manifesto.get(z.name, {}).get("bytes_zip") == z.stat().st_size:
            print(f"[{i}/{len(zips)}] ok (já convertido) {z.name}")
            continue
        inicio = time.time()
        print(f"[{i}/{len(zips)}] {z.name}...", flush=True)
        info = converter(con, z, saida, temp)
        manifesto[z.name] = {**info, "bytes_zip": z.stat().st_size}
        manifesto_path.write_text(json.dumps(manifesto, indent=2), encoding="utf-8")
        print(f"    lidas {info['lidas']:,} | gravadas {info['gravadas']:,} | "
              f"rejeitadas {info['rejeitadas']} | {time.time() - inicio:.0f} s")
    print(f"\nConcluído. Parquet em {destino}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
