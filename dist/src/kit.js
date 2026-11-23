// kit.js — geometry and label helpers bound to the world group, scopes and render layers, the shared
// seeded RNG, the dynamic-object flag and the static merge (kit v2, FINAL_SPEC §4.0 CP-2, §5 C-5).
// Owner: coordinator. Positions are world units (metres); sizes are full extents; rotations radians.
// Every helper adds what it makes to `parent` (default: the world group) and returns it.
//
// SCOPES AND LAYERS
//   LAYERS = { BASE: 0, DETAIL: 1, FX: 2 }   the main camera sees all three; the reflector camera
//                                            sees BASE only (DETAIL and FX are not mirrored)
//   scope({ zone, layer, labelKind, cast, receive }, fn) → fn()   options apply to everything the
//       helpers create inside fn (synchronous); scopes nest and omitted options inherit.
//       zone 'exterior' | 'interior' (ink colour, default label kind), layer (LAYERS.*),
//       labelKind (default kind for labels), cast / receive (shadow defaults)
//       Root scope: { zone: 'exterior', layer: BASE, labelKind: null, cast: true, receive: true }
//   currentScope() → the active scope (frozen) · setLayers(obj, layer) → obj (recursive)
//
// MESH HELPERS (scope layer + cast/receive; panels never cast)
//   mesh(geo, material, x, y, z, parent?, outlined = false)
//   box(x, y, z, w, h, d, material | '#rrggbb', parent?, outlined = true)    scaled shared unit box
//   cyl(x, y, z, r, h, material | '#rrggbb', parent?, sides = 12)           outlined
//   tube([[x, y, z], ...], r, material | '#rrggbb', parent?, segments = 24)  Catmull-Rom tube
//   rod([x, y, z], [x, y, z], r, material | '#rrggbb', parent?)             8-sided cylinder
//   panel(x, y, z, w, h, material, rotationY = 0, parent?)                  upright plane facing +z
//   groundPanel(x, y, z, w, d, material, rotationZ = 0, parent?)            flat plane facing up
//   outline(mesh, subtle = false) → mesh   ink edges (creases > 35°, cached per geometry) on layer
//       DETAIL; ink by zone: exterior ink/softInk, interior inkInterior/softInkInterior
//   A colour string becomes toon(colour) (glow 0).
//
// INSTANCED DETAIL
//   item(x, y, z, w, h, d, '#rrggbb', rotationY = 0, parent?, { glow = 0, layer, cast, receive } = {})
//       queues a small box; glow defaults to 0 (GLOW.none), layer/cast/receive to the scope.
//       flushItems() (main, after every build) makes one InstancedMesh per (parent, layer, glow, cast,
//       receive) with materials.toonInstanced(glow) and per-instance linear colour.
//
// LABELS (§2.5) — canvas text; w and h are physical metres
//   label(text, w, h, opts) → MeshBasicMaterial (FrontSide, polygonOffset, cached by text+style+size)
//     opts: bg = '#efe9cb' (null → text only, alphaTest .5, not transparent), color = '#265955',
//           kind ('sign' | 'lit' | 'interior' | 'exterior' | 'ground'; default from the scope:
//           labelKind, else 'interior' in the interior zone, else 'exterior') → materials.LABEL_GAIN,
//           weight = 700, sub = '' (second line, weight 500), subColor = color, border = false,
//           borderColor = color, vertical = false (tategaki: ー 〜 and brackets turned, small kana
//           offset, sub-line horizontal at the bottom), pad = .08 (side margin, fraction of the
//           width), size (start size as a fraction of the canvas height; default .62, .48 with a
//           sub-line), ppm (texel-density cap in px per metre of the long side; LABEL_PPM has the
//           classes), paint (paint(ctx, W, H) draws the face itself instead of the text, after the
//           background and border: custom faces such as the bus-stop plate), side (THREE side,
//           default FrontSide), dynamic = false (unique material, userData.noAtlas)
//     Text may contain '\n' (lines share one size). It shrinks in 2 % steps until it fits; text that
//     still overflows at .25 of the canvas height is listed in stats.labelOverflow (and drawn smaller).
//     Canvas: long side 1100 px/m (≤ .5 m), 900 px/m (≤ 1.5 m), else 2048 px, then capped at
//     long × ppm; ≥ 96 px, multiple of 16; short side ≥ 32 px. sRGB, mipmaps, anisotropy 8.
//     material.color = gain; userData = { family: 'label', gain, label: { canvas, gain, alpha, w, h,
//     text, kind } }.
//   LABEL_PPM { fascia, high, notice, ground }   density caps (px/m) for labels nobody reads at arm's
//     length: fascia-size signs, labels above ~2.2 m, the alley notices, ground text. Labels people
//     inspect up close (price tags, POP, vending captions, the bus stop, signs below 3 m) keep the §2.5
//     density.
//   LABEL_FONT   the label font stack (for faces drawn with opts.paint)
//   labelPanel(x, y, z, w, h, text, opts = {}, rotationY = 0, parent?) → Mesh | Group
//     opts as label() plus back: 'none' (FrontSide on a solid backer, default) | 'blank' (plus a
//     plane in the bg colour 2 mm behind, facing back: posters and stickers on glass) | 'double'
//     (two readable planes back to back: pennants, POP cards). 'blank'/'double' return a Group at
//     (x, y, z).
//   groundLabel(x, y, z, w, d, text, opts = {}, rotationZ = 0, parent?) → Mesh
//     flat label facing up (reads from +z at rotationZ 0); bg defaults to null, ppm to
//     LABEL_PPM.ground; default kind 'ground' outside, 'interior' inside.
//   opts.dynamic = true marks the mesh/group with markDynamic.
//
// STATIC MERGE
//   mergeStatic(root, { includeRoot = false, fade = false }) → { meshes, materials }
//   mergeStaticAsync(root, opts) → Promise of the same, yielding to the browser between steps (boot)
//     Bakes static Mesh/LineSegments under root (root-local space) into few draw calls.
//     Skips: markDynamic subtrees (with includeRoot, flags on root and above are ignored, flags inside
//     root still block), userData.noMerge, instanced/skinned meshes, sprites, points, multi-material
//     meshes, and transparent materials without userData.mergeable.
//     Families (materials.familyOf): toon/roofSheen bake `color` + `aGlow`, basic bakes `color`; label,
//     mergeable transparent, other opaque materials and lines merge per material uuid.
//     Group key: kind, family or uuid, side, layers.mask, castShadow, receiveShadow, renderOrder, fade.
//     fade = true gives the group its own materials (returned in `materials`) to animate opacity;
//     keep each one's original opacity (ink lines start at .74) and multiply it.
//     Non-merged children of merged meshes are re-attached to the nearest surviving ancestor.
//     main.js merges the world after flushItems(); merge your own markDynamic groups (doors, roof)
//     in afterMerge() with { includeRoot: true } so their item() boxes are already flushed.
//   stats = { unmergedStatic (merge failures, expected 0), mergedGroups, labelOverflow: [] }
//   Glyph coverage is checked offline by spec/_glyphcheck.py (decision D8).
//
// BOOT PACING
//   pace() → Promise   long builds `await pace()` between their sections (outside any scope(): a
//     scope cannot span an await); it yields to the browser only once the current task has run for
//     PACE_MS, so no boot task runs long. yieldToBrowser() → Promise yields unconditionally.
//
// DYNAMIC OBJECTS AND RANDOMNESS
//   markDynamic(obj) → obj; isDynamic(obj) (checks ancestors). Anything animated by transform or by
//   material must be inside a markDynamic subtree: after the merge a static material is not on screen.
//   rand() shared stream (seed 71425, consumed in build order); range(a, b); seededRandom(seed);
//   smooth(a, b, x) smoothstep with the edges first; world (live binding); bindWorld(group)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  toon, ink, softInk, inkInterior, softInkInterior, toonInstanced, mergedMaterial, familyOf, bakeOf, LABEL_GAIN,
} from './materials.js';

