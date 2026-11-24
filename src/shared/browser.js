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
    // bar / note / newtab are message keys (_locales)
    edge: { name: 'Microsoft Edge', shortcuts: 'edge://extensions/shortcuts', flags: 'edge://flags/#extensions-on-chrome-urls', bar: 'barNameFavorites', newtab: 'newtabHowEdge' },
    chrome: { name: 'Google Chrome', shortcuts: 'chrome://extensions/shortcuts', flags: 'chrome://flags/#extensions-on-chrome-urls', bar: 'barNameBookmarks', newtab: 'newtabHowChrome' },
    vivaldi: { name: 'Vivaldi', shortcuts: 'vivaldi://extensions/shortcuts', flags: 'vivaldi://flags/#extensions-on-chrome-urls', bar: 'barNameBookmarks', note: 'optHotkeyVivaldi', newtab: 'newtabHowVivaldi' },
    opera: { name: 'Opera', shortcuts: 'opera://extensions/shortcuts', flags: 'opera://flags/#extensions-on-chrome-urls', bar: 'barNameBookmarks', newtab: 'newtabHowOther' },
  };
})(globalThis);
