// Rooms: a link you send to friends. A room holds one or more markets, the people who joined, their calls and a chat.
// A duel is a room with one market and two people. A game night is a room with every market of one match. An open room is a chat
// around a topic or an X post. Anyone can call free with just a name, from anywhere. People with a wallet can also put real money on a
// market from inside the room: the trade is made on World from their own wallet, and the room only counts it after reading the
// transaction off Solana and checking it was this wallet buying this side of this market.
import { createHash, randomBytes } from 'node:crypto';
import { allow, USDC_MINT } from './world.mjs';
import { verifyWalletSignature } from './takes.mjs';
import { AI_PLAYERS, isAiKey, aiPlayer, askModel, taggedAi, provider, dailyAsks, askCostUsd } from './room-ai.mjs';

export const LIMITS = { members: 50, markets: 12, messages: 500, title: 80, name: 24, text: 400 };
const TICKER = /^[A-Z0-9-]{3,80}$/;
const clean = (s, n) => String(s ?? '').replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
export const cleanName = (s) => clean(s, LIMITS.name);
export const cleanTitle = (s) => clean(s, LIMITS.title);
export const cleanText = (s) => clean(s, LIMITS.text);
export const roomId = () => randomBytes(5).toString('hex');
/** A person is the hash of a secret that only their browser holds. The secret itself is never stored. */
export const memberKey = (device) => {
  const d = String(device || '');
  if (d.length < 20 || d.length > 120) throw Object.assign(new Error('Your browser did not send an identity. Reload and try again.'), { status: 400 });
  return createHash('sha256').update('clue-room:' + d).digest('hex').slice(0, 16);
};
export const cleanTickers = (list) => [...new Set((Array.isArray(list) ? list : []).map((t) => String(t).toUpperCase()).filter((t) => TICKER.test(t)))].slice(0, LIMITS.markets);

/** Can a call still be made on this market? Needs an open market with some time left. */
export function canCall(m, now = Date.now() / 1000, lead = 30) {
  if (!m) return 'We could not load that market. Try again in a moment.';
  if (m.result === 'yes' || m.result === 'no' || (m.status && m.status !== 'active')) return 'That market has ended.';
  if (m.closeTime && m.closeTime <= now + lead) return 'That market is about to end. Pick another.';
  return null;
}

/** Scores: a call is right when its side matches the result. Ranked by right calls, then fewest wrong, then name. */
export function scoreRoom(members, calls, markets) {
  const rows = new Map(members.map((m) => [m.key, { key: m.key, name: m.name, right: 0, wrong: 0, open: 0, staked: 0, pnl: 0 }]));
  for (const c of calls) {
    const r = rows.get(c.key); if (!r) continue;
    const res = markets[c.ticker] && markets[c.ticker].result, paid = c.real && c.usd > 0;
    if (paid) r.staked = Math.round((r.staked + c.usd) * 100) / 100;
    if (res !== 'yes' && res !== 'no') r.open++;
    else if (res === c.side) { r.right++; if (c.real && c.usd != null) r.pnl = Math.round((r.pnl + c.shares - c.usd) * 100) / 100; }
    else { r.wrong++; if (paid) r.pnl = Math.round((r.pnl - c.usd) * 100) / 100; }
  }
  return [...rows.values()].sort((a, b) => b.right - a.right || a.wrong - b.wrong || a.name.localeCompare(b.name));
}

