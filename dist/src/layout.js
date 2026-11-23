// layout.js — shared dimensions of the diorama and the masks derived from them (layout v2).
//
// World units are metres; y is up; the 14 × 14 plinth is centred on the origin. +z is the front
// road (south), +x the side lane (east). The shop's glazed corner faces +x/+z.
//
// NEW CODE IMPORTS { L } AND THE HELPERS (FINAL_SPEC §3.5). Rule: a coordinate used by two or more
// modules lives here; a coordinate used by one module may stay in that module.
//
//   L                        deep-frozen table of the polished layout (datums, plinth, walk, curbs,
//                            lane, crossing, shop, fascia, canopy, lights, signal, LED lamp, poles,
//                            vending, bikes, back door, bus stop, interior rows, effect masks, camera)
//     L.DATUM.*              y datums: ROAD_Y .0105, MARK_Y .0145, WATER_Y .018, PUDDLE_Y .019,
//                            ROAD_FX_Y .021, ROAD_RIPPLE_Y .020, WALK_Y .203 (paver top), WALK_FX_Y .209,
//                            WALK_RIPPLE_Y .207, CURB_TOP .215, FAR_WALK_Y .206, FAR_CURB_TOP .218,
//                            FLOOR_Y .389, DOOR_HEAD 2.515, TRANSOM [2.54, 2.59], CEILING_Y 3.38,
//                            CANOPY_Y [underside, top], WALL_TOP 3.83, SLAB_TOP 3.99, ROOF_TOP 4.06,
//                            PARAPET_TOP 4.235, COPING_TOP 4.265
//     L.MASKS.*              axis-aligned regions { x0?, x1?, y0?, y1?, z0?, z1? } (strict bounds,
//                            missing bound = open) for glslInside/glslInsideAny/insideXZ/insideBox
//     L.CAMERA.*             boxes as { x: [lo, hi], y: [lo, hi], z: [lo, hi] } (insideBox accepts both forms)
//   onWalk(x, z) → bool      on raised pavement: the main pavement polygon minus the corner arc and the
//                            near ramp notch, or the far walk minus the far ramp
//   insideBox(b, x, y, z)    point in a region (either box form); y is ignored when b has no y bounds
//   glslFloat(n) · glslInside(v, region) · glslInsideAny(v, regions) · insideXZ(region, x, z)
//
// Glyph coverage of label text is checked offline with spec/_glyphcheck.py against the full label
// font (decision D8); there is no glyph list in the runtime code.

// Helpers ---------------------------------------------------------------------
function deepFreeze(object) {
  for (const value of Object.values(object)) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) deepFreeze(value);
  }
  return Object.freeze(object);
}

