/* FavBro — FavBro's own right-click menu (insert / delete separators, settings). */
(function (g) {
  'use strict';
  const FB = g.FavBro;
  const UI = (FB.ui = FB.ui || {});

  /** items: [{label, run} | {sep: true}] */
  UI.createContextMenu = function ({ layer, onChange }) {
    let cur = null;
    let restore = null;

    function close() {
      if (!cur) return;
      cur.el.remove();
      cur = null;
      if (restore && restore.isConnected) restore.focus({ preventScroll: true });
      restore = null;
      onChange && onChange();
    }

    function open(x, y, items, focusBack) {
      close();
      const el = UI.el('div', 'menu ctx');
      el.tabIndex = -1;
      el.setAttribute('role', 'menu');
      const rows = [];
      const acts = [];
      for (const it of items) {
        if (it.sep) { el.appendChild(UI.el('div', 'hsep')); continue; }
        const r = UI.el('div', 'row plain');
        r.setAttribute('role', 'menuitem');
        const lb = UI.el('span', 'lb');
        lb.textContent = it.label;
        r.appendChild(lb);
        el.appendChild(r);
        rows.push(r);
        acts.push(it.run);
      }
      layer.appendChild(el);
      UI.place(el, { left: x, right: x, top: y, bottom: y }, 'point');
      cur = { el, rows, active: -1 };
      restore = focusBack || null;

      const setActive = (i) => {
        rows.forEach((r) => r.classList.remove('active'));
        cur.active = i;
        if (rows[i]) rows[i].classList.add('active');
      };
      const run = (i) => { const fn = acts[i]; close(); if (fn) fn(); };

      el.addEventListener('mouseover', (ev) => {
        const r = ev.target.closest('.row');
        if (r) setActive(rows.indexOf(r));
      });
      el.addEventListener('click', (ev) => {
        const r = ev.target.closest('.row');
        if (r) run(rows.indexOf(r));
      });
      el.addEventListener('keydown', (ev) => {
        const n = rows.length;
        if (ev.key === 'ArrowDown') setActive((cur.active + 1) % n);
        else if (ev.key === 'ArrowUp') setActive((cur.active - 1 + n) % n);
        else if (ev.key === 'Enter' || ev.key === ' ') { if (cur.active >= 0) run(cur.active); }
        else if (ev.key === 'Escape' || ev.key === 'Tab') close();
        else return;
        ev.preventDefault();
      });
      el.focus({ preventScroll: true });
      onChange && onChange();
    }

    return { open, close, isOpen: () => !!cur, contains: (n) => !!cur && cur.el.contains(n) };
  };
})(globalThis);
