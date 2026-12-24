// Battlefield camera. View only: no battle state, save data or unit coordinates are changed.
//
// The board SVG keeps one fixed viewBox (the battle's bounds) and is drawn at scale k (CSS px per board unit).
// Panning moves the wrapper around it with a CSS transform, which the browser composites from the picture it already
// has, so drags and flings stay smooth on phones however much scenery the board holds. Pinch and wheel zoom scale
// that wrapper while the gesture lasts and redraw the SVG at its new size once, when it ends.
const MAX_ZOOM = 3.5, TAP_SLOP = 7;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Scale at which the whole board fits a vw x vh view. sx is any horizontal stretch CSS puts on the SVG.
export const fitScale = (vw, vh, b, sx = 1) => Math.max(1e-6, Math.min(vw / (b.w * sx), vh / b.h));
// Where the board's top-left corner may sit: covering the view where the board is bigger, centred where it's smaller.
export function clampPan(vw, vh, b, k, sx, tx, ty) {
  const W = b.w * k * sx, H = b.h * k;
  return { tx: W <= vw ? (vw - W) / 2 : clamp(tx, vw - W, 0), ty: H <= vh ? (vh - H) / 2 : clamp(ty, vh - H, 0) };
}
// Change scale from k to k2 keeping the view point (ax, ay) over the same spot of the board.
export const zoomPan = (k, k2, ax, ay, tx, ty) => ({ tx: ax - (ax - tx) * k2 / k, ty: ay - (ay - ty) * k2 / k });

