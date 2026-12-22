// The wet street, printed in three blocks:
//   1. a planar mirror for the standing puddles, their shores cut like paper;
//   2. a "streak plate": the same mirror pulled into long vertical smears, one per light,
//      then broken by level, hand-cut dashes (the way a cutter breaks a lantern's reflection);
//   3. fine line work: drop rings, shorelines, and the gutter running to its drains.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Standing water, composed by hand: [x, z, radius x, radius z, turn]. Overlapping blobs melt together.
const PUDDLES = [
  // before the entrance
  [-.45, 4.05, .66, .36, 0], [.65, 3.78, 1.00, .60, -.1], [1.75, 3.42, .90, .52, -.15], [2.75, 3.08, .62, .34, 0], [1.30, 4.32, .46, .26, .2],
  // parking bays, where the tyres have worn the asphalt down
  [-5.95, 4.02, .55, .32, 0], [-4.95, 3.80, .86, .54, .1], [-3.95, 3.46, .72, .44, 0], [-3.20, 3.28, .44, .24, 0], [-4.55, 4.36, .44, .22, .1],
  // the corner gutter
  [4.55, 2.55, 1.05, .36, -.12], [5.35, 2.05, .46, .85, .25], [3.55, 2.42, .80, .24, 0],
  // the long one by the front edge, and its neighbour
  [2.55, 6.30, .62, .26, 0], [3.45, 6.06, .70, .34, 0],
  [-3.35, 5.62, .60, .28, 0], [-4.30, 5.90, .84, .44, 0], [-5.25, 6.10, .60, .32, 0], [-4.75, 5.42, .36, .18, .1],
  // the side street
  [5.62, -2.75, .50, .82, .1], [5.30, -3.75, .42, .60, -.2], [5.75, -5.85, .46, .70, .15],
  // runnels that carry them over the rim (weather.js hangs its spillways here)
  [3.62, 6.62, .20, .75, .12], [-4.78, 6.75, .17, .75, 0], [6.86, 5.42, .30, .13, 0], [-6.75, 4.02, .60, .16, 0], [5.80, -6.75, .18, .55, 0],
  // strays
  [-2.05, 4.98, .30, .15, -.1], [-.20, 6.48, .30, .13, 0],  [-6.35, 5.05, .24, .13, 0], [5.02, -.02, .22, .16, .2], [1.95, 5.02, .20, .10, -.1], [5.98, .72, .20, .30, 0],
];

