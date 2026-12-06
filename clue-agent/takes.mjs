// Saved takes, threads and the leaderboard. A take is only saved after the server has read the seal off Solana itself:
// a memo with the take's hash, signed by the wallet that wrote the take. A comment is only saved with a signature from
// the commenter's wallet. So every name on a take or a comment is a wallet that proved it.
import { createHash, createPublicKey, verify } from 'node:crypto';
import { takeRecord, takeHash, sealMemo } from './solana-take.mjs';
import { allow } from './world.mjs';

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function b58decode(s) {
  let n = 0n;
  for (const ch of String(s)) { const i = ALPHABET.indexOf(ch); if (i < 0) throw new Error('bad base58'); n = n * 58n + BigInt(i); }
  let hex = n.toString(16); if (hex.length % 2) hex = '0' + hex;
  let bytes = hex === '00' ? [] : [...Buffer.from(hex, 'hex')];
  for (const ch of String(s)) { if (ch === '1') bytes.unshift(0); else break; }
  return Uint8Array.from(bytes);
}
const SPKI = Buffer.from('302a300506032b6570032100', 'hex');
/** True when `sigB58` is the owner wallet's ed25519 signature over `message`. */
export function verifyWalletSignature(ownerB58, message, sigB58) {
  try {
    const raw = b58decode(ownerB58); const sig = b58decode(sigB58);
    if (raw.length !== 32 || sig.length !== 64) return false;
    const key = createPublicKey({ key: Buffer.concat([SPKI, Buffer.from(raw)]), format: 'der', type: 'spki' });
    return verify(null, Buffer.from(message), key, Buffer.from(sig));
  } catch { return false; }
}

export const commentMessage = (takeId, text) => `clue:comment:1:${takeId}:${createHash('sha256').update(text).digest('hex')}`;
export const cleanComment = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 400);
export const takeId = (hash) => String(hash).slice(0, 16);

/** Reads the seal transaction from Solana and checks it is this take's memo, signed by its owner and not failed. */
export async function verifySeal(rec, signature, { rpc = process.env.CLUE_SOLANA_RPC || 'https://solana-rpc.publicnode.com', fetchImpl = fetch, tries = 6, wait = 1500 } = {}) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{60,100}$/.test(String(signature || ''))) throw new Error('That is not a transaction signature.');
  const want = await sealMemo(rec);
  for (let i = 0; i < tries; i++) {
    const r = await fetchImpl(rpc, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransaction', params: [signature, { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }] }), signal: AbortSignal.timeout(12000) });
    const t = (await r.json().catch(() => ({}))).result;
    if (t) {
      if (t.meta && t.meta.err) throw new Error('That transaction failed on Solana.');
      const msg = t.transaction.message;
      const signer = (msg.accountKeys || []).find((k) => k.signer);
      if (!signer || signer.pubkey !== rec.owner) throw new Error('The seal was not signed by the wallet that wrote this take.');
      const memo = (msg.instructions || []).find((x) => x.program === 'spl-memo' && x.parsed === want);
      if (!memo) throw new Error('That transaction does not carry this take.');
      return { blockTime: t.blockTime || null };
    }
    await new Promise((ok) => setTimeout(ok, wait));
  }
  throw new Error('Solana has not shown that transaction yet. Try again in a moment.');
}

/**
 * A take only counts if it was made before the result, and what it says about itself matches the world:
 * its date is the day it was sealed on Solana, the market was still open then, and the price it quotes is the market's price.
 * Without this, someone could seal a take after the result is known, or quote a made-up price to inflate their return.
 */
export function checkFresh(rec, blockTime, mk, { dateSlack = 900, priceSlack = 15 } = {}) {
  if (!blockTime) throw new Error('Solana has not given a time for that seal yet. Try again in a moment.');
  const made = Date.parse(rec.createdAt) / 1000;
  if (!Number.isFinite(made) || Math.abs(made - blockTime) > dateSlack) throw new Error('The date on this take does not match when it was sealed on Solana.');
  if (!mk) throw Object.assign(new Error('Could not check the market right now. Try again in a moment.'), { status: 503 });
  if (mk.result === 'yes' || mk.result === 'no' || (mk.status && mk.status !== 'active')) throw new Error('This market is no longer open, so a take cannot be added.');
  if (mk.closeTime && blockTime >= mk.closeTime) throw new Error('This market has closed, so a take cannot be added.');
  const price = rec.side === 'yes' ? mk.yes : mk.no;
  if (!(price > 0) || Math.abs(price * 100 - rec.priceCents) > priceSlack) throw new Error('The price on this take is not the market price.');
}

