import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { orientar, grupoDaEmpresa } from "../site/js/perfil.js";

const tabela = JSON.parse(readFileSync(new URL("../site/regras/cnae_orientacao.json", import.meta.url), "utf8")).regras[0].prefixos;

test("prefixo mais longo vence", () => {
  assert.equal(orientar("4781400", tabela).chave, "I");
  assert.equal(orientar("6911701", tabela).chave, "IV");
  assert.equal(orientar("8630503", tabela).reducao, "60%, com requisitos");
  assert.equal(orientar("9999999", tabela).chave, null);
});

test("grupo por regra e por K-Means", () => {
  const e = { inicio: "2015-01-01", capital: 1000, porte: 3, natureza: "2062", simples: true, atividades: [{}] };
  const zero = Array(9).fill(0), um = Array(9).fill(1);
  assert.equal(grupoDaEmpresa(e, { metodo: "regra", grupos: [{ id: 5 }] }, 4, 2026).id, 5);
  const km = { metodo: "kmeans", media: zero, desvio: um, grupos: [{ id: 0, centro: Array(9).fill(9) }, { id: 1, centro: zero }] };
  assert.equal(grupoDaEmpresa(e, km, 4, 2026).id, 1);
});
