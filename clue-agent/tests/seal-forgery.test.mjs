// Attempts to forge a seal or replay a transaction. Each one must be refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { verifySeal, checkFresh, verifyWalletSignature, commentMessage } from '../takes.mjs';
import { takeRecord, sealMemo } from '../solana-take.mjs';

const ALPHA = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const b58 = (buf) => { let n = BigInt('0x' + Buffer.from(buf).toString('hex')); let s = ''; while (n > 0n) { s = ALPHA[Number(n % 58n)] + s; n /= 58n; } for (const b of buf) { if (b === 0) s = '1' + s; else break; } return s; };
const wallet = () => { const { publicKey, privateKey } = generateKeyPairSync('ed25519'); const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(12); return { owner: b58(raw), sign: (m) => b58(sign(null, Buffer.from(m), privateKey)) }; };

const NOW = 1796540000;
const take = (w, over = {}) => takeRecord({ text: 'The Ducks are priced too low', confidence: 60, marketId: 'WXT-1-A', side: 'yes', priceCents: 30, owner: w.owner, createdAt: new Date(NOW * 1000).toISOString(), ...over });
const SIG = '5'.repeat(88);
// A stand-in for Solana's answer for one transaction.
const chain = ({ signers = [], program = 'spl-memo', memo, err = null, blockTime = NOW, extra = [] }) => async () => ({
  json: async () => ({ result: { blockTime, meta: { err }, transaction: { message: { accountKeys: signers.map((pubkey) => ({ pubkey, signer: true })), instructions: [...extra, { program, parsed: memo }] } } } }),
});
const refuses = (rec, answer, why) => assert.rejects(verifySeal(rec, SIG, { fetchImpl: answer, tries: 1, wait: 1 }), why);

test('a genuine seal is accepted', async () => {
  const w = wallet(), rec = take(w);
  assert.deepEqual(await verifySeal(rec, SIG, { fetchImpl: chain({ signers: [w.owner], memo: await sealMemo(rec) }), tries: 1 }), { blockTime: NOW });
});

test('forged: the text of the take was changed after it was sealed', async () => {
  const w = wallet(), real = take(w), edited = take(w, { text: 'The Ducks are a sure thing now' });
  await refuses(edited, chain({ signers: [w.owner], memo: await sealMemo(real) }), /does not carry this take/);
});

test('forged: the price, side, confidence, market or date was changed', async () => {
  const w = wallet(), real = take(w), memo = await sealMemo(real);
  for (const over of [{ priceCents: 3 }, { side: 'no' }, { confidence: 99 }, { marketId: 'WXT-2-B' }, { createdAt: '2026-01-01T00:00:00Z' }]) {
    await refuses(take(w, over), chain({ signers: [w.owner], memo }), /does not carry this take/);
  }
});

test('forged: someone else claims a take that another wallet sealed', async () => {
  const author = wallet(), thief = wallet(), real = take(author);
  const stolen = take(thief, { text: real.text, createdAt: real.createdAt });
  await refuses(stolen, chain({ signers: [author.owner], memo: await sealMemo(real) }), /not signed by the wallet|does not carry this take/);
});

test('forged: the transaction is real but signed by a different wallet than the take names', async () => {
  const w = wallet(), other = wallet(), rec = take(w);
  await refuses(rec, chain({ signers: [other.owner], memo: await sealMemo(rec) }), /not signed by the wallet/);
});

test('forged: the memo text is right but it came from a program that is not the memo program', async () => {
  const w = wallet(), rec = take(w);
  await refuses(rec, chain({ signers: [w.owner], program: 'system', memo: await sealMemo(rec) }), /does not carry this take/);
});

test('forged: a transaction that failed on Solana is refused', async () => {
  const w = wallet(), rec = take(w);
  await refuses(rec, chain({ signers: [w.owner], memo: await sealMemo(rec), err: { InstructionError: [0, 'Custom'] } }), /failed on Solana/);
});

