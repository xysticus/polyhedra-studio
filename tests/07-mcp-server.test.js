import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ROOT_DIR } from './helpers.js';

const TEST_WS_PORT = 5197;

async function withMcpClient(fn) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(ROOT_DIR, 'mcp', 'server.js')],
    env: { ...process.env, POLYHEDRA_MCP_WS_PORT: String(TEST_WS_PORT) },
    stderr: 'pipe',
  });
  const client = new Client({ name: 'polyhedra-test-client', version: '1.0.0' });
  await client.connect(transport);
  try {
    await fn(client);
  } finally {
    await client.close();
  }
}

test('7.1 MCP server registers all 11 expected tools', async () => {
  await withMcpClient(async (client) => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    assert.deepEqual(names, [
      'export_stl',
      'get_polyhedron_topology',
      'hedra_syntax_guide',
      'live_export_glb',
      'live_list_models',
      'live_screenshot',
      'live_set_hedra',
      'live_set_view',
      'live_status',
      'search_polyhedra',
      'validate_hedra',
    ]);
  });
});

test('7.2 MCP headless tools: hedra_syntax_guide, search_polyhedra, get_polyhedron_topology', async () => {
  await withMcpClient(async (client) => {
    const guide = await client.callTool({ name: 'hedra_syntax_guide', arguments: {} });
    assert.match(guide.content[0].text, /POLYHEDRA::base/);

    const search = await client.callTool({
      name: 'search_polyhedra',
      arguments: { query: 'cube', category: 'Platonic' },
    });
    const searchJson = JSON.parse(search.content[0].text);
    assert.equal(searchJson.totalMatches, 1);
    assert.equal(searchJson.results[0].id, 'Cube');

    const topo = await client.callTool({
      name: 'get_polyhedron_topology',
      arguments: { name: 'TruncatedIcosahedron' },
    });
    const topoJson = JSON.parse(topo.content[0].text);
    assert.equal(topoJson.vertexCount, 60);
    assert.equal(topoJson.edgeCount, 90);
    assert.equal(topoJson.faceCount, 32);
    assert.equal(topoJson.faces, undefined, 'the faces only when asked');

    // the faces, numbered as face(…, n: …) numbers them, filtered by kind
    const pentagons = JSON.parse((await client.callTool({
      name: 'get_polyhedron_topology',
      arguments: { name: 'TruncatedIcosahedron', faces: true, kind: '5' },
    })).content[0].text).faces;
    assert.equal(pentagons.length, 12);
    for (const f of pentagons) {
      assert.equal(f.kind, 5);
      assert.ok(f.n >= 1 && f.n <= 32);
      assert.ok(Math.abs(Math.hypot(...f.normal) - 1) < 0.01);
    }

    // with the code, as in its scene: a cube stood on a face has one face right on top
    const stood = JSON.parse((await client.callTool({
      name: 'get_polyhedron_topology',
      arguments: { code: 'POLYHEDRA::base = Cube\nPOLYHEDRA::stand = face\nface(*) { color(#888888) }', faces: true },
    })).content[0].text);
    assert.equal(stood.faces.length, 6);
    const top = stood.faces.reduce((a, b) => (b.normal[1] > a.normal[1] ? b : a));
    assert.deepEqual(top.normal, [0, 1, 0]);
    assert.ok(top.centre[1] > 0);
  });
});

test('7.3 MCP headless tools: validate_hedra & export_stl write valid watertight binary STL', async () => {
  const outPath = path.join(os.tmpdir(), `polyhedra_mcp_test_${Date.now()}.stl`);
  const code = `
    POLYHEDRA::base = Cube
    STL::size = 60
    face(4) { color(#38bdf8) }
  `;
  try {
    await withMcpClient(async (client) => {
      const val = await client.callTool({
        name: 'validate_hedra',
        arguments: { code, pose: 'resting' },
      });
      const valJson = JSON.parse(val.content[0].text);
      assert.equal(valJson.ok, true);
      assert.equal(valJson.isManifold, true);
      assert.equal(valJson.pose.mode, 'resting');
      assert.ok(valJson.pose.supportCount >= 3, `Expected >= 3 support points, got ${valJson.pose.supportCount}`);

      const exp = await client.callTool({
        name: 'export_stl',
        arguments: { code, outputPath: outPath, pose: 'free' },
      });
      const expJson = JSON.parse(exp.content[0].text);
      assert.equal(expJson.ok, true);
      assert.ok(fs.existsSync(outPath), 'Exported STL file must exist on disk');
      const raw = fs.readFileSync(outPath);
      assert.equal(raw.byteLength, 84 + expJson.numTriangles * 50);
    });
  } finally {
    if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
  }
});

