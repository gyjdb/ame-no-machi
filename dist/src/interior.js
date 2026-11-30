// interior.js — the store interior: refrigerators, gondolas with endcaps, the window chilled case,
// the magazine rack and seasonal window stand, the ice-cream freezer, the L
// counter with its appliances, back of house (staff door, locker, cart, clock), baskets and floor
// marks, the wall lining, the slogan frieze, the ceiling fixtures, and the door-side details (the
// 24H OPEN sticker and the A-frame on the sidewalk).
// Owner: WP-interior. Contract: FINAL_SPEC §5 C-9.
//
// buildInterior(ctx, { roofGroup }) → Promise of { steam, fixtures } (paced with kit.pace())
//   roofGroup   buildRoof().group: the ceiling fixtures go in it, so they fade with the ceiling
//   steam       oden-well anchor { x, y, z } for the steam in effects.js
//   fixtures    floor plan: [{ name, run, x0, x1, z0, z1 }] footprints. Units of one run stand against
//               each other (the back-wall line-up, a gondola with its endcap or case, the L counter);
//               between any two runs the clearance — the shortest distance between the two
//               rectangles — is at least 0.75 m (FINAL_SPEC §3.1 rule C).
//
// HOW IT IS BUILT
//   · Everything runs in kit.scope({ zone: 'interior', layer: DETAIL, cast: false }): interior ink,
//     label kind 'interior', and nothing casts a shadow. The wall lining, the fridge light strips and
//     the ceiling fixtures are on BASE (the road reflection sees them); the A-frame outside the door
//     is built in the exterior zone like any street prop.
//   · Products are instanced per primitive kind: one InstancedMesh per kind, toonInstanced(GLOW.product)
//     with per-instance linear colour from PALETTE.products.
//   · Fixture surfaces use GLOW.interior, magazine covers GLOW.product, emitters EMIT by role.
//   · Labels are labelPanel / groundLabel at physical size. Back modes (IN-03): 'none' on a solid
//     backer, 'double' for free-standing cards, signs and pennants, 'blank' for the 24H OPEN sticker on
//     the glass and the seasonal sign (its back faces the window).
//   · Every fixture stands on L.DATUM.FLOOR_Y; the ceiling fixtures sit flush under CEILING_Y.
//   · Randomness: own stream seededRandom(93017) (empty back-row slots, chip-bag heights).
import * as THREE from 'three';
import {
  world, mesh, box, cyl, tube, rod, panel, groundPanel, labelPanel, groundLabel, scope, pace, LAYERS, LABEL_PPM, seededRandom,
} from './kit.js';
import { toon, toonInstanced, GLOW, PALETTE, EMIT, white, metal, dark, teal, cream, glass } from './materials.js';
import { L } from './layout.js';

const { DATUM, INTERIOR, SHOP, BACK_DOOR } = L;
const FLOOR_Y = DATUM.FLOOR_Y;
const PRODUCT = PALETTE.products;

// Interior surfaces (colours used only here; shared surfaces come from materials.js) ----------------
const COLOR = Object.freeze({
  fridgeBack: '#a9c2b4',
  caseBack: '#94b4a5',
  counter: '#98b7a2',
  counterTop: '#eadbbc',
  bench: '#b3c4b0',
  freezerBasket: '#85a997',
  standWood: '#c0b394',
  locker: '#b2bdac',
  cartBox: '#b9a27c',
  cartBoxTop: '#c8b188',
  cartTape: '#d3c299',
  bagStack: '#dcdcc7',
  posKeys: '#aebfb1',
  receipt: '#ece5cc',
  coinTray: '#9baea2',
  warmerShelf: '#867759',
  odenBroth: '#50321e',
  odenRim: '#bab8a4',
  urnGauge: '#7dada6',
  clockFace: '#ede5c5',
  queueTape: '#b8a276',
  magazineStrip: '#e2dec4',
});

// Label styles (text colour on background) and the physical label sizes of IN-09 --------------------
const STYLE = Object.freeze({
  tag: { color: '#507567', bg: '#efe4c8' },
  sign: { color: '#52796a', bg: '#e8dfc0' },
  pennant: { color: '#57796b', bg: '#dedfc2' },
  storeName: { color: '#e9e2c6', bg: '#528d7e' },
  display: { kind: 'lit', color: '#c9e7c8', bg: '#426862' },
  coffee: { color: '#d3e7bd', bg: '#3c645c' },
  card: { color: '#5c7062', bg: '#e9d8ae' },
  plate: { color: '#4f6e64', bg: '#ece6d0' },
  notice: { color: '#6b8171', bg: '#e2d9b8' },
  slogan: { color: '#527e6c', bg: '#e5d8b0' },
  floor: { color: '#8a967e' },
  sticker: { kind: 'lit', color: '#e4e4c2', bg: '#548d7c' },
  poster: { kind: 'exterior', color: '#677c67', bg: '#e4d1a6' },
});
const PRICE_TAG = Object.freeze({ w: 0.135, h: 0.041 });
const SIGN_H = 0.13;
const PENNANT = Object.freeze({ w: 0.57, h: 0.105 });

// Builds the interior (see the header). Returns a promise of { steam, fixtures }: the build is long, so
// it paces the boot between its sections (kit.pace). A scope cannot span an await, so every section runs
// in its own interior scope.
const INTERIOR_SCOPE = Object.freeze({ zone: 'interior', layer: LAYERS.DETAIL, cast: false });

export async function buildInterior(ctx, { roofGroup } = {}) {
  const inside = (fn) => scope(INTERIOR_SCOPE, fn);
  const shelf = createShelfKit();
  const sections = [
    () => refrigerators(shelf),
    () => gondolas(shelf),
    () => windowCase(shelf),
    () => magazineRack(shelf),
    () => seasonalStand(shelf),
    () => endcaps(shelf),
    () => freezer(shelf),
    () => counter(shelf),
    () => backOfHouse(shelf),
    () => basketsAndFloorMarks(shelf),
    () => lining(shelf.shade),
    sloganFrieze,
    () => ceilingFixtures(roofGroup ?? world),
    entrance,
    () => shelf.flush(),
    () => shelf.shade.finish(),
  ];
  for (const section of sections) {
    inside(section);
    await pace();
  }
  return {
    steam: { x: 1.385, y: 1.60, z: -1.865 },
    fixtures: shelf.fixtures,
  };
}

// Shared helpers ---------------------------------------------------------------------------------
// Fixture surface in a colour of its own (GLOW.interior, §2.3).
function fixtureToon(color) {
  return toon(color, GLOW.interior);
}

// Bake short-range occlusion at junctions. The underlying tile, its grout, and the cabinet's
// lighting still show through the smooth falloff.
function createContactShade() {
  const positions = [], colours = [], indices = [];
  function ribbon(a, b, offsetA, strength, offsetB = offsetA) {
    const first = positions.length / 3;
    for (const [t, opacity] of [[0, strength], [0.35, strength * 0.38], [1, 0]]) {
      for (let axis = 0; axis < 3; axis++) positions.push(a[axis] + t * offsetA[axis]);
      for (let axis = 0; axis < 3; axis++) positions.push(b[axis] + t * offsetB[axis]);
      colours.push(1, 1, 1, opacity, 1, 1, 1, opacity);
    }
    for (const i of [first, first + 2]) indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
  }
  const signs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  function rim(x, z, w, d, y, spread, drop, strength, bounds) {
    const edge = signs.map(([sx, sz]) => [x + sx * w / 2, y, z + sz * d / 2]);
    const fade = signs.map(([sx, sz], i) => {
      const [px, , pz] = edge[i];
      const dx = sx * spread, dz = sz * spread;
      if (!bounds) return [dx, -drop, dz];
      return [
        THREE.MathUtils.clamp(px + dx, bounds.x0, bounds.x1) - px, -drop,
        THREE.MathUtils.clamp(pz + dz, bounds.z0, bounds.z1) - pz,
      ];
    });
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4;
      ribbon(edge[i], edge[next], fade[i], strength, fade[next]);
    }
  }
  function footprint(x, z, w, d, surfaceY, spread, strength) {
    // Window-side stands meet the sill; their contact shade must end before the glass.
    rim(x, z, w, d, surfaceY + 0.0005, spread, 0, strength, surfaceY === FLOOR_Y ? SHOP.inner : null);
  }
  function finish() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 4));
    geometry.setIndex(indices);
    const material = new THREE.MeshBasicMaterial({
      color: '#352e29', vertexColors: true, transparent: true, opacity: 0.40,
      side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    const shade = mesh(geometry, material, 0, 0, 0);
    shade.name = 'fixture-contact-shade';
    shade.userData.noMerge = true; // Already one draw; retain four-component vertex colours.
    shade.receiveShadow = false;
  }
  return { ribbon, rim, footprint, finish };
}

// The shared cream and metal as fixture surfaces (GLOW.interior, §2.3: gondolas, counters, the bag
// dispenser, ...). The A-frame outside the door keeps the exterior ones.
const creamFixture = fixtureToon(PALETTE.cream);
const metalFixture = fixtureToon(PALETTE.metal);

// Upright glass pane with the glazing's render order (§2.7).
function glassPanel(x, y, z, w, h, rotation = 0, parent = world) {
  const pane = panel(x, y, z, w, h, glass, rotation, parent);
  pane.renderOrder = glass.userData.renderOrder ?? 0;
  return pane;
}

// Flat glass lid facing up, with the glazing's render order.
function glassLid(x, y, z, w, d, parent = world) {
  const lid = groundPanel(x, y, z, w, d, glass, 0, parent);
  lid.renderOrder = glass.userData.renderOrder ?? 0;
  return lid;
}

// A turned fixture: a Group at (x, 0, z) turned by `turn` about y for its static parts, plus at(lx, lz)
// → [wx, wz] for the instanced products, which live in world space (their angle is local + turn).
function fixtureFrame(x, z, turn) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = turn;
  world.add(group);
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  return {
    group,
    turn,
    at(lx, lz) {
      return [x + c * lx + s * lz, z - s * lx + c * lz];
    },
  };
}

// Shelf kit: instanced products, the labels shelves carry, and the fixture registry -----------------
// Product sizes [w, height, d] in metres (chips: height plus up to 0.029 at random).
const PRODUCT_SIZE = Object.freeze({
  bottle: [0.075, 0.205, 0.075],
  tea: [0.075, 0.225, 0.075],
  milk: [0.092, 0.235, 0.077],
  chips: [0.112, 0.19, 0.074],
  noodles: [0.108, 0.095, 0.108],
  bread: [0.137, 0.071, 0.083],
  can: [0.069, 0.131, 0.069],
  bento: [0.155, 0.052, 0.12],
  rice: [0.124, 0.157, 0.079],
  sandwich: [0.109, 0.115, 0.059],
  dessert: [0.086, 0.081, 0.086],
  toiletry: [0.086, 0.196, 0.065],
  candy: [0.067, 0.114, 0.048],
  pantry: [0.087, 0.183, 0.048],
});

