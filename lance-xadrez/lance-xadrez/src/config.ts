/** Configuração estática. O app só oferece xadrez padrão: não há seletor de variantes. */

export type Category = 'bullet' | 'blitz' | 'rapid' | 'classical';

export interface TimeControl {
  id: string;
  minutes: number;
  increment: number;
}

export const TIME_CONTROLS: readonly TimeControl[] = [
  { id: '1+0', minutes: 1, increment: 0 },
  { id: '2+1', minutes: 2, increment: 1 },
  { id: '3+0', minutes: 3, increment: 0 },
  { id: '3+2', minutes: 3, increment: 2 },
  { id: '5+0', minutes: 5, increment: 0 },
  { id: '5+3', minutes: 5, increment: 3 },
  { id: '10+0', minutes: 10, increment: 0 },
  { id: '15+10', minutes: 15, increment: 10 },
  { id: '30+0', minutes: 30, increment: 0 },
];

/** Mesma regra do Lichess: tempo estimado = inicial + 40 × incremento (segundos). */
export function categoryOf(minutes: number, increment: number): Category {
  const estimated = minutes * 60 + 40 * increment;
  if (estimated < 180) return 'bullet';
  if (estimated < 480) return 'blitz';
  if (estimated < 1500) return 'rapid';
  return 'classical';
}

export const CATEGORY_LABEL: Record<Category, string> = {
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rápida',
  classical: 'Clássica',
};

export const BOARD_THEMES = ['slate', 'graphite', 'brown', 'wood', 'green'] as const;
export const PIECE_SETS = ['cburnett', 'merida', 'alpha'] as const;
export type BoardTheme = (typeof BOARD_THEMES)[number];
export type PieceSet = (typeof PIECE_SETS)[number];
