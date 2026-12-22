// Rain and everything it touches: carved rain lines, splashes, drips, spillways, wet glass, mist, lamp air.
// All of it is drawn on the GPU from uTime; nothing here costs the CPU anything per frame.
import * as THREE from 'three';

export function buildWeather(k, scene, { steam }) {
  const { world, veil, GLSL_NOISE, uniforms } = k;
  let seed = 5519; const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, range = (a, b) => a + (b - a) * rand();
  const { uTime, uLampPos, uLampColor, uRoof } = uniforms, uRes = { value: new THREE.Vector2(1600, 900) }, uMap = { value: null }, uMapOn = { value: 0 };

  // ------------------------------------------------------------ where the rain lands
  // One look straight down on the finished model: height of the topmost surface at every x,z.
  // Rain stops there, splashes and rings sit there, and nothing under a roof ever gets wet.
  const MAP = 7.2, mapRT = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  uMap.value = mapRT.texture;
  const eye = new THREE.OrthographicCamera(-MAP, MAP, MAP, -MAP, .1, 60); eye.position.set(0, 30, 0); eye.up.set(0, 0, -1); eye.lookAt(0, 0, 0); eye.updateMatrixWorld(); eye.layers.set(0); eye.layers.enable(2);
  const heightMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide,
    vertexShader: `varying float vY;void main(){mat4 m=modelMatrix;
#ifdef USE_INSTANCING
 m=modelMatrix*instanceMatrix;
#endif
 vec4 w=m*vec4(position,1.);vY=w.y;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `varying float vY;void main(){gl_FragColor=vec4(vY,0.,0.,1.);}` });
  function survey(renderer) {
    const back = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate, over = scene.overrideMaterial;
    renderer.shadowMap.autoUpdate = false; scene.overrideMaterial = heightMat;
    renderer.setRenderTarget(mapRT); renderer.clear(); renderer.render(scene, eye);
    scene.overrideMaterial = over; renderer.shadowMap.autoUpdate = auto; renderer.setRenderTarget(back); uMapOn.value = 1;
  }
  const LAND = /* glsl */`uniform sampler2D uMap;uniform float uMapOn;
float landAt(vec2 xz){vec2 q=vec2(xz.x,-xz.y)/${(MAP * 2).toFixed(2)}+.5;if(uMapOn<.5||q.x<0.||q.x>1.||q.y<0.||q.y>1.)return -99.;vec4 h=texture2D(uMap,q);return h.a>.5?h.r:-99.;}`;
  const VIEW = /* glsl */`uniform vec2 uRes;
vec3 camR(){return vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);}
vec3 camU(){return vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);}
vec3 camF(){return -vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);}
// Widen a line a->b into a ribbon a fixed number of page pixels across.
vec4 ribbon(vec3 a,vec3 b,float t,float side,float px){vec4 A=projectionMatrix*viewMatrix*vec4(a,1.),B=projectionMatrix*viewMatrix*vec4(b,1.),C=mix(A,B,t);
 vec2 d=normalize((B.xy/max(B.w,.01)-A.xy/max(A.w,.01))*uRes+vec2(0.,1e-5));C.xy+=vec2(-d.y,d.x)*side*px*2./uRes*C.w;return C;}`;
  // How much warm light hangs in the air at p: under the lamp, and before the lit windows.
  const WARM = /* glsl */`uniform vec3 uLampPos;
