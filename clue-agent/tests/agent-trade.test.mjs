// AI trading from the person's own wallet: the request Privy is asked to sign is correctly signed, and an order is only
// signed when it is a plain World order inside the person's limits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import Database from 'better-sqlite3';
import { Keypair, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction, TransactionInstruction } from '@solana/web3.js';
import { readFile } from 'node:fs/promises';
import { canonicalize, authorizationSignature, checkOrder, parseTransaction, placeOrder, turnOn, turnOff, status, privySign } from '../agent-trade.mjs';
import { USDC_MINT } from '../world.mjs';

const ROUTER = new PublicKey('DF1ow4tspfHX9JwWJsAb9epbkA8hmpSEAtxXy1V27QBH'), BUDGET = new PublicKey('ComputeBudget111111111111111111111111111111');
const ATA = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
const wallet = Keypair.generate(), other = Keypair.generate();
const YES = Keypair.generate().publicKey.toBase58(), NO = Keypair.generate().publicKey.toBase58();
const ix = (programId, data = [1, 2, 3], payer = wallet.publicKey) => new TransactionInstruction({ keys: [{ pubkey: payer, isSigner: true, isWritable: true }], programId, data: Buffer.from(data) });
const txOf = (instructions, payer = wallet.publicKey) => Buffer.from(new VersionedTransaction(new TransactionMessage({ payerKey: payer, recentBlockhash: Keypair.generate().publicKey.toBase58(), instructions }).compileToV0Message()).serialize()).toString('base64');
const goodTx = () => txOf([ix(BUDGET), ix(ROUTER)]);

// A signing key the way the dashboard hands it out: PKCS8 base64 after "wallet-auth:".
const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const authKey = 'wallet-auth:' + pair.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
const env = { PRIVY_APP_ID: 'app123', PRIVY_APP_SECRET: 'secret', PRIVY_SIGNER_ID: 'signer1', PRIVY_AUTH_KEY: authKey, WORLD_API_KEY: 'k' };

test('canonical JSON sorts keys and drops undefined', () => {
  assert.equal(canonicalize({ b: 1, a: { d: [3, 'x'], c: null }, z: undefined }), '{"a":{"c":null,"d":[3,"x"]},"b":1}');
});

test('the Privy request signature verifies over the canonical request', () => {
  const body = { method: 'signTransaction', params: { transaction: 'AAAA', encoding: 'base64' } }, url = 'https://api.privy.io/v1/wallets/w1/rpc';
  const sig = authorizationSignature({ url, body, appId: 'app123', authKey, expiry: 1700000000000 });
  const payload = canonicalize({ version: 1, method: 'POST', url, body, headers: { 'privy-app-id': 'app123', 'privy-request-expiry': '1700000000000' } });
  assert.equal(createVerify('sha256').update(payload).verify(pair.publicKey, Buffer.from(sig, 'base64')), true);
  assert.equal(createVerify('sha256').update(payload + ' ').verify(pair.publicKey, Buffer.from(sig, 'base64')), false);
});

test('only plain World orders for this wallet pass the check', () => {
  assert.deepEqual(checkOrder(goodTx(), { wallet: wallet.publicKey.toBase58() }).programs.includes(ROUTER.toBase58()), true);
  assert.throws(() => checkOrder(goodTx(), { wallet: other.publicKey.toBase58() }), /not for your wallet/);
  assert.throws(() => checkOrder(txOf([ix(BUDGET), ix(ROUTER), SystemProgram.transfer({ fromPubkey: wallet.publicKey, toPubkey: other.publicKey, lamports: 1000 })]), { wallet: wallet.publicKey.toBase58() }), /does more than trade/);
  assert.throws(() => checkOrder(txOf([ix(BUDGET)]), { wallet: wallet.publicKey.toBase58() }), /not look like a World order/);
  assert.throws(() => checkOrder(txOf([ix(ROUTER), ix(ATA, [3])]), { wallet: wallet.publicKey.toBase58() }), /does more than trade/);
  assert.doesNotThrow(() => checkOrder(txOf([ix(BUDGET), ix(ATA, [1]), ix(ROUTER)]), { wallet: wallet.publicKey.toBase58() }));
  assert.throws(() => checkOrder('not a transaction', { wallet: wallet.publicKey.toBase58() }), /could not read/);
});

