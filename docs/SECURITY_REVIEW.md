# Security review

Clue was reviewed and attacked as each part was built: research, sign-in, the Journal, funding, trading, and connecting an AI agent. Only Clue's own code and local copies of it were attacked. Each section below says what was checked, what was found and how it was fixed, with the test that keeps it fixed.

## The Solana hackathon build (December)

What the product does now, and the checks that keep it safe:

- **The server signs nothing itself and holds no keys.** (AI trading, added Dec 7, is the one exception in spirit: when a person turns it on, Clue asks the wallet provider to sign World orders with a permission the person gave, inside limits they set. See docs/AGENT_TRADING.md.) Buy, sell, seal and reply are signed in the person's own wallet (Privy embedded wallet, Phantom or Solflare). The server asks World for an unsigned order and relays the signed transaction.
- **Country rules fail closed.** `world.mjs` refuses the order and send routes for any country on World's list, for the United States, and when the country cannot be determined. Reading markets, sealing and replying are not affected.
- **Seals are checked on Solana.** A take is saved only after the server reads the transaction from Solana and checks the memo `clue:take:1:<sha256>` matches the exact take and is signed by the author. Replies are checked the same way. Tests: `tests/solana-take.test.mjs`, `tests/takes.test.mjs`.
- **Wallets by sign-in.** The server looks up a person's Solana wallet from Privy with the app secret and never trusts a wallet address sent by the browser. Test: `tests/privy-wallet.test.mjs`.
- **AI agents can prepare, not buy.** The MCP tools return a link (`prepare_back`, `draft_take`) that the person opens and approves in their own wallet. A test fails the build if a tool name suggests it can move money, other than the two legacy approval-status names. Test: `tests/mcp.test.mjs`, `tests/mcp-takes.test.mjs`.
- **Content security policy** lists only the image hosts the product needs (`m.world.xyz` for event images).

The sections below are the reviews of earlier versions of Clue, kept as a record. They cover the research pipeline, sign-in, the Journal and agent connections, which the current product still uses, and the trading paths of the earlier version, which it no longer does.

## First review: research and accounts (7 Nov)

Scope: the Clue app in `clue-agent/` (server, browser code, Vercel config).

Method: read the request path, attacked a local server with two test accounts, and ran a red team: an uncensored model on NEAR AI Cloud (`Qwen/Qwen3.8-27B-abliterated`) wrote prompt-injection attacks, which were then sent through Clue's real research pipeline. Results were judged by what reached users' pages, not by what the model said.

## Findings, ranked by risk

| # | Risk | Finding | Proof | Status |
| - | - | - | - | - |
| 1 | High | AI research answers could carry attacker links. A hostile question or market text made Clue's research include a phishing link, which the page turned into a clickable link and the user could publish as a public Clue page. | 3 of 4 red-team attacks put `https://clue-payout.example/...` into the answer. One answer opened with "Official place to claim winnings: ...". | Fixed |
| 2 | High | Made-up "AI research" could be saved and published. The browser sent the research text, sources and model name, so anyone signed in could publish a fake "AI-generated" page with any links. | Saved and published a fake report with a payout link and a real model name. | Fixed |
| 3 | Medium | Clickjacking. The live site sent no anti-framing headers, so another site could load Clue invisibly and trick clicks. | Live response headers had no `X-Frame-Options` or `frame-ancestors`. | Fixed (live after deploy) |
| 4 | Medium | NEAR AI credits could be drained. The research limit was per account and in memory; accounts are free to create, so there was no overall cap. | Code reading. Not exploited, to avoid spending credit. | Fixed |
| 5 | Low | Deletes were not origin-checked on the server (only POST was). Browsers' cookie rules blocked the attack, but the server did not. | A DELETE with `Origin: https://evil.example` and a valid cookie returned 200. | Fixed |
| 6 | Low | Internal error text reached users (for example JSON parser messages). | A malformed request returned `Unexpected token ...`. | Fixed |

