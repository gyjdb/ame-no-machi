// main.js — entry point of 雨の街 · Rainy Corner (Three.js r180, plain ES modules, no build step).
// This header is the API reference shared by every module; each module's own header has the details.
//
// FILES (dist/src/)                                                                 owner (polish)
//   main.js       boot pipeline, renderer, composer, quality tiers, ctx, build order, label atlas,
//                 merge, frame loop, resize / DPR, lifecycle, debug API                WP-product
//   camera.js     camera rig: framing, presets + flights, focus, limits + collision,
//                 keyboard, cut-away signal, intro, idle drift                         WP-product
//   kit.js        mesh/label/item helpers, scopes + layers, mergeStatic, RNG        coordinator
//   layout.js     L (shared coordinates, datums, masks, camera boxes), onWalk,
//                 insideBox, GLSL mask helpers                                      coordinator
//   materials.js  PALETTE, GLOW, EMIT, LABEL_GAIN, toon/roofToon/toonInstanced,
//                 inks, glass, signals, merged material families                    WP-look
//   lighting.js   LOOK, lookForDistance, createBackdrop, buildLights                WP-look
//   effects.js    buildEffects, createGradedOutputPass                              WP-look
//   street.js     buildGround, buildFurniture                                       WP-street
//   shop.js       buildShell, buildFascia, buildRoof, buildBackSide, buildFrontage,
//                 buildAlley                                                        WP-shop
//   interior.js   buildInterior                                                     WP-interior
//   index.html    head, title card, WebGL2 gate (creates the canvas's context and only then loads
//                 this module graph), fallback figure, help text and live region     WP-product
//
// BOOT (PR-02)
//   1. The gate in index.html has created the WebGL2 context on #ame-canvas (window.__ameGate).
//      The renderer adopts it; the label font starts loading (raced against 3 s).
//   2. Scene (backdrop, FogExp2), camera + rig, composer: RenderPass (must stay passes[0]) →
//      UnrealBloomPass → createGradedOutputPass(), on a HalfFloat render target with MSAA by tier.
//   3. The builds run once in BUILD ORDER, yielding to the browser between them. A build may return a
//      promise (a long build that paces itself with kit.pace()); it is awaited before the next starts.
//   4. kit.flushItems(), the label atlas (static labels → one atlas mesh per layer, fitted to a 24 MB
//      label-texture budget), kit.mergeStaticAsync(world), every afterMerge(), one shadow-map render,
//      compileAsync, label texture uploads.
//   5. First frame, two more frames, a link-status check of every boot program (console error on a
//      failure), then html.is-ready + the `ame:ready` event, the intro and the first-visit hint. Any
//      failure sets html.boot-failed (the fallback figure shows).
//
// ctx = { THREE, scene, world, renderer, camera, controls, L, LOOK, params, reducedMotion, quality,
//         invalidate, frozen, copy, announce, idle }
//   L, LOOK         layout.L and lighting.LOOK
//   params          URLSearchParams of the page
//   reducedMotion   prefers-reduced-motion: reduce (kept current)
//   quality         { tier, dpr, msaa, reflectionScale, reflectionInterval, rainCount, bloom, reflection }
//                   tier 'high' | 'medium' | 'low' (?quality= or automatic). main.js applies dpr, msaa
//                   and bloom; effects.onQuality(quality) is called after every change (and once after the
//                   build) and applies the rest:
//                     reflectionScale     ABSOLUTE scale of the reflection target against the drawing
//                                         buffer: .5 high, .35 medium/low, .25 under the governor
//                     reflectionInterval  frames between reflection renders while the camera moves:
//                                         1 high, 2 medium/low, 4 under the governor
//                     rainCount           rain lines drawn: 1150 / 900 / 600, 700 under the governor
//                     reflection          false = no road reflection (main.js also hides the reflector)
//                   The adaptive governor lowers these step by step (PR-18), and raises them again.
//   invalidate(kind) 'reflection' (re-render the road reflection soon) or 'shadow' (render the
//                   static shadow map again); any other kind throws.
//   frozen, copy, announce, idle   used by the camera rig (see camera.js)
//
// f = { t, dt, realDt, frame, frozen, camera, controls, distance, cutaway, cameraMoved, quality,
//       reducedMotion, invalidate, invalidated }
//   t               animation time in s; ?t=<s> freezes it, so renders are deterministic
//   dt              animation step, ≤ .05 s; 0 while frozen
//   realDt          real frame time, ≤ .1 s: use it for smoothers, and snap them when f.frozen
//   frame           frame number (1 on the first frame)
//   frozen          true while time is frozen (?t, or __AME__.time.set/pause)
//   distance        |camera − target| of the main camera (written by the rig)
//   cutaway         roof cut-away 0..1 (rig, PR-12): max(smoothstep(46°, 62°, elevation), camera over
//                   the roof), smoothed τ .12 s; roof alpha = 1 − .97 · cutaway
//   cameraMoved     the camera position, orientation, fov or aspect changed since the last frame
//   invalidated     Set of the kinds requested since the last rendered frame (live during the frame)
//
// FRAME ORDER (PR-03): rig → lights → shop modules → street → interior → effects → fog and bloom from
//   lookForDistance(f.distance) → composer → governor. Every animation is a pure function of f.t.
//
// BUILD ORDER (fixed) AND RETURN VALUES
//   lights    = buildLights(ctx)                     { update, lights }
//   ground    = buildGround(ctx)                     {}                         rand: pavers, curb stones
//   furniture = buildFurniture(ctx)                  { update, wires }          signal cycle; wires =
//                                                                               span curves (C-8)
//   shell     = buildShell(ctx)                      { update, doors: { left, right } }   rand: floor tiles
//   fascia    = buildFascia(ctx)                     { update }                 main sign flicker
//   roof      = buildRoof(ctx)                       { group, update, afterMerge }
//   backSide  = buildBackSide(ctx)                   {}
//   frontage  = buildFrontage(ctx)                   {}
//   alley     = buildAlley(ctx, { roofGroup })       {}                         rand: plant leaves, roof moss
//   interior  = buildInterior(ctx, { roofGroup })    { steam, fixtures }        own RNG (seed 93017)
//   effects   = buildEffects(ctx, { steam, doors })  { update, reflector, onResize, onQuality }
//                                                    rand: puddles, rain, ripples, drips, streaks
//   furniture, frontage and interior return promises (they pace the boot with kit.pace()).
//   The shared kit.rand() stream is consumed in this order. Never add rand() calls to an existing
//   consumer; take a kit.seededRandom(seed) stream for new randomness.
//
// RULES (FINAL_SPEC §0.7, C-11, C-12)
//   · A coordinate used by two or more modules lives in layout.js (L). A look number lives in
//     materials.js (surfaces, emitters, labels, ink), lighting.js (LOOK, lights) or effects.js.
//   · Static meshes are merged into shared vertex-colour materials and static labels into texture
//     atlases, so after the merge changing a static material changes nothing on screen. Anything
//     animated — by transform or by material — must sit in a kit.markDynamic subtree
//     (materials.emitter() gives an unshared emitter; labelPanel(…, { dynamic: true }) a live label).
//   · Every animation is a pure function of f.t; smoothers use f.realDt and snap when f.frozen.
//   · Layers (kit.LAYERS): BASE 0 architecture, ground, large props; DETAIL 1 outlines (automatic),
//     small fittings, the interior; FX 2 rain, pools, decals, halos. The reflector sees BASE only.
//   · The shadow map is static (renderer.shadowMap.autoUpdate = false): call ctx.invalidate('shadow')
//     after moving a shadow caster.
//   · Label text must pass spec/_glyphcheck.py against the full label font (decision D8): no
//     Simplified-Chinese-only glyphs in canvas labels; natural Japanese is fine. User-facing page
//     copy (presets, hint, help) lives in index.html, not in the modules.
//
// KIT (kit.js; full docs there)
//   LAYERS · scope({ zone, layer, labelKind, cast, receive }, fn) · currentScope() · setLayers(obj, layer)
//   mesh(geo, mat, x, y, z, parent?, outlined = false) · box(x, y, z, w, h, d, mat | '#hex', parent?, outlined = true)
//   cyl(x, y, z, r, h, mat, parent?, sides = 12) · tube(points, r, mat, parent?, segments = 24)
//   rod(a, b, r, mat, parent?) · panel(x, y, z, w, h, mat, rotY = 0, parent?) · groundPanel(x, y, z, w, d, mat, rotZ = 0, parent?)
//   outline(mesh, subtle = false) — 35° creases, zone ink, layer DETAIL
//   item(x, y, z, w, h, d, '#hex', rotY = 0, parent?, { glow = 0, layer, cast, receive }) · flushItems()
//   label(text, w, h, opts) → material · labelPanel(x, y, z, w, h, text, opts, rotY = 0, parent?)
//   groundLabel(x, y, z, w, d, text, opts, rotZ = 0, parent?) — w/h/d in metres; opts: bg, color, kind,
//     weight, sub, subColor, border, borderColor, vertical, pad, size, ppm, paint, back ('none'|'blank'|
//     'double'), dynamic
//   LABEL_PPM { fascia, high, notice, ground } (opts.ppm density caps) · LABEL_FONT (opts.paint faces)
//   mergeStatic(root, { includeRoot, fade }) → { meshes, materials } · mergeStaticAsync(root, opts) · stats
//   pace() · yieldToBrowser() — boot pacing for long builds
//   markDynamic(obj) · isDynamic(obj) · rand() · range(a, b) · seededRandom(seed) · smooth(a, b, x)
//   world · bindWorld(group)
//
// MATERIALS (materials.js; full docs there)
//   gradient · GLOW · PALETTE · palette · toon(colour, glow = 0) · roofToon(colour) · toonInstanced(glow)
//   lightMaterial(colour, strength) · EMIT.<role> · emitter(role | '#hex', gain = 1) · LABEL_GAIN
//   ink · softInk · inkInterior · softInkInterior · glass · white · whiteExterior · metal · dark · teal
//   cream · pink
//   warmLight · coolLight · SIGNAL · signalColor(base, active, target) · mergedMaterial(family, opts)
//   familyOf(material) · bakeOf(material)
//
// LAYOUT (layout.js; full docs there)
//   L.{DATUM, PLINTH, WALK, CURB, FAR, LANE, FRONT_ROAD, CROSSING, SHOP, FASCIA, CANOPY, LIGHTS, SIGNAL,
//      LED_LAMP, POLES, WEATHERHEAD, VENDING, BIKE, STAFF_BIKE, BACK_DOOR, BUS_STOP, INTERIOR, MASKS, CAMERA}
//   onWalk(x, z) · insideBox(b, x, y, z) · glslFloat · glslInside · glslInsideAny · insideXZ
//
// URL PARAMETERS (all optional)
//   ?t=<s>           freeze animation time (deterministic renders; no intro, no hint, no governor)
//   ?view=<preset>   start at hero | street | window | overhead | back | aisle (no intro, no hint)
//   ?quality=<tier>  high | medium | low (fixed tier: the governor stays off)
//   ?hint=0          never show the first-visit hint          ?idle=0   no idle drift
//   ?debug           kit warnings, mergeStatic failures throw, window.__AME__
//
// DEBUG API (?debug or ?t): window.__AME__ = { version, THREE, scene, world, renderer, camera, controls,
//   composer, bloom, output, reflector, rig, kit, materials, layout, L, LOOK, look, modules, ctx,
//   quality, invalidate, time { t, frozen, set(t), play(), pause() }, setView(position[3], target[3], fov?),
//   getView(), flyTo(preset | pose), presets, atlas, stats() → Promise, checks() → issues[], assemblies,
//   drawAudit(), ready → Promise }
//   setView() enters the rig's free mode (no limits, collision or damping) until the next input.
//   atlas: { labels, meshes, pages, scale (density scale fitted to the budget), budgetMB, otherMB,
//   atlasMB, totalMB, overBudget, slots[] }; assemblies: the world groups checks() judges.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as kit from './kit.js';
import * as materials from './materials.js';
import * as layout from './layout.js';
import { L } from './layout.js';
import { LOOK, buildLights, lookForDistance, createBackdrop } from './lighting.js';
import { createCamera, createCameraRig } from './camera.js';
import { buildGround, buildFurniture } from './street.js';
import { buildShell, buildFascia, buildRoof, buildBackSide, buildFrontage, buildAlley } from './shop.js';
import { buildInterior } from './interior.js';
import { buildEffects, createGradedOutputPass } from './effects.js';

