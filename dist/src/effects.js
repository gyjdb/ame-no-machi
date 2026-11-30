// effects.js — wet-night effects: road reflections, light pools, window spill, puddles, the LED halo,
// rain, ripples, canopy drips, window streaks, gutter glints and oden steam; and the graded output
// pass. Owner: WP-look. Contract: FINAL_SPEC §5 C-4; tasks LK-03 … LK-09; constants §2.8.
//
// EXPORTS
//   createGradedOutputPass() → GradedOutputPass, the composer's last pass: OutputPass (tone mapping
//       with renderer.toneMappingExposure, sRGB transfer) followed by a vignette (LOOK.vignette at the
//       corners) and a static +-.5/255 dither, display-referred. Nothing else (no split tone, no curve).
//       setAspect(a) sets the vignette aspect; render() also takes it from the read buffer, so a
//       missed resize can never stretch the vignette.
//   buildEffects(ctx, { steam, doors }) → { update(f), reflector, onResize(w, h, dpr), onQuality(q),
//       rain, rippleMesh, glow, puddles, lines, steam, stats }
//       glow: one additive mesh holding the light pools, the window spill, the LED halo and the
//       signal glows
//       steam: oden-well anchor { x, y, z } from buildInterior(); doors: { left, right } leaf groups
//       from buildShell() (their position.x drives the doorway term of the window spill).
//       onResize(w, h, dpr): CSS size and pixel ratio → reflection target size.
//       onQuality(q): q = ctx.quality (C-6) → reflection size, cadence and on/off, rain count:
//         q.tier                'high' | 'medium' | 'low' — the defaults in QUALITY
//         q.reflectionScale     reflection target = drawing buffer × this (absolute, e.g. .5 / .35 /
//                               .25); capped at the tier's scale
//         q.reflectionInterval  frames between mirror renders while the camera moves (1, 2, 4 …);
//                               never below the tier's
//         q.reflection          false: no road reflection at all (the mirror is hidden, never rendered)
//         q.rainCount           rain lines drawn; capped at the tier's count
//         Missing fields fall back to the tier, so { tier } alone is enough.
//       stats.reflectionRenders counts mirror renders (for the cadence acceptance checks).
//
// LAYERS AND ORDER. Every effect object is on layer FX (kit.LAYERS.FX) except the reflector, which is
// the road surface (BASE); the reflector camera sees BASE only, so nothing here is mirrored.
// Transparent draw order (renderOrder): reflector 1 → puddles 2 (glass 2 in shop.js) → glow (pools,
// spill, halo), ripples 3 → drips, pane droplets, gutter glints and steam 4 → rain 5.
// Additive surfaces (glow, ripples) do not depend on their order among themselves.
//
// Built last (after every model) because it consumes the shared RNG after them: puddles, rain,
// ripples and front-canopy drips, in that order. The side-canopy drips and the droplets on the
// fixed glass each have their own seeded stream.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { world, LAYERS, rand, range, smooth, markDynamic, seededRandom } from './kit.js';
import { L, onWalk, glslFloat, glslInside, glslInsideAny, insideXZ } from './layout.js';
import { LOOK } from './lighting.js';
import { SIGNAL } from './materials.js';

// The fill materials' depth bias (materials.js). Effect surfaces that lie within a centimetre or two
// of a fill (pools, puddles, the reflector, ripples) use it too, so their depth order against the
// fills stays what the geometry says.
const FILL_OFFSET = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };

// GLSL literals from number arrays.
const vec2 = (p) => `vec2(${p.map(glslFloat).join(', ')})`;
const vec3 = (p) => `vec3(${p.map(glslFloat).join(', ')})`;

const ORDER = Object.freeze({ reflector: 1, puddles: 2, glow: 3, ripples: 3, lines: 4, steam: 4, rain: 5 });

// Quality tiers (LK-04, LK-07). Reflection target = round(drawing buffer × scale), long side ≤ maxLong,
// short side ≥ REFLECTION_MIN_SHORT; while the camera moves the mirror re-renders every `moving`
// frames, when still every REFLECTION_STILL_INTERVAL frames. `rain` is the number of drawn lines.
// The quality object (C-6) can only lower these: see qualityOf().
const QUALITY = Object.freeze({
  high: { scale: 0.5, maxLong: 1024, moving: 1, rain: 1150 },
  medium: { scale: 0.35, maxLong: 640, moving: 2, rain: 900 },
  low: { scale: 0.35, maxLong: 640, moving: 2, rain: 600 },
});
const REFLECTION_MIN_SHORT = 256;
const REFLECTION_MIN_SCALE = 0.1;
const REFLECTION_STILL_INTERVAL = 30;

const tierOf = (q) => QUALITY[q?.tier] ?? QUALITY.high;

// Effective settings for a quality object: the tier's values, lowered by its optional fields.
function qualityOf(q) {
  const tier = tierOf(q);
  const scale = Number.isFinite(q?.reflectionScale)
    ? THREE.MathUtils.clamp(q.reflectionScale, REFLECTION_MIN_SCALE, tier.scale)
    : tier.scale;
  const moving = Number.isFinite(q?.reflectionInterval) ? Math.max(tier.moving, Math.round(q.reflectionInterval)) : tier.moving;
  const rain = Math.min(tier.rain, Number.isFinite(q?.rainCount) ? Math.max(0, Math.round(q.rainCount)) : Infinity);
  return { scale, maxLong: tier.maxLong, moving, rain, reflection: q?.reflection !== false };
}

// Graded output (LK-03) -------------------------------------------------------------------
// Inserted at the end of OutputShader's main(), after the tone mapping and colour-space blocks.
const GRADE_UNIFORMS = /* glsl */ `
		uniform float uAspect;
		uniform float uVignette;
		uniform float uDither;`;

const GRADE_MAIN = /* glsl */ `
			// graded output (effects.js): vignette, then a static dither of +-uDither
			vec2 gradeQ = ( vUv - 0.5 ) * vec2( uAspect, 1.0 );
			gl_FragColor.rgb *= mix( uVignette, 1.0, 1.0 - smoothstep( 0.28, 1.05, length( gradeQ ) ) );
			float gradeNoise = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
			gl_FragColor.rgb += ( gradeNoise - 0.5 ) * 2.0 * uDither;
		`;

class GradedOutputPass extends OutputPass {
  constructor() {
    super();
    this.uniforms.uAspect = { value: 1 };
    this.uniforms.uVignette = { value: LOOK.vignette };
    this.uniforms.uDither = { value: LOOK.dither };
    const source = this.material.fragmentShader;
    const end = source.lastIndexOf('}');
    this.material.fragmentShader = source
      .slice(0, end)
      .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse;' + GRADE_UNIFORMS)
      + GRADE_MAIN + source.slice(end);
    if (typeof window !== 'undefined') this.setAspect(window.innerWidth / window.innerHeight);
  }

  setAspect(aspect) {
    if (aspect > 0 && Number.isFinite(aspect)) this.uniforms.uAspect.value = aspect;
  }

