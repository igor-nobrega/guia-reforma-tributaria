"""Agrupa empresas parecidas por divisão CNAE e exporta os resumos usados pelo site.

MEI fica fora do agrupamento (já é um grupo definido por lei), assim como agro,
financeiro, imobiliário e entidades não empresariais. Uso:
  uv run python -m pipeline.modelo
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

import numpy as np
from sklearn.cluster import HDBSCAN, MiniBatchKMeans
from sklearn.metrics import adjusted_rand_score, davies_bouldin_score, silhouette_score

from pipeline.ingestao import DADOS, conectar, mes_mais_recente, sql_texto

FORA_DO_ESCOPO = ("01", "02", "03", "64", "65", "66", "68")
AMOSTRA_TREINO = 60_000
AMOSTRA_AVALIACAO = 4_000
MINIMO_PARA_MODELO = 500
MINIMO_POR_GRUPO = 10
GANHO_MINIMO = 0.02  # silhueta acima da regra para valer a pena
ESTABILIDADE_MINIMA = 0.80

# as quatro primeiras são numéricas (padronizadas); as demais valem 0 ou 1
VARIAVEIS = ["idade", "log_capital", "n_secundarios", "log_municipio",
             "simples", "epp", "demais_portes", "empresario_individual", "sociedade_anonima"]
NUMERICAS = 4


def amostrar(con, base: Path) -> None:
    tabela = f"read_parquet({sql_texto(base.as_posix())})"
    fora = ",".join(sql_texto(d) for d in FORA_DO_ESCOPO)
    con.execute(f"""
        CREATE OR REPLACE TEMP TABLE tamanho AS
        SELECT municipio_ibge, log10(count(*)) AS log_municipio FROM {tabela} GROUP BY 1
    """)
    con.execute(f"""
        CREATE OR REPLACE TEMP TABLE amostra AS
        SELECT left(e.cnae_principal, 2) AS divisao,
               least(greatest(coalesce(date_diff('year', e.data_inicio, current_date), 0), 0), 80) AS idade,
               log10(1 + greatest(coalesce(e.capital_social, 0), 0)) AS log_capital,
               least(e.n_secundarios, 20) AS n_secundarios,
               coalesce(t.log_municipio, 0) AS log_municipio,
               e.simples::INT AS simples,
               coalesce(e.porte = '03', false)::INT AS epp,
               coalesce(e.porte = '05', false)::INT AS demais_portes,
               coalesce(e.natureza_juridica = '2135', false)::INT AS empresario_individual,
               coalesce(left(e.natureza_juridica, 3) = '204', false)::INT AS sociedade_anonima,
               coalesce(e.capital_social, 0) AS capital,
               hash(e.cnpj_basico || e.cnpj_ordem) AS ordem
        FROM {tabela} e LEFT JOIN tamanho t USING (municipio_ibge)
        WHERE NOT e.mei AND left(e.natureza_juridica, 1) = '2'
          AND left(e.cnae_principal, 2) NOT IN ({fora})
        QUALIFY row_number() OVER (PARTITION BY left(e.cnae_principal, 2)
                                   ORDER BY hash(e.cnpj_basico || e.cnpj_ordem)) <= {AMOSTRA_TREINO}
    """)


def padronizar(bruto: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    media = np.zeros(bruto.shape[1])
    desvio = np.ones(bruto.shape[1])
    media[:NUMERICAS] = bruto[:, :NUMERICAS].mean(axis=0)
    desvio[:NUMERICAS] = np.where(bruto[:, :NUMERICAS].std(axis=0) > 0, bruto[:, :NUMERICAS].std(axis=0), 1)
    x = (bruto - media) / desvio
    x[:, :NUMERICAS] = np.clip(x[:, :NUMERICAS], -4, 4)
    return x, media, desvio


def grupos_por_regra(bruto: np.ndarray) -> np.ndarray:
    """Baseline sem ML: porte (ME, EPP, demais) x faixa de idade (até 2, 3 a 9, 10 ou mais)."""
    porte = bruto[:, VARIAVEIS.index("epp")] + 2 * bruto[:, VARIAVEIS.index("demais_portes")]
    idade = np.digitize(bruto[:, VARIAVEIS.index("idade")], [3, 10])
    return (porte * 3 + idade).astype(int)


def silhueta(x: np.ndarray, rotulos: np.ndarray) -> float:
    n = len(np.unique(rotulos))
    return float(silhouette_score(x, rotulos)) if 1 < n < len(x) else -1.0


def avaliar(x: np.ndarray, bruto: np.ndarray) -> tuple[dict, np.ndarray, MiniBatchKMeans]:
    rng = np.random.default_rng(42)
    idx = rng.permutation(len(x))[:AMOSTRA_AVALIACAO]
    amostra = x[idx]
    treinar = lambda k, semente: MiniBatchKMeans(
        n_clusters=k, random_state=semente, n_init=5, batch_size=4096).fit(x)

    melhor = None
    for k in range(3, 7):
        modelo = treinar(k, 0)
        nota = silhueta(amostra, modelo.predict(amostra))
        if melhor is None or nota > melhor[0]:
            melhor = (nota, k, modelo)
    nota, k, modelo = melhor
    rotulos = modelo.predict(amostra)
    estabilidade = float(adjusted_rand_score(rotulos, treinar(k, 1).predict(amostra)))
    regra = grupos_por_regra(bruto)
    nota_regra = silhueta(amostra, regra[idx])

    hdb = HDBSCAN(min_cluster_size=max(15, len(amostra) // 40), copy=True).fit_predict(amostra)
    sem_ruido = hdb >= 0
    usar_ml = nota > nota_regra + GANHO_MINIMO and estabilidade >= ESTABILIDADE_MINIMA
    metricas = {
        "k": k,
        "silhueta_kmeans": round(nota, 3),
        "davies_bouldin": round(float(davies_bouldin_score(amostra, rotulos)), 3) if len(set(rotulos)) > 1 else None,
        "estabilidade_ari": round(estabilidade, 3),
        "silhueta_regra": round(nota_regra, 3),
        "hdbscan_grupos": int(len(set(hdb[sem_ruido]))),
        "hdbscan_parte_ruido": round(float(1 - sem_ruido.mean()), 3),
        "hdbscan_silhueta": round(silhueta(amostra[sem_ruido], hdb[sem_ruido]), 3) if sem_ruido.sum() > 10 else None,
        "escolhido": "kmeans" if usar_ml else "regra",
    }
    return metricas, (modelo.predict(x) if usar_ml else regra), modelo


def descrever(bruto: np.ndarray, capital: np.ndarray, rotulos: np.ndarray, x: np.ndarray, modelo, ml: bool) -> list[dict]:
    grupos = []
    for g in np.unique(rotulos):
        m = rotulos == g
        if m.sum() < MINIMO_POR_GRUPO:
            continue
        col = lambda nome: bruto[m, VARIAVEIS.index(nome)]
        item = {
            "id": int(g),
            "parte": round(float(m.mean()), 4),
            "idade_mediana": float(np.median(col("idade"))),
            "capital_mediano": float(np.median(capital[m])),
            "parte_simples": round(float(col("simples").mean()), 4),
            "parte_epp": round(float(col("epp").mean()), 4),
            "parte_demais_portes": round(float(col("demais_portes").mean()), 4),
            "atividades_secundarias": round(float(col("n_secundarios").mean()), 1),
        }
        if ml:
            item["centro"] = [round(float(v), 4) for v in modelo.cluster_centers_[g]]
        grupos.append(item)
    return grupos


def treinar_divisoes(con) -> tuple[dict, dict]:
    modelos, avaliacao = {}, {}
    divisoes = [d for d, in con.execute(
        f"SELECT divisao FROM amostra GROUP BY 1 HAVING count(*) >= {MINIMO_PARA_MODELO} ORDER BY 1").fetchall()]
    for i, divisao in enumerate(divisoes, 1):
        dados = con.execute(f"SELECT {', '.join(VARIAVEIS)}, capital FROM amostra "
                            "WHERE divisao = ? ORDER BY ordem", [divisao]).fetchnumpy()
        bruto = np.column_stack([np.asarray(dados[v], dtype=float) for v in VARIAVEIS])
        capital = np.asarray(dados["capital"], dtype=float)
        x, media, desvio = padronizar(bruto)
        metricas, rotulos, modelo = avaliar(x, bruto)
        metricas["amostra"] = len(x)
        ml = metricas["escolhido"] == "kmeans"
        modelos[divisao] = {
            "metodo": metricas["escolhido"],
            "media": [round(float(v), 4) for v in media],
            "desvio": [round(float(v), 4) for v in desvio],
            "grupos": descrever(bruto, capital, rotulos, x, modelo, ml),
        }
        avaliacao[divisao] = metricas
        print(f"[{i}/{len(divisoes)}] divisão {divisao}: {metricas['escolhido']} "
              f"(silhueta {metricas['silhueta_kmeans']} x regra {metricas['silhueta_regra']})", flush=True)
    return modelos, avaliacao


def gravar(caminho: Path, objeto) -> None:
    caminho.parent.mkdir(parents=True, exist_ok=True)
    caminho.write_text(json.dumps(objeto, ensure_ascii=False, separators=(",", ":"), default=float) + "\n", encoding="utf-8")


def nomes_municipios(caminho: Path) -> dict[str, tuple[str, str]]:
    nomes = {}
    for m in json.loads(caminho.read_text(encoding="utf-8-sig")):
        regiao = m.get("microrregiao")
        uf = (regiao["mesorregiao"]["UF"] if regiao else m["regiao-imediata"]["regiao-intermediaria"]["UF"])["sigla"]
        nomes[str(m["id"])] = (m["nome"], uf)
    return nomes


def exportar(con, agregado: Path, tratado: Path, referencias: Path, site: Path) -> int:
    """Grava site/dados. Cada setor é [ativas, parte_mei, parte_simples, idade, capital]."""
    temp = site.with_name(site.name + ".novo")
    shutil.rmtree(temp, ignore_errors=True)
    campos = "ativas, parte_mei, parte_simples, idade_mediana, capital_mediano"
    ler = lambda nome: f"read_parquet({sql_texto((agregado / nome).as_posix())})"

    por_uf: dict = {}
    for uf, cnae, *v in con.execute(f"SELECT uf, cnae_principal, {campos} FROM {ler('setor_uf.parquet')} "
                                    "ORDER BY 1, 2").fetchall():
        por_uf.setdefault(cnae[:2], {}).setdefault(uf, {})[cnae] = v
    for divisao, conteudo in por_uf.items():
        gravar(temp / "setores" / f"{divisao}.json", conteudo)

    por_municipio: dict = {}
    for uf, ibge, cnae, *v in con.execute(
            f"SELECT uf, municipio_ibge, cnae_principal, {campos} FROM {ler('setor_municipio.parquet')} "
            "WHERE municipio_ibge IS NOT NULL ORDER BY 1, 2, 3").fetchall():
        por_municipio.setdefault(uf, {}).setdefault(ibge, {})[cnae] = v
    for uf, conteudo in por_municipio.items():
        gravar(temp / "municipios" / f"{uf}.json", conteudo)

    nomes = nomes_municipios(referencias / "ibge_municipios.json")
    tamanhos = dict(con.execute("SELECT municipio_ibge, log_municipio FROM tamanho "
                                "WHERE municipio_ibge IS NOT NULL ORDER BY 1").fetchall())
    gravar(temp / "lista_municipios.json",
           {k: [n, uf, round(tamanhos.get(k, 0), 3)] for k, (n, uf) in sorted(nomes.items())})
    cnaes = con.execute(f"SELECT codigo, descricao FROM read_parquet("
                        f"{sql_texto((tratado / 'cnaes' / '*.parquet').as_posix())}) ORDER BY 1").fetchall()
    gravar(temp / "cnaes.json", {c: d.replace('""', '"') for c, d in cnaes})
    return len(por_uf)


def relatorio(avaliacao: dict, mes: str) -> str:
    total = len(avaliacao)
    ml = sum(a["escolhido"] == "kmeans" for a in avaliacao.values())
    linhas = [f"# Avaliação dos agrupamentos ({mes})", "",
              f"K-Means escolhido em {ml} de {total} divisões CNAE; nas demais vale a regra porte x idade.", "",
              "| Divisão | Amostra | k | Silhueta K-Means | Silhueta regra | Estabilidade | HDBSCAN (grupos / ruído) | Escolhido |",
              "|---|---|---|---|---|---|---|---|"]
    linhas += [f"| {d} | {a['amostra']} | {a['k']} | {a['silhueta_kmeans']} | {a['silhueta_regra']} | "
               f"{a['estabilidade_ari']} | {a['hdbscan_grupos']} / {a['hdbscan_parte_ruido']} | {a['escolhido']} |"
               for d, a in sorted(avaliacao.items())]
    return "\n".join(linhas) + "\n"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dados", default=DADOS)
    ap.add_argument("--mes")
    ap.add_argument("--memoria", default="16GB")
    ap.add_argument("--projeto", default=str(Path(__file__).resolve().parents[1]))
    args = ap.parse_args(argv)
    dados, projeto = Path(args.dados), Path(args.projeto)
    mes = args.mes or mes_mais_recente(dados)
    agregado, tratado = dados / "agregado" / mes, dados / "tratado" / mes
    temp = dados / "temp"
    temp.mkdir(parents=True, exist_ok=True)

    con = conectar(args.memoria, temp)
    print("Sorteando a amostra...", flush=True)
    amostrar(con, agregado / "estabelecimentos.parquet")
    modelos, avaliacao = treinar_divisoes(con)

    site = projeto / "site" / "dados"
    divisoes = exportar(con, agregado, tratado, dados / "referencias", site)
    novo = site.with_name(site.name + ".novo")
    gravar(novo / "modelos.json", {"variaveis": VARIAVEIS, "numericas": NUMERICAS, "divisoes": modelos})
    gravar(novo / "meta.json", {"competencia": mes, "minimo_por_grupo": MINIMO_POR_GRUPO,
                                "fonte": "Dados Abertos do CNPJ, Receita Federal"})
    # só substitui a versão anterior quando tudo foi gravado
    shutil.rmtree(site, ignore_errors=True)
    novo.replace(site)
    (projeto / "docs").mkdir(exist_ok=True)
    (projeto / "docs" / "AVALIACAO_MODELO.md").write_text(relatorio(avaliacao, mes), encoding="utf-8")

    arquivos = [p for p in site.rglob("*.json")]
    tamanho = sum(p.stat().st_size for p in arquivos)
    ml = sum(a["escolhido"] == "kmeans" for a in avaliacao.values())
    print(f"\nmodelos treinados            {len(avaliacao)}")
    print(f"escolheram k-means           {ml}")
    print(f"divisões com resumo por UF   {divisoes}")
    print(f"arquivos em site/dados       {len(arquivos)}")
    print(f"tamanho em MB                {tamanho / 1e6:.1f}")
    print(f"maior arquivo em MB          {max(p.stat().st_size for p in arquivos) / 1e6:.1f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
