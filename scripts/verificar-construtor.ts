/**
 * Smoke test da logica pura — nao precisa de banco nem de chave de API.
 * Cobre o construtor de consultas (incluindo a fronteira de seguranca) e a
 * heuristica de escolha de forma do grafico.
 *
 * Uso: npx tsx scripts/verificar-construtor.ts
 */
import { compilarConsulta, ErroDeCatalogo } from "../src/db/query-builder.js";
import { guardarResultado } from "../src/agent/result-store.js";
import { gerarEstruturaGrafico } from "../src/agent/tools/gerar-estrutura-grafico.js";
import type { PayloadGrafico } from "../src/types/chart.js";

let ok = 0;
let falhas = 0;

function checar(nome: string, condicao: boolean, detalhe = ""): void {
  if (condicao) {
    ok++;
    console.log(`  PASS  ${nome}`);
  } else {
    falhas++;
    console.log(`  FAIL  ${nome} ${detalhe}`);
  }
}

function rejeita(nome: string, fn: () => unknown): void {
  try {
    fn();
    falhas++;
    console.log(`  FAIL  ${nome} (deveria ter lancado ErroDeCatalogo)`);
  } catch (e) {
    if (e instanceof ErroDeCatalogo) {
      ok++;
      console.log(`  PASS  ${nome}`);
    } else {
      falhas++;
      console.log(`  FAIL  ${nome} (erro inesperado: ${String(e)})`);
    }
  }
}

// ------------------------------------------------ construtor: caminho feliz
console.log("\n== Construtor de consultas: caminho feliz ==");

const q1 = compilarConsulta({ metricas: ["faturamento"] }, 1000);
checar("total geral nao gera GROUP BY", !q1.sql.includes("GROUP BY"));
checar("nao adiciona JOIN desnecessario", !q1.sql.includes("JOIN"));
checar("sempre aplica LIMIT", q1.sql.includes("LIMIT 1000"));

const q2 = compilarConsulta(
  { metricas: ["faturamento", "ticket_medio"], dimensoes: ["data_venda"], granularidade: "mes" },
  1000,
);
checar("date_trunc('month') aplicado", q2.sql.includes("date_trunc('month'"));
checar("serie temporal ordena cronologicamente", q2.sql.includes('ORDER BY "data_venda" ASC'));

const q3 = compilarConsulta({ metricas: ["margem_bruta"], dimensoes: ["categoria"] }, 1000);
checar("JOIN produtos inferido do catalogo", q3.sql.includes("LEFT JOIN produtos"));
checar("ranking ordena por magnitude", q3.sql.includes('ORDER BY "margem_bruta" DESC'));

const q4 = compilarConsulta(
  {
    metricas: ["faturamento"],
    dimensoes: ["estado"],
    filtros: [
      { dimensao: "status", operador: "igual", valor: "concluida" },
      { dimensao: "canal", operador: "em", valores: ["ecommerce", "marketplace"] },
      { dimensao: "data_venda", operador: "entre", valores: ["2025-01-01", "2025-06-30"] },
      { dimensao: "cidade", operador: "contem", valor: "Sao" },
    ],
  },
  1000,
);
checar("JOIN clientes inferido de um filtro", q4.sql.includes("LEFT JOIN clientes"));
checar(
  "nenhum valor de filtro entra no texto do SQL",
  !q4.sql.includes("concluida") && !q4.sql.includes("Sao") && !q4.sql.includes("2025-01-01"),
  q4.sql,
);
checar("curinga do ILIKE viaja no parametro", q4.parametros.includes("%Sao%"));
checar("BETWEEN consome dois parametros", q4.sql.includes("BETWEEN $3 AND $4"), q4.sql);

// ------------------------------------------------ construtor: tabelas novas
console.log("\n== Devolucoes e inventario ==");

