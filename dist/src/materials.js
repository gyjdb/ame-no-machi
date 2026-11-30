// materials.js — the look's surfaces: palette, glow classes, toon factories, emitters, label gains,
// inks, shared materials, signal colours and the merged (vertex-colour) material families.
// Owner: WP-look. Contract: FINAL_SPEC §5 C-2; values: §2.1 (palette), §2.3 (ramp, glow classes),
// §2.4 (emitters), §2.5 (label gains), §2.7 (roof sheen, glass, ink).
//
// EXPORTS
//   gradient                    shared toon ramp over dotNL −1…1: < 0: 0 · 0….5: .725 · ≥ .5: 1.0
//                               (faces turned away from a light get nothing: no light through walls);
//                               the .725 → 1 step eased over .47–.53 (256 × 1 RedFormat, linear; see RAMP)
//   GLOW { none, fascia, floor, interior, product, panelLit }   emissiveIntensity classes (§2.3)
//   PALETTE.<role>              surface colours (§2.1) — plinth, plinthTrim, asphalt, sidewalk,
//                               paverA/B, curbA/B, farWalk, farPaver, wallBack, wallSide, baseBand,
//                               fascia, fasciaLabel, canopyDeck, canopyPane, roofSlab, roofDeck,
//                               parapet, roofSeam, roofMoss, coping, white, metal, dark, cream, pink,
//                               teal, glass, vendingA/B, backDoor, backStep, stockerLid, crate,
//                               tactile, tactileDome, lining, ceiling, floorA/B, products[8],
//                               addressPlate/Text, streetSign/Text, busPlate, busRing, ink, softInk,
//                               inkInterior, softInkInterior (full list below)
//   palette                     vending can colours (unchanged)
//   toon(colour, glow = 0)      cached MeshToonMaterial; emissive = colour, emissiveIntensity = glow
//                               (pass a GLOW class; mergeStatic relies on emissive == colour);
//                               polygonOffset (1, 1)
//   roofToon(colour)            roof surfaces (family 'roofSheen'): toon plus the wet sheen of §2.7 —
//                               a grazing sky term and a soft moon glint, added in view space
//   toonInstanced(glow)         cached, for InstancedMesh with setColorAt(linear colour):
//                               diffuse = instance colour, emissive = instance colour × glow;
//                               lit with the interior bounce indoors (INTERIOR_BOUNCE)
//   lightMaterial(colour, strength = 1.6)   unlit MeshBasic, colour × strength in linear HDR (prefer EMIT)
//   EMIT.<role>                 shared emitter materials, hex × gain in linear HDR (§2.4): fluorescent,
//                               fridgeStrip, signBox, canopyStrip, lampHead, warm, vendHeader,
//                               vendDisplay, warmer, smallWarm, scanner. EMIT_ROLES holds the
//                               [hex, gain] pairs. Policy: an emitter meant to glow has HDR luminance
//                               ≥ 1.6 (bloom knee 1.40–1.75); every lit surface stays ≤ 1.2
//   emitter(role | '#hex', gain = 1)        new, unshared MeshBasic for animated emitters (signal LEDs):
//                               mark the mesh with kit.markDynamic and write mat.color per frame
//   LABEL_GAIN { sign, lit, interior, exterior, ground }   label brightness by kind (§2.5)
//   ink, softInk                exterior outline materials (#15202c @ .55, #253647 @ .36)
//   inkInterior, softInkInterior            interior outline materials (#896c54 @ .40, #9a7c62 @ .22)
//   white, metal, dark, teal, cream, pink   shared toon surfaces (white glows at GLOW.interior)
//   whiteExterior               the same white at GLOW.none, for white parts outside the shop
//                               (handrails outside the glass, door handles, the cone's collar)
//   glass                       shared glazing: #d6e8ee @ .055, depthWrite off, DoubleSide drawn in a
//                               single pass, mergeable; userData.renderOrder = 2 is the order its
//                               meshes should take (set by the module that builds them)
//   warmLight (= EMIT.warm), coolLight (= EMIT.fridgeStrip)
//   SIGNAL { bases, inactive, activeLum, maxChannel, lamps[] }; signalColor(base, active, target) → target
//                               (lamps: per-lamp active levels, same order as bases)
//   INTERIOR_BOUNCE             the warm bounce that replaces the night-sky fill inside the shop (K-7)
//   mergedMaterial(family, { side, fade, map, alphaTest })  material of a merged static mesh
//   familyOf(material) → 'toon' | 'roofSheen' | 'basic' | 'label' | null
//   bakeOf(material) → { color, glow }   the values mergeStatic bakes per vertex
//
// MERGED FAMILIES (used by kit.mergeStatic)
//   toon, roofSheen   MeshToon reading the vertex attributes `color` (linear) and `aGlow` (float):
//                     diffuse = color, emissive = color × aGlow; roofSheen adds the roof sheen; both
//                     get the interior bounce inside the shop volume (INTERIOR_BOUNCE)
//   basic             MeshBasic reading `color` (linear HDR)
//   label             MeshBasic with a map (atlas) and `color` = per-vertex gain
//   null              anything else; mergeStatic merges it by material uuid when opaque
//   After the merge a static mesh's material is no longer on screen: change looks at build time, and
//   give anything animated its own material on a kit.markDynamic mesh.
import * as THREE from 'three';
import { L } from './layout.js';

