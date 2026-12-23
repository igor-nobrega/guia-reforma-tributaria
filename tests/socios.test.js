// Uso: node --test tests/socios.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { impostosProLabore, calcularSocio, otimizarProLabore } from "../site/js/motor/socios.js";

const ler = (n) => JSON.parse(readFileSync(new URL(`../site/regras/${n}.json`, import.meta.url), "utf8"));
const R = { simples2026: ler("simples_2026"), simples2027: ler("simples_2027"), consumo: ler("consumo"),
  reducoes: ler("reducoes"), irpj: ler("irpj_csll"), folha: ler("folha"), socios: ler("socios") };
const S = R.socios;
const $ = (v) => Math.round(v * 100);

test("INSS e IRRF do pró-labore, conferidos à mão", () => {
  assert.deepEqual(impostosProLabore($(1621), S), { inss: $(178.31), irrf: 0 });
  assert.deepEqual(impostosProLabore($(5000), S), { inss: $(550), irrf: 0 });
  assert.deepEqual(impostosProLabore($(6000), S), { inss: $(660), irrf: $(380.02) });
  assert.deepEqual(impostosProLabore($(10000), S), { inss: $(932.31), irrf: $(1584.88) });
});

test("dividendos: retenção acima de R$ 50 mil no mês e imposto mínimo anual", () => {
  const de = (dividendos) => calcularSocio({ proLabore: 0, dividendos: $(dividendos) }, S);
  assert.deepEqual([de(600000).retidoNaFonte, de(600000).irTotal], [0, 0]);
  assert.equal(de(900000).irTotal, $(45000)); // 5% de 900 mil
  assert.equal(de(900000).retidoNaFonte, $(90000)); // o excesso volta no ajuste
  assert.equal(de(1500000).irTotal, $(150000));
});

const otimizar = (extra) => otimizarProLabore(
  { ano: 2026, regime: "simples", anexo: "fator_r", atividade: "servicos", receita: $(600000), iss: 500, ...extra }, R);

test("Fator R: o melhor pró-labore nunca perde para as alternativas testadas", () => {
  const { melhor } = otimizar({});
  for (const mensal of [1621, 7000, 14000, 20000]) {
    const { atual } = otimizar({ proLabore: $(mensal * 12) });
    assert.ok(melhor.liquidoSocios >= atual.liquidoSocios, String(mensal));
  }
});

test("o ganho informado é a diferença entre o melhor e o atual", () => {
  const r = otimizar({ proLabore: $(20000 * 12) });
  assert.ok(r.ganho > 0);
  assert.equal(r.ganho, r.melhor.liquidoSocios - r.atual.liquidoSocios);
});

test("sem Fator R, pró-labore alto não compensa", () => {
  const { melhor } = otimizar({ anexo: "I" });
  assert.ok(melhor.proLaboreMensal <= $(5000), String(melhor.proLaboreMensal));
});

test("entradas inválidas e regime indisponível", () => {
  assert.throws(() => otimizar({ socios: 0 }), RangeError);
  assert.throws(() => otimizar({ regime: "hibrido" }), RangeError);
  assert.equal(otimizar({ receita: $(5000000) }).disponivel, false);
});
