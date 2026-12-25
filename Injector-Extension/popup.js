/** Ready-made selector lists for the Hide tab. */
const HIDE_PRESETS = {
  // Whole-word matches only: "[id*=ad-]" also hits "thread-1" and "upload-area".
  ads: [
    'ins.adsbygoogle', '[data-ad]', '[data-ad-slot]', '[data-google-query-id]',
    '[id^="google_ads"]', '[id^="div-gpt-ad"]', '[id^="ad-"]', '[id^="ads-"]',
    '[id$="-ad"]', '[id$="-ads"]', '[id*="-ad-"]', '[id*="_ad_"]',
    '[class~="ad"]', '[class~="ads"]', '[class^="ad-"]', '[class*=" ad-"]',
    '[class^="ads-"]', '[class*=" ads-"]', '[class*="-ads"]',
    '[class*="-ad-"]', '[class*="advert"]', '[class*="banner-ad"]', '[class*="sponsored"]',
    '[class*="promo-banner"]', '[class*="sticky-ad"]',
  ],
  cookies: [
    '[class*="cookie-banner"]', '[id*="cookie-banner"]',
    '[class*="cookie-consent"]', '[id*="cookie-consent"]',
    '[class*="gdpr"]', '[id*="gdpr"]',
    '#onetrust-banner-sdk', '#CybotCookiebotDialog', '.cc-window',
  ],
  newsletters: [
    '[class*="newsletter-modal"]', '[id*="newsletter-modal"]',
    '[class*="subscribe-modal"]', '[id*="subscribe-modal"]',
    '[class*="signup-modal"]', '[class*="email-capture"]',
    '[class*="popup-newsletter"]',
  ],
};

/** The list used up to 2.1.1, so sites saved with it can be recognised. */
const OLD_ADS = [
  '[id*="ad-"]', '[id*="-ad"]', '[id*="_ad"]',
  '[id*="ads"]', '[id*="banner"]', '[id*="popup"]',
  '[class*="advert"]', '[class*="ads-"]', '[class*="-ads"]',
  '[class*="ad-container"]', '[class*="ad-wrapper"]',
  '[class*="banner-ads"]', '[class*="sponsored"]',
  '[class*="promo-banner"]', '[class*="sticky-ad"]',
  '[data-ad]', '[data-ad-slot]', '[data-google-query-id]',
  'ins.adsbygoogle',
];

class PopupManager {
  constructor() {
    this.scripts = {};
    this.lastRun = {};
    this.query = "";
    this.tab = null;
    this.scroll = { enabled: false, mode: "smooth", dir: "down", speed: 120, stepPx: 200 };
    InjectorUI.paintIcons();
    this.setupTabs();
    this.setupScripts();
    this.setupHide();
    this.setupScroll();
    this.load();
  }

  $(id) {
    return document.getElementById(id);
  }

  openManager(query = "") {
    chrome.tabs.create({ url: chrome.runtime.getURL("options.html") + query });
  }

  /* ── LOAD ── */
  async load() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    this.tab = tab || null;
    const url = tab?.url || "";
    const usable = /^https?:/.test(url) && !/^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/.test(url);
    this.$("site").hidden = !usable;
    this.$("blocked").hidden = usable;
    if (!usable) {
      this.$("siteUrl").textContent = "Injector";
      return;
    }

    this.host = new URL(url).hostname;
    this.$("siteUrl").textContent = this.host.replace(/^www\./, "");
    this.$("siteUrl").title = url;

