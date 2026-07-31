/**
 * Paleta categorica validada (light + dark).
 *
 * Regras que o front-end herda junto com o payload:
 *  - As cores sao atribuidas em ORDEM FIXA de slot e nunca cicladas. Uma 9a serie
 *    nao ganha uma cor nova: ela e dobrada em "Outros" (ver `MAX_SERIES`).
 *  - A cor segue a entidade, nao a posicao no ranking. Se um filtro reduz o
 *    numero de series, as sobreviventes mantem suas cores.
 *  - O modo escuro nao e uma inversao automatica: sao os mesmos oito matizes
 *    reescalonados para a superficie escura.
 */

export interface SlotCor {
  matiz: string;
  light: string;
  dark: string;
}

export const PALETA_CATEGORICA: SlotCor[] = [
  { matiz: "azul", light: "#2a78d6", dark: "#3987e5" },
  { matiz: "laranja", light: "#eb6834", dark: "#d95926" },
  { matiz: "agua", light: "#1baf7a", dark: "#199e70" },
  { matiz: "amarelo", light: "#eda100", dark: "#c98500" },
  { matiz: "magenta", light: "#e87ba4", dark: "#d55181" },
  { matiz: "verde", light: "#008300", dark: "#008300" },
  { matiz: "violeta", light: "#4a3aa7", dark: "#9085e9" },
  { matiz: "vermelho", light: "#e34948", dark: "#e66767" },
];

/** Teto de slots. Alem disso, dobre a cauda em "Outros" ou facete. */
export const MAX_SERIES = PALETA_CATEGORICA.length;

/**
 * Rampa sequencial (azul, claro -> escuro) para magnitude — o padrao seguro
 * quando as series nao sao o assunto, so o tamanho dos valores.
 */
export const RAMPA_SEQUENCIAL = [
  "#cde2fb",
  "#9ec5f4",
  "#6da7ec",
  "#3987e5",
  "#2a78d6",
  "#256abf",
  "#1c5cab",
  "#184f95",
];

export const SUPERFICIES = {
  light: "#fcfcfb",
  dark: "#1a1a19",
} as const;

/** Tinta e cromo do grafico — texto nunca usa a cor da serie. */
export const CROMO = {
  light: {
    superficie: "#fcfcfb",
    tintaPrimaria: "#0b0b0b",
    tintaSecundaria: "#52514e",
    tintaSuave: "#898781",
    grade: "#e1e0d9",
    eixo: "#c3c2b7",
  },
  dark: {
    superficie: "#1a1a19",
    tintaPrimaria: "#ffffff",
    tintaSecundaria: "#c3c2b7",
    tintaSuave: "#898781",
    grade: "#2c2c2a",
    eixo: "#383835",
  },
} as const;

export function corDoSlot(indice: number): SlotCor {
  const slot = PALETA_CATEGORICA[indice % PALETA_CATEGORICA.length];
  // `indice` sempre chega dentro do teto; o modulo e apenas rede de seguranca.
  return slot ?? PALETA_CATEGORICA[0]!;
}