// Fill materials are pushed back slightly so ink outlines never stipple (§2.7).
const POLYGON_OFFSET = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };

// Vending can colours -----------------------------------------------------------
export const palette = ['#f4bd76', '#d86260', '#78ad99', '#efdaaa', '#69a6bb', '#c689b0', '#a7bb66', '#f1e7c8'];

// Toon ramp (§2.3, C2) ---------------------------------------------------------------
// A's three bands over dotNL −1…1: faces turned away from a light get 0 (no light through walls or the
// roof), 0 ≤ dotNL < .5 gets .725 (185/255), dotNL ≥ .5 gets 1. The step at .5 is eased over
// dotNL .47–.53 (smoothstep) instead of A's hard Nearest texel edge: a spot light close to a wall
// draws its .5 contour on the wall as a circle, and a hard step there read as a sharp arc (the
// counter spot on the right pier by the clock, 23 % of the wall's luminance). Neither remedy in LK-02
// removed it (ramp texel 2 at 205: still a 16 % step; the spot at x 1.0: the arc only drops behind
// the counter), so the band edge is eased instead. Flat faces under the moon are untouched: their
// dotNL is constant (front walls .40, left walls .46, tops .79), so the bands stay as in A. 256 texels
// with linear filtering keep the 0 edge sharp (±.004) and the band values exact elsewhere.
const RAMP = Object.freeze({ texels: 256, mid: 185, full: 255, edge: [0.47, 0.53] });

function rampTexels() {
  const { texels, mid, full, edge } = RAMP;
  const data = new Uint8Array(texels);
  for (let i = 0; i < texels; i++) {
    const dotNL = -1 + (i + 0.5) * 2 / texels;   // texel centre
    if (dotNL < 0) continue;
    const t = THREE.MathUtils.clamp((dotNL - edge[0]) / (edge[1] - edge[0]), 0, 1);
    data[i] = Math.round(mid + (full - mid) * t * t * (3 - 2 * t));
  }
  return data;
}

export const gradient = new THREE.DataTexture(rampTexels(), RAMP.texels, 1, THREE.RedFormat);
gradient.minFilter = THREE.LinearFilter;
gradient.magFilter = THREE.LinearFilter;
gradient.generateMipmaps = false;
gradient.needsUpdate = true;

// Glow classes (§2.3) ---------------------------------------------------------------
export const GLOW = Object.freeze({
  none: 0,          // every exterior surface
  fascia: 0.04,     // fascia band, left-wall logo box
  floor: 0.08,      // interior floor tiles
  interior: 0.10,   // interior fixtures, shared white, interior lining
  product: 0.12,    // interior products, magazine covers
  panelLit: 0.30,   // surfaces lit by an emitter panel (vending samples and tags, interior ceiling)
});

