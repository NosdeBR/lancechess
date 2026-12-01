import type { Side } from '../types';

export function formatClock(ms: number): string {
  const total = Math.max(0, ms);
  if (total < 10_000) {
    const s = Math.floor(total / 1000);
    const tenths = Math.floor((total % 1000) / 100);
    return `0:0${s}.${tenths}`;
  }
  const secs = Math.floor(total / 1000);
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  const ss = String(s).padStart(2, '0');
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  return `${m}:${ss}`;
}

/** Relógios locais: a cada atualização do servidor recalibra, entre elas interpola com performance.now(). */
export class ClockView {
  private times: Record<Side, number> = { white: 0, black: 0 };
  private active: Side | null = null;
  private stamp = 0;
  private timer: number | undefined;

  constructor(private readonly els: Record<Side, HTMLElement>) {}

  set(whiteMs: number, blackMs: number, active: Side | null): void {
    this.times = { white: whiteMs, black: blackMs };
    this.active = active;
    this.stamp = performance.now();
    this.render();
    window.clearInterval(this.timer);
    if (active) this.timer = window.setInterval(() => this.render(), 100);
  }

  /** Para o tique mantendo o último valor calculado. */
  freeze(): void {
    this.times = { white: this.remaining('white'), black: this.remaining('black') };
    this.active = null;
    window.clearInterval(this.timer);
    this.render();
  }

  reset(): void {
    window.clearInterval(this.timer);
    this.active = null;
    for (const side of ['white', 'black'] as const) {
      this.els[side].textContent = '--:--';
      this.els[side].classList.remove('active', 'low');
    }
  }

  private remaining(side: Side): number {
    const elapsed = this.active === side ? performance.now() - this.stamp : 0;
    return Math.max(0, this.times[side] - elapsed);
  }

  private render(): void {
    for (const side of ['white', 'black'] as const) {
      const ms = this.remaining(side);
      const el = this.els[side];
      el.textContent = formatClock(ms);
      el.classList.toggle('active', this.active === side);
      el.classList.toggle('low', ms < 10_000);
    }
  }
}