const VERSION = '2.0.0';

// Quality tiers (PR-04). DPR = max(.75, floor20(min(devicePixelRatio, dprCap, √(pixelBudget / css px)))).
const TIERS = Object.freeze({
  high: { dprCap: 2.0, pixelBudget: 4.2e6, msaa: 4, reflectionScale: 0.5, reflectionInterval: 1, rainCount: 1150, shadowMapSize: 2048 },
  medium: { dprCap: 2.0, pixelBudget: 1.6e6, msaa: 2, reflectionScale: 0.35, reflectionInterval: 2, rainCount: 900, shadowMapSize: 2048 },
  low: { dprCap: 1.0, pixelBudget: 1.0e6, msaa: 0, reflectionScale: 0.35, reflectionInterval: 2, rainCount: 600, shadowMapSize: 1024 },
});
const DPR = { min: 0.75, step: 20 };

// Adaptive quality governor (PR-18). Steps down in this order while the median frame is slow, and
// back up (in reverse) while it is fast. slowMs sits just above a 30 fps cap (33.3 ms), so a phone
// in a power-saving mode that caps the frame rate is not stripped of its look for nothing.
const GOVERNOR = {
  windowS: 2,                    // median over the last 2 s of frames
  checkS: 1,                     // decide at most once per second
  minSamples: 4,                 // frames needed in the window (a 2 fps device still gets a decision)
  minSpanS: 0.75,                // and they must span this long
  settleS: 2,                    // ignore the first 2 s after the reveal (compile, intro)
  slowMs: 36,                    // median above this: step down
  fastMs: 19,                    // median below this for upAfterS: step up
  upAfterS: 1,
  dprStep: 0.15,
  steps: ['reflectionCheap', 'dpr', 'dpr', 'bloomOff', 'rain', 'reflectionOff', 'msaaOff'],
  cheapReflection: { scale: 0.25, interval: 4 },
  rainCount: 700,
};

// Label atlas (PR-13): slots sized by viewing need and fitted to a label-memory budget (see the atlas
// section below), MaxRects-packed into pages of at most 2048², one merged mesh per page.
const ATLAS = {
  maxSize: 2048,                 // page width / height limit
  pad: 8,                        // px of edge extrusion around every slot
  gutter: 8,                     // further transparent px around alpha-tested slots
  anisotropy: 8,
  budgetMB: 24,                  // every label texture in the scene, mipmaps included (Appendix A P0)
  minScale: 0.45,                // density scale floor
  exemptLongPx: 192,             // labels this small (long side at full density) keep it
  largeLong: 1.5,                // m: longer labels are large signs ...
  largeLongPx: 1024,             // ... capped at this long side
  reachK: 1375,                  // on-screen px per m at 1 m (1080p, 40 deg vfov: 1100 px/m at 1.25 m)
  fill: 1,                       // a label is not inspected closer than its long side / fill
  minLongPx: 32,
  efficiency: 0.86,              // packing efficiency assumed while fitting the scale
  widthStep: 64,                 // page width candidates
};

// Boot (PR-02) and the first-visit hint (PR-16).
const BOOT = { fontTimeoutMs: 3000, readyFrames: 3 };
const HINT = { key: 'ame:hint:v1', touchKey: 'ame:touch-views:v1', delayMs: 1200, fadeInMs: 400, holdMs: 5000, fadeOutMs: 1200 };

// Page state ------------------------------------------------------------------------------
const html = document.documentElement;
const params = new URLSearchParams(location.search);
const FREEZE = parseTime(params.get('t'));
const DEBUG = params.has('debug');
const START_VIEW = params.get('view') ?? html.dataset.startView ?? null;
const reducedMotionQuery = matchMedia('(prefers-reduced-motion: reduce)');
const copy = readCopy();

const quality = {
  tier: pickTier(),
  dpr: 1,
  msaa: 0,
  reflectionScale: 0.5,
  reflectionInterval: 1,
  rainCount: 1150,
  bloom: true,
  reflection: true,
};
const governorEnabled = FREEZE === null && !params.has('quality');

const clock = { t: FREEZE ?? 0, frozen: FREEZE !== null };
const invalidated = new Set();
const INVALIDATION_KINDS = new Set(['reflection', 'shadow']);
const modules = {};
const labelTextures = new Set();
const atlasInfo = { pages: [], labels: 0, meshes: 0 };

let renderer = null;
let scene = null;
let world = null;
let camera = null;
let rig = null;
let composer = null;
let bloom = null;
let output = null;
let ctx = null;
let frameInfo = null;
let updating = [];
let resizePending = true;
let rafId = 0;
let lastNow = 0;
let running = false;
let contextLost = false;
let deadTimer = 0;
let resolveReady = null;
const ready = new Promise((resolve) => {
  resolveReady = resolve;
});
const assemblies = [];

// Boot pipeline (PR-02) -------------------------------------------------------------------
async function boot() {
  const gate = adoptGate();
  const fonts = loadFonts();
  createRenderer(gate);
  createScene();
  createRig();
  createComposer();
  applyTier();
  observeSize();
  applySize();

  await fonts;
  mark('fonts');
  await runBuilds();
  ctx.interiorFixtures = modules.interior.fixtures;
  kit.flushItems();
  if (DEBUG || FREEZE !== null) recordAssemblies();
  mark('items');
  await yieldToBrowser();
  if (!(DEBUG && params.get('atlas') === '0')) await buildLabelAtlas(world);
  mark('atlas');
  await yieldToBrowser();
  await kit.mergeStaticAsync(world);
  for (const m of Object.values(modules)) m.afterMerge?.();
  mark('merge');
  await yieldToBrowser();

  applyQuality();
  applySize();
  modules.effects.onResize?.(appliedSize.width, appliedSize.height, appliedSize.dpr);
  renderer.shadowMap.needsUpdate = true;
  await compilePrograms();
  mark('compile');
  collectLabelTextures();
  for (const texture of labelTextures) renderer.initTexture(texture);
  await warmUp();
  mark('warmup');

  placeCamera();
  exposeDebugApi();
  watchLifecycle();
  startLoop();
  await frames(BOOT.readyFrames);
  releaseStandIns();
  validatePrograms();
  reveal();
}

