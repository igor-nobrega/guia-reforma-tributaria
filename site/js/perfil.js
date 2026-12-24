// Enquadramento por CNAE e grupo da empresa, com a mesma fórmula de pipeline/modelo.py.
const NOMES = { I: "I (comércio)", II: "II (indústria)", III: "III", IV: "IV (CPP fora do DAS)", fator_r: "III ou V (Fator R)" };

export function orientar(codigo, prefixos) {
  let achado;
  for (let n = codigo.length; n >= 2 && !achado; n--) achado = prefixos[codigo.slice(0, n)];
  const [anexo, reducao] = achado ?? [];
  const divisao = Number(codigo.slice(0, 2));
  const baixa = (divisao >= 5 && divisao <= 47) || codigo.startsWith("493");
  return {
    chave: anexo ?? null,
    anexo: NOMES[anexo] ?? "depende da atividade",
    presuncao: baixa ? "8% / 12%" : divisao >= 55 ? "32% / 32% (há exceções)" : "depende da atividade",
    reducao: reducao ? `${reducao}%, com requisitos` : "nenhuma indicada",
  };
}

export function vetor(e, logMunicipio, anoAtual) {
  return [
    e.inicio ? Math.min(Math.max(anoAtual - Number(e.inicio.slice(0, 4)), 0), 80) : 0,
    Math.log10(1 + Math.max(e.capital ?? 0, 0)),
    Math.min(e.atividades.length - 1, 20),
    logMunicipio,
    e.simples ? 1 : 0,
    e.porte === 3 ? 1 : 0,
    e.porte === 5 ? 1 : 0,
    e.natureza === "2135" ? 1 : 0,
    e.natureza?.startsWith("204") ? 1 : 0,
  ];
}

export function grupoDaEmpresa(e, modelo, logMunicipio, anoAtual) {
  if (!modelo || (e.natureza && !e.natureza.startsWith("2"))) return null;
  const v = vetor(e, logMunicipio, anoAtual);
  let achado;
  if (modelo.metodo === "kmeans") {
    const x = v.map((n, i) => (n - modelo.media[i]) / modelo.desvio[i]).map((n, i) => (i < 4 ? Math.max(-4, Math.min(4, n)) : n));
    const distancia = (g) => g.centro.reduce((s, c, i) => s + (c - x[i]) ** 2, 0);
    achado = [...modelo.grupos].sort((a, b) => distancia(a) - distancia(b))[0];
  } else {
    const id = (v[5] + 2 * v[6]) * 3 + (v[0] >= 10 ? 2 : v[0] >= 3 ? 1 : 0);
    achado = modelo.grupos.find((g) => g.id === id);
  }
  return achado ? { ...achado, metodo: modelo.metodo } : null;
}
