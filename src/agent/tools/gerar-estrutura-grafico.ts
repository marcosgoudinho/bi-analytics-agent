import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { obterResultado, type ResultadoArmazenado } from "../result-store.js";
import { corDoSlot, MAX_SERIES } from "../../viz/palette.js";
import type { PayloadGrafico, SerieGrafico, TipoGrafico } from "../../types/chart.js";

/** Alem disto, cor deixa de separar classes — o payload vira tabela. */
const LIMITE_CATEGORIAS_PARA_COR = 12;
/** Rotulos longos leem melhor na horizontal. */
const COMPRIMENTO_ROTULO_LONGO = 14;

const entradaSchema = z.object({
  resultado_id: z
    .string()
    .describe("O `resultado_id` devolvido por executar_consulta_analitica."),
  titulo: z.string().describe("Titulo curto e descritivo, em portugues, do que o grafico mostra."),
  tipo: z
    .enum([
      "auto",
      "indicador",
      "linha",
      "area",
      "barra",
      "barra_horizontal",
      "barra_agrupada",
      "barra_empilhada",
      "tabela",
    ])
    .optional()
    .describe(
      "Deixe em 'auto' (padrao) para que o servidor escolha a forma a partir do formato dos dados. " +
        "So force um tipo se a pergunta do usuario pedir explicitamente.",
    ),
  destacar: z
    .string()
    .optional()
    .describe(
      "Opcional: valor de categoria a destacar. As demais series ficam em cinza (forma de enfase).",
    ),
});

export const gerarEstruturaGrafico = tool(
  async (entrada) => {
    const resultado = obterResultado(entrada.resultado_id);
    if (!resultado) {
      return JSON.stringify({
        ok: false,
        erro:
          "resultado_id desconhecido ou expirado. Execute executar_consulta_analitica novamente e use o novo id.",
        corrigivel: true,
      });
    }

    if (resultado.linhas.length === 0) {
      return JSON.stringify({
        ok: false,
        erro: "A consulta nao retornou linhas — nao ha o que plotar. Revise os filtros.",
        corrigivel: true,
      });
    }

    const payload = montarPayload(resultado, entrada.titulo, entrada.tipo ?? "auto", entrada.destacar);
    return JSON.stringify({ ok: true, grafico: payload });
  },
  {
    name: "gerar_estrutura_grafico",
    description:
      "Converte um resultado de consulta no payload de renderizacao do front-end (tipo, labels, " +
      "datasets, cores, legenda e tabela acessivel). Chame apos executar_consulta_analitica, uma vez " +
      "por visualizacao. Prefira tipo='auto': a escolha da forma segue o formato dos dados.",
    schema: entradaSchema,
  },
);

// ---------------------------------------------------------------- heuristica

/**
 * Escolha da forma pelo trabalho que o leitor precisa fazer:
 *  - um numero unico  -> indicador (nunca um grafico de uma barra so)
 *  - eixo temporal    -> linha (area quando ha uma unica serie)
 *  - categorias       -> barra; horizontal quando os rotulos sao longos
 *  - 2 dimensoes      -> barra empilhada (parte-do-todo; nunca pizza)
 *  - classes demais   -> tabela (cor deixa de carregar sentido)
 */
function escolherTipo(
  r: ResultadoArmazenado,
  labels: string[],
  numeroDeSeries: number,
): TipoGrafico {
  const temporal = r.dimensoes.includes("data_venda");
  const numDimensoes = r.dimensoes.length;

  if (numDimensoes === 0) return "indicador";
  if (temporal) return numeroDeSeries === 1 ? "area" : "linha";
  if (numDimensoes >= 2) return "barra_empilhada";

  if (labels.length > LIMITE_CATEGORIAS_PARA_COR && numeroDeSeries > 1) return "tabela";

  const rotuloLongo = labels.some((l) => l.length > COMPRIMENTO_ROTULO_LONGO);
  if (numeroDeSeries > 1) return "barra_agrupada";
  return rotuloLongo || labels.length > 8 ? "barra_horizontal" : "barra";
}

