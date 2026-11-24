/* FavBro — background service worker. */
importScripts(
  '../shared/defaults.js',
  '../shared/msg.js',
  '../shared/vivaldi.js',
  '../shared/tree.js',
  'separators.js',
  'edit.js',
  'actions.js'
);

(function (g) {
  'use strict';
  const FB = g.FavBro;
  const MSG = FB.MSG;

  // Files injected into already-open tabs on install/update (same list as the manifest).
  const CONTENT_FILES = [
    'src/shared/defaults.js', 'src/shared/i18n.js', 'src/shared/msg.js', 'src/shared/icons.js',
    'src/ui/styles.js', 'src/ui/menu.js', 'src/ui/ctxmenu.js', 'src/ui/dialogs.js', 'src/ui/dnd.js', 'src/ui/bar.js',
    'src/content/display.js', 'src/content/tabitbro.js', 'src/content/content.js',
  ];

  // ---------- tree cache ----------
  let cache = null; // {folderId, tree, fallback}

  async function getTree() {
    if (cache) return cache;
    const settings = await FB.getSettings();
    const { id, fallback } = await FB.resolveFolder(settings.folderId);
    const tree = await FB.buildSubtree(id);
    cache = { folderId: id, tree, fallback };
    if (fallback) {
      const r = await chrome.storage.local.get(FB.LOCAL.fallback);
      if (!r[FB.LOCAL.fallback] || r[FB.LOCAL.fallback].missingId !== settings.folderId) {
        await chrome.storage.local.set({ [FB.LOCAL.fallback]: { missingId: settings.folderId, at: Date.now() } });
      }
    }
    return cache;
  }

  // ---------- broadcasting ----------
  let importing = false;
  let bcastTimer = null;

  function invalidate() {
    cache = null;
    if (importing) return;
    clearTimeout(bcastTimer);
    bcastTimer = setTimeout(broadcast, 150);
  }

  async function broadcast() {
    const tabs = await chrome.tabs.query({});
    for (const t of tabs) {
      chrome.tabs.sendMessage(t.id, { type: MSG.BOOKMARKS_CHANGED }, { frameId: 0 }).catch(() => {});
    }
  }

  // ---------- bookmark events (top level so they wake the worker) ----------
  chrome.bookmarks.onCreated.addListener(() => invalidate());
  chrome.bookmarks.onChanged.addListener(() => invalidate());
  chrome.bookmarks.onMoved.addListener((id, info) => { FB.sepOnMoved(id, info); invalidate(); });
  chrome.bookmarks.onRemoved.addListener((id, info) => { FB.sepOnRemoved(id, info); invalidate(); });
  // Sorting a folder: separators follow their anchor items, nothing to rewrite.
  chrome.bookmarks.onChildrenReordered.addListener(() => invalidate());
  if (chrome.bookmarks.onImportBegan) chrome.bookmarks.onImportBegan.addListener(() => { importing = true; });
  if (chrome.bookmarks.onImportEnded) {
    chrome.bookmarks.onImportEnded.addListener(() => {
      importing = false;
      invalidate();
      FB.scheduleValidate();
    });
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && 'folderId' in changes) {
      cache = null;
      chrome.storage.local.remove(FB.LOCAL.fallback);
    }
  });

  // ---------- messages ----------
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (!msg || typeof msg.type !== 'string') return;
    const tab = sender.tab;
    const run = async () => {
      switch (msg.type) {
        case MSG.GET_DATA: {
          const { tree, folderId } = await getTree();
          return { tree, folderId };
        }
        case MSG.OPEN: return void (await FB.openUrl(String(msg.url), msg.where, tab));
        case MSG.OPEN_ALL: return void (await FB.openAll(String(msg.folderId), tab));
        case MSG.SEP_ADD: await FB.recordSepUndo(); return void (await FB.sepAdd(msg.folderId, msg.afterId));
        case MSG.SEP_DELETE: await FB.recordSepUndo(); return void (await FB.sepDelete(String(msg.id)));
        case MSG.SEP_MOVE: await FB.recordSepUndo(); return void (await FB.sepMove(String(msg.id), msg.folderId, msg.afterId));
        case MSG.BM: return FB.bmOp(String(msg.op), msg.args);
        case MSG.UNDO: return FB.bmUndo();
        case 'fb:validate': return void FB.scheduleValidate(0);
        case 'fb:sepImport': {
          // Only from FavBro's own extension pages (the options page), never from content scripts.
          if (sender.id !== chrome.runtime.id || !sender.url || !sender.url.startsWith(chrome.runtime.getURL(''))) return undefined;
          const items = (Array.isArray(msg.items) ? msg.items : [])
            .filter((it) => it && typeof it.folderId === 'string' && (it.afterId === null || typeof it.afterId === 'string'));
          return void (await FB.sepImport(items, msg.mode === 'replace' ? 'replace' : 'merge'));
        }
        case 'fb:openOptions': return void chrome.runtime.openOptionsPage();
        case MSG.CHECK_TABS: return checkTabs(!!msg.inject);
        case MSG.TABITBRO: return askTabItBro();
        default: return undefined;
      }
    };
    run().then((r) => reply({ ok: true, data: r }), (e) => reply({ ok: false, error: String(e && e.message || e) }));
    return true;
  });

  // ---------- diagnostics: is the content script alive in each tab? ----------
  const isWebUrl = (u) => /^(https?|file):/i.test(u || '');

  // ---------- opt-in: browser pages and other extensions' pages ----------
  const BP_ID = 'favbro-browser-pages';
  const OWN = chrome.runtime.getURL('');
  let granted = []; // origins of FB.BROWSER_PAGE_ORIGINS the user granted

  async function grantedBrowserPages() {
    const out = [];
    for (const o of FB.BROWSER_PAGE_ORIGINS) {
      try { if (await chrome.permissions.contains({ origins: [o] })) out.push(o); } catch (e) { /* pattern unknown without the flag */ }
    }
    return out;
  }

  /** Can FavBro's content script run on this tab's page? */
  const canRun = (u) => {
    if (isWebUrl(u)) return true;
    if (!u || u.startsWith(OWN)) return false; // FavBro's own pages draw their bar themselves
    if (/^chrome:/i.test(u) || /^edge:/i.test(u) || /^vivaldi:/i.test(u)) return granted.includes('chrome://*/*');
    if (/^chrome-extension:/i.test(u)) return granted.includes('chrome-extension://*/*');
    return false;
  };

  /** (Un)registers the content script for the granted special pages; optionally starts it in open tabs. */
  async function syncBrowserPages(injectOpen) {
    granted = await grantedBrowserPages();
    try { await chrome.scripting.unregisterContentScripts({ ids: [BP_ID] }); } catch (e) { /* not registered */ }
    if (!granted.length) return;
    try {
      await chrome.scripting.registerContentScripts([{
        id: BP_ID, matches: granted, excludeMatches: [OWN + '*'], js: CONTENT_FILES,
        runAt: 'document_start', allFrames: false, persistAcrossSessions: true,
      }]);
    } catch (e) { console.warn('[FavBro] browser pages:', e); return; }
    if (!injectOpen) return;
    for (const t of await chrome.tabs.query({})) {
      if (!isWebUrl(t.url) && canRun(t.url)) chrome.scripting.executeScript({ target: { tabId: t.id }, files: CONTENT_FILES }).catch(() => {});
    }
  }
  grantedBrowserPages().then((g) => { granted = g; });
  if (chrome.permissions.onAdded) chrome.permissions.onAdded.addListener(() => syncBrowserPages(true));
  if (chrome.permissions.onRemoved) chrome.permissions.onRemoved.addListener(() => syncBrowserPages(false));

  function ping(tabId) {
    return Promise.race([
      chrome.tabs.sendMessage(tabId, { type: MSG.PING }, { frameId: 0 }).catch((e) => ({ running: false, why: String(e.message || e) })),
      new Promise((r) => setTimeout(() => r({ running: false, why: 'timeout' }), 1500)),
    ]);
  }

  async function checkTabs(inject) {
    granted = await grantedBrowserPages();
    const tabs = await chrome.tabs.query({});
    const out = [];
    for (const t of tabs) {
      if (!canRun(t.url)) { out.push({ id: t.id, url: t.url || '', web: false }); continue; }
      let st = await ping(t.id);
      if ((!st || !st.running) && inject) {
        try {
          await chrome.scripting.executeScript({ target: { tabId: t.id }, files: CONTENT_FILES });
          st = await ping(t.id);
        } catch (e) { st = { running: false, why: String(e.message || e) }; }
      }
      if (!st || !st.running) {
        // Read FavBro's startup record from the tab's extension world, even if startup failed.
        try {
          const [res] = await chrome.scripting.executeScript({
            target: { tabId: t.id },
            func: () => ({
              namespace: Object.keys(globalThis.FavBro || {}).length,
              ui: !!(globalThis.FavBro && globalThis.FavBro.ui && globalThis.FavBro.ui.createBar),
              status: globalThis.__favbroStatus || null,
              readyState: document.readyState,
            }),
          });
          st = Object.assign({ running: false }, st, { probe: res && res.result });
        } catch (e) {
          st = Object.assign({ running: false }, st, { probeError: String(e.message || e) });
        }
      }
      out.push(Object.assign({ id: t.id, url: t.url, web: true }, st || { running: false }));
    }
    return out;
  }

  /** TabItBro only answers inside web pages: ask FavBro's content script in a web tab. */
  async function askTabItBro() {
    const tabs = (await chrome.tabs.query({})).filter((t) => /^https?:/i.test(t.url || ''));
    tabs.sort((a, b) => Number(b.active) - Number(a.active));
    for (const t of tabs.slice(0, 5)) {
      const r = await Promise.race([
        chrome.tabs.sendMessage(t.id, { type: MSG.TABITBRO }, { frameId: 0 }).catch(() => null),
        new Promise((res) => setTimeout(() => res(null), 800)),
      ]);
      if (r) return { checked: true, tabitbro: r.tabitbro || null };
    }
    return { checked: false, tabitbro: null }; // no web tab with FavBro running
  }

  // ---------- hotkey ----------
  chrome.commands.onCommand.addListener(async (command, tab) => {
    if (command !== 'toggle-bar') return;
    if (!tab) [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) chrome.tabs.sendMessage(tab.id, { type: MSG.TOGGLE }, { frameId: 0 }).catch(() => {});
  });

  // ---------- install / startup ----------
  chrome.runtime.onInstalled.addListener(async (details) => {
    FB.scheduleValidate();
    if (details.reason === 'install') chrome.runtime.openOptionsPage();
    const tabs = await chrome.tabs.query({});
    await syncBrowserPages(false);
    for (const t of tabs) {
      if (!canRun(t.url)) continue;
      chrome.scripting.executeScript({ target: { tabId: t.id }, files: CONTENT_FILES }).catch(() => {});
    }
  });
  chrome.runtime.onStartup.addListener(() => { FB.scheduleValidate(); syncBrowserPages(false); });
  // Also on every worker start (covers re-enabling after a disable). Delayed so that the
  // bookmark event that woke the worker is re-anchored first.
  FB.scheduleValidate(3000);

  chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
})(globalThis);
