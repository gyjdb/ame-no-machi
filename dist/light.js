// 灯 — the light. Nothing that shines here ever moves, so its light is laid down once, properly, and kept:
//   ground sheet: how much warm light, moonlight and open sky reach every spot of road, paving and shop floor,
//                 added up from many points on each lamp, so shadows start sharp and soften with distance;
//   three shadow plates: for things that stand up, one each for the shop, the street lamp and the moon.
// Per frame it costs one or two texture reads where the old set-up needed a hundred.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const CASTS = 4, HALF = 7; // layer of everything that throws a shadow; half the width of the block
const MOON = new THREE.Vector3(-12, 11.5, 1.6).normalize();
const PLANES = [.02, .203, .389]; // road, paving, shop floor

/** Every lamp, as the points it is made of. e: strength, soft: metres over which it stays even, low: how well it reaches along the ground. */
function lamps(street) {
  const list = [], add = (set, color, e, soft, low, points) => { const c = new THREE.Color(color).multiplyScalar(e / points.length); for (const p of points) list.push({ set, at: new THREE.Vector4(p[0], p[1], p[2], 1), c, soft, low, face: p[3] ?? 0 }); };
  const row = (n, f) => Array.from({ length: n }, (_, i) => f((i + .5) / n, i));
  // One strong lamp near each run of glass throws the long, readable shadows of the mullions; the ceiling tubes only fill them.
  const disc = (n, x, y, z, r) => row(n, (t, i) => [x + Math.cos(i * 2.4) * r * Math.sqrt(t), y, z + Math.sin(i * 2.4) * r * Math.sqrt(t)]);
  add('tubes', '#ffc67c', 74, .6, .45, disc(12, -.9, 3.0, -1.7, .10));
  add('tubes', '#ffc67c', 30, .6, .5, disc(8, .9, 3.0, -1.5, .09));
  add('inside', '#ffcf8c', 20, 1.2, .8, [-.26, -1.92, -3.62].flatMap((z, j) => [-3.70, -1.92, -.14, 1.64].map((x, i) => [x + ((i + j) % 2 ? .4 : -.4), 3.72, z])));
  // downlights in the canopy: a row of small pools along the front and the side
  add('fixed', '#ffb566', 26, .4, 4, [...row(10, (t, i) => [-4.55 + i * .8, 3.28, 1.30]), ...row(5, (t, i) => [3.18, 3.28, .25 - i * .9])]);
  // the lit sign, a long soft lantern above the road
  add('fixed', '#ffe0ac', 13, 1.4, .30, [...row(14, (t, i) => [-4.9 + 8 * t, 3.55 + (i % 3) * .28, 1.09, 1]), ...row(9, (t, i) => [3.27, 3.55 + (i % 3) * .28, .9 - 5.6 * t, 2])]);
  // street lamp
  add('fixed', '#ffbd70', 84, .6, 3.2, disc(16, street.lamp.x, street.lamp.y, street.lamp.z, .11));
  // drinks machines
  add('fixed', '#9cf0c8', 7, .5, .6, row(8, (t, i) => [-6.55 + (i % 4) * .5, .7 + Math.floor(i / 4) * .8, .46, 1]));
  // the lamp at the back door
  add('fixed', '#ffac54', 12, .4, 1.4, disc(4, .99, 2.62, -5.42, .05));
  return list;
}