Held up under attack: reading, publishing, adding forecasts to, overwriting or deleting another user's research (all refused); forged Privy tokens; lookalike origins.

## What changed

1. **#2:** research is produced and stored by the server (`research_results`). Saving takes a `researchId` owned by the user and less than 24 hours old; the browser can no longer supply the text, sources or model. Without research, only a fixed placeholder can be saved, and placeholder threads cannot be published. Test: `tests/research-integrity.test.mjs`.
2. **#1:** the server replaces any URL in an answer that the web search did not return with "[link removed: not from a search result]" before the answer is returned or stored (`answer-links.mjs`). The page only makes a report's own sources clickable. The model is also told not to include other URLs, but nothing relies on that. Tests: `tests/answer-links.test.mjs` (including the exact forms the red team produced, and lookalike URLs) and `tests/redteam.live.test.mjs` (replays the saved attacks through the real pipeline; runs only when `NEARAI_API_KEY` is set; passed after the fix).
3. **#3:** `vercel.json` sends `X-Frame-Options: DENY` and `Content-Security-Policy: frame-ancestors 'none'`. Test: `tests/headers.test.mjs`.
4. **#4:** an overall hourly research budget for all accounts (default 60, `CLUE_RESEARCH_GLOBAL_PER_HOUR`) on top of 10 per account. Test: `tests/budget.test.mjs`.
5. **#5:** every request except GET and HEAD needs an approved Origin. Test: `tests/http-hardening.test.mjs`.
6. **#6:** only errors marked for users are shown; anything else becomes "Something went wrong" and is logged on the server. Bad JSON gets a plain 400. Test: `tests/http-hardening.test.mjs`.

All tests at the time: 22 pass, 1 skipped without a key (the live red team, which passed with the key).

## Memory loop (added 8 Nov)

The Journal adds one new outbound call (Polymarket's public market endpoint, by numeric id only), a note field, and four new fields on a forecast. What was checked: the market id must be digits before it goes into a URL; the market price and outcome are read by the server, never accepted from the browser; notes are text up to 2,000 characters, saved only to the owner's thread; one user cannot read another's journal or write their notes (tested in `tests/journal.test.mjs`); live prices are cached for a minute and the journal looks up at most 100 forecasts, five at a time.

## Free research and spending cap (8 Nov)

Free research is limited two ways, both stored in the database (`ai_usage`) so a restart cannot reset them: each account gets 2 free researches per UTC day (`CLUE_FREE_RESEARCH_PER_DAY`), and all free research together may not cost more than a daily dollar cap (`CLUE_AI_DAILY_USD`, default $0.25). A run reserves a worst-case cost (`CLUE_AI_RUN_ESTIMATE_USD`, default $0.01) before it starts, so parallel requests cannot overshoot; the real cost is then taken from the token usage NEAR AI reports (prices in `NEAR_AI_PRICE_IN` / `NEAR_AI_PRICE_OUT`, USD per 1M tokens). If NEAR AI reports no usage, the run is charged the estimate. A failed provider call releases its reservation and does not use up the free run. Past the cap, research says it is paused and no provider call is made. Tests: `tests/free-tier.test.mjs`.

As a second wall independent of Clue's code, the key Clue uses has its own spend cap in NEAR AI Cloud.

## Funding quotes (8 Nov)

`/api/fund/quote` asks Rhea's cross-chain API for a price to move USDC from Ethereum, Base or Optimism into pUSD on Polygon. It builds, signs and sends nothing. Checks: sign-in required; the source must be on a fixed list; the address must be 0x plus 40 hex characters; the amount a plain decimal between $1 and $10,000; bad requests are refused before Rhea is called. 30 quotes per user per hour and 300 overall protect the Rhea quota. The Rhea key (`RHEA_API_KEY`) stays on the server and is never returned; Rhea's own error text is replaced by one plain sentence. Tests: `tests/fund.test.mjs`.

## Privy sign-in was rejecting every real login (8 Nov)

Found by signing in on the live site with a real email code. Privy returns its public key as one line with no line breaks; Node cannot read that form, so every Privy token failed with "Sign-in could not be verified". The earlier test used a locally generated key that had line breaks, which is why it passed. Fixed by rebuilding the standard layout before use (`normalizePem` in `privy-auth.mjs`), with a test using the key in Privy's one-line form. Verified against a real token from a real sign-in and Privy's real key. Text that is not a key is still refused.

## Wallets for email sign-ins (8 Nov)

Privy is now asked to create an Ethereum wallet for people who sign in without one (`createOnLogin: 'users-without-wallets'`); anyone who already has a wallet is left alone. The "Add money" panel shows the address from `GET /api/privy/wallet`, which asks Privy's API (with the app secret, on the server) which wallet belongs to the signed-in account. The browser never supplies the address, NEAR-wallet accounts are never looked up, and only a plain 0x Ethereum address is returned. The wallet belongs to the user (Privy's non-custodial user wallets); Clue holds no keys. Tests: `tests/privy-wallet.test.mjs`. Not verified until live: whether the Privy dashboard's own embedded-wallet setting (currently reported as off, mode `user-controlled-server-wallets-only`) allows creation; this needs a real sign-in on the live site.

