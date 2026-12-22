// The wet street, printed in three blocks:
//   1. a mirror for the standing puddles, their shores cut like paper;
//   2. a streak plate: every light in that mirror drawn out along the road towards the viewer, then cut
//      into level strokes, one flat tone each (the way a cutter breaks a lantern's reflection);
//   3. fine line work: shorelines, the gutter running to its drains, and the rings of single drops.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { NOISE_LOOKUP } from './kit.js';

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

const LEVEL = .051, EDGE = 6.95;

export function buildWater(k, scene) {
  const { uniforms } = k, { tGround } = uniforms;
  const rt = (w, h, depthBuffer = false) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer });
  const mirror = rt(1280, 512, true), glow = rt(384, 40), plate = rt(384, 80);
  mirror.samples = 4; // or thin wires, seen from above, break into dashes
  const u = {
    ...uniforms, tMirror: { value: mirror.texture }, tGlow: { value: glow.texture }, tPlate: { value: plate.texture }, tShore: { value: puddleMap() },
    // All of these belong to the moment the mirror was drawn, so an older image still lies where it should.
    uTo: { value: new THREE.Matrix4() },     // world -> mirror image
    uEye: { value: new THREE.Vector3() },    // the viewer,
    uAway: { value: new THREE.Vector2() },   // and the level direction of the gaze
    uSpan: { value: new THREE.Vector4() },   // the road the plate covers: bearing from, 1/width, distance from, 1/depth
    uRow: { value: new THREE.Vector3() },    // rows of strokes: how many, counted from where, turned how far
    uTall: { value: 1 },                     // height of the page in heights of the mirror image
  };
  const PLATE = /* glsl */`uniform vec4 uSpan;uniform vec3 uRow;uniform sampler2D tPlate;
vec4 lightAt(float x,float z){return texture2D(tPlate,(vec2(x,z)-uSpan.xz)*uSpan.yw);}
float rowAt(float j){return uRow.y*exp(j/uRow.x);} // how far off a row lies,
float onRoad(float x,float z){return x*uRow.y-(uRow.y-uRow.y*uRow.y/z)*uRow.z;} // and a bearing in it as metres along the road, whichever way the viewer has turned
`;
  const BEARING = /* glsl */`uniform vec3 uEye;uniform vec2 uAway;
vec2 bearing(vec2 p){vec2 g=p-uEye.xz;float z=max(dot(g,uAway),1.);return vec2(dot(g,vec2(-uAway.y,uAway.x))/z,z);}`;

  // ------------------------------------------------------------ the road surface
  const outline = new THREE.Shape(); // pavements stay dry: the kerb block with its rounded corner, and the right-hand verge
  outline.moveTo(-EDGE, -2.13); outline.lineTo(4.06, -2.13); outline.absarc(4.06, -1.63, .5, -Math.PI / 2, 0, false);
  for (const p of [[4.56, EDGE], [6.35, EDGE], [6.35, -1.72], [EDGE, -1.72], [EDGE, -EDGE], [-EDGE, -EDGE]]) outline.lineTo(...p);
  const water = new THREE.Mesh(new THREE.ShapeGeometry(outline, 12).rotateX(-Math.PI / 2).translate(0, LEVEL, 0), new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'uniform mat4 uTo;varying vec3 vW,vM;void main(){vW=position;vM=(uTo*vec4(vW,1.)).xyw;gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}',
    fragmentShader: /* glsl */`uniform sampler2D tMirror,tShore,tGround;uniform float uTime;varying vec3 vW,vM;
${NOISE_LOOKUP}${PLATE}${BEARING}
// Two tones of one colour: a broad stroke, and a brighter one cut inside it. Each lies level, runs out to a point
// and takes its light from a single row, a little to one side, swaying. Where the light is weak whole rows stay dark;
// a stroke never breaks into crumbs.
vec3 strokes(float x,float row,float px,float finer,float seed){
 float j=floor(row*finer+seed),v=abs(row*finer+seed-j-.5)*2.,h=h11(j*.731+seed),g=h11(j*1.37+seed),z=rowAt((j+.5-seed)/finer);px*=finer;
 vec4 L=lightAt(x+((fract(h*7.+g*3.)-.5)*.7+.07*sin(uTime*(.35+.5*g)+h*40.))/uRow.y,z);
 vec2 t=clamp(vec2(L.a*(.66+.56*g)-.26,L.a*(.45+.75*h)-.42)*vec2(2.5,2.8),0.,1.);
 t*=(2.-t)*vec2(.46+.58*g,.36+.44*h);t=smoothstep(0.,px*1.5,t+min(t,vec2(px))-v);
 vec3 hue=L.rgb/max(L.a,1e-3);float warm=smoothstep(-.12,.10,hue.r-hue.g);
 return max(hue*hue*mix(vec3(.66,1.,.90),vec3(1.,.86,.66),warm)*mix(.24,.34,warm)*t.x,sqrt(hue)*mix(vec3(.72,1.,.80),vec3(1.,.86,.62),warm)*.90*t.y);}
// The mirror is coarser than the page: smooth each edge along its own run, never across it, so it stays a clean cut.
float tone(vec2 p){return min(dot(textureLod(tMirror,p,0.).rgb,vec3(.3,.6,.1)),1.);}
vec4 clear(vec2 p){
 vec2 px=1./vec2(textureSize(tMirror,0));float a=tone(p+px*vec2(-.5)),b=tone(p+px*vec2(.5,-.5)),c=tone(p+px*vec2(-.5,.5)),d=tone(p+px*.5);
 vec2 run=vec2(a+b-c-d,b+d-a-c);run=clamp(run/(min(abs(run.x),abs(run.y))+.02),-6.,6.)*px;
 return (textureLod(tMirror,p-run*.5,0.)+textureLod(tMirror,p-run*.17,0.)+textureLod(tMirror,p+run*.17,0.)+textureLod(tMirror,p+run*.5,0.))*.25;}
void main(){
 vec3 V=cameraPosition-vW;float dist=length(V);V/=dist;float fr=pow(1.-clamp(V.y,0.,1.),2.4);
 vec2 at=bearing(vW.xz);float row=uRow.x*log(at.y/uRow.y),px=max(fwidth(row),1e-3);
 float level=smoothstep(.15,.7,at.y/uEye.y); // underfoot there is nothing to draw level: the water lies plain
 row+=.5*(vnoise(vec2(at.x*14.,row*.12+uTime*.05))-.5);
 vec4 ground=texture2D(tGround,(vW.xz+7.)/14.);float near=smoothstep(.35,2.6,ground.r); // lamplight pools by the shop; beyond it the road is night

 // -- wet asphalt
 vec3 night=mix(vec3(.010,.034,.090),vec3(.030,.092,.190),fr);
 vec3 film=night*(.22+.66*fr)*(.6+.5*vnoise(vW.xz*vec2(.35,.6)+2.))*mix(.55,1.,ground.a)*(1.-.4*near)+ground.rgb*near*vec3(.034,.031,.012);
 vec3 light=max(strokes(at.x,row,px*2.,1.,1.7),strokes(at.x,row,px*2.,1.62,9.1)*.8)*(.75+.75*fr);
 film+=light;

 // -- puddles: the picture itself, clear, only swaying a little from row to row as a cutter draws it
 float sd=texture2D(tShore,(vW.xz+7.)/14.).r,sw=max(fwidth(sd),1e-4),pud=smoothstep(-sw*.6,sw*.6,sd);
 vec2 uv=vM.xy/vM.z;uv.x+=(vnoise(vec2(row*.55,7.+uTime*.12))-.5)*.011;vec4 m=pud>0.?clear(uv):vec4(0.);
 // Where there is only night to reflect it lies in flat level bands, like the mist beyond.
 float j=floor(row),v=abs(row-j-.5)*2.,w=vnoise(vec2(onRoad(at.x,rowAt(j+.5))*.52+h11(j*.53)*70.+uTime*.1,j*1.9));
 vec3 sky=night*mix(.6,mix(.58,1.02,smoothstep(-px*2.,px*2.,(w-.5)*2.-v)),level);
 // Towards the viewer's shore the picture thins out into strokes and lets the dark water through.
 float deep=smoothstep(-.10,.24,texture2D(tShore,(vW.xz-uAway*.30+7.)/14.).r),lit=mix(deep,smoothstep(-px*2.,px*2.,deep*1.5-.12+(w-.5)*1.1-v),level);
 lit=mix(1.,lit,smoothstep(.04,.22,max(m.r,max(m.g,m.b)))); // but what is dark there anyway simply ends
 sky+=light*.5*(1.-clamp(m.a,0.,1.)); // a lamp's column runs on across the pool
 vec3 pool=mix(sky,m.rgb*vec3(1.,.90,.78),clamp(m.a,0.,1.)*(.66+.34*fr)*lit);
 vec3 col=mix(film,pool,pud);
 // Shoreline: one thin pale cut, dropped here and there except where light falls on it, and a damp margin outside.
 float shore=smoothstep(sw*1.4,sw*.3,abs(sd-sw*.6))*max(smoothstep(.34,.5,vnoise(vW.xz*1.7+11.)),min(light.r*3.,1.)),damp=smoothstep(-.14,0.,sd)*(1.-pud);
 col*=1.-.45*damp;
 // The gutter runs in fine parallel lines towards the nearest drain, faster and fuller as it gets there.
 float gq=9.,gd=9.;if(vW.x<4.3){gq=min(abs(vW.x+1.05),abs(vW.x-3.6));gd=vW.z-2.14;}else if(vW.z<1.5){gq=min(abs(vW.z-.24),min(abs(vW.z+1.82),abs(vW.z+3.6)));gd=vW.x-4.57;}
 float gutter=0.;if(gd<.3&&gq<3.){float full=smoothstep(3.,.45,gq),gl=vnoise(vec2((gq+uTime*.55)*1.7,gd*52.+1.1*sin(gq*3.)+1.8*vnoise(vec2(gq*2.4+uTime*.3,3.))));
  gutter=smoothstep(.62,.68,gl)*smoothstep(.02,.03,gd)*smoothstep(.10+.16*full,.08,gd)*full;}
 col+=vec3(.40,.60,.74)*(gutter*(.04+.15*fr)+shore*(1.-deep)*(.09+.24*fr));
 gl_FragColor=vec4(col,mix(mix(.50,.66,damp),.97,pud));}`,
  }));
  water.renderOrder = 1; scene.add(k.veil(water));

  // Rings of single drops: two or three hair lines, over the finished sheet. Wide in standing water and cut off at its shore, small on the bare road.
  const N = 170, seeds = new Float32Array(N).map((_, i) => (i * .61803398875 + .37) % 1), g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0, 1], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1)); g.instanceCount = N;
  const rings = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, depthTest: false,
    vertexShader: /* glsl */`attribute float aSeed;uniform float uTime;uniform sampler2D tShore;varying vec2 vP,vX;varying float vF,vWet;varying vec3 vC;${k.GLSL_NOISE}${PLATE}${BEARING}
void main(){float T=uTime*(.42+.30*fract(aSeed*7.))+aSeed*19.,n=floor(T);vF=T-n;vec2 r=h22(vec2(n*.83+aSeed*61.,aSeed*41.+n)),c=(r-.5)*13.7;
 float sd=texture2D(tShore,(c+7.)/14.).r;vWet=smoothstep(-.02,.06,sd);float R=mix(.07,.19,vWet)+.10*h11(aSeed*23.+n);
 bool dry=(c.x<4.56+R&&c.y<2.13+R)||(c.x>6.35-R&&c.y<1.72+R)||max(abs(c.x),abs(c.y))+R>${EDGE};
 vP=position.xz;vX=c+vP*R;vec2 at=bearing(c);vec4 L=lightAt(at.x,at.y);vC=mix(vec3(.42,.62,.76),L.rgb/max(L.a,1e-3)*1.1,smoothstep(.2,.8,L.a)*.8);
 gl_Position=dry?vec4(0.,0.,2.,1.):projectionMatrix*viewMatrix*vec4(vX.x,${LEVEL + .004},vX.y,1.);}`,
    fragmentShader: /* glsl */`uniform sampler2D tShore;varying vec2 vP,vX;varying float vF,vWet;varying vec3 vC;${k.OVER}
void main(){float l=length(vP);if(l>1.||behind())discard;if(vWet>.5&&texture2D(tShore,(vX+7.)/14.).r<0.)discard;
 float w=fwidth(l)*.8+.010,q=.95*(1.-(1.-vF)*(1.-vF)),a=smoothstep(w,0.,abs(l-q))+.6*smoothstep(w,0.,abs(l-q*.68))*smoothstep(.1,.3,vF)+.35*smoothstep(w,0.,abs(l-q*.40))*smoothstep(.3,.5,vF);
 gl_FragColor=vec4(inked(vC),laid(min(a,1.)*(1.-vF)*sqrt(1.-vF)*mix(.20,.46,vWet)*(1.-smoothstep(.06,.30,fwidth(l)))));}` }));
  rings.frustumCulled = false; rings.renderOrder = 3; scene.add(k.over(rings));

  // ------------------------------------------------------------ the mirror
  // The set as it looks from under the road, drawn with one flat brush: nobody reads shadows in a puddle.
  const sketch = new THREE.ShaderMaterial({
    vertexColors: true, uniforms: { uAtlas: uniforms.uAtlas, uShop: uniforms.uShop, uShopPower: uniforms.uShopPower, uTint: { value: new THREE.Color() } },
    vertexShader: /* glsl */`attribute vec4 aData;attribute vec2 aAtlas;varying vec3 vP,vN,vC;varying vec2 vA;varying float vGlow;
void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;vN=mat3(modelMatrix)*normal;vC=color;vA=aAtlas;vGlow=aData.x;gl_Position=projectionMatrix*viewMatrix*w;
 // The cat keeps her three colours (props.js paints them in the ink).
 vec3 q=vP-vec3(-1.02,.219,1.22);if(dot(q,q)<.4&&color.r>.6){q=vec3(.943*q.x-.333*q.z,q.y,.333*q.x+.943*q.z)/1.16;
  if(min(length((q-vec3(.10,.215,-.07))/.086),length((q-vec3(.068,.372,.02))/vec3(.066,.066,.09)))<1.)vC=vec3(.50,.185,.05);
  if(min(length((q-vec3(-.075,.225,-.075))/.077),length((q-vec3(-.073,.381,.055))/vec3(.06,.063,.085)))<1.)vC=vec3(.028,.034,.055);}}`,
    fragmentShader: /* glsl */`uniform sampler2D uAtlas;uniform vec3 uShop,uTint;uniform float uShopPower;varying vec3 vP,vN,vC;varying vec2 vA;varying float vGlow;
void main(){vec3 c=vC*uTint,n=normalize(vN);if(vA.x>0.)c*=texture2D(uAtlas,vA).rgb;
 vec3 q=step(vec3(-4.78,.33,-4.77),vP)*step(vP,vec3(2.85,3.82,.74));float in_=q.x*q.y*q.z;
 vec3 E=mix(mix(vec3(.012,.022,.05),vec3(.05,.10,.18),n.y*.5+.5)+vec3(.12,.17,.22)*max(dot(n,vec3(-.46,.76,.46)),0.)+vec3(.20,.12,.05)*smoothstep(3.2,1.,vP.z)*step(.8,vP.z)*step(vP.x,3.6)*step(vP.y,2.),
  uShop*uShopPower*(.92+.46*max(n.y,0.)+.26*max(n.z,0.)-.38*max(-n.y,0.))*mix(.62,1.,smoothstep(.35,1.7,vP.y)),in_);
 if(n.y<-.5){vec3 z=abs(vP.z+vec3(.26,1.92,3.62));E*=mix(vec3(1.),mix(vec3(.78,.50,.22),vec3(1.16,.99,.72),(.30+.70*exp(-min(z.x,min(z.y,z.z))*2.4))*smoothstep(-6.5,.5,vP.z)),in_);} // the ceiling: cream beside its tubes, sinking to amber towards the back
 vec3 d=vec3(-5.7,1.5,1.1)-vP;float l=length(d);E+=vec3(.52,.80,.71)*1.6*max(dot(n,d)/l,0.)*pow(l,-1.6)*step(l,4.2)*(1.-in_); // the vending machines' own light
 c*=E+vGlow;gl_FragColor=vec4(c*min(1.,1.8/max(c.r,max(c.g,c.b))),1.);}`, // no brighter than the print can show, in its own hue: beyond that an edge only turns to steps
  });
  const WHITE = new THREE.Color(1, 1, 1);
  // The few things with a paint of their own (signal lenses) lend it to the brush.
  sketch.onBeforeRender = (r, s, c, g, { material: m }) => { const own = m.isMeshBasicMaterial; sketch.uniforms.uTint.value.copy(own ? m.color : WHITE); sketch.uniformsNeedUpdate = true; };

  const quad = (fragmentShader) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: u, fragmentShader, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}' }));
  // The streak plate. First keep only what glows,
  const pick = quad(/* glsl */`varying vec2 vUv;uniform sampler2D tMirror;
void main(){vec3 a=vec3(0.);vec2 px=1./vec2(textureSize(tMirror,0));for(int i=0;i<8;i++){vec3 c=texture2D(tMirror,vUv+vec2((float(i&1)-.5)*1.7,(float(i>>1)-1.5)*3.)*px).rgb;float l=max(c.r,max(c.g,c.b));a+=min(c,vec3(2.))*smoothstep(.16,.75,l);}
 gl_FragColor=vec4(a/8.,1.);}`);
  // then draw it out along the road. Plate coordinates are the viewer's own: bearing across, distance up.
  const drag = quad(/* glsl */`varying vec2 vUv;uniform sampler2D tGlow;uniform mat4 uTo;uniform vec4 uSpan;uniform float uTall;uniform vec3 uLampPos,uLampColor;${BEARING}
float bay(float x,float a,float b){float t=(x-(a+b)*.5)/(b-a);return exp(-t*t*12.);}
void main(){
 vec2 at=uSpan.xz+vUv/uSpan.yw,ray=uAway+vec2(-uAway.y,uAway.x)*at.x,g=uEye.xz+ray*at.y;
 vec3 a=(uTo*vec4(g.x,${LEVEL},g.y,1.)).xyw,b=(uTo*vec4(g.x+ray.x*.05,${LEVEL},g.y+ray.y*.05,1.)).xyw;
 vec2 p=a.xy/a.z,d=b.xy/b.z-p;d*=uTall*.26/max(abs(d.y),1e-6);
 vec3 sum=vec3(0.);float energy=0.,wl=0.,wt=0.;
 for(int i=-12;i<=12;i++){float t=float(i)/12.,w=exp(-t*t*2.6);vec2 q=p+d*t;q.x+=(mod(float(i+12)*2.,5.)-2.)*.011;vec3 c=texture2D(tGlow,q).rgb*step(abs(q.y-.5),.5);float l=max(c.r,max(c.g,c.b));sum+=c*l*w;wl+=l*l*w;energy+=l*w;wt+=w;}
 // (Every tap a little aside, or each door post would cut the strokes into beads.)
 // Colour comes from the brightest thing in the column, strength from how much of it there is and how far off it hangs.
 float far=length(max(abs(g-vec2(-1.3,-2.))-vec2(4.6,2.9),0.)),s=(1.-exp(-energy/wt*34.))*exp(-far*.14);vec3 hue=sum/max(wl,1e-4);
 // Every window throws its own column, and so do the machines: brightest down the middle, with dark water between them.
 vec2 e=uEye.xz,w=e+ray*(.79-e.y)/min(ray.y,-1e-3),v=e+ray*(2.90-e.x)/min(ray.x,-1e-3);float m=e.x+ray.x*(.37-e.y)/min(ray.y,-1e-3);
 float front=e.y>.79?max(max(.85*bay(w.x,-4.83,-2.33),.75*bay(w.x,-2.33,-.35)),max(1.2*bay(w.x,-.55,2.05),min(.62*bay(m,-6.75,-4.90),.6))):0.,side=e.x>2.9?bay(v.y,-3.2,.5):0.;
 float shop=max(e.y>.79?smoothstep(-8.,-7.,w.x)*smoothstep(3.9,3.5,w.x):0.,e.x>2.9?smoothstep(-5.6,-5.,v.y)*smoothstep(2.,1.6,v.y):0.);
 // A window seen nearly edge on throws no column worth cutting, nor does any faint light elsewhere.
 s*=min(max(front*smoothstep(.1,.5,-ray.y),side*smoothstep(.24,.38,-ray.x))+(1.-shop)*smoothstep(.25,.65,s),1.);
 // One colour to a column: green for the machines, amber for the windows.
 hue=mix(hue,mix(vec3(1.,.74,.40),vec3(.46,.94,.72),e.y>.79?smoothstep(-4.75,-4.95,m):0.),shop*.85);
 // The street lamp is small but strong: it gets a column of its own.
 vec2 lamp=bearing(uLampPos.xz);float h=uEye.y,t=(lamp.y/at.y-1.)*h-uLampPos.y,l=exp(-pow((at.x-lamp.x)*lamp.y/.52,2.)-t*t*(t<0.?.04:.08))*smoothstep(.3,-.5,at.y-lamp.y);
 hue=(hue*s+uLampColor*vec3(1.,.94,.90)*l)/max(s+l,1e-3);
 s=(1.-(1.-s)*(1.-l))*smoothstep(.2,1.2,at.y/uEye.y);gl_FragColor=vec4(hue*s,s);}`); // seen from straight above, a wet road shows only itself

  const eye = new THREE.PerspectiveCamera(), plane = new THREE.Plane(), M = new THREE.Matrix4(), q = new THREE.Vector4();
  eye.matrixAutoUpdate = eye.matrixWorldAutoUpdate = false;
  const under = new THREE.Matrix4().makeScale(1, -1, 1).setPosition(0, 2 * LEVEL, 0), flip = new THREE.Matrix4().makeScale(-1, 1, 1);
  /** The part of the road on the page, as corners [x, z, clip x, y, w]. */
  function inSight() {
    const e = M.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse).elements;
    let list = [[-EDGE, -EDGE], [EDGE, -EDGE], [EDGE, EDGE], [-EDGE, EDGE]].map(([x, z]) => [x, z, ...[0, 1, 3].map(i => e[i] * x + e[i + 4] * LEVEL + e[i + 8] * z + e[i + 12])]);
    for (const inside of [p => p[4] - .1, p => p[4] + p[2], p => p[4] - p[2], p => p[4] + p[3], p => p[4] - p[3]]) list = list.flatMap((a, i) => {
      const b = list[(i + 1) % list.length], da = inside(a), db = inside(b), out = da > 0 ? [a] : [];
      if (da > 0 !== db > 0) out.push(a.map((v, n) => v + (b[n] - v) * da / (da - db))); return out;
    });
    return list;
  }
  let turn = 0, age = 99, door = 0;
  const range = v => [Math.min(...v), Math.max(...v)], grow = ([a, b], m) => [a - m, b + m];
  function reflect(renderer, camera) {
    // As fine as the block it is printed on.
    const { width: bw = 1600, height: bh = 900 } = uniforms.tDepth.value?.image ?? {}, mw = THREE.MathUtils.clamp(Math.round(bw * .5 / 64) * 64, 384, 2048), mh = THREE.MathUtils.clamp(Math.round(bh * .42 / 32) * 32, 256, 1024);
    if (mirror.width !== mw || mirror.height !== mh) mirror.setSize(mw, mh);
    const E = u.uEye.value.setFromMatrixPosition(camera.matrixWorld), away = u.uAway.value, m = camera.matrixWorld.elements, was = Math.atan2(away.x, away.y);
    away.set(-m[8], -m[10]).normalize();
    turn += Math.atan2(Math.sin(Math.atan2(away.x, away.y) - was), Math.cos(Math.atan2(away.x, away.y) - was));
    eye.matrixWorld.multiplyMatrices(under, camera.matrixWorld).multiply(flip); eye.matrixWorldInverse.copy(eye.matrixWorld).invert(); eye.projectionMatrix.copy(camera.projectionMatrix);
    const seen = inSight(); if (seen.length < 3) return;
    // Only the road is drawn, as large as the plate allows, with a little more below it: the high lights streak in from there.
    const [x0, x1] = grow(range(seen.map(p => p[2] / p[4])), .02), [y0, y1] = grow(range(seen.map(p => p[3] / p[4])), .04), low = y0 - .30;
    const sx = 2 / (x1 - x0), sy = 2 / (y1 - low), P = eye.projectionMatrix;
    P.premultiply(M.set(sx, 0, 0, -(x0 + x1) / 2 * sx, 0, sy, 0, -(low + y1) / 2 * sy, 0, 0, 1, 0, 0, 0, 0, 1));
    u.uTo.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(P).multiply(eye.matrixWorldInverse); u.uTall.value = sy;
    const road = seen.map(([x, z]) => { x -= E.x; z -= E.z; const d = Math.max(1, x * away.x + z * away.y); return [THREE.MathUtils.clamp((z * away.x - x * away.y) / d, -2, 2), d]; });
    const [b0, b1] = grow(range(road.map(p => p[0])), .01), [d0, d1] = grow(range(road.map(p => p[1])), .2);
    u.uSpan.value.set(b0, 1 / (b1 - b0), d0, 1 / (d1 - d0));
    const D = Math.max(2, Math.hypot(E.x, E.z)); u.uRow.value.set(84 * Math.pow(Math.max(.05, E.y * D / (D * D + E.y * E.y)) / .32, .75) * Math.pow(D / 20, .45), D, turn); // about the same weight on the page from every height, a little finer from afar
    // Nothing below the water may show: tilt the near plane onto it (Lengyel).
    plane.set(THREE.Object3D.DEFAULT_UP, -LEVEL).applyMatrix4(eye.matrixWorldInverse); const p = P.elements, c = q.set(...plane.normal, plane.constant);
    c.multiplyScalar(2 / (c.x * (Math.sign(c.x) + p[8]) / p[0] + c.y * (Math.sign(c.y) + p[9]) / p[5] - c.z + c.w * (1 + p[10]) / p[14]));
    p[2] = c.x; p[6] = c.y; p[10] = c.z + .998; p[14] = c.w;
    renderer.setClearColor(0, 0); renderer.setRenderTarget(mirror); renderer.clear(); scene.overrideMaterial = sketch; renderer.render(scene, eye); scene.overrideMaterial = null;
    renderer.setRenderTarget(glow); pick.render(renderer); renderer.setRenderTarget(plate); drag.render(renderer); renderer.setRenderTarget(null);
  }
  /** Every pull while the viewer moves or a door slides; otherwise every third, enough for lamps that change. */
  function update(t, { renderer, camera, open }) {
    camera.updateMatrixWorld(); const far = camera.position.length();
    if (++age < 3 && camera.position.distanceTo(u.uEye.value) < 3e-5 * far * far && open === door) return;
    age = 0; door = open; reflect(renderer, camera);
  }
  return { water, update, brushes: [sketch, pick.material, drag.material] };
}
