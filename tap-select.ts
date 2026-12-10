/*
 * Touch-Mod fuer PokeRogue (PokeRogue-App-Android)
 * Antippen = Auswaehlen.
 *
 * Wird beim Bauen nach src/tap-select.ts kopiert und in src/main.ts importiert.
 * Die App ruft window.__nbTap(clientX, clientY) bei jedem Tippen auf:
 *   "handled" = Tippen wurde verarbeitet
 *   "miss"    = Menue aktiv, aber daneben getippt -> nichts tun
 *   "none"    = Bildschirm wird nicht unterstuetzt -> App drueckt A
 */

import { globalScene } from "#app/global-scene";
import { Button } from "#enums/buttons";
import { UiMode } from "#enums/ui-mode";

type TapResult = "handled" | "miss" | "none";

interface Pt {
  x: number;
  y: number;
}

interface Box {
  x: number;
  y: number;
  r: number;
  b: number;
  cx: number;
  cy: number;
}

const PARTY_SCROLL_UP = 1000;
const PARTY_SCROLL_DOWN = 1001;
/** PartyUiMode.REMEMBER_MOVE_MODIFIER (7), MODIFIER_TRANSFER (8), DISCARD (13): eigene Listenlogik */
const PARTY_SPECIAL_OPTION_MODES = [7, 8, 13];

/** Groesse einer UI-Einheit in Spielpixeln (UI ist 320x180, Spiel 1920x1080) */
function unit(): number {
  const sc = (globalScene as any).scaledCanvas;
  return sc?.width ? globalScene.game.canvas.width / sc.width : 6;
}

function isShown(o: any): boolean {
  for (let c = o; c; c = c.parentContainer) {
    if (c.visible === false || c.alpha === 0) {
      return false;
    }
  }
  return true;
}

function box(o: any, pad = 0): Box | null {
  if (!o || typeof o.getBounds !== "function" || !isShown(o)) {
    return null;
  }
  const g = o.getBounds();
  if (!g || (g.width === 0 && g.height === 0)) {
    return null;
  }
  const x = g.x - pad;
  const y = g.y - pad;
  const r = g.x + g.width + pad;
  const b = g.y + g.height + pad;
  return { x, y, r, b, cx: (x + r) / 2, cy: (y + b) / 2 };
}

function inside(bx: Box | null, p: Pt): boolean {
  return !!bx && p.x >= bx.x && p.x <= bx.r && p.y >= bx.y && p.y <= bx.b;
}

function dist2(bx: Box, p: Pt): number {
  const dx = bx.cx - p.x;
  const dy = bx.cy - p.y;
  return dx * dx + dy * dy;
}

