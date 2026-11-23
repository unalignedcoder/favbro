/* FavBro — original inline SVG icons (all artwork drawn for FavBro; no third-party icon sets).
 * Icons are built with createElementNS, never innerHTML, so pages enforcing Trusted Types
 * can't break them and no network/CSP-governed load is involved. */
(function (g) {
  'use strict';
  const FB = (g.FavBro = g.FavBro || {});
  const NS = 'http://www.w3.org/2000/svg';

  /** Darken (amt < 0) or lighten (amt > 0) a #rrggbb color. */
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) =>
      Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt));
    return '#' + ch.map((c) => c.toString(16).padStart(2, '0')).join('');
  }

  // Shared folder silhouettes (16x16): back panel with tab, front panel.
  const BACK = 'M1.5 3.3c0-.55.45-1 1-1h3.55c.27 0 .52.1.7.29L7.95 3.8h5.55c.55 0 1 .45 1 1v7.9c0 .55-.45 1-1 1h-11c-.55 0-1-.45-1-1z';
  const FRONT = 'M1.5 6.2c0-.55.45-1 1-1h11c.55 0 1 .45 1 1v6.5c0 .55-.45 1-1 1h-11c-.55 0-1-.45-1-1z';

  const SPECS = {
    // Warm manila folder in the spirit of desktop file managers (original drawing).
    'folder-yellow': () => [
      ['path', { d: BACK, fill: '#D99A2B' }],
      ['path', { d: FRONT, fill: '#FFC83D' }],
      ['path', { d: 'M2.6 5.75h10.8', stroke: '#FFE590', 'stroke-width': '.8', 'stroke-linecap': 'round' }],
    ],
    // Flat, single user-chosen hue.
    'folder-flat': (color) => [
      ['path', { d: BACK, fill: shade(color, -0.28) }],
      ['path', { d: FRONT, fill: color }],
    ],
    // Monochrome outline, follows the text color.
    'folder-outline': () => [
      ['path', {
        d: 'M2 3.6c0-.55.45-1 1-1h3.05l1.5 1.55H13c.55 0 1 .45 1 1v7.25c0 .55-.45 1-1 1H3c-.55 0-1-.45-1-1z',
        fill: 'none', stroke: 'currentColor', 'stroke-width': '1.1', 'stroke-linejoin': 'round',
      }],
      ['path', { d: 'M2 6.4h12', stroke: 'currentColor', 'stroke-width': '1.1' }],
    ],
    // Beveled, square-cornered "classic desktop" look.
    'folder-classic': () => [
      ['path', { d: 'M1.5 3.5h4.8l1.1 1.4h7.1v8.6h-13z', fill: '#C9A227', stroke: '#5C4A00', 'stroke-width': '.8', 'stroke-linejoin': 'miter' }],
      ['path', { d: 'M1.5 6.1h13v7.4h-13z', fill: '#F6DC70', stroke: '#5C4A00', 'stroke-width': '.8' }],
      ['path', { d: 'M2.3 12.8V6.9h11.4', fill: 'none', stroke: '#FFF7CC', 'stroke-width': '.8' }],
    ],
    globe: () => [
      ['g', { fill: 'none', stroke: 'currentColor', opacity: '.75' }, [
        ['circle', { cx: '8', cy: '8', r: '6.2', 'stroke-width': '1.1' }],
        ['ellipse', { cx: '8', cy: '8', rx: '2.7', ry: '6.2', 'stroke-width': '1' }],
        ['path', { d: 'M2 6h12M2 10h12', 'stroke-width': '1' }],
      ]],
    ],
    chevron: () => [
      ['path', { d: 'M6 4l4 4-4 4', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }],
    ],
    more: () => [
      ['path', { d: 'M3.5 4.5L7 8l-3.5 3.5M8.5 4.5L12 8l-3.5 3.5', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }],
    ],
  };

  function build(tag, attrs, kids) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    (kids || []).forEach(([t, a, k]) => e.appendChild(build(t, a, k)));
    return e;
  }

  FB.icons = {
    names: ['folder-yellow', 'folder-flat', 'folder-outline', 'folder-classic'],
    shade,
    /** Returns a new <svg> element. */
    make(name, color) {
      const spec = SPECS[name] || SPECS['folder-yellow'];
      const svg = build('svg', { viewBox: '0 0 16 16', width: '16', height: '16', 'aria-hidden': 'true', focusable: 'false' }, spec(color || '#4a8fe7'));
      return svg;
    },
  };
})(globalThis);
