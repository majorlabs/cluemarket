// Clue Takes, the plain parts. A take is a short opinion with a confidence, tied to one market and one side.
// Its hash is sealed on Solana before the event (a memo signed by the person's own wallet).
// Nothing here touches the network or a wallet, so it is easy to test.

export const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
export const MIN_ORDER_USD = 5;
const WORLD_TICKER = /^[A-Z0-9][A-Z0-9-]{2,80}$/;
const PUBKEY = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** Points of edge: how far your confidence sits above what the market charges for your side. Negative means it is dear. */
export function edge(confidence, price) {
  return Math.round((Number(confidence) - Number(price) * 100) * 10) / 10;
}

/** What a stake pays if the side wins: shares bought at the price, each worth $1. */
export function payoutIfRight(usd, price) {
  const stake = Number(usd), px = Number(price);
  if (!(stake > 0) || !(px > 0 && px < 1)) return null;
  const shares = stake / px;
  return { shares: Math.round(shares * 100) / 100, payout: Math.round(shares * 100) / 100, profit: Math.round((shares - stake) * 100) / 100, returnPct: Math.round((shares / stake - 1) * 100) };
}

const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** A take in its fixed shape. Throws a plain message for anything that is not a real take. */
export function takeRecord(t) {
  const text = clean(t.text, 280);
  if (text.length < 8) throw new Error('Write your take in a sentence.');
  const confidence = Math.round(Number(t.confidence));
  if (!(confidence >= 1 && confidence <= 99)) throw new Error('Pick a confidence between 1 and 99.');
  const marketId = WORLD_TICKER.test(String(t.marketId || '')) ? String(t.marketId) : null;
  if (!marketId) throw new Error('Pick the market this take is about.');
  const side = t.side === 'no' ? 'no' : t.side === 'yes' ? 'yes' : null;
  if (!side) throw new Error('Pick Yes or No.');
  const owner = String(t.owner || '');
  if (!PUBKEY.test(owner)) throw new Error('Connect your Solana wallet first.');
  const priceCents = Math.round(Number(t.priceCents));
  if (!(priceCents >= 1 && priceCents <= 99)) throw new Error('The market price is missing.');
  const sources = [...new Set((t.sources || []).map((u) => clean(u, 300)).filter((u) => /^https:\/\//.test(u)))].slice(0, 8);
  const createdAt = new Date(t.createdAt || Date.now()).toISOString();
  return { v: 1, text, confidence, marketId, side, priceCents, owner, sources, createdAt };
}

const canonical = (o) => JSON.stringify(o, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));

/** SHA-256 of the take in a fixed key order, as hex. The same take always gives the same hash. */
export async function takeHash(rec) {
  const bytes = new TextEncoder().encode(canonical(rec));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The text written on-chain. Short, and it names the format so anyone can find and check it. */
export async function sealMemo(rec) { return `clue:take:1:${await takeHash(rec)}`; }

/** True when this take is the one that was sealed. The check anyone can run on a take page. */
export async function matchesSeal(rec, memo) { return (await sealMemo(rec)) === String(memo || '').trim(); }

/** One-line view of how a take stands once its market has resolved. */
export function outcome(rec, winningSide) {
  if (!['yes', 'no'].includes(winningSide)) return null;
  const right = rec.side === winningSide;
  const stake = 100, px = rec.priceCents / 100;
  return { right, calledIt: right, returnPct: right ? Math.round((1 / px - 1) * 100) : -100, stake };
}

