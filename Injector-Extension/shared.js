/**
 * URL matching used by the page script, the popup, the script manager and the
 * landing page, so all four always give the same answer.
 */
const InjectorMatch = (() => {
  const toRegex = (glob) =>
    new RegExp("^" + glob.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\\\*/g, ".*") + "$");

  /** "*.site.com" is a host with nothing after it: it means the whole site. */
  const hostOnly = (pattern) => /^\*\.[^/*:]+$/.test(pattern);

  function matches(url, pattern) {
    try {
      const p = String(pattern || "").trim();
      if (!p) return false;
      if (p === "*") return true;
      if (hostOnly(p)) {
        const domain = p.slice(2).toLowerCase();
        const host = new URL(url).hostname;
        return host === domain || host.endsWith("." + domain);
      }
      if (p.includes("*")) return toRegex(p).test(url);
      return url.includes(p);
    } catch {
      return false;
    }
  }

  /** One plain sentence about what a pattern covers. */
  function describe(pattern) {
    const p = String(pattern || "").trim();
    if (!p) return "Say which pages this should run on.";
    if (p === "*") return "Runs on every website you open.";
    if (hostOnly(p)) return `Runs on ${p.slice(2)} and all its subdomains.`;
    if (!p.includes("*")) return `Runs on any address that contains “${p}”.`;
    if (!p.endsWith("*")) return "Runs only when the address ends exactly like this. Add * at the end to cover more pages.";
    return "Runs on addresses with this shape. * stands for anything.";
  }

  /** Split "a, b:is(c, d)" on the outer commas only. */
  function splitSelectors(text) {
    const parts = [""];
    let depth = 0;
    for (const ch of String(text || "")) {
      if (ch === "(" || ch === "[") depth++;
      if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
      if (ch === "," && depth === 0) parts.push("");
      else parts[parts.length - 1] += ch;
    }
    return parts.map((part) => part.trim()).filter(Boolean);
  }

  function isSelector(text) {
    try {
      document.createDocumentFragment().querySelector(text);
      return true;
    } catch {
      return false;
    }
  }

  /** The same check as text, for code that has to decide on the page itself. */
  const source = `(() => { const toRegex = ${toRegex}; const hostOnly = ${hostOnly}; ${matches} return matches; })()`;

  return { matches, source, describe, splitSelectors, isSelector };
})();

/** What a script asks of Injector, read from its code. */
const InjectorNeeds = (() => {
  // These talk to the extension, so they only exist where the page cannot
  // pretend to be the script. That place needs "Allow User Scripts".
  const PRIVATE = ["request", "store", "notify", "download", "chrome"];
  // These reach outside the browser tab, so the user ticks them for each script.
  const GRANTS = {
    notify: "Show notifications",
    download: "Save files to your computer",
    chrome: "Use every Chrome API: cookies and logins of all websites, tabs, history and more",
  };

  function of(code) {
    const text = String(code || "").replace(/^\s*\/\/.*$/gm, "");
    return new Set([...text.matchAll(/\bInjector\s*\??\.\s*(ui|request|store|notify|download|chrome)\b/g)].map((m) => m[1]));
  }
  const isolated = (script) =>
    script?.executionContext === "isolated" || PRIVATE.some((name) => of(script?.code).has(name));

  /** Must Chrome start this one itself, before the page or inside its frames? */
  const early = (script) => script?.runAt === "start" || Boolean(script?.allFrames);

  /** The Chrome permission a call such as ["history", "search"] needs. */
  const permissionOf = (path, names) => {
    const call = path.join(".");
    if (call === "identity.getProfileUserInfo") return "identity.email";
    if (call === "downloads.setUiOptions") return "downloads.ui";
    const fits = names.filter((name) => call === name || call.startsWith(name + "."));
    return fits.sort((a, b) => b.length - a.length)[0];
  };
  /** The Chrome permissions a script names, out of the ones Injector may ask for. */
  const permissionsFor = (code, names) => {
    const calls = String(code || "").replace(/^\s*\/\/.*$/gm, "").matchAll(/\bInjector\s*\??\.\s*chrome((?:\s*\??\.\s*\w+)+)/g);
    const found = [...calls].map((m) => permissionOf(m[1].match(/\w+/g), names));
    return [...new Set(found.filter(Boolean))];
  };

  return { of, isolated, early, permissionOf, permissionsFor, GRANTS };
})();
