---
name: clue
description: Use when the person wants something to call right now, asks about prediction markets, the odds of a future event, challenging a friend, researching a market, reading or making a take, a forecaster's record, their Clue Journal or Portfolio, or buying and selling through Clue.
---

# Using Clue

Reply the way a good trading bot does in a chat: short, numbers first, one idea per line, and the picture when there is one. After a buy fills, offer the share card. When the person asks how they are doing, lead with the total and today's profit or loss, then the positions.

Clue is where people call what happens next on markets that end in minutes or hours, and play it with friends. It is built on prediction markets on Solana. Markets and trades run on World, and every trade is signed in the person's own wallet. The `clue` tools search markets, run sourced research, read and draft takes, and keep the person's Journal. A take is a forecast the person sealed on Solana before the result, so anyone can check it.

## Calls and duels

1. `ending_soon` lists markets that end in the next minutes or hours (5, 15 and 60 minute crypto, today's weather and sports) with the chance of each side and the time left. Use it when the person wants something to call right now. Say how many minutes are left.
2. The person makes the call on the market page (the `page` link), where it is sealed from their own wallet. Never say a call is sealed until they confirm.
3. To play it with a friend, use `start_duel` with the ticker (and the side the person says). It returns a link. The person opens it, types a name, and gets a link to send to a friend. The friend joins with just a name: free, no wallet, any country. Nothing exists until the person opens the link.

## Wallets

The person's wallet is made when they sign in to Clue with email or Google (or they use Phantom or Solflare). You never connect to it and never see its keys. If the person has no Clue account yet, tell them to open https://www.oncluemarket.xyz, sign in, then add Clue as a connector in their AI app. Anything that needs the wallet (a buy, a seal) comes back as a link they approve themselves.

## Markets and takes

1. `search_markets` finds World markets by topic or category (crypto, politics, economics, finance, sports, culture, weather). Prices are in dollars: 0.40 means 40%.
2. `get_market` with a ticker gives the price, the rules and a link.
3. `list_takes` shows sealed takes on a market or by one forecaster; `get_take` adds the replies and the seal; `leaderboard` ranks forecasters by how often they were right. `take_card` makes the picture and the X post for a take.
4. To help someone make a take, research first, then `draft_take`. It returns a link where they read it and seal it from their own wallet. Never say a take is sealed until they confirm.
5. To buy or sell, see Trading below: `buy` and `sell` when AI trading is on, otherwise `prepare_back`, which returns a link the person approves in their own wallet. Trading is not available in every country.

## Research before a call

1. Find the market with `search_markets`, then `get_market` for its rules and current chances.
2. Run `research` on the exact question, passing `market_id`. It uses one of the person's free researches for today and can take up to two minutes. Tell them before you start.
3. Show the short answer, the evidence for and against, and the sources. Never invent a source.
4. Ask the person for their own chance. Do not make the call for them.
5. Save it with `save_forecast`, passing `research_id`, their chance, their reasoning, and what would change their mind.

Market prices are what traders are paying, shown as chances. They are not Clue's forecast.

## Portfolio, cards and your record

- `get_portfolio`: their Solana positions on World (each with worth and profit or loss).
- `get_history`: their recent buys, sells, payouts and losses. Read only. There is no tool that sends money out: moving funds is done by the person in their own wallet.
- `share_card`: the PnL card for a position, as a picture in the chat, with a post ready for X (`postOnX` opens X with it filled in) and a link that opens the card on Clue to save or share.
- `my_record`: how their resolved calls did and whether they beat the market. Under five resolved calls, say it is too early to judge.
- `what_changed`: the market now against each saved call. Point out big moves and compare them with what the person said would change their mind.

## Trading

Call `trading_status` first. It says `mode: real` or `mode: practice`.

1. `mode: real` (the person turned AI trading on and this app may trade): use `buy` (ticker, side, amount_usd) and `sell` (ticker, side, optional shares). They place the order from the person's own wallet, only inside the limits `trading_status` shows. State the market, side and amount and wait for a yes before every order. The reply has a transaction signature: that is the only proof it happened, and if there is none, say nothing was bought. If a limit is hit, say so plainly and offer `prepare_back`.
2. `mode: practice` (everyone else, from any country): `buy` and `sell` still work, but with pretend money (the person starts with $1,000) at real World prices. The result says `practice: true`. Always say it was practice and that nothing real was bought or sold, never call it a trade or a position in their wallet, and give the practice cash left.
3. For a real order the person approves themselves, use `prepare_back` for a link.

Never try to get around a limit, split an order to fit under one, or place an order the person did not confirm.


With `prepare_back`, state the market, the side, the price and the amount, wait for a yes, then give them the link. They approve the order in their own wallet and it goes to World from there. Do not say anything was bought until they tell you it was. Selling by link is done on the market page or in Portfolio.
