# Clue on Solana: the plan

This file is the single source of truth for the Solana hackathon work. Both of us edit it. If something here is not marked **Verified**, treat it as not proven. Last updated: Sun Dec 6, 2026 (after the API came back).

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
- Another chain: NEAR Intents delivers USDC to the Solana address.
- Exchange: show address and QR to withdraw USDC.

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
| Wallet client: Solflare connect, seal memo, Jupiter order (`clue-agent/solana-client.js`) | Built and bundled, **not tested against a real wallet** |
| Real $5 Jupiter order | **Not done.** Needs a funded Solflare wallet and the owner's approval |
| Seal memo on mainnet | **Not done** |
| Take composer on the front end | Not started |
| Take page and share link | Not started |
| Thread, leaderboard, baskets | Not started |
| World ID | Not started. Needs the owner's key through a safe route |
| Add funds sheet (swap, receive, Intents to Solana) | Not started |
| Live API | **Back.** Served by Vercel on `www.oncluemarket.xyz`. Discover, events, funding options, OAuth and the Polymarket builder config answer. Research, sign-in and the portfolio are **not yet tested** (they need a signed-in session) |
| Server on Vercel (`clue-agent/api/index.mjs`) | Built. Ran on `clue-solana`, failed only for lack of a database and env vars |
| Main site pointed at the Vercel server | **Done** (PR 98 merged, Neon connected, env vars set) |

## Open items

1. Sign in on the live site and run one research question. Report what happens. Not tested yet.
2. Add the site origin to Privy's allowed origins if sign-in is refused.
3. `ONECLICK_JWT` was never on the old Railway list. Intents funding worked without it before. Left unset.
4. Rotate the Privy secret, NEAR AI key and Rhea key. Their values were shared in chat.
5. A Jupiter API key (secure form) and a small funded Solflare wallet for the first real Solana order.
6. World ID key, by a safe route, when we get to that step.

## Order of work

1. Server back up on the main site. Done.
2. Take composer, seal and back/fade on screen.
3. Take page and share link.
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
- Secrets never go in the repo or the chat.
- Nothing is posted publicly or spent without a yes.
