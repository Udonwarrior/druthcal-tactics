// Run with node tools/camera-test.mjs. No browser or third-party packages needed.
// The camera's maths: fit, pan limits and zooming around a point. Touch, mouse and layout need a browser; play the
// battle on a phone-sized screen for those (AGENTS.md).
import assert from 'node:assert/strict';
import { fitScale, clampPan, zoomPan } from '../js/battlefield-camera.js';

const b = { x: -30, y: -37.5, w: 615, h: 652 };
const near = (a, e, msg) => assert.ok(Math.abs(a - e) < 1e-6, `${msg}: ${a} vs ${e}`);

// Fit: the whole board inside the view, limited by whichever side is tighter.
near(fitScale(360, 317, b), 317 / 652, 'A short phone view fits by height');
near(fitScale(412, 900, b), 412 / 615, 'A tall view fits by width');
near(fitScale(900, 562, b, 1.5), Math.min(900 / (615 * 1.5), 562 / 652), 'A CSS stretch counts toward the width');

// At fit the board is centred; nothing to pan.
const k0 = fitScale(360, 317, b), c = clampPan(360, 317, b, k0, 1, -500, 500);
near(c.tx, (360 - 615 * k0) / 2, 'Centred across'); near(c.ty, 0, 'Flush top to bottom');

// Zoomed in, the board must always cover the view: no dragging it off screen.
const k = k0 * 2, W = 615 * k, H = 652 * k;
assert.deepEqual(clampPan(360, 317, b, k, 1, 50, 50), { tx: 0, ty: 0 }, 'Left and top edges stop at the view');
assert.deepEqual(clampPan(360, 317, b, k, 1, -9999, -9999), { tx: 360 - W, ty: 317 - H }, 'Right and bottom edges stop too');
assert.deepEqual(clampPan(360, 317, b, k, 1, -100, -80), { tx: -100, ty: -80 }, 'In between, the pan is kept');

// Zooming around a point keeps that point of the board under it.
const tx = -120, ty = -90, ax = 200, ay = 150, boardX = (ax - tx) / k, boardY = (ay - ty) / k;
const z = zoomPan(k, k * 1.25, ax, ay, tx, ty);
near((ax - z.tx) / (k * 1.25), boardX, 'Same board x under the anchor'); near((ay - z.ty) / (k * 1.25), boardY, 'Same board y under the anchor');
console.log('PASS: fit by height or width (with a CSS stretch), centring, pan limits and zoom about a point.');