const DEBUG = typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug');

// Same depth bias as the fill materials in materials.js (labels are fills too).
const POLYGON_OFFSET = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };

// World binding -----------------------------------------------------------
// `world` is a live binding: main.js calls bindWorld() before any build runs, and every module
// that imports { world } sees the group from then on.
export let world = null;

export function bindWorld(group) {
  world = group;
}

// Random numbers ------------------------------------------------------------
// Small LCG. The shared stream (seed 71425) is consumed in build order by pavers, curb stones,
// floor tiles, plant leaves, roof moss, puddles, rain, ripples, drips and streaks, so adding,
// removing or reordering rand() calls reshuffles everything that comes later. New features that
// need randomness should take their own stream from seededRandom().
export function seededRandom(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export const rand = seededRandom(71425);

export function range(a, b) {
  return a + (b - a) * rand();
}

// smoothstep with the edges first: 0 at x <= a, 1 at x >= b.
export function smooth(a, b, x) {
  return THREE.MathUtils.smoothstep(x, a, b);
}

// Dynamic objects -----------------------------------------------------------
// Flags an object whose transform or material changes after the build; the flag covers the whole
// subtree and keeps it out of mergeStatic(). Returns the object.
export function markDynamic(obj) {
  obj.userData.dynamic = true;
  return obj;
}

export function isDynamic(obj) {
  for (let o = obj; o; o = o.parent) {
    if (o.userData.dynamic) return true;
  }
  return false;
}

// Debug statistics ------------------------------------------------------------
export const stats = {
  unmergedStatic: 0,
  mergedGroups: 0,
  labelOverflow: [],
};

// Boot pacing -------------------------------------------------------------------
// A build that runs long awaits pace() between its sections: it yields once the current task has run
// for PACE_MS (scheduler.yield where available, else a macrotask), and otherwise costs nothing.
const PACE_MS = 30;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
let taskStart = now();

export function yieldToBrowser() {
  const done = globalThis.scheduler?.yield ? globalThis.scheduler.yield() : new Promise((resolve) => setTimeout(resolve, 0));
  return done.then(() => {
    taskStart = now();
  });
}

export function pace() {
  return now() - taskStart < PACE_MS ? Promise.resolve() : yieldToBrowser();
}

// Scopes and layers -------------------------------------------------------------
export const LAYERS = Object.freeze({ BASE: 0, DETAIL: 1, FX: 2 });

const ZONES = new Set(['exterior', 'interior']);
const ROOT_SCOPE = Object.freeze({ zone: 'exterior', layer: LAYERS.BASE, labelKind: null, cast: true, receive: true });
const scopeStack = [ROOT_SCOPE];

// Runs fn with the given defaults applied to every helper call inside it; returns fn's value.
export function scope(options, fn) {
  const next = { ...currentScope() };
  for (const [key, value] of Object.entries(options)) {
    if (value !== undefined) next[key] = value;
  }
  if (!ZONES.has(next.zone)) throw new Error('kit.scope: unknown zone ' + next.zone);
  scopeStack.push(Object.freeze(next));
  try {
    return fn();
  } finally {
    scopeStack.pop();
  }
}

export function currentScope() {
  return scopeStack[scopeStack.length - 1];
}

// Puts obj and all its descendants on one layer.
export function setLayers(obj, layer) {
  obj.traverse((o) => o.layers.set(layer));
  return obj;
}

// Meshes ----------------------------------------------------------------------
const OUTLINE_ANGLE = 35;
const unitBox = new THREE.BoxGeometry(1, 1, 1);
const unitEdges = new THREE.EdgesGeometry(unitBox, OUTLINE_ANGLE);
const edgesCache = new WeakMap();

const asMaterial = (material) => (typeof material === 'string' ? toon(material) : material);

function edgesOf(geometry) {
  if (geometry === unitBox) return unitEdges;
  if (!edgesCache.has(geometry)) edgesCache.set(geometry, new THREE.EdgesGeometry(geometry, OUTLINE_ANGLE));
  return edgesCache.get(geometry);
}

// Adds ink edges (creases sharper than 35°) as a child line set on layer DETAIL.
export function outline(mesh, subtle = false) {
  const interior = currentScope().zone === 'interior';
  const material = interior ? (subtle ? softInkInterior : inkInterior) : (subtle ? softInk : ink);
  const edge = new THREE.LineSegments(edgesOf(mesh.geometry), material);
  edge.layers.set(LAYERS.DETAIL);
  mesh.add(edge);
  return mesh;
}

// Mesh at (x, y, z) on the scope's layer with the scope's shadow defaults.
export function mesh(geo, material, x, y, z, parent = world, outlined = false) {
  const m = new THREE.Mesh(geo, material);
  const s = currentScope();
  m.position.set(x, y, z);
  m.layers.set(s.layer);
  m.castShadow = s.cast;
  m.receiveShadow = s.receive;
  parent.add(m);
  if (outlined) outline(m);
  return m;
}

// Centred box of size w × h × d. `material` is a Material or a colour string (→ toon(colour)).
export function box(x, y, z, w, h, d, material, parent = world, outlined = true) {
  const m = mesh(unitBox, asMaterial(material), x, y, z, parent, outlined);
  m.scale.set(w, h, d);
  return m;
}

// Upright cylinder of radius r and height h with n sides, outlined.
export function cyl(x, y, z, r, h, material, parent = world, n = 12) {
  return mesh(new THREE.CylinderGeometry(r, r, h, n), asMaterial(material), x, y, z, parent, true);
}

// Smooth tube of radius r through [x, y, z] points (Catmull-Rom), in parent space.
export function tube(points, r, material, parent = world, segments = 24) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return mesh(new THREE.TubeGeometry(curve, segments, r, 6, false), asMaterial(material), 0, 0, 0, parent);
}

