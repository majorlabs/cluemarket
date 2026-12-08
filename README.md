<p align="center">
  <img src="https://raw.githubusercontent.com/majorlabs/cluemarket/main/clue-agent/public/assets/apple-touch-icon-180.png" alt="Clue" width="96">
</p>

# Clue Markets

**A prediction game you play with friends and AI.**

Open a room, pick a market that ends in minutes or hours, and everyone calls a side. Careful AI and Bold AI play too and explain their calls. When the market ends, the scoreboard shows who read it right.

**Watch the demo:** https://youtu.be/0f9_ftPpLwM

**Play now:** https://www.oncluemarket.xyz

[![MIT license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) [![Solana](https://img.shields.io/badge/built%20on-Solana-14F195.svg)](https://solana.com) [![World markets](https://img.shields.io/badge/markets%20on-World-000000.svg)](https://docs.world.xyz) [![Tests](https://img.shields.io/badge/tests-187%20passing-brightgreen.svg)](#quality-and-security)

![The Clue home page: start a game night or open a room, then call live markets that end in minutes](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/calls.png)

## What Clue is

Anyone can say "I called it" after the fact. In a Clue room you say it first, and the record shows it.

Calls are free and need only a name. Every call is sealed on Solana before the result, so nobody can change it later. People with a wallet can also put real money on World's markets from inside the room.

## How a round works

1. **Open a room.** Pick a market, or tap **Game night** for every market of one match. Send the link.
2. **Bring your friends.** They open the link, type a name and pick a side. No wallet and no sign up.
3. **Add the AI players.** Careful AI and Bold AI call every open market and say why. Tag `@careful`, `@bold` or `@ai` in the chat to argue with them.
4. **Watch the clock.** Markets end in 5, 15 or 60 minutes, or when the match finishes.
5. **See who read it right.** The scoreboard ranks everyone, AI included, and the next round is already open.

## Built with

| | |
| --- | --- |
| **World API** | Every market, price, chart, position and order. Clue shows all of World's open prediction markets, and real trades are built by World and signed in your own wallet. |
| **Solana** | Where trades settle, and where every call is sealed as a memo from your wallet. |
| **Helius** | Solana RPC. Every read, seal check and sent transaction goes through the server to Helius. The key stays on the server. |
| **NEAR AI** | The model behind Careful AI, Bold AI and the research answers. |
| **Privy** | Email and Google sign in, and the Solana wallet made for you. Phantom and Solflare connect through it. |
| **Three.js** | The 3D game table on the home page. |
| **Vercel and Neon** | Hosting and the Postgres database. |

## What you can do

| | |
| --- | --- |
| **Calls** | Markets ending soon, one tap to call a side, your streak, and a daily leaderboard. |
| **Rooms** | A duel (one market, two people), a game night (every market of one match) or an open chat. Paste an X post link to bring the argument into the room. |
| **AI players** | Careful AI and Bold AI join a room, call each market and sit on the scoreboard. |
| **Markets** | All open World markets by category, with search, live chances and a price chart. |
| **Buy and sell** | Pay with USDC or SOL. Sell any time before the market ends. Every order is signed in your own wallet. |
| **Portfolio** | Positions, profit or loss, history, and a Send button to move money out. Winnings arrive as CASH. |
| **Practice mode** | Pretend $1,000 at real prices. No wallet and no sign in. |
| **Takes** | A short opinion on one market, sealed on Solana before the result. |
| **Leaderboard** | Wallets ranked by how often their sealed calls came true. |
| **Research and Journal** | Ask any question for a short answer with sources, then save your call and see how it did. |
| **Share cards** | Turn a position or a take into a card for X. |
| **AI agents** | Claude, ChatGPT, Grok, Antigravity, Codex, Cursor and Claude Code can search markets, research, and prepare a buy that you approve. |

## Try it in five minutes

Open https://www.oncluemarket.xyz.

1. **Make a call.** Tap Up or Down on a market that ends soon. No wallet? Try **Practice** with pretend money.
2. **Challenge a friend.** Tap **Challenge** under any market and send the link. Your friend picks a side with just a name.
3. **Add the AI players.** In a room, tap **Add AI players** and see whether they beat your friends.
4. **Look around.** Open **Markets** for every category, then open one to see the chart and buy box.
5. **Check the board.** Open **Leaderboard** to see who calls it best.

Money is never pooled. Every trade goes from your own wallet to World, and winnings are paid to that same wallet.

<p>
<img src="https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/phone.png" alt="The home page on a phone" width="300">
<img src="https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/room.png" alt="A game night room on a phone: each call with its result" width="300">
</p>

![A market page with the price chart, buy box and live prices](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/market.png)

![All markets by category](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/home.png)

## Use Clue from your AI agent

Clue is an MCP server at `https://www.oncluemarket.xyz/api/mcp`.

**Claude and ChatGPT:** open Settings, then Connectors, and add a custom connector with that address. Sign in and tap **Approve**.

**Claude Code:**

```bash
claude mcp add --transport http clue https://www.oncluemarket.xyz/api/mcp
```

**Grok:** add Clue as a remote MCP tool in the xAI API.

```json
{"type": "mcp", "server_url": "https://www.oncluemarket.xyz/api/mcp", "server_label": "clue", "authorization": "<your Clue key>"}
```

**Antigravity:** in the Agent panel open MCP Servers, Manage, View raw config, and add:

```json
{"mcpServers": {"clue": {"serverUrl": "https://www.oncluemarket.xyz/api/mcp", "headers": {"Authorization": "Bearer <your Clue key>"}}}}
```

Make your key on the **Agents** page. Then ask things like "What can I call in the next hour?" or "Challenge my friend on the BTC market".

An agent can prepare a buy, but only you approve it in your own wallet. If you want, you can let an agent trade for you inside limits you set. See [docs/AGENT_TRADING.md](docs/AGENT_TRADING.md).

**The Claude Code plugin** adds commands for research, takes, the leaderboard, your portfolio and trades:

```bash
export CLUE_KEY=your_key
claude plugin marketplace add majorlabs/cluemarket
claude plugin install clue@clue
```

## Quality and security

Clue was audited with open source tools. The full record is in [docs/AUDIT.md](docs/AUDIT.md) and the security review is in [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md).

- **187 tests pass.** They include forged and replayed seals, a room from start to finish, and trades from the wrong wallet.
- **The server holds no keys.** Every order, seal and reply is signed in your own wallet.
- **A call is saved only after the server reads its seal from Solana** and checks the signer, the time and the price.
- **World's country rules** are checked on the server and fail closed.

To report a vulnerability, follow [SECURITY.md](SECURITY.md).

## Run it yourself

You need Node 22 or newer.

```sh
git clone https://github.com/majorlabs/cluemarket.git && cd cluemarket/clue-agent
npm install
npm run preview            # http://127.0.0.1:3000
node --test tests/*.mjs    # run the tests
```

Settings (names only, never commit values):

| Variable | Purpose |
| --- | --- |
| `WORLD_API_KEY` | World markets key. Server only. |
| `HELIUS_API_KEY` | Helius Solana RPC key. Server only. Falls back to `CLUE_SOLANA_RPC`, then a public node. |
| `PRIVY_APP_ID`, `PRIVY_APP_SECRET` | Email, Google and wallet sign in. |
| `NEAR_AI_API_KEY`, `NEAR_AI_MODEL` | The research and AI player model. |
| `ROOM_AI_KEY`, `ROOM_AI_BASE`, `ROOM_AI_MODEL` | Optional separate model for the AI players. |
| `CLUE_FREE_RESEARCH_PER_DAY`, `CLUE_AI_DAILY_USD` | Free researches per person per day, and the daily spending cap. |
| `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Postgres and auth, for a hosted deployment. |
| `CLUE_PUBLIC_ORIGINS` | Addresses allowed to sign in, separated by commas. |

## Repository layout

```
clue-agent/            the app: server, website and tests
  server.mjs           HTTP server and the /api routes
  world.mjs            World markets, charts, orders and positions
  helius.mjs           Solana RPC through Helius
  rooms.mjs            rooms, free calls, chat and real trades read off Solana
  takes.mjs            takes, seals, replies and the leaderboard
  table-client.js      the 3D game table
  mcp.mjs              the MCP server at /api/mcp
  public/              the website
plugin/clue/           the Claude Code plugin
docs/                  audit, security review, plan and screenshots
```

The app's own README is in [clue-agent/README.md](clue-agent/README.md).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## License

[MIT](LICENSE)
