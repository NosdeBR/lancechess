import './styles/index.css';

import { GameSession } from './game/session';
import { isAbort, LichessClient, LichessError, tokenStore } from './lichess/client';
import { applyAppearance, loadPrefs, savePrefs } from './prefs';
import type { Account, AccountEvent, SeekParams } from './types';
import { BoardView } from './ui/board';
import { GameUI } from './ui/gameUI';
import { PlayUI } from './ui/playUI';
import { $, errorMessage, sleep, toast } from './util';

const prefs = loadPrefs();
applyAppearance(prefs);

let client: LichessClient | null = null;
let me: Account | null = null;
let session: GameSession | null = null;
let seekCtl: AbortController | null = null;
let eventsCtl: AbortController | null = null;

const gameUI = new GameUI();

// O tabuleiro delega ao `session` corrente; sem partida ativa, ignora os eventos.
const board = new BoardView($('board'), $('promotion'), {
  onMove: (orig, dest, meta) => session?.handleBoardMove(orig, dest, meta),
  onPremoveSet: (orig, dest) => gameUI.setPremoveHint(`Premove: ${orig} → ${dest}`),
  onPremoveUnset: () => gameUI.setPremoveHint(null),
});

const play = new PlayUI(prefs, {
  onConnect: (token) => void connect(token),
  onLogout: logout,
  onPlay: (params, label) => void startSeek(params, label),
  onCancelSeek: () => seekCtl?.abort(),
  onPrefsChange: (p) => {
    savePrefs(p);
    applyAppearance(p);
  },
});

gameUI.reset();
play.showAuth();

// ---------------------------------------------------------------- conexão

async function connect(token: string): Promise<void> {
  try {
    const c = new LichessClient(token);
    const account = await c.account();
    client = c;
    me = account;
    tokenStore.set(token);
    play.showConnected(account.username);

    eventsCtl?.abort();
    eventsCtl = new AbortController();
    void runEventStream(c, eventsCtl.signal);
  } catch (e) {
    tokenStore.clear();
    play.showAuth();
    toast(
      e instanceof LichessError && e.status === 401
        ? 'Token inválido ou sem o escopo board:play.'
        : `Falha ao conectar: ${errorMessage(e)}`,
    );
  }
}

function logout(): void {
  seekCtl?.abort();
  eventsCtl?.abort();
  session?.dispose();
  session = null;
  client = null;
  me = null;
  tokenStore.clear();
  board.freeze();
  gameUI.reset();
  play.showAuth();
}

/** Stream de eventos da conta: entrega o `gameStart` (inclui partidas já em andamento ao reconectar). */
async function runEventStream(c: LichessClient, signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    try {
      await c.streamEvents(onAccountEvent, signal);
    } catch (e) {
      if (isAbort(e)) return;
      if (e instanceof LichessError && e.status === 401) {
        toast('Sessão do Lichess expirada. Conecte novamente.');
        logout();
        return;
      }
    }
    await sleep(2000, signal);
  }
}

function onAccountEvent(e: AccountEvent): void {
  if (e.type !== 'gameStart') return;
  const id = e.game.gameId ?? e.game.id;
  if (id) startGame(id);
}

// ---------------------------------------------------------------- matchmaking

async function startSeek(params: SeekParams, label: string): Promise<void> {
  if (!client || seekCtl || (session && !session.ended)) return;

  const ctl = new AbortController();
  seekCtl = ctl;
  play.setSeeking(true, `Buscando oponente (${label})…`);
  try {
    // A requisição fica aberta até o pareamento; o `gameStart` chega pelo stream de eventos.
    await client.seek(params, ctl.signal);
  } catch (e) {
    if (!isAbort(e)) toast(`Não foi possível buscar partida: ${errorMessage(e)}`);
  } finally {
    seekCtl = null;
    play.setSeeking(false);
  }
}

function startGame(gameId: string): void {
  if (!client || !me) return;
  if (session?.gameId === gameId && !session.ended) return;

  seekCtl?.abort();
  session?.dispose();

  gameUI.reset();
  const current = new GameSession(gameId, {
    client,
    me,
    board,
    ui: gameUI,
    onEnd: () => {
      if (session === current) play.setBusy(false);
    },
  });
  session = current;
  play.setBusy(true);
  void current.run();
}

// ---------------------------------------------------------------- inicialização

const saved = tokenStore.get();
if (saved) void connect(saved);
