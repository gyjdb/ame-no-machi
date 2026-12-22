// Rain and everything it touches: carved rain lines, splashes, drips, spillways, wet glass, mist, lamp air.
// All of it is drawn on the GPU from uTime; nothing here costs the CPU anything per frame.
import * as THREE from 'three';
import { NOISE_LOOKUP } from './kit.js';

export function buildWeather(k, scene, { steam }) {
  const { world, veil, over, OVER, GLSL_NOISE, uniforms } = k;
  let seed = 5519; const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, range = (a, b) => a + (b - a) * rand();
  const { uTime, uLampPos, uRoof } = uniforms, uRes = { value: new THREE.Vector2(1600, 900) }, uMap = { value: null }, uMapOn = { value: 0 };
  const uSignal = { value: new THREE.Color() }, uSignalPos = { value: new THREE.Vector3(5.78, 4.92, -1.60) }, GREEN = new THREE.Color('#58dcae'), AMBER = new THREE.Color('#ffb545'), RED = new THREE.Color('#f2563c');

  // ------------------------------------------------------------ where the rain lands
  // One look straight down on the finished model: height of the topmost surface at every x,z.
  // Rain stops there, splashes and rings sit there, and nothing under a roof ever gets wet.
  const MAP = 7.2, mapRT = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  uMap.value = mapRT.texture;
  const eye = new THREE.OrthographicCamera(-MAP, MAP, MAP, -MAP, .1, 60); eye.position.set(0, 30, 0); eye.up.set(0, 0, -1); eye.lookAt(0, 0, 0); eye.updateMatrixWorld(); eye.layers.set(0); eye.layers.enable(4); // 4: what throws a shadow, so the roof counts even while it is dissolved
  const heightMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide,
    vertexShader: `varying float vY;void main(){vec4 w=modelMatrix*vec4(position,1.);vY=w.y;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `varying float vY;void main(){gl_FragColor=vec4(vY,0.,0.,1.);}` });
  let surveyed = false;
  function survey(renderer) {
    const back = renderer.getRenderTarget(), material = scene.overrideMaterial; scene.overrideMaterial = heightMat;
    renderer.setRenderTarget(mapRT); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, eye); // clear: outside the block there is nothing to land on
    scene.overrideMaterial = material; renderer.setRenderTarget(back); uMapOn.value = 1; surveyed = true;
  }
  const LAND = /* glsl */`uniform sampler2D uMap;uniform float uMapOn;
float landAt(vec2 xz){vec2 q=vec2(xz.x,-xz.y)/${(MAP * 2).toFixed(2)}+.5;if(uMapOn<.5||q.x<0.||q.x>1.||q.y<0.||q.y>1.)return -99.;vec4 h=texture2D(uMap,q);return h.a>.5?h.r:-99.;}`;
  // Two rulers: uSheet in screen pixels, for the thickness of a line; uRes in page pixels, for the size of a thing.
  const VIEW = /* glsl */`uniform vec2 uRes,uSheet;
vec3 camR(){return vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);}
vec3 camU(){return vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);}
vec3 camF(){return -vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);}
float fine(){return clamp(.72+.19*uSheet.y/uRes.y,.85,1.25);}
// On a narrow page the block is small: leave some drops out, and draw the splashes smaller.
float page(){return clamp(uRes.x/1100.,.4,1.);}
float spare(float h){return step(page(),fract(h*7.7));}
// Widen a line a->b into a ribbon reaching px screen pixels to either side.
vec4 ribbon(vec3 a,vec3 b,float t,float px){vec4 A=projectionMatrix*viewMatrix*vec4(a,1.),B=projectionMatrix*viewMatrix*vec4(b,1.),C=mix(A,B,t);
 vec2 d=normalize((B.xy/max(B.w,.01)-A.xy/max(A.w,.01))*uSheet+vec2(0.,1e-5));C.xy+=vec2(-d.y,d.x)*px*2./uSheet*C.w;return C;}`;
  // How much of a pixel a line w pixels wide covers, d pixels from its middle.
  const CUT = /* glsl */`float cut(float d,float w){d=abs(d);return clamp(min(.5,d+w*.5)-max(-.5,d-w*.5),0.,1.);}`;
  // The light that hangs in wet air: the lamp's cone, the shafts out of the shop, the green before the drink
  // machines, the signal. The rain shows all of it; what is drawn further down is only the brightest part.
  const AIR = /* glsl */`uniform vec3 uLampPos,uSignal,uSignalPos;
float within(float d){return smoothstep(.05,-.05,d);}
float lampAir(vec3 p){vec3 d=p-uLampPos;float h=.28-d.y;return within(length(d.xz)-.27-.32*h)*step(0.,h)*exp(-h*.22);}
float shopAir(vec3 p){float f=p.z-.8,s=p.x-2.92;return max(step(0.,f)*within(p.y-3.25+.80*f)*within(abs(p.x+.97)-3.85*(1.+.10*f))*exp(-f*.24),
 .8*step(0.,s)*within(p.y-3.25+.80*s)*within(abs(p.z+1.50)-2.16*(1.+.10*s))*exp(-s*.30));}
