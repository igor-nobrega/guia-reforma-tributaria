import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compararProduto } from "../site/js/motor/produto.js";

const ler = (n) => JSON.parse(readFileSync(new URL(`../site/regras/${n}.json`, import.meta.url), "utf8"));
const R = { consumo: ler("consumo"), produtos: ler("produtos") };
const calc = (de, para, extra) => compararProduto({ receita: 100000000, de, para, ...extra }, R);

test("refrigerante x bebida láctea: valores conferidos à mão", () => {
  const a = calc("refrigerante", "bebida_lactea");
  assert.deepEqual(a.map((x) => x.economia).slice(0, 3), [0, 7416667, 8900000]);
  assert.equal(a.at(-1).economia, 19400000);
});

test("bombom x wafer: diferença só no IPI de 2026", () => {
  const a = calc("bombom", "wafer", { ipiDe: 500 });
  assert.equal(a[0].economia, 5000000);
  assert.ok(a.slice(1).every((x) => x.economia === 0));
});
