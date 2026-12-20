/* eslint-disable @typescript-eslint/no-explicit-any */
// Touch-Bedienung (iPad, Finger und Apple Pencil) für bpmn-js.
// diagram-js reagiert nur auf Mausereignisse. Diese Brücke übersetzt Ein-Finger-Gesten in
// Mausereignisse (Verschieben, Verbinden, Palette, Kontextmenü, Doppeltippen = Beschriften)
// und ergänzt Zwei-Finger-Zoom und -Verschieben der Ansicht.

const TAP_SLOP = 8;
const DOUBLE_TAP_MS = 350;
const DOUBLE_TAP_DIST = 24;
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 4;

type Point = { clientX: number; clientY: number; screenX: number; screenY: number };

function isEditable(el: Element | null): boolean {
  // Eingabefelder und das Ersetzen-Menü (scrollbare Liste) behalten die native Touch-Bedienung.
  return !!el?.closest('input, textarea, select, [contenteditable="true"], .djs-direct-editing-parent, .djs-popup');
}

function fire(type: string, target: EventTarget, p: Point, extra: MouseEventInit = {}) {
  const released = type === 'mouseup' || type === 'click' || type === 'dblclick';
  target.dispatchEvent(
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX: p.clientX,
      clientY: p.clientY,
      screenX: p.screenX,
      screenY: p.screenY,
      button: 0,
      buttons: released ? 0 : 1,
      detail: type === 'dblclick' ? 2 : 1,
      ...extra,
    }),
  );
}

function point(t: Touch): Point {
  return { clientX: t.clientX, clientY: t.clientY, screenX: t.screenX, screenY: t.screenY };
}

function findTouch(list: TouchList, id: number): Touch | null {
  for (let i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i];
  return null;
}

/** Aktiviert die Touch-Bedienung im Container; gibt eine Aufräumfunktion zurück. */
export function enableTouch(container: HTMLElement, getModeler: () => any): () => void {
  let active: { id: number; start: Point; last: Point; moved: boolean; target: Element } | null = null;
  let pinch: { dist: number; zoom: number; midX: number; midY: number } | null = null;
  /** Nach einer Zwei-Finger-Geste werden Restberührungen ignoriert, bis alle Finger weg sind. */
  let suppress = false;
  let hover: Element | null = null;
  let lastTap = { t: 0, x: 0, y: 0 };

  const canvas = () => {
    try {
      return getModeler()?.get('canvas');
    } catch {
      return null;
    }
  };
  const at = (p: Point): Element => document.elementFromPoint(p.clientX, p.clientY) ?? container;
  const setHover = (target: Element, p: Point) => {
    if (target === hover) return;
    if (hover) fire('mouseout', hover, p, { relatedTarget: target });
    fire('mouseover', target, p, { relatedTarget: hover });
    hover = target;
  };

  /** Bricht eine laufende Ein-Finger-Aktion ab (z. B. wenn ein zweiter Finger dazukommt). */
  const cancelActive = () => {
    if (!active) return;
    try {
      getModeler()?.get('dragging')?.cancel();
    } catch {
      /* kein Ziehen aktiv */
    }
    fire('mouseup', document, active.last);
    active = null;
  };

  const pinchInfo = (e: TouchEvent) => {
    const [a, b] = [e.touches[0], e.touches[1]];
    return { dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, midX: (a.clientX + b.clientX) / 2, midY: (a.clientY + b.clientY) / 2 };
  };

  const onStart = (e: TouchEvent) => {
    if (isEditable(e.target as Element)) return;
    if (e.touches.length >= 2) {
      e.preventDefault();
      cancelActive();
      const c = canvas();
      if (!c) return;
      suppress = true;
      pinch = { ...pinchInfo(e), zoom: c.zoom() };
      return;
    }
    if (suppress) return;
    const t = e.changedTouches[0];
    const target = e.target as Element;
    e.preventDefault(); // verhindert Scrollen der Seite und doppelte, vom Browser erzeugte Mausereignisse
    const p = point(t);
    active = { id: t.identifier, start: p, last: p, moved: false, target };
    setHover(target, p);
    fire('mousedown', target, p);
  };

  const onMove = (e: TouchEvent) => {
    if (pinch && e.touches.length >= 2) {
      e.preventDefault();
      const c = canvas();
      if (!c) return;
      const info = pinchInfo(e);
      const rect = container.getBoundingClientRect();
      c.scroll({ dx: info.midX - pinch.midX, dy: info.midY - pinch.midY });
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (pinch.zoom * info.dist) / pinch.dist));
      c.zoom(zoom, { x: info.midX - rect.left, y: info.midY - rect.top });
      pinch.midX = info.midX;
      pinch.midY = info.midY;
      return;
    }
    if (!active) return;
    const t = findTouch(e.changedTouches, active.id);
    if (!t) return;
    e.preventDefault();
    const p = point(t);
    if (!active.moved && Math.hypot(p.clientX - active.start.clientX, p.clientY - active.start.clientY) < TAP_SLOP) return;
    active.moved = true;
    active.last = p;
    const target = at(p);
    setHover(target, p);
    fire('mousemove', target, p);
  };

  const onEnd = (e: TouchEvent) => {
    if (pinch || suppress) {
      if (e.touches.length < 2) pinch = null;
      if (e.touches.length === 0) suppress = false;
      if (e.cancelable) e.preventDefault();
      return;
    }
    if (!active) return;
    const t = findTouch(e.changedTouches, active.id);
    if (!t) return;
    if (e.cancelable) e.preventDefault();
    const p = point(t);
    if (e.type === 'touchcancel') {
      active.last = p;
      cancelActive();
      return;
    }
    const target = active.moved ? at(p) : active.target;
    fire('mouseup', target, p);
    if (!active.moved) {
      fire('click', target, p);
      const now = Date.now();
      if (now - lastTap.t < DOUBLE_TAP_MS && Math.hypot(p.clientX - lastTap.x, p.clientY - lastTap.y) < DOUBLE_TAP_DIST) {
        fire('dblclick', target, p);
        lastTap = { t: 0, x: 0, y: 0 };
      } else lastTap = { t: now, x: p.clientX, y: p.clientY };
    } else lastTap = { t: 0, x: 0, y: 0 };
    active = null;
  };

  const opts: AddEventListenerOptions = { passive: false };
  container.addEventListener('touchstart', onStart, opts);
  container.addEventListener('touchmove', onMove, opts);
  container.addEventListener('touchend', onEnd, opts);
  container.addEventListener('touchcancel', onEnd, opts);
  return () => {
    container.removeEventListener('touchstart', onStart);
    container.removeEventListener('touchmove', onMove);
    container.removeEventListener('touchend', onEnd);
    container.removeEventListener('touchcancel', onEnd);
  };
}
