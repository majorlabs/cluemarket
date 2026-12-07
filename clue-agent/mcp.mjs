// Clue over MCP: lets a person's AI agent search markets, run research, keep the Journal and read the Portfolio for them.
// Speaks MCP's Streamable HTTP transport (JSON-RPC over POST, plain JSON replies). Each tool is passed to one of Clue's own
// routes, as the key's owner, so the same rules and limits apply as on the site. Nothing here can trade or move money.
import { Readable } from 'node:stream';
import { store } from './auth.mjs';
import { userForToken } from './agent-keys.mjs';
import { AGENT_USER } from './agent-user.mjs';
import { cardPng, postText } from './card-server.mjs';
import { privyWalletRoute } from './privy-auth.mjs';
import { placeOrder, status as tradingStatus, config as tradingConfig, practiceOrder, practiceStatus, realTradingOn } from './agent-trade.mjs';
import { marketByTicker, positionsOf, relay } from './world.mjs';

export const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER_INFO = { name: 'clue', title: 'Clue', version: '1.0.0' };
const INSTRUCTIONS = 'Clue is a prediction market on Solana, with a research desk and forecasters you can check. Markets, prices and trades run on World; every trade is signed in the person\'s own wallet. Search markets with search_markets, read the takes (sealed forecasts) on a market with list_takes, and use prepare_back to give the person a link where they approve a buy in their wallet. Use ending_soon to show markets that end in minutes or hours, and start_duel to give the person a link to challenge a friend on one (free for the friend, no wallet needed). Where the person has turned on AI trading in Clue, buy and sell place the real order from their own wallet inside the limits they set; for everyone else they are PRACTICE trades with pretend money at real prices (check trading_status first, say clearly which one it is, and confirm the market, side and amount with the person before every order). For a real order the person approves themselves, use prepare_back for a link. Never say a real trade happened unless the tool returned a signature; a practice result has practice: true and is never real. Run sourced research on a question, save a forecast to the person\'s Journal, and read their Portfolio. Prices are shown as chances from 0 to 100. Confirm the market, side and amount with the person before preparing a buy. Research uses the person\'s free daily allowance and can take up to two minutes.';
const RESEARCH_WAIT_MS = Number(process.env.CLUE_MCP_RESEARCH_WAIT_MS || 45000);
const POLL_MS = Number(process.env.CLUE_MCP_POLL_MS || 2000);

const pct = (p) => (p === null || p === undefined || p === '' || !Number.isFinite(Number(p)) ? null : Math.round(Number(p) * 1000) / 10);

