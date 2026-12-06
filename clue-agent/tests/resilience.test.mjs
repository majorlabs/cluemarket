import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

// With the database unreachable at start-up, the site must still start and serve pages. Routes that need the database
// answer 503 with a plain message instead of crashing the process.
test('the server starts and serves pages when Postgres is unreachable', async () => {
  const port = 4600 + Math.floor(Math.random() * 300);
  const child = spawn('node', ['server.mjs'], {
    cwd: new URL('..', import.meta.url).pathname,
    env: { ...process.env, PORT: String(port), WORLD_API_KEY: '', DATABASE_URL: 'postgres://u:p@127.0.0.1:9/db', BETTER_AUTH_SECRET: 'k'.repeat(40), BETTER_AUTH_URL: `http://127.0.0.1:${port}` },
    stdio: 'ignore',
  });
  try {
    let page;
    for (let i = 0; i < 40 && !page; i++) {
      await new Promise((r) => setTimeout(r, 250));
      try { page = await fetch(`http://127.0.0.1:${port}/`, { headers: { connection: 'close' } }); } catch { /* not up yet */ }
    }
    assert.ok(page && page.ok, 'the home page is served');
    const api = await fetch(`http://127.0.0.1:${port}/api/threads`, { headers: { connection: 'close' } });
    assert.ok([401, 503].includes(api.status), `a database route answers cleanly (got ${api.status})`);
    const text = await api.text();
    assert.ok(!/ECONNREFUSED|\.mjs:\d+|node_modules/.test(text), 'no internal detail in the answer');
    assert.equal(child.exitCode, null, 'the process is still running');
  } finally { child.kill(); }
});

test('World routes answer 503 with a plain message when no key is set', async () => {
  const port = 4900 + Math.floor(Math.random() * 90);
  const child = spawn('node', ['server.mjs'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, PORT: String(port), WORLD_API_KEY: '' }, stdio: 'ignore' });
  try {
    let r;
    for (let i = 0; i < 40 && !r; i++) {
      await new Promise((x) => setTimeout(x, 250));
      try { r = await fetch(`http://127.0.0.1:${port}/api/world/categories`, { headers: { connection: 'close' } }); } catch { /* not up yet */ }
    }
    assert.equal(r.status, 503);
    assert.ok((await r.json()).error);
  } finally { child.kill(); }
});