test('7.4 MCP live WebSocket bridge: disconnected fallback, RPC round-trip & disconnect cleanup', async () => {
  await withMcpClient(async (client) => {
    // 1. Disconnected state
    const disc = await client.callTool({ name: 'live_status', arguments: {} });
    const discJson = JSON.parse(disc.content[0].text);
    assert.equal(discJson.connected, false);

    // 2. Connect mock browser tab over WebSocket
    const TINY_PNG_B64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const ws = new WebSocket(`ws://127.0.0.1:${TEST_WS_PORT}`);
    await new Promise((resolve, reject) => {
      ws.once('open', resolve);
      ws.once('error', reject);
    });

    ws.on('message', (raw) => {
      const msg = JSON.parse(String(raw));
      if (msg.method === 'get_state') {
        ws.send(JSON.stringify({ id: msg.id, result: { base: 'Cube', poseMode: 'free', documentName: 'Test' } }));
      } else if (msg.method === 'list_models') {
        ws.send(JSON.stringify({ id: msg.id, result: [{ name: 'Forêt', code: 'POLYHEDRA::base = Cube', updatedAt: 1 }] }));
      } else if (msg.method === 'set_hedra') {
        ws.send(JSON.stringify({ id: msg.id, result: { ok: true, base: 'Dodecahedron' } }));
      } else if (msg.method === 'set_view') {
        // the camera as asked: position, target and up must reach the tab
        const { position, target, up } = msg.params || {};
        ws.send(JSON.stringify({ id: msg.id, result: { ok: true, camera: { position, target, up } } }));
      } else if (msg.method === 'screenshot') {
        ws.send(JSON.stringify({ id: msg.id, result: { base64: TINY_PNG_B64, width: 1, height: 1, base: 'Cube' } }));
      } else if (msg.method === 'export_glb') {
        const glb = Buffer.from('glTF fake');
        const result = { filename: 'Cube_pose.glb', diameterMM: 80, theme: 'light', bytes: glb.length, base64: glb.toString('base64') };
        ws.send(JSON.stringify({ id: msg.id, result }));
      }
    });

    try {
      const st = await client.callTool({ name: 'live_status', arguments: {} });
      const stJson = JSON.parse(st.content[0].text);
      assert.equal(stJson.connected, true);
      assert.equal(stJson.base, 'Cube');

      const sh = await client.callTool({
        name: 'live_set_hedra',
        arguments: { code: 'POLYHEDRA::base = Dodecahedron\nface(5) { color(#fff) }' },
      });
      assert.equal(JSON.parse(sh.content[0].text).ok, true);

      const lm = JSON.parse((await client.callTool({ name: 'live_list_models', arguments: {} })).content[0].text);
      assert.equal(lm.count, 1);
      assert.equal(lm.models[0].name, 'Forêt');

      const sv = await client.callTool({
        name: 'live_set_view',
        arguments: { azimuth: 30, elevation: 25, pose: 'resting' },
      });
      assert.equal(JSON.parse(sv.content[0].text).ok, true);
      const exact = { position: [2.7, 2.6, 3.5], target: [0.06, 0.19, -0.12], up: [-0.39, 0.92, 0.03] };
      const svExact = await client.callTool({ name: 'live_set_view', arguments: exact });
      assert.deepEqual(JSON.parse(svExact.content[0].text).camera, exact);

      const sc = await client.callTool({ name: 'live_screenshot', arguments: {} });
      assert.equal(sc.content[0].type, 'image');
      assert.equal(sc.content[0].mimeType, 'image/png');
      assert.equal(sc.content[0].data, TINY_PNG_B64);

      // a folder: the file takes the studio's name
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hedra-glb-'));
      try {
        const ex = await client.callTool({ name: 'live_export_glb', arguments: { outputPath: dir } });
        const exJson = JSON.parse(ex.content[0].text);
        assert.equal(exJson.outputPath, path.join(dir, 'Cube_pose.glb'));
        assert.equal(exJson.theme, 'light');
        assert.equal(fs.readFileSync(exJson.outputPath, 'utf8'), 'glTF fake');
        const named = await client.callTool({ name: 'live_export_glb', arguments: { outputPath: path.join(dir, 'a', 'Mine.glb') } });
        assert.ok(fs.existsSync(JSON.parse(named.content[0].text).outputPath));
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    } finally {
      ws.close();
      await new Promise((r) => setTimeout(r, 50));
    }

    // 3. Disconnected again after close
    const disc2 = await client.callTool({ name: 'live_status', arguments: {} });
    assert.equal(JSON.parse(disc2.content[0].text).connected, false);
  });
});

test('7.9 MCP: svg motifs are read from svgDir, and an unknown motif is an error instead of a silent rosette', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hedra-mcp-svg-'));
  fs.writeFileSync(path.join(dir, 'tri_mcp.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0L9 0L0 9Z"/></svg>');
  const code = 'POLYHEDRA::base = Cube\nface(4) { engrave(motif: svg:tri_mcp) }';
  try {
    await withMcpClient(async (client) => {
      const ko = await client.callTool({ name: 'validate_hedra', arguments: { code } });
      assert.equal(ko.isError, true);
      assert.match(ko.content[0].text, /svg:tri_mcp/);
      const ok = await client.callTool({ name: 'validate_hedra', arguments: { code, svgDir: dir } });
      assert.ok(!ok.isError, ok.content[0].text);
      assert.equal(JSON.parse(ok.content[0].text).isManifold, true);
    });
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});
