// Exemplos (valores em reais, sem separador de milhar):
//   node scripts/calcular.js simples --mes 2026-11 --anexo fator_r --receita 50000 --rbt12 600000 --folha12 180000
//   node scripts/calcular.js mei --mes 2027-03 --atividade servicos --receita-ano 90000
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { calcularSimples } from "../site/js/motor/simples.js";
import { calcularMei } from "../site/js/motor/mei.js";
import { compararHibrido } from "../site/js/motor/hibrido.js";
import { calcularRegimeGeral } from "../site/js/motor/regime_geral.js";

const ler = (n) => JSON.parse(readFileSync(new URL(`../site/regras/${n}.json`, import.meta.url), "utf8"));
const texto = { type: "string" };
const { positionals: [tipo], values: v } = parseArgs({
  allowPositionals: true,
  options: { mes: texto, anexo: texto, receita: texto, rbt12: texto, folha12: texto, atividade: texto,
    "receita-ano": texto, empregados: texto, "meses-anteriores": texto, regime: texto, ano: texto,
    folha: texto, prolabore: texto, creditaveis: texto, lucro: texto, icms: texto, iss: texto, rat: texto, terceiros: texto, cenario: texto,
    b2b: texto, reducao: texto, "parte-reduzida": texto },
});
const centavos = (s) => (s === undefined ? undefined : /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : NaN);
const reais = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

try {
  let r;
  if (tipo === "simples")
    r = calcularSimples(
      { competencia: v.mes, anexo: v.anexo, receitaMes: centavos(v.receita), rbt12: centavos(v.rbt12), folha12: centavos(v.folha12),
        mesesAnteriores: v["meses-anteriores"] === undefined ? undefined : Number(v["meses-anteriores"]) },
      { simples2026: ler("simples_2026"), simples2027: ler("simples_2027") });
  else if (tipo === "mei")
    r = calcularMei(
      { competencia: v.mes, atividade: v.atividade, receitaAno: centavos(v["receita-ano"]), empregados: Number(v.empregados ?? 0) },
      ler("mei"));
  else if (tipo === "geral")
    r = calcularRegimeGeral(
      { ano: Number(v.ano), regime: v.regime, atividade: v.atividade, receita: centavos(v.receita), lucro: centavos(v.lucro),
        folha: centavos(v.folha), proLabore: centavos(v.prolabore), creditaveis: centavos(v.creditaveis),
        // percentuais: "5" vira 500 centésimos de %
        icms: centavos(v.icms), iss: centavos(v.iss), rat: centavos(v.rat), terceiros: centavos(v.terceiros), cenario: v.cenario, reducao: v.reducao, parteReduzida: centavos(v["parte-reduzida"]) },
      { consumo: ler("consumo"), irpj: ler("irpj_csll"), folha: ler("folha"), reducoes: ler("reducoes") });
  else if (tipo === "hibrido")
    r = compararHibrido(
      { competencia: v.mes, anexo: v.anexo, receitaMes: centavos(v.receita), rbt12: centavos(v.rbt12), folha12: centavos(v.folha12),
        creditaveis: centavos(v.creditaveis), b2b: centavos(v.b2b), reducao: v.reducao,
        parteReduzida: centavos(v["parte-reduzida"]), cenario: v.cenario,
        mesesAnteriores: v["meses-anteriores"] === undefined ? undefined : Number(v["meses-anteriores"]) },
      { simples2026: ler("simples_2026"), simples2027: ler("simples_2027"), consumo: ler("consumo"), reducoes: ler("reducoes") });
  else throw new Error("informe o tipo: simples, mei, geral ou hibrido");

  if (tipo === "hibrido" && r.disponivel) {
    console.log(`Simples padrão:  DAS ${reais(r.padrao.das)} | sobra ${reais(r.padrao.caixa)}`);
    console.log(`Simples híbrido: DAS ${reais(r.hibrido.das)} + CBS/IBS ${reais(r.hibrido.cbsIbsARecolher)} | sobra ${reais(r.hibrido.caixa)}`);
    console.log(`Diferença no mês a favor do híbrido: ${reais(r.hibrido.ganho)}`);
    console.log(r.equilibrioB2B === null ? "O híbrido não compensa nem com 100% de B2B."
      : `O híbrido passa a compensar com ${(r.equilibrioB2B / 100).toFixed(2)}% de vendas B2B.`);
    console.log(`Confiança das regras: ${r.confianca}`);
  } else if (tipo === "hibrido") console.log(`Sem cálculo: ${r.motivo}`);
  else if (tipo === "geral" && r.total !== null) {
    console.log(`Total no ano: ${reais(r.total)}  (${(r.carga * 100).toFixed(2)}% da receita)`);
    for (const [nome, valor] of Object.entries(r.tributos)) if (valor) console.log(`  ${nome.padEnd(14)} ${reais(valor)}`);
    if (r.porFora) console.log(`Dos quais cobrados por fora do preço (CBS + IBS): ${reais(r.porFora)}`);
    console.log(`Confiança das regras: ${r.confianca}`);
  } else if (r.das === null || r.total === null) console.log(`Sem cálculo: ${r.motivo}`);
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
