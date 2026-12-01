// Aevum - the "working" state of a menu button (owner 2026-12-01: "butona basınca bekliyorsun, basıldı mı
// anlaşılmıyor"). withBusy(btn, fn) marks the button on the click itself (class is-busy + a small CSS ring in the
// button's own text colour: style.css .btn-spin), ignores further clicks and clears it all when fn settles. The
// button keeps its size and its look; nothing else changes.
const busy = new WeakSet();
const quiet = (fn) => { try { return fn(); } catch (e) { return undefined; } };

export const isBusy = (btn) => !!btn && busy.has(btn);

// only the mark (for a button that is rebuilt while its work is still running: the new one gets the mark again)
export function showBusy(btn) {
  if (!btn || busy.has(btn)) return;
  busy.add(btn);
  quiet(() => {
    btn.classList.add('is-busy');
    btn.setAttribute('aria-busy', 'true');
    const sp = document.createElement('i');
    sp.className = 'btn-spin';
    btn.append(sp);
    btn._busySpin = sp;
  });
}
export function hideBusy(btn) {
  if (!btn || !busy.has(btn)) return;
  busy.delete(btn);
  quiet(() => {
    btn.classList.remove('is-busy');
    btn.removeAttribute('aria-busy');
    if (btn._busySpin) btn._busySpin.remove();
    btn._busySpin = null;
  });
}

// resolves once the browser has painted (two frames): work that freezes the page (building a match, opening a save)
// starts after the pressed button and its ring are on screen. A hidden tab has no frames: the timer covers it.
export function afterPaint() {
  return new Promise((res) => {
    let done = false;
    const go = () => { if (!done) { done = true; res(); } };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(go));
    setTimeout(go, typeof requestAnimationFrame === 'function' ? 250 : 0);
  });
}

// opts.paint: fn freezes the page, so wait for a paint first (and skip fn if the button left the screen meanwhile);
// opts.also: other buttons that are disabled while this one works.
// -> fn's result (undefined for a click on a button that is already working)
export async function withBusy(btn, fn, opts) {
  if (!btn) return fn();
  if (busy.has(btn)) return undefined;
  const also = ((opts && opts.also) || []).filter((x) => x && x !== btn && !x.disabled);
  showBusy(btn);
  for (const x of also) x.disabled = true;
  try {
    if (opts && opts.paint) {
      await afterPaint();
      if (btn.isConnected === false) return undefined;
    }
    return await fn();
  } finally {
    hideBusy(btn);
    for (const x of also) x.disabled = false;
  }
}

// for a button factory: the handler's promise (if it returns one) puts the button in the working state
export function busyOn(btn, r) {
  if (r && typeof r.then === 'function') withBusy(btn, () => r).catch(() => {});
  return r;
}

export default { withBusy, afterPaint, showBusy, hideBusy, isBusy, busyOn };
