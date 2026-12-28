importScripts("shared.js", "templates.js", "page-ui.js");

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
    this.recentNotes = new Map();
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

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes.userScripts || changes.settings) this.syncEarly();
      if (changes.userScripts) this.dropRules(changes.userScripts);
    });

    this.setupUserScripts();
    this.setupNotifications();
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
   * chrome.userScripts exists only after the user turns on "Allow User
   * Scripts" for Injector on Chrome's extensions page. It is the only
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
    this.syncEarly();
    chrome.userScripts.configureWorld({ messaging: true });
    chrome.runtime.onUserScriptMessage.addListener((request, sender, sendResponse) => {
      if (request?.action !== "scriptCall") return false;
      this.answerScript(request, sender).then(sendResponse, (error) => sendResponse({ success: false, error: error.message }));
      return true;
    });
    chrome.runtime.onUserScriptConnect.addListener((port) => {
      port.onMessage.addListener((request) => {
        this.listenFor(request, port).catch((error) => {
          try {
            port.postMessage({ error: error.message });
          } catch {} // the page is gone
        });
      });
    });
  }

  /**
   * Scripts that start before the page, or also run in frames, are handed to
   * Chrome. A message from the page would arrive after the site's own scripts.
   */
  syncEarly() {
    const PREFIX = "injector-early:"; // a script may register others of its own
    this.earlyQueue = (this.earlyQueue || Promise.resolve())
      .then(async () => {
        if (!this.userScriptsReady()) return;
        const { userScripts, settings } = await chrome.storage.local.get(["userScripts", "settings"]);
        const wanted = new Map();
        if (settings?.autoRun !== false) {
          for (const [id, script] of Object.entries(userScripts || {})) {
            if (script.enabled === false || !InjectorNeeds.early(script)) continue;
            wanted.set(PREFIX + id, {
              id: PREFIX + id,
              matches: ["<all_urls>"], // the code checks the address itself
              allFrames: Boolean(script.allFrames),
              runAt: script.runAt === "start" ? "document_start" : "document_end",
              world: InjectorNeeds.isolated(script) ? "USER_SCRIPT" : "MAIN",
              js: [{ code: await this.earlyCode(id, script) }],
            });
          }
        }
        const same = (a, b) => ["allFrames", "runAt", "world"].every((k) => a[k] === b[k]) && a.js?.[0]?.code === b.js[0].code;
        const old = [];
        for (const now of await chrome.userScripts.getScripts()) {
          if (!now.id.startsWith(PREFIX)) continue;
          if (wanted.has(now.id) && same(now, wanted.get(now.id))) wanted.delete(now.id);
          else old.push(now.id);
        }
        if (old.length) await chrome.userScripts.unregister({ ids: old });
        if (wanted.size) await chrome.userScripts.register([...wanted.values()]);
      })
      .catch((error) => console.error("Could not prepare the early scripts:", error));
    return this.earlyQueue;
  }

  /** Where an early script leaves its result, until content.js asks for it. */
  async earlyKey(scriptId) {
    return "__injector_" + (await this.passFor(`early:${scriptId}`)).slice(0, 24);
  }

  /**
   * The pattern is about the page in the tab. A frame of another site can only
   * see that page's origin, so there the pattern has to cover the whole site.
   */
  async earlyCode(scriptId, script) {
    return `(() => {
      let page = location.href;
      if (window !== top) {
        try {
          page = top.location.href;
        } catch {
          page = [...(location.ancestorOrigins || [])].pop() + "/";
        }
      }
      if (!${InjectorMatch.source}(page, ${JSON.stringify(script.pattern || scriptId)})) return;
      const result = ${await this.wrap(scriptId, script, "{ manual: false }")};
      if (window === top) Object.defineProperty(window, ${JSON.stringify(await this.earlyKey(scriptId))}, { value: result, configurable: true });
    })()`;
  }

  /**
   * All isolated scripts share one world and could send each other's ID. The
   * pass is only known to the script it was made for, so one script cannot read
   * what another one stored or use its permissions.
   */
  async passFor(scriptId) {
    this.secret ??= (async () => {
      const { passSecret } = await chrome.storage.local.get("passSecret");
      if (passSecret) return passSecret;
      const made = crypto.randomUUID() + crypto.randomUUID();
      await chrome.storage.local.set({ passSecret: made });
      return made;
    })();
    const bytes = new TextEncoder().encode(`${await this.secret}:${scriptId}`);
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return [...hash].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  /** The script behind a message, if its pass is right. */
  async scriptOf({ scriptId, pass }) {
    if (typeof scriptId !== "string" || pass !== (await this.passFor(scriptId))) throw new Error("Unknown script");
    const { userScripts } = await chrome.storage.local.get("userScripts");
    const script = userScripts?.[scriptId];
    if (!script) throw new Error("This script was deleted");
    return script;
  }

  /** A script calls Injector.request, store, notify, download or chrome. */
  async answerScript({ scriptId, pass, call, input }, sender) {
    const script = await this.scriptOf({ scriptId, pass });

    switch (call) {
      case "request":
        return new Promise((done) => this.makeNetworkRequest(scriptId, input, done));
      case "store":
        return { success: true, value: await this.useStore(scriptId, input || {}) };
      case "notify":
        this.checkGrant(script, "notify");
        await this.notify(scriptId, script, input || {}, sender.tab?.id);
        return { success: true };
      case "download":
        this.checkGrant(script, "download");
        return { success: true, value: await this.download(script, input || {}) };
      case "chrome":
        this.checkGrant(script, "chrome");
        return { success: true, value: await this.callChrome(input || {}, scriptId) };
      default:
        throw new Error("Unknown call");
    }
  }

  checkGrant(script, name) {
    if (!script.grants?.includes(name)) throw new Error(`Not allowed for this script. Edit it in Injector and tick “${InjectorNeeds.GRANTS[name]}”.`);
  }

  /** Finds chrome.a.b.c. Says which permission is missing if it is not there. */
  async chromePart(path) {
    if (!Array.isArray(path) || !path.length) throw new Error("Injector.chrome needs the name of a function");
    const wanted = InjectorNeeds.permissionOf(path, chrome.runtime.getManifest().optional_permissions);
    if (wanted && !(await chrome.permissions.contains({ permissions: [wanted] }))) {
      throw new Error(`Chrome’s “${wanted}” permission is missing. Edit this script in Injector and save it again, or select “Allow all” in Settings.`);
    }
    let owner = null;
    let part = chrome;
    for (const name of path) {
      owner = part;
      part = part?.[name];
    }
    if (part === undefined) throw new Error(`Chrome has no chrome.${path.join(".")} here`);
    return { owner, part };
  }

  /**
   * Injector.chrome.a.b(...) in a script. There is no list of what is allowed:
   * the user ticked "every Chrome API". A value, such as runtime.id, is read by
   * calling it without arguments.
   */
  async callChrome({ path, args = [] }, scriptId) {
    const { owner, part } = await this.chromePart(path);
    if (typeof part !== "function") return part;
    const kind = { updateDynamicRules: "dynamic", updateSessionRules: "session" }[path[0] === "declarativeNetRequest" && path[1]];
    // Noted first: a rule that is not there does no harm, a forgotten one does.
    if (kind) {
      await this.updateStorage("scriptRules", (all) => {
        const mine = (all[scriptId] ??= {});
        mine[kind] = [...new Set([...(mine[kind] || []), ...(args[0]?.addRules || []).map((rule) => rule.id)])];
      });
    }
    return Reflect.apply(part, owner, args);
  }

  /**
   * Chrome keeps network rules by itself. Without this, they would stay after
   * the script that made them was switched off, changed or deleted.
   */
  async dropRules({ oldValue = {}, newValue = {} }) {
    const over = Object.keys(oldValue).filter((id) => {
      const [was, is] = [oldValue[id], newValue[id]];
      return !is || (was.enabled !== false && is.enabled === false) || was.code !== is.code || was.pattern !== is.pattern;
    });
    if (!over.length) return;
    try {
      await this.updateStorage("scriptRules", async (all) => {
        for (const id of over) {
          const { dynamic = [], session = [] } = all[id] || {};
          if (dynamic.length) await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: dynamic });
          if (session.length) await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: session });
          delete all[id];
        }
      });
    } catch (error) {
      console.error("Could not remove the network rules of a script:", error);
    }
  }

  /** Injector.chrome.a.onB.addListener(...): one port for each listener. */
  async listenFor({ scriptId, pass, path, args = [] }, port) {
    let gone = false;
    port.onDisconnect.addListener(() => { gone = true; });
    this.checkGrant(await this.scriptOf({ scriptId, pass }), "chrome");
    const { part } = await this.chromePart(path);
    if (typeof part?.addListener !== "function") throw new Error(`chrome.${path.join(".")} is not an event`);
    if (gone) return;
    const tell = (...values) => port.postMessage({ values });
    part.addListener(tell, ...args);
    port.onDisconnect.addListener(() => part.removeListener(tell));
  }

  /** Each script has its own box, which the website cannot see. */
  async useStore(scriptId, { op, key, value }) {
    const LIMIT = 1024 * 1024;
    if (typeof key !== "string" || !key || key.length > 200 || key === "__proto__") {
      throw new Error("Injector.store needs a name of 1 to 200 characters");
    }
    const box = `data:${scriptId}`;
    if (op === "get") {
      await this.queue; // a value that is still being written counts
      const stored = (await chrome.storage.local.get(box))[box] || {};
      return Object.hasOwn(stored, key) ? stored[key] : undefined;
    }
    return this.updateStorage(box, (stored) => {
      if (op === "remove" || value === undefined) delete stored[key];
      else if (JSON.stringify({ ...stored, [key]: value }).length > LIMIT) throw new Error("Injector.store is full: a script can keep 1 MB");
      else stored[key] = value;
    });
  }

  /** What deleted scripts kept goes with them. */
  forget(scriptIds) {
    return chrome.storage.local.remove(scriptIds.map((id) => `data:${id}`));
  }

  setupNotifications() {
    chrome.notifications.onClicked.addListener(async (id) => {
      chrome.notifications.clear(id);
      const tabId = Number(id.match(/^script:(\d+):/)?.[1]);
      const tab = tabId && (await chrome.tabs.update(tabId, { active: true }).catch(() => null));
      if (tab) chrome.windows.update(tab.windowId, { focused: true });
    });
  }

  async notify(scriptId, script, { title, message }, tabId) {
    if (!String(title || message || "").trim()) throw new Error("Injector.notify needs a title or a message");
    // A loop in a script must not bury the user.
    const minute = Date.now() - 60_000;
    const recent = (this.recentNotes.get(scriptId) || []).filter((at) => at > minute);
    if (recent.length >= 10) throw new Error("Too many notifications: a script can show 10 a minute");
    this.recentNotes.set(scriptId, [...recent, Date.now()]);
    await chrome.notifications.create(`script:${tabId || 0}:${crypto.randomUUID()}`, {
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon128.png"),
      title: String(title || script.name).slice(0, 200),
      message: String(message || "").slice(0, 1000),
      contextMessage: `From your script “${String(script.name).slice(0, 80)}”`,
    });
  }

  async download(script, { url, filename }) {
    if (!/^(https?|data):/i.test(String(url))) throw new Error("Injector.download needs a web address, or text");
    const options = { url: String(url), saveAs: false, conflictAction: "uniquify" };
    if (filename) {
      const safe = String(filename).replace(/[\\/:*?"<>|~\u0000-\u001f]+/g, "-").replace(/^[.\s]+|[.\s]+$/g, "").slice(-180);
      if (safe) options.filename = safe;
    }
    const id = await chrome.downloads.download(options);
    this.addLog(`Download started by ${script.name}`, "download");
    // A server can still refuse. Wait for that answer, but not for large files.
    for (const until = Date.now() + 10_000; Date.now() < until; ) {
      const [item] = await chrome.downloads.search({ id });
      if (item?.state === "complete") return { state: "complete" };
      if (!item || item.state === "interrupted") throw new Error(`The file was not saved (${item?.error || "removed"})`);
      await new Promise((next) => setTimeout(next, 250));
    }
    return { state: "downloading" };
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
          await this.forget(ids);
          if (count) this.addLog(`Scripts deleted: ${count}`, "delete");
          sendResponse({ success: true, count });
          break;
        }
        case "deleteAllScripts": {
          const all = await this.updateStorage("userScripts", (scripts) => {
            const ids = Object.keys(scripts);
            ids.forEach((id) => delete scripts[id]);
            return ids;
          });
          await this.forget(all);
          sendResponse({ success: true });
          break;
        }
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
    if (found) {
      await this.forget([scriptId]);
      this.addLog(`Script deleted: ${scriptId}`, "delete");
    }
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
      } else if (InjectorNeeds.isolated(script)) {
        outcome = {
          error: "This script needs “Allow User Scripts”. Turn it on in Injector → Settings.",
        };
      } else {
        outcome = await this.runWithScriptTag(tabId, scriptId, script, manual);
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

  /** Injector.ui is only drawn on the page, so it works everywhere. */
  uiFor(scriptId, script) {
    if (!InjectorNeeds.of(script.code).has("ui")) return "";
    return `const Injector = Object.freeze({ ui: (${InjectorPageUI})(${JSON.stringify(this.partKey(scriptId))}) });`;
  }

  /** Goes into attribute names, so letters and digits only. */
  partKey(scriptId) {
    let hash = 5381;
    for (const ch of scriptId) hash = ((hash * 33) ^ ch.codePointAt(0)) >>> 0;
    return hash.toString(36);
  }

  /**
   * The functions that talk to the extension. They only exist in the isolated
   * world, so the page can neither see nor call them.
   */
  async privateApi(scriptId, script) {
    const ui = InjectorNeeds.of(script.code).has("ui") ? `ui: (${InjectorPageUI})(${JSON.stringify(this.partKey(scriptId))}),` : "";
    const who = JSON.stringify({ action: "scriptCall", scriptId, pass: await this.passFor(scriptId) });
    return `const Injector = (() => {
      const send = chrome.runtime.sendMessage.bind(chrome.runtime);
      const ask = async (call, input) => {
        const r = await send({ ...${who}, call, input });
        if (r && r.success) return r;
        throw new Error((r && r.error) || "Injector did not answer. Reload the page and try again.");
      };
      const dataUrl = (blob) => new Promise((done, fail) => {
        const reader = new FileReader();
        reader.onload = () => done(reader.result);
        reader.onerror = () => fail(reader.error);
        reader.readAsDataURL(blob);
      });
      const plain = (args) => args.map((value) => {
        if (typeof value === "function") throw new Error("Injector.chrome cannot pass a function on. It returns a promise, so use await.");
        return value;
      });
      const listeners = new Map();
      const eventAt = (path) => {
        const name = path.join(".");
        if (!listeners.has(name)) listeners.set(name, new Map());
        const active = listeners.get(name);
        return Object.freeze({
          addListener: (run, ...args) => {
            if (typeof run !== "function") throw new Error("addListener needs a function");
            if (active.has(run)) return;
            plain(args);
            const link = { port: null };
            active.set(run, link);
            const connect = () => {
              if (active.get(run) !== link) return;
              try {
                link.port = chrome.runtime.connect();
              } catch {
                return active.delete(run); // Injector was updated or removed
              }
              link.port.onMessage.addListener(({ error, values }) => {
                if (!error) return run(...values);
                active.delete(run);
                link.port.disconnect();
                console.error("[Injector] chrome." + name + ":", error);
              });
              // The extension sleeps when it has nothing to do. Connecting wakes it.
              link.port.onDisconnect.addListener(() => setTimeout(connect, 200));
              link.port.postMessage({ ...${who}, path, args });
            };
            connect();
          },
          removeListener: (run) => {
            const link = active.get(run);
            active.delete(run);
            link?.port?.disconnect();
          },
          hasListener: (run) => active.has(run),
        });
      };
      const chromeAt = (path) => new Proxy(function () {}, {
        // Without this, "await Injector.chrome.tabs" would wait forever.
        get: (target, name) => (typeof name === "symbol" || name === "then" ? undefined : /^on[A-Z]/.test(name) ? eventAt([...path, name]) : chromeAt([...path, name])),
        apply: async (target, self, args) => (await ask("chrome", { path, args: plain(args) })).value,
      });
      return Object.freeze({
        ${ui}
        chrome: chromeAt([]),
        request: (request) => ask("request", request),
        store: Object.freeze({
          get: async (key, fallback) => { const { value } = await ask("store", { op: "get", key }); return value === undefined ? fallback : value; },
          set: async (key, value) => { await ask("store", { op: "set", key, value }); },
          remove: async (key) => { await ask("store", { op: "remove", key }); },
        }),
        notify: async (note) => { await ask("notify", typeof note === "string" ? { message: note } : note); },
        download: async (file) => {
          const { url, text, filename } = typeof file === "string" ? { url: file } : file || {};
          let from = url;
          if (text !== undefined) from = await dataUrl(new Blob([String(text)], { type: "text/plain;charset=utf-8" }));
          else if (/^blob:/.test(url)) from = await dataUrl(await (await fetch(url)).blob());
          else if (url) from = new URL(url, document.baseURI).href;
          return (await ask("download", { url: from, filename })).value;
        },
      });
    })();`;
  }

  /** The script with its Injector functions, as an expression that gives the result. */
  async wrap(scriptId, script, run) {
    const api = InjectorNeeds.isolated(script) ? await this.privateApi(scriptId, script) : this.uiFor(scriptId, script);
    return `(() => {
      try {
        ${api}
        (function (injectorRun) {
${script.code}
        }).call(window, ${run});
        return { ok: true };
      } catch (error) {
        console.error("[Injector] " + ${JSON.stringify(String(script.name))} + ":", error);
        return { error: String((error && error.message) || error) };
      }
    })()`;
  }

  async runWithUserScripts(tabId, scriptId, script, manual) {
    let code = await this.wrap(scriptId, script, `{ manual: ${Boolean(manual)}, tabId: ${tabId} }`);
    if (!manual && InjectorNeeds.early(script)) {
      // Chrome has started it already: take that result and do not run it twice.
      const key = JSON.stringify(await this.earlyKey(scriptId));
      code = `(() => {
        const done = window[${key}];
        if (!done) return ${code};
        delete window[${key}];
        return done;
      })()`;
    }

    const frames = await chrome.userScripts.execute({
      target: { tabId, ...(manual && script.allFrames ? { allFrames: true } : {}) },
      world: InjectorNeeds.isolated(script) ? "USER_SCRIPT" : "MAIN",
      injectImmediately: true,
      js: [{ code }],
    });
    const frame = frames.find((f) => f.frameId === 0) || frames[0];
    if (frame?.error) return { error: frame.error };
    return frame?.result?.ok
      ? { ok: true }
      : { error: frame?.result?.error || "The script could not start. Check it for syntax errors." };
  }

  /**
   * Default path: add the code to the page as a script element. The page's own
   * Content Security Policy applies, so a strict site can still refuse it.
   */
  async runWithScriptTag(tabId, scriptId, script, manual) {
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId },
      world: "MAIN",
      args: [script.code, String(script.name), Boolean(manual), this.uiFor(scriptId, script), tabId],
      func: async (userCode, name, manual, api, tabId) => {
        const key = "__injector_" + Math.random().toString(36).slice(2);
        const code = `window[${JSON.stringify(key)}] = "started";
(function () { try { ${api}
(function (injectorRun) {
${userCode}
}).call(window, { manual: ${manual}, tabId: ${tabId} }); window[${JSON.stringify(key)}] = "ok"; } catch (error) {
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
      if (!mayRun || !InjectorNeeds.isolated(script)) {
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
