// lighting.js — every light in the scene, the global look (tone mapping, exposure, bloom, fog,
// background, shadows) and the light animation. Owner: WP-look.
// Contract: FINAL_SPEC §5 C-3; values: §2.2 (light rig), §2.6 (post, background, fog, shadows).
//
// EXPORTS
//   LOOK = { toneMapping, exposure,
//            bloom { strength, radius, threshold, knee (= UnrealBloomPass smoothWidth), refDistance, minScale },
//            fog { color, k, minDistance }, vignette, dither,
//            background { inner, outer, centre, r0, r1, size, noise },
//            shadow { mapSize, mapSizeLow, bias, normalBias, radius },
//            shadowMapType }      (the renderer's shadow-map type, read by main.js; main.js's quality
//                                  tiers own the shadow map size after the build)
//   lookForDistance(d) → { fogDensity, bloomStrength }   main.js applies it every frame with
//            d = |camera − target| of the main camera (never the reflector or shadow cameras):
//            fogDensity = k / max(d, minDistance) (zoom-stable: ≈ 16 % fog at the target whatever the
//            distance beyond 12 m), bloomStrength = strength · clamp(refDistance / d, minScale, 1)
//   createBackdrop() → CanvasTexture for scene.background: a radial gradient (inner → outer) with a
//            static ±1/255 noise that breaks 8-bit bands; sRGB
//   buildLights(ctx) → { update(f), lights: { sky, moon, interiorFront, interiorCounter, interiorRear,
//            canopy, vending, led, backDoor } }
//            Nine lights on layer 0, created in the order of §2.2 at the positions of L.LIGHTS:
//            hemisphere sky, moon (directional), three interior spots, canopy spot, vending point light,
//            and the sodium LED and back-door lamp as downward spots (see RIG for why they are not
//            point lights). The moon is the only shadow caster; its orthographic shadow camera is
//            fitted to the plinth and roof (fitMoonShadow; 1024² on the low tier, else 2048²).
//            update(f) runs the sodium LED's slow flicker (a pure function of f.t; off under reduced
//            motion).
//   fitMoonShadow(moon, box = SHADOW_FIT.box, margin = SHADOW_FIT.margin)   fits the moon's shadow
//            camera to an axis-aligned box seen from the light (exported for tests)
//   The sodium LED spot aims at L.LED_LAMP.pool, the centre of its pool on the crossing (effects.js
//   draws the pool decal there).
//
// The shadow map itself is static under WP-product's PR-05 (renderer.shadowMap.autoUpdate = false,
// ctx.invalidate('shadow') after changes); nothing here animates a shadow caster.
import * as THREE from 'three';
import { L } from './layout.js';
import { seededRandom } from './kit.js';

// Global look (§2.6) -------------------------------------------------------------------
export const LOOK = {
  toneMapping: THREE.NeutralToneMapping,
  exposure: 1.25,
  // Soft knee: threshold 1.40 → full at 1.75 (HDR luminance before tone mapping); strength scaled by
  // camera distance so phones and zoomed-out views do not over-glow.
  bloom: { strength: 0.5, radius: 0.15, threshold: 1.40, knee: 0.35, refDistance: 30, minScale: 0.5 },
  fog: { color: '#1b273c', k: 0.42, minDistance: 12 },
  vignette: 0.85,
  dither: 0.5 / 255,
  background: { inner: '#1b2840', outer: '#090e18', centre: [128, 118], r0: 8, r1: 182, size: 256, noise: 1 / 255 },
  shadow: { mapSize: 2048, mapSizeLow: 1024, bias: -0.0004, normalBias: 0.04, radius: 3 },
  shadowMapType: THREE.PCFSoftShadowMap,
};

// Fog density and bloom strength for a main-camera distance d (§2.6, C19, G14).
export function lookForDistance(d) {
  const { fog, bloom } = LOOK;
  return {
    fogDensity: fog.k / Math.max(d, fog.minDistance),
    bloomStrength: bloom.strength * THREE.MathUtils.clamp(bloom.refDistance / d, bloom.minScale, 1),
  };
}

// Backdrop (§2.6) ------------------------------------------------------------------------
const BACKDROP_NOISE_SEED = 20261121;

