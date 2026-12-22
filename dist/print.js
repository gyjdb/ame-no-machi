// The press. Turns the 3D scene into a shin-hanga style print:
//   info plate (normals, ids, depth) -> carved key-lines + soft occlusion
//   colour plate (HDR) -> glow -> pigment curve -> washi paper.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { GLSL_NOISE } from './kit.js';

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
    tInfo: { value: null }, tDepth: { value: null }, uTan: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2() },
    uPx: { value: new THREE.Vector2() }, uTime: kit.uniforms.uTime,
  };
  const infoMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uRoof: kit.uniforms.uRoof },
    vertexShader: /* glsl */`attribute vec4 aData;varying vec3 vN,vW;varying vec2 vI;
void main(){mat4 m=modelMatrix;
 vec3 s=vec3(dot(m[0].xyz,m[0].xyz),dot(m[1].xyz,m[1].xyz),dot(m[2].xyz,m[2].xyz));
 vN=mat3(viewMatrix)*mat3(m)*(normal/max(s,vec3(1e-6)));
 vI=vec2(fract(sin(dot(m[3].xyz,vec3(12.9898,78.233,37.719)))*43758.547+aData.w)*.98+.01,aData.z);
 vec4 w=m*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: /* glsl */`uniform float uRoof;varying vec3 vN,vW;varying vec2 vI;
void main(){float ink=vI.y;if(ink>1.5){if(uRoof<.6)discard;ink-=2.;}
 vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;n/=abs(n.x)+abs(n.y)+abs(n.z);
 vec2 e=n.z>=0.?n.xy:(1.-abs(n.yx))*vec2(n.x>=0.?1.:-1.,n.y>=0.?1.:-1.);
 gl_FragColor=vec4(e,vI.x,ink);}`,
  });

  const rt = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  const info = rt({ depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  info.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  const hdr = rt({ depthBuffer: true, samples: 4 });
  const aoRT = rt({ type: THREE.UnsignedByteType });
  const proof = rt({ type: THREE.UnsignedByteType });
  const downs = [], ups = []; for (let i = 0; i < 6; i++) { downs.push(rt()); if (i < 5) ups.push(rt()); }
  u.tInfo.value = info.texture; u.tDepth.value = info.depthTexture;

  const pass = (fragmentShader, uniforms, extra = {}) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: quadVS, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra }));

  // Contact shading: a soft pool of ink wherever things meet.
  const aoPass = pass(/* glsl */`varying vec2 vUv;uniform vec2 uPx;${DEPTH}
void main(){float z=zAt(vUv);if(z>90.){gl_FragColor=vec4(1.);return;}
 vec3 p=posAt(vUv,z),n=octN(texture2D(tInfo,vUv).xy);float R=.62,occ=0.;
 float a=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831853;
 vec2 sc=R/(uTan*2.*z);sc=min(sc,vec2(.12));
 for(int i=0;i<14;i++){float f=(float(i)+.5)/14.,t=a+float(i)*2.39996;vec2 q=vUv+vec2(cos(t),sin(t))*sc*f*f*1.0+vec2(cos(t),sin(t))*sc*.04;
  float zz=zAt(q);vec3 v=posAt(q,zz)-p;float vv=dot(v,v);
  occ+=max(0.,dot(v,n)-.012-.0009*z)/(vv+.012)*smoothstep(R*R*2.2,0.,vv);}
 float ao=clamp(1.-occ*.085,0.,1.);gl_FragColor=vec4(ao);}`, { ...u });

  // Glow: progressive blur of the lit paper.
  const downU = { tSrc: { value: null }, uTx: { value: new THREE.Vector2() }, uFirst: { value: 0 } };
  const downPass = pass(/* glsl */`varying vec2 vUv;uniform sampler2D tSrc;uniform vec2 uTx;uniform float uFirst;
