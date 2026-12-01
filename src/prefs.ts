import { BOARD_THEMES, PIECE_SETS, type BoardTheme, type PieceSet } from './config';

export interface Prefs {
  timeControl: string;
  rated: boolean;
  ratingMin: string;
  ratingMax: string;
  boardTheme: BoardTheme;
  pieceSet: PieceSet;
}

const KEY = 'lance.prefs';

const DEFAULTS: Prefs = {
  timeControl: '5+0',
  rated: false,
  ratingMin: '',
  ratingMax: '',
  boardTheme: 'slate',
  pieceSet: 'cburnett',
};

export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<Prefs>;
    const merged: Prefs = { ...DEFAULTS, ...parsed };
    if (!BOARD_THEMES.includes(merged.boardTheme)) merged.boardTheme = DEFAULTS.boardTheme;
    if (!PIECE_SETS.includes(merged.pieceSet)) merged.pieceSet = DEFAULTS.pieceSet;
    return merged;
  } catch {
    return { ...DEFAULTS };
  }
}

export function savePrefs(prefs: Prefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* sem persistência: segue com os valores em memória */
  }
}

export function applyAppearance(prefs: Pick<Prefs, 'boardTheme' | 'pieceSet'>): void {
  document.body.dataset.board = prefs.boardTheme;
  document.body.dataset.pieces = prefs.pieceSet;
}