// Layout v2 (FINAL_SPEC §3.5) ---------------------------------------------------
export const L = deepFreeze({
  DATUM: {
    ROAD_Y: 0.0105,
    MARK_Y: 0.0145,
    WATER_Y: 0.018,
    PUDDLE_Y: 0.019,
    ROAD_FX_Y: 0.021,
    ROAD_RIPPLE_Y: 0.020,
    WALK_Y: 0.203,
    WALK_FX_Y: 0.209,
    WALK_RIPPLE_Y: 0.207,
    CURB_TOP: 0.215,
    FAR_WALK_Y: 0.206,
    FAR_CURB_TOP: 0.218,
    FLOOR_Y: 0.389,
    DOOR_HEAD: 2.515,
    TRANSOM: [2.54, 2.59],
    CEILING_Y: 3.38,
    CANOPY_Y: [3.2825, 3.3575],
    WALL_TOP: 3.83,
    SLAB_TOP: 3.99,
    ROOF_TOP: 4.06,
    PARAPET_TOP: 4.235,
    COPING_TOP: 4.265,
  },
  PLINTH: { half: 7, size: 14, top: -0.02, baseSize: 13.82, asphaltSize: 13.99, edge: 6.995 },
  WALK: {
    slabTop: 0.191,
    frontEdgeZ: 1.94,
    rightEdgeX: 3.80,
    outer: -6.995,
    corner: { cx: 3.30, cz: 1.44, r: 0.50 },
    notch: { x0: 3.55, z0: -1.65, z1: -0.05 },
  },
  CURB: { w: 0.20, h: 0.2045, top: 0.215, block: 0.60, joint: 0.008, frontFaceZ: 2.14, rightFaceX: 4.00, cornerR: 0.70 },
  FAR: { curbX0: 6.45, curbW: 0.12, curbTop: 0.218, walkX0: 6.45, walkX1: 7.0, walkTop: 0.206, walkZEnd: 1.70 },
  LANE: { x0: 4.00, x1: 6.45, mid: 5.225 },
  FRONT_ROAD: { z0: 2.14, z1: 7.0, centreZ: 5.0, edgeLineZ: 2.62 },
  CROSSING: {
    z0: -1.65,
    z1: -0.05,
    zMid: -0.85,
    stripesX: [4.325, 5.225, 6.125],
    stripeW: 0.45,
    stripeD: 1.50,
    stopLineZ: 0.75,
    stopLineD: 0.30,
    rampNear: [3.55, 4.02],
    rampFar: [6.45, 6.91],
    tactileX: 3.40,
    tactileZ: [-1.50, -1.20, -0.90, -0.60, -0.30],
  },
  SHOP: {
    x0: -4.94,
    x1: 2.95,
    z0: -4.94,
    z1: 0.70,
    glazeZ: 0.783,
    glazeX: 2.899,
    mullionsX: [-4.83, -2.33, -0.36, 1.84, 2.86],
    mullionsZ: [-3.69, -1.52, 0.73],
    fixedBays: [[-3.58, 2.4], [-1.345, 1.87], [2.34, 0.91]],
    sideBays: [[-2.60, 2.06], [-0.40, 2.12]],
    door: { centreX: 0.74, closedX: [0.20, 1.27], travel: 0.93, z: 0.907, leafW: 1.02, stile: 0.042, glassY: [0.42, 2.505] },
    inner: { x0: -4.78, x1: 2.79, z0: -4.78, z1: 0.70 },
    // Doorway threshold between the doorway mullion centres (top = DATUM.FLOOR_Y) and the entrance mat in
    // front of it (top 32 mm over WALK_Y): shop.js builds both, effects.js lays the window spill on them.
    threshold: { x0: -0.36, x1: 1.84, z0: 0.72, z1: 0.96, top: 0.389 },
    mat: { x0: -0.275, x1: 1.755, z0: 0.93, z1: 1.57, top: 0.235 },
    // Front end of the solid right wall (the pier behind the counter); the side glazing starts here.
    rightPierZ1: -3.725,
  },
  FASCIA: { y0: 3.415, y1: 4.005, frontX1: 3.215, stripFrontX1: 3.225, stripRightZ1: 1.043 },
  // Canopy decks as built: they start at the glazing's outer faces (front z .82, side x 2.95), and the
  // right deck runs on to the front deck's inner edge (z .82), so the corner of the L is closed.
  CANOPY: {
    front: { x0: -5.04, x1: 3.375, z0: 0.82, z1: 1.425, lipZ: 1.59 },
    right: { x0: 2.95, x1: 3.375, z0: -3.63, z1: 0.82, lipX: 3.415 },
    dripFrontZ: 1.63,
    dripRightX: 3.46,
    dripTop: 3.28,
  },
  LIGHTS: {
    moonDir: [-7, 12, 6],
    interiorFront: [-1.6, 3.20, 0.0],
    interiorCounter: [1.4, 3.20, -2.0],
    interiorRear: [-2.0, 3.20, -3.1],
    canopy: [-1, 3.12, 1.5],
    canopyTarget: [-1, 0.2, 1.9],
    vending: [-5.86, 1.25, 1.25],
    led: [5.80, 4.90, -1.80],
    backDoor: [1.98, 2.40, -5.30],
  },
  SIGNAL: {
    x: 6.725,
    z: -2.05,
    poleH: 5.0,
    armY: 4.45,
    armX1: 5.40,
    lantern: [5.25, 4.38, -2.05],
    lensX0: 4.96,
    lensStep: 0.29,
    lensZ: -1.91,
  },
  // pool: centre (x, z) of the sodium pool on the crossing (the LED spot's aim and its ground decal).
  LED_LAMP: { head: [5.80, 5.13, -2.05], lens: [5.80, 5.075, -2.05], halo: [5.80, 5.02, -2.05], pool: [5.6, -1.1] },
  // Pole D's crossarm lies on the inside bisector of the back-left corner (yaw −π/4): across the
  // bisector (π/4) every phase turning at one end of the arm would cross the phase arriving at the other.
  POLES: {
    A: { x: -6.14, z: 2.30, h: 7.21, yaw: 0 },
    D: { x: -6.55, z: -5.40, h: 7.40, yaw: -Math.PI / 4, arm: 1.10 },
    B: { x: 6.725, z: -5.74, h: 7.58, yaw: Math.PI / 2 },
  },
  WEATHERHEAD: [1.13, 3.50, -5.12],
  VENDING: {
    w: 0.88,
    h: 1.83,
    d: 0.72,
    z: -0.01,
    frontZ: 0.35,
    A: { x: -6.31, caption: 'DRINKS', body: '#7da9a3' },
    B: { x: -5.41, caption: 'あったかい', body: '#b77980' },
  },
  BIKE: { x: 3.25, y: 0.2067, z: -2.65, yaw: Math.PI / 2 + 0.05, scale: 0.73 },
  STAFF_BIKE: { x: -1.70, z: -6.42, yaw: 0, scale: 0.73 },
  BACK_DOOR: {
    x: 1.98,
    leafZ: -4.952,
    step: { x0: 1.33, x1: 2.63, z0: -5.40, z1: -4.94 },
    canopy: { y: 2.66, z: -5.20, w: 1.40, d: 0.52 },
    lens: [1.98, 2.50, -5.03],
  },
  BUS_STOP: { x: -1.65, z: 1.70 },
  INTERIOR: {
    gondolaX: -2.90,
    gondolaW: 3.10,
    gondolaZ: [-0.58, -1.83, -3.08],
    gondolaDepth: 0.50,
    aisleZ: [0.055, -1.205, -2.455, -3.705],
    fixtureRowsZ: [0.06, -1.205, -2.455, -3.705],
    fixtureX: [-3.35, -1.29, 1.13],
  },
  MASKS: {
    reflectDiscard: [{ x1: 4.00, z1: 2.14 }, { x0: 6.45, z1: 1.70 }],
    rainOcclusion: [
      { x0: -5.08, x1: 3.07, z0: -4.98, z1: 0.73, y1: 4.27 },    // shop + roof + coping
      { x0: -5.10, x1: 3.46, z0: 0.70, z1: 1.66, y1: 3.39 },     // front canopy
      { x0: 2.90, x1: 3.46, z0: -3.66, z1: 0.75, y1: 3.39 },     // right canopy
      { x0: 1.28, x1: 2.68, z0: -5.46, z1: -4.94, y1: 2.69 },    // back-door canopy
    ],
    rippleExclusion: [{ x0: -5.16, x1: 3.50, z0: -5.10, z1: 1.70 }, { x0: 1.28, x1: 2.68, z0: -5.46, z1: -4.90 }],
    gutters: [{ from: [0.55, 2.20], to: [2.60, 2.20] }, { from: [4.08, -3.37], to: [4.08, -1.95] }],
  },
  CAMERA: {
    TARGET_BOUNDS: { x: [-6.4, 6.6], y: [0.35, 4.2], z: [-6.2, 6.4] },
    // canopyRight also covers the right fascia and its cap, which run on to z −4.905 outside shell.x.
    COLLIDERS: [
      { name: 'shell', x: [-4.97, 3.07], y: [0, 4.27], z: [-4.98, 0.97] },
      { name: 'canopyFront', x: [-5.11, 3.46], y: [3.25, 4.30], z: [0.62, 1.67] },
      { name: 'canopyRight', x: [2.90, 3.46], y: [3.25, 4.30], z: [-4.95, 0.75] },
      { name: 'vending', x: [-6.76, -4.96], y: [0.2, 2.08], z: [-0.38, 0.36] },
    ],
    SHOP_INTERIOR: { x: [-4.78, 2.79], y: [0.39, 3.38], z: [-4.78, 0.70] },
    FRAMING: {
      FULL: {
        boxes: [
          { x: [-7, 7], y: [-0.725, 0], z: [-7, 7] },
          { x: [-5.11, 3.46], y: [0, 4.27], z: [-4.98, 1.67] },
        ],
        points: [[-6.14, 7.45, 2.30], [6.725, 7.80, -5.74], [-6.55, 7.62, -5.40], [5.80, 5.20, -2.05]],
      },
      SUBJECT: {
        boxes: [
          { x: [-6.6, 7.0], y: [-0.72, 0.2], z: [-5.6, 6.0] },
          { x: [-5.11, 3.46], y: [0, 4.98], z: [-4.98, 1.67] },
        ],
      },
    },
  },
});

