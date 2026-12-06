// Clue Takes in the browser: connect Solflare, seal a take on Solana, back or fade it through Jupiter.
// Every transaction is signed in the person's own wallet. Nothing is sent from a server.
import { Connection, PublicKey, TransactionMessage, VersionedTransaction, TransactionInstruction } from '@solana/web3.js';
import { JUPITER, MEMO_PROGRAM, buyOrderBody, orderFromResponse, sealMemo, takeRecord, marketPrices, jupiterMarketId } from './solana-take.mjs';

const state = { rpc: 'https://api.mainnet-beta.solana.com', jupKey: '' };
const provider = () => window.solflare || (window.solana && window.solana.isSolflare ? window.solana : null);
const conn = () => new Connection(state.rpc, 'confirmed');
const headers = () => ({ 'Content-Type': 'application/json', ...(state.jupKey ? { 'x-api-key': state.jupKey } : {}) });
const jup = async (path, init) => {
  const r = await fetch(JUPITER + path, { ...init, headers: { ...headers(), ...(init && init.headers) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || j.error || `Jupiter said ${r.status}`);
  return j;
};

async function sendSigned(tx) {
  const p = provider();
  const signed = await p.signTransaction(tx);
  const c = conn();
  const sig = await c.sendRawTransaction(signed.serialize(), { skipPreflight: true, maxRetries: 0 });
  const { blockhash, lastValidBlockHeight } = await c.getLatestBlockhash('confirmed');
  const done = await c.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed');
  if (done.value.err) throw new Error('The transaction did not go through.');
  return sig;
}

window.clueSolana = {
  configure(o) { Object.assign(state, o || {}); },
  available: () => !!provider(),
  async connect() {
    const p = provider();
    if (!p) throw new Error('Install Solflare to continue.');
    await p.connect();
    return String(p.publicKey);
  },
  async market(id) {
    const m = await jup(`/markets/${encodeURIComponent(jupiterMarketId(id))}`);
    return { market: m, prices: marketPrices(m) };
  },
  /** Writes the sealed take on-chain as a memo and returns the signature. */
  async seal(input) {
    const rec = takeRecord(input);
    const p = provider();
    if (!p || String(p.publicKey) !== rec.owner) throw new Error('Connect the wallet that is posting this take.');
    const owner = new PublicKey(rec.owner);
    const { blockhash } = await conn().getLatestBlockhash('confirmed');
    const ix = new TransactionInstruction({ keys: [{ pubkey: owner, isSigner: true, isWritable: false }], programId: new PublicKey(MEMO_PROGRAM), data: new TextEncoder().encode(await sealMemo(rec)) });
    const msg = new TransactionMessage({ payerKey: owner, recentBlockhash: blockhash, instructions: [ix] }).compileToV0Message();
    return { record: rec, signature: await sendSigned(new VersionedTransaction(msg)) };
  },
  /** Back (side matches the take) or fade (opposite side) with a real order. The person approves it in the wallet. */
  async order({ marketId, isYes, usd }) {
    const p = provider();
    if (!p) throw new Error('Install Solflare to continue.');
    const body = buyOrderBody({ owner: String(p.publicKey), marketId, isYes, usd });
    const o = orderFromResponse(await jup('/orders', { method: 'POST', body: JSON.stringify(body) }));
    const tx = VersionedTransaction.deserialize(Uint8Array.from(atob(o.transaction), (c) => c.charCodeAt(0)));
    const signature = await sendSigned(tx);
    return { signature, orderPubkey: o.orderPubkey, positionPubkey: o.positionPubkey };
  },
  async orderStatus(orderPubkey) { return jup(`/orders/status/${encodeURIComponent(orderPubkey)}`); },
};
