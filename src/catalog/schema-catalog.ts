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

export type TabelaId = "vendas" | "produtos" | "clientes" | "devolucoes" | "inventario";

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

/**
 * Clausulas JOIN literais — o agente escolhe dimensoes, nunca o JOIN em si.
 *
 * INVARIANTE: toda tabela aqui e no maximo 1:1 com uma linha de `vendas`
 * (produtos e clientes por chave estrangeira; devolucoes pelo UNIQUE em
 * venda_id; inventario pela PK em produto_id). Nenhum destes JOINs multiplica
 * linhas do fato, e e so por isso que `SUM(vendas.valor_total)` continua certo
 * quando qualquer combinacao deles entra na consulta. Uma tabela 1:N — historico
 * de precos, snapshots de estoque, itens de pedido — NAO pode ser adicionada
 * aqui sem antes ser agregada a um por venda.
 *
 * A ordem das chaves e a ordem em que os JOINs aparecem no SQL. Como todas as
 * clausulas referenciam apenas `vendas`, qualquer ordem serve.
 */
export const JOINS: Record<Exclude<TabelaId, "vendas">, string> = {
  produtos: "LEFT JOIN produtos ON produtos.id = vendas.produto_id",
  clientes: "LEFT JOIN clientes ON clientes.id = vendas.cliente_id",
  devolucoes: "LEFT JOIN devolucoes ON devolucoes.venda_id = vendas.id",
  inventario: "LEFT JOIN inventario ON inventario.produto_id = vendas.produto_id",
};

/**
 * Tabelas juntaveis, na ordem de emissao. Derivado de JOINS para que uma tabela
 * nova nao possa ser esquecida aqui — o Record acima ja e checado pelo
 * compilador contra TabelaId.
 */
