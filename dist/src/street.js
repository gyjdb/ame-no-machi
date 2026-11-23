// street.js — the ground and the street furniture of the diorama.
//
//   buildGround(ctx)     plinth, pavement and pavers, curbs and the corner arc, curb ramps, crossing
//                        landing and tactile tiles, far walk, road markings, drains and covers   → {}
//   buildFurniture(ctx)  corner rails, street-name sign, bus stop, utility poles A–D–B with their
//                        wires, address plate, vehicle and pedestrian signals, LED street light;
//                        paced with kit.pace()                    → Promise of { update(f), wires }
//
// Owner: WP-street (FINAL_SPEC §4.2; contract §5 C-8). Every coordinate shared with another module
// comes from layout.L; numbers only this module uses stay next to the part they build.
//
// update(f)  34 s signal cycle, a pure function of f.t: vehicles green 17 s, amber 3 s, red 14 s.
//            Pedestrians walk inside the vehicle red after a 2 s all-red; their green flashes for the
//            last 3 s, then 2 s all-red. Lamp colours are written only when the state changes, which
//            also calls f.invalidate('reflection'). Every lamp is a kit.markDynamic mesh with an
//            unshared materials.emitter().
// wires      the span wires as THREE.Curve3: mains A → D → B (three phases), telecom A → D → B and the
//            service drop from pole B to the weatherhead (L.WEATHERHEAD).
//
// Layers: pavers, tactile domes and manhole studs are instanced on DETAIL; everything else is BASE.
// Colours come from materials.PALETTE and the shared materials; COLOR holds the few look numbers only
// the street uses.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  world, box, cyl, tube, rod, mesh, item, label, labelPanel, scope, pace, rand, seededRandom, markDynamic, LAYERS, LABEL_FONT,
} from './kit.js';
import { PALETTE, GLOW, EMIT, SIGNAL, emitter, signalColor, toon, metal, dark, teal, cream } from './materials.js';
import { L, insideXZ } from './layout.js';

const { DATUM } = L;

// item() options for the instanced details (pavers, domes, studs).
const DETAIL = Object.freeze({ glow: GLOW.none, layer: LAYERS.DETAIL });

// Look numbers only the street uses.
const COLOR = Object.freeze({
  stripe: '#bcc9c8',        // crossing stripes
  stopLine: '#aebfc0',
  line: '#a3b5b8',          // lane edge lines and centre dashes
  cover: '#3e5669',         // manhole and valve covers
  coverStud: '#627b8c',
  pole: '#7d898f',          // concrete utility poles
  poleGuard: '#b4a067',     // yellow guard bands
  transformer: '#788a8d',
  telecom: '#111a24',
  timetable: '#dfe5da',
  button: '#e8c84a',        // pedestrian push-button boxes
});

// Shared RNG -----------------------------------------------------------------------------------
// The pre-polish street drew 146 values from kit.rand() (123 paver colours, then 23 curb colours), and
// every later consumer (floor tiles, puddles, rain, ripples, drips, streaks) starts where it stopped.
// The rebuilt street draws its colours from its own stream and advances the shared one by that count.
const SHARED_RAND_DRAWS = 146;
const STREET_SEED = 52031;

// Small tolerance for comparing layout coordinates that went through float arithmetic.
const EPS = 1e-6;

// ==============================================================================================
// Ground
// ==============================================================================================

export function buildGround() {
  const random = seededRandom(STREET_SEED);
  for (let i = 0; i < SHARED_RAND_DRAWS; i++) rand();
  buildPlinth();
  buildPavement(random);
  buildCurbs(random);
  buildFarWalk(random);
  buildCrossing();
  buildMarkings();
  buildDrainsAndCovers();
  return {};
}

// Plinth ---------------------------------------------------------------------------------------
// The 14 × 14 stand, its dark foot and the road surface (top = ROAD_Y).
function buildPlinth() {
  const { size, baseSize, asphaltSize, top } = L.PLINTH;
  box(0, top - 0.33, 0, size, 0.66, size, PALETTE.plinth);
  box(0, top - 0.64, 0, baseSize, 0.13, baseSize, PALETTE.plinthTrim);
  box(0, DATUM.ROAD_Y - 0.0175, 0, asphaltSize, 0.035, asphaltSize, PALETTE.asphalt, world, false);
}

// Pavement -------------------------------------------------------------------------------------
// One slab from the road surface up to WALK.slabTop, notched for the crossing ramp and rounded at the
// street corner. Pavers on top reach WALK_Y: the pre-polish grid, extended by one stone to the new
// pavement edges and clipped to the pavement. A smooth landing patch leads to the ramp, and one fan
// stone paves the corner quadrant inside the arc.
const PAVER = {
  x0: -7.20,      // first column and row centres (the pre-polish grid started at x −6.55, z −6.5)
  z0: -7.18,
  pitchX: 0.65,
  pitchZ: 0.68,
  w: 0.628,
  d: 0.655,
  h: 0.012,
  minCut: 0.08,   // cut stones narrower than this are left out
};
const JOINT = { x: PAVER.pitchX - PAVER.w, z: PAVER.pitchZ - PAVER.d };

// Stones whose centre lies under the shop are left out (the pre-polish rule).
const UNDER_SHOP = { x0: -5.05, x1: 3.02, z0: -5.05, z1: 0.90 };

// The landing in front of the near ramp starts on a grid line (the left edge of stone column 16, the
// column centred at x 3.20: x 2.886), so the stones beside it keep a normal joint; it runs to the notch.
const LANDING_COLUMN = 16;
const LANDING = {
  x0: PAVER.x0 + LANDING_COLUMN * PAVER.pitchX - PAVER.w / 2,
  x1: L.WALK.notch.x0,
  z0: L.WALK.notch.z0,
  z1: L.WALK.notch.z1,
};

function buildPavement(random) {
  const { slabTop } = L.WALK;
  const slab = planSlab(pavementShape(), slabTop - DATUM.ROAD_Y);
  mesh(slab, toon(PALETTE.sidewalk), 0, slabTop, 0, world, true);
  layPavers(random);
  scope({ layer: LAYERS.DETAIL }, cornerStone);
  const landingW = LANDING.x1 - LANDING.x0;
  const landingD = LANDING.z1 - LANDING.z0;
  const landingX = (LANDING.x0 + LANDING.x1) / 2;
  const landingZ = (LANDING.z0 + LANDING.z1) / 2;
  box(landingX, slabTop + PAVER.h / 2, landingZ, landingW, PAVER.h, landingD, PALETTE.paverA, world, false);
}