  render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
    if (readBuffer.height > 0) this.setAspect(readBuffer.width / readBuffer.height);
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  }
}

export function createGradedOutputPass() {
  return new GradedOutputPass();
}

// Builds every effect (see the header).
export function buildEffects({ scene, renderer, quality }, { steam, doors } = {}) {
  const reflections = buildReflections(scene, renderer, quality);
  const glow = buildGlow(doors);
  const puddles = buildPuddles();
  const rain = buildRain(scene, quality);
  const ripples = buildRipples(scene);
  const lines = buildWaterLines();
  const wetGlass = buildWetGlass();
  const steamPuffs = buildSteam(steam);
  const parts = [reflections, glow, rain, ripples, lines, wetGlass, steamPuffs];
  return {
    reflector: reflections.reflector,
    rain: rain.rain,
    rippleMesh: ripples.rippleMesh,
    glow: glow.mesh,
    puddles,
    lines: lines.lines,
    steam: steamPuffs.steam,
    stats: reflections.stats,
    update(f) {
      for (const p of parts) p.update(f);
    },
    onResize(w, h, dpr) {
      reflections.resize(w, h, dpr);
    },
    onQuality(q) {
      reflections.setQuality(q);
      rain.setQuality(q);
    },
  };
}

// Puts an effect object on layer FX with its draw order; it never casts.
function fx(object, renderOrder) {
  object.layers.set(LAYERS.FX);
  object.renderOrder = renderOrder;
  object.castShadow = false;
  object.userData.noMerge = true;
  return object;
}

// Reflections (LK-04) ----------------------------------------------------------------------
// Real planar reflections on the wet asphalt, broken up by animated ripples and wet patches. The
// plane covers the plinth at WATER_Y; the shader discards the pavements (L.MASKS.reflectDiscard),
// fades towards grazing views (Fresnel) and to nothing at the plinth edge.
const REFLECTION_VERTEX = /* glsl */ `
  uniform mat4 textureMatrix;
  varying vec4 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = textureMatrix * vec4(position, 1.);
    vWorld = (modelMatrix * vec4(position, 1.)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;

const REFLECTION_EDGE = [6.45, 6.97];   // plinth-edge fade, max(|x|, |z|)
// Overall alpha on top of LK-04's formula. On the integrated build the brighter reflected shop put the
// street view's road band at 1.43× A's (LK-04 range .75–1.4×); the reflection is 62 % of that band.
const REFLECTION_ALPHA = 0.94;

const REFLECTION_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float uTime;
  varying vec4 vUv;
  varying vec3 vWorld;
  void main() {
    if (${glslInsideAny('vWorld', L.MASKS.reflectDiscard)}) discard;
    vec4 uv = vUv;
    float n = sin(vWorld.z * 72. + sin(vWorld.x * 11.) * 2. + uTime * 1.3) * .00085 + sin(vWorld.x * 19. + vWorld.z * 37. - uTime * .8) * .0005;
    uv.x += n * uv.w;
    uv.y += sin(vWorld.z * 44. + uTime) * .00028 * uv.w;
    vec3 reflection = texture2DProj(tDiffuse, uv).rgb;
    float patches = sin(vWorld.x * 1.93 + sin(vWorld.z * 2.13)) * cos(vWorld.z * 2.73 + vWorld.x * .39);
    float wet = smoothstep(-.35, .7, patches);
    float frag = .88 + .12 * sin(vWorld.z * 121. + sin(vWorld.x * 7.) + uTime * .6);
    vec3 V = normalize(cameraPosition - vWorld);
    float fres = .35 + .65 * pow(1. - clamp(V.y, 0., 1.), 2.5);
    float edge = 1. - smoothstep(${glslFloat(REFLECTION_EDGE[0])}, ${glslFloat(REFLECTION_EDGE[1])}, max(abs(vWorld.x), abs(vWorld.z)));
    float alpha = clamp((.20 + .62 * wet) * fres * frag, 0., .92) * edge * ${glslFloat(REFLECTION_ALPHA)};
    gl_FragColor = vec4(reflection, alpha);
  }
`;

// Reflection target size for a CSS size, pixel ratio and effective quality (qualityOf).
function reflectionSize(w, h, dpr, { scale, maxLong }) {
  let rw = Math.max(1, Math.round(w * dpr * scale));
  let rh = Math.max(1, Math.round(h * dpr * scale));
  const long = Math.max(rw, rh);
  if (long > maxLong) {
    rw = Math.round(rw * maxLong / long);
    rh = Math.round(rh * maxLong / long);
  }
  const short = Math.min(rw, rh);
  if (short < REFLECTION_MIN_SHORT) {
    rw = Math.round(rw * REFLECTION_MIN_SHORT / short);
    rh = Math.round(rh * REFLECTION_MIN_SHORT / short);
  }
  return [rw, rh];
}

