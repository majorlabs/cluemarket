# Clue on Solana: the plan

This file is the single source of truth for the Solana hackathon work. Both of us edit it. If something here is not marked **Verified**, treat it as not proven. Last updated: Sun Dec 6, 2026.

**Deadline:** Tue Dec 8, 2026, 4:00pm ET. Judges: World, Phoenix, Solflare. Judging question: could this be a real product that people will actually use.
Nothing is submitted until the owner confirms the exact payload.

## What Clue is now

Follow forecasters who can prove they were right, and trade with them in one tap.

1. Ask a question. Clue researches it with a source for every point.
2. See the live Jupiter price. Write a take with a confidence.
3. The take is hashed and sealed on Solana from your own wallet before the event.
4. Back it with real money through Jupiter, signed in Solflare. Others back it, fade it, or argue under it.
5. When the market resolves your record updates. The leaderboard ranks verified humans only.
6. A basket copies a proven forecaster's open takes in one signature.

Orders are signed on the person's own device. Nothing is sent from the server.

## Funding (all routes end as USDC in the person's Solana wallet)

- Already holds USDC: show balance, trade.
- Holds SOL or another token: swap to USDC with Jupiter, signed in the wallet.
- Card: link to Jupiter Deposit or Solflare buy, address filled in.
- Another chain: NEAR Intents delivers USDC to the Solana address. **To verify:** today Intents funds pUSD on Polygon, and Solana is only supported as a source and a refund address in `intents.mjs`. Whether Intents can deliver USDC to Solana has to be checked against the 1Click API before we promise it.
- Exchange: show address and QR to withdraw USDC.

## APIs and keys: what each is for

"Set" means the variable exists on the Vercel project `clue-research-preview` (production). Keys live only there, never in the repo.

| Service | What we use it for | Where in Clue | Variable | State |
| --- | --- | --- | --- | --- |
| **NEAR AI Cloud** | Runs the research privately and returns the sourced answer | Ask Clue, the evidence behind each take | `NEAR_AI_API_KEY`, `NEAR_AI_MODEL` | Set |
| **Privy** | Sign-in by email, Google or wallet, and the app's accounts | Sign in, Journal, research limits | `PRIVY_APP_ID`, `PRIVY_APP_SECRET` | Set. The site origin must be in Privy's allowed origins |
| **Neon Postgres** | The database: accounts, saved research, research jobs, and later takes, threads and the leaderboard | Everything that is saved | `DATABASE_URL` | Connected |
| **Better Auth** | Session security | Sign-in | `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Set |
| **Seal secret** | Encrypts wallet material the server stores for agent wallets | AI agent connection | `CLUE_SEAL_SECRET` | Set (new value; the old database is gone, so nothing was sealed with the old one) |
| **Jupiter Prediction API** | Solana market prices and the unsigned order the person signs | Take composer, Back and Fade | none today, optional `x-api-key` | Works without a key at 0.5 requests a second. A key is needed for real traffic. A key in browser code is visible, so the plan is to keep reads keyless and put a key behind a small server route only if we hit the limit |
| **Solana RPC** | Latest blockhash, sending the signed transaction, confirming it | Seal and Back | none (public RPC, set in `solana-client.js`) | Works. A paid RPC (for example Helius) is the upgrade if the public one gets rate limited |
| **Solflare** | The wallet that signs the seal and the orders | Connect, Seal, Back | none | Browser wallet, no key |
| **World ID** | Proves one real human per ranked account, so the leaderboard cannot be won with many wallets | Verified badge, leaderboard | `WORLD_APP_ID`, `WORLD_RP_ID`, `WORLD_RP_SIGNING_KEY` | **Not set. See below** |
| **Phoenix** | Perps. Stretch only | Not planned | not needed yet | Spare time only |
| **NEAR Intents (1Click)** | Funding from other chains | Add funds | `ONECLICK_JWT` (optional, the code only sends it if present) | Not set. It was not on the old Railway list and funding worked before |
| **Rhea** | Price quotes for the Polymarket funding path (USDC on Ethereum, Base, Optimism into pUSD on Polygon) | Polymarket Add money quote | `RHEA_API_KEY` | Set. Not used by the Solana path |
| **Polymarket builder keys** | Order attribution and relay for the Polymarket path | Polymarket trading | `POLYMARKET_BUILDER_API_KEY`, `_SECRET`, `_PASSPHRASE`, `_CODE` | Set. Not used by the Solana path |
| **Live orders switch** | Allows real Polymarket orders for listed wallets only | Polymarket trading | `CLUE_ORDERS_LIVE_ADDRESSES` | Set |

### World ID: what is needed and where it goes

Read from World's own docs (docs.world.org, IDKit integration guide). Three values come from the World Developer Portal when the app is created:

- `app_id` (public). Goes in the browser, in the IDKit request.
- `rp_id` (public). Goes in the browser request and in the server's verify call.
- `signing_key` (secret). Server only. It signs each proof request so nobody can impersonate Clue.

How it fits in Clue, three small pieces:

1. A server route `/api/world/rp-signature` that signs a request with the signing key.
2. A "Verify you are human" button in the browser using World's IDKit.
3. A server route `/api/world/verify` that forwards the proof to `https://developer.world.org/api/v4/verify/{rp_id}`, checks the environment is production, and stores the **nullifier** in Neon so one person counts once. Verified people get the badge and appear on the leaderboard.

