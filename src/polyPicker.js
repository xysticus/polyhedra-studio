/**
 * Hierarchical McCooey Polyhedron Picker with precomputed SVG thumbnails.
 * Respects the exact category hierarchy & order of https://dmccooey.com/polyhedra/
 */

import { FEATURED_IDS, renderPolyThumbDataURL } from './mccooey.js';
import { tr, t } from './i18n.js';
import { isConvex } from './morph.js';

export class PolyPicker {
  constructor(triggerHost, { onSelect }) {
    this.triggerHost = triggerHost;
    this.onSelect = onSelect;
    this.catalog = { categories: [], entries: {}, totalCount: 0, isLocalMirror: false };
    this.customEntries = new Map();
    this.currentId = null;
    this.activeCategoryId = '__featured__';
    this.searchQuery = '';
    this.isOpen = false;

    this._buildTrigger();
    this._buildModal();
  }

  _buildTrigger() {
    this.triggerBtn = document.createElement('button');
    this.triggerBtn.type = 'button';
    this.triggerBtn.className = 'poly-picker-trigger';
    this.triggerBtn.title = tr('Ouvrir le catalogue hiérarchique des polyèdres');
    this.triggerBtn.innerHTML = `
      <img class="poly-trigger-thumb" id="poly-trigger-thumb" alt="" />
      <span class="poly-trigger-meta">
        <span class="poly-trigger-name" id="poly-trigger-name">Chargement…</span>
        <span class="poly-trigger-sub" id="poly-trigger-sub"></span>
      </span>
      <span class="poly-trigger-caret">▾</span>
    `;
    /** While the catalogue is open for another use than the base (pick): { id, title, onPick }; convex polyhedra only. */
    this.picking = null;
    this.triggerBtn.addEventListener('click', () => this.open());
    this.triggerHost.appendChild(this.triggerBtn);

    this.triggerThumbEl = this.triggerBtn.querySelector('#poly-trigger-thumb');
    this.triggerNameEl = this.triggerBtn.querySelector('#poly-trigger-name');
    this.triggerSubEl = this.triggerBtn.querySelector('#poly-trigger-sub');
  }