// Straight 8-sided rod of radius r from point a to point b.
export function rod(a, b, r, material, parent = world) {
  const av = new THREE.Vector3(...a);
  const bv = new THREE.Vector3(...b);
  const diff = bv.clone().sub(av);
  const center = av.clone().add(bv).multiplyScalar(0.5);
  const m = mesh(new THREE.CylinderGeometry(r, r, diff.length(), 8), asMaterial(material), ...center.toArray(), parent);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize());
  return m;
}

// Upright w × h plane facing +z, turned by `rotation` about y. Receives but never casts a shadow.
export function panel(x, y, z, w, h, material, rotation = 0, parent = world) {
  const p = mesh(new THREE.PlaneGeometry(w, h), material, x, y, z, parent);
  p.rotation.y = rotation;
  p.castShadow = false;
  return p;
}

// Flat w × d plane facing up, turned by `rotation` about y. Receives but never casts a shadow.
export function groundPanel(x, y, z, w, d, material, rotation = 0, parent = world) {
  const p = mesh(new THREE.PlaneGeometry(w, d), material, x, y, z, parent);
  p.rotation.x = -Math.PI / 2;
  p.rotation.z = rotation;
  p.castShadow = false;
  return p;
}

// Instanced detail boxes ----------------------------------------------------
const batches = new Map();