// Plan outline of the pavement (x, z): FINAL_SPEC ST-01.
function pavementShape() {
  const { outer, rightEdgeX, frontEdgeZ, corner, notch } = L.WALK;
  const shape = new THREE.Shape();
  shape.moveTo(outer, outer);
  shape.lineTo(rightEdgeX, outer);
  shape.lineTo(rightEdgeX, notch.z0);
  shape.lineTo(notch.x0, notch.z0);
  shape.lineTo(notch.x0, notch.z1);
  shape.lineTo(rightEdgeX, notch.z1);
  shape.lineTo(rightEdgeX, corner.cz);
  shape.absarc(corner.cx, corner.cz, corner.r, 0, Math.PI / 2, false);
  shape.lineTo(outer, frontEdgeZ);
  shape.closePath();
  return shape;
}

// A plan shape (x, z) extruded downwards: its top face lies at the mesh's y, its bottom `depth` lower.
function planSlab(shape, depth) {
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 16 });
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

function layPavers(random) {
  const { outer, rightEdgeX, frontEdgeZ, corner } = L.WALK;
  const bounds = { x0: outer, x1: rightEdgeX, z0: outer, z1: frontEdgeZ };
  const cuts = [
    { x0: LANDING.x0, x1: Infinity, z0: LANDING.z0, z1: LANDING.z1 },   // landing and ramp notch
    { x0: corner.cx, x1: Infinity, z0: corner.cz, z1: Infinity },        // corner quadrant (fan stone)
  ];
  const y = L.WALK.slabTop + PAVER.h / 2;
  for (let i = 0; PAVER.x0 + i * PAVER.pitchX - PAVER.w / 2 < bounds.x1; i++) {
    const x = PAVER.x0 + i * PAVER.pitchX;
    for (let j = 0; PAVER.z0 + j * PAVER.pitchZ - PAVER.d / 2 < bounds.z1; j++) {
      const z = PAVER.z0 + j * PAVER.pitchZ;
      if (insideXZ(UNDER_SHOP, x, z)) continue;
      const color = random() > 0.45 ? PALETTE.paverA : PALETTE.paverB;
      const stone = { x0: x - PAVER.w / 2, x1: x + PAVER.w / 2, z0: z - PAVER.d / 2, z1: z + PAVER.d / 2 };
      for (const p of stonePieces(stone, bounds, cuts)) {
        const cx = (p.x0 + p.x1) / 2;
        const cz = (p.z0 + p.z1) / 2;
        item(cx, y, cz, p.x1 - p.x0, PAVER.h, p.z1 - p.z0, color, 0, world, DETAIL);
      }
    }
  }
}

// What stays of a stone rectangle: clipped to `bounds`, minus every cut region (kept a joint away from
// it); parts thinner than PAVER.minCut are left out.
function stonePieces(stone, bounds, cuts) {
  const clipped = {
    x0: Math.max(stone.x0, bounds.x0),
    x1: Math.min(stone.x1, bounds.x1),
    z0: Math.max(stone.z0, bounds.z0),
    z1: Math.min(stone.z1, bounds.z1),
  };
  let pieces = [clipped];
  for (const cut of cuts) pieces = pieces.flatMap((p) => subtractRect(p, cut));
  return pieces.filter((p) => p.x1 - p.x0 >= PAVER.minCut && p.z1 - p.z0 >= PAVER.minCut);
}

// Rectangle p minus region c grown by a joint, as up to four rectangles: the strips before and after
// c along z keep p's full width, the strips beside c take the rest.
function subtractRect(p, c) {
  const gx0 = c.x0 - JOINT.x;
  const gx1 = c.x1 + JOINT.x;
  const gz0 = c.z0 - JOINT.z;
  const gz1 = c.z1 + JOINT.z;
  const apart = p.x1 <= gx0 + EPS || p.x0 >= gx1 - EPS || p.z1 <= gz0 + EPS || p.z0 >= gz1 - EPS;
  if (apart) return [p];
  const out = [];
  if (p.z0 < gz0) out.push({ ...p, z1: gz0 });
  if (p.z1 > gz1) out.push({ ...p, z0: gz1 });
  const bandZ0 = Math.max(p.z0, gz0);
  const bandZ1 = Math.min(p.z1, gz1);
  if (p.x0 < gx0) out.push({ x0: p.x0, x1: gx0, z0: bandZ0, z1: bandZ1 });
  if (p.x1 > gx1) out.push({ x0: gx1, x1: p.x1, z0: bandZ0, z1: bandZ1 });
  return out;
}

// Quarter-disc stone filling the corner quadrant up to the curb arc (the cut stones keep a joint).
function cornerStone() {
  const { cx, cz, r } = L.WALK.corner;
  const shape = new THREE.Shape();
  shape.moveTo(cx, cz);
  shape.lineTo(cx + r, cz);
  shape.absarc(cx, cz, r, 0, Math.PI / 2, false);
  shape.closePath();
  mesh(planSlab(shape, PAVER.h), toon(PALETTE.paverA), 0, DATUM.WALK_Y, 0);
}

// Curbs ----------------------------------------------------------------------------------------
// Flush curbs standing on the road (top CURB_TOP, faces at CURB.frontFaceZ / rightFaceX): the front
// run, the right run (open at the crossing), the arc at the corner, and the narrow far curb with its
// return. Blocks are CURB.block long with CURB.joint between them; the last block of a run is cut to
// fit, a joint away from the corner arc.
function buildCurbs(random) {
  const { w, h, top, block, joint, frontFaceZ, rightFaceX } = L.CURB;
  const { cx, cz } = L.WALK.corner;
  const { z0: crossZ0, z1: crossZ1 } = L.CROSSING;
  const y = top - h / 2;
  const shade = () => (random() > 0.7 ? PALETTE.curbB : PALETTE.curbA);
  const frontZ = frontFaceZ - w / 2;
  const rightX = rightFaceX - w / 2;
  const frontBlock = (x, size) => box(x, y, frontZ, size, h, w, shade(), world, false);
  const rightBlock = (z, size) => box(rightX, y, z, w, h, size, shade(), world, false);
  layBlocks(L.WALK.outer, cx - joint, block, joint, frontBlock);
  layBlocks(crossZ1, cz - joint, block, joint, rightBlock);
  layBlocks(crossZ0, L.WALK.outer, block, joint, rightBlock);
  cornerCurb();

  // Far curb (0.12 wide, top FAR_CURB_TOP) and its return across the end of the far walk.
  const { curbX0, curbW, curbTop, walkX0, walkX1, walkZEnd } = L.FAR;
  const farH = curbTop - DATUM.ROAD_Y;
  const farY = curbTop - farH / 2;
  const farX = curbX0 + curbW / 2;
  const farBlock = (z, size) => box(farX, farY, z, curbW, farH, size, shade(), world, false);
  layBlocks(crossZ1, walkZEnd - joint, block, joint, farBlock);
  layBlocks(crossZ0, -L.PLINTH.edge, block, joint, farBlock);
  box((walkX0 + walkX1) / 2, farY, walkZEnd + curbW / 2, walkX1 - walkX0, farH, curbW, shade(), world, false);
}

