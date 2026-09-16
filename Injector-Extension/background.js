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
          hiddenSettings: {},
          autoScrollSettings: {},
          settings: { autoRun: true, debugMode: false },
        });
      } else {
        // Ensure hiddenSettings exists for legacy updates
        const { hiddenSettings } =
          await chrome.storage.local.get("hiddenSettings");
        if (!hiddenSettings) {
          await chrome.storage.local.set({ hiddenSettings: {} });
        }

        // Ensure autoScrollSettings exists for legacy updates
        const { autoScrollSettings } =
          await chrome.storage.local.get("autoScrollSettings");
        if (!autoScrollSettings) {
          await chrome.storage.local.set({ autoScrollSettings: {} });
        }
      }
    } catch (error) {
      console.error("❌ Failed to initialize storage:", error);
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
        case "executeScript":
          await this.executeScriptInTab(
            request.tabId,
            request.code,
            request.scriptId,
            sendResponse,
          );
          break;
        case "executeScriptInMainWorld": {
          const tabId = request.tabId ?? sender.tab?.id;
          if (!tabId) {
            sendResponse({ error: "No tab ID available" });
            break;
          }
          await this.executeScriptInMainWorld(
            tabId,
            request.code,
            request.scriptId,
            sendResponse,
          );
          break;
        }
        case "getSettings":
          await this.getSettings(sendResponse);
          break;
        case "saveSettings":
          await this.saveSettings(request.settings, sendResponse);
          break;
        case "getLogs":
          sendResponse({ logs: this.logs });
          break;
        case "getHiddenSettings":
          await this.getHiddenSettings(request.hostname, sendResponse);
          break;
        case "saveHiddenSettings":
          await this.saveHiddenSettings(
            request.hostname,
            request.settings,
            sendResponse,
          );
          break;
        case "getAutoScrollSettings":
          await this.getAutoScrollSettings(request.hostname, sendResponse);
          break;
        case "saveAutoScrollSettings":
          await this.saveAutoScrollSettings(
            request.hostname,
            request.settings,
            sendResponse,
          );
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
    const { userScripts } = await chrome.storage.local.get("userScripts");
    const scripts = userScripts || {};

    // If scriptId is not provided or is empty, generate a new ID
    const finalScriptId =
      scriptId && scriptId.trim() !== ""
        ? scriptId
        : "script_" +
          Date.now() +
          "_" +
          Math.random().toString(36).substr(2, 9);

    scripts[finalScriptId] = {
      ...scriptData,
      enabled: true,
      createdAt: scripts[finalScriptId]?.createdAt || Date.now(),
      updatedAt: Date.now(),
    };

    await chrome.storage.local.set({ userScripts: scripts });
    this.addLog(`Script saved: ${scriptData.name}`, "save");
    sendResponse({ success: true, scriptId: finalScriptId });
  }

  /**
   * Delete a user script from storage
   * @param {string} scriptId - Unique identifier of script to delete
   * @param {Function} sendResponse - Function to send deletion confirmation
   */
  async deleteScript(scriptId, sendResponse) {
    const { userScripts } = await chrome.storage.local.get("userScripts");
    const scripts = userScripts || {};

    if (scripts[scriptId]) {
      delete scripts[scriptId];
      await chrome.storage.local.set({ userScripts: scripts });
      this.addLog(`Script deleted: ${scriptId}`, "delete");
      sendResponse({ success: true });
    } else {
      sendResponse({ error: "Script not found" });
    }
  }

  /**
   * Enable or disable a user script
   * @param {string} scriptId - Unique identifier of script to toggle
   * @param {boolean} enabled - New enabled state
   * @param {Function} sendResponse - Function to send confirmation
   */
  async toggleScript(scriptId, enabled, sendResponse) {
    const { userScripts } = await chrome.storage.local.get("userScripts");
    const scripts = userScripts || {};

    if (scripts[scriptId]) {
      scripts[scriptId].enabled = enabled;
      await chrome.storage.local.set({ userScripts: scripts });
      this.addLog(
        `Script ${enabled ? "enabled" : "disabled"}: ${scriptId}`,
        "toggle",
      );
      sendResponse({ success: true });
    }
  }

  /**
   * Execute script in isolated world context of a tab
   * Uses chrome.scripting.executeScript with function injection
   *
   * @param {number} tabId - Target tab ID
   * @param {string} code - JavaScript code to execute
   * @param {string} scriptId - Script identifier for logging
   * @param {Function} sendResponse - Function to send execution result
   */
  async executeScriptInTab(tabId, code, scriptId, sendResponse) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        func: (scriptCode) => {
          try {
            // Create a function from the code and execute it
            const fn = new Function(scriptCode);
            fn();
          } catch (error) {
            console.error("Script execution error:", error);
            throw error;
          }
        },
        args: [code],
      });

      this.addLog(`Executed: ${scriptId}`, "execute", "success");
      this.recordLastRun(scriptId, "success");
      sendResponse({ success: true });
    } catch (error) {
      this.addLog(`Failed: ${scriptId}`, "execute", "error");
      this.recordLastRun(scriptId, "error", error.message);
      sendResponse({ error: error.message });
    }
  }

  /**
   * Execute script in MAIN world context using blob URL technique
   *
   * This is THE ONLY METHOD that bypasses strict CSP with nonce:
   * - Creates a blob:// URL containing the script
   * - Blob URLs are exempt from CSP script-src restrictions
   * - Works on sites like Binance that use nonce-based CSP
   *
   * How it works:
   * 1. Create a Blob containing the JavaScript code
   * 2. Create a URL from the Blob (blob://...)
   * 3. Inject <script src="blob://...">
   * 4. Browser loads and executes the blob (CSP doesn't block blob://)
   * 5. Clean up the blob URL after execution
   *
   * @param {number} tabId - Target tab ID
   * @param {string} code - JavaScript code to execute
   * @param {string} scriptId - Script identifier for logging
   * @param {Function} sendResponse - Function to send execution result
   */
  async executeScriptInMainWorld(tabId, code, scriptId, sendResponse) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        world: "MAIN",
        func: (scriptCode, scriptName) => {
          const flagName =
            "injector_run_" + Math.random().toString(36).substr(2, 9);

          const wrappedCode = `
            window['${flagName}'] = true;
            (function() {
                try {
                    ${scriptCode}
                    console.log('[Injector] Script executed: ${scriptName}');
                } catch (error) {
                    console.error('[Injector] Script execution error in "${scriptName}":', error);
                }
            })();
          `;

          const getNonce = () => {
            const script = document.querySelector("script[nonce]");
            if (script) return script.nonce || script.getAttribute("nonce");
            for (const s of document.scripts) {
              if (s.nonce || s.getAttribute("nonce"))
                return s.nonce || s.getAttribute("nonce");
            }
            return null;
          };

          const nonce = getNonce();

          // ==========================================
          // FALLBACK 1: INLINE SCRIPT
          // ==========================================
          try {
            const s1 = document.createElement("script");
            s1.textContent = wrappedCode;
            if (nonce) s1.setAttribute("nonce", nonce);
            (document.head || document.documentElement).appendChild(s1);
            s1.remove();
          } catch (e) {}

          if (window[flagName]) {
            delete window[flagName];
            return;
          }

          // ==========================================
          // FALLBACK 2: BLOB URL
          // ==========================================
          try {
            const s2 = document.createElement("script");
            const blob = new Blob([wrappedCode], { type: "text/javascript" });
            const url = URL.createObjectURL(blob);
            s2.src = url;
            if (nonce) s2.setAttribute("nonce", nonce);

            s2.onload = () => {
              URL.revokeObjectURL(url);
              s2.remove();
              delete window[flagName];
            };

            s2.onerror = () => {
              URL.revokeObjectURL(url);
              s2.remove();

              // ==========================================
              // FALLBACK 3: SET_TIMEOUT (Eval)
              // ==========================================
              if (!window[flagName]) {
                try {
                  setTimeout(wrappedCode, 0);
                } catch (err) {}
              }
            };
            (document.head || document.documentElement).appendChild(s2);
          } catch (e) {}

          // ==========================================
          // FALLBACK 4: GRACEFUL UI PROMPT (Chống CSP cứng)
          // ==========================================
          // Đợi 200ms để đảm bảo các cách trên đã báo lỗi xong
          setTimeout(() => {
            if (!window[flagName]) {
              console.warn(
                `[Injector] CSP blocks all automatic injection methods for "${scriptName}". Switching to Fallback 4 (UI Prompt).`,
              );

              const notifyId = "injector-csp-warning";
              if (document.getElementById(notifyId)) return;

              // Tạo UI thông báo bằng DOM API (Không bị CSP chặn)
              const div = document.createElement("div");
              div.id = notifyId;
              div.style.cssText = `
                position: fixed; top: 20px; right: 20px; width: 340px;
                background: #1c2133; border: 1px solid #ff5a71; border-radius: 10px;
                padding: 16px; box-shadow: 0 8px 30px rgba(0,0,0,0.6);
                z-index: 2147483647; font-family: 'Segoe UI', Tahoma, sans-serif; 
                color: #dce3f0;
              `;

              div.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 12px;">
                  <strong style="color: #ff5a71; font-size: 14px; display:flex; align-items:center; gap:6px;">
                    <span style="font-size:16px;">🛡️</span> CSP Blocked Script
                  </strong>
                  <span id="inj-close" style="cursor:pointer; color:#9ba8c4; font-size:16px; font-weight:bold;">✕</span>
                </div>
                <div style="font-size: 12.5px; line-height: 1.5; color: #9ba8c4; margin-bottom: 14px;">
                  This website has very strict CSP, the browser blocks the extension from automatically running code.<br><br>
                  To get the Session, you need to run the code manually through the Console.
                </div>
                <button id="inj-copy" style="width: 100%; padding: 10px; background: #ff5a71; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-weight: bold; font-size: 13px; transition: background 0.2s;">
                  ⎘ Copy Code & Open F12
                </button>
              `;

              document.body.appendChild(div);

              // Xử lý nút tắt
              document.getElementById("inj-close").onclick = () => div.remove();

              const btn = document.getElementById("inj-copy");
              btn.onmouseover = () => {
                if (btn.style.background === "rgb(255, 90, 113)")
                  btn.style.background = "#e04a5e";
              };
              btn.onmouseout = () => {
                if (btn.style.background === "rgb(224, 74, 94)")
                  btn.style.background = "#ff5a71";
              };

              // Xử lý nút copy (Dùng execCommand để vượt qua giới hạn HTTPS/Clipboard API)
              btn.onclick = () => {
                const tempText = document.createElement("textarea");
                tempText.value = scriptCode;
                document.body.appendChild(tempText);
                tempText.select();
                try {
                  document.execCommand("copy");
                  btn.textContent =
                    "✓ Copied! Please press F12 -> Console -> Paste (Ctrl+V)";
                  btn.style.background = "#2dd4a0";
                  setTimeout(() => div.remove(), 5500);
                } catch (err) {
                  btn.textContent = "❌ Copy error, please copy manually!";
                }
                tempText.remove();
              };
            } else {
              delete window[flagName];
            }
          }, 200);
        },
        args: [code, scriptId],
      });

      this.addLog(
        `Executed (or handled) in MAIN: ${scriptId}`,
        "execute",
        "success",
      );
      this.recordLastRun(scriptId, "success");
      sendResponse({ success: true });
    } catch (error) {
      this.addLog(`Failed: ${scriptId}`, "execute", "error");
      this.recordLastRun(scriptId, "error", error.message);
      sendResponse({ error: error.message });
    }
  }

  /**
   * Persist last-run metadata for a script so the popup can show
   * a freshness indicator ("ran 5s ago ✓" or "errored ⚠").
   *
   * Stored as { [scriptId]: { at, status, error? } } in chrome.storage.local
   * under key "lastRun". Capped at 200 entries to avoid unbounded growth.
   */
  async recordLastRun(scriptId, status, error) {
    if (!scriptId) return;
    try {
      const { lastRun } = await chrome.storage.local.get("lastRun");
      const map = lastRun || {};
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
      await chrome.storage.local.set({ lastRun: map });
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

  /**
   * Retrieve hidden element settings for a hostname
   * @param {string} hostname - Target hostname
   * @param {Function} sendResponse - Function to send settings back
   */
  async getHiddenSettings(hostname, sendResponse) {
    const { hiddenSettings } = await chrome.storage.local.get("hiddenSettings");
    const settings = hiddenSettings || {};
    sendResponse({ settings: settings[hostname] || null });
  }

  /**
   * Save hidden element settings for a hostname
   * @param {string} hostname - Target hostname
   * @param {Object} settings - Settings object { enabled: boolean, selectors: string }
   * @param {Function} sendResponse - Function to send confirmation
   */
  async saveHiddenSettings(hostname, settings, sendResponse) {
    const { hiddenSettings } = await chrome.storage.local.get("hiddenSettings");
    const currentSettings = hiddenSettings || {};

    currentSettings[hostname] = settings;

    await chrome.storage.local.set({ hiddenSettings: currentSettings });
    this.addLog(`Updated hidden elements for ${hostname}`, "save");
    sendResponse({ success: true });
  }

  /**
   * Retrieve auto scroll settings for a hostname
   * @param {string} hostname - Target hostname
   * @param {Function} sendResponse - Function to send settings back
   */
  async getAutoScrollSettings(hostname, sendResponse) {
    const { autoScrollSettings } = await chrome.storage.local.get("autoScrollSettings");
    const settings = autoScrollSettings || {};
    sendResponse({ settings: settings[hostname] || { enabled: false } });
  }

  /**
   * Save auto scroll settings for a hostname
   * @param {string} hostname - Target hostname
   * @param {Object} settings - Settings object { enabled: boolean }
   * @param {Function} sendResponse - Function to send confirmation
   */
  async saveAutoScrollSettings(hostname, settings, sendResponse) {
    const { autoScrollSettings } = await chrome.storage.local.get("autoScrollSettings");
    const currentSettings = autoScrollSettings || {};

    currentSettings[hostname] = settings;

    await chrome.storage.local.set({ autoScrollSettings: currentSettings });
    this.addLog(`Updated auto scroll for ${hostname}`, "save");
    sendResponse({ success: true });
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
      if (!script || script.enabled === false || script.executionContext !== "isolated") {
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

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15_000);
      const response = await fetch(url, {
        method,
        headers,
        body,
        credentials: "omit",
        redirect: "error",
        signal: controller.signal,
      });
      clearTimeout(timeout);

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
      sendResponse({ success: false, error: error.name === "AbortError" ? "Request timed out" : error.message });
    }
  }
}

const backgroundManager = new BackgroundScriptManager();
