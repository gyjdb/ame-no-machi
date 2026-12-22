// The town beyond: tatebanko flats — layers of cut and printed paper standing in the rain.
//
// Everything here is backdrop: it is painted far-to-near before the shop, never tests depth, and so can
// never cover it. A flat is not coloured, it is *overprinted*: each layer multiplies indigo onto the mist
// behind it, so where the ink runs out (at its feet, or folded away) it is exactly the mist again.
import * as THREE from 'three';

const TAU = Math.PI * 2, { sin, cos, abs, max, min, PI } = Math;

export function buildTown(k, scene) {
  const { veil, GLSL_NOISE, uniforms } = k;
  let seed = 40187; const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const range = (a, b) => a + (b - a) * rand(), pick = a => a[Math.floor(rand() * a.length)];

  // uFace: unit vector (x,z) from the set toward the viewer. uTilt: degrees the view looks down.
  const U = { uTime: uniforms.uTime, uFace: { value: new THREE.Vector2(.475, .88) }, uTilt: { value: 20.5 } };

  // ---------------------------------------------------------------- the sheet everything is printed on
  // Graded on the page, not in the world: whatever the angle, the picture keeps its dark
  // ichimonji band above, its breath of pale mist behind the roofs, and its deep foot.
  const PAGE = /* glsl */`
uniform float uTime,uTilt;uniform vec2 uFace;
${GLSL_NOISE}
float shown(){return 1.-smoothstep(33.,50.,uTilt);}
float ringNoise(float a,float n,float y){float x=a/6.2831853*n;float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(vnoise(vec2(mod(i,n)*7.13,y)),vnoise(vec2(mod(i+1.,n)*7.13,y)),f);}
// Seen from above there is only the sea of mist, crossed by a few flat, round-ended bands (suyari-gasumi).
float bands(vec2 p){float y=(p.y+1.)*4.6,r0=floor(y-.5),a=0.;for(int j=0;j<2;j++){float r=r0+float(j),h=h11(r*3.7+5.);float s=p.x*.62+h*7.+uTime*.0025*(.5+h)+atan(uFace.x,uFace.y)/6.2831853*7.,i=floor(s);
 for(int n=-1;n<=1;n++){vec2 q=h22(vec2(mod(i+float(n),7.)+9.,r*5.1));float d=length(vec2(max(abs(s-i-float(n)-.5-(q.x-.5)*.5)-.15-.45*q.y,0.)*7.4,y-r-.5))-.46;a=max(a,smoothstep(.02,-.02,d)*smoothstep(-.46,.40,y-r-.5)*step(.42,q.y));}}return a;}
vec3 mistAt(vec2 p){
 vec3 deep=vec3(.0026,.0100,.0350),sea=vec3(.0105,.0400,.0980),haze=vec3(.0440,.1420,.2260),sky=vec3(.0112,.0480,.1260);
 float steep=smoothstep(30.,58.,uTilt);
 float side=.86+.14*cos(p.x*1.5+.7);
 vec3 c=mix(haze*side,sky,smoothstep(.36,.84,p.y));
 c=mix(c,sea,smoothstep(.36,-.20,p.y));c=mix(c,deep,smoothstep(-.10,-1.05,p.y));
 c=mix(c,mix(sea,deep,smoothstep(.1,1.1,length(p*vec2(.8,1.)))),steep*.85);
 if(steep>.01)c*=1.+.30*steep*bands(p);
 // Atenashi-bokashi: the dark of the sky is wiped on by hand, in broad lobes with a soft lower lip.
 if(p.y>.45){float a=atan(-uFace.x,-uFace.y)-p.x*.42+6.2831853;
  float b1=.74+.20*(ringNoise(a,11.,1.)-.5)+.07*(ringNoise(a,31.,4.)-.5),b2=.90+.16*(ringNoise(a+.4,8.,9.)-.5);
  float n=smoothstep(b1-.03,b1+.30,p.y)*.50+smoothstep(b2-.16,b2+.16,p.y)*.80;
  c*=exp(-n*(1.-steep)*vec3(1.25,1.12,.86));}
 return c;}
`;

  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: U,
    vertexShader: `varying vec4 vC;void main(){gl_Position=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position.z=gl_Position.w*.99999;vC=gl_Position;}`,
    fragmentShader: `varying vec4 vC;${PAGE}void main(){gl_FragColor=vec4(mistAt(vC.xy/vC.w),1.);}`,
  }));
  sky.renderOrder = -10; sky.frustumCulled = false; scene.add(veil(sky));

  // ---------------------------------------------------------------- the knife
  // A sheet collects cut shapes. Local x runs to the right as seen from the shop, y is up in metres.
  // Each vertex remembers its card's azimuth, so a card can fold about its foot.
  class Sheet {
    constructor() { this.p = []; this.f = []; this.i = []; this.az = 0; this.top = 0; this.set(0, 0, 1); }
    card(az) { this.az = az; return this; }
    set(x, y, s = 1, m = 1) { this.ox = x; this.oy = y; this.s = s; this.m = m; return this; }
    /** tone: how much ink. glow > 0: lit paper. glow < 0: a fine line, that much heavier than tone, fading with distance. */
    poly(pts, tone, glow = 0) {
      const n = this.p.length / 2, v = pts.map(q => new THREE.Vector2(this.ox + q[0] * this.s * this.m, this.oy + q[1] * this.s));
      for (const q of v) { this.p.push(q.x, q.y); this.f.push(tone, this.top, glow, this.az); }
      if (v.length === 4) this.i.push(n, n + 1, n + 2, n, n + 2, n + 3);
      else for (const t of THREE.ShapeUtils.triangulateShape(v, [])) this.i.push(n + t[0], n + t[1], n + t[2]);
      return this;
    }
    rect(x0, y0, x1, y1, tone, glow) { return this.poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], tone, glow); }
    /** A cut line. w is the true width in metres, whatever the scale of the drawing. */
    line(pts, w, tone, glow, w2 = w) {
      const h = w / this.s / 2, h2 = w2 / this.s / 2, N = pts.length - 1;
      for (let i = 0; i < N; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[i + 1], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
        const a = h + (h2 - h) * i / N, b = h + (h2 - h) * (i + 1) / N;
        this.poly([[ax - nx * a, ay - ny * a], [bx - nx * b, by - ny * b], [bx + nx * b, by + ny * b], [ax + nx * a, ay + ny * a]], tone, glow);
      }
      return this;
    }
    /** A ribbon that follows the ring itself: hills, wires, the viaduct. fn(az) -> [low, high]. */
    ribbon(a0, a1, n, fn, tone, glow = 0, topped = false) {
      const b = this.p.length / 2;
      for (let j = 0; j <= n; j++) { const a = a0 + (a1 - a0) * j / n, [lo, hi] = fn(a, j / n); this.p.push(0, lo, 0, hi); const t = topped ? hi : this.top; this.f.push(tone, t, glow, a, tone, t, glow, a); }
      for (let j = 0; j < n; j++) { const q = b + j * 2; this.i.push(q, q + 2, q + 3, q, q + 3, q + 1); }
      return this;
    }
    geometry() {
      const g = new THREE.BufferGeometry(), n = this.p.length / 2, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { pos[i * 3] = this.p[i * 2]; pos[i * 3 + 1] = this.p[i * 2 + 1]; }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(this.f, 4)); g.setIndex(this.i); return g;
    }
  }

  // ---------------------------------------------------------------- the ink
  // Pop-up fold: flats behind the shop stand, flats that would come between it and the eye lie down.
  // The whole ring also rides up as the eye sinks, so the skyline keeps its place on the page.
  const STAND = /* glsl */`
uniform float uR,uLift,uFoot;
vec3 stand(float x,float y,float az,out float yy){
 vec2 o=vec2(sin(az),cos(az)),t=vec2(-o.y,o.x);float f=dot(o,uFace);
 float up=1.-smoothstep(-.50,.06,f);float th=(1.-up)*1.5708;float h=y-uFoot;
 yy=uFoot+cos(th)*h;float r=uR+sin(th)*h;return vec3(o.x*r+t.x*x,yy+uLift,o.y*r+t.y*x);}`;
  const INK = 'const vec3 ABSORB=vec3(1.32,1.06,.80);';
  const layers = [];
  const uniformsFor = ({ R, foot, lift }) => { const u = { ...U, uR: { value: R }, uFoot: { value: foot }, uLift: { value: 0 } }; layers.push({ u, lift }); return u; };
  const blend = { transparent: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
  const backdrop = { depthWrite: false, depthTest: false, side: THREE.DoubleSide };
  function raise(geometry, material, order) { const m = new THREE.Mesh(geometry, material); m.frustumCulled = false; m.renderOrder = order; scene.add(veil(m)); return m; }

  /** density: ink at the ridge. mist: [gone, full] heights. fall: metres over which each roof's own dark edge melts. */
  function flat(sheet, order, { density, mist, fall, ...ring }) {
    const u = Object.assign(uniformsFor(ring), { uD: { value: density }, uMist: { value: new THREE.Vector2(...mist) }, uFall: { value: fall } });
    return raise(sheet.geometry(), new THREE.ShaderMaterial({ ...backdrop, uniforms: u,
      vertexShader: `attribute vec4 aF;varying vec4 vF;varying vec4 vC;varying vec2 vY;uniform vec2 uFace;${STAND}
void main(){float yy;vec3 w=stand(position.x,position.y,aF.w,yy);vF=aF;vY=vec2(position.y,yy);gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);vC=gl_Position;}`,
      fragmentShader: `uniform float uD,uFall;uniform vec2 uMist;varying vec4 vF;varying vec4 vC;varying vec2 vY;${PAGE}${INK}
void main(){vec3 M=mistAt(vC.xy/vC.w);
 float foot=smoothstep(uMist.x,uMist.y,vY.y);float edge=exp(-max(vF.y-vY.x,0.)/uFall);
 float px=fwidth(vY.x)+1e-5;float tone=vF.x+max(-vF.z,0.)*smoothstep(.075,.026,px);
 foot*=shown();
 float d=uD*tone*foot*(.42+.58*edge);
 vec3 c=M*exp(-d*ABSORB);
 c=mix(c,vec3(1.28,.70,.27)*vF.z,step(.001,vF.z)*.85*smoothstep(.62,.97,foot)*(1.-smoothstep(24.,34.,uTilt)));
 gl_FragColor=vec4(c,1.);}` }), order);
  }

  /** Suyari-gasumi: the flat, round-ended drifts that part one layer from the next. */
  function drift(order, { low, high, alpha, cell, thick, speed = .05, salt = 0, lightness = 1.18, level = .8, ...ring }) {
    const s = new Sheet(); s.ribbon(0, TAU, 120, () => [low, high], 1);
    const u = Object.assign(uniformsFor(ring), { uBand: { value: new THREE.Vector4(low, high, cell, thick) }, uA: { value: new THREE.Vector4(alpha, speed, salt, lightness) }, uLevel: { value: level } });
    return raise(s.geometry(), new THREE.ShaderMaterial({ ...backdrop, ...blend, uniforms: u,
      vertexShader: `attribute vec4 aF;varying vec3 vP;varying vec4 vC;uniform vec2 uFace;uniform float uTilt,uLevel;${STAND}
void main(){float yy;vec3 w=stand(position.x,position.y,aF.w,yy);vP=vec3(aF.w*uR,position.y,(1.-smoothstep(-.62,-.30,dot(vec2(sin(aF.w),cos(aF.w)),uFace)))*(1.-smoothstep(36.,55.,uTilt)));gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
 vec4 m=projectionMatrix*viewMatrix*vec4(-uFace.x*uR,yy+uLift,-uFace.y*uR,1.);gl_Position.y=mix(gl_Position.y,m.y/m.w*gl_Position.w,uLevel);vC=gl_Position;}`,
      fragmentShader: `uniform float uR;uniform vec4 uBand,uA;varying vec3 vP;varying vec4 vC;${PAGE}
void main(){float a=0.;float rows=floor((uBand.y-uBand.x)/uBand.w);float around=floor(6.2831853*uR/uBand.z);float wide=6.2831853*uR/around;
 float r0=floor((vP.y-uBand.x)/uBand.w-.5);
 for(int j=0;j<2;j++){float r=r0+float(j);if(r<0.||r>=rows)continue;float h=h11(r*3.7+uA.z);float y0=uBand.x+(r+.5)*uBand.w;
  float s=vP.x/wide+h*5.+uTime*uA.y*(.6+.8*h)/wide;float i=floor(s);
  for(int n=-1;n<=1;n++){float id=mod(i+float(n),around);vec2 q=h22(vec2(id*1.7+uA.z,r*5.1));if(q.y<.38)continue;
   float c=i+float(n)+.5+(q.x-.5)*.6,L=(.20+.62*q.y)*wide;float dx=max(abs(s-c)*wide-L,0.),dy=vP.y-y0;float R=uBand.w*(.40+.22*q.x);
   float dd=length(vec2(dx,dy))-R;float w=fwidth(vP.y)*1.2+.02;
   float body=smoothstep(w,-w,dd)*smoothstep(-R,R*.85,dy);a=max(a,body*(.6+.4*q.x));}}
 vec3 M=mistAt(vC.xy/vC.w);gl_FragColor=vec4(M*uA.w+vec3(.0012,.0045,.0065),a*uA.x*vP.z);}` }), order);
  }

  // ---------------------------------------------------------------- the pattern book
  const FINE = .030;
  /** Rows of tiles on a roof plane given by its eave (a→b) and ridge (d→c). */
  function tiles(s, a, b, c, d, step, extra = .34, tone = 1) {
    const n = max(3, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)), L = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    for (let i = 1; i < n; i++) s.line([L(a, b, i / n), L(d, c, i / n)], FINE, tone, -extra);
    s.line([L(a, d, .16), L(b, c, .16)], FINE, tone, -extra * .8);
  }
  /** Lattice window; lit > 0 turns it into lamplight behind paper. */
  function windowAt(s, x, y, w, h, lit) {
    if (lit) { w = min(w, 1.25); h = min(h, .86); }
    s.rect(x - w / 2 - .07, y - h / 2 - .07, x + w / 2 + .07, y + h / 2 + .07, 1.05);
    if (lit) {
      s.rect(x - w / 2, y - h / 2, x + w * .17, y + h / 2, .8, lit); s.rect(x + w * .17, y - h / 2, x + w / 2, y + h / 2, .8, lit * .66);
      for (const q of [-.17, .17]) s.line([[x + w * q, y - h / 2], [x + w * q, y + h / 2]], .024, 1.1); s.line([[x - w / 2, y + h * .06], [x + w / 2, y + h * .06]], .020, 1.1);
    } else { s.rect(x - w / 2, y - h / 2, x + w / 2, y + h / 2, .88); for (let i = 1; i < 5; i++) { const q = x - w / 2 + w * i / 5; s.line([[q, y - h / 2], [q, y + h / 2]], .026, .88, -.3); } }
  }
  function antenna(s, x, y, h = 1.7) {
    s.line([[x, y], [x, y + h]], .034, 1.1); for (const [q, w] of [[.0, .62], [.22, .50], [.42, .40]]) s.line([[x - w, y + h - q + .05], [x + w, y + h - q - .05]], .026, 1.1);
  }
  /** Long side to the viewer. Origin: middle of the ridge. */
  function longHouse(s, w, { lit = 0, hip = false, lower = true, aerial = false } = {}) {
    const W = w / 2, rh = 1.95, e = -rh, over = .55, k0 = .35, ins = hip ? 1.7 : .16;
    const a = [-W - over, e], b = [W + over, e], c = [W + over - ins + k0 * .3, 0], d = [-W - over + ins + k0, 0];
    s.rect(-W, e - 8.5, W, e, .56); s.rect(-W, e - .34, W, e, .92);
    const n = w > 6.4 ? 3 : 2, sel = n - 2;
    for (let i = 0; i < n; i++) windowAt(s, -W + w * (i + .5) / n, e - 1.02, w / n * .56, .92, lit && i === sel ? lit : 0);
    if (lower) {
      const y = e - 1.85, a2 = [-W - .75, y - .85], b2 = [W + .75, y - .85], c2 = [W + .15, y], d2 = [-W - .05, y];
      s.poly([a2, b2, c2, d2], .86); tiles(s, a2, b2, c2, d2, .62, .26, .86); s.line([a2, b2], .062, 1.15);
      s.rect(-W + .1, y - 1.2, W - .1, y - .86, .85);
    }
    s.poly([a, b, c, d], 1); tiles(s, a, b, c, d, .58);
    s.line([a, b], .075, 1.32);
    s.poly([[d[0] - .12, -.10], [c[0] + .12, -.10], [c[0] + .20, .20], [c[0] + .02, .17], [d[0] - .02, .17], [d[0] - .20, .20]], 1.32);
    if (!hip) { s.line([a, [d[0] - .05, 0]], .060, 1.25); s.line([b, [c[0] + .05, 0]], .060, 1.25); }
    if (aerial) antenna(s, W * .45, .1);
  }
  /** Gable to the viewer, the roof running back up the page as in an old street view. Origin: front gable peak. */
  function gableHouse(s, w, depth, { lit = 0, lower = true, aerial = false } = {}) {
    const W = w / 2, rh = w * .33, over = .5, dx = depth * .74, dy = depth * .17, E = [W + over, -rh - over * .62], B = [dx, dy], C = [E[0] + dx, E[1] + dy];
    s.poly([[W, -rh - .2], [W + dx - .5, -rh + dy - .3], [W + dx - .5, -rh - 8.5], [W, -rh - 8.5]], .70);
    s.poly([E, C, B, [0, 0]], 1); tiles(s, E, C, B, [0, 0], .58);
    s.line([E, C], .072, 1.3); s.line([[0, 0], B], .115, 1.35); s.line([C, B], .055, 1.2);
    s.poly([[-W, -rh - 8.5], [W, -rh - 8.5], [W, -rh], [0, -.1], [-W, -rh]], .54);
    s.poly([[-W, -rh - .1], [0, -.25], [W, -rh - .1], [W, -rh - .38], [0, -.72], [-W, -rh - .38]], .92);
    windowAt(s, w * .02, -rh - .70, w * .40, .90, lit);
    if (lower) {
      const y = -rh - 1.65, a = [-W - .5, y - .75], b = [W + .5, y - .75], c = [W + .2, y], d = [-W - .1, y];
      s.poly([a, b, c, d], .86); tiles(s, a, b, c, d, .62, .26, .86); s.line([a, b], .062, 1.15); s.rect(-W + .1, y - 1.1, W - .1, y - .76, .8);
    }
    const e0 = [-W - over, -rh - over * .62]; s.line([e0, [0, 0], E], .125, 1.4);
    s.poly([[-.17, -.02], [.17, -.02], [.12, .26], [-.12, .26]], 1.4);
    if (aerial) antenna(s, dx * .6, dy * .6);
  }
  /** Storehouse: thick, blind, one tiny iron-shuttered window. */
  function kura(s, w, { lit = 0 } = {}) {
    const W = w / 2, rh = w * .42;
    s.poly([[-W, -8], [W, -8], [W, -rh], [0, -.1], [-W, -rh]], .44); s.rect(-W, -rh - 1.9, W, -rh - 1.78, .8);
    s.line([[-W - .35, -rh - .22], [0, .06], [W + .35, -rh - .22]], .17, 1.3); windowAt(s, 0, -rh - .35, .62, .72, lit);
  }
  /** Sweeping temple roof: a steep gable riding on wide hips. Origin: middle of the ridge. */
  function grandRoof(s, w, h) {
    const W = w / 2, top = W * .46, hip = W * .60, ym = -h * .44, yb = -h, n = 10, side = [];
    // One continuous curve from ridge end to eave tip, steep above, almost level at the tip.
    for (let i = 0; i <= n; i++) { const t = i / n; side.push([hip + (W - hip) * Math.pow(t, 1.15), ym + (yb - ym) * Math.pow(t, .66) + .13 * h * Math.pow(t, 7)]); }
    const lip = side[n], eave = [[W * .82, yb + .035 * h], [W * .55, yb]];
    s.rect(-W * .66, yb - h * 1.4, W * .66, yb + .06 * h, .60); for (let i = -4; i <= 4; i++) s.rect(i * W * .155 - .06, yb - h * 1.4, i * W * .155 + .06, yb, .92);
    s.rect(-W * .76, yb - h * .11, W * .76, yb + .06 * h, .95);
    const half = [...side, ...eave], hipRoof = [...half.map(q => [-q[0], q[1]]), ...half.slice().reverse()];
    s.poly(hipRoof, 1); for (let i = -13; i <= 13; i++) { const t = i / 13.6; s.line([[t * W * .96, yb + .07 * h * t ** 4], [t * W * .74, yb + (ym - yb) * .42], [t * hip * .98, ym]], FINE, 1, -.30); }
    const g = [[top, 0], [top + (hip - top) * .30, ym * .42], [top + (hip - top) * .72, ym * .82], [hip * 1.03, ym * 1.04]];
    s.poly([...g.map(q => [-q[0], q[1]]), ...g.slice().reverse()], 1.05); for (let i = -9; i <= 9; i++) { const t = i / 9.6; s.line([[t * hip, ym], [t * (top + hip) * .49, ym * .45], [t * top, 0]], FINE, 1.05, -.30); }
    s.line([[-hip, ym * 1.03], [hip, ym * 1.03]], .05, 1.28);
    for (const m of [-1, 1]) { s.line(g.map(q => [m * q[0], q[1]]), .10, 1.38); s.line(side.map(q => [m * q[0], q[1]]), .07, 1.32); s.line([[m * lip[0], lip[1]], ...eave.map(q => [m * q[0], q[1]])], .075, 1.38); }
    s.line([[-W * .56, yb], [W * .56, yb]], .075, 1.38);
    s.poly([[-top - .13 * h, .20 * h], [-top - .05 * h, .09 * h], [top + .05 * h, .09 * h], [top + .13 * h, .20 * h], [top + .07 * h, -.03 * h], [-top - .07 * h, -.03 * h]], 1.42);
  }
  /** Five roofs and a finial. Origin: tip of the finial; h is its full height. */
  function pagoda(s, h) {
    const u = h / 10.6, ink = 1.32; s.line([[0, 0], [0, -2.7 * u]], .055, 1.3 * ink); for (let i = 0; i < 6; i++) s.rect(-(.11 + i * .012) * u, (-.72 - i * .22) * u, (.11 + i * .012) * u, (-.63 - i * .22) * u, 1.3 * ink);
    for (let i = 4; i >= 0; i--) {
      const W = (1.50 + i * .17) * u, y = (-2.35 - i * 1.56) * u, H = .80 * u, B = W * .52, c = [];
      s.rect(-B, y - 1.75 * u, B, y - H * .8, .78 * ink); s.rect(-B * 1.28, y - H * 1.22, B * 1.28, y - H * .8, 1.15 * ink); s.rect(-B * 1.12, y - 1.60 * u, B * 1.12, y - 1.52 * u, 1.2 * ink);
      for (const q of [-1, -.36, .36, 1]) s.rect(q * B - .03 * u, y - 1.7 * u, q * B + .03 * u, y - H, 1.1 * ink);
      for (let j = 0; j <= 9; j++) { const t = j / 9; c.push([-W + (W - .30 * u) * Math.pow(t, .95), y - H + H * Math.pow(t, 1.45) + .26 * u * Math.pow(1 - t, 6)]); }
      s.poly([...c, ...c.map(q => [-q[0], q[1]]).reverse()], 1.12 * ink); s.line([c[0], [-W * .62, y - H * .99], [W * .62, y - H * .99], [W, c[0][1]]], .05, 1.42 * ink);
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
    s.line([0, .14, .28, .42, .56, .70, .84, .95].map(at), h * .055 * s.s, 1.12, 0, h * .016 * s.s);
    s.line([[-.10 * h, -1.2 * h], [0, 0]], h * .06 * s.s, 1.12, 0, h * .055 * s.s);
    const pads = [[.42, .30, -1], [.52, .36, 1], [.63, .30, -1], [.73, .29, 1], [.84, .25, -1], [.95, .22, .2]];
    for (const [t, w, d] of pads) {
      const [x, y] = at(t), cx = x + d * w * h * .42 * range(.8, 1.15), W = w * h * range(.62, .8);
      s.line([[x, y - .05 * h], [cx, y + .01 * h]], .012 * h * s.s, 1.12);
      s.poly([...scallop(cx - W, cx + W, y, .115 * h, 6), [cx + W * .5, y - .022 * h], [cx - W * .5, y - .022 * h]], 1.06);
      s.line([[cx - W * .92, y], [cx - W * .45, y - .016 * h], [cx + W * .5, y - .016 * h], [cx + W * .92, y]], .036, 1.32);
    }
  }
  function round(s, x, y, r, tone, squash = .86) { const q = []; for (let i = 0; i < 15; i++) { const a = i / 15 * TAU; q.push([x + cos(a) * r, y + sin(a) * r * squash]); } s.poly(q, tone); }
  /** Broadleaf crown: overlapping rounds in one colour, so only the outline is cut. Origin: top of the crown. */
  function grove(s, w, h, tone = .95) {
    const n = Math.round(range(6, 8)), heavy = range(-.5, .5);
    s.line([[-w * .05, -h * 2.6], [-w * .02, -h * 1.9], [w * .02, -h * 1.0]], .62 * s.s, tone * .95, 0, .36 * s.s); s.line([[-w * .02, -h * 1.75], [w * .20, -h * 1.15]], .26 * s.s, tone * .95);
    for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1, r = h * range(.25, .36) * (1.15 - .35 * t * t), y = -r * .86 - h * (.08 + .58 * Math.pow(abs(t - heavy * .5) / 1.25, 1.7)); round(s, t * (w / 2 - r * .6), y, r, tone); }
    for (let i = 0; i < 6; i++) { const t = (i + .5) / 6 * 2 - 1; round(s, t * w * .40, -h * (1.16 - .22 * t * t) + range(-.06, .06) * h, h * range(.30, .38), tone); }
    round(s, 0, -h * .88, h * .52, tone, .9); round(s, -w * .22, -h * .92, h * .44, tone); round(s, w * .22, -h * .92, h * .44, tone);
    for (let i = 0; i < 5; i++) { const x = range(-.34, .34) * w, y = -h * range(.42, 1.0), r = h * range(.13, .2), q = []; for (let j = 0; j <= 6; j++) { const a = PI * (.18 + .64 * j / 6); q.push([x + cos(a) * r, y + sin(a) * r * .8]); } s.line(q, FINE, tone, -.30); }
  }
  /** Cedar: a feathered spindle of hanging boughs. Origin: the tip. */
  function cedar(s, h, w) {
    const n = 11, at = t => w * .5 * Math.pow(1 - (1 - t) * (1 - t), .60);
    const edge = (m, off) => { const q = []; for (let i = 0; i < n; i++) { const t = min(1, (i + off) / n), o = at(t) * range(.92, 1.08); q.push([m * o * .86, -h * (t - .035)], [m * o, -h * (t + .018)], [m * o * .70, -h * (t + .010)]); } return q; };
    s.poly([[-.02 * w, 0], ...edge(-1, 1), [-w * .4, -h - 3], [w * .4, -h - 3], ...edge(1, .6).reverse(), [.02 * w, 0]], 1.0);
  }
  function utilityPole(s, h) {
    s.line([[0, -h - 3], [0, 0]], .15 * s.s * 1.6, 1.12, 0, .10 * s.s * 1.6);
    for (const [y, w] of [[-.35, 1], [-1.05, .8]]) { s.line([[-w, y], [w, y]], .062, 1.2); for (const x of [-.9, -.45, .45, .9]) s.line([[x * w, y], [x * w, y + .20]], .045, 1.2); }
    s.rect(.18, -2.5, .72, -1.55, 1.12);
  }
  /** Fire-watch tower: four iron legs, a little roof, a bell. Origin: tip of the roof. */
  function fireTower(s, h) {
    const wAt = y => .62 + (-y - 3.2) * .115, deck = -3.2, seg = 6, H = h - 3.2;
    for (const q of [-1, 1]) s.line([[q * wAt(deck), deck], [q * wAt(-h), -h]], .062, 1.25);
    for (let i = 0; i < seg; i++) { const a = deck - H * i / seg, b = deck - H * (i + 1) / seg; s.line([[-wAt(b), b], [wAt(b), b]], .042, 1.15); s.line([[-wAt(a), a], [wAt(b), b]], .030, 1.05); s.line([[wAt(a), a], [-wAt(b), b]], .030, 1.05); }
    s.rect(-1.05, deck - .1, 1.05, deck + .06, 1.3); s.line([[-1.0, deck + .75], [1.0, deck + .75]], .035, 1.2); for (let i = -4; i <= 4; i++) s.line([[i * .25, deck], [i * .25, deck + .75]], .024, 1.1);
    for (const q of [-.8, .8]) s.line([[q, deck], [q, -1.0]], .045, 1.25);
    s.poly([[-1.25, -1.02], [-.62, -.62], [0, 0], [.62, -.62], [1.25, -1.02]], 1.2); s.line([[-1.28, -1.02], [1.28, -1.02]], .055, 1.4); s.line([[0, 0], [0, .42]], .045, 1.3);
    s.line([[0, -1.0], [0, -1.35]], .024, 1.2); s.poly([[-.2, -1.82], [.2, -1.82], [.15, -1.38], [-.15, -1.38]], 1.4);
  }
  /** Bath-house chimney. Origin: the mouth. */
  function chimney(s, h, w = 1.25) {
    const W = w / 2, b = W * 1.34; s.poly([[-b, -h], [b, -h], [W, 0], [-W, 0]], 1.0); s.poly([[W * .30, 0], [W, 0], [b, -h], [b * .30, -h]], 1.14);
    s.rect(-W * 1.18, -.34, W * 1.18, .06, 1.32); for (const y of [-1.5, -3.1]) { const q = W + (b - W) * -y / h; s.rect(-q * 1.03, y - .12, q * 1.03, y, 1.28); }
    s.line([[b * .72, -h], [W * .72, -.3]], .022, 1.14, -.4);
    s.line([[0, .06], [0, .95]], .03, 1.3);
  }

  // ---------------------------------------------------------------- composing from the hero seat
  const HERO = Math.atan2(9.4, 17.4) + PI;
  /** Azimuth on a ring of radius R that appears at page x (0..1600) from the opening camera. */
  const seen = (x, R) => { const t = (x / 800 - 1) * .378; return HERO - Math.atan(t) - Math.asin(35.6 * t / (R * Math.hypot(1, t))); };
  const wrap = a => Math.atan2(sin(a), cos(a)), bump = (a, c, w) => Math.exp(-((wrap(a - c) / w) ** 2));
  const waves = (a, list) => list.reduce((s, [n, A, ph]) => s + A * sin(n * a + ph), 0);

  /** Clusters of roofs with mist between: 1 inside a cluster, 0 in the open. list: [centre, half width]. */
  const clusters = list => a => { let m = 0; for (const [c, w] of list) m = max(m, 1 - THREE.MathUtils.smoothstep(abs(wrap(a - c)), w * .72, w * 1.12)); return m; };

  // --- hills: two breaths of colour
  const hills = new Sheet(), hills2 = new Sheet();
  const ridgeA = a => -7.6 + waves(a, [[3, 1.1, 1.2], [5, .75, 4.1], [8, .40, .6], [13, .16, 2.]]) + 1.7 * bump(a, seen(1330, 66), .30) - 1.2 * bump(a, seen(700, 66), .24);
  hills.ribbon(0, TAU, 420, a => [-24, ridgeA(a)], 1, 0, true);
  const ridgeB = a => -8.2 + waves(a, [[4, .9, 3.3], [7, .55, 1.], [11, .30, 5.]]) + 1.7 * bump(a, seen(150, 60), .26) + .09 * abs(sin(a * 160)) + .10 * abs(sin(a * 97 + 1));
  hills2.ribbon(0, TAU, 1300, a => [-24, ridgeB(a)], 1, 0, true);

  // --- a row of houses round a ring, in cards
  function row(sheet, { R, cards, s, height, where, jitter, kinds, trees = .15, overlap = .86, aerials = .3 }) {
    const half = R * Math.tan(PI / cards);
    for (let c = 0; c < cards; c++) {
      sheet.card((c + .5) / cards * TAU); const items = [];
      for (let x = -half; x < half;) { const w = range(4.6, 8.2), az = sheet.az - Math.atan((x + w * s / 2) / R); items.push({ x: x + w * s / 2, w, az, kind: rand() < trees ? 'tree' : pick(kinds) }); x += w * s * overlap; }
      for (const q of items) {
        const m = where(q.az), y = height(q.az) + range(-jitter, jitter) - (1 - m) * 1.5; if (m < .12) continue;
        sheet.top = y; sheet.set(q.x, y, s);
        const aerial = rand() < aerials, kind = m < .5 ? 'tree' : q.kind;
        if (kind === 'tree') grove(sheet, q.w * .8, range(2.4, 3.3));
        else if (kind === 'gable') gableHouse(sheet, min(q.w, 5.4), range(4.5, 7), { aerial });
        else if (kind === 'kura') kura(sheet, 3.9);
        else longHouse(sheet, q.w, { hip: kind === 'hip', aerial });
      }
    }
  }
  /** Houses set by hand, in front of their row. A warm window here means somebody is at home: fourteen in the whole town. */
  function homes(sheet, s, height, list) {
    for (const [az, dy, kind, w, lit = 0, aerial = false] of list) {
      sheet.card(az); sheet.top = height(az) + dy; sheet.set(0, sheet.top, s);
      if (kind === 'gable') gableHouse(sheet, w, 5.6, { lit, aerial }); else if (kind === 'kura') kura(sheet, w, { lit }); else if (kind === 'tree') grove(sheet, w, 2.7); else longHouse(sheet, w, { lit, aerial, hip: kind === 'hip' });
    }
  }
  const PAGODA = seen(1452, 52), STACK = seen(236, 40), TOWER = 1.86, TEMPLE = .70, WOOD = 5.55;

  const far = new Sheet(), farH = a => -6.1 + waves(a, [[4, .45, .5], [9, .28, 2.]]) + .5 * bump(a, PAGODA, .16);
  const farAt = clusters([[seen(1400, 52), .27], [seen(60, 52), .24], [seen(560, 52), .13], [2.45, .22], [1.75, .28], [.95, .26], [.25, .22], [5.9, .26], [5.2, .30], [4.75, .10]]);
  // The pagoda stands in its own cedars, half lost.
  for (const [x, h, w] of [[-4.6, 1.5, 1.5], [-3.9, 2.5, 1.7], [-3.1, 3.0, 1.8], [-2.4, 2.0, 1.5], [2.5, 2.3, 1.5], [3.2, 3.3, 1.8], [4.0, 2.8, 1.7], [4.9, 1.9, 1.6]]) { far.card(PAGODA); far.top = farH(PAGODA) + h - .7; far.set(x, far.top, 1); cedar(far, h + 3, w); }
  far.top = farH(PAGODA) + 4.9; far.set(0, far.top, 1); pagoda(far, 6.6);
  for (let i = 0; i < 9; i++) { const h = [1.6, 2.5, 3.4, 2.7, 3.9, 3.2, 2.2, 2.9, 1.7][i]; far.card(WOOD + (i - 4) * .030 + range(-.004, .004)); far.top = farH(WOOD) + h - 1; far.set(0, far.top, 1); cedar(far, h + 2, range(1.6, 2.0)); }
  row(far, { R: 52, cards: 14, s: .30, height: farH, where: farAt, jitter: .3, kinds: ['long', 'gable', 'long', 'hip'], trees: .26, aerials: 0 });

  homes(far, .30, farH, [[seen(1218, 52), -.30, 'gable', 5, .95], [2.30, -.1, 'long', 6, .85], [.98, -.1, 'gable', 5, .9], [5.18, .0, 'long', 6, .85]]);

  const mid = new Sheet(), midH = a => -4.9 + waves(a, [[3, .40, 2.6], [7, .32, .4]]) + .35 * bump(a, STACK, .2);
  const midAt = clusters([[seen(215, 40), .25], [seen(1400, 40), .22], [2.35, .20], [1.62, .30], [.72, .30], [6.05, .26], [5.35, .24]]);
  row(mid, { R: 40, cards: 14, s: .42, height: a => midH(a) + .5, where: midAt, jitter: .28, kinds: ['long', 'gable', 'long'], trees: .22, aerials: .15 });
  mid.card(STACK); mid.top = midH(STACK) + 6.1; mid.set(0, mid.top, .46); chimney(mid, 20); const stackTop = mid.top;
  mid.card(TOWER); mid.top = midH(TOWER) + 5.0; mid.set(0, mid.top, .46); fireTower(mid, 15);
  mid.card(TEMPLE); mid.top = midH(TEMPLE) + 2.6; mid.set(0, mid.top, 1); grandRoof(mid, 9.6, 2.7);
  for (const [a, h] of [[TEMPLE + .15, 4.2], [TEMPLE - .17, 3.4], [WOOD + .1, 4.4]]) { mid.card(a); mid.top = midH(a) + h - 1.2; mid.set(0, mid.top - h, 1, a > TEMPLE && a < 3 ? -1 : 1); pine(mid, h); }
  row(mid, { R: 40, cards: 13, s: .42, height: a => midH(a) - .55, where: a => midAt(a) * (abs(wrap(a - TEMPLE)) < .08 || abs(wrap(a - seen(1400, 40))) < .30 ? 0 : 1), jitter: .30, kinds: ['long', 'gable', 'hip', 'long', 'kura'], trees: .12, aerials: .2 });

  homes(mid, .42, midH, [[seen(292, 40), -.15, 'gable', 5.2, .95], [1.50, -.2, 'gable', 5.2, .95], [6.10, -.1, 'long', 6.4, .9], [2.42, -.1, 'long', 6, .9]]);

  const near = new Sheet(), nearH = a => -3.45 + waves(a, [[3, .40, .9], [5, .30, 2.2]]);
  const nearAt = clusters([[seen(130, 30), .34], [seen(1560, 30), .20], [2.35, .16], [1.65, .26], [.92, .24], [.05, .30], [5.55, .30]]);
  row(near, { R: 30, cards: 13, s: .56, height: a => nearH(a) + .55, where: nearAt, jitter: .30, kinds: ['long', 'gable', 'hip'], trees: .2, aerials: .35 });
  for (const run of [[seen(1486, 30), seen(1600, 30), seen(1730, 30)], [2.62, 2.38, 2.14], [1.84, 1.58, 1.34], [.30, .05, -.20], [5.86, 5.60, 5.34], [seen(34, 30), seen(-110, 30), seen(-260, 30)]]) {
    const top = a => nearH(a) + 1.75;
    for (const a of run) { near.card(a); near.top = top(a); near.set(0, near.top, .56); utilityPole(near, 9); }
    for (let i = 0; i < run.length - 1; i++) for (const [dy, sag] of [[-.08, .34], [-.10, .44], [-.50, .52]]) {
      const a = run[i], b = run[i + 1]; near.ribbon(a, b, 14, (q, t) => { const y = top(a) + (top(b) - top(a)) * t + dy - sag * 4 * t * (1 - t); return [y - .011, y + .011]; }, 1.05);
    }
  }
  row(near, { R: 30, cards: 12, s: .56, height: a => nearH(a) - .75, where: nearAt, jitter: .32, kinds: ['long', 'gable', 'long', 'kura', 'hip'], trees: .1, aerials: .2 });

  homes(near, .56, nearH, [
    [seen(1296, 30), -.55, 'tree', 4.2], [seen(1590, 30), -.15, 'hip', 7.2], [seen(1500, 30), -.55, 'long', 7.0], [seen(1392, 30), -.75, 'gable', 5.4, 1.0, true],
    [seen(-20, 30), -.35, 'long', 7.0], [seen(238, 30), -.75, 'long', 7.4], [seen(108, 30), -.70, 'gable', 5.4, 1.0], [seen(352, 30), -.95, 'hip', 6.4],
    [1.92, -.7, 'long', 7, .95], [1.12, -.7, 'gable', 5.4, .95], [.10, -.6, 'gable', 5.2, 1.0], [5.50, -.7, 'long', 6.6, .95]]);

  // The viaduct: one level line, a few masts.
  const TRACK = -4.7, rail = new Sheet(); rail.top = TRACK;
  rail.ribbon(0, TAU, 180, () => [TRACK - .36, TRACK], 1); rail.ribbon(0, TAU, 180, () => [TRACK - .02, TRACK + .05], 1.35);
  for (let i = 0; i < 46; i++) { rail.card(i / 46 * TAU); rail.set(0, TRACK, 1); rail.rect(-.16, -8, .16, -.3, .8); if (i % 2) { rail.line([[0, 0], [0, 1.75]], .05, 1.1); rail.line([[-.0, 1.55], [.62, 1.55]], .035, 1.1); } }
  rail.ribbon(0, TAU, 360, a => { const y = TRACK + 1.42 - .10 * abs(sin(a * 11.5)); return [y, y + .028]; }, .9);

  flat(hills, -9.6, { R: 68, foot: -24, lift: .90, density: .34, mist: [-15, -6.8], fall: 5 });
  flat(hills2, -9.4, { R: 60, foot: -24, lift: .80, density: .50, mist: [-13, -7.4], fall: 4 });
  drift(-9.2, { R: 58, foot: -24, lift: .78, low: -12, high: -8.0, cell: 16, thick: .9, alpha: .55, salt: 3 });
  flat(far, -9, { R: 52, foot: -20, lift: .70, density: .80, mist: [-9.6, -5.6], fall: 2.2 });
  drift(-8.8, { R: 48, foot: -20, lift: .66, low: -11.2, high: -6.6, cell: 13, thick: .8, alpha: .6, salt: 11, level: .6 });
  flat(mid, -8.6, { R: 40, foot: -18, lift: .55, density: 1.25, mist: [-9.0, -4.8], fall: 2.4 });
  drift(-8.4, { R: 37, foot: -18, lift: .50, low: -10.4, high: -6.2, cell: 11, thick: .7, alpha: .6, salt: 23, level: .45 });

  // Smoke: one flat ribbon of paler paper, leaning with the rain.
  {
    const s = new Sheet(), n = 60; s.card(STACK);
    for (let j = 0; j <= n; j++) { const t = j / n, x = -9.2 * Math.pow(t, 1.25), y = stackTop + .25 + 1.75 * Math.pow(t, .55) + .16 * sin(t * 9), w = .10 + .85 * Math.pow(t, .8); s.p.push(x, y - w * .5, x, y + w * .5); s.f.push(t, 0, 0, STACK, t, 1, 0, STACK); }
    for (let j = 0; j < n; j++) { const q = j * 2; s.i.push(q, q + 2, q + 3, q, q + 3, q + 1); }
    const u = uniformsFor({ R: 40, foot: -18, lift: .55 });
    raise(s.geometry(), new THREE.ShaderMaterial({ ...backdrop, ...blend, uniforms: u,
      vertexShader: `attribute vec4 aF;varying vec4 vC;varying vec2 vS;uniform vec2 uFace;${STAND}
void main(){float yy;vec3 w=stand(position.x,position.y,aF.w,yy);vS=aF.xy;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);vC=gl_Position;}`,
      fragmentShader: `varying vec4 vC;varying vec2 vS;${PAGE}
void main(){float t=vS.x,v=vS.y*2.-1.;float n=vnoise(vec2(t*7.-uTime*.10,1.7)),m=vnoise(vec2(t*15.-uTime*.16,6.1));
 v+=(n-.5)*1.1*t+(m-.5)*.4;float half_=.34+.30*n;float e=smoothstep(half_+.10,half_-.06,v)*smoothstep(-half_-.42,-half_+.35,v);
 float a=e*smoothstep(0.,.03,t)*pow(max(1.-t,0.),1.25)*(.75+.25*m);vec3 M=mistAt(vec2(vC.x/vC.w,.42));gl_FragColor=vec4(M*1.05,a*.62*shown());}` }), -8.5);
  }
  // Its name, painted down the side.
  {
    const c = document.createElement('canvas'); c.width = 64; c.height = 320; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.font = '700 58px "Komorebi",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; [...'こもれび湯'].forEach((ch, i) => g.fillText(ch, 32, 33 + i * 63));
    const tex = new THREE.CanvasTexture(c); tex.anisotropy = 8; const u = Object.assign(uniformsFor({ R: 40, foot: -18, lift: .55 }), { tName: { value: tex } });
    const s = new Sheet(); s.card(STACK); s.top = stackTop; s.set(-.02, stackTop - 2.35, 1); s.rect(-.19, -1.9, .19, 0, 1);
    raise(s.geometry().setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)), new THREE.ShaderMaterial({ ...backdrop, ...blend, uniforms: u,
      vertexShader: `attribute vec4 aF;varying vec4 vC;varying vec2 vU;uniform vec2 uFace;${STAND}
void main(){float yy;vec3 w=stand(position.x,position.y,aF.w,yy);vU=uv;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);vC=gl_Position;}`,
      fragmentShader: `uniform sampler2D tName;varying vec4 vC;varying vec2 vU;${PAGE}void main(){gl_FragColor=vec4(mistAt(vec2(vC.x/vC.w,.40))*.95,texture2D(tName,vU).a*.62*shown());}` }), -8.55);
  }

  flat(rail, -8.2, { R: 34.5, foot: -16, lift: .46, density: 1.0, mist: [-7.6, -5.0], fall: 2 });

  // Now and then a last train, on its way home behind the roofs.
  const train = (() => {
    const s = new Sheet(), CAR = 4.5, GAP = .16, N = 4, y0 = TRACK + .08, H = .78; let x = -(CAR * N + GAP * (N - 1)) / 2; s.top = y0 + H;
    for (let c = 0; c < N; c++, x += CAR + GAP) {
      const seg = (a, b, lo, hi, tone, glow = 0) => { const n = max(1, Math.round((b - a) / .8)), q0 = s.p.length / 2; for (let j = 0; j <= n; j++) { const q = a + (b - a) * j / n; s.p.push(q, y0 + lo, q, y0 + hi); s.f.push(tone, s.top, glow, 0, tone, s.top, glow, 0); } for (let j = 0; j < n; j++) { const q = q0 + j * 2; s.i.push(q, q + 2, q + 3, q, q + 3, q + 1); } };
      seg(x, x + CAR, .08, H, 1.25); seg(x + .08, x + CAR - .08, H, H + .05, 1.35); for (const q of [.35, CAR - 1.15]) seg(x + q, x + q + .8, -.02, .08, 1.4); if (c < N - 1) seg(x + CAR, x + CAR + GAP, .12, H - .08, 1.45);
      seg(x + .03, x + CAR - .03, .24, .28, .6);
      for (let i = 0; i < 9; i++) { const door = i % 4 === 2, w = door ? .20 : .31, a = x + .24 + i * .453; seg(a, a + w, door ? .15 : .38, .64, 1, (door ? .62 : .78) + .08 * sin(i * 2.3 + c)); }
      if (c === 1) { seg(x + 2.0, x + 2.06, H, H + .34, 1.2); seg(x + 1.8, x + 2.4, H + .34, H + .37, 1.2); }
    }
    const u = Object.assign(uniformsFor({ R: 34.5, foot: -16, lift: .46 }), { uAt: { value: 0 }, uMid: { value: 0 } });
    const mesh = raise(s.geometry(), new THREE.ShaderMaterial({ ...backdrop, ...blend, uniforms: u,
      vertexShader: `attribute vec4 aF;uniform float uAt,uMid;varying vec4 vF;varying vec4 vC;varying float vA;uniform vec2 uFace;${STAND}
void main(){float yy;float az=uAt-position.x/uR;vec3 w=stand(0.,position.y,az,yy);vF=aF;vA=smoothstep(1.0,.74,abs(az-uMid));gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);vC=gl_Position;}`,
      fragmentShader: `varying vec4 vF;varying vec4 vC;varying float vA;${PAGE}${INK}
void main(){vec3 M=mistAt(vC.xy/vC.w);vec3 c=mix(M*exp(-1.35*vF.x*ABSORB),vec3(1.22,.72,.32)*vF.z,step(.001,vF.z)*.88);gl_FragColor=vec4(c,vA*(1.-smoothstep(28.,40.,uTilt)));}` }), -8.1);
    mesh.visible = false; return { u, mesh };
  })();

  flat(near, -7.8, { R: 30, foot: -16, lift: .42, density: 1.80, mist: [-9.4, -4.4], fall: 2.6 });
  drift(-7.6, { R: 27, foot: -16, lift: .38, low: -11.7, high: -6.4, cell: 10, thick: .75, alpha: .6, salt: 31, level: .45, lightness: 1.25 });

  const dir = new THREE.Vector3(), face = U.uFace.value;
  const EVERY = 40, RUN = 15, FIRST = 13; let trip = -1, way = 1;
  function runTrain(t) {
    const n = Math.floor((t - FIRST) / EVERY), p = (t - FIRST - n * EVERY) / RUN, on = n >= 0 && p < 1; train.mesh.visible = on; if (!on) return;
    if (trip !== n) { trip = n; train.u.uMid.value = Math.atan2(-face.x, -face.y); way = n % 2 ? -1 : 1; }
    train.u.uAt.value = train.u.uMid.value + way * (1.45 - 2.9 * p);
  }

    return {
    update(t, { camera }) {
      camera.getWorldDirection(dir); const l = Math.hypot(dir.x, dir.z) || 1; face.set(-dir.x / l, -dir.z / l);
      const tilt = U.uTilt.value = Math.asin(max(-1, min(1, -dir.y))) * 180 / PI;
      for (const { u, lift } of layers) u.uLift.value = (20.5 - tilt) * lift;
      runTrain(t);
    },
  };
}
