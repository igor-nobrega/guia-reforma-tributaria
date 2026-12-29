// Onde pode caber engenharia de produto, a partir do CNAE. São hipóteses a investigar.
const H = (titulo, texto, de, para) => ({ titulo, texto, de, para });
const ALIMENTO = H("Alimentos: cesta básica ou redução de 60%",
  "Revise composição e NCM de cada item. Uma receita ou um processo diferente pode levar o produto às listas de alíquota zero ou reduzida.", "geral", "reduzido");
const HIGIENE = H("Higiene e limpeza: itens com redução de 60%",
  "Alguns produtos de higiene pessoal e limpeza têm redução. Compare as especificações da sua linha com a lista.", "geral", "reduzido");
const TABELA = {
  "10": ALIMENTO,
  "1093": null, // chocolates e doces: o ganho conhecido era de IPI e acaba em 2027
  "1053": H("Sorvete ou sobremesa láctea", "Uma formulação de leite fermentado ou composto lácteo pode ter redução de 60%, se atender à norma do produto.", "sorvete", "iogurte"),
  "1122": H("Bebida açucarada ou bebida láctea", "A bebida açucarada paga Imposto Seletivo. Um composto lácteo de verdade sai do Seletivo e pode ter redução de 60%.", "refrigerante", "bebida_lactea"),
  "2061": HIGIENE, "2062": HIGIENE, "2063": HIGIENE,
};

export function engenhariaPara(atividades) {
  const achados = new Map();
  for (const a of atividades) {
    let item;
    for (let n = 7; n >= 2; n--) {
      const chave = a.codigo.slice(0, n);
      if (chave in TABELA) { item = TABELA[chave]; break; }
    }
    if (item && !achados.has(item.titulo)) achados.set(item.titulo, { ...item, atividade: a });
  }
  return [...achados.values()];
}