// Pavement test -----------------------------------------------------------------
// True on raised pavement: the main pavement polygon (x ≤ WALK.rightEdgeX, z ≤ WALK.frontEdgeZ, inside
// the plinth edge) minus the near ramp notch and the part of the corner outside its arc, or the far
// walk (x ≥ FAR.walkX0, z ≤ FAR.walkZEnd) minus the far ramp. Bounds are inclusive.
export function onWalk(x, z) {
  const { WALK, FAR, CROSSING, PLINTH } = L;
  const inCrossingBand = z > CROSSING.z0 && z < CROSSING.z1;
  const onMain = x >= -PLINTH.edge && x <= WALK.rightEdgeX && z >= -PLINTH.edge && z <= WALK.frontEdgeZ;
  if (onMain) {
    const inNotch = x > WALK.notch.x0 && inCrossingBand;
    const { cx, cz, r } = WALK.corner;
    const outsideCorner = x > cx && z > cz && Math.hypot(x - cx, z - cz) > r;
    return !inNotch && !outsideCorner;
  }
  const onFar = x >= FAR.walkX0 && x <= FAR.walkX1 && z >= -PLINTH.half && z <= FAR.walkZEnd;
  if (onFar) {
    const onFarRamp = x < CROSSING.rampFar[1] && inCrossingBand;
    return !onFarRamp;
  }
  return false;
}