float vendAir(vec3 p){float f=p.z-.36;return step(0.,f)*within(p.y-2.15+.5*f)*within(abs(p.x+5.81)-.80*(1.+.2*f))*exp(-f*.6);}
vec3 airLight(vec3 p){vec3 g=p-uSignalPos;return step(0.,p.y)*(vec3(1.,.70,.35)*(lampAir(p)+shopAir(p)*.8)+vec3(.42,1.,.70)*vendAir(p)+uSignal*exp(-dot(g,g)*7.));}`;

  const strip = rows => { const p = [], ix = []; for (let i = 0; i < rows; i++) { const t = i / (rows - 1); p.push(-1, t, 0, 1, t, 0); if (i) { const a = i * 2; ix.push(a - 2, a - 1, a + 1, a - 2, a + 1, a); } } return [new Float32Array(p), ix]; };
  const shared = { uTime, uRes, uMap, uMapOn, uLampPos, uRoof, uSignal, uSignalPos, uNoise: uniforms.uNoise, tDepth: uniforms.tDepth, uSheet: uniforms.uSheet, uPress: uniforms.uPress };
  function many(rows, count, attrs, material, order, top = false) {
    const g = new THREE.InstancedBufferGeometry(), [p, ix] = strip(rows); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(ix);
    for (const [name, size, fill] of attrs) { const a = new Float32Array(count * size); for (let i = 0; i < count; i++) a.set(fill(i), i * size); g.setAttribute(name, new THREE.InstancedBufferAttribute(a, size)); }
    g.instanceCount = count;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, ...material, uniforms: { ...shared, ...material.uniforms }, ...(top ? { depthTest: false } : {}) }));
    m.frustumCulled = false; m.renderOrder = order; scene.add(top ? over(m) : veil(m)); return m;
  }

  // ------------------------------------------------------------ rain
  // Drawn as printmakers cut it: fine, long, parallel, one constant slant on the page.
  // The lines are laid out on the page itself at three depths, so there is never an edge to the rain.
  // By itself it is only a dim blue; what light it crosses, it shows.
  const RAINS = 1250;
  const rain = many(8, RAINS, [['aDrop', 4, j => { const i = j * 739 % RAINS; return [(i * .7548776662) % 1, (i * .5698402909) % 1, rand(), (i + .5) / RAINS]; }]], {
    vertexShader: /* glsl */`attribute vec4 aDrop;uniform float uTime;varying float vA,vS,vT,vWide;varying vec3 vC;${LAND}${VIEW}${AIR}
void main(){
 vec3 R=camR(),F=camF();float D=length(cameraPosition-vec3(0.,2.,0.)),el=clamp(-F.y,0.,1.);
 // far, middle and near blocks of rain
 float far=step(aDrop.w,.52),nearB=step(.91,aDrop.w),turn=far>.5?2.:(nearB>.5?-4.:0.);
 float dk=far>.5?mix(1.25,1.80,aDrop.z):(nearB>.5?mix(.52,.72,aDrop.z):mix(.78,1.22,aDrop.z));
 float depth=D*dk,hw=depth/projectionMatrix[0][0]*1.25,hh=depth/projectionMatrix[1][1]/max(sqrt(1.-el*el),.40)*1.45;
 float az=atan(F.x,F.z)/6.2831853,s=fract(aDrop.z*13.7);
 float u=fract(aDrop.x+az*turn)*2.-1.,v=1.-2.*fract(aDrop.y+uTime*(.44+.16*s)+(dk-1.)*el*.6);
 vec3 fall=normalize(vec3(0.,1.,0.)+R*.105);
 vec3 p=cameraPosition+F*depth+R*u*hw+fall*v*hh;
 float len=hh*(far>.5?mix(.06,.13,s):(nearB>.5?mix(.17,.27,s):mix(.10,.20,s)));
 vec3 q=p+fall*len;float land=landAt(p.xz);
 float gone=0.;if(q.y<land)gone=1.;else if(p.y<land)p+=fall*(land-p.y);
 float land2=landAt(q.xz);if(q.y<land2)gone=1.;
 float t=position.y;vec3 m=mix(p,q,t);
 // Quiet where the line would cross the shop.
 vec3 rd=m-cameraPosition,iv=1./(rd+vec3(1e-5)),a=(vec3(-5.1,.1,-5.)-cameraPosition)*iv,b=(vec3(3.4,4.1,1.7)-cameraPosition)*iv;
 vec3 lo=min(a,b),hi=max(a,b);float tn=max(lo.x,max(lo.y,lo.z)),tf=min(hi.x,min(hi.y,hi.z));
 float hush=smoothstep(0.,2.2,(tf-tn)*length(rd))*smoothstep(.98,1.02,tn);
 vec3 lit=airLight(m);float l=min(max(lit.r,lit.g),1.);
 vC=mix(vec3(.16,.32,.50),lit*1.1/max(l,.01),smoothstep(0.,.35,l));
 float w=(far>.5?.82:(nearB>.5?1.25:1.02))*fine();
 vA=(far>.5?.22:(nearB>.5?.30:.34))*mix(.45,1.,s)*(1.-.72*hush)*(1.+1.2*l);
 vA*=1.-.94*smoothstep(.52,.86,el);vA*=1.-gone;
 float reach=w*.5+.75;vWide=w;vS=position.x*reach;vT=t;gl_Position=gone>.5?vec4(0.,0.,2.,1.):ribbon(p,q,t,position.x*reach);}`,
    fragmentShader: `varying float vA,vS,vT,vWide;varying vec3 vC;${OVER}${CUT}void main(){if(behind())discard;float a=vA*cut(vS,vWide*smoothstep(1.,.25,vT))*smoothstep(0.,.03,vT);gl_FragColor=vec4(inked(vC),laid(a));}`,
  }, 6, true);

  // The finest rain is only there where a light catches it, and draws the shape of that light in the air.
  // [x0,x1,z0,z1,top,count]
  const L = uLampPos.value, LIT = [[L.x - 1.9, L.x + 1.9, L.z - 1.9, L.z + 1.9, L.y + .4, 330], [-5.9, 4.2, 1.68, 4.7, 2.7, 240], [3.52, 6.3, -4.4, 1.6, 2.8, 60], [-6.9, -4.7, .4, 2.6, 2.2, 46], [uSignalPos.value.x - .5, uSignalPos.value.x + .5, uSignalPos.value.z - .1, uSignalPos.value.z + .7, uSignalPos.value.y + .7, 14]].flatMap(b => Array(b[5]).fill(b));
  many(5, LIT.length, [['aDrop', 4, () => [rand(), rand(), rand(), rand()]], ['aBox', 4, i => LIT[i].slice(0, 4)], ['aTop', 1, i => [LIT[i][4]]]], {
    vertexShader: /* glsl */`attribute vec4 aDrop,aBox;attribute float aTop;uniform float uTime;varying float vS,vT,vK,vWide;varying vec3 vW;${LAND}${VIEW}
