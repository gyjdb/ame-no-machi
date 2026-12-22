// The block-cutter's kit: one shared "printed paper" material, geometry helpers,
// a label atlas, and the baker that folds thousands of little parts into a few draws.
import * as THREE from 'three';

// 色 — the pigments. Everything in the print is mixed from these.
export const INK = {
  sumi: '#0c1626', ai: '#14294a', aiMid: '#234a72', aiPale: '#5f8fae', asagi: '#8fb8bd',
  mist: '#54809a', washi: '#f3e6cb', gofun: '#fbf3e0',
  andon: '#ffcf87', kohaku: '#f0a24a', shu: '#c9462f', beni: '#b8505a',
  matsu: '#2c5f52', wakatake: '#5fa38c', hiwa: '#a9b665', cha: '#7a5540', nezu: '#7d8c98',
};

const NOISE = /* glsl */`
float h11(float p){p=fract(p*.1031);p*=p+33.33;return fract(p*(p+p));}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vnoise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
`;
export const GLSL_NOISE = NOISE;
// The big shared material reads the same lattice from a texture: identical pattern, but a fraction
// of the shader code, which matters because some drivers take seconds to compile it otherwise.
const NOISE_LOOKUP = /* glsl */`uniform sampler2D uNoise;
${NOISE.slice(0, NOISE.indexOf('float vnoise'))}
float vnoise(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return textureLod(uNoise,(i+f+.5)/256.,0.).r;}
${NOISE.slice(NOISE.indexOf('float fbm'))}`;
function noiseTexture() {
  const N = 256, data = new Uint16Array(N * N), fr = x => x - Math.floor(x);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const px = i < 128 ? i : i - N, py = j < 128 ? j : j - N; let x = fr(px * .1031), y = fr(py * .1031), z = x;
    const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33); x += d; y += d; z += d;
    data[j * N + i] = THREE.DataUtils.toHalfFloat(fr((x + y) * z));
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RedFormat, THREE.HalfFloatType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

// Each surface is a small GLSL body. In scope: c (rgb, linear), glow, s.p (world pos),
// s.n (world normal), s.q (metres on the dominant plane; q.y is height on walls),
// s.d (camera distance), s.fine (1 close by, 0 far: fade detail that would shimmer).
const surfaces = [
  { name: 'plain', glsl: 'c*=.955+.09*vnoise(s.q*3.1);' },
];
export function registerSurface(name, glsl) {
  const found = surfaces.findIndex(s => s.name === name);
  if (found >= 0) { surfaces[found].glsl = glsl; return found; }
  surfaces.push({ name, glsl }); return surfaces.length - 1;
}
export const surfaceId = name => {
  const i = surfaces.findIndex(s => s.name === name);
  if (i < 0) throw new Error('unknown surface ' + name);
  return i;
};
registerSurface('concrete', `
 c*=.86+.22*fbm(s.q*2.3);c*=1.-.12*smoothstep(.70,.82,vnoise(s.q*vec2(34.,58.)))*s.fine;`);
registerSurface('wood', `
 float w=vnoise(vec2(s.q.x*.9+vnoise(s.q*1.4)*.6,s.q.y*22.));c*=.80+.30*w;
 c*=1.-.18*smoothstep(.72,.9,vnoise(vec2(s.q.x*2.2,s.q.y*70.)))*s.fine;`);
registerSurface('metal', `
 c*=.90+.16*vnoise(vec2(s.q.x*30.,s.q.y*.7))*s.fine+.05*(1.-s.fine);`);
registerSurface('foliage', `
 c*=.72+.50*vnoise(s.p.xz*7.+s.p.y*5.);c*=mix(.62,1.12,smoothstep(-.2,.9,s.n.y));`);

