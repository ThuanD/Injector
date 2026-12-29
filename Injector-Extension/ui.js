/** Small shared UI helpers: icons, template pictures, menu, confirm, toast. */
const InjectorUI = (() => {
  const PATHS = {
    play: '<path d="M7 5l12 7-12 7z"/>',
    more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
    edit: '<path d="M4 20l1-4L16.5 4.5a2 2 0 013 3L8 19z"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    list: '<path d="M4 7h16M4 12h16M4 17h10"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/>',
    book: '<path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13"/>',
    sliders: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>',
    open: '<path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 01-2 2H6a2 2 0 01-2-2V8a2 2 0 012-2h4"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    down: '<path d="M12 4v13M6.5 11.5L12 17l5.5-5.5M5 20.5h14"/>',
    up: '<path d="M12 17V4M6.5 9.5L12 4l5.5 5.5M5 20.5h14"/>',
    spark: '<path d="M11 4l1.800 5.200L18 11l-5.200 1.800L11 18l-1.800-5.200L4 11l5.200-1.800zM19 16v5M16.500 18.500h5"/>',
    target: '<path d="M4 9V5.500A1.500 1.500 0 015.500 4H9M15 4h3.500A1.500 1.500 0 0120 5.500V9M9 20H5.500A1.500 1.500 0 014 18.500V15"/><path d="M11 11l9.500 3.500-4 1.800-1.900 4.200z"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  };
  const icon = (name) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name] || ""}</svg>`;

  // Template pictures. Orange is always the part the script changes.
  const page = '<rect x="14" y="10" width="92" height="60" fill="var(--card)" stroke="var(--ink)" stroke-width="2"/><path d="M14 22h92" stroke="var(--ink)" stroke-width="2"/>';
  const grey = 'fill="var(--line)"';
  const orange = 'fill="var(--accent)" stroke="var(--ink)" stroke-width="2"';
  const ink = 'fill="none" stroke="var(--ink)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"';
  const PICTURES = {
    hideElements: `${page}<rect x="22" y="31" width="34" height="5" ${grey}/><rect x="22" y="41" width="34" height="5" ${grey}/><rect x="22" y="51" width="22" height="5" ${grey}/><rect x="64" y="31" width="34" height="31" ${orange}/><path d="M78 44l22 9-9 4-4 9z" fill="var(--card)" stroke="var(--ink)" stroke-width="2"/>`,
    autoScroll: `${page}<rect x="22" y="31" width="30" height="5" ${grey}/><rect x="22" y="41" width="30" height="5" ${grey}/><rect x="22" y="51" width="30" height="5" ${grey}/><path d="M70 31v28m-8-8l8 8 8-8" ${ink}/><rect x="92" y="38" width="14" height="18" ${orange}/>`,
    endlessReading: `<rect x="30" y="2" width="60" height="34" fill="var(--card)" stroke="var(--ink)" stroke-width="2"/><rect x="38" y="10" width="44" height="5" ${grey}/><rect x="38" y="21" width="30" height="5" ${grey}/><rect x="30" y="36" width="60" height="8" ${orange}/><rect x="30" y="44" width="60" height="34" fill="var(--card)" stroke="var(--ink)" stroke-width="2"/><rect x="38" y="53" width="44" height="5" ${grey}/><rect x="38" y="64" width="30" height="5" ${grey}/><path d="M104 24v32m-7-7l7 7 7-7" ${ink}/>`,
    videoKeys: `<rect x="6" y="8" width="108" height="64" fill="var(--ink)"/><path d="M52 30l18 11-18 11z" fill="var(--paper)"/><rect x="12" y="14" width="30" height="12" ${orange}/><path d="M18 20h6m6 0h6m-3-3v6" ${ink}/><path d="M14 64h92" stroke="var(--paper)" stroke-width="3" opacity=".4"/><path d="M14 64h56" stroke="var(--accent)" stroke-width="3"/>`,
    blockNewWindows: `<rect x="40" y="4" width="68" height="44" fill="none" stroke="var(--line-strong)" stroke-width="2" stroke-dasharray="4 4"/><rect x="12" y="20" width="76" height="52" fill="var(--card)" stroke="var(--ink)" stroke-width="2"/><path d="M12 31h76" stroke="var(--ink)" stroke-width="2"/><rect x="22" y="40" width="38" height="5" ${grey}/><rect x="22" y="50" width="26" height="5" ${grey}/><circle cx="92" cy="24" r="13" ${orange}/><path d="M87.500 19.500l9 9m0-9l-9 9" ${ink}/>`,
    blockRequests: `<rect x="6" y="8" width="62" height="64" fill="var(--card)" stroke="var(--ink)" stroke-width="2"/><path d="M6 20h62" stroke="var(--ink)" stroke-width="2"/><rect x="15" y="30" width="30" height="5" ${grey}/><rect x="15" y="40" width="22" height="5" ${grey}/><path d="M114 46H82m7-7l-7 7 7 7" ${ink}/><rect x="62" y="30" width="12" height="32" ${orange}/>`,
    translateSideBySide: `${page}<rect x="22" y="30" width="60" height="5" ${grey}/><rect x="22" y="38" width="60" height="8" ${orange}/><rect x="22" y="52" width="46" height="5" ${grey}/><rect x="22" y="60" width="46" height="7" ${orange}/><path d="M92 34v26m-5-5l5 5 5-5" ${ink}/>`,
    copyAnything: `<rect x="14" y="8" width="58" height="52" fill="var(--card)" stroke="var(--ink)" stroke-width="2"/><rect x="22" y="18" width="42" height="5" ${grey}/><rect x="22" y="27" width="42" height="14" ${orange}/><path d="M27 34h32" ${ink}/><rect x="22" y="46" width="26" height="5" ${grey}/><rect x="58" y="30" width="48" height="42" fill="var(--card)" stroke="var(--ink)" stroke-width="2"/><rect x="66" y="41" width="32" height="14" ${orange}/><path d="M71 48h22" ${ink}/>`,
    tellMeWhenItChanges: `${page}<rect x="22" y="31" width="30" height="6" ${grey}/><rect x="22" y="42" width="38" height="16" ${orange}/><path d="M76 58h22m-19 0V46a8 8 0 0116 0v12m-10 5h4M71 37l-4-4m36 4l4-4" ${ink}/>`,
    downloadAllImages: `${page}<rect x="22" y="30" width="22" height="16" ${orange}/><rect x="49" y="30" width="22" height="16" ${orange}/><rect x="76" y="30" width="22" height="16" ${orange}/><path d="M60 51v13m-6-5.500l6 6 6-6" ${ink}/>`,
    youtubeAmbientLight: `<rect x="6" y="4" width="108" height="72" fill="var(--accent)" opacity=".28"/><rect x="16" y="11" width="88" height="58" fill="var(--accent)" opacity=".5"/><rect x="27" y="18" width="66" height="44" fill="var(--ink)"/><path d="M54 31l15 9-15 9z" fill="var(--paper)"/>`,
    youtubeSkipSponsors: `<rect x="6" y="8" width="108" height="64" fill="var(--ink)"/><path d="M44 24l15 11-15 11zM61 24l15 11-15 11z" fill="var(--paper)"/><path d="M78 24v22" stroke="var(--paper)" stroke-width="4"/><path d="M14 61h92" stroke="var(--paper)" stroke-width="5" opacity=".4"/><rect x="42" y="55" width="30" height="12" ${orange}/>`,
    douyinVideoSaver: `<rect x="38" y="4" width="44" height="72" fill="var(--ink)"/><path d="M54 29l15 9-15 9z" fill="var(--paper)"/><circle cx="82" cy="62" r="12" ${orange}/><path d="M82 56v10m-4-3.500l4 4 4-4" ${ink}/>`,
    empty: `${page}<path d="M22 32h15l9 9v22H22z" fill="var(--card)" stroke="var(--ink)" stroke-width="2"/><path d="M52 46h12m-4-4l4 4-4 4" ${ink}/><rect x="70" y="31" width="28" height="7" ${orange}/><rect x="70" y="42" width="28" height="7" ${orange}/><rect x="70" y="53" width="28" height="7" ${orange}/>`,
    localStorage: `${page}<path d="M48 27h17l9 9v30H48z" ${orange}/><path d="M34 60V34m-6 6l6-6 6 6M88 34v26m-6-6l6 6 6-6" ${ink}/>`,
    clearThisSite: `${page}<rect x="22" y="31" width="30" height="5" ${grey}/><rect x="22" y="41" width="20" height="5" ${grey}/><path d="M97 26L80 44" ${ink}/><path d="M75 39l11 10-6 17H46c12-3 22-13 29-27z" ${orange}/><path d="M59 64l6-7m5 7l5-8" ${ink}/>`,
    moveLogin: `<rect x="6" y="14" width="46" height="52" fill="var(--card)" stroke="var(--ink)" stroke-width="2"/><path d="M6 25h46" stroke="var(--ink)" stroke-width="2"/><rect x="68" y="14" width="46" height="52" fill="var(--card)" stroke="var(--ink)" stroke-width="2"/><path d="M68 25h46" stroke="var(--ink)" stroke-width="2"/><rect x="36" y="32" width="48" height="26" ${orange}/><circle cx="48" cy="45" r="5" ${ink}/><path d="M53 45h20m-5 0v6m5-6v6" ${ink}/>`,
    telegramNotificationSample: `${page}<rect x="22" y="31" width="34" height="6" ${grey}/><rect x="22" y="42" width="22" height="6" ${grey}/><path d="M58 40h46a6 6 0 016 6v16a6 6 0 01-6 6H72l-10 8v-8h-4a6 6 0 01-6-6V46a6 6 0 016-6z" ${orange}/><path d="M63 50h36M63 58h22" ${ink}/>`,
  };
  const picture = (key) => `<svg viewBox="0 0 120 80" aria-hidden="true">${PICTURES[key] || page}</svg>`;

  const esc = (text) =>
    String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  /** Fill every <i data-icon="name"> in static markup. */
  const paintIcons = (root = document) =>
    root.querySelectorAll("[data-icon]").forEach((el) => (el.outerHTML = icon(el.dataset.icon)));

  let openMenu = null;
  function closeMenu(returnFocus) {
    if (!openMenu) return;
    const { el, button, off } = openMenu;
    openMenu = null;
    off();
    el.remove();
    button.setAttribute("aria-expanded", "false");
    if (returnFocus) button.focus();
  }

  /** items: [{ label, icon, danger, run }] */
  function menu(button, items) {
    const wasOpen = openMenu?.button === button;
    closeMenu();
    if (wasOpen) return;
    const el = document.createElement("div");
    el.className = "menu";
    el.setAttribute("role", "menu");
    items.forEach((item) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "menuitem");
      if (item.danger) b.className = "danger";
      b.innerHTML = icon(item.icon) + esc(item.label);
      b.addEventListener("click", () => {
        closeMenu(true);
        item.run();
      });
      el.appendChild(b);
    });
    document.body.appendChild(el);
    const box = button.getBoundingClientRect();
    const below = box.bottom + el.offsetHeight + 8 < innerHeight;
    el.style.top = `${Math.max(4, below ? box.bottom + 4 : box.top - el.offsetHeight - 4)}px`;
    el.style.left = `${Math.max(8, box.right - el.offsetWidth)}px`;
    button.setAttribute("aria-expanded", "true");

    const outside = (e) => {
      if (!el.contains(e.target) && !button.contains(e.target)) closeMenu();
    };
    const keys = (e) => {
      const all = [...el.children];
      const at = all.indexOf(document.activeElement);
      if (e.key === "Escape") closeMenu(true);
      else if (e.key === "ArrowDown") all[(at + 1) % all.length].focus();
      else if (e.key === "ArrowUp") all[(at - 1 + all.length) % all.length].focus();
      else if (e.key === "Tab") return closeMenu();
      else return;
      e.preventDefault();
    };
    const away = () => closeMenu();
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", keys, true);
    document.addEventListener("scroll", away, true);
    openMenu = {
      el,
      button,
      off: () => {
        document.removeEventListener("pointerdown", outside, true);
        document.removeEventListener("keydown", keys, true);
        document.removeEventListener("scroll", away, true);
      },
    };
    el.firstElementChild.focus();
  }

  /** Resolves true when the user confirms. */
  function ask({ title, text, yes, danger = false }) {
    return new Promise((resolve) => {
      const box = document.createElement("dialog");
      box.className = "ask";
      box.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><p>${esc(text)}</p>
        <div class="ask-actions"><button class="btn quiet" value="no">Cancel</button>
        <button class="btn ${danger ? "danger" : "main"}" value="yes">${esc(yes)}</button></div></form>`;
      box.addEventListener("close", () => {
        box.remove();
        resolve(box.returnValue === "yes");
      });
      document.body.appendChild(box);
      box.showModal();
    });
  }

  let toastTimer;
  function toast(message, type = "") {
    let el = document.querySelector(".toast");
    if (!el) {
      el = document.createElement("div");
      el.setAttribute("role", "status");
      document.body.appendChild(el);
    }
    // A modal dialog hides everything outside it, so show the message inside.
    (document.querySelector("dialog[open]") || document.body).appendChild(el);
    el.className = `toast ${type}`;
    el.textContent = message;
    void el.offsetWidth;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), type === "error" ? 5000 : 2400);
  }

  /** Ask the background worker; always resolves to an object. */
  const send = (message) =>
    chrome.runtime.sendMessage(message).then(
      (r) => r || {},
      (e) => ({ error: e.message }),
    );

  return { icon, picture, esc, paintIcons, menu, ask, toast, send };
})();
