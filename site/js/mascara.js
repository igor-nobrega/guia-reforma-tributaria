// Formata os campos enquanto a pessoa digita.
export function mascaraCnpj(v) {
  const c = v.toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 14);
  return c.replace(/^(.{2})(.)/, "$1.$2").replace(/^(.{6})(.)/, "$1.$2")
    .replace(/^(.{10})(.)/, "$1/$2").replace(/^(.{15})(.)/, "$1-$2");
}

export function mascaraDinheiro(v) {
  const [inteiro, ...resto] = v.replace(/[^\d,]/g, "").split(",");
  const milhares = inteiro.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return resto.length ? `${milhares || "0"},${resto.join("").slice(0, 2)}` : milhares;
}

export function mascaraPercentual(v) {
  const [inteiro, ...resto] = v.replace(/\./g, ",").replace(/[^\d,]/g, "").split(",");
  return resto.length ? `${inteiro || "0"},${resto.join("").slice(0, 2)}` : inteiro.slice(0, 3);
}

const MASCARAS = { cnpj: mascaraCnpj, dinheiro: mascaraDinheiro, percentual: mascaraPercentual };
const util = (t) => t.replace(/[^0-9A-Za-z,]/g, "").length;

export function ativarMascaras(raiz) {
  raiz.addEventListener("input", (ev) => {
    const campo = ev.target;
    const tipo = campo.dataset?.mascara;
    if (!tipo) return;
    let v = campo.value;
    // valor colado com ponto decimal ("1200.50") não pode virar 120.050
    if (tipo === "dinheiro" && ev.inputType === "insertFromPaste") v = v.replace(/^(\s*\d+)\.(\d{1,2}\s*)$/, "$1,$2");
    // no percentual o ponto vale como vírgula, inclusive na posição do cursor
    if (tipo === "percentual") v = v.replace(/\./g, ",");
    const antes = util(v.slice(0, campo.selectionStart ?? v.length));
    campo.value = MASCARAS[tipo](v);
    // mantém o cursor depois do mesmo número de caracteres digitados
    let pos = 0;
    while (pos < campo.value.length && util(campo.value.slice(0, pos)) < antes) pos++;
    campo.setSelectionRange(pos, pos);
  });
  // o símbolo % aparece ao sair do campo
  raiz.addEventListener("focusin", (ev) => {
    if (ev.target.dataset?.mascara === "percentual") ev.target.value = ev.target.value.replace("%", "");
  });
  raiz.addEventListener("focusout", (ev) => {
    const c = ev.target;
    if (c.dataset?.mascara === "percentual" && c.value) c.value = `${c.value.replace(/,$/, "")}%`;
  });
}