float lampAir(vec3 p){vec3 d=p-uLampPos;float l=length(d);float cone=smoothstep(.62,.94,-d.y/max(l,.01));return cone*exp(-l*.24)+.8*exp(-l*l*1.1);}
float shopAir(vec3 p){vec3 q=max(abs(p-vec3(-1.,1.8,2.0))-vec3(3.7,1.5,.7),0.);return exp(-dot(q,q)*1.1)*step(1.,p.z);}`;

  const strip = rows => { const p = [], ix = []; for (let i = 0; i < rows; i++) { const t = i / (rows - 1); p.push(-1, t, 0, 1, t, 0); if (i) { const a = i * 2; ix.push(a - 2, a - 1, a + 1, a - 2, a + 1, a); } } return [new Float32Array(p), ix]; };
  function many(rows, count, attrs, material, order) {
    const g = new THREE.InstancedBufferGeometry(), [p, ix] = strip(rows); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(ix);
    for (const [name, size, fill] of attrs) { const a = new Float32Array(count * size); for (let i = 0; i < count; i++) a.set(fill(i), i * size); g.setAttribute(name, new THREE.InstancedBufferAttribute(a, size)); }
    g.instanceCount = count;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, ...material, uniforms: { uTime, uRes, uMap, uMapOn, uLampPos, uLampColor, uRoof, ...material.uniforms } }));
    m.frustumCulled = false; m.renderOrder = order; scene.add(veil(m)); return m;
  }

  // ------------------------------------------------------------ rain
  // Drawn as printmakers cut it: fine, long, parallel, one constant slant on the page.
  // The lines are laid out on the page itself at three depths, so there is never an edge to the rain.
  const rain = many(6, 1150, [['aDrop', 4, j => { const i = j * 739 % 1150; return [(i * .7548776662) % 1, (i * .5698402909) % 1, rand(), (i + .5) / 1150]; }]], {
    vertexShader: /* glsl */`attribute vec4 aDrop;uniform float uTime;varying float vA,vS,vT;varying vec3 vC;${LAND}${VIEW}${WARM}