// Lays blocks of length `block` with `joint` gaps from `from` towards `to`; the last one is cut to end
// at `to`. place(centre, size) builds each block.
function layBlocks(from, to, block, joint, place) {
  const dir = Math.sign(to - from);
  const length = Math.abs(to - from);
  for (let start = 0; start < length - 0.001; start += block + joint) {
    const size = Math.min(block, length - start);
    place(from + dir * (start + size / 2), size);
  }
}

// Annular sector between the pavement arc (r WALK.corner.r) and the curb face (r CURB.cornerR).
function cornerCurb() {
  const { cx, cz, r } = L.WALK.corner;
  const shape = new THREE.Shape();
  shape.absarc(cx, cz, L.CURB.cornerR, 0, Math.PI / 2, false);
  shape.absarc(cx, cz, r, Math.PI / 2, 0, true);
  shape.closePath();
  mesh(planSlab(shape, L.CURB.h), toon(PALETTE.curbA), 0, L.CURB.top, 0);
}

// Far walk -------------------------------------------------------------------------------------
// The narrow walk beyond the lane: a slab either side of the crossing, the edge strip beside the far
// ramp, and one row of pavers whose top is FAR_WALK_Y.
const FAR_PAVER = { x: 6.76, w: 0.38, h: 0.02, d: 0.449, joint: 0.021 };
const FAR_STRIP_TOP = 0.204;   // edge strip beside the far ramp; the ramp's high edge meets it

function buildFarWalk(random) {
  const { walkX0, walkX1, walkZEnd } = L.FAR;
  const { z0, z1, rampFar } = L.CROSSING;
  const back = -L.PLINTH.edge;
  const x = (walkX0 + walkX1) / 2;
  const w = walkX1 - walkX0;
  const slabTop = DATUM.FAR_WALK_Y - FAR_PAVER.h;
  box(x, slabTop / 2, (back + z0) / 2, w, slabTop, z0 - back, PALETTE.farWalk);
  box(x, slabTop / 2, (z1 + walkZEnd) / 2, w, slabTop, walkZEnd - z1, PALETTE.farWalk);
  const stripX = (rampFar[1] + walkX1) / 2;
  box(stripX, FAR_STRIP_TOP / 2, (z0 + z1) / 2, walkX1 - rampFar[1], FAR_STRIP_TOP, z1 - z0, PALETTE.farWalk);

  const y = DATUM.FAR_WALK_Y - FAR_PAVER.h / 2;
  const halfJoint = FAR_PAVER.joint / 2;
  const paver = (z, size) => {
    const color = random() > 0.5 ? PALETTE.farPaver : PALETTE.farWalk;
    item(FAR_PAVER.x, y, z, FAR_PAVER.w, FAR_PAVER.h, size, color, 0, world, DETAIL);
  };
  layBlocks(z0 - halfJoint, back, FAR_PAVER.d, FAR_PAVER.joint, paver);
  layBlocks(z1 + halfJoint, walkZEnd, FAR_PAVER.d, FAR_PAVER.joint, paver);
}

// Crossing -------------------------------------------------------------------------------------
// Ramps at both ends (low edge on the road surface) and the yellow tactile row at the near ramp head.
// The landing patch is laid with the pavers.
function buildCrossing() {
  const { rampNear, rampFar, z0, z1, tactileX, tactileZ } = L.CROSSING;
  curbRamp(rampNear[0], rampNear[1], z0, z1, DATUM.WALK_Y, false);
  curbRamp(rampFar[0], rampFar[1], z0, z1, FAR_STRIP_TOP, true);
  for (const z of tactileZ) tactileTile(tactileX, z);
}

// Wedge-shaped ramp over x0 … x1 and z0 … z1: high (y `high`) at x0, or at x1 when `reverse`, down to
// ROAD_Y. A closed solid, so it shades from every side without a double-sided material.
function curbRamp(x0, x1, z0, z1, high, reverse) {
  const low = DATUM.ROAD_Y;
  const highX = reverse ? x1 : x0;
  const lowX = reverse ? x0 : x1;
  const shape = new THREE.Shape();
  shape.moveTo(highX, low);
  shape.lineTo(lowX, low);
  shape.lineTo(highX, high);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false });
  mesh(geometry, toon(PALETTE.curbB), 0, 0, z0);
}

// 0.30 m warning tile, 3 mm thick on the landing, with 5 × 5 domes on a 0.06 grid.
function tactileTile(x, z) {
  const tileH = 0.003;
  const dome = { size: 0.025, h: 0.005, pitch: 0.06 };
  const top = DATUM.WALK_Y + tileH;
  box(x, DATUM.WALK_Y + tileH / 2, z, 0.30, tileH, 0.30, PALETTE.tactile);
  for (let i = -2; i <= 2; i++) {
    for (let j = -2; j <= 2; j++) {
      const dx = x + i * dome.pitch;
      const dz = z + j * dome.pitch;
      item(dx, top + dome.h / 2, dz, dome.size, dome.h, dome.size, PALETTE.tactileDome, 0, world, DETAIL);
    }
  }
}

// Road markings --------------------------------------------------------------------------------
// Paint 4 mm thick on the road (top MARK_Y): three wide crossing stripes, the stop line 0.80 before the
// crossing, the lane's far edge line, and the front road's centre dashes (1.5 on, 1.5 off) and edge line.
const MARK_H = 0.004;
const LINE_W = 0.12;

