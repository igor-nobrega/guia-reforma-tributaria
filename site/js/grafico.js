// Linhas de tributos por ano, em SVG simples.
const CORES = ["#1f8a8a", "#f2b134", "#c2557a", "#6c7ae0"];
const svg = (tag, attrs, texto) => {
  const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (texto) n.textContent = texto;
  return n;
};

/** series: [{ nome, valores: [centavos ou null] }] */
export function grafico(anos, series) {
  const maximo = Math.max(1, ...series.flatMap((s) => s.valores.filter((v) => v !== null)));
  const x = (i) => 70 + (i * 500) / (anos.length - 1);
  const y = (v) => 220 - (v / maximo) * 190;
  const g = svg("svg", { viewBox: "0 0 600 300", role: "img", "aria-label": "Tributos por ano em cada regime", width: "100%", fill: "currentColor", "font-size": 12 });
  for (const f of [0, 0.5, 1]) {
    g.append(svg("line", { x1: 70, x2: 570, y1: y(maximo * f), y2: y(maximo * f), stroke: "currentColor", opacity: 0.2 }),
      svg("text", { x: 62, y: y(maximo * f) + 4, "text-anchor": "end" }, `${Math.round((maximo * f) / 100000)} mil`));
  }
  anos.forEach((a, i) => g.append(svg("text", { x: x(i), y: 242, "text-anchor": "middle" }, a)));
  series.forEach((s, k) => {
    const pontos = s.valores.map((v, i) => (v === null ? null : `${x(i)},${y(v)}`)).filter(Boolean);
    if (!pontos.length) return;
    g.append(svg("polyline", { points: pontos.join(" "), fill: "none", stroke: CORES[k], "stroke-width": 3, "stroke-dasharray": k % 2 ? "8 4" : "none" }),
      svg("rect", { x: 70 + k * 135, y: 270, width: 16, height: 6, fill: CORES[k] }),
      svg("text", { x: 92 + k * 135, y: 278 }, s.nome));
  });
  return g;
}