void main(){vec3 fall=normalize(vec3(0.,1.,0.)+camR()*.105);float H=aTop+.8,f=fract(aDrop.z+uTime*(6.4+2.*aDrop.w)/H);
 vec2 at=mix(aBox.xz,aBox.yw,aDrop.xy);vec3 p=vec3(at.x,0.,at.y)+fall*H*(1.-f)-vec3(fall.x,0.,fall.z)*H*.4;float len=.30+.45*aDrop.w;
 float land=landAt(p.xz);vec3 q=p+fall*len;float gone=step(q.y,land)+smoothstep(.55,.88,clamp(-camF().y,0.,1.))+spare(aDrop.z);if(p.y<land)p+=fall*(land-p.y);
 vW=mix(p,q,position.y);vWide=1.0*fine();vK=(aTop>4.?.75+.75*aDrop.w:.35+.65*aDrop.w)*max(1.-gone,0.);vT=position.y;vS=position.x*(vWide*.5+.75);gl_Position=gone>=1.?vec4(0.,0.,2.,1.):ribbon(p,q,position.y,vS);}`,
    fragmentShader: /* glsl */`varying float vS,vT,vK,vWide;varying vec3 vW;${AIR}${OVER}${CUT}
void main(){if(behind())discard;vec3 c=airLight(vW);float l=max(c.r,c.g);if(l<.01)discard;gl_FragColor=vec4(inked(c/l*1.6),laid(min(l,1.)*vK*cut(vS,vWide*smoothstep(1.,.3,vT))));}`,
  }, 6, true);

  // ------------------------------------------------------------ splashes
  // Little crowns of three to five knife-strokes. [x0,x1,z0,z1,count]: where the eye expects them.
  const SITES = [
    [-6.9, 6.9, -6.9, 6.9, 76], [-5, 3, 1.30, 1.60, 22], [-5, 3.05, .62, .92, 11], [2.86, 3.22, -4.9, .8, 9], [-3.95, -1.4, -3.92, -3.42, 10],
    [-6.32, -5.18, -1.72, .34, 16], [3.2, 3.76, -4.68, -3.48, 5], [-6.7, 4.0, 1.70, 2.12, 40], [3.5, 4.53, -4.4, 1.7, 30], [6.36, 6.44, -6.6, 1.6, 9], [-5, 3, 1.66, 1.76, 26], [2.9, 4.0, -5.8, -5.1, 5],
    [L.x - 2, L.x + 1.2, L.z - 1.4, L.z + 2.2, 22],
  ].flatMap(([a, b, c, d, n]) => Array.from({ length: n }, () => [a, b, c, d]));
  many(2, SITES.length, [['aRect', 4, i => SITES[i]], ['aSeed', 1, () => [rand()]]], {
    vertexShader: /* glsl */`attribute vec4 aRect;attribute float aSeed;uniform float uTime,uRoof;varying vec2 vP;varying float vF,vK,vPx,vL;varying vec3 vC;${GLSL_NOISE}${LAND}${VIEW}${AIR}
