# Guia da Reforma Tributária

Simulador para empresários e contadores compararem a carga tributária de 2026 a 2033, a partir do CNPJ e de poucos números.

**Site:** https://igor-nobrega.github.io/guia-reforma-tributaria/

> Ferramenta de estudo e simulação. Não substitui a análise de um contador ou advogado.

## O que faz

| Tela | Entrega |
|---|---|
| CNPJ | Cadastro público, enquadramento provável por CNAE, empresas com a mesma atividade na cidade e no estado, grupo do setor |
| Seus números | Faturamento, folha, pró-labore, compras com crédito, vendas B2B, ISS/ICMS e reduções |
| Resultados | Hoje x 2027–2033 em quatro regimes, repasse ao preço de 100%, 80% ou 60%, MEI x microempresa, melhor pró-labore, gráfico e PDF |
| Engenharia de produto | Casos clássicos e hipóteses para o CNAE da empresa |

Há painel de acessibilidade (fonte, tema claro e escuro, alto contraste) e layout para celular.

## Arquitetura

```mermaid
flowchart LR
  RFB[CNPJ aberto da Receita] --> P
  IBGE[Municípios IBGE] --> P
  subgraph PC [No computador local]
    P[Python + DuckDB: Parquet] --> M[scikit-learn: perfis]
  end
  M --> J[JSON agregado em site/dados]
  J --> S[GitHub Pages: HTML, CSS e JS]
  R[Regras fiscais em JSON] --> S
  API[BrasilAPI ou Minha Receita] --> S
```

- O site é estático: não há servidor nem banco de dados no ar.
- O imposto é calculado por **regras determinísticas**, com fonte, vigência e status. O machine learning apenas agrupa empresas parecidas.
- Faturamento e demais números digitados não saem do navegador. O CNPJ consultado é enviado a um serviço público de terceiros.

```
site/        páginas, motor de cálculo (js/motor), regras e dados agregados
pipeline/    ingestão, perfis e modelo (Python)
scripts/     download das bases, cálculo pelo terminal e servidor local
tests/       testes em JavaScript e Python
docs/        planejamento, fontes, ficha e avaliação do modelo, pitches
```

## Rodar localmente

Preparação do Windows 11: [docs/SETUP_WINDOWS.md](docs/SETUP_WINDOWS.md). Para apenas abrir o site:

```powershell
uv run --no-project python scripts/servir.py   # http://localhost:8000
```

Testes:

```powershell
$env:UV_PROJECT_ENVIRONMENT = "C:\dev\venvs\reforma"
node --test tests/*.test.js tests/regras.test.mjs
uv sync
uv run python -m unittest discover -s tests
```

Cálculo pelo terminal (`simples`, `mei`, `geral`, `hibrido`, `comparar`, `prolabore`):

```powershell
node scripts/calcular.js comparar --atual simples --anexo III --atividade servicos --receita 600000 --folha 120000 --iss 5
```

## Atualizar os dados (mensal)

```powershell
$env:UV_PROJECT_ENVIRONMENT = "C:\dev\venvs\reforma"
uv run python scripts/baixar_dados.py
uv run python -m pipeline.ingestao
uv run python -m pipeline.perfil
uv run python -m pipeline.modelo
git add site/dados docs/AVALIACAO_MODELO.md
git commit -m "data: competencia AAAA-MM"
git push
```

Os arquivos brutos ficam em `C:\projetos\DadosBrutos`, fora do repositório. Cada `push` na `main` roda os testes e, se passarem, publica o site.

## O projeto fase a fase

| Fase | O que foi feito | Commits principais |
|---|---|---|
| 0. Ambiente e dados | Planejamento e download com retomada e conferência | `chore: estrutura inicial`, `feat(dados)` |
| 1. Regras | Simples, MEI, Presumido, Real, transição CBS/IBS | `feat(regras)` |
| 2. Motor | Regimes, Fator R, híbrido, repasse, pró-labore e dividendos | `feat(motor)` |
| 3. Engenharia de dados | ZIP para Parquet, qualidade e agregados | `feat(pipeline)`, `fix(pipeline)` |
| 4. Machine learning | Agrupamentos comparados com uma regra simples | `feat(ml)`, `data` |
| 5. Interface | CNPJ, dados fiscais, resultados, gráfico, PDF | `feat(ui)` |
| 6. Engenharia de produto | Slider de casos e análise por CNAE | `feat(produtos)` |
| 7. Publicação | GitHub Pages, documentação e pitches | `ci`, `docs` |

O [planejamento inicial](docs/PLANEJAMENTO.md) é um registro histórico; o que vale é este README.

## Limites conhecidos

- **Fontes:** boa parte das regras veio de fontes secundárias (`secundaria`) ou é `premissa`. As alíquotas de IBS e CBS de 2029 em diante são premissas (26,5% a 29% somadas).
- **Fora do cálculo:** agro, imobiliário, setor financeiro, ICMS-ST, monofásico, IPI e Seletivo na comparação de regimes, benefícios estaduais, desoneração da folha.
- **Simples acima de R$ 3,6 milhões:** não entra na comparação.
- **Mercado:** não prevê perda de vendas quando o preço sobe.
- **Enquadramento por CNAE e engenharia de produto:** são hipóteses; a base não informa a lista de produtos.
- **Imagens e marcas** dos casos são ilustrativas e pertencem aos titulares.

## Documentos

[Fontes de dados](docs/FONTES_DE_DADOS.md) · [Ficha do modelo](docs/FICHA_DO_MODELO.md) · [Avaliação](docs/AVALIACAO_MODELO.md) · [Pitch técnico](docs/PITCH_TECNICO.md) · [Pitch geral](docs/PITCH_GERAL.md)
