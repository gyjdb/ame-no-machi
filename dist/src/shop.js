// shop.js — the convenience store's exterior (FINAL_SPEC §4.3 WP-shop, contract §5 C-7). Owner: WP-shop.
// The interior lives in interior.js and every light in lighting.js.
//
// BUILDS (main.js calls them once, in this order; the shared kit.rand() stream is consumed where noted)
//   buildShell(ctx)     walls with their base band, floor slab and tiles (rand), front and side glazing with
//                       the transom line, the sliding doors with track, operator housing and transom glass,
//                       the threshold and the entrance mat.
//                       → { update, doors: { left, right }, afterMerge }
//                         doors: the two markDynamic leaf groups; position.x is the leaf centre
//                         (L.SHOP.door.closedX, travel L.SHOP.door.travel). update(f) runs the 24 s door cycle
//                         (open 9–11 s, closed again 15–17 s) and asks for a reflection refresh while the leaves
//                         move; afterMerge() merges each leaf into three draws (frame, glass, decal).
//   buildFascia(ctx)    fascia band wrapped round the corner with its mint light box, caps, trims and left
//                       return; the two signs; the L-shaped canopy with one lip line, panes and light strip.
//                       → { update }   main-sign flicker: label gain × a rare dip, off under reduced motion
//   buildRoof(ctx)      roofGroup: slab, deck, parapets and coping on four sides, seams, drains, scuppers,
//                       vent, the rooftop condensing units on stands with their duct and hood, puddles, and
//                       the interior ceiling. interior.js adds the ceiling fixtures, buildAlley the moss.
//                       → { group, update, afterMerge }   afterMerge() merges the group with fade materials;
//                         update(f) sets their opacity from f.cutaway (alpha = 1 − .97 · cutaway)
//   buildBackSide(ctx)  back door with step, canopy and lamp (L.BACK_DOOR); back-wall services and the
//                       weatherhead (L.WEATHERHEAD); rain heads and back downpipes; the side-alley condensing
//                       unit with its pipe and duct; the left-wall logo box and hose reel.            → {}
//   buildFrontage(ctx)  front downpipes, the vending pair (L.VENDING), recycling bins, umbrella rack, window
//                       posters, notice board, the customer's bicycle (L.BIKE) and the staff bicycle
//                       (L.STAFF_BIKE); paced with kit.pace().                         → Promise of {}
//   buildAlley(ctx, { roofGroup })   road cone, potted plants (rand) and the roof moss (own stream).   → {}
//
// CONVENTIONS
//   Coordinates shared with other modules come from layout.L; surfaces from materials (PALETTE, GLOW, EMIT
//   and the shared toons). COLOR below holds the colours that only this module's props use.
//   Datums: everything outdoors stands on the paver top (WALK_Y .203); the shop floor is FLOOR_Y (.389).
//   Layers: small fittings (every bounding-box side under .35 m) are built inside fittings() and go on
//   LAYERS.DETAIL; so do the floor tiles (interior convention). Deliberate exceptions on BASE: the
//   bicycles (SH-05 builds them in a BASE scope), everything in roofGroup and the door-leaf hardware
//   (each merges into its own few draws), and the umbrella rack's .34 m cross rods (part of the frame).
//   Animated: the door leaves, the main sign and roofGroup (all markDynamic); everything else is merged.
import * as THREE from 'three';
import {
  world, box, cyl, tube, rod, mesh, panel, item, labelPanel, groundLabel, rand, seededRandom, smooth,
  markDynamic, mergeStatic, scope, pace, LAYERS, LABEL_PPM,
} from './kit.js';
import {
  toon, roofToon, PALETTE, GLOW, EMIT, palette, white, whiteExterior, metal, dark, teal, cream, glass,
} from './materials.js';
import { L } from './layout.js';

const { DATUM, SHOP, FASCIA, CANOPY, VENDING, BIKE, STAFF_BIKE, BACK_DOOR, WEATHERHEAD } = L;
const WALK_Y = DATUM.WALK_Y;
const FLOOR_Y = DATUM.FLOOR_Y;
const TRANSOM_Y = (DATUM.TRANSOM[0] + DATUM.TRANSOM[1]) / 2;
const DOOR = SHOP.door;
// Doorway threshold (L.SHOP.threshold, between the doorway mullion centres, top on the floor datum) down
// to `bottom`. The front tile row stops at its back edge, so no tile top is coplanar with it.
const THRESHOLD = { ...SHOP.threshold, bottom: 0.195 };
// Roof-side edges of the front and right fascia caps, inside the front and right parapets (inner faces
// z .575, x 2.915). The roof deck stops 2 mm short of them: hidden while the roof is opaque, and no
// coplanar or touching seam shows through the parapets while the roof fades.
const CAP_INNER = { z: 0.592, x: 2.92 };

// Colours used only by this module's props (shared roles come from materials.PALETTE).
const COLOR = {
  entranceMat: '#355553',
  matText: '#c1d1b0',
  threshold: '#8b9795',
  doorGuide: '#707e80',
  doorDecal: '#e7ddbe',
  doorDecalText: '#60716d',
  signText: '#266d64',
  sideSignText: '#337767',
  posterText: '#3b6561',
  posters: ['#ebce9c', '#b9d3b6', '#e9d8b5'],
  binGeneral: '#bec7b6',
  binPet: '#769596',
  binText: '#487b70',
  vendingCaption: '#eff0da',
  vendingCaptionText: '#487e73',
  vendingPanel: '#294c52',
  sampleTag: '#efe4cc',
  doorPlate: '#e4e2d2',
  doorPlateText: '#2f5f58',
  meterBox: '#c9cfc6',
  meterFace: '#eef0e6',
  cork: '#ad9e84',
  noticePapers: ['#dedac0', '#bfcbb3', '#cfbca5', '#b4c2c7'],
  umbrellas: ['#617b9b', '#e5d7c6', '#a27085', '#abc4bf'],
  vinylUmbrella: '#d1e5df',
  bikeFrame: '#b88b73',
  staffBikeFrame: '#7fb3a6',
  tyre: '#263844',
  stockerMesh: '#6f8f7d',
  binBags: ['#dfe3dc', '#c9d6cf'],
  hose: '#5f9a7a',
  cone: '#be7868',
  pot: '#90756b',
  soil: '#40574e',
  leaves: ['#557f72', '#708f81'],
  wetFilm: '#2c3d4a',
};

// Roof drains sit by the back parapet; each discharges through a scupper into a rain head and downpipe.
const ROOF_DRAINS_X = [-4.75, 2.82];

// Helpers ------------------------------------------------------------------------
// Small fittings (every bounding-box side under .35 m) go on DETAIL, which the road reflection skips.
function fittings(fn) {
  return scope({ layer: LAYERS.DETAIL }, fn);
}

// Glazing pane of w × h m facing +z (turned by rotationY), drawn after the other transparent surfaces.
function glassPane(x, y, z, w, h, rotationY = 0, parent = world) {
  const pane = panel(x, y, z, w, h, glass, rotationY, parent);
  pane.renderOrder = 2;
  return pane;
}

// Band clamped round a vertical pipe of radius r.
function pipeBand(x, y, z, r) {
  return cyl(x, y, z, r + 0.008, 0.03, metal, world, 12);
}

// Gully grate (.24 × .012 × .24) set into the pavers under a downpipe's shoe, with four bars.
function gully(x, z) {
  box(x, 0.2045, z, 0.24, 0.012, 0.24, dark);
  for (let i = 0; i < 4; i++) box(x - 0.075 + i * 0.05, 0.2115, z, 0.014, 0.002, 0.20, metal, world, false);
}

// Shell: walls, floor, glazing, sliding doors, entrance mat ---------------------------
export function buildShell() {
  shellWalls();
  shopFloor();
  frontGlazing();
  sideGlazing();
  const doors = slidingDoors();
  entranceMat();

  return {
    doors,
    update(f) {
      const phase = f.t % 24;
      const opening = smooth(9, 11, phase) * (1 - smooth(15, 17, phase));
      doors.left.position.x = DOOR.closedX[0] - opening * DOOR.travel;
      doors.right.position.x = DOOR.closedX[1] + opening * DOOR.travel;
      if (opening > 0 && opening < 1) f.invalidate('reflection');
    },
    // Each leaf becomes three draws: its frame (toon), its glass and its decal.
    afterMerge() {
      mergeStatic(doors.left, { includeRoot: true });
      mergeStatic(doors.right, { includeRoot: true });
    },
  };
}

