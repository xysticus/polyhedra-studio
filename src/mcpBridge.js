/**
 * Optional local WebSocket bridge connecting a running Polyhedra Studio browser tab
 * (localhost only) to the local MCP server (ws://127.0.0.1:5180).
 * Completely inactive on remote/production hosts (GitHub Pages, etc.).
 */

const DEFAULT_WS_URL = 'ws://127.0.0.1:5180';

export function initMcpBridge(handlers, { url = DEFAULT_WS_URL } = {}) {
  if (typeof window === 'undefined') return;
  const host = window.location.hostname;
  if (host !== 'localhost' && host !== '127.0.0.1') return;

  let ws = null;
  let retryTimer = null;

  const scheduleReconnect = () => {
    if (retryTimer) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      connect();
    }, 4000);
  };

  const connect = () => {
    try {
      ws = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }

    ws.addEventListener('message', async (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      const { id, method, params } = msg;
      if (!id || !method) return;

      try {
        const fn = handlers[method];
        if (!fn) throw new Error(`Méthode bridge inconnue : "${method}"`);
        const result = await fn(params || {});
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ id, result }));
        }
      } catch (err) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ id, error: err?.message || String(err) }));
        }
      }
    });

    ws.addEventListener('close', () => {
      ws = null;
      scheduleReconnect();
    });

    ws.addEventListener('error', () => {
      try { ws?.close(); } catch { /* ignore */ }
    });
  };

  connect();
}
