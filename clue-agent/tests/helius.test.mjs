import test from 'node:test';
import assert from 'node:assert/strict';
import { rpcUrl, solanaRoute } from '../helius.mjs';

test('rpcUrl uses Helius when a key is set, else the fallback', () => {
  assert.match(rpcUrl({ HELIUS_API_KEY: 'abcdef01-2345-6789-abcd-ef0123456789' }), /^https:\/\/mainnet\.helius-rpc\.com\/\?api-key=/);
  assert.equal(rpcUrl({ CLUE_SOLANA_RPC: 'http://x' }), 'http://x');
  assert.equal(rpcUrl({ HELIUS_API_KEY: 'bad key!' }), 'https://solana-rpc.publicnode.com');
});

function run(body, env = {}) {
  let out = null, sent = null;
  const res = { writeHead: (s) => { out = { status: s }; }, end: (t) => { out.body = t; } };
  const json = (_r, s, b) => { out = { status: s, body: JSON.stringify(b) }; };
  const req = { method: 'POST', headers: { 'x-forwarded-for': String(Math.random()) }, socket: {} };
  const fetchImpl = async (u, o) => { sent = { u, body: JSON.parse(o.body) }; return { ok: true, text: async () => '{"jsonrpc":"2.0","id":1,"result":5}' }; };
  return solanaRoute(req, res, new URL('http://h/api/solana/rpc'), { json, getBody: async () => body }, env, fetchImpl).then(() => ({ out, sent }));
}

test('forwards allowed methods to Helius and refuses others', async () => {
  const ok = await run({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: ['x'] }, { HELIUS_API_KEY: 'abcdef01-2345-6789-abcd-ef0123456789' });
  assert.equal(ok.out.status, 200);
  assert.match(ok.sent.u, /helius-rpc/);
  assert.equal(ok.sent.body.method, 'getBalance');
  const bad = await run({ jsonrpc: '2.0', id: 1, method: 'requestAirdrop', params: [] });
  assert.equal(bad.out.status, 400);
  assert.equal(bad.sent, null);
  const batch = await run([{ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [] }]);
  assert.equal(batch.out.status, 400);
});

test('World titles lose their dashes', async () => {
  const { cleanTitle } = await import('../world.mjs');
  assert.equal(cleanTitle('BTC Up or Down - 5 Minutes'), 'BTC Up or Down in 5 Minutes');
  assert.equal(cleanTitle('Fed - December decision'), 'Fed · December decision');
  assert.equal(cleanTitle('Aston Villa vs Paris Saint-Germain'), 'Aston Villa vs Paris Saint-Germain');
});