/** Signed distance to the nearest shore in metres (positive = under water), baked once. */
function puddleMap(S = 384) {
  const data = new Uint16Array(S * S), half = 7;
  const blobs = PUDDLES.map(([px, pz, rx, rz, a]) => ({ px, pz, rx, rz, c: Math.cos(a), s: Math.sin(a), reach: Math.max(rx, rz) + 1.2 }));
  const wave = (x, z) => .055 * Math.sin(x * 2.3 + 1.7 * Math.sin(z * 1.9)) + .045 * Math.sin(z * 3.7 + 1.3 * Math.sin(x * 1.6 + 2)) + .022 * Math.sin(x * 6.1 - z * 4.3 + 1) + .05 * Math.sin(x * 1.1 - z * 1.5 + .4);
  for (let j = 0; j < S; j++) {
    const z = (j + .5) / S * 2 * half - half, row = blobs.filter(b => Math.abs(z - b.pz) < b.reach);
    for (let i = 0; i < S; i++) {
      const x = (i + .5) / S * 2 * half - half; let sum = 0;
      for (const { px, pz, rx, rz, c, s, reach } of row) {
        const dx = x - px, dz = z - pz; if (Math.abs(dx) > reach) continue;
        const u = (dx * c + dz * s) / rx, v = (-dx * s + dz * c) / rz, k = Math.sqrt(u * u + v * v);
        const d = k < 1e-3 ? Math.min(rx, rz) : k * (1 - k) / (Math.sqrt(u * u / (rx * rx) + v * v / (rz * rz)) || 1e-4);
        sum += Math.exp(Math.min(Math.max(d, -3), 1) * 9);
      }
      data[j * S + i] = THREE.DataUtils.toHalfFloat(Math.log(sum + 1e-9) / 9 + wave(x, z));
    }
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t;
}

export function buildWater(k, scene, { width = 1440, height = 1024 } = {}) {
  const plateOpt = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const plateA = new THREE.WebGLRenderTarget(480, 128, plateOpt), plateB = new THREE.WebGLRenderTarget(480, 96, plateOpt);
  const shader = {
    uniforms: {
      ...THREE.UniformsUtils.clone(Reflector.ReflectorShader.uniforms), uTime: { value: 0 }, tStreak: { value: null }, tPuddle: { value: null },
      uSky: { value: k.uniforms.uSky.value }, uLampPos: { value: null }, uLampColor: { value: null },
    },
    vertexShader: `uniform mat4 textureMatrix;varying vec4 vUvP;varying vec3 vW;
void main(){vUvP=textureMatrix*vec4(position,1.);vW=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: /* glsl */`uniform sampler2D tDiffuse,tStreak,tPuddle;uniform float uTime;uniform vec3 uSky,uLampPos,uLampColor;varying vec4 vUvP;varying vec3 vW;
${k.GLSL_NOISE}
// One drop at a time per cell: three fine concentric lines that open and fade. xy = slope, z = line.
vec3 drops(vec2 p,vec2 dp,float cell,float t,float odds){
 vec2 c=floor(p/cell);float r=h21(c+3.1),T=t*(.42+.30*r)+r*9.,n=floor(T),f=T-n;
 if(h21(c*1.7+n*7.13)>odds)return vec3(0.);
 vec2 d=p-(c+.5+(h22(c+n*17.3)-.5)*.34)*cell;float l=length(d);vec2 u=d/max(l,1e-3);float w=dot(abs(u),dp)*.85+.0025;
 float R=cell*.33*(1.-(1.-f)*(1.-f)),fade=(1.-f)*sqrt(1.-f)*smoothstep(0.,.05,f);
 float a=smoothstep(w,0.,abs(l-R))+.62*smoothstep(w,0.,abs(l-R*.70))*smoothstep(.10,.25,f)+.34*smoothstep(w,0.,abs(l-R*.43))*smoothstep(.25,.45,f);
 return vec3(u*sin(clamp((l-R)/(cell*.09),-1.,1.)*3.14)*fade*step(l,cell*.48),a*fade);}
// Lens-shaped cuts in staggered rows, always lying level on the page. a = (across, away) in metres.
float lens(vec2 a,float L,float h,float t){a.y+=h*(.42*sin(a.x*1.9/L+t)+.55*vnoise(vec2(a.x/L*.8,a.y/h*.31)+4.));float j=floor(a.y/h),v=abs(fract(a.y/h)-.5)*2.;
 float x=a.x/(L*(.75+.6*h11(j*5.1+2.)))+h11(j*7.3)*13.+t*.06*(h11(j)-.5),i=floor(x),u=abs(fract(x)-.5)*2.;return (1.-u*u)*(.62+.38*h21(vec2(i,j)))-.62*v*v;}
float cutsAt(vec2 a,float k){a+=(vec2(vnoise(a*vec2(5.,16.)*k),vnoise(a*vec2(6.,14.)*k+9.))-.5)*vec2(.10,.035)/k;return .5+.42*(.62*lens(a*k,1.9,.235,uTime*.5)+.38*lens(a*k+17.3,1.05,.13,-uTime*.4))+.34*(vnoise(vec2(a.x*.9,a.y*1.7)*k+uTime*.03)-.5);}
// Two sizes of cut, chosen by distance, so the marks keep the same weight on the page.
float cuts(vec2 a,float dist){float el=clamp(cameraPosition.y/length(cameraPosition),.05,1.);a.y*=clamp(pow(el/.38,.8),.22,1.5);float o=clamp(log2(36./dist)*.5,0.,2.),i=floor(o);a.x/=1.+.45*o;return mix(cutsAt(a,exp2(i)),cutsAt(a,exp2(i+1.)),smoothstep(.35,.65,o-i));}
#define FALL (.70*mix(1.,.72,smoothstep(2.6,6.9,vW.z)*step(1.9,vW.z)))
void main(){
 // Pavements stay dry: kerb block with its rounded corner, and the right-hand verge.
 if(vW.x<4.56&&vW.z<2.13&&!(vW.x>4.06&&vW.z>1.63&&length(vW.xz-vec2(4.06,1.63))>.5))discard;
 if(vW.x>6.35&&vW.z<1.72)discard;
 vec3 toCam=cameraPosition-vW;float dist=length(toCam);vec3 V=toCam/dist;vec2 dp=fwidth(vW.xz);
 vec2 rt=normalize(vec2(viewMatrix[0][0],viewMatrix[2][0])),aw=vec2(rt.y,-rt.x);
 // Page coordinates: columns run straight down the page, rows lie level.
 vec2 pg=vec2(dot(-toCam.xz,rt)/max(dot(-toCam.xz,aw),1.)*length(cameraPosition.xz),dot(vW.xz,aw));
 float fr=pow(1.-clamp(V.y,0.,1.),2.4),near=1.-smoothstep(20.,52.,dist);
 vec2 uv=vUvP.xy/vUvP.w;

 // -- puddles
 float sd=texture2D(tPuddle,(vW.xz+7.)/14.).r,sw=max(fwidth(sd),1e-4);
 float pud=smoothstep(-sw*.6,sw*.6,sd);
 vec3 r1=drops(vW.xz,dp,1.05,uTime,.40),r2=drops(vW.xz+4.71,dp,.62,uTime*1.2,.26);vec2 slope=r1.xy+r2.xy*.7;float ring=r1.z+r2.z*.8;
 float n=cuts(pg,dist);
 vec2 calmUv=uv+slope*.0032*(.4+near)+vec2((smoothstep(.50,.56,n)-.5)*.0016+sin(pg.y*9.+uTime*.8)*.0006,0.);
 const vec2 tx=vec2(.42/1440.,.42/1024.);vec4 m=(texture2D(tDiffuse,calmUv+tx*vec2(1.,2.2))+texture2D(tDiffuse,calmUv+tx*vec2(-2.2,1.))+texture2D(tDiffuse,calmUv+tx*vec2(2.2,-1.))+texture2D(tDiffuse,calmUv+tx*vec2(-1.,-2.2)))*.25;
 vec3 night=mix(vec3(.010,.034,.078),vec3(.028,.082,.150),fr)*(.85+.3*smoothstep(-7.,7.,pg.y));
 vec3 pool=mix(night,min(m.rgb,vec3(1.6))*vec3(.50,.60,.80)+night*.5,clamp(m.a,0.,1.))*(.50+.55*fr);

 // -- wet asphalt: streaks of light, hand cut
 float reach=clamp(46./(dist+8.),.55,2.2),shift=(n-.5)*.011;
 vec4 s=texture2D(tStreak,uv+vec2(shift,0.))*.40+texture2D(tStreak,uv+vec2(shift,.085*reach))*.34+texture2D(tStreak,uv+vec2(shift,-.075*reach))*.26;
 float amt=clamp(s.a,0.,1.),column=smoothstep(.24,.64,vnoise(vec2(pg.x*1.35+3.,pg.y*.06)));
 float lvl=amt*mix(.16,1.,column),T=mix(.90,.33,lvl),e=.012+fwidth(n)*.7;
 float cut=smoothstep(T-e,T+e,n),core=smoothstep(T+.15-e,T+.15+e,n);
 vec3 hue=pow(s.rgb/max(s.a,1e-3),vec3(1.8));
 hue=mix(hue,hue.r*vec3(.80,.21,.05),smoothstep(.76,.92,1.-max(hue.g,hue.b)/max(hue.r,1e-3))); // reds stay vermilion over the blue road
 vec3 light=hue*lvl*(.17+.60*cut+.58*core);
 pool+=hue*amt*mix(.45,1.,column)*(.17+.10*fr);
 // The street lamp leaves its own long column towards whoever is looking.
 vec2 ld=normalize(uLampPos.xz-cameraPosition.xz),lo=uLampPos.xz-vW.xz;float side=dot(lo,vec2(-ld.y,ld.x)),along=dot(lo,ld);
 float want=uLampPos.y*length(V.xz)/max(V.y,.05);side+=(n-.5)*.35;float ll=.85*exp(-pow(side/(.13+.020*abs(along)),2.))*smoothstep(-.35,.5,along)*exp(-pow((along-want)/(want*.55+2.),2.)*.5);
 float lT=mix(.86,.40,ll);light+=uLampColor*vec3(1.,.80,.55)*ll*(.08+.62*smoothstep(lT-e,lT+e,n)+.30*smoothstep(lT+.14-e,lT+.14+e,n));
 vec3 film=vec3(.0045,.0165,.046)+night*(.10+.55*fr)*(.55+.6*vnoise(vW.xz*vec2(.35,.6)+2.))+light*(.74+.78*fr)*FALL;

 pool+=light*.45*FALL;vec3 col=mix(film,pool,pud);
 // Shoreline: one thin pale cut, dropped here and there, and a damp margin outside it.
 float broken=smoothstep(.30,.55,vnoise(vW.xz*1.7+11.));float shore=smoothstep(sw*1.5,0.,abs(sd-sw*.4))*broken;
 float damp=smoothstep(-.16,0.,sd)*(1.-pud);
 col*=1.-.35*damp;
 vec3 pale=vec3(.40,.60,.74);
 // The gutter runs in fine parallel lines towards the nearest drain, faster and fuller as it gets there.
 float gq=9.,gd=9.;if(vW.x<4.3){gq=min(abs(vW.x+1.05),abs(vW.x-3.6));gd=vW.z-2.14;}else if(vW.z<1.5){gq=min(abs(vW.z-.24),min(abs(vW.z+1.82),abs(vW.z+3.6)));gd=vW.x-4.57;}
 float full=smoothstep(3.0,.45,gq),gl=vnoise(vec2((gq+uTime*.55)*1.7,gd*52.+1.1*sin(gq*3.)+1.8*vnoise(vec2(gq*2.4+uTime*.3,3.))));
 float gutter=smoothstep(.60,.74,gl)*smoothstep(.02,.05,gd)*smoothstep(.10+.16*full,.06,gd)*full*step(0.,gd);
 col+=pale*(gutter*(.035+.15*fr)*(.4+.6*near)+shore*(.05+.16*fr)+min(ring,1.)*mix(.05,.15,pud)*(.35+.65*near));
 float cover=mix(mix(.62,.72,damp),.92,pud);
 vec2 ee=smoothstep(vec2(6.975),vec2(6.93),abs(vW.xz));float ed=ee.x*ee.y;
 gl_FragColor=vec4(col*ed,cover*ed);}`,
  };
  const water = new Reflector(new THREE.PlaneGeometry(13.96, 13.96), { textureWidth: width, textureHeight: height, clipBias: .002, shader, multisample: 2 });
  water.rotation.x = -Math.PI / 2; water.position.y = .051; water.layers.set(1); water.renderOrder = 1;
  Object.assign(water.material, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const wu = water.material.uniforms, tex = water.getRenderTarget().texture;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  wu.tStreak.value = plateB.texture; wu.tPuddle.value = puddleMap(); wu.uLampPos = k.uniforms.uLampPos; wu.uLampColor = k.uniforms.uLampColor;

  // The streak plate. Pass one keeps only what glows; pass two drags it down the page.
  const vs = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', plain = { vertexShader: vs, depthTest: false, depthWrite: false };
  const pick = new FullScreenQuad(new THREE.ShaderMaterial({ ...plain, uniforms: { tSrc: { value: tex }, uTx: { value: new THREE.Vector2(1 / width, 1 / height) } },
    fragmentShader: `varying vec2 vUv;uniform sampler2D tSrc;uniform vec2 uTx;
void main(){vec3 a=vec3(0.);for(int i=0;i<4;i++)for(int j=0;j<2;j++){vec3 c=texture2D(tSrc,vUv+vec2((float(j)-.5)*1.5,(float(i)-1.5)*2.)*uTx).rgb;float l=max(c.r,max(c.g,c.b));a+=min(c,vec3(2.))*smoothstep(.16,.75,l);}
 gl_FragColor=vec4(a/8.,1.);}` }));
  const drag = new FullScreenQuad(new THREE.ShaderMaterial({ ...plain, uniforms: { tSrc: { value: plateA.texture } },
    fragmentShader: `varying vec2 vUv;uniform sampler2D tSrc;
void main(){vec3 sum=vec3(0.);float energy=0.,wl=0.,wt=0.;for(int i=-14;i<=14;i++){float t=float(i)/14.;float w=exp(-t*t*2.6);
  for(int j=-1;j<=1;j++){vec3 c=texture2D(tSrc,vUv+vec2(float(j)*.0016,t*.26)).rgb;float l=max(c.r,max(c.g,c.b)),q=w*(j==0?.5:.25);sum+=c*l*q;wl+=l*l*q;energy+=l*q;wt+=q;}}
 // Colour comes from the brightest thing in the column, strength from how much of it there is.
 float a=1.-exp(-energy/wt*8.5);vec3 hue=sum/max(wl,1e-4);gl_FragColor=vec4(hue*a,a);}` }));

  const pull = water.onBeforeRender; let n = 0;
  water.onBeforeRender = function (renderer, ...rest) {
    if (n++ % 2) return;
    pull.call(this, renderer, ...rest);
    const back = renderer.getRenderTarget();
    renderer.setRenderTarget(plateA); pick.render(renderer);
    renderer.setRenderTarget(plateB); drag.render(renderer);
    renderer.setRenderTarget(back);
  };
  scene.add(water);
  return { water, update(t) { wu.uTime.value = t; } };
}