function buildReflections(scene, renderer, quality) {
  const size = L.PLINTH.size - 0.06;
  const shader = {
    uniforms: { ...THREE.UniformsUtils.clone(Reflector.ReflectorShader.uniforms), uTime: { value: 0 } },
    vertexShader: REFLECTION_VERTEX,
    fragmentShader: REFLECTION_FRAGMENT,
  };
  const reflector = new Reflector(new THREE.PlaneGeometry(size, size), {
    textureWidth: 512,
    textureHeight: 512,
    clipBias: 0.002,
    shader,
    multisample: 0,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = L.DATUM.WATER_Y;
  reflector.material.transparent = true;
  reflector.material.depthWrite = false;
  Object.assign(reflector.material, FILL_OFFSET);
  reflector.renderOrder = ORDER.reflector;
  reflector.userData.noMerge = true;
  scene.add(reflector);

  // Render policy: always while time is frozen (?t); while the camera moves every `moving` frames
  // (high 1, medium and low 2, or q.reflectionInterval); the frame after invalidate('reflection');
  // once more when the camera stops after a skipped frame; otherwise every 30th frame. With
  // q.reflection === false the mirror is hidden, so it is neither drawn nor rendered.
  const renderMirror = reflector.onBeforeRender;
  const stats = { reflectionRenders: 0 };
  let settings = qualityOf(quality);
  reflector.visible = settings.reflection;
  let due = true;
  let lastFrame = -Infinity;
  let frame = 0;
  let stale = false;
  reflector.onBeforeRender = function (...args) {
    if (!due) return;
    due = false;
    lastFrame = frame;
    stale = false;
    stats.reflectionRenders++;
    renderMirror.apply(this, args);
  };

  const view = { w: 0, h: 0, dpr: 1 };
  function resize(w, h, dpr) {
    view.w = w;
    view.h = h;
    view.dpr = dpr;
    const [rw, rh] = reflectionSize(w, h, dpr, settings);
    const target = reflector.getRenderTarget();
    if (target.width !== rw || target.height !== rh) {
      target.setSize(rw, rh);
      due = true;
    }
  }
  const css = renderer.getSize(new THREE.Vector2());
  resize(css.x, css.y, renderer.getPixelRatio());

  return {
    reflector,
    stats,
    resize,
    setQuality(q) {
      const wasOn = settings.reflection;
      settings = qualityOf(q);
      reflector.visible = settings.reflection;
      if (settings.reflection && !wasOn) due = true;
      resize(view.w, view.h, view.dpr);
    },
    update(f) {
      frame = f.frame;
      reflector.material.uniforms.uTime.value = f.t;
      const since = f.frame - lastFrame;
      const invalidated = f.invalidated?.has('reflection') ?? false;
      const movingDue = f.cameraMoved && since >= settings.moving;
      if (f.cameraMoved && !movingDue) stale = true;
      const settle = !f.cameraMoved && stale;
      due = due || f.frozen || invalidated || movingDue || settle || since >= REFLECTION_STILL_INTERVAL;
    },
  };
}

// Glow decals (LK-05, LK-06, LK-09) --------------------------------------------------------------
// The additive light that the lamps and windows throw on the scene, in one mesh and one draw (FX
// layer, renderOrder 3, one shader program): the light pools, the window spill, the LED halo and the
// signal lamps' glows. Every vertex carries its kind, colour and opacity; the fragment shader draws that
// kind's falloff. The signal glows are kinds 4 + lamp (4 green, 5 amber, 6 red).
const D = L.DATUM;
const GLOW_KIND = Object.freeze({ pool: 0, spillFront: 1, spillSide: 2, halo: 3, signal: 4 });

// Light pools (LK-05): soft ellipses where the lamps light the ground, with A's radial falloff in each
// plane's uv. y on the road is ROAD_FX_Y, on the pavement WALK_FX_Y. The back-door pool has a vertical
// twin on the wall (facing −z), 5 mm off the wall face so it lies behind every prop on the wall (door,
// crates, meter, lamp, canopy, downpipe), trimmed at the shop's corner (clipX1) so none of it hangs in
// the air; the trim keeps the falloff of the full 2.6 m plane.
const LED_POOL = L.LED_LAMP.pool;
const POOLS = Object.freeze([
  { x: -1.0, z: 2.5, w: 7.8, d: 3.5, color: '#b5caa0', opacity: 0.16, y: D.ROAD_FX_Y },     // front road, wide
  { x: -0.2, z: 3.3, w: 3.8, d: 3.5, color: '#e1bc82', opacity: 0.16, y: D.ROAD_FX_Y },     // front road, warm
  { x: 0.3, z: 1.35, w: 4.3, d: 1.18, color: '#eac385', opacity: 0.20, y: D.WALK_FX_Y },    // entrance sidewalk
  { x: L.LIGHTS.vending[0], z: 1.15, w: 1.9, d: 1.58, color: '#84d7d1', opacity: 0.22, y: D.WALK_FX_Y },  // vending sidewalk
  { x: L.LIGHTS.vending[0], z: 2.9, w: 2.2, d: 1.6, color: '#84d7d1', opacity: 0.14, y: D.ROAD_FX_Y },    // vending road spill
  { x: LED_POOL[0], z: LED_POOL[1], w: 3.2, d: 3.4, color: '#ebb26f', opacity: 0.22, y: D.ROAD_FX_Y },     // LED crossing
  { x: 3.25, z: -0.85, w: 0.6, d: 1.6, color: '#ebb26f', opacity: 0.12, y: D.WALK_FX_Y },   // LED near landing (x 2.95–3.55)
  { x: L.BACK_DOOR.x, z: -5.75, w: 2.8, d: 2.2, color: '#ffd9a8', opacity: 0.34, y: D.WALK_FX_Y },        // back-door ground
  { x: L.BACK_DOOR.x, z: L.SHOP.z0 - 0.005, w: 2.6, d: 2.4, color: '#ffd9a8', opacity: 0.30, y: 1.75, wall: true, clipX1: L.SHOP.x1 },  // back-door wall, faces −z
]);

// Window spill (LK-06): the interior's light falls through the glazing onto the wet pavement, one decal
// per facade. Along the facade the light passes the windows between the mullions (soft dark bars),
// the open doorway at ×1.0, the door leaves' glass at ×.82 (stiles darker) and fixed glass at ×.78; the
// shadow of the bar across the glass lands at d .50–.62 (×.55): the handrail on the fixed bays, the
// leaves' kick bar in the doorway (so it goes when the doors open). d = distance from the glass;
// penumbra .02 + .06 d; falloff 1 / (1 + d²), ramped in over the first 8 cm (the windows' bottom rail),
// except in the open doorway, where nothing stands at the glass line and the light starts there. In
// the doorway the threshold and the entrance mat (L.SHOP.threshold, L.SHOP.mat) cover the pavement, so
// the front decal continues on their tops from the glass line (doorwayLift above each, clear of the
// door guide's ridges). The side decal leaves out the curb-ramp notch (L.WALK.notch), where the pavement
// slopes down to the road, so it never floats over the ramp. An additive decal adds the same light
// whatever the surface, so on the dark mat it is scaled by `matAlbedo` (the mat's albedo against the
// pavers' is .078 / .194 = .40; INT-4 lets the wet mat catch a little more, .50).
const SPILL = Object.freeze({
  color: '#f6e7d0',
  openDoorColor: '#ffdaa5',
  opacity: 0.26,             // §2.8 (WP-look .22; INT-4 back to .26 with the canopy spot at 5.0: sidewalk probe .30)
  y: L.DATUM.WALK_FX_Y - 0.001,   // 1 mm under the light pools
  doorwayLift: 0.007,
  matAlbedo: 0.50,
  postHalfWidth: 0.05,
  fixedGlass: 0.78,
  leafGlass: 0.82,
  stileShadow: 0.45,
  rail: { d0: 0.50, d1: 0.62, k: 0.55 },
  front: { x0: -4.90, x1: L.SHOP.x1, z0: 0.80, z1: L.WALK.frontEdgeZ },
  side: { x0: 2.92, x1: L.WALK.rightEdgeX, z0: -3.64, z1: L.SHOP.mullionsZ[2] },
});

// LED halo (LK-09): the glare of the sodium lens, a camera-facing quad with the sprite's radial glow
// (alpha .85 at the centre, .3 at a fifth of the radius, 0 at the rim), depth-tested. The lens faces the
// road, so the glare shows only while the lens can be seen: full with the camera below the lens plane,
// gone once the camera looks down on the head. `fade` is the smoothstep range of the sine of the
// camera's elevation above the lens (about −6° → +5°). From the hero, back, left and right views the
// head is seen from above and shows no glow; from the street, the crossing and the bike it glows.
const HALO = Object.freeze({ color: '#ffdcae', size: 0.8, opacity: 0.16, fade: [-0.10, 0.08] });

// Signal glow (deviation from §2.8 "LED halo only"). Any lens bright enough to bloom fully tone-maps to
// a near-white core, more so in a close-up where its own bloom lands on it (green L* 95 C 25 at
// luminance 2.0; a blooming red has chroma 10, §2.10.4 needs 30). So the lenses stay saturated
// (materials.SIGNAL.lamps: green and amber at luminance 1.6, just blooming; red capped at .36, never
// blooming) and each lit lamp gets a glow of its own, a camera-facing quad on its lens on the vehicle
// lantern (L.SIGNAL: lenses at lensX0 + i · lensStep, i = 0 green, 1 amber, 2 red): a soft disc that
// rises over `ring` (fractions of the quad's half size; the lens radius is .34) and fades smoothly to
// nothing at `fade` (about 2.4 lens radii), so the half of a lens that its visor hides still glows, as
// bloom would. It shows only from in front of the lantern (`facing`: smoothstep of the view
// direction's z, the lens's normal) and not from high above (`above`: the visors hide the lenses from
// steep views, so the glow fades out as the camera rises from 30° to 49° over the lens; the hero sits
// at 20°, the top view at 65°). Each glow follows its lens: on while that lamp's colour is lit
// (`litLum`: smoothstep of its HDR luminance; inactive .03–.07, active .36–1.6), so it shares the
// signal's cycle exactly. `opacity` per lamp (green, amber, red).
const SIGNAL_GLOW = Object.freeze({
  size: 0.62, opacity: Object.freeze([0.30, 0.30, 0.35]), ring: [0.12, 0.40], fade: [0.38, 0.82], facing: [-0.05, 0.35], litLum: [0.12, 0.30],
  lensFront: 0.016,   // the billboard sits just in front of the lens face (lens centre at L.SIGNAL.lensZ)
  pull: 0.30,         // m towards the camera (keeps its screen footprint; clears the lantern face and visors)
  above: [0.50, 0.75], // sine of the camera's elevation over the lens: the visors hide the lenses from high above
});

// Windows between consecutive posts, inset by the post half-width: [[u0, u1, door?], …].
function spillWindows(posts, doorCentre) {
  const out = [];
  for (let i = 0; i + 1 < posts.length; i++) {
    const u0 = posts[i] + SPILL.postHalfWidth;
    const u1 = posts[i + 1] - SPILL.postHalfWidth;
    const door = doorCentre !== null && doorCentre > u0 && doorCentre < u1;
    out.push([u0, u1, door]);
  }
  return out;
}

// GLSL sum of window bands along u with penumbra s: fixed glass × fixedGlass, the door gap × 1.
function spillWindowTerm(windows) {
  return windows.map(([u0, u1, door]) => {
    const k = door ? '1.' : glslFloat(SPILL.fixedGlass);
    return `${k} * band(u, ${glslFloat(u0)}, ${glslFloat(u1)}, s)`;
  }).join(' + ');
}

const GLOW_VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute float aOpacity;
  attribute float aKind;
  attribute vec2 aCorner;
  uniform vec3 uSignal;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vOpacity;
  varying float vKind;
  varying vec3 vW;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.);
    vec4 mv = viewMatrix * w;
    float opacity = aOpacity;
    if (aKind > 3.5) {
      // signal glow (kind 4 + lamp): a camera-facing quad on the lens, lit with the lamp, seen from the front only
      mv.xy += aCorner;
      vec3 toCamera = normalize(cameraPosition - w.xyz);
      float lit = aKind < 4.5 ? uSignal.x : (aKind < 5.5 ? uSignal.y : uSignal.z);
      opacity *= lit * smoothstep(${glslFloat(SIGNAL_GLOW.facing[0])}, ${glslFloat(SIGNAL_GLOW.facing[1])}, toCamera.z)
        * (1. - smoothstep(${glslFloat(SIGNAL_GLOW.above[0])}, ${glslFloat(SIGNAL_GLOW.above[1])}, toCamera.y));
      // Pulled towards the camera along the view ray (same screen footprint), so the tilted quad never
      // cuts into the lantern face behind it.
      mv.xyz *= max(1. - ${glslFloat(SIGNAL_GLOW.pull)} / max(length(mv.xyz), 1e-3), .5);
    } else if (aKind > 2.5) {
      // halo: a camera-facing quad around its centre, faded by the camera's elevation above the lens
      mv.xy += aCorner;
      vec3 toCamera = cameraPosition - ${vec3(L.LED_LAMP.lens)};
      opacity *= 1. - smoothstep(${glslFloat(HALO.fade[0])}, ${glslFloat(HALO.fade[1])}, toCamera.y / max(length(toCamera), 1e-4));
    }
    vUv = uv;
    vColor = aColor;
    vOpacity = opacity;
    vKind = aKind;
    vW = w.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

function glowFragment() {
  const { door, glazeZ, glazeX, mullionsX, mullionsZ } = L.SHOP;
  const half = door.leafW / 2;
  const stile = door.stile / 2;
  const front = spillWindows(mullionsX, door.centreX);
  const [doorU0, doorU1] = front.find(([, , isDoor]) => isDoor);
  const frontWindows = spillWindowTerm(front);
  const sideWindows = spillWindowTerm(spillWindows(mullionsZ, null));
  return /* glsl */ `
  uniform vec2 uDoor;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vOpacity;
  varying float vKind;
  varying vec3 vW;
  float band(float v, float a, float b, float s) { return smoothstep(a - s, a + s, v) * (1. - smoothstep(b - s, b + s, v)); }
  float bar(float v, float c, float hw, float s) { return smoothstep(hw, hw + s, abs(v - c)); }
  // Window spill at world point w in front of the front (or side) glazing.
  float spill(vec3 w, bool front, out float gap) {
    float u = front ? w.x : w.z;
    float d = front ? w.z - ${glslFloat(glazeZ)} : w.x - ${glslFloat(glazeX)};
    float s = .02 + .06 * max(d, 0.);
    float m;
    gap = 0.;
    float rail = band(d, ${glslFloat(SPILL.rail.d0)}, ${glslFloat(SPILL.rail.d1)}, s);
    if (front) {
      m = ${frontWindows};
      float leaves = 0.;
      for (int i = 0; i < 2; i++) {
        float c = i == 0 ? uDoor.x : uDoor.y;
        float leaf = band(u, c - ${glslFloat(half)}, c + ${glslFloat(half)}, s);
        m *= mix(${glslFloat(SPILL.stileShadow)}, 1., bar(u, c - ${glslFloat(half)}, ${glslFloat(stile)}, s) * bar(u, c + ${glslFloat(half)}, ${glslFloat(stile)}, s));
        m *= 1. - ${glslFloat(1 - SPILL.leafGlass)} * leaf;
        leaves = max(leaves, leaf);
      }
      // In the doorway the bar's shadow is the leaves' kick bar: only where a leaf is.
      float doorway = band(u, ${glslFloat(doorU0)}, ${glslFloat(doorU1)}, s);
      rail *= mix(1., leaves, doorway);
      // The open doorway (no leaf in the way) has no bottom rail either: its light starts at the glass line.
      gap = doorway * (1. - leaves);
    } else {
      m = ${sideWindows};
    }
    m *= mix(1., ${glslFloat(SPILL.rail.k)}, rail);
    return m * mix(smoothstep(0., .08, d), 1., gap) / (1. + d * d);
  }
  void main() {
    float a;
    vec3 tint = vColor;
    if (vKind < .5) {
      vec2 p = vUv * 2. - 1.;
      a = exp(-dot(p, p) * 3.9) * (1. - smoothstep(.6, 1., length(p)));
    } else if (vKind < 2.5) {
      float gap;
      a = spill(vW, vKind < 1.5, gap);
      // The leaves reveal a warmer strip across the threshold as they part.
      tint = mix(tint, ${vec3(new THREE.Color(SPILL.openDoorColor).toArray())} * 1.25, gap);
    } else if (vKind < 3.5) {
      float r = length(vUv * 2. - 1.);
      a = r < .2 ? mix(.85, .3, r * 5.) : mix(.3, 0., min((r - .2) * 1.25, 1.));
    } else {
      float r = length(vUv * 2. - 1.);
      float f = 1. - smoothstep(${glslFloat(SIGNAL_GLOW.fade[0])}, ${glslFloat(SIGNAL_GLOW.fade[1])}, r);
      a = smoothstep(${glslFloat(SIGNAL_GLOW.ring[0])}, ${glslFloat(SIGNAL_GLOW.ring[1])}, r) * f * f;
    }
    gl_FragColor = vec4(tint, a * vOpacity);
  }
`;
}

// Quads of the glow mesh: { p: 4 corners, uv: 4, corner?: 4 view-space offsets, kind, color, opacity }.
// Ground quads face +y, the wall quad −z (counter-clockwise from the front).
function poolQuad(pool) {
  const x0 = pool.x - pool.w / 2;
  const cx0 = x0;
  const cx1 = Math.min(pool.x + pool.w / 2, pool.clipX1 ?? Infinity);
  const u = (x) => (x - x0) / pool.w;
  const quad = { kind: GLOW_KIND.pool, color: pool.color, opacity: pool.opacity };
  if (pool.wall) {
    const y0 = pool.y - pool.d / 2;
    const y1 = pool.y + pool.d / 2;
    quad.p = [[cx1, y0, pool.z], [cx0, y0, pool.z], [cx0, y1, pool.z], [cx1, y1, pool.z]];
    quad.uv = [[u(cx1), 0], [u(cx0), 0], [u(cx0), 1], [u(cx1), 1]];
  } else {
    const z0 = pool.z - pool.d / 2;
    const z1 = pool.z + pool.d / 2;
    quad.p = [[cx0, pool.y, z1], [cx1, pool.y, z1], [cx1, pool.y, z0], [cx0, pool.y, z0]];
    quad.uv = [[u(cx0), 1], [u(cx1), 1], [u(cx1), 0], [u(cx0), 0]];
  }
  return quad;
}

function spillQuad({ x0, x1, z0, z1, y = SPILL.y, k = 1 }, kind) {
  return {
    kind, color: SPILL.color, opacity: SPILL.opacity * k,
    p: [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]],
    uv: [[0, 0], [0, 0], [0, 0], [0, 0]],
  };
}

