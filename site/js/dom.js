export const el = (tag, props = {}, ...filhos) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...filhos);
  return n;
};
export const painel = (titulo, ...filhos) => el("section", { className: "vidro" }, el("h2", { textContent: titulo }), ...filhos);