export function buildLight(k, scene, street, shop) {
  const { uniforms: U, world } = k;
  const S = 2048, half = { type: THREE.HalfFloatType, depthBuffer: false };
  const sheet = new THREE.WebGLRenderTarget(S, S, { ...half, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 });
  const sky = new THREE.WebGLRenderTarget(S / 2, S / 2, { ...half });
  U.tGround = { value: sheet.texture }; U.tSky = { value: sky.texture };

  // ---------------------------------------------------------------- the ground sheet
  // A lamp's shadow on a flat floor is the model itself, pressed onto that floor: no shadow map, no bias, no steps.
  const pressU = { uL: { value: new THREE.Vector4() }, uH: { value: 0 } };
  const pressed = new THREE.ShaderMaterial({ side: THREE.BackSide, // half the work; so whatever throws a shadow must be a closed shape
     depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: pressU,
    vertexShader: /* glsl */`uniform vec4 uL;uniform float uH;varying float vY;
void main(){vec4 w=modelMatrix*vec4(position,1.);vY=w.y;float q=1.;vec2 g=w.xz-uL.xz*(w.y-uH)/uL.y;
 if(uL.w>.5){q=uL.y-w.y;g=uL.xz*q+(w.xz-uL.xz)*(uL.y-uH);}
 gl_Position=vec4(g/${HALF.toFixed(1)},q-.03,q);}`,
    fragmentShader: `uniform float uH;varying float vY;void main(){if(vY<uH+.06)discard;gl_FragColor=vec4(0.);}` });
  const levels = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: {}, vertexShader: `varying float vY;void main(){vec4 w=modelMatrix*vec4(position,1.);vY=w.y;gl_Position=vec4(w.xz/${HALF.toFixed(1)},w.y>.44?2.:-w.y*2.,1.);}`, fragmentShader: `varying float vY;void main(){gl_FragColor=vec4(vY);}` });
  const eye = new THREE.OrthographicCamera(); eye.layers.set(CASTS);
  let work = null;
  function open() {
    const small = { ...half, minFilter: THREE.LinearFilter };
    work = { queue: [], mask: new THREE.WebGLRenderTarget(S, S, { depthBuffer: false, format: THREE.RedFormat }), small: new THREE.WebGLRenderTarget(S / 2, S / 2, { depthBuffer: false, format: THREE.RedFormat }), level: new THREE.WebGLRenderTarget(S, S, { ...half, depthBuffer: true, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }),
      fixed: new THREE.WebGLRenderTarget(S, S, small), shut: new THREE.WebGLRenderTarget(S, S, small), ajar: new THREE.WebGLRenderTarget(S, S, small) };
    const quad = (fragmentShader, uniforms, blending) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader, uniforms, depthTest: false, depthWrite: false, transparent: true, blending }));
    work.lay = quad(/* glsl */`varying vec2 vUv;uniform sampler2D tMask,tLevel;uniform vec4 uL;uniform vec3 uC;uniform vec4 uP;uniform vec2 uRange;
void main(){float y=texture2D(tLevel,vUv).r;if(y<uRange.x||y>=uRange.y)discard;float m=texture2D(tMask,vUv).r;if(m<=0.)discard;
 if(uL.w<.5){gl_FragColor=uP.w>0.?vec4(m*uP.w):vec4(0.,0.,0.,m*uC.r);return;}
 vec3 d=uL.xyz-vec3((vUv.x*2.-1.)*${HALF.toFixed(1)},y,(vUv.y*2.-1.)*${HALF.toFixed(1)});float r2=dot(d,d),c=max(d.y,0.)/sqrt(r2);
 float from=uP.z<.5?c:max(.18,uP.z<1.5?-d.z/sqrt(r2)*1.4:-d.x/sqrt(r2)*1.4);
 gl_FragColor=vec4(uC*m*pow(c,uP.y)*from/(uP.x*uP.x+r2),0.);}`,
      { tMask: { value: work.mask.texture }, tLevel: { value: work.level.texture }, uL: pressU.uL, uC: { value: new THREE.Color() }, uP: { value: new THREE.Vector4() }, uRange: { value: new THREE.Vector2() } }, THREE.CustomBlending);
    Object.assign(work.lay.material, { blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    work.join = quad(/* glsl */`varying vec2 vUv;uniform sampler2D tFixed,tShut,tAjar;uniform float uOpen;void main(){gl_FragColor=texture2D(tFixed,vUv)+mix(texture2D(tShut,vUv),texture2D(tAjar,vUv),uOpen);}`,
      { tFixed: { value: work.fixed.texture }, tShut: { value: work.shut.texture }, tAjar: { value: work.ajar.texture }, uOpen: { value: 0 } }, THREE.NoBlending);
    // [which planes, laid into which plate]: only the lamps right behind the glass care whether the doors are open.
    const PLAN = { fixed: [[0, 'fixed'], [1, 'fixed']], inside: [[0, 'fixed'], [1, 'fixed'], [2, 'fixed']], tubes: [[0, 'shut'], [1, 'shut'], [2, 'fixed'], [0, 'ajar'], [1, 'ajar']] };
    for (const l of lamps(street)) for (const [p, into] of PLAN[l.set]) work.queue.push({ ...l, p, into, door: into === 'ajar' });
    // The moon behind thin cloud, a few degrees wide; and the whole dome of the sky for the soft dark under things.
    for (let i = 0; i < 12; i++) { const a = i * 2.4, r = .035 * Math.sqrt((i + .5) / 12); for (const p of [0, 1]) work.queue.push({ at: new THREE.Vector4(MOON.x + Math.cos(a) * r, MOON.y, MOON.z + Math.sin(a) * r, 0), c: new THREE.Color(1 / 12, 0, 0), p, into: 'fixed' }); }
    for (let i = 0; i < 28; i++) { const a = i * 2.39996, r = Math.sqrt((i + .5) / 28) * .97, y = Math.sqrt(1 - r * r); for (const p of [0, 1, 2]) work.queue.push({ at: new THREE.Vector4(Math.cos(a) * r, Math.max(y, .12), Math.sin(a) * r, 0), c: new THREE.Color(), sky: 1 / 28, p, into: 'sky' }); }
    work.queue.sort((a, b) => (a.into === 'sky') - (b.into === 'sky')); // taken from the end: first the sky, then the lamps
  }
  const clear = new THREE.Color();
  function begin(renderer, color, alpha) { renderer.getClearColor(clear); const a = renderer.getClearAlpha(); renderer.setClearColor(color, alpha); return () => renderer.setClearColor(clear, a); }
  const doorway = { l: 0, r: 0 };
  /** Lay down a few more points of light. Returns true once everything is lit. */
  function step(renderer, budget = 6) {
    if (done) return true;
    const back = renderer.getRenderTarget(), over = scene.overrideMaterial;
    if (!work) {
      open(); world.traverse(o => { if (o.isMesh && o.castShadow) o.layers.enable(CASTS); });
      const restore = begin(renderer, 0x000000, 0); for (const t of [work.fixed, work.shut, work.ajar, sky, sheet]) { renderer.setRenderTarget(t); renderer.clear(); }
      scene.overrideMaterial = levels; eye.layers.set(0); renderer.setRenderTarget(work.level); renderer.clear(); renderer.render(scene, eye); eye.layers.set(CASTS); scene.overrideMaterial = over; restore(); plates(renderer);
    }
    const restore = begin(renderer, 0xffffff, 1), u = work.lay.material.uniforms, L = shop.doorLeft.position, Rr = shop.doorRight.position; doorway.l = L.x; doorway.r = Rr.x;
    for (; budget > 0 && work.queue.length; budget--) {
      const q = work.queue.pop(); pressU.uL.value.copy(q.at); pressU.uH.value = PLANES[q.p];
      L.x = q.door ? .20 - .93 : .20; Rr.x = q.door ? 1.27 + .93 : 1.27; scene.overrideMaterial = pressed; const mask = q.into === 'sky' ? work.small : work.mask; renderer.setRenderTarget(mask); renderer.clear(); renderer.render(scene, eye); scene.overrideMaterial = over;
      u.tMask.value = mask.texture; u.uC.value.copy(q.c).multiplyScalar(q.w ?? 1); u.uP.value.set(q.soft ?? 1, q.low ?? 1, q.face ?? 0, q.sky ?? 0); u.uRange.value.set([-1, .1, .3][q.p], [.1, .3, 9][q.p]);
      renderer.setRenderTarget(q.into === 'sky' ? sky : work[q.into]); work.lay.render(renderer);
    }
    L.x = doorway.l; Rr.x = doorway.r; shop.doorLeft.updateMatrixWorld(); shop.doorRight.updateMatrixWorld(); restore();
    if (!work.queue.length) { done = true; join(renderer, 0); work.mask.dispose(); work.small.dispose(); work.level.dispose(); work.lay.dispose(); }
    else if (++shown % 6 === 0) join(renderer, 0); // what is lit so far
    renderer.setRenderTarget(back); return done;
  }
  let done = false, joined = -1, shown = 0;
  function join(renderer, open) { joined = open; work.join.material.uniforms.uOpen.value = open; const back = renderer.getRenderTarget(); renderer.setRenderTarget(sheet); work.join.render(renderer); renderer.setRenderTarget(back); }

  // ---------------------------------------------------------------- three shadow plates
  const plate = size => { const t = new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat }); t.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType); t.depthTexture.compareFunction = THREE.LessEqualCompare; t.depthTexture.magFilter = t.depthTexture.minFilter = THREE.LinearFilter; return t; };
  const views = [
    { map: 'tShadeShop', mat: 'uShadeShop', size: 1536, cam: new THREE.PerspectiveCamera(118, 1.5, .5, 14), from: [-.7, 3.05, -1.5], to: [.6, .9, 1.6] },
    { map: 'tShadeLamp', mat: 'uShadeLamp', size: 1024, cam: new THREE.PerspectiveCamera(128, 1, .3, 9), from: [street.lamp.x, street.lamp.y, street.lamp.z], to: [street.lamp.x - .01, 0, street.lamp.z] },
    { map: 'tShadeMoon', mat: 'uShadeMoon', size: 2048, cam: new THREE.OrthographicCamera(-11, 11, 11, -11, 1, 40), from: MOON.clone().multiplyScalar(19.5).toArray(), to: [0, 0, 0] },
  ];
  for (const v of views) { v.rt = plate(v.size); U[v.map] = { value: v.rt.depthTexture }; U[v.mat] = { value: new THREE.Matrix4() }; v.cam.layers.set(CASTS); v.cam.position.set(...v.from); v.cam.lookAt(...v.to); v.cam.updateProjectionMatrix(); v.cam.updateMatrixWorld(); U[v.mat].value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(v.cam.projectionMatrix).multiply(v.cam.matrixWorldInverse); }
  const blind = new THREE.ShaderMaterial({ side: THREE.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 3, vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'void main(){gl_FragColor=vec4(1.);}' });
  function plates(renderer) { const over = scene.overrideMaterial; scene.overrideMaterial = blind; for (const v of views) { renderer.setRenderTarget(v.rt); renderer.clear(); renderer.render(scene, v.cam); } scene.overrideMaterial = over; }

  return {
    step, brushes: [levels, pressed, blind], get done() { return done; },
    /** The sliding doors carry their shadows with them. */
    update(renderer, open) { if (done && Math.abs(open - joined) > .02 || done && open !== joined && (open === 0 || open === 1)) join(renderer, open); },
    /** After a lost context: light everything again. */
    relight() { done = false; joined = -1; work = null; },
    dispose() { [sheet, sky, ...views.map(v => v.rt), ...(work ? [work.fixed, work.shut, work.ajar, work.mask, work.small, work.level] : [])].forEach(t => t.dispose()); },
  };
}

