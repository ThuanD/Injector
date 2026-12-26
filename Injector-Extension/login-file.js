/**
 * The file a login travels in. With a password it is encrypted by the browser:
 * AES-GCM, with a key made from the password (PBKDF2, SHA-256, 600,000 rounds).
 * The site and the time limit stay readable, but cannot be changed unnoticed.
 */
const InjectorLogin = (() => {
  const SCHEMA = "injector-login";
  const ROUNDS = 600000;
  const bytes = (text) => new TextEncoder().encode(text);
  const toText = (data) => {
    let out = "";
    for (const b of new Uint8Array(data)) out += String.fromCharCode(b);
    return btoa(out);
  };
  const fromText = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  const label = (f) => bytes(JSON.stringify([f.schema, f.version, f.site, f.made, f.until]));

  async function keyFor(password, salt, use) {
    const raw = await crypto.subtle.importKey("raw", bytes(password), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ROUNDS }, raw, { name: "AES-GCM", length: 256 }, false, [use]);
  }

  /** @param login {{cookies: object[], local: object, session: object, path: string}} */
  async function pack(site, login, { password = "", hours = 24 } = {}) {
    const made = Date.now();
    const file = { schema: SCHEMA, version: 1, site, made, until: made + hours * 3600000, locked: Boolean(password) };
    if (!password) return JSON.stringify({ ...file, login }, null, 1);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: label(file) }, await keyFor(password, salt, "encrypt"), bytes(JSON.stringify(login)));
    return JSON.stringify({ ...file, salt: toText(salt), iv: toText(iv), data: toText(data) }, null, 1);
  }

  /** What can be known without the password. Throws a sentence for people. */
  function read(text) {
    let file = null;
    try {
      file = JSON.parse(text);
    } catch {}
    if (file?.schema !== SCHEMA) throw new Error("This is not a login file from Injector.");
    if (file.version !== 1) throw new Error("This file is from a newer Injector. Update Injector first.");
    let url = null;
    try {
      url = new URL(file.site);
    } catch {}
    if (!url || !/^https?:$/.test(url.protocol) || url.origin !== file.site) throw new Error("This file does not say which website it is for.");
    if (!(file.until > Date.now())) throw new Error("This file has expired. Ask for a new one.");
    return file;
  }

  async function open(file, password) {
    let login = file.login;
    if (file.locked) {
      try {
        const key = await keyFor(password, fromText(file.salt), "decrypt");
        const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromText(file.iv), additionalData: label(file) }, key, fromText(file.data));
        login = JSON.parse(new TextDecoder().decode(data));
      } catch {
        throw new Error("That password does not open this file.");
      }
    }
    const isMap = (o) => o && typeof o === "object" && !Array.isArray(o) && Object.values(o).every((v) => typeof v === "string");
    if (!login || !Array.isArray(login.cookies) || !isMap(login.local) || !isMap(login.session)) throw new Error("This file is damaged.");
    return login;
  }

  const bare = (host) => host.replace(/^www\./, "");
  const under = (host, domain) => host === domain || host.endsWith("." + domain);
  /** A cookie of this website, of a part of it, or of the address it is part of. */
  function belongs(cookie, host) {
    const domain = String(cookie?.domain || "").replace(/^\./, "").toLowerCase();
    if (!domain || !(under(domain, bare(host)) || under(host, domain))) return false;
    const top = cookie.partitionKey?.topLevelSite;
    if (!top) return true;
    try {
      return under(host, new URL(top).hostname);
    } catch {
      return false;
    }
  }

  /** The answer of chrome.cookies.getAll, turned into what .set wants. */
  function forSet(cookie, protocol) {
    const domain = cookie.domain.replace(/^\./, "");
    const out = {
      url: `${cookie.secure ? "https:" : protocol}//${domain}${cookie.path || "/"}`,
      name: cookie.name, value: cookie.value, path: cookie.path || "/",
      secure: Boolean(cookie.secure), httpOnly: Boolean(cookie.httpOnly), sameSite: cookie.sameSite || "unspecified",
    };
    // A cookie for one host only must not name a domain; "__Host-" ones are refused if it does.
    if (!cookie.hostOnly) out.domain = cookie.domain;
    if (!cookie.session && cookie.expirationDate) out.expirationDate = cookie.expirationDate;
    if (cookie.partitionKey) out.partitionKey = cookie.partitionKey;
    return out;
  }

  /** Easy to read out loud: no 0/o, 1/l/i. About 59 bits. */
  function newPassword() {
    const letters = "abcdefghjkmnpqrstuvwxyz23456789";
    const pick = [];
    while (pick.length < 12) {
      const [n] = crypto.getRandomValues(new Uint8Array(1));
      if (n < 248) pick.push(letters[n % 31]);
    }
    return pick.join("").replace(/(.{4})(?=.)/g, "$1-");
  }

  return { pack, read, open, belongs, bare, forSet, newPassword };
})();
