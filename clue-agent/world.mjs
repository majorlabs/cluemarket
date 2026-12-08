// World Prediction Markets (docs.world.xyz) for Clue. The API key lives on the server only.
// The server never signs and never holds a wallet: it asks World for an unsigned order, the person signs it in their own
// wallet, and the server relays the signed transaction to World's Lander. Country rules from World's Restricted Countries
// page are enforced on the two trading routes.

export const WORLD = { order: 'https://quote-api.world.xyz', meta: (process.env.CLUE_WORLD_META_BASE || 'https://api.world.xyz').replace(/\/+$/, ''), lander: 'https://lander.world.xyz' };
export const CASH_MINT = 'CASHx9KJUStyftLFWGvEVf59SGeG9sh5FfcnZMVPCASH';
export const SOL_MINT = 'So11111111111111111111111111111111111111112';
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

/** ISO codes for World's restricted list (read from docs.world.xyz/countries on Dec 6, 2026). */
export const RESTRICTED = new Set(['US', 'UM', 'AU', 'BY', 'BE', 'BI', 'CF', 'CU', 'CD', 'ET', 'FR', 'DE', 'IR', 'IQ', 'IT', 'JP', 'LB', 'LY', 'MM', 'NL', 'NI', 'KP', 'PL', 'RU', 'SG', 'SO', 'SS', 'SD', 'SY', 'TW', 'TH', 'GB', 'VE', 'YE', 'ZW']);

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const TICKER = /^[A-Z0-9][A-Z0-9-]{2,80}$/;
const SPOT = new Set(['BTC', 'ETH', 'SOL', 'XRP']);

/** Who may trade. The country comes from the host's own header, and an unknown country is treated as blocked. */
export function access(headers) {
  const c = String((headers && (headers['x-vercel-ip-country'] || headers['cf-ipcountry'])) || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(c) || c === 'XX' || c === 'T1') return { allowed: false, country: null, reason: 'unknown' };
  return RESTRICTED.has(c) ? { allowed: false, country: c, reason: 'restricted' } : { allowed: true, country: c, reason: null };
}

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const px = (v) => { const n = num(v); return n !== null && n > 0 && n < 1 ? n : null; };

/** One market in the shape the page uses. Prices are dollars (0 to 1) to buy each side. */
/** World titles use " - " as a separator. Clue shows words or a dot instead: "BTC Up or Down - 5 Minutes" reads "BTC Up or Down in 5 Minutes". */
export function cleanTitle(t) {
  return String(t || '').replace(/\s+[-\u2013\u2014]\s+(?=\d+\s*(minute|min|hour|day|week)s?\b)/gi, ' in ').replace(/\s+[-\u2013\u2014]\s+/g, ' · ');
}

export function normalizeMarket(m, event) {
  const acct = Object.values(m.accounts || {}).find((a) => a && a.yesMint) || {};
  return {
    ticker: m.ticker, eventTicker: m.eventTicker, title: cleanTitle(m.title), eventTitle: cleanTitle(event && event.title), status: m.status,
    yes: px(m.yesAsk), no: px(m.noAsk), yesMint: acct.yesMint || null, noMint: acct.noMint || null,
    closeTime: num(m.closeTime), result: String(m.result || '').toLowerCase(), volume: num(m.volume) || 0, rules: m.rulesPrimary && m.rulesPrimary.template ? fillRules(m.rulesPrimary) : '',
  };
}
function fillRules(r) { return String(r.template).replace(/\{(\w+)\}/g, (_, k) => (r.tokens && r.tokens[k] ? String(r.tokens[k].value) : '')); }

/** One open position in the shape the page uses. World reports sizes and dollar fields in 6-decimal base units. */
export function normalizePosition(p) {
  const usd = (v) => { const n = num(v); return n === null ? null : n / 1e6; };
  return {
    ticker: p.marketTicker, eventTicker: p.eventTicker, title: p.shortTitle || p.marketTitle || '', question: p.marketTitle || '',
    side: String(p.outcome || '').toLowerCase() === 'no' ? 'no' : 'yes', mint: p.outcomeMint, shares: (usd(p.size) || 0),
    entry: num(p.avgEntryPrice), mark: num(p.markPrice), paid: usd(p.costBasisUsd), value: usd(p.marketValueUsd), pnl: usd(p.unrealizedPnlUsd), pnlPct: num(p.unrealizedPnlPercent), status: String(p.status || ''), image: p.imageUrl || null,
  };
}

