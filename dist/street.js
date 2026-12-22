// The ground everything stands on. A slice of street lifted out of the town and set on a lacquered
// stand: strata, road, kerbs, paving, and the thin upright things — lamp, signal, poles — with their wires.
export function buildStreet(k){
 const {THREE,world,toon,lightMaterial,art,mesh,box,cbox,cyl,tube,pipe,rod,panel,groundPanel,instances,registerSurface,GOTHIC,MINCHO}=k;
 let seed=71425;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;},range=(a,b)=>a+(b-a)*rand(),pick=a=>a[Math.floor(rand()*a.length)];
 const {PI,cos,sin,abs,min,max}=Math,lerp=(a,b,t)=>a+(b-a)*t;
 const lin=h=>{const c=new THREE.Color(h);return `vec3(${[c.r,c.g,c.b].map(v=>v.toFixed(4)).join()})`;};

 // ------------------------------------------------------------------ 版木 — surfaces cut for the street
 const PITS=`vec2 pg=s.q*24.,pi=floor(pg),po=h22(pi);c*=1.-.20*step(.66,h21(pi+5.3))*smoothstep(.15,.07,length(fract(pg)-.25-.5*po))*s.fine;`;
 const SDF=`
#define ST_BOX(p,c,h) (length(max(abs((p)-(c))-(h),0.))+min(max(abs((p).x-(c).x)-(h).x,abs((p).y-(c).y)-(h).y),0.))
#define ST_SEG(p,a,b) length((p)-(a)-((b)-(a))*clamp(dot((p)-(a),(b)-(a))/dot((b)-(a),(b)-(a)),0.,1.))
`;
 registerSurface('street_road',`${SDF}
 float grit=h21(floor(s.q*58.));float px=s.d*.00055;
 c*=.80+.30*fbm(s.q*.9)+.20*(grit-.5)*s.fine;
 if(s.n.y<.5){c*=mix(1.55,1.05,smoothstep(-.034,-.028,s.p.y));c+=.05*c.b*step(.80,h21(floor(s.q*34.)))*(1.-smoothstep(16.,30.,s.d));}
 if(s.n.y>.7){
  vec2 p=s.p.xz;float ragged=vnoise(p*7.)-.5;
  // Two repairs: the trench that brought the storm drain in, and a square one on the side street.
  float t1=ST_BOX(p,vec2(-1.3,5.),vec2(.60,2.7))+ragged*.022,t2=ST_BOX(p,vec2(5.12,-4.55),vec2(.34,.86))+ragged*.02;
  float fix=min(t1,t2);
  c*=mix(vec3(1.),vec3(.72,.76,.84)*(.92+.16*vnoise(p*3.)),smoothstep(.012+px,-.012-px,fix));
  c*=1.-.42*smoothstep(.020+px,.004,abs(fix));
  // A crack that wandered across the lane, and one along the side street, tarred once.
  float z1=5.55-.20*(p.x-2.)+.46*(vnoise(vec2(p.x*1.1,4.))-.5)+.11*(vnoise(vec2(p.x*6.,8.))-.5);
  float k1=abs(p.y-z1)*.95,on1=smoothstep(.2,1.4,p.x)*smoothstep(6.6,5.2,p.x);
  float x2=5.78+.34*(vnoise(vec2(p.y*1.2,14.))-.5)+.09*(vnoise(vec2(p.y*7.,2.))-.5);
  float k2=abs(p.x-x2)*.95,on2=smoothstep(-6.9,-5.9,p.y)*smoothstep(-2.0,-3.0,p.y);
  float crack=max(smoothstep(.009+px,.002,k1)*on1,smoothstep(.009+px,.002,k2)*on2);
  c*=1.-.24*smoothstep(.045,.03,min(k1+(1.-on1),k2+(1.-on2)))*s.fine;
  // Paint. One distance field for everything the line-marker laid down, then years of tyres.
  float d=9.;
  if(p.x<4.3)d=ST_BOX(vec2(mod(p.x+7.325,1.65)-.825,p.y),vec2(0.,5.02),vec2(.43,.040));
  d=min(d,min(ST_BOX(p,vec2(-6.47,3.45),vec2(.030,1.04)),min(ST_BOX(p,vec2(-4.30,3.45),vec2(.030,1.04)),ST_BOX(p,vec2(-2.13,3.45),vec2(.030,1.04)))));
  d=min(d,ST_BOX(p,vec2(-4.30,4.49),vec2(2.20,.030)));
  vec2 n1=p-vec2(-5.385,3.86),n2=p-vec2(-3.215,3.86);
  d=min(d,min(ST_BOX(n1,vec2(.02,0.),vec2(.030,.24)),ST_SEG(n1,vec2(.02,-.21),vec2(-.085,-.13))-.026));
  float bowl=abs(length(n2-vec2(0.,-.115))-.125);bowl=n2.y>-.115&&n2.x<.06?9.:bowl;
  d=min(d,min(min(bowl,ST_SEG(n2,vec2(.108,-.045),vec2(-.125,.21)))-.028,ST_BOX(n2,vec2(0.,.212),vec2(.145,.028))));
  float zebra=ST_BOX(vec2(mod(p.x-4.90+.1883,.3767)-.1883,p.y),vec2(0.,-.77),vec2(.100,.58));if(p.x>4.72&&p.x<6.20)d=min(d,zebra);
  d=min(d,ST_BOX(p,vec2(5.465,.44),vec2(.665,.058)));
  float eaten=.6*fbm(p*21.)+.4*vnoise(p*6.)-.42,tyre=exp(-pow((p.x-5.02)*6.,2.))+exp(-pow((p.x-5.92)*6.,2.));tyre*=step(4.6,p.x)*step(p.y,1.6);
  float bare=smoothstep(.56,.70,fbm(p*4.2+3.1)+.09*tyre+.05*(grit-.5)*s.fine);
  float paint=smoothstep(.006+px,-.006-px,d+max(eaten,0.)*.058)*(1.-.72*bare)*(1.-.55*smoothstep(0.,-.05,t1))*(1.-.8*crack);
  c=mix(c,${lin('#b4c3c4')}*(.86+.2*vnoise(p*2.3)),paint*.88);
  c*=1.-.62*crack;
 }`);
 registerSurface('street_paver',`
 c*=.86+.24*fbm(s.q*2.2);c*=1.-.15*smoothstep(.46,.66,fbm(s.p.xz*.75+2.));
 ${PITS}`);
 registerSurface('street_concrete',`
 c*=.84+.24*fbm(s.q*2.1);float run=smoothstep(.50,.80,vnoise(vec2(s.q.x*13.,s.q.y*.55)));c*=1.-.13*run*step(abs(s.n.y),.5);${PITS}`);
 registerSurface('street_stone',`
 c*=.90+.20*vnoise(s.p.xy*9.+s.p.z*7.);c*=mix(.70,1.10,smoothstep(-.9,.8,s.n.y));`);
 // The cut face: three washes of earth, each wiped darker towards its foot, with a pale ash seam between.
 registerSurface('street_soil',`
 if(abs(s.n.y)<.6){
  float u=s.q.x+(abs(s.n.x)>.5?31.:0.)+(s.n.x+s.n.z<0.?57.:0.),y=s.p.y,px=s.d*.00055;
  float w=(vnoise(vec2(u*.42,3.))-.5)*.20+(vnoise(vec2(u*1.9,9.))-.5)*.045;
  float b1=-.545+w,b2=-.815+w*.55+(vnoise(vec2(u*.7,21.))-.5)*.10;
  vec3 A=mix(${lin('#5a4a4c')},${lin('#a9856c')},smoothstep(b1-.02,-.30,y));
  vec3 B=mix(${lin('#33455b')},${lin('#7c8b96')},smoothstep(b2-.02,b1,y));
  vec3 C=mix(${lin('#152842')},${lin('#4b6680')},smoothstep(-1.07,b2,y));
  float i1=smoothstep(b1-px,b1+px,y),i2=smoothstep(b2-px,b2+px,y);
  c=mix(C,mix(B,A,i1),i2);
  float seam=.010+.012*vnoise(vec2(u*1.3,5.));c=mix(c,${lin('#d2c0a2')},.62*smoothstep(seam+px,seam-px,abs(y-b1+seam)));
  c*=1.-.45*smoothstep(.004+px,.001,abs(y-b2));c*=1.-.40*smoothstep(.004+px,.001,abs(y-b1));
  // Grain of the block, and small pebbles seen edge-on.
  c*=1.+(vnoise(vec2(u*.8,y*42.))-.5)*.16*(1.-smoothstep(24.,44.,s.d));
  vec2 g=vec2(u*5.2,y*8.4),id=floor(g),o=h22(id);vec2 e=(fract(g)-.3-.4*o)*vec2(1.,1.25);float r=.10+.16*h21(id+7.),l=length(e);
  float peb=step(.70,h21(id+3.7))*step(b2-.12,y);float pw=px*6.;
  c=mix(c,mix(c*1.5+.012,${lin('#8a9298')},.35),peb*smoothstep(r+pw,r-pw,l));c*=1.-.42*peb*smoothstep(.055+pw,.0,abs(l-r))*step(l,r+.09);
  c*=mix(.62,1.,smoothstep(-.30,-.40,y));glow+=.10;
 }`);
 // Urushi: almost black, warm where it is thin, holding a long soft reflection of the sky.
 registerSurface('street_urushi',`
 vec3 V=normalize(cameraPosition-s.p);float f=pow(1.-abs(dot(V,s.n)),2.5);float u=s.q.x;
 float sheen=smoothstep(.35,.85,vnoise(vec2(u*.23+3.,2.)));
 c*=.86+.10*vnoise(vec2(u*1.1,s.p.y*60.))*s.fine;c+=vec3(.006,.013,.022)*sheen+vec3(.02,.05,.085)*f;`);

 // ------------------------------------------------------------------ 指物 — joinery helpers
 const geoFrom=(P,N)=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(P),3));g.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(N),3));return g;};
 const v3=(x,y,z)=>new THREE.Vector3(x,y,z);
 function tri(P,N,a,b,c,out,normals){ // orient towards `out`; per-corner normals optional
  const n=b.clone().sub(a).cross(c.clone().sub(a));if(n.lengthSq()<1e-14)return;const flip=n.dot(out)<0;n.normalize();if(flip)n.negate();
  const list=flip?[0,2,1]:[0,1,2],pts=[a,b,c];for(const i of list){P.push(pts[i].x,pts[i].y,pts[i].z);const m=normals?normals[i]:n;N.push(m.x,m.y,m.z);}
 }
 /** Skin a row of matching convex sections and close both ends. */
 function loft(rings,mat,ink=.5,parent=world){
  const P=[],N=[],R=rings.map(r=>r.map(p=>v3(...p))),mid=R.map(r=>r.reduce((s,p)=>s.add(p),v3(0,0,0)).divideScalar(r.length));
  for(let i=0;i<R.length-1;i++)for(let j=0;j<R[i].length;j++){
   const q=(j+1)%R[i].length,a=R[i][j],b=R[i][q],c=R[i+1][q],d=R[i+1][j],ax=mid[i].clone().add(mid[i+1]).multiplyScalar(.5);
   const out=a.clone().add(b).add(c).add(d).multiplyScalar(.25).sub(ax);tri(P,N,a,b,c,out);tri(P,N,a,c,d,out);
  }
  for(const [i,o]of[[0,1],[R.length-1,R.length-2]]){const out=mid[i].clone().sub(mid[o]);for(let j=0;j<R[i].length;j++)tri(P,N,mid[i],R[i][j],R[i][(j+1)%R[i].length],out);}
  return mesh(geoFrom(P,N),mat,0,0,0,parent,ink);
 }
 /** Turned work: profile [radius,y] drawn upward along the outside; crisp arrises, round body. */
 function turn(profile,mat,x,y,z,parent=world,n=16,ink=.5){
  const P=[],N=[];
  for(let i=0;i<profile.length-1;i++){
   const [r0,y0]=profile[i],[r1,y1]=profile[i+1],L=Math.hypot(r1-r0,y1-y0);if(L<1e-6)continue;const nr=(y1-y0)/L,ny=-(r1-r0)/L;
   for(let j=0;j<n;j++){const a=j/n*2*PI,b=(j+1)/n*2*PI,ca=cos(a),sa=sin(a),cb=cos(b),sb=sin(b);
    const A=v3(r0*ca,y0,r0*sa),B=v3(r0*cb,y0,r0*sb),C=v3(r1*cb,y1,r1*sb),D=v3(r1*ca,y1,r1*sa),na=v3(nr*ca,ny,nr*sa),nb=v3(nr*cb,ny,nr*sb),out=na.clone().add(nb);
    tri(P,N,A,B,C,out,[na,nb,nb]);tri(P,N,A,C,D,out,[na,nb,na]);}
  }
  return mesh(geoFrom(P,N),mat,x,y,z,parent,ink);
 }
 /** A part of a thick tube opening along +z (signal visors): reach(a) lets the mouth be cut on a slant. */
 function visor(r,th,a0,a1,reach,mat,x,y,z,parent,n=14,ink=.5){
  const P=[],N=[],q=(R,a,zz)=>v3(R*cos(a),R*sin(a),zz);
  for(let i=0;i<n;i++){const a=lerp(a0,a1,i/n),b=lerp(a0,a1,(i+1)/n),la=reach(a),lb=reach(b),R=r+th,o=v3(cos((a+b)/2),sin((a+b)/2),0),f=v3(0,0,1);
   for(const [rr,s]of[[R,1],[r,-1]]){const oo=o.clone().multiplyScalar(s);tri(P,N,q(rr,a,0),q(rr,b,0),q(rr,b,lb),oo);tri(P,N,q(rr,a,0),q(rr,b,lb),q(rr,a,la),oo);}
   tri(P,N,q(r,a,la),q(R,a,la),q(R,b,lb),f);tri(P,N,q(r,a,la),q(R,b,lb),q(r,b,lb),f);}
  return mesh(geoFrom(P,N),mat,x,y,z,parent,ink);
 }
 const upright=(ctx,text,x,y0,step)=>{ctx.textAlign='center';ctx.textBaseline='middle';[...text].forEach((ch,i)=>ctx.fillText(ch,x,y0+i*step));};

 // ------------------------------------------------------------------ 断面 — the plinth, a cut through the street
 const A0=-.085,G0=-.30,S0=-1.06; // foot of asphalt, gravel, soil
 box(0,(.02+A0)/2,0,14,.02-A0,14,toon('#273950',0,'street_road'),world,.55);
 box(0,(A0+G0)/2,0,13.90,A0-G0,13.90,toon('#2a3647'),world,0);
 const soil=toon('#5a5560',0,'street_soil'),half=6.95,bite=.5;
 const storm={x:-1.3,y:-.665,r:.185},water={x:2.55,y:-.50,r:.062};
 const ducts=[[-1.80,-.66],[-1.98,-.66],[-1.89,-.505]];
 function face(holes,turned){
  const s=new THREE.Shape();s.moveTo(-half,S0);s.lineTo(half,S0);s.lineTo(half,G0);s.lineTo(-half,G0);s.closePath();
  for(const h of holes){const c=new THREE.Path();c.absarc(h.x,h.y,h.r,0,2*PI,true);s.holes.push(c);}
  const m=mesh(new THREE.ExtrudeGeometry(s,{depth:bite,bevelEnabled:false,curveSegments:14}),soil,turned?half-bite:0,0,turned?0:half-bite,world,0);if(turned)m.rotation.y=PI/2;return m;
 }
 const core=2*half-bite;box(-bite/2,(G0+S0)/2,-bite/2,core,G0-S0,core,soil,world,0);
 face([storm,water],false);face(ducts.map(([z,y])=>({x:-z,y,r:.066})),true);
 // Cut ends: the storm drain under the manhole, a blue water main, three signal ducts under their post.
 function cutPipe(x,y,z,r,wall,mat,inner,yaw=0,ink=1){
  const g=new THREE.Group();g.position.set(x,y,z);g.rotation.set(PI/2,0,0);const h=new THREE.Group();h.rotation.y=yaw;h.position.set(x,y,z);g.position.set(0,0,0);h.add(g);world.add(h);
  turn([[r,-.45],[r,.035],[r-wall,.035],[r-wall,-.45]],mat,0,0,0,g,22,ink);
  turn([[r-wall,-.44],[0,-.44]],inner,0,0,0,g,22,0);return h;
 }
 const hollow=toon('#050c18');
 const main=cutPipe(storm.x,storm.y,half,storm.r+.012,.045,toon('#8a959a',0,'street_concrete'),hollow);
 box(0,-.098,-.20,.20,.012,.50,toon('#3f7f93',.18),main,.3);
 cutPipe(water.x,water.y,half,water.r+.006,.018,toon('#3f86ad',.05),hollow);
 for(const [z,y]of ducts)cutPipe(half,y,z,.070,.016,toon('#a5714c',.04),hollow,PI/2,.7);
 // Crushed stone under the road, every one a separate chip.
 {
  const chips=[],tones=['#6f8290','#5a6f80','#83919a','#8d8b86','#4d6274','#767486','#64788a'];
  for(let side=0;side<4;side++)for(let row=0;row<3;row++)for(let u=-6.90+row*.045;u<6.92;u+=range(.105,.150)){
   const y=[-.125,-.192,-.258][row]+range(-.014,.014),d=half+range(-.035,.018),r=range(.042,.064);
   const [x,z]=side===0?[u,d]:side===1?[d,u]:side===2?[u,-d]:[-d,u];
   chips.push({x,y,z,sx:r*range(1.,1.35),sy:r*range(.62,.86),sz:r*range(1.,1.3),rx:range(-.5,.5),ry:rand()*6.28,rz:range(-.35,.35),color:pick(tones)});
  }
  instances(new THREE.IcosahedronGeometry(1,0),chips,{glow:.05,surf:'street_stone',ink:.34,shadow:false});
 }
 // A few boulders the diggers left where they were.
 function boulder(x,y,z,r,sq,tone){
  const g=new THREE.IcosahedronGeometry(1,2),p=g.attributes.position,v=v3(0,0,0),o=rand()*9;
  for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);const n=1+.11*sin(v.x*2.3+o)+.08*sin(v.y*3.1+o*2)+.07*cos(v.z*2.7-o);p.setXYZ(i,v.x*n,v.y*n,v.z*n);v.y*=1.35;v.normalize();g.attributes.normal.setXYZ(i,v.x,v.y,v.z);}
  const m=mesh(g,toon(tone,0,'street_stone'),x,y,z,world,.8);m.scale.set(r*1.25,r*sq,r*1.05);m.rotation.set(0,0,range(-.2,.2));m.castShadow=false;return m;
 }
 for(const [u,y,r,t]of[[-5.55,-.70,.135,0],[-3.62,-.92,.085,1],[-3.34,-.945,.055,2],[.72,-.83,.115,2],[4.42,-.73,.150,0],[4.74,-.86,.060,1],[6.18,-.94,.080,1]])boulder(u,y,half-.02,r,.70,['#74818a','#5d7081','#7f7a7c'][t]);
 for(const [u,y,r,t]of[[4.95,-.76,.125,1],[2.62,-.93,.080,0],[.55,-.72,.105,2],[-3.85,-.86,.140,0],[-4.14,-.95,.060,1],[-6.0,-.70,.075,2]])boulder(half-.02,y,u,r,.70,['#66757f','#53667a','#706c74'][t]);
 for(const [u,y,r]of[[-4.6,-.80,.13],[-.9,-.70,.10],[2.2,-.92,.09],[5.3,-.76,.12]]){boulder(u,y,-half+.02,r,.7,'#5d7081');boulder(-half+.02,y,-u,r,.7,'#66757f');}
 // Fine roots, feeling their way down from the seams.
 function root(x,z,along,len,lean){
  const out=along==='x'?[0,.012]:[.012,0],at=(u,y)=>along==='x'?[x+u,y,z+out[1]]:[x+out[0],y,z-u],m=toon('#a08a74');
  const spine=[[0,G0+.03],[lean*.10,G0-len*.28],[lean*.05,G0-len*.55],[lean*.26,G0-len*.80],[lean*.30,G0-len]];
  tube(spine.map(p=>at(...p)),.011,m,world,22,.3);
  tube([at(lean*.08,G0-len*.25),at(-lean*.10,G0-len*.42),at(-lean*.13,G0-len*.62)],.007,m,world,12,.2);
  tube([at(lean*.09,G0-len*.62),at(lean*-.02,G0-len*.78),at(lean*-.03,G0-len*.92)],.006,m,world,12,.2);
 }
 root(-6.32,half,'x',.52,1);root(-6.10,half,'x',.34,-1);root(half,-5.30,'z',.55,1);root(half,-5.52,'z',.36,-1);root(-half-.006,-2.1,'z',.5,1);

 // The stand: black lacquer, one hairline of gold leaf, a small brass title plate let into the front.
 function moulding(profile,H,mat,ink){
  const P=[],N=[];for(let i=0;i<profile.length-1;i++){const [o0,y0]=profile[i],[o1,y1]=profile[i+1],a=H+o0,b=H+o1,no=-(y1-y0),ny=o1-o0;
   for(const [sx,sz]of[[0,1],[1,0],[0,-1],[-1,0]]){const pt=(t,h,y)=>sz?v3(t*h*sz,y,h*sz):v3(h*sx,y,-t*h*sx),out=v3(no*sx,ny,no*sz);
    tri(P,N,pt(-1,a,y0),pt(1,a,y0),pt(1,b,y1),out);tri(P,N,pt(-1,a,y0),pt(1,b,y1),pt(-1,b,y1),out);}}
  return mesh(geoFrom(P,N),mat,0,0,0,world,ink);
 }
 const urushi=toon('#121521',.05,'street_urushi'),gold=toon('#cfa55c',.55);
 moulding([[-.2,S0],[.135,S0],[.185,S0-.045],[.185,S0-.085]],half,urushi,.8);
 moulding([[.188,S0-.085],[.188,S0-.115]],half,gold,.1);
 moulding([[.185,S0-.104],[.185,S0-.30],[.125,S0-.35],[.04,S0-.35],[.04,S0-.40]],half,urushi,.8);
 const front=half+.185,plateY=S0-.200;
 cbox(4.95,plateY,front+.002,1.06,.178,.022,gold,world,.7,.006);
 panel(4.95,plateY,front+.0145,1.02,.140,art(1.02,.140,(c,W,H)=>{
  const g=c.createLinearGradient(0,0,W,0);g.addColorStop(0,'#8d7142');g.addColorStop(.35,'#c9a765');g.addColorStop(1,'#a98a52');c.fillStyle=g;c.fillRect(0,0,W,H);
  c.fillStyle='#1b1a22';c.font=`900 ${H*.80}px ${MINCHO}`;c.textAlign='center';c.textBaseline='middle';[...'雨の街'].forEach((ch,i)=>c.fillText(ch,W*(.22+i*.215),H*.53));
  c.fillStyle='#b23c28';c.fillRect(W-H*1.02,H*.16,H*.68,H*.68);c.strokeStyle='#f0dcb4';c.lineWidth=H*.045;const X=W-H*.68,Y=H*.5; // the seal: an umbrella from above
  c.beginPath();for(let i=0;i<8;i++){const a=i*PI/4+PI/8;c.moveTo(X,Y);c.lineTo(X+cos(a)*H*.24,Y+sin(a)*H*.24);}c.stroke();c.beginPath();c.arc(X,Y,H*.24,0,7);c.stroke();
 },{px:512,glow:.30}),0,world,.2);

 // ------------------------------------------------------------------ 縁石 — kerbs, gutters, the dropped crossing
 const KT=.215,KL=.078,PT=.203;                       // kerb top, kerb top at the crossing, paving top
 const XI=4.335,ZI=1.915,KW=.22,C={x:3.955,z:1.535};  // inner kerb line and the centre of the corner
 const VX=6.535,VW=.18,VC={x:6.655,z:1.42};           // the same for the right-hand verge
 const drop=z=>z<=-1.80||z>=.26?0:z<-1.40?(z+1.80)/.40:z>-.14?(.26-z)/.40:1;
 const kerbTones=['#8796a0','#7f909b','#909da4','#84949c'];
 function kerbstone(st,w){ // stations: x,z on the inner line, outward normal, top
  loft(st.map(({x,z,nx,nz,top})=>{const ch=min(.030,(top-.03)*.5);return[[0,-.03],[0,top],[w-ch,top],[w,top-ch],[w+.004,-.03]].map(([o,y])=>[x+nx*o,y,z+nz*o]);}),toon(pick(kerbTones),0,'street_concrete'),.62);
 }
 function gutter(st,w0,w1){loft(st.map(({x,z,nx,nz})=>[[w0,-.03],[w0,.036],[w1,.032],[w1,-.03]].map(([o,y])=>[x+nx*o,y,z+nz*o])),toon(pick(['#4f6477','#4a5f72','#546a7b']),0,'street_concrete'),.3);}
 const j=.005,runs=(a,b,n)=>Array.from({length:n},(_,i)=>[lerp(a,b,i/n),lerp(a,b,(i+1)/n)]);
 const frontKerb=runs(-7,C.x,18),sideKerb=[...runs(-7,-1.80,9),[-1.80,-1.40],[-1.40,-.77],[-.77,-.14],[-.14,.26],...runs(.26,C.z,2)];
 for(const [a,b]of frontKerb){const s=[a+j,b-j].map(x=>({x,z:ZI,nx:0,nz:1,top:KT}));kerbstone(s,KW);gutter(s,KW,KW+.215);}
 for(const [a,b]of sideKerb){const s=[a+j,b-j].map(z=>({x:XI,z,nx:1,nz:0,top:KT-(KT-KL)*drop(z)}));kerbstone(s,KW);gutter(s,KW,KW+.205);}
 const arc=(c,r,a0,a1,flip,n=6)=>Array.from({length:n+1},(_,i)=>{const a=lerp(a0,a1,i/n);return{x:c.x+flip*r*cos(a),z:c.z+r*sin(a),nx:flip*cos(a),nz:sin(a),top:KT};});
 for(let i=0;i<3;i++){const s=arc(C,.38,i*PI/6+.010,(i+1)*PI/6-.010,1);kerbstone(s,KW);gutter(s,KW,KW+.21);}
 const vergeKerb=[...runs(-7,-1.80,9),[-1.80,-1.40],[-1.40,-.77],[-.77,-.14],[-.14,.26],...runs(.26,VC.z,2)];
 for(const [a,b]of vergeKerb){const s=[a+j,b-j].map(z=>({x:VX,z,nx:-1,nz:0,top:KT-(KT-KL)*drop(z)}));kerbstone(s,VW);gutter(s,VW,VW+.19);}
 {const s=arc(VC,.12,.02,PI/2-.02,-1);kerbstone(s,VW);gutter(s,VW,VW+.19);const e=[VC.x+j,7].map(x=>({x,z:VC.z+.12,nx:0,nz:1,top:KT}));kerbstone(e,VW);gutter(e,VW,VW+.19);}

 // ------------------------------------------------------------------ 敷石 — paving
 const bed=toon('#566874',.10,'street_concrete');
 {
  const s=new THREE.Shape(),m=(x,z)=>[x,-z];s.moveTo(...m(-6.985,-6.985));s.lineTo(...m(XI,-6.985));s.lineTo(...m(XI,-1.81));s.lineTo(...m(3.95,-1.81));s.lineTo(...m(3.95,.27));s.lineTo(...m(XI,.27));s.lineTo(...m(XI,C.z));
  s.absarc(C.x,-C.z,.38,0,-PI/2,true);s.lineTo(...m(-6.985,ZI));s.closePath();
  const g=new THREE.ExtrudeGeometry(s,{depth:.186,bevelEnabled:false,curveSegments:8});g.rotateX(-PI/2);mesh(g,bed,0,.003,0,world,.4);
 }
 const flags=['#687c87','#637783','#6e828c','#5e727f','#73858d','#667a86'];
 const flag=(x0,x1,z0,z1,tone,top=PT)=>{const m=box((x0+x1)/2,top-.024,(z0+z1)/2,x1-x0-.020,.048,z1-z0-.022,toon(tone,0,'street_paver'),world,.42);m.castShadow=false;};
 // Flagstones in random lengths, laid in courses whose joints run true to the crossing and the tactile tiles.
 const rows=[...runs(-7,-1.80,14),[-1.80,-1.37],...runs(-1.37,-.17,4),[-.17,.26],...runs(.26,1.745,4)];
 for(const [z0,z1]of rows){
  const crossing=z0>-1.81&&z1<.27,tiles=z0>-1.38&&z1<-.16,xm=tiles?3.66:crossing?3.96:4.165;
  const spans=z0>-4.95&&z1<.80?[[-7,-4.90],[2.92,xm]]:[[-7,xm]];
  for(const [a,b]of spans){const n=max(2,Math.round((b-a)/.56)),cuts=[a];for(let i=1;i<n;i++)cuts.push(lerp(a,b,i/n)+range(-.125,.125));cuts.push(b);
   for(let i=0;i<n;i++){const t=rand();flag(cuts[i],cuts[i+1],z0,z1,t>.95?'#7d8b8c':t<.06?'#546a79':pick(flags),PT+range(-.0012,.0008));}}
 }
 // A darker border course follows the kerb, joint for joint.
 const edging=['#566b7a','#526776','#5b6f7c'];
 const edge=(st)=>loft(st.map(({x,z,nx,nz})=>[[-.170,.15],[-.170,PT+.0012],[-.006,PT+.0012],[-.006,.15]].map(([o,y])=>[x+nx*o,y,z+nz*o])),toon(pick(edging),0,'street_paver'),.42);
 for(const [a,b]of frontKerb)edge([a+.006,b-.006].map(x=>({x,z:ZI,nx:0,nz:1})));
 for(const [a,b]of sideKerb)if(b<=-1.79||a>=.25)edge([a+.006,b-.006].map(z=>({x:XI,z,nx:1,nz:0})));
 for(let i=0;i<3;i++)edge(arc(C,.38,i*PI/6+.016,(i+1)*PI/6-.016,1));
 // The pavement dips to the road at the crossing: one continuous, gently folded sheet.
 {
  const P=[],N=[],h=(x,z)=>PT+.001-(PT-KL-.004)*drop(z)*(x-3.96)/(XI-3.96),zs=[-1.80,-1.70,-1.60,-1.50,-1.40,-.77,-.14,-.04,.06,.16,.26],xs=[3.96,4.085,4.21,XI],up=v3(0,1,0);
  for(let i=0;i<xs.length-1;i++)for(let q=0;q<zs.length-1;q++){const p=(a,b)=>v3(xs[a],h(xs[a],zs[b]),zs[b]);tri(P,N,p(i,q),p(i+1,q),p(i+1,q+1),up);tri(P,N,p(i,q),p(i+1,q+1),p(i,q+1),up);}
  mesh(geoFrom(P,N),toon('#74868f',0,'street_paver'),0,0,0,world,.35).castShadow=false;
 }
 // Right-hand verge: a narrow strip that dips with its kerb, its section showing at the cut edge.
 const vergeTop=z=>PT-(PT-.094)*drop(z),vRows=[...runs(-7,-1.80,11),[-1.80,-1.40],...runs(-1.40,-.14,3),[-.14,.26],...runs(.26,1.54,3)];
 loft([-6.985,-1.80,-1.40,-.14,.26,1.54].map(z=>[[VX,0],[VX,vergeTop(z)-.016],[6.985,vergeTop(z)-.016],[6.985,0]].map(([x,y])=>[x,y,z])),bed,.4);
 for(const [a,b]of vRows){const m=loft([a+.006,b-.006].map(z=>[[VX+.004,-.048],[VX+.004,0],[7,0],[7,-.048]].map(([x,y])=>[x,vergeTop(z)+y,z])),toon(pick(flags),0,'street_paver'),.42);m.castShadow=false;}

 // ------------------------------------------------------------------ 点字ブロック — warning tiles at both landings and the door
 {
  const ochre=['#a39a60','#9d945a','#a89f66'],domes=[];
  const tile=(x,y,z)=>{const m=box(x,y+.0015-.012,z,.290,.024,.290,toon(pick(ochre),0,'street_paver'),world,.45);m.castShadow=false;
   for(let a=0;a<5;a++)for(let b=0;b<5;b++)domes.push({x:x+(a-2)*.056,y:y+.0045,z:z+(b-2)*.056,color:'#b5ac74'});};
  for(let i=0;i<4;i++){const z=-1.22+i*.30;tile(3.81,PT+.001,z);tile(6.82,.0955,z);tile(.29+i*.30,PT+.002,1.757);}
  instances(new THREE.CylinderGeometry(.011,.0185,.010,8),domes,{ink:.16,shadow:false});
 }

 // ------------------------------------------------------------------ 道路 — ironwork and parking furniture
 const iron=toon('#3a4c5c',0,'metal'),ironLight=toon('#6d828d',0,'metal'),pit=toon('#0b1524');
 function grating(x,z,yaw=0){
  const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=yaw;world.add(g);
  box(0,.030,0,.64,.010,.185,pit,g,.2);
  for(const s of[-1,1]){box(0,.030,s*.093,.66,.026,.016,ironLight,g,.4);box(s*.323,.030,0,.016,.026,.20,ironLight,g,.4);}
  for(let i=0;i<13;i++)box(-.288+i*.048,.0345,0,.013,.015,.172,ironLight,g,.16);
 }
 grating(-1.30,2.243);grating(3.05,2.243);grating(4.662,-3.62,PI/2);grating(4.662,.93,PI/2);
 // Rainwater cover: a janome umbrella seen from above, maple leaves turning in the rings around it.
 function momiji(c,x,y,r,rot,fill,line){
  c.save();c.translate(x,y);c.rotate(rot);c.beginPath();const L=[[-2.35,.52],[-1.52,.84],[-.76,1.0],[0,1.10],[.76,1.0],[1.52,.84],[2.35,.52]];
  L.forEach(([a,l],i)=>{const p=(t,R)=>[sin(t)*R*r,-cos(t)*R*r];if(!i)c.moveTo(...p(a-.45,.22));c.lineTo(...p(a-.235,l*.60));c.lineTo(...p(a,l));c.lineTo(...p(a+.235,l*.60));c.lineTo(...p(a+(i<6?(L[i+1][0]-a)/2:.45),.40));});
  c.closePath();c.fillStyle=fill;c.fill();c.strokeStyle=line;c.lineWidth=r*.07;c.lineJoin='round';c.stroke();c.beginPath();c.moveTo(0,r*.15);c.quadraticCurveTo(r*.05,r*.5,-r*.10,r*.80);c.lineWidth=r*.09;c.stroke();c.restore();
 }
 const mx=storm.x,mz=5.92;
 turn([[.49,.0],[.49,.034],[.462,.040],[.445,.040],[.445,.02]],iron,mx,0,mz,world,40,.7);
 {
  const cover=art(1,1,(c,W)=>{
   const R=W/2,T=2*PI,ring=(r,w,col)=>{c.beginPath();c.arc(0,0,r*R,0,T);c.lineWidth=w*R;c.strokeStyle=col;c.stroke();},base='#3b5164',relief='#a9bbbd';
   c.fillStyle=base;c.fillRect(0,0,W,W);c.translate(R,R);
   ring(.965,.030,relief);ring(.785,.016,relief);
   for(let i=0;i<72;i++){const a=i/72*T;if(cos(a-PI/2)>.90||cos(a+PI/2)>.90)continue;c.save();c.rotate(a);c.fillStyle=relief;c.fillRect(R*.845,-R*.012,R*.065,R*.024);c.restore();} // tread
   c.fillStyle='#d9d3bd';c.font=`700 ${R*.125}px ${MINCHO}`;c.textAlign='center';c.textBaseline='middle';
   [...'雨の街'].forEach((ch,i)=>{c.save();c.rotate((i-1)*.165);c.fillText(ch,0,-R*.873);c.restore();});[...'うすい'].forEach((ch,i)=>{c.save();c.rotate(-(i-1)*.165);c.fillText(ch,0,R*.880);c.restore();});
   for(const r of[.725,.655,.585])ring(r,.010,'#5f7886');
   for(let i=0;i<7;i++){const a=i/7*T+.2,q=i%2?.66:.635;momiji(c,cos(a)*R*q,sin(a)*R*q,R*(i%3?.135:.160),a*1.7+i,['#b3743f','#a5493c','#b98f4a'][i%3],base);}
   c.beginPath();for(let i=0;i<=16;i++){const a=i/16*T,m=(i-.5)/16*T;if(!i)c.moveTo(cos(a)*R*.50,sin(a)*R*.50);else c.quadraticCurveTo(cos(m)*R*.468,sin(m)*R*.468,cos(a)*R*.50,sin(a)*R*.50);}c.closePath();c.fillStyle='#8d3f3c';c.fill();c.lineWidth=R*.02;c.strokeStyle='#d9d3bd';c.stroke();
   ring(.30,.115,'#d9d3bd');c.strokeStyle='#2b2230';c.lineWidth=R*.011;c.beginPath();for(let i=0;i<16;i++){const a=i/16*T;c.moveTo(cos(a)*R*.05,sin(a)*R*.05);c.lineTo(cos(a)*R*.49,sin(a)*R*.49);}c.stroke();
   c.beginPath();c.arc(0,0,R*.055,0,T);c.fillStyle='#d9d3bd';c.fill();c.lineWidth=R*.014;c.stroke();
  },{px:448,glow:.10});
  const lid=mesh(new THREE.CircleGeometry(.446,48),cover,mx,.0405,mz,world,.3);lid.rotation.x=-PI/2;lid.rotation.z=-.12;lid.castShadow=false;
 }
 // Wheel stops, two to a bay, each with its reflector.
 for(const x of[-5.385,-3.215])for(const dx of[-.44,.44]){
  loft([-.27,-.245,.245,.27].map((e,i)=>{const q=i%3?1:.86;return[[-.085,0],[-.060,.105*q],[.060,.105*q],[.085,0]].map(([z,y])=>[x+dx+e,.02+y,2.66+z]);}),toon('#8b999f',0,'street_concrete'),.7);
  box(x+dx,.075,2.735,.20,.028,.012,toon('#c99a4e',.12),world,.2).rotation.x=-.23;
 }

 // ------------------------------------------------------------------ 柵 — a slim guard rail bent round the corner
 const railing=toon('#36505a',0,'metal');
 function guard(path,posts){
  const top=PT+.70,low=PT+.36,P=path.map(p=>v3(p[0],0,p[1]));
  const lay=(y,r,ends)=>{const c=new THREE.CurvePath();const pts=P.map(p=>v3(p.x,y,p.z));
   if(ends){const a=pts[0],b=pts.at(-1),d0=pts[1].clone().sub(a).normalize(),d1=pts.at(-2).clone().sub(b).normalize(),q=.11,foot=p=>v3(p.x,PT-.01,p.z),dn=p=>v3(p.x,y-q,p.z);
    const a1=a.clone().addScaledVector(d0,q),b1=b.clone().addScaledVector(d1,q);c.add(new THREE.LineCurve3(foot(a),dn(a)));c.add(new THREE.QuadraticBezierCurve3(dn(a),a,a1));pts[0]=a1;pts[pts.length-1]=b1;
    for(let i=0;i<pts.length-1;i++)c.add(new THREE.LineCurve3(pts[i],pts[i+1]));c.add(new THREE.QuadraticBezierCurve3(b1,b,dn(b)));c.add(new THREE.LineCurve3(dn(b),foot(b)));
   }else for(let i=0;i<pts.length-1;i++)c.add(new THREE.LineCurve3(pts[i],pts[i+1]));
   mesh(new THREE.TubeGeometry(c,path.length*7,r,8,false),railing,0,0,0,world,.7);};
  lay(top,.021,true);lay(low,.012,false);
  for(const [x,z]of posts)cyl(x,(PT+top)/2,z,.017,top-PT,railing,world,10,.6);
  for(const [x,z]of[...posts,path[0],path.at(-1)])turn([[.048,0],[.048,.012],[.030,.022],[.020,.022]],railing,x,PT,z,world,12,.5);
 }
 {const bend=[];for(let i=0;i<=8;i++){const a=PI/2*(1-i/8);bend.push([C.x+.265*cos(a),C.z+.265*sin(a)]);}
  guard([[3.22,1.80],[3.6,1.80],...bend,[4.22,1.0],[4.22,.44]],[[C.x-.08,1.80],[4.22,C.z-.08]]);
  guard([[4.22,-1.98],[4.22,-2.5],[4.22,-3.18]],[[4.22,-2.58]]);}

 // ------------------------------------------------------------------ 街灯 — the lamp
 const lampX=6.70,lampZ=.98,reachX=-.96;
 const lampG=new THREE.Group();lampG.position.set(lampX,PT,lampZ);world.add(lampG);
 const bottle=toon('#30444f',0,'metal'),enamel=toon('#2f6b5f',.05),porcelain=toon('#dfe0d2',.04);
 turn([[.150,0],[.150,.030],[.112,.055],[.098,.10],[.088,.44],[.104,.47],[.104,.50],[.070,.54],[.060,1.55],[.070,1.57],[.070,1.60],[.058,1.62],[.041,4.42],[.056,4.45],[.056,4.50],[.036,4.53],[.034,4.72],[.046,4.75],[.024,4.80],[.034,4.84],[.022,4.885],[0,4.90]],bottle,0,0,0,lampG,18,.75);
 for(let i=0;i<4;i++){const a=i*PI/2+PI/4;cyl(cos(a)*.128,.04,sin(a)*.128,.011,.022,ironLight,lampG,6,.2);}
 tube([[0,4.40,0],[-.04,4.66,0],[-.20,4.93,0],[-.50,5.06,0],[-.80,5.02,0],[-.94,4.90,0],[reachX,4.80,0]],.019,bottle,lampG,44,.8);
 { // a single wrought-iron curl under the bracket
  const pts=[[-.03,4.22,0]];for(let i=0;i<=26;i++){const t=i/26,a=-2.5+t*6.9,r=lerp(.205,.030,t);pts.push([-.285+cos(a)*r*1.0,4.735+sin(a)*r,0]);}
  tube(pts,.0105,bottle,lampG,60,.55);
 }
 const shade=new THREE.Group();shade.position.set(reachX,4.80,0);lampG.add(shade);
 turn([[.030,-.03],[.046,-.02],[.046,.055],[.026,.075],[0,.078]],bottle,0,0,0,shade,14,.6);
 turn([[.282,-.150],[.296,-.146],[.296,-.134],[.250,-.108],[.160,-.066],[.072,-.036],[.054,-.010],[.030,-.005]],enamel,0,0,0,shade,28,.9);
 turn([[.060,-.045],[.160,-.080],[.250,-.122],[.282,-.150]],lightMaterial('#ffdf9f',1.0),0,0,0,shade,28,.15);
 turn([[.074,-.140],[.082,-.132],[.082,-.090],[.060,-.070]],bottle,0,0,0,shade,16,.5);
 {const globe=(a0,a1)=>Array.from({length:7},(_,i)=>{const a=lerp(a0,a1,i/6);return[.128*sin(a),-.245-.128*cos(a)];});
  turn(globe(0,1.35),lightMaterial('#ffedc0',2.05),0,0,0,shade,20,.1);turn(globe(1.35,2.52),lightMaterial('#ffe6b0',1.85),0,0,0,shade,20,.1);turn([[0,-.392],[.013,-.386],[.013,-.372]],bottle,0,0,0,shade,8,.2);}
 const lamp={x:lampX+reachX,y:PT+4.80-.44,z:lampZ};k.uniforms.uLampPos.value.set(lamp.x,lamp.y,lamp.z); // the halo reads this when weather.js is built
 // Street name on a slip of white enamel, hung from the post like a tanzaku.
 {
  const px=.215,w=.235,h=1.16,y=2.72,slip=(face)=>art(w,h,(c,W,H)=>{
   c.fillStyle='#ece4cc';c.fillRect(0,0,W,H);c.strokeStyle='#244a70';c.lineWidth=W*.045;c.strokeRect(W*.075,W*.075,W*.85,H-W*.15);
   c.fillStyle='#172a44';c.font=`900 ${W*.60}px ${MINCHO}`;upright(c,'こもれび通り',W/2,H*.125,H*.138);momiji(c,W/2,H*.915,W*.17,0,'#b8432d','#ece4cc');},{px:448,glow:.10});
  const m=slip();cbox(px,y,0,w+.022,h+.022,.020,toon('#244a70'),lampG,.8,.006);
  panel(px,y,.0118,w,h,m,0,lampG,.1);panel(px,y,-.0118,w,h,m,PI,lampG,.1);
  for(const dy of[-.44,.44]){rod([0,y+dy,0],[px-w/2,y+dy,0],.010,bottle,lampG,.4);turn([[.068,-.018],[.068,.018],[.05,.018]],bottle,0,y+dy,0,lampG,14,.4);}
 }

 // ------------------------------------------------------------------ 信号 — signal head on a short arm, and the walker's light
 const signals=[];
 {
  const g=new THREE.Group();g.position.set(6.70,PT,-1.89);world.add(g);const steel=toon('#6c8791',0,'metal'),shell=toon('#39505f'),black=toon('#101b2a');
  turn([[.125,0],[.125,.022],[.085,.030],[.074,.34],[.082,.36],[.064,.38],[.046,5.02],[.054,5.03],[.054,5.06],[0,5.085]],steel,0,0,0,g,16,.75);
  for(let i=0;i<4;i++){const a=i*PI/2+PI/4;cyl(cos(a)*.105,.032,sin(a)*.105,.011,.022,ironLight,g,6,.2);}
  const hy=4.72,hx=-.62;
  rod([0,hy,0],[-1.10,hy,0],.030,steel,g,.7);turn([[.030,0],[.034,.004],[.034,.03],[0,.035]],steel,-1.10,hy,0,g,10,.4).rotation.z=PI/2;
  rod([0,hy+.27,0],[-.86,hy+.022,0],.010,steel,g,.4);turn([[.066,-.045],[.066,.045],[.05,.045]],steel,0,hy,0,g,14,.5);
  for(const dx of[-.30,.30])cbox(hx+dx,hy,.045,.055,.13,.09,steel,g,.5,.01);
  // Housing: one long capsule, three lenses.
  const s=new THREE.Shape(),w=.475,r=.155;s.moveTo(-w+r,-r);s.lineTo(w-r,-r);s.absarc(w-r,0,r,-PI/2,PI/2,false);s.lineTo(-w+r,r);s.absarc(-w+r,0,r,PI/2,PI*1.5,false);
  const hg=new THREE.ExtrudeGeometry(s,{depth:.115,bevelEnabled:true,bevelSize:.014,bevelThickness:.014,bevelSegments:1,curveSegments:10});mesh(hg,shell,hx,hy,.095,g,.9);
  ['#58dcae','#ffb545','#f2563c'].forEach((col,i)=>{
   const mat=new THREE.MeshBasicMaterial({color:col}),x=hx-.300+i*.300,z=.224;
   mesh(new THREE.CircleGeometry(.108,26),mat,x,hy,z+.006,g);turn([[.126,0],[.126,.016],[.108,.016],[.108,.002]],black,x,hy,z,g,24,.3).rotation.x=PI/2;
   visor(.122,.010,-.42,PI+.42,a=>.055+.135*max(0,sin(a)*.62+.38),shell,x,hy,z,g,16,.6);signals.push({mat,color:new THREE.Color(col)});
  });
  // Pedestrian light, facing the pavement across the road.
  const figure=walk=>{const cv=document.createElement('canvas');cv.width=cv.height=64;const c=cv.getContext('2d');c.fillStyle='#fff';c.strokeStyle='#fff';c.lineCap=c.lineJoin='round';
   c.beginPath();c.arc(32,11,6.2,0,7);c.fill();c.lineWidth=10;c.beginPath();c.moveTo(32,25);c.lineTo(32,37);c.stroke();c.lineWidth=5;c.beginPath();
   if(walk){c.moveTo(32,39);c.lineTo(21,57);c.moveTo(32,39);c.lineTo(43,48);c.lineTo(45,57);c.moveTo(31,22);c.lineTo(19,32);c.moveTo(33,22);c.lineTo(45,33);}else{c.moveTo(28.5,38);c.lineTo(28.5,58);c.moveTo(35.5,38);c.lineTo(35.5,58);c.moveTo(24,23);c.lineTo(23,39);c.moveTo(40,23);c.lineTo(41,39);}
   c.stroke();const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;return new THREE.MeshBasicMaterial({map:t,alphaTest:.35});};
  const stop=figure(false),go=figure(true),walker=(parent,x,y,z,yaw)=>{
   const b=new THREE.Group();b.position.set(x,y,z);b.rotation.y=yaw;parent.add(b);cbox(0,0,0,.235,.45,.13,shell,b,.8,.016);
   [[.104,stop],[-.104,go]].forEach(([dy,m])=>{box(0,dy,.067,.178,.178,.008,black,b,.3);const p=mesh(new THREE.PlaneGeometry(.150,.150),m,0,dy,.0725,b);p.castShadow=false;
    box(0,dy+.098,.112,.196,.009,.092,shell,b,.4);for(const e of[-1,1])box(e*.0945,dy+.028,.104,.007,.140,.076,shell,b,.3);});
   return b;};
  walker(g,-.02,2.42,.17,-PI/2);rod([0,2.55,0],[0,2.55,.13],.014,steel,g,.4);rod([0,2.30,0],[0,2.30,.13],.014,steel,g,.4);
  cbox(-.075,1.02,0,.06,.17,.115,toon('#bb8f48'),g,.6,.012);{const b=cyl(-.108,1.0,0,.024,.014,toon('#b04a3a',.15),g,12,.4);b.rotation.z=PI/2;}
  signals.walk={stop,go,red:new THREE.Color('#f2563c'),green:new THREE.Color('#58dcae')};
 }

 // ------------------------------------------------------------------ 電柱 — two concrete poles
 const concrete=toon('#7a8890',0,'street_concrete'),galv=toon('#6a7f8a',0,'metal'),black=toon('#16243a'),china=toon('#d9d6c4',.03),can=toon('#75878f',0,'metal');
 const YAW=-.284,hazard=art(1,1.1,(c,W,H)=>{c.fillStyle='#c79a43';c.fillRect(0,0,W,H);c.fillStyle='#18212f';const n=4,st=H/n;for(let i=-2;i<n+2;i++){c.beginPath();c.moveTo(0,i*st);c.lineTo(W,(i+1)*st);c.lineTo(W,(i+1.5)*st);c.lineTo(0,(i+.5)*st);c.fill();}},{px:320});
 const pin=[[.018,0],[.018,.045],[.052,.050],[.056,.066],[.034,.080],[.032,.090],[.046,.096],[.048,.112],[.026,.128],[.022,.138],[.030,.148],[.028,.166],[0,.172]];
 function pole(x,z,base,h,full){
  const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=YAW;world.add(g);const R=y=>lerp(.148,.098,y/h),at=(lx,y,lz=0)=>[x+lx*cos(YAW)+lz*sin(YAW),y,z-lx*sin(YAW)+lz*cos(YAW)];
  turn([[.148,0],[.098,h],[.084,h+.022],[0,h+.034]],concrete,0,0,0,g,20,.75);
  const strap=(y,t=.05)=>turn([[R(y)+.001,-t/2],[R(y)+.010,-t/2],[R(y)+.010,t/2],[R(y)+.001,t/2]],galv,0,y,0,g,18,.4);
  // Tiger sleeve, address plate.
  const sleeve=mesh(new THREE.CylinderGeometry(R(1.75)+.013,R(.65)+.013,1.10,22,1,true),hazard,0,base+1.05,0,g,.6);sleeve.rotation.y=.6;
  for(const y of[.50,1.60])turn([[R(y)+.001,-.018],[R(y)+.018,-.018],[R(y)+.018,.018],[R(y)+.001,.018]],black,0,base+y,0,g,20,.4);
  const plateArt=art(.155,.80,(c,W,H)=>{c.fillStyle='#28587c';c.fillRect(0,0,W,H);c.strokeStyle='#e8e2cc';c.lineWidth=W*.04;c.strokeRect(W*.08,W*.08,W*.84,H-W*.16);c.fillStyle='#efe9d4';c.font=`700 ${W*.52}px ${GOTHIC}`;upright(c,'こもれび二丁目',W/2,H*.105,H*.109);c.font=`700 ${W*.56}px ${GOTHIC}`;c.fillText(full>0?'3':'8',W/2,H*.900);},{px:320,glow:.12});
  const ay=base+2.18,al=new THREE.Group();al.rotation.y=-YAW;g.add(al);cbox(0,ay,R(ay)+.010,.168,.814,.012,toon('#dcd8c6'),al,.6,.004);panel(0,ay,R(ay)+.0175,.155,.80,plateArt,0,al,.1);for(const d of[-.28,.28])strap(ay+d,.018);
  // Step bolts, left and right by turns.
  for(let i=0,y=base+2.75;y<h-1.0;y+=.30,i++){const s=i%2?1:-1;rod([s*(R(y)-.01),y,.02],[s*(R(y)+.115),y,.02],.0095,galv,g,.25);cyl(s*(R(y)+.118),y,.02,.016,.010,galv,g,8,.2).rotation.z=PI/2;}
  // Service riser.
  pipe([[.03,base,-.165],[.03,base+3.4,-.140]],.021,galv,g,.1,.4);for(const y of[.6,1.9,3.1])box(.03,base+y,-.150,.075,.02,.035,galv,g,.2);
  // High-tension arm with its braces and three porcelain pins.
  const ha=h-.30,arm=(y,w,off=0)=>{cbox(off,y,.118,w,.062,.062,galv,g,.7,.008);strap(y,.06);};
  arm(ha,1.52);for(const s of[-1,1])rod([s*.50,ha-.02,.118],[s*.02,ha-.42,.108],.010,galv,g,.4);strap(ha-.42,.03);
  const hv=[-.64,.30,.66];for(const dx of hv)turn(pin,china,dx,ha+.030,.118,g,12,.45);
  const out={g,at,h,R,hv:hv.map(dx=>at(dx,ha+.172,.118))};
  // Low-tension rack: spools on a bracket, facing the next pole. dir = local direction of the line.
  const lineLocal=[cos(.5595-YAW),-sin(.5595-YAW)]; // (.847,-.531) seen from the pole's own frame
  const dx=lineLocal[0]*full,dz=lineLocal[1]*full,rackY=h-1.16,ro=.20;
  rod([dx*ro,rackY-.20,dz*ro],[dx*ro,rackY+.20,dz*ro],.010,galv,g,.4);for(const e of[-.18,.18]){rod([dx*.07,rackY+e,dz*.07],[dx*ro,rackY+e,dz*ro],.010,galv,g,.4);strap(rackY+e,.028);}
  for(const e of[-.10,.10])turn([[.022,-.040],[.040,-.034],[.040,-.012],[.024,0],[.040,.012],[.040,.034],[.022,.040]],china,dx*ro,rackY+e,dz*ro,g,12,.4);
  out.lv=[.10,-.10].map(e=>at(dx*(ro+.03),rackY+e,dz*(ro+.03)));
  // Telephone messenger clamp.
  const ty=h-2.08;strap(ty,.045);cbox(dx*.13,ty,dz*.13,.05,.07,.05,galv,g,.4,.008);out.tel=at(dx*.17,ty,dz*.17);
  if(full>0){
   // Transformer: a ribbed can on its bracket, bushings, two cut-outs, neat jumpers.
   const tx=-.40,tb=h-2.02,tz=.02;
   cbox(tx*.55,tb-.02,tz,.52,.05,.09,galv,g,.5,.008);strap(tb-.02,.06);strap(tb+.44,.05);rod([tx-.02,tb-.03,tz],[-.09,tb-.36,tz],.011,galv,g,.4);strap(tb-.36,.03);
   turn([[.150,.0],[.186,.018],[.186,.50],[.202,.51],[.202,.545],[.170,.575],[0,.60]],can,tx,tb,tz,g,20,.85);
   for(let i=0;i<12;i++){const a=i/12*2*PI+.13,b=box(tx+cos(a)*.200,tb+.26,tz+sin(a)*.200,.032,.36,.010,can,g,.3);b.rotation.y=-a;}
   for(const [bx,bz]of[[-.085,.05],[.075,.06],[0,-.08]])turn([[.022,0],[.034,.012],[.022,.03],[.034,.044],[.022,.062],[.030,.076],[.012,.095],[0,.10]],china,tx+bx,tb+.565,tz+bz,g,10,.3);
   panel(tx-.02,tb+.30,tz+.206,.11,.075,art(1.5,1,(c,W,H)=>{c.fillStyle='#e6dfc8';c.fillRect(0,0,W,H);c.fillStyle='#31475d';c.font=`700 ${H*.62}px ${GOTHIC}`;c.textAlign='center';c.textBaseline='middle';c.fillText('30',W/2,H*.54);},{px:80}),0,g,.3);
   const cy=h-.90;arm(cy,.92,-.16);
   [[-.52,-.085],[-.24,.075]].forEach(([cx,bx],i)=>{turn([[.030,-.15],[.044,-.13],[.044,.085],[.030,.10],[.030,.125],[0,.13]],china,cx,cy-.02,.205,g,12,.45);
    const from=[hv[i]*.985,ha+.10,.118];tube([from,[lerp(from[0],cx,.35),ha-.12,.20],[cx,cy+.24,.215],[cx,cy+.10,.205]],.0075,black,g,18,.25);
    tube([[cx,cy-.16,.205],[lerp(cx,tx+bx,.35),lerp(cy-.16,tb+.66,.5),.17],[tx+bx,tb+.66,tz+.055]],.0075,black,g,18,.25);});
   tube([[tx,tb+.66,tz-.08],[tx+.08,tb+.80,-.10],[-.02,tb+.86,-.135],[dx*.12,rackY+.10,dz*.12-.03],[dx*ro,rackY+.10,dz*ro]],.0095,black,g,26,.25);
  }else{
   // The far pole carries the spare coil instead.
   for(let i=0;i<3;i++){const t=mesh(new THREE.TorusGeometry(.150-.004*i,.011,6,26),black,-.02,h-2.62,.135+i*.017,g,.35);t.rotation.z=i;}box(-.02,h-2.62,.125,.03,.36,.02,galv,g,.3);strap(h-2.62,.04);
  }
  return out;
 }
 const near=pole(-6.14,2.32,.02,7.22,1);near.g.traverse(o=>{if(o!==near.g.children[0])o.castShadow=false;});const far=pole(6.72,-5.74,PT,7.56,-1);
 // 電線 — true catenaries. Three fine lines high up, a pair below, then one heavier telephone cable.
 function wire(a,b,sag,r,parts=46,ink=.5){
  const K=.9,c0=Math.cosh(K),pts=[];for(let i=0;i<=parts;i++){const t=i/parts,y=lerp(a[1],b[1],t)-sag*(c0-Math.cosh(K*(2*t-1)))/(c0-1);pts.push(v3(lerp(a[0],b[0],t),y,lerp(a[2],b[2],t)));}
  const m=mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),parts,r,6,false),black,0,0,0,world,ink);m.castShadow=false;m.userData.hair=r;return t=>{const i=t*parts,q=Math.floor(i);return pts[q].clone().lerp(pts[min(parts,q+1)],i-q);};
 }
 near.hv.forEach((a,i)=>wire(a,far.hv[i],.44+.03*i,.0105));
 near.lv.forEach((a,i)=>wire(a,far.lv[i],.50+.05*i,.0125));
 const tel=wire(near.tel,far.tel,.58,.021,56,.7);
 for(const [t0,t1]of[[.040,.066],[.946,.968]]){ // splice closures, tapered at both ends
  const a=tel(t0),b=tel(t1),L=a.distanceTo(b),m=turn([[.014,0],[.036,.05],[.036,L*.32],[.040,L*.34],[.040,L*.66],[.036,L*.68],[.036,L-.05],[.014,L]],toon('#1d2e47'),a.x,a.y,a.z,world,12,.6);
  m.quaternion.setFromUnitVectors(v3(0,1,0),b.clone().sub(a).normalize());}
 // A crow sits the shower out on the telephone cable, shoulders up.
 {
  const g=new THREE.Group(),a=tel(.872),n=10,ink=toon('#121c2e'),wing=toon('#1c2a42');g.position.set(a.x,a.y+.020,a.z);g.rotation.y=.5595+.42;world.add(g);
  g.scale.setScalar(1.12);
  const body=(list,mat,k=.6)=>loft(list.map(([x,y,ry,rz,t=0,dz=0])=>Array.from({length:n},(_,i)=>{const q=i/n*2*PI,u=sin(q)*ry;return[x-u*sin(t),y+u*cos(t),dz+cos(q)*rz];})),mat,k,g);
  body([[-.215,-.070,.006,.026,.5],[-.130,.000,.014,.030,.5],[-.075,.050,.042,.044,.6],[-.015,.100,.070,.064,.6],[.045,.155,.074,.066,.7],[.085,.205,.058,.054,.7],[.112,.245,.047,.045,.4],[.140,.262,.043,.041,.2],[.168,.264,.030,.029,0],[.184,.260,.019,.016,0],[.214,.253,.013,.009,-.1],[.240,.240,.003,.002,-.2]],ink);
  for(const e of[-1,1]){body([[.050,.165,.030,.004,.6,e*.058],[.015,.125,.052,.014,.6,e*.056],[-.060,.060,.036,.014,.6,e*.043],[-.140,-.010,.016,.009,.6,e*.026],[-.190,-.052,.004,.003,.6,e*.018]],wing,.5);rod([.0,.055,e*.026],[.012,-.004,e*.030],.006,ink,g,.2);mesh(new THREE.SphereGeometry(.0065,8,6),toon('#8fa6b4',.2),.152,.272,e*.038,g,.1);}
 }
 // Service drop: from the spools to a bracket let into the end of the shop's fascia, then a drip loop indoors.
 {
  const bx=-5.215,by=3.80,bz=.83;
  cbox(-5.09,3.76,bz,.06,.22,.12,galv,world,.6,.01);rod([-5.10,by,bz],[bx-.02,by,bz],.012,galv,world,.4);rod([-5.10,3.67,bz],[bx+.02,by-.02,bz],.008,galv,world,.3);
  turn([[.020,-.040],[.038,-.034],[.038,-.012],[.022,0],[.038,.012],[.038,.034],[.020,.040],[0,.040]],china,bx,by+.01,bz,world,12,.45);
  wire(near.at(.09,near.h-1.98,-.10),[bx,by+.012,bz],.20,.0135,26,.5);
  tube([[bx,by+.012,bz],[bx-.05,by-.10,bz+.02],[bx-.02,by-.21,bz+.02],[-5.13,by-.16,bz+.01],[-5.09,by-.12,bz]],.0095,black,world,22,.3);
 }
 // Parking plate, let out from the pole on two arms so the windows stay clear.
 {
  const g=new THREE.Group();g.position.set(-6.14,3.34,2.32);world.add(g);const w=.46,h=.70,x=-.42;
  const m=art(w,h,(c,W,H)=>{c.fillStyle='#22486f';c.fillRect(0,0,W,H);c.fillStyle='#ece4cc';c.fillRect(0,H*.735,W,H*.265);c.strokeStyle='#ece4cc';c.lineWidth=W*.026;c.strokeRect(W*.05,W*.05,W*.90,H-W*.10);
   c.fillStyle='#f1ead4';c.font=`700 ${W*.80}px ${GOTHIC}`;c.textAlign='center';c.textBaseline='middle';c.fillText('P',W*.515,H*.415);c.fillStyle='#22486f';c.font=`700 ${W*.155}px ${GOTHIC}`;c.fillText('お客様専用',W/2,H*.862);},{px:320,glow:.16});
  cbox(x,0,0,w+.03,h+.03,.034,toon('#8fa3a8',0,'metal'),g,.85,.008);panel(x,0,.0185,w,h,m,0,g,.1);panel(x,0,-.0185,w,h,m,PI,g,.1);
  for(const y of[-.24,.24]){rod([-.08,y,0],[x+w/2,y,0],.012,galv,g,.4);turn([[.127,-.022],[.138,-.022],[.138,.022],[.127,.022]],galv,0,y,0,g,18,.4);}
 }

 const off=.09;
 return {signals,lamp,update(t){
  // The walker's light answers the traffic: it opens a beat after red and flickers before it closes.
  const st=t%34,{stop,go,red,green}=signals.walk,walk=st>21.2&&st<32.4,blink=st>29.6&&Math.floor(st*2.6)%2;
  go.color.copy(green).multiplyScalar(walk&&!blink?1.5:off);stop.color.copy(red).multiplyScalar(walk?off:1.5);
 }};
}
