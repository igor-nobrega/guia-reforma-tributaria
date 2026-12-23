# Guia da Reforma Tributária

Simulador para empresários e contadores compararem regimes tributários de 2026 a 2033.

**Status:** Fase 2 em andamento. O motor calcula o Simples (com Fator R), o MEI, o Lucro Presumido e o Lucro Real, e compara o Simples padrão com o híbrido (ponto de equilíbrio B2B). Compara os quatro regimes com repasse de 100%, 80% ou 60% do aumento de tributos. Otimiza o pró-labore considerando dividendos e IR dos sócios.

**Escopo:** comércio, serviços, indústria e MEI.

- [Planejamento](docs/PLANEJAMENTO.md)
- [Ambiente no Windows 11](docs/SETUP_WINDOWS.md)
- [Fontes de dados](docs/FONTES_DE_DADOS.md)

## Testar
```powershell
node --test tests/regras.test.mjs tests/motor.test.js tests/geral.test.js tests/hibrido.test.js tests/comparador.test.js tests/socios.test.js
node scripts/calcular.js simples --mes 2026-11 --anexo fator_r --receita 50000 --rbt12 600000 --folha12 180000
node scripts/calcular.js mei --mes 2027-03 --atividade servicos --receita-ano 90000
```

> Ferramenta de simulação e estudo. Não substitui a análise de um contador ou advogado.
