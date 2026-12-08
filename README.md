![Clue](https://raw.githubusercontent.com/majorlabs/cluemarket/main/clue-agent/public/assets/apple-touch-icon-180.png)

# Clue Markets

**Watch the demo:** https://youtu.be/0f9_ftPpLwM · **Play:** https://www.oncluemarket.xyz

**Clue is a prediction game you play with friends and AI.** Open a room, add a market that ends in minutes or hours, such as "Will Bitcoin be up in the next 5 minutes?", and everyone calls a side. Careful AI and Bold AI can join the room, explain their calls in the chat and answer when you tag them. When the market ends the scoreboard shows who read it right, and the next round is already open. Calls are free with just a name. Players with a wallet can put real money on World's markets from inside the room. Every call is sealed on Solana before the result and kept in a record nobody can edit.

**How a round works**

1. **Open a room.** Pick a market, or tap **Game night** for every market of one match. Send the link.
2. **Bring your friends.** They open it, type a name and pick a side. No wallet, no sign-up.
3. **Add AI players.** Careful AI and Bold AI call every open market and say why. Tag `@careful`, `@bold` or `@ai` in the chat and they answer you, so you can argue with them.
4. **Watch the clock.** Markets end in 5, 15 or 60 minutes, or when the match finishes.
5. **See who read it right.** The scoreboard ranks everyone, AI included. The next round is already open.

**An example game night**

Player A opens a room for Colorado Avalanche vs New York Islanders and sends the link to Player B. Both add the AI players.

- The markets show Avalanche Yes at 60 and Islanders Yes at 41.
- **Careful AI** backs the Avalanche: "Yes is priced at 60 versus 41 for No, giving a clear positive edge, so I back Yes."
- **Bold AI** goes the other way: "Yes is priced too low against No's inflated number; the crowd is overweighting the safer side here."
- Player A tags `@careful which side do you like right now?` and gets an answer in the chat.
- Player A takes the Avalanche. Player B sides with Bold AI. Player B also puts $5 on it from their own wallet.
- The match ends. The scoreboard shows who read it right, the AI players included, and the next round is open.

**How it fits together**

```
You and your friends ──▶ Room ◀── Careful AI and Bold AI (NEAR AI)
        │                  │
        │                  └─▶ every call sealed on Solana
        └─▶ real trades ─▶ World ─▶ settle on Solana ─▶ scoreboard
```

[Live site](https://www.oncluemarket.xyz) · [Try it](#try-it-in-five-minutes) · [From your AI agent](#use-clue-from-your-ai-agent) · [Docs](https://www.oncluemarket.xyz/#/docs) · [Run it yourself](#quick-start) · [Audit](docs/AUDIT.md) · [Plan](docs/SOLANA_PLAN.md)

[![MIT license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) [![Solana](https://img.shields.io/badge/built%20on-Solana-14F195.svg)](https://solana.com) [![World markets](https://img.shields.io/badge/markets%20on-World-000000.svg)](https://docs.world.xyz) [![Tests](https://img.shields.io/badge/tests-183%20passing-brightgreen.svg)](#quality-and-security)

![The Clue home page: start a game night or open a room, then call live markets that end in minutes](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/calls.png)

## What Clue is

Anyone can say "I called it" after the fact. In a Clue room you say it first, and the record shows it.

**The loop:** open Clue, see markets ending soon (5, 15 and 60-minute crypto, today's weather and sports), tap Up or Down, and the call is sealed on Solana with a timestamp. When the market ends it is scored: right or wrong, your streak, and your place on today's leaderboard. Come back for the next one.

**Who it is for:** people who have opinions about markets and want a track record that is not self-reported, and traders who want to see who actually calls it right before following them.

**Why Solana:** the seal is a Solana memo transaction. It costs a fraction of a cent, lands in seconds, and the server accepts a call only after reading that transaction from the chain. Real trades settle on Solana too (USDC in, CASH out).

**Real money is optional.** A call needs no money, only a sealed take. Trading with USDC goes through World and follows World's country list. Practice mode (pretend $1,000, no wallet) is open to everyone.

| | |
| --- | --- |
| **Game table** | A 3D table on the home page. A live market sits in the middle with its chance updating as the price moves. You, Player A, Player B, Careful AI and Bold AI sit around it. Each round their Yes and No chips slide in, and whoever is on the leading side lights up. Drag to spin it. |
| **Live counts** | The home page shows how many World markets are open and how many trades happened today, plus a Busiest today row. Category chips on Markets show real counts, and Show more loads every open market. |
| **Calls** | The home page. Markets ending soon with live countdowns, one tap to call a side, your streak and hit rate, and a daily leaderboard. |
| **Rooms** | A link you send to friends. A **duel** is one market and two people ("I say Up, you?"). A **game night** is every market of one match with a scoreboard. An **open room** is a chat around a topic. Anyone joins with just a name: calls are free, no wallet. Tap **Add AI players** and two AIs, Careful AI and Bold AI, join the room: each calls every open market, says why in the chat and sits on the scoreboard, so you see whether they beat your friends. Tag one with `@careful`, `@bold` or `@ai` and it answers you in the chat. Paste an X post link to bring the argument into the room. |
| **Markets** | Live World prediction markets by category, with search, prices as chances, a price chart (1 day to 3 months) and the live buy and sell prices with how many shares are on offer. |
| **Buy and sell** | Buy Yes or No paying with USDC or SOL. Sell all or part of a position back to USDC at any time before the market ends, with an estimate of what you will get. Every order is signed in your own wallet. |
| **Wallets** | Sign in with email or Google and Clue makes a Solana wallet for you through Privy. Or connect Phantom or Solflare. |
| **Portfolio** | Your positions with value, profit or loss, wallet address and balances, and a History of buys, sells and payouts. Winnings arrive automatically as CASH (World's dollar token). **Send** moves USDC, SOL or CASH out to any Solana address (review, then confirm), and a Clue-made wallet can export its private key. |
| **Practice mode** | Pretend $1,000 at real market prices, with no wallet and no sign-in. Buy, sell and see markets settle. Saved in the browser only. Your AI can practise too: without real AI trading turned on, `buy` and `sell` use a separate pretend account on the server. |
| **Takes** | A short opinion on one market with how sure you are, sealed on Solana from your own wallet before the result. Each take has its own page, replies and a seal anyone can check. |
| **Leaderboard** | Wallets ranked by how often their sealed takes came true. Follow the ones you trust, or back all of their open takes with one approval. |
| **Research and Journal** | Ask any question and get a short answer with linked sources. Save your own call and see how it compares with the market until it resolves. |
| **Share cards** | Turn a position or a take into a 16:9 card that opens the same market, with a ready-to-post line for X. |
| **AI agents** | Claude, ChatGPT, Grok, Antigravity, Codex, Cursor and Claude Code can search markets, read takes, research, draft a take, make a card and prepare a buy that you approve in your own wallet. |

## What is new in this hackathon

Entered in the Solana Perps and Prediction Markets hackathon. The Solana product below was built during the hackathon period, Dec 1 to Dec 8, 2026.

- **Rooms.** One link for a duel ("I say Up, you?"), a game night (every market of one match) or an open chat. Anyone joins with a name and calls free. **AI players** (Careful AI and Bold AI) can join a room, call each open market, explain their call in the chat and answer when tagged (`@careful`, `@bold`, `@ai`). They use the same NEAR AI model and key as research, or a free key if you set `ROOM_AI_KEY` (Groq by default; `ROOM_AI_BASE` and `ROOM_AI_MODEL` pick another OpenAI-compatible service). See `room-ai.mjs`. People with a wallet can put real money on a market from inside the room: the trade is made on World from their own wallet, and the room counts it only after the server reads the transaction off Solana and checks the wallet, the side, the market and the time. A scoreboard shows right and wrong calls and, for real trades, money in and profit or loss. Paste the link of one X post to bring it into the room. See `clue-agent/rooms.mjs`.
- **3D game table.** A round table drawn with Three.js on the home page: a live market and its chance in the middle, five seats (You, Player A, Player B, Careful AI, Bold AI), Yes and No chips that slide in each round, and a glow for the leading side. It loads only when scrolled into view and pauses off screen. See `clue-agent/table-client.js`.
- **Every World market.** Markets pages through all open World markets, chips show real counts, and the home page has a live count line and a Busiest today row. See `/api/world/stats` and `/api/world/busiest` in `clue-agent/world.mjs`.
- **Calls.** A front page of fast-ending markets with one-tap sealed calls, streaks and a daily leaderboard. See `callsView` in `clue-agent/public/app.js`, `endingSoon` in `clue-agent/world.mjs` and `rank` in `clue-agent/takes.mjs`.
- **Practice mode.** Pretend $1,000 at real prices, no wallet, saved in the browser. See `clue-agent/practice.mjs`.
- **Send, CASH and History.** Move USDC, SOL or CASH from your own wallet to any Solana address; winnings arrive as CASH; History lists buys, sells and payouts. See `clue-agent/send.mjs`.
- **Trading on Solana through World.** Buy and sell prediction-market positions with USDC or SOL. World builds the order, the person's own wallet signs it, and the server only relays the signed transaction. The server holds no keys and never signs. World's country rules are enforced on the server and fail closed. See `clue-agent/world.mjs` and `clue-agent/solana-client.js`.
- **Solana wallets for everyone.** Email and Google sign-in creates an embedded Solana wallet through Privy, and Phantom and Solflare connect through the same sign-in. See `clue-agent/privy-client.jsx` and `clue-agent/privy-auth.mjs`.
- **Market pages with a chart, live prices and Sell.** Price history by range, the best buy and sell prices with sizes, your position, and a Sell that shows what you would get. See `clue-agent/public/app.js`.
- **Sealed takes.** A take's SHA-256 is written to Solana as a memo signed by the author before the event. The server saves a take only after it has read that transaction from Solana and checked that it carries exactly that take, signed by the author, that its date matches the seal, that the market was still open, and that the price quoted is the market's. Replies are signed too. See `clue-agent/solana-take.mjs` and `clue-agent/takes.mjs`.
- **Leaderboard, follow and back-all**, ranked by how often sealed takes came true.
- **Share cards** for positions and takes, drawn in the browser and by the server for agents. See `clue-agent/card-client.js`.
- **A Journal that follows World markets.** Research and forecasts started from a market page track its live price and are scored when it resolves.
- **AI-agent tools for Solana.** `ending_soon` (markets that end soon), `start_duel` (a link to challenge a friend), `list_takes`, `get_take`, `leaderboard`, `prepare_back`, `draft_take` and `take_card` join search, research and portfolio in the MCP server at `/api/mcp`, with matching commands in the Claude Code plugin. See `clue-agent/mcp.mjs` and `plugin/clue/`.
- **An audit of the whole build**, with failure testing, forgery tests and scanner runs. See [Quality and security](#quality-and-security).

### What existed before

Clue started before the hackathon as a research and journaling tool for prediction markets. These parts were already there and are used by the new build: AI research with sources, the private Journal, the accounts and sign-in plumbing, the MCP server and agent sign-in (OAuth), the share-card renderer and the site shell. Everything about trading, markets, wallets, takes and the leaderboard is new. The older trading code was deleted from the product on Dec 6.

## Try it in five minutes

Open **https://www.oncluemarket.xyz**. Nothing needs signing in until step 4.

1. **Make a call.** The home page lists markets that end soon. Tap Up or Down (you are asked to sign in at that point; a new wallet needs about 0.01 SOL for the seal). No wallet? Try **Practice mode** with pretend money.
2. **Challenge a friend.** Tap **Challenge a friend on this** under any market, pick your side and send the link. Your friend opens it, types a name and picks theirs. No wallet needed. For a match, tap **Game night** and every market of it goes in one room.
3. **See all markets.** Open **Markets** for cards by category with Yes and No prices. Try the category chips and the search box.
4. **Open one.** You should see the chance, a price chart, how it resolves, a Buy box for Yes or No, live buy and sell prices, and the takes on that market.
5. **Research it.** Tap **Research it**. You should see a short answer with the evidence for and against, each with a link to its source.
6. **Sign in.** Tap **Sign in** and choose email, Google, Phantom or Solflare. With email or Google you get a Solana wallet of your own, and its address is under your profile icon.
7. **Buy.** Choose Yes or No, an amount and USDC or SOL, and tap **Buy**. Your wallet shows the order and you approve it. Trading follows World's country list. In a room, tap **Put real money on it** to do the same inside the room.
8. **Open your Portfolio.** You should see your position with its value and profit or loss. Tap **Sell** to close it, **Share** to make a card, or **Send** to move money out to any Solana address.
9. **Make a take.** On a market, tap **Make a take**, write what you think, set how sure you are and tap **Seal my take**. Your wallet approves one small transaction, and you get a take page with the seal.
10. **Open the leaderboard.** Wallets ranked by how often their sealed calls came true, with Today and All time.

Money is never pooled. Every trade goes from the person's own wallet to World, winnings are paid to that same wallet, and **Send** moves them anywhere. A room only reads trades off Solana to count them; it holds nothing.

<p>
<img src="https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/phone.png" alt="The home page on a phone" width="300">
<img src="https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/room.png" alt="A game night room on a phone: the invite, and each call with its result" width="300">
</p>

![A market page with the price chart, buy box, practice box and live prices](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/market.png)

![All markets by category](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/home.png)

![Practice mode: a pretend $1,000 portfolio](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/practice.png)

![A share card for a position](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/share-card.png)

![The in-app docs](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/docs.png)

## Quality and security

The Solana build was audited on Dec 6 using open-source tools. The full record, with what each tool found and what was fixed, is in [docs/AUDIT.md](docs/AUDIT.md). The scanner results below are from that audit. **Added after it:** Calls, Rooms, Practice mode and Send. They are covered by unit tests (including a room end to end, reading a trade off a transaction, and refusing a trade from the wrong wallet) and by browser runs, but the scanners have not been run over them again.

| Check | Tool | Result |
| --- | --- | --- |
| Regression tests | `node --test` | 160 tests, 159 pass, 1 skipped by design |
| Forgery and replay | `tests/seal-forgery.test.mjs` | 15 attempts to forge or replay a seal, all refused. They found and led to the fix for takes sealed after the result or with a false price |
| Failure testing | A script that breaks one dependency at a time (World, Solana RPC, Postgres, sign-in, research) and sends 19 requests | 7 scenarios, no crashes. Found and fixed a crash when the database was down at start-up |
| Known-vulnerable packages | `npm audit` | High-severity issue fixed. Moderate ones left, with reasons, in the audit |
| Secrets | `trufflehog3` and pattern searches over every revision | None found |
| Code weaknesses | Semgrep (JavaScript, Node.js, secrets, OWASP Top Ten) | 6 findings, all dealt with |
| Web scan | OWASP ZAP | No high findings or injection findings |
| Page quality | Lighthouse | Accessibility 100, best practices 100, SEO 100 |

The design keeps the dangerous parts small. Every order, seal and reply is signed by the person's own wallet. The server holds no keys and signs nothing itself; the one exception is AI trading, which is off until the person turns it on, and then only asks the wallet provider to sign World orders inside limits the person set. The order and send routes follow World's restricted-countries list and refuse anyone in a listed country or whose country cannot be determined. Private research is isolated per account, and a test proves it. Every state-changing request needs an approved origin, the site cannot be framed, research has per-person and overall limits and a daily spending cap, and emails are never sent back to the browser. For AI agents, a connection is a sign-in the person approves (S256 PKCE, single-use codes, registered return addresses only), and an agent can prepare a purchase but only the person approves it in their own wallet.

**Cryptography.** Clue uses no custom cryptography. Signatures are made by the person's own wallet, and the seal is a standard SHA-256 hash, which quantum computers only weaken slightly. Solana and the wallets choose the signature scheme, so Clue follows when they move to post-quantum signatures. Clue does not claim to be "quantum-safe".

**Languages.** The product is Node.js and JavaScript, and the take seal is a memo on Solana, so there is no on-chain program to write. A Rust (Anchor) program would only make sense for something new, such as holding funds when someone backs a take.

To report a vulnerability, follow [SECURITY.md](SECURITY.md). The security review is in [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md).

## Use Clue from your AI agent

Clue is an MCP server at `https://www.oncluemarket.xyz/api/mcp`.

0. **Get your wallet.** Sign in at https://www.oncluemarket.xyz with email or Google (Clue makes a wallet for you) or with Phantom or Solflare. The agent never connects to your wallet: anything that needs it comes back as a link you approve yourself.
1. **Connect.** In Claude or ChatGPT, open Settings, then Connectors, and add a custom connector with that address. In Claude Code: `claude mcp add --transport http clue https://www.oncluemarket.xyz/api/mcp`.
   **Grok:** in the xAI API, add Clue as a remote MCP tool: `{"type": "mcp", "server_url": "https://www.oncluemarket.xyz/api/mcp", "server_label": "clue", "authorization": "<your Clue key>"}`.
   **Antigravity:** in the Agent panel open MCP Servers, Manage, View raw config, and add `{"mcpServers": {"clue": {"serverUrl": "https://www.oncluemarket.xyz/api/mcp", "headers": {"Authorization": "Bearer <your Clue key>"}}}}`. Make the key on the Agents page.
2. **Sign in and approve.** A Clue page opens. Sign in and tap **Approve**. This is the standard connector sign-in (OAuth 2.1 with PKCE and dynamic client registration), so there is no key to copy. Each connected agent shows on the **Agents** page, where you can disconnect it.
3. **Ask.** "What can I call in the next hour?", "Challenge my friend on the BTC market", "Research whether Apple ends the year as the largest company and draft my take", "What have the top forecasters said about the Fed?", "Back that take with $5", "Make a card for my take".

**Tools:** `ending_soon`, `start_duel`, `trading_status`, `buy`, `sell`, `search_markets`, `get_market`, `research`, `research_status`, `research_allowance`, `list_takes`, `get_take`, `leaderboard`, `draft_take`, `take_card`, `prepare_back`, `save_forecast`, `get_journal`, `my_record`, `what_changed`, `get_portfolio`, `get_history`, `share_card`. Each runs as you, through the same routes and limits as the site.

**Buying from your agent.** `prepare_back` returns a link that opens the market with the side and amount filled in. You open it, check the order and approve it in your own wallet. By default the agent never buys or seals anything itself.

**Letting your agent trade for you (optional).** Sign in with email or Google and Clue makes you a Solana wallet in Privy. On the Agents page, set the most per order and the most per day and tap **Turn on**. Your wallet gives Clue's signing key permission once. After that, an agent you connected and allowed to trade can use `buy`, `sell` and `trading_status`. Clue builds the order with World, checks it (it must be a plain World order for your wallet, inside your limits, and nothing else), asks Privy to sign it, and sends it. Clue never sees the wallet's private key, nothing here can send money to another address, and **Turn off** removes the permission. It works with the wallet Clue made for you; with Phantom or Solflare your agent prepares each order and you approve it. Operator setup is in [docs/AGENT_TRADING.md](docs/AGENT_TRADING.md).

### The Clue plugin for Claude Code

```bash
export CLUE_KEY=your_key      # from the Agents page
claude plugin marketplace add majorlabs/cluemarket
claude plugin install clue@clue
```

It brings the tools above, the commands `/clue:research`, `/clue:take`, `/clue:leaders`, `/clue:portfolio`, `/clue:trade`, `/clue:card`, `/clue:record` and `/clue:brief`, and a skill that teaches the agent to research before a call and to hand every purchase to you for approval.

## How it works

```mermaid
flowchart LR
  U[Browser: Clue site] -->|/api| S[Clue server]
  U -->|sign orders, seals and replies| F[Your wallet: Privy, Phantom or Solflare]
  F -->|memo with the take hash| C[(Solana)]
  F -->|signed order| W[World order and lander APIs]
  S -->|markets, prices, charts, positions, unsigned orders| W
  S -->|reads the seal, checks signer and time| C
  S --> R[Research model with web search]
  A[Your AI agent: Claude, ChatGPT, ...] -->|MCP, signed in as you| S
  S -->|reads a room trade, checks wallet, side and time| C
  S --- D[(Postgres: takes, replies, rooms, research, forecasts)]
```

The site is plain HTML, CSS and JavaScript served by a Node server. The server reads World's market data, asks World to build unsigned orders, checks the country rules, calls the research model, and keeps takes, replies, rooms (members, free calls, chat, counted trades) and each user's research in Postgres. Orders, seals and replies are signed in the person's own wallet; the server never holds a key and never signs.

| Service | What it does |
| --- | --- |
| **World prediction markets** | The markets, prices, charts, positions and orders on Solana. The key stays on the server. |
| **Solana** | Where orders settle and where each take is sealed, as a memo from the author's wallet. |
| **Privy** | Email, Google and wallet sign-in, and the embedded Solana wallet. Phantom and Solflare connect through it. |
| **Research model** | Writes the sourced answers, with a hard daily spending cap. |
| **Vercel and Neon** | Hosting and the Postgres database. |

## Quick start

You need Node 22 or newer (the project targets Node 24).

```sh
git clone https://github.com/majorlabs/cluemarket.git && cd cluemarket/clue-agent
npm install
npm run preview            # http://127.0.0.1:3000
```

With a `WORLD_API_KEY`, the markets, prices and trading routes work. Research needs a research-model key, and email sign-in needs `PRIVY_APP_ID`. Data is stored in a local SQLite file under `.clue-data/` (not encrypted; use only test data).

```sh
node --test tests/*.mjs     # from clue-agent; one test is skipped unless a research key is set
```

Settings (names only; never commit values):

| Variable | Purpose |
| --- | --- |
| `WORLD_API_KEY` | World prediction-markets key. Server only, never sent to the browser |
| `WORLD_FEE_SCALE`, `WORLD_FEE_ACCOUNT` | Optional builder fee on World orders (0 to 999) and the token account that receives it |
| `CLUE_SOLANA_RPC` | Optional Solana RPC the server uses to check seals |
| `PRIVY_APP_ID`, `PRIVY_APP_SECRET` | Email, Google and wallet sign-in, and the Solana wallet made for email users |
| `NEAR_AI_API_KEY`, `NEAR_AI_MODEL` | Key and optional model override for the research model |
| `CLUE_FREE_RESEARCH_PER_DAY`, `CLUE_AI_DAILY_USD` | Free researches per person per day (default 2) and the daily spending cap for all free research (default $0.25) |
| `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Postgres and auth, for a hosted deployment |
| `CLUE_HOSTED`, `CLUE_SERVICE_HOST`, `CLUE_SIGNUP_TOKEN` | Hosted-mode switches |
| `CLUE_PUBLIC_ORIGINS` | https addresses allowed to sign in (comma-separated) |

## Repository layout

```
.
├── .claude-plugin/          plugin marketplace for Claude Code
├── plugin/clue/             the Clue plugin: skill and commands
├── clue-agent/              the app: server, website and tests
│   ├── server.mjs           HTTP server and the /api routes
│   ├── world.mjs            World markets, charts, order book, orders, positions and the country check
│   ├── solana-client.js     wallet, seal, buy and sell in the browser
│   ├── solana-take.mjs      the take and its hash
│   ├── takes.mjs            saved takes, seal and freshness checks, replies, leaderboard, streaks
│   ├── rooms.mjs            rooms: duels, game nights, chat, free calls, real trades read off Solana, X posts
│   ├── practice.mjs         practice accounts (pretend money at real prices)
│   ├── send.mjs             checks for sending USDC, SOL and CASH out of your wallet
│   ├── mcp.mjs              the MCP server at /api/mcp
│   ├── journal.mjs          the Journal: forecasts scored against World markets
│   ├── public/              the website (HTML, JavaScript, CSS, fonts)
│   └── tests/               automated tests
├── docs/
│   ├── AUDIT.md             the audit: tools, findings, fixes, what remains
│   ├── SOLANA_PLAN.md       what was built for this hackathon, what is tested and what is not
│   ├── SECURITY_REVIEW.md   security review
│   └── images/              screenshots used in this README
├── CONTRIBUTING.md
├── SECURITY.md
└── LICENSE
```

The app's own README, with a file-by-file table, is in [clue-agent/README.md](clue-agent/README.md).

## Built with

Helius for Solana RPC (every read, seal check and sent transaction goes through `/api/solana/rpc` to Helius, with the key kept on the server; see `clue-agent/helius.mjs`), Node.js, a plain JavaScript front end, `@solana/web3.js` with the Solana memo, system and token programs, `@privy-io/react-auth` (loaded only when someone signs in), `better-auth` with SQLite or Postgres, `@napi-rs/canvas` for cards, `esbuild`, Three.js (the game table), React 19 (the Privy window only), and Geist and Geist Mono fonts (SIL Open Font License). Market data and images: World's APIs.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## License

[MIT](LICENSE)
