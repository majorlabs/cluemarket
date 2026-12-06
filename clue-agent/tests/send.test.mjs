import test from 'node:test';
import assert from 'node:assert/strict';
import { isAddress, toBaseUnits, transferCheckedData, checkSend, maxSend } from '../send.mjs';

const A = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const B = '4w3yNnqgJKNQ3oy2qAHKFPzE3Q4SuZVmz9KdPCCYqpKN';

test('addresses: real ones pass, look-alikes fail', () => {
  assert.ok(isAddress(A)); assert.ok(isAddress(B));
  for (const bad of ['', 'abc', A + 'x', A.slice(0, -4), '0x' + 'a'.repeat(40), 'O'.repeat(44), null]) assert.equal(isAddress(bad), false);
});
test('amounts convert exactly and bad ones are refused', () => {
  assert.equal(toBaseUnits('12.5', 6), 12500000n);
  assert.equal(toBaseUnits('0.000001', 6), 1n);
  assert.equal(toBaseUnits('1', 9), 1000000000n);
  for (const bad of ['', '0', '0.0', '-1', '1e3', '1.1234567', 'abc', '1,5']) assert.throws(() => toBaseUnits(bad, 6));
});
test('TransferChecked data is laid out right', () => {
  assert.deepEqual([...transferCheckedData(12500000n, 6)], [12, 0x20, 0xbc, 0xbe, 0, 0, 0, 0, 0, 6]);
});
test('checkSend refuses wrong address, own address, too much, no fee money', () => {
  assert.throws(() => checkSend({ to: 'nope', token: 'usdc', amount: '1', balance: 5 }), /not a Solana address/);
  assert.throws(() => checkSend({ to: A, token: 'usdc', amount: '1', from: A, balance: 5 }), /your own/);
  assert.throws(() => checkSend({ to: A, token: 'usdc', amount: '6', balance: 5 }), /less than this/);
  assert.throws(() => checkSend({ to: A, token: 'sol', amount: '0.999', balance: 1 }), /network fee/);
  assert.throws(() => checkSend({ to: A, token: 'doge', amount: '1', balance: 1 }), /Choose/);
  assert.equal(checkSend({ to: A, token: 'usdc', amount: '5', balance: 5 }).units, 5000000n);
});
test('CASH sends like USDC, six decimals', () => {
  assert.equal(checkSend({ to: A, token: 'cash', amount: '2.5', balance: 3 }).units, 2500000n);
  assert.throws(() => checkSend({ to: A, token: 'cash', amount: '4', balance: 3 }), /less than this/);
  assert.equal(maxSend('cash', 3.1234567), '3.123456');
});
test('maxSend leaves the fee reserve for SOL', () => {
  assert.equal(maxSend('sol', 1), '0.997');
  assert.equal(maxSend('sol', 0.001), '0');
  assert.equal(maxSend('usdc', 12.3456789), '12.345678');
});

import { normalizeActivity } from '../world.mjs';
test('history rows turn World activity into plain dollars and kinds', () => {
  const row = { side: 'redeem_yes', outcome: 'yes', signature: 'sig', blockTimestamp: 1796000000, marketTicker: 'T-1', marketTitle: 'Will it?', shortTitle: 'It', outcomeAmount: '2500000', price: '1', totalUsd: '2500000', realizedPnlUsd: '1000000' };
  const a = normalizeActivity(row);
  assert.deepEqual([a.kind, a.side, a.shares, a.total, a.pnl, a.title], ['payout', 'yes', 2.5, 2.5, 1, 'It']);
  assert.equal(normalizeActivity({ ...row, side: 'burn_no', outcome: 'no' }).kind, 'lost');
  assert.equal(normalizeActivity({ ...row, side: 'sell_yes' }).kind, 'sell');
  assert.equal(normalizeActivity({ ...row, side: 'buy_no', outcome: 'no', realizedPnlUsd: null }).pnl, null);
});
