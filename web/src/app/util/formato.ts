import type { FormatoMetrica } from '../models/api.model';

/**
 * Formatacao pt-BR por formato de metrica. O back-end manda numeros crus e o
 * `formato` da serie; toda a apresentacao acontece aqui, para eixo, tooltip,
 * rotulo e tabela nunca divergirem entre si.
 */
export function formatarValor(valor: number | null, formato: FormatoMetrica): string {
  if (valor === null || Number.isNaN(valor)) return '—';

  switch (formato) {
    case 'moeda':
      return valor.toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
        maximumFractionDigits: Math.abs(valor) >= 1000 ? 0 : 2,
      });
    case 'percentual':
      return `${valor.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
    case 'inteiro':
      return valor.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
    case 'decimal':
      return valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  }
}

/**
 * Versao curta para marcas de eixo, onde o rotulo por extenso nao cabe:
 * 5.200.000 -> "5,2 mi". Sem simbolo de moeda — o titulo do eixo ja diz qual e.
 */
export function formatarEixo(valor: number, formato: FormatoMetrica): string {
  if (formato === 'percentual') return `${valor.toLocaleString('pt-BR')}%`;

  const abs = Math.abs(valor);
  if (abs >= 1_000_000_000) return `${(valor / 1_000_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} bi`;
  if (abs >= 1_000_000) return `${(valor / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  if (abs >= 1_000) return `${(valor / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}

/** Rotulos como `2025-01-01` ou `ecommerce` ficam legiveis no eixo. */
export function formatarRotulo(rotulo: string): string {
  const data = /^(\d{4})-(\d{2})-(\d{2})/.exec(rotulo);
  if (data) {
    const [, ano, mes, dia] = data;
    return `${dia}/${mes}/${ano}`;
  }
  return rotulo.replace(/_/g, ' ');
}
