/**
 * ScriptRunner - Content script for the Injector Chrome extension
 * Combines script auto-execution with auto-scroll functionality
 */
class ScriptRunner {
  constructor() {
    this.scripts = {};
    this.executedScripts = new Set();
    this.pendingExecutions = new Map();
    this.lastUrl = location.href;
    this.autoScroller = null;
    // Persistent auto-scroll settings — survives settings-popup open/close and
    // is used as the source of truth for Start, mode switches, and slider edits.
    this.autoScrollSettings = {
      dir: "down",
      mode: "smooth",
      speed: 120,
      stepPx: 200,
    };
    this.autoScrollEnabled = false;
    this.autoRun = true;
    this.debug = false;
    this.start();
    this.loadHiddenSettings();
    this.loadAutoScrollSettings();
    this.watchSPANavigation();
    this.setupMessageListener();
  }

  /** Settings first: "Auto-run" decides whether anything may run at all. */
  async start() {
    try {
      const { settings } = await chrome.storage.local.get("settings");
      this.useSettings(settings);
    } catch {}
    this.loadScripts();
  }

  useSettings(settings) {
    this.autoRun = settings?.autoRun !== false;
    this.debug = Boolean(settings?.debugMode);
  }

  log(...args) {
    if (this.debug) console.log("[Injector]", ...args);
  }