export const TOOLS = [
  { name: 'search_markets', title: 'Search markets', description: 'Find live prediction markets on World (Solana) by topic and category. Leave the query empty for what is open now. Returns events with their markets (ticker, Yes and No price in dollars, link).',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Words to search for, such as "Bitcoin" or "Ducks".' }, category: { type: 'string', enum: ['crypto', 'culture', 'economics', 'finance', 'politics', 'sports', 'weather'] } } }, annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'get_market', title: 'Get a market', description: 'Full details of one market. Pass a World ticker (uppercase, from search_markets) for the price, the rules and a link',
    inputSchema: { type: 'object', properties: { slug: { type: 'string', description: 'A World ticker such as WXBTC60M-26DEC061000-60.' } }, required: ['slug'] }, annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'research', title: 'Research a question', description: 'Search the web for the latest evidence on a question and return a short answer with the evidence for and against, what to watch, how sure it is, and source links. Uses one of the person\'s free researches for today. If it is still running after about 45 seconds, it returns a research_id: call research_status with it. Pass market_id to research a specific market.',
    inputSchema: { type: 'object', properties: { question: { type: 'string', minLength: 5, maxLength: 2000 }, market_id: { type: 'string', description: 'Market id from search_markets or get_market.' } }, required: ['question'] }, annotations: { readOnlyHint: false, openWorldHint: true } },
  { name: 'list_takes', title: 'Read takes', description: 'Takes are forecasts a person sealed on Solana before the result. Returns the newest, for one market (market = World ticker) or one forecaster (owner = wallet address). Each has the text, side, confidence, price when sealed, sources, and whether it was right once the market resolved.',
    inputSchema: { type: 'object', properties: { market: { type: 'string' }, owner: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 30 } } }, annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'get_take', title: 'Read one take', description: 'One take with its replies, the seal on Solana, the market now, and whether it was right.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }, annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'leaderboard', title: 'Forecaster leaderboard', description: 'Forecasters ranked by how often their sealed takes came true once the markets resolved.',
    inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'prepare_back', title: 'Prepare a buy for the person to approve', description: 'Returns a link that opens a World market (or a take) with the side and amount filled in. Nothing is bought: the person reviews it in Clue and approves the order in their own wallet. Pass ticker, side and amount_usd, or take_id to back (same side) or fade (opposite side) a take. Confirm the market, side and amount with the person first.',
    inputSchema: { type: 'object', properties: { ticker: { type: 'string' }, side: { type: 'string', enum: ['yes', 'no'] }, amount_usd: { type: 'number', minimum: 1, maximum: 10000 }, take_id: { type: 'string' }, fade: { type: 'boolean', description: 'With take_id: take the opposite side.' } } }, annotations: { readOnlyHint: true } },
  { name: 'draft_take', title: 'Draft a take to seal', description: 'Returns a link that opens the take composer on a World market with the person\'s words, side and confidence filled in. The person reads it, then seals it on Solana from their own wallet. Never claim a take is sealed until they confirm.',
    inputSchema: { type: 'object', properties: { ticker: { type: 'string' }, text: { type: 'string', maxLength: 280 }, side: { type: 'string', enum: ['yes', 'no'] }, confidence: { type: 'integer', minimum: 1, maximum: 99 } }, required: ['ticker', 'text', 'side'] }, annotations: { readOnlyHint: true } },
  { name: 'take_card', title: 'Make a take card', description: 'A 16:9 picture of a sealed take, with a post for X and a link to the take.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }, annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'research_allowance', title: 'Research left today', description: 'How many free researches the person has left today.',
    inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'save_forecast', title: 'Save a forecast', description: 'Save the person\'s own call to their Clue Journal: a chance from 0 to 100, why, and what would change it. Pass research_id from a research result to save that research with it, or question (and market_id) to start without research. Pass thread_id to add a new forecast to an entry already in the Journal.',
    inputSchema: { type: 'object', properties: { probability: { type: 'number', minimum: 0, maximum: 100 }, reasoning: { type: 'string', maxLength: 5000 }, change_condition: { type: 'string', maxLength: 5000, description: 'What would change this call.' }, research_id: { type: 'string' }, question: { type: 'string' }, market_id: { type: 'string' }, thread_id: { type: 'string' }, outcome_index: { type: 'integer', minimum: 0, description: 'Which outcome the chance is for. 0 is the first (usually Yes).' } }, required: ['probability', 'reasoning', 'change_condition'] }, annotations: { readOnlyHint: false } },
  { name: 'get_journal', title: 'Read the Journal', description: 'The person\'s forecasts, each next to the market price at the time and now, with how resolved calls scored.',
    inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'share_card', title: 'Make a PnL card', description: 'Make a share card for one of the person\'s positions: a 16:9 picture with the call, its profit or loss, and a code that opens the market, plus a post for X. Pass part of the market name, or nothing for the biggest position. The picture comes straight into the chat, with a post ready for X and a link to post it.',
    inputSchema: { type: 'object', properties: { position: { type: 'string', description: 'Part of the market name, or its ticker.' } } }, annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'my_record', title: 'My forecast record', description: 'How good the person\'s saved calls have been: how many resolved calls were on the right side, and how often they beat the market\'s price.',
    inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'what_changed', title: 'What changed since my calls', description: 'For each call in the Journal: the person\'s chance, the market when they called it, the market now, and how far it moved. Biggest moves first.',
    inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'get_portfolio', title: 'Read the Portfolio', description: 'The person\'s positions on World: each with its value and profit or loss, and the total.',
    inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'get_history', title: 'Read trade history', description: 'The person\'s recent buys, sells, payouts and worthless positions on World, newest first, each with the market, side, price, amount in dollars, and profit or loss where it applies. Read only.',
    inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true, openWorldHint: true } },
];

