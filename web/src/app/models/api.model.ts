/**
 * Espelho dos tipos do back-end (src/types/chart.ts e schema-catalog.ts).
 *
 * Mantido a mao de proposito: o front consome a API por HTTP, entao o contrato
 * e o JSON — nao o codigo TypeScript do servidor. Se um campo mudar la, o
 * compilador aqui nao avisa; a fonte da verdade e o README (secao API).
 */

export type FormatoMetrica = 'moeda' | 'inteiro' | 'decimal' | 'percentual';

export type TipoGrafico =
  | 'indicador'
  | 'linha'
  | 'area'
  | 'barra'
  | 'barra_horizontal'
  | 'barra_agrupada'
  | 'barra_empilhada'
  | 'tabela';

export interface SerieGrafico {
  nome: string;
  valores: Array<number | null>;
  /** Cor ja resolvida pelo back-end — nunca reatribuir por posicao no ranking. */
  cor: { light: string; dark: string };
  formato: FormatoMetrica;
  agregada?: boolean;
}

export interface PayloadGrafico {
  tipo: TipoGrafico;
  titulo: string;
  labels: string[];
  datasets: SerieGrafico[];
  eixo: { x: string | null; y: string | null };
  legenda: boolean;
  rotulosDiretos: boolean;
  paleta: 'categorica' | 'sequencial';
  tabela: {
    colunas: string[];
    linhas: Array<Array<string | number | null>>;
  };
  notas: string[];
}

/** Corpo de POST /api/analise. */
export interface RequisicaoAnalise {
  pergunta: string;
  historico?: TurnoHistorico[];
}

export interface TurnoHistorico {
  papel: 'usuario' | 'assistente';
  texto: string;
}

/** Resposta de POST /api/analise. */
export interface RespostaAnalise {
  resposta: string;
  graficos: PayloadGrafico[];
  iteracoes: number;
}

/** Resposta de GET /api/catalogo. */
export interface Catalogo {
  modelo: string;
  metricas: Array<{ nome: string; descricao: string; formato: FormatoMetrica }>;
  dimensoes: Array<{
    nome: string;
    descricao: string;
    tipo: 'texto' | 'numero' | 'data';
    operadores_de_filtro: string[];
  }>;
  granularidades_temporais: string[];
  observacoes: string[];
}

/** Resposta de GET /saude. */
export interface Saude {
  status: 'ok' | 'degradado';
  banco: 'conectado' | 'indisponivel';
}

/** Uma bolha na conversa. Erros viram bolhas do assistente com `erro: true`. */
export interface Mensagem {
  papel: 'usuario' | 'assistente';
  texto: string;
  graficos?: PayloadGrafico[];
  erro?: boolean;
  iteracoes?: number;
}
