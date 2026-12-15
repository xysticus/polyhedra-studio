/**
 * The visual editor builds its panels anew after a change. The field that has the focus
 * is replaced by another one: this gives the new field the focus, and the text that was
 * being typed, which its `change` event had not delivered yet.
 */

const FIELDS = 'input, select, textarea';
const isTyped = (el) => el.matches('textarea, input[type="text"], input[type="number"], input:not([type])');

export class KeepTyping {
  /** @param {HTMLElement[]} containers  panels whose content is replaced */
  constructor(containers) {
    this.containers = containers;
    this.pending = new WeakSet(); // fields typed in since their last `change`
    for (const container of containers) {
      container.addEventListener('input', (e) => {
        if (isTyped(e.target)) this.pending.add(e.target);
      }, true);
      container.addEventListener('change', (e) => this.pending.delete(e.target), true);
      // a text given back by restore() is not seen by the browser as typed: no `change` of its own
      container.addEventListener('blur', (e) => {
        if (this.pending.has(e.target)) e.target.dispatchEvent(new Event('change', { bubbles: true }));
      }, true);
    }
  }

  /** Before the panels are emptied. */
  save() {
    const el = document.activeElement;
    const container = this.containers.find((c) => c.contains(el));
    if (!container || !el.matches(FIELDS)) return null;
    const fields = [...container.querySelectorAll(FIELDS)];
    const text = this.pending.has(el) ? el.value : null;
    this.pending.delete(el); // it is about to be removed: its blur must not deliver anything
    return { container, count: fields.length, index: fields.indexOf(el), type: el.type, title: el.title, text };
  }

  /** Once they are filled again; nothing is done if the fields are no longer the same. */
  restore(saved) {
    if (!saved) return;
    const fields = saved.container.querySelectorAll(FIELDS);
    const el = fields[saved.index];
    if (fields.length !== saved.count || el.type !== saved.type || el.title !== saved.title) return;
    el.focus({ preventScroll: true });
    if (saved.text !== null) {
      el.value = saved.text;
      this.pending.add(el);
    } else if (isTyped(el) && el.tagName === 'INPUT') {
      el.select(); // as Tab does
    }
  }
}