// Palette (§2.1) ------------------------------------------------------------------------
export const PALETTE = Object.freeze({
  backdropInner: '#1b2840',
  backdropOuter: '#090e18',
  fog: '#1b273c',
  plinth: '#3a4458',
  plinthTrim: '#161b25',
  asphalt: '#25364c',
  sidewalk: '#687d89',
  paverA: '#6a7d87',
  paverB: '#647a87',
  curbA: '#7c919c',
  curbB: '#8d9aa0',
  farWalk: '#6d818d',
  farPaver: '#718691',
  wallBack: '#d2cbb5',
  // §2.1 gives #c4c2b2; on the integrated build the moonlit left wall read L* 55–57 against SH-14's
  // ≤ 54, so the side walls take C3's fallback albedo (#b8b6a7, −13 %): L* 52–53.
  wallSide: '#b8b6a7',
  baseBand: '#3f5562',
  fascia: '#306f6b',
  fasciaLabel: '#e9f0ce',
  canopyDeck: '#4c9b92',
  // §2.1 gives #739f9f; the HERO_BASE "canopyUnderside" probe lands on these panes' top faces (lit by
  // sky and moon only) and read .147 against ≥ .15, so they are ~6 % lighter.
  canopyPane: '#76a3a3',
  roofSlab: '#4a6270',
  roofDeck: '#5a707b',
  parapet: '#56707d',
  roofSeam: '#3e5566',
  roofMoss: '#526a5c',
  coping: '#8fa9b0',
  white: '#ebe2c8',
  metal: '#6d8c96',
  dark: '#243948',
  cream: '#d7cdb2',
  pink: '#d57e86',
  teal: '#4c9b92',
  glass: '#d6e8ee',
  vendingA: '#7da9a3',
  vendingB: '#b77980',
  backDoor: '#7f9a95',
  backStep: '#9aa7ab',
  stockerLid: '#56705f',
  crate: '#5f8f86',
  tactile: '#d8b54c',
  tactileDome: '#e2c25a',
  lining: '#e6dfcc',
  ceiling: '#efe7d2',
  floorA: '#e9ddc0',
  floorB: '#e2d6b8',
  products: Object.freeze(['#d07363', '#deb864', '#69a0b5', '#79af8b', '#e2dbc0', '#c4ab81', '#ab83aa', '#8fb4b3']),
  addressPlate: '#2f6d8a',
  addressText: '#f2f4ea',
  streetSign: '#2c655f',
  streetSignText: '#e5e7ce',
  busPlate: '#e9ecdf',
  busRing: '#4c9b92',
  ink: '#15202c',
  softInk: '#253647',
  inkInterior: '#896c54',
  softInkInterior: '#9a7c62',
});

// Toon factories ----------------------------------------------------------------------
const toonCache = new Map();

// Cached toon material; `glow` is the emissive intensity in the material's own colour (a GLOW class).
// The cache key is the literal colour string, so '#ABC' and '#abc' are different materials.
export function toon(color, glow = GLOW.none) {
  const key = color + ':' + glow;
  if (!toonCache.has(key)) {
    toonCache.set(key, new THREE.MeshToonMaterial({
      color,
      gradientMap: gradient,
      emissive: color,
      emissiveIntensity: glow,
      ...POLYGON_OFFSET,
    }));
  }
  return toonCache.get(key);
}

// Unlit colour for lamps, LEDs and lit panels: colour × strength in linear HDR (> 1.4 feeds the bloom).
// Prefer an EMIT role; this stays for one-off emitters.
export function lightMaterial(color, strength = 1.6) {
  const c = new THREE.Color(color).multiplyScalar(strength);
  return new THREE.MeshBasicMaterial({ color: c, ...POLYGON_OFFSET });
}

