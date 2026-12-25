importScripts("shared.js", "templates.js");

/** What the "Ads" button of 2.1.1 saved. */
const OLD_ADS = [
  '[id*="ad-"]', '[id*="-ad"]', '[id*="_ad"]',
  '[id*="ads"]', '[id*="banner"]', '[id*="popup"]',
  '[class*="advert"]', '[class*="ads-"]', '[class*="-ads"]',
  '[class*="ad-container"]', '[class*="ad-wrapper"]',
  '[class*="banner-ads"]', '[class*="sponsored"]',
  '[class*="promo-banner"]', '[class*="sticky-ad"]',
  '[data-ad]', '[data-ad-slot]', '[data-google-query-id]',
  "ins.adsbygoogle",
];

/**
 * BackgroundScriptManager - Main background script for the Injector Chrome extension
 *
 * This class manages:
 * - Chrome extension lifecycle events (install, messages)
 * - User script storage and management
 * - Script execution in different contexts
 * - Settings and logging
 *
 * Acts as the central coordinator between popup, content scripts, and storage.
 */
class BackgroundScriptManager {
  /**
   * Constructor - Initialize the background script manager
   * Sets up logging system and initializes event listeners
   */
  constructor() {
    this.logs = [];
    this.MAX_LOGS = 100;
    this.queue = Promise.resolve();
    this.manualRuns = new Set();
    this.ready = this.moveOldTools();
    this.init();
  }

