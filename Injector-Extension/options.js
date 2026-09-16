class OptionsManager {
  constructor() {
    this.scripts = {};
    this.filtered = {};
    this.currentFilter = 'all';
    this.editId = null;
    this.init();
  }

  async init() {
    this.setupNav();
    this.setupSearch();
    this.setupToolbar();
    this.setupSettings();
    this.setupGuide();
    await this.loadScripts();
    this.renderTemplates();
    this.checkUrlParams();
  }

  /* ── NAVIGATION ── */
  setupNav() {
    document.querySelectorAll('.sidebar-item[data-page]').forEach(item => {
      item.addEventListener('click', () => this.goTo(item.dataset.page));
    });
  }

  goTo(page) {
    document.querySelectorAll('.sidebar-item').forEach(i => i.classList.toggle('active', i.dataset.page === page));
    document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === `page-${page}`));
  }

  /* ── TOOLBAR / SEARCH ── */
  setupSearch() {
    document.getElementById('searchInput').addEventListener('input', e => {
      this.applyFilter(e.target.value, this.currentFilter);
    });
  }

  setupToolbar() {
    document.getElementById('topAddBtn').addEventListener('click', () => this.openModal());
    document.getElementById('exportBtn').addEventListener('click', () => this.exportScripts());
    document.getElementById('importBtn').addEventListener('click', () => this.importScripts());

    document.querySelectorAll('.filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.currentFilter = btn.dataset.filter;
        const q = document.getElementById('searchInput').value;
        this.applyFilter(q, this.currentFilter);
      });
    });
  }

  applyFilter(query, filter) {
    const q = query.toLowerCase();
    this.filtered = {};
    Object.entries(this.scripts).forEach(([id, s]) => {
      const matchSearch = !q ||
        id.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q);

      const matchFilter =
        filter === 'all' ||
        (filter === 'active' && s.enabled !== false) ||
        (filter === 'disabled' && s.enabled === false);

      if (matchSearch && matchFilter) this.filtered[id] = s;
    });
    this.renderGrid();
  }

  /* ── LOAD & RENDER ── */
  async loadScripts() {
    return new Promise(resolve => {
      // Read directly from storage, bypassing background message to avoid race conditions
      chrome.storage.local.get('userScripts', (result) => {
        this.scripts = result.userScripts || {};
        this.filtered = { ...this.scripts };
        this.renderGrid();
        this.updateStats();
        resolve();
      });
    });
  }

  updateStats() {
    const all    = Object.values(this.scripts);
    const active = all.filter(s => s.enabled !== false).length;
    const domains = new Set(Object.keys(this.scripts).map(p => {
      try { return new URL(p.replace(/\*/g, 'x')).hostname; } catch { return p; }
    })).size;

    document.getElementById('st-total').textContent   = all.length;
    document.getElementById('st-active').textContent  = active;
    document.getElementById('st-domains').textContent = domains;
    document.getElementById('sideCount').textContent  = all.length;
    document.getElementById('statTotal').textContent  = all.length;
    document.getElementById('statActive').textContent = active;
    document.getElementById('statDisabled').textContent = all.length - active;
  }

  renderGrid() {
    const grid   = document.getElementById('scriptsGrid');
    const entries = Object.entries(this.filtered);

    if (entries.length === 0) {
      const noScriptsAtAll = Object.keys(this.scripts).length === 0;
      grid.innerHTML = `
        <div style="grid-column:1/-1">
          <div class="empty-state">
            <div class="empty-icon">${noScriptsAtAll ? '📭' : '🔍'}</div>
            <div class="empty-title">${noScriptsAtAll ? 'No scripts yet' : 'No results'}</div>
            <div class="empty-desc">${noScriptsAtAll
              ? `Pick a template, write a script, or use the built-in tools — open the popup and switch to the
                 <strong style="color:var(--text)">Hide</strong> or
                 <strong style="color:var(--text)">Scroll</strong> tab for one-click solutions that need no script at all.`
              : 'Try a different search query or filter.'
            }</div>
          </div>
        </div>`;
      return;
    }

    grid.innerHTML = '';
    entries.forEach(([id, script], i) => {
      const card = this.buildCard(id, script, i);
      grid.appendChild(card);
    });
  }

  buildCard(id, script, index) {
    const enabled  = script.enabled !== false;
    const created  = script.createdAt ? new Date(script.createdAt).toLocaleDateString() : '—';
    const updated  = script.updatedAt ? new Date(script.updatedAt).toLocaleDateString() : '—';
    const lines    = (script.code || '').split('\n').length;

    const div = document.createElement('div');
    div.className = `script-card${enabled ? '' : ' disabled-card'}`;
    div.style.animationDelay = `${index * 35}ms`;

    div.innerHTML = `
      <div class="sc-top">
        <div class="sc-dot ${enabled ? '' : 'off'}"></div>
        <div class="sc-name" title="${this.esc(script.name)}">${this.esc(script.name)}</div>
        <input type="checkbox" class="sc-toggle" ${enabled ? 'checked' : ''} title="${enabled ? 'Active' : 'Disabled'}">
      </div>
      <div class="sc-pattern" title="${this.esc(script.pattern || id)}">${this.esc(script.pattern || id)}</div>
      <div class="sc-desc">${this.esc(script.description || 'No description')}</div>
      <div class="sc-meta">
        <span class="sc-tag">📅 ${created}</span>
        <span class="sc-tag">📝 ${lines} lines</span>
      </div>
      <div class="sc-actions">
        <button class="sc-btn edit-btn">✏ Edit</button>
        <button class="sc-btn view-btn">👁 View</button>
        <button class="sc-btn dup-btn">⧉ Dup</button>
        <button class="sc-btn del del-btn">🗑</button>
      </div>
    `;

    const toggle = div.querySelector('.sc-toggle');
    toggle.addEventListener('change', () => this.toggleScript(id, toggle.checked, div));

    div.querySelector('.edit-btn').addEventListener('click', () => this.openModal(id));
    div.querySelector('.view-btn').addEventListener('click', () => this.viewCode(id));
    div.querySelector('.dup-btn').addEventListener('click', () => this.duplicateScript(id));
    div.querySelector('.del-btn').addEventListener('click', () => this.deleteScript(id));

    return div;
  }

  /* ── TOGGLE ── */
  toggleScript(id, enabled, cardEl) {
    cardEl.classList.toggle('disabled-card', !enabled);
    cardEl.querySelector('.sc-dot').classList.toggle('off', !enabled);

    chrome.storage.local.get('userScripts', (result) => {
      const all = result.userScripts || {};
      if (all[id]) {
        all[id].enabled = enabled;
        chrome.storage.local.set({ userScripts: all }, () => {
          this.scripts[id] = all[id];
          this.updateStats();
          this.toast(enabled ? `"${all[id].name}" enabled ✓` : 'Script disabled', enabled ? 'success' : '');
        });
      }
    });
  }

  /* ── DUPLICATE ── */
  duplicateScript(id) {
    const src = this.scripts[id];
    const newId = 'script_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);

    chrome.storage.local.get('userScripts', (result) => {
      const all = result.userScripts || {};
      all[newId] = { ...src, name: src.name + ' (copy)', createdAt: Date.now(), updatedAt: Date.now() };
      chrome.storage.local.set({ userScripts: all }, () => {
        this.loadScripts();
        this.toast('Script duplicated ✓', 'success');
      });
    });
  }

  /* ── VIEW CODE ── */
  viewCode(id) {
    const s = this.scripts[id];
    const overlay = this.makeOverlay();
    overlay.querySelector('.modal').innerHTML = `
      <div class="modal-header">
        <div class="modal-title">👁 ${this.esc(s.name)}</div>
        <button class="modal-close close-btn">✕</button>
      </div>
      <div style="font-size:11.5px;color:var(--muted);margin-bottom:10px;font-family:'JetBrains Mono',monospace">${this.esc(s.pattern || id)}</div>
      <pre class="code-view">${this.esc(s.code || '')}</pre>
      <div class="modal-actions">
        <button class="modal-btn cancel copy-code-btn">⎘ Copy Code</button>
        <button class="modal-btn save edit-from-view-btn">✏ Edit</button>
      </div>
    `;
    overlay.querySelector('.close-btn').addEventListener('click', () => overlay.remove());
    overlay.querySelector('.copy-code-btn').addEventListener('click', () => {
      navigator.clipboard.writeText(s.code || '').then(() => this.toast('Code copied!', 'success'));
    });
    overlay.querySelector('.edit-from-view-btn').addEventListener('click', () => {
      overlay.remove();
      this.openModal(id);
    });
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
    document.body.appendChild(overlay);
  }

  /* ── MODAL (Add/Edit) ── */
  openModal(editId = null) {
    this.editId = editId;
    const s = editId ? this.scripts[editId] : null;

    const overlay = this.makeOverlay();
    overlay.querySelector('.modal').innerHTML = `
      <div class="modal-header">
        <div class="modal-title">${editId ? 'Edit Script' : 'New Script'}</div>
        <button class="modal-close close-btn">✕</button>
      </div>
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">Script Name <span class="req">*</span></label>
          <input type="text" id="f-name" class="form-input" placeholder="My Awesome Script" value="${this.esc(s?.name || '')}">
        </div>
        <div class="form-group">
          <label class="form-label">URL Pattern <span class="req">*</span></label>
          <input type="text" id="f-pattern" class="form-input" placeholder="*.example.com" value="${this.esc(s?.pattern || '')}">
        </div>
        <div class="form-group full">
          <div class="pattern-hint">
            <strong style="color:var(--text)">Pattern examples:</strong>
            &nbsp;
            <code>*</code> all sites &nbsp;·&nbsp;
            <code>*.example.com</code> subdomains &nbsp;·&nbsp;
            <code>https://example.com/*</code> path &nbsp;·&nbsp;
            <code>example.com/blog/*</code> sub-path
          </div>
        </div>
        <div class="form-group full">
          <label class="form-label">Description</label>
          <textarea id="f-desc" class="form-textarea" rows="2" placeholder="What does this script do?">${this.esc(s?.description || '')}</textarea>
        </div>
        <div class="form-group">
          <label class="form-label">Execution context</label>
          <select id="f-context" class="form-input">
            <option value="main" ${s?.executionContext !== 'isolated' ? 'selected' : ''}>Main world (default)</option>
            <option value="isolated" ${s?.executionContext === 'isolated' ? 'selected' : ''}>Isolated world (Injector API)</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Approved API endpoints</label>
          <textarea id="f-endpoints" class="form-textarea" rows="2" placeholder="https://api.example.com">${this.esc((s?.networkPermissions || []).join('\n'))}</textarea>
        </div>
        <div class="form-group full">
          <div class="pattern-hint">Isolated scripts can call <code>Injector.request({ url, method, headers, body })</code> for approved APIs and webhooks. Add one endpoint origin per line; the response includes <code>ok</code>, <code>status</code>, <code>headers</code>, and <code>data</code>.</div>
        </div>
        <div class="form-group full">
          <label class="form-label">JavaScript Code <span class="req">*</span></label>
          <div class="code-warning">
            <div class="code-warning-icon">⚠️</div>
            <div class="code-warning-text">
              <strong>Only paste code from trusted sources.</strong>
              This script can access page content and JavaScript-accessible browser storage on matching sites.
              Not sure what this code does? <a href="#" onclick="document.querySelector('[data-page=\'guide\']').click();return false">Read guide</a>
            </div>
          </div>
          <textarea id="f-code" class="form-textarea code" placeholder="// Your JavaScript code here…">${this.esc(s?.code || '')}</textarea>
        </div>
        <div class="form-group">
          <label class="checkbox-label">
            <input type="checkbox" id="f-enabled" ${s?.enabled === true ? 'checked' : ''}>
            <span class="checkmark"></span>
            Enable this script (run automatically on matching pages)
          </label>
        </div>
        <div class="form-group">
          <label class="confirm-row" id="secConfirmRow">
            <input type="checkbox" id="secConfirm">
            <span class="confirm-row-label">I understand this script will run on the specified website and <strong>I trust this code is safe</strong></span>
          </label>
        </div>
      </div>
      <div class="modal-actions">
        <button class="modal-btn cancel close-btn">Cancel</button>
        <button class="modal-btn save save-btn">${editId ? 'Update script' : 'Add script'}</button>
      </div>
    `;

    overlay.querySelectorAll('.close-btn').forEach(b => b.addEventListener('click', () => overlay.remove()));
    overlay.querySelector('.save-btn').addEventListener('click', () => this.saveScript(overlay));
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
    document.body.appendChild(overlay);
    overlay.querySelector('#f-name').focus();
  }

  openModalWithTemplate(tpl) {
    this.editId = null;
    const overlay = this.makeOverlay();
    overlay.dataset.destinationAfterSave = 'scripts';
    overlay.querySelector('.modal').innerHTML = `
      <div class="modal-header">
        <div class="modal-title">Add from Template</div>
        <button class="modal-close close-btn">✕</button>
      </div>
      <div style="font-size:12px;color:var(--muted);margin-bottom:18px;padding:8px 12px;background:rgba(61,214,245,.06);border:1px solid rgba(61,214,245,.15);border-radius:7px">
        Template: <strong style="color:var(--accent)">${this.esc(tpl.name)}</strong>
      </div>
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label">Script Name <span class="req">*</span></label>
          <input type="text" id="f-name" class="form-input" placeholder="My Script" value="${this.esc(tpl.name)}">
        </div>
        <div class="form-group">
          <label class="form-label">URL Pattern <span class="req">*</span></label>
          <input type="text" id="f-pattern" class="form-input" placeholder="*.example.com">
        </div>
        <div class="form-group full">
          <div class="pattern-hint">
            <strong style="color:var(--text)">Pattern examples:</strong>
            &nbsp;
            <code>*</code> all sites &nbsp;·&nbsp;
            <code>*.example.com</code> subdomains &nbsp;·&nbsp;
            <code>https://example.com/*</code> path &nbsp;·&nbsp;
            <code>example.com/blog/*</code> sub-path
          </div>
        </div>
        <div class="form-group full">
          <label class="form-label">Description</label>
          <textarea id="f-desc" class="form-textarea" rows="2" placeholder="What does this script do?">${this.esc(tpl.description)}</textarea>
        </div>
        <div class="form-group">
          <label class="form-label">Execution context</label>
          <select id="f-context" class="form-input">
            <option value="main" ${tpl.executionContext !== 'isolated' ? 'selected' : ''}>Main world (default)</option>
            <option value="isolated" ${tpl.executionContext === 'isolated' ? 'selected' : ''}>Isolated world (Injector API)</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Approved API endpoints</label>
          <textarea id="f-endpoints" class="form-textarea" rows="2" placeholder="https://api.example.com">${this.esc((tpl.networkPermissions || []).join('\n'))}</textarea>
        </div>
        <div class="form-group full">
          <div class="pattern-hint">Isolated scripts can call <code>Injector.request({ url, method, headers, body })</code> for approved APIs and webhooks. Add one endpoint origin per line; the response includes <code>ok</code>, <code>status</code>, <code>headers</code>, and <code>data</code>.</div>
        </div>
        <div class="form-group full">
          <label class="form-label">JavaScript Code <span class="req">*</span></label>
          <div class="code-warning">
            <div class="code-warning-icon">⚠️</div>
            <div class="code-warning-text">
              <strong>Only paste code from trusted sources.</strong>
              This script can access page content and JavaScript-accessible browser storage on matching sites.
              Not sure what this code does? <a href="#" onclick="document.querySelector('[data-page=\'guide\']').click();return false">Read guide</a>
            </div>
          </div>
          <textarea id="f-code" class="form-textarea code" placeholder="// Your JavaScript code here…">${this.esc(tpl.code)}</textarea>
        </div>
        <div class="form-group">
          <label class="checkbox-label">
            <input type="checkbox" id="f-enabled">
            <span class="checkmark"></span>
            Enable this script (run automatically on matching pages)
          </label>
        </div>
        <div class="form-group">
          <label class="confirm-row" id="secConfirmRow">
            <input type="checkbox" id="secConfirm">
            <span class="confirm-row-label">I understand this script will run on the specified website and <strong>I trust this code is safe</strong>${tpl.verified
              ? ' <span style="color:var(--success);font-size:11px">(✓ verified — individually tested)</span>'
              : ' <span style="color:var(--warn);font-size:11px">(curated, but not individually QA-tested — read the code first)</span>'}</span>
          </label>
        </div>
      </div>
      <div class="modal-actions">
        <button class="modal-btn cancel close-btn">Cancel</button>
        <button class="modal-btn save save-btn">Add script</button>
      </div>
    `;
    overlay.querySelectorAll('.close-btn').forEach(b => b.addEventListener('click', () => overlay.remove()));
    overlay.querySelector('.save-btn').addEventListener('click', () => this.saveScript(overlay));
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
    document.body.appendChild(overlay);
    overlay.querySelector('#f-pattern').focus();
  }

  async saveScript(overlay) {
    const name    = overlay.querySelector('#f-name').value.trim();
    const pattern = overlay.querySelector('#f-pattern').value.trim();
    const desc    = overlay.querySelector('#f-desc').value.trim();
    const code    = overlay.querySelector('#f-code').value.trim();
    const enabled = overlay.querySelector('#f-enabled').checked;
    const executionContext = overlay.querySelector('#f-context').value;
    const endpointLines = overlay.querySelector('#f-endpoints').value.split('\n').map(value => value.trim()).filter(Boolean);
    let networkPermissions;

    if (!name || !pattern || !code) {
      this.toast('Please fill in Name, Pattern and Code', 'error');
      return;
    }

    const confirmEl = overlay.querySelector('#secConfirm');
    if (confirmEl && !confirmEl.checked) {
      // Shake the confirm row to draw attention
      const row = overlay.querySelector('#secConfirmRow');
      if (row) {
        row.style.transition = 'transform .1s';
        [0,1,2,3].reduce((p, i) => p.then(() => new Promise(r => {
          setTimeout(() => { row.style.transform = i % 2 === 0 ? 'translateX(6px)' : 'translateX(-6px)'; r(); }, i * 80);
        })), Promise.resolve()).then(() => { row.style.transform = ''; });
        row.style.borderColor = 'rgba(255,90,113,.5)';
        setTimeout(() => { row.style.borderColor = ''; }, 1500);
      }
      this.toast('⚠️ Please confirm that you trust this code before saving', 'error');
      return;
    }

    try {
      networkPermissions = [...new Set(endpointLines.map((value) => {
        const endpoint = new URL(value);
        if (!/^https?:$/.test(endpoint.protocol) || endpoint.origin !== value.replace(/\/$/, '')) {
          throw new Error('use an HTTP(S) origin such as https://api.example.com');
        }
        return endpoint.origin;
      }))];
    } catch (error) {
      this.toast('Invalid approved endpoint: ' + error.message, 'error');
      return;
    }

    if (networkPermissions.length && executionContext !== 'isolated') {
      this.toast('API endpoints require the Isolated world context', 'error');
      return;
    }

    const scriptData = { name, description: desc, code, pattern, enabled, executionContext, networkPermissions };
    const oldId = this.editId;

    const saveBtn = overlay.querySelector('.save-btn');
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Saving…'; }

    // Directly write into storage, bypassing background to avoid race conditions
    chrome.storage.local.get('userScripts', async (result) => {
      const all = result.userScripts || {};

      // Create a new unique ID for a new script
      let scriptId;
      if (oldId) {
        // Edit mode: keep the old ID
        scriptId = oldId;
        
        // If the pattern is changed (rename), remove the old key
        if (oldId !== pattern) {
          delete all[oldId];
        }
      } else {
        // Add mode: create a new unique ID
        scriptId = 'script_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
      }

      all[scriptId] = {
        ...scriptData,
        createdAt: all[scriptId]?.createdAt || Date.now(),
        updatedAt: Date.now(),
      };

      chrome.storage.local.set({ userScripts: all }, async () => {
        if (chrome.runtime.lastError) {
          if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = oldId ? '💾 Update' : '＋ Add Script'; }
          this.toast('Save failed: ' + chrome.runtime.lastError.message, 'error');
          return;
        }
        await this.loadScripts();
        overlay.remove();
        if (overlay.dataset.destinationAfterSave) this.goTo(overlay.dataset.destinationAfterSave);
        this.toast(`"${name}" ${oldId ? 'updated' : 'added'} ✓`, 'success');
      });
    });
  }

  deleteScript(id) {
    const name = this.scripts[id]?.name || id;
    if (!confirm(`Delete "${name}"?\n\nThis cannot be undone.`)) return;

    chrome.storage.local.get('userScripts', (result) => {
      const all = result.userScripts || {};
      delete all[id];
      chrome.storage.local.set({ userScripts: all }, () => {
        this.loadScripts();
        this.toast(`"${name}" deleted`, 'warn');
      });
    });
  }

  /* ── TEMPLATES ── */
  renderTemplates() {
    this._tplCategory = 'all';
    this._tplQuery    = '';

    // Build category list from templates
    const categories = ['all', ...new Set(
      Object.values(SCRIPT_TEMPLATES).map(t => t.category)
    )];

    // Render chips
    const chipsEl = document.getElementById('tplCategoryChips');
    chipsEl.innerHTML = '';
    categories.forEach(cat => {
      const chip = document.createElement('button');
      chip.className = 'tpl-chip' + (cat === 'all' ? ' tpl-chip-all active' : '');
      chip.textContent = cat === 'all' ? '✦ All' : cat;
      chip.addEventListener('click', () => {
        this._tplCategory = cat;
        chipsEl.querySelectorAll('.tpl-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        this._renderTplGrid();
      });
      chipsEl.appendChild(chip);
    });

    // Search input
    const searchEl = document.getElementById('tplSearch');
    const clearBtn = document.getElementById('tplClearSearch');

    searchEl.addEventListener('input', () => {
      this._tplQuery = searchEl.value.trim().toLowerCase();
      clearBtn.style.display = this._tplQuery ? 'flex' : 'none';
      this._renderTplGrid();
    });

    clearBtn.addEventListener('click', () => {
      searchEl.value    = '';
      this._tplQuery    = '';
      clearBtn.style.display = 'none';
      searchEl.focus();
      this._renderTplGrid();
    });

    // Initial render
    this._renderTplGrid();
  }

  _renderTplGrid() {
    const grid      = document.getElementById('templatesGrid');
    const countEl   = document.getElementById('tplResultCount');
    const q         = this._tplQuery || '';
    const cat       = this._tplCategory || 'all';

    const allEntries = Object.entries(SCRIPT_TEMPLATES);

    const filtered = allEntries.filter(([, tpl]) => {
      const matchCat = cat === 'all' || tpl.category === cat;
      const matchQ   = !q ||
        tpl.name.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q) ||
        tpl.category.toLowerCase().includes(q);
      return matchCat && matchQ;
    });

    // Result count
    if (q || cat !== 'all') {
      countEl.textContent = filtered.length === 0
        ? 'No templates found'
        : `${filtered.length} / ${allEntries.length} templates`;
    } else {
      countEl.textContent = `${allEntries.length} templates`;
    }

    // Render cards
    grid.innerHTML = '';

    if (filtered.length === 0) {
      grid.innerHTML = `
        <div style="grid-column:1/-1">
          <div class="empty-state">
            <div class="empty-icon">🔍</div>
            <div class="empty-title">Not found</div>
            <div class="empty-desc">Try different keywords or select another category.</div>
          </div>
        </div>`;
      return;
    }

    filtered.forEach(([key, tpl], i) => {
      const card = document.createElement('div');
      card.className = 'script-card';
      card.style.animationDelay = `${i * 25}ms`;

      // Highlight matched text
      const highlight = (text) => {
        if (!q) return this.esc(text);
        const regex = new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
        return this.esc(text).replace(regex, '<mark style="background:rgba(61,214,245,.2);color:var(--accent);border-radius:2px;padding:0 1px">$1</mark>');
      };

      const verifiedBadge = tpl.verified
        ? '<span class="tpl-verified-badge" title="Tested and confirmed working">✓ Verified</span>'
        : '';
      card.innerHTML = `
        <div class="sc-top" style="margin-bottom:8px;gap:6px;flex-wrap:wrap">
          <span class="tpl-cat">${this.esc(tpl.category)}</span>
          ${verifiedBadge}
        </div>
        <div class="sc-name" style="margin-bottom:6px;font-size:14px">${highlight(tpl.name)}</div>
        <div class="sc-desc" style="margin-bottom:12px;-webkit-line-clamp:3">${highlight(tpl.description)}</div>
        <div class="sc-actions">
          <button class="sc-btn use-tpl" style="flex:1">Use template</button>
          <button class="sc-btn preview-tpl" style="flex:1">Review code</button>
        </div>
      `;

      card.querySelector('.use-tpl').addEventListener('click', () => {
        this.openModalWithTemplate(tpl);
      });
      card.querySelector('.preview-tpl').addEventListener('click', () => {
        const ov = this.makeOverlay();
        ov.querySelector('.modal').innerHTML = `
          <div class="modal-header">
            <div class="modal-title">Review code: ${this.esc(tpl.name)}</div>
            <button class="modal-close close-btn">✕</button>
          </div>
          <pre class="code-view">${this.esc(tpl.code)}</pre>
          <div class="modal-actions">
            <button class="modal-btn cancel close-btn">Close</button>
            <button class="modal-btn save use-btn">Use template</button>
          </div>
        `;
        ov.querySelectorAll('.close-btn').forEach(b => b.addEventListener('click', () => ov.remove()));
        ov.querySelector('.use-btn').addEventListener('click', () => {
          ov.remove();
          this.openModalWithTemplate(tpl);
        });
        ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
        document.body.appendChild(ov);
      });

      grid.appendChild(card);
    });
  }

  /* ── SETTINGS ── */
  setupSettings() {
    // Load settings
    this.send({ action: 'getSettings' }, res => {
      const s = res.settings || {};
      document.getElementById('set-autorun').checked = s.autoRun !== false;
      document.getElementById('set-debug').checked   = !!s.debugMode;
    });

    ['set-autorun','set-debug'].forEach(id => {
      document.getElementById(id).addEventListener('change', () => {
        const s = {
          autoRun:   document.getElementById('set-autorun').checked,
          debugMode: document.getElementById('set-debug').checked
        };
        this.send({ action: 'saveSettings', settings: s }, () => this.toast('Settings saved ✓', 'success'));
      });
    });

    document.getElementById('set-export').addEventListener('click', () => this.exportScripts());
    document.getElementById('set-import').addEventListener('click', () => this.importScripts());
    document.getElementById('set-deleteAll').addEventListener('click', () => {
      if (!confirm('Delete ALL scripts? This cannot be undone!')) return;
      const ids = Object.keys(this.scripts);
      Promise.all(ids.map(id => new Promise(r => this.send({ action: 'deleteScript', scriptId: id }, r))))
        .then(() => {
          this.scripts = {}; this.filtered = {};
          this.renderGrid(); this.updateStats();
          this.toast('All scripts deleted', 'warn');
        });
    });
  }

  /* ── EXPORT / IMPORT ── */
  exportScripts() {
    const data = JSON.stringify(this.scripts, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = `injector-${Date.now()}.json`;
    a.click(); URL.revokeObjectURL(url);
    this.toast('Scripts exported ↓', 'success');
  }

  importScripts() {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = '.json';
    input.onchange = async e => {
      const file = e.target.files[0];
      if (!file) return;
      const text = await file.text();
      try {
        const imported = JSON.parse(text);
        const entries  = Object.entries(imported);
        if (!entries.length) { this.toast('No scripts found in file', 'error'); return; }
        if (!confirm(`Import ${entries.length} script(s)? Existing matches will be overwritten.`)) return;

        let ok = 0, fail = 0;
        for (const [id, data] of entries) {
          await new Promise(r => this.send({ action: 'saveScript', scriptId: id, scriptData: data },
            res => { res.success ? ok++ : fail++; r(); }));
        }
        await this.loadScripts();
        this.toast(`Imported ${ok} script(s)${fail ? `, ${fail} failed` : ''} ✓`, fail ? 'warn' : 'success');
      } catch (err) {
        this.toast('Invalid JSON: ' + err.message, 'error');
      }
    };
    input.click();
  }

  /* ── GUIDE ── */
  setupGuide() {
    const PROMPTS = [
      {
        label: 'Hide elements',
        title: 'Hide ads / unwanted elements',
        preview: 'Write a JS script to hide [element description] on [site name]...',
        prompt: `Write a JavaScript script to automatically hide [ELEMENT DESCRIPTION - example: the floating chat button, the sidebar ads, the cookie banner] on [WEBSITE NAME].

Requirements:
- Wrapped in an IIFE: (function() { ... })();
- Vanilla JS only, no external libraries
- Use MutationObserver to also hide elements that load dynamically
- Add console.log('[Injector] Done') at the end
- Put configurable selectors as constants at the top with comments`,
      },
      {
        label: 'Automation',
        title: 'Automate tasks',
        preview: 'Write a JS script to automate [action] on [site]...',
        prompt: `Write a JavaScript script to automatically [ACTION DESCRIPTION - example: click the "Accept cookies" button, fill in the login form with my credentials, skip the intro animation] on [WEBSITE NAME].

Requirements:
- Wrapped in an IIFE: (function() { ... })();
- Vanilla JS only, no external libraries
- Handle the case where the element might not exist yet (use setTimeout or MutationObserver)
- Add console.log('[Injector] Done') at the end
- Put configurable selectors as constants at the top with comments`,
      },
      {
        label: 'Monitor / Alert',
        title: 'Alert when something changes',
        preview: 'Write a JS script to monitor [content] and alert when changed...',
        prompt: `Write a JavaScript script to monitor [CONTENT TO MONITOR - example: the price of the product, the stock status, a specific text element] on [WEBSITE NAME] and show a browser notification or console alert when it changes.

Requirements:
- Wrapped in an IIFE: (function() { ... })();
- Vanilla JS only, no external libraries
- Check every [30] seconds using setInterval
- Store the previous value in localStorage to persist across page reloads
- Show an alert or console.log when change is detected
- Put config variables (selector, interval, storage key) at the top as constants`,
      },
      {
        label: 'Style changes',
        title: 'Change page appearance',
        preview: 'Write a JS script to [style change] on [site]...',
        prompt: `Write a JavaScript script to [STYLE CHANGE DESCRIPTION - example: make the font larger and more readable, change the background to dark mode, hide the left sidebar and make the content area wider, increase line spacing] on [WEBSITE NAME].

Requirements:
- Wrapped in an IIFE: (function() { ... })();
- Vanilla JS only — inject a <style> tag with CSS, do not use external stylesheets
- Use !important on CSS rules to override site styles
- The script should be toggleable: running it again should undo the changes
- Add console.log('[Injector] Style applied/removed') at the end`,
      },
      {
        label: 'Collect data',
        title: 'Get / copy data from page',
        preview: 'Write a JS script to collect [data] from [page] and copy...',
        prompt: `Write a JavaScript script to collect [DATA DESCRIPTION - example: all product names and prices, all article titles and links, all table data] from [WEBSITE NAME] and copy them to the clipboard as plain text (one item per line) or as CSV.

Requirements:
- Wrapped in an IIFE: (function() { ... })();
- Vanilla JS only, no external libraries
- Use navigator.clipboard.writeText() to copy to clipboard
- Show a toast notification (a small div temporarily injected into the page) when done, displaying how many items were collected
- Put configurable selectors as constants at the top`,
      },
      {
        label: 'General',
        title: 'Custom request — describe anything',
        preview: 'Use when you know what you want but none of the other prompts fits...',
        prompt: `I want to create a JavaScript script that runs automatically on [WEBSITE NAME].

Goal: [DESCRIBE WHAT YOU WANT THE SCRIPT TO DO IN DETAIL - be as specific as possible, in English]

Technical requirements (must be fulfilled so that the script works with my extension):
- Wrap in IIFE: (function() { ... })();
- Only use vanilla JavaScript, no external libraries
- Add console.log('[Injector] Done') at the end
- Define configurable selectors as constants at the top with comments
- If necessary, handle dynamically loading elements with MutationObserver or setTimeout

Return to me a complete code block without detailed explanations.`,
      },
    ];

    const grid = document.getElementById('promptCards');
    if (!grid) return;

    grid.innerHTML = PROMPTS.map((p, i) => `
      <div class="prompt-card">
        <div class="prompt-card-label">${this.esc(p.label)}</div>
        <div class="prompt-card-title">${this.esc(p.title)}</div>
        <div class="prompt-card-preview">${this.esc(p.preview)}</div>
        <div class="prompt-card-footer">
          <button class="copy-prompt-btn" data-idx="${i}">⎘ Copy Prompt</button>
          <a class="open-ai-btn" href="https://chatgpt.com" target="_blank">↗ Open ChatGPT</a>
        </div>
      </div>
    `).join('');

    grid.querySelectorAll('.copy-prompt-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.idx);
        navigator.clipboard.writeText(PROMPTS[idx].prompt).then(() => {
          const orig = btn.textContent;
          btn.textContent = '✓ Copied!';
          btn.style.background = 'rgba(45,212,160,.15)';
          btn.style.borderColor = 'rgba(45,212,160,.3)';
          btn.style.color = 'var(--success)';
          setTimeout(() => {
            btn.textContent = orig;
            btn.style.background = '';
            btn.style.borderColor = '';
            btn.style.color = '';
          }, 2000);
          this.toast('Prompt copied! Paste into ChatGPT ✓', 'success');
        });
      });
    });
  }

  /* ── URL PARAMS ── */
  checkUrlParams() {
    const p = new URLSearchParams(location.search);
    if (p.has('tab')) {
      this.goTo(p.get('tab'));
    }
    if (p.has('edit')) {
      const id = p.get('edit');
      setTimeout(() => { if (this.scripts[id]) this.openModal(id); }, 300);
    }
    if (p.has('action') && p.get('action') === 'add') {
      p.delete('action');
      const query = p.toString();
      history.replaceState(null, '', location.pathname + (query ? '?' + query : '') + location.hash);
      setTimeout(() => this.openModal(), 200);
    }
  }

  /* ── HELPERS ── */
  makeOverlay() {
    const div = document.createElement('div');
    div.className = 'modal-overlay';
    div.innerHTML = '<div class="modal"></div>';
    return div;
  }

  send(msg, cb) {
    chrome.runtime.sendMessage(msg, res => {
      if (chrome.runtime.lastError) console.warn(chrome.runtime.lastError.message);
      cb(res || {});
    });
  }

  esc(t) {
    const d = document.createElement('div');
    d.textContent = String(t ?? '');
    return d.innerHTML;
  }

  toast(msg, type = '', dur = 2500) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.className = `toast show${type ? ' ' + type : ''}`;
    clearTimeout(this._tt);
    this._tt = setTimeout(() => el.classList.remove('show'), dur);
  }
}

const optionsManager = new OptionsManager();
window._om = optionsManager;

// Auto-refresh when storage changes from any source (popup, content script...)
chrome.storage.local.onChanged.addListener((changes) => {
  if (changes.userScripts) {
    optionsManager.scripts  = changes.userScripts.newValue || {};
    optionsManager.filtered = { ...optionsManager.scripts };
    optionsManager.renderGrid();
    optionsManager.updateStats();
  }
});
