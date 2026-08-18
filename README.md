# Agentic BI Analyst

Plataforma de Business Intelligence autônoma em TypeScript + Node.js. Usa **LangGraph JS**
para orquestrar um ciclo ReAct: usuários de negócio perguntam em linguagem natural e recebem
análises, métricas e o payload pronto para o front-end renderizar — sem escrever SQL e sem
passar pela fila do time de dados.

## O que o torna seguro

O agente **nunca escreve SQL**. Ele escolhe *nomes* de um catálogo autorizado
([src/catalog/schema-catalog.ts](src/catalog/schema-catalog.ts)) e o construtor de consultas
([src/db/query-builder.ts](src/db/query-builder.ts)) traduz esses nomes para expressões SQL
que são constantes de código. Três camadas:

1. **Catálogo fechado** — métricas, dimensões e operadores fora da lista são rejeitados antes
   de tocar o banco. Um nome como `faturamento; DROP TABLE vendas--` não é sanitizado: é recusado
   porque não existe no catálogo.
2. **Valores parametrizados** — todo valor de filtro viaja em `$1, $2, ...`. Nem o curinga do
   `ILIKE` entra no texto do SQL.
3. **Transação read-only** — a consulta roda dentro de `BEGIN TRANSACTION READ ONLY`, com
   `statement_timeout` no servidor. Mesmo uma falha nas camadas acima não consegue escrever.

## Arquitetura

```
               ┌──────────────────────┐
               │  Usuário faz pergunta │
               └──────────┬───────────┘
                          ▼
                 ┌──────────────────┐
                 │    Agente LLM    │◄─────────────────┐
                 │  (claude-opus-5) │                  │
                 └────────┬─────────┘                  │
                          │                            │
             ¿Chamar tool ou responder?                │ Retorno da tool
             ┌────────────┴────────────┐               │ (JSON)
             ▼                         ▼               │
      [ Chamar Tool ]          [ Dar Resposta ]        │
             │                         │               │
             ▼                         ▼               │
     ┌───────────────┐         ┌───────────────┐       │
     │ Tool Execution│─────────┤ Texto+Gráfico │───────┘
     │  (Postgres)   │         └───────┬───────┘
     └───────────────┘                 ▼
                                      FIM
```

O grafo ([src/agent/graph.ts](src/agent/graph.ts)) tem dois nós e uma aresta condicional, com
teto de iterações (`MAX_TOOL_ITERATIONS`) para o ciclo não girar indefinidamente.

### As três ferramentas

| Tool | Papel |
|---|---|
| `obter_schema_banco` | Devolve o vocabulário autorizado: métricas, dimensões, tipos e operadores válidos. |
| `executar_consulta_analitica` | Recebe métricas/dimensões/filtros, monta a consulta agregada e executa. Devolve as linhas + um `resultado_id`. |
| `gerar_estrutura_grafico` | Converte um `resultado_id` no payload de renderização (tipo, labels, datasets, cores, legenda e tabela acessível). |

O `resultado_id` existe para que as linhas **não** voltem pelo LLM: economiza tokens e elimina a
chance de o modelo transcrever um número errado para dentro do gráfico.

### O modelo de dados

Fato `vendas`, enriquecido por quatro tabelas via `LEFT JOIN`:

| Tabela | Grão | Traz |
|---|---|---|
| `produtos` | 1 por produto | `categoria`, `subcategoria`, `produto`, custo (base da margem) |
| `clientes` | 1 por cliente | `segmento`, `estado`, `cidade`, `cliente` |
| `devolucoes` | **≤ 1 por venda** | `motivo_devolucao`, `data_devolucao`, `taxa_devolucao`, `faturamento_liquido` |
| `inventario` | **1 por produto** | `centro_distribuicao`, `situacao_estoque`, `produtos_em_ruptura` |

O grão em negrito é o que importa: **toda tabela juntável é no máximo 1:1 com uma linha de
`vendas`**. É essa propriedade — e só ela — que mantém `SUM(vendas.valor_total)` correto quando
qualquer combinação de JOINs entra na consulta. `devolucoes` a garante com `UNIQUE (venda_id)`,
`inventario` com a PK em `produto_id`. Uma tabela 1:N (histórico de preços, snapshots de estoque,
itens de pedido) **não pode** ser adicionada a `JOINS` sem antes ser agregada a uma linha por
venda: ela multiplicaria as linhas do fato e inflaria silenciosamente todas as métricas
existentes.

Um corolário incômodo em `inventario`: estoque é atributo do *produto*, não da *venda*, e um
produto com 3 vendas no recorte aparece em 3 linhas antes do `GROUP BY`. Somar estoque aí
contaria o mesmo saldo três vezes. Por isso o catálogo expõe apenas contagens de produtos
distintos (`produtos_em_ruptura`, `produtos_esgotados`), que são imunes à repetição — e
**nenhuma** métrica de estoque somado. A alternativa seria um número plausível e errado.

### Escolha da forma do gráfico

`gerar_estrutura_grafico` decide a forma pelo formato dos dados, não por gosto:

| Dados | Forma | Por quê |
|---|---|---|
| Um número, sem agrupamento | `indicador` | Um gráfico de uma barra só não comunica nada. |
| Dimensão temporal, 1 série | `area` | Tendência. |
| Dimensão temporal, N séries | `linha` | Tendência com identidade. |
| 1 categoria, 1 métrica | `barra` / `barra_horizontal` | Magnitude; horizontal quando os rótulos são longos. |
| 1 categoria, N métricas | `barra_agrupada` | Comparação lado a lado. |
| 2 dimensões | `barra_empilhada` | Parte-do-todo — **nunca pizza**. |
| Classes demais | `tabela` | Acima de ~12 classes a cor deixa de separar. |

