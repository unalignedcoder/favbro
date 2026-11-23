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
    TOGGLE: 'fb:toggle',                 // sw -> cs
    REPLACE_EVENT: 'favbro:replace',     // DOM event: a newer instance asks older ones to leave
  };

  /** True when the extension context of this (content) script is still alive. */
  FB.contextAlive = function () {
    try { return !!(chrome.runtime && chrome.runtime.id); } catch (e) { return false; }
  };

  FB.isInvalidatedError = function (e) {
    const m = String((e && e.message) || e || '');
    return /Extension context invalidated|context invalidated|Receiving end does not exist/i.test(m);
  };
})(globalThis);
