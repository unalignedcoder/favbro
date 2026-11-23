/* FavBro — display modes: always / hover / addressbar / hotkey (+ hotkey toggle, fullscreen).
 * All page listeners here are passive observers: nothing is ever preventDefault-ed. */
(function (g) {
  'use strict';
  const FB = g.FavBro;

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
    let lastY = Infinity;
    let outTop = false;      // the pointer left the page through the top and hasn't come back
    let prevY = Infinity;    // previous pointer y (for the direction of travel)
    let exitX = -1;
    let exitY = -1;
    let showT = null;
    let hideT = null;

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

    // ---------- page observers ----------
    function onMove(e) {
      // The browser can send a synthetic move at the exit point (e.g. on focus changes): that is
      // not the pointer coming back into the page.
      if (!(outTop && e.clientX === exitX && e.clientY === exitY)) outTop = false;
      overUI = e.target === host;
      if (e.clientY !== lastY) { prevY = lastY; }
      lastY = e.clientY;
      if (s.displayMode === 'hover') {
        if (lastY <= s.hoverZone || overUI) {
          cancelHide();
          if (!hoverShown && !showT) {
            showT = setTimeout(() => { showT = null; if (lastY <= s.hoverZone || overUI) { hoverShown = true; apply(); } }, s.hoverShowDelay);
          }
        } else {
          clearTimeout(showT); showT = null;
          if (hoverShown) scheduleHide(s.hoverHideDelay, () => { hoverShown = false; });
        }
      } else if (s.displayMode === 'addressbar' && abShown) {
        if (overUI) cancelHide();
        else if (lastY > s.barHeight) scheduleHide(s.abHideDelay, () => { abShown = false; });
      }
    }

    function onOut(e) {
      if (e.relatedTarget) return;
      // The pointer left the page (into browser UI or another window).
      overUI = false;
      // A fast upward exit can report a last position well inside the page, so also look at the
      // direction of travel: near the top, or in the upper part of the page while moving up.
      exitX = e.clientX; exitY = e.clientY;
      const movingUp = (e.movementY || 0) < 0 || (prevY !== Infinity && lastY < prevY);
      outTop = exitY <= 40 || (movingUp && exitY < Math.max(120, innerHeight * 0.3));
      if (s.displayMode === 'addressbar' && outTop) {
        if (!s.abRequireBlur) { cancelHide(); abShown = true; apply(); }
      } else if (s.displayMode === 'hover') {
        clearTimeout(showT); showT = null;
        if (hoverShown) scheduleHide(s.hoverHideDelay, () => { hoverShown = false; });
      }
    }

    // The page lost focus while the pointer is up in the browser UI (it left through the top and
    // hasn't come back): most likely a click in the address bar, toolbar or tab strip.
    function onBlur() {
      if (s.displayMode === 'addressbar' && s.abRequireBlur && outTop) {
        cancelHide(); abShown = true; apply();
      }
    }

    function onFocus() {
      if (s.displayMode === 'addressbar' && abShown && !overUI && !menuOpen) { abShown = false; apply(); }
    }

    const onFs = () => apply();

    document.addEventListener('mousemove', onMove, { passive: true, capture: true });
    document.addEventListener('mouseout', onOut, { passive: true, capture: true });
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    document.addEventListener('fullscreenchange', onFs);

    return {
      setSettings(next) {
        const modeChanged = next.displayMode !== s.displayMode;
        s = next;
        if (modeChanged) { clear(); pinned = false; userHidden = false; hoverShown = false; abShown = false; }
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
          if (s.displayMode === 'hover' && hoverShown && !overUI && lastY > s.hoverZone) {
            scheduleHide(s.hoverHideDelay, () => { hoverShown = false; });
          } else if (s.displayMode === 'addressbar' && abShown && !overUI) {
            scheduleHide(s.abHideDelay, () => { abShown = false; });
          }
          apply();
        }
      },
      isVisible: () => !!visible,
      destroy() {
        clear();
        document.removeEventListener('mousemove', onMove, { capture: true });
        document.removeEventListener('mouseout', onOut, { capture: true });
        window.removeEventListener('blur', onBlur);
        window.removeEventListener('focus', onFocus);
        document.removeEventListener('fullscreenchange', onFs);
      },
    };
  };
})(globalThis);
