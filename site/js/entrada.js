// Converte o que foi digitado para as unidades do motor e roda as comparações.
import { compararRegimes } from "./motor/comparador.js";
import { otimizarProLabore } from "./motor/socios.js";

export const ANOS = [2027, 2028, 2029, 2030, 2031, 2032, 2033];
export const DINHEIRO = ["receita", "folha", "proLabore", "creditaveis", "outrosCustos"];
export const PERCENTUAIS = ["icms", "iss", "b2b"];

/** "1.200.000,50" -> 120000050 (centavos). Vazio vale zero. */
export function centavos(texto) {
  const t = String(texto ?? "").replace(/R\$|\s/g, "");
  if (t === "") return 0;
  if (!/^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(t)) throw new RangeError(`Valor não entendido: ${texto}. Use o formato 1.200.000,50.`);
  return Math.round(Number(t.replace(/\./g, "").replace(",", ".")) * 100);
}

/** "5,5" ou "5.5" -> 550 (centésimos de %). */
export function percentual(texto) {
  const t = String(texto ?? "").replace(/%|\s/g, "").replace(",", ".");
  const n = Number(t || 0);
  if (!(n >= 0 && n <= 100)) throw new RangeError(`Percentual inválido: ${texto}`);
  return Math.round(n * 100);
}

export function montar(campos) {
  const e = { ...campos, socios: Number(campos.socios || 1) };
  for (const n of DINHEIRO) e[n] = centavos(campos[n]);
  for (const n of PERCENTUAIS) e[n] = percentual(campos[n]);
  if (!e.receita) throw new RangeError("Informe o faturamento anual.");
  return e;
}

export function simular(campos, repasse, regras) {
  const e = montar(campos);
  const anos = ANOS.map((ano) => compararRegimes({ ...e, ano, repasse }, regras));
  const socio = otimizarProLabore({ ...e, ano: 2026, regime: e.regimeAtual }, regras);
  return { base: anos[0].base, motivo: anos[0].motivo, anos, socio };
}
