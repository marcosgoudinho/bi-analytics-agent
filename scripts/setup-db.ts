/**
 * Aplica sql/schema.sql no banco apontado por DATABASE_URL.
 * Uso: npm run db:setup
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { encerrarPool, pool } from "../src/db/pool.js";

const aqui = dirname(fileURLToPath(import.meta.url));

async function principal() {
  const caminho = join(aqui, "..", "sql", "schema.sql");
  const sql = await readFile(caminho, "utf8");

  console.log(`[setup] aplicando ${caminho}...`);
  console.log("[setup] atencao: isto recria as tabelas vendas, produtos e clientes.");

  await pool.query(sql);

  const { rows } = await pool.query<{ total: string }>("SELECT COUNT(*) AS total FROM vendas");
  console.log(`[setup] pronto. ${rows[0]?.total ?? 0} linhas em vendas.`);
}

principal()
  .catch((erro) => {
    console.error("[setup] falhou:", erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  })
  .finally(() => encerrarPool());