// The front decal's doorway part on the tops of the threshold (from the decal's glass-side edge) and
// of the entrance mat in front of it, which cover the pavement decal there.
function spillDoorwayRects() {
  const { threshold: t, mat: m } = L.SHOP;
  return [
    { x0: t.x0, x1: t.x1, z0: Math.max(t.z0, L.SHOP.glazeZ), z1: t.z1, y: t.top + SPILL.doorwayLift },
    { x0: m.x0, x1: m.x1, z0: t.z1, z1: m.z1, y: m.top + SPILL.doorwayLift, k: SPILL.matAlbedo },
  ];
}

// The side decal without the ramp notch (x ≥ notch.x0 between notch.z0 and notch.z1).
function spillSideRects() {
  const { x0, x1, z0, z1 } = SPILL.side;
  const notch = L.WALK.notch;
  return [{ x0, x1, z0, z1: notch.z0 }, { x0, x1: notch.x0, z0: notch.z0, z1: notch.z1 }, { x0, x1, z0: notch.z1, z1 }];
}

// Camera-facing quad of `size` around centre c (the offsets are applied in view space).
function billboardQuad(c, size, kind, color, opacity) {
  const h = size / 2;
  return {
    kind, color, opacity,
    p: [c, c, c, c],
    uv: [[0, 0], [1, 0], [1, 1], [0, 1]],
    corner: [[-h, -h], [h, -h], [h, h], [-h, h]],
  };
}

