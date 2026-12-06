# Clue for Claude Code

Research prediction markets on Solana, read and draft takes, and keep a forecast journal from Claude Code. Trades are approved in your own wallet.

## Install

1. In Clue (https://www.oncluemarket.xyz), sign in, open **Agents** and make a key. 
2. Put the key in your shell: `export CLUE_KEY=clue_ak_...`
3. In Claude Code:

```
/plugin marketplace add majorlabs/cluemarket
/plugin install clue@clue
```

## What you get

- `clue` tools: search markets, get a market, research with sources, save forecasts, read your Journal and Portfolio.
- Takes and the leaderboard: list and read sealed takes, draft a take, make a take card.
- Buying: `prepare_back` returns a link, and you approve the order in your own wallet.
- Commands: `/clue:research`, `/clue:take`, `/clue:leaders`, `/clue:portfolio`, `/clue:trade`, `/clue:card`, `/clue:record`, `/clue:brief`.
- Share cards for your positions, your forecast record, and what changed since your calls.

## Trading

The plugin never buys or seals anything itself. It prepares a link, you review the order and approve it in your own wallet. Markets and orders run on World on Solana, and trading is not available in every country.