export function createKit() {
  const world = new THREE.Group();
  const uniforms = {
    uTime: { value: 0 }, uAtlas: { value: null }, uNoise: { value: noiseTexture() }, uRoof: { value: 1 },
    uLampPos: { value: new THREE.Vector3(4.5, 5.0, 4.83) }, uLampColor: { value: new THREE.Color('#ffc987') },
    uShop: { value: new THREE.Color('#ffe9c8') }, uShopPower: { value: 1.12 },
    uSky: { value: new THREE.Color('#3f7096') }, uMist: { value: new THREE.Color('#1d3f5e') },
    uWet: { value: 1 },
  };

  // ---------------------------------------------------------------- material
  const vertexHead = /* glsl */`
attribute vec4 aData;attribute vec2 aAtlas;
varying vec3 vWP;varying vec3 vWN;varying vec4 vData;varying vec2 vAt;`;
  const vertexBody = /* glsl */`
 vWP=(modelMatrix*vec4(transformed,1.)).xyz;vWN=normalize(mat3(modelMatrix)*normal);
 vData=aData;vAt=aAtlas;`;
  const fragmentHead = () => /* glsl */`
uniform float uTime,uRoof,uShopPower,uWet;uniform sampler2D uAtlas;
uniform vec3 uLampPos,uLampColor,uShop,uSky,uMist;
varying vec3 vWP;varying vec3 vWN;varying vec4 vData;varying vec2 vAt;
${NOISE_LOOKUP}
struct Surf{vec3 p;vec3 n;vec2 q;float d;float fine;};
${surfaces.map((s, i) => `void surf${i}(inout vec3 c,inout float glow,in Surf s){${s.glsl}}`).join('\n')}
void applySurface(float id,inout vec3 c,inout float glow,in Surf s){
${surfaces.map((s, i) => `${i ? 'else ' : ''}if(id<${i}.5)surf${i}(c,glow,s);`).join('\n')}
}
// Bokashi: light is laid down in two soft-edged washes rather than a hard ramp.
float bokashi(float d){return .58*smoothstep(-.06,.30,d)+.42*smoothstep(.34,.92,d);}
float shopInside(vec3 p){vec3 a=smoothstep(vec3(-4.80,.30,-4.80),vec3(-4.76,.36,-4.74),p),b=1.-smoothstep(vec3(2.80,3.78,.68),vec3(2.90,3.86,.80),p);
 return a.x*a.y*a.z*b.x*b.y*b.z;}
float underRoof(vec3 p){return step(-5.05,p.x)*step(p.x,3.35)*step(-5.0,p.z)*step(p.z,1.60)*step(p.y,3.36);}`;
  const lambert = /* glsl */`
varying vec3 vViewPosition;
struct LambertMaterial{vec3 diffuseColor;float specularStrength;};
void RE_Direct_Lambert(const in IncidentLight directLight,const in vec3 geometryPosition,const in vec3 geometryNormal,const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in LambertMaterial material,inout ReflectedLight reflectedLight){
 reflectedLight.directDiffuse+=bokashi(dot(geometryNormal,directLight.direction))*directLight.color*BRDF_Lambert(material.diffuseColor);}
void RE_IndirectDiffuse_Lambert(const in vec3 irradiance,const in vec3 geometryPosition,const in vec3 geometryNormal,const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in LambertMaterial material,inout ReflectedLight reflectedLight){
 reflectedLight.indirectDiffuse+=irradiance*BRDF_Lambert(material.diffuseColor);}
#define RE_Direct RE_Direct_Lambert
#define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert`;

  // Opaque parts and decals differ only in blend state, so both run the same compiled program
  // (NoBlending instead of an "opaque" material keeps three.js from specialising it).
  function makeMaterial(decal = false) {
    const m = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true, blending: decal ? THREE.NormalBlending : THREE.NoBlending });
    if (decal) { m.transparent = true; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -1; }
    m.customProgramCacheKey = () => 'ink';
    m.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader.replace('void main() {', vertexHead + '\nvoid main() {')
        .replace('#include <project_vertex>', '#include <project_vertex>\n' + vertexBody);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <lights_lambert_pars_fragment>', lambert)
        .replace('#include <common>', '#include <common>\n' + fragmentHead())
        .replace('#include <color_fragment>', /* glsl */`
 if(vData.z>1.5&&uRoof<.995){float grain=vnoise(vec2(vWP.x*2.1,vWP.z*31.))*.55+h21(floor(gl_FragCoord.xy*.5))*.45;if(grain>uRoof*1.02)discard;}
 #include <color_fragment>
 float inkGlow=vData.x;
 Surf srf;srf.p=vWP;srf.n=normalize(vWN)*(gl_FrontFacing?1.:-1.);srf.d=length(vViewPosition);srf.fine=1.-smoothstep(12.,30.,srf.d);
 vec3 an=abs(srf.n);srf.q=an.y>.7?vWP.xz:(an.x>an.z?vec2(vWP.z,vWP.y):vec2(vWP.x,vWP.y));
 vec4 inkTex=texture2D(uAtlas,vAt);
 if(vAt.x>0.){diffuseColor.rgb*=inkTex.rgb;diffuseColor.a*=inkTex.a;}
 applySurface(vData.y,diffuseColor.rgb,inkGlow,srf);`)
        .replace('#include <envmap_fragment>', /* glsl */`
 {
  vec3 base=diffuseColor.rgb;float in01=shopInside(vWP);
  // The shop is a paper lantern: its light is painted in by position, so none leaks out.
  if(in01>.001){
   float up=srf.n.y;vec3 E=uShop*(.92+.46*smoothstep(-.1,1.,up)+.26*smoothstep(.2,1.,srf.n.z)-.38*smoothstep(0.,1.,-up));
   E*=mix(.62,1.,smoothstep(.35,1.7,vWP.y));E*=1.-.20*smoothstep(1.6,3.9,length((vWP.xz-vec2(-1.,-2.))*vec2(.72,1.)));
   E=mix(E,E*vec3(1.05,.93,.76),smoothstep(1.9,.4,vWP.y)*.55);
   outgoingLight=mix(outgoingLight,base*E*uShopPower,in01*.92);
  }
  // Rain film: skyward faces pick up cool sky, and long amber smears from the lit windows.
  float open=(1.-in01)*(1.-.75*underRoof(vWP))*uWet;
  if(open>.01){
   vec3 V=normalize(cameraPosition-vWP);float up=smoothstep(.55,.95,srf.n.y);
   float fr=pow(1.-saturate(dot(V,srf.n)),3.);
   float road=smoothstep(.075,.055,vWP.y);
   outgoingLight+=uSky*(.030+.24*fr)*up*open*(1.-road)*(.75+.35*vnoise(vWP.xz*1.1));
   if(up>.01){
    vec3 wn=normalize(vec3((vnoise(vWP.xz*9.)-.5)*.10,1.,(vnoise(vWP.xz*7.+3.)-.5)*.22));vec3 R=reflect(-V,wn);
    float tz=(.80-vWP.z)/min(R.z,-1e-3);vec3 hz=vWP+R*tz;
    float inz=step(R.z,-1e-3)*step(0.,tz)*smoothstep(-5.0,-4.5,hz.x)*(1.-smoothstep(2.5,3.1,hz.x))*smoothstep(.2,.7,hz.y)*(1.-smoothstep(3.0,4.3,hz.y));
    float tx=(2.92-vWP.x)/min(R.x,-1e-3);vec3 hx=vWP+R*tx;
    float inx=step(R.x,-1e-3)*step(0.,tx)*smoothstep(-3.9,-3.4,hx.z)*(1.-smoothstep(.4,.9,hx.z))*smoothstep(.2,.7,hx.y)*(1.-smoothstep(3.0,4.3,hx.y));
    outgoingLight+=uShop*(inz+inx)*(.10+.75*fr)*up*uWet*(1.-road)*(.6+.6*vnoise(vec2(vWP.x*14.,vWP.z*2.)));
   }
  }
  // The windows warm the paving at their feet; display cases would otherwise keep the spots off it.
  float wf=smoothstep(-5.3,-4.2,vWP.x)*(1.-smoothstep(2.4,3.8,vWP.x))*step(.85,vWP.z)*exp(-max(vWP.z-.9,0.)*.55),ws=smoothstep(-4.4,-3.2,vWP.z)*(1.-smoothstep(.4,1.5,vWP.z))*step(2.93,vWP.x)*exp(-max(vWP.x-2.95,0.)*.6);
  outgoingLight+=base*vec3(1.,.64,.30)*smoothstep(.3,.95,srf.n.y)*(wf+ws)*.55*(1.-in01)*step(vWP.y,1.2);
  // Outdoors, lit pigment never outshines its paper, so nothing but a lamp can bloom.
  float L=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));outgoingLight*=mix(L>.8?(.8+.2*(1.-exp(-(L-.8)/.2)))/L:1.,1.,in01);
  outgoingLight+=base*inkGlow;
  outgoingLight=mix(outgoingLight,uMist*.30,smoothstep(-1.5,-3.2,vWP.y));
 }`);
    };
    return m;
  }
  const inkMaterial = makeMaterial(), decalMaterial = makeMaterial(true);

  // Descriptors stand in for materials until bake(); they carry pigment, not GPU state.
  const descs = new Map();
  function toon(color, glow = 0, surf = 'plain') {
    const key = color + ':' + glow + ':' + surf;
    if (!descs.has(key)) descs.set(key, { ink: true, color: new THREE.Color(color), glow, surf });
    return descs.get(key);
  }
  /** Self-lit pigment. Strength ~0.8 reads as lit paper, 1.3+ starts to bloom. */
  function lightMaterial(color, strength = 1.2) { return { ink: true, color: new THREE.Color(color), glow: strength, surf: 'plain' }; }
  const asDesc = m => typeof m === 'string' ? toon(m) : m;

  // ---------------------------------------------------------------- atlas
  const ATLAS = 4096, PAD = 6;
  const atlasCanvas = document.createElement('canvas'); atlasCanvas.width = atlasCanvas.height = ATLAS;
  const actx = atlasCanvas.getContext('2d');
  const shelves = []; let shelfY = PAD, atlasFull = 0;
  function reserve(w, h) {
    let best = null;
    for (const s of shelves) if (s.h >= h && s.h <= h * 1.35 + 8 && s.x + w + PAD <= ATLAS && (!best || s.h < best.h)) best = s;
    if (!best) {
      if (shelfY + h + PAD > ATLAS) { atlasFull++; return null; }
      best = { x: PAD, y: shelfY, h }; shelves.push(best); shelfY += h + PAD * 2;
    }
    const r = { x: best.x, y: best.y }; best.x += w + PAD * 2; return r;
  }
  /** Draw arbitrary 2D art into the atlas. draw(ctx,W,H) works in pixels, origin top-left.
   *  opts: px (long side pixels, default 384), glow (0 = lit by the scene), bg:null => transparent decal. */
  function art(w, h, draw, { px = 384, glow = 0, transparent = false, surf = 'plain', tint = '#ffffff' } = {}) {
    const k = px / Math.max(w, h), W = Math.max(4, Math.round(w * k)), H = Math.max(4, Math.round(h * k));
    const r = reserve(W, H);
    if (!r) { console.error('label atlas is full'); return toon('#888888'); }
    const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d');
    ctx.save(); draw(ctx, W, H); ctx.restore();
    if (!transparent) for (const [dx, dy] of [[-PAD, 0], [PAD, 0], [0, -PAD], [0, PAD]]) actx.drawImage(c, r.x + dx, r.y + dy); // bleed for mips
    if (!transparent)
    actx.clearRect(r.x, r.y, W, H); actx.drawImage(c, r.x, r.y);
    return { ink: true, color: new THREE.Color(tint), glow, surf, decal: transparent,
      uv: [r.x / ATLAS, 1 - (r.y + H) / ATLAS, W / ATLAS, H / ATLAS] };
  }
  const GOTHIC = '"Komorebi","KomorebiExtra","Noto Sans SC",sans-serif', MINCHO = '"AmeMincho","Source Han Serif CN","Noto Serif SC",serif';
  /** Simple centred text label. `font` keeps the original's meaning: px size on a 1024-wide sheet. */
  function label(text, w, h, { bg = '#efe9cb', color = '#265955', font = 72, weight = 700, sub = '', border = false, glow = 0, face = GOTHIC, px = 300 } = {}) {
    return art(w, h, (ctx, W, H) => {
      const k = W / 1024;
      if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H); }
      if (border) { ctx.strokeStyle = color; ctx.lineWidth = 9 * k; ctx.strokeRect(18 * k, 18 * k, W - 36 * k, H - 36 * k); }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = color;
      ctx.font = `${weight} ${font * k}px ${face}`; ctx.fillText(text, W / 2, H * (sub ? .42 : .51), 960 * k);
      if (sub) { ctx.font = `500 ${Math.max(32, font * .3) * k}px ${face}`; ctx.fillText(sub, W / 2, H * .78, 930 * k); }
    }, { px, glow, transparent: !bg });
  }

  // ---------------------------------------------------------------- geometry
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const placeholder = new THREE.MeshBasicMaterial({ visible: false });
  /** Add a part. material: '#hex', a descriptor from toon()/lightMaterial()/label()/art(), or a real THREE.Material.
   *  ink: 1 = full key-line, ~.4 = fine line, .02 = none. */
  function mesh(geo, material, x, y, z, parent = world, ink = .4) {
    if (ink === true) ink = 1; else if (ink === false) ink = .4;
    const d = asDesc(material), m = new THREE.Mesh(geo, d.ink ? placeholder : d);
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m);
    if (d.ink) m.userData.desc = d;
    m.userData.ink = ink;
    return m;
  }
  function box(x, y, z, w, h, d, material, parent = world, ink = true) {
    const m = mesh(unitBox, material, x, y, z, parent, ink); m.scale.set(w, h, d); return m;
  }
  const cboxCache = new Map();
  /** Box with chamfered edges (r in world units): catches a line of light. Use for hero objects. */
  function cbox(x, y, z, w, h, d, material, parent = world, ink = true, r = .025) {
    const key = [w, h, d, r].map(v => v.toFixed(3)).join();
    if (!cboxCache.has(key)) {
      const rr = Math.min(r, w * .45, h * .45, d * .45), a = w / 2 - rr, b = h / 2 - rr, s = new THREE.Shape();
      s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b); s.lineTo(-a, b); s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: d - rr * 2, bevelEnabled: true, bevelSize: rr, bevelThickness: rr, bevelSegments: 1, curveSegments: 1 });
      g.translate(0, 0, -(d / 2 - rr)); cboxCache.set(key, g);
    }
    return mesh(cboxCache.get(key), material, x, y, z, parent, ink);
  }
  function cyl(x, y, z, r, h, material, parent = world, n = 16, ink = true) {
    return mesh(new THREE.CylinderGeometry(r, r, h, n), material, x, y, z, parent, ink);
  }
  function tube(points, r, material, parent = world, segments = 24, ink = .6) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    return mesh(new THREE.TubeGeometry(curve, segments, r, 7, false), material, 0, 0, 0, parent, ink);
  }
  /** Pipe that runs straight between points with small rounded elbows (no spline wobble). */
  function pipe(points, r, material, parent = world, bend = .12, ink = .6) {
    const v = points.map(p => new THREE.Vector3(...p)), path = new THREE.CurvePath();
    let from = v[0];
    for (let i = 1; i < v.length; i++) {
      const last = i === v.length - 1, a = v[i - 1], b = v[i];
      if (last) { path.add(new THREE.LineCurve3(from, b)); break; }
      const c = v[i + 1], k = Math.min(bend, a.distanceTo(b) * .45, b.distanceTo(c) * .45);
      const p0 = b.clone().lerp(a, k / a.distanceTo(b)), p1 = b.clone().lerp(c, k / b.distanceTo(c));
      path.add(new THREE.LineCurve3(from, p0)); path.add(new THREE.QuadraticBezierCurve3(p0, b, p1)); from = p1;
    }
    return mesh(new THREE.TubeGeometry(path, v.length * 14, r, 8, false), material, 0, 0, 0, parent, ink);
  }
  function rod(a, b, r, material, parent = world, ink = .5) {
    const av = new THREE.Vector3(...a), bv = new THREE.Vector3(...b), diff = bv.clone().sub(av);
    const m = mesh(new THREE.CylinderGeometry(r, r, diff.length(), 7), material, ...av.clone().add(bv).multiplyScalar(.5).toArray(), parent, ink);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize()); return m;
  }
  function panel(x, y, z, w, h, material, rotation = 0, parent = world, ink = .4) {
    const p = mesh(new THREE.PlaneGeometry(w, h), material, x, y, z, parent, ink); p.rotation.y = rotation; p.castShadow = false; return p;
  }
  function groundPanel(x, y, z, w, d, material, rotation = 0, parent = world, ink = .3) {
    const p = mesh(new THREE.PlaneGeometry(w, d), material, x, y, z, parent, ink); p.rotation.x = -Math.PI / 2; p.rotation.z = rotation; p.castShadow = false; return p;
  }
  /** Tiny axis-aligned block: paver, tile, stud. */
  function item(x, y, z, w, h, d, color, rotation = 0, parent = world) {
    const m = box(x, y, z, w, h, d, color, parent, .4); m.rotation.y = rotation; m.castShadow = false; return m;
  }
  /** Extruded outline: points are [x,y] pairs, depth along +z, centred on z. */
  function prism(points, depth, material, x, y, z, parent = world, ink = true) {
    const s = new THREE.Shape(); points.forEach((p, i) => i ? s.lineTo(...p) : s.moveTo(...p)); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2);
    return mesh(g, material, x, y, z, parent, ink);
  }
  /** Many copies of one shape. list: [{x,y,z,sx,sy,sz,rx,ry,rz,color}]. */
  function instances(geo, list, { glow = 0, surf = 'plain', ink = .4, parent = world, shadow = true } = {}) {
    for (const p of list) {
      const m = mesh(geo, toon(p.color ?? '#ffffff', glow, surf), p.x, p.y, p.z, parent, ink);
      m.scale.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1); m.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0); m.castShadow = shadow;
    }
  }
  /** Things without a key-line and without a mirror image: glass, rain, glows, mist. */
  function veil(o) { o.traverse(c => c.layers.set(1)); return o; }

  // ---------------------------------------------------------------- bake
  const roots = new Set();
  /** A group that will move or fade: baked separately, keeps its own transform. */
  function animated(group, { roof = false } = {}) { roots.add(group); group.userData.roof = roof; return group; }
  let partId = 0;
  function bake() {
    world.updateMatrixWorld(true);
    const lots = new Map();
    const rootOf = o => { for (let p = o; p; p = p.parent) if (roots.has(p)) return p; return world; };
    const parts = [];
    world.traverse(o => { if (o.isMesh && o.userData.desc && !o.userData.final) parts.push(o); });
    for (const o of parts) {
      const root = rootOf(o), d = o.userData.desc, key = [root.uuid, !!d.decal, o.castShadow].join();
      if (!lots.has(key)) lots.set(key, { root, decal: !!d.decal, cast: o.castShadow, list: [] });
      lots.get(key).list.push(o);
    }
    const inv = new THREE.Matrix4(), rel = new THREE.Matrix4(), nm = new THREE.Matrix3();
    let tris = 0;
    for (const { root, decal, cast, list } of lots.values()) {
      const sides = decal ? 2 : 1; let nv = 0, ni = 0; // decals get a second, reversed face so they show from behind
      for (const o of list) { const g = o.geometry, n = g.attributes.position.count; nv += n * sides; ni += (g.index ? g.index.count : n) * sides; }
      const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), dat = new Float32Array(nv * 4), at = new Float32Array(nv * 2), idx = new Uint32Array(ni);
      inv.copy(root.matrixWorld).invert(); let vo = 0, io = 0;
      for (const o of list) {
        const g = o.geometry, d = o.userData.desc, P = g.attributes.position.array, N = g.attributes.normal.array, U = d.uv && g.attributes.uv?.array, n = P.length / 3, sid = surfaceId(d.surf);
        const id = (++partId * .61803398875) % 1, mirrored = o.matrixWorld.determinant() < 0, ink = o.userData.ink + (root.userData.roof && o.userData.ink < 1.5 ? 2 : 0); // +2: dissolves with the roof
        const e = rel.multiplyMatrices(inv, o.matrixWorld).elements, m = nm.getNormalMatrix(rel).elements;
        for (let side = 0; side < sides; side++) {
          const turn = side ? -1 : 1, flip = mirrored !== !!side;
          for (let i = 0; i < n; i++) {
            const j = i * 3, q = (vo + i) * 3, x = P[j], y = P[j + 1], z = P[j + 2], a = N[j], b = N[j + 1], c = N[j + 2];
            pos[q] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[q + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[q + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
            const nx = m[0] * a + m[3] * b + m[6] * c, ny = m[1] * a + m[4] * b + m[7] * c, nz = m[2] * a + m[5] * b + m[8] * c, l = turn / (Math.hypot(nx, ny, nz) || 1);
            nor[q] = nx * l; nor[q + 1] = ny * l; nor[q + 2] = nz * l;
            const dim = side ? .2 : 1; col[q] = d.color.r * dim; col[q + 1] = d.color.g * dim; col[q + 2] = d.color.b * dim;
            const w = (vo + i) * 4; dat[w] = side ? 0 : d.glow; dat[w + 1] = sid; dat[w + 2] = ink; dat[w + 3] = id;
            const k = (vo + i) * 2; at[k] = U ? d.uv[0] + U[i * 2] * d.uv[2] : -1; at[k + 1] = U ? d.uv[1] + U[i * 2 + 1] * d.uv[3] : -1;
          }
          const I = g.index?.array, count = I ? I.length : n;
          for (let i = 0; i < count; i++) { const k = flip ? i - 2 * (i % 3) + 2 : i; idx[io + i] = vo + (I ? I[k] : k); }
          vo += n; io += count;
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aData', new THREE.BufferAttribute(dat, 4)); g.setAttribute('aAtlas', new THREE.BufferAttribute(at, 2));
      g.setIndex(new THREE.BufferAttribute(idx, 1)); tris += ni / 3;
      const out = new THREE.Mesh(g, decal ? decalMaterial : inkMaterial);
      out.castShadow = cast && !decal; out.receiveShadow = true; out.userData.final = true; if (decal) { out.layers.set(1); out.renderOrder = 2; }
      for (const o of list) { while (o.children.length) o.parent.attach(o.children[0]); o.removeFromParent(); }
      root.add(out);
    }
    const tex = new THREE.CanvasTexture(atlasCanvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; uniforms.uAtlas.value = tex;
    if (atlasFull) console.error('label atlas overflow:', atlasFull);
    return { parts: parts.length, draws: lots.size, tris, atlas: Math.round(shelfY / ATLAS * 100) + '%' };
  }

  const kit = {
    THREE, INK, world, uniforms, GLSL_NOISE: NOISE, registerSurface,
    toon, lightMaterial, label, art, GOTHIC, MINCHO,
    mesh, box, cbox, cyl, tube, pipe, rod, panel, groundPanel, item, prism, instances, veil, animated, bake,
    inkMaterial, decalMaterial,
  };
  // Shared pigments, matched to the shop's livery.
  kit.white = toon('#e9dfc6', .02); kit.metal = toon('#71909c', 0, 'metal'); kit.dark = toon('#22364a');
  kit.teal = toon('#2f7f74'); kit.cream = toon('#d8ccae'); kit.pink = toon('#c56a62');
  kit.warmLight = lightMaterial('#ffe0a3', 1.75); kit.coolLight = lightMaterial('#e2f2dc', 1.15);
  // Window glass is almost nothing: a breath of tint. (Rain on the panes lives in weather.js.)
  kit.glass = new THREE.MeshBasicMaterial({ color: '#9fd0cf', transparent: true, opacity: .035, side: THREE.DoubleSide, depthWrite: false });
  return kit;
}
