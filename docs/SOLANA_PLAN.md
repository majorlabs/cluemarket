# Clue on Solana: the plan

This file is the build plan for Clue Markets in the Solana Perps and Prediction Markets hackathon, and it is kept up to date as the work goes on. If something here is not marked **Verified**, treat it as not proven. Last updated: Sun Dec 6, 2026.

**Deadline:** Tue Dec 8, 2026, 4:00pm ET. Judges: World, Phoenix, Solflare. Judging question: could this be a real product that people will actually use.
Nothing is submitted until the owner confirms the exact payload.

## Correction (Dec 6)

Earlier in this file "World" was read as World ID, the identity product. That was wrong. The key World Support sent is for **World Prediction Markets**, their trading platform on Solana (docs.world.xyz). World ID is a different product with its own portal and is not what this hackathon gave us. The World ID plan is parked, see below.

## What Clue is now

Follow forecasters who can prove they were right, and trade with them in one tap.

1. Ask a question. Clue researches it with a source for every point.
2. See the live price. Write a take with a confidence.
3. The take is hashed and sealed on Solana from your own wallet before the event.
4. Back it with real money, signed in Solflare. Others back it, fade it, or argue under it.
5. When the market resolves your record updates and the leaderboard ranks it.
6. A basket copies a proven forecaster's open takes in one signature.

The person's wallet signs every trade on their own device. Our server never holds keys and never signs.

## Trading venue: World (recommended) or Jupiter

Read from World's own docs, verified, not guessed:

