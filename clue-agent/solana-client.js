// Clue Takes in the browser: connect Solflare, seal a take on Solana, back or fade it on World's markets.
// Every transaction is signed in the person's own wallet. Nothing is sent from a server.
import { Connection, PublicKey, TransactionMessage, VersionedTransaction, TransactionInstruction, SystemProgram } from '@solana/web3.js';
import * as practice from './practice.mjs';
import { checkSend, transferCheckedData, maxSend, SOL_RESERVE } from './send.mjs';
import { JUPITER, MEMO_PROGRAM, buyOrderBody, orderFromResponse, sealMemo, takeRecord, marketPrices, jupiterMarketId, edge, payoutIfRight, MIN_ORDER_USD } from './solana-take.mjs';

// The free Solana RPC refuses browser traffic with a 403, so the default is a public one that accepts it. Swap in your own with configure({ rpc }).
const state = { rpc: 'https://solana-rpc.publicnode.com', jupKey: '' };
// The person's wallet: the Solana wallet Privy made for them (or the Phantom/Solflare they connected through Privy), else Solflare in the browser.
const provider = () => window.cluePrivySolana || window.solflare || (window.solana && window.solana.isSolflare ? window.solana : null);
const conn = () => new Connection(state.rpc, 'confirmed');
const headers = () => ({ 'Content-Type': 'application/json', ...(state.jupKey ? { 'x-api-key': state.jupKey } : {}) });
const jup = async (path, init) => {
  const r = await fetch(JUPITER + path, { ...init, headers: { ...headers(), ...(init && init.headers) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || j.error || `Jupiter said ${r.status}`);
  return j;
};

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const b58 = (bytes) => { let n = 0n; for (const b of bytes) n = n * 256n + BigInt(b); let s = ''; while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; } for (const b of bytes) { if (b === 0) s = '1' + s; else break; } return s; };
const cleanComment = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 400);
const sha256hex = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((x) => x.toString(16).padStart(2, '0')).join('');
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const CASH = 'CASHx9KJUStyftLFWGvEVf59SGeG9sh5FfcnZMVPCASH';   // World's settlement token (Token-2022, 6 decimals). Winnings arrive in it.
const ATA_PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const SOL = 'So11111111111111111111111111111111111111112';
const SOL_BUFFER = 1.01;
/** The amount to send World, in the paying token's smallest unit. SOL is priced in dollars first, with 1% extra for the price moving. */
async function inputAmount(pay, usd) {
  if (pay !== 'sol') return String(Math.round(Number(usd) * 1e6));
  const { usd: px } = await own('/api/world/solprice');
  return String(Math.ceil((Number(usd) / px) * SOL_BUFFER * 1e9));
}
const b64 = (bytes) => { let s = ''; bytes.forEach((b) => { s += String.fromCharCode(b); }); return btoa(s); };
const own = async (path, init) => {
  const r = await fetch(path, init);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || `Request failed (${r.status})`); e.code = j.code; throw e; }
  return j;
};

async function sendSigned(tx) {
  const p = provider();
  const signed = await p.signTransaction(tx);
  const c = conn();
  const sig = await c.sendRawTransaction(signed.serialize(), { skipPreflight: true, maxRetries: 3 });
  await confirmed(c, sig);
  return sig;
}

