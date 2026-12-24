// MEI x microempresa no Simples, mesmo faturamento, por ano. Valores em centavos.
import { calcularMei } from "./motor/mei.js";
import { calcularSimples } from "./motor/simples.js";

export function compararMei({ receita, atividade, anexo }, regras, anos = [2026, 2027, 2028]) {
  return anos.map((ano) => {
    let mei = 0, me = 0, problema = null, situacao = null;
    for (let m = 1; m <= 12; m++) {
      const competencia = `${ano}-${String(m).padStart(2, "0")}`;
      const minimo = regras.socios.regras.find((r) => r.id === `salario_minimo_${Math.min(ano, 2027)}`).valor;
      const x = calcularMei({ competencia, atividade: atividade === "servicos" ? "servicos" : "comercio", receitaAno: receita }, regras.mei);
      situacao = x.situacao;
      if (x.das === null) problema = x.motivo;
      else mei += x.das;
      const s = calcularSimples({ competencia, anexo, receitaMes: Math.round(receita / 12), rbt12: receita, folha12: minimo * 12 }, regras);
      // microempresa: DAS mais o INSS do sócio sobre um salário mínimo de pró-labore
      me += s.das + Math.round(minimo * 0.11);
    }
    return { ano, mei: problema ? null : mei, me, motivo: problema, situacao };
  });
}