export const TABELAS_JUNTAVEIS = Object.keys(JOINS) as Array<Exclude<TabelaId, "vendas">>;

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
  {
    nome: "produtos_distintos_vendidos",
    descricao: "Numero de produtos diferentes que tiveram ao menos uma venda no recorte.",
    expressao: "COUNT(DISTINCT vendas.produto_id)",
    formato: "inteiro",
    requer: [],
  },

  // --- devolucoes ---
  // O LEFT JOIN e 1:0..1 (UNIQUE em devolucoes.venda_id), entao SUM sobre
  // colunas de venda continua correto mesmo com estas metricas na consulta.
  {
    nome: "volume_devolucoes",
    descricao: "Quantidade de devolucoes registradas.",
    expressao: "COUNT(DISTINCT devolucoes.id)",
    formato: "inteiro",
    requer: ["devolucoes"],
  },
  {
    nome: "valor_devolvido",
    descricao: "Soma dos reembolsos por devolucao, em reais.",
    expressao: "COALESCE(SUM(devolucoes.valor_reembolso), 0)",
    formato: "moeda",
    requer: ["devolucoes"],
  },
  {
    nome: "itens_devolvidos",
    descricao: "Soma das unidades de produto devolvidas.",
    expressao: "COALESCE(SUM(devolucoes.quantidade_devolvida), 0)",
    formato: "inteiro",
    requer: ["devolucoes"],
  },
  {
    nome: "taxa_devolucao",
    descricao: "Percentual das vendas do recorte que tiveram devolucao (0 a 100).",
    // 100.0 (numerico) evita a divisao inteira entre os dois COUNT (bigint).
    expressao:
      "COALESCE(100.0 * COUNT(DISTINCT devolucoes.venda_id) / NULLIF(COUNT(DISTINCT vendas.id), 0), 0)",
    formato: "percentual",
    requer: ["devolucoes"],
  },
  {
    nome: "faturamento_liquido",
    descricao: "Faturamento menos os reembolsos de devolucao, em reais.",
    expressao: "COALESCE(SUM(vendas.valor_total), 0) - COALESCE(SUM(devolucoes.valor_reembolso), 0)",
    formato: "moeda",
    requer: ["devolucoes"],
  },

  // --- inventario ---
  // Estoque e um atributo do PRODUTO, nao da venda: um produto com 3 vendas no
  // recorte aparece em 3 linhas antes do GROUP BY. Por isso so existem aqui
  // metricas COUNT(DISTINCT produto_id), que sao imunes a essa repeticao.
  // SUM(inventario.quantidade_disponivel) contaria o mesmo estoque uma vez por
  // venda e por isso nao e oferecida — ver `observacoes` em descreverCatalogo().
  {
    nome: "produtos_em_ruptura",
    descricao:
      "Produtos vendidos no recorte cujo estoque atual esta abaixo do minimo de reposicao.",
    expressao:
      "COUNT(DISTINCT inventario.produto_id) FILTER (WHERE inventario.quantidade_disponivel < inventario.quantidade_minima)",
    formato: "inteiro",
    requer: ["inventario"],
  },
  {
    nome: "produtos_esgotados",
    descricao: "Produtos vendidos no recorte com estoque atual zerado.",
    expressao:
      "COUNT(DISTINCT inventario.produto_id) FILTER (WHERE inventario.quantidade_disponivel = 0)",
    formato: "inteiro",
    requer: ["inventario"],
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
  // --- devolucoes ---
  {
    nome: "motivo_devolucao",
    descricao:
      "Motivo da devolucao: 'defeito', 'tamanho_incorreto', 'nao_era_o_esperado', " +
      "'avaria_transporte', 'arrependimento'. Vendas sem devolucao caem em 'sem_devolucao'.",
    // COALESCE evita o grupo nulo que o LEFT JOIN produziria para vendas sem
    // devolucao — um rotulo vazio no grafico nao diz ao usuario o que ele e.
    expressao: "COALESCE(devolucoes.motivo, 'sem_devolucao')",
    requer: ["devolucoes"],
    tipo: "texto",
  },
  {
    nome: "data_devolucao",
    descricao:
      "Data em que a devolucao foi registrada. Use com `granularidade` para series temporais. " +
      "Vendas sem devolucao ficam nulas — filtre ou agrupe ciente disso.",
    expressao: "devolucoes.data_devolucao",
    requer: ["devolucoes"],
    tipo: "data",
  },
  // --- inventario ---
  {
    nome: "centro_distribuicao",
    descricao: "Centro de distribuicao que guarda o produto (ex.: 'CD Sudeste').",
    expressao: "COALESCE(inventario.centro_distribuicao, 'sem_registro')",
    requer: ["inventario"],
    tipo: "texto",
  },
  {
    nome: "situacao_estoque",
    descricao:
      "Posicao atual do estoque do produto: 'esgotado', 'ruptura' (abaixo do minimo), " +
      "'saudavel', ou 'sem_registro' quando o produto nao esta no inventario.",
    expressao:
      "CASE WHEN inventario.produto_id IS NULL THEN 'sem_registro' " +
      "WHEN inventario.quantidade_disponivel = 0 THEN 'esgotado' " +
      "WHEN inventario.quantidade_disponivel < inventario.quantidade_minima THEN 'ruptura' " +
      "ELSE 'saudavel' END",
    requer: ["inventario"],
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
    modelo:
      "Estrela analitica de vendas: fato `vendas` enriquecido por `produtos`, `clientes`, " +
      "`devolucoes` (no maximo uma por venda) e `inventario` (posicao atual de estoque por produto).",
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
      "Devolucoes: `taxa_devolucao` ja e o percentual das vendas do recorte que voltaram. Para receita apos reembolsos use `faturamento_liquido`, nao `faturamento`.",
      "Agrupar por `motivo_devolucao` inclui o grupo 'sem_devolucao', que sao as vendas que nao voltaram — normalmente a maioria. Se a pergunta e so sobre devolucoes, filtre `motivo_devolucao` diferente de 'sem_devolucao'.",
      "Estoque e um atributo do produto, nao da venda: as metricas de inventario contam produtos distintos (`produtos_em_ruptura`, `produtos_esgotados`), sempre restritos aos produtos com venda no recorte. Nao existe metrica de estoque somado, e somar estoque nao e possivel por aqui — se perguntarem 'quantas unidades ha em estoque', responda com a contagem de produtos por `situacao_estoque` e diga que o total de unidades nao esta disponivel.",
    ],
  };
}