void main(){float T=uTime*(1.1+.9*aSeed)+aSeed*31.,n=floor(T);vF=(T-n)*2.4;vK=h11(n*1.37+aSeed*91.);
 vec2 r=h22(vec2(n*.73+aSeed*57.,aSeed*113.+n));vec2 xz=mix(aRect.xz,aRect.yw,r);float land=landAt(xz);
 float gone=step(1.,vF)+step(land,.09)+step(5.6,land)+spare(aSeed);if(land>3.8)gone+=step(uRoof,.7);
 float m=2.*length(cameraPosition-vec3(xz.x,land,xz.y))/projectionMatrix[1][1],size=max(.080+.045*vK,m/uRes.y*(5.2+1.6*vK)*sqrt(page()));vPx=size/m*uSheet.y;
 vP=vec2(position.x,position.y*1.25-.12);vec3 p=vec3(xz.x,land+.004,xz.y)+(camR()*vP.x+normalize(camU()+vec3(0.,.35,0.))*vP.y)*size;
 vec3 lit=airLight(vec3(xz.x,land+.05,xz.y));vL=min(max(lit.r,lit.g),1.);vC=mix(vec3(.30,.52,.70),lit/max(vL,.01)*1.5+.35,smoothstep(0.,.35,vL));
 gl_Position=gone>.5?vec4(0.,0.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: /* glsl */`varying vec2 vP;varying float vF,vK,vPx,vL;varying vec3 vC;${OVER}${CUT}
// One thrown bead: it climbs, tips over and falls, leaving a single short cut along its path.
float bead(float vx,float vy,float t){vec2 q=vec2(vx*t,vy*t-2.1*t*t),d=vec2(vx,vy-4.2*t);d=normalize(d)*min(.40-.20*t,1.1*t);vec2 e=vP-q;float h=clamp(dot(e,d)/dot(d,d),-1.,0.);return cut(length(e-d*h)*vPx,1.4*(1.+.5*h));}
void main(){if(behind())discard;float t=.20+.80*vF,k=vK*2.-1.;
 float a=max(bead(-.62+.18*k,1.55+.25*k,t),bead(.50+.24*k,1.80-.3*k,t));a=max(a,.85*bead(.10-.28*k,2.05,t*.92));if(vK>.55)a=max(a,.85*bead(-.98,.95+.4*vK,t));if(vK<.6)a=max(a,.85*bead(.95,1.15-.3*vK,t));
 float l=length(vP*vec2(1.,2.9)),R=.16+.72*(1.-(1.-t)*(1.-t));a=max(a,.55*cut((l-R)/fwidth(l),1.)*step(vP.y,.04));
 // Where the ground is lit, the blow itself flashes: one short level cut.
 float hit=vL*cut(vP.y*vPx,1.6)*cut(vP.x*vPx*.22,1.)*smoothstep(.30,.0,vF);
 gl_FragColor=vec4(inked(vC*(1.+hit)),laid(max(a*(1.-vF*vF)*smoothstep(0.,.12,vF)*mix(.60,.90,vL),hit)));}`,
  }, 5, true);

  // Rings on level paving, two or three hair lines each. Only where the whole ring fits on the flat.
  many(2, 120, [['aSeed', 1, () => [rand()]]], {
    vertexShader: /* glsl */`attribute float aSeed;uniform float uTime,uRoof;varying vec2 vP;varying float vF;varying vec3 vC;${GLSL_NOISE}${LAND}${AIR}
void main(){float T=uTime*(.40+.30*aSeed)+aSeed*17.,n=floor(T);vF=T-n;vec2 r=h22(vec2(n*.91+aSeed*71.,aSeed*37.+n));vec2 c=(r-.5)*13.7;float R=.10+.13*h11(aSeed*13.+n),h=landAt(c);
 float flat_=0.;for(int i=0;i<4;i++){float a=float(i)*1.5708+.4;flat_=max(flat_,abs(landAt(c+vec2(cos(a),sin(a))*R)-h));}
 float gone=step(h,.09)+step(.022,flat_)+(h>3.8?step(uRoof,.7):0.);vP=vec2(position.x,position.y*2.-1.);vec3 p=vec3(c.x+vP.x*R,h+.012,c.y+vP.y*R);
 vec3 lit=airLight(p+vec3(0.,.05,0.));float l=min(max(lit.r,lit.g),1.);vC=mix(vec3(.24,.44,.62),lit*1.1/max(l,.01),smoothstep(0.,.35,l));gl_Position=gone>.5?vec4(0.,0.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: /* glsl */`varying vec2 vP;varying float vF;varying vec3 vC;${OVER}${CUT}void main(){if(behind())discard;float l=length(vP),w=fwidth(l),g=.94*(1.-(1.-vF)*(1.-vF));
 float a=cut((l-g)/w,1.15)+.6*cut((l-g*.66)/w,1.)*smoothstep(.1,.3,vF)+.3*cut((l-g*.38)/w,1.)*smoothstep(.3,.5,vF);
 gl_FragColor=vec4(inked(vC),laid(min(a,1.)*(1.-vF)*sqrt(1.-vF)*mix(.40,.18,smoothstep(.05,.30,w))));}`,
  }, 3, true);

  // ------------------------------------------------------------ drips off the canopy lip
  // Beads swell under the gutter's lower edge, catch the shop's light as they ripen, and let go one at a time.
  const drips = []; for (let i = 0; i < 27; i++) drips.push([-4.86 + i * .308 + range(-.13, .13), 0, rand(), range(2.2, 8)]); for (let i = 0; i < 13; i++) drips.push([1.40 - i * .38 + range(-.15, .15), 1, rand(), range(2.2, 8)]);
  many(4, drips.length, [['aDrip', 4, i => drips[i]]], {
    vertexShader: /* glsl */`attribute vec4 aDrip;uniform float uTime;varying float vA,vS,vT,vWide,vDown;${LAND}${VIEW}
void main(){vec2 at=aDrip.y<.5?vec2(aDrip.x,1.634):vec2(3.474,aDrip.x);float top=3.274,P=aDrip.w,f=fract(uTime/P+aDrip.z)*P,tf=max(f-P+.85,0.),hang=smoothstep(P*.25,P-.95,f),down=step(.001,tf),big=.65+.35*fract(aDrip.z*7.7);
 float len=mix((.008+.030*hang)*big,.024+min(tf*.62,.34),down),y=top-len-4.9*tf*tf,floor_=landAt(at+(aDrip.y<.5?vec2(0.,.10):vec2(.10,0.)));
 float gone=step(y+len,floor_);vec3 a=vec3(at.x,max(y,floor_),at.y),b=vec3(at.x,y+len,at.y);
 float px=.5*projectionMatrix[1][1]*uSheet.y/length(cameraPosition-a);vWide=mix(max(1.7,.010*px)*big,1.1*fine(),down);
 vA=mix(.60*hang*hang,.42,down);vDown=down;vT=position.y;vS=position.x*(vWide*.5+.75);gl_Position=gone>.5?vec4(0.,0.,2.,1.):ribbon(a,b,position.y,vS);}`,
    fragmentShader: `varying float vA,vS,vT,vWide,vDown;${OVER}${CUT}void main(){if(behind())discard;float b=max(1.-vT/.38,0.),round_=sqrt(1.-b*b)*pow(1.-max(vT-.38,0.)/.62,.7);
 gl_FragColor=vec4(inked(vec3(1.35,1.12,.76)),laid(vA*cut(vS,vWide*mix(round_,smoothstep(1.,.35,vT),vDown))));}`,
  }, 5, true);

  // Lamplight and shop light that spill over the rim of the block. Mist and falling water both show it.
  const RIM = /* glsl */`float rimLight(vec3 p){float f=p.z-6.9,s=p.x-6.9;return max(step(0.,f)*exp(-f*.42)*exp(-pow((p.x-.2)*.23,2.)),step(0.,s)*exp(-s*.42)*exp(-pow((p.z-1.6)*.27,2.)));}`;

  // ------------------------------------------------------------ spillways
  // Where a puddle finds the rim of the block, water leaves the picture as a few cut threads. [x,z,turn,half width]
  const SPILL = [[3.62, 7.0, 0, .125], [-4.78, 7.0, 0, .07], [7.0, 5.42, 1, .10], [-7.0, 4.02, 3, .09], [5.80, -7.0, 2, .11]];
  many(16, SPILL.length, [['aSpill', 4, i => SPILL[i]], ['aSeed', 1, () => [rand()]]], {
    vertexShader: /* glsl */`attribute vec4 aSpill;attribute float aSeed;varying vec2 vP;varying float vK,vL,vSeen;${RIM}
void main(){float a=aSpill.z*1.5707963;vec3 o=vec3(sin(a),0.,cos(a)),t=vec3(cos(a),0.,-sin(a));float d=position.y*position.y*3.6;vK=aSeed;
 float w=aSpill.w*(1.+.10*d);vP=vec2(position.x,d);vec3 p=vec3(aSpill.x,.058,aSpill.y)+t*position.x*w+o*(-.05+.075*smoothstep(0.,.04,d)+.20*(1.-exp(-d*.8)));p.y-=max(d-.012,0.);
 vL=rimLight(vec3(aSpill.x,0.,aSpill.y))*exp(-d*1.6);vSeen=smoothstep(0.,.12,dot(o,normalize(cameraPosition-p)));gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: /* glsl */`uniform float uTime;varying vec2 vP;varying float vK,vL,vSeen;${NOISE_LOOKUP}${OVER}${CUT}
void main(){if(behind())discard;float d=vP.y,a=0.,fw=fwidth(vP.x);for(int i=0;i<6;i++){float f=float(i),r=h11(f*3.1+vK*17.);
  float x=(f-2.5)*.29+(r-.5)*.40;x=x*mix(1.,.62+.5*r,smoothstep(0.,1.4,d))+.09*sin(d*(1.3+r)+f*2.+uTime*.6)*min(d,1.);float w=(.045+.05*r)*mix(1.,.5,smoothstep(0.,2.2,d));
  float run=vnoise(vec2(f*9.+vK*40.,d*2.1/(1.+d*.35)-uTime*(3.0+r))),k=smoothstep(0.,1.7,d+r*.7-.2);
  a=max(a,cut((vP.x-x)/fw,max(w/fw,.9))*smoothstep(mix(-.35,.66,k),mix(-.1,.78,k),run)*(.55+.45*r));}
 vec3 c=mix(mix(vec3(.20,.40,.56),vec3(.08,.20,.34),smoothstep(0.,1.6,d)),vec3(1.,.80,.50),smoothstep(0.,.35,vL));gl_FragColor=vec4(inked(c),laid(a*smoothstep(3.0,.3,d)*mix(.40,.70,vL)*vSeen));}`,
  }, 4, true);

  // ------------------------------------------------------------ rain on the panes
  const paneMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime, uSky: uniforms.uSky, uNoise: uniforms.uNoise },
    vertexShader: `attribute vec2 aSize;varying vec2 vU,vZ;varying vec3 vW,vN;void main(){vU=uv*aSize;vZ=aSize;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vN=mat3(modelMatrix)*normal;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: /* glsl */`uniform float uTime;uniform vec3 uSky;varying vec2 vU,vZ;varying vec3 vW,vN;${NOISE_LOOKUP}
