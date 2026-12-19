/**
 * The tracks of the animated settings, under the time slider of the view: those of what is selected in the visual
 * editor, or of the model. Dragging an end, the bar or a value rewrites the expression in the code (timeTrack.js).
 */
import { formatRandomExpr } from './rng.js';
import { onLangChange, tFieldLabel, tOpLabel, tr } from './i18n.js';
import { sliderControl } from './sliderControl.js';
import { animateSetting, comesBack, fixSetting, hasWindow, moveTrack, readTrack, sampleCurve, setValue, settingGroups, softEnds, toggleReturn, toggleSoft, trackValue, writeTrack } from './timeTrack.js';

const OPEN_KEY = 'polyhedra_studio_tracks_v1';
const NARROW_VIEW = 620; // px
const SMALL = '(max-width: 900px)';
const PLAIN = /^([+-]?(?:\d+\.?\d*|\.\d+))([ea]?)$/;

/** #rrggbb, for a colour input. */
const longHex = (c) => (c.length === 4 ? `#${[...c.slice(1)].map((x) => x + x).join('')}` : c).toLowerCase();

const el = (tag, cls = '', text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};

// « Extrusion (extrude) »: the name is enough here, with its number when the rule has several
// the drawing of an end: straight when it is sharp, flattening when it is soft
const END_SHAPES = { start: ['M2 12L12 2', 'M2 12C8 12 10 7 12 2'], end: ['M2 12L12 2', 'M2 12C4 7 6 2 12 2'] };
const SVG = 'http://www.w3.org/2000/svg';

const opName = ({ op, schema, nth }) => {
  if (op.type === 'shape') return op.name;
  const name = tOpLabel(schema?.labelKey || op.type, schema?.label || op.type).replace(/\s*[(（][a-z_ /]+[)）]$/, '');
  return nth ? `${name} ${nth}` : name;
};

/** The name of a setting: « Extrusion · Hauteur »; without its operation, « Hauteur ». */
export function settingName(row, { withOp = true } = {}) {
  if (row.palette) return `${tr(`Palette ${row.palette}`)} · ${tFieldLabel(row.sub, row.sub)}`;
  if (['anim', 'morph', 'unfold', 'scale', 'camera', 'lights', 'studio', 'background'].includes(row.path[0])) return tr(row.field.label);
  if (row.path[0] === 'materials') return tFieldLabel(row.field.key, row.field.label);
  const key = row.sub ? row.path.find((k, i) => i > 3) : row.field.key;
  const own = row.op.type === 'color' && key === 'value' ? '' : tFieldLabel(key, row.sub ? key : row.field.label || key);
  const sub = row.sub ? (/^\d+$/.test(row.sub) ? row.sub : tFieldLabel(row.sub, row.sub)) : '';
  return [withOp ? opName(row) : '', own, sub].filter(Boolean).join(' · ');
}

/**
 * The list « ⏱ Animate… » of the fixed settings of a selection; null when there is none. onChoose(program, row);
 * `current` gives the program at that moment, whose values may have changed since.
 */
export function animateMenu(program, selection, onChoose, current = () => program) {
  const select = el('select', 'tt-animate');
  select.title = tr('Animer un réglage : il part d’une autre valeur et arrive, à la fin, à celle qu’il a');
  select.add(new Option(tr('⏱ Animer…'), ''));
  let count = 0;
  for (const group of settingGroups(program, selection)) {
    const boxes = new Map();
    for (const row of group.rows) {
      if (!animateSetting(program, row)) continue;
      const title = row.op ? `${selection?.key === group.key ? '' : `${group.label} › `}${opName(row)}` : group.label || tr('Modèle');
      const at = row.op ? row.path[row.path.indexOf('ops') + 1] : '';
      if (!boxes.has(at)) {
        const box = el('optgroup');
        box.label = title;
        boxes.set(at, box);
        select.append(box);
      }
      const option = new Option(row.op ? settingName(row, { withOp: false }) || opName(row) : settingName(row), row.id);
      boxes.get(at).append(option);
      count++;
    }
  }
  if (!count) return null;
  select.addEventListener('change', () => {
    const now = current();
    const row = settingGroups(now, selection).flatMap((g) => g.rows).find((r) => r.id === select.value);
    select.value = '';
    const animated = row && animateSetting(now, row);
    if (animated) onChoose(animated, row);
  });
  return select;
}

