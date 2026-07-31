import { AIMessage, SystemMessage, ToolMessage, type BaseMessage } from "@langchain/core/messages";
import { END, START, StateGraph, MessagesAnnotation, Annotation } from "@langchain/langgraph";
import { env } from "../config/env.js";
import { criarModeloComFerramentas } from "./llm.js";
import { PROMPT_SISTEMA } from "./prompts.js";
import { ferramentasPorNome } from "./tools/index.js";
import type { PayloadGrafico } from "../types/chart.js";

/**
 * Estado do grafo: o historico de mensagens (reducer de append embutido em
 * MessagesAnnotation), um contador de voltas e os graficos acumulados.
 */
export const EstadoAgente = Annotation.Root({
  ...MessagesAnnotation.spec,
  iteracoes: Annotation<number>({
    reducer: (_atual, novo) => novo,
    default: () => 0,
  }),
  graficos: Annotation<PayloadGrafico[]>({
    reducer: (atual, novos) => [...atual, ...novos],
    default: () => [],
  }),
});

export type EstadoAgenteType = typeof EstadoAgente.State;

const modelo = criarModeloComFerramentas();

/** No do agente: decide entre chamar ferramenta ou responder. */
async function noAgente(estado: EstadoAgenteType) {
  const mensagens: BaseMessage[] = [new SystemMessage(PROMPT_SISTEMA), ...estado.messages];
  const resposta = await modelo.invoke(mensagens);
  return { messages: [resposta], iteracoes: estado.iteracoes + 1 };
}

/** No de ferramentas: executa todas as chamadas do turno em paralelo. */
async function noFerramentas(estado: EstadoAgenteType) {
  const ultima = estado.messages.at(-1);
  if (!(ultima instanceof AIMessage) || !ultima.tool_calls?.length) {
    return { messages: [] };
  }

  const graficos: PayloadGrafico[] = [];

  const resultados = await Promise.all(
    ultima.tool_calls.map(async (chamada) => {
      const ferramenta = ferramentasPorNome.get(chamada.name);
      if (!ferramenta) {
        return new ToolMessage({
          tool_call_id: chamada.id ?? "",
          name: chamada.name,
          content: JSON.stringify({ ok: false, erro: `Ferramenta desconhecida: ${chamada.name}` }),
        });
      }

      try {
        const saida = await ferramenta.invoke(chamada.args as Record<string, unknown>);
        const texto = typeof saida === "string" ? saida : JSON.stringify(saida);

        // O payload do grafico sobe para o estado: o front-end o recebe direto,
        // sem depender do modelo transcreve-lo na resposta.
        if (chamada.name === "gerar_estrutura_grafico") {
          const parsed = JSON.parse(texto) as { ok?: boolean; grafico?: PayloadGrafico };
          if (parsed.ok && parsed.grafico) graficos.push(parsed.grafico);
        }

        return new ToolMessage({
          tool_call_id: chamada.id ?? "",
          name: chamada.name,
          content: texto,
        });
      } catch (erro) {
        const mensagem = erro instanceof Error ? erro.message : String(erro);
        console.error(`[graph] falha na ferramenta ${chamada.name}:`, mensagem);
        return new ToolMessage({
          tool_call_id: chamada.id ?? "",
          name: chamada.name,
          content: JSON.stringify({
            ok: false,
            erro: `A ferramenta falhou: ${mensagem}`,
            corrigivel: true,
          }),
        });
      }
    }),
  );

  return { messages: resultados, graficos };
}

/** Aresta condicional: continuar o ciclo ReAct ou encerrar. */
function decidirProximo(estado: EstadoAgenteType): "ferramentas" | typeof END {
  const ultima = estado.messages.at(-1);

  if (estado.iteracoes >= env.maxToolIterations) {
    console.warn(`[graph] teto de ${env.maxToolIterations} iteracoes atingido; encerrando.`);
    return END;
  }

  if (ultima instanceof AIMessage && ultima.tool_calls?.length) {
    return "ferramentas";
  }
  return END;
}

export const grafoAgente = new StateGraph(EstadoAgente)
  .addNode("agente", noAgente)
  .addNode("ferramentas", noFerramentas)
  .addEdge(START, "agente")
  .addConditionalEdges("agente", decidirProximo, {
    ferramentas: "ferramentas",
    [END]: END,
  })
  .addEdge("ferramentas", "agente")
  .compile();
