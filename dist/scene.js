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

await Promise.all(['700 32px Komorebi', '700 32px KomorebiExtra', '900 32px AmeMincho'].map(f => document.fonts.load(f).catch(() => {})));

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const stage = document.getElementById('stage') ?? document.body;
const size = () => [Math.max(1, stage.clientWidth), Math.max(1, stage.clientHeight)];
const scene = new THREE.Scene();
let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); }
catch (e) { document.documentElement.classList.add('no-webgl', 'printed'); throw e; }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = false;
const canvas = renderer.domElement; stage.prepend(canvas); renderer.setClearColor('#ecdfc4', 1); renderer.clear(); // bare paper until the first pull
canvas.setAttribute('aria-label', '雨夜便利店三维微缩场景。拖拽旋转，滚轮或双指缩放，方向键旋转。'); canvas.setAttribute('role', 'img'); canvas.tabIndex = 0;

// A long lens from a low, print-like three-quarter view.
const camera = new THREE.PerspectiveCamera(24, 1, .5, 400);
const initialDirection = new THREE.Vector3(9.4, 6.9, 17.4).normalize(), target = new THREE.Vector3(-.1, 1.15, 0);
const fitDistance = () => Math.max(38.5, 50 / Math.max(.3, camera.aspect));
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableDamping: true, dampingFactor: .055, rotateSpeed: .55, zoomSpeed: .8, enablePan: false, minDistance: 11, minPolarAngle: .22, maxPolarAngle: Math.PI / 2 - .045 });
function frameShot() { controls.maxDistance = Math.max(64, fitDistance() * 1.35); controls.target.copy(target); camera.position.copy(initialDirection).multiplyScalar(fitDistance()).add(target); controls.update(); }

// ------------------------------------------------------------------ the set
const kit = createKit(), { world, uniforms } = kit; scene.add(world);
const breathe = () => new Promise(r => setTimeout(r)); // let the page respond between builders
const street = buildStreet(kit); await breathe();
const shop = buildShop(kit); await breathe();
const interior = populateInterior(kit); await breathe();
const props = buildProps(kit); await breathe();
const baked = kit.bake(); await breathe();
const town = buildTown(kit, scene), water = buildWater(kit, scene), weather = buildWeather(kit, scene, { steam: interior.steam }); await breathe();

// ------------------------------------------------------------------ light
// Night is one cool wash; everything warm comes from the shop, the lamp and the machines.
scene.add(new THREE.HemisphereLight('#6a98cc', '#1c2c4a', 1.0));
const moon = new THREE.DirectionalLight('#a9cbee', 1.25); moon.position.set(-9, 15, 9); moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048); Object.assign(moon.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 40 }); moon.shadow.normalBias = .03; moon.shadow.bias = -.0002; moon.shadow.radius = 4; scene.add(moon);
function spot(color, power, from, to, angle, penumbra, reach, map = 1024) {
  const l = new THREE.SpotLight(color, power, reach, angle, penumbra, 1.25); l.position.set(...from); l.target.position.set(...to); l.castShadow = true;
  l.shadow.mapSize.set(map, map); l.shadow.camera.near = .3; l.shadow.normalBias = .02; l.shadow.bias = -.0006; l.shadow.radius = 5; scene.add(l, l.target); return l;
}
// Light through the front windows throws the mullions, bins and umbrellas long across the wet road.
const spillFront = spot('#ffbf73', 60, [-.9, 3.05, -1.9], [-.7, .2, 4.2], 1.12, .5, 15, 2048);
const spillSide = spot('#ffbf73', 30, [.4, 3.0, -1.6], [5.6, .2, -1.4], .98, .6, 10);
const lamp = spot('#ffc987', 62, [street.lamp.x, street.lamp.y, street.lamp.z], [street.lamp.x - .1, 0, street.lamp.z + .1], 1.05, .85, 12);
uniforms.uLampPos.value.set(street.lamp.x, street.lamp.y, street.lamp.z);
const vend = new THREE.PointLight('#bfe8dc', 5, 4.2, 1.6); vend.position.set(-5.7, 1.5, 1.1); scene.add(vend);

const press = createPress(renderer, scene, camera, kit);

// ------------------------------------------------------------------ size & quality
let quality = 1, held = 0, heldFrames = 0, slowest = 0, capped = false;
function retryQuality() { quality = 1; held = heldFrames = slowest = 0; capped = false; }
function resize() {
  const [w, h] = size(), dpr = Math.min(devicePixelRatio || 1, 2), ratio = Math.min(Math.max(dpr, 1.5), 2, Math.sqrt(8.3e6 / (w * h))) * quality; // never a plate larger than 4K
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix(); press.setSize(w, h, ratio, dpr); weather.setSize(w, h);
}
resize(); frameShot();
let touched = false, fit = fitDistance(), area = stage.clientWidth * stage.clientHeight;
new ResizeObserver(() => {
  const now = stage.clientWidth * stage.clientHeight; if (Math.abs(now / area - 1) > .2) { area = now; retryQuality(); }
  resize(); const f = fitDistance();
  if (!touched) frameShot();
  else { controls.maxDistance = Math.max(64, f * 1.35); camera.position.sub(controls.target).multiplyScalar(f / fit).add(controls.target); controls.update(); } // keep the viewer's angle and relative zoom
  fit = f;
}).observe(stage);
controls.addEventListener('start', () => { touched = true; });

