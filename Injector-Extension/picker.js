/**
 * Point at a part of the page. Used by Ask AI and by the landing page.
 * The page itself never sees the clicks made while picking.
 */
const InjectorPicker = (() => {
  let stopCurrent = null;

  const unique = (selector) => {
    try {
      return document.querySelectorAll(selector).length === 1;
    } catch {
      return false;
    }
  };
  // "css-1x2y3z", "sc-bdVaJa" or "id_48213" change between visits.
  const stable = (name) =>
    name.length < 40 && !/\d{3,}/.test(name) && !/^(css|sc|jsx|emotion)-/.test(name) && !/^[a-z]{0,3}[A-Z0-9][A-Za-z0-9_-]{4,}$/.test(name);

  function ownSelectors(el) {
    const tag = el.tagName.toLowerCase();
    const list = [];
    if (el.id && stable(el.id)) list.push(`#${CSS.escape(el.id)}`);
    for (const name of ["data-testid", "data-test", "data-id", "aria-label", "name", "role"]) {
      const value = el.getAttribute(name);
      if (value && value.length < 60 && !/["\\\n]/.test(value)) list.push(`${tag}[${name}="${value}"]`);
    }
    const classes = [...el.classList].filter(stable);
    classes.forEach((c) => list.push(`.${CSS.escape(c)}`));
    if (classes.length > 1) list.push(classes.map((c) => `.${CSS.escape(c)}`).join(""));
    if (tag.includes("-") || ["main", "aside", "nav", "header", "footer"].includes(tag)) list.push(tag);
    return list;
  }

  /** Shortest selector that matches only this element. */
  function selectorFor(el) {
    const own = ownSelectors(el);
    const direct = own.find(unique);
    if (direct) return direct;

    let path = "";
    for (let node = el; node && node !== document.documentElement; node = node.parentElement) {
      if (node !== el) {
        const anchor = ownSelectors(node).find(unique);
        if (anchor) {
          const short = own.map((s) => `${anchor} ${s}`).find(unique);
          return short || `${anchor} > ${path}`;
        }
      }
      const tag = node.tagName.toLowerCase();
      const twins = node.parentElement ? [...node.parentElement.children].filter((c) => c.tagName === node.tagName) : [];
      const step = twins.length > 1 ? `${tag}:nth-of-type(${twins.indexOf(node) + 1})` : tag;
      path = path ? `${step} > ${path}` : step;
    }
    return path;
  }

  /**
   * Shortened HTML for a prompt. Drops what was typed into fields, styles,
   * scripts and tracking noise, and masks e-mail addresses and long numbers.
   */
  function htmlFor(el, limit = 2400) {
    const mask = (text) =>
      text.replace(/[^\s@"'<>]+@[^\s@"'<>]+\.[a-z]{2,}/gi, "[email]").replace(/\d[\d\s().-]{7,}\d/g, "[number]");
    const cut = (text, n) => (text.length > n ? `${text.slice(0, n)}…` : text);
    const keep = /^(id|class|name|type|role|href|src|alt|title|for|placeholder|target|aria-.+|data-.+)$/;
    let left = limit;

    const write = (node, depth) => {
      if (left <= 0) return "";
      const pad = "  ".repeat(depth);
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent.replace(/\s+/g, " ").trim();
        if (!text) return "";
        const line = `${pad}${mask(cut(text, 80))}\n`;
        left -= line.length;
        return line;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return "";
      const tag = node.tagName.toLowerCase();
      if (["script", "style", "noscript", "template"].includes(tag)) return "";
      const attrs = [...node.attributes]
        .filter((a) => keep.test(a.name))
        .map((a) => ` ${a.name}="${mask(cut(/^(href|src)$/.test(a.name) ? a.value.split(/[?#]/)[0] : a.value, 90)).replace(/"/g, "'")}"`)
        .join("");
      const open = `${pad}<${tag}${attrs}>`;
      left -= open.length + tag.length + 4;
      if (["svg", "textarea", "select", "iframe", "canvas", "video", "img", "input", "br", "hr"].includes(tag)) return `${open}\n`;

      const children = [...node.childNodes];
      let inner = "";
      // Three siblings are enough to show a pattern in a long list.
      let run = 0;
      let previous = "";
      let skipped = 0;
      for (const child of children) {
        const kind = child.nodeType === Node.ELEMENT_NODE ? child.tagName + child.className : "";
        run = kind && kind === previous ? run + 1 : 1;
        previous = kind || previous;
        if (kind && run > 3) skipped++;
        else inner += write(child, depth + 1);
      }
      if (skipped) inner += `${pad}  <!-- ${skipped} more like these -->\n`;
      return inner ? `${open}\n${inner}${pad}</${tag}>\n` : `${open}</${tag}>\n`;
    };
    const html = write(el, 0).trimEnd();
    return left <= 0 ? `${html}\n<!-- shortened -->` : html;
  }

  function insideOf(el) {
    const names = [];
    for (let n = el.parentElement; n && n !== document.body && names.length < 4; n = n.parentElement) {
      names.unshift(n.tagName.toLowerCase() + (n.id && stable(n.id) ? `#${n.id}` : ""));
    }
    return ["body", ...names].join(" > ");
  }

  /** Something a person would recognise in a list. */
  function labelFor(el) {
    const text = (el.getAttribute("aria-label") || el.getAttribute("alt") || el.innerText || "").replace(/\s+/g, " ").trim();
    return text ? (text.length > 44 ? `${text.slice(0, 44)}…` : text) : `<${el.tagName.toLowerCase()}>`;
  }

  /**
   * @param {{hint: string, many?: boolean, done?: string, onPick?: (part, el) => void}} options
   * @returns {Promise<object[]>} the parts picked, empty when cancelled
   */
  function start({ hint, many = false, done = "Done", onPick }) {
    stopCurrent?.();
    return new Promise((resolve) => {
      const parts = [];
      const host = document.createElement("div");
      host.id = "injector-picker";
      host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none";
      const root = host.attachShadow({ mode: "open" });
      const sheet = document.createElement("style");
      sheet.textContent = `
        * { box-sizing: border-box; }
        .box { position: fixed; border-radius: 0; background: rgba(255, 107, 26, .28); box-shadow: 0 0 0 3px #ff6b1a; transition: all .09s ease-out; }
        .box[hidden] { display: none; }
        .kept { position: fixed; border-radius: 0; box-shadow: 0 0 0 3px #0d0d0d; }
        .tip { position: fixed; max-width: min(420px, 90vw); padding: 5px 9px; border-radius: 0; background: #ff6b1a; color: #0d0d0d; font: 600 12px/1.3 ui-monospace, Consolas, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .help { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); display: flex; align-items: center; gap: 14px; width: max-content; max-width: calc(100vw - 24px); padding: 10px 10px 10px 18px; border-radius: 0; background: #0d0d0d; color: #fff; font: 500 15px/1.35 system-ui, sans-serif; pointer-events: auto; }
        button { font: 600 14px system-ui, sans-serif; min-height: 38px; padding: 0 14px; border: 0; border-radius: 0; background: #3a3a38; color: #fff; cursor: pointer; white-space: nowrap; }
        button.main { background: #ff6b1a; color: #0d0d0d; }
        button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }`;
      const make = (tag, name) => Object.assign(document.createElement(tag), { className: name });
      const box = make("div", "box");
      const tip = make("div", "tip");
      const help = make("div", "help");
      const text = make("span", "");
      const finish = make("button", "main");
      const cancel = make("button", "");
      box.hidden = tip.hidden = finish.hidden = true;
      finish.textContent = done;
      cancel.textContent = "Cancel";
      text.textContent = hint;
      help.setAttribute("role", "status");
      help.append(text, finish, cancel);
      root.append(sheet, box, tip, help);
      document.documentElement.appendChild(host);

      // An embedded frame keeps the mouse to itself. While picking, frames let it
      // through, except for the moment we ask what is under it.
      const through = new CSSStyleSheet();
      through.replaceSync("iframe, object, embed { pointer-events: none !important; }");
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, through];

      let current = null;
      let tap = null;
      const mine = (event) => event.composedPath().includes(host);
      const target = (x, y) => {
        through.disabled = true;
        const el = document.elementFromPoint(x, y);
        through.disabled = false;
        return !el || el === host || el === document.documentElement || el === document.body ? null : el;
      };
      const show = (el) => {
        current = el;
        box.hidden = tip.hidden = !el;
        if (!el) return;
        const r = el.getBoundingClientRect();
        Object.assign(box.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
        tip.textContent = `${selectorFor(el)}   ${Math.round(r.width)} × ${Math.round(r.height)}`;
        Object.assign(tip.style, { left: `${Math.max(6, Math.min(r.left, innerWidth - tip.offsetWidth - 6))}px`, top: `${r.top > 36 ? r.top - 32 : Math.min(r.bottom + 8, innerHeight - 32)}px` });
      };
      const pick = (el) => {
        const part = { selector: selectorFor(el), inside: insideOf(el), html: htmlFor(el), label: labelFor(el) };
        parts.push(part);
        onPick?.(part, el);
        if (!many) return stop(parts);
        const r = el.getBoundingClientRect();
        const kept = make("div", "kept");
        Object.assign(kept.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
        root.append(kept);
        finish.hidden = false;
        text.textContent = `${parts.length} picked. Point at more, or finish.`;
      };

      const on = {
        // A finger has no hover: it is scrolling, or about to tap.
        pointermove: (e) => show(mine(e) || e.pointerType === "touch" ? null : target(e.clientX, e.clientY)),
        click: (e) => {
          if (mine(e)) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          const el = target(e.clientX, e.clientY);
          if (el) pick(el);
        },
        // Safari sends no click for a tap on plain text, so taps are read here.
        touchstart: (e) => {
          if (mine(e)) return;
          const [t] = e.touches;
          tap = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
          e.stopImmediatePropagation();
        },
        touchend: (e) => {
          if (mine(e)) return;
          e.stopImmediatePropagation();
          const [t] = e.changedTouches;
          const still = tap && Math.hypot(t.clientX - tap.x, t.clientY - tap.y) < 10;
          tap = null;
          // A touch that stopped a moving page cannot be cancelled, and is no tap.
          if (!still || !e.cancelable) return;
          e.preventDefault();
          const el = target(t.clientX, t.clientY);
          if (el) pick(el);
        },
        keydown: (e) => {
          const move = { ArrowUp: current?.parentElement, ArrowDown: current?.firstElementChild }[e.key];
          if (e.key === "Escape") stop([]);
          else if (e.key === "Enter" && current && !mine(e)) pick(current);
          else if (move && move !== document.body) show(move);
          else return;
          e.preventDefault();
          e.stopImmediatePropagation();
        },
        scroll: () => {
          tap = null;
          show(null);
          root.querySelectorAll(".kept").forEach((k) => k.remove());
        },
      };
      const swallow = (e) => {
        if (mine(e)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      const quiet = ["pointerdown", "mousedown", "pointerup", "mouseup"];
      const wide = { capture: true, passive: false };
      Object.entries(on).forEach(([name, fn]) => window.addEventListener(name, fn, wide));
      quiet.forEach((name) => window.addEventListener(name, swallow, wide));

      function stop(result) {
        Object.entries(on).forEach(([name, fn]) => window.removeEventListener(name, fn, wide));
        quiet.forEach((name) => window.removeEventListener(name, swallow, wide));
        document.adoptedStyleSheets = [...document.adoptedStyleSheets].filter((s) => s !== through);
        host.remove();
        stopCurrent = null;
        resolve(result);
      }
      stopCurrent = () => stop([]);
      finish.addEventListener("click", () => stop(parts));
      cancel.addEventListener("click", () => stop([]));
    });
  }

  return { start, selectorFor, htmlFor };
})();