// Inks (§2.1, §2.7) --------------------------------------------------------------------------
// Outline colour and opacity by zone; kit.outline() picks the material.
const INK_OPACITY = Object.freeze({ ink: 0.55, softInk: 0.36, inkInterior: 0.40, softInkInterior: 0.22 });

function inkMaterial(name) {
  return new THREE.LineBasicMaterial({ color: PALETTE[name], transparent: true, opacity: INK_OPACITY[name] });
}

export const ink = inkMaterial('ink');
export const softInk = inkMaterial('softInk');

// Shared surfaces ------------------------------------------------------------------------------
export const white = toon(PALETTE.white, GLOW.interior);
// §2.3: every exterior surface is GLOW.none; under the canopy spot a glowing white handrail crossed the
// bloom threshold.
export const whiteExterior = toon(PALETTE.white);
export const metal = toon(PALETTE.metal);
export const dark = toon(PALETTE.dark);
export const teal = toon(PALETTE.teal);
export const cream = toon(PALETTE.cream);
export const pink = toon(PALETTE.pink);

// Glazing (§2.7, G8): a faint cool film that no longer tints the warm interior cyan.
const GLASS_OPACITY = 0.055;
const GLASS_RENDER_ORDER = 2;
export const glass = new THREE.MeshBasicMaterial({
  color: PALETTE.glass,
  transparent: true,
  opacity: GLASS_OPACITY,
  side: THREE.DoubleSide,
  depthWrite: false,
  ...POLYGON_OFFSET,
});
glass.forceSinglePass = true;
glass.userData.mergeable = true;
glass.userData.renderOrder = GLASS_RENDER_ORDER;

export const inkInterior = inkMaterial('inkInterior');
export const softInkInterior = inkMaterial('softInkInterior');

// Emitters (§2.4) -----------------------------------------------------------------------------
// Role → [hex, gain]; the material colour is hex × gain in linear HDR. HDR luminance in brackets.
export const EMIT_ROLES = Object.freeze({
  fluorescent: ['#fff0cf', 3.0],   // (2.64) ceiling fixtures
  fridgeStrip: ['#d3ebe8', 2.1],   // (1.65) cool-white shelf and cabinet-edge lights
  signBox: ['#cfeedd', 2.0],       // (1.59) fascia light box, front and right: brand mint (G10)
  canopyStrip: ['#e4f7ee', 3.0],   // (≈2.7) strip under the canopy; matches the canopy spot
  lampHead: ['#ffd9a0', 3.2],      // (2.35) street LED lens, back-door lens
  warm: ['#ffe8b0', 3.2],          // (2.63) generic, rarely used
  vendHeader: ['#eef3df', 1.7],    // (1.49) vending header box
  vendDisplay: ['#e1edd7', 1.7],   // (1.38) vending sample window: below the bloom threshold on purpose
  warmer: ['#ffcf9a', 1.8],        // (1.23) hot-food case strip
  smallWarm: ['#ffd08a', 1.8],     // (1.23) coin and price LEDs, bike headlamp
  scanner: ['#91c4ba', 0.70],      // POS scanner
});

export const EMIT = Object.freeze(Object.fromEntries(
  Object.entries(EMIT_ROLES).map(([role, [hex, gain]]) => [role, lightMaterial(hex, gain)]),
));

export const warmLight = EMIT.warm;
export const coolLight = EMIT.fridgeStrip;

// New, unshared MeshBasic for an animated emitter: an EMIT role name (its colour × gain) or a hex
// colour × gain. Put it on a kit.markDynamic mesh and write material.color in update(f).
export function emitter(role, gain = 1) {
  const base = EMIT[role] ? EMIT[role].color.clone() : new THREE.Color(role);
  const material = new THREE.MeshBasicMaterial({ color: base.multiplyScalar(gain), ...POLYGON_OFFSET });
  material.userData.emitter = true;
  return material;
}