// Featured packages reuse fixed-size artwork in the interior atlas.
const PACK_PRINT = Object.freeze({
  milk: {
    name: 'MILK', bg: '#f8efdc', body: '#356881', height: 0.124,
    paint(ctx, w, h) {
      ctx.scale(w / 100, h / 100);
      ctx.fillStyle = '#345f80';
      ctx.beginPath();
      ctx.moveTo(0, 68);
      ctx.lineTo(38, 18);
      ctx.lineTo(54, 41);
      ctx.lineTo(70, 26);
      ctx.lineTo(100, 66);
      ctx.lineTo(100, 100);
      ctx.lineTo(0, 100);
      ctx.fill();
      ctx.fillStyle = '#f8efdc';
      ctx.font = 'bold 25px sans-serif';
      ctx.fillText('MILK', 50, 78);
    },
  },
  chips: {
    name: 'NORI', bg: '#244f46', body: '#355d4c', height: 0.105,
    paint(ctx, w, h) {
      ctx.scale(w / 100, h / 100);
      for (const [x, y, colour] of [[37, 35, '#df9d4e'], [60, 49, '#f2cf77']]) {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.ellipse(x, y, 22, 13, -0.65, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#46664e';
      ctx.fillRect(55, 48, 9, 4);
      ctx.fillStyle = '#f7edca';
      ctx.font = 'bold 23px sans-serif';
      ctx.fillText('NORI', 50, 80);
    },
  },
  candy: {
    name: 'YUZU', bg: '#963f37', body: '#a44d40', height: 0.073,
    paint(ctx, w, h) {
      ctx.scale(w / 100, h / 100);
      ctx.fillStyle = '#ecc05c';
      ctx.beginPath();
      ctx.arc(49, 45, 23, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#aac087';
      ctx.beginPath();
      ctx.ellipse(64, 22, 13, 5, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffebcb';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('YUZU', 50, 83);
    },
  },
});

function createShelfKit() {
  const rand = seededRandom(93017);
  const fixtures = [];
  const primitives = productPrimitives();
  const queued = new Map();
  const shade = createContactShade();

  // Records a fixture footprint: centre (x, z), size w × d, and the run it belongs to.
  function fixture(name, run, x, z, w, d, solidBase = true) {
    fixtures.push({ name, run, x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
    if (solidBase) shade.footprint(x, z, w, d, FLOOR_Y, 0.075, 0.76);
  }

  // Queues one product primitive standing at (x, bottom, z), sized w × height × d, turned by angle.
  function part(kind, x, bottom, z, w, height, d, color, angle = 0) {
    if (!queued.has(kind)) queued.set(kind, []);
    queued.get(kind).push({ x, y: bottom, z, w, height, d, color, angle });
  }

  // Most packages use two instanced strokes. Featured stock has a shared printed front.
  function packageMark(x, bottom, z, w, height, d, color, angle = 0, print) {
    const band = d * 0.51 + 0.0015;
    if (print) {
      labelPanel(x + Math.sin(angle) * band, bottom + height * 0.47, z + Math.cos(angle) * band,
        w * 0.77, print.height, print.name, { bg: print.bg, paint: print.paint }, angle);
      return;
    }
    const stripe = band + 0.0015;
    part('plate', x + Math.sin(angle) * band, bottom + height * 0.38, z + Math.cos(angle) * band, w * 0.58, height * 0.26, 1, '#eee5cb', angle);
    part('plate', x + Math.sin(angle) * stripe, bottom + height * 0.48, z + Math.cos(angle) * stripe, w * 0.37, 0.008, 1, color, angle);
  }

  // One product of the given kind standing at (x, bottom, z), its front turned by angle.
  function product(kind, x, bottom, z, color, angle = 0, print) {
    const [w, baseHeight, d] = PRODUCT_SIZE[kind];
    const height = kind === 'chips' ? baseHeight + rand() * 0.029 : baseHeight;
    if (kind === 'bottle' || kind === 'tea') {
      part('bottle', x, bottom, z, w, height, d, color, angle);
      part('cylinder', x, bottom + height * 0.92, z, w * 0.44, 0.023, w * 0.44, '#e9e6d1');
      part('cylinder', x, bottom + height * 0.30, z, w * 1.01, height * 0.29, w * 1.01, '#d9debc');
      packageMark(x, bottom, z, w, height, d, color, angle);
    } else if (kind === 'milk') {
      part('carton', x, bottom, z, w, height, d, '#e5e2cf', angle);
      part('box', x, bottom + height * 0.73, z, w * 0.84, 0.034, d * 0.9, color, angle);
      packageMark(x, bottom, z, w, height, d, color, angle, print);
    } else if (kind === 'chips') {
      part('pouch', x, bottom, z, w, height, d, color, angle);
      part('box', x, bottom + height - 0.006, z, w * 0.69, 0.009, d * 0.46, '#ddceaf', angle);
      packageMark(x, bottom, z, w, height, d, '#7a6c52', angle, print);
    } else if (kind === 'noodles') {
      part('bowl', x, bottom, z, w, height, d, color);
      part('cylinder', x, bottom + height, z, w * 1.03, 0.009, d * 1.03, '#e6d9ba');
      if (print === RAMEN) {
        part('cylinder', x, bottom + height * 0.64, z, w * 0.94, 0.009, d * 0.94, RAMEN.ink);
        groundLabel(x, bottom + height + 0.0095, z, w, d, 'しょうゆ', { kind: 'interior', paint: paintRamenLid }, angle);
      } else {
        packageMark(x, bottom, z, w, height, d, color, angle);
      }
    } else if (kind === 'bread') {
      part('sphere', x, bottom, z, w, height, d, color, angle);
      part('box', x, bottom + 0.018, z, 0.032, 0.055, d * 0.89, '#e6d9b9', angle);
    } else if (kind === 'can') {
      part('cylinder', x, bottom, z, w, height, d, color);
      part('cylinder', x, bottom + height, z, w * 0.93, 0.005, d * 0.93, '#b0bdb7');
      packageMark(x, bottom, z, w, height, d, color, angle);
    } else if (kind === 'bento') {
      part('box', x, bottom, z, w, 0.017, d, '#4b5a57', angle);
      part('box', x - 0.033, bottom + 0.017, z, 0.072, 0.024, 0.10, '#e9e2c7');
      part('sphere', x + 0.036, bottom + 0.017, z - 0.03, 0.044, 0.024, 0.037, '#b48650');
      part('sphere', x + 0.036, bottom + 0.017, z + 0.031, 0.039, 0.030, 0.034, '#83a375');
      part('box', x, bottom + 0.043, z, w * 0.95, 0.004, 0.022, '#c6cdb7');
    } else if (kind === 'rice') {
      chilledRice(part, x, bottom, z, color, angle);
    } else if (kind === 'sandwich') {
      part('triangle', x, bottom, z, w, height, d, '#e9e2c9', angle);
      part('triangle', x, bottom + 0.012, z + d * 0.51, w * 0.69, height * 0.72, 0.003, '#c9b16d', angle);
      part('triangle', x, bottom + 0.014, z + d * 0.54, w * 0.44, height * 0.45, 0.003, '#91aa79', angle);
    } else if (kind === 'dessert') {
      part('bowl', x, bottom, z, w, height, d, '#e7ddc1');
      part('sphere', x, bottom + height, z, w * 0.92, 0.038, d * 0.92, color);
    } else if (kind === 'toiletry') {
      part('bottle', x, bottom, z, w, height, d, '#d7e1d6');
      part('box', x, bottom + height, z, w * 0.48, 0.018, d * 0.55, color);
      packageMark(x, bottom, z, w, height, d, color, angle);
    } else {
      // 'candy' and 'pantry' boxes.
      part('box', x, bottom, z, w, height, d, color, angle);
      packageMark(x, bottom, z, w, height, d, '#858979', angle, print);
      part('box', x, bottom + height - 0.012, z, w * 0.95, 0.011, d * 0.94, '#d6d2b8', angle);
    }
  }

  // Price tag (0.135 × 0.041) facing +z, turned by rotation.
  function priceTag(x, y, z, text, rotation = 0, parent = world) {
    return labelPanel(x, y, z, PRICE_TAG.w, PRICE_TAG.h, text, STYLE.tag, rotation, parent);
  }

  // Category sign, w × 0.13, with a back mode (and extra label options, e.g. a density cap).
  function sign(x, y, z, w, text, back = 'none', rotation = 0, parent = world, extra = {}) {
    return labelPanel(x, y, z, w, SIGN_H, text, { ...STYLE.sign, back, ...extra }, rotation, parent);
  }

  // Turns the queued products into one InstancedMesh per primitive kind (IN-06).
  function flush() {
    const placement = new THREE.Object3D();
    const color = new THREE.Color();
    for (const [kind, list] of queued) {
      const mesh = new THREE.InstancedMesh(primitives[kind], toonInstanced(GLOW.product), list.length);
      list.forEach((p, i) => {
        placement.position.set(p.x, p.y, p.z);
        placement.scale.set(p.w, p.height, p.d);
        placement.rotation.set(0, p.angle, 0);
        placement.updateMatrix();
        mesh.setMatrixAt(i, placement.matrix);
        mesh.setColorAt(i, color.set(p.color));
      });
      mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      mesh.instanceColor.setUsage(THREE.StaticDrawUsage);
      mesh.name = 'products-' + kind;
      mesh.layers.set(LAYERS.DETAIL);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      world.add(mesh);
    }
    queued.clear();
  }

  return { rand, fixtures, fixture, part, product, priceTag, sign, flush, shade };
}

// Unit product primitives standing on y = 0, with the IN-10 segment counts. `plate` is a quad facing +z
// for print on a package face (2 triangles where a 3 mm box took 12; its sides never show).
const SEGMENTS = Object.freeze({ cylinder: 8, bowl: 8, sphere: [8, 6], bottle: 8, pouch: 6 });

function productPrimitives() {
  const standing = (geometry) => geometry.translate(0, 0.5, 0);
  function lathe(points, segments) {
    const geometry = new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments);
    // At the ends of a closed profile, an entire ring converges to one point.
    // Keep the original normals and skip the zero-area triangles on each instance.
    const position = geometry.attributes.position;
    const index = geometry.index.array;
    const faces = [];
    const triangle = new THREE.Triangle();
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i], b = index[i + 1], c = index[i + 2];
      if (triangle.setFromAttributeAndIndices(position, a, b, c).getArea() > 0) faces.push(a, b, c);
    }
    geometry.setIndex(faces);
    return geometry;
  }
  return {
    box: standing(new THREE.BoxGeometry(1, 1, 1)),
    plate: standing(new THREE.PlaneGeometry(1, 1)),
    cylinder: standing(new THREE.CylinderGeometry(0.5, 0.5, 1, SEGMENTS.cylinder)),
    bowl: standing(new THREE.CylinderGeometry(0.5, 0.37, 1, SEGMENTS.bowl)),
    sphere: standing(new THREE.SphereGeometry(0.5, ...SEGMENTS.sphere)),
    bottle: lathe([[0, 0], [0.37, 0], [0.46, 0.035], [0.47, 0.62], [0.40, 0.76], [0.20, 0.83], [0.19, 1], [0, 1]], SEGMENTS.bottle),
    pouch: lathe([[0, 0], [0.36, 0], [0.49, 0.15], [0.52, 0.58], [0.40, 0.90], [0.34, 1], [0, 1]], SEGMENTS.pouch),
    triangle: prism([[-0.5, 0], [0.5, 0], [0, 1]]),
    carton: prism([[-0.5, 0], [0.5, 0], [0.5, 0.80], [0, 1], [-0.5, 0.80]]),
  };
}

// Unit-depth extrusion of a 2D outline, centred on z.
function prism(points) {
  const shape = new THREE.Shape();
  points.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
  geometry.translate(0, 0, -0.5);
  return geometry;
}

// Refrigerators ------------------------------------------------------------------------------------
// Three walk-up refrigerator bays along the back wall: hollow cabinets with five shelves of products,
// a lit header with its sign, side light strips, and two glass doors each.
const FRIDGE = Object.freeze({ w: 1.60, d: 0.60, z: -4.44, shelf0: 0.574, shelfPitch: 0.399, shelves: 5 });
const FRIDGES = Object.freeze([
  { x: -3.85, kind: 'drink', title: 'ドリンク', ink: '#386a80' },
  { x: -2.20, kind: 'milk', title: 'ミルク・お茶', ink: '#40674f' },
  { x: -0.55, kind: 'food', title: 'おにぎり・お弁当', ink: '#854a40' },
]);
const FOOD_ROWS = ['bento', 'dessert', 'bento', 'rice', 'sandwich'];
const CHILLED_PRICE = { bento: '¥398', dessert: '¥198', rice: '¥158', sandwich: '¥248',
  can: '¥128', bottle: '¥148', milk: '¥198', tea: '¥148' };
const DRINK_COLOURS = ['#83aec1', '#d69a50', '#87988d'];
const TEA_LABELS = [
  { text: 'お茶', ink: '#386441', liquid: '#a3a05a' },
  { text: 'MUGI', ink: '#8d5131', liquid: '#b78b50' },
  { text: 'お茶', ink: '#667b49', liquid: '#a2a45f' },
];
const FOOD_SEALS = ['#bc5946', '#5f8061', '#af8250'];
const COFFEE_MILK = {
  name: 'COFFEE MILK', bg: '#82513b', height: 0.124,
  paint(ctx, w, h) {
    ctx.scale(w / 100, h / 100);
    ctx.fillStyle = '#f4d7ac';
    ctx.beginPath();
    ctx.ellipse(50, 34, 21, 13, -0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#82513b';
    ctx.lineWidth = 3.7;
    ctx.beginPath();
    ctx.moveTo(35, 47);
    ctx.bezierCurveTo(39, 31, 57, 39, 65, 21);
    ctx.stroke();
    ctx.fillStyle = '#fff0cf';
    ctx.font = 'bold 23px sans-serif';
    ctx.fillText('COFFEE', 50, 67);
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('MILK', 50, 86);
  },
};

// Seaweed wraps fold over the lower corners. The paper flavour seal sits on the tear strip.
function chilledRice(part, x, y, z, seal, angle) {
  const [w, h, d] = PRODUCT_SIZE.rice;
  const dx = Math.sin(angle), dz = Math.cos(angle);
  function layer(kind, lift, front, width, height, depth, colour) {
    part(kind, x + dx * front, y + lift, z + dz * front, width, height, depth, colour, angle);
  }
  layer('triangle', 0, 0, w, h, d, '#efead6');
  layer('triangle', 0.002, 0.004, w * 0.92, 0.128, 0.075, '#3d5147');
  layer('plate', 0.004, 0.0425, 0.010, 0.120, 1, '#c5bb89');
  layer('plate', 0.047, 0.0435, 0.052, 0.034, 1, seal);
  layer('plate', 0.057, 0.0445, 0.030, 0.005, 1, '#f6ead0');
}

function chilledTea({ part }, x, y, z, flavour, front) {
  const { text, ink, liquid } = TEA_LABELS[flavour];
  part('bottle', x, y, z, 0.079, 0.225, 0.079, liquid);
  part('cylinder', x, y + 0.204, z, 0.037, 0.026, 0.037, '#e9e3c9');
  part('cylinder', x, y + 0.054, z, 0.082, 0.094, 0.082, ink);
  if (front) labelPanel(x, y + 0.102, z + 0.042, 0.055, 0.041, text,
    { color: '#f8edcc', bg: ink, size: 0.44 });
}

function refrigerators(shelf) {
  for (const unit of FRIDGES) refrigerator(shelf, unit);
}

function refrigerator(shelf, { x, kind, title, ink }) {
  const { rand, fixture, product, priceTag, sign } = shelf;
  const { w, d, z } = FRIDGE;
  fixture('refrigerator-' + kind, 'back-wall', x, z, w, d);

  // Cabinet: plinth, back panel and sides from the floor to the top, and the top.
  const cabinetTop = 2.80;
  const cabinetY = (FLOOR_Y + cabinetTop) / 2;
  const cabinetH = cabinetTop - FLOOR_Y;
  box(x, FLOOR_Y + 0.057, z, w, 0.112, d, white);
  box(x, cabinetY, z - 0.277, w, cabinetH, 0.045, fixtureToon(COLOR.fridgeBack));
  for (const side of [-1, 1]) box(x + side * (w / 2 - 0.025), cabinetY, z, 0.045, cabinetH, d, white);
  box(x, 2.83, z, w, 0.095, d, white);

  // The category band is printed on the header. Light comes from its underside and the side rails.
  scope({ layer: LAYERS.BASE }, () => {
    box(x, 2.69, z + 0.305, w - 0.035, 0.183, 0.035, metalFixture, world, false);
    box(x, 2.609, z + 0.324, w - 0.08, 0.016, 0.005, EMIT.fridgeStrip, world, false);
    for (const side of [-1, 1]) box(x + side * 0.728, 1.62, z + 0.235, 0.018, 1.96, 0.018, EMIT.fridgeStrip, world, false);
  });
  sign(x, 2.69, z + 0.3235, w - 0.10, title, 'none', 0, world,
    { bg: ink, color: '#f5edce', size: 0.79, ppm: LABEL_PPM.high });

  // Shelves with products two deep and price tags on the shelf lips.
  const food = kind === 'food';
  const cols = food ? 9 : 12;
  const pitch = (w - 0.16) / cols;
  for (let row = 0; row < FRIDGE.shelves; row++) {
    const y = FRIDGE.shelf0 + row * FRIDGE.shelfPitch;
    const pKind = food ? FOOD_ROWS[row] : kind === 'milk' ? (row === 1 || row === 2 ? 'tea' : 'milk')
      : row < 2 ? 'can' : 'bottle';
    // A shallow rear step exposes the second row of food over the front row.
    const step = food ? 0.057 : 0;
    if (food) box(x, y + step / 2, z - 0.002, w - 0.13, step, 0.156, creamFixture, world, false);
    const backFace = z - 0.254;
    shelf.shade.ribbon([x - 0.75, y - 0.028, backFace], [x + 0.75, y - 0.028, backFace], [0, -0.16, 0], 0.82);
    box(x, y - 0.014, z + 0.015, w - 0.09, 0.027, d - 0.11, white, world, false);
    box(x, y - 0.014, z + 0.275, w - 0.09, 0.053, 0.025, creamFixture, world, false);
    for (let col = 0; col < cols; col++) {
      const flavour = Math.floor(col * 3 / cols);
      for (let depth = 0; depth < 2; depth++) {
        const front = depth === 1;
        const sold = rand() < 0.025;
        if (front && (sold || (food && col === (row * 3 + 4) % cols))) continue;
        const px = x - (w - 0.16) / 2 + pitch * (col + 0.5);
        const pz = z + (front ? 0.185 : -0.002);
        const base = y + (front ? 0 : step);
        if (pKind === 'tea') chilledTea(shelf, px, base, pz, flavour, front);
        else {
          const color = food ? FOOD_SEALS[flavour] : DRINK_COLOURS[flavour];
          const print = front && pKind === 'milk' ? (flavour === 1 ? COFFEE_MILK : PACK_PRINT.milk) : undefined;
          product(pKind, px, base, pz, color, 0, print);
          if (pKind === 'bento') {
            shelf.part('sphere', px - 0.036, base + 0.041, pz - 0.021, 0.022, 0.011, 0.020, '#b05242');
            shelf.part('plate', px + 0.042, base + 0.002, pz + 0.061, 0.048, 0.014, 1, color);
          }
        }
      }
    }
    for (const dx of [-0.48, 0, 0.48]) priceTag(x + dx + 0.10, y - 0.009, z + 0.2885, CHILLED_PRICE[pKind]);
  }

  // Two glass doors with handles (on two standoffs from the glass), and the centre post.
  for (const side of [-1, 1]) {
    const handleX = x + side * 0.40 + 0.304;
    glassPanel(x + side * 0.40, 1.56, z + 0.317, 0.751, 2.083);
    box(handleX, 1.52, z + 0.344, 0.023, 0.55, 0.030, metalFixture, world, false);
    for (const dy of [-0.24, 0.24]) box(handleX, 1.52 + dy, z + 0.323, 0.015, 0.02, 0.012, metalFixture, world, false);
  }
  box(x, 1.56, z + 0.329, 0.035, 2.12, 0.04, metalFixture, world, false);
}

// Gondolas -----------------------------------------------------------------------------------------
// Three double-sided gondolas on the L.INTERIOR rows leave 0.75 m aisles: a low front row, a snack row
// and a taller pantry row. Each section holds one category on every tier, under a promotion pennant.
const GONDOLAS = Object.freeze([
  { name: 'gondola-front', tiers: [0.53, 0.85, 1.17], sections: ['bread', 'candy', 'chips'] },
  { name: 'gondola-middle', tiers: [0.53, 0.86, 1.19, 1.52], sections: ['chips', 'candy', 'noodles'] },
  { name: 'gondola-rear', tiers: [0.53, 0.90, 1.27, 1.64], sections: ['toiletry', 'bottle', 'pantry'] },
]);
const GONDOLA_COLS = 20;
const GONDOLA_PITCH = 0.1517;
const SECTION_COLS = Object.freeze([[0, 6], [7, 13], [14, 19]]);
const PENNANT_TEXT = Object.freeze(['新商品', 'おすすめ', 'お買い得']);
const LIP = Object.freeze({ z: 0.252, inner: 0.243 });   // 18 mm price-tag lip at ±0.252

// Each group of three facings carries one flavour. A category keeps its colours across fixture runs.
const SHELF_STOCK = Object.freeze({
  bread: { colours: ['#ca9b64', '#b28156'], price: '¥138' },
  candy: { colours: ['#9f535a', '#efc570', '#cf8050'], price: '¥108' },
  chips: { colours: ['#436253', '#d2aa62', '#a86645'], price: '¥158' },
  noodles: { colours: ['#f0dcc0', '#b97a54'], price: '¥198' },
  toiletry: { colours: ['#79a7aa', '#527793'], price: '¥298' },
  bottle: { colours: ['#89a9a0', '#b98a53'], price: '¥148' },
  pantry: { colours: ['#bb9460', '#83765c'], price: '¥198' },
});
const RAMEN = Object.freeze({ body: '#f4e5c6', ink: '#a73c30' });

// Vermilion bowl and chopsticks on the shelf card and the matching foil lids.
function paintRamenBowl(ctx) {
  ctx.fillStyle = RAMEN.ink;
  ctx.beginPath();
  ctx.moveTo(9, 48);
  ctx.lineTo(91, 48);
  ctx.quadraticCurveTo(80, 78, 52, 80);
  ctx.quadraticCurveTo(23, 78, 9, 48);
  ctx.fill();
  ctx.fillRect(37, 80, 27, 5);
  ctx.strokeStyle = '#574532';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (const y of [0, 7]) {
    ctx.beginPath(); ctx.moveTo(42, 39 + y); ctx.lineTo(84, 14 + y); ctx.stroke();
  }
}

function paintRamenLid(ctx, w, h) {
  ctx.scale(w / 100, h / 100);
  // Leave the four corners clear so the printed circle stays within the cup's octagonal rim.
  ctx.fillStyle = RAMEN.body;
  ctx.strokeStyle = RAMEN.ink;
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(50, 50, 42, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.save();
  ctx.translate(15, 7); ctx.scale(0.70, 0.70);
  paintRamenBowl(ctx);
  ctx.restore();
  ctx.fillStyle = '#574532';
  ctx.font = '700 14px "Komorebi", sans-serif';
  ctx.fillText('しょうゆ', 50, 76);
}

function paintRamenCard(ctx, w, h) {
  ctx.scale(w / 390, h / 100);
  paintRamenBowl(ctx);
  ctx.fillStyle = RAMEN.ink;
  ctx.font = '700 65px "Komorebi", sans-serif';
  ctx.fillText('ラーメン', 230, 50);
}

function gondolas(shelf) {
  GONDOLAS.forEach((spec, i) => gondola(shelf, spec, INTERIOR.gondolaZ[i]));
}

function sectionOf(col) {
  return SECTION_COLS.findIndex(([first, last]) => col >= first && col <= last);
}

// Distance of a product row from the gondola centre line: the outer row stops at the lip, the inner
// row keeps clear of it (IN-01 offsets 0.09 and 0.205, pulled in for deep products).
function rowOffset(kind, behind) {
  const depth = PRODUCT_SIZE[kind][2];
  const outer = Math.min(0.205, LIP.inner - depth / 2);
  return behind ? Math.min(0.09, outer - depth - 0.002) : outer;
}

function gondola(shelf, { name, tiers, sections }, z) {
  const { rand, fixture, product, priceTag } = shelf;
  const x = INTERIOR.gondolaX;
  const w = INTERIOR.gondolaW;
  const d = INTERIOR.gondolaDepth;
  const top = tiers.at(-1);
  const colX = (col) => x - w / 2 + 0.107 + col * GONDOLA_PITCH;
  fixture(name, name, x, z, w, d);

  // Base, backboard and end panels.
  box(x, FLOOR_Y + 0.057, z, w, 0.114, d, creamFixture);
  box(x, top / 2 + 0.20, z, w - 0.04, top - 0.38, 0.030, creamFixture, world, false);
  for (const end of [-1, 1]) box(x + end * (w / 2 - 0.029), (top + 0.39) / 2, z, 0.031, top - 0.39, 0.48, metalFixture, world, false);

  // Shelves and lips; products two deep on each face; price tags on the lips.
  tiers.forEach((y, row) => {
    box(x, y - 0.015, z, w, 0.030, d, white, world, false);
    for (const side of [-1, 1]) {
      box(x, y - 0.015, z + side * LIP.z, w, 0.046, 0.018, creamFixture, world, false);
      const backFace = z + side * 0.0155;
      const edge = w / 2 - 0.044;
      shelf.shade.ribbon([x - edge, y + 0.0005, backFace], [x + edge, y + 0.0005, backFace], [0, 0, side * 0.18], 0.67);
      if (row > 0) shelf.shade.ribbon([x - edge, y - 0.030, backFace], [x + edge, y - 0.030, backFace], [0, -0.13, 0], 0.83);
      const facing = side < 0 ? Math.PI : 0;
      const featureTier = row === tiers.length - 1;
      for (let col = 0; col < GONDOLA_COLS; col++) {
        const section = sectionOf(col);
        const kind = sections[section];
        const { colours, price } = SHELF_STOCK[kind];
        const slot = col - SECTION_COLS[section][0];
        const group = Math.floor(slot / 3);
        const colour = colours[(group + row) % colours.length];
        let print;
        if (featureTier && name === 'gondola-front' && col >= 16 && col <= 18) print = PACK_PRINT.chips;
        if (featureTier && kind === 'candy' && group === 0) print = PACK_PRINT.candy;
        if (slot % 3 === 0) priceTag(colX(col), y - 0.012, z + side * (LIP.z + 0.010), price, facing);
        for (let behind = 0; behind < 2; behind++) {
          if (behind === 1 && rand() < 0.065) continue;
          const pz = z + side * rowOffset(kind, behind);
          if (kind === 'noodles' && featureTier) {
            // A low two-high display, stepped down at the aisle end to expose the printed lids.
            const stack = behind === 1 && col < 17;
            product(kind, colX(col), y, pz, RAMEN.body, facing, stack ? undefined : RAMEN);
            if (stack) product(kind, colX(col), y + PRODUCT_SIZE.noodles[1] + 0.009, pz, RAMEN.body, facing, RAMEN);
          } else {
            product(kind, colX(col), y, pz, print?.body ?? colour, facing, print);
          }
        }
      }
    }
  });

  // One double-sided pennant per section, on a post rising from the backboard.
  SECTION_COLS.forEach(([first, last], s) => {
    const px = (colX(first) + colX(last)) / 2;
    const y = top + 0.32;
    rod([px, top, z], [px, y - PENNANT.h / 2, z], 0.007, metalFixture);
    if (sections[s] === 'noodles') {
      labelPanel(px, y, z, PENNANT.w, PENNANT.h, 'ラーメン', { bg: RAMEN.body, paint: paintRamenCard, back: 'double' });
    } else {
      labelPanel(px, y, z, PENNANT.w, PENNANT.h, PENNANT_TEXT[s], { ...STYLE.pennant, back: 'double' });
    }
  });
}

// Window chilled case ------------------------------------------------------------------------------
// Open chilled case at the window end of the front gondola row, facing the glass (customers stand
// between it and the window). Its sign stands free on two posts, so it reads from both sides.
const CASE = Object.freeze({ x: -0.56, z: -0.475, w: 1.10, d: 0.65, shelves: [0.536, 0.817, 1.098] });
const CASE_ROWS = Object.freeze(['dessert', 'sandwich', 'rice']);

function windowCase(shelf) {
  const { rand, fixture, product, priceTag, sign } = shelf;
  const { x, z, w, d } = CASE;
  fixture('window-chilled-case', 'gondola-front', x, z, w, d);
  box(x, FLOOR_Y + 0.049, z, w, 0.096, d, white);
  for (const side of [-1, 1]) box(x + side * 0.53, 0.814, z, 0.036, 0.78, d, white, world, false);
  box(x, 0.82, z - 0.302, w - 0.01, 0.80, 0.035, fixtureToon(COLOR.caseBack));

  const shelfFront = z + 0.29;
  CASE.shelves.forEach((y, row) => {
    // The middle tier ends in two milk facings; the price cards follow the same grouping.
    const kindAt = col => row === 1 && col >= 6 ? 'milk' : CASE_ROWS[row];
    const columnX = col => x + (col - 3.5) * 0.127;
    box(x, y - 0.018, z, 1.03, 0.036, 0.58, white, world, false);
    for (let col = 0; col < 8; col++) {
      const kind = kindAt(col);
      const print = PACK_PRINT[kind];
      const flavour = Math.floor(col * FOOD_SEALS.length / 8);
      for (let depth = 0; depth < 3; depth++) {
        if (rand() < 0.028) continue;
        product(kind, columnX(col), y, z - 0.21 + depth * 0.183, print?.body ?? FOOD_SEALS[flavour], 0, print);
      }
    }
    for (let col = 0; col < 8; col += 3) {
      priceTag(columnX(col), y - 0.010, shelfFront + 0.001, CHILLED_PRICE[kindAt(col)]);
    }
  });
  glassPanel(x, 0.88, z + 0.334, 1.00, 0.60);

  const signY = 1.292;
  const signZ = z - 0.282;
  sign(x, signY, signZ, 0.99, 'おにぎり・スイーツ', 'double');
  for (const side of [-1, 1]) {
    const postX = x + side * (0.99 / 2 + 0.007);
    rod([postX, 1.205, signZ], [postX, signY + SIGN_H / 2, signZ], 0.007, metalFixture);
  }
}

// Window fixtures: magazine rack and seasonal stand ---------------------------------------------------
// The magazines face into the store. The open seasonal stand presents its stock on both sides.
const MAGAZINES = Object.freeze(['旅', '暮らし', 'COFFEE', '週刊', '本', '食']);

function magazineRack(shelf) {
  const { fixture, part, sign } = shelf;
  const rack = fixtureFrame(-3.98, 0.56, Math.PI);
  const g = rack.group;
  fixture('magazine-rack', 'magazines', -3.98, 0.56, 1.06, 0.24);
  box(0, FLOOR_Y + 0.056, 0, 1.06, 0.112, 0.24, metalFixture, g);
  box(0, 0.945, -0.10, 1.06, 1.00, 0.022, creamFixture, g, false);
  for (let row = 0; row < 3; row++) {
    const y = 0.58 + row * 0.265;
    const shelfTop = y - 0.0055;
    box(0, y - 0.023, 0.016, 1.04, 0.035, 0.23, metalFixture, g, false);
    for (let i = 0; i < MAGAZINES.length; i++) {
      const lx = -0.445 + i * 0.177;
      const cover = toon(PRODUCT[(i + row * 2) % PRODUCT.length], GLOW.product);
      box(lx, shelfTop + 0.108, 0.03, 0.158, 0.216, 0.026, cover, g, false);
      labelPanel(lx, shelfTop + 0.158, 0.044, 0.126, 0.052, MAGAZINES[i], STYLE.tag, 0, g);
      const [wx, wz] = rack.at(lx, 0.044);
      part('plate', wx, shelfTop + 0.041, wz, 0.12, 0.035, 1, COLOR.magazineStrip, rack.turn);
    }
  }
  sign(0, 1.375, -0.088, 1.04, '雑誌・BOOKS', 'none', 0, g);
}

function seasonalStand(shelf) {
  const { fixture, sign } = shelf;
  const stand = fixtureFrame(-1.91, 0.58, Math.PI);
  const g = stand.group;
  const wood = fixtureToon(COLOR.standWood);
  const baseTop = FLOOR_Y + 0.12;
  const shelfTops = [0.549, 0.87, 1.20];
  fixture('seasonal-stand', 'seasonal', -1.91, 0.58, 0.48, 0.22);
  box(0, baseTop - 0.06, 0, 0.48, 0.12, 0.22, wood, g);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) rod([sx * 0.228, baseTop, sz * 0.103], [sx * 0.228, shelfTops[2] + 0.011, sz * 0.103], 0.008, metalFixture, g);
  }
  for (const top of shelfTops) {
    box(0, top - 0.015, 0, 0.48, 0.030, 0.22, wood, g, false);
    for (const sz of [-1, 1]) {
      box(0, top + 0.009, sz * 0.105, 0.46, 0.018, 0.01, wood, g, false);
    }
  }
  // Whole tubers sit in kraft sleeves; a cut sample on the open top tier faces the window.
  const turn = (profile, sides) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides);
  const whole = turn([[0,-0.081],[0.018,-0.069],[0.033,-0.044],[0.039,-0.006],[0.034,0.033],[0.021,0.060],[0.006,0.076],[0,0.081]], 14);
  const cut = turn([[0,-0.074],[0.019,-0.058],[0.035,-0.032],[0.044,0.005],[0.043,0.035],[0.037,0.038]], 16);
  const sleeve = turn([[0,-0.084],[0.025,-0.075],[0.038,-0.044],[0.045,-0.006],[0.044,0.008]], 7);
  const flesh = new THREE.CircleGeometry(0.0375, 16).rotateX(-Math.PI / 2);
  const colours = ['#834353', '#9c525b', '#a45f5d'].map(c => toon(c, GLOW.product));
  const kraft = fixtureToon('#c39867');
  const yAxis = new THREE.Vector3(0, 1, 0);
  function potato(x, y, z, angle, isCut = false, shade = 0) {
    const item = new THREE.Group();
    item.position.set(x, y, z);
    item.quaternion.setFromUnitVectors(yAxis, new THREE.Vector3(Math.sin(angle), isCut ? 0.40 : 0.09, -Math.cos(angle)).normalize());
    g.add(item);
    mesh(isCut ? cut : whole, colours[shade], 0, 0, 0, item);
    if (isCut) mesh(flesh, toon('#f5b33f', GLOW.product), 0, 0.038, 0, item);
    else mesh(sleeve, kraft, 0, 0, 0, item);
  }
  for (let i = 0; i < 3; i++) potato(-0.14 + i * 0.14, shelfTops[0] + 0.045, 0, -0.16 + i * 0.15, false, i);
  potato(-0.105, shelfTops[1] + 0.045, -0.01, 0.21, false, 2);
  potato( 0.056, shelfTops[1] + 0.045,  0.01, -0.18, false, 0);
  potato(-0.105, shelfTops[2] + 0.045,  0.01, 0.52, false, 1);
  potato( 0.090, shelfTops[2] + 0.042, -0.01, -0.34, true, 0);
  const signY = 1.45;
  rod([0, shelfTops[2], 0.094], [0, signY + 0.04, 0.094], 0.009, metalFixture, g);
  sign(0, signY, 0.080, 0.43, 'やきいも', 'double', 0, g, { bg: '#71354b', color: '#fff0ce' });
}

// Endcaps ------------------------------------------------------------------------------------------
// Drink endcaps at the aisle ends of the middle and rear gondolas, facing the main aisle (+x), with a
// back upright carrying the shelves.
const ENDCAP = Object.freeze({ x: -1.11, w: 0.30, tiers: [0.52, 0.86, 1.20] });

function endcaps(shelf) {
  const { fixture, product, priceTag } = shelf;
  const { x, w, tiers } = ENDCAP;
  const d = INTERIOR.gondolaDepth;
  const face = x + w / 2;
  const units = [
    { run: 'gondola-middle', z: INTERIOR.gondolaZ[1], kind: 'can', colours: ['#916347', '#d2a65c'] },
    { run: 'gondola-rear', z: INTERIOR.gondolaZ[2], kind: 'bottle', colours: ['#69927e', '#ba9855'] },
  ];
  for (const { run, z, kind, colours } of units) {
    fixture('endcap-' + kind, run, x, z, w, d);
    box(x, FLOOR_Y + 0.054, z, w, 0.108, d, creamFixture);
    box(x - w / 2 + 0.015, 0.9635, z, 0.03, 0.933, d, creamFixture, world, false);
    for (const y of tiers) {
      box(x, y - 0.014, z, w, 0.028, d, white, world, false);
      const backFace = x - w / 2 + 0.0305;
      shelf.shade.ribbon([backFace, y + 0.0005, z - d / 2], [backFace, y + 0.0005, z + d / 2], [0.16, 0, 0], 0.71);
      for (let col = 0; col < 2; col++) {
        for (let k = 0; k < 4; k++) {
          product(kind, x - 0.08 + col * 0.15, y, z - 0.17 + k * 0.115, colours[Math.floor(k / 2)], Math.PI / 2);
        }
      }
      priceTag(face + 0.001, y - 0.01, z, '¥118', Math.PI / 2);
    }
  }
}

// Ice-cream freezer --------------------------------------------------------------------------------
// Chest freezer at the back of the main aisle with its long side along z, so 0.75 m stays free to the
// endcaps, the food fridge and the counter return. Built in local space (+z = front), turned to face
// the main aisle (+x): label and lid handles on that side.
function freezer(shelf) {
  const { fixture, product } = shelf;
  const chest = fixtureFrame(0.09, -3.01, Math.PI / 2);
  const g = chest.group;
  fixture('ice-cream-freezer', 'freezer', 0.09, -3.01, 0.60, 0.74);
  box(0, FLOOR_Y + 0.05, 0, 0.74, 0.10, 0.60, white, g);
  for (const side of [-1, 1]) box(side * 0.35, 0.741, 0, 0.038, 0.55, 0.60, white, g);
  for (const side of [-1, 1]) box(0, 0.741, side * 0.279, 0.70, 0.55, 0.034, white, g, false);
  box(0, 0.561, 0, 0.66, 0.025, 0.50, fixtureToon(COLOR.freezerBasket), g);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const [wx, wz] = chest.at(-0.25 + i * 0.16, -0.20 + j * 0.13);
      product('dessert', wx, 0.574, wz, PRODUCT[(i + j) % PRODUCT.length]);
    }
  }
  // Two sliding glass lids in metal frames resting on the rim, each with a handle on its front rail.
  const rim = 0.741 + 0.275;
  const lid = { w: 0.34, d: 0.524, rail: 0.015 };
  for (const side of [-1, 1]) {
    const cx = side * (lid.w / 2 + 0.005);
    glassLid(cx, rim + 0.005, 0, lid.w, lid.d, g);
    for (const end of [-1, 1]) {
      box(cx, rim + 0.005, end * (lid.d - lid.rail) / 2, lid.w, 0.01, lid.rail, metalFixture, g, false);
      box(cx + end * (lid.w - lid.rail) / 2, rim + 0.005, 0, lid.rail, 0.01, lid.d - 2 * lid.rail, metalFixture, g, false);
    }
    box(cx, rim + 0.0165, (lid.d - lid.rail) / 2, 0.12, 0.013, lid.rail, metalFixture, g, false);
  }
  labelPanel(0, 0.82, 0.297, 0.52, 0.12, 'アイス', { ...STYLE.tag, sub: 'ICE CREAM' }, 0, g);
}