// Irregular beads: a dark upper lip and a small pale foot, as a bead really shows a lit room upside down.
vec2 beads(vec2 p,float cell,float dens,float px){vec2 c=floor(p/cell),o=h22(c+cell*91.);float r=h21(c+5.3);if(r>dens)return vec2(0.);
 float R=cell*(.10+.17*h21(c+8.8));vec2 d=p-(c+.3+.4*o)*cell;d.x*=1.12+.3*(o.y-.5);d+=(vec2(vnoise(p/cell*3.+o*9.),vnoise(p/cell*3.+31.))-.5)*R*.55;
 float l=length(d),e=px*.7;float body=smoothstep(R+e,R-e,l),foot=body*smoothstep(-R*.05,R*.55,-d.y)*smoothstep(R*1.02,R*.6,l);return vec2(body,foot)*min(1.,R/px*.8);}
void main(){vec2 p=vU;vec2 seedP=p+vZ*3.7;float dist=length(cameraPosition-vW);vec3 V=(cameraPosition-vW)/dist;float fr=pow(1.-abs(dot(V,normalize(vN))),3.),px=max(fwidth(p.x),fwidth(p.y));
 float side=min(p.x,vZ.x-p.x),top=vZ.y-p.y;float edge=max(exp(-side*side*46.),exp(-top*top*9.)),near=1.-smoothstep(9.,24.,dist);
 vec2 b=beads(seedP,.052,.05+.42*edge,px)+beads(seedP+3.3,.027,.03+.34*edge,px)*.8;
 // A few fine runs, each a wandering hair with a bead at its foot.
 float ci=floor(seedP.x/.31),r=h11(ci*3.7+1.),x=(ci+.5)*.31+(r-.5)*.17+.018*(vnoise(vec2(ci*7.,p.y*3.5))-.5)*2.;float go=fract(uTime*(.016+.022*r)+r*7.);go=go+.035*sin(go*40.);
 float y0=vZ.y*(1.02-go*1.05),on=step(.52,h11(ci*9.1+4.)),w=.0032+px*.55;float tail=smoothstep(y0-.01,y0+.02,p.y)*smoothstep(y0+1.25,y0+.05,p.y);
 float run=smoothstep(w,w*.3,abs(seedP.x-x))*tail*(.55+.45*vnoise(vec2(ci,p.y*38.)))*on;vec2 hd=vec2(seedP.x-x,(p.y-y0)*.62);float head=smoothstep(.0085+px*.5,.0085-px*.5,length(hd))*on;
 // Condensation gathers in the lower corners, wiped where water has run.
 vec2 k=vec2(side/.46,p.y/.40);float fog=exp(-dot(k,k)*1.15)*smoothstep(.12,.62,fbm(p*3.1+vZ*5.)+exp(-dot(k,k)*3.)*.35);fog+=.35*exp(-p.y*p.y*90.);fog*=1.-.75*smoothstep(.022,.006,abs(seedP.x-x))*step(y0,p.y)*on;
 float band=smoothstep(.0,.3,sin((vW.x+vW.z)*1.15+p.y*.75+1.6))*smoothstep(1.,.5,sin((vW.x+vW.z)*1.15+p.y*.75+1.6));
 vec3 c=vec3(0.);float a=0.; // composited back to front, premultiplied
 float fa=clamp(fog*.24,0.,.24);c=mix(c,vec3(1.,.83,.56)*.92,fa);a=mix(a,1.,fa);
 float ba=fr*.26+band*.018;c=mix(c,uSky*1.5,ba);a=mix(a,1.,ba);
 float da=clamp((b.x*.30+head*.34)*near,0.,1.);c=mix(c,vec3(.11,.19,.25),da);a=mix(a,1.,da);
 float la=clamp((b.y*.62+run*.30+head*smoothstep(.001,-.006,p.y-y0)*.6)*near,0.,1.);c=mix(c,vec3(1.05,.98,.82),la);a=mix(a,1.,la);
 gl_FragColor=vec4(c,a);}`,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const pane = (x, y, z, w, h, r) => { const g = new THREE.PlaneGeometry(w, h); g.setAttribute('aSize', new THREE.Float32BufferAttribute([w, h, w, h, w, h, w, h], 2)); const m = new THREE.Mesh(g, paneMat); m.position.set(x, y, z); m.rotation.y = r; m.renderOrder = 4; world.add(veil(m)); };
  for (const [x, w] of [[-3.58, 2.4], [-1.345, 1.87], [2.34, .91]]) pane(x, 1.99, .79, w, 2.77, 0);
  for (const [z, d] of [[-2.60, 2.06], [-.40, 2.12]]) pane(2.906, 1.96, z, d, 2.78, Math.PI / 2);

  // Oden steam: a slow curl above the counter.
  const stMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime, uNoise: uniforms.uNoise },
    vertexShader: `varying vec2 vU;void main(){vU=uv;vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.);c.xy+=position.xy;gl_Position=projectionMatrix*c;}`,
    fragmentShader: `uniform float uTime;varying vec2 vU;${NOISE_LOOKUP}void main(){vec2 p=vU;p.x+=(vnoise(vec2(p.y*3.-uTime*.5,1.))-.5)*.5*p.y;float a=fbm(vec2(p.x*5.,p.y*3.-uTime*.55));a=smoothstep(.42,.75,a)*smoothstep(0.,.15,p.y)*smoothstep(1.,.35,p.y)*smoothstep(.5,.15,abs(p.x-.5));gl_FragColor=vec4(1.,.95,.86,a*.30);}` });
  const st = new THREE.Mesh(new THREE.PlaneGeometry(.55, .85), stMat); st.position.set(steam.x, steam.y + .34, steam.z); st.renderOrder = 3; world.add(veil(st));

  // ------------------------------------------------------------ mist
  // Suyari-gasumi round the foot of the block: flat drifts in banks of three or four, always level on the page,
  // cut clean along the top, wiped away below and towards one end. Each bank keeps its own place round the block,
  // so an orbit passes it like anything else, and lies lower than the stand, so nothing cuts through it.
  // [across, nearer, height, half length, half depth, strength], in metres from the middle, as seen from the first view.
  const DRIFTS = [
    [-12.6, 3.4, -1.5, 5.8, .80, .90], [-15.4, 4.6, -1.5, 6.2, .60, .75], [-10.6, 5.6, -1.7, 4.4, .50, .70], [-14.0, 6.6, -1.7, 5.0, .75, .55],
    [-8.8, 9.0, -1.9, 5.0, .70, .75], [-11.6, 10.2, -2.0, 6.0, .55, .60], [-6.2, 11.0, -2.1, 4.2, .50, .55],
    [-1.6, 12.4, -2.1, 5.4, .75, .75], [2.4, 13.4, -2.2, 5.8, .55, .60], [-3.4, 14.2, -2.2, 4.6, .60, .45],
    [8.4, 7.2, -1.9, 4.4, .55, .70], [10.6, 8.2, -1.9, 5.8, .80, .75], [7.2, 9.6, -2.1, 4.8, .55, .55],
    [12.8, 2.0, -1.7, 4.6, .55, .75], [15.4, 3.0, -1.7, 6.2, .80, .80], [13.2, 4.4, -1.8, 5.2, .50, .60], [16.8, .8, -1.6, 5.0, .50, .60],
    [11.8, -4.6, -1.6, 5.2, .70, .70], [14.8, -3.6, -1.6, 5.6, .55, .60], [9.4, -7.6, -1.7, 5.0, .55, .60],
    [2.2, -11.8, -1.8, 6.0, .75, .70], [-2.0, -12.8, -1.8, 5.4, .55, .55], [5.6, -10.8, -1.9, 4.4, .50, .55],
    [-9.4, -7.4, -1.7, 5.2, .70, .70], [-12.4, -6.4, -1.7, 5.8, .55, .60], [-7.6, -9.6, -1.9, 4.6, .50, .50], [-13.6, -1.4, -1.5, 5.0, .60, .65],
  ].map(([x, d, ...rest]) => { const a = Math.atan2(9.4, 17.4), c = Math.cos(a), n = Math.sin(a); return [x * c + d * n, d * c - x * n, ...rest]; });
  many(2, DRIFTS.length, [['aAt', 4, i => DRIFTS[i].slice(0, 4)], ['aHow', 3, i => [...DRIFTS[i].slice(4), rand()]]], {
    uniforms: { uMist: uniforms.uMist },
    vertexShader: /* glsl */`attribute vec4 aAt;attribute vec3 aHow;uniform float uTime;varying vec3 vW;varying vec2 vP,vR;varying float vA,vEnd;
