/* FavBro — message types and safe messaging helpers. */
(function (g) {
  'use strict';
  const FB = (g.FavBro = g.FavBro || {});

  FB.MSG = {
    GET_DATA: 'fb:getData',              // cs -> sw : {tree, separators, settings, fallback}
    BOOKMARKS_CHANGED: 'fb:bmChanged',   // sw -> cs
    OPEN: 'fb:open',                     // cs -> sw : {url, where: current|background|window}
    OPEN_ALL: 'fb:openAll',              // cs -> sw : {folderId}
    SEP_ADD: 'fb:sepAdd',                // cs -> sw : {folderId, afterId}
    SEP_DELETE: 'fb:sepDelete',          // cs -> sw : {id}
    SEP_MOVE: 'fb:sepMove',              // cs -> sw : {id, folderId, afterId}
    BM: 'fb:bm',                         // cs -> sw : {op: update|create|move|remove, args} (user-requested edits)
    UNDO: 'fb:undo',                     // cs -> sw : undo the last change
    TOGGLE: 'fb:toggle',                 // sw -> cs
    PING: 'fb:ping',                     // sw -> cs : status for the options page diagnostics
    CHECK_TABS: 'fb:checkTabs',          // options -> sw : ping all tabs
    TABITBRO: 'fb:tabitbro',             // options -> sw -> cs : what does TabItBro answer in a web page?
    REPLACE_EVENT: 'favbro:replace',     // DOM event: a newer instance asks older ones to leave
  };

  // Opt-in "browser pages": only usable with the browsers' experiment flags
  // #extensions-on-chrome-urls / #extensions-on-extension-urls (optional_host_permissions).
  FB.BROWSER_PAGE_ORIGINS = ['chrome://*/*', 'chrome-extension://*/*'];

  FB.isScriptUrl = (url) => /^\s*javascript:/i.test(url || '');

  /** True when the extension context of this (content) script is still alive. */
  FB.contextAlive = function () {
    try { return !!(chrome.runtime && chrome.runtime.id); } catch (e) { return false; }
  };

  FB.isInvalidatedError = function (e) {
    const m = String((e && e.message) || e || '');
    return /context invalidated/i.test(m);
  };
})(globalThis);