void main(){
 vec3 R=camR(),F=camF();float D=length(cameraPosition-vec3(0.,2.,0.)),el=clamp(-F.y,0.,1.);
 // far, middle and near blocks of rain
 float far=step(aDrop.w,.50),nearB=step(.90,aDrop.w),turn=far>.5?3.:(nearB>.5?-4.:0.);
 float dk=far>.5?mix(1.25,1.80,aDrop.z):(nearB>.5?mix(.52,.72,aDrop.z):mix(.78,1.22,aDrop.z));
 float depth=D*dk,hw=depth/projectionMatrix[0][0]*1.25,hh=depth/projectionMatrix[1][1]/max(sqrt(1.-el*el),.40)*1.45;
 float az=atan(F.x,F.z)/6.2831853,s=fract(aDrop.z*13.7);
 float u=fract(aDrop.x+az*turn)*2.-1.,v=1.-2.*fract(aDrop.y+uTime*(.44+.16*s));
 vec3 fall=normalize(vec3(0.,1.,0.)+R*.105);
 vec3 p=cameraPosition+F*depth+R*u*hw+fall*v*hh;
 float len=hh*(far>.5?mix(.07,.15,s):(nearB>.5?mix(.16,.26,s):mix(.10,.21,s)));
 vec3 q=p+fall*len;float land=landAt(p.xz);
 float gone=0.;if(q.y<land)gone=1.;else if(p.y<land)p+=fall*(land-p.y);
 float land2=landAt(q.xz);if(q.y<land2)gone=1.;
 float t=position.y;vec3 m=mix(p,q,t);
 // Quiet where the line would cross the shop.
 vec3 rd=m-cameraPosition,iv=1./(rd+vec3(1e-5)),a=(vec3(-5.1,.1,-5.)-cameraPosition)*iv,b=(vec3(3.4,4.1,1.7)-cameraPosition)*iv;
 vec3 lo=min(a,b),hi=max(a,b);float tn=max(lo.x,max(lo.y,lo.z)),tf=min(hi.x,min(hi.y,hi.z));
 float hush=smoothstep(0.,2.2,(tf-tn)*length(rd))*smoothstep(.98,1.02,tn);
 float lamp=lampAir(m),shop=shopAir(m);
 vC=mix(vec3(.30,.50,.70),vec3(1.05,.72,.36),clamp(lamp*1.5+shop*.8,0.,1.));
 float w=far>.5?.60:(nearB>.5?.88:.72);
 vA=(far>.5?.20:(nearB>.5?.24:.30))*mix(.45,1.,s)*(1.-.62*hush)*(1.+1.3*lamp);
 vA*=1.-.94*smoothstep(.52,.86,el);vA*=1.-gone;
 vS=position.x;vT=t;gl_Position=gone>.5?vec4(0.,0.,2.,1.):ribbon(p,q,t,position.x,w);}`,
    fragmentShader: `varying float vA,vS,vT;varying vec3 vC;void main(){float a=vA*(1.-vS*vS)*smoothstep(0.,.10,vT)*smoothstep(1.,.45,vT);gl_FragColor=vec4(vC,a);}`,
  }, 6);
  let surveyed = false; rain.onBeforeRender = renderer => { if (!surveyed) { surveyed = true; survey(renderer); } };

  // Finer rain that only shows because the lamp catches it.
  many(3, 190, [['aDrop', 4, () => [Math.sqrt(rand()), rand() * 6.283, rand(), rand()]]], {
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`attribute vec4 aDrop;uniform float uTime;varying float vA,vS;${LAND}${VIEW}${WARM}
void main(){float H=uLampPos.y+.9;vec3 fall=normalize(vec3(0.,1.,0.)+camR()*.105);
 float y=H*(1.-fract(aDrop.z+uTime*(1.25+.5*aDrop.w)));vec3 p=vec3(uLampPos.x,0.,uLampPos.z)+vec3(cos(aDrop.y),0.,sin(aDrop.y))*aDrop.x*2.5;p+=fall*y-vec3(camR().x,0.,camR().z)*.105*H*.5;
 float land=landAt(p.xz);vec3 q=p+fall*(.35+.55*aDrop.w);if(p.y<land)p+=fall*(land-p.y);float gone=step(q.y,land);
 float t=position.y;vec3 m=mix(p,q,t);vA=lampAir(m)*(.35+.65*aDrop.w)*(1.-gone)*(1.-.9*smoothstep(.55,.88,clamp(-camF().y,0.,1.)));vS=position.x;
 gl_Position=gone>.5?vec4(0.,0.,2.,1.):ribbon(p,q,t,position.x,.62);}`,
    fragmentShader: `uniform vec3 uLampColor;varying float vA,vS;void main(){gl_FragColor=vec4(uLampColor*vA*(1.-vS*vS)*.62,1.);}`,
  }, 6);

  // ------------------------------------------------------------ splashes
  // Little crowns of three to five knife-strokes. [x0,x1,z0,z1,count]: where the eye expects them.
  const SITES = [
    [-6.9, 6.9, -6.9, 6.9, 76], [-5, 3, 1.30, 1.60, 22], [-5, 3.05, .62, .92, 11], [2.86, 3.22, -4.9, .8, 9], [-3.95, -1.4, -3.92, -3.42, 10],
    [-6.32, -5.18, -1.72, .34, 16], [3.2, 3.76, -4.68, -3.48, 5], [-6.7, 4.0, 1.92, 2.12, 24], [4.33, 4.53, -6.7, 1.6, 14], [6.36, 6.44, -6.6, 1.6, 9], [-5, 3, 1.66, 1.76, 26], [2.9, 4.0, -5.8, -5.1, 5],
  ].flatMap(([a, b, c, d, n]) => Array.from({ length: n }, () => [a, b, c, d]));
  many(2, SITES.length, [['aRect', 4, i => SITES[i]], ['aSeed', 1, () => [rand()]]], {
    vertexShader: /* glsl */`attribute vec4 aRect;attribute float aSeed;uniform float uTime,uRoof;varying vec2 vP;varying float vF,vK,vW;varying vec3 vC;${GLSL_NOISE}${LAND}${VIEW}${WARM}
