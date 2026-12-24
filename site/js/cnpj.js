// Validação e leitura do cadastro. Aceita o CNPJ alfanumérico.
export const limpar = (v) => String(v).toUpperCase().replace(/[.\/\-\s]/g, "");

export function validar(valor) {
  const c = limpar(valor);
  if (!/^[0-9A-Z]{12}\d{2}$/.test(c) || /^(.)\1{13}$/.test(c)) return false;
  const digito = (n) => {
    let soma = 0;
    for (let i = n - 1, peso = 2; i >= 0; i--, peso = peso === 9 ? 2 : peso + 1)
      soma += (c.charCodeAt(i) - 48) * peso;
    return soma % 11 < 2 ? 0 : 11 - (soma % 11);
  };
  return digito(12) === Number(c[12]) && digito(13) === Number(c[13]);
}

const cnae = (codigo) => String(codigo).padStart(7, "0");

export function normalizar(d) {
  return {
    nome: d.razao_social, inicio: d.data_inicio_atividade, capital: d.capital_social, porte: d.codigo_porte, natureza: String(d.codigo_natureza_juridica ?? ""), situacao: d.descricao_situacao_cadastral, uf: d.uf, cidade: d.municipio,
    ibge: String(d.codigo_municipio_ibge ?? ""), mei: d.opcao_pelo_mei === true, simples: d.opcao_pelo_simples === true,
    atividades: [{ codigo: cnae(d.cnae_fiscal), descricao: d.cnae_fiscal_descricao },
      ...(d.cnaes_secundarios ?? []).filter((s) => Number(s.codigo) > 0)
        .map((s) => ({ codigo: cnae(s.codigo), descricao: s.descricao }))],
  };
}

export async function consultar(valor, buscar = fetch) {
  const c = limpar(valor);
  for (const url of [`https://brasilapi.com.br/api/cnpj/v1/${c}`, `https://minhareceita.org/${c}`]) {
    try {
      const r = await buscar(url, { signal: AbortSignal.timeout(12000) });
      if (r.ok) return normalizar(await r.json());
    } catch { /* tenta o próximo serviço */ }
  }
  throw new Error("Não foi possível obter o cadastro agora. Confira o CNPJ ou tente em alguns minutos.");
}

/** Itens a investigar, sem valores em reais: o cadastro não informa faturamento. */
export function oportunidades(e) {
  const divisoes = e.atividades.map((a) => a.codigo.slice(0, 2));
  const tem = (...d) => divisoes.some((x) => d.includes(x));
  const itens = [];
  if (tem("01", "02", "03", "64", "65", "66", "68"))
    itens.push("Há atividade agro, financeira ou imobiliária, que ainda não calculamos.");
  if (e.mei) itens.push("Como MEI, acompanhe o limite de faturamento e compare com a microempresa antes de ultrapassá-lo.");
  else if (e.simples) itens.push("Se vende para empresas, compare o Simples padrão com o híbrido.");
  else itens.push("Compare Simples, Lucro Presumido e Lucro Real com seus números.");
  if (!e.mei && tem("62", "63", "69", "70", "71", "72", "73", "74", "86"))
    itens.push("Em serviços, o pró-labore pode mudar o anexo do Simples (Fator R).");
  if (tem("85", "86")) itens.push("Saúde e educação podem ter redução de 60% de CBS e IBS. Confirme o serviço na lista.");
  if (tem("69", "71", "75")) itens.push("Profissões regulamentadas podem ter redução de 30%, com requisitos.");
  if (tem("10", "11", "46", "47")) itens.push("Revise a classificação (NCM) dos produtos: a redução varia por item.");
  return itens;
}