function buildMarkings() {
  const C = L.CROSSING;
  const y = DATUM.MARK_Y - MARK_H / 2;
  const paint = (x, z, w, d, color) => box(x, y, z, w, MARK_H, d, color, world, false);
  for (const x of C.stripesX) paint(x, C.zMid, C.stripeW, C.stripeD, COLOR.stripe);
  paint(L.LANE.mid, C.stopLineZ, L.LANE.x1 - L.LANE.x0 - 0.10, C.stopLineD, COLOR.stopLine);

  // Far edge line, 0.12 inside the far curb, from near the back edge to 0.10 short of the crossing.
  const farLineX = L.LANE.x1 - 0.18;
  const farLineZ0 = -6.95;
  const farLineZ1 = C.z0 - 0.10;
  paint(farLineX, (farLineZ0 + farLineZ1) / 2, LINE_W, farLineZ1 - farLineZ0, COLOR.line);

  for (const x0 of [-6.9, -3.9, -0.9, 2.1]) paint(x0 + 0.75, L.FRONT_ROAD.centreZ, 1.5, LINE_W, COLOR.line);

  // Front edge line from the plinth edge to 0.40 short of the side lane.
  const edgeX0 = -L.PLINTH.edge;
  const edgeX1 = L.LANE.x0 - 0.40;
  paint((edgeX0 + edgeX1) / 2, L.FRONT_ROAD.edgeLineZ, edgeX1 - edgeX0, LINE_W, COLOR.line);
}

// Drains and covers ----------------------------------------------------------------------------
// Flush grates against the curb faces, the manhole and two valve covers (top MARK_Y).
const GRATE = { w: 0.60, d: 0.30, plateH: 0.012, y: DATUM.ROAD_Y + 0.006 };

function buildDrainsAndCovers() {
  const grateZ = L.CURB.frontFaceZ + GRATE.d / 2;
  const grateX = L.CURB.rightFaceX + GRATE.d / 2;
  drain(-1.05, grateZ, 0);
  drain(2.90, grateZ, 0);
  drain(grateX, -3.6, Math.PI / 2);
  drain(grateX, -1.95, Math.PI / 2);
  drain(grateX, 0.30, Math.PI / 2);

  // Manhole: a 0.64 m cover with a grid of low studs (2 mm proud).
  const manhole = { x: -3.6, z: 4.1 };
  cover(manhole.x, manhole.z, 0.32, 36);
  for (let i = -2; i <= 2; i++) {
    for (let j = -2; j <= 2; j++) {
      const x = manhole.x + i * 0.09;
      const z = manhole.z + j * 0.09;
      item(x, DATUM.MARK_Y + 0.001, z, 0.0525, 0.002, 0.0135, COLOR.coverStud, 0, world, DETAIL);
    }
  }
  cover(1.6, 3.2, 0.12, 24);
  cover(-5.9, 3.6, 0.12, 24);
}

// 0.60 × 0.30 grate (plate top 0.0225, seven bars up to 0.0295); rotation turns it about y.
function drain(x, z, rotation) {
  const g = new THREE.Group();
  g.position.set(x, GRATE.y, z);
  g.rotation.y = rotation;
  world.add(g);
  box(0, 0, 0, GRATE.w, GRATE.plateH, GRATE.d, dark, g);
  for (let i = 0; i < 7; i++) box(-0.24 + i * 0.08, 0.009, 0, 0.022, 0.008, 0.24, metal, g, false);
}

// Round cover of radius r lying on the road, 4 mm proud.
function cover(x, z, r, sides) {
  cyl(x, DATUM.MARK_Y - MARK_H / 2, z, r, MARK_H, COLOR.cover, world, sides);
}

// ==============================================================================================
// Street furniture
// ==============================================================================================

// Paced with kit.pace() between its parts (labels, poles and wires), so no boot task runs long.
export async function buildFurniture() {
  buildRails();
  await pace();
  streetNameSign();
  await pace();
  busStop();
  await pace();
  const wires = buildPolesAndWires();
  await pace();
  addressPlate();
  await pace();
  const signals = buildSignals();
  buildLedLamp();
  return {
    wires,
    update(f) {
      signals.update(f);
    },
  };
}

// Corner rails ---------------------------------------------------------------------------------
// Guard rails (0.80 m) along the corner. Their feet (0.19 × 0.18) sink 16 mm into the pavers, and each
// rail stands clear of the curbs, the corner arc and the ramp notch:
//   front rail ends short of the arc (FINAL_SPEC: 3.08, 1.78, 1.10 put a foot corner on the arc curb);
//   right rail starts clear of the notch (FINAL_SPEC: 3.68, 0.72, 1.48 hung a foot over the ramp).
const RAIL_Y = 0.183;
const RAILS = [
  { x: 2.98, z: 1.74, length: 1.00, rotation: 0 },
  { x: 3.68, z: 0.76, length: 1.40, rotation: Math.PI / 2 },
  { x: 3.68, z: -2.40, length: 1.20, rotation: Math.PI / 2 },
];

function buildRails() {
  for (const r of RAILS) railing(r.x, r.z, r.length, r.rotation);
}

// Bent-pipe rail of the given length centred at (x, z), turned by `rotation`.
function railing(x, z, length, rotation) {
  const g = new THREE.Group();
  g.position.set(x, RAIL_Y, z);
  g.rotation.y = rotation;
  world.add(g);
  const half = length / 2;
  const bend = [
    [-half, 0.01, 0],
    [-half, 0.62, 0],
    [-half + 0.12, 0.76, 0],
    [half - 0.12, 0.76, 0],
    [half, 0.62, 0],
    [half, 0.01, 0],
  ];
  tube(bend, 0.042, cream, g, 24);
  rod([-half, 0.38, 0], [half, 0.38, 0], 0.027, cream, g);
  for (const dx of [-half, half]) box(dx, 0.034, 0, 0.19, 0.06, 0.18, metal, g);
  for (const dx of [-length * 0.33, length * 0.33]) box(dx, 0.73, 0.044, 0.12, 0.10, 0.018, teal, g, false);
}

// Street-name sign -----------------------------------------------------------------------------
// A teal board clamped to the front of its own post at the corner, reading from the front road. The
// post ends 5 cm above the board (top 3.15), clear of the right canopy lip (underside 3.2725, 2 mm
// away in plan), and the board's back rests on the post's front face, so the post never crosses the
// lettering.
const STREET_SIGN = { x: 3.50, z: 1.55, r: 0.043, top: 3.15, y: 2.97, board: [1.23, 0.26, 0.07], straps: [2.89, 3.05] };

