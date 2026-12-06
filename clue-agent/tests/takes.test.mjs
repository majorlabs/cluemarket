import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { b58decode, verifyWalletSignature, commentMessage, cleanComment, standing, rank, verifySeal, takeId } from '../takes.mjs';
import { takeRecord, sealMemo } from '../solana-take.mjs';

const ALPHA = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const b58 = (buf) => { let n = BigInt('0x' + Buffer.from(buf).toString('hex')); let s = ''; while (n > 0n) { s = ALPHA[Number(n % 58n)] + s; n /= 58n; } for (const b of buf) { if (b === 0) s = '1' + s; else break; } return s; };
const wallet = () => { const { publicKey, privateKey } = generateKeyPairSync('ed25519'); const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(12); return { owner: b58(raw), sign: (m) => b58(sign(null, Buffer.from(m), privateKey)) }; };

test('base58 round trip', () => { const x = Uint8Array.from([0, 0, 1, 2, 255, 9]); assert.deepEqual(b58decode(b58(x)), x); });
test('a wallet signature on a comment checks out, and only for that comment', () => {
  const w = wallet(), id = '0123456789abcdef', msg = commentMessage(id, 'Fair price');
  assert.equal(verifyWalletSignature(w.owner, msg, w.sign(msg)), true);
  assert.equal(verifyWalletSignature(w.owner, commentMessage(id, 'Other text'), w.sign(msg)), false);
  assert.equal(verifyWalletSignature(wallet().owner, msg, w.sign(msg)), false);
  assert.equal(verifyWalletSignature('nope', msg, 'nope'), false);
});
test('comments are trimmed and capped', () => { assert.equal(cleanComment('  a   b \n c '), 'a b c'); assert.equal(cleanComment('x'.repeat(900)).length, 400); });
test('standing and rank', () => {
  const rec = { side: 'yes', priceCents: 40, confidence: 70 };
  assert.deepEqual(standing(rec, ''), { status: 'open' });
  assert.deepEqual(standing(rec, 'yes'), { status: 'resolved', right: true, returnPct: 150, brier: 0.09 });
  assert.equal(standing(rec, 'no').returnPct, -100);
  const r = rank([{ owner: 'A', standing: standing(rec, 'yes') }, { owner: 'A', standing: { status: 'open' } }, { owner: 'B', standing: standing(rec, 'no') }, { owner: 'C', standing: { status: 'open' } }]);
  assert.deepEqual(r.map((x) => [x.owner, x.hitRate, x.takes]), [['A', 100, 2], ['B', 0, 1], ['C', null, 1]]);
});
test('the seal is read off Solana and must match the take and the signer', async () => {
  const w = wallet();
  const rec = takeRecord({ text: 'Satoshi stays quiet', confidence: 60, marketId: 'WXT-1-A', side: 'yes', priceCents: 30, owner: w.owner, createdAt: '2026-12-06T00:00:00Z' });
  const memo = await sealMemo(rec);
  const chain = (signer, text) => async () => ({ json: async () => ({ result: { blockTime: 1796540000, meta: { err: null }, transaction: { message: { accountKeys: [{ pubkey: signer, signer: true }], instructions: [{ program: 'spl-memo', parsed: text }] } } } }) });
  const sig = '5'.repeat(88);
  assert.deepEqual(await verifySeal(rec, sig, { fetchImpl: chain(w.owner, memo), tries: 1 }), { blockTime: 1796540000 });
  await assert.rejects(verifySeal(rec, sig, { fetchImpl: chain(wallet().owner, memo), tries: 1 }), /not signed by the wallet/);
  await assert.rejects(verifySeal(rec, sig, { fetchImpl: chain(w.owner, 'clue:take:1:bad'), tries: 1 }), /does not carry this take/);
  await assert.rejects(verifySeal(rec, 'x', { tries: 1 }), /not a transaction signature/);
  await assert.rejects(verifySeal(rec, sig, { fetchImpl: async () => ({ json: async () => ({}) }), tries: 1, wait: 1 }), /not shown/);
  assert.equal(takeId('abcdef0123456789ffff').length, 16);
});

test('streak: counts the unbroken run of right calls ending with the latest one', () => {
  const R = (owner, at, right) => ({ owner, at, standing: { status: 'resolved', right, brier: right ? 0.1 : 0.4 } });
  const r = rank([R('A', '2026-12-06T10:00', true), R('A', '2026-12-06T10:05', true), R('A', '2026-12-06T10:10', false), R('A', '2026-12-06T10:15', true), R('A', '2026-12-06T10:20', true),
    R('B', '2026-12-06T10:00', true), R('B', '2026-12-06T10:05', false), { owner: 'B', at: '2026-12-06T10:10', standing: { status: 'open' } }]);
  assert.equal(r.find((x) => x.owner === 'A').streak, 2);
  assert.equal(r.find((x) => x.owner === 'B').streak, 0);
});
