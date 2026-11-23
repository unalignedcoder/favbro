/* FavBro — asks TabItBro (the user's companion extension) how it opens bookmarks.
 *
 * Extensions can't read each other's settings, and messaging between them needs each other's
 * extension IDs (which differ per install). Both extensions run a content script in web pages, so
 * they talk through the page with two DOM events, synchronously:
 *   FavBro:   document.dispatchEvent(new CustomEvent('tabitbro:query'))
 *   TabItBro: answers during that call with
 *             CustomEvent('tabitbro:settings', { detail: '{"v":1,"bookmarks":true,"openInBackground":false}' })
 * detail is a JSON string because objects don't cross script worlds. No answer = TabItBro absent or
 * disabled. A page could send or fake these events; the worst outcome is a bookmark opening in a
 * new tab instead of the same one (or the reverse).
 */
(function (g) {
  'use strict';
  const FB = g.FavBro;

  /** {bookmarks, openInBackground} or null. */
  FB.queryTabItBro = function () {
    let answer = null;
    const on = (e) => {
      try {
        const d = JSON.parse(e.detail);
        if (d && d.v >= 1 && typeof d.bookmarks === 'boolean') {
          answer = { bookmarks: d.bookmarks, openInBackground: !!d.openInBackground };
        }
      } catch (err) { /* not for us */ }
    };
    document.addEventListener('tabitbro:settings', on);
    try {
      document.dispatchEvent(new CustomEvent('tabitbro:query'));
    } finally {
      document.removeEventListener('tabitbro:settings', on);
    }
    return answer;
  };
})(globalThis);