// Walls run from the paver top to the slab underside (WALK_Y → WALL_TOP). The left wall and the right pier
// run on to the back face, so both back corners are closed; a dark base band sits 12 mm proud at the foot.
function shellWalls() {
  const height = DATUM.WALL_TOP - WALK_Y;
  const y = WALK_Y + height / 2;
  const pierZ1 = SHOP.rightPierZ1;
  box(-4.86, y, -2.12, 0.16, height, 5.64, toon(PALETTE.wallSide));
  box(-0.995, y, -4.86, 7.57, height, 0.16, toon(PALETTE.wallBack));
  box(2.87, y, (SHOP.z0 + pierZ1) / 2, 0.16, height, pierZ1 - SHOP.z0, toon(PALETTE.wallSide));

  const band = toon(PALETTE.baseBand);
  box(-4.946, 0.263, -2.126, 0.012, 0.12, 5.652, band, world, false);
  box(-0.995, 0.263, -4.946, 7.914, 0.12, 0.012, band, world, false);
  box(2.956, 0.263, (SHOP.z0 - 0.012 + pierZ1) / 2, 0.012, 0.12, pierZ1 - SHOP.z0 + 0.012, band, world, false);
}

// Floor slab and tiles. Each tile's colour takes one draw from the shared stream. The tile tops are the
// floor datum. The front row stops at the threshold's back edge: in the doorway it meets the threshold
// flush, and under the fixed bays the last 2 cm sit inside the sill bases.
function shopFloor() {
  box(-1, 0.275, -2.1, 7.8, 0.18, 5.6, white);
  const tileHeight = 0.022;
  const frontEdge = THRESHOLD.z0;
  for (let x = -4.54; x < 2.72; x += 0.51) {
    for (let z = -4.52; z < 0.6; z += 0.51) {
      const color = rand() > 0.6 ? PALETTE.floorB : PALETTE.floorA;
      const z0 = z - 0.248;
      const z1 = Math.min(z + 0.248, frontEdge);
      const opts = { glow: GLOW.floor, layer: LAYERS.DETAIL, cast: false };
      item(x, FLOOR_Y - tileHeight / 2, (z0 + z1) / 2, 0.496, tileHeight, z1 - z0, color, 0, world, opts);
    }
  }
}

// Front glazing: mullions, sill rails on either side of the doorway, header, fixed panes with handrail and
// bar, the transom bar of every bay, and a base that closes the gap under the sills.
function frontGlazing() {
  for (const x of SHOP.mullionsX) box(x, 1.92, 0.76, 0.09, 3.12, 0.12, metal);
  const base = toon(PALETTE.baseBand);
  for (const [x, w] of [[-2.64, 4.56], [2.38, 1.08]]) {
    box(x, 0.5, 0.77, w, 0.19, 0.14, metal);
    box(x, (WALK_Y + 0.405) / 2, 0.77, w, 0.405 - WALK_Y, 0.14, base);
  }
  box(-1, 3.48, 0.77, 7.94, 0.20, 0.18, cream);
  for (const [x, w] of SHOP.fixedBays) {
    glassPane(x, 1.99, SHOP.glazeZ, w, 2.78);
    box(x, 0.90, 0.801, w, 0.06, 0.022, teal, world, false);
    box(x, 1.0, 0.80, w, 0.025, 0.022, whiteExterior, world, false);
    box(x, TRANSOM_Y, 0.80, w, 0.05, 0.03, metal);
  }
}

// East glazing: mullions, panes with handrail and transom bar, sill with its base, and the head strip
// that closes the panes up to the fascia. The sill runs on to the front sill's face (z .84), closing
// the corner.
function sideGlazing() {
  for (const z of SHOP.mullionsZ) box(2.89, 1.94, z, 0.12, 3.12, 0.1, metal);
  for (const [z, d] of SHOP.sideBays) {
    glassPane(SHOP.glazeX, 1.96, z, d, 2.78, Math.PI / 2);
    box(2.92, 0.90, z, 0.022, 0.06, d, teal, world, false);
    box(2.915, TRANSOM_Y, z, 0.03, 0.05, d, metal);
  }
  const sillZ0 = SHOP.rightPierZ1 - 0.005;   // tucked 5 mm into the pier
  const sillZ = (sillZ0 + 0.84) / 2;
  const sillD = 0.84 - sillZ0;
  box(2.89, 0.5, sillZ, 0.14, 0.19, sillD, metal);
  box(2.89, (WALK_Y + 0.405) / 2, sillZ, 0.14, 0.405 - WALK_Y, sillD, toon(PALETTE.baseBand));
  box(2.90, 3.3825, -1.455, 0.10, 0.065, 4.37, cream);
}

// Automatic sliding doors: two leaves hung from the track at the transom line, an operator housing and
// transom glass above, and the threshold with its guide channel at the floor datum.
function slidingDoors() {
  const left = markDynamic(new THREE.Group());
  const right = markDynamic(new THREE.Group());
  left.name = 'doorLeft';
  right.name = 'doorRight';
  world.add(left, right);
  scope({ cast: false }, () => {
    doorLeaf(left, DOOR.closedX[0], 1);
    doorLeaf(right, DOOR.closedX[1], -1);
    // Meeting stile on the right leaf, covering the joint when the doors are closed.
    box(-0.533, 1.4575, 0.012, DOOR.stile, 2.115, 0.025, dark, right, false);
  });

  box(DOOR.centreX, TRANSOM_Y, 0.934, 2.20, 0.05, 0.065, metal);
  box(DOOR.centreX, 2.65, 0.935, 2.30, 0.12, 0.11, metal);
  glassPane(DOOR.centreX, 3.04, 0.92, 2.20, 0.66);

  // The threshold spans the doorway between the mullion centres, meeting the sill bases on both sides.
  const { x0, x1, z0, z1, top, bottom } = THRESHOLD;
  box((x0 + x1) / 2, (bottom + top) / 2, (z0 + z1) / 2, x1 - x0, top - bottom, z1 - z0, COLOR.threshold);
  box(DOOR.centreX, FLOOR_Y - 0.003, 0.90, 2.13, 0.008, 0.10, COLOR.doorGuide, world, false);
  for (const z of [0.885, 0.929]) box(DOOR.centreX, FLOOR_Y + 0.003, z, 2.13, 0.004, 0.009, metal, world, false);
  return { left, right };
}

// One leaf (1.02 × 2.115) at closed position x. `meeting` is +1 when the leaf's meeting edge faces +x.
// The glass runs from the bottom rail (underside .3975, clear of the guide) to the door head (2.515).
function doorLeaf(group, x, meeting) {
  group.position.set(x, 0, DOOR.z);
  const half = DOOR.leafW / 2;
  glassPane(0, 1.4625, 0, DOOR.leafW, 2.085, 0, group);
  for (const dx of [-half, half]) box(dx, 1.4575, 0, DOOR.stile, 2.115, 0.058, metal, group, false);
  for (const y of [0.42, 2.4925]) box(0, y, 0, DOOR.leafW, 0.045, 0.058, metal, group, false);
  // Hangers from the head rail up into the track.
  for (const dx of [-0.35, 0.35]) box(dx, 2.53, 0, 0.05, 0.03, 0.03, dark, group, false);
  box(0, 0.92, 0.02, DOOR.leafW, 0.065, 0.022, teal, group, false);
  box(0.36 * meeting, 1.10, 0.044, 0.027, 0.40, 0.038, whiteExterior, group, false);
  // A sticker-sized 自動ドア decal at eye level (1.55 m over the pavement), printed on both faces
  // ('double' shares one material, so it still merges into a single draw).
  const decal = { bg: COLOR.doorDecal, color: COLOR.doorDecalText, kind: 'exterior', back: 'double' };
  labelPanel(0, 1.75, 0.003, 0.34, 0.10, '自動ドア', decal, 0, group);
}

// Entrance mat on the pavers (L.SHOP.mat), lettered いらっしゃいませ for people walking in from the street,
// 2 mm above its top. The lettering is ground text (LABEL_PPM.ground density, groundLabel's default).
function entranceMat() {
  const { x0, x1, z0, z1, top } = SHOP.mat;
  const x = (x0 + x1) / 2;
  const z = (z0 + z1) / 2;
  box(x, (WALK_Y + top) / 2, z, x1 - x0, top - WALK_Y, z1 - z0, COLOR.entranceMat);
  const lettering = { color: COLOR.matText, kind: 'ground' };
  groundLabel(x, top + 0.002, z, 1.50, 0.33, 'いらっしゃいませ', lettering);
  // One wet pair of shoes heading indoors. Each strike stays on a single surface, clear of the track.
  fittings(() => {
    solePrint(1.60, top, 1.25, 0.16, 1, false, toon('#274746'));
    solePrint(1.17, FLOOR_Y, 0.50, 0.30, -1, false, toon('#b7b6a6', GLOW.floor));
    solePrint(1.20, FLOOR_Y, -0.01, 0.19, 1, true, toon('#cec8b2', GLOW.floor));
  });
}

