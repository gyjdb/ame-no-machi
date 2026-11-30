// camera.js — the camera rig of 雨の街: perspective camera, OrbitControls, framing per aspect, the
// six presets and the flights between them, focus on double-click / double-tap, pan limits and
// collision, keyboard access, the roof cut-away signal, the intro settle and the idle drift.
// Owner: WP-product (FINAL_SPEC §4.5 PR-06..PR-12, PR-16, PR-19; contract §5 C-10).
//
// EXPORTS
//   createCamera() → PerspectiveCamera (near/far are set every frame by the rig)
//   createCameraRig(ctx) → rig
//     ctx   { camera, renderer, scene, L, reducedMotion (kept current by main.js), frozen,
//             copy: { presets: { hero, street, window, overhead, back, aisle } }   preset names (index.html),
//             announce(text)   writes the keyboard preset name into the live region,
//             interiorFixtures   built floor footprints for the customer-view collision,
//             onSingleTap()    opens or dismisses the touch view chooser after a confirmed single tap,
//             idle: bool       idle drift allowed (main.js: not under ?t, ?debug, ?idle=0) }
//     rig   { controls, update(f), onResize(cssWidth, cssHeight), home(opts), flyTo(preset | pose, opts),
//             setView(position[3], target[3], fov?), getView(), focusAtClient(x, y), presets,
//             presetPose(name), prepareIntro(enabled), startIntro(), interrupt(), colliders, state }
//     update(f) runs first in the frame. It moves the camera (flight, intro, drift, OrbitControls,
//     target clamp, collision, near plane) and writes f.distance, f.cutaway and f.cameraMoved.
//     colliders: the padded L.CAMERA.COLLIDERS boxes ({ name, min, max }; read-only).
//
// BEHAVIOUR (numbers in the constant blocks below)
//   Home         exact fit per aspect, re-fitted on resize while the view is pristine (nobody has moved
//                it since the last home); otherwise the camera stays. Point sets: wide = FULL; short
//                landscape = SUBJECT + the FULL boxes (the whole stand); tall = SUBJECT + FULL (stand,
//                shell and pole tops, so no pole or plinth corner is cut by the frame edge). The fitted
//                target is then slid along the line of sight into L.CAMERA.TARGET_BOUNDS, which leaves
//                the picture unchanged and makes the home pose one the limits can hold.
//   Presets      1/0/Home hero · 2 street · 3 window · 4 overhead · 5 back · 6 aisle. Flights interpolate in orbit
//                space with easeInOutCubic (long sweeps arc outwards); any input cancels a flight where
//                it is (no snap). Reduced motion replaces a flight with a 160 ms opacity-dip cut.
//   Focus        double-click / double-tap raycasts layers BASE + DETAIL and flies to the hit; a miss
//                flies home.
//   Limits       distance 1.25 … 1.35 × home, polar .20 … π/2 − .02, target inside
//                L.CAMERA.TARGET_BOUNDS, azimuth −.17 … 1.75 rad while the target is inside the shop
//                and the camera within 10 m of it (inspecting the interior through the glazing).
//   Collision    L.CAMERA.COLLIDERS padded by .12. OrbitControls keeps the pose the user asked for (the
//                desired pose) and is never shortened by a collision. Each frame the camera is drawn
//                from the desired position moved along the target → camera ray onto the surface of
//                the union of padded boxes when the desired position lies inside it: onto the face it
//                entered through (near face when it came from the target's side, far face when it came
//                from outside) and always onto the far face when the target itself is inside (looking
//                in through the glazing). Continuous while orbiting; an occluded target is allowed
//                (no line-of-sight pull-in). The desired position is restored before the next
//                controls.update(), so the user's distance comes back once the obstacle is passed; a
//                dolly starts from the drawn distance, so zooming has no dead zone at a face.
//   Near plane   clamp(.03 · d, .03, .4), kept under .7 × the distance to the nearest collider.
//                The high-angle floor-plan view sections the front fascia above the doorway.
//   Free mode    setView() drops every limit, the collision and the damping until the next input.
//   Cut-away     f.cutaway = max(smoothstep(46°, 62°, elevation), 1 when the camera is over the roof),
//                smoothed with τ .12 s on f.realDt; it snaps when f.frozen and in free mode.
//
// Every number that only the camera uses lives here; shared boxes come from L.CAMERA. The text the
// rig announces comes from ctx.copy, so this file holds no user-facing strings.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { insideBox } from './layout.js';

const DEG = Math.PI / 180;

// Orbit feel and limits (PR-10) ----------------------------------------------------
const ORBIT = {
  rotateSpeed: 0.6,
  zoomSpeed: 0.9,
  panSpeed: 0.9,
  minDistance: 1.25,
  maxDistanceFactor: 1.35,       // × the fitted home distance
  minPolarAngle: 0.20,
  maxPolarAngle: Math.PI / 2 - 0.02,
  damping: 0.08,                 // per 60 Hz frame; applied as 1 − (1 − .08)^(realDt · 60)
};

// Clip planes: the near plane follows the orbit distance so close-ups never clip (PR-10), and stays
// under `clearance` × the distance to the nearest collider, so a camera resting on a padded collider
// face never slices into the wall behind the pad.
const CLIP = { nearPerMetre: 0.03, nearMin: 0.03, nearMax: 0.4, clearance: 0.7, far: 240 };

// Collision and the shop azimuth window (PR-10). The window applies while the target is inside the
// shop and the camera is within `maxDistance` of it (inspecting the interior through the glazing):
// the fitted home target also lies inside the shop's footprint, and the full orbit must stay free there.
// `skin` keeps the drawn camera a hair outside the face it rests on. Where the padded surface has a
// ledge (overlapping boxes) the drawn arm length can step; a step larger than `step` metres within
// one of `substeps` slices of the frame's motion is eased out with time constant `stepTau` seconds,
// so the camera never pops (a fast but continuous slide along a face is followed exactly).
const COLLISION = { pad: 0.12, skin: 1e-4, substeps: 8, step: 0.15, stepTau: 0.05, minArm: 0.05 };
const SHOP_AZIMUTH = { range: [-0.17, 1.75], maxDistance: 10 };