export class TimeTracks {
  /**
   * @param {HTMLElement} bar the time bar: the tracks go under its slider
   * @param {{ steps: () => number, onEdit: Function, onPick: Function, check: Function }} host
   *   steps: the images of the film, less one; onEdit(program, { commit, time, animated }): the program changed, `time`
   *   being the moment to look at; onPick(key): select this shape or material; check(program): throws when it is not valid
   */
  constructor(bar, host) {
    this.bar = bar;
    this.host = host;
    this.program = null;
    this.selection = null;
    this.rows = new Map();
    this.shape = '';
    this.dragging = false;
    this.pressed = false;
    window.addEventListener('pointerdown', () => { this.pressed = true; }, true);
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { this.pressed = false; }, true);
    this.list = el('div', 'tt-list');
    this.foot = el('div', 'tt-foot');
    this.panel = el('div', 'time-tracks');
    this.panel.append(this.list, this.foot);
    this.toggle = el('button', 'btn small time-tracks-toggle');
    this.toggle.type = 'button';
    this.toggle.id = 'time-tracks-toggle';
    this.toggle.addEventListener('click', () => this.setOpen(!this.open, true));
    bar.querySelector('.time-row').append(this.toggle);
    bar.append(this.panel);
    // the Undo notice of the view stays above the bar, which is laid out for the width of the view
    const view = bar.parentElement;
    const sizes = new ResizeObserver(() => {
      view.style.setProperty('--time-bar-height', `${bar.offsetHeight}px`);
      bar.classList.toggle('is-narrow', view.clientWidth < NARROW_VIEW);
    });
    sizes.observe(bar);
    sizes.observe(view);
    let kept = null;
    try { kept = localStorage.getItem(OPEN_KEY); } catch { /* no storage */ }
    this.setOpen(kept ? kept === 'open' : !window.matchMedia?.(SMALL).matches);
    onLangChange(() => {
      this.shape = '';
      this.setOpen(this.open);
      if (this.program) this.update(this.program, this.selection);
    });
  }

  setOpen(open, keep = false) {
    this.open = open;
    this.bar.classList.toggle('is-open', open);
    this.toggle.textContent = `${open ? '▾' : '▴'} ${tr('Pistes')}`;
    this.toggle.setAttribute('aria-expanded', String(open));
    this.toggle.title = open ? tr('Replier les pistes des réglages animés') : tr('Montrer les pistes des réglages animés de la sélection, ou du modèle');
    if (keep) try { localStorage.setItem(OPEN_KEY, open ? 'open' : 'closed'); } catch { /* no storage */ }
  }

  setTime(t) {
    this.panel.style.setProperty('--t', String(t));
  }

  /** Show the tracks of this selection; the rows stay the same elements as long as they are the same settings. */
  update(program, selection) {
    if (this.dragging) return; // what is being dragged is ahead of the model
    this.program = program;
    this.selection = selection && { key: selection.key, op: selection.op ?? null };
    const groups = settingGroups(program, this.selection).map((g) => ({ ...g, rows: g.rows.filter((r) => r.animated) }));
    const shown = groups.filter((g, i) => i === 0 || g.rows.length);
    // the tracks of the model are elsewhere: say so
    const here = new Set(shown.flatMap((g) => g.rows.map((r) => r.id)));
    const elsewhere = this.selection ? settingGroups(program, null).flatMap((g) => g.rows).filter((r) => r.animated && !here.has(r.id)).length : 0;
    const shape = JSON.stringify([this.selection, elsewhere, shown.map((g) => [g.key, g.label, g.shared, g.rows.map((r) => {
      const { form, factor, from } = readTrack(r.value);
      return [r.id, softEnds({ form }) ? 'move' : form, Boolean(factor), String(from).startsWith('#')];
    })])]);
    if (shape !== this.shape) {
      this.shape = shape;
      this._build(shown, elsewhere);
    }
    for (const g of shown) for (const r of g.rows) this.rows.get(r.id).refresh(r);
    this._foot();
  }

  /** Open the tracks and point at one of them. */
  reveal(id) {
    this.setOpen(true, true);
    if (!this.rows.has(id) && this.selection && settingGroups(this.program, null).some((g) => g.rows.some((r) => r.id === id))) {
      // a track of the model, while a rule is selected
      this.host.onPick(null);
      this.update(this.program, null);
    }
    const line = this.rows.get(id)?.line;
    if (!line) return;
    line.scrollIntoView({ block: 'nearest' });
    line.classList.remove('is-pointed');
    void line.offsetWidth; // starts the animation again
    line.classList.add('is-pointed');
  }

  _foot() {
    const menu = animateMenu(this.program, this.selection, (program, row) => this.host.onEdit(program, { commit: true, animated: row.id }), () => this.program);
    // the same list stays: it may be open
    if (menu?.innerHTML !== this.foot.firstChild?.innerHTML) this.foot.replaceChildren(...(menu ? [menu] : []));
  }

  _build(groups, elsewhere = 0) {
    this.rows.clear();
    this.list.replaceChildren();
    for (const [i, g] of groups.entries()) {
      if (g.kind !== 'model') {
        const head = el('div', 'tt-group');
        const isOther = i > 0;
        const name = el(isOther ? 'button' : 'span', 'tt-group-name', g.label);
        if (isOther) {
          name.type = 'button';
          name.title = tr('Choisir pour la régler');
          name.addEventListener('click', () => this.host.onPick(g.key));
        } else if (g.kind === 'face') {
          name.title = tr('Les pistes règlent toutes les faces de la règle. Pour une seule face, il lui faut sa propre règle : face(n: 5).');
        }
        head.append(name);
        if (g.shared > 1) {
          const shared = el('span', 'tt-shared', tr(`partagée : ${g.shared} règles`));
          shared.title = tr('La changer change aussi les autres règles qui l’emploient');
          head.append(shared);
        }
        this.list.append(head);
      }
      for (const r of g.rows) this.list.append(this._line(r));
    }
    if (!this.rows.size) this.list.append(el('p', 'tt-empty', this.selection ? tr('Rien n’est animé dans cette sélection.') : tr('Le modèle lui-même n’est pas animé ; choisis une règle pour voir ses pistes.')));
    if (elsewhere) {
      const go = el('button', 'tt-group-name tt-model', tr(`Voir les pistes du modèle (${elsewhere})`));
      go.type = 'button';
      go.title = tr('Le morphisme, le dépliage, la caméra, les lumières, le lieu… : ce qui n’appartient pas à une règle');
      go.addEventListener('click', () => this.host.onPick(null));
      this.list.append(go);
    }
  }

  /** The program with this track in place of the setting's value. Throws when a text typed is not a value. */
  _with(row, track) {
    const value = trackValue(track);
    const [a, b] = [sampleCurve(value, { n: 1 }), sampleCurve(row.value, { n: 1 })];
    if (typeof a[0] !== typeof b[0]) throw new Error(writeTrack(track));
    const program = setValue(this.program, row.path, value);
    this.host.check?.(program);
    return { program, value };
  }

  _line(first) {
    let row = first;
    let track = readTrack(row.value);
    const name = settingName(row);
    const line = el('div', `tt-line is-${track.form}`);
    line.dataset.track = row.id;
    const label = el('span', 'tt-name');
    label.title = name;
    // the operation gives up its room first
    const own = row.op ? settingName(row, { withOp: false }) : '';
    if (own) label.append(el('span', 'tt-op', opName({ ...row, nth: 0 })), ...(row.nth ? [el('span', 'tt-nth', String(row.nth))] : []), el('span', 'tt-own', own));
    else label.append(el('span', '', name));
    const lane = el('div', 'tt-lane');
    const bar = el('div', 'tt-bar');
    const ends = el('span', 'tt-ends');
    const off = el('button', 've-icon-btn tt-off', '✕');
    off.type = 'button';
    off.title = tr('Retirer l’animation : le réglage garde sa valeur de la fin');
    off.addEventListener('click', () => this.host.onEdit(fixSetting(this.program, row), { commit: true }));
    lane.append(bar);
    const main = el('div', 'tt-main');
    main.append(label, lane, ends, off);
    line.append(main);

    const isColor = typeof sampleCurve(row.value, { n: 1 })[0] === 'string';
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'tt-curve');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    const path = document.createElementNS(SVG, 'path');
    svg.append(path);
    if (!isColor) lane.append(svg);

    const apply = (next, { commit, time }) => {
      const { program, value } = this._with(row, next);
      this.program = program;
      track = next;
      row = { ...row, value };
      draw();
      this.host.onEdit(program, { commit, time });
    };

    // the two ends of the track, and the bar between them
    const handles = {};
    const movable = hasWindow(track);
    if (movable) {
      for (const [part, text] of [['both', tr('Glisser : décaler l’animation')], ['start', tr('Début : glisser pour le déplacer')], ['end', tr('Fin : glisser pour la déplacer')]]) {
        const handle = part === 'both' ? bar : el('span', `tt-handle is-${part}`);
        handles[part] = handle;
        handle.tabIndex = 0;
        handle.setAttribute('role', 'slider');
        handle.setAttribute('aria-label', `${name} — ${text}`);
        handle.setAttribute('aria-valuemin', '0');
        handle.setAttribute('aria-valuemax', '1');
        handle.title = text;
        if (part !== 'both') lane.append(handle);
        const timeOf = (tk) => (part === 'both' ? undefined : tk[part]);
        handle.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          handle.focus({ preventScroll: true });
          const from = { x: e.clientX, track, width: lane.clientWidth || 1 };
          let moved = false;
          this.dragging = true;
          handle.setPointerCapture(e.pointerId);
          const move = (ev) => {
            const next = moveTrack(from.track, part, (ev.clientX - from.x) / from.width, this.host.steps());
            if (writeTrack(next) === writeTrack(track)) return;
            moved = true;
            apply(next, { commit: false, time: timeOf(next) });
          };
          const stop = () => {
            handle.removeEventListener('pointermove', move);
            this.dragging = false;
            if (moved) apply(track, { commit: true, time: timeOf(track) });
          };
          handle.addEventListener('pointermove', move);
          handle.addEventListener('lostpointercapture', stop, { once: true });
        });
        handle.addEventListener('keydown', (e) => {
          const dir = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
          if (!dir) return;
          e.preventDefault();
          const next = moveTrack(track, part, (dir * (e.shiftKey ? 10 : 1)) / this.host.steps(), this.host.steps());
          if (writeTrack(next) !== writeTrack(track)) apply(next, { commit: true, time: timeOf(next) });
        });
      }
    }

    // a soft or a sharp end, as Blender's Ease In and Ease Out
    const softs = {};
    const softButton = (part) => {
      const btn = el('button', 'tt-soft');
      btn.type = 'button';
      const svg2 = document.createElementNS(SVG, 'svg');
      svg2.setAttribute('viewBox', '0 0 14 14');
      const shape = document.createElementNS(SVG, 'path');
      svg2.append(shape);
      btn.append(svg2);
      btn.addEventListener('click', () => apply(toggleSoft(track, part), { commit: true }));
      softs[part] = () => {
        const soft = softEnds(track)[part];
        shape.setAttribute('d', END_SHAPES[part][soft ? 1 : 0]);
        btn.setAttribute('aria-pressed', String(soft));
        btn.title = part === 'start'
          ? (soft ? tr('Départ en douceur (Ease In). Cliquer : départ net') : tr('Départ net. Cliquer : départ en douceur (Ease In)'))
          : (soft ? tr('Arrivée en douceur (Ease Out). Cliquer : arrivée nette') : tr('Arrivée nette. Cliquer : arrivée en douceur (Ease Out)'));
        btn.setAttribute('aria-label', `${name} — ${btn.title}`);
      };
      return btn;
    };

    // the values: from → to, of what; or the code
    const inputs = [];
    if (track.form === 'other') {
      ends.append(el('span', 'tt-code', tr('se change dans le code')));
      ends.title = track.src;
    } else {
      const add = (key, title, time) => {
        const input = this._valueInput({
          get: () => track[key], set: (text, commit) => apply({ ...track, [key]: key === 'turns' ? Number(text) : text }, { commit, time: time() }),
          isColor: isColor && key !== 'turns' && key !== 'factor', percent: () => Boolean(track.factor) && (key === 'from' || key === 'to'),
          field: key === 'turns' ? { min: 1, max: 12, step: 1 } : key === 'factor' ? { ...row.field } : row.field, line, title,
        });
        inputs.push(input);
        return input.el;
      };
      const swap = el('button', 'tt-swap', '→');
      swap.type = 'button';
      swap.title = tr('Inverser : échanger la valeur du début et l’autre');
      swap.setAttribute('aria-label', `${name} — ${swap.title}`);
      swap.addEventListener('click', () => apply({ ...track, from: track.to, to: track.from }, { commit: true }));
      const back = el('button', 'tt-back', '⇄');
      back.type = 'button';
      back.setAttribute('aria-pressed', String(comesBack(track)));
      back.title = comesBack(track) ? tr('Aller-retour. Cliquer : aller simple') : tr('Aller simple. Cliquer : aller-retour, sur toute l’animation');
      back.setAttribute('aria-label', `${name} — ${back.title}`);
      // another kind of track: its line is built again
      back.addEventListener('click', () => this.host.onEdit(this._with(row, toggleReturn(track)).program, { commit: true }));
      ends.append(...(movable ? [softButton('start')] : []), add('from', tr('Valeur au début'), () => track.start ?? 0), swap,
        add('to', comesBack(track) ? tr('Valeur à mi-chemin') : tr('Valeur à la fin'), () => track.end ?? 0.5), ...(movable ? [softButton('end')] : []), back);
      if (track.factor) ends.append(el('span', 'tt-arrow', '×'), add('factor', tr('La valeur dont les deux pourcentages sont une part'), () => track.end));
      if (track.form === 'wave') ends.append(el('span', 'tt-arrow', '↻'), add('turns', tr('Nombre d’allers-retours'), () => undefined));
    }

    const draw = () => {
      const whole = row.field?.step >= 1 && !row.sub && row.op !== undefined && Number.isInteger(row.field.min) && row.field.min >= 1;
      const values = sampleCurve(row.value, { whole });
      const place = (node, side, t) => node.style.setProperty(side, `${Math.max(0, Math.min(1, t)) * 100}%`);
      const [start, end] = movable ? [track.start, track.end] : [0, 1];
      place(bar, 'left', start);
      place(bar, 'right', 1 - Math.min(1, end));
      for (const [part, at] of [['start', start], ['end', end], ['both', start]]) {
        if (!handles[part]) continue;
        if (part !== 'both') place(handles[part], 'left', at);
        handles[part].setAttribute('aria-valuenow', String(Number(at.toFixed(3))));
      }
      if (isColor) {
        lane.style.background = `linear-gradient(to right, ${values.filter((_, i) => i % 4 === 0).join(', ')})`;
      } else {
        const [lo, hi] = [Math.min(...values), Math.max(...values)];
        const y = (v) => (hi > lo ? 90 - ((v - lo) / (hi - lo)) * 80 : 50).toFixed(2);
        const n = values.length - 1;
        path.setAttribute('d', values.map((v, i) => `${i ? (whole ? `H${((i / n) * 100).toFixed(2)}V${y(v)}` : `L${((i / n) * 100).toFixed(2)} ${y(v)}`) : `M0 ${y(v)}`}`).join(''));
        const gap = values.at(-1) - values[0];
        lane.title = track.form === 'other' ? track.src : `${writeTrack(track)}\n${tr('Écart :')} ${gap > 0 ? '+' : ''}${formatRandomExpr(gap)}${row.value.unit || ''}`;
      }
      for (const input of inputs) input.sync();
      for (const show of Object.values(softs)) show();
    };

    this.rows.set(row.id, {
      line,
      refresh: (next) => {
        row = next;
        track = readTrack(row.value);
        draw();
      },
    });
    return line;
  }

  /** One end of a track: a colour, or a text (0.1e, 60, rand(1, 2)) with, when it is a plain number, its slider. */
  _valueInput({ get, set, isColor, percent, field, line, title }) {
    const input = el('input', isColor ? 'tt-color' : 'tt-value');
    input.type = isColor ? 'color' : 'text';
    input.title = title;
    input.spellcheck = false;
    input.setAttribute('aria-label', title);
    if (isColor) {
      input.addEventListener('input', () => set(input.value, false));
      input.addEventListener('change', () => set(input.value, true));
      return { el: input, sync: () => { if (input.value !== longHex(get())) input.value = longHex(get()); } };
    }
    const asPercent = () => percent() && PLAIN.test(get());
    const show = () => (asPercent() ? `${Number((Number(get()) * 100).toFixed(2))} %` : String(get()));
    const read = (text) => {
      const clean = text.trim().replace(/(\d),(\d+)(?![^(]*\))/g, '$1.$2');
      const pct = clean.match(/^([+-]?[\d.]+)\s*%$/);
      return pct ? String(Number((Number(pct[1]) / 100).toFixed(6))) : clean;
    };
    let slider = null;
    const sync = () => {
      if (document.activeElement !== input) input.value = show();
      input.size = Math.max(3, Math.min(16, show().length));
      if (slider) slider.sync();
    };
    const commit = () => {
      if (input.value.trim() === show()) return;
      try {
        if (!input.value.trim()) throw new Error('');
        set(read(input.value), true);
        input.classList.remove('is-wrong');
      } catch {
        input.classList.add('is-wrong');
        setTimeout(() => input.classList.remove('is-wrong'), 1200);
      }
      input.value = show();
    };
    input.addEventListener('focus', () => {
      input.select();
      if (slider || !PLAIN.test(String(get()))) return;
      slider = this._slider({ get, set, field, asPercent, onMove: () => { input.value = show(); } });
      line.querySelector('.tt-slider')?.remove();
      line.append(slider.el);
      slider.el.scrollIntoView({ block: 'nearest' });
      const leave = (e) => {
        // a press on the slider keeps it; so does the other end, which puts its own
        if (slider && (slider.el.contains(e.relatedTarget) || (slider.held && !e.relatedTarget))) return;
        if (e.relatedTarget === input) return;
        line.removeEventListener('focusout', leave);
        const old = slider;
        slider = null;
        // after the click that takes the focus away: the bar is held by its bottom, and what is pressed would move
        if (this.pressed) window.addEventListener('pointerup', () => setTimeout(() => old?.el.remove()), { once: true });
        else old?.el.remove();
      };
      line.addEventListener('focusout', leave);
    });
    input.addEventListener('blur', commit);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        commit();
        input.select();
      } else if (e.key === 'Escape') {
        input.value = show();
        input.blur();
      }
    });
    return { el: input, sync };
  }

  _slider({ get, set, field, asPercent, onMove }) {
    const [, text, unit] = String(get()).match(PLAIN);
    const now = Number(text);
    const range = el('input', 've-range');
    range.type = 'range';
    const [min, max, step] = asPercent() ? [0, 1.5, 0.01] : unit ? [Math.min(-0.5, now), Math.max(1, now * 2), 0.005] : [field.min ?? 0, field.max ?? 1, field.step ?? 0.01];
    range.min = String(Math.min(min, now));
    range.max = String(Math.max(max, now));
    range.step = String(step);
    range.value = String(now);
    const control = sliderControl(range);
    const box = el('div', 'tt-slider');
    box.append(control.el);
    const self = { el: box, held: false };
    box.addEventListener('pointerdown', () => {
      self.held = true;
      window.addEventListener('pointerup', () => { self.held = false; }, { once: true });
    });
    const send = (commit) => {
      const before = get();
      try {
        set(`${Number(Number(range.value).toFixed(4))}${unit}`, commit);
      } catch {
        range.value = String(Number(String(before).match(PLAIN)?.[1] ?? now));
      }
      onMove();
    };
    range.addEventListener('input', () => send(false));
    range.addEventListener('change', () => send(true));
    self.sync = () => {
      const m = String(get()).match(PLAIN);
      if (!m || document.activeElement === range) return;
      range.value = m[1];
      control.sync();
    };
    return self;
  }
}
