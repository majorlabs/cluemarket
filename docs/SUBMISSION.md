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
4. Play it with friends in a **Room**: a duel ("I say Up, you?"), a game night (every market of one match) or an open chat, all from one link. Anyone joins with just a name, free, from any country. A scoreboard shows who is right.
5. Put real money on it from inside a room. The trade is made on World from the player's own wallet; the room counts it only after the server reads the transaction off Solana and checks wallet, side, market and time. Money is never pooled: winnings go to the same wallet as CASH, and Send moves them anywhere.
6. Paste the link of an X post to bring the argument into a room (read through X's public embed, no X API key).
7. Practice mode (pretend $1,000, real prices) works with no wallet from any country, so anyone can try it.
8. AI agents (Claude, ChatGPT, Cursor, Claude Code) can search markets, read calls and prepare a trade you approve, through MCP and a plugin.

## Why Solana
A seal must be cheap, fast and public. A Solana memo costs a fraction of a cent and confirms in seconds, so one-tap calls on a 5-minute market are possible. Trades settle in USDC and CASH on Solana. Embedded wallets (Privy) and Phantom/Solflare mean no seed phrase is needed to start.

## What was built during the hackathon (Dec 1 to Dec 8, 2026)
Everything on Solana: wallets, trading through World, sealed calls and verification, leaderboard with streaks, the Calls front page, Rooms (free and real-money), Practice mode, a phone-sized layout, Send/CASH/History, MCP tools and plugin updates, and an audit. Earlier work reused: AI research, Journal, accounts shell, share-card renderer. See the README for the list.

## Honest limits
- Real trading follows World's country list (not the US and a short list of others). Calls and Practice have no such limit.
- A new wallet needs about 0.01 SOL to seal a call until a fee sponsor is added.
- Signed buy, sell, CASH payout and a real-money room trade have not been run end to end by the team from an allowed country yet (World blocks our US server; unit tests cover reading a trade off a transaction and refusing the wrong wallet).
- Reading an X post depends on X's public embed and may fail for some posts; the room still works without it.
- Rooms identify free players by a secret kept in the browser, so clearing site data loses that identity.
- The scanner audit predates Calls, Rooms and Practice; they have unit tests and browser runs but were not re-scanned.

## Demo video script (about 90 seconds)
- 0:00 "Everyone calls it after the fact. Here you call it first." Show the Calls page, countdowns running.
- 0:12 Tap Up on a 5-minute BTC market. Wallet approves. Show "Sealed" and the Solscan link.
- 0:30 Open the Solscan memo: "This is the call, on-chain, with a timestamp. The server will not save it unless it finds this."
- 0:42 Jump to a market that has just ended: "Called it", streak goes to 2.
- 0:55 Leaderboard, Today tab: ranked by hit rate, streaks shown.
- 1:00 Challenge a friend: open a duel room, friend joins with a name, scoreboard and chat.
- 1:08 Practice mode: no wallet, any country.
- 1:15 Claude (MCP): "What ends soon?" then "draft a call", which it seals only when you approve.
- 1:27 Close: "Call it. Prove it. oncluemarket.xyz".