A paleta categórica tem **8 slots em ordem fixa e nunca é ciclada** — uma 9ª série seria
indistinguível das anteriores sob daltonismo, então a cauda é dobrada em `"Outros"` (cinza) e
isso é reportado em `notas`. Todo payload carrega também uma `tabela`, que é a alternativa
acessível ao canal de cor.

## Como rodar com Docker (caminho mais curto)

Requer apenas Docker com o plugin Compose v2. Sobe API + Postgres já populado:

```bash
echo "ANTHROPIC_API_KEY=sk-ant-..." > .env
docker compose up --build
curl localhost:3000/saude          # {"status":"ok","banco":"conectado"}
```

O `sql/schema.sql` é aplicado automaticamente na primeira criação do volume —
não é preciso rodar `npm run db:setup`. Para começar do zero (apaga os dados):
`docker compose down -v`.

## Como rodar sem Docker

Requer **Node 20+** e um PostgreSQL.

```bash
npm install
cp .env.example .env      # preencha ANTHROPIC_API_KEY e DATABASE_URL
```

Precisa de um banco para testes? Um container serve:

```bash
docker run -d --name bi-pg \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=bi_analytics \
  -p 55432:5432 postgres:16-alpine
# e no .env: DATABASE_URL=postgresql://postgres:postgres@localhost:55432/bi_analytics
```

Carregue o modelo de exemplo (≈8.800 vendas em 2024–2025) e suba a API:

```bash
npm run db:setup          # atenção: recria vendas, produtos, clientes, devolucoes e inventario
npm run dev
```

### Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | API com reload. |
| `npm run build` / `npm start` | Compila para `dist/` e roda. |
| `npm run typecheck` | `tsc --noEmit`. |
| `npm run db:setup` | Aplica `sql/schema.sql`. |
| `npx tsx scripts/verificar-construtor.ts` | Smoke test puro (sem banco, sem chave de API). |
| `npx tsx scripts/verificar-integracao.ts` | Smoke test das tools contra o banco real. |

## API

### `POST /api/analise`

```jsonc
// requisição
{
  "pergunta": "Qual o faturamento por canal em 2025?",
  "historico": [                                  // opcional, até 20 turnos
    { "papel": "usuario", "texto": "..." },
    { "papel": "assistente", "texto": "..." }
  ]
}
```

```jsonc
// resposta
{
  "resposta": "O e-commerce liderou com R$ 5,2 milhões...",
  "graficos": [
    {
      "tipo": "barra",
      "titulo": "Faturamento por canal em 2025",
      "labels": ["ecommerce", "loja_fisica", "marketplace", "televendas"],
      "datasets": [
        {
          "nome": "Faturamento",
          "valores": [5200000, 4100000, 3300000, 1900000],
          "cor": { "light": "#2a78d6", "dark": "#3987e5" },
          "formato": "moeda"
        }
      ],
      "eixo": { "x": "Canal", "y": "Faturamento" },
      "legenda": false,
      "rotulosDiretos": true,
      "paleta": "sequencial",
      "tabela": { "colunas": ["Canal", "Faturamento"], "linhas": [["ecommerce", 5200000]] },
      "notas": []
    }
  ],
  "iteracoes": 3
}
```

O front-end lê `tipo` para escolher o componente, `cor.light`/`cor.dark` conforme o tema, e
respeita `legenda` / `rotulosDiretos`. As cores já vêm resolvidas — **não reatribua por posição
no ranking**, ou um filtro que muda a quantidade de séries repinta as sobreviventes.

### `GET /api/catalogo`

Vocabulário analítico em JSON — útil para o front-end sugerir perguntas.

### `GET /saude`

Liveness + checagem de conexão com o banco.

## Adaptando ao seu modelo de dados

Troque `sql/schema.sql` pelo seu esquema e edite
[src/catalog/schema-catalog.ts](src/catalog/schema-catalog.ts): as constantes `METRICAS`,
`DIMENSOES` e `JOINS` são o único ponto que precisa acompanhar. O construtor de consultas, as
tools e o grafo não mudam.

Ao adicionar uma tabela a `JOINS`, verifique antes o grão: ela precisa ser no máximo 1:1 com uma
linha de `vendas` (veja *O modelo de dados*). Não há checagem automática disso — o SQL gerado
roda sem erro e devolve números inflados.

## Configuração

| Variável | Padrão | Descrição |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | Obrigatória. |
| `ANTHROPIC_MODEL` | `claude-opus-5` | Modelo do agente. |
| `AGENT_EFFORT` | `high` | `low` \| `medium` \| `high` \| `xhigh` \| `max`. |
| `DATABASE_URL` | — | Obrigatória. |
| `PGSSL` | `false` | TLS na conexão. |
| `PORT` | `3000` | Porta HTTP. |
| `MAX_TOOL_ITERATIONS` | `8` | Teto de voltas do ciclo ReAct. |
| `QUERY_ROW_LIMIT` | `1000` | Teto de linhas por consulta. |
| `QUERY_TIMEOUT_MS` | `15000` | `statement_timeout` do Postgres. |

O agente roda com *adaptive thinking* — o próprio modelo decide quanto raciocinar, e a
profundidade é controlada por `AGENT_EFFORT`. `temperature`/`top_p` não são aceitos nesses
modelos: o comportamento é guiado pelo prompt.
