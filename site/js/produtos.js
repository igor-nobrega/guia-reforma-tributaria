import "./acessibilidade.js";
import { el, painel } from "./dom.js";
import { iniciarCarrossel } from "./carrossel.js";
import { ativarMascaras } from "./mascara.js";
import { centavos } from "./entrada.js";
import { validar, consultar, limpar } from "./cnpj.js";
import { engenhariaPara } from "./engenharia.js";
import { compararProduto } from "./motor/produto.js";

const $ = (s) => document.querySelector(s);
const reais = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
ativarMascaras(document);
iniciarCarrossel($(".carrossel"));

let regras;
function calculadora(o) {
  const entrada = el("input", { inputMode: "decimal", placeholder: "Venda anual desse produto (R$)", ariaLabel: "Venda anual desse produto" });
  entrada.dataset.mascara = "dinheiro";
  const resposta = el("p", { role: "status" });
  const botao = el("button", { type: "button", textContent: "Estimar economia" });
  botao.onclick = async () => {
    try {
      regras ??= Object.fromEntries(await Promise.all(["consumo", "produtos"].map(async (n) => [n, await (await fetch(`regras/${n}.json`)).json()])));
      const receita = centavos(entrada.value);
      if (!receita) return (resposta.textContent = "Informe a venda anual.");
      const anos = compararProduto({ receita, de: o.de, para: o.para }, regras);
      resposta.textContent = `Economia estimada: ${reais(anos[2].economia)} em 2028 e ${reais(anos.at(-1).economia)} em 2033, para quem está no regime regular ou híbrido.`;
    } catch (erro) { resposta.textContent = erro.message; }
  };
  return el("div", {}, el("div", { className: "linha" }, entrada, botao), resposta);
}

async function analisar(valor) {
  const saida = $("#saida");
  if (!validar(valor)) return saida.replaceChildren(el("p", { textContent: "CNPJ inválido." }));
  saida.replaceChildren(el("p", { textContent: "Analisando..." }));
  try {
    const e = await consultar(valor);
    const achados = engenhariaPara(e.atividades);
    saida.replaceChildren(el("p", {}, el("strong", { textContent: e.nome })), ...(achados.length
      ? achados.map((o) => painel(o.titulo, el("small", { textContent: `Pelo CNAE ${o.atividade.codigo}: ${o.atividade.descricao ?? ""}` }),
          el("p", { textContent: o.texto }), calculadora(o)))
      : [painel("Na sua empresa, não encontramos produtos em que a engenharia é possível",
          el("p", { textContent: "Pelas atividades do cadastro, não há hipótese conhecida de mudança de produto. Reduções por atividade, que não exigem mudar o produto, aparecem na tela inicial." }))]));
  } catch (erro) {
    saida.replaceChildren(el("p", { textContent: erro.message }));
  }
}

$("#busca").addEventListener("submit", (ev) => { ev.preventDefault(); analisar($("#cnpj").value); });
const inicial = limpar(new URLSearchParams(location.search).get("cnpj") ?? "");
if (inicial) {
  $("#cnpj").value = inicial;
  $("#cnpj").dispatchEvent(new Event("input", { bubbles: true }));
  analisar(inicial);
}
