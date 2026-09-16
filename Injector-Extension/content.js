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
    this.loadScripts();
    this.loadHiddenSettings();
    this.loadAutoScrollSettings();
    this.watchSPANavigation();
    this.setupMessageListener();
  }

  setupMessageListener() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      switch (message.action) {
        case "executeScriptInMainWorld":
          this.executeUserScript(message.code, message.scriptId);
          sendResponse({ success: true });
          break;

        case "asStart":
          this.startAutoScroll(message);
          sendResponse({ ok: true });
          break;

        case "asStop":
          this.stopAutoScroll();
          sendResponse({ ok: true });
          break;

        case "asUpdate":
          this.updateAutoScroll(message);
          sendResponse({ ok: true });
          break;

        case "asQuery":
          sendResponse({ running: this.autoScroller !== null });
          break;

        case "asProgress":
          sendResponse({ pct: this.autoScroller ? this.autoScroller.getProgress() : 0 });
          break;

        case "getAutoScrollSettings":
          this.getAutoScrollSettings(message.hostname, sendResponse);
          break;

        case "saveAutoScrollSettings":
          this.saveAutoScrollSettings(message.hostname, message.settings, sendResponse);
          break;
        case "applyAutoScrollSettings":
          this.applyAutoScrollSettings(message.settings);
          sendResponse({ success: true });
          break;
        case "applyHiddenSettings":
          this.applyHiddenStyles(message.settings);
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
          console.log("Injector: Scripts loaded:", Object.keys(this.scripts).length);
          this.runScripts();
        }
      });
    } catch (error) {
      console.warn("Failed to load scripts:", error);
    }
  }

  runScripts() {
    const currentUrl = window.location.href;

    Object.entries(this.scripts).forEach(([id, script]) => {
      // Use script.pattern instead of key
      const pattern = script.pattern || id; // fallback for old scripts (legacy)

      if (
        script.enabled !== false &&
        this.urlMatchesPattern(currentUrl, pattern)
      ) {
        const scriptKey = `${id}::${currentUrl}`;

        if (!this.executedScripts.has(scriptKey)) {
          this.scheduleExecution(
            scriptKey,
            script.code,
            pattern,
            script.name,
            id,
            script.executionContext,
          );
        }
      }
    });
  }

  scheduleExecution(scriptKey, code, pattern, name, id, executionContext) {
    if (this.executedScripts.has(scriptKey)) return;

    // Clear pending if any
    if (this.pendingExecutions.has(scriptKey)) {
      clearTimeout(this.pendingExecutions.get(scriptKey));
      this.pendingExecutions.delete(scriptKey);
    }

    const execute = () => {
      if (this.executedScripts.has(scriptKey)) return; // guard double-run
      this.executedScripts.add(scriptKey);
      this.executeScript(code, pattern, name, id, executionContext);
    };

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", execute, { once: true });
    } else {
      // Small delay to ensure dynamic content has rendered
      const timer = setTimeout(execute, 300);
      this.pendingExecutions.set(scriptKey, timer);
    }
  }

  /**
   * Monitor SPA navigation (URL changes without page reload)
   * Only re-run scripts when URL actually changes
   */
  watchSPANavigation() {
    // Patch pushState / replaceState
    const patchHistory = (method) => {
      const original = history[method];
      history[method] = (...args) => {
        original.apply(history, args);
        this.onUrlChange();
      };
    };
    patchHistory("pushState");
    patchHistory("replaceState");

    // popstate (back/forward)
    window.addEventListener("popstate", () => this.onUrlChange());
  }

  onUrlChange() {
    const newUrl = location.href;
    if (newUrl === this.lastUrl) return;
    this.lastUrl = newUrl;

    // Clear executed set to let scripts run again on new page
    this.executedScripts.clear();
    this.pendingExecutions.forEach((t) => clearTimeout(t));
    this.pendingExecutions.clear();

    // Small delay for SPA to finish rendering content
    setTimeout(() => this.runScripts(), 500);
  }

  urlMatchesPattern(url, pattern) {
    try {
      if (!pattern) return false;
      if (pattern === "*") return true;
      if (pattern.includes("*")) {
        const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const regexString = "^" + escaped.replace(/\\\*/g, ".*") + "$";
        return new RegExp(regexString).test(url);
      }
      return url.includes(pattern);
    } catch (error) {
      console.warn("URL matching error:", pattern, error);
      return false;
    }
  }

  executeScript(code, pattern, name, id, executionContext = "main") {
    if (executionContext === "isolated") {
      this.executeUserScript(code, id || name);
      return;
    }

    chrome.runtime.sendMessage(
      { action: "executeScriptInMainWorld", code, scriptId: id || name },
      (response) => {
        if (chrome.runtime.lastError) {
          console.error(
            `Injector: Script failed for ${pattern}:`,
            chrome.runtime.lastError.message,
          );
        } else if (response && response.error) {
          console.error(`Injector: Script failed for ${pattern}:`, response.error);
        } else {
          console.log(`Injector: Script executed: ${name}`);
        }
      },
    );
  }

  executeUserScript(code, scriptId) {
    try {
      const injectorApi = Object.freeze({
        request: (request) => this.requestNetwork(scriptId, request),
      });
      const scriptFunction = new Function("Injector", code);
      scriptFunction(injectorApi);
      console.log(`Injector: User script executed: ${scriptId}`);
    } catch (error) {
      console.error(`Injector: Error executing script ${scriptId}:`, error);
    }
  }

  requestNetwork(scriptId, request) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(
        { action: "networkRequest", scriptId, request },
        (response) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
          } else if (response?.success) {
            resolve(response);
          } else {
            reject(new Error(response?.error || "Network request failed"));
          }
        },
      );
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

  applyHiddenStyles(settings) {
    const styleId = "web-customizer-hidden-styles";
    let styleEl = document.getElementById(styleId);

    if (!settings.enabled || !settings.selectors) {
      if (styleEl) styleEl.remove();
      return;
    }

    const selectors = settings.selectors
      .split(",")
      .map((s) => {
        s = s.trim();
        return s || null;
      })
      .filter(Boolean)
      .join(", ");

    if (!selectors) {
      if (styleEl) styleEl.remove();
      return;
    }

    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }

    styleEl.textContent = `${selectors} { display: none !important; }`;
    console.log("Injector: Hidden elements applied:", selectors);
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

  getAutoScrollSettings(hostname, callback) {
    chrome.storage.local.get("autoScrollSettings", (result) => {
      const settings = result.autoScrollSettings || {};
      const siteSettings = settings[hostname] || { enabled: false };
      callback({ settings: siteSettings });
    });
  }

  saveAutoScrollSettings(hostname, settings, callback) {
    chrome.storage.local.get("autoScrollSettings", (result) => {
      const allSettings = result.autoScrollSettings || {};
      allSettings[hostname] = settings;
      chrome.storage.local.set({ autoScrollSettings: allSettings }, () => {
        callback({ success: true });
        // Apply settings immediately
        this.applyAutoScrollSettings(settings);
      });
    });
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
      // Ensure floating controls are present
      if (!document.getElementById("injector-autoscroll-controls")) {
        this.showAutoScrollControls();
      }
      // Start or update the actual scroller
      if (this.autoScroller) {
        this.autoScroller.update({ ...this.autoScrollSettings });
      } else {
        this.startAutoScroll({ ...this.autoScrollSettings });
        // Sync the on-page ▶/⏸ button visual to "running" state (danger color)
        const btn = document.getElementById("injector-autoscroll-startstop");
        if (btn) {
          btn.innerHTML = `<span style="font-size: 18px;">⏸</span>`;
          btn.title = "Pause Auto-Scroll";
          btn.style.background = "#b52b47";
          btn.style.boxShadow = "0 4px 12px rgba(181, 43, 71, 0.24)";
        }
      }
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

  showAutoScrollControls() {
    // Remove existing controls
    this.hideAutoScrollControls();

    // Create controls container
    const controls = document.createElement("div");
    controls.id = "injector-autoscroll-controls";
    controls.style.cssText = `
      position: fixed; bottom: 20px; right: 20px; z-index: 999999;
      display: flex; flex-direction: row; gap: 10px;
      align-items: center;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    `;

    const RUN_BG = "#2456c5";
    const RUN_SHADOW = "0 4px 12px rgba(36, 86, 197, 0.24)";
    const STOP_BG = "#b52b47";
    const STOP_SHADOW = "0 4px 12px rgba(181, 43, 71, 0.24)";
    const GHOST_BG = "#ffffff";
    const GHOST_BORDER = "rgba(32, 38, 50, 0.22)";
    const GHOST_SHADOW = "0 3px 10px rgba(32, 38, 50, 0.14)";

    // Start/Stop button — primary action (brand gradient when idle, danger when running)
    const startStopBtn = document.createElement("button");
    startStopBtn.id = "injector-autoscroll-startstop";
    const running = !!this.autoScroller;
    startStopBtn.style.cssText = `
      background: ${running ? STOP_BG : RUN_BG};
      border: 1px solid ${running ? STOP_BG : RUN_BG}; border-radius: 8px;
      color: #ffffff; padding: 0; cursor: pointer;
      font-weight: 700; width: 42px; height: 42px;
      transition: transform 0.25s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.25s, background 0.25s;
      box-shadow: ${running ? STOP_SHADOW : RUN_SHADOW};
      display: flex; align-items: center; justify-content: center;
      position: relative; overflow: hidden;
    `;
    startStopBtn.innerHTML = `<span style="font-size: 16px;">${running ? '⏸' : '▶'}</span>`;
    startStopBtn.title = running ? "Pause Auto-Scroll" : "Start Auto-Scroll";
    startStopBtn.addEventListener("click", () => this.toggleAutoScroll());

    // Settings button — secondary (ghost) so it doesn't compete with the
    // primary action. Same size as Play to feel balanced; the visual
    // weight difference comes from filled vs ghost, not from dimensions.
    const settingsBtn = document.createElement("button");
    settingsBtn.id = "injector-autoscroll-settings";
    settingsBtn.style.cssText = `
      background: ${GHOST_BG};
      border: 1px solid ${GHOST_BORDER}; border-radius: 8px;
      color: #2456c5; padding: 0; cursor: pointer;
      font-weight: 600; width: 42px; height: 42px;
      transition: transform 0.25s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.25s, border-color 0.25s;
      box-shadow: ${GHOST_SHADOW};
      display: flex; align-items: center; justify-content: center;
      position: relative; overflow: hidden;
    `;
    settingsBtn.innerHTML = `<span style="font-size: 16px;">⚙</span>`;
    settingsBtn.title = "Auto-Scroll Settings";
    settingsBtn.addEventListener("click", (e) => {
      // Stop propagation so the popup's own outside-click handler can't fire
      // on the same click that opened it. Toggle so a second gear-click
      // closes — easier than hunting for an empty patch of page.
      e.stopPropagation();
      if (document.getElementById("injector-autoscroll-settings-panel")) {
        this.hideSettingsPopup();
      } else {
        this.showSettingsPopup();
      }
    });

    // Hover/press feedback — shadow color tracks the button's current state.
    const shadowFor = (btn, hover) => {
      if (btn === settingsBtn) {
        return hover ? "0 5px 14px rgba(32, 38, 50, 0.2)" : GHOST_SHADOW;
      }
      const isRunning = this.autoScroller !== null;
      if (isRunning) {
        return hover ? "0 5px 14px rgba(181, 43, 71, 0.3)" : STOP_SHADOW;
      }
      return hover ? "0 5px 14px rgba(36, 86, 197, 0.3)" : RUN_SHADOW;
    };

    [startStopBtn, settingsBtn].forEach(btn => {
      btn.addEventListener("mouseenter", () => {
        btn.style.transform = "translateY(-2px) scale(1.04)";
        btn.style.boxShadow = shadowFor(btn, true);
        if (btn === settingsBtn) btn.style.borderColor = "#2456c5";
      });

      btn.addEventListener("mouseleave", () => {
        btn.style.transform = "translateY(0) scale(1)";
        btn.style.boxShadow = shadowFor(btn, false);
        if (btn === settingsBtn) btn.style.borderColor = GHOST_BORDER;
      });

      btn.addEventListener("mousedown", () => {
        btn.style.transform = "translateY(0) scale(0.97)";
      });

      btn.addEventListener("mouseup", () => {
        btn.style.transform = "translateY(-2px) scale(1.04)";
      });
    });

    const style = document.createElement('style');
    style.textContent = `
      @keyframes slideIn {
        from {
          opacity: 0;
          transform: translateX(100px);
        }
        to {
          opacity: 1;
          transform: translateX(0);
        }
      }
      
      #injector-autoscroll-controls {
        animation: slideIn 0.4s cubic-bezier(0.4, 0, 0.2, 1);
      }
      
    `;
    document.head.appendChild(style);

    controls.appendChild(startStopBtn);
    controls.appendChild(settingsBtn);
    document.body.appendChild(controls);

    console.log("Injector: Auto-scroll controls added");
  }

  hideAutoScrollControls() {
    const controls = document.getElementById("injector-autoscroll-controls");
    if (controls) {
      controls.remove();
      console.log("Injector: Auto-scroll controls removed");
    }
    this.hideSettingsPopup();
  }

  toggleAutoScroll() {
    const btn = document.getElementById("injector-autoscroll-startstop");
    if (!btn) return;
    if (this.autoScroller) {
      // Stop → return to idle/brand state
      this.stopAutoScroll();
      btn.innerHTML = `<span style="font-size: 18px;">▶</span>`;
      btn.title = "Start Auto-Scroll";
      btn.style.background = "#2456c5";
      btn.style.borderColor = "#2456c5";
      btn.style.boxShadow = "0 4px 12px rgba(36, 86, 197, 0.24)";
    } else {
      // Start → switch to danger/running state
      this.startAutoScroll({ ...this.autoScrollSettings });
      btn.innerHTML = `<span style="font-size: 18px;">⏸</span>`;
      btn.title = "Pause Auto-Scroll";
      btn.style.background = "#b52b47";
      btn.style.borderColor = "#b52b47";
      btn.style.boxShadow = "0 4px 12px rgba(181, 43, 71, 0.24)";
    }
  }

  showSettingsPopup() {
    // Remove existing popup
    this.hideSettingsPopup();

    // Create popup — matches the extension popup's light workbench surface.
    const popup = document.createElement("div");
    popup.id = "injector-autoscroll-settings-panel";
    popup.className = "injector-settings-panel";
    popup.style.cssText = `
      position: fixed; bottom: 80px; right: 20px; z-index: 1000000;
    `;

    popup.innerHTML = `
      <header class="injector-settings-header">
        <span class="injector-settings-kicker">SITE TOOL</span>
        <strong>Auto-scroll</strong>
      </header>

      <section class="injector-settings-group">
        <div class="injector-settings-label">Direction</div>
        <div class="injector-settings-choice injector-settings-choice--two">
          <button data-dir="down" class="dir-btn">Down</button>
          <button data-dir="up" class="dir-btn">Up</button>
        </div>
      </section>

      <section class="injector-settings-group">
        <div class="injector-settings-label">Mode</div>
        <div class="injector-settings-choice injector-settings-choice--three">
          <button data-mode="smooth" class="mode-btn">Smooth</button>
          <button data-mode="step" class="mode-btn">Step</button>
          <button data-mode="loop" class="mode-btn">Loop</button>
        </div>
      </section>

      <section class="injector-settings-group injector-settings-range-group">
        <div class="injector-settings-range-heading">
          <span class="injector-settings-label">Speed</span>
          <output><span id="speed-value">120</span> px/s</output>
        </div>
        <input type="range" id="speed-slider" min="10" max="800" value="120">
      </section>

      <section id="step-row" class="injector-settings-group injector-settings-range-group">
        <div class="injector-settings-range-heading">
          <span class="injector-settings-label">Step size <span id="step-hint"></span></span>
          <output><span id="step-value">200</span> px</output>
        </div>
        <input type="range" id="step-slider" min="50" max="1000" value="200">
      </section>

      <button id="close-settings" class="injector-settings-close">Close</button>
    `;

    document.body.appendChild(popup);

    // Source of truth — persisted across popup open/close and reads back from
    // the live AutoScroller if one is running.
    const settings = this.autoScrollSettings;
    if (this.autoScroller) {
      settings.dir = this.autoScroller.dir;
      settings.mode = this.autoScroller.mode;
      settings.speed = this.autoScroller.speed;
      settings.stepPx = this.autoScroller.stepPx;
    }

    // Style palettes — match the popup's "quiet" active treatment:
    // subtle bg tint + colored border + colored text (not full gradient fill).
    const DIR_ACTIVE = {
      background: "#eef3ff",
      borderColor: "#2456c5",
      color: "#2456c5",
    };
    const MODE_ACTIVE = {
      background: "#eef3ff",
      borderColor: "#2456c5",
      color: "#2456c5",
    };
    const INACTIVE = {
      background: "#ffffff",
      borderColor: "rgba(32, 38, 50, 0.14)",
      color: "#202632",
    };
    const applyStyle = (el, s) => {
      el.style.background = s.background;
      el.style.borderColor = s.borderColor;
      el.style.color = s.color;
    };
    const syncGroup = (sel, attr, value, activeStyle) => {
      popup.querySelectorAll(sel).forEach((b) => {
        applyStyle(b, b.dataset[attr] === value ? activeStyle : INACTIVE);
      });
    };

    // Step Size only applies in Step mode (setInterval + nudge by stepPx).
    // In Smooth/Loop it's ignored, so we visually disable the row to make
    // that obvious and prevent the user from "tweaking" something that
    // does nothing.
    const stepRow = popup.querySelector("#step-row");
    const stepSliderEl = popup.querySelector("#step-slider");
    const stepHint = popup.querySelector("#step-hint");
    const syncStepEnabled = (mode) => {
      const active = mode === "step";
      if (stepRow) stepRow.style.opacity = active ? "1" : "0.4";
      if (stepSliderEl) {
        stepSliderEl.disabled = !active;
        stepSliderEl.style.cursor = active ? "pointer" : "not-allowed";
      }
      if (stepHint) stepHint.textContent = active ? "" : "(Step mode only)";
    };

    // Initial visual sync from persisted settings (overrides hardcoded
    // Smooth+Down active styling in the template above)
    syncGroup(".dir-btn", "dir", settings.dir, DIR_ACTIVE);
    syncGroup(".mode-btn", "mode", settings.mode, MODE_ACTIVE);
    syncStepEnabled(settings.mode);

    // Direction — both Smooth and Step read this.dir each tick, so a
    // property mutation is enough (no restart needed).
    popup.querySelectorAll(".dir-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        settings.dir = btn.dataset.dir;
        syncGroup(".dir-btn", "dir", settings.dir, DIR_ACTIVE);
        if (this.autoScroller) {
          this.autoScroller.dir = settings.dir;
        }
        this.persistAutoScrollSettings();
      });
    });

    // Mode switch — Smooth uses requestAnimationFrame while Step uses
    // setInterval. Property mutation alone leaves the old timer running, so
    // we MUST go through update() which stops the old loop and starts the
    // new one. This was the bug where clicking Step/Loop appeared to do
    // nothing.
    popup.querySelectorAll(".mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        settings.mode = btn.dataset.mode;
        syncGroup(".mode-btn", "mode", settings.mode, MODE_ACTIVE);
        syncStepEnabled(settings.mode);
        if (this.autoScroller) {
          this.autoScroller.update({ mode: settings.mode });
        }
        this.persistAutoScrollSettings();
      });
    });

    // Webkit range inputs don't paint a filled portion before the thumb —
    // emulate via linear-gradient bg. `fillColor` differs per slider so each
    // slider's track matches its thumb.
    const paintTrack = (input, fillColor) => {
      const min = +input.min || 0;
      const max = +input.max || 100;
      const pct = ((+input.value - min) / (max - min)) * 100;
      const idle = "#eef1f6";
      input.style.background = `linear-gradient(to right, ${fillColor} 0%, ${fillColor} ${pct}%, ${idle} ${pct}%, ${idle} 100%)`;
    };

    const speedSlider = popup.querySelector("#speed-slider");
    const speedValue = popup.querySelector("#speed-value");
    speedSlider.value = settings.speed;
    speedValue.textContent = settings.speed;
    paintTrack(speedSlider, "#2456c5");
    speedSlider.addEventListener("input", () => {
      settings.speed = parseInt(speedSlider.value);
      speedValue.textContent = settings.speed;
      paintTrack(speedSlider, "#2456c5");
      if (this.autoScroller) {
        this.autoScroller.speed = settings.speed;
      }
    });
    speedSlider.addEventListener("change", () => this.persistAutoScrollSettings());

    const stepSlider = popup.querySelector("#step-slider");
    const stepValue = popup.querySelector("#step-value");
    stepSlider.value = settings.stepPx;
    stepValue.textContent = settings.stepPx;
    paintTrack(stepSlider, "#2456c5");
    stepSlider.addEventListener("input", () => {
      settings.stepPx = parseInt(stepSlider.value);
      stepValue.textContent = settings.stepPx;
      paintTrack(stepSlider, "#2456c5");
      if (this.autoScroller) {
        this.autoScroller.stepPx = settings.stepPx;
      }
    });
    stepSlider.addEventListener("change", () => this.persistAutoScrollSettings());

    // Keep injected UI isolated from the host page's CSS.
    const style = document.createElement('style');
    style.textContent = `
      #injector-autoscroll-settings-panel {
        background: #ffffff;
        border: 1px solid rgba(32, 38, 50, 0.18);
        border-radius: 8px;
        box-shadow: 0 12px 28px rgba(32, 38, 50, 0.18);
        color: #202632;
        font-family: Inter, Arial, sans-serif;
        min-width: 288px;
        padding: 0;
      }
      #injector-autoscroll-settings-panel .injector-settings-header {
        align-items: baseline;
        border-bottom: 1px solid rgba(32, 38, 50, 0.14);
        display: flex;
        gap: 10px;
        padding: 14px 16px 12px;
      }
      #injector-autoscroll-settings-panel .injector-settings-header strong {
        font-family: "Space Grotesk", Arial, sans-serif;
        font-size: 15px;
        line-height: 1;
      }
      #injector-autoscroll-settings-panel .injector-settings-kicker,
      #injector-autoscroll-settings-panel .injector-settings-label {
        color: #687386;
        font-family: "JetBrains Mono", monospace;
        font-size: 10px;
        font-weight: 600;
        letter-spacing: 0.06em;
        text-transform: uppercase;
      }
      #injector-autoscroll-settings-panel .injector-settings-kicker { color: #2456c5; }
      #injector-autoscroll-settings-panel .injector-settings-group {
        margin: 0 16px;
        padding: 14px 0;
      }
      #injector-autoscroll-settings-panel .injector-settings-group + .injector-settings-group {
        border-top: 1px solid rgba(32, 38, 50, 0.1);
      }
      #injector-autoscroll-settings-panel .injector-settings-choice {
        display: grid;
        gap: 6px;
        margin-top: 8px;
      }
      #injector-autoscroll-settings-panel .injector-settings-choice--two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      #injector-autoscroll-settings-panel .injector-settings-choice--three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
      #injector-autoscroll-settings-panel .dir-btn,
      #injector-autoscroll-settings-panel .mode-btn,
      #injector-autoscroll-settings-panel .injector-settings-close {
        background: #ffffff;
        border: 1px solid rgba(32, 38, 50, 0.16);
        border-radius: 6px;
        color: #202632;
        cursor: pointer;
        font: 600 12px Inter, Arial, sans-serif;
        min-height: 34px;
        padding: 7px 8px;
      }
      #injector-autoscroll-settings-panel .dir-btn:focus-visible,
      #injector-autoscroll-settings-panel .mode-btn:focus-visible,
      #injector-autoscroll-settings-panel .injector-settings-close:focus-visible,
      #injector-autoscroll-settings-panel input:focus-visible {
        outline: 2px solid #2456c5;
        outline-offset: 2px;
      }
      #injector-autoscroll-settings-panel .injector-settings-range-heading {
        align-items: baseline;
        display: flex;
        justify-content: space-between;
      }
      #injector-autoscroll-settings-panel output {
        color: #2456c5;
        font-family: "JetBrains Mono", monospace;
        font-size: 12px;
        font-weight: 600;
      }
      #injector-autoscroll-settings-panel input[type="range"] {
        appearance: none;
        background: #eef1f6;
        border-radius: 2px;
        cursor: pointer;
        display: block;
        height: 4px;
        margin-top: 12px;
        outline: none;
        width: 100%;
      }
      #injector-autoscroll-settings-panel #step-hint {
        color: #687386;
        font-family: Inter, Arial, sans-serif;
        font-size: 10px;
        font-weight: 400;
        letter-spacing: 0;
        text-transform: none;
      }
      #injector-autoscroll-settings-panel .injector-settings-close {
        margin: 2px 16px 16px;
        width: calc(100% - 32px);
      }
      @media (hover: hover) and (pointer: fine) {
        #injector-autoscroll-settings-panel .dir-btn:hover,
        #injector-autoscroll-settings-panel .mode-btn:hover,
        #injector-autoscroll-settings-panel .injector-settings-close:hover {
          background: #eef3ff;
          border-color: #2456c5;
          color: #2456c5;
        }
      }
      #injector-autoscroll-settings-panel input[type="range"]::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 14px;
        height: 14px;
        background: #2456c5;
        cursor: pointer;
        border-radius: 50%;
        box-shadow: 0 0 0 2px #ffffff, 0 0 0 3px #2456c5;
        transition: box-shadow 0.18s, transform 0.18s;
      }
      #injector-autoscroll-settings-panel input[type="range"]::-webkit-slider-thumb:hover {
        box-shadow: 0 0 0 2px #ffffff, 0 0 0 4px #2456c5;
      }
      #injector-autoscroll-settings-panel input[type="range"]::-moz-range-thumb {
        width: 14px;
        height: 14px;
        background: #2456c5;
        cursor: pointer;
        border-radius: 50%;
        border: none;
        box-shadow: 0 0 0 2px #ffffff, 0 0 0 3px #2456c5;
      }
      #injector-autoscroll-settings-panel #step-slider::-webkit-slider-thumb {
        background: #2456c5;
        box-shadow: 0 0 0 2px #ffffff, 0 0 0 3px #2456c5;
      }
      #injector-autoscroll-settings-panel #step-slider::-webkit-slider-thumb:hover {
        box-shadow: 0 0 0 2px #ffffff, 0 0 0 4px #2456c5;
      }
      #injector-autoscroll-settings-panel #step-slider::-moz-range-thumb {
        background: #2456c5;
        box-shadow: 0 0 0 2px #ffffff, 0 0 0 3px #2456c5;
      }
      #injector-autoscroll-settings-panel #close-settings:hover {
        border-color: #2456c5;
        color: #2456c5;
        background: #eef3ff;
      }
    `;
    document.head.appendChild(style);

    popup.querySelector("#close-settings").addEventListener("click", () => {
      this.hideSettingsPopup();
    });

    // Close popup when clicking outside. Use `mousedown` (fires before click)
    // and check against both the popup and the gear button, so the gear's
    // own click can still toggle the popup closed without this handler
    // racing it. Handler is stored on `this` so hideSettingsPopup() can
    // always tear it down, regardless of how the popup is dismissed.
    this._asCloseHandler = (e) => {
      if (popup.contains(e.target)) return;
      if (e.target.closest && e.target.closest("#injector-autoscroll-settings")) return;
      this.hideSettingsPopup();
    };
    document.addEventListener("mousedown", this._asCloseHandler);
  }

  hideSettingsPopup() {
    const popup = document.getElementById("injector-autoscroll-settings-panel");
    if (popup) {
      popup.remove();
    }
    if (this._asCloseHandler) {
      document.removeEventListener("mousedown", this._asCloseHandler);
      this._asCloseHandler = null;
    }
  }

  // ==================== AUTO-SCROLL FUNCTIONALITY ====================
  
  startAutoScroll(options) {
    this.stopAutoScroll(); // Stop any existing scroller
    this.autoScroller = new AutoScroller(options);
    console.log("Injector: Auto-scroll started");
  }

  stopAutoScroll() {
    if (this.autoScroller) {
      this.autoScroller.stop();
      this.autoScroller = null;
      console.log("Injector: Auto-scroll stopped");
    }
  }

  updateAutoScroll(options) {
    if (this.autoScroller) {
      this.autoScroller.update(options);
      console.log("Injector: Auto-scroll updated");
    }
  }
}