// Queues a small box; see the header for the opts.
export function item(x, y, z, w, h, d, color, rotation = 0, parent = world, opts = {}) {
  const s = currentScope();
  const glow = opts.glow ?? 0;
  const layer = opts.layer ?? s.layer;
  const cast = opts.cast ?? s.cast;
  const receive = opts.receive ?? s.receive;
  const key = [parent.uuid, layer, glow, cast, receive].join('|');
  if (!batches.has(key)) batches.set(key, { parent, layer, glow, cast, receive, items: [] });
  batches.get(key).items.push({ x, y, z, w, h, d, rotation, color });
}

// Turns every queued item into InstancedMeshes (called once by main.js after every build).
export function flushItems() {
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (const batch of batches.values()) {
    const inst = new THREE.InstancedMesh(unitBox, toonInstanced(batch.glow), batch.items.length);
    batch.items.forEach((t, i) => {
      dummy.position.set(t.x, t.y, t.z);
      dummy.scale.set(t.w, t.h, t.d);
      dummy.rotation.set(0, t.rotation, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, color.set(t.color));
    });
    inst.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    inst.instanceColor.setUsage(THREE.StaticDrawUsage);
    inst.layers.set(batch.layer);
    inst.castShadow = batch.cast;
    inst.receiveShadow = batch.receive;
    inst.computeBoundingSphere();
    batch.parent.add(inst);
  }
  batches.clear();
}

// Labels ----------------------------------------------------------------------
export const LABEL_FONT = '"Komorebi","Noto Sans CJK JP","Noto Sans",sans-serif';
const SUB_FONT = '"Komorebi","Noto Sans CJK JP",sans-serif';

