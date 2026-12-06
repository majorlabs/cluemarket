import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, sanitize, buy, sell, settle, summary, START_CASH } from '../practice.mjs';

const T = { ticker: 'M-1', title: 'Will it?', side: 'yes', price: 0.4 };
test('a new account starts with $1,000', () => assert.equal(newState().cash, START_CASH));
test('buying spends cash and gives shares at the price', () => {
  const s = buy(newState(), { ...T, usd: 100 });
  assert.equal(s.cash, 900); assert.equal(s.positions['M-1:yes'].shares, 250); assert.equal(s.history[0].kind, 'buy');
});
test('cannot overspend, buy under $1, or buy with no price', () => {
  assert.throws(() => buy(newState(), { ...T, usd: 1001 }), /practice money left/);
  assert.throws(() => buy(newState(), { ...T, usd: 0.5 }), /at least \$1/);
  assert.throws(() => buy(newState(), { ...T, usd: 10, price: 0 }), /no price/);
  assert.throws(() => buy(newState(), { ...T, usd: 10, price: NaN }), /no price/);
  assert.throws(() => buy(newState(), { ...T, usd: 10, side: 'maybe' }), /Yes or No/);
});
test('buying leaves the old state untouched', () => { const a = newState(); buy(a, { ...T, usd: 100 }); assert.equal(a.cash, 1000); });
test('selling at a higher price makes a profit and clears the position', () => {
  const s = sell(buy(newState(), { ...T, usd: 100 }), { ticker: 'M-1', side: 'yes', price: 0.5 });
  assert.equal(s.cash, 1025); assert.equal(Object.keys(s.positions).length, 0); assert.equal(s.history[0].pnl, 25);
});
test('a part sale keeps the rest', () => {
  const s = sell(buy(newState(), { ...T, usd: 100 }), { ticker: 'M-1', side: 'yes', price: 0.4, shares: 100 });
  assert.equal(s.positions['M-1:yes'].shares, 150); assert.equal(s.positions['M-1:yes'].cost, 60); assert.equal(s.cash, 940);
  assert.throws(() => sell(newState(), { ticker: 'X', side: 'yes', price: 0.5 }), /do not hold/);
});
test('a winning market pays $1 a share, a losing one pays nothing', () => {
  const held = buy(buy(newState(), { ...T, usd: 100 }), { ...T, side: 'no', price: 0.6, usd: 60 });
  const won = settle(held, { ticker: 'M-1', result: 'yes' });
  assert.equal(won.cash, 840 + 250); assert.equal(Object.keys(won.positions).length, 0);
  assert.deepEqual(won.history.slice(0, 2).map((h) => h.kind).sort(), ['lost', 'payout']);
  assert.equal(settle(held, { ticker: 'M-1', result: '' }), held);
});
test('summary values positions at current prices', () => {
  const s = summary(buy(newState(), { ...T, usd: 100 }), { 'M-1': { yes: 0.6, no: 0.4 } });
  assert.equal(s.positionsValue, 150); assert.equal(s.pnl, 50); assert.equal(s.total, 1050); assert.equal(s.profit, 50);
  assert.equal(summary(buy(newState(), { ...T, usd: 100 })).positionsValue, 100);
});
test('damaged saved data gives a fresh account', () => {
  for (const bad of ['', '{', 'null', '{"v":2}', '{"v":1,"cash":-5,"positions":{},"history":[]}', '{"v":1,"cash":"x","positions":{},"history":[]}']) assert.equal(sanitize(bad).cash, 1000);
  assert.equal(sanitize(JSON.stringify(buy(newState(), { ...T, usd: 50 }))).cash, 950);
});
