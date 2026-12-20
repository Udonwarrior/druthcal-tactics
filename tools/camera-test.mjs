// Run with node tools/camera-test.mjs. No browser or third-party packages needed.
import assert from 'node:assert/strict';
import { cameraView, createBattlefieldCamera } from '../js/battlefield-camera.js';
const bounds = { x: 0, y: -28, w: 555, h: 600 };
assert.deepEqual(cameraView(bounds, .1, 100, 100), { ...bounds, zoom: 1 });
const edge = cameraView(bounds, 10, -999, 9999);
assert.equal(edge.zoom, 3.5); assert.equal(edge.x, 0);
assert.equal(edge.y + edge.h, bounds.y + bounds.h);

class Element {
  handlers = {}; attrs = {}; children = []; captured = new Set(); value = '';
  classList = { add() {}, remove() {}, toggle() {} };
  addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn); }
  setAttribute(k, v) { this.attrs[k] = v; }
  append(...els) { this.children.push(...els); }
  querySelector(k) { return (this.controls ||= {})[k] ||= new Element(); }
  hasPointerCapture(id) { return this.captured.has(id); }
  setPointerCapture(id) { this.captured.add(id); }
  releasePointerCapture(id) { this.captured.delete(id); }
  // Simulate a letterboxed SVG: 10px to the right, 20px down, 800x600 rendered area.
  getScreenCTM() { return { inverse: () => this.attrs.viewBox.split(' ').map(Number) }; }
  createSVGPoint() { return { x: 0, y: 0, matrixTransform(v) { return { x: v[0] + (this.x - 10) / 800 * v[2], y: v[1] + (this.y - 20) / 600 * v[3] }; } }; }
  fire(type, extra = {}) {
    const e = { button: 0, pointerId: 1, clientX: 410, clientY: 320, deltaX: 0, deltaY: 0, deltaMode: 0,
      preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...extra };
    for (const fn of this.handlers[type] || []) { fn(e); if (e.stopped) break; }
    return e;
  }
}
const savedDocument = globalThis.document;
globalThis.document = { createElement: () => new Element() };
try {
  const svg = new Element(), wrap = new Element();
  const camera = createBattlefieldCamera(svg, wrap), state = {};
  camera.setBounds(bounds, state);
  const view = () => svg.attrs.viewBox.split(' ').map(Number);
  const clickButton = action => wrap.children[0].fire('click', { target: { closest: () => ({ dataset: { camera: action } }) } });
  clickButton('in'); assert.equal(view()[2], bounds.w / 1.25);
  const startView = [...view()];
  svg.fire('pointerdown'); svg.fire('pointerup');
  assert.ok(!svg.fire('click').prevented, 'A tap must still reach the game');
  svg.fire('pointerdown'); svg.fire('pointermove', { clientX: 460 }); svg.fire('pointerup', { clientX: 460 });
  assert.ok(view()[0] < startView[0], 'Dragging right must move the map right');
  assert.ok(svg.fire('click').stopped, 'A drag must not also select a hex');
  const beforeCtrl = [...view()];
  assert.ok(!svg.fire('wheel', { ctrlKey: true, deltaY: -100 }).prevented);
  assert.deepEqual(view(), beforeCtrl, 'Browser Ctrl-wheel zoom is not intercepted');
  assert.ok(svg.fire('wheel', { deltaY: -100 }).prevented);
  assert.ok(view()[2] < beforeCtrl[2], 'Wheel zooms in');
  const oldWidth = view()[2]; camera.setBounds(bounds, state);
  assert.equal(view()[2], oldWidth, 'Art redraw retains the camera');
  camera.setBounds(bounds, {}); assert.deepEqual(view(), [0, -28, 555, 600], 'A new match fits');
  svg.fire('pointerdown', { pointerId: 1, clientX: 310 });
  svg.fire('pointerdown', { pointerId: 2, clientX: 510 });
  svg.fire('pointermove', { pointerId: 2, clientX: 610 });
  assert.ok(Math.abs(view()[2] - bounds.w / 1.5) < 1e-8, 'Spreading fingers zooms');
  svg.fire('pointerup', { pointerId: 1 }); svg.fire('pointerup', { pointerId: 2 });
  assert.ok(svg.fire('click').stopped, 'Pinch must not select a hex');
  clickButton('fit'); assert.deepEqual(view(), [0, -28, 555, 600]);
  svg.fire('keydown', { key: '+' }); assert.equal(view()[2], bounds.w / 1.25);
  svg.fire('keydown', { key: '0' }); assert.deepEqual(view(), [0, -28, 555, 600]);
  svg.fire('pointerdown'); svg.fire('pointermove', { clientX: 430 }); svg.fire('pointercancel'); svg.fire('click');
  camera.setBounds(bounds, {});
  console.log('PASS: fit, limits, buttons, keyboard, wheel, drag, pinch, cancellation, tap separation, redraw and new-match reset.');
} finally { globalThis.document = savedDocument; }
