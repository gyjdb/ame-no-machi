// 雨の街 — a rainy corner, told as a tatebanko: a woodblock print cut out and stood up as a paper theatre.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createKit } from './kit.js';
import { createPress } from './print.js';
import { buildStreet } from './street.js';
import { buildShop } from './shop.js';
import { populateInterior } from './interior.js';
import { buildProps } from './props.js';
import { buildTown } from './town.js';
import { buildWater } from './water.js';
import { buildWeather } from './weather.js';
import { buildLight } from './light.js';

await Promise.all(['700 32px Komorebi', '700 32px KomorebiExtra', '900 32px AmeMincho'].map(f => document.fonts.load(f).catch(() => {})));

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const stage = document.getElementById('stage') ?? document.body;
const size = () => [Math.max(1, stage.clientWidth), Math.max(1, stage.clientHeight)];
const scene = new THREE.Scene();
let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }); }
catch (e) { document.documentElement.classList.add('no-webgl', 'printed'); throw e; }
if (!['EXT_color_buffer_float', 'EXT_color_buffer_half_float'].some(x => renderer.extensions.has(x))) { document.documentElement.classList.add('no-webgl', 'printed'); throw Error('This device cannot draw into half-float plates.'); }
renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = false;
renderer.debug.checkShaderErrors = location.hostname === 'localhost'; // visitors need no compiler chatter, and reading it costs time
const canvas = renderer.domElement; stage.prepend(canvas); renderer.setClearColor('#ecdfc4', 1); renderer.clear(); // bare paper until the first pull
canvas.setAttribute('aria-label', '雨夜便利店三维微缩场景。拖拽旋转，滚轮或双指缩放，方向键旋转。'); canvas.setAttribute('role', 'img'); canvas.tabIndex = 0;

// A long lens from a low, print-like three-quarter view.
const camera = new THREE.PerspectiveCamera(24, 1, .5, 400);
const initialDirection = new THREE.Vector3(9.4, 6.9, 17.4).normalize(), target = new THREE.Vector3(-.1, 1.15, 0);
const fitDistance = () => Math.max(38.5, 50 / Math.max(.3, camera.aspect));
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableDamping: true, dampingFactor: .055, rotateSpeed: .55, zoomSpeed: .8, enablePan: false, minDistance: 11, minPolarAngle: .22, maxPolarAngle: Math.PI / 2 - .045 });
let want = 0; // the distance the wheel is gliding to
function frameShot() {
  want = 0; controls.enableDamping = false; controls.update(); controls.enableDamping = true; // no coasting on from the last drag
  controls.maxDistance = Math.max(64, fitDistance() * 1.35); controls.target.copy(target); camera.position.copy(initialDirection).multiplyScalar(fitDistance()).add(target); controls.update();
}

// ------------------------------------------------------------------ the set
const kit = createKit(), { world, uniforms } = kit; scene.add(world);
const breathe = () => new Promise(r => setTimeout(r)); // let the page respond between builders
const street = buildStreet(kit); await breathe();
const shop = buildShop(kit); await breathe();
const interior = populateInterior(kit); await breathe();
const props = buildProps(kit); await breathe();
kit.bake(); await breathe();
uniforms.uLampPos.value.set(street.lamp.x, street.lamp.y, street.lamp.z);
const light = buildLight(kit, scene, street, shop);
const town = buildTown(kit, scene), water = buildWater(kit, scene), weather = buildWeather(kit, scene, { steam: interior.steam }); await breathe();

const press = createPress(renderer, scene, camera, kit);

