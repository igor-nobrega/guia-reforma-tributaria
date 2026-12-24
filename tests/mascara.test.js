import test from "node:test";
import assert from "node:assert/strict";
import { mascaraCnpj, mascaraDinheiro, mascaraPercentual } from "../site/js/mascara.js";
import { centavos } from "../site/js/entrada.js";

test("máscaras", () => {
  assert.equal(mascaraCnpj("31640835000131"), "31.640.835/0001-31");
  assert.equal(mascaraCnpj("12abc34501de35"), "12.ABC.345/01DE-35");
  assert.equal(mascaraCnpj("316"), "31.6");
  assert.equal(mascaraDinheiro("1200000,5"), "1.200.000,5");
  assert.equal(mascaraDinheiro("000"), "0");
  assert.equal(mascaraPercentual("5.55555"), "5,55");
  assert.equal(centavos(mascaraDinheiro("600000,50")), 60000050);
});
