import { env } from "./config/env.js";
import { criarServidor } from "./api/server.js";
import { encerrarPool, pool } from "./db/pool.js";

async function principal() {
  // Falha cedo e com mensagem clara se o banco nao estiver acessivel.
  try {
    await pool.query("SELECT 1");
    console.log("[db] conexao estabelecida.");
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : String(erro);
    console.error(`[db] nao foi possivel conectar: ${mensagem}`);
    console.error("      Verifique DATABASE_URL e se o Postgres esta no ar.");
    process.exit(1);
  }

  const app = criarServidor();
  const servidor = app.listen(env.port, () => {
    console.log(`[api] ouvindo em http://localhost:${env.port}`);
    console.log(`[agente] modelo=${env.anthropicModel} effort=${env.agentEffort}`);
  });

  const desligar = (sinal: string) => {
    console.log(`\n[app] ${sinal} recebido, encerrando...`);
    servidor.close(async () => {
      await encerrarPool();
      process.exit(0);
    });
    // Nao espera indefinidamente por conexoes penduradas.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGINT", () => desligar("SIGINT"));
  process.on("SIGTERM", () => desligar("SIGTERM"));
}

principal().catch((erro) => {
  console.error("[app] falha fatal na inicializacao:", erro);
  process.exit(1);
});