// Heel and curved forefoot lugs with the arch left dry. The last step transfers fewer lugs.
function solePrint(x, surfaceY, z, turn, foot, faint, material) {
  const lugs = [];
  function pad(cx, cy, w, h, tilt) {
    const s = new THREE.Shape();
    s.absellipse(foot * cx, cy, w / 2, h / 2, 0, 2 * Math.PI, false, tilt * foot);
    lugs.push(s);
  }
  pad(0.004, -0.072, 0.053, 0.049, 0.14);
  for (let row = 0; row < 3; row++) {
    const y = 0.018 + row * 0.024;
    pad(0.018 - row * 0.002, y, 0.034, 0.015, -0.36);
    if (!faint || row !== 1) pad(-0.020, y + 0.005, 0.030, 0.014, 0.36);
  }
  if (!faint) pad(-0.009, 0.089, 0.053, 0.022, 0.08);
  const imprint = mesh(new THREE.ShapeGeometry(lugs, 5), material, x, surfaceY + 0.0007, z);
  imprint.rotation.set(-Math.PI / 2, 0, turn);
  imprint.castShadow = false;
}

// Fascia and canopy -------------------------------------------------------------------
export function buildFascia() {
  const sign = fasciaBand();
  canopy();
  const material = sign.material;
  return {
    // Rare, slight dips of the main sign's brightness.
    update(f) {
      const dip = f.reducedMotion ? 0 : 0.055 * Math.pow(Math.sin(f.t * 1.8) * Math.sin(f.t * 0.43), 18);
      material.color.setScalar(material.userData.gain * (1 - dip));
    },
  };
}

// The fascia wraps the glazed corner: front band, right band and a .53 m return at the left end. One cap
// profile (.10 tall, 8.5 cm overhang) and one trim line run round the corner, and the mint light box
// wraps it (front to FASCIA.stripFrontX1, right to FASCIA.stripRightZ1). Returns the main sign (dynamic).
// The caps' roof-side edges stop inside the parapets (CAP_INNER), so no cap top is coplanar with the roof
// deck (both top out at ROOF_TOP).
function fasciaBand() {
  const y = (FASCIA.y0 + FASCIA.y1) / 2;
  const h = FASCIA.y1 - FASCIA.y0;
  const band = toon(PALETTE.fascia, GLOW.fascia);
  box(-0.9475, y, 0.83, 8.325, h, 0.39, band);
  box(3.03, y, -2.04, 0.37, h, 5.71, band);
  box(-5.025, y, 0.37, 0.17, h, 0.53, band);

  box(-0.9025, y, 1.033, 8.255, 0.43, 0.02, EMIT.signBox, world, false);
  box(3.225, y, -1.881, 0.021, 0.43, 5.848, EMIT.signBox, world, false);

  const capOuter = { z: 1.11, x: 3.30 };
  box(-0.9275, 4.01, (CAP_INNER.z + capOuter.z) / 2, 8.455, 0.10, capOuter.z - CAP_INNER.z, metal);
  box((CAP_INNER.x + capOuter.x) / 2, 4.01, -1.8975, capOuter.x - CAP_INNER.x, 0.10, 6.015, metal);
  box(-5.0475, 4.01, 0.33, 0.215, 0.10, 0.54, metal);

  box(-0.88, 3.46, 1.04, 8.30, 0.085, 0.04, teal, world, false);
  box(3.25, 3.46, -1.8725, 0.04, 0.085, 5.865, teal, world, false);

  // Fascia-size signs, read from the street: LABEL_PPM.fascia density.
  const sideSign = { bg: PALETTE.fasciaLabel, color: COLOR.sideSignText, kind: 'sign', size: 0.85, ppm: LABEL_PPM.fascia };
  labelPanel(3.2375, 3.72, -1.881, 3.53, 0.37, 'KOMOREBI', sideSign, Math.PI / 2);
  const mainSign = { bg: PALETTE.fasciaLabel, color: COLOR.signText, kind: 'sign', size: 0.85, ppm: LABEL_PPM.fascia, dynamic: true };
  return labelPanel(-0.9025, 3.72, 1.045, 6.1, 0.37, 'こもれび マート', mainSign);
}

// One L-shaped canopy (L.CANOPY): decks, a lip line that runs round the corner, panes and the light strip.
// The decks start at the glazing's outer faces (front mullions z .82, side mullions x 2.95), so no teal beam
// shows inside the shop, and the right deck runs on to the front deck's inner edge (right.z1 = front.z0),
// so the corner of the L is closed.
function canopy() {
  const deckY = (DATUM.CANOPY_Y[0] + DATUM.CANOPY_Y[1]) / 2;
  const deckH = DATUM.CANOPY_Y[1] - DATUM.CANOPY_Y[0];
  const { front, right } = CANOPY;
  box((front.x0 + front.x1) / 2, deckY, (front.z0 + front.z1) / 2, front.x1 - front.x0, deckH, front.z1 - front.z0, teal);
  box((right.x0 + right.x1) / 2, deckY, (right.z0 + right.z1) / 2, right.x1 - right.x0, deckH, right.z1 - right.z0, teal);
  // The right lip runs on to the front lip's outer face, so the lip line is unbroken at the corner.
  box(-0.8125, 3.315, front.lipZ, 8.455, 0.085, 0.08, metal);
  box(right.lipX, 3.315, -1.0, 0.08, 0.085, 5.26, metal);

  const pane = toon(PALETTE.canopyPane);
  const paneZ = (front.z0 + 1.56) / 2;
  const paneD = 1.56 - front.z0;
  for (let i = 0; i < 10; i++) box(-4.64 + i * 0.79, 3.354, paneZ, 0.75, 0.026, paneD, pane, world, false);
  box(3.055, 3.354, paneZ, 0.60, 0.026, paneD, pane, world, false);
  // Six right panes with 4 cm joints, from 2 cm inside the deck's back end to 4 cm short of the corner pane.
  const first = right.z0 + 0.02;
  const last = right.z1 - 0.04;
  const sidePane = (last - first - 5 * 0.04) / 6;
  for (let j = 0; j < 6; j++) {
    box(3.16, 3.354, first + sidePane / 2 + j * (sidePane + 0.04), 0.38, 0.026, sidePane, pane, world, false);
  }

  box(-1, 3.275, 1.22, 7.40, 0.035, 0.045, EMIT.canopyStrip, world, false);
}

// Roof and rooftop ------------------------------------------------------------------------
// roofGroup is dynamic: after the world merge, afterMerge() bakes it into a few draws whose materials fade
// when the camera looks down on the shop. It keeps casting shadows when faded.
export function buildRoof() {
  const group = markDynamic(new THREE.Group());
  group.name = 'roof';
  world.add(group);
  scope({ layer: LAYERS.BASE, cast: true, receive: true }, () => {
    roofShell(group);
    rooftopUnits(group);
    roofPuddles(group);
    // Interior ceiling (CEILING_Y), light and flat; it fades with the roof.
    const ceiling = toon(PALETTE.ceiling, GLOW.panelLit);
    box(-0.965, DATUM.CEILING_Y + 0.015, -2.05, 7.63, 0.03, 5.46, ceiling, group, false);
  });

  const fading = [];
  let lastAlpha = -1;
  let lastOpaque = null;
  return {
    group,
    // Everything in the group (moss and ceiling fixtures included) shares layer BASE and the shadow flags,
    // so it merges into one draw per family: roof sheen, toon, emitters and ink.
    afterMerge() {
      group.traverse((o) => {
        if (!o.isMesh) return;
        o.layers.set(LAYERS.BASE);
        o.castShadow = true;
        o.receiveShadow = true;
      });
      const { materials } = mergeStatic(group, { includeRoot: true, fade: true });
      for (const m of materials) {
        fading.push({ m, opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite });
      }
    },
    update(f) {
      const alpha = 1 - 0.97 * f.cutaway;
      if (alpha === lastAlpha) return;
      lastAlpha = alpha;
      for (const entry of fading) entry.m.opacity = entry.opacity * alpha;
      const opaque = alpha > 0.995;
      if (opaque === lastOpaque) return;
      lastOpaque = opaque;
      for (const entry of fading) {
        entry.m.transparent = opaque ? entry.transparent : true;
        entry.m.depthWrite = opaque ? entry.depthWrite : false;
        entry.m.needsUpdate = true;
      }
    },
  };
}

