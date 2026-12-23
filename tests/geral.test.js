// Uso: node --test tests/geral.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calcularRegimeGeral } from "../site/js/motor/regime_geral.js";
import { calcularSimples } from "../site/js/motor/simples.js";

const ler = (n) => JSON.parse(readFileSync(new URL(`../site/regras/${n}.json`, import.meta.url), "utf8"));
const R = { consumo: ler("consumo"), irpj: ler("irpj_csll"), folha: ler("folha"), reducoes: ler("reducoes") };
const S = { simples2026: ler("simples_2026"), simples2027: ler("simples_2027") };
const $ = (v) => Math.round(v * 100);
const calc = (e) => calcularRegimeGeral({ regime: "presumido", atividade: "comercio_industria", receita: $(1200000), ...e }, R);

test("presumido, serviços, 2026: cada tributo conferido à mão", () => {
  const r = calc({ ano: 2026, atividade: "servicos", iss: 500, folha: $(240000), proLabore: $(60000) });
  assert.deepEqual(r.tributos, { PIS: $(7800), COFINS: $(36000), CBS: 0, IBS: 0, ICMS_ISS: $(60000),
    IRPJ: $(72000), CSLL: $(34560), INSS_PATRONAL: $(78720) });
  assert.equal(r.total, $(289080));
});

test("LC 224/239: acréscimo de 20% só sobre o excedente de R$ 5 milhões", () => {
  const r = calc({ ano: 2028, receita: $(9000000) });
  assert.deepEqual([r.tributos.IRPJ, r.tributos.CSLL], [$(172000), $(105840)]);
});

test("real, 2027: PIS/Cofins em jan-fev e CBS/IBS de março em diante", () => {
  const t = calc({ ano: 2027, regime: "real", creditaveis: $(480000), lucro: $(500000) }).tributos;
  assert.deepEqual([t.PIS, t.COFINS], [$(1980), $(9120)]);
  assert.ok(Math.abs(t.CBS + t.IBS - $(66991)) <= 12);
  assert.deepEqual([t.IRPJ, t.CSLL], [$(101000), $(45000)]);
});

test("transição: 2029 reduz o ICMS e o tira da base; 2033 sem ICMS", () => {
  const de = (ano) => calc({ ano, icms: 1800, creditaveis: $(400000) }).tributos;
  const a = de(2029);
  assert.equal(a.ICMS_ISS, $(194400));
  // apuração mensal: tolera os centavos de arredondamento
  assert.ok(Math.abs(a.CBS + a.IBS - $(79533.44)) <= 12);
  const b = de(2033);
  assert.equal(b.ICMS_ISS, 0);
  assert.ok(Math.abs(b.CBS - $(93187.5)) <= 12 && Math.abs(b.IBS - $(155312.5)) <= 12);
});

test("crédito maior que o débito vira saldo, nunca imposto negativo", () => {
  const r = calc({ ano: 2028, creditaveis: $(1500000) });
  assert.deepEqual([r.tributos.CBS, r.tributos.IBS], [0, 0]);
  assert.ok(Math.abs(r.saldoCredor - $(16533.94)) <= 12);
});

test("limite do presumido e entradas inválidas", () => {
  assert.equal(calc({ ano: 2027, receita: $(78000000.01) }).elegivel, false);
  assert.throws(() => calc({ ano: 2034 }), RangeError);
  assert.throws(() => calc({ ano: 2027, atividade: "x" }), RangeError);
  assert.throws(() => calc({ ano: 2027, regime: "real" }), RangeError);
});

test("Simples no início de atividade anualiza a receita", () => {
  const s = (receita, rbt, meses) => calcularSimples(
    { competencia: "2026-06", anexo: "I", receitaMes: $(receita), rbt12: $(rbt), mesesAnteriores: meses }, S);
  assert.deepEqual([s(100000, 0).rbt12Usado, s(100000, 0).faixa], [$(1200000), 4]);
  assert.equal(s(50000, 90000, 3).rbt12Usado, $(360000));
});
