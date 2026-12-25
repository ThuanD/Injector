// ============================================================
// Injector — Script Templates
// ============================================================

const SCRIPT_TEMPLATES = {
  // ══════════════════════════════════════════
  // 🧹 DOM CLEANUP
  // ══════════════════════════════════════════
  //
  // Note: the former "Remove Ads & Banners" template was merged into the
  // built-in Hide Elements feature as a Preset ("🧹 Ad blocker") to avoid
  // having two overlapping mechanisms for the same job.

  blockNewWindows: {
    name: "Block New Windows & Tabs",
    description:
      "Stops pages from opening new tabs and windows. Links open in the current tab, and pop-ups to other sites are blocked with a small notice.",
    category: "Cleanup",
    code: `(function blockNewWindows() {
  'use strict';

  // Injector re-runs scripts on SPA URL changes — window.open has already
  // been locked down (configurable:false) by the first run, so redefining
  // it a second time throws. Just no-op on subsequent runs: the
  // MutationObserver and document-level click listeners set up below stay
  // attached across SPA navigations without needing to run again.
  if (window.__injectorBlockNewWindows) return;

  const log = (...args) => console.log('[Injector]', ...args);

  // ── 0. Allowlist: URLs matching these patterns still open a REAL new
  // tab instead of being redirected in-page. Empty by default — this is
  // a pure "block ad popups" tool now, so nothing needs an exception.
  // Add a regex here later if some specific site/flow genuinely needs a
  // real new tab (e.g. "open image in new tab" you trust).
  // ── ────────────────────────────────────────────────────────────────
  const ALLOW_OPEN_PATTERNS = [];

  const nativeWindowOpen = window.open ? window.open.bind(window) : null;

  // ── 1. Hard override window.open ──
  // A pop-up to another site is dropped. Loading it in this tab instead would
  // only swap your page for the ad. Same-site pop-ups open in this tab.
  const blockOpen = function (url, ...rest) {
    const raw = String(url || '');
    if (ALLOW_OPEN_PATTERNS.some((re) => re.test(raw))) {
      log('Allowed window.open (matches allowlist):', raw);
      return nativeWindowOpen ? nativeWindowOpen(url, ...rest) : null;
    }

    log('Blocked window.open:', raw);
    let target = null;
    try { target = new URL(raw, location.href); } catch (e) {}
    if (!raw || !target || !/^https?:$/.test(target.protocol)) return null;
    if (target.origin === location.origin) location.href = target.href;
    else notice(target);
    return null;
  };

  // Small message with a way through, in case the pop-up was wanted.
  let blocked = 0;
  const notice = (target) => {
    blocked++;
    let host = document.getElementById('injector-blocked-notice');
    if (!host) {
      host = document.createElement('div');
      host.id = 'injector-blocked-notice';
      host.style.cssText = 'all:initial;position:fixed;left:16px;bottom:16px;z-index:2147483646';
      host.attachShadow({ mode: 'open' });
      (document.body || document.documentElement).appendChild(host);
    }
    const box = document.createElement('div');
    box.style.cssText = 'display:flex;gap:12px;align-items:center;padding:10px 14px;border:1.5px solid #0d0d0d;border-radius:0;background:#e4e4e1;color:#0d0d0d;font:14px/1.4 system-ui,sans-serif';
    const text = document.createElement('span');
    text.textContent = (blocked > 1 ? blocked + ' pop-ups blocked. Last: ' : 'Pop-up blocked: ') + target.hostname;
    const link = document.createElement('a');
    link.textContent = 'Open here';
    link.href = target.href;
    link.style.cssText = 'color:#0d0d0d;font-weight:600;white-space:nowrap';
    box.append(text, link);
    host.shadowRoot.replaceChildren(box);
    clearTimeout(notice.timer);
    notice.timer = setTimeout(() => host.remove(), 6000);
  };

  try {
    Object.defineProperty(window, 'open', {
      value: blockOpen,
      writable: false,
      configurable: false,
    });
  } catch (e) {
    window.open = blockOpen;
  }

  // Backup: same-origin top/parent frames may have their own window.open
  // (cross-origin ones will throw on access — caught and ignored). No
  // need to also patch self: it's the same window object already
  // locked above, re-patching it would just throw and do nothing.
  [window.top, window.parent].forEach((w) => {
    if (!w || w === window) return;
    try { w.open = blockOpen; } catch (e) {}
  });

  // ── 2. Fix all link targets ──
  const fixLink = (a) => {
    if (!a || a.tagName !== 'A') return;
    if (a.target && a.target !== '_self') {
      a.target = '_self';
    }
  };

  const fixLinks = (root = document) => {
    root.querySelectorAll?.('a[target]').forEach(fixLink);
  };

  fixLinks();

  // ── 3. MutationObserver ──
  new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.tagName === 'A') fixLink(n);
        else fixLinks(n);
      }
    }
  }).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });

  // ── 4. Block click hijack ──
  // Note: this only affects target="_blank" navigation. Middle-click and
  // Ctrl/Cmd+click always open a new tab regardless of the target
  // attribute — that's native browser behaviour the user explicitly
  // chose, not a site-triggered popup, so it's intentionally left alone.
  const intercept = (e) => {
    const a = e.target?.closest?.('a');

    if (a) {
      if (a.target && a.target !== '_self') {
        log('Force same-tab:', a.href);
        a.target = '_self';
      }
    }
  };

  ['click', 'mousedown', 'pointerdown'].forEach((evt) => {
    document.addEventListener(evt, intercept, {
      capture: true,
      passive: false, // ⚠️ important
    });
  });

  // ── 5. Override click() ──
  const _click = HTMLElement.prototype.click;
  HTMLElement.prototype.click = function () {
    if (this.tagName === 'A') {
      fixLink(this);
    }
    return _click.apply(this, arguments);
  };

  window.__injectorBlockNewWindows = true;
  log('Block active (strong mode)');
})();`,
  },

  // ══════════════════════════════════════════
  // 🖱 AUTOMATION
  // ══════════════════════════════════════════
  //
  // Note: the former "Auto Infinite Scroll" template was merged into the
  // built-in Auto-Scroll feature (popup → Scroll tab) which already provides
  // an on-page control panel with speed slider, direction, and mode picker.

  downloadAllImages: {
    name: "Download All Images",
    description:
      "Saves the images on the page to your Downloads folder, skipping small icons. Up to 20 at a time.",
    category: "Automation",
    verified: true,
    code: `(async function downloadImages() {
  const MIN_SIZE  = 100; // px, skip images smaller than this
  const MAX_BATCH = 20;  // most images saved in one go

  const seen = new Set();
  const images = [...document.querySelectorAll('img')].filter((img) => {
    const src = img.currentSrc || img.src;
    if (!src || src.startsWith('data:') || seen.has(src)) return false;
    if (img.naturalWidth < MIN_SIZE || img.naturalHeight < MIN_SIZE) return false;
    seen.add(src);
    return true;
  });

  if (images.length === 0) {
    alert('No images larger than ' + MIN_SIZE + 'px on this page.');
    return;
  }

  const batch = images.slice(0, MAX_BATCH);
  const more = images.length > batch.length ? ' (the first of ' + images.length + ')' : '';
  if (!confirm('Save ' + batch.length + ' image(s)' + more + ' from this page?')) return;

  const TYPES = { 'image/jpeg': 'jpg', 'image/svg+xml': 'svg', 'image/x-icon': 'ico' };
  const refused = [];

  for (let i = 0; i < batch.length; i++) {
    const src = batch[i].currentSrc || batch[i].src;
    try {
      // Fetch first: the browser ignores "download" on links to other sites.
      const response = await fetch(src);
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const blob = await response.blob();
      const type = blob.type.split(';')[0];
      const ext = TYPES[type] || type.split('/')[1] || 'jpg';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = location.hostname + '-' + String(i + 1).padStart(2, '0') + '.' + ext;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      await new Promise((done) => setTimeout(done, 300));
    } catch (error) {
      refused.push(src);
    }
  }

  console.log('[Injector] Saved', batch.length - refused.length, 'image(s)');
  if (refused.length) {
    console.warn('[Injector] The image host refused these:', refused);
    alert('Saved ' + (batch.length - refused.length) + ' of ' + batch.length + '. The site hosting the others does not allow saving them this way. Their links are in the console.');
  }
})();`,
  },

  // ══════════════════════════════════════════
  // 💬 SOCIAL VIDEO DOWNLOADER
  // ══════════════════════════════════════════

  douyinVideoSaver: {
    name: "Douyin: Save Video",
    description:
      "Adds a floating ⬇ button on douyin.com that saves the video you are currently watching, named after its author and caption.",
    category: "Social media",
    verified: true,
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
    return null;
  };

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
      const url = typeof input === 'string' ? input : (input && input.url) || '';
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
    if (isFeedApi(this.__injectorUrl)) {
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

  const activeVideo = () => {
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
  };

  const absolute = (u) => (u && u.indexOf('//') === 0 ? location.protocol + u : u);

  const urlFromDom = () => {
    const active = activeVideo();
    const videos = Array.from(document.querySelectorAll('video'));
    const ordered = active ? [active, ...videos.filter((video) => video !== active)] : videos;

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
    const res = await fetch(absolute(url).replace(/^http:/i, 'https:'));
    if (!res.ok) throw new Error('HTTP ' + res.status);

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
    .note.show { opacity: 1; transform: translateY(0); }
  \`;

  const host = document.createElement('div');
  host.id = 'injector-dy-saver';
  host.style.cssText = 'position:fixed;left:18px;bottom:18px;z-index:2147483646;';

  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = STYLE;
  const saveButton = document.createElement('button');
  saveButton.className = 'btn';
  saveButton.type = 'button';
  saveButton.title = 'Save this video';
  const noteBox = document.createElement('div');
  noteBox.className = 'note';
  root.append(style, saveButton, noteBox);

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

  const say = (text) => {
    clearTimeout(noteTimer);
    note.textContent = text;
    note.classList.add('show');
    noteTimer = setTimeout(() => note.classList.remove('show'), 8000);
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
          '). Opening the video in a new tab: right-click it and choose "Save video as...".');
      try { window.open(absolute(info.urls[0]), '_blank', 'noopener'); } catch (e) {}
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
})();
`,
  },

  // ══════════════════════════════════════════
  // 💾 LOCAL STORAGE BACKUP
  // ══════════════════════════════════════════

  localStorageBackup: {
    name: "Local Storage Backup",
    description:
      "Download a local backup of this site's localStorage for troubleshooting or migration on the same origin.",
    category: "Site data",
    verified: true,
    code: `(function localStorageBackup() {
  // Injector runs scripts again when an app changes page; open one panel only.
  if (document.getElementById('injector-ls-backup')) return;
  const origin = location.origin;

  // Some sites only accept HTML that comes from a trusted policy.
  const html = (markup) => window.trustedTypes
    ? trustedTypes.createPolicy('injector-' + Date.now(), { createHTML: (v) => v }).createHTML(markup)
    : markup;

  // ── Collect localStorage ──
  const ls = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    ls[key] = localStorage.getItem(key);
  }

  const lsCount = Object.keys(ls).length;

  if (lsCount === 0) {
    alert('No localStorage data found for this site.');
    return;
  }

  const payload = JSON.stringify({ schema: 'injector-storage-backup', version: 1, origin, localStorage: ls }, null, 2);

  // ── Show UI ──
  const panel = document.createElement('div');
  panel.id = 'injector-ls-backup';
  panel.style.cssText = \`
    position:fixed;inset:0;background:rgba(13,13,13,.5);
    display:flex;align-items:center;justify-content:center;z-index:999999;
    font-family:system-ui,sans-serif;
  \`;
  panel.innerHTML = html(\`
    <div style="background:#e4e4e1;border:1px solid #8a8a85;border-radius:0;
      padding:24px;width:min(560px,95vw);max-height:85vh;overflow-y:auto">

      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px">
        <div style="font-size:16px;font-weight:700;color:#0d0d0d">Local Storage Backup</div>
        <button id="wc-ex-close" type="button" aria-label="Close" style="cursor:pointer;background:none;border:0;padding:4px 8px;color:#0d0d0d;font-size:20px;line-height:1">×</button>
      </div>

      <div style="background:#d4d4cf;border:1px solid #8a8a85;
        border-radius:0;padding:10px 13px;margin-bottom:16px;font-size:12px;color:#4a4a47;line-height:1.6">
        This backup contains localStorage only. Keep the downloaded file private because it may contain sensitive application data.
      </div>

      <div style="background:#f1f1ee;border:1px solid #8a8a85;border-radius:0;padding:12px;text-align:center;margin-bottom:14px">
        <div style="font-size:20px;font-weight:700;color:#0d0d0d">\${lsCount}</div>
        <div style="font-size:10px;color:#565652;margin-top:2px">LocalStorage items</div>
      </div>

      <div style="font-size:13px;font-weight:600;color:#0d0d0d;margin-bottom:6px">
        Backup preview
      </div>
      <textarea id="wc-ex-code" readonly style="box-sizing:border-box;width:100%;height:100px;background:#f1f1ee;border:1px solid #8a8a85;
        border-radius:0;padding:10px;color:#0d0d0d;font-family:ui-monospace,monospace;font-size:11px;
        resize:none;outline:none;word-break:break-all;line-height:1.5"></textarea>

      <div style="display:flex;gap:8px;margin-top:12px">
        <button id="wc-ex-copy" style="flex:1;padding:10px;background:#f1f1ee;
          border:1px solid #8a8a85;border-radius:0;color:#0d0d0d;font-weight:700;font-size:13px;cursor:pointer">
          Copy backup
        </button>
        <button id="wc-ex-dl" style="padding:10px 16px;background:#ff6b1a;border:1px solid #0d0d0d;
          border-radius:0;color:#0d0d0d;font-size:13px;font-weight:700;cursor:pointer">
          Download backup
        </button>
      </div>
    </div>
  \`);

  document.body.appendChild(panel);

  const $ = (selector) => panel.querySelector(selector);
  $('#wc-ex-code').value = payload;

  $('#wc-ex-close').onclick = () => panel.remove();
  panel.addEventListener('click', e => { if (e.target === panel) panel.remove(); });

  $('#wc-ex-copy').onclick = function() {
    const button = this;
    navigator.clipboard.writeText(payload).then(() => {
      button.textContent = 'Copied';
      setTimeout(() => { button.textContent = 'Copy backup'; }, 2000);
    }).catch(() => {
      $('#wc-ex-code').select();
      button.textContent = 'Copy failed - text selected';
      setTimeout(() => { button.textContent = 'Copy backup'; }, 2500);
    });
  };

  $('#wc-ex-dl').onclick = () => {
    const blob = new Blob([payload], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = \`injector-storage-\${location.hostname}-\${Date.now()}.json\`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // Auto-select when clicking textarea
  $('#wc-ex-code').onclick = function() { this.select(); };
})();`,
  },

  localStorageRestore: {
    name: "Local Storage Restore",
    description:
      "Restore a localStorage backup on the exact same site origin, then reload the page.",
    category: "Site data",
    verified: true,
    code: `(function localStorageRestore() {
  // Injector runs scripts again when an app changes page; open one panel only.
  if (document.getElementById('injector-ls-restore')) return;
  const origin = location.origin;

  // Some sites only accept HTML that comes from a trusted policy.
  const html = (markup) => window.trustedTypes
    ? trustedTypes.createPolicy('injector-' + Date.now(), { createHTML: (v) => v }).createHTML(markup)
    : markup;

  // ── Apply local backup data ──
  function applySession(payload) {
    let imported = { localStorage: 0, skipped: 0 };

    // Import localStorage
    if (payload.localStorage) {
      Object.entries(payload.localStorage).forEach(([k, v]) => {
        try { localStorage.setItem(k, v); imported.localStorage++; }
        catch { imported.skipped++; }
      });
    }

    return imported;
  }

  // ── UI ──
  const panel = document.createElement('div');
  panel.id = 'injector-ls-restore';
  panel.style.cssText = \`
    position:fixed;inset:0;background:rgba(13,13,13,.5);
    display:flex;align-items:center;justify-content:center;z-index:999999;
    font-family:system-ui,sans-serif;
  \`;
  panel.innerHTML = html(\`
    <div style="background:#e4e4e1;border:1px solid #8a8a85;border-radius:0;
      padding:24px;width:min(520px,95vw)">

      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px">
        <div style="font-size:16px;font-weight:700;color:#0d0d0d">Local Storage Restore</div>
        <button id="wc-im-close" type="button" aria-label="Close" style="cursor:pointer;background:none;border:0;padding:4px 8px;color:#0d0d0d;font-size:20px;line-height:1">×</button>
      </div>

      <div style="background:#d4d4cf;border:1px solid #8a8a85;
        border-radius:0;padding:10px 13px;margin-bottom:16px;font-size:12px;color:#4a4a47;line-height:1.6">
        Only backups created for this exact site origin can be restored. Existing keys with the same name will be replaced. Only import backups you created or received from a source you trust.
      </div>

      <label style="display:block;font-size:13px;font-weight:600;color:#0d0d0d;margin-bottom:10px">
        Choose the backup file
        <input id="wc-im-file" type="file" accept=".json,application/json" style="display:block;margin-top:6px;font-size:13px">
      </label>
      <div style="font-size:13px;font-weight:600;color:#0d0d0d;margin-bottom:6px">or paste its contents</div>
      <textarea id="wc-im-input" placeholder="Paste backup JSON" style="box-sizing:border-box;width:100%;height:100px;
        background:#f1f1ee;border:1px solid #8a8a85;border-radius:0;
        padding:10px;color:#0d0d0d;font-family:ui-monospace,monospace;font-size:11px;
        resize:none;outline:none;line-height:1.5;margin-bottom:8px"></textarea>

      <div id="wc-im-preview" style="display:none;background:#f1f1ee;border:1px solid #8a8a85;
        border-radius:0;padding:12px;margin-bottom:12px;font-size:12px;color:#4a4a47;line-height:1.7"></div>

      <div id="wc-im-domain-warn" style="display:none;background:#ff6b1a;
        border:1px solid #0d0d0d;border-radius:0;padding:10px 13px;
        margin-bottom:12px;font-size:12px;color:#0d0d0d"></div>

      <div style="display:flex;gap:8px">
        <button id="wc-im-preview-btn" style="flex:1;padding:10px;background:#f1f1ee;
          border:1px solid #8a8a85;border-radius:0;color:#0d0d0d;font-size:13px;cursor:pointer">
          Validate backup
        </button>
        <button id="wc-im-apply" disabled style="flex:2;padding:10px;background:#d4d4cf;
          border:1px solid #8a8a85;border-radius:0;color:#565652;font-weight:700;font-size:13px;cursor:not-allowed;
          transition:all .2s">
          Restore and reload
        </button>
      </div>
    </div>
  \`);

  document.body.appendChild(panel);
  const $ = (selector) => panel.querySelector(selector);
  $('#wc-im-close').onclick = () => panel.remove();
  panel.addEventListener('click', e => { if (e.target === panel) panel.remove(); });

  let parsedPayload = null;

  const setReady = (ready) => {
    const button = $('#wc-im-apply');
    button.disabled = !ready;
    button.style.background = ready ? '#ff6b1a' : '#d4d4cf';
    button.style.color = ready ? '#0d0d0d' : '#565652';
    button.style.cursor = ready ? 'pointer' : 'not-allowed';
  };

  $('#wc-im-file').onchange = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    $('#wc-im-input').value = await file.text();
    $('#wc-im-preview-btn').click();
  };
  $('#wc-im-input').oninput = () => { parsedPayload = null; setReady(false); };

  $('#wc-im-preview-btn').onclick = () => {
    const raw = $('#wc-im-input').value.trim();
    setReady(false);
    $('#wc-im-domain-warn').style.display = 'none';
    if (!raw) return;

    try {
      parsedPayload = JSON.parse(raw);
      if (!parsedPayload || parsedPayload.schema !== 'injector-storage-backup' || parsedPayload.version !== 1 || !parsedPayload.localStorage || typeof parsedPayload.localStorage !== 'object') {
        throw new Error('This is not a valid Local Storage Backup file.');
      }
    } catch (error) {
      const preview = $('#wc-im-preview');
      preview.style.display = 'block';
      preview.textContent = error.message;
      preview.style.color = '#b3261e';
      return;
    }

    const ls = Object.keys(parsedPayload.localStorage || {}).length;
    const srcOrigin = parsedPayload.origin;

    const preview = $('#wc-im-preview');
    preview.style.display = 'block';
    preview.style.color = '#4a4a47';
    preview.textContent = '';
    const heading = document.createElement('div');
    heading.style.cssText = 'margin-bottom:8px;font-weight:600;color:#0d0d0d';
    heading.textContent = 'Backup ready';
    const originRow = document.createElement('div');
    originRow.textContent = 'Origin: ' + String(srcOrigin);
    const storageRow = document.createElement('div');
    storageRow.textContent = 'LocalStorage: ' + ls + ' keys';
    preview.append(heading, originRow, storageRow);
    const domainWarn = $('#wc-im-domain-warn');
    if (srcOrigin !== origin) {
      domainWarn.style.display = 'block';
      domainWarn.textContent = 'This backup belongs to ' + String(srcOrigin) + ' and cannot be restored here.';
      return;
    }
    domainWarn.style.display = 'none';

    setReady(true);
  };

  $('#wc-im-apply').onclick = () => {
    if (!parsedPayload || parsedPayload.origin !== origin) return;
    const result = applySession(parsedPayload);

    const applyBtn = $('#wc-im-apply');
    applyBtn.textContent = 'Restored ' + result.localStorage + ' items. Reloading...';
    applyBtn.disabled = true;

    setTimeout(() => location.reload(), 1200);
  };
})();`,
  },

  telegramNotificationSample: {
    name: "Telegram Notification Sample",
    description:
      "Send a test message through Injector's approved request API. Add your bot token and chat ID before enabling it.",
    category: "Notifications",
    verified: true,
    executionContext: "isolated",
    networkPermissions: ["https://api.telegram.org"],
    code: `(async function telegramNotificationSample() {
  'use strict';

  // Create a bot with @BotFather, then replace both values below.
  const BOT_TOKEN = 'PASTE_YOUR_BOT_TOKEN';
  const CHAT_ID = 'PASTE_YOUR_CHAT_ID';

  if (BOT_TOKEN.startsWith('PASTE_') || CHAT_ID.startsWith('PASTE_')) {
    console.warn('[Injector] Add your Telegram bot token and chat ID first.');
    return;
  }

  // Telegram rejects the whole message if a title contains a bare < or &.
  const safe = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const message = [
    '<b>Injector test message</b>',
    'Page: ' + safe(document.title),
    'URL: ' + safe(location.href),
    'Sent: ' + new Date().toLocaleString(),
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
    console.log('[Injector] Telegram notification sent');
  } catch (error) {
    console.error('[Injector] Telegram notification failed:', error.message);
  }
})();`,
  },
};

// Export for Node.js / module environment
if (typeof module !== "undefined" && module.exports) {
  module.exports = SCRIPT_TEMPLATES;
}
