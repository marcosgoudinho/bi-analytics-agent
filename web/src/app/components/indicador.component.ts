import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { PayloadGrafico } from '../models/api.model';
import { TemaService } from '../services/tema.service';
import { formatarValor } from '../util/formato';

/**
 * Stat tiles — a forma do payload `indicador`: um numero sem agrupamento, onde
 * um grafico de uma barra so nao comunicaria nada.
 *
 * Varios indicadores viram uma linha de tiles (o back-end sinaliza isso em
 * `notas`), nunca um grafico.
 */
@Component({
  selector: 'app-indicador',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tiles">
      @for (tile of tiles(); track tile.nome) {
        <div class="tile">
          <span class="marca" [style.background]="tile.cor"></span>
          <span class="rotulo">{{ tile.nome }}</span>
          <strong class="numero">{{ tile.valor }}</strong>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .tiles {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
      }
      .tile {
        flex: 1 1 160px;
        display: grid;
        grid-template-columns: auto 1fr;
        gap: 2px 8px;
        padding: 16px;
        border: 1px solid var(--grade);
        border-radius: 12px;
        background: var(--superficie-elevada);
      }
      .marca {
        width: 10px;
        height: 10px;
        border-radius: 3px;
        align-self: center;
      }
      .rotulo {
        font-size: 0.8125rem;
        color: var(--tinta-secundaria);
      }
      /* O numero herda a tinta do tema: a cor da serie fica na marca ao lado. */
      .numero {
        grid-column: 1 / -1;
        font-size: 1.75rem;
        font-variant-numeric: tabular-nums;
        letter-spacing: -0.02em;
        color: var(--tinta);
      }
    `,
  ],
})
export class IndicadorComponent {
  readonly payload = input.required<PayloadGrafico>();
  private readonly temaService = inject(TemaService);

  readonly tiles = computed(() =>
    this.payload().datasets.map((serie) => ({
      nome: serie.nome,
      valor: formatarValor(serie.valores[0] ?? null, serie.formato),
      cor: serie.cor[this.temaService.tema()],
    })),
  );
}