const q6 = compilarConsulta({ metricas: ["taxa_devolucao"], dimensoes: ["motivo_devolucao"] }, 1000);
checar("JOIN devolucoes inferido do catalogo", q6.sql.includes("LEFT JOIN devolucoes"), q6.sql);
checar(
  "vendas sem devolucao ganham rotulo em vez de NULL",
  q6.sql.includes("'sem_devolucao'"),
  q6.sql,
);

const q7 = compilarConsulta({ metricas: ["produtos_em_ruptura"], dimensoes: ["categoria"] }, 1000);
checar("JOIN inventario inferido do catalogo", q7.sql.includes("LEFT JOIN inventario"), q7.sql);
checar("metrica de inventario nao usa SUM de estoque", !q7.sql.includes("SUM(inventario"), q7.sql);

// O JOIN de devolucoes so nao corrompe `faturamento` porque devolucoes.venda_id
// e UNIQUE. Se alguem trocar o grao para N devolucoes por venda, este par de
// metricas passa a somar a mesma venda varias vezes — o teste nao pega isso
// sozinho, mas fixa a combinacao como suportada.
const q8 = compilarConsulta(
  { metricas: ["faturamento", "faturamento_liquido", "valor_devolvido"], dimensoes: ["canal"] },
  1000,
);
checar("faturamento convive com metricas de devolucao", q8.sql.includes("LEFT JOIN devolucoes"));
checar("um unico JOIN de devolucoes na consulta", q8.sql.split("LEFT JOIN devolucoes").length === 2);

const q9 = compilarConsulta(
  { metricas: ["faturamento"], dimensoes: ["situacao_estoque", "motivo_devolucao"] },
  1000,
);
checar("as duas tabelas novas coexistem", q9.sql.includes("LEFT JOIN inventario") && q9.sql.includes("LEFT JOIN devolucoes"));
checar(
  "nenhum JOIN e emitido sem ser pedido",
  !q9.sql.includes("LEFT JOIN clientes"),
  q9.sql,
);

const q10 = compilarConsulta(
  {
    metricas: ["volume_devolucoes"],
    dimensoes: ["data_devolucao"],
    granularidade: "mes",
    filtros: [{ dimensao: "motivo_devolucao", operador: "igual", valor: "defeito" }],
  },
  1000,
);
checar("serie temporal de devolucao usa date_trunc", q10.sql.includes("date_trunc('month'"), q10.sql);
checar("valor do filtro de motivo vira parametro", q10.parametros.includes("defeito") && !q10.sql.includes("'defeito'"), q10.sql);

// -------------------------------------------- construtor: fronteira de seguranca
console.log("\n== Construtor de consultas: rejeicoes ==");

rejeita("metrica inexistente", () => compilarConsulta({ metricas: ["receita_secreta"] }, 1000));
rejeita("dimensao inexistente", () =>
  compilarConsulta({ metricas: ["faturamento"], dimensoes: ["senha"] }, 1000),
);
rejeita("injecao via nome de metrica", () =>
  compilarConsulta({ metricas: ["faturamento; DROP TABLE vendas--"] }, 1000),
);
rejeita("injecao via ordenar_por", () =>
  compilarConsulta(
    { metricas: ["faturamento"], dimensoes: ["canal"], ordenar_por: "1; DROP TABLE vendas--" },
    1000,
  ),
);
rejeita("operador incompativel com o tipo", () =>
  compilarConsulta(
    {
      metricas: ["faturamento"],
      filtros: [{ dimensao: "data_venda", operador: "contem", valor: "x" }],
    },
    1000,
  ),
);
rejeita("granularidade fora do mapa", () =>
  compilarConsulta(
    { metricas: ["faturamento"], dimensoes: ["data_venda"], granularidade: "decada" as never },
    1000,
  ),
);
rejeita("consulta sem metrica", () => compilarConsulta({ metricas: [] }, 1000));
rejeita("dimensoes acima do teto", () =>
  compilarConsulta(
    { metricas: ["faturamento"], dimensoes: ["canal", "regiao", "estado", "cidade"] },
    1000,
  ),
);
rejeita("entre com um unico valor", () =>
  compilarConsulta(
    {
      metricas: ["faturamento"],
      filtros: [{ dimensao: "data_venda", operador: "entre", valores: ["2025-01-01"] }],
    },
    1000,
  ),
);

