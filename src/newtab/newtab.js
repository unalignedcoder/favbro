/* FavBro — new tab page: the bar (always visible) and a search box. */
(async function () {
  'use strict';
  const FB = globalThis.FavBro;
  const L = FB.LOCAL;
  const $ = (s) => document.querySelector(s);
  FB.i18n.apply(document);

  let settings = await FB.getSettings();

  // ---------------- search ----------------
  function engineOf(s) {
    const id = s.searchEngine === 'default' && !(chrome.search && chrome.search.query) ? 'bing' : s.searchEngine;
    return { id, ...FB.SEARCH_ENGINES[id] };
  }

  function showEngine() {
    const e = engineOf(settings);
    $('#q').placeholder = e.id === 'default' ? FB.t('ntSearchWeb') : FB.t('ntSearchWith', e.name);
  }

  $('#search').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const text = $('#q').value.trim();
    if (!text) return;
    const e = engineOf(settings);
    if (e.id === 'default') {
      chrome.search.query({ text, disposition: 'CURRENT_TAB' });
    } else {
      location.href = e.url.replace('%s', encodeURIComponent(text));
    }
  });

  // ---------------- bar ----------------
  const host = $('#bar-host');
  const root = host.attachShadow({ mode: 'closed' });
  const favBase = chrome.runtime.getURL('/_favicon/');
  const favSize = (devicePixelRatio || 1) > 1 ? 32 : 16;
  const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => null);

  const bar = FB.ui.createBar({
    root, host, preview: false,
    faviconUrl: (url) => favBase + '?pageUrl=' + encodeURIComponent(url) + '&size=' + favSize,
    actions: {
      open: (url, where) => send({ type: FB.MSG.OPEN, url, where }),
      openAll: (folderId) => send({ type: FB.MSG.OPEN_ALL, folderId }),
      sepAdd: (folderId, afterId) => send({ type: FB.MSG.SEP_ADD, folderId, afterId }),
      sepDelete: (id) => send({ type: FB.MSG.SEP_DELETE, id }),
      sepMove: (id, folderId, afterId) => send({ type: FB.MSG.SEP_MOVE, id, folderId, afterId }),
      openOptions: () => chrome.runtime.openOptionsPage(),
      bm: (op, args) => chrome.runtime.sendMessage({ type: FB.MSG.BM, op, args }).catch((e) => ({ ok: false, error: e.message })),
      undo: () => chrome.runtime.sendMessage({ type: FB.MSG.UNDO }).catch((e) => ({ ok: false, error: e.message })),
    },
    onEscape: () => bar.releaseFocus(),
  });

  // The bar is always visible here; keep the search box clear of it.
  function layoutForBar() {
    document.body.style.paddingTop = settings.barHeight + 'px';
  }

  async function refresh(full) {
    const { id } = await FB.resolveFolder(settings.folderId);
    const [tree, local] = await Promise.all([FB.buildSubtree(id), chrome.storage.local.get([L.separators, L.customIcon])]);
    const p = { tree, separators: local[L.separators] || [] };
    if (full) Object.assign(p, { settings, customIcon: local[L.customIcon] || null });
    await bar.update(p);
  }

  // ---------------- live updates ----------------
  let t = null;
  const onBookmarks = () => { clearTimeout(t); t = setTimeout(() => refresh(false), 150); };
  for (const ev of ['onCreated', 'onChanged', 'onMoved', 'onRemoved', 'onChildrenReordered', 'onImportEnded']) {
    if (chrome.bookmarks[ev]) chrome.bookmarks[ev].addListener(onBookmarks);
  }
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (FB.isSettingsChange(changes, area)) {
      settings = await FB.getSettings();
      showEngine();
      layoutForBar();
      refresh(true);
    } else if (area === 'local' && (L.separators in changes || L.customIcon in changes)) {
      refresh(L.customIcon in changes);
    }
  });

  showEngine();
  layoutForBar();
  await refresh(true);
  bar.setVisible(true);
})();
