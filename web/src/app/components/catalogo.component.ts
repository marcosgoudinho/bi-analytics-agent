import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { ApiService } from '../services/api.service';
import type { Catalogo } from '../models/api.model';

/** Perguntas de partida — todas respondiveis com o vocabulario do catalogo. */
const SUGESTOES = [
  'Qual o faturamento por canal em 2025?',
  'Mostre a evolução mensal do faturamento líquido',
  'Quais as 10 subcategorias com maior margem bruta?',
  'Qual a taxa de devolução por categoria?',
  'Compare ticket médio por segmento de cliente',
  'Quantos produtos estão em ruptura por centro de distribuição?',
];

/**
 * Painel lateral: o vocabulario que o agente aceita.
 *
 * Existe porque o agente so entende metricas e dimensoes do catalogo — mostrar
 * essa lista evita que o usuario pergunte por algo que sera recusado.
 */
@Component({
  selector: 'app-catalogo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside class="painel">
      <section>
        <h2>Comece por aqui</h2>
        <div class="sugestoes">
          @for (s of sugestoes; track s) {
            <button type="button" (click)="perguntar.emit(s)">{{ s }}</button>
          }
        </div>
      </section>

      @if (catalogo(); as c) {
        <section>
          <h2>Métricas <span class="contagem">{{ c.metricas.length }}</span></h2>
          <ul class="vocabulario">
            @for (m of c.metricas; track m.nome) {
              <li [title]="m.descricao">
                <code>{{ m.nome }}</code>
                <span class="tipo">{{ m.formato }}</span>
              </li>
            }
          </ul>
        </section>

        <section>
          <h2>Dimensões <span class="contagem">{{ c.dimensoes.length }}</span></h2>
          <ul class="vocabulario">
            @for (d of c.dimensoes; track d.nome) {
              <li [title]="d.descricao">
                <code>{{ d.nome }}</code>
                <span class="tipo">{{ d.tipo }}</span>
              </li>
            }
          </ul>
        </section>
      } @else if (erro()) {
        <p class="erro">{{ erro() }}</p>
      } @else {
        <p class="carregando">Carregando catálogo…</p>
      }
    </aside>
  `,
  styles: [
    `
      .painel {
        display: flex;
        flex-direction: column;
        gap: 28px;
        padding: 20px;
        height: 100%;
        overflow-y: auto;
      }
      h2 {
        display: flex;
        align-items: center;
        gap: 6px;
        margin: 0 0 10px;
        font-size: 0.6875rem;
        font-weight: 600;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--tinta-suave);
      }
      .contagem {
        padding: 1px 6px;
        border-radius: 999px;
        background: var(--grade);
        color: var(--tinta-secundaria);
        letter-spacing: 0;
      }
      .sugestoes {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .sugestoes button {
        padding: 10px 12px;
        text-align: left;
        font-size: 0.8125rem;
        line-height: 1.4;
        color: var(--tinta-secundaria);
        background: var(--superficie-elevada);
        border: 1px solid var(--grade);
        border-radius: 10px;
        cursor: pointer;
      }
      .sugestoes button:hover {
        color: var(--tinta);
        border-color: var(--acento);
      }
      .vocabulario {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .vocabulario li {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 3px 0;
      }
      code {
        font-size: 0.75rem;
        color: var(--tinta-secundaria);
      }
      .tipo {
        font-size: 0.6875rem;
        color: var(--tinta-suave);
      }
      .erro {
        font-size: 0.8125rem;
        color: var(--perigo);
      }
      .carregando {
        font-size: 0.8125rem;
        color: var(--tinta-suave);
      }
    `,
  ],
})
export class CatalogoComponent {
  /** Clique numa sugestao: o shell preenche o campo e envia. */
  readonly perguntar = output<string>();

  readonly sugestoes = SUGESTOES;
  readonly catalogo = signal<Catalogo | null>(null);
  readonly erro = signal<string | null>(null);

  constructor() {
    inject(ApiService)
      .catalogo()
      .subscribe({
        next: (c) => this.catalogo.set(c),
        error: (e: Error) => this.erro.set(e.message),
      });
  }
}
