import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { descreverCatalogo } from "../../catalog/schema-catalog.js";

export const obterSchemaBanco = tool(
  async () => {
    return JSON.stringify(descreverCatalogo(), null, 2);
  },
  {
    name: "obter_schema_banco",
    description:
      "Retorna o vocabulario analitico autorizado: metricas, dimensoes, tipos, operadores de filtro " +
      "e granularidades temporais. Chame esta tool ANTES de qualquer consulta para descobrir os nomes " +
      "exatos disponiveis. Nao invente nomes de metrica ou dimensao.",
    schema: z.object({}),
  },
);