    const [hide, scroll] = await Promise.all([
      InjectorUI.send({ action: "getHiddenSettings", hostname: this.host }),
      InjectorUI.send({ action: "getAutoScrollSettings", hostname: this.host }),
      this.loadScripts(),
    ]);
    this.$("hideToggle").checked = Boolean(hide.settings?.enabled);
    this.$("hideInput").value = this.savedSelectors = hide.settings?.selectors || "";
    Object.assign(this.scroll, scroll.settings);
    this.drawHide();
    this.drawScroll();
  }

  /** One line under the site name: everything Injector is doing here. */
  drawState() {
    const running = this.matching().filter((s) => s.enabled !== false).length;
    const hiding = this.$("hideToggle").checked && this.$("hideInput").value.trim() !== "";
    const parts = [];
    if (running) parts.push(`${running} script${running > 1 ? "s" : ""} on`);
    if (hiding) parts.push("hiding things");
    if (this.scroll.enabled) parts.push("scrolling");
    const text = parts.join(", ") || "Nothing changed here";
    this.$("siteState").textContent = text[0].toUpperCase() + text.slice(1);

    const live = { scripts: running > 0, hide: hiding, autoscroll: this.scroll.enabled };
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("on", live[t.dataset.tab]));
    this.$("panel-hide").classList.toggle("hiding", hiding);
    document.body.classList.toggle("live", parts.length > 0);
  }

  /** Tell the open page about a change. Pages opened before install do not listen. */
  tellPage(message) {
    chrome.tabs.sendMessage(this.tab.id, message).catch(() => {
      InjectorUI.toast("Saved. Reload the page to see it.");
    });
  }

  /* ── TABS ── */
  setupTabs() {
    const tabs = [...document.querySelectorAll(".tab")];
    const show = (tab) => {
      tabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle("active", active);
        t.setAttribute("aria-selected", String(active));
        t.tabIndex = active ? 0 : -1;
        this.$(`panel-${t.dataset.tab}`).classList.toggle("active", active);
      });
    };
    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => show(tab));
      tab.addEventListener("keydown", (e) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!step) return;
        const next = tabs[(i + step + tabs.length) % tabs.length];
        show(next);
        next.focus();
      });
    });
    show(tabs[0]);
  }

  /* ── SCRIPTS ── */
  setupScripts() {
    this.$("settingsBtn").addEventListener("click", () => this.openManager());
    this.$("blockedManage").addEventListener("click", () => this.openManager());
    this.$("addBtn").addEventListener("click", () =>
      this.openManager("?action=add&site=" + encodeURIComponent(this.host || "")),
    );
    this.$("askBtn").addEventListener("click", () => {
      const query = new URLSearchParams({ tab: "ask", page: this.tab.id, url: this.tab.url, title: this.tab.title || "" });
      this.openManager("?" + query);
    });
    this.$("searchInput").addEventListener("input", (e) => {
      this.query = e.target.value.trim().toLowerCase();
      this.drawScripts();
    });
  }

  async loadScripts() {
    const { userScripts, lastRun } = await chrome.storage.local.get(["userScripts", "lastRun"]);
    this.scripts = userScripts || {};
    this.lastRun = lastRun || {};
    this.drawScripts();
  }

  matching() {
    const url = this.tab?.url || "";
    return Object.entries(this.scripts)
      .filter(([id, s]) => InjectorMatch.matches(url, s.pattern || id))
      .map(([id, s]) => ({ ...s, id }));
  }

  drawScripts() {
    const list = this.$("scriptsList");
    const all = this.matching();
    this.$("searchWrap").hidden = all.length < 6;
    const found = all.filter((s) => `${s.name} ${s.description || ""}`.toLowerCase().includes(this.query));
    list.replaceChildren();

    if (!found.length) {
      const item = document.createElement("li");
      item.className = "empty";
      item.innerHTML = all.length
        ? `<h2>No script matches</h2><p>Try another word.</p>`
        : `<h2>No scripts for this site</h2><p>Start from a ready-made template, or write your own.</p>
           <button class="btn" type="button">Browse templates</button>`;
      item.querySelector("button")?.addEventListener("click", () => this.openManager("?tab=templates"));
      list.appendChild(item);
    } else {
      found.forEach((script) => list.appendChild(this.row(script)));
    }
    this.drawState();
  }

  row(script) {
    const { icon, esc } = InjectorUI;
    const run = this.lastRun[script.id];
    const when = run && this.ago(run.at);
    const failed = when && run.status === "error";
    const sub = failed ? run.error || "Failed" : when ? `Ran ${when}` : script.description || "Not run yet";

    const li = document.createElement("li");
    li.className = "script";
    li.innerHTML = `
      <div><div class="script-name" title="${esc(script.name)}">${esc(script.name)}</div>
        <div class="script-sub ${failed ? "error" : ""}" title="${esc(sub)}">${esc(sub)}</div></div>
      <button class="icon-btn run" type="button" title="Run now" aria-label="Run ${esc(script.name)} now">${icon("play")}</button>
      <button class="icon-btn more" type="button" title="More" aria-label="More for ${esc(script.name)}" aria-haspopup="menu" aria-expanded="false">${icon("more")}</button>
      <input type="checkbox" class="switch" aria-label="Run ${esc(script.name)} automatically" ${script.enabled !== false ? "checked" : ""}>`;

    const toggle = li.querySelector(".switch");
    toggle.addEventListener("change", async () => {
      const res = await InjectorUI.send({ action: "toggleScript", scriptId: script.id, enabled: toggle.checked });
      if (res.error) return InjectorUI.toast(res.error, "error");
      InjectorUI.toast(toggle.checked ? "On. Reload the page or press Run." : "Off from the next page load");
    });
    li.querySelector(".run").addEventListener("click", (e) => this.run(script, e.currentTarget));
    const more = li.querySelector(".more");
    more.addEventListener("click", () =>
      InjectorUI.menu(more, [
        { label: "Edit", icon: "edit", run: () => this.openManager("?edit=" + encodeURIComponent(script.id)) },
        { label: "Delete", icon: "trash", danger: true, run: () => this.remove(script) },
      ]),
    );
    return li;
  }

  ago(time) {
    const s = Math.floor((Date.now() - time) / 1000);
    if (!time || s < 0 || s > 86400) return null;
    if (s < 10) return "just now";
    if (s < 60) return `${s}s ago`;
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    return `${Math.floor(s / 3600)} h ago`;
  }

  async run(script, button) {
    button.disabled = true;
    button.classList.add("busy");
    const res = await InjectorUI.send({ action: "runScript", tabId: this.tab.id, scriptId: script.id, manual: true });
    if (res.error) InjectorUI.toast(res.error, "error");
    else InjectorUI.toast(`Ran “${script.name}”`);
    await this.loadScripts();
  }

  async remove(script) {
    const yes = await InjectorUI.ask({
      title: "Delete this script?",
      text: `“${script.name}” will be gone for good. Export a backup first if you might need it.`,
      yes: "Delete",
      danger: true,
    });
    if (!yes) return;
    const res = await InjectorUI.send({ action: "deleteScript", scriptId: script.id });
    InjectorUI.toast(res.error || "Deleted", res.error ? "error" : "");
  }

  /* ── HIDE ── */
  setupHide() {
    const input = this.$("hideInput");
    this.$("pickBtn").addEventListener("click", async () => {
      try {
        await chrome.tabs.sendMessage(this.tab.id, { action: "pickToHide" });
        window.close();
      } catch {
        InjectorUI.toast("Reload the page first, then try again.", "error");
      }
    });
    this.$("hideToggle").addEventListener("change", () => this.saveHide());
    this.$("saveHideBtn").addEventListener("click", () => {
      this.$("hideToggle").checked = true;
      this.saveHide();
    });
    input.addEventListener("input", () => this.drawHide());

    document.querySelectorAll(".chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const current = InjectorMatch.splitSelectors(input.value);
        const items = this.chipItems(chip);
        const next = this.chipOn(chip, current)
          ? current.filter((c) => !items.includes(c) && !(chip.dataset.preset === "ads" && OLD_ADS.includes(c)))
          : [...new Set([...current, ...items])];
        // Picking something to hide means you want it hidden now.
        if (next.length > current.length) this.$("hideToggle").checked = true;
        input.value = next.join(", ");
        this.saveHide();
      });
    });
  }

  chipItems(chip) {
    return chip.dataset.preset ? HIDE_PRESETS[chip.dataset.preset] : [chip.dataset.add];
  }

  chipOn(chip, current) {
    const has = (items) => items.every((i) => current.includes(i));
    return has(this.chipItems(chip)) || (chip.dataset.preset === "ads" && has(OLD_ADS));
  }

  drawHide() {
    const text = this.$("hideInput").value;
    const current = InjectorMatch.splitSelectors(text);
    document.querySelectorAll(".chip").forEach((chip) =>
      chip.setAttribute("aria-pressed", String(this.chipOn(chip, current))),
    );
    const wrong = current.filter((s) => !InjectorMatch.isSelector(s));
    const note = this.$("hideNote");
    note.classList.toggle("error", wrong.length > 0);
    note.textContent = wrong.length
      ? `Not a valid selector, so it is skipped: ${wrong.join(", ")}`
      : "Separate them with commas.";
    this.$("saveHideBtn").disabled = text.trim() === (this.savedSelectors || "").trim();
    this.drawState();
  }

  async saveHide() {
    const settings = {
      enabled: this.$("hideToggle").checked,
      selectors: this.$("hideInput").value.trim(),
    };
    const res = await InjectorUI.send({ action: "saveHiddenSettings", hostname: this.host, settings });
    if (res.error) return InjectorUI.toast(res.error, "error");
    this.savedSelectors = settings.selectors;
    this.drawHide();
    this.tellPage({ action: "applyHiddenSettings", settings });
  }

  /* ── SCROLL ── */
  setupScroll() {
    const slider = this.$("asSpeedSlider");
    const change = (patch) => {
      Object.assign(this.scroll, patch);
      this.drawScroll();
      this.saveScroll();
    };
    this.$("autoScrollToggle").addEventListener("change", (e) => change({ enabled: e.target.checked }));
    document.querySelectorAll(".as-mode-btn").forEach((b) => b.addEventListener("click", () => change({ mode: b.dataset.mode })));
    document.querySelectorAll(".as-dir-btn").forEach((b) => b.addEventListener("click", () => change({ dir: b.dataset.dir })));
    slider.addEventListener("input", () => {
      this.scroll.speed = Number(slider.value);
      this.drawScroll();
    });
    // Save on release, not on every pixel of the drag.
    slider.addEventListener("change", () => this.saveScroll());
  }

  drawScroll() {
    const s = this.scroll;
    this.$("autoScrollToggle").checked = Boolean(s.enabled);
    this.$("asSpeedSlider").value = s.speed;
    this.$("asSpeedValue").textContent = `${s.speed} px/s`;
    const press = (selector, key) =>
      document.querySelectorAll(selector).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset[key] === s[key])));
    press(".as-mode-btn", "mode");
    press(".as-dir-btn", "dir");
    this.drawState();
  }

  async saveScroll() {
    const settings = { ...this.scroll };
    const res = await InjectorUI.send({ action: "saveAutoScrollSettings", hostname: this.host, settings });
    if (res.error) return InjectorUI.toast(res.error, "error");
    this.tellPage({ action: "applyAutoScrollSettings", settings });
  }
}

const popup = new PopupManager();

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.userScripts || changes.lastRun) && popup.host) popup.loadScripts();
});
