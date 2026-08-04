/**
 * Construtor de consultas agregadas.
 *
 * Contrato de seguranca: nenhum fragmento textual vindo do agente entra no SQL.
 * Nomes sao resolvidos contra o catalogo (e rejeitados se ausentes); valores de
 * filtro viram parametros posicionais. O resultado e sempre um SELECT agregado
 * com LIMIT, executado em transacao read-only.
 */

import {
  buscarDimensao,
  buscarMetrica,
  GRANULARIDADE_SQL,
  JOINS,
  OPERADORES_POR_TIPO,
  TABELA_BASE,
  TABELAS_JUNTAVEIS,
  type DimensaoDef,
  type Granularidade,
  type MetricaDef,
  type Operador,
  type TabelaId,
} from "../catalog/schema-catalog.js";

export class ErroDeCatalogo extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = "ErroDeCatalogo";
  }
}

export interface FiltroEntrada {
  dimensao: string;
  operador: Operador;
  valor?: string | number | boolean | null;
  valores?: Array<string | number>;
}

export interface ConsultaEntrada {
  metricas: string[];
  dimensoes?: string[];
  granularidade?: Granularidade;
  filtros?: FiltroEntrada[];
  ordenar_por?: string;
  ordem?: "asc" | "desc";
  limite?: number;
}

export interface ConsultaCompilada {
  sql: string;
  parametros: unknown[];
  /** Nomes das colunas do resultado, na ordem do SELECT. */
  colunas: string[];
  metricas: MetricaDef[];
  dimensoes: string[];
}

/** Alias seguro para uma coluna de saida: derivado do catalogo, nunca do input. */
function aspas(identificador: string): string {
  // Identificadores vem do catalogo (a-z, _), mas escapamos por disciplina.
  return `"${identificador.replace(/"/g, '""')}"`;
}

export function compilarConsulta(
  entrada: ConsultaEntrada,
  limiteMaximo: number,
): ConsultaCompilada {
  // ---------------------------------------------------------------- metricas
  if (!Array.isArray(entrada.metricas) || entrada.metricas.length === 0) {
    throw new ErroDeCatalogo("Informe ao menos uma metrica.");
  }
  if (entrada.metricas.length > 6) {
    throw new ErroDeCatalogo("Maximo de 6 metricas por consulta.");
  }

  const metricas: MetricaDef[] = entrada.metricas.map((nome) => {
    const m = buscarMetrica(nome);
    if (!m) throw new ErroDeCatalogo(`Metrica desconhecida: "${nome}". Consulte obter_schema_banco.`);
    return m;
  });

  // -------------------------------------------------------------- dimensoes
  const nomesDimensoes = entrada.dimensoes ?? [];
  if (nomesDimensoes.length > 3) {
    throw new ErroDeCatalogo("Maximo de 3 dimensoes de agrupamento por consulta.");
  }
  const dimensoes: DimensaoDef[] = nomesDimensoes.map((nome) => {
    const d = buscarDimensao(nome);
    if (!d) throw new ErroDeCatalogo(`Dimensao desconhecida: "${nome}". Consulte obter_schema_banco.`);
    return d;
  });

  // Tabelas necessarias para o JOIN, deduzidas do catalogo.
  const tabelasNecessarias = new Set<TabelaId>();
  for (const m of metricas) m.requer.forEach((t) => tabelasNecessarias.add(t));
  for (const d of dimensoes) d.requer.forEach((t) => tabelasNecessarias.add(t));

  // ---------------------------------------------------------------- filtros
  const parametros: unknown[] = [];
  const condicoes: string[] = [];

  for (const filtro of entrada.filtros ?? []) {
    const dim = buscarDimensao(filtro.dimensao);
    if (!dim) {
      throw new ErroDeCatalogo(
        `Dimensao de filtro desconhecida: "${filtro.dimensao}". Consulte obter_schema_banco.`,
      );
    }
    dim.requer.forEach((t) => tabelasNecessarias.add(t));

    const permitidos = OPERADORES_POR_TIPO[dim.tipo];
    if (!permitidos.includes(filtro.operador)) {
      throw new ErroDeCatalogo(
        `Operador "${filtro.operador}" nao se aplica a "${dim.nome}" (tipo ${dim.tipo}). ` +
          `Permitidos: ${permitidos.join(", ")}.`,
      );
    }

    condicoes.push(compilarFiltro(dim, filtro, parametros));
  }

  // ------------------------------------------------------- SELECT / GROUP BY
  const selects: string[] = [];
  const grupos: string[] = [];
  const colunas: string[] = [];

  for (const dim of dimensoes) {
    const eTemporal = dim.tipo === "data";
    // date_trunc so entra com uma chave fixa do mapa — nunca texto livre.
    const grao = eTemporal ? (entrada.granularidade ?? "mes") : undefined;
    if (grao && !(grao in GRANULARIDADE_SQL)) {
      throw new ErroDeCatalogo(
        `Granularidade invalida: "${grao}". Use: ${Object.keys(GRANULARIDADE_SQL).join(", ")}.`,
      );
    }
    const expressao =
      eTemporal && grao
        ? `date_trunc('${GRANULARIDADE_SQL[grao]}', ${dim.expressao})::date`
        : dim.expressao;

    selects.push(`${expressao} AS ${aspas(dim.nome)}`);
    grupos.push(expressao);
    colunas.push(dim.nome);
  }

  for (const m of metricas) {
    selects.push(`${m.expressao} AS ${aspas(m.nome)}`);
    colunas.push(m.nome);
  }

  // ----------------------------------------------------------------- ORDER BY
  let ordenacao = "";
  if (entrada.ordenar_por) {
    if (!colunas.includes(entrada.ordenar_por)) {
      throw new ErroDeCatalogo(
        `Nao e possivel ordenar por "${entrada.ordenar_por}" — ela nao esta no resultado. ` +
          `Disponiveis: ${colunas.join(", ")}.`,
      );
    }
    const direcao = entrada.ordem === "asc" ? "ASC" : "DESC";
    ordenacao = ` ORDER BY ${aspas(entrada.ordenar_por)} ${direcao} NULLS LAST`;
  } else if (dimensoes.length > 0) {
    const primeira = dimensoes[0]!;
    // Serie temporal le melhor em ordem cronologica; ranking, por magnitude.
    ordenacao =
      primeira.tipo === "data"
        ? ` ORDER BY ${aspas(primeira.nome)} ASC`
        : ` ORDER BY ${aspas(metricas[0]!.nome)} DESC NULLS LAST`;
  }

  // -------------------------------------------------------------------- LIMIT
  const limiteSolicitado = entrada.limite ?? limiteMaximo;
  if (!Number.isInteger(limiteSolicitado) || limiteSolicitado <= 0) {
    throw new ErroDeCatalogo("`limite` deve ser um inteiro positivo.");
  }
  const limite = Math.min(limiteSolicitado, limiteMaximo);

  // -------------------------------------------------------------------- JOINs
  // Percorre TABELAS_JUNTAVEIS (derivado de JOINS) em vez de uma lista literal:
  // uma tabela nova no catalogo entra aqui sozinha. Com a lista literal anterior,
  // esquece-la nao dava erro de compilacao — a consulta apenas referenciava uma
  // tabela ausente do FROM e falhava so no banco.
  const joins = TABELAS_JUNTAVEIS.filter((t) => tabelasNecessarias.has(t)).map((t) => JOINS[t]);

  const sql =
    `SELECT ${selects.join(", ")}` +
    ` FROM ${TABELA_BASE}` +
    (joins.length ? ` ${joins.join(" ")}` : "") +
    (condicoes.length ? ` WHERE ${condicoes.join(" AND ")}` : "") +
    (grupos.length ? ` GROUP BY ${grupos.join(", ")}` : "") +
    ordenacao +
    ` LIMIT ${limite}`;

  return { sql, parametros, colunas, metricas, dimensoes: dimensoes.map((d) => d.nome) };
}