// ------------------------------------------------------------------ time
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
const PRESS_SECONDS = 6.2;
let previous = performance.now(), elapsed = 0, pressed = calm ? PRESS_SECONDS : 0, roofAlpha = 1, roofOpen = false, lastDoor = -1, frames = 0, disposed = false, raf = 0;
/** Used by capture scripts. */
function skipIntro() { pressed = PRESS_SECONDS; }
function animate(now) {
  if (disposed) return; raf = requestAnimationFrame(animate);
  const real = (now - previous) / 1000, delta = Math.min(real, .05); previous = now; if (document.hidden) return;
  if (pressed >= PRESS_SECONDS * .9) document.documentElement.classList.add('printed');
  elapsed += calm ? delta * .35 : delta; pressed = Math.min(PRESS_SECONDS, pressed + delta); const t = elapsed; frames++;
  uniforms.uTime.value = t;
  if (!touched && !calm) { const s = Math.sin(t * .09) * .05 - Math.sin((t - delta) * .09) * .05; const p = camera.position.clone().sub(controls.target).applyAxisAngle(THREE.Object3D.DEFAULT_UP, s); camera.position.copy(p.add(controls.target)); }
  controls.update();
  const phase = t % 24, open = smooth(9, 11, phase) * (1 - smooth(15, 17, phase));
  shop.doorLeft.position.x = .20 - open * .93; shop.doorRight.position.x = 1.27 + open * .93;
  const st = t % 34, on = st < 17 ? 0 : st < 20 ? 1 : 2; street.signals.forEach((s, i) => s.mat.color.copy(s.color).multiplyScalar(i === on ? 1.6 : .10));
  // Drawing nearer, the eye rises to the shop sign; standing back, it takes in the whole block.
  const dist = camera.position.distanceTo(controls.target), rise = THREE.MathUtils.lerp(1.95, 1.15, smooth(11, 36, dist)) - controls.target.y;
  controls.target.y += rise; camera.position.y += rise;
  // Looking down past a certain height, the roof dissolves like worn ink. Always completely: it never rests half way.
  const elev = Math.asin((camera.position.y - controls.target.y) / dist);
  if (elev > .80) roofOpen = true; else if (elev < .70) roofOpen = false;
  roofAlpha = THREE.MathUtils.clamp(roofAlpha + (roofOpen ? -1 : 1) * delta / .8, 0, 1); uniforms.uRoof.value = roofAlpha;
  // A dissolved roof is left out of every pass, except when shadows are redrawn: it still keeps the light in.
  const stale = open !== lastDoor || frames < 3;
  shop.roofGroup.traverse(o => { if (o.isMesh) o.layers.set(roofAlpha > 0 || stale ? 0 : 2); });
  if (stale) { renderer.shadowMap.needsUpdate = true; lastDoor = open; }
  const ctx = { t, delta, camera, open };
  for (const m of [street, shop, props, town, water, weather]) m.update?.(t, ctx);
  press.finish.uPress.value = pressed / PRESS_SECONDS;
  press.render();
  // On slower machines, print a smaller plate. If even the smallest is no quicker, the display sets the pace: go back to full size.
  if (!capped && frames > 3 && real < .25) {
    heldFrames++; held += real;
    if (held > 1.2) {
      const mean = held / heldFrames; held = heldFrames = 0;
      if (mean > .024 && quality > .5) { slowest ||= mean; quality = Math.max(.5, quality * Math.max(.7, Math.sqrt(.017 / mean))); resize(); }
      else if (quality <= .5 && slowest && mean > slowest * .8) { capped = true; quality = 1; resize(); }
    }
  }
}
// A lost context (driver reset, sleep) shows bare paper; when it returns, redraw what is only drawn once.
canvas.addEventListener('webglcontextlost', () => { canvas.style.visibility = 'hidden'; });
canvas.addEventListener('webglcontextrestored', () => { canvas.style.visibility = ''; lastDoor = -1; weather.resurvey(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && quality < 1) { retryQuality(); resize(); } });
await press.prepare();
previous = performance.now(); raf = requestAnimationFrame(animate);

// Invisible, native keyboard access complements mouse and touch orbit gestures.
canvas.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; // those belong to the browser
  const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)); let handled = true;
  if (e.key === 'ArrowLeft') s.theta -= .085; else if (e.key === 'ArrowRight') s.theta += .085;
  else if (e.key === 'ArrowUp') s.phi = Math.max(controls.minPolarAngle, s.phi - .07); else if (e.key === 'ArrowDown') s.phi = Math.min(controls.maxPolarAngle, s.phi + .07);
  else if (e.key === '+' || e.key === '=') s.radius = Math.max(controls.minDistance, s.radius * .9); else if (e.key === '-') s.radius = Math.min(controls.maxDistance, s.radius / .9);
  else if (e.key === 'Home') { touched = false; frameShot(); e.preventDefault(); return; } else handled = false;
  if (handled) { touched = true; e.preventDefault(); camera.position.copy(new THREE.Vector3().setFromSpherical(s).add(controls.target)); controls.update(); }
});
addEventListener('pagehide', () => { disposed = true; cancelAnimationFrame(raf); controls.dispose(); press.dispose(); renderer.dispose(); });
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