vec3 S(vec2 o){vec3 c=texture2D(tSrc,vUv+o*uTx).rgb;if(uFirst>.5){c=min(c,vec3(8.));float l=max(c.r,max(c.g,c.b)),q=clamp(l-.75,0.,.6);q=q*q/1.2;c*=max(q,l-1.05)/max(l,1e-4);}return max(c,vec3(0.));}
void main(){vec3 c=S(vec2(0.))*.125+(S(vec2(-1,-1))+S(vec2(1,-1))+S(vec2(-1,1))+S(vec2(1,1)))*.125
 +(S(vec2(-2,0))+S(vec2(2,0))+S(vec2(0,-2))+S(vec2(0,2)))*.0625+(S(vec2(-2,-2))+S(vec2(2,-2))+S(vec2(-2,2))+S(vec2(2,2)))*.03125;gl_FragColor=vec4(c,1.);}`, downU);
  const upU = { tSrc: { value: null }, tAdd: { value: null }, uTx: { value: new THREE.Vector2() }, uK: { value: 1 } };
  const upPass = pass(/* glsl */`varying vec2 vUv;uniform sampler2D tSrc,tAdd;uniform vec2 uTx;uniform float uK;
vec3 S(float x,float y){return texture2D(tSrc,vUv+vec2(x,y)*uTx).rgb;}
void main(){vec3 c=S(0.,0.)*4.+(S(1.,0.)+S(-1.,0.)+S(0.,1.)+S(0.,-1.))*2.+S(1.,1.)+S(-1.,1.)+S(1.,-1.)+S(-1.,-1.);
 gl_FragColor=vec4(texture2D(tAdd,vUv).rgb+c/16.*uK,1.);}`, upU);

  const printU = {
    ...u, tHdr: { value: hdr.texture }, tAO: { value: aoRT.texture }, tGlow: { value: ups[0].texture },
    uGlow: { value: .52 }, uExposure: { value: 1.42 }, uLine: { value: 1 }, uH: { value: 900 },
    uPaper: { value: new THREE.Color('#fff4de') }, uBlack: { value: new THREE.Color('#071021') },
  };
  const printPass = pass(/* glsl */`varying vec2 vUv;uniform sampler2D tHdr,tAO,tGlow;uniform vec2 uPx;uniform float uGlow,uExposure,uLine,uH,uTime;uniform vec3 uPaper,uBlack;
${DEPTH}${GLSL_NOISE}
struct Tap{vec3 n;vec3 p;float id,ink,z;};
Tap tap(vec2 uv){Tap t;vec4 i=texture2D(tInfo,uv);t.z=zAt(uv);t.n=octN(i.xy);t.id=i.z;t.ink=i.w;t.p=posAt(uv,t.z);return t;}
float pairEdge(vec2 uv,vec2 o,float fp){Tap a=tap(uv+o),b=tap(uv-o);
 float ink=a.z<b.z?a.ink:b.ink;if(max(a.id,b.id)<.005)return 0.;
 float z=min(a.z,b.z);vec3 d=a.p-b.p;
 float eI=step(.0008,abs(a.id-b.id));
 float eN=smoothstep(.12,.50,1.-dot(a.n,b.n));
 float pl=min(abs(dot(a.n,d)),abs(dot(b.n,d)));float eD=smoothstep(.018,.05,pl/max(z*.12,.4));
 float fine=1.-smoothstep(.006,.026,fp)*.9*(1.-smoothstep(.45,.95,ink));
 return max(eI*.92,max(eN*.85,eD))*ink*fine;}