// Labels (§2.5) -----------------------------------------------------------------------------------
// Unlit canvas labels: material.color = gain. sign: こもれび マート, fascia KOMOREBI; lit: 24H OPEN,
// POS, vending captions, left-wall logo; interior: everything inside, posters and stickers on the
// glass; exterior: street signs, bins, boards, plates, decals; ground: the entrance mat.
export const LABEL_GAIN = Object.freeze({ sign: 1.7, lit: 1.1, interior: 0.9, exterior: 0.7, ground: 0.55 });

// Roof sheen (§2.7, LK-10) ----------------------------------------------------------------------
// Wet roof membrane: a cool grazing-angle sky reflection plus a soft glint of the moon, added to the
// lit colour in view space (vViewPosition, normal and the moon's view-space direction and colour).
const ROOF_SHEEN = Object.freeze({
  sky: [0.03, 0.035, 0.055],   // linear RGB at grazing incidence
  skyPower: 4,                 // pow(1 − N·V, skyPower)
  glint: 0.04,                 // × moon colour (the directional light as the shader sees it)
  glintPower: 8,               // pow(max(R·L, 0), glintPower)
});

const glslVec3 = (v) => 'vec3( ' + v.map((x) => x.toFixed(4)).join(', ') + ' )';

const ROOF_SHEEN_GLSL = /* glsl */ `
	{
		// roof sheen (materials.js ROOF_SHEEN)
		vec3 sheenView = normalize( vViewPosition );
		float sheenFresnel = pow( 1.0 - saturate( dot( normal, sheenView ) ), ${ROOF_SHEEN.skyPower.toFixed(1)} );
		outgoingLight += ${glslVec3(ROOF_SHEEN.sky)} * sheenFresnel;
		#if NUM_DIR_LIGHTS > 0
			float sheenGlint = pow( max( dot( reflect( - sheenView, normal ), directionalLights[ 0 ].direction ), 0.0 ), ${ROOF_SHEEN.glintPower.toFixed(1)} );
			outgoingLight += directionalLights[ 0 ].color * ${ROOF_SHEEN.glint.toFixed(4)} * sheenGlint;
		#endif
	}
	#include <opaque_fragment>`;

// Adds the sheen right before the output (the only chunk touched; no ShaderChunk is replaced).
function patchRoofSheen(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', ROOF_SHEEN_GLSL);
}

const roofCache = new Map();

// Roof surface material (family 'roofSheen'), cached per colour: toon with glow 0 plus the sheen.
export function roofToon(color) {
  if (!roofCache.has(color)) {
    const material = new THREE.MeshToonMaterial({
      color,
      gradientMap: gradient,
      emissive: color,
      emissiveIntensity: GLOW.none,
      ...POLYGON_OFFSET,
    });
    material.onBeforeCompile = patchRoofSheen;
    material.customProgramCacheKey = () => 'roof-sheen';
    material.userData.family = 'roofSheen';
    roofCache.set(color, material);
  }
  return roofCache.get(color);
}

// Interior bounce (INT-4, K-7) ------------------------------------------------------------------
// The hemisphere fill (lighting.js, §2.2 L1) stands for the open night sky. Indoors the roof and walls
// hide that sky; the room is filled by its own warm fixtures bouncing off the cream floor, walls and
// ceiling. Unoccluded, the lavender sky turned the cream linings neutral grey where the downward
// spots do not reach (pier L* 59.5 C 1.5, K-7) and over-lit every up-facing shelf top (non-emitter
// bloom, §2.10.3). Inside the shop volume every merged and instanced toon surface keeps `sky` of the
// hemisphere fill and gets a warm bounce instead, by facing: `side` on vertical faces (walls, product
// fronts), `up` on up-facing faces (shelf tops, the floor) and `down` on down-facing faces (the
// ceiling, shelf undersides), blended by |N·up|. Up-facing faces at floor level (`floorY`) also get
// `floor`: the polished tiles mirror the bright fixtures and ceiling, so the floor stays the brightest
// surface seen through the glass (hero p99 L* ≥ 87), a shelf top keeps the dim `up` and stays under
// the bloom threshold, and the tiles' own sides keep their darker seams. The colours × `intensity` are
// irradiance in the hemisphere light's units (the surface gets irradiance × albedo / π). The volume
// runs from the inner linings to the glazing planes and from the floor to the ceiling; it fades out
// over `feather` metres inside the glazing, so nothing outside the glass changes (the door leaves, the
// handrails, the threshold's outer half keep the night sky). Result: the walls the spots miss read warm
// cream (pier L* 67 C 12, back wall above the staff door L* 70.5 C 13, hue 88°) instead of grey.
export const INTERIOR_BOUNCE = Object.freeze({
  side: '#ebe2d6',
  up: '#8c8478',
  down: '#d8cbb8',
  floor: '#f2e4cf',
  floorGain: 1.5,      // × intensity: the floor term is brighter than a white bounce could be
  floorY: Object.freeze([L.DATUM.FLOOR_Y + 0.03, L.DATUM.FLOOR_Y + 0.12]),
  intensity: 1.25,
  sky: 0.10,
  feather: 0.04,
  box: Object.freeze({
    min: Object.freeze([L.SHOP.inner.x0 - 0.02, L.DATUM.FLOOR_Y - 0.09, L.SHOP.inner.z0 - 0.02]),
    max: Object.freeze([L.SHOP.glazeX, L.DATUM.CEILING_Y + 0.07, L.SHOP.glazeZ]),
  }),
});

