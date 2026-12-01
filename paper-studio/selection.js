import {TextLayer} from './vendor/pdf.min.mjs';

const mounts = new WeakMap();

// The host is an empty sibling of the canvas, both inside .pdf-page-surface.
// The wrapper and the canvas use CSS viewport dimensions. Only the canvas
// backing store uses device pixels.
export async function mountTextLayer({host, page, viewport, onSelect}) {
  mounts.get(host)?.();
  const controller = new AbortController();
  const {signal} = controller;
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  host.classList.add('pdf-text-layer');
  host.tabIndex = 0;
  host.setAttribute('role', 'region');
  host.setAttribute('aria-label', 'PDF 원문 텍스트');
  host.style.setProperty('--total-scale-factor', String(viewport.scale * viewport.userUnit));
  const layer = new TextLayer({
    textContentSource: page.streamTextContent({includeMarkedContent:true, disableNormalization:true}),
    container: host,
    viewport
  });
  let frame = 0;
  let pointerDown = false;
  let touch = null;
  let touchTimer = 0;
  let lastText = '';

  function capture() {
    frame = 0;
    if (!host.isConnected || signal.aborted) return;
    const sel = win.getSelection();
    if (!sel || sel.isCollapsed || !host.contains(sel.anchorNode) || !host.contains(sel.focusNode)) return;
    const text = sel.toString();
    if (text.trim() && text !== lastText) {
      lastText = text;
      onSelect(text);
    }
  }

  function schedule() {
    if (!frame && !pointerDown) frame = win.requestAnimationFrame(capture);
  }

  function endPointer(event) {
    pointerDown = false;
    const held = touch;
    touch = null;
    if (held && event.type === 'pointerup' && performance.now() - held.start >= 500) {
      // Some touch browsers leave a long press on absolutely positioned text
      // without a native range. Select the touched PDF text run in that case.
      touchTimer = win.setTimeout(() => {
        const sel = win.getSelection();
        if (!sel?.isCollapsed || !host.contains(held.run)) return;
        sel.selectAllChildren(held.run);
        capture();
      }, 80);
    }
    schedule();
  }

  function cleanup() {
    if (signal.aborted) return;
    controller.abort();
    win.cancelAnimationFrame(frame);
    win.clearTimeout(touchTimer);
    layer.cancel();
    host.replaceChildren();
    mounts.delete(host);
  }

  mounts.set(host, cleanup);
  host.addEventListener('pointerdown', event => {
    pointerDown = true;
    lastText = '';
    win.clearTimeout(touchTimer);
    const run = event.target.closest('span[role=presentation]');
    touch = event.pointerType === 'touch' && event.isPrimary && run ?
      {run, start:performance.now(), x:event.clientX, y:event.clientY} : null;
  }, {signal});
  host.addEventListener('pointermove', event => {
    if (touch && Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > 8) touch = null;
  }, {signal});
  doc.addEventListener('pointerup', endPointer, {signal});
  doc.addEventListener('pointercancel', endPointer, {signal});
  doc.addEventListener('selectionchange', schedule, {signal});
  host.addEventListener('keyup', schedule, {signal});
  // Capture before a toolbar button can collapse the native selection.
  doc.addEventListener('pointerdown', event => {
    if (!host.contains(event.target)) capture();
  }, {signal, capture:true});
  host.addEventListener('keydown', event => {
    const dir = {ArrowLeft:'backward', ArrowRight:'forward'}[event.key];
    if (!dir || event.altKey || event.metaKey || event.target !== host) return;
    const sel = win.getSelection();
    if (!sel?.modify) return;
    if (!host.contains(sel.focusNode)) {
      const firstText = host.querySelector('span[role=presentation]')?.firstChild;
      if (!firstText) return;
      sel.collapse(firstText, 0);
    }
    event.preventDefault();
    sel.modify(event.shiftKey ? 'extend' : 'move', dir, event.ctrlKey ? 'word' : 'character');
    schedule();
  }, {signal});
  try {
    await layer.render();
  } catch (error) {
    if (!signal.aborted) {
      cleanup();
      throw error;
    }
  }
  return cleanup;
}
