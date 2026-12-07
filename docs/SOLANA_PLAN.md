# What was built for the hackathon

Solana Perps and Prediction Markets hackathon, Dec 1 to Dec 8, 2026. This file says what Clue is, how it uses Solana, what has been verified and what has not. It replaces the earlier plan, which described a design the product no longer follows.

## The product in one line

A prediction game you play with friends and AI. Call the next move on markets that end in minutes, alone or in a room with friends and AI players. Calls are sealed on Solana before the result and scored when the market ends. Real trading on the same markets goes through World.

## Where Solana is used

| Part | How |
| --- | --- |
| **Seal** | A take or call is a SHA-256 hash written as a memo transaction signed by the author's own wallet. The server saves it only after reading that transaction from Solana and checking the signer, the date, that the market was open and that the price is the market's. |
| **Trades** | World builds an unsigned order, the person's wallet signs it, and the server only relays it to World's lander. USDC in, outcome tokens held, winnings paid as CASH (World's dollar token) to the same wallet. |
| **Rooms** | A real trade made from a room is counted only after the server reads its transaction from Solana: it worked, was signed by the wallet linked to that person (by a signed message), gave that wallet shares of this side of this market, was under 15 minutes old and before the market closed. The same transaction cannot count twice. |
| **Wallets** | Privy embedded Solana wallets for email and Google users; Phantom, Solflare and others connect through the same sign-in. The server holds no keys and signs nothing. |
| **Send** | USDC, SOL or CASH sent from the person's wallet to any address, signed in the wallet. |

## Services

| Service | Used for |
| --- | --- |
| World prediction markets | Markets, prices, charts, positions, order building, the lander and the restricted-country list |
| Solana (public RPC) | Reading seals and room trades, balances |
| Privy | Sign-in and embedded wallets |
| NEAR AI Cloud | The research model behind Ask Clue and the evidence on takes |
| Vercel and Neon | Hosting and Postgres |

## What was built

Markets, market pages, buy and sell, Portfolio with History, Send and CASH winnings, sealed takes with replies, the leaderboard with streaks and Today / All time, share cards, the Journal, Calls (the home page), Rooms (duels, game nights, chats, real trades, X posts by link), Practice mode, the MCP server and Claude Code plugin (including `get_history`), welcome notice, in-app docs, fees and terms.

Existing before the hackathon: AI research with sources, the private Journal, accounts and sign-in plumbing, the MCP server and OAuth, the share-card renderer, the site shell. The older Polymarket trading code was removed from the product on Dec 6.

## Verified

- 160 automated tests, 159 pass, 1 skipped by design.
- Forgery tests: seals made after the result, with a false price, by the wrong signer or replayed are refused.
- A real unsigned $5 order was built from World's API. The market list, prices and charts read live data.
- Browser runs at phone width: Calls, a duel between two separate browsers, practice mode, the welcome notice, no horizontal overflow and no page errors.
- The audit of Dec 6 (see AUDIT.md). Calls, Rooms, Practice and Send came after it and have unit and browser tests but have not been scanned again.

## Not verified

- A real signed buy, sell, seal and CASH payout. The build server is on a US IP that World's trade routes refuse, and the test wallet is empty. It needs a person in an allowed country with about $2 USDC and a little SOL.
- A real trade made from inside a room, for the same reason.
- Reading a real X post (X's public oEmbed address), a real phone, and Phantom, Solflare and Jupiter wallets on a real device.

## Decisions

- Real trading follows World's country list and fails closed. Reading, calls in rooms and Practice mode work everywhere.
- Money is never pooled. Each person trades from their own wallet and gets winnings there.
- No fee of its own on trades. A builder fee exists in code and is off.
- A new wallet needs about 0.01 SOL to seal a call. Sponsoring the fee needs a funded server wallet, which is not set up.
