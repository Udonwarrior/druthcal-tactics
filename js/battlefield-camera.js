// View-only camera. No battle state, save data or unit coordinates are changed.
const MIN_ZOOM = 1, MAX_ZOOM = 3.5;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function cameraView(bounds, zoom, cx, cy) {
  const z = clamp(zoom, MIN_ZOOM, MAX_ZOOM), w = bounds.w / z, h = bounds.h / z;
  const x = clamp(cx - w / 2, bounds.x, bounds.x + bounds.w - w);
  const y = clamp(cy - h / 2, bounds.y, bounds.y + bounds.h - h);
  return { x, y, w, h, zoom: z };
}

export function createBattlefieldCamera(svg, wrap) {
  let bounds = null, view = null, identity = null;
  let drag = null, pinch = null, suppressClick = false, suppressTimer;
  const pointers = new Map();
  const controls = document.createElement('div');
  controls.className = 'battle-camera';
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Battlefield camera');
  controls.innerHTML = '<button type="button" data-camera="out" aria-label="Zoom out" title="Zoom out (minus)">−</button>' +
    '<output aria-label="Battlefield zoom">100%</output>' +
    '<button type="button" data-camera="in" aria-label="Zoom in" title="Zoom in (plus)">+</button>' +
    '<button type="button" data-camera="fit" title="Show the whole battlefield (0)">Fit</button>';
  const help = document.createElement('p');
  help.className = 'battle-camera-help';
  help.textContent = 'Scroll or pinch to zoom · drag to pan · tap a hex to play';
  wrap.append(controls, help);
  svg.setAttribute('tabindex', '0');
  svg.setAttribute('aria-label', 'Hex battlefield. Scroll or pinch to zoom, drag to pan. Plus and minus zoom; 0 fits the map.');

  function paint(next) {
    view = next;
    svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
    controls.querySelector('output').value = `${Math.round(view.zoom * 100)}%`;
    controls.querySelector('[data-camera="out"]').disabled = view.zoom <= MIN_ZOOM;
    controls.querySelector('[data-camera="in"]').disabled = view.zoom >= MAX_ZOOM;
    wrap.classList.toggle('can-pan', view.zoom > MIN_ZOOM);
  }
  // SVG's actual transform includes any letterboxing from preserveAspectRatio.
  function point(clientX, clientY) {
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const p = svg.createSVGPoint(); p.x = clientX; p.y = clientY;
    return p.matrixTransform(ctm.inverse());
  }
  function zoomTo(zoom, anchor) {
    if (!bounds || !view) return;
    const z = clamp(zoom, MIN_ZOOM, MAX_ZOOM), a = anchor || { x: view.x + view.w / 2, y: view.y + view.h / 2 };
    const fx = (a.x - view.x) / view.w, fy = (a.y - view.y) / view.h;
    const w = bounds.w / z, h = bounds.h / z;
    paint(cameraView(bounds, z, a.x + (.5 - fx) * w, a.y + (.5 - fy) * h));
  }
  function fit() {
    if (!bounds) return;
    paint(cameraView(bounds, MIN_ZOOM, bounds.x + bounds.w / 2, bounds.y + bounds.h / 2));
  }
  controls.addEventListener('click', e => {
    const action = e.target.closest('[data-camera]')?.dataset.camera;
    if (action === 'fit') fit();
    else if (action && view) zoomTo(view.zoom * (action === 'in' ? 1.25 : 1 / 1.25));
  });
  svg.addEventListener('wheel', e => {
    // Preserve browser zoom and let horizontal trackpad scrolling pass through.
    if (!view || e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? svg.clientHeight : 1);
    zoomTo(view.zoom * Math.exp(-clamp(delta, -150, 150) * .003), point(e.clientX, e.clientY));
  }, { passive: false });
  svg.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || !view) return;
    if (e.key === '+' || e.key === '=') zoomTo(view.zoom * 1.25);
    else if (e.key === '-') zoomTo(view.zoom / 1.25);
    else if (e.key === '0' || e.key === 'Home') fit();
    else {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d) return;
      paint(cameraView(bounds, view.zoom, view.x + view.w / 2 + d[0] * view.w * .1, view.y + view.h / 2 + d[1] * view.h * .1));
    }
    e.preventDefault();
  });
  function suppress() {
    suppressClick = true; clearTimeout(suppressTimer);
  }
  function startPinch() {
    const [a, b] = [...pointers.values()];
    const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    pinch = { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), zoom: view.zoom, anchor: point(x, y) };
    drag = null; suppress();
  }
  svg.addEventListener('pointerdown', e => {
    if (!view || e.button !== 0) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // Capture only after a drag starts: a normal tap must keep its .hex target.
    if (pointers.size === 2) { startPinch(); return; }
    if (pointers.size !== 1) return;
    const p = point(e.clientX, e.clientY);
    if (!p) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, anchor: p, moved: false };
  });
  svg.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId) || !view) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size >= 2 && pinch) {
      const [a, b] = [...pointers.values()];
      const z = clamp(pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinch.distance, MIN_ZOOM, MAX_ZOOM);
      const current = point((a.x + b.x) / 2, (a.y + b.y) / 2);
      if (!current || !pinch.anchor) return;
      const fx = (current.x - view.x) / view.w, fy = (current.y - view.y) / view.h;
      paint(cameraView(bounds, z, pinch.anchor.x + (.5 - fx) * bounds.w / z, pinch.anchor.y + (.5 - fy) * bounds.h / z));
      e.preventDefault(); return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) <= 7) return;
    drag.moved = true; suppress();
    if (!svg.hasPointerCapture(e.pointerId)) svg.setPointerCapture(e.pointerId);
    wrap.classList.add('panning');
    const p = point(e.clientX, e.clientY);
    if (p) paint(cameraView(bounds, view.zoom, view.x + view.w / 2 + drag.anchor.x - p.x, view.y + view.h / 2 + drag.anchor.y - p.y));
    e.preventDefault();
  });
  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (drag?.id === e.pointerId) drag = null;
    wrap.classList.remove('panning');
    // A remaining finger after a pinch must be lifted before a fresh drag/tap.
    if (!pointers.size && suppressClick) suppressTimer = setTimeout(() => { suppressClick = false; }, 350);
  }
  svg.addEventListener('pointerup', endPointer);
  svg.addEventListener('pointercancel', endPointer);
  svg.addEventListener('lostpointercapture', e => {
    if (!pointers.has(e.pointerId)) return;
    endPointer(e);
  });
  // Non-captured pointer can leave the battlefield before the gesture starts.
  svg.addEventListener('pointerleave', e => { if (!svg.hasPointerCapture(e.pointerId) && pointers.has(e.pointerId)) endPointer(e); });
  svg.addEventListener('click', e => {
    if (!suppressClick) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!pointers.size) { clearTimeout(suppressTimer); suppressClick = false; }
  }, true);
  return {
    setBounds(next, nextIdentity) {
      const same = identity === nextIdentity, old = view;
      bounds = { ...next }; identity = nextIdentity;
      pointers.clear(); drag = pinch = null; suppressClick = false;
      clearTimeout(suppressTimer); wrap.classList.remove('panning');
      if (!same || !old) fit();
      else paint(cameraView(bounds, old.zoom, old.x + old.w / 2, old.y + old.h / 2));
    }
  };
}
