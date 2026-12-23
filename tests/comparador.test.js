// Uso: node --test tests/comparador.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compararRegimes, REGIMES } from "../site/js/motor/comparador.js";

const ler = (n) => JSON.parse(readFileSync(new URL(`../site/regras/${n}.json`, import.meta.url), "utf8"));
const R = { simples2026: ler("simples_2026"), simples2027: ler("simples_2027"), consumo: ler("consumo"),
  reducoes: ler("reducoes"), irpj: ler("irpj_csll"), folha: ler("folha") };
const $ = (v) => Math.round(v * 100);
const EMPRESA = { regimeAtual: "simples", anexo: "III", atividade: "servicos", receita: $(600000), folha: $(120000),
  proLabore: $(60000), creditaveis: $(120000), outrosCustos: $(60000), iss: 500, b2b: 5000 };
const comparar = (extra) => compararRegimes({ ...EMPRESA, ano: 2033, ...extra }, R);
const cada = (r, f) => REGIMES.filter((n) => r.regimes[n].disponivel).forEach((n) => f(r.regimes[n], n));

test("base de hoje: 12 DAS no Simples", () => {
  const { base } = comparar({});
  assert.equal(base.impostos, $(63360)); // 12 x 5.280
  assert.equal(base.resultado, $(600000 - 63360 - 120000 - 9600 - 60000 - 120000 - 60000));
});

test("o preço sobe exatamente a fração pedida do aumento de tributos", () => {
  for (const [repasse, p] of [["padrao", 1], ["alerta", 0.8], ["alto_risco", 0.6]])
    for (const ano of [2027, 2029, 2033]) {
      const r = comparar({ repasse, ano });
      cada(r, (x, n) => {
        const esperado = EMPRESA.receita + p * Math.max(0, x.impostos - r.base.impostos);
        assert.ok(Math.abs(x.preco - esperado) <= $(1), `${n} ${ano} ${repasse}`);
      });
    }
});

test("repasse de 100% preserva o resultado quando o tributo sobe", () => {
  const r = comparar({});
  cada(r, (x, n) => {
    if (x.impostos > r.base.impostos) assert.ok(Math.abs(x.resultado - r.base.resultado) <= $(1), n);
  });
});

test("menos repasse nunca melhora o resultado", () => {
  const [a, b, c] = ["padrao", "alerta", "alto_risco"].map((repasse) => comparar({ repasse }));
  cada(a, (x, n) => {
    assert.ok(x.resultado >= b.regimes[n].resultado - $(1), n);
    assert.ok(b.regimes[n].resultado >= c.regimes[n].resultado - $(1), n);
  });
});

test("entre resultados empatados, vence o mais barato para o cliente", () => {
  const r = comparar({});
  const maximo = Math.max(...REGIMES.map((n) => r.regimes[n].resultado));
  const empatados = REGIMES.filter((n) => maximo - r.regimes[n].resultado <= $(100));
  assert.ok(empatados.includes(r.melhor));
  empatados.forEach((n) => assert.ok(r.regimes[r.melhor].custoCliente <= r.regimes[n].custoCliente, n));
});

test("Anexo IV soma a contribuição patronal fora do DAS", () => {
  const iv = comparar({ anexo: "IV" }).base.impostos;
  assert.ok(iv > $((120000 * 0.22) + (60000 * 0.2)));
});

test("Simples acima de R$ 3,6 milhões fica indisponível e entradas inválidas falham", () => {
  const r = comparar({ regimeAtual: "presumido", receita: $(5000000) });
  assert.equal(r.regimes.simples.disponivel, false);
  assert.equal(r.regimes.presumido.disponivel, true);
  assert.throws(() => comparar({ repasse: "x" }), RangeError);
  assert.throws(() => comparar({ receita: 0 }), RangeError);
});