// Counter ------------------------------------------------------------------------------------------
// L counter (the front with the register, the return with the oden well) and the rear appliance bench;
// the staff stand between the return and the bench (0.78 m).
const WORKTOP_Y = 1.463;
const BENCH_Y = 1.443;

function counter(shelf) {
  const { fixture } = shelf;
  // The front's footprint includes the impulse shelves on its customer face (to z −.545).
  fixture('counter-front', 'counter', 1.92, -0.9275, 1.45, 0.765, false);
  fixture('counter-return', 'counter', 1.385, -1.99, 0.38, 1.35);
  fixture('appliance-bench', 'counter', 2.55, -2.095, 0.39, 1.43);
  const body = fixtureToon(COLOR.counter);
  const worktop = fixtureToon(COLOR.counterTop);
  // The impulse racks extend beyond the front plinth. Follow the body where it meets the floor.
  shelf.shade.footprint(1.92, -0.965, 1.45, 0.69, FLOOR_Y, 0.075, 0.8);
  shelf.shade.rim(1.92, -0.965, 1.451, 0.691, 1.393, 0, 0.065, 0.90);
  shelf.shade.rim(1.385, -1.99, 0.381, 1.351, 1.393, 0, 0.065, 0.90);
  box(1.92, 0.891, -0.965, 1.45, 1.004, 0.69, body);
  box(1.92, 1.428, -0.965, 1.49, 0.070, 0.73, worktop);
  box(1.385, 0.891, -1.99, 0.38, 1.004, 1.35, body);
  box(1.385, 1.428, -1.99, 0.42, 0.070, 1.39, worktop);
  register(shelf);
  impulseShelves(shelf);
  hotFoodWarmer();
  odenWell(shelf);
  shelf.shade.footprint(1.385, -1.865, 0.304, 0.472, WORKTOP_Y, 0.035, 0.85);
  applianceBench();
  counterCard();
}

