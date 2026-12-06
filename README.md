![Clue](https://raw.githubusercontent.com/majorlabs/cluemarket/main/clue-agent/public/assets/apple-touch-icon-180.png)

# Clue Markets

**A prediction market on Solana.** Buy Yes or No on what happens next in crypto, politics, the economy, finance, sports, culture and weather. Research any market with sources, sell before it ends, share your call as a card, and follow forecasters who can prove they were right.

[Live site](https://www.oncluemarket.xyz) · [Try it](#try-it-in-five-minutes) · [From your AI agent](#use-clue-from-your-ai-agent) · [Docs](https://www.oncluemarket.xyz/#/docs) · [Run it yourself](#quick-start) · [Plan](docs/SOLANA_PLAN.md) · [Security](docs/SECURITY_REVIEW.md)

[![MIT license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) [![Solana](https://img.shields.io/badge/built%20on-Solana-14F195.svg)](https://solana.com) [![World markets](https://img.shields.io/badge/markets%20on-World-000000.svg)](https://docs.world.xyz)

![The Clue Markets home page: markets by category with live Yes and No prices](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/home.png)

## What Clue is

Prediction markets put a price on questions like "Will Bitcoin close the month above $100k?". Clue is the place to trade them and to think before you do. Pick a market, read exactly how it resolves, ask Clue to find sources for and against, buy Yes or No from your own Solana wallet, and come back to sell, claim or share. Everything is one product: markets and trading first, with takes, a leaderboard, a research Journal and an AI-agent connection around it.

- **Markets.** Live World prediction markets by category, with search, prices as chances and an image for each event.
- **Buy and sell.** Buy Yes or No paying with USDC or SOL. Sell any position back to USDC before the market ends. Every order is signed in your own wallet.
- **Wallets.** Sign in with email or Google and Clue creates a Solana wallet for you through Privy. Or connect Phantom or Solflare.
- **Portfolio.** Your World positions with value, profit or loss, wallet address and balances.
- **Share cards.** Turn a position or a take into a 16:9 card with a code that opens the same market, plus Share on X.
- **Takes.** A short opinion on one market with how sure you are, sealed on Solana from your own wallet before the result, on its own page with replies, a leaderboard and follow.
- **Research and Journal.** Ask any question and get a short answer with linked sources. Save your own call and see how it compares with the market.
- **AI agents.** Claude, ChatGPT, Codex, Cursor and Claude Code can search markets, read takes, research, draft a take, make a card and prepare a buy that you approve in your own wallet.

## What is new in this hackathon

This repository was entered in the Solana Perps and Prediction Markets hackathon. Everything below was built during the hackathon period, Dec 1 to Dec 8, 2026.

- **Solana trading on World.** Buy and sell prediction-market positions with USDC or SOL. World builds the order, the person's own wallet signs it, and the server only relays the signed transaction. The server holds no keys and never signs. The country rules of World are enforced on the server and fail closed. See `clue-agent/world.mjs` and `clue-agent/solana-client.js`.
- **Solana wallets for everyone.** Email and Google sign-in creates an embedded Solana wallet through Privy, and Phantom and Solflare connect through the same sign-in. See `clue-agent/privy-client.jsx` and `clue-agent/privy-auth.mjs`.
- **The markets board and market pages.** Categories, search, images, chances, Buy and Sell, your position and the takes on that market. See `clue-agent/public/app.js`.
- **Portfolio on World.** Positions, value, profit and loss, Sell and Share, read straight from World by wallet.
- **Sealed takes.** A take's SHA-256 is written to Solana as a memo signed by the author before the event. The server saves a take only after it has read that transaction from Solana and checked that it carries exactly that take, signed by the author. Replies are signed too. See `clue-agent/solana-take.mjs` and `clue-agent/takes.mjs`.
- **Leaderboard, follow and back-all.** Wallets ranked by how often their sealed takes came true, and a way to back all of a forecaster's open takes with one approval.
- **Share cards for positions and takes**, drawn in the browser and by the server for agents. See `clue-agent/card-client.js`.
- **AI-agent tools for Solana.** `list_takes`, `get_take`, `leaderboard`, `prepare_back`, `draft_take` and `take_card` join the search, research and portfolio tools in the MCP server at `/api/mcp`, and the Claude Code plugin has matching commands. See `clue-agent/mcp.mjs` and `plugin/clue/`.
- **New documentation** in the app and in `docs/SOLANA_PLAN.md`.

### What existed before

Clue started before the hackathon as a research and journaling tool for prediction markets. These parts were already there and are used by the new build: AI research with sources, the private Journal, the accounts and sign-in plumbing, the MCP server and agent sign-in (OAuth), the share-card renderer, and the site shell. The Polymarket-based trading code of that earlier version is no longer part of the product. It is kept in the repository only as history, with its plan in `docs/before-the-hackathon/`.

## Try it in five minutes

Open **https://www.oncluemarket.xyz**. Nothing needs signing in until step 4.

1. **See the markets.** You should see cards by category with Yes and No prices and event images.
2. **Open one.** Click a market. You should see the chance, how it resolves, a Buy box for Yes or No, and the takes on it.
3. **Research it.** Tap **Research it**. You should see a short answer with the evidence for and against, each with a link to its source.
4. **Sign in.** Tap **Sign in** and choose email, Google, Phantom or Solflare. With email or Google you get a Solana wallet of your own. You should see its address under your profile icon.
5. **Buy.** Choose Yes or No, an amount and USDC or SOL, and tap **Buy**. Your wallet shows the order and you approve it. Trading on World follows World's country list.
6. **Open your Portfolio.** You should see your position with its value and profit or loss. Tap **Sell** to close it, or **Share** to make a card.
7. **Make a take.** On a market, tap **Make a take**, write what you think, set how sure you are and tap **Seal my take**. Your wallet approves one small transaction. You should see a take page with the seal.
8. **Open the leaderboard.** You should see wallets ranked by how often their sealed takes came true.

![A market page with the buy box and live prices](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/market.png)

![The leaderboard](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/leaders.png)

![A share card for a position](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/share-card.png)

![The home page on a phone](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/phone.png)

## Quick start

You need Node 22 or newer (the project targets Node 24).

```sh
git clone https://github.com/majorlabs/cluemarket.git && cd cluemarket/clue-agent
npm install
npm run preview            # http://127.0.0.1:3000
```

With a `WORLD_API_KEY`, the markets, prices and trading routes work. Research needs a research-model key, and email sign-in needs `PRIVY_APP_ID`. Data is stored in a local SQLite file under `.clue-data/` (not encrypted; use only test data).

Run the tests from the `clue-agent` folder:

```sh
node --test tests/*.mjs     # one test is skipped unless a research key is set
```

Settings (names only; never commit values):

| Variable | Purpose |
| --- | --- |
| `WORLD_API_KEY` | World prediction-markets key. Server only, never sent to the browser |
| `WORLD_FEE_SCALE`, `WORLD_FEE_ACCOUNT` | Optional builder fee on World orders (0 to 999) and the CASH token account that receives it |
| `CLUE_SOLANA_RPC` | Optional Solana RPC the server uses to check seals |
| `PRIVY_APP_ID`, `PRIVY_APP_SECRET` | Email, Google and wallet sign-in, and the Solana wallet made for email users. The secret is used by the server to look up a user's wallet |
| `NEAR_AI_API_KEY`, `NEAR_AI_MODEL` | Key and optional model override for the research model |
| `CLUE_FREE_RESEARCH_PER_DAY`, `CLUE_AI_DAILY_USD` | Free researches per person per day (default 2) and the daily spending cap for all free research (default $0.25) |
| `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Postgres and auth, for a hosted deployment |
| `CLUE_HOSTED`, `CLUE_SERVICE_HOST`, `CLUE_SIGNUP_TOKEN` | Hosted-mode switches |
| `CLUE_PUBLIC_ORIGINS` | https addresses allowed to sign in (list them all, comma-separated) |

## Use Clue from your AI agent

Clue is an MCP server at `https://www.oncluemarket.xyz/api/mcp`.

1. **Connect.** In Claude or ChatGPT, open Settings, then Connectors, and add a custom connector with that address. In Claude Code: `claude mcp add --transport http clue https://www.oncluemarket.xyz/api/mcp`.
2. **Sign in and approve.** A Clue page opens. Sign in and tap **Approve**. This is the standard connector sign-in (OAuth 2.1 with PKCE and dynamic client registration), so there is no key to copy. Each connected agent shows on the **Agents** page, where you can disconnect it.
3. **Ask.** "What are the open crypto markets?", "Research Bitcoin above 100k and draft my take", "What have the top forecasters said about the Fed?", "Back that take with $5", "Make a card for my take".

**Tools:** `search_markets`, `get_market`, `research`, `research_status`, `research_allowance`, `list_takes`, `get_take`, `leaderboard`, `draft_take`, `take_card`, `prepare_back`, `save_forecast`, `get_journal`, `my_record`, `what_changed`, `get_portfolio`, `share_card`. Each runs as you, through the same routes and limits as the site.

**Buying from your agent.** `prepare_back` returns a link that opens the market with the side and amount filled in. You open it, check the order and approve it in your own wallet. The agent never buys or seals anything itself.

### The Clue plugin for Claude Code

The plugin adds research, takes, the leaderboard, portfolio and cards to Claude Code in one install.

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
  S -->|markets, categories, positions, unsigned orders| W
  S -->|reads the seal| C
  S --> R[AI research with web search]
  A[Your AI agent: Claude, ChatGPT, ...] -->|MCP, signed in as you| S
  S --- D[(Postgres: takes, replies, research, forecasts)]
```

The site is plain HTML, CSS and JavaScript served by a Node server. The server reads World's market data, asks World to build unsigned orders, checks the country rules, calls the research model, and keeps takes, replies and each user's research in Postgres. Orders, seals and replies are signed in the person's own wallet; the server never holds a key and never signs. Details and the attacks that were tried are in [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md).

## Services Clue uses

| Service | What it does |
| --- | --- |
| **World prediction markets** | The markets, prices, positions and orders on Solana. The key stays on the server, and the country rules are enforced there. |
| **Solana** | Where orders settle and where each take is sealed, as a memo from the author's wallet. |
| **Privy** | Email, Google and wallet sign-in, and the embedded Solana wallet for people who sign in with email or Google. Phantom and Solflare connect through it. |
| **NEAR AI Cloud** | Runs the research model with web search, with a hard daily spending cap. It is used only for research credit. |
| **Vercel and Neon** | Hosting and the Postgres database. |

## Built with

Node.js, a plain JavaScript front end, `@solana/web3.js` and `@solana/kit` with the Solana memo, system and token programs, `@privy-io/react-auth` (loaded only when someone signs in), `better-auth` with SQLite or Postgres (`better-sqlite3`, `pg`), `@napi-rs/canvas` for cards, `esbuild`, React 19 (the Privy window only), Geist and Geist Mono fonts (SIL Open Font License). Coin and chain logos from `@web3icons/core` (MIT). Market data and images: World's APIs.

## Security

Every order, seal and reply is signed in the person's own wallet, and the server never signs. The order and send routes follow World's restricted-countries list and refuse anyone in a listed country or whose country cannot be determined. A take is saved only after the server has read the Solana transaction and checked it carries exactly that take, signed by the author. Private research is isolated per account, and a test proves it by trying to read, publish and delete another account's data. Saving and sharing research is limited to answers the server itself produced; links that did not come from the web search are removed; the site cannot be framed by other sites; every state-changing request needs an approved origin; research has per-person and overall limits and a daily spending cap; and emails are never shown or sent back to the browser. For AI agents: connections are a sign-in the person approves (S256 PKCE, single-use codes, registered return addresses only), and an agent can prepare a purchase but only the person approves it in their own wallet. Read [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md) for every review, what it found and how it was fixed.

## Repository layout

```
.
├── .claude-plugin/          # plugin marketplace for Claude Code
├── plugin/clue/             # the Clue plugin: skill and commands
├── clue-agent/              the app: server, website and tests
│   ├── server.mjs           HTTP server and all /api routes
│   ├── world.mjs            World markets, orders, positions and the country check
│   ├── solana-client.js     wallet, seal, buy and sell in the browser
│   ├── solana-take.mjs      the take and its hash
│   ├── takes.mjs            saved takes, replies, follow, leaderboard
│   ├── mcp.mjs              the MCP server at /api/mcp
│   ├── public/              the website (HTML, JavaScript, CSS, fonts)
│   ├── tests/               automated tests
│   └── *.mjs                other server modules (sign-in, journal, research limits, ...)
├── docs/
│   ├── SOLANA_PLAN.md       the build plan for this hackathon
│   ├── SECURITY_REVIEW.md   what was attacked and how it was fixed
│   ├── before-the-hackathon/ the plan of the earlier version, kept as history
│   └── images/              screenshots used in this README
├── CONTRIBUTING.md
├── SECURITY.md
└── LICENSE
```

The app's own README, with a file-by-file table, is in [clue-agent/README.md](clue-agent/README.md).

## Contributing and security

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. To report a vulnerability, follow [SECURITY.md](SECURITY.md); please do not open a public issue for one.

## License

[MIT](LICENSE)
