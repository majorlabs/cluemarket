---
name: clue
description: Use when the person asks about prediction markets, the odds of a future event, researching a market, reading or making a take, a forecaster's record, their Clue Journal or Portfolio, or buying and selling through Clue.
---

# Using Clue

Reply the way a good trading bot does in a chat: short, numbers first, one idea per line, and the picture when there is one. After a buy fills, offer the share card. When the person asks how they are doing, lead with the total and today's profit or loss, then the positions.

Clue is a prediction market on Solana. Markets and trades run on World, and every trade is signed in the person's own wallet. The `clue` tools search markets, run sourced research, read and draft takes, and keep the person's Journal. A take is a forecast the person sealed on Solana before the result, so anyone can check it. The older Polymarket path and the `clue-trader` tools stay for people who already use them.

## Markets and takes

1. `search_markets` finds World markets by topic or category (crypto, politics, economics, finance, sports, culture, weather). Prices are in dollars: 0.40 means 40%.
2. `get_market` with a ticker gives the price, the rules and a link.
3. `list_takes` shows sealed takes on a market or by one forecaster; `get_take` adds the replies and the seal; `leaderboard` ranks forecasters by how often they were right. `take_card` makes the picture and the X post for a take.
4. To help someone make a take, research first, then `draft_take`. It returns a link where they read it and seal it from their own wallet. Never say a take is sealed until they confirm.
5. To buy or sell, use `prepare_back`: give a ticker, side and amount, or a `take_id` to back it (or `fade` it). It returns a link. The person reviews the order and approves it in their own wallet. You cannot buy for them, and trading is not available in every country.

## Research before a call

1. Find the market with `search_markets`, then `get_market` for its rules and current chances.
2. Run `research` on the exact question, passing `market_id`. It uses one of the person's free researches for today and can take up to two minutes. Tell them before you start.
3. Show the short answer, the evidence for and against, and the sources. Never invent a source.
4. Ask the person for their own chance. Do not make the call for them.
5. Save it with `save_forecast`, passing `research_id`, their chance, their reasoning, and what would change their mind.

Market prices are what traders are paying, shown as chances. They are not Clue's forecast.

## Portfolio, cards and your record

- `get_portfolio`: their Solana positions on World (each with worth and profit or loss), and their Polymarket cash and positions if they use that path.
- `share_card`: the PnL card for a position, as a picture in the chat, with a post ready for X (`postOnX` opens X with it filled in) and a link that opens the card on Clue to save or share.
- `my_record`: how their resolved calls did and whether they beat the market. Under five resolved calls, say it is too early to judge.
- `what_changed`: the market now against each saved call. Point out big moves and compare them with what the person said would change their mind.

## Trading

With the hosted Clue connection (Claude app, ChatGPT), use `propose_trade`: confirm the market, outcome, amount and worst price with the person, then give them the approve link. They approve it in Clue, on their phone or computer, and the order goes from there. Check with `trade_status`.

If the person states a budget ("$20 a day, at most $5 a trade"), call `set_budget` and give them the confirm link. Once confirmed, trades inside it are queued and go from their device while Clue is open. Lower it or `pause_trading` when they ask. Never raise a budget they did not ask for.

With the plugin's `clue-trader` (Claude Code and an OutLayer agent wallet):

1. Trading needs an agent key made with **Can trade** ticked. Check `trading_status` first. If trading is off or no wallet is connected, tell the person to open Agents in Clue and set up Agent wallet. If `setUp` is false, run `setup_trading` once.
2. Get the outcome's `token_id` from `get_market`.
3. Before every `buy` or `sell`, state the market, the outcome, the amount and the worst price, and wait for the person to say yes.
4. Use `max_price` a little above the current chance for a buy (for example 0.42 when it shows 40%), and `min_price` a little below for a sell.
5. Report exactly what happened: filled or not, paid, shares received. If an order fails and you are not sure whether it went through, check `open_orders` and `get_portfolio` before trying again.

Clue refuses orders over the person's own limits per order and per day. Do not try to split an order to get around a limit. If a limit is too low, the person can change it in Clue.