function bounceIrradiance(hex, gain = 1) {
  const c = new THREE.Color(hex).multiplyScalar(INTERIOR_BOUNCE.intensity * gain);
  return [c.r, c.g, c.b];
}

const BOUNCE_VERTEX_DECL = '#include <common>\nvarying vec3 vBounceWorld;';
const BOUNCE_VERTEX = `#include <project_vertex>
	{
		// interior bounce: world position (materials.js INTERIOR_BOUNCE)
		vec4 bounceWorld = vec4( transformed, 1.0 );
		#ifdef USE_INSTANCING
			bounceWorld = instanceMatrix * bounceWorld;
		#endif
		vBounceWorld = ( modelMatrix * bounceWorld ).xyz;
	}`;
const BOUNCE_FRAGMENT_DECL = '#include <common>\nvarying vec3 vBounceWorld;';

function bounceFragment() {
  const B = INTERIOR_BOUNCE;
  const f = (x) => x.toFixed(4);
  const [x0, y0, z0] = B.box.min;
  const [x1, y1, z1] = B.box.max;
  return `{
		// interior bounce (materials.js INTERIOR_BOUNCE): indoors the night sky gives way to the room's bounce
		vec3 bw = vBounceWorld;
		float indoor = step( ${f(x0)}, bw.x ) * step( ${f(y0)}, bw.y ) * step( ${f(z0)}, bw.z ) * step( bw.y, ${f(y1)} )
			* ( 1.0 - smoothstep( ${f(x1 - B.feather)}, ${f(x1)}, bw.x ) )
			* ( 1.0 - smoothstep( ${f(z1 - B.feather)}, ${f(z1)}, bw.z ) );
		if ( indoor > 0.0 ) {
			float facing = dot( geometryNormal, normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) );
			vec3 bounceUp = ${glslVec3(bounceIrradiance(B.up))} + ${glslVec3(bounceIrradiance(B.floor, B.floorGain))} * ( 1.0 - smoothstep( ${f(B.floorY[0])}, ${f(B.floorY[1])}, bw.y ) );
			vec3 bounce = mix( ${glslVec3(bounceIrradiance(B.side))}, facing > 0.0 ? bounceUp : ${glslVec3(bounceIrradiance(B.down))}, abs( facing ) );
			irradiance = mix( irradiance, irradiance * ${f(B.sky)} + bounce, indoor );
		}
	}
	#include <lights_fragment_end>`;
}

// Adds the interior bounce to a MeshToon program (merged and instanced families; plain toon()
// materials stay unpatched so kit.mergeStatic keeps merging them, and the merged material carries it).
function patchInteriorBounce(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', BOUNCE_VERTEX_DECL)
    .replace('#include <project_vertex>', BOUNCE_VERTEX);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', BOUNCE_FRAGMENT_DECL)
    .replace('#include <lights_fragment_end>', bounceFragment());
}