// Slab, deck, parapets and coping on four sides, standing seams, drains with scuppers, and the vent.
// The deck runs under the front and right parapets to 2 mm short of the fascia caps (CAP_INNER), so it
// never lies beside a cap at the same height.
function roofShell(group) {
  box(-1, 3.91, -2.11, 8.05, 0.16, 5.67, roofToon(PALETTE.roofSlab), group);
  const deck = { x0: -4.885, x1: CAP_INNER.x - 0.002, z0: -4.81, z1: CAP_INNER.z - 0.002 };
  box((deck.x0 + deck.x1) / 2, 4.025, (deck.z0 + deck.z1) / 2, deck.x1 - deck.x0, 0.07, deck.z1 - deck.z0, roofToon(PALETTE.roofDeck), group);

  const parapet = roofToon(PALETTE.parapet);
  box(-1, 4.11, -4.89, 8.1, 0.25, 0.13, parapet, group);
  box(-1, 4.11, 0.64, 8.1, 0.25, 0.13, parapet, group);
  box(-4.99, 4.11, -2.1, 0.13, 0.25, 5.61, parapet, group);
  box(2.98, 4.11, -2.1, 0.13, 0.25, 5.61, parapet, group);

  const coping = roofToon(PALETTE.coping);
  box(-1, 4.25, -4.89, 8.14, 0.03, 0.17, coping, group);
  box(-1, 4.25, 0.64, 8.14, 0.03, 0.17, coping, group);
  box(-4.99, 4.25, -2.125, 0.17, 0.03, 5.70, coping, group);
  box(2.98, 4.25, -2.125, 0.17, 0.03, 5.70, coping, group);

  const seam = roofToon(PALETTE.roofSeam);
  for (let x = -4.55; x < 2.8; x += 0.5) box(x, 4.063, -2.1, 0.017, 0.007, 5.28, seam, group, false);

  for (const x of ROOF_DRAINS_X) {
    cyl(x, 4.064, -4.62, 0.07, 0.008, dark, group, 24);
    box(x, 4.09, -4.89, 0.12, 0.06, 0.15, dark, group);
  }

  ventPipe(group, 0.67, -3.69);
}

// Exhaust vent standing on the deck (r .16, top 4.34) with a conical rain cap held 6 cm above the pipe
// by four flat straps fixed to the pipe wall, so the vent opening reads as a gap, not a floating lid. The
// opening shows dark inside a 1.4 cm rim.
function ventPipe(group, x, z) {
  const r = 0.16;
  const top = DATUM.ROOF_TOP + 0.28;
  cyl(x, DATUM.ROOF_TOP + 0.14, z, r, 0.28, metal, group);
  cyl(x, top + 0.0015, z, r - 0.014, 0.003, dark, group);
  const capUnderside = top + 0.06;
  const capHeight = 0.07;
  mesh(new THREE.CylinderGeometry(0.03, 0.235, capHeight, 20), metal, x, capUnderside + capHeight / 2, z, group, true);
  // Straps sit on the 12-sided pipe's flat faces (at 45° + k·90°, .1545 from the axis), from 6 cm down the
  // wall into the cap.
  const strapRadius = r * Math.cos(Math.PI / 12) + 0.006;
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * Math.PI / 2;
    const strap = box(x + Math.cos(a) * strapRadius, (top - 0.06 + capUnderside + 0.01) / 2, z + Math.sin(a) * strapRadius,
      0.028, capUnderside + 0.01 - (top - 0.06), 0.012, metal, group);
    strap.rotation.y = Math.PI / 2 - a;
  }
}

// Two condensing units on steel rails over concrete blocks, their line set running in a cover duct along
// the deck to the roof hood where it enters the building.
function rooftopUnits(group) {
  const deck = DATUM.ROOF_TOP;
  const blocks = toon(PALETTE.curbB);
  for (const z of [-3.81, -3.53]) {
    for (const x of [-3.90, -2.665, -1.43]) box(x, deck + 0.025, z, 0.20, 0.05, 0.16, blocks, group);
    box(-2.665, deck + 0.075, z, 2.70, 0.05, 0.07, dark, group);
  }
  const unitY = deck + 0.10 + 0.465;
  for (const x of [-3.35, -1.98]) {
    aircon(x, unitY, -3.67, group);
    box(x + 0.35, 4.40, -3.985, 0.08, 0.08, 0.11, cream, group);
    box(x + 0.35, 4.26, -4.06, 0.08, 0.36, 0.10, cream, group);
  }
  box(-1.95, deck + 0.03, -4.06, 2.18, 0.06, 0.10, cream, group);
  box(-0.70, deck + 0.10, -4.06, 0.32, 0.20, 0.30, cream, group);
  box(-0.70, deck + 0.22, -4.06, 0.40, 0.04, 0.38, metal, group);
}

// Three shallow puddles on the deck. They are the specified 50 % film of COLOR.wetFilm pre-blended over the
// deck colour and drawn with the roof sheen, so they merge with the roof instead of costing a transparent
// draw. Their outlines are wobbly ellipses from their own stream.
function roofPuddles(group) {
  const film = new THREE.Color(PALETTE.roofDeck).lerp(new THREE.Color(COLOR.wetFilm), 0.5);
  const material = roofToon('#' + film.getHexString());
  const random = seededRandom(4061);
  for (const [x, z, w, d] of [[-4.25, -4.40, 0.90, 0.48], [2.30, -4.40, 0.70, 0.40], [-1.40, -1.20, 0.52, 0.30]]) {
    const geometry = new THREE.ShapeGeometry(puddleShape(w, d, random), 1);
    geometry.rotateX(-Math.PI / 2);
    mesh(geometry, material, x, DATUM.ROOF_TOP + 0.0015, z, group);
  }
}

// Closed outline of a w × d puddle: an ellipse with two gentle random harmonics.
function puddleShape(w, d, random) {
  const shape = new THREE.Shape();
  const phase2 = random() * Math.PI * 2;
  const phase3 = random() * Math.PI * 2;
  const steps = 28;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const r = 1 + 0.10 * Math.sin(2 * a + phase2) + 0.07 * Math.sin(3 * a + phase3);
    const px = Math.cos(a) * r * w / 2 / 1.17;
    const py = Math.sin(a) * r * d / 2 / 1.17;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();
  return shape;
}

// Condensing unit (1.17 × .71 × .52) centred at (x, y, z): fan grille on the local +z face, fins beside it,
// feet .465 below the centre. Turned by `rotation` about y.
function aircon(x, y, z, parent = world, rotation = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotation;
  parent.add(g);
  box(0, 0, 0, 1.17, 0.71, 0.52, cream, g);
  box(-0.4, -0.40, 0, 0.13, 0.13, 0.43, dark, g);
  box(0.4, -0.40, 0, 0.13, 0.13, 0.43, dark, g);
  const fan = cyl(-0.22, 0, 0.2725, 0.24, 0.025, dark, g, 24);
  fan.rotation.x = Math.PI / 2;
  for (let i = 0; i < 5; i++) {
    const spoke = box(-0.22, 0, 0.29, 0.36, 0.027, 0.015, metal, g, false);
    spoke.rotation.z = i * Math.PI / 5;
  }
  fittings(() => {
    for (let j = 0; j < 7; j++) box(0.34, -0.25 + j * 0.08, 0.272, 0.25, 0.018, 0.025, metal, g, false);
  });
  return g;
}

// Back side --------------------------------------------------------------------------------
export function buildBackSide() {
  backDoor();
  backServices();
  backDrainage();
  sideAlleyCondenser();
  leftWallDetails();
  return {};
}

