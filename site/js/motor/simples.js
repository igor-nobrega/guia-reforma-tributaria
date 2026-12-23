import { piorStatus, vigente, validarCompetencia, validarCentavos, dividir, repartir } from "./comum.js";

const regra = (conjunto, id) => conjunto.regras.find((r) => r.id === id);
const chaveDoAno = (obj, ano) => Object.keys(obj).filter((k) => Number(k) <= ano).sort().at(-1);
const indisponivel = (motivo) => ({ elegivel: null, das: null, motivo });

/**
 * DAS de um mês. `anexo`: "I" a "V" ou "fator_r" (serviço que alterna entre III e V).
 * `regras`: { simples2026, simples2027 } (os JSON de site/regras).
 */
export function calcularSimples(entrada, regras) {
  const { competencia, anexo: pedido, receitaMes, rbt12: acumulada, folha12, mesesAnteriores } = entrada;
  validarCompetencia(competencia);
  validarCentavos(receitaMes, "receitaMes");
  validarCentavos(acumulada, "rbt12");
  if (mesesAnteriores !== undefined && !(Number.isInteger(mesesAnteriores) && mesesAnteriores >= 0 && mesesAnteriores <= 11))
    throw new RangeError("mesesAnteriores deve ir de 0 a 11");
  // início de atividade: a receita é anualizada (1º mês x 12; depois, média dos anteriores x 12)
  const rbt12 = mesesAnteriores === 0 || (mesesAnteriores === undefined && acumulada === 0) ? receitaMes * 12
    : mesesAnteriores === undefined ? acumulada : Math.round((acumulada * 12) / mesesAnteriores);

  const base = regra(regras.simples2026, "simples_anexos_2026");
  const nova = regra(regras.simples2027, "simples_partilha_2027_2033");
  const reforma = vigente(nova, competencia);
  const ano = Number(competencia.slice(0, 4));
  const avisos = [];

  let anexo = pedido;
  let fatorR = null;
  if (pedido === "fator_r") {
    validarCentavos(folha12, "folha12");
    if (acumulada === 0 || mesesAnteriores === 0) return indisponivel("Fator R no início de atividade ainda não é tratado.");
    fatorR = folha12 / acumulada;
    anexo = BigInt(folha12) * 100n >= BigInt(acumulada) * BigInt(base.fator_r_minimo_pct) ? "III" : "V";
  }
  if (!base.anexos[anexo]) throw new RangeError(`anexo inválido: ${pedido}`);
  if (rbt12 > base.teto)
    return { elegivel: false, das: null, anexo, motivo: "Receita dos últimos 12 meses acima do teto de R$ 4,8 milhões." };

  const indice = rbt12 === 0 ? 0 : base.anexos[anexo].findIndex((f) => rbt12 <= f.ate);
  const faixa = base.anexos[anexo][indice];
  let nominal = faixa.aliquota_cpct;
  if (indice === 5 && reforma) {
    if (anexo === "IV" || anexo === "V") return indisponivel("6ª faixa dos Anexos IV e V a partir de 2027 ainda não está nas regras.");
    if (ano <= 2028) nominal = nova.sexta_faixa.aliquota_nominal_2027_2028[anexo];
  }

  // efetiva = (RBT12 x nominal - dedução) / RBT12
  const num = rbt12 === 0 ? BigInt(nominal) : BigInt(rbt12) * BigInt(nominal) - BigInt(faixa.deducao) * 10000n;
  const den = rbt12 === 0 ? 10000n : BigInt(rbt12) * 10000n;
  const das = dividir(BigInt(receitaMes) * num, den);
  const aliquotaEfetiva = Number(num) / Number(den);

  let tributos = null;
  if (reforma) {
    const chave = chaveDoAno(nova.partilha[anexo], ano);
    if (indice === 5) {
      const pesos = nova.sexta_faixa.partilha[anexo]?.[chaveDoAno(nova.sexta_faixa.partilha[anexo], ano)];
      if (pesos) tributos = repartir(das, pesos);
    } else {
      const pesos = nova.partilha[anexo][chave][indice];
      const travas = nova.trava_iss_5a_faixa[anexo];
      const trava = indice === 4 ? travas?.[chaveDoAno(travas ?? {}, ano)] : null;
      // após 2032 o ISS some das tabelas (peso zero) e a trava deixa de valer
      if (trava && pesos.ISS > 0 && aliquotaEfetiva * pesos.ISS > trava.teto_iss) {
        const { teto_iss, ...redistribuicao } = trava;
        const iss = dividir(BigInt(receitaMes) * BigInt(teto_iss), 10000n);
        tributos = { ...repartir(das - iss, redistribuicao), ISS: iss };
      } else {
        tributos = repartir(das, pesos);
      }
    }
  }

  if (rbt12 > base.sublimite_icms_iss)
    avisos.push("Acima de R$ 3,6 milhões, ICMS/ISS são pagos fora do DAS e ainda não entram neste cálculo.");
  if (anexo === "IV") avisos.push("No Anexo IV a contribuição patronal (CPP) é paga fora do DAS e ainda não entra neste cálculo.");
  if (competencia >= "2027-01") avisos.push("Confira quais 12 meses compõem o RBT12 a partir de 2027.");

  return {
    elegivel: true,
    anexo,
    faixa: indice + 1,
    fatorR,
    rbt12Usado: rbt12,
    aliquotaEfetiva,
    das,
    tributos,
    // parcela de CBS + IBS do DAS: é o crédito que o cliente B2B aproveita
    creditoCliente: tributos ? (tributos.CBS ?? 0) + (tributos.IBS ?? 0) : null,
    completo: rbt12 <= base.sublimite_icms_iss && anexo !== "IV",
    confianca: piorStatus(base, ...(reforma ? [nova] : [])),
    avisos,
  };
}