/** Index des getroffenen Objekts (bei mehreren: naechstes Zentrum), sonst -1 */
function pick(objs: any[], p: Pt, pad: number): number {
  let best = -1;
  let bestD = Number.POSITIVE_INFINITY;
  objs.forEach((o, i) => {
    const bx = box(o, pad);
    if (bx && inside(bx, p)) {
      const d = dist2(bx, p);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  });
  return best;
}

/** Index des naechsten Objekts innerhalb maxDist (Spielpixel), sonst -1 */
function nearest(objs: any[], p: Pt, maxDist: number): number {
  let best = -1;
  let bestD = maxDist * maxDist;
  objs.forEach((o, i) => {
    const bx = box(o);
    if (bx) {
      const d = dist2(bx, p);
      if (d <= bestD) {
        bestD = d;
        best = i;
      }
    }
  });
  return best;
}

function press(button: Button): boolean {
  return globalScene.ui.processInput(button);
}

/** Cursor per Hoch/Runter ans Ziel bewegen (nutzt die Spiel-Logik, ohne Klick-Flut) */
function navigate(getCur: () => number, target: number, max = 30): boolean {
  const ui: any = globalScene.ui;
  const origSelect = ui.playSelect;
  ui.playSelect = () => {};
  try {
    for (let n = 0; n < max && getCur() !== target; n++) {
      const before = getCur();
      press(before < target ? Button.DOWN : Button.UP);
      if (getCur() === before) {
        break;
      }
    }
  } finally {
    ui.playSelect = origSelect;
  }
  return getCur() === target;
}

function texts(container: any): any[] {
  return (container?.list ?? []).filter((o: any) => o && (o.type === "Text" || o.type === "BBCodeText"));
}

// ---------------------------------------------------------------- Bildschirme

/** Alle Auswahllisten: Titelmenue, Menue, Ja/Nein, sonstige Optionslisten */
function tapOptionSelect(h: any, p: Pt): TapResult {
  const bg = h.optionSelectBg;
  const bx = box(bg);
  if (!inside(bx, p) || !bx) {
    return "miss";
  }
  const k = (bx.b - bx.y) / (bg.displayHeight || bg.height || 1);
  const s = typeof h.scale === "number" ? h.scale : 1 / 6;
  const first = 102 * s - 2;
  const step = 114 * s - 3;
  const rel = (p.y - bx.y) / k;
  const idx = Math.floor((rel - (first - step / 2)) / step);
  const options: any[] = h.options ?? [];
  const scroll: number = h.scrollCursor ?? 0;
  const visible = Math.min(h.maxOptions ?? options.length, options.length - scroll);
  if (idx < 0 || idx >= visible) {
    return "miss";
  }
  const opt = options[idx + scroll];
  if (!opt?.selectable) {
    return "handled";
  }
  if (!h.blockInput) {
    h.setCursor(idx);
  }
  press(Button.ACTION);
  return "handled";
}

/** Kampf / Ball / Pokemon / Flucht (+ Tera) */
function tapCommand(h: any, p: Pt): TapResult {
  const u = unit();
  if (h.teraButton && inside(box(h.teraButton, 2 * u), p) && typeof h.canTera === "function" && h.canTera()) {
    h.setCursor(4);
    h.toggleTeraButton?.();
    press(Button.ACTION);
    return "handled";
  }
  const t = texts(h.commandsContainer);
  const i = nearest(t, p, 30 * u);
  if (i < 0 || i > 3) {
    return "miss";
  }
  h.setCursor(i);
  h.toggleTeraButton?.();
  press(Button.ACTION);
  return "handled";
}

/** Attacken */
function tapFight(h: any, p: Pt): TapResult {
  const u = unit();
  const t = texts(h.movesContainer).slice(-4);
  const i = nearest(t, p, 45 * u);
  if (i < 0) {
    return "miss";
  }
  h.setCursor(i);
  press(Button.ACTION);
  return "handled";
}

/** Pokeball-Auswahl */
function tapBall(h: any, p: Pt): TapResult {
  if (!inside(box(h.pokeballSelectBg), p)) {
    return "miss";
  }
  const rows = [...(h.pokeballImages ?? []), h.cancelText];
  let best = -1;
  let bestD = Number.POSITIVE_INFINITY;
  rows.forEach((o, i) => {
    const bx = box(o);
    if (bx) {
      const d = Math.abs(bx.cy - p.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  });
  if (best < 0) {
    return "miss";
  }
  h.setCursor(best);
  press(Button.ACTION);
  return "handled";
}

/** Ziel-Auswahl im Doppelkampf */
function tapTarget(h: any, p: Pt): TapResult {
  if (h.isMultipleTargets) {
    press(Button.ACTION);
    return "handled";
  }
  const field: any[] = globalScene.getField() as any[];
  const targets: number[] = h.targets ?? [];
  const objs = targets.map(t => field[t]);
  const i = nearest(objs, p, 100000);
  if (i < 0) {
    return "miss";
  }
  if (h.cursor !== targets[i]) {
    h.setCursor(targets[i]);
  }
  press(Button.ACTION);
  return "handled";
}

/** Belohnungen / Shop: 1x tippen = auswaehlen (Beschreibung), nochmal = nehmen */
function tapModifier(h: any, p: Pt): TapResult {
  if (!h.awaitingActionInput) {
    return "handled";
  }
  const u = unit();
  const cands: { row: number; col: number; obj: any }[] = [];
  const opts: any[] = h.options ?? [];
  opts.forEach((o, i) => cands.push({ row: 1, col: i, obj: o }));
  const shopRows: any[][] = h.shopOptionsRows ?? [];
  shopRows.forEach((rowArr, k) => {
    const row = shopRows.length + 1 - k;
    rowArr.forEach((o, i) => cands.push({ row, col: i, obj: o }));
  });
  if (opts.length === 0 && h.continueButtonContainer?.visible) {
    cands.push({ row: 1, col: 0, obj: h.continueButtonContainer });
  }
  const buttons: [any, number][] = [
    [h.rerollButtonContainer, 0],
    [h.transferButtonContainer, 1],
    [h.checkButtonContainer, 2],
    [h.lockRarityButtonContainer, 3],
  ];
  for (const [c, col] of buttons) {
    if (c?.visible) {
      cands.push({ row: 0, col, obj: c });
    }
  }
  const i = pick(
    cands.map(c => c.obj),
    p,
    3 * u,
  );
  if (i < 0) {
    return "miss";
  }
  const { row, col } = cands[i];
  if (h.rowCursor === row && h.getCursor() === col) {
    press(Button.ACTION);
    return "handled";
  }
  if (h.rowCursor !== row) {
    h.setRowCursor(row);
  }
  if (h.getCursor() !== col) {
    h.setCursor(col);
  }
  globalScene.ui.playSelect();
  return "handled";
}

/** Team-Ansicht */
function tapParty(h: any, p: Pt): TapResult {
  if (h.pendingPrompt || h.blockInput) {
    return "handled";
  }
  if (h.awaitingActionInput) {
    return "none";
  }
  if (h.optionsMode) {
    if (h.transferMode || PARTY_SPECIAL_OPTION_MODES.includes(h.partyUiMode)) {
      return "none";
    }
    const bg = h.optionsBg;
    const bx = box(bg);
    if (!bx || !inside(bx, p)) {
      press(Button.CANCEL);
      return "handled";
    }
    const k = (bx.b - bx.y) / (bg.displayHeight || bg.height || 1);
    const fromBottom = (bx.b - p.y) / k;
    const j = Math.floor((fromBottom - 7) / 16);
    const options: number[] = h.options ?? [];
    const target = options.length - 1 - j;
    if (target < 0 || target >= options.length) {
      return "miss";
    }
    const reached = navigate(() => h.optionsCursor, target);
    const opt = options[target];
    if (reached && opt !== PARTY_SCROLL_UP && opt !== PARTY_SCROLL_DOWN) {
      press(Button.ACTION);
    } else {
      globalScene.ui.playSelect();
    }
    return "handled";
  }
  const u = unit();
  const objs: any[] = [...(h.partySlots ?? [])];
  while (objs.length < 6) {
    objs.push(null);
  }
  objs.push(h.partyCancelButton, h.partyDiscardModeButton);
  const i = pick(objs, p, 2 * u);
  if (i < 0) {
    return "miss";
  }
  if (h.cursor !== i) {
    h.setCursor(i);
  }
  press(Button.ACTION);
  return "handled";
}

/** Mystery Encounter: 1x tippen = auswaehlen (Tooltip), nochmal = bestaetigen */
function tapMysteryEncounter(h: any, p: Pt): TapResult {
  const u = unit();
  const list: any[] = h.optionsContainer?.list ?? [];
  const i = pick(list, p, 3 * u);
  if (i < 0) {
    return "miss";
  }
  if (h.getCursor() === i) {
    press(Button.ACTION);
    return "handled";
  }
  h.setCursor(i);
  h.displayOptionTooltip?.();
  globalScene.ui.playSelect();
  return "handled";
}

/** Spielstand-Auswahl */
function tapSaveSlot(h: any, p: Pt): TapResult {
  const u = unit();
  const slots: any[] = h.sessionSlots ?? [];
  const scroll: number = h.scrollCursor ?? 0;
  const objs = slots.map((s, idx) => (idx >= scroll && idx < scroll + 2 ? s : null));
  const k = pick(objs, p, u);
  if (k < 0) {
    return "miss";
  }
  const reached = navigate(() => (h.cursor ?? 0) + (h.scrollCursor ?? 0), k, 10);
  if (reached) {
    press(Button.ACTION);
  }
  return "handled";
}

// ---------------------------------------------------------------- Verteiler

function handleTap(p: Pt): TapResult {
  const ui: any = globalScene.ui;
  if (ui.overlayActive) {
    return "none";
  }
  const h: any = ui.getHandler();
  if (!h || h.tutorialActive) {
    return "none";
  }
  switch (ui.mode as UiMode) {
    case UiMode.COMMAND:
      return tapCommand(h, p);
    case UiMode.FIGHT:
      return tapFight(h, p);
    case UiMode.BALL:
      return tapBall(h, p);
    case UiMode.TARGET_SELECT:
      return tapTarget(h, p);
    case UiMode.MODIFIER_SELECT:
      return tapModifier(h, p);
    case UiMode.PARTY:
      return tapParty(h, p);
    case UiMode.MYSTERY_ENCOUNTER:
      return tapMysteryEncounter(h, p);
    case UiMode.SAVE_SLOT:
      return tapSaveSlot(h, p);
    default:
      break;
  }
  // Alle Optionslisten (Titel, Menue, Ja/Nein, ...)
  if (h.optionSelectBg && h.optionSelectContainer && "scrollCursor" in h && h.optionSelectContainer.visible) {
    if (h.awaitingActionInput) {
      return "none";
    }
    return tapOptionSelect(h, p);
  }
  return "none";
}

(window as any).__nbTap = (clientX: number, clientY: number): TapResult => {
  try {
    if (!globalScene?.ui || !globalScene.game) {
      return "none";
    }
    const sm: any = globalScene.game.scale;
    const p = { x: sm.transformX(clientX), y: sm.transformY(clientY) };
    return handleTap(p);
  } catch (e) {
    console.warn("[tap-select]", e);
    return "none";
  }
};
