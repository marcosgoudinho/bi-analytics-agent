import "dotenv/config";

function obrigatorio(chave: string): string {
  const valor = process.env[chave];
  if (!valor || valor.trim() === "") {
    throw new Error(
      `Variavel de ambiente ausente: ${chave}. Copie .env.example para .env e preencha.`,
    );
  }
  return valor;
}

function inteiro(chave: string, padrao: number): number {
  const bruto = process.env[chave];
  if (!bruto) return padrao;
  const n = Number.parseInt(bruto, 10);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`Variavel de ambiente ${chave} deve ser um inteiro positivo (recebido: ${bruto}).`);
  }
  return n;
}

const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Effort = (typeof EFFORTS)[number];

function effort(): Effort {
  const bruto = (process.env.AGENT_EFFORT ?? "high") as Effort;
  if (!EFFORTS.includes(bruto)) {
    throw new Error(`AGENT_EFFORT invalido: ${bruto}. Use um de: ${EFFORTS.join(", ")}.`);
  }
  return bruto;
}

export const env = {
  anthropicApiKey: obrigatorio("ANTHROPIC_API_KEY"),
  anthropicModel: process.env.ANTHROPIC_MODEL ?? "claude-opus-5",
  agentEffort: effort(),

  databaseUrl: obrigatorio("DATABASE_URL"),
  pgSsl: process.env.PGSSL === "true",

  port: inteiro("PORT", 3000),

  maxToolIterations: inteiro("MAX_TOOL_ITERATIONS", 8),
  queryRowLimit: inteiro("QUERY_ROW_LIMIT", 1000),
  queryTimeoutMs: inteiro("QUERY_TIMEOUT_MS", 15_000),
} as const;
