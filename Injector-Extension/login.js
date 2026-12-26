/** Move a login: save the session of a website to a file, or load one. */
(() => {
  const $ = (id) => document.getElementById(id);
  const L = InjectorLogin;
  const query = new URLSearchParams(location.search);
  const tabId = Number(query.get("tab")) || 0;
  InjectorUI.paintIcons();

  const result = (id, text, bad = false) => {
    $(id).hidden = !text;
    $(id).textContent = text;
    $(id).classList.toggle("bad", bad);
  };
  const site = (el, before, host, after = "") => el.replaceChildren(before, Object.assign(document.createElement("b"), { textContent: host }), after);

  // Injector holds the cookie permission only while it is saving or loading.
  const withCookies = async (work) => {
    if (!(await chrome.permissions.request({ permissions: ["cookies"] }))) throw new Error("Injector needs Chrome’s cookie permission for this. Nothing was changed.");
    try {
      return await work();
    } finally {
      await chrome.permissions.remove({ permissions: ["cookies"] }).catch(() => {});
    }
  };
  const cookiesOf = async (url, storeId) => {
    const { hostname } = new URL(url);
    const more = { partitionKey: {}, ...(storeId && { storeId }) };
    const found = await Promise.all([chrome.cookies.getAll({ url, ...more }), chrome.cookies.getAll({ domain: L.bare(hostname), ...more })]);
    const one = new Map(found.flat().map((c) => [JSON.stringify([c.name, c.domain, c.path, c.partitionKey]), c]));
    return [...one.values()].filter((c) => L.belongs(c, hostname));
  };

  /* ── SAVE ── */
  let page = null;
  let hours = 24;
  const noPage = (text) => {
    $("saveBody").hidden = true;
    $("saveSite").textContent = text;
  };
  const drawLock = () => {
    $("passRow").hidden = !$("lock").checked;
    $("openNote").hidden = $("lock").checked;
  };

  async function setupSave() {
    $("pass").value = L.newPassword();
    drawLock();
    const tab = tabId && (await chrome.tabs.get(tabId).catch(() => null));
    if (!tab || !/^https?:/.test(tab.url || "")) return noPage("Open the website you are signed in to, click the Injector icon there and choose “Move this login to another browser”.");
    page = new URL(tab.url);
    site($("saveSite"), "The login in your tab with ", page.host);
  }

  // Runs in the page.
  const readPage = async () => {
    const all = (store) => Object.fromEntries(Object.keys(store).filter((k) => !/^_*injector/i.test(k)).map((k) => [k, store.getItem(k)]));
    let bases = [];
    try {
      bases = (await indexedDB.databases()).map((b) => b.name);
    } catch {}
    // A plain file of this website. Opening it does not start the app, which
    // would send a visitor without a login elsewhere.
    const links = [...document.querySelectorAll('link[rel="manifest"], link[rel="stylesheet"], script[src], link[rel~="icon"]')].map((el) => el.href || el.src);
    const own = [...new Set(links)].filter((url) => url.startsWith(location.origin + "/")).slice(0, 6);
    const plain = await Promise.all(own.map(async (url) => {
      try {
        const answer = await fetch(url, { method: "HEAD", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(3000) });
        const type = answer.headers.get("content-type") || "";
        return answer.ok && !answer.headers.get("content-disposition") && /^(text\/(css|javascript|plain)|application\/(json|javascript|manifest\+json)|image\/(png|jpeg|gif|webp|x-icon|vnd\.microsoft\.icon))\b/.test(type);
      } catch {
        return false;
      }
    }));
    const found = own.find((url, i) => plain[i]);
    return { origin: location.origin, plain: found ? new URL(found).pathname : "/robots.txt", local: all(localStorage), session: all(sessionStorage), firebase: bases.includes("firebaseLocalStorageDb") };
  };

  $("lock").addEventListener("change", drawLock);
  $("copyPass").addEventListener("click", async () => {
    const done = await navigator.clipboard.writeText($("pass").value).then(() => true, () => false);
    InjectorUI.toast(done ? "Password copied" : "Could not copy", done ? "" : "error");
  });
  $("life").addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (!button) return;
    hours = Number(button.dataset.hours);
    $("life").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
  });

  $("save").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!page) return;
    const password = $("lock").checked ? $("pass").value.trim() : "";
    if ($("lock").checked && password.length < 8) return result("saveResult", "Use a password of at least 8 characters.", true);
    $("saveBtn").disabled = true;
    result("saveResult", "");
    try {
      const text = await withCookies(async () => {
        const stores = await chrome.cookies.getAllCookieStores();
        const storeId = stores.find((s) => s.tabIds.includes(tabId))?.id;
        const [{ result: kept }] = await chrome.scripting.executeScript({ target: { tabId }, func: readPage });
        if (kept.origin !== page.origin) throw new Error(`That tab is now on another website. Go back to ${page.host} and try again.`);
        const cookies = await cookiesOf(page.href, storeId);
        if (!cookies.length && !Object.keys(kept.local).length && !Object.keys(kept.session).length)
          throw new Error(kept.firebase ? "This website keeps its login in a place Injector cannot copy." : "This website keeps nothing here. Are you signed in?");
        const login = { path: page.pathname, plain: kept.plain, cookies, local: kept.local, session: kept.session };
        return { file: await L.pack(page.origin, login, { password, hours }), firebase: kept.firebase };
      });
      const url = URL.createObjectURL(new Blob([text.file], { type: "application/json" }));
      Object.assign(document.createElement("a"), { href: url, download: `injector-login-${page.hostname}.json` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      result("saveResult", "Saved. " + (password ? "Send the password another way than the file, for example by phone." : "Delete the file when it has been used.") +
        (text.firebase ? "\n\nThis website may keep its login in a place Injector cannot copy. Try the file before you count on it." : ""));
    } catch (error) {
      result("saveResult", error.message, true);
    }
    $("saveBtn").disabled = false;
  });

  /* ── LOAD ── */
  let file = null;
  const note = (text, bad = false) => {
    $("loadNote").hidden = !text;
    $("loadNote").textContent = text;
    $("loadNote").classList.toggle("bad", bad);
  };
  const ready = () => ($("loadBtn").disabled = !file || (file.locked && !$("unlock").value));

  $("unlock").addEventListener("input", ready);
  $("file").addEventListener("change", async () => {
    const [chosen] = $("file").files;
    if (!chosen) return;
    file = null;
    note("");
    result("loadResult", "");
    $("unlock").value = "";
    $("fileName").textContent = chosen.name;
    try {
      file = L.read(await chosen.text());
      const until = new Date(file.until).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
      site($("loadSite"), "A login for ", new URL(file.site).host, `. Works until ${until}.`);
      note("You will be signed in as the person who made this file. It replaces your own login on that website.");
      $("loadBtn").textContent = `Sign in to ${new URL(file.site).host}`;
    } catch (error) {
      $("loadSite").textContent = "Choose a file saved with Injector.";
      $("loadBtn").textContent = "Sign in";
      note(error.message, true);
    }
    $("unlockRow").hidden = !file?.locked;
    ready();
    if (file?.locked) $("unlock").focus();
  });

  // Runs in the page.
  const writePage = (origin, local, session) => {
    if (location.origin !== origin) return { origin: location.origin };
    let missed = 0;
    for (const [store, items] of [[localStorage, local], [sessionStorage, session]])
      for (const [key, value] of Object.entries(items)) {
        try {
          store.setItem(key, value);
        } catch {
          missed++;
        }
      }
    return { origin, missed };
  };
  // A new tab needs a moment before it takes a script.
  const putInTab = async (id, origin, login) => {
    for (let i = 0; i < 40; i++) {
      try {
        const tab = await chrome.tabs.get(id);
        if (/^https?:/.test(tab.url || "")) {
          const [{ result: done }] = await chrome.scripting.executeScript({ target: { tabId: id }, injectImmediately: true, func: writePage, args: [origin, login.local, login.session] });
          if (done) return done;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error("The website did not open. Check the connection and try again.");
  };

  $("load").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!file) return;
    $("loadBtn").disabled = true;
    result("loadResult", "");
    const { site: origin } = file;
    const { protocol, hostname, host } = new URL(origin);
    let started = false;
    try {
      const skipped = await withCookies(async () => {
        const login = await L.open(file, $("unlock").value.trim());
        L.read(JSON.stringify(file)); // it may have expired while this page was open
        const now = Date.now() / 1000;
        const cookies = login.cookies.filter((c) => L.belongs(c, hostname) && (c.session || !(c.expirationDate < now)));
        started = true;
        // Two logins mixed together often work as neither.
        const old = await cookiesOf(origin + "/");
        await Promise.all(old.map((c) => {
          const { url } = L.forSet(c, protocol);
          return chrome.cookies.remove({ url, name: c.name, ...(c.partitionKey && { partitionKey: c.partitionKey }) }).catch(() => {});
        }));
        const names = [];
        for (const c of cookies) if (!(await chrome.cookies.set(L.forSet(c, protocol)).catch(() => null))) names.push(c.name);

        // Paths come from the file, so they must stay on its website.
        const inside = (path, other) => (/^\/(?![\/\\])/.test(path || "") ? path : other);
        if (Object.keys(login.local).length + Object.keys(login.session).length) {
          const tab = await chrome.tabs.create({ url: origin + inside(login.plain, "/robots.txt"), active: false });
          const done = await putInTab(tab.id, origin, login);
          if (done.origin !== origin) throw new Error(`${host} sent the new tab to ${done.origin}, so the login could not be put in place.`);
          if (done.missed) names.push(`${done.missed} stored items`);
          await chrome.tabs.update(tab.id, { url: origin + inside(login.path, "/"), active: true });
        } else await chrome.tabs.create({ url: origin + inside(login.path, "/") });
        return names;
      });
      result("loadResult", `Done. ${host} is open in a new tab.` + (skipped.length ? `\n\nThe browser refused ${skipped.length === 1 ? "one part" : skipped.length + " parts"}: ${skipped.slice(0, 6).join(", ")}. If you are not signed in, ask for a new file.` : ""));
    } catch (error) {
      result("loadResult", error.message + (started ? " Your own login on that website may be gone; sign in again if you need it." : ""), true);
    }
    ready();
  });

  setupSave();
})();