// Instanced toon: diffuse = instance colour, emissive = instance colour × glow.
const EMISSIVE_LINE = 'vec3 totalEmissiveRadiance = emissive;';
const instancedCache = new Map();

export function toonInstanced(glow = GLOW.none) {
  if (!instancedCache.has(glow)) {
    const material = new THREE.MeshToonMaterial({
      color: '#ffffff',
      gradientMap: gradient,
      emissive: '#ffffff',
      emissiveIntensity: glow,
      ...POLYGON_OFFSET,
    });
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(EMISSIVE_LINE, [
        '#ifdef USE_COLOR',
        '  vec3 totalEmissiveRadiance = vColor.rgb * emissive;',
        '#else',
        '  vec3 totalEmissiveRadiance = emissive;',
        '#endif',
      ].join('\n'));
      patchInteriorBounce(shader);
    };
    material.customProgramCacheKey = () => 'toon-instanced';
    material.userData.family = 'toonInstanced';
    instancedCache.set(glow, material);
  }
  return instancedCache.get(glow);
}

// Signals (§2.4) ------------------------------------------------------------------------------------
export const SIGNAL = Object.freeze({
  // green, amber, red. The spec's pastel start values (#8ed8b1, #e7bd6a, #d47c78) and WP-look's
  // #5cd99c / #e04838 tone-mapped to washed cores: Neutral tone mapping mixes a channel peak towards
  // white, and a lens's own bloom adds up to 1.5× its value on top in a close-up (green core L* 95
  // C 25.5, red L* 76 C 36 salmon, amber L* 90 C 30 pale yellow). INT-4: purer bases (almost no red in
  // the green, almost no green in the red) and per-lamp levels (lamps, below).
  bases: Object.freeze(['#10cf8a', '#f0aa2e', '#e03a2a']),
  inactive: 0.15,
  activeLum: 2.0,      // defaults (§2.4) for a base that is not one of the three lamps
  maxChannel: 3.5,
  // Active levels per lamp, in the order of bases (INT-4); each lit lamp also gets effects.js's
  // SIGNAL_GLOW, a soft coloured glow around its lens, so the lens itself need not bloom hard:
  //   green  luminance 1.6 (policy ≥ 1.6; it just blooms, knee weight .6): lantern close-up core
  //          L* 92 C 45 (was L* 95 C 25.5), hero C 57, hue 159°
  //   amber  luminance 1.6: amber-orange (close-up C 28, hue 72°) instead of pale yellow
  //   red    channel cap 1.4 (luminance .36): a deep signal red (close-up L* 61 C 67, hue 32°) instead of
  //          the salmon of cap 3.5 (L* 76 C 36); a red bright enough to bloom tone-maps to a near-white
  //          core, so the red never blooms.
  lamps: Object.freeze([
    Object.freeze({ activeLum: 1.6, maxChannel: 3.5 }),
    Object.freeze({ activeLum: 1.6, maxChannel: 3.5 }),
    Object.freeze({ activeLum: 2.0, maxChannel: 1.4 }),
  ]),
});

// Writes the LED colour into `target` (a THREE.Color) and returns it. Active: base × min(activeLum /
// luminance, maxChannel / max linear channel) with the lamp's levels (SIGNAL.lamps; the defaults for
// any other base); inactive: base × inactive. Pass SIGNAL.bases[i] as `base`.
export function signalColor(base, active, target = new THREE.Color()) {
  target.set(base);
  if (!active) return target.multiplyScalar(SIGNAL.inactive);
  const lamp = SIGNAL.lamps[SIGNAL.bases.indexOf(base)] ?? SIGNAL;
  const lum = 0.2126 * target.r + 0.7152 * target.g + 0.0722 * target.b;
  const maxChannel = Math.max(target.r, target.g, target.b);
  return target.multiplyScalar(Math.min(lamp.activeLum / lum, lamp.maxChannel / maxChannel));
}

