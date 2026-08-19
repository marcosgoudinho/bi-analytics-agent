import { existsSync } from "node:fs";
import path from "node:path";
import express, { type Express, type Request, type Response } from "express";

/**
 * Serve o build do front-end Angular pelo mesmo processo da API.
 *
 * Por que aqui e nao num nginx: mesma origem para a pagina e para /api
 * significa zero CORS e zero URL de back-end compilada no bundle. Em
 * desenvolvimento nada disto roda — `ng serve` sobe na 4200 e faz proxy para
 * a 3000 (web/proxy.conf.json).
 *
 * Se o diretorio nao existir (caso comum em dev), a funcao nao faz nada.
 */
export function servirFrontend(app: Express): void {
  const diretorio = process.env.WEB_DIST ?? path.resolve(process.cwd(), "web/dist/web/browser");

  if (!existsSync(path.join(diretorio, "index.html"))) {
    console.log(`[api] front-end nao encontrado em ${diretorio} — servindo apenas a API.`);
    return;
  }

  // Os arquivos com hash no nome (main-XYZ.js) sao imutaveis; o index.html
  // nao pode ser cacheado, ou o navegador continuaria pedindo o bundle antigo.
  app.use(
    express.static(diretorio, {
      index: false,
      setHeaders: (res, arquivo) => {
        if (arquivo.endsWith(".html")) res.setHeader("Cache-Control", "no-cache");
        else res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      },
    }),
  );

  // Fallback de SPA: qualquer GET que nao seja da API nem de um arquivo
  // existente devolve o index.html, para o roteador do Angular assumir.
  // Precisa vir DEPOIS das rotas /api e ANTES do 404.
  app.use((req: Request, res: Response, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    if (req.path.startsWith("/api") || req.path === "/saude") return next();
    res.sendFile(path.join(diretorio, "index.html"));
  });

  console.log(`[api] front-end servido de ${diretorio}`);
}