// Staff door at L.BACK_DOOR, aligned with the STAFF ONLY door inside: steel leaf in a 1.02 × 2.11 frame
// standing on the step (whose top is the floor datum), lever and rosette, plate, canopy on two brackets,
// and the lamp whose light (L9) and decals live in lighting.js / effects.js.
function backDoor() {
  const { x, leafZ, step, canopy: hood, lens } = BACK_DOOR;
  const leafHeight = 2.06;
  const frameHeight = 2.11;
  const frameZ = -4.957;
  box(x, FLOOR_Y + leafHeight / 2, leafZ, 0.92, leafHeight, 0.04, toon(PALETTE.backDoor));
  for (const dx of [-0.485, 0.485]) box(x + dx, FLOOR_Y + frameHeight / 2, frameZ, 0.05, frameHeight, 0.05, metal);
  box(x, FLOOR_Y + frameHeight - 0.025, frameZ, 0.92, 0.05, 0.05, metal);
  fittings(() => {
    // Lever on the lock side (+x), on the same spindle as the staff door's lever inside (interior.js):
    // same edge and height, so both faces of the door agree.
    const handleX = x + 0.36;
    const handleY = FLOOR_Y + 0.95;
    const rosette = cyl(handleX, handleY, -4.977, 0.032, 0.01, metal, world, 16);
    rosette.rotation.x = Math.PI / 2;
    box(handleX, handleY, -4.99, 0.022, 0.022, 0.03, metal, world, false);
    box(handleX - 0.055, handleY, -5.0, 0.13, 0.022, 0.022, metal);
    const keyhole = cyl(handleX, handleY - 0.10, -4.975, 0.018, 0.008, dark, world, 12);
    keyhole.rotation.x = Math.PI / 2;
  });
  const plate = { sub: 'STAFF ONLY', bg: COLOR.doorPlate, color: COLOR.doorPlateText, kind: 'exterior' };
  labelPanel(x, 1.95, -4.974, 0.36, 0.12, '従業員出入口', plate, Math.PI);

  const stepCentre = [(step.x0 + step.x1) / 2, (WALK_Y + FLOOR_Y) / 2, (step.z0 + step.z1) / 2];
  box(...stepCentre, step.x1 - step.x0, FLOOR_Y - WALK_Y, step.z1 - step.z0, toon(PALETTE.backStep));

  box(x, hood.y, hood.z, hood.w, 0.05, hood.d, toon(PALETTE.parapet));
  const hoodUnderside = hood.y - 0.025;
  for (const dx of [-0.62, 0.62]) {
    rod([x + dx, 2.30, -4.945], [x + dx, hoodUnderside - 0.003, -5.36], 0.014, metal);
    rod([x + dx, hoodUnderside - 0.008, -4.945], [x + dx, hoodUnderside - 0.008, -5.40], 0.010, metal);
  }
  fittings(() => {
    box(x, 2.55, -4.995, 0.22, 0.10, 0.11, dark);
    box(...lens, 0.16, 0.02, 0.06, EMIT.lampHead, world, false);
  });
}

// Back wall, from left to right: stocker, louver, switchgear with its feed conduit, refrigerant duct,
// condensing unit on its pad, crates under the meter, the weatherhead mast (and the back door).
function backServices() {
  garbageStocker();

  box(-2.4, 1.72, -4.976, 0.83, 1.06, 0.16, dark);
  for (let y = 1.34; y < 2.2; y += 0.13) box(-2.4, y, -5.065, 0.73, 0.025, 0.016, metal, world, false);

  box(-0.90, 1.14, -4.987, 0.57, 0.82, 0.12, metal);
  rod([-0.90, 1.55, -4.968], [-0.90, DATUM.WALL_TOP, -4.968], 0.022, metal);
  fittings(() => {
    for (const y of [2.3, 3.2]) box(-0.90, y, -4.954, 0.06, 0.02, 0.028, metal, world, false);
  });

  box(-0.42, 2.10, -4.975, 0.10, 3.20, 0.07, cream);
  fittings(() => box(-0.36, 0.55, -4.975, 0.22, 0.10, 0.07, cream));

  box(0.30, WALK_Y + 0.03, -5.25, 1.24, 0.06, 0.64, toon(PALETTE.curbB));
  aircon(0.30, 0.728, -5.23, world, Math.PI);

  for (let k = 0; k < 3; k++) crate(1.13, WALK_Y + k * 0.30, -5.235, k < 2);

  meterAndWeatherhead();
}

// Folding crate (.36 × .29 × .53) standing at height y, with handle slots; `rim` adds the stacking lip the
// next crate rests on.
function crate(x, y, z, rim) {
  const color = toon(PALETTE.crate);
  box(x, y + 0.145, z, 0.36, 0.29, 0.53, color);
  if (rim) box(x, y + 0.295, z, 0.34, 0.01, 0.51, color, world, false);
  fittings(() => {
    box(x, y + 0.225, z - 0.268, 0.14, 0.035, 0.006, dark, world, false);
    box(x + 0.183, y + 0.225, z, 0.006, 0.035, 0.20, dark, world, false);
  });
}

// Electric meter with dial and display on the wall, its mast conduit up to the weatherhead where the
// service drop from pole B lands.
function meterAndWeatherhead() {
  const [x, y, z] = WEATHERHEAD;
  fittings(() => {
    box(x, 1.55, -5.0, 0.22, 0.34, 0.12, toon(COLOR.meterBox));
    const dial = cyl(x, 1.61, -5.066, 0.065, 0.012, toon(COLOR.meterFace), world, 20);
    dial.rotation.x = Math.PI / 2;
    box(x, 1.48, -5.063, 0.11, 0.03, 0.006, dark, world, false);
  });
  rod([x, 1.72, -4.985], [x, 3.42, -4.985], 0.022, metal);
  fittings(() => {
    tube([[x, 3.40, -4.985], [x, 3.47, -4.995], [x, 3.515, -5.05]], 0.022, metal, world, 8);
    box(x, y + 0.035, z + 0.03, 0.09, 0.07, 0.08, dark);
    for (const strapY of [2.3, 3.1]) box(x, strapY, -4.9515, 0.05, 0.02, 0.023, metal, world, false);
  });
}

// Garbage stocker (1.20 × .95 × .73): base frame, corner posts, rails, mesh bars every .08 m, lid, two bags.
function garbageStocker() {
  const x0 = -4.40;
  const x1 = -3.20;
  const z0 = -5.70;
  const z1 = -4.97;
  const height = 0.95;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  box(cx, WALK_Y + 0.015, cz, x1 - x0, 0.03, z1 - z0, dark);
  for (const x of [x0 + 0.02, x1 - 0.02]) {
    for (const z of [z0 + 0.02, z1 - 0.02]) box(x, WALK_Y + height / 2, z, 0.04, height, 0.04, metal);
  }
  for (const y of [WALK_Y + 0.49, WALK_Y + 0.92]) {
    box(cx, y, z0 + 0.012, x1 - x0, 0.03, 0.024, metal, world, false);
    box(x0 + 0.012, y, cz, 0.024, 0.03, z1 - z0, metal, world, false);
    box(x1 - 0.012, y, cz, 0.024, 0.03, z1 - z0, metal, world, false);
  }
  const barY = WALK_Y + 0.03 + 0.45;
  const bar = (x, z) => item(x, barY, z, 0.012, 0.90, 0.012, COLOR.stockerMesh, 0, world, { glow: GLOW.none });
  for (let x = x0 + 0.08; x < x1 - 0.04; x += 0.08) {
    bar(x, z0 + 0.006);
    bar(x, z1 - 0.006);
  }
  for (let z = z0 + 0.08; z < z1 - 0.04; z += 0.08) {
    bar(x0 + 0.006, z);
    bar(x1 - 0.006, z);
  }
  box(cx, WALK_Y + height + 0.015, cz, x1 - x0 + 0.04, 0.03, z1 - z0 + 0.04, toon(PALETTE.stockerLid));

  for (const [x, z, s, c] of [[-4.05, -5.30, 1.0, 0], [-3.55, -5.42, 0.92, 1]]) {
    const bag = mesh(new THREE.SphereGeometry(0.25, 14, 10), toon(COLOR.binBags[c]), x, WALK_Y + 0.03 + 0.2 * s, z);
    bag.scale.set(s, 0.8 * s, 0.9 * s);
    fittings(() => mesh(new THREE.ConeGeometry(0.035, 0.07, 6), toon(COLOR.binBags[c]), x, WALK_Y + 0.03 + 0.4 * s + 0.025, z));
  }
}

// Rain heads under the scuppers and the back downpipes down to their gullies.
function backDrainage() {
  for (const x of ROOF_DRAINS_X) {
    tube([[x, 3.84, -5.03], [x, 3.70, -5.02], [x, 0.34, -5.02], [x, 0.25, -5.12]], 0.045, metal);
    fittings(() => {
      box(x, 3.93, -5.0225, 0.18, 0.20, 0.155, metal);
      for (const y of [1.0, 2.0, 3.0]) {
        pipeBand(x, y, -5.02, 0.045);
        box(x, y, -4.9575, 0.02, 0.025, 0.035, metal, world, false);
      }
      gully(x, -5.20);
    });
  }
}