function montarPayload(
  r: ResultadoArmazenado,
  titulo: string,
  tipoPedido: TipoGrafico | "auto",
  destacar?: string,
): PayloadGrafico {
  const notas: string[] = [];

  // -------------------------------------------------------------- indicador
  if (r.dimensoes.length === 0) {
    return montarIndicador(r, titulo);
  }

  const dimPrincipal = r.dimensoes[0]!;
  const dimSerie = r.dimensoes[1];

  const labels = valoresUnicos(r.linhas, dimPrincipal);

  // 2 dimensoes: a segunda vira as series (parte-do-todo).
  // 1 dimensao: cada metrica vira uma serie.
  const datasets = dimSerie
    ? seriesPorDimensao(r, labels, dimPrincipal, dimSerie, notas)
    : seriesPorMetrica(r, labels, dimPrincipal);

  aplicarEnfase(datasets, destacar, notas);

  const tipo =
    tipoPedido === "auto" ? escolherTipo(r, labels, datasets.length) : tipoPedido;

  if (datasets.length >= 4) {
    notas.push(
      "Quatro ou mais series: rotule os pontos diretamente, nao confie so na legenda.",
    );
  }

  return {
    tipo,
    titulo,
    labels,
    datasets,
    eixo: {
      x: rotularEixo(dimPrincipal),
      y: datasets.length === 1 ? rotularEixo(datasets[0]!.nome) : null,
    },
    legenda: datasets.length >= 2,
    // Ate 4 series cabem rotulos diretos; acima disso a legenda carrega sozinha.
    rotulosDiretos: datasets.length <= 4,
    paleta: datasets.length === 1 ? "sequencial" : "categorica",
    tabela: montarTabela(r),
    notas,
  };
}

function montarIndicador(r: ResultadoArmazenado, titulo: string): PayloadGrafico {
  const linha = r.linhas[0] ?? {};
  const datasets: SerieGrafico[] = r.metricas.map((m, i) => ({
    nome: rotularEixo(m.nome),
    valores: [numeroOuNulo(linha[m.nome])],
    cor: cores(i),
    formato: m.formato,
  }));

  return {
    tipo: "indicador",
    titulo,
    labels: [],
    datasets,
    eixo: { x: null, y: null },
    legenda: false,
    rotulosDiretos: true,
    paleta: "categorica",
    tabela: montarTabela(r),
    notas:
      datasets.length > 1
        ? ["Varios indicadores: renderize como uma linha de stat tiles, nao como um grafico."]
        : [],
  };
}

/** Uma serie por metrica (caso de 1 dimensao). */
function seriesPorMetrica(
  r: ResultadoArmazenado,
  labels: string[],
  dim: string,
): SerieGrafico[] {
  const indicePorLabel = new Map(labels.map((l, i) => [l, i]));

  return r.metricas.map((m, i) => {
    const valores: Array<number | null> = new Array(labels.length).fill(null);
    for (const linha of r.linhas) {
      const idx = indicePorLabel.get(textoDe(linha[dim]));
      if (idx !== undefined) valores[idx] = numeroOuNulo(linha[m.nome]);
    }
    return { nome: rotularEixo(m.nome), valores, cor: cores(i), formato: m.formato };
  });
}

/**
 * Uma serie por valor da segunda dimensao (caso de 2 dimensoes).
 * A cauda alem do teto de slots e dobrada em "Outros" — nunca geramos um matiz
 * novo, porque uma 9a cor e indistinguivel das existentes sob daltonismo.
 */
