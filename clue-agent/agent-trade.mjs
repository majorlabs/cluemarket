// AI trading from the person's own Clue wallet, inside limits they set.
//
// How it works. The wallet Clue makes for an email or Google sign-in lives in Privy. The person adds Clue's signing key to
// that wallet once (a "signer"), and sets two limits: most per order and most per day. After that an AI assistant they have
// connected can ask Clue to buy or sell. Clue builds the order with World, checks it, asks Privy to sign it with the signer
// key, and sends it to World. Clue never sees the wallet's private key: signing happens inside Privy.
//
// What Clue checks before it asks for a signature (these checks are Clue's own and do not depend on Privy's rules):
//   - the person turned AI trading on, the connected app was allowed to trade, and the wallet still has the signer
//   - the order's first signer is the person's wallet and every instruction belongs to World's trading program, the
//     compute-budget program or the token-account program. Anything else (a transfer, an approval, a close) is refused.
//   - the amount in the order is the amount asked for, it is within the per-order and per-day limits
//   - the person was in a country where World allows trading when they turned this on
// Selling pays out to the same wallet. Nothing here can send money to another address.
import { createPrivateKey, sign as edsign } from 'node:crypto';
import { WORLD, USDC_MINT, orderQuery } from './world.mjs';
import * as P from './practice.mjs';

export const PRIVY_API = 'https://api.privy.io';
const COMPUTE_BUDGET = 'ComputeBudget111111111111111111111111111111';
const WORLD_ROUTER = 'DF1ow4tspfHX9JwWJsAb9epbkA8hmpSEAtxXy1V27QBH';
const ATA_PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const MAX_ORDER_CAP = 500, MAX_DAY_CAP = 2000;     // the most a person can ever set, in dollars
// The server reads an order itself instead of importing @solana/web3.js: that library pulls in a package that crashes on
// Vercel's Node (ERR_REQUIRE_ESM), which took every API route down once. A test keeps it out of the server's files.
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const base58 = (bytes) => {
  let n = 0n; for (const b of bytes) n = n * 256n + BigInt(b);
  let out = ''; while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b === 0) out = '1' + out; else break; }
  return out;
};
/** Reads a Solana transaction (legacy or v0): who must sign, the account list and each instruction's program and data. */
export function parseTransaction(b64) {
  const buf = Buffer.from(String(b64), 'base64'); let i = 0;
  const need = (n) => { if (i + n > buf.length) throw new Error('short'); };
  const byte = () => { need(1); return buf[i++]; };
  const short = () => { let v = 0, shift = 0; for (let k = 0; k < 3; k++) { const b = byte(); v |= (b & 0x7f) << shift; if (!(b & 0x80)) return v; shift += 7; } throw new Error('long'); };
  const take = (n) => { need(n); const out = buf.subarray(i, i + n); i += n; return out; };
  take(64 * short());                                   // signatures
  if (buf[i] & 0x80) { if ((buf[i] & 0x7f) !== 0) throw new Error('version'); i++; }
  const header = { required: byte(), readonlySigned: byte(), readonlyUnsigned: byte() };
  const keys = Array.from({ length: short() }, () => base58(take(32)));
  take(32);                                             // recent blockhash
  const instructions = Array.from({ length: short() }, () => { const program = keys[byte()]; take(short()); return { program, data: take(short()) }; });
  if (!keys.length || instructions.some((x) => !x.program)) throw new Error('keys');
  return { keys, header, instructions };
}

const fail = (message, status = 400) => Object.assign(new Error(message), { toolError: true, status });

export function config(env = process.env) {
  const appId = env.PRIVY_APP_ID, secret = env.PRIVY_APP_SECRET, signerId = env.PRIVY_SIGNER_ID, authKey = env.PRIVY_AUTH_KEY;
  const ready = Boolean(appId && secret && signerId && authKey);
  return { ready, appId, secret, signerId, authKey, policyId: env.PRIVY_POLICY_ID || null };
}