void main(){float T=uTime*(1.1+.9*aSeed)+aSeed*31.,n=floor(T);vF=(T-n)*2.4;vK=h11(n*1.37+aSeed*91.);
 vec2 r=h22(vec2(n*.73+aSeed*57.,aSeed*113.+n));vec2 xz=mix(aRect.xz,aRect.yw,r);float land=landAt(xz);
 float gone=step(1.,vF)+step(land,.09);if(land>3.8)gone+=step(uRoof,.7);
 float D=length(cameraPosition-vec3(xz.x,land,xz.y)),px=2.*D/(projectionMatrix[1][1]*uRes.y);float size=max(.085+.045*vK,px*4.8);vW=px/size;
 vP=vec2(position.x,position.y*1.25-.12);vec3 p=vec3(xz.x,land+.004,xz.y)+(camR()*vP.x+normalize(camU()+vec3(0.,.35,0.))*vP.y)*size;
 vC=mix(vec3(.42,.62,.76),vec3(1.,.74,.42),clamp(shopAir(p+vec3(0.,0.,.4))*.7+lampAir(p)*1.6,0.,1.));
 gl_Position=gone>.5?vec4(0.,0.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: /* glsl */`varying vec2 vP;varying float vF,vK,vW;varying vec3 vC;
// One thrown bead: it climbs, tips over and falls, leaving a single short cut along its path.
float bead(float vx,float vy,float t,float w){vec2 q=vec2(vx*t,vy*t-2.1*t*t),d=vec2(vx,vy-4.2*t);d=normalize(d)*(.24-.10*t);vec2 e=vP-q;float h=clamp(dot(e,d)/dot(d,d),-1.,0.);return smoothstep(w,w*.3,length(e-d*h)*(1.+.8*-h));}
void main(){float t=.20+.80*vF,k=vK*2.-1.,w=.024+vW*.60;
 float a=max(bead(-.62+.18*k,1.55+.25*k,t,w),bead(.50+.24*k,1.80-.3*k,t,w));a=max(a,.8*bead(.10-.28*k,2.05,t*.92,w*.85));if(vK>.55)a=max(a,.8*bead(-.98,.95+.4*vK,t,w*.8));if(vK<.6)a=max(a,.8*bead(.95,1.15-.3*vK,t,w*.8));
 float l=length(vP*vec2(1.,2.9)),R=.16+.72*(1.-(1.-t)*(1.-t));a=max(a,.55*smoothstep(.06+vW*1.1,0.,abs(l-R))*step(vP.y,.04));
 gl_FragColor=vec4(vC,a*(1.-vF*vF)*smoothstep(0.,.12,vF)*.46);}`,
  }, 5);

  // Rings on level paving, two or three hair lines each. Only where the whole ring fits on the flat.
  many(2, 120, [['aSeed', 1, () => [rand()]]], {
    vertexShader: /* glsl */`attribute float aSeed;uniform float uTime,uRoof;varying vec2 vP;varying float vF;varying vec3 vC;${GLSL_NOISE}${LAND}${WARM}
void main(){float T=uTime*(.40+.30*aSeed)+aSeed*17.,n=floor(T);vF=T-n;vec2 r=h22(vec2(n*.91+aSeed*71.,aSeed*37.+n));vec2 c=(r-.5)*13.7;float R=.10+.13*h11(aSeed*13.+n),h=landAt(c);
 float flat_=0.;for(int i=0;i<4;i++){float a=float(i)*1.5708+.4;flat_=max(flat_,abs(landAt(c+vec2(cos(a),sin(a))*R)-h));}
 float gone=step(h,.09)+step(.022,flat_)+(h>3.8?step(uRoof,.7):0.);vP=vec2(position.x,position.y*2.-1.);vec3 p=vec3(c.x+vP.x*R,h+.012,c.y+vP.y*R);
 vC=mix(vec3(.42,.62,.76),vec3(1.,.76,.46),clamp(shopAir(p+vec3(0.,.5,.6))*.6+lampAir(p)*1.5,0.,1.));gl_Position=gone>.5?vec4(0.,0.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: /* glsl */`varying vec2 vP;varying float vF;varying vec3 vC;void main(){float l=length(vP),w=fwidth(l)*.85+.012,g=.94*(1.-(1.-vF)*(1.-vF));
 float a=smoothstep(w,0.,abs(l-g))+.6*smoothstep(w,0.,abs(l-g*.66))*smoothstep(.1,.3,vF)+.3*smoothstep(w,0.,abs(l-g*.38))*smoothstep(.3,.5,vF);
 float far=1.-smoothstep(.05,.30,fwidth(l));gl_FragColor=vec4(vC,min(a,1.)*(1.-vF)*sqrt(1.-vF)*(.16+.26*far));}`,
  }, 3);

  // ------------------------------------------------------------ drips off the canopy lip
  // The lip is looked up in the landing map, so the beads hang from wherever the gutter really is.
  const drips = []; for (let i = 0; i < 27; i++) drips.push([-4.92 + i * .298 + range(-.07, .07), 0, rand(), range(.38, .62)]); for (let i = 0; i < 11; i++) drips.push([.72 - i * .39 + range(-.1, .1), 1, rand(), range(.34, .55)]);
  many(4, drips.length, [['aDrip', 4, i => drips[i]]], {
    vertexShader: /* glsl */`attribute vec4 aDrip;uniform float uTime;varying float vA,vS,vT;${GLSL_NOISE}${LAND}${VIEW}
void main(){vec2 at=vec2(0.),dir=aDrip.y<.5?vec2(0.,1.):vec2(1.,0.),base=aDrip.y<.5?vec2(aDrip.x,1.10):vec2(3.02,aDrip.x);float top=-9.;
 for(int i=0;i<40;i++){vec2 q=base+dir*float(i)*.022;float h=landAt(q);if(h>2.9&&h<3.75){at=q;top=h;}}
 at+=dir*.022;float T=uTime*aDrip.w+aDrip.z*9.,f=fract(T)/aDrip.w;float floor_=landAt(at+dir*.10);top-=.075;
 float hang=smoothstep(0.,.75,f),tf=max(f-.85,0.),y=top-.012*hang-4.9*tf*tf,len=.018+.030*hang+min(tf*.62,.34);
 float gone=step(top,2.)+step(y,floor_);vec3 a=vec3(at.x,max(y-len*.5,floor_),at.y),b=vec3(at.x,min(y+len*.5,top+.01),at.y);
 vA=mix(.55,.42,step(.001,tf))*hang;vS=position.x;vT=position.y;gl_Position=gone>.5?vec4(0.,0.,2.,1.):ribbon(a,b,position.y,position.x,mix(1.15,.72,step(.001,tf)));}`,
    fragmentShader: `varying float vA,vS,vT;void main(){gl_FragColor=vec4(mix(vec3(.72,.82,.80),vec3(1.,.82,.52),.65),vA*(1.-vS*vS)*smoothstep(1.,.3,vT)*smoothstep(0.,.12,vT));}`,
  }, 5);

  // ------------------------------------------------------------ spillways
  // Where a puddle finds the rim of the block, water leaves the picture as a few cut threads. [x,z,turn,half width]
  const SPILL = [[3.62, 7.0, 0, .125], [-4.78, 7.0, 0, .07], [7.0, 5.42, 1, .10], [-7.0, 4.02, 3, .09], [5.80, -7.0, 2, .11]];
  many(16, SPILL.length, [['aSpill', 4, i => SPILL[i]], ['aSeed', 1, () => [rand()]]], {
    vertexShader: /* glsl */`attribute vec4 aSpill;attribute float aSeed;varying vec2 vP;varying float vK;
void main(){float a=aSpill.z*1.5707963;vec3 o=vec3(sin(a),0.,cos(a)),t=vec3(cos(a),0.,-sin(a));float d=position.y*position.y*3.6;vK=aSeed;
 float w=aSpill.w*(1.+.10*d);vP=vec2(position.x,d);vec3 p=vec3(aSpill.x,.058,aSpill.y)+t*position.x*w+o*(-.05+.075*smoothstep(0.,.04,d)+.20*(1.-exp(-d*.8)));p.y-=max(d-.012,0.);
 gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: /* glsl */`uniform float uTime;varying vec2 vP;varying float vK;${GLSL_NOISE}
void main(){float d=vP.y,a=0.,fw=fwidth(vP.x);for(int i=0;i<6;i++){float f=float(i),r=h11(f*3.1+vK*17.);
  float x=(f-2.5)*.29+(r-.5)*.40;x=x*mix(1.,.62+.5*r,smoothstep(0.,1.4,d))+.09*sin(d*(1.3+r)+f*2.+uTime*.6)*min(d,1.);float w=(.030+.04*r)*mix(1.,.5,smoothstep(0.,2.2,d))+fw*.6;
  float run=vnoise(vec2(f*9.+vK*40.,d*2.1/(1.+d*.35)-uTime*(3.0+r)));float gap=smoothstep(mix(-.35,.66,smoothstep(.0,1.7,d+r*.7-.2)),mix(-.1,.78,smoothstep(.0,1.7,d+r*.7-.2)),run);
  a=max(a,smoothstep(w,w*.35,abs(vP.x-x))*gap*(.55+.45*r));}
 a*=smoothstep(3.0,.3,d);vec3 c=mix(vec3(.20,.37,.49),vec3(.09,.23,.37),smoothstep(0.,1.6,d));gl_FragColor=vec4(c,a*.60);}`,
  }, 4);

  // ------------------------------------------------------------ rain on the panes
  const paneMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime, uSky: uniforms.uSky },
    vertexShader: `attribute vec2 aSize;varying vec2 vU,vZ;varying vec3 vW,vN;void main(){vU=uv*aSize;vZ=aSize;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vN=mat3(modelMatrix)*normal;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: /* glsl */`uniform float uTime;uniform vec3 uSky;varying vec2 vU,vZ;varying vec3 vW,vN;${GLSL_NOISE}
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
  const stMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime },
    vertexShader: `varying vec2 vU;void main(){vU=uv;vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.);c.xy+=position.xy;gl_Position=projectionMatrix*c;}`,
    fragmentShader: `uniform float uTime;varying vec2 vU;${GLSL_NOISE}void main(){vec2 p=vU;p.x+=(vnoise(vec2(p.y*3.-uTime*.5,1.))-.5)*.5*p.y;float a=fbm(vec2(p.x*5.,p.y*3.-uTime*.55));a=smoothstep(.42,.75,a)*smoothstep(0.,.15,p.y)*smoothstep(1.,.35,p.y)*smoothstep(.5,.15,abs(p.x-.5));gl_FragColor=vec4(1.,.95,.86,a*.30);}` });
  const st = new THREE.Mesh(new THREE.PlaneGeometry(.55, .85), stMat); st.position.set(steam.x, steam.y + .34, steam.z); st.renderOrder = 3; world.add(veil(st));

  // ------------------------------------------------------------ mist
  // Thin sheets of mist lapping the foot of the block, and one breath over the road's outer edges.
  const LEVELS = [-.42, -.72, -1.04, -1.42, -1.86, .30];
  many(2, LEVELS.length, [['aLevel', 1, i => [LEVELS[i]]]], {
    uniforms: { uMist: uniforms.uMist },
    vertexShader: `attribute float aLevel;varying vec3 vW;varying float vL;void main(){vL=aLevel;vW=vec3(position.x*19.,aLevel,(position.y*2.-1.)*19.);gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}`,
    fragmentShader: /* glsl */`uniform float uTime;uniform vec3 uMist;varying vec3 vW;varying float vL;${GLSL_NOISE}
void main(){vec2 q=abs(vW.xz)-7.;float sd=length(max(q,0.))+min(max(q.x,q.y),0.),a;vec2 p=vW.xz+vec2(vL*7.,vL*3.);
 float n=vnoise(p*vec2(.20,.34)+vec2(uTime*.035,0.))*.65+vnoise(p*vec2(.52,.80)-vec2(uTime*.05,uTime*.012))*.35;
 float K=floor(vL*100.+.5),bn=0.;vec2 rt=normalize(vec2(viewMatrix[0][0],viewMatrix[2][0])),aw=vec2(rt.y,-rt.x),P=vec2(dot(vW.xz,rt),dot(vW.xz,aw));
 const float ROW=1.7,CELL=26.;float yy=P.y/ROW+K*.037,r0=floor(yy-.5),fw=fwidth(yy)*.8+.02;
 for(int j=0;j<2;j++){float r=r0+float(j),h=h11(r*3.7+K*.11);float s=P.x/CELL+h*7.+uTime*.005*(.5+h)+atan(aw.x,aw.y)/6.2831853*3.,i=floor(s);
  for(int m=-1;m<=1;m++){float ci=i+float(m);vec2 q2=h22(vec2(mod(ci,3.)+9.,r*5.1+K*.13));if(q2.y<.50)continue;
   float d=length(vec2(max(abs(s-ci-.5-(q2.x-.5)*.4)-.14-.30*q2.y,0.)*CELL/ROW,yy-r-.5))-.43;
   bn=max(bn,smoothstep(fw,-fw,d)*mix(.25,1.,smoothstep(-.44,.44,yy-r-.5)));}}
 if(vL>0.){if(sd>0.)discard;a=smoothstep(-3.2,-.2,sd)*smoothstep(.0,-.35,sd)*smoothstep(.42,.80,n)*.085;}
 else{if(sd<0.)discard;a=smoothstep(0.,1.1,sd)*smoothstep(9.,1.6,length(max(q,0.)))*bn*.22*(1.-.45*smoothstep(.45,.9,normalize(cameraPosition-vW).y));}
 gl_FragColor=vec4(mix(uMist,vec3(.10,.20,.27),.35)*(vL>0.?2.2:1.9),a);}`,
  }, 4);

  // The breath of the shop: lit damp air standing before the windows, thickest close to the glass.
  const breath = new THREE.Mesh(new THREE.BoxGeometry(8.1, 3.05, 2.7), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime, uShop: uniforms.uShop },
    vertexShader: `varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: /* glsl */`uniform float uTime;uniform vec3 uShop;varying vec3 vW;${GLSL_NOISE}
