import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  type OnDestroy,
  effect,
  inject,
  input,
  viewChild,
} from '@angular/core';
import {
  Chart,
  type ChartConfiguration,
  type ChartDataset,
  type ChartType,
  type Plugin,
  registerables,
} from 'chart.js';
import type { PayloadGrafico } from '../models/api.model';
import { TemaService } from '../services/tema.service';
import { formatarEixo, formatarRotulo, formatarValor } from '../util/formato';

Chart.register(...registerables);

/** Cromo (grade, eixo, tinta) por tema — espelha src/viz/palette.ts do back-end. */
const CROMO = {
  light: { tinta: '#0b0b0b', tintaSecundaria: '#52514e', grade: '#e1e0d9', superficie: '#fcfcfb' },
  dark: { tinta: '#ffffff', tintaSecundaria: '#c3c2b7', grade: '#2c2c2a', superficie: '#1a1a19' },
} as const;

/**
 * Renderiza os tipos cartesianos do payload (linha, area e as quatro barras).
 * `indicador` e `tabela` tem componentes proprios — nao passam por aqui.
 *
 * O componente nao decide design: tipo, cores, legenda e rotulos ja vem
 * resolvidos do back-end. Ele so traduz o payload para o Chart.js.
 */
@Component({
  selector: 'app-grafico-canvas',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="moldura"><canvas #tela></canvas></div>`,
  styles: [
    `
      .moldura {
        position: relative;
        /* O canvas do Chart.js precisa de um pai com altura definida, senao
           entra em loop de redimensionamento. */
        height: 340px;
        width: 100%;
      }
    `,
  ],
})
export class GraficoCanvasComponent implements OnDestroy {
  readonly payload = input.required<PayloadGrafico>();

  private readonly tela = viewChild.required<ElementRef<HTMLCanvasElement>>('tela');
  private readonly temaService = inject(TemaService);
  private grafico?: Chart;

  constructor() {
    // Redesenha quando o payload muda OU quando o tema muda — as cores das
    // series vem em pares light/dark e precisam ser reescolhidas.
    effect(() => {
      const payload = this.payload();
      const tema = this.temaService.tema();
      this.grafico?.destroy();
      this.grafico = new Chart(this.tela().nativeElement, montarConfig(payload, tema));
    });
  }

  ngOnDestroy(): void {
    this.grafico?.destroy();
  }
}

function montarConfig(payload: PayloadGrafico, tema: 'light' | 'dark'): ChartConfiguration {
  const cromo = CROMO[tema];
  const horizontal = payload.tipo === 'barra_horizontal';
  const empilhado = payload.tipo === 'barra_empilhada';
  const temporal = payload.tipo === 'linha' || payload.tipo === 'area';
  const tipoChartJs: ChartType = temporal ? 'line' : 'bar';

  const datasets: ChartDataset[] = payload.datasets.map((serie) => {
    const cor = serie.cor[tema];

    if (temporal) {
      return {
        type: 'line',
        label: serie.nome,
        data: serie.valores,
        borderColor: cor,
        // Area: mesmo matiz translucido, para o preenchimento nao competir
        // com a linha. Linha pura nao tem preenchimento.
        backgroundColor: payload.tipo === 'area' ? comAlfa(cor, 0.18) : cor,
        fill: payload.tipo === 'area' ? 'origin' : false,
        borderWidth: 2, // marca fina
        pointRadius: 0,
        pointHoverRadius: 5,
        pointHitRadius: 12, // alvo de hover maior que a marca
        tension: 0.3,
      } satisfies ChartDataset<'line'>;
    }

    return {
      type: 'bar',
      label: serie.nome,
      data: serie.valores,
      backgroundColor: cor,
      borderRadius: 4, // ponta arredondada, base ancorada na linha zero
      borderSkipped: false,
      // Anel de 2px na cor da superficie separa segmentos empilhados sem
      // introduzir uma cor nova.
      borderColor: cromo.superficie,
      borderWidth: empilhado ? 2 : 0,
      maxBarThickness: 48,
    } satisfies ChartDataset<'bar'>;
  });

  const formatoPrincipal = payload.datasets[0]?.formato ?? 'decimal';

  const eixoValor = {
    stacked: empilhado,
    grid: { color: cromo.grade, drawTicks: false },
    border: { display: false },
    ticks: {
      color: cromo.tintaSecundaria,
      padding: 8,
      callback: (v: string | number) => formatarEixo(Number(v), formatoPrincipal),
    },
    title: tituloEixo(horizontal ? payload.eixo.x : payload.eixo.y, cromo.tintaSecundaria),
  };

  const eixoCategoria = {
    stacked: empilhado,
    grid: { display: false },
    border: { color: cromo.grade },
    ticks: { color: cromo.tintaSecundaria, autoSkip: true, maxRotation: 0 },
    title: tituloEixo(horizontal ? payload.eixo.y : payload.eixo.x, cromo.tintaSecundaria),
  };

  return {
    type: tipoChartJs,
    data: { labels: payload.labels.map(formatarRotulo), datasets },
    plugins: [pluginRotulosDiretos(payload, tema)],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: horizontal ? 'y' : 'x',
      // Em serie temporal, passar o mouse em qualquer x mostra todas as series
      // de uma vez (equivalente ao crosshair).
      interaction: { mode: temporal ? 'index' : 'nearest', intersect: !temporal },
      layout: { padding: { top: 8, right: horizontal ? 56 : 12 } },
      scales: horizontal ? { x: eixoValor, y: eixoCategoria } : { x: eixoCategoria, y: eixoValor },
      plugins: {
        legend: {
          // Regra do back-end: legenda a partir de 2 series; uma serie so e
          // nomeada pelo titulo.
          display: payload.legenda,
          position: 'bottom',
          align: 'start',
          labels: {
            color: cromo.tinta, // texto usa tinta, nunca a cor da serie
            usePointStyle: true,
            pointStyle: 'rectRounded',
            boxWidth: 10,
            boxHeight: 10,
            padding: 16,
          },
        },
        tooltip: {
          backgroundColor: cromo.superficie,
          titleColor: cromo.tinta,
          bodyColor: cromo.tintaSecundaria,
          borderColor: cromo.grade,
          borderWidth: 1,
          padding: 12,
          cornerRadius: 8,
          usePointStyle: true,
          callbacks: {
            label: (ctx) => {
              const formato = payload.datasets[ctx.datasetIndex]?.formato ?? 'decimal';
              const valor = ctx.parsed[horizontal ? 'x' : 'y'] as number | null;
              return ` ${ctx.dataset.label}: ${formatarValor(valor, formato)}`;
            },
          },
        },
      },
    },
  };
}