// ------------------------------------------------------------------ size & quality
// The sheet always matches the screen pixel for pixel; a slower machine prints it from a smaller block,
// and the register (print.js) adds the detail back over a few frames.
const STEPS = [[1, 1], [.85, 1], [.72, 1], [.61, 1], [.52, 1], [.55, .8], [.55, .64], [.68, .5], [.55, .5]]; // [block / sheet, sheet / screen]
let level = 0, stale = false, full = 1, device = null;
function resize() {
  const [w, h] = size(), dpr = devicePixelRatio || 1, exact = device && Math.abs(device[0] - w * dpr) < 2 ? device : [Math.round(w * dpr), Math.round(h * dpr)];
  full = Math.min(9, exact[0] * exact[1] / 1e6); // millions of pixels, nine at most
  const [block, share] = STEPS[level], k = share * Math.min(1, Math.sqrt(full * 1e6 / (exact[0] * exact[1]))), W = Math.max(1, Math.round(exact[0] * k)), H = Math.max(1, Math.round(exact[1] * k));
  if (canvas.width !== W || canvas.height !== H) { renderer.setPixelRatio(1); renderer.setSize(W, H, false); }
  camera.aspect = w / h; camera.updateProjectionMatrix(); press.setSize(W, H, block, W / w); weather.setSize(w, h);
}
let touched = false, ratio = devicePixelRatio, fit = fitDistance(), area = stage.clientWidth * stage.clientHeight;
new ResizeObserver(entries => {
  const box = entries[0].devicePixelContentBoxSize?.[0]; device = box ? [box.inlineSize, box.blockSize] : null;
  const now = stage.clientWidth * stage.clientHeight; if (Math.abs(now / area - 1) > .2) { area = now; restUntil = ceilingUntil = 0; }
  resize(); const f = fitDistance();
  if (!touched) frameShot();
  else { controls.maxDistance = Math.max(64, f * 1.35); camera.position.sub(controls.target).multiplyScalar(f / fit).add(controls.target); controls.update(); } // keep the viewer's angle and relative zoom
  fit = f; want = 0; if (raf) press.render(); // a canvas that changes size is blank until it is drawn on
}).observe(stage, { box: 'content-box' });
controls.addEventListener('start', () => { touched = true; want = 0; });
// The wheel comes in notches; the eye glides between them.
canvas.addEventListener('wheel', e => {
  e.preventDefault(); e.stopImmediatePropagation(); touched = true;
  const step = e.deltaY * [1, 16, 100][e.deltaMode] * .01, notch = e.ctrlKey ? THREE.MathUtils.clamp(step * 10, -1, 1) : step; // ctrl: a pinch on a touchpad, or a wheel with the key held
  want = THREE.MathUtils.clamp((want || camera.position.distanceTo(controls.target)) * Math.pow(.95, -controls.zoomSpeed * notch), controls.minDistance, controls.maxDistance);
}, { capture: true, passive: false });
function glide(delta) {
  if (!want) return;
  const v = camera.position.clone().sub(controls.target); let d = want + (v.length() - want) * Math.exp(-delta * 14);
  if (Math.abs(d / want - 1) < 5e-4) { d = want; want = 0; }
  camera.position.copy(v.setLength(d).add(controls.target));
}

