#!/usr/bin/env node
/**
 * Um comando para o ambiente inteiro: `npm run dev:all`.
 *
 *   1. sobe o Postgres do docker-compose (so o servico `db`);
 *   2. espera o healthcheck passar — sem isso a API morreria no boot, que e
 *      exatamente o erro "[db] nao foi possivel conectar";
 *   3. liga API (3000) e front-end (4200) em paralelo, com prefixo no log.
 *
 * Ctrl+C encerra API e front. O banco fica de pe de proposito: derrubar um
 * Postgres a cada Ctrl+C custa segundos em todo restart. Para parar tudo:
 * `docker compose down` (ou `down -v` para apagar tambem os dados).
 *
 * Node puro, sem dependencias — o script tem que rodar antes de qualquer
 * `npm install` do front dar errado.
 */

import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WINDOWS = process.platform === "win32";
const TENTATIVAS_HEALTHCHECK = 60; // 60 x 2s = 2 min

const CORES = {
  db: "\x1b[36m", // ciano
  api: "\x1b[32m", // verde
  web: "\x1b[35m", // magenta
  aviso: "\x1b[33m",
  erro: "\x1b[31m",
  reset: "\x1b[0m",
};

function log(canal, texto) {
  const cor = CORES[canal] ?? "";
  for (const linha of String(texto).split(/\r?\n/)) {
    if (linha.trim() !== "") console.log(`${cor}[${canal}]${CORES.reset} ${linha}`);
  }
}

/** Roda um comando ate o fim e devolve stdout; `null` se o binario nem existe. */
function rodar(comando, args) {
  const r = spawnSync(comando, args, { cwd: RAIZ, encoding: "utf8", shell: WINDOWS });
  if (r.error) return null;
  return { codigo: r.status, saida: (r.stdout ?? "").trim(), erro: (r.stderr ?? "").trim() };
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// --------------------------------------------------------------------- banco

/**
 * Sobe o servico `db` e espera ficar saudavel.
 * Devolve false quando o Docker nao esta disponivel — nesse caso seguimos
 * assim mesmo, porque a DATABASE_URL pode apontar para um Postgres proprio.
 */
async function subirBanco() {
  if (!rodar("docker", ["--version"])) {
    log("aviso", "Docker nao encontrado. Assumindo que a DATABASE_URL do .env ja aponta");
    log("aviso", "para um Postgres no ar. Se nao apontar, a API vai falhar no boot.");
    return false;
  }

  log("db", "subindo o Postgres (docker compose up -d db)...");
  const subida = rodar("docker", ["compose", "up", "-d", "db"]);
  if (!subida || subida.codigo !== 0) {
    log("erro", subida?.erro || "falha ao subir o servico db.");
    process.exit(1);
  }

  const id = rodar("docker", ["compose", "ps", "-q", "db"])?.saida;
  if (!id) {
    log("aviso", "container do db nao localizado; seguindo sem esperar o healthcheck.");
    return true;
  }

  for (let i = 0; i < TENTATIVAS_HEALTHCHECK; i++) {
    const estado = rodar("docker", ["inspect", "-f", "{{.State.Health.Status}}", id])?.saida;
    if (estado === "healthy") {
      log("db", "pronto (localhost:5432).");
      return true;
    }
    if (estado === "unhealthy") {
      log("erro", "o Postgres subiu mas esta unhealthy. Veja: docker compose logs db");
      process.exit(1);
    }
    if (i === 0) log("db", "aguardando o healthcheck...");
    await dormir(2000);
  }

  log("erro", "o Postgres nao ficou pronto a tempo. Veja: docker compose logs db");
  process.exit(1);
}

// ------------------------------------------------------------------ processos

const filhos = [];

function iniciar(canal, comando, args, cwd) {
  const p = spawn(comando, args, { cwd, shell: WINDOWS, stdio: ["ignore", "pipe", "pipe"] });
  filhos.push(p);

  p.stdout.on("data", (d) => log(canal, d));
  // Muita ferramenta (o Angular CLI inclusive) escreve progresso em stderr;
  // por isso stderr aqui nao e tratado como erro.
  p.stderr.on("data", (d) => log(canal, d));
  p.on("exit", (codigo) => {
    log(canal, `encerrado (codigo ${codigo ?? 0}).`);
    encerrar(codigo ?? 0);
  });

  return p;
}

let encerrando = false;

/**
 * Encerra os dois processos. No Windows, `kill()` mata so o cmd.exe
 * intermediario e deixa o node filho orfao segurando a porta — por isso
 * taskkill /T, que derruba a arvore inteira.
 */
function encerrar(codigo) {
  if (encerrando) return;
  encerrando = true;

  for (const p of filhos) {
    if (p.exitCode !== null || p.pid === undefined) continue;
    if (WINDOWS) spawnSync("taskkill", ["/pid", String(p.pid), "/T", "/F"], { stdio: "ignore" });
    else p.kill("SIGTERM");
  }

  console.log(
    `\n${CORES.aviso}[dev]${CORES.reset} API e front encerrados. ` +
      "O Postgres continua no ar — para parar: docker compose down\n",
  );
  process.exit(codigo);
}

process.on("SIGINT", () => encerrar(0));
process.on("SIGTERM", () => encerrar(0));

// ----------------------------------------------------------------------- main

async function main() {
  if (!existsSync(path.join(RAIZ, ".env"))) {
    log("aviso", "nao existe .env na raiz. Copie o .env.example e preencha ANTHROPIC_API_KEY.");
  }
  if (!existsSync(path.join(RAIZ, "web", "node_modules"))) {
    log("web", "dependencias do front ausentes; rodando npm install em web/...");
    const r = rodar("npm", ["--prefix", "web", "install"]);
    if (!r || r.codigo !== 0) {
      log("erro", "falha no npm install do front. Rode `npm run web:install` e veja o erro.");
      process.exit(1);
    }
  }

  await subirBanco();

  log("api", "iniciando em http://localhost:3000 ...");
  iniciar("api", "npx", ["tsx", "watch", "src/index.ts"], RAIZ);

  log("web", "iniciando em http://localhost:4200 ...");
  iniciar("web", "npx", ["ng", "serve"], path.join(RAIZ, "web"));

  console.log(
    `\n${CORES.web}  Abra http://localhost:4200${CORES.reset}  (Ctrl+C encerra API e front)\n`,
  );
}

main();
