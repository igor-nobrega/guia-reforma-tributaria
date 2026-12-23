// Uso: node --test tests/hibrido.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compararHibrido } from "../site/js/motor/hibrido.js";
import { calcularRegimeGeral } from "../site/js/motor/regime_geral.js";

const ler = (n) => JSON.parse(readFileSync(new URL(`../site/regras/${n}.json`, import.meta.url), "utf8"));
const R = { simples2026: ler("simples_2026"), simples2027: ler("simples_2027"), consumo: ler("consumo"), reducoes: ler("reducoes") };
const $ = (v) => Math.round(v * 100);
const perto = (a, b) => assert.ok(Math.abs(a - b) <= 3, `${a} != ${b}`);
const h = (extra) => compararHibrido(
  { competencia: "2027-07", anexo: "III", receitaMes: $(50000), rbt12: $(600000), b2b: 10000, ...extra }, R);

test("100% B2B sem compras: preço ajustado e valores conferidos à mão", () => {
  const r = h({});
  assert.equal(r.padrao.das, $(5280));
  assert.equal(r.hibrido.receitaSemCbsIbs, $(49123.52));
  perto(r.hibrido.debito, $(4980.95));
  perto(r.hibrido.das, $(4326.33));
  perto(r.hibrido.ganho, $(77.19));
});

test("sem compras, o híbrido só compensa com quase tudo em B2B", () => {
  assert.ok(h({ b2b: 0 }).hibrido.ganho < 0);
  const e = h({}).equilibrioB2B;
  assert.ok(e > 9600 && e < 9900, String(e));
});

test("crédito de compras baixa o equilíbrio, e no ponto o ganho é praticamente zero", () => {
  const e = h({ creditaveis: $(15000) }).equilibrioB2B;
  assert.ok(e > 5300 && e < 5850, String(e));
  assert.ok(Math.abs(h({ creditaveis: $(15000), b2b: e }).hibrido.ganho) < $(1));
  assert.ok(h({ creditaveis: $(15000), b2b: e - 10 }).hibrido.ganho < 0);
});

test("redução de 30% diminui o CBS/IBS por fora e melhora o híbrido", () => {
  const cheio = h({ b2b: 0 });
  const reduzido = h({ b2b: 0, reducao: "profissao_regulamentada" });
  assert.ok(reduzido.hibrido.ganho > cheio.hibrido.ganho);
});

test("fora do alcance não gera número", () => {
  assert.equal(h({ competencia: "2027-02" }).disponivel, false);
  assert.equal(h({ rbt12: $(4000000) }).disponivel, false);
  assert.throws(() => h({ b2b: 10001 }), RangeError);
  assert.throws(() => h({ reducao: "x" }), RangeError);
});

test("presumido: redução de 60% corta o débito e mantém o crédito", () => {
  const G = { consumo: R.consumo, reducoes: R.reducoes, irpj: ler("irpj_csll"), folha: ler("folha") };
  const de = (reducao) => calcularRegimeGeral(
    { ano: 2028, regime: "presumido", atividade: "servicos", receita: $(1200000), creditaveis: $(120000), reducao }, G).tributos;
  const [cheio, saude] = [de("nenhuma"), de("saude")];
  assert.ok(Math.abs(cheio.CBS + cheio.IBS - $(114597.29)) <= 12);
  assert.ok(Math.abs(saude.CBS + saude.IBS - $(38997.29)) <= 12);
});