/** Reads a World trade off a Solana transaction: it must have worked, be signed by this wallet, and have given this wallet shares of this outcome. */
export function readTrade(t, wallet, mint) {
  if (!t || !t.meta || !t.transaction) throw Object.assign(new Error('Solana has not shown that transaction yet. Try again in a moment.'), { status: 404 });
  if (t.meta.err) throw Object.assign(new Error('That trade failed on Solana, so it does not count.'), { status: 400 });
  const signer = (t.transaction.message.accountKeys || []).find((k) => k.signer);
  if (!signer || signer.pubkey !== wallet) throw Object.assign(new Error('That trade was not made by the wallet linked to you in this room.'), { status: 400 });
  const total = (list, m) => (list || []).filter((b) => b.owner === wallet && b.mint === m).reduce((n, b) => n + Number((b.uiTokenAmount && b.uiTokenAmount.uiAmount) || 0), 0);
  const shares = Math.round((total(t.meta.postTokenBalances, mint) - total(t.meta.preTokenBalances, mint)) * 1e6) / 1e6;
  if (!(shares > 0)) throw Object.assign(new Error('That transaction did not buy shares of this side of this market.'), { status: 400 });
  const spent = total(t.meta.preTokenBalances, USDC_MINT) - total(t.meta.postTokenBalances, USDC_MINT);
  return { shares, usd: spent > 0 ? Math.round(spent * 100) / 100 : null, blockTime: t.blockTime || null };
}
export const walletMessage = (roomId, key) => `clue:room-wallet:1:${roomId}:${key}`;
async function fetchTx(signature, { rpc = process.env.CLUE_SOLANA_RPC || 'https://solana-rpc.publicnode.com', fetchImpl = fetch, tries = 6, wait = 1500 } = {}) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{60,100}$/.test(String(signature || ''))) throw Object.assign(new Error('That is not a transaction signature.'), { status: 400 });
  for (let i = 0; i < tries; i++) {
    const r = await fetchImpl(rpc, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransaction', params: [signature, { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }] }), signal: AbortSignal.timeout(12000) });
    const t = (await r.json().catch(() => ({}))).result;
    if (t) return t;
    await new Promise((ok) => setTimeout(ok, wait));
  }
  throw Object.assign(new Error('Solana has not shown that transaction yet. Try again in a moment.'), { status: 404 });
}

