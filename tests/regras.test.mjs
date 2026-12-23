// Uso: node --test tests/regras.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const pasta = new URL("../site/regras/", import.meta.url);
const ler = (n) => JSON.parse(readFileSync(new URL(n, pasta), "utf8"));
const regra = (arq, id) => ler(arq).regras.find((r) => r.id === id);

test("toda regra tem id, status, vigência e fonte", () => {
  for (const arq of readdirSync(pasta)) {
    for (const r of ler(arq).regras) {
      assert.ok(r.id, arq);
      assert.ok(["oficial", "secundaria", "premissa"].includes(r.status), r.id);
      assert.match(r.vigencia.inicio, /^\d{4}-\d{2}-\d{2}$/, r.id);
      if (r.vigencia.fim) assert.ok(r.vigencia.fim >= r.vigencia.inicio, r.id);
      assert.ok(r.fontes.length && r.fontes.every((f) => f.startsWith("https://")), r.id);
    }
  }
});

test("Simples: 6 faixas por anexo e imposto contínuo entre as faixas 1 a 5", () => {
  const { anexos } = regra("simples_2026.json", "simples_anexos_2026");
  assert.deepEqual(Object.keys(anexos), ["I", "II", "III", "IV", "V"]);
  const imposto = (rbt, f) => (rbt * f.aliquota_cpct) / 10000 - f.deducao;
  for (const [nome, faixas] of Object.entries(anexos)) {
    assert.equal(faixas.length, 6, nome);
    assert.equal(faixas[0].deducao, 0, nome);
    for (let i = 0; i < 4; i++) {
      const limite = faixas[i].ate;
      assert.equal(imposto(limite, faixas[i]), imposto(limite, faixas[i + 1]), `Anexo ${nome}, faixa ${i + 1}`);
    }
  }
});

test("MEI: valor do DAS por atividade", () => {
  const das = (id) => {
    const r = regra("mei.json", id);
    const inss = (r.salario_minimo * r.inss_pct) / 100;
    return [inss + r.icms, inss + r.iss, inss + r.icms + r.iss].map((v) => v + r.cbs_ibs);
  };
  // [comércio/indústria, serviços, ambos]
  assert.deepEqual(das("mei_das_2026"), [8205, 8605, 8705]);
  assert.deepEqual(das("mei_das_2027_jan_fev"), [8815, 9215, 9315]);
  assert.deepEqual(das("mei_das_2027_2028"), [8915, 9315, 9415]);
});

test("MEI: limite mensal coerente com o anual", () => {
  for (const ano of [2026, 2027, 2028]) {
    const r = regra("mei.json", `mei_limite_${ano}`);
    assert.ok(Math.abs(r.limite_mensal_inicio_atividade * 12 - r.limite_anual) <= 4, String(ano));
  }
});