// Centre of vehicle lens i (L.SIGNAL: lenses at lensX0 + i · lensStep; 0 green, 1 amber, 2 red).
const lensCentre = (i) => [L.SIGNAL.lensX0 + i * L.SIGNAL.lensStep, L.SIGNAL.lantern[1], L.SIGNAL.lensZ];

// The mesh of vehicle lens i (an emitter() material on a markDynamic mesh, built by street.js before
// the effects), or null when there is none at that place.
function findLens(i) {
  const centre = new THREE.Vector3(...lensCentre(i));
  const p = new THREE.Vector3();
  let found = null;
  world.traverse((o) => {
    if (found || !o.isMesh || !o.material?.userData?.emitter) return;
    if (o.getWorldPosition(p).distanceTo(centre) < 0.05) found = o;
  });
  return found;
}

function glowGeometry(quads) {
  const n = quads.length * 4;
  const attributes = {
    position: new Float32Array(n * 3), uv: new Float32Array(n * 2), aColor: new Float32Array(n * 3),
    aOpacity: new Float32Array(n), aKind: new Float32Array(n), aCorner: new Float32Array(n * 2),
  };
  const index = [];
  const color = new THREE.Color();
  quads.forEach((q, k) => {
    color.set(q.color);
    for (let i = 0; i < 4; i++) {
      const v = k * 4 + i;
      attributes.position.set(q.p[i], v * 3);
      attributes.uv.set(q.uv[i], v * 2);
      color.toArray(attributes.aColor, v * 3);
      attributes.aOpacity[v] = q.opacity;
      attributes.aKind[v] = q.kind;
      attributes.aCorner.set(q.corner ? q.corner[i] : [0, 0], v * 2);
    }
    index.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(attributes.position, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(attributes.uv, 2));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(attributes.aColor, 3));
  geometry.setAttribute('aOpacity', new THREE.BufferAttribute(attributes.aOpacity, 1));
  geometry.setAttribute('aKind', new THREE.BufferAttribute(attributes.aKind, 1));
  geometry.setAttribute('aCorner', new THREE.BufferAttribute(attributes.aCorner, 2));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

function buildGlow(doors) {
  const lenses = SIGNAL.bases.map((_, i) => findLens(i));
  const signalQuads = SIGNAL.bases.map((base, i) => {
    const [x, y, z] = lensCentre(i);
    return billboardQuad([x, y, z + SIGNAL_GLOW.lensFront], SIGNAL_GLOW.size, GLOW_KIND.signal + i, base, SIGNAL_GLOW.opacity[i]);
  });
  const quads = [
    ...POOLS.map(poolQuad),
    spillQuad(SPILL.front, GLOW_KIND.spillFront),
    ...spillDoorwayRects().map((r) => spillQuad(r, GLOW_KIND.spillFront)),
    ...spillSideRects().map((r) => spillQuad(r, GLOW_KIND.spillSide)),
    billboardQuad(L.LED_LAMP.halo, HALO.size, GLOW_KIND.halo, HALO.color, HALO.opacity),
    ...signalQuads,
  ];
  const [left, right] = L.SHOP.door.closedX;
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uDoor: { value: new THREE.Vector2(left, right) }, uSignal: { value: new THREE.Vector3() } },
    vertexShader: GLOW_VERTEX,
    fragmentShader: glowFragment(),
    ...FILL_OFFSET,
  });
  // markDynamic: the doorway term (uDoor) and the signal glow (uSignal) change per frame, so the mesh
  // stays out of every merge.
  const mesh = fx(markDynamic(new THREE.Mesh(glowGeometry(quads), material)), ORDER.glow);
  mesh.name = 'glowDecals';
  world.add(mesh);
  const lit = [0, 0, 0];
  return {
    mesh,
    update() {
      // The doorway term follows the sliding leaves (doors contract: position.x = leaf centre).
      if (doors?.left && doors?.right) material.uniforms.uDoor.value.set(doors.left.position.x, doors.right.position.x);
      // Each signal glow follows its lamp, which street.js sets earlier in the same frame (no lens, no glow).
      lenses.forEach((lens, i) => {
        const c = lens?.material.color;
        lit[i] = c ? smooth(SIGNAL_GLOW.litLum[0], SIGNAL_GLOW.litLum[1], 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) : 0;
      });
      material.uniforms.uSignal.value.fromArray(lit);
    },
  };
}

