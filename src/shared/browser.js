/* FavBro — which browser are we in? (extension pages only) */
(function (g) {
  'use strict';
  const FB = (g.FavBro = g.FavBro || {});

  /** Resolves to 'edge' | 'vivaldi' | 'opera' | 'chrome'. */
  FB.detectBrowser = async function () {
    // Vivaldi identifies as Chrome everywhere, but adds `vivExtData` to its tab objects.
    try {
      if (chrome.tabs && chrome.tabs.getCurrent) {
        const t = await chrome.tabs.getCurrent();
        if (t && ('vivExtData' in t || 'extData' in t)) return 'vivaldi';
      }
    } catch (e) { /* ignore */ }
    const brands = ((navigator.userAgentData && navigator.userAgentData.brands) || []).map((b) => b.brand);
    const ua = navigator.userAgent || '';
    if (brands.some((b) => /Edge/i.test(b)) || /\bEdg\//.test(ua)) return 'edge';
    if (brands.some((b) => /Opera/i.test(b)) || /\bOPR\//.test(ua)) return 'opera';
    return 'chrome';
  };

  FB.BROWSER_INFO = {
    // bar / note are message keys (_locales)
    edge: { name: 'Microsoft Edge', shortcuts: 'edge://extensions/shortcuts', bar: 'barNameFavorites' },
    chrome: { name: 'Google Chrome', shortcuts: 'chrome://extensions/shortcuts', bar: 'barNameBookmarks' },
    vivaldi: { name: 'Vivaldi', shortcuts: 'vivaldi://extensions/shortcuts', bar: 'barNameBookmarks', note: 'optHotkeyVivaldi' },
    opera: { name: 'Opera', shortcuts: 'opera://extensions/shortcuts', bar: 'barNameBookmarks' },
  };
})(globalThis);
