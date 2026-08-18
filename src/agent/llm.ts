import { ChatAnthropic } from "@langchain/anthropic";
import { env } from "../config/env.js";
import { ferramentas } from "./tools/index.js";

const MAX_TOKENS = 16_000;

/**
 * Modelos da familia 4.6+ (Fable 5, Opus 5/4.8/4.7/4.6, Sonnet 5/4.6) aceitam
 * `thinking: adaptive` + `outputConfig.effort`. Modelos anteriores — Haiku 4.5,
 * Sonnet 4.5 — rejeitam ambos com 400 e usam o formato antigo `budget_tokens`.
 */
function suportaRaciocinioAdaptativo(modelo: string): boolean {
  return /^claude-(fable-5|mythos-5|opus-(5|4-[678])|sonnet-(5|4-6))/.test(modelo);
}

/** Traduz AGENT_EFFORT para um orcamento fixo de tokens nos modelos antigos. */
const ORCAMENTO_POR_ESFORCO = {
  low: 2_048,
  medium: 4_096,
  high: 8_192,
  xhigh: 12_000,
  max: 12_000,
} as const;

/**
 * Modelo do agente.
 *
 * `temperature`/`top_p` nao sao aceitos nos modelos 4.6+: o comportamento e
 * guiado pelo prompt, nao por sampling.
 */
export function criarModelo() {
  const modelo = env.anthropicModel;

  if (suportaRaciocinioAdaptativo(modelo)) {
    // `thinking: adaptive` deixa o proprio Claude decidir quando e quanto
    // raciocinar; a profundidade e controlada por `outputConfig.effort`.
    return new ChatAnthropic({
      model: modelo,
      apiKey: env.anthropicApiKey,
      maxTokens: MAX_TOKENS,
      thinking: { type: "adaptive" },
      outputConfig: { effort: env.agentEffort },
    });
  }

  // budget_tokens precisa ser menor que maxTokens e no minimo 1024.
  return new ChatAnthropic({
    model: modelo,
    apiKey: env.anthropicApiKey,
    maxTokens: MAX_TOKENS,
    thinking: { type: "enabled", budget_tokens: ORCAMENTO_POR_ESFORCO[env.agentEffort] },
  });
}

/** Modelo ja vinculado ao conjunto de ferramentas do agente. */
export function criarModeloComFerramentas() {
  return criarModelo().bindTools([...ferramentas]);
}