// The WebGL2 context the gate in index.html created on #ame-canvas (it is the only context).
function adoptGate() {
  const gate = window.__ameGate;
  if (gate?.canvas && gate.gl) return gate;
  // Opened without the gate (an older index.html): create the canvas and its context here.
  const canvas = document.getElementById('ame-canvas') ?? document.body.appendChild(document.createElement('canvas'));
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: true, stencil: false, powerPreference: 'high-performance' });
  if (!gl) {
    html.classList.add('no-webgl');
    throw new Error('WebGL2 is not available');
  }
  return { canvas, gl };
}

// Canvas labels are drawn once at build time, so the label font must be ready first (or 3 s pass).
function loadFonts() {
  if (!document.fonts?.load) return Promise.resolve();
  const loads = Promise.all([document.fonts.load('700 32px Komorebi'), document.fonts.load('500 32px Komorebi')]);
  return Promise.race([loads, delay(BOOT.fontTimeoutMs)]).catch(() => {});
}

function createRenderer({ canvas, gl }) {
  renderer = new THREE.WebGLRenderer({
    canvas,
    context: gl,
    antialias: false,
    alpha: false,
    stencil: false,
    powerPreference: 'high-performance',
  });
  renderer.toneMapping = LOOK.toneMapping;
  renderer.toneMappingExposure = LOOK.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Program info-log queries are synchronous GPU round trips (≈ 170 ms at boot on ANGLE/D3D11), so
  // the boot links in parallel without them (except under ?debug); validatePrograms() checks every
  // boot program once the first frames are drawn and then turns three's own checks on.
  renderer.debug.checkShaderErrors = DEBUG;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = LOOK.shadowMapType ?? THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
}

function createScene() {
  scene = new THREE.Scene();
  scene.background = createBackdrop();
  scene.fog = new THREE.FogExp2(LOOK.fog.color, lookForDistance(LOOK.bloom.refDistance).fogDensity);
  world = new THREE.Group();
  scene.add(world);
  kit.bindWorld(world);
}

function createRig() {
  camera = createCamera();
  camera.layers.enable(kit.LAYERS.DETAIL);
  camera.layers.enable(kit.LAYERS.FX);
  ctx = {
    THREE,
    scene,
    world,
    renderer,
    camera,
    controls: null,
    L,
    LOOK,
    params,
    reducedMotion: reducedMotionQuery.matches,
    quality,
    invalidate,
    frozen: FREEZE !== null,
    copy,
    announce,
    idle: FREEZE === null && !DEBUG && params.get('idle') !== '0',
  };
  rig = createCameraRig(ctx);
  ctx.controls = rig.controls;
  reducedMotionQuery.addEventListener('change', (e) => {
    ctx.reducedMotion = e.matches;
    if (frameInfo) frameInfo.reducedMotion = e.matches;
  });
}

// Scene → bloom → graded output, on a HalfFloat target with MSAA by tier (PR-04).
function createComposer() {
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 0 });
  target.texture.name = 'EffectComposer.rt1';
  composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), LOOK.bloom.strength, LOOK.bloom.radius, LOOK.bloom.threshold);
  bloom.highPassUniforms.smoothWidth.value = LOOK.bloom.knee;
  composer.addPass(bloom);
  output = createGradedOutputPass();
  composer.addPass(output);
}

// Builds in the fixed order, yielding to the browser between them so no task runs long.
async function runBuilds() {
  const builds = [
    ['lights', () => buildLights(ctx)],
    ['ground', () => buildGround(ctx)],
    ['furniture', () => buildFurniture(ctx)],
    ['shell', () => buildShell(ctx)],
    ['fascia', () => buildFascia(ctx)],
    ['roof', () => buildRoof(ctx)],
    ['backSide', () => buildBackSide(ctx)],
    ['frontage', () => buildFrontage(ctx)],
    ['alley', () => buildAlley(ctx, { roofGroup: modules.roof.group })],
    ['interior', () => buildInterior(ctx, { roofGroup: modules.roof.group })],
    ['effects', () => buildEffects(ctx, { steam: modules.interior.steam, doors: modules.shell.doors })],
  ];
  for (const [name, build] of builds) {
    const before = new Set([...world.children, ...scene.children]);
    const built = build();
    modules[name] = (typeof built?.then === 'function' ? await built : built) ?? {};
    mark('build:' + name);
    // Top-level objects remember which build made them (drawAudit, PR-14).
    for (const o of [...world.children, ...scene.children]) {
      if (!before.has(o)) o.userData.module ??= name;
    }
    await yieldToBrowser();
  }
  const order = ['lights', 'shell', 'fascia', 'roof', 'backSide', 'frontage', 'alley', 'ground', 'furniture', 'interior', 'effects'];
  updating = order.map((name) => modules[name]).filter((m) => m?.update);
}

// Compiles every program the first frame needs in parallel (KHR_parallel_shader_compile), so the first
// frame does not stall: the scene's materials as the RenderPass and the reflector draw them (into a
// render target: no tone mapping, linear output), and the moon's shadow-depth variants. Programs are
// shared by cache key, so the stand-in depth materials make the shadow pass find them ready; the
// shadow pass draws without fog, so the stand-ins compile with the scene's fog lifted for that call.
const warmMaterials = [];

async function compilePrograms() {
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(composer.renderTarget1);
  const pending = [renderer.compileAsync(scene, camera)];
  const depthScene = shadowDepthStandIns();
  if (depthScene) {
    const fog = scene.fog;
    scene.fog = null;
    pending.push(renderer.compileAsync(depthScene, camera, scene));
    scene.fog = fog;
  }
  renderer.setRenderTarget(previous);
  await Promise.all(pending);
}

// GPU warm-up. The first draws upload every buffer and make the driver build its per-layout shader
// variants (≈ 150 ms of GPU-process work on ANGLE/D3D11); the main thread only waits for that at its
// next synchronous GL call. So the scene is drawn once into a tiny target in batches, and after each
// step the boot waits — without blocking — on a fence until the GPU process is idle again. Finally
// the whole pipeline runs once on the still hidden canvas (shadow map, reflection, bloom, output).
const UPLOAD = { batchVertices: 120000, instanceWeight: 4, fencePollMs: 4, fenceTimeoutMs: 3000 };

async function warmUp() {
  await gpuSettled();
  await drawInBatches();
  renderer.shadowMap.needsUpdate = true;
  composer.render(0);
  await gpuSettled();
  // Drawn again on the first frame, with the animated parts in their first-frame places.
  renderer.shadowMap.needsUpdate = true;
}

// Resolves once the GPU has executed everything queued so far (WebGL 2 fence, polled between tasks).
async function gpuSettled() {
  const gl = renderer.getContext();
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sync) return;
  gl.flush();
  const start = performance.now();
  while (gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - start < UPLOAD.fenceTimeoutMs) {
    await delay(UPLOAD.fencePollMs);
  }
  gl.deleteSync(sync);
}

async function drawInBatches() {
  const reflector = modules.effects?.reflector ?? null;
  const items = [];
  scene.traverse((o) => {
    if ((o.isMesh || o.isLine || o.isPoints || o.isSprite) && o !== reflector) items.push(o);
  });
  const weight = (o) => (o.geometry?.getAttribute('position')?.count ?? 1) + (o.isInstancedMesh ? o.count * UPLOAD.instanceWeight : 0);
  items.sort((a, b) => weight(b) - weight(a));
  const batches = [];
  let batch = null;
  for (const o of items) {
    if (!batch || (batch.weight + weight(o) > UPLOAD.batchVertices && batch.items.length)) {
      batch = { items: [], weight: 0 };
      batches.push(batch);
    }
    batch.items.push(o);
    batch.weight += weight(o);
  }
  if (reflector) batches.push({ items: [reflector], weight: 0 });
  const everything = reflector ? [...items, reflector] : items;
  const masks = new Map(everything.map((o) => [o, o.layers.mask]));
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const shadowPending = renderer.shadowMap.needsUpdate;
  renderer.shadowMap.needsUpdate = false;
  try {
    for (const b of batches) {
      for (const o of everything) o.layers.mask = 0;
      for (const o of b.items) o.layers.mask = masks.get(o);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      await gpuSettled();
    }
  } finally {
    for (const [o, mask] of masks) o.layers.mask = mask;
    renderer.shadowMap.needsUpdate = shadowPending;
    target.dispose();
  }
}