// Side-alley condensing unit, its pipe run back to the wall and up a duct cover.
function sideAlleyCondenser() {
  aircon(3.47, 0.668, -4.23, world, Math.PI / 2);
  tube([[3.50, 0.62, -4.70], [3.50, 1.04, -4.84], [3.10, 1.04, -4.84], [2.96, 1.04, -4.84]], 0.046, cream);
  box(2.985, 1.95, -4.84, 0.07, 1.80, 0.10, cream);
  fittings(() => {
    box(3.01, 1.04, -4.84, 0.12, 0.12, 0.10, cream);
    box(2.985, 2.86, -4.84, 0.08, 0.03, 0.11, cream);
  });
}

// Left wall: a lit logo box under the eaves and a hose reel by its tap.
function leftWallDetails() {
  box(-4.995, 3.17, -2.2, 0.11, 0.45, 1.60, toon(PALETTE.fascia, GLOW.fascia));
  const logo = { bg: PALETTE.fasciaLabel, color: COLOR.sideSignText, kind: 'lit', ppm: LABEL_PPM.high };
  labelPanel(-5.051, 3.17, -2.2, 1.50, 0.36, 'KOMOREBI', logo, -Math.PI / 2);
  hoseReel(0.55, -3.6);
}

// Hose reel on a wall bracket on the left wall (outer face SHOP.x0), its drum centred 8 cm off the wall and
// facing −x, hose coiled on it and led up to the tap; every part is placed from the wall face.
function hoseReel(y, z) {
  const wall = SHOP.x0;
  const x = wall - 0.08;
  const hose = toon(COLOR.hose);
  const reel = cyl(x, y, z, 0.18, 0.10, teal, world, 24);
  reel.rotation.z = Math.PI / 2;
  const hosePath = [[wall - 0.07, y + 0.40, z + 0.12], [wall - 0.09, y + 0.26, z + 0.11], [wall - 0.13, y + 0.10, z + 0.06], [x - 0.07, y + 0.02, z + 0.01]];
  tube(hosePath, 0.014, hose, world, 16);
  fittings(() => {
    box(wall - 0.015, y + 0.05, z, 0.03, 0.30, 0.10, dark);
    const coil = mesh(new THREE.TorusGeometry(0.125, 0.024, 8, 32), hose, x - 0.058, y, z);
    coil.rotation.y = Math.PI / 2;
    const hub = cyl(x - 0.06, y, z, 0.05, 0.03, metal, world, 12);
    hub.rotation.z = Math.PI / 2;
    rod([wall, y + 0.42, z + 0.12], [wall - 0.07, y + 0.42, z + 0.12], 0.016, metal);
    box(wall - 0.06, y + 0.455, z + 0.12, 0.012, 0.03, 0.07, teal);
  });
}

// Frontage --------------------------------------------------------------------------------
// A long build (labels, bicycles): it paces the boot between its parts (kit.pace), so no boot task runs
// long; main.js awaits the returned promise before the next build.
export async function buildFrontage() {
  const parts = [
    frontDownpipes,
    () => vendingMachine(VENDING.A, PALETTE.vendingA),
    () => vendingMachine(VENDING.B, PALETTE.vendingB),
    recyclingBins,
    umbrellaRack,
    windowPosters,
    noticeBoard,
    () => bicycle(BIKE, COLOR.bikeFrame),
    () => bicycle({ ...STAFF_BIKE, y: BIKE.y }, COLOR.staffBikeFrame),
  ];
  for (const part of parts) {
    part();
    await pace();
  }
  return {};
}

// Downpipes from the canopy lip down the two front corners, clamped at 1.0, 2.0 and 2.9 m, each ending
// over a gully grate in the pavers.
function frontDownpipes() {
  const pipes = [
    { path: [[-4.98, 3.29, 1.59], [-4.98, 3.22, 1.50], [-4.98, 3.22, 0.95], [-4.93, 3.12, 0.88], [-4.93, 0.34, 0.88], [-4.93, 0.25, 0.97]],
      x: -4.93, z: 0.88, anchor: [-4.93, 0.69], grate: [-4.93, 1.02] },
    { path: [[2.98, 3.29, 1.59], [2.98, 3.22, 1.50], [2.98, 3.22, 0.99], [3.00, 3.12, 0.93], [3.00, 0.34, 0.93], [3.00, 0.25, 1.02]],
      x: 3.00, z: 0.93, anchor: [2.92, 0.79], grate: [3.00, 1.07] },
  ];
  for (const { path, x, z, anchor, grate } of pipes) {
    tube(path, 0.040, metal);
    fittings(() => {
      for (const y of [1.0, 2.0, 2.9]) {
        pipeBand(x, y, z, 0.040);
        rod([x, y, z], [anchor[0], y, anchor[1]], 0.011, metal);
      }
      gully(...grate);
    });
  }
}

// Slim drinks machine (.88 × 1.83 × .72) standing on the pavers, front face at local z .36: lit header
// with caption, sample window with 3 × 5 bottles, tags and buttons, coin panel, pickup slot, kick plate.
function vendingMachine({ x, caption }, body) {
  const g = new THREE.Group();
  g.name = 'vending ' + caption;
  g.position.set(x, WALK_Y, VENDING.z);
  world.add(g);
  box(0, VENDING.h / 2, 0, VENDING.w, VENDING.h, VENDING.d, toon(body), g);
  box(0, 1.845, 0, 0.90, 0.03, 0.74, metal, g);
  box(0, 1.70, 0.363, 0.80, 0.18, 0.012, EMIT.vendHeader, g, false);
  const captionStyle = { bg: COLOR.vendingCaption, color: COLOR.vendingCaptionText, kind: 'lit' };
  labelPanel(0, 1.70, 0.371, 0.76, 0.15, caption, captionStyle, 0, g);
  box(-0.09, 1.27, 0.366, 0.66, 0.62, 0.02, EMIT.vendDisplay, g, false);

  fittings(() => {
    // Rows stand on shelf lines inside the window, each bottle with cap, price tag and button.
    for (let row = 0; row < 3; row++) {
      const shelf = 1.015 + row * 0.20;
      for (let col = 0; col < 5; col++) {
        const dx = -0.36 + col * 0.125;
        cyl(dx, shelf + 0.06, 0.392, 0.028, 0.12, toon(palette[(row * 2 + col) % 8], GLOW.panelLit), g, 12);
        cyl(dx, shelf + 0.13, 0.392, 0.016, 0.02, whiteExterior, g, 12);
        item(dx, shelf - 0.011, 0.379, 0.07, 0.022, 0.006, COLOR.sampleTag, 0, g, { glow: GLOW.panelLit });
        box(dx, shelf - 0.04, 0.381, 0.05, 0.014, 0.012, teal, g, false);
      }
    }
    box(0.33, 1.10, 0.37, 0.14, 0.30, 0.02, COLOR.vendingPanel, g);
    box(0.33, 1.215, 0.3815, 0.09, 0.022, 0.003, EMIT.smallWarm, g, false);
    box(0.33, 1.165, 0.383, 0.012, 0.045, 0.006, dark, g, false);
    box(0.33, 1.07, 0.383, 0.09, 0.014, 0.006, dark, g, false);
    box(0.33, 0.985, 0.384, 0.06, 0.035, 0.008, metal, g, false);
  });
  box(0, 0.36, 0.355, 0.62, 0.20, 0.012, dark, g);
  box(0, 0.415, 0.363, 0.58, 0.07, 0.006, metal, g, false);
  box(0, 0.06, 0.364, 0.86, 0.12, 0.008, dark, g, false);
  return g;
}

// Recycling station beside the entrance: three bins with lids, throw holes and labels.
function recyclingBins() {
  const labels = ['缶', 'PET', '紙'];
  for (let i = 0; i < 3; i++) {
    const x = -3.83 + i * 0.43;
    box(x, WALK_Y + 0.495, 1.18, 0.39, 0.99, 0.46, toon(i === 1 ? COLOR.binPet : COLOR.binGeneral));
    box(x, WALK_Y + 1.005, 1.18, 0.42, 0.065, 0.49, metal);
    fittings(() => {
      const hole = cyl(x, 1.04, 1.416, 0.09, 0.012, dark, world, 20);
      hole.rotation.x = Math.PI / 2;
      labelPanel(x, 0.73, 1.412, 0.26, 0.19, labels[i], { color: COLOR.binText, kind: 'exterior' });
    });
  }
}