// ==================== AUTO-SCROLLER CLASS ====================

class AutoScroller {
  constructor(options) {
    this.dir = options.dir || "down";
    this.mode = options.mode || "smooth";
    this.speed = options.speed || 120;
    this.stepPx = options.stepPx || 200;
    this.running = true;
    this.lastTime = Date.now();
    this.stepInterval = null;
    this.animationFrame = null;

    this.start();
  }

  start() {
    this.running = true; // Ensure running state is set
    if (this.mode === "smooth") {
      this.startSmooth();
    } else if (this.mode === "step") {
      this.startStep();
    } else if (this.mode === "loop") {
      this.startLoop();
    }
  }

  startSmooth() {
    // Wait for page to be ready
    if (document.readyState !== 'complete') {
      setTimeout(() => this.startSmooth(), 500);
      return;
    }
    
    // Debug page dimensions
    const pageHeight = document.documentElement.scrollHeight;
    const viewportHeight = window.innerHeight;
    const maxScroll = pageHeight - viewportHeight;
    
    
    if (maxScroll <= 0) {
      return;
    }
    
    // Add visual indicator
    this.addScrollIndicator();

    const scroll = () => {
      if (!this.running) return;

      const now = Date.now();
      const delta = (now - this.lastTime) / 1000;
      this.lastTime = now;

      const scrollAmount = this.speed * delta;
      
      // Use multiple scroll position methods for better compatibility
      const currentScroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
      const currentMaxScroll = document.documentElement.scrollHeight - window.innerHeight;

      let newScroll =
        this.dir === "down"
          ? currentScroll + scrollAmount
          : currentScroll - scrollAmount;

      // Handle boundaries
      if (this.dir === "down" && newScroll >= currentMaxScroll) {
        newScroll = this.mode === "loop" ? 0 : currentMaxScroll;
      } else if (this.dir === "up" && newScroll <= 0) {
        newScroll = this.mode === "loop" ? currentMaxScroll : 0;
      }

      // Debug logging
      if (Math.random() < 0.02) { // Log 2% of time to avoid spam
      }

      window.scrollTo(0, newScroll);
      this.animationFrame = requestAnimationFrame(scroll);
    };

    this.animationFrame = requestAnimationFrame(scroll);
  }