// Boot programs link in parallel without the synchronous error checks. Once the first frames are on
// screen every one of them is linked, so the link status is cheap to read: a program that failed is
// reported as a console error with its info logs (the harness and INT renders treat that as a
// failure), and three.js's own checks cover every program compiled after the boot.
function validatePrograms() {
  const gl = renderer.getContext();
  for (const program of renderer.info.programs ?? []) {
    if (gl.getProgramParameter(program.program, gl.LINK_STATUS)) continue;
    const logs = [gl.getProgramInfoLog(program.program), gl.getShaderInfoLog(program.vertexShader), gl.getShaderInfoLog(program.fragmentShader)]
      .map((log) => (log || '').trim()).filter(Boolean).join(' | ');
    console.error(`[ame] shader program ${program.name || 'id ' + program.id} failed to link: ${logs}`);
  }
  renderer.debug.checkShaderErrors = true;
}

// The stand-ins only exist to share their programs; release them once the shadow map is drawn.
function releaseStandIns() {
  for (const material of warmMaterials) material.dispose();
  warmMaterials.length = 0;
}

// One stand-in per shadow-depth variant the moon pass will use (side × instancing × instance colour).
function shadowDepthStandIns() {
  if (!renderer.shadowMap.enabled) return null;
  const flip = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
  const variants = new Map();
  scene.traverseVisible((o) => {
    if (!o.isMesh || !o.castShadow || !o.layers.test(camera.layers)) return;
    const m = o.material;
    if (!m || Array.isArray(m) || (m.map && m.alphaTest > 0) || m.displacementMap || m.alphaToCoverage) return;
    const side = m.shadowSide ?? flip[m.side];
    const key = [side, !!o.isInstancedMesh, !!o.instanceColor].join('|');
    if (!variants.has(key)) variants.set(key, { side, instanced: !!o.isInstancedMesh, color: !!o.instanceColor });
  });
  if (!variants.size) return null;
  const standIns = new THREE.Scene();
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  for (const v of variants.values()) {
    const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: v.side });
    warmMaterials.push(material);
    const object = v.instanced ? new THREE.InstancedMesh(geometry, material, 1) : new THREE.Mesh(geometry, material);
    if (v.instanced && v.color) object.setColorAt(0, new THREE.Color(1, 1, 1));
    standIns.add(object);
  }
  return standIns;
}

// Start pose: the ?view preset, or the intro's first pose (the intro itself starts at the reveal).
// Any ?view turns the intro off; an unknown preset name starts at home.
function placeCamera() {
  rig.prepareIntro(START_VIEW === null);
  if (START_VIEW && Object.prototype.hasOwnProperty.call(rig.presets, START_VIEW)) rig.flyTo(START_VIEW, { instant: true });
}

function reveal() {
  html.classList.remove('slow');
  html.classList.add('is-ready');
  window.dispatchEvent(new CustomEvent('ame:ready'));
  rig.startIntro();
  showHint(bindViewChooser());
  governor.armedAt = performance.now() + GOVERNOR.settleS * 1000;
  resolveReady(true);
}

// Quality tiers, size and DPR (PR-04) ----------------------------------------------------------
function pickTier() {
  const asked = params.get('quality');
  if (TIERS[asked]) return asked;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 820;
  return coarse && small ? 'medium' : 'high';
}

// Resets every quality field to the tier's values (the governor then lowers them).
function applyTier() {
  const tier = TIERS[quality.tier];
  const msaaOk = renderer.extensions.has('EXT_color_buffer_float');
  quality.msaa = msaaOk ? tier.msaa : 0;
  quality.reflectionScale = tier.reflectionScale;
  quality.reflectionInterval = tier.reflectionInterval;
  quality.rainCount = tier.rainCount;
  quality.bloom = true;
  quality.reflection = true;
  governor.dprDrop = 0;
  governor.level = 0;
  applyQuality();
}

// Pushes the quality fields to the renderer, composer, shadow map and effects.
function applyQuality() {
  for (const target of [composer.renderTarget1, composer.renderTarget2]) {
    if (target.samples !== quality.msaa) {
      target.samples = quality.msaa;
      target.dispose();
    }
  }
  bloom.enabled = quality.bloom;
  const moon = modules.lights?.lights?.moon;
  const size = TIERS[quality.tier].shadowMapSize;
  if (moon?.shadow && moon.shadow.mapSize.x !== size) {
    moon.shadow.mapSize.set(size, size);
    moon.shadow.map?.dispose();
    moon.shadow.map = null;
    invalidate('shadow');
  }
  const reflector = modules.effects?.reflector;
  if (reflector && reflector.visible !== quality.reflection) {
    reflector.visible = quality.reflection;
    if (quality.reflection) invalidate('reflection');
  }
  modules.effects?.onQuality?.(quality);
  resizePending = true;
}

function computeDpr(cssWidth, cssHeight) {
  const tier = TIERS[quality.tier];
  const budget = Math.sqrt(tier.pixelBudget / Math.max(1, cssWidth * cssHeight));
  const raw = Math.min(window.devicePixelRatio || 1, tier.dprCap, budget) - governor.dprDrop;
  return Math.max(DPR.min, Math.floor(raw * DPR.step + 1e-6) / DPR.step);
}

function observeSize() {
  new ResizeObserver(() => {
    resizePending = true;
  }).observe(renderer.domElement);
  watchDevicePixelRatio();
}

function watchDevicePixelRatio() {
  const query = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
  query.addEventListener('change', () => {
    resizePending = true;
    watchDevicePixelRatio();
  }, { once: true });
}

// Applied at most once per frame, and only when the CSS size or the DPR changed. The composer's
// targets are snapped to the integer drawing buffer (EffectComposer sizes them at css × dpr, which
// can be fractional).
const appliedSize = { width: 0, height: 0, dpr: 0 };

function applySize() {
  resizePending = false;
  const canvas = renderer.domElement;
  const width = Math.max(1, canvas.clientWidth || window.innerWidth);
  const height = Math.max(1, canvas.clientHeight || window.innerHeight);
  const dpr = computeDpr(width, height);
  if (width === appliedSize.width && height === appliedSize.height && dpr === appliedSize.dpr) return;
  Object.assign(appliedSize, { width, height, dpr });
  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height, false);
  composer.setPixelRatio(dpr);
  composer.setSize(width, height);
  const bufferWidth = canvas.width;
  const bufferHeight = canvas.height;
  if (composer.renderTarget1.width !== bufferWidth || composer.renderTarget1.height !== bufferHeight) {
    composer.renderTarget1.setSize(bufferWidth, bufferHeight);
    composer.renderTarget2.setSize(bufferWidth, bufferHeight);
    for (const pass of composer.passes) pass.setSize(bufferWidth, bufferHeight);
  }
  output.setAspect?.(width / height);
  quality.dpr = dpr;
  rig.onResize(width, height);
  modules.effects?.onResize?.(width, height, dpr);
}

// Invalidation -----------------------------------------------------------------------------------
function invalidate(kind) {
  if (!INVALIDATION_KINDS.has(kind)) throw new Error('invalidate: unknown kind ' + kind);
  invalidated.add(kind);
  if (kind === 'shadow' && renderer) renderer.shadowMap.needsUpdate = true;
}

// Frame loop (PR-03) ------------------------------------------------------------------------------
function startLoop() {
  if (running) return;
  running = true;
  lastNow = performance.now();
  frameInfo ??= {
    t: clock.t,
    dt: 0,
    realDt: 0,
    frame: 0,
    frozen: clock.frozen,
    camera,
    controls: rig.controls,
    distance: 0,
    cutaway: 0,
    cameraMoved: true,
    quality,
    reducedMotion: ctx.reducedMotion,
    invalidate,
    invalidated,
  };
  rafId = requestAnimationFrame(frame);
}

function stopLoop() {
  running = false;
  cancelAnimationFrame(rafId);
}

function frame(now) {
  if (!running) return;
  rafId = requestAnimationFrame(frame);
  const realDt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
  lastNow = now;
  if (document.hidden || contextLost) return;
  if (resizePending) applySize();

  const f = frameInfo;
  f.frozen = clock.frozen;
  f.dt = f.frozen ? 0 : Math.min(0.05, realDt);
  clock.t = f.frozen ? clock.t : clock.t + f.dt;
  f.t = clock.t;
  f.realDt = realDt;
  f.frame++;
  rig.update(f);
  for (const m of updating) m.update(f);
  const look = lookForDistance(f.distance);
  scene.fog.density = look.fogDensity;
  bloom.strength = look.bloomStrength;
  composer.render(realDt);
  governor.sample(realDt, now);
  invalidated.clear();
}

// Resolves after n rendered frames (never used before the first frame: see BOOT timing probes).
function frames(n) {
  return new Promise((resolve) => {
    const start = frameInfo.frame;
    const check = () => (frameInfo.frame - start >= n ? resolve() : requestAnimationFrame(check));
    requestAnimationFrame(check);
  });
}