// Store-name band, register with keypad and customer display, scanner, printer and coin tray.
function register({ part }) {
  const top = WORKTOP_Y;
  box(1.92, 1.30, -0.611, 1.31, 0.14, 0.018, teal, world, false);
  labelPanel(1.92, 1.30, -0.601, 0.90, 0.10, 'こもれび マート', STYLE.storeName);

  box(1.58, top + 0.0435, -0.94, 0.38, 0.087, 0.29, dark);
  box(1.565, top + 0.018, -0.72, 0.32, 0.036, 0.151, dark);
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 3; j++) part('box', 1.44 + i * 0.059, top + 0.036, -0.77 + j * 0.045, 0.041, 0.008, 0.03, COLOR.posKeys);
  }
  rod([1.58, top + 0.087, -1.00], [1.58, 1.79, -1.05], 0.024, metalFixture);
  const display = new THREE.Group();
  display.position.set(1.58, 1.835, -1.044);
  display.rotation.x = -0.15;
  world.add(display);
  box(0, 0, 0, 0.38, 0.258, 0.051, dark, display);
  labelPanel(0, 0, 0.0265, 0.326, 0.20, '¥ 398', STYLE.display, 0, display);

  box(1.91, top + 0.03, -1.033, 0.18, 0.06, 0.23, metalFixture);
  box(1.91, top + 0.064, -1.033, 0.128, 0.008, 0.174, EMIT.scanner, world, false);
  box(1.83, top + 0.0745, -0.81, 0.125, 0.149, 0.14, white);
  box(1.83, top + 0.1575, -0.754, 0.097, 0.017, 0.076, fixtureToon(COLOR.receipt), world, false);
  box(1.95, top + 0.0135, -0.67, 0.22, 0.027, 0.095, fixtureToon(COLOR.coinTray), world, false);
}