function streetNameSign() {
  const { x, z, r, top, y, board, straps } = STREET_SIGN;
  const bottom = DATUM.WALK_Y - 0.008;
  cyl(x, (bottom + top) / 2, z, r, top - bottom, metal);
  for (const sy of straps) cyl(x, sy, z, r + 0.006, 0.012, metal);
  const boardZ = z + r + board[2] / 2;
  box(x, y, boardZ, board[0], board[1], board[2], teal);
  const opts = { bg: PALETTE.streetSign, color: PALETTE.streetSignText, kind: 'exterior' };
  labelPanel(x, y, boardZ + board[2] / 2 + 0.003, 1.18, 0.215, 'こもれび通り', opts);
}

// Bus stop -------------------------------------------------------------------------------------
// Replaces the parking sign: a concrete base, a post, a round double-sided plate perpendicular to the
// road (faces ±x) and a double-sided timetable case. The post ends under the plate (it is thicker than
// the 2 cm plate), and the case is 8 cm deep so the post runs inside it.
const BUS_PLATE = { y: 2.45, r: 0.25, t: 0.02, ringR: 0.255, ringT: 0.012, faceOffset: 0.012 };
const BUS_STOP_NAME = 'こもれび二丁目';
const BUS_STOP_SUB = 'バス停';
const TIMETABLE = { y: 1.35, w: 0.08, h: 0.42, d: 0.30 };
const TIMETABLE_ROWS = '6　12　48\n7　05　40\n8　10　55\n9　20　50';   // hour, then minutes

function busStop() {
  const { x, z } = L.BUS_STOP;
  const plateBottom = BUS_PLATE.y - BUS_PLATE.r;
  const postBottom = DATUM.WALK_Y + 0.107;
  cyl(x, DATUM.WALK_Y + 0.06, z, 0.225, 0.12, PALETTE.curbB, world, 24);
  cyl(x, (postBottom + plateBottom) / 2, z, 0.03, plateBottom - postBottom, metal);
  box(x, plateBottom + 0.01, z, 0.016, 0.04, 0.04, metal);

  // Plate (faces ±x) with its teal rim; a painted face on each side.
  const plate = cyl(x, BUS_PLATE.y, z, BUS_PLATE.r, BUS_PLATE.t, PALETTE.busPlate, world, 32);
  plate.rotation.z = Math.PI / 2;
  const ring = cyl(x, BUS_PLATE.y, z, BUS_PLATE.ringR, BUS_PLATE.ringT, PALETTE.busRing, world, 32);
  ring.rotation.z = Math.PI / 2;
  const face = busPlateFace();
  const faceGeometry = new THREE.CircleGeometry(BUS_PLATE.r, 48);
  for (const side of [1, -1]) {
    const disc = mesh(faceGeometry, face, x + side * BUS_PLATE.faceOffset, BUS_PLATE.y, z);
    disc.rotation.y = side * Math.PI / 2;
    disc.castShadow = false;
  }
  timetable(x, z);
}

// The plate face: kit.label() provides the canvas, size, kind and gain, and paintBusPlate draws the
// round layout (ring, bus pictogram, stop name, sub-line) on it, since kit's text layout is rectangular.
function busPlateFace() {
  const diameter = 2 * BUS_PLATE.r;
  const opts = { bg: PALETTE.busPlate, kind: 'exterior', paint: paintBusPlate };
  return label(BUS_STOP_NAME, diameter, diameter, opts);
}

// kit.label() paint hook: the canvas is W × W, filled with the plate colour.
function paintBusPlate(ctx, size) {
  const c = size / 2;
  const ringW = 0.075 * size;
  ctx.strokeStyle = PALETTE.busRing;
  ctx.lineWidth = ringW;
  ctx.beginPath();
  ctx.arc(c, c, c - ringW / 2, 0, Math.PI * 2);
  ctx.stroke();
  drawBusIcon(ctx, c, 0.29 * size, 0.18 * size, PALETTE.busRing, PALETTE.busPlate);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.streetSign;
  ctx.font = fitFont(ctx, BUS_STOP_NAME, 700, 0.13 * size, 0.70 * size);
  ctx.fillText(BUS_STOP_NAME, c, 0.545 * size);
  ctx.fillStyle = PALETTE.busRing;
  ctx.font = fitFont(ctx, BUS_STOP_SUB, 700, 0.068 * size, 0.40 * size);
  ctx.fillText(BUS_STOP_SUB, c, 0.725 * size);
}

// Largest font ≤ startPx (2 % steps) at which `text` is at most maxWidth wide (§2.5: no maxWidth).
function fitFont(ctx, text, weight, startPx, maxWidth) {
  let px = startPx;
  ctx.font = `${weight} ${px}px ${LABEL_FONT}`;
  while (ctx.measureText(text).width > maxWidth && px > 1) {
    px *= 0.98;
    ctx.font = `${weight} ${px}px ${LABEL_FONT}`;
  }
  return ctx.font;
}