  setupMessageListener() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      switch (message.action) {
        case "applyAutoScrollSettings":
          this.applyAutoScrollSettings(message.settings);
          sendResponse({ success: true });
          break;
        case "applyHiddenSettings":
          this.applyHiddenStyles(message.settings);
          sendResponse({ success: true });
          break;
        case "pickParts":
          InjectorPicker.start({
            hint: "Point at the part your script is about, then click it.",
            many: true,
            done: "Use these",
          }).then((parts) => sendResponse({ parts, url: location.href, title: document.title }));
          return true; // answered once the user has finished
        case "pickToHide":
          this.pickToHide();
          sendResponse({ success: true });
          break;

        default:
          sendResponse({ error: "Unknown action" });
      }
    });
  }

  async loadScripts() {
    try {
      chrome.runtime.sendMessage({ action: "getScripts" }, (response) => {
        if (!chrome.runtime.lastError && response && response.scripts) {
          this.scripts = response.scripts;
          this.log("Scripts loaded:", Object.keys(this.scripts).length);
          this.runScripts();
        }
      });
    } catch (error) {
      console.warn("Failed to load scripts:", error);
    }
  }

  runScripts() {
    if (!this.autoRun) {
      this.log("Auto-run is off, nothing started");
      return;
    }
    const currentUrl = window.location.href;

    Object.entries(this.scripts).forEach(([id, script]) => {
      // Scripts saved by early versions used the pattern as their key.
      if (script.enabled === false || !InjectorMatch.matches(currentUrl, script.pattern || id)) return;
      this.scheduleExecution(`${id}::${currentUrl}`, id);
    });
  }

  scheduleExecution(scriptKey, id) {
    if (this.executedScripts.has(scriptKey) || this.pendingExecutions.has(scriptKey)) return;

    const execute = () => {
      this.pendingExecutions.delete(scriptKey);
      if (this.executedScripts.has(scriptKey)) return;
      this.executedScripts.add(scriptKey);
      this.executeScript(id);
    };

    if (document.readyState === "loading") {
      this.pendingExecutions.set(scriptKey, null);
      document.addEventListener("DOMContentLoaded", execute, { once: true });
    } else {
      // Small delay to ensure dynamic content has rendered
      this.pendingExecutions.set(scriptKey, setTimeout(execute, 300));
    }
  }

  /**
   * Re-run scripts when a single-page app changes the address without loading
   * a page. This script lives in its own world, so patching history here would
   * never see the site's calls; the navigation event reaches both.
   */
  watchSPANavigation() {
    const check = () => this.onUrlChange();
    if (window.navigation) {
      window.navigation.addEventListener("currententrychange", check);
    } else {
      window.addEventListener("popstate", check);
      setInterval(check, 1000);
    }
  }

  onUrlChange() {
    // A plain #section link is the same page. "#/route" and "#!route" are not.
    const page = (href) => href.replace(/#(?![/!]).*$/, "");
    const changed = page(location.href) !== page(this.lastUrl);
    this.lastUrl = location.href;
    if (!changed) return;

    this.executedScripts.clear();
    this.pendingExecutions.forEach((t) => t && clearTimeout(t));
    this.pendingExecutions.clear();

    // Some apps update the address several times in a row; wait until it settles.
    clearTimeout(this.urlTimer);
    this.urlTimer = setTimeout(() => this.runScripts(), 500);
  }

  executeScript(id) {
    const name = this.scripts[id]?.name || id;
    chrome.runtime.sendMessage({ action: "runScript", scriptId: id }, (response) => {
      const error = chrome.runtime.lastError?.message || response?.error;
      if (error) console.warn(`[Injector] ${name}: ${error}`);
      else this.log("Ran:", name);
    });
  }

  async loadHiddenSettings() {
    try {
      chrome.runtime.sendMessage(
        { action: "getHiddenSettings", hostname: window.location.hostname },
        (response) => {
          if (response && response.settings) {
            this.applyHiddenStyles(response.settings);
          }
        },
      );
    } catch (error) {
      console.warn("Failed to load hidden settings:", error);
    }
  }

  /** Let the user click something away. Works like any other Hide selector. */
  async pickToHide() {
    const [part] = await InjectorPicker.start({ hint: "Click whatever you want gone. Arrow up selects more." });
    if (!part) return;
    const hostname = location.hostname;
    const ask = (message) => chrome.runtime.sendMessage(message);
    const { settings } = await ask({ action: "getHiddenSettings", hostname });
    const before = InjectorMatch.splitSelectors(settings?.selectors);
    const next = { enabled: true, selectors: [...new Set([...before, part.selector])].join(", ") };
    await ask({ action: "saveHiddenSettings", hostname, settings: next });
    this.applyHiddenStyles(next);
    this.showUndo("Hidden on this site.", async () => {
      const old = settings || { enabled: false, selectors: "" };
      await ask({ action: "saveHiddenSettings", hostname, settings: old });
      this.applyHiddenStyles(old);
    });
  }

  showUndo(message, undo) {
    document.getElementById("injector-undo")?.remove();
    const host = document.createElement("div");
    host.id = "injector-undo";
    host.style.cssText = "all:initial;position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647";
    const root = host.attachShadow({ mode: "open" });
    const bar = document.createElement("div");
    bar.setAttribute("role", "status");
    bar.style.cssText = "display:flex;align-items:center;gap:14px;padding:10px 10px 10px 18px;border-radius:0;background:#0d0d0d;color:#fff;font:500 15px/1.35 system-ui,sans-serif;";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Undo";
    button.style.cssText = "font:600 14px system-ui,sans-serif;min-height:38px;padding:0 14px;border:0;border-radius:0;background:#ff6b1a;color:#0d0d0d;cursor:pointer";
    button.addEventListener("click", () => {
      undo();
      host.remove();
    });
    bar.append(message, button);
    root.append(bar);
    document.body.append(host);
    setTimeout(() => host.remove(), 8000);
  }

  applyHiddenStyles(settings) {
    const styleId = "web-customizer-hidden-styles";
    let styleEl = document.getElementById(styleId);
    const selectors = settings.enabled
      ? InjectorMatch.splitSelectors(settings.selectors).filter(InjectorMatch.isSelector)
      : [];

    if (!selectors.length) {
      if (styleEl) styleEl.remove();
      return;
    }

    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = styleId;
      (document.head || document.documentElement).appendChild(styleEl);
    }

    // Invalid selectors were dropped above, so one typo cannot cancel the rest.
    styleEl.textContent = selectors
      .map((selector) => `${selector} { display: none !important; }`)
      .join("\n");
    this.log("Hidden:", selectors.join(", "));
  }

  async loadAutoScrollSettings() {
    try {
      chrome.runtime.sendMessage(
        { action: "getAutoScrollSettings", hostname: window.location.hostname },
        (response) => {
          if (response && response.settings) {
            this.applyAutoScrollSettings(response.settings);
          }
        },
      );
    } catch (error) {
      console.warn("Failed to load auto scroll settings:", error);
    }
  }

  /**
   * React to a fresh auto-scroll settings payload from the popup. Accepts a
   * full settings object — { enabled, mode, dir, speed, stepPx } — and:
   *
   *   - merges non-enabled fields into this.autoScrollSettings (used as
   *     defaults for next start)
   *   - propagates live changes into a running scroller via update() so a
   *     mode/dir/speed change in the popup applies without user toggling off+on
   *   - on enable=true: shows on-page controls AND auto-starts the scroller
   *     so the user doesn't have to click the on-page ▶ as a second step
   *   - on enable=false: stops + hides controls
   */
  applyAutoScrollSettings(settings) {
    if (!settings) return;

    this.autoScrollEnabled = Boolean(settings.enabled);

    // Merge persisted fields (skip enabled — that one drives start/stop below)
    ["mode", "dir", "speed", "stepPx"].forEach((k) => {
      if (settings[k] !== undefined) this.autoScrollSettings[k] = settings[k];
    });

    if (settings.enabled) {
      if (!this.scrollPanel) this.showAutoScrollControls();
      if (this.autoScroller) {
        this.autoScroller.update({ ...this.autoScrollSettings });
      } else {
        this.startAutoScroll();
      }
      this.syncScrollPanel();
    } else {
      this.stopAutoScroll();
      this.hideAutoScrollControls();
    }
  }

  persistAutoScrollSettings() {
    chrome.runtime.sendMessage({
      action: "saveAutoScrollSettings",
      hostname: window.location.hostname,
      settings: {
        ...this.autoScrollSettings,
        enabled: this.autoScrollEnabled,
      },
    });
  }

  /**
   * Floating controls. They live in a shadow root, so the site's CSS cannot
   * break them and theirs cannot leak into the site.
   */
  showAutoScrollControls() {
    this.hideAutoScrollControls();

    const host = document.createElement("div");
    host.id = "injector-autoscroll-controls";
    host.style.cssText = "all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483646";
    const root = host.attachShadow({ mode: "open" });
    const choice = (name, values) =>
      `<fieldset><legend>${name}</legend><div class="seg">${values
        .map((v) => `<button type="button" data-set="${name === "Mode" ? "mode" : "dir"}" data-value="${v}">${v[0].toUpperCase() + v.slice(1)}</button>`)
        .join("")}</div></fieldset>`;

    root.innerHTML = `
      <style>
        :host { color-scheme: light; }
        * { box-sizing: border-box; }
        .wrap { font: 14px/1.4 system-ui, sans-serif; color: #0d0d0d; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
        .bar, .panel { background: #e4e4e1; border: 1.5px solid #0d0d0d; border-radius: 0; }
        .bar { display: flex; gap: 4px; padding: 4px; }
        button { font: 600 13px system-ui, sans-serif; color: #0d0d0d; cursor: pointer; border: 0; border-radius: 0; background: transparent; }
        .bar button { height: 38px; padding: 0 12px; display: flex; align-items: center; gap: 8px; }
        .bar button:hover, .seg button:hover { background: #d4d4cf; }
        .bar [data-on="true"], .bar [data-on="true"]:hover { background: #ff6b1a; }
        .seg [aria-pressed="true"], .seg [aria-pressed="true"]:hover { background: #0d0d0d; color: #fff; }
        button:focus-visible, input:focus-visible { outline: 2px solid #0d0d0d; outline-offset: 2px; }
        svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: square; stroke-linejoin: miter; }
        .panel { width: 272px; padding: 14px; }
        .panel[hidden] { display: none; }
        fieldset { border: 0; margin: 0 0 14px; padding: 0; }
        legend, label { padding: 0; margin-bottom: 6px; font-weight: 600; display: flex; justify-content: space-between; width: 100%; }
        output { font-variant-numeric: tabular-nums; font-weight: 400; color: #4a4a47; }
        .seg { display: flex; background: #d4d4cf; border-radius: 0; }
        .seg button { flex: 1; height: 32px; border-radius: 0; }
        input { width: 100%; margin: 0 0 12px; accent-color: #0d0d0d; display: block; }
        .step[hidden] { display: none; }
        p { margin: 0; font-size: 12px; color: #4a4a47; }
      </style>
      <div class="wrap">
        <div class="panel" hidden>
          ${choice("Mode", ["smooth", "step", "loop"])}
          ${choice("Direction", ["down", "up"])}
          <label for="speed">Speed <output data-out="speed"></output></label>
          <input id="speed" data-range="speed" type="range" min="20" max="800" step="10">
          <div class="step">
            <label for="step">Step size <output data-out="stepPx"></output></label>
            <input id="step" data-range="stepPx" type="range" min="50" max="1000" step="10">
          </div>
          <p>Press Esc to pause.</p>
        </div>
        <div class="bar">
          <button type="button" class="play"></button>
          <button type="button" class="more" aria-expanded="false" aria-label="Auto-scroll settings" title="Auto-scroll settings">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg>
          </button>
        </div>
      </div>`;

    const panel = root.querySelector(".panel");
    const more = root.querySelector(".more");
    const openPanel = (open) => {
      panel.hidden = !open;
      more.setAttribute("aria-expanded", String(open));
    };
    more.addEventListener("click", () => openPanel(panel.hidden));
    root.querySelector(".play").addEventListener("click", () => this.toggleAutoScroll());

    root.querySelectorAll("[data-set]").forEach((button) => {
      button.addEventListener("click", () => {
        this.changeAutoScroll({ [button.dataset.set]: button.dataset.value });
        this.persistAutoScrollSettings();
      });
    });
    root.querySelectorAll("[data-range]").forEach((input) => {
      input.addEventListener("input", () =>
        this.changeAutoScroll({ [input.dataset.range]: Number(input.value) }),
      );
      input.addEventListener("change", () => this.persistAutoScrollSettings());
    });

    this.onOutsidePress = (event) => {
      if (!event.composedPath().includes(host)) openPanel(false);
    };
    this.onEscape = (event) => {
      if (event.key === "Escape" && this.autoScroller) this.toggleAutoScroll();
    };
    document.addEventListener("pointerdown", this.onOutsidePress, true);
    document.addEventListener("keydown", this.onEscape, true);

    this.scrollPanel = { host, root };
    this.syncScrollPanel();
    const mount = () => {
      if (this.scrollPanel?.host === host) document.body.appendChild(host);
    };
    if (document.body) mount();
    else document.addEventListener("DOMContentLoaded", mount, { once: true });
  }

  hideAutoScrollControls() {
    if (!this.scrollPanel) return;
    this.scrollPanel.host.remove();
    this.scrollPanel = null;
    document.removeEventListener("pointerdown", this.onOutsidePress, true);
    document.removeEventListener("keydown", this.onEscape, true);
  }

  /** Draw the controls from the current state; the only place that does. */
  syncScrollPanel() {
    if (!this.scrollPanel) return;
    const { root } = this.scrollPanel;
    const s = this.autoScrollSettings;
    const running = this.autoScroller !== null;
    const play = root.querySelector(".play");
    play.dataset.on = String(running);
    const icon = running ? '<path d="M8 5v14M16 5v14"/>' : '<path d="M7 5l12 7-12 7z"/>';
    play.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${running ? "Pause scrolling" : "Start scrolling"}`;
    root.querySelectorAll("[data-set]").forEach((b) =>
      b.setAttribute("aria-pressed", String(s[b.dataset.set] === b.dataset.value)),
    );
    root.querySelectorAll("[data-range]").forEach((i) => (i.value = s[i.dataset.range]));
    root.querySelector('[data-out="speed"]').textContent = `${s.speed} px/s`;
    root.querySelector('[data-out="stepPx"]').textContent = `${s.stepPx} px`;
    root.querySelector(".step").hidden = s.mode !== "step";
  }

  changeAutoScroll(change) {
    Object.assign(this.autoScrollSettings, change);
    if (this.autoScroller) this.autoScroller.update(change);
    this.syncScrollPanel();
  }

  toggleAutoScroll() {
    if (this.autoScroller) this.stopAutoScroll();
    else this.startAutoScroll();
    this.syncScrollPanel();
  }

  // ==================== AUTO-SCROLL FUNCTIONALITY ====================
  
  startAutoScroll() {
    this.stopAutoScroll();
    this.autoScroller = new AutoScroller(this.autoScrollSettings);
    this.log("Auto-scroll started");
  }

  stopAutoScroll() {
    if (!this.autoScroller) return;
    this.autoScroller.stop();
    this.autoScroller = null;
    this.log("Auto-scroll stopped");
  }
}

// ==================== AUTO-SCROLLER CLASS ====================

class AutoScroller {
  constructor({ dir = "down", mode = "smooth", speed = 120, stepPx = 200 }) {
    Object.assign(this, { dir, mode, speed, stepPx });
    this.start();
  }

  start() {
    this.lastTime = performance.now();
    this.position = window.scrollY;
    if (this.mode === "step") {
      this.stepInterval = setInterval(() => this.move(this.stepPx, "smooth"), 1000);
      return;
    }
    const frame = (now) => {
      // Cap the gap so returning to a background tab does not jump the page.
      const seconds = Math.min((now - this.lastTime) / 1000, 0.1);
      this.lastTime = now;
      this.move(this.speed * Math.max(seconds, 0), "instant");
      this.animationFrame = requestAnimationFrame(frame);
    };
    this.animationFrame = requestAnimationFrame(frame);
  }

  move(distance, behavior) {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (max <= 0) return;
    // The browser rounds scrollY, so keep the exact position here. If the
    // reader scrolled by hand, carry on from where they are.
    if (behavior === "smooth" || Math.abs(window.scrollY - this.position) > 2) {
      this.position = window.scrollY;
    }
    const next = this.position + (this.dir === "down" ? distance : -distance);
    if (this.mode === "loop" && next >= max && this.dir === "down") this.position = 0;
    else if (this.mode === "loop" && next <= 0 && this.dir === "up") this.position = max;
    else this.position = Math.min(Math.max(next, 0), max);
    window.scrollTo({ top: this.position, behavior });
  }

  update(change) {
    const modeChanged = change.mode && change.mode !== this.mode;
    Object.assign(this, change);
    if (modeChanged) {
      this.stop();
      this.start();
    }
  }

  stop() {
    cancelAnimationFrame(this.animationFrame);
    clearInterval(this.stepInterval);
  }
}

// ==================== INITIALIZATION ====================

const scriptRunner = new ScriptRunner();

// Keep open tabs up to date when something changes in the popup or the manager.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;

  // New code is used from the next page or address change. It is not run right
  // away: that would fire scripts in every open tab each time you press Save.
  if (changes.userScripts) scriptRunner.scripts = changes.userScripts.newValue || {};
  if (changes.settings) scriptRunner.useSettings(changes.settings.newValue);

  const host = window.location.hostname;
  const hidden = changes.hiddenSettings?.newValue?.[host];
  if (hidden) scriptRunner.applyHiddenStyles(hidden);

  // Other tabs of the same site stop with this one, but never start by themselves.
  const scroll = changes.autoScrollSettings?.newValue?.[host];
  if (scroll && !scroll.enabled) scriptRunner.applyAutoScrollSettings(scroll);
});
