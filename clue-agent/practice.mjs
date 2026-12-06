// Practice mode: pretend money, real prices. Lets anyone try Clue from any country with no wallet and no sign-in.
// Nothing here touches Solana or World. The state lives in the person's own browser. Pure functions, so they are easy to test.

export const START_CASH = 1000;
export const key = (ticker, side) => `${ticker}:${side}`;
const r2 = (n) => Math.round(n * 100) / 100;
const r6 = (n) => Math.round(n * 1e6) / 1e6;

export function newState() { return { v: 1, cash: START_CASH, positions: {}, history: [] }; }

/** Reads whatever was saved and returns a usable state. Anything odd falls back to a fresh one. */
export function sanitize(raw) {
  try {
    const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!s || s.v !== 1 || !Number.isFinite(s.cash) || s.cash < 0 || typeof s.positions !== 'object' || !Array.isArray(s.history)) return newState();
    return { v: 1, cash: s.cash, positions: s.positions || {}, history: s.history.slice(0, 200) };
  } catch { return newState(); }
}

const validPrice = (p) => Number.isFinite(p) && p >= 0.01 && p <= 0.99;
const log = (s, row) => { s.history.unshift(row); if (s.history.length > 200) s.history.length = 200; };

/** Buys `usd` of one side at the market's current price. Returns a new state. */
export function buy(state, { ticker, title, side, price, usd, now = Date.now() }) {
  if (side !== 'yes' && side !== 'no') throw new Error('Choose Yes or No.');
  if (!validPrice(price)) throw new Error('This market has no price right now, so it cannot be bought.');
  if (!Number.isFinite(usd) || usd < 1) throw new Error('Enter at least $1.');
  if (usd > state.cash + 1e-9) throw new Error(`You have $${r2(state.cash).toFixed(2)} of practice money left.`);
  const s = structuredClone(state), k = key(ticker, side), shares = r6(usd / price);
  const p = s.positions[k] || { ticker, side, title: title || ticker, shares: 0, cost: 0 };
  p.shares = r6(p.shares + shares); p.cost = r2(p.cost + usd); s.positions[k] = p; s.cash = r2(s.cash - usd);
  log(s, { kind: 'buy', ticker, title: p.title, side, usd: r2(usd), price, shares, at: now });
  return s;
}

/** Sells the whole position (or `shares` of it) at the current price. */
export function sell(state, { ticker, side, price, shares, now = Date.now() }) {
  const k = key(ticker, side), p = state.positions[k];
  if (!p) throw new Error('You do not hold that.');
  if (!validPrice(price)) throw new Error('This market has no price right now, so it cannot be sold.');
  const n = shares === undefined ? p.shares : Math.min(p.shares, Number(shares));
  if (!(n > 0)) throw new Error('Enter how many shares to sell.');
  const s = structuredClone(state), q = s.positions[k], part = n / p.shares, proceeds = r2(n * price), costOut = r2(p.cost * part);
  q.shares = r6(q.shares - n); q.cost = r2(q.cost - costOut);
  if (q.shares <= 1e-6) delete s.positions[k];
  s.cash = r2(s.cash + proceeds);
  log(s, { kind: 'sell', ticker, title: p.title, side, usd: proceeds, price, shares: n, pnl: r2(proceeds - costOut), at: now });
  return s;
}

/** When a market has ended: winning shares pay $1 each, losing shares pay nothing. */
export function settle(state, { ticker, result, now = Date.now() }) {
  if (result !== 'yes' && result !== 'no') return state;
  let s = state;
  for (const side of ['yes', 'no']) {
    const k = key(ticker, side), p = s.positions[k];
    if (!p) continue;
    if (s === state) s = structuredClone(state);
    const win = side === result, pay = win ? r2(p.shares) : 0;
    s.cash = r2(s.cash + pay);
    log(s, { kind: win ? 'payout' : 'lost', ticker, title: p.title, side, usd: pay, price: win ? 1 : 0, shares: p.shares, pnl: r2(pay - p.cost), at: now });
    delete s.positions[k];
  }
  return s;
}

/** Totals. `marks` maps ticker to { yes, no } current prices; a position with no price is valued at what was paid. */
export function summary(state, marks = {}) {
  let value = 0, paid = 0;
  const rows = Object.values(state.positions).map((p) => {
    const px = marks[p.ticker] && Number.isFinite(marks[p.ticker][p.side]) ? marks[p.ticker][p.side] : (p.shares ? p.cost / p.shares : 0);
    const worth = r2(p.shares * px); value += worth; paid += p.cost;
    return { ...p, mark: px, worth, pnl: r2(worth - p.cost) };
  });
  return { cash: state.cash, positionsValue: r2(value), paid: r2(paid), pnl: r2(value - paid), total: r2(state.cash + value), profit: r2(state.cash + value - START_CASH), rows };
}