// A tiny stand-in for the database.
function fakeStore() {
  const db = new Database(':memory:');
  return { run: async (sql, ...v) => db.prepare(sql).run(...v), get: async (sql, ...v) => db.prepare(sql).get(...v), all: async (sql, ...v) => db.prepare(sql).all(...v) };
}
const market = { ticker: 'BTC-UP', status: 'active', yesMint: YES, noMint: NO };
function world({ orderTx = goodTx(), privyOk = true } = {}) {
  const calls = { order: [], privy: [], sent: [] };
  const fetchImpl = async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith('https://quote-api.world.xyz/order')) {
      calls.order.push(u);
      const q = new URL(u).searchParams;
      return { ok: true, status: 200, json: async () => ({ transaction: orderTx, inAmount: q.get('amount'), inputMint: q.get('inputMint'), outputMint: q.get('outputMint'), outAmount: '5500000' }) };
    }
    if (u.startsWith('https://api.privy.io/v1/wallets/')) {
      calls.privy.push({ url: u, headers: init.headers, body: JSON.parse(init.body) });
      return privyOk ? { ok: true, status: 200, json: async () => ({ data: { signed_transaction: 'S'.repeat(200) } }) } : { ok: false, status: 403, json: async () => ({ error: 'no' }) };
    }
    throw new Error('unexpected ' + u);
  };
  return { calls, deps: (store) => ({ store, env, fetchImpl, wallet: async () => ({ address: wallet.publicKey.toBase58(), id: 'walletid123', delegated: true }), market: async () => market, positions: async () => [{ mint: YES, shares: 4.5, ticker: 'BTC-UP', side: 'yes' }], sendTx: async (tx) => { calls.sent.push(tx); return 'SIG123'; } }) };
}
const person = { userId: 'privy:did:privy:abc', keyId: 'k1', canTrade: true };
const setup = async (o = {}) => { const store = fakeStore(), w = world(o); await turnOn(store, person.userId, { wallet: { address: wallet.publicKey.toBase58(), id: 'walletid123' }, maxOrder: 10, maxDay: 25, country: 'NG' }); return { store, w }; };

test('a buy inside the limits is signed by Privy and sent', async () => {
  const { store, w } = await setup();
  const r = await placeOrder({ ...person, kind: 'buy', ticker: 'BTC-UP', side: 'yes', usd: 5 }, w.deps(store));
  assert.equal(r.signature, 'SIG123'); assert.equal(r.usd, 5);
  assert.match(w.calls.order[0], /inputMint=EPjF/); assert.match(w.calls.order[0], /amount=5000000/);
  const p = w.calls.privy[0];
  assert.equal(p.url, 'https://api.privy.io/v1/wallets/walletid123/rpc'); assert.equal(p.body.method, 'signTransaction'); assert.ok(p.headers['privy-authorization-signature']);
  assert.equal(w.calls.sent.length, 1);
  assert.equal((await status(store, person.userId)).spentTodayUsd, 5);
});

test('limits per order and per day, and apps that may not trade, are refused before anything is signed', async () => {
  const { store, w } = await setup();
  await assert.rejects(placeOrder({ ...person, kind: 'buy', ticker: 'BTC-UP', side: 'yes', usd: 11 }, w.deps(store)), /per order/);
  await placeOrder({ ...person, kind: 'buy', ticker: 'BTC-UP', side: 'yes', usd: 10 }, w.deps(store));
  await placeOrder({ ...person, kind: 'buy', ticker: 'BTC-UP', side: 'no', usd: 10 }, w.deps(store));
  await assert.rejects(placeOrder({ ...person, kind: 'buy', ticker: 'BTC-UP', side: 'yes', usd: 6 }, w.deps(store)), /per day/);
  await assert.rejects(placeOrder({ ...person, canTrade: false, kind: 'buy', ticker: 'BTC-UP', side: 'yes', usd: 1 }, w.deps(store)), /not allowed to trade/);
  assert.equal(w.calls.privy.length, 2);
});