  startStep() {
    this.stepInterval = setInterval(() => {
      if (!this.running) return;

      const currentScroll = window.pageYOffset;
      const maxScroll =
        document.documentElement.scrollHeight - window.innerHeight;

      let newScroll =
        this.dir === "down"
          ? currentScroll + this.stepPx
          : currentScroll - this.stepPx;

      // Handle boundaries
      if (this.dir === "down" && newScroll >= maxScroll) {
        newScroll = this.mode === "loop" ? 0 : maxScroll;
      } else if (this.dir === "up" && newScroll <= 0) {
        newScroll = this.mode === "loop" ? maxScroll : 0;
      }

      window.scrollTo(0, newScroll);
    }, 1000);
  }

  startLoop() {
    this.startSmooth(); // Loop uses smooth scrolling with boundary handling
  }

  update(options) {
    // Update properties immediately
    this.dir = options.dir || this.dir;
    this.mode = options.mode || this.mode;
    this.speed = options.speed || this.speed;
    this.stepPx = options.stepPx || this.stepPx;

    // If already running, restart immediately with new settings
    if (this.running) {
      const wasRunning = true;
      this.stop();
      // Use micro-delay to ensure proper cleanup
      setTimeout(() => {
        this.start();
        console.log("Injector: Auto-scroll updated and restarted");
      }, 10);
    } else {
      // If not running, just update the settings for next start
      console.log("Injector: Auto-scroll settings updated");
    }
  }