void main(){
 float zc=zAt(vUv);float fp=2.*uTan.y*zc/uH;bool sky=zc>150.;
 // The key block is cut by hand: its lines wander by a fraction of a pixel.
 vec2 wob=(vec2(vnoise(vUv*uH*.045),vnoise(vUv*uH*.045+40.))-.5)*1.1;
 vec2 e=uPx*(uH/900.)*.62,k=vUv+wob*uPx*uH/900.;
 float ln=max(max(pairEdge(k,vec2(e.x,0.),fp),pairEdge(k,vec2(0.,e.y),fp)),max(pairEdge(k,e*.72,fp),pairEdge(k,vec2(e.x,-e.y)*.72,fp)));
 ln*=uLine*(.84+.30*vnoise(vUv*uH*.03+9.));ln=clamp(ln,0.,1.);
 vec3 c=texture2D(tHdr,vUv+vec2(.55,-.40)*uPx).rgb;
 float ao=0.;vec2 q=uPx*2.;ao+=texture2D(tAO,vUv+q*vec2(-.75,-.75)).r;ao+=texture2D(tAO,vUv+q*vec2(.75,-.75)).r;ao+=texture2D(tAO,vUv+q*vec2(-.75,.75)).r;ao+=texture2D(tAO,vUv+q*vec2(.75,.75)).r;ao*=.25;
 float lum0=dot(c,vec3(.3,.55,.15));
 c*=mix(vec3(1.),mix(vec3(.34,.40,.56),vec3(1.),ao),1.-smoothstep(.9,1.8,lum0));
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
 float l=dot(c,vec3(.25,.6,.15));c=mix(c,vec3(.40,.86,2.05)*l,.26*(1.-smoothstep(.015,.20,l)));c=max(mix(vec3(l),c,1.20),vec3(0.));
 vec3 s=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));
 // Wood grain of the sky block shows through the flat colour; the baren leaves soft swirls.
 float mok=vnoise(vec2(vUv.x*5.+vnoise(vUv*vec2(3.,7.))*1.4,vUv.y*150.+3.*vnoise(vUv*vec2(4.,3.))));
 if(sky)s*=.965+.07*mok;
 s*=.975+.05*fbm(vUv*vec2(uPx.y/uPx.x,1.)*6.5);
 gl_FragColor=vec4(s,ln);}`, printU);

  const washi = washiTexture();
  const finishU = { tProof: { value: proof.texture }, tWashi: { value: washi }, uPx: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2() }, uPress: { value: 1 }, uDpr: { value: 1 } };
  const finishPass = pass(/* glsl */`varying vec2 vUv;uniform sampler2D tProof,tWashi;uniform vec2 uPx,uRes;uniform float uPress,uDpr;
${GLSL_NOISE}
float Y(vec3 c){return dot(c,vec3(.299,.587,.114));}
vec4 aa(vec2 uv){vec4 m=texture2D(tProof,uv);vec3 nw=texture2D(tProof,uv+vec2(-1,-1)*uPx).rgb,ne=texture2D(tProof,uv+vec2(1,-1)*uPx).rgb,sw=texture2D(tProof,uv+vec2(-1,1)*uPx).rgb,se=texture2D(tProof,uv+vec2(1,1)*uPx).rgb;
 float a=Y(nw),b=Y(ne),c=Y(sw),d=Y(se),e=Y(m.rgb),mn=min(e,min(min(a,b),min(c,d))),mx=max(e,max(max(a,b),max(c,d)));
 vec2 dir=vec2(-((a+b)-(c+d)),(a+c)-(b+d));float r=max((a+b+c+d)*.03125,.0078125),k=1./(min(abs(dir.x),abs(dir.y))+r);dir=clamp(dir*k,-6.,6.)*uPx;
 vec3 A=.5*(texture2D(tProof,uv+dir*(1./3.-.5)).rgb+texture2D(tProof,uv+dir*(2./3.-.5)).rgb),B=A*.5+.25*(texture2D(tProof,uv-dir*.5).rgb+texture2D(tProof,uv+dir*.5).rgb);float yb=Y(B);
 return vec4(yb<mn||yb>mx?A:B,m.a);}
