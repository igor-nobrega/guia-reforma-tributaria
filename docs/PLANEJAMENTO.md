# Guia da Reforma Tributária: planejamento

Base legal conferida por busca na web em 22/12/2026, em boa parte em fontes secundárias. **Escopo da primeira versão: comércio, serviços, indústria e MEI.** Agro, imobiliário e setor financeiro ficam para depois. Cada regra será conferida no texto oficial na Fase 1.

## 1. Análise crítica: o que precisa mudar no escopo

| # | Problema | Decisão proposta |
|---|---|---|
| 1 | GitHub Pages é estático. Não roda Python nem consulta dezenas de milhões de CNPJs. | Pipeline roda na sua máquina e publica apenas agregados em JSON. O cálculo roda no navegador. |
| 2 | A base do CNPJ não tem faturamento, folha, % B2B nem impostos pagos. | O ML agrupa perfis. Não "prevê economia". A tela 1 mostra o perfil dos pares, não o imposto dos concorrentes. |
| 3 | Economia na tela 1, só com o CNPJ, seria chute. | Tela 1 mostra oportunidades qualitativas. Valores em R$ só depois da tela 2. |
| 4 | Os exemplos de engenharia de produto são, em boa parte, do sistema antigo (ver seção 5). | O módulo vira "Classificação e portfólio", com efeito ano a ano. |
| 5 | "Transição 2027–2032" não é um número único. | Mostrar uma curva anual de 2026 a 2033. |
| 6 | As alíquotas de IBS de 2029 em diante não estão fixadas. | Premissa editável, sempre rotulada, com faixa (baixa, central, alta). |
| 7 | Simples Híbrido tem janelas. A de jan–jun/2027 fechou (opção até 30/10/2026, cancelamento até 20/12/2026). | O app mostra a próxima janela: 1 a 31/03/2027, para jul–dez/2027. |
| 8 | Faltam dividendos e pró-labore (Lei 15.270/2025). Sem isso a otimização do sócio sai errada. | Incluir a visão empresa + sócio. |
| 9 | Faltam itens que pesam no "quanto pago hoje": ICMS-ST, PIS/Cofins monofásico, ISS municipal, RAT/FAP, desoneração da folha, benefícios estaduais. | A tela 2 pergunta o essencial. O que não for tratado aparece como "fora do cálculo". |
| 10 | Imunes, isentas, setor financeiro, agro e imobiliário têm regras próprias. | Fora da primeira versão, com aviso na tela. MEI está **dentro**. |
| 11 | O CNPJ alfanumérico começou em 2026. | Validador aceita letras desde o início. |
| 12 | Dados pessoais: razão social de empresário individual pode conter CPF; a base de sócios é pessoal. | Não baixar Sócios. Publicar só agregados com pelo menos 10 empresas por grupo. |

**Sobre prazo:** a CBS começa em 01/03/2027 (liminar do STF). Por isso o motor de cálculo vem antes dos dados e do visual.

**Sobre "sem erros":** nenhum simulador tributário nasce infalível. O controle é: regra com fonte, teste com cálculo manual e revisão por um contador antes de divulgar valores.

## 2. Base legal

| Tema | Situação |
|---|---|
| EC 132/2023, LC 214/2025 | Criam CBS, IBS e Imposto Seletivo |
| STF, ADIs 8053 e 8071 (21/12/2026) | Cobrança de CBS, novas alíquotas de IBS e Seletivo só a partir de 01/03/2027. Liminar em vigor, pendente do plenário |
| LC 238/2026 | MEI: limite de R$ 110 mil em 2027 e R$ 140 mil em 2028, até 2 empregados |
| CBS 2027 | Resolução do Senado 61/2026: referência de 10,5%. Cobrança padrão de 10,4% + IBS de 0,1% |
| LC 224/2025 e LC 239/2026 | Lucro Presumido: acréscimo na presunção passa de 10% para 20%, só sobre a receita acima de R$ 5 milhões/ano. IRPJ desde 01/01/2027, CSLL desde 01/03/2027 |
| Resoluções CGSN 186, 190, 194/2026 | Opção pelo regime regular de IBS/CBS, por semestre |
| IPI | Alíquota zero a partir de 2027, salvo produtos ligados à Zona Franca de Manaus e a regra de convivência com o Seletivo (EC 143/2026) |
| Imposto Seletivo | MP 1.399/2026 (PL 6.155/2026 aguardava sanção em 11/12). **Conferir na Fase 1** |
| Lei 15.270/2025 | Tributação de dividendos e imposto mínimo da pessoa física |

### Linha do tempo do consumo

| Ano | Regra |
|---|---|
| 2026 | Ano-teste de CBS e IBS. É a base "hoje" |
| jan–fev/2027 | Regime vigente em 31/12/2026 |
| mar/2027–2028 | CBS plena, IBS 0,1%, fim de PIS/Cofins |
| 2029 a 2032 | ICMS e ISS a 90%, 80%, 70% e 60%; IBS sobe |
| 2033 | Fim de ICMS e ISS |

## 3. Motor de cálculo

