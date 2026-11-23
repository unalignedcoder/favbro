/* FavBro — opening bookmarks. Done here (not by the page) so that browser-internal URLs such as
 * edge://settings work too, and so background tabs / new windows are possible. */
(function (g) {
  'use strict';
  const FB = g.FavBro;

  FB.openUrl = async function (url, where, tab) {
    if (!url || FB.isScriptUrl(url)) return;
    if (where === 'window') return chrome.windows.create({ url });
    if (where === 'current' && tab && tab.id != null) return chrome.tabs.update(tab.id, { url });
    // 'tab' = new tab in front, 'tab-bg' / 'background' = new tab behind; next to the current tab.
    const props = { url, active: where === 'tab' };
    if (tab && tab.id != null) Object.assign(props, { index: tab.index + 1, openerTabId: tab.id, windowId: tab.windowId });
    return chrome.tabs.create(props);
  };

  /** Opens the bookmarks directly in a folder, in background tabs, in order. */
  FB.openAll = async function (folderId, tab) {
    const kids = await chrome.bookmarks.getChildren(folderId);
    const urls = kids
      .filter((k) => k.url !== undefined && !FB.isNativeSeparator(k) && !FB.isScriptUrl(k.url))
      .map((k) => k.url);
    let index = tab ? tab.index + 1 : undefined;
    for (const url of urls) {
      const props = { url, active: false };
      if (tab) Object.assign(props, { index: index++, openerTabId: tab.id, windowId: tab.windowId });
      await chrome.tabs.create(props);
    }
  };
})(globalThis);
