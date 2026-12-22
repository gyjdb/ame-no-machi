// The town beyond: tatebanko flats — layers of cut and printed paper standing in the rain.
//
// Everything here is backdrop, at the very end of the depth range, so it can never cover the shop.
// Nothing is worked out per pixel: every cut shape carries its flat colour in its corners. A flat is
// *overprinted*: indigo multiplied onto the mist behind it, so where the ink runs out (at its feet, or
// folded away) it is exactly the mist again. Moonlight is a second, paler block laid on top.
// Flats are printed near to far, each hiding what stands behind it; then the drifts of mist, far to near.
import * as THREE from 'three';
import { NOISE_LOOKUP } from './kit.js';

const TAU = Math.PI * 2, { sin, cos, abs, max, min, PI, hypot } = Math;

export function buildTown(k, scene) {
  const { veil, GLSL_NOISE, uniforms } = k;
  let seed = 40187; const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const range = (a, b) => a + (b - a) * rand(), pick = a => a[Math.floor(rand() * a.length)];

  // uFace: unit vector (x,z) from the set toward the viewer. uTilt: degrees the view looks down.
  // uWarm: how much of the shop's light falls on the mist beyond it. uBlock: height of the block being printed, in pixels.
  const U = { uTime: uniforms.uTime, uBlock: { value: 900 }, uFace: { value: new THREE.Vector2(.475, .88) }, uTilt: { value: 20.5 }, uWarm: { value: 0 } };

  // ---------------------------------------------------------------- the sheet everything is printed on
  // Graded on the page, not in the world: whatever the angle, the picture keeps its dark
  // ichimonji band above, its breath of pale mist behind the roofs, and its deep foot.
  const PAGE = /* glsl */`
uniform float uTime,uTilt,uWarm;uniform vec2 uFace;
float ringNoise(float a,float n,float y){float x=a/6.2831853*n;float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(vnoise(vec2(mod(i,n)*7.13,y)),vnoise(vec2(mod(i+1.,n)*7.13,y)),f);}
vec3 mist(vec2 p){
 vec3 deep=vec3(.0026,.0100,.0350),sea=vec3(.0105,.0400,.0980),haze=vec3(.0440,.1420,.2260),sky=vec3(.0112,.0480,.1260);
 float steep=smoothstep(30.,58.,uTilt),a=atan(-uFace.x,-uFace.y)-p.x*.42+6.2831853;
 // The moon is somewhere behind the cloud: its side of the sky is wiped thinner.
 float moon=pow(.5+.5*cos(a+.7854),1.5)*(1.-steep),near=mod(a+.7854+3.1416,6.2832)-3.1416;
 vec3 c=mix(haze*(.86+.14*cos(p.x*1.5+.7)),sky,smoothstep(.36,.84,p.y));
 c+=vec3(.044,.112,.172)*moon*smoothstep(.10,.62,p.y);
 c+=vec3(.060,.105,.120)*exp(-near*near*14.-(p.y-.74)*(p.y-.74)*11.)*(1.-steep);
 c=mix(c,sea,smoothstep(.36,-.20,p.y));c=mix(c,deep,smoothstep(-.10,-1.05,p.y));
 c=mix(c,mix(sea,deep,smoothstep(.1,1.1,length(p*vec2(.8,1.)))),steep*.85);
 c+=vec3(.028,.0200,.0040)*uWarm*exp(-p.x*p.x*2.6-(p.y-.04)*(p.y-.04)*7.)*(1.-steep);
 // Atenashi-bokashi: the dark of the sky is wiped on by hand, in broad lobes with a soft lower lip.
 if(p.y>.45){
  float b1=.74+.20*(ringNoise(a,11.,1.)-.5)+.07*(ringNoise(a,31.,4.)-.5),b2=.90+.16*(ringNoise(a+.4,8.,9.)-.5);
  float n=smoothstep(b1-.03,b1+.30,p.y)*.50+smoothstep(b2-.16,b2+.16,p.y)*.80;
  c*=exp(-n*(1.-steep)*(1.-.15*moon)*vec3(1.25,1.12,.86));}
 return c;}
`;

  // How a flat comes to stand on the page. Pop-up fold: flats behind the shop stand, flats that would come
  // between it and the eye lie down, and vanish once they lie flat. The whole ring also rides up as the eye
  // sinks, so the skyline keeps its place. q is [right, up, back] on the card at azimuth az; out come page x, y
  // and distance. Depth tells the order of things, and (for the register in print.js) how far off each of them
  // stands: depth = .99999 + (radius - 24) * 2e-7.
  // As the eye climbs the mist rises, over the feet first, then the roofs, the chimney last: foot() is what is left at height y.
  const LAND = /* glsl */`
uniform float uR,uLift,uFoot;uniform vec2 uMist;
float foot(float y){float rise=12.*smoothstep(30.,48.,uTilt);return smoothstep(uMist.x,uMist.y,y-rise)*(1.-smoothstep(42.,49.5,uTilt));}
vec3 land(vec3 q,float az,out float yy){
 vec2 o=vec2(sin(az),cos(az));float up=1.-smoothstep(-.50,.06,dot(o,uFace)),h=(q.y-uFoot)*step(1e-4,up),th=(1.-up)*1.5708;
 yy=uFoot+cos(th)*h;float r=uR+q.z*up+sin(th)*h;
 vec4 c=projectionMatrix*viewMatrix*vec4(o.x*r-o.y*q.x,yy+uLift,o.y*r+o.x*q.x,1.);
 return up>0.?vec3(c.xy/c.w,c.w):vec3(9.*sign(o.x*uFace.y-o.y*uFace.x),0.,1.);} // laid flat: off the page, without area
vec4 page(vec3 g,float R){return vec4(abs(g.x)>8.?vec2(9.*sign(g.x),0.):g.xy,.99998+(R-24.)*4e-7,1.);}
const vec3 ABSORB=vec3(1.32,1.06,.80),MOONLIGHT=vec3(.031,.098,.190),PALE=vec3(.050,.060,.052),LAMP=vec3(1.28,.72,.28),GLEAM=vec3(1.,.80,.42);`;
  const VERTEX = GLSL_NOISE + PAGE + LAND + `attribute vec2 aA;attribute vec4 aT,aS,aD;varying vec4 vC;`, FLAT_COLOUR = 'varying vec4 vC;void main(){gl_FragColor=vC;}';

  const layers = [];
  const uniformsFor = ({ R, foot, lift, mist }) => { const u = { ...U, uR: { value: R }, uFoot: { value: foot }, uLift: { value: 0 }, uMist: { value: new THREE.Vector2(...mist) } }; layers.push({ u, lift }); return u; };
  const solid = { side: THREE.DoubleSide }, over = { transparent: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
  const flats = []; // everything but the sky: put away when looking straight down
  function raise(geometry, material, order) { const m = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ ...solid, ...material })); m.frustumCulled = false; m.renderOrder = order; m.onBeforeRender = printer => { U.uBlock.value = printer.getRenderTarget()?.height ?? 900; }; flats.push(m); scene.add(veil(m)); return m; }

  raise(new THREE.PlaneGeometry(2, 2), { uniforms: { ...U, uNoise: uniforms.uNoise },
    vertexShader: 'varying vec2 vP;void main(){vP=position.xy;gl_Position=vec4(vP,.9999996,1.);}',
    // Seen from above there is only the sea of mist, crossed by a few flat, round-ended bands (suyari-gasumi).
    fragmentShader: `varying vec2 vP;${NOISE_LOOKUP}${PAGE}
float bands(vec2 p){float y=(p.y+1.)*4.6,r0=floor(y-.5),a=0.,w=fwidth(y)*.8;for(int j=0;j<2;j++){float r=r0+float(j),h=h11(r*3.7+5.);float s=p.x*.62+h*7.+uTime*.0025*(.5+h)+atan(uFace.x,uFace.y)/6.2831853*7.,i=floor(s);
 for(int n=-1;n<=1;n++){vec2 q=h22(vec2(mod(i+float(n),7.)+9.,r*5.1));float d=length(vec2(max(abs(s-i-float(n)-.5-(q.x-.5)*.5)-.15-.45*q.y,0.)*7.4,y-r-.5))-.46;a=max(a,smoothstep(w,-w,d)*smoothstep(-.46,.40,y-r-.5)*step(.42,q.y));}}return a;}
void main(){vec3 c=mist(vP);float steep=smoothstep(50.,66.,uTilt);if(steep>.01)c*=1.+.30*steep*bands(vP);gl_FragColor=vec4(c,1.);}` }, -20);
  flats.pop();

  // ---------------------------------------------------------------- the knife
  const MOON = new THREE.Vector3(-9, 15, 9).normalize();
  /** The shop's light by compass: it leaves through the front and the right side. */
  const shopLight = az => max(0, cos(az)) ** 1.5 + .6 * max(0, sin(az) - .3);
  // A sheet collects cut shapes. A point is [x, y, back]: x to the right as seen from the shop, y up, in metres;
  // back is how far behind the card's own plane it lies. So a house is a true little model, only its depth is pressed flat.
  // Each vertex remembers its card's azimuth, so a card can fold about its foot, and how far behind the ring its house stands.
  // Packed in aA: [top of the piece, azimuth]; aT: [tone, dTone, light, dLight] / 8; aS: [warm, stand, wall, out] / 8; aD: [way, half width].
  const NONE = 7, STILL = [0, 0, 0], ALONG = [1, 0, 0];
  class Sheet {
    constructor(gone = -99) { Object.assign(this, { p: [], a: [], t: [], w: [], d: [], i: [], lamps: [], jobs: [], gone, shop: 0, stand: 0, back: 0, wall: NONE }); this.card(0).set(0, 0); }
    /** Turn to azimuth az: the moon is then at mx to the right, mz in front. */
    card(az) { this.az = az; this.mx = MOON.z * sin(az) - MOON.x * cos(az); this.mz = -MOON.x * sin(az) - MOON.z * cos(az); return this; }
    set(x, y, s = 1, m = 1, top = y) { this.ox = x; this.oy = y; this.s = s; this.m = m; this.top = top; return this; }
    /** How squarely the moon meets a plane facing [right, up, viewer]. */
    moon(n) { return n[0] * this.m * this.mx + n[1] * MOON.y + n[2] * this.mz; }
    /** Which side of an upright thing is lit: -1 left, 1 right. */
    get lit() { return this.mx * this.m < 0 ? -1 : 1; }
    /** Whatever job cuts belongs to a wall facing n: it is left out while that wall is turned from the eye. */
    on(n, job) { this.wall = Math.atan2(n[2], n[0]); job(); this.wall = NONE; }
    add(x, y, z, tone, dTone, light, dLight, warm = 0, out = 0, way = STILL, h = 0) {
      this.p.push(x, y, z); this.a.push(this.top, this.az); this.t.push(tone, dTone, light, dLight); this.w.push(warm, this.stand, this.wall, out); this.d.push(way[0] * this.m, way[1], way[2], h);
    }
    /** dTone, dLight: what a line adds to the plane it lies on. way: the direction it runs in; h: half its width, to one side or the other.
     *  q[3]: how far the point reaches out from its wall. */
    put(q, tone, light = 0, warm = 0, dTone = 0, dLight = 0, way, h) {
      this.add(this.ox + q[0] * this.s * this.m, this.oy + q[1] * this.s, this.back + (q[2] || 0) * this.s, tone, dTone, light, dLight, warm, (q[3] || 0) * this.s, way, h);
    }
    /** tone: how much ink. light: how much moon on it. warm > 0: lit paper; warm < 0: lamplight falling on it. Any of them may be a list, one per corner. */
    poly(pts, tone, light = 0, warm = 0) {
      const n = this.p.length / 3, at = (v, i) => typeof v === 'number' ? v : v[i];
      pts.forEach((q, i) => this.put(q, at(tone, i), at(light, i), at(warm, i)));
      if (pts.length === 4) this.i.push(n, n + 1, n + 2, n, n + 2, n + 3);
      else {
        const span = i => max(...pts.map(q => q[i] || 0)) - min(...pts.map(q => q[i] || 0)), u = span(0) > span(2) ? 0 : 2;
        for (const t of THREE.ShapeUtils.triangulateShape(pts.map(q => new THREE.Vector2(q[u], q[1])), [])) this.i.push(n + t[0], n + t[1], n + t[2]);
      }
      return this;
    }
    rect(x0, y0, x1, y1, tone, light, warm) { return this.poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], tone, light, warm); }
    /** A cut line, w metres wide whatever the scale of the drawing, but never thinner than a pixel or so: there it pales
     *  instead, toward the plane it lies on ([tone, light], bare mist by default). w2: width at its end. */
    line(pts, w, tone, light = 0, on = [0, 0], w2 = w) {
      const N = pts.length - 1, at = i => typeof light === 'number' ? light : light[i];
      for (let i = 0; i < N; i++) {
        const a = pts[i], b = pts[i + 1], way = [b[0] - a[0], b[1] - a[1], (b[2] || 0) - (a[2] || 0)], l = hypot(...way) || 1, n = this.p.length / 3; way.forEach((v, k) => { way[k] = v / l; });
        for (const [q, j, m] of [[a, i, -1], [b, i + 1, -1], [b, i + 1, 1], [a, i, 1]]) this.put(q, on[0], on[1], 0, tone - on[0], at(j) - on[1], way, m * (w + (w2 - w) * j / N) / 2);
        this.i.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
      return this;
    }
    /** A wall from its top edge a-b down into the mist, in strips, so that it can melt smoothly. melt: ink lost with each strip. */
    drop(a, b, tone, light = 0, warm = 0, melt = 0) {
      const n = this.p.length / 3, end = (this.gone - 1 - this.oy) / this.s, y0 = min(a[1], b[1]), N = max(1, Math.ceil((y0 - end) * this.s / 1.2));
      for (let i = 0; i <= N; i++) for (const q of [a, b]) this.put([q[0], q[1] + (end - q[1]) * i / N, q[2]], tone * max(.2, 1 - i * melt), light, warm * max(0, 1 - i * .5));
      for (let i = 0; i < N; i++) { const q = n + i * 2; this.i.push(q, q + 1, q + 3, q, q + 3, q + 2); }
      return this;
    }
    /** A ribbon that follows the ring itself: hills, wires, the viaduct. fn(az) -> heights from low to high. */
    ribbon(a0, a1, n, fn, tone, light = 0, topped = false) {
      const b = this.p.length / 3; let m;
      for (let j = 0; j <= n; j++) { const a = a0 + (a1 - a0) * j / n, ys = fn(a, j / n); m = ys.length; if (topped) this.top = ys[m - 1]; this.az = a; for (const y of ys) this.add(0, y, this.back, tone, 0, light, 0); }
      for (let j = 0; j < n; j++) for (let i = 0; i < m - 1; i++) { const q = b + j * m + i; this.i.push(q, q + m, q + m + 1, q, q + m + 1, q + 1); }
      return this;
    }
    /** A thread along the ring: fn(az, 0..1) -> its height. */
    strand(a0, a1, n, fn, w, tone, light = 0) {
      const b = this.p.length / 3;
      for (let j = 0; j <= n; j++) { const a = this.az = a0 + (a1 - a0) * j / n, y = fn(a, j / n); for (const h of [-w / 2, w / 2]) this.add(0, y, this.back, 0, tone, 0, light, 0, 0, ALONG, h); }
      for (let j = 0; j < n; j++) { const q = b + j * 2; this.i.push(q, q + 2, q + 3, q, q + 3, q + 1); }
      return this;
    }
    /** Shapes may be cut in any order and laid down from the back (high key) to the front; the key also says where they stand. */
    later(key, job) { this.jobs.push([key, job]); }
    settle() { for (const [key, job] of this.jobs.sort((a, b) => b[0] - a[0])) { this.back = this.stand = key / 2; job(); } this.jobs = []; return this; }
    geometry() {
      const g = new THREE.BufferGeometry(), whole = (list, k) => { const a = new Int16Array(list.length), f = 32767 / k; for (let i = 0; i < a.length; i++) a[i] = Math.round(max(-k, min(k, list[i])) * f); return new THREE.BufferAttribute(a, 4, true); };
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('aA', new THREE.Float32BufferAttribute(this.a, 2));
      g.setAttribute('aT', whole(this.t, 8)); g.setAttribute('aS', whole(this.w, 8)); g.setAttribute('aD', whole(this.d, 1));
      g.setIndex(this.i); this.p = this.a = this.t = this.w = this.d = this.i = null; return g; // a sheet is printed once
    }
  }

  // ---------------------------------------------------------------- the ink
  /** density: ink at the ridge. shine: moonlight. fall: metres over which each roof's own dark edge melts. ring.mist: [gone, full] heights. */
  function flat(sheet, order, { density, shine, fall, air, ...ring }) {
    sheet.settle(); if (sheet.lamps.length) glows(sheet.lamps, air, ring);
    const u = Object.assign(uniformsFor(ring), { uInk: { value: new THREE.Vector3(density, shine, fall) } });
    return raise(sheet.geometry(), { uniforms: u, fragmentShader: FLAT_COLOUR, vertexShader: `uniform vec3 uInk;uniform float uBlock;${VERTEX}
void main(){float yy,fade=1.,R=uR+aS.y*8.,wall=aS.z*8.;vec3 q=position;vC=vec4(0.);gl_Position=vec4(9.,0.,2.,1.);
 // What hangs on a wall folds up against it as the wall turns away, and is gone when it has turned.
 if(wall<6.5){vec2 o=vec2(sin(aA.y),cos(aA.y)),r=vec2(-o.y,o.x),n=vec2(cos(wall),-sin(wall)),b=q.xz-n*aS.w*8.;
  float k=dot(r*n.x+o*n.y,normalize(cameraPosition.xz-o*(uR+b.y)-r*b.x));if(k<=0.)return;q.xz=b+n*aS.w*8.*smoothstep(0.,.3,k);}
 vec3 g=land(q,aA.y,yy);gl_Position=page(g,R);if(abs(g.x)>8.)return;
 // A line is never thinner than a pixel and a half of the block: there it pales instead.
 if(aD.w!=0.){vec2 lens=vec2(projectionMatrix[0][0],projectionMatrix[1][1]);vec3 e=land(q+aD.xyz*.1,aA.y,yy);
  vec2 way=(e.xy-g.xy)/lens;float h=max(abs(aD.w),1.5*g.z/(lens.y*uBlock));fade=abs(aD.w)/h;
  g.xy+=normalize(vec2(-way.y,way.x)+vec2(0.,1e-7))*lens*h*sign(aD.w)/g.z;gl_Position=page(g,R);}
 float f=foot(yy),tone=(aT.x+aT.y*fade)*8.,light=(aT.z+aT.w*fade)*8.,warm=aS.x*8.;
 float d=uInk.x*tone*f*(.42+.58*exp(-max(aA.x-position.y,0.)/uInk.z));
 vec3 c=mist(g.xy)*exp(-d*ABSORB)+(MOONLIGHT*light+PALE*max(light-.7,0.))*uInk.y*f;
 c=warm>0.?mix(c,LAMP*warm,.88*smoothstep(.35,.75,f)):c-mix(GLEAM,LAMP,smoothstep(-.03,-.10,warm))*warm*smoothstep(.35,.75,f);
 vC=vec4(c,1.);}` }, order);
  }

  /** Lit windows breathe a little light into the wet air: two flat washes, like a printed moon. */
  function glows(lamps, order, ring) {
    const s = new Sheet(); for (const [x, y, back, az, r, stand] of lamps) { const n = s.p.length / 3; s.stand = stand - .1; s.card(az).set(x, y); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.put([0, 0, back], a, b, r); s.i.push(n, n + 1, n + 2, n, n + 2, n + 3); }
    raise(s.geometry(), { depthWrite: false, blending: THREE.AdditiveBlending, uniforms: uniformsFor(ring),
      vertexShader: `varying vec2 vU;varying float vA;${VERTEX}void main(){float yy;vU=aT.xz*8.;vA=smoothstep(.35,.75,foot(position.y));gl_Position=page(land(position+vec3(vU*aS.x*8.,0.),aA.y,yy),uR+aS.y*8.);}`,
      fragmentShader: `varying vec2 vU;varying float vA;void main(){float r=length(vU);gl_FragColor=vec4(vec3(1.,.52,.18)*vA*(.10*exp(-r*r*14.)+.022*smoothstep(.55,.45,r)*(1.-r)+.012*smoothstep(1.,.80,r)*(1.-.6*r)),1.);}` }, order);
  }

  /** Suyari-gasumi: flat, round-ended bands stacked into drifts that part one layer from the next. Cut clean above, wiped away below:
   *  how thick the mist lies depends on height alone, so that the bands of a drift join into one shape. High in the sky (wipe) each
   *  band is wiped by itself. No two drifts of a ring ever touch, and the bands of one move together, so nothing tears. */
  function drift(order, { count, low, high, thick, stack = [3, 5.5], reach, placed = [], open = () => true, alpha, speed = .05, level = .5, lightness = 1.2, wipe = false, ...ring }) {
    const s = new Sheet(), r = thick / 2, step = thick * (wipe ? 1 : .92), clouds = [];
    const cloud = (az, y1, L, n) => {
      const c = { az, y1, tiers: [], lo: 0, hi: 0 };
      for (let x = 0; c.tiers.length < n; x += range(-.55, .55) * L, L *= range(.75, 1.2)) { c.tiers.push([x, L]); c.lo = min(c.lo, x - L - r); c.hi = max(c.hi, x + L + r); }
      return c;
    };
    const apart = (a, b) => { const x = wrap(b.az - a.az) * ring.R; return x > 0 ? x + b.lo - a.hi > 2.2 : a.lo - x - b.hi > 2.2; };
    for (const p of placed) clouds.push(cloud(...p));
    for (let i = 0; i < 400 && clouds.length < count; i++) { const n = Math.floor(range(...stack)), c = cloud(rand() * TAU, range(low + n * step, high), range(...reach), n); if (open(c.az) && clouds.every(q => apart(q, c))) clouds.push(c); }
    clouds.forEach(({ az, y1, tiers }, c) => tiers.forEach(([x, L], j) => {
      const y = y1 - r - j * step, cols = [], b = s.p.length / 3, turn = az + x / ring.R; for (let i = 0; i <= 7; i++) cols.push([-L - r * cos(i / 14 * PI), r * sin(i / 14 * PI)]);
      const n = Math.ceil(L * 2 / ring.R / .09); for (let i = 1; i < n; i++) cols.push([-L + 2 * L * i / n, r]); for (let i = 7; i >= 0; i--) cols.push([L + r * cos(i / 14 * PI), r * sin(i / 14 * PI)]);
      for (const [q, h] of cols) { s.card(turn + q / ring.R); for (const v of [y - h, y + h]) s.put([0, v], wipe ? (v - y + r) / thick : THREE.MathUtils.smoothstep(v, low, low + (high - low) * .75), c * 1.7 % TAU); }
      for (let i = 0; i < cols.length - 1; i++) { const q = b + i * 2; s.i.push(q, q + 2, q + 3, q, q + 3, q + 1); }
    }));
    const u = Object.assign(uniformsFor({ ...ring, mist: [-99, -98] }), { uDrift: { value: new THREE.Vector4(speed, alpha, lightness, level) } });
    return raise(s.geometry(), { ...over, depthFunc: THREE.LessDepth, uniforms: u, fragmentShader: FLAT_COLOUR,
      vertexShader: `uniform vec4 uDrift;${VERTEX}
void main(){float yy,az=aA.y+(uTime*uDrift.x+sin(uTime*.07+aT.z*8.)*.4)/uR;vec3 g=land(position,az,yy);
 g.y=mix(g.y,land(position,atan(-uFace.x,-uFace.y),yy).y,uDrift.w);
 vC=vec4(mist(g.xy)*uDrift.z+vec3(.0012,.0055,.0090),aT.x*8.*uDrift.y*(1.-smoothstep(33.,46.,uTilt))*(1.-smoothstep(-.62,-.30,dot(vec2(sin(az),cos(az)),uFace))));gl_Position=page(g,uR);}` }, order);
  }

  // ---------------------------------------------------------------- the pattern book
  const FINE = .030;
  // Three printed tones for a roof, by how the moon meets it: [ink, moonlight]. Walls have two.
  const ROOF = [[1.42, 0], [1.14, .16], [.92, .40]], WALL = [[1, 0], [.76, .11]];
  const roofTone = m => ROOF[m > .74 ? 2 : m > .52 ? 1 : 0], wallTone = m => WALL[m > .22 ? 1 : 0];
  const RIM = 2.;

  /** A house folded from planes, its ridge turned by `turn` from the card (0: eaves to the viewer, a quarter turn: gable).
   *  In house space r runs along the ridge, h up from it, e across it. The two walls and the slope that face the eye are laid last. */
  function house(s, { w, d = 5.4, turn, hip = 0, pitch = .52, lit = 0, aerial = false, store = false }) {
    const c = cos(turn), n = sin(turn), L = w / 2, D = d / 2, ov = .5, gv = hip ? ov : .34, kr = n > 0 ? -1 : 1, e0 = -(D + ov) * pitch, wt = -D * pitch - .06, q = hypot(1, pitch), ink = range(.90, 1.10);
    const P = (r, h, e) => [r * c - e * n, h, r * n + e * c], facing = (r, h, e) => [r * c - e * n, h, -r * n - e * c], top = L + gv - (hip ? ov + hip : 0);
    s.back = s.stand + 1.6 * s.s; // its face, not its ridge, stands where the card stands
    const tones = nrm => { const [t, l] = roofTone(s.moon(nrm)); return [t * ink, l]; };
    /** One slope: at(a, t) runs along the eave and from eave (0) to ridge (1); reach(a) is how far up the slope goes there. */
    const slope = (at, half, reach, corners, tone, step = s.s < .5 ? .85 : .60) => {
      const [t, l] = tone; s.poly(corners, t, corners.map((_, i) => i < 2 ? l * .55 : l));
      const N = max(3, Math.round(half * 2 / step));
      for (let i = 1; i < N; i++) { const a = -half + half * 2 * i / N; s.line([at(a, 0), at(a, reach(a))], FINE, t + .36, l * .25, tone); }
      const a = half * (reach(half * .999) < .5 ? .88 : 1); s.line([at(-a, .13), at(a, .13)], FINE, t + .26, l * .35, tone);
      // Wet tiles: a sheen runs down from the ridge, a different length in every channel; here and there a splinter of moon.
      if (l) for (let i = 0; i < N; i++) {
        const a = -half + half * 2 * i / N, b = a + half * 2 / N, hi = min(reach(a), reach(b)); if (hi < .3) continue;
        const lo = hi - (rand() < .22 ? range(.3, .62) : range(.07, .24)), m = .02; s.poly([at(a + m, lo), at(b - m, lo), at(b - m, hi), at(a + m, hi)], t * .94, [l * 1.1, l * 1.1, l + .16, l + .16]);
        if (rand() < l * .45) { const y = lo * range(.35, .95); s.line([at(a + .07, y), at(a + .07, y - range(.10, .22))], .04, t, [l + .35, l + .8], tone); }
      }
    };
    const far = tones(facing(0, 1 / q, pitch / q)), near = tones(facing(0, 1 / q, -pitch / q)), full = () => 1;
    const along = k => (a, t) => P(a, e0 * (1 - t), k * (D + ov) * (1 - t)), upTo = a => hip ? min(1, (L + ov - abs(a)) / (ov + hip)) : 1;
    // Walls, with the shadow of the eaves cut across them.
    const eave = wallTone(s.moon(facing(0, 0, -1))), gable = wallTone(s.moon(facing(kr, 0, 0))), paint = ([t, l], face) => [t * (store ? .72 : 1), l * (store ? 1.9 : 1), -.030 * s.shop * shopLight(s.az) * max(0, face)];
    const side = paint(gable, abs(n)), front = paint(eave, c), broad = c >= abs(n);
    // The two far walls, the far slope over them, the near walls, the broad one last.
    const boards = (a, b) => s.drop(a, b, 1.05, 0, 0, .28).line([a, b], .05, 1, .5); // a storehouse is plaster above, charred cedar below
    const eaveWall = k => s.on(facing(0, 0, k), () => { s.drop(P(-L, wt, k * D), P(L, wt, k * D), ...front); s.poly([P(-L, wt - .42, k * D), P(L, wt - .42, k * D), P(L, wt, k * D), P(-L, wt, k * D)], 1.2); if (store) boards(P(-L, wt - 1.6, k * D), P(L, wt - 1.6, k * D)); });
    const gableWall = k => s.on(facing(k, 0, 0), () => {
      const G = (h, e) => P(k * L, h, e); s.drop(G(wt, -D), G(wt, D), ...side); if (store) boards(G(wt - 1.6, -D), G(wt - 1.6, D));
      if (hip) s.poly([G(wt - .42, -D), G(wt - .42, D), G(wt, D), G(wt, -D)], 1.3);
      else { s.poly([G(wt, -D), G(wt, D), G(-.05, 0)], side[0], side[1], [side[2], side[2], 0]); if (k === kr && abs(n) > .35) s.poly([G(wt - .40, -D), G(-.50, 0), G(wt - .40, D), G(wt, D), G(-.05, 0), G(wt, -D)], 1.3); }
    });
    const W = face => (a, h, out = 0) => [...(face ? P(a, h, -D - out) : P(kr * (L + out), h, a)), out], of = face => face ? facing(0, 0, -1) : facing(kr, 0, 0), F = W(broad);
    const pane = () => store || s.on(of(!broad), () => windowAt(s, W(!broad), (broad ? D : L) * .15, wt - 1.1, .95, .8, 0, (broad ? side : front)[0]));
    eaveWall(1); gableWall(-kr);
    slope(along(1), L + gv, upTo, [P(-L - gv, e0, D + ov), P(L + gv, e0, D + ov), P(top, 0, 0), P(-top, 0, 0)], far);
    /** The open end of the slope that faces us; the far one is half hidden by the walls. */
    const verge = m => { const a = P(m * (L + gv), e0, -D - ov), b = P(m * (L + gv), 0, 0); s.line([a, b], .12, 1.45); if (near[1] && s.moon(facing(m, 0, 0)) > 0) s.line([[a[0], a[1] + .08, a[2]], [b[0], b[1] + .08, b[2]]], .035, 1, near[1] * RIM); };
    if (!hip) verge(-kr);
    if (broad) { gableWall(kr); pane(); eaveWall(-1); } else { eaveWall(-1); pane(); gableWall(kr); }
    // The wall that faces us has the windows and a pent roof; the other a single dark one.
    const half = broad ? L : D, tone = (broad ? front : side)[0], sill = (broad || hip ? wt : e0 + .35) - .98, m = store ? 1 : broad ? w > 6.2 ? 3 : 2 : 1, X = i => -half + half * 2 * (i + .5) / m, home = max(0, m - 2);
    s.on(of(broad), () => { for (let i = 0; i < m; i++) windowAt(s, F, X(i), sill, store ? .6 : min(1.6, half * 2 / m * .56), store ? .7 : .92, i === home ? lit : 0, tone); });
    if (!store) for (const face of min(c, abs(n)) < .16 ? [broad] : [!broad, broad]) s.on(of(face), () => {
      const U = W(face), half = face ? L : D, h = wt - 1.72, tone = tones(face ? facing(0, .9, -.43) : facing(kr * .43, .9, 0)), at = (a, t) => U(a, h - .42 * (1 - t), .9 * (1 - t)), x = X(home);
      s.poly([U(-half, h - .85), U(half, h - .85), U(half, h - .3), U(-half, h - .3)], 1.25);
      slope(at, half + .2, full, [at(-half - .2, 0), at(half + .2, 0), at(half + .1, 1), at(-half - .1, 1)], tone, .7); s.line([at(-half - .2, 0), at(half + .2, 0)], .06, 1.4 * ink);
      if (lit && face === broad) for (const q of [-.34, 0, .34]) s.poly([at(x + (q - .15) * 1.5, 0), at(x + (q + .15) * 1.5, 0), at(x + q + .15, 1), at(x + q - .15, 1)], ...tone, [-.03, -.03, -.30, -.30]); // three streaks from three panes
    });
    // Barge boards, the slope that faces us, its eave, and the ridge; the edges on the moon's side get a rim.
    const G1 = kr * (L + gv), far0 = P(G1, e0, D + ov), near0 = P(G1, e0, -D - ov), peak = P(G1, 0, 0), up = (p, y) => [p[0], p[1] + y, p[2]];
    if (hip) {
      const endN = facing(kr * -e0 / hypot(ov + hip, e0), (ov + hip) / hypot(ov + hip, e0), 0);
      slope((a, t) => P(kr * (L + ov - (ov + hip) * t), e0 * (1 - t), a), D + ov, a => 1 - abs(a) / (D + ov), [P(kr * (L + ov), e0, -D - ov), P(kr * (L + ov), e0, D + ov), P(kr * top, 0, 0)], tones(endN));
      s.line([far0, near0], .07, 1.4 * ink);
    } else { s.line([far0, peak], .12, 1.45); if (far[1]) s.line([up(far0, .08), up(peak, .08)], .035, 1, far[1] * RIM); }
    slope(along(-1), L + gv, upTo, [P(-L - gv, e0, -D - ov), P(L + gv, e0, -D - ov), P(top, 0, 0), P(-top, 0, 0)], near);
    s.line([P(-L - gv, e0, -D - ov), P(L + gv, e0, -D - ov)], .075, 1.45 * ink); if (near[1]) s.line([along(-1)(-L - gv, .035), along(-1)(L + gv, .035)], .04, near[0], near[1] * RIM, near);
    if (hip) for (const m of [-1, 1]) { s.line([P(m * (L + ov), e0, -D - ov), P(m * top, 0, 0)], .085, 1.4); if (near[1] && s.moon(facing(m, 0, 0)) > 0) s.line([up(P(m * (L + ov), e0, -D - ov), .07), up(P(m * top, 0, 0), .07)], .035, 1, near[1] * RIM); }
    else verge(kr);
    const R = top + .08; s.poly([P(-R, -.08, 0), P(R, -.08, 0), P(R + .1, .24, 0), P(-R - .1, .24, 0)], 1.45); s.line([P(-R - .1, .25, 0), P(R + .1, .25, 0)], .05, 1, max(.45, near[1], far[1]) * RIM);
    if (aerial) antenna(s, P(L * .4, .1, 0));
  }
  /** Lattice window on a wall; at(a, h) is a point of that wall. lit > 0 turns it into lamplight behind paper. */
  function windowAt(s, at, x, y, w, h, lit, wall) {
    if (lit) { w = min(w, 1.25); h = min(h, .86); }
    const pane = (x0, x1, y0, y1, ...ink) => s.poly([at(x + x0 * w, y + y0 * h), at(x + x1 * w, y + y0 * h), at(x + x1 * w, y + y1 * h), at(x + x0 * w, y + y1 * h)], ...ink), bar = (x0, y0, x1, y1, b, t, on) => s.line([at(x + x0 * w, y + y0 * h), at(x + x1 * w, y + y1 * h)], b, t, 0, on);
    pane(-.56, .56, -.58, .58, 1.25);
    if (lit) {
      for (const q of [-.34, 0, .34]) for (const [lo, hi] of [[-.5, .04], [.08, .5]]) pane(q - .155, q + .155, lo, hi, .8, 0, q > .3 ? lit * .66 : lit);
      const c = at(x, y); s.lamps.push([s.ox + c[0] * s.s * s.m, s.oy + c[1] * s.s, s.back + (c[2] || 0) * s.s, s.az, 3.6 * s.s, s.stand]);
    } else { pane(-.5, .5, -.5, .5, wall + .18); for (let i = 1; i < 5; i++) bar(-.5 + i / 5, -.5, -.5 + i / 5, .5, .026, wall + .5, [wall + .18, 0]); }
  }
  function antenna(s, [x, y, z], h = 1.7) {
    s.line([[x, y, z], [x, y + h, z]], .034, 1.1); for (const [q, w] of [[.0, .62], [.22, .50], [.42, .40]]) s.line([[x - w, y + h - q + .05, z], [x + w, y + h - q - .05, z]], .026, 1.1);
  }
  /** Sweeping temple roof: a steep gable riding on wide hips. Origin: middle of the ridge. */
  function grandRoof(s, w, h) {
    const W = w / 2, top = W * .46, hip = W * .60, ym = -h * .44, yb = -h, n = 10, side = [], [t, l] = roofTone(s.moon([0, .87, .5])), dark = -s.lit;
    // One continuous curve from ridge end to eave tip, steep above, almost level at the tip.
    for (let i = 0; i <= n; i++) { const t = i / n; side.push([hip + (W - hip) * Math.pow(t, 1.15), ym + (yb - ym) * Math.pow(t, .66) + .13 * h * Math.pow(t, 7)]); }
    const lip = side[n], eave = [[W * .82, yb + .035 * h], [W * .55, yb]], mirror = (a, m) => a.map(q => [m * q[0], q[1]]);
    s.drop([-W * .66, yb + .06 * h], [W * .66, yb + .06 * h], .66); for (let i = -4; i <= 4; i++) s.rect(i * W * .155 - .06, yb - h * 1.4, i * W * .155 + .06, yb, .96);
    s.rect(-W * .76, yb - h * .15, W * .76, yb + .06 * h, 1.2);
    const half = [...side, ...eave], under = [t, l];
    s.poly([...mirror(half, -1), ...half.slice().reverse()], t, l * .7);
    // The far hip turns away from the moon.
    s.poly([[dark * hip, ym], ...mirror(side, dark), [dark * W * .70, yb + .02 * h]], ...roofTone(s.moon([dark * .6, .8, 0])));
    for (let i = -13; i <= 13; i++) { const q = i / 13.6; s.line([[q * W * .96, yb + .07 * h * q ** 4], [q * W * .74, yb + (ym - yb) * .42], [q * hip * .98, ym]], FINE, t + .36, l * .2, under); }
    const g = [[top, 0], [top + (hip - top) * .30, ym * .42], [top + (hip - top) * .72, ym * .82], [hip * 1.03, ym * 1.04]];
    s.poly([...mirror(g, -1), ...g.slice().reverse()], t, l); for (let i = -9; i <= 9; i++) { const q = i / 9.6; s.line([[q * hip, ym], [q * (top + hip) * .49, ym * .45], [q * top, 0]], FINE, t + .36, l * .2, under); }
    s.line([[-hip, ym * 1.03], [hip, ym * 1.03]], .05, 1.28);
    for (const m of [-1, 1]) { s.line(mirror(g, m), .10, 1.45); s.line(mirror(side, m), .07, 1.4); s.line(mirror([lip, ...eave], m), .075, 1.45); }
    s.line([[-W * .56, yb], [W * .56, yb]], .075, 1.45);
    const m = s.lit; for (const line of [g, side]) s.line(mirror(line, m).map(q => [q[0], q[1] + .07]), .04, 1, RIM);
    s.poly([[-top - .13 * h, .20 * h], [-top - .05 * h, .09 * h], [top + .05 * h, .09 * h], [top + .13 * h, .20 * h], [top + .07 * h, -.03 * h], [-top - .07 * h, -.03 * h]], 1.45); s.line([[-top - .05 * h, .10 * h], [top + .05 * h, .10 * h]], .05, 1, RIM);
  }
  /** Five roofs and a finial, seen corner on: one half to the moon. Origin: tip of the finial; h is its full height. */
  function pagoda(s, h) {
    const u = h / 10.6, ink = 1.4, m = s.lit; s.line([[0, 0], [0, -2.7 * u]], .055, 1.3 * ink); for (let i = 0; i < 6; i++) s.rect(-(.11 + i * .012) * u, (-.72 - i * .22) * u, (.11 + i * .012) * u, (-.63 - i * .22) * u, 1.3 * ink);
    for (let i = 4; i >= 0; i--) {
      const W = (1.50 + i * .17) * u, y = (-2.35 - i * 1.56) * u, H = .80 * u, B = W * .52, c = [];
      s.rect(-B, y - 1.75 * u, B, y - H * .8, 1.15 * ink); s.rect(0, y - 1.75 * u, m * B, y - H * .8, .80 * ink, .12); s.rect(-B * 1.28, y - H * 1.22, B * 1.28, y - H * .8, 1.3 * ink); s.rect(-B * 1.12, y - 1.60 * u, B * 1.12, y - 1.52 * u, 1.3 * ink);
      for (const q of [-1, -.36, .36, 1]) s.rect(q * B - .03 * u, y - 1.7 * u, q * B + .03 * u, y - H, 1.2 * ink);
      for (let j = 0; j <= 9; j++) { const t = j / 9; c.push([-W + (W - .30 * u) * Math.pow(t, .95), y - H + H * Math.pow(t, 1.45) + .26 * u * Math.pow(1 - t, 6)]); }
      const on = c.map(q => [-m * q[0], q[1]]); s.poly([...c, ...c.map(q => [-q[0], q[1]]).reverse()], 1.25 * ink); s.poly([...on, [0, on[9][1]], [m * W * .10, y - H]], .80 * ink, .42);
      s.line([c[0], [-W * .62, y - H * .99], [W * .62, y - H * .99], [W, c[0][1]]], .05, 1.5 * ink); s.line(on.map(q => [q[0], q[1] + .03]), .04, 1, .9);
    }
  }
  /** The bitten edge of foliage: uneven round lobes riding on a dome. */
  function scallop(x0, x1, y, h, n) {
    const cut = [0]; for (let i = 0; i < n; i++) cut.push(cut[i] + range(.55, 1.45)); const all = cut[n], out = [];
    for (let i = 0; i < n; i++) { const w = (cut[i + 1] - cut[i]) / all, m = 6; for (let j = 0; j < m; j++) { const t = cut[i] / all + w * j / m, dome = Math.pow(sin(PI * min(.985, max(.015, t))), .60); out.push([x0 + (x1 - x0) * t, y + h * dome * .84 + h * w * n * .17 * Math.pow(sin(PI * j / m), .7)]); } }
    out.push([x1, y]); return out;
  }
  /** Pine: a leaning trunk and level clouds of needles. Origin: the foot. */
  function pine(s, h, lean = .25) {
    const at = t => [lean * h * (t * .9 - .5 * t * t) + .05 * h * sin(t * 7), h * t];
    s.line([0, .14, .28, .42, .56, .70, .84, .95].map(at), h * .055 * s.s, 1.2, 0, undefined, h * .016 * s.s);
    s.line([[-.10 * h, -1.2 * h], [0, 0]], h * .06 * s.s, 1.2, 0, undefined, h * .055 * s.s);
    const pads = [[.42, .30, -1], [.52, .36, 1], [.63, .30, -1], [.73, .29, 1], [.84, .25, -1], [.95, .22, .2]];
    for (const [t, w, d] of pads) {
      const [x, y] = at(t), cx = x + d * w * h * .42 * range(.8, 1.15), W = w * h * range(.62, .8), pad = scallop(cx - W, cx + W, y, .115 * h, 6);
      s.line([[x, y - .05 * h], [cx, y + .01 * h]], .012 * h * s.s, 1.2);
      s.poly([...pad, [cx + W * .5, y - .022 * h], [cx - W * .5, y - .022 * h]], 1.2);
      s.poly(pad.map(q => [cx + (q[0] - cx) * .8 + s.lit * W * .10, y + .03 * h + (q[1] - y) * .74]), .9, .26);
      s.line([[cx - W * .92, y], [cx - W * .45, y - .016 * h], [cx + W * .5, y - .016 * h], [cx + W * .92, y]], .036, 1.4);
    }
  }
  function round(s, x, y, r, tone, light = 0, squash = .86) { const q = []; for (let i = 0; i < 15; i++) { const a = i / 15 * TAU; q.push([x + cos(a) * r, y + sin(a) * r * squash]); } s.poly(q, tone, light); }
  /** Broadleaf crown: overlapping rounds in one colour, so only the outline is cut; then the clumps the moon touches. Origin: top of the crown. */
  function grove(s, w, h, tone = 1.05) {
    const n = Math.round(range(6, 8)), heavy = range(-.5, .5), clumps = [];
    s.line([[-w * .06, -h * 3.8], [-w * .02, -h * 1.9], [w * .02, -h * 1.0]], .62 * s.s, tone * .95, 0, undefined, .36 * s.s); s.line([[0, -h * 1.55], [w * .16, -h * 1.0]], .20 * s.s, tone * .95);
    for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1, r = h * range(.25, .36) * (1.15 - .35 * t * t), y = -r * .86 - h * (.08 + .58 * Math.pow(abs(t - heavy * .5) / 1.25, 1.7)), x = t * (w / 2 - r * .6); round(s, x, y, r, tone); if (t * s.lit > -.55) clumps.push([x, y, r]); }
    for (let i = 0; i < 6; i++) { const t = (i + .5) / 6 * 2 - 1; round(s, t * w * .40, -h * (1.16 - .22 * t * t) + range(-.06, .06) * h, h * range(.30, .38), tone); }
    round(s, 0, -h * .88, h * .52, tone, 0, .9); round(s, -w * .22, -h * .92, h * .44, tone); round(s, w * .22, -h * .92, h * .44, tone);
    for (let i = 0; i < 3; i++) clumps.push([(range(-.12, .12) + (i - 1) * .16 + s.lit * .08) * w, -h * range(.62, .80), h * range(.24, .32)]);
    for (const [x, y, r] of clumps) round(s, x + s.lit * r * .12, y + r * .06, r * .80, tone * .84, .16);
    for (const [x, y, r] of clumps) s.line([.12, .3, .5, .7, .88].map(q => [x + s.lit * r * .12 - cos(q * PI) * r * .5, y - r * .1 + sin(q * PI) * r * .4]), .04, tone * 1.1, 0, [tone * .84, .16]);
  }
  /** Cedar: a feathered spindle of hanging boughs. Origin: the tip. */
  function cedar(s, h, w) {
    const n = 11, at = t => w * .5 * Math.pow(1 - (1 - t) * (1 - t), .60);
    const edge = (m, off) => { const q = []; for (let i = 0; i < n; i++) { const t = min(1, (i + off) / n), o = at(t) * range(.92, 1.08); q.push([m * o * .86, -h * (t - .035)], [m * o, -h * (t + .018)], [m * o * .70, -h * (t + .010)]); } return q; };
    s.poly([[-.02 * w, 0], ...edge(-1, 1), [-w * .4, -h - 3], [w * .4, -h - 3], ...edge(1, .6).reverse(), [.02 * w, 0]], 1.15);
    s.poly([[0, -.1 * h], ...edge(s.lit, .8).map(q => [q[0] * .82, q[1] - .02 * h]), [0, -h]], .92, .16);
  }
  function utilityPole(s, h) {
    s.line([[0, -h - 3], [0, 0]], .15 * s.s * 1.6, 1.3, 0, undefined, .10 * s.s * 1.6);
    for (const [y, w] of [[-.35, 1], [-1.05, .8]]) { s.line([[-w, y], [w, y]], .062, 1.35); s.line([[-w, y + .07], [w, y + .07]], .03, 1, .8); for (const x of [-.9, -.45, .45, .9]) s.line([[x * w, y], [x * w, y + .20]], .045, 1.3); }
    s.line([[s.lit * .09, -h], [s.lit * .06, 0]], .028, 1, .75);
    s.rect(.18, -2.5, .72, -1.55, 1.3); s.rect(s.lit > 0 ? .56 : .20, -2.48, s.lit > 0 ? .70 : .34, -1.57, .9, .5);
  }
  /** Fire-watch tower: four iron legs, a little roof, a bell. Origin: tip of the roof. */
  function fireTower(s, h) {
    const wAt = y => .62 + (-y - 3.2) * .115, deck = -3.2, seg = 6, H = h - 3.2, m = s.lit;
    for (const q of [-1, 1]) s.line([[q * wAt(deck), deck], [q * wAt(-h), -h]], .062, 1.35);
    for (let i = 0; i < seg; i++) { const a = deck - H * i / seg, b = deck - H * (i + 1) / seg; s.line([[-wAt(b), b], [wAt(b), b]], .042, 1.25); s.line([[-wAt(a), a], [wAt(b), b]], .030, 1.15); s.line([[wAt(a), a], [-wAt(b), b]], .030, 1.15); }
    s.line([[m * (wAt(deck) + .06), deck], [m * (wAt(-h) + .06), -h]], .03, 1, .9);
    s.rect(-1.05, deck - .1, 1.05, deck + .06, 1.4); s.line([[-1.0, deck + .75], [1.0, deck + .75]], .035, 1.3); for (let i = -4; i <= 4; i++) s.line([[i * .25, deck], [i * .25, deck + .75]], .024, 1.2);
    for (const q of [-.8, .8]) s.line([[q, deck], [q, -1.0]], .045, 1.35);
    s.poly([[-1.25, -1.02], [-.62, -.62], [0, 0], [.62, -.62], [1.25, -1.02]], 1.4); s.poly([[0, 0], [m * .62, -.62], [m * 1.25, -1.02], [m * .2, -1.02]], .8, .6); s.line([[-1.28, -1.02], [1.28, -1.02]], .055, 1.5); s.line([[0, 0], [0, .42]], .045, 1.4);
    s.line([[0, -1.0], [0, -1.35]], .024, 1.2); s.poly([[-.2, -1.82], [.2, -1.82], [.15, -1.38], [-.15, -1.38]], 1.5);
  }
  /** Bath-house chimney: a lit edge, its own colour, a dark side. Origin: the mouth. */
  function chimney(s, h, w = 1.25) {
    const W = w / 2, b = W * 1.34, m = s.lit, strip = (p, q, ...ink) => s.poly([[m * b * p, -h], [m * b * q, -h], [m * W * q, 0], [m * W * p, 0]], ...ink);
    strip(-1, 1, 1.4, .08); strip(-1, -.30, 1.9); strip(.60, .88, 1.1, .42);
    s.rect(-W * 1.18, -.34, W * 1.18, .06, 1.5); s.rect(m * W * .62, -.30, m * W * 1.04, .02, 1.1, .6); for (const y of [-1.5, -3.1]) { const q = W + (b - W) * -y / h; s.rect(-q * 1.03, y - .12, q * 1.03, y, 1.4); s.rect(m * q * .60, y - .11, m * q * .90, y - .01, 1.1, .6); }
    s.line([[-m * b * .72, -h], [-m * W * .72, -.3]], .022, 1.7, 0, [1.45, 0]);
    s.line([[0, .06], [0, .95]], .03, 1.3);
  }

  // ---------------------------------------------------------------- composing from the hero seat
  const HERO = Math.atan2(9.4, 17.4) + PI;
  /** Azimuth on a ring of radius R that appears at page x (0..1600) from the opening camera. */
  const seen = (x, R) => { const t = (x / 800 - 1) * .378; return HERO - Math.atan(t) - Math.asin(35.6 * t / (R * hypot(1, t))); };
  const wrap = a => Math.atan2(sin(a), cos(a)), bump = (a, c, w) => Math.exp(-((wrap(a - c) / w) ** 2));
  const waves = (a, list) => list.reduce((s, [n, A, ph]) => s + A * sin(n * a + ph), 0);
  /** Clusters of roofs with mist between: 1 inside a cluster, 0 in the open. list: [centre, half width]. */
  const clusters = list => a => { let m = 0; for (const [c, w] of list) m = max(m, 1 - THREE.MathUtils.smoothstep(abs(wrap(a - c)), w * .72, w * 1.12)); return m; };

  /** The whole town keeps to the street grid of the block: the ridge runs along one of its two axes, whichever way it is seen. */
  function ridgeTurn(az, gable) {
    let t = wrap(4 * (range(-.08, .08) - az)) / 4; if (gable) t += t > 0 ? -PI / 2 : PI / 2; return t;
  }
  const LOW = 1.2; // how far in front of its row a house set by hand stands
  function build(sheet, kind, w, { lit = 0, aerial = false } = {}) {
    const gable = kind === 'gable';
    if (kind === 'tree') grove(sheet, w, range(2.4, 3.2));
    else if (kind === 'kura') house(sheet, { w: 4.6, d: 3.9, pitch: .62, turn: ridgeTurn(sheet.az, rand() < .5), store: true, lit });
    else house(sheet, { w: gable ? range(5.4, 6.8) : w, d: gable ? min(w, 5.4) : range(4.8, 5.8), turn: ridgeTurn(sheet.az, gable), hip: kind === 'hip' ? 1.9 : 0, lit, aerial });
  }
  /** A row of houses round a ring, each on a card of its own. */
  function row(sheet, { R, s, height, where, jitter, kinds, dy = 0, trees = .15, aerials = .3 }) {
    for (let a = 0; a < TAU;) {
      const w = range(4.8, 8), az = a + w * s / R / 2, m = where(az), up = dy + range(-jitter, jitter), y = height(az) + up - (1 - m) * 1.5;
      const kind = m < .5 || rand() < trees ? 'tree' : pick(kinds), aerial = rand() < aerials; a += w * s / R;
      if (m > .12) sheet.later(up, () => build(sheet.card(az).set(0, y, s), kind, kind === 'tree' ? w * .8 : w, { aerial }));
    }
  }
  /** Houses set by hand, in front of their row. A warm window here means somebody is at home: fourteen in the whole town. */
  function homes(sheet, s, height, list) {
    for (const [az, dy, kind, w, lit = 0, aerial = false] of list) sheet.later(dy - LOW, () => build(sheet.card(az).set(0, height(az) + dy, s), kind, w, { lit, aerial }));
  }
  const PAGODA = seen(1452, 52), STACK = seen(236, 40), TOWER = 1.86, TEMPLE = .70, WOOD = 5.55;

  // --- hills: two breaths of colour
  const rise = (lo, hi) => { const n = 7; return Array.from({ length: n + 1 }, (_, i) => lo + (hi - lo) * i / n); };
  const hills = new Sheet(), hills2 = new Sheet();
  hills.ribbon(0, TAU, 300, a => rise(-15, -7.6 + waves(a, [[3, 1.1, 1.2], [5, .75, 4.1], [8, .40, .6], [13, .16, 2.]]) + 1.7 * bump(a, seen(1330, 66), .30) - 1.2 * bump(a, seen(700, 66), .24)), 1, 0, true);
  hills2.ribbon(0, TAU, 1000, a => rise(-13, -8.2 + waves(a, [[4, .9, 3.3], [7, .55, 1.], [11, .30, 5.]]) + 1.7 * bump(a, seen(150, 60), .26) + .09 * abs(sin(a * 160)) + .10 * abs(sin(a * 97 + 1))), 1, 0, true);

  const far = new Sheet(-9.6); far.back = far.stand = .2; const farH = a => -6.1 + waves(a, [[4, .45, .5], [9, .28, 2.]]) + .5 * bump(a, PAGODA, .16);
  const farAt = clusters([[seen(1400, 52), .27], [seen(60, 52), .24], [seen(560, 52), .13], [2.45, .22], [1.75, .28], [.95, .26], [.25, .22], [5.9, .26], [5.2, .30], [4.75, .10]]);
  // The pagoda stands in its own cedars, half lost.
  for (const [x, h, w] of [[-4.6, 1.5, 1.5], [-3.9, 2.5, 1.7], [-3.1, 3.0, 1.8], [-2.4, 2.0, 1.5], [2.5, 2.3, 1.5], [3.2, 3.3, 1.8], [4.0, 2.8, 1.7], [4.9, 1.9, 1.6]]) { far.card(PAGODA).set(x, farH(PAGODA) + h - .7); cedar(far, h + 3, w); }
  far.card(PAGODA).set(0, farH(PAGODA) + 4.9); pagoda(far, 6.6);
  [1.6, 2.5, 3.4, 2.7, 3.9, 3.2, 2.2, 2.9, 1.7].forEach((h, i) => { far.card(WOOD + (i - 4) * .030 + range(-.004, .004)).set(0, farH(WOOD) + h - 1); cedar(far, h + 2, range(1.6, 2.0)); });
  row(far, { R: 52, s: .30, height: farH, where: farAt, jitter: .35, kinds: ['long', 'gable', 'long', 'hip'], trees: .24, aerials: 0 });
  homes(far, .30, farH, [[seen(1218, 52), -.30, 'gable', 5, .95], [2.30, -.1, 'long', 6, .85], [.98, -.1, 'gable', 5, .9], [5.18, .0, 'long', 6, .85]]);

  const mid = new Sheet(-9), midH = a => -4.9 + waves(a, [[3, .40, 2.6], [7, .32, .4]]) + .35 * bump(a, STACK, .2);
  const midAt = clusters([[seen(215, 40), .25], [seen(1400, 40), .22], [2.35, .20], [1.62, .30], [.72, .30], [6.05, .26], [5.35, .24]]), midRow = { R: 40, s: .42, height: midH };
  row(mid, { ...midRow, where: midAt, dy: .5, jitter: .28, kinds: ['long', 'gable', 'hip'], trees: .2, aerials: .15 });
  const stackTop = midH(STACK) + 6.1;
  mid.later(0, () => { mid.card(STACK).set(0, stackTop, .46); chimney(mid, 20); });
  mid.later(0, () => { mid.card(TOWER).set(0, midH(TOWER) + 5.0, .46); fireTower(mid, 15); });
  mid.later(0, () => { mid.card(TEMPLE).set(0, midH(TEMPLE) + 2.6); grandRoof(mid, 9.6, 2.7); });
  for (const [a, h] of [[TEMPLE + .15, 4.2], [TEMPLE - .17, 3.4], [WOOD + .1, 4.4]]) mid.later(-.01, () => { const top = midH(a) + h - 1.2; mid.card(a).set(0, top - h, 1, a > TEMPLE && a < 3 ? -1 : 1, top); pine(mid, h); });
  row(mid, { ...midRow, where: a => midAt(a) * (abs(wrap(a - TEMPLE)) < .08 || abs(wrap(a - seen(1400, 40))) < .30 ? 0 : 1), dy: -.55, jitter: .30, kinds: ['long', 'gable', 'hip', 'gable', 'kura'], trees: .12, aerials: .2 });
  homes(mid, .42, midH, [[seen(292, 40), -.15, 'gable', 5.2, .95], [1.50, -.2, 'gable', 5.2, .95], [6.10, -.1, 'long', 6.4, .9], [2.42, -.1, 'long', 6, .9]]);

  seed = 1096;
  const near = new Sheet(-8.9), nearH = a => -3.45 + waves(a, [[3, .40, .9], [5, .30, 2.2]]); near.shop = 1;
  const nearAt = clusters([[seen(130, 30), .34], [seen(1560, 30), .20], [2.35, .16], [1.65, .26], [.92, .24], [.05, .30], [5.55, .30]]), nearRow = { R: 30, s: .56, height: nearH, where: nearAt };
  row(near, { ...nearRow, dy: .55, jitter: .30, kinds: ['long', 'gable', 'hip'], trees: .2, aerials: .35 });
  for (const run of [[seen(1486, 30), seen(1600, 30), seen(1730, 30)], [2.62, 2.38, 2.14], [1.84, 1.58, 1.34], [.30, .05, -.20], [5.86, 5.60, 5.34], [seen(34, 30), seen(-110, 30), seen(-260, 30)]]) {
    const top = a => nearH(a) + 1.75;
    for (const a of run) near.later(0, () => { near.card(a).set(0, top(a), .56); utilityPole(near, 9); });
    for (let i = 0; i < run.length - 1; i++) for (const [dy, sag] of [[-.08, .34], [-.10, .44], [-.50, .52]]) near.later(.01, () => {
      const a = run[i], b = run[i + 1]; near.top = top(a); near.strand(a, b, 14, (q, t) => top(a) + (top(b) - top(a)) * t + dy - sag * 4 * t * (1 - t), .022, 1.3);
    });
  }
  row(near, { ...nearRow, dy: -.75, jitter: .32, kinds: ['long', 'gable', 'long', 'kura', 'hip'], trees: .1, aerials: .2 });
  homes(near, .56, nearH, [
    [seen(1296, 30), -.55, 'tree', 4.2], [seen(1590, 30), -.15, 'hip', 7.2], [seen(1500, 30), -.55, 'long', 7.0], [seen(1392, 30), -.75, 'gable', 5.4, 1.0, true],
    [seen(-20, 30), -.35, 'long', 7.0], [seen(262, 30), -.72, 'long', 7.4], [seen(120, 30), -.95, 'gable', 5.4, 1.0], [seen(352, 30), -.95, 'hip', 6.4],
    [1.92, -.7, 'long', 7, .95], [1.12, -.7, 'gable', 5.4, .95], [.10, -.6, 'gable', 5.2, 1.0], [5.50, -.7, 'long', 6.6, .95]]);

  // The viaduct: one level line, a few masts.
  const TRACK = -4.7, rail = new Sheet(-7.6); rail.set(0, TRACK);
  rail.ribbon(0, TAU, 180, () => [TRACK - .36, TRACK], 1.1); rail.strand(0, TAU, 180, () => TRACK + .02, .07, 1.5); rail.strand(0, TAU, 180, () => TRACK + .07, .03, 1, .7);
  for (let i = 0; i < 46; i++) { rail.card(i / 46 * TAU); rail.drop([-.16, -.3], [.16, -.3], .9); rail.drop([rail.lit * .10 - .04, -.3], [rail.lit * .10 + .04, -.3], .6, .3); if (i % 2) { rail.line([[0, 0], [0, 1.75]], .05, 1.2); rail.line([[-.0, 1.55], [.62, 1.55]], .035, 1.2); } }
  rail.strand(0, TAU, 360, a => TRACK + 1.43 - .10 * abs(sin(a * 11.5)), .028, 1);

  const FAR = { R: 52, foot: -20, lift: .70, mist: [-9.6, -5.6] }, MID = { R: 40, foot: -18, lift: .55, mist: [-9, -4.8] }, RAIL = { R: 34.5, foot: -16, lift: .46, mist: [-7.6, -5] }, NEAR = { R: 30, foot: -16, lift: .42, mist: [-8.9, -4.5] };
  flat(near, -30, { ...NEAR, density: 1.95, shine: 1, fall: 1.8, air: -11 });
  flat(rail, -29, { ...RAIL, density: 1.15, shine: .7, fall: 2 });
  flat(mid, -28, { ...MID, density: 1.15, shine: .8, fall: 2.4, air: -14 });
  flat(far, -27, { ...FAR, density: .62, shine: .5, fall: 2.2, air: -18 });
  flat(hills2, -26, { R: 60, foot: -24, lift: .80, density: .46, shine: 0, mist: [-13, -7.4], fall: 4 });
  flat(hills, -25, { R: 68, foot: -24, lift: .90, density: .26, shine: 0, mist: [-15, -6.8], fall: 5 });
  // The sky is laid in at -20; then come the things thin enough to be seen through.
  seed = 47; // the mist is laid out by its own dice
  drift(-19.5, { R: 72, foot: -24, lift: .90, count: 7, low: -9.5, high: -4.6, thick: .9, stack: [2, 4], reach: [9, 20], open: a => abs(wrap(a - STACK + .1)) > .38, alpha: .5, level: 1, lightness: 1.22, wipe: true });
  drift(-19, { R: 58, foot: -24, lift: .78, count: 14, low: -12, high: -8.0, thick: .9, reach: [5, 12], alpha: .6, level: .9, lightness: 1.3 });
  drift(-17, { R: 48, foot: -20, lift: .66, count: 14, low: -11.2, high: -6.6, thick: .8, reach: [4, 9], alpha: .7, level: .85, lightness: 1.3 });
  drift(-13, { R: 37, foot: -18, lift: .50, count: 11, low: -11, high: -6.4, thick: .8, reach: [4, 9], alpha: .75, level: .85, lightness: 1.3 });
  drift(-10, { R: 27, foot: -16, lift: .38, count: 12, low: -13, high: -7.8, thick: 1, reach: [4, 9], placed: [[seen(215, 27), -9.25, 7, 4], [seen(1490, 27), -9.0, 6.5, 4]], alpha: .85, level: .92, lightness: 1.6 });

  // Smoke: one flat ribbon of paler paper, leaning with the rain. Its upper edge is cut, its lower edge wiped.
  {
    const s = new Sheet(), n = 80; s.card(STACK);
    for (let j = 0; j <= n; j++) { const t = j / n; s.set(-9.2 * t ** 1.25, stackTop + .30 + 1.75 * t ** .55 + .16 * sin(t * 9)); for (const v of [-1, 1]) s.put([0, 0], t, v, .06 + .62 * t ** .8); }
    for (let j = 0; j < n; j++) { const q = j * 2; s.i.push(q, q + 2, q + 3, q, q + 3, q + 1); }
    raise(s.geometry(), { ...over, depthWrite: false, uniforms: uniformsFor(MID), fragmentShader: FLAT_COLOUR,
      vertexShader: `${VERTEX}
void main(){float yy,t=aT.x*8.,side=aT.z*8.,n=vnoise(vec2(t*7.-uTime*.10,1.7)),m=vnoise(vec2(t*17.-uTime*.16,6.1));
 vec3 g=land(position+vec3(0.,(n-.5)*1.3*t+(m-.5)*.35*t+side*aS.x*8.*(.35+n*.9),0.),aA.y,yy);
 vC=vec4(mist(vec2(g.x,.42))*1.12,step(0.,side)*smoothstep(0.,.03,t)*pow(max(1.-t,0.),1.25)*.85*foot(position.y));gl_Position=page(g,uR-.5);}` }, -16);
  }
  // Its name, painted down the side.
  {
    const c = document.createElement('canvas'); c.width = 64; c.height = 320; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.font = '700 58px "Komorebi",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; [...'こもれび湯'].forEach((ch, i) => g.fillText(ch, 32, 33 + i * 63));
    const tex = new THREE.CanvasTexture(c); tex.anisotropy = 8; const s = new Sheet(); s.card(STACK).set(-.02, stackTop - 2.35).rect(-.19, -1.9, .19, 0, 1);
    raise(s.geometry().setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)), { ...over, depthWrite: false, uniforms: { ...uniformsFor(MID), tName: { value: tex } },
      vertexShader: `varying vec2 vU;${VERTEX}void main(){float yy;vU=uv;vec3 g=land(position,aA.y,yy);vC=vec4(mist(vec2(g.x,.40))*1.05,.7*foot(position.y));gl_Position=page(g,uR-.1);}`,
      fragmentShader: 'uniform sampler2D tName;varying vec4 vC;varying vec2 vU;void main(){gl_FragColor=vec4(vC.rgb,vC.a*texture2D(tName,vU).a);}' }, -15);
  }

  // Now and then a last train, on its way home behind the roofs.
  const train = (() => {
    const s = new Sheet(), CAR = 4.5, GAP = .16, N = 4, y0 = TRACK + .08, H = .78; let x = -(CAR * N + GAP * (N - 1)) / 2;
    const seg = (a, b, lo, hi, tone, light = 0, warm = 0) => { const n = max(1, Math.round((b - a) / .8)), q0 = s.p.length / 3; for (let j = 0; j <= n; j++) for (const y of [lo, hi]) s.put([a + (b - a) * j / n, y0 + y], tone, light, warm); for (let j = 0; j < n; j++) { const q = q0 + j * 2; s.i.push(q, q + 2, q + 3, q, q + 3, q + 1); } };
    for (let c = 0; c < N; c++, x += CAR + GAP) {
      seg(x, x + CAR, .08, H, 1.25); seg(x + .08, x + CAR - .08, H, H + .05, .9, .8); for (const q of [.35, CAR - 1.15]) seg(x + q, x + q + .8, -.02, .08, 1.4); if (c < N - 1) seg(x + CAR, x + CAR + GAP, .12, H - .08, 1.45);
      seg(x + .03, x + CAR - .03, .24, .28, .6, .3);
      for (let i = 0; i < 9; i++) { const door = i % 4 === 2, w = door ? .20 : .31, a = x + .24 + i * .453; seg(a, a + w, door ? .15 : .38, .64, 1, 0, (door ? .62 : .78) + .08 * sin(i * 2.3 + c)); }
      if (c === 1) { seg(x + 2.0, x + 2.06, H, H + .34, 1.2); seg(x + 1.8, x + 2.4, H + .34, H + .37, 1.2); }
    }
    const u = Object.assign(uniformsFor(RAIL), { uAt: { value: 0 }, uMid: { value: 0 } });
    const mesh = raise(s.geometry(), { ...over, depthWrite: false, uniforms: u, fragmentShader: FLAT_COLOUR,
      vertexShader: `uniform float uAt,uMid;${VERTEX}
void main(){float yy,az=uAt-position.x/uR;vec3 g=land(vec3(0.,position.y,0.),az,yy),c=mist(g.xy)*exp(-1.35*aT.x*8.*ABSORB)+MOONLIGHT*.7*aT.z*8.;float warm=aS.x*8.;
 vC=vec4(warm>0.?mix(c,LAMP*warm,.88):c,smoothstep(1.0,.74,abs(az-uMid))*(1.-smoothstep(28.,40.,uTilt)));gl_Position=page(g,uR-.5);}` }, -12);
    flats.pop(); mesh.visible = false; return { u, mesh };
  })();

  const dir = new THREE.Vector3(), face = U.uFace.value;
  const EVERY = 40, RUN = 15, FIRST = 13; let trip = -1, way = 1;
  function runTrain(t) {
    const n = Math.floor((t - FIRST) / EVERY), p = (t - FIRST - n * EVERY) / RUN, on = n >= 0 && p < 1; train.mesh.visible = on; if (!on) return;
    if (trip !== n) { trip = n; train.u.uMid.value = Math.atan2(-face.x, -face.y); way = n % 2 ? -1 : 1; }
    train.u.uAt.value = train.u.uMid.value + way * (1.45 - 2.9 * p);
  }

  return {
    update(t, { camera }) {
      camera.getWorldDirection(dir); const l = hypot(dir.x, dir.z) || 1; face.set(-dir.x / l, -dir.z / l);
      const tilt = U.uTilt.value = Math.asin(max(-1, min(1, -dir.y))) * 180 / PI;
      U.uWarm.value = .25 + .2 * shopLight(Math.atan2(-face.x, -face.y));
      for (const { u, lift } of layers) u.uLift.value = (20.5 - tilt) * lift;
      for (const m of flats) m.visible = tilt < 50;
      runTrain(t);
    },
  };
}
