import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';

const TEST_PORT = 5197;

function startMcpServer() {
  const proc = spawn(process.execPath, ['mcp/jeu-server.js'], {
    env: { ...process.env, JEU_MCP_WS_PORT: String(TEST_PORT) },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buf = '';
  const waiters = new Map();
  let nextId = 1;

  proc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      const w = waiters.get(msg.id);
      if (w) {
        waiters.delete(msg.id);
        w.resolve(msg);
      }
    }
  });

  const rpc = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        waiters.delete(id);
        reject(new Error(`MCP timeout on ${method}`));
      }, 6000);
      waiters.set(id, {
        resolve: (m) => {
          clearTimeout(timer);
          resolve(m);
        },
      });
      proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });

  const ready = new Promise((resolve) => {
    proc.stderr.on('data', (d) => {
      if (String(d).includes(`:${TEST_PORT}`)) resolve();
    });
    setTimeout(resolve, 1000);
  });

  return { proc, rpc, ready };
}

test('70.1 jeu MCP server lists all tools, returns 26-seat geometry info, and relays live commands', async () => {
  const { proc, rpc, ready } = startMcpServer();
  let mockTab = null;

  try {
    await ready;
    const init = await rpc('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test', version: '0.0.1' },
    });
    assert.equal(init.result.serverInfo.name, 'polyhedra-jeu-mcp');

    const listed = await rpc('tools/list');
    const names = listed.result.tools.map((t) => t.name);
    for (const expected of [
      'jeu_seats_info',
      'jeu_get_state',
      'jeu_swap',
      'jeu_turn',
      'jeu_set_arrangement',
      'jeu_shuffle',
      'jeu_reset',
      'jeu_undo',
      'jeu_redo',
      'jeu_set_eye',
      'jeu_move_eye',
      'jeu_set_look',
      'jeu_set_view',
      'jeu_screenshot',
    ]) {
      assert.ok(names.includes(expected), `missing tool ${expected}`);
    }

    // Headless jeu_seats_info works without any browser tab
    const infoRes = await rpc('tools/call', { name: 'jeu_seats_info', arguments: {} });
    const info = JSON.parse(infoRes.result.content[0].text);
    assert.equal(info.polyId, 'Rhombicuboctahedron');
    assert.equal(info.seats.length, 26);
    assert.equal(info.seats[0].seat, 1);
    assert.equal(info.seats.filter((s) => s.sides === 4).length, 18);
    assert.equal(info.seats.filter((s) => s.sides === 3).length, 8);

    // Connect a mock browser tab on TEST_PORT
    mockTab = new WebSocket(`ws://127.0.0.1:${TEST_PORT}`);
    await new Promise((resolve, reject) => {
      mockTab.once('open', resolve);
      mockTab.once('error', reject);
    });
    mockTab.on('message', (raw) => {
      const msg = JSON.parse(String(raw));
      if (msg.method === 'get_state') {
        mockTab.send(JSON.stringify({ id: msg.id, result: { pieceCount: 26, eyeCount: 0 } }));
      } else if (msg.method === 'swap') {
        mockTab.send(JSON.stringify({ id: msg.id, result: { swapped: [msg.params.a, msg.params.b] } }));
      }
    });

    const stateRes = await rpc('tools/call', { name: 'jeu_get_state', arguments: {} });
    assert.deepEqual(JSON.parse(stateRes.result.content[0].text), { pieceCount: 26, eyeCount: 0 });

    const swapRes = await rpc('tools/call', { name: 'jeu_swap', arguments: { a: 1, b: 2 } });
    assert.deepEqual(JSON.parse(swapRes.result.content[0].text), { swapped: [1, 2] });
  } finally {
    try { mockTab?.close(); } catch { /* ignore */ }
    proc.kill('SIGTERM');
    await new Promise((resolve) => proc.once('exit', resolve));
  }
});
