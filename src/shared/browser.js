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
    edge: { name: 'Microsoft Edge', shortcuts: 'edge://extensions/shortcuts', bar: 'Favorites bar' },
    chrome: { name: 'Google Chrome', shortcuts: 'chrome://extensions/shortcuts', bar: 'Bookmarks bar' },
    vivaldi: { name: 'Vivaldi', shortcuts: 'vivaldi://extensions/shortcuts', bar: 'Bookmarks bar',
      note: 'In Vivaldi you can also assign it under Settings › Keyboard › Extensions.' },
    opera: { name: 'Opera', shortcuts: 'opera://extensions/shortcuts', bar: 'Bookmarks bar' },
  };
})(globalThis);
