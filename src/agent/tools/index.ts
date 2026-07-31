import { obterSchemaBanco } from "./obter-schema-banco.js";
import { executarConsultaAnalitica } from "./executar-consulta-analitica.js";
import { gerarEstruturaGrafico } from "./gerar-estrutura-grafico.js";

export const ferramentas = [
  obterSchemaBanco,
  executarConsultaAnalitica,
  gerarEstruturaGrafico,
];

/**
 * Contrato minimo de que o grafo depende ao despachar uma tool call.
 *
 * As tres ferramentas tem schemas de entrada diferentes, entao a uniao dos seus
 * tipos nao tem uma assinatura de `invoke` chamavel. O grafo so precisa de
 * "recebe os args da tool call, devolve texto", que e exatamente isto.
 */
export interface FerramentaDespachavel {
  name: string;
  invoke(args: Record<string, unknown>): Promise<unknown>;
}

export const ferramentasPorNome: ReadonlyMap<string, FerramentaDespachavel> = new Map(
  ferramentas.map((f) => [f.name, f as unknown as FerramentaDespachavel]),
);

export { obterSchemaBanco, executarConsultaAnalitica, gerarEstruturaGrafico };
