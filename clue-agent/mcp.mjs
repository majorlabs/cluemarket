// Clue over MCP: lets a person's AI agent search markets, run research, keep the Journal and read the Portfolio for them.
// Speaks MCP's Streamable HTTP transport (JSON-RPC over POST, plain JSON replies). Each tool is passed to one of Clue's own
// routes, as the key's owner, so the same rules and limits apply as on the site. Nothing here can trade or move money.
import { Readable } from 'node:stream';
import { store } from './auth.mjs';
import { userForToken } from './agent-keys.mjs';
import { AGENT_USER } from './agent-user.mjs';
import { cardPng, postText } from './card-server.mjs';
import { propose, getTrade } from './agent-trades.mjs';
import { getBudget, setBudget, pause as pauseBudget } from './agent-budget.mjs';
import { privyWalletRoute } from './privy-auth.mjs';

export const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER_INFO = { name: 'clue', title: 'Clue', version: '1.0.0' };
const INSTRUCTIONS = 'Clue is a prediction market on Solana, with a research desk and forecasters you can check. Markets, prices and trades run on World; every trade is signed in the person\'s own wallet. Search markets with search_markets, read the takes (sealed forecasts) on a market with list_takes, and use prepare_back to give the person a link where they approve a buy in their wallet. Never say a trade happened unless the person confirms it. The older Polymarket tools stay for people who already use them. Search live markets, run sourced research on a question, save a forecast to the person\'s Journal, and read their Portfolio. Prices are shown as chances from 0 to 100. To trade, use propose_trade: the person approves it in Clue on their own phone or computer, and the order goes from there; confirm the market, outcome and amount with them first. Research uses the person\'s free daily allowance and can take up to two minutes.';
const RESEARCH_WAIT_MS = Number(process.env.CLUE_MCP_RESEARCH_WAIT_MS || 45000);
const POLL_MS = Number(process.env.CLUE_MCP_POLL_MS || 2000);

const pct = (p) => (p === null || p === undefined || p === '' || !Number.isFinite(Number(p)) ? null : Math.round(Number(p) * 1000) / 10);
const market = (m) => ({ id: String(m.id), question: m.question, outcomes: (m.outcomes || []).map((o, i) => ({ outcome: o, chance: pct(m.outcomePrices?.[i]), token_id: m.tokenIds?.[i] || null })), endDate: m.endDate || null, volume: m.volume ?? null, slug: m.marketSlug || null });
const eventSummary = (e) => ({ slug: e.slug, title: e.title, url: `https://www.oncluemarket.xyz/#/event/${e.slug}`, markets: (e.markets || []).map(market) });