// Merged families ----------------------------------------------------------------------------
// Toon reading per-vertex `color` and `aGlow`: diffuse = color, emissive = color × aGlow.
function patchMergedToon(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;')
    .replace('#include <color_vertex>', '#include <color_vertex>\n\tvGlow = aGlow;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vGlow;')
    .replace(EMISSIVE_LINE, 'vec3 totalEmissiveRadiance = vColor.rgb * vGlow;');
  patchInteriorBounce(shader);
}

const mergedCache = new Map();

// Material for a merged static mesh of `family`. Cached per (family, side, map, alphaTest) unless
// `fade` is set: a fading group (the roof) gets its own instances to animate opacity on.
export function mergedMaterial(family, { side = THREE.FrontSide, fade = false, map = null, alphaTest = 0 } = {}) {
  const key = [family, side, map ? map.uuid : '-', alphaTest].join(':');
  if (!fade && mergedCache.has(key)) return mergedCache.get(key);
  let material;
  if (family === 'toon' || family === 'roofSheen') {
    material = new THREE.MeshToonMaterial({
      color: '#ffffff',
      gradientMap: gradient,
      vertexColors: true,
      side,
      ...POLYGON_OFFSET,
    });
    material.onBeforeCompile = (shader) => {
      patchMergedToon(shader);
      if (family === 'roofSheen') patchRoofSheen(shader);
    };
    material.customProgramCacheKey = () => 'merged-' + family;
  } else if (family === 'basic') {
    material = new THREE.MeshBasicMaterial({ color: '#ffffff', vertexColors: true, side, ...POLYGON_OFFSET });
  } else if (family === 'label') {
    material = new THREE.MeshBasicMaterial({ color: '#ffffff', vertexColors: true, map, alphaTest, side, ...POLYGON_OFFSET });
  } else {
    throw new Error('mergedMaterial: unknown family ' + family);
  }
  material.userData.family = family;
  material.userData.merged = true;
  if (fade) material.userData.fade = true;
  else mergedCache.set(key, material);
  return material;
}

// Per-vertex values kit.mergeStatic bakes for a toon / roofSheen / basic source material:
// colour (linear, HDR for emitters) and glow (emissiveIntensity; 0 for MeshBasic).
export function bakeOf(material) {
  return { color: material.color, glow: material.emissiveIntensity ?? 0 };
}

// Family of a source material, or null. 'toon' requires the shared ramp, no maps, emissive equal to
// the colour (or no glow) and default blending/depth state; 'basic' a plain unmapped MeshBasic;
// 'label' and 'roofSheen' come from explicit tags (kit.label(), roofToon()).
export function familyOf(material) {
  if (!material || Array.isArray(material)) return null;
  const tag = material.userData.family;
  if (material.userData.merged || tag === 'toonInstanced') return null;
  if (tag === 'label') return material.map ? 'label' : null;
  const plain = !material.transparent
    && !material.vertexColors
    && !material.wireframe
    && material.alphaTest === 0
    && !material.alphaMap
    && material.depthTest
    && material.depthWrite
    && material.blending === THREE.NormalBlending
    && material.visible
    && material.fog;
  if (!plain) return null;
  if (tag === 'roofSheen') return 'roofSheen';
  const customShader = Object.prototype.hasOwnProperty.call(material, 'onBeforeCompile');
  if (customShader) return null;
  if (material.isMeshToonMaterial) {
    const emissiveMatches = material.emissiveIntensity === 0 || material.emissive.equals(material.color);
    const unmapped = !material.map && !material.emissiveMap && !material.normalMap && !material.bumpMap
      && !material.lightMap && !material.aoMap && !material.displacementMap;
    return material.gradientMap === gradient && emissiveMatches && unmapped ? 'toon' : null;
  }
  if (material.isMeshBasicMaterial) {
    const unmapped = !material.map && !material.envMap && !material.lightMap && !material.aoMap && !material.specularMap;
    return unmapped ? 'basic' : null;
  }
  return null;
}