// ------------------------------------------------------------------ time
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
const PRESS_SECONDS = 6.2;
let previous = performance.now(), elapsed = 0, wasOpen = 0, laying = 10, pressed = calm ? PRESS_SECONDS : 0, roofAlpha = 1, roofOpen = false, locked = false, frames = 0, disposed = false, raf = 0;
/** Used by capture scripts. */
function skipIntro() { pressed = PRESS_SECONDS; }
function animate(now) {
  if (disposed) return; raf = requestAnimationFrame(animate);
  const real = (now - previous) / 1000, delta = Math.min(real, .05); previous = now; if (document.hidden) return;
  if (pressed >= PRESS_SECONDS * .9) document.documentElement.classList.add('printed');
  if (devicePixelRatio !== ratio) { ratio = devicePixelRatio; stale = true; }
  if (stale) { stale = false; resize(); }
  elapsed += calm ? delta * .35 : delta; pressed = Math.min(PRESS_SECONDS, pressed + delta); const t = elapsed; frames++;
  uniforms.uTime.value = t;
  if (!touched && !calm) { const s = Math.sin(t * .09) * .05 - Math.sin((t - delta) * .09) * .05; const p = camera.position.clone().sub(controls.target).applyAxisAngle(THREE.Object3D.DEFAULT_UP, s); camera.position.copy(p.add(controls.target)); }
  controls.dampingFactor = 1 - Math.pow(1 - .055, delta * 60); // the same coasting on every screen
  glide(delta); controls.update();
  const phase = t % 24, open = smooth(9, 11, phase) * (1 - smooth(15, 17, phase));
  shop.doorLeft.position.x = .20 - open * .93; shop.doorRight.position.x = 1.27 + open * .93;
  if (open !== wasOpen) { wasOpen = open; press.busy(shop.doorLeft, shop.doorRight); }
  const st = t % 34, on = st < 17 ? 0 : st < 20 ? 1 : 2; street.signals.forEach((s, i) => s.mat.color.copy(s.color).multiplyScalar(i === on ? 1.6 : .10));
  // Drawing nearer, the eye rises to the shop sign; standing back, it takes in the whole block.
  const dist = camera.position.distanceTo(controls.target), rise = THREE.MathUtils.lerp(1.95, 1.15, smooth(11, 36, dist)) - controls.target.y;
  controls.target.y += rise; camera.position.y += rise;
  // From far away the block needs all the depth there is: bring the near plane up to it.
  const near = Math.max(.5, (dist - 15) * .2); if (Math.abs(near / camera.near - 1) > .1) { camera.near = near; camera.updateProjectionMatrix(); }
  // Looking down past a certain height, the roof dissolves like worn ink. Always completely: it never rests half way.
  const elev = Math.asin((camera.position.y - controls.target.y) / dist);
  if (elev > .80) roofOpen = true; else if (elev < .70) roofOpen = false;
  roofAlpha = THREE.MathUtils.clamp(roofAlpha + (roofOpen ? -1 : 1) * delta / .8, 0, 1); uniforms.uRoof.value = roofAlpha;
  shop.roofGroup.traverse(o => { if (o.isMesh) roofAlpha > 0 ? o.layers.enable(0) : o.layers.disable(0); }); // gone from sight, but it still throws its shadow
  // The lamps are laid in while the sheet is still bare paper, and must all be there before they come on.
  if (light.step(renderer, pressed > 2.6 ? Math.max(laying, 6) : laying)) light.update(renderer, open);
  const ctx = { t, delta, camera, open, renderer, scene };
  uniforms.uPress.value = pressed / PRESS_SECONDS;
  timed(() => { for (const m of [street, shop, props, town, water, weather]) m.update?.(t, ctx); press.render(); });
  pace(real, now);
}
// ------------------------------------------------------------------ pace
const gl = renderer.getContext(), drop = new Uint8Array(4), runs = [], stopwatch = () => gl.getExtension('EXT_disjoint_timer_query_webgl2');
let clock = stopwatch(), cost = 0, held = 0, heldFrames = 0, calmFor = 0, rest = 10000, restUntil = 0, ceiling = 0, ceilingUntil = 0;
/** What one whole pull costs the card: read back a few frames later, so nobody waits for it. */
function timed(draw) {
  while (runs.length && gl.getQueryParameter(runs[0][0], gl.QUERY_RESULT_AVAILABLE)) {
    const [q, at] = runs.shift(), ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q);
    if (at === level && ms > 0 && ms < 500) cost = cost ? cost * .94 + ms * .06 : ms;
  }
  if (!clock || runs.length > 6) return draw(); // enough of them still out; collecting comes first, or the watch would stop for good
  const q = gl.createQuery(); gl.beginQuery(clock.TIME_ELAPSED_EXT, q);
  try { draw(); } finally { gl.endQuery(clock.TIME_ELAPSED_EXT); runs.push([q, level]); }
}
/** The same without a stopwatch: make two pulls and wait for the ink to dry. The page stands still meanwhile. */
function gauge() {
  const dry = () => { renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, drop); };
  dry(); const s = performance.now(); press.render(); press.render(); dry(); return (performance.now() - s) / 2;
}
function measure() { if (cost) return cost; const ms = gauge(); previous = performance.now(); return ms; }
const load = l => { const [block, share] = STEPS[l], px = full * share * share; return 5 + px * (7.8 * block * block + 3.4); }; // how a pull's cost grows with its size: something fixed, something for the block, something for the sheet
function fitting(ms) { const at = STEPS.findIndex((_, l) => ms * load(l) / load(level) < 14); return at < 0 ? STEPS.length - 1 : at; }
/** Keep to a steady sixty with the largest block that allows it. A screen that is itself slow (30 Hz, battery saver) is no reason to print smaller. */
function pace(real, now) {
  if (frames < 4 || real > .25 || locked || !light.done) return; heldFrames++; held += real; if (held < .7) return;
  const mean = held / heldFrames; held = heldFrames = 0; if (now < restUntil) return;
  let to = level, asked = false;
  if (mean > .0195) { calmFor = 0; asked = true; const ms = measure(); if (ms >= 13 && ms >= mean * 550) to = Math.max(Math.min(level + 1, STEPS.length - 1), fitting(ms)); }
  else if (level > 0 && ++calmFor > 4) { calmFor = 0; asked = true; to = Math.min(level, Math.max(level - 1, fitting(measure()), now < ceilingUntil ? ceiling : 0)); }
  if (asked && to === level) { restUntil = now + rest; if (!clock) rest = Math.min(rest * 2, 240000); }
  if (to === level) return;
  if (to > level) { ceiling = level + 1; ceilingUntil = now + 120000; } // that one proved too heavy: leave it alone for two minutes
  level = to; cost = 0; rest = 10000; stale = true;
}
// A lost context (driver reset, sleep) shows bare paper; when it returns, redraw what is only drawn once.
canvas.addEventListener('webglcontextlost', () => { canvas.style.visibility = 'hidden'; });
canvas.addEventListener('webglcontextrestored', () => { canvas.style.visibility = ''; clock = stopwatch(); runs.length = cost = 0; light.relight(); weather.resurvey(); press.reset(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { held = heldFrames = 0; previous = performance.now(); } });
await press.prepare([...water.brushes, ...weather.brushes, ...light.brushes]);
if (calm) while (!light.step(renderer, 12)) await breathe(); // no opening to hide behind: light it first
// A trial pull tells how large a block this machine can manage; pace() corrects it from there.
level = 4; resize(); if (!touched) frameShot(); light.step(renderer, 1); uniforms.uPress.value = calm ? 1 : 0; gauge(); await breathe(); level = 0; resize();
{ let ms = 1e9; for (let i = 0; i < 3 && (i < 2 || ms < 30); i++) { ms = Math.min(ms, gauge()); await breathe(); } laying = Math.max(2, Math.min(10, Math.round(20 / ms))); level = fitting(ms); resize(); press.reset(); }
previous = performance.now(); raf = requestAnimationFrame(animate);

// Invisible, native keyboard access complements mouse and touch orbit gestures.
canvas.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; // those belong to the browser
  const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)); let handled = true;
  if (e.key === 'ArrowLeft') s.theta -= .085; else if (e.key === 'ArrowRight') s.theta += .085;
  else if (e.key === 'ArrowUp') s.phi = Math.max(controls.minPolarAngle, s.phi - .07); else if (e.key === 'ArrowDown') s.phi = Math.min(controls.maxPolarAngle, s.phi + .07);
  else if (e.key === '+' || e.key === '=') s.radius = Math.max(controls.minDistance, s.radius * .9); else if (e.key === '-') s.radius = Math.min(controls.maxDistance, s.radius / .9);
  else if (e.key === 'Home') { touched = false; frameShot(); e.preventDefault(); return; } else handled = false;
  if (handled) { touched = true; want = 0; e.preventDefault(); camera.position.copy(new THREE.Vector3().setFromSpherical(s).add(controls.target)); controls.update(); }
});
addEventListener('pagehide', () => { disposed = true; cancelAnimationFrame(raf); controls.dispose(); press.dispose(); light.dispose(); renderer.dispose(); });
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
