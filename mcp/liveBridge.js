/**
 * Bridge between the MCP servers and the Polyhedra Studio tabs open in a browser, on ws://127.0.0.1:<port>.
 *
 * Several MCP servers may run at once (one per Claude Code session, one for another agent…), but only one can
 * hold the port. That one is the hub: the tabs connect to it. Any other server connects to the hub as a peer and
 * sends its commands through it. When the hub stops, a peer takes the port over, and the tabs, which try again
 * every few seconds, connect to it.
 *
 * The hub keeps every tab, and talks to the most recent one that is still open.
 *
 * Messages: hub → tab { id, method, params }, tab → hub { id, result | error };
 * A peer connects to <url>/?peer=PEER_HELLO, then sends { relay, method, params, timeoutMs }; hub → peer { relay, result | error }.
 */
import { WebSocket, WebSocketServer } from 'ws';

export const PEER_HELLO = 'polyhedra-mcp-peer';
const HAS_TAB = '__has_tab';

export function createLiveBridge({ port, host = '127.0.0.1', retryMs = 2000, log = () => {} }) {
  const url = `ws://${host}:${port}`;
  const noTab = () =>
    new Error(`Aucun onglet Polyhedra Studio connecté sur ${url}. Ouvre l'application en local (npm run dev → http://localhost:5179) pour utiliser les outils live.`);

  let mode = 'starting'; // 'hub' | 'peer' | 'starting'
  let server = null; // hub: the WebSocket server
  let hub = null; // peer: the connection to the hub
  const tabs = []; // hub: the tabs, oldest first
  const pending = new Map(); // id → { resolve, reject, timer }
  let seq = 1;
  let stopped = false;
  let retryTimer = null;

  const liveTab = () => {
    for (let i = tabs.length - 1; i >= 0; i--) if (tabs[i].readyState === WebSocket.OPEN) return tabs[i];
    return null;
  };

  const settle = (id, msg) => {
    const p = pending.get(id);
    if (!p) return;
    clearTimeout(p.timer);
    pending.delete(id);
    if (msg.error) p.reject(new Error(msg.error));
    else p.resolve(msg.result);
  };

  /** Send a request on a socket; `wrap` shapes the message from its id. */
  const request = (ws, wrap, method, timeoutMs) =>
    new Promise((resolve, reject) => {
      const id = seq++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timeout (${timeoutMs} ms) sur la commande navigateur "${method}".`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify(wrap(id)));
    });

  const askTab = (method, params, timeoutMs) => {
    const tab = liveTab();
    if (!tab) return Promise.reject(noTab());
    return request(tab, (id) => ({ id, method, params }), method, timeoutMs);
  };

  const later = (fn) => {
    clearTimeout(retryTimer);
    if (!stopped) retryTimer = setTimeout(fn, retryMs);
  };

  // ---------- Hub ----------

  const onConnection = (ws, req) => {
    // a peer says so in the address it connects to: it is never taken for a tab, not even for a moment
    const peer = new URL(req.url || '/', url).searchParams.get('peer') === PEER_HELLO;
    if (peer) log('Another MCP server relays through this one.');
    else tabs.push(ws);
    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (peer && msg.relay) {
        const reply = (body) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ relay: msg.relay, ...body }));
        if (msg.method === HAS_TAB) {
          reply({ result: Boolean(liveTab()) });
          return;
        }
        askTab(msg.method, msg.params, msg.timeoutMs || 10000).then(
          (result) => reply({ result }),
          (err) => reply({ error: err.message })
        );
        return;
      }
      if (!peer && msg.id) settle(msg.id, msg);
    });
    ws.on('close', () => {
      const i = tabs.indexOf(ws);
      if (i >= 0) tabs.splice(i, 1);
      if (!peer) log('Browser tab disconnected.');
    });
    ws.on('error', () => {}); // a close follows
  };

  const listen = () => {
    if (stopped) return;
    const wss = new WebSocketServer({ host, port });
    wss.on('listening', () => {
      mode = 'hub';
      server = wss;
      log(`Live browser bridge listening on ${url}.`);
    });
    wss.on('connection', onConnection);
    wss.on('error', (err) => {
      if (server === wss) {
        log(`Bridge error: ${err.message}`);
        return;
      }
      wss.close();
      if (err.code === 'EADDRINUSE') join();
      else {
        log(`Could not open the bridge (${err.code || err.message}); trying again.`);
        later(listen);
      }
    });
  };

  // ---------- Peer ----------

  const join = () => {
    if (stopped) return;
    const ws = new WebSocket(`${url}/?peer=${PEER_HELLO}`);
    ws.on('open', () => {
      mode = 'peer';
      hub = ws;
      log(`Port ${port} is taken by another MCP server: relaying through it.`);
    });
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        if (msg.relay) settle(msg.relay, msg);
      } catch {
        /* not for us */
      }
    });
    ws.on('error', () => {}); // a close follows
    ws.on('close', () => {
      if (hub === ws) {
        hub = null;
        mode = 'starting';
        for (const [id, p] of pending) {
          clearTimeout(p.timer);
          p.reject(new Error('Le serveur MCP qui tenait le pont s’est arrêté ; réessaie dans quelques secondes.'));
          pending.delete(id);
        }
      }
      // the hub has gone, or was not there yet: take the port, or join whoever took it
      later(listen);
    });
  };

  // ---------- API ----------

  /** Ask the tab something: through the hub when this server is a peer. */
  function call(method, params = {}, timeoutMs = 10000) {
    if (mode === 'hub') return askTab(method, params, timeoutMs);
    if (mode === 'peer' && hub?.readyState === WebSocket.OPEN) {
      // a little longer than the hub, which answers with its own timeout
      return request(hub, (id) => ({ relay: id, method, params, timeoutMs }), method, timeoutMs + 2000);
    }
    return Promise.reject(noTab());
  }

  /** Whether a tab can be reached, from this server. */
  async function connected() {
    if (mode === 'hub') return Boolean(liveTab());
    if (mode !== 'peer') return false;
    return call(HAS_TAB, {}, 3000).catch(() => false);
  }

  function stop() {
    stopped = true;
    clearTimeout(retryTimer);
    for (const p of pending.values()) clearTimeout(p.timer);
    pending.clear();
    hub?.terminate();
    for (const ws of server?.clients || []) ws.terminate();
    return new Promise((resolve) => (server ? server.close(() => resolve()) : resolve()));
  }

  listen();
  return { call, connected, stop, get mode() { return mode; }, url };
}
