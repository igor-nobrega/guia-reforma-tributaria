# Fontes de dados

**Competência baixada:** ______  **Data do download:** ______

Destino: `C:\projetos\DadosBrutos` (nunca vai para o Git).

## Baixadas pelo script

| Fonte | Endereço | Arquivo |
|---|---|---|
| CNPJ (RFB), pasta por mês | https://arquivos.receitafederal.gov.br/index.php/s/YggdBLfdninEJX9 | `cnpj\AAAA-MM\` |
| WebDAV usado pelo script | https://arquivos.receitafederal.gov.br/public.php/dav/files/YggdBLfdninEJX9/ | idem |
| Layout do CNPJ | https://www.gov.br/receitafederal/dados/cnpj-metadados.pdf | `referencias\cnpj_layout.pdf` |
| Municípios TOM × IBGE | https://www.gov.br/receitafederal/dados/municipios.csv | `referencias\rfb_municipios_tom_ibge.csv` |
| Municípios (IBGE) | https://servicodados.ibge.gov.br/api/v1/localidades/municipios | `referencias\ibge_municipios.json` |
| CNAE subclasses (IBGE) | https://servicodados.ibge.gov.br/api/v2/cnae/subclasses | `referencias\ibge_cnae_subclasses.json` |
| NCM vigente (Siscomex) | https://portalunico.siscomex.gov.br/classif/api/publico/nomenclatura/download/json | `referencias\ncm_vigente.json` |

CNPJ: 24 arquivos (Empresas 0–9, Estabelecimentos 0–9, Simples, Cnaes, Municipios, Naturezas). Na carga de outubro/2026, os três grupos grandes somavam cerca de 7,1 GB compactados. Sócios não é baixado.

Catálogo oficial: https://dados.gov.br/dados/conjuntos-dados/cadastro-nacional-da-pessoa-juridica---cnpj

## Textos legais (transcritos para JSON na Fase 1; não precisa baixar)
Endereços no padrão do Planalto, a confirmar ao abrir:
- https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp123.htm (Simples e Anexos)
- https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm (CBS, IBS, IS)
- https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp224.htm
- https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp227.htm
- https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp239.htm

## A localizar e validar na Fase 3
- Regime tributário por CNPJ (Presumido/Real), publicado pela RFB.
- IBGE: PIA, PAS e PAC (https://sidra.ibge.gov.br) e tabelas de recursos e usos.

## Consulta ao vivo no site (terceiros)
- https://brasilapi.com.br (rota `/api/cnpj/v1/{cnpj}`)
- https://minhareceita.org
