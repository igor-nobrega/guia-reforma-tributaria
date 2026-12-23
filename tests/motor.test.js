// Uso: node --test tests/motor.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calcularSimples } from "../site/js/motor/simples.js";
import { calcularMei } from "../site/js/motor/mei.js";

const ler = (n) => JSON.parse(readFileSync(new URL(`../site/regras/${n}.json`, import.meta.url), "utf8"));
const R = { simples2026: ler("simples_2026"), simples2027: ler("simples_2027") };
const MEI = ler("mei");
const $ = (reais) => Math.round(reais * 100);
const simples = (competencia, anexo, receita, rbt12, folha12) =>
  calcularSimples({ competencia, anexo, receitaMes: $(receita), rbt12: $(rbt12), folha12: folha12 === undefined ? undefined : $(folha12) }, R);
const soma = (o) => Object.values(o).reduce((a, b) => a + b, 0);

test("Anexo I, 2ª faixa: efetiva de 5,65%", () => {
  const r = simples("2026-06", "I", 30000, 360000);
  assert.equal(r.das, $(1695));
  assert.equal(r.faixa, 2);
});

test("Fator R: 28% exatos vai para o III; um centavo a menos, para o V", () => {
  const tres = simples("2026-06", "fator_r", 50000, 600000, 168000);
  const cinco = simples("2026-06", "fator_r", 50000, 600000, 167999.99);
  assert.deepEqual([tres.anexo, tres.das], ["III", $(5280)]);
  assert.deepEqual([cinco.anexo, cinco.das], ["V", $(8925)]);
});

test("início de atividade usa a alíquota da 1ª faixa", () => {
  assert.equal(simples("2026-06", "III", 10000, 0).das, $(600));
});

test("jan-fev/2027 segue 2026; a partir de março há repartição com CBS e IBS", () => {
  assert.equal(simples("2027-02", "III", 50000, 600000).tributos, null);
  const r = simples("2027-03", "III", 50000, 600000);
  assert.equal(r.das, $(5280));
  assert.deepEqual(r.tributos, { IRPJ: $(211.2), CSLL: $(184.8), CBS: $(866.45), CPP: $(2291.52), ISS: $(1716), IBS: $(10.03) });
  assert.equal(r.creditoCliente, $(876.48));
});

test("5ª faixa do Anexo III: ISS travado em 5% e excesso redistribuído", () => {
  const r = simples("2027-06", "III", 250000, 3000000);
  assert.equal(r.das, $(42030));
  assert.equal(r.tributos.ISS, $(12500));
  assert.equal(r.tributos.CPP, $(19271.28));
  assert.equal(soma(r.tributos), r.das);
});

test("6ª faixa cai 0,1 ponto só em 2027-2028", () => {
  const das = (m) => simples(m, "I", 100000, 4000000).das;
  assert.deepEqual([das("2026-12"), das("2027-06"), das("2029-01")], [$(9550), $(9450), $(9550)]);
  assert.equal(simples("2027-06", "I", 100000, 4000000).completo, false);
});

test("teto, lacunas e entradas inválidas não geram número", () => {
  assert.equal(simples("2026-06", "I", 1000, 4800000.01).elegivel, false);
  assert.equal(simples("2027-06", "V", 1000, 4000000).das, null);
  assert.throws(() => simples("2025-12", "I", 1000, 1000), RangeError);
  assert.throws(() => simples("2026-06", "VI", 1000, 1000), RangeError);
  assert.throws(() => simples("2026-06", "I", -1, 1000), RangeError);
});

test("em todos os anexos, anos e faixas a repartição fecha com o DAS", () => {
  for (const anexo of ["I", "II", "III", "IV", "V"])
    for (const ano of [2027, 2028, 2029, 2030, 2031, 2032, 2033])
      for (const rbt of [100000, 300000, 700000, 1500000, 2000000, 3600000]) {
        const r = simples(`${ano}-07`, anexo, 98765.43, rbt);
        assert.equal(soma(r.tributos), r.das, `${anexo} ${ano} ${rbt}`);
        assert.ok(Object.values(r.tributos).every((v) => v >= 0), `${anexo} ${ano} ${rbt}`);
      }
});

const mei = (competencia, receita, extra = {}) =>
  calcularMei({ competencia, atividade: "servicos", receitaAno: $(receita), ...extra }, MEI);

test("MEI: DAS de serviços muda em janeiro e em março de 2027", () => {
  assert.deepEqual(["2026-12", "2027-01", "2027-03"].map((m) => mei(m, 60000).das), [$(86.05), $(92.15), $(93.15)]);
});

test("MEI: limite, tolerância de 20% e desenquadramento retroativo", () => {
  assert.equal(mei("2026-06", 81000).situacao, "dentro_do_limite");
  assert.equal(mei("2026-06", 97200).situacao, "desenquadra_em_janeiro_seguinte");
  assert.equal(mei("2026-06", 97200.01).elegivel, false);
  assert.equal(mei("2027-06", 110000).situacao, "dentro_do_limite");
  assert.equal(mei("2027-06", 132000.01).elegivel, false);
});

test("MEI: empregados, início de atividade e ano sem regra", () => {
  assert.equal(mei("2026-06", 50000, { empregados: 2 }).elegivel, false);
  assert.equal(mei("2027-06", 50000, { empregados: 2 }).elegivel, true);
  assert.equal(mei("2026-12", 6750 * 3, { mesesAtividade: 3 }).situacao, "dentro_do_limite");
  assert.equal(mei("2029-01", 50000).das, null);
});