// Impulse sweets on the customer face below the name band, and the carrier-bag dispenser.
function impulseShelves({ product }) {
  for (let row = 0; row < 2; row++) {
    const y = 0.83 + row * 0.20;
    box(2.1, y, -0.5825, 0.80, 0.023, 0.075, creamFixture, world, false);
    for (let i = 0; i < 9; i++) {
      // The yuzu sweets on the upper shelf have sold down to one box at the left of their strip.
      if (row === 1 && (i === 4 || i === 5)) continue;
      const print = row === 1 && i === 3 ? PACK_PRINT.candy : undefined;
      product('candy', 1.754 + i * 0.086, y + 0.0115, -0.574, print?.body ?? PRODUCT[Math.floor(i / 3)], 0, print);
    }
  }
  box(1.22, 1.16, -0.85, 0.07, 0.32, 0.25, metalFixture);
  for (let i = 0; i < 6; i++) box(1.185, 1.17, -0.94 + i * 0.033, 0.018, 0.27, 0.027, fixtureToon(COLOR.bagStack), world, false);
  rod([1.17, 1.29, -0.98], [1.17, 1.29, -0.70], 0.009, metalFixture);
}

// Fried-food warmer: frame, two shelves of food, front glass, the warm strip (EMIT.warmer), its sign.
function hotFoodWarmer() {
  box(2.28, WORKTOP_Y + 0.03, -0.963, 0.49, 0.06, 0.48, creamFixture);
  for (const x of [2.05, 2.51]) {
    for (const z of [-1.187, -0.739]) box(x, 1.75, z, 0.015, 0.455, 0.015, metalFixture, world, false);
  }
  const roofTop = 1.9985;
  // A glazed top keeps the tray visible from the side window. The deeper rear rail houses the lamp.
  const lidFrame = fixtureToon('#a3ada6');
  box(2.28, roofTop - 0.022, -1.177, 0.51, 0.044, 0.072, lidFrame, world, false);
  box(2.28, roofTop - 0.028, -0.728, 0.51, 0.056, 0.030, creamFixture, world, false);
  for (const x of [2.034, 2.526]) {
    box(x, roofTop - 0.011, -0.942, 0.018, 0.022, 0.398, lidFrame, world, false);
  }
  glassLid(2.28, roofTop - 0.009, -0.942, 0.474, 0.398);
  glassPanel(2.28, 1.75, -0.73, 0.462, 0.416);
  for (const y of [1.532, 1.736]) {
    box(2.28, y - 0.01, -0.963, 0.445, 0.018, 0.408, fixtureToon(COLOR.warmerShelf), world, false);
    box(2.28, y, -0.963, 0.423, 0.002, 0.386, fixtureToon('#d8c39b'), world, false);
  }
  // Breaded potato croquettes have a broad, gently domed face and a compact, rounded edge.
  const patty = new THREE.LatheGeometry([[0, 0], [0.74, 0], [0.96, 0.006], [1, 0.015],
    [0.93, 0.026], [0.71, 0.033], [0.38, 0.036], [0, 0.037]].map(([r, h]) => new THREE.Vector2(r, h)), 16);
  const flake = new THREE.CircleGeometry(1, 5).rotateX(-Math.PI / 2);
  const croquettes = [[2.15, -1.08, 0.12], [2.29, -1.08, -0.15], [2.43, -1.06, 0.1],
    [2.18, -0.96, -0.24], [2.34, -0.84, 0.18]];
  for (const [i, [x, z, angle]] of croquettes.entries()) {
    const crust = mesh(patty, fixtureToon('#c48b49'), x, 1.533, z);
    crust.rotation.y = angle;
    crust.scale.set(0.057, 1, 0.038);
    for (const [dx, dz, height] of [[0.16, -0.12, 0.037], [-0.31, 0.17, 0.0366], [0.44, 0.09, 0.0359]]) {
      const crumb = mesh(flake, fixtureToon(dx < 0 ? '#9b693b' : '#dda75b'), dx, height, dz, crust);
      crumb.rotation.y = angle + i * 0.65 + dx;
      crumb.scale.set(0.088, 1, 0.047);
    }
  }
  // Irregular folds in each piece of karaage share one continuous, lightly crinkled crust.
  const karaage = [[2.15, -1.06, 0.4], [2.32, -1.09, 1.8], [2.42, -0.98, 2.6], [2.27, -0.85, 4.3]];
  for (const [x, z, phase] of karaage) {
    const crust = new THREE.SphereGeometry(1, 18, 10);
    const pos = crust.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const fold = 1 + 0.20 * Math.sin(5 * px + phase) * Math.cos(4 * pz - py)
        + 0.12 * Math.sin(7 * py + phase) * Math.sin(5 * pz + px);
      pos.setXYZ(i, 0.053 * px * fold + py * 0.006, Math.max(0, (py * fold + 0.68) * 0.034), 0.043 * pz * fold);
    }
    crust.computeVertexNormals();
    const piece = mesh(crust, fixtureToon(phase < 2 ? '#c28b49' : '#bb8242'), x, 1.737, z);
    piece.rotation.y = phase;
    // Anchor crisp flakes on sampled points of the warped surface.
    for (const [row, column, angle] of [[3, 3, -0.52], [2, 10, 0.45], [4, 15, 0.20]]) {
      const i = row * 19 + column;
      const ridge = mesh(new THREE.SphereGeometry(1, 8, 5), fixtureToon('#d7a15d'),
        pos.getX(i) * 0.95, pos.getY(i) - 0.003, pos.getZ(i) * 0.95, piece);
      ridge.scale.set(0.011, 0.006, 0.006);
      ridge.rotation.y = angle;
    }
  }
  box(2.28, roofTop - 0.048, -1.177, 0.413, 0.008, 0.038, EMIT.warmer, world, false);
  labelPanel(2.28, roofTop - 0.028, -0.7125, 0.23, 0.044, 'あつあつ', STYLE.tag);
}

