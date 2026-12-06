// Clue Takes, the plain parts. A take is a short opinion with a confidence, tied to one market and one side.
// Its hash is sealed on Solana before the event (a memo signed by the person's own wallet), and anyone can back it
// or fade it through Jupiter's prediction API. Nothing here touches the network or a wallet, so it is easy to test.

export const JUPITER = 'https://api.jup.ag/prediction/v1';
export const MINTS = { usdc: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', jupusd: 'JuprjznTrTSp2UFa3ZBUFgwdAmtZCq4MQCwysN55USD' };
export const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
export const MIN_ORDER_USD = 5;
const WORLD_TICKER = /^[A-Z0-9][A-Z0-9-]{2,80}$/;
const PUBKEY = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** Jupiter lists Polymarket markets as POLY-<id>, so Clue's own market ids map straight across. */
export function jupiterMarketId(id) {
  const s = String(id ?? '').trim();
  if (/^POLY-\d+$/.test(s)) return s;
  return /^\d+$/.test(s) ? `POLY-${s}` : null;
}

/** Prices in dollars (0 to 1) for buying each side. Jupiter sends micro-dollars: 966000 is 96.6 cents. */
export function marketPrices(market) {
  const p = (market && market.pricing) || {};
  const yes = Number(p.buyYesPriceUsd) / 1e6, no = Number(p.buyNoPriceUsd) / 1e6;
  if (!(yes > 0 && yes < 1) || !(no > 0 && no < 1)) return null;
  return { yes, no, volumeUsd: Number(p.volume) / 1e6 || 0 };
}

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

/** The body for POST /orders: an unsigned buy that the person's own wallet signs. */
export function buyOrderBody({ owner, marketId, isYes, usd, mint = MINTS.usdc }) {
  if (!PUBKEY.test(String(owner || ''))) throw new Error('Connect your Solana wallet first.');
  if (!jupiterMarketId(marketId)) throw new Error('That market is not available on Solana.');
  const amount = Number(usd);
  if (!(amount >= MIN_ORDER_USD)) throw new Error(`The smallest order is $${MIN_ORDER_USD}.`);
  if (![MINTS.usdc, MINTS.jupusd].includes(mint)) throw new Error('Orders are paid in USDC or JupUSD.');
  return { ownerPubkey: String(owner), marketId: jupiterMarketId(marketId), isYes: Boolean(isYes), isBuy: true, depositAmount: String(Math.round(amount * 1e6)), depositMint: mint };
}

const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** A take in its fixed shape. Throws a plain message for anything that is not a real take. */
export function takeRecord(t) {
  const text = clean(t.text, 280);
  if (text.length < 8) throw new Error('Write your take in a sentence.');
  const confidence = Math.round(Number(t.confidence));
  if (!(confidence >= 1 && confidence <= 99)) throw new Error('Pick a confidence between 1 and 99.');
  const marketId = jupiterMarketId(t.marketId) || (WORLD_TICKER.test(String(t.marketId || '')) ? String(t.marketId) : null);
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

/** Reads Jupiter's POST /orders reply: the unsigned transaction and the accounts it opens. */
export function orderFromResponse(r) {
  if (!r || typeof r.transaction !== 'string' || !r.transaction) throw new Error((r && (r.message || r.error)) || 'Jupiter did not return an order.');
  const o = r.order || {};
  return { transaction: r.transaction, orderPubkey: o.orderPubkey || null, positionPubkey: o.positionPubkey || null, signers: o.requiredSigners || [], blockhash: r.txMeta && r.txMeta.blockhash, lastValidBlockHeight: r.txMeta && r.txMeta.lastValidBlockHeight };
}
