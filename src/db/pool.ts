import pg from "pg";
import { env } from "../config/env.js";

/**
 * Valores NUMERIC do Postgres chegam como string por padrao (para preservar
 * precisao arbitraria). Em um contexto de BI queremos numero em JSON, entao
 * convertemos explicitamente. OIDs: 1700 = numeric, 20 = int8.
 */
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number.parseFloat(v)));
pg.types.setTypeParser(20, (v) => (v === null ? null : Number.parseInt(v, 10)));

export const pool = new pg.Pool({
  connectionString: env.databaseUrl,
  ssl: env.pgSsl ? { rejectUnauthorized: false } : undefined,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  // Corta consultas travadas no lado do servidor, nao so no cliente.
  statement_timeout: env.queryTimeoutMs,
});

pool.on("error", (erro) => {
  console.error("[db] erro em cliente ocioso do pool:", erro.message);
});

export interface ResultadoConsulta<T> {
  linhas: T[];
  tempoMs: number;
}

export async function executarSomenteLeitura<T extends Record<string, unknown>>(
  sql: string,
  parametros: unknown[],
): Promise<ResultadoConsulta<T>> {
  const inicio = Date.now();
  const cliente = await pool.connect();
  try {
    // Segunda linha de defesa: mesmo que o construtor de consultas falhasse,
    // a transacao read-only impede qualquer escrita.
    await cliente.query("BEGIN TRANSACTION READ ONLY");
    const resultado = await cliente.query(sql, parametros);
    await cliente.query("COMMIT");
    return { linhas: resultado.rows as T[], tempoMs: Date.now() - inicio };
  } catch (erro) {
    await cliente.query("ROLLBACK").catch(() => {});
    throw erro;
  } finally {
    cliente.release();
  }
}

export async function encerrarPool(): Promise<void> {
  await pool.end();
}