// The little counter card uses the skewer silhouettes seen in the well: konnyaku, egg, and tofu.
function paintOdenCard(ctx, w, h) {
  ctx.scale(w / 300, h / 120);
  ctx.strokeStyle = '#f6dc9d';
  ctx.fillStyle = '#f6dc9d';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(31, 99);
  ctx.lineTo(77, 18);
  ctx.stroke();
  ctx.save();
  ctx.translate(55, 57);
  ctx.rotate(0.52);
  ctx.fillRect(-13, 13, 26, 17);
  ctx.beginPath();
  ctx.arc(0, -1, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, -41);
  ctx.lineTo(14, -17);
  ctx.lineTo(-14, -17);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#fff1c9';
  ctx.font = '700 57px "Komorebi", sans-serif';
  ctx.fillText('おでん', 185, 62);
}

// These small cooked pieces join the static interior batch. Profiles are in metres from the pivot.
function odenLathe(profile, color, parent, y = 0, z = 0) {
  const geometry = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 18);
  return mesh(geometry, fixtureToon(color), 0, y, z, parent);
}

function odenIngredients(x, broth, z, part) {
  function place(dx, lift, dz) {
    const group = new THREE.Group();
    group.position.set(x + dx, broth + lift, z + dz);
    world.add(group);
    return group;
  }

  // Soy egg cut lengthwise, with a yolk on the sloping, oval cut face.
  const egg = place(-0.071, 0.017, 0.149);
  egg.rotation.set(0.14, -0.24, -0.22);
  odenLathe([[0, -0.032], [0.020, -0.029], [0.032, -0.018], [0.036, -0.005],
    [0.036, 0], [0.033, 0.002], [0, 0.002]], '#ecdec0', egg).scale.z = 1.28;
  odenLathe([[0, 0], [0.018, 0], [0.020, 0.001], [0.017, 0.004], [0.009, 0.005], [0, 0.005]],
    '#d58b32', egg, 0.002, 0.007).scale.z = 1.08;

  // Konnyaku is a grey, speckled wedge lying flat in its compartment.
  const wedge = place(0.070, -0.007, 0.147);
  wedge.rotation.y = -0.20;
  const shape = new THREE.Shape();
  shape.moveTo(-0.041, -0.040);
  shape.lineTo(0.042, -0.026);
  shape.lineTo(-0.021, 0.045);
  shape.closePath();
  const triangle = new THREE.ExtrudeGeometry(shape, { depth: 0.030, bevelEnabled: true,
    bevelSegments: 1, bevelSize: 0.003, bevelThickness: 0.003 }).rotateX(-Math.PI / 2);
  mesh(triangle, fixtureToon('#878078'), 0, 0, 0, wedge);
  for (const [dx, dz, r] of [[-0.021, 0.009, 0.0026], [-0.019, -0.021, 0.0020], [0.004, 0.014, 0.0028],
    [0.023, 0.022, 0.0020], [-0.009, -0.005, 0.0016], [-0.028, 0.026, 0.0018]]) {
    mesh(new THREE.CircleGeometry(r, 5).rotateX(-Math.PI / 2),
      fixtureToon('#5e574f'), dx, 0.0333, dz, wedge).scale.z = 0.65;
  }

  // A chamfered daikon wheel with the two intersecting cuts used to let broth soak in.
  const daikon = place(-0.070, -0.008, 0);
  daikon.rotation.y = 0.23;
  odenLathe([[0, 0], [0.037, 0], [0.046, 0.006], [0.046, 0.033], [0.040, 0.039], [0, 0.039]],
    '#dcc595', daikon);
  const score = fixtureToon('#ad905e');
  for (const sign of [-1, 1]) {
    rod([-0.024, 0.0388, sign * 0.024], [0.024, 0.0388, -sign * 0.024], 0.00115, score, daikon);
  }

  // Chikuwa leans against the divider, showing its grilled skin and the open cut end.
  const chikuwa = place(0.068, 0.012, 0);
  chikuwa.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.62, 0.63, 0.47).normalize());
  odenLathe([[0.019, -0.042], [0.032, -0.042], [0.034, -0.037], [0.031, -0.026],
    [0.035, -0.014], [0.033, -0.003], [0.034, 0.011], [0.031, 0.026], [0.032, 0.035]],
    '#bd7941', chikuwa);
  odenLathe([[0.032, 0.035], [0.032, 0.040], [0.030, 0.043], [0.014, 0.043], [0.012, 0.039]],
    '#ecd49e', chikuwa);
  odenLathe([[0.012, 0.039], [0.013, 0.026], [0.015, -0.039], [0.019, -0.042]], '#85603c', chikuwa);

  // Fish balls and a kombu roll tied with kanpyo fill the last two wells.
  for (const [dz, scale] of [[-0.178, 1], [-0.120, 0.92]]) {
    const ball = place(-0.070, 0.008, dz);
    mesh(new THREE.SphereGeometry(0.029 * scale, 14, 8), fixtureToon('#bb9771'), 0, 0, 0, ball);
  }
  const kombu = place(0.068, 0.013, -0.150);
  kombu.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.36, 0.22, 0.91).normalize());
  kombu.scale.x = 0.86;
  odenLathe([[0, -0.043], [0.026, -0.043], [0.034, -0.039], [0.035, -0.014], [0.031, 0],
    [0.035, 0.019], [0.034, 0.038], [0.029, 0.043], [0, 0.043]], '#364839', kombu);
  odenLathe([[0.032, -0.007], [0.034, -0.006], [0.034, 0.006], [0.032, 0.007]], '#b6935f', kombu);
  odenLathe([[0.021, 0.0433], [0.017, 0.0433]], '#677253', kombu);

  // Small surface bubbles sit halfway in the stock; the rising steam starts above them.
  for (const [dx, dz, diameter] of [[-0.023, 0.113, 0.009], [-0.014, 0.120, 0.005],
    [0.106, -0.042, 0.008], [0.097, -0.046, 0.004], [0.016, -0.183, 0.006]]) {
    part('sphere', x + dx, broth - diameter * 0.33, z + dz, diameter, diameter * 0.65, diameter, '#b89155');
  }
}

