// Compara os quatro regimes em um ano, na mesma base de preço, com repasse do aumento de tributos.
import { piorStatus, validarCentavos, repartir, aliquotasCbsIbs, fatorReducao } from "./comum.js";
import { calcularSimples } from "./simples.js";
import { calcularRegimeGeral } from "./regime_geral.js";

export const CENARIOS_REPASSE = { padrao: 100, alerta: 80, alto_risco: 60 };
export const REGIMES = ["simples", "hibrido", "presumido", "real"];
const FGTS = 0.08;
const MESES = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [String(i).padStart(2, "0"), 1]));
const fora = (motivo) => ({ disponivel: false, motivo });

// Simples (padrão ou híbrido) no ano, para um preço anual total cobrado do cliente.
function simplesNoAno(preco, ano, hibrido, e, regras) {
  const partes = repartir(preco, MESES);
  const encFolha = regras.folha.regras.find((r) => r.id === "encargos_patronais");
  const padraoRat = regras.folha.regras.find((r) => r.id === "rat_terceiros_padrao");
  const folha12 = Math.round(e.folha * (1 + FGTS)) + e.proLabore;
  let receita = preco; // receita sem CBS/IBS por fora
  let saida;
  // o RBT12 depende da receita líquida, que depende da alíquota: itera até estabilizar
  for (let volta = 0; volta < 6; volta++) {
    let impostos = 0, receitaAno = 0, creditoCliente = 0, saldo = 0, confianca = "oficial";
    for (let m = 0; m < 12; m++) {
      const competencia = `${ano}-${String(m + 1).padStart(2, "0")}`;
      const precoMes = partes[String(m).padStart(2, "0")];
      // híbrido em 2027: só vale a partir de julho
      const porForaNoMes = hibrido && !(ano === 2027 && m < 6);
      const calc = (receitaMes) => calcularSimples(
        { competencia, anexo: e.anexo, receitaMes, rbt12: receita, folha12 }, regras);
      let receitaMes = precoMes;
      let r = calc(receitaMes);
      if (r.das === null) return fora(r.motivo);
      if (porForaNoMes) {
        const { cbs, ibs } = aliquotasCbsIbs(regras.consumo, competencia, e.cenarioAliquota);
        const cheia = (cbs + ibs) / 10000;
        const { fator } = fatorReducao(regras.reducoes, e.reducao, e.parteReduzida);
        const icmsIss = receitaMes ? ((r.tributos.ICMS ?? 0) + (r.tributos.ISS ?? 0)) / receitaMes : 0;
        const porFora = cheia * fator * (1 - icmsIss);
        receitaMes = Math.round(precoMes / (1 + porFora));
        r = calc(receitaMes);
        const debito = precoMes - receitaMes;
        const credito = Math.round((repartir(e.creditaveis, MESES)[String(m).padStart(2, "0")] * cheia) / (1 + cheia));
        const liquido = debito - credito - saldo;
        saldo = Math.max(0, -liquido);
        impostos += r.das - (r.tributos.CBS ?? 0) - (r.tributos.IBS ?? 0) + Math.max(0, liquido);
        creditoCliente += debito;
      } else {
        impostos += r.das;
        creditoCliente += r.creditoCliente ?? 0;
      }
      if (e.anexo === "IV") {
        const salarios = Math.round(e.folha / 12);
        impostos += Math.round((salarios * (encFolha.cpp_folha + (e.rat ?? padraoRat.rat))
          + Math.round(e.proLabore / 12) * encFolha.cpp_prolabore) / 10000);
      }
      receitaAno += receitaMes;
      confianca = piorStatus({ status: confianca }, { status: r.confianca });
    }
    if (receitaAno > 360000000) return fora("Receita acima de R$ 3,6 milhões: Simples ainda não calculado.");
    saida = { disponivel: true, impostos, creditoCliente, confianca };
    if (Math.abs(receitaAno - receita) <= 2) break;
    receita = receitaAno;
  }
  return saida;
}

// Presumido ou Real no ano, para um preço anual total.
function geralNoAno(preco, ano, regime, e, regras) {
  const calc = (receita, lucro) => calcularRegimeGeral({
    ano, regime, atividade: e.atividade, receita, lucro, folha: e.folha, proLabore: e.proLabore,
    creditaveis: e.creditaveis, icms: e.icms, iss: e.iss, rat: e.rat, terceiros: e.terceiros,
    cenario: e.cenarioAliquota, reducao: e.reducao, parteReduzida: e.parteReduzida,
  }, regras);
  let receita = preco;
  for (let volta = 0; volta < 30; volta++) {
    const r = calc(receita, 0);
    if (!r.elegivel) return fora(r.motivo);
    const nova = preco - r.debitoCbsIbs;
    if (Math.abs(nova - receita) <= 2) break;
    receita = nova;
  }
  let r = calc(receita, 0);
  if (regime === "real") {
    // lucro = preço - tributos (exceto IRPJ/CSLL) - custos
    const semRenda = r.total - r.tributos.IRPJ - r.tributos.CSLL;
    r = calc(receita, Math.max(0, preco - semRenda - custos(e)));
  }
  return { disponivel: true, impostos: r.total, creditoCliente: r.debitoCbsIbs, confianca: r.confianca };
}