// --- Privy request signing -------------------------------------------------------------------------------------------
/** JSON canonicalization (RFC 8785) for the plain values Privy signs: objects, arrays, strings, numbers, booleans, null. */
export function canonicalize(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonicalize).join(',') + ']';
  return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canonicalize(v[k])).join(',') + '}';
}
/** The value for the privy-authorization-signature header: ECDSA P-256 over the canonical request, base64. */
export function authorizationSignature({ url, body, appId, authKey, expiry }) {
  const headers = { 'privy-app-id': appId, ...(expiry ? { 'privy-request-expiry': String(expiry) } : {}) };
  const payload = canonicalize({ version: 1, method: 'POST', url, body, headers });
  const pem = `-----BEGIN PRIVATE KEY-----\n${String(authKey).replace(/^wallet-auth:/, '')}\n-----END PRIVATE KEY-----`;
  return edsign('sha256', Buffer.from(payload), createPrivateKey({ key: pem, format: 'pem' })).toString('base64');
}
/** Asks Privy to sign one Solana transaction with a wallet the signer was added to. Returns the signed transaction (base64). */
export async function privySign({ walletId, transaction, env = process.env, fetchImpl = fetch, now = Date.now() }) {
  const c = config(env);
  if (!c.ready) throw fail('AI trading is not switched on yet.');
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(String(walletId))) throw fail('That wallet cannot be used for AI trading.');
  const url = `${PRIVY_API}/v1/wallets/${walletId}/rpc`;
  const body = { method: 'signTransaction', params: { transaction, encoding: 'base64' } };
  const expiry = now + 60000;
  const r = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', 'privy-app-id': c.appId, 'privy-request-expiry': String(expiry),
      Authorization: 'Basic ' + Buffer.from(`${c.appId}:${c.secret}`).toString('base64'),
      'privy-authorization-signature': authorizationSignature({ url, body, appId: c.appId, authKey: c.authKey, expiry }),
    },
    body: JSON.stringify(body), signal: AbortSignal.timeout(20000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.log('privy sign refused', r.status, String(j.error || j.message || '').slice(0, 200));
    throw fail(r.status === 401 || r.status === 403 ? 'Your wallet did not allow that. Check that AI trading is still turned on in Clue, under Agents.' : 'Signing is not available right now. Try again in a minute.', 502);
  }
  const signed = j.data?.signed_transaction || j.data?.signedTransaction;
  if (typeof signed !== 'string' || signed.length < 100) throw fail('Signing did not return a transaction. Nothing was sent.', 502);
  return signed;
}

// --- the checks on an order before it is signed --------------------------------------------------------------------------
/** Throws unless this is a plain World order paid for by `wallet`. Returns a short description of what it holds. */
export function checkOrder(transaction, { wallet }) {
  let tx;
  try { tx = parseTransaction(transaction); } catch { throw fail('World sent an order Clue could not read. Nothing was signed.'); }
  if (tx.keys[0] !== wallet) throw fail('That order is not for your wallet. Nothing was signed.');
  if (tx.header.required > 2) throw fail('That order asks for too many signatures. Nothing was signed.');
  const programs = [];
  for (const ix of tx.instructions) {
    programs.push(ix.program);
    if (ix.program === COMPUTE_BUDGET || ix.program === WORLD_ROUTER) continue;
    if (ix.program === ATA_PROGRAM && (ix.data[0] === 0 || ix.data[0] === 1)) continue;     // opening a token account
    throw fail('That order does more than trade, so Clue did not sign it. Use the link to approve it yourself.');
  }
  if (!programs.includes(WORLD_ROUTER)) throw fail('That does not look like a World order. Nothing was signed.');
  return { programs };
}