// Divided oden well on the return with a side label, a counter card and a cup of chopsticks.
function odenWell({ part }) {
  const x = 1.385;
  const z = -1.865;
  const wellTop = WORKTOP_Y + 0.086;
  const broth = wellTop - 0.006;
  const rim = fixtureToon(COLOR.odenRim);
  box(x, WORKTOP_Y + 0.032, z, 0.304, 0.064, 0.472, metalFixture);
  box(x, broth - 0.002, z, 0.283, 0.004, 0.451, fixtureToon(COLOR.odenBroth), world, false);
  for (const sign of [-1, 1]) {
    box(x + sign * 0.146, wellTop - 0.008, z, 0.012, 0.028, 0.472, metalFixture, world, false);
    box(x, wellTop - 0.008, z + sign * 0.230, 0.280, 0.028, 0.012, metalFixture, world, false);
    rod([x + sign * 0.146, wellTop + 0.006, z - 0.230], [x + sign * 0.146, wellTop + 0.006, z + 0.230], 0.0036, rim);
    rod([x - 0.146, wellTop + 0.006, z + sign * 0.230], [x + 0.146, wellTop + 0.006, z + sign * 0.230], 0.0036, rim);
  }
  box(x, broth + 0.001, z, 0.0035, 0.014, 0.448, rim, world, false);
  for (const dz of [-0.075, 0.075]) {
    box(x, broth + 0.001, z + dz, 0.280, 0.014, 0.0035, rim, world, false);
  }
  odenIngredients(x, broth, z, part);
  labelPanel(1.385 - 0.153, WORKTOP_Y + 0.043, -1.865, 0.38, 0.07, 'おでん', STYLE.tag, -Math.PI / 2);

  // Clip the card behind the rim and angle it toward the glazed corner.
  box(x, WORKTOP_Y + 0.008, -2.164, 0.105, 0.016, 0.05, metalFixture, world, false);
  rod([x, WORKTOP_Y + 0.016, -2.164], [x, wellTop + 0.167, -2.164], 0.005, metalFixture);
  labelPanel(x, wellTop + 0.224, -2.164, 0.305, 0.122, 'おでん',
    { bg: '#934d37', back: 'double', paint: paintOdenCard }, 0.55);
  cyl(1.385, WORKTOP_Y + 0.073, -2.30, 0.063, 0.146, creamFixture);
  for (let i = 0; i < 7; i++) rod([1.35 + i * 0.011, WORKTOP_Y + 0.057, -2.30], [1.35 + i * 0.011, WORKTOP_Y + 0.287, -2.30], 0.0035, metalFixture);
}

// Rear bench: coffee machine (the cup on its drip tray), hot-water urn with cups, microwave.
function applianceBench() {
  const top = BENCH_Y;
  box(2.55, 0.887, -2.095, 0.39, 0.996, 1.43, fixtureToon(COLOR.bench));
  box(2.55, top - 0.029, -2.095, 0.42, 0.058, 1.45, creamFixture);

  box(2.53, top + 0.243, -2.54, 0.32, 0.486, 0.37, dark);
  box(2.32, 1.55, -2.54, 0.10, 0.024, 0.14, metalFixture, world, false);
  labelPanel(2.369, 1.803, -2.54, 0.24, 0.14, 'COFFEE', STYLE.coffee, -Math.PI / 2);
  rod([2.369, 1.69, -2.54], [2.317, 1.69, -2.54], 0.015, metalFixture);
  cyl(2.31, 1.562 + 0.0475, -2.54, 0.043, 0.095, white);

  const urnY = top + 0.17;
  cyl(2.53, urnY, -2.082, 0.104, 0.34, white);
  cyl(2.53, urnY + 0.1825, -2.082, 0.11, 0.025, dark);
  box(2.4205, urnY - 0.019, -2.082, 0.011, 0.18, 0.032, fixtureToon(COLOR.urnGauge), world, false);
  rod([2.43, urnY - 0.089, -2.082], [2.35, urnY - 0.089, -2.082], 0.012, metalFixture);
  box(2.31, top + 0.005, -2.14, 0.19, 0.010, 0.20, metalFixture, world, false);
  for (let i = 0; i < 4; i++) cyl(2.31, top + 0.0255 + i * 0.019, -2.14, 0.035, 0.031, white);

  // Microwave: dark door window, handle and three buttons on its face (x 2.375).
  const face = 2.375;
  box(2.54, top + 0.16, -1.591, 0.33, 0.32, 0.415, white);
  // A short bank of exhaust slots on the enamel cover, away from the customer-facing controls.
  for (let i = 0; i < 6; i++) {
    groundPanel(2.51, top + 0.3206, -1.515 + i * 0.015, 0.077, 0.005, fixtureToon('#95988c'));
  }
  box(face - 0.0015, top + 0.165, -1.61, 0.003, 0.19, 0.29, dark, world, false);
  box(face - 0.014, top + 0.164, -1.765, 0.028, 0.20, 0.018, metalFixture, world, false);
  for (let i = 0; i < 3; i++) {
    const button = cyl(face - 0.0045, top + 0.10 + i * 0.06, -1.42, 0.010, 0.009, metalFixture);
    button.rotation.z = Math.PI / 2;
  }
}

// Coffee POP card standing in a base on the return, readable from both sides.
function counterCard() {
  const top = WORKTOP_Y;
  box(1.37, top + 0.0075, -2.53, 0.17, 0.015, 0.07, metalFixture, world, false);
  labelPanel(1.37, top + 0.015 + 0.085, -2.53, 0.15, 0.17, '¥120', { ...STYLE.card, sub: 'COFFEE', back: 'double' });
}

// Back of house --------------------------------------------------------------------------------------
// The staff door is the inside face of the back door at L.BACK_DOOR.x (the same 0.92 × 2.06 leaf in a
// 1.02 × 2.11 frame as outside), a staff locker with the delivery notice above it, a restocking cart
// parked against the locker, and the clock over the door.
function backOfHouse(shelf) {
  staffDoor();
  locker(shelf);
  restockingCart(shelf);
  wallClock();
}

function staffDoor() {
  const x = BACK_DOOR.x;
  const wall = SHOP.inner.z0;
  const leafZ = wall + 0.024;
  const leafFront = leafZ + 0.02;
  box(x, FLOOR_Y + 1.03, leafZ, 0.92, 2.06, 0.04, fixtureToon(PALETTE.backDoor));
  const frameZ = wall + 0.0325;
  for (const side of [-1, 1]) box(x + side * 0.485, FLOOR_Y + 1.055, frameZ, 0.05, 2.11, 0.065, metalFixture, world, false);
  box(x, FLOOR_Y + 2.085, frameZ, 1.02, 0.05, 0.065, metalFixture, world, false);
  // Kick plate, plate at eye level, lever handle on the lock side.
  box(x, FLOOR_Y + 0.10, leafFront + 0.001, 0.86, 0.20, 0.002, metalFixture, world, false);
  labelPanel(x, FLOOR_Y + 1.50, leafFront + 0.001, 0.36, 0.12, '従業員専用', { ...STYLE.plate, sub: 'STAFF ONLY' });
  const handleX = x + 0.36;
  const handleY = FLOOR_Y + 0.95;
  const rosette = cyl(handleX, handleY, leafFront + 0.005, 0.028, 0.01, metalFixture, world, 16);
  rosette.rotation.x = Math.PI / 2;
  box(handleX, handleY, leafFront + 0.025, 0.016, 0.016, 0.03, metalFixture, world, false);
  box(handleX - 0.055, handleY, leafFront + 0.044, 0.13, 0.02, 0.016, metalFixture);
}

