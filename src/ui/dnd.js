/* FavBro — drag and drop on the bar and in menus (pointer events, inside the shadow root).
 * The bar decides what may be dragged and what a drop means; this module only tracks the
 * pointer, finds the target, draws the indicator and auto-opens folders. */
(function (g) {
  'use strict';
  const FB = g.FavBro;
  const UI = (FB.ui = FB.ui || {});

  const TARGETS = '.item, .row, .sep, .hsep, .placeholder';
  const THRESHOLD = 5;      // px before a press becomes a drag
  const OPEN_DELAY = 600;   // ms hovering a folder before it opens

  /**
   * cfg: {
   *   root, wrap, layer, rowEntry,
   *   canDrag(entry) -> bool, label(entry) -> string,
   *   canDropInto(dragEntry, targetEntry) -> bool,
   *   drop(dragEntry, hit),            // hit = {entry, where: before|after|into}
   *   openFolder(el),                  // open a bar folder / the » menu while dragging
   * }
   */
  UI.createDnd = function (cfg) {
    let press = null;   // {x, y, el, entry, id}
    let drag = null;    // {entry, el, ghost, line, hit, openTimer, openEl}
    let suppressClick = false;

    const line = UI.el('div', 'drop-line');

    function hitTest(x, y) {
      const under = cfg.root.elementFromPoint(x, y);
      if (!under) return null;
      const more = under.closest('.more');
      if (more) return { el: more, more: true };
      const t = under.closest(TARGETS);
      if (!t || t === drag.el) return null;
      const entry = cfg.rowEntry.get(t);
      if (!entry) return null;
      const horizontal = t.classList.contains('item') || t.classList.contains('sep') || t.classList.contains('placeholder');
      const r = t.getBoundingClientRect();
      const pos = horizontal ? (x - r.left) / Math.max(1, r.width) : (y - r.top) / Math.max(1, r.height);
      let where = pos < 0.5 ? 'before' : 'after';
      if (entry.kind === 'empty') where = 'into';
      else if (entry.kind === 'folder' && pos > 0.25 && pos < 0.75 && cfg.canDropInto(drag.entry, entry)) where = 'into';
      return { el: t, entry, where, horizontal, rect: r };
    }

    function show(hit) {
      if (drag.hit && drag.hit.el && drag.hit.el !== (hit && hit.el)) drag.hit.el.classList.remove('drop-into');
      drag.hit = hit;
      // Auto-open folders (and the » menu) after hovering them.
      const openEl = hit && (hit.more || (hit.where === 'into' && hit.el.classList.contains('item'))) ? hit.el : null;
      if (openEl !== drag.openEl) {
        clearTimeout(drag.openTimer);
        drag.openEl = openEl;
        if (openEl) drag.openTimer = setTimeout(() => cfg.openFolder(openEl), OPEN_DELAY);
      }
      if (!hit || hit.more) { line.remove(); return; }
      if (hit.where === 'into') {
        hit.el.classList.add('drop-into');
        line.remove();
        return;
      }
      hit.el.classList.remove('drop-into');
      const r = hit.rect;
      const s = line.style;
      if (hit.horizontal) {
        Object.assign(s, { width: '2px', height: r.height + 'px', top: r.top + 'px',
          left: (hit.where === 'before' ? r.left - 2 : r.right) + 'px' });
      } else {
        Object.assign(s, { height: '2px', width: r.width + 'px', left: r.left + 'px',
          top: (hit.where === 'before' ? r.top - 1 : r.bottom - 1) + 'px' });
      }
      if (!line.isConnected) cfg.layer.appendChild(line);
    }

    function begin(e) {
      const ghost = UI.el('div', 'ghost');
      ghost.textContent = cfg.label(press.entry);
      cfg.layer.appendChild(ghost);
      press.el.classList.add('dragging');
      drag = { entry: press.entry, el: press.el, ghost, hit: null, openTimer: null, openEl: null };
      move(e);
    }

    function move(e) {
      drag.ghost.style.left = (e.clientX + 12) + 'px';
      drag.ghost.style.top = (e.clientY + 10) + 'px';
      show(hitTest(e.clientX, e.clientY));
    }

    function end(commit) {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onCancel);
      if (drag) {
        clearTimeout(drag.openTimer);
        drag.ghost.remove();
        line.remove();
        drag.el.classList.remove('dragging');
        if (drag.hit && drag.hit.el) drag.hit.el.classList.remove('drop-into');
        const d = drag;
        drag = null;
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 0);
        if (commit && d.hit && !d.hit.more) cfg.drop(d.entry, d.hit);
      }
      press = null;
    }

    function onMove(e) {
      if (!press) return;
      if (!drag) {
        if (Math.abs(e.clientX - press.x) < THRESHOLD && Math.abs(e.clientY - press.y) < THRESHOLD) return;
        begin(e);
      } else move(e);
    }
    const onUp = () => end(true);
    const onCancel = () => end(false);
    function onKey(e) {
      if (e.key === 'Escape' && drag) { e.preventDefault(); e.stopPropagation(); end(false); }
    }

    cfg.wrap.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('.dialog, .toast, .ctx')) return;
      const el = e.target.closest(TARGETS);
      const entry = el && cfg.rowEntry.get(el);
      if (!entry || !cfg.canDrag(entry)) return;
      press = { x: e.clientX, y: e.clientY, el, entry };
      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onUp, true);
      window.addEventListener('keydown', onKey, true);
      window.addEventListener('blur', onCancel);
    });

    // The click that ends a drag must not open the bookmark.
    for (const type of ['click', 'auxclick']) {
      cfg.wrap.addEventListener(type, (e) => {
        if (suppressClick) { e.stopPropagation(); e.preventDefault(); }
      }, true);
    }

    return { isDragging: () => !!drag, destroy: () => end(false) };
  };
})(globalThis);
