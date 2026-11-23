/* FavBro — content script bootstrap (top frame only). Draws the bar in a closed shadow root. */
(function () {
  'use strict';
  // Startup record, readable by the options page's tab check even if startup fails.
  const status = (globalThis.__favbroStatus = { stage: 'start', at: Date.now(), error: '' });
  try {
  const FB = globalThis.FavBro;
  if (!FB) { status.stage = 'no FavBro namespace (shared scripts not loaded)'; return; }
  if (window.top !== window) { status.stage = 'not top frame'; return; }
  if (!document.documentElement) { status.stage = 'no documentElement'; return; }
  if (document.documentElement.namespaceURI !== 'http://www.w3.org/1999/xhtml') { status.stage = 'not an HTML document'; return; }
  status.stage = 'host';
  // No "already running" flag: after an extension reload the browser may reuse this script
  // world, and a stale flag would keep the bar from ever appearing. Older/duplicate instances
  // are removed through the replace event below instead.

  const MSG = FB.MSG;
  const L = FB.LOCAL;
  let dead = false;

  // ---------- replace older instances (e.g. left orphaned by an extension update) ----------
  const token = Math.random().toString(36).slice(2);
  document.dispatchEvent(new CustomEvent(MSG.REPLACE_EVENT, { detail: token }));
  document.querySelectorAll('favbro-root').forEach((n) => n.remove());
  const onReplace = (e) => { if (e.detail !== token) teardown(); };
  document.addEventListener(MSG.REPLACE_EVENT, onReplace);

  // ---------- host + closed shadow root ----------
  const host = document.createElement('favbro-root');
  const HOST_CSS = {
    all: 'initial', display: 'block', position: 'fixed', top: '0', left: '0', width: '0', height: '0',
    margin: '0', padding: '0', border: '0', overflow: 'visible', 'z-index': '2147483647',
    transform: 'none', filter: 'none', opacity: '1', visibility: 'visible', contain: 'none',
  };
  for (const k in HOST_CSS) host.style.setProperty(k, HOST_CSS[k], 'important');
  const root = host.attachShadow({ mode: 'closed' });

  function mount() {
    if (dead || host.isConnected) return;
    const de = document.documentElement;
    if (de) de.appendChild(host);
  }
  mount();
  // Some pages rewrite <html> (document.open/write, frameworks): put the host back.
  let observedDe = document.documentElement;
  const mo = new MutationObserver(() => {
    if (document.documentElement !== observedDe && document.documentElement) {
      observedDe = document.documentElement;
      mo.observe(observedDe, { childList: true });
    }
    mount();
  });
  mo.observe(document, { childList: true });
  mo.observe(observedDe, { childList: true });

  // ---------- messaging ----------
  let lastError = '';
  const note = (e) => {
    lastError = String((e && e.message) || e);
    console.warn('[FavBro]', lastError);
  };

  /** Message to the service worker; never hangs (gives up after `ms`). */
  async function send(msg, ms = 8000) {
    if (!FB.contextAlive()) { teardown(); return null; }
    let timer;
    try {
      const r = await Promise.race([
        chrome.runtime.sendMessage(msg),
        new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('no answer from the background worker')), ms); }),
      ]);
      if (r && !r.ok) note(r.error);
      return r && r.ok ? r.data : null;
    } catch (e) {
      if (FB.isInvalidatedError(e) || !FB.contextAlive()) teardown();
      else note(e);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Raw reply {ok, data, error} (for edits, whose errors are shown to the user). */
  async function request(msg) {
    if (!FB.contextAlive()) { teardown(); return null; }
    try { return await chrome.runtime.sendMessage(msg); }
    catch (e) { if (FB.isInvalidatedError(e)) teardown(); return { ok: false, error: String(e.message || e) }; }
  }

  const faviconBase = chrome.runtime.getURL('/_favicon/');
  const favSize = (devicePixelRatio || 1) > 1 ? 32 : 16;

  status.stage = 'bar';
  const bar = FB.ui.createBar({
    root, host, preview: false,
    faviconUrl: (url) => faviconBase + '?pageUrl=' + encodeURIComponent(url) + '&size=' + favSize,
    actions: {
      // A plain click follows FavBro's / TabItBro's new-tab setting (asked at click time).
      open: (url, where) => send({ type: MSG.OPEN, url, where: where === 'current' ? FB.clickTarget(settings, FB.queryTabItBro()) : where }),
      openAll: (folderId) => send({ type: MSG.OPEN_ALL, folderId }),
      sepAdd: (folderId, afterId) => send({ type: MSG.SEP_ADD, folderId, afterId }),
      sepDelete: (id) => send({ type: MSG.SEP_DELETE, id }),
      sepMove: (id, folderId, afterId) => send({ type: MSG.SEP_MOVE, id, folderId, afterId }),
      openOptions: () => send({ type: 'fb:openOptions' }),
      bm: (op, args) => request({ type: MSG.BM, op, args }),
      undo: () => request({ type: MSG.UNDO }),
    },
    pageInfo: () => (/^(https?|file|ftp):/i.test(location.href) ? { title: document.title || location.href, url: location.href } : null),
    onMenuChange: (open) => display.setMenuOpen(open),
    onEscape: () => display.escape(),
  });

  // ---------- push mode ----------
  let settings = FB.migrate({});
  let pushedProp = null;
  let saved = null;
  function restorePush(de) {
    if (!pushedProp) return;
    if (saved && saved[0]) de.style.setProperty(pushedProp, saved[0], saved[1]);
    else de.style.removeProperty(pushedProp);
    pushedProp = null;
  }
  function applyPush(visible) {
    const de = document.documentElement;
    const want = !dead && visible && settings.layout === 'push'; // in every display mode
    const prop = 'margin-top';
    if (want) {
      if (pushedProp !== prop) {
        restorePush(de);
        saved = [de.style.getPropertyValue(prop), de.style.getPropertyPriority(prop)];
        pushedProp = prop;
      }
      // CSSOM (not a <style> element), so strict page CSPs don't block it.
      de.style.setProperty(prop, settings.barHeight + 'px', 'important');
    } else {
      restorePush(de);
    }
  }

  status.stage = 'display';
  const display = FB.createDisplay({ host, bar, onChange: (v) => applyPush(v) });

  // ---------- data ----------
  async function guarded(fn) {
    try { return await fn(); }
    catch (e) {
      if (FB.isInvalidatedError(e) || !FB.contextAlive()) teardown();
      else note(e);
      return undefined;
    }
  }

  let treeLoaded = false;
  const loadTree = async () => {
    const data = await send({ type: MSG.GET_DATA });
    if (data) treeLoaded = true;
    return data ? data.tree : null;
  };

  async function loadAll() {
    // 1) settings and separators come straight from storage: show the bar right away
    await guarded(async () => {
      const [s, local] = await Promise.all([FB.getSettings(), chrome.storage.local.get([L.separators, L.customIcon])]);
      if (dead) return;
      settings = s;
      await bar.update({ settings: s, separators: local[L.separators] || [], customIcon: local[L.customIcon] || null });
      display.setSettings(s);
      applyPush(display.isVisible());
    });
    // 2) bookmarks come from the background worker
    await guarded(async () => {
      const tree = await loadTree();
      if (!dead && tree) await bar.update({ tree });
    });
  }

  const onMessage = (msg, sender, sendResponse) => {
    if (dead || !msg) return undefined;
    if (msg.type === MSG.BOOKMARKS_CHANGED) guarded(async () => bar.update({ tree: await loadTree() }));
    else if (msg.type === MSG.TOGGLE) display.toggle();
    else if (msg.type === MSG.TABITBRO) sendResponse({ tabitbro: FB.queryTabItBro() });
    else if (msg.type === MSG.PING) {
      sendResponse({ running: true, visible: display.isVisible(), mode: settings.displayMode, treeLoaded, error: lastError });
    }
    return undefined;
  };

  const onStorage = (changes, area) => {
    if (dead) return;
    if (FB.isSettingsChange(changes, area)) {
      guarded(async () => {
        const s = await FB.getSettings();
        const p = { settings: s };
        if (s.folderId !== settings.folderId) p.tree = await loadTree();
        settings = s;
        await bar.update(p);
        display.setSettings(s);
        applyPush(display.isVisible());
      });
    }
    if (area === 'local') {
      const p = {};
      if (L.separators in changes) p.separators = changes[L.separators].newValue || [];
      if (L.customIcon in changes) p.customIcon = changes[L.customIcon].newValue || null;
      if (Object.keys(p).length) guarded(() => bar.update(p));
    }
  };

  status.stage = 'listeners';
  chrome.runtime.onMessage.addListener(onMessage);
  chrome.storage.onChanged.addListener(onStorage);

  // Cheap orphan checks at natural moments.
  const check = () => { if (!FB.contextAlive()) teardown(); };
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  host.addEventListener('mouseover', check, { passive: true });

  function teardown() {
    if (dead) return;
    dead = true;
    try { mo.disconnect(); } catch (e) { /* ignore */ }
    try { display.destroy(); } catch (e) { /* ignore */ }
    try { bar.destroy(); } catch (e) { /* ignore */ }
    applyPush(false);
    host.remove();
    document.removeEventListener(MSG.REPLACE_EVENT, onReplace);
    document.removeEventListener('visibilitychange', check);
    window.removeEventListener('focus', check);
    try {
      chrome.runtime.onMessage.removeListener(onMessage);
      chrome.storage.onChanged.removeListener(onStorage);
    } catch (e) { /* context already gone */ }
  }

  status.stage = 'running';
  loadAll();
  } catch (e) {
    status.error = String((e && e.stack) || e);
    console.error('[FavBro] startup failed at ' + status.stage, e);
  }
})();