// Adaptive quality governor (PR-18) ------------------------------------------------------------------
const governor = {
  samples: [],
  armedAt: Infinity,
  lastCheck: 0,
  fastSince: 0,
  level: 0,
  dprDrop: 0,
  sample(realDt, now) {
    if (!governorEnabled || now < this.armedAt) return;
    this.samples.push([now, realDt * 1000]);
    while (this.samples.length && now - this.samples[0][0] > GOVERNOR.windowS * 1000) this.samples.shift();
    if (now - this.lastCheck < GOVERNOR.checkS * 1000 || this.samples.length < GOVERNOR.minSamples) return;
    if (now - this.samples[0][0] < GOVERNOR.minSpanS * 1000) return;
    this.lastCheck = now;
    const sorted = this.samples.map((s) => s[1]).sort((a, b) => a - b);
    const median = sorted[sorted.length >> 1];
    if (median > GOVERNOR.slowMs && this.level < GOVERNOR.steps.length) {
      this.step(+1);
      this.fastSince = 0;
      this.samples.length = 0;
    } else if (median < GOVERNOR.fastMs && this.level > 0) {
      this.fastSince ||= now;
      if (now - this.fastSince > GOVERNOR.upAfterS * 1000) {
        this.step(-1);
        this.fastSince = 0;
        this.samples.length = 0;
      }
    } else {
      this.fastSince = 0;
    }
  },
  // Applies levels 0..level of GOVERNOR.steps on top of the tier.
  step(direction) {
    this.level = THREE.MathUtils.clamp(this.level + direction, 0, GOVERNOR.steps.length);
    const tier = TIERS[quality.tier];
    const active = GOVERNOR.steps.slice(0, this.level);
    const cheap = active.includes('reflectionCheap');
    quality.reflectionScale = cheap ? GOVERNOR.cheapReflection.scale : tier.reflectionScale;
    quality.reflectionInterval = cheap ? GOVERNOR.cheapReflection.interval : tier.reflectionInterval;
    this.dprDrop = active.filter((s) => s === 'dpr').length * GOVERNOR.dprStep;
    quality.bloom = !active.includes('bloomOff');
    quality.rainCount = active.includes('rain') ? Math.min(GOVERNOR.rainCount, tier.rainCount) : tier.rainCount;
    quality.reflection = !active.includes('reflectionOff');
    const msaaOk = renderer.extensions.has('EXT_color_buffer_float');
    quality.msaa = active.includes('msaaOff') || !msaaOk ? 0 : tier.msaa;
    applyQuality();
  },
};

// Lifecycle (PR-15) ----------------------------------------------------------------------------------
function watchLifecycle() {
  const canvas = renderer.domElement;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) lastNow = performance.now();
  });
  addEventListener('pagehide', (e) => {
    if (e.persisted) stopLoop();
  });
  addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    startLoop();
    invalidate('reflection');
  });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    html.classList.add('ctx-lost');
    clearTimeout(deadTimer);
    deadTimer = setTimeout(() => html.classList.add('ctx-dead'), 5000);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(deadTimer);
    contextLost = false;
    html.classList.remove('ctx-lost', 'ctx-dead');
    // three.js rebuilds its GL state on restore and re-uploads buffers and textures on first use;
    // the static shadow map, the label textures and the reflection need an explicit nudge.
    renderer.shadowMap.needsUpdate = true;
    for (const texture of labelTextures) texture.needsUpdate = true;
    for (const target of [composer.renderTarget1, composer.renderTarget2]) target.dispose();
    invalidate('reflection');
    resizePending = true;
    lastNow = performance.now();
  });
}

// Label atlas (PR-13) ---------------------------------------------------------------------------------
// Static label meshes (material.userData.label, not noAtlas, not transparent, outside markDynamic
// subtrees) are copied into atlas pages and merged. There is one page set per draw state (layer mask,
// side, castShadow, renderOrder) and one merged mesh per page, so the scene draws one label object per
// layer (BASE and DETAIL) while everything fits a 2048² page. Opaque and alpha-tested labels share a page
// and a material (alphaTest .5): the page background is opaque, so opaque labels never lose texels,
// and alpha-tested labels sit in transparent pockets (pad + gutter) that keep neighbours out of their
// mips. The label gain travels in the vertex colour. kit.mergeStatic skips the atlas meshes.
//
// Slot size = the density a label needs (labelNeed), scaled down uniformly until every label texture
// in the scene fits ATLAS.budgetMB (mipmaps included, as product/labels.js counts them), never below
// ATLAS.minScale. Need: the §2.5 density (1100 px/m up to .5 m, 900 px/m up to 1.5 m, 2048 px beyond),
// lowered to reachK / d, where d is the closest distance the camera can view the label from (orbit
// minimum 1.25 m; for labels inside the shop, the distance to the padded shell faces it can be seen
// through: front glazing, side glazing or the cut-away roof) and never less than its long side / fill
// (a big sign is not inspected closer than it is wide). Labels whose full-density long side is at most
// exemptLongPx (price tags, small stickers) keep the full density; labels longer than largeLong metres
// are capped at largeLongPx. Pages are packed with MaxRects (bottom-left rule) and cropped to content.
const ATLAS_ALPHA_TEST = 0.5;
const BYTES_PER_TEXEL = 4 * 4 / 3;    // RGBA8 with its mipmap chain

async function buildLabelAtlas(root) {
  root.updateMatrixWorld(true);
  const entries = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.noMerge || kit.isDynamic(o)) return;
    const m = o.material;
    if (!m || Array.isArray(m) || !m.userData.label || m.userData.noAtlas || m.transparent || !m.map?.image) return;
    if (!o.geometry.getAttribute('uv')) return;
    entries.push(o);
  });
  if (!entries.length) return;
  const entrySet = new Set(entries);

  // Label textures that stay out of the atlas (live labels, any other mapped material) use the budget too.
  const others = new Set();
  scene.traverse((o) => {
    const m = o.material;
    if (!entrySet.has(o) && m && !Array.isArray(m) && m.map?.image?.width) others.add(m.map);
  });
  let otherMB = 0;
  for (const t of others) otherMB += t.image.width * t.image.height * BYTES_PER_TEXEL / 1048576;

  // One slot per (draw state, canvas), sized for the most demanding panel that shows it.
  const groups = new Map();
  for (const o of entries) {
    const m = o.material;
    const key = [o.layers.mask, m.side, o.castShadow, o.renderOrder].join('|');
    let group = groups.get(key);
    if (!group) {
      group = { key, mask: o.layers.mask, side: m.side, castShadow: o.castShadow, receiveShadow: o.receiveShadow, renderOrder: o.renderOrder, slots: new Map(), items: [] };
      groups.set(key, group);
    }
    const need = labelNeed(o);
    const canvas = m.map.image;
    let slot = group.slots.get(canvas);
    if (!slot) {
      const label = m.userData.label;
      slot = { canvas, alpha: !!label.alpha, wantPx: 0, exempt: true, large: false, text: String(label.text ?? ''), kind: label.kind ?? null, reach: Infinity };
      group.slots.set(canvas, slot);
    }
    slot.wantPx = Math.max(slot.wantPx, need.wantPx);
    slot.exempt = slot.exempt && need.exempt;
    slot.large = slot.large || need.large;
    slot.reach = Math.min(slot.reach, need.reach);
    group.items.push(o);
  }

  // Fit the density scale to the budget on estimated areas, then pack for real (and tighten if needed).
  const allSlots = [...groups.values()].flatMap((g) => [...g.slots.values()]);
  const budget = ATLAS.budgetMB - otherMB;
  let scale = fitAtlasScale(allSlots, budget);
  let packed = null;
  let atlasMB = 0;
  for (let attempt = 0; attempt < 10; attempt++) {
    for (const slot of allSlots) sizeSlot(slot, scale);
    packed = [...groups.values()].map((group) => ({ group, pages: packSlots([...group.slots.values()]) }));
    atlasMB = packed.reduce((sum, p) => sum + p.pages.reduce((s, page) => s + page.width * page.height * BYTES_PER_TEXEL / 1048576, 0), 0);
    if (atlasMB <= budget || scale <= ATLAS.minScale) break;
    scale = Math.max(ATLAS.minScale, scale * 0.96);
  }

  mark('atlas:pack');
  await yieldToBrowser();

  // Draw the pages and merge each page's labels into one mesh (yielding between pages).
  const toRoot = root.matrixWorld.clone().invert();
  for (const { group, pages } of packed) {
    const drawn = [];
    for (const page of pages) {
      drawn.push(drawPage(page, group));
      await yieldToBrowser();
    }
    const geometries = new Map(drawn.map((page) => [page, []]));
    for (const o of group.items) {
      const slot = group.slots.get(o.material.map.image);
      const transform = new THREE.Matrix4().multiplyMatrices(toRoot, o.matrixWorld);
      geometries.get(slot.page).push(atlasGeometry(o, transform, slot));
    }
    for (const [page, list] of geometries) {
      if (!list.length) continue;
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (!merged) throw new Error('label atlas: merge failed');
      const material = materials.mergedMaterial('label', { side: group.side, map: page.texture, alphaTest: ATLAS_ALPHA_TEST });
      const mesh = new THREE.Mesh(merged, material);
      mesh.layers.mask = group.mask;
      mesh.castShadow = group.castShadow;
      mesh.receiveShadow = group.receiveShadow;
      mesh.renderOrder = group.renderOrder;
      mesh.userData.noMerge = true;
      mesh.userData.atlas = { page: page.id, labels: list.length };
      mesh.name = 'label-atlas';
      root.add(mesh);
      atlasInfo.meshes++;
    }
  }

  // Retire the originals, keeping any non-label children in the scene.
  for (const o of entries) {
    for (const child of [...o.children]) o.parent.attach(child);
    o.removeFromParent();
  }
  Object.assign(atlasInfo, {
    labels: entries.length,
    scale: +scale.toFixed(3),
    budgetMB: ATLAS.budgetMB,
    otherMB: +otherMB.toFixed(2),
    atlasMB: +atlasMB.toFixed(2),
    totalMB: +(atlasMB + otherMB).toFixed(2),
    overBudget: atlasMB > budget + 1e-6,
    slots: allSlots.map((s) => ({ text: s.text.slice(0, 24), kind: s.kind, alpha: s.alpha, native: [s.nativeW, s.nativeH], slot: [s.w, s.h], reach: +s.reach.toFixed(2), page: s.page?.id })),
  });
  if (atlasInfo.overBudget && DEBUG) console.warn(`[ame] label atlas: ${atlasInfo.totalMB} MB at the minimum density scale ${ATLAS.minScale} (budget ${ATLAS.budgetMB} MB)`);
  releaseCanvases(root, new Set(allSlots.map((s) => s.canvas)));
}