// Puddles (LK-08) -----------------------------------------------------------------------------
// Irregular puddle films on the front road (shared RNG, same draws as ever), merged into one mesh.
const PUDDLE = Object.freeze({ count: 20, color: '#95bed1', opacity: 0.046, limit: 6.92 });

function buildPuddles() {
  const geometries = [];
  for (let i = 0; i < PUDDLE.count; i++) {
    const x = range(-6.7, 6.5);
    const z = range(2.55, 6.6);
    const sx = range(0.25, 1.25);
    const sz = range(0.14, 0.40);
    if (x + sx > PUDDLE.limit || x - sx < -PUDDLE.limit || z + sz > PUDDLE.limit) continue;
    const shape = new THREE.Shape();
    for (let j = 0; j <= 20; j++) {
      const a = j * Math.PI * 2 / 20;
      const r = 1 + 0.12 * Math.sin(j * 2.7 + i);
      if (j === 0) shape.moveTo(Math.cos(a) * sx * r, Math.sin(a) * sz * r);
      else shape.lineTo(Math.cos(a) * sx * r, Math.sin(a) * sz * r);
    }
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(-Math.PI / 2);
    g.translate(x, L.DATUM.PUDDLE_Y, z);
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    geometries.push(g);
  }
  const material = new THREE.MeshBasicMaterial({
    color: PUDDLE.color,
    transparent: true,
    opacity: PUDDLE.opacity,
    depthWrite: false,
    ...FILL_OFFSET,
  });
  const mesh = fx(new THREE.Mesh(mergeGeometries(geometries), material), ORDER.puddles);
  geometries.forEach((g) => g.dispose());
  world.add(mesh);
  return mesh;
}

// Rain (LK-07) --------------------------------------------------------------------------------------
// GPU-driven rain: starts and ends share the same wrap, preventing long streaks. Each drop is a
// two-vertex line; aEnd marks the tail vertex. Drops vanish inside the shop, canopies and the back
// door canopy (L.MASKS.rainOcclusion). They catch the light they cross: warm white near the shop
// front, amber under the LED head, mint by the vending pair; elsewhere they fade to a cool .40.
// The shop term (§2.8's cylinder around the entrance) fades out between 3.4 and 6 m: drops high above
// the shop are seen against the sky and are not lit by the windows (street view ratio ≥ 1.5).
// INT-4: the warm interior makes the glazing behind the drops brighter, and a drop in front of a bright
// window adds little; the shop term is stronger (alpha 1.8, §2.8 1.1) and a touch brighter (warm white
// 1.0/.96/.88, was .93/.90/.82), so the drops by the windows still read (street ratio 1.63).
const RAIN = Object.freeze({
  count: 1150,
  reducedMotionSpeed: 0.6,
  store: { xz: [-1.0, 1.6], k: 0.42, alpha: 1.8, fadeY: [3.4, 6.0], color: [1.0, 0.96, 0.88] },   // fadeY: above the canopy the shop light thins out
  lamp: { p: [L.LIGHTS.led[0], 4.4, L.LIGHTS.led[2]], k: 0.5, alpha: 1.6 },
  vend: { p: [L.LIGHTS.vending[0], 1.3, 0.9], k: 0.9, alpha: 0.8 },
  base: 0.40,
  maxGain: 1.8,
});

const RAIN_VERTEX = /* glsl */ `
  attribute float aSeed;
  attribute float aEnd;
  uniform float uTime;
  uniform float uSpeed;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec3 p = position;
    float y = mod(position.y - uTime * uSpeed * (4.8 + aSeed * 3.), 8.5);
    p.y = y - aEnd * (.10 + aSeed * .14);
    p.x += aEnd * .024 + sin(uTime * .5 + aSeed * 30.) * .016;
    vAlpha = (.12 + aSeed * .25) * (1. - aEnd * .65) * smoothstep(.10, .40, y) * (1. - smoothstep(7.6, 8.5, y));
    ${L.MASKS.rainOcclusion.map((box) => `if (${glslInside('p', box)}) vAlpha = 0.;`).join('\n    ')}
    float store = exp(-${glslFloat(RAIN.store.k)} * length(p.xz - ${vec2(RAIN.store.xz)})) * (1. - smoothstep(${glslFloat(RAIN.store.fadeY[0])}, ${glslFloat(RAIN.store.fadeY[1])}, p.y));
    float lamp = exp(-${glslFloat(RAIN.lamp.k)} * length(p - ${vec3(RAIN.lamp.p)}));
    float vend = exp(-${glslFloat(RAIN.vend.k)} * length(p - ${vec3(RAIN.vend.p)}));
    vAlpha *= clamp(${glslFloat(RAIN.base)} + ${glslFloat(RAIN.store.alpha)} * store + ${glslFloat(RAIN.lamp.alpha)} * lamp + ${glslFloat(RAIN.vend.alpha)} * vend, 0., ${glslFloat(RAIN.maxGain)});
    vColor = mix(vec3(.42, .56, .78), ${vec3(RAIN.store.color)}, store);
    vColor = mix(vColor, vec3(1., .80, .55), clamp(1.3 * lamp, 0., 1.));
    vColor = mix(vColor, vec3(.60, .95, .86), clamp(vend, 0., 1.));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
  }
`;

const RAIN_FRAGMENT = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    gl_FragColor = vec4(vColor, vAlpha);
  }
