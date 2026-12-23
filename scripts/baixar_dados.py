"""Baixa as bases oficiais do Guia da Reforma Tributária (só biblioteca padrão).

Uso:
  python baixar_dados.py --listar          mostra o que seria baixado
  python baixar_dados.py --so-referencias  só as tabelas pequenas
  python baixar_dados.py                   tudo (mês completo mais recente)
  python baixar_dados.py --explorar        lista a raiz do compartilhamento da RFB
"""
from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import json
import os
import re
import shutil
import sys
import time
import urllib.error
import urllib.request
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import quote, unquote

TOKEN = os.getenv("RT_RFB_TOKEN", "YggdBLfdninEJX9")  # token público da RFB
BASE_RFB = os.getenv(
    "RT_RFB_URL", f"https://arquivos.receitafederal.gov.br/public.php/dav/files/{TOKEN}"
).rstrip("/")
DESTINO_PADRAO = os.getenv("RT_DADOS", r"C:\projetos\DadosBrutos")

# Socios fica de fora de propósito: dado pessoal, sem uso no projeto (LGPD).
OBRIGATORIOS = (
    [f"Empresas{i}.zip" for i in range(10)]
    + [f"Estabelecimentos{i}.zip" for i in range(10)]
    + ["Simples.zip", "Cnaes.zip", "Municipios.zip", "Naturezas.zip"]
)

REFERENCIAS = {
    "ibge_municipios.json": "https://servicodados.ibge.gov.br/api/v1/localidades/municipios",
    "ibge_cnae_subclasses.json": "https://servicodados.ibge.gov.br/api/v2/cnae/subclasses",
    "rfb_municipios_tom_ibge.csv": "https://www.gov.br/receitafederal/dados/municipios.csv",
    "ncm_vigente.json": "https://portalunico.siscomex.gov.br/classif/api/publico/nomenclatura/download/json",
    "cnpj_layout.pdf": "https://www.gov.br/receitafederal/dados/cnpj-metadados.pdf",
}

TENTATIVAS = 6
BLOCO = 1024 * 1024
ESPERA = float(os.getenv("RT_ESPERA", "3"))


def abrir(url: str, metodo: str = "GET", cabecalhos: dict | None = None):
    h = {"User-Agent": "guia-reforma-tributaria/0.1", **(cabecalhos or {})}
    if url.startswith(BASE_RFB):
        h["Authorization"] = "Basic " + base64.b64encode(f"{TOKEN}:".encode()).decode()
    req = urllib.request.Request(url, headers=h, method=metodo)
    return urllib.request.urlopen(req, timeout=120)


def com_retentativa(funcao, descricao: str):
    for n in range(1, TENTATIVAS + 1):
        try:
            return funcao()
        except urllib.error.HTTPError as e:
            if e.code in (401, 403, 404) or n == TENTATIVAS:
                raise
            erro = e
        except (OSError, ValueError, ET.ParseError) as e:
            if n == TENTATIVAS:
                raise
            erro = e
        print(f"\n  {descricao}: {erro}. Tentativa {n + 1}/{TENTATIVAS}...")
        time.sleep(min(ESPERA * 2 ** (n - 1), 60))


def listar(caminho: str = "") -> list[tuple[str, int, bool]]:
    """Retorna (nome, tamanho, é_pasta) via WebDAV PROPFIND."""
    url = f"{BASE_RFB}/{quote(caminho)}".rstrip("/") + "/"

    def pedir():
        with abrir(url, "PROPFIND", {"Depth": "1"}) as r:
            return ET.fromstring(r.read())

    raiz = com_retentativa(pedir, f"listar /{caminho}")
    atual = unquote(urllib.request.urlparse(url).path).rstrip("/")
    itens = []
    for resp in raiz.findall("{DAV:}response"):
        href = unquote(resp.findtext("{DAV:}href", ""))
        href = urllib.request.urlparse(href).path if "://" in href else href
        href = href.rstrip("/")
        if href == atual:
            continue
        pasta = resp.find(".//{DAV:}collection") is not None
        tamanho = int(resp.findtext(".//{DAV:}getcontentlength") or 0)
        itens.append((href.rsplit("/", 1)[-1], tamanho, pasta))
    return itens


def competencia_completa(mes: str | None = None) -> tuple[str, dict[str, int]]:
    """Acha o mês mais recente que tenha todos os arquivos obrigatórios."""
    for base in ("", "Dados/Cadastros/CNPJ"):
        try:
            itens = listar(base)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                continue
            raise
        meses = sorted(
            (n for n, _, p in itens if p and re.fullmatch(r"\d{4}-\d{2}", n)), reverse=True
        )
        if mes:
            meses = [m for m in meses if m == mes]
        for m in meses:
            caminho = f"{base}/{m}".strip("/")
            arquivos = {n: t for n, t, p in listar(caminho) if not p}
            faltando = [n for n in OBRIGATORIOS if not arquivos.get(n)]
            if not faltando:
                return caminho, {n: arquivos[n] for n in OBRIGATORIOS}
            print(f"Mês {m} incompleto ({len(faltando)} arquivo(s) faltando); ignorado.")
    raise SystemExit(
        "Nenhum mês completo encontrado. Rode com --explorar; a RFB pode ter mudado "
        "o endereço (ajuste RT_RFB_TOKEN ou RT_RFB_URL)."
    )