function locker({ fixture }) {
  const x = 0.84;
  const z = -4.575;
  fixture('staff-locker', 'back-wall', x, z, 0.43, 0.32);
  box(x, FLOOR_Y + 0.66, z, 0.43, 1.32, 0.32, fixtureToon(COLOR.locker));
  const front = z + 0.16;
  for (const y of [0.72, 1.38]) {
    box(x, y, front + 0.009, 0.39, 0.60, 0.018, creamFixture, world, false);
    box(x + 0.136, y, front + 0.026, 0.018, 0.11, 0.016, metalFixture, world, false);
    for (let i = 0; i < 3; i++) box(x, y + 0.15 + i * 0.039, front + 0.024, 0.24, 0.009, 0.012, metalFixture, world, false);
  }
  labelPanel(x, 2.0, SHOP.inner.z0 + 0.006, 0.30, 0.21, '入荷予定', { ...STYLE.notice, sub: '9 / 28' });
}

function restockingCart({ fixture }) {
  const x = 1.205;
  const z = -4.211;   // its deck clears the locker's lower door (front z −4.397) by 4 mm
  const wheelR = 0.046;
  const deckY = FLOOR_Y + 0.107;
  fixture('restocking-cart', 'back-wall', x, z, 0.39, 0.37, false);
  for (const dx of [-0.16, 0.16]) {
    for (const dz of [-0.135, 0.135]) {
      const wheel = cyl(x + dx, FLOOR_Y + wheelR, z + dz, wheelR, 0.022, dark);
      wheel.rotation.z = Math.PI / 2;
    }
  }
  box(x, deckY, z, 0.39, 0.026, 0.37, metalFixture);
  // Handle legs stand on the deck (tube ends at the deck top plus the tube radius).
  const handleZ = z - 0.155;
  const legY = deckY + 0.013 + 0.012;
  tube([[x - 0.17, legY, handleZ], [x - 0.17, deckY + 0.59, handleZ], [x + 0.17, deckY + 0.59, handleZ], [x + 0.17, legY, handleZ]], 0.012, metalFixture);
  // Two cartons of stock with tape on the top one, and a label on the front.
  const boxBottom = deckY + 0.013;
  box(x - 0.02, boxBottom + 0.137, z + 0.011, 0.31, 0.274, 0.29, fixtureToon(COLOR.cartBox));
  box(x - 0.005, boxBottom + 0.339, z - 0.003, 0.27, 0.13, 0.255, fixtureToon(COLOR.cartBoxTop));
  box(x - 0.01, boxBottom + 0.4075, z - 0.003, 0.046, 0.007, 0.26, fixtureToon(COLOR.cartTape), world, false);
  labelPanel(x - 0.02, boxBottom + 0.147, z + 0.157, 0.22, 0.093, '食品', STYLE.tag);
}

function wallClock() {
  const x = BACK_DOOR.x;
  const y = 2.98;
  const r = 0.15;
  const z = SHOP.inner.z0 + 0.004 + 0.0175;
  const dial = cyl(x, y, z, r, 0.035, fixtureToon(COLOR.clockFace), world, 32);
  dial.rotation.x = Math.PI / 2;
  // Hands at 9:55, lying on the dial.
  const handZ = z + 0.0175 + 0.008;
  rod([x, y, handZ], [x - 0.887 * 0.08, y + 0.462 * 0.08, handZ], 0.008, dark);
  rod([x, y, handZ], [x - 0.5 * 0.12, y + 0.866 * 0.12, handZ], 0.006, dark);
}

// Baskets and floor marks ------------------------------------------------------------------------------
const QUEUE_X = 0.62;
const QUEUE_Z = Object.freeze([-0.55, -1.15]);

function basketsAndFloorMarks(shelf) {
  // Nested shopping baskets on a low stand by the door, 0.75 m clear of the counter's impulse shelves.
  const bx = 2.43;
  const bz = 0.395;
  shelf.fixture('basket-stack', 'baskets', bx, bz, 0.46, 0.38);
  box(bx, FLOOR_Y + 0.027, bz, 0.46, 0.054, 0.38, metalFixture);
  for (let i = 0; i < 4; i++) shoppingBasket(bx, FLOOR_Y + 0.054 + i * 0.068, bz, 0.36 + i * 0.022, 0.27 + i * 0.018);

  // Queue marks read from the queue (facing the register, +z) with a stop line ahead of each, and the
  // arrow at the queue tail points to the register (IN-02).
  for (const z of QUEUE_Z) {
    groundLabel(QUEUE_X, FLOOR_Y + 0.001, z, 0.39, 0.14, 'お待ちください', STYLE.floor, Math.PI);
    box(QUEUE_X, FLOOR_Y + 0.0035, z + 0.14, 0.40, 0.007, 0.034, fixtureToon(COLOR.queueTape), world, false);
  }
  groundLabel(QUEUE_X, FLOOR_Y + 0.001, -1.75, 0.30, 0.47, '↑\nレジ', STYLE.floor, Math.PI);
}

// Empty basket with hollow walls and a handle.
function shoppingBasket(x, y, z, w = 0.41, d = 0.32) {
  box(x, y + 0.015, z, w, 0.03, d, teal, world, false);
  for (const xx of [x - w / 2, x + w / 2]) {
    for (const yy of [y + 0.053, y + 0.111, y + 0.17]) rod([xx, yy, z - d / 2], [xx, yy, z + d / 2], 0.006, teal);
    for (let zz = z - d / 2; zz < z + d / 2 + 0.005; zz += d / 5) rod([xx, y + 0.02, zz], [xx, y + 0.188, zz], 0.006, teal);
  }
  for (const zz of [z - d / 2, z + d / 2]) {
    for (const yy of [y + 0.053, y + 0.111, y + 0.17]) rod([x - w / 2, yy, zz], [x + w / 2, yy, zz], 0.006, teal);
    for (let xx = x - w / 2; xx < x + w / 2 + 0.005; xx += w / 6) rod([xx, y + 0.02, zz], [xx, y + 0.188, zz], 0.006, teal);
  }
  tube([[x - w / 2, y + 0.188, z], [x - w / 2, y + 0.252, z], [x + w / 2, y + 0.252, z], [x + w / 2, y + 0.188, z]], 0.009, metalFixture);
}

// Wall lining (G16) --------------------------------------------------------------------------------
// Bright planes, floor to ceiling, 4 mm in front of the back wall, the left wall and the right pier (to its
// front end, L.SHOP.rightPierZ1, where the side glazing starts).
function lining(shade) {
  const { x0, x1, z0, z1 } = SHOP.inner;
  const pierZ1 = SHOP.rightPierZ1;
  const floor = FLOOR_Y + 0.0005;
  shade.ribbon([x0, floor, z0], [x1, floor, z0], [0, 0, 0.13], 0.68);
  shade.ribbon([x0, floor, z0], [x0, floor, z1], [0.13, 0, 0], 0.68);
  shade.ribbon([x1, floor, z0], [x1, floor, pierZ1], [-0.13, 0, 0], 0.68);
  const height = DATUM.CEILING_Y - FLOOR_Y;
  const y = FLOOR_Y + height / 2;
  const material = toon(PALETTE.lining, GLOW.interior);
  scope({ layer: LAYERS.BASE }, () => {
    panel((x0 + x1) / 2 - 0.005, y, z0 + 0.004, x1 - x0 - 0.01, height, material);
    panel(x0 + 0.004, y, (z0 + z1) / 2 - 0.005, z1 - z0 - 0.01, height, material, Math.PI / 2);
    panel(x1 - 0.004, y, (z0 + pierZ1) / 2, pierZ1 - z0, height, material, -Math.PI / 2);
  });
}

// Slogan frieze ------------------------------------------------------------------------------------
// One banner over the refrigerators carries both slogans, read from the street through the glass
// (LABEL_PPM.fascia density); two separate 1.8 m banners would take a canvas each.
function sloganFrieze() {
  const text = 'おいしい、毎日。　　　　夜も、あなたのそばに。';
  labelPanel(-2.20, 3.10, SHOP.inner.z0 + 0.006, 4.80, 0.22, text, { ...STYLE.slogan, ppm: LABEL_PPM.fascia });
}

// Ceiling fixtures (IN-04) -------------------------------------------------------------------------
// Twelve surface-mounted fixtures over the aisle centres, flush under the ceiling, in roofGroup so they
// fade with it, on BASE (the road reflection sees them). The housings are not outlined (they are flush
// with the ceiling, and an ink set would be one more roof draw).
function ceilingFixtures(parent) {
  const ceiling = DATUM.CEILING_Y;
  scope({ layer: LAYERS.BASE }, () => {
    for (const z of INTERIOR.fixtureRowsZ) {
      for (const x of INTERIOR.fixtureX) {
        box(x, ceiling - 0.0275, z, 1.47, 0.055, 0.245, creamFixture, parent, false);
        box(x, ceiling - 0.064, z, 1.40, 0.018, 0.187, EMIT.fluorescent, parent, false);
      }
    }
  });
}

// Entrance -----------------------------------------------------------------------------------------
// The 24H OPEN sticker on the outside of the glass above the transom of the right fixed bay (blank on
// the back; above 2.2 m, so LABEL_PPM.high density), and the A-frame on the sidewalk under the canopy
// (exterior zone; it casts a shadow like any street prop).
function entrance() {
  const [bayX] = SHOP.fixedBays[2];
  labelPanel(bayX, 2.73, SHOP.glazeZ + 0.003, 0.52, 0.17, '24H OPEN', { ...STYLE.sticker, back: 'blank', ppm: LABEL_PPM.high });
  scope({ zone: 'exterior', layer: LAYERS.BASE, cast: true }, () => aFrame(-2.30, 1.22));
}

function aFrame(x, z) {
  const g = new THREE.Group();
  g.position.set(x, DATUM.WALK_Y, z);
  world.add(g);
  for (const side of [-0.19, 0.19]) {
    rod([side, 0, -0.17], [side, 0.70, 0], 0.017, metal, g);
    rod([side, 0, 0.17], [side, 0.70, 0], 0.017, metal, g);
  }
  box(0, 0.45, 0.032, 0.40, 0.49, 0.025, cream, g);
  const poster = { ...STYLE.poster, bg: '#71354b', color: '#fff0ce', subColor: '#f3d399', sub: '¥180', size: 0.18, pad: 0.05 };
  labelPanel(0, 0.47, 0.0455, 0.33, 0.39, 'やきいも', poster, 0, g);
  labelPanel(0, 0.47, 0.0185, 0.33, 0.39, 'やきいも', poster, Math.PI, g);
}