export const X_POST = /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status\/(\d{5,25})(?:[/?#]|$)/;
/** Reads one X post from its link through X's public oEmbed address. It works for a link someone pastes and needs no X account or key. */
export async function readXPost(link, fetchImpl = fetch) {
  const m = X_POST.exec(String(link || '').trim());
  if (!m) throw Object.assign(new Error('Paste the link to one post on X, like https://x.com/name/status/123.'), { status: 400 });
  const url = `https://x.com/${m[1]}/status/${m[2]}`;
  const r = await fetchImpl(`https://publish.twitter.com/oembed?omit_script=1&dnt=1&url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw Object.assign(new Error('Could not read that post. It may be private or deleted.'), { status: 404 });
  const j = await r.json();
  const p = /<p[^>]*>([\s\S]*?)<\/p>/.exec(String(j.html || ''));
  const text = clean(String(p ? p[1] : '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&mdash;/g, '—'), 300);
  if (!text) throw Object.assign(new Error('Could not read the words of that post.'), { status: 404 });
  return { url, author: clean(j.author_name, 60) || m[1], handle: m[1], text };
}

let ready;
async function ensure(store) {
  ready ||= (async () => {
    await store.run('CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, title TEXT NOT NULL, kind TEXT NOT NULL, creator TEXT NOT NULL, tickers TEXT NOT NULL, post TEXT, created_at TEXT NOT NULL)');
    await store.run('CREATE TABLE IF NOT EXISTS room_members (room_id TEXT NOT NULL, mkey TEXT NOT NULL, name TEXT NOT NULL, joined_at TEXT NOT NULL, PRIMARY KEY (room_id, mkey))');
    await store.run('ALTER TABLE room_members ADD COLUMN wallet TEXT').catch(() => {});   // for rooms made before wallets were linked
    await store.run('CREATE TABLE IF NOT EXISTS room_calls (room_id TEXT NOT NULL, mkey TEXT NOT NULL, ticker TEXT NOT NULL, side TEXT NOT NULL, price INTEGER NOT NULL, made_at TEXT NOT NULL, PRIMARY KEY (room_id, mkey, ticker))');
    for (const c of ['real INTEGER', 'shares REAL', 'usd REAL', 'sig TEXT']) await store.run('ALTER TABLE room_calls ADD COLUMN ' + c).catch(() => {});
    await store.run('CREATE UNIQUE INDEX IF NOT EXISTS room_calls_sig ON room_calls(sig)').catch(() => {});
    await store.run('CREATE TABLE IF NOT EXISTS room_messages (id TEXT PRIMARY KEY, room_id TEXT NOT NULL, mkey TEXT NOT NULL, text TEXT NOT NULL, made_at TEXT NOT NULL)');
    await store.run('CREATE INDEX IF NOT EXISTS room_messages_room ON room_messages(room_id, made_at)');
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

/** Handles /api/rooms*. `market(ticker)` returns the live market or null. */
export async function roomsRoute(req, res, url, { json, getBody, store, market, fetchImpl = fetch, ask = askModel }) {
  const path = url.pathname;
  if (!path.startsWith('/api/rooms')) return false;
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim() || 'x';
  try {
    await ensure(store);
    const live = async (t) => { try { return await market(t); } catch { return null; } };
    const nowIso = () => new Date().toISOString();
    const load = async (id) => {
      const row = await store.get('SELECT * FROM rooms WHERE id=?', id);
      if (!row) throw Object.assign(new Error('That room does not exist.'), { status: 404 });
      return row;
    };
    const joinAs = async (id, key, name) => {
      const has = await store.get('SELECT name FROM room_members WHERE room_id=? AND mkey=?', id, key);
      if (has) return has.name;
      const n = (await store.get('SELECT count(*) AS n FROM room_members WHERE room_id=?', id)).n;
      if (Number(n) >= LIMITS.members) throw Object.assign(new Error('This room is full.'), { status: 409 });
      const nm = cleanName(name);
      if (nm.length < 2) throw Object.assign(new Error('Pick a name of at least 2 letters.'), { status: 400 });
      await store.run('INSERT INTO room_members (room_id, mkey, name, joined_at) VALUES (?,?,?,?)', id, key, nm, nowIso());
      return nm;
    };
    const makeCall = async (id, key, tickers, ticker, side) => {
      if (!tickers.includes(ticker)) throw Object.assign(new Error('That market is not in this room.'), { status: 400 });
      if (side !== 'yes' && side !== 'no') throw Object.assign(new Error('Pick Yes or No.'), { status: 400 });
      const m = await live(ticker), why = canCall(m);
      if (why) throw Object.assign(new Error(why), { status: 409 });
      if (await store.get('SELECT side FROM room_calls WHERE room_id=? AND mkey=? AND ticker=?', id, key, ticker)) throw Object.assign(new Error('You already made your call on this one. Calls cannot be changed.'), { status: 409 });
      await store.run('INSERT INTO room_calls (room_id, mkey, ticker, side, price, made_at) VALUES (?,?,?,?,?,?)', id, key, ticker, side, Math.round(m[side] * 100), nowIso());
    };

    /** How many asks the AI players may still make today, over all rooms. Every ask is written to ai_usage, which also counts toward the shared daily AI cap. */
    const day = () => new Date().toISOString().slice(0, 10);
    const asksLeft = async () => Math.max(0, dailyAsks() - Number((await store.get("SELECT COUNT(*) AS n FROM ai_usage WHERE user_id='room-ai' AND day=?", day()))?.n || 0));
    const chargeAsk = () => store.run("INSERT INTO ai_usage (id,user_id,day,created_at,status,cost_usd,estimated) VALUES (?,?,?,?,'done',?,1)", randomBytes(8).toString('hex'), 'room-ai', day(), nowIso(), askCostUsd());
    /** The calls the AI players in this room still owe on markets that are open. */
    const aiOwed = (members, calls, tickers, markets) => {
      const have = new Set(calls.map((c) => c.key + '|' + c.ticker)), owed = [];
      for (const t of tickers) if (markets[t] && !canCall(markets[t])) for (const p of members) if (isAiKey(p.key) && !have.has(p.key + '|' + t)) owed.push({ key: p.key, ticker: t });
      return owed;
    };

    if (req.method === 'POST' && path === '/api/rooms') {
      if (!allow('room:' + ip, 8)) return json(res, 429, { error: 'Too many rooms. Try again in a minute.' }), true;
      const b = await getBody(req), key = memberKey(b.device);
      const tickers = cleanTickers(b.tickers);
      if (!tickers.length && b.kind !== 'chat') return json(res, 400, { error: 'Pick at least one market.' }), true;
      const kind = ['duel', 'night', 'chat'].includes(b.kind) ? b.kind : tickers.length > 1 ? 'night' : 'duel';
      const title = cleanTitle(b.title);
      if (title.length < 3) return json(res, 400, { error: 'Give the room a short title.' }), true;
      const id = roomId();
      await store.run('INSERT INTO rooms (id, title, kind, creator, tickers, post, created_at) VALUES (?,?,?,?,?,?,?)', id, title, kind, key, JSON.stringify(tickers), null, nowIso());
      await joinAs(id, key, b.name);
      if (b.side) await makeCall(id, key, tickers, tickers[0], b.side);
      return json(res, 201, { id }), true;
    }

    const m = path.match(/^\/api\/rooms\/([a-f0-9]{10})(?:\/(join|call|messages|markets|post|wallet|trade|ai))?$/);
    if (!m) return json(res, 404, { error: 'Not found' }), true;
    const [, id, action] = m;

    if (req.method === 'GET' && !action) {
      const room = await load(id), tickers = JSON.parse(room.tickers);
      const members = (await store.all('SELECT mkey AS key, name, joined_at, wallet FROM room_members WHERE room_id=? ORDER BY joined_at ASC', id));
      const calls = (await store.all('SELECT mkey AS key, ticker, side, price, real, shares, usd, sig FROM room_calls WHERE room_id=?', id));
      const msgs = (await store.all('SELECT id, mkey AS key, text, made_at AS at FROM room_messages WHERE room_id=? ORDER BY made_at DESC LIMIT 100', id)).reverse();
      const markets = {};
      await Promise.all(tickers.map(async (t) => { const x = await live(t); if (x) markets[t] = { ticker: t, yesMint: x.yesMint || null, noMint: x.noMint || null, title: x.title, eventTitle: x.eventTitle || '', yes: x.yes, no: x.no, closeTime: x.closeTime, status: x.status, result: x.result || null, updown: /\bup or down\b/i.test(x.eventTitle || '') }; }));
      const dev = req.headers['x-clue-device'], me = dev ? memberKey(dev) : null;   // sent as a header so the secret never lands in a URL or a log
      const names = Object.fromEntries(members.map((x) => [x.key, x.name]));
      return json(res, 200, {
        room: { id, title: room.title, kind: room.kind, createdAt: room.created_at, post: room.post ? JSON.parse(room.post) : null, mine: me === room.creator },
        now: Date.now() / 1000, tickers, markets, joined: !!(me && names[me]), me: me && names[me] ? { key: me, name: names[me], wallet: (members.find((x) => x.key === me) || {}).wallet || null } : null,
        members: members.map((x) => ({ key: x.key, name: x.name, wallet: x.wallet || null, ai: isAiKey(x.key) })),
        ai: { available: !!(provider() || ask !== askModel), capped: (await asksLeft()) <= 0, on: members.some((x) => isAiKey(x.key)), pending: aiOwed(members, calls, tickers, markets).length },
        calls: calls.map((c) => ({ key: c.key, name: names[c.key] || '?', ticker: c.ticker, side: c.side, price: c.price, real: !!c.real, shares: c.real ? c.shares : null, usd: c.real ? c.usd : null, sig: c.real ? c.sig : null })),
        scores: scoreRoom(members, calls, markets).map((r) => ({ ...r, ai: isAiKey(r.key) })),
        messages: msgs.map((x) => ({ id: x.id, name: names[x.key] || '?', text: x.text, at: x.at, mine: x.key === me })),
      }), true;
    }

    const b = req.method === 'POST' ? await getBody(req) : {};
    const key = memberKey(b.device);
    const room = await load(id), tickers = JSON.parse(room.tickers);

    if (req.method === 'POST' && action === 'join') {
      if (!allow('join:' + ip, 20)) return json(res, 429, { error: 'Slow down for a minute.' }), true;
      const name = await joinAs(id, key, b.name);
      return json(res, 200, { name }), true;
    }
    if (!(await store.get('SELECT mkey FROM room_members WHERE room_id=? AND mkey=?', id, key))) return json(res, 403, { error: 'Join the room first.' }), true;

    if (req.method === 'POST' && action === 'wallet') {
      const wallet = String(b.wallet || '');
      if (!verifyWalletSignature(wallet, walletMessage(id, key), String(b.signature || ''))) return json(res, 400, { error: 'The wallet signature did not check out.' }), true;
      if (await store.get('SELECT mkey FROM room_members WHERE room_id=? AND wallet=? AND mkey<>?', id, wallet, key)) return json(res, 409, { error: 'That wallet is already linked to someone else in this room.' }), true;
      await store.run('UPDATE room_members SET wallet=? WHERE room_id=? AND mkey=?', wallet, id, key);
      return json(res, 200, { wallet }), true;
    }
    if (req.method === 'POST' && action === 'trade') {
      if (!allow('rtrade:' + ip, 20)) return json(res, 429, { error: 'Slow down for a minute.' }), true;
      const ticker = String(b.ticker || '').toUpperCase(), side = b.side;
      if (!tickers.includes(ticker)) return json(res, 400, { error: 'That market is not in this room.' }), true;
      if (side !== 'yes' && side !== 'no') return json(res, 400, { error: 'Pick Yes or No.' }), true;
      const who = await store.get('SELECT wallet FROM room_members WHERE room_id=? AND mkey=?', id, key);
      if (!who.wallet) return json(res, 400, { error: 'Link your wallet to this room first.' }), true;
      if (await store.get('SELECT mkey FROM room_calls WHERE sig=?', String(b.signature || ''))) return json(res, 409, { error: 'That trade is already counted.' }), true;
      const mk = await live(ticker);
      if (!mk || !mk.yesMint) return json(res, 503, { error: 'Could not check the market right now. Try again in a moment.' }), true;
      const t = await fetchTx(b.signature, { fetchImpl });
      const got = readTrade(t, who.wallet, side === 'yes' ? mk.yesMint : mk.noMint);
      if (!got.blockTime || Date.now() / 1000 - got.blockTime > 900) return json(res, 400, { error: 'That trade is too old to count here.' }), true;
      if (mk.closeTime && got.blockTime >= mk.closeTime) return json(res, 400, { error: 'That trade was made after the market closed.' }), true;
      const have = await store.get('SELECT side, real FROM room_calls WHERE room_id=? AND mkey=? AND ticker=?', id, key, ticker);
      if (have && have.side !== side) return json(res, 409, { error: 'You already called the other side here. Calls cannot be changed.' }), true;
      if (have && have.real) return json(res, 409, { error: 'You already have a real trade counted on this market.' }), true;
      if (have) await store.run('UPDATE room_calls SET real=1, shares=?, usd=?, sig=? WHERE room_id=? AND mkey=? AND ticker=?', got.shares, got.usd, b.signature, id, key, ticker);
      else await store.run('INSERT INTO room_calls (room_id, mkey, ticker, side, price, made_at, real, shares, usd, sig) VALUES (?,?,?,?,?,?,?,?,?,?)', id, key, ticker, side, Math.round(mk[side] * 100), nowIso(), 1, got.shares, got.usd, b.signature);
      return json(res, 201, { shares: got.shares, usd: got.usd }), true;
    }
    if (req.method === 'POST' && action === 'ai') {
      if (!allow('rai:' + ip, 30)) return json(res, 429, { error: 'Slow down for a minute.' }), true;
      const members = await store.all('SELECT mkey AS key, name FROM room_members WHERE room_id=?', id);
      if (b.add && !members.some((x) => isAiKey(x.key))) {
        if (members.length + AI_PLAYERS.length > LIMITS.members) return json(res, 409, { error: 'This room is full.' }), true;
        for (const p of AI_PLAYERS) { await joinAs(id, p.key, p.name); members.push({ key: p.key, name: p.name }); }
      }
      if (!members.some((x) => isAiKey(x.key))) return json(res, 400, { error: 'Add the AI players first.' }), true;
      const calls = await store.all('SELECT mkey AS key, ticker FROM room_calls WHERE room_id=?', id), markets = {};
      await Promise.all(tickers.map(async (t) => { const x = await live(t); if (x) markets[t] = x; }));
      // A few at a time, so one request stays quick. The room asks again while any are still owed.
      const left = await asksLeft();
      if (left <= 0) return json(res, 200, { made: 0, done: true }), true;
      const batch = aiOwed(members, calls, tickers, markets).slice(0, Math.min(4, left));
      await Promise.all(batch.map(() => chargeAsk()));
      const made = (await Promise.all(batch.map(async (o) => {
        const p = aiPlayer(o.key), pick = await ask({ market: markets[o.ticker], style: p.style });
        if (!pick) return 0;
        try { await makeCall(id, o.key, tickers, o.ticker, pick.side); } catch { return 0; }
        if (pick.reason) await store.run('INSERT INTO room_messages (id, room_id, mkey, text, made_at) VALUES (?,?,?,?,?)', randomBytes(6).toString('hex'), id, o.key, pick.reason, nowIso());
        return 1;
      }))).reduce((n, x) => n + x, 0);
      return json(res, 200, { made }), true;
    }
    if (req.method === 'POST' && action === 'call') {
      if (!allow('rcall:' + ip, 60)) return json(res, 429, { error: 'Slow down for a minute.' }), true;
      await makeCall(id, key, tickers, String(b.ticker || '').toUpperCase(), b.side);
      return json(res, 201, { ok: true }), true;
    }
    if (req.method === 'POST' && action === 'messages') {
      if (!allow('rmsg:' + ip, 20)) return json(res, 429, { error: 'Slow down a little.' }), true;
      const text = cleanText(b.text);
      if (!text) return json(res, 400, { error: 'Write something.' }), true;
      if (Number((await store.get('SELECT count(*) AS n FROM room_messages WHERE room_id=?', id)).n) >= LIMITS.messages) return json(res, 409, { error: 'This chat is full.' }), true;
      await store.run('INSERT INTO room_messages (id, room_id, mkey, text, made_at) VALUES (?,?,?,?,?)', randomBytes(6).toString('hex'), id, key, text, nowIso());
      // Tag an AI player (@careful, @bold or @ai) and it answers in the chat.
      const tagged = isAiKey(key) ? [] : taggedAi(text);
      if (tagged.length && (await asksLeft()) > 0) {
        const members = await store.all('SELECT mkey AS key, name FROM room_members WHERE room_id=?', id);
        const who = tagged.filter((k) => members.some((x) => x.key === k)).slice(0, Math.min(2, await asksLeft()));
        if (who.length) {
          const markets = (await Promise.all(tickers.map((t) => live(t)))).filter(Boolean);
          const names = Object.fromEntries(members.map((x) => [x.key, x.name]));
          const recent = (await store.all('SELECT mkey AS key, text FROM room_messages WHERE room_id=? ORDER BY made_at DESC LIMIT 8', id)).reverse().map((x) => ({ name: names[x.key] || '?', text: x.text }));
          await Promise.all(who.map(() => chargeAsk()));
          await Promise.all(who.map(async (k) => {
            const r = await ask({ markets, style: aiPlayer(k).style, question: text, recent });
            if (r && r.reply) await store.run('INSERT INTO room_messages (id, room_id, mkey, text, made_at) VALUES (?,?,?,?,?)', randomBytes(6).toString('hex'), id, k, r.reply, nowIso());
          }));
        }
      }
      return json(res, 201, { ok: true }), true;
    }
    if (req.method === 'POST' && action === 'markets') {
      const add = cleanTickers(b.tickers), next = [...new Set([...tickers, ...add])].slice(0, LIMITS.markets);
      if (!add.length) return json(res, 400, { error: 'Pick a market to add.' }), true;
      await store.run('UPDATE rooms SET tickers=? WHERE id=?', JSON.stringify(next), id);
      return json(res, 200, { tickers: next }), true;
    }
    if (req.method === 'POST' && action === 'post') {
      if (!allow('rpost:' + ip, 10)) return json(res, 429, { error: 'Slow down for a minute.' }), true;
      const post = await readXPost(b.url, fetchImpl);
      await store.run('UPDATE rooms SET post=? WHERE id=?', JSON.stringify(post), id);
      return json(res, 200, { post }), true;
    }
  } catch (e) { json(res, e.status || 400, { error: e.message || 'Something went wrong.' }); return true; }
  json(res, 404, { error: 'Not found' }); return true;
}
