/**
 * Catalogo analitico — a fronteira de seguranca do agente.
 *
 * O agente NUNCA escreve SQL. Ele escolhe *nomes* deste catalogo (metricas,
 * dimensoes, colunas de filtro) e o construtor de consultas traduz esses nomes
 * para as expressoes SQL literais definidas aqui. Qualquer nome fora do catalogo
 * e rejeitado antes de tocar o banco.
 *
 * Consequencia: `expressao` e `sql` sao constantes de codigo, jamais derivadas de
 * entrada do usuario ou do LLM. Valores de filtro seguem por parametros ($1, $2...).
 */

export type FormatoMetrica = "moeda" | "inteiro" | "decimal" | "percentual";

export interface MetricaDef {
  /** Identificador usado pelo agente. */
  nome: string;
  descricao: string;
  /** Expressao SQL agregada — constante de codigo, nunca interpolada. */
  expressao: string;
  formato: FormatoMetrica;
  /** Tabelas que precisam estar no JOIN para a expressao ser valida. */
  requer: TabelaId[];
}

export interface DimensaoDef {
  nome: string;
  descricao: string;
  /** Expressao SQL da coluna — constante de codigo. */
  expressao: string;
  requer: TabelaId[];
  /** Tipo logico, usado para validar operadores de filtro. */
  tipo: "texto" | "numero" | "data";
}

export type TabelaId = "vendas" | "produtos" | "clientes";

export type Granularidade = "dia" | "semana" | "mes" | "trimestre" | "ano";

export type Operador =
  | "igual"
  | "diferente"
  | "maior"
  | "maior_igual"
  | "menor"
  | "menor_igual"
  | "contem"
  | "em"
  | "entre";

/** Operadores validos por tipo logico de coluna. */
export const OPERADORES_POR_TIPO: Record<DimensaoDef["tipo"], Operador[]> = {
  texto: ["igual", "diferente", "contem", "em"],
  numero: ["igual", "diferente", "maior", "maior_igual", "menor", "menor_igual", "entre", "em"],
  data: ["igual", "diferente", "maior", "maior_igual", "menor", "menor_igual", "entre"],
};

/** Tabela base da estrela analitica. Todo JOIN parte daqui. */
export const TABELA_BASE = "vendas";

/** Clausulas JOIN literais — o agente escolhe dimensoes, nunca o JOIN em si. */
export const JOINS: Record<Exclude<TabelaId, "vendas">, string> = {
  produtos: "LEFT JOIN produtos ON produtos.id = vendas.produto_id",
  clientes: "LEFT JOIN clientes ON clientes.id = vendas.cliente_id",
};

export const METRICAS: MetricaDef[] = [
  {
    nome: "faturamento",
    descricao: "Receita bruta total (soma do valor final das vendas), em reais.",
    expressao: "COALESCE(SUM(vendas.valor_total), 0)",
    formato: "moeda",
    requer: [],
  },
  {
    nome: "volume_vendas",
    descricao: "Quantidade de pedidos distintos realizados.",
    expressao: "COUNT(DISTINCT vendas.id)",
    formato: "inteiro",
    requer: [],
  },
  {
    nome: "ticket_medio",
    descricao: "Faturamento dividido pelo numero de pedidos, em reais.",
    expressao: "COALESCE(SUM(vendas.valor_total) / NULLIF(COUNT(DISTINCT vendas.id), 0), 0)",
    formato: "moeda",
    requer: [],
  },
  {
    nome: "itens_vendidos",
    descricao: "Soma das unidades de produto vendidas.",
    expressao: "COALESCE(SUM(vendas.quantidade), 0)",
    formato: "inteiro",
    requer: [],
  },
  {
    nome: "desconto_total",
    descricao: "Soma dos descontos concedidos, em reais.",
    expressao: "COALESCE(SUM(vendas.desconto), 0)",
    formato: "moeda",
    requer: [],
  },
  {
    nome: "clientes_unicos",
    descricao: "Numero de clientes distintos que compraram no periodo.",
    expressao: "COUNT(DISTINCT vendas.cliente_id)",
    formato: "inteiro",
    requer: [],
  },
  {
    nome: "margem_bruta",
    descricao: "Faturamento menos o custo dos produtos vendidos, em reais.",
    expressao: "COALESCE(SUM(vendas.valor_total - (produtos.custo * vendas.quantidade)), 0)",
    formato: "moeda",
    requer: ["produtos"],
  },
  {
    nome: "margem_percentual",
    descricao: "Margem bruta como percentual do faturamento (0 a 100).",
    expressao:
      "COALESCE(100 * SUM(vendas.valor_total - (produtos.custo * vendas.quantidade)) / NULLIF(SUM(vendas.valor_total), 0), 0)",
    formato: "percentual",
    requer: ["produtos"],
  },
];