  _buildModal() {
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'poly-modal-backdrop hidden';
    this.backdrop.innerHTML = `
      <div class="poly-modal" role="dialog" aria-modal="true" aria-label="${tr('Catalogue des polyèdres')}">
        <div class="poly-modal-header">
          <span class="poly-modal-title"><span id="pm-title-text">${t('catalogTitle')}</span> <span class="muted-inline" id="pm-count"></span></span>
          <input type="search" id="pm-search" class="poly-modal-search" placeholder="${t('catalogSearchPlaceholder')}" autocomplete="off" />
          <button type="button" class="ve-icon-btn" id="pm-close" title="✕">✕</button>
        </div>
        <div class="poly-modal-body">
          <nav class="poly-cat-tree" id="pm-cat-tree" aria-label="${tr('Catégories McCooey')}"></nav>
          <div class="poly-grid-pane">
            <div class="poly-grid-header" id="pm-grid-header"></div>
            <div class="poly-thumb-grid" id="pm-thumb-grid"></div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(this.backdrop);

    this.titleTextEl = this.backdrop.querySelector('#pm-title-text');
    this.countEl = this.backdrop.querySelector('#pm-count');
    this.searchInput = this.backdrop.querySelector('#pm-search');
    this.closeBtn = this.backdrop.querySelector('#pm-close');
    this.catTreeEl = this.backdrop.querySelector('#pm-cat-tree');
    this.gridHeaderEl = this.backdrop.querySelector('#pm-grid-header');
    this.gridEl = this.backdrop.querySelector('#pm-thumb-grid');

    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.close();
    });
    this.closeBtn.addEventListener('click', () => this.close());
    this.searchInput.addEventListener('input', () => {
      this.searchQuery = this.searchInput.value.trim().toLowerCase();
      this._renderGrid();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) {
        this.close();
      }
    });
  }

  setCatalog(catalog) {
    this.catalog = catalog || { categories: [], entries: {}, totalCount: 0, isLocalMirror: false };
    this.refreshI18n();
  }

  refreshI18n() {
    if (this.titleTextEl) this.titleTextEl.textContent = t('catalogTitle');
    this.searchInput.placeholder = t('catalogSearchPlaceholder');
    this.countEl.textContent = t('catalogMeta', {
      n: this.catalog.totalCount,
      c: this.catalog.categories.length,
    });
    this._updateTrigger();
    if (this.isOpen) {
      this._renderCategories();
      this._renderGrid();
    }
  }

  addCustomPolyhedron(id, parsedPoly) {
    const sides = [...new Set(parsedPoly.faces.map((f) => f.length))].sort((a, b) => a - b);
    this.customEntries.set(id, {
      id,
      name: parsedPoly.name,
      label: tr(`${parsedPoly.name} (importé)`),
      category: t('importedCat'),
      vertexCount: parsedPoly.vertices.length,
      faceCount: parsedPoly.faces.length,
      sides,
      thumb: renderPolyThumbDataURL(parsedPoly),
      convex: isConvex(parsedPoly),
    });
    if (this.isOpen) {
      this._renderCategories();
      this._renderGrid();
    }
  }

  setSelected(id) {
    this.currentId = id;
    this._updateTrigger();
  }

  _getEntry(id) {
    return this.customEntries.get(id) || this.catalog.entries?.[id] || null;
  }

  _updateTrigger() {
    const entry = this._getEntry(this.currentId);
    if (!entry) {
      this.triggerNameEl.textContent = this.currentId || t('choosePoly');
      this.triggerSubEl.textContent = tr(`${this.catalog.totalCount} disponibles`);
      this.triggerThumbEl.style.visibility = 'hidden';
      return;
    }
    this.triggerNameEl.textContent = entry.name;
    const sidesTxt = entry.sides?.length ? tr(`faces (${entry.sides.join(', ')})`) : '';
    this.triggerSubEl.textContent = `${entry.category}${sidesTxt ? ` · ${sidesTxt}` : ''}`;
    if (entry.thumb) {
      this.triggerThumbEl.src = entry.thumb;
      this.triggerThumbEl.style.visibility = 'visible';
    } else {
      this.triggerThumbEl.style.visibility = 'hidden';
    }
  }

  _getAllCategories() {
    const list = [];
    const featItems = FEATURED_IDS.filter((id) => Boolean(this._getEntry(id)));
    if (featItems.length > 0) {
      list.push({ id: '__featured__', title: t('featuredCat'), items: featItems });
    }
    for (const cat of this.catalog.categories || []) {
      list.push(cat);
    }
    if (this.customEntries.size > 0) {
      list.push({ id: '__custom__', title: t('importedCat'), items: [...this.customEntries.keys()] });
    }
    if (!this.picking) return list;
    return list
      .map((cat) => ({ ...cat, items: cat.items.filter((id) => this._getEntry(id)?.convex) }))
      .filter((cat) => cat.items.length);
  }

  /** Open the catalogue to choose a convex polyhedron other than the base; onPick(id) is not called if it is closed. */
  pick({ id = null, title, onPick }) {
    this.picking = { id, title, onPick };
    this.titleTextEl.textContent = title;
    this.countEl.textContent = '';
    this.open();
  }

  get _shownId() {
    return this.picking ? this.picking.id : this.currentId;
  }

  open() {
    this.isOpen = true;
    this.backdrop.classList.remove('hidden');

    // Auto-select the category containing the current polyhedron if not searching
    if (!this.searchQuery && this._shownId) {
      const cats = this._getAllCategories();
      const foundCat =
        cats.find((c) => c.id !== '__featured__' && c.items.includes(this._shownId)) ||
        cats.find((c) => c.items.includes(this._shownId));
      if (foundCat) this.activeCategoryId = foundCat.id;
    }

    this._renderCategories();
    this._renderGrid();
    requestAnimationFrame(() => {
      this.searchInput.focus();
      const activeBtn = this.catTreeEl.querySelector('.poly-cat-btn.is-active');
      activeBtn?.scrollIntoView({ block: 'nearest' });
    });
  }

  close() {
    this.isOpen = false;
    this.backdrop.classList.add('hidden');
    if (!this.picking) return;
    this.picking = null;
    this.refreshI18n();
  }

  _renderCategories() {
    const cats = this._getAllCategories();
    this.catTreeEl.innerHTML = '';

    for (const cat of cats) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `poly-cat-btn${cat.id === this.activeCategoryId ? ' is-active' : ''}`;
      btn.innerHTML = `<span class="poly-cat-name"></span><span class="poly-cat-count">${cat.items.length}</span>`;
      btn.querySelector('.poly-cat-name').textContent = cat.title;
      btn.addEventListener('click', () => {
        this.activeCategoryId = cat.id;
        this.searchQuery = '';
        this.searchInput.value = '';
        this._renderCategories();
        this._renderGrid();
      });
      this.catTreeEl.appendChild(btn);
    }
  }

  _makeThumbCard(entry) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `poly-thumb-card${entry.id === this._shownId ? ' is-selected' : ''}`;
    card.title = `${entry.label} — ${tr(`${entry.faceCount || '?'} faces, ${entry.vertexCount || '?'} sommets`)}`;

    const img = document.createElement('img');
    img.className = 'poly-thumb-img';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.alt = entry.name;
    if (entry.thumb) img.src = entry.thumb;

    const lbl = document.createElement('span');
    lbl.className = 'poly-thumb-label';
    lbl.textContent = entry.label || entry.name;

    const meta = document.createElement('span');
    meta.className = 'poly-thumb-meta';
    const sidesTxt = entry.sides?.length ? `(${entry.sides.join(',')})` : '';
    meta.textContent = `${entry.faceCount ? `${entry.faceCount}f` : ''}${sidesTxt ? ` · ${sidesTxt}` : ''}`;

    card.append(img, lbl, meta);
    card.addEventListener('click', () => {
      if (this.picking) {
        const { onPick } = this.picking;
        this.close();
        onPick(entry.id);
        return;
      }
      this.currentId = entry.id;
      this._updateTrigger();
      this.close();
      this.onSelect(entry.id);
    });
    return card;
  }

  _renderGrid() {
    this.gridEl.innerHTML = '';
    const q = this.searchQuery;

    if (q) {
      // Search across all categories in exact McCooey order (deduplicated)
      const seen = new Set();
      const matches = [];
      for (const cat of this._getAllCategories()) {
        if (cat.id === '__featured__') continue;
        for (const id of cat.items) {
          if (seen.has(id)) continue;
          const entry = this._getEntry(id);
          if (!entry) continue;
          const hay = `${entry.label} ${entry.name} ${entry.id} ${entry.category}`.toLowerCase();
          if (hay.includes(q)) {
            seen.add(id);
            matches.push(entry);
          }
        }
      }
      this.gridHeaderEl.textContent = t('searchResults', { q: this.searchInput.value.trim(), n: matches.length });
      const frag = document.createDocumentFragment();
      for (const entry of matches.slice(0, 180)) {
        frag.appendChild(this._makeThumbCard(entry));
      }
      this.gridEl.appendChild(frag);
      return;
    }

    const cats = this._getAllCategories();
    const cat = cats.find((c) => c.id === this.activeCategoryId) || cats[0];
    if (!cat) {
      this.gridHeaderEl.textContent = t('noPolyhedra');
      return;
    }

    this.gridHeaderEl.textContent = `${cat.title} (${cat.items.length})`;
    const frag = document.createDocumentFragment();
    for (const id of cat.items) {
      const entry = this._getEntry(id);
      if (entry) frag.appendChild(this._makeThumbCard(entry));
    }
    this.gridEl.appendChild(frag);
    this.gridEl.scrollTop = 0;
  }
}
