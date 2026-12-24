// Compara CBS, IBS, Imposto Seletivo e IPI de duas classificações de produto, ano a ano.
import { validarCentavos, aliquotasCbsIbs } from "./comum.js";

/** `receita`: venda anual do produto sem tributos sobre consumo (centavos). IPI de 2026 em centésimos de %. */
export function compararProduto({ receita, de, para, ipiDe = 0, ipiPara = 0, cenario = "central" }, regras) {
  validarCentavos(receita, "receita");
  const { itens } = regras.produtos.regras[0];
  if (!itens[de] || !itens[para]) throw new RangeError("produto inválido");
  return [2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033].map((ano) => {
    const tributo = (item, ipi) => {
      if (ano === 2026) return Math.round((receita * ipi) / 10000);
      let soma = 0; // soma das alíquotas dos 12 meses
      for (let m = 1; m <= 12; m++) {
        const a = aliquotasCbsIbs(regras.consumo, `${ano}-${String(m).padStart(2, "0")}`, cenario);
        if (a) soma += (a.cbs + a.ibs) * (1 - item.reducao / 10000) + item.seletivo;
      }
      return Math.round((receita * soma) / 120000);
    };
    const atual = tributo(itens[de], ipiDe);
    const alternativa = tributo(itens[para], ipiPara);
    return { ano, atual, alternativa, economia: atual - alternativa };
  });
}
