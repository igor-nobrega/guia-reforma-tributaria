import { el, painel } from "./dom.js";
import { simular, montar, PERCENTUAIS } from "./entrada.js";
import { grafico } from "./grafico.js";
import { compararMei } from "./mei_comparar.js";
import { REGIMES } from "./motor/comparador.js";

const NOMES = { simples: "Simples", hibrido: "Simples híbrido", presumido: "Presumido", real: "Lucro Real" };
const reais = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const ARQUIVOS = { simples2026: "simples_2026", simples2027: "simples_2027", consumo: "consumo", reducoes: "reducoes",
  irpj: "irpj_csll", folha: "folha", socios: "socios", mei: "mei" };
let regras;
async function carregarRegras() {
  const pares = await Promise.all(Object.entries(ARQUIVOS).map(async ([k, f]) => {
    const r = await fetch(`regras/${f}.json`);
    if (!r.ok) throw new Error(`Não foi possível carregar a regra ${f}.`);
    return [k, await r.json()];
  }));
  return Object.fromEntries(pares);
}

const campo = (rotulo, controle) => el("label", {}, rotulo, controle);
const texto = (name, rotulo, dica = "0") => {
  const entrada = el("input", { name, placeholder: dica, inputMode: "decimal" });
  entrada.dataset.mascara = PERCENTUAIS.includes(name) ? "percentual" : "dinheiro";
  return campo(rotulo, entrada);
};
const escolha = (name, rotulo, opcoes, valor) => {
  const s = el("select", { name }, ...Object.entries(opcoes).map(([value, t]) => el("option", { value, textContent: t })));
  if (valor) s.value = valor;
  return campo(rotulo, s);
};

export function mostrarSimulador(alvo, empresa) {
  const divisao = Number(empresa?.atividades[0].codigo.slice(0, 2) ?? 0);
  const comercio = divisao >= 5 && divisao <= 47;
  const anexo = !comercio ? "III" : divisao >= 45 ? "I" : "II";
  const saida = el("div");
  const form = el("form", { className: "campos" },
    escolha("regimeAtual", "Regime hoje", { simples: "Simples Nacional", presumido: "Lucro Presumido", real: "Lucro Real" },
      !empresa || empresa.simples ? "simples" : "presumido"),
    escolha("atividade", "Atividade", { comercio_industria: "Comércio ou indústria", servicos: "Serviços" }, comercio ? "comercio_industria" : "servicos"),
    escolha("anexo", "Anexo do Simples (confira no extrato)", { I: "I", II: "II", III: "III", IV: "IV", V: "V", fator_r: "III ou V (Fator R)" }, anexo),
    texto("receita", "Faturamento anual (R$)", "600.000"), texto("folha", "Folha anual, sem pró-labore (R$)"),
    texto("proLabore", "Pró-labore anual, todos os sócios (R$)"), campo("Sócios", el("input", { name: "socios", type: "number", min: 1, max: 20, value: 1 })),
    texto("creditaveis", "Compras e despesas com crédito, por ano (R$)"), texto("outrosCustos", "Outros custos anuais, sem crédito (R$)"),
    texto("b2b", "Vendas a empresas que usam crédito (%)"), texto("iss", "ISS efetivo (%)"), texto("icms", "ICMS efetivo (%)"),
    escolha("reducao", "Redução de CBS e IBS", { nenhuma: "Nenhuma", profissao_regulamentada: "30% (profissão regulamentada)",
      saude: "60% (saúde)", educacao: "60% (educação)", outros_60: "60% (outros)", aliquota_zero: "Alíquota zero" }),
    escolha("repasse", "Repasse do aumento ao preço", { padrao: "Padrão: 100%", alerta: "Alerta: 80%", alto_risco: "Alto risco: 60%" }),
    el("button", { textContent: "Calcular" }));

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    saida.replaceChildren(el("p", { textContent: "Calculando..." }));
    try {
      regras ??= await carregarRegras();
      const { repasse, ...campos } = Object.fromEntries(new FormData(form));
      const blocos = resultado(simular(campos, repasse, regras));
      const dados = montar(campos);
      // só faz sentido comparar com MEI perto do limite dele
      if (dados.regimeAtual === "simples" && dados.receita <= 14000000) blocos.splice(1, 0, painelMei(compararMei(dados, regras)));
      saida.replaceChildren(...blocos, el("button", { type: "button", className: "imprimir", textContent: "Salvar em PDF", onclick: () => window.print() }));
      saida.scrollIntoView({ behavior: "smooth" });
    } catch (erro) {
      saida.replaceChildren(el("p", { role: "alert", textContent: erro.message }));
    }
  });
  const nota = empresa?.mei ? [el("p", { textContent: "A comparação com o MEI aparece nos resultados. A tabela de regimes trata a empresa como microempresa." })] : [];
  alvo.replaceChildren(painel("Seus números", ...nota, form), saida);
}