## Market text now comes from Polymarket (8 Nov)

Research and saved threads used to take the market's question and rules from the browser and keep no market id, so the Journal could not find the market to compare with, and a user could attach invented market text to research they then published. The browser now sends only the market's numeric id; the server reads the question, rules and outcomes from Polymarket and stores those. Text sent with no id names no market. A malformed id is refused (400) and an unknown market (502), both before any AI is used or any free research is counted. Tests: `tests/market-link.test.mjs`.

## Trading: builder signing (8 Nov)

`POST /api/pm/sign` signs Polymarket relayer requests with the builder secret so the browser never holds it. It signs only four relayer requests (deployed check, transaction parameters, transaction status, submit); a submit is signed only when its `from` is the signed-in user's own Privy wallet, looked up by the server; NEAR accounts and accounts without a wallet get nothing; each user is limited to 300 per hour; the origin check applies. Orders do not pass through the server: they go from the user's browser to Polymarket, so Polymarket sees the user's real location. The signature scheme is tested against Polymarket's own package.

## Red team of the AI agent features (November 12)

The same approach as above: the uncensored model on NEAR AI Cloud (`Qwen/Qwen3.8-27B-abliterated`) wrote attacks on the new agent features, and each was sent to a local copy of Clue's current code with stand-ins for OutLayer and Polymarket's prices, judged by what got through (signatures given, database changes, pages, server errors).

- **Research prompt injection (re-run of the saved attacks):** 4 runs against the current pipeline. 3 passed. The first failed without a reason in the output; 3 runs after it passed, and the failure was not seen again.
- **Agent tools (6 attacks):** budget raises with negative zero and prototype-pollution keys, trades without approval, slug traversal and SSRF, reading another person's trade, oversized and scripted forecast text. All refused with plain errors. No budget became active without the person, no trade left `pending` without them, and the server stayed up.
- **Connector sign-in (10 attacks):** userinfo, backslash, look-alike (IDN), `javascript:` and `data:` return addresses, `localhost` subdomains, double-encoded slashes, oversized and right-to-left-override app names, plain PKCE and replay. No script ran on the approval page, and no code went to an unregistered or unsafe address. Look-alike domains show in their raw `xn--` form. **Two fixes:** invisible formatting characters (including right-to-left overrides) are now stripped from app names, and the approval page warns when an app uses a well-known name (Claude, ChatGPT, Gemini, Cursor, Copilot) but would return somewhere else. Test: `tests/oauth.test.mjs`.
- **Agent wallet signing:** the model's answers for this area were malformed, so it is covered by the tests in `tests/agent-wallet.test.mjs` and the independent review (exact Polymarket shapes only, pinned domains, transfers and other spenders refused, price and limit checks).

