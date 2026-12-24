import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { centavos, percentual, simular } from "../site/js/entrada.js";

const ler = (n) => JSON.parse(readFileSync(new URL(`../site/regras/${n}.json`, import.meta.url), "utf8"));
const R = { simples2026: ler("simples_2026"), simples2027: ler("simples_2027"), consumo: ler("consumo"),
  reducoes: ler("reducoes"), irpj: ler("irpj_csll"), folha: ler("folha"), socios: ler("socios") };

test("lê valores no formato brasileiro e recusa ambiguidades", () => {
  assert.equal(centavos("R$ 1.200.000,50"), 120000050);
  assert.equal(centavos("600000"), 60000000);
  assert.equal(percentual("5,5"), 550);
  assert.equal(percentual("5.5"), 550);
  assert.throws(() => centavos("1200.50"), RangeError);
  assert.throws(() => percentual("120"), RangeError);
});

test("a tela chega aos mesmos valores do terminal", () => {
  const r = simular({ regimeAtual: "simples", anexo: "III", atividade: "servicos", receita: "600.000", folha: "120.000",
    proLabore: "60.000", creditaveis: "120.000", outrosCustos: "60.000", iss: "5", b2b: "50" }, "padrao", R);
  assert.equal(r.base.impostos, 6336000);
  assert.equal(r.base.resultado, 16704000);
  assert.equal(r.anos.length, 7);
  assert.ok(r.socio.disponivel);
});
