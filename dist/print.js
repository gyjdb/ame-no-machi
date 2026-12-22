// The press. Turns the 3D scene into a shin-hanga style print:
//   info plate (normals, ids, depth) -> carved key-lines + soft occlusion
//   colour plate (HDR, lit only where the info plate says something is seen) -> glow -> pigment curve
//   register: many slightly shifted pulls laid exactly over one another at the screen's own pixels.
//             This is what makes the lines sharp, and lets a slow machine print from a smaller block.
//   finish: a last sharpening, washi paper, then the rain, drawn straight onto the sheet.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { NOISE_LOOKUP, ROOF_WEAR, THICKEN, RAIN } from './kit.js';

const quadVS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const DEPTH = /* glsl */`
uniform sampler2D tInfo,tDepth;uniform vec2 uTan,uNF;
float zAt(vec2 uv){float d=texture2D(tDepth,uv).r;return uNF.x*uNF.y/(uNF.y-(uNF.y-uNF.x)*d);}
vec3 posAt(vec2 uv,float z){return vec3((uv*2.-1.)*uTan*z,-z);}
vec3 octN(vec2 e){vec3 v=vec3(e,1.-abs(e.x)-abs(e.y));if(v.z<0.)v.xy=(1.-abs(v.yx))*vec2(v.x>=0.?1.:-1.,v.y>=0.?1.:-1.);return normalize(v);}
`;

