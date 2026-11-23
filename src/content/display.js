/* FavBro — display modes: always / hover / addressbar (toolbar click) / hotkey, for a bar at the
 * top or bottom edge; plus the hotkey toggle and fullscreen hiding.
 * All page listeners here are passive observers: nothing is ever preventDefault-ed. */
(function (g) {
  'use strict';
  const FB = g.FavBro;

  const FRAME_TAGS = new Set(['IFRAME', 'FRAME', 'EMBED', 'OBJECT']);

  /**
   * opts: { host, bar (controller), onChange(visible) }
   */
  FB.createDisplay = function (opts) {
    const { host, bar } = opts;
    let s = FB.migrate({});
    let visible = null;
    let pinned = false;      // hotkey-opened (hover / addressbar / hotkey modes)
    let userHidden = false;  // hotkey-hidden (always mode)
    let hoverShown = false;
    let abShown = false;
    let overUI = false;
    let menuOpen = false;
    let lastY = -1;
    let prevY = -1;
    // Where the pointer is, as far as the page can tell:
    let seen = false;        // the pointer has been inside the page since the tab became active
    let outTop = false;      // it left through the top (towards tabs / address bar) and hasn't come back
    let outBottom = false;   // it left through the bottom
    let inFrame = null;      // it moved into this iframe (the page gets no events from inside)
    let exitX = -1, exitY = -1;
    let showT = null;
    let hideT = null;

    const bottom = () => s.position === 'bottom';
    const vh = () => innerHeight;
    const inZone = (y) => (bottom() ? y >= vh() - s.hoverZone : y <= s.hoverZone);
    const overBarArea = (y) => (bottom() ? y >= vh() - s.barHeight : y <= s.barHeight);
    const outAtBarEdge = () => (bottom() ? outBottom : outTop);
    const clear = () => { clearTimeout(showT); clearTimeout(hideT); showT = hideT = null; };

    function wanted() {
      if (document.fullscreenElement) return false;
      if (pinned) return true;
      switch (s.displayMode) {
        case 'always': return !userHidden;
        case 'hover': return hoverShown;
        case 'addressbar': return abShown;
        default: return false;
      }
    }

    function apply() {
      let v = wanted();
      if (!v && visible && menuOpen && !document.fullscreenElement) v = true; // never yank an open menu
      if (v === visible) return;
      visible = v;
      bar.setVisible(v);
      opts.onChange && opts.onChange(v);
    }

    function scheduleHide(delay, flagOff) {
      if (hideT || menuOpen) return;
      hideT = setTimeout(() => {
        hideT = null;
        if (overUI || menuOpen) return;
        flagOff();
        apply();
      }, delay);
    }
    const cancelHide = () => { clearTimeout(hideT); hideT = null; };
    const hideHover = () => scheduleHide(s.hoverHideDelay, () => { hoverShown = false; });
    const hideAb = () => scheduleHide(s.abHideDelay, () => { abShown = false; });

    function showHoverNow() { clearTimeout(showT); showT = null; cancelHide(); hoverShown = true; apply(); }

    // ---------- page observers ----------
    function onMove(e) {
      // The browser can send a synthetic move at the exit point (e.g. on focus changes): that is
      // not the pointer coming back into the page.
      if ((outTop || outBottom) && e.clientX === exitX && e.clientY === exitY) return;
      seen = true; outTop = outBottom = false; inFrame = null;
      overUI = e.target === host;
      if (e.clientY !== lastY) prevY = lastY;
      lastY = e.clientY;

      if (s.displayMode === 'hover') {
        if (inZone(lastY) || overUI) {
          cancelHide();
          if (!hoverShown && !showT) {
            showT = setTimeout(() => { showT = null; if (inZone(lastY) || overUI) showHoverNow(); }, s.hoverShowDelay);
          }
        } else {
          clearTimeout(showT); showT = null;
          if (hoverShown) hideHover();
        }
      } else if (s.displayMode === 'addressbar' && abShown) {
        if (overUI || overBarArea(lastY)) cancelHide();
        else hideAb();
      }
    }

    function onOut(e) {
      const to = e.relatedTarget;
      if (to && FRAME_TAGS.has(to.tagName)) { inFrame = to; return; }
      if (to) return;
      // The pointer left the page (into browser UI or another window). A fast exit can report a
      // last position well inside the page, so also look at the direction of travel.
      overUI = false;
      exitX = e.clientX; exitY = e.clientY;
      const dy = e.movementY || (prevY >= 0 ? lastY - prevY : 0);
      const h = vh();
      const band = Math.max(120, h * 0.3);
      outTop = exitY <= 40 || (dy < 0 && exitY < band);
      outBottom = exitY >= h - 40 || (dy > 0 && exitY > h - band);

      if (s.displayMode === 'hover') {
        if (outAtBarEdge()) showHoverNow();       // went past the edge: certainly heading there
        else { clearTimeout(showT); showT = null; if (hoverShown) hideHover(); }
      }
    }

    /** Is the pointer most likely up in the browser's toolbar (tabs, address bar, buttons)? */
    function pointerInToolbar() {
      if (outTop) return true;
      if (!seen) return true; // never entered the page since the tab became active: it is up there
      if (inFrame && inFrame.isConnected) {
        // It moved into an iframe and may have left the page through it.
        const r = inFrame.getBoundingClientRect();
        return r.top < Math.max(120, vh() * 0.3);
      }
      return false;
    }

    // The page lost focus while the pointer is up in the browser UI: most likely a click in the
    // address bar, a toolbar or the tab strip.
    function onBlur() {
      if (s.displayMode !== 'addressbar') return;
      const likely = pointerInToolbar();
      // Check where focus went once it has moved: a click inside an iframe isn't a toolbar click.
      setTimeout(() => {
        const a = document.activeElement;
        if (a && FRAME_TAGS.has(a.tagName)) return;
        if (likely && !document.hasFocus()) { cancelHide(); abShown = true; apply(); }
      }, 0);
    }

    function onFocus() {
      if (s.displayMode === 'addressbar' && abShown && !overUI && !menuOpen) { abShown = false; apply(); }
    }

    function onVisibility() {
      if (document.visibilityState === 'visible') { seen = false; outTop = outBottom = false; inFrame = null; }
    }

    const onFs = () => apply();

    document.addEventListener('mousemove', onMove, { passive: true, capture: true });
    document.addEventListener('mouseout', onOut, { passive: true, capture: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    document.addEventListener('fullscreenchange', onFs);

    return {
      setSettings(next) {
        const reset = next.displayMode !== s.displayMode || next.position !== s.position;
        s = next;
        if (reset) { clear(); pinned = false; userHidden = false; hoverShown = false; abShown = false; }
        apply();
      },
      /** Hotkey: toggles in every mode and gives the bar keyboard focus when it appears. */
      toggle() {
        clear();
        if (s.displayMode === 'always' && !pinned) {
          userHidden = !userHidden;
        } else if (visible) {
          pinned = false; hoverShown = false; abShown = false;
        } else {
          pinned = true;
        }
        apply();
        if (visible) bar.focusFirst(); else bar.releaseFocus();
      },
      /** Esc on the bar: give focus back to the page; un-pin a hotkey-opened bar. */
      escape() {
        bar.releaseFocus();
        if (pinned) { pinned = false; apply(); }
      },
      setMenuOpen(open) {
        menuOpen = open;
        if (!open) {
          if (s.displayMode === 'hover' && hoverShown && !overUI && seen && !inZone(lastY)) hideHover();
          else if (s.displayMode === 'addressbar' && abShown && !overUI && seen && !overBarArea(lastY)) hideAb();
          apply();
        }
      },
      isVisible: () => !!visible,
      destroy() {
        clear();
        document.removeEventListener('mousemove', onMove, { capture: true });
        document.removeEventListener('mouseout', onOut, { capture: true });
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('blur', onBlur);
        window.removeEventListener('focus', onFocus);
        document.removeEventListener('fullscreenchange', onFs);
      },
    };
  };
})(globalThis);