// Front view of a bus in flat shapes (body, destination board, windscreen, lamps, grille, wheels),
// `w` wide and centred on (cx, cy).
function drawBusIcon(ctx, cx, cy, w, fg, bg) {
  const h = 0.86 * w;
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;
  ctx.fillStyle = fg;
  roundedRect(ctx, x0, y0, w, 0.88 * h, 0.16 * w);
  ctx.fill();
  ctx.fillRect(x0 + 0.10 * w, y0 + 0.84 * h, 0.18 * w, 0.16 * h);
  ctx.fillRect(x0 + 0.72 * w, y0 + 0.84 * h, 0.18 * w, 0.16 * h);
  ctx.fillStyle = bg;
  roundedRect(ctx, x0 + 0.14 * w, y0 + 0.09 * h, 0.72 * w, 0.10 * h, 0.03 * w);
  ctx.fill();
  roundedRect(ctx, x0 + 0.08 * w, y0 + 0.25 * h, 0.84 * w, 0.33 * h, 0.06 * w);
  ctx.fill();
  for (const lx of [0.21, 0.79]) {
    ctx.beginPath();
    ctx.arc(x0 + lx * w, y0 + 0.71 * h, 0.07 * w, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillRect(x0 + 0.37 * w, y0 + 0.69 * h, 0.26 * w, 0.05 * h);
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Timetable case on the post, a teal header and four hour rows on each face (faces ±x).
function timetable(x, z) {
  const T = TIMETABLE;
  box(x, T.y, z, T.w, T.h, T.d, COLOR.timetable);
  const headerY = T.y + T.h / 2 - 0.015 - 0.035;
  const bodyY = T.y - 0.04;
  const header = { bg: PALETTE.busRing, color: PALETTE.busPlate, kind: 'exterior' };
  const body = { bg: PALETTE.busPlate, color: PALETTE.streetSign, kind: 'exterior', weight: 500 };
  for (const side of [1, -1]) {
    const fx = x + side * (T.w / 2 + 0.002);
    const rotation = side * Math.PI / 2;
    labelPanel(fx, headerY, z, 0.27, 0.07, '時刻表', header, rotation);
    labelPanel(fx, bodyY, z, 0.27, 0.29, TIMETABLE_ROWS, body, rotation);
  }
}

// Utility poles and wires ----------------------------------------------------------------------
// Poles A (front-left, on a road pad), D (back-left corner, crossarm on the diagonal) and B (back
// right, on the far walk). The mains run A → D → B along the left and back alleys, the telecom cable
// hangs below them on brackets, and the service drop runs from B to the weatherhead.
const POLE = {
  r: 0.115,
  embed: 0.02,              // the shaft starts this far below the ground surface
  armDrop: 0.60,            // crossarm centre below the top
  insulatorTop: 0.221,      // wire seat (top of the upper insulator disc) below the top
};
// Pole D's crossarm lies on the inside bisector of the corner (L.POLES.D.yaw −π/4, from the outer
// corner towards the shop): across the bisector every phase that turns at one end of the arm would
// cross the phase arriving at the other end; on the bisector no two phases can meet.
// Insulator used by each phase on A, D and B. West-to-east along the left alley becomes north-to-south
// along the back alley, so the order reverses on B. B's transformer lead goes to its phase at +0.19.
const PHASES = { A: [0, 1, 3], D: [0, 1, 3], B: [3, 2, 0] };
const MAIN = { r: 0.018, sagAD: 0.26, sagDB: 0.40 };
const TELECOM = { r: 0.024, sagAD: 0.20, sagDB: 0.35, yA: 5.60, yD: 5.70, yB: 5.80 };
// Service drop: from the spool on the secondary rack (B's west face, `y`) to the weatherhead.
const DROP = { y: 5.35, sag: 0.18, r: 0.016 };
const ROAD_PAD = { w: 0.34, h: 0.012, d: 0.31 };

function buildPolesAndWires() {
  const P = L.POLES;
  const padTop = DATUM.ROAD_Y + 0.0115;
  box(P.A.x, padTop - ROAD_PAD.h / 2, P.A.z, ROAD_PAD.w, ROAD_PAD.h, ROAD_PAD.d, PALETTE.curbA);
  const A = pole(P.A.x, P.A.z, P.A.h, { yaw: P.A.yaw, ground: padTop, leadX: -0.17 });
  const D = pole(P.D.x, P.D.z, P.D.h, {
    yaw: P.D.yaw,
    arm: P.D.arm,
    insulators: [-0.45, -0.15, 0.15, 0.45],
    transformer: false,
    ground: DATUM.WALK_Y,
  });
  const B = pole(P.B.x, P.B.z, P.B.h, { yaw: P.B.yaw, ground: DATUM.FAR_WALK_Y, leadX: 0.17 });

  const wires = [];
  const topsA = insulatorTops(A);
  const topsD = insulatorTops(D);
  const topsB = insulatorTops(B);
  for (let phase = 0; phase < 3; phase++) {
    const a = topsA[PHASES.A[phase]];
    const d = topsD[PHASES.D[phase]];
    const b = topsB[PHASES.B[phase]];
    wires.push(catenary(a, d, MAIN.sagAD, MAIN.r, dark));
    wires.push(catenary(d, b, MAIN.sagDB, MAIN.r, dark));
  }

  // Telecom cable on brackets: west side of A, inside of the corner at D (along its crossarm), west
  // side of B.
  const telA = telecomBracket(A, TELECOM.yA, -1, 0);
  const telD = telecomBracket(D, TELECOM.yD, 1, 0);
  const telB = telecomBracket(B, TELECOM.yB, 0, -1);
  wires.push(catenary(telA, telD, TELECOM.sagAD, TELECOM.r, COLOR.telecom));
  const spanDB = catenary(telD, telB, TELECOM.sagDB, TELECOM.r, COLOR.telecom);
  wires.push(spanDB);
  const mid = spanDB.getPoint(0.5);
  const closure = box(mid.x, mid.y, mid.z, 0.30, 0.12, 0.12, dark);
  closure.rotation.y = Math.atan2(-(telB[2] - telD[2]), telB[0] - telD[0]);

  // Service drop from the spool on the secondary rack (B's west face) to the weatherhead.
  const rack = toWorld(B, 0, DROP.y, -0.15);
  const spool = [rack[0] - 0.035, rack[1], rack[2]];
  box(rack[0], rack[1], rack[2], 0.07, 0.08, 0.06, dark);
  cyl(spool[0], spool[1], spool[2], 0.022, 0.05, cream, world, 10);
  wires.push(catenary(spool, L.WEATHERHEAD, DROP.sag, DROP.r, dark));
  return wires;
}

// Utility pole of height h (absolute top y) at (x, z), built in a group turned by `yaw`: shaft, guard
// bands, crossarm with pin insulators, an optional pole transformer (its lead rises to the insulator
// pin at leadX) with a cable loop, and step bolts. Returns { x, z, h, yaw, insulators, group }.
function pole(x, z, h, opts) {
  const {
    yaw = 0,
    arm = 1.48,
    insulators = [-0.57, -0.19, 0.19, 0.57],
    transformer = true,
    leadX = -0.17,
    ground,
  } = opts;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  world.add(g);
  const y0 = ground - POLE.embed;
  cyl(0, (y0 + h) / 2, 0, POLE.r, h - y0, COLOR.pole, g, 14);
  for (const dy of [0.29, 1.04, 2.07]) cyl(0, ground + dy, 0, 0.131, 0.08, dark, g, 12);
  for (let k = 0; k < 5; k++) cyl(0, ground + 0.69 + k * 0.15, 0, 0.121, 0.08, COLOR.poleGuard, g, 12);

  // Crossarm and pin insulators (three discs each).
  box(0, h - POLE.armDrop, 0, arm, 0.11, 0.12, dark, g);
  for (const dx of insulators) {
    rod([dx, h - 0.59, 0], [dx, h - 0.20, 0], 0.022, metal, g);
    for (let k = 0; k < 3; k++) cyl(dx, h - 0.24 - k * 0.07, 0, 0.064, 0.038, cream, g, 10);
  }

  if (transformer) {
    box(0.19, h - 1.35, 0, 0.16, 0.84, 0.1, metal, g);
    cyl(0.34, h - 1.36, 0, 0.23, 0.63, COLOR.transformer, g, 14);
    cyl(0.34, h - 1.02, 0, 0.25, 0.05, metal, g, 14);
    const lead = [[0.34, h - 1.08, 0], [0.34, h - 0.84, 0], [leadX + 0.01, h - 0.84, 0], [leadX, h - 0.53, 0]];
    tube(lead, 0.016, dark, g);
    const loop = [
      [0, h - 1.72, 0],
      [-0.27, h - 2.00, 0.06],
      [-0.33, h - 2.34, 0.06],
      [-0.09, h - 2.49, 0.04],
      [0.16, h - 2.16, 0.04],
      [0, h - 1.72, 0],
    ];
    tube(loop, 0.014, dark, g);
  }

  // Step bolts from 2.60 m, every 0.51, on alternate sides.
  for (let i = 0; i < 5; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const y = ground + 2.60 + i * 0.51;
    rod([side * 0.12, y, 0], [side * 0.28, y, 0], 0.023, metal, g);
  }
  return { x, z, h, yaw, insulators, group: g };
}

// World position of a point given in a pole's own frame (lx along the crossarm).
function toWorld(p, lx, y, lz) {
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  return [p.x + lx * c + lz * s, y, p.z - lx * s + lz * c];
}

// Wire seats on top of each pin insulator, in world space.
function insulatorTops(p) {
  return p.insulators.map((dx) => toWorld(p, dx, p.h - POLE.insulatorTop, 0));
}

// Telecom bracket (0.10 radial × 0.06 × 0.12) on the side of pole p given by the unit direction
// (lx, lz) in its own frame; returns the cable seat at its outer end.
function telecomBracket(p, y, lx, lz) {
  const radial = 0.10;
  const tangential = 0.12;
  const centre = POLE.r + radial / 2;
  const w = lx ? radial : tangential;
  const d = lx ? tangential : radial;
  box(lx * centre, y, lz * centre, w, 0.06, d, dark, p.group);
  const seat = POLE.r + 0.085;
  return toWorld(p, lx * seat, y, lz * seat);
}

// Wire from a to b that hangs `sag` below the chord at mid-span: a parabola (close to a catenary at
// these sags) sampled into kit.tube's Catmull-Rom curve. Returns the curve. Wires cast no shadow: in the
// moon's shadow map a 4–5 cm cable is a soft 10 cm band, and the telecom span's band ran across the
// left wall right through the KOMOREBI logo.
function catenary(a, b, sag, r, material, seg = 24) {
  const points = [];
  const n = 12;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const drop = 4 * sag * t * (1 - t);
    points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - drop, a[2] + (b[2] - a[2]) * t]);
  }
  const wire = tube(points, r, material, world, seg);
  wire.castShadow = false;
  return wire.geometry.parameters.path;
}