export const custos = (e) => e.folha + Math.round(e.folha * FGTS) + e.proLabore + e.creditaveis + e.outrosCustos;

export const calcularNoPreco = (preco, ano, regime, e, regras) =>
  regime === "simples" || regime === "hibrido"
    ? (e.anexo ? simplesNoAno(preco, ano, regime === "hibrido", e, regras) : fora("Anexo do Simples não informado."))
    : geralNoAno(preco, ano, regime, e, regras);

/**
 * Valores anuais em centavos. `receita`: tudo o que o cliente paga hoje.
 * `regimeAtual`: "simples", "presumido" ou "real" (base: 2026).
 * `repasse`: "padrao" (100%), "alerta" (80%) ou "alto_risco" (60%) do AUMENTO de tributos.
 * Se os tributos caírem, o preço é mantido.
 */
export function compararRegimes(entrada, regras) {
  const informado = Object.fromEntries(Object.entries(entrada).filter(([, v]) => v !== undefined));
  const e = { folha: 0, proLabore: 0, creditaveis: 0, outrosCustos: 0, icms: 0, iss: 0, b2b: 0, repasse: "padrao", ...informado };
  for (const n of ["receita", "folha", "proLabore", "creditaveis", "outrosCustos", "icms", "iss", "b2b"]) validarCentavos(e[n], n);
  if (e.receita === 0) throw new RangeError("receita deve ser maior que zero");
  if (e.b2b > 10000) throw new RangeError("b2b deve ir de 0 a 100%");
  if (!["simples", "presumido", "real"].includes(e.regimeAtual)) throw new RangeError("regimeAtual: simples, presumido ou real");
  const percentual = CENARIOS_REPASSE[e.repasse];
  if (percentual === undefined) throw new RangeError(`repasse inválido: ${e.repasse}`);

  const base = calcularNoPreco(e.receita, 2026, e.regimeAtual, e, regras);
  if (!base.disponivel) return { base, regimes: null, motivo: base.motivo };
  base.preco = e.receita;
  base.resultado = e.receita - base.impostos - custos(e);

  const regimes = {};
  for (const regime of REGIMES) {
    if (regime === "hibrido" && e.ano < 2027) { regimes[regime] = fora("O híbrido começa em 2027."); continue; }
    let preco = e.receita;
    let r;
    for (let volta = 0; volta < 60; volta++) {
      r = calcularNoPreco(preco, e.ano, regime, e, regras);
      if (!r.disponivel) break;
      const novo = e.receita + Math.round((Math.max(0, r.impostos - base.impostos) * percentual) / 100);
      if (Math.abs(novo - preco) <= 2) break;
      preco = novo;
    }
    if (!r.disponivel) { regimes[regime] = r; continue; }
    const custoB2B = preco - r.creditoCliente;
    regimes[regime] = {
      ...r,
      preco,
      variacaoPreco: preco / e.receita - 1,
      resultado: preco - r.impostos - custos(e),
      custoB2B,
      // o que a carteira de clientes paga, já descontado o crédito de quem é B2B
      custoCliente: Math.round((custoB2B * e.b2b + preco * (10000 - e.b2b)) / 10000),
    };
  }

  // maior resultado; empatados (até R$ 100 por ano), o que sai mais barato para os clientes
  const validos = REGIMES.filter((n) => regimes[n].disponivel);
  const maximo = Math.max(...validos.map((n) => regimes[n].resultado));
  const melhor = validos.filter((n) => maximo - regimes[n].resultado <= 10000)
    .sort((a, b) => regimes[a].custoCliente - regimes[b].custoCliente)[0] ?? null;

  return {
    ano: e.ano, repasse: e.repasse, percentualRepasse: percentual, base, regimes, melhor,
    confianca: validos.length ? piorStatus(...validos.map((n) => ({ status: regimes[n].confianca }))) : null,
    avisos: [
      "O cálculo não prevê perda de vendas com o aumento de preço.",
      "Preços de fornecedores e custos são mantidos como hoje.",
      "Se os tributos caírem, o preço é mantido e o ganho fica com a empresa.",
      "IPI, ICMS-ST, monofásico, Imposto Seletivo, benefícios estaduais e dividendos ficam fora do cálculo.",
    ],
  };
}
