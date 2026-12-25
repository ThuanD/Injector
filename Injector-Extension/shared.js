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

  return { matches, describe, splitSelectors, isSelector };
})();