// Calls one of Clue's own routes in-process, as the key's owner.
async function call(dispatch, userId, method, path, body) {
  const raw = body === undefined ? '' : JSON.stringify(body);
  const req = Readable.from(raw ? [Buffer.from(raw)] : []);
  Object.assign(req, { method, url: path, socket: { remoteAddress: 'mcp' }, headers: { host: 'internal', 'content-type': 'application/json' } });
  req[AGENT_USER] = userId;
  return new Promise((resolve, reject) => {
    let code = 200; const chunks = [];
    const res = { headersSent: false, statusCode: 200, setHeader() {}, writeHead(c) { code = c; this.statusCode = c; this.headersSent = true; return this; },
      end(data) { if (data) chunks.push(Buffer.from(data)); let parsed = null; try { parsed = JSON.parse(Buffer.concat(chunks).toString() || 'null'); } catch { parsed = null; } resolve({ status: code, body: parsed }); } };
    Promise.resolve(dispatch(req, res)).catch(reject);
  });
}
const fail = (r) => { throw Object.assign(new Error(r.body?.error || `Clue returned ${r.status}.`), { toolError: true }); };
const ok = async (p) => { const r = await p; if (r.status >= 400) fail(r); return r.body; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const round = (n) => Math.round(n * 100) / 100;
const SITE = 'https://www.oncluemarket.xyz';
const takeOut = (t) => ({ id: t.id, by: t.record.owner, market: t.record.marketId, marketTitle: t.market ? t.market.title : null, side: t.record.side, confidencePercent: t.record.confidence, priceWhenSealedCents: t.record.priceCents, text: t.record.text, sources: t.record.sources || [], sealedAt: t.sealedAt || t.createdAt, status: t.standing ? (t.standing.status === 'resolved' ? (t.standing.right ? 'called it' : 'missed') : 'open') : 'open', seal: t.signature ? `https://solscan.io/tx/${t.signature}` : null, url: `${SITE}/#/t/${t.id}` });
const worldMarketOut = (m, full = false) => ({ ticker: m.ticker, title: m.title, event: m.eventTitle || undefined, yesPrice: m.yes, noPrice: m.no, yesChancePercent: m.yes ? Math.round(m.yes * 100) : null, closes: m.closeTime ? new Date(m.closeTime * 1000).toISOString() : null, result: m.result || null, ...(full ? { rules: m.rules || null } : {}), url: `${SITE}/#/m/${encodeURIComponent(m.ticker)}` });
const run = {
  async list_takes(a, d, u) {
    const q = new URLSearchParams(); if (a.market) q.set('market', String(a.market)); if (a.owner) q.set('owner', String(a.owner));
    const b = await ok(call(d, u, 'GET', '/api/takes?' + q));
    return { takes: (b.takes || []).slice(0, Math.min(30, Number(a.limit) || 10)).map(takeOut) };
  },
  async get_take(a, d, u) { const b = await ok(call(d, u, 'GET', '/api/takes/' + encodeURIComponent(String(a.id || '')))); return { ...takeOut({ ...b.take, standing: b.standing, market: b.market }), replies: (b.comments || []).map((c) => ({ by: c.owner, text: c.text, at: c.createdAt })), url: `${SITE}/#/t/${b.take.id}` }; },
  async leaderboard(a, d, u) { const b = await ok(call(d, u, 'GET', '/api/leaderboard')); return { leaders: (b.leaders || []).slice(0, 20).map((l) => ({ wallet: l.owner, takes: l.takes, resolved: l.resolved, right: l.right, hitRatePercent: l.hitRate, page: `${SITE}/#/f/${l.owner}` })) }; },
  async prepare_back(a, d, u) {
    let ticker = String(a.ticker || ''), side = a.side === 'no' ? 'no' : 'yes';
    if (a.take_id) {
      const b = await ok(call(d, u, 'GET', '/api/takes/' + encodeURIComponent(String(a.take_id))));
      ticker = b.take.record.marketId; side = b.take.record.side === 'yes' ? (a.fade ? 'no' : 'yes') : (a.fade ? 'yes' : 'no');
    }
    if (!/^[A-Z0-9][A-Z0-9-]{2,80}$/.test(ticker)) throw Object.assign(new Error('Give a World market ticker from search_markets, or a take_id.'), { toolError: true });
    const usd = Math.min(10000, Math.max(1, Number(a.amount_usd) || 10));
    return { approveHere: `${SITE}/#/m/${encodeURIComponent(ticker)}?side=${side}&usd=${usd}`, ticker, side, amount_usd: usd,
      note: 'Nothing has been bought. Give the person this link. They review the order and approve it in their own wallet. Trading is not available in every country.' };
  },
  async draft_take(a) {
    const ticker = String(a.ticker || '');
    if (!/^[A-Z0-9][A-Z0-9-]{2,80}$/.test(ticker)) throw Object.assign(new Error('Give a World market ticker from search_markets.'), { toolError: true });
    const p = new URLSearchParams({ m: ticker, t: String(a.text || '').slice(0, 280), side: a.side === 'no' ? 'no' : 'yes' }); if (a.confidence) p.set('conf', String(Math.round(Number(a.confidence))));
    return { composeHere: `${SITE}/#/take?${p}`, note: 'Nothing is sealed yet. The person reads the take, then seals it on Solana from their own wallet.' };
  },
  async take_card(a, d, u) {
    const b = await ok(call(d, u, 'GET', '/api/takes/' + encodeURIComponent(String(a.id || ''))));
    const r = b.take.record, s = b.standing || {};
    const card = { kind: 'take', question: b.market ? (b.market.eventTitle && b.market.eventTitle !== b.market.title ? `${b.market.eventTitle}: ${b.market.title}` : b.market.title) : r.marketId, side: r.side === 'yes' ? 'Yes' : 'No', entry: r.priceCents / 100, confidence: r.confidence, when: new Date(b.take.sealedAt || b.take.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), status: s.status === 'resolved' ? (s.right ? 'Called it' : 'Missed') : 'Open' };
    const url = `${SITE}/#/t/${b.take.id}`;
    const png = await cardPng({ ...card, url });
    const post = postText(card, url).full;
    return { image: png.toString('base64'), post, postOnX: 'https://x.com/intent/tweet?text=' + encodeURIComponent(post), take: url, note: 'Show the card picture and the post. postOnX opens X with the post filled in.' };
  },
  async search_markets(a, d, u) {
    const q = new URLSearchParams(); if (a.query) q.set('q', String(a.query)); if (a.category) q.set('category', String(a.category));
    const b = await ok(call(d, u, 'GET', '/api/world/events?' + q));
    return { venue: 'world', events: (b.events || []).slice(0, 12).map((e) => ({ title: e.title, subtitle: e.subtitle, category: e.category, markets: e.markets.slice(0, 8).map(worldMarketOut) })) };
  },
  async get_market(a, d, u) {
    if (!/^[A-Z0-9][A-Z0-9-]{2,80}$/.test(String(a.slug || ''))) throw Object.assign(new Error('Give a World market ticker from search_markets.'), { toolError: true });
    return worldMarketOut((await ok(call(d, u, 'GET', '/api/world/market/' + encodeURIComponent(String(a.slug))))).market, true);
  },
  async research_allowance(a, d, u) { return ok(call(d, u, 'GET', '/api/research/allowance')); },
  async research(a, d, u) {
    const body = { question: String(a.question || '') }; if (a.market_id) body.market = { id: String(a.market_id) };
    const { researchId } = await ok(call(d, u, 'POST', '/api/research', body));
    const until = Date.now() + RESEARCH_WAIT_MS;
    while (Date.now() < until) {
      await sleep(POLL_MS);
      const r = await ok(call(d, u, 'GET', '/api/research/' + researchId));
      if (r.status === 'failed') throw Object.assign(new Error(r.error || 'Research failed. Please try again.'), { toolError: true });
      if (r.status === 'done') return { research_id: researchId, answer: r.content, sources: r.sources, retrievedAt: r.retrievedAt, allowance: r.allowance };
    }
    return { research_id: researchId, status: 'running', note: 'Still working. Call research_status with this research_id in a minute.' };
  },
  async research_status(a, d, u) {
    const id = encodeURIComponent(String(a.research_id || '')); const until = Date.now() + RESEARCH_WAIT_MS;
    for (;;) {
      const r = await ok(call(d, u, 'GET', '/api/research/' + id));
      if (r.status === 'done') return { research_id: a.research_id, answer: r.content, sources: r.sources, retrievedAt: r.retrievedAt };
      if (r.status === 'failed') throw Object.assign(new Error(r.error || 'Research failed. Please try again.'), { toolError: true });
      if (Date.now() + POLL_MS > until) return { research_id: a.research_id, status: 'running', note: 'Still working. Call research_status again.' };
      await sleep(POLL_MS);
    }
  },
  async save_forecast(a, d, u) {
    let threadId = a.thread_id ? String(a.thread_id) : null;
    if (!threadId) {
      const body = a.research_id ? { researchId: String(a.research_id) } : { question: String(a.question || ''), content: 'Started from a forecast. No research has been run yet.', sources: [], model: 'none', ...(a.market_id ? { market: { id: String(a.market_id) } } : {}) };
      threadId = (await ok(call(d, u, 'POST', '/api/threads', body))).id;
    }
    const f = { probability: Number(a.probability), reasoning: String(a.reasoning || ''), changeCondition: String(a.change_condition || ''), ...(Number.isInteger(a.outcome_index) ? { outcomeIndex: a.outcome_index } : {}) };
    const r = await ok(call(d, u, 'POST', `/api/threads/${encodeURIComponent(threadId)}/forecasts`, f));
    return { saved: true, thread_id: threadId, createdAt: r.createdAt, journal: 'https://www.oncluemarket.xyz/#/saved' };
  },
  async get_journal(a, d, u) { return ok(call(d, u, 'GET', '/api/journal')); },
  async get_portfolio(a, d, u) {
    const sol = (await privyWalletRoute(u).catch(() => null))?.solana;
    if (!sol) return { account: null, note: 'No wallet yet. Open Clue and sign in with email, Google, Phantom or Solflare.' };
    const ps = (await ok(call(d, u, 'GET', '/api/world/positions?wallet=' + encodeURIComponent(sol.address)))).positions || [];
    return { wallet: sol.address, positions: ps.map((p) => ({ market: p.title || p.question, ticker: p.ticker, side: p.side, shares: p.shares, boughtAt: p.entry, now: p.mark, worth: p.value, profitOrLoss: p.pnl })), positionsValue: round(ps.reduce((n, p) => n + (p.value || 0), 0)), profitOrLoss: round(ps.reduce((n, p) => n + (p.pnl || 0), 0)), open: `${SITE}/#/portfolio` };
  },
  async get_history(a, d, u) {
    const sol = (await privyWalletRoute(u).catch(() => null))?.solana;
    if (!sol) return { account: null, note: 'No wallet yet. Open Clue and sign in with email, Google, Phantom or Solflare.' };
    const rows = (await ok(call(d, u, 'GET', '/api/world/activity?wallet=' + encodeURIComponent(sol.address)))).activity || [];
    const word = { buy: 'bought', sell: 'sold', payout: 'paid out', lost: 'ended worthless' };
    return { wallet: sol.address, history: rows.map((r) => ({ what: word[r.kind] || r.kind, side: r.side, market: r.title || r.question, ticker: r.ticker, when: r.at ? new Date(r.at * 1000).toISOString() : null, dollars: r.total, price: r.price, profitOrLoss: r.kind === 'buy' ? null : r.pnl, transaction: r.signature ? 'https://solscan.io/tx/' + r.signature : null })) };
  },
  async share_card(a, d, u) {
    const sol = (await privyWalletRoute(u).catch(() => null))?.solana;
    if (!sol) throw Object.assign(new Error('No wallet yet, so there is nothing to put on a card.'), { toolError: true });
    const list = (await ok(call(d, u, 'GET', '/api/world/positions?wallet=' + encodeURIComponent(sol.address)))).positions || [];
    const q = String(a.position || '').toLowerCase().trim();
    const p = list.find((x) => q && (String(x.ticker || '').toLowerCase() === q || String(x.title || x.question || '').toLowerCase().includes(q))) || (!q && list[0]);
    if (!p) throw Object.assign(new Error(q ? `No position matching "${a.position}". Call get_portfolio to see the names.` : 'There are no positions to put on a card.'), { toolError: true });
    const kind = p.mark >= 0.99 ? 'won' : p.mark <= 0.01 ? 'lost' : 'open';
    const card = { kind, question: p.title || p.question, side: p.side === 'no' ? 'No' : 'Yes', entry: p.entry, shares: p.shares, paid: p.cost, now: p.mark, payout: kind === 'won' ? p.shares : undefined };
    const url = `${SITE}/#/m/${encodeURIComponent(p.ticker)}`;
    const png = await cardPng({ ...card, url });
    const post = postText(card, url).full;
    return { image: png.toString('base64'), post, postOnX: 'https://x.com/intent/tweet?text=' + encodeURIComponent(post), market: url,
      note: 'Show the card picture and the post. postOnX opens X with the post filled in.' };
  },
  async my_record(a, d, u) {
    const j = await ok(call(d, u, 'GET', '/api/journal'));
    const s = j.summary || {};
    const line = s.resolved ? `${s.rightSide} of ${s.resolved} resolved calls were on the right side.${s.comparedWithMarket ? ` You beat the market's price on ${s.beatMarket} of ${s.comparedWithMarket}.` : ''}` : 'No calls have resolved yet.';
    return { summary: line, resolved: s.resolved || 0, open: s.open || 0, rightSide: s.rightSide || 0, beatMarket: s.beatMarket || 0, comparedWithMarket: s.comparedWithMarket || 0, yourScore: s.brier ?? null, marketScore: s.marketBrier ?? null, scoreNote: 'Scores are Brier scores: lower is better, and always saying 50% scores 0.25.', verdict: s.verdict || 'none' };
  },
  async what_changed(a, d, u) {
    const j = await ok(call(d, u, 'GET', '/api/journal'));
    const rows = (j.entries || []).filter((e) => e.watch && e.watch.state && e.watch.state !== 'unknown').map((e) => ({
      question: e.thread.question, yourCall: e.forecast.probability, calledAt: e.forecast.created_at, whatWouldChangeIt: e.forecast.change_condition,
      marketWhenYouCalled: pct(e.watch.marketAtForecast), marketNow: pct(e.watch.marketNow), moveSinceCall: e.watch.movePoints ?? null, gapToYou: e.watch.gapPoints ?? null,
      state: e.watch.state, happened: e.watch.happened ?? null, flags: e.watch.flags || [] }));
    rows.sort((x, y) => Math.abs(y.moveSinceCall || 0) - Math.abs(x.moveSinceCall || 0));
    return { calls: rows.slice(0, 20), note: 'Biggest moves first. Run research on any that moved a lot, and compare with what would change your call.' };
  },

  async ending_soon(a, d, u) {
    const b = await ok(call(d, u, 'GET', '/api/world/ending'));
    const now = Number(b.now) || Math.floor(Date.now() / 1000), kind = String(a.kind || '').toLowerCase();
    let rows = (b.markets || []);
    if (kind === 'crypto') rows = rows.filter((m) => /^(BTC|ETH|SOL|HYPE|XRP|DOGE)/i.test(m.ticker || m.title || ''));
    return { markets: rows.slice(0, Math.min(20, Number(a.limit) || 8)).map((m) => ({ ticker: m.ticker, title: m.title, event: m.eventTitle, upChancePercent: m.yes ? Math.round(m.yes * 100) : null, downChancePercent: m.no ? Math.round(m.no * 100) : null, minutesLeft: Math.max(0, Math.round((m.closeTime - now) / 60)), page: `${SITE}/#/m/${encodeURIComponent(m.ticker)}` })),
      note: 'These end soon. The person makes the call on the page, or you can offer start_duel to play it with a friend.' };
  },
  async start_duel(a) {
    const ticker = String(a.ticker || '');
    if (!/^[A-Z0-9][A-Z0-9-]{2,80}$/.test(ticker)) throw Object.assign(new Error('Give a market ticker from ending_soon or search_markets.'), { toolError: true });
    return { duelHere: `${SITE}/#/duel/${encodeURIComponent(ticker)}?side=${a.side === 'no' ? 'no' : 'yes'}`, note: 'Nothing is created yet. The person opens the link, types a name and gets a link to send to a friend. Their friend joins with just a name, no wallet, from any country.' };
  },
  async trading_status(a, d, u, ctx) {
    const st = await tradingStatus(store, u), on = tradingConfig().ready;
    if (!(await realTradingOn(store, u))) return { mode: 'practice', practiceAccount: await practiceStatus(store, u, { market: practiceMarket }), aiTradingConfigured: on,
      note: 'The person has not turned on real AI trading, so buy and sell work in PRACTICE: pretend money (they start with $1,000) at real World prices. Nothing real is bought or sold. Always say it is practice. For a real order use prepare_back for a link they approve, or ask them to turn on AI trading in Clue, under Agents (not available in every country).' };
    return { mode: 'real', aiTradingConfigured: on, ...st, thisAppMayTrade: Boolean(ctx?.canTrade),
      note: !on ? 'AI trading is not switched on for Clue yet. Use prepare_back.' : !st.enabled ? 'The person has not turned on AI trading. They can in Clue, under Agents. Use prepare_back for links they approve.' : !ctx?.canTrade ? 'AI trading is on, but this app was not allowed to trade. The person can reconnect it and choose to let it trade.' : 'You can trade within these limits. Confirm each order with the person first.' };
  },
  async buy(a, d, u, ctx) { return trade({ userId: u, keyId: ctx?.keyId, canTrade: ctx?.canTrade, kind: 'buy', ticker: String(a.ticker || ''), side: a.side === 'no' ? 'no' : 'yes', usd: a.amount_usd }); },
  async sell(a, d, u, ctx) { return trade({ userId: u, keyId: ctx?.keyId, canTrade: ctx?.canTrade, kind: 'sell', ticker: String(a.ticker || ''), side: a.side === 'no' ? 'no' : 'yes', shares: a.shares }); },
};
const practiceMarket = (t) => marketByTicker(t, process.env, 5000);
// Real orders when the person turned AI trading on; otherwise the practice account (pretend money, never anything real).
const trade = async (args) => (await realTradingOn(store, args.userId))
  ? tradeOut(await placeOrder(args, tradeDeps()))
  : practiceOut(await practiceOrder(args, { store, market: practiceMarket }));
const practiceOut = (r) => ({ ...r, note: 'PRACTICE ONLY. This used pretend money at the current World price. Nothing was bought or sold for real and no wallet was touched. Tell the person it was practice, and what it was: the side, amount, shares and price here. For a real order use prepare_back.' });
const tradeDeps = () => ({ store, wallet: async (id) => (await privyWalletRoute(id).catch(() => null))?.solana || null, market: (t) => marketByTicker(t, process.env, 5000), positions: positionsOf, sendTx: (tx) => relay(tx) });
const tradeOut = (r) => ({ ...r, solscan: `https://solscan.io/tx/${r.signature}`, note: 'The order was sent. It can take a few seconds to settle. Tell the person what was ordered and give them the link. Do not claim a price: the shares and money are what the order returned.' });
TOOLS.push({ name: 'trading_status', title: 'AI trading limits', description: 'Whether buy and sell are REAL (the person turned on AI trading: their limits, what was used today, whether this app may trade) or PRACTICE (pretend money at real prices: the practice account, its cash and holdings). Call it before buy or sell.',
  inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
{ name: 'buy', title: 'Buy from the person\'s wallet', description: 'Buys Yes or No on a World market. If the person turned on AI trading it is a REAL buy with USDC from their own Clue wallet, inside the limits they set, and the transaction signature is the only proof it happened. Otherwise it is a PRACTICE buy with pretend money (the result says practice: true): say so, never call it a real trade. Confirm the market, side and amount with the person first. For a real order they approve, use prepare_back.',
  inputSchema: { type: 'object', properties: { ticker: { type: 'string' }, side: { type: 'string', enum: ['yes', 'no'] }, amount_usd: { type: 'number', minimum: 1, maximum: 500 } }, required: ['ticker', 'side', 'amount_usd'] }, annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true } },
{ name: 'sell', title: 'Sell from the person\'s wallet', description: 'Sells shares the person holds. REAL (back to USDC in their own wallet) if they turned on AI trading, otherwise PRACTICE (pretend money, result says practice: true). Pass shares, or leave it out to sell all of that side. Confirm with the person first.',
  inputSchema: { type: 'object', properties: { ticker: { type: 'string' }, side: { type: 'string', enum: ['yes', 'no'] }, shares: { type: 'number', minimum: 0.000001 } }, required: ['ticker', 'side'] }, annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true } },
{ name: 'ending_soon', title: 'Markets ending soon', description: 'Markets that end in the next few minutes or hours, such as 5, 15 and 60 minute crypto, today\'s weather and sports, with the chance of each side and the time left. Use this when the person wants something to call right now.',
  inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['all', 'crypto'] }, limit: { type: 'integer', minimum: 1, maximum: 20 } } }, annotations: { readOnlyHint: true } },
{ name: 'start_duel', title: 'Challenge a friend', description: 'Returns a link that opens a duel on one market: the person picks a side, gets a link to send, and their friend joins with just a name. Free calls, no wallet needed. Nothing is created until the person opens the link.',
  inputSchema: { type: 'object', properties: { ticker: { type: 'string' }, side: { type: 'string', enum: ['yes', 'no'] } }, required: ['ticker'] }, annotations: { readOnlyHint: true } });