The verify call needs no API key. If the "World API key" you hold is something else, tell me what its Developer Portal label says, because the integration guide asks for `app_id`, `rp_id` and the signing key, not an API key. The Developer Portal also has a simulator and a staging mode for testing before production.

## Kept, cut, deferred

| Feature | Decision | Why |
| --- | --- | --- |
| Research with sources | Keep | The evidence behind each take |
| Sealed takes on Solana | Build | The core |
| Back / fade through Jupiter | Build | Real trading |
| Thread under each take | Build | Social, from Fora |
| Leaderboard | Build | Falls out of sealed takes |
| Baskets | Build | One signature for several takes, from Cesto |
| World ID | Build | One verified human per ranked account |
| Journal | Keep | Private view of the same record |
| MCP agent connection | Keep | Already built |
| Polymarket trading path | Out of the main flow, code stays | The product is Solana-first |
| Pooled money | Cut | Would mean holding funds |
| Create-market | Cut | An empty market is useless |
| Perps (Phoenix) | Only with spare time | Stretch |

## Status

| Item | State |
| --- | --- |
| Take record, hash, seal text, Jupiter helpers (`clue-agent/solana-take.mjs`) | **Verified** by unit tests |
| Wallet client: Solflare connect, seal memo, Jupiter order (`clue-agent/solana-client.js`) | Built. Tested in a browser with Jupiter and the wallet mocked. **Not tested with a real wallet** |
| Take composer (`#/take`, "Make a take" on each market) | Built and browser-tested with mocks. PR 99 |
| Real seal on mainnet | **Not done.** Needs a Solflare wallet with a little SOL |
| Real $5 Jupiter order | **Not done.** Needs a funded Solflare wallet and the owner's approval |
| Take page and share link | Not started. Needs server storage |
| Thread, leaderboard, baskets | Not started |
| World ID | Not started. Needs `app_id`, `rp_id` and the signing key |
| Add funds sheet (swap, receive address, Intents to Solana) | Not started |
| Live API | **Back.** Served by Vercel on `www.oncluemarket.xyz`. Discover, events, funding options, OAuth and the Polymarket builder config answer. Research, sign-in and the portfolio are **not yet tested** (they need a signed-in session) |
| Main site pointed at the Vercel server | **Done** (PR 98 merged, Neon connected, env vars set) |

## Open items

1. Sign in on the live site and run one research question. Report what happens. Not tested yet.
2. Add the site origin to Privy's allowed origins if sign-in is refused.
3. World: create the app in the Developer Portal (or tell me what you already have) and add `WORLD_APP_ID`, `WORLD_RP_ID`, `WORLD_RP_SIGNING_KEY` to Vercel.
4. A small funded Solflare wallet for the first real seal and the first $5 order.
5. Decide on a Jupiter API key only if the keyless limit gets in the way.
6. Check that NEAR Intents can deliver USDC to a Solana address before we promise it.

## Order of work

1. Server back up on the main site. Done.
2. Take composer, seal and back on screen. Built, PR 99.
3. Take page and share link (needs the takes table in Neon).
4. Add funds sheet.
5. Thread, leaderboard, baskets.
6. World ID.
7. Video, README "What's new", submission after the owner confirms.

## What is new, for the submission text

Existing before the hackathon: research, the Journal, Polymarket trading, NEAR Intents funding, the MCP agent connection.
Built during the hackathon: sealed takes on Solana, backing and fading through Jupiter, Solana funding, the leaderboard, threads, baskets and the World ID check.

## Rules we follow

- Commit as Datweb3guy. No AI attribution lines.
- No disclaimers in the product or the posts.
- Orders go from the user's own device.
- Keys never go in the repo. They live in the Vercel project settings.
- Nothing is posted publicly or spent without a yes.