test('forged: no transaction at that signature', async () => {
  const w = wallet();
  await refuses(take(w), async () => ({ json: async () => ({ result: null }) }), /not shown/);
});

test('forged: signatures that are not signatures', async () => {
  const w = wallet(), rec = take(w);
  for (const bad of ['', 'x', 'a'.repeat(200), '0'.repeat(88), '../../etc/passwd', null, undefined, { a: 1 }]) {
    await assert.rejects(verifySeal(rec, bad, { fetchImpl: chain({ signers: [w.owner], memo: await sealMemo(rec) }), tries: 1 }), /not a transaction signature/);
  }
});

test('replay: one seal transaction cannot vouch for a different take by the same wallet', async () => {
  const w = wallet(), first = take(w), second = take(w, { text: 'A second take, written later' });
  const answer = chain({ signers: [w.owner], memo: await sealMemo(first) });
  await verifySeal(first, SIG, { fetchImpl: answer, tries: 1 });
  await refuses(second, answer, /does not carry this take/);
});

test('replay: a seal cannot be reused by another wallet for the same words', async () => {
  const a = wallet(), b = wallet(), real = take(a), copy = take(b, { text: real.text, createdAt: real.createdAt });
  assert.notEqual(await sealMemo(real), await sealMemo(copy));
  await refuses(copy, chain({ signers: [a.owner], memo: await sealMemo(real) }), /not signed by the wallet|does not carry this take/);
});

test('replay: a comment signature works for that comment on that take only', () => {
  const w = wallet(), msg = commentMessage('0123456789abcdef', 'Fair price'), sig = w.sign(msg);
  assert.equal(verifyWalletSignature(w.owner, msg, sig), true);
  assert.equal(verifyWalletSignature(w.owner, commentMessage('fedcba9876543210', 'Fair price'), sig), false);   // another take
  assert.equal(verifyWalletSignature(w.owner, commentMessage('0123456789abcdef', 'Fair price!'), sig), false);  // other words
  assert.equal(verifyWalletSignature(wallet().owner, msg, sig), false);                                          // another wallet
  const flipped = Buffer.from(sig.split('').reverse().join('')); assert.equal(verifyWalletSignature(w.owner, msg, flipped.toString()), false);
});

const open = { status: 'active', result: '', closeTime: NOW + 86400, yes: 0.31, no: 0.7 };
test('after the result: a take sealed once the market is decided is refused', () => {
  const w = wallet(), rec = take(w);
  assert.doesNotThrow(() => checkFresh(rec, NOW, open));
  assert.throws(() => checkFresh(rec, NOW, { ...open, result: 'yes' }), /no longer open/);
  assert.throws(() => checkFresh(rec, NOW, { ...open, status: 'settled' }), /no longer open/);
  assert.throws(() => checkFresh(rec, NOW, { ...open, closeTime: NOW - 10 }), /has closed/);
});

test('backdating: the date on a take must be the day it was sealed', () => {
  const w = wallet();
  assert.throws(() => checkFresh(take(w, { createdAt: new Date((NOW - 86400) * 1000).toISOString() }), NOW, open), /does not match when it was sealed/);
  assert.throws(() => checkFresh(take(w, { createdAt: new Date((NOW + 86400) * 1000).toISOString() }), NOW, open), /does not match when it was sealed/);
  assert.throws(() => checkFresh(take(w), null, open), /time for that seal/);
});

test('inflated returns: the price on a take must be the market price', () => {
  const w = wallet();
  assert.throws(() => checkFresh(take(w, { priceCents: 2 }), NOW, open), /not the market price/);
  assert.throws(() => checkFresh(take(w, { side: 'no', priceCents: 5 }), NOW, open), /not the market price/);
  assert.doesNotThrow(() => checkFresh(take(w, { side: 'no', priceCents: 68 }), NOW, open));
});

test('when the market cannot be checked the take is not saved', () => {
  assert.throws(() => checkFresh(take(wallet()), NOW, null), (e) => e.status === 503);
});