  stop() {
    this.running = false;
    if (this.animationFrame) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = null;
    }
    if (this.stepInterval) {
      clearInterval(this.stepInterval);
      this.stepInterval = null;
    }
    
    // Remove visual indicator
    const indicator = document.getElementById('injector-autoscroll-indicator');
    if (indicator) {
      indicator.remove();
    }
  }

  getProgress() {
    const currentScroll = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;
    const maxScroll =
      document.documentElement.scrollHeight - window.innerHeight;
    return maxScroll > 0 ? Math.round((currentScroll / maxScroll) * 100) : 0;
  }

  addScrollIndicator() {
    // Remove existing indicators
    const existing = document.getElementById('injector-autoscroll-indicator');
    if (existing) existing.remove();
    
    const existingMouse = document.getElementById('injector-mouse-indicator');
    if (existingMouse) existingMouse.remove();

    // Create floating scroll indicator
    const indicator = document.createElement('div');
    indicator.id = 'injector-autoscroll-indicator';
    indicator.style.cssText = `
      position: fixed; top: 50%; right: 20px; z-index: 999999;
      transform: translateY(-50%);
      background: #ffffff; border: 1px solid #2456c5; border-radius: 8px;
      width: 36px; height: 36px; display: flex; align-items: center; justify-content: center;
      color: #2456c5; font-size: 15px; cursor: pointer;
      box-shadow: 0 3px 10px rgba(32, 38, 50, 0.14);
      transition: all 0.25s ease;
    `;
    indicator.innerHTML = this.dir === 'down' ? '↓' : '↑';
    indicator.title = 'Auto-scrolling (' + this.mode + ')';
    
    // Create mouse position indicator (center screen)
    const mouseIndicator = document.createElement('div');
    mouseIndicator.id = 'injector-mouse-indicator';
    mouseIndicator.style.cssText = `
      position: fixed; top: 50%; left: 50%; z-index: 999998;
      transform: translate(-50%, -50%);
      width: 20px; height: 20px; border: 2px solid #b52b47; border-radius: 50%;
      background: rgba(181, 43, 71, 0.1); pointer-events: none;
      animation: pulse 2s infinite;
    `;
    mouseIndicator.innerHTML = '';
    mouseIndicator.title = 'Scroll center point';
    
    // Add pulse animation
    const style = document.createElement('style');
    style.textContent = `
      @keyframes pulse {
        0% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
        50% { transform: translate(-50%, -50%) scale(1.2); opacity: 0.7; }
        100% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
      }
    `;
    document.head.appendChild(style);
    
    document.body.appendChild(indicator);
    document.body.appendChild(mouseIndicator);
  }

  }

// ==================== INITIALIZATION ====================

const scriptRunner = new ScriptRunner();

// Reload scripts when user changes in options page
chrome.storage.local.onChanged.addListener((changes, namespace) => {
  if (namespace === "local") {
    if (changes.userScripts) {
      scriptRunner.scripts = changes.userScripts.newValue || {};
      // Clear and re-run with new scripts
      scriptRunner.executedScripts.clear();
      scriptRunner.pendingExecutions.forEach((t) => clearTimeout(t));
      scriptRunner.pendingExecutions.clear();
      scriptRunner.runScripts();
    }

    if (changes.hiddenSettings) {
      const newSettings = changes.hiddenSettings.newValue || {};
      const hostSettings = newSettings[window.location.hostname];
      if (hostSettings) {
        scriptRunner.applyHiddenStyles(hostSettings);
      }
    }

    if (changes.autoScrollSettings) {
      const newSettings = changes.autoScrollSettings.newValue || {};
      const hostSettings = newSettings[window.location.hostname];
      if (hostSettings) {
        scriptRunner.applyAutoScrollSettings(hostSettings);
      }
    }
  }
});
