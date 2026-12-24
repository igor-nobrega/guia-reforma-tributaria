import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compararMei } from "../site/js/mei_comparar.js";

const ler = (n) => JSON.parse(readFileSync(new URL(`../site/regras/${n}.json`, import.meta.url), "utf8"));
const R = { mei: ler("mei"), socios: ler("socios"), simples2026: ler("simples_2026"), simples2027: ler("simples_2027") };

test("R$ 60 mil em serviços: valores conferidos à mão", () => {
  const [a, b] = compararMei({ receita: 6000000, atividade: "servicos", anexo: "III" }, R);
  assert.deepEqual([a.mei, a.me], [103260, 573972]);
  assert.deepEqual([b.mei, b.me], [111580, 590076]);
});

test("acima do limite o MEI não recebe valor", () => {
  const [a, b] = compararMei({ receita: 10000000, atividade: "servicos", anexo: "III" }, R);
  assert.equal(a.mei, null);
  assert.equal(b.situacao, "dentro_do_limite");
});
