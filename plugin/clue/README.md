# Clue for Claude Code

Find markets to call, challenge friends, research prediction markets on Solana, read and draft takes, and keep a forecast journal from Claude Code. Trades are approved in your own wallet.

## Install

1. **Get your wallet.** Open https://www.oncluemarket.xyz and sign in with email or Google (Clue makes a wallet for you), or with Phantom or Solflare. The plugin never touches your wallet: anything that needs it comes back as a link you approve yourself.
2. In Clue, open **Connect your AI** (Agents) and make a key.
3. Put the key in your shell: `export CLUE_KEY=clue_ak_...`
4. In Claude Code:

```
/plugin marketplace add majorlabs/cluemarket
/plugin install clue@clue
```

## What you get

- Calls and duels: `ending_soon` lists markets that end in minutes or hours, and `start_duel` gives you a link to challenge a friend (they join with just a name, free).
- `clue` tools: search markets, get a market, research with sources, save forecasts, read your Journal and Portfolio.
- Takes and the leaderboard: list and read sealed takes, draft a take, make a take card.
- Buying and selling: `prepare_back` returns a link you approve in your own wallet. With AI trading on, `buy` and `sell` place the order for you inside your limits. Without it they are practice trades with pretend money, from any country. `trading_status` says which.
- Commands: `/clue:calls`, `/clue:duel`, `/clue:research`, `/clue:take`, `/clue:leaders`, `/clue:portfolio`, `/clue:trade`, `/clue:card`, `/clue:record`, `/clue:brief`.
- Share cards for your positions, your forecast record, and what changed since your calls.

## Trading

By default the plugin never buys or seals anything itself. It prepares a link, you review the order and approve it in your own wallet. If you turn on AI trading in Clue (Agents page) and allow the app to trade, `buy` and `sell` place orders from your Clue wallet, only inside the most-per-order and most-per-day limits you set. Check them with `trading_status`. If you have not turned it on, `buy` and `sell` are practice: pretend $1,000 at real prices, no wallet, nothing real. Markets and orders run on World on Solana. Practice works from every country; real orders run wherever World trades.