/** One row of a wallet's history: a buy, a sell, a payout, or a losing position settled to zero. Amounts are in dollars. */
export function normalizeActivity(r) {
  const usd = (v) => { const n = v === null || v === undefined ? null : num(v); return n === null ? null : n / 1e6; };
  const side = String(r.side || '');
  const kind = side.startsWith('redeem') ? 'payout' : side.startsWith('burn') ? 'lost' : side.startsWith('sell') ? 'sell' : 'buy';
  return {
    kind, side: String(r.outcome || '').toLowerCase() === 'no' ? 'no' : 'yes', signature: String(r.signature || ''), at: num(r.blockTimestamp),
    ticker: r.marketTicker, title: r.shortTitle || r.marketTitle || '', question: r.marketTitle || '',
    shares: usd(r.outcomeAmount), price: r.price === null || r.price === undefined ? null : num(r.price), total: usd(r.totalUsd), pnl: usd(r.realizedPnlUsd),
  };
}

/** Best bid and ask, with sizes, for both sides of a market. */
export function normalizeBook(d) {
  const side = (q) => (q ? { bid: num(q.bid), ask: num(q.ask), bidQty: num(q.bidQty), askQty: num(q.askQty) } : null);
  return { status: String(d.status || ''), yes: side(d.yes), no: side(d.no), at: num((d.yes || d.no || {}).ts) };
}

/** A price line: one chance (0 to 1) per time step, oldest first. */
export function normalizeHistory(d) {
  const pts = (d.points || []).map((x) => ({ t: num(x.ts), p: num(x.percentage) })).filter((x) => x.t !== null && x.p !== null && x.p >= 0 && x.p <= 1);
  return pts.sort((a, b) => a.t - b.t);
}
// World allows steps of 1, 5, 15, 60, 300, 900 or 3600 seconds.
const RANGES = { '1h': [3600, 60], '1d': [86400, 300], '1w': [7 * 86400, 3600], '1m': [30 * 86400, 3600], '3m': [90 * 86400, 3600] };

export function normalizeEvent(e) {
  return { ticker: e.ticker, title: cleanTitle(e.title), subtitle: cleanTitle(e.subtitle), image: e.imageUrl || null, category: e.category || '', volume: num(e.volume) || 0, markets: (e.markets || []).map((m) => normalizeMarket(m, e)).filter((m) => m.status === 'active' && m.yes && m.no && m.yesMint) };
}

/**
 * Markets that end soon, soonest first, for the "Ends soon" screen. Takes the events World lists and flattens their markets.
 * Keeps open markets that still have both prices and close within `hours`.
 */
export function endingSoon(events, now = Date.now() / 1000, hours = 36) {
  const out = [];
  for (const e of events) for (const m of e.markets || []) {
    if (m.status !== 'active' || !(m.yes >= 0.02 && m.yes <= 0.98) || !(m.no >= 0.02 && m.no <= 0.98)) continue;
    if (!m.closeTime || m.closeTime <= now + 90 || m.closeTime > now + hours * 3600) continue;
    out.push({ ...m, eventTitle: m.eventTitle || e.title, image: e.image || null, category: e.category || '', updown: /\bup or down\b/i.test(e.title || '') });
  }
  return out.sort((a, b) => a.closeTime - b.closeTime || b.volume - a.volume);
}

/** The query string for GET /order. Only known fields pass through; the fee is added from the server's own settings. */
export function orderQuery(q, env = process.env) {
  const get = (k) => (q.get ? q.get(k) : q[k]);
  const input = get('inputMint'), output = get('outputMint'), amount = String(get('amount') || ''), user = get('userPublicKey');
  if (!MINT.test(input || '') || !MINT.test(output || '') || !MINT.test(user || '')) throw new Error('That order is not valid.');
  if (!/^[1-9]\d{0,18}$/.test(amount)) throw new Error('That amount is not valid.');
  const p = new URLSearchParams({ inputMint: input, outputMint: output, amount, userPublicKey: user, transactionVersion: 'v0', dynamicComputeUnitLimit: 'true' });
  const scale = Number(env.WORLD_FEE_SCALE), acct = env.WORLD_FEE_ACCOUNT;
  if (scale > 0 && scale <= 999 && MINT.test(acct || '')) { p.set('platformFeeScale', String(Math.round(scale))); p.set('feeAccount', acct); }
  return p;
}

const hits = new Map();
/** At most `max` trade calls per address per minute. */
export function allow(key, max = 30, now = Date.now()) {
  const h = (hits.get(key) || []).filter((t) => now - t < 60000);
  if (h.length >= max) { hits.set(key, h); return false; }
  h.push(now); hits.set(key, h);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 60000)) hits.delete(k);
  return true;
}

