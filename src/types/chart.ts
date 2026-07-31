import type { FormatoMetrica } from "../catalog/schema-catalog.js";

/**
 * Formas suportadas. Nao existe `pizza` — parte-do-todo e resolvida com barra
 * empilhada, e um unico valor vira `indicador` em vez de um grafico de uma barra.
 */
export type TipoGrafico =
  | "indicador" // stat tile: um numero, opcionalmente com variacao
  | "linha" // tendencia no tempo, multiplas series
  | "area" // tendencia no tempo, serie unica
  | "barra" // comparacao de magnitude entre categorias
  | "barra_horizontal" // idem, com muitas categorias ou rotulos longos
  | "barra_agrupada" // varias metricas/series lado a lado por categoria
  | "barra_empilhada" // parte-do-todo
  | "tabela"; // classes demais para cor carregar sentido

export interface SerieGrafico {
  /** Rotulo legivel da serie (nome da metrica ou valor da dimensao). */
  nome: string;
  valores: Array<number | null>;
  /** Cor do slot fixo — o front-end nao deve reatribuir. */
  cor: { light: string; dark: string };
  formato: FormatoMetrica;
  /** Verdadeiro para a serie sintetica que agrega a cauda. */
  agregada?: boolean;
}

export interface PayloadGrafico {
  tipo: TipoGrafico;
  titulo: string;
  /** Rotulos do eixo categorico/temporal. Vazio para `indicador`. */
  labels: string[];
  datasets: SerieGrafico[];
  eixo: {
    x: string | null;
    y: string | null;
  };
  /** Legenda obrigatoria a partir de 2 series (identidade nunca so por cor). */
  legenda: boolean;
  /** A partir de 4 series o front-end deve rotular os pontos diretamente. */
  rotulosDiretos: boolean;
  paleta: "categorica" | "sequencial";
  /** Sempre presente: alternativa acessivel ao canal de cor. */
  tabela: {
    colunas: string[];
    linhas: Array<Array<string | number | null>>;
  };
  notas: string[];
}
