import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import type { PayloadGrafico } from '../models/api.model';
import { GraficoCanvasComponent } from './grafico-canvas.component';
import { IndicadorComponent } from './indicador.component';
import { TabelaDadosComponent } from './tabela-dados.component';

/**
 * Um cartao de visualizacao: titulo, a forma escolhida pelo back-end, as notas
 * e o botao que troca para a tabela.
 *
 * Este e o unico lugar que faz o despacho por `tipo`. Trocar de biblioteca de
 * grafico significa mexer em GraficoCanvasComponent, nao aqui.
 */
@Component({
  selector: 'app-painel-grafico',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [GraficoCanvasComponent, IndicadorComponent, TabelaDadosComponent],
  template: `
    <figure class="cartao">
      <figcaption class="cabecalho">
        <h3>{{ payload().titulo }}</h3>
        @if (podeAlternar()) {
          <button
            type="button"
            class="alternar"
            [attr.aria-pressed]="verTabela()"
            (click)="verTabela.set(!verTabela())"
          >
            {{ verTabela() ? 'Ver gráfico' : 'Ver tabela' }}
          </button>
        }
      </figcaption>

      @if (verTabela() || payload().tipo === 'tabela') {
        <app-tabela-dados [payload]="payload()" />
      } @else if (payload().tipo === 'indicador') {
        <app-indicador [payload]="payload()" />
      } @else {
        <app-grafico-canvas [payload]="payload()" />
      }

      @if (payload().notas.length) {
        <ul class="notas">
          @for (nota of payload().notas; track nota) {
            <li>{{ nota }}</li>
          }
        </ul>
      }
    </figure>
  `,
  styles: [
    `
      .cartao {
        margin: 0;
        padding: 16px;
        border: 1px solid var(--grade);
        border-radius: 16px;
        background: var(--superficie-elevada);
      }
      .cabecalho {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 12px;
      }
      h3 {
        margin: 0;
        font-size: 0.9375rem;
        font-weight: 600;
        color: var(--tinta);
      }
      .alternar {
        flex: none;
        padding: 4px 10px;
        font-size: 0.75rem;
        color: var(--tinta-secundaria);
        background: transparent;
        border: 1px solid var(--grade);
        border-radius: 999px;
        cursor: pointer;
      }
      .alternar:hover {
        color: var(--tinta);
        border-color: var(--eixo);
      }
      .notas {
        margin: 12px 0 0;
        padding-left: 18px;
        font-size: 0.75rem;
        line-height: 1.5;
        color: var(--tinta-suave);
      }
    `,
  ],
})
export class PainelGraficoComponent {
  readonly payload = input.required<PayloadGrafico>();

  readonly verTabela = signal(false);

  /** Quando o tipo ja e `tabela`, nao ha para onde alternar. */
  readonly podeAlternar = computed(() => this.payload().tipo !== 'tabela');
}