float wipe(float p,float n){return smoothstep(n-.018,n+.018,p*1.1-.04);}
void main(){vec4 f=aa(vUv);vec3 c=f.rgb;vec2 sp=gl_FragCoord.xy/uDpr;
 vec3 w=texture2D(tWashi,sp/512.).rgb-.5;float l=Y(c);
 vec2 v=vUv-.5;c*=1.-.34*smoothstep(.30,.95,dot(v,v)*2.1)*(1.-.65*smoothstep(.35,.75,l));
 c+=w*mix(.075,.13,l);
 if(uPress<.999){
  // Pulling the print: key block, then indigo, then colour, then the lamps come on.
  vec3 paper=vec3(.925,.880,.785)+w*.12;float n=.74*(1.-vUv.x)+.10*vUv.y+.10*vnoise(vec2(vUv.y*5.,3.))+.035*vnoise(vec2(vUv.x*1.2,vUv.y*70.))+.02*vnoise(vec2(vUv.x*2.5,vUv.y*320.));
  float r1=wipe(uPress/.30,n),r2=wipe((uPress-.24)/.28,n),r3=wipe((uPress-.46)/.28,n),r4=smoothstep(.72,.98,uPress);
  vec3 o=paper*mix(vec3(1.),vec3(.16,.19,.29),f.a*r1);
  vec3 blue=mix(paper,vec3(.075,.150,.265),clamp(1.02-l*1.15,0.,1.))*mix(vec3(1.),vec3(.35,.4,.5),f.a);
  o=mix(o,blue,r2);
  float warm=smoothstep(.02,.22,c.r-c.b);o=mix(o,c*mix(vec3(1.),vec3(.36,.42,.56),warm*(1.-r4)),r3);c=o;}
 c+=(h21(gl_FragCoord.xy)-.5)/255.;gl_FragColor=vec4(c,1.);}`, finishU);

  let W = 4, H = 4;
  function setSize(cssW, cssH, ratio, screenDpr) {
    W = Math.max(4, Math.round(cssW * ratio)); H = Math.max(4, Math.round(cssH * ratio));
    info.setSize(W, H); hdr.setSize(W, H); proof.setSize(W, H); aoRT.setSize(W >> 1, H >> 1);
    let w = W, h = H; for (let i = 0; i < 6; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); downs[i].setSize(w, h); if (i < 5) ups[i].setSize(w, h); }
    u.uPx.value.set(1 / W, 1 / H); printU.uH.value = H; finishU.uPx.value.set(1 / W, 1 / H); finishU.uDpr.value = screenDpr;
  }
  const draw = (p, target) => { renderer.setRenderTarget(target); p.render(renderer); };
  function render() {
    const f = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom;
    u.uTan.value.set(f * camera.aspect, f); u.uNF.value.set(camera.near, camera.far);
    renderer.setClearColor(0x000000, 0);
    camera.layers.set(0); scene.overrideMaterial = infoMat; renderer.setRenderTarget(info); renderer.clear(); renderer.render(scene, camera); scene.overrideMaterial = null;
    camera.layers.enable(1); renderer.setRenderTarget(hdr); renderer.clear(); renderer.render(scene, camera);
    draw(aoPass, aoRT);
    let src = hdr;
    for (let i = 0; i < 6; i++) { downU.tSrc.value = src.texture; downU.uTx.value.set(1 / src.width, 1 / src.height); downU.uFirst.value = i ? 0 : 1; draw(downPass, downs[i]); src = downs[i]; }
    for (let i = 4; i >= 0; i--) { upU.tSrc.value = src.texture; upU.tAdd.value = downs[i].texture; upU.uTx.value.set(1 / src.width, 1 / src.height); upU.uK.value = .92; draw(upPass, ups[i]); src = ups[i]; }
    draw(printPass, proof); draw(finishPass, null);
  }
  /** Compile every program up front, in parallel, without blocking the page. */
  async function prepare() {
    const bench = (materials, target) => { const s = new THREE.Scene(); for (const m of materials) s.add(new THREE.Mesh(new THREE.PlaneGeometry(), m)); renderer.setRenderTarget(target); return renderer.compileAsync(s, camera); };
    camera.layers.enable(1); renderer.setRenderTarget(hdr);
    const jobs = [renderer.compileAsync(scene, camera), bench([infoMat], info), bench([aoPass, downPass, upPass, printPass].map(p => p.material), proof), bench([finishPass.material], null)];
    renderer.setRenderTarget(null); await Promise.all(jobs);
  }
  function dispose() { [info, hdr, aoRT, proof, ...downs, ...ups].forEach(t => t.dispose()); washi.dispose(); }
  return { render, prepare, setSize, dispose, print: printU, finish: finishU };
}
