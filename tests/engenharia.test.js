import test from "node:test";
import assert from "node:assert/strict";
import { engenhariaPara } from "../site/js/engenharia.js";

const de = (...c) => engenhariaPara(c.map((codigo) => ({ codigo }))).map((o) => o.de);

test("fabricantes recebem hipótese; serviços, comércio e doces não", () => {
  assert.deepEqual(de("1122401"), ["refrigerante"]);
  assert.deepEqual(de("1053800"), ["sorvete"]);
  assert.deepEqual(de("1091102", "1092900"), ["geral"]);
  assert.deepEqual(de("6920601", "4781400", "5611201", "1093701"), []);
});