// Texel-density caps (px per metre of the long side) for labels nobody inspects at arm's length; the
// label budget (≤ 24 MB of label textures, Appendix A P0) is met with these caps and the atlas. Labels
// people read up close (price tags, POP, vending captions, the bus stop, signs below 3 m) keep the §2.5
// density.
//   fascia   signs of fascia size (≥ 3 m long) and the interior frieze: read from the street
//   high     wall logos, fridge headers, stickers and window posters above ~2.2 m
//   notice   the paper notices on the alley board: large one-word headings, a gentle cap that keeps
//            the close-up labels at full density inside the budget
//   ground   text lying on the ground (groundLabel's default): seen at grazing angles
export const LABEL_PPM = Object.freeze({ fascia: 250, high: 450, notice: 700, ground: 450 });

// Vertical text: glyphs that turn a quarter, small kana, and stops that sit in the upper right.
const TURNED = new Set([...'ー－-‐–—―～〜…‥（）()「」『』【】〔〕［］[]｛｝{}〈〉《》＜＞<>＝=']);
const SMALL_KANA = new Set([...'ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ']);
const STOPS = new Set([...'、。，．']);

const labelCache = new Map();
const backingCache = new Map();

// Default label kind from the scope (ground = flat label on the ground).
function defaultKind(ground) {
  const s = currentScope();
  if (s.labelKind) return s.labelKind;
  if (s.zone === 'interior') return 'interior';
  return ground ? 'ground' : 'exterior';
}

function gainOf(kind) {
  if (!(kind in LABEL_GAIN)) throw new Error('kit.label: unknown kind ' + kind);
  return LABEL_GAIN[kind];
}

// Canvas size for a w × h m label (§2.5), its long side capped at `ppm` px per metre when given.
function labelCanvasSize(w, h, ppm) {
  const long = Math.max(w, h);
  const short = Math.min(w, h);
  const pxPerMetre = long <= 0.5 ? 1100 : long <= 1.5 ? 900 : 0;
  const full = pxPerMetre ? long * pxPerMetre : 2048;
  const wanted = ppm ? Math.min(full, long * ppm) : full;
  const longPx = Math.min(2048, Math.ceil(Math.max(96, wanted) / 16) * 16);
  const shortPx = Math.min(2048, Math.max(32, Math.round(longPx * short / long)));
  return w >= h ? [longPx, shortPx] : [shortPx, longPx];
}

// Largest size ≤ startPx (2 % steps) at which every line is at most maxWidth wide.
// The step count comes from one measurement (text width scales with the size) and is then checked and
// corrected, so a long shrink costs three or four measurements instead of one per 2 % step.
function fitSize(ctx, lines, startPx, maxWidth, weight, family) {
  const widest = (px) => {
    ctx.font = `${weight} ${px}px ${family}`;
    return Math.max(...lines.map((line) => ctx.measureText(line).width));
  };
  const at = (k) => startPx * Math.pow(0.98, k);
  const first = widest(startPx);
  if (first <= maxWidth) return startPx;
  const floor = Math.ceil(Math.log(1 / startPx) / Math.log(0.98));   // first step below 1 px
  let k = Math.min(floor, Math.max(1, Math.ceil(Math.log(maxWidth / first) / Math.log(0.98))));
  while (k > 1 && widest(at(k - 1)) <= maxWidth) k--;
  while (k < floor && widest(at(k)) > maxWidth) k++;
  return at(k);
}

// Draws one or more centred lines (+ optional sub-line). Returns true when the main text had to go
// below .25 of the (per-line) canvas height, or below an explicit smaller start size, to fit. A sub-line
// that would come out larger than .75 of the fitted main size is fitted again from that size, so it
// stays the smaller line.
function drawHorizontal(ctx, W, H, text, o) {
  const lines = text.split('\n');
  const lineHeight = H / lines.length;
  const maxWidth = W * (1 - 2 * o.pad);
  const start = (o.size ?? (o.sub ? 0.48 : 0.62)) * lineHeight;
  const px = fitSize(ctx, lines, start, maxWidth, o.weight, LABEL_FONT);
  const centreY = o.sub ? 0.42 * H : 0.5 * H;
  ctx.font = `${o.weight} ${px}px ${LABEL_FONT}`;
  ctx.fillStyle = o.color;
  lines.forEach((line, i) => {
    ctx.fillText(line, W / 2, centreY + (i - (lines.length - 1) / 2) * 1.2 * px);
  });
  if (o.sub) {
    let subPx = fitSize(ctx, [o.sub], 0.22 * H, maxWidth, 500, SUB_FONT);
    if (subPx > 0.75 * px) subPx = fitSize(ctx, [o.sub], 0.75 * px, maxWidth, 500, SUB_FONT);
    ctx.font = `500 ${subPx}px ${SUB_FONT}`;
    ctx.fillStyle = o.subColor ?? o.color;
    ctx.fillText(o.sub, W / 2, 0.80 * H);
  }
  return px < Math.min(0.25 * lineHeight, start) * 0.999;
}

