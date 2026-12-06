![Clue](https://raw.githubusercontent.com/majorlabs/cluemarket/main/clue-agent/public/assets/apple-touch-icon-180.png)

# Clue Markets

**Follow forecasters who can prove they were right, and trade with them in one tap.** Write a take on a real market, seal it on Solana before the event, and back it with real money. Every call is timestamped, checked against how the market resolves, and ranked on a public leaderboard.

[Live site](https://www.oncluemarket.xyz) · [Try it](#try-it-in-five-minutes) · [From your AI agent](#use-clue-from-your-ai-agent) · [Docs](https://www.oncluemarket.xyz/#/docs) · [Run it yourself](#quick-start) · [Trading plan](docs/TRADING_PLAN.md) · [Security](docs/SECURITY_REVIEW.md)

[![MIT license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) [![Solana](https://img.shields.io/badge/built%20on-Solana-14F195.svg)](https://solana.com) [![World markets](https://img.shields.io/badge/trades%20on-World-000000.svg)](https://docs.world.xyz)

![The Clue Markets home page: the glass header, the ask box and the most traded markets](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/home.png)

## What is new in the Solana hackathon build

Clue already existed before the hackathon as a research and journaling tool for prediction markets (research with sources, a private forecast journal, Polymarket trading, and an AI-agent connection). What was built during the hackathon, from Dec 1 to Dec 8, 2026:

- **Sealed takes on Solana.** A take is a short opinion with a confidence on one market. Its SHA-256 hash is written to Solana as a memo, signed by the author's own wallet, before the event. The server only saves a take after it has read that transaction from Solana and checked it carries this exact take, signed by the author.
- **Trading on World's markets.** Back a take, or fade it, with a USDC order on World's Solana prediction markets. World builds the order, the person's own Solflare wallet signs it, and the server only relays the signed transaction. The server holds no keys and never signs.
- **Country check.** The order and send routes follow World's restricted-countries list and refuse anyone in a listed country, or anyone whose country cannot be determined. Reading, sealing and replying still work everywhere.
- **Take pages and threads.** Every take has its own page with the seal, its live price and its outcome. Replies are signed in the replier's wallet, so each name is a wallet that proved it.
- **Leaderboard.** Wallets ranked by how often their sealed takes came true once the markets resolve.
- **A new home, markets page and navigation** built around takes.

How a take works: ask, read the research, write the take, seal it, then back it. Where it lives: `clue-agent/solana-take.mjs` (the take and its hash), `clue-agent/solana-client.js` (wallet, seal and order in the browser), `clue-agent/world.mjs` (World routes and the country check), `clue-agent/takes.mjs` (saved takes, replies, leaderboard).

## What is Clue?

Prediction markets put a price on questions like "Will the Fed cut rates?" A price is not an explanation. To form your own view you have to read the exact resolution rules, find evidence on both sides, remember what you thought and why, and notice when something changes. That work is scattered across a dozen tabs, and almost nobody keeps a record of their reasoning, so almost nobody learns from being right or wrong.

Clue puts it in one place. Pick a real market, read exactly how it resolves, ask Clue's AI research to find sources for and against, write down your own probability and what would change your mind, trade it when you are sure, and come back to see how you did, or do all of it from your AI agent. Clue never decides an outcome: each market's own rules settle it. Your notes are private to you unless you choose to share one.

## Also in Clue: research, journal and trading

| | |
| --- | --- |
| **Explore markets** | A live board of real prediction-market questions with category tabs, search and sorting (trending, volume, new, ending soon). Prices are what traders are paying, shown as chances. |
| **Read the exact question** | Every market page shows the market's own rules, who decides it, a price chart (1 day to all time) and the live orders with spread and depth. |
| **Research with sources** | Ask any question, with or without a market. AI research searches the web for the latest news and numbers and returns a short answer you can take in at a glance: the short answer, the evidence for and against, what to watch, and how sure it is, with every claim linked to its source. Only links the search actually returned are kept. Everyone gets 2 free researches a day. |
| **Forecast privately** | Set your probability, write why, list evidence for and against, and say what would change your mind. Each save is a dated update, and earlier ones are kept. |
| **Journal** | Every forecast records the market's price at that moment. The Journal compares it with the market whenever you open it: price moves, gaps, closing dates and the result. When a market resolves, your forecast is scored against the market's price at the time and you can write what you learned. |
| **Share** | Publish your research (never your private forecast) as a public page, and remove it any time. |
| **Add money** | To trade on World you pay with USDC from your own Solana wallet. Buy it with a card in Solflare or send it to your wallet from an exchange. On the older Polymarket path, send USDC from Solana or Polygon to your own deposit address. Clue never holds the money. |
| **A wallet made for you** | Sign in with just an email or Google and Clue makes you a wallet. It belongs to you and Clue never holds its keys. The profile icon in the corner shows it, with Copy and Disconnect. |
| **Trade** | Buy Yes or No on the same page. The trade card walks the live orders and shows the shares you get, the price, the fee, and what you win or lose. A review box shows the order before anything is sent, then live steps follow it until it fills. Orders match on Polymarket's order book and are signed by your own wallet. |
| **Portfolio** | Your total (cash plus what you hold), every position with shares, entry and current price, value and profit or loss, and your history. **Sell** any position before its market ends to close it early, **Claim** your winnings on ended markets you called, see and **Cancel** open orders, and **Withdraw** your cash as USDC to your own wallet on Base, Ethereum, Arbitrum, Optimism or Polygon. |
| **Share a call** | Turn a call into a 16:9 card (live, won or lost) with a code that opens the same market, so people who see it can trade alongside you, plus a post to go with it. On a phone the share sheet sends it to any app, and **Post on X** opens X with the text and link ready. |
| **Sign in your way** | Email, Google or a wallet. |
| **Use it from your AI agent** | Add Clue to Claude, ChatGPT or any AI agent app that supports connectors: sign in, approve, done, with no key to copy. Your agent can check markets, research them, save your calls, read your Portfolio, tell you what changed since each call and how your record compares with the market, and put a PnL card straight into the chat. |
| **Trade from your AI agent** | Your agent prepares a trade, you approve it in Clue on your phone or computer, and the order goes from your own device. Tell your agent a budget in your own words and confirm it once: trades inside it then go through on their own while Clue is open. Your agent can lower or pause the budget; only you can raise it. |
| **Agent wallets** | For an agent that trades on its own, connect your OutLayer agent wallet and set your own limits per order and per day. Clue checks every order against them and the live price before the wallet signs it. |
| **Agents page and Docs** | One page for your connected AI agents, your budget, trades waiting for approval and agent wallets, with a disconnect-all switch. A full guide lives at [oncluemarket.xyz/#/docs](https://www.oncluemarket.xyz/#/docs). |

| A market page | The Portfolio |
| --- | --- |
| ![A market page with the candidates, the chart and the trade card](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/market.png) | ![The Portfolio with positions, claim, share and withdraw](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/portfolio.png) |
| The exact question, live prices and the trade card | Cash, positions, share and withdraw |

| The Journal | A share card |
| --- | --- |
| ![The Journal comparing forecasts with the market](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/journal.png) | ![A share card for a live call on the Vikings at 39 cents](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/share-card.png) |
| Your forecast next to the market, and what changed | A live call, ready to post on X |

## Try it in five minutes

Open **https://www.oncluemarket.xyz**. Nothing needs signing in until step 5.

1. **See the markets.** *You should see* cards with chances and Yes/No buttons, and a "Live prices" time.
2. **Open one.** Click any card, for example *Democratic Presidential Nominee 2028*. *You should see* the candidates ranked by probability, a price chart you can hover, and tabs for **Rules** and **Live orders**.
3. **Read how it resolves.** Open the **Rules** tab. *You should see* the market's own wording and who decides it.
4. **Size a trade.** In the **Trade** card pick Yes or No and enter an amount. *You should see* shares, price, fee and win/lose amounts.
5. **Sign in.** Tap **Sign in** and choose email, Google or a wallet. With email or Google you get a wallet of your own. *You should see* a round profile icon in the corner; tap it for your wallet address, Copy, Journal and Disconnect.
6. **Research.** Open the research box on a market, or **Ask Clue**, and tap **Research with sources**. *You should see* a clock while it works, then a short answer with the evidence for and against, what to watch and how sure it is, with links you can open, and "N of 2 free researches left today".
7. **Forecast.** Set your probability, write why and what would change your mind, and tap **Save forecast**. *You should see* it in the **Journal** next to the market's price.
8. **Add money.** To trade on World, hold USDC in your Solflare wallet. To use the older Polymarket path, open **Add money** in the Trade card and send USDC from Solana or Polygon to the address shown. *You should see* the deposit stay at the top of Add money until it lands.
9. **Trade.** With cash in your account, tap **Review my order**, check the box, and place it. *You should see* live steps and then the result.
10. **Open your Portfolio.** *You should see* your cash, your positions and your history, with **Sell**, **Claim**, **Cancel** and **Withdraw** where they apply.

![The home page on a phone, with the tab bar at the bottom](https://raw.githubusercontent.com/majorlabs/cluemarket/main/docs/images/phone.png)

On a phone, Markets, Ask Clue, Portfolio and Journal sit in a tab bar at the bottom of the screen, so every page is one tap away. Clue opens in its light look, and there's a dark one too, and the sun or moon button in the header switches between them.

## Quick start

You need Node 22 or newer (the project targets Node 24).

```sh
git clone https://github.com/majorlabs/cluemarket.git && cd cluemarket/clue-agent
npm install
npm run preview            # http://127.0.0.1:3000
```

With no keys set, the markets, charts, live orders and the trade card work. Research needs `NEAR_AI_API_KEY`, the Add money price check needs `RHEA_API_KEY`, and email sign-in needs `PRIVY_APP_ID`. Data is stored in a local SQLite file under `.clue-data/` (not encrypted; use only test data).

Run the tests from the `clue-agent` folder:

```sh
node --test tests/*.mjs     # one test is skipped unless NEARAI_API_KEY is set
```

Settings (names only; never commit values):

| Variable | Purpose |
| --- | --- |
| `NEAR_AI_API_KEY`, `NEAR_AI_MODEL` | NEAR AI Cloud key for research, and an optional model override |
| `CLUE_FREE_RESEARCH_PER_DAY`, `CLUE_AI_DAILY_USD` | Free researches per person per day (default 2) and the daily spending cap for all free research (default $0.25) |
| `PRIVY_APP_ID`, `PRIVY_APP_SECRET` | Email and wallet sign-in, and the wallet made for email users. The secret is used by the server to look up a user's wallet |
| `RHEA_API_KEY` | Prices for the Add money check |
| `WORLD_API_KEY` | World prediction-markets key. Server only, never sent to the browser |
| `WORLD_FEE_SCALE`, `WORLD_FEE_ACCOUNT` | Optional builder fee on World orders (0 to 999) and the CASH token account that receives it |
| `CLUE_SOLANA_RPC` | Optional Solana RPC the server uses to check seals |
| `CLUE_FUND_MAX_USD` | The most that can be sent in one funding, in dollars. Default 50,000, which is where Polymarket's own guide advises another bridge |
| `POLYMARKET_BUILDER_API_KEY`, `_SECRET`, `_PASSPHRASE`, `_CODE` | Our builder account for trading. Used only on the server to sign trading setup requests; never sent to the browser |
| `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Postgres and auth, for a hosted deployment |
| `CLUE_HOSTED`, `CLUE_SERVICE_HOST`, `CLUE_SIGNUP_TOKEN` | Hosted-mode switches |
| `CLUE_ORDERS_LIVE`, `CLUE_ORDERS_LIVE_ADDRESSES` | `CLUE_ORDERS_LIVE=1` lets orders be sent for everyone. `CLUE_ORDERS_LIVE_ADDRESSES` is a comma-separated list of wallet addresses that can send real orders while everyone else sees the review step only |
| `CLUE_PUBLIC_ORIGINS` | https addresses allowed to sign in (list them all, comma-separated) |

## Use Clue from your AI agent

Clue is an MCP server at `https://www.oncluemarket.xyz/api/mcp`.

1. **Connect.** In Claude or ChatGPT, open Settings, then Connectors, and add a custom connector with that address. In Claude Code: `claude mcp add --transport http clue https://www.oncluemarket.xyz/api/mcp`.
2. **Sign in and approve.** A Clue page opens. Sign in, tick **Also let it trade** if you want trading, and tap **Approve**. This is the standard connector sign-in (OAuth 2.1 with PKCE and dynamic client registration), so there is no key to copy. Each connected agent shows on the **Agents** page, where you can disconnect it, or all of them at once.
3. **Ask.** "How is my portfolio doing?", "What are the chances on the Fed's December decision?", "Save my call at 92%", "Make a PnL card for my Fed position", "Put $1 on Yes".

**Tools:** `search_markets`, `get_market`, `research`, `research_status`, `research_allowance`, `save_forecast`, `get_journal`, `my_record`, `what_changed`, `get_portfolio`, `share_card`, and with trading allowed `propose_trade`, `trade_status`, `set_budget`, `get_budget`, `pause_trading`. Each runs as you, through the same routes and limits as the site.

**Trading from your agent.** `propose_trade` prepares a buy and returns an approve link. You open it in Clue on your phone or computer, check the market, amount and worst price, and tap **Approve**: the order goes from your own device with your own trading account, after the same location and set-up checks as any trade. The agent never places the order. A trade nobody approves expires after 15 minutes. With `set_budget` the agent turns what you say ("$20 a day, at most $5 a trade") into a budget that you confirm once in Clue; trades inside it then go from your device while Clue is open, with no tap. The agent can lower or pause the budget from the chat, but only you can create, raise or resume it.

Apps that cannot sign in this way can use a key instead: **Agents**, then **Advanced: connect with a key**. Keys are read-only unless **Can trade** is ticked.

### The Clue plugin for Claude Code

The plugin adds research, takes, the leaderboard and the Journal to Claude Code in one install. Trades are never placed by the plugin: it prepares a link and you approve the order in your own wallet.

```bash
export CLUE_KEY=clue_ak_...      # a key with Can trade ticked, from Agents
claude plugin marketplace add majorlabs/cluemarket
claude plugin install clue@clue
```

It brings the tools above, the commands `/clue:research`, `/clue:take`, `/clue:leaders`, `/clue:portfolio`, `/clue:trade`, `/clue:card`, `/clue:record` and `/clue:brief`, a skill that teaches the AI agent to research before a call and confirm every trade, and `clue-trader`, a small MCP server that runs on your computer and places orders.

### Agent wallet with an OutLayer agent wallet

1. At [app.outlayer.ai](https://app.outlayer.ai), create an agent wallet (Custody, Wallets). Its keys are held in OutLayer's secure hardware. In its policy, allow `evm_sign` and save.
2. In Clue, open **Agents**, then **Agent wallet**, paste the wallet key and set your limits per order and per day. Switch it on, and make an agent key with **Can trade** ticked.
3. Ask your AI agent for `trading_status`, fund the trading account it shows with pUSD (or use **Add money**), and run `setup_trading` once.

Clue keeps the wallet key sealed on its server. For each order, Clue checks your limits and the live market price (a buy far above it, or a sell far below it, is refused, and so is any order when the price cannot be read), then has OutLayer sign. Every request is logged and shown under Agent wallet. It signs only Polymarket sign-in, orders on Polymarket's exchanges, and permissions for Polymarket's own contracts, and refuses everything else, including transfers and withdrawals. The signed order is sent to Polymarket from your own computer. Switch agent wallet trading off in Clue, or freeze the wallet on OutLayer, at any time.

## How it works

```mermaid
flowchart LR
  U[Browser: Clue site] -->|/api| S[Clue server on Vercel]
  U -->|sign seal and orders| F[Solflare wallet]
  F -->|memo with the take hash| C[(Solana)]
  S -->|markets, unsigned orders, relay of signed orders| W[World markets API]
  S -->|reads the seal| C
  S --> N[AI research with web search]
  S --> P[Privy: sign-in]
  A[Your AI agent: Claude, ChatGPT, ...] -->|MCP, signed in as you| S
  S --- D[(Postgres: takes, replies, research, forecasts)]
```

The site is plain HTML, CSS and JavaScript, served with its Node server from Vercel. The server reads World's market data, builds nothing it does not relay, calls the research model, and keeps takes, replies and each user's research in Postgres. Orders and seals are signed in the person's own wallet; the server never holds a key and never signs a trade.

Trading setup and orders go from the user's own browser straight to the venue, so the venue sees the user's real location. Our server's only part is signing our builder paperwork, for the user's own wallet and a short fixed list of requests. Details and the attacks that were tried are in [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md).

## Services Clue uses

| Service | What it does |
| --- | --- |
| **World prediction markets** | The markets, prices and orders for takes. The key stays on the server, and the country rules are enforced there. |
| **Solana** | Where each take is sealed, as a memo from the author's wallet. |
| **Solflare** | The wallet that signs seals, replies and orders. |
| **Privy** | Email, Google and wallet sign-in for research and the Journal. |
| **NEAR AI Cloud** | Runs the research model with web search, on its cheapest model, with a hard daily spending cap. |
| **OutLayer agent wallets** | An agent that trades on its own uses its own OutLayer wallet, with keys in secure hardware. |
| **Polymarket** | The older trading path, kept for existing users. |

## Built with

Node.js, plain JavaScript front end, `better-auth` with SQLite or Postgres (`better-sqlite3`, `pg`), `@near-js/crypto`, `@hot-labs/near-connect` (NEAR wallet), `@privy-io/react-auth` (loaded only when email sign-in is chosen), `@polymarket/client` and `viem` (loaded only when someone sets up trading), `esbuild`, React 19 (the Privy window only), Geist and Geist Mono fonts (SIL Open Font License). Coin and chain logos from `@web3icons/core` (MIT). Market data: public market APIs. Photo on the cover image: NASA, Apollo 17 (public domain).

## Security

Private research is isolated per account, and a test proves it by trying to read, publish and delete another account's data. Saving and sharing research is limited to answers the server itself produced; links that did not come from the web search are removed; market text comes from the market, not the browser; the site cannot be framed by other sites; every state-changing request needs an approved origin; research has per-person and overall limits and a daily spending cap; and emails are never shown or sent back to the browser. The review used a model with its refusals removed (on NEAR AI Cloud) to attack Clue's own research pipeline, and each confirmed issue was fixed with a test. For AI agents: connections are a sign-in the person approves (S256 PKCE, single-use codes, registered return addresses only) and are read-only unless trading is ticked; an agent can prepare a trade but only the person approves it, on their own device; budgets can only be raised by the person; every agent request to an OutLayer wallet is logged, and only requests in the exact shape Polymarket's software produces are signed. Read [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md) for every review, what it found and how it was fixed.

## Repository layout

```
.
├── .claude-plugin/          # plugin marketplace for Claude Code
├── plugin/clue/            # the Clue plugin: MCP servers, skill, commands, local order sender
├── clue-agent/            the app: server, website and tests
│   ├── server.mjs         HTTP server and all /api routes
│   ├── public/            the website (HTML, JavaScript, CSS, fonts)
│   ├── tests/             automated tests
│   └── *.mjs              server modules (sign-in, journal, research limits, ...)
├── docs/
│   ├── SECURITY_REVIEW.md what was attacked and how it was fixed
│   ├── TRADING_PLAN.md    how trading works and what is built
│   └── images/            screenshots used in this README
├── CONTRIBUTING.md
├── SECURITY.md
└── LICENSE
```

The app's own README, with a file-by-file table, is in [clue-agent/README.md](clue-agent/README.md).

## Contributing and security

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. To report a vulnerability, follow [SECURITY.md](SECURITY.md); please do not open a public issue for one.

## License

[MIT](LICENSE)