- **Auth:** every request carries the key in an `x-api-key` header. All production deployments must send one. World's docs say browser apps must proxy through a backend so the key stays server-side.
- **Endpoints:** Order API `https://quote-api.world.xyz`, Metadata API `https://api.world.xyz`, transactions go to `https://lander.world.xyz` (not straight to an RPC).
- **Trading:** `GET /order` returns a ready-to-sign transaction. The wallet signs it, the signed transaction goes to Lander. World's "Trade From a Browser" recipe is exactly this, with two small server routes (`/api/order`, `/api/send`) that only add the key. The server relays; it cannot sign.
- **Funding is built into the order:** `inputMint` can be CASH (World's settlement token) or **any SPL token, including native SOL**. It routes input token to CASH to the outcome token in one transaction, about 50 ms extra. So a person holding SOL buys a YES in one signature. No swap step, no deposit address, no waiting.
- **Builder fee:** pass `platformFeeScale` (0 to 999) and a CASH `feeAccount` on `/order` and Clue earns a fee on every trade, collected inside the same transaction. That is real revenue.
- **Data:** series, events, markets, orderbooks, candlesticks, price history, trades, positions per wallet, search, categories, live sports scores, WebSocket price and live-state streams. Auto redemption of winning tokens. Sell any time while the market has a bid.
- **Market types:** Up/Down, Match Result, Tournament Winner, Chainlink markets. Sports and crypto heavy, a narrower catalogue than Jupiter's mirror of Polymarket.

Recommendation: **World is the single trading venue for the hackathon.** It is a judge's own platform, the key was issued for this hackathon, funding with any token is one signature, and the builder fee makes it a business. Jupiter stays in the repo, out of the main flow. One venue keeps the product focused. Takes work on any World market; research still answers any question, and a question maps to a World market through World's search.

### Requirement from World: geo-blocking (needs the owner's decision)

World's "Restricted Countries" page says builders integrating through an interface are responsible for **geo-blocking the United States and every restricted jurisdiction** and for taking reasonable steps that users are not restricted persons. Failure may lead to **revocation of API access**. The list: Australia, Belarus, Belgium, Burundi, Central African Republic, Cuba, DR Congo, Ethiopia, France, Germany, Iran, Iraq, Italy, Japan, Lebanon, Libya, Myanmar, Netherlands, Nicaragua, North Korea, Poland, Russia, Singapore, Somalia, South Sudan, Sudan, Syria, Taiwan, Thailand, United Kingdom, United States, Venezuela, Yemen, Zimbabwe, plus comprehensively sanctioned places.

What this means for the build: the two server routes (`/api/order`, `/api/send`) must refuse traffic from those countries, using the country the host reports for each request. We follow the rule as written. We do not route around it, and the server never trades on anyone's behalf. Jupiter's API has its own regional rejections on buys, so choosing Jupiter does not remove the issue.

**Owner decision needed:** build on World with this obligation, or stay on Jupiter.

## Funding

With World as the venue, funding is part of the trade:

1. **Holds USDC, SOL or any Solana token:** pay with it directly in the order. One signature.
2. **Needs to get tokens into the wallet:** hand off to Jupiter Deposit (jup.ag/deposit) or Solflare's buy, which cover other networks, exchanges and card. **To verify:** whether the link takes a prefilled address.
3. **From an exchange:** show the Solana address and a QR. The wait is the exchange's.

Decision (owner, Dec 6): NEAR Intents is not part of the Solana flow. It stays only on the old Polymarket path.

## APIs and keys: what each is for

"Set" means the variable exists on the Vercel project `clue-research-preview` (production). Keys live only there, never in the repo.

| Service | What we use it for | Where in Clue | Variable | State |
| --- | --- | --- | --- | --- |
| **World Prediction Markets** | Markets, prices, orders, positions, live scores, builder fee | Take composer, Back, Positions | `WORLD_API_KEY` | **Set.** Server-side only |
| **NEAR AI Cloud** | Runs the research privately and returns the sourced answer | Ask Clue, the evidence behind each take | `NEAR_AI_API_KEY`, `NEAR_AI_MODEL` | Set |
| **Privy** | Sign-in by email, Google or wallet, and the app's accounts | Sign in, Journal, research limits | `PRIVY_APP_ID`, `PRIVY_APP_SECRET` | Set. The site origin must be in Privy's allowed origins |
| **Neon Postgres** | The database: accounts, saved research, research jobs, and later takes, threads and the leaderboard | Everything that is saved | `DATABASE_URL` | Connected |
| **Better Auth** | Session security | Sign-in | `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Set |
| **Seal secret** | Encrypts wallet material the server stores for agent wallets | AI agent connection | `CLUE_SEAL_SECRET` | Set |
| **Solana RPC** | Latest blockhash, reading balances, confirming | Seal, Back | none (public RPC in `solana-client.js`) | Works. A paid RPC is the upgrade if it gets rate limited |
| **Solflare** | The wallet that signs the seal and the orders | Connect, Seal, Back | none | Browser wallet, no key |
| **Jupiter Prediction API** | Alternative venue with the wider Polymarket mirror | Not in the main flow | none | Code in repo, parked |
| **Phoenix** | Perps. Stretch only | Not planned | not needed yet | Spare time only |
| **World ID** | Proof of one human per account | Parked | `app_id`, `rp_id`, signing key from World's Developer Portal | Not part of the hackathon key. Not started |
| **NEAR Intents (1Click)** | Funding from other chains | Old Polymarket path only | `ONECLICK_JWT` (optional) | Not set, not needed |
| **Rhea** | Quotes for the Polymarket funding path | Polymarket Add money | `RHEA_API_KEY` | Set. Not used by the Solana path |
| **Polymarket builder keys** | Order attribution for the Polymarket path | Polymarket trading | `POLYMARKET_BUILDER_*` | Set. Not used by the Solana path |
| **Live orders switch** | Allows real Polymarket orders for listed wallets | Polymarket trading | `CLUE_ORDERS_LIVE_ADDRESSES` | Set |

### World ID: parked

The leaderboard idea needed one verified human per ranked account. World ID would do that, but it is a separate World product with its own app setup, and the hackathon key does not cover it. Alternatives that fit the product better: rank takes that carry real money behind them, since a sealed take with a real stake is the cost that stops one person making many. Decide after the trade path works.

## Kept, cut, deferred

| Feature | Decision | Why |
| --- | --- | --- |
| Research with sources | Keep | The evidence behind each take |
| Sealed takes on Solana | Build | The core |
| Back / fade through World | Build | Real trading, funding built in |
| Thread under each take | Build | Social, from Fora |
| Leaderboard | Build | Falls out of sealed takes |
| Baskets | Build | One signature for several takes, from Cesto |
| Builder fee | Build | Revenue, one parameter on the order |
| World ID | Parked | Separate product, not covered by the key |
| Journal | Keep | Private view of the same record |
| MCP agent connection | Keep | Already built |
| Polymarket trading path | Out of the main flow, code stays | The product is Solana-first |
| Pooled money | Cut | Would mean holding funds |
| Create-market | Cut | An empty market is useless |
| Perps (Phoenix) | Only with spare time | Stretch |

## Status

| Item | State |
| --- | --- |
| Take record, hash, seal text (`clue-agent/solana-take.mjs`) | **Verified** by unit tests |
| Jupiter order helpers in the same file | Verified by unit tests, venue parked |
| Wallet client: Solflare connect, seal memo, Jupiter order (`clue-agent/solana-client.js`) | Built. Tested in a browser with Jupiter and the wallet mocked. **Not tested with a real wallet** |
| Takes list and composer (`#/takes`, `#/take?m=<ticker>`) | Built on World's live markets. Browser-tested against the real World API with the wallet mocked, for an allowed and a blocked country |
| World server routes (`/api/world/events`, `market`, `order`, `send`, `access`) with the country check (`clue-agent/world.mjs`) | **Built and tested** (7 unit tests, full suite passes). A real unsigned $5 order was built from World's API (USDC to YES tokens). Not signed or sent |
| Real seal on mainnet | **Not done.** Needs a Solflare wallet with a little SOL |
| Real order | **Not done.** Needs a funded wallet and the owner's approval |
| Take page and share link (`#/t/<id>`), saved in Neon | **Built.** The server reads the seal off Solana before saving. Tested with a fake RPC and a tampered take (refused). Not tested with a real seal |
| Replies, leaderboard, forecaster pages | **Built.** Replies are signed with the wallet (verified server-side, unit tested). Leaderboard ranks resolved takes by hit rate. Not tested with a real wallet |
| Research feeding a take | **Built.** The composer has a research box; the sources you keep are sealed inside the take and shown on its page. Needs a signed-in session to run research, so not yet tested live |
| Follow and a Following feed | **Built.** Follows are kept in the viewer's own browser (not on the server). Server returns takes for up to 20 wallets |
| Back all of a forecaster's open takes (the basket) | **Built as one wallet approval for several orders.** Each order is its own World trade, signed in the wallet. The order build was tested against the live World API; signing was mocked, not tested with a real wallet |
| Wallet balance and what to do when USDC is short | **Built.** Shows USDC and SOL after connecting, and a plain message with the wallet address when USDC is too low. No in-app card purchase; it points to Solflare's own buy |
| New home, navigation and wording without NEAR branding | **Done.** NEAR AI Cloud stays as a credit because the research runs on it. NEAR Intents and the NEAR sign-in are gone from the UI |
| Add funds sheet | Not started. With World it is mostly "pay with any token" plus a hand-off link |
| Live API | **Back.** Served by Vercel on `www.oncluemarket.xyz` |
| Email sign-in on the live site | **Verified Dec 6.** Privy emailed a code, the code signed in, the profile icon and a made-for-you wallet (an Ethereum address, so it cannot sign Solana takes) appeared |
| Research on the live site | **Verified Dec 6.** One question returned a sourced answer with 13 links, for and against |
| Pay with SOL | **Built.** World accepts SOL as the paying token. The page prices the dollar amount in SOL (Jupiter price, 1% buffer). A SOL-paid quote was built from World's live API. Not signed or sent |
| Pay by card | **Coming soon** (shown as such in Portfolio and the docs; Solflare's own buy is the card route today). Not built. Needs an on-ramp account (MoonPay, Transak, Ramp or Stripe) and its key; the widget can then open with the wallet address filled in |
| Main site pointed at the Vercel server | **Done** (PR 98 merged, Neon connected, env vars set) |

## Open items

1. **Decided Dec 6:** build on World with its country check. The list was re-read from docs.world.xyz/countries and matches.
2. Sign in on the live site and run one research question. Report what happens. Not tested yet.
3. Add the site origin to Privy's allowed origins if sign-in is refused.
4. A small funded Solflare wallet for the first real seal and the first order.
5. A CASH token account for the builder fee, once we turn the fee on (World rejects a missing one).
6. Check whether Jupiter Deposit accepts a prefilled address.

## Order of work

1. Server back up on the main site. Done.
2. Take composer. Built, PR 99.
3. World path: markets, order and send routes, country check, composer. **Built.** Waiting on a real signed order from a funded wallet.
4. Take page and share link. **Built.**
5. Replies and leaderboard **built**. Baskets and the builder fee still open.
6. Video, README "What's new", submission after the owner confirms.

## What is new, for the submission text

Existing before the hackathon: research, the Journal, Polymarket trading, the MCP agent connection.
Built during the hackathon: sealed takes on Solana, trading on World's Solana markets with any token, the leaderboard, threads, baskets and the builder fee.

## Rules we follow

- Commit as Datweb3guy. No AI attribution lines.
- No disclaimers in the product or the posts.
- Orders are signed on the user's own device. The server only relays what the wallet signed.
- Keys never go in the repo. They live in the Vercel project settings.
- We follow World's country rules as written. We do not route around them.
- Nothing is posted publicly or spent without a yes.

## Hackathon rules (read from hackathons.solana.com, Dec 6)

- Individuals and teams, one submission per team. Closes Tue Dec 8, 4:00pm ET. Judging through Dec 15.
- New projects and new features on existing projects are both welcome, but **only work built during the hackathon is judged**. The description must say what was added during it. Open-source parts are fine if declared.
- Submit with at least one link: GitHub, live demo or video. Edits allowed until close.
- Judges look for: a real user and problem, a working end-to-end demo, a reason it belongs on Solana, quality of execution.
- The page lists no country restrictions on who may enter, and bans nothing in particular. Payout terms are not on the page. **To check before submitting:** whether the Solana Foundation sets its own eligibility or payout rules by country.
- Not a rule, but a risk: World's trading is blocked in the US and the countries above. A US entrant can still enter, and the product still works for sealed takes there.


## Solana wallets through Privy (Dec 6)

- Email and Google sign-in now ask Privy for a Solana wallet as well as the Ethereum one (`embeddedWallets.solana.createOnLogin`). Phantom, Solflare and other Solana wallets connect through Privy's own connectors (`toSolanaWalletConnectors`).
- The take, reply and order code signs with that wallet (`window.cluePrivySolana`), and falls back to Solflare in the browser.
- The account menu shows the Solana address. `/api/privy/wallet` returns both `wallet` (Ethereum) and `solana`.
- Privy dashboard: embedded Solana wallets must be enabled for the app (Wallets, Embedded wallets, Solana). The public app config showed creation off for both chains on Dec 6.

## Core product restored (Dec 6)

Clue is a prediction market first. Takes, the leaderboard and Follow are a layer on top of the markets.

- Home is the market board: categories (crypto, culture, economy, finance, politics, sports, weather) from World, live Yes and No prices, search, and the latest takes underneath. A switch moves between Solana (World) and Polygon (Polymarket).
- Each market has its own page `#/m/<ticker>`: chance, Buy Yes or No (pay with USDC or SOL), your position with Sell and Share, takes on that market, Make a take, Research it.
- Portfolio `#/portfolio` shows World positions read from World's positions API (value, profit, Sell, Share card), with the wallet address and balances. The Polymarket portfolio is at `#/portfolio/polymarket`.
- Sell is one `/order` call with the outcome token as input and USDC as output. World needs a bid on that side; the page says so when there is none.
- Share cards for positions reuse the existing card. A take page has Share on X and Copy link.
- Still to do: the Claude Code plugin and MCP tools reading and backing takes; a real signed order and sell from a funded wallet.

## One product (Dec 6, later)

- The Solana product is the product. The Polygon / Polymarket switch is gone from the board, market pages and Portfolio. The Polymarket pages still open by direct link (`#/board`, `#/portfolio/polymarket`) for people who already use them, and the code is listed as built before the hackathon.
- Event images were blocked by the page's content security policy, which only allowed Polymarket's image host. World's image host is allowed now.
- MCP and the Claude Code plugin are Solana-first: `search_markets` and `get_market` read World by default; new tools `list_takes`, `get_take`, `leaderboard`, `take_card`, `draft_take` and `prepare_back`. `get_portfolio` returns Solana positions. The assistant never buys or seals: it returns a link and the person approves in their own wallet.
- Take cards: a take page has Make a card (image, X post, share sheet), Share on X and Copy link. The same card is available to assistants through `take_card`.
- A link can prefill a market page (`?side=no&usd=10`) and the take composer (`?t=...&side=...&conf=...`).

## Old pages retired (Dec 6)

The pages of the earlier Polymarket version (`#/board`, `#/event/...`, `#/portfolio/polymarket`, `#/approve/...`, `#/budget/...`) no longer render. Their links redirect to the markets board, the Portfolio or Agents. Paying by card inside Clue is shown as coming soon, with Solflare's buy as the card route today.
