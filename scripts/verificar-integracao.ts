/**
 * Smoke test de integracao — exercita as tres ferramentas contra o banco real,
 * sem envolver o LLM. Requer DATABASE_URL populado (npm run db:setup antes).
 *
 * Uso: npx tsx scripts/verificar-integracao.ts
 */
import { executarConsultaAnalitica } from "../src/agent/tools/executar-consulta-analitica.js";
import { gerarEstruturaGrafico } from "../src/agent/tools/gerar-estrutura-grafico.js";
import { obterSchemaBanco } from "../src/agent/tools/obter-schema-banco.js";
import { encerrarPool, executarSomenteLeitura } from "../src/db/pool.js";
import type { PayloadGrafico } from "../src/types/chart.js";

let falhas = 0;

function checar(nome: string, condicao: boolean, detalhe = ""): void {
  console.log(`  ${condicao ? "PASS" : "FAIL"}  ${nome}${condicao ? "" : ` ${detalhe}`}`);
  if (!condicao) falhas++;
}

interface RespostaConsulta {
  ok: boolean;
  erro?: string;
  corrigivel?: boolean;
  resultado_id?: string;
  total_linhas?: number;
  tempo_ms?: number;
  linhas?: Array<Record<string, number | string>>;
}

type ArgsConsulta = Parameters<typeof executarConsultaAnalitica.invoke>[0];
type ArgsGrafico = Parameters<typeof gerarEstruturaGrafico.invoke>[0];

async function consultar(args: ArgsConsulta): Promise<RespostaConsulta> {
  return JSON.parse(String(await executarConsultaAnalitica.invoke(args))) as RespostaConsulta;
}

async function plotar(args: ArgsGrafico): Promise<{ ok: boolean; grafico?: PayloadGrafico }> {
  return JSON.parse(String(await gerarEstruturaGrafico.invoke(args))) as {
    ok: boolean;
    grafico?: PayloadGrafico;
  };
}

try {
  console.log("\n== obter_schema_banco ==");
  const catalogo = JSON.parse(String(await obterSchemaBanco.invoke({}))) as {
    metricas: unknown[];
    dimensoes: unknown[];
  };
  checar("catalogo expoe metricas", catalogo.metricas.length > 0);
  checar("catalogo expoe dimensoes", catalogo.dimensoes.length > 0);

  console.log("\n== totais gerais (sem agrupamento) ==");
  const r1 = await consultar({
    metricas: ["faturamento", "volume_vendas", "ticket_medio"],
    filtros: [{ dimensao: "status", operador: "igual", valor: "concluida" }],
  });
  checar("consulta bem sucedida", r1.ok === true, r1.erro ?? "");
  const totais = r1.linhas?.[0];
  console.log(`  -> ${JSON.stringify(totais)}`);
  checar("faturamento e numero positivo", typeof totais?.faturamento === "number" && totais.faturamento > 0);
  checar(
    "ticket medio bate com faturamento/volume",
    Math.abs(
      Number(totais?.ticket_medio) - Number(totais?.faturamento) / Number(totais?.volume_vendas),
    ) < 0.01,
  );

  console.log("\n== serie temporal mensal ==");
  const r2 = await consultar({
    metricas: ["faturamento"],
    dimensoes: ["data_venda"],
    granularidade: "mes",
    filtros: [
      { dimensao: "status", operador: "igual", valor: "concluida" },
      { dimensao: "data_venda", operador: "entre", valores: ["2025-01-01", "2025-12-31"] },
    ],
  });
  checar("12 meses retornados", r2.total_linhas === 12, String(r2.total_linhas));
  const g2 = await plotar({ resultado_id: r2.resultado_id!, titulo: "Faturamento mensal 2025" });
  checar("serie temporal unica vira area", g2.grafico?.tipo === "area", g2.grafico?.tipo ?? "");
  checar("12 labels no eixo", g2.grafico?.labels.length === 12);

  console.log("\n== JOIN inferido: margem por categoria ==");
  const r3 = await consultar({
    metricas: ["margem_bruta", "margem_percentual"],
    dimensoes: ["categoria"],
    filtros: [{ dimensao: "status", operador: "igual", valor: "concluida" }],
  });
  checar("margem calculada com JOIN produtos", r3.ok === true && (r3.total_linhas ?? 0) > 0, r3.erro ?? "");
  console.log(`  -> ${JSON.stringify(r3.linhas?.slice(0, 3))}`);

  console.log("\n== duas dimensoes -> barra empilhada ==");
  const r4 = await consultar({
    metricas: ["faturamento"],
    dimensoes: ["regiao", "canal"],
    filtros: [{ dimensao: "status", operador: "igual", valor: "concluida" }],
  });
  const g4 = await plotar({ resultado_id: r4.resultado_id!, titulo: "Faturamento por regiao e canal" });
  checar("forma empilhada", g4.grafico?.tipo === "barra_empilhada", g4.grafico?.tipo ?? "");
  checar("4 canais viram 4 series", g4.grafico?.datasets.length === 4, String(g4.grafico?.datasets.length));
  checar("legenda ligada", g4.grafico?.legenda === true);
  checar("tabela acessivel presente", (g4.grafico?.tabela.linhas.length ?? 0) > 0);
  console.log(`  -> series: ${g4.grafico?.datasets.map((d) => `${d.nome}(${d.cor.light})`).join(", ")}`);

  console.log("\n== erro de catalogo volta corrigivel ==");
  const r5 = await consultar({ metricas: ["lucro_liquido"] });
  checar("metrica invalida rejeitada", r5.ok === false);
  checar("marcada como corrigivel", r5.corrigivel === true);
  console.log(`  -> ${r5.erro}`);

  console.log("\n== transacao read-only bloqueia escrita ==");
  try {
    await executarSomenteLeitura("DELETE FROM vendas WHERE id = 1", []);
    checar("escrita bloqueada", false, "o DELETE foi aceito!");
  } catch (erro) {
    const msg = erro instanceof Error ? erro.message.split("\n")[0] : String(erro);
    checar("escrita bloqueada pela transacao read-only", true);
    console.log(`  -> ${msg}`);
  }
} finally {
  await encerrarPool();
}

console.log(`\n---\n${falhas === 0 ? "todos os checks passaram" : `${falhas} check(s) falharam`}\n`);
process.exit(falhas > 0 ? 1 : 0);