// opts (the world map uses them): label and help texts, tags: false for no labels button, maxScale: how many CSS px per
// board unit the closest zoom may reach (default: MAX_ZOOM times the whole-board view).
export function createBattlefieldCamera(svg, wrap, opts = {}) {
  const view = document.createElement('div'), pan = document.createElement('div');
  view.className = 'bf-view'; pan.className = 'bf-pan';
  svg.replaceWith(view); pan.append(svg); view.append(pan);
  const controls = document.createElement('div');
  controls.className = 'battle-camera';
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', opts.name || 'Battlefield camera');
  controls.innerHTML = '<button type="button" data-camera="out" aria-label="Zoom out" title="Zoom out (minus)">−</button>' +
    '<output aria-label="Battlefield zoom">100%</output>' +
    '<button type="button" data-camera="in" aria-label="Zoom in" title="Zoom in (plus)">+</button>' +
    '<button type="button" data-camera="fit" title="Show the whole map (0)">Fit</button>';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'camera-toggle';
  toggle.setAttribute('aria-label', 'View controls');
  toggle.innerHTML = '<svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="m13 13 5 5M5 8h6M8 5v6"/></svg>';
  controls.prepend(toggle);
  const names = document.createElement('button');
  names.type = 'button';
  names.textContent = 'Tags';
  names.setAttribute('aria-label', 'Show unit labels');
  names.setAttribute('aria-pressed', 'true');
  names.onclick = () => names.setAttribute('aria-pressed', String(!wrap.classList.toggle('no-tags')));
  if (opts.tags !== false) controls.append(names);
  if (document.fullscreenEnabled) {
    const full = document.createElement('button');
    full.type = 'button';
    const sync = () => {
      full.textContent = document.fullscreenElement ? 'Exit' : 'Full';
      full.setAttribute('aria-label', document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen');
    };
    document.addEventListener('fullscreenchange', sync);
    full.onclick = async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch { full.hidden = true; }
    };
    sync();
    controls.append(full);
  }
  let collapseTimer;
  function expand(open) {
    clearTimeout(collapseTimer);
    controls.classList.toggle('compact', !open);
    toggle.setAttribute('aria-expanded', String(open));
    if (open) collapseTimer = setTimeout(() => {
      if (!controls.querySelector(':focus-visible')) expand(false);
    }, 3800);
  }
  expand(false);
  controls.addEventListener('focusout', () => {
    if (!controls.classList.contains('compact')) expand(true);
  });
  const help = document.createElement('p');
  help.className = 'battle-camera-help';
  help.textContent = opts.help || 'Pinch or scroll to zoom · drag to pan · tap a hex to play';
  wrap.append(controls, help);
  setTimeout(() => help.hidden = true, 5500);
  svg.setAttribute('tabindex', '0');
  svg.setAttribute('aria-label', (opts.label || 'Hex battlefield.') + ' Scroll or pinch to zoom, drag to pan. Plus and minus zoom; 0 fits the map.');

  // b: bounds in board units. k: scale the SVG is drawn at. g: extra scale shown during a pinch or wheel, not yet drawn.
  let b = null, id = null, k = 0, g = 1, tx = 0, ty = 0, vw = 0, vh = 0, sx = 1, fitted = true;
  let frame = 0, commitTimer = 0, glideTimer = 0, fling = 0;
  const pointers = new Map();
  let drag = null, pinch = null, suppressClick = false, suppressTimer = 0;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const k0 = () => fitScale(vw, vh, b, sx), kv = () => k * g;
  const maxZoom = () => opts.maxScale ? Math.max(1, opts.maxScale / k0()) : MAX_ZOOM;

  function measure() {
    vw = view.clientWidth; vh = view.clientHeight;
    const t = getComputedStyle(svg).transform;   // e.g. matrix(1.5, 0, 0, 1, 0, 0) where CSS widens the ground
    sx = t && t !== 'none' ? (parseFloat(t.slice(t.indexOf('(') + 1)) || 1) : 1;
    return vw > 0 && vh > 0;
  }
  function paint() {
    frame = 0;
    if (!b) return;
    pan.style.transform = `translate3d(${tx}px,${ty}px,0)${g !== 1 ? ` scale(${g})` : ''}`;
    const z = kv() / k0();
    controls.querySelector('output').value = `${Math.round(z * 100)}%`;
    controls.querySelector('[data-camera="out"]').disabled = controls.querySelector('[data-camera="fit"]').disabled = z <= 1.001;
    controls.querySelector('[data-camera="in"]').disabled = z >= maxZoom() - .001;
    wrap.classList.toggle('can-pan', z > 1.001);
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };
  function settle() { ({ tx, ty } = clampPan(vw, vh, b, kv(), sx, tx, ty)); }
  // Draw the SVG at the current scale. The one step that repaints the board.
  function commit() {
    clearTimeout(commitTimer);
    if (!b) return;
    k = kv(); g = 1;
    svg.style.width = `${b.w * k}px`; svg.style.height = `${b.h * k}px`;
    settle(); paint();
  }
  function stopMotion() {
    cancelAnimationFrame(fling); fling = 0;
    clearTimeout(glideTimer); pan.classList.remove('glide');
  }
  let opening = false, focus = null;
  function fit() {
    opening = false;
    if (!b || !measure()) return;
    stopMotion(); k = k0(); g = 1; fitted = true; commit();
  }
  // Zoom to scale k2 around view point (ax, ay). live: part of a gesture, drawn later by commit().
  function zoomTo(k2, ax = vw / 2, ay = vh / 2, live = false) {
    if (!b || !k) return;
    opening = false;
    stopMotion();
    const lo = k0(), to = clamp(k2, lo, lo * maxZoom());
    ({ tx, ty } = zoomPan(kv(), to, ax, ay, tx, ty));
    fitted = to <= lo * 1.001;
    g = to / k; settle();
    if (live) { schedule(); clearTimeout(commitTimer); commitTimer = setTimeout(commit, 160); }
    else commit();
  }
  function glideTo(nx, ny) {
    stopMotion();
    tx = nx; ty = ny; settle();
    if (!reduced.matches) { pan.classList.add('glide'); glideTimer = setTimeout(() => pan.classList.remove('glide'), 320); }
    paint();
  }
  function frameTurn() {
    if (!focus || !b || !k || pointers.size) return;
    const [x, y] = focus;
    if (opening) {
      k = Math.min(k0() * maxZoom(), Math.max(k0() * 1.82, vh / b.h));
      g = 1; fitted = false; commit();
    }
    if (fitted) return;
    const nx = vw / 2 - (x - b.x) * kv() * sx, ny = vh / 2 - (y - b.y - 12) * kv();
    if (opening) { tx = nx; ty = ny; settle(); paint(); opening = false; }
    else glideTo(nx, ny);
  }
  // Layout changed (phone toolbar, rotation, the HUD). A fitted board refits; a zoomed one keeps its scale.
  function resize() {
    if (!b || !measure()) return;
    k = fitted || !k ? k0() : clamp(kv(), k0(), k0() * maxZoom()); g = 1;
    commit();
  }
  new ResizeObserver(() => resize()).observe(view);

  controls.addEventListener('click', e => {
    if (toggle.contains(e.target)) { expand(controls.classList.contains('compact')); return; }
    expand(true);
    const action = e.target.closest('[data-camera]')?.dataset.camera;
    if (action === 'fit') fit();
    else if (action && b) zoomTo(kv() * (action === 'in' ? 1.25 : 1 / 1.25));
  });
  const local = (x, y) => { const r = view.getBoundingClientRect(); return [x - r.left, y - r.top]; };
  view.addEventListener('wheel', e => {
    // Leave browser zoom (Ctrl/Cmd) and horizontal trackpad scrolling alone.
    if (!b || e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? vh : 1);
    zoomTo(kv() * Math.exp(-clamp(delta, -150, 150) * .003), ...local(e.clientX, e.clientY), true);
  }, { passive: false });
  svg.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || !b) return;
    if (e.key === '+' || e.key === '=') zoomTo(kv() * 1.25);
    else if (e.key === '-') zoomTo(kv() / 1.25);
    else if (e.key === '0' || e.key === 'Home') fit();
    else {
      const d = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!d) return;
      glideTo(tx + d[0] * vw * .2, ty + d[1] * vh * .2);
    }
    e.preventDefault();
  });

  // ---- touch and mouse: tap plays, drag pans (with a fling), two fingers pinch ----
  const suppress = () => { suppressClick = true; clearTimeout(suppressTimer); wrap.classList.add('used'); };
  function startPinch() {
    const [p, q] = [...pointers.values()], [mx, my] = local((p.x + q.x) / 2, (p.y + q.y) / 2);
    pinch = { d: Math.max(1, Math.hypot(p.x - q.x, p.y - q.y)), k: kv(), mx, my, tx, ty };
    drag = null; suppress();
  }
  view.addEventListener('pointerdown', e => {
    if (!b || e.button !== 0) return;
    expand(false); stopMotion(); wrap.classList.add('used');
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) { startPinch(); return; }
    if (pointers.size !== 1) return;
    // Capture only once a drag starts, so a tap keeps its hex as the click target.
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, tx, ty, moved: false, trail: [[e.timeStamp, e.clientX, e.clientY]] };
  });
  view.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId) || !b) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size >= 2) {
      const [p, q] = [...pointers.values()], [mx, my] = local((p.x + q.x) / 2, (p.y + q.y) / 2);
      const lo = k0(), to = clamp(pinch.k * Math.hypot(p.x - q.x, p.y - q.y) / pinch.d, lo, lo * maxZoom());
      // The board point first under the fingers' midpoint stays under it as they spread and move.
      tx = mx - (pinch.mx - pinch.tx) * to / pinch.k; ty = my - (pinch.my - pinch.ty) * to / pinch.k;
      g = to / k; fitted = to <= lo * 1.001; settle(); schedule();
      e.preventDefault(); return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) <= TAP_SLOP) return;
    if (!drag.moved) { drag.moved = true; suppress(); wrap.classList.add('panning'); if (!view.hasPointerCapture(e.pointerId)) view.setPointerCapture(e.pointerId); }
    tx = drag.tx + e.clientX - drag.x; ty = drag.ty + e.clientY - drag.y; settle(); schedule();
    drag.trail.push([e.timeStamp, e.clientX, e.clientY]);
    while (drag.trail.length > 2 && e.timeStamp - drag.trail[0][0] > 90) drag.trail.shift();
    e.preventDefault();
  });
  // Let a quick flick carry on and slow down, like a phone's own scrolling.
  function flingFrom(trail, now) {
    if (reduced.matches || trail.length < 2) return;
    const [t0, x0, y0] = trail[0], [t1, x1, y1] = trail[trail.length - 1];
    if (now - t1 > 60 || t1 - t0 < 8) return;
    let vx = (x1 - x0) / (t1 - t0), vy = (y1 - y0) / (t1 - t0), last = performance.now();
    if (Math.hypot(vx, vy) < .25) return;
    const step = t => {
      const dt = Math.min(40, t - last); last = t;
      const px = tx, py = ty;
      tx += vx * dt; ty += vy * dt; settle();
      if (tx === px) vx = 0; if (ty === py) vy = 0;
      const f = Math.pow(.994, dt); vx *= f; vy *= f;
      paint();
      fling = Math.hypot(vx, vy) > .02 ? requestAnimationFrame(step) : 0;
    };
    fling = requestAnimationFrame(step);
  }
  function endPointer(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (view.hasPointerCapture?.(e.pointerId)) view.releasePointerCapture(e.pointerId);
    if (pinch && pointers.size < 2) { pinch = null; commit(); }
    if (drag?.id === e.pointerId) {
      const d = drag; drag = null;
      if (d.moved && e.type === 'pointerup') flingFrom(d.trail, e.timeStamp);
    }
    wrap.classList.remove('panning');
    // A finger left over after a pinch has to lift before the next tap counts.
    if (!pointers.size && suppressClick) suppressTimer = setTimeout(() => { suppressClick = false; }, 350);
  }
  view.addEventListener('pointerup', endPointer);
  view.addEventListener('pointercancel', endPointer);
  // Touch pointers start captured by the hex under the finger. Taking the capture for the view fires lostpointercapture
  // on that hex, which bubbles here: only the view's own loss ends the gesture.
  view.addEventListener('lostpointercapture', e => { if (e.target === view && pointers.has(e.pointerId)) endPointer(e); });
  view.addEventListener('click', e => {
    if (!suppressClick) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!pointers.size) { clearTimeout(suppressTimer); suppressClick = false; }
  }, true);

  return {
    // New bounds for the board. The same identity (the same match redrawn) keeps the view; a new one fits.
    setBounds(next, identity) {
      const same = identity === id && k > 0;
      b = { ...next }; id = identity;
      svg.setAttribute('viewBox', `${b.x} ${b.y} ${b.w} ${b.h}`);
      pointers.clear(); drag = pinch = null; suppressClick = false; clearTimeout(suppressTimer);
      wrap.classList.remove('panning'); stopMotion(); g = 1;
      if (!measure()) { fitted = true; return; }     // hidden for now: resize() fits it once it has a size
      if (!same) { fit(); opening = matchMedia('(max-width: 860px) and (orientation: portrait)').matches; return; }
      k = clamp(k, k0(), k0() * maxZoom()); commit();
    },
    resize,
    // Open on board point (x, y) at scale k2 (CSS px per board unit), without gliding there.
    openAt(x, y, k2) {
      if (!b || !measure()) return;
      stopMotion(); opening = false;
      k = clamp(k2, k0(), k0() * maxZoom()); g = 1; fitted = k <= k0() * 1.001;
      tx = vw / 2 - (x - b.x) * k * sx; ty = vh / 2 - (y - b.y) * k;
      commit();
    },
    // Height over width of the board as drawn, so the page can size the view to it.
    aspect() { if (!b) return .75; measure(); return b.h / (b.w * sx); },
    // Bring board point (x, y) into view when zoomed in, gliding there. Used to follow whoever's turn it is.
    reveal(x, y) {
      focus = [x, y];
      if (opening) requestAnimationFrame(() => { resize(); frameTurn(); });
      else frameTurn();
    },
  };
}
