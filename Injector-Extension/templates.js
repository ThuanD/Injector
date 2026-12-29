// ============================================================
// Injector — Script Templates
// ============================================================

const SCRIPT_TEMPLATES = {
  hideElements: {
    name: "Hide Elements",
    description:
      "Hides ads, cookie banners, newsletter pop-ups, images, or anything you point at. Choose on the page, or type your own CSS selectors.",
    category: "Cleanup",
    version: 1,
    verified: true,
    // Hidden from the first moment, instead of disappearing after the page loaded.
    runAt: "start",
    code: `(function hideElements() {
  'use strict';

  // How it starts. Change it in the window on the page; the site remembers it.
  const START = {
    kinds: ['ads', 'cookies', 'newsletters'], // also 'videos', 'images', 'frames', 'links'
    own: '',          // your own CSS selectors, separated by commas
    openFirst: true,  // show the window on the first visit
  };

  // Run in the popup always opens the window. So does Alt+Shift+H on the page.
  const manual = typeof injectorRun !== 'undefined' && injectorRun.manual;
  if (window.__injectorHide) {
    if (manual) window.__injectorHide();
    return;
  }

  const KINDS = [
    ['ads', 'Ads'], ['cookies', 'Cookie banners'], ['newsletters', 'Newsletter pop-ups'], ['videos', 'Videos'],
    ['images', 'Images'], ['frames', 'Embedded frames'], ['links', 'Links'],
  ];
  const LISTS = {
    // Whole-word matches only: "[id*=ad-]" also hits "thread-1" and "upload-area".
    ads: [
      'ins.adsbygoogle', '[data-ad]', '[data-ad-slot]', '[data-google-query-id]',
      '[id^="google_ads"]', '[id^="div-gpt-ad"]', '[id^="ad-"]', '[id^="ads-"]',
      '[id$="-ad"]', '[id$="-ads"]', '[id*="-ad-"]', '[id*="_ad_"]',
      '[class~="ad"]', '[class~="ads"]', '[class^="ad-"]', '[class*=" ad-"]',
      '[class^="ads-"]', '[class*=" ads-"]', '[class*="-ads"]',
      '[class*="-ad-"]', '[class*="advert"]', '[class*="banner-ad"]', '[class*="sponsored"]',
      '[class*="promo-banner"]', '[class*="sticky-ad"]',
    ],
    cookies: [
      '[class*="cookie-banner"]', '[id*="cookie-banner"]',
      '[class*="cookie-consent"]', '[id*="cookie-consent"]',
      '[class*="gdpr"]', '[id*="gdpr"]',
      '#onetrust-banner-sdk', '#CybotCookiebotDialog', '.cc-window',
    ],
    newsletters: [
      '[class*="newsletter-modal"]', '[id*="newsletter-modal"]',
      '[class*="subscribe-modal"]', '[id*="subscribe-modal"]',
      '[class*="signup-modal"]', '[class*="email-capture"]', '[class*="popup-newsletter"]',
    ],
    videos: ['video'],
    images: ['img'],
    frames: ['iframe', 'object[type="text/html"]', 'embed[type="text/html"]'],
    links: ['a'],
  };

  // ── Settings ──
  const STORE = 'injector-hide';
  const from = JSON.stringify(START); // editing START above wins over what was saved
  let known = false;
  let state = { on: true, kinds: START.kinds, own: START.own };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (saved && saved.from === from) {
      state = { ...state, ...saved.state };
      known = true;
    }
  } catch (e) {}

  /** Split "a, b:is(c, d)" on the outer commas and on new lines. */
  const split = (text) => {
    const parts = [''];
    let depth = 0;
    for (const ch of text) {
      if (ch === '(' || ch === '[') depth++;
      if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
      if (ch === '\\n' || (ch === ',' && depth === 0)) {
        parts.push('');
        depth = 0;
      } else parts[parts.length - 1] += ch;
    }
    return parts.map((part) => part.trim()).filter(Boolean);
  };
  const valid = (selector) => {
    try { document.createDocumentFragment().querySelector(selector); return true; } catch (e) { return false; }
  };
  const chosen = () => state.kinds.flatMap((kind) => LISTS[kind] || []).concat(split(state.own).filter(valid));

  // A list that was saved by an earlier version turns its button on.
  Object.keys(LISTS).forEach((kind) => {
    const own = split(state.own);
    if (!LISTS[kind].every((selector) => own.includes(selector))) return;
    state.kinds = [...new Set([...state.kinds, kind])];
    state.own = own.filter((selector) => !LISTS[kind].includes(selector)).join(',\\n');
  });

  // Unlike a style element, this also works on sites that forbid inline styles.
  const rules = new CSSStyleSheet();
  const apply = () => {
    rules.replaceSync(state.on ? chosen().map((selector) => selector + ' { display: none !important; }').join('\\n') : '');
    settle();
  };

  // Two things those rules cannot do alone: reach into web components (shadow
  // roots), and beat an ad that sets style="display: block !important" on itself.
  const roots = new Set([document]);
  const forced = new Map(); // element -> the display value it had
  let timer = 0;
  const observer = new MutationObserver((changes) => {
    changes.forEach((c) => c.addedNodes.forEach((node) => { if (node.nodeType === 1) findRoots(node); }));
    if (!timer) timer = setTimeout(() => { timer = 0; settle(); }, 200);
  });
  const watch = (root) => observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'class', 'id'] });
  function findRoots(node) {
    [node, ...node.querySelectorAll('*')].forEach((el) => {
      const root = el.shadowRoot;
      if (!root || el.id === 'injector-hide' || roots.has(root)) return;
      roots.add(root);
      watch(root);
      findRoots(root);
    });
  }
  const matches = () => {
    const all = chosen().join(',');
    return all ? [...roots].flatMap((root) => [...root.querySelectorAll(all)]).filter((el) => el.id !== 'injector-hide') : [];
  };
  function settle() {
    roots.forEach((root) => {
      if (root.host && !root.host.isConnected) roots.delete(root);
      else if (!root.adoptedStyleSheets.includes(rules)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, rules];
    });
    const hidden = new Set(state.on ? matches() : []);
    forced.forEach((value, el) => {
      if (hidden.has(el)) return;
      if (el.style.getPropertyValue('display') === 'none') el.style.setProperty('display', value, 'important');
      forced.delete(el);
    });
    hidden.forEach((el) => {
      const value = el.style ? el.style.getPropertyValue('display') : '';
      if (!value || value === 'none' || el.style.getPropertyPriority('display') !== 'important') return;
      forced.set(el, value);
      el.style.setProperty('display', 'none', 'important');
    });
  }
  const change = (patch) => {
    Object.assign(state, patch);
    apply();
    try { localStorage.setItem(STORE, JSON.stringify({ from, state })); } catch (e) {}
    draw();
  };

  // ── A selector that finds the same thing next time ──
  const single = (selector) => {
    try { return document.querySelectorAll(selector).length === 1; } catch (e) { return false; }
  };
  // Names such as "css-1x2y3z" or "id_48213" change between visits.
  const lasting = (name) =>
    name.length < 40 && !/\\d{3,}/.test(name) && !/^(css|sc|jsx|emotion)-/.test(name) &&
    !/^[a-z]{0,3}[A-Z0-9][A-Za-z0-9_-]{4,}$/.test(name);
  const namesOf = (el) => {
    const tag = el.tagName.toLowerCase();
    const names = el.id && lasting(el.id) ? ['#' + CSS.escape(el.id)] : [];
    ['data-testid', 'aria-label', 'name', 'role'].forEach((key) => {
      const value = el.getAttribute(key);
      if (value && value.length < 60 && !/["\\\\\\n]/.test(value)) names.push(tag + '[' + key + '="' + value + '"]');
    });
    const classes = [...el.classList].filter(lasting).map((name) => '.' + CSS.escape(name));
    names.push(...classes);
    if (classes.length > 1) names.push(classes.join(''));
    if (tag.includes('-') || ['main', 'aside', 'nav', 'header', 'footer'].includes(tag)) names.push(tag);
    return names;
  };
  const selectorFor = (el) => {
    const own = namesOf(el);
    const direct = own.find(single);
    if (direct) return direct;
    let path = '';
    for (let node = el; node && node !== document.documentElement; node = node.parentElement) {
      if (node !== el) {
        const anchor = namesOf(node).find(single);
        if (anchor) return own.map((name) => anchor + ' ' + name).find(single) || anchor + ' > ' + path;
      }
      const tag = node.tagName.toLowerCase();
      const twins = [...(node.parentElement ? node.parentElement.children : [])].filter((n) => n.tagName === node.tagName);
      const step = twins.length > 1 ? tag + ':nth-of-type(' + (twins.indexOf(node) + 1) + ')' : tag;
      path = path ? step + ' > ' + path : step;
    }
    return path;
  };

  // ── Window, in a shadow root so the site's CSS cannot touch it ──
  const host = document.createElement('div');
  host.id = 'injector-hide';
  // "important", so that no selector you add can hide this window itself.
  host.style.cssText = 'all:initial;display:block!important;position:fixed;inset:0;z-index:2147483646;pointer-events:none';
  const root = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(\`
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    .panel, .bar { position: fixed; pointer-events: auto; color-scheme: light; font: 14px/1.45 system-ui, sans-serif; }
    .panel { left: 16px; bottom: 16px; width: min(360px, calc(100vw - 32px)); max-height: calc(100vh - 32px); overflow-y: auto; padding: 18px; background: #e4e4e1; color: #0d0d0d; border: 1.5px solid #0d0d0d; }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .row label { display: flex; align-items: center; gap: 9px; font-size: 17px; font-weight: 600; cursor: pointer; }
    input { width: 19px; height: 19px; margin: 0; accent-color: #0d0d0d; }
    p { margin: 4px 0 14px; color: #4a4a47; }
    button { min-height: 36px; padding: 6px 13px; border: 0; border-radius: 0; background: #d4d4cf; color: #0d0d0d; font: 600 14px system-ui, sans-serif; cursor: pointer; }
    button:hover { background: #c5c5c0; }
    .x { min-height: 30px; padding: 0 8px; background: none; font-size: 20px; }
    .main { width: 100%; min-height: 42px; background: #0d0d0d; color: #fff; }
    .main:hover { background: #333; }
    .kinds { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0 14px; }
    .kinds button { font-weight: 500; }
    .kinds [aria-pressed="true"] { background: #ff6b1a; }
    .off .kinds [aria-pressed="true"] { background: #0d0d0d; color: #fff; }
    .own { display: block; margin-bottom: 6px; font-weight: 600; }
    textarea { display: block; width: 100%; height: 84px; padding: 9px 10px; border: 1px solid #8a8a85; border-radius: 0; background: #f1f1ee; color: #0d0d0d; font: 13px/1.5 ui-monospace, Consolas, monospace; resize: vertical; }
    .help { margin: 6px 0 0; font-size: 13px; }
    .help.bad { color: #a3190f; font-weight: 600; }
    .mark { position: fixed; background: rgba(255, 107, 26, .28); box-shadow: 0 0 0 3px #ff6b1a; }
    .bar { left: 50%; bottom: 24px; transform: translateX(-50%); display: flex; align-items: center; gap: 8px; width: max-content; max-width: calc(100vw - 24px); padding: 10px 10px 10px 18px; background: #0d0d0d; color: #fff; font-size: 15px; }
    .bar span { margin-right: 8px; }
    .bar button { background: #3a3a38; color: #fff; white-space: nowrap; }
    .bar .done { background: #ff6b1a; color: #0d0d0d; }
    :focus-visible { outline: 2px solid #0d0d0d; outline-offset: 2px; }
    .bar :focus-visible { outline-color: #fff; }
  \`);
  root.adoptedStyleSheets = [sheet];
  const make = (tag, props, ...children) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children);
    return el;
  };

  const on = make('input', { type: 'checkbox', onchange: () => change({ on: on.checked }) });
  const status = make('p', {});
  status.setAttribute('role', 'status');
  const kinds = KINDS.map(([kind, label]) => {
    const button = make('button', { type: 'button' }, label);
    button.dataset.kind = kind;
    button.onclick = () => {
      const has = state.kinds.includes(kind);
      // Choosing something to hide means you want it hidden now.
      change({ on: has ? state.on : true, kinds: has ? state.kinds.filter((k) => k !== kind) : [...state.kinds, kind] });
    };
    return button;
  });
  const own = make('textarea', { id: 'own', spellcheck: false, placeholder: '.sidebar, #promo, [data-ad]' });
  own.oninput = () => change({ own: own.value });
  const help = make('p', { className: 'help' });
  const x = make('button', { type: 'button', className: 'x', onclick: () => close() }, '×');
  x.setAttribute('aria-label', 'Close');
  const group = make('div', { className: 'kinds' }, ...kinds);
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'What to hide');
  const panel = make('div', { className: 'panel', hidden: true },
    make('div', { className: 'row' }, make('label', {}, on, 'Hide on this site'), x),
    status,
    make('button', { type: 'button', className: 'main', onclick: () => pick() }, 'Point at something to hide'),
    group,
    make('label', { className: 'own', htmlFor: 'own' }, 'Your own CSS selectors'), own, help);
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Hide on this site');

  const say = make('span', {});
  say.setAttribute('role', 'status');
  let picked = [];
  const undo = make('button', { type: 'button' }, 'Undo');
  undo.onclick = () => {
    const last = picked.pop();
    change({ own: split(state.own).filter((selector) => selector !== last).join(',\\n') });
  };
  const bar = make('div', { className: 'bar', hidden: true }, say, undo,
    make('button', { type: 'button', className: 'done', onclick: () => stopPicking() }, 'Done'));
  const mark = make('div', { className: 'mark', hidden: true });
  root.append(mark, panel, bar);

  function draw() {
    on.checked = state.on;
    panel.classList.toggle('off', !state.on);
    kinds.forEach((button) => button.setAttribute('aria-pressed', String(state.kinds.includes(button.dataset.kind))));
    if (root.activeElement !== own) own.value = state.own;
    const all = chosen();
    const count = matches().length;
    status.textContent = !state.on ? 'Off. Your choices are kept.' : !all.length ? 'Choose what to hide.'
      : count ? 'Hiding ' + count + (count === 1 ? ' thing' : ' things') + ' on this page.' : 'Nothing like that on this page right now.';
    const wrong = split(state.own).filter((selector) => !valid(selector));
    help.className = wrong.length ? 'help bad' : 'help';
    help.textContent = wrong.length ? 'Not a valid selector, so it is skipped: ' + wrong.join(', ') : 'Separate them with commas. Changes apply at once.';
    undo.hidden = !picked.length;
    say.textContent = picked.length ? picked.length + ' hidden.' : 'Click whatever you want gone. Arrow up selects more.';
  }
  function open() {
    if (!bar.hidden) return;
    document.documentElement.append(host);
    panel.hidden = false;
    draw();
  }
  function close() {
    stopPicking();
    host.remove();
  }

  // ── Picking ──
  let current = null;
  const show = (el) => {
    current = el;
    mark.hidden = !el;
    if (!el) return;
    const r = el.getBoundingClientRect();
    Object.assign(mark.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  };
  const mine = (event) => event.composedPath().includes(host);
  // An embedded frame keeps the mouse to itself. While picking, frames let it
  // through, except for the moment we ask what is under it.
  const through = new CSSStyleSheet();
  through.replaceSync('iframe, object, embed { pointer-events: none !important; }');
  const under = (event) => {
    through.disabled = true;
    const el = document.elementFromPoint(event.clientX, event.clientY);
    through.disabled = false;
    return !el || el === host || el === document.body || el === document.documentElement ? null : el;
  };
  const hide = (el) => {
    const selector = selectorFor(el);
    show(null);
    picked.push(selector);
    change({ on: true, own: [...split(state.own), selector].join(',\\n') });
  };
  const halt = (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  // The page must not react to the clicks made while picking.
  const quiet = (event) => { if (!mine(event)) halt(event); };
  const listeners = {
    pointermove: (event) => show(mine(event) ? null : under(event)),
    click: (event) => {
      if (mine(event)) return;
      halt(event);
      const el = under(event);
      // Keep a larger part chosen with the arrow keys.
      if (el) hide(current && current.contains(el) ? current : el);
    },
    keydown: (event) => {
      const next = { ArrowUp: current && current.parentElement, ArrowDown: current && current.firstElementChild }[event.key];
      if (event.key === 'Escape') stopPicking();
      else if (event.key === 'Enter' && current && !mine(event)) hide(current);
      else if (next && next !== document.body) show(next);
      else return;
      halt(event);
    },
    scroll: () => show(null),
    pointerdown: quiet, mousedown: quiet, pointerup: quiet, mouseup: quiet, touchend: quiet,
  };
  const early = { capture: true, passive: false };
  function pick() {
    picked = [];
    panel.hidden = true;
    bar.hidden = false;
    draw();
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, through];
    Object.keys(listeners).forEach((name) => window.addEventListener(name, listeners[name], early));
  }
  function stopPicking() {
    if (bar.hidden) return;
    document.adoptedStyleSheets = [...document.adoptedStyleSheets].filter((s) => s !== through);
    Object.keys(listeners).forEach((name) => window.removeEventListener(name, listeners[name], early));
    show(null);
    bar.hidden = true;
    panel.hidden = false;
    draw();
  }

  window.__injectorHide = open;
  window.addEventListener('keydown', (event) => {
    if (event.altKey && event.shiftKey && event.code === 'KeyH') open();
    else if (event.key === 'Escape' && host.isConnected && bar.hidden) close();
  });
  findRoots(document);
  watch(document);
  apply();
  if (manual || (!known && START.openFirst)) {
    open();
    change({});
  }
})();`,
  },

  autoScroll: {
    name: "Auto-Scroll",
    description:
      "Scrolls the page for you: smooth, in steps or in a loop. Set the speed on the page, and press S to pause or go on. You can still scroll yourself with the mouse or the arrow keys.",
    category: "Automation",
    version: 3,
    verified: true,
    code: `(function autoScroll() {
  'use strict';

  // How it starts. You can also change these on the page; it remembers them.
  const START = {
    mode: 'smooth',      // 'smooth', 'step' or 'loop'
    direction: 'down',   // 'down' or 'up'
    speed: 120,          // pixels per second, 20 to 800
    step: 200,           // pixels per jump in step mode, one jump a second
  };
  const KEY = 's';       // pauses and goes on again. '' switches it off

  // Already here: a single-page app only changed its address. Run in the popup
  // brings the controls back after you closed them.
  if (window.__injectorAutoScroll) {
    if (typeof injectorRun !== 'undefined' && injectorRun.manual) window.__injectorAutoScroll();
    return;
  }

  // ── Settings ──
  const STORE = 'injector-auto-scroll';
  const from = JSON.stringify(START); // editing START above wins over what was saved
  let settings = { ...START };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (saved && saved.from === from) settings = { ...START, ...saved.settings };
  } catch (e) {}
  const save = () => {
    try { localStorage.setItem(STORE, JSON.stringify({ from, settings })); } catch (e) {}
  };

  // ── Scrolling ──
  let running = false;
  let frame = 0;
  let timer = 0;
  let last = 0;
  let position = 0;

  // Mail, chat and dashboards often scroll a part of the page, not the page.
  const page = document.scrollingElement || document.documentElement;
  let area = page;
  const room = (el) => el.scrollHeight - el.clientHeight;
  const findArea = () => {
    if (room(page) > 4 && !/hidden|clip/.test(getComputedStyle(page).overflowY)) return page;
    let best = page;
    let size = 0;
    document.querySelectorAll('body, body *').forEach((el) => {
      if (room(el) < 40 || el.clientWidth * el.clientHeight <= size) return;
      if (!/auto|scroll|overlay/.test(getComputedStyle(el).overflowY)) return;
      best = el;
      size = el.clientWidth * el.clientHeight;
    });
    return best;
  };
  let looked = 0;

  const move = (distance, behavior) => {
    // The app may have replaced that part, or not have filled it yet.
    if ((!area.isConnected || room(area) <= 0) && performance.now() - looked > 1000) {
      looked = performance.now();
      area = findArea();
      position = area.scrollTop;
    }
    const max = room(area);
    if (max <= 0) return;
    // The browser rounds scrollTop, so the exact position is kept here. If you
    // scroll by hand, it carries on from where you are.
    if (behavior === 'smooth' || Math.abs(area.scrollTop - position) > 2) position = area.scrollTop;
    const down = settings.direction === 'down';
    const next = position + (down ? distance : -distance);
    if (settings.mode === 'loop' && down && next >= max) position = 0;
    else if (settings.mode === 'loop' && !down && next <= 0) position = max;
    else position = Math.min(Math.max(next, 0), max);
    area.scrollTo({ top: position, behavior });
  };
  // While you scroll yourself, it waits, and then carries on from there. Moving
  // the page meanwhile would cut off the browser's own smooth scrolling.
  let handUntil = 0;
  let touching = false;
  let seen = 0;
  const byHand = () => { handUntil = Math.max(handUntil, performance.now() + 250); };
  const waiting = () => {
    const top = area.scrollTop;
    if (Math.abs(top - position) > 2 && settings.mode !== 'step') byHand(); // the scrollbar
    if (!touching && performance.now() > handUntil) return false;
    if (top !== seen) byHand(); // still gliding
    seen = position = top;
    return true;
  };
  const KEYS = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '];
  window.addEventListener('wheel', (event) => { if (!event.ctrlKey) byHand(); }, { capture: true, passive: true });
  window.addEventListener('touchmove', () => { touching = true; byHand(); }, { capture: true, passive: true });
  ['touchend', 'touchcancel'].forEach((type) => window.addEventListener(type, () => {
    if (touching) byHand();
    touching = false;
  }, { capture: true, passive: true }));
  window.addEventListener('keydown', (event) => {
    if (!KEYS.includes(event.key)) return;
    const el = event.composedPath()[0];
    if (el.isContentEditable || el.matches?.('input, textarea, select') || (event.key === ' ' && el.matches?.('button, a, summary'))) return;
    byHand();
  }, true);

  const tick = (now) => {
    // Cap the gap so returning to a background tab does not jump the page.
    if (!waiting()) move((settings.speed * Math.max(0, Math.min(now - last, 100))) / 1000, 'instant');
    last = now;
    frame = requestAnimationFrame(tick);
  };
  const stop = () => {
    running = false;
    cancelAnimationFrame(frame);
    clearInterval(timer);
    draw();
  };
  const start = () => {
    stop();
    running = true;
    last = performance.now();
    area = findArea();
    position = area.scrollTop;
    if (settings.mode === 'step') timer = setInterval(() => { if (!waiting()) move(settings.step, 'smooth'); }, 1000);
    else frame = requestAnimationFrame(tick);
    draw();
  };

  // ── Controls, in a shadow root so the site's CSS cannot touch them ──
  const host = document.createElement('div');
  host.id = 'injector-autoscroll-controls';
  host.style.cssText = 'all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483646';
  const root = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(\`
    * { box-sizing: border-box; }
    .wrap { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; font: 14px/1.4 system-ui, sans-serif; color: #0d0d0d; color-scheme: light; }
    .bar, .panel { background: #e4e4e1; border: 1.5px solid #0d0d0d; }
    .bar { display: flex; gap: 4px; padding: 4px; }
    .panel { width: 272px; padding: 14px; }
    .panel[hidden], .row[hidden] { display: none; }
    button { height: 34px; padding: 0 12px; border: 0; background: transparent; color: #0d0d0d; font: 600 13px system-ui, sans-serif; cursor: pointer; }
    button:hover { background: #d4d4cf; }
    .play.on { background: #ff6b1a; }
    .choices { display: flex; margin: 6px 0 14px; background: #d4d4cf; }
    .choices button { flex: 1; }
    .choices button[aria-pressed="true"] { background: #0d0d0d; color: #fff; }
    .name { display: flex; justify-content: space-between; font-weight: 600; }
    .name span { font-weight: 400; color: #4a4a47; }
    input { display: block; width: 100%; margin: 6px 0 12px; accent-color: #0d0d0d; }
    p { margin: 0; font-size: 12px; color: #4a4a47; }
    :focus-visible { outline: 2px solid #0d0d0d; outline-offset: 2px; }
  \`);
  root.adoptedStyleSheets = [sheet];

  const make = (tag, props, ...children) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children);
    return el;
  };
  const updates = [];
  const change = (patch) => {
    Object.assign(settings, patch);
    if (running && patch.mode) start();
    draw();
  };
  const choices = (title, key, values) => {
    const buttons = values.map((value) => {
      const button = make('button', { type: 'button', onclick: () => { change({ [key]: value }); save(); } }, value[0].toUpperCase() + value.slice(1));
      button.dataset.value = value;
      updates.push(() => button.setAttribute('aria-pressed', String(settings[key] === value)));
      return button;
    });
    const group = make('div', { className: 'choices' }, ...buttons);
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', title);
    return [make('div', { className: 'name' }, title), group];
  };
  const range = (title, key, min, max, unit) => {
    const value = make('span', {});
    const input = make('input', { type: 'range', min, max, step: 10, oninput: () => change({ [key]: Number(input.value) }), onchange: save });
    input.setAttribute('aria-label', title);
    updates.push(() => {
      input.value = settings[key];
      value.textContent = settings[key] + unit;
    });
    return make('div', { className: 'row' }, make('div', { className: 'name' }, title, value), input);
  };

  const step = range('Step size', 'step', 50, 1000, ' px');
  updates.push(() => { step.hidden = settings.mode !== 'step'; });
  const speed = range('Speed', 'speed', 20, 800, ' px/s');
  updates.push(() => { speed.hidden = settings.mode === 'step'; });
  const panel = make('div', { className: 'panel', hidden: true },
    ...choices('Mode', 'mode', ['smooth', 'step', 'loop']),
    ...choices('Direction', 'direction', ['down', 'up']),
    speed, step, make('p', {}, (KEY ? 'Press ' + KEY.toUpperCase() + ' to pause or go on. ' : '') + 'Esc pauses too.'));
  const more = make('button', { type: 'button', className: 'more', onclick: () => openPanel(panel.hidden) }, 'Settings');
  const openPanel = (open) => {
    panel.hidden = !open;
    more.setAttribute('aria-expanded', String(open));
  };
  const play = make('button', { type: 'button', className: 'play', onclick: () => (running ? stop() : start()) });
  updates.push(() => {
    play.textContent = running ? 'Pause' : 'Start scrolling';
    if (KEY) play.title = 'Key: ' + KEY.toUpperCase();
    play.classList.toggle('on', running);
  });
  const x = make('button', { type: 'button', onclick: () => { stop(); host.remove(); } }, '×');
  x.setAttribute('aria-label', 'Close');
  root.append(make('div', { className: 'wrap' }, panel, make('div', { className: 'bar' }, play, more, x)));

  function draw() {
    updates.forEach((update) => update());
  }

  document.addEventListener('pointerdown', (event) => {
    if (!event.composedPath().includes(host)) openPanel(false);
  }, true);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && running) stop();
  }, true);
  window.addEventListener('keydown', (event) => {
    if (!KEY || !host.isConnected || event.key.toLowerCase() !== KEY.toLowerCase()) return;
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.isComposing) return;
    const el = event.composedPath()[0];
    if (el.isContentEditable || el.matches?.('input:not([type="range"]), textarea, select, [role="textbox"]')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return; // holding the key is one press
    if (running) stop();
    else start();
  }, true);
  const open = () => {
    openPanel(false);
    document.body.append(host);
    start();
  };
  window.__injectorAutoScroll = open;
  open();
})();`,
  },

  endlessReading: {
    name: "Endless Reading",
    description:
      "Adds the next chapter or page below the one you are reading, so you never have to click Next. Works well together with Auto-Scroll.",
    category: "Automation",
    version: 2,
    verified: true,
    code: `(function endlessReading() {
  'use strict';

  // How it starts. You can also change these on the page; each website remembers them.
  const START = {
    on: true,       // add the next page by itself
    ahead: 2,       // start loading when this many screens are left
    address: true,  // the address bar follows the chapter you are reading
  };

  const { panel, toast } = Injector.ui;
  const manual = typeof injectorRun !== 'undefined' && injectorRun.manual;
  // Already here. Either Run in the popup, or the address changed without a new page.
  if (window.__injectorEndless) {
    window.__injectorEndless(manual);
    return;
  }

  // ── Settings ──
  const STORE = 'injector-endless-reading';
  const from = JSON.stringify(START); // editing START above wins over what was saved
  let settings = { ...START, next: null, content: '', told: false };
  try {
    const { from: old, settings: saved } = JSON.parse(localStorage.getItem(STORE)) || {};
    settings = { ...settings, ...saved, ...(old === from ? {} : START) };
  } catch {}
  const save = (patch) => {
    Object.assign(settings, patch);
    try { localStorage.setItem(STORE, JSON.stringify({ from, settings })); } catch {}
  };

  // ── A selector that also fits the next page, so without numbers in names ──
  const steady = (name) => name.length > 1 && !/[0-9]{2}|active|current|loaded|visible|selected|hover/i.test(name);
  const only = (selector) => document.querySelectorAll(selector).length === 1;
  const selectorOf = (el) => {
    let rest = '';
    for (let at = el; at && at !== document.body; at = at.parentElement) {
      const tag = CSS.escape(at.localName);
      const classes = [...at.classList].filter(steady).map((name) => '.' + CSS.escape(name));
      const names = classes.map((name) => tag + name);
      if (classes.length > 1) names.push(tag + classes.join(''));
      if (at.id && steady(at.id)) names.unshift('#' + CSS.escape(at.id));
      const hit = names.find((name) => only(name + rest));
      if (hit) return hit + rest;
      const same = [...(at.parentElement?.children || [])].filter((other) => other.localName === at.localName);
      rest = ' > ' + tag + (same.length > 1 ? ':nth-of-type(' + (same.indexOf(at) + 1) + ')' : '') + rest;
    }
    return 'body' + rest;
  };

  // ── Which link goes to the next page? ──
  const CHAPTER = /(chương|chuong|chapter|chap|tập|trang|phần|hồi) *(sau|tiếp|kế)|(sau|tiếp|kế) *(chương|chapter|chap)|next *(chapter|chap|page|episode|ep|part)|older (posts|entries)|下一?[章页頁话話回]|次の?[章ページ話]|다음 *(화|장|페이지)/i;
  const NEXT = /^[^a-zà-ỹ]*(next|tiếp( theo)?|kế tiếp|sau|trang sau|次へ|다음|siguiente|suivante?|weiter|próxim[oa]|successiv[oa]|след[а-я]*|далее|more)[^a-zà-ỹ]*$/i;
  const BACK = /(^|[^a-z])(prev|previous|back)([^a-z]|$)|trước|上一|前の|이전/i;
  const ARROW = /^[>›»→❯]+$/;
  const words = (el) => (el.textContent || '').replace(/[ \\n\\t\\r]+/g, ' ').trim();
  const labelOf = (el) => words(el) || el.getAttribute('aria-label') || el.title || '';
  const plain = (text) => text.replace(/[0-9]+/g, '#').toLowerCase();
  const bare = (url) => String(url).split('#')[0];

  /** Where a link or a button goes, or '' when that is not another page here. */
  const targetOf = (el, base) => {
    const code = (el.getAttribute('onclick') || '').match(/location(?:[.]href)? *= *['"]([^'"]+)/);
    const given = el.getAttribute('href') || el.getAttribute('data-href') || el.getAttribute('data-url') || (code && code[1]);
    if (!given || given.startsWith('#')) return '';
    try {
      const url = new URL(given, base);
      return url.origin === location.origin && bare(url) !== bare(base) ? bare(url) : '';
    } catch {
      return '';
    }
  };
  /** 1 when the first number that differs goes up, -1 when down, 0 for another kind of address. */
  const goesOn = (url, base) => {
    if (plain(url) !== plain(bare(base))) return 0;
    const now = bare(base).match(/[0-9]+/g) || [];
    const then = url.match(/[0-9]+/g) || [];
    const at = now.findIndex((n, i) => n !== then[i]);
    return at < 0 ? 0 : Math.sign(then[at] - now[at]);
  };
  const findNext = (doc, base, seen) => {
    const links = [...doc.querySelectorAll('a, button, [onclick], [role="button"], link[rel~="next"]')]
      .filter((el) => !el.closest('[data-injector-endless]'))
      .map((el) => ({ el, url: targetOf(el, base) }))
      .filter(({ url }) => url);
    const fresh = links.filter(({ url }) => !seen.has(url));
    // The one you pointed at: the same words, or else the same place.
    if (settings.next) {
      const { selector, label } = settings.next;
      // Words like Next are on every page. A title of a chapter is not, so then the place counts.
      const common = label && (CHAPTER.test(label) || NEXT.test(label) || ARROW.test(label));
      const fits = fresh.filter(({ el }) => label && plain(labelOf(el)) === label);
      const placed = doc.querySelector(selector);
      return (fits.find(({ el }) => el === placed) || fits[0] || (!common && fresh.find(({ el }) => el === placed)))?.url || '';
    }
    let best = '';
    let top = 29;
    fresh.forEach(({ el, url }) => {
      const label = labelOf(el);
      const names = el.className + ' ' + el.id;
      if (label.length > 60 || BACK.test(label)) return;
      const way = goesOn(url, base);
      const sure = CHAPTER.test(label);
      let score = 0;
      if (sure) score = 60;
      else if (/(^| )next( |$)/i.test(el.getAttribute('rel') || '')) score = 50;
      else if (NEXT.test(label)) score = 40;
      else if (ARROW.test(label)) score = 20;
      if (/next/i.test(names) && !BACK.test(names)) score += 15;
      if (way > 0) score += score ? 30 : 0;
      if (way < 0 && !sure) score -= 60;
      // No words at all, but the address is this one with the number after it.
      if (!score && way >= 0 && isOneMore(url, base)) score = 30;
      if (score > top) [best, top] = [url, score];
    });
    return best;
  };
  const isOneMore = (url, base) => {
    if (!goesOn(url, base)) {
      // The first page often has no number: /forum and then /forum?page=2 or /forum/page/2.
      const start = bare(base).replace(/[/]$/, '');
      return url.startsWith(start) && /^[/]?[?&/](page|paged|pg|p|trang)[=/-]?2[/]?$/i.test(url.slice(start.length));
    }
    const now = bare(base).match(/[0-9]+/g) || [];
    const changed = (url.match(/[0-9]+/g) || []).map((n, i) => n - now[i]).filter(Boolean);
    return changed.length === 1 && changed[0] === 1;
  };

  // ── Which part of the page holds the chapter? ──
  const LAZY = ['data-src', 'data-original', 'data-lazy-src', 'data-lazy', 'data-srcset'];
  const PICTURE = /^(https?:)?[/][/][^ ]+$|[.](jpe?g|png|webp|gif|avif|svg)([?#]|$)/i;
  const HOLDER = /^$|^data:|^about:|loading|placeholder|blank|spacer|lazy/i;
  /** Many sites keep the real address of a picture aside until you scroll to it. */
  const lateSource = (img) => {
    const read = (name) => (img.getAttribute(name) || '').trim().split(' ')[0];
    const known = LAZY.map(read).find((value) => value && !/^(data|about):/i.test(value));
    if (known || !HOLDER.test(img.getAttribute('src') || '')) return known || '';
    return img.getAttributeNames().filter((name) => name.startsWith('data-')).map(read).find((value) => PICTURE.test(value)) || '';
  };
  const NOT = 'nav, header, footer, aside, script, style, noscript, template, select, button, svg, iframe, [data-injector-endless]';
  const EXTRA = /(^| )(comments?|comment-?list|comment-?box|sidebar|related[a-z-]*|disqus[a-z_-]*|fb-comments)( |$)/i;
  const BOX = /^(div|main|section|article|ul|ol|table|tbody|td|tr|center|form|span)$|-/;
  const findContent = () => {
    const weights = new Map();
    const weigh = (el, inLink) => {
      if (el.matches(NOT) || EXTRA.test((el.getAttribute('class') || '') + ' ' + el.id)) return 0;
      if (el.localName === 'img') {
        const { width, height } = el.getBoundingClientRect();
        return width * height > 1600 ? (width * height) / 800 : lateSource(el) ? 500 : 0;
      }
      if (el.checkVisibility && !el.checkVisibility()) return 0;
      let sum = 0;
      el.childNodes.forEach((node) => {
        if (node.nodeType === 3) sum += node.data.trim().length * (inLink ? 0.3 : 1);
        else if (node.nodeType === 1) sum += weigh(node, inLink || node.localName === 'a');
      });
      weights.set(el, sum);
      return sum;
    };
    const total = weigh(document.body, false);
    if (total < 300) return null;
    let at = document.body;
    for (;;) {
      const heavy = [...at.children].reduce((a, b) => ((weights.get(b) || 0) > (weights.get(a) || 0) ? b : a), at.firstElementChild);
      if (!heavy || !BOX.test(heavy.localName) || (weights.get(heavy) || 0) < 0.7 * weights.get(at)) break;
      at = heavy;
    }
    return at.localName === 'tr' ? at.parentElement : at;
  };

  // ── Getting the next page ──
  const failure = (message) => Object.assign(new Error(message), { plain: true });
  const load = async (url) => {
    let reply;
    try {
      reply = await fetch(url, { credentials: 'include', signal: AbortSignal.timeout(30000) });
    } catch {
      throw failure('No answer from the website.');
    }
    if (reply.headers.get('cf-mitigated') || reply.status === 403 || reply.status === 429 || reply.status === 503) {
      throw failure('The website wants to check your browser first. Open the page yourself this time.');
    }
    if (!reply.ok) throw failure('The website answered with error ' + reply.status + '.');
    if (new URL(reply.url || url).origin !== location.origin) throw failure('The link leads to another website.');
    const type = reply.headers.get('content-type') || '';
    if (type && !/html/i.test(type)) throw failure('The link does not lead to a page.');
    const bytes = await reply.arrayBuffer();
    // Older sites do not use UTF-8, and only say so inside the page.
    const start = new TextDecoder('latin1').decode(bytes.slice(0, 2048));
    const charset = (type.match(/charset=["']?([a-z0-9_-]+)/i) || start.match(/<meta[^>]+charset=["']?([a-z0-9_-]+)/i) || [])[1];
    let text;
    try {
      text = new TextDecoder(charset || document.characterSet).decode(bytes);
    } catch {
      text = new TextDecoder().decode(bytes);
    }
    return new DOMParser().parseFromString(text, 'text/html');
  };

  /** The chapter from a loaded page, without its scripts and with full addresses. */
  const take = (doc, url, selector) => {
    const root = doc.querySelector(selector);
    if (!root) throw failure('The next page is built differently.');
    const own = doc.querySelector('base[href]')?.getAttribute('href');
    const base = own ? new URL(own, url).href : url;
    const full = (value) => {
      try { return new URL(value.trim(), base).href; } catch { return value; }
    };
    const fullSet = (value) => value.split(/, +/).map((one) => one.trim().replace(/^[^ ]+/, full)).join(', ');
    root.querySelectorAll('script, noscript, style, link, iframe, object, embed, template, ins.adsbygoogle').forEach((el) => el.remove());
    settle([...root.querySelectorAll('img')].filter(lateSource), root, learned);
    root.querySelectorAll('*').forEach((el) => {
      if (el.localName === 'img') {
        const late = lateSource(el);
        if (late) {
          el.setAttribute('src', late);
          el.removeAttribute('srcset');
          el.style.setProperty('opacity', '1', 'important'); // many sites fade them in themselves
        }
        el.removeAttribute('loading');
        el.decoding = 'async';
      }
      if (el.localName === 'source' && el.hasAttribute('data-srcset')) el.setAttribute('srcset', el.getAttribute('data-srcset'));
      el.getAttributeNames().forEach((name) => {
        if (name.startsWith('on')) el.removeAttribute(name);
        else if (name === 'srcset') el.setAttribute(name, fullSet(el.getAttribute(name)));
        else if (/^(href|src|poster)$/.test(name) && !el.getAttribute(name).startsWith('#')) el.setAttribute(name, full(el.getAttribute(name)));
      });
    });
    const print = printOf(root);
    if (words(root).length + root.querySelectorAll('img[src]').length * 200 < 200) {
      throw failure('The website only fills in the next page after you open it.');
    }
    return { nodes: [...root.childNodes], print };
  };
  // ── Pictures that still wait look different: small, faded or with a frame ──
  // The website changes their class names once they are there. Its code does not
  // run for an added chapter, so the same changes are made here.
  const up = (img, root) => {
    const chain = [];
    for (let el = img; el && el !== root; el = el.parentElement) chain.push(el);
    return chain;
  };
  const middle = (numbers) => numbers.sort((a, b) => a - b)[numbers.length >> 1] || 0;
  const learn = (root) => {
    const ready = [...root.querySelectorAll('img')].filter((img) => img.complete && img.naturalWidth > 100 && !img.closest('[data-injector-endless]') && img.width > 0);
    const width = middle(ready.map((img) => img.width));
    const main = ready.filter((img) => img.width >= width / 2);
    return { chains: main.map((img) => up(img, root).map((el) => [...el.classList])), width, margin: main[0] ? getComputedStyle(main[0]).margin : '' };
  };
  const settle = (images, root, { chains }) => {
    if (!chains.length || !images.length) return;
    const fresh = images.map((img) => up(img, root));
    chains[0].forEach((_, level) => {
      const done = chains.map((chain) => chain[level] || []);
      const elements = fresh.map((chain) => chain[level]).filter(Boolean);
      if (!elements.length) return;
      const waiting = elements.map((el) => [...el.classList]);
      const shared = (lists, others) => lists[0].filter((name) => lists.every((list) => list.includes(name)) && !others.some((list) => list.includes(name)));
      const gone = shared(waiting, done);
      const added = shared(done, waiting);
      elements.forEach((el) => {
        el.classList.remove(...gone);
        el.classList.add(...added);
      });
    });
  };
  /** Still much smaller than the first chapter: then give it its own size. */
  const grow = (img, { width, margin }) => {
    if (!img.width || img.width >= Math.min(width, img.naturalWidth) / 2) return;
    Object.entries({ width: 'auto', height: 'auto', 'min-width': '0', 'max-width': '100%', 'max-height': 'none', margin }).forEach(([name, value]) => img.style.setProperty(name, value, 'important'));
  };
  const printOf = (root) => words(root).slice(0, 2000) + [...root.querySelectorAll('img')].slice(0, 20).map((img) => lateSource(img) || img.getAttribute('src')).join(' ');

  // ── Our own lines between the chapters, in a shadow root ──
  const line = (box) => {
    const tag = { ul: 'li', ol: 'li', tbody: 'tr', table: 'tbody' }[box.localName] || 'div';
    const host = document.createElement(tag);
    host.dataset.injectorEndless = '';
    let inner = host;
    if (tag === 'tr') {
      inner = host.appendChild(document.createElement('td'));
      inner.colSpan = 100;
    }
    if (tag !== 'tr') host.style.cssText = 'all:initial;display:block;clear:both;float:none;width:100%;flex:0 0 100%;grid-column:1/-1';
    const holder = inner.appendChild(document.createElement('div'));
    const root = holder.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      '.line { box-sizing: border-box; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; margin: 24px 0; padding: 12px 16px; background: #e4e4e1; border: 1.5px solid #0d0d0d; color: #0d0d0d; color-scheme: light; font: 14px/1.45 system-ui, sans-serif; text-align: start; }' +
      'b { flex: 1 1 200px; overflow-wrap: anywhere; } a, button { padding: 6px 12px; border: 0; background: #d4d4cf; color: #0d0d0d; font: 600 13px system-ui, sans-serif; text-decoration: none; cursor: pointer; }' +
      'a:hover, button:hover { background: #c5c5c0; } :focus-visible { outline: 2px solid #0d0d0d; outline-offset: 2px; }',
    );
    root.adoptedStyleSheets = [sheet];
    const write = (text, ...actions) => {
      const row = document.createElement('div');
      row.className = 'line';
      const title = document.createElement('b');
      title.textContent = text;
      row.append(title, ...actions);
      root.replaceChildren(row);
    };
    return { host, write };
  };
  const link = (text, href) => Object.assign(document.createElement('a'), { textContent: text, href });
  const action = (text, run) => Object.assign(document.createElement('button'), { type: 'button', textContent: text, onclick: run });

  // ── Reading on ──
  let box = null;      // where chapters are added
  let selector = '';
  let parts = [];      // { url, title, start }, the first one is the page itself
  let nextUrl = '';
  let tail = null;     // the line at the end: loading, the last page or an error
  let busy = false;
  let halted = false;
  let addedAt = 0;
  let lastPrint = '';
  let current = 0;
  let learned = { chains: [], width: 0, margin: '' }; // how finished pictures look here
  let round = 0;       // goes up when the site opens something else meanwhile

  const look = () => {
    box = settings.content ? document.querySelector(settings.content) : findContent();
    selector = box ? settings.content || selectorOf(box) : '';
    nextUrl = findNext(document, location.href, new Set(parts.map((part) => part.url)));
  };
  const reset = () => {
    round += 1;
    document.querySelectorAll('[data-injector-endless]').forEach((el) => el.remove());
    parts = [{ url: bare(location.href), title: document.title, start: null }];
    tail = null;
    busy = halted = false;
    current = 0;
    look();
  };
  const say = (text, ...actions) => {
    if (!tail?.host.isConnected) {
      tail = line(box);
      box.append(tail.host);
    }
    tail.write(text, ...actions);
  };

  const add = async () => {
    busy = true;
    const mine = round;
    // Pictures have a size now, so this is a better moment to look than at the start.
    if (parts.length === 1) look();
    const url = nextUrl;
    if (!box || !url) {
      busy = false;
      return;
    }
    if (parts.length === 1) {
      lastPrint = printOf(box);
      learned = learn(box);
    }
    say('Loading the next page…');
    try {
      const doc = await load(url);
      if (mine !== round) return;
      const title = doc.title.trim() || url;
      const seen = new Set([...parts.map((part) => part.url), url]);
      const following = findNext(doc, url, seen); // before its parts move to this page
      const { nodes, print } = take(doc, url, selector);
      if (print === lastPrint) throw failure('The website sent the same page again.');
      const start = line(box);
      start.write(title, link('Open alone', url));
      const images = nodes.flatMap((node) => (node.nodeType !== 1 ? [] : node.localName === 'img' ? [node] : [...node.querySelectorAll('img')]));
      const sample = learned;
      if (sample.width) images.filter(lateSource).forEach((img) => img.addEventListener('load', () => grow(img, sample)));
      tail.host.before(start.host, ...nodes);
      parts.push({ url, title, start: start.host, images });
      lastPrint = print;
      nextUrl = following;
      addedAt = performance.now();
      if (nextUrl) {
        tail.host.remove();
        tail = null;
      } else {
        say('That was the last page.');
      }
    } catch (error) {
      if (mine !== round) return;
      if (!error.plain) console.error('[Injector]', error);
      halted = true;
      say((error.plain ? '' : 'Could not add the next page. ') + error.message, link('Open the next page', url), action('Try again', () => {
        halted = false;
        add();
      }));
    } finally {
      if (mine === round) busy = false;
    }
  };

  const follow = () => {
    let at = 0;
    parts.forEach((part, index) => {
      if (part.start && part.start.getBoundingClientRect().top < innerHeight / 2) at = index;
    });
    if (at === current) return;
    current = at;
    if (!settings.address) return;
    try {
      history.replaceState(history.state, '', parts[at].url);
      // A reload opens this chapter alone, where the old position means nothing.
      history.scrollRestoration = at ? 'manual' : 'auto';
      document.title = parts[at].title;
    } catch {}
  };
  const check = () => {
    if (document.hidden || !box) return;
    if (!box.isConnected) {
      if (parts.length === 1) look();
      return;
    }
    follow();
    if (!settings.on || busy || halted || !nextUrl) return;
    // Empty pictures have no height yet. Without this wait, one chapter after the other would load.
    const { images } = parts[parts.length - 1];
    const waited = performance.now() - addedAt;
    if (images && (waited < 1000 || (waited < 20000 && !images.every((img) => img.complete)))) return;
    const end = box.getBoundingClientRect().bottom;
    if (end > 0 && end - innerHeight < settings.ahead * innerHeight) add();
  };

  // ── Pointing at something on the page ──
  const point = (text, accept) => new Promise((done) => {
    const frame = document.createElement('div');
    frame.style.cssText = 'all:initial;position:fixed;z-index:2147483645;pointer-events:none;border:3px solid #ff6b1a;background:rgba(255,107,26,.18);display:none';
    document.documentElement.append(frame);
    const message = toast(text, { seconds: 600 });
    let el = null;
    const under = (event) => event.composedPath().find((node) => node.nodeType === 1);
    const move = (event) => {
      el = accept(under(event));
      frame.style.display = el ? 'block' : 'none';
      if (!el) return;
      const { left, top, width, height } = el.getBoundingClientRect();
      Object.assign(frame.style, { left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px', boxSizing: 'border-box' });
    };
    const finish = (value) => {
      frame.remove();
      message.close();
      ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'auxclick'].forEach((type) => window.removeEventListener(type, hold, true));
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('keydown', key, true);
      done(value);
    };
    // The website must not see this click, or it would follow the link.
    const hold = (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.type !== 'click') return;
      move(event);
      if (el) finish(el);
    };
    const key = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      finish(null);
    };
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'auxclick'].forEach((type) => window.addEventListener(type, hold, true));
    window.addEventListener('pointermove', move, true);
    window.addEventListener('keydown', key, true);
  });

  const open = () => {
    if (parts.length === 1 && !busy) look();
    const { pathname, search } = new URL(nextUrl || location.href);
    const problem = !nextUrl && parts.length === 1
      ? 'No link to a next page found. Point at it, or this is the last one.'
      : !box ? 'The part with the chapter was not found. Point at it.' : '';
    const window_ = panel({
      title: 'Endless reading',
      text: problem || (nextUrl ? 'Next: ' + decode(pathname + search) : 'You have reached the last page.'),
      fields: {
        on: { label: 'Add the next page by itself', value: settings.on },
        address: { label: 'Address bar follows the chapter', value: settings.address, hint: 'A reload or a bookmark then opens the chapter you are at.' },
        ahead: { label: 'Start loading, in screens before the end', type: 'number', min: 0, max: 20, value: settings.ahead },
      },
      buttons: {
        Save: ({ on, address, ahead }) => {
          save({ on, address, ahead: Math.min(20, Math.max(0, ahead ?? START.ahead)), told: true });
          window_.close();
          check();
        },
        'Point at the next link': async () => {
          window_.close();
          const el = await point('Click the link or button to the next page. Esc stops.', (at) => at?.closest('a, button, [onclick], [role="button"]'));
          if (!el) return open();
          if (!targetOf(el, location.href)) {
            open();
            toast('That button has no address of a page on this website, so it cannot be used.', { seconds: 10 });
            return;
          }
          save({ next: { selector: selectorOf(el), label: plain(labelOf(el)) } });
          restart();
        },
        'Point at the chapter': async () => {
          window_.close();
          const el = await point('Click the pictures or the text of the chapter. Esc stops.', (at) => {
            // From one picture or paragraph to the box around all of them.
            let up = at;
            while (up && up !== document.body && (!BOX.test(up.localName) || up.children.length < 2)) up = up.parentElement;
            return up?.closest('[data-injector-endless]') ? null : up;
          });
          if (!el) return open();
          if (parts.length > 1) {
            toast('Reload the page first, then point at the chapter.');
            return;
          }
          save({ content: selectorOf(el) });
          restart();
        },
        ...(settings.next || settings.content ? { 'Find both by itself': () => {
          save({ next: null, content: '' });
          restart();
        } } : {}),
      },
    });
  };
  const decode = (text) => {
    try { return decodeURI(text); } catch { return text; }
  };
  const restart = () => {
    halted = false;
    if (parts.length === 1) look();
    open();
  };

  window.__injectorEndless = (byHand) => {
    if (byHand) open();
    else if (!parts.some((part) => part.url === bare(location.href))) reset();
  };
  try { history.scrollRestoration = 'auto'; } catch {}
  reset();
  setInterval(check, 400);
  if (manual) open();
  else if (settings.on && !settings.told && box && nextUrl) {
    save({ told: true });
    toast('The next page will be added at the end of this one.', { button: 'Settings', run: open, seconds: 8 });
  }
})();`,
  },

  translateSideBySide: {
    name: "Translate Side by Side",
    description:
      "Puts a translation under every paragraph, so you can read both. Chrome translates on your own computer, and the text is sent nowhere. Needs Chrome 138 or newer.",
    category: "Automation",
    version: 1,
    verified: true,
    code: `(function translateSideBySide() {
  'use strict';

  // The language you read, for example 'vi', 'en' or 'ja'. Empty: the language of your browser.
  const MY_LANGUAGE = '';

  // Injector runs scripts again when an app changes page; set up only once.
  const manual = typeof injectorRun !== 'undefined' && injectorRun.manual;
  if (window.__injectorTranslate) {
    if (manual) window.__injectorTranslate();
    return;
  }
  const { panel, toast } = Injector.ui;

  // The languages Chrome can translate. zh is simplified, zh-Hant traditional Chinese.
  const LANGUAGES = 'ar bg bn cs da de el en es fi fr he hi hr hu id it ja kn ko lt mr nl no pl pt ro ru sk sl sv ta te th tr uk vi zh zh-Hant'.split(' ');
  const nameOf = (() => {
    const names = new Intl.DisplayNames(['en'], { type: 'language' });
    return (code) => names.of(code);
  })();
  const known = (tag) => {
    const text = String(tag || '');
    if (/^zh\\b.*(hant|tw|hk|mo)/i.test(text)) return 'zh-Hant';
    const base = text.toLowerCase().split(/[-_]/)[0];
    return LANGUAGES.includes(base) ? base : base === 'nb' || base === 'nn' ? 'no' : '';
  };

  const STORE = 'injector-translate';
  let settings = { from: 'auto', to: known(MY_LANGUAGE) || known(navigator.language) || 'en', always: false };
  try { settings = { ...settings, ...JSON.parse(localStorage.getItem(STORE)) }; } catch (e) {}

  // ── Which language is this? ──
  const byLetters = (text) => {
    const count = (letters) => (text.match(letters) || []).length;
    const enough = Math.max(1, count(/\\p{L}/gu) * 0.2);
    if (count(/[\\u3040-\\u30ff]/g) >= enough) return 'ja';
    if (count(/[\\uac00-\\ud7af]/g) >= enough) return 'ko';
    if (count(/\\p{Script=Han}/gu) >= enough) return 'zh';
    if (count(/\\p{Script=Thai}/gu) >= enough) return 'th';
    if (count(/[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/gi) >= Math.max(1, count(/\\p{L}/gu) * 0.06)) return 'vi';
    return '';
  };
  const guess = async (text) => {
    try {
      if ('LanguageDetector' in self && (await LanguageDetector.availability()) !== 'unavailable') {
        const detector = await LanguageDetector.create();
        const [best] = await detector.detect(text);
        detector.destroy?.();
        if (best?.confidence > 0.5 && known(best.detectedLanguage)) return known(best.detectedLanguage);
      }
    } catch (e) {} // not on this computer
    return byLetters(text) || known(document.documentElement.lang) || 'en';
  };

  // ── Finding the text: one piece for each paragraph or line ──
  const MARK = 'injector-translation';
  const SKIP = 'script, style, noscript, template, textarea, select, button, input, pre, svg, math, canvas, iframe, object, video, audio, nav, [role="navigation"], [role="button"], [contenteditable=""], [contenteditable="true"], .notranslate, [translate="no"], [aria-hidden="true"], [id^="injector-"]';
  const BREAKS = 'br, p, div, li, table, section, article';
  let seen = new WeakSet();
  let waiting = [];
  const textOf = (nodes) => nodes.map((node) => node.data).join('').replace(/\\s+/g, ' ').trim();
  const worth = (nodes, text) => {
    if (!/\\p{L}{2}|\\p{Script=Han}/u.test(text)) return false;
    if (byLetters(text) === settings.to.split('-')[0]) return false;
    // A short link is a menu or a button, not something to read.
    const link = nodes[0].parentElement.closest('a');
    if (!link || !nodes.every((node) => !node.data.trim() || link.contains(node))) return true;
    return Boolean(link.closest('h1, h2, h3, h4')) || text.split(' ').length > 3 || (text.match(/\\p{Script=Han}|[\\u3040-\\u30ff\\uac00-\\ud7af]/gu) || []).length > 7;
  };
  const walk = (block) => {
    let nodes = [];
    const flush = () => {
      const run = nodes;
      nodes = [];
      while (run.length && !run[run.length - 1].data.trim()) run.pop();
      while (run.length && !run[0].data.trim()) run.shift();
      if (!run.length || seen.has(run[0])) return;
      run.forEach((node) => seen.add(node));
      const text = textOf(run);
      if (worth(run, text)) waiting.push({ first: run[0], last: run[run.length - 1], block, text });
    };
    const visit = (parent) => {
      for (const child of parent.childNodes) {
        if (child.nodeType === 3) nodes.push(child);
        if (child.nodeType !== 1 || child.classList.contains(MARK)) continue;
        if (child.localName === 'br') flush();
        else if (child.matches(SKIP)) flush();
        else {
          const { display } = getComputedStyle(child);
          if (display === 'none') continue;
          if (display.startsWith('inline') || display === 'contents') visit(child);
          else {
            flush();
            walk(child);
          }
        }
      }
    };
    visit(block);
    flush();
  };
  const scan = (el) => {
    if (el.isConnected && !el.closest(SKIP) && !el.closest('.' + MARK)) walk(el);
  };

  // ── Translating what is on the screen, and a little further ──
  let translator = null;
  let turn = 0; // goes up when you switch it off or choose another language
  const near = ({ first }) => {
    const range = document.createRange();
    range.selectNodeContents(first);
    const box = range.getBoundingClientRect();
    return (box.width || box.height) && box.bottom > -innerHeight * 0.5 && box.top < innerHeight * 2;
  };
  const show = ({ last, block }, text) => {
    // Behind the whole link or bold word, not inside it.
    let end = last;
    while (end.parentElement && end.parentElement !== block && !end.parentElement.querySelector(BREAKS)) end = end.parentElement;
    const line = document.createElement('span');
    line.className = MARK + ' notranslate';
    line.lang = settings.to;
    line.dir = 'auto';
    line.style.cssText = 'display:block;margin:.15em 0 .5em;opacity:.78;white-space:normal';
    line.textContent = text;
    end.after(line);
  };
  let busy = false;
  const work = async () => {
    if (busy || !translator) return;
    busy = true;
    const mine = turn;
    try {
      while (mine === turn) {
        waiting = waiting.filter(({ first, last }) => first.isConnected && last.isConnected);
        const batch = waiting.filter(near).slice(0, 10);
        if (!batch.length) break;
        const taken = new Set(batch);
        waiting = waiting.filter((piece) => !taken.has(piece));
        const done = [];
        for (const piece of batch) {
          try {
            done.push([piece, await translator.translate(piece.text)]);
          } catch (error) {
            console.warn('[Injector] Translate:', error);
          }
          if (mine !== turn) return;
        }
        // All at once, so that the page moves once and not ten times.
        done.forEach(([piece, text]) => {
          if (piece.last.isConnected && text && text.trim() !== piece.text) show(piece, text);
        });
      }
    } finally {
      busy = false;
      if (mine !== turn) work();
    }
  };

  // Chapters and comments that arrive later.
  let added = new Set();
  let timer = 0;
  const watcher = new MutationObserver((changes) => {
    changes.forEach((change) => change.addedNodes.forEach((node) => {
      if (node.nodeType === 1 ? !node.classList.contains(MARK) : node.nodeType === 3 && node.data.trim()) added.add(change.target);
    }));
    if (!added.size || timer) return;
    timer = setTimeout(() => {
      timer = 0;
      const fresh = [...added];
      added = new Set();
      fresh.filter((el) => el.nodeType === 1 && !fresh.some((other) => other !== el && other.contains(el))).forEach(scan);
      work();
    }, 400);
  });

  const stop = () => {
    turn++;
    watcher.disconnect();
    clearTimeout(timer);
    timer = 0;
    added = new Set();
    waiting = [];
    seen = new WeakSet();
    translator?.destroy?.();
    translator = null;
    document.querySelectorAll('.' + MARK).forEach((el) => el.remove());
  };

  const start = async () => {
    stop();
    const mine = turn;
    if (!('Translator' in self)) {
      throw new Error(isSecureContext ? 'This needs Chrome 138 or newer on a computer.' : 'Chrome only translates on pages that start with https.');
    }
    walk(document.body);
    if (!waiting.length) {
      const read = document.body.innerText.trim();
      if (read && byLetters(read.slice(0, 3000)) === settings.to.split('-')[0]) throw new Error('This page is already in ' + nameOf(settings.to) + '.');
    }
    const from = settings.from === 'auto' ? await guess(waiting.slice(0, 40).map((piece) => piece.text).join('\\n').slice(0, 3000)) : settings.from;
    if (from === settings.to) throw new Error('This page is already in ' + nameOf(from) + '. If not, choose its language.');
    const pair = { sourceLanguage: from, targetLanguage: settings.to };
    const names = nameOf(from) + ' to ' + nameOf(settings.to);
    if ((await Translator.availability(pair)) === 'unavailable') throw new Error('Chrome cannot translate ' + names + ' on this computer.');
    let loading = null;
    let made;
    try {
      made = await Translator.create({
        ...pair,
        monitor: (watch) => watch.addEventListener('downloadprogress', ({ loaded }) => {
          if (loaded < 1 && !loading) loading = toast('Getting ' + names + ' for Chrome. Only the first time.', { seconds: 120 });
        }),
      });
    } finally {
      loading?.close();
    }
    if (mine !== turn) return made.destroy?.();
    translator = made;
    watcher.observe(document.body, { childList: true, subtree: true });
    work();
  };

  // ── Window ──
  const list = LANGUAGES.map((code) => [code, nameOf(code)]).sort((a, b) => a[1].localeCompare(b[1]));
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch (e) {} };
  const open = () => panel({
    title: 'Translate side by side',
    text: 'Puts the translation under each paragraph. Chrome translates on this computer, so the text is sent nowhere.',
    fields: {
      from: { label: 'The page is in', type: 'select', options: [['auto', 'Find out by itself'], ...list], value: settings.from },
      to: { label: 'Translate to', type: 'select', options: list, value: settings.to },
      always: { label: 'Always translate this website', type: 'checkbox', value: settings.always },
    },
    buttons: {
      Translate: async (values, window) => {
        settings = values;
        save();
        window.say('One moment…');
        await start();
        window.close();
      },
      'Remove translation': (values, window) => {
        settings = { ...values, always: false };
        save();
        stop();
        window.close();
      },
    },
  });

  window.__injectorTranslate = open;
  let still = 0;
  window.addEventListener('scroll', () => {
    if (!translator || still) return;
    still = setTimeout(() => { still = 0; work(); }, 150);
  }, { passive: true, capture: true });
  if (manual) open();
  else if (settings.always) {
    start().catch((error) => {
      // Chrome wants a click before it downloads a language.
      if (error.name === 'NotAllowedError') toast('Translate this page?', { button: 'Translate', run: start, seconds: 15 });
      else if (!/already in/.test(error.message)) console.warn('[Injector] Translate:', error);
    });
  }
})();`,
  },

  blockNewWindows: {
    name: "Block New Windows & Tabs",
    description:
      "Stops pages from opening new tabs and windows. Links open in the current tab. Pop-ups to other sites are blocked, with a notice where you can open or allow them. Turn on “Allow User Scripts” in Settings, or some pop-ups still get through.",
    category: "Cleanup",
    version: 3,
    // Ads keep the real window.open for later, and many sit in a frame.
    runAt: "start",
    allFrames: true,
    code: `(function blockNewWindows() {
  'use strict';

  // Sites that may always open windows here, for example 'accounts.google.com'.
  // "Always allow" in the notice adds to this list for the current website.
  const ALLOW = [];

  // Injector runs scripts again when an app changes page; set up only once.
  if (window.__injectorBlockNewWindows) return;
  window.__injectorBlockNewWindows = true;

  const STORE = 'injector-popups-allowed';
  const allowed = new Set(ALLOW);
  try { JSON.parse(localStorage.getItem(STORE) || '[]').forEach((host) => allowed.add(host)); } catch (e) {}

  const nativeOpen = window.open.bind(window);
  const parse = (url, base) => { try { return new URL(String(url), base || document.baseURI); } catch (e) { return null; } };
  const isAllowed = (url) => Boolean(url) && allowed.has(url.host || location.host);
  const inFrame = window !== window.top;
  // An ad frame opens its own address too, so in a frame of another site nothing counts as yours.
  let foreign = false;
  try { foreign = window.top.location.origin !== location.origin; } catch (e) { foreign = true; }
  const sameSite = (url) => !foreign && url.origin === location.origin;
  const clicked = () => !navigator.userActivation || navigator.userActivation.isActive;
  // Until when this tab may not go to another site: see "The tab itself".
  let guardUntil = 0;

  // ── What happens instead of a new window ──
  // Same site: open it in this tab, if you clicked. Another site: block it and
  // say so. Loading it here instead would only swap your page for the ad.
  const instead = (url) => {
    if (!url || !/^(https?|blob|mailto|tel):$/.test(url.protocol)) return;
    if (/^(mailto|tel):$/.test(url.protocol)) {
      if (clicked()) location.href = url.href;
    } else if (!sameSite(url)) notice(url);
    else if (url.href.split('#')[0] === location.href.split('#')[0]) return; // a pop-under opens the page itself again
    else if (url.pathname === location.pathname) notice(url); // or itself with the ad's address added
    else if (clicked()) location.href = url.href;
    else notice(url);
  };

  // Stands in for a window opened empty, whose address the site sets afterwards.
  const standIn = () => {
    const go = (url) => {
      const target = parse(url);
      if (isAllowed(target)) nativeOpen(target.href);
      else instead(target);
    };
    const place = { assign: go, replace: go, get href() { return 'about:blank'; }, set href(url) { go(url); }, toString: () => 'about:blank' };
    const page = document.implementation.createHTMLDocument('');
    const nothing = () => {};
    return {
      closed: false, opener: window, focus: nothing, blur: nothing, postMessage: nothing, print: nothing,
      addEventListener: nothing, removeEventListener: nothing,
      close() { this.closed = true; },
      get location() { return place; },
      set location(url) { go(url); },
      // The site wants to write its own page there, such as a print view.
      get document() { notice(new URL(location.origin)); return page; },
    };
  };

  const frameNamed = (name) => [...document.querySelectorAll('iframe[name], frame[name]')].some((frame) => frame.name === name);
  /** Does this target name lead to a new tab? */
  const isNew = (target) => {
    const name = String(target || '');
    return Boolean(name) && !/^_(self|top|parent)$/i.test(name) && name !== window.name && !frameNamed(name);
  };

  // ── window.open, here and in frames of the same site ──
  const lock = (w) => {
    try {
      if (!w) return;
      if (w !== window && !w.__injectorBlockNewWindows) watch(w);
      if (w.__injectorOpenLocked) return;
      const original = w.open;
      const open = function (url, name, ...rest) {
        const raw = url === undefined || url === null ? '' : String(url);
        const target = raw && raw !== 'about:blank' ? parse(raw, w.document.baseURI) : null;
        if (name && !isNew(name)) return original.call(w, url, name, ...rest);
        if (isAllowed(target || new URL(location.origin))) return original.call(w, url, name, ...rest);
        guardUntil = Date.now() + 1000;
        if (!raw || raw === 'about:blank') return standIn();
        instead(target);
        return null;
      };
      // A setter that does nothing, so a site that assigns window.open does not crash.
      Object.defineProperty(w, 'open', { configurable: false, enumerable: true, get: () => open, set() {} });
      Object.defineProperty(w, '__injectorOpenLocked', { value: true });
      const write = w.Document.prototype.open;
      w.Document.prototype.open = function (...args) {
        return args.length > 2 ? open(...args) : write.apply(this, args);
      };
      lockElements(w);
    } catch (e) {} // a frame of another site
  };
  // Every frame has its own copy of these, and works on links of the page too.
  const lockElements = (w) => {
    const forms = w.HTMLFormElement.prototype;
    const { submit, requestSubmit } = forms;
    forms.submit = function () {
      if (!formHandled(this)) submit.call(this);
    };
    forms.requestSubmit = function (...args) {
      if (!formHandled(this, args[0])) requestSubmit.apply(this, args);
    };
    const { click } = w.HTMLElement.prototype;
    w.HTMLElement.prototype.click = function () {
      if (!handled(this)) click.call(this);
    };
    const { dispatchEvent } = w.EventTarget.prototype;
    w.EventTarget.prototype.dispatchEvent = function (event) {
      if (event?.type === 'click' && 'button' in event && handled(this, event)) return false;
      return dispatchEvent.call(this, event);
    };
    // A click inside a closed shadow root does not say which link it was on.
    const { attachShadow } = w.Element.prototype;
    w.Element.prototype.attachShadow = function (options) {
      const shadow = attachShadow.call(this, options);
      if (shadow.mode === 'closed') CLICKS.forEach((type) => shadow.addEventListener(type, onClick, true));
      return shadow;
    };
    // An empty frame has a fresh window.open, which ads like to borrow.
    const frame = Object.getOwnPropertyDescriptor(w.HTMLIFrameElement.prototype, 'contentWindow');
    Object.defineProperty(w.HTMLIFrameElement.prototype, 'contentWindow', {
      ...frame,
      get() {
        const inner = frame.get.call(this);
        lock(inner);
        return inner;
      },
    });
  };
  const CLICKS = ['pointerdown', 'mousedown', 'click'];
  const onLoad = (event) => {
    if (event.target?.localName === 'iframe') lock(event.target.contentWindow);
  };
  // Adding the same listener twice does nothing, and a frame that writes its page loses them.
  const watch = (w) => {
    CLICKS.forEach((type) => w.addEventListener(type, onClick, true));
    w.addEventListener('submit', onSubmit, true);
    w.document.addEventListener('load', onLoad, true);
    lockFrames(w.document);
  };
  const lockFrames = (root) => root.querySelectorAll('iframe').forEach(lockFrame);
  const lockFrame = (el) => {
    calm(el);
    lock(el.contentWindow);
  };
  // No script can run inside a frame without an address of its own, so Chrome
  // has to keep it from opening windows.
  const calm = (el) => {
    const written = el.hasAttribute('srcdoc');
    const src = el.getAttribute('src') || '';
    const rules = el.getAttribute('sandbox');
    if (rules === null) {
      if (written || !/^\\s*data:/i.test(src)) return;
      el.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals allow-downloads allow-pointer-lock allow-presentation');
    } else {
      if (!/allow-popups/i.test(rules) || /allow-same-origin/i.test(rules) || !(written || /^\\s*(data|blob):/i.test(src))) return;
      el.setAttribute('sandbox', rules.replace(/allow-popups[a-z-]*/gi, ' ').trim());
    }
    // The rules count from the next load, so put it in again.
    el.replaceWith(el);
  };
  lock(window);
  document.addEventListener('load', onLoad, true);

  // ── The tab itself ──
  // A pop-under opens your page in a new tab and turns this one into the ad. So
  // right after a pop-up, the page may not take this tab to another site.
  window.navigation?.addEventListener('navigate', (event) => {
    if (Date.now() > guardUntil || !event.cancelable || event.downloadRequest !== null) return;
    const target = parse(event.destination.url);
    if (!target || !/^https?:$/.test(target.protocol) || target.origin === location.origin || isAllowed(target)) return;
    event.preventDefault();
    notice(target, Boolean(event.formData));
  });

  // ── Links and forms ──
  const LINKS = 'a, area';
  const baseTarget = (el) => el.ownerDocument.querySelector('base[target]')?.getAttribute('target');
  const opensNew = (el, own) => isNew(own || el.getAttribute('target') || baseTarget(el));
  const keepHere = (el) => {
    if (el.getAttribute('target') !== '_self') el.setAttribute('target', '_self');
  };
  const linkAddress = (link) => {
    const raw = link.getAttribute('href') ?? link.getAttribute('xlink:href');
    return raw === null ? null : parse(raw, link.baseURI);
  };

  // Your own click: the link opens in this tab. Ctrl+click and middle click
  // still open a tab, because you asked for one.
  let current = null;
  /** A big link you cannot see, laid over the page to catch your click. */
  const isTrap = (link) => {
    const box = link.getBoundingClientRect();
    if (box.width * box.height < innerWidth * innerHeight * 0.3) return false;
    for (let el = link; el; el = el.parentElement) if (Number(getComputedStyle(el).opacity) < 0.1) return true;
    return !link.textContent.trim() && !link.querySelector('img, svg, video, picture, canvas') && getComputedStyle(link).backgroundImage === 'none';
  };
  const onClick = (event) => {
    current = event.composedPath().find((el) => el.matches?.(LINKS)) || null;
    const target = current && linkAddress(current);
    const asked = event.ctrlKey || event.metaKey || event.shiftKey;
    // In a frame there is no "this tab" to open another site in.
    if (target && !asked && /^https?:$/.test(target.protocol) && !sameSite(target) && !isAllowed(target)
      && (isTrap(current) || ((inFrame || current.ownerDocument !== document) && opensNew(current)))) {
      if (event.type === 'click') {
        event.preventDefault();
        event.stopImmediatePropagation();
        notice(target);
      }
      current = null;
      return;
    }
    if (current && opensNew(current)) keepHere(current);
  };
  CLICKS.forEach((type) => window.addEventListener(type, onClick, true));

  const onSubmit = (event) => {
    const form = event.composedPath()[0];
    const button = event.submitter;
    if (button?.hasAttribute('formtarget') && opensNew(form, button.getAttribute('formtarget'))) button.setAttribute('formtarget', '_self');
    if (opensNew(form)) keepHere(form);
  };
  window.addEventListener('submit', onSubmit, true);

  // A form sent by a script. True when it may not go on.
  const formHandled = (form, button) => {
    if (!opensNew(form, button?.getAttribute('formtarget'))) return false;
    const target = parse(button?.getAttribute('formaction') || form.getAttribute('action') || location.href, form.baseURI);
    if (isAllowed(target)) return false;
    if (target && !sameSite(target)) {
      notice(target, String(form.method).toLowerCase() === 'post');
      return true;
    }
    if (!clicked()) return true;
    keepHere(form);
    return false;
  };

  // A click made by a script counts as a pop-up. True when it was handled here.
  const handled = (el, event) => {
    const link = el?.nodeType === 1 ? el.closest(LINKS) : null;
    if (!link || link.hasAttribute('download')) return false;
    const forced = event && (event.ctrlKey || event.metaKey || event.shiftKey || event.button === 1);
    if (!forced && !opensNew(link)) return false;
    const target = linkAddress(link);
    if (!target || isAllowed(target)) return false;
    if (!forced && sameSite(target)) {
      keepHere(link);
      return false;
    }
    instead(target);
    return true;
  };

  // New frames, and a target that is put back while you click.
  new MutationObserver((changes) => {
    changes.forEach((change) => {
      if (change.type === 'attributes') {
        if (change.target.localName === 'iframe') calm(change.target);
        else if (change.target === current && opensNew(current)) keepHere(current);
        return;
      }
      change.addedNodes.forEach((node) => {
        if (node.localName === 'iframe') lockFrame(node);
        else if (node.nodeType === 1) lockFrames(node);
      });
    });
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['target', 'src', 'srcdoc', 'sandbox'] });
  lockFrames(document);

  // ── A small notice, with a way through ──
  let blocked = 0;
  let timer = 0;
  const host = document.createElement('div');
  host.id = 'injector-blocked-notice';
  host.style.cssText = 'all:initial;position:fixed;left:16px;bottom:16px;z-index:2147483646';
  const root = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(\`
    div { box-sizing: border-box; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; max-width: calc(100vw - 32px); padding: 10px 10px 10px 14px; border: 1.5px solid #0d0d0d; background: #e4e4e1; color: #0d0d0d; font: 14px/1.4 system-ui, sans-serif; }
    span { margin-right: 6px; overflow-wrap: anywhere; }
    button { min-height: 34px; padding: 0 12px; border: 0; border-radius: 0; background: #cfcfca; color: #0d0d0d; font: 600 14px system-ui, sans-serif; cursor: pointer; }
    button:hover { background: #bdbdb7; }
    button:focus-visible { outline: 2px solid #0d0d0d; outline-offset: 2px; }
  \`);
  root.adoptedStyleSheets = [sheet];
  const close = () => host.remove();
  const closeLater = () => {
    clearTimeout(timer);
    timer = setTimeout(close, 8000);
  };
  host.addEventListener('pointerenter', () => clearTimeout(timer));
  host.addEventListener('pointerleave', closeLater);

  // An ad frame is too small for the notice, so the page around it shows it.
  const MESSAGE = 'injector-popup-blocked';
  const allow = (name) => {
    allowed.add(name);
    try { localStorage.setItem(STORE, JSON.stringify([...allowed])); } catch (e) {}
  };
  window.addEventListener('message', (event) => {
    const data = event.data?.[MESSAGE];
    if (!data) return;
    event.stopImmediatePropagation();
    if (inFrame) {
      if (event.source === window.top && typeof data.allow === 'string') allow(data.allow);
      return;
    }
    const url = parse(data.url);
    if (url && /^https?:$/.test(url.protocol)) notice(url, Boolean(data.noOpen), event.source);
  }, true);

  function notice(url, noOpen, from) {
    if (inFrame) {
      window.top.postMessage({ [MESSAGE]: { url: url.href, noOpen: Boolean(noOpen) } }, '*');
      return;
    }
    blocked++;
    const name = url.host || location.host;
    const text = document.createElement('span');
    text.setAttribute('role', 'status');
    text.textContent = (blocked > 1 ? blocked + ' pop-ups blocked. Last: ' : 'Pop-up blocked: ') + name;
    const button = (label, action) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.textContent = label;
      // Only your click counts, not one the site makes.
      el.onclick = (event) => { if (event.isTrusted) action(); };
      return el;
    };
    const box = document.createElement('div');
    box.append(text);
    if (!noOpen && url.href !== location.origin + '/') {
      box.append(button('Open', () => { nativeOpen(url.href, '_blank', 'noopener'); close(); }));
    }
    box.append(button('Always allow', () => {
      allow(name);
      from?.postMessage({ [MESSAGE]: { allow: name } }, '*');
      text.textContent = name + ' is allowed. Click again on the page.';
      box.replaceChildren(text);
      closeLater();
    }));
    const x = button('×', close);
    x.setAttribute('aria-label', 'Close');
    box.append(x);
    root.replaceChildren(box);
    (document.body || document.documentElement).append(host);
    closeLater();
  }
})();`,
  },

  blockRequests: {
    name: "Block Requests",
    description:
      "Stops a website from loading ad and tracking scripts at all. Shows which other websites the page loads code from; tick the ones you don’t want.",
    category: "Cleanup",
    version: 1,
    verified: true,
    runAt: "start",
    code: `(async () => {
  // Never load these, on every website this script runs on. For example
  // ['ads.example.com', 'example.com/banners/']. You can also choose on the page.
  const BLOCK = [];

  const { panel, toast } = Injector.ui;
  const rules = Injector.chrome.declarativeNetRequest;
  const site = location.hostname.replace(/^www[.]/, '');
  const KEY = 'site ' + site;
  const under = (name, domain) => name === domain || name.endsWith('.' + domain);

  // ── From a line of text to a rule for Chrome ──
  const clean = (line) => {
    const text = line.trim().replace(/^[a-z]+:[/][/]/i, '').replace(/^([*]?[.]|www[.])/i, '');
    if (!text) return null;
    const cut = text.search(/[/?#]/);
    const path = cut < 0 ? '' : text.slice(cut);
    let url;
    try {
      url = new URL('http://' + (cut < 0 ? text : text.slice(0, cut)));
    } catch {}
    // Chrome accepts spaces and the like in a name, but no website has them.
    if (!url || !/^[a-z0-9._-]+$/.test(url.hostname)) throw new Error('Not an address: ' + line.trim());
    // A port only counts together with a path: a name alone covers every port.
    return path && path !== '/' ? url.host + path : url.hostname;
  };
  const tidy = (lines) => [...new Set(lines.map(clean).filter(Boolean))];
  // The same line always gets the same number, so two tabs never add it twice.
  const idOf = (entry) => {
    let hash = 5381;
    for (const ch of site + ' ' + entry) hash = ((hash * 33) ^ ch.codePointAt(0)) >>> 0;
    return (hash % 2147483646) + 1;
  };
  const ruleOf = (entry) => ({
    id: idOf(entry),
    action: { type: 'block' },
    condition: {
      initiatorDomains: [site], // only what this website asks for
      ...(/[/?#]/.test(entry) ? { urlFilter: '||' + entry } : { requestDomains: [entry] }),
    },
  });

  // ── Settings ──
  const load = async () => ({ on: true, list: [], ids: [], ...(await Injector.store.get(KEY)) });
  /** Makes Chrome's rules match the settings. True when some were missing. */
  const apply = async (state) => {
    const wanted = state.on ? tidy([...BLOCK, ...state.list]).map(ruleOf) : [];
    const ids = wanted.map((rule) => rule.id);
    const there = new Set((await rules.getDynamicRules()).map((rule) => rule.id));
    const old = state.ids.filter((id) => there.has(id) && !ids.includes(id));
    const missing = wanted.filter((rule) => !there.has(rule.id));
    if (old.length || missing.length) await rules.updateDynamicRules({ removeRuleIds: [...old, ...missing.map((rule) => rule.id)], addRules: missing });
    if (String(ids) !== String(state.ids)) await Injector.store.set(KEY, { ...state, ids });
    return missing.length > 0;
  };

  // ── Whose scripts and frames does this page load? ──
  const seen = () => {
    const found = new Map();
    const add = (url, what) => {
      try {
        const { protocol, hostname } = new URL(url, location.href);
        if (!/^https?:$/.test(protocol) || under(hostname, site)) return;
        found.set(hostname, (found.get(hostname) || new Set()).add(what));
      } catch {}
    };
    performance.getEntriesByType('resource').forEach((entry) => {
      if (entry.initiatorType === 'script') add(entry.name, 'script');
      if (entry.initiatorType === 'iframe') add(entry.name, 'frame');
    });
    document.querySelectorAll('script[src]').forEach((el) => add(el.src, 'script'));
    document.querySelectorAll('iframe[src]').forEach((el) => add(el.src, 'frame'));
    return found;
  };

  const open = async () => {
    const state = await load();
    const found = seen();
    // Blocked ones stay on the list, so that you can untick them.
    const hosts = [...new Set([...state.list.filter((entry) => !/[/?#]/.test(entry)), ...found.keys()])].sort();
    const fields = { on: { label: 'Block on this website', value: state.on } };
    hosts.forEach((host) => {
      fields['host ' + host] = { label: host, value: state.list.includes(host), hint: found.has(host) ? 'Loads a ' + [...found.get(host)].join(' and a ') : 'Not on this page now' };
    });
    fields.more = {
      type: 'textarea', label: 'Other addresses, one on each line', placeholder: 'ads.example.com',
      value: state.list.filter((entry) => !hosts.includes(entry)).join('\\n'),
    };
    panel({
      title: 'Block requests',
      text: hosts.length
        ? 'Other websites whose code this page loads. Tick the ones it should not load. If something stops working, untick them again.'
        : 'This page loads no code from other websites right now.',
      fields,
      buttons: {
        'Save and reload': async (values) => {
          const list = tidy([...hosts.filter((host) => values['host ' + host]), ...values.more.split('\\n')]);
          const next = { ...state, on: values.on, list };
          await apply(next);
          await Injector.store.set(KEY, { ...(await load()), on: next.on, list });
          location.reload();
        },
      },
    });
  };

  try {
    if (injectorRun.manual) return await open();
    const first = (await Injector.store.get(KEY)) === undefined;
    const late = await apply(await load());
    const ready = new Promise((done) => {
      if (document.readyState === 'complete') done();
      else window.addEventListener('load', done, { once: true });
    });
    if (first && !BLOCK.length) {
      // Give adverts a moment to load, so that they are on the list.
      await Injector.store.set(KEY, { on: true, list: [], ids: [] });
      await ready;
      setTimeout(open, 1500);
    } else if (late) {
      await ready;
      toast('Blocking is on. Reload if this page still shows something.', { button: 'Reload', run: () => location.reload() });
    }
  } catch (error) {
    console.error(error);
    toast('Block requests: ' + error.message, { seconds: 10 });
  }
})();`,
  },

  copyAnything: {
    name: "Copy Anything",
    description:
      "Select, copy and right-click on websites that forbid it. You get exactly what you selected, without a “Source: …” line added to it.",
    category: "Cleanup",
    version: 1,
    verified: true,
    runAt: "start",
    allFrames: true,
    code: `(function copyAnything() {
  'use strict';

  // Turn off what a website needs for itself, for example its own right-click menu.
  const SELECT = true; // select text everywhere
  const COPY = true;   // copy exactly what you selected, without an added "Source: …"
  const MENU = true;   // the right-click menu of Chrome
  const KEYS = true;   // Ctrl+C, Ctrl+A, Ctrl+U, F12 and the like
  const PASTE = true;  // paste into password and e-mail fields

  const manual = typeof injectorRun !== 'undefined' && injectorRun.manual;
  // Run in the popup: the text of the page in a window, for when all else fails.
  const showText = () => {
    if (window !== window.top) return;
    const chosen = String(getSelection());
    const { panel } = Injector.ui;
    panel({
      title: 'Text of this page',
      text: chosen.trim() ? 'This is what you selected.' : 'Select what you need here, or copy it all.',
      fields: { text: { type: 'textarea', label: 'Text', value: chosen.trim() ? chosen : document.body.innerText } },
      buttons: {
        'Copy all': async ({ text }, form) => {
          await navigator.clipboard.writeText(text);
          form.say('Copied.');
        },
      },
    });
  };
  if (window.__injectorCopy) {
    if (manual) showText();
    return;
  }
  window.__injectorCopy = true;

  const EDITOR = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]';
  const elementOf = (event) => event.composedPath().find((node) => node.nodeType === 1);
  const inEditor = (event) => document.designMode === 'on' || event.composedPath().some((node) => node.nodeType === 1 && node.matches(EDITOR));
  const selection = () => window.getSelection();
  const hasSelection = () => Boolean(selection() && !selection().isCollapsed);

  /** The website still hears about it, but cannot forbid it. */
  const allow = (event) => {
    Object.defineProperty(event, 'preventDefault', { value: () => {} });
    Object.defineProperty(event, 'returnValue', { get: () => true, set: () => {} });
    // "return false" forbids it too. Handlers that do nothing else can go.
    const name = 'on' + event.type;
    event.composedPath().forEach((node) => {
      const code = typeof node[name] === 'function' ? String(node[name]) : '';
      if (code && code.length < 300 && /(return|=>) *(false|!1)/.test(code)) node[name] = null;
    });
  };
  const listen = (type, run) => window.addEventListener(type, (event) => event.isTrusted && run(event), true);

  // ── Selecting ──
  if (SELECT) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('* { -webkit-user-select: text !important; user-select: text !important; }' +
      'button, [role="button"], [role="slider"], [draggable="true"], summary, svg, canvas, video { -webkit-user-select: auto !important; user-select: auto !important; }');
    const visible = new CSSStyleSheet();
    visible.replaceSync('::selection { background: Highlight !important; color: HighlightText !important; }');
    const add = (root, one) => {
      if (!root.adoptedStyleSheets.includes(one)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, one];
    };
    add(document, sheet);
    const hasText = (el) => [...el.childNodes].some((node) => node.nodeType === 3 && node.data.trim());

    listen('selectstart', (event) => { if (!inEditor(event)) event.stopImmediatePropagation(); });
    listen('mousedown', (event) => {
      const el = elementOf(event);
      if (event.button !== 0 || !el || inEditor(event)) return;
      event.composedPath().forEach((node) => {
        // Inside a component, and where the element itself says no.
        if (node instanceof ShadowRoot) add(node, sheet);
        if (node.nodeType === 1 && node.style && node.style.getPropertyPriority('user-select')) node.style.setProperty('user-select', 'text', 'important');
      });
      // Only on text: sliders, maps and players need their own way of dragging.
      if (!hasText(el) || el.closest('button, [role="button"], [role="slider"], [draggable="true"]')) return;
      const colour = getComputedStyle(el, '::selection').backgroundColor;
      if (/^rgba[(].*, 0[)]$|transparent/.test(colour)) add(el.getRootNode(), visible);
      allow(event);
    });

    // Some websites take the selection away again. Clearing it to select something
    // else is fine, so look once their code has finished.
    let siteCopied = false;
    ['removeAllRanges', 'empty'].forEach((name) => {
      const real = Selection.prototype[name];
      Selection.prototype[name] = function () {
        const { anchorNode, anchorOffset, focusNode, focusOffset, isCollapsed } = this;
        const active = document.activeElement;
        real.call(this);
        if (isCollapsed || !anchorNode || active?.matches(EDITOR)) return;
        queueMicrotask(() => {
          if (siteCopied || this.rangeCount || !anchorNode.isConnected || !focusNode.isConnected) return;
          try { this.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset); } catch {}
        });
      };
    });
    const command = Document.prototype.execCommand;
    Document.prototype.execCommand = function (...args) {
      siteCopied = true;
      queueMicrotask(() => { siteCopied = false; });
      return command.apply(this, args);
    };
  }

  // ── Copying ──
  if (COPY) {
    let bySite = false; // its own Copy button, which should work as it was made
    const command = Document.prototype.execCommand;
    Document.prototype.execCommand = function (...args) {
      const before = bySite;
      bySite = true;
      try { return command.apply(this, args); } finally { bySite = before; }
    };
    listen('copy', (event) => {
      // Without selected text it is something of the app itself, such as a shape.
      if (!bySite && !inEditor(event) && hasSelection()) event.stopImmediatePropagation();
    });
  }

  if (MENU) {
    listen('contextmenu', (event) => {
      if (!inEditor(event) && !event.composedPath().some((node) => node.localName === 'canvas')) event.stopImmediatePropagation();
    });
  }

  if (KEYS) {
    listen('keydown', (event) => {
      const key = event.key.toLowerCase();
      const ctrl = event.ctrlKey || event.metaKey;
      const tools = key === 'f12' || (ctrl && event.shiftKey && 'ijc'.includes(key));
      const text = ctrl && !event.shiftKey && !event.altKey && !inEditor(event) && ((key === 'c' && hasSelection()) || key === 'a' || key === 'u');
      if (tools || text) allow(event);
    });
  }

  if (PASTE) {
    ['paste', 'beforeinput'].forEach((type) => listen(type, (event) => {
      if (type === 'beforeinput' && event.inputType !== 'insertFromPaste') return;
      if (elementOf(event)?.matches('input[type="password"], input[type="email"]')) allow(event);
    }));
    listen('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v' && elementOf(event)?.matches('input[type="password"], input[type="email"]')) allow(event);
    });
  }

  if (manual) showText();
})();`,
  },

  // ══════════════════════════════════════════
  // 🖱 AUTOMATION
  // ══════════════════════════════════════════

  tellMeWhenItChanges: {
    name: "Tell Me When It Changes",
    description:
      "Point at a price, “Sold out” or a result. The page loads again every few minutes and rings when that text changes. Keep the tab open.",
    category: "Alerts",
    version: 1,
    verified: true,
    code: `(function tellMeWhenItChanges() {
  'use strict';

  // What the window suggests. You choose on the page.
  const START = {
    every: 5,       // minutes between two looks: 1, 5, 15, 30 or 60
    ring: 60,       // seconds the sound goes on, until you answer
  };

  // Run in the popup opens the window. By itself the script only carries on
  // with a watch you started: the page is loaded again and again, and each
  // time the script has to start again too.
  const manual = typeof injectorRun !== 'undefined' && injectorRun.manual;
  if (window.__injectorWatch) {
    if (manual) window.__injectorWatch();
    return;
  }

  // ── The watch. It belongs to this tab and ends when you close it ──
  const STORE = 'injector-watch';
  let watch = null;
  try { watch = JSON.parse(sessionStorage.getItem(STORE)); } catch (e) {}
  const save = () => {
    try {
      if (watch) sessionStorage.setItem(STORE, JSON.stringify(watch));
      else sessionStorage.removeItem(STORE);
    } catch (e) {}
  };
  const here = () => location.href.split('#')[0];

  const clean = (text) => String(text || '').replace(/\\s+/g, ' ').trim();
  const textOf = (el) => clean(el.innerText || el.value || el.getAttribute('aria-label') || el.getAttribute('alt'));
  const short = (text, max = 90) => (text.length > max ? text.slice(0, max) + '…' : text);

  /** The first number in a text: "1.299.000 ₫", "$1,299.50" and "1 299,50 €" all work. */
  const numberIn = (text) => {
    const found = /\\d(?:[\\d.,'\\u00a0\\u202f ]*\\d)?/.exec(String(text));
    if (!found) return null;
    let digits = found[0].replace(/['\\s\\u00a0\\u202f]/g, '');
    const last = Math.max(digits.lastIndexOf('.'), digits.lastIndexOf(','));
    if (last >= 0) {
      const mark = digits[last];
      const other = mark === '.' ? ',' : '.';
      const decimals = digits.length - last - 1;
      // One mark with three digits after it groups thousands, unless the other mark does.
      const isDecimal = digits.split(mark).length === 2 && (decimals !== 3 || digits.includes(other));
      digits = isDecimal
        ? digits.slice(0, last).replace(/[.,]/g, '') + '.' + digits.slice(last + 1)
        : digits.replace(/[.,]/g, '');
    }
    return Number(digits);
  };

  /** Is this what you are waiting for? */
  const isIt = (rule, value, text, before) => {
    if (rule === 'words') return Boolean(clean(value)) && text.toLowerCase().includes(clean(value).toLowerCase());
    if (rule === 'below') {
      const now = numberIn(text);
      const limit = numberIn(value);
      return now !== null && limit !== null && now < limit;
    }
    return text !== before;
  };

  // ── A selector that finds the same thing next time ──
  const single = (selector) => {
    try { return document.querySelectorAll(selector).length === 1; } catch (e) { return false; }
  };
  // Names such as "css-1x2y3z" or "id_48213" change between visits, and names
  // such as "sold-out" change with the very thing you are waiting for.
  const lasting = (name) =>
    name.length < 40 && !/stock|sold|avail|sale|discount|active|open|clos|disabl|enabl|loading|hidden|visible|hover|focus|selected|current|new|up$|down$|red$|green$/i.test(name) && !/\\d{3,}/.test(name) && !/^(css|sc|jsx|emotion)-/.test(name) &&
    !/^[a-z]{0,3}[A-Z0-9][A-Za-z0-9_-]{4,}$/.test(name);
  const namesOf = (el) => {
    const tag = el.tagName.toLowerCase();
    const names = el.id && lasting(el.id) ? ['#' + CSS.escape(el.id)] : [];
    ['data-testid', 'itemprop', 'name', 'role'].forEach((key) => {
      const value = el.getAttribute(key);
      if (value && value.length < 60 && !/["\\\\\\n]/.test(value)) names.push(tag + '[' + key + '="' + value + '"]');
    });
    const classes = [...el.classList].filter(lasting).map((name) => '.' + CSS.escape(name));
    names.push(...classes);
    if (classes.length > 1) names.push(classes.join(''));
    if (tag.includes('-') || ['main', 'aside', 'nav', 'header', 'footer'].includes(tag)) names.push(tag);
    return names;
  };
  const selectorFor = (el) => {
    const own = namesOf(el);
    const direct = own.find(single);
    if (direct) return direct;
    let path = '';
    for (let node = el; node && node !== document.documentElement; node = node.parentElement) {
      if (node !== el) {
        const anchor = namesOf(node).find(single);
        if (anchor) return own.map((name) => anchor + ' ' + name).find(single) || anchor + ' > ' + path;
      }
      const tag = node.tagName.toLowerCase();
      const twins = [...(node.parentElement ? node.parentElement.children : [])].filter((n) => n.tagName === node.tagName);
      const step = twins.length > 1 ? tag + ':nth-of-type(' + (twins.indexOf(node) + 1) + ')' : tag;
      path = path ? step + ' > ' + path : step;
    }
    return path;
  };

  // ── Windows, in a shadow root so the site's CSS cannot touch them ──
  const host = document.createElement('div');
  host.id = 'injector-watch';
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483646;pointer-events:none';
  const root = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(\`
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    .panel, .bar, .alert { position: fixed; pointer-events: auto; color: #0d0d0d; color-scheme: light; font: 14px/1.45 system-ui, sans-serif; }
    .panel { left: 16px; bottom: 16px; width: min(360px, calc(100vw - 32px)); max-height: calc(100vh - 32px); overflow-y: auto; padding: 18px; background: #e4e4e1; border: 1.5px solid #0d0d0d; }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    h2 { margin: 0; font-size: 17px; }
    p { margin: 6px 0 0; color: #4a4a47; }
    label { display: block; margin: 14px 0 5px; font-weight: 600; }
    .tick { display: flex; align-items: center; gap: 9px; cursor: pointer; }
    .tick input { width: 18px; height: 18px; margin: 0; accent-color: #0d0d0d; }
    select, .text { display: block; width: 100%; height: 38px; padding: 0 9px; border: 1px solid #8a8a85; border-radius: 0; background: #f1f1ee; color: #0d0d0d; font: inherit; }
    .text { margin-top: 6px; }
    .quote { margin-top: 12px; padding: 9px 11px; background: #d4d4cf; color: #0d0d0d; font-weight: 600; overflow-wrap: anywhere; }
    button { min-height: 38px; padding: 6px 14px; border: 0; border-radius: 0; background: #d4d4cf; color: #0d0d0d; font: 600 14px system-ui, sans-serif; cursor: pointer; }
    button:hover { background: #c5c5c0; }
    button:disabled { color: #6c6c68; cursor: not-allowed; }
    .wide { width: 100%; margin-top: 14px; }
    .ink, .ink:hover { background: #0d0d0d; color: #fff; }
    .main, .main:hover { background: #ff6b1a; }
    .main:disabled { background: #d4d4cf; }
    .x { min-height: 30px; padding: 0 8px; background: none; font-size: 20px; }
    .bad { color: #a3190f; font-weight: 600; }
    .bar { left: 16px; bottom: 16px; display: flex; align-items: center; flex-wrap: wrap; gap: 6px; max-width: calc(100vw - 32px); padding: 6px 6px 6px 14px; background: #0d0d0d; color: #fff; }
    .bar span { margin-right: 8px; font-variant-numeric: tabular-nums; }
    .bar button { min-height: 32px; background: #3a3a38; color: #fff; }
    .mark { position: fixed; background: rgba(255, 107, 26, .28); box-shadow: 0 0 0 3px #ff6b1a; }
    .shade { position: fixed; inset: 0; background: rgba(13, 13, 13, .55); pointer-events: auto; }
    .alert { left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(520px, calc(100vw - 32px)); max-height: calc(100vh - 32px); overflow-y: auto; padding: 26px; background: #ff6b1a; }
    .alert h2 { font-size: 30px; line-height: 1.1; }
    .alert p { margin-top: 14px; color: #0d0d0d; overflow-wrap: anywhere; }
    .alert .was { text-decoration: line-through; }
    .alert .now { font-size: 20px; font-weight: 600; }
    .alert .row { justify-content: flex-start; flex-wrap: wrap; margin-top: 22px; }
    :focus-visible { outline: 2px solid #0d0d0d; outline-offset: 2px; }
    .bar :focus-visible { outline-color: #fff; }
  \`);
  root.adoptedStyleSheets = [sheet];
  const make = (tag, props, ...children) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children);
    return el;
  };
  const button = (label, onclick, className = '') => make('button', { type: 'button', className, onclick }, label);
  const show = (...parts) => {
    root.replaceChildren(...parts);
    if (!host.isConnected) document.documentElement.append(host);
  };
  const hideAll = () => host.remove();

  // ── Telling you ──
  let sound = null;
  let ringing = 0;
  const beep = () => {
    try {
      sound = sound || new AudioContext();
      sound.resume();
      [880, 1175, 1568].forEach((pitch, i) => {
        const at = sound.currentTime + i * 0.16;
        const tone = sound.createOscillator();
        const volume = sound.createGain();
        tone.frequency.value = pitch;
        volume.gain.setValueAtTime(0.0001, at);
        volume.gain.exponentialRampToValueAtTime(0.35, at + 0.02);
        volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
        tone.connect(volume).connect(sound.destination);
        tone.start(at);
        tone.stop(at + 0.32);
      });
    } catch (e) {}
  };
  let title = '';
  const ring = () => {
    if (ringing) return;
    title = document.title;
    const until = Date.now() + START.ring * 1000;
    const call = () => {
      if (Date.now() < until) beep();
      // The tab keeps saying it after the sound has stopped.
      document.title = document.title.startsWith('●') ? title : '● ' + watch.alert.title;
    };
    call();
    ringing = setInterval(call, 2000);
  };
  const quiet = () => {
    if (!ringing) return;
    clearInterval(ringing);
    ringing = 0;
    document.title = title;
  };

  const tell = (alert) => {
    watch.alert = alert;
    save();
    showAlert();
    if (watch.notify && 'Notification' in window && Notification.permission === 'granted') {
      try {
        const note = new Notification(alert.title, { body: short(alert.now || watch.label, 140), tag: 'injector-watch' });
        note.onclick = () => { window.focus(); note.close(); };
      } catch (e) {}
    }
  };
  const stopWatching = () => {
    quiet();
    watch = null;
    save();
    hideAll();
  };
  const showAlert = () => {
    const { alert } = watch;
    const keep = button(alert.lost ? 'Keep trying' : 'Keep watching', () => {
      quiet();
      if (!alert.lost) watch.text = alert.now;
      watch.missed = 0;
      delete watch.alert;
      plan();
      if (alert.lost && here() !== watch.url) location.href = watch.url;
      else drawBar();
    });
    const stop = button('Stop', stopWatching, 'ink');
    const box = make('div', { className: 'alert' },
      make('h2', {}, alert.title),
      ...(alert.lost
        ? [make('p', {}, alert.now)]
        : [make('p', { className: 'was' }, short(alert.was, 200)), make('p', { className: 'now' }, short(alert.now, 300))]),
      make('p', {}, new Date(alert.at).toLocaleString()),
      make('div', { className: 'row' }, stop, keep));
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-label', alert.title);
    show(make('div', { className: 'shade' }), box);
    ring();
  };

  // ── Watching ──
  const plan = () => {
    delete watch.gone;
    watch.next = Date.now() + watch.every * 60000;
    save();
  };
  const reload = () => {
    plan();
    watch.sent = Date.now(); // so a redirect is not mistaken for you leaving
    save();
    if (here() === watch.url) location.reload();
    else location.href = watch.url;
  };
  const barText = make('span', {});
  let barFor = '';
  const drawBar = () => {
    const away = here() !== watch.url;
    const wanted = away ? 'away' : 'on';
    if (barFor !== wanted || !barText.isConnected) {
      barFor = wanted;
      const bar = make('div', { className: 'bar' }, barText,
        away ? button('Go back', reload) : button('Check now', reload), button('Stop', stopWatching));
      show(bar);
    }
    const left = Math.max(0, Math.round((watch.next - Date.now()) / 1000));
    barText.textContent = away
      ? 'Paused while you are on another page.'
      : 'Watching “' + short(watch.text || watch.label, 40) + '”. Next look in ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
  };

  // Do not pull the page away from under someone who is using it.
  let used = 0;
  ['pointerdown', 'keydown', 'wheel'].forEach((type) =>
    window.addEventListener(type, () => { used = Date.now(); }, { capture: true, passive: true }));

  const loaded = Date.now();
  let seen = { text: null, since: 0 };
  const look = () => {
    if (!watch || watch.alert || !panel.hidden || picking) return;
    const now = Date.now();
    const arrived = watch.sent && now - watch.sent < 120000;
    if (here() !== watch.url) {
      // We asked for the page and got another one, such as a sign-in page.
      if (arrived && now - loaded > 5000) {
        delete watch.sent;
        return tell({ lost: true, title: 'The page moved', now: 'The site sent this tab to ' + location.host + location.pathname + '. You may have to sign in again.', at: now });
      }
      return drawBar();
    }
    drawBar();
    let el = null;
    try { el = document.querySelector(watch.selector); } catch (e) {}
    const text = el ? textOf(el) : '';
    if (text !== seen.text) seen = { text, since: now };
    // Pages fill in bit by bit, so only believe what has stayed for a while.
    const settled = document.readyState === 'complete' && now - seen.since >= (text ? 4000 : 20000);
    if (settled) {
      delete watch.sent;
      if (!text) {
        if (!watch.gone) {
          watch.gone = true;
          watch.missed = (watch.missed || 0) + 1;
          save();
        }
        if (watch.missed >= 2) {
          return tell({ lost: true, title: 'It is no longer there', now: '“' + short(watch.text, 120) + '” has gone from the page, or the page looks different now.', at: now });
        }
      } else {
        watch.missed = 0;
        if (text !== watch.text && isIt(watch.rule, watch.value, text, watch.text)) {
          const head = { words: 'It says what you wanted', below: 'The number went down' }[watch.rule] || 'It changed';
          return tell({ title: head, was: watch.text, now: text, at: now });
        }
        watch.text = text;
      }
    }
    if (now >= watch.next && now - used > 30000) {
      reload();
    }
  };

  // ── Choosing ──
  const RULES = [['any', 'the text changes'], ['words', 'it says these words'], ['below', 'the number goes below']];
  const EVERY = [[1, 'minute'], [5, '5 minutes'], [15, '15 minutes'], [30, '30 minutes'], [60, 'hour']];
  const select = (id, options, value) => {
    const el = make('select', { id }, ...options.map(([v, label]) => make('option', { value: String(v) }, label)));
    el.value = String(value);
    return el;
  };
  let chosen = null;
  const quote = make('div', { className: 'quote', hidden: true });
  const pickButton = button('Point at the text to watch', () => pick(), 'ink wide');
  const rule = select('rule', RULES, 'any');
  const value = make('input', { className: 'text', type: 'text', hidden: true, autocomplete: 'off' });
  const every = select('every', EVERY, START.every);
  const notify = make('input', { type: 'checkbox' });
  const hint = make('p', {});
  hint.setAttribute('role', 'status');
  const startButton = button('Start watching', () => begin(), 'main wide');
  const options = make('div', { hidden: true },
    make('label', { htmlFor: 'rule' }, 'Tell me when'), rule, value,
    make('label', { htmlFor: 'every' }, 'Load the page again every'), every,
    make('label', { className: 'tick' }, notify, 'Show a Chrome notification too'),
    hint, startButton);
  const x = button('×', () => closePanel(), 'x');
  x.setAttribute('aria-label', 'Close');
  const panel = make('div', { className: 'panel', hidden: true },
    make('div', { className: 'row' }, make('h2', {}, 'Tell me when it changes'), x),
    make('p', {}, 'Watches one piece of text, such as a price, and rings when it changes. Keep this tab open.'),
    make('p', { className: 'bad', id: 'auto' }, 'Switch on “Run automatically” for this script first. Without it, watching ends when the page loads again.'),
    quote, pickButton, options);
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Tell me when it changes');
  panel.querySelector('#auto').hidden = !manual;
  panel.addEventListener('keydown', (event) => {
    event.stopPropagation(); // sites have shortcuts of their own
    if (event.key === 'Escape') closePanel();
  });

  const refresh = () => {
    options.hidden = quote.hidden = !chosen;
    pickButton.textContent = chosen ? 'Point at something else' : 'Point at the text to watch';
    pickButton.className = chosen ? 'wide' : 'ink wide';
    if (!chosen) return;
    quote.textContent = short(chosen.text, 160);
    value.hidden = rule.value === 'any';
    value.placeholder = rule.value === 'below' ? 'For example 500' : 'For example In stock';
    value.setAttribute('aria-label', rule.value === 'below' ? 'The number' : 'The words');
    let problem = '';
    let info = 'You will hear a sound. Turn your volume up.';
    if (rule.value === 'below') {
      const now = numberIn(chosen.text);
      const limit = numberIn(value.value);
      if (now === null) problem = 'There is no number in this text.';
      else if (limit === null) info = 'The number is now ' + now.toLocaleString() + '. If that is wrong, point at the number alone.';
      else if (now < limit) problem = 'It is ' + now.toLocaleString() + ' now, which is already below ' + limit.toLocaleString() + '.';
      else info = 'Now ' + now.toLocaleString() + ', rings below ' + limit.toLocaleString() + '.';
    } else if (rule.value === 'words' && isIt('words', value.value, chosen.text)) problem = 'It already says that.';
    hint.textContent = problem || info;
    hint.className = problem ? 'bad' : '';
    const filled = rule.value === 'any' || (rule.value === 'words' ? clean(value.value) : numberIn(value.value) !== null);
    startButton.disabled = Boolean(problem) || !filled;
  };
  rule.onchange = value.oninput = refresh;
  notify.onchange = async () => {
    if (!notify.checked) return;
    const answer = 'Notification' in window ? await Notification.requestPermission().catch(() => 'denied') : 'denied';
    if (answer === 'granted') return;
    notify.checked = false;
    hint.textContent = 'Chrome does not allow notifications from this site. The sound still works.';
  };
  const openPanel = () => {
    if (picking) return;
    if (watch && watch.alert) return showAlert();
    show(panel);
    barFor = '';
    panel.hidden = false;
    refresh();
  };
  const closePanel = () => {
    panel.hidden = true;
    if (watch) drawBar();
    else hideAll();
  };
  const begin = () => {
    watch = {
      url: here(), selector: chosen.selector, label: chosen.text, text: chosen.text,
      rule: rule.value, value: value.value, every: Number(every.value), notify: notify.checked,
    };
    beep(); // so you know how it sounds; this click also lets it ring later
    plan();
    seen = { text: null, since: 0 };
    closePanel();
  };

  // ── Pointing ──
  let picking = false;
  let current = null;
  const mark = make('div', { className: 'mark', hidden: true });
  const say = make('span', {});
  const pickBar = make('div', { className: 'bar' }, say, button('Cancel', () => stopPicking()));
  const point = (el) => {
    current = el;
    mark.hidden = !el;
    if (!el) return;
    const r = el.getBoundingClientRect();
    Object.assign(mark.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  };
  const mine = (event) => event.composedPath().includes(host);
  const under = (event) => {
    const el = document.elementFromPoint(event.clientX, event.clientY);
    return !el || el === host || el === document.body || el === document.documentElement ? null : el;
  };
  const take = (el) => {
    const text = textOf(el);
    if (!text) {
      say.textContent = 'There is no text there. Point at words or a number.';
      return;
    }
    if (text.length > 2000) {
      say.textContent = 'That is a large part of the page. Point at something smaller.';
      return;
    }
    chosen = { selector: selectorFor(el), text };
    stopPicking();
  };
  const halt = (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const block = (event) => { if (!mine(event)) halt(event); };
  const listeners = {
    pointermove: (event) => point(mine(event) ? null : under(event)),
    click: (event) => {
      if (mine(event)) return;
      halt(event);
      const el = under(event);
      if (el) take(current && current.contains(el) ? current : el);
    },
    keydown: (event) => {
      const next = { ArrowUp: current && current.parentElement, ArrowDown: current && current.firstElementChild }[event.key];
      if (event.key === 'Escape') stopPicking();
      else if (event.key === 'Enter' && current && !mine(event)) take(current);
      else if (next && next !== document.body) point(next);
      else return;
      halt(event);
    },
    scroll: () => point(null),
    pointerdown: block, mousedown: block, pointerup: block, mouseup: block, touchend: block,
  };
  const early = { capture: true, passive: false };
  const pick = () => {
    picking = true;
    say.textContent = 'Click the text to watch. Arrow up selects more.';
    show(mark, pickBar);
    Object.keys(listeners).forEach((name) => window.addEventListener(name, listeners[name], early));
  };
  const stopPicking = () => {
    Object.keys(listeners).forEach((name) => window.removeEventListener(name, listeners[name], early));
    point(null);
    picking = false;
    openPanel();
  };

  window.__injectorWatch = openPanel;
  if (watch && watch.alert) showAlert();
  else if (manual) openPanel();
  setInterval(look, 1000);
  look();
})();`,
  },

  downloadAllImages: {
    name: "Download All Images",
    description:
      "Shows the images on the page, without small icons. Leave out what you do not want and save the rest to your Downloads folder.",
    category: "Automation",
    version: 1,
    verified: true,
    code: `(function downloadImages() {
  'use strict';

  const MIN_SIZE = 100; // px, leave out images smaller than this

  // Opens once per visit when it runs by itself. Run in the popup opens it again.
  const manual = typeof injectorRun !== 'undefined' && injectorRun.manual;
  const ID = 'injector-images';
  if (document.getElementById(ID) || (window.__injectorImages && !manual)) return;
  window.__injectorImages = true;

  // ── Images on the page, largest version the page has loaded ──
  const found = new Map();
  let waiting = 0;
  document.querySelectorAll('img').forEach((img) => {
    const src = img.currentSrc || img.src;
    if (!img.complete || (!src && img.loading === 'lazy')) waiting++;
    else if (src && img.naturalWidth >= MIN_SIZE && img.naturalHeight >= MIN_SIZE) found.set(src, img);
  });
  const images = [...found.keys()];
  const chosen = new Set(images);

  // ── Saving ──
  const TYPES = { jpeg: 'jpg', 'svg+xml': 'svg', 'x-icon': 'ico', 'vnd.microsoft.icon': 'ico' };
  const load = async (src) => {
    // The copy in the cache may lack the permission to read it, so ask again.
    const response = await fetch(src).catch(() => fetch(src, { cache: 'reload' }));
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const blob = await response.blob();
    const [kind, type] = blob.type.split(';')[0].split('/');
    if (kind === 'image') return { blob, ext: TYPES[type] || type };
    const named = /\\.(jpe?g|png|gif|webp|avif|svg|bmp)$/i.exec(new URL(src).pathname);
    if (named && !/^text/.test(kind)) return { blob, ext: named[1].toLowerCase() };
    throw new Error('Not an image');
  };
  const save = ({ blob, ext }, number) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = location.hostname + '-' + String(number).padStart(2, '0') + '.' + ext;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  // ── Window, in a shadow root so the site's CSS cannot touch it ──
  const host = document.createElement('div');
  host.id = ID;
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483646';
  const root = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(\`
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    .shade { position: fixed; inset: 0; display: grid; place-items: center; padding: 16px; background: rgba(13, 13, 13, .55); color: #0d0d0d; color-scheme: light; font: 14px/1.5 system-ui, sans-serif; }
    .box { display: flex; flex-direction: column; width: min(720px, 100%); max-height: 100%; padding: 22px; background: #e4e4e1; border: 1px solid #0d0d0d; }
    .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .top { justify-content: space-between; }
    h2 { margin: 0; font-size: 19px; }
    p { margin: 4px 0 14px; color: #4a4a47; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 8px; min-height: 0; margin-bottom: 14px; padding: 3px; overflow-y: auto; }
    .grid button { position: relative; height: 96px; padding: 0; border: 0; background: #d4d4cf; }
    .grid img { display: block; width: 100%; height: 100%; object-fit: contain; }
    .grid [aria-pressed="true"] { outline: 3px solid #ff6b1a; outline-offset: -3px; }
    .grid [aria-pressed="false"] img { opacity: .4; }
    ul { max-height: 130px; margin: 0 0 14px; padding: 10px 12px; overflow-y: auto; background: #d4d4cf; list-style: none; }
    a { color: #0d0d0d; overflow-wrap: anywhere; }
    button { min-height: 40px; padding: 8px 16px; border: 1px solid #0d0d0d; border-radius: 0; background: transparent; color: #0d0d0d; font: 600 14px system-ui, sans-serif; cursor: pointer; }
    button:hover { background: #d4d4cf; }
    .main, .main:hover { background: #ff6b1a; }
    button:disabled { border-color: #8a8a85; background: #d4d4cf; color: #565652; cursor: not-allowed; }
    .x { min-height: 32px; padding: 0 8px; border: 0; font-size: 20px; }
    :focus-visible { outline: 2px solid #0d0d0d; outline-offset: 2px; }
  \`);
  root.adoptedStyleSheets = [sheet];
  const make = (tag, props, ...children) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children);
    return el;
  };
  const close = () => {
    host.remove();
    document.removeEventListener('keydown', onKey, true);
  };
  const onKey = (event) => {
    if (event.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey, true);

  const plural = (n) => n + (n === 1 ? ' image' : ' images');
  const status = make('p', {}, (images.length ? 'Click an image to leave it out.' : 'No images larger than ' + MIN_SIZE + ' px here.') +
    (waiting ? ' ' + plural(waiting) + ' not loaded yet: scroll down the page, then press Run again.' : ''));
  status.setAttribute('role', 'status');
  const tiles = images.map((src) => {
    const tile = make('button', { type: 'button' }, make('img', { src, alt: found.get(src).alt || 'Image' }));
    tile.onclick = () => {
      if (!chosen.delete(src)) chosen.add(src);
      draw();
    };
    return tile;
  });
  const grid = make('div', { className: 'grid', hidden: !images.length }, ...tiles);
  const failed = make('ul', { hidden: true });
  const go = make('button', { type: 'button', className: 'main' });
  const all = make('button', { type: 'button' });
  const buttons = make('div', { className: 'row', hidden: !images.length }, go, all);
  all.onclick = () => {
    if (chosen.size) chosen.clear();
    else images.forEach((src) => chosen.add(src));
    draw();
  };
  function draw() {
    tiles.forEach((tile, i) => tile.setAttribute('aria-pressed', String(chosen.has(images[i]))));
    go.textContent = 'Save ' + plural(chosen.size);
    go.disabled = !chosen.size;
    all.textContent = chosen.size ? 'Select none' : 'Select all';
  }
  go.onclick = async () => {
    const list = images.filter((src) => chosen.has(src));
    const refused = [];
    go.disabled = all.disabled = true;
    for (let i = 0; i < list.length && host.isConnected; i++) {
      status.textContent = 'Saving ' + (i + 1) + ' of ' + list.length + '. If Chrome asks to download several files, choose Allow.';
      try {
        save(await load(list[i]), i + 1);
        await new Promise((done) => setTimeout(done, 300));
      } catch (error) {
        refused.push(list[i]);
      }
    }
    status.textContent = 'Saved ' + plural(list.length - refused.length) + '.' +
      (refused.length ? ' The site that hosts the others does not let a script save them. Open them here and save with a right click:' : '');
    failed.replaceChildren(...refused.map((src) => make('li', {}, make('a', { href: src, target: '_blank', rel: 'noopener' }, src.slice(0, 140)))));
    failed.hidden = !refused.length;
    all.disabled = false;
    draw();
  };

  const x = make('button', { type: 'button', className: 'x', onclick: close }, '×');
  x.setAttribute('aria-label', 'Close');
  const box = make('div', { className: 'box' }, make('div', { className: 'row top' }, make('h2', {}, 'Save images'), x), status, grid, failed, buttons);
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Save images');
  root.append(make('div', { className: 'shade' }, box));
  draw();
  document.body.append(host);
})();`,
  },

  videoKeys: {
    name: "Video Speed & Keys",
    description:
      "Any speed from 0.1× to 16×, jump 10 seconds, a small window on top and saving a picture, with keys or a bar on the video. Websites keep your speed.",
    category: "Automation",
    version: 1,
    verified: true,
    runAt: "start",
    allFrames: true,
    code: `(function videoKeys() {
  'use strict';

  // Change the letters here if a website needs one of them. '' switches a key off.
  const KEYS = {
    slower: 's',
    faster: 'd',
    normal: 'r',   // normal speed, and again for your last speed
    back: 'z',
    forward: 'x',
    window: 'p',   // small window that stays on top
    picture: 'a',  // save the picture you see now
  };
  const STEP = 0.1;     // speed per key press
  const SECONDS = 10;   // how far to jump
  const REMEMBER = true; // every website keeps the speed you chose there

  const manual = typeof injectorRun !== 'undefined' && injectorRun.manual;
  const isTop = window === window.top;
  if (window.__injectorVideo) {
    if (manual) window.__injectorVideo();
    return;
  }

  // ── Settings, kept by the website the player comes from ──
  const STORE = 'injector-video';
  let saved = { speed: 1, last: 1.5, bar: true };
  try { saved = { ...saved, ...JSON.parse(localStorage.getItem(STORE)) }; } catch {}
  if (!REMEMBER) saved.speed = 1;
  const save = (patch) => {
    Object.assign(saved, patch);
    try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch {}
  };

  // ── Finding videos ──
  const videos = new Map(); // video → when it last loaded, and how often we corrected its speed
  const big = (video) => {
    const { width, height } = video.getBoundingClientRect();
    return width >= 160 && height >= 90;
  };
  const area = (video) => {
    const { left, right, top, bottom } = video.getBoundingClientRect();
    return Math.max(0, Math.min(right, innerWidth) - Math.max(left, 0)) * Math.max(0, Math.min(bottom, innerHeight) - Math.max(top, 0));
  };
  /** The one you are watching: in the small window, else playing, else the largest you can see. */
  const active = () => {
    for (const video of videos.keys()) if (!video.isConnected) videos.delete(video);
    const all = [...videos.keys()];
    const floating = all.find((video) => video.matches(':picture-in-picture'));
    if (floating) return floating;
    const visible = all.filter((video) => big(video) && area(video) > 0);
    const rank = (video) => area(video) * (video.paused ? 1 : 100);
    return visible.sort((a, b) => rank(b) - rank(a))[0] || null;
  };
  const watch = (video) => {
    if (videos.has(video)) return;
    videos.set(video, { loaded: performance.now(), fixes: 0 });
    ['loadstart', 'loadedmetadata', 'play'].forEach((type) => video.addEventListener(type, () => {
      const state = videos.get(video);
      if (!state) return videos.set(video, { loaded: performance.now(), fixes: 0 });
      if (type !== 'play') state.fixes = 0;
      state.loaded = performance.now();
      apply(video);
    }));
    video.addEventListener('ratechange', () => changed(video));
    apply(video);
    if (!isTop) window.parent.postMessage({ injectorVideo: 'here' }, '*');
  };
  // Media events do not reach the document from inside a shadow root, so look there too.
  let looked = -Infinity;
  const search = (force) => {
    if (!force && performance.now() - looked < 2000) return;
    looked = performance.now();
    const walk = (root) => {
      root.querySelectorAll('video').forEach(watch);
      root.querySelectorAll('*').forEach((el) => el.shadowRoot && walk(el.shadowRoot));
    };
    walk(document);
  };
  ['loadstart', 'loadedmetadata', 'play', 'playing'].forEach((type) => document.addEventListener(type, (event) => {
    if (event.target instanceof HTMLVideoElement) watch(event.target);
  }, true));

  // ── Speed ──
  const tidy = (speed) => Math.min(16, Math.max(0.1, Math.round(speed * 100) / 100));
  const same = (a, b) => Math.abs(a - b) < 0.005;
  const apply = (video) => {
    if (same(video.playbackRate, saved.speed)) return;
    // A live stream has nothing to be ahead of, so it only changes when you ask.
    if (video.duration === Infinity) return;
    try { video.playbackRate = saved.speed; } catch {}
  };
  const changed = (video) => {
    const state = videos.get(video);
    if (!state || same(video.playbackRate, saved.speed) || video.duration === Infinity) return draw();
    // Players set their own speed when a video starts: put yours back. Later on it
    // was you, in the menu of the website, so that becomes the speed.
    if (performance.now() - state.loaded < 1500) {
      if (state.fixes < 5) {
        state.fixes += 1;
        apply(video);
      }
    } else if (video === active() && video.playbackRate > 0) {
      save({ speed: tidy(video.playbackRate) });
    }
    draw();
  };
  const setSpeed = (video, speed) => {
    const next = tidy(speed);
    save(same(next, 1) ? { speed: 1 } : { speed: next, last: next });
    try {
      video.defaultPlaybackRate = next;
      video.playbackRate = next;
    } catch {}
    show(text(next));
  };
  const text = (speed) => speed.toFixed(2).replace(/0$/, '') + '×';

  // ── What the keys and buttons do ──
  const jump = (video, seconds) => {
    if (/(^|[.])netflix[.]com$/.test(location.hostname)) return show('Netflix stops when a script jumps. Use the arrow keys.');
    const { seekable } = video;
    const end = Number.isFinite(video.duration) ? video.duration : seekable.length ? seekable.end(seekable.length - 1) : 0;
    video.currentTime = Math.min(Math.max(0, video.currentTime + seconds), end || Infinity);
    show((seconds < 0 ? '−' : '+') + Math.abs(seconds) + ' s');
  };
  const DO = {
    slower: (video) => setSpeed(video, saved.speed - STEP),
    faster: (video) => setSpeed(video, saved.speed + STEP),
    normal: (video) => setSpeed(video, same(saved.speed, 1) ? saved.last : 1),
    back: (video) => jump(video, -SECONDS),
    forward: (video) => jump(video, SECONDS),
    window: async (video) => {
      if (document.pictureInPictureElement) return document.exitPictureInPicture();
      video.disablePictureInPicture = false;
      try {
        await video.requestPictureInPicture();
      } catch (error) {
        show(error.name === 'NotAllowedError' ? 'Click the video once, then try again.' : 'This video cannot go in a small window yet.');
      }
    },
    picture: async (video) => {
      if (!video.videoWidth) return show('There is no picture yet.');
      const canvas = Object.assign(document.createElement('canvas'), { width: video.videoWidth, height: video.videoHeight });
      canvas.getContext('2d').drawImage(video, 0, 0);
      let blob;
      try {
        blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
      } catch {
        return show('The website does not let scripts read this video.');
      }
      const at = Math.floor(video.currentTime);
      const time = [Math.floor(at / 3600), Math.floor(at / 60) % 60, at % 60].map((n) => String(n).padStart(2, '0')).join('-');
      const name = (document.title || location.hostname).replace(/[ \\\\/:*?"<>|]+/g, ' ').trim().slice(0, 100);
      const url = URL.createObjectURL(blob);
      Object.assign(document.createElement('a'), { href: url, download: name + ' ' + time + '.png' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      show('Picture saved');
    },
  };
  /** Runs it here, or in the frame that has the video. False when there is none. */
  const frames = new Set();
  const run = (name) => {
    let video = active();
    if (!video && !frames.size) {
      search();
      video = active();
    }
    if (video) DO[name](video);
    else if (frames.size) frames.forEach((frame) => frame.postMessage({ injectorVideo: name }, '*'));
    else return false;
    return true;
  };
  window.addEventListener('message', (event) => {
    const name = event.data?.injectorVideo;
    if (typeof name !== 'string') return;
    if (name === 'here' && event.source && event.source !== window) {
      frames.add(event.source);
      if (!isTop) window.parent.postMessage({ injectorVideo: 'here' }, '*');
    } else if (event.source === window.parent && !isTop && Object.hasOwn(DO, name)) run(name);
  });

  const typing = (event) => {
    const el = event.composedPath()[0];
    return el?.isContentEditable || el?.matches?.('input:not([type="range"], [type="button"], [type="checkbox"], [type="radio"]), textarea, select, [role="textbox"]');
  };
  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.isComposing || typing(event)) return;
    const name = Object.keys(KEYS).find((key) => KEYS[key] && KEYS[key].toLowerCase() === event.key.toLowerCase());
    if (!name || (event.repeat && /normal|window|picture/.test(name))) return;
    if (!run(name)) return;
    // Only when it was for a video; otherwise the key belongs to the website.
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  // ── The bar on the video. A popover, so it also shows in full screen ──
  let host;
  let parts;
  let shownOn = null;
  let hideTimer = 0;
  const build = () => {
    host = document.createElement('div');
    host.id = 'injector-video-bar';
    host.popover = 'manual';
    host.style.cssText = 'all:initial;position:fixed;inset:auto;margin:0;padding:0;border:0;background:none;overflow:visible;display:none;z-index:2147483646';
    const root = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      '.bar { display: flex; width: max-content; background: #e4e4e1; border: 1.5px solid #0d0d0d; font: 600 13px/1 system-ui, sans-serif; color: #0d0d0d; }' +
      'button { min-width: 32px; height: 32px; padding: 0 9px; border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; white-space: nowrap; }' +
      'button:hover { background: #d4d4cf; } .speed { min-width: 58px; background: #ff6b1a; } .speed:hover { background: #ff6b1a; }' +
      '.note { width: max-content; max-width: 300px; margin-top: 6px; padding: 8px 12px; background: #0d0d0d; color: #fff; font: 600 14px/1.4 system-ui, sans-serif; }' +
      '[hidden] { display: none; } :focus-visible { outline: 2px solid #0d0d0d; outline-offset: -2px; }',
    );
    root.adoptedStyleSheets = [sheet];
    const button = (label, title, name) => {
      const el = Object.assign(document.createElement('button'), { type: 'button', textContent: label, title: title + (KEYS[name] ? ' (' + KEYS[name].toUpperCase() + ')' : '') });
      el.setAttribute('aria-label', title);
      el.onclick = () => (name ? shownOn && DO[name](shownOn) : hideBar());
      return el;
    };
    const hideBar = () => {
      save({ bar: false });
      show('Hidden here. The keys still work; Run in the popup brings it back.');
    };
    const speed = button('1.0×', 'Normal speed, or your last speed', 'normal');
    speed.className = 'speed';
    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.append(
      button('−', 'Slower', 'slower'), speed, button('+', 'Faster', 'faster'),
      button('−' + SECONDS + ' s', 'Back', 'back'), button('+' + SECONDS + ' s', 'Forward', 'forward'),
      button('Window', 'Small window on top', 'window'), button('Picture', 'Save this picture', 'picture'), button('×', 'Hide'),
    );
    const note = document.createElement('div');
    note.className = 'note';
    note.hidden = true;
    note.setAttribute('role', 'status');
    root.append(bar, note);
    // The player below would take these as a click on the video.
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend'].forEach((type) => host.addEventListener(type, (event) => event.stopPropagation()));
    parts = { bar, note, speed };
  };
  const draw = () => {
    if (!parts || !shownOn) return;
    parts.speed.textContent = text(shownOn.playbackRate);
    const { left, top } = shownOn.getBoundingClientRect();
    host.style.left = Math.max(left, 0) + 10 + 'px';
    host.style.top = Math.max(top, 0) + 10 + 'px';
  };
  /** In full screen Chrome only passes clicks to what is inside that element. */
  const place = () => {
    let full = document.fullscreenElement;
    while (full?.shadowRoot?.fullscreenElement) full = full.shadowRoot.fullscreenElement;
    return !full || /^(video|iframe)$/.test(full.localName) || full.shadowRoot ? document.documentElement : full;
  };
  // Pages move their video around while they load.
  const stay = () => {
    if (!shownOn) return;
    draw();
    requestAnimationFrame(stay);
  };
  const hide = () => {
    clearTimeout(hideTimer);
    if (!host) return;
    if (host.matches(':popover-open')) host.hidePopover();
    host.style.display = 'none';
    parts.note.hidden = true;
    shownOn = null;
  };
  const show = (message, video = active()) => {
    if (!video || !document.documentElement) return;
    if (!host) build();
    const parent = place();
    if (host.parentNode !== parent) parent.append(host);
    if (!shownOn) requestAnimationFrame(stay);
    shownOn = video;
    parts.bar.hidden = !saved.bar;
    if (message) parts.note.textContent = message;
    parts.note.hidden = !message && parts.note.hidden;
    host.style.display = 'block';
    if (!host.matches(':popover-open')) host.showPopover();
    draw();
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hide, message && message.length > 12 ? 4000 : 1800);
  };
  // What came last is on top, so it has to open again after full screen.
  document.addEventListener('fullscreenchange', hide);
  let moved = 0;
  document.addEventListener('pointermove', ({ clientX: x, clientY: y }) => {
    if (!saved.bar || !videos.size || performance.now() - moved < 100) return;
    moved = performance.now();
    // Players lay things over the video, so the place counts, not the element.
    const under = [...videos.keys()].find((video) => {
      const { left, right, top, bottom } = video.getBoundingClientRect();
      return x >= left && x <= right && y >= top && y <= bottom && video.isConnected && big(video);
    });
    if (under) show('', under);
  }, { capture: true, passive: true });

  window.__injectorVideo = () => {
    search(true);
    save({ bar: true });
    const list = Object.entries(KEYS).filter(([, key]) => key).map(([name, key]) => key.toUpperCase() + ' ' + ({ normal: 'normal speed', window: 'small window', picture: 'save picture' }[name] || name)).join(', ');
    if (active()) show(list);
    else if (isTop) Injector.ui.toast(frames.size ? list : 'No video on this page yet. Start it first.', { seconds: 8 });
  };
  const begin = () => search(true);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', begin);
  else begin();
  [1500, 4000, 10000].forEach((wait) => setTimeout(search, wait));
  if (manual) window.__injectorVideo();
})();`,
  },

  // ══════════════════════════════════════════
  // 💬 SOCIAL VIDEO DOWNLOADER
  // ══════════════════════════════════════════

  youtubeAmbientLight: {
    name: "YouTube: Ambient Light",
    description:
      "Fills the whole page with the colours of the video, like a light behind a TV. Set the strength and reach on the page.",
    category: "Video",
    site: "*.youtube.com",
    version: 2,
    verified: true,
    code: `(function youtubeAmbientLight() {
  'use strict';

  // How it starts. Run in the popup opens a window to change this on the page.
  const START = {
    on: true,
    strength: 100,  // 20 to 100
    size: 100,      // how far the light reaches, 10 to 100 (the whole window)
    dark: true,     // switch the page to YouTube's dark colours while watching
  };

  const manual = typeof injectorRun !== 'undefined' && injectorRun.manual;
  if (window.__injectorAmbient) {
    if (manual) window.__injectorAmbient();
    return;
  }

  // ── Settings ──
  const STORE = 'injector-ambient';
  const from = JSON.stringify(START); // editing START above wins over what was saved
  let settings = { ...START };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (saved && saved.from === from) settings = { ...START, ...saved.settings };
  } catch (e) {}

  // ── The light: a tiny copy of the video, blurred, behind the page ──
  const WIDTH = 64;
  const HEIGHT = 36;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const light = canvas.getContext('2d');
  const layer = document.createElement('div');
  layer.id = 'injector-ambient';
  layer.setAttribute('aria-hidden', 'true');
  layer.append(canvas);

  const rules = new CSSStyleSheet();
  rules.replaceSync(\`
    ytd-watch-flexy { position: relative; isolation: isolate; }
    #injector-ambient { position: fixed; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; }
    #injector-ambient canvas { position: absolute; }
    #cinematics, #cinematics-container { display: none !important; }
    /* Let the light through beside a video that does not fill the player. */
    ytd-watch-flexy:not([fullscreen]) :is(#full-bleed-container, #movie_player) { background: transparent !important; }
    /* YouTube fixes this text colour when the page loads, for the light page. */
    html[data-injector-dark] .ytSpecButtonShapeNextMono.ytSpecButtonShapeNextFilled { color: #0f0f0f !important; }
    /* Grey text gets lost on strong colours. */
    html[dark] ytd-watch-flexy :is(.ytContentMetadataViewModelMetadataText, #owner-sub-count, #published-time-text a, #vote-count-middle, #placeholder-area, #metadata-line span) { color: #f1f1f1 !important; }
    html[dark] ytd-watch-flexy .ytAttributedStringLinkInheritColor { color: inherit !important; }
    html[dark] ytd-watch-flexy .ytAttributedStringLinkCallToActionColor { color: #9fd0ff !important; }
    html[dark] ytd-watch-flexy :is(#below, #secondary) { text-shadow: 0 0 3px rgb(0 0 0 / .75), 0 1px 2px rgb(0 0 0 / .6); }
    html[data-injector-top] #masthead-container :is(#background, #frosted-glass) { opacity: 0 !important; }
    html[dark]:not([data-injector-top]) #masthead-container #background { background: rgb(0 0 0 / .35) !important; backdrop-filter: blur(24px); }
  \`);

  // Films often carry black bars inside the picture. Leave those out, or the
  // light above and below the video would be black.
  const probe = document.createElement('canvas');
  probe.width = WIDTH;
  probe.height = HEIGHT;
  const eye = probe.getContext('2d', { willReadFrequently: true });
  let bars = { x: 0, y: 0 };
  const findBars = (video) => {
    try {
      eye.drawImage(video, 0, 0, WIDTH, HEIGHT);
      const { data } = eye.getImageData(0, 0, WIDTH, HEIGHT);
      const black = (x, y) => {
        const i = (y * WIDTH + x) * 4;
        return Math.max(data[i], data[i + 1], data[i + 2]) < 20;
      };
      const count = (size, other, at) => {
        let n = 0;
        while (n < size * 0.35 && Array.from({ length: other }, (_, i) => i).every((i) => at(n, i) && at(size - 1 - n, i))) n++;
        return n >= size * 0.35 ? null : n; // a dark scene, not bars
      };
      const y = count(HEIGHT, WIDTH, (n, i) => black(i, n));
      const x = count(WIDTH, HEIGHT, (n, i) => black(n, i));
      if (x !== null && y !== null) bars = { x: x ? (x + 1) / WIDTH : 0, y: y ? (y + 1) / HEIGHT : 0 };
    } catch (e) {} // a protected video cannot be read
  };

  let video = null;
  let active = false;
  let darkened = false;
  const root = document.documentElement;

  const place = () => {
    const player = document.getElementById('movie_player');
    if (!player) return;
    // From a glow around the player to the picture stretched over the whole
    // window. It hangs over the edges, where a blur would fade out.
    const { left, top, right, bottom } = player.getBoundingClientRect();
    const reach = settings.size / 100;
    const blur = Math.round(24 + 26 * reach);
    const over = blur * 2;
    const mix = (near, far) => near + (far - near) * reach;
    const box = { left: mix(left, -over), top: mix(top, -over), right: mix(right, innerWidth + over), bottom: mix(bottom, innerHeight + over) };
    const style = canvas.style;
    style.left = box.left + 'px';
    style.top = box.top + 'px';
    style.width = box.right - box.left + 'px';
    style.height = box.bottom - box.top + 'px';
    style.opacity = String(settings.strength / 100);
    style.filter = 'blur(' + blur + 'px) saturate(1.5)';
    root.toggleAttribute('data-injector-top', scrollY < 8);
  };
  const setActive = (on) => {
    if (on === active) return;
    active = on;
    if (on) {
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, rules];
    } else {
      document.adoptedStyleSheets = [...document.adoptedStyleSheets].filter((sheet) => sheet !== rules);
      layer.remove();
      root.removeAttribute('data-injector-top');
      light.clearRect(0, 0, WIDTH, HEIGHT);
      bars = { x: 0, y: 0 };
    }
  };
  const setDark = (on) => {
    if (on && !root.hasAttribute('dark')) {
      root.setAttribute('dark', '');
      root.setAttribute('data-injector-dark', '');
      darkened = true;
    } else if (!on && darkened) {
      root.removeAttribute('dark');
      root.removeAttribute('data-injector-dark');
      darkened = false;
    }
  };

  // YouTube changes page without reloading, so look again now and then.
  const check = () => {
    const page = document.querySelector('ytd-watch-flexy');
    video = document.querySelector('#movie_player video');
    const on = settings.on && location.pathname === '/watch' && Boolean(page && video);
    setActive(on);
    setDark(on && settings.dark);
    if (!on) return;
    if (layer.parentElement !== page) page.prepend(layer);
    place();
    if (video.readyState > 1) findBars(video);
  };

  let last = 0;
  const draw = (now) => {
    requestAnimationFrame(draw);
    // 24 times a second is plenty for a blur, and nobody sees it in full screen.
    if (!active || now - last < 41 || document.fullscreenElement || !video || video.readyState < 2) return;
    last = now;
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h) return;
    // Mix each picture into the ones before it, so cuts and flashes stay soft.
    light.globalAlpha = 0.14;
    try {
      light.drawImage(video, w * bars.x, h * bars.y, w * (1 - 2 * bars.x), h * (1 - 2 * bars.y), 0, 0, WIDTH, HEIGHT);
    } catch (e) {}
  };

  // ── Settings window, in a shadow root so YouTube's CSS cannot touch it ──
  const host = document.createElement('div');
  host.id = 'injector-ambient-settings';
  host.style.cssText = 'all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483646';
  const shadow = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(\`
    * { box-sizing: border-box; }
    .panel { width: 290px; padding: 16px 18px; border: 1.5px solid #0d0d0d; background: #e4e4e1; color: #0d0d0d; color-scheme: light; font: 14px/1.4 system-ui, sans-serif; }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    label { font-weight: 600; }
    .tick { display: flex; align-items: center; gap: 9px; cursor: pointer; }
    .first { font-size: 17px; }
    input[type="checkbox"] { width: 18px; height: 18px; margin: 0; accent-color: #0d0d0d; }
    input[type="range"] { display: block; width: 100%; margin: 6px 0 14px; accent-color: #0d0d0d; }
    .sliders { margin-top: 14px; }
    button { min-height: 30px; padding: 0 8px; border: 0; background: none; color: #0d0d0d; font: 600 20px system-ui, sans-serif; cursor: pointer; }
    button:hover { background: #d4d4cf; }
    :focus-visible { outline: 2px solid #0d0d0d; outline-offset: 2px; }
  \`);
  shadow.adoptedStyleSheets = [sheet];
  const make = (tag, props, ...children) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children);
    return el;
  };
  const change = (patch) => {
    Object.assign(settings, patch);
    try { localStorage.setItem(STORE, JSON.stringify({ from, settings })); } catch (e) {}
    check();
  };
  const tick = (label, key, className) => {
    const input = make('input', { type: 'checkbox', checked: settings[key] });
    input.onchange = () => change({ [key]: input.checked });
    return make('label', { className }, input, label);
  };
  const slider = (label, key, min) => {
    const input = make('input', { type: 'range', id: key, min, max: 100, value: settings[key] });
    input.oninput = () => change({ [key]: Number(input.value) });
    return [make('label', { htmlFor: key }, label), input];
  };
  const x = make('button', { type: 'button', onclick: () => host.remove() }, '×');
  x.setAttribute('aria-label', 'Close');
  const panel = make('div', { className: 'panel' },
    make('div', { className: 'row' }, tick('Ambient light', 'on', 'tick first'), x),
    make('div', { className: 'sliders' }, ...slider('Strength', 'strength', 20), ...slider('Reach', 'size', 10)),
    tick('Dark page while watching', 'dark', 'tick'));
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Ambient light');
  // YouTube uses the arrow keys and letters for the player.
  panel.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Escape') host.remove();
  });
  shadow.append(panel);

  window.__injectorAmbient = () => document.body.append(host);
  if (manual) window.__injectorAmbient();
  setInterval(check, 1000);
  ['yt-navigate-finish', 'resize'].forEach((type) => window.addEventListener(type, check));
  window.addEventListener('scroll', () => { if (active) place(); }, { passive: true });
  check();
  requestAnimationFrame(draw);
})();`,
  },

  youtubeSkipSponsors: {
    name: "YouTube: Skip Sponsors",
    description:
      "Jumps over the advertising that people read out in their videos. If you like, also over intros, end cards and “like and subscribe”. Uses SponsorBlock data from https://sponsor.ajay.app/",
    category: "Video",
    site: "*.youtube.com",
    version: 1,
    verified: true,
    code: `(function youtubeSkipSponsors() {
  'use strict';

  // What to skip at the start. Run in the popup opens a window to change this.
  const START = {
    sponsor: true,       // paid advertising read by the author
    selfpromo: true,     // own shop, own course, "support me on ..."
    interaction: false,  // "like and subscribe"
    intro: false,        // opening without content
    outro: false,        // end cards and credits
    preview: false,      // what happened before, what comes later
    music_offtopic: false, // talking in a music video
  };
  const NAMES = {
    sponsor: ['Sponsor', '#00d400'],
    selfpromo: ['Self-promotion', '#ffff00'],
    interaction: ['Like and subscribe', '#cc00ff'],
    intro: ['Intro', '#00ffff'],
    outro: ['End cards', '#0202ed'],
    preview: ['Preview or recap', '#008fd6'],
    music_offtopic: ['Talking in a music video', '#ff9900'],
  };
  // Viewers mark these parts. Uses SponsorBlock data licensed under
  // CC BY-NC-SA 4.0 from https://sponsor.ajay.app/
  const API = 'https://sponsor.ajay.app/api/skipSegments/';

  const manual = typeof injectorRun !== 'undefined' && injectorRun.manual;
  if (window.__injectorSponsors) {
    if (manual) window.__injectorSponsors();
    return;
  }
  const { panel, toast } = Injector.ui;

  const STORE = 'injector-skip-sponsors';
  const from = JSON.stringify(START); // editing START above wins over what was saved
  let settings = { ...START };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (saved && saved.from === from) settings = { ...START, ...saved.settings };
  } catch (e) {}

  // ── Which parts this video has ──
  let id = '';
  let all = [];       // every part people marked in this video
  let fresh = false;  // the answer has just arrived, perhaps in the middle of a part
  let state = '';     // for the window: what we know about this video
  const known = new Map();
  const load = async (videoId) => {
    if (known.has(videoId)) return known.get(videoId);
    // Only the first letters of a fingerprint are sent. Many videos share them,
    // so the service does not learn which one you watch.
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(videoId));
    const print = [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 5);
    const query = new URLSearchParams({ categories: JSON.stringify(Object.keys(NAMES)), actionTypes: '["skip"]' });
    const reply = await fetch(API + print + '?' + query, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
    if (!reply.ok && reply.status !== 404) throw new Error('SponsorBlock answered ' + reply.status);
    const list = reply.ok ? await reply.json() : []; // 404: nobody marked anything
    const parts = (list.find((video) => video.videoID === videoId)?.segments || [])
      .map((part) => ({ start: part.segment[0], end: part.segment[1], kind: part.category, length: part.videoDuration }))
      .filter((part) => NAMES[part.kind] && part.end > part.start);
    known.set(videoId, parts);
    return parts;
  };

  const player = () => document.getElementById('movie_player');
  const currentId = () => {
    try {
      const data = player()?.getVideoData?.();
      if (data?.video_id) return data.video_id;
    } catch (e) {}
    return location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') || '' : '';
  };
  const inAd = () => Boolean(player()?.classList.contains('ad-showing'));
  // A video that was cut again after people marked it no longer fits the times.
  const fits = (part, video) => !part.length || !Number.isFinite(video.duration) || Math.abs(part.length - video.duration) < 3;
  const wanted = (video) => all.filter((part) => settings[part.kind] && !part.kept && fits(part, video));

  // ── Skipping ──
  const time = (seconds) => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
  let note = null;
  const onTime = (event) => {
    const video = event.target;
    if (!all.length || video.paused || inAd() || !player()?.contains(video) || currentId() !== id) return;
    const now = video.currentTime;
    // Only from the start of a part. If you jump into the middle, you want to see it.
    const reach = fresh ? Infinity : 1.5 * Math.max(1, video.playbackRate);
    fresh = false;
    const part = wanted(video).find((p) => now >= p.start && now < p.end - 0.3 && now - p.start < reach);
    if (!part) return;
    video.currentTime = Math.min(part.end, video.duration || part.end);
    note?.close();
    note = toast('Skipped: ' + NAMES[part.kind][0] + ' (' + time(part.end - part.start) + ')', {
      button: 'Watch it',
      run: () => {
        part.kept = true; // not again in this video
        video.currentTime = part.start;
      },
      seconds: 6,
    });
  };
  // These events do not bubble, but they can be caught on the way down.
  document.addEventListener('timeupdate', onTime, true);

  // ── Coloured marks on the time bar ──
  const marks = document.createElement('div');
  marks.id = 'injector-sponsor-marks';
  marks.style.cssText = 'position:absolute;inset:0;z-index:45;pointer-events:none';
  const draw = () => {
    const bar = player()?.querySelector('.ytp-progress-bar');
    const video = player()?.querySelector('video');
    if (!bar || !video || inAd() || !(video.duration > 0)) return marks.replaceChildren();
    if (marks.parentElement !== bar) bar.append(marks);
    marks.replaceChildren(...wanted(video).map((part) => {
      const mark = document.createElement('span');
      const left = (part.start / video.duration) * 100;
      mark.style.cssText = 'position:absolute;top:0;height:100%;opacity:.8;left:' + left + '%;width:' + Math.min(100 - left, ((part.end - part.start) / video.duration) * 100) + '%;background:' + NAMES[part.kind][1];
      return mark;
    }));
  };

  const check = async () => {
    const now = currentId();
    if (now !== id) {
      id = now;
      all = [];
      state = now ? 'Looking up this video…' : '';
      marks.replaceChildren();
      if (!now) return;
      try {
        const parts = await load(now);
        if (id !== now) return; // you went on to another video
        all = parts.map((part) => ({ ...part }));
        fresh = true;
        state = all.length ? '' : 'Nobody has marked anything in this video yet.';
      } catch (error) {
        if (id !== now) return;
        state = 'Could not reach SponsorBlock. Next try in a minute.';
        console.warn('[Injector] Skip Sponsors:', error);
        setTimeout(() => { if (id === now) id = ''; }, 60000);
      }
    }
    draw();
  };

  // ── Window ──
  const about = () => {
    if (!id) return 'Open a video to see what is marked in it.';
    if (state) return state;
    return 'In this video: ' + all.map((part) => NAMES[part.kind][0] + ' ' + time(part.start) + '–' + time(part.end)).join(', ') + '.';
  };
  const open = () => panel({
    title: 'Skip Sponsors',
    text: about() + '\\nUses SponsorBlock data from https://sponsor.ajay.app/',
    fields: Object.fromEntries(Object.entries(NAMES).map(([kind, [label]]) => [kind, { label, type: 'checkbox', value: settings[kind] }])),
    buttons: {
      Save: (values, window) => {
        settings = values;
        try { localStorage.setItem(STORE, JSON.stringify({ from, settings })); } catch (e) {}
        draw();
        window.close();
      },
    },
  });

  window.__injectorSponsors = open;
  if (manual) open();
  setInterval(check, 1000);
  window.addEventListener('yt-navigate-finish', check);
  check();
})();`,
  },

  douyinVideoSaver: {
    name: "Douyin: Save Video",
    description:
      "Adds a floating ⬇ button on douyin.com that saves the video you are currently watching, named after its author and caption.",
    category: "Social media",
    version: 1,
    verified: true,
    site: "*.douyin.com",
    code: `(function douyinVideoSaver() {
  'use strict';

  // Injector re-runs scripts on SPA URL changes — don't hook fetch twice.
  if (window.__injectorDouyinSaver) {
    window.__injectorDouyinSaver.mount();
    return;
  }

  const log = (...args) => console.log('[Injector/Douyin]', ...args);

  // ══════════════════════════════════════════
  // 0. Work out which video is on screen right now
  //    (moved up: the network watcher below needs this immediately)
  // ══════════════════════════════════════════

  const currentId = () => {
    try {
      const modal = new URLSearchParams(location.search).get('modal_id');
      if (modal) return modal;
    } catch (e) {}
    const segments = location.pathname.split('/');
    for (let i = 0; i < segments.length; i++) {
      if (segments[i].length > 15 && /^[0-9]+$/.test(segments[i])) return segments[i];
    }
    return idFromPlayer();
  };

  // The main feed has no id in its address. The player's surroundings carry it
  // in an attribute, such as data-e2e-vid.
  function idFromPlayer() {
    for (let el = activeVideo(); el && el !== document.body; el = el.parentElement) {
      for (const attribute of el.attributes) {
        if (!/^(data-|id$)/.test(attribute.name)) continue;
        const match = /(?:^|[^0-9])([0-9]{17,20})(?![0-9])/.exec(attribute.value);
        if (match) return match[1];
      }
    }
    return null;
  }

  // Douyin preloads/buffers segments for upcoming videos in the feed
  // ahead of time (for smooth scroll), so a network request can complete
  // slightly before or after the video it belongs to actually becomes the
  // one on screen. currentId() alone isn't a reliable tag at the exact
  // millisecond a request finishes. To reduce mis-tagging, only trust
  // currentId() for captures once it has been unchanged for a short
  // while — i.e. the user has actually settled on this video, not still
  // mid-scroll or on a video Douyin is merely prefetching.
  let stableId = currentId();
  let stableSince = Date.now();
  const ID_STABLE_MS = 500;
  setInterval(() => {
    const id = currentId();
    if (id !== stableId) {
      stableId = id;
      stableSince = Date.now();
    }
  }, 150);
  const settledId = () => (Date.now() - stableSince >= ID_STABLE_MS ? stableId : null);

  // ══════════════════════════════════════════
  // 1. Listen to RAW network resource loads.
  //
  // Douyin's player now streams through MSE (Media Source Extensions):
  // video.src/currentSrc is just "blob:...", and the actual CDN requests
  // for the mp4/segment data may never touch window.fetch or XHR in a way
  // we can intercept (worker threads, internal fetch bound before this
  // script runs, etc). PerformanceObserver sees every network request the
  // browser makes regardless of how it was issued, so it's the most
  // reliable source. This is why the old fetch/XHR hook + DOM <video> src
  // approach was missing videos.
  //
  // NOTE: this fires continuously in the background, independent of the
  // download button — it just quietly fills a cache. Nothing here ever
  // opens a tab or triggers a download by itself.
  // ══════════════════════════════════════════

  const mediaByVideo = new Map(); // id -> { video: Set, audio: Set, merged: Set }
  const MAX_TRACKED_IDS = 8;

  const cleanMediaUrl = (raw) => raw.split('&range=')[0];

  const bucketFor = (id) => {
    let b = mediaByVideo.get(id);
    if (!b) {
      // Cap how many videos we remember so this can't grow forever
      // during a long scrolling session.
      if (mediaByVideo.size >= MAX_TRACKED_IDS) {
        const oldest = mediaByVideo.keys().next().value;
        mediaByVideo.delete(oldest);
      }
      b = { video: new Set(), audio: new Set(), merged: new Set() };
      mediaByVideo.set(id, b);
    }
    return b;
  };

  const isMediaUrl = (url) =>
    typeof url === 'string' &&
    (url.indexOf('video/tos') !== -1 || url.indexOf('mime_type=video_mp4') !== -1);

  if (typeof PerformanceObserver === 'function') {
    try {
      const perfObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const url = entry.name;
          if (!isMediaUrl(url)) continue;
          const id = settledId();
          if (!id) continue; // still scrolling / id hasn't settled — skip to avoid mis-tagging
          const clean = cleanMediaUrl(url);
          const bucket = bucketFor(id);
          if (url.indexOf('media-video') !== -1) bucket.video.add(clean);
          else if (url.indexOf('media-audio') !== -1) bucket.audio.add(clean);
          else bucket.merged.add(clean);
        }
      });
      // buffered:true also picks up requests that fired just before this
      // observer was attached.
      perfObserver.observe({ entryTypes: ['resource'], buffered: true });
    } catch (e) {
      log('PerformanceObserver unavailable', e);
    }
  }

  // ══════════════════════════════════════════
  // 1b. Also listen to Douyin's OWN API traffic (kept as a fallback: it
  // gives us desc/author metadata for the filename, and still helps on
  // pages where MSE isn't used).
  // ══════════════════════════════════════════

  const cache = new Map(); // awemeId -> { urls, desc, author }

  const harvest = (payload) => {
    let found = 0;
    const seen = new Set();

    const walk = (node, depth) => {
      if (!node || typeof node !== 'object' || depth > 8) return;
      if (seen.has(node)) return;
      seen.add(node);

      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) walk(node[i], depth + 1);
        return;
      }

      const id = node.aweme_id;
      const addr = node.video && node.video.play_addr;
      const urls = addr && addr.url_list;
      if (id && Array.isArray(urls) && urls.length) {
        if (cache.size > 300) cache.delete(cache.keys().next().value);
        cache.set(String(id), {
          urls: urls.slice(),
          desc: node.desc || '',
          author: (node.author && node.author.nickname) || '',
        });
        found++;
      }

      for (const key in node) {
        try { walk(node[key], depth + 1); } catch (e) {}
      }
    };

    try { walk(payload, 0); } catch (e) {}
    return found;
  };

  const isFeedApi = (url) =>
    typeof url === 'string' && url.indexOf('/aweme/v1/web/') !== -1;

  const nativeFetch = window.fetch;
  if (typeof nativeFetch === 'function') {
    window.fetch = function (input) {
      const url = input && input.url ? input.url : String(input || '');
      const promise = nativeFetch.apply(this, arguments);
      if (isFeedApi(url)) {
        promise.then((res) => {
          res.clone().json()
            .then((data) => { const n = harvest(data); if (n) log('cached', n, 'video(s)'); })
            .catch(() => {});
        }).catch(() => {});
      }
      return promise;
    };
  }

  const nativeOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__injectorUrl = url;
    return nativeOpen.apply(this, arguments);
  };

  const nativeSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function () {
    if (isFeedApi(String(this.__injectorUrl))) {
      this.addEventListener('load', () => {
        try {
          const kind = this.responseType;
          if (kind && kind !== 'text' && kind !== 'json') return;
          const raw = kind === 'json' ? this.response : this.responseText;
          const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
          const n = harvest(data);
          if (n) log('cached', n, 'video(s)');
        } catch (e) {}
      });
    }
    return nativeSend.apply(this, arguments);
  };

  // ══════════════════════════════════════════
  // 2. DOM fallback (works on older/non-MSE playback)
  // ══════════════════════════════════════════

  function activeVideo() {
    const all = Array.prototype.slice
      .call(document.querySelectorAll('video'))
      .filter((v) => v.getClientRects().length > 0);
    if (!all.length) return null;

    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    const centred = all.filter((v) => {
      const r = v.getBoundingClientRect();
      return r.width > 80 && r.height > 80 &&
             r.left <= cx && r.right >= cx && r.top <= cy && r.bottom >= cy;
    });

    let pool = centred.length ? centred : all;
    const playing = pool.filter((v) => !v.paused);
    if (playing.length) pool = playing;

    return pool.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return rb.width * rb.height - ra.width * ra.height;
    })[0];
  }

  const absolute = (u) => (u && u.indexOf('//') === 0 ? location.protocol + u : u);

  const urlFromDom = () => {
    // Only the one on screen: another player would give you another video.
    const active = activeVideo();
    const ordered = active ? [active] : [];

    for (let i = 0; i < ordered.length; i++) {
      const video = ordered[i];
      const candidates = [video.currentSrc, video.src];
      video.querySelectorAll('source').forEach((source) => candidates.push(source.src));

      for (let j = 0; j < candidates.length; j++) {
        const url = absolute(candidates[j]);
        if (!url || url.indexOf('blob:') === 0) continue;
        if (/^https?:/i.test(url)) return url;
      }
    }
    return null;
  };

  // ══════════════════════════════════════════
  // 3. Resolve what to download for the video currently on screen.
  //
  // Priority: network-observed merged file > network-observed
  // video+audio pair > DOM src > API-harvest cache. The network watcher
  // only has data AFTER the browser actually requests segments, so if the
  // user never played/scrubbed the video, prompt them to do that.
  // ══════════════════════════════════════════

  const resolve = () => {
    try { if (window._ROUTER_DATA) harvest(window._ROUTER_DATA); } catch (e) {}

    const id = currentId();
    const cachedMeta = id && cache.get(id);
    const meta = {
      desc: cachedMeta ? cachedMeta.desc : '',
      author: cachedMeta ? cachedMeta.author : '',
      id: id || String(Date.now()),
    };

    // Douyin's own API payload carries the real aweme_id — trust it first
    // when present, since it can't be mis-tagged by scroll/prefetch timing
    // the way the network-observer's guessed id can.
    if (cachedMeta && cachedMeta.urls.length) {
      return Object.assign({}, meta, { urls: cachedMeta.urls.slice(), kind: 'merged' });
    }

    const bucket = id && mediaByVideo.get(id);
    if (bucket && bucket.merged.size) {
      return Object.assign({}, meta, { urls: Array.from(bucket.merged), kind: 'merged' });
    }
    if (bucket && (bucket.video.size || bucket.audio.size)) {
      return Object.assign({}, meta, {
        videoUrls: Array.from(bucket.video),
        audioUrls: Array.from(bucket.audio),
        kind: 'split',
      });
    }

    const playerUrl = urlFromDom();
    if (playerUrl) {
      return Object.assign({}, meta, { urls: [playerUrl], kind: 'merged' });
    }

    return null;
  };

  // ══════════════════════════════════════════
  // 4. Filename
  // ══════════════════════════════════════════

  const BACKSLASH = String.fromCharCode(92);
  const ILLEGAL = BACKSLASH + '/:*?"<>|';

  const slug = (value, max) => {
    const input = String(value || '');
    let out = '';
    let pendingSpace = false;
    for (let i = 0; i < input.length && out.length < max; i++) {
      const ch = input[i];
      if (ch.charCodeAt(0) < 32 || ch === ' ' || ILLEGAL.indexOf(ch) !== -1) {
        if (out.length && !pendingSpace) { out += ' '; pendingSpace = true; }
        continue;
      }
      out += ch;
      pendingSpace = false;
    }
    return out.trim();
  };

  const baseName = (info) => {
    const parts = ['douyin'];
    const author = slug(info.author, 30);
    const caption = slug(info.desc, 50);
    if (author) parts.push(author);
    if (caption) parts.push(caption);
    parts.push(info.id);
    return parts.join('_');
  };

  const fileName = (info, suffix) => {
    const base = baseName(info);
    return (suffix ? base + '_' + suffix : base) + '.mp4';
  };

  // ══════════════════════════════════════════
  // 4b. Minimal ZIP writer (STORE only — no compression, no deps).
  //
  // Needed because triggering two a.click() downloads from one button
  // press gets the second one silently blocked by the browser's
  // "multiple automatic downloads" protection (the user-gesture context
  // is gone by the time the second network fetch resolves). Bundling
  // both files into one .zip means only a single download fires.
  // ══════════════════════════════════════════

  const crcTable = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
    return table;
  })();

  const crc32 = (bytes) => {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      crc = crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  };

  const dosDateTime = () => {
    const d = new Date();
    const time = ((d.getHours() & 0x1F) << 11) | ((d.getMinutes() & 0x3F) << 5) | ((d.getSeconds() >> 1) & 0x1F);
    const date = (((d.getFullYear() - 1980) & 0x7F) << 9) | (((d.getMonth() + 1) & 0xF) << 5) | (d.getDate() & 0x1F);
    return { time, date };
  };

  // entries: [{ name, blob }] -> Blob (application/zip)
  const buildZip = async (entries) => {
    const encoder = new TextEncoder();
    const localChunks = [];
    const centralChunks = [];
    let offset = 0;
    const { time, date } = dosDateTime();

    for (const entry of entries) {
      const nameBytes = encoder.encode(entry.name);
      const dataBytes = new Uint8Array(await entry.blob.arrayBuffer());
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0, true);
      local.setUint16(8, 0, true); // STORE = no compression
      local.setUint16(10, time, true);
      local.setUint16(12, date, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, size, true);
      local.setUint32(22, size, true);
      local.setUint16(26, nameBytes.length, true);
      local.setUint16(28, 0, true);

      localChunks.push(new Uint8Array(local.buffer), nameBytes, dataBytes);

      const central = new DataView(new ArrayBuffer(46));
      central.setUint32(0, 0x02014b50, true);
      central.setUint16(4, 20, true);
      central.setUint16(6, 20, true);
      central.setUint16(8, 0, true);
      central.setUint16(10, 0, true);
      central.setUint16(12, time, true);
      central.setUint16(14, date, true);
      central.setUint32(16, crc, true);
      central.setUint32(20, size, true);
      central.setUint32(24, size, true);
      central.setUint16(28, nameBytes.length, true);
      central.setUint16(30, 0, true);
      central.setUint16(32, 0, true);
      central.setUint16(34, 0, true);
      central.setUint16(36, 0, true);
      central.setUint32(38, 0, true);
      central.setUint32(42, offset, true);

      centralChunks.push(new Uint8Array(central.buffer), nameBytes);
      offset += local.buffer.byteLength + nameBytes.length + dataBytes.length;
    }

    const centralStart = offset;
    const centralSize = centralChunks.reduce((sum, c) => sum + c.length, 0);

    const eocd = new DataView(new ArrayBuffer(22));
    eocd.setUint32(0, 0x06054b50, true);
    eocd.setUint16(4, 0, true);
    eocd.setUint16(6, 0, true);
    eocd.setUint16(8, entries.length, true);
    eocd.setUint16(10, entries.length, true);
    eocd.setUint32(12, centralSize, true);
    eocd.setUint32(16, centralStart, true);
    eocd.setUint16(20, 0, true);

    return new Blob([...localChunks, ...centralChunks, new Uint8Array(eocd.buffer)], { type: 'application/zip' });
  };

  // ══════════════════════════════════════════
  // 5. Fetch -> Blob -> save
  // ══════════════════════════════════════════

  const toBlob = async (url, onProgress) => {
    const res = await fetch(location.protocol === 'https:' ? absolute(url).replace(/^http:/i, 'https:') : absolute(url));
    if (!res.ok) throw new Error('HTTP ' + res.status);
    if (/^(text|application\\/json)/.test(res.headers.get('content-type') || '')) throw new Error('not a video');

    const total = Number(res.headers.get('content-length') || 0);
    if (!res.body || !total) return await res.blob();

    const reader = res.body.getReader();
    const chunks = [];
    let received = 0;
    for (;;) {
      const step = await reader.read();
      if (step.done) break;
      chunks.push(step.value);
      received += step.value.length;
      onProgress(Math.min(99, Math.round((received * 100) / total)));
    }
    return new Blob(chunks, { type: res.headers.get('content-type') || 'video/mp4' });
  };

  const save = (blob, name) => {
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
  };

  // ══════════════════════════════════════════
  // 6. Floating button, isolated in a shadow root
  // ══════════════════════════════════════════

  const STYLE = \`
    .btn {
      width: 48px; height: 48px;
      border: none; border-radius: 0;
      background: #ff6b1a; color: #0d0d0d;
      font: 600 18px/1 system-ui, -apple-system, "Segoe UI", sans-serif;
      cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      transition: transform .15s ease, background .15s ease;
    }
    .btn:hover { transform: scale(1.08); }
    .btn.busy  { background: #e4e4e1; font-size: 13px; cursor: progress; }
    .btn.done  { background: #e4e4e1; }
    .btn.error { background: #b3261e; color: #fff; }

    .note {
      position: absolute; left: 0; bottom: 58px;
      width: 260px; padding: 10px 12px;
      border-radius: 0;
      background: #0d0d0d; color: #ffffff;
      font: 12px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
      opacity: 0; transform: translateY(6px); pointer-events: none;
      transition: opacity .2s ease, transform .2s ease;
    }
    .note.show { opacity: 1; transform: translateY(0); pointer-events: auto; }
    .note a { display: block; margin-top: 6px; color: #ff6b1a; font-weight: 600; }
  \`;

  const host = document.createElement('div');
  host.id = 'injector-dy-saver';
  host.style.cssText = 'position:fixed;left:18px;bottom:18px;z-index:2147483646;';

  const root = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(STYLE);
  const saveButton = document.createElement('button');
  saveButton.className = 'btn';
  saveButton.type = 'button';
  saveButton.title = 'Save this video';
  saveButton.setAttribute('aria-label', 'Save this video');
  const noteBox = document.createElement('div');
  noteBox.className = 'note';
  noteBox.setAttribute('role', 'status');
  root.adoptedStyleSheets = [sheet];
  root.append(saveButton, noteBox);

  const btn = root.querySelector('.btn');
  const note = root.querySelector('.note');

  let busy = false;
  let resetTimer = 0;
  let noteTimer = 0;

  const setState = (state, percent) => {
    clearTimeout(resetTimer);
    btn.className = 'btn ' + state;
    if (state === 'busy') {
      btn.textContent = (percent || 0) + '%';
    } else if (state === 'done') {
      btn.textContent = '✓';
      resetTimer = setTimeout(() => setState('idle'), 2500);
    } else if (state === 'error') {
      btn.textContent = '✕';
      resetTimer = setTimeout(() => setState('idle'), 4000);
    } else {
      btn.textContent = '⬇';
    }
  };

  const say = (text, link) => {
    clearTimeout(noteTimer);
    note.textContent = text;
    if (link) {
      const a = document.createElement('a');
      a.href = link;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = 'Open the video';
      note.append(a);
    }
    note.classList.add('show');
    noteTimer = setTimeout(() => note.classList.remove('show'), link ? 20000 : 8000);
  };

  const downloadOne = async (url, name, onProgress) => {
    const blob = await toBlob(url, onProgress);
    save(blob, name);
  };

  const run = async () => {
    if (busy) return;

    const info = resolve();
    if (!info) {
      setState('error');
      say('No video found yet. Replay it or scroll away and back, then press again. The link only appears once the video starts loading.');
      return;
    }

    busy = true;
    setState('busy', 0);

    // Case 1: a single merged (video+audio in one file) URL is available —
    // same simple path as before.
    if (info.kind === 'merged') {
      let lastError = null;
      for (let i = 0; i < info.urls.length; i++) {
        try {
          await downloadOne(info.urls[i], fileName(info), (p) => setState('busy', p));
          busy = false;
          setState('done');
          log('saved', fileName(info));
          return;
        } catch (err) {
          lastError = err;
          log('mirror failed', info.urls[i], err && err.message);
        }
      }
      busy = false;
      setState('error');
      say('Could not save it directly (' + ((lastError && lastError.message) || 'network') +
          '). Open it, then right-click the video and choose "Save video as...".', absolute(info.urls[0]));
      return;
    }

    // Case 2: Douyin served video and audio as separate adaptive streams.
    // We can't trigger two a.click() downloads from one button press —
    // the browser blocks the second one because the user-gesture context
    // expires while we await the network fetch in between. So instead
    // we fetch both tracks first, then bundle them into a single .zip
    // and trigger exactly one download. Mux afterwards with ffmpeg:
    //   ffmpeg -i *_video.mp4 -i *_audio.mp4 -c copy out.mp4
    try {
      const parts = [];
      if (info.videoUrls && info.videoUrls.length) {
        const blob = await toBlob(info.videoUrls[0], (p) => setState('busy', Math.round(p / 2)));
        parts.push({ name: fileName(info, 'video'), blob });
      }
      if (info.audioUrls && info.audioUrls.length) {
        const blob = await toBlob(info.audioUrls[0], (p) => setState('busy', 50 + Math.round(p / 2)));
        parts.push({ name: fileName(info, 'audio'), blob });
      }
      if (!parts.length) throw new Error('no media found');

      const zipBlob = await buildZip(parts);
      save(zipBlob, baseName(info) + '.zip');
      busy = false;
      setState('done');
      say('Douyin sent picture and sound separately, so both are in one .zip. To join them: ffmpeg -i *_video.mp4 -i *_audio.mp4 -c copy out.mp4');
      log('saved zip (video+audio) for', info.id);
    } catch (err) {
      busy = false;
      setState('error');
      say('Download failed: ' + (err && err.message || 'network'));
    }
  };

  btn.addEventListener('click', run);

  const mount = () => {
    if (!host.isConnected && document.body) document.body.appendChild(host);
  };

  mount();
  setState('idle');
  setInterval(mount, 4000);

  window.__injectorDouyinSaver = { mount: mount };
  log('ready — click the button to save the video you are watching');
})();`,
  },

  // ══════════════════════════════════════════
  // 💾 LOCAL STORAGE BACKUP
  // ══════════════════════════════════════════

  localStorage: {
    name: "Local Storage Backup & Restore",
    description:
      "Saves what a site keeps in localStorage to a file, and puts it back later. Works around sites that send you elsewhere to sign in.",
    category: "Site data",
    version: 1,
    verified: true,
    code: `(function localStorageBackupAndRestore() {
  'use strict';

  const ID = 'injector-ls';
  // Injector runs scripts again when an app changes page; open one window only.
  if (document.getElementById(ID)) return;
  if (window.__injectorStorage && !(typeof injectorRun !== 'undefined' && injectorRun.manual)) return;
  window.__injectorStorage = true;

  // ── Window, in a shadow root so the site's CSS cannot touch it ──
  const host = document.createElement('div');
  host.id = ID;
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483646';
  const root = host.attachShadow({ mode: 'open' });
  // A constructed sheet also works on sites that forbid inline styles.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(\`
    * { box-sizing: border-box; }
    .shade { position: fixed; inset: 0; display: grid; place-items: center; padding: 16px; background: rgba(13, 13, 13, .55); color: #0d0d0d; color-scheme: light; font: 14px/1.5 system-ui, sans-serif; }
    .box { width: min(560px, 100%); max-height: 100%; overflow-y: auto; padding: 24px; background: #e4e4e1; border: 1px solid #0d0d0d; }
    .top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
    h2 { margin: 0; font-size: 19px; line-height: 1.3; }
    p { margin: 0 0 16px; color: #4a4a47; }
    h3 { margin: 0 0 4px; font-size: 15px; }
    section + section { margin-top: 22px; padding-top: 18px; border-top: 1px solid #0d0d0d; }
    details { margin-bottom: 14px; }
    summary { margin-bottom: 8px; cursor: pointer; }
    label, .label { display: block; margin-bottom: 6px; font-weight: 600; }
    input { display: block; width: 100%; margin: 0 0 16px; font: inherit; }
    textarea { display: block; width: 100%; height: 130px; margin: 0 0 12px; padding: 10px; border: 1px solid #8a8a85; border-radius: 0; background: #f1f1ee; color: #0d0d0d; font: 12px/1.5 ui-monospace, Consolas, monospace; resize: vertical; }
    .note { margin: 0 0 12px; padding: 10px 12px; background: #d4d4cf; color: #0d0d0d; overflow-wrap: anywhere; white-space: pre-line; }
    .note.bad { background: #0d0d0d; color: #fff; }
    .note[hidden] { display: none; }
    .do { display: flex; flex-wrap: wrap; gap: 8px; }
    button { min-height: 40px; padding: 8px 16px; border: 1px solid #0d0d0d; border-radius: 0; background: transparent; color: #0d0d0d; font: 600 14px system-ui, sans-serif; cursor: pointer; }
    button:hover { background: #d4d4cf; }
    button.main { background: #ff6b1a; }
    button[hidden] { display: none; }
    button:disabled { border-color: #8a8a85; background: #d4d4cf; color: #565652; cursor: not-allowed; }
    .top button { min-height: 32px; padding: 0 8px; border: 0; font-size: 20px; }
    :focus-visible { outline: 2px solid #0d0d0d; outline-offset: 2px; }
  \`);
  root.adoptedStyleSheets = [sheet];

  const make = (tag, props, ...children) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children);
    return el;
  };
  const close = () => {
    host.remove();
    document.removeEventListener('keydown', onKey, true);
  };
  const onKey = (event) => {
    if (event.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey, true);
  const show = (title, ...content) => {
    const x = make('button', { type: 'button', onclick: close }, '×');
    x.setAttribute('aria-label', 'Close');
    const box = make('div', { className: 'box' }, make('div', { className: 'top' }, make('h2', {}, title), x), ...content);
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', title);
    const shade = make('div', { className: 'shade' }, box);
    shade.addEventListener('click', (event) => {
      if (event.target === shade) close();
    });
    root.append(shade);
    document.body.append(host);
  };

  // ── Backup ──
  const saved = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    saved[key] = localStorage.getItem(key);
  }
  const count = Object.keys(saved).length;

  // Without a session, many sites send you to a sign-in page on another domain
  // before you can restore anything. Remember a plain file of this site, such
  // as its manifest or stylesheet: opening that does not start the app.
  const plainFile = async () => {
    const links = [
      ...document.querySelectorAll('link[rel="manifest"], link[rel~="icon"], link[rel="stylesheet"], script[src]'),
    ].map((el) => el.href || el.src);
    const own = [...new Set(links)].filter((url) => url.startsWith(location.origin + '/')).slice(0, 6);
    const checks = await Promise.all(own.map(async (url) => {
      try {
        const answer = await fetch(url, { method: 'HEAD', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(3000) });
        const type = answer.headers.get('content-type') || '';
        const plain = /^(text\\/(css|javascript|plain)|application\\/(json|javascript|manifest\\+json)|image\\/(png|jpeg|gif|webp|x-icon|vnd\\.microsoft\\.icon))\\b/.test(type);
        return answer.ok && plain && !answer.headers.get('content-disposition');
      } catch (e) { return false; }
    }));
    const found = own.find((url, i) => checks[i]);
    return found ? new URL(found).pathname : '';
  };
  const looking = count ? plainFile() : null;
  const backup = async () => JSON.stringify({
    schema: 'injector-storage-backup', version: 1, origin: location.origin, plainFile: await looking, localStorage: saved,
  }, null, 2);

  const download = make('button', { id: 'wc-ex-dl', type: 'button', className: 'main' }, 'Download backup');
  download.onclick = async () => {
    const url = URL.createObjectURL(new Blob([await backup()], { type: 'application/json' }));
    make('a', { href: url, download: 'injector-storage-' + location.hostname + '-' + Date.now() + '.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const copy = make('button', { id: 'wc-ex-copy', type: 'button' }, 'Copy');
  copy.onclick = async () => {
    const done = await navigator.clipboard.writeText(await backup()).then(() => true, () => false);
    copy.textContent = done ? 'Copied' : 'Copy failed';
    setTimeout(() => { copy.textContent = 'Copy'; }, 2000);
  };

  // ── Restore ──
  let ready = null;
  const plainPage = document.contentType !== 'text/html';
  const note = make('div', { className: 'note', id: 'wc-im-preview', hidden: true });
  note.setAttribute('role', 'status');
  const text = make('textarea', { id: 'wc-im-input', placeholder: 'Paste backup JSON', spellcheck: false });
  text.setAttribute('aria-label', 'Backup contents');
  const file = make('input', { id: 'wc-im-file', type: 'file', accept: '.json,application/json' });
  const apply = make('button', { id: 'wc-im-apply', type: 'button', className: 'main', disabled: true }, plainPage ? 'Restore and open the site' : 'Restore and reload');

  const go = make('button', { id: 'wc-im-go', type: 'button', className: 'main', hidden: true });

  const say = (message, bad) => {
    note.hidden = !message;
    note.textContent = message;
    note.classList.toggle('bad', Boolean(bad));
  };
  const check = () => {
    ready = null;
    apply.disabled = true;
    apply.hidden = false;
    go.hidden = true;
    if (!text.value.trim()) return say('');
    let backup = null;
    try { backup = JSON.parse(text.value); } catch (e) {}
    const items = backup && backup.schema === 'injector-storage-backup' && backup.version === 1 && backup.localStorage;
    if (!items || typeof items !== 'object' || !Object.values(items).every((value) => typeof value === 'string')) return say('This is not a Local Storage Backup file.', true);
    if (backup.origin !== location.origin) {
      let there = null;
      try { there = new URL(backup.origin); } catch (e) {}
      if (!there || !/^https?:$/.test(there.protocol)) return say('This backup does not say which site it is from.', true);
      // The path comes from a file, so it must stay on the site it names.
      let target = new URL('/manifest.json', there);
      try {
        const path = new URL(String(backup.plainFile || ''), there);
        if (backup.plainFile && path.origin === there.origin) target = path;
      } catch (e) {}
      go.textContent = 'Go to ' + there.host;
      go.onclick = () => { location.href = target.href; };
      go.hidden = false;
      apply.hidden = true;
      return say('This backup is for ' + there.host + ', but you are on ' + location.host + '. If ' + there.host +
        ' keeps sending you here to sign in, use the button below. It opens a plain file of that site, which does not redirect. Then press Run again there.' +
        (backup.plainFile ? '' : '\\n\\nThis is an older backup, so the file is a guess. If you end up here again, make a new backup.'));
    }
    ready = items;
    apply.disabled = false;
    {
      const n = Object.keys(items).length;
      say('Ready: ' + n + (n === 1 ? ' item' : ' items') + ' for ' + backup.origin + '.');
    }
  };
  text.oninput = check;
  file.onchange = async () => {
    if (!file.files[0]) return;
    text.value = await file.files[0].text();
    check();
  };
  apply.onclick = () => {
    if (!ready) return;
    const items = Object.entries(ready);
    const write = () => items.filter(([key, value]) => {
      try { localStorage.setItem(key, value); } catch (e) { return true; }
      return false;
    }).length;
    const skipped = write();
    apply.disabled = true;
    say('Restored.' + (skipped ? ' ' + skipped + ' items did not fit.' : '') + (plainPage ? ' Opening the site…' : ' Reloading…'));
    setTimeout(() => {
      // The app is still running and may have put its own values back, also
      // while it closes.
      write();
      window.addEventListener('pagehide', write);
      if (plainPage) location.assign('/');
      else location.reload();
    }, 1200);
  };

  const paste = make('details', {}, make('summary', {}, 'Or paste its contents'), text);
  show('Local Storage',
    make('section', {}, make('h3', {}, 'Back up'),
      ...(count
        ? [make('p', {}, count + (count === 1 ? ' item' : ' items') + ' on ' + location.host + '. Keep the file to yourself: it can hold sign-in details.'),
          make('div', { className: 'do' }, download, copy)]
        : [make('p', {}, 'Nothing is stored on ' + location.host + ' yet.')])),
    make('section', {}, make('h3', {}, 'Restore'),
      make('p', {}, 'Use a backup of this same site that you made yourself. Items with the same name are replaced.'),
      make('label', { htmlFor: 'wc-im-file' }, 'Choose the backup file'), file, paste, note,
      make('div', { className: 'do' }, apply, go)));
})();`,
  },

  clearThisSite: {
    name: "Clear This Site",
    description:
      "Clears the cache, cookies and stored data of the website you are on, and of no other. Fixes pages that look old, hang or do not let you sign in.",
    category: "Site data",
    version: 1,
    verified: true,
    code: `// Leave "Run automatically" off. Open the website, then press Run in the
// Injector popup. Other websites, saved passwords and history stay.
(async () => {
  // Other addresses to clear together with this one, for example
  // ['https://accounts.example.com'] when you sign in on another address.
  const ALSO = [];

  if (!injectorRun.manual) return;

  const { panel, toast } = Injector.ui;
  if (!/^https?:$/.test(location.protocol)) return toast('This only works on websites.');

  // Chrome would clear your normal windows instead of the private one.
  const tabs = await Injector.chrome.tabs.query({});
  if (tabs.find((tab) => tab.id === injectorRun.tabId)?.incognito) return toast('A private window forgets everything by itself. Close all private windows, then open a new one.', { seconds: 10 });

  const originOf = (address) => {
    try {
      const url = new URL(address, location.href);
      return /^https?:$/.test(url.protocol) ? url.origin : '';
    } catch {
      return '';
    }
  };
  const others = tabs.filter((tab) => tab.id !== injectorRun.tabId && originOf(tab.url || '') === location.origin).length;

  // Websites often keep their pictures and code on other addresses.
  const filesFrom = () => performance.getEntriesByType('resource').map((entry) => originOf(entry.name)).filter(Boolean);

  // ── The page's own boxes. Settings of Injector scripts stay ──
  const isOurs = (key) => /^_*injector/i.test(key);
  const boxes = () => ['localStorage', 'sessionStorage'].flatMap((name) => {
    try {
      return [window[name]];
    } catch {
      return []; // blocked by the browser's settings
    }
  });
  const readOurs = (box) => Object.keys(box).filter(isOurs).map((key) => [key, box.getItem(key)]);
  const emptyBox = (box, ours) => {
    Object.keys(box).filter((key) => !isOurs(key)).forEach((key) => box.removeItem(key));
    ours.forEach(([key, value]) => box.setItem(key, value));
  };

  // Many pages save once more while they close, which would bring it all back.
  // This page is about to go, so it may no longer write.
  const holdStill = () => Injector.chrome.userScripts.execute({
    target: { tabId: injectorRun.tabId },
    world: 'MAIN',
    injectImmediately: true,
    js: [{ code: \`(() => {
      Storage.prototype.setItem = () => {};
      for (const name of ['localStorage', 'sessionStorage']) {
        const none = { getItem: () => null, setItem() {}, removeItem() {}, clear() {}, key: () => null };
        try { Object.defineProperty(window, name, { configurable: true, get: () => none }); } catch {}
      }
      try { Object.defineProperty(document, 'cookie', { configurable: true, get: () => '', set() {} }); } catch {}
    })()\` }],
  });

  const clear = async ({ files, cookies, data }, win) => {
    if (!files && !cookies && !data) throw new Error('Tick at least one.');
    win.say('Clearing…');
    const site = [...new Set([location.origin, ...ALSO.map(originOf).filter(Boolean)])];
    const kept = boxes().map((box) => [box, readOurs(box)]);

    if (files) await Injector.chrome.browsingData.remove({ origins: [...new Set([...site, ...filesFrom()])] }, { cache: true });
    if (cookies || data) {
      await holdStill();
      try {
        await Injector.chrome.browsingData.remove({ origins: site }, {
          ...(cookies && { cookies: true }),
          ...(data && { localStorage: true, indexedDB: true, cacheStorage: true, serviceWorkers: true, fileSystems: true }),
        });
      } finally {
        if (data) kept.forEach(([box, ours]) => emptyBox(box, ours));
      }
    }
    // A normal reload can still use files this tab has in memory.
    await Injector.chrome.tabs.reload(injectorRun.tabId, { bypassCache: Boolean(files) });
  };

  const win = panel({
    title: 'Clear this site',
    text: 'Only ' + location.host + '. Other websites, saved passwords and history stay.' +
      (others ? '\\nIt is open in ' + (others === 1 ? 'another tab too. Close it first, or it' : others + ' other tabs too. Close them first, or they') + ' may put things back.' : ''),
    fields: {
      files: { label: 'Saved files (cache)', value: true, hint: 'Helps when a website looks old or broken. You stay signed in.' },
      cookies: { label: 'Cookies', value: true, hint: 'Signs you out, also on other addresses of the same website.' },
      data: { label: 'Stored data', value: true, hint: 'Settings, drafts and offline pages. May sign you out too.' },
    },
    buttons: { 'Clear and reload': (values) => clear(values, win) },
  });
})();`,
  },

  moveLogin: {
    name: "Move a Login",
    description:
      "Opens an account in another browser without typing its password there. Saves the login of this website to a file, with or without a password.",
    category: "Site data",
    version: 2,
    verified: true,
    code: `// Leave "Run automatically" off. Open the website, then press Run in the
// Injector popup. Save a login in one browser, load the file in the other.
(() => {
  // Other addresses whose cookies belong to this login, for example
  // ['accounts.example.com'] when you sign in on another website.
  const ALSO = [];
  // How long a saved file can be used: hours, and the text for it.
  const LIFETIMES = [['1', '1 hour'], ['24', '1 day'], ['168', '7 days']];

  if (!injectorRun.manual) return;

  const { panel, confirm } = Injector.ui;
  const canLock = Boolean(crypto.subtle); // not on http:// websites
  const host = location.hostname;

  // ── Cookies ──
  const bare = (name) => name.replace(/^www[.]/, '');
  const domainOf = (cookie) => String(cookie?.domain || '').replace(/^[.]/, '').toLowerCase();
  const under = (name, domain) => name === domain || name.endsWith('.' + domain);
  // A cookie of this address, of a part of it, or of the address it is part of.
  const belongs = (cookie, name) => {
    const domain = domainOf(cookie);
    if (!domain || !(under(domain, bare(name)) || under(name, domain))) return false;
    const top = cookie.partitionKey?.topLevelSite;
    if (!top) return true;
    try {
      return under(host, new URL(top).hostname);
    } catch {
      return false;
    }
  };

  // A private window keeps its cookies apart from the other windows.
  const findStore = async () => {
    const stores = await Injector.chrome.cookies.getAllCookieStores();
    return stores.find((store) => store.tabIds.includes(injectorRun.tabId))?.id;
  };

  const cookiesOf = async (names, storeId) => {
    const found = new Map();
    for (const name of names) {
      const address = location.protocol + '//' + name;
      const questions = [{ url: address + '/' }, { domain: bare(name) }];
      if (name === host) questions.push({ url: location.href });
      for (const question of questions) {
        const cookies = await Injector.chrome.cookies.getAll({ ...question, partitionKey: {}, ...(storeId && { storeId }) });
        cookies.filter((cookie) => belongs(cookie, name)).forEach((cookie) => {
          found.set(JSON.stringify([cookie.name, cookie.domain, cookie.path, cookie.partitionKey]), cookie);
        });
      }
    }
    return [...found.values()];
  };

  const urlOf = (cookie) => (cookie.secure ? 'https:' : location.protocol) + '//' + domainOf(cookie) + (cookie.path || '/');
  const removeCookies = async (cookies, storeId) => {
    for (const cookie of cookies) {
      const { name, partitionKey } = cookie;
      await Injector.chrome.cookies.remove({ url: urlOf(cookie), name, ...(partitionKey && { partitionKey }), ...(storeId && { storeId }) });
    }
  };
  // Returns the names of the cookies the browser refused.
  const setCookies = async (cookies, storeId) => {
    const refused = [];
    for (const cookie of cookies) {
      const { name, value, path = '/', partitionKey, expirationDate } = cookie;
      const details = {
        url: urlOf(cookie), name, value, path,
        secure: Boolean(cookie.secure), httpOnly: Boolean(cookie.httpOnly), sameSite: cookie.sameSite || 'unspecified',
        // A cookie for one address only must not name a domain.
        ...(!cookie.hostOnly && { domain: cookie.domain }),
        ...(!cookie.session && expirationDate && { expirationDate }),
        ...(partitionKey && { partitionKey }),
        ...(storeId && { storeId }),
      };
      const done = await Injector.chrome.cookies.set(details).catch(() => null);
      if (!done) refused.push(name);
    }
    return refused;
  };

  // ── What the page itself keeps. Injector's own settings stay where they are ──
  const isOurs = (key) => /^_*injector/i.test(key);
  const readBox = (box) => Object.fromEntries(Object.keys(box).filter((key) => !isOurs(key)).map((key) => [key, box.getItem(key)]));
  const writeBox = (box, items) => {
    Object.keys(box).filter((key) => !isOurs(key)).forEach((key) => box.removeItem(key));
    Object.entries(items).forEach(([key, value]) => box.setItem(key, value));
  };

  // ── The file. With a password: AES-GCM, key from PBKDF2 with 600,000 rounds ──
  const SCHEMA = 'injector-login';
  const bytes = (text) => new TextEncoder().encode(text);
  const toText = (data) => {
    let out = '';
    for (const byte of new Uint8Array(data)) out += String.fromCharCode(byte);
    return btoa(out);
  };
  const fromText = (text) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
  // Readable without the password, but cannot be changed unnoticed.
  const label = (file) => bytes(JSON.stringify([file.schema, file.version, file.site, file.made, file.until]));
  const keyFor = async (password, salt, use) => {
    const raw = await crypto.subtle.importKey('raw', bytes(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, raw, { name: 'AES-GCM', length: 256 }, false, [use]);
  };

  const pack = async (login, password, hours) => {
    const made = Date.now();
    const file = { schema: SCHEMA, version: 1, site: location.origin, made, until: made + hours * 3600000, locked: Boolean(password) };
    if (!password) return JSON.stringify({ ...file, login }, null, 1);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await keyFor(password, salt, 'encrypt');
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: label(file) }, key, bytes(JSON.stringify(login)));
    return JSON.stringify({ ...file, salt: toText(salt), iv: toText(iv), data: toText(data) }, null, 1);
  };

  const unpack = async (text, password) => {
    let file = null;
    try {
      file = JSON.parse(text);
    } catch {}
    if (file?.schema !== SCHEMA) throw new Error('This is not a login file.');
    if (file.version !== 1) throw new Error('This file is from a newer version of this script.');
    if (file.site !== location.origin) throw new Error('This file is for ' + file.site + '. Open that website and press Run there.');
    if (!(file.until > Date.now())) throw new Error('This file has expired. Ask for a new one.');
    let login = file.login;
    if (file.locked) {
      if (!canLock) throw new Error('This website has no https, so the browser cannot open a file with a password here.');
      if (!password) throw new Error('This file needs its password.');
      try {
        const key = await keyFor(password, fromText(file.salt), 'decrypt');
        login = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromText(file.iv), additionalData: label(file) }, key, fromText(file.data))));
      } catch {
        throw new Error('That password does not open this file.');
      }
    }
    const isMap = (given) => given && typeof given === 'object' && !Array.isArray(given) && Object.values(given).every((value) => typeof value === 'string');
    if (!login || !Array.isArray(login.cookies) || !isMap(login.local) || !isMap(login.session)) throw new Error('This file is damaged.');
    return login;
  };

  // Easy to read out loud: no 0 and o, no 1, l and i. About 59 bits.
  const newPassword = () => {
    const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
    const picked = [];
    while (picked.length < 12) {
      const [n] = crypto.getRandomValues(new Uint8Array(1));
      if (n < 248) picked.push(letters[n % 31]);
    }
    return [0, 4, 8].map((at) => picked.slice(at, at + 4).join('')).join('-');
  };

  // ── Save ──
  const save = async ({ password = '', hours }, win) => {
    password = password.trim();
    if (password && password.length < 8) throw new Error('Use at least 8 characters, or leave the password empty.');
    const cookies = await cookiesOf([host, ...ALSO], await findStore());
    const login = { path: location.pathname, cookies, local: readBox(localStorage), session: readBox(sessionStorage) };
    const databases = await indexedDB.databases().catch(() => []);
    const elsewhere = databases.length > 0;
    if (!cookies.length && !Object.keys(login.local).length && !Object.keys(login.session).length) {
      throw new Error(elsewhere ? 'This website keeps its data in IndexedDB, which this script does not copy.' : 'This website keeps nothing here. Are you signed in?');
    }
    const url = URL.createObjectURL(new Blob([await pack(login, password, Number(hours))], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: 'injector-login-' + host + '.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    win.say('Saved. ' + (password ? 'Send the password another way than the file, for example by phone.' : 'Anyone who gets this file can use it. Delete it after use.') +
      (elsewhere ? ' This website also uses IndexedDB, which is not in the file. Try the file before you count on it.' : ''));
  };

  const openSave = () => {
    const win = panel({
      title: 'Save this login',
      text: 'Whoever opens the file is signed in as you on ' + host + '. Give it only to someone you would trust with the account.' +
        (canLock ? '' : ' This website has no https, so the file cannot have a password.'),
      fields: {
        ...(canLock && { password: { label: 'Password for the file', value: newPassword(), hint: 'Only for this file. Empty means no password.' } }),
        hours: { label: 'The file works for', options: LIFETIMES, value: '24' },
      },
      buttons: {
        'Save the file': (values) => save(values, win),
        ...(canLock && { 'Copy password': async (values) => {
          await navigator.clipboard.writeText(values.password.trim());
          win.say('Password copied.');
        } }),
      },
    });
  };

  // ── Load ──
  const load = async (file, password) => {
    if (!file) throw new Error('Choose the file first.');
    const login = await unpack(await file.text(), password.trim());
    const now = Date.now() / 1000;
    const alive = login.cookies.filter((cookie) => cookie.session || !(cookie.expirationDate < now));

    const names = [host, ...ALSO];
    const isKnown = (cookie) => names.some((name) => belongs(cookie, name));
    const others = [...new Set(alive.filter((cookie) => !isKnown(cookie)).map(domainOf).filter(Boolean))];
    if (others.length && (await confirm({ title: 'Load cookies of other websites too?', text: 'The file also has cookies of ' + others.join(', ') + '. They replace yours there.', yes: 'Load them', no: 'Leave them out' }))) names.push(...others);
    const cookies = alive.filter(isKnown);

    // The path comes from the file, so it must stay on this website.
    const target = location.origin + (/^[/](?![/])/.test(login.path || '') ? login.path : '/');
    const storeId = await findStore();
    const old = { cookies: await cookiesOf(names, storeId), local: readBox(localStorage), session: readBox(sessionStorage) };
    try {
      // Two logins mixed together often work as neither, so the old one goes.
      await removeCookies(old.cookies, storeId);
      const refused = await setCookies(cookies, storeId);
      if (refused.length) {
        const go = refused.length < cookies.length && (await confirm({ title: 'Continue without some parts?', text: 'The browser refused: ' + refused.slice(0, 6).join(', ') + (refused.length > 6 ? ' and more' : '') + '. You may not be signed in.', yes: 'Continue', no: 'Undo' }));
        if (!go) throw new Error('The browser refused parts of this login.');
      }
      // Last, so the page has no time to write its own data over it.
      writeBox(localStorage, login.local);
      writeBox(sessionStorage, login.session);
    } catch (error) {
      const lost = await cookiesOf(names, storeId).then((added) => removeCookies(added, storeId)).then(() => setCookies(old.cookies, storeId)).catch(() => ['?']);
      try {
        writeBox(localStorage, old.local);
        writeBox(sessionStorage, old.session);
      } catch {
        lost.push('?');
      }
      throw new Error(error.message + (lost.length ? ' Your own login could not be put back completely. Sign in again if you need it.' : ' Your own login was put back.'));
    }
    location.replace(target);
  };

  const openLoad = () => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
    input.setAttribute('aria-label', 'Login file');
    panel({
      title: 'Load a login',
      text: 'You will be signed in to ' + host + ' as the person who made the file. It replaces your own login here.',
      content: input,
      fields: { password: { label: 'Password of the file', type: 'password', hint: 'Leave it empty if the file has none.' } },
      buttons: { 'Sign in': ({ password }) => load(input.files[0], password) },
    });
  };

  const start = panel({
    title: 'Move a login',
    text: 'Open an account in another browser without typing its password there. The login travels in a file and is sent nowhere.',
    buttons: {
      'Save this login': () => { start.close(); openSave(); },
      'Load a login': { kind: 'main', run: () => { start.close(); openLoad(); } },
    },
  });
})();`,
  },

  telegramNotificationSample: {
    name: "Telegram Notification Sample",
    description:
      "Send a test message through Injector's approved request API. Add your bot token and chat ID before enabling it.",
    category: "Notifications",
    version: 1,
    verified: true,
    executionContext: "isolated",
    networkPermissions: ["https://api.telegram.org"],
    code: `(async function telegramNotificationSample() {
  'use strict';

  // Create a bot with @BotFather and send it any message, then replace both values.
  const BOT_TOKEN = 'PASTE_YOUR_BOT_TOKEN';
  const CHAT_ID = 'PASTE_YOUR_CHAT_ID';

  // One message per visit, not one for every page an app shows. Run in the
  // popup always sends.
  const manual = typeof injectorRun !== 'undefined' && injectorRun.manual;
  if (window.__injectorTelegram && !manual) return;
  window.__injectorTelegram = true;

  /** A short message in the corner of the page. */
  const say = (text) => {
    console.log('[Injector] ' + text);
    document.getElementById('injector-telegram')?.remove();
    const note = document.createElement('div');
    note.id = 'injector-telegram';
    note.setAttribute('role', 'status');
    note.style.cssText = 'all:initial;position:fixed;left:16px;bottom:16px;z-index:2147483646;max-width:360px;padding:12px 14px;border:1.5px solid #0d0d0d;background:#e4e4e1;color:#0d0d0d;font:14px/1.45 system-ui,sans-serif';
    note.textContent = text;
    document.body.append(note);
    setTimeout(() => note.remove(), 8000);
  };

  if (/^PASTE_/.test(BOT_TOKEN) || /^PASTE_/.test(CHAT_ID)) {
    say('Telegram: add your bot token and chat ID at the top of the script first.');
    return;
  }

  // Telegram rejects the whole message if a title contains a bare < or &.
  const safe = (text) => String(text).slice(0, 1000).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const message = [
    '<b>Injector test message</b>',
    'Page: ' + safe(document.title),
    // Without the part after "?", which can hold private codes.
    'URL: ' + safe(location.origin + location.pathname),
    'Sent: ' + safe(new Date().toLocaleString()),
  ].join('\\n');

  try {
    const response = await Injector.request({
      url: 'https://api.telegram.org/bot' + BOT_TOKEN + '/sendMessage',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { chat_id: CHAT_ID, text: message, parse_mode: 'HTML' },
    });
    if (!response.ok) {
      throw new Error((response.data && response.data.description) || 'HTTP ' + response.status);
    }
    say('Telegram: message sent.');
  } catch (error) {
    say('Telegram: not sent. ' + error.message);
  }
})();`,
  },
};

// The first line of every script says which template it came from. It stays with
// the code when someone copies, exports or edits it, so a newer version can be
// offered later. Raise "version" whenever you change the code of a template.
Object.entries(SCRIPT_TEMPLATES).forEach(([id, template]) => {
  template.code = `// Injector template: ${id} v${template.version}\n${template.code.trim()}`;
});

// Export for Node.js / module environment
if (typeof module !== "undefined" && module.exports) {
  module.exports = SCRIPT_TEMPLATES;
}