export const TOOLS = [
  { name: 'search_markets', title: 'Search markets', description: 'Find live prediction markets on World (Solana) by topic and category. Leave the query empty for what is open now. Returns events with their markets (ticker, Yes and No price in dollars, link). Pass venue "polymarket" for the older Polymarket markets.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Words to search for, such as "Bitcoin" or "Ducks".' }, category: { type: 'string', enum: ['crypto', 'culture', 'economics', 'finance', 'politics', 'sports', 'weather'] }, venue: { type: 'string', enum: ['world', 'polymarket'] }, sort: { type: 'string', enum: ['trending', 'volume', 'new', 'ending'], description: 'Polymarket only.' } } }, annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'get_market', title: 'Get a market', description: 'Full details of one market. Pass a World ticker (uppercase, from search_markets) for the price, the rules and a link, or a Polymarket event slug (lowercase) for the older path.',
    inputSchema: { type: 'object', properties: { slug: { type: 'string', description: 'A World ticker such as WXBTC60M-26DEC061000-60, or a Polymarket slug.' } }, required: ['slug'] }, annotations: { readOnlyHint: true, openWorldHint: true } },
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
    inputSchema: { type: 'object', properties: { position: { type: 'string', description: 'Part of the market name, the event slug, or the token id.' } } }, annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'my_record', title: 'My forecast record', description: 'How good the person\'s saved calls have been: how many resolved calls were on the right side, and how often they beat the market\'s price.',
    inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'what_changed', title: 'What changed since my calls', description: 'For each call in the Journal: the person\'s chance, the market when they called it, the market now, and how far it moved. Biggest moves first.',
    inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true, openWorldHint: true } },
  { name: 'propose_trade', title: 'Prepare a trade to approve', description: 'Prepare a buy for the person to approve in Clue. Nothing is bought until they tap Approve in Clue; the order then goes from their own device with their own trading account. Get token_id from get_market. max_price is the most to pay per share (0 to 1), usually a little above the current chance. Always confirm the market, outcome and amount with the person first. Needs a connection with trading allowed.',
    inputSchema: { type: 'object', properties: { token_id: { type: 'string' }, amount_usd: { type: 'number', minimum: 1, maximum: 10000 }, max_price: { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 1 } }, required: ['token_id', 'amount_usd', 'max_price'] }, annotations: { readOnlyHint: false, openWorldHint: true } },
  { name: 'set_budget', title: 'Set a trading budget', description: 'Turn what the person said about their budget into numbers: most per trade and most per day in dollars, and an optional note such as "sports only". Raising or creating a budget needs the person to tap Confirm in Clue (a link is returned); lowering it applies at once. With a confirmed budget, trades inside it go without an Approve while Clue is open on their device. Only call this when the person asks for a budget.',
    inputSchema: { type: 'object', properties: { per_trade: { type: 'number', minimum: 1 }, per_day: { type: 'number', minimum: 1 }, note: { type: 'string', maxLength: 200 } }, required: ['per_trade', 'per_day'] }, annotations: { readOnlyHint: false } },
  { name: 'get_budget', title: 'Show the trading budget', description: 'The person\'s trading budget: most per trade, most per day, used today, and any change waiting for their confirmation.',
    inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'pause_trading', title: 'Pause trading', description: 'Pause the budget, so every trade needs an Approve again. Use when the person asks to stop or pause.',
    inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: false } },
  { name: 'trade_status', title: 'Check a trade', description: 'Whether a prepared trade is waiting, approved and filled, declined or expired, with what was bought.',
    inputSchema: { type: 'object', properties: { trade_id: { type: 'string' } }, required: ['trade_id'] }, annotations: { readOnlyHint: true } },
  { name: 'get_portfolio', title: 'Read the Portfolio', description: 'The person\'s trading account: cash, each position with its value and profit or loss, the total, and winnings ready to claim.',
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

// Polymarket's data service, version 2 (version 1 was retired).
async function positions(wallet) {
  const u = new URL('https://data-api.polymarket.com/v2/positions'); u.searchParams.set('user', wallet); u.searchParams.set('limit', '100');
  const r = await fetch(u, { signal: AbortSignal.timeout(12000), headers: { accept: 'application/json' } });
  if (!r.ok) throw Object.assign(new Error('Polymarket\'s position data did not answer. Try again in a minute.'), { toolError: true });
  const j = await r.json();
  return (Array.isArray(j.data) ? j.data : []).filter((p) => Number(p.current_size) > 0.01 && !p.archived).map((p) => ({ market: p.title, outcome: p.outcome, shares: p.current_size, avgPrice: p.avg_price, currentPrice: p.current_price, cost: p.total_cost_usdc, value: p.current_value, pnl: p.total_pnl, pnlPercent: p.percent_pnl, redeemable: Boolean(p.redeemable), slug: p.event_slug || p.slug || null, tokenId: p.token_id || null }));
}
// pUSD, Polymarket's dollar, held by the trading account. Read straight from the chain.
const PUSD = '0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB';
const RPCS = ['https://polygon-bor-rpc.publicnode.com', 'https://polygon.drpc.org'];
async function cashOf(wallet) {
  const data = '0x70a08231' + wallet.slice(2).toLowerCase().padStart(64, '0');
  for (const rpc of RPCS) {
    try {
      const r = await fetch(rpc, { method: 'POST', signal: AbortSignal.timeout(8000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: PUSD, data }, 'latest'] }) });
      const j = await r.json();
      if (/^0x[0-9a-f]+$/i.test(j.result || '')) return Number(BigInt(j.result)) / 1e6;
    } catch { /* try the next server */ }
  }
  return null;
}
const round = (n) => Math.round(n * 100) / 100;
export async function portfolioOf(wallet) {
  const [cash, list] = await Promise.all([cashOf(wallet), positions(wallet)]);
  const p = list || [];
  const value = round(p.reduce((n, x) => n + (Number(x.value) || 0), 0)), cost = round(p.reduce((n, x) => n + (Number(x.cost) || 0), 0));
  const toClaim = round(p.filter((x) => x.redeemable).reduce((n, x) => n + (Number(x.value) || 0), 0));
  return { cash: cash === null ? null : round(cash), positionsValue: value, total: cash === null ? null : round(cash + value), profitOrLoss: round(value - cost), winningsToClaim: toClaim, positions: list };
}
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
  async draft_take(a, d, u) {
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
    if (a.venue !== 'polymarket') {
      const q = new URLSearchParams(); if (a.query) q.set('q', String(a.query)); if (a.category) q.set('category', String(a.category));
      const b = await ok(call(d, u, 'GET', '/api/world/events?' + q));
      return { venue: 'world', events: (b.events || []).slice(0, 12).map((e) => ({ title: e.title, subtitle: e.subtitle, category: e.category, markets: e.markets.slice(0, 8).map(worldMarketOut) })) };
    }
    const q = new URLSearchParams(); if (a.query) q.set('q', String(a.query)); if (a.sort) q.set('sort', String(a.sort)); const b = await ok(call(d, u, 'GET', '/api/events?' + q)); return { events: b.events.slice(0, 12).map(eventSummary), retrievedAt: b.retrievedAt }; },
  async get_market(a, d, u) {
    if (/^[A-Z0-9][A-Z0-9-]{2,80}$/.test(String(a.slug || ''))) return worldMarketOut((await ok(call(d, u, 'GET', '/api/world/market/' + encodeURIComponent(String(a.slug))))).market, true);
    const b = await ok(call(d, u, 'GET', '/api/events/' + encodeURIComponent(String(a.slug || '')))); const e = b.event || b; return { ...eventSummary(e), description: e.description || null, markets: (e.markets || []).map((m) => ({ ...market(m), rules: m.rules || null })) }; },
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
  async propose_trade(a, d, u, ctx) {
    if (!ctx.canTrade) throw Object.assign(new Error('This connection can only read. To trade, disconnect Clue in this app and connect again with "Also let it trade" ticked.'), { toolError: true });
    const { id, market, auto, budgetReason } = await propose(store, u, ctx.keyId, a);
    const link = `${ctx.base}/#/approve/${id}`;
    if (auto) return { trade_id: id, status: 'queued within your budget', buy: `${market.outcome} on "${market.question}"`, amount: Number(a.amount_usd), worstPrice: Number(a.max_price), marketNow: market.price,
      note: 'This fits the budget the person confirmed, so it goes from their own device as soon as Clue is open there (a tab on their computer or phone), with no tap. If Clue is not open, ask them to open oncluemarket.xyz. Call trade_status to see how it went. It expires in 15 minutes.', open: `${ctx.base}/#/agents` };
    return { trade_id: id, status: 'waiting for approval', approve: link, buy: `${market.outcome} on "${market.question}"`, amount: Number(a.amount_usd), worstPrice: Number(a.max_price), marketNow: market.price,
      budget: budgetReason && budgetReason !== 'no-budget' ? `Outside the budget (${budgetReason}), so it needs an Approve.` : undefined,
      note: `Nothing is bought yet. Ask the person to open the approve link on their phone or computer and tap Approve; the order goes from their own device. It expires in 15 minutes. Call trade_status with trade_id to see how it went.` };
  },
  async get_budget(a, d, u) {
    const { budget, usedToday } = await getBudget(store, u);
    if (!budget || (!budget.active && !budget.paused)) return { budget: null, pending: budget?.pending || null, note: 'No budget yet. Every trade needs an Approve in Clue. The person can set one by telling you, for example "$20 a day, at most $5 a trade".' };
    return { ...budget, usedToday, leftToday: Math.max(0, Math.round((budget.perDay - usedToday) * 100) / 100) };
  },
  async set_budget(a, d, u, ctx) {
    if (!ctx.canTrade) throw Object.assign(new Error('This connection can only read. Reconnect Clue with "Also let it trade" ticked to use a budget.'), { toolError: true });
    const r = await setBudget(store, u, a);
    if (r.applied) return { status: 'lowered', note: 'The budget is lower than before, so it applies straight away.' };
    return { status: 'waiting for the person to confirm', confirm: `${ctx.base}/#/budget/${r.confirmId}`, perTrade: Number(a.per_trade), perDay: Number(a.per_day),
      note: 'Only the person can set or raise a budget. Ask them to open the confirm link and tap Confirm. Until then, every trade needs an Approve.' };
  },
  async pause_trading(a, d, u) { await pauseBudget(store, u); return { paused: true, note: 'Your AI can no longer trade without an Approve. Resume in Clue, on the Agents page.' }; },
  async trade_status(a, d, u) {
    const t = await getTrade(store, u, a.trade_id);
    const words = { pending: 'Waiting for the person to approve it in Clue.', auto: 'Inside the budget: it goes as soon as Clue is open on the person\'s device.', sending: 'Approved; their device is sending the order now.', filled: 'Filled.', unfilled: 'Approved, but it did not fill at that price, so nothing was bought.', failed: 'Approved, but the order did not go through. Nothing was bought.', declined: 'The person declined it.', expired: 'Nobody approved it within 15 minutes, so it expired.', checked: 'Checked in Clue, but real orders are not switched on for this account, so nothing was sent.' };
    return { ...t, meaning: words[t.status] || t.status };
  },
  async get_journal(a, d, u) { return ok(call(d, u, 'GET', '/api/journal')); },
  async get_portfolio(a, d, u) {
    const sol = (await privyWalletRoute(u).catch(() => null))?.solana;
    let solana = null;
    if (sol) {
      const ps = (await ok(call(d, u, 'GET', '/api/world/positions?wallet=' + encodeURIComponent(sol.address)))).positions;
      solana = { wallet: sol.address, positions: ps.map((p) => ({ market: p.title || p.question, ticker: p.ticker, side: p.side, shares: p.shares, boughtAt: p.entry, now: p.mark, worth: p.value, profitOrLoss: p.pnl })), positionsValue: round(ps.reduce((n, p) => n + (p.value || 0), 0)), profitOrLoss: round(ps.reduce((n, p) => n + (p.pnl || 0), 0)) };
    }
    const { account } = await ok(call(d, u, 'GET', '/api/trading/account'));
    if (!account?.wallet) return solana ? { solana, open: `${SITE}/#/portfolio` } : { account: null, note: 'No wallet yet. Open Clue and sign in with email, Google, Phantom or Solflare.' };
    return { solana, wallet: account.wallet, ...(await portfolioOf(account.wallet)), open: 'https://www.oncluemarket.xyz/#/portfolio' };
  },
  async share_card(a, d, u) {
    const { account } = await ok(call(d, u, 'GET', '/api/trading/account'));
    if (!account?.wallet) throw Object.assign(new Error('No trading account yet, so there is nothing to put on a card.'), { toolError: true });
    const list = (await positions(account.wallet)) || [];
    const q = String(a.position || '').toLowerCase().trim();
    const p = list.find((x) => q && (String(x.slug || '').toLowerCase() === q || String(x.market || '').toLowerCase().includes(q) || String(x.tokenId || '') === q)) || (!q && list[0]);
    if (!p) throw Object.assign(new Error(q ? `No position matching "${a.position}". Call get_portfolio to see the names.` : 'There are no positions to put on a card.'), { toolError: true });
    const kind = p.redeemable ? (p.currentPrice >= 0.5 ? 'won' : 'lost') : 'open';
    const card = { kind, question: p.market, side: p.outcome, entry: p.avgPrice, shares: p.shares, paid: p.cost, now: p.currentPrice, payout: kind === 'won' ? p.shares : undefined, eventSlug: p.slug };
    const url = 'https://www.oncluemarket.xyz/#/card/' + Buffer.from(JSON.stringify(card)).toString('base64url');
    const marketUrl = p.slug ? `https://www.oncluemarket.xyz/#/event/${encodeURIComponent(p.slug)}` : 'https://www.oncluemarket.xyz';
    const png = await cardPng({ ...card, url: marketUrl });
    const post = postText(card, marketUrl).full;
    const xLink = 'https://x.com/intent/tweet?text=' + encodeURIComponent(post);
    return { image: png.toString('base64'), post, postOnX: xLink, card: url, position: p,
      note: 'Show the card picture and the post. postOnX opens X with the post filled in; the card link opens the card on Clue to save or share it.' };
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

};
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