test('nothing is signed when AI trading is off, or the order is not a plain World order', async () => {
  const store = fakeStore(), w = world();
  await assert.rejects(placeOrder({ ...person, kind: 'buy', ticker: 'BTC-UP', side: 'yes', usd: 1 }, w.deps(store)), /AI trading is off/);
  const bad = await setup({ orderTx: txOf([ix(BUDGET), ix(ROUTER), SystemProgram.transfer({ fromPubkey: wallet.publicKey, toPubkey: other.publicKey, lamports: 5 })]) });
  await assert.rejects(placeOrder({ ...person, kind: 'buy', ticker: 'BTC-UP', side: 'yes', usd: 1 }, bad.w.deps(bad.store)), /does more than trade/);
  assert.equal(bad.w.calls.privy.length, 0);
});

test('a refused signature does not use up the daily limit', async () => {
  const { store, w } = await setup({ privyOk: false });
  await assert.rejects(placeOrder({ ...person, kind: 'buy', ticker: 'BTC-UP', side: 'yes', usd: 5 }, w.deps(store)), /did not allow/);
  assert.equal((await status(store, person.userId)).spentTodayUsd, 0);
});

test('selling all of a side asks World for the shares held and does not count against the daily limit', async () => {
  const { store, w } = await setup();
  const r = await placeOrder({ ...person, kind: 'sell', ticker: 'BTC-UP', side: 'yes' }, w.deps(store));
  assert.equal(r.signature, 'SIG123'); assert.equal(r.expectedUsdBack, 5.5);
  assert.match(w.calls.order[0], new RegExp(`inputMint=${YES}`)); assert.match(w.calls.order[0], /amount=4500000/); assert.match(w.calls.order[0], new RegExp(`outputMint=${USDC_MINT}`));
  await assert.rejects(placeOrder({ ...person, kind: 'sell', ticker: 'BTC-UP', side: 'no' }, w.deps(store)), /do not hold/);
  assert.equal((await status(store, person.userId)).spentTodayUsd, 0);
});

test('limits must be sensible, and turning off removes the permission record', async () => {
  const store = fakeStore();
  const a = { wallet: { address: wallet.publicKey.toBase58(), id: 'walletid123' }, country: 'NG' };
  await assert.rejects(turnOn(store, 'u', { ...a, maxOrder: 0, maxDay: 10 }), /between \$1/);
  await assert.rejects(turnOn(store, 'u', { ...a, maxOrder: 50, maxDay: 10 }), /cannot be more/);
  await assert.rejects(turnOn(store, 'u', { ...a, maxOrder: 5000, maxDay: 9000 }), /between \$1/);
  await turnOn(store, 'u', { ...a, maxOrder: 5, maxDay: 10 });
  assert.equal((await status(store, 'u')).enabled, true);
  await turnOff(store, 'u');
  assert.equal((await status(store, 'u')).enabled, false);
});

test('Privy signing is refused when it is not configured', async () => {
  await assert.rejects(privySign({ walletId: 'walletid123', transaction: 'AAAA', env: {} }), /not switched on/);
});

test('the order reader agrees with the Solana library on accounts, signers and instructions', () => {
  const p = parseTransaction(goodTx());
  assert.equal(p.keys[0], wallet.publicKey.toBase58()); assert.equal(p.header.required, 1);
  assert.deepEqual(p.instructions.map((x) => x.program), [BUDGET.toBase58(), ROUTER.toBase58()]);
  assert.deepEqual([...p.instructions[1].data], [1, 2, 3]);
  assert.throws(() => parseTransaction('AAAA'));
});