// Radial gradient on a small canvas, stretched over the viewport by three.js. The noise is one
// level either way (the same offset on all three channels, so it never tints).
export function createBackdrop() {
  const { inner, outer, centre, r0, r1, size, noise } = LOOK.background;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  const gradient = g.createRadialGradient(centre[0], centre[1], r0, centre[0], centre[1], r1);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(1, outer);
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);

  const image = g.getImageData(0, 0, size, size);
  const random = seededRandom(BACKDROP_NOISE_SEED);
  const levels = noise * 255;
  for (let i = 0; i < image.data.length; i += 4) {
    const offset = Math.round((random() * 2 - 1) * levels);
    image.data[i] += offset;
    image.data[i + 1] += offset;
    image.data[i + 2] += offset;
  }
  g.putImageData(image, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

// Light rig (§2.2) -------------------------------------------------------------------------
// Colours and intensities; positions come from L.LIGHTS. The interior spots point straight down at
// the floor, so they cannot reach the ceiling, the slab or the rooftop units (C4).
// Tuned against §2.10 on the integrated build (spec start values in brackets):
//   interior spots 4.4 / 4.8 / 5.0 (5.5 / 4.4 / 5.0), penumbra .3 (.5). WP-look ran 4.4 / 6.5 / 7.5
//     while the open sky's fill still reached indoors; INT-4 replaced that fill with the warm interior
//     bounce (materials.INTERIOR_BOUNCE), which now lights the walls and product fronts, so the counter
//     and rear spots came down until no shelf top crosses the bloom threshold where the three cones
//     overlap (the middle gondola's top and endcaps reached 1.55–1.9 HDR; now ≤ 1.36). The front spot
//     stays at 4.4: through the glass it also lights the pavement (sidewalk probe), the handrail outside
//     the fixed panes, the bus-stop timetable and the floor seen in the hero (p99 L* ≥ 87).
//   canopy spot 5.0 (18): 18 bloomed the door handles and glass bars under the canopy; WP-look's 6.5
//     still lit the bus-stop timetable's top to 1.45 HDR (non-emitter bloom), 5.0 holds it at 1.35 and
//     lets the doorway's window spill (effects.js SPILL, back at §2.8's .26) read on the entrance.
//   back-door lamp 2.0 (2.5): its wall scallop peaks at 1.0 HDR instead of blooming.
// The two exterior lamp lights are downward spots too (deviation from §2.2, where they are point
// lights): a point light 0.2–0.9 m from the LED head, its bracket, the signal arm and pole, or 0.36 m
// from the back wall, burns those surfaces far past the 1.2 HDR policy (bloom on the signal arm,
// a hot disc on the back wall) and lights the wall above the back-door canopy through it. A cut-off
// cone keeps the warm pools on the crossing and around the back door and leaves the fixtures dark.
//   led       aimed at the crossing pool; the arm, lantern and pole lie outside its 34° cone
//   backDoor  straight down; the wall above 2.24 m (canopy, housing) lies outside its cone
const LED_POOL = L.LED_LAMP.pool;

const RIG = Object.freeze({
  sky: { color: '#c2cbe0', ground: '#4c4a5e', intensity: 2.2 },
  moon: { color: '#c8d4ee', intensity: 1.5, distance: 20 },
  interiorFront: { color: '#ffe9d0', intensity: 4.4, distance: 5.5, decay: 0.7 },
  interiorCounter: { color: '#ffead2', intensity: 4.8, distance: 5.0, decay: 0.7 },
  interiorRear: { color: '#ffead2', intensity: 5.0, distance: 4.6, decay: 0.7 },
  interiorSpot: { angle: 1.45, penumbra: 0.3 },
  canopy: { color: '#d2f5e8', intensity: 5.0, distance: 7, decay: 2, angle: 1.0, penumbra: 1.0 },
  vending: { color: '#a6efdf', intensity: 2.0, distance: 3.2, decay: 2 },
  led: {
    color: '#ffc485', intensity: 29.6, distance: 9, decay: 2, flickerAmount: 0.28, flickerSpeed: 0.67,
    target: [LED_POOL[0], L.DATUM.ROAD_Y, LED_POOL[1]], angle: 0.6, penumbra: 0.4,
  },
  backDoor: { color: '#ffd9a8', intensity: 2.0, distance: 3.5, decay: 2, angle: 1.15, penumbra: 0.5 },
});

// Moon shadow fit: the plinth, the shop and the pole tops seen from the light, plus a margin (§2.2).
export const SHADOW_FIT = Object.freeze({
  box: Object.freeze({ min: [-L.PLINTH.half, -0.73, -L.PLINTH.half], max: [L.PLINTH.half, 7.8, L.PLINTH.half] }),
  margin: 0.3,
});

// Fits the moon's orthographic shadow camera to `box` (world AABB) in light space, plus `margin`.
export function fitMoonShadow(moon, box = SHADOW_FIT.box, margin = SHADOW_FIT.margin) {
  const camera = moon.shadow.camera;
  moon.updateMatrixWorld(true);
  moon.target.updateMatrixWorld(true);
  camera.position.setFromMatrixPosition(moon.matrixWorld);
  camera.lookAt(new THREE.Vector3().setFromMatrixPosition(moon.target.matrixWorld));
  camera.updateMatrixWorld(true);
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity);
  const hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  const corner = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    corner.set(
      i & 1 ? box.max[0] : box.min[0],
      i & 2 ? box.max[1] : box.min[1],
      i & 4 ? box.max[2] : box.min[2],
    );
    corner.applyMatrix4(camera.matrixWorldInverse);
    lo.min(corner);
    hi.max(corner);
  }
  camera.left = lo.x - margin;
  camera.right = hi.x + margin;
  camera.bottom = lo.y - margin;
  camera.top = hi.y + margin;
  // The camera looks down −z: the nearest corner has the largest z.
  camera.near = Math.max(0.05, -hi.z - margin);
  camera.far = -lo.z + margin;
  camera.updateProjectionMatrix();
  return camera;
}