// Needed long side (px) of the label on mesh o, from its size and how close the camera can view it.
function labelNeed(o) {
  if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
  const box = o.geometry.boundingBox;
  const size = box.getSize(new THREE.Vector3());
  const scale = new THREE.Vector3().setFromMatrixScale(o.matrixWorld);
  const long = Math.max(Math.abs(size.x * scale.x), Math.abs(size.y * scale.y), 1e-3);
  const full = long <= 0.5 ? 1100 : long <= 1.5 ? 900 : ATLAS.maxSize / long;
  const centre = box.getCenter(new THREE.Vector3()).applyMatrix4(o.matrixWorld);
  const normal = new THREE.Vector3(0, 0, 1).transformDirection(o.matrixWorld);
  const reach = viewingReach(centre, normal);
  const exempt = long * full <= ATLAS.exemptLongPx;
  const density = exempt ? full : Math.min(full, ATLAS.reachK / Math.max(reach, long / ATLAS.fill));
  return { wantPx: long * density, exempt, large: long > ATLAS.largeLong, reach };
}

// Closest distance from which the camera can view a label at `centre` facing `normal`.
function viewingReach(centre, normal) {
  const near = rig.controls.minDistance;
  if (!layout.insideBox(L.CAMERA.SHOP_INTERIOR, centre.x, centre.y, centre.z)) return near;
  const shell = rig.colliders.find((c) => c.name === 'shell');
  if (!shell) return near;
  // Seen through the front glazing (+z), the side glazing (+x) or the cut-away roof (+y); a face the
  // label does not turn towards counts double (seen obliquely).
  const through = (gap, facing) => gap / Math.max(0.5, Math.abs(facing));
  const d = Math.min(through(shell.max.z - centre.z, normal.z), through(shell.max.x - centre.x, normal.x), through(shell.max.y - centre.y, normal.y));
  return Math.max(near, d);
}

// Pixel size of a slot at density scale `scale` (never above the canvas's own size).
function sizeSlot(slot, scale) {
  slot.nativeW ??= slot.canvas.width;
  slot.nativeH ??= slot.canvas.height;
  const nativeLong = Math.max(slot.nativeW, slot.nativeH);
  slot.border = ATLAS.pad + (slot.alpha ? ATLAS.gutter : 0);
  let px = slot.exempt ? slot.wantPx : slot.wantPx * scale;
  if (slot.large) px = Math.min(px, ATLAS.largeLongPx);
  px = Math.min(nativeLong, ATLAS.maxSize - 2 * slot.border, Math.max(ATLAS.minLongPx, px));
  const k = px / nativeLong;
  slot.w = Math.max(1, Math.round(slot.nativeW * k));
  slot.h = Math.max(1, Math.round(slot.nativeH * k));
}

// Largest scale in [minScale, 1] whose estimated atlas memory fits the budget.
function fitAtlasScale(slots, budget) {
  const estimate = (scale) => {
    let texels = 0;
    for (const s of slots) {
      sizeSlot(s, scale);
      texels += (s.w + 2 * s.border) * (s.h + 2 * s.border);
    }
    return texels / ATLAS.efficiency * BYTES_PER_TEXEL / 1048576;
  };
  if (estimate(1) <= budget) return 1;
  if (estimate(ATLAS.minScale) > budget) return ATLAS.minScale;
  let lo = ATLAS.minScale;
  let hi = 1;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (estimate(mid) <= budget) lo = mid;
    else hi = mid;
  }
  return lo;
}

// Packs slots (with their borders) into as few, as small pages as it can: a few page widths are tried
// and the one with the least total area wins.
function packSlots(slots) {
  const rects = slots.map((slot) => ({ slot, w: slot.w + 2 * slot.border, h: slot.h + 2 * slot.border }));
  rects.sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h);
  const area = rects.reduce((sum, r) => sum + r.w * r.h, 0);
  const widest = Math.max(...rects.map((r) => r.w));
  const base = Math.max(widest, Math.sqrt(area / ATLAS.efficiency));
  let best = null;
  for (const factor of [1, 1.12, 1.25, 1.4, 1.6, 1.8, 2.1, 2.5, 3]) {
    const width = Math.min(ATLAS.maxSize, Math.max(widest, Math.ceil(base * factor / ATLAS.widthStep) * ATLAS.widthStep));
    const pages = maxRects(rects, width, ATLAS.maxSize);
    const cost = pages.reduce((sum, p) => sum + p.width * p.height, 0) * (1 + 0.02 * (pages.length - 1));
    if (!best || cost < best.cost) best = { pages, cost };
    if (width === ATLAS.maxSize) break;
  }
  return best.pages;
}

// MaxRects with the bottom-left rule; pages of W × H cropped to their content.
function maxRects(rects, W, H) {
  const pages = [];
  let todo = rects;
  while (todo.length) {
    let free = [{ x: 0, y: 0, w: W, h: H }];
    const placed = [];
    const rest = [];
    for (const r of todo) {
      let best = null;
      for (const f of free) {
        if (r.w > f.w || r.h > f.h) continue;
        const bottom = f.y + r.h;
        if (!best || bottom < best.bottom || (bottom === best.bottom && f.x < best.x)) best = { x: f.x, y: f.y, bottom };
      }
      if (!best) {
        rest.push(r);
        continue;
      }
      placed.push({ r, x: best.x, y: best.y });
      free = splitFree(free, { x: best.x, y: best.y, w: r.w, h: r.h });
    }
    if (!placed.length) throw new Error('label atlas: a slot does not fit a page');
    const width = Math.max(...placed.map((p) => p.x + p.r.w));
    const height = Math.max(...placed.map((p) => p.y + p.r.h));
    pages.push({ width: Math.ceil(width / 4) * 4, height: Math.ceil(height / 4) * 4, placed });
    todo = rest;
  }
  return pages;
}

function splitFree(free, used) {
  const out = [];
  for (const f of free) {
    if (used.x >= f.x + f.w || used.x + used.w <= f.x || used.y >= f.y + f.h || used.y + used.h <= f.y) {
      out.push(f);
      continue;
    }
    if (used.x > f.x) out.push({ x: f.x, y: f.y, w: used.x - f.x, h: f.h });
    if (used.x + used.w < f.x + f.w) out.push({ x: used.x + used.w, y: f.y, w: f.x + f.w - used.x - used.w, h: f.h });
    if (used.y > f.y) out.push({ x: f.x, y: f.y, w: f.w, h: used.y - f.y });
    if (used.y + used.h < f.y + f.h) out.push({ x: f.x, y: used.y + used.h, w: f.w, h: f.y + f.h - used.y - used.h });
  }
  // Drop free rectangles inside another one (of two equal ones the first is kept).
  return out.filter((a, i) => !out.some((b, j) => j !== i
    && b.x <= a.x && b.y <= a.y && b.x + b.w >= a.x + a.w && b.y + b.h >= a.y + a.h
    && (j < i || b.w * b.h > a.w * a.h)));
}

