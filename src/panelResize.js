/**
 * Handles between the 3D view and the side panels: drag, arrow keys, double click for the usual width.
 * The widths are custom properties of the workspace (see .workspace in style.css) and are kept in the browser.
 */
const KEY = 'polyhedra_studio_panel_widths_v1';
const MIN = 220;
const MIN_VIEW = 260;

export function initPanelResize(workspace) {
  let widths = {};
  try {
    widths = JSON.parse(localStorage.getItem(KEY)) || {};
  } catch { /* unreadable: usual widths */ }
  const apply = () => {
    for (const side of ['left', 'code', 'right']) {
      if (widths[side] > 0) workspace.style.setProperty(`--user-${side}`, `${widths[side]}px`);
      else workspace.style.removeProperty(`--user-${side}`);
    }
  };
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(widths)); } catch { /* ignore */ }
  };
  apply();

  for (const handle of workspace.querySelectorAll('.panel-handle')) {
    const side = handle.dataset.panel;
    const panel = workspace.querySelector(`.sidebar-${side}`);
    const view = workspace.querySelector('.viewport-wrap');
    const outwards = side === 'left' ? 1 : -1;
    const resize = (from, by, room) => {
      widths[side] = Math.round(Math.max(MIN, Math.min(from + Math.max(0, room), from + by * outwards)));
      apply();
    };
    const roomNow = () => view.offsetWidth - MIN_VIEW;

    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      handle.focus();
      handle.setPointerCapture(e.pointerId);
      handle.classList.add('is-dragging');
      const from = panel.offsetWidth;
      const room = roomNow();
      const move = (m) => resize(from, m.clientX - e.clientX, room);
      const end = () => {
        handle.removeEventListener('pointermove', move);
        handle.classList.remove('is-dragging');
        save();
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('lostpointercapture', end, { once: true });
    });
    handle.addEventListener('keydown', (e) => {
      const by = { ArrowLeft: -20, ArrowRight: 20 }[e.key];
      if (!by) return;
      e.preventDefault();
      resize(panel.offsetWidth, by, roomNow());
      save();
    });
    handle.addEventListener('dblclick', () => {
      delete widths[side];
      apply();
      save();
    });
  }
}