TOOLS.splice(4, 0, { name: 'research_status', title: 'Check on research', description: 'The result of a research that was still running when research returned.', inputSchema: { type: 'object', properties: { research_id: { type: 'string' } }, required: ['research_id'] }, annotations: { readOnlyHint: true } });

const send = (res, code, body, extra = {}) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra }); res.end(body === null ? '' : JSON.stringify(body)); };
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

async function readBody(req) { let v = ''; for await (const c of req) { v += c; if (v.length > 262144) throw Object.assign(new Error('Request too large.'), { status: 413 }); } return v; }

async function handle(msg, ctx) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return rpcError(msg?.id, -32600, 'Invalid request.');
  const isNote = msg.id === undefined || msg.id === null;
  if (isNote) return null;
  const { id, method, params = {} } = msg;
  if (method === 'initialize') {
    const v = PROTOCOL_VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOL_VERSIONS[0];
    return { jsonrpc: '2.0', id, result: { protocolVersion: v, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS } };
  }
  if (method === 'ping') return { jsonrpc: '2.0', id, result: {} };
  if (method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  if (method === 'tools/call') {
    const name = params.name; const fn = Object.hasOwn(run, name) ? run[name] : null;
    if (!fn) return rpcError(id, -32602, `Unknown tool: ${name}`);
    try {
      const out = await fn(params.arguments || {}, ctx.dispatch, ctx.userId, ctx);
      if (out && out.image) {                       // a picture goes into the chat as a picture, with its words next to it
        const { image, ...rest } = out;
        return { jsonrpc: '2.0', id, result: { content: [{ type: 'image', data: image, mimeType: 'image/png' }, { type: 'text', text: JSON.stringify(rest, null, 1) }], structuredContent: rest, isError: false } };
      }
      return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(out, null, 1) }], structuredContent: out, isError: false } };
    } catch (e) {
      if (!e.toolError) console.error('mcp tool failed', name, e);
      return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: e.toolError ? e.message : 'Something went wrong. Please try again.' }], isError: true } };
    }
  }
  return rpcError(id, -32601, `Method not found: ${method}`);
}