// @solana/web3.js crashed every API route on Vercel (ERR_REQUIRE_ESM from a package it depends on). Keep it out of server files.
test('server files do not import @solana/web3.js', async () => {
  for (const f of ['agent-trade.mjs', 'mcp.mjs', 'world.mjs', 'server.mjs', 'rooms.mjs', 'takes.mjs', 'send.mjs', 'privy-auth.mjs']) {
    const src = await readFile(new URL('../' + f, import.meta.url), 'utf8');
    assert.equal(/from\s+['"]@solana\/web3\.js['"]|require\(['"]@solana\/web3\.js['"]\)/.test(src), false, f);
  }
});

// --- practice trading: pretend money at real prices, for anyone who has not turned on real AI trading ---
import { practiceOrder, practiceStatus, realTradingOn } from '../agent-trade.mjs';
const mk = (o = {}) => ({ ticker: 'BTC-UP-1', title: 'Will BTC go up?', status: 'active', yes: 0.4, no: 0.6, result: '', ...o });

test('practice buy and sell use pretend money at the market price and touch nothing real', async () => {
  const store = fakeStore(); let market = mk();
  const deps = { store, market: async () => market };
  const buy = await practiceOrder({ userId: 'u1', kind: 'buy', ticker: 'BTC-UP-1', side: 'yes', usd: 40 }, deps);
  assert.equal(buy.practice, true); assert.equal(buy.cashUsd, 960); assert.equal(buy.shares, 100); assert.equal(buy.positions.length, 1);
  market = mk({ yes: 0.5 });
  const sold = await practiceOrder({ userId: 'u1', kind: 'sell', ticker: 'BTC-UP-1', side: 'yes' }, deps);
  assert.equal(sold.usd, 50); assert.equal(sold.cashUsd, 1010); assert.equal(sold.positions.length, 0);
  assert.equal((await practiceStatus(store, 'u1')).cashUsd, 1010);
  assert.equal((await practiceStatus(store, 'someone-else')).cashUsd, 1000);        // each person has their own account
});

test('practice orders are refused for too much, too little, closed markets and things not held', async () => {
  const store = fakeStore(); const deps = { store, market: async (t) => (t === 'CLOSED-1' ? mk({ ticker: t, status: 'closed' }) : mk({ ticker: t })) };
  await assert.rejects(() => practiceOrder({ userId: 'u1', kind: 'buy', ticker: 'BTC-UP-1', side: 'yes', usd: 0.5 }, deps), /at least \$1/);
  await assert.rejects(() => practiceOrder({ userId: 'u1', kind: 'buy', ticker: 'BTC-UP-1', side: 'yes', usd: 600 }, deps), /at most \$500/);
  await practiceOrder({ userId: 'u1', kind: 'buy', ticker: 'BTC-UP-1', side: 'yes', usd: 500 }, deps);
  await assert.rejects(() => practiceOrder({ userId: 'u1', kind: 'buy', ticker: 'BTC-UP-1', side: 'no', usd: 501 }, deps), /at most|practice money left/);
  await assert.rejects(() => practiceOrder({ userId: 'u1', kind: 'buy', ticker: 'BTC-UP-1', side: 'no', usd: 500 }, deps).then(() => practiceOrder({ userId: 'u1', kind: 'buy', ticker: 'BTC-UP-1', side: 'no', usd: 10 }, deps)), /practice money left/);
  await assert.rejects(() => practiceOrder({ userId: 'u1', kind: 'buy', ticker: 'CLOSED-1', side: 'yes', usd: 5 }, deps), /not open/);
  await assert.rejects(() => practiceOrder({ userId: 'u2', kind: 'sell', ticker: 'BTC-UP-1', side: 'yes' }, deps), /do not hold/);
  await assert.rejects(() => practiceOrder({ userId: 'u1', kind: 'buy', ticker: 'bad ticker', side: 'yes', usd: 5 }, deps), /ticker/);
});

test('a practice position is paid out when its market ends', async () => {
  const store = fakeStore(); let market = mk();
  const deps = { store, market: async () => market };
  await practiceOrder({ userId: 'u1', kind: 'buy', ticker: 'BTC-UP-1', side: 'yes', usd: 40 }, deps);        // 100 shares
  market = mk({ status: 'finalized', result: 'yes' });
  const after = await practiceStatus(store, 'u1', { market: deps.market });
  assert.equal(after.cashUsd, 1060); assert.equal(after.positions.length, 0);
});

test('buy and sell are practice unless the person turned real AI trading on', async () => {
  const store = fakeStore();
  assert.equal(await realTradingOn(store, person.userId, env), false);
  await turnOn(store, person.userId, { wallet: { address: wallet.publicKey.toBase58(), id: 'walletid123' }, maxOrder: 10, maxDay: 25, country: 'NG' });
  assert.equal(await realTradingOn(store, person.userId, env), true);
  assert.equal(await realTradingOn(store, person.userId, {}), false);                // Privy not set up on the server: practice only
  assert.equal(await realTradingOn(store, 'someone-else', env), false);
});
