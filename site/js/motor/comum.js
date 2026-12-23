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