/** How a take stands: open, or right/wrong once World has the market's result. */
export function standing(rec, result) {
  if (result !== 'yes' && result !== 'no') return { status: 'open' };
  const right = rec.side === result;
  return { status: 'resolved', right, returnPct: right ? Math.round((100 / rec.priceCents - 1) * 100) : -100, brier: Math.round(Math.pow(rec.confidence / 100 - (right ? 1 : 0), 2) * 1000) / 1000 };
}

/** One row per wallet: how many calls, how many resolved, hit rate, current streak, and how well calibrated. Rows carry `at` (when the take was made) so the streak follows the order they were made. */
export function rank(rows) {
  const by = new Map();
  for (const r of rows) {
    const o = by.get(r.owner) || { owner: r.owner, takes: 0, resolved: 0, right: 0, brier: 0, done: [] };
    o.takes++;
    if (r.standing.status === 'resolved') { o.resolved++; if (r.standing.right) o.right++; o.brier += r.standing.brier; o.done.push({ at: r.at || '', right: r.standing.right }); }
    by.set(r.owner, o);
  }
  const streakOf = (done) => { let n = 0; for (const d of [...done].sort((x, y) => String(x.at).localeCompare(String(y.at))).reverse()) { if (!d.right) break; n++; } return n; };
  return [...by.values()].map((o) => ({ owner: o.owner, takes: o.takes, resolved: o.resolved, right: o.right, streak: streakOf(o.done), hitRate: o.resolved ? Math.round((o.right / o.resolved) * 100) : null, brier: o.resolved ? Math.round((o.brier / o.resolved) * 1000) / 1000 : null }))
    .sort((x, y) => (y.resolved > 0) - (x.resolved > 0) || (y.hitRate ?? -1) - (x.hitRate ?? -1) || y.resolved - x.resolved || y.takes - x.takes);
}