Regras em arquivos JSON versionados (`site/regras/`), cada uma com fonte, vigência e status (`oficial` ou `premissa`). Funções puras em JavaScript, usadas pelo site e pelos testes. **Não haverá um segundo motor em Python.** Valores em centavos.

Cenários:
1. Simples padrão (Anexos I a V, RBT12, Fator R de 28%, sublimite de R$ 3,6 milhões, teto de R$ 4,8 milhões).
2. Simples híbrido (DAS sem IBS/CBS + débito menos crédito por fora).
3. Lucro Presumido (LC 224/239, adicional de IRPJ, CPP sobre folha).
4. Lucro Real (IRPJ/CSLL sobre lucro, créditos).
5. MEI (DAS fixo), quando elegível. Inclui o comparativo MEI x microempresa e o efeito de o cliente B2B receber pouco crédito.

### Ponto de equilíbrio sem perder competitividade
- Custo do cliente B2B = preço − crédito que ele aproveita.
- Cliente B2B: o preço pode mudar até manter o custo dele igual.
- Cliente B2C: preço final mantido (o app permite simular repasse).
- Para cada regime: resultado líquido = receita − custos − folha − todos os tributos.
- Variando o % B2B de 0 a 100, o app acha onde os regimes se cruzam. Também varia o % de despesas creditáveis e o Fator R.

O "melhor regime" é o de maior dinheiro líquido, não o de menor imposto. Regimes inelegíveis aparecem bloqueados com o motivo.

## 4. Arquitetura

```
Receita / IBGE ──> C:\projetos\DadosBrutos   (fora do Git)
                      │ Python + DuckDB: ZIP → Parquet → perfis
                      │ scikit-learn: clusters
                      ▼
                 site/dados/*.json  (agregados, por CNAE e UF)
                      ▼
GitHub Pages: HTML + CSS + JS puro ──> consulta CNPJ em API pública
```

```
2027_ReformaTributaria/
├── docs/            planejamento, fontes, ficha do modelo, pitches
├── scripts/         download
├── pipeline/        ingestão, perfis, clusters, exportação
├── site/            index.html, css/, js/motor/, regras/, dados/
├── tests/           Python e JavaScript
├── .github/workflows/  testes e publicação
├── .vscode/
└── pyproject.toml
```

- Sem React, sem npm no projeto, logo sem `node_modules`. Testes JS com `node --test`.
- Sem Docker e sem servidor de banco. DuckDB processa em disco, com limite de 16 GB de RAM.
- Consulta de CNPJ: BrasilAPI, depois Minha Receita, depois preenchimento manual. São serviços de terceiros: podem falhar ou estar defasados. O CNPJ digitado é enviado a eles, e a tela avisa.
- Nada do que o usuário digita sobre faturamento sai do navegador.

## 5. Classificação e portfólio (engenharia de produto)

| Exemplo | Origem do ganho | O que muda |
|---|---|---|
| Bombom x wafer | IPI | O IPI vai a zero em 2027 para a maioria dos itens. Conferir se o NCM está nas listas da Zona Franca |
| Sorvete x sobremesa láctea | PIS/Cofins | PIS/Cofins acabam em 2027. Reavaliar pelos anexos da LC 214 |
| Crocs | Classificação na importação (disputa aduaneira) | Não é tributo sobre consumo interno; a reforma não resolve. Fica como estudo de caso |

Onde ainda pode haver ganho: itens com redução de 60% ou 30%, alíquota zero (cesta básica), Imposto Seletivo (ex.: teor de açúcar em bebidas) e, até 2032, ICMS por NCM.

O módulo recebe o NCM ou NBS, mostra o tratamento por ano, compara com uma alternativa e calcula a diferença anual. Sempre com os avisos: exige mudança real de composição ou processo (não basta trocar o nome), há risco de autuação, e vale considerar consulta formal ao Fisco.

## 6. Dados e machine learning

**Camadas:** bruto (ZIP) → tratado (Parquet tipado) → agregado (JSON publicado).

**Cuidados:** arquivos em Latin-1, separador `;`, sem cabeçalho; CNPJ como texto; código de município da Receita (TOM) convertido para IBGE; só empresas ativas; CNAE principal e secundários.

**Perfis de cadeia (B2B/B2C, mão de obra x insumos):** não estão no CNPJ. Virão de tabela por CNAE apoiada em pesquisas do IBGE (PIA, PAS, PAC e tabelas de recursos e usos). O usuário pode sobrescrever.

**Clusterização:**
- Variáveis: porte, idade, capital social (log), natureza jurídica, nº de filiais, nº de CNAEs secundários, Simples, tamanho do município.
- Modelo principal: MiniBatchKMeans por divisão CNAE (escala bem em 24 GB).
- Comparação: HDBSCAN em amostra e um agrupamento simples por regra.
- Avaliação: silhueta, Davies-Bouldin e estabilidade entre sementes (ARI).
- Se o modelo não superar a regra simples, o app usa a regra e a documentação diz isso.
- Treino local; o navegador recebe só o perfil de cada grupo.

## 7. Interface

Visual glassmorphism, responsivo, claro e escuro, contraste legível (WCAG AA).