function drawPage(page, group) {
  const canvas = document.createElement('canvas');
  canvas.width = page.width;
  canvas.height = page.height;
  const g = canvas.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, canvas.width, canvas.height);
  for (const { r, x, y } of page.placed) {
    const slot = r.slot;
    if (slot.alpha) g.clearRect(x, y, r.w, r.h);
    slot.x = x + slot.border;
    slot.y = y + slot.border;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(slot.canvas, slot.x, slot.y, slot.w, slot.h);
    extrude(g, canvas, slot);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(ATLAS.anisotropy, renderer.capabilities.getMaxAnisotropy());
  texture.name = `label-atlas-${atlasInfo.pages.length}-layers${group.mask}`;
  const result = { id: texture.name, canvas, texture, slots: page.placed.map((p) => p.r.slot) };
  for (const slot of result.slots) slot.page = result;
  atlasInfo.pages.push({ id: result.id, layers: group.mask, width: canvas.width, height: canvas.height, slots: result.slots.length,
    alphaSlots: result.slots.filter((s) => s.alpha).length });
  labelTextures.add(texture);
  return result;
}

// Copies each slot's outermost pixels into its padding, so filtering never reaches a neighbour.
function extrude(g, canvas, { x, y, w, h }) {
  const pad = ATLAS.pad;
  g.imageSmoothingEnabled = false;
  g.drawImage(canvas, x, y, 1, h, x - pad, y, pad, h);
  g.drawImage(canvas, x + w - 1, y, 1, h, x + w, y, pad, h);
  g.drawImage(canvas, x - pad, y, w + 2 * pad, 1, x - pad, y - pad, w + 2 * pad, pad);
  g.drawImage(canvas, x - pad, y + h - 1, w + 2 * pad, 1, x - pad, y + h, w + 2 * pad, pad);
}

// Root-space, non-indexed copy of a label mesh with atlas uvs and the gain as vertex colour.
function atlasGeometry(o, transform, slot) {
  const source = o.geometry;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', source.getAttribute('position').clone());
  g.setAttribute('uv', source.getAttribute('uv').clone());
  if (source.index) g.setIndex(source.index.clone());
  g.applyMatrix4(transform);
  const flat = g.index ? g.toNonIndexed() : g;
  const W = slot.page.canvas.width;
  const H = slot.page.canvas.height;
  const uv = flat.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (slot.x + uv.getX(i) * slot.w) / W, 1 - (slot.y + (1 - uv.getY(i)) * slot.h) / H);
  }
  const gain = o.material.userData.gain ?? o.material.color.r;
  const colors = new Float32Array(uv.count * 3).fill(gain);
  flat.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  if (transform.determinant() < 0) flipWinding(flat);
  return flat;
}

function flipWinding(geometry) {
  for (const attribute of Object.values(geometry.attributes)) {
    const size = attribute.itemSize;
    const a = attribute.array;
    for (let v = 0; v + 2 < attribute.count; v += 3) {
      for (let k = 0; k < size; k++) {
        const i1 = (v + 1) * size + k;
        const i2 = (v + 2) * size + k;
        const t = a[i1];
        a[i1] = a[i2];
        a[i2] = t;
      }
    }
  }
}

// Frees the CPU copies of atlased label canvases that no remaining mesh still samples.
function releaseCanvases(root, canvases) {
  const inUse = new Set();
  root.traverse((o) => {
    const m = o.material;
    if (m && !Array.isArray(m) && m.map?.image) inUse.add(m.map.image);
  });
  for (const canvas of canvases) {
    if (inUse.has(canvas)) continue;
    canvas.width = 0;
    canvas.height = 0;
  }
}

// Every label texture still on screen after the merge (atlas pages and live labels).
function collectLabelTextures() {
  scene.traverse((o) => {
    const m = o.material;
    if (!m || Array.isArray(m)) return;
    if ((m.userData.label || m.userData.family === 'label') && m.map) labelTextures.add(m.map);
  });
}

// Page copy and announcements ---------------------------------------------------------------------
// User-facing strings live in index.html (#ame-copy), so the modules stay free of page copy.
function readCopy() {
  try {
    return JSON.parse(document.getElementById('ame-copy')?.textContent || '{}');
  } catch {
    return {};
  }
}

function announce(text) {
  const live = document.getElementById('ame-live');
  if (!live) return;
  if (live.textContent === text) {
    live.textContent = '';
    setTimeout(() => {
      live.textContent = text;
    }, 30);
    return;
  }
  live.textContent = text;
}

// A single touch opens the view chooser. The rig distinguishes it from a double-tap.
function bindViewChooser() {
  const chooser = document.getElementById('ame-views');
  const opener = document.getElementById('ame-open-views');
  const canvas = renderer.domElement;
  let dismissTimer;
  function close() {
    clearTimeout(dismissTimer);
    chooser.hidden = true;
    opener.hidden = false;
  }
  function open(focus = false) {
    if (contextLost) return;
    clearTimeout(dismissTimer);
    chooser.hidden = false;
    if (focus) chooser.querySelector('button').focus();
    opener.hidden = true;
    dismissTimer = setTimeout(() => {
      if (!chooser.contains(document.activeElement)) close();
    }, 8000);
  }
  opener.addEventListener('click', () => open(true));
  ctx.onSingleTap = () => chooser.hidden ? open() : close();
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      open(true);
    } else if (e.key === 'Escape') close();
  });
  chooser.addEventListener('click', (e) => {
    const view = e.target.closest('button')?.dataset.view;
    if (!view) return;
    close();
    canvas.focus({ preventScroll: true });
    rig.flyTo(view);
    announce(copy.presets[view]);
  });
  chooser.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      close();
      canvas.focus({ preventScroll: true });
    }
  });
  chooser.addEventListener('focusout', (e) => {
    if (!chooser.contains(e.relatedTarget)) close();
  });
  return open;
}

// First-visit hint (PR-16): never automatically shown under ?hint=0, ?t or ?view.
function showHint(openViews) {
  const el = document.getElementById('ame-hint');
  const touch = matchMedia('(pointer: coarse)').matches;
  if (!el || params.get('hint') === '0' || FREEZE !== null || params.has('view')) return;
  if (!touch && START_VIEW) return;
  const key = touch ? HINT.touchKey : HINT.key;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
  } catch {
    // Storage may be blocked; the hint then shows on every visit, which is harmless.
  }
  if (touch) {
    openViews();
    return;
  }
  setTimeout(() => el.classList.add('is-shown'), HINT.delayMs);
  setTimeout(() => el.classList.add('is-leaving'), HINT.delayMs + HINT.fadeInMs + HINT.holdMs);
  setTimeout(() => el.remove(), HINT.delayMs + HINT.fadeInMs + HINT.holdMs + HINT.fadeOutMs + 100);
}

// Debug API (PR-06) -----------------------------------------------------------------------------------
function exposeDebugApi() {
  if (!(DEBUG || FREEZE !== null)) return;
  const time = {
    get t() {
      return clock.t;
    },
    get frozen() {
      return clock.frozen;
    },
    set(t) {
      clock.t = Number(t);
      clock.frozen = true;
      invalidate('reflection');
    },
    play() {
      clock.frozen = false;
    },
    pause() {
      clock.frozen = true;
    },
  };
  window.__AME__ = {
    version: VERSION,
    THREE,
    scene,
    world,
    renderer,
    camera,
    controls: rig.controls,
    composer,
    bloom,
    output,
    reflector: modules.effects.reflector ?? null,
    rig,
    kit,
    materials,
    layout,
    L,
    LOOK,
    look: LOOK,
    modules,
    ctx,
    quality,
    invalidate,
    time,
    setView: rig.setView,
    getView: rig.getView,
    flyTo: rig.flyTo,
    presets: rig.presets,
    atlas: atlasInfo,
    stats,
    checks,
    assemblies,
    drawAudit,
    ready,
  };
}

// Draw calls and triangles per frame (averaged over n frames), plus memory and quality.
async function stats(n = 10) {
  const info = renderer.info;
  const autoReset = info.autoReset;
  info.autoReset = false;
  info.reset();
  const start = frameInfo.frame;
  await frames(n);
  const count = frameInfo.frame - start;
  const perFrame = { drawCalls: Math.round(info.render.calls / count), triangles: Math.round(info.render.triangles / count) };
  info.autoReset = autoReset;
  return {
    perFrame,
    programs: info.programs.length,
    textures: info.memory.textures,
    geometries: info.memory.geometries,
    pixelRatio: renderer.getPixelRatio(),
    canvas: [renderer.domElement.width, renderer.domElement.height],
    quality: { ...quality, governorLevel: governor.level },
    kit: kit.stats,
    atlas: { labels: atlasInfo.labels, meshes: atlasInfo.meshes, scale: atlasInfo.scale, totalMB: atlasInfo.totalMB, pages: atlasInfo.pages.map((p) => [p.width, p.height, p.slots, p.layers]) },
  };
}

// Draw audit (PR-14): visible draw objects by origin and kind. Origins: the build that made the
// top-level object, 'kit.merge' (merged static meshes), 'kit.items' (flushed item() batches),
// 'atlas' (label atlas meshes).
function drawAudit() {
  const rows = {};
  scene.traverseVisible((o) => {
    if (!(o.isMesh || o.isLine || o.isPoints || o.isSprite)) return;
    let origin = o.userData.merged ? 'kit.merge' : o.userData.atlas ? 'atlas' : null;
    for (let p = o; !origin && p; p = p.parent) origin = p.userData.module ?? null;
    if (!origin) origin = o.isInstancedMesh ? 'kit.items' : 'unknown';
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    const kind = o.isInstancedMesh ? 'instanced' : o.isLineSegments || o.isLine ? 'lines' : o.isPoints ? 'points' : o.isSprite ? 'sprite' : m?.transparent ? 'transparent' : m?.map ? 'label' : 'opaque';
    const key = origin + ' · ' + kind;
    rows[key] = (rows[key] ?? 0) + 1;
  });
  return Object.fromEntries(Object.entries(rows).sort((a, b) => b[1] - a[1]));
}