function compilarFiltro(
  dim: DimensaoDef,
  filtro: FiltroEntrada,
  parametros: unknown[],
): string {
  const alvo = dim.expressao;
  const proximo = () => `$${parametros.length}`;

  switch (filtro.operador) {
    case "igual":
    case "diferente":
    case "maior":
    case "maior_igual":
    case "menor":
    case "menor_igual": {
      if (filtro.valor === undefined || filtro.valor === null) {
        throw new ErroDeCatalogo(`Filtro "${dim.nome}" com operador "${filtro.operador}" exige \`valor\`.`);
      }
      const simbolos: Record<string, string> = {
        igual: "=",
        diferente: "<>",
        maior: ">",
        maior_igual: ">=",
        menor: "<",
        menor_igual: "<=",
      };
      parametros.push(filtro.valor);
      return `${alvo} ${simbolos[filtro.operador]} ${proximo()}`;
    }

    case "contem": {
      if (typeof filtro.valor !== "string" || filtro.valor === "") {
        throw new ErroDeCatalogo(`Filtro "contem" em "${dim.nome}" exige \`valor\` de texto.`);
      }
      // O curinga entra no parametro, nao no SQL.
      parametros.push(`%${filtro.valor}%`);
      return `${alvo} ILIKE ${proximo()}`;
    }

    case "em": {
      const valores = filtro.valores;
      if (!Array.isArray(valores) || valores.length === 0) {
        throw new ErroDeCatalogo(`Filtro "em" em "${dim.nome}" exige \`valores\` nao vazio.`);
      }
      if (valores.length > 100) {
        throw new ErroDeCatalogo(`Filtro "em" em "${dim.nome}" aceita no maximo 100 valores.`);
      }
      // = ANY($n) mantem a lista como um unico parametro.
      parametros.push(valores);
      return `${alvo} = ANY(${proximo()})`;
    }

    case "entre": {
      const valores = filtro.valores;
      if (!Array.isArray(valores) || valores.length !== 2) {
        throw new ErroDeCatalogo(
          `Filtro "entre" em "${dim.nome}" exige \`valores\` com exatamente 2 itens [inicio, fim].`,
        );
      }
      parametros.push(valores[0]);
      const inicio = proximo();
      parametros.push(valores[1]);
      const fim = proximo();
      return `${alvo} BETWEEN ${inicio} AND ${fim}`;
    }

    default: {
      const _exaustivo: never = filtro.operador;
      throw new ErroDeCatalogo(`Operador nao suportado: ${String(_exaustivo)}`);
    }
  }
}