// Address plate --------------------------------------------------------------------------------
// Vertical 住居表示 plate on pole A, facing the front road 6 mm off the pole, held by two straps that
// wrap the pole and cross the plate's margins.
const ADDRESS = { y: 2.55, w: 0.20, h: 0.79, gap: 0.006, straps: [2.18, 2.92] };

function addressPlate() {
  const { x, z } = L.POLES.A;
  const front = z + POLE.r + ADDRESS.gap;
  box(x, ADDRESS.y, front - 0.0035, ADDRESS.w, ADDRESS.h, 0.003, PALETTE.addressPlate);
  const opts = { vertical: true, bg: PALETTE.addressPlate, color: PALETTE.addressText, sub: '14', kind: 'exterior' };
  labelPanel(x, ADDRESS.y, front, ADDRESS.w, ADDRESS.h, 'こもれび二丁目', opts);
  for (const y of ADDRESS.straps) {
    cyl(x, y, z, 0.119, 0.012, metal);
    box(x, y, front + 0.0015, ADDRESS.w + 0.01, 0.012, 0.002, metal, world, false);
  }
}

// Signals --------------------------------------------------------------------------------------
// Vehicle signal on the far pole (arm over the lane, green-amber-red from the driver's left, a visor
// over each lens) and push-button pedestrian signals: a head on the signal pole facing the near side,
// and a short pole by the landing whose head faces the far side.
const CYCLE = { period: 34, green: 17, amber: 3 };              // vehicle red for the rest
const WALK = { start: 22, flash: 29, end: 32, blinkHz: 2 };     // pedestrian phase inside the vehicle red
// Near pedestrian pole: FINAL_SPEC puts it at x 3.62, inside the foot of the third corner rail; it
// stands 0.14 further from the curb instead.
const NEAR_PED = { x: 3.48, z: -1.85, r: 0.045, h: 2.40 };
const PED_HEAD = { w: 0.20, h: 0.62, d: 0.30, lens: 0.22, lensT: 0.012, lensDy: 0.15, hood: 0.07 };

