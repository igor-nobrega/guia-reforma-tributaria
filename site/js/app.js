import { validar, consultar, oportunidades } from "./cnpj.js";
import { el, painel } from "./dom.js";
import { ativarMascaras } from "./mascara.js";
import { mostrarSimulador } from "./simulador.js";

const $ = (s) => document.querySelector(s);
ativarMascaras(document);
const ler = (caminho) => fetch(`dados/${caminho}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const numero = (v) => v.toLocaleString("pt-BR");
const porcento = (v) => `${Math.round(v * 100)}%`;

for (const [ano, ibs] of [[2026, 0], [2027, 0], [2028, 0], [2029, 10], [2030, 20], [2031, 30], [2032, 40], [2033, 100]]) {
  const li = el("li", { textContent: ano, title: `${ibs}% já no IBS` });
  li.style.setProperty("--ibs", `${ibs}%`);
  $(".regua").append(li);
}

async function pares(e) {
  const { codigo } = e.atividades[0];
  const [cidade, estado] = await Promise.all([ler(`municipios/${e.uf}.json`), ler(`setores/${codigo.slice(0, 2)}.json`)]);
  const linhas = [[e.cidade, cidade?.[e.ibge]?.[codigo]], [e.uf, estado?.[e.uf]?.[codigo]]].filter(([, v]) => v);
  if (!linhas.length) return el("p", { textContent: "Sem resumo para esta atividade (grupos com menos de 10 empresas não são publicados)." });
  const linha = (tag, valores) => el("tr", {}, ...valores.map((v) => el(tag, { textContent: v })));
  return el("div", { className: "tabela" }, el("table", {},
    linha("th", ["Local", "Ativas", "MEI", "Simples", "Idade mediana"]),
    ...linhas.map(([local, [n, mei, simples, idade]]) =>
      linha("td", [local, numero(n), porcento(mei), porcento(simples), `${numero(idade)} anos`]))));
}

$("#busca").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const botao = ev.target.querySelector("button");
  const estado = $("#estado");
  $("#resultado").replaceChildren();
  $("#simulador").replaceChildren();
  if (!validar($("#cnpj").value)) return (estado.textContent = "CNPJ inválido. Confira os 14 caracteres.");
  botao.disabled = true;
  estado.textContent = "Consultando...";
  try {
    const e = await consultar($("#cnpj").value);
    const dado = (t, d) => el("div", {}, el("dt", { textContent: t }), el("dd", { textContent: d || "não informado" }));
    const lista = (itens) => el("ul", {}, ...itens.map((t) => el("li", { textContent: t })));
    $("#resultado").append(
      painel(e.nome, el("dl", {}, dado("Situação", e.situacao), dado("Local", `${e.cidade}, ${e.uf}`),
        dado("Regime no cadastro", e.mei ? "MEI" : e.simples ? "Simples Nacional" : "Fora do Simples"))),
      painel("O que vale investigar", lista(oportunidades(e))),
      painel("Empresas com a mesma atividade principal", await pares(e)),
      painel("Atividades", lista(e.atividades.map((a) => `${a.codigo}: ${a.descricao}`))));
    estado.textContent = "";
    mostrarSimulador($("#simulador"), e);
  } catch (erro) {
    estado.textContent = `${erro.message} Você pode preencher os números abaixo mesmo assim.`;
    mostrarSimulador($("#simulador"));
  } finally {
    botao.disabled = false;
  }
});
