# Pitch técnico (até 5 minutos)

Público: gestor de dados. Fale devagar e mostre o site nos blocos 1 e 5.

## 0:00 — O problema
"A reforma tributária troca cinco tributos sobre consumo entre 2026 e 2033. Para o empresário, a pergunta não é a alíquota: é qual regime deixa mais dinheiro sem afastar o cliente. Construí um simulador que parte do CNPJ e responde isso ano a ano."

## 0:40 — Arquitetura
"A restrição era rodar em um notebook e publicar no GitHub Pages, que é estático. Então separei em dois mundos. Offline, um pipeline processa a base aberta do CNPJ. Online, só HTML, JavaScript e JSON agregado. Sem servidor, sem custo, e os números financeiros do usuário não saem do navegador."

## 1:20 — Engenharia de dados
"São dezenas de arquivos compactados, em Latin-1, sem cabeçalho. Fiz download com retomada e conferência de integridade, converti um arquivo por vez para Parquet e juntei com DuckDB, com limite de memória. O resultado são 28,9 milhões de estabelecimentos ativos.

Dois problemas reais apareceram. A Receita não escapa aspas dentro dos nomes, e um leitor comum engolia o resto do arquivo: normalizei o separador antes de ler. E um CNPJ repetido na fonte fazia a junção criar 6 linhas a mais: a checagem de contagem pegou, e passei a deduplicar.

Por privacidade, não gravo razão social nem contatos, não baixo sócios e só publico grupos com 10 ou mais empresas."

## 2:20 — Machine learning, com honestidade
"A base não tem faturamento nem imposto pago. Prever economia com ML seria inventar um alvo. Usei ML só para o que os dados sustentam: agrupar empresas parecidas dentro de cada divisão CNAE, com MiniBatchKMeans, k escolhido por silhueta e HDBSCAN como comparação.

O K-Means só entra se vencer uma regra de porte e idade e se for estável entre duas sementes. Venceu em 20 de 77 divisões; nas outras, uso a regra. Sei que a silhueta favorece o K-Means, e isso está escrito na ficha do modelo."

## 3:10 — Motor fiscal
"Imposto é lei, então é código determinístico. As alíquotas ficam em JSON com fonte, vigência e status: oficial, secundária ou premissa. Valores em centavos, testes com casos calculados à mão e testes de propriedade: cada repartição do Simples soma 100%, o ICMS cede lugar ao IBS em 90, 80, 70 e 60%. Esse último tipo de teste achou uma alíquota desatualizada em duas fontes, corrigida pela LC 227.

No meio do projeto, o STF adiou a CBS para março de 2027. Como a vigência é dado, foi ajustar regras, não reescrever o motor."

## 4:00 — Três achados
"Primeiro: subir o pró-labore para cair no Anexo III economizava 43,7 mil na empresa, mas o ganho real, somando o IR do sócio, era de 2,5 mil.
Segundo: no Simples híbrido, ter clientes empresa não basta. Sem compras com crédito, precisava de 98% de vendas B2B; com compras, 56%.
Terceiro: os casos famosos de engenharia de produto dependiam de IPI e PIS/Cofins, que mudam com a reforma."

## 4:40 — Fechamento
"O que falta: validação por contador em casos reais e conferir nos textos oficiais o que está marcado como secundário. Prefiro dizer isso a prometer precisão que ainda não medi."

---

## Perguntas prováveis
- **Por que não um modelo supervisionado?** Não há variável-alvo observada.
- **Por que DuckDB e não Spark?** O volume cabe em uma máquina; um cluster seria custo sem ganho.
- **Como garante que o cálculo está certo?** Não garanto sozinho: fonte por regra, testes e conferência com DAS real. Falta revisão profissional ampla.
- **Há duplicação de regra entre Python e JavaScript?** O imposto só existe em JavaScript. A fórmula de atribuição de grupo existe nos dois, e é um ponto a cobrir com teste de paridade.
- **Usou IA?** Sim, como apoio no desenvolvimento. Esteja pronto para explicar cada decisão acima com suas palavras e abrir o código.
- **O que faria depois?** Teste de paridade do modelo, textos oficiais em todas as regras e atualização mensal agendada.