`;

function buildRain(scene, quality) {
  const rainPos = new Float32Array(RAIN.count * 6);
  const rainSeed = new Float32Array(RAIN.count * 2);
  const rainEnd = new Float32Array(RAIN.count * 2);
  for (let i = 0; i < RAIN.count; i++) {
    const x = range(-6.84, 6.84);
    const y = range(0, 8.5);
    const z = range(-6.84, 6.84);
    const s = rand();
    for (let end = 0; end < 2; end++) {
      rainPos.set([x, y, z], i * 6 + end * 3);
      rainSeed[i * 2 + end] = s;
      rainEnd[i * 2 + end] = end;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(rainSeed, 1));
  geometry.setAttribute('aEnd', new THREE.BufferAttribute(rainEnd, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uSpeed: { value: 1 } },
    vertexShader: RAIN_VERTEX,
    fragmentShader: RAIN_FRAGMENT,
  });
  const rain = fx(new THREE.LineSegments(geometry, material), ORDER.rain);
  rain.frustumCulled = false;
  scene.add(rain);

  function setQuality(q) {
    geometry.setDrawRange(0, Math.min(qualityOf(q).rain, RAIN.count) * 2);
  }
  setQuality(quality);

  return {
    rain,
    setQuality,
    update({ t, reducedMotion }) {
      material.uniforms.uTime.value = t;
      material.uniforms.uSpeed.value = reducedMotion ? RAIN.reducedMotionSpeed : 1;
    },
  };
}

// Ripples (LK-08) -------------------------------------------------------------------------------
// Rings spread and dissolve on the road and the open pavement, two per spot. A spot lies outside
// L.MASKS.rippleExclusion, at ROAD_RIPPLE_Y on the road or WALK_RIPPLE_Y on the pavement. Its largest
// ring stays on the plinth, and a pavement spot's ring stays on the pavement, so no ring hangs over a
// curb face, the ramp or the plinth edge. (A road ring may run under a curb; the curb hides that part.)
const RIPPLE = Object.freeze({ count: 78, opacity: 0.18, color: '#b0d4dd', maxRadius: 0.45, plinth: 6.95, reducedMotionSpeed: 0.7 });

// True when the circle of radius r around (x, z) stays on the plinth and, for a pavement spot, on the
// pavement (8 points on the circle).
function rippleFits(x, z, r) {
  const walk = onWalk(x, z);
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4;
    const px = x + Math.cos(a) * r;
    const pz = z + Math.sin(a) * r;
    if (Math.abs(px) > RIPPLE.plinth || Math.abs(pz) > RIPPLE.plinth) return false;
    if (walk && !onWalk(px, pz)) return false;
  }
  return true;
}

function buildRipples(scene) {
  const ringGeo = new THREE.RingGeometry(0.86, 1, 36);
  ringGeo.rotateX(-Math.PI / 2);
  const rippleMat = new THREE.MeshBasicMaterial({
    color: RIPPLE.color,
    transparent: true,
    opacity: RIPPLE.opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    ...FILL_OFFSET,
  });
  const rippleMesh = fx(new THREE.InstancedMesh(ringGeo, rippleMat, RIPPLE.count * 2), ORDER.ripples);
  rippleMesh.frustumCulled = false;
  scene.add(rippleMesh);
  const excluded = (x, z) => L.MASKS.rippleExclusion.some((region) => insideXZ(region, x, z));
  const rippleData = [];
  for (let i = 0; i < RIPPLE.count; i++) {
    let x;
    let z;
    do {
      x = range(-6.65, 6.65);
      z = range(-6.65, 6.65);
    } while (excluded(x, z) || !rippleFits(x, z, RIPPLE.maxRadius));
    const y = onWalk(x, z) ? L.DATUM.WALK_RIPPLE_Y : L.DATUM.ROAD_RIPPLE_Y;
    rippleData.push({ x, z, y, speed: range(0.42, 0.85), phase: rand(), radius: range(0.16, 0.43) });
  }

  const dummy = new THREE.Object3D();
  const rippleColor = new THREE.Color();
  return {
    rippleMesh,
    update({ t, reducedMotion }) {
      const time = t * (reducedMotion ? RIPPLE.reducedMotionSpeed : 1);
      rippleData.forEach((r, i) => {
        const phase = (time * r.speed + r.phase) % 1;
        for (let ring = 0; ring < 2; ring++) {
          const p = (phase + ring * 0.22) % 1;
          const radius = 0.016 + p * r.radius;
          dummy.position.set(r.x, r.y + ring * 0.0005, r.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(radius, 1, radius);
          dummy.updateMatrix();
          rippleMesh.setMatrixAt(i * 2 + ring, dummy.matrix);
          rippleColor.setScalar((1 - p) * smooth(0, 0.09, p));
          rippleMesh.setColorAt(i * 2 + ring, rippleColor);
        }
      });
      rippleMesh.instanceMatrix.needsUpdate = true;
      if (rippleMesh.instanceColor) rippleMesh.instanceColor.needsUpdate = true;
    },
  };
}

// Water lines (LK-08): canopy drips and gutter glints share one LineSegments draw.
//   Drips fall from the canopy lips: the front line at z dripFrontZ (x −4.87…3.33, every .33; shared
//   RNG), the right line at x dripRightX (z −3.5….6, every .36; own stream).
//   Glints follow the gutters (L.MASKS.gutters) towards the grates at WATER_Y + .003, evenly spaced: a
//   gutter gets round(length / spacing) of them (front 2.05 m → 10, side 1.42 m → 11), so none wraps
//   onto another and the density stays as designed.
const WATER_LINES = Object.freeze({
  drip: { color: '#c6ded7', opacity: 0.40, length: 0.065, fall: 3.06 },
  dripFront: { x0: -4.87, x1: 3.33, step: 0.33 },
  dripRight: { z0: -3.5, z1: 0.6, step: 0.36, seed: 41017 },
  glint: { color: '#9ab6bd', opacity: 0.23, length: 0.048, speeds: [0.31, 0.23], spacing: [0.208, 0.131], wobble: [0.009, 0.008] },
});

function buildWaterLines() {
  const W = WATER_LINES;
  const { CANOPY, MASKS, DATUM } = L;

  // Drips: front line (shared RNG, as before), then the right-canopy line (own stream).
  const drips = [];
  for (let x = W.dripFront.x0; x <= W.dripFront.x1 + 1e-9; x += W.dripFront.step) {
    drips.push({ x, z: CANOPY.dripFrontZ, s: rand(), speed: range(0.60, 1.1) });
  }
  const dripRandom = seededRandom(W.dripRight.seed);
  for (let z = W.dripRight.z0; z <= W.dripRight.z1 + 1e-9; z += W.dripRight.step) {
    drips.push({ x: CANOPY.dripRightX, z, s: dripRandom(), speed: 0.60 + 0.5 * dripRandom() });
  }

  // Gutter glints along each gutter, flowing from `from` to `to`, `length / count` apart.
  const gutters = MASKS.gutters.map((g, k) => {
    const length = Math.hypot(g.to[0] - g.from[0], g.to[1] - g.from[1]);
    const count = Math.max(1, Math.round(length / W.glint.spacing[k]));
    return { from: g.from, to: g.to, count, speed: W.glint.speeds[k], spacing: length / count, wobble: W.glint.wobble[k], length };
  });
  const glintCount = gutters.reduce((n, g) => n + g.count, 0);
  const glintY = DATUM.WATER_Y + 0.003;

  const segments = drips.length + glintCount;
  const positions = new Float32Array(segments * 6);
  const colors = new Float32Array(segments * 8);
  const color = new THREE.Color();
  const paint = (first, count, hex, opacity) => {
    color.set(hex);
    for (let v = first * 2; v < (first + count) * 2; v++) colors.set([color.r, color.g, color.b, opacity], v * 4);
  };
  paint(0, drips.length, W.drip.color, W.drip.opacity);
  paint(drips.length, glintCount, W.glint.color, W.glint.opacity);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  const material = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true });
  const lines = fx(markDynamic(new THREE.LineSegments(geometry, material)), ORDER.lines);
  lines.frustumCulled = false;
  world.add(lines);

  return {
    lines,
    update({ t }) {
      let k = 0;
      for (const d of drips) {
        const phase = (t * d.speed + d.s) % 1;
        const y = CANOPY.dripTop - phase * phase * W.drip.fall;
        positions.set([d.x, y, d.z, d.x, y - W.drip.length, d.z], k * 6);
        k++;
      }
      for (const g of gutters) {
        const dx = (g.to[0] - g.from[0]) / g.length;
        const dz = (g.to[1] - g.from[1]) / g.length;
        for (let i = 0; i < g.count; i++) {
          const along = (t * g.speed + i * g.spacing) % g.length;
          const side = Math.sin(i * 7 + t) * g.wobble;
          const x = g.from[0] + dx * along - dz * side;
          const z = g.from[1] + dz * along + dx * side;
          positions.set([x, glintY, z, x - dx * W.glint.length, glintY, z - dz * W.glint.length], k * 6);
          k++;
        }
      }
      geometry.attributes.position.needsUpdate = true;
    },
  };
}

// Rain held by the putty and transoms of the fixed shop windows. One small quad per bead bounds
// its entire run: only a few move, and the glass between them costs no fragments.
function buildWetGlass() {
  const random = seededRandom(76513);
  const positions = [], coords = [], drops = [], indices = [];
  function pane(centre, width, side) {
    const count = Math.ceil(width * 16);
    for (let i = 0; i < count; i++) {
      const edge = i % 4 !== 0;
      const u = centre + (edge
        ? (i % 2 ? 1 : -1) * (width / 2 - 0.025 - 0.15 * random() ** 2)
        : (random() - 0.5) * (width - 0.08));
      const y = edge ? 1.28 + random() * 1.20 : 2.49 - 0.22 * random() ** 2;
      const radius = 0.0035 + 0.0055 * random();
      const travel = i === 1 || i === count - 2 ? 0.08 + random() * 0.19 : 0;
      const phase = random();
      const first = positions.length / 3;
      for (const down of [-2, travel / radius + 2]) {
        for (const across of [-1.6, 1.6]) {
          const s = u + across * radius;
          const h = y - down * radius;
          if (side) positions.push(L.SHOP.glazeX + 0.002, h, s);
          else positions.push(s, h, L.SHOP.glazeZ + 0.002);
          coords.push(across, down);
          drops.push(travel / radius, phase);
        }
      }
      indices.push(first, first + 2, first + 1, first + 2, first + 3, first + 1);
    }
  }
  for (const [x, w] of L.SHOP.fixedBays) pane(x, w, false);
  for (const [z, d] of L.SHOP.sideBays) pane(z, d, true);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(coords, 2));
  geometry.setAttribute('drop', new THREE.Float32BufferAttribute(drops, 2));
  geometry.setIndex(indices);
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: /* glsl */ `
      attribute vec2 drop;
      varying vec2 vDrop, vLocal;
      varying float vFocus;
      void main() {
        vDrop = drop; vLocal = uv;
        vec4 p = modelViewMatrix * vec4(position, 1.);
        vFocus = smoothstep(.22, .85, -p.z);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vDrop, vLocal;
      varying float vFocus;
      void main() {
        float cycle = fract(vDrop.y + uTime * (.065 + .035 * vDrop.y));
        float head = vDrop.x * smoothstep(.20, .82, cycle);
        float spine = .22 * sin(vLocal.y * .26 + vDrop.y * 20.);
        vec2 q = vec2(vLocal.x - spine, (vLocal.y - head) * .78);
        float radius = length(q);
        float aa = clamp(fwidth(radius), .08, .85);
        float bead = 1. - smoothstep(.90 - aa, .90 + aa, radius);
        float glint = 1. - smoothstep(.20, .68 + aa, length(q - vec2(-.30, -.36)));
        float trail = (1. - smoothstep(.05, .34 + aa, abs(q.x))) *
                      smoothstep(0., 1., vLocal.y) * smoothstep(0., 1., head - vLocal.y);
        float fade = vDrop.x > 0. ? smoothstep(0., .10, cycle) * (1. - smoothstep(.83, 1., cycle)) : 1.;
        float alpha = (.61 * bead + .19 * trail * (1. - bead)) * fade * vFocus;
        vec3 tint = mix(vec3(.075, .12, .13), vec3(1., .94, .78), glint + .35 * trail * (1. - bead));
        gl_FragColor = vec4(tint, alpha);
      }`,
  });
  const glass = fx(markDynamic(new THREE.Mesh(geometry, material)), ORDER.lines);
  glass.name = 'fixed-pane-rain';
  world.add(glass);
  return { update({ t, reducedMotion }) { material.uniforms.uTime.value = reducedMotion ? 0 : t; } };
}

// Steam ------------------------------------------------------------------------------------------
// Two wisps share one upright camera-facing quad. Keep height in world space as the camera orbits.
function buildSteam(anchor) {
  const geometry = new THREE.PlaneGeometry(0.29, 0.37).translate(0, 0.185, 0);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 p = modelViewMatrix * vec4(0., position.y, 0., 1.);
        p.x += position.x;
        gl_Position = projectionMatrix * p;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      float wisp(float root, float phase) {
        float y = vUv.y;
        float wave = 8. * y - 1.15 * uTime + phase;
        float centre = root + mix(.025, .13, y) * sin(wave);
        float edge = 1. - smoothstep(0., mix(.045, .12, y), abs(vUv.x - centre));
        float fade = smoothstep(0., .12, y) * (1. - smoothstep(.42, 1., y));
        return edge * fade * (.78 + .22 * sin(wave * 1.5));
      }
      void main() {
        float alpha = .34 * wisp(.31, 0.) + .27 * wisp(.67, 2.7);
        gl_FragColor = vec4(1., .92, .78, alpha);
      }
    `,
  });
  const steam = fx(markDynamic(new THREE.Mesh(geometry, material)), ORDER.steam);
  steam.visible = !!anchor;
  if (anchor) steam.position.set(anchor.x, anchor.y, anchor.z);
  world.add(steam);
  return {
    steam,
    update({ t, reducedMotion }) {
      material.uniforms.uTime.value = reducedMotion ? 0 : t;
    },
  };
}
