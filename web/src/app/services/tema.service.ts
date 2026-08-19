import { Injectable, effect, signal } from '@angular/core';

export type Tema = 'light' | 'dark';

const CHAVE = 'bi-tema';

/**
 * Tema claro/escuro em um signal.
 *
 * Existe porque o payload de grafico traz `cor.light` e `cor.dark` separados:
 * os componentes de grafico leem este signal para escolher o par certo e se
 * redesenham sozinhos quando ele muda.
 */
@Injectable({ providedIn: 'root' })
export class TemaService {
  readonly tema = signal<Tema>(temaInicial());

  constructor() {
    // Reflete o tema no <html data-theme>, de onde o CSS le os tokens.
    effect(() => {
      const atual = this.tema();
      document.documentElement.setAttribute('data-theme', atual);
      localStorage.setItem(CHAVE, atual);
    });
  }

  alternar(): void {
    this.tema.update((t) => (t === 'dark' ? 'light' : 'dark'));
  }
}

/** Preferencia salva; na ausencia dela, a do sistema operacional. */
function temaInicial(): Tema {
  const salvo = localStorage.getItem(CHAVE);
  if (salvo === 'light' || salvo === 'dark') return salvo;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