/** The same light, for the ink: everything the shared material needs to be lit. */
export const LIGHT = /* glsl */`
uniform sampler2D tGround,tSky;uniform highp sampler2DShadow tShadeShop,tShadeLamp,tShadeMoon;uniform mat4 uShadeShop,uShadeLamp,uShadeMoon;uniform vec3 uLampPos;
// Four soft reads on a small disc, turned a little for every pixel and every pull.
float shade(sampler2DShadow m,mat4 M,vec3 p,float r){vec4 q=M*vec4(p,1.);q.xyz/=q.w;if(q.w<=0.||q.x<0.||q.y<0.||q.x>1.||q.y>1.||q.z>1.)return 1.;
 float a=6.2831853*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uTurn*.618034);vec2 e=vec2(cos(a),sin(a))*r,g=vec2(-e.y,e.x);
 return (texture(m,vec3(q.xy+e*.353553,q.z))+texture(m,vec3(q.xy-e*.451542+g*.413648,q.z))+texture(m,vec3(q.xy+e*.069116-g*.787543,q.z))+texture(m,vec3(q.xy+e*.569143+g*.742341,q.z)))*.25;}
// Bokashi: light is laid down in two soft-edged washes rather than a hard ramp.
float bokashi(float d){return .58*smoothstep(-.06,.30,d)+.42*smoothstep(.34,.92,d);}
// Blue and amber are two blocks: where the warm one prints strongly the blue one is wiped back, so they never mix to grey.
vec3 twoBlocks(vec3 cold,vec3 warm){return cold*(1.-.72*smoothstep(0.,1.5,warm.r))+warm;}
/** All light arriving at a surface that is not in the shop. */
vec3 lightAt(vec3 p,vec3 n){
 vec3 L=mix(vec3(.012,.027,.074),vec3(.118,.262,.520),n.y*.5+.5); // the wash of the night
 if(n.y>.6&&p.y<.46&&p.y>-.03){vec2 uv=(p.xz+7.)/14.;vec4 g=texture2D(tGround,uv);float o=texture2D(tSky,uv).r;
  bool road=p.y<.1;g.rgb*=road?.66*smoothstep(.35,2.6,g.r)*vec3(1.,1.05,.72):vec3(1.3,1.17,1.0); // amber on blue asphalt would turn to plum: the road's amber is mixed with a little more yellow
  return twoBlocks(L*mix(.42,1.05,o)+vec3(.60,.94,1.36)*g.a,g.rgb);}
 float m=bokashi(dot(n,vec3(-0.7187,0.6887,0.0958)));if(m>.01)L+=vec3(.66,1.02,1.46)*m*shade(tShadeMoon,uShadeMoon,p+n*.03,.0016);
 if(p.y<-.03)return L;
 vec3 W=vec3(0.);
 vec3 d;float l,e;
 // Out of the shop: a broad warm front, low on things near the glass.
 float out_=p.y>3.9?0.:max(smoothstep(.6,1.,p.z)*smoothstep(-5.6,-4.4,p.x)*smoothstep(4.6,2.6,p.x),smoothstep(2.7,3.1,p.x)*smoothstep(-5.2,-3.9,p.z)*smoothstep(3.2,1.,p.z));
 if(out_>.003){d=vec3(clamp(p.x,-4.2,2.2),2.35,-.3)-p;if(p.x>2.9)d=vec3(2.2,2.35,clamp(p.z,-3.8,.2))-p;l=length(d);e=bokashi(dot(n,d/l))*smoothstep(3.9,3.0,p.y)*out_;
  if(e>.003)W+=vec3(1.,.60,.26)*9.*e/(1.6+l*l)*shade(tShadeShop,uShadeShop,p+n*.03,.0045);
  // Canopy downlights: a long lamp, near enough to need no shadow.
  if(p.y<3.29){d=vec3(clamp(p.x,-4.7,2.8),3.29,1.30)-p;if(p.x>2.95&&p.z<1.3)d=vec3(3.18,3.29,clamp(p.z,-3.5,.4))-p;l=length(d);W+=vec3(1.,.55,.20)*.85*bokashi(dot(n,d/l))*pow(max(d.y/l,0.),3.)/(.10+l*l)*step(-4.9,p.x);}}
 // The lit sign, on the canopy, the corners and the poles beside it.
 if(p.y>1.8&&p.y<6.){float near=smoothstep(1.8,2.8,p.y);
  if(p.z>1.06){d=vec3(clamp(p.x,-4.9,3.1),3.8,1.06)-p;l=length(d);W+=vec3(1.,.72,.40)*3.0*near*bokashi(dot(n,d/l))*smoothstep(0.,.7,-d.z/l)/(1.5+l*l);}
  if(p.x>3.24){d=vec3(3.24,3.8,clamp(p.z,-4.9,1.0))-p;l=length(d);W+=vec3(1.,.72,.40)*3.0*near*bokashi(dot(n,d/l))*smoothstep(0.,.7,-d.x/l)/(1.5+l*l);}}
 // Street lamp.
 d=uLampPos-p;l=length(d);if(l<8.&&d.y>-.3){e=bokashi(dot(n,d/l))*smoothstep(.10,.55,d.y/l);if(e>.003)W+=vec3(1.,.57,.22)*28.*e/(1.+l*l)*shade(tShadeLamp,uShadeLamp,p+n*.03,.006);}
 // Drinks machines, and the lamp at the back door.
 if(p.z>.2&&p.z<.36&&p.y>1.295&&p.y<2.142&&abs(abs(p.x+5.8075)-.4175)<.3695)W+=vec3(.76,1.,.94)*2.2*smoothstep(-.2,.6,max(n.z,n.y)); // inside their two windows (props.js)
 if(p.x<-1.&&p.z>.3){d=vec3(clamp(p.x,-6.6,-5.05),clamp(p.y,.5,1.8),.38)-p;l=length(d);W+=vec3(.40,.90,.62)*.9*bokashi(dot(n,d/l))*smoothstep(-.1,.5,-d.z/l)/(.35+l*l)*smoothstep(4.,2.,l);}
 if(p.z<-4.9){d=vec3(.99,2.66,-5.40)-p;l=length(d);W+=vec3(1.,.46,.12)*4.2*bokashi(dot(n,d/l))*smoothstep(-.25,.5,d.y/l)/(.35+l*l)*smoothstep(5.,2.5,l);}
 return twoBlocks(L,W);}
`;