// Point-in-region test. Accepts { x0, x1, y0, y1, z0, z1 } (strict, a missing bound is open) and
// { x: [lo, hi], y: [lo, hi], z: [lo, hi] } (inclusive) regions; pass y = undefined to ignore y.
export function insideBox(b, x, y, z) {
  const coords = { x, y, z };
  for (const axis of ['x', 'y', 'z']) {
    const v = coords[axis];
    if (v === undefined) continue;
    const span = b[axis];
    if (Array.isArray(span)) {
      if (v < span[0] || v > span[1]) return false;
      continue;
    }
    const lo = b[axis + '0'];
    const hi = b[axis + '1'];
    if (lo !== undefined && !(v > lo)) return false;
    if (hi !== undefined && !(v < hi)) return false;
  }
  return true;
}

// Mask helpers ----------------------------------------------------------------
// GLSL float literal (always with a decimal point; GLSL ES 3 has no implicit int → float).
export function glslFloat(n) {
  return Number.isInteger(n) ? n.toFixed(1) : String(n);
}

// GLSL condition "v is inside region", e.g. glslInside('p', L.MASKS.rainOcclusion[0]).
export function glslInside(v, region) {
  const terms = [];
  for (const axis of ['x', 'z', 'y']) {
    const lo = region[axis + '0'];
    const hi = region[axis + '1'];
    if (lo !== undefined) terms.push(`${v}.${axis} > ${glslFloat(lo)}`);
    if (hi !== undefined) terms.push(`${v}.${axis} < ${glslFloat(hi)}`);
  }
  return '(' + terms.join(' && ') + ')';
}

// GLSL condition "v is inside any of the regions".
export function glslInsideAny(v, regions) {
  return regions.map((r) => glslInside(v, r)).join(' || ');
}

// JS test on the ground plane (y bounds are ignored).
export function insideXZ(region, x, z) {
  return (region.x0 === undefined || x > region.x0)
    && (region.x1 === undefined || x < region.x1)
    && (region.z0 === undefined || z > region.z0)
    && (region.z1 === undefined || z < region.z1);
}
