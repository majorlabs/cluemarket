# AI trading: setup for the operator

This lets a person's AI assistant buy and sell from their own Clue wallet, inside limits they set. It is off until the three settings below exist, and nobody sees the switch until then.

## How it works

1. A person signs in with email or Google. Privy makes them a Solana wallet.
2. On the **Agents** page they set the most per order and the most per day and tap **Turn on**. The browser asks Privy to add Clue's signing key as a **signer** on that wallet (`useSigners().addSigners`). Clue's server then saves the limits.
3. They connect an AI app and tick **Also let it buy and sell for me**. That marks the app's key as allowed to trade.
4. When the AI calls `buy` or `sell`, `agent-trade.mjs` builds the order with World, checks it, asks Privy to sign it (`POST /v1/wallets/{id}/rpc`, method `signTransaction`, with an authorization signature made from Clue's signing key), and sends it to World. The signed order never leaves the server except to World.

Clue never sees the wallet's private key. Privy signs inside its own secure enclave.

## Practice trading (for everyone else, any country)

Anyone who has not turned on real AI trading, or lives where World does not allow it, can still let their AI call `buy` and `sell`. These are **practice** orders: a separate account of pretend money ($1,000 to start, up to $500 per order) at real World prices. Nothing touches Privy, a wallet, or World's order service. The account is kept on the server per person (`agent_practice` table) so the AI can read it back with `trading_status`, which says `mode: practice` or `mode: real`. Results carry `practice: true`, and the AI is told to say it was practice. Winning positions pay $1 a share when the market ends and the rest pay nothing, settled the next time the account is read or traded. It needs no sign-in beyond the person's connected AI key.

Real mode is used only when the operator settings below exist **and** the person turned AI trading on. Everything else is practice, so a person can never get a real order by accident.

## What Clue checks before it asks Privy to sign

- AI trading is on for this person, this app was allowed to trade, and the wallet still has the signer.
- The order's fee payer is the person's wallet, at most two signatures are needed, and every instruction is from World's router (`DF1ow4ts…`), the compute-budget program, or the token-account program with a create instruction. A transfer, an approval or anything else is refused.
- The order's input and output tokens and amount are exactly what was asked for.
- A buy is within the per-order limit and the per-day limit (counted in UTC days, reserved before signing so two orders at once cannot both fit).
- The person was in a country where World allows trading when they turned this on.

Sells are not counted against the daily limit; their proceeds go to the same wallet.

## One-time setup in Privy (about ten minutes)

1. In the Privy dashboard for the Clue app, open **Wallet infrastructure → Authorization** and create an **authorization key**. Copy the **private key** (shown once; it starts with `wallet-auth:`) and the **key quorum ID**.
2. Add these environment variables on the server (Vercel, production). Mark the key secret:
   - `PRIVY_SIGNER_ID` = the key quorum ID
   - `PRIVY_AUTH_KEY` = the private key (the `wallet-auth:…` string)
   - `PRIVY_APP_ID` and `PRIVY_APP_SECRET` are already set.
3. Optional but recommended: in the dashboard create a **policy** that only allows Solana programs `ComputeBudget111111111111111111111111111111`, `DF1ow4tspfHX9JwWJsAb9epbkA8hmpSEAtxXy1V27QBH` and `ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL`, and put its ID in `PRIVY_POLICY_ID`. Clue already refuses anything else, so this is a second lock that holds even if Clue's own code has a bug.
4. Redeploy. The **Let your AI trade for you** card on the Agents page now works for people who signed in with email or Google.

## Checking it with a real order

The request signature, every safety check, the limits and the buy and sell paths are covered by `tests/agent-trade.test.mjs`. A first real order confirms Privy's live response (`data.signed_transaction`) end to end:

1. Someone in a country where World trades signs in with email or Google and puts about $2 of USDC and a little SOL in the wallet.
2. On **Agents**, they set the limits and tap **Turn on**, then connect an AI app with the "buy and sell" box ticked.
3. They ask the AI for a $1 buy, then a sell, and open the Solscan links it returns.

Other facts worth knowing:

- Real AI trading works with the wallet Clue made for the person (email or Google). With Phantom or Solflare the keys stay in their wallet app, so their AI prepares a link and they approve each order.
- Orders are sent from Clue's server, so Clue checks the person's country when they turn the feature on.
- The wallet needs USDC to buy and a little SOL for network fees.
- The Privy policy in step 3 of the setup is optional extra protection.
