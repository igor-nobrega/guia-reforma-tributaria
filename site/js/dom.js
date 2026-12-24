export const el = (tag, props = {}, ...filhos) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...filhos);
  return n;
};
// copia o título da coluna para cada célula, usado no layout de celular
export function rotularTabelas(raiz) {
  new MutationObserver(() => {
    for (const tabela of raiz.querySelectorAll(".tabela table")) {
      const titulos = [...tabela.querySelectorAll("th")].map((th) => th.textContent);
      for (const linha of tabela.querySelectorAll("tr"))
        linha.querySelectorAll("td").forEach((td, i) => (td.dataset.label = titulos[i]));
    }
  }).observe(raiz, { childList: true, subtree: true });
}
export const painel = (titulo, ...filhos) => el("section", { className: "vidro" }, el("h2", { textContent: titulo }), ...filhos);