/**
 * Rotulo direto: quando `rotulosDiretos` vem true (ate 4 series), a identidade
 * nao fica so na legenda.
 *
 *  - barra de serie unica: o valor no fim de cada barra;
 *  - linha/area: o nome da serie ao lado do ultimo ponto.
 *
 * Barras de multiplas series ficam de fora de proposito — um numero por
 * segmento vira ruido; ali a legenda + tooltip carregam.
 */
function pluginRotulosDiretos(payload: PayloadGrafico, tema: 'light' | 'dark'): Plugin {
  const cromo = CROMO[tema];
  const temporal = payload.tipo === 'linha' || payload.tipo === 'area';
  const barraSimples =
    !temporal && payload.datasets.length === 1 && payload.tipo !== 'barra_empilhada';
  const ativo = payload.rotulosDiretos && (temporal || barraSimples);

  return {
    id: 'rotulos-diretos',
    afterDatasetsDraw(chart) {
      if (!ativo) return;
      const { ctx } = chart;
      ctx.save();
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillStyle = cromo.tintaSecundaria; // tinta, nunca a cor da serie

      chart.data.datasets.forEach((_, i) => {
        const meta = chart.getDatasetMeta(i);
        if (meta.hidden) return;
        const serie = payload.datasets[i];
        if (!serie) return;

        if (temporal) {
          // Um rotulo por serie, no ultimo ponto com valor.
          for (let p = meta.data.length - 1; p >= 0; p--) {
            if (serie.valores[p] === null || serie.valores[p] === undefined) continue;
            const ponto = meta.data[p];
            ctx.textAlign = 'right';
            ctx.textBaseline = 'bottom';
            ctx.fillText(serie.nome, ponto.x, ponto.y - 8);
            break;
          }
          return;
        }

        // Barra: o valor formatado na ponta.
        meta.data.forEach((barra, p) => {
          const valor = serie.valores[p];
          if (valor === null || valor === undefined) return;
          const texto = formatarEixo(valor, serie.formato);
          if (payload.tipo === 'barra_horizontal') {
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(texto, barra.x + 8, barra.y);
          } else {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(texto, barra.x, barra.y - 6);
          }
        });
      });

      ctx.restore();
    },
  };
}

function tituloEixo(texto: string | null, cor: string) {
  return texto
    ? { display: true, text: texto, color: cor, padding: { top: 8, bottom: 4 } }
    : { display: false };
}

function comAlfa(hex: string, alfa: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alfa})`;
}