const cache = new Map();
async function meta(path, env, ttl = 15000) {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.t < ttl) return hit.v;
  const r = await fetch(WORLD.meta + path, { headers: { 'x-api-key': env.WORLD_API_KEY }, signal: AbortSignal.timeout(12000) });
  const v = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error('World could not load that.'); e.status = r.status === 404 ? 404 : 502; throw e; }
  cache.set(path, { t: Date.now(), v });
  return v;
}

/** One market by ticker, for take pages and the leaderboard. Cached for a minute. */
export async function marketByTicker(ticker, env = process.env, ttl = 60000) {
  if (!env.WORLD_API_KEY || !TICKER.test(String(ticker))) return null;
  return normalizeMarket(await meta(`/api/v1/market/${encodeURIComponent(ticker)}`, env, ttl), null);
}


/** Sends a signed transaction to World's lander. Returns the signature, or throws a message the person can read. */
export async function relay(transaction, env = process.env) {
  const r = await fetch(WORLD.lander, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': env.WORLD_API_KEY }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'sendTransaction', params: [transaction, { encoding: 'base64', skipPreflight: true }] }), signal: AbortSignal.timeout(15000) });
  const out = await r.json().catch(() => ({}));
  if (out.error || !out.result) throw new Error((out.error && out.error.message) || 'The network did not accept the order.');
  return out.result;
}
/** Open positions for a wallet. */
export async function positionsOf(wallet, env = process.env) {
  if (!MINT.test(String(wallet))) return [];
  const d = await meta(`/api/v1/positions?${new URLSearchParams({ wallet })}`, env, 4000);
  return (d.positions || []).map(normalizePosition);
}

/** Handles /api/world/*. Returns true when it answered. */
export async function worldRoute(req, res, url, { json, getBody }, env = process.env) {
  if (!url.pathname.startsWith('/api/world/')) return false;
  if (!env.WORLD_API_KEY) { json(res, 503, { error: 'Trading is not switched on yet.' }); return true; }
  const acc = access(req.headers);
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
  try {
    if (req.method === 'GET' && url.pathname === '/api/world/access') { json(res, 200, { allowed: acc.allowed, country: acc.country, reason: acc.reason }); return true; }
    if (req.method === 'GET' && url.pathname === '/api/world/solprice') {
      const hit = cache.get('solprice');
      if (hit && Date.now() - hit.t < 30000) { json(res, 200, { usd: hit.v }); return true; }
      const r = await fetch(`https://lite-api.jup.ag/price/v3?ids=${SOL_MINT}`, { signal: AbortSignal.timeout(8000) });
      const usd = Number(((await r.json().catch(() => ({})))[SOL_MINT] || {}).usdPrice);
      if (!(usd > 1)) { json(res, 502, { error: 'Could not read the SOL price. Pay with USDC or try again.' }); return true; }
      cache.set('solprice', { t: Date.now(), v: usd }); json(res, 200, { usd }); return true;
    }
    if (req.method === 'GET' && url.pathname === '/api/world/categories') {
      const d = await meta('/api/v1/categories?status=active', env, 300000);
      json(res, 200, { categories: Object.keys(d.categories || {}).filter((k) => /^[a-z0-9-]{1,40}$/.test(k)) }); return true;
    }
    if (req.method === 'GET' && url.pathname === '/api/world/positions') {
      const w = url.searchParams.get('wallet') || '';
      if (!MINT.test(w)) { json(res, 400, { error: 'That wallet address is not valid.' }); return true; }
      const d = await meta(`/api/v1/positions?${new URLSearchParams({ wallet: w })}`, env, 4000);
      json(res, 200, { positions: (d.positions || []).map(normalizePosition) }); return true;
    }
    if (req.method === 'GET' && url.pathname === '/api/world/activity') {
      const w = url.searchParams.get('wallet') || '';
      if (!MINT.test(w)) { json(res, 400, { error: 'That wallet address is not valid.' }); return true; }
      const d = await meta(`/api/v1/activity?${new URLSearchParams({ wallet: w, limit: '50' })}`, env, 4000);
      json(res, 200, { activity: (d.activity || []).map(normalizeActivity) }); return true;
    }
    if (req.method === 'GET' && url.pathname === '/api/world/ending') {
      // Each category separately, soonest first, so fast crypto and sports markets are not crowded out by one busy category.
      const cats = Object.keys((await meta('/api/v1/categories?status=active', env, 300000)).categories || {}).filter((c) => /^[a-z0-9-]{1,30}$/.test(c));
      const lists = await Promise.all(cats.map((c) => meta(`/api/v1/events?${new URLSearchParams({ limit: '30', withNestedMarkets: 'true', status: 'active', category: c, sortBy: 'strikeDate', sortOrder: 'asc' })}`, env, 20000).then((d) => (d.events || []).map(normalizeEvent), () => [])));
      const events = lists.flat();
      json(res, 200, { now: Math.floor(Date.now() / 1000), markets: endingSoon(events).slice(0, 40) }); return true;
    }
    if (req.method === 'GET' && url.pathname === '/api/world/stats') {
      // Counts every open event by category, a page at a time. Cached for five minutes.
      const hit = cache.get('stats');
      if (hit && Date.now() - hit.t < 300000) { json(res, 200, hit.v); return true; }
      const cats = Object.keys((await meta('/api/v1/categories?status=active', env, 300000)).categories || {}).filter((c) => /^[a-z0-9-]{1,30}$/.test(c));
      const counts = {}; let trades = 0;
      await Promise.all(cats.map(async (c) => {
        let n = 0;
        for (let cur = 0, i = 0; cur != null && i < 25; i++) {
          const d = await meta(`/api/v1/events?${new URLSearchParams({ limit: '200', status: 'active', withNestedMarkets: 'true', category: c, cursor: String(cur) })}`, env, 300000).catch(() => ({}));
          const ev = d.events || [];
          for (const e of ev) { n += (e.markets || []).filter((m) => m.status === 'active').length; trades += num(e.trades24h) || 0; }
          cur = ev.length && Number.isInteger(d.cursor) && d.cursor > cur ? d.cursor : null;
        }
        if (n) counts[c] = n;
      }));
      const v = { total: Object.values(counts).reduce((a, b) => a + b, 0), counts, trades24h: trades };
      if (v.total) cache.set('stats', { t: Date.now(), v });
      json(res, 200, v); return true;
    }
    if (req.method === 'GET' && url.pathname === '/api/world/busiest') {
      const d = await meta(`/api/v1/events?${new URLSearchParams({ limit: '12', withNestedMarkets: 'true', status: 'active', sortBy: 'volume24h', sortOrder: 'desc' })}`, env, 60000);
      json(res, 200, { events: (d.events || []).map((e) => ({ ...normalizeEvent(e), trades24h: num(e.trades24h) || 0 })).filter((e) => e.markets.length).slice(0, 6) }); return true;
    }
    if (req.method === 'GET' && url.pathname === '/api/world/events') {
      const cat = url.searchParams.get('category') || '';
      const q0 = (url.searchParams.get('q') || '').trim();
      const cur = /^\d{1,6}$/.test(url.searchParams.get('cursor') || '') ? Number(url.searchParams.get('cursor')) : null;
      let next = null;
      const fetchCat = async (c, limit, from = 0) => {
        const p = new URLSearchParams({ limit: String(limit), withNestedMarkets: 'true', status: 'active' });
        if (c) p.set('category', c);
        if (from) p.set('cursor', String(from));
        const d = await meta(`/api/v1/events?${p}`, env);
        const raw = d.events || [];
        next = raw.length && Number.isInteger(d.cursor) && d.cursor > from ? d.cursor : null;
        return raw.map(normalizeEvent).filter((e) => e.markets.length);
      };
      let events;
      if (/^[a-z-]{1,30}$/.test(cat)) events = await fetchCat(cat, 40, cur || 0);
      else if (cur != null && !q0) events = await fetchCat('', 40, cur);
      else {
        // Without a category, take a share of every category so the first page is not all one kind, and so a search reaches all of them.
        const cats = Object.keys((await meta('/api/v1/categories?status=active', env, 300000)).categories || {});
        const lists = (await Promise.all(cats.filter((c) => /^[a-z-]{1,30}$/.test(c)).map((c) => fetchCat(c, q0 ? 40 : 12).catch(() => [])))).filter((l) => l.length);
        events = [];
        for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) events.push(l[i]);
        next = q0 ? null : 0;
        if (!events.length) events = await fetchCat('', 40);
      }
      const q = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 100);
      if (q) events = events.filter((e) => `${e.title} ${e.subtitle} ${e.markets.map((m) => m.title).join(' ')}`.toLowerCase().includes(q));
      json(res, 200, { events, cursor: next }); return true;
    }
    const cm = url.pathname.match(/^\/api\/world\/market\/([A-Za-z0-9-]+)\/(chart|book)$/);
    if (req.method === 'GET' && cm) {
      const t = cm[1].toUpperCase();
      if (!TICKER.test(t)) { json(res, 400, { error: 'Unknown market.' }); return true; }
      if (cm[2] === 'book') { json(res, 200, { book: normalizeBook(await meta(`/api/v1/market/${encodeURIComponent(t)}/orderbook`, env, 4000)) }); return true; }
      const range = RANGES[url.searchParams.get('range')] ? url.searchParams.get('range') : '1w';
      const [span, step] = RANGES[range], end = Math.floor(Date.now() / 1000 / step) * step;
      const q = new URLSearchParams({ startTs: String(end - span), endTs: String(end), resolution: String(step) });
      json(res, 200, { range, points: normalizeHistory(await meta(`/api/v1/market/${encodeURIComponent(t)}/percentage-history?${q}`, env, range === '1h' ? 15000 : 60000)) }); return true;
    }
    if (req.method === 'GET' && url.pathname === '/api/world/spot') {
      const sym = String(url.searchParams.get('sym') || '').toUpperCase(), now = Math.floor(Date.now() / 1000);
      if (!SPOT.has(sym)) { json(res, 400, { error: 'Unknown coin.' }); return true; }
      const from = Math.max(now - 6 * 3600, Math.min(now - 120, Number(url.searchParams.get('from')) || now - 3600));
      const key = `spot:${sym}:${Math.floor(from / 60)}`, hit = cache.get(key);
      if (hit && Date.now() - hit.t < 10000) { json(res, 200, { sym, points: hit.v }); return true; }
      const q = new URLSearchParams({ granularity: '60', start: new Date(from * 1000).toISOString(), end: new Date(now * 1000).toISOString() });
      const r = await fetch(`https://api.exchange.coinbase.com/products/${sym}-USD/candles?${q}`, { signal: AbortSignal.timeout(8000) });
      const rows = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(rows)) { json(res, 502, { error: 'The coin price is not available right now.' }); return true; }
      const points = rows.filter((x) => Array.isArray(x) && x[4] > 0).map((x) => ({ t: Number(x[0]), p: Number(x[4]) })).sort((a, b) => a.t - b.t).slice(-400);
      cache.set(key, { t: Date.now(), v: points }); json(res, 200, { sym, points }); return true;
    }
    const m = url.pathname.match(/^\/api\/world\/market\/([A-Za-z0-9-]+)$/);
    if (req.method === 'GET' && m) {
      const t = m[1].toUpperCase();
      if (!TICKER.test(t)) { json(res, 400, { error: 'Unknown market.' }); return true; }
      const d = await meta(`/api/v1/market/${encodeURIComponent(t)}`, env, 5000);
      json(res, 200, { market: normalizeMarket(d, null) }); return true;
    }
    if (url.pathname === '/api/world/order' || url.pathname === '/api/world/send') {
      if (!acc.allowed) { json(res, 403, { error: acc.reason === 'unknown' ? 'We could not confirm your country, so trading is off for this request.' : 'Trading is not available in your country.', code: 'region' }); return true; }
      if (!allow(ip || 'x')) { json(res, 429, { error: 'Too many requests. Try again in a minute.' }); return true; }
      if (req.method === 'GET' && url.pathname === '/api/world/order') {
        const r = await fetch(`${WORLD.order}/order?${orderQuery(url.searchParams, env)}`, { headers: { 'x-api-key': env.WORLD_API_KEY }, signal: AbortSignal.timeout(15000) });
        const body = await r.json().catch(() => ({}));
        json(res, r.ok ? 200 : r.status >= 500 ? 502 : 400, r.ok ? body : { error: body.message || body.error || 'World could not build that order.' }); return true;
      }
      if (req.method === 'POST' && url.pathname === '/api/world/send') {
        const b = await getBody(req);
        if (typeof b.transaction !== 'string' || !/^[A-Za-z0-9+/=]{100,3000}$/.test(b.transaction)) { json(res, 400, { error: 'That transaction is not valid.' }); return true; }
        try { json(res, 200, { signature: await relay(b.transaction, env) }); } catch (e) { json(res, 502, { error: e.message }); }
        return true;
      }
    }
  } catch (e) { json(res, e.status || 400, { error: e.status ? e.message : e.message || 'Something went wrong.' }); return true; }
  json(res, 404, { error: 'Not found' }); return true;
}
