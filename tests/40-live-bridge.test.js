import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createLiveBridge } from '../mcp/liveBridge.js';

const PORT = 25_000 + Math.floor(Math.random() * 5000);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (check, ms = 5000) => {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw new Error('timed out');
    await wait(25);
  }
};

/** A browser tab that answers every request with its own name. */
async function tab(name) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  ws.on('message', (raw) => {
    const { id, method } = JSON.parse(String(raw));
    ws.send(JSON.stringify({ id, result: { tab: name, method } }));
  });
  return ws;
}
const closed = (ws) => new Promise((r) => (ws.readyState === WebSocket.CLOSED ? r() : ws.once('close', r)));

test('40.1 The hub keeps every tab and talks to the newest one still open', async () => {
  const hub = createLiveBridge({ port: PORT, retryMs: 100 });
  try {
    await until(() => hub.mode === 'hub');
    assert.equal(await hub.connected(), false);
    await assert.rejects(hub.call('get_state'), /Aucun onglet/);
    const a = await tab('a');
    const b = await tab('b');
    await until(() => hub.connected());
    assert.equal((await hub.call('get_state')).tab, 'b');
    b.close();
    await closed(b);
    await wait(50);
    // before, closing the newest tab lost the older one too
    assert.equal((await hub.call('get_state')).tab, 'a');
    a.close();
    await closed(a);
    await until(async () => !(await hub.connected()));
  } finally {
    await hub.stop();
  }
});

test('40.2 A second server finds the port taken and relays through the first; it takes over when the first stops', async () => {
  const first = createLiveBridge({ port: PORT, retryMs: 100 });
  await until(() => first.mode === 'hub');
  const second = createLiveBridge({ port: PORT, retryMs: 100 });
  let t;
  try {
    await until(() => second.mode === 'peer');
    assert.equal(await second.connected(), false);
    await assert.rejects(second.call('get_state'), /Aucun onglet/);
    t = await tab('a');
    await until(() => second.connected());
    assert.deepEqual(await second.call('set_view', { azimuth: 30 }), { tab: 'a', method: 'set_view' });
    // the peer is not a tab: the hub still talks to the browser
    assert.equal((await first.call('get_state')).tab, 'a');

    // the hub stops: the peer takes the port, and the tab, trying again, connects to it
    await first.stop();
    await closed(t);
    await until(() => second.mode === 'hub');
    t = await tab('b');
    await until(() => second.connected());
    assert.equal((await second.call('get_state')).tab, 'b');
  } finally {
    t?.close();
    await first.stop();
    await second.stop();
  }
});