void main(){vec3 rd=normalize(vW-cameraPosition),iv=1./(rd+vec3(1e-5)),a=(vec3(-5.05,.21,.92)-vW)*iv,b=(vec3(3.05,3.26,3.62)-vW)*iv;vec3 hi=max(a,b);float t1=min(hi.x,min(hi.y,hi.z)),s=0.;
 for(int i=0;i<6;i++){vec3 p=vW+rd*t1*(float(i)+.5)/6.;float z=p.z-.92;s+=exp(-z*1.15)*smoothstep(2.7,1.2,z)*smoothstep(-5.05,-4.0,p.x)*smoothstep(3.05,2.2,p.x)*smoothstep(3.3-z*.5,2.2-z*.5,p.y)*(.55+.9*vnoise(p.xy*vec2(.9,1.3)+vec2(uTime*.05,-uTime*.04)));}
 gl_FragColor=vec4(vec3(1.,.62,.26)*s/6.*t1*.030,1.);}` }));
  breath.position.set(-1, 1.735, 2.27); breath.renderOrder = 5; scene.add(veil(breath));

  // ------------------------------------------------------------ lamp air
  // A halo in two flat washes, like a printed moon, and the soft cone below it.
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uLampColor, uLampPos },
    vertexShader: `uniform vec3 uLampPos;varying vec2 vU;varying float vD;void main(){vU=position.xy;vec4 c=viewMatrix*vec4(uLampPos-vec3(0.,.12,0.),1.);vD=smoothstep(4.,16.,-c.z);c.xy+=position.xy*2.2;gl_Position=projectionMatrix*c;}`,
    fragmentShader: `uniform vec3 uLampColor;varying vec2 vU;varying float vD;void main(){float r=length(vU);float a=.30*exp(-r*r*26.)+(.050*smoothstep(.56,.46,r)+.026*smoothstep(1.,.66,r))*(1.-.45*r)*vD;gl_FragColor=vec4(uLampColor*vec3(.60,.62,.30),a);}` }));
  halo.frustumCulled = false; halo.renderOrder = 5; scene.add(veil(halo));
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(.12, 1, 1, 40, 8, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uLampColor, uLampPos },
    vertexShader: `uniform vec3 uLampPos;varying float vH;varying vec3 vN,vW;void main(){vH=.5-position.y;float H=uLampPos.y-.12;vec3 p=vec3(position.x*2.5,-vH*H,position.z*2.5);vW=p+uLampPos-vec3(0.,.10,0.);vN=normalize(vec3(normal.x,.45,normal.z));gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}`,
    fragmentShader: `uniform vec3 uLampColor;varying float vH;varying vec3 vN,vW;void main(){float f=abs(dot(normalize(vN),normalize(cameraPosition-vW)));float a=pow(f,2.2)*exp(-vH*2.6)*smoothstep(1.,.55,vH)*smoothstep(0.,.05,vH);gl_FragColor=vec4(uLampColor*a*.085,1.);}` }));
  cone.frustumCulled = false; cone.renderOrder = 5; scene.add(veil(cone));

  return { resurvey() { surveyed = false; }, setSize(w, h) { uRes.value.set(w, h); rain.geometry.instanceCount = Math.round(1150 * Math.min(1, Math.max(.25, w / 1500))); /* same density on a narrow page */ }, update() {} };
}
