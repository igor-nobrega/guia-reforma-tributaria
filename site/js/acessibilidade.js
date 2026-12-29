// Painel de acessibilidade: tamanho da fonte, tema claro ou escuro e alto contraste.
const CHAVE = "guia-acessibilidade";
const raiz = document.documentElement;
let pref = { fonte: 100, tema: null };
try { pref = { ...pref, ...JSON.parse(localStorage.getItem(CHAVE)) }; } catch { /* segue com o padrão */ }

const painel = document.createElement("div");
painel.className = "acessibilidade";
painel.setAttribute("role", "group");
painel.setAttribute("aria-label", "Acessibilidade");

const botao = (texto, rotulo, acao) => {
  const b = Object.assign(document.createElement("button"), { type: "button", textContent: texto, title: rotulo });
  b.setAttribute("aria-label", rotulo);
  b.onclick = () => { acao(); aplicar(); };
  painel.append(b);
  return b;
};
const fonte = (passo) => () => (pref.fonte = Math.min(150, Math.max(90, pref.fonte + passo)));
botao("A-", "Diminuir a fonte", fonte(-10));
botao("A+", "Aumentar a fonte", fonte(10));
const temas = Object.entries({ claro: "Claro", escuro: "Escuro", contraste: "Alto contraste" })
  .map(([tema, nome]) => [tema, botao(nome, `Tema ${nome.toLowerCase()}`, () => (pref.tema = pref.tema === tema ? null : tema))]);

function aplicar() {
  raiz.style.fontSize = `${pref.fonte}%`;
  if (pref.tema) raiz.dataset.tema = pref.tema;
  else delete raiz.dataset.tema;
  for (const [tema, b] of temas) b.setAttribute("aria-pressed", pref.tema === tema);
  try { localStorage.setItem(CHAVE, JSON.stringify(pref)); } catch { /* sem armazenamento, vale só nesta visita */ }
}

document.querySelector("main").prepend(painel);
aplicar();