const v3 = (p) => new THREE.Vector3(p[0], p[1], p[2]);

// The point straight below p at height y.
const below = (p, y) => [p[0], y, p[2]];

// Point light with physical falloff at p, in `parent`.
function pointLight(spec, p, parent) {
  const light = new THREE.PointLight(spec.color, spec.intensity, spec.distance, spec.decay);
  light.position.copy(v3(p));
  parent.add(light);
  return light;
}

// Spot light at p aimed at target, in `parent` (the target joins the scene graph so it updates).
function spotLight(spec, p, target, angle, penumbra, parent) {
  const light = new THREE.SpotLight(spec.color, spec.intensity, spec.distance, angle, penumbra, spec.decay);
  light.position.copy(v3(p));
  light.target.position.copy(v3(target));
  parent.add(light);
  parent.add(light.target);
  return light;
}

// Builds the nine lights of §2.2 in order. Returns { update, lights }.
export function buildLights({ scene, world, quality }) {
  const { LIGHTS, DATUM } = L;

  // L1 sky fill and L2 moon (the only shadow caster), in the scene.
  const sky = new THREE.HemisphereLight(RIG.sky.color, RIG.sky.ground, RIG.sky.intensity);
  scene.add(sky);
  const moon = new THREE.DirectionalLight(RIG.moon.color, RIG.moon.intensity);
  moon.position.copy(v3(LIGHTS.moonDir).normalize().multiplyScalar(RIG.moon.distance));
  moon.castShadow = true;
  const mapSize = quality?.tier === 'low' ? LOOK.shadow.mapSizeLow : LOOK.shadow.mapSize;
  moon.shadow.mapSize.set(mapSize, mapSize);
  moon.shadow.bias = LOOK.shadow.bias;
  moon.shadow.normalBias = LOOK.shadow.normalBias;
  moon.shadow.radius = LOOK.shadow.radius;
  scene.add(moon);
  fitMoonShadow(moon);

  // L3–L5 interior spots, straight down onto the floor.
  const { angle, penumbra } = RIG.interiorSpot;
  const interiorFront = spotLight(RIG.interiorFront, LIGHTS.interiorFront, below(LIGHTS.interiorFront, DATUM.FLOOR_Y), angle, penumbra, world);
  const interiorCounter = spotLight(RIG.interiorCounter, LIGHTS.interiorCounter, below(LIGHTS.interiorCounter, DATUM.FLOOR_Y), angle, penumbra, world);
  const interiorRear = spotLight(RIG.interiorRear, LIGHTS.interiorRear, below(LIGHTS.interiorRear, DATUM.FLOOR_Y), angle, penumbra, world);

  // L6 canopy spill: a soft mint cone under the canopy, onto the entrance paving.
  const canopy = spotLight(RIG.canopy, LIGHTS.canopy, LIGHTS.canopyTarget, RIG.canopy.angle, RIG.canopy.penumbra, world);

  // L7 vending spill; L8 sodium LED head over the crossing and L9 back-door lamp (cut-off cones, see RIG).
  const vending = pointLight(RIG.vending, LIGHTS.vending, world);
  const led = spotLight(RIG.led, LIGHTS.led, RIG.led.target, RIG.led.angle, RIG.led.penumbra, world);
  const backDoor = spotLight(RIG.backDoor, LIGHTS.backDoor, below(LIGHTS.backDoor, DATUM.WALK_Y), RIG.backDoor.angle, RIG.backDoor.penumbra, world);

  return {
    lights: { sky, moon, interiorFront, interiorCounter, interiorRear, canopy, vending, led, backDoor },
    // Slow sodium flicker: a pure function of t, steady under reduced motion.
    update({ t, reducedMotion }) {
      const flicker = reducedMotion ? 0 : Math.sin(t * RIG.led.flickerSpeed) * RIG.led.flickerAmount;
      led.intensity = RIG.led.intensity + flicker;
    },
  };
}