// Tategaki column (+ optional horizontal sub-line at the bottom). The column always fits.
function drawVertical(ctx, W, H, text, o) {
  const glyphs = [...text];
  const n = glyphs.length;
  const em = Math.min(0.78 * W, 0.9 * H / (n + (o.sub ? 1.6 : 0.6)));
  const advance = 1.02 * em;
  const subPx = o.sub ? fitSize(ctx, [o.sub], 0.62 * em, W * (1 - 2 * o.pad), 500, SUB_FONT) : 0;
  const total = n * advance + (o.sub ? 0.35 * em + subPx : 0);
  const top = (H - total) / 2;
  ctx.font = `${o.weight} ${em}px ${LABEL_FONT}`;
  ctx.fillStyle = o.color;
  glyphs.forEach((g, i) => {
    ctx.save();
    ctx.translate(W / 2, top + (i + 0.5) * advance);
    if (TURNED.has(g)) ctx.rotate(Math.PI / 2);
    else if (SMALL_KANA.has(g)) ctx.translate(0.12 * em, -0.12 * em);
    else if (STOPS.has(g)) ctx.translate(0.55 * em, -0.55 * em);
    ctx.fillText(g, 0, 0);
    ctx.restore();
  });
  if (o.sub) {
    ctx.font = `500 ${subPx}px ${SUB_FONT}`;
    ctx.fillStyle = o.subColor ?? o.color;
    ctx.fillText(o.sub, W / 2, top + n * advance + 0.35 * em + subPx / 2);
  }
  return false;
}

// A stable id per paint function, for the label cache key.
const paintIds = new WeakMap();
const paintId = (fn) => {
  if (!paintIds.has(fn)) paintIds.set(fn, paintIds.size + 1);
  return paintIds.get(fn);
};

// Canvas-text material for a w × h m panel (see the header for the options).
export function label(text, w, h, opts = {}) {
  const o = {
    bg: '#efe9cb',
    color: '#265955',
    weight: 700,
    sub: '',
    subColor: null,
    border: false,
    borderColor: null,
    vertical: false,
    pad: 0.08,
    size: null,
    ppm: 0,
    paint: null,
    ...opts,
  };
  o.kind = opts.kind ?? defaultKind(false);
  o.side = opts.side ?? THREE.FrontSide;
  const gain = gainOf(o.kind);
  const key = JSON.stringify([String(text), w, h, o.bg, o.color, o.kind, o.weight, o.sub, o.subColor, o.border,
    o.borderColor, o.vertical, o.pad, o.size, o.ppm, o.paint ? paintId(o.paint) : 0, o.side]);
  if (!o.dynamic && labelCache.has(key)) return labelCache.get(key);

  const [W, H] = labelCanvasSize(w, h, o.ppm);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (o.bg) {
    ctx.fillStyle = o.bg;
    ctx.fillRect(0, 0, W, H);
  }
  if (o.border) {
    const lineWidth = Math.max(2, 0.012 * Math.min(W, H));
    const inset = 1.6 * lineWidth;
    ctx.strokeStyle = o.borderColor ?? o.color;
    ctx.lineWidth = lineWidth;
    ctx.strokeRect(inset, inset, W - 2 * inset, H - 2 * inset);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let overflow = false;
  if (o.paint) {
    ctx.save();
    o.paint(ctx, W, H);
    ctx.restore();
  } else {
    overflow = o.vertical ? drawVertical(ctx, W, H, String(text), o) : drawHorizontal(ctx, W, H, String(text), o);
  }
  if (overflow) {
    stats.labelOverflow.push({ text: String(text), w, h });
    if (DEBUG) console.warn(`[kit] label overflow: "${text}" does not fit ${w} × ${h} m at .25 of its height`);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8; // three.js clamps to the GPU maximum
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    side: o.side,
    alphaTest: o.bg ? 0 : 0.5,
    ...POLYGON_OFFSET,
  });
  material.color.setScalar(gain);
  material.userData.family = 'label';
  material.userData.gain = gain;
  material.userData.label = { canvas, gain, alpha: !o.bg, w, h, text: String(text), kind: o.kind };
  if (o.dynamic) material.userData.noAtlas = true;
  else labelCache.set(key, material);
  return material;
}