export const DIMENSOES: DimensaoDef[] = [
  // --- vendas ---
  {
    nome: "data_venda",
    descricao: "Data em que a venda ocorreu. Use com `granularidade` para series temporais.",
    expressao: "vendas.data_venda",
    requer: [],
    tipo: "data",
  },
  {
    nome: "canal",
    descricao: "Canal de venda: 'ecommerce', 'loja_fisica', 'marketplace', 'televendas'.",
    expressao: "vendas.canal",
    requer: [],
    tipo: "texto",
  },
  {
    nome: "regiao",
    descricao: "Macro-regiao do Brasil: 'Norte', 'Nordeste', 'Centro-Oeste', 'Sudeste', 'Sul'.",
    expressao: "vendas.regiao",
    requer: [],
    tipo: "texto",
  },
  {
    nome: "status",
    descricao: "Situacao do pedido: 'concluida', 'pendente', 'cancelada'.",
    expressao: "vendas.status",
    requer: [],
    tipo: "texto",
  },
  // --- produtos ---
  {
    nome: "categoria",
    descricao: "Categoria do produto (ex.: 'Eletronicos', 'Vestuario').",
    expressao: "produtos.categoria",
    requer: ["produtos"],
    tipo: "texto",
  },
  {
    nome: "subcategoria",
    descricao: "Subcategoria do produto (ex.: 'Notebooks', 'Camisetas').",
    expressao: "produtos.subcategoria",
    requer: ["produtos"],
    tipo: "texto",
  },
  {
    nome: "produto",
    descricao: "Nome do produto.",
    expressao: "produtos.nome",
    requer: ["produtos"],
    tipo: "texto",
  },
  // --- clientes ---
  {
    nome: "segmento",
    descricao: "Segmento do cliente: 'B2B', 'B2C', 'Governo'.",
    expressao: "clientes.segmento",
    requer: ["clientes"],
    tipo: "texto",
  },
  {
    nome: "estado",
    descricao: "Unidade federativa do cliente (sigla, ex.: 'SP').",
    expressao: "clientes.estado",
    requer: ["clientes"],
    tipo: "texto",
  },
  {
    nome: "cidade",
    descricao: "Cidade do cliente.",
    expressao: "clientes.cidade",
    requer: ["clientes"],
    tipo: "texto",
  },
  {
    nome: "cliente",
    descricao: "Nome do cliente.",
    expressao: "clientes.nome",
    requer: ["clientes"],
    tipo: "texto",
  },
];

/** date_trunc por granularidade — chaves fixas, valor literal. */
export const GRANULARIDADE_SQL: Record<Granularidade, string> = {
  dia: "day",
  semana: "week",
  mes: "month",
  trimestre: "quarter",
  ano: "year",
};

export function buscarMetrica(nome: string): MetricaDef | undefined {
  return METRICAS.find((m) => m.nome === nome);
}

export function buscarDimensao(nome: string): DimensaoDef | undefined {
  return DIMENSOES.find((d) => d.nome === nome);
}

export const NOMES_METRICAS = METRICAS.map((m) => m.nome);
export const NOMES_DIMENSOES = DIMENSOES.map((d) => d.nome);

/**
 * Descricao legivel do modelo, entregue ao agente pela tool `obter_schema_banco`.
 * Nao expoe DDL nem nomes fisicos de coluna — apenas o vocabulario que o agente
 * pode usar.
 */
export function descreverCatalogo() {
  return {
    modelo: "Estrela analitica de vendas: fato `vendas` enriquecido por `produtos` e `clientes`.",
    metricas: METRICAS.map((m) => ({
      nome: m.nome,
      descricao: m.descricao,
      formato: m.formato,
    })),
    dimensoes: DIMENSOES.map((d) => ({
      nome: d.nome,
      descricao: d.descricao,
      tipo: d.tipo,
      operadores_de_filtro: OPERADORES_POR_TIPO[d.tipo],
    })),
    granularidades_temporais: Object.keys(GRANULARIDADE_SQL),
    observacoes: [
      "Series temporais: use a dimensao `data_venda` junto com o campo `granularidade`.",
      "Para analisar receita liquida de custo use `margem_bruta` ou `margem_percentual`.",
      "Vendas canceladas continuam na base — filtre por status = 'concluida' quando a pergunta for sobre receita realizada.",
    ],
  };
}
