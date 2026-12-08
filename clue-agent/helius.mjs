// Solana RPC through Helius. The browser talks to /api/solana/rpc, and the server forwards it to Helius with the key kept
// on the server. Without HELIUS_API_KEY it falls back to CLUE_SOLANA_RPC or a public node, so nothing breaks.
import { allow } from './world.mjs';

const PUBLIC = 'https://solana-rpc.publicnode.com';
const KEY = /^[A-Za-z0-9-]{20,64}$/;

/** The RPC the server uses: Helius when a key is set, else CLUE_SOLANA_RPC, else a public node. */
export function rpcUrl(env = process.env) {
  if (KEY.test(env.HELIUS_API_KEY || '')) return `https://mainnet.helius-rpc.com/?api-key=${env.HELIUS_API_KEY}`;
  return env.CLUE_SOLANA_RPC || PUBLIC;
}

// Only what the app needs. Reads, sending a signed transaction, and Helius's fee estimate.
export const METHODS = new Set(['getLatestBlockhash', 'getBalance', 'getAccountInfo', 'getMultipleAccounts', 'getTokenAccountBalance',
  'getTokenAccountsByOwner', 'getParsedTokenAccountsByOwner', 'getSignatureStatuses', 'getTransaction', 'getSignaturesForAddress',
  'getFeeForMessage', 'getMinimumBalanceForRentExemption', 'getBlockHeight', 'getSlot', 'getEpochInfo', 'isBlockhashValid',
  'simulateTransaction', 'sendTransaction', 'getPriorityFeeEstimate']);

export async function solanaRoute(req, res, url, { json, getBody }, env = process.env, fetchImpl = fetch) {
  if (url.pathname !== '/api/solana/rpc') return false;
  if (req.method !== 'POST') { json(res, 405, { error: 'Use POST.' }); return true; }
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
  if (!allow(`rpc:${ip}`, 240)) { json(res, 429, { error: 'Too many requests. Try again in a minute.' }); return true; }
  let b;
  try { b = await getBody(req); } catch (e) { json(res, e.status || 400, { error: e.message }); return true; }
  if (!b || Array.isArray(b) || b.jsonrpc !== '2.0' || !METHODS.has(b.method) || !Array.isArray(b.params ?? [])) { json(res, 400, { error: 'That request is not allowed.' }); return true; }
  try {
    const r = await fetchImpl(rpcUrl(env), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: b.id ?? 1, method: b.method, params: b.params ?? [] }), signal: AbortSignal.timeout(15000) });
    const text = await r.text();
    res.writeHead(r.ok ? 200 : 502, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(text);
  } catch { json(res, 502, { error: 'Solana is not answering. Try again.' }); }
  return true;
}
