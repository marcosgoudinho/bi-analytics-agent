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
  console.log(
    "[setup] atencao: isto recria as tabelas vendas, produtos, clientes, devolucoes e inventario.",
  );

  await pool.query(sql);

  const { rows } = await pool.query<{ tabela: string; total: string }>(
    `SELECT 'vendas' AS tabela, COUNT(*)::text AS total FROM vendas
     UNION ALL SELECT 'devolucoes', COUNT(*)::text FROM devolucoes
     UNION ALL SELECT 'inventario', COUNT(*)::text FROM inventario`,
  );
  const resumo = rows.map((r) => `${r.total} em ${r.tabela}`).join(", ");
  console.log(`[setup] pronto. ${resumo}.`);
}

principal()
  .catch((erro) => {
    console.error("[setup] falhou:", erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  })
  .finally(() => encerrarPool());