const q5 = compilarConsulta({ metricas: ["faturamento"], limite: 999_999 }, 500);
checar("teto do servidor vence o limite pedido", q5.sql.includes("LIMIT 500"), q5.sql);

// ------------------------------------------------------- heuristica de grafico
console.log("\n== Heuristica de forma do grafico ==");

async function forma(
  dimensoes: string[],
  metricas: Array<{ nome: string; formato: "moeda" | "inteiro" | "decimal" | "percentual" }>,
  linhas: Array<Record<string, unknown>>,
): Promise<PayloadGrafico> {
  const id = guardarResultado({
    colunas: [...dimensoes, ...metricas.map((m) => m.nome)],
    dimensoes,
    metricas,
    linhas,
  });
  const bruto = await gerarEstruturaGrafico.invoke({ resultado_id: id, titulo: "teste" });
  const parsed = JSON.parse(String(bruto)) as { ok: boolean; grafico: PayloadGrafico };
  if (!parsed.ok) throw new Error("gerar_estrutura_grafico falhou");
  return parsed.grafico;
}

const moeda = [{ nome: "faturamento", formato: "moeda" as const }];

const gIndicador = await forma([], moeda, [{ faturamento: 1234 }]);
checar("valor unico vira indicador, nao grafico de uma barra", gIndicador.tipo === "indicador", gIndicador.tipo);
checar("indicador nao pede legenda", gIndicador.legenda === false);

const gTempo = await forma(["data_venda"], moeda, [
  { data_venda: "2025-01-01", faturamento: 10 },
  { data_venda: "2025-02-01", faturamento: 20 },
]);
checar("serie temporal unica vira area", gTempo.tipo === "area", gTempo.tipo);
checar("serie unica usa rampa sequencial", gTempo.paleta === "sequencial", gTempo.paleta);

const gBarra = await forma(["canal"], moeda, [
  { canal: "ecommerce", faturamento: 10 },
  { canal: "loja_fisica", faturamento: 20 },
]);
checar("categoria unica vira barra", gBarra.tipo === "barra", gBarra.tipo);

const gEmpilhada = await forma(["regiao", "canal"], moeda, [
  { regiao: "Sudeste", canal: "ecommerce", faturamento: 10 },
  { regiao: "Sudeste", canal: "loja_fisica", faturamento: 5 },
  { regiao: "Sul", canal: "ecommerce", faturamento: 8 },
]);
checar("duas dimensoes viram barra empilhada", gEmpilhada.tipo === "barra_empilhada", gEmpilhada.tipo);
checar("segunda dimensao vira as series", gEmpilhada.datasets.length === 2, String(gEmpilhada.datasets.length));
checar("duas series exigem legenda", gEmpilhada.legenda === true);
checar("tabela acessivel sempre presente", gEmpilhada.tabela.linhas.length === 3);

// Teto de cores: 10 categorias na segunda dimensao -> 8 slots + "Outros".
const muitas = Array.from({ length: 10 }, (_, i) => ({
  regiao: "Sudeste",
  canal: `canal_${i}`,
  faturamento: 100 - i,
}));
const gTeto = await forma(["regiao", "canal"], moeda, muitas);
checar("nunca ultrapassa o teto de slots de cor", gTeto.datasets.length <= 8, String(gTeto.datasets.length));
checar("cauda e dobrada em 'Outros'", gTeto.datasets.some((d) => d.nome === "Outros" && d.agregada === true));
checar("dobra e comunicada em notas", gTeto.notas.some((n) => n.includes("Outros")));

const coresUsadas = gTeto.datasets.filter((d) => !d.agregada).map((d) => d.cor.light);
checar("cores nao se repetem entre series", new Set(coresUsadas).size === coresUsadas.length);

console.log(`\n---\n${ok} passaram, ${falhas} falharam\n`);
process.exit(falhas > 0 ? 1 : 0);