function buildSignals() {
  const S = L.SIGNAL;
  const ground = DATUM.FAR_WALK_Y - 0.006;
  cyl(S.x, ground + S.poleH / 2, S.z, 0.058, S.poleH, metal);
  rod([S.x, S.armY, S.z], [S.armX1, S.armY, S.z], 0.058, metal);
  const [lanternX, lanternY, lanternZ] = S.lantern;
  box(lanternX, lanternY, lanternZ, 0.98, 0.40, 0.25, dark);

  // Lenses (0.21 m discs on the lantern face) and visors arching over their top halves.
  const faceZ = lanternZ + 0.125;
  const lensT = 0.03;
  const lensGeometry = new THREE.CylinderGeometry(0.105, 0.105, lensT, 24);
  lensGeometry.rotateX(Math.PI / 2);
  const visorGeometry = halfRing(0.127, 0.012, S.lensZ + 0.17 - faceZ);
  const vehicle = SIGNAL.bases.map((base, i) => {
    const x = S.lensX0 + i * S.lensStep;
    const material = emitter(base);
    markDynamic(mesh(lensGeometry, material, x, lanternY, faceZ + lensT / 2));
    mesh(visorGeometry, dark, x, lanternY, faceZ, world, true);
    return { base, material };
  });
  const pedestrian = buildPedestrianSignals();

  let state = -1;
  return {
    update(f) {
      const stage = vehicleStage(f.t);
      const ped = pedestrianLamps(f.t, f.reducedMotion);
      const next = stage * 4 + (ped.red ? 2 : 0) + (ped.green ? 1 : 0);
      if (next === state) return;
      state = next;
      vehicle.forEach((lamp, i) => signalColor(lamp.base, i === stage, lamp.material.color));
      signalColor(SIGNAL.bases[2], ped.red, pedestrian.red.color);
      signalColor(SIGNAL.bases[0], ped.green, pedestrian.green.color);
      f.invalidate('reflection');
    },
  };
}

// 0 green, 1 amber, 2 red.
function vehicleStage(t) {
  const s = cycleTime(t);
  if (s < CYCLE.green) return 0;
  if (s < CYCLE.green + CYCLE.amber) return 1;
  return 2;
}

// Which pedestrian lamps are lit: green while walking (blinking at the end, steady under reduced
// motion), red otherwise.
function pedestrianLamps(t, reducedMotion) {
  const s = cycleTime(t);
  const walking = s >= WALK.start && s < WALK.end;
  if (!walking) return { red: true, green: false };
  if (s < WALK.flash || reducedMotion) return { red: false, green: true };
  const blinkOn = Math.floor((s - WALK.flash) * WALK.blinkHz * 2) % 2 === 0;
  return { red: false, green: blinkOn };
}

function cycleTime(t) {
  return ((t % CYCLE.period) + CYCLE.period) % CYCLE.period;
}

// Visor: a half ring (outer radius r, wall `thickness`) over the top, extruded `depth` along +z.
function halfRing(r, thickness, depth) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, r, 0, Math.PI, false);
  shape.absarc(0, 0, r - thickness, Math.PI, 0, true);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 16 });
}

// Two pedestrian heads (red over green) with push buttons. Each colour's two lenses share one geometry
// and one emitter, so the four lamps cost two draw calls. Returns { red, green } materials.
function buildPedestrianSignals() {
  const S = L.SIGNAL;
  const H = PED_HEAD;
  cyl(NEAR_PED.x, DATUM.WALK_Y - 0.003 + NEAR_PED.h / 2, NEAR_PED.z, NEAR_PED.r, NEAR_PED.h, metal);
  const heads = [
    { x: S.x - 0.058 - H.w / 2 + 0.02, y: 2.55, z: S.z, facing: -1 },   // on the signal pole, faces −x
    { x: NEAR_PED.x, y: 2.40, z: NEAR_PED.z, facing: 1 },               // on top of the near pole, faces +x
  ];
  const red = [];
  const green = [];
  for (const head of heads) {
    box(head.x, head.y, head.z, H.w, H.h, H.d, dark);
    const lensX = head.x + head.facing * (H.w / 2 + H.lensT / 2 - 0.001);
    red.push(lensPlate(lensX, head.y + H.lensDy, head.z));
    green.push(lensPlate(lensX, head.y - H.lensDy, head.z));
    // A shallow hood over each lens.
    const hoodX = head.x + head.facing * (H.w / 2 + H.hood / 2);
    for (const dy of [H.lensDy, -H.lensDy]) {
      box(hoodX, head.y + dy + H.lens / 2 + 0.006, head.z, H.hood, 0.008, H.lens + 0.02, dark);
    }
  }
  const redMaterial = emitter(SIGNAL.bases[2]);
  const greenMaterial = emitter(SIGNAL.bases[0]);
  markDynamic(mesh(mergeGeometries(red), redMaterial, 0, 0, 0));
  markDynamic(mesh(mergeGeometries(green), greenMaterial, 0, 0, 0));

  // Push-button boxes facing the crossing (+z), each with a round button.
  pushButton(S.x - 0.065, S.z + 0.10, 0.10, 0.12);
  pushButton(NEAR_PED.x, NEAR_PED.z + NEAR_PED.r + 0.045, 0.12, 0.10);
  return { red: redMaterial, green: greenMaterial };
}

function lensPlate(x, y, z) {
  const geometry = new THREE.BoxGeometry(PED_HEAD.lensT, PED_HEAD.lens, PED_HEAD.lens);
  geometry.translate(x, y, z);
  return geometry;
}

// Yellow push-button box (w × 0.30 × d) at y 1.10 with a dark button on its +z face.
function pushButton(x, z, w, d) {
  const y = 1.10;
  box(x, y, z, w, 0.30, d, COLOR.button);
  const button = cyl(x, y + 0.03, z + d / 2 + 0.004, 0.024, 0.012, dark, world, 16);
  button.rotation.x = Math.PI / 2;
}

// LED street light -----------------------------------------------------------------------------
// Bracket from the top of the signal pole to a slim housing over the lane; its lens is an emitter.
// The bracket (FINAL_SPEC: 6.725/4.95 → 6.725/5.12 → 6.55/5.18 → 5.95/5.18) runs along the housing's
// top; one more point dips inside the housing so the tube's open end never shows.
const LED_HOUSING = { w: 0.48, h: 0.10, d: 0.22 };

function buildLedLamp() {
  const S = L.SIGNAL;
  const [headX, headY, headZ] = L.LED_LAMP.head;
  const [lensX, lensY, lensZ] = L.LED_LAMP.lens;
  const top = headY + LED_HOUSING.h / 2;
  const bracket = [
    [S.x, top - 0.23, S.z],
    [S.x, top - 0.06, S.z],
    [S.x - 0.175, top, S.z],
    [headX + 0.15, top, S.z],
    [headX + 0.05, top - 0.05, S.z],
  ];
  tube(bracket, 0.035, metal);
  box(headX, headY, headZ, LED_HOUSING.w, LED_HOUSING.h, LED_HOUSING.d, dark);
  box(lensX, lensY, lensZ, 0.40, 0.012, 0.16, EMIT.lampHead, world, false);
}
