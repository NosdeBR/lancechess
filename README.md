# Lance Xadrez

Cliente web de xadrez **padrão** (sem variantes) sobre a API oficial do Lichess.
TypeScript + CSS puro, tabuleiro com [Chessground](https://github.com/lichess-org/chessground), regras locais com `chess.js`. Tema grafite com destaque azul.

## Rodar

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # typecheck + build de produção em dist/
```

1. Gere um token pessoal em <https://lichess.org/account/oauth/token/create?scopes[]=board:play&description=Lance+Xadrez> (escopo `board:play`) e cole no app.
2. Escolha controle de tempo, Casual/Ranqueada e (opcional) faixa de rating, e clique em **Jogar**.

O token fica em `localStorage`. Para um app público, troque por OAuth2 PKCE (o `LichessClient` só precisa de um `Bearer`).

## Estrutura

```
src/
  main.ts              composição: conexão, matchmaking, ciclo de vida da partida
  config.ts            controles de tempo, categorias, temas
  types.ts             tipos dos eventos da API
  lichess/client.ts    fetch + NDJSON: seek, stream de eventos, stream da partida, lances UCI
  game/session.ts      uma partida: chess.js (regras) + stream (verdade do servidor) + premove
  ui/board.ts          Chessground, premove, seletor de promoção
  ui/clock.ts          relógios
  ui/gameUI.ts         nomes, lances, status, ações
  ui/playUI.ts         painel de matchmaking e aparência
  styles/              tokens, layout, componentes, board (temas + destaques), pieces
public/pieces/         SVGs das peças (cburnett, merida, alpha)
```

## Como funciona

- **Seek** — `POST /api/board/seek` com `variant=standard` fixo. A requisição fica aberta até o pareamento; **cancelar a busca = abortar o `fetch`**.
- **Início da partida** — `GET /api/stream/event` entrega `gameStart` (também para partidas já em andamento ao recarregar a página).
- **Partida** — `GET /api/board/game/stream/{id}` (`gameFull`, `gameState`); lances em UCI via `POST /api/board/game/{id}/move/{uci}`.
- **Premove** — `premovable.enabled` no Chessground. Quando o stream traz a vez do usuário, a posição é sincronizada (com os destinos legais) e `playPremove()` é chamado; o Chessground dispara o mesmo callback de lance com `meta.premove`, e o lance segue para a API. Promoção em premove vira dama automaticamente.
- **Relógios** — só correm após o primeiro lance de cada lado (regra do Lichess).

## Temas

- Tabuleiro: `body[data-board]` = `slate | graphite | brown | wood | green` (duas variáveis CSS cada, em `styles/board.css`).
- Peças: `body[data-pieces]` = `cburnett | merida | alpha` (`styles/pieces.css`).
- Para adicionar um conjunto: copie os 12 SVGs (`wK.svg`…`bP.svg`) para `public/pieces/<nome>/`, replique o bloco em `pieces.css` e acrescente a opção no `index.html` e em `PIECE_SETS`.

## Licenças

Os SVGs de peças vêm do repositório [lichess-org/lila](https://github.com/lichess-org/lila/tree/master/public/piece) e mantêm as licenças originais de cada conjunto (veja o `COPYING.md` do lila). Confira antes de publicar.