def sha256(caminho: Path) -> str:
    h = hashlib.sha256()
    with caminho.open("rb") as f:
        while bloco := f.read(BLOCO):
            h.update(bloco)
    return h.hexdigest()


def zip_integro(caminho: Path) -> bool:
    try:
        with zipfile.ZipFile(caminho) as z:
            return z.testzip() is None
    except (zipfile.BadZipFile, OSError):
        return False


def baixar_zip(url: str, destino: Path, tamanho: int) -> None:
    """Download com retomada (HTTP Range), conferência de tamanho e CRC."""
    if destino.exists() and destino.stat().st_size == tamanho and zip_integro(destino):
        print(f"  ok (já existe) {destino.name}")
        return
    parte = destino.with_name(destino.name + ".part")

    def tentar():
        ja = parte.stat().st_size if parte.exists() else 0
        if ja > tamanho:
            parte.unlink()
            ja = 0
        if ja < tamanho:
            cab = {"Range": f"bytes={ja}-"} if ja else {}
            with abrir(url, cabecalhos=cab) as r:
                retomou = ja and r.status == 206
                feito = ja if retomou else 0
                with parte.open("ab" if retomou else "wb") as f:
                    while bloco := r.read(BLOCO):
                        f.write(bloco)
                        feito += len(bloco)
                        print(f"\r  {destino.name}: {feito / tamanho:6.1%}", end="", flush=True)
        if parte.stat().st_size != tamanho:
            raise OSError(f"tamanho {parte.stat().st_size} diferente do esperado {tamanho}")
        if not zip_integro(parte):
            parte.unlink()
            raise OSError("zip corrompido; será baixado novamente")

    com_retentativa(tentar, destino.name)
    parte.replace(destino)
    print(f"\r  ok {destino.name}            ")


def validar_referencia(nome: str, dados: bytes) -> None:
    if nome.endswith(".json"):
        json.loads(dados.decode("utf-8-sig"))
    elif nome.endswith(".pdf") and not dados.startswith(b"%PDF"):
        raise ValueError("resposta não é um PDF")
    elif nome.endswith(".csv") and (dados.lstrip().startswith(b"<") or b";" not in dados[:500]):
        raise ValueError("resposta não é um CSV (provável página HTML)")


def baixar_referencia(nome: str, url: str, pasta: Path) -> None:
    def tentar():
        with abrir(url) as r:
            dados = r.read()
        if dados[:2] == b"\x1f\x8b":  # a API do IBGE pode responder em gzip
            dados = gzip.decompress(dados)
        validar_referencia(nome, dados)
        temp = pasta / (nome + ".part")
        temp.write_bytes(dados)
        temp.replace(pasta / nome)

    com_retentativa(tentar, nome)
    print(f"  ok {nome}")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--destino", default=DESTINO_PADRAO)
    ap.add_argument("--mes", help="AAAA-MM (padrão: mais recente completo)")
    ap.add_argument("--listar", action="store_true")
    ap.add_argument("--explorar", action="store_true")
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--so-referencias", action="store_true")
    g.add_argument("--sem-referencias", action="store_true")
    args = ap.parse_args(argv)

    if args.explorar:
        for nome, tam, pasta in listar():
            print(f"{'PASTA ' if pasta else '      '}{nome}  {tam or ''}")
        return 0

    destino = Path(args.destino)
    falhas: list[str] = []

    if not args.sem_referencias and not args.listar:
        ref = destino / "referencias"
        ref.mkdir(parents=True, exist_ok=True)
        print("Tabelas de referência:")
        for nome, url in REFERENCIAS.items():
            try:
                baixar_referencia(nome, url, ref)
            except Exception as e:  # uma fonte fora do ar não derruba as outras
                print(f"  FALHOU {nome}: {e}\n    baixe manualmente: {url}")
                falhas.append(nome)

    if not args.so_referencias:
        caminho, arquivos = competencia_completa(args.mes)
        total = sum(arquivos.values())
        print(f"CNPJ {caminho}: {len(arquivos)} arquivos, {total / 1e9:.2f} GB")
        if args.listar:
            for nome, tam in arquivos.items():
                print(f"  {nome:24} {tam / 1e6:10.1f} MB")
            return 0
        pasta = destino / "cnpj" / caminho.rsplit("/", 1)[-1]
        pasta.mkdir(parents=True, exist_ok=True)
        falta = sum(
            t for n, t in arquivos.items()
            if not (pasta / n).exists() or (pasta / n).stat().st_size != t
        )
        livre = shutil.disk_usage(pasta).free
        if livre < falta + 5e9:
            raise SystemExit(f"Disco insuficiente: livre {livre/1e9:.1f} GB, preciso de {falta/1e9+5:.1f} GB.")
        manifesto = {}
        for nome, tam in arquivos.items():
            try:
                baixar_zip(f"{BASE_RFB}/{quote(caminho)}/{nome}", pasta / nome, tam)
                manifesto[nome] = {"bytes": tam, "sha256": sha256(pasta / nome)}
            except Exception as e:
                print(f"\n  FALHOU {nome}: {e}")
                falhas.append(nome)
        (pasta / "manifesto.json").write_text(json.dumps(manifesto, indent=2), encoding="utf-8")

    if falhas:
        print(f"\n{len(falhas)} falha(s): {', '.join(falhas)}. Rode de novo para retomar.")
        return 1
    print("\nConcluído sem falhas.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
