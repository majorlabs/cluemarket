// An assistant can read sealed takes, make a take card, and hand the person a link to approve a buy. It cannot buy or seal anything itself.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { takeRecord, sealMemo } from '../solana-take.mjs';

const OWNER = '9RXfFVjd55PZnm4SEeNbswk7fmswEN39AuX634oYAVMx';
const rec = takeRecord({ text: 'The Ducks are priced too low for a playoff team', confidence: 62, marketId: 'WXNHLCHAMP-26-ADUC', side: 'yes', priceCents: 2, owner: OWNER, sources: ['https://example.org/a'] });
const memo = await sealMemo(rec);
const rpc = http.createServer((req, res) => { req.resume(); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ result: { blockTime: Math.floor(Date.now() / 1000), meta: { err: null }, transaction: { message: { accountKeys: [{ pubkey: OWNER, signer: true }], instructions: [{ program: 'spl-memo', parsed: memo }] } } } })); });
await new Promise((r) => rpc.listen(0, '127.0.0.1', r));
// A stand-in for World's market endpoint: the Ducks market, open, Yes at 2 cents.
const world = http.createServer((req, res) => { req.resume(); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ ticker: 'WXNHLCHAMP-26-ADUC', status: 'active', title: 'ANA Ducks', yesAsk: '0.02', noAsk: '0.99', result: '', closeTime: Math.floor(Date.now() / 1000) + 86400 * 90 })); });
await new Promise((r) => world.listen(0, '127.0.0.1', r));
const dir = await mkdtemp(join(tmpdir(), 'clue-mcpt-'));
const port = 31000 + Math.floor(Math.random() * 10000), base = `http://127.0.0.1:${port}`;
const env = { ...process.env, PORT: String(port), CLUE_DATA_DIR: dir, CLUE_SOLANA_RPC: `http://127.0.0.1:${rpc.address().port}`, WORLD_API_KEY: 'test', CLUE_WORLD_META_BASE: `http://127.0.0.1:${world.address().port}` };
for (const k of ['DATABASE_URL', 'BETTER_AUTH_URL', 'BETTER_AUTH_SECRET']) delete env[k];
const server = spawn(process.execPath, ['server.mjs'], { env, stdio: process.env.DEBUG_SERVER ? 'inherit' : 'ignore' });
after(async () => { server.kill(); await new Promise((r) => server.once('exit', r)); rpc.close(); world.close(); await rm(dir, { recursive: true, force: true }); });
async function ready() { for (let i = 0; i < 400; i++) { try { if ((await fetch(base)).ok) return; } catch {} await new Promise((r) => setTimeout(r, 100)); } throw new Error('server failed to start'); }
const cookie = () => {
  const db = new Database(join(dir, 'clue.sqlite')); const token = randomBytes(32).toString('hex'); const now = new Date().toISOString();
  db.prepare('INSERT INTO user (id,name,email,emailVerified,createdAt,updatedAt) VALUES (?,?,?,?,?,?)').run('dan', 'dan.near', 'dan@test.invalid', 0, now, now);
  db.prepare('INSERT INTO wallet_sessions VALUES (?,?,?,?)').run(createHash('sha256').update(token).digest('hex'), 'dan', 'dan.near', Date.now() + 600000); db.close();
  return 'clue_wallet=' + token;
};
let n = 0;
const call = async (key, name, args = {}) => {
  const r = await fetch(base + '/api/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: 'Bearer ' + key }, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } }) });
  return (await r.json()).result;
};

test('takes can be read, carded and linked, and nothing is bought or sealed by the assistant', async () => {
  await ready();
  const c = cookie();
  const key = (await (await fetch(base + '/api/agent-keys', { method: 'POST', headers: { Cookie: c, Origin: base, 'Content-Type': 'application/json' }, body: '{}' })).json()).token;
  const saved = await (await fetch(base + '/api/takes', { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify({ record: rec, signature: '5'.repeat(88) }) })).json();
  assert.ok(saved.id);

  const list = await call(key, 'list_takes', { market: 'WXNHLCHAMP-26-ADUC' });
  assert.equal(list.isError, false, JSON.stringify(list)); assert.equal(list.structuredContent.takes[0].id, saved.id); assert.equal(list.structuredContent.takes[0].side, 'yes');
  const one = await call(key, 'get_take', { id: saved.id });
  assert.match(one.structuredContent.seal, /solscan\.io\/tx\//); assert.deepEqual(one.structuredContent.sources, ['https://example.org/a']);
  assert.equal((await call(key, 'leaderboard')).structuredContent.leaders.length, 1);

  const card = await call(key, 'take_card', { id: saved.id });
  assert.equal(card.isError, false, JSON.stringify(card)); assert.equal(card.content[0].type, 'image'); assert.ok(card.content[0].data.length > 1000); assert.match(card.structuredContent.post, /sealed on Solana/);

  const back = await call(key, 'prepare_back', { take_id: saved.id, amount_usd: 7 });
  assert.equal(back.structuredContent.approveHere, `https://www.oncluemarket.xyz/#/m/WXNHLCHAMP-26-ADUC?side=yes&usd=7`);
  const fade = await call(key, 'prepare_back', { take_id: saved.id, fade: true });
  assert.match(fade.structuredContent.approveHere, /side=no/);
  assert.equal((await call(key, 'prepare_back', { ticker: 'not a ticker' })).isError, true);
  const duel = await call(key, 'start_duel', { ticker: 'BTC-UPDOWN-15M', side: 'no' });
  assert.equal(duel.structuredContent.duelHere, 'https://www.oncluemarket.xyz/#/duel/BTC-UPDOWN-15M?side=no');
  assert.equal((await call(key, 'start_duel', { ticker: 'not a ticker' })).isError, true);
  const draft = await call(key, 'draft_take', { ticker: 'WXNHLCHAMP-26-ADUC', text: 'Ducks', side: 'yes', confidence: 55 });
  assert.match(draft.structuredContent.composeHere, /#\/take\?m=WXNHLCHAMP-26-ADUC&t=Ducks&side=yes&conf=55/);
});
