# Ficha do modelo: perfis de empresas

**Para que serve:** situar a empresa consultada entre empresas parecidas da mesma divisão CNAE.
**Para que não serve:** calcular imposto, prever economia, avaliar risco ou crédito. A base não tem faturamento, folha, clientes nem tributos pagos.

## Dados
Cadastro público do CNPJ (Receita Federal), estabelecimentos ativos de natureza empresarial. Ficam fora: MEI (grupo já definido por lei), agro, financeiro, imobiliário e entidades não empresariais. Treino em amostra determinística de até 60 mil por divisão CNAE. Nenhum CNPJ ou nome é publicado.

## Variáveis
Numéricas, padronizadas e limitadas a ±4 desvios: idade, log10 do capital social, nº de CNAEs secundários, log10 do tamanho do município. Binárias: Simples, EPP, demais portes, empresário individual, sociedade anônima.

## Método
- MiniBatchKMeans, k de 3 a 6 escolhido pela silhueta.
- Baseline sem ML: porte x faixa de idade.
- HDBSCAN apenas como comparação.
- K-Means só é usado se superar a regra em 0,02 de silhueta **e** tiver estabilidade (ARI entre duas sementes) de 0,80 ou mais. Caso contrário, vale a regra.

Resultados por divisão: [AVALIACAO_MODELO.md](AVALIACAO_MODELO.md).

## Limitações
- A comparação de silhueta favorece o K-Means, que otimiza distâncias no mesmo espaço em que é avaliado. A regra não foi desenhada para isso.
- Variáveis binárias criam grupos que podem apenas repetir o porte ou o Simples.
- Porte e capital social do cadastro são declaratórios e podem estar desatualizados.
- Os perfis dos grupos são estimados na amostra.