// Folded canopy: a fluted, slightly twisted bundle cinched below its loose upper skirt.
function foldedCanopy() {
  const profile = [[0, 0], [0.012, 0.035], [0.047, 0.40], [0.037, 0.65],
    [0.075, 0.89], [0.058, 0.97], [0.014, 1], [0, 1]];
  const geo = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 14);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getX(i), pos.getZ(i));
    const outer = Math.round(a * 7 / Math.PI) % 2 === 0;
    const y = pos.getY(i);
    const r = Math.hypot(pos.getX(i), pos.getZ(i)) * (outer ? 1 : 0.60);
    const phi = a + 0.44 * y;
    pos.setXYZ(i, r * Math.sin(phi), y + (y > 0.85 && y < 1 ? 0.016 * Math.cos(3 * a) : 0), r * Math.cos(phi));
  }
  geo.computeVertexNormals();
  return geo;
}

// Umbrella rack with four folded umbrellas standing tip-down; the pale hooked one is clear vinyl.
function umbrellaRack() {
  const rack = new THREE.Group();
  rack.position.set(2.37, WALK_Y - 0.02, 1.30);
  world.add(rack);
  for (const x of [-0.32, 0.32]) {
    for (const z of [-0.14, 0.14]) rod([x, 0.02, z], [x, 0.66, z], 0.018, metal, rack);
  }
  box(0, 0.05, 0, 0.74, 0.05, 0.39, metal, rack);
  for (const y of [0.36, 0.65]) {
    rod([-0.34, y, -0.17], [0.34, y, -0.17], 0.018, metal, rack);
    rod([-0.34, y, 0.17], [0.34, y, 0.17], 0.018, metal, rack);
    rod([-0.34, y, -0.17], [-0.34, y, 0.17], 0.018, metal, rack);
    rod([0.34, y, -0.17], [0.34, y, 0.17], 0.018, metal, rack);
  }
  const canopy = foldedCanopy();
  const vinylFilm = new THREE.MeshBasicMaterial({ color: COLOR.vinylUmbrella, transparent: true,
    opacity: 0.34, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  const heights = [0.79, 0.99, 0.85, 0.75];
  const turns = [0.5, 2.86, -0.25, -1.2];
  const leans = [-0.10, 0.08, -0.06, 0.04];
  for (let i = 0; i < heights.length; i++) {
    const stick = new THREE.Group();
    stick.position.set(-0.24 + i * 0.16, 0.075, i % 2 ? 0.057 : -0.064);
    stick.rotation.set(0, turns[i], leans[i]);
    rack.add(stick);
    const h = heights[i];
    const length = h * 0.79;
    const vinyl = i === 1;
    const sleeve = mesh(canopy, vinyl ? vinylFilm : toon(COLOR.umbrellas[i]), 0, 0.032, 0, stick);
    sleeve.scale.y = length;
    if (vinyl) sleeve.castShadow = false;
    rod([0, 0, 0], [0, h, 0], vinyl ? 0.008 : 0.007, metal, stick);
    fittings(() => {
      const wrapY = 0.032 + length * 0.65;
      cyl(0, wrapY, 0, 0.039, 0.021, vinyl ? teal : dark, stick, 10);
      tube([[0, h - 0.014, 0], [0, h + 0.080, 0], [0.025, h + 0.112, 0],
        [0.076, h + 0.111, 0], [0.100, h + 0.081, 0], [0.100, h + 0.040, 0]],
        vinyl ? 0.016 : 0.012, vinyl ? whiteExterior : dark, stick, 15);
      if (vinyl) {
        // The ribs show through the film; the two pale folds catch the canopy light at different heights.
        for (const a of [0, 2.1, 4.2]) {
          rod([0, 0.075, 0], [0.054 * Math.sin(a), 0.032 + length * 0.96, 0.054 * Math.cos(a)], 0.0025, metal, stick);
        }
        for (const [rib, firstRing] of [[2, 2], [8, 3]]) {
          const at = (ring) => {
            const index = rib * canopy.parameters.points.length + ring;
            const p = new THREE.Vector3().fromBufferAttribute(canopy.attributes.position, index);
            return [p.x, 0.032 + p.y * length, p.z];
          };
          rod(at(firstRing), at(firstRing + 1), 0.0028, whiteExterior, stick);
        }
      }
    });
  }
}

// Posters hang inside the glazing with plain backs. The high-density artwork faces the street.
function windowPosters() {
  const front = SHOP.glazeZ - 0.004;
  const side = SHOP.glazeX - 0.004;
  poster(-4.08, 2.15, front, 0, 'おむすび', COLOR.posters[1], 0.50, 0.68);
  labelPanel(-2.94, 2.04, front, 0.74, 0.87, 'やきいも', {
    bg: '#f3d399', kind: 'interior', back: 'blank', ppm: LABEL_PPM.high, paint: paintRoastPotato,
  });
  poster(side, 2.05, -2.90, Math.PI / 2, '挽きたて珈琲', COLOR.posters[2], 0.61, 0.85);
}

// Flat print colours keep the cut potato and its headline legible across the road.
function paintRoastPotato(ctx, w, h) {
  ctx.scale(w / 260, h / 306);
  const plum = '#71354b', skin = '#9d4b57', gold = '#f5af3e', creamInk = '#fff0ce';
  ctx.fillStyle = plum;
  ctx.fillRect(0, 0, 260, 77);
  ctx.fillStyle = creamInk;
  ctx.font = '700 54px Komorebi, sans-serif';
  ctx.fillText('やきいも', 130, 41);

  // The dark skin and a tilted, golden cut face repeat the halved potato on the wooden stand.
  ctx.save();
  ctx.translate(136, 177);
  ctx.rotate(-0.37);
  ctx.fillStyle = plum;
  ctx.beginPath();
  ctx.moveTo(-79, -22);
  ctx.bezierCurveTo(-53, -46, -7, -40, 36, -36);
  ctx.bezierCurveTo(69, -35, 88, -17, 106, -22);
  ctx.bezierCurveTo(93, -4, 75, 24, 32, 32);
  ctx.bezierCurveTo(-17, 39, -57, 38, -82, 22);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.moveTo(-60, -27);
  ctx.bezierCurveTo(-2, -48, 58, -29, 84, -21);
  ctx.bezierCurveTo(50, -17, -7, -26, -58, -7);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-72, 0, 22, 36, -0.08, 0, Math.PI * 2);
  ctx.fillStyle = plum;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-73, -1, 17, 30, -0.08, 0, Math.PI * 2);
  ctx.fillStyle = gold;
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = skin;
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  for (const [x, y] of [[66, 161], [82, 151]]) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + 9, y - 14, x - 9, y - 21, x, y - 33);
    ctx.stroke();
  }
  ctx.strokeStyle = plum;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(18, 251);
  ctx.lineTo(242, 251);
  ctx.stroke();
  ctx.fillStyle = plum;
  ctx.textAlign = 'left';
  ctx.font = '700 22px Komorebi, sans-serif';
  ctx.fillText('秋', 20, 278);
  ctx.textAlign = 'right';
  ctx.font = '700 34px Komorebi, sans-serif';
  ctx.fillText('¥180', 240, 279);
}

function poster(x, y, z, rotation, text, bg, w, h) {
  const style = {
    bg, color: COLOR.posterText, sub: 'こもれび マート', border: true, vertical: true, kind: 'interior', back: 'blank', ppm: LABEL_PPM.high,
  };
  return labelPanel(x, y, z, w, h, text, style, rotation);
}

// Neighbourhood notice board in the side alley; its legs are set 8 mm into the pavers. It stands at
// x 3.20 (S-13 gave 3.10) with a 1.36 m roof so that it clears the back door's frame (x ≤ 2.49) and step
// while its legs stay on the pavement (x ≤ 3.80).
function noticeBoard() {
  const board = new THREE.Group();
  board.name = 'noticeBoard';
  board.position.set(3.20, 0, -5.60);
  board.rotation.y = 0.23;
  world.add(board);
  for (const x of [-0.55, 0.55]) box(x, 1.14, 0, 0.05, 1.89, 0.06, dark, board);
  box(0, 1.60, 0, 1.31, 1.18, 0.12, metal, board);
  box(0, 1.60, 0.067, 1.20, 1.07, 0.012, COLOR.cork, board, false);
  labelPanel(0, 2.05, 0.075, 1.10, 0.15, '町内のお知らせ', { kind: 'exterior' }, 0, board);
  const notices = ['秋まつり', 'お知らせ', '9 / 28', '清掃の日'];
  for (let i = 0; i < 4; i++) {
    const style = { bg: COLOR.noticePapers[i], kind: 'exterior', ppm: LABEL_PPM.notice };
    labelPanel(-0.30 + (i % 2) * 0.60, 1.79 - Math.floor(i / 2) * 0.42, 0.075, 0.45, 0.34, notices[i], style, 0, board);
  }
  box(0, 2.24, -0.01, 1.36, 0.08, 0.38, teal, board);
}

