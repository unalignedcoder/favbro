/* FavBro — content script bootstrap (top frame only). Draws the bar in a closed shadow root. */
(function () {
  'use strict';
  const FB = globalThis.FavBro;
  if (!FB || window.top !== window) return;
  if (globalThis.__favbroActive) return; // already running in this world
  globalThis.__favbroActive = true;
  if (!(document.documentElement instanceof HTMLElement)) return; // XML / SVG documents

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
  async function send(msg) {
    if (!FB.contextAlive()) { teardown(); return null; }
    try {
      const r = await chrome.runtime.sendMessage(msg);
      return r && r.ok ? r.data : null;
    } catch (e) {
      if (FB.isInvalidatedError(e) || !FB.contextAlive()) teardown();
      return null;
    }
  }

  const faviconBase = chrome.runtime.getURL('/_favicon/');
  const favSize = (devicePixelRatio || 1) > 1 ? 32 : 16;

  const bar = FB.ui.createBar({
    root, host, preview: false,
    faviconUrl: (url) => faviconBase + '?pageUrl=' + encodeURIComponent(url) + '&size=' + favSize,
    actions: {
      open: (url, where) => send({ type: MSG.OPEN, url, where }),
      openAll: (folderId) => send({ type: MSG.OPEN_ALL, folderId }),
      sepAdd: (folderId, afterId) => send({ type: MSG.SEP_ADD, folderId, afterId }),
      sepDelete: (id) => send({ type: MSG.SEP_DELETE, id }),
      openOptions: () => send({ type: 'fb:openOptions' }),
    },
    onMenuChange: (open) => display.setMenuOpen(open),
    onEscape: () => display.escape(),
  });

  // ---------- push mode ----------
  let settings = FB.migrate({});
  let pushed = false;
  let savedMargin = null;
  function applyPush(visible) {
    const de = document.documentElement;
    const want = !dead && visible && settings.layout === 'push' && settings.displayMode === 'always';
    if (want) {
      if (!pushed) {
        savedMargin = [de.style.getPropertyValue('margin-top'), de.style.getPropertyPriority('margin-top')];
        pushed = true;
      }
      // CSSOM (not a <style> element), so strict page CSPs don't block it.
      de.style.setProperty('margin-top', settings.barHeight + 'px', 'important');
    } else if (pushed) {
      pushed = false;
      if (savedMargin && savedMargin[0]) de.style.setProperty('margin-top', savedMargin[0], savedMargin[1]);
      else de.style.removeProperty('margin-top');
    }
  }

  const display = FB.createDisplay({ host, bar, onChange: (v) => applyPush(v) });

  // ---------- data ----------
  async function guarded(fn) {
    try { return await fn(); }
    catch (e) {
      if (FB.isInvalidatedError(e) || !FB.contextAlive()) teardown();
      else console.warn('[FavBro]', e);
      return undefined;
    }
  }

  const loadTree = async () => {
    const data = await send({ type: MSG.GET_DATA });
    return data ? data.tree : null;
  };

  async function loadAll() {
    await guarded(async () => {
      const [s, local, tree] = await Promise.all([
        FB.getSettings(),
        chrome.storage.local.get([L.separators, L.customIcon]),
        loadTree(),
      ]);
      if (dead) return;
      settings = s;
      await bar.update({ settings: s, tree, separators: local[L.separators] || [], customIcon: local[L.customIcon] || null });
      display.setSettings(s);
      applyPush(display.isVisible());
    });
  }

  const onMessage = (msg) => {
    if (dead || !msg) return;
    if (msg.type === MSG.BOOKMARKS_CHANGED) guarded(async () => bar.update({ tree: await loadTree() }));
    else if (msg.type === MSG.TOGGLE) display.toggle();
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
    globalThis.__favbroActive = false;
  }

  loadAll();
})();