1. **CNPJ:** dados públicos, CNAEs, perfil dos pares na região, oportunidades a investigar.
2. **Seus números:** faturamento 12 meses, folha, pró-labore, sócios, despesas com e sem crédito, lucro estimado, % B2B, % de clientes no Simples, NCM/NBS. Com valores sugeridos e explicação de cada campo.
3. **Resultado:** quanto paga em 2026, curva 2027–2032, 2033+, com engenharia de produto; melhor cenário, ponto de equilíbrio, premissas e o que ficou fora. Exportar em PDF pelo navegador.

## 8. Testes

- Casos calculados à mão para cada anexo, faixa e limite (inclusive Fator R em 27,99% e 28%).
- Testes de propriedade: imposto nunca negativo; faixas sem degraus indevidos.
- Pipeline testado com amostra sintética e checagem de contagens por etapa.
- Teste de tela (Playwright) rodando no GitHub Actions, sem instalar navegadores no projeto.
- Antes de divulgar: revisão de um contador em pelo menos 5 casos reais anonimizados.

## 9. Fases e commits

Cada fase chega em ZIP, com testes e comandos de commit. Uma fase só começa com a anterior aprovada.

### Fase 0: ambiente e dados
1. `chore: estrutura inicial e planejamento`
2. `feat(dados): script de download com testes`
3. `docs: registra competência baixada`

**Pronto quando:** testes passam no seu PC e o download termina sem falhas.

### Fase 1: regras tributárias
1. `docs(regras): matriz de fontes e vigências`
2. `feat(regras): Simples 2026 e Anexos 2027+`
3. `feat(regras): presumido e real`
4. `feat(regras): transição CBS/IBS e reduções`
5. `test(regras): validação de esquema`

**Pronto quando:** toda regra tem fonte oficial ou está marcada como premissa.

### Fase 2: motor de cálculo
1. `feat(motor): simples e fator R`
2. `feat(motor): presumido e real`
3. `feat(motor): híbrido e créditos`
4. `feat(motor): curva 2026-2033 e equilíbrio`
5. `feat(motor): pró-labore e dividendos`
6. `test(motor): casos de referência`

**Pronto quando:** todos os casos manuais batem ao centavo.

### Fase 3: engenharia de dados
1. `feat(pipeline): ingestão para Parquet`
2. `feat(pipeline): municípios, CNAE e Simples`
3. `feat(pipeline): perfis setoriais IBGE`
4. `test(pipeline): qualidade e contagens`

**Pronto quando:** contagens conferem e roda dentro da memória.

### Fase 4: machine learning
1. `feat(ml): variáveis e baseline`
2. `feat(ml): clusters e avaliação`
3. `feat(ml): exportação de agregados`
4. `docs(ml): ficha do modelo`

**Pronto quando:** métricas registradas e site/dados dentro dos limites do Pages.

### Fase 5: interface
1. `feat(ui): base visual`
2. `feat(ui): tela CNPJ`
3. `feat(ui): tela de dados fiscais`
4. `feat(ui): resultados e gráficos`
5. `test(ui): fluxo completo`

**Pronto quando:** fluxo funciona no celular e no desktop, inclusive sem a API de CNPJ.

### Fase 6: classificação e portfólio
1. `feat(ncm): tratamento por NCM/NBS`
2. `feat(ncm): comparador e economia anual`
3. `test(ncm): casos e avisos`

### Fase 7: publicação e pitches
1. `ci: testes e deploy no Pages`
2. `docs: README completo`
3. `docs: pitch técnico`
4. `docs: pitch para leigos`
5. tag `v1.0.0`

## 10. Pitches (escritos na Fase 7, com resultados reais)

**Técnico (até 5 min):** problema → arquitetura e por que é estática → volume e tratamento dos dados → por que o imposto é regra determinística e o ML só perfila → métricas e limitações → decisões de classificação de produto.

**Leigo (até 5 min):** "o imposto vai mudar" → história de uma empresa fictícia → três telas → o que o app não faz → convite para conversar.

## 11. Riscos

| Risco | Mitigação |
|---|---|
| Lei ou alíquota muda | Regras em JSON com vigência; revisão mensal |
| RFB muda endereço | URL e token configuráveis; `--explorar` |
| API de CNPJ cai | Segunda API e entrada manual |
| Usuário trata simulação como parecer | Premissas visíveis e aviso em cada resultado |

## 12. Fontes consultadas
- https://www.barbieriadvogados.com/lc-239-2026-lucro-presumido/
- https://www.barbieriadvogados.com/aliquota-cbs-2027/
- https://www.barbieriadvogados.com/regime-regular-ibs-cbs-simples-nacional/
- https://www.gov.br/receitafederal/pt-br/assuntos/noticias/2026/setembro/simples-nacional-2027-entenda-os-novos-prazos-e-faca-sua-escolha-com-consciencia-e-tranquilidade
- https://inventti.com.br/reforma-tributaria-ipi-e-mantido-em-2027-para-produtos-do-imposto-seletivo-e-da-zona-franca-de-manaus/
