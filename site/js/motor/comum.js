// Funções puras. Dinheiro sempre em centavos inteiros; percentuais em centésimos de %.
const ORDEM = ["oficial", "secundaria", "premissa"];

export const piorStatus = (...regras) => ORDEM[Math.max(...regras.map((r) => ORDEM.indexOf(r.status)))];

export const vigente = (regra, competencia) => {
  const dia = `${competencia}-01`;
  return dia >= regra.vigencia.inicio && (!regra.vigencia.fim || dia <= regra.vigencia.fim);
};

export function validarCompetencia(competencia) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(competencia) || competencia < "2026-01")
    throw new RangeError(`competência inválida: ${competencia} (use AAAA-MM, a partir de 2026-01)`);
}

export function validarCentavos(valor, nome) {
  if (!Number.isSafeInteger(valor) || valor < 0) throw new RangeError(`${nome} deve ser um valor em centavos, não negativo`);
}

// Divide inteiros não negativos, arredondando meio para cima, sem erro de ponto flutuante.
export const dividir = (num, den) => Number((2n * num + den) / (2n * den));

// Reparte `total` pelos pesos; a soma das partes é sempre igual ao total.
export function repartir(total, pesos) {
  const nomes = Object.keys(pesos);
  const soma = BigInt(nomes.reduce((s, n) => s + pesos[n], 0));
  const partes = {};
  const restos = [];
  let distribuido = 0;
  for (const n of nomes) {
    const bruto = BigInt(total) * BigInt(pesos[n]);
    partes[n] = Number(bruto / soma);
    distribuido += partes[n];
    restos.push([n, Number(bruto % soma)]);
  }
  restos.sort((a, b) => b[1] - a[1]);
  for (let i = 0; i < total - distribuido; i++) partes[restos[i][0]] += 1;
  return partes;
}

// Alíquotas cheias de CBS e IBS do mês; null enquanto valem PIS/Cofins.
export function aliquotasCbsIbs(consumo, competencia, cenario = "central") {
  if (competencia < "2027-03") return null;
  const ano = Number(competencia.slice(0, 4));
  const achar = (id) => consumo.regras.find((r) => r.id === id);
  if (ano < 2029) {
    const r = achar(`cbs_ibs_${ano}`);
    return { cbs: r.cbs, ibs: r.ibs, regras: [r] };
  }
  const plenas = achar("aliquotas_referencia_plenas");
  const transicao = achar(`transicao_${Math.min(ano, 2033)}`);
  const ref = plenas.cenarios[cenario];
  if (!ref) throw new RangeError(`cenário inválido: ${cenario}`);
  return { cbs: ref.cbs, ibs: Math.round((ref.ibs * transicao.ibs_pct_da_referencia) / 100), regras: [plenas, transicao] };
}

// Fração da alíquota que sobra após a redução, considerando só a parte da receita beneficiada.
export function fatorReducao(reducoes, categoria = "nenhuma", parteReduzida = 10000) {
  const r = reducoes.regras[0];
  if (!(categoria in r.categorias)) throw new RangeError(`redução inválida: ${categoria}`);
  if (!Number.isInteger(parteReduzida) || parteReduzida < 0 || parteReduzida > 10000)
    throw new RangeError("parte reduzida deve ir de 0 a 100%");
  return { fator: 1 - (r.categorias[categoria] * parteReduzida) / 1e8, regra: r };
}