// Polls over plain HTTP, so it works with any RPC (no websocket needed).
async function confirmed(c, sig) {
  for (let i = 0; i < 40; i++) {
    const { value } = await c.getSignatureStatuses([sig]);
    const v = value && value[0];
    if (v) {
      if (v.err) throw new Error('The transaction did not go through.');
      if (v.confirmationStatus === 'confirmed' || v.confirmationStatus === 'finalized') return;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error('Solana has not confirmed it yet. Check the transaction link in a minute.');
}

window.clueSolana = {
  edge, payoutIfRight, minOrder: MIN_ORDER_USD,
  configure(o) { Object.assign(state, o || {}); },
  available: () => !!provider(),
  async connect() {
    let p = provider();
    if (!p && window.clueSignIn) {
      await window.clueSignIn();
      for (let i = 0; i < 60 && !(p = provider()); i++) await new Promise((r) => setTimeout(r, 250));
    }
    if (!p) throw new Error('Sign in, or connect Phantom or Solflare, to continue.');
    if (!p.publicKey) await p.connect();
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
    if (!p) throw new Error('Sign in to continue.');
    const body = buyOrderBody({ owner: String(p.publicKey), marketId, isYes, usd });
    const o = orderFromResponse(await jup('/orders', { method: 'POST', body: JSON.stringify(body) }));
    const tx = VersionedTransaction.deserialize(Uint8Array.from(atob(o.transaction), (c) => c.charCodeAt(0)));
    const signature = await sendSigned(tx);
    return { signature, orderPubkey: o.orderPubkey, positionPubkey: o.positionPubkey };
  },
  /** Whether this visitor's country may trade on World. Reading and sealing takes work everywhere. */
  access: () => own('/api/world/access'),
  async worldChart(ticker, range) { return (await own(`/api/world/market/${encodeURIComponent(ticker)}/chart?range=${encodeURIComponent(range || '1w')}`)).points; },
  async worldBook(ticker) { return (await own(`/api/world/market/${encodeURIComponent(ticker)}/book`)).book; },
  async worldMarket(ticker) { return (await own(`/api/world/market/${encodeURIComponent(ticker)}`)).market; },
  /** Back or fade on World. USDC pays; World routes it to the outcome token in one transaction that the wallet signs. */
  async worldOrder({ market, isYes, usd, pay = 'usdc' }) {
    const p = provider();
    if (!p) throw new Error('Sign in to continue.');
    const mint = isYes ? market.yesMint : market.noMint;
    if (!mint) throw new Error('This market cannot be traded right now.');
    if (!(Number(usd) >= 1)) throw new Error('Enter an amount of at least $1.');
    const q = new URLSearchParams({ inputMint: pay === 'sol' ? SOL : USDC, outputMint: mint, amount: await inputAmount(pay, usd), userPublicKey: String(p.publicKey) });
    const o = await own(`/api/world/order?${q}`);
    if (!o.transaction) throw new Error('World did not return an order.');
    const tx = VersionedTransaction.deserialize(Uint8Array.from(atob(o.transaction), (c) => c.charCodeAt(0)));
    const signed = await p.signTransaction(tx);
    const sent = await own('/api/world/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ transaction: b64(signed.serialize()) }) });
    await confirmed(conn(), sent.signature);
    return { signature: sent.signature };
  },
  /** What the connected wallet holds, so we can say plainly whether it can pay. */
  async balances() {
    const p = provider();
    if (!p || !p.publicKey) throw new Error('Connect your wallet first.');
    const c = conn(), owner = new PublicKey(String(p.publicKey));
    // The USDC account sits at a fixed address, so a plain lookup works. The free RPC refuses searches by owner.
    const [ata] = PublicKey.findProgramAddressSync([owner.toBuffer(), new PublicKey(TOKEN_PROGRAM).toBuffer(), new PublicKey(USDC).toBuffer()], new PublicKey(ATA_PROGRAM));
    const [cashAta] = PublicKey.findProgramAddressSync([owner.toBuffer(), new PublicKey(TOKEN_2022).toBuffer(), new PublicKey(CASH).toBuffer()], new PublicKey(ATA_PROGRAM));
    const read = (a) => c.getTokenAccountBalance(a).then((r) => Number(r.value.uiAmount || 0), () => 0);
    const [lamports, usdc, cash] = await Promise.all([c.getBalance(owner), read(ata), read(cashAta)]);
    return { sol: lamports / 1e9, usdc, cash };
  },
  /** Sends SOL or USDC from the person's wallet to another address. The wallet signs it; nothing goes through a Clue server. */
  async send({ to, token, amount }) {
    const p = provider();
    if (!p || !p.publicKey) throw new Error('Sign in first.');
    const from = String(p.publicKey);
    const b = await this.balances();
    const { units, decimals } = checkSend({ to, token, amount, from, balance: b[token] });
    if (token !== 'sol' && b.sol < SOL_RESERVE) throw new Error(`Sending tokens needs about ${SOL_RESERVE} SOL in the wallet for the network fee. Add a little SOL first.`);
    const owner = new PublicKey(from), dest = new PublicKey(String(to).trim());
    const ixs = [];
    if (token === 'sol') {
      ixs.push(SystemProgram.transfer({ fromPubkey: owner, toPubkey: dest, lamports: units }));
    } else {
      const mint = new PublicKey(token === 'cash' ? CASH : USDC), tokenProg = new PublicKey(token === 'cash' ? TOKEN_2022 : TOKEN_PROGRAM), ataProg = new PublicKey(ATA_PROGRAM);
      const ata = (w) => PublicKey.findProgramAddressSync([w.toBuffer(), tokenProg.toBuffer(), mint.toBuffer()], ataProg)[0];
      const source = ata(owner), target = ata(dest);
      // Creates the receiver's USDC account if they do not have one yet (a no-op when they do). The sender pays its small deposit.
      ixs.push(new TransactionInstruction({ programId: ataProg, data: Uint8Array.from([1]), keys: [
        { pubkey: owner, isSigner: true, isWritable: true }, { pubkey: target, isSigner: false, isWritable: true }, { pubkey: dest, isSigner: false, isWritable: false },
        { pubkey: mint, isSigner: false, isWritable: false }, { pubkey: SystemProgram.programId, isSigner: false, isWritable: false }, { pubkey: tokenProg, isSigner: false, isWritable: false } ] }));
      ixs.push(new TransactionInstruction({ programId: tokenProg, data: transferCheckedData(units, decimals), keys: [
        { pubkey: source, isSigner: false, isWritable: true }, { pubkey: mint, isSigner: false, isWritable: false }, { pubkey: target, isSigner: false, isWritable: true }, { pubkey: owner, isSigner: true, isWritable: false } ] }));
    }
    const { blockhash } = await conn().getLatestBlockhash('confirmed');
    const msg = new TransactionMessage({ payerKey: owner, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message();
    return { signature: await sendSigned(new VersionedTransaction(msg)) };
  },
  maxSend,
  checkSend,
  practice,
  /** Says plainly whether the wallet can pay, in USDC or SOL. Throws a message the person can act on. */
  async checkFunds(pay, usd, count = 1) {
    const p = provider(), need = Number(usd) * count;
    let b; try { b = await this.balances(); } catch { return null; } // if the balance cannot be read, let the wallet and World decide
    if (pay === 'sol') {
      const { usd: px } = await own('/api/world/solprice');
      const sol = (need / px) * SOL_BUFFER + 0.01 * count;
      if (b.sol + 1e-9 < sol) throw new Error(`Your wallet holds ${b.sol.toFixed(3)} SOL and this needs about ${sol.toFixed(3)} SOL ($${need.toFixed(2)} plus fees). Add SOL, or pay with USDC.`);
    } else if (b.usdc + 1e-9 < need) {
      throw new Error(`Your wallet holds $${b.usdc.toFixed(2)} USDC and this needs $${need.toFixed(2)}. Pay with SOL instead, or add USDC to ${String(p.publicKey)}.`);
    }
    return b;
  },
  /** Several orders, one wallet approval. Each is still its own transaction, signed in the person's wallet. */
  /** The connected wallet's address, or null. Never opens a prompt. */
  address() { const p = provider(); return p && p.publicKey ? String(p.publicKey) : null; },
  /** Open positions on World for a wallet. */
  async history(address) { return (await own(`/api/world/activity?wallet=${encodeURIComponent(address)}`)).activity; },
  async positions(address) { return (await own(`/api/world/positions?wallet=${encodeURIComponent(address)}`)).positions; },
  /** Sell outcome tokens back for USDC. World needs a buyer on the other side; if there is none it says so. */
  async worldSell({ position, shares }) {
    const p = provider();
    if (!p) throw new Error('Sign in to continue.');
    const all = Number(shares) >= position.shares - 1e-9;
    const base = all ? Math.floor(position.shares * 1e6) : Math.floor(Number(shares) * 1e6);
    if (!(base > 0)) throw new Error('Enter how many shares to sell.');
    const q = new URLSearchParams({ inputMint: position.mint, outputMint: USDC, amount: String(base), userPublicKey: String(p.publicKey) });
    let o;
    try { o = await own(`/api/world/order?${q}`); }
    catch (e) { if (/route|liquid|bid/i.test(e.message)) throw new Error('Nobody is buying this side right now, so it cannot be sold. Try again later, or sell fewer shares.'); throw e; }
    if (!o.transaction) throw new Error('World did not return an order.');
    const tx = VersionedTransaction.deserialize(Uint8Array.from(atob(o.transaction), (c) => c.charCodeAt(0)));
    const signed = await p.signTransaction(tx);
    const sent = await own('/api/world/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ transaction: b64(signed.serialize()) }) });
    await confirmed(conn(), sent.signature);
    return { signature: sent.signature, received: o.outAmount ? Number(o.outAmount) / 1e6 : null };
  },
  async worldOrders(items, pay = 'usdc') {
    const p = provider();
    if (!p) throw new Error('Sign in to continue.');
    const built = await Promise.all(items.map(async ({ market, isYes, usd }) => {
      const mint = isYes ? market.yesMint : market.noMint;
      const q = new URLSearchParams({ inputMint: pay === 'sol' ? SOL : USDC, outputMint: mint, amount: await inputAmount(pay, usd), userPublicKey: String(p.publicKey) });
      const o = await own(`/api/world/order?${q}`);
      return VersionedTransaction.deserialize(Uint8Array.from(atob(o.transaction), (c) => c.charCodeAt(0)));
    }));
    const signed = p.signAllTransactions ? await p.signAllTransactions(built) : await Promise.all(built.map((t) => p.signTransaction(t)));
    const sigs = [];
    for (const t of signed) {
      const sent = await own('/api/world/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ transaction: b64(t.serialize()) }) });
      sigs.push(sent.signature);
    }
    await Promise.all(sigs.map((s) => confirmed(conn(), s)));
    return { signatures: sigs };
  },
  /** Saves a sealed take. The server reads the seal off Solana before it keeps anything. */
  saveTake: ({ record, signature }) => own('/api/takes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ record, signature }) }),
  /** A reply, signed in the person's wallet so the name on it is a wallet that proved it. */
  async comment(takeId, text) {
    const p = provider();
    if (!p) throw new Error('Sign in to continue.');
    if (!p.publicKey) await p.connect();
    const clean = cleanComment(text);
    if (clean.length < 2) throw new Error('Write a reply first.');
    const msg = `clue:comment:1:${takeId}:${await sha256hex(clean)}`;
    const out = await p.signMessage(new TextEncoder().encode(msg), 'utf8');
    const sig = out && out.signature ? out.signature : out;
    return own(`/api/takes/${encodeURIComponent(takeId)}/comments`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: clean, owner: String(p.publicKey), signature: b58(sig) }) });
  },
  /** Signs a short message with the connected wallet and returns the wallet and signature. Used to link a wallet to a room. */
  async signText(text) {
    const p = provider();
    if (!p) throw new Error('Sign in to continue.');
    if (!p.publicKey) await p.connect();
    const out = await p.signMessage(new TextEncoder().encode(text), 'utf8');
    return { wallet: String(p.publicKey), signature: b58(out && out.signature ? out.signature : out) };
  },
  async orderStatus(orderPubkey) { return jup(`/orders/status/${encodeURIComponent(orderPubkey)}`); },
};
