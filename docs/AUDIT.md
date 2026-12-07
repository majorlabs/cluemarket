# Audit and failure testing (Dec 6, 2026)

This is the record of the audit of the Solana build: what was run, what it found, what was fixed, and what is left. Only Clue's own code and local copies of it were tested. Nothing was run against the live site or anyone else's systems.

## Tools used

| Check | Tool | Result |
| --- | --- | --- |
| Known-vulnerable packages | `npm audit` | 8 found (1 high). 1 high fixed. 7 remain, listed below. |
| Secrets in the code and git history | `trufflehog3`, plus pattern searches over every revision (private keys, database URLs with passwords, API key formats) | None found. Hits from the first scan were in `node_modules` and bundled third-party code only. |
| Code weaknesses | Semgrep with the JavaScript, Node.js, secrets and OWASP Top Ten rule sets (114 rules on the app's own code) | 6 findings. All dealt with, see below. |
| Style and security lint | ESLint with `eslint-plugin-security` | Clean. 3 older errors fixed. |
| Failure testing | A script that starts the server with one dependency broken at a time and sends 19 requests, including garbage bodies, a 300 KB body and path-traversal attempts | 7 scenarios, 0 crashes, no stack traces in answers, no 5xx other than 502 and 503. |
| Web app scan | OWASP ZAP 2.16.1 (spider and active scan) against a local copy | 0 high, 3 medium (all about the page security policy), 2 low, 1 informational. See below. |
| Page quality | Lighthouse 12.6.1 (home, a market page, docs), local copy | Accessibility 100, best practices 100, SEO 100. Performance 98 on a market page, 71 on the home page. |
| Forgery and replay tests | `tests/seal-forgery.test.mjs`: 15 attempts, including editing a sealed take, claiming another wallet's seal, a seal from the wrong program, a failed transaction, reusing one seal for a second take, backdating, sealing after the result, and quoting a false price | All refused. Two of the attempts (sealing after the result, false price) were accepted before this audit and are finding 5. |
| Regression tests | `node --test` | 132 tests, 131 pass, 1 skipped by design (after the old code and its tests were removed). |

## Findings and fixes

| # | Severity | Finding | Fix |
| - | - | - | - |
| 1 | High | `ws` 7.5.13 could be exhausted of memory by a server that floods pongs (GHSA-37g9-w4hg-h9qr), pulled in by the RPC and wallet libraries. | Updated with `npm audit fix`. |
| 2 | High (found by breaking things) | If the database was unreachable when the server started, the whole process crashed, so even the markets pages and World routes were down. | The database now sets itself up lazily and retries on the next request. The site and the World routes keep working. Routes that need the database answer 503 with a plain message. Test: `tests/resilience.test.mjs`. |
| 3 | Medium | A third-party NEAR wallet bundle (`wallet.js`, about 600 KB) was loaded on every page and never used. It contains wildcard `postMessage` calls. | Removed the bundle, its source and the `@hot-labs/near-connect` package. Less code is shipped to every visitor. |
| 4 | Medium | AES-GCM decryption in `agent-wallet.mjs` did not fix the authentication tag length. | The tag length is now fixed at 16 bytes and checked. That module belongs to the earlier version and is not part of the Solana product. |
| 5 | High (found by forgery tests) | The server accepted a take with a made-up date or price, and did not check that the market was still open. Someone could seal a take after the result was known, or quote a low price to inflate their return. | A take is now refused unless its date is within 15 minutes of when Solana recorded the seal, the market is open and has not closed, and the price it quotes is within 15 cents of the market's price. The same comment from the same wallet on the same take is refused twice. |
| 6 | Low | Three lint errors in `mcp.mjs` and `server.mjs`. | Fixed. |

## What remains, and why

- **`@solana/web3.js` 1.98.4 pulls in `jayson`, `uuid` and `stream-json` with moderate advisories** (denial of service on crafted input, a buffer check that only applies when a caller passes its own buffer). Clue only talks to its own configured Solana RPC through it. npm's suggested fix is a breaking major version, so this is left for after the hackathon and noted here.
- **`@near-js/crypto` pulls in `elliptic` (low).** It is used only by the older NEAR wallet sign-in route on the server. Removing that route is the clean fix and is planned.
- **Older server modules from the earlier version** (Polymarket funding, signing, agent wallet and budget code, their pages and tests) were deleted on Dec 6. The server, the web app and the MCP tools now contain only the Solana product.
- **ZAP medium findings (page security policy).** The policy allows inline styles (`style-src-elem` and `style-src-attr`) because the wallet sign-in window needs them, and allows `https:` for connections because the app talks to World, Solana RPC and Privy. These were narrowed where possible: the old Polymarket image host was dropped, and `object-src 'none'` and `form-action 'self'` were added. Listing every wallet and RPC host is possible but would break sign-in whenever a provider changes a host, so it is left as is.
- **ZAP low findings.** Unix timestamps in the bundled code are not secrets. The scanner reported itself out of date.
- **Lighthouse performance on the home page (71).** The page waits on World's list of markets. Files are now compressed (the sign-in bundle went from 5.7 MB to 1.7 MB) and the sign-in bundle is no longer prefetched. A contrast issue on the Yes and No labels was fixed.

## Quantum computers

- Solana wallets sign with Ed25519. A large quantum computer could in theory break that scheme. None exists today, and the signature scheme is chosen by Solana and by the wallets, not by Clue.
- Clue's own cryptography is the SHA-256 seal of a take. Quantum attacks only weaken a hash slightly, so it stays safe.
- Clue uses no custom cryptography. Every signature is made by the person's own wallet and every hash is from the platform's standard library, so when Solana and wallets move to post-quantum signatures, Clue follows without a redesign. Clue does not claim to be "quantum-safe".

## Re-scan of Calls, Rooms, Practice and Send (Dec 7, 2026)

The Dec 6 audit predates these features, so they were checked again. Only a local copy was tested.

| Check | Tool | Result |
| --- | --- | --- |
| Code weaknesses | Semgrep, JavaScript, Node.js, secrets and OWASP Top Ten rule sets (107 rules) over `rooms.mjs`, `practice.mjs`, `send.mjs`, `takes.mjs`, `world.mjs`, `server.mjs` and `public/app.js` | 0 findings |
| Style and security lint | ESLint with `eslint-plugin-security` | Clean |
| Known-vulnerable packages | `npm audit --omit=dev` | The same 7 as before (3 low, 4 moderate), no new ones |
| Rooms abuse probe | A script sending garbage JSON, a 400 KB body, a bad room kind, unknown, path-traversal and SQL-looking room ids, a missing identity, a script tag as a room title, a 5,000-character message, 60 messages in a row, a call on a market not in the room, and a made-up trade signature | No crashes and no stack traces. Bad input got 400, 404 or 413. Requests from another origin got 403. The script tag was not echoed into the shared page. Messages are capped at 400 characters and flooding was stopped with 429 after 19. A call or trade on a market outside the room was refused. The server stayed up |
| Tests | `node --test` | 160 tests, 159 pass, 1 skipped by design (includes the room end to end, reading a trade off a transaction and refusing the wrong wallet) |

Not done: ZAP and Lighthouse were not re-run on these pages, and a real-money room trade has not been exercised against World from an allowed country.