let ready;
async function ensure(store) {
  ready ||= (async () => {
    await store.run('CREATE TABLE IF NOT EXISTS takes (id TEXT PRIMARY KEY, record TEXT NOT NULL, owner TEXT NOT NULL, market_id TEXT NOT NULL, signature TEXT NOT NULL, sealed_at TEXT, created_at TEXT NOT NULL)');
    await store.run('CREATE TABLE IF NOT EXISTS take_comments (id TEXT PRIMARY KEY, take_id TEXT NOT NULL, owner TEXT NOT NULL, text TEXT NOT NULL, signature TEXT NOT NULL, created_at TEXT NOT NULL)');
    await store.run('CREATE INDEX IF NOT EXISTS takes_owner ON takes(owner, created_at)');
    await store.run('CREATE INDEX IF NOT EXISTS take_comments_take ON take_comments(take_id, created_at)');
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

const view = (row) => { const record = JSON.parse(row.record); return { id: row.id, record, signature: row.signature, sealedAt: row.sealed_at, createdAt: row.created_at }; };

/** Handles /api/takes*, /api/leaderboard. `market(ticker)` returns {title,yes,no,result,closeTime} or null. */
export async function takesRoute(req, res, url, { json, getBody, store, market }) {
  const path = url.pathname;
  if (!(path.startsWith('/api/takes') || path === '/api/leaderboard')) return false;
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim() || 'x';
  try {
    await ensure(store);
    const resultOf = async (id) => { try { const m = await market(id); return m || null; } catch { return null; } };
    if (req.method === 'POST' && path === '/api/takes') {
      if (!allow('take:' + ip, 10)) return json(res, 429, { error: 'Too many takes. Try again in a minute.' }), true;
      const b = await getBody(req);
      const rec = takeRecord(b.record || {});
      const hash = await takeHash(rec), id = takeId(hash);
      if (await store.get('SELECT id FROM takes WHERE id=?', id)) return json(res, 200, { id, existing: true }), true;
      const { blockTime } = await verifySeal(rec, b.signature);
      checkFresh(rec, blockTime, await resultOf(rec.marketId));
      await store.run('INSERT INTO takes (id, record, owner, market_id, signature, sealed_at, created_at) VALUES (?,?,?,?,?,?,?)', id, JSON.stringify(rec), rec.owner, rec.marketId, b.signature, blockTime ? new Date(blockTime * 1000).toISOString() : null, new Date().toISOString());
      return json(res, 201, { id }), true;
    }
    const one = path.match(/^\/api\/takes\/([a-f0-9]{16})$/);
    if (req.method === 'GET' && one) {
      const row = await store.get('SELECT * FROM takes WHERE id=?', one[1]);
      if (!row) return json(res, 404, { error: 'Take not found.' }), true;
      const t = view(row), m = await resultOf(t.record.marketId);
      const comments = (await store.all('SELECT id, owner, text, created_at FROM take_comments WHERE take_id=? ORDER BY created_at ASC LIMIT 200', t.id)).map((c) => ({ id: c.id, owner: c.owner, text: c.text, createdAt: c.created_at }));
      const others = await store.get('SELECT count(*) AS n FROM takes WHERE owner=?', t.record.owner);
      return json(res, 200, { take: t, market: m, standing: standing(t.record, m && m.result), comments, authorTakes: Number(others && others.n) || 1 }), true;
    }
    const cm = path.match(/^\/api\/takes\/([a-f0-9]{16})\/comments$/);
    if (req.method === 'POST' && cm) {
      if (!allow('comment:' + ip, 15)) return json(res, 429, { error: 'Too many comments. Try again in a minute.' }), true;
      const row = await store.get('SELECT id FROM takes WHERE id=?', cm[1]);
      if (!row) return json(res, 404, { error: 'Take not found.' }), true;
      const b = await getBody(req), text = cleanComment(b.text);
      if (text.length < 2) return json(res, 400, { error: 'Write a comment.' }), true;
      if (!verifyWalletSignature(String(b.owner || ''), commentMessage(cm[1], text), String(b.signature || ''))) return json(res, 400, { error: 'The wallet signature did not check out.' }), true;
      if (await store.get('SELECT id FROM take_comments WHERE take_id=? AND owner=? AND text=?', cm[1], b.owner, text)) return json(res, 409, { error: 'You already said that on this take.' }), true;
      const id = createHash('sha256').update(cm[1] + b.owner + text + Date.now()).digest('hex').slice(0, 16);
      await store.run('INSERT INTO take_comments (id, take_id, owner, text, signature, created_at) VALUES (?,?,?,?,?,?)', id, cm[1], b.owner, text, b.signature, new Date().toISOString());
      return json(res, 201, { id }), true;
    }
    if (req.method === 'GET' && path === '/api/takes') {
      const mk = (url.searchParams.get('market') || '').toUpperCase(), ow = url.searchParams.get('owner') || '';
      const many = (url.searchParams.get('owners') || '').split(',').filter((a) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)).slice(0, 20);
      const rows = many.length ? await store.all(`SELECT * FROM takes WHERE owner IN (${many.map(() => '?').join(',')}) ORDER BY created_at DESC LIMIT 30`, ...many)
        : mk && /^[A-Z0-9-]{3,80}$/.test(mk) ? await store.all('SELECT * FROM takes WHERE market_id=? ORDER BY created_at DESC LIMIT 30', mk)
        : /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(ow) ? await store.all('SELECT * FROM takes WHERE owner=? ORDER BY created_at DESC LIMIT 50', ow)
        : await store.all('SELECT * FROM takes ORDER BY created_at DESC LIMIT 30');
      const items = [];
      for (const row of rows) { const t = view(row), m = await resultOf(t.record.marketId); items.push({ ...t, market: m && { title: m.title, yes: m.yes, no: m.no }, standing: standing(t.record, m && m.result) }); }
      return json(res, 200, { takes: items }), true;
    }
    if (req.method === 'GET' && path === '/api/leaderboard') {
      const day = url.searchParams.get('period') === 'day';
      const rows = (day ? await store.all('SELECT * FROM takes WHERE created_at >= ? ORDER BY created_at DESC LIMIT 2000', new Date(Date.now() - 86400000).toISOString()) : await store.all('SELECT * FROM takes ORDER BY created_at DESC LIMIT 2000')).map(view);
      const cache = new Map(); const out = [];
      for (const t of rows) { if (!cache.has(t.record.marketId)) cache.set(t.record.marketId, await resultOf(t.record.marketId)); const m = cache.get(t.record.marketId); out.push({ owner: t.record.owner, at: t.createdAt, standing: standing(t.record, m && m.result) }); }
      return json(res, 200, { leaders: rank(out).slice(0, 50) }), true;
    }
  } catch (e) { json(res, e.status || 400, { error: e.message || 'Something went wrong.' }); return true; }
  json(res, 404, { error: 'Not found' }); return true;
}
