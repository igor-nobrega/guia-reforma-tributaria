// Slider com desfoque de movimento: o slide troca no pico do desfoque.
export function iniciarCarrossel(raiz) {
  const palco = raiz.querySelector(".palco");
  const slides = [...raiz.querySelectorAll(".slide")];
  const marcas = raiz.querySelector(".marcas");
  let atual = 0;
  const ir = (destino) => {
    atual = (destino + slides.length) % slides.length;
    palco.classList.remove("borrando");
    void palco.offsetWidth; // reinicia a animação
    palco.classList.add("borrando");
    setTimeout(() => {
      slides.forEach((s, i) => s.classList.toggle("ativo", i === atual));
      [...marcas.children].forEach((m, i) => m.setAttribute("aria-current", i === atual));
    }, 100);
  };
  slides.forEach((s, i) => {
    const b = Object.assign(document.createElement("button"), { type: "button", textContent: s.dataset.nome, onclick: () => ir(i) });
    b.setAttribute("aria-current", i === 0);
    marcas.append(b);
  });
  palco.addEventListener("animationend", (e) => e.elapsedTime > 0.2 && palco.classList.remove("borrando"));
  raiz.querySelector(".anterior").onclick = () => ir(atual - 1);
  raiz.querySelector(".proximo").onclick = () => ir(atual + 1);
  raiz.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") ir(atual - 1);
    if (e.key === "ArrowRight") ir(atual + 1);
  });
  let x = null; // arrastar com o dedo
  palco.addEventListener("pointerdown", (e) => (x = e.clientX));
  palco.addEventListener("pointerup", (e) => {
    if (x !== null && Math.abs(e.clientX - x) > 50) ir(atual + (e.clientX < x ? 1 : -1));
    x = null;
  });
  palco.style.touchAction = "pan-y";
  palco.addEventListener("dragstart", (e) => e.preventDefault());
}
