/**
 * Injector.ui: ready-made parts for scripts, such as a window with a form, a
 * button or a message. A script that uses them stays short, and they look the
 * same everywhere.
 *
 * The background turns this function into text and puts it in front of a script
 * that mentions Injector.ui. So it must not use anything from outside itself.
 * Everything lives in shadow roots with constructed style sheets, because many
 * sites forbid style elements and innerHTML.
 *
 * @param {string} key unique to the script, so two scripts never share parts
 */
function InjectorPageUI(key) {
  const HOST = `injector-ui-${key}`;
  const TIP = `data-${HOST}-tip`;
  const CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"];
  const TYPES = ["text", "number", "password", "email", "url", "date", "time", "color", "range", "checkbox", "select", "textarea"];
  const CSS = `
    :host { --accent: #ff6b1a; --on-accent: #0d0d0d; }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    .corner { position: fixed; display: flex; gap: 10px; max-height: calc(100vh - 32px); pointer-events: none; }
    .corner > * { pointer-events: auto; }
    .top-left { top: 16px; left: 16px; flex-direction: column; align-items: flex-start; }
    .top-right { top: 16px; right: 16px; flex-direction: column; align-items: flex-end; }
    .bottom-left { bottom: 16px; left: 16px; flex-direction: column-reverse; align-items: flex-start; }
    .bottom-right { bottom: 16px; right: 16px; flex-direction: column-reverse; align-items: flex-end; }
    .panel, .toast, .tip, dialog, button { color: #0d0d0d; color-scheme: light; font: 14px/1.45 system-ui, sans-serif; text-align: start; }
    .panel { width: min(340px, calc(100vw - 32px)); min-height: 0; overflow-y: auto; padding: 18px; background: #e4e4e1; border: 1.5px solid #0d0d0d; }
    .head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    h2 { margin: 0; font-size: 17px; line-height: 1.3; overflow-wrap: anywhere; }
    p { margin: 6px 0 0; color: #4a4a47; overflow-wrap: anywhere; white-space: pre-line; }
    .slot { margin-top: 12px; }
    .field { display: block; margin-top: 14px; }
    .field > span { display: block; margin-bottom: 5px; font-weight: 600; }
    .field small { display: block; margin-top: 4px; color: #4a4a47; font-size: 13px; }
    input, select, textarea { display: block; width: 100%; height: 38px; margin: 0; padding: 0 9px; border: 1px solid #8a8a85; border-radius: 0; background: #f1f1ee; color: #0d0d0d; font: inherit; }
    textarea { height: auto; min-height: 76px; padding: 8px 9px; resize: vertical; }
    input[type="range"] { padding: 0; border: 0; background: none; accent-color: #0d0d0d; }
    input[type="color"] { padding: 3px; }
    .tick { display: flex; align-items: center; gap: 9px; cursor: pointer; }
    .tick > span { margin: 0; }
    .tick input { flex: none; width: 18px; height: 18px; accent-color: #0d0d0d; }
    button { min-height: 38px; padding: 6px 14px; border: 0; border-radius: 0; background: #d4d4cf; font-weight: 600; cursor: pointer; }
    button:hover { background: #c5c5c0; }
    button:disabled { opacity: .55; cursor: progress; }
    .main, .main:hover { background: var(--accent); color: var(--on-accent); }
    .small { min-height: 26px; padding: 2px 9px; font-size: 13px; }
    .danger, .danger:hover { background: #0d0d0d; color: #fff; }
    .x { min-height: 30px; padding: 0 8px; background: none; font-size: 20px; line-height: 1; }
    .buttons { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
    .note { font-weight: 600; color: #0d0d0d; }
    .note.bad { color: #a3190f; }
    .toast { display: flex; align-items: center; gap: 14px; max-width: min(420px, calc(100vw - 32px)); padding: 10px 16px; background: #0d0d0d; color: #fff; overflow-wrap: anywhere; }
    .toast button { flex: none; min-height: 32px; margin-inline-end: -6px; background: #3a3a38; color: #fff; }
    .tip { position: fixed; width: max-content; max-width: min(280px, calc(100vw - 16px)); padding: 7px 10px; background: #0d0d0d; color: #fff; pointer-events: none; overflow-wrap: anywhere; white-space: pre-line; }
    dialog { width: min(420px, calc(100vw - 32px)); max-height: calc(100vh - 32px); margin: auto; padding: 24px; border: 1.5px solid #0d0d0d; border-radius: 0; background: #e4e4e1; pointer-events: auto; }
    dialog::backdrop { background: rgba(13, 13, 13, .55); }
    dialog h2 { font-size: 21px; }
    :focus-visible { outline: 2px solid #0d0d0d; outline-offset: 2px; }
    .toast :focus-visible { outline-color: #fff; }
  `;

  const make = (tag, props = {}, ...children) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children.filter((child) => child !== null && child !== undefined));
    return el;
  };
  let sheet;
  const shadow = (host) => {
    const root = host.attachShadow({ mode: "open" });
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
    }
    root.adoptedStyleSheets = [sheet];
    // Sites have keyboard shortcuts of their own; typing here is not for them.
    ["keydown", "keyup", "keypress"].forEach((name) => host.addEventListener(name, (event) => event.stopPropagation()));
    return root;
  };

  /** One host for each script. A second run finds the one of the first. */
  const layer = () => {
    let host = document.getElementById(HOST);
    if (!host) {
      host = make("div", { id: HOST });
      host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483646;pointer-events:none";
      shadow(host).append(...CORNERS.map((name) => make("div", { className: `corner ${name}` })));
      watchTips(host.shadowRoot);
      document.documentElement.append(host);
    }
    return host.shadowRoot;
  };
  const corner = (at, fallback) => {
    if (at !== undefined && !CORNERS.includes(at)) throw new Error(`Injector.ui: "at" must be one of ${CORNERS.join(", ")}`);
    return layer().querySelector(`.${at || fallback}`);
  };
  /** The same part again takes the place of the old one. */
  const place = (el, name, box) => {
    el.dataset.part = name;
    const old = [...layer().querySelectorAll("[data-part]")].find((other) => other.dataset.part === name);
    if (old && old.parentNode === box) old.replaceWith(el);
    else {
      old?.remove();
      box.append(el);
    }
  };

  /** Runs what a script gave us. One click at a time, and errors are shown. */
  const press = async (button, run, failed) => {
    if (button.disabled) return;
    button.disabled = true;
    try {
      await run();
    } catch (error) {
      console.error("[Injector]", error);
      failed(String(error?.message || error));
    } finally {
      button.disabled = false;
    }
  };

  // ── Window with an optional form ──
  const fieldOf = (name, given) => {
    const spec = typeof given === "string" ? { label: given } : { ...given };
    const type = spec.type || (spec.options ? "select" : typeof spec.value === "boolean" ? "checkbox" : typeof spec.value === "number" ? "number" : "text");
    if (!TYPES.includes(type)) throw new Error(`Injector.ui: field "${name}" has an unknown type "${type}". Use ${TYPES.join(", ")}`);
    const input = make(type === "select" || type === "textarea" ? type : "input", { name });
    if (input.localName === "input") input.type = type;
    if (type === "number") input.step = "any";
    if (type === "select") {
      const options = Array.isArray(spec.options) ? spec.options.map((o) => (Array.isArray(o) ? o : [o, o])) : Object.entries(spec.options || {});
      input.append(...options.map(([value, label]) => make("option", { value: String(value) }, String(label))));
    }
    ["placeholder", "min", "max", "step", "required"].forEach((prop) => {
      if (spec[prop] !== undefined) input[prop] = prop === "required" ? Boolean(spec[prop]) : String(spec[prop]);
    });
    const label = make("span", {}, String(spec.label || name));
    const hint = spec.hint ? make("small", {}, String(spec.hint)) : null;
    const el =
      type === "checkbox"
        ? make("div", { className: "field" }, make("label", { className: "tick" }, input, label), hint)
        : make("label", { className: "field" }, label, input, hint);
    const field = {
      el,
      get: () => {
        if (type === "checkbox") return input.checked;
        if (type === "number" || type === "range") return input.value === "" ? null : Number(input.value);
        return input.value;
      },
      set: (value) => {
        if (type === "checkbox") input.checked = Boolean(value);
        else input.value = value === null || value === undefined ? "" : String(value);
      },
    };
    if (spec.value !== undefined) field.set(spec.value);
    return field;
  };

  function panel({ title = "", text = "", fields = {}, buttons = {}, content = null, at, onClose } = {}) {
    if (!title) throw new Error("Injector.ui.panel needs a title");
    const parts = Object.entries(fields).map(([name, given]) => [name, fieldOf(name, given)]);
    const note = make("p", { className: "note", hidden: true });
    note.setAttribute("role", "status");
    const say = (message, bad = false) => {
      note.textContent = message || "";
      note.hidden = !message;
      note.classList.toggle("bad", bad);
    };
    const handle = {
      values: () => Object.fromEntries(parts.map(([name, field]) => [name, field.get()])),
      set: (values) => parts.forEach(([name, field]) => name in values && field.set(values[name])),
      say,
      close: () => {
        if (!form.isConnected) return;
        form.remove();
        onClose?.();
      },
    };
    const actions = Object.entries(buttons).map(([label, given], index) => {
      const { run, kind } = typeof given === "function" ? { run: given } : given;
      if (typeof run !== "function") throw new Error(`Injector.ui: button "${label}" needs a function`);
      const button = make("button", { type: index ? "button" : "submit", className: kind || (index ? "" : "main") }, label);
      const go = () => {
        say("");
        press(button, () => run(handle.values(), handle), (message) => say(message, true));
      };
      if (index) button.onclick = go;
      return { button, go };
    });
    const close = make("button", { type: "button", className: "x", onclick: handle.close }, "×");
    close.setAttribute("aria-label", "Close");
    const form = make(
      "form",
      { className: "panel", autocomplete: "off" },
      make("div", { className: "head" }, make("h2", {}, String(title)), close),
      text ? make("p", {}, String(text)) : null,
      content ? make("div", { className: "slot" }, content) : null,
      ...parts.map(([, field]) => field.el),
      note,
      actions.length ? make("div", { className: "buttons" }, ...actions.map((a) => a.button)) : null,
    );
    form.setAttribute("role", "dialog");
    form.setAttribute("aria-label", String(title));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      actions[0]?.go();
    });
    form.addEventListener("keydown", (event) => event.key === "Escape" && handle.close());
    place(form, `panel ${title}`, corner(at, "bottom-right"));
    return handle;
  }

  /** An element of the page, or a button made here. Says what is wrong if not. */
  const elementOf = (given, what) => {
    const el = made.get(given) || given;
    if (el?.nodeType === 1) return el;
    throw new Error(
      el === null || el === undefined
        ? `${what} got no element. The script looked for something that is not on this page, so its selector may be wrong.`
        : `${what} needs one element of the page, not ${el.length === undefined ? "this" : "a list"}.`,
    );
  };
  const made = new WeakMap();

  // ── Button, in a corner or next to something on the page ──
  function button(label, run, options = {}) {
    if (typeof run !== "function") throw new Error("Injector.ui.button needs a function to run");
    const { at, small } = options;
    // Without this, a wrong selector would quietly send the button to a corner.
    const after = "after" in options ? elementOf(options.after, "Injector.ui.button, option after,") : null;
    const el = make("button", { type: "button", className: small ? "main small" : "main" }, String(label));
    el.onclick = () => press(el, run, (message) => toast(message));
    let outer = el;
    if (after) {
      const same = (other) => other?.dataset?.injectorButton === `${key} ${label}`;
      if (same(after.nextElementSibling)) after.nextElementSibling.remove();
      outer = make("span");
      outer.dataset.injectorButton = `${key} ${label}`;
      outer.style.cssText = "all:initial;display:inline-block;margin:0 8px;vertical-align:middle";
      shadow(outer).append(el);
      copyAccent(outer);
      after.after(outer);
    } else place(el, `button ${label}`, corner(at, "bottom-right"));
    const handle = {
      element: el,
      label: (text) => { el.textContent = String(text); },
      remove: () => outer.remove(),
    };
    made.set(handle, el);
    return handle;
  }

  // ── Short message ──
  function toast(text, { button: label, run, seconds = 5 } = {}) {
    const el = make("div", { className: "toast" }, make("span", {}, String(text)));
    el.setAttribute("role", "status");
    let timer;
    const leave = () => {
      clearTimeout(timer);
      el.remove();
    };
    const wait = () => { timer = setTimeout(leave, Math.max(1, seconds) * 1000); };
    if (label) {
      const action = make("button", { type: "button" }, String(label));
      action.onclick = () => press(action, () => run?.(), (message) => toast(message)).then(leave);
      el.append(action);
    }
    // Reading or reaching for the button must not make it disappear.
    el.addEventListener("pointerenter", () => clearTimeout(timer));
    el.addEventListener("pointerleave", wait);
    place(el, `toast ${text}`, corner("bottom-left"));
    wait();
    return { close: leave };
  }

  // ── Tooltip. The text is on the element, so one listener serves them all ──
  function tooltip(target, text) {
    const el = elementOf(target, "Injector.ui.tooltip");
    layer();
    if (text === null || text === undefined || text === "") el.removeAttribute(TIP);
    else el.setAttribute(TIP, String(text));
  }
  function watchTips(root) {
    const tip = make("div", { className: "tip", hidden: true });
    tip.setAttribute("role", "tooltip");
    root.append(tip);
    let current = null;
    const show = (event) => {
      // The path also reaches into our own buttons, which are in shadow roots.
      const el = event.composedPath().find((node) => node.nodeType === 1 && node.hasAttribute(TIP)) || null;
      if (el === current) return;
      current = el;
      tip.hidden = !el;
      if (!el) return;
      tip.textContent = el.getAttribute(TIP);
      const box = el.getBoundingClientRect();
      const { width, height } = tip.getBoundingClientRect();
      tip.style.left = `${Math.max(8, Math.min(box.left, innerWidth - width - 8))}px`;
      tip.style.top = `${box.top - height - 8 < 8 ? box.bottom + 8 : box.top - height - 8}px`;
    };
    const hide = () => {
      current = null;
      tip.hidden = true;
    };
    document.addEventListener("pointerover", show, true);
    document.addEventListener("focusin", show, true);
    document.addEventListener("focusout", hide, true);
    document.addEventListener("scroll", hide, true);
    document.addEventListener("keydown", (event) => event.key === "Escape" && hide(), true);
  }

  // ── Yes or no ──
  function confirm(given) {
    const { title, text = "", yes = "OK", no = "Cancel", danger = false } = typeof given === "string" ? { title: given } : given || {};
    if (!title) throw new Error("Injector.ui.confirm needs a title");
    return new Promise((answer) => {
      const box = make("dialog");
      const reply = (value) => {
        box.remove();
        answer(value);
      };
      const cancel = make("button", { type: "button", onclick: () => reply(false) }, String(no));
      const accept = make("button", { type: "button", className: danger ? "danger" : "main", onclick: () => reply(true) }, String(yes));
      box.append(make("h2", {}, String(title)), text ? make("p", {}, String(text)) : "", make("div", { className: "buttons" }, accept, cancel));
      box.setAttribute("aria-label", String(title));
      box.addEventListener("cancel", (event) => {
        event.preventDefault();
        reply(false);
      });
      box.addEventListener("click", (event) => event.target === box && event.detail && outside(box, event) && reply(false));
      layer().append(box);
      box.showModal();
      (danger ? cancel : accept).focus();
    });
  }
  const outside = (box, { clientX, clientY }) => {
    const r = box.getBoundingClientRect();
    return clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom;
  };

  // ── One line changes the colour of the main buttons ──
  function accent(colour) {
    const host = layer().host;
    if (!globalThis.CSS.supports("color", colour)) throw new Error(`Injector.ui.accent: "${colour}" is not a colour`);
    // Let the browser turn any notation into numbers, then keep the text readable.
    const pen = make("canvas", { width: 1, height: 1 }).getContext("2d");
    pen.fillStyle = colour;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b] = [...pen.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    host.style.setProperty("--accent", colour);
    host.style.setProperty("--on-accent", 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#0d0d0d" : "#ffffff");
  }
  const copyAccent = (el) => {
    const style = getComputedStyle(layer().host);
    ["--accent", "--on-accent"].forEach((name) => el.style.setProperty(name, style.getPropertyValue(name)));
  };

  return Object.freeze({ panel, button, toast, tooltip, confirm, accent });
}
