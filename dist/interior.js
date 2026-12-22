// 店内 — the inside of the lantern.
// Value plan: pale floor, darker shelving, goods in calm bands of colour, a cool wall of
// refrigerators at the back, wood and amber at the counter. Warm in front, cool behind.
import { surfaceId } from './kit.js';

export function populateInterior(k) {
  const { THREE, world, toon, lightMaterial, art, mesh, box, cbox, cyl, pipe, rod, panel, groundPanel, prism, instances, veil, registerSurface, glass, inkMaterial, GOTHIC, MINCHO } = k;
  const F = .389, PI = Math.PI, CEIL = 3.765;
  // Inner faces of the shell: everything indoors lives inside this box.
  const X0 = -4.735, X1 = 2.785, Z0 = -4.735, Z1 = .67;

  // 色 — colours are written as they should look on the finished sheet; proof() mixes the
  // pigment that prints that way once the lantern light and the press curve have had their say.
  const lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, srgb = v => v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055;
  const rgb = h => [1, 3, 5].map(i => lin(parseInt(h.slice(i, i + 2), 16) / 255)), BLACK = rgb('#071021'), PAPER = rgb('#fff4de');
  function proof(hex, light) {
    let c = rgb(hex); const l = c[0] * .25 + c[1] * .6 + c[2] * .15;
    c = c.map((v, i) => Math.max(.0004, (Math.max(0, l + (v - l) / 1.2) - BLACK[i]) / (PAPER[i] - BLACK[i])));
    const M = Math.min(.985, Math.max(...c)); let lo = 0, hi = .999; for (let i = 0; i < 24; i++) { const t = (lo + hi) / 2; t * .58 + .42 * t * t * (3 - 2 * t) < M ? lo = t : hi = t; }
    const L = -Math.log(1 - lo) / 1.32; return '#' + c.map((v, i) => Math.round(255 * srgb(Math.min(.93, v * L / M / 1.42 / light[i]))).toString(16).padStart(2, '0')).join('');
  }
  // Only part of the lantern's amber is corrected away, so the room still prints warm.
  const warmOf = h => proof(h, [1.02, .875, .715]), coolOf = h => proof(h, [.81, .83, .755]), floorOf = h => proof(h, [.90, .73, .54]);
  const INKS = {
    sumi: '#1b2230', ai: '#22456a', aiMid: '#3d6f97', asagi: '#8fb8bb', pale: '#c2d3c8', matsu: '#2d6555', waka: '#649c85', hiwa: '#a5ad5e',
    kohaku: '#d29a4e', ochre: '#bd9a62', washi: '#e4d6b2', gofun: '#f1e6ca', shu: '#c04a32', beni: '#a4525c', plum: '#73587a', cha: '#6d4f3b', nezu: '#83929a',
    frame: '#6d847f', board: '#a3aea0', back: '#53665f', wood: '#a87d4f', woodPale: '#c9a16b', kick: '#202e3c', steel: '#a3afac',
  };
  const mixAll = f => Object.fromEntries(Object.entries(INKS).map(([n, h]) => [n, f(h)])), C = mixAll(warmOf), K = mixAll(coolOf);

  registerSurface('in_cool', `c*=vec3(.77,1.0,1.42)*(.95+.09*vnoise(s.q*6.));`);
  registerSurface('in_wall', `
 float h=s.q.y;c*=.93+.11*fbm(s.q*vec2(1.1,.5));
 c=mix(c,vec3(.035,.085,.13),.80*smoothstep(2.72,3.74,h));
 c*=mix(.74,1.,smoothstep(.4,1.5,h));`);
  registerSurface('in_ceiling', `
 vec2 g=abs(fract(s.p.xz/.62+vec2(.37,.12))-.5);c*=1.-.30*smoothstep(.478,.492,max(g.x,g.y))*s.fine;c*=.94+.1*vnoise(s.p.xz*1.7);`);
  registerSurface('in_grain', `
 float w=vnoise(vec2(dot(s.p.xz,vec2(9.,9.))+vnoise(s.p.xy*3.)*.8,s.p.y*1.4));c*=.84+.26*w;
 c*=1.-.16*smoothstep(.66,.86,vnoise(vec2(dot(s.p.xz,vec2(34.,34.)),s.p.y*2.)))*s.fine;`);

  // ================================================================ drawing
  const TAU = PI * 2;
  function vtext(c, str, x, y, size, color, face = GOTHIC, weight = 700, lead = 1.08) {
    c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `${weight} ${size}px ${face}`;
    [...str].forEach((ch, i) => c.fillText(ch, x, y + size * (.5 + i * lead)));
  }
  function maple(c, x, y, r, color, rot = 0) {
    c.save(); c.translate(x, y); c.rotate(rot); c.fillStyle = color; c.beginPath();
    const lobes = [[-90, 1], [-38, .88], [-142, .88], [14, .60], [166, .60]].map(([a, l]) => [a * PI / 180, l]).sort((p, q) => p[0] - q[0]);
    const pts = []; lobes.forEach(([a, l], i) => { pts.push([a - .20, .46 * l], [a, l], [a + .20, .46 * l]); const n = lobes[(i + 1) % lobes.length][0] + (i === lobes.length - 1 ? TAU : 0); pts.push([(a + n) / 2, i === lobes.length - 1 ? .16 : .27]); });
    pts.forEach(([a, l], i) => c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * l * r, Math.sin(a) * l * r)); c.closePath(); c.fill();
    c.strokeStyle = color; c.lineWidth = r * .08; c.beginPath(); c.moveTo(0, 0); c.lineTo(r * .06, r * .72); c.stroke(); c.restore();
  }
  const disc = (c, x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
  const poly = (c, col, pts) => { c.fillStyle = col; c.beginPath(); pts.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...p)); c.closePath(); c.fill(); };
  const MOTIF = {
    plain() {},
    sun(c, W, H, a) { disc(c, W * .36, H * .46, W * .27, a); },
    moon(c, W, H, a, b, bg) { disc(c, W * .37, H * .42, W * .27, a); disc(c, W * .47, H * .36, W * .23, bg); },
    wave(c, W, H, a, b, bg) { const r = W * .17; for (let j = 0; j < 5; j++) for (let i = -1; i < 5; i++) { const x = i * r * 1.72 + (j % 2) * r * .86, y = H * .56 + j * r * .62; disc(c, x, y, r, a); disc(c, x, y, r * .72, bg); disc(c, x, y, r * .44, a); } },
    stripe(c, W, H, a) { c.fillStyle = a; for (let i = 0; i < 4; i++) c.fillRect(W * (.04 + i * .25), 0, W * .11, H); },
    check(c, W, H, a) { c.fillStyle = a; const s = W / 5; for (let j = 0; j * s < H; j++) for (let i = 0; i < 5; i++) if ((i + j) % 2) c.fillRect(i * s, H - (j + 1) * s, s, s); },
    mount(c, W, H, a, b) { poly(c, a, [[0, H * .86], [W * .36, H * .34], [W * .74, H * .86]]); poly(c, b, [[W * .36, H * .34], [W * .26, H * .485], [W * .33, H * .46], [W * .38, H * .50], [W * .465, H * .485]]); },
    leaf(c, W, H, a) { maple(c, W * .36, H * .48, W * .31, a, -.25); },
    dots(c, W, H, a) { for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) disc(c, W * (.10 + i * .27 + (j % 2) * .12), H * (.24 + j * .19), W * .065, a); },
    half(c, W, H, a, b) { c.fillStyle = a; c.fillRect(0, H * .52, W, H * .48); disc(c, W * .34, H * .52, W * .22, b); },
    ears(c, W, H, a) { for (const x of [.20, .36, .52]) { c.strokeStyle = a; c.lineWidth = W * .035; c.beginPath(); c.moveTo(W * .36, H * .92); c.quadraticCurveTo(W * x, H * .6, W * x, H * .36); c.stroke(); for (let i = 0; i < 4; i++) { disc(c, W * x - W * .035, H * (.32 + i * .06), W * .035, a); disc(c, W * x + W * .035, H * (.30 + i * .06), W * .035, a); } } },
  };
  /** A package face: flat pigment, one motif, and the title in a washi slip, as on a print. */
  function pack(w, h, bg, m, a, b, text = '', { px = 72, slip = C.gofun, ink = C.sumi } = {}) {
    return art(w, h, (c, W, H) => {
      c.fillStyle = bg; c.fillRect(0, 0, W, H); MOTIF[m](c, W, H, a, b, bg);
      if (!text) return;
      const s = Math.min(W * .22, H * .66 / (text.length * 1.08)), sw = s * 1.5, sh = s * (text.length * 1.08 + .4), x = W * .92 - sw, y = H * .13;
      c.fillStyle = slip; c.fillRect(x, y, sw, sh); vtext(c, text, x + sw / 2, y + s * .2, s, ink);
    }, { px });
  }

  // ================================================================ goods
  // One merged low-poly body per design, so each packet gets a single clean outline.
  const nonIndexed = g => g.index ? g.toNonIndexed() : g;
  function soup(parts, ink = .3) {
    const P = [], N = [], K = [], D = [], A = [], col = new THREE.Color(), side = new THREE.Color();
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    for (const p of parts) {
      const g = nonIndexed(p.g), gp = g.attributes.position, gn = g.attributes.normal, sid = surfaceId(p.s ?? 'plain'), top = p.face === 'top';
      const picked = [], r = [1e9, 1e9, -1e9, -1e9];
      if (p.art) for (let i = 0; i < gp.count; i += 3) {
        a.fromBufferAttribute(gp, i); b.fromBufferAttribute(gp, i + 1); c.fromBufferAttribute(gp, i + 2);
        n.crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize(); const f = (top ? n.y : n.z) > .28; picked.push(f);
        if (f) for (const q of [a, b, c]) { const u = q.x, v = top ? -q.z : q.y; r[0] = Math.min(r[0], u); r[1] = Math.min(r[1], v); r[2] = Math.max(r[2], u); r[3] = Math.max(r[3], v); }
      }
      col.set(p.c ?? '#ffffff'); side.set(p.side ?? p.c ?? '#ffffff');
      for (let i = 0; i < gp.count; i++) {
        P.push(gp.getX(i), gp.getY(i), gp.getZ(i)); N.push(gn.getX(i), gn.getY(i), gn.getZ(i)); D.push(p.glow ?? 0, sid, ink, .5);
        if (p.art && picked[Math.floor(i / 3)]) { K.push(1, 1, 1); const u = (gp.getX(i) - r[0]) / (r[2] - r[0]), v = ((top ? -gp.getZ(i) : gp.getY(i)) - r[1]) / (r[3] - r[1]); A.push(p.art.uv[0] + u * p.art.uv[2], p.art.uv[1] + v * p.art.uv[3]); }
        else { const q = p.art ? side : col; K.push(q.r, q.g, q.b); A.push(-1, -1); }
      }
    }
    const g = new THREE.BufferGeometry(), set = (n, d, s) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(d), s));
    set('position', P, 3); set('normal', N, 3); set('color', K, 3); set('aData', D, 4); set('aAtlas', A, 2); return g;
  }
  const bx = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
  const band = (r0, r1, y0, y1, seg = 8, open = true) => new THREE.CylinderGeometry(r1, r0, y1 - y0, seg, 1, open).rotateY(PI / seg).translate(0, (y0 + y1) / 2, 0);
  const cap = (r, y, seg = 8) => new THREE.CircleGeometry(r, seg).rotateX(-PI / 2).rotateY(PI / seg).translate(0, y, 0);
  const extrude = (pts, d) => { const s = new THREE.Shape(); pts.forEach((p, i) => i ? s.lineTo(...p) : s.moveTo(...p)); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2); };
  const blob = (w, h, d, a = 8, b = 5) => new THREE.SphereGeometry(.5, a, b).scale(w, h, d).translate(0, h / 2, 0);
  /** Sealed bag: flat crimps top and bottom, air in the middle. */
  function pillow(w, h, d, nx = 4, ny = 5) {
    const pos = [], idx = [];
    for (const s of [1, -1]) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const u = i / nx * 2 - 1, v = [0, .07, .32, .66, .93, 1][Math.round(j * 5 / ny)], bulge = Math.pow(Math.sin(PI * Math.min(1, Math.max(0, (v - .04) / .92))), .62);
      pos.push(u * w / 2 * (1 - .055 * bulge), v * h, s * (d / 2) * bulge * (1 - Math.pow(Math.abs(u), 2.6)) + s * .002);
    }
    const n = (nx + 1) * (ny + 1);
    for (const s of [0, 1]) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = s * n + j * (nx + 1) + i, b = a + 1, c = a + nx + 1, e = c + 1; s ? idx.push(a, c, b, b, c, e) : idx.push(a, b, c, b, e, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  const goods = new Map();
  const design = (name, w, h, d, parts, ink) => goods.set(name, { w, h, d, geo: soup(parts, ink), list: [] });
  function put(name, x, y, z, ry = 0, shade = 1, rx = 0, s = 1) { goods.get(name).list.push([x, y, z, ry, shade, rx, s]); }

  // --- cold drinks (in the cool light of the cabinets)
  const cool = 'in_cool';
  function bottle(name, liquid, lab, m, a, b, capc) {
    const r = .040, h = .262, L = lab && pack(.08, .10, lab, m, a, b, '', { px: 40 });
    design(name, .080, h, .080, [
      { g: band(r * .94, r, 0, .012), c: liquid, s: cool }, { g: band(r, r, .012, .062), c: liquid, s: cool }, { g: band(r * 1.02, r * 1.02, .062, .158), art: L, side: lab, s: cool },
      { g: band(r, r * .86, .158, .186), c: liquid, s: cool }, { g: band(r * .86, r * .38, .186, .232), c: liquid, s: cool }, { g: band(r * .44, r * .44, .232, h, 6), c: capc, s: cool }, { g: cap(r * .44, h, 6), c: capc, s: cool }]);
  }
  bottle('tea', coolOf('#6f8f4a'), K.matsu, 'mount', K.waka, K.gofun, K.gofun);
  bottle('hoji', coolOf('#80553a'), K.washi, 'sun', K.shu, K.shu, K.cha);
  bottle('mugi', coolOf('#b0804a'), K.ai, 'wave', K.kohaku, K.gofun, K.gofun);
  bottle('water', coolOf('#b4d0d6'), K.aiMid, 'mount', K.gofun, K.gofun, K.gofun);
  bottle('soda', coolOf('#c3d6c0'), K.hiwa, 'dots', K.gofun, K.gofun, K.matsu);
  bottle('mikan', coolOf('#d8984c'), K.gofun, 'sun', K.kohaku, K.matsu, K.matsu);
  bottle('budo', coolOf('#6b4c70'), K.plum, 'dots', K.pale, K.gofun, K.gofun);
  bottle('ringo', coolOf('#c99c5c'), K.beni, 'half', K.gofun, K.gofun, K.gofun);
  function can(name, bg, m, a, b) {
    const r = .037, h = .148;
    design(name, .076, h, .076, [{ g: band(r * .82, r, 0, .010), c: K.steel, s: cool }, { g: band(r, r, .010, .134), art: pack(.074, .12, bg, m, a, b, '', { px: 44 }), side: bg, s: cool }, { g: band(r, r * .84, .134, h), c: K.steel, s: cool }, { g: cap(r * .84, h - .003), c: K.pale, s: cool }]);
  }
  can('kuro', K.sumi, 'half', K.kohaku, K.gofun); can('bito', K.cha, 'sun', K.washi, K.washi); can('latte', K.washi, 'sun', K.cha, K.cha); can('aikan', K.ai, 'moon', K.kohaku, K.gofun);
  function milk(name, a, m) {
    const w = .086, h = .232, d = .080, y = h * .72;
    const body = extrude([[-d / 2, 0], [d / 2, 0], [d / 2, y], [.004, h * .94], [-.004, h * .94], [-d / 2, y]], w).rotateY(-PI / 2);
    design(name, w, h, d, [{ g: body, art: pack(w, h, coolOf('#eceee2'), m, a, a, '', { px: 60 }), side: coolOf('#dfe4da'), s: cool }, { g: bx(w, h * .08, .008, 0, h * .92), c: a, s: cool }]);
  }
  milk('milkA', K.aiMid, 'half'); milk('milkB', K.waka, 'wave'); milk('milkC', K.beni, 'half');
  const cupArt = (bg, a) => art(.09, .05, (c, W, H) => { c.fillStyle = bg; c.fillRect(0, 0, W, H); c.fillStyle = a; c.fillRect(0, H * .5, W, H * .5); disc(c, W * .5, H * .5, H * .26, bg); }, { px: 36 });
  const cup = (name, r, h, bg, a, lid, s) => design(name, r * 2.1, h, r * 2.1, [{ g: band(r * .8, r, 0, h - .008), art: cupArt(bg, a), side: bg, s }, { g: band(r * 1.05, r * 1.05, h - .010, h), c: lid, s }, { g: cap(r * 1.05, h), c: lid, s }]);
  cup('purin', .043, .078, coolOf('#d9b26a'), K.cha, K.gofun, cool); cup('yogu', .043, .078, K.gofun, K.aiMid, K.gofun, cool); cup('annin', .043, .078, K.gofun, K.beni, K.beni, cool); cup('matcha', .043, .078, K.gofun, K.waka, K.waka, cool);

  // --- rice, sandwiches, lunch boxes
  {
    const w = .124, r = .021, d = .040, q = [];
    for (const [cx, cy, a0] of [[.041, r, -90], [0, .092, 30], [-.041, r, 150]]) for (let i = 0; i < 4; i++) { const a = (a0 + i * 40) * PI / 180; q.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
    const body = extrude(q, d), nori = coolOf('#1d2a2c'), white = coolOf('#f2f0e4');
    for (const [n, c] of [['umeO', K.shu], ['sakeO', K.kohaku], ['konbuO', K.waka]]) design(n, w, .113, d, [{ g: body, c: white, s: cool }, { g: extrude([[-.030, -.001], [.030, -.001], [.026, .050], [-.026, .050]], d + .005), c: nori, s: cool }, { g: bx(.011, .064, d + .004, 0, .050), c: c, s: cool }], .4);
  }
  function sando(name, fill) {
    const w = .100, h = .128, d = .075, face = art(w, h, (c, W, H) => {
      c.fillStyle = coolOf('#efe6cf'); c.fillRect(0, 0, W, H); const s = W / 6;
      fill.forEach((f, i) => { const x = i * W / 2 + s * .95; c.fillStyle = f[0]; c.fillRect(x, 0, s * 1.15, H); c.fillStyle = f[1]; c.fillRect(x + s * .75, 0, s * .4, H); });
      c.fillStyle = coolOf('#a67c50'); c.fillRect(0, 0, W, H * .035); c.fillStyle = K.gofun; c.fillRect(W * .12, H * .70, W * .76, H * .19); c.fillStyle = K.matsu; c.fillRect(W * .20, H * .77, W * .6, H * .05);
    }, { px: 56 });
    design(name, w, h, d, [{ g: extrude([[-w / 2, d / 2], [w / 2, d / 2], [0, -d / 2]].map(([x, z]) => [x, -z]), h).rotateX(-PI / 2).translate(0, h / 2, 0), art: face, side: coolOf('#d9d6c6'), s: cool }], .4);
  }
  { const e = coolOf('#e2bd62'), h = coolOf('#c98379'), g = coolOf('#7f9f57'), t = coolOf('#94613c'); sando('sandE', [[e, e], [e, e]]); sando('sandH', [[h, g], [h, g]]); sando('sandK', [[t, g], [t, g]]); }
  function bento(name, tray, draw) {
    const w = .215, d = .155, h = .042;
    design(name, w, h, d, [{ g: bx(w, h * .8, d), c: tray, s: cool }, { g: bx(w * .95, h * .3, d * .93, 0, h * .7), art: art(w, d, draw, { px: 88 }), side: tray, face: 'top', s: cool }], .4);
  }
  const rice = (c, x, y, w, h) => { c.fillStyle = '#d8d6c6'; c.fillRect(x, y, w, h); c.fillStyle = 'rgba(120,130,130,.28)'; for (let i = 0; i < 26; i++) c.fillRect(x + (i * 37 % 97) / 97 * w * .94, y + (i * 53 % 89) / 89 * h * .94, w * .05, h * .025); };
  bento('makuno', '#1d1a1c', (c, W, H) => { // 幕の内: rice with sesame and plum, grilled fish, rolled egg, greens
    c.fillStyle = '#1d1a1c'; c.fillRect(0, 0, W, H); rice(c, W * .05, H * .08, W * .42, H * .84); disc(c, W * .26, H * .5, W * .045, K.shu);
    poly(c, '#b8683f', [[W * .53, H * .10], [W * .92, H * .16], [W * .88, H * .40], [W * .55, H * .42]]); c.strokeStyle = '#d9a07a'; c.lineWidth = W * .012; for (const x of [.62, .72, .82]) { c.beginPath(); c.moveTo(W * x, H * .14); c.lineTo(W * (x - .03), H * .40); c.stroke(); }
    for (const x of [.53, .635]) { c.fillStyle = '#d6a436'; c.fillRect(W * x, H * .52, W * .09, H * .38); c.fillStyle = '#b57f22'; c.fillRect(W * x + W * .03, H * .52, W * .012, H * .38); }
    for (let i = 0; i < 5; i++) disc(c, W * (.80 + (i % 2) * .08), H * (.56 + i * .075), W * .042, i % 2 ? '#4f7a3a' : '#6c9448');
  });
  bento('sakeben', K.cha, (c, W, H) => { c.fillStyle = '#3a2a22'; c.fillRect(0, 0, W, H); rice(c, W * .05, H * .08, W * .90, H * .84); poly(c, '#c9754a', [[W * .12, H * .20], [W * .66, H * .14], [W * .72, H * .42], [W * .16, H * .52]]); c.strokeStyle = '#e2ad86'; c.lineWidth = W * .012; for (const x of [.26, .38, .5, .62]) { c.beginPath(); c.moveTo(W * x, H * .19); c.lineTo(W * (x - .03), H * .47); c.stroke(); } c.fillStyle = '#16211f'; c.fillRect(W * .10, H * .66, W * .5, H * .18); for (let i = 0; i < 3; i++) disc(c, W * (.76 + i * .065), H * .76, W * .035, '#8c9a45'); });
  bento('soba', '#22262a', (c, W, H) => { c.fillStyle = '#22262a'; c.fillRect(0, 0, W, H); c.fillStyle = '#7d6a5a'; c.fillRect(W * .06, H * .1, W * .54, H * .8); c.strokeStyle = '#a3917c'; c.lineWidth = W * .011; for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(W * .07, H * (.15 + i * .085)); c.bezierCurveTo(W * .2, H * (.05 + i * .09), W * .4, H * (.26 + i * .08), W * .59, H * (.14 + i * .085)); c.stroke(); } poly(c, '#c98f4a', [[W * .66, H * .14], [W * .94, H * .2], [W * .92, H * .5], [W * .68, H * .46]]); disc(c, W * .74, H * .74, W * .07, '#8fa04a'); disc(c, W * .88, H * .76, W * .055, '#d8d6c6'); });

  // --- noodles, snacks, sweets
  function noodle(name, bg, m, a, b, t) { const r = .054, h = .118; design(name, r * 2.1, h, r * 2.1, [{ g: band(r * .74, r, 0, h - .010), art: pack(.108, .11, bg, m, a, b, t, { px: 60 }), side: bg }, { g: band(r * 1.05, r * 1.05, h - .012, h), c: C.gofun }, { g: cap(r * 1.05, h), c: '#cbbf9d' }]); }
  noodle('nShoyu', C.gofun, 'wave', C.shu, C.shu, 'しょうゆ'); noodle('nShio', C.aiMid, 'moon', C.gofun, C.gofun, 'しお'); noodle('nMiso', C.kohaku, 'check', C.cha, C.gofun, 'みそ'); noodle('nUdon', C.matsu, 'sun', C.gofun, C.gofun, 'うどん');
  function chips(name, bg, m, a, b, t) { design(name, .152, .205, .078, [{ g: pillow(.152, .205, .078), art: pack(.152, .205, bg, m, a, b, t, { px: 84 }), side: bg }], .4); }
  chips('cNori', C.matsu, 'sun', C.gofun, C.gofun, 'のりしお'); chips('cShio', C.gofun, 'sun', C.kohaku, C.kohaku, 'うすしお'); chips('cUme', C.beni, 'dots', C.gofun, C.gofun, '梅'); chips('cKuri', C.kohaku, 'leaf', C.shu, C.gofun, '栗'); chips('cAi', C.ai, 'moon', C.kohaku, C.gofun, 'えび');
  const carton = (name, w, h, d, bg, m, a, b, t, px = 64) => design(name, w, h, d, [{ g: bx(w, h, d), art: pack(w, h, bg, m, a, b, t, { px }), side: bg }], .35);
  carton('bMatcha', .112, .165, .05, C.waka, 'leaf', C.gofun, C.gofun, '抹茶'); carton('bAn', .112, .165, .05, C.beni, 'mount', C.gofun, C.shu, 'あずき'); carton('bGoma', .112, .165, .05, C.gofun, 'check', C.nezu, C.nezu, 'ごま'); carton('bImo', .112, .165, .05, C.plum, 'sun', C.kohaku, C.kohaku, 'いも'); carton('bCha', .112, .165, .05, C.cha, 'ears', C.kohaku, C.kohaku, 'むぎ');
  carton('tCha', .085, .125, .085, C.matsu, 'check', C.waka, C.gofun, '茶', 52); carton('tNori', .085, .125, .085, C.sumi, 'half', C.shu, C.gofun, '海苔', 52);
  // --- bakery
  const crust = warmOf('#ab7a4c');
  design('anpan', .125, .062, .125, [{ g: blob(.122, .066, .122, 9, 5), c: warmOf('#9c6a45') }, { g: blob(.050, .012, .050, 7, 3).translate(0, .057, 0), c: C.sumi }], .4);
  design('melon', .125, .066, .125, [{ g: blob(.124, .070, .124, 9, 5), art: art(1, 1, (c, W) => { c.fillStyle = warmOf('#dcbd80'); c.fillRect(0, 0, W, W); c.strokeStyle = warmOf('#b58c55'); c.lineWidth = W * .05; for (let i = -4; i < 9; i++) { c.beginPath(); c.moveTo(i * W * .2, 0); c.lineTo(i * W * .2 + W * .45, W); c.stroke(); c.beginPath(); c.moveTo(i * W * .2 + W * .2, 0); c.lineTo(i * W * .2 - W * .25, W); c.stroke(); } }, { px: 48 }), side: warmOf('#cfa869'), face: 'top' }], .4);
  design('roll', .175, .062, .082, [{ g: blob(.172, .066, .078, 8, 5), c: crust }, { g: blob(.15, .02, .026, 7, 3).translate(0, .054, 0), c: warmOf('#dcc08c') }], .4);
  design('loaf', .132, .130, .165, [{ g: extrude([[-.056, 0], [.056, 0], [.060, .080], [.066, .100], [.052, .126], [0, .130], [-.052, .126], [-.066, .100], [-.060, .080]], .165), art: art(.132, .13, (c, W, H) => { c.fillStyle = crust; c.fillRect(0, 0, W, H); c.fillStyle = warmOf('#ecdcb4'); c.beginPath(); c.roundRect(W * .10, H * .07, W * .80, H * .86, W * .09); c.fill(); c.fillStyle = 'rgba(160,110,55,.35)'; for (let i = 0; i < 14; i++) c.fillRect(W * (.18 + (i * 29 % 61) / 95), H * (.16 + (i * 41 % 67) / 100), W * .04, H * .025); }, { px: 48 }), side: crust }], .4);
  design('daifuku', .080, .046, .080, [{ g: blob(.078, .050, .078, 8, 4), c: '#cfb9ae' }], .4); design('yomogi', .080, .046, .080, [{ g: blob(.078, .050, .078, 8, 4), c: '#6d8350' }], .4);
  // --- pantry and household
  function tall(name, r, h, glassc, lab, m, a, t, capc, shoulder = .56) {
    design(name, r * 2.08, h, r * 2.08, [{ g: band(r, r, 0, h * .10), c: glassc }, { g: band(r * 1.015, r * 1.015, h * .10, h * (shoulder - .06)), art: pack(r * 2, h * (shoulder - .16), lab, m, a, a, t, { px: 72, slip: lab }), side: glassc }, { g: band(r, r, h * (shoulder - .06), h * shoulder), c: glassc }, { g: band(r, r * .34, h * shoulder, h * .74), c: glassc }, { g: band(r * .34, r * .32, h * .74, h * .92, 6), c: glassc }, { g: band(r * .40, r * .40, h * .92, h, 6), c: capc }, { g: cap(r * .40, h, 6), c: capc }]);
  }
  tall('sakeG', .054, .405, '#23483a', C.gofun, 'plain', C.shu, '木洩れ日', C.gofun); tall('sakeB', .054, .405, '#4a2c1e', C.washi, 'plain', C.shu, '秋の雨', C.shu); tall('sakeA', .054, .405, '#1c3956', C.gofun, 'plain', C.ai, '月見酒', C.kohaku);
  tall('soy', .040, .270, warmOf('#2e2422'), C.washi, 'half', C.beni, '', C.shu); tall('oil', .040, .270, warmOf('#d0ac62'), C.hiwa, 'sun', C.gofun, '', C.matsu); tall('su', .040, .270, warmOf('#cfc79e'), C.aiMid, 'sun', C.gofun, '', C.gofun);
  const sack = (name, a, t) => design(name, .285, .355, .150, [{ g: pillow(.285, .355, .150), art: art(.285, .355, (c, W, H) => { c.fillStyle = '#c4b790'; c.fillRect(0, 0, W, H); disc(c, W * .5, H * .42, W * .29, a); vtext(c, t, W * .5, H * .42 - W * .19, W * .38, C.gofun, MINCHO, 900); c.fillStyle = a; c.fillRect(0, H * .80, W, H * .05); }, { px: 104 }), side: '#b3a67f' }], .45);
  sack('rice', C.shu, '米'); sack('genmai', C.matsu, '米');
  const pump = (name, body, lab, a) => design(name, .082, .225, .060, [{ g: bx(.078, .165, .056), art: pack(.078, .165, body, 'half', lab, a, '', { px: 48 }), side: body }, { g: bx(.022, .030, .022, 0, .165), c: C.gofun }, { g: bx(.030, .012, .050, 0, .195, .012), c: C.gofun }], .35);
  pump('pA', C.asagi, C.gofun, C.ai); pump('pB', C.gofun, C.waka, C.kohaku); pump('pC', C.plum, C.pale, C.gofun);
  const flat = (name, bg, m, a) => design(name, .235, .095, .125, [{ g: bx(.235, .095, .125), art: pack(.235, .095, bg, m, a, C.gofun, '', { px: 72 }), side: bg }, { g: bx(.12, .003, .035, 0, .095), c: C.gofun }], .4);
  flat('tisA', C.aiMid, 'wave', C.pale); flat('tisB', C.waka, 'stripe', C.pale); flat('tisC', C.beni, 'dots', C.gofun);
  design('det', .118, .215, .075, [{ g: extrude([[-.056, 0], [.056, 0], [.056, .13], [.030, .175], [-.056, .175]], .07), art: pack(.112, .175, C.aiMid, 'sun', C.gofun, C.gofun, '', { px: 52 }), side: C.aiMid }, { g: bx(.038, .036, .038, -.020, .175), c: C.shu }], .35);

  // ================================================================ shelving
  // Bokashi: every shelf bay is shaded from the board above it.
  const grad = art(.25, 1, (c, W, H) => { const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#3a3a40'); g.addColorStop(.42, '#a9a59e'); g.addColorStop(1, '#ffffff'); c.fillStyle = g; c.fillRect(0, 0, W, H); }, { px: 64 });
  const gradCold = art(.25, 1, (c, W, H) => { const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#8d9ca3'); g.addColorStop(.30, '#dfe6e6'); g.addColorStop(1, '#ffffff'); c.fillStyle = g; c.fillRect(0, 0, W, H); }, { px: 48 });
  const bokashi = (color, { glow = 0, surf = 'plain' } = {}) => ({ ...(surf === cool ? gradCold : grad), color: new THREE.Color(color), glow, surf });
  const tags = [], fixtures = [];
  const group = (x, z, ry = 0, y = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; world.add(g); return g; };
  const claim = (name, x0, x1, z0, z1) => fixtures.push({ name, x0, x1, z0, z1 });
  /** Local shelf space -> world: u runs along the shelf (viewer's left to right), v towards the shopper. */
  const at = (o, u, v) => [o.x + u * Math.cos(o.ry) + v * Math.sin(o.ry), o.z - u * Math.sin(o.ry) + v * Math.cos(o.ry)];
  /** Lay out one board: blocks = [[design, facings], ...]. Equal gaps, straight fronts, darker towards the back. */
  function stock(o, y, len, depth, blocks, { rows = 2, high = 1, tilt = 0, tagY = -.012, tag = true, start = -len / 2, step = 0, lift = 0 } = {}) {
    const total = blocks.reduce((s, [n, c]) => s + goods.get(n).w * c, 0), count = blocks.reduce((s, b) => s + b[1], 0), gap = (len - total) / count;
    if (gap < .002) console.error('shelf too tight', o, y, gap);
    let u = start;
    blocks.forEach(([name, n], bi) => {
      const d = goods.get(name), u0 = u;
      for (let i = 0; i < n; i++, u += d.w + gap) for (let r = 0; r < rows; r++) {
        const v = depth - .022 - d.d / 2 - r * (d.d + (step || .012)); if (v - d.d / 2 < .008) break;
        const [x, z] = at(o, u + (d.w + gap) / 2, v); for (let q = 0; q < high; q++) put(name, x, y + r * lift + q * d.h, z, o.ry, [1, .74, .58, .48][r], tilt);
      }
      if (tag) { const [x, z] = at(o, (u0 + u) / 2, depth + .016); tags.push({ x, y: y + tagY, z, sx: .062, sy: .026, sz: .004, ry: o.ry, color: (bi + Math.round(y * 10)) % 5 === 2 ? C.kohaku : '#d8cdb0' }); }
    });
  }
  /** One side of a shelving run. Boards slate and slim, a coloured rail in front, darkness behind. */
  function bay(o, len, depth, tiers, top, plan, { rail = C.matsu, board = C.board, back = C.back, rows = 2 } = {}) {
    const g = group(o.x, o.z, o.ry), sw = board === C.wood ? 'in_grain' : 'plain';
    box(0, F + .046, depth - .055, len - .02, .092, .02, C.kick, g, .3);
    tiers.forEach((y, i) => {
      box(0, y - .013, depth / 2, len, .024, depth, toon(board, 0, sw), g, .35);
      box(0, y - .012, depth + .006, len, .040, .014, rail, g, .45);
      const y1 = i + 1 < tiers.length ? tiers[i + 1] - .025 : top; if (y1 > y) panel(0, (y + y1) / 2, .012, len, y1 - y, i + 1 < tiers.length ? bokashi(back) : toon(back), 0, g, .2);
      stock(o, y, len - .06, depth, plan[i], { rows: i === tiers.length - 1 ? 4 : rows });
    });
  }
  /** Tanzaku: a tall paper slip on a slim post, like the title slip on a print. */
  function tanzaku(x, y, z, ry, text, color, h = .60, w = .19) {
    const g = group(x, z, ry, y), a = art(w, h, (c, W, H) => {
      c.fillStyle = C.gofun; c.fillRect(0, 0, W, H); c.strokeStyle = color; c.lineWidth = W * .035; c.strokeRect(W * .09, W * .09, W * .82, H - W * .18);
      c.fillStyle = color; c.fillRect(W * .09, W * .09, W * .82, H * .13); maple(c, W * .5, W * .09 + H * .066, W * .17, C.gofun);
      const s = Math.min(W * .56, H * .66 / (text.length * 1.08)); vtext(c, text, W * .5, H * .245 + (H * .70 - s * 1.08 * text.length) / 2, s, C.sumi, MINCHO, 900);
    }, { px: 208 });
    box(0, 0, 0, w + .02, h + .02, .014, C.wood, g, .7); panel(0, 0, .0085, w, h, a, 0, g, .02); panel(0, 0, -.0085, w, h, a, PI, g, .02);
    return g;
  }

  // ---- left wall: rice, noodles, seasonings, sake
  {
    const o = { x: X0 + .005, z: -1.66, ry: PI / 2 }, len = 3.40, d = .35, tiers = [.51, .925, 1.27, 1.61, 1.965]; claim('wall shelving', X0, X0 + d, -3.36, .04);
    bay(o, len, d, tiers, 2.44, [
      [['rice', 5], ['genmai', 6]],
      [['nUdon', 9], ['nShoyu', 10], ['nMiso', 9]],
      [['tNori', 11], ['bGoma', 9], ['tCha', 13]],
      [['soy', 13], ['su', 12], ['oil', 12]],
      [['sakeB', 9], ['sakeG', 11], ['sakeA', 9]]], { rail: C.ai, rows: 2 });
    const g = group(o.x, o.z, o.ry); for (const s of [-1, 1]) cbox(s * (len / 2 + .018), (F + 2.50) / 2, d / 2 + .006, .036, 2.50 - F, d + .02, toon(C.frame), g, .8, .01);
    cbox(X0 + .005 + d / 2 + .006, (F + 2.50) / 2, .081, d + .02, 2.50 - F, .012, toon(C.ai), world, .8, .004);
    panel(X0 + .005 + d / 2 + .006, 1.72, .0885, .25, 1.15, art(.25, 1.15, (c, W, H) => { // 月に芒
      const q = c.createLinearGradient(0, 0, 0, H); q.addColorStop(0, warmOf('#28486a')); q.addColorStop(.45, warmOf('#7fa0a0')); q.addColorStop(1, warmOf('#e2cf9e')); c.fillStyle = q; c.fillRect(0, 0, W, H); disc(c, W * .56, H * .27, W * .29, C.gofun);
      c.lineCap = 'round'; for (let i = 0; i < 9; i++) { const x0 = W * (.08 + i * .10), x1 = x0 + W * (.10 + .05 * (i % 3)), y1 = H * (.42 + ((i * 5) % 9) * .032); c.strokeStyle = i % 2 ? C.cha : warmOf('#4f5d4a'); c.lineWidth = W * .016; c.beginPath(); c.moveTo(x0, H); c.quadraticCurveTo(x0, H * .7, x1, y1); c.stroke(); if (i % 2) continue; c.strokeStyle = C.washi; c.lineWidth = W * .026; for (let j = 0; j < 7; j++) { c.beginPath(); c.moveTo(x1 - W * .01, y1 + j * H * .010); c.quadraticCurveTo(x1 + W * .10, y1 + j * H * .010 - H * .004, x1 + W * .20, y1 + H * (.030 + j * .012)); c.stroke(); } }
      c.fillStyle = C.shu; c.fillRect(W * .10, H * .03, W * .13, W * .13);
    }, { px: 300 }), 0, world, .1);
    box(0, 2.485, d / 2, len, .03, d, C.frame, g, .5); box(0, 2.455, d - .006, len, .055, .016, C.ai, g, .5);
  }
  // ---- two gondolas, bakery in front, noodles and snacks behind
  function gondola(z, tiers, top, front, rear, fo, ro, endc) {
    const xa = -3.55, xb = -1.38, len = xb - xa, d = .30, x = (xa + xb) / 2; claim('gondola ' + z, xa, xb, z - d, z + d);
    bay({ x, z, ry: 0 }, len, d, tiers, top, front, fo); bay({ x, z, ry: PI }, len, d, tiers, top, rear, ro);
    for (const xx of [xa - .018, xb + .018]) prism([[-d - .012, F], [d + .012, F], [d + .012, tiers[1]], [d - .07, top + .05], [-d + .07, top + .05], [-d - .012, tiers[1]]], .036, toon(endc, 0, 'in_grain'), xx, 0, z, world, .9).rotation.y = PI / 2;
    box(x, top + .012, z, len, .024, .05, endc, world, .5);
  }
  gondola(-1.10, [.51, .83, 1.14], 1.36,
    [[['loaf', 7], ['anpan', 8]], [['anpan', 5], ['roll', 4], ['melon', 5]], [['melon', 5], ['loaf', 5], ['roll', 4]]],
    [[['cShio', 6], ['cNori', 6]], [['bMatcha', 6], ['bAn', 6], ['bGoma', 5]], [['cAi', 6], ['cKuri', 6]]],
    { rail: C.cha, board: C.wood, back: warmOf('#6a5846') }, { rail: C.matsu }, C.wood);
  gondola(-2.75, [.51, .85, 1.18, 1.50], 1.72,
    [[['cUme', 6], ['cAi', 6]], [['bCha', 6], ['bImo', 6], ['bAn', 5]], [['cKuri', 4], ['cNori', 5], ['cShio', 4]], [['nShio', 6], ['nShoyu', 6], ['nUdon', 5]]],
    [[['tisA', 4], ['tisB', 4]], [['det', 8], ['pA', 9]], [['pB', 8], ['pC', 8], ['pA', 6]], [['tisC', 4], ['tisA', 4]]],
    { rail: C.matsu }, { rail: C.ai }, C.matsu);
  tanzaku(-1.318, 1.70, -1.10, PI / 2, 'パン', C.shu, .52); rod([-1.345, 1.30, -1.10], [-1.345, 1.98, -1.10], .009, C.steel);
  tanzaku(-3.558, 2.06, -2.75, PI / 2, '日用品', C.ai, .56); rod([-3.585, 1.70, -2.75], [-3.585, 2.36, -2.75], .009, C.steel);
  tanzaku(-1.318, 2.06, -2.75, PI / 2, 'お菓子', C.matsu, .56); rod([-1.345, 1.70, -2.75], [-1.345, 2.36, -2.75], .009, C.steel);

  // ---- autumn fruit on stepped crates, at the end of the second gondola
  {
    const g = group(-1.335, -2.75, PI / 2), W = .60; claim('autumn fruit', -1.335, -.86, -3.05, -2.45);
    const fruit = (n, c, w, h) => design(n, w, h, w, [{ g: blob(w, h, w, 8, 5), c }, { g: blob(w * .46, h * .16, w * .46, 4, 3).translate(0, h * .86, 0), c: warmOf('#66723f') }], .4);
    fruit('kaki', warmOf('#c9713a'), .088, .066); fruit('ringoF', warmOf('#9f4038'), .080, .074); fruit('mikanF', warmOf('#d99f45'), .074, .060);
    const step = (y, v, name, n, m, col) => {
      box(0, (F + y - .10) / 2 + .0, v, W, y - .10 - F, .15, toon(warmOf('#7d6349'), 0, 'wood'), g, .6); // plinth of the step
      for (const s of [-1, 1]) { box(0, y - .045, v + s * .072, W, .11, .012, toon(C.woodPale, 0, 'wood'), g, .5); box(s * (W / 2 - .006), y - .045, v, .012, .11, .132, toon(C.woodPale, 0, 'wood'), g, .4); }
      box(0, y - .03, v, W - .03, .012, .13, col, g, .1);
      const d = goods.get(name); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const [x, z] = at({ x: -1.335, z: -2.75, ry: PI / 2 }, -W / 2 + .036 + (W - .072) * (i + .5) / n, v + (j - (m - 1) / 2) * d.w * .86); put(name, x, y - .022 + (j ? 0 : .008), z, i * 1.7, j ? 1 : .86); }
    };
    step(1.12, .085, 'mikanF', 7, 2, C.cha); step(.86, .245, 'kaki', 6, 2, C.cha); step(.60, .405, 'ringoF', 6, 2, C.cha);
  }
  // ---- ice cream chest, at the end of the bakery gondola: a small pool of cold light
  {
    const x = -1.01, z = -1.10, w = .60, d = .62, y = 1.10; claim('ice cream', x - w / 2, x + w / 2, z - d / 2, z + d / 2);
    box(x, F + .045, z, w - .06, .09, d - .06, C.kick, world, .3);
    for (const [bxx, bz, bw, bd] of [[x, z - d / 2 + .03, w, .06], [x, z + d / 2 - .03, w, .06], [x - w / 2 + .03, z, .06, d - .12], [x + w / 2 - .03, z, .06, d - .12]]) box(bxx, (.48 + y) / 2, bz, bw, y - .48, bd, toon(warmOf('#86aba6')), world, .7);
    box(x, .90, z, w - .10, .02, d - .10, toon(coolOf('#cfe3e6'), .30, cool), world, .1);
    for (const s of [-1, 1]) { box(x, y + .011, z + s * (d / 2 - .028), w + .02, .022, .062, C.ai, world, .8); box(x + s * (w / 2 - .028), y + .011, z, .062, .022, d - .06, C.ai, world, .8); }
    box(x, y + .012, z, .022, .02, d - .10, C.steel, world, .5);
    veil(groundPanel(x, y + .012, z, w - .1, d - .1, glass));
    ['purin', 'annin', 'matcha', 'yogu'].forEach((n, i) => { for (let j = 0; j < 4; j++) for (let l = 0; l < 2; l++) put(n, x - .182 + i * .1213, .912 + l * .080, z - .19 + j * .127, 0, l ? 1 : .8); });
    panel(x, .80, z + d / 2 + .003, .44, .15, art(.44, .15, (c, W, H) => { c.fillStyle = C.ai; c.fillRect(0, 0, W, H); c.fillStyle = C.gofun; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 ${H * .52}px ${GOTHIC}`; c.fillText('アイス', W * .5, H * .54); }, { px: 128 }), 0, world, .3);
    panel(x + w / 2 + .003, .80, z, .44, .15, art(.44, .15, (c, W, H) => { const q = warmOf('#86aba6'); c.fillStyle = q; c.fillRect(0, 0, W, H); MOTIF.wave(c, W, H * .6, C.gofun, C.gofun, q); }, { px: 96 }), PI / 2, world, .3);
  }

  // ================================================================ refrigerators
  {
    const x0 = -4.68, n = 6, dw = .80, W = n * dw, x1 = x0 + W + .12, xm = (x0 + x1) / 2, zb = Z0 + .005, zf = -4.145, y0 = .50, y1 = 2.56; claim('refrigerators', x0, x1, zb, zf);
    const slate = toon(warmOf('#2f4b60')), D = zf - zb, shelfY = [.60, .99, 1.38, 1.77, 2.16], led = lightMaterial('#dff2f4', 1.12);
    box(xm, F + .055, zb + D / 2, x1 - x0, .11, D - .04, C.kick, world, .4);
    box(xm, y0 + .025, zb + D / 2, x1 - x0 - .124, .05, D - .006, slate, world, .8);
    for (const x of [x0 + .03, x1 - .03]) box(x, (y0 + 2.86) / 2, zb + D / 2, .06, 2.86 - y0, D, slate, world, .8);

    box(xm, 2.71, zb + D / 2, x1 - x0 - .124, .30, D - .006, slate, world, .8);
    box(xm, 2.868, zb + D / 2, x1 - x0 + .03, .02, D + .03, warmOf('#5f7a80'), world, .8);
    box(xm, 2.548, zf - .05, W, .020, .05, led, world, .1);
    box(xm, 2.835, zf + .012, x1 - x0, .012, .014, C.kohaku, world, .2);
    const names = ['お茶', '水・炭酸', 'ジュース', '珈琲', '牛乳', 'デザート'];
    const plan = [ // top board first
      [[['tea', 7]], [['tea', 4], ['hoji', 3]], [['hoji', 7]], [['mugi', 7]], [['mugi', 7]]],
      [[['water', 7]], [['water', 7]], [['soda', 7]], [['soda', 3], ['water', 4]], [['water', 7]]],
      [[['mikan', 7]], [['mikan', 7]], [['ringo', 7]], [['budo', 7]], [['budo', 7]]],
      [[['kuro', 8]], [['kuro', 4], ['aikan', 4]], [['aikan', 8]], [['bito', 8]], [['latte', 4], ['bito', 4]]],
      [[['milkA', 6]], [['milkA', 6]], [['milkB', 6]], [['milkC', 6]], [['milkC', 3], ['milkA', 3]]],
      [[['purin', 7]], [['annin', 7]], [['yogu', 7]], [['matcha', 7]], [['purin', 3], ['matcha', 4]]]];
    for (let i = 0; i < n; i++) {
      const x = x0 + .06 + dw * (i + .5);
      shelfY.forEach((y, j) => {
        const yt = j < 4 ? shelfY[j + 1] - .02 : y1; panel(x, (y + yt) / 2, zb + .012, dw, yt - y + .02, bokashi(coolOf('#c9e2e2'), { glow: .20, surf: cool }), 0, world, .1);
        box(x, y - .010, zb + .26, dw - .03, .014, .46, toon(coolOf('#a9c4c6'), .05, cool), world, .3);
        box(x, y - .008, zb + .495, dw - .03, .026, .010, toon(coolOf('#e6efe9'), .20, cool), world, .25);
        stock({ x, z: zb, ry: 0 }, y, dw - .07, .50, plan[i][4 - j], { rows: 2, tag: false, step: .06, high: i === 3 || i === 5 ? 2 : 1 });
      });
      for (const s of [-1, 1]) box(x + s * (dw / 2 - .012), (y0 + y1) / 2 + .02, zf - .085, .012, y1 - y0 - .10, .014, led, world, .05);
      // door: a slim dark frame and one long handle
      for (const s of [-1, 1]) box(x + s * (dw / 2 - .017), (y0 + .05 + y1) / 2, zf + .010, .030, y1 - y0 - .05, .034, slate, world, .7);
      for (const y of [y0 + .066, y1 - .016]) box(x, y, zf + .010, dw - .004, .032, .034, slate, world, .7);
      const h = x + (i % 2 ? -1 : 1) * (dw / 2 - .062); cyl(h, 1.50, zf + .062, .011, .52, C.steel, world, 8, .6); for (const y of [1.28, 1.72]) box(h, y, zf + .040, .012, .014, .046, C.steel, world, .2);
      panel(x, 2.71, zf + .004, .62, .17, art(.62, .17, (c, Wd, H) => { c.fillStyle = C.gofun; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 ${H * .60}px ${GOTHIC}`; c.fillText(names[i], Wd / 2, H * .54); }, { px: 150, transparent: true, glow: .25 }), 0, world, .02);
    }
    const pane = panel(xm, (y0 + y1) / 2, zf + .012, W, y1 - y0, glass); veil(pane);
    for (let i = 0; i < 4; i++) box(-3.8 + i * 1.15, 2.905, zb + .30, .62, .055, .30, toon(warmOf('#6b858a')), world, .5); // condenser covers
  }

  // ================================================================ window displays
  // ---- magazines: the covers are little prints of their own
  {
    const covers = [
      ['雨', '#27506f', c => { }, (c, W, H) => { c.strokeStyle = 'rgba(214,224,220,.55)'; c.lineWidth = W * .012; for (let i = 0; i < 14; i++) { const x = W * (i * .09 - .1); c.beginPath(); c.moveTo(x + W * .12, 0); c.lineTo(x, H); c.stroke(); } poly(c, C.shu, [[W * .12, H * .62], [W * .22, H * .47], [W * .46, H * .39], [W * .70, H * .46], [W * .82, H * .62]]); c.strokeStyle = C.sumi; c.lineWidth = W * .022; c.beginPath(); c.moveTo(W * .47, H * .38); c.lineTo(W * .47, H * .86); c.stroke(); }],
      ['月', '#1b2f4d', null, (c, W, H) => { disc(c, W * .42, H * .50, W * .27, '#d9c48c'); c.strokeStyle = '#a4803f'; c.lineWidth = W * .018; for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo(W * (.12 + i * .1), H); c.quadraticCurveTo(W * (.2 + i * .1), H * .8, W * (.32 + i * .1), H * (.68 + (i % 3) * .05)); c.stroke(); } }],
      ['山', '#c9b98d', null, (c, W, H) => { poly(c, '#7f9d9b', [[0, H * .74], [W * .3, H * .48], [W * .62, H * .7], [W, H * .52], [W, H], [0, H]]); poly(c, '#3c6a78', [[0, H * .82], [W * .42, H * .56], [W, H * .84], [W, H], [0, H]]); poly(c, '#1d3a5c', [[0, H * .92], [W * .7, H * .74], [W, H * .86], [W, H], [0, H]]); }],
      ['猫', '#b8823a', null, (c, W, H) => { c.fillStyle = '#1a2230'; c.beginPath(); c.ellipse(W * .42, H * .78, W * .24, H * .20, 0, 0, TAU); c.fill(); disc(c, W * .42, H * .54, W * .16, '#1a2230'); poly(c, '#1a2230', [[W * .28, H * .50], [W * .29, H * .38], [W * .39, H * .44]]); poly(c, '#1a2230', [[W * .56, H * .50], [W * .55, H * .38], [W * .45, H * .44]]); disc(c, W * .365, H * .53, W * .022, '#d9b85c'); disc(c, W * .475, H * .53, W * .022, '#d9b85c'); }],
      ['珈琲', '#d0c29a', null, (c, W, H) => { c.fillStyle = '#5e3b28'; c.beginPath(); c.ellipse(W * .42, H * .62, W * .25, H * .055, 0, 0, TAU); c.fill(); poly(c, '#2f5a80', [[W * .17, H * .62], [W * .67, H * .62], [W * .58, H * .82], [W * .26, H * .82]]); c.fillStyle = '#3a2218'; c.beginPath(); c.ellipse(W * .42, H * .62, W * .21, H * .040, 0, 0, TAU); c.fill(); c.strokeStyle = '#a08c66'; c.lineWidth = W * .02; for (const x of [.34, .48]) { c.beginPath(); c.moveTo(W * x, H * .54); c.bezierCurveTo(W * (x - .08), H * .48, W * (x + .08), H * .44, W * x, H * .38); c.stroke(); } }],
      ['紅葉', '#cbb688', null, (c, W, H) => { maple(c, W * .36, H * .52, W * .28, '#a5331f', -.3); maple(c, W * .62, H * .80, W * .17, '#c27a26', .5); }],
      ['鉄道', '#7fa39c', null, (c, W, H) => { c.fillStyle = '#28584c'; c.fillRect(0, H * .72, W, H * .28); c.fillStyle = '#93404c'; c.fillRect(0, H * .56, W * .74, H * .16); c.fillStyle = '#d9cfae'; c.fillRect(0, H * .60, W * .74, H * .05); c.fillStyle = '#1a2230'; for (let i = 0; i < 4; i++) c.fillRect(W * (.05 + i * .17), H * .595, W * .10, H * .06); c.fillRect(0, H * .72, W, H * .016); }],
      ['魚', '#c6cbb8', null, (c, W, H) => { c.fillStyle = '#2f5a80'; c.beginPath(); c.ellipse(W * .40, H * .62, W * .27, H * .10, -.25, 0, TAU); c.fill(); poly(c, '#2f5a80', [[W * .62, H * .56], [W * .80, H * .44], [W * .78, H * .62]]); c.fillStyle = '#c6cbb8'; disc(c, W * .24, H * .625, W * .025, '#dfe0cf'); c.strokeStyle = '#7fa3b0'; c.lineWidth = W * .015; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(W * (.32 + i * .08), H * (.625 - i * .012), W * .07, -1, 1); c.stroke(); } }],
      ['庭', '#8c9a5a', null, (c, W, H) => { c.strokeStyle = '#d6cba4'; c.lineWidth = W * .022; for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(W * .3, H * .84, W * (.12 + i * .1), PI, TAU); c.stroke(); } disc(c, W * .3, H * .84, W * .075, '#3a4a4c'); c.fillStyle = '#8c9a5a'; c.fillRect(0, H * .85, W, H * .15); }],
      ['柿', '#d3c49c', null, (c, W, H) => { c.strokeStyle = '#4a3324'; c.lineWidth = W * .03; c.beginPath(); c.moveTo(0, H * .42); c.quadraticCurveTo(W * .4, H * .40, W * .62, H * .56); c.stroke(); disc(c, W * .34, H * .58, W * .15, '#c05a1c'); disc(c, W * .62, H * .74, W * .15, '#c05a1c'); for (const [x, y] of [[.34, .5], [.62, .655]]) poly(c, '#4c5a2c', [[W * (x - .08), H * y], [W * x, H * (y - .02)], [W * (x + .08), H * y], [W * x, H * (y + .035)]]); }],
      ['家', '#35607a', null, (c, W, H) => { c.fillStyle = '#d8b768'; c.fillRect(W * .20, H * .64, W * .48, H * .20); poly(c, '#1a2230', [[W * .08, H * .66], [W * .44, H * .47], [W * .80, H * .66]]); c.fillStyle = '#1a2230'; for (let i = 0; i < 4; i++) c.fillRect(W * (.20 + i * .155), H * .64, W * .018, H * .20); c.fillRect(0, H * .84, W, H * .16); }],
      ['器', '#93404c', null, (c, W, H) => { poly(c, '#d5cbac', [[W * .16, H * .54], [W * .70, H * .54], [W * .60, H * .78], [W * .26, H * .78]]); c.strokeStyle = '#2f5a80'; c.lineWidth = W * .028; c.beginPath(); c.moveTo(W * .185, H * .60); c.lineTo(W * .675, H * .60); c.stroke(); c.beginPath(); c.arc(W * .43, H * .68, W * .06, 0, TAU); c.stroke(); }]];
    const mw = .205, mh = .272;
    covers.forEach(([title, bg, , draw], i) => design('mag' + i, mw, mh, .022, [{ g: bx(mw, mh, .022), side: C.washi, art: art(mw, mh, (c, W, H) => {
      c.fillStyle = bg; c.fillRect(0, 0, W, H); draw(c, W, H);
      const s = title.length > 1 ? W * .21 : W * .27; c.fillStyle = C.gofun; c.fillRect(W * .93 - s * 1.35, H * .05, s * 1.35, s * (title.length * 1.08 + .32)); vtext(c, title, W * .93 - s * .675, H * .05 + s * .16, s, C.sumi, MINCHO, 900);
      c.fillStyle = 'rgba(223,211,184,.85)'; c.fillRect(W * .07, H * .07, W * .34, H * .022); c.fillRect(W * .07, H * .115, W * .22, H * .016);
    }, { px: 116 }) }], .5));
    const xa = -4.66, xb = -2.46, len = xb - xa, x = (xa + xb) / 2; claim('magazines', xa, xb, .34, .655);
    const w = toon(C.wood, 0, 'wood'), dkw = toon(warmOf('#7d6349'), 0, 'wood');
    box(x, F + .05, .50, len - .04, .10, .26, C.kick, world, .3);
    for (const [r, y, z] of [[0, .515, .585], [1, .775, .490], [2, 1.035, .395]]) {
      box(x, y - .010, z + .012, len, .020, .115, w, world, .5); box(x, y + .020, z + .067, len, .048, .012, w, world, .6);
      box(x, y + .115, z - .042, len, .27, .012, dkw, world, .4);
      for (let i = 0; i < 9; i++) for (const s of [0, 1]) put('mag' + (i * 5 + r * 4) % 12, xa + (i + .5) * len / 9, y + .004, z + .020 - s * .026, 0, s ? .7 : 1, -.13);
    }
    for (const xx of [xa - .012, xb + .012]) prism([[.33, F], [.665, F], [.665, .60], [.40, 1.36], [.33, 1.36]].map(([z, y]) => [-z, y]), .024, dkw, xx, 0, 0, world, .9).rotation.y = PI / 2;
  }
  // ---- the open chilled case: rice balls, sandwiches, lunch boxes, seen straight through the window
  {
    const xa = -2.18, xb = -.52, x = (xa + xb) / 2, len = xb - xa, zb = .05, zf = .60; claim('chilled case', xa, xb, zb, zf);
    const o = { x, z: zb, ry: 0 }, body = toon(warmOf('#44707a')), led = lightMaterial('#e3f4f2', 1.15);
    box(x, F + .045, (zb + zf) / 2, len - .05, .09, zf - zb - .06, C.kick, world, .3);
    box(x, .575, (zb + zf) / 2, len, .19, zf - zb, body, world, .8);
    box(x, .660, zf + .003, len, .020, .012, C.gofun, world, .3);
    box(x, 1.02, zb + .015, len, .70, .03, body, world, .7); panel(x, .99, zb + .034, len - .06, .74, bokashi(coolOf('#adc4bb'), { glow: .06, surf: cool }), 0, world, .1);
    box(x, 1.385, zb + .14, len + .02, .035, .30, body, world, .8); box(x, 1.36, zb + .24, len - .08, .014, .030, led, world, .05);
    for (const xx of [xa + .012, xb - .012]) { // glazed cheeks
      pipe([[xx, .66, zf - .012], [xx, .80, zf - .012], [xx, 1.385, zb + .288]], .011, body, world, .12, .6);
      const s = new THREE.Shape(); [[zb, .66], [zf - .012, .66], [zf - .012, .80], [zb + .288, 1.385], [zb, 1.385]].forEach((p, i) => i ? s.lineTo(-p[0], p[1]) : s.moveTo(-p[0], p[1])); const m = mesh(new THREE.ShapeGeometry(s), glass, xx, 0, 0); m.rotation.y = PI / 2; m.castShadow = false; veil(m);
    }
    const white = toon(coolOf('#b7cfce'), .08, cool);
    box(x, .690, zb + .275, len - .05, .014, .51, white, world, .3);
    stock(o, .700, len - .10, .49, [['makuno', 2], ['sakeben', 3], ['soba', 2]], { rows: 1, tilt: .20, tagY: -.02 });
    for (const [y, d, plan, rows] of [[.900, .36, [['sandE', 5], ['sandH', 5], ['sandK', 4]], 2], [1.140, .27, [['umeO', 4], ['sakeO', 4], ['konbuO', 4]], 3]]) {
      box(x, y - .010, zb + d / 2 + .02, len - .06, .014, d, white, world, .3); box(x, y - .010, zb + d + .022, len - .06, .030, .010, toon(coolOf('#e6efe9'), .16, cool), world, .3);
      stock(o, y, len - .12, d + .012, plan, { rows, tagY: -.012, step: .022 });
    }
    // from the aisle it opens through two sliding doors
    for (const q of [-1, 1]) { box(x + q * (len / 4 - .015), 1.02, zb - .006 - (q > 0 ? .008 : 0), len / 2 - .02, .62, .012, toon(warmOf('#7fa5a4')), world, .7); box(x + q * .085, 1.02, zb - .020, .022, .20, .010, C.ai, world, .3); }
    cbox(x, 1.475, zb + .06, 1.30, .145, .026, C.ai, world, .8, .008);
    const title = art(1.26, .125, (c, W, H) => { c.fillStyle = C.ai; c.fillRect(0, 0, W, H); c.fillStyle = C.gofun; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 ${H * .60}px ${GOTHIC}`; c.fillText('おむすび　サンドイッチ　お弁当', W * .5, H * .54, W * .94); }, { px: 300 }); panel(x, 1.475, zb + .074, 1.26, .125, title, 0, world, .02); panel(x, 1.475, zb + .046, 1.26, .125, title, PI, world, .02);
  }

  // ================================================================ counter
  const slat = toon(C.woodPale, 0, 'in_grain'), topc = toon(warmOf('#dcc9a2')), TOP = 1.452;
  {
    const xa = 1.20, xb = 2.66, za = -1.30, zb = -.63; claim('counter', xa, xb, za, zb); claim('counter return', xa, 1.58, -2.68, za);
    box((xa + xb) / 2, .90, (za + zb) / 2, xb - xa - .04, .94, zb - za - .04, toon(warmOf('#4c4038')), world, .5);
    box((xa + 1.58) / 2, .90, (-2.68 + za) / 2, .34, .94, za + 2.68 - .02, toon(warmOf('#4c4038')), world, .5);
    box((xa + xb) / 2, F + .045, zb - .045, xb - xa - .06, .09, .02, C.kick, world, .3); box(xa + .045, F + .045, (-2.68 + zb) / 2, .02, .09, zb + 2.68 - .06, C.kick, world, .3);
    const slats = [], n = 16; for (let i = 0; i < n; i++) slats.push({ x: xa + .035 + (xb - xa - .07) * i / (n - 1), y: .925, z: zb - .010, sx: .056, sy: .87, sz: .026 });
    const m = 22; for (let i = 0; i < m; i++) slats.push({ x: xa + .010, y: .925, z: zb - .045 - (zb + 2.68 - .08) * i / (m - 1), sx: .026, sy: .87, sz: .056 });
    for (let i = 0; i < 7; i++) slats.push({ x: xb - .010, y: .925, z: zb - .045 - i * .092, sx: .026, sy: .87, sz: .056 });
    slats.forEach(s => box(s.x, s.y, s.z, s.sx, s.sy, s.sz, slat, world, .35));
    box((xa + xb) / 2, TOP - .070, (za + zb) / 2, xb - xa - .02, .030, zb - za - .02, C.cha, world, .4); box((xa + 1.58) / 2, TOP - .070, (-2.68 + za) / 2, .36, .030, za + 2.68, C.cha, world, .4);
    cbox((xa + xb) / 2, TOP - .0275, (za + zb) / 2, xb - xa + .06, .055, zb - za + .06, topc, world, .9, .012); cbox((xa + 1.58) / 2, TOP - .0275, (-2.68 + za) / 2 - .015, .44, .055, za + 2.68 + .03, topc, world, .9, .012);
    // name plate: indigo cloth-blue board, brushed characters
    cbox((xa + xb) / 2, 1.06, zb + .012, .74, .215, .022, C.ai, world, .8, .006);
    panel((xa + xb) / 2, 1.06, zb + .0245, .70, .18, art(.70, .18, (c, W, H) => { c.fillStyle = C.ai; c.fillRect(0, 0, W, H); maple(c, W * .13, H * .52, H * .33, C.kohaku); c.fillStyle = C.gofun; c.textBaseline = 'middle'; c.textAlign = 'center'; c.font = `900 ${H * .60}px ${MINCHO}`; c.fillText('こもれび', W * .60, H * .53); }, { px: 200 }), 0, world, .02);
  }
  // ---- till, tray and the cat
  {
    const x = 1.60, z = -1.02; cbox(x, TOP + .045, z, .38, .09, .34, warmOf('#3a4b57'), world, .9, .012); box(x, TOP + .040, z + .172, .30, .045, .006, warmOf('#566a74'), world, .3);
    rod([x, TOP + .09, z - .04], [x, TOP + .22, z - .04], .020, C.steel);
    const s = cbox(x, TOP + .30, z - .055, .36, .245, .030, warmOf('#2d3d49'), world, .9, .01); s.rotation.x = .20; const sf = panel(x, TOP + .30, z - .073, .32, .20, toon('#7fb0a4', .7, cool), PI, world, .1); sf.rotation.set(-.20, PI, 0, 'YXZ');
    panel(x, TOP + .30, z - .0385, .10, .10, art(1, 1, (c, W) => maple(c, W * .5, W * .52, W * .44, C.ochre), { px: 40, transparent: true }), 0, world, .02).rotation.x = .20;
    rod([x + .11, TOP + .09, z + .10], [x + .11, TOP + .20, z + .10], .011, C.steel);
    const dsp = cbox(x + .11, TOP + .225, z + .11, .19, .085, .030, warmOf('#2d3d49'), world, .8, .008); dsp.rotation.x = -.18;
    const dl = panel(x + .11, TOP + .227, z + .127, .165, .062, art(.165, .062, (c, W, H) => { c.fillStyle = '#12312f'; c.fillRect(0, 0, W, H); c.fillStyle = '#a8e0c0'; c.font = `700 ${H * .74}px ${GOTHIC}`; c.textAlign = 'right'; c.textBaseline = 'middle'; c.fillText('¥398', W * .92, H * .55); }, { px: 80, glow: .75 }), 0, world, .02); dl.rotation.x = -.18;
    cbox(x - .30, TOP + .050, z + .02, .13, .10, .17, C.nezu, world, .7, .012); box(x - .30, TOP + .100, z + .050, .090, .004, .012, C.kick, world, .1); box(x - .30, TOP + .124, z + .052, .076, .050, .003, C.gofun, world, .3).rotation.x = .25;
    cbox(x + .02, TOP + .010, -.735, .23, .020, .135, C.matsu, world, .7, .008); box(x + .02, TOP + .0205, -.735, .20, .003, .105, C.waka, world, .1);
    for (const [dx, dz, c] of [[-.05, .02, C.kohaku], [-.015, -.02, C.steel], [.03, .015, C.steel]]) cyl(x + .02 + dx, TOP + .025, -.735 + dz, .013, .005, c, world, 10, .3);

    // 招き猫: white porcelain, vermilion collar, one paw raised
    const cx = 1.985, cz = -.80, cat = group(cx, cz, .12, TOP), wt = toon(warmOf('#f1eadb')), S = (g, c, y = 0, xx = 0, zz = 0, ink = .5) => mesh(g, c, xx, y, zz, cat, ink);
    cbox(0, .012, 0, .17, .024, .14, C.plum, cat, .8, .006);
    S(new THREE.LatheGeometry([[0, 0], [.066, 0], [.074, .030], [.066, .085], [.044, .128], [0, .140]].map(p => new THREE.Vector2(...p)), 14), wt, .024);
    const head = S(new THREE.SphereGeometry(.058, 14, 9), art(1, 1, (c, W) => { c.fillStyle = warmOf('#f1eadb'); c.fillRect(0, 0, W, W); }, { px: 8 }), .190); head.scale.set(1.12, .94, .96);
    for (const s of [-1, 1]) { const e = S(new THREE.ConeGeometry(.024, .042, 4), wt, .243, s * .036, 0, .5); e.rotation.set(0, PI / 4, -s * .22); const r = S(new THREE.ConeGeometry(.013, .026, 4), C.shu, .240, s * .036, .010, .05); r.rotation.set(0, PI / 4, -s * .22); }
    panel(0, .190, .0575, .080, .060, art(.080, .060, (c, W, H) => { c.lineCap = 'round'; c.strokeStyle = '#1a2230'; c.lineWidth = W * .055; for (const s of [-1, 1]) { c.beginPath(); c.arc(W * (.5 + s * .24), H * .40, W * .095, PI * 1.12, PI * 1.88); c.stroke(); } disc(c, W * .5, H * .58, W * .045, '#b23c26'); c.lineWidth = W * .03; c.beginPath(); c.arc(W * .44, H * .66, W * .06, .1, PI * .9); c.stroke(); c.beginPath(); c.arc(W * .56, H * .66, W * .06, .1, PI * .9); c.stroke(); }, { px: 64, transparent: true }), 0, cat, .02);
    const collar = S(new THREE.TorusGeometry(.044, .0085, 6, 18), C.shu, .148, 0, .002, .3); collar.rotation.x = PI / 2 - .12; S(new THREE.SphereGeometry(.013, 8, 6), C.kohaku, .134, 0, .050, .3);
    const arm = S(new THREE.CapsuleGeometry(.018, .080, 3, 8), wt, .185, -.076, .012, .5); arm.rotation.z = .16; const pw = S(new THREE.SphereGeometry(.023, 8, 6), wt, .245, -.083, .018, .5); pw.scale.set(1, .85, 1.1);
    const koban = S(new THREE.CylinderGeometry(.030, .030, .009, 14), C.kohaku, .076, .030, .073, .6); koban.rotation.x = PI / 2; koban.scale.set(.74, 1, 1.25); for (const s of [-1, 1]) S(new THREE.SphereGeometry(.024, 8, 6), wt, .036, s * .040, .052, .4);
  }
  // ---- hot snacks: a small amber lantern of its own
  {
    const x = 2.385, z = -.955, w = .46, d = .50, y = TOP, h = .53, fr = toon('#33302f'); cbox(x, y + .030, z, w + .02, .060, d + .02, fr, world, .9, .01);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(x + sx * (w / 2 - .008), y + .29, z + sz * (d / 2 - .008), .016, .46, .016, fr, world, .6);
    cbox(x, y + h, z, w + .03, .045, d + .03, fr, world, .9, .01); box(x, y + h - .030, z, w - .06, .014, d - .16, lightMaterial('#ffc777', 1.5), world, .05);
    const rack = [y + .072, y + .245]; for (const yy of rack) { box(x, yy, z, w - .04, .010, d - .04, toon(warmOf('#a07a4c'), .15), world, .3); box(x, yy + .004, z + d / 2 - .014, w - .03, .030, .008, toon(warmOf('#d7b67c'), .2), world, .3); }
    const g = .22; // the food itself holds the heat
    design('kara', .066, .050, .066, [{ g: new THREE.IcosahedronGeometry(.5, 0).scale(.070, .052, .066).translate(0, .024, 0), c: warmOf('#a4673a'), glow: g }], .4);
    design('koro', .095, .030, .066, [{ g: blob(.095, .034, .066, 8, 4), c: warmOf('#bd8547'), glow: g }], .4);
    design('frank', .150, .034, .034, [{ g: new THREE.CapsuleGeometry(.016, .085, 2, 7).rotateZ(PI / 2).translate(-.015, .017, 0), c: warmOf('#98503a'), glow: g }, { g: bx(.06, .006, .006, .07, .014), c: C.woodPale, glow: g }], .4);
    design('niku', .090, .052, .090, [{ g: blob(.090, .062, .090, 9, 5), c: C.gofun, glow: .12 }, { g: blob(.024, .014, .024, 5, 3).translate(0, .052, 0), c: C.washi, glow: .1 }], .4);
    const Z = j => z + .165 - j * .098, X = (i, n) => x - w / 2 + .03 + (w - .06) * (i + .5) / n;
    for (let j = 0; j < 4; j++) { for (let i = 0; i < 2; i++) put('koro', X(i, 4), rack[0] + .008, Z(j)); for (let i = 0; i < 1; i++) put('frank', X(1, 2) - .005, rack[0] + .008, Z(j) - .02), put('frank', X(1, 2) + .002, rack[0] + .008, Z(j) + .025); }
    for (let j = 0; j < 4; j++) { for (let i = 0; i < 3; i++) put('kara', X(i, 6), rack[1] + .008, Z(j) + (i % 2) * .02, i + j); for (let i = 0; i < 2; i++) put('niku', X(2 + i, 4), rack[1] + .008, Z(j)); }
    for (const [px, pz, pw, r] of [[x, z + d / 2, w, 0], [x + w / 2, z, d, PI / 2], [x - w / 2, z, d, PI / 2]]) veil(panel(px, y + .29, pz, pw, .46, glass, r));
    panel(x, y + h + .085, z + .02, .40, .125, art(.40, .125, (c, W, H) => { c.fillStyle = '#2a211d'; c.fillRect(0, 0, W, H); c.fillStyle = '#ffbf6a'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 ${H * .58}px ${GOTHIC}`; c.fillText('あつあつ', W / 2, H * .54); }, { px: 128, glow: .85 }), 0, world, .02); box(x, y + h + .085, z + .008, .42, .145, .018, fr, world, .7);
  }
  // ---- oden, on the return
  const oden = { x: 1.39, z: -1.80 };
  {
    const { x, z } = oden, w = .30, d = .66, y = TOP, st = toon(C.steel, 0, 'metal');
    for (const s of [-1, 1]) { box(x + s * (w / 2), y + .036, z, .018, .072, d + .018, st, world, .7); box(x, y + .036, z + s * d / 2, w, .072, .018, st, world, .7); }
    box(x, y + .046, z, w - .01, .012, d - .01, toon(warmOf('#c08a48'), .22), world, .2);
    box(x, y + .060, z, .010, .026, d, st, world, .4); for (const s of [-.5, .5]) box(x, y + .060, z + s * d / 3, w, .026, .010, st, world, .4);
    const gl = .14;
    design('daikon', .070, .034, .070, [{ g: band(.036, .036, 0, .030, 12), c: warmOf('#d8bf8a'), glow: gl }, { g: cap(.036, .030, 12), c: warmOf('#eadcb4'), glow: gl }], .5);
    design('tamago', .052, .038, .060, [{ g: blob(.052, .040, .064, 8, 5), c: warmOf('#b5854f'), glow: gl }], .5);
    design('konnyaku', .066, .028, .066, [{ g: extrude([[-.034, -.03], [.034, -.03], [0, .034]], .026).rotateX(-PI / 2).translate(0, .013, 0), c: warmOf('#77706a') }], .5);
    design('chikuwa', .100, .032, .032, [{ g: band(.017, .017, -.05, .05, 8).rotateZ(PI / 2).translate(0, .017, 0), c: warmOf('#d3a767'), glow: gl }, { g: band(.0175, .0175, -.022, .022, 8).rotateZ(PI / 2).translate(0, .017, 0), c: warmOf('#a87445'), glow: gl }], .4);
    design('konbu', .044, .026, .030, [{ g: blob(.046, .030, .028, 6, 4), c: '#26382a' }], .4); design('ganmo', .062, .030, .062, [{ g: blob(.064, .036, .064, 8, 4), c: warmOf('#a5743f'), glow: gl }], .4);
    const cell = (i, j) => [x + (i - .5) * (w / 2), z + (j - 1) * d / 3], Y = y + .050;
    const lay = (n, i, j, ps) => ps.forEach(([a, b, r = 0]) => { const [cx, cz] = cell(i, j); put(n, cx + a, Y, cz + b, r); });
    lay('daikon', 0, 0, [[-.031, -.060], [.031, -.045], [-.028, .022], [.034, .036]]); lay('tamago', 1, 0, [[-.034, -.06], [.03, -.055, .4], [-.03, .010, .2], [.034, .018], [0, .070, 1.2]]);
    lay('chikuwa', 0, 1, [[0, -.066, .1], [0, -.026, -.05], [0, .016, .08], [0, .060, 0]]); lay('konnyaku', 1, 1, [[-.030, -.045], [.034, -.030, 1], [-.022, .040, 2.1], [.036, .052, .3]]);
    lay('ganmo', 0, 2, [[-.030, -.050], [.034, -.032], [0, .036]]); lay('konbu', 1, 2, [[-.035, -.06], [.020, -.05, .6], [-.03, -.005, .3], [.03, .008], [-.02, .05, 1], [.036, .058, .2]]);
    pipe([[x + .06, Y + .02, z + .20], [x + .10, Y + .26, z + .30]], .006, C.steel, world, .02, .3);
    const plate = cbox(1.265, y + .115, -1.375, .018, .20, .12, toon(C.woodPale, 0, 'wood'), world, .8, .004); panel(1.2545, y + .115, -1.375, .105, .185, art(.105, .185, (c, W, H) => { c.fillStyle = C.gofun; c.fillRect(0, 0, W, H); vtext(c, 'おでん', W * .5, H * .06, H * .27, C.shu, MINCHO, 900); }, { px: 96 }), -PI / 2, world, .02);
    panel(1.2755, y + .115, -1.375, .105, .185, toon(C.gofun), PI / 2, world, .1);
    for (const [dz, c] of [[0, C.gofun], [.085, C.gofun]]) for (let i = 0; i < 3; i++) mesh(new THREE.CylinderGeometry(.040, .030, .036, 10), toon(i % 2 ? '#cfc3a2' : c), 1.47, y + .018 + i * .024, -1.35 - dz + .03, world, .35);
  }
  // ---- self-service coffee, facing the aisle
  {
    const g = group(1.40, -2.43, -PI / 2, TOP), dk = toon(warmOf('#33434f')); cbox(0, .24, -.02, .33, .48, .30, dk, g, 1, .018); box(0, .025, .15, .27, .05, .13, dk, g, .8); box(0, .054, .15, .24, .010, .11, toon(C.steel, 0, 'metal'), g, .4);
    cbox(0, .355, .135, .27, .19, .05, warmOf('#4a5d68'), g, .7, .012); box(0, .245, .150, .10, .035, .06, C.steel, g, .5);
    panel(0, .395, .1615, .21, .075, art(.21, .075, (c, W, H) => { c.fillStyle = '#1d1613'; c.fillRect(0, 0, W, H); c.fillStyle = '#ffd9a0'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 ${H * .62}px ${GOTHIC}`; c.fillText('珈琲', W / 2, H * .55); }, { px: 90, glow: .8 }), 0, g, .1);
    for (const s of [-1, 0, 1]) { const b = mesh(new THREE.CylinderGeometry(.013, .013, .008, 10), s ? C.gofun : lightMaterial('#ffb65a', 1.3), s * .06, .315, .163, g, .2); b.rotation.x = PI / 2; }
    mesh(new THREE.CylinderGeometry(.036, .028, .090, 12), C.gofun, 0, .104, .155, g, .6); mesh(new THREE.CylinderGeometry(.0335, .0315, .034, 12), C.cha, 0, .108, .155, g, .1);
    cyl(-.06, .53, -.05, .075, .10, toon(warmOf('#5b4334')), g, 14, .6); cyl(-.06, .585, -.05, .08, .014, dk, g, 14, .6);
  }
  // ---- the staff side, under the window
  {
    const xa = 2.37, xb = 2.755, za = -2.86, zb = -1.52, x = (xa + xb) / 2, zm = (za + zb) / 2; claim('back bench', xa, xb, za, zb);
    box(x, F + .045, zm, xb - xa - .05, .09, zb - za - .04, C.kick, world, .3); box(x, .91, zm, xb - xa, .86, zb - za, toon(warmOf('#8b9c90')), world, .8);
    for (let i = 0; i < 3; i++) { const z = za + (zb - za) * (i + .5) / 3; box(xa - .008, .90, z, .016, .78, (zb - za) / 3 - .025, toon(warmOf('#a9b6a8')), world, .5); box(xa - .024, 1.20, z, .014, .014, .16, C.steel, world, .3); }
    cbox(x, 1.367, zm, xb - xa + .03, .050, zb - za + .03, toon(C.wood, 0, 'wood'), world, .8, .01); const y = 1.392;
    const mw = group(x + .01, -1.78, -PI / 2, y); cbox(0, .15, 0, .44, .28, .32, warmOf('#71848c'), mw, .9, .014); box(0, .008, 0, .38, .016, .26, C.kick, mw, .2); box(-.055, .155, .163, .27, .20, .006, '#1c262e', mw, .5); box(.155, .155, .165, .075, .20, .006, '#3c4c55', mw, .4); box(.155, .225, .170, .055, .026, .004, toon('#9fd8b8', .8), mw, .1);
    for (let i = 0; i < 9; i++) box(-.12 + i * .03, .17, -.162, .010, .11, .004, '#3c4c55', mw, .1);
    // warm tea urn, paper bags, and a little green for company
    const uz = -2.24; cyl(x, y + .15, uz, .095, .26, toon(warmOf('#c9b080'), 0, 'metal'), world, 16, .8); cyl(x, y + .29, uz, .082, .025, C.cha, world, 16, .6); cyl(x, y + .31, uz, .016, .022, C.cha, world, 8, .5); cyl(x, y + .012, uz, .10, .024, '#33302f', world, 16, .6); rod([x - .09, y + .075, uz], [x - .135, y + .075, uz], .010, C.steel);
    for (let i = 0; i < 6; i++) box(x + .02, y + .010 + i * .013, -2.53, .22, .010, .16 - (i % 2) * .006, toon(warmOf(i % 2 ? '#b89c74' : '#cbb188')), world, .3);
    cyl(x + .02, y + .045, -2.755, .046, .09, C.beni, world, 12, .7); const lf = new THREE.SphereGeometry(.5, 6, 4); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = .02 + i * .0045, m = mesh(lf, i % 3 ? '#4f7a4a' : '#7f9350', x + .02 + Math.cos(a) * r, y + .135 + (9 - i) * .013, -2.755 + Math.sin(a) * r, world, .35); m.scale.set(.030, .085, .016); m.rotation.set(Math.sin(a) * .7, 0, -Math.cos(a) * .7); }
    pipe([[xb - .012, y + .05, -1.78], [xb + .012, y + .05, -1.78], [xb + .012, y - .06, -1.78], [xb + .012, y - .06, -2.30], [xb + .012, .62, -2.30]], .006, C.kick, world, .03, .2); pipe([[x + .09, y + .03, uz], [xb + .012, y + .03, uz], [xb + .012, y - .06, uz]], .006, C.kick, world, .02, .2);
  }

  // ================================================================ the back wall
  const wallc = toon(warmOf('#d8b67c'), 0, 'in_wall');
  box((X0 + X1) / 2, (F + CEIL) / 2, Z0 - .020, X1 - X0, CEIL - F, .04, wallc, world, .3); box(X0 - .020, (F + CEIL) / 2, (Z0 + Z1) / 2, .04, CEIL - F, Z1 - Z0, wallc, world, .3); box(X1 + .003, (F + CEIL) / 2, (Z0 - 3.735) / 2, .012, CEIL - F, -3.735 - Z0, wallc, world, .3);
  // a dark strip behind the head of each wall: a clean shadow line under the roof, no light leaking out
  box((X0 + X1) / 2, 3.70, Z0 - .078, X1 - X0 + .10, .24, .02, C.kick, world, .2); box(X0 - .078, 3.70, (Z0 + Z1) / 2, .02, .24, Z1 - Z0 + .10, C.kick, world, .2); box(X1 + .060, 3.70, (Z0 + Z1) / 2, .02, .24, Z1 - Z0 + .10, C.kick, world, .2);
  for (const [a, b] of [[.26, 1.40], [2.56, X1]]) box((a + b) / 2, F + .055, Z0 + .008, b - a, .11, .016, C.cha, world, .4);
  // 木洩れ日 — a long painted frieze over the refrigerators: slanting light, cedars standing in mist
  {
    const w = 4.95, h = .80; panel(-2.20, 3.325, Z0 + .012, w, h, art(w, h, (c, W, H) => {
      const T = warmOf, u = H / 178; let s = 4177, g; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
      const veilOf = (y0, y1, f, a0, a1) => { const q = rgb(T(f)).map(v => Math.round(255 * srgb(v))); g = c.createLinearGradient(0, H * y0, 0, H * y1); g.addColorStop(0, `rgba(${q},${a0})`); g.addColorStop(1, `rgba(${q},${a1})`); c.fillStyle = g; c.fillRect(0, H * y0, W, H * (y1 - y0)); };
      g = c.createLinearGradient(0, 0, 0, H); for (const [o, f] of [[0, '#3f6a75'], [.22, '#86a69d'], [.55, '#d6cda2'], [1, '#e8d7a4']]) g.addColorStop(o, T(f)); c.fillStyle = g; c.fillRect(0, 0, W, H);
      const ridge = (y, amp, f, ph, col) => { c.fillStyle = T(col); c.beginPath(); c.moveTo(0, H); for (let i = 0; i <= 120; i++) { const x = i / 120; c.lineTo(x * W, H * (y - amp * (.6 * Math.sin(x * f + ph) + .3 * Math.sin(x * f * 2.3 + ph * 2) + .1 * Math.sin(x * f * 6.1)))); } c.lineTo(W, H); c.fill(); };
      // a cedar: narrow, ragged, leaning a little, darker on one side
      const cedar = (x, base, th, tw, col, dk) => { const L = [], Q = [], n = Math.max(7, Math.round(th / (7 * u))); for (let i = 1; i <= n; i++) { const t = i / n, ww = tw * .5 * Math.pow(t, .72) * (.72 + .5 * R()), y = base - th * (1 - t * .93); L.push([x - ww, y], [x - ww * .45, y - th * .012]); Q.push([x + ww * (.8 + .4 * R()), y], [x + ww * .45, y - th * .012]); }
        poly(c, T(col), [[x, base - th], ...L, [x - tw * .05, base], [x + tw * .05, base], ...Q.reverse()]); if (dk) poly(c, T(dk), [[x, base - th], [x + tw * .02, base], ...Q]); };
      const grove = (x0, x1, n, base, th, tw, col, dk) => { for (let i = 0; i < n; i++) { const t = (i + .15 + .7 * R()) / n, m = .72 + .28 * Math.sin(PI * t); cedar(W * (x0 + (x1 - x0) * t), H * (base + .02 * R()), H * th * m * (.8 + .35 * R()), H * tw * (.85 + .3 * R()), col, dk); } };
      ridge(.52, .12, 6.5, .8, '#a9bda4'); grove(.02, .30, 26, .60, .20, .085, '#9bb3a0'); grove(.40, .72, 24, .56, .17, .08, '#9bb3a0'); grove(.80, 1, 16, .58, .20, .085, '#9bb3a0'); veilOf(.42, .74, '#dfd2a4', 0, .88);
      ridge(.76, .07, 8, 2.4, '#7e9f95'); grove(.10, .27, 15, .80, .34, .13, '#6f958d', '#628a85'); grove(.52, .64, 10, .78, .30, .12, '#6f958d', '#628a85'); grove(.86, .99, 11, .80, .34, .13, '#6f958d', '#628a85'); veilOf(.62, .92, '#e2d3a2', 0, .80);
      // the light falls all one way, like rain
      for (const [x, ww, o] of [[.05, .022, .30], [.085, .008, .22], [.20, .030, .34], [.245, .010, .22], [.36, .036, .36], [.415, .012, .26], [.47, .024, .32], [.60, .032, .34], [.645, .010, .22], [.73, .026, .34], [.88, .030, .30], [.925, .010, .22]]) { const q = c.createLinearGradient(0, 0, 0, H); q.addColorStop(0, 'rgba(255,240,190,0)'); q.addColorStop(.25, `rgba(255,240,190,${o})`); q.addColorStop(1, `rgba(255,240,190,${o * .5})`); poly(c, q, [[W * x + H * .55, 0], [W * (x + ww * .7) + H * .55, 0], [W * (x + ww), H], [W * x, H]]); }
      ridge(.93, .045, 9, 4.1, '#3c6166'); grove(-.01, .115, 9, .98, .72, .20, '#2f5560', '#264854'); grove(.285, .345, 5, .97, .58, .18, '#2f5560', '#264854'); grove(.665, .745, 6, .98, .74, .20, '#2f5560', '#264854'); grove(.965, 1.02, 4, .98, .70, .20, '#2f5560', '#264854');
      // two maples already turned
      for (const [mx, my, r] of [[.375, .80, 15], [.392, .85, 11], [.640, .83, 13], [.785, .82, 12], [.772, .87, 9]]) for (let i = 0; i < 26; i++) { const a = R() * TAU, q = Math.sqrt(R()) * r * u; maple(c, W * mx + Math.cos(a) * q * 1.25, H * my + Math.sin(a) * q * .8, 3.4 * u, T(i % 4 ? '#b5523a' : '#d08a4c'), a); }
      c.strokeStyle = T('#2f5560'); c.lineWidth = 1.3 * u; c.lineCap = 'round'; for (const [bx0, by, r] of [[.455, .20, 5], [.470, .26, 4], [.480, .17, 3.4]]) { c.beginPath(); c.arc(W * bx0 - r * u, H * by, r * u, PI * 1.15, PI * 1.85); c.stroke(); c.beginPath(); c.arc(W * bx0 + r * .75 * u, H * by, r * u, PI * 1.15, PI * 1.85); c.stroke(); }
      // title slip and seal
      c.fillStyle = C.gofun; c.fillRect(W * .905, H * .10, 27 * u, 92 * u); vtext(c, '木洩れ日', W * .905 + 13.5 * u, H * .10 + 4 * u, 19 * u, C.sumi, MINCHO, 900); c.fillStyle = C.shu; c.fillRect(W * .905 + 7 * u, H * .10 + 97 * u, 13 * u, 13 * u);
    }, { px: 1100 }), 0, world, .3);
    box(-2.20, 2.915, Z0 + .014, w + .04, .026, .028, C.wood, world, .5); box(.29, 3.325, Z0 + .014, .026, h + .02, .028, C.wood, world, .5);
  }
  // ---- parcels waiting to be collected
  {
    const xa = .42, xb = 1.20, x = (xa + xb) / 2, z = -4.57, w = toon(C.wood, 0, 'wood'); claim('parcel shelf', xa, xb, Z0, -4.40);
    for (const xx of [xa + .012, xb - .012]) for (const zz of [Z0 + .02, -4.42]) box(xx, 1.30, zz, .024, 1.82, .024, w, world, .6);
    const parcel = (px, y, pw, ph, pd, c, strap) => { box(px, y + ph / 2, z + .0, pw, ph, pd, toon(c), world, .8); if (strap === 1) { box(px, y + ph / 2, z, .012, ph + .004, pd + .004, C.cha, world, .1); } else if (strap === 2) box(px, y + ph / 2, z, .045, ph + .003, pd + .003, warmOf('#d0ba93'), world, .1); panel(px + pw * .22, y + ph * .60, z + pd / 2 + .004, pw * .34, ph * .30, C.gofun, 0, world, .2); };
    const kr = ['#a98a64', '#b8986f', '#967855'].map(warmOf);
    [.52, .97, 1.42, 1.84].forEach(y => box(x, y - .012, z, xb - xa, .022, .33, w, world, .6)); box(x, 2.20, z, xb - xa, .022, .33, w, world, .6);
    parcel(.66, .52, .38, .30, .28, kr[0], 2); parcel(1.02, .52, .25, .20, .24, kr[1], 1); parcel(1.02, .72, .20, .12, .20, kr[2], 0);
    parcel(.60, .97, .26, .20, .26, kr[2], 1); parcel(.60, 1.17, .22, .11, .20, kr[1], 0); parcel(.97, .97, .38, .24, .28, kr[1], 2);
    parcel(1.05, 1.42, .22, .28, .22, kr[0], 1); parcel(.98, 1.84, .34, .17, .26, kr[2], 1);
    // one gift tied in a furoshiki cloth
    const f = toon(C.plum); cbox(.62, 1.50, z, .27, .16, .22, f, world, .9, .035); { const t = mesh(new THREE.ConeGeometry(.17, .07, 4), f, .62, 1.605, z, world, .5); t.rotation.y = PI / 4; t.scale.set(1, 1, .82); } for (const s of [-1, 1]) { const e = mesh(blob(.115, .050, .040, 7, 4), f, .62 + s * .058, 1.625, z + .012, world, .8); e.rotation.z = s * .55; } mesh(new THREE.SphereGeometry(.024, 8, 6), f, .62, 1.642, z + .018, world, .7);
    cbox(.60, 1.90, z + .01, .26, .12, .22, toon(C.waka), world, .8, .01); // a tin of tea sweets
    cbox(x, 2.33, Z0 + .03, .66, .19, .022, C.ai, world, .8, .006); panel(x, 2.33, Z0 + .0425, .62, .155, art(.62, .155, (c, W, H) => { c.fillStyle = C.ai; c.fillRect(0, 0, W, H); c.fillStyle = C.gofun; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 ${H * .58}px ${GOTHIC}`; c.fillText('お荷物受付', W / 2, H * .54); }, { px: 150 }), 0, world, .02);
  }
  // ---- the staff door: indigo noren, and a sliver of the back room behind it
  {
    const xa = 1.44, xb = 2.52, x = (xa + xb) / 2, y1 = 2.62, w = toon(warmOf('#8a6a4c'), 0, 'in_grain'); claim('staff door', xa, xb, Z0, Z0 + .06);
    panel(x, (F + y1) / 2, Z0 + .006, xb - xa, y1 - F, art(xb - xa, y1 - F, (c, W, H) => {
      const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0d1420'); g.addColorStop(.6, '#1c2734'); g.addColorStop(1, '#2d3036'); c.fillStyle = g; c.fillRect(0, 0, W, H);
      poly(c, '#4c4436', [[W * .14, H], [W * .32, H * .80], [W * .78, H * .80], [W * .94, H]]); c.fillStyle = '#5d4a33'; c.fillRect(W * .40, H * .60, W * .34, H * .20); c.fillStyle = '#6d5a40'; c.fillRect(W * .44, H * .48, W * .22, H * .12); c.fillStyle = '#28323e'; for (const y of [.30, .45]) c.fillRect(W * .30, H * y, W * .50, H * .014);
      c.fillStyle = '#8a6a34'; c.fillRect(W * .52, H * .60, W * .03, H * .20);
    }, { px: 160 }), 0, world, .1);
    for (const xx of [xa - .03, xb + .03]) box(xx, (F + y1) / 2, Z0 + .03, .07, y1 - F, .07, w, world, .9); box(x, y1 + .035, Z0 + .035, xb - xa + .20, .08, .085, w, world, .9);
    const rodY = 2.50, rz = Z0 + .085; const b = cyl(x, rodY, rz, .014, xb - xa - .02, C.woodPale, world, 8, .6); b.rotation.z = PI / 2;
    [...'こもれび'].forEach((ch, i) => {
      const pw = (xb - xa - .06) / 4, ph = 1.02, gx = xa + .03 + pw * (i + .5), g = new THREE.PlaneGeometry(pw - .012, ph, 6, 4), p = g.attributes.position;
      for (let j = 0; j < p.count; j++) { const u = p.getX(j) / pw, v = .5 - p.getY(j) / ph; p.setZ(j, .020 * v * Math.sin(u * 5.2 + i * 1.9) + .012 * v); } g.computeVertexNormals();
      const a = art(pw, ph, (c, W, H) => { const q = c.createLinearGradient(0, 0, 0, H); q.addColorStop(0, warmOf('#1f3f63')); q.addColorStop(1, warmOf('#325f86')); c.fillStyle = q; c.fillRect(0, 0, W, H); c.fillStyle = C.gofun; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `900 ${W * .80}px ${MINCHO}`; c.fillText(ch, W / 2, H * .47); c.fillRect(0, H * .955, W, H * .010); }, { px: 190 });
      mesh(g, a, gx, rodY - ph / 2 + .012, rz + .012, world, .8);
      for (const s of [-1, 1]) box(gx + s * pw * .30, rodY + .005, rz, .040, .045, .034, warmOf('#1f3f63'), world, .3);
    });
    // clock over the parcels
    const cx = .81, cy = 2.96, cz = Z0 + .03, ring = cyl(cx, cy, cz, .215, .05, C.cha, world, 32, 1); ring.rotation.x = PI / 2;
    panel(cx, cy, cz + .0265, .39, .39, art(1, 1, (c, W) => { const q = W / 2; c.clearRect(0, 0, W, W); disc(c, q, q, q * .99, C.gofun); c.fillStyle = C.sumi; for (let i = 0; i < 12; i++) { c.save(); c.translate(q, q); c.rotate(i * PI / 6); c.fillRect(-q * (i % 3 ? .018 : .035), -q * .90, q * (i % 3 ? .036 : .07), q * (i % 3 ? .10 : .17)); c.restore(); } c.lineCap = 'round'; c.strokeStyle = C.sumi; c.lineWidth = q * .075; const hand = (a, l) => { c.beginPath(); c.moveTo(q, q); c.lineTo(q + Math.sin(a) * l * q, q - Math.cos(a) * l * q); c.stroke(); }; hand(PI * (9 + 42 / 60) / 6, .46); c.lineWidth = q * .05; hand(PI * 42 / 30, .74); disc(c, q, q, q * .07, C.shu); }, { px: 128, transparent: true }), 0, world, .02);
    // fire extinguisher: one honest spot of vermilion
    const ex = 2.665, ez = Z0 + .085; cyl(ex, .62, ez, .058, .38, C.shu, world, 14, .8); mesh(new THREE.SphereGeometry(.058, 12, 6), C.shu, ex, .81, ez, world, .4); cyl(ex, .885, ez, .018, .05, C.kick, world, 8, .5); box(ex, .915, ez + .02, .024, .018, .10, C.kick, world, .4); panel(ex, .64, ez + .0595, .06, .11, C.gofun, 0, world, .1); box(ex, F + .02, ez, .15, .04, .13, C.kick, world, .4);
  }

  // ================================================================ ceiling
  // Seen only from below: from above every part of it faces away, so the opened roof shows the whole shop.
  {
    const down = (x, z, w, d, m, y = CEIL) => { const p = mesh(new THREE.PlaneGeometry(w, d), m, x, y, z, world, 2.02); p.rotation.x = PI / 2; p.castShadow = false; return p; };
    down((X0 + X1) / 2, (Z0 + Z1) / 2, X1 - X0, Z1 - Z0, toon('#a9b0a4', 0, 'in_ceiling'));
    const tube = lightMaterial('#fff0d2', 1.42), rim = toon('#c9c3ab');
    for (const z of [-3.62, -1.92, -.26]) for (const x of [-3.70, -1.92, -.14, 1.64]) { down(x, z, 1.60, .25, rim, CEIL - .006); down(x, z, 1.54, .17, tube, CEIL - .012); }
    // air-conditioning cassette
    down(-1.03, -2.77, .84, .84, art(1, 1, (c, W) => { c.fillStyle = '#b9b7a4'; c.fillRect(0, 0, W, W); c.fillStyle = '#59686b'; for (let i = 0; i < 4; i++) { c.save(); c.translate(W / 2, W / 2); c.rotate(i * PI / 2); c.fillRect(-W * .34, -W * .45, W * .68, W * .055); c.restore(); } c.strokeStyle = '#7d8683'; c.lineWidth = W * .012; c.strokeRect(W * .20, W * .20, W * .60, W * .60); for (let i = 1; i < 12; i++) { c.beginPath(); c.moveTo(W * (.2 + i * .05), W * .2); c.lineTo(W * (.2 + i * .05), W * .8); c.stroke(); } }, { px: 128 }), CEIL - .010);
  }

  // ================================================================ floor
  {
    const W0 = X1 - X0, D0 = Z1 - Z0, cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2;
    groundPanel(cx, .3895, cz, W0, D0, art(W0, D0, (c, W, H) => {
      const sx = x => (x - X0) / W0 * W, sz = z => (z - Z0) / D0 * H; c.globalAlpha = .58; c.fillStyle = floorOf('#eedfba'); c.fillRect(0, 0, W, H); c.globalAlpha = 1;
      const soft = (x0, x1, z0, z1, spread, a, rgb) => { const n = 14; for (let i = 0; i < n; i++) { const s = spread * (i + .5) / n; c.fillStyle = `rgba(${rgb},${a / n * (1.9 - 1.8 * i / n)})`; c.beginPath(); c.roundRect(sx(x0 - s), sz(z0 - s), sx(x1 + s) - sx(x0 - s), sz(z1 + s) - sz(z0 - s), s / W0 * W); c.fill(); } };
      // light pools under each run of tubes, then ink gathering round everything that stands
      for (const z of [-3.62, -1.92, -.26]) soft(-4.3, 2.3, z - .05, z + .05, .42, .55, '255,250,232');
      for (const f of fixtures) if (f.name !== 'staff door') soft(f.x0, f.x1, f.z0, f.z1, .30, .95, '44,40,50');
      soft(X0 - .3, X1 + .3, Z0 - .3, Z0, .30, .6, '44,40,50');
    }, { px: 640, transparent: true }), 0, world, .02);
    // cold light spilling from the glass doors
    groundPanel(-2.21, .3905, -3.66, 4.86, .98, art(1, .4, (c, W, H) => { const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(176,214,222,.80)'); g.addColorStop(.35, 'rgba(170,208,216,.42)'); g.addColorStop(1, 'rgba(170,208,216,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); }, { px: 64, transparent: true, surf: cool }), 0, world, .02);
    // door mat
    const mat = art(1.42, .60, (c, W, H) => { c.fillStyle = '#21383f'; c.fillRect(0, 0, W, H); c.fillStyle = '#2f4d52'; for (let i = 0; i < 30; i++) c.fillRect(0, H * i / 30, W, H / 66); c.strokeStyle = '#16262d'; c.lineWidth = H * .07; c.strokeRect(0, 0, W, H); }, { px: 160 });
    box(.74, F + .006, .30, 1.44, .012, .62, '#1b2f36', world, .6); groundPanel(.74, F + .0128, .30, 1.42, .60, mat, 0, world, .02); claim('mat', .02, 1.46, 0, .6);
  }
  // ---- shopping baskets by the door
  {
    const x = 2.40, z = .24, b = toon(C.waka); claim('baskets', x - .24, x + .24, z - .17, z + .17);
    box(x, F + .025, z, .46, .05, .34, C.kick, world, .7);
    const w0 = .36, w1 = .43, d0 = .25, d1 = .31;
    for (let i = 0; i < 5; i++) {
      const y = F + .06 + i * .058, h = .20, rim = y + h;
      for (const s of [-1, 1]) { box(x, rim, z + s * d1 / 2, w1 + .02, .022, .016, b, world, .5); box(x + s * w1 / 2, rim, z, .016, .022, d1 + .02, b, world, .5); }
      if (i === 0) for (const s of [-1, 1]) { box(x, y + .11, z + s * (d0 + d1) / 4, (w0 + w1) / 2, .20, .010, C.matsu, world, .4); box(x + s * (w0 + w1) / 4, y + .11, z, .010, .20, (d0 + d1) / 2, C.matsu, world, .4); }
      if (i === 4) { box(x, y + .06, z, w0, .012, d0, C.matsu, world, .3); for (const s of [-1, 1]) pipe([[x - w1 / 2, rim, z + s * .012], [x - w1 / 2 + .02, rim + .11, z + s * .05], [x + w1 / 2 - .02, rim + .11, z + s * .05], [x + w1 / 2, rim, z + s * .012]], .007, C.steel, world, .05, .4); }
    }
  }
  // ---- small signs at the front
  {
    const g = art(.50, .20, (c, W, H) => { c.fillStyle = C.matsu; c.fillRect(0, 0, W, H); c.strokeStyle = C.gofun; c.lineWidth = H * .03; c.strokeRect(H * .09, H * .09, W - H * .18, H * .82); c.fillStyle = C.gofun; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `900 ${H * .52}px ${MINCHO}`; c.fillText('営業中', W / 2, H * .53); }, { px: 160 });
    const y = 2.78, z = .665; box(2.34, y, z, .52, .22, .016, C.wood, world, .8); panel(2.34, y, z + .0095, .50, .20, g, 0, world, .02); for (const s of [-1, 1]) rod([2.34 + s * .20, y + .11, z], [2.34 + s * .20, 3.385, z + .018], .004, C.steel, world, .3);
  }
  // ================================================================ print the goods
  let count = 0, tris = 0;
  instances(new THREE.BoxGeometry(1, 1, 1), tags, { ink: .15, shadow: false });
  // Every packet, bottle and bun is pressed into one mesh; each keeps its own id, so each keeps its own outline.
  {
    const list = [...goods.values()], NAMES = [['position', 3], ['normal', 3], ['color', 3], ['aData', 4], ['aAtlas', 2]];
    count = list.reduce((n, d) => n + d.list.length, 0); const total = list.reduce((n, d) => n + d.list.length * d.geo.attributes.position.count, 0); tris = total / 3;
    const out = Object.fromEntries(NAMES.map(([n, size]) => [n, new Float32Array(total * size)])), o = new THREE.Object3D(), v = new THREE.Vector3(); o.rotation.order = 'YXZ'; let at0 = 0, id = 0;
    for (const d of list) {
      const A = Object.fromEntries(NAMES.map(([n]) => [n, d.geo.attributes[n].array])), n = d.geo.attributes.position.count;
      for (const [x, y, z, ry, shade, rx, sc] of d.list) {
        o.position.set(x, y, z); o.rotation.set(rx, ry, 0); o.scale.setScalar(sc); o.updateMatrix(); id = (id + .61803398875) % 1;
        out.aData.set(A.aData, at0 * 4); out.aAtlas.set(A.aAtlas, at0 * 2);
        for (let i = 0; i < n; i++) {
          const q = (at0 + i) * 3; v.fromArray(A.position, i * 3).applyMatrix4(o.matrix).toArray(out.position, q); v.fromArray(A.normal, i * 3).applyQuaternion(o.quaternion).toArray(out.normal, q);
          for (let j = 0; j < 3; j++) out.color[q + j] = A.color[i * 3 + j] * shade; out.aData[(at0 + i) * 4 + 3] = id;
        }
        at0 += n;
      }
      d.geo.dispose();
    }
    const g = new THREE.BufferGeometry(); for (const [n, size] of NAMES) g.setAttribute(n, new THREE.BufferAttribute(out[n], size));
    const m = new THREE.Mesh(g, inkMaterial); m.castShadow = false; m.receiveShadow = false; m.userData.final = true; world.add(m);
  }
  return { fixtures, count, tris, steam: { x: oden.x, y: TOP + .10, z: oden.z } };
}
