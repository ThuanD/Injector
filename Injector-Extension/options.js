/** Script manager: list, editor, templates, guide and settings. */
class OptionsManager {
  constructor() {
    this.scripts = {};
    this.lastRun = {};
    this.filter = "all";
    this.query = "";
    this.picked = null; // a Set of ids while selecting several
    this.shown = [];
    InjectorUI.paintIcons();
    document.getElementById("version").textContent = `Version ${chrome.runtime.getManifest().version}`;
    this.setupNav();
    this.setupList();
    this.setupSettings();
    this.setupAsk();
    this.start();
  }

  $(id) {
    return document.getElementById(id);
  }

  async start() {
    const params = new URLSearchParams(location.search);
    // Opened from the popup: templates start with that website filled in.
    this.site = (params.get("site") || "").replace(/^www\./, "");
    this.drawTemplates();
    this.goTo(params.get("tab") || "scripts", false);
    if (params.get("tab") === "ask") this.askAbout(params);
    await this.load();
    if (params.get("tab") === "ask" && params.get("fix")) this.startFix(params.get("fix"));
    const edit = params.get("edit");
    if (edit && this.scripts[edit]) this.openEditor({ id: edit });
    else if (params.get("action") === "add") {
      this.openEditor({ values: { pattern: this.site ? `*.${this.site}` : "" } });
    }
    // A reload should not open the editor again.
    this.setAddress((now) => ["edit", "action"].forEach((key) => now.delete(key)));
  }

  /** Change the query of this page without loading it again. */
  setAddress(change) {
    const params = new URLSearchParams(location.search);
    change(params);
    history.replaceState(null, "", location.pathname + (params.size ? `?${params}` : ""));
  }

  /* ── NAVIGATION ── */
  setupNav() {
    document.querySelectorAll("nav [data-page]").forEach((b) => b.addEventListener("click", () => this.goTo(b.dataset.page)));
    document.querySelectorAll("[data-go]").forEach((b) =>
      b.addEventListener("click", () => (b.dataset.go === "new" ? this.openEditor() : this.goTo(b.dataset.go))),
    );
    this.$("topAddBtn").addEventListener("click", () => this.openEditor());
  }

