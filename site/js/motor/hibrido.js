// Simples padrão x Simples híbrido (CBS/IBS por fora), em um mês.
import { piorStatus, validarCentavos, aliquotasCbsIbs, fatorReducao } from "./comum.js";
import { calcularSimples } from "./simples.js";

/**
 * `receitaMes`: o que a empresa cobra hoje no regime padrão.
 * `creditaveis`: pago no mês a fornecedores do regime regular, com impostos.
 * `b2b`: parte da receita vendida a clientes que aproveitam crédito (0 a 10000).
 * `regras`: { simples2026, simples2027, consumo, reducoes }.
 *
 * Premissa de preço: o cliente não passa a pagar mais. No B2B o custo líquido dele
 * (preço menos crédito) fica igual; no B2C o preço final fica igual.
 */
export function compararHibrido(entrada, regras) {
  const { competencia, receitaMes, creditaveis = 0, b2b, reducao, parteReduzida, cenario } = entrada;
  validarCentavos(creditaveis, "creditaveis");
  if (!Number.isInteger(b2b) || b2b < 0 || b2b > 10000) throw new RangeError("b2b deve ir de 0 a 100%");

  const padrao = calcularSimples(entrada, regras);
  const semCalculo = (motivo) => ({ disponivel: false, motivo });
  if (padrao.das === null) return semCalculo(padrao.motivo);
  if (!padrao.tributos) return semCalculo("O regime híbrido só existe a partir de março de 2027.");
  if (padrao.rbt12Usado > 360000000) return semCalculo("Acima de R$ 3,6 milhões o híbrido ainda não é calculado.");
  if (receitaMes === 0) return semCalculo("Informe uma receita maior que zero.");

  const aliquotas = aliquotasCbsIbs(regras.consumo, competencia, cenario);
  const { fator, regra: regraReducao } = fatorReducao(regras.reducoes, reducao, parteReduzida);
  const cheia = (aliquotas.cbs + aliquotas.ibs) / 10000;
  const creditoPadrao = padrao.creditoCliente / receitaMes;
  // ICMS/ISS continuam no DAS e ficam fora da base de CBS/IBS
  const icmsIss = ((padrao.tributos.ICMS ?? 0) + (padrao.tributos.ISS ?? 0)) / receitaMes;
  const porFora = cheia * fator * (1 - icmsIss);
  const credito = Math.round((creditaveis * cheia) / (1 + cheia));
  const caixaPadrao = receitaMes - padrao.das;

  const simular = (parte) => {
    const receita = Math.round((receitaMes * parte * (1 - creditoPadrao)) / 10000)
      + Math.round((receitaMes * (10000 - parte)) / 10000 / (1 + porFora));
    const h = calcularSimples({ ...entrada, receitaMes: receita }, regras);
    const das = h.das - (h.tributos.CBS ?? 0) - (h.tributos.IBS ?? 0);
    const debito = Math.round(receita * porFora);
    const aRecolher = Math.max(0, debito - credito);
    const caixa = receita + debito - das - aRecolher;
    return { receitaSemCbsIbs: receita, das, debito, credito, cbsIbsARecolher: aRecolher,
      saldoCredor: Math.max(0, credito - debito), caixa, ganho: caixa - caixaPadrao };
  };

  // menor participação B2B em que o híbrido deixa de perder
  let equilibrio = null;
  if (simular(10000).ganho >= 0) {
    let [min, max] = [0, 10000];
    while (min < max) {
      const meio = Math.floor((min + max) / 2);
      if (simular(meio).ganho >= 0) max = meio;
      else min = meio + 1;
    }
    equilibrio = min;
  }

  const hibrido = simular(b2b);
  const avisos = [...padrao.avisos,
    "Cliente B2B aqui é o que aproveita crédito. Vendas a empresas do Simples padrão contam como B2C."];
  avisos.push(competencia < "2027-07"
    ? "A opção pelo híbrido para janeiro a junho de 2027 já encerrou: use só como simulação."
    : "A opção é semestral. Para julho a dezembro de 2027, o prazo é 1 a 31/03/2027.");
  if (reducao && reducao !== "nenhuma") avisos.push("Confirme o enquadramento da redução na lista oficial.");

  return {
    disponivel: true,
    padrao: { das: padrao.das, caixa: caixaPadrao, creditoCliente: padrao.creditoCliente },
    hibrido,
    equilibrioB2B: equilibrio,
    melhor: hibrido.ganho > 0 ? "hibrido" : "padrao",
    confianca: piorStatus({ status: padrao.confianca }, ...aliquotas.regras, regraReducao),
    avisos,
  };
}