// Plain unlit backing in a label's background colour (labelPanel back: 'blank').
function backingMaterial(bg, gain) {
  const key = bg + ':' + gain;
  if (!backingCache.has(key)) {
    const material = new THREE.MeshBasicMaterial({ color: bg, ...POLYGON_OFFSET });
    material.color.multiplyScalar(gain);
    backingCache.set(key, material);
  }
  return backingCache.get(key);
}

// Upright label of w × h m at (x, y, z) facing +z, turned by rotationY (see the header).
export function labelPanel(x, y, z, w, h, text, opts = {}, rotationY = 0, parent = world) {
  const back = opts.back ?? 'none';
  if (!['none', 'blank', 'double'].includes(back)) throw new Error('kit.labelPanel: unknown back mode ' + back);
  const kind = opts.kind ?? defaultKind(false);
  const material = label(text, w, h, { ...opts, kind });
  const bg = opts.bg === undefined ? '#efe9cb' : opts.bg;
  let object;
  if (back === 'none' || (back === 'blank' && !bg)) {
    object = panel(x, y, z, w, h, material, rotationY, parent);
  } else {
    object = new THREE.Group();
    object.position.set(x, y, z);
    object.rotation.y = rotationY;
    parent.add(object);
    panel(0, 0, 0, w, h, material, 0, object);
    if (back === 'double') panel(0, 0, 0, w, h, material, Math.PI, object);
    else panel(0, 0, -0.002, w, h, backingMaterial(bg, gainOf(kind)), Math.PI, object);
  }
  if (opts.dynamic) markDynamic(object);
  return object;
}

// Flat label of w × d m at (x, y, z) facing up, turned by rotationZ (see the header).
export function groundLabel(x, y, z, w, d, text, opts = {}, rotationZ = 0, parent = world) {
  const kind = opts.kind ?? defaultKind(true);
  const material = label(text, w, d, { bg: null, ppm: LABEL_PPM.ground, ...opts, kind });
  const p = groundPanel(x, y, z, w, d, material, rotationZ, parent);
  if (opts.dynamic) markDynamic(p);
  return p;
}

// Static merge --------------------------------------------------------------------
const BAKED = new Set(['toon', 'roofSheen', 'basic']);

// True when a markDynamic flag blocks o (flags on root and above count only without includeRoot).
function blockedByDynamic(o, root, includeRoot) {
  for (let p = o; p; p = p.parent) {
    if (p === root) return includeRoot ? false : isDynamic(root);
    if (p.userData.dynamic) return true;
  }
  return false;
}

// Vertex attributes a merged part keeps.
function attributesFor(material, family, lines) {
  if (lines) return ['position'];
  if (family === 'toon' || family === 'roofSheen') return ['position', 'normal'];
  if (family === 'basic') return ['position'];
  const names = ['position'];
  if (!material.isMeshBasicMaterial) names.push('normal');
  if (material.map || material.alphaMap) names.push('uv');
  return names;
}

// Root-local, non-indexed copy of o's geometry with only `names`, plus baked colour attributes.
function prepareGeometry(o, transform, names, family, lines) {
  const source = o.geometry;
  const g = new THREE.BufferGeometry();
  for (const name of names) {
    const attribute = source.getAttribute(name);
    if (attribute) {
      g.setAttribute(name, attribute.clone());
    } else if (name === 'uv') {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(source.getAttribute('position').count * 2), 2));
    }
  }
  if (source.index) g.setIndex(source.index.clone());
  if (names.includes('normal') && !g.getAttribute('normal')) g.computeVertexNormals();
  g.applyMatrix4(transform);
  const flat = g.index ? g.toNonIndexed() : g;
  if (!lines && transform.determinant() < 0) flipWinding(flat);
  if (BAKED.has(family)) {
    const n = flat.getAttribute('position').count;
    const { color: c, glow } = bakeOf(o.material);
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i += 3) {
      colors[i] = c.r;
      colors[i + 1] = c.g;
      colors[i + 2] = c.b;
    }
    flat.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    if (family !== 'basic') {
      flat.setAttribute('aGlow', new THREE.Float32BufferAttribute(new Float32Array(n).fill(glow), 1));
    }
  }
  return flat;
}