function washiTexture() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, S, S);
  let s = 9127; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const fibre = (n, len, w, a) => {
    for (let i = 0; i < n; i++) {
      const x = r() * S, y = r() * S, t = r() * 6.283, b = (r() - .5) * 1.6, L = len * (.4 + r());
      g.strokeStyle = r() > .42 ? `rgba(255,250,235,${a})` : `rgba(20,20,40,${a * .8})`; g.lineWidth = w * (.5 + r());
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        if (x + ox < -80 || x + ox > S + 80 || y + oy < -80 || y + oy > S + 80) continue;
        g.beginPath(); g.moveTo(x + ox, y + oy);
        g.quadraticCurveTo(x + ox + Math.cos(t) * L * .5, y + oy + Math.sin(t) * L * .5, x + ox + Math.cos(t + b) * L, y + oy + Math.sin(t + b) * L); g.stroke();
      }
    }
  };
  fibre(1500, 26, .7, .10); fibre(240, 64, .9, .16);
  const im = g.getImageData(0, 0, S, S);
  for (let i = 0; i < im.data.length; i += 4) { const n = (r() - .5) * 26; im.data[i] += n; im.data[i + 1] += n; im.data[i + 2] += n; }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function createPress(renderer, scene, camera, kit) {
  const u = {
    tInfo: { value: null }, tDepth: kit.uniforms.tDepth, uTan: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2() },
    uPx: { value: new THREE.Vector2() },
  };
  // Laid down first: it also tells the colour plate which surface is in front, so nothing hidden is ever lit.
  const infoMat = new THREE.ShaderMaterial({
    polygonOffset: true, polygonOffsetFactor: .25, polygonOffsetUnits: 2, uniforms: { uRoof: kit.uniforms.uRoof, uNoise: kit.uniforms.uNoise, uHair: kit.uniforms.uHair },
    vertexShader: /* glsl */`attribute vec4 aData;attribute vec2 aAtlas;uniform float uHair;varying vec3 vN,vW;varying vec2 vI;
void main(){mat4 m=modelMatrix;
 vec3 s=vec3(dot(m[0].xyz,m[0].xyz),dot(m[1].xyz,m[1].xyz),dot(m[2].xyz,m[2].xyz));
 vN=mat3(viewMatrix)*mat3(m)*(normal/max(s,vec3(1e-6)));
 vI=vec2(fract(sin(dot(m[3].xyz,vec3(12.9898,78.233,37.719)))*43758.547+aData.w)*.98+.01,aData.z);
 vW=(m*vec4(position,1.)).xyz;vec4 mv=modelViewMatrix*vec4(position,1.);${THICKEN}gl_Position=projectionMatrix*mv;}`,
    fragmentShader: /* glsl */`uniform float uRoof;varying vec3 vN,vW;varying vec2 vI;
${NOISE_LOOKUP}${ROOF_WEAR}
void main(){float ink=vI.y;if(ink>1.5){ink-=2.;if(uRoof<.995){if(roofWorn(vW))discard;ink=0.;}}
 vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;n/=abs(n.x)+abs(n.y)+abs(n.z);
 vec2 e=n.z>=0.?n.xy:(1.-abs(n.yx))*vec2(n.x>=0.?1.:-1.,n.y>=0.?1.:-1.);
 gl_FragColor=vec4(e,vI.x,ink);}`,
  });

  const rt = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  const info = rt({ depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  info.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  const hdr = rt({ depthBuffer: true }); hdr.depthTexture = info.depthTexture;
  const aoRT = rt();
  const proof = rt({ type: THREE.UnsignedByteType });
  let sheet = rt(), pile = rt(); // the finished sheet, and the pile of earlier pulls beneath it
  const downs = [], ups = []; for (let i = 0; i < 6; i++) { downs.push(rt()); if (i < 5) ups.push(rt()); }
  u.tInfo.value = info.texture; u.tDepth.value = info.depthTexture;

  const pass = (fragmentShader, uniforms, extra = {}) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: quadVS, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra }));

  // Contact shading: a soft pool of ink wherever things meet, and the colour a lit neighbour throws back.
  const aoPass = pass(/* glsl */`varying vec2 vUv;uniform sampler2D tHdr;uniform float uTurn;${DEPTH}
void main(){float z=zAt(vUv);if(z>300.){gl_FragColor=vec4(0.,0.,0.,1.);return;}
 vec3 p=posAt(vUv,z),n=octN(texture2D(tInfo,vUv).xy);float R=.70,occ=0.;vec3 back=vec3(0.);
 float a=fract(52.9829189*fract(dot(gl_FragCoord.xy+uTurn*5.588238,vec2(.06711056,.00583715)))),r0=fract(a*7.31+uTurn*.754877);a*=6.2831853;
 vec2 sc=R/(uTan*2.*z);sc=min(sc,vec2(.12));
 for(int i=0;i<8;i++){float f=(float(i)+r0)/8.,t=a+float(i)*2.39996;vec2 q=vUv+vec2(cos(t),sin(t))*sc*(f*f+.03);
  float zz=zAt(q);vec3 v=posAt(q,zz)-p;float vv=dot(v,v),up=max(0.,dot(v,n)-.012-.0009*z);
  float o=up/(vv+.012)*smoothstep(R*R*2.2,0.,vv);occ+=o;back+=min(texture2D(tHdr,q).rgb,vec3(1.6))*min(o,6.);}
 gl_FragColor=vec4(back*.030,clamp(1.-occ*.150,0.,1.));}`, { ...u, tHdr: { value: hdr.texture }, uTurn: kit.uniforms.uTurn });

  // Glow: progressive blur of the lit paper.
  const downU = { tSrc: { value: null }, uTx: { value: new THREE.Vector2() }, uFirst: { value: 0 } };
  const downPass = pass(/* glsl */`varying vec2 vUv;uniform sampler2D tSrc;uniform vec2 uTx;uniform float uFirst;
vec3 S(vec2 o){vec3 c=texture2D(tSrc,vUv+o*uTx).rgb;if(uFirst>.5){c=min(c,vec3(8.));float l=max(c.r,max(c.g,c.b)),q=clamp(l-.75,0.,.6);q=q*q/1.2;c*=max(q,l-1.05)/max(l,1e-4);}return max(c,vec3(0.));}
void main(){if(uFirst>.5){gl_FragColor=vec4((S(vec2(-1,-1))+S(vec2(1,-1))+S(vec2(-1,1))+S(vec2(1,1)))*.25,1.);return;}
 vec3 c=S(vec2(0.))*.125+(S(vec2(-1,-1))+S(vec2(1,-1))+S(vec2(-1,1))+S(vec2(1,1)))*.125
 +(S(vec2(-2,0))+S(vec2(2,0))+S(vec2(0,-2))+S(vec2(0,2)))*.0625+(S(vec2(-2,-2))+S(vec2(2,-2))+S(vec2(-2,2))+S(vec2(2,2)))*.03125;gl_FragColor=vec4(c,1.);}`, downU);
  const upU = { tSrc: { value: null }, tAdd: { value: null }, uTx: { value: new THREE.Vector2() }, uK: { value: 1 } };
  const upPass = pass(/* glsl */`varying vec2 vUv;uniform sampler2D tSrc,tAdd;uniform vec2 uTx;uniform float uK;
vec3 S(float x,float y){return texture2D(tSrc,vUv+vec2(x,y)*uTx).rgb;}
void main(){vec3 c=S(0.,0.)*4.+(S(1.,0.)+S(-1.,0.)+S(0.,1.)+S(0.,-1.))*2.+S(1.,1.)+S(-1.,1.)+S(1.,-1.)+S(-1.,-1.);
 gl_FragColor=vec4(texture2D(tAdd,vUv).rgb+c/16.*uK,1.);}`, upU);

  // What the wood itself leaves on the sheet never changes, so it is drawn once per size:
  // g: how the cut lines swell, b: grain of the sky block, a: soft swirls of the baren.
  const grain = rt({ type: THREE.UnsignedByteType });
  const grainPass = pass(/* glsl */`varying vec2 vUv;uniform float uWide;${NOISE_LOOKUP}
void main(){vec2 page=vUv*900.;
 gl_FragColor=vec4(vnoise(page*.045),vnoise(page*.045+40.),vnoise(vec2(vUv.x*5.+vnoise(vUv*vec2(3.,7.))*1.4,vUv.y*150.+3.*vnoise(vUv*vec2(4.,3.)))),fbm(vUv*vec2(uWide,1.)*6.5));}`, { uNoise: kit.uniforms.uNoise, uWide: { value: 1 } });
  const printU = {
    tGrain: { value: grain.texture }, ...u, tHdr: { value: hdr.texture }, tAO: { value: aoRT.texture }, tGlow: { value: ups[0].texture },
    uGlow: { value: .52 }, uExposure: { value: 1.42 }, uLine: { value: 1 }, uH: { value: 900 }, uCut: { value: 1 }, uPress: kit.uniforms.uPress,
    uNoise: kit.uniforms.uNoise,
    uPaper: { value: new THREE.Color('#fff4de') }, uBlack: { value: new THREE.Color('#071021') },
  };
  const printPass = pass(/* glsl */`varying vec2 vUv;uniform sampler2D tHdr,tAO,tGlow,tGrain;uniform vec2 uPx;uniform float uGlow,uExposure,uLine,uH,uCut,uPress;uniform vec3 uPaper,uBlack;
${DEPTH}${NOISE_LOOKUP}
struct Tap{vec3 n;vec3 p;float id,ink,z;};
Tap tap(vec2 uv,vec4 i){Tap t;t.z=zAt(uv);t.n=octN(i.xy);t.id=i.z;t.ink=i.w;t.p=posAt(uv,t.z);return t;}
float pairEdge(vec2 uv,vec2 o,float fp){vec4 ia=texture2D(tInfo,uv+o),ib=texture2D(tInfo,uv-o);if(max(ia.z,ib.z)<.005)return 0.; // nothing but sky
 Tap a=tap(uv+o,ia),b=tap(uv-o,ib);float ink=a.z<b.z?a.ink:b.ink;
 float z=min(a.z,b.z);vec3 d=a.p-b.p;
 float eI=step(.0008,abs(a.id-b.id));
 float eN=smoothstep(.12,.50,1.-dot(a.n,b.n));
 float pl=min(abs(dot(a.n,d)),abs(dot(b.n,d)));float eD=smoothstep(.018,.05,pl/max(z*.12,.4));
 float fine=1.-smoothstep(.006,.026,fp)*.9*(1.-smoothstep(.45,.95,ink));
 return max(eI*.92,max(eN*.85,eD))*ink*fine;}
float wipe(float p,float n){return smoothstep(n-.018,n+.018,p*1.1-.04);}
void main(){
 float zc=zAt(vUv);float fp=2.*uTan.y*zc/uH;bool sky=zc>300.;
 // The key block is cut along both diagonals; its lines swell and thin a little, as a knife leaves them.
 vec4 wood=texture2D(tGrain,vUv);vec2 e=uPx*uCut*.5,k=vUv+uPx*.25*mod(uCut,2.);
 float ln=max(pairEdge(k,e,fp),pairEdge(k,vec2(e.x,-e.y),fp));
 ln=clamp(ln*uLine*(.84+.30*wood.y),0.,1.);
 vec3 c=texture2D(tHdr,vUv).rgb;
 float lum0=dot(c,vec3(.3,.55,.15));
 if(!sky){vec4 ao=vec4(0.);vec2 q=uPx*2.;ao+=texture2D(tAO,vUv+q*vec2(-.75,-.75));ao+=texture2D(tAO,vUv+q*vec2(.75,-.75));ao+=texture2D(tAO,vUv+q*vec2(-.75,.75));ao+=texture2D(tAO,vUv+q*vec2(.75,.75));ao*=.25;
  c*=mix(vec3(1.),mix(vec3(.34,.40,.56),vec3(1.),ao.a),1.-smoothstep(.9,1.8,lum0));
  c+=ao.rgb*(.30+c/max(max(c.r,max(c.g,c.b)),.06));}
 // Coloured key-line: indigo on the night side, umber inside the lantern.
 vec3 lineInk=mix(vec3(.13,.17,.27),vec3(.34,.19,.13),smoothstep(.16,.75,lum0));
 c*=mix(vec3(1.),lineInk,ln);
 c+=texture2D(tGlow,vUv).rgb*uGlow;
 c*=uExposure;
 float L=max(c.r,max(c.g,c.b)),T=1.-exp(-L*1.32);T=mix(T,T*T*(3.-2.*T),.42);c*=T/max(L,1e-4);
 c=mix(c,vec3(1.,.93,.78)*T,smoothstep(1.1,3.2,L)*.6);
 // Pigment cannot glow like a neon tube: rein in very saturated brights.
 float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b)),sat=(mx-mn)/max(mx,1e-4);c=mix(c,vec3(dot(c,vec3(.36,.50,.14)))*vec3(1.12,.98,.80),smoothstep(.70,1.,sat)*smoothstep(.18,.80,T)*.36);
 // Paper is never pure white, ink never pure black.
 c=uBlack+c*(uPaper-uBlack);
 float l=dot(c,vec3(.25,.6,.15));c=mix(c,vec3(.40,.86,2.05)*l,.26*(1.-smoothstep(.015,.20,l))*(1.-.9*smoothstep(-.05,.30,(c.r-c.b)/max(c.r,1e-3)))); // the dark is blue, except where lamplight ends
 c=max(mix(vec3(l),c,1.20),vec3(0.));
 vec3 s=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));
 // Wood grain of the sky block shows through the flat colour; the baren leaves soft swirls.
 if(sky)s*=.965+.07*wood.b;
 s*=.975+.05*wood.a;
 s=clamp(s,0.,1.);
 if(uPress<.999){
  // Pulling the print: key block, then indigo, then colour, then the lamps come on.
  float l=dot(s,vec3(.299,.587,.114));vec3 paper=vec3(.925,.880,.785);float n=.74*(1.-vUv.x)+.10*vUv.y+.10*vnoise(vec2(vUv.y*5.,3.))+.035*vnoise(vec2(vUv.x*1.2,vUv.y*70.))+.02*vnoise(vec2(vUv.x*2.5,vUv.y*320.));
  float r1=wipe(uPress/.30,n),r2=wipe((uPress-.24)/.28,n),r3=wipe((uPress-.46)/.28,n),r4=smoothstep(.72,.98,uPress);
  vec3 o=paper*mix(vec3(1.),vec3(.16,.19,.29),ln*r1);
  vec3 blue=mix(paper,vec3(.075,.150,.265),clamp(1.02-l*1.15,0.,1.))*mix(vec3(1.),vec3(.35,.4,.5),ln);
  o=mix(o,blue,r2);
  float warm=smoothstep(.02,.22,s.r-s.b);s=mix(o,s*mix(vec3(1.),vec3(.36,.42,.56),warm*(1.-r4)),r3);}
 gl_FragColor=vec4(s,1.);}`, printU);

  // Register. Each pull is made with the block shifted by a fraction of a pixel; laid over the earlier ones,
  // they add up to far finer detail than any single pull holds. Earlier pulls are carried along with the camera.
  const regU = { tNow: { value: proof.texture }, tPile: { value: null }, tDepth: u.tDepth, uIn: { value: new THREE.Vector2() }, uOut: { value: new THREE.Vector2() }, uJit: { value: new THREE.Vector2() },
    uInv: { value: new THREE.Matrix4() }, uPrev: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() }, uMost: { value: 12 }, uStill: { value: 0 }, uLoose: { value: 1 }, uFresh: { value: 1 }, uBusy: { value: new THREE.Vector4() } };
  const regPass = pass(/* glsl */`varying vec2 vUv;uniform sampler2D tNow,tPile,tDepth;uniform vec2 uIn,uOut,uJit;uniform mat4 uInv,uPrev;uniform vec3 uEye;uniform float uMost,uLoose,uFresh,uStill;uniform vec4 uBusy;
vec3 yc(vec3 c){return vec3(dot(c,vec3(.25,.5,.25)),c.r-c.b,-.5*c.r+c.g-.5*c.b);}
vec3 rgb(vec3 y){float t=y.x-.5*y.z;return vec3(t+.5*y.y,y.x+.5*y.z,t-.5*y.y);}
// Catmull-Rom, five taps: carries the pile along without softening it.
vec4 pile(vec2 uv){vec2 p=uv*uOut-.5,i=floor(p),f=p-i,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w12=w1+w2;
 vec2 a=(i-.5)/uOut,b=(i+.5+w2/w12)/uOut,c=(i+2.5)/uOut;float s0=w12.x*w0.y,s1=w0.x*w12.y,s2=w12.x*w12.y,s3=w3.x*w12.y,s4=w12.x*w3.y;
 return (texture2D(tPile,vec2(b.x,a.y))*s0+texture2D(tPile,vec2(a.x,b.y))*s1+texture2D(tPile,b)*s2+texture2D(tPile,vec2(c.x,b.y))*s3+texture2D(tPile,vec2(b.x,c.y))*s4)/(s0+s1+s2+s3+s4);}
void main(){
 vec2 q=vUv*uIn-uJit;ivec2 i0=ivec2(floor(q)),hi=ivec2(uIn)-1;vec3 sum=vec3(0.),m1=vec3(0.),m2=vec3(0.),lo=vec3(9.),up=vec3(-9.);float ws=0.,best=0.,d=1.,tight=1.+1.6*step(uIn.x+1.,uOut.x);
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ivec2 i=clamp(i0+ivec2(x,y),ivec2(0),hi);vec3 c=yc(texelFetch(tNow,i,0).rgb);vec2 o=vec2(i)+.5-q;float w=exp(-2.2*dot(o,o)*tight);
  sum+=c*w;ws+=w;best=max(best,w);m1+=c;m2+=c*c;lo=min(lo,c);up=max(up,c);if(uStill<.5&&(x+y&1)==0)d=min(d,texelFetch(tDepth,i,0).r);}
 vec3 now=sum/ws;
 // Where was this spot in the previous pull? The far town stands on a ring; everything else has a depth.
 vec2 pv=vUv;vec4 h;if(uStill>.5)h=texelFetch(tPile,ivec2(gl_FragCoord.xy),0);else{
 vec4 w4=uInv*vec4(vUv*2.-1.,d*2.-1.,1.);vec3 w=w4.xyz/w4.w;
 if(d>=.99999){vec3 r=normalize(w-uEye);float R=24.+(d-.99999)*5e6,A=dot(r.xz,r.xz),B=dot(uEye.xz,r.xz),C=dot(uEye.xz,uEye.xz)-R*R,D=B*B-A*C;w=uEye+r*(D>0.&&A>1e-4?max((-B+sqrt(D))/A,4.):60.);}
 vec4 pc=uPrev*vec4(w,1.);pv=pc.xy/pc.w*.5+.5;h=pile(pv);}
 vec3 old=yc(h.rgb);float n=h.a*64.;
 if(uFresh>.5||pv.x<0.||pv.y<0.||pv.x>1.||pv.y>1.)n=0.;
 bool busy=vUv.x>uBusy.x&&vUv.y>uBusy.y&&vUv.x<uBusy.z&&vUv.y<uBusy.w;float loose=busy?1.:uLoose,most=busy?min(uMost,4.):uMost; // the sliding doors
 m1/=9.;vec3 sd=sqrt(max(m2/9.-m1*m1,0.))*loose+.004,bmin=max(m1-sd,min(lo,now)-.004*loose),bmax=min(m1+sd,max(up,now)+.004*loose);
 vec3 kept=clamp(old,bmin,bmax);float off=length(kept-old);n*=1.-smoothstep(.02,.25,off)*.75;
 float a=max(1./(n+1.),1./most);a*=mix(1.,clamp(best,.12,1.),step(1.,n));
 gl_FragColor=vec4(clamp(rgb(mix(kept,now,a)),0.,1.),min(n+best,most)/64.);}`, regU);

  const moveU = { tPile: { value: null } }, movePass = pass('varying vec2 vUv;uniform sampler2D tPile;void main(){vec4 c=texture2D(tPile,vUv);gl_FragColor=vec4(c.rgb,min(c.a,3./64.));}', moveU);

  const washi = washiTexture();
  const finishU = { tSheet: { value: null }, tWashi: { value: washi }, uRes: { value: new THREE.Vector2() }, uDpr: { value: 1 }, uSharp: { value: .55 } };
  const finishPass = pass(/* glsl */`varying vec2 vUv;uniform sampler2D tSheet,tWashi;uniform vec2 uRes;uniform float uDpr,uSharp;
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){ivec2 i=ivec2(vUv*uRes),hi=ivec2(uRes)-1;
 // A clean cut: sharpen as far as the neighbouring tones allow, never past them.
 vec3 e=texelFetch(tSheet,min(i,hi),0).rgb,b=texelFetch(tSheet,clamp(i+ivec2(0,-1),ivec2(0),hi),0).rgb,d=texelFetch(tSheet,clamp(i+ivec2(-1,0),ivec2(0),hi),0).rgb,f=texelFetch(tSheet,clamp(i+ivec2(1,0),ivec2(0),hi),0).rgb,h=texelFetch(tSheet,clamp(i+ivec2(0,1),ivec2(0),hi),0).rgb;
 vec3 mn=min(min(b,d),min(f,h)),mx=max(max(b,d),max(f,h)),hm=min(mn,e)/(4.*mx+1e-4),hx=(1.-max(mx,e))/(4.*mn-4.-1e-4);
 vec3 lb=max(-hm,hx);float lobe=max(-.1875,min(max(lb.r,max(lb.g,lb.b)),0.))*uSharp;vec3 c=(lobe*(b+d+f+h)+e)/(4.*lobe+1.);
 vec3 w=texture2D(tWashi,gl_FragCoord.xy/uDpr/512.).rgb-.5;float l=dot(c,vec3(.299,.587,.114));
 vec2 v=vUv-.5;c*=1.-.34*smoothstep(.30,.95,dot(v,v)*2.1)*(1.-.65*smoothstep(.35,.75,l));
 c+=w*mix(.075,.13,l);
 c+=(h21(gl_FragCoord.xy)-.5)/255.;gl_FragColor=vec4(c,1.);}`, finishU);

  let W = 4, H = 4, OW = 4, OH = 4, turn = 0, fresh = true, grainStale = true;
  /** outW, outH: the sheet, in screen pixels. scale: how large a block it is printed from (1 = the same size). */
  function setSize(outW, outH, scale, screenDpr) {
    const w0 = Math.max(4, Math.round(outW * scale)), h0 = Math.max(4, Math.round(outH * scale));
    if (outW !== OW || outH !== OH) {
      const same = !fresh && Math.abs(outW / outH / (OW / OH) - 1) < .01; OW = outW; OH = outH; sheet.setSize(OW, OH);
      if (same) { const old = pile; pile = rt(); pile.setSize(OW, OH); moveU.tPile.value = old.texture; draw(movePass, pile); old.dispose(); } // same picture, other size: carry the pile over
      else { pile.setSize(OW, OH); fresh = true; }
    }
    if (w0 !== W || h0 !== H) {
      W = w0; H = h0; info.setSize(W, H); hdr.setSize(W, H); proof.setSize(W, H); aoRT.setSize(W >> 1, H >> 1);
      let w = W, h = H; for (let i = 0; i < 6; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); downs[i].setSize(w, h); if (i < 5) ups[i].setSize(w, h); }
    }
    if (grain.width !== (OW >> 1) || grain.height !== (OH >> 1)) { grain.setSize(OW >> 1, OH >> 1); grainStale = true; }
    u.uPx.value.set(1 / W, 1 / H); printU.uH.value = OH; kit.uniforms.uSheet.value.set(OW, OH); printU.uCut.value = Math.max(1, Math.round(Math.min(OH, .77 * OW) / 900 * W / OW)); // whole pixels of the block, or the lines would jump
    kit.uniforms.uBias.value = -.6 + Math.log2(W / OW); regU.uIn.value.set(W, H); regU.uOut.value.set(OW, OH); finishU.uRes.value.set(OW, OH); finishU.uDpr.value = screenDpr;
  }
  const halton = (i, b) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };
  const now = new THREE.Matrix4(), before = new THREE.Matrix4(), seenFrom = new THREE.Vector3(), stirred = new THREE.Box3(), corner = new THREE.Vector3();
  let speed = 0, stir = 0;
  /** These things are moving: for a few pulls, do not pile up the part of the sheet they cover. */
  function busy(...things) { stir = 12; stirred.makeEmpty(); for (const o of things) stirred.expandByObject(o); stirred.expandByScalar(.04); }
  function markBusy() {
    const v = regU.uBusy.value.set(2, 2, -2, -2); if (stir <= 0) return; stir--;
    for (let i = 0; i < 8; i++) {
      corner.set(stirred[i & 1 ? 'max' : 'min'].x, stirred[i & 2 ? 'max' : 'min'].y, stirred[i & 4 ? 'max' : 'min'].z).applyMatrix4(now); const x = corner.x * .5 + .5, y = corner.y * .5 + .5;
      v.set(Math.min(v.x, x), Math.min(v.y, y), Math.max(v.z, x), Math.max(v.w, y));
    }
  }
  const draw = (p, target) => { renderer.setRenderTarget(target); p.render(renderer); };
  function render() {
    const f = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom;
    u.uTan.value.set(f * camera.aspect, f); kit.uniforms.uHair.value = 1.25 * f / H; u.uNF.value.set(camera.near, camera.far);
    camera.updateMatrixWorld(); now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const moved = !fresh && now.elements.some((v, i) => Math.abs(v - before.elements[i]) > 2e-5);
    // Shift the block: the pattern is longer when a small block has to fill a large sheet.
    turn++; const steps = Math.min(32, Math.ceil(16 * (OW / W) ** 2 / 4) * 4), j = turn % steps + 1, jx = halton(j, 2) - .5, jy = halton(j, 3) - .5;
    camera.setViewOffset(W, H, jx, jy, W, H); regU.uJit.value.set(jx, -jy); kit.uniforms.uTurn.value = turn % 64;
    renderer.setClearColor(0x000000, 0);
    camera.layers.set(0); scene.overrideMaterial = infoMat; renderer.setRenderTarget(info); renderer.clear(); renderer.render(scene, camera); scene.overrideMaterial = null;
    camera.layers.enable(1); renderer.setRenderTarget(hdr); renderer.clear(true, false, false); renderer.render(scene, camera);
    camera.clearViewOffset();
    if (grainStale) { grainStale = false; grainPass.material.uniforms.uWide.value = OW / OH; draw(grainPass, grain); }
    draw(aoPass, aoRT);
    let src = hdr;
    for (let i = 0; i < 6; i++) { downU.tSrc.value = src.texture; downU.uTx.value.set(1 / src.width, 1 / src.height); downU.uFirst.value = i ? 0 : 1; draw(downPass, downs[i]); src = downs[i]; }
    for (let i = 4; i >= 0; i--) { upU.tSrc.value = src.texture; upU.tAdd.value = downs[i].texture; upU.uTx.value.set(1 / src.width, 1 / src.height); upU.uK.value = .92; draw(upPass, ups[i]); src = ups[i]; }
    draw(printPass, proof);
    regU.tPile.value = pile.texture; regU.uInv.value.copy(now).invert(); regU.uPrev.value.copy(fresh ? now : before); regU.uEye.value.copy(camera.position);
    // The faster the picture turns, the fewer pulls are laid together: each move of the pile costs a little sharpness.
    if (moved) speed = camera.position.distanceTo(seenFrom) / Math.max(1, camera.position.length()) * OH / (2 * f); seenFrom.copy(camera.position); // sheet pixels per pull, roughly
    finishU.uSharp.value += (.55 + (moved ? .2 * Math.min(1, speed / 6) : 0) - finishU.uSharp.value) * .25; markBusy();
    regU.uMost.value = moved ? 4 + 10 * Math.exp(-2 * speed) : 40; regU.uLoose.value = moved ? 1.1 : 2.2; regU.uFresh.value = fresh ? 1 : 0; regU.uStill.value = moved ? 0 : 1;
    draw(regPass, sheet); fresh = false; before.copy(now);
    finishU.tSheet.value = sheet.texture; draw(finishPass, null);
    // Rain goes on last, at the screen's own resolution.
    camera.layers.set(RAIN); renderer.render(scene, camera); camera.layers.set(0);
    [sheet, pile] = [pile, sheet];
  }
  /** Forget earlier pulls (after a cut, or a lost context). */
  function reset() { fresh = grainStale = true; }
  /** Compile every program up front, in parallel, without blocking the page. */
  async function prepare(brushes) {
    const only = list => ({ traverse: f => list.forEach(f), traverseVisible() {} }), set = [], wet = [];
    scene.traverse(o => { if (o.isMesh) (o.layers.mask === 1 << RAIN ? wet : set).push(o); }); // rain goes straight onto the screen: a different program from one that draws into a plate
    const bench = (materials, target) => { const s = new THREE.Scene(); for (const m of materials) s.add(new THREE.Mesh(new THREE.PlaneGeometry(), m)); renderer.setRenderTarget(target); return renderer.compileAsync(s, camera); };
    camera.layers.enable(1); renderer.setRenderTarget(hdr);
    const jobs = [renderer.compileAsync(only(set), camera, scene), bench([infoMat, ...brushes], info), bench([grainPass, aoPass, downPass, upPass, printPass, regPass, movePass].map(p => p.material), proof), bench([finishPass.material], null)];
    jobs.push(renderer.compileAsync(only(wet), camera, scene)); await Promise.all(jobs);
  }
  function dispose() { [info, hdr, aoRT, proof, grain, sheet, pile, ...downs, ...ups].forEach(t => t.dispose()); washi.dispose(); }
  return { render, reset, busy, prepare, setSize, dispose, plate: () => [W, H, OW, OH] };
}
