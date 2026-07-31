import { ChatAnthropic } from "@langchain/anthropic";
import { env } from "../config/env.js";
import { ferramentas } from "./tools/index.js";

/**
 * Modelo do agente.
 *
 * `thinking: adaptive` deixa o proprio Claude decidir quando e quanto raciocinar —
 * e o modo recomendado nos modelos atuais; `budget_tokens` foi removido e retorna
 * 400. A profundidade e controlada por `outputConfig.effort`.
 *
 * `temperature`/`top_p` nao sao aceitos nestes modelos: o comportamento e guiado
 * pelo prompt, nao por sampling.
 */
export function criarModelo() {
  return new ChatAnthropic({
    model: env.anthropicModel,
    apiKey: env.anthropicApiKey,
    maxTokens: 16_000,
    thinking: { type: "adaptive" },
    outputConfig: { effort: env.agentEffort },
  });
}

/** Modelo ja vinculado ao conjunto de ferramentas do agente. */
export function criarModeloComFerramentas() {
  return criarModelo().bindTools([...ferramentas]);
}
