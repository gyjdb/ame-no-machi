// こもれび マート — the lantern of the print: shell, sliding doors, lit fascia, canopy, roof and the quiet back.
export function buildShop(k){
 const {THREE,INK,world,toon,lightMaterial,art,mesh,box,cbox,cyl,tube,pipe,rod,panel,groundPanel,prism,veil,animated,glass,registerSurface,GOTHIC,MINCHO}=k;
 let seed=42871;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;},range=(a,b)=>a+(b-a)*rand();

 // ------------------------------------------------------------------ surfaces
 // Acrylic lightbox: even inside, bokashi toward the frame and at the two panel joints.
 registerSurface('shop_light',`
 float v=clamp((s.p.y-3.43)/.76,0.,1.);float e=smoothstep(-.06,.34,v)*smoothstep(-.06,.32,1.-v);
 bool side=abs(s.n.x)>abs(s.n.z);float a=side?min(abs(s.p.z+.42),abs(s.p.z+3.48)):min(abs(s.p.x+3.86),abs(s.p.x-1.96));
 e*=mix(.80,1.,smoothstep(0.,.30,a));e*=1.-.30*smoothstep(.55,0.,side?s.p.z+4.96:s.p.x+5.14);
 c*=mix(vec3(.98,.74,.48),vec3(1.),e);glow*=mix(.62,1.,e);`);
 // 45 x 95 mm glazed facade tile, the kiln never quite even.
 registerSurface('shop_tile',`
 vec2 u=s.q/vec2(.106,.0533);u.x+=.5*step(.5,fract(u.y*.5));vec2 id=floor(u),f=fract(u);float r=h21(id);
 float px=s.d*.0006;vec2 g=smoothstep(vec2(.012,.03),vec2(.012,.03)+vec2(.05,.09)+vec2(px/.106,px/.0533),min(f,1.-f));float t=g.x*g.y;
 vec3 b=c*(.86+.30*vnoise(s.q*vec2(1.6,2.2)));
 vec3 d=b*(.74+.52*r)*mix(vec3(1.),vec3(.78,1.02,1.25),step(.78,h21(id+7.)));d*=1.+.35*smoothstep(.45,.92,f.y)*(.4+r);
 d=mix(b*.42,d,t);c=mix(b*.94,d,s.fine);
 c*=mix(.55,1.,smoothstep(.18,.62,s.p.y));`);
 // Lime plaster: dusk gathers under the eaves (ichimonji bokashi), rain has written on it since.
 registerSurface('shop_plaster',`
 float x=s.q.x,y=s.p.y;c*=.90+.17*fbm(s.q*1.5);c*=1.+.07*(vnoise(vec2(x*2.,y*64.))-.5)*s.fine;
 float L=.22+1.9*pow(vnoise(vec2(x*2.1,4.)),2.2)+.45*vnoise(vec2(x*9.,9.));
 float run=smoothstep(3.84-L,3.84,y)*(.25+.75*vnoise(vec2(x*17.,y*.45)));
 c*=mix(vec3(1.),vec3(.46,.55,.64),run*.72);
 c*=mix(vec3(1.),vec3(.40,.52,.72),.70*smoothstep(2.35,3.86,y));
 c*=mix(vec3(.60,.66,.72),vec3(1.),smoothstep(1.10,1.72,y+.30*(vnoise(vec2(x*3.4,2.))-.5)));`);
 registerSurface('shop_inner',`c*=mix(vec3(.95,.84,.68),vec3(1.02,1.0,.97),smoothstep(.4,3.1,s.p.y));c*=.975+.05*vnoise(s.q*1.3);`);
 // Low-contrast ichimatsu check, waxed.
 registerSurface('shop_floor',`
 vec2 u=(s.p.xz+4.78)/.4731,id=floor(u),f=fract(u);c*=mix(vec3(1.),vec3(.91,.865,.77),mod(id.x+id.y,2.));
 vec2 g=min(f,1.-f);float w=.010+s.d*.0011;c*=1.-.32*(1.-smoothstep(w*.4,w,min(g.x,g.y)))*(1.-.6*smoothstep(16.,40.,s.d));
 c*=.96+.08*vnoise(s.p.xz*vec2(.8,2.2));`);
 registerSurface('shop_ceil',`vec2 g=abs(fract((s.p.xz+4.78)/.6305)-.5);float w=.014+s.d*.0009;c*=1.-.28*smoothstep(.5-w,.5-w*.35,max(g.x,g.y))*(1.-smoothstep(18.,34.,s.d));`);
 // Hinoki soffit: boards along the eaves, each downlight a pool of amber.
 registerSurface('shop_soffit',`
 float d;if(s.p.z>.86){float u=(s.p.x+4.55)/.8;d=length(vec2((u-clamp(floor(u+.5),0.,9.))*.8,s.p.z-1.30));}
 else{float u=(.25-s.p.z)/.9;d=length(vec2((u-clamp(floor(u+.5),0.,4.))*.9,s.p.x-3.18));}
 bool fr=s.p.z>.86;float l=fract((fr?s.p.z:s.p.x)/.092);float bd=h11(floor((fr?s.p.z:s.p.x)/.092)+3.);
 c*=.84+.26*bd;c*=.90+.16*vnoise(vec2((fr?s.p.x:s.p.z)*1.6,(fr?s.p.z:s.p.x)*60.));c*=1.-.45*smoothstep(.10,.02,min(l,1.-l))*s.fine;
 glow+=.95*exp(-d*d*13.)+.20*exp(-d*d*2.2);`);
 // Membrane roof: lapped sheets, and low places that hold a flat dark leaf of water.
 registerSurface('shop_roof',`
 vec2 p=s.p.xz;c*=.84+.30*fbm(p*.9+3.);float sx=(fract((p.x+4.92)/1.286+.5)-.5)*1.286;float sz=(fract((p.y+1.9)/2.6+.5)-.5)*2.6;
 float w=.007+s.d*.0006;c*=1.+.20*smoothstep(.055,.045,abs(sx))-.42*smoothstep(w,w*.3,abs(sx-.05));c*=1.-.30*smoothstep(w,w*.3,abs(sz));
 vec2 dr=p-vec2(-4.25,-.25);float f=vnoise(p*vec2(.62,1.02)+vec2(11.4,3.2))*.66+vnoise(p*2.3+vec2(3.,8.))*.26+.34*exp(-dot(dr*vec2(.9,1.2),dr*vec2(.9,1.2))*.8);
 float e=.008+s.d*.0005;float pud=smoothstep(.605-e,.605+e,f),sh=smoothstep(.605-e*3.,.605,f)*(1.-smoothstep(.612,.612+e*2.,f));
 c*=1.-.34*smoothstep(.40,.60,f);c=mix(c,vec3(.020,.070,.135),pud*.86);
 vec2 cl=floor(p/.55);float r0=h21(cl+3.),T=uTime*(.45+.3*r0)+r0*9.,ph=fract(T);vec2 o=(cl+.25+.5*h22(cl+floor(T)*7.))*.55;float R=length(p-o);
 float rg=smoothstep(.010+s.d*.0004,0.,abs(R-ph*.20))*(1.-ph)*pud*(1.-smoothstep(16.,30.,s.d));
 c+=vec3(.20,.32,.38)*(sh*.16+rg*.55);glow+=pud*.42+sh*.1;`);

 // ------------------------------------------------------------------ pigments
 const M={
  mullion:toon('#2b4454',0,'metal'),frame:toon('#24404a',0,'metal'),steel:toon('#6f8792',0,'metal'),pale:toon('#9fb0ac',0,'metal'),
  patina:toon('#428873',.02,'metal'),patinaHi:toon('#6fae98',.03,'metal'),gutter:toon('#22454a',0,'metal'),
  plaster:toon('#b7b9a9',0,'shop_plaster'),inner:toon('#ecdcb9',.17,'shop_inner'),tile:toon('#2c5f64',0,'shop_tile'),stone:toon('#94a09c',0,'concrete'),
  sumi:toon('#0f1b2a'),ink:toon('#1a2c3c'),washi:toon('#e8dcc0'),coping:toon('#a9b9b6',0,'metal'),
 };
 const PAPER='#f8f0da',MATSU='#174b41',WAKA='#4f9c82',KOHAKU='#ee9a3c';
 const lit=(color,g=.94)=>({ink:true,color:new THREE.Color(color),glow:g,surf:'shop_light'});

 // ------------------------------------------------------------------ canvas craft
 const hue=(a,al)=>{const n=parseInt(a.slice(1),16);return`rgba(${n>>16},${n>>8&255},${n&255},${al})`;};
 function wash(c,W,H,stops,x1=0,y1=1){const g=c.createLinearGradient(0,0,W*x1,H*y1);stops.forEach(([t,v])=>g.addColorStop(t,v));c.fillStyle=g;c.fillRect(0,0,W,H);}
 // Side-grain of the cherry block: a few pale level lines that only show near by.
 function woodgrain(c,W,H,a=.07,n=26){for(let i=0;i<n;i++){const y=rand()*H,h=.6+rand()*1.6;c.fillStyle=rand()>.5?`rgba(255,246,224,${a*rand()})`:`rgba(20,26,50,${a*rand()})`;c.beginPath();c.moveTo(0,y);c.quadraticCurveTo(W*.5,y+range(-5,5),W,y+range(-2,2));c.lineTo(W,y+h);c.quadraticCurveTo(W*.5,y+h+range(-5,5),0,y+h);c.fill();}}
 function text(c,s,x,y,size,color,{face=GOTHIC,weight=700,vertical=false,track=0,fat=0}={}){
  c.font=`${weight} ${size}px ${face}`;c.fillStyle=c.strokeStyle=color;c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';c.lineWidth=fat*size;
  const put=(ch,px,py)=>{if(fat)c.strokeText(ch,px,py);c.fillText(ch,px,py);};
  if(vertical){[...s].forEach((ch,i)=>{const py=y+(i+.5)*size*(1+track);if('ー〜'.includes(ch)){c.save();c.translate(x,py);c.rotate(Math.PI/2);c.scale(1,-1);put(ch,0,0);c.restore();}else if('、。'.includes(ch))put(ch,x+size*.60,py-size*.60);else put(ch,x,py);});return;}
  const w=[...s].map(ch=>c.measureText(ch).width+track*size);let px=x-(w.reduce((a,b)=>a+b,0)-track*size)/2;[...s].forEach((ch,i)=>{put(ch,px+(w[i]-track*size)/2,y);px+=w[i];});
 }
 function leaf(c,x,y,len,wid,ang,fill,rib){
  c.save();c.translate(x,y);c.rotate(ang);c.fillStyle=fill;c.beginPath();c.moveTo(0,0);c.bezierCurveTo(len*.22,-wid,len*.68,-wid*.86,len,0);c.bezierCurveTo(len*.68,wid*.62,len*.22,wid*.74,0,0);c.fill();
  if(rib){c.strokeStyle=rib;c.lineWidth=Math.max(1,len*.045);c.lineCap='round';c.beginPath();c.moveTo(-len*.06,0);c.quadraticCurveTo(len*.4,-wid*.10,len*.80,0);c.stroke();}
  c.restore();
 }
 // 木漏れ日: a low sun seen through three leaves.
 function emblem(c,x,y,r,sun,cut){
  c.save();c.fillStyle=sun;c.beginPath();c.arc(x,y,r,0,7);c.fill();c.clip();
  c.strokeStyle=cut;c.lineWidth=r*.085;c.lineCap='butt';c.beginPath();c.moveTo(x-r*.80,y+r*.80);c.quadraticCurveTo(x-r*.42,y+r*.52,x-r*.10,y+r*.10);c.stroke();
  leaf(c,x-r*.06,y+r*.06,r*1.12,r*.35,-.785,cut,sun);leaf(c,x-r*.30,y+r*.24,r*.98,r*.27,-1.80,cut,sun);leaf(c,x-r*.24,y+r*.30,r*.98,r*.27,.23,cut,sun);
  c.restore();
 }

 // ------------------------------------------------------------------ L-shaped runs (fascia, canopy, gutter)
 /** Corner points [x,z] -> smooth path with outward normals; travel left end, front, right side. */
 function fillet(points,r,n=8){
  const P=points.map(p=>new THREE.Vector2(...p)),dir=i=>P[i+1].clone().sub(P[i]).normalize(),nor=d=>new THREE.Vector2(-d.y,d.x),out=[];
  const push=(p,m)=>out.push({x:p.x,z:p.y,nx:m.x,nz:m.y});push(P[0],nor(dir(0)));
  for(let i=1;i<P.length-1;i++){const a=nor(dir(i-1)),b=nor(dir(i)),o=P[i].clone().addScaledVector(dir(i-1),-r).addScaledVector(a,-r);
   for(let j=0;j<=n;j++){const t=j/n*Math.PI/2,m=a.clone().multiplyScalar(Math.cos(t)).addScaledVector(b,Math.sin(t));push(o.clone().addScaledVector(m,r),m);}}
  push(P.at(-1),nor(dir(P.length-2)));return out;
 }
 function ribbon(path,y0,y1,off,mat,ink=.4,parent=world){
  const pos=[],nrm=[],uv=[],idx=[],L=[0];for(let i=1;i<path.length;i++)L.push(L[i-1]+Math.hypot(path[i].x-path[i-1].x,path[i].z-path[i-1].z));
  path.forEach((p,i)=>{for(const y of[y0,y1]){pos.push(p.x+p.nx*off,y,p.z+p.nz*off);nrm.push(p.nx,0,p.nz);uv.push(L[i]/L.at(-1),y===y0?0:1);}if(i)idx.push(2*i-2,2*i,2*i+1,2*i-2,2*i+1,2*i-1);});
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nrm,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);
  return mesh(g,mat,0,0,0,parent,ink);
 }
 /** Horizontal plate between the path (pushed out by off) and a list of inner points. */
 function plate(path,off,inner,y0,y1,mat,ink=.6,parent=world){
  const s=new THREE.Shape();[...path.map(p=>[p.x+p.nx*off,p.z+p.nz*off]),...inner].forEach(([x,z],i)=>i?s.lineTo(x,-z):s.moveTo(x,-z));s.closePath();
  const g=new THREE.ExtrudeGeometry(s,{depth:y1-y0,bevelEnabled:false});g.rotateX(-Math.PI/2);return mesh(g,mat,0,y0,0,parent,ink);
 }
 const band=(path,o1,o2,y0,y1,mat,ink)=>plate(path,o1,[...path].reverse().map(p=>[p.x+p.nx*o2,p.z+p.nz*o2]),y0,y1,mat,ink);
 const disc=(x,y,z,r,d,mat,parent=world,n=24,ink=.5)=>{const m=cyl(x,y,z,r,d,mat,parent,n,ink);m.rotation.x=Math.PI/2;return m;};
 const lathe=(pts,x,y,z,mat,parent=world,n=16,ink=.8)=>mesh(new THREE.LatheGeometry(pts.map(p=>new THREE.Vector2(...p)),n),mat,x,y,z,parent,ink);

 // Wall groups: local +z faces out of the wall, local x runs along it.
 const rear=new THREE.Group();rear.position.set(0,0,-4.94);rear.rotation.y=Math.PI;world.add(rear);           // local x = -world x
 const left=new THREE.Group();left.position.set(-4.94,0,0);left.rotation.y=-Math.PI/2;world.add(left);           // local x = world z
 const right=new THREE.Group();right.position.set(2.95,0,0);right.rotation.y=Math.PI/2;world.add(right);         // local x = -world z
 const roofGroup=new THREE.Group();world.add(roofGroup);animated(roofGroup,{roof:true});
 const R=2; // roof parts carry ink+2: the press lets their key-lines go when the roof dissolves

 // ------------------------------------------------------------------ shell
 box(-1,.285,-2.11,7.72,.19,5.66,M.stone);
 box(-1.0,.377,-2.05,7.58,.02,5.46,toon('#eadfc3',0,'shop_floor'),world,.02);
 // Plaster outside, pale lining inside, folded from one sheet each and run up to the roof slab.
 const sheetXZ=(pts,y0,y1,mat,ink=.6,parent=world)=>plate([],0,pts,y0,y1,mat,ink,parent);
 const U=(o,zl,zr,t)=>[[-4.94-o,zl],[-4.94-o,-4.94-o],[2.95+o,-4.94-o],[2.95+o,zr],[2.95-t,zr],[2.95-t,-4.94+t],[-4.94+t,-4.94+t],[-4.94+t,zl]];
 sheetXZ(U(0,.80,-3.73,.14),.20,3.822,M.plaster,.8);sheetXZ(U(-.14,.68,-3.73,.172),.38,3.79,M.inner,.02);
 sheetXZ(U(.004,.80,-3.73,.144),3.822,3.836,M.ink,.4); // the cut edge, seen when the roof has gone
 // Glazed tile dado with a stone ledge; it drops to sill height under the glass.
 const DADO=1.12,LOW=.575;
 sheetXZ(U(.017,.845,-3.735,.03),.185,DADO,M.tile,.12);sheetXZ(U(.046,.872,-3.722,.0),DADO,DADO+.034,M.stone,.6);
 box(-2.615,.38,.7725,4.59,.39,.145,M.tile,world,.12);box(-2.60,LOW+.017,.786,4.58,.034,.172,M.stone,world,.6);
 sheetXZ([[1.80,.845],[2.957,.845],[2.957,-3.74],[2.82,-3.74],[2.82,.70],[1.80,.70]],.185,LOW,M.tile,.12);sheetXZ([[1.78,.872],[2.985,.872],[2.985,-3.72],[2.82,-3.72],[2.82,.70],[1.78,.70]],LOW,LOW+.034,M.stone,.6);

 // ------------------------------------------------------------------ glazing (panes themselves are almost nothing)
 for(const x of[-4.832,-2.33,2.880])cbox(x,1.98,.765,x>-3&&x<0?.056:.07,2.81,.12,M.mullion,world,1,.012);
 for(const x of[-.352,1.832])cbox(x,1.87,.775,.060,2.97,.13,M.mullion,world,1,.012);
 box(-.98,3.395,.765,7.79,.085,.14,M.mullion,world,.8);
 for(const[x,w]of[[-3.578,2.46],[-1.343,1.93],[2.354,.99]]){
  veil(panel(x,1.99,.783,w,2.77,glass));
  box(x,.612,.775,w,.035,.09,M.mullion,world,.4);box(x,2.935,.79,w,.022,.03,M.mullion,world,.3);
  box(x,.905,.795,w,.045,.012,toon(MATSU,.10),world,.02);box(x,.945,.795,w,.012,.012,toon(KOHAKU,.16),world,.02);
 }
 for(const z of[-1.515,-3.69])cbox(2.885,1.98,z,.11,2.81,z<-3?.07:.056,M.mullion,world,1,.012);
 box(2.89,3.395,-1.49,.13,.085,4.46,M.mullion,world,.8);
 for(const[z,d]of[[-2.602,2.13],[-.39,2.20]]){
  veil(panel(2.899,1.96,z,d,2.78,glass,Math.PI/2));
  box(2.895,.612,z,.09,.035,d,M.mullion,world,.4);box(2.908,2.935,z,.03,.022,d,M.mullion,world,.3);
  box(2.912,.905,z,.012,.045,d,toon(MATSU,.10),world,.02);box(2.912,.945,z,.012,.012,d,toon(KOHAKU,.16),world,.02);
 }

 // ------------------------------------------------------------------ sliding doors
 const doorLeft=new THREE.Group(),doorRight=new THREE.Group();world.add(doorLeft,doorRight);animated(doorLeft);animated(doorRight);
 const sticker=art(.40,.15,(c,W,H)=>{
  c.fillStyle='rgba(250,242,220,.94)';c.beginPath();c.roundRect(1,1,W-2,H-2,H*.48);c.fill();c.strokeStyle=MATSU;c.lineWidth=H*.045;c.beginPath();c.roundRect(H*.07,H*.07,W-H*.14,H-H*.14,H*.42);c.stroke();
  emblem(c,H*.52,H*.5,H*.30,KOHAKU,PAPER);text(c,'自動ドア',W*.645,H*.53,H*.385,MATSU,{track:.02});
 },{px:224,transparent:true,glow:.55});
 function door(group,x,lead){
  group.position.set(x,0,.907);
  veil(panel(0,1.84,0,1.02,2.78,glass,0,group));
  for(const dx of[-.505,.505])cbox(dx,1.838,0,.030,2.82,.046,M.mullion,group,1,.008);
  box(0,.475,0,.98,.10,.046,M.mullion,group,.8);box(0,3.222,0,.98,.05,.046,M.mullion,group,.8);box(0,2.935,0,.98,.022,.034,M.mullion,group,.4);
  box(0,.905,.014,.98,.045,.012,toon(MATSU,.10),group,.02);box(0,.945,.014,.98,.012,.012,toon(KOHAKU,.16),group,.02);
  cbox(lead*.43,1.60,.045,.022,.62,.03,M.pale,group,.7,.006);for(const y of[1.36,1.84])box(lead*.43,y,.026,.018,.018,.03,M.steel,group,.3);
  panel(0,1.43,.022,.40,.15,sticker,0,group,.02);
 }
 door(doorLeft,.20,1);door(doorRight,1.27,-1);
 box(.74,3.277,.905,4.10,.075,.115,M.frame,world,.8);cbox(.74,3.232,.982,.26,.055,.05,M.sumi,world,.6,.01);disc(.74,3.232,1.010,.012,.006,lightMaterial('#b8f0c8',1.2),world,10,.02);
 cbox(.74,.292,.835,2.12,.194,.26,M.stone,world,.8,.012);
 for(const z of[.885,.929])box(.74,.392,z,2.10,.008,.010,M.steel,world,.2);
 // Doormat: cut-pile, a woven edge, one word.
 cbox(.74,.222,1.24,1.86,.036,.60,toon('#1d3f3b'),world,.8,.012);
 groundPanel(.74,.2415,1.24,1.80,.54,art(1.80,.54,(c,W,H)=>{
  c.fillStyle='#24514a';c.fillRect(0,0,W,H);for(let i=0;i<H;i+=4){c.fillStyle=`rgba(8,24,30,${.16+.10*rand()})`;c.fillRect(0,i,W,2);}
  c.strokeStyle='#c9d3b0';c.lineWidth=H*.018;c.strokeRect(H*.085,H*.085,W-H*.17,H-H*.17);c.lineWidth=H*.008;c.strokeRect(H*.125,H*.125,W-H*.25,H-H*.25);
  text(c,'いらっしゃいませ',W/2,H*.52,H*.34,'#cdd0ab',{track:.10});
 },{px:533}),0,world,.05);

 // ------------------------------------------------------------------ fascia: one sheet of light folded round the corner
 const F=fillet([[-5.14,.66],[-5.14,1.06],[3.24,1.06],[3.24,-4.96]],.13),Fin=[[2.81,-4.96],[2.81,.66]];
 plate(F,-.012,Fin,3.42,4.19,M.frame,.6);
 ribbon(F,3.425,4.185,0,lit(PAPER),.02);
 band(F,.026,-.05,3.386,3.440,M.frame,.8);plate(F,.034,[[2.785,-4.96],[2.785,.635]],4.182,4.228,M.coping,1);
 ribbon(F,3.474,3.566,.004,lit(MATSU,1.0),.02);ribbon(F,3.590,3.622,.004,lit(WAKA,.95),.02);ribbon(F,3.638,3.650,.004,lit(KOHAKU,1.0),.02);
 for(const x of[-3.86,1.96])box(x,3.812,1.060,.010,.745,.010,toon('#8d8a70'),world,.10);for(const z of[-.42,-3.48])box(3.240,3.812,z,.010,.745,.010,toon('#8d8a70'),world,.10);
 // Wordmark: rounded gothic; the two dots of び are leaves catching the light.
 const mainSign=panel(-.95,3.914,1.0655,4.72,.50,art(4.72,.50,(c,W,H)=>{
  c.fillStyle=PAPER;c.fillRect(0,0,W,H);const z=H*.80,y=H*.525,pitch=z*1.03;emblem(c,H*.52,H*.5,H*.43,KOHAKU,PAPER);
  let x=H*1.16;[...'こもれひ'].forEach(ch=>{text(c,ch,x+z/2,y,z,MATSU,{fat:.045});if(ch==='ひ'){leaf(c,x+z*.885,y-z*.215,z*.29,z*.088,-1.60,WAKA);leaf(c,x+z*.995,y-z*.215,z*.29,z*.088,-1.14,KOHAKU);}x+=pitch;});
  x+=z*.34;[...'マート'].forEach(ch=>{text(c,ch,x+z*.44,y+z*.015,z*.90,MATSU,{fat:.045});x+=z*.93;});
 },{px:1024,glow:.94,surf:'shop_light'}),0,world,.02);
 panel(3.2455,3.914,-1.95,3.0,.50,art(3.0,.50,(c,W,H)=>{
  c.fillStyle=PAPER;c.fillRect(0,0,W,H);emblem(c,H*.52,H*.5,H*.42,KOHAKU,PAPER);text(c,'KOMOREBI',W*.590,H*.545,H*.80,MATSU,{track:.075,fat:.035});
 },{px:640,glow:.94,surf:'shop_light'}),Math.PI/2,world,.02);

 // ------------------------------------------------------------------ canopy: standing-seam copper, hinoki soffit, gutter
 const C=fillet([[-5.08,.85],[-5.08,1.63],[3.47,1.63],[3.47,-3.72]],.05,3),Cin=[[2.96,-3.72],[2.96,.85]];
 plate(C,-.058,Cin,3.343,3.384,M.patina,.8);plate(C,-.084,Cin,3.302,3.343,toon('#d3a870',.10,'shop_soffit'),.4);
 band(C,0,-.086,3.272,3.374,M.gutter,1);band(C,-.016,-.066,3.36,3.3765,M.sumi,.3);
 for(let i=0;i<20;i++)box(-4.86+i*.42,3.400,1.325,.018,.034,.49,M.patinaHi,world,.3);
 for(let i=0;i<11;i++)box(3.325,3.400,.76-i*.42,.17,.034,.018,M.patinaHi,world,.3);
 const downlight=lightMaterial('#ffdca0',1.55);
 for(let i=0;i<10;i++){cyl(-4.55+i*.8,3.299,1.30,.062,.012,M.pale,world,16,.3);cyl(-4.55+i*.8,3.295,1.30,.044,.012,downlight,world,14,.02);}
 for(let i=0;i<5;i++){cyl(3.18,3.299,.25-i*.9,.062,.012,M.pale,world,16,.3);cyl(3.18,3.295,.25-i*.9,.044,.012,downlight,world,14,.02);}
 // Downpipes swan-neck back from the gutter to the corners and are strapped to the wall.
 function strap(x,y,z,w=.115,d=.09){box(x,y,z,w,.026,d,M.steel,world,.5);}
 {const x=-4.985;cbox(x,3.235,1.585,.13,.085,.11,M.gutter,world,.8,.012);pipe([[x,3.21,1.585],[x,3.06,1.585],[x,2.84,.90],[x,.40,.90],[x,.235,1.03]],.035,M.steel,world,.09,.8);for(const y of[2.55,1.62,.72])strap(x,y,.885);}
 {const z=-3.83;cbox(3.40,3.235,-3.63,.11,.085,.13,M.gutter,world,.8,.012);pipe([[3.40,3.21,-3.63],[3.40,3.07,-3.63],[3.005,2.84,z],[3.005,.40,z],[3.13,.235,z]],.035,M.steel,world,.09,.8);for(const y of[2.55,1.62,.72])strap(2.99,y,z,.09,.11);}

 // ------------------------------------------------------------------ roof (dissolves from above)
 const roofMat=toon('#48697c',0,'shop_roof'),slab=toon('#5d7681',0,'concrete');
 box(-.995,3.811,-2.06,7.57,.038,5.44,toon('#efe4c8',0,'shop_ceil'),roofGroup,R+.02);
 box(-1.115,3.925,-2.19,7.85,.185,5.70,slab,roofGroup,R+.8);box(-1.06,4.022,-2.13,7.74,.018,5.58,roofMat,roofGroup,R+.3);
 box(-1.115,4.10875,-4.98,7.85,.1825,.12,slab,roofGroup,R+.6);box(-4.98,4.10875,-2.13,.12,.1825,5.58,slab,roofGroup,R+.6);
 box(-1.115,4.212,-4.98,7.91,.032,.19,M.coping,roofGroup,R+1);box(-4.98,4.212,-2.1125,.19,.032,5.545,M.coping,roofGroup,R+1);
 box(-1.115,3.848,-5.046,7.87,.028,.014,M.ink,roofGroup,R+.3);box(-5.046,3.848,-2.19,.014,.028,5.72,M.ink,roofGroup,R+.3);
 // Condensers, with fans that turn.
 const fans=[];
 function aircon(x,y,z,parent=world,rotation=0,ro=0,tone='#c3c6b6'){
  const g=new THREE.Group();g.position.set(x,y,z);g.rotation.y=rotation;parent.add(g);const b=toon(tone,0,'metal');
  cbox(0,0,0,1.06,.74,.40,b,g,ro+1,.028);box(0,.378,0,1.09,.022,.43,M.pale,g,ro+.6);
  disc(-.20,-.005,.196,.292,.018,M.sumi,g,28,ro+.6);
  const fan=new THREE.Group();fan.position.set(-.20,-.005,.216);g.add(fan);animated(fan,{roof:ro>0});fans.push(fan);
  for(let i=0;i<3;i++){const p=prism([[.02,-.045],[.13,-.10],[.235,-.07],[.262,.02],[.16,.055],[.04,.045]],.006,toon('#5a7683'),0,0,0,fan,ro+.3);p.rotation.z=i*Math.PI*2/3;}
  disc(0,0,.008,.05,.022,M.steel,fan,14,ro+.3);
  for(const r of[.287,.215,.140,.066])mesh(new THREE.TorusGeometry(r,r>.25?.013:.0055,5,32),r>.25?M.pale:M.steel,-.20,-.005,.234,g,ro+(r>.25?.6:.15));
  for(let i=0;i<8;i++){const a=i*Math.PI/4+.2;rod([-.20+Math.cos(a)*.05,-.005+Math.sin(a)*.05,.236],[-.20+Math.cos(a)*.285,-.005+Math.sin(a)*.285,.236],.0045,M.steel,g,ro+.12);}
  for(let i=0;i<9;i++)box(.335,-.21+i*.052,.204,.26,.012,.014,M.steel,g,ro+.2);
  box(-.08,.0,-.2005,.82,.58,.006,M.frame,g,ro+.4);for(let i=0;i<7;i++)box(-.08,-.24+i*.08,-.207,.82,.010,.010,M.pale,g,ro+.15);for(let i=0;i<4;i++)box(-.44+i*.24,0,-.207,.010,.58,.012,M.pale,g,ro+.15);
  box(.543,-.12,-.02,.03,.24,.22,M.pale,g,ro+.5);for(const dx of[-.40,.40])box(dx,-.405,0,.10,.075,.44,M.frame,g,ro+.6);
  return g;
 }
 const RT=4.031;
 for(const x of[-3.42,-2.10]){aircon(x,RT+.56,-3.62,roofGroup,0,R);for(const dz of[-.17,.17])cbox(x,RT+.058,-3.62+dz,1.22,.115,.10,toon('#3a5260',0,'concrete'),roofGroup,R+.6,.012);}
 // Lagged pipes and one cable, on sleepers, into a hooded pocket.
 const lag=toon('#b9bba9'),cable=toon('#14222f');
 for(const[x,o]of[[-1.555,0],[-2.875,.06]])pipe([[x,RT+.42,-3.62],[x+.10+o,RT+.42,-3.62],[x+.10+o,RT+.09,-3.62],[x+.10+o,RT+.09,-4.28-o],[-.62,RT+.09,-4.28-o],[-.62,RT+.09,-4.28-o]].slice(0,5),.032,lag,roofGroup,.06,R+.5);
 pipe([[-1.555,RT+.30,-3.70],[-1.38,RT+.30,-3.70],[-1.38,RT+.05,-3.70],[-1.38,RT+.05,-4.20],[-.60,RT+.05,-4.20]],.013,cable,roofGroup,.05,R+.2);
 for(const x of[-2.35,-1.75,-1.12])box(x,RT+.026,-4.29,.07,.052,.30,toon('#4b4038',0,'wood'),roofGroup,R+.4);
 cbox(-.50,RT+.15,-4.28,.34,.30,.36,M.pale,roofGroup,R+.8,.02);box(-.50,RT+.315,-4.28,.42,.028,.44,M.coping,roofGroup,R+.7);
 // Spun-steel exhaust cowl.
 cbox(.66,RT+.07,-3.55,.54,.14,.54,toon('#546d79',0,'concrete'),roofGroup,R+.7,.015);
 lathe([[0,.10],[.165,.10],[.165,.42],[.15,.42]],.66,RT,-3.55,M.steel,roofGroup,22,R+.7);
 lathe([[.0,.40],[.30,.40],[.315,.43],[.30,.47],[.20,.56],[.06,.605],[0,.61]],.66,RT,-3.55,M.pale,roofGroup,26,R+.9);
 lathe([[.21,.24],[.222,.26],[.222,.30],[.21,.32],[.166,.32],[.166,.24]],.66,RT,-3.55,M.steel,roofGroup,22,R+.4);
 // Hatch, and stepping pads across the wet, laid like tobi-ishi.
 cbox(1.86,RT+.075,-1.42,.84,.15,.84,toon('#546d79',0,'concrete'),roofGroup,R+.8,.015);cbox(1.86,RT+.185,-1.42,.92,.07,.92,M.pale,roofGroup,R+1,.022);
 for(const dz of[-.26,.26])box(2.30,RT+.215,-1.42+dz,.10,.045,.09,M.steel,roofGroup,R+.5);
 pipe([[1.56,RT+.21,-1.55],[1.56,RT+.27,-1.55],[1.56,RT+.27,-1.29],[1.56,RT+.21,-1.29]],.012,M.frame,roofGroup,.03,R+.4);
 for(const[x,z,r]of[[1.10,-1.50,.05],[.42,-1.82,-.10],[-.27,-1.92,.07],[-.90,-2.30,-.06],[-1.52,-2.62,.10],[-2.20,-2.74,-.04]])cbox(x,RT+.016,z,.44,.034,.44,toon('#6f858c',0,'concrete'),roofGroup,R+.6,.012).rotation.y=r;
 // Drain: domed strainer in its own pool.
 cyl(-4.25,RT+.008,-.25,.15,.018,M.steel,roofGroup,20,R+.6);lathe([[.085,.0],[.085,.05],[.06,.095],[0,.115]],-4.25,RT+.01,-.25,M.frame,roofGroup,12,R+.6);

 // ------------------------------------------------------------------ rear: a lamp, a door, an old enamel sign
 const DX=-.06;
 cbox(DX,.292,.27,1.22,.196,.52,M.stone,rear,1,.015);cbox(DX,.225,.60,1.22,.06,.20,M.stone,rear,.7,.012);
 box(DX,1.448,.030,1.04,2.13,.06,M.frame,rear,1);cbox(DX,1.432,.062,.90,2.05,.05,toon('#49796f',0,'metal'),rear,.9,.012);
 box(DX,.55,.090,.80,.22,.008,M.steel,rear,.4);cbox(DX,2.02,.086,.30,.52,.02,M.frame,rear,.6,.006);
 box(DX,2.02,.097,.24,.46,.006,lightMaterial('#ffc983',.80),rear,.2);for(const y of[1.90,2.02,2.14])box(DX,y,.102,.24,.008,.006,M.frame,rear,.1);box(DX,2.02,.102,.008,.46,.006,M.frame,rear,.1);
 disc(DX-.34,1.37,.092,.032,.012,M.pale,rear,14,.4);rod([DX-.34,1.37,.10],[DX-.34,1.37,.135],.010,M.pale,rear,.3);rod([DX-.34,1.37,.135],[DX-.22,1.37,.135],.012,M.pale,rear,.5);
 panel(DX,1.66,.090,.30,.082,art(.30,.082,(c,W,H)=>{c.fillStyle='#e9dfc2';c.fillRect(0,0,W,H);text(c,'通用口',W/2,H*.53,H*.62,'#27414c',{track:.35});},{px:128}),0,rear,.2);
 // Little copper awning.
 const hood=prism([[0,.10],[0,.055],[.66,-.075],[.66,-.045]],1.34,toon('#3b5560',0,'metal'),DX,2.70,.0,rear,1);hood.rotation.y=-Math.PI/2;
 for(const dx of[-.56,.56])rod([DX+dx,2.42,.01],[DX+dx,2.655,.50],.012,M.frame,rear,.5);
 // Enamel lamp on a goose-neck; its light is a real, small one.
 const LX=-.99;disc(LX,2.86,.015,.055,.03,M.frame,rear,16,.6);pipe([[LX,2.86,.02],[LX,2.98,.14],[LX,2.98,.34],[LX,2.80,.40]],.014,M.frame,rear,.09,.6);
 lathe([[0,.050],[.030,.045],[.155,-.045],[.170,-.050],[.165,-.035],[.045,.055],[.032,.10],[0,.10]],LX,2.74,.40,toon('#3b5560'),rear,24,.9);
 lathe([[0,.045],[.030,.040],[.150,-.044]],LX,2.738,.40,lightMaterial('#ffcf8a',.85),rear,24,.02);mesh(new THREE.SphereGeometry(.040,14,10),lightMaterial('#ffe2ac',1.95),LX,2.715,.40,rear,.02);
 const rearLamp=new THREE.PointLight('#ffb765',2.5,4.8,1.35);const rearPool=new THREE.SpotLight('#ffb765',7,7.5,1.22,.85,1.0);rearPool.position.set(-LX,2.80,-5.60);rearPool.target.position.set(-LX-.3,0,-6.05);world.add(rearPool,rearPool.target);rearLamp.position.set(-LX,2.50,-5.50);world.add(rearLamp);
 // Conduit from the lamp round the corner to the meters.
 pipe([[LX,2.90,.03],[LX,3.34,.03],[4.97,3.34,.03]],.013,M.steel,rear,.05,.4);for(let i=0;i<6;i++)box(-.45+i*.95,3.34,.03,.035,.05,.03,M.steel,rear,.3);

 const enamelWear=(c,W,H,n=9)=>{
  for(let i=0;i<n;i++){const e=Math.floor(rand()*4),x=e===0?rand()*W:e===1?W:e===2?rand()*W:0,y=e===0?0:e===1?rand()*H:e===2?H:rand()*H,r=W*range(.03,.13);const g=c.createRadialGradient(x,y,0,x,y,r*1.7);g.addColorStop(0,'rgba(96,52,30,.92)');g.addColorStop(.45,'rgba(120,68,38,.55)');g.addColorStop(1,'rgba(130,80,44,0)');c.fillStyle=g;c.fillRect(0,0,W,H);
   c.fillStyle='rgba(36,26,26,.85)';c.beginPath();for(let j=0;j<8;j++){const a=j*Math.PI/4,q=r*range(.28,.62);c.lineTo(x+Math.cos(a)*q,y+Math.sin(a)*q);}c.fill();}
  for(const[x,y]of[[.07,.045],[.93,.045],[.07,.955],[.93,.955]]){const g=c.createLinearGradient(0,y*H,0,y*H+H*.16);g.addColorStop(0,'rgba(112,60,32,.6)');g.addColorStop(1,'rgba(112,60,32,0)');c.fillStyle=g;c.fillRect(x*W-W*.014,y*H,W*.028,H*.16);}
 };
 // 珈琲 — deep indigo enamel, a cup and one curl of steam.
 function curl(c,x,y,s,color,w){c.strokeStyle=color;c.lineWidth=w;c.lineCap='round';c.beginPath();c.moveTo(x,y);c.bezierCurveTo(x-s*.62,y-s*.42,x+s*.50,y-s*.72,x+s*.02,y-s*1.12);c.bezierCurveTo(x-s*.40,y-s*1.48,x+s*.34,y-s*1.86,x+s*.46,y-s*1.44);c.bezierCurveTo(x+s*.50,y-s*1.20,x+s*.18,y-s*1.18,x+s*.20,y-s*1.38);c.stroke();}
 function cup(c,x,y,s,color,inside){c.fillStyle=color;c.beginPath();c.moveTo(x-s,y);c.bezierCurveTo(x-s*.96,y+s*.86,x-s*.5,y+s*1.06,x,y+s*1.06);c.bezierCurveTo(x+s*.5,y+s*1.06,x+s*.96,y+s*.86,x+s,y);c.fill();c.strokeStyle=color;c.lineWidth=s*.16;c.beginPath();c.arc(x+s*1.02,y+s*.38,s*.34,-1.5,1.9);c.stroke();c.beginPath();c.ellipse(x,y+s*1.24,s*1.34,s*.15,0,0,7);c.fill();c.fillStyle=inside;c.beginPath();c.ellipse(x,y+s*.02,s*.86,s*.15,0,0,7);c.fill();}
 const EN=[-1.76,2.27];cbox(EN[0],EN[1],.030,.98,1.60,.026,M.ink,rear,1,.01);
 panel(EN[0],EN[1],.0445,.96,1.58,art(.96,1.58,(c,W,H)=>{
  wash(c,W,H,[[0,'#17375a'],[.55,'#1f4a70'],[1,'#2a5f80']]);c.strokeStyle='#e8dcba';c.lineWidth=W*.018;c.strokeRect(W*.055,W*.055,W*.89,H-W*.11);c.lineWidth=W*.006;c.strokeRect(W*.085,W*.085,W*.83,H-W*.17);
  c.fillStyle='#d89a45';c.beginPath();c.arc(W*.5,H*.205,W*.235,0,7);c.fill();cup(c,W*.485,H*.225,W*.110,'#f1e6c8','#5a3526');curl(c,W*.485,H*.215,W*.112,'#f1e6c8',W*.024);
  text(c,'珈琲',W*.5,H*.362,W*.40,'#f1e6c8',{face:MINCHO,weight:900,vertical:true,track:.02});
  c.fillStyle='#d89a45';c.fillRect(W*.16,H*.882,W*.68,H*.0035);text(c,'こもれび',W*.5,H*.914,W*.082,'#d89a45',{track:.45});woodgrain(c,W,H,.05,30);enamelWear(c,W,H,10);
 },{px:336,glow:.07}),0,rear,.05);
 for(const dx of[-.415,.415])for(const dy of[-.715,.715])disc(EN[0]+dx,EN[1]+dy,.049,.016,.012,toon('#8c6a4c'),rear,8,.3);
 // Louvre and its long tear-stain.
 const LV=1.28;box(LV,2.05,.02,.94,.78,.06,M.frame,rear,1);box(LV,2.05,.055,.84,.68,.01,M.sumi,rear,.2);for(let i=0;i<8;i++){const b=box(LV,1.765+i*.082,.070,.84,.012,.075,M.steel,rear,.5);b.rotation.x=.62;}cbox(LV,2.455,.075,1.00,.03,.15,M.pale,rear,.6,.008);
 const tear=art(.9,.62,(c,W,H)=>{for(let i=0;i<46;i++){const x=rand()*W,l=H*range(.15,1)*(1-Math.abs(x/W-.5)*.7),w=range(.8,3.2);const g=c.createLinearGradient(0,0,0,l);g.addColorStop(0,`rgba(18,30,44,${range(.14,.42)})`);g.addColorStop(1,'rgba(18,30,44,0)');c.fillStyle=g;c.fillRect(x,0,w,l);}},{px:154,transparent:true});
 panel(LV,1.35,.006,.86,.60,tear,0,rear,.02);panel(EN[0],1.355,.006,.9,.22,tear,0,rear,.02);
 // Propane pair and the water heater they feed.
 const GX=2.62;cbox(GX,.222,.24,.98,.05,.46,M.stone,rear,.7,.012);
 for(const[dx,tone]of[[-.225,'#8f9f9f'],[.225,'#9aa79f']]){
  lathe([[0,0],[.165,0],[.165,.05],[.15,.06],[.178,.10],[.178,.82],[.165,.90],[.115,.965],[.05,.985],[0,.985]],GX+dx,.247,.24,toon(tone,0,'metal'),rear,22,1);
  lathe([[.085,.97],[.098,.97],[.098,1.09],[.085,1.09],[.085,.97]],GX+dx,.247,.24,toon(tone,0,'metal'),rear,18,.6);cyl(GX+dx,1.27,.24,.026,.10,toon('#a98444'),rear,10,.4);
  const b=mesh(new THREE.CylinderGeometry(.1795,.1795,.10,22,1,true),toon('#a9b9b0'),GX+dx,.86,.24,rear,.3);b.castShadow=false;
 }
 for(const s of[-1,1]){pipe([[GX+s*.46,.90,.0],[GX+s*.46,.90,.30],[GX+s*.40,.88,.445],[GX,.88,.445]],.008,M.steel,rear,.14,.4);disc(GX+s*.46,.90,.012,.022,.02,M.steel,rear,10,.3);}
 cbox(GX,1.52,.07,.18,.12,.10,M.steel,rear,.7,.015);for(const dx of[-.225,.225])pipe([[GX+dx,1.31,.24],[GX+dx,1.52,.24],[GX+dx,1.52,.08],[GX,1.52,.08]],.011,toon('#b0884a'),rear,.06,.4);
 cbox(GX+.02,2.42,.13,.46,.70,.24,toon('#c6c7b6',0,'metal'),rear,1,.02);box(GX+.02,2.60,.254,.30,.14,.012,M.frame,rear,.5);for(let i=0;i<4;i++)box(GX+.02,2.555+i*.032,.262,.28,.008,.008,M.pale,rear,.2);
 for(const[dx,y0]of[[-.10,.20],[.02,1.58],[.13,.20]])pipe([[GX+dx,2.08,.09],[GX+dx,y0,dx===.02?.07:.035].map((v,i)=>i===2?.09:v)],.015,dx===.02?toon('#b0884a'):lag,rear,.05,.5);
 panel(GX-.44,1.62,.006,.20,.30,art(.2,.3,(c,W,H)=>{c.fillStyle='#efe5cb';c.fillRect(0,0,W,H);c.strokeStyle='#b8432c';c.lineWidth=W*.05;c.strokeRect(W*.06,W*.06,W*.88,H-W*.12);text(c,'火気',W*.5,H*.29,W*.36,'#b8432c');text(c,'厳禁',W*.5,H*.69,W*.36,'#b8432c');},{px:106}),0,rear,.4);
 // Rear downpipe from its rainwater head.
 cbox(4.70,3.66,.10,.20,.20,.16,M.steel,rear,1,.02);pipe([[4.70,3.57,.09],[4.70,.42,.09],[4.70,.24,.22]],.040,M.steel,rear,.08,.8);for(const y of[3.1,2.1,1.35,.62])box(4.70,y,.06,.12,.026,.12,M.steel,rear,.5);

 // ------------------------------------------------------------------ left wall: meters fed from the service drop, risers, a ghost of an old painted advert
 cbox(.83,3.76,.205,.15,.27,.018,M.steel,left,.7,.008);pipe([[.60,3.52,.04],[-3.88,3.52,.04],[-3.88,2.47,.05]],.017,M.steel,left,.08,.5);pipe([[-4.97,3.34,.03],[-4.11,3.34,.03],[-4.11,2.47,.05]],.013,M.steel,left,.06,.4);for(let i=0;i<5;i++)box(.1-i*.95,3.52,.035,.035,.055,.04,M.steel,left,.3);
 cbox(-4.00,2.08,.022,.66,.78,.04,toon('#7d8a86',0,'wood'),left,.9,.01);
 for(const dx of[-.155,.155]){cbox(-4.00+dx,2.14,.09,.22,.40,.10,toon('#a7b0a6'),left,.8,.015);disc(-4.00+dx,2.21,.150,.082,.024,toon('#cfd6c6',.05),left,20,.5);disc(-4.00+dx,2.21,.165,.064,.012,M.ink,left,18,.3);box(-4.00+dx,2.225,.172,.075,.022,.004,M.washi,left,.1);box(-4.00+dx,2.03,.142,.12,.05,.004,M.washi,left,.2);}
 pipe([[-4.00,1.70,.05],[-4.00,.24,.05]],.017,M.steel,left,.06,.5);for(const y of[1.4,.7])box(-4.00,y,.045,.07,.024,.05,M.steel,left,.3);
 for(const[dz,r,m,top]of[[-4.62,.026,lag,1.42],[-4.52,.020,toon('#b0884a'),1.20]]){pipe([[dz,.20,.07],[dz,top,.07],[dz,top,-.02]],r,m,left,.06,.6);for(const y of[.55,1.0])box(dz,y,.05,.08,.022,.08,M.steel,left,.3);}
 {const v=mesh(new THREE.TorusGeometry(.045,.009,6,16),toon('#b8432c'),-4.62,.86,.125,left,.4);v.castShadow=false;rod([-4.62,.86,.07],[-4.62,.86,.125],.010,M.pale,left,.3);}
 panel(-2.93,2.36,.004,1.40,1.40,art(1.40,1.40,(c,W,H)=>{
  c.globalAlpha=.80;emblem(c,W*.5,H*.34,W*.30,'#b9824a','#b7b9a9');text(c,'こもれび',W*.5,H*.765,W*.185,'#2a5560',{track:.10,fat:.03});text(c,'マート',W*.5,H*.925,W*.105,'#2a5560',{track:.42,fat:.03});
  c.globalAlpha=1;c.globalCompositeOperation='destination-out';for(let i=0;i<240;i++){const x=rand()*W,y=rand()*H,l=H*range(.02,.30);c.fillStyle=`rgba(0,0,0,${range(.08,.50)})`;c.fillRect(x,y,range(.6,2.4),l);}
  for(let i=0;i<60;i++){c.fillStyle=`rgba(0,0,0,${range(.2,.8)})`;c.beginPath();c.ellipse(rand()*W,rand()*H,range(1,W*.028),range(1,W*.012),rand()*3,0,7);c.fill();}
 },{px:336,transparent:true}),0,left,.02);

 // ------------------------------------------------------------------ right wall: umbrellas for sale, and the condenser below
 aircon(3.50,.655,-4.13,world,Math.PI/2,0,'#c9c9b6');
 cbox(4.30,2.30,.024,.46,1.42,.024,M.ink,right,1,.01);
 panel(4.30,2.30,.0375,.44,1.40,art(.44,1.40,(c,W,H)=>{
  wash(c,W,H,[[0,'#d9c79c'],[.3,'#ece0c0'],[1,'#dccaa0']]);c.strokeStyle='#27506a';c.lineWidth=W*.035;c.strokeRect(W*.07,W*.07,W*.86,H-W*.14);
  janome(c,W*.5,W*.515,W*.315,'#a8432f','#efe3c4');text(c,'傘あります',W*.5,H*.292,W*.410,'#1d3f58',{face:MINCHO,weight:900,vertical:true,track:.05});woodgrain(c,W,H,.05,24);enamelWear(c,W,H,7);
 },{px:336,glow:.08}),0,right,.05);
 for(const dy of[-.655,.655])for(const dx of[-.185,.185])disc(4.30+dx,2.30+dy,.042,.013,.012,toon('#8c6a4c'),right,8,.3);
 pipe([[4.62,.95,.42],[4.62,1.36,.42],[4.62,1.36,.05],[4.62,1.36,-.02]].slice(0,3),.034,lag,right,.08,.6);cbox(4.62,1.36,.03,.16,.16,.06,M.pale,right,.6,.015);

 // A bull's-eye umbrella from above: rings, ribs and a cap.
 function janome(c,x,y,r,red,pale){
  const ring=(q,f)=>{c.fillStyle=f;c.beginPath();for(let i=0;i<=16;i++){const a=i*Math.PI/8,b=a-Math.PI/16;c[i?'quadraticCurveTo':'moveTo'](...(i?[x+Math.cos(b)*q*.985,y+Math.sin(b)*q*.985]:[x+q,y]),...(i?[x+Math.cos(a)*q,y+Math.sin(a)*q]:[]));}c.fill();};
  ring(r,red);ring(r*.74,pale);ring(r*.44,red);c.strokeStyle='rgba(30,24,34,.45)';c.lineWidth=Math.max(.7,r*.014);for(let i=0;i<16;i++){const a=i*Math.PI/8;c.beginPath();c.moveTo(x+Math.cos(a)*r*.10,y+Math.sin(a)*r*.10);c.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r);c.stroke();}
  c.fillStyle='#1c2836';c.beginPath();c.arc(x,y,r*.085,0,7);c.fill();
 }

 // ------------------------------------------------------------------ small prints in the window
 function sheet(x,y,z,w,h,draw,{rot=0,glow=.5,px=336,parent=world}={}){
  const m=art(w,h,(c,W,H)=>{draw(c,W,H);woodgrain(c,W,H,.09,34);c.strokeStyle='rgba(24,34,52,.75)';c.lineWidth=W*.010;c.strokeRect(W*.035,W*.035,W*.93,H-W*.07);},{px,glow});
  return panel(x,y,z,w,h,m,rot,parent,.4);
 }
 const seal=(c,x,y,s)=>{c.fillStyle='#b8432c';c.beginPath();c.roundRect(x-s/2,y-s/2,s,s,s*.16);c.fill();leaf(c,x-s*.30,y+s*.28,s*.76,s*.20,-.8,'#f6ead0');};
 sheet(-4.47,2.12,.800,.50,.72,(c,W,H)=>{ // 秋の新作
  wash(c,W,H,[[0,'#dd9440'],[.30,'#f0d5a0'],[1,'#f7ecd2']]);const x=W*.60,y=H*.735,r=W*.40;
  c.fillStyle='#d4622c';c.beginPath();c.moveTo(x-r,y);c.bezierCurveTo(x-r*1.04,y-r*.78,x-r*.42,y-r*.92,x,y-r*.78);c.bezierCurveTo(x+r*.42,y-r*.92,x+r*1.04,y-r*.78,x+r,y);c.bezierCurveTo(x+r*.98,y+r*.68,x+r*.44,y+r*.90,x,y+r*.86);c.bezierCurveTo(x-r*.44,y+r*.90,x-r*.98,y+r*.68,x-r,y);c.save();c.fill();c.clip();
  const g=c.createRadialGradient(x-r*.35,y-r*.30,r*.1,x,y,r*1.15);g.addColorStop(0,'rgba(250,186,96,.75)');g.addColorStop(.5,'rgba(232,130,52,.25)');g.addColorStop(1,'rgba(150,44,26,.55)');c.fillStyle=g;c.fillRect(0,0,W,H);c.restore();
  for(const[a,l]of[[-2.75,.62],[-.38,.62],[2.35,.50],[.80,.50]])leaf(c,x,y-r*.74,r*l,r*.20,a,'#2c5f52','rgba(20,40,40,.6)');c.strokeStyle='#4a3327';c.lineWidth=r*.09;c.lineCap='round';c.beginPath();c.moveTo(x,y-r*.76);c.quadraticCurveTo(x+r*.05,y-r*1.0,x+r*.22,y-r*1.10);c.stroke();
  text(c,'秋の新作',W*.185,H*.085,W*.178,'#22303f',{face:MINCHO,weight:900,vertical:true,track:.06});text(c,'柿と栗のタルト',W*.355,H*.095,W*.064,'#6b3a28',{face:MINCHO,weight:700,vertical:true,track:.12});seal(c,W*.86,H*.115,W*.10);
 });
 sheet(-3.90,2.12,.800,.50,.72,(c,W,H)=>{ // おむすび
  wash(c,W,H,[[0,'#1d4568'],[.42,'#4c87a0'],[1,'#a3c4c0']]);c.lineCap='butt';for(let i=0;i<54;i++){const x=rand()*W*1.2,y=rand()*H,l=H*range(.05,.20);c.strokeStyle=rand()>.4?'rgba(238,240,226,.42)':'rgba(16,40,72,.40)';c.lineWidth=W*.006;c.beginPath();c.moveTo(x,y);c.lineTo(x-l*.16,y+l);c.stroke();}
  const x=W*.45,y=H*.71,r=W*.36;c.beginPath();c.moveTo(x-r*.26,y-r*.86);c.quadraticCurveTo(x,y-r*1.16,x+r*.26,y-r*.86);c.lineTo(x+r*.96,y+r*.36);c.quadraticCurveTo(x+r*1.12,y+r*.78,x+r*.66,y+r*.80);c.lineTo(x-r*.66,y+r*.80);c.quadraticCurveTo(x-r*1.12,y+r*.78,x-r*.96,y+r*.36);c.closePath();c.fillStyle='#fbf4e2';c.fill();c.strokeStyle='rgba(28,48,70,.8)';c.lineWidth=W*.009;c.stroke();
  c.fillStyle='rgba(120,150,160,.35)';for(let i=0;i<26;i++){const a=rand()*6.28,q=Math.sqrt(rand())*r*.55;c.save();c.translate(x+Math.cos(a)*q,y-r*.12+Math.sin(a)*q*.8);c.rotate(rand()*3);c.beginPath();c.ellipse(0,0,W*.013,W*.005,0,0,7);c.fill();c.restore();}
  c.fillStyle='#17242f';c.beginPath();c.moveTo(x-r*.34,y+r*.10);c.lineTo(x+r*.34,y+r*.10);c.lineTo(x+r*.36,y+r*.86);c.lineTo(x-r*.36,y+r*.86);c.fill();
  text(c,'おむすび',W*.835,H*.075,W*.185,'#fbf4e2',{face:MINCHO,weight:900,vertical:true,track:.03});text(c,'新米、炊きたて。',W*.12,H*.08,W*.062,'#fbf4e2',{face:MINCHO,weight:700,vertical:true,track:.12});seal(c,W*.12,H*.515,W*.085);
 });
 sheet(2.914,2.05,-3.16,.60,.86,(c,W,H)=>{ // 挽きたて珈琲
  wash(c,W,H,[[0,'#35231f'],[.55,'#6b4632'],[1,'#c98a45']]);const x=W*.40,y=H*.735,s=W*.215;for(const[d,w,a]of[[0,.030,1],[.07,.012,.7],[-.07,.012,.7]]){c.globalAlpha=a;curl(c,x+W*d,y-s*.10,W*.235,'#f4e7c6',W*w);}c.globalAlpha=1;cup(c,x,y,s,'#f6ecd2','#3a221c');
  text(c,'挽きたて珈琲',W*.84,H*.075,W*.150,'#f6ecd2',{face:MINCHO,weight:900,vertical:true,track:.05});text(c,'一杯 百二十円',W*.655,H*.085,W*.056,'#f0b866',{face:MINCHO,weight:700,vertical:true,track:.14});seal(c,W*.84,H*.80,W*.10);
 },{rot:Math.PI/2});
 // A-frame on the pavement: 雨の日は珈琲十円引き.
 {const g=new THREE.Group();g.position.set(-2.06,.203,1.23);g.rotation.y=.10;world.add(g);const wood=toon('#8a6446',0,'wood'),tilt=.20;
  for(const s of[1,-1]){const b=new THREE.Group();b.position.set(0,.0,s*.215);b.rotation.x=-s*tilt;g.add(b);
   for(const dx of[-.265,.265])cbox(dx,.50,0,.042,1.0,.034,wood,b,.9,.006);box(0,.955,0,.50,.05,.030,wood,b,.6);box(0,.155,0,.50,.05,.030,wood,b,.6);box(0,.555,-s*.002,.50,.77,.016,M.ink,b,.5);
   if(s>0)sheet(0,.555,.0105,.485,.75,(c,W,H)=>{wash(c,W,H,[[0,'#14294a'],[.5,'#234a72'],[1,'#4f86a0']]);for(let i=0;i<40;i++){const x=rand()*W*1.2,y=rand()*H,l=H*range(.05,.18);c.strokeStyle='rgba(222,234,230,.34)';c.lineWidth=W*.006;c.beginPath();c.moveTo(x,y);c.lineTo(x-l*.16,y+l);c.stroke();}
    janome(c,W*.38,H*.70,W*.40,'#c0492f','#f3e6cb');text(c,'雨の日は',W*.835,H*.075,W*.150,'#f8eed4',{face:MINCHO,weight:900,vertical:true,track:.08});text(c,'珈琲十円引き',W*.60,H*.075,W*.088,'#ffcf87',{face:MINCHO,weight:900,vertical:true,track:.06});},{glow:.38,parent:b});
  }
  cbox(0,.985,0,.60,.045,.09,wood,g,.9,.01);}

 // ------------------------------------------------------------------ paper rain-charms: てるてる坊主
 const charms=[];const gauze=toon('#fbf5e6',.10);
 [[-3.40,.56,1],[-3.12,.75,.84],[-2.86,.52,.93]].forEach(([x,len,s],i)=>{
  const g=new THREE.Group();g.position.set(x,3.35,.60);world.add(g);animated(g);charms.push(g);rod([0,0,0],[0,-len,0],.0035,M.washi,g,.02);
  const b=new THREE.Group();b.position.y=-len;b.scale.setScalar(s);b.rotation.y=[.10,-.16,.22][i];g.add(b);
  const head=mesh(new THREE.SphereGeometry(.092,22,16),gauze,0,-.085,0,b,.9);head.scale.y=.96;
  const pts=[[.030,-.150],[.052,-.185],[.082,-.245],[.112,-.315],[.122,-.345]],sk=new THREE.LatheGeometry(pts.map(p=>new THREE.Vector2(...p)).reverse(),32),P=sk.attributes.position;
  for(let j=0;j<P.count;j++){const X=P.getX(j),Y=P.getY(j),Z=P.getZ(j),r=Math.hypot(X,Z),a=Math.atan2(Z,X),q=THREE.MathUtils.smoothstep(-Y,.17,.345),f=1+.13*q*Math.cos(a*6+i);P.setXYZ(j,X*f,Y-.016*q*Math.cos(a*6+i),Z*f);}sk.computeVertexNormals();
  mesh(sk,gauze,0,0,0,b,.9);const under=cyl(0,-.318,0,.106,.004,toon('#d9cba8'),b,18,.02);under.castShadow=false;
  mesh(new THREE.TorusGeometry(.036,.010,6,18),toon('#c0492f',.10),0,-.158,0,b,.4).rotation.x=Math.PI/2;
  for(const dx of[-.030,.030]){const e=mesh(new THREE.SphereGeometry(.0105,8,6),M.sumi,dx,-.078,.0865,b,.02);e.scale.z=.35;}
  const m=mesh(new THREE.TorusGeometry(.022,.0036,5,10,Math.PI*.72),M.sumi,0,-.098,.0868,b,.02);m.rotation.z=Math.PI+Math.PI*.14;
 });

 // ------------------------------------------------------------------ recycling station
 const icons=[(c,W,H)=>{c.beginPath();c.roundRect(W*.34,H*.16,W*.32,H*.56,W*.06);c.fill();c.clearRect(W*.34,H*.27,W*.32,H*.025);c.clearRect(W*.34,H*.60,W*.32,H*.025);},
  (c,W,H)=>{c.beginPath();c.roundRect(W*.44,H*.10,W*.12,H*.10,2);c.fill();c.beginPath();c.moveTo(W*.44,H*.22);c.lineTo(W*.56,H*.22);c.quadraticCurveTo(W*.67,H*.30,W*.67,H*.40);c.lineTo(W*.67,H*.72);c.lineTo(W*.33,H*.72);c.lineTo(W*.33,H*.40);c.quadraticCurveTo(W*.33,H*.30,W*.44,H*.22);c.fill();c.clearRect(W*.33,H*.44,W*.34,H*.13);},
  (c,W,H)=>{c.beginPath();c.moveTo(W*.32,H*.14);c.lineTo(W*.57,H*.14);c.lineTo(W*.68,H*.25);c.lineTo(W*.68,H*.72);c.lineTo(W*.32,H*.72);c.fill();for(const y of[.36,.46,.56])c.clearRect(W*.40,H*y,W*.20,H*.028);}];
 [['かん・びん',KOHAKU],['ペットボトル',WAKA],['紙',INK.aiPale]].forEach(([name,tone],i)=>{
  const g=new THREE.Group();g.position.set(-3.86+i*.455,.203,1.14);world.add(g);const body=toon('#55636c',0,'metal');
  cbox(0,.045,0,.40,.09,.40,M.ink,g,.7,.01);cbox(0,.50,0,.435,.84,.45,body,g,1,.03);
  const h=prism([[-.225,0],[.225,0],[.225,.10],[.13,.205],[-.225,.235]],.445,toon('#274b52',0,'metal'),0,.92,0,g,1);h.rotation.y=-Math.PI/2;
  box(0,.935,.2255,.437,.026,.006,toon(tone,.08),g,.2);
  if(i<2){disc(0,.80,.226,.088,.012,M.pale,g,24,.5);disc(0,.80,.231,.072,.010,M.sumi,g,24,.3);}else{cbox(0,.80,.226,.29,.075,.014,M.pale,g,.5,.005);box(0,.80,.232,.25,.038,.010,M.sumi,g,.3);}
  panel(0,.46,.2275,.25,.29,art(.25,.29,(c,W,H)=>{c.fillStyle='#efe6cc';c.beginPath();c.roundRect(0,0,W,H,W*.07);c.fill();const n=document.createElement('canvas');n.width=W;n.height=H;const q=n.getContext('2d');q.fillStyle=MATSU;icons[i](q,W,H);c.drawImage(n,0,0);text(c,name,W*.5,H*.87,name.length>5?W*.150:W*.175,'#1d3f4c');},{px:160,transparent:true,glow:.16}),0,g,.02);
  box(.0,.205,.2265,.36,.012,.006,M.steel,g,.2);
 });

 // ------------------------------------------------------------------ umbrella stand
 {const u=new THREE.Group();u.position.set(2.37,.203,1.24);world.add(u);const f=M.mullion;
  cbox(0,.030,0,.74,.045,.36,f,u,.8,.012);box(0,.056,0,.66,.008,.28,M.sumi,u,.2);
  for(const x of[-.345,.345])for(const z of[-.155,.155])rod([x,.03,z],[x,.60,z],.011,f,u,.6);
  for(const y of[.60,.30]){for(const z of[-.155,.155])rod([-.345,y,z],[.345,y,z],.010,f,u,.6);for(const x of[-.345,.345])rod([x,y,-.155],[x,y,.155],.010,f,u,.6);}
  for(const x of[-.115,.115])rod([x,.60,-.155],[x,.60,.155],.007,f,u,.4);rod([-.345,.60,0],[.345,.60,0],.007,f,u,.4);
  // Furled umbrella standing on its tip: pleats twisted once round, a strap, a crook.
  function furled(x,z,lean,yaw,cloth,edge,grip,clear=false){
   const g=new THREE.Group();g.position.set(x,.065,z);g.rotation.set(lean[0],yaw,lean[1]);u.add(g);
   const prof=[[.10,.007],[.16,.018],[.30,.031],[.46,.041],[.60,.047],[.70,.050],[.735,.040]],S=32,pos=[],idx=[],pos2=[];
   prof.forEach(([y,r],j)=>{for(let i=0;i<=S;i++){const a=i/S*Math.PI*2,tw=a+y*2.4,q=r*(1+.24*Math.cos(tw*8)*Math.min(1,y*2.2));pos.push(Math.cos(a)*q,y,Math.sin(a)*q);}if(j)for(let i=0;i<S;i++){const n=S+1,A=(j-1)*n+i,B=A+1,D=A+n,E=D+1;idx.push(A,D,B,B,D,E);}});
   const geo=(from,to)=>{const G=new THREE.BufferGeometry();G.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));G.setIndex(idx.slice(from*S*6,to*S*6));G.computeVertexNormals();return G;};
   if(clear){veil(mesh(geo(0,6),new THREE.MeshBasicMaterial({color:'#dff0ea',transparent:true,opacity:.30,depthWrite:false,side:THREE.DoubleSide}),0,0,0,g));for(let i=0;i<8;i++){const a=i*Math.PI/4;rod([Math.cos(a)*.008,.12,Math.sin(a)*.008],[Math.cos(a+.9)*.050,.71,Math.sin(a+.9)*.050],.0028,M.pale,g,.05);}}
   else{mesh(geo(0,5),cloth,0,0,0,g,.8);mesh(geo(5,6),edge,0,0,0,g,.6);}
   mesh(new THREE.TorusGeometry(.047,.0055,5,18),clear?M.washi:edge,0,.52,0,g,.3).rotation.x=Math.PI/2;
   rod([0,0,0],[0,.90,0],.0085,M.pale,g,.5);pipe([[0,.86,0],[0,1.02,0],[.085,1.02,0],[.085,.945,0]],.0125,grip,g,.042,.7);
  }
  const wood=toon('#9a6a42');
  furled(-.23,-.07,[-.05,.05],.5,toon('#254f78'),toon('#e6dcc0'),wood);furled(-.02,.075,[.05,-.03],2.4,null,null,toon('#efe9d6'),true);furled(.05,-.075,[-.05,.04],1.4,toon('#2e6a5c'),toon('#2e6a5c'),toon('#22303c'));furled(.24,.06,[.05,-.05],-.5,toon('#d9c08c'),toon('#7a3f34'),wood);
 }

 return {doorLeft,doorRight,roofGroup,mainSign,update(t){
  charms.forEach((g,i)=>{g.rotation.z=Math.sin(t*.83+i*1.9)*.045;g.rotation.x=Math.sin(t*.61+i*2.7)*.03;g.rotation.y=Math.sin(t*.27+i*1.3)*.28;});
  fans.forEach((f,i)=>{f.rotation.z=-t*(2.2+.5*i);});
 }};
}
