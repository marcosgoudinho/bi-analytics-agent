import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { marked } from 'marked';

/**
 * Renderiza a resposta do agente, que vem em Markdown (negrito, listas e —
 * com frequencia — uma tabela de apoio ao grafico).
 *
 * Seguranca: o HTML vai por `[innerHTML]` SEM bypassSecurityTrust*, entao o
 * sanitizador do Angular remove script, iframe e handlers inline. O texto vem
 * de um LLM, ou seja, e conteudo nao confiavel — nunca marcar como seguro.
 */
@Component({
  selector: 'app-markdown',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="md" [innerHTML]="html()"></div>`,
  styles: [
    `
      .md {
        font-size: 0.9375rem;
        line-height: 1.65;
        color: var(--tinta);
      }
      .md :first-child {
        margin-top: 0;
      }
      .md :last-child {
        margin-bottom: 0;
      }
      .md p {
        margin: 0 0 10px;
      }
      .md ul,
      .md ol {
        margin: 0 0 10px;
        padding-left: 20px;
      }
      .md li {
        margin-bottom: 2px;
      }
      .md strong {
        font-weight: 650;
      }
      .md code {
        padding: 1px 5px;
        font-size: 0.875em;
        background: var(--acento-suave);
        border-radius: 4px;
      }
      .md h1,
      .md h2,
      .md h3 {
        margin: 16px 0 8px;
        font-size: 0.9375rem;
        font-weight: 650;
      }
      /* Tabela larga rola dentro do bloco — a conversa nunca rola na horizontal. */
      .md :is(table) {
        display: block;
        overflow-x: auto;
        width: max-content;
        max-width: 100%;
        border-collapse: collapse;
        margin: 0 0 10px;
        font-size: 0.875rem;
      }
      .md th,
      .md td {
        padding: 6px 12px;
        text-align: left;
        border-bottom: 1px solid var(--grade);
        white-space: nowrap;
      }
      .md th {
        color: var(--tinta-secundaria);
        font-size: 0.75rem;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }
      .md blockquote {
        margin: 0 0 10px;
        padding-left: 12px;
        border-left: 2px solid var(--grade);
        color: var(--tinta-secundaria);
      }
    `,
  ],
})
export class MarkdownComponent {
  readonly texto = input.required<string>();

  readonly html = computed(() =>
    // `async: false` garante string em vez de Promise; sem plugins assincronos
    // carregados isso e sempre verdade.
    marked.parse(this.texto(), { async: false, gfm: true, breaks: true }),
  );
}
