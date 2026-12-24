import { el, painel, rotularTabelas } from "./dom.js";
import { ativarMascaras } from "./mascara.js";
import { centavos, percentual } from "./entrada.js";
import { compararProduto } from "./motor/produto.js";

const CASOS = { "Refrigerante → bebida láctea": ["refrigerante", "bebida_lactea"], "Sorvete → iogurte": ["sorvete", "iogurte"], "Bombom → wafer": ["bombom", "wafer"] };
const reais = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const form = document.querySelector("#produto");
const saida = document.querySelector("#saida");
ativarMascaras(document);
rotularTabelas(document.body);

const [consumo, produtos] = await Promise.all(["consumo", "produtos"].map((n) => fetch(`regras/${n}.json`).then((r) => r.json())));
const opcao = (value, textContent) => el("option", { value, textContent });
form.caso.append(...Object.keys(CASOS).map((n) => opcao(n, n)));
for (const s of [form.de, form.para])
  s.append(...Object.entries(produtos.regras[0].itens).map(([k, i]) => opcao(k, `${i.nome} (${i.ncm})`)));
const aplicarCaso = () => ([form.de.value, form.para.value] = CASOS[form.caso.value]);
form.caso.addEventListener("change", aplicarCaso);
aplicarCaso();

form.addEventListener("submit", (ev) => {
  ev.preventDefault();
  try {
    const anos = compararProduto({ receita: centavos(form.receita.value), de: form.de.value, para: form.para.value,
      ipiDe: percentual(form.ipiDe.value), ipiPara: percentual(form.ipiPara.value) }, { consumo, produtos });
    const custo = centavos(form.custo.value);
    const total = anos.filter((a) => a.ano >= 2027).reduce((s, a) => s + a.economia, 0);
    const em2028 = anos[2].economia;
    const retorno = !custo ? "" : em2028 > 0 ? ` O custo se paga em ${(custo / em2028).toFixed(1).replace(".", ",")} ano(s), pelo ganho de 2028.` : " O custo não se paga.";
    const linha = (tag, v) => el("tr", {}, ...v.map((t) => el(tag, { textContent: t })));
    saida.replaceChildren(painel(total > 0 ? `Economia de ${reais(total)} de 2027 a 2033` : "Não há economia de 2027 a 2033",
      el("p", { textContent: `Alíquotas de 2029 em diante são premissa (cenário central).${retorno}` }),
      el("div", { className: "tabela" }, el("table", {}, linha("th", ["Ano", "Hoje", "Alternativa", "Economia"]),
        ...anos.map((a) => linha("td", [String(a.ano), reais(a.atual), reais(a.alternativa), reais(a.economia)])))),
      el("small", { textContent: "Em 2026 a comparação considera só o IPI informado. Confirme NCM e composição com um especialista antes de investir; uma consulta formal à Receita reduz o risco." })));
  } catch (erro) {
    saida.replaceChildren(el("p", { role: "alert", textContent: erro.message }));
  }
});