// --- settings and limits ----------------------------------------------------------------------------------------------------
export async function ensureTables(store) {
  await store.run('CREATE TABLE IF NOT EXISTS agent_trading (user_id TEXT PRIMARY KEY, wallet TEXT NOT NULL, wallet_id TEXT NOT NULL, max_order_cents INTEGER NOT NULL, max_day_cents INTEGER NOT NULL, country TEXT, created_at TEXT NOT NULL)');
  await store.run('CREATE TABLE IF NOT EXISTS agent_orders (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, ticker TEXT NOT NULL, side TEXT NOT NULL, usd_cents INTEGER NOT NULL, signature TEXT, key_id TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL)');
  await store.run('CREATE INDEX IF NOT EXISTS agent_orders_day ON agent_orders(user_id, day)');
}
export const dollars = (n, cap, what) => {
  const v = Math.round(Number(n) * 100) / 100;
  if (!Number.isFinite(v) || v < 1 || v > cap) throw fail(`Set ${what} between $1 and $${cap}.`);
  return Math.round(v * 100);
};
export async function settingsOf(store, userId) { return (await store.get('SELECT wallet, wallet_id, max_order_cents, max_day_cents, country, created_at FROM agent_trading WHERE user_id=?', userId)) || null; }
export async function spentToday(store, userId, now = new Date()) {
  const r = await store.get("SELECT COALESCE(SUM(usd_cents),0) AS n FROM agent_orders WHERE user_id=? AND day=? AND kind='buy' AND status<>'failed'", userId, now.toISOString().slice(0, 10));
  return Number(r?.n || 0);
}
export async function turnOn(store, userId, { wallet, maxOrder, maxDay, country, now = new Date() }) {
  await ensureTables(store);
  const o = dollars(maxOrder, MAX_ORDER_CAP, 'the most per order'), d = dollars(maxDay, MAX_DAY_CAP, 'the most per day');
  if (o > d) throw fail('The most per order cannot be more than the most per day.');
  await store.run('DELETE FROM agent_trading WHERE user_id=?', userId);
  await store.run('INSERT INTO agent_trading (user_id,wallet,wallet_id,max_order_cents,max_day_cents,country,created_at) VALUES (?,?,?,?,?,?,?)', userId, wallet.address, wallet.id, o, d, country || null, now.toISOString());
}
export async function turnOff(store, userId) { await ensureTables(store); await store.run('DELETE FROM agent_trading WHERE user_id=?', userId); }
export async function status(store, userId) {
  await ensureTables(store);
  const s = await settingsOf(store, userId);
  return s ? { enabled: true, wallet: s.wallet, maxOrderUsd: s.max_order_cents / 100, maxDayUsd: s.max_day_cents / 100, spentTodayUsd: (await spentToday(store, userId)) / 100 } : { enabled: false };
}

// --- one order ------------------------------------------------------------------------------------------------------------------
/**
 * deps: { store, env, fetchImpl, wallet(userId) -> {address,id,delegated}, market(ticker) -> {yesMint,noMint,status},
 *         positions(address) -> [{ticker,side,mint,shares}], sendTx(base64) -> signature, now }
 */
