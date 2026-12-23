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

const partilha = () => regra("simples_2027.json", "simples_partilha_2027_2033");
const soma = (o) => Object.values(o).reduce((a, b) => a + b, 0);

test("Simples 2027+: cada repartição soma 100%", () => {
  const r = partilha();
  assert.deepEqual(Object.keys(r.partilha), ["I", "II", "III", "IV", "V"]);
  for (const [anexo, anos] of Object.entries(r.partilha)) {
    assert.deepEqual(Object.keys(anos), ["2027", "2029", "2030", "2031", "2032", "2033"], anexo);
    for (const [ano, faixas] of Object.entries(anos)) {
      assert.equal(faixas.length, 5, `${anexo} ${ano}`);
      faixas.forEach((f, i) => assert.equal(soma(f), 10000, `Anexo ${anexo}, ${ano}, faixa ${i + 1}`));
    }
  }
  for (const [anexo, anos] of Object.entries(r.sexta_faixa.partilha))
    for (const [ano, f] of Object.entries(anos)) assert.equal(soma(f), 10000, `${anexo} ${ano} 6ª`);
});

test("Simples: ICMS/ISS cede lugar ao IBS em 90, 80, 70, 60 e 0%", () => {
  const esperado = { 2029: 0.9, 2030: 0.8, 2031: 0.7, 2032: 0.6, 2033: 0 };
  for (const [anexo, anos] of Object.entries(partilha().partilha))
    for (const [ano, parte] of Object.entries(esperado))
      anos[ano].forEach((f, i) => {
        const antigo = f.ICMS ?? f.ISS;
        assert.ok(Math.abs(antigo / (antigo + f.IBS) - parte) < 0.001, `Anexo ${anexo}, ${ano}, faixa ${i + 1}`);
      });
});

test("Simples: redistribuição do excesso de ISS soma 100%", () => {
  for (const [anexo, anos] of Object.entries(partilha().trava_iss_5a_faixa))
    for (const [ano, { teto_iss, ...pesos }] of Object.entries(anos)) {
      assert.ok(teto_iss >= 300 && teto_iss <= 500);
      // os pesos publicados são arredondados: tolera 0,01 ponto
      assert.ok(Math.abs(soma(pesos) - 10000) <= 1, `Anexo ${anexo}, ${ano}: ${soma(pesos)}`);
    }
});

test("transição cobre 2029 a 2033 sem buraco", () => {
  for (const ano of [2029, 2030, 2031, 2032, 2033]) {
    const r = regra("consumo.json", `transicao_${ano}`);
    assert.equal(r.icms_iss_restante_pct + (ano === 2033 ? 0 : r.ibs_pct_da_referencia), ano === 2033 ? 0 : 100);
  }
});
