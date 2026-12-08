import test from 'node:test';
import assert from 'node:assert/strict';
import { access, RESTRICTED, orderQuery, normalizeMarket, normalizeEvent, allow, CASH_MINT } from '../world.mjs';

const W = '9RXfFVjd55PZnm4SEeNbswk7fmswEN39AuX634oYAVMx';

test('every restricted country on World\'s page is blocked', () => {
  for (const c of ['US', 'GB', 'FR', 'DE', 'JP', 'SG', 'RU', 'KP', 'AU', 'NL', 'IT', 'PL', 'TH', 'TW', 'UM']) assert.equal(access({ 'x-vercel-ip-country': c }).allowed, false, c);
  assert.equal(RESTRICTED.size, 35);
});
test('other countries are allowed, an unknown country is not', () => {
  for (const c of ['NG', 'GH', 'KE', 'IN', 'BR', 'CA', 'MX', 'ae']) assert.equal(access({ 'x-vercel-ip-country': c }).allowed, true, c);
  assert.equal(access({}).allowed, false);
  assert.equal(access({ 'x-vercel-ip-country': 'XX' }).allowed, false);
  assert.equal(access({ 'x-vercel-ip-country': 'T1' }).allowed, false);
});
test('order query keeps only known fields and always asks for v0', () => {
  const q = orderQuery({ inputMint: 'So11111111111111111111111111111111111111112', outputMint: CASH_MINT, amount: '1000000', userPublicKey: W, evil: 'x', transactionVersion: 'v1' }, {});
  assert.equal(q.get('transactionVersion'), 'v0');
  assert.equal(q.get('evil'), null);
  assert.equal(q.get('platformFeeScale'), null);
});
test('the builder fee is added only from the server settings', () => {
  const env = { WORLD_FEE_SCALE: '50', WORLD_FEE_ACCOUNT: W };
  const q = orderQuery({ inputMint: CASH_MINT, outputMint: CASH_MINT, amount: '5', userPublicKey: W, platformFeeScale: '0' }, env);
  assert.equal(q.get('platformFeeScale'), '50');
  assert.equal(q.get('feeAccount'), W);
});
test('bad orders are refused', () => {
  assert.throws(() => orderQuery({ inputMint: 'x', outputMint: CASH_MINT, amount: '5', userPublicKey: W }, {}));
  assert.throws(() => orderQuery({ inputMint: CASH_MINT, outputMint: CASH_MINT, amount: '-5', userPublicKey: W }, {}));
  assert.throws(() => orderQuery({ inputMint: CASH_MINT, outputMint: CASH_MINT, amount: '0', userPublicKey: W }, {}));
});
test('markets read World prices and mints', () => {
  const m = normalizeMarket({ ticker: 'WXT-1-A', eventTicker: 'WXT-1', title: 'Ducks', status: 'active', yesAsk: '0.0227', noAsk: '0.9925', closeTime: 5, accounts: { [CASH_MINT]: { yesMint: 'Y', noMint: 'N' } }, rulesPrimary: { template: 'Resolves Yes if {c} wins.', tokens: { c: { value: 'ANA' } } } }, { title: 'NHL' });
  assert.deepEqual([m.yes, m.no, m.yesMint, m.noMint, m.rules], [0.0227, 0.9925, 'Y', 'N', 'Resolves Yes if ANA wins.']);
  assert.equal(normalizeEvent({ ticker: 'E', title: 'T', markets: [{ status: 'closed', yesAsk: '0.5', noAsk: '0.5', accounts: { a: { yesMint: 'Y' } } }] }).markets.length, 0);
});
test('rate limit', () => {
  for (let i = 0; i < 3; i++) assert.equal(allow('k', 3, 1000), true);
  assert.equal(allow('k', 3, 1001), false);
  assert.equal(allow('k', 3, 62000), true);
});

test('a World position is read in dollars and shares, not base units', async () => {
  const { normalizePosition } = await import('../world.mjs');
  const p = normalizePosition({ marketTicker: 'WXBTC60M-26DEC061000-60', eventTicker: 'WXBTC60M-26DEC061000', marketTitle: 'BTC price up in next 60 mins?', shortTitle: 'BTC up', outcome: 'YES', outcomeMint: 'M'.repeat(44), size: '12500000', avgEntryPrice: '0.40', markPrice: '0.55', costBasisUsd: '5000000', marketValueUsd: '6875000', unrealizedPnlUsd: '1875000', unrealizedPnlPercent: '37.5', status: 'active' });
  assert.equal(p.shares, 12.5); assert.equal(p.paid, 5); assert.equal(p.value, 6.875); assert.equal(p.pnl, 1.875); assert.equal(p.side, 'yes'); assert.equal(p.entry, 0.4);
  const q = normalizePosition({ marketTicker: 'X', outcome: 'no', size: '1000000', avgEntryPrice: '0.2' });
  assert.equal(q.side, 'no'); assert.equal(q.value, null); assert.equal(q.pnl, null);
});

test('normalizeBook keeps best bid and ask with sizes for both sides', async () => {
  const { normalizeBook } = await import('../world.mjs');
  const b = normalizeBook({ status: 'active', yes: { ts: 5, bid: 0.01, ask: 0.03, bidQty: 10, askQty: 20 }, no: null });
  assert.deepEqual(b.yes, { bid: 0.01, ask: 0.03, bidQty: 10, askQty: 20 });
  assert.equal(b.no, null);
  assert.equal(b.status, 'active');
});

test('normalizeHistory sorts points, drops bad ones', async () => {
  const { normalizeHistory } = await import('../world.mjs');
  const h = normalizeHistory({ points: [{ ts: 20, percentage: 0.5 }, { ts: 10, percentage: 0.4 }, { ts: 30, percentage: 7 }, { ts: 'x', percentage: 0.1 }] });
  assert.deepEqual(h, [{ t: 10, p: 0.4 }, { t: 20, p: 0.5 }]);
});

import { endingSoon } from '../world.mjs';
test('ends soon: only open, priced markets closing within the window, soonest first', () => {
  const now = 1000000, mk = (o) => ({ ticker: 'T', status: 'active', yes: 0.5, no: 0.5, closeTime: now + 600, volume: 1, ...o });
  const rows = endingSoon([{ title: 'BTC Up or Down - 60 Minutes', category: 'crypto', markets: [
    mk({ ticker: 'late', closeTime: now + 7200 }), mk({ ticker: 'soon', closeTime: now + 600 }), mk({ ticker: 'past', closeTime: now - 5 }),
    mk({ ticker: 'far', closeTime: now + 99 * 3600 }), mk({ ticker: 'nopx', yes: 0 }), mk({ ticker: 'closed', status: 'closed' }), mk({ ticker: 'noclose', closeTime: null })] }], now);
  assert.deepEqual(rows.map((r) => r.ticker), ['soon', 'late']);
  assert.equal(rows[0].updown, true); assert.equal(rows[0].category, 'crypto');
});