void main(){vec2 rt=normalize(vec2(viewMatrix[0][0],viewMatrix[2][0])),aw=vec2(rt.y,-rt.x),c=aAt.xy+rt*1.4*sin(uTime*(.03+.02*aHow.z)+aHow.z*40.);
 // As thick on the page from a low eye as from a high one.
 vR=vec2(aAt.w,aHow.x*min(.33/max(viewMatrix[1][2],.05),2.));vP=vec2(position.x*vR.x,(position.y*2.-1.)*vR.y)*1.04;vEnd=fract(aHow.z*9.3)<.5?-1.:1.;
 vec2 q=c+rt*vP.x+aw*vP.y;vW=vec3(q.x,aAt.z,q.y);
 vA=aHow.y*(1.-.6*smoothstep(.45,.9,viewMatrix[1][2]))*mix(.4,1.,smoothstep(16.,30.,length(cameraPosition)))*smoothstep(3.,12.,distance(cameraPosition.xz,c));gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}`,
    fragmentShader: /* glsl */`uniform vec3 uMist;varying vec3 vW;varying vec2 vP,vR;varying float vA,vEnd;${RIM}
void main(){float s=vP.x/vR.x,r=vR.y*(1.-.55*s*s),d=length(vec2(max(abs(vP.x)-vR.x+r,0.),vP.y))-r,w=fwidth(d)*.7,a=smoothstep(w,-w,d)*vA*smoothstep(-1.,.3,s*vEnd);if(a<.004)discard;
 a*=smoothstep(-.95,.75,vP.y/r);gl_FragColor=vec4(uMist*1.9+vec3(.070,.062,.018)*rimLight(vW),a*.42);}`,
  }, 4);

  // ------------------------------------------------------------ light standing in the air
  // Only as much as the eye would add for itself: a breath of light out of each window and before the drink
  // machines, leaning off the mullions, and one short cone under the lamp. A sheet of light is there only for an eye
  // before the shop, not low and not from the side, so it never stands in the night as a solid thing.
  const lp = [], ln = [], lc = [], lx = [];
  /** A lattice of points: at(i, j) -> [x, y, z, strength], j running down the light. Only the cone has a facing(i) -> normal. */
  function sheetOfLight(nu, nv, tint, at, facing = () => [0, 0, 0]) {
    const o = lp.length / 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const [x, y, z, a] = at(i / nu, j / nv); lp.push(x, y, z); ln.push(...facing(i / nu)); lc.push(...tint.map(v => v * a)); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = o + j * (nu + 1) + i, b = a + nu + 1; lx.push(a, b, b + 1, a, b + 1, a + 1); }
  }
  const ease = THREE.MathUtils.smoothstep;
  /** Light leaving an opening u0..u1 in the front: one slanting sheet, fullest a hand's breadth from the mullion at u1, wiped off across. */
  function shaft(u0, u1, { z, middle, top, slope, fan, reach, tint, wipe }) {
    sheetOfLight(9, 14, tint, (i, j) => { const f = j * reach, e = (1 - i) ** 2, u = u1 + (u0 - u1) * e; return [middle + (u - middle) * (1 + fan * f), top - slope * f, z + f, wipe(j) * (1 - e) ** 1.7 * ease(u1 - u, 0, .24)]; });
  }
  for (const [a, b] of [[-4.80, -2.36], [-2.30, -.38], [-.32, .73], [.78, 1.80], [1.86, 2.85]]) shaft(a, b, { z: .80, middle: -.97, top: 3.25, slope: .80, fan: .10, reach: 3.98, tint: [.090, .062, .026], wipe: j => (.25 + .75 * ease(j, .10, .36)) * (1 - ease(j, .36, .97)) });
  for (const [a, b] of [[-6.60, -5.83], [-5.79, -5.02]]) shaft(a, b, { z: .37, middle: -5.81, top: 2.15, slope: .5, fan: .2, reach: 2.4, tint: a < -6 ? [.012, .054, .034] : [.030, .046, .030], wipe: j => 1 - ease(j, .05, .95) });
  sheetOfLight(56, 12, [.105, .073, .025], (i, j) => { const h = j * 3.2, q = .27 + .32 * h, t = -i * Math.PI * 2; return [L.x + Math.cos(t) * q, L.y + .28 - h, L.z + Math.sin(t) * q, Math.exp(-j * 1.6) * (1 - ease(j, .15, 1))]; }, i => { const t = -i * Math.PI * 2; return [Math.cos(t) * .952, .305, Math.sin(t) * .952]; });
  const lights = new THREE.BufferGeometry(), uAir = { value: 1 }; for (const [name, a] of [['position', lp], ['normal', ln], ['aTint', lc]]) lights.setAttribute(name, new THREE.Float32BufferAttribute(a, 3)); lights.setIndex(lx);
  const standing = new THREE.Mesh(lights, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uAir },
    vertexShader: /* glsl */`attribute vec3 aTint;uniform float uAir;varying vec3 vC;
