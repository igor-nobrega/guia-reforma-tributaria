import "./acessibilidade.js";
import { validar, consultar, oportunidades, limpar } from "./cnpj.js";
import { el, painel, rotularTabelas } from "./dom.js";
import { orientar, grupoDaEmpresa } from "./perfil.js";
import { ativarMascaras } from "./mascara.js";
import { mostrarSimulador } from "./simulador.js";

const $ = (s) => document.querySelector(s);
ativarMascaras(document);
rotularTabelas(document.body);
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

const reais = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

async function enquadramento(e) {
  const r = await fetch("regras/cnae_orientacao.json").then((x) => x.json());
  const linha = (tag, v) => el("tr", {}, ...v.map((t) => el(tag, { textContent: t })));
  return painel("Enquadramento provável por atividade",
    el("div", { className: "tabela" }, el("table", {}, linha("th", ["CNAE", "Anexo do Simples", "Presunção IRPJ/CSLL", "Possível redução CBS/IBS"]),
      ...e.atividades.map((a) => {
        const o = orientar(a.codigo, r.regras[0].prefixos);
        return linha("td", [`${a.codigo}\n${a.descricao ?? ""}`, o.anexo, o.presuncao, o.reducao]);
      }))),
    el("p", { textContent: "Indicação inicial pelo código. O que vale é a atividade exercida: confirme com o contador." }));
}

async function grupo(e) {
  if (e.mei) return [];
  const divisao = e.atividades[0].codigo.slice(0, 2);
  const [modelos, municipios] = await Promise.all([ler("modelos.json"), ler("lista_municipios.json")]);
  const g = modelos && grupoDaEmpresa(e, modelos.divisoes[divisao], municipios?.[e.ibge]?.[2] ?? 0, new Date().getFullYear());
  if (!g) return [];
  return [painel("Onde a empresa se encaixa no setor",
    el("p", { textContent: `Grupo com ${porcento(g.parte)} das empresas da amostra desta divisão: idade mediana de ${numero(g.idade_mediana)} anos, capital mediano de ${reais(g.capital_mediano)}, ${porcento(g.parte_simples)} no Simples.` }),
    el("p", { textContent: `Esta empresa: capital de ${reais(e.capital ?? 0)}, aberta em ${e.inicio?.slice(0, 4) ?? "data não informada"}, ${e.simples ? "optante" : "não optante"} do Simples.` }),
    el("small", { textContent: g.metodo === "kmeans" ? "Grupo definido por K-Means." : "Neste setor vale a regra de porte e idade: o K-Means não a superou." }))];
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
      await enquadramento(e),
      ...(await grupo(e)),
      painel("Empresas com a mesma atividade principal", await pares(e)),
      painel("Atividades", lista(e.atividades.map((a) => `${a.codigo}: ${a.descricao}`))));
    estado.textContent = "";
    mostrarSimulador($("#simulador"), e);
    $("#link-produtos").href = `produtos.html?cnpj=${limpar($("#cnpj").value)}`;
  } catch (erro) {
    estado.textContent = `${erro.message} Você pode preencher os números abaixo mesmo assim.`;
    mostrarSimulador($("#simulador"));
  } finally {
    botao.disabled = false;
  }
});
