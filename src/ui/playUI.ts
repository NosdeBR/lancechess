import { categoryOf, CATEGORY_LABEL, TIME_CONTROLS, type TimeControl } from '../config';
import type { Prefs } from '../prefs';
import type { SeekParams } from '../types';
import { $, toast } from '../util';

export interface PlayHandlers {
  onConnect(token: string): void;
  onLogout(): void;
  onPlay(params: SeekParams, label: string): void;
  onCancelSeek(): void;
  onPrefsChange(prefs: Prefs): void;
}

/** Painel esquerdo: conexão, matchmaking (somente xadrez padrão) e aparência. */
export class PlayUI {
  private selected: TimeControl;
  private rated: boolean;
  private seeking = false;
  private busy = false;

  private readonly authCard = $('auth-card');
  private readonly seekCard = $('seek-card');
  private readonly accountLabel = $('account-label');
  private readonly logoutBtn = $<HTMLButtonElement>('logout-btn');
  private readonly playBtn = $<HTMLButtonElement>('play-btn');
  private readonly cancelBtn = $<HTMLButtonElement>('cancel-seek-btn');
  private readonly statusEl = $('seek-status');
  private readonly minInput = $<HTMLInputElement>('rating-min');
  private readonly maxInput = $<HTMLInputElement>('rating-max');
  private readonly boardSelect = $<HTMLSelectElement>('board-theme');
  private readonly pieceSelect = $<HTMLSelectElement>('piece-set');

  constructor(
    private prefs: Prefs,
    private readonly h: PlayHandlers,
  ) {
    this.selected = TIME_CONTROLS.find((t) => t.id === prefs.timeControl) ?? TIME_CONTROLS[0]!;
    this.rated = prefs.rated;

    this.buildTimeGrid();
    this.bindRatedToggle();

    this.minInput.value = prefs.ratingMin;
    this.maxInput.value = prefs.ratingMax;
    for (const input of [this.minInput, this.maxInput]) {
      input.addEventListener('change', () => this.persist());
    }

    this.boardSelect.value = prefs.boardTheme;
    this.pieceSelect.value = prefs.pieceSet;
    for (const select of [this.boardSelect, this.pieceSelect]) {
      select.addEventListener('change', () => this.persist());
    }

    $<HTMLFormElement>('auth-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const input = $<HTMLInputElement>('token-input');
      const token = input.value.trim();
      if (token) this.h.onConnect(token);
      input.value = '';
    });
    this.logoutBtn.addEventListener('click', () => this.h.onLogout());
    this.playBtn.addEventListener('click', () => this.play());
    this.cancelBtn.addEventListener('click', () => this.h.onCancelSeek());
  }

  showAuth(): void {
    this.authCard.hidden = false;
    this.seekCard.hidden = true;
    this.logoutBtn.hidden = true;
    this.accountLabel.textContent = 'Desconectado';
  }

  showConnected(username: string): void {
    this.authCard.hidden = true;
    this.seekCard.hidden = false;
    this.logoutBtn.hidden = false;
    this.accountLabel.textContent = username;
    this.refresh();
  }

  setSeeking(seeking: boolean, text = ''): void {
    this.seeking = seeking;
    this.statusEl.textContent = seeking ? text : '';
    this.refresh();
  }

  /** `true` enquanto há uma partida em andamento. */
  setBusy(busy: boolean): void {
    this.busy = busy;
    this.statusEl.textContent = busy ? 'Partida em andamento.' : '';
    this.refresh();
  }

  // ---------------------------------------------------------------- internos

  private refresh(): void {
    this.playBtn.disabled = this.seeking || this.busy;
    this.playBtn.hidden = this.seeking;
    this.cancelBtn.hidden = !this.seeking;
  }

  private buildTimeGrid(): void {
    const grid = $('time-grid');
    grid.replaceChildren();
    for (const tc of TIME_CONTROLS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'time-option';
      btn.dataset.id = tc.id;
      btn.setAttribute('role', 'radio');

      const main = document.createElement('strong');
      main.textContent = tc.id;
      const sub = document.createElement('span');
      sub.textContent = CATEGORY_LABEL[categoryOf(tc.minutes, tc.increment)];
      btn.append(main, sub);

      btn.addEventListener('click', () => {
        this.selected = tc;
        this.markSelected();
        this.persist();
      });
      grid.append(btn);
    }
    this.markSelected();
  }

  private markSelected(): void {
    for (const btn of $('time-grid').querySelectorAll<HTMLButtonElement>('.time-option')) {
      const on = btn.dataset.id === this.selected.id;
      btn.classList.toggle('selected', on);
      btn.setAttribute('aria-checked', String(on));
    }
  }

  private bindRatedToggle(): void {
    const buttons = $('rated-toggle').querySelectorAll<HTMLButtonElement>('button');
    const mark = (): void => {
      for (const b of buttons) {
        const on = (b.dataset.rated === 'true') === this.rated;
        b.classList.toggle('selected', on);
        b.setAttribute('aria-checked', String(on));
      }
    };
    for (const b of buttons) {
      b.addEventListener('click', () => {
        this.rated = b.dataset.rated === 'true';
        mark();
        this.persist();
      });
    }
    mark();
  }

  private persist(): void {
    this.prefs = {
      timeControl: this.selected.id,
      rated: this.rated,
      ratingMin: this.minInput.value,
      ratingMax: this.maxInput.value,
      boardTheme: this.boardSelect.value as Prefs['boardTheme'],
      pieceSet: this.pieceSelect.value as Prefs['pieceSet'],
    };
    this.h.onPrefsChange(this.prefs);
  }

  private play(): void {
    const min = this.minInput.value.trim();
    const max = this.maxInput.value.trim();
    let ratingRange: string | undefined;

    if (min || max) {
      const lo = min ? Number(min) : 0;
      const hi = max ? Number(max) : 4000;
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo > hi) {
        toast('Faixa de rating inválida: o mínimo deve ser menor ou igual ao máximo.');
        return;
      }
      ratingRange = `${lo}-${hi}`;
    }

    const { minutes, increment, id } = this.selected;
    const label = `${id} ${CATEGORY_LABEL[categoryOf(minutes, increment)]} · ${this.rated ? 'ranqueada' : 'casual'}`;
    this.h.onPlay({ minutes, increment, rated: this.rated, ratingRange }, label);
  }
}