// Framing per aspect (PR-07). Angles in degrees; [tall, square] pairs are blended by
// k = smoothstep(aspect[0], aspect[1], aspect). Point sets: FULL = L.CAMERA.FRAMING.FULL boxes and
// points; SUBJECT+STAND = SUBJECT boxes + FULL boxes; SUBJECT+FULL = both whole sets.
const FRAMING = {
  wide: { set: 'FULL', azimuth: 35.2, elevation: 24, vfov: 36, margin: 0.06 },
  short: { set: 'SUBJECT+STAND', azimuth: 35.2, elevation: 24, vfov: 36, margin: 0.03 },
  tall: { set: 'SUBJECT+FULL', azimuth: [18, 30], elevation: [33, 26], vfov: [40, 37], margin: 0.02 },
  tallAspect: [0.45, 1.1],
  wideMinAspect: 1.1,
  wideMinHeight: 500,
  iterations: 4,
  target: [0, 1.9, 0],           // starting orbit target, re-centred sideways by the fit
};

// Presets (PR-08). The poses are composed for 16:9. Most tall frames widen and pull back;
// the window close-up stays at the glass to keep the appliances out of the sightline.
const PRESETS = Object.freeze({
  hero: Object.freeze({ home: true }),
  street: Object.freeze({ position: [-3.30, 1.65, 9.05], target: [-0.52, 1.70, 0.85], fov: 40 }),
  window: Object.freeze({ position: [3.20, 2.38, -1.02], target: [1.48, 1.60, -1.90], fov: 37 }),
  aisle: Object.freeze({ position: [0.53, 1.93, -0.45], target: [-2.16, 1.54, -3.31], fov: 56 }),
  overhead: Object.freeze({ fov: 34 }),
  back: Object.freeze({ position: [-6.5, 4.2, -13.5], target: [0.4, 1.6, -5.2], fov: 36 }),
});
const PRESET_KEYS = { 1: 'hero', 0: 'hero', Home: 'hero', 2: 'street', 3: 'window', 4: 'overhead', 5: 'back', 6: 'aisle' };
const PRESET_TALL = { aspect: [0.45, 1.1], referenceAspect: 16 / 9, extraFov: 8, maxPullBack: 1.8 };
// Keep the poster, doorway and umbrella rack together as a phone turns upright.
const STREET_TALL = { verticalFov: 54, minHorizontalFov: 42 };
const AISLE = {
  clearance: 0.15, eyeY: [1.52, 2.95],
  minDistance: 0.55, maxDistance: 5.2,
  portraitTarget: [-1.67, 1.62, -3.76], portraitFov: 60,
};

// Flights: T = clamp(base + perRadian·|Δθ| + perLogRadius·|ln(r1/r0)| + perMetre·|Δtarget|, min, max).
// Long sweeps (a third of a turn and more) arc outwards and upwards mid-flight, so the camera passes
// the shop at a distance instead of grazing its walls: radius × (1 + bulge·a·sin πu), elevation +
// lift·a·sin πu, with a = smoothstep(arcFrom, arcTo, |Δθ|).
const FLIGHT = {
  base: 0.75,
  perRadian: 0.22,
  perLogRadius: 0.35,
  perMetre: 0.04,
  min: 0.8,
  max: 2.0,
  arcFrom: Math.PI / 3,
  arcTo: Math.PI,
  bulge: 0.45,
  lift: 12 * Math.PI / 180,
};
const CUT = { fadeMs: 80 };      // reduced motion: 80 ms out, jump, 80 ms in

// Focus on double-click / double-tap (PR-09).
const FOCUS = {
  closeDistance: 2,              // closer than this the distance is kept
  factor: 0.42,
  minDistance: 1.6,
  maxDistance: 8,
  elevation: [6, 62],            // degrees
  shopAzimuth: [-10, 100],       // degrees, for targets inside the shop seen through the glazing
  shopCutaway: 0.5,
  budgetMs: 16,                  // raycast time budget before the ground-plane fallback
  fallbackPlaneY: 0.2,
  minOpacity: 0.5,
  pickLayers: 0b011,             // BASE + DETAIL
};
const TAP = { maxMs: 250, maxMovePx: 10, doubleMs: 280, doublePx: 24 };

// Keyboard (PR-11).
const KEYS = { orbit: 6 * DEG, tilt: 4.5 * DEG, dolly: 0.85, pan: 0.6 };

// Cut-away signal (PR-12).
const CUTAWAY = { elevation: [46 * DEG, 62 * DEG], footprintPad: 0.5, overRoofY: 4.2, tau: 0.12 };

// Intro settle (PR-16) and idle drift (PR-19).
const INTRO = { distance: 1.12, azimuth: 7 * DEG, elevation: 3 * DEG, duration: 2.6 };
const IDLE = { after: 40, amplitude: 16 * DEG, period: 80, rampIn: 6, minDistance: 5 };

// Helpers -----------------------------------------------------------------------------
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
const easeInOutCubic = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const easeOutCubic = (u) => 1 - Math.pow(1 - u, 3);

// Signed shortest difference b − a of two angles, in (−π, π].
function angleDelta(a, b) {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}

// Unit vector from the target towards the camera for an azimuth (from +z towards +x) and elevation.
function directionOf(azimuth, elevation) {
  return new THREE.Vector3(
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(azimuth) * Math.cos(elevation),
  );
}

function corners(box) {
  const out = [];
  for (const x of box.x) {
    for (const y of box.y) {
      for (const z of box.z) out.push(new THREE.Vector3(x, y, z));
    }
  }
  return out;
}