void main(){vec3 V=normalize(cameraPosition-position);vC=aTint*uAir*(dot(normal,normal)>.5?abs(dot(normal,V)):smoothstep(.50,.82,V.z)*smoothstep(.06,.33,V.y)*smoothstep(.80,.45,V.y));gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 vC;void main(){gl_FragColor=vec4(vC,1.);}` })); standing.renderOrder = 5; scene.add(veil(standing));

  // A small glow round the lamp's globe, and round whichever lens of the signal is lit. It ends in nothing.
  many(2, 2, [['aAt', 4, i => i ? [0, 0, 0, .34] : [L.x, L.y + .16, L.z, 1.15]]], {
    blending: THREE.AdditiveBlending, uniforms: { uAir },
    vertexShader: /* glsl */`attribute vec4 aAt;uniform vec3 uSignal,uSignalPos;uniform float uAir;varying vec2 vP;varying vec3 vC;
void main(){bool lamp=aAt.w>.5;vec3 at=lamp?aAt.xyz:uSignalPos;vP=vec2(position.x,position.y*2.-1.);vec3 V=normalize(cameraPosition-at);vC=lamp?vec3(.17,.105,.042)*(.35+.65*uAir)*smoothstep(.85,.5,V.y):uSignal*.12*smoothstep(.1,.5,V.z)*smoothstep(.75,.4,V.y);
 vec4 c=viewMatrix*vec4(at,1.);c.xy+=vP*aAt.w;gl_Position=projectionMatrix*c;}`,
    fragmentShader: `varying vec2 vP;varying vec3 vC;void main(){float q=max(1.-dot(vP,vP),0.);gl_FragColor=vec4(vC*q*q*q,1.);}`,
  }, 5);

  return {
    brushes: [heightMat], resurvey() { surveyed = false; },
    setSize(w, h) { uRes.value.set(w, h); rain.geometry.instanceCount = Math.round(RAINS * Math.min(1, Math.max(.25, w / 1500))); /* same density on a narrow page */ },
    update(t, { renderer, camera }) {
      if (!surveyed && renderer) survey(renderer);
      const far = camera.position.length(); uAir.value = ease(far, 13, 25); // close by, the air is clear
      const st = t % 34, i = st < 17 ? 0 : st < 20 ? 1 : 2; uSignal.value.copy([GREEN, AMBER, RED][i]); uSignalPos.value.x = 5.78 + i * .30; // the same clock as scene.js
    },
  };
}
