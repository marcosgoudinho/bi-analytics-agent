import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CatalogoComponent } from './components/catalogo.component';
import { MarkdownComponent } from './components/markdown.component';
import { PainelGraficoComponent } from './components/painel-grafico.component';
import type { Mensagem, TurnoHistorico } from './models/api.model';
import { ApiService } from './services/api.service';
import { TemaService } from './services/tema.service';

/** Teto do back-end: `historico` aceita no maximo 20 turnos. */
const MAX_TURNOS = 20;

/**
 * Shell da aplicacao: catalogo a esquerda, conversa a direita.
 *
 * O estado da conversa vive aqui e vai inteiro para o back-end a cada
 * pergunta — a API e sem sessao, entao o historico e responsabilidade do
 * cliente.
 */
@Component({
  selector: 'app-root',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, CatalogoComponent, MarkdownComponent, PainelGraficoComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly api = inject(ApiService);
  protected readonly temaService = inject(TemaService);

  private readonly fim = viewChild<ElementRef<HTMLElement>>('fim');
  private readonly campo = viewChild<ElementRef<HTMLTextAreaElement>>('campo');

  protected readonly mensagens = signal<Mensagem[]>([]);
  protected readonly rascunho = signal('');
  protected readonly enviando = signal(false);

  protected enviar(): void {
    const pergunta = this.rascunho().trim();
    if (!pergunta || this.enviando()) return;

    // O historico e montado ANTES de empilhar a pergunta atual — ela vai no
    // campo `pergunta`, nao no historico, ou o agente a veria duas vezes.
    const historico = this.montarHistorico();

    this.mensagens.update((m) => [...m, { papel: 'usuario', texto: pergunta }]);
    this.rascunho.set('');
    this.enviando.set(true);
    this.rolarParaOFim();

    this.api.analisar({ pergunta, historico }).subscribe({
      next: (r) => {
        this.mensagens.update((m) => [
          ...m,
          {
            papel: 'assistente',
            texto: r.resposta,
            graficos: r.graficos ?? [],
            iteracoes: r.iteracoes,
          },
        ]);
        this.finalizar();
      },
      error: (e: Error) => {
        this.mensagens.update((m) => [
          ...m,
          { papel: 'assistente', texto: e.message, erro: true },
        ]);
        this.finalizar();
      },
    });
  }

  /** Sugestao do painel lateral: preenche e dispara na hora. */
  protected usarSugestao(texto: string): void {
    if (this.enviando()) return;
    this.rascunho.set(texto);
    this.enviar();
  }

  /** Enter envia; Shift+Enter quebra linha. */
  protected aoTeclar(evento: KeyboardEvent): void {
    if (evento.key === 'Enter' && !evento.shiftKey) {
      evento.preventDefault();
      this.enviar();
    }
  }

  protected limpar(): void {
    this.mensagens.set([]);
  }

  /**
   * Bolhas de erro ficam de fora: elas nao sao turnos da conversa, sao falhas
   * de transporte — mandar de volta so confundiria o agente.
   */
  private montarHistorico(): TurnoHistorico[] {
    return this.mensagens()
      .filter((m) => !m.erro)
      .map((m) => ({ papel: m.papel, texto: m.texto }))
      .slice(-MAX_TURNOS);
  }

  private finalizar(): void {
    this.enviando.set(false);
    this.rolarParaOFim();
    this.campo()?.nativeElement.focus();
  }

  private rolarParaOFim(): void {
    // Um tick depois, para o elemento novo ja estar no DOM.
    queueMicrotask(() =>
      this.fim()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'end' }),
    );
  }
}