function seriesPorDimensao(
  r: ResultadoArmazenado,
  labels: string[],
  dimPrincipal: string,
  dimSerie: string,
  notas: string[],
): SerieGrafico[] {
  const metrica = r.metricas[0]!;
  const indicePorLabel = new Map(labels.map((l, i) => [l, i]));

  // Ordena as series por magnitude total para decidir quem entra nos slots.
  const totais = new Map<string, number>();
  for (const linha of r.linhas) {
    const chave = textoDe(linha[dimSerie]);
    totais.set(chave, (totais.get(chave) ?? 0) + (numeroOuNulo(linha[metrica.nome]) ?? 0));
  }
  const ordenadas = [...totais.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);

  const visiveis = ordenadas.slice(0, MAX_SERIES - (ordenadas.length > MAX_SERIES ? 1 : 0));
  const dobradas = new Set(ordenadas.slice(visiveis.length));

  if (dobradas.size > 0) {
    notas.push(
      `${dobradas.size} categorias de "${dimSerie}" foram agrupadas em "Outros" — o teto de cores ` +
        `categoricas e ${MAX_SERIES}.`,
    );
  }

  const series: SerieGrafico[] = visiveis.map((nome, i) => ({
    nome,
    valores: new Array(labels.length).fill(null),
    cor: cores(i),
    formato: metrica.formato,
  }));
  const porNome = new Map(series.map((s) => [s.nome, s]));

  let outros: SerieGrafico | undefined;
  if (dobradas.size > 0) {
    outros = {
      nome: "Outros",
      valores: new Array(labels.length).fill(null),
      // Cinza neutro: "Outros" nao e uma entidade, e o resto.
      cor: { light: "#898781", dark: "#898781" },
      formato: metrica.formato,
      agregada: true,
    };
    series.push(outros);
  }

  for (const linha of r.linhas) {
    const idx = indicePorLabel.get(textoDe(linha[dimPrincipal]));
    if (idx === undefined) continue;
    const chave = textoDe(linha[dimSerie]);
    const valor = numeroOuNulo(linha[metrica.nome]);
    const alvo = dobradas.has(chave) ? outros : porNome.get(chave);
    if (!alvo || valor === null) continue;
    alvo.valores[idx] = (alvo.valores[idx] ?? 0) + valor;
  }

  return series;
}

/** Forma de enfase: uma serie no matiz de destaque, o resto recuado em cinza. */
function aplicarEnfase(datasets: SerieGrafico[], destacar: string | undefined, notas: string[]): void {
  if (!destacar) return;
  const alvo = datasets.find((d) => d.nome.toLowerCase() === destacar.toLowerCase());
  if (!alvo) {
    notas.push(`Serie "${destacar}" nao encontrada; nenhuma enfase aplicada.`);
    return;
  }
  for (const d of datasets) {
    if (d !== alvo) d.cor = { light: "#c3c2b7", dark: "#52514e" };
  }
  alvo.cor = cores(0);
  notas.push(`Enfase em "${alvo.nome}"; demais series recuadas em cinza.`);
}

// ------------------------------------------------------------------ helpers

function cores(indice: number): { light: string; dark: string } {
  const slot = corDoSlot(indice);
  return { light: slot.light, dark: slot.dark };
}

function valoresUnicos(linhas: Array<Record<string, unknown>>, campo: string): string[] {
  const vistos = new Set<string>();
  const saida: string[] = [];
  for (const linha of linhas) {
    const v = textoDe(linha[campo]);
    if (!vistos.has(v)) {
      vistos.add(v);
      saida.push(v);
    }
  }
  return saida;
}

function textoDe(valor: unknown): string {
  if (valor === null || valor === undefined) return "(sem valor)";
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  return String(valor);
}

function numeroOuNulo(valor: unknown): number | null {
  if (valor === null || valor === undefined) return null;
  const n = typeof valor === "number" ? valor : Number(valor);
  return Number.isFinite(n) ? n : null;
}

function rotularEixo(nome: string): string {
  const rotulos: Record<string, string> = {
    faturamento: "Faturamento",
    volume_vendas: "Volume de vendas",
    ticket_medio: "Ticket medio",
    itens_vendidos: "Itens vendidos",
    desconto_total: "Desconto total",
    clientes_unicos: "Clientes unicos",
    margem_bruta: "Margem bruta",
    margem_percentual: "Margem %",
    data_venda: "Periodo",
    canal: "Canal",
    regiao: "Regiao",
    status: "Status",
    categoria: "Categoria",
    subcategoria: "Subcategoria",
    produto: "Produto",
    segmento: "Segmento",
    estado: "Estado",
    cidade: "Cidade",
    cliente: "Cliente",
  };
  return rotulos[nome] ?? nome;
}

/** A tabela viaja sempre: e a alternativa acessivel ao canal de cor. */
function montarTabela(r: ResultadoArmazenado): PayloadGrafico["tabela"] {
  return {
    colunas: r.colunas.map(rotularEixo),
    linhas: r.linhas.map((linha) =>
      r.colunas.map((c) => {
        const v = linha[c];
        if (v === null || v === undefined) return null;
        return typeof v === "number" ? v : textoDe(v);
      }),
    ),
  };
}
