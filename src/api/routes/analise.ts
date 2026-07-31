import { Router, type Request, type Response } from "express";
import { AIMessage, HumanMessage, type BaseMessage } from "@langchain/core/messages";
import { grafoAgente } from "../../agent/graph.js";
import { descreverCatalogo } from "../../catalog/schema-catalog.js";

export const rotaAnalise = Router();

interface CorpoAnalise {
  pergunta?: unknown;
  historico?: unknown;
}

interface TurnoHistorico {
  papel: "usuario" | "assistente";
  texto: string;
}

function validarHistorico(bruto: unknown): TurnoHistorico[] {
  if (bruto === undefined || bruto === null) return [];
  if (!Array.isArray(bruto)) throw new Error("`historico` deve ser um array.");
  if (bruto.length > 20) throw new Error("`historico` aceita no maximo 20 turnos.");

  return bruto.map((item, i) => {
    if (typeof item !== "object" || item === null) {
      throw new Error(`historico[${i}] deve ser um objeto.`);
    }
    const { papel, texto } = item as Record<string, unknown>;
    if (papel !== "usuario" && papel !== "assistente") {
      throw new Error(`historico[${i}].papel deve ser "usuario" ou "assistente".`);
    }
    if (typeof texto !== "string" || texto.trim() === "") {
      throw new Error(`historico[${i}].texto deve ser um texto nao vazio.`);
    }
    return { papel, texto };
  });
}

/** Vocabulario analitico — util para o front-end montar sugestoes de pergunta. */
rotaAnalise.get("/catalogo", (_req: Request, res: Response) => {
  res.json(descreverCatalogo());
});

rotaAnalise.post("/analise", async (req: Request, res: Response) => {
  const { pergunta, historico } = (req.body ?? {}) as CorpoAnalise;

  if (typeof pergunta !== "string" || pergunta.trim() === "") {
    res.status(400).json({ erro: "Campo `pergunta` e obrigatorio e deve ser um texto nao vazio." });
    return;
  }
  if (pergunta.length > 2000) {
    res.status(400).json({ erro: "`pergunta` excede 2000 caracteres." });
    return;
  }

  let turnos: TurnoHistorico[];
  try {
    turnos = validarHistorico(historico);
  } catch (erro) {
    res.status(400).json({ erro: erro instanceof Error ? erro.message : String(erro) });
    return;
  }

  const mensagens: BaseMessage[] = [
    ...turnos.map((t) =>
      t.papel === "usuario" ? new HumanMessage(t.texto) : new AIMessage(t.texto),
    ),
    new HumanMessage(pergunta),
  ];

  try {
    const estadoFinal = await grafoAgente.invoke({ messages: mensagens });

    const ultima = estadoFinal.messages.at(-1);
    const resposta =
      ultima instanceof AIMessage ? extrairTexto(ultima) : "Nao foi possivel gerar uma resposta.";

    res.json({
      resposta,
      graficos: estadoFinal.graficos,
      iteracoes: estadoFinal.iteracoes,
    });
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : String(erro);
    console.error("[api] falha ao processar analise:", mensagem);
    res.status(500).json({ erro: "Falha ao processar a analise. Tente novamente." });
  }
});

/** O conteudo pode vir como string ou como blocos; blocos de thinking sao descartados. */
function extrairTexto(mensagem: AIMessage): string {
  const { content } = mensagem;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";

  return content
    .filter(
      (bloco): bloco is { type: "text"; text: string } =>
        typeof bloco === "object" &&
        bloco !== null &&
        (bloco as { type?: unknown }).type === "text" &&
        typeof (bloco as { text?: unknown }).text === "string",
    )
    .map((bloco) => bloco.text)
    .join("\n")
    .trim();
}
