# Clue app

The Clue Markets app: a plain-JavaScript front end (`public/`) served by one Node server (`server.mjs`). The product overview, status and screenshots are in the [root README](../README.md).

## Run

```sh
npm install
npm run preview        # http://127.0.0.1:3000 (loopback only)
npm test
npm run lint           # ESLint with the security rules
npm run audit:prod     # known problems in the packages the server runs on
```

Run the tests from this folder: one of them starts `server.mjs` by relative path. The live red-team test (`tests/redteam.live.test.mjs`) runs only when a research key is set and spends a little research credit.

## Layout

| Path | What it is |
| --- | --- |
| `server.mjs` | HTTP server: markets and order proxy, research, takes, rooms, Journal, sharing, sign-in routes |
| `world.mjs` | World prediction markets: markets, categories, positions, unsigned orders, the country check |
| `solana-client.js` | Source of `public/solana.js`: wallet, seal, buy and sell in the browser |
| `solana-take.mjs`, `takes.mjs` | The take and its hash; saved takes, replies, follow, leaderboard |
| `rooms.mjs` | Rooms: duels, game nights and chats from one link; free calls, chat, real trades read off Solana, X posts by link |
| `practice.mjs`, `send.mjs` | Practice accounts with pretend money; checks for sending tokens out of a wallet |
| `auth.mjs`, `wallet-auth.mjs`, `privy-auth.mjs` | Accounts, wallet sign-in, email and Google sign-in through Privy, and the Solana wallet made for email users |
| `journal.mjs`, `memory.mjs` | The Journal: reading the market a forecast is about, comparing, and scoring when it resolves |
| `aispend.mjs`, `budget.mjs` | Free research limits and the daily spending cap; overall hourly budgets |
| `answer-links.mjs`, `origins.mjs` | Removing links the web search did not return; the approved-origin check |
| `public/` | The site: `app.js`, `style.css`, assets, fonts |
| `mcp.mjs` | The MCP server at `/api/mcp`: each tool calls Clue's own routes as the signed-in person |
| `oauth.mjs`, `agent-keys.mjs`, `agent-user.mjs` | Connecting an AI agent by signing in (OAuth 2.1, PKCE, dynamic client registration), the keys it ends up holding, and the in-process marker for agent calls |
| `card-client.js`, `card-server.mjs` | The share card for positions and takes, drawn in the browser and, for agents, on the server |
| `privy-client.jsx` | Source of `public/privy.js`. Rebuild with `npm run build:privy`, `build:solana` and `build:card` |
| `tests/` | Node tests (`node:test`) |

## Deploy

The site and API run on Vercel (`api/index` serves the Node server, `public/` the static files; `vercel.json` holds the rewrites and security headers) with a Neon Postgres database. Settings are listed in the root README. Secrets go in the host's variables, never in the repository.
