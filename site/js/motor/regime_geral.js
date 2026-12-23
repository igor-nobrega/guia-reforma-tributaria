// Lucro Presumido e Lucro Real, ano cheio, com receita distribuída igualmente nos 12 meses.
import { piorStatus, vigente, validarCentavos, repartir, aliquotasCbsIbs, fatorReducao } from "./comum.js";

const pct = (valor, cpct) => Math.round((valor * cpct) / 10000);
const DOZE = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [String(i).padStart(2, "0"), 1]));
const mensal = (anual) => {
  const partes = repartir(anual, DOZE);
  return Object.keys(DOZE).map((k) => partes[k]);
};

/**
 * Valores anuais em centavos; alíquotas em centésimos de %.
 * `receita`: preço sem CBS/IBS, com ICMS/ISS embutido. `lucro`: só no Lucro Real.
 * `creditaveis`: pago a fornecedores, com os impostos embutidos.
 * `regras`: { consumo, irpj, folha, reducoes } (os JSON de site/regras).
 */
export function calcularRegimeGeral(entrada, regras) {
  const { ano, regime, atividade, receita, lucro, folha = 0, proLabore = 0, creditaveis = 0,
    icms = 0, iss = 0, cenario = "central", reducao = "nenhuma", parteReduzida } = entrada;
  if (!Number.isInteger(ano) || ano < 2026 || ano > 2033) throw new RangeError("ano deve ir de 2026 a 2033");
  if (!["presumido", "real"].includes(regime)) throw new RangeError(`regime inválido: ${regime}`);
  Object.entries({ receita, folha, proLabore, creditaveis, icms, iss }).forEach(([n, v]) => validarCentavos(v, n));

  const usadas = new Set();
  const usar = (conjunto, id) => {
    const r = conjunto.regras.find((x) => x.id === id);
    usadas.add(r);
    return r;
  };
  const presuncaoRegra = usar(regras.irpj, "presumido_presuncao");
  const presuncao = presuncaoRegra.atividades[atividade];
  if (!presuncao) throw new RangeError(`atividade inválida: ${atividade}`);
  if (regime === "presumido" && receita > presuncaoRegra.limite_receita_anual)
    return { elegivel: false, total: null, motivo: "Receita acima de R$ 78 milhões: Lucro Presumido não permitido." };

  const ali = usar(regras.irpj, "irpj_csll_aliquotas");
  const receitas = mensal(receita);
  const creditos = mensal(creditaveis);
  const t = { PIS: 0, COFINS: 0, CBS: 0, IBS: 0, ICMS_ISS: 0, IRPJ: 0, CSLL: 0, INSS_PATRONAL: 0 };
  const transicao = ano >= 2029 ? usar(regras.consumo, `transicao_${ano}`) : null;
  const restante = transicao ? transicao.icms_iss_restante_pct : 100;
  let saldoCredor = 0;
  let debitoCbsIbs = 0;
  const reduz = fatorReducao(regras.reducoes, reducao, parteReduzida);
  if (ano >= 2027 && reducao !== "nenhuma") usadas.add(reduz.regra);

  receitas.forEach((receitaMes, i) => {
    const competencia = `${ano}-${String(i + 1).padStart(2, "0")}`;
    const icmsMes = pct(receitaMes, Math.round((icms * restante) / 100));
    const issMes = pct(receitaMes, Math.round((iss * restante) / 100));
    t.ICMS_ISS += icmsMes + issMes;

    const pisCofins = regras.consumo.regras.find((r) => r.id.startsWith("pis_cofins") && r.regime === regime && vigente(r, competencia));
    if (pisCofins) {
      usadas.add(pisCofins);
      // o ICMS não compõe a base de PIS/Cofins
      const base = receitaMes - icmsMes - (regime === "real" ? creditos[i] : 0);
      t.PIS += pct(Math.max(0, base), pisCofins.pis);
      t.COFINS += pct(Math.max(0, base), pisCofins.cofins);
      return;
    }
    if (ano === 2026) return;

    const { cbs, ibs, regras: usadasNoMes } = aliquotasCbsIbs(regras.consumo, competencia, cenario);
    usadasNoMes.forEach((r) => usadas.add(r));
    // até 2032, ICMS e ISS ficam fora da base; a redução vale para o débito, não para o crédito
    const debito = Math.round(((receitaMes - icmsMes - issMes) * (cbs + ibs) * reduz.fator) / 10000);
    debitoCbsIbs += debito;
    const credito = Math.round((creditos[i] * (cbs + ibs)) / (10000 + cbs + ibs));
    const liquido = debito - credito - saldoCredor;
    saldoCredor = Math.max(0, -liquido);
    const devido = Math.max(0, liquido);
    const parteIbs = Math.round((devido * ibs) / (cbs + ibs));
    t.IBS += parteIbs;
    t.CBS += devido - parteIbs;
  });

  if (regime === "presumido") {
    for (let tri = 0; tri < 4; tri++) {
      const meses = receitas.slice(tri * 3, tri * 3 + 3);
      const total = meses.reduce((a, b) => a + b, 0);
      for (const [tributo, chave] of [["IRPJ", "irpj"], ["CSLL", "csll"]]) {
        let base = pct(total, presuncao[chave]);
        meses.forEach((receitaMes, j) => {
          const competencia = `${ano}-${String(tri * 3 + j + 1).padStart(2, "0")}`;
          const extra = regras.irpj.regras.find((r) => r.tributo === chave && vigente(r, competencia));
          if (!extra) return;
          usadas.add(extra);
          const excedente = Math.max(0, total - extra.excedente_anual / 4);
          if (excedente === 0) return;
          base += Math.round(pct((excedente * receitaMes) / total, presuncao[chave]) * extra.acrescimo_pct / 100);
        });
        t[tributo] += pct(base, ali[chave]);
        if (tributo === "IRPJ") t.IRPJ += pct(Math.max(0, base - 3 * ali.adicional_acima_por_mes), ali.irpj_adicional);
      }
    }
  } else {
    validarCentavos(lucro, "lucro");
    t.IRPJ = pct(lucro, ali.irpj) + pct(Math.max(0, lucro - 12 * ali.adicional_acima_por_mes), ali.irpj_adicional);
    t.CSLL = pct(lucro, ali.csll);
  }

  const enc = usar(regras.folha, "encargos_patronais");
  const padrao = regras.folha.regras.find((r) => r.id === "rat_terceiros_padrao");
  const rat = entrada.rat ?? padrao.rat;
  const terceiros = entrada.terceiros ?? padrao.terceiros;
  if (entrada.rat === undefined || entrada.terceiros === undefined) usadas.add(padrao);
  t.INSS_PATRONAL = pct(folha, enc.cpp_folha + rat + terceiros) + pct(proLabore, enc.cpp_prolabore);

  const avisos = ["IPI, ICMS-ST, monofásico, Imposto Seletivo e desoneração da folha não entram neste cálculo."];
  if (ano >= 2027) avisos.push("CBS e IBS são somados ao preço (o cliente B2B recupera). Não compare o total direto com o de 2026 ou com o Simples.");
  if (ano >= 2027 && reducao !== "nenhuma") avisos.push("Confirme o enquadramento da redução na lista oficial.");
  if (ano >= 2027) avisos.push("Supõe fornecedores no regime regular; compras de empresas do Simples geram menos crédito.");
  if (regime === "real") avisos.push("O lucro é o informado: não é recalculado quando os tributos sobre consumo mudam.");

  const total = Object.values(t).reduce((a, b) => a + b, 0);
  return {
    elegivel: true, ano, regime, tributos: t, total,
    carga: receita ? total / receita : 0,
    saldoCredor, porFora: t.CBS + t.IBS, debitoCbsIbs, confianca: piorStatus(...usadas), avisos,
  };
}
