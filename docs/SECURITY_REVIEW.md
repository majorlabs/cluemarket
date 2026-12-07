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