export async function mcpRoute(req, res, { dispatch, resourceMetadataUrl, base = 'https://www.oncluemarket.xyz' }) {
  if (req.method === 'GET' || req.method === 'DELETE') return send(res, 405, { error: 'Use POST.' }, { Allow: 'POST' });
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST.' }, { Allow: 'POST' });
  const auth = String(req.headers.authorization || '');
  const who = auth.startsWith('Bearer ') ? await userForToken(store, auth.slice(7).trim()) : null;
  if (!who) return send(res, 401, rpcError(null, -32001, 'Add your Clue agent key: open Clue, then Agents, and make a key.'), { 'WWW-Authenticate': `Bearer realm="clue"${resourceMetadataUrl ? `, resource_metadata="${resourceMetadataUrl}"` : ''}` });
  let parsed;
  try { parsed = JSON.parse(await readBody(req)); } catch (e) { return send(res, e.status || 400, rpcError(null, -32700, e.status ? e.message : 'Parse error.')); }
  const ctx = { dispatch, userId: who.userId, keyId: who.keyId, canTrade: who.canTrade, base };
  if (Array.isArray(parsed)) {
    const out = (await Promise.all(parsed.map((m) => handle(m, ctx)))).filter(Boolean);
    return out.length ? send(res, 200, out) : send(res, 202, null);
  }
  const out = await handle(parsed, ctx);
  return out ? send(res, 200, out) : send(res, 202, null);
}