// Bicycle at { x, y, z, yaw, scale } (the model is built at 1/scale; its tyres touch local y −.005):
// spoked wheels, mudguards, frame, saddle, bars, chain set, rear rack, basket, centre stand and headlamp.
function bicycle({ x, y, z, yaw, scale }, frameColor) {
  return scope({ layer: LAYERS.BASE }, () => {
    const g = new THREE.Group();
    g.name = 'bicycle';
    g.position.set(x, y, z);
    g.rotation.y = yaw;
    g.scale.setScalar(scale);
    world.add(g);
    const rubber = toon(COLOR.tyre);
    for (const wx of [-0.69, 0.69]) {
      mesh(new THREE.TorusGeometry(0.415, 0.040, 10, 40), rubber, wx, 0.45, 0, g);
      mesh(new THREE.TorusGeometry(0.36, 0.018, 6, 36), metal, wx, 0.45, 0, g);
      cyl(wx, 0.45, 0, 0.049, 0.15, metal, g, 12).rotation.x = Math.PI / 2;
      for (let j = 0; j < 12; j++) {
        const a = j * Math.PI / 6;
        rod([wx, 0.45, 0], [wx + Math.cos(a) * 0.35, 0.45 + Math.sin(a) * 0.35, 0], 0.006, metal, g);
      }
      mesh(new THREE.TorusGeometry(0.445, 0.022, 6, 24, Math.PI), cream, wx, 0.45, 0, g);
    }
    const frame = toon(frameColor);
    for (const [a, b] of [
      [[-0.69, 0.45, 0], [-0.10, 0.45, 0]],
      [[-0.10, 0.45, 0], [-0.30, 1.02, 0]],
      [[-0.30, 1.02, 0], [-0.69, 0.45, 0]],
      [[-0.30, 1.02, 0], [0.40, 1.07, 0]],
      [[0.40, 1.07, 0], [-0.10, 0.45, 0]],
      [[0.40, 1.07, 0], [0.69, 0.45, 0]],
    ]) rod(a, b, 0.027, frame, g);
    // Saddle, stem and handlebar with grips.
    rod([-0.30, 1.00, 0], [-0.32, 1.09, 0], 0.024, metal, g);
    box(-0.35, 1.12, 0, 0.36, 0.07, 0.22, dark, g);
    rod([0.4, 1.05, 0], [0.35, 1.39, 0], 0.024, metal, g);
    tube([[0.35, 1.39, -0.29], [0.30, 1.38, -0.14], [0.35, 1.39, 0.14], [0.35, 1.39, 0.29]], 0.023, metal, g, 12);
    box(0.32, 1.39, -0.26, 0.15, 0.048, 0.063, dark, g, false);
    box(0.32, 1.39, 0.26, 0.15, 0.048, 0.063, dark, g, false);
    // Chainring, crank, pedals and chain.
    mesh(new THREE.TorusGeometry(0.13, 0.016, 6, 20), metal, -0.10, 0.45, 0.074, g);
    rod([-0.1, 0.45, -0.17], [-0.1, 0.45, 0.17], 0.017, metal, g);
    box(-0.10, 0.44, 0.20, 0.19, 0.036, 0.11, dark, g);
    box(-0.10, 0.46, -0.20, 0.19, 0.036, 0.11, dark, g);
    tube([[-0.69, 0.45, 0.07], [-0.14, 0.59, 0.07], [0.02, 0.45, 0.07], [-0.15, 0.32, 0.07], [-0.69, 0.45, 0.07]], 0.009, metal, g);
    // Rear rack.
    box(-0.72, 0.96, 0, 0.60, 0.032, 0.27, metal, g);
    rod([-0.9, 0.95, 0], [-0.69, 0.46, 0], 0.012, metal, g);
    rod([-0.45, 0.95, 0], [-0.69, 0.46, 0], 0.012, metal, g);
    // Wire basket.
    box(0.63, 1.10, 0, 0.38, 0.024, 0.41, metal, g);
    for (const a of [-0.20, 0.20]) rod([0.45, 1.1, a], [0.41, 1.44, a], 0.012, metal, g);
    for (const a of [-0.20, 0.20]) rod([0.82, 1.1, a], [0.84, 1.44, a], 0.012, metal, g);
    for (let yy = 1.18; yy < 1.46; yy += 0.09) {
      rod([0.42, yy, -0.21], [0.84, yy, -0.21], 0.009, metal, g);
      rod([0.42, yy, 0.21], [0.84, yy, 0.21], 0.009, metal, g);
      rod([0.84, yy, -0.21], [0.84, yy, 0.21], 0.009, metal, g);
    }
    for (let zz = -0.17; zz < 0.21; zz += 0.085) rod([0.84, 1.1, zz], [0.84, 1.44, zz], 0.007, metal, g);
    // Centre stand under the rear hub, feet on the pavers.
    for (const side of [-1, 1]) rod([-0.69, 0.45, side * 0.075], [-0.80, -0.005, side * 0.20], 0.014, metal, g);
    rod([-0.80, -0.005, -0.20], [-0.80, -0.005, 0.20], 0.012, metal, g);
    const headlamp = cyl(0.80, 1.00, 0.01, 0.054, 0.06, EMIT.smallWarm, g, 14);
    headlamp.rotation.z = Math.PI / 2;
    return g;
  });
}

// Alley: road cone, potted plants, roof moss --------------------------------------------
// The plants' leaf heights take seven draws each from the shared stream; the moss has its own stream.
export function buildAlley(ctx, { roofGroup }) {
  roadCone(3.55, -6.35);
  plant(-6.17, -2.08);
  plant(3.10, -6.45, 0.18);
  plant(-5.51, -5.65, 0.24);
  roofMoss(roofGroup);
  return {};
}

// Road cone on its weighted base, with a reflective collar that follows the taper.
function roadCone(x, z) {
  const baseTop = WALK_Y + 0.056;
  const height = 0.57;
  const radius = 0.17;
  box(x, WALK_Y + 0.028, z, 0.43, 0.056, 0.43, dark);
  mesh(new THREE.ConeGeometry(radius, height, 8), toon(COLOR.cone), x, baseTop + height / 2, z, world, true);
  const y0 = baseTop + 0.27;
  const y1 = baseTop + 0.365;
  const rAt = (yy) => radius * (baseTop + height - yy) / height + 0.004;
  fittings(() => mesh(new THREE.CylinderGeometry(rAt(y1), rAt(y0), y1 - y0, 8), whiteExterior, x, (y0 + y1) / 2, z));
}

// Terracotta pot of radius r on the pavers, with seven leaves (heights from the shared stream). The soil
// disc follows the layer rule: DETAIL when it is under .35 m across.
function plant(x, z, r = 0.21) {
  const potHeight = 0.35;
  mesh(new THREE.CylinderGeometry(r, r * 0.7, potHeight, 9), toon(COLOR.pot), x, WALK_Y + potHeight / 2, z, world, true);
  const soil = () => cyl(x, WALK_Y + potHeight - 0.019, z, r * 0.88, 0.018, toon(COLOR.soil), world, 9);
  if (2 * r * 0.88 < 0.35) fittings(soil);
  else soil();
  for (let i = 0; i < 7; i++) {
    const a = i * Math.PI * 2 / 7;
    const leaf = mesh(new THREE.SphereGeometry(0.15, 7, 5), toon(COLOR.leaves[i % 2]), x + Math.cos(a) * 0.11, WALK_Y + 0.465 + rand() * 0.10, z + Math.sin(a) * 0.11);
    leaf.scale.set(0.6, 1.55, 0.43);
    leaf.rotation.z = Math.cos(a) * 0.5;
    leaf.rotation.x = Math.sin(a) * 0.5;
  }
}

// Moss patches along the foot of the back parapet, clear of the drains (seed 5101).
function roofMoss(roofGroup) {
  const random = seededRandom(5101);
  const moss = roofToon(PALETTE.roofMoss);
  for (let i = 0; i < 10; i++) {
    const x = -4.45 + 6.95 * random();
    box(x, 4.069, -4.64, 0.12 + random() * 0.18, 0.017, 0.11, moss, roofGroup, false);
  }
}