export async function placeOrder({ userId, keyId, canTrade, kind, ticker, side, usd, shares }, deps) {
  const { store, env = process.env, fetchImpl = fetch, now = new Date() } = deps;
  if (!config(env).ready) throw fail('AI trading is not switched on for Clue yet. Use prepare_back to get a link to approve instead.');
  await ensureTables(store);
  if (!canTrade) throw fail('This AI app was not allowed to trade. Reconnect it from Clue, under Agents, and choose to let it trade. Or use prepare_back for a link to approve.');
  const s = await settingsOf(store, userId);
  if (!s) throw fail('AI trading is off. Turn it on in Clue, under Agents, and set your limits. Or use prepare_back for a link to approve.');
  const w = await deps.wallet(userId);
  if (!w || w.address !== s.wallet || !w.delegated) throw fail('Your wallet no longer lets Clue sign for it. Turn AI trading on again in Clue, under Agents.');
  if (!/^[A-Z0-9][A-Z0-9-]{2,80}$/.test(String(ticker))) throw fail('Give a market ticker from ending_soon or search_markets.');
  const isYes = side !== 'no';
  const m = await deps.market(ticker);
  if (!m || m.status !== 'active') throw fail('That market is not open for trading.');
  const mint = isYes ? m.yesMint : m.noMint;
  if (!mint) throw fail('That market cannot be traded right now.');

  let inputMint, outputMint, amount, cents = 0;
  if (kind === 'buy') {
    const v = Math.round(Number(usd) * 100) / 100;
    if (!Number.isFinite(v) || v < 1) throw fail('Give an amount of at least $1.');
    cents = Math.round(v * 100);
    if (cents > s.max_order_cents) throw fail(`That is more than your limit of $${s.max_order_cents / 100} per order. Ask for less, raise the limit in Clue, or use prepare_back for a link to approve.`);
    const spent = await spentToday(store, userId, now);
    if (spent + cents > s.max_day_cents) throw fail(`That would pass your limit of $${s.max_day_cents / 100} per day ($${(spent / 100).toFixed(2)} used so far). Try again tomorrow or raise the limit in Clue.`);
    inputMint = USDC_MINT; outputMint = mint; amount = String(cents * 10000);
  } else {
    const held = (await deps.positions(w.address)).find((p) => p.mint === mint);
    if (!held || !(held.shares > 0)) throw fail('You do not hold any shares of that side.');
    const want = shares === undefined || shares === null || shares === 'all' ? held.shares : Number(shares);
    if (!Number.isFinite(want) || want <= 0) throw fail('Say how many shares to sell, or all of them.');
    const base = want >= held.shares - 1e-9 ? Math.floor(held.shares * 1e6) : Math.floor(want * 1e6);
    if (!(base > 0)) throw fail('That is too small to sell.');
    inputMint = mint; outputMint = USDC_MINT; amount = String(base);
  }

  const q = orderQuery({ inputMint, outputMint, amount, userPublicKey: w.address }, env);
  const r = await fetchImpl(`${WORLD.order}/order?${q}`, { headers: { 'x-api-key': env.WORLD_API_KEY }, signal: AbortSignal.timeout(15000) });
  const o = await r.json().catch(() => ({}));
  if (!r.ok || typeof o.transaction !== 'string') throw fail(kind === 'sell' && /route|liquid|bid/i.test(String(o.message || o.error || '')) ? 'Nobody is buying that side right now, so it cannot be sold. Try again later or sell fewer shares.' : 'World could not build that order right now.', 502);
  if (String(o.inAmount) !== amount || o.inputMint !== inputMint || o.outputMint !== outputMint) throw fail('World returned a different order than asked for. Nothing was signed.', 502);
  checkOrder(o.transaction, { wallet: w.address });

  const id = 'ao_' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
  const day = now.toISOString().slice(0, 10);
  if (kind === 'buy') {            // reserve the money first, so two orders at once cannot both fit under the limit
    await store.run('INSERT INTO agent_orders (id,user_id,day,kind,ticker,side,usd_cents,key_id,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)', id, userId, day, kind, ticker, isYes ? 'yes' : 'no', cents, keyId || null, 'pending', now.toISOString());
    if ((await spentToday(store, userId, now)) > s.max_day_cents) { await store.run("UPDATE agent_orders SET status='failed' WHERE id=?", id); throw fail('That would pass your limit per day.'); }
  } else await store.run('INSERT INTO agent_orders (id,user_id,day,kind,ticker,side,usd_cents,key_id,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)', id, userId, day, kind, ticker, isYes ? 'yes' : 'no', 0, keyId || null, 'pending', now.toISOString());
  try {
    const signed = await privySign({ walletId: s.wallet_id, transaction: o.transaction, env, fetchImpl, now: now.getTime() });
    const signature = await deps.sendTx(signed);
    await store.run("UPDATE agent_orders SET status='sent', signature=? WHERE id=?", signature, id);
    return { signature, kind, ticker, side: isYes ? 'yes' : 'no', usd: kind === 'buy' ? cents / 100 : undefined, expectedUsdBack: kind === 'sell' && o.outAmount ? Number(o.outAmount) / 1e6 : undefined, shares: kind === 'buy' && o.outAmount ? Number(o.outAmount) / 1e6 : undefined };
  } catch (e) { await store.run("UPDATE agent_orders SET status='failed' WHERE id=?", id); throw e; }
}

