import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { PayloadGrafico } from '../models/api.model';

/**
 * A tabela que todo payload carrega — alternativa acessivel ao canal de cor.
 * Tambem e a forma principal quando o back-end escolhe `tipo: "tabela"`
 * (classes demais para a cor separar).
 */
@Component({
  selector: 'app-tabela-dados',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rolagem">
      <table>
        <thead>
          <tr>
            @for (coluna of payload().tabela.colunas; track coluna) {
              <th scope="col">{{ coluna }}</th>
            }
          </tr>
        </thead>
        <tbody>
          @for (linha of payload().tabela.linhas; track $index) {
            <tr>
              @for (celula of linha; track $index) {
                <td [class.numerica]="ehNumero(celula)">{{ exibir(celula) }}</td>
              }
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styles: [
    `
      /* Tabela larga rola dentro do proprio container — a pagina nunca rola na horizontal. */
      .rolagem {
        overflow-x: auto;
        max-height: 420px;
        overflow-y: auto;
        border: 1px solid var(--grade);
        border-radius: 12px;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.875rem;
      }
      th,
      td {
        padding: 8px 12px;
        text-align: left;
        border-bottom: 1px solid var(--grade);
        white-space: nowrap;
      }
      th {
        position: sticky;
        top: 0;
        background: var(--superficie-elevada);
        color: var(--tinta-secundaria);
        font-weight: 600;
        font-size: 0.75rem;
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }
      tbody tr:last-child td {
        border-bottom: none;
      }
      .numerica {
        text-align: right;
        font-variant-numeric: tabular-nums;
      }
    `,
  ],
})
export class TabelaDadosComponent {
  readonly payload = input.required<PayloadGrafico>();

  ehNumero(celula: string | number | null): boolean {
    return typeof celula === 'number';
  }

  /**
   * Sem formato por coluna no payload da tabela, numeros saem com separador
   * pt-BR e ate 2 casas — nunca com simbolo de moeda inventado.
   */
  exibir(celula: string | number | null): string {
    if (celula === null) return '—';
    if (typeof celula === 'number') {
      return celula.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    }
    return celula;
  }
}
