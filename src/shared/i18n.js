/* FavBro — translations. All user-facing text lives in _locales/<lang>/messages.json.
 *   FB.t(name, a, b)          -> message with $1, $2 replaced
 *   FB.tn(name, n, ...)       -> picks name_one (n === 1) or name_other, with $1 = n
 *   FB.i18n.apply(root)       -> fills [data-i18n] (text), [data-i18n-title], [data-i18n-placeholder],
 *                                [data-i18n-aria] (aria-label), [data-i18n-alt] in a page or subtree
 * The browser chooses the language; missing translations fall back to English (default_locale). */
(function (g) {
  'use strict';
  const FB = (g.FavBro = g.FavBro || {});

  FB.t = function (key, ...subs) {
    let m = '';
    try { m = chrome.i18n.getMessage(key, subs.length ? subs.map(String) : undefined); } catch (e) { /* no context */ }
    return m || key; // a visible key name makes a missing string easy to spot
  };

  FB.tn = function (key, n, ...subs) {
    return FB.t(key + (n === 1 ? '_one' : '_other'), n, ...subs);
  };

  FB.i18n = {
    apply(root) {
      const r = root || document;
      for (const el of r.querySelectorAll('[data-i18n]')) {
        const msg = FB.t(el.dataset.i18n);
        const href = el.dataset.i18nHref;
        const m = href && msg.match(/^([\s\S]*?)\[([^\]]+)\]([\s\S]*)$/);
        if (!m) { el.textContent = msg; continue; }
        // "text [linked words] text": the bracketed words become a link (built as nodes, no HTML parsing).
        const a = document.createElement('a');
        a.href = href;
        a.title = href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = m[2];
        el.replaceChildren(m[1], a, m[3]);
      }
      for (const el of r.querySelectorAll('[data-i18n-title]')) el.title = FB.t(el.dataset.i18nTitle);
      for (const el of r.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = FB.t(el.dataset.i18nPlaceholder);
      for (const el of r.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', FB.t(el.dataset.i18nAria));
      for (const el of r.querySelectorAll('[data-i18n-alt]')) el.alt = FB.t(el.dataset.i18nAlt);
      if (r === document) {
        const lang = (chrome.i18n && chrome.i18n.getUILanguage && chrome.i18n.getUILanguage()) || 'en';
        document.documentElement.lang = lang;
      }
    },
  };
})(globalThis);
