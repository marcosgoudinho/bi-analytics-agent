import { randomUUID } from "node:crypto";
import type { FormatoMetrica } from "../catalog/schema-catalog.js";

/**
 * Guarda temporaria dos resultados de consulta.
 *
 * Motivo: `gerar_estrutura_grafico` precisa das linhas, mas faze-las voltar pelo
 * LLM custaria tokens e abriria espaco para o modelo transcrever numeros errados.
 * O agente carrega apenas um `resultado_id`; as linhas ficam no servidor.
 */

export interface ResultadoArmazenado {
  colunas: string[];
  dimensoes: string[];
  metricas: Array<{ nome: string; formato: FormatoMetrica }>;
  linhas: Array<Record<string, unknown>>;
  criadoEm: number;
}

const TTL_MS = 10 * 60 * 1000;
const CAPACIDADE = 200;

const armazem = new Map<string, ResultadoArmazenado>();

function limpar(): void {
  const agora = Date.now();
  for (const [id, valor] of armazem) {
    if (agora - valor.criadoEm > TTL_MS) armazem.delete(id);
  }
  // Map preserva ordem de insercao: descarta os mais antigos primeiro.
  while (armazem.size > CAPACIDADE) {
    const maisAntigo = armazem.keys().next().value;
    if (maisAntigo === undefined) break;
    armazem.delete(maisAntigo);
  }
}

export function guardarResultado(dados: Omit<ResultadoArmazenado, "criadoEm">): string {
  limpar();
  const id = `res_${randomUUID().slice(0, 8)}`;
  armazem.set(id, { ...dados, criadoEm: Date.now() });
  return id;
}

export function obterResultado(id: string): ResultadoArmazenado | undefined {
  const valor = armazem.get(id);
  if (!valor) return undefined;
  if (Date.now() - valor.criadoEm > TTL_MS) {
    armazem.delete(id);
    return undefined;
  }
  return valor;
}
