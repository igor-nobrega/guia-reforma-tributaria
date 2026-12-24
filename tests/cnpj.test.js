import test from "node:test";
import assert from "node:assert/strict";
import { validar, consultar, oportunidades } from "../site/js/cnpj.js";

test("valida CNPJ numérico e alfanumérico", () => {
  assert.ok(validar("11.222.333/0001-81"));
  assert.ok(validar("12.ABC.345/01DE-35"));
  assert.ok(!validar("11.222.333/0001-82"));
  assert.ok(!validar("00000000000000"));
});

test("usa o segundo serviço se o primeiro falhar", async () => {
  const buscar = async (url) => {
    if (url.includes("brasilapi")) throw new Error("fora do ar");
    return { ok: true, json: async () => ({ razao_social: "X", uf: "SP", cnae_fiscal: 8630503, opcao_pelo_simples: true }) };
  };
  const e = await consultar("11222333000181", buscar);
  assert.equal(e.atividades[0].codigo, "8630503");
  assert.ok(oportunidades(e).some((t) => t.includes("60%")));
});