function painelMei(anos) {
  const linha = (tag, v) => el("tr", {}, ...v.map((t) => el(tag, { textContent: t })));
  const situacoes = { desenquadra_em_janeiro_seguinte: "passa do limite: sai em janeiro seguinte", desenquadra_retroativo: "acima do limite" };
  return painel("MEI ou microempresa?", el("div", { className: "tabela" }, el("table", {},
    linha("th", ["Ano", "Como MEI", "Como microempresa"]),
    ...anos.map((a) => linha("td", [String(a.ano), a.mei === null ? a.motivo : `${reais(a.mei)}${situacoes[a.situacao] ? `\n${situacoes[a.situacao]}` : ""}`, reais(a.me)])))),
    el("p", { textContent: "Valores por ano. A microempresa inclui o INSS de um salário mínimo de pró-labore, sem honorários contábeis. A lista de ocupações permitidas ao MEI não é verificada, e o MEI transfere pouco crédito a clientes empresa." }));
}

function resultado({ base, motivo, anos, socio }) {
  if (!anos[0].regimes) return [el("p", { role: "alert", textContent: motivo })];
  const linha = (tag, celulas) => el("tr", {}, ...celulas.map((c) => el(tag, typeof c === "string" ? { textContent: c } : c)));
  const tabela = el("table", {}, linha("th", ["Ano", ...REGIMES.map((r) => NOMES[r])]),
    ...anos.map((a) => linha("td", [String(a.ano), ...REGIMES.map((n) => {
      const x = a.regimes[n];
      if (!x.disponivel) return { textContent: "sem cálculo", title: x.motivo };
      return { className: n === a.melhor ? "melhor" : "",
        textContent: `${reais(x.impostos)}\nsobra ${reais(x.resultado)}\npreço +${(x.variacaoPreco * 100).toFixed(1)}%` };
    })])));
  const final = anos.at(-1);
  const blocos = [
    painel("Hoje (2026)", el("p", { textContent: `Tributos de ${reais(base.impostos)} por ano. Sobram ${reais(base.resultado)}.` })),
    painel("Evolução dos tributos", grafico(["2026", ...anos.map((a) => String(a.ano))],
      REGIMES.map((n) => ({ nome: NOMES[n], valores: [n === "hibrido" ? null : base.impostos, ...anos.map((a) => (a.regimes[n].disponivel ? a.regimes[n].impostos : null))] }))),
      el("small", { textContent: "O ponto de 2026 é o que a empresa paga hoje, igual para todas as linhas." })),
    painel("De 2027 a 2033", el("p", { textContent: final.melhor ? `Em 2033, a melhor opção nestes números é ${NOMES[final.melhor]} (marcada em cada ano na tabela).` : "" }),
      el("div", { className: "tabela" }, tabela)),
  ];
  if (socio.disponivel) blocos.push(painel("Pró-labore (regras de 2026)", el("p", { textContent:
    `O valor que mais deixa dinheiro com os sócios é ${reais(socio.melhor.proLaboreMensal)} por mês para cada um` +
    (socio.ganho === null ? "." : `, ${reais(socio.ganho)} por ano a mais que o atual.`) })));
  blocos.push(painel("Antes de decidir", el("ul", {}, ...[...final.avisos, `Confiança das regras: ${final.confianca}.`,
    "Engenharia de produto ainda não está incluída."].map((t) => el("li", { textContent: t })))));
  return blocos;
}