  goTo(page, focus = true) {
    if (!this.$(`page-${page}`)) page = "scripts";
    document.querySelectorAll("nav [data-page]").forEach((b) => {
      if (b.dataset.page === page) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
    document.querySelectorAll(".page").forEach((p) => p.classList.toggle("active", p.id === `page-${page}`));
    window.scrollTo(0, 0);
    // A reload stays on this page.
    this.setAddress((params) => params.set("tab", page));
    if (focus) this.$(`t-${page}`).focus();
  }

  /* ── SCRIPT LIST ── */
  setupList() {
    this.$("searchInput").addEventListener("input", (e) => {
      this.query = e.target.value.trim().toLowerCase();
      this.drawList();
    });
    document.querySelectorAll(".filter-btn").forEach((b) =>
      b.addEventListener("click", () => {
        this.filter = b.dataset.filter;
        this.drawList();
      }),
    );
    this.$("selectBtn").addEventListener("click", () => {
      this.pickSeveral(true);
      this.$("pickAll").focus();
    });
    this.$("pickCancel").addEventListener("click", () => {
      this.pickSeveral(false);
      this.$("selectBtn").focus();
    });
    this.$("pickAll").addEventListener("change", (e) => {
      this.picked = new Set(e.target.checked ? this.shown : []);
      this.drawList();
    });
    this.$("pickExport").addEventListener("click", () => this.exportScripts([...this.picked]));
    this.$("pickDelete").addEventListener("click", () => this.removePicked());
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.picked && e.target !== this.$("searchInput") && !document.querySelector("dialog[open]")) this.pickSeveral(false);
    });
  }

  pickSeveral(on) {
    this.picked = on ? new Set() : null;
    this.drawList();
  }

  drawPicked() {
    const n = this.picked?.size || 0;
    this.$("pickedBar").hidden = !this.picked;
    this.$("selectBtn").hidden = Boolean(this.picked);
    this.$("pickCount").textContent = n ? `${n} selected` : "Select all";
    this.$("pickAll").checked = n > 0 && n === this.shown.length;
    this.$("pickAll").indeterminate = n > 0 && n < this.shown.length;
    this.$("pickExport").disabled = this.$("pickDelete").disabled = !n;
  }

  async removePicked() {
    const ids = [...this.picked];
    const names = ids.slice(0, 5).map((id) => `“${this.scripts[id].name}”`).join(", ");
    const yes = await InjectorUI.ask({
      title: ids.length === 1 ? "Delete this script?" : `Delete ${ids.length} scripts?`,
      text: `${names}${ids.length > 5 ? ` and ${ids.length - 5} more` : ""} will be gone for good. Export them first if you might need them.`,
      yes: "Delete",
      danger: true,
    });
    if (!yes) return;
    const res = await InjectorUI.send({ action: "deleteScripts", scriptIds: ids });
    if (res.error) return InjectorUI.toast(res.error, "error");
    this.pickSeveral(false);
    InjectorUI.toast(`Deleted ${res.count} ${res.count === 1 ? "script" : "scripts"}`);
  }

  async load() {
    const { userScripts, lastRun } = await chrome.storage.local.get(["userScripts", "lastRun"]);
    this.scripts = userScripts || {};
    this.lastRun = lastRun || {};
    this.drawList();
  }

  drawList() {
    const { esc, icon } = InjectorUI;
    const all = Object.entries(this.scripts);
    const isOn = (s) => s.enabled !== false;
    const on = all.filter(([, s]) => isOn(s)).length;
    this.$("n-all").textContent = all.length;
    this.$("n-active").textContent = on;
    this.$("n-disabled").textContent = all.length - on;
    this.$("scriptTools").hidden = all.length === 0;
    document.querySelectorAll(".filter-btn").forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.filter === this.filter)),
    );

    const shown = all.filter(([id, s]) => {
      if (this.filter === "active" && !isOn(s)) return false;
      if (this.filter === "disabled" && isOn(s)) return false;
      return `${s.name} ${s.pattern || id} ${s.description || ""}`.toLowerCase().includes(this.query);
    });

    // Only what you can see can be selected, so nothing hidden gets deleted.
    this.shown = shown.map(([id]) => id);
    if (!all.length) this.picked = null;
    if (this.picked) this.picked = new Set(this.shown.filter((id) => this.picked.has(id)));
    this.drawPicked();

    const list = this.$("scriptsGrid");
    list.replaceChildren();
    if (!shown.length) {
      const li = document.createElement("li");
      li.className = "empty";
      li.innerHTML = all.length
        ? `<h2>Nothing matches</h2><p>Try another word or show all scripts.</p><div><button class="btn" type="button" data-do="reset">Show all</button></div>`
        : `${InjectorUI.picture("empty")}<h2>Add your first script</h2>
           <p>Take a ready-made template, ask an AI, or write your own. Injector changes nothing until you do.</p>
           <div><button class="btn main" type="button" data-do="templates">Browse templates</button><button class="btn" type="button" data-do="new">Write a script</button></div>`;
      const act = {
        reset: () => {
          this.filter = "all";
          this.query = this.$("searchInput").value = "";
          this.drawList();
        },
        templates: () => this.goTo("templates"),
        new: () => this.openEditor(),
      };
      li.querySelectorAll("[data-do]").forEach((b) => b.addEventListener("click", act[b.dataset.do]));
      list.appendChild(li);
      return;
    }

    shown.forEach(([id, s]) => {
      const run = this.lastRun[id];
      const failed = run?.status === "error";
      const day = (t) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
      const when = failed ? `Last run failed: ${run.error || "unknown error"}` : run ? `Last ran ${day(run.at)}` : "Not run yet";
      const li = document.createElement("li");
      li.className = `row${isOn(s) ? "" : " is-off"}`;
      if (this.picked) {
        const has = this.picked.has(id);
        li.classList.add("can-pick");
        li.classList.toggle("is-picked", has);
        li.innerHTML = `
        <input type="checkbox" class="pick" aria-label="Select ${esc(s.name)}" ${has ? "checked" : ""}>
        <div><div class="row-name">${esc(s.name)}</div>${s.description ? `<div class="row-desc">${esc(s.description)}</div>` : ""}</div>
        <div class="row-where"><code title="${esc(s.pattern || id)}">${esc(s.pattern || id)}</code><span class="${failed ? "error" : ""}">${esc(when)}</span></div>`;
        const box = li.querySelector(".pick");
        li.addEventListener("click", (e) => {
          if (e.target !== box) box.checked = !box.checked;
          if (box.checked) this.picked.add(id);
          else this.picked.delete(id);
          li.classList.toggle("is-picked", box.checked);
          this.drawPicked();
        });
        list.appendChild(li);
        return;
      }
      li.innerHTML = `
        <input type="checkbox" class="switch" aria-label="Run ${esc(s.name)} automatically" ${isOn(s) ? "checked" : ""}>
        <div><div class="row-name">${esc(s.name)}</div>${s.description ? `<div class="row-desc">${esc(s.description)}</div>` : ""}</div>
        <div class="row-where"><code title="${esc(s.pattern || id)}">${esc(s.pattern || id)}</code><span class="${failed ? "error" : ""}">${esc(when)}</span></div>
        <div class="row-do"><button class="btn small edit-btn" type="button">Edit</button>
          <button class="icon-btn more" type="button" title="More" aria-label="More for ${esc(s.name)}" aria-haspopup="menu" aria-expanded="false">${icon("more")}</button></div>`;
      if (failed) {
        const fix = document.createElement("button");
        fix.type = "button";
        fix.className = "link fix-btn";
        fix.textContent = "Fix with AI";
        fix.addEventListener("click", () => this.fixWithAI(id));
        li.querySelector(".row-where").append(fix);
      }
      li.querySelector(".switch").addEventListener("change", async (e) => {
        const res = await InjectorUI.send({ action: "toggleScript", scriptId: id, enabled: e.target.checked });
        if (res.error) InjectorUI.toast(res.error, "error");
      });
      li.querySelector(".edit-btn").addEventListener("click", () => this.openEditor({ id }));
      const more = li.querySelector(".more");
      more.addEventListener("click", () =>
        InjectorUI.menu(more, [
          { label: "Edit", icon: "edit", run: () => this.openEditor({ id }) },
          { label: "Fix with AI", icon: "spark", run: () => this.fixWithAI(id) },
          { label: "View code", icon: "eye", run: () => this.viewCode(s.name, s.code) },
          { label: "Duplicate", icon: "copy", run: () => this.duplicate(id) },
          { label: "Delete", icon: "trash", danger: true, run: () => this.remove(id) },
        ]),
      );
      list.appendChild(li);
    });
  }

  async duplicate(id) {
    const { createdAt, ...copy } = this.scripts[id];
    const pattern = copy.pattern || id;
    // The copy starts switched off, otherwise the same job would run twice.
    const res = await InjectorUI.send({
      action: "saveScript",
      scriptData: { ...copy, pattern, name: `${copy.name} (copy)`, enabled: false },
    });
    InjectorUI.toast(res.error || "Duplicated. The copy is off.", res.error ? "error" : "");
  }

  async remove(id) {
    const yes = await InjectorUI.ask({
      title: "Delete this script?",
      text: `“${this.scripts[id].name}” will be gone for good. Export a backup first if you might need it.`,
      yes: "Delete",
      danger: true,
    });
    if (!yes) return;
    const res = await InjectorUI.send({ action: "deleteScript", scriptId: id });
    InjectorUI.toast(res.error || "Deleted", res.error ? "error" : "");
  }

  /* ── CODE VIEWER ── */
  viewCode(name, code, onUse) {
    const box = document.createElement("dialog");
    box.className = "editor viewer";
    box.innerHTML = `<form method="dialog">
      <div class="editor-head"><h2>${InjectorUI.esc(name)}</h2><button class="icon-btn" value="close" aria-label="Close">${InjectorUI.icon("close")}</button></div>
      <pre tabindex="0"></pre>
      <div class="editor-foot"><div><button class="btn" type="button" data-copy>${InjectorUI.icon("copy")}Copy</button>${onUse ? '<button class="btn main" value="use">Use template</button>' : ""}</div></div></form>`;
    box.querySelector("pre").textContent = code || "";
    box.querySelector("[data-copy]").addEventListener("click", () => this.copy(code || ""));
    box.addEventListener("close", () => {
      box.remove();
      if (box.returnValue === "use") onUse();
    });
    document.body.appendChild(box);
    box.showModal();
  }

  copy(text) {
    return navigator.clipboard.writeText(text).then(
      () => InjectorUI.toast("Copied"),
      () => InjectorUI.toast("Chrome did not allow copying", "error"),
    );
  }

  /* ── EDITOR ── one form for new, edit and template ── */
  openEditor({ id = null, values = {}, template = null, fromAnswer = false, code = null } = {}) {
    const { esc, icon } = InjectorUI;
    const saved = id ? this.scripts[id] : null;
    const v = { pattern: "", name: "", description: "", code: "", ...template, ...values, ...saved };
    if (id) v.pattern = saved.pattern || id;
    if (code) v.code = code; // a repaired version of a saved script
    const isolated = InjectorNeeds.isolated(v);
    const title = code ? "Check the repaired script" : id ? "Edit script" : template ? "New script from template" : fromAnswer ? "New script from your AI" : "New script";

    const starting = !id && !template && !fromAnswer;

    const must = `<span class="must" aria-hidden="true">*</span>`;
    const box = document.createElement("dialog");
    box.className = "editor";
    box.innerHTML = `<form novalidate>
      <div class="editor-head"><h2>${title}</h2><button class="icon-btn" type="button" data-cancel aria-label="Close">${icon("close")}</button></div>
      <div class="editor-body">
        <p class="must-note">${must} Required</p>
        <section>
          <h3>Where it runs</h3>
          <label class="lab" for="f-pattern">Website address ${must}</label>
          <input class="field code-line" id="f-pattern" required value="${esc(v.pattern)}" placeholder="*.example.com" spellcheck="false" autocomplete="off" aria-describedby="patternHint">
          <p class="hint" id="patternHint"></p>
          <details class="test"><summary>Test an address</summary><p class="hint">Paste a link to see whether the script would run there. This is not saved.</p><div class="try"><input class="field" id="f-try" type="url" placeholder="https://www.example.com/page" aria-label="Page address to check" spellcheck="false" autocomplete="off"><output class="verdict" id="verdict" for="f-try f-pattern">Not checked</output></div></details>
        </section>
        <section class="stack">
          <h3 style="margin:0">What it does</h3>
          <div><label class="lab" for="f-name">Name ${must}</label><input class="field" id="f-name" required value="${esc(v.name)}" placeholder="Hide the sidebar" autocomplete="off"></div>
          <div><label class="lab" for="f-code">JavaScript or CSS ${must}</label>${starting ? `<div class="starters" role="group" aria-label="Start with"><span>Start with</span>${InjectorStarters.map((s, i) => `<button type="button" data-starter="${i}">${esc(s.label)}</button>`).join("")}</div>` : ""}<textarea class="field code" id="f-code" required spellcheck="false" placeholder=".sidebar { display: none !important; }">${esc(v.code)}</textarea><p class="hint code-hint" id="codeHint" role="status"></p></div>
          <div><label class="lab" for="f-desc">Note to yourself (optional)</label><textarea class="field" id="f-desc" rows="2">${esc(v.description)}</textarea></div>
        </section>
        <details ${isolated || InjectorNeeds.early(v) ? "open" : ""}>
          <summary>Advanced: when it starts and what it may do outside the page (optional)</summary>
          <div class="grants" role="group" aria-label="This script may">
            ${Object.entries(InjectorNeeds.GRANTS).map(([name, label]) => `<label class="check"><input type="checkbox" id="g-${name}" ${v.grants?.includes(name) ? "checked" : ""}><span>${label}</span></label>`).join("")}
          </div>
          <div class="two">
            <div><label class="lab" for="f-context">Runs in</label><select class="field" id="f-context">
              <option value="main">The page (default)</option><option value="isolated" ${isolated ? "selected" : ""}>Isolated world, apart from the page</option></select></div>
            <div><label class="lab" for="f-endpoints">Addresses it may contact, one per line</label><textarea class="field code-line" id="f-endpoints" rows="2" spellcheck="false" placeholder="https://api.example.com">${esc((v.networkPermissions || []).join("\n"))}</textarea></div>
          </div>
          <div class="two">
            <div><label class="lab" for="f-runat">Starts</label><select class="field" id="f-runat">
              <option value="end">When the page has loaded (default)</option><option value="start" ${v.runAt === "start" ? "selected" : ""}>Before the page’s own scripts</option></select></div>
            <label class="check frames"><input type="checkbox" id="f-frames" ${v.allFrames ? "checked" : ""}><span>Also run inside frames, such as embedded players and ads</span></label>
          </div>
          <p class="hint" id="earlyHint"></p>
          <p class="hint" id="apiHint">Only the isolated world has <code>Injector.request</code>, <code>store</code>, <code>notify</code>, <code>download</code> and <code>chrome</code>. A script that uses them goes there by itself. It can still change the page.</p>
        </details>
        <label class="check"><input type="checkbox" id="secConfirm" required><span>${must} I trust this code. It can read and change everything on the pages above.${template && !template.verified ? " This template has not been tested one by one, so read it first." : ""}</span></label>
      </div>
      <div class="editor-foot">
        <label class="check"><input type="checkbox" class="switch" id="f-enabled" ${(id && saved.enabled !== false) ? "checked" : ""}><span>Run automatically</span></label>
        <div><button class="btn quiet" type="button" data-cancel>Cancel</button><button class="btn main save-btn" type="submit">${id ? "Save changes" : "Add script"}</button></div>
      </div></form>`;

    const f = (name) => box.querySelector(`#${name}`);
    const read = () => ({
      name: f("f-name").value.trim(),
      pattern: f("f-pattern").value.trim(),
      description: f("f-desc").value.trim(),
      code: f("f-code").value.trim(),
      enabled: f("f-enabled").checked,
      executionContext: f("f-context").value,
      runAt: f("f-runat").value,
      allFrames: f("f-frames").checked,
      endpoints: f("f-endpoints").value,
      grants: Object.keys(InjectorNeeds.GRANTS).filter((name) => f(`g-${name}`).checked),
    });

    const checkPattern = () => {
      const { pattern } = read();
      f("patternHint").textContent = InjectorMatch.describe(pattern);
      let url = f("f-try").value.trim();
      if (url && !/^[a-z]+:\/\//i.test(url)) url = "https://" + url;
      const hit = url && pattern && InjectorMatch.matches(url, pattern);
      f("verdict").textContent = !url || !pattern ? "Not checked" : hit ? "Runs here" : "Does not run";
      f("verdict").classList.toggle("yes", Boolean(hit));
    };
    f("f-pattern").addEventListener("input", checkPattern);
    f("f-try").addEventListener("input", checkPattern);
    checkPattern();

    const apiText = f("apiHint").innerHTML;
    const hintApi = () => {
      const missing = InjectorNeeds.isolated(read()) && !this.userScripts;
      f("apiHint").classList.toggle("error", missing);
      if (missing) f("apiHint").textContent = "This will not run yet: turn on “Allow User Scripts” in Settings first.";
      else f("apiHint").innerHTML = apiText;
    };
    f("f-context").addEventListener("change", hintApi);
    const hintEarly = () => {
      const early = InjectorNeeds.early(read());
      f("earlyHint").classList.toggle("error", early && !this.userScripts);
      f("earlyHint").textContent = !early ? ""
        : !this.userScripts ? "This needs “Allow User Scripts” in Settings. Without it, the script starts later and only in the page itself."
        : f("f-runat").value === "start" ? "document.body does not exist yet when the script starts." : "";
    };
    f("f-runat").addEventListener("change", hintEarly);
    f("f-frames").addEventListener("change", hintEarly);
    hintEarly();
    // Mistakes show while typing, after a short pause.
    let typing;
    const checkCode = async () => {
      const code = f("f-code").value;
      const problem = await InjectorSyntax.check(code);
      if (code !== f("f-code").value) return; // changed in the meantime
      const hint = f("codeHint");
      hint.classList.toggle("error", Boolean(problem));
      hint.textContent = problem ? `Line ${problem.line}: ${problem.message}. ` : code.trim() ? "No syntax errors." : "";
      if (!problem) return;
      const show = document.createElement("button");
      show.type = "button";
      show.className = "link";
      show.textContent = "Show me";
      show.addEventListener("click", () => this.showLine(f("f-code"), problem.line));
      hint.append(show);
    };
    f("f-code").addEventListener("input", () => {
      clearTimeout(typing);
      typing = setTimeout(checkCode, 400);
      hintApi();
      // What the code asks for is ticked in there, so show it.
      if (InjectorNeeds.isolated({ code: read().code })) f("apiHint").closest("details").open = true;
    });
    hintApi();

    box.querySelectorAll("[data-starter]").forEach((b) =>
      b.addEventListener("click", async () => {
        const starter = InjectorStarters[b.dataset.starter];
        const { code, name } = read();
        const own = code && !InjectorStarters.some((s) => s.code === code);
        if (own && !(await InjectorUI.ask({ title: "Replace your code?", text: `“${starter.label}” takes the place of what you wrote.`, yes: "Replace" }))) return;
        f("f-code").value = starter.code;
        if (!name || InjectorStarters.some((s) => s.name === name)) f("f-name").value = starter.name;
        f("f-code").dispatchEvent(new Event("input"));
        f("f-name").dispatchEvent(new Event("input"));
        f("f-code").focus();
        f("f-code").setSelectionRange(0, 0);
        f("f-code").scrollTop = 0;
      }),
    );

    // Closing by accident must not throw away code.
    const initial = JSON.stringify(read());
    if (InjectorNeeds.isolated({ code: v.code })) f("apiHint").closest("details").open = true;
    const leave = async () => {
      // A pasted answer is still on the Ask AI page, so leaving loses nothing.
      const dirty = JSON.stringify(read()) !== initial;
      if (dirty && !(await InjectorUI.ask({ title: "Discard your changes?", text: "What you typed here will be lost.", yes: "Discard", danger: true }))) return;
      box.close();
    };
    box.addEventListener("cancel", (e) => {
      e.preventDefault();
      leave();
    });
    box.querySelectorAll("[data-cancel]").forEach((b) => b.addEventListener("click", leave));
    box.addEventListener("close", () => box.remove());
    // Tab indents inside the code field; Escape then Tab still leaves it.
    f("f-code").addEventListener("keydown", (e) => {
      if (e.key !== "Tab" || e.shiftKey || !e.target.value) return;
      e.preventDefault();
      e.target.setRangeText("  ", e.target.selectionStart, e.target.selectionEnd, "end");
    });
    box.querySelector("form").addEventListener("submit", (e) => {
      e.preventDefault();
      this.save(box, f, id, read());
    });

    document.body.appendChild(box);
    box.showModal();
    checkCode();
    f(v.pattern ? (v.name ? "f-code" : "f-name") : "f-pattern").focus();
  }

  /** Select one line of a text field and bring it into view. */
  showLine(field, line) {
    const lines = field.value.split("\n");
    const from = lines.slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0);
    field.focus();
    field.setSelectionRange(from, from + lines[line - 1].length);
    field.scrollTop = Math.max(0, (line - 3) * parseFloat(getComputedStyle(field).lineHeight));
  }

  async save(box, f, id, data) {
    box.querySelectorAll(".problem").forEach((el) => el.remove());
    box.querySelectorAll(".wrong").forEach((el) => {
      el.classList.remove("wrong");
      el.removeAttribute("aria-invalid");
    });
    /** Say what is wrong right under the field, until it is changed. */
    const mark = (field, message) => {
      const el = f(field);
      const note = document.createElement("p");
      note.className = "hint error problem";
      note.textContent = message;
      (el.closest(".check") || el).after(note);
      el.classList.add("wrong");
      el.setAttribute("aria-invalid", "true");
      if (el.closest("details")) el.closest("details").open = true;
      const clear = () => {
        note.remove();
        el.classList.remove("wrong");
        el.removeAttribute("aria-invalid");
      };
      ["input", "change"].forEach((name) => el.addEventListener(name, clear, { once: true }));
      return el;
    };
    const fail = (field, message) => {
      mark(field, message).focus();
      InjectorUI.toast(message, "error");
    };
    const missing = [
      [!data.pattern, "f-pattern", "Say which website it should run on"],
      [!data.name, "f-name", "Give the script a name"],
      [!data.code, "f-code", "Add some JavaScript or CSS"],
      [!f("secConfirm").checked, "secConfirm", "Confirm that you trust this code"],
    ].filter(([empty]) => empty);
    if (missing.length) {
      missing.map(([, field, message]) => mark(field, message))[0].focus();
      return InjectorUI.toast(missing.length > 1 ? `${missing.length} things are missing` : missing[0][2], "error");
    }
    const problem = await InjectorSyntax.check(f("f-code").value);
    if (problem) {
      const anyway = await InjectorUI.ask({
        title: "This code has a mistake",
        text: `Line ${problem.line}: ${problem.message}. It will not work until that is fixed.`,
        yes: "Save anyway",
      });
      if (!anyway) return this.showLine(f("f-code"), problem.line);
    }
    data.code = InjectorPrompt.asScript(data.code);

    const { endpoints, ...script } = data;
    const origins = new Set();
    for (const line of endpoints.split("\n").map((l) => l.trim()).filter(Boolean)) {
      let url;
      try {
        url = new URL(line);
      } catch {}
      if (!url || !/^https?:$/.test(url.protocol) || url.origin !== line.replace(/\/$/, "")) {
        return fail("f-endpoints", `Use only the start of the address, like https://api.example.com. Check: ${line}`);
      }
      origins.add(url.origin);
    }
    if (InjectorNeeds.isolated(script)) script.executionContext = "isolated";
    if (origins.size && script.executionContext !== "isolated") {
      return fail("f-context", "Choose the isolated world to contact an API");
    }
    const uses = InjectorNeeds.of(script.code);
    const asks = Object.entries(InjectorNeeds.GRANTS)
      .filter(([name]) => uses.has(name) && !script.grants.includes(name))
      .map(([name, label]) => mark(`g-${name}`, `The code uses Injector.${name}. Tick “${label}” if you agree.`));
    if (uses.has("request") && !origins.size) {
      const field = mark("f-endpoints", "The code calls an API. Say which addresses it may contact.");
      const found = [...new Set([...script.code.matchAll(/https?:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*(?::\d+)?/gi)].map((m) => m[0].toLowerCase()))];
      // One button for each address, because a script can also hold ordinary links.
      const buttons = found.filter((origin) => !origin.endsWith("//www.w3.org")).map((origin) => {
        const add = document.createElement("button");
        add.type = "button";
        add.className = "btn small allow-btn";
        add.textContent = `Allow ${origin}`;
        add.addEventListener("click", () => {
          field.value = [field.value.trim(), origin].filter(Boolean).join("\n");
          const last = buttons.every((other) => other === add || !other.isConnected);
          add.remove();
          if (last) field.dispatchEvent(new Event("input"));
          field.focus();
        });
        return add;
      });
      field.nextElementSibling.append(...buttons);
      asks.push(field);
    }
    if (asks.length) {
      asks[0].focus();
      return InjectorUI.toast(asks.length > 1 ? "This script asks for permissions. Allow them if you agree." : "This script asks for a permission. Allow it if you agree.", "error");
    }
    const wanted = script.grants.includes("chrome") ? InjectorNeeds.permissionsFor(script.code, chrome.runtime.getManifest().optional_permissions) : [];
    if (wanted.length && !(await this.allow(wanted))) {
      return InjectorUI.toast(`Not saved. The code needs these Chrome permissions: ${wanted.join(", ")}.`, "error");
    }
    const button = box.querySelector(".save-btn");
    button.disabled = true;
    const res = await InjectorUI.send({
      action: "saveScript",
      scriptId: id || "",
      scriptData: { ...script, networkPermissions: [...origins] },
    });
    button.disabled = false;
    if (res.error) return InjectorUI.toast(`Could not save: ${res.error}`, "error");
    box.close();
    if (id && this.ask.fix === id) this.stopFix();
    this.goTo("scripts", false);
    if (script.executionContext === "isolated" && !this.userScripts) return InjectorUI.toast("Saved. It needs “Allow User Scripts”: turn it on in Settings.");
    if (InjectorNeeds.early(script) && !this.userScripts) return InjectorUI.toast("Saved. To work fully it needs “Allow User Scripts”: turn it on in Settings.");
    InjectorUI.toast(script.enabled ? "Saved. Reload the website to see it." : "Saved. It is off: switch it on, or press Run in the popup.");
  }

  /** Chrome asks the user, unless it was allowed before. */
  allow(permissions) {
    return chrome.permissions.request({ permissions }).catch(() => false);
  }

  /* ── TEMPLATES ── */
  drawTemplates() {
    const list = this.$("templatesGrid");
    // Made for the website you came from? Then it goes first.
    const fits = (tpl) => Boolean(this.site && tpl.site && InjectorMatch.matches(`https://${this.site}/`, tpl.site));
    const all = Object.entries(SCRIPT_TEMPLATES);
    [...all.filter(([, t]) => fits(t)), ...all.filter(([, t]) => !fits(t))].forEach(([key, tpl]) => {
      const li = document.createElement("li");
      li.className = "template";
      li.innerHTML = `<div class="template-pic">${InjectorUI.picture(key)}${fits(tpl) ? "<span>For this site</span>" : ""}</div><h2>${InjectorUI.esc(tpl.name)}</h2><p>${InjectorUI.esc(tpl.description)}</p>
        <div><button class="btn small use-tpl" type="button">Use template</button><button class="btn small quiet preview-tpl" type="button">View code</button></div>`;
      const use = () => this.openEditor({ template: tpl, values: { pattern: tpl.site ? tpl.site : this.site ? `*.${this.site}` : "" } });
      li.querySelector(".use-tpl").addEventListener("click", use);
      li.querySelector(".preview-tpl").addEventListener("click", () => this.viewCode(tpl.name, tpl.code, use));
      list.appendChild(li);
    });
  }

  /* ── ASK AI ── */
  setupAsk() {
    this.ask = { parts: [], page: null, url: "", title: "" };
    const draw = () => this.drawPrompt();
    ["wish", "askPattern"].forEach((id) => this.$(id).addEventListener("input", draw));
    this.$("fixStop").addEventListener("click", () => this.stopFix());
    this.$("askForm").addEventListener("submit", (e) => e.preventDefault());

    InjectorPrompt.IDEAS.forEach((idea) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = idea;
      b.addEventListener("click", () => {
        this.$("wish").value = idea;
        this.$("wish").focus();
        draw();
      });
      this.$("ideas").appendChild(b);
    });

    this.$("pickParts").addEventListener("click", () => this.pickParts());
    this.$("copyPrompt").addEventListener("click", async () => {
      if (!this.$("wish").value.trim() && !this.fixing()?.error) {
        this.$("wish").focus();
        return InjectorUI.toast("Say what you want first", "error");
      }
      await this.copy(this.promptText());
    });
    this.$("useAnswer").addEventListener("click", () => {
      const { code: answered, name } = InjectorPrompt.read(this.$("answer").value);
      const fix = this.fixing();
      const code = fix ? InjectorPrompt.showSecrets(answered, fix.kept) : answered;
      if (!code) {
        this.$("answer").focus();
        return InjectorUI.toast("Paste the AI’s answer first", "error");
      }
      if (fix) return this.openEditor({ id: this.ask.fix, code, fromAnswer: true });
      const wish = this.$("wish").value.trim();
      this.openEditor({
        values: {
          code,
          name: name || wish.slice(0, 60),
          description: wish,
          pattern: this.$("askPattern").value.trim(),
        },
        fromAnswer: true,
      });
    });
    draw();
  }

  /** Opened from the popup, so we know which tab the user means. */
  askAbout(params) {
    this.ask.page = Number(params.get("page")) || null;
    this.ask.url = params.get("url") || "";
    this.ask.title = params.get("title") || "";
    try {
      this.$("askPattern").value = `*.${new URL(this.ask.url).hostname.replace(/^www\./, "")}`;
    } catch {}
    this.drawPrompt();
    // Coming from the popup, the wish is the next thing to type.
    this.$("wish").focus();
  }

  /** From a row in the list: the page is not known, only the address pattern. */
  fixWithAI(id) {
    Object.assign(this.ask, { page: null, url: "", title: "", parts: [] });
    this.setAddress((params) => {
      ["page", "url", "title"].forEach((key) => params.delete(key));
      params.set("fix", id);
    });
    this.goTo("ask", false);
    this.startFix(id);
  }

  startFix(id) {
    const script = this.scripts[id];
    if (!script) return this.stopFix();
    this.ask.fix = id;
    this.$("askPattern").value = script.pattern || id;
    this.$("wish").value = this.$("answer").value = "";
    this.drawFix();
    this.$("wish").focus();
  }

  stopFix() {
    this.ask.fix = null;
    this.setAddress((params) => params.delete("fix"));
    this.$("wish").value = this.$("answer").value = "";
    this.drawFix();
    this.$("wish").focus();
  }

  drawFix() {
    const fix = this.fixing();
    this.$("fixing").hidden = !fix;
    this.$("ideas").hidden = Boolean(fix);
    this.$("fixName").textContent = fix ? `Fixing “${fix.name}”` : "";
    this.$("fixError").textContent = fix?.error || "";
    this.$("wishLabel").textContent = fix ? (fix.error ? "Anything else that goes wrong? (optional)" : "What goes wrong?") : "What should the website do?";
    this.$("wish").placeholder = fix ? "For example: the buttons do not appear" : "Type it here, in any language. For example: hide the recommended videos on the right";
    this.drawPrompt();
  }

  /** The script that is being repaired, ready for the prompt. */
  fixing() {
    const script = this.ask.fix && this.scripts[this.ask.fix];
    if (!script) return null;
    const run = this.lastRun[this.ask.fix];
    const { text, kept } = InjectorPrompt.hideSecrets(script.code);
    return { name: script.name, about: script.description || "", code: text, kept, error: run?.status === "error" ? run.error : "" };
  }

  promptText() {
    // Query strings can hold search words or tokens; the path is enough.
    return InjectorPrompt.build({
      wish: this.$("wish").value,
      pattern: this.$("askPattern").value.trim(),
      url: this.ask.url.split(/[?#]/)[0],
      title: this.ask.title,
      parts: this.ask.parts,
      fix: this.fixing(),
    });
  }

  drawPrompt() {
    const text = this.promptText();
    const wish = this.$("wish").value.trim();
    const box = this.$("promptText");
    box.textContent = text;
    if (wish) {
      const at = text.indexOf(wish);
      const mark = document.createElement("mark");
      mark.textContent = wish;
      box.replaceChildren(text.slice(0, at), mark, text.slice(at + wish.length));
    }
    this.$("promptSize").textContent = `${text.split(/\s+/).length} words`;
    const pattern = this.$("askPattern").value;
    this.$("askPatternHint").textContent = pattern ? InjectorMatch.describe(pattern) : "";
    const fix = this.fixing();
    const inside = [this.ask.parts.length && "text from the page", fix && "your script"].filter(Boolean).join(" and ");
    this.$("privacyNote").hidden = !inside;
    this.$("privacyNote").textContent = `This includes ${inside}. ${fix?.kept.length ? "Keys and passwords we recognised are left out. " : ""}Read it before you share it.`;
    this.$("pickHelp").hidden = this.ask.parts.length > 0;
    this.$("pickParts").querySelector("span").textContent = this.ask.parts.length ? "Point at more" : "Point at it on the page";

    const list = this.$("parts");
    list.replaceChildren(
      ...this.ask.parts.map((part, i) => {
        const li = document.createElement("li");
        li.innerHTML = `<div><strong>${InjectorUI.esc(part.label)}</strong><code>${InjectorUI.esc(part.selector)}</code></div>
          <button class="icon-btn" type="button" aria-label="Remove ${InjectorUI.esc(part.label)}">${InjectorUI.icon("close")}</button>`;
        li.querySelector("button").addEventListener("click", () => {
          this.ask.parts.splice(i, 1);
          this.drawPrompt();
        });
        return li;
      }),
    );
  }

  async pickParts() {
    const here = await chrome.tabs.getCurrent();
    const tab = this.ask.page && (await chrome.tabs.get(this.ask.page).catch(() => null));
    if (!tab) return InjectorUI.toast("Open the website, click the Injector icon and choose Ask AI", "error");
    try {
      const answer = chrome.tabs.sendMessage(tab.id, { action: "pickParts" });
      await chrome.tabs.update(tab.id, { active: true });
      const res = await answer;
      const known = new Set(this.ask.parts.map((p) => p.selector));
      this.ask.parts.push(...(res?.parts || []).filter((p) => !known.has(p.selector)));
      if (res?.url) Object.assign(this.ask, { url: res.url, title: res.title });
    } catch {
      InjectorUI.toast("Reload the website, then try again", "error");
    }
    await chrome.tabs.update(here.id, { active: true });
    this.drawPrompt();
  }

  /* ── SETTINGS ── */
  async setupSettings() {
    this.$("set-export").addEventListener("click", () => this.exportScripts());
    this.$("set-import").addEventListener("click", () => this.importScripts());
    const everything = { permissions: chrome.runtime.getManifest().optional_permissions };
    const drawAll = async () => {
      const has = await chrome.permissions.contains(everything);
      this.$("allBtn").disabled = has;
      this.$("allBtn").textContent = has ? "Allowed" : "Allow all";
    };
    this.$("allBtn").addEventListener("click", async () => {
      if (!(await this.allow(everything.permissions))) InjectorUI.toast("Chrome did not allow them", "error");
      drawAll();
    });
    drawAll();
    this.$("set-deleteAll").addEventListener("click", () => this.deleteAll());
    this.$("usBtn").addEventListener("click", () => this.enableUserScripts());
    // The switch lives on Chrome's page, so look again when the user returns.
    window.addEventListener("focus", () => this.checkUserScripts());

    const auto = this.$("set-autorun");
    const debug = this.$("set-debug");
    [auto, debug].forEach((el) =>
      el.addEventListener("change", async () => {
        const res = await InjectorUI.send({ action: "saveSettings", settings: { autoRun: auto.checked, debugMode: debug.checked } });
        InjectorUI.toast(res.error || "Saved", res.error ? "error" : "");
      }),
    );
    this.checkUserScripts();
    const { settings } = await InjectorUI.send({ action: "getSettings" });
    auto.checked = settings?.autoRun !== false;
    debug.checked = Boolean(settings?.debugMode);
  }

  async checkUserScripts() {
    const { userScripts } = await InjectorUI.send({ action: "getCapabilities" });
    this.userScripts = Boolean(userScripts);
    this.$("usBtn").hidden = this.userScripts;
    this.$("usText").textContent = this.userScripts
      ? "On. Scripts can use what you allow them, and they also run on sites that block added scripts."
      : "Needed for scripts that call an API, keep data, notify you or save files, and for sites that block added scripts.";
  }

  async enableUserScripts() {
    const go = await InjectorUI.ask({
      title: "Turn it on in Chrome",
      // Chrome shows the switch in its own language.
      text: `Only you can do this. On the next page, turn on “Allow User Scripts”${/^vi/i.test(chrome.i18n.getUILanguage()) ? " (“Cho phép tập lệnh của người dùng”)" : ""}, then come back here.`,
      yes: "Open that page",
    });
    if (go) chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
  }

  exportScripts(ids = Object.keys(this.scripts)) {
    if (!ids.length) return InjectorUI.toast("There are no scripts to export");
    const url = URL.createObjectURL(new Blob([JSON.stringify(Object.fromEntries(ids.map((id) => [id, this.scripts[id]])), null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `injector-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  importScripts() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", async () => {
      const file = input.files[0];
      if (!file) return;
      let entries = [];
      try {
        const data = JSON.parse(await file.text());
        entries = Object.entries(data).filter(([, s]) => s && typeof s.code === "string" && s.code.trim());
      } catch {
        return InjectorUI.toast("This file is not valid JSON", "error");
      }
      if (!entries.length) return InjectorUI.toast("No Injector scripts in this file", "error");

      const replaced = entries.filter(([id]) => this.scripts[id]).length;
      const count = `${entries.length} script${entries.length > 1 ? "s" : ""}`;
      const yes = await InjectorUI.ask({
        title: `Import ${count}?`,
        text: `${replaced ? `${replaced} of them will replace scripts you already have. ` : ""}Only import files you trust: scripts that were on will run on matching websites.`,
        yes: "Import",
      });
      if (!yes) return;
      let failed = 0;
      let untick = 0;
      for (const [id, data] of entries) {
        // Every Chrome API is too much to come along with a file. The user ticks it here.
        const all = Array.isArray(data.grants) ? data.grants : [];
        const grants = all.filter((name) => name !== "chrome");
        if (grants.length < all.length) untick++;
        const res = await InjectorUI.send({ action: "saveScript", scriptId: id, scriptData: { ...data, grants, pattern: data.pattern || id } });
        if (res.error) failed++;
      }
      this.goTo("scripts");
      const note = untick ? `. Edit ${untick === 1 ? "one of them" : `${untick} of them`} to allow every Chrome API again` : "";
      InjectorUI.toast((failed ? `${failed} could not be imported` : `Imported ${count}`) + note, failed ? "error" : "");
    });
    input.click();
  }

  async deleteAll() {
    const count = Object.keys(this.scripts).length;
    if (!count) return InjectorUI.toast("There are no scripts to delete");
    const yes = await InjectorUI.ask({
      title: `Delete all ${count} scripts?`,
      text: "This cannot be undone. Export them first if you might need them.",
      yes: "Delete all",
      danger: true,
    });
    if (!yes) return;
    const res = await InjectorUI.send({ action: "deleteAllScripts" });
    InjectorUI.toast(res.error || "All scripts deleted", res.error ? "error" : "");
  }
}

const manager = new OptionsManager();

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.userScripts || changes.lastRun)) manager.load();
});