// --- practice trading ----------------------------------------------------------------------------------------------------------
// Anyone who has not turned on real AI trading (or lives where World does not allow it) can still let their AI buy and sell
// in practice: pretend $1,000, real World prices, no wallet and no real money. It is kept on the server for the person, so the
// AI can read it back. Nothing here touches Solana, World's order service or Privy.
export async function ensurePracticeTable(store) {
  await store.run('CREATE TABLE IF NOT EXISTS agent_practice (user_id TEXT PRIMARY KEY, state TEXT NOT NULL, updated_at TEXT NOT NULL)');
}
/** True when this person has real AI trading set up, so buy and sell go to World instead of the practice account. */
export async function realTradingOn(store, userId, env = process.env) {
  if (!config(env).ready) return false;
  await ensureTables(store);
  return Boolean(await settingsOf(store, userId));
}
async function loadPractice(store, userId) {
  await ensurePracticeTable(store);
  const r = await store.get('SELECT state FROM agent_practice WHERE user_id=?', userId);
  return r ? P.sanitize(r.state) : P.newState();
}
async function savePractice(store, userId, state, now) {
  await store.run('DELETE FROM agent_practice WHERE user_id=?', userId);
  await store.run('INSERT INTO agent_practice (user_id,state,updated_at) VALUES (?,?,?)', userId, JSON.stringify(state), now.toISOString());
}
/** Pays out positions in markets that have ended (winning shares pay $1, the rest nothing). `market(ticker)` reads one market. */
async function settleEnded(state, market, now) {
  let s = state;
  for (const t of [...new Set(Object.values(state.positions).map((p) => p.ticker))].slice(0, 20)) {
    const m = await market(t).catch(() => null);
    if (m && (m.result === 'yes' || m.result === 'no')) s = P.settle(s, { ticker: t, result: m.result, now: now.getTime() });
  }
  return s;
}
const view = (s) => ({ cashUsd: s.cash, positions: Object.values(s.positions).map((p) => ({ ticker: p.ticker, side: p.side, title: p.title, shares: p.shares, paidUsd: p.cost })), recent: s.history.slice(0, 5) });
/** What the practice account holds. */
export async function practiceStatus(store, userId, { market, now = new Date() } = {}) {
  let s = await loadPractice(store, userId);
  if (market) { const after = await settleEnded(s, market, now); if (after !== s) { s = after; await savePractice(store, userId, s, now); } }
  return view(s);
}
/** One practice order. Same arguments as placeOrder; prices come from `market(ticker)` (World's current Yes and No prices). */
export async function practiceOrder({ userId, kind, ticker, side, usd, shares }, { store, market, now = new Date() }) {
  if (!/^[A-Z0-9][A-Z0-9-]{2,80}$/.test(String(ticker))) throw fail('Give a market ticker from ending_soon or search_markets.');
  const isYes = side !== 'no', sd = isYes ? 'yes' : 'no';
  const m = await market(ticker);
  if (!m || m.status !== 'active') throw fail('That market is not open for trading.');
  let s = await settleEnded(await loadPractice(store, userId), market, now);
  const price = isYes ? m.yes : m.no;
  try {
    if (kind === 'buy') {
      const v = Math.round(Number(usd) * 100) / 100;
      if (!Number.isFinite(v) || v < 1) throw fail('Give an amount of at least $1.');
      if (v > MAX_ORDER_CAP) throw fail(`Practice orders are at most $${MAX_ORDER_CAP} each.`);
      s = P.buy(s, { ticker, title: m.title, side: sd, price, usd: v, now: now.getTime() });
    } else {
      const want = shares === undefined || shares === null || shares === 'all' ? undefined : Number(shares);
      if (want !== undefined && !(want > 0)) throw fail('Say how many shares to sell, or all of them.');
      s = P.sell(s, { ticker, side: sd, price, shares: want, now: now.getTime() });
    }
  } catch (e) { if (e.status) throw e; throw fail(e.message); }
  await savePractice(store, userId, s, now);
  const row = s.history[0];
  return { practice: true, kind, ticker, side: sd, usd: row.usd, shares: row.shares, price, ...view(s) };
}
