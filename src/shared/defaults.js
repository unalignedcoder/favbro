/* FavBro — settings schema and defaults. Shared by SW, content script and options page. */
(function (g) {
  'use strict';
  const FB = (g.FavBro = g.FavBro || {});

  FB.SCHEMA_VERSION = 1;

  FB.DENSITY_PRESETS = {
    compact:     { spacing: 1, barHeight: 24, menuItemHeight: 22, fontSize: 12 },
    normal:      { spacing: 4, barHeight: 30, menuItemHeight: 26, fontSize: 13 },
    comfortable: { spacing: 8, barHeight: 36, menuItemHeight: 32, fontSize: 14 },
  };

  // Flat keys: each is one storage.sync item (well under the per-item quota).
  FB.DEFAULTS = {
    schemaVersion: FB.SCHEMA_VERSION,
    folderId: null,            // null = native bookmarks/favorites bar root
    displayMode: 'always',     // always | hover | addressbar (= on a click in the toolbar) | hotkey
    layout: 'overlay',         // overlay | push
    hoverZone: 8,              // px from the top edge
    hoverShowDelay: 150,       // ms
    hoverHideDelay: 600,       // ms
    abHideDelay: 400,          // ms
    searchEngine: 'default',   // new tab page: default (browser's) | google | qwant | yandex | bing | claude | chatgpt | grok
    folderOpen: 'click',       // click | hover
    folderHoverDelay: 250,     // ms
    openAllConfirm: 10,        // confirm "open all" above this many bookmarks (0 = always ask)
    allowEdit: true,           // edit / rename / delete / new folder / drag and drop from the bar
    clickTarget: 'current',    // current | newtab : where a plain click opens a bookmark
    newTabBackground: false,   // with clickTarget newtab: open it in the background
    followTabItBro: true,      // use TabItBro's "Bookmarks" / "Open in background" settings when it answers
    densityPreset: 'normal',   // compact | normal | comfortable | custom
    spacing: 4,                // px between items (bar) / horizontal padding (menus)
    barHeight: 30,
    menuItemHeight: 26,
    fontSize: 13,
    maxLabelWidth: 160,        // px, labels are ellipsized beyond this
    show: 'both',              // both | icon | label
    align: 'left',             // left | center (items on the bar)
    folderIcon: 'yellow',      // yellow | flat | outline | classic | custom
    flatColor: '#4a8fe7',
    theme: 'system',           // system | light | dark
    bgOpacity: 100,            // %
    shadow: true,
  };

  // New tab page search engines. %s = the encoded query. "default" uses chrome.search (the
  // browser's own default engine).
  FB.SEARCH_ENGINES = {
    default: { name: 'Browser default' },
    google: { name: 'Google', url: 'https://www.google.com/search?q=%s' },
    bing: { name: 'Bing', url: 'https://www.bing.com/search?q=%s' },
    qwant: { name: 'Qwant', url: 'https://www.qwant.com/?q=%s' },
    yandex: { name: 'Yandex', url: 'https://yandex.com/search/?text=%s' },
    claude: { name: 'Claude', url: 'https://claude.ai/new?q=%s' },
    chatgpt: { name: 'ChatGPT', url: 'https://chatgpt.com/?q=%s' },
    grok: { name: 'Grok', url: 'https://grok.com/?q=%s' },
  };

  const ENUMS = {
    align: ['left', 'center'],
    searchEngine: Object.keys(FB.SEARCH_ENGINES),
    displayMode: ['always', 'hover', 'addressbar', 'hotkey'],
    clickTarget: ['current', 'newtab'],
    layout: ['overlay', 'push'],
    folderOpen: ['click', 'hover'],
    densityPreset: ['compact', 'normal', 'comfortable', 'custom'],
    show: ['both', 'icon', 'label'],
    folderIcon: ['yellow', 'flat', 'outline', 'classic', 'custom'],
    theme: ['system', 'light', 'dark'],
  };

  const RANGES = {
    hoverZone: [1, 60], hoverShowDelay: [0, 3000], hoverHideDelay: [0, 5000],
    abHideDelay: [0, 5000], folderHoverDelay: [0, 2000], openAllConfirm: [0, 500],
    spacing: [0, 24], barHeight: [18, 64], menuItemHeight: [16, 56], fontSize: [9, 24],
    maxLabelWidth: [24, 600], bgOpacity: [20, 100],
  };

  /** Returns a complete, validated settings object from whatever was stored. */
  FB.migrate = function (stored) {
    const out = Object.assign({}, FB.DEFAULTS);
    if (!stored || typeof stored !== 'object') return out;
    for (const k of Object.keys(FB.DEFAULTS)) {
      if (!(k in stored)) continue;
      const v = stored[k];
      const d = FB.DEFAULTS[k];
      if (k === 'folderId') { if (v === null || typeof v === 'string') out[k] = v; continue; }
      if (typeof v !== typeof d) continue;
      if (ENUMS[k] && !ENUMS[k].includes(v)) continue;
      if (RANGES[k]) { const [lo, hi] = RANGES[k]; out[k] = Math.min(hi, Math.max(lo, Math.round(v))); continue; }
      if (k === 'flatColor' && !/^#[0-9a-f]{6}$/i.test(v)) continue;
      out[k] = v;
    }
    out.schemaVersion = FB.SCHEMA_VERSION;
    return out;
  };

  FB.RANGES = RANGES;

  /**
   * Where a plain click on a bookmark opens it: 'current' | 'tab' | 'tab-bg'.
   * tabitbro = {bookmarks, openInBackground} from TabItBro, or null when it didn't answer.
   */
  FB.clickTarget = function (s, tabitbro) {
    const follow = !!(s.followTabItBro && tabitbro && typeof tabitbro.bookmarks === 'boolean');
    const newTab = follow ? tabitbro.bookmarks : s.clickTarget === 'newtab';
    const background = follow ? !!tabitbro.openInBackground : !!s.newTabBackground;
    return newTab ? (background ? 'tab-bg' : 'tab') : 'current';
  };
  FB.ENUMS = ENUMS;

  // folderId is a bookmark id, which differs between devices, so it lives in storage.local.
  // Everything else is in storage.sync.
  FB.getSettings = async function () {
    const [s, l] = await Promise.all([chrome.storage.sync.get(null), chrome.storage.local.get('folderId')]);
    return FB.migrate(Object.assign({}, s, { folderId: l.folderId === undefined ? null : l.folderId }));
  };

  /** Writes a partial settings object (validated). */
  FB.setSettings = async function (partial) {
    const current = await FB.getSettings();
    const merged = FB.migrate(Object.assign(current, partial));
    const sync = {};
    for (const k of Object.keys(partial)) if (k in merged && k !== 'folderId') sync[k] = merged[k];
    if (Object.keys(sync).length) await chrome.storage.sync.set(sync);
    if ('folderId' in partial) await chrome.storage.local.set({ folderId: merged.folderId });
    return merged;
  };

  /** True if a storage.onChanged event affects settings. */
  FB.isSettingsChange = function (changes, area) {
    return area === 'sync' || (area === 'local' && 'folderId' in changes);
  };

  // storage.local keys
  FB.LOCAL = {
    separators: 'separators',             // [{id, folderId, afterId|null}]
    dropped: 'separatorsDropped',         // number
    fallback: 'folderFallbackNotice',     // {missingId, at} | null
    customIcon: 'customFolderIcon',       // {png: base64 (no prefix), w, h} | null
  };
})(globalThis);
