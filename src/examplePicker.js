/**
 * The examples window: a grid of thumbnails, groups on the left, a search field.
 * Built like the polyhedron catalogue (polyPicker.js), whose styles it shares.
 *
 * The thumbnails are pictures rendered beforehand into public/examples/<id>.webp
 * by scripts/render-example-thumbs.mjs.
 *
 * Choosing an example sets the value of the hidden <select id="preset-select">
 * and fires its change event: main.js loads the example from there, as before.
 */

import { PRESETS } from './dsl.js';
import { tr, t } from './i18n.js';

const ALL = '__all__';
const CLASSIC = '__classic__';

export function exampleThumbUrl(id) {
  return `${import.meta.env?.BASE_URL ?? './'}examples/${id}.webp`;
}

export class ExamplePicker {
  constructor(triggerHost, select) {
    this.select = select;
    this.activeGroup = ALL;
    this.searchQuery = '';
    this.isOpen = false;
    this._buildTrigger(triggerHost);
    this._buildModal();
    this.refreshI18n();
  }

  _buildTrigger(host) {
    this.triggerBtn = document.createElement('button');
    this.triggerBtn.type = 'button';
    this.triggerBtn.id = 'example-trigger';
    this.triggerBtn.className = 'btn small example-trigger';
    this.triggerBtn.innerHTML = '<span class="example-trigger-icon">▦</span> <span class="example-trigger-text"></span> <span class="poly-trigger-caret">▾</span>';
    this.triggerBtn.addEventListener('click', () => this.open());
    host.appendChild(this.triggerBtn);
  }

  _buildModal() {
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'poly-modal-backdrop example-modal-backdrop hidden';
    this.backdrop.innerHTML = `
      <div class="poly-modal example-modal" role="dialog" aria-modal="true">
        <div class="poly-modal-header">
          <span class="poly-modal-title"><span class="em-title"></span> <span class="muted-inline em-count"></span></span>
          <input type="search" class="poly-modal-search em-search" autocomplete="off" />
          <button type="button" class="ve-icon-btn em-close">✕</button>
        </div>
        <div class="poly-modal-body">
          <nav class="poly-cat-tree em-groups"></nav>
          <div class="poly-grid-pane">
            <div class="poly-grid-header em-grid-header"></div>
            <div class="poly-thumb-grid example-grid em-grid"></div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(this.backdrop);
    const $ = (sel) => this.backdrop.querySelector(sel);
    this.dialogEl = $('.example-modal');
    this.titleEl = $('.em-title');
    this.countEl = $('.em-count');
    this.searchInput = $('.em-search');
    this.closeBtn = $('.em-close');
    this.groupsEl = $('.em-groups');
    this.gridHeaderEl = $('.em-grid-header');
    this.gridEl = $('.em-grid');

    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.close();
    });
    this.closeBtn.addEventListener('click', () => this.close());
    this.searchInput.addEventListener('input', () => {
      this.searchQuery = this.searchInput.value.trim().toLowerCase();
      this._renderGrid();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) this.close();
    });
  }

  refreshI18n() {
    this.triggerBtn.title = tr('Ouvrir la fenêtre des exemples');
    this.triggerBtn.querySelector('.example-trigger-text').textContent = tr('Exemples');
    this.titleEl.textContent = tr('Exemples');
    this.countEl.textContent = tr(`${PRESETS.length} exemples`);
    this.dialogEl.setAttribute('aria-label', tr('Exemples'));
    this.searchInput.placeholder = tr('Chercher un exemple…');
    this.closeBtn.title = tr('Fermer');
    if (this.isOpen) {
      this._renderGroups();
      this._renderGrid();
    }
  }

  /** The groups, in the order of PRESETS: all, the classics (no group), then each group. */
  _groups() {
    const groups = [{ id: ALL, title: tr('Tous les exemples'), items: PRESETS }];
    const classics = PRESETS.filter((p) => !p.group);
    if (classics.length) groups.push({ id: CLASSIC, title: tr('Classiques'), items: classics });
    for (const p of PRESETS) {
      if (!p.group || groups.some((g) => g.id === p.group)) continue;
      groups.push({ id: p.group, title: tr(p.group), items: PRESETS.filter((q) => q.group === p.group) });
    }
    return groups;
  }

  open() {
    this.isOpen = true;
    this.backdrop.classList.remove('hidden');
    this._renderGroups();
    this._renderGrid();
    requestAnimationFrame(() => {
      this.searchInput.focus();
      this.gridEl.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' });
    });
  }

  close() {
    this.isOpen = false;
    this.backdrop.classList.add('hidden');
  }

  _renderGroups() {
    this.groupsEl.innerHTML = '';
    for (const g of this._groups()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `poly-cat-btn${g.id === this.activeGroup ? ' is-active' : ''}`;
      btn.dataset.group = g.id;
      btn.innerHTML = '<span class="poly-cat-name"></span><span class="poly-cat-count"></span>';
      btn.querySelector('.poly-cat-name').textContent = g.title;
      btn.querySelector('.poly-cat-count').textContent = g.items.length;
      btn.addEventListener('click', () => {
        this.activeGroup = g.id;
        this.searchQuery = '';
        this.searchInput.value = '';
        this._renderGroups();
        this._renderGrid();
        this.gridEl.scrollTop = 0;
      });
      this.groupsEl.appendChild(btn);
    }
  }

  _card(preset) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `poly-thumb-card example-card${preset.id === this.select.value ? ' is-selected' : ''}`;
    card.dataset.example = preset.id;
    const label = tr(preset.label);
    card.title = preset.group ? `${label} — ${tr(preset.group)}` : label;

    const img = document.createElement('img');
    img.className = 'poly-thumb-img example-thumb';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.alt = '';
    img.src = exampleThumbUrl(preset.id);
    img.addEventListener('error', () => img.classList.add('is-missing'), { once: true });

    const lbl = document.createElement('span');
    lbl.className = 'poly-thumb-label';
    lbl.textContent = label;

    card.append(img, lbl);
    card.addEventListener('click', () => {
      this.close();
      this.select.value = preset.id;
      this.select.dispatchEvent(new Event('change'));
    });
    return card;
  }

  _renderGrid() {
    this.gridEl.innerHTML = '';
    let items;
    if (this.searchQuery) {
      const q = this.searchQuery;
      items = PRESETS.filter((p) =>
        `${tr(p.label)} ${p.label} ${p.group ? `${tr(p.group)} ${p.group}` : ''} ${p.id}`.toLowerCase().includes(q),
      );
      this.gridHeaderEl.textContent = t('searchResults', { q: this.searchInput.value.trim(), n: items.length });
    } else {
      const groups = this._groups();
      const g = groups.find((x) => x.id === this.activeGroup) || groups[0];
      items = g.items;
      this.gridHeaderEl.textContent = `${g.title} (${items.length})`;
    }
    const frag = document.createDocumentFragment();
    for (const p of items) frag.appendChild(this._card(p));
    this.gridEl.appendChild(frag);
  }
}