  /**
   * Initialize event listeners for the extension
   * Sets up listeners for installation and runtime messages
   */
  async init() {
    chrome.runtime.onInstalled.addListener(async (details) => {
      if (details.reason === "install") {
        await this.initializeStorage();
        console.log("✅ Injector installed");
      }
    });

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      this.handleMessage(request, sender, sendResponse);
      return true; // Keep message channel open for async responses
    });

    this.setupUserScripts();
  }

  /**
   * Storage has no transactions. Every read-modify-write goes through this
   * queue so that two messages arriving together cannot overwrite each other.
   */
  updateStorage(key, change) {
    const task = this.queue.then(async () => {
      const stored = (await chrome.storage.local.get(key))[key] || {};
      const result = await change(stored);
      await chrome.storage.local.set({ [key]: stored });
      return result;
    });
    this.queue = task.catch(() => {});
    return task;
  }

  /**
   * chrome.userScripts exists only after the user grants the optional
   * permission and turns on "Allow User Scripts" for Injector. It is the only
   * way Manifest V3 lets an extension run user code outside the page's CSP.
   */
  userScriptsReady() {
    try {
      return typeof chrome.userScripts?.execute === "function";
    } catch {
      return false;
    }
  }

  setupUserScripts() {
    if (!this.userScriptsReady() || this.userScriptsConfigured) return;
    this.userScriptsConfigured = true;
    chrome.userScripts.configureWorld({ messaging: true });
    chrome.runtime.onUserScriptMessage.addListener((request, sender, sendResponse) => {
      if (request?.action !== "networkRequest") return false;
      this.makeNetworkRequest(request.scriptId, request.request, sendResponse);
      return true;
    });
  }
  /**
   * Initialize default storage structure if not exists
   * Creates empty userScripts object and default settings
   */
  async initializeStorage() {
    try {
      const { userScripts } = await chrome.storage.local.get("userScripts");
      if (!userScripts) {
        await chrome.storage.local.set({
          userScripts: {},
          settings: { autoRun: true, debugMode: false },
        });
      }
    } catch (error) {
      console.error("❌ Failed to initialize storage:", error);
    }
  }

  /**
   * Up to 2.1.1 hiding and scrolling were built in and stored per site. They
   * are templates now, so what was saved becomes ordinary scripts.
   */
  async moveOldTools() {
    try {
      const old = await chrome.storage.local.get(["hiddenSettings", "autoScrollSettings"]);
      if (!old.hiddenSettings && !old.autoScrollSettings) return;
      const now = Date.now();
      // The old tools worked on one exact host, "*.host" also covers its subdomains.
      const only = (host) => `if (location.hostname !== ${JSON.stringify(host)}) return;`;
      await this.updateStorage("userScripts", (scripts) => {
        const add = (id, script) => {
          scripts[id] = { ...script, createdAt: now, updatedAt: now };
        };
        for (const [host, saved] of Object.entries(old.hiddenSettings || {})) {
          const selectors = InjectorMatch.splitSelectors(saved?.selectors);
          if (!selectors.length) continue;
          // The "Ads" button of 2.1.1 used another list; the template has a better one.
          const ads = OLD_ADS.every((selector) => selectors.includes(selector));
          const own = ads ? selectors.filter((selector) => !OLD_ADS.includes(selector)) : selectors;
          add(`hide_${host}`, {
            name: `Hide Elements on ${host}`,
            description: "Moved from the Hide tab of an earlier version.",
            pattern: `*.${host}`,
            enabled: Boolean(saved.enabled),
            code: SCRIPT_TEMPLATES.hideElements.code
              .replace("'use strict';", () => `'use strict';\n  ${only(host)}`)
              .replace("kinds: ['ads', 'cookies', 'newsletters']", ads ? "kinds: ['ads']" : "kinds: []")
              .replace("own: ''", () => `own: ${JSON.stringify(own.join(",\n"))}`)
              .replace("openFirst: true", "openFirst: false"),
          });
        }
        for (const [host, saved] of Object.entries(old.autoScrollSettings || {})) {
          if (!saved?.enabled) continue;
          const number = (value, fallback) => (Number(value) > 0 ? Number(value) : fallback);
          const mode = ["smooth", "step", "loop"].includes(saved.mode) ? saved.mode : "smooth";
          const template = SCRIPT_TEMPLATES.autoScroll;
          add(`scroll_${host}`, {
            name: `Auto-scroll on ${host}`,
            description: "Moved from the Scroll tab of an earlier version.",
            pattern: `*.${host}`,
            enabled: true,
            code: template.code
              .replace("'use strict';", `'use strict';\n  ${only(host)}`)
              .replace("mode: 'smooth'", `mode: '${mode}'`)
              .replace("direction: 'down'", `direction: '${saved.dir === "up" ? "up" : "down"}'`)
              .replace("speed: 120", `speed: ${number(saved.speed, 120)}`)
              .replace("step: 200", `step: ${number(saved.stepPx, 200)}`),
          });
        }
      });
      await chrome.storage.local.remove(["hiddenSettings", "autoScrollSettings"]);
    } catch (error) {
      console.error("Could not move the old Hide and Scroll settings:", error);
    }
  }

  /**
   * Handle incoming messages from content scripts and popup
   * Routes different actions to appropriate handler methods
   *
   * @param {Object} request - Message object with action and data
   * @param {Object} sender - Information about message sender
   * @param {Function} sendResponse - Function to send response back
   */
  async handleMessage(request, sender, sendResponse) {
    try {
      await this.ready;
      switch (request.action) {
        case "getScripts":
          await this.getScripts(sendResponse);
          break;
        case "saveScript":
          await this.saveScript(
            request.scriptId,
            request.scriptData,
            sendResponse,
          );
          break;
        case "deleteScript":
          await this.deleteScript(request.scriptId, sendResponse);
          break;
        case "toggleScript":
          await this.toggleScript(
            request.scriptId,
            request.enabled,
            sendResponse,
          );
          break;
        case "getActiveTab":
          chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            sendResponse({ tab: tabs[0] || null });
          });
          break;
        case "runScript": {
          const tabId = request.tabId ?? sender.tab?.id;
          if (!tabId) {
            sendResponse({ error: "No tab ID available" });
            break;
          }
          sendResponse(await this.runScript(tabId, request.scriptId, Boolean(request.manual)));
          break;
        }
        case "deleteScripts": {
          const ids = Array.isArray(request.scriptIds) ? request.scriptIds : [];
          const count = await this.updateStorage("userScripts", (scripts) => {
            const found = ids.filter((id) => Object.hasOwn(scripts, id));
            found.forEach((id) => delete scripts[id]);
            return found.length;
          });
          if (count) this.addLog(`Scripts deleted: ${count}`, "delete");
          sendResponse({ success: true, count });
          break;
        }
        case "deleteAllScripts":
          await this.updateStorage("userScripts", (scripts) => {
            Object.keys(scripts).forEach((id) => delete scripts[id]);
          });
          sendResponse({ success: true });
          break;
        case "openSettings":
          await chrome.tabs.create({ url: chrome.runtime.getURL("options.html?tab=settings") });
          sendResponse({ success: true });
          break;
        case "getCapabilities":
          this.setupUserScripts();
          sendResponse({ userScripts: this.userScriptsReady() });
          break;
        case "getSettings":
          await this.getSettings(sendResponse);
          break;
        case "saveSettings":
          await this.saveSettings(request.settings, sendResponse);
          break;
        case "getLogs":
          sendResponse({ logs: this.logs });
          break;
        case "networkRequest":
          await this.makeNetworkRequest(
            request.scriptId,
            request.request,
            sendResponse,
          );
          break;
        default:
          sendResponse({ error: "Unknown action" });
      }
    } catch (error) {
      console.error("Message handler error:", error);
      sendResponse({ error: error.message });
    }
  }

  /**
   * Retrieve all user scripts from storage
   * @param {Function} sendResponse - Function to send scripts back to caller
   */
  async getScripts(sendResponse) {
    const { userScripts } = await chrome.storage.local.get("userScripts");
    sendResponse({ scripts: userScripts || {} });
  }

  /**
   * Save or update a user script
   * @param {string} scriptId - Unique identifier for the script
   * @param {Object} scriptData - Script data including name, code, and pattern
   * @param {Function} sendResponse - Function to send success confirmation
   */
  async saveScript(scriptId, scriptData, sendResponse) {
    if (!scriptData || typeof scriptData.code !== "string" || !scriptData.code.trim()) {
      sendResponse({ error: "This entry has no script code" });
      return;
    }

    // If scriptId is not provided or is empty, generate a new ID
    const finalScriptId =
      scriptId && scriptId.trim() !== ""
        ? scriptId
        : "script_" +
          Date.now() +
          "_" +
          Math.random().toString(36).substr(2, 9);

    await this.updateStorage("userScripts", (scripts) => {
      scripts[finalScriptId] = {
        ...scriptData,
        name: String(scriptData.name || scriptData.pattern || finalScriptId),
        // An imported script that was off must stay off.
        enabled: scriptData.enabled !== false,
        createdAt: scripts[finalScriptId]?.createdAt || scriptData.createdAt || Date.now(),
        updatedAt: Date.now(),
      };
    });

    this.addLog(`Script saved: ${scriptData.name}`, "save");
    sendResponse({ success: true, scriptId: finalScriptId });
  }

  /**
   * Delete a user script from storage
   * @param {string} scriptId - Unique identifier of script to delete
   * @param {Function} sendResponse - Function to send deletion confirmation
   */
  async deleteScript(scriptId, sendResponse) {
    const found = await this.updateStorage("userScripts", (scripts) => {
      if (!scripts[scriptId]) return false;
      delete scripts[scriptId];
      return true;
    });
    if (found) this.addLog(`Script deleted: ${scriptId}`, "delete");
    sendResponse(found ? { success: true } : { error: "Script not found" });
  }

  /**
   * Enable or disable a user script
   * @param {string} scriptId - Unique identifier of script to toggle
   * @param {boolean} enabled - New enabled state
   * @param {Function} sendResponse - Function to send confirmation
   */
  async toggleScript(scriptId, enabled, sendResponse) {
    const found = await this.updateStorage("userScripts", (scripts) => {
      if (!scripts[scriptId]) return false;
      scripts[scriptId].enabled = enabled;
      return true;
    });
    if (found) {
      this.addLog(`Script ${enabled ? "enabled" : "disabled"}: ${scriptId}`, "toggle");
    }
    sendResponse(found ? { success: true } : { error: "Script not found" });
  }

  /**
   * Run one stored script in a tab and record what really happened.
   *
   * @param {number} tabId - Target tab ID
   * @param {string} scriptId - Key of the script in userScripts
   * @param {boolean} manual - True when the user pressed Run
   * @returns {Promise<{success: true}|{error: string}>}
   */
  async runScript(tabId, scriptId, manual) {
    const { userScripts } = await chrome.storage.local.get("userScripts");
    const script = userScripts?.[scriptId];
    if (!script) return { error: "Script not found" };

    // Pressing Run allows API calls from a script that is switched off.
    if (manual) this.manualRuns.add(scriptId);

    let outcome;
    try {
      this.setupUserScripts();
      if (this.userScriptsReady()) {
        outcome = await this.runWithUserScripts(tabId, scriptId, script, manual);
      } else if (script.executionContext === "isolated") {
        outcome = {
          error: "API scripts need “Allow User Scripts”. Turn it on in Injector → Settings.",
        };
      } else {
        outcome = await this.runWithScriptTag(tabId, script, manual);
      }
    } catch (error) {
      outcome = { error: error.message };
    }

    this.addLog(
      `${outcome.error ? "Failed" : "Executed"}: ${script.name}`,
      "execute",
      outcome.error ? "error" : "success",
    );
    await this.recordLastRun(scriptId, outcome.error ? "error" : "success", outcome.error);
    return outcome.error ? { error: outcome.error } : { success: true };
  }

  async runWithUserScripts(tabId, scriptId, script, manual) {
    const isolated = script.executionContext === "isolated";
    // The API object only exists in the isolated world, so the page can
    // neither see the request nor call it.
    const api = isolated
      ? `const Injector = Object.freeze({
           request: (request) => chrome.runtime
             .sendMessage({ action: "networkRequest", scriptId: ${JSON.stringify(scriptId)}, request })
             .then((r) => { if (r && r.success) return r; throw new Error((r && r.error) || "Network request failed"); }),
         });`
      : "";
    const code = `(() => {
      try {
        ${api}
        (function (injectorRun) {
${script.code}
        }).call(window, { manual: ${Boolean(manual)} });
        return { ok: true };
      } catch (error) {
        console.error("[Injector] " + ${JSON.stringify(String(script.name))} + ":", error);
        return { error: String((error && error.message) || error) };
      }
    })()`;

    const [frame] = await chrome.userScripts.execute({
      target: { tabId },
      world: isolated ? "USER_SCRIPT" : "MAIN",
      injectImmediately: true,
      js: [{ code }],
    });
    if (frame?.error) return { error: frame.error };
    return frame?.result?.ok
      ? { ok: true }
      : { error: frame?.result?.error || "The script could not start. Check it for syntax errors." };
  }

  /**
   * Default path: add the code to the page as a script element. The page's own
   * Content Security Policy applies, so a strict site can still refuse it.
   */
  async runWithScriptTag(tabId, script, manual) {
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId },
      world: "MAIN",
      args: [script.code, String(script.name), Boolean(manual)],
      func: async (userCode, name, manual) => {
        const key = "__injector_" + Math.random().toString(36).slice(2);
        const code = `window[${JSON.stringify(key)}] = "started";
(function () { try { (function (injectorRun) {
${userCode}
}).call(window, { manual: ${manual} }); window[${JSON.stringify(key)}] = "ok"; } catch (error) {
  window[${JSON.stringify(key)}] = "error:" + ((error && error.message) || error);
  console.error("[Injector] " + ${JSON.stringify(name)} + ":", error);
} })();`;

        // Sites such as YouTube only accept script text from a trusted policy.
        let trusted = { createScript: (v) => v, createScriptURL: (v) => v };
        try {
          if (window.trustedTypes) {
            trusted = window.trustedTypes.createPolicy(key, {
              createScript: (v) => v,
              createScriptURL: (v) => v,
            });
          }
        } catch {}

        const nonce = [...document.scripts].map((s) => s.nonce).find(Boolean);
        const parent = document.head || document.documentElement;
        let syntaxError = "";
        const onError = (event) => {
          if (event.error instanceof SyntaxError || /SyntaxError/.test(event.message || "")) {
            syntaxError = event.message.replace(/^Uncaught /, "");
          }
        };
        const outcome = () => {
          const state = window[key];
          delete window[key];
          if (state === "ok") return { ok: true };
          if (syntaxError) return { error: syntaxError };
          if (typeof state === "string") return { error: state.replace(/^error:/, "") };
          return null;
        };

        window.addEventListener("error", onError);
        try {
          const inline = document.createElement("script");
          if (nonce) inline.nonce = nonce;
          inline.textContent = trusted.createScript(code);
          parent.appendChild(inline);
          inline.remove();
        } catch {}
        let result = outcome();

        if (!result) {
          try {
            const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
            await new Promise((done) => {
              const tag = document.createElement("script");
              if (nonce) tag.nonce = nonce;
              tag.onload = tag.onerror = done;
              tag.src = trusted.createScriptURL(url);
              parent.appendChild(tag);
              setTimeout(done, 1500);
            });
            URL.revokeObjectURL(url);
          } catch {}
          result = outcome();
        }
        window.removeEventListener("error", onError);
        return result || { blocked: true };
      },
    });

    if (frame?.result?.blocked) {
      await this.showBlockedNotice(tabId, script, manual);
      return { error: "This site's security policy blocked the script" };
    }
    return frame?.result || { error: "The page did not answer" };
  }

  /**
   * Tell the user, on the page, that the site refused the script. After Run it
   * takes the middle of the screen. A script that starts by itself only gets a
   * corner, or it would cover the page on every visit.
   */
  async showBlockedNotice(tabId, script, manual) {
    await chrome.scripting.executeScript({
      target: { tabId },
      args: [script.code, String(script.name), Boolean(manual)],
      func: (code, name, central) => {
        const id = "injector-csp-warning";
        const old = document.getElementById(id);
        if (old && !central) return;
        old?.remove();
        const host = document.createElement("div");
        host.id = id;
        host.style.cssText = `all:initial;position:fixed;z-index:2147483647;${central ? "inset:0" : "left:16px;bottom:16px"}`;
        const root = host.attachShadow({ mode: "open" });
        root.innerHTML = `
          <style>
            .shade { position: fixed; inset: 0; display: grid; place-items: center; background: rgba(13, 13, 13, .55); }
            .shade section { width: min(440px, calc(100vw - 32px)); padding: 26px; font-size: 16px; }
            .shade strong { margin-bottom: 8px; font-size: 21px; line-height: 1.25; }
            .shade p { margin-bottom: 20px; }
            .shade button { font-size: 15px; padding: 11px 16px; }
            /* The popup covers the top right; in a small window stay below it. */
            @media (max-width: 1240px) { .shade { place-items: end center; padding-bottom: 24px; } }
            section { width: min(340px, calc(100vw - 32px)); box-sizing: border-box; padding: 16px;
              background: #e4e4e1; color: #0d0d0d; border: 1.5px solid #0d0d0d; border-radius: 0; font: 14px/1.5 system-ui, sans-serif; }
            strong { display: block; font-size: 15px; margin-bottom: 4px; }
            p { margin: 0 0 12px; color: #4a4a47; }
            .do { display: flex; flex-wrap: wrap; gap: 8px; }
            button { font: 600 13px system-ui, sans-serif; padding: 9px 14px; border-radius: 0;
              border: 1.5px solid #0d0d0d; background: transparent; color: #0d0d0d; cursor: pointer; }
            button.main { background: #ff6b1a; }
            button:focus-visible { outline: 2px solid #0d0d0d; outline-offset: 2px; }
          </style>
          <div class="${central ? "shade" : ""}">
          <section role="${central ? "alertdialog" : "alert"}" aria-labelledby="title">
            <strong id="title"></strong>
            <p>This website does not accept added scripts. Turn on “Allow User Scripts” once in Injector’s settings,
              then run it again.</p>
            <div class="do"><button class="main" type="button">Open settings</button><button type="button">Copy code</button><button type="button">Close</button></div>
          </section></div>`;
        root.querySelector("strong").textContent = `This site blocked “${name}”`;
        const [open, copy, close] = root.querySelectorAll("button");
        const leave = () => {
          host.remove();
          document.removeEventListener("keydown", onKey, true);
        };
        const onKey = (event) => {
          if (event.key !== "Escape") return;
          event.stopPropagation();
          leave();
        };
        document.addEventListener("keydown", onKey, true);
        close.addEventListener("click", leave);
        root.querySelector(".shade")?.addEventListener("click", (event) => {
          if (event.target === event.currentTarget) leave();
        });
        open.addEventListener("click", () => {
          chrome.runtime.sendMessage({ action: "openSettings" });
          leave();
        });
        copy.addEventListener("click", () => {
          const box = document.createElement("textarea");
          box.value = code;
          root.appendChild(box);
          box.select();
          copy.textContent = document.execCommand("copy") ? "Copied" : "Copy failed";
          box.remove();
        });
        (document.body || document.documentElement).appendChild(host);
        if (central) open.focus();
      },
    });
  }

  /**
   * Persist last-run metadata so the popup can show when a script last ran and
   * whether it worked. Stored under "lastRun" as { [scriptId]: { at, status,
   * error? } }, capped at 200 entries.
   */
  async recordLastRun(scriptId, status, error) {
    try {
      await this.updateStorage("lastRun", (map) => {
        map[scriptId] = {
          at: Date.now(),
          status,
          ...(error ? { error: String(error).slice(0, 200) } : {}),
        };
        const keys = Object.keys(map);
        if (keys.length > 200) {
          keys
            .sort((a, b) => map[a].at - map[b].at)
            .slice(0, keys.length - 200)
            .forEach((k) => delete map[k]);
        }
      });
    } catch (e) {
      console.warn("recordLastRun failed:", e);
    }
  }

  /**
   * Retrieve extension settings from storage
   * @param {Function} sendResponse - Function to send settings back
   */
  async getSettings(sendResponse) {
    const { settings } = await chrome.storage.local.get("settings");
    sendResponse({ settings: settings || { autoRun: true, debugMode: false } });
  }

  /**
   * Save extension settings to storage
   * @param {Object} settings - Settings object to save
   * @param {Function} sendResponse - Function to send confirmation
   */
  async saveSettings(settings, sendResponse) {
    await chrome.storage.local.set({ settings });
    sendResponse({ success: true });
  }

  /**
   * Add a log entry to the internal log system
   * Maintains a rolling buffer of recent logs
   *
   * @param {string} message - Log message
   * @param {string} type - Log type (info, save, delete, toggle, execute)
   * @param {string} status - Log status (success, error)
   */
  addLog(message, type = "info", status = "success") {
    this.logs.unshift({
      message,
      type,
      status,
      timestamp: new Date().toLocaleTimeString(),
    });
    if (this.logs.length > this.MAX_LOGS) {
      this.logs.pop();
    }
  }

  async makeNetworkRequest(scriptId, request, sendResponse) {
    const allowedMethods = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"]);
    const blockedHeaders = new Set(["cookie", "host", "origin", "referer"]);

    try {
      if (!scriptId || !request || typeof request !== "object") {
        throw new Error("Invalid network request");
      }

      const { userScripts } = await chrome.storage.local.get("userScripts");
      const script = userScripts?.[scriptId];
      const mayRun = script && (script.enabled !== false || this.manualRuns.has(scriptId));
      if (!mayRun || script.executionContext !== "isolated") {
        throw new Error("This script is not allowed to make network requests");
      }

      const url = new URL(request.url);
      if (!/^https?:$/.test(url.protocol)) {
        throw new Error("Only HTTP(S) endpoints are supported");
      }

      const allowedOrigins = Array.isArray(script.networkPermissions)
        ? script.networkPermissions
        : [];
      if (!allowedOrigins.includes(url.origin)) {
        throw new Error(`Endpoint is not approved for this script: ${url.origin}`);
      }

      const method = String(request.method || "GET").toUpperCase();
      if (!allowedMethods.has(method)) {
        throw new Error(`Unsupported HTTP method: ${method}`);
      }

      const headers = new Headers();
      Object.entries(request.headers || {}).forEach(([name, value]) => {
        const normalized = name.toLowerCase();
        if (
          blockedHeaders.has(normalized) ||
          normalized.startsWith("sec-") ||
          normalized.startsWith("proxy-")
        ) {
          return;
        }
        headers.set(name, String(value));
      });

      let body;
      if (request.body !== undefined && request.body !== null && method !== "GET" && method !== "HEAD") {
        body = typeof request.body === "string" ? request.body : JSON.stringify(request.body);
        if (body.length > 64 * 1024) {
          throw new Error("Request body exceeds 64 KB");
        }
        if (!headers.has("Content-Type") && typeof request.body === "object") {
          headers.set("Content-Type", "application/json");
        }
      }

      const response = await fetch(url, {
        method,
        headers,
        body,
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      });

      const text = (await response.text()).slice(0, 64 * 1024);
      let data = text;
      try { data = text ? JSON.parse(text) : null; } catch {}

      this.addLog(`Network request: ${method} ${url.origin}`, "network", response.ok ? "success" : "error");
      sendResponse({
        success: true,
        ok: response.ok,
        status: response.status,
        headers: Object.fromEntries(response.headers.entries()),
        data,
      });
    } catch (error) {
      this.addLog(`Network request failed: ${scriptId}`, "network", "error");
      sendResponse({ success: false, error: error.name === "TimeoutError" ? "Request timed out" : error.message });
    }
  }
}

const backgroundManager = new BackgroundScriptManager();
