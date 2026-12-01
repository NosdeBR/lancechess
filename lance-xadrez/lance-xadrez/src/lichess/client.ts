import type {
  Account,
  AccountEvent,
  GameStreamEvent,
  SeekParams,
} from '../types';

const BASE = 'https://lichess.org';
const TOKEN_KEY = 'lance.lichess.token';

export class LichessError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'LichessError';
  }
}

export const isAbort = (e: unknown): boolean =>
  (e instanceof DOMException && e.name === 'AbortError') ||
  (e instanceof Error && e.name === 'AbortError');

export const tokenStore = {
  get(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(token: string): void {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {
      /* armazenamento indisponível: o token vale só para esta sessão */
    }
  },
  clear(): void {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* noop */
    }
  },
};

async function readError(res: Response): Promise<string> {
  const text = await res.text().catch(() => '');
  try {
    const json = JSON.parse(text) as { error?: string };
    if (json.error) return json.error;
  } catch {
    /* corpo não é JSON */
  }
  return text || res.statusText || `HTTP ${res.status}`;
}

/**
 * Lê um corpo NDJSON de forma incremental (fetch + ReadableStream).
 * Linhas vazias são keep-alives do Lichess e são ignoradas.
 */
async function readNdjson<T>(res: Response, onMessage: (msg: T) => void): Promise<void> {
  if (!res.body) throw new Error('Resposta sem corpo de stream.');
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';

  const flushLine = (raw: string): void => {
    const line = raw.trim();
    if (!line) return;
    try {
      onMessage(JSON.parse(line) as T);
    } catch (err) {
      console.warn('Linha NDJSON inválida ignorada:', line, err);
    }
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let idx: number;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      flushLine(buffer.slice(0, idx));
      buffer = buffer.slice(idx + 1);
    }
  }
  flushLine(buffer);
}

export class LichessClient {
  constructor(private readonly token: string) {}

  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${this.token}`);
    const res = await fetch(BASE + path, { ...init, headers });
    if (!res.ok) throw new LichessError(res.status, await readError(res));
    return res;
  }

  async account(): Promise<Account> {
    const res = await this.request('/api/account');
    return (await res.json()) as Account;
  }

  /**
   * POST /api/board/seek — somente xadrez padrão (variant=standard fixo).
   * O Lichess mantém a requisição aberta até o seek ser pareado; abortar o
   * `signal` fecha a conexão e, com isso, cancela a busca.
   */
  async seek(params: SeekParams, signal: AbortSignal): Promise<void> {
    const body = new URLSearchParams({
      rated: String(params.rated),
      time: String(params.minutes),
      increment: String(params.increment),
      variant: 'standard',
      color: 'random',
    });
    if (params.ratingRange) body.set('ratingRange', params.ratingRange);

    const res = await this.request('/api/board/seek', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal,
    });

    // Consome o corpo (keep-alives) até o servidor encerrar, o que ocorre no pareamento.
    const reader = res.body?.getReader();
    if (!reader) return;
    for (;;) {
      const { done } = await reader.read();
      if (done) return;
    }
  }

  /** GET /api/stream/event — eventos da conta (gameStart, gameFinish, ...). */
  async streamEvents(onEvent: (e: AccountEvent) => void, signal: AbortSignal): Promise<void> {
    const res = await this.request('/api/stream/event', { signal });
    await readNdjson<AccountEvent>(res, onEvent);
  }

  /** GET /api/board/game/stream/{gameId} — gameFull, gameState, chatLine... */
  async streamGame(
    gameId: string,
    onEvent: (e: GameStreamEvent) => void,
    signal: AbortSignal,
  ): Promise<void> {
    const res = await this.request(`/api/board/game/stream/${encodeURIComponent(gameId)}`, { signal });
    await readNdjson<GameStreamEvent>(res, onEvent);
  }

  /** POST /api/board/game/{gameId}/move/{move} — lance em UCI (ex.: e2e4, e7e8q). */
  async move(gameId: string, uci: string): Promise<void> {
    await this.request(
      `/api/board/game/${encodeURIComponent(gameId)}/move/${encodeURIComponent(uci)}`,
      { method: 'POST' },
    );
  }

  async resign(gameId: string): Promise<void> {
    await this.request(`/api/board/game/${encodeURIComponent(gameId)}/resign`, { method: 'POST' });
  }

  async abort(gameId: string): Promise<void> {
    await this.request(`/api/board/game/${encodeURIComponent(gameId)}/abort`, { method: 'POST' });
  }

  /** `yes` oferece/aceita empate; `no` recusa/cancela. */
  async draw(gameId: string, answer: 'yes' | 'no'): Promise<void> {
    await this.request(`/api/board/game/${encodeURIComponent(gameId)}/draw/${answer}`, {
      method: 'POST',
    });
  }
}
