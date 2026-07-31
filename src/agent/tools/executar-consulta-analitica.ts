import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { env } from "../../config/env.js";
import { executarSomenteLeitura } from "../../db/pool.js";
import { compilarConsulta, ErroDeCatalogo, type ConsultaEntrada } from "../../db/query-builder.js";
import { NOMES_DIMENSOES, NOMES_METRICAS } from "../../catalog/schema-catalog.js";
import { guardarResultado } from "../result-store.js";

const filtroSchema = z.object({
  dimensao: z.string().describe("Nome da dimensao a filtrar."),
  operador: z
    .enum([
      "igual",
      "diferente",
      "maior",
      "maior_igual",
      "menor",
      "menor_igual",
      "contem",
      "em",
      "entre",
    ])
    .describe("Operador de comparacao."),
  valor: z
    .union([z.string(), z.number(), z.boolean()])
    .optional()
    .describe("Valor unico. Use com igual/diferente/maior/menor/contem."),
  valores: z
    .array(z.union([z.string(), z.number()]))
    .optional()
    .describe("Lista de valores. Use com `em`; com `entre` informe exatamente [inicio, fim]."),
});

const entradaSchema = z.object({
  metricas: z
    .array(z.string())
    .min(1)
    .max(6)
    .describe(`Metricas a calcular. Validas: ${NOMES_METRICAS.join(", ")}.`),
  dimensoes: z
    .array(z.string())
    .max(3)
    .optional()
    .describe(
      `Dimensoes de agrupamento (0 a 3). Omita para um total geral. Validas: ${NOMES_DIMENSOES.join(", ")}.`,
    ),
  granularidade: z
    .enum(["dia", "semana", "mes", "trimestre", "ano"])
    .optional()
    .describe("Grao temporal. So tem efeito quando `data_venda` esta entre as dimensoes. Padrao: mes."),
  filtros: z.array(filtroSchema).optional().describe("Filtros aplicados antes da agregacao."),
  ordenar_por: z
    .string()
    .optional()
    .describe("Nome de uma metrica ou dimensao ja presente no resultado."),
  ordem: z.enum(["asc", "desc"]).optional().describe("Direcao da ordenacao. Padrao: desc."),
  limite: z
    .number()
    .int()
    .positive()
    .optional()
    .describe(`Maximo de linhas. Teto do servidor: ${env.queryRowLimit}.`),
});

export const executarConsultaAnalitica = tool(
  async (entrada) => {
    try {
      const compilada = compilarConsulta(entrada as ConsultaEntrada, env.queryRowLimit);
      const { linhas, tempoMs } = await executarSomenteLeitura(compilada.sql, compilada.parametros);

      const metricas = compilada.metricas.map((m) => ({ nome: m.nome, formato: m.formato }));
      const resultadoId = guardarResultado({
        colunas: compilada.colunas,
        dimensoes: compilada.dimensoes,
        metricas,
        linhas,
      });

      return JSON.stringify({
        ok: true,
        resultado_id: resultadoId,
        colunas: compilada.colunas,
        dimensoes: compilada.dimensoes,
        metricas,
        total_linhas: linhas.length,
        truncado: linhas.length >= (entrada.limite ?? env.queryRowLimit),
        tempo_ms: tempoMs,
        linhas,
      });
    } catch (erro) {
      // Erros de catalogo sao acionaveis: devolvemos ao agente para ele corrigir
      // a chamada. Erros de banco viram mensagem generica — sem vazar SQL interno.
      if (erro instanceof ErroDeCatalogo) {
        return JSON.stringify({ ok: false, erro: erro.message, corrigivel: true });
      }
      const mensagem = erro instanceof Error ? erro.message : String(erro);
      console.error("[tool:executar_consulta_analitica] falha no banco:", mensagem);
      return JSON.stringify({
        ok: false,
        erro: "A consulta falhou no banco de dados. Tente uma combinacao mais simples de metricas e dimensoes.",
        corrigivel: false,
      });
    }
  },
  {
    name: "executar_consulta_analitica",
    description:
      "Executa uma consulta agregada segura sobre o modelo de vendas. Voce NAO escreve SQL: informa " +
      "metricas, dimensoes, filtros e ordenacao, e o servidor monta a consulta. Use nomes exatos " +
      "vindos de obter_schema_banco. Retorna as linhas agregadas e um `resultado_id` que voce deve " +
      "passar para gerar_estrutura_grafico.",
    schema: entradaSchema,
  },
);
