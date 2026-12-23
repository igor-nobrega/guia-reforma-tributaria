import { piorStatus, vigente, validarCompetencia, validarCentavos } from "./comum.js";

/**
 * DAS do MEI e enquadramento pelo faturamento do ano.
 * `atividade`: "comercio", "servicos" ou "ambos". `regras`: site/regras/mei.json
 */
export function calcularMei(entrada, regras) {
  const { competencia, atividade, receitaAno, receitaAnoAnterior, empregados = 0, mesesAtividade = 12 } = entrada;
  validarCompetencia(competencia);
  validarCentavos(receitaAno, "receitaAno");
  if (!["comercio", "servicos", "ambos"].includes(atividade)) throw new RangeError(`atividade inválida: ${atividade}`);
  if (!Number.isInteger(mesesAtividade) || mesesAtividade < 1 || mesesAtividade > 12)
    throw new RangeError("mesesAtividade deve ir de 1 a 12");

  const achar = (prefixo) => regras.regras.find((r) => r.id.startsWith(prefixo) && vigente(r, competencia));
  const limite = achar("mei_limite_");
  const valores = achar("mei_das_");
  const excesso = regras.regras.find((r) => r.id === "mei_excesso");
  if (!limite || !valores) return { elegivel: null, das: null, motivo: "Não há regra de MEI para esta competência." };

  const teto = mesesAtividade === 12 ? limite.limite_anual
    : Math.min(limite.limite_anual, limite.limite_mensal_inicio_atividade * mesesAtividade);
  const tolerado = Math.round((teto * (100 + excesso.tolerancia_pct)) / 100);
  const situacao = receitaAno <= teto ? "dentro_do_limite"
    : receitaAno <= tolerado ? "desenquadra_em_janeiro_seguinte" : "desenquadra_retroativo";

  const avisos = ["A lista de ocupações permitidas ao MEI ainda não é verificada."];
  if (situacao === "desenquadra_em_janeiro_seguinte")
    avisos.push("O imposto sobre o valor que passar do limite não está calculado.");
  if (competencia.startsWith("2027") && receitaAnoAnterior > 8100000 && receitaAnoAnterior <= 9720000)
    avisos.push("Faturamento de 2026 entre R$ 81 mil e R$ 97,2 mil: confirme o enquadramento em 2027.");

  const motivos = [];
  if (empregados > limite.max_empregados) motivos.push(`Máximo de ${limite.max_empregados} empregado(s).`);
  if (situacao === "desenquadra_retroativo") motivos.push("Faturamento mais de 20% acima do limite.");

  const inss = Math.round((valores.salario_minimo * valores.inss_pct) / 100);
  const tributos = {
    INSS: inss,
    ICMS: atividade === "servicos" ? 0 : valores.icms,
    ISS: atividade === "comercio" ? 0 : valores.iss,
    CBS_IBS: valores.cbs_ibs,
  };
  return {
    elegivel: motivos.length === 0,
    motivo: motivos.join(" ") || null,
    situacao,
    limite: teto,
    das: motivos.length ? null : Object.values(tributos).reduce((a, b) => a + b, 0),
    tributos: motivos.length ? null : tributos,
    confianca: piorStatus(limite, valores, excesso),
    avisos,
  };
}
