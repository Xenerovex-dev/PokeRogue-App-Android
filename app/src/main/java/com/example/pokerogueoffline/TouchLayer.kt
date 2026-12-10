package com.example.pokerogueoffline

/**
 * Wird nach jedem Seitenaufruf in die WebView eingespielt.
 *
 * 1. Layout: Spiel füllt den Bildschirm, zentriert, nichts abgeschnitten.
 * 2. Gestensteuerung statt eingeblendeter Buttons:
 *    - Tippen             = Menüpunkt auswählen (Touch-Mod im Spiel), sonst A
 *    - Wischen            = Steuerkreuz (pro ~40px ein Schritt, halten = Dauerfeuer)
 *    - Tippen mit 2 Fingern = B
 *    - Lange drücken      = Menü
 *    - Tippen mit 3 Fingern = Strecken (ganzer Bildschirm) an/aus
 *
 * Touches werden NICHT blockiert, damit antippbare Spiel-Buttons
 * (z. B. Anmelden/Registrieren) weiter funktionieren.
 *
 * Hinweis: Im JS kein Dollarzeichen verwenden (Kotlin-String-Template).
 */
const val TOUCH_LAYER_JS = """
(function () {
  if (window.__nbTouch) { if (window.__nbRefit) window.__nbRefit(); return; }
  window.__nbTouch = true;

  // ---------- Layout ----------
  var css = document.createElement('style');
  css.textContent =
    'html,body{margin:0!important;padding:0!important;width:100%!important;height:100%!important;overflow:hidden!important;background:#000!important;}' +
    '#app{position:fixed!important;left:0!important;top:0!important;width:100vw!important;height:100vh!important;transform:none!important;display:flex!important;justify-content:center!important;}' +
    '#touchControls{display:none!important;}' +
    'html.nb-stretch #app canvas{width:100vw!important;height:100vh!important;margin:0!important;}' +
    '#nb-toast{position:fixed;left:50%;top:12px;transform:translateX(-50%);max-width:90vw;text-align:center;background:rgba(0,0,0,.78);color:#fff;font:15px sans-serif;padding:8px 14px;border-radius:10px;z-index:2147483647;pointer-events:none;opacity:0;transition:opacity .3s;}';
  (document.head || document.documentElement).appendChild(css);

  function refit() { window.dispatchEvent(new Event('resize')); }
  window.__nbRefit = function () { refit(); setTimeout(refit, 300); };
  setTimeout(refit, 50);
  setTimeout(refit, 600);

  // ---------- Hinweis-Einblendung ----------
  var toastEl = null, toastTimer = null;
  function toast(msg, ms) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.id = 'nb-toast';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.style.opacity = '0'; }, ms || 1500);
  }

  // ---------- Strecken an/aus (wird gemerkt, Standard: an) ----------
  var stretch = true;
  try { stretch = localStorage.getItem('nbStretch') !== '0'; } catch (e) {}
  function applyStretch() {
    document.documentElement.classList.toggle('nb-stretch', stretch);
    window.__nbRefit();
  }
  applyStretch();

  setTimeout(function () {
    toast('Tippen = auswählen · Wischen = Steuerkreuz · 2 Finger = B · Halten = Menü · 3 Finger = Strecken', 5000);
  }, 1500);

  // ---------- Tasten simulieren ----------
  var KEYS = {
    UP:    { key: 'ArrowUp',    code: 'ArrowUp',    keyCode: 38 },
    DOWN:  { key: 'ArrowDown',  code: 'ArrowDown',  keyCode: 40 },
    LEFT:  { key: 'ArrowLeft',  code: 'ArrowLeft',  keyCode: 37 },
    RIGHT: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
    A:     { key: ' ',          code: 'Space',      keyCode: 32 },
    B:     { key: 'Backspace',  code: 'Backspace',  keyCode: 8 },
    MENU:  { key: 'Escape',     code: 'Escape',     keyCode: 27 }
  };

  function fire(type, k) {
    var ev = new KeyboardEvent(type, { key: k.key, code: k.code, bubbles: true, cancelable: true });
    try {
      Object.defineProperty(ev, 'keyCode', { get: function () { return k.keyCode; } });
      Object.defineProperty(ev, 'which', { get: function () { return k.keyCode; } });
    } catch (e) {}
    document.dispatchEvent(ev);
  }

  function press(name) {
    var k = KEYS[name];
    fire('keydown', k);
    setTimeout(function () { fire('keyup', k); }, 50);
  }

  // ---------- Gesten ----------
  var STEP = 40;        // Wischstrecke pro Schritt (CSS-Pixel)
  var SLOP = 12;        // Toleranz, bis eine Bewegung als Wischen zählt
  var LONG_MS = 500;    // Lange drücken = Menü
  var TAP_MS = 400;     // Max. Dauer eines Tippens
  var HOLD_MS = 350;    // Nach Wischen halten -> Dauerfeuer ab hier
  var REPEAT_MS = 110;  // Dauerfeuer-Takt

  var s = null;

  function isUi(t) {
    while (t && t !== document) {
      var n = t.nodeName;
      if (n === 'INPUT' || n === 'TEXTAREA' || n === 'SELECT' || n === 'BUTTON' || n === 'A' || t.isContentEditable) return true;
      t = t.parentNode;
    }
    return false;
  }

  function stopRepeat() {
    if (!s) return;
    clearTimeout(s.holdTimer);
    clearInterval(s.repeatTimer);
    s.holdTimer = null;
    s.repeatTimer = null;
  }

  function clearAll() {
    if (!s) return;
    clearTimeout(s.longTimer);
    stopRepeat();
  }

  function onLong() {
    if (!s || s.maxTouches !== 1 || s.stepped || s.movedFar) return;
    s.long = true;
    press('MENU');
    try { navigator.vibrate(20); } catch (e) {}
  }

  window.addEventListener('touchstart', function (e) {
    if (isUi(e.target)) return;
    var t = e.touches[0];
    if (!s) {
      s = {
        start: Date.now(), maxTouches: e.touches.length,
        sx: t.clientX, sy: t.clientY, ax: t.clientX, ay: t.clientY,
        stepped: false, movedFar: false, long: false
      };
      s.longTimer = setTimeout(onLong, LONG_MS);
    } else {
      s.maxTouches = Math.max(s.maxTouches, e.touches.length);
      clearTimeout(s.longTimer);
    }
  }, { capture: true, passive: false });

  window.addEventListener('touchmove', function (e) {
    if (!s) return;
    if (s.maxTouches !== 1 || s.long) return;
    var t = e.touches[0];

    if (!s.movedFar && (Math.abs(t.clientX - s.sx) > SLOP || Math.abs(t.clientY - s.sy) > SLOP)) {
      s.movedFar = true;
      clearTimeout(s.longTimer);
    }

    var dx = t.clientX - s.ax, dy = t.clientY - s.ay;
    // Nach einem Schritt: jede weitere echte Bewegung beendet das Dauerfeuer
    if (s.stepped && (Math.abs(dx) > SLOP || Math.abs(dy) > SLOP)) stopRepeat();

    if (Math.abs(dx) >= STEP || Math.abs(dy) >= STEP) {
      var dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'RIGHT' : 'LEFT') : (dy > 0 ? 'DOWN' : 'UP');
      press(dir);
      s.stepped = true;
      s.ax = t.clientX;
      s.ay = t.clientY;
      stopRepeat();
      s.holdTimer = setTimeout(function () {
        if (!s) return;
        s.repeatTimer = setInterval(function () { press(dir); }, REPEAT_MS);
      }, HOLD_MS);
    }
  }, { capture: true, passive: false });

  function onEnd(e, cancelled) {
    if (!s) return;
    if (e.touches.length > 0) { stopRepeat(); return; } // warten, bis alle Finger weg sind
    clearAll();
    var dur = Date.now() - s.start;
    if (!cancelled && !s.stepped && !s.long && !s.movedFar && dur < TAP_MS) {
      if (s.maxTouches === 1) {
        var res = 'none';
        try { if (typeof window.__nbTap === 'function') res = window.__nbTap(s.sx, s.sy); } catch (err) { res = 'none'; }
        if (res === 'none') press('A');
      } else if (s.maxTouches === 2) {
        press('B');
      } else {
        stretch = !stretch;
        try { localStorage.setItem('nbStretch', stretch ? '1' : '0'); } catch (err) {}
        applyStretch();
        toast(stretch ? 'Ganzer Bildschirm (gestreckt)' : 'Originalformat');
      }
    }
    s = null;
  }

  window.addEventListener('touchend', function (e) { onEnd(e, false); }, { capture: true, passive: false });
  window.addEventListener('touchcancel', function (e) { onEnd(e, true); }, { capture: true, passive: false });
})();
"""