// Construction checks (PR-20) ---------------------------------------------------------------------------
// Assemblies are the groups directly under the world (bikes, vending machines, railings, poles …),
// recorded with their bounding boxes before the merge empties them.
function recordAssemblies() {
  const box = new THREE.Box3();
  world.updateMatrixWorld(true);
  const centre = new THREE.Vector3();
  for (const o of world.children) {
    if (!o.isGroup || kit.isDynamic(o)) continue;
    box.setFromObject(o);
    if (box.isEmpty()) continue;
    box.getCenter(centre);
    const where = `(${centre.x.toFixed(2)}, ${centre.z.toFixed(2)})`;
    assemblies.push({ name: `${o.name || o.userData.module || 'group'} @ ${where}`, min: box.min.toArray(), max: box.max.toArray() });
  }
}

// Ground contact: an assembly whose bottom lies within 5 cm of a datum is judged against the nearest
// datum and must rest on it within ±2 mm or be embedded ≤ 3 cm; an assembly that stands on something
// else (a pad, a step, a stacked crate) passes when an up-facing horizontal face of the scene lies within
// ±2 mm of its bottom under its footprint. Then label overflow, wires against the shell envelope and
// the plinth, and interior fixtures: with run ids (interior.js D-4) every two fixtures of different
// runs must be ≥ .75 m apart (rectangle distance); without, no overlaps and facing runs ≥ .75 m apart.
// Returns { check, detail } issues; [] = all good.
const CHECKS = {
  datums: ['ROAD_Y', 'MARK_Y', 'WALK_Y', 'CURB_TOP', 'FAR_WALK_Y', 'FAR_CURB_TOP', 'FLOOR_Y'],
  rest: 0.002,
  embed: 0.03,
  near: 0.05,
  footprintInset: 0.1,           // fraction of the footprint ignored at each side by the support test
  wireEnvelope: { x: [-5.10, 3.10], z: [-5.00, 0.75], yMax: 4.30 },
  wireSamples: 200,
  aisle: 0.75,
  aisleTolerance: 1e-3,
  touching: 0.10,                // without run ids: closer than this is one run (a joint), not an aisle
  facingOverlap: 0.30,
};

function checks() {
  const issues = [];
  const datums = CHECKS.datums.map((name) => [name, L.DATUM[name]]);
  let tops = null;
  for (const a of assemblies) {
    const y = a.min[1];
    let nearest = null;
    for (const [name, datum] of datums) {
      const lift = y - datum;
      if (lift > CHECKS.near || lift < -(CHECKS.embed + CHECKS.near)) continue;
      if (!nearest || Math.abs(lift) < Math.abs(nearest.lift)) nearest = { name, lift };
    }
    if (!nearest) continue;
    const { name, lift } = nearest;
    if (Math.abs(lift) <= CHECKS.rest || (lift < 0 && -lift <= CHECKS.embed)) continue;
    tops ??= supportTops();
    if (standsOnSupport(a, tops)) continue;
    issues.push({ check: 'groundContact', detail: { assembly: a.name, datum: name, offset: +lift.toFixed(4) } });
  }
  for (const o of kit.stats.labelOverflow) issues.push({ check: 'labelOverflow', detail: o });
  const envelope = CHECKS.wireEnvelope;
  const wires = modules.furniture?.wires ?? [];
  wires.forEach((curve, i) => {
    for (const p of curve.getPoints(CHECKS.wireSamples)) {
      const inShell = p.x > envelope.x[0] && p.x < envelope.x[1] && p.z > envelope.z[0] && p.z < envelope.z[1] && p.y < envelope.yMax;
      const offPlinth = Math.abs(p.x) > L.PLINTH.half || Math.abs(p.z) > L.PLINTH.half;
      if (inShell || offPlinth) {
        issues.push({ check: 'wire', detail: { wire: i, point: p.toArray().map((v) => +v.toFixed(3)), inShell, offPlinth } });
        break;
      }
    }
  });
  const fixtures = modules.interior?.fixtures ?? [];
  for (let i = 0; i < fixtures.length; i++) {
    const a = fixtures[i];
    // The west ends of the freestanding shelves form the return route along the wall.
    if (a.name.startsWith('gondola-')) {
      const gap = a.x0 - L.SHOP.inner.x0;
      if (gap < CHECKS.aisle - CHECKS.aisleTolerance) {
        issues.push({ check: 'wallAisle', detail: { shelf: a.name, gap: +gap.toFixed(3) } });
      }
    }
    for (let j = i + 1; j < fixtures.length; j++) {
      const b = fixtures[j];
      const gapX = Math.max(a.x0 - b.x1, b.x0 - a.x1);
      const gapZ = Math.max(a.z0 - b.z1, b.z0 - a.z1);
      const detail = { a: a.name, b: b.name };
      if (a.run !== undefined && b.run !== undefined) {
        if (a.run === b.run) continue;
        if (gapX < 0 && gapZ < 0) {
          issues.push({ check: 'fixtureOverlap', detail });
          continue;
        }
        const distance = Math.hypot(Math.max(0, gapX), Math.max(0, gapZ));
        if (distance < CHECKS.aisle - CHECKS.aisleTolerance) issues.push({ check: 'fixtureClearance', detail: { ...detail, gap: +distance.toFixed(3) } });
        continue;
      }
      if (gapX < -CHECKS.touching && gapZ < -CHECKS.touching) {
        issues.push({ check: 'fixtureOverlap', detail });
        continue;
      }
      // Facing runs: separated along one axis while overlapping along the other.
      const gap = gapX >= 0 && gapZ < -CHECKS.facingOverlap ? gapX : gapZ >= 0 && gapX < -CHECKS.facingOverlap ? gapZ : null;
      if (gap !== null && gap > CHECKS.touching && gap < CHECKS.aisle - CHECKS.aisleTolerance) issues.push({ check: 'fixtureClearance', detail: { ...detail, gap: +gap.toFixed(3) } });
    }
  }
  return issues;
}

// Up-facing horizontal triangles of the scene's meshes (instanced items excluded), bucketed by height
// in millimetres: { y, x0, x1, z0, z1 } in world space.
function supportTops() {
  const buckets = new Map();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();
  world.updateMatrixWorld(true);
  world.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const position = o.geometry.getAttribute('position');
    if (!position) return;
    const index = o.geometry.index;
    const count = index ? index.count : position.count;
    for (let i = 0; i + 2 < count; i += 3) {
      a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(o.matrixWorld);
      b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(o.matrixWorld);
      c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(o.matrixWorld);
      if (Math.abs(a.y - b.y) > 1e-4 || Math.abs(a.y - c.y) > 1e-4) continue;
      n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
      if (n.y <= 0) continue;
      const key = Math.round(a.y * 1000);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push({ y: a.y, x0: Math.min(a.x, b.x, c.x), x1: Math.max(a.x, b.x, c.x), z0: Math.min(a.z, b.z, c.z), z1: Math.max(a.z, b.z, c.z) });
    }
  });
  return buckets;
}

// True when an up-facing face lies within ±rest of the assembly's bottom under its (inset) footprint.
function standsOnSupport(assembly, tops) {
  const [x0, y, z0] = assembly.min;
  const [x1, , z1] = assembly.max;
  const ix = (x1 - x0) * CHECKS.footprintInset;
  const iz = (z1 - z0) * CHECKS.footprintInset;
  const lo = Math.round((y - CHECKS.rest) * 1000);
  const hi = Math.round((y + CHECKS.rest) * 1000);
  for (let key = lo; key <= hi; key++) {
    for (const t of tops.get(key) ?? []) {
      if (Math.abs(t.y - y) > CHECKS.rest) continue;
      if (t.x1 > x0 + ix && t.x0 < x1 - ix && t.z1 > z0 + iz && t.z0 < z1 - iz) return true;
    }
  }
  return false;
}

// Small helpers -------------------------------------------------------------------------------------
function parseTime(value) {
  if (value === null) return null;
  const t = parseFloat(value);
  return Number.isFinite(t) ? t : 0;
}

// Boot phase marks (performance.getEntriesByType('mark'), names 'ame:<phase>') for boot profiling.
function mark(name) {
  performance.mark?.('ame:' + name);
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// kit's yield also restarts the task clock of kit.pace(), which the long builds use.
function yieldToBrowser() {
  return kit.yieldToBrowser();
}

// Start (last, so every module-level declaration above is initialised) -----------------------------
boot().catch((error) => {
  console.error('[ame] boot failed:', error);
  html.classList.add('boot-failed');
  stopLoop();
});