// Ray (origin o, unit direction d) against an axis-aligned box → [tNear, tFar] or null.
function rayBox(o, d, box) {
  let t0 = -Infinity;
  let t1 = Infinity;
  for (const axis of ['x', 'y', 'z']) {
    const lo = box.min[axis];
    const hi = box.max[axis];
    if (Math.abs(d[axis]) < 1e-12) {
      if (o[axis] < lo || o[axis] > hi) return null;
      continue;
    }
    const a = (lo - o[axis]) / d[axis];
    const b = (hi - o[axis]) / d[axis];
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  return t0 <= t1 ? [t0, t1] : null;
}

// Camera --------------------------------------------------------------------------------
export function createCamera() {
  return new THREE.PerspectiveCamera(FRAMING.wide.vfov, 16 / 9, CLIP.nearMax, CLIP.far);
}

// Rig ------------------------------------------------------------------------------------
export function createCameraRig(ctx) {
  const { camera, renderer, scene, L } = ctx;
  const canvas = renderer.domElement;
  const frozen = !!ctx.frozen;

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = ORBIT.damping;
  controls.rotateSpeed = ORBIT.rotateSpeed;
  controls.zoomSpeed = ORBIT.zoomSpeed;
  controls.panSpeed = ORBIT.panSpeed;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.zoomToCursor = true;
  controls.minDistance = ORBIT.minDistance;
  controls.minPolarAngle = ORBIT.minPolarAngle;
  controls.maxPolarAngle = ORBIT.maxPolarAngle;

  // The pose OrbitControls owns (desired) and the drawn camera position (desired moved out of the
  // colliders). Between frames camera.position holds the drawn position.
  const desired = camera.position.clone();
  const drawn = camera.position.clone();
  let resizePreset = null;
  let inAisle = false;
  let planSection = false;
  let cutTimer = 0;

  // OrbitControls also calls update() from its own pointer, wheel and touch handlers, between frames,
  // when camera.position holds the drawn (collision-resolved) position. Every update therefore starts
  // from the desired pose, except a dolly (wheel, pinch, keys), which starts from the drawn one so that
  // zooming acts on what is on screen and never builds up behind a face; the result is the new
  // desired pose. The prototype method is looked up per call (the harness may wrap it later).
  controls.update = function update(...args) {
    camera.position.copy(this._scale !== 1 ? drawn : desired);
    const result = OrbitControls.prototype.update.apply(this, args);
    desired.copy(camera.position);
    return result;
  };

  // Padded collider boxes and the other shared regions.
  const colliders = L.CAMERA.COLLIDERS.map((c) => ({
    name: c.name,
    min: new THREE.Vector3(c.x[0] - COLLISION.pad, c.y[0] - COLLISION.pad, c.z[0] - COLLISION.pad),
    max: new THREE.Vector3(c.x[1] + COLLISION.pad, c.y[1] + COLLISION.pad, c.z[1] + COLLISION.pad),
  }));
  const bounds = L.CAMERA.TARGET_BOUNDS;
  const targetMin = new THREE.Vector3(bounds.x[0], bounds.y[0], bounds.z[0]);
  const targetMax = new THREE.Vector3(bounds.x[1], bounds.y[1], bounds.z[1]);
  const targetBox = { min: targetMin, max: targetMax };
  const shopInterior = L.CAMERA.SHOP_INTERIOR;
  const aisleEye = new THREE.Vector3();
  const aisleStep = new THREE.Vector3();
  const aisleObstacles = [];
  let aisleEyeValid = false;
  // Customers can use the three cross aisles as well as the approach to the till;
  // the continuing line of the service counter and the cold cases bounds the staff area.
  const inside = L.SHOP.inner;
  const aisleMin = new THREE.Vector3(inside.x0 + AISLE.clearance, AISLE.eyeY[0], inside.z0 + AISLE.clearance);
  const aisleMax = new THREE.Vector3(inside.x1 - AISLE.clearance, AISLE.eyeY[1], inside.z1 - AISLE.clearance);
  const floorPlan = corners({
    x: shopInterior.x,
    y: [L.DATUM.FLOOR_Y, L.DATUM.DOOR_HEAD],
    z: [L.SHOP.inner.z0, L.SHOP.threshold.z1],
  });
  const fullBoxes = L.CAMERA.FRAMING.FULL.boxes.flatMap(corners);
  const fullPoints = L.CAMERA.FRAMING.FULL.points.map((p) => new THREE.Vector3(...p));
  const subjectBoxes = L.CAMERA.FRAMING.SUBJECT.boxes.flatMap(corners);
  const framingSets = {
    FULL: [...fullBoxes, ...fullPoints],
    'SUBJECT+STAND': [...subjectBoxes, ...fullBoxes],
    'SUBJECT+FULL': [...subjectBoxes, ...fullBoxes, ...fullPoints],
  };

  const state = {
    width: 1,
    height: 1,
    aspect: 1,
    home: null,                  // { target, radius, theta, phi, fov, position }
    pristine: true,
    free: false,
    motion: null,                // { kind, from, to, t, T, ease, home }
    cutaway: 0,
    snapCutaway: true,
    introPose: null,
    introEnabled: false,
    idleTime: 0,
    drift: null,                 // { theta0, tau }
    pendingDolly: 0,             // keyboard dolly still to apply (log scale)
    lastPointerType: 'mouse',
    contact: null,               // collision: null | 'near' | 'far' face the drawn camera rests on
  };
  state.desired = desired;       // read-only views for the debug API and tests
  state.drawn = drawn;
  const savedLimits = {};
  const last = { position: new THREE.Vector3(NaN, NaN, NaN), quaternion: new THREE.Quaternion(), fov: 0, aspect: 0 };

  // Poses: { target, radius, theta, phi, fov } in OrbitControls' spherical convention ----------
  function poseFromView(position, target, fov) {
    const p = new THREE.Vector3(...position);
    const t = new THREE.Vector3(...target);
    const s = new THREE.Spherical().setFromVector3(p.sub(t));
    return { target: t, radius: s.radius, theta: s.theta, phi: s.phi, fov };
  }

  function currentPose() {
    const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    return { target: controls.target.clone(), radius: s.radius, theta: s.theta, phi: s.phi, fov: camera.fov };
  }

  function positionOf(pose) {
    const s = new THREE.Spherical(pose.radius, pose.phi, pose.theta).makeSafe();
    return new THREE.Vector3().setFromSpherical(s).add(pose.target);
  }

  function applyPose(pose) {
    controls.target.copy(pose.target);
    camera.position.copy(positionOf(pose));
    if (camera.fov !== pose.fov) {
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(controls.target);
    desired.copy(camera.position);
    drawn.copy(camera.position);
  }

  // Orbit-space interpolation; `arc` (0..1) bows the path outwards and upwards in the middle.
  function lerpPose(a, b, u, arc = 0) {
    const bow = arc * Math.sin(Math.PI * u);
    return {
      target: a.target.clone().lerp(b.target, u),
      radius: Math.exp(lerp(Math.log(a.radius), Math.log(b.radius), u)) * (1 + FLIGHT.bulge * bow),
      theta: a.theta + angleDelta(a.theta, b.theta) * u,
      phi: Math.max(ORBIT.minPolarAngle, lerp(a.phi, b.phi, u) - FLIGHT.lift * bow),
      fov: lerp(a.fov, b.fov, u),
    };
  }

  // Framing (PR-07) ------------------------------------------------------------------------
  function framingFor(width, height) {
    const aspect = width / height;
    if (aspect >= FRAMING.wideMinAspect) return height >= FRAMING.wideMinHeight ? FRAMING.wide : FRAMING.short;
    const k = smooth(FRAMING.tallAspect[0], FRAMING.tallAspect[1], aspect);
    const t = FRAMING.tall;
    return {
      set: t.set,
      azimuth: lerp(t.azimuth[0], t.azimuth[1], k),
      elevation: lerp(t.elevation[0], t.elevation[1], k),
      vfov: lerp(t.vfov[0], t.vfov[1], k),
      margin: t.margin,
    };
  }

  // Exact fit: the distance at which every point lies inside (1 − margin) of the frame, with the
  // target re-centred sideways on the projected bounds; 4 iterations converge to < 1 mm.
  function fit(points, spec, aspect) {
    const dir = directionOf(spec.azimuth * DEG, spec.elevation * DEG);
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
    const up = new THREE.Vector3().crossVectors(dir, right);
    const tanV = Math.tan(spec.vfov * DEG / 2);
    const tanH = tanV * aspect;
    const target = new THREE.Vector3(...FRAMING.target);
    const v = new THREE.Vector3();
    let distance = 30;
    for (let i = 0; i < FRAMING.iterations; i++) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of points) {
        v.subVectors(p, target);
        const depth = distance - v.dot(dir);
        const x = v.dot(right) / (depth * tanH);
        const y = v.dot(up) / (depth * tanV);
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
      target.addScaledVector(right, (minX + maxX) / 2 * distance * tanH);
      target.addScaledVector(up, (minY + maxY) / 2 * distance * tanV);
      let need = 0;
      for (const p of points) {
        v.subVectors(p, target);
        const sideways = Math.max(Math.abs(v.dot(right)) / ((1 - spec.margin) * tanH), Math.abs(v.dot(up)) / ((1 - spec.margin) * tanV));
        need = Math.max(need, v.dot(dir) + sideways);
      }
      distance = need;
    }
    return { target, distance, dir };
  }

  // The fit centres the target on the projected bounds, which can put it outside TARGET_BOUNDS (short
  // landscape frames centre it below the pavement). Sliding it along the line of sight (target + s·dir,
  // distance − s) keeps the camera position and the picture exactly the same; the smallest |s| that
  // reaches the bounds is used. If the line of sight misses the bounds the target is clamped instead.
  function slideIntoBounds(target, dir, distance) {
    const span = rayBox(target, dir, targetBox);
    if (!span) return { target: target.clone().clamp(targetMin, targetMax), distance };
    const s = span[0] > 0 ? span[0] : span[1] < 0 ? span[1] : 0;
    return { target: target.clone().addScaledVector(dir, s), distance: distance - s };
  }

  function framedPose(points, spec, aspect) {
    const fitted = fit(points, spec, aspect);
    const { target, distance } = slideIntoBounds(fitted.target, fitted.dir, fitted.distance);
    const position = fitted.target.clone().addScaledVector(fitted.dir, fitted.distance);
    const pose = poseFromView(position.toArray(), target.toArray(), spec.vfov);
    return { ...pose, position, framing: spec.set, fitDistance: fitted.distance, slide: fitted.distance - distance };
  }

  function computeHome(width, height) {
    const spec = framingFor(width, height);
    return framedPose(framingSets[spec.set], spec, width / height);
  }

  // Presets (PR-08) ---------------------------------------------------------------------------
  function presetPose(name) {
    const preset = PRESETS[name];
    if (!preset) throw new Error('camera: unknown preset ' + name);
    if (preset.home) return { ...state.home, target: state.home.target.clone() };
    if (name === 'overhead') {
      // Turn the long dimension of the floor along the phone screen; keep the entrance in view.
      const azimuth = 90 * (1 - smooth(0.73, 1.04, state.aspect));
      return framedPose(floorPlan, { azimuth, elevation: 76, vfov: preset.fov, margin: 0.055 }, state.aspect);
    }
    const pose = poseFromView(preset.position, preset.target, preset.fov);
    if (state.aspect >= PRESET_TALL.aspect[1]) return pose;
    // Tall frame: a wider field of view, then pull back until the 16:9 width is covered again.
    const k = smooth(PRESET_TALL.aspect[0], PRESET_TALL.aspect[1], state.aspect);
    if (name === 'aisle') {
      const target = new THREE.Vector3(...AISLE.portraitTarget).lerp(pose.target, k);
      return poseFromView(preset.position, target.toArray(), lerp(AISLE.portraitFov, preset.fov, k));
    }
    if (name === 'street') {
      pose.fov = lerp(STREET_TALL.verticalFov, preset.fov, k);
      const halfWidth = state.aspect * Math.tan(pose.fov * DEG / 2);
      pose.radius *= Math.max(1, Math.tan(STREET_TALL.minHorizontalFov * DEG / 2) / halfWidth);
      return pose;
    }
    const fov = preset.fov + PRESET_TALL.extraFov * (1 - k);
    pose.fov = fov;
    if (name === 'window') return pose;
    const wanted = Math.tan(preset.fov * DEG / 2) * PRESET_TALL.referenceAspect;
    const have = Math.tan(fov * DEG / 2) * state.aspect;
    const pull = clamp(wanted / have, 1, PRESET_TALL.maxPullBack);
    pose.radius *= lerp(pull, 1, k);
    return pose;
  }

  function flightDuration(a, b) {
    const t = FLIGHT.base
      + FLIGHT.perRadian * Math.abs(angleDelta(a.theta, b.theta))
      + FLIGHT.perLogRadius * Math.abs(Math.log(b.radius / a.radius))
      + FLIGHT.perMetre * a.target.distanceTo(b.target);
    return clamp(t, FLIGHT.min, FLIGHT.max);
  }

  // Motion control ------------------------------------------------------------------------------
  // Clears OrbitControls' damped momentum (r180 internals) so a flight or a cut starts from rest.
  function zeroMomentum() {
    controls._sphericalDelta.set(0, 0, 0);
    controls._panOffset.set(0, 0, 0);
    controls._scale = 1;
    state.pendingDolly = 0;
  }

  function enterFree() {
    if (!state.free) {
      for (const key of ['minDistance', 'maxDistance', 'minPolarAngle', 'maxPolarAngle', 'enableDamping']) savedLimits[key] = controls[key];
    }
    state.free = true;
    controls.minDistance = 0.05;
    controls.maxDistance = 500;
    controls.minPolarAngle = 0;
    controls.maxPolarAngle = Math.PI;
    controls.minAzimuthAngle = -Infinity;
    controls.maxAzimuthAngle = Infinity;
    controls.enableDamping = false;
  }

  function exitFree() {
    if (!state.free) return;
    state.free = false;
    Object.assign(controls, savedLimits);
  }

  // Any user input: stops a flight, the intro or the drift where they are, and leaves free mode.
  function interrupt() {
    if (cutTimer) {
      clearTimeout(cutTimer);
      cutTimer = 0;
      canvas.style.transition = '';
      canvas.style.opacity = '';
    }
    resizePreset = null;
    state.motion = null;
    state.drift = null;
    state.idleTime = 0;
    exitFree();
  }

  function startMotion(to, { kind = 'flight', duration, ease = easeInOutCubic, home = false } = {}) {
    const from = currentPose();
    zeroMomentum();
    const arc = smooth(FLIGHT.arcFrom, FLIGHT.arcTo, Math.abs(angleDelta(from.theta, to.theta)));
    state.motion = { kind, from, to, t: 0, T: duration ?? flightDuration(from, to), ease, home, arc };
  }

  // Reduced motion: an opacity dip instead of a flight; the camera never shows an in-between pose.
  function setAisle(active) {
    inAisle = active;
    aisleEyeValid = false;
    if (active && !aisleObstacles.length) {
      for (const f of ctx.interiorFixtures ?? []) {
        const margin = AISLE.clearance;
        aisleObstacles.push({
          min: new THREE.Vector3(f.x0 - margin, -Infinity, f.z0 - margin),
          max: new THREE.Vector3(f.x1 + margin, Infinity, f.z1 + margin),
        });
        if (f.name === 'counter-return') aisleMax.x = f.x0 - margin;
        if (f.name === 'refrigerator-drink') aisleMin.z = f.z1 + margin;
      }
    }
    controls.minDistance = active ? AISLE.minDistance : ORBIT.minDistance;
    controls.maxDistance = active ? AISLE.maxDistance : ORBIT.maxDistanceFactor * state.home.radius;
    state.contact = null;
  }

  function cutTo(pose, home, aisle) {
    zeroMomentum();
    canvas.style.transition = `opacity ${CUT.fadeMs}ms linear`;
    canvas.style.opacity = '0';
    cutTimer = setTimeout(() => {
      setAisle(aisle);
      applyPose(resizePreset ? presetPose(resizePreset) : home ? presetPose('hero') : pose);
      snapArm();
      state.pristine = home;
      state.snapCutaway = true;
      canvas.style.opacity = '';
      cutTimer = setTimeout(() => {
        canvas.style.transition = '';
        cutTimer = 0;
      }, CUT.fadeMs + 20);
    }, CUT.fadeMs);
  }

  // Flies to a preset name or a pose ({ position, target, fov } arrays, or an orbit pose).
  function flyTo(dest, opts = {}) {
    const name = typeof dest === 'string' ? dest : null;
    const pose = name ? presetPose(name) : dest.position ? poseFromView(dest.position, dest.target, dest.fov ?? camera.fov) : dest;
    const home = name ? !!PRESETS[name].home : !!opts.home;
    const aisle = name === 'aisle' || (!name && !!opts.inAisle);
    interrupt();
    planSection = name === 'overhead';
    if (name === 'window' || name === 'street' || name === 'aisle' || name === 'overhead') resizePreset = name;
    if (!home) state.pristine = false;
    // Cross the shell with a cut so no flight passes through walls, glazing or shelves.
    if (ctx.reducedMotion || opts.instant || name === 'aisle' || aisle !== inAisle) {
      if (opts.instant) {
        zeroMomentum();
        setAisle(aisle);
        applyPose(pose);
        snapArm();
        state.pristine = home;
        state.snapCutaway = true;
      } else {
        cutTo(pose, home, aisle);
      }
      return pose;
    }
    startMotion(pose, { home, duration: opts.duration });
    return pose;
  }

  function home(opts = {}) {
    return flyTo('hero', opts);
  }

  function selectPreset(name, announce) {
    flyTo(name);
    if (announce) ctx.announce?.(ctx.copy?.presets?.[name] ?? name);
  }

  // Debug / harness view (PR-06): exact pose, free mode until the next input, snapped signals.
  function setView(position, target, fov) {
    interrupt();
    planSection = false;
    zeroMomentum();
    setAisle(false);
    enterFree();
    controls.target.set(...target);
    camera.position.set(...position);
    if (fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(controls.target);
    desired.copy(camera.position);
    controls.update();
    drawn.copy(camera.position);
    state.contact = null;
    snapArm();
    updateClipPlanes();
    state.pristine = false;
    state.snapCutaway = true;
  }

  function getView() {
    return { position: camera.position.toArray(), target: controls.target.toArray(), fov: camera.fov };
  }

  // Focus (PR-09) -------------------------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  const sphere = new THREE.Sphere();

  // Closest pickable hit along the ray, or a ground-plane point when the time budget runs out first.
  function pick() {
    const start = performance.now();
    const ray = raycaster.ray;
    const candidates = [];
    scene.traverseVisible((o) => {
      if (!o.isMesh || !(o.layers.mask & FOCUS.pickLayers)) return;
      const m = o.material;
      if (!m || Array.isArray(m) || (m.transparent && m.opacity < FOCUS.minOpacity)) return;
      const bound = o.isInstancedMesh ? o.boundingSphere : o.geometry.boundingSphere;
      if (!bound) {
        if (o.isInstancedMesh) o.computeBoundingSphere();
        else o.geometry.computeBoundingSphere();
      }
      sphere.copy(o.isInstancedMesh ? o.boundingSphere : o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
      if (sphere.containsPoint(ray.origin)) {
        candidates.push({ o, t: 0 });
        return;
      }
      const hit = ray.intersectSphere(sphere, new THREE.Vector3());
      if (hit) candidates.push({ o, t: hit.distanceTo(ray.origin) });
    });
    candidates.sort((a, b) => a.t - b.t);
    let best = null;
    let timedOut = false;
    const hits = [];
    for (const c of candidates) {
      if (best && c.t > best.distance) break;
      if (performance.now() - start > FOCUS.budgetMs) {
        timedOut = true;
        break;
      }
      hits.length = 0;
      c.o.raycast(raycaster, hits);
      for (const h of hits) {
        if (!best || h.distance < best.distance) best = h;
      }
    }
    if (best) return best.point.clone();
    if (!timedOut) return null;
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -FOCUS.fallbackPlaneY);
    const point = ray.intersectPlane(plane, new THREE.Vector3());
    const half = L.PLINTH.half;
    return point && Math.abs(point.x) <= half && Math.abs(point.z) <= half ? point : null;
  }

  // Flies to the scene point under client (x, y); a miss flies home. Returns the hit or null.
  function focusAtClient(x, y) {
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(ndc, camera);
    const hit = pick();
    if (!hit) {
      home();
      return null;
    }
    const now = currentPose();
    const d0 = now.radius;
    const radius = d0 <= FOCUS.closeDistance ? d0 : clamp(FOCUS.factor * d0, FOCUS.minDistance, FOCUS.maxDistance);
    const elevation = clamp(Math.PI / 2 - now.phi, FOCUS.elevation[0] * DEG, FOCUS.elevation[1] * DEG);
    let theta = now.theta;
    if (!inAisle && insideBox(shopInterior, hit.x, hit.y, hit.z) && state.cutaway < FOCUS.shopCutaway) {
      theta = clamp(theta, FOCUS.shopAzimuth[0] * DEG, FOCUS.shopAzimuth[1] * DEG);
    }
    const target = hit.clone().clamp(targetMin, targetMax);
    flyTo({ target, radius, theta, phi: Math.PI / 2 - elevation, fov: camera.fov }, { inAisle });
    return hit;
  }

  // Constraints (PR-10) -----------------------------------------------------------------------
  // Scratch objects for the per-frame constraint passes.
  const scratch = { offset: new THREE.Vector3(), before: new THREE.Vector3(), dir: new THREE.Vector3(), spherical: new THREE.Spherical() };

  function clampTarget() {
    scratch.before.copy(controls.target);
    controls.target.clamp(targetMin, targetMax);
    camera.position.add(scratch.offset.subVectors(controls.target, scratch.before));
  }

  // Collision (see the header). camera.position holds the desired position on entry and the drawn
  // position on exit. Along the target → camera ray the padded boxes cover a few intervals of t (merged
  // where boxes overlap); when the desired distance R falls inside one, the camera is drawn on that
  // interval's near end (it came in from the target's side) or far end (it came in from outside, or
  // the target is inside the interval). The side is kept while the camera stays inside, so the drawn
  // position moves continuously; it is chosen afresh on entry, by the closer end.
  const spans = [];
  // Last frame's ray (unit dir), desired distance R and resolved arm length T, plus the easing offset.
  const arm = { valid: false, dir: new THREE.Vector3(), R: 0, T: 0, blend: 0 };
  state.arm = arm;               // read-only view for tests
  const subDir = new THREE.Vector3();

  // Resolved arm length along `dir` for a desired distance R, given the face the camera rested on.
  function armFor(target, dir, R, side) {
    spans.length = 0;
    for (const box of colliders) {
      const span = rayBox(target, dir, box);
      if (span && span[1] > 0) spans.push(span);
    }
    spans.sort((a, b) => a[0] - b[0]);
    let run = null;
    for (const span of spans) {
      if (run && span[0] <= run[1]) {
        run[1] = Math.max(run[1], span[1]);
        continue;
      }
      if (run && run[0] < R && R < run[1]) break;
      run = [span[0], span[1]];
    }
    if (!run || !(run[0] < R && R < run[1])) return { T: R, side: null };
    let s = side;
    if (run[0] <= 0) s = 'far';
    else if (!s) s = R - run[0] <= run[1] - R ? 'near' : 'far';
    return { T: s === 'near' ? run[0] - COLLISION.skin : run[1] + COLLISION.skin, side: s };
  }

  // Forgets the previous ray: the next frame is placed exactly (after a cut, a setView, a re-fit).
  function snapArm() {
    arm.valid = false;
    arm.blend = 0;
  }

  function resolveCollisions(realDt) {
    const target = controls.target;
    const position = camera.position;
    const dir = scratch.dir.subVectors(position, target);
    const R = dir.length();
    if (R < 1e-6) return;
    dir.divideScalar(R);
    let result;
    let step = 0;
    if (arm.valid) {
      // Walk from last frame's ray to this one in slices: the face choice follows the path, and a
      // ledge shows up as a big change within one slice.
      let side = state.contact;
      let prevT = arm.T;
      let prevR = arm.R;
      for (let k = 1; k <= COLLISION.substeps; k++) {
        const u = k / COLLISION.substeps;
        subDir.copy(arm.dir).lerp(dir, u);
        if (subDir.lengthSq() < 1e-12) subDir.copy(dir);
        subDir.normalize();
        const r = lerp(arm.R, R, u);
        result = armFor(target, k === COLLISION.substeps ? dir : subDir, r, side);
        const jump = (result.T - prevT) - (r - prevR);
        if (Math.abs(jump) > Math.abs(step)) step = jump;
        side = result.side;
        prevT = result.T;
        prevR = r;
      }
    } else {
      result = armFor(target, dir, R, state.contact);
    }
    state.contact = result.side;
    if (Math.abs(step) > COLLISION.step) arm.blend -= step;
    arm.blend *= Math.exp(-realDt / COLLISION.stepTau);
    if (Math.abs(arm.blend) < 1e-5) arm.blend = 0;
    position.copy(target).addScaledVector(dir, Math.max(COLLISION.minArm, result.T + arm.blend));
    arm.valid = true;
    arm.dir.copy(dir);
    arm.R = R;
    arm.T = result.T;
  }

  // Azimuth window while inspecting the interior. The window widens to include the current azimuth,
  // so the camera is never swung round; it only narrows as the camera turns back in.
  function updateAzimuthLimits() {
    const t = controls.target;
    const s = scratch.spherical.setFromVector3(scratch.offset.subVectors(camera.position, t));
    const inspecting = insideBox(shopInterior, t.x, t.y, t.z) && s.radius < SHOP_AZIMUTH.maxDistance;
    if (inAisle || state.free || state.motion || !inspecting || (planSection && s.phi < Math.PI / 2 - CUTAWAY.elevation[1])) {
      controls.minAzimuthAngle = -Infinity;
      controls.maxAzimuthAngle = Infinity;
      return;
    }
    controls.minAzimuthAngle = Math.min(SHOP_AZIMUTH.range[0], s.theta);
    controls.maxAzimuthAngle = Math.max(SHOP_AZIMUTH.range[1], s.theta);
  }

  // Distance from the camera to the nearest unpadded collider box.
  function colliderClearance() {
    const p = camera.position;
    let best = Infinity;
    for (const box of colliders) {
      const dx = Math.max(box.min.x + COLLISION.pad - p.x, 0, p.x - box.max.x + COLLISION.pad);
      const dy = Math.max(box.min.y + COLLISION.pad - p.y, 0, p.y - box.max.y + COLLISION.pad);
      const dz = Math.max(box.min.z + COLLISION.pad - p.z, 0, p.z - box.max.z + COLLISION.pad);
      best = Math.min(best, Math.hypot(dx, dy, dz));
    }
    return best;
  }

  function updateClipPlanes() {
    const d = camera.position.distanceTo(controls.target);
    const wanted = Math.min(CLIP.nearPerMetre * d, CLIP.clearance * colliderClearance());
    let near = clamp(wanted, CLIP.nearMin, CLIP.nearMax);
    if (planSection) {
      // At plan angles, section the fascia above the doors so the actual threshold is visible.
      // As the camera tilts down the section gives way smoothly to the ordinary exterior view.
      const ray = scratch.offset.copy(camera.position).sub(controls.target).normalize();
      const blend = smooth(0.90, 0.965, ray.y);
      const cut = (camera.position.x - (inside.x0 + inside.x1) / 2) * ray.x
        + (camera.position.y - L.DATUM.DOOR_HEAD - 0.18) * ray.y
        + (camera.position.z - (inside.z0 + inside.z1) / 2) * ray.z;
      near = lerp(near, Math.max(near, cut), blend);
    }
    if (camera.near !== near || camera.far !== CLIP.far) {
      camera.near = near;
      camera.far = CLIP.far;
      camera.updateProjectionMatrix();
    }
  }

  // Keyboard (PR-11) ----------------------------------------------------------------------------
  function isEditable(el) {
    return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  }

  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || isEditable(e.target)) return;
    const key = e.key;
    if (Object.prototype.hasOwnProperty.call(PRESET_KEYS, key)) {
      e.preventDefault();
      selectPreset(PRESET_KEYS[key], true);
      return;
    }
    if (key === 'Escape') {
      interrupt();
      zeroMomentum();
      return;
    }
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    if (arrows[key]) {
      e.preventDefault();
      interrupt();
      state.pristine = false;
      const [x, y] = arrows[key];
      camera.updateMatrix();
      if (e.shiftKey) {
        controls._panLeft(-x * KEYS.pan, camera.matrix);
        controls._panUp(y * KEYS.pan, camera.matrix);
      } else {
        controls._rotateLeft(-x * KEYS.orbit);
        controls._rotateUp(y * KEYS.tilt);
      }
      return;
    }
    const dolly = { '+': -1, '=': -1, PageUp: -1, '-': 1, PageDown: 1 }[key];
    if (dolly) {
      e.preventDefault();
      interrupt();
      state.pristine = false;
      state.pendingDolly += dolly * Math.log(1 / KEYS.dolly);
    }
  }

  // Pointer input: interrupts, double-click (mouse) and double-tap (touch) focus --------------
  const touches = new Map();
  let lastTap = null;
  let singleTapTimer = 0;

  function onPointerDown(e) {
    clearTimeout(singleTapTimer);
    state.lastPointerType = e.pointerType;
    interrupt();
    if (e.pointerType === 'touch') touches.set(e.pointerId, { x: e.clientX, y: e.clientY, time: e.timeStamp, multi: touches.size > 0 });
    if (touches.size > 1) {
      for (const t of touches.values()) t.multi = true;
    }
  }

  function onPointerMove(e) {
    if (e.buttons && e.pointerType !== 'touch') state.pristine = false;
    const t = touches.get(e.pointerId);
    if (t && Math.hypot(e.clientX - t.x, e.clientY - t.y) > TAP.maxMovePx) {
      t.moved = true;
      state.pristine = false;
    }
  }

  function onPointerUp(e) {
    const t = touches.get(e.pointerId);
    touches.delete(e.pointerId);
    if (!t || t.multi || t.moved || e.timeStamp - t.time > TAP.maxMs) {
      lastTap = null;
      return;
    }
    if (lastTap && e.timeStamp - lastTap.time <= TAP.doubleMs && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) <= TAP.doublePx) {
      lastTap = null;
      focusAtClient(e.clientX, e.clientY);
      return;
    }
    lastTap = { x: e.clientX, y: e.clientY, time: e.timeStamp };
    singleTapTimer = setTimeout(() => {
      lastTap = null;
      ctx.onSingleTap?.();
    }, TAP.doubleMs);
  }

  function onDoubleClick(e) {
    if (state.lastPointerType === 'touch') return;
    e.preventDefault();
    focusAtClient(e.clientX, e.clientY);
  }

  canvas.addEventListener('pointerdown', onPointerDown, { capture: true });
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', (e) => {
    touches.delete(e.pointerId);
    clearTimeout(singleTapTimer);
    lastTap = null;
  });
  canvas.addEventListener('dblclick', onDoubleClick);
  canvas.addEventListener('wheel', () => {
    interrupt();
    state.pristine = false;
  }, { capture: true, passive: true });
  controls.addEventListener('start', interrupt);
  window.addEventListener('keydown', onKeyDown);

  // Intro (PR-16) -------------------------------------------------------------------------------
  // Places the camera at the intro's first pose (or at home) before the first frame is drawn.
  function prepareIntro(enabled) {
    state.introEnabled = enabled && !frozen && !ctx.reducedMotion;
    const h = state.home;
    state.introPose = {
      target: h.target.clone(),
      radius: h.radius * INTRO.distance,
      theta: h.theta + INTRO.azimuth,
      phi: h.phi - INTRO.elevation,
      fov: h.fov,
    };
    applyPose(state.introEnabled ? state.introPose : h);
    snapArm();
    state.pristine = true;
    state.snapCutaway = true;
  }

  function startIntro() {
    if (!state.introEnabled || state.motion || state.free) return;
    startMotion(presetPose('hero'), { kind: 'intro', duration: INTRO.duration, ease: easeOutCubic, home: true });
  }

  // Idle drift (PR-19): a slow ±16° pendulum after 40 s without input, faded in over 6 s.
  function updateDrift(f) {
    const allowed = ctx.idle && !ctx.reducedMotion && !f.frozen && !inAisle && !state.free && !state.motion;
    if (!allowed) {
      state.drift = null;
      return;
    }
    state.idleTime += f.realDt;
    const pose = currentPose();
    if (state.idleTime < IDLE.after || pose.radius < IDLE.minDistance) {
      state.drift = null;
      return;
    }
    if (!state.drift) state.drift = { theta0: pose.theta, tau: 0 };
    state.drift.tau += f.realDt;
    const amplitude = IDLE.amplitude * smooth(0, IDLE.rampIn, state.drift.tau);
    pose.theta = state.drift.theta0 + amplitude * Math.sin(2 * Math.PI * state.drift.tau / IDLE.period);
    applyPose(pose);
  }

  // Resize (PR-07) -------------------------------------------------------------------------------
  function onResize(width, height) {
    state.width = width;
    state.height = height;
    state.aspect = width / height;
    camera.aspect = state.aspect;
    camera.updateProjectionMatrix();
    state.home = computeHome(width, height);
    const maxDistance = inAisle ? AISLE.maxDistance : ORBIT.maxDistanceFactor * state.home.radius;
    if (state.free) savedLimits.maxDistance = maxDistance;
    else controls.maxDistance = maxDistance;
    if (cutTimer && canvas.style.opacity === '0') return; // the pending cut uses the resized preset
    if (resizePreset) {
      const pose = presetPose(resizePreset);
      if (state.motion) state.motion.to = pose;
      else {
        applyPose(pose);
        snapArm();
      }
    } else if (state.motion?.home) state.motion.to = presetPose('hero');
    else if (state.pristine && !state.motion && !state.free) {
      applyPose(state.home);
      snapArm();
    }
  }

  // Frame update (C-10) ---------------------------------------------------------------------------
  // Sweep the eye across the fixture footprints. First stop at the nearest face,
  // then use the remaining movement along it; a second face can stop that slide.
  function moveInAisle() {
    camera.position.clamp(aisleMin, aisleMax);
    if (!aisleEyeValid) {
      aisleEye.copy(camera.position);
      aisleEyeValid = true;
    }
    aisleStep.subVectors(camera.position, aisleEye);
    aisleEye.y = camera.position.y;
    aisleStep.y = 0;
    for (let slide = 0; slide < 2 && aisleStep.lengthSq() > 1e-12; slide++) {
      let t = 1;
      let face = null;
      for (const box of aisleObstacles) {
        const { min, max } = box;
        if ((!aisleStep.x && (aisleEye.x <= min.x || aisleEye.x >= max.x)) ||
            (!aisleStep.z && (aisleEye.z <= min.z || aisleEye.z >= max.z))) continue;
        const hit = rayBox(aisleEye, aisleStep, box);
        if (!hit || hit[0] < -1e-8 || hit[0] >= t || hit[1] <= Math.max(0, hit[0]) + 1e-8) continue;
        t = Math.max(0, hit[0]);
        const x = aisleEye.x + aisleStep.x * t;
        face = Math.abs(x - min.x) < 1e-7 || Math.abs(x - max.x) < 1e-7 ? 'x' : 'z';
      }
      aisleEye.addScaledVector(aisleStep, t);
      if (!face) break;
      aisleStep.multiplyScalar(1 - t);
      aisleStep[face] = 0;
    }
    camera.position.copy(aisleEye);
    controls.target.add(scratch.offset.subVectors(camera.position, desired));
    desired.copy(camera.position);
  }

  function update(f) {
    controls.dampingFactor = 1 - Math.pow(1 - ORBIT.damping, Math.max(f.realDt, 1 / 240) * 60);
    camera.position.copy(desired);
    if (state.motion) {
      const m = state.motion;
      m.t += f.realDt;
      const u = Math.min(1, m.t / m.T);
      applyPose(lerpPose(m.from, m.to, m.ease(u), m.arc));
      if (u >= 1) {
        state.motion = null;
        applyPose(m.to);
        if (m.home) state.pristine = true;
      }
    } else {
      updateDrift(f);
    }
    if (state.pendingDolly) {
      const step = Math.abs(state.pendingDolly) < 1e-4 ? state.pendingDolly : state.pendingDolly * controls.dampingFactor * 2;
      controls._scale *= Math.exp(step);
      state.pendingDolly -= step;
    }
    updateAzimuthLimits();
    controls.update();
    // The indoor eye has its own boundaries. Its aim can extend past the shop wall.
    if (!state.free && !inAisle) clampTarget();
    desired.copy(camera.position);
    if (inAisle) {
      moveInAisle();
    } else if (state.free) {
      state.contact = null;
      snapArm();
    } else {
      resolveCollisions(f.realDt);
    }
    drawn.copy(camera.position);
    updateClipPlanes();

    // Signals for the other modules.
    const d = Math.max(1e-6, camera.position.distanceTo(controls.target));
    f.distance = d;
    const elevation = Math.asin(clamp((camera.position.y - controls.target.y) / d, -1, 1));
    let goal = smooth(CUTAWAY.elevation[0], CUTAWAY.elevation[1], elevation);
    const shop = L.SHOP;
    const pad = CUTAWAY.footprintPad;
    const p = camera.position;
    const overRoof = p.y > CUTAWAY.overRoofY && p.x > shop.x0 - pad && p.x < shop.x1 + pad && p.z > shop.z0 - pad && p.z < shop.z1 + pad;
    if (overRoof) goal = 1;
    if (f.frozen || state.free || state.snapCutaway) state.cutaway = goal;
    else state.cutaway += (goal - state.cutaway) * (1 - Math.exp(-f.realDt / CUTAWAY.tau));
    state.snapCutaway = false;
    f.cutaway = state.cutaway;
    f.cameraMoved = !last.position.equals(camera.position)
      || !last.quaternion.equals(camera.quaternion)
      || last.fov !== camera.fov
      || last.aspect !== camera.aspect;
    last.position.copy(camera.position);
    last.quaternion.copy(camera.quaternion);
    last.fov = camera.fov;
    last.aspect = camera.aspect;
  }

  return {
    controls,
    update,
    onResize,
    home,
    flyTo,
    setView,
    getView,
    focusAtClient,
    presets: PRESETS,
    presetPose,
    prepareIntro,
    startIntro,
    interrupt,
    colliders,
    state,
  };
}
