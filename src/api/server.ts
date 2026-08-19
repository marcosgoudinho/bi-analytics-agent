import express, { type NextFunction, type Request, type Response } from "express";
import { rotaAnalise } from "./routes/analise.js";
import { servirFrontend } from "./static.js";
import { pool } from "../db/pool.js";

export function criarServidor() {
  const app = express();

  app.use(express.json({ limit: "256kb" }));

  app.get("/saude", async (_req: Request, res: Response) => {
    try {
      await pool.query("SELECT 1");
      res.json({ status: "ok", banco: "conectado" });
    } catch {
      res.status(503).json({ status: "degradado", banco: "indisponivel" });
    }
  });

  app.use("/api", rotaAnalise);

  // Depois da API: o front-end compilado, quando existir (producao).
  servirFrontend(app);

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ erro: "Rota nao encontrada." });
  });

  app.use((erro: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error("[api] erro nao tratado:", erro.message);
    if (res.headersSent) return;
    res.status(500).json({ erro: "Erro interno." });
  });

  return app;
}
