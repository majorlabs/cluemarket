import test from 'node:test';
import assert from 'node:assert/strict';
import { memberKey, canCall, scoreRoom, readXPost, cleanTickers, cleanName, roomsRoute } from '../rooms.mjs';
import { store } from '../auth.mjs';

const DEV = (n) => 'device-secret-' + String(n).repeat(12);
const mk = (o = {}) => ({ title: 'BTC Up or Down - 5 Minutes', eventTitle: 'BTC Up or Down - 5 Minutes', yes: 0.5, no: 0.5, status: 'active', result: null, closeTime: Date.now() / 1000 + 600, ...o });

test('a member key is stable, short and hides the secret', () => {
  assert.equal(memberKey(DEV(1)), memberKey(DEV(1)));
  assert.notEqual(memberKey(DEV(1)), memberKey(DEV(2)));
  assert.equal(memberKey(DEV(1)).length, 16);
  assert.throws(() => memberKey('short'), /identity/);
});

test('calls are refused on closed, ended or about-to-end markets', () => {
  assert.equal(canCall(mk()), null);
  assert.match(canCall(null), /could not load/);
  assert.match(canCall(mk({ result: 'yes' })), /ended/);
  assert.match(canCall(mk({ status: 'closed' })), /ended/);
  assert.match(canCall(mk({ closeTime: Date.now() / 1000 + 10 })), /about to end/);
});

test('scores count right and wrong calls once the result is in', () => {
  const members = [{ key: 'a', name: 'Ada' }, { key: 'b', name: 'Ben' }];
  const calls = [{ key: 'a', ticker: 'T1', side: 'yes' }, { key: 'b', ticker: 'T1', side: 'no' }, { key: 'a', ticker: 'T2', side: 'no' }];
  const s = scoreRoom(members, calls, { T1: { result: 'yes' }, T2: { result: null } });
  assert.deepEqual(s.map((x) => [x.name, x.right, x.wrong, x.open]), [['Ada', 1, 0, 1], ['Ben', 0, 1, 0]]);
});

test('names and tickers are cleaned', () => {
  assert.equal(cleanName('  Ada\n\tLovelace  the very long name indeed '), 'Ada Lovelace the very lo');
  assert.deepEqual(cleanTickers(['abc-1', 'abc-1', '!!', 'x']), ['ABC-1']);
});

test('X posts are read from a pasted link only', async () => {
  const f = async (u) => { assert.match(u, /publish\.twitter\.com\/oembed/); return { ok: true, json: async () => ({ author_name: 'Ada', html: '<blockquote><p lang="en">BTC to 100k &amp; beyond<br>by Friday</p>&mdash; Ada</blockquote>' }) }; };
  const p = await readXPost('https://x.com/ada/status/123456789', f);
  assert.deepEqual(p, { url: 'https://x.com/ada/status/123456789', author: 'Ada', handle: 'ada', text: 'BTC to 100k & beyond by Friday' });
  await assert.rejects(readXPost('https://evil.com/ada/status/123456789', f), /Paste the link/);
  await assert.rejects(readXPost('https://x.com/ada', f), /Paste the link/);
});

// A tiny request/response pair so the routes can be driven end to end against the real database layer.
async function call(method, path, body, device, market) {
  const url = new URL('http://x' + path);
  const req = { method, headers: { 'x-clue-device': device || '', 'x-forwarded-for': '9.9.9.' + Math.floor(Math.random() * 250) }, socket: {} };
  let out;
  const res = {};
  const json = (r, code, b) => { out = { code, body: b }; };
  await roomsRoute(req, res, url, { json, getBody: async () => ({ ...body }), store, market: market || (async () => mk()) });
  return out;
}

test('a duel end to end: create, join, call, chat, scores', async () => {
  const a = DEV('a'), b = DEV('b');
  const made = await call('POST', '/api/rooms', { device: a, kind: 'duel', title: 'BTC up in 5?', name: 'Ada', tickers: ['BTC-1'], side: 'yes' }, a);
  assert.equal(made.code, 201);
  const id = made.body.id;
  let room = await call('GET', `/api/rooms/${id}`, null, b);
  assert.equal(room.body.joined, false);
  assert.equal(room.body.calls.length, 1);
  assert.equal((await call('POST', `/api/rooms/${id}/call`, { device: b, ticker: 'BTC-1', side: 'no' }, b)).code, 403);   // must join first
  assert.equal((await call('POST', `/api/rooms/${id}/join`, { device: b, name: 'Ben' }, b)).code, 200);
  assert.equal((await call('POST', `/api/rooms/${id}/call`, { device: b, ticker: 'BTC-1', side: 'no' }, b)).code, 201);
  assert.equal((await call('POST', `/api/rooms/${id}/call`, { device: b, ticker: 'BTC-1', side: 'yes' }, b)).code, 409);   // calls cannot change
  assert.equal((await call('POST', `/api/rooms/${id}/call`, { device: a, ticker: 'NOT-IN-ROOM', side: 'yes' }, a)).code, 400);
  assert.equal((await call('POST', `/api/rooms/${id}/messages`, { device: b, text: 'you are going down' }, b)).code, 201);
  room = await call('GET', `/api/rooms/${id}`, null, b);
  assert.equal(room.body.joined, true);
  assert.deepEqual(room.body.calls.map((c) => [c.name, c.side]).sort(), [['Ada', 'yes'], ['Ben', 'no']]);
  assert.equal(room.body.messages[0].text, 'you are going down');
  // when the market ends with Yes, Ada is right
  const ended = await call('GET', `/api/rooms/${id}`, null, b, undefined);
  assert.equal(ended.body.scores.length, 2);
  const done = await (async () => { const url = new URL(`http://x/api/rooms/${id}`); let o; await roomsRoute({ method: 'GET', headers: { 'x-clue-device': b }, socket: {} }, {}, url, { json: (r, c, bd) => { o = bd; }, getBody: async () => ({}), store, market: async () => mk({ result: 'yes', status: 'resolved' }) }); return o; })();
  assert.deepEqual(done.scores.map((s) => [s.name, s.right, s.wrong]), [['Ada', 1, 0], ['Ben', 0, 1]]);
});

test('a call on an ended market is refused, and a room needs a title and a market', async () => {
  const a = DEV('c');
  assert.equal((await call('POST', '/api/rooms', { device: a, kind: 'duel', title: 'x', name: 'Cy', tickers: ['BTC-1'] }, a)).code, 400);
  assert.equal((await call('POST', '/api/rooms', { device: a, kind: 'duel', title: 'Good title', name: 'Cy', tickers: [] }, a)).code, 400);
  const r = await call('POST', '/api/rooms', { device: a, kind: 'duel', title: 'Ended one', name: 'Cy', tickers: ['BTC-2'], side: 'yes' }, a, async () => mk({ result: 'no' }));
  assert.equal(r.code, 409);
});
