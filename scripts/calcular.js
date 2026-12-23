// Exemplos (valores em reais, sem separador de milhar):
//   node scripts/calcular.js simples --mes 2026-11 --anexo fator_r --receita 50000 --rbt12 600000 --folha12 180000
//   node scripts/calcular.js mei --mes 2027-03 --atividade servicos --receita-ano 90000
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { calcularSimples } from "../site/js/motor/simples.js";
import { calcularMei } from "../site/js/motor/mei.js";

const ler = (n) => JSON.parse(readFileSync(new URL(`../site/regras/${n}.json`, import.meta.url), "utf8"));
const texto = { type: "string" };
const { positionals: [tipo], values: v } = parseArgs({
  allowPositionals: true,
  options: { mes: texto, anexo: texto, receita: texto, rbt12: texto, folha12: texto, atividade: texto,
    "receita-ano": texto, empregados: texto },
});
const centavos = (s) => (s === undefined ? undefined : /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : NaN);
const reais = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

try {
  let r;
  if (tipo === "simples")
    r = calcularSimples(
      { competencia: v.mes, anexo: v.anexo, receitaMes: centavos(v.receita), rbt12: centavos(v.rbt12), folha12: centavos(v.folha12) },
      { simples2026: ler("simples_2026"), simples2027: ler("simples_2027") });
  else if (tipo === "mei")
    r = calcularMei(
      { competencia: v.mes, atividade: v.atividade, receitaAno: centavos(v["receita-ano"]), empregados: Number(v.empregados ?? 0) },
      ler("mei"));
  else throw new Error("informe o tipo: simples ou mei");

  if (r.das === null) console.log(`Sem cálculo: ${r.motivo}`);
  else {
    console.log(`DAS: ${reais(r.das)}${r.anexo ? `  (Anexo ${r.anexo}, faixa ${r.faixa}, efetiva ${(r.aliquotaEfetiva * 100).toFixed(4)}%)` : ""}`);
    for (const [nome, valor] of Object.entries(r.tributos ?? {})) console.log(`  ${nome.padEnd(8)} ${reais(valor)}`);
    console.log(`Confiança das regras: ${r.confianca}`);
  }
  for (const a of r.avisos ?? []) console.log(`Aviso: ${a}`);
} catch (e) {
  console.error(`Erro: ${e.message}`);
  process.exitCode = 1;
}
