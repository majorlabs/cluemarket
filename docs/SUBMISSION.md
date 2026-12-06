# Hackathon submission draft: Clue Markets

Track: Perps and Prediction Markets. Live: https://www.oncluemarket.xyz. Code: https://github.com/majorlabs/cluemarket (MIT).

## One line
Call it. Prove it. Pick a side on markets that end in minutes, sealed on Solana before the result, scored when they end, kept in a record nobody can edit.

## The problem
Everyone online "called it" after the fact. Nobody can tell a good forecaster from a lucky or dishonest one, because screenshots can be faked and deleted. Prediction markets show a price, not who was right.

## What it does
1. Home page lists markets ending soon: 5, 15 and 60-minute crypto, daily weather, sports.
2. Tap Up or Down. The call is written to Solana as a signed memo (SHA-256 of the call). The server saves it only after reading that transaction from the chain.
3. When the market ends the call is scored. You get a streak, a hit rate and a place on today's leaderboard.
4. Optional: trade the same market with USDC through World. Winnings arrive as CASH.
5. Practice mode (pretend $1,000, real prices) works with no wallet from any country, so anyone can try it.
6. AI agents (Claude, ChatGPT, Cursor, Claude Code) can search markets, read calls and prepare a trade you approve, through MCP and a plugin.

## Why Solana
A seal must be cheap, fast and public. A Solana memo costs a fraction of a cent and confirms in seconds, so one-tap calls on a 5-minute market are possible. Trades settle in USDC and CASH on Solana. Embedded wallets (Privy) and Phantom/Solflare mean no seed phrase is needed to start.

## What was built during the hackathon (Dec 1 to Dec 8, 2026)
Everything on Solana: wallets, trading through World, sealed calls and verification, leaderboard with streaks, the Calls front page, Practice mode, Send/CASH/History, MCP tools and plugin updates, and an audit. Earlier work reused: AI research, Journal, accounts shell, share-card renderer. See the README for the list.

## Honest limits
- Real trading follows World's country list (not the US and a short list of others). Calls and Practice have no such limit.
- A new wallet needs about 0.01 SOL to seal a call until a fee sponsor is added.
- Signed buy, sell and CASH payout have not been run end to end by the team from an allowed country yet.

## Demo video script (about 90 seconds)
- 0:00 "Everyone calls it after the fact. Here you call it first." Show the Calls page, countdowns running.
- 0:12 Tap Up on a 5-minute BTC market. Wallet approves. Show "Sealed" and the Solscan link.
- 0:30 Open the Solscan memo: "This is the call, on-chain, with a timestamp. The server will not save it unless it finds this."
- 0:42 Jump to a market that has just ended: "Called it", streak goes to 2.
- 0:55 Leaderboard, Today tab: ranked by hit rate, streaks shown.
- 1:05 Practice mode: no wallet, any country.
- 1:15 Claude (MCP): "What ends soon?" then "draft a call", which it seals only when you approve.
- 1:27 Close: "Call it. Prove it. oncluemarket.xyz".
