import test from 'node:test';
import assert from 'node:assert/strict';
import { jupiterMarketId, marketPrices, edge, payoutIfRight, buyOrderBody, takeRecord, takeHash, sealMemo, matchesSeal, outcome, MINTS, MIN_ORDER_USD } from '../solana-take.mjs';

const OWNER = '9RXfFVjd55PZnm4SEeNbswk7fmswEN39AuX634oYAVMx';
// a real market as Jupiter returns it, trimmed
const FED = { marketId: 'POLY-3215008', status: 'open', pricing: { buyYesPriceUsd: 966000, sellYesPriceUsd: 965000, sellNoPriceUsd: 34000, buyNoPriceUsd: 35000, volume: 22590849 } };
const take = (over = {}) => ({ text: 'Liverpool beat United at Anfield', confidence: 70, marketId: '6891508', side: 'yes', priceCents: 57, owner: OWNER, sources: ['https://www.premierleague.com/news/1'], createdAt: '2026-11-22T10:00:00Z', ...over });

test('Clue market ids map to Jupiter ids', () => {
  assert.equal(jupiterMarketId('3215008'), 'POLY-3215008');
  assert.equal(jupiterMarketId('POLY-3215008'), 'POLY-3215008');
  assert.equal(jupiterMarketId('abc'), null);
  assert.equal(jupiterMarketId(''), null);
});

test('prices read in dollars from micro-dollars', () => {
  assert.deepEqual(marketPrices(FED), { yes: 0.966, no: 0.035, volumeUsd: 22.590849 * 1000000 / 1e6 * 1 });
  assert.equal(marketPrices({ pricing: {} }), null);
  assert.equal(marketPrices(null), null);
});

test('edge is confidence minus what the market charges', () => {
  assert.equal(edge(70, 0.57), 13);
  assert.equal(edge(40, 0.57), -17);
});

test('payout maths: $5 at 57 cents', () => {
  assert.deepEqual(payoutIfRight(5, 0.57), { shares: 8.77, payout: 8.77, profit: 3.77, returnPct: 75 });
  assert.equal(payoutIfRight(0, 0.5), null);
  assert.equal(payoutIfRight(5, 1), null);
});

test('buy orders carry the owner, side and exact deposit, and refuse small or odd ones', () => {
  const b = buyOrderBody({ owner: OWNER, marketId: '3215008', isYes: false, usd: 5 });
  assert.deepEqual(b, { ownerPubkey: OWNER, marketId: 'POLY-3215008', isYes: false, isBuy: true, depositAmount: '5000000', depositMint: MINTS.usdc });
  assert.throws(() => buyOrderBody({ owner: OWNER, marketId: '3215008', isYes: true, usd: MIN_ORDER_USD - 1 }), /smallest order is \$5/);
  assert.throws(() => buyOrderBody({ owner: 'nope', marketId: '3215008', isYes: true, usd: 5 }), /wallet/);
  assert.throws(() => buyOrderBody({ owner: OWNER, marketId: 'x', isYes: true, usd: 5 }), /not available on Solana/);
  assert.throws(() => buyOrderBody({ owner: OWNER, marketId: '3215008', isYes: true, usd: 5, mint: 'So11111111111111111111111111111111111111112' }), /USDC or JupUSD/);
});

test('a take is validated and put in a fixed shape', () => {
  const r = takeRecord(take({ text: '  Liverpool   beat United \n at Anfield ' }));
  assert.equal(r.text, 'Liverpool beat United at Anfield');
  assert.equal(r.marketId, 'POLY-6891508');
  assert.equal(r.createdAt, '2026-11-22T10:00:00.000Z');
  assert.throws(() => takeRecord(take({ text: 'hi' })), /sentence/);
  assert.throws(() => takeRecord(take({ confidence: 100 })), /1 and 99/);
  assert.throws(() => takeRecord(take({ side: 'maybe' })), /Yes or No/);
  assert.throws(() => takeRecord(take({ owner: 'x' })), /wallet/);
  assert.throws(() => takeRecord(take({ priceCents: 0 })), /price/);
  assert.deepEqual(takeRecord(take({ sources: ['http://bad', 'https://a.com', 'https://a.com'] })).sources, ['https://a.com']);
});

test('the seal is stable, changes with any edit, and checks out', async () => {
  const a = takeRecord(take()), b = takeRecord(take());
  assert.equal(await takeHash(a), await takeHash(b));
  assert.match(await takeHash(a), /^[0-9a-f]{64}$/);
  const memo = await sealMemo(a);
  assert.match(memo, /^clue:take:1:[0-9a-f]{64}$/);
  assert.ok(Buffer.byteLength(memo) < 566, 'fits in a Solana memo');
  assert.equal(await matchesSeal(a, memo), true);
  assert.equal(await matchesSeal(takeRecord(take({ confidence: 71 })), memo), false);
  assert.equal(await matchesSeal(takeRecord(take({ side: 'no' })), memo), false);
  // key order in the input does not change the hash
  const shuffled = Object.fromEntries(Object.entries(a).reverse());
  assert.equal(await takeHash(shuffled), await takeHash(a));
});

test('outcome: called it or not, with the return at the sealed price', () => {
  const r = takeRecord(take());
  assert.deepEqual(outcome(r, 'yes'), { right: true, calledIt: true, returnPct: 75, stake: 100 });
  assert.equal(outcome(r, 'no').returnPct, -100);
  assert.equal(outcome(r, 'draw'), null);
});

test('an order reply is read, and an error reply says why', async () => {
  const { orderFromResponse } = await import('../solana-take.mjs');
  const o = orderFromResponse({ transaction: 'AQAB', txMeta: { blockhash: 'h', lastValidBlockHeight: 9 }, order: { orderPubkey: 'o', positionPubkey: 'p', requiredSigners: [OWNER] } });
  assert.deepEqual(o, { transaction: 'AQAB', orderPubkey: 'o', positionPubkey: 'p', signers: [OWNER], blockhash: 'h', lastValidBlockHeight: 9 });
  assert.throws(() => orderFromResponse({ message: 'Market is closed' }), /Market is closed/);
  assert.throws(() => orderFromResponse(null), /did not return/);
});
