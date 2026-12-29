/**
 * ScriptRunner - Content script for the Injector Chrome extension
 * Runs the saved scripts whose address matches this page
 */
class ScriptRunner {
  constructor() {
    this.scripts = {};
    this.executedScripts = new Set();
    this.pendingExecutions = new Map();
    this.lastUrl = location.href;
    this.autoRun = true;
    this.debug = false;
    this.start();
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
        case "pickParts":
          InjectorPicker.start({
            hint: "Point at the part your script is about, then click it.",
            many: true,
            done: "Use these",
          }).then((parts) => sendResponse({ parts, url: location.href, title: document.title }));
          return true; // answered once the user has finished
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
    if (this.orphaned) return;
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

  /**
   * After an update or reload of the extension, tabs that were open keep this
   * old copy, and every call to the extension fails. The next page gets a new one.
   */
  get orphaned() {
    return !chrome.runtime?.id;
  }

  onUrlChange() {
    if (this.orphaned) return;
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
    if (this.orphaned) return;
    const name = this.scripts[id]?.name || id;
    chrome.runtime.sendMessage({ action: "runScript", scriptId: id }, (response) => {
      const error = chrome.runtime.lastError?.message || response?.error;
      if (error) console.warn(`[Injector] ${name}: ${error}`);
      else this.log("Ran:", name);
    });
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
});
