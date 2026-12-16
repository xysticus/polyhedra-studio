/**
 * A slider with arrows on both sides (one step; Shift: ten steps; held down: repeats), and, for a slider of
 * whole numbers with few values, a dot under each value: a click there sets it, where dragging would skip.
 * The value still goes through the slider's own "input" and "change" events.
 */
import { tr } from './i18n.js';

const MAX_DOTS = 41; // more values than that are a drag, not a choice
const MIN_GAP_PX = 7; // narrower than that, the dots are hidden
const REPEAT_DELAY = 400;
const REPEAT_EVERY = 70;

const decimalsOf = (step) => {
  const s = String(step);
  return s.includes('e-') ? Number(s.split('e-')[1]) : (s.split('.')[1] || '').length;
};

/** The values the dots stand for, or null when the slider is not one of whole numbers with few values. */
export function dotValues(min, max, step) {
  if (!(step >= 1) || !Number.isInteger(step) || !Number.isInteger(min) || !(max > min)) return null;
  const count = Math.floor((max - min) / step) + 1;
  if (count > MAX_DOTS) return null;
  return Array.from({ length: count }, (_, i) => min + i * step);
}

/** The next value, `dir` steps away (negative: down), kept on the steps and within the slider. */
export function stepValue(value, dir, { min, max, step }) {
  const k = Math.round((value - min) / step) + dir;
  const next = Math.min(max, Math.max(min, min + k * step));
  return Number(next.toFixed(decimalsOf(step)));
}

/**
 * Wrap a range input. Returns { el, sync }: put `el` where the input was meant to go, and call sync() after
 * setting the input's value, min or max from code (the dots follow them).
 */
export function sliderControl(range) {
  const el = document.createElement('div');
  el.className = 've-slider';
  const track = document.createElement('div');
  track.className = 've-slider-track';
  const dots = document.createElement('div');
  dots.className = 've-slider-dots';

  const bounds = () => ({ min: Number(range.min), max: Number(range.max), step: Number(range.step) || 1 });
  const setTo = (value) => {
    if (String(value) === range.value) return;
    range.value = String(value);
    range.dispatchEvent(new Event('input', { bubbles: true }));
    range.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const arrow = (dir) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ve-slider-arrow ${dir < 0 ? 'is-down' : 'is-up'}`;
    btn.textContent = dir < 0 ? '‹' : '›';
    btn.tabIndex = -1; // the slider itself takes the arrow keys
    btn.title = dir < 0 ? tr('Diminuer d’un cran (Maj : 10 crans ; maintenir : répéter)') : tr('Augmenter d’un cran (Maj : 10 crans ; maintenir : répéter)');
    let timer = null;
    const stop = () => {
      clearTimeout(timer);
      timer = null;
    };
    const once = (e) => setTo(stepValue(Number(range.value), dir * (e.shiftKey ? 10 : 1), bounds()));
    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      once(e);
      const again = () => {
        once(e);
        timer = setTimeout(again, REPEAT_EVERY);
      };
      timer = setTimeout(again, REPEAT_DELAY);
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(type, stop);
    // the keyboard (Enter, Space) still works
    btn.addEventListener('click', (e) => {
      if (e.detail === 0) once(e);
    });
    return btn;
  };

  let shown = '';
  const sync = () => {
    const { min, max, step } = bounds();
    const values = dotValues(min, max, step);
    const key = values ? `${min} ${max} ${step}` : '';
    if (key !== shown) {
      shown = key;
      dots.replaceChildren();
      el.classList.toggle('has-dots', Boolean(values));
      for (const v of values || []) {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.tabIndex = -1;
        dot.className = 've-slider-dot';
        dot.dataset.value = String(v);
        dot.title = String(v);
        dot.style.setProperty('--at', String((v - min) / (max - min)));
        dot.addEventListener('pointerdown', (e) => e.preventDefault()); // no focus ring after a click
        dot.addEventListener('click', () => setTo(v));
        dots.appendChild(dot);
      }
      checkRoom();
    }
    const cur = Number(range.value);
    for (const dot of dots.children) dot.classList.toggle('is-on', Number(dot.dataset.value) === cur);
  };

  const checkRoom = () => {
    const n = dots.children.length;
    const width = dots.clientWidth;
    el.classList.toggle('is-crowded', n > 1 && width > 0 && width / (n - 1) < MIN_GAP_PX);
  };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(checkRoom).observe(dots);

  range.addEventListener('input', sync);
  track.append(range, dots);
  el.append(arrow(-1), track, arrow(1));
  sync();
  return { el, sync };
}

/** The next whole step of a number typed freely (1.03 by 0.1 gives 1.1 or 1), `count` steps away, within the limits. */
export function nextStep(value, dir, { min, max, step }, count = 1) {
  const k = dir > 0 ? Math.floor(value / step + 1e-6) + count : Math.ceil(value / step - 1e-6) - count;
  return Math.min(max, Math.max(min, Number((k * step).toFixed(decimalsOf(step)))));
}

/** A number field between two arrows, ‹ 1 ›: one step each (Shift: ten). The field says the rest with its own "change". */
export function numberControl(input) {
  const el = document.createElement('span');
  el.className = 've-number';
  const arrow = (dir) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 've-slider-arrow';
    btn.textContent = dir < 0 ? '‹' : '›';
    btn.tabIndex = -1; // the field itself takes the up and down keys
    btn.title = dir < 0 ? tr('Diminuer d’un cran (Maj : 10 crans)') : tr('Augmenter d’un cran (Maj : 10 crans)');
    btn.addEventListener('click', (e) => {
      const next = String(nextStep(Number(input.value), dir, { min: Number(input.min), max: Number(input.max), step: Number(input.step) }, e.shiftKey ? 10 : 1));
      if (next === input.value) return;
      input.value = next;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    return btn;
  };
  el.append(arrow(-1), input, arrow(1));
  return el;
}
