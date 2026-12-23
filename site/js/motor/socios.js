// Tributação do sócio (pró-labore + dividendos) e busca do melhor pró-labore.
import { piorStatus, vigente, validarCentavos } from "./comum.js";
import { calcularNoPreco, custos } from "./comparador.js";

const regra = (conjunto, id) => conjunto.regras.find((r) => r.id === id);
const PASSO = 10000; // R$ 100
const MAXIMO = 6000000; // R$ 60 mil por mês

/** INSS e IRRF de um mês de pró-labore. */
export function impostosProLabore(proLabore, regras) {
  validarCentavos(proLabore, "proLabore");
  const inssRegra = regra(regras, "inss_socio");
  const ir = regra(regras, "irpf_mensal");
  const inss = Math.round((Math.min(proLabore, inssRegra.teto) * inssRegra.aliquota) / 10000);
  const base = Math.max(0, proLabore - Math.max(inss, ir.desconto_simplificado));
  const faixa = ir.faixas.find((f) => f.ate === null || base <= f.ate);
  let irrf = Math.max(0, Math.round((base * faixa.aliquota) / 10000) - faixa.deducao);
  const red = ir.reducao;
  const reducao = proLabore <= red.total_ate ? red.valor_maximo
    : proLabore < red.zera_em ? red.constante - Math.round((proLabore * red.coeficiente_milionesimos) / 1e6) : 0;
  irrf = Math.max(0, irrf - reducao);
  return { inss, irrf };
}

/** Resultado anual de um sócio. `dividendos`: total do ano, distribuído em 12 parcelas iguais. */
export function calcularSocio({ proLabore, dividendos }, regras) {
  validarCentavos(dividendos, "dividendos");
  const d = regra(regras, "dividendos");
  const mes = impostosProLabore(proLabore, regras);
  const renda = proLabore * 12 + dividendos;
  const parcela = Math.round(dividendos / 12);
  const retido = parcela > d.retencao_acima_mensal ? Math.round((parcela * d.retencao) / 10000) * 12 : 0;
  // imposto mínimo: alíquota sobe em linha reta entre os dois limites
  const progresso = Math.min(1, Math.max(0, (renda - d.minimo_a_partir_anual) / (d.minimo_pleno_anual - d.minimo_a_partir_anual)));
  const minimo = Math.round((renda * d.minimo_aliquota * progresso) / 10000);
  // o que foi retido é abatido ou devolvido no ajuste: vale o maior entre o IR normal e o mínimo
  const irTotal = Math.max(mes.irrf * 12, minimo);
  const inss = mes.inss * 12;
  return { inss, irTotal, retidoNaFonte: retido, imposto: inss + irTotal, liquido: renda - inss - irTotal };
}

/**
 * Procura o pró-labore mensal por sócio que deixa mais dinheiro com os sócios.
 * Entrada como a de compararRegimes, mais `ano`, `regime`, `socios` e `proLabore` (total anual atual).
 * O preço é mantido (entrada.receita) e todo o lucro é distribuído em partes iguais.
 */
export function otimizarProLabore(entrada, regras) {
  const informado = Object.fromEntries(Object.entries(entrada).filter(([, v]) => v !== undefined));
  const e = { folha: 0, proLabore: 0, creditaveis: 0, outrosCustos: 0, icms: 0, iss: 0, socios: 1, ...informado };
  for (const n of ["receita", "folha", "proLabore", "creditaveis", "outrosCustos", "icms", "iss"]) validarCentavos(e[n], n);
  if (e.receita === 0) throw new RangeError("receita deve ser maior que zero");
  if (!Number.isInteger(e.socios) || e.socios < 1 || e.socios > 20) throw new RangeError("socios deve ir de 1 a 20");
  if (!Number.isInteger(e.ano) || e.ano < 2026 || e.ano > 2033) throw new RangeError("ano deve ir de 2026 a 2033");
  if (!["simples", "hibrido", "presumido", "real"].includes(e.regime)) throw new RangeError(`regime inválido: ${e.regime}`);
  if (e.regime === "hibrido" && e.ano < 2027) throw new RangeError("o híbrido começa em 2027");

  const minimo = regras.socios.regras.find((r) => r.id.startsWith("salario_minimo") && vigente(r, `${e.ano}-01`));
  let motivo = null;
  const avaliar = (mensal) => {
    const dados = { ...e, proLabore: mensal * 12 * e.socios };
    const empresa = calcularNoPreco(e.receita, e.ano, e.regime, dados, regras);
    if (!empresa.disponivel) { motivo = empresa.motivo; return null; }
    const lucro = e.receita - empresa.impostos - custos(dados);
    const socio = calcularSocio({ proLabore: mensal, dividendos: Math.round(Math.max(0, lucro) / e.socios) }, regras.socios);
    return {
      proLaboreMensal: mensal,
      impostosEmpresa: empresa.impostos,
      impostosSocios: socio.imposto * e.socios,
      lucro,
      liquidoSocios: socio.liquido * e.socios + Math.min(0, lucro),
      confianca: empresa.confianca,
    };
  };

  // grade de R$ 100 mais o ponto exato do Fator R (28%)
  const candidatos = new Set([minimo.valor]);
  for (let v = Math.ceil(minimo.valor / PASSO) * PASSO; v <= MAXIMO; v += PASSO) candidatos.add(v);
  const fatorR = Math.ceil((e.receita * 0.28 - Math.round(e.folha * 1.08)) / (12 * e.socios));
  if (fatorR > minimo.valor && fatorR <= MAXIMO) candidatos.add(fatorR);

  let melhor = null;
  for (const mensal of [...candidatos].sort((a, b) => a - b)) {
    const r = avaliar(mensal);
    if (r && (!melhor || r.liquidoSocios > melhor.liquidoSocios)) melhor = r;
  }
  if (!melhor) return { disponivel: false, motivo };
  const atualMensal = Math.round(e.proLabore / (12 * e.socios));
  const atual = e.proLabore > 0 ? avaliar(atualMensal) : null;
  const usadas = regras.socios.regras.filter((r) => !r.id.startsWith("salario_minimo") || r === minimo);

  const avisos = [
    "Preço mantido e todo o lucro distribuído em partes iguais; os sócios não têm outra renda.",
    "O Fator R olha os 12 meses anteriores: o efeito de mudar o pró-labore não é imediato.",
    "Pró-labore menor reduz a base da aposentadoria, o que não entra na conta.",
    "A retenção de 10% sobre dividendos de empresas do Simples é discutida na Justiça.",
    "Sem escrituração contábil, o lucro isento no Simples e no Presumido é limitado.",
  ];
  return { disponivel: true, melhor, atual, ganho: atual ? melhor.liquidoSocios - atual.liquidoSocios : null,
    confianca: piorStatus(...usadas, { status: melhor.confianca }), avisos };
}
