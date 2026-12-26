/** The popup: the scripts for the site you are on. */
class PopupManager {
  constructor() {
    this.scripts = {};
    this.lastRun = {};
    this.query = "";
    this.tab = null;
    InjectorUI.paintIcons();
    this.setupScripts();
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

    await this.loadScripts();
  }

  /** One line under the site name. The header turns orange when a script is on. */
  drawState() {
    const on = this.matching().filter((s) => s.enabled !== false).length;
    this.$("siteState").textContent = on ? `${on} script${on > 1 ? "s" : ""} on` : "Nothing running here";
    document.body.classList.toggle("live", on > 0);
  }

  /* ── SCRIPTS ── */
  setupScripts() {
    this.$("settingsBtn").addEventListener("click", () => this.openManager());
    this.$("blockedManage").addEventListener("click", () => this.openManager());
    this.$("addBtn").addEventListener("click", () =>
      this.openManager("?action=add&site=" + encodeURIComponent(this.host || "")),
    );
    this.$("templatesBtn").addEventListener("click", () =>
      this.openManager("?tab=templates&site=" + encodeURIComponent(this.host || "")),
    );
    this.$("moveBtn").addEventListener("click", () => chrome.tabs.create({ url: chrome.runtime.getURL("login.html") + "?tab=" + this.tab.id }));
    this.$("askBtn").addEventListener("click", () => this.askAI());
    this.$("searchInput").addEventListener("input", (e) => {
      this.query = e.target.value.trim().toLowerCase();
      this.drawScripts();
    });
  }

  /** The page goes along, so the user can point at parts of it. */
  askAI(more = {}) {
    const query = new URLSearchParams({ tab: "ask", page: this.tab.id, url: this.tab.url, title: this.tab.title || "", ...more });
    this.openManager("?" + query);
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
        : `<h2>No scripts for this site</h2><p>Injector changes nothing until you add one.</p>`;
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
        <div class="script-sub ${failed ? "error" : ""}" title="${esc(sub)}">${esc(sub)}</div>${failed ? `<button class="link fix" type="button">Fix with AI</button>` : ""}</div>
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
    const fix = () => this.askAI({ fix: script.id });
    li.querySelector(".fix")?.addEventListener("click", fix);
    const more = li.querySelector(".more");
    more.addEventListener("click", () =>
      InjectorUI.menu(more, [
        { label: "Edit", icon: "edit", run: () => this.openManager("?edit=" + encodeURIComponent(script.id)) },
        { label: "Fix with AI", icon: "spark", run: fix },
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
}

const popup = new PopupManager();

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.userScripts || changes.lastRun) && popup.host) popup.loadScripts();
});