// Mirrored transforms reverse the triangle winding; swap two corners of every triangle back.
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

function survivingAncestor(o, removed) {
  let p = o.parent;
  while (p && removed.has(p)) p = p.parent;
  return p;
}

// Bakes the static parts under root into few draw calls (see the header).
export function mergeStatic(root, options) {
  const steps = mergeSteps(root, options);
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

// The same merge, pacing the boot between its steps (see BOOT PACING in the header).
export async function mergeStaticAsync(root, options) {
  const steps = mergeSteps(root, options);
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
    await pace();
  }
}

// The merge as a sequence of steps: it yields after collecting the parts, after preparing each part's
// geometry and after merging each group. The scene graph changes only in the last step.
function* mergeSteps(root, { includeRoot = false, fade = false } = {}) {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const groups = new Map();
  root.traverse((o) => {
    if (o === root || !(o.isMesh || o.isLineSegments)) return;
    if (o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh) return;
    if (blockedByDynamic(o, root, includeRoot) || o.userData.noMerge) return;
    const material = o.material;
    if (!material || Array.isArray(material)) return;
    const lines = !!o.isLineSegments;
    if (!lines && material.transparent && !material.userData.mergeable) return;
    if (Object.values(o.geometry.attributes).some((a) => a.isInterleavedBufferAttribute)) return;
    const family = lines ? null : familyOf(material);
    const id = BAKED.has(family) ? family : material.uuid;
    const key = [lines ? 'lines' : 'mesh', id, material.side, o.layers.mask, o.castShadow, o.receiveShadow, o.renderOrder, fade].join('|');
    if (!groups.has(key)) {
      groups.set(key, {
        lines,
        family: BAKED.has(family) ? family : null,
        material,
        names: attributesFor(material, family, lines),
        mask: o.layers.mask,
        castShadow: o.castShadow,
        receiveShadow: o.receiveShadow,
        renderOrder: o.renderOrder,
        parts: [],
        geometries: [],
      });
    }
    groups.get(key).parts.push(o);
  });
  yield;

  // Capture every root-local geometry before anything is removed.
  const transform = new THREE.Matrix4();
  for (const group of groups.values()) {
    for (const o of group.parts) {
      transform.multiplyMatrices(toRoot, o.matrixWorld);
      group.geometries.push(prepareGeometry(o, transform, group.names, group.family, group.lines));
      yield;
    }
  }

  const meshes = [];
  const materials = new Set();
  const removed = new Set();
  for (const group of groups.values()) {
    const merged = mergeGeometries(group.geometries, false);
    group.geometries.forEach((g) => g.dispose());
    if (!merged) {
      if (DEBUG) throw new Error(`kit.mergeStatic: merge failed for ${group.parts.length} parts (${group.material.type})`);
      stats.unmergedStatic += group.parts.length;
      continue;
    }
    let material = group.material;
    if (group.family) material = mergedMaterial(group.family, { side: group.material.side, fade });
    else if (fade) {
      material = group.material.clone();
      material.userData.fade = true;
    }
    const object = group.lines ? new THREE.LineSegments(merged, material) : new THREE.Mesh(merged, material);
    object.layers.mask = group.mask;
    object.castShadow = group.castShadow;
    object.receiveShadow = group.receiveShadow;
    object.renderOrder = group.renderOrder;
    object.userData.merged = { family: group.family, parts: group.parts.length };
    meshes.push(object);
    materials.add(material);
    group.parts.forEach((o) => removed.add(o));
    stats.mergedGroups++;
    yield;
  }

  // Swap the parts for the merged meshes, keeping non-merged children (lights, dynamic groups, …) of
  // merged parts in the scene.
  for (const object of meshes) root.add(object);
  for (const o of removed) {
    for (const child of [...o.children]) {
      if (!removed.has(child)) survivingAncestor(o, removed).attach(child);
    }
  }
  for (const o of removed) o.removeFromParent();
  return { meshes, materials: [...materials] };
}
