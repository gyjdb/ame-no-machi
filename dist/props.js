// What the neighbourhood leaves outside: drink machines, a bicycle, the post, a maple,
// pots along the alley, a noticeboard looking for a cat, and, under the eaves, the cat.
export function buildProps(k){
 const {THREE,world,toon,art,mesh,box,cbox,cyl,tube,pipe,rod,panel,prism,instances,veil,animated,registerSurface,GOTHIC,MINCHO}=k;
 let seed=90417;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;},range=(a,b)=>a+(b-a)*rand(),pick=a=>a[Math.floor(rand()*a.length)];
 const V=(x,y,z)=>new THREE.Vector3(x,y,z),PI=Math.PI,TAU=PI*2;
 const G=.203; // top of the paving
 const group=(x,y,z,ry=0,parent=world)=>{const g=new THREE.Group();g.position.set(x,y,z);g.rotation.y=ry;parent.add(g);return g;};
 const steel=toon('#8fa3aa',0,'metal'),iron=toon('#2a3a4c'),wire=toon('#a9b6b4'),cream=toon('#e2d5b6'),oldWood=toon('#6d5a4c',0,'wood');

 // ---------------------------------------------------------------- shapes
 /** Turned shape from [r,y] pairs, bottom to top. Edges stay crisp. */
 function lathe(pts,mat,x,y,z,parent=world,n=20,ink=.5,crisp=true){
  const v=[];for(const p of pts){v.push(new THREE.Vector2(...p));if(crisp)v.push(new THREE.Vector2(...p));}
  return mesh(new THREE.LatheGeometry(v,n),mat,x,y,z,parent,ink);
 }
 /** Tube whose radius follows r(t); closes to a point wherever r is 0. */
 function taper(points,r,mat,parent=world,seg=16,ink=.4,sides=7){
  const curve=new THREE.CatmullRomCurve3(points.map(p=>V(...p))),g=new THREE.TubeGeometry(curve,seg,1,sides,false),P=g.attributes.position,c=V(),v=V();
  for(let i=0;i<=seg;i++){curve.getPointAt(i/seg,c);const s=Math.max(r(i/seg),1e-4);
   for(let j=0;j<=sides;j++){const n=i*(sides+1)+j;v.fromBufferAttribute(P,n).sub(c).multiplyScalar(s).add(c);P.setXYZ(n,v.x,v.y,v.z);}}
  return mesh(g,mat,0,0,0,parent,ink);
 }
 /** Paper-thin shape seen from both sides: a list of triangles [a,b,c]. */
 function sheet(tris){
  const p=[];for(const [a,b,c]of tris)p.push(...a,...b,...c,...a,...c,...b);
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.computeVertexNormals();return g;
 }
 const fan=(c,ring)=>ring.map((p,i)=>[c,ring[(i+1)%ring.length],p]);
 // Seven-fingered maple leaf, tip along +y, gently cupped.
 const mapleGeo=(()=>{
  const ring=[[0,-.16,0]];const lobes=[[-122,.42],[-80,.72],[-38,.93],[0,1.06],[38,.93],[80,.72],[122,.42]];
  lobes.forEach(([a,l],i)=>{
   const at=(deg,r,z)=>[Math.sin(deg*PI/180)*r,Math.cos(deg*PI/180)*r,z];
   ring.push(at(a-8,l*.56,.02),at(a,l,-.16*l),at(a+8,l*.56,.02));
   if(i<6)ring.push(at((a+lobes[i+1][0])/2,.27,.05));
  });
  return sheet(fan([0,0,.03],ring));
 })();
 // Folded blade: two facets either side of a midrib.
 const bladeGeo=(w=.3,fold=.10,bend=-.10)=>sheet([[[0,0,0],[0,.55,0],[-w,.42,fold]],[[-w,.42,fold],[0,.55,0],[0,1,bend]],[[0,0,0],[w,.42,fold],[0,.55,0]],[[w,.42,fold],[0,1,bend],[0,.55,0]]]);
 // Orientation helper: leaf plane faces `n`, its tip runs along `dir`.
 const mx=new THREE.Matrix4(),eu=new THREE.Euler();
 function pose(n,dir){const z=n.clone().normalize(),x=dir.clone().cross(z).normalize(),y=z.clone().cross(x);mx.makeBasis(x,y,z);eu.setFromRotationMatrix(mx);return{rx:eu.x,ry:eu.y,rz:eu.z};}
 /** Leaves shingled over a dome: centre, radii, count, leaf length, colours. */
 function dome(list,c,r,n,size,colors,{from=-.15,droop=.45}={}){
  for(let i=0;i<n;i++){
   const y=from+(1-from)*(i+.5)/n,a=i*2.39996+rand()*.5,q=Math.sqrt(Math.max(0,1-y*y)),N=V(Math.cos(a)*q,y,Math.sin(a)*q);
   const out=V(N.x,-droop+N.y*.2,N.z).add(V(range(-.4,.4),range(-.2,.2),range(-.4,.4))),nn=N.clone().add(V(range(-.25,.25),.35,range(-.25,.25)));
   const s=size*range(.8,1.15);list.push({x:c[0]+N.x*r[0],y:c[1]+N.y*r[1],z:c[2]+N.z*r[2],sx:s,sy:s,sz:s,...pose(nn,out),color:pick(colors)});
  }
 }

 // ---------------------------------------------------------------- lettering
 function column(ctx,text,x,y,size,step=1.08){ctx.textAlign='center';ctx.textBaseline='middle';[...text].forEach((ch,i)=>{const turn='ー〜'.includes(ch);ctx.save();ctx.translate(x,y+size*(i*step+.5));if(turn)ctx.rotate(PI/2);ctx.fillText(ch,0,0);ctx.restore();});}
 const wash=(ctx,W,H,...stops)=>{const g=ctx.createLinearGradient(0,0,0,H);stops.forEach(([p,c])=>g.addColorStop(p,c));ctx.fillStyle=g;ctx.fillRect(0,0,W,H);};
 const disc=(ctx,x,y,r)=>{ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();};
 function leafMark(ctx,x,y,s,a){ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.beginPath();ctx.moveTo(0,-s);ctx.quadraticCurveTo(s*.62,-s*.1,0,s);ctx.quadraticCurveTo(-s*.62,-s*.1,0,-s);ctx.fill();ctx.restore();}

 // ================================================================ 自動販売機
 // Each drink: [kind, ground, label colour, word, accent]
 const DRINKS={
  mizu:['pet','#8fc0cc','#f6f3e4','水','#54809a'],cha:['pet','#3f7f5c','#f3e6cb','緑茶','#2c5f52'],mugi:['pet','#a8713f','#f3e6cb','麦茶','#7a5540'],yuzu:['pet','#d6b548','#fbf3e0','ゆず','#5fa38c'],
  mikan:['can','#cf6f2c','#fbf3e0','みかん','#c9462f'],soda:['can','#3f86a6','#fbf3e0','ソーダ','#234a72'],kohi:['can','#3a3037','#ffcf87','珈琲','#f0a24a'],
  shiruko:['can','#a8404a','#f3e6cb','しるこ','#ffcf87'],corn:['can','#d9a53a','#fbf3e0','コーン','#5fa38c'],kocha:['can','#8f3f3a','#fbf3e0','紅茶','#f0a24a'],
 };
 const drinkArt={};
 for(const [id,[kind,ground,paper,word,accent]]of Object.entries(DRINKS))drinkArt[id]=art(.20,.12,(c,W,H)=>{
  c.fillStyle=ground;c.fillRect(0,0,W,H);c.fillStyle=accent;c.fillRect(0,H*.88,W,H*.12);c.fillRect(0,0,W,H*.08);
  // Bottles wear a paper slip; cans carry their word straight on the paint.
  if(kind==='pet'){c.fillStyle=paper;c.fillRect(W*.35,H*.14,W*.30,H*.68);}
  c.fillStyle=kind==='pet'?accent:paper;const n=[...word].length;c.font=`700 ${n>2?H*.26:H*.35}px ${GOTHIC}`;column(c,word,W*.5,H*(n>2?.12:.14),n>2?H*.235:H*.33,1.02);
 },{px:104,glow:.20});
 function drink(id,x,y,z,parent){
  const [kind,ground,,,accent]=DRINKS[id],body=drinkArt[id];
  if(kind==='can'){
   cyl(x,y+.062,z,.033,.112,body,parent,12,.3).rotation.y=PI;
   lathe([[.033,0],[.027,.010],[.027,.014],[.0,.014]],toon('#b8c2c0',.15),x,y+.118,z,parent,12,.2);
  }else{
   cyl(x,y+.062,z,.032,.118,body,parent,12,.3).rotation.y=PI;
   lathe([[.032,0],[.030,.018],[.013,.045],[.012,.056]],toon(id==='mizu'?'#a9cfd4':ground,.18),x,y+.121,z,parent,12,.2);
   cyl(x,y+.188,z,.0145,.020,toon(id==='mizu'?'#3f78a0':'#e6d8ba',.15),parent,10,.2);
  }
 }
 const N=7,PITCH=.101,SPAN=.735;
 const strip=(warm,prices)=>art(SPAN,.066,(c,W,H)=>{
  c.fillStyle='#d8ceb4';c.fillRect(0,0,W,H);c.fillStyle=warm?'#b23f2c':'#235d8c';c.fillRect(0,H*.56,W,H*.44);
  for(let i=0;i<N;i++){const x=W*(.5+(i-3)*PITCH/SPAN);
   c.fillStyle='#22364a';c.font=`700 ${H*.42}px ${GOTHIC}`;c.textAlign='center';c.textBaseline='middle';c.fillText(prices[i],x-W*.018,H*.29);
   c.fillStyle=warm?'#e98a5c':'#7fc6d4';c.beginPath();c.roundRect(x+W*.022,H*.13,W*.030,H*.30,H*.08);c.fill();}
  c.fillStyle='#fbf3e0';c.font=`700 ${H*.36}px ${GOTHIC}`;for(const x of[.2,.5,.8])c.fillText(warm?'あったか〜い':'つめた〜い',W*x,H*.80);
 },{px:512,glow:.30});
 const coldA=strip(false,['120','120','150','150','150','160','160']),coldB=strip(false,['130','130','130','130','120','120','120']),warmA=strip(true,['120','120','130','130','130','140','140']);
 const lightBox=art(.74,.89,(c,W,H)=>{wash(c,W,H,[0,'#ffeec4'],[.5,'#dfe6c8'],[1,'#a9cdbb']);},{px:112,glow:.50});
 const glint=art(.74,.89,(c,W,H)=>{const g=c.createLinearGradient(0,0,W,H*.5);g.addColorStop(0,'rgba(255,255,255,.11)');g.addColorStop(.5,'rgba(255,255,255,0)');c.fillStyle=g;
  c.beginPath();c.moveTo(W*.10,0);c.lineTo(W*.42,0);c.lineTo(W*.02,H);c.lineTo(0,H);c.lineTo(0,H*.24);c.fill();c.beginPath();c.moveTo(W*.50,0);c.lineTo(W*.57,0);c.lineTo(W*.17,H);c.lineTo(W*.10,H);c.fill();},{px:128,transparent:true,glow:.5});
 const slotSheet=art(.17,.40,(c,W,H)=>{ // the coin column, printed; relief parts are added on top
  c.fillStyle='#a9b2ac';c.fillRect(0,0,W,H);c.fillStyle='#22364a';c.font=`700 ${W*.17}px ${GOTHIC}`;c.textAlign='center';c.textBaseline='middle';
  c.fillText('お札',W*.5,H*.255);c.fillText('硬貨',W*.30,H*.475);c.fillText('返却',W*.72,H*.475);c.fillStyle='#8fa3aa';c.fillRect(W*.1,H*.83,W*.8,H*.02);
 },{px:128});
 function vending(x,z,{body,trim,ink,rows,strips,name,graphic,side}){
  const g=group(x,G-.003,z),W=.80;
  for(const fx of[-.33,.33])for(const fz of[-.33,.28])cyl(fx,.025,fz,.032,.05,iron,g,8,.3);
  box(0,.085,-.03,W-.05,.08,.70,iron,g,.5);
  cbox(0,1.12,-.09,W,2.0,.62,body,g,1,.022);
  // The door is a deep frame around a paper-lantern display.
  cbox(0,2.03,.295,W,.18,.15,body,g,1,.018);cbox(0,.605,.295,W,.97,.15,body,g,1,.018);
  for(const sx of[-1,1])box(sx*(W/2-.016),1.52,.295,.032,.85,.148,body,g,.5);
  box(0,2.135,-.03,W+.015,.03,.72,trim,g,.6);
  panel(0,1.52,.223,W-.06,.85,lightBox,0,g,.1);
  rows.forEach((row,r)=>{
   const y=1.158+.262*(2-r);
   box(0,y-.005,.285,SPAN,.010,.12,toon('#cfdac8',.25),g,.2);
   panel(0,y-.036,.352,SPAN,.066,strips[r],0,g,.25);
   box(0,y-.036,.340,SPAN,.066,.02,iron,g,.2);
   row.split(' ').forEach((id,i)=>drink(id,(i-3)*PITCH,y,.288,g));
  });
  panel(0,1.52,.3635,W-.066,.85,glint,0,g,0);
  panel(0,2.03,.3715,.70,.115,name,0,g,.25);
  panel(-.105,.79,.3715,.53,.52,graphic,0,g,.3);
  // Coins, notes, change.
  panel(.283,.86,.3715,.17,.40,slotSheet,0,g,.4);
  box(.283,1.022,.375,.12,.034,.010,toon('#ffb45c',.7),g,.2);
  box(.283,.930,.380,.11,.022,.022,iron,g,.3);box(.283,.930,.392,.085,.005,.004,toon('#8ed8b1',.9),g,0);
  const ring=cyl(.248,.835,.376,.018,.012,steel,g,12,.3);ring.rotation.x=PI/2;box(.248,.835,.384,.005,.022,.004,iron,g,0);
  const lever=cyl(.320,.835,.378,.013,.022,steel,g,10,.3);lever.rotation.x=PI/2;
  cbox(.283,.727,.383,.10,.060,.026,iron,g,.4,.010);box(.283,.709,.396,.078,.012,.010,steel,g,.1);
  // Dispensing flap, set back behind a chamfered mouth.
  cbox(-.03,.325,.378,.58,.205,.030,steel,g,.7,.012);
  box(-.03,.325,.389,.51,.145,.014,toon('#10202f'),g,.4);
  const flap=box(-.03,.345,.399,.49,.098,.008,toon('#4d6a7c',0,'metal'),g,.4);flap.rotation.x=-.16;
  panel(-.03,.352,.4055,.17,.030,flapText,0,g,.02).rotation.x=-.16;
  // Key lock, and the service side nobody sees.
  const lock=cyl(.352,.52,.374,.012,.012,steel,g,10,.2);lock.rotation.x=PI/2;
  for(let i=0;i<8;i++)box(0,.32+i*.045,-.405,.52,.014,.016,iron,g,.2);
  box(0,1.45,-.403,.60,.86,.012,trim,g,.5);panel(.12,1.62,-.4105,.20,.13,plate,PI,g,.2);
  pipe([[-.30,.45,-.40],[-.30,.45,-.47],[-.30,.012,-.47],[.20,.012,-.52]],.011,iron,g,.05,.2);
  if(side)panel(-W/2-.001,1.12,-.09,1.90,.55,side,-PI/2,g,.2).rotation.z=-PI/2;
  return g;
 }
 const flapText=art(.17,.03,(c,W,H)=>{c.fillStyle='#f3e6cb';c.font=`700 ${H*.92}px ${GOTHIC}`;c.textAlign='center';c.textBaseline='middle';c.fillText('とりだし口',W/2,H*.55);},{px:128,transparent:true});
 const plate=art(.20,.13,(c,W,H)=>{c.fillStyle='#c9cfc6';c.fillRect(0,0,W,H);c.fillStyle='#22364a';c.font=`700 ${H*.24}px ${GOTHIC}`;c.textAlign='center';c.fillText('こもれび飲料',W/2,H*.38);for(let i=0;i<3;i++)c.fillRect(W*.12,H*(.55+i*.12),W*(.76-i*.14),H*.03);},{px:128});
 const nameSheet=(bg,fg,text)=>art(.70,.115,(c,W,H)=>{c.fillStyle=bg;c.fillRect(0,0,W,H);c.fillStyle=fg;c.textAlign='center';c.textBaseline='middle';c.font=`700 ${H*.62}px ${GOTHIC}`;[...text].forEach((ch,i,a)=>c.fillText(ch,W*(.5+(i-(a.length-1)/2)*.115),H*.54));},{px:384,glow:.50});
 // 木漏れ日: light falling through leaves, as overlapping discs.
 function dapple(c,W,H,s,n,colors){let q=7;const r=()=>{q=(q*16807)%2147483647;return q/2147483647;};
  for(let i=0;i<n;i++){c.globalAlpha=.20+.38*r();c.fillStyle=colors[i%colors.length];disc(c,W*r(),H*r(),s*(.25+r()));}c.globalAlpha=1;}
 const greenGraphic=art(.53,.52,(c,W,H)=>{
  wash(c,W,H,[0,'#8cc0a0'],[.55,'#4c9079'],[1,'#2c5f52']);dapple(c,W,H,W*.11,22,['#e9ecc0','#c3d69a','#fbf3e0']);
  c.fillStyle='#24564b';for(const [x,y,s,a]of[[.10,.10,.20,.7],[.27,.03,.17,1.3],[.90,.12,.22,-.8],[.76,.02,.16,-1.4],[.03,.34,.15,.2],[.98,.40,.17,-.2]])leafMark(c,W*x,H*y,W*s*.62,a);
  c.fillStyle='#fbf3e0';c.font=`700 ${W*.20}px ${GOTHIC}`;c.textAlign='center';c.textBaseline='middle';c.fillText('こもれび',W/2,H*.60,W*.86);c.font=`700 ${W*.085}px ${GOTHIC}`;c.fillText('一 息 の 緑 茶',W/2,H*.82);
 },{px:256,glow:.10});
 const warmGraphic=art(.53,.52,(c,W,H)=>{
  c.fillStyle='#cfc3a6';c.fillRect(0,0,W,H);c.fillStyle='#ad4030';disc(c,W*.36,H*.52,W*.27);
  // A cup with its steam, cut out of the red sun.
  c.fillStyle='#f3e6cb';c.beginPath();c.moveTo(W*.24,H*.53);c.lineTo(W*.48,H*.53);c.lineTo(W*.445,H*.70);c.quadraticCurveTo(W*.44,H*.73,W*.40,H*.73);c.lineTo(W*.32,H*.73);c.quadraticCurveTo(W*.28,H*.73,W*.275,H*.70);c.fill();
  c.strokeStyle='#f3e6cb';c.lineCap='round';c.lineWidth=W*.018;for(const x of[.31,.36,.41]){c.beginPath();c.moveTo(W*x,H*.48);c.bezierCurveTo(W*(x-.04),H*.43,W*(x+.04),H*.39,W*x,H*.34);c.stroke();}
  c.fillStyle='#3a3037';c.font=`700 ${W*.125}px ${GOTHIC}`;column(c,'ひとやすみ',W*.80,H*.13,W*.125,1.14);
 },{px:256,glow:.10});
 const greenSide=art(1.90,.55,(c,H,W)=>{ // stored lying down, stood up again on the machine
  c.translate(0,W);c.rotate(-PI/2);
  wash(c,W,H,[0,'#74b196'],[.45,'#4f957d'],[1,'#234f55']);dapple(c,W,H*.55,W*.16,16,['#e9ecc0','#a9cfa0']);
  c.fillStyle='#2a6456';for(const [x,y,s,a]of[[.05,.03,.30,.9],[.40,.00,.26,1.5],[.92,.05,.32,-.8],[.02,.17,.24,.3],[1.0,.20,.26,-.3],[.70,-.01,.22,-1.5]])leafMark(c,W*x,H*y,W*s,a);
  c.fillStyle='#f6eed6';c.font=`700 ${W*.27}px ${GOTHIC}`;column(c,'こもれび',W*.5,H*.33,W*.27,1.10);c.font=`700 ${W*.14}px ${GOTHIC}`;column(c,'飲料',W*.5,H*.70,W*.14,1.2);
 },{px:512});
 vending(-6.225,0,{body:toon('#5fa38c'),trim:toon('#3f7f70',0,'metal'),name:nameSheet('#eaf2d8','#2c5f52','こもれび飲料'),graphic:greenGraphic,side:greenSide,
  rows:['mizu mizu cha cha mugi yuzu yuzu','mikan mikan soda soda kohi kohi mikan','kohi kohi shiruko corn corn kocha kocha'],strips:[coldA,coldB,warmA]});
 vending(-5.390,0,{body:toon('#b9ae95'),trim:toon('#8c8a7c',0,'metal'),name:nameSheet('#f8efd4','#b0432f','ひとやすみ'),graphic:warmGraphic,
  rows:['cha cha mugi mugi mizu yuzu yuzu','kocha kocha shiruko shiruko corn corn corn','kohi kohi kohi kocha kocha corn shiruko'],strips:[coldA,warmA,warmA]});

 // ================================================================ ママチャリ
 function bicycle(x,z,angle){
  const g=group(x,G,z,angle),R=.335,ax=.57,Y=R;
  const frame=toon('#5f8f9c',0,'metal'),tyre=toon('#26313c'),grip=toon('#7a5540'),chrome=toon('#aebcbc',0,'metal'),guard=toon('#d9ceb2',0,'metal');
  const thin=(a,b,r,m=chrome,p=g,ink=.1)=>rod(a,b,r,m,p,ink);
  function wheel(cx,p){
   mesh(new THREE.TorusGeometry(R-.016,.016,8,44),tyre,cx,Y,0,p,.4);mesh(new THREE.TorusGeometry(R-.040,.0085,6,40),chrome,cx,Y,0,p,.15);
   const hub=cyl(cx,Y,0,.019,.085,chrome,p,10,.2);hub.rotation.x=PI/2;
   for(let i=0;i<18;i++){const a=i/18*TAU,s=i%2?.03:-.03,b=a+(i%4<2?.42:-.42);thin([cx+Math.cos(b)*.018,Y+Math.sin(b)*.018,s],[cx+Math.cos(a)*(R-.045),Y+Math.sin(a)*(R-.045),0],.0022,chrome,p,.02);}
  }
  function fender(cx,from,arc,p){const m=mesh(new THREE.TorusGeometry(R+.020,.010,6,30,arc),guard,cx,Y,0,p,.4);m.scale.z=2.6;m.rotation.z=from;return m;}
  // Rear half.
  wheel(-ax,g);fender(-ax,.32,3.02,g);
  tube([[.345,.86,0],[.245,.665,0],[.09,.485,0],[-.08,.425,0],[-.168,.445,0]],.0155,frame,g,22,.35);
  tube([[.375,.765,0],[.285,.575,0],[.15,.41,0],[.01,.325,0],[-.12,.30,0]],.0155,frame,g,22,.35);
  rod([-.12,.29,0],[-.245,.70,0],.0165,frame,g,.35);rod([-.24,.69,0],[-.282,.835,0],.011,chrome,g,.3);
  const bbShell=cyl(-.12,.30,0,.026,.09,frame,g,10,.3);bbShell.rotation.x=PI/2;
  for(const s of[-1,1]){rod([-.12,.30,s*.038],[-ax,Y,s*.052],.0085,frame,g,.25);rod([-.226,.64,s*.022],[-ax,Y,s*.052],.0075,frame,g,.25);}
  rod([.332,.905,0],[.390,.715,0],.020,frame,g,.35);
  // Dress guard: strings from hub to mudguard, so that long skirts stay out of the spokes.
  for(const s of[-1,1])for(let i=0;i<13;i++){const a=.40+i*.125;thin([-ax+Math.cos(a)*.05,Y+Math.sin(a)*.05,s*.050],[-ax+Math.cos(a)*(R+.018),Y+Math.sin(a)*(R+.018),s*.027],.0022,cream,g,.02);}
  // Chain case: hull of two circles.
  {const c1=[-.12,.30],c2=[-ax,Y],r1=.088,r2=.046,d=Math.hypot(c2[0]-c1[0],c2[1]-c1[1]),al=Math.atan2(c2[1]-c1[1],c2[0]-c1[0]),be=Math.acos((r1-r2)/d),pts=[];
   for(let i=0;i<=16;i++){const a=al+be+(TAU-2*be)*i/16;pts.push([c1[0]+Math.cos(a)*r1,c1[1]+Math.sin(a)*r1]);}
   for(let i=0;i<=8;i++){const a=al-be+2*be*i/8;pts.push([c2[0]+Math.cos(a)*r2,c2[1]+Math.sin(a)*r2]);}
   prism(pts,.024,guard,0,0,.066,g,.4);const cap=cyl(-.12,.30,.080,.030,.008,frame,g,14,.3);cap.rotation.x=PI/2;}
  const crank=2.25;for(const s of[-1,1]){const a=crank+(s<0?PI:0),px=-.12+Math.cos(a)*.155,py=.30+Math.sin(a)*.155;
   rod([-.12,.30,s*.095],[px,py,s*.100],.0085,chrome,g,.25);rod([px,py,s*.10],[px,py,s*.19],.005,chrome,g,.1);cbox(px,py,s*.148,.085,.020,.062,iron,g,.4,.006);}
  // Rack, reflector, stand.
  pipe([[-.30,.735,-.02],[-.36,.742,-.062],[-.80,.742,-.062],[-.80,.742,.062],[-.36,.742,.062],[-.30,.735,.02]],.0062,chrome,g,.045,.2);
  for(const zz of[-.022,.022])thin([-.33,.742,zz],[-.80,.742,zz],.0045);for(const xx of[-.44,-.62])thin([xx,.742,-.062],[xx,.742,.062],.0045);
  for(const s of[-1,1]){thin([-.735,.742,s*.062],[-ax-.004,Y+.01,s*.060],.0052);thin([-.40,.742,s*.062],[-ax+.004,Y+.02,s*.060],.0045);}
  {const a=2.86,m=cyl(-ax+Math.cos(a)*(R+.036),Y+Math.sin(a)*(R+.036),0,.022,.012,toon('#c9462f',.34),g,12,.3);m.rotation.z=PI/2+.28;}
  pipe([[-ax,Y-.01,-.066],[-ax-.055,.012,-.135],[-ax-.055,.012,.135],[-ax,Y-.01,.066]],.0085,chrome,g,.03,.25);
  // Saddle, with its two springs and one wet leaf.
  {const s=new THREE.Shape();s.moveTo(.135,0);s.bezierCurveTo(.135,.024,.09,.026,.03,.034);s.bezierCurveTo(-.03,.045,-.045,.088,-.10,.090);s.bezierCurveTo(-.135,.088,-.135,.03,-.128,0);
   s.bezierCurveTo(-.135,-.03,-.135,-.088,-.10,-.090);s.bezierCurveTo(-.045,-.088,-.03,-.045,.03,-.034);s.bezierCurveTo(.09,-.026,.135,-.024,.135,0);
   const geo=new THREE.ExtrudeGeometry(s,{depth:.020,bevelEnabled:true,bevelSize:.010,bevelThickness:.014,bevelSegments:3,curveSegments:8});geo.rotateX(-PI/2);
   const m=mesh(geo,grip,-.290,.862,0,g,.5);m.rotation.z=.05;
   for(const s2 of[-1,1])cyl(-.365,.838,s2*.052,.013,.042,chrome,g,8,.2);thin([-.375,.838,0],[-.20,.846,0],.006);}
  instances(mapleGeo,[{x:-.315,y:.902,z:.012,sx:.052,sy:.052,sz:.05,rx:-PI/2+.04,ry:.05,rz:.9,color:'#cf4a30'}],{parent:g,ink:.25,glow:.10,shadow:false});
  // Steering half, turned a little, as bicycles are when nobody holds them.
  const pivot=V(.362,.81,0),steer=new THREE.Group(),f=new THREE.Group();steer.position.copy(pivot);steer.quaternion.setFromAxisAngle(V(-.29,.957,0),-.26);f.position.copy(pivot).negate();steer.add(f);g.add(steer);
  wheel(ax,f);fender(ax,.62,2.95,f);
  for(const s of[-1,1]){tube([[.392,.715,s*.040],[.440,.575,s*.050],[.500,.430,s*.052],[ax,Y,s*.050]],.0085,frame,f,14,.25);thin([ax,Y,s*.05],[ax-(R+.02)*.97,Y+.075,s*.022],.003);}
  box(.392,.716,0,.030,.022,.098,frame,f,.3);
  rod([.336,.895,0],[.302,1.005,0],.0115,chrome,f,.3);
  const bar=[[-.055,.978,.272],[.05,.985,.272],[.165,1.004,.262],[.265,1.030,.210],[.325,1.036,.120],[.306,1.008,.040],[.302,1.004,0]];
  tube([...bar,...bar.slice(0,-1).reverse().map(([a,b,c])=>[a,b,-c])],.0095,chrome,f,54,.25);
  for(const s of[-1,1]){rod([-.065,.977,s*.272],[.062,.986,s*.272],.0155,grip,f,.35);
   tube([[.150,.998,s*.262],[.105,.966,s*.272],[-.01,.946,s*.280]],.005,chrome,f,8,.1);
   tube([[.150,.998,s*.258],[.270,1.052,s*.17],[.370,1.010,s*.07],[.372,.88,s*.02]],.0032,iron,f,16,.05);}
  lathe([[.0215,0],[.0215,.006],[.018,.018],[.009,.025],[0,.027]],toon('#c9a765',.04,'metal'),.262,1.040,.155,f,12,.3,false);
  // Wire basket.
  {const lo=[.470,.735,.700,.115],hi=[.415,.985,.775,.168],at=(t,u,v)=>{const x0=lo[0]+(hi[0]-lo[0])*t,x1=lo[2]+(hi[2]-lo[2])*t,zz=lo[3]+(hi[3]-lo[3])*t;return[x0+(x1-x0)*u,lo[1]+(hi[1]-lo[1])*t,-zz+2*zz*v];};
   for(const [t,r]of[[0,.0045],[.2,.0024],[.4,.0024],[.6,.0024],[.8,.0024],[1,.0068]]){const c=[at(t,0,0),at(t,1,0),at(t,1,1),at(t,0,1)];for(let i=0;i<4;i++)rod(c[i],c[(i+1)%4],r,wire,f,t===1?.3:.03);}
   for(let i=0;i<=7;i++)for(const v of[0,1])rod(at(0,i/7,v),at(1,i/7,v),i%7?.0024:.0045,wire,f,.03);
   for(let i=1;i<7;i++)for(const u of[0,1])rod(at(0,u,i/7),at(1,u,i/7),.0024,wire,f,.03);
   for(let i=1;i<7;i++)rod(at(0,i/7,0),at(0,i/7,1),.0024,wire,f,.02);for(let i=1;i<6;i++)rod(at(0,0,i/6),at(0,1,i/6),.0024,wire,f,.02);
   for(const s of[-1,1])rod([ax,Y,s*.060],[.60,.735,s*.108],.0055,chrome,f,.15);}
  {const l=cyl(.690,.700,0,.030,.052,chrome,f,14,.3);l.rotation.z=PI/2;const lens=cyl(.7185,.700,0,.025,.006,toon('#f3e6cb',.25),f,14,.2);lens.rotation.z=PI/2;rod([.60,.733,0],[.68,.715,0],.005,chrome,f,.1);}
  // A clear vinyl umbrella, hung from the grip by its own handle.
  {const u=new THREE.Group();u.position.set(.012,.977,.272);u.rotation.set(-.055,0,.05);f.add(u);
   tube([[-.045,-.040,.0],[-.040,.012,.0],[-.008,.027,.0],[.018,.010,.0],[.020,-.050,.0],[.020,-.16,.0]],.0082,cream,u,18,.25);
   thin([.020,-.15,0],[.020,-.735,0],.0042,chrome,u,.1);
   const vinyl=new THREE.MeshBasicMaterial({color:'#d9efe9',transparent:true,opacity:.26,depthWrite:false,side:THREE.DoubleSide});
   const v=mesh(new THREE.CylinderGeometry(.030,.012,.44,8,1,true),vinyl,.020,-.475,0,u);v.castShadow=false;veil(v);
   for(let i=0;i<8;i++){const a=i/8*TAU;thin([.020+Math.cos(a)*.030,-.255,Math.sin(a)*.030],[.020+Math.cos(a)*.010,-.695,Math.sin(a)*.010],.0016,toon('#e4ece2',.10),u,.02);}
   cyl(.020,-.375,0,.0275,.014,toon('#f3e6cb'),u,8,.15);}
  return g;
 }
 bicycle(3.60,-.86,PI/2+.12);

 // ================================================================ 丸ポスト
 {
  const g=group(6.722,G,1.40,.10),shu=toon('#a83f2c'),deep=toon('#8c3527'),slot=toon('#20140f');
  cyl(0,.012,0,.262,.030,toon('#8d9aa0',0,'concrete'),g,28,.5);
  lathe([[.232,0],[.232,.055],[.222,.075],[.215,.170],[.206,.185]],toon('#2b2f3a'),0,.026,0,g,30,.6);
  lathe([[.200,0],[.200,.80]],shu,0,.21,0,g,30,.8);
  for(const y of[.235,.985])lathe([[.200,-.012],[.209,-.008],[.209,.008],[.200,.012]],deep,0,y,0,g,30,.3);
  // The hat: a brim that throws the rain clear of the slot.
  lathe([[.200,0],[.214,.028],[.250,.040],[.256,.052],[.252,.066]],shu,0,1.008,0,g,32,.7);
  lathe([[.252,0],[.236,.022],[.200,.058],[.145,.094],[.080,.116],[.030,.124],[.030,.136],[.018,.148],[0,.150]],shu,0,1.074,0,g,32,.4,false);
  const curved=(r,y,w,h,mat,ink=.02,n=10)=>mesh(new THREE.CylinderGeometry(r,r,h,n,1,true,-w/r/2,w/r),mat,0,y,0,g,ink);
  const shell=(r0,r1,y,w,h,mat,ink)=>{const s=new THREE.Shape(),a=w/r1/2;s.absarc(0,0,r1,-a,a,false);s.absarc(0,0,r0,a,-a,true);s.closePath();const e=new THREE.ExtrudeGeometry(s,{depth:h,bevelEnabled:false,curveSegments:10});e.rotateX(-PI/2);e.rotateY(-PI/2);return mesh(e,mat,0,y-h/2,0,g,ink);};
  shell(.195,.213,.900,.205,.075,deep,.6);shell(.195,.2145,.895,.150,.026,slot,.2);shell(.195,.232,.934,.215,.012,shu,.5);
  // Collecting door.
  shell(.195,.206,.475,.255,.36,shu,.8);
  {const h=cyl(Math.sin(.42)*.208,.50,Math.cos(.42)*.208,.014,.012,toon('#c9a765',0,'metal'),g,12,.3);h.rotation.set(PI/2,.42,0,'YXZ');}
  curved(.2095,.560,.115,.085,art(.115,.085,(c,W,H)=>{c.fillStyle='#f3e6cb';c.fillRect(0,0,W,H);c.fillStyle='#22364a';c.textAlign='center';c.textBaseline='middle';c.font=`700 ${H*.24}px ${GOTHIC}`;c.fillText('取集時刻',W/2,H*.22);c.font=`700 ${H*.22}px ${GOTHIC}`;c.fillText('9:20',W*.27,H*.55);c.fillText('15:40',W*.72,H*.55);c.fillStyle='#b8505a';c.fillRect(W*.1,H*.76,W*.8,H*.05);},{px:128}),.3);
  curved(.2015,.770,.16,.13,art(.16,.13,(c,W,H)=>{c.fillStyle='#f8efd8';c.fillRect(W*.24,H*.14,W*.52,H*.13);c.fillRect(W*.16,H*.40,W*.68,H*.13);c.fillRect(W*.43,H*.40,W*.14,H*.50);},{px:128,transparent:true,glow:.10}));
  curved(.2095,.395,.15,.075,art(.15,.075,(c,W,H)=>{c.fillStyle='#f8efd8';c.font=`700 ${H*.90}px ${MINCHO}`;c.textAlign='center';c.textBaseline='middle';c.fillText('郵',W*.27,H*.54);c.fillText('便',W*.73,H*.54);},{px:160,transparent:true,glow:.10}));
 }

 // ================================================================ 植木
 /** Pot with a rolled rim; returns the height of its soil. */
 function pot(x,y,z,r,h,color,parent=world,{foot=.68,n=20,surf='plain'}={}){
  const m=toon(color,0,surf);
  lathe([[0,.006],[r*foot,.006],[r*foot,.02],[r*.95,h*.84],[r*1.05,h*.85],[r*1.05,h],[r*.92,h],[r*.90,h*.88]],m,x,y,z,parent,n,.6);
  cyl(x,y+h*.885,z,r*.905,.012,toon('#2f3a35',0,'concrete'),parent,n,.2);return y+h*.89;
 }
 const autumn=['#c9462f','#cf4f2f','#d9643a','#b93c30','#dd7338','#a83632','#e59245'];
 const maple=group(3.47,G,-2.72,.3);
 {
  const m=maple,bark=toon('#5b4a4a',0,'wood');
  const soil=pot(0,0,0,.215,.27,'#2c4a6e',m,{n:26});
  // Moss drinks the light: its normals lean outward so that it never mirrors the window.
  {const moss=lathe([[.205,0],[.150,.022],[.07,.035],[0,.038]],toon('#4a6a42',0,'foliage'),0,soil,0,m,18,.1,false),P=moss.geometry.attributes.position,Q=moss.geometry.attributes.normal;
   for(let i=0;i<P.count;i++){const a=Math.atan2(P.getZ(i),P.getX(i));Q.setXYZ(i,Math.cos(a)*.88,.47,Math.sin(a)*.88);}}
  const trunk=[[0,soil-.02,0],[.055,.50,.02],[.015,.76,.05],[.065,1.03,.01],[.030,1.30,-.02],[.04,1.50,-.02]];
  taper(trunk,t=>.036*(1-t)+.007,bark,m,26,.4,8);
  // Horizontal tiers, the way an old gardener wires them.
  const tiers=[[.31,.95,.17,.27,62,[.045,.60,.03]],[-.16,1.04,.25,.22,46,[.02,.74,.05]],[.14,1.15,-.30,.26,56,[.05,.92,.03]],[.36,1.30,-.08,.24,52,[.06,1.04,.01]],[-.17,1.34,-.06,.23,48,[.05,1.12,.0]],[.16,1.42,.20,.22,46,[.035,1.24,-.02]],[.05,1.62,-.03,.25,58,[.035,1.42,-.02]]];
  const leaves=[];
  tiers.forEach(([x,y,z,r,n,b],ti)=>{
   const mid=[(b[0]+x)/2,(b[1]+y)/2+.025,(b[2]+z)/2];
   taper([b,mid,[x*.94+b[0]*.06,y-.03,z*.94+b[2]*.06]],t=>.014*(1-t)+.004,bark,m,10,.25,6);
   for(let i=0;i<3;i++){const a=i*2.1+x*9;taper([mid,[x*.7+mid[0]*.3+Math.cos(a)*.05,y-.05,z*.7+mid[2]*.3+Math.sin(a)*.05],[x+Math.cos(a)*r*.7,y-.02,z+Math.sin(a)*r*.7]],t=>.007*(1-t)+.0025,bark,m,8,.15,5);}
   for(let i=0;i<n;i++){
    // Ragged-edged clouds; the leaves hang every which way, only the rim ones point out.
    const a=i*2.39996+rand()*.6,q=Math.sqrt((i+.6)/n)*(1+.20*Math.sin(a*3+ti*1.7)+range(-.08,.08)),o=V(Math.cos(a),0,Math.sin(a)),lift=(1-Math.min(1,q*q))*r*.34,t=a+range(-1.1,1.1)*(1.25-q*.7);
    const nn=V(o.x*q*.6+range(-.38,.38),1,o.z*q*.6+range(-.38,.38)),dir=V(Math.cos(t),-.45*q+range(-.15,.1),Math.sin(t)),s=range(.070,.104);
    leaves.push({x:x+o.x*q*r,y:y+lift+range(-.035,.022),z:z+o.z*q*r,sx:s,sy:s,sz:s,...pose(nn,dir),color:pick(autumn)});
   }
  });
  // Thin leaves pass the window light on.
  registerSurface('props_leaf','c*=.80+.42*vnoise(s.p.xz*9.+s.p.y*11.);glow+=.40*smoothstep(4.25,3.05,s.p.x)*smoothstep(2.6,1.5,s.p.y);');
  instances(mapleGeo,leaves,{parent:m,ink:.28,glow:.16,surf:'props_leaf'});
 }
 // Fallen leaves: thick at the foot of the pot, then carried by the water to the kerb and the drain.
 {
  const list=[];const lay=(x,z,y,s=range(.085,.115))=>list.push({x,y,z,sx:s,sy:s,sz:s*.35,rx:-PI/2+range(-.05,.05),ry:range(-.05,.05),rz:range(0,TAU),color:pick(['#c04530','#cf4f2f','#b03c32','#d0703c','#a8402f','#dd9a52'])});
  for(const [x,z]of[[3.80,-2.52],[3.70,-2.33],[3.92,-2.68],[3.27,-2.36],[3.60,-2.27],[4.02,-2.38],[3.85,-2.93],[3.72,-3.12],[3.30,-3.12],[4.10,-2.86],[3.98,-2.14],[3.47,-2.06],[4.18,-2.58],[3.12,-2.55],[3.60,-3.32],[4.06,-3.30],[3.16,-1.95],[4.22,-3.62]])lay(x,z,.2125);
  for(const [x,z]of[[4.64,-2.36],[4.70,-2.47],[4.62,-2.58],[4.66,-2.84],[4.63,-3.06],[4.73,-2.71],[4.65,-2.27]])lay(x,z,.0585);
  for(const [x,z]of[[4.66,-1.98],[4.77,-1.88],[4.69,-1.70],[4.63,-3.44],[4.73,-3.52]])lay(x,z,.0845);
  for(const [x,z]of[[4.42,-2.44],[4.44,-3.02]])lay(x,z,.322);
  instances(mapleGeo,list,{ink:.25,glow:.17,shadow:false});
 }
 // Now and then one more lets go.
 const falling=group(0,0,0);animated(falling);
 {const m=mesh(mapleGeo,toon('#d65a38',.10),0,0,0,falling,.25);m.scale.setScalar(.092);m.castShadow=false;m.rotation.x=-PI/2;}

 // Chrysanthemum head: three whorls of narrow petals.
 const kiku=(()=>{const t=[];for(const [n,l,e,w,y]of[[15,1,.10,.12,0],[12,.80,.62,.12,.05],[8,.52,1.12,.12,.09]])for(let i=0;i<n;i++){
  const a=(i+(l<1?.5:0))/n*TAU,p=(r,s,h=0)=>[Math.cos(a)*r*Math.cos(e)-Math.sin(a)*s,y+r*Math.sin(e)+h,Math.sin(a)*r*Math.cos(e)+Math.cos(a)*s];
  t.push([p(.06,0),p(l*.7,w,.05),p(l,0)],[p(.06,0),p(l,0),p(l*.7,-w,.05)]);}return sheet(t);})();
 const greens=['#2c5f52','#3a6e58','#4f8465','#2f5a55','#5f8f63'];
 function mums(x,y,z,r,color,petals,parent){
  const soil=pot(x,y,z,.115,.165,color,parent),c=[x,soil+r*.62,z],leaf=[],bloom=[];
  mesh(new THREE.SphereGeometry(1,12,8),toon('#20423f',0,'foliage'),...c,parent,.1).scale.set(r*.82,r*.66,r*.82);
  dome(leaf,c,[r*.88,r*.72,r*.88],64,.070,greens,{from:-.55,droop:.35});instances(bladeGeo(.30,.08,-.12),leaf,{parent,surf:'foliage',ink:.18});
  for(let i=0;i<13;i++){const v=.28+.70*(i+.5)/13,a=i*2.39996+x*3,q=Math.sqrt(1-v*v),N2=V(Math.cos(a)*q,v,Math.sin(a)*q),s=range(.036,.050);
   const e=new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0,1,0),N2.clone().add(V(0,.5,0)).normalize()));
   bloom.push({x:c[0]+N2.x*r*1.02,y:c[1]+N2.y*r*.90,z:c[2]+N2.z*r*1.02,sx:s,sy:s,sz:s,rx:e.x,ry:e.y,rz:e.z,color:pick(petals)});}
  instances(kiku,bloom,{parent,ink:.25,glow:.05});
 }
 // The alley shelf: a plank on two blocks, along the left-hand wall.
 {
  const a=group(-5.18,G,-2.25);
  cbox(0,.300,0,.32,.036,1.56,oldWood,a,.7,.008);for(const z of[-.58,.58]){box(0,.141,z,.24,.282,.17,toon('#8b979a',0,'concrete'),a,.6);box(0,.141,z-.0855,.13,.13,.003,iron,a,.2);box(0,.141,z+.0855,.13,.13,.003,iron,a,.2);}
  mums(-.01,.318,.54,.155,'#54809a',['#e9c65f','#efd58a','#dba94a'],a);
  mums(.0,.318,-.52,.145,'#8c5b46',['#f3e6cb','#fbf3e0','#ecd3c4'],a);
  // Pine in a shallow celadon tray.
  cbox(0,.352,.02,.21,.060,.36,toon('#8fb8bd'),a,.6,.014);box(0,.384,.02,.18,.008,.32,toon('#4e6a48',0,'foliage'),a,.1);
  taper([[.0,.38,.08],[.02,.45,.10],[-.01,.51,.02],[.01,.58,-.05],[0,.66,-.03]],t=>.017*(1-t)+.004,toon('#5b4a44',0,'wood'),a,16,.35,7);
  taper([[.0,.50,.03],[.02,.53,.10],[.0,.545,.165]],t=>.008*(1-t)+.003,toon('#5b4a44',0,'wood'),a,8,.2,6);taper([[.005,.57,-.045],[-.01,.575,-.10],[0,.575,-.15]],t=>.007*(1-t)+.003,toon('#5b4a44',0,'wood'),a,8,.2,6);
  const spike=[];for(let i=0;i<9;i++){const b=i/9*TAU,e=i%3?.75:.25,d=[Math.cos(b)*e,1-e*.5,Math.sin(b)*e],w=[-Math.sin(b)*.07,0,Math.cos(b)*.07];spike.push([[w[0],0,w[2]],d,[-w[0],0,-w[2]]]);}
  const tufts=[];for(const [y,z,r,n]of[[.565,.165,.075,22],[.595,-.145,.070,20],[.69,-.03,.085,28]])for(let i=0;i<n;i++){const q=Math.sqrt((i+.5)/n),b=i*2.39996,s=range(.030,.042);tufts.push({x:Math.cos(b)*q*r,y:y+(1-q*q)*.030-.02,z:z+Math.sin(b)*q*r*1.15,sx:s,sy:s,sz:s,rx:Math.sin(b)*q*.7,rz:-Math.cos(b)*q*.7,color:pick(['#2c5f52','#356b58','#47785a'])});}
  instances(sheet(spike),tufts,{parent:a,ink:.12,surf:'foliage'});
 }
 // Pampas grass, the plant of autumn evenings.
 {
  const a=group(-5.30,G,-3.60),soil=pot(0,0,0,.20,.30,'#6d4b40',a,{foot:.74,n:22}),strip=[],plume=[];
  const ribbon=(b,h,out,w,droop)=>{const n=7,L=[],R=[],s=[-Math.sin(b)*w,0,Math.cos(b)*w];for(let i=0;i<=n;i++){const t=i/n,r=.05+out*(.35*t+.65*t*t),y=soil+h*(t-droop*t*t*t),q=(1-t*t*t)*(.55+.45*Math.min(1,t*4));L.push([Math.cos(b)*r+s[0]*q,y,Math.sin(b)*r+s[2]*q]);R.push([Math.cos(b)*r-s[0]*q,y,Math.sin(b)*r-s[2]*q]);}
   for(let i=0;i<n;i++)strip.push([L[i],R[i],R[i+1]],[L[i],R[i+1],L[i+1]]);};
  for(let i=0;i<44;i++)ribbon(i*2.39996,range(.62,1.12),range(.16,.46),range(.005,.009),range(.30,.72));
  mesh(sheet(strip),toon('#7f9a62',0,'foliage'),0,0,0,a,.12);
  // Plumes: every strand combed over to the same side, as if the rain leaned on them.
  for(let i=0;i<7;i++){
   const b=i*2.39996+.7,o=range(.08,.26),h=range(1.02,1.36),dx=Math.cos(b),dz=Math.sin(b),lean=[-.05,.0,.10],top=[dx*o+lean[0],soil+h,dz*o+lean[2]];
   taper([[dx*.04,soil,dz*.04],[dx*o*.5,soil+h*.55,dz*o*.5],top],t=>.0055-.003*t,toon('#a99a68'),a,12,.12,5);
   for(let j=0;j<20;j++){const u=j/19,c=range(.6,2.4)+(j%2?.9:-.5)*(1-u),l=range(.15,.22)*(1-.35*u),wd=.0052,y0=-.17+.19*u,x0=(dx*o*.3+lean[0]*.6)*(y0/.55),z0=(dz*o*.3+lean[2]*.6)*(y0/.55);
    const p=t=>[top[0]+x0+Math.cos(c)*l*.42*t,top[1]+y0+l*(1.05*t-.80*t*t),top[2]+z0+Math.sin(c)*l*.62*t],sx=-Math.sin(c)*wd,sz=Math.cos(c)*wd,A=p(0),B=p(.4),C=p(.75),D=p(1);
    plume.push([A,[B[0]+sx,B[1],B[2]+sz],[B[0]-sx,B[1],B[2]-sz]],[[B[0]+sx,B[1],B[2]+sz],[C[0]+sx,C[1],C[2]+sz],[C[0]-sx,C[1],C[2]-sz]],[[B[0]+sx,B[1],B[2]+sz],[C[0]-sx,C[1],C[2]-sz],[B[0]-sx,B[1],B[2]-sz]],[[C[0]+sx,C[1],C[2]+sz],D,[C[0]-sx,C[1],C[2]-sz]]);}
  }
  mesh(sheet(plume),toon('#e8d9b4',.05),0,0,0,a,.10);
 }
 // Spring onions in a fishmonger's foam box: every alley has one.
 {
  const a=group(-5.20,G,-4.34),foam=toon('#e6e3d6');
  box(0,.02,0,.34,.03,.52,foam,a,.4);for(const s of[-1,1]){cbox(s*.160,.115,0,.030,.20,.54,foam,a,.6,.008);cbox(0,.115,s*.255,.30,.20,.030,foam,a,.6,.008);}
  box(0,.165,0,.29,.012,.48,toon('#2f3a35',0,'concrete'),a,.2);
  const on=[],white2=[];for(let i=0;i<5;i++)for(let j=0;j<3;j++){const x=(j-1)*.085+range(-.012,.012),z=(i-2)*.092+range(-.012,.012),n=3;
   white2.push({x,y:.195,z,color:'#e9ead0'});for(let q=0;q<n;q++){const h=range(.20,.34);on.push({x,y:.22,z,sy:h,rx:range(-.28,.28),rz:range(-.28,.28),color:pick(['#5f9a6a','#6fa86a','#4f8a66'])});}}
  const stalk=new THREE.ConeGeometry(.0085,1,6);stalk.translate(0,.5,0);instances(stalk,on,{parent:a,ink:.18});instances(new THREE.CylinderGeometry(.009,.010,.055,6),white2,{parent:a,ink:.1});
 }
 // Watering can, waiting for a day when it is needed.
 {
  const a=group(-5.24,G,-1.12,.55),tin=toon('#7fa3a6',0,'metal');
  lathe([[0,.004],[.095,.004],[.095,.02],[.088,.21],[.076,.225],[.070,.225],[.070,.19],[0,.19]],tin,0,0,0,a,18,.6);
  rod([0,.055,.085],[0,.235,.255],.013,tin,a,.4);{const h=lathe([[.012,0],[.036,.038],[0,.046]],tin,0,.232,.252,a,12,.4);h.rotation.x=.82;}
  tube([[0,.215,.045],[0,.315,.02],[0,.325,-.06],[0,.225,-.125],[0,.09,-.095]],.009,tin,a,20,.35);
 }
 // Sasanqua, clipped round, at the back corner.
 {
  const a=group(-5.45,G,-5.55,.2),c=[0,.86,0],leaf=[],flower=[];
  cbox(0,.165,0,.42,.31,.42,toon('#3d4f63',0,'concrete'),a,.8,.014);cbox(0,.315,0,.455,.045,.455,toon('#465a70',0,'concrete'),a,.6,.010);box(0,.334,0,.40,.012,.40,toon('#2f3a35',0,'concrete'),a,.1);
  taper([[0,.32,0],[.02,.48,.01],[-.01,.66,0]],()=>.022,toon('#6a5a52',0,'wood'),a,8,.4,7);
  mesh(new THREE.SphereGeometry(1,16,12),toon('#17332f',0,'foliage'),...c,a,.1).scale.set(.29,.30,.29);
  dome(leaf,c,[.315,.325,.315],300,.098,['#24524a','#2c5f52','#1f4a48','#3a6e58'],{from:-.92,droop:.35});instances(bladeGeo(.27,.10,-.10),leaf,{parent:a,surf:'foliage',ink:.2});
  const petals=[];for(let i=0;i<6;i++){const b=i/6*TAU,p=(r,s,y)=>[Math.cos(b)*r-Math.sin(b)*s,y,Math.sin(b)*r+Math.cos(b)*s];petals.push([p(.1,0,0),p(.75,.44,.26),p(1,0,.18)],[p(.1,0,0),p(1,0,.18),p(.75,-.44,.26)]);}
  for(const [b,v]of[[.4,.35],[1.5,.62],[2.7,.10],[3.6,.52],[4.7,.05],[5.4,.45],[.9,-.25],[4.1,.82],[3.1,-.35]]){const q=Math.sqrt(1-v*v),n=V(Math.cos(b)*q,v,Math.sin(b)*q),e=new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0,1,0),n));flower.push({x:n.x*.355,y:c[1]+n.y*.365,z:n.z*.355,sx:.058,sy:.058,sz:.058,rx:e.x,ry:e.y,rz:e.z,color:pick(['#c96a72','#d98a88'])});}
  instances(sheet(petals),flower,{parent:a,ink:.3,glow:.04});instances(new THREE.IcosahedronGeometry(.017,0),flower.map(f=>({...f,x:f.x*1.02,y:f.y+.004,z:f.z*1.02,sx:1,sy:1,sz:1,color:'#ffcf87'})),{parent:a,ink:.05,glow:.1});
 }

 // ================================================================ 掲示板
 {
  const g=group(3.62,G,-5.78,1.02),copper=toon('#4f8a7c',0,'metal'),copperDark=toon('#39685f',0,'metal'),timber=toon('#7c5d49',0,'wood');
  for(const s of[-1,1]){
   box(s*.60,.05,0,.17,.10,.17,toon('#7d898c',0,'concrete'),g,.5);cbox(s*.60,.98,0,.072,1.80,.072,timber,g,.8,.008);
   rod([s*.60,.96,-.03],[s*.60,.02,-.36],.021,timber,g,.4);box(s*.60,.03,-.37,.10,.06,.10,toon('#7d898c',0,'concrete'),g,.4);
  }
  // Boards run through behind; the notices are pinned to green felt in front.
  for(let i=0;i<7;i++)box(-.48+i*.16,1.20,-.012,.155,.84,.020,i%2?oldWood:timber,g,.45);
  for(const y of[.90,1.50])box(0,y,-.034,1.13,.055,.026,timber,g,.5);
  for(const y of[.775,1.625])cbox(0,y,.012,1.20,.055,.060,timber,g,.7,.008);
  box(0,1.20,.002,1.12,.80,.014,toon('#33594f'),g,.2);
  panel(0,1.20,.0095,1.12,.80,art(1.12,.80,(c,W,H)=>{c.fillStyle='#2f5a4e';c.fillRect(0,0,W,H);const q=c.createRadialGradient(W/2,-H*.35,H*.2,W/2,-H*.1,H*1.15);q.addColorStop(0,'#c9b878');q.addColorStop(.45,'#5f7f5c');q.addColorStop(1,'#234840');c.fillStyle=q;c.fillRect(0,0,W,H);},{px:136,glow:.36}),0,g,.1);
  // Gabled copper roof with standing seams.
  const slope=Math.atan2(.165,.27),len=Math.hypot(.165,.27);
  for(const s of[-1,1]){const h=new THREE.Group();h.position.set(0,1.985,0);h.rotation.x=s*slope;g.add(h);
   box(0,-.004,s*len/2,1.56,.018,len+.012,copper,h,.8);for(let i=0;i<=12;i++)box(-.768+i*.128,.012,s*len/2,.012,.018,len+.012,copperDark,h,.2);box(0,-.012,s*(len+.004),1.57,.034,.016,copperDark,h,.4);}
  {const c=cyl(0,1.990,0,.022,1.60,copperDark,g,10,.5);c.rotation.z=PI/2;}
  for(const s of[-1,1])prism([[-.22,0],[.22,0],[0,.135]],.028,timber,s*.60,1.830,0,g,.5).rotation.y=PI/2;
  box(0,1.850,0,1.30,.045,.045,timber,g,.4);
  // One small tube under the eave keeps the notices readable at night.
  box(0,1.795,.115,.62,.028,.036,iron,g,.3);box(0,1.777,.118,.56,.012,.024,toon('#ffe2ad',1.05),g,.1);for(const s of[-1,1])rod([s*.24,1.80,.10],[s*.24,1.845,.02],.007,iron,g,.1);
  panel(0,1.625,.0435,.62,.046,art(.62,.046,(c,W,H)=>{c.fillStyle='#f3e6cb';c.font=`700 ${H*.86}px ${MINCHO}`;c.textAlign='center';c.textBaseline='middle';[...'こもれび町内会掲示板'].forEach((ch,i,a)=>c.fillText(ch,W*(.5+(i-(a.length-1)/2)*.092),H*.55));},{px:320,transparent:true,glow:.35}),0,g,.02);
  const lit=(c,W,H,y0)=>{const s=c.createLinearGradient(0,0,0,H);s.addColorStop(0,`rgba(12,22,38,${y0})`);s.addColorStop(1,`rgba(12,22,38,${y0+.22})`);c.fillStyle=s;c.fillRect(0,0,W,H);};
  const pin=(c,x,y,r,col='#c9462f')=>{c.fillStyle='rgba(12,22,38,.35)';disc(c,x+r*.5,y+r*.6,r);c.fillStyle=col;disc(c,x,y,r);};
  const note=(x,y,w,h,tilt,px,draw,shade=0)=>{const m=panel(x,y,.0145+rand()*.002,w,h,art(w,h,(c,W,H)=>{draw(c,W,H);lit(c,W,H,shade);pin(c,W*.5,H*.045+2,W*.022,pick(['#c9462f','#234a72','#a9b665']));},{px,glow:.52}),0,g,.45);m.rotation.z=tilt;};
  // 秋まつり
  note(-.385,1.215,.27,.40,.012,256,(c,W,H)=>{
   wash(c,W,H,[0,'#14294a'],[.55,'#2f6086'],[.80,'#d99a5a'],[1,'#e7b777']);c.fillStyle='#f6e3b4';disc(c,W*.66,H*.27,W*.19);
   c.strokeStyle='#1a2c44';c.lineWidth=W*.012;for(let i=0;i<13;i++){const x=W*(.02+i*.08);c.beginPath();c.moveTo(x,H);c.quadraticCurveTo(x+W*.02,H*.80,x+W*(.09+.03*(i%3)),H*(.70+.05*(i%4)));c.stroke();c.fillStyle='#f3e6cb';c.save();c.translate(x+W*(.09+.03*(i%3)),H*(.70+.05*(i%4)));c.rotate(.9);c.beginPath();c.ellipse(0,0,W*.012,H*.035,0,0,TAU);c.fill();c.restore();}
   c.fillStyle='#fbf3e0';c.font=`900 ${W*.24}px ${MINCHO}`;column(c,'秋まつり',W*.24,H*.07,W*.24,1.06);
   c.fillStyle='#c9462f';c.fillRect(W*.50,H*.52,W*.44,H*.11);c.fillStyle='#fbf3e0';c.font=`700 ${W*.10}px ${MINCHO}`;c.textAlign='center';c.textBaseline='middle';c.fillText('十月十八日',W*.72,H*.577,W*.40);
  });
  // 迷い猫
  note(-.075,1.195,.28,.36,-.030,256,(c,W,H)=>{
   c.fillStyle='#f6edd6';c.fillRect(0,0,W,H);c.fillStyle='#c9462f';c.fillRect(0,0,W,H*.20);c.fillStyle='#fbf3e0';c.font=`900 ${W*.17}px ${MINCHO}`;c.textAlign='center';c.textBaseline='middle';c.fillText('迷い猫',W/2,H*.112);
   const X=W*.5,Y=H*.44,s=W*.20;c.fillStyle='#e6e0cc';c.fillRect(W*.14,H*.235,W*.72,H*.41);
   c.fillStyle='#2c3344';const ear=q=>{c.beginPath();c.moveTo(X+q*s*.92,Y-s*.15);c.lineTo(X+q*s*.86,Y-s*1.18);c.lineTo(X+q*s*.18,Y-s*.72);c.fill();};ear(-1);c.fillStyle='#d98a45';ear(1);
   c.fillStyle='#fffaf0';c.beginPath();c.ellipse(X,Y,s,s*.84,0,0,TAU);c.fill();c.save();c.clip();c.fillStyle='#2c3344';disc(c,X-s*.72,Y-s*.62,s*.62);c.fillStyle='#d98a45';disc(c,X+s*.74,Y-s*.50,s*.66);c.restore();
   c.fillStyle='#14202e';for(const q of[-1,1]){c.beginPath();c.ellipse(X+q*s*.40,Y+s*.02,s*.11,s*.15,0,0,TAU);c.fill();}c.fillStyle='#fffaf0';for(const q of[-1,1])disc(c,X+q*s*.40+s*.04,Y-s*.04,s*.045);
   c.fillStyle='#b8505a';c.beginPath();c.moveTo(X-s*.09,Y+s*.22);c.lineTo(X+s*.09,Y+s*.22);c.lineTo(X,Y+s*.33);c.fill();c.strokeStyle='#14202e';c.lineWidth=W*.008;c.beginPath();c.arc(X-s*.13,Y+s*.34,s*.13,0,PI);c.stroke();c.beginPath();c.arc(X+s*.13,Y+s*.34,s*.13,0,PI);c.stroke();
   for(const q of[-1,1])for(let i=0;i<3;i++){c.beginPath();c.moveTo(X+q*s*.55,Y+s*(.22+i*.10));c.lineTo(X+q*s*1.25,Y+s*(.12+i*.20));c.stroke();}
   c.fillStyle='#22364a';c.font=`700 ${W*.105}px ${MINCHO}`;c.fillText('小春（三毛・めす）',W/2,H*.735,W*.88);c.font=`700 ${W*.075}px ${MINCHO}`;c.fillText('見かけた方は',W/2,H*.835);c.fillText('こもれびマートまで',W/2,H*.915);
  });
  // 俳句の会
  note(.205,1.245,.21,.42,.018,256,(c,W,H)=>{
   wash(c,W,H,[0,'#8fb0b4'],[.30,'#e9e2c8'],[1,'#f3e6cb']);c.strokeStyle='rgba(35,74,114,.38)';c.lineWidth=W*.008;for(let i=0;i<16;i++){const x=W*((i*.618)%1),y=H*((i*.377)%.8);c.beginPath();c.moveTo(x,y);c.lineTo(x-W*.03,y+H*.13);c.stroke();}
   c.fillStyle='#16253a';c.font=`900 ${W*.155}px ${MINCHO}`;column(c,'秋雨や',W*.82,H*.09,W*.155,1.10);column(c,'猫も客なり',W*.55,H*.17,W*.155,1.10);column(c,'軒の下',W*.28,H*.40,W*.155,1.10);
   c.fillStyle='#c9462f';c.fillRect(W*.21,H*.665,W*.14,W*.14);c.fillStyle='#fbf3e0';c.font=`700 ${W*.10}px ${MINCHO}`;c.textAlign='center';c.textBaseline='middle';c.fillText('雨',W*.28,H*.665+W*.072);
   c.fillStyle='#234a72';c.fillRect(0,H*.80,W,H*.20);c.fillStyle='#f3e6cb';c.font=`700 ${W*.15}px ${MINCHO}`;c.fillText('俳句の会',W/2,H*.862);c.font=`700 ${W*.085}px ${MINCHO}`;c.fillText('第二土曜 集会所',W/2,H*.945,W*.9);
  });
  // 清掃の日
  note(.440,1.330,.20,.25,-.020,240,(c,W,H)=>{
   c.fillStyle='#cfdcc0';c.fillRect(0,0,W,H);c.fillStyle='#2c5f52';c.font=`900 ${W*.21}px ${MINCHO}`;c.textAlign='center';c.textBaseline='middle';c.fillText('清掃の日',W/2,H*.23,W*.9);
   c.save();c.translate(W*.64,H*.62);c.rotate(.5);c.fillStyle='#7a5540';c.fillRect(-W*.012,-H*.27,W*.024,H*.36);c.fillStyle='#b98a4e';c.beginPath();c.moveTo(-W*.05,H*.08);c.lineTo(W*.05,H*.08);c.lineTo(W*.11,H*.24);c.lineTo(-W*.11,H*.24);c.fill();c.restore();
   c.fillStyle='#c9462f';leafMark(c,W*.22,H*.78,W*.07,.6);c.fillStyle='#d99a48';leafMark(c,W*.36,H*.84,W*.06,-.7);c.fillStyle='#2c5f52';c.font=`700 ${W*.105}px ${MINCHO}`;c.textAlign='left';c.fillText('第一日曜',W*.07,H*.47);c.fillText('朝八時',W*.07,H*.60);
  });
  // 火の用心
  note(.440,1.030,.16,.24,.035,212,(c,W,H)=>{c.fillStyle='#b9513e';c.fillRect(0,0,W,H);c.strokeStyle='#f3e6cb';c.lineWidth=W*.025;c.strokeRect(W*.07,H*.09,W*.86,H*.85);c.fillStyle='#fbf3e0';c.font=`900 ${W*.36}px ${MINCHO}`;column(c,'火の',W*.72,H*.16,W*.33,1.1);column(c,'用心',W*.30,H*.36,W*.36,1.1);},.10);
 }

 // ================================================================ 店の裏
 {
  // Bottle crates.
  const names={};const crate=(x,y,z,color,ry,bottles)=>{
   const g=group(x,y,z,ry),m=toon(color),W=.44,H=.29,D=.34;names[color]??=art(.26,.085,(c,w,h)=>{c.fillStyle='#f3e6cb';c.font=`700 ${h*.74}px ${GOTHIC}`;c.textAlign='center';c.textBaseline='middle';c.fillText('こもれび酒店',w/2,h*.55,w*.96);},{px:176,transparent:true});
   box(0,.012,0,W-.02,.022,D-.02,m,g,.3);
   for(const sx of[-1,1])for(const sz of[-1,1])box(sx*(W/2-.019),H/2,sz*(D/2-.019),.038,H,.038,m,g,.5);
   for(const s of[-1,1]){box(0,.125,s*(D/2-.012),W-.07,.13,.016,m,g,.5);box(0,H-.022,s*(D/2-.014),W-.07,.044,.022,m,g,.5);box(0,.03,s*(D/2-.014),W-.07,.06,.020,m,g,.3);
    box(s*(W/2-.012),.105,0,.016,.17,D-.07,m,g,.5);box(s*(W/2-.014),H-.022,0,.022,.044,D-.07,m,g,.5);panel(0,.125,s*(D/2-.0035),.26,.085,names[color],s>0?0:PI,g,.02);}
   for(let i=1;i<4;i++)box(-W/2+i*W/4,.13,0,.008,.20,D-.05,m,g,.1);for(let i=1;i<3;i++)box(0,.13,-D/2+i*D/3,W-.05,.20,.008,m,g,.1);
   if(bottles)for(let i=0;i<4;i++)for(let j=0;j<3;j++){if((i*5+j*3)%7===0)continue;lathe([[.034,0],[.034,.155],[.030,.18],[.013,.225],[.012,.275],[.015,.278],[.015,.29],[0,.29]],toon((i+j)%4?'#5a3f30':'#3f6a58'),(i-1.5)*W/4*.93,.024,(j-1)*D/3*.92,g,10,.25,false);}
  };
  crate(1.52,G,-5.47,'#c08d45',0);crate(1.53,G+.29,-5.47,'#c08d45',.03);crate(1.515,G+.58,-5.47,'#2f5f86',-.05,true);crate(2.02,G,-5.49,'#2f5f86',.05,true);
  // Bamboo broom, resting on the crates.
  {const g=group(1.03,G,-5.44);g.rotation.z=-.262;const b=toon('#a99058',0,'wood');rod([0,.10,0],[0,1.62,0],.0125,b,g,.4);for(const y of[.55,.86,1.15,1.42])cyl(0,y,0,.0142,.008,toon('#8a7444'),g,8,.1);
   const tw=[];for(let i=0;i<40;i++){const a=i*2.39996,q=Math.sqrt((i+.5)/40);tw.push({x:Math.cos(a)*q*.020,y:.44,z:Math.sin(a)*q*.020,sx:1,sy:range(.40,.455),sz:1,rx:-Math.sin(a)*q*.16,rz:Math.cos(a)*q*.26,color:pick(['#8a7048','#6f5a40','#a08656'])});}
   const t=new THREE.CylinderGeometry(.0022,.0036,1,4);t.translate(0,-.5,0);instances(t,tw,{parent:g,ink:.10});for(const y of[.41,.34])cyl(0,y,0,.033+(.41-y)*.13,.012,toon('#40372f'),g,10,.3);}
  // Two cones, nested.
  {const g=group(2.72,G,-5.98,.3),o=toon('#c4603f'),w=toon('#e8dcc0');cbox(0,.018,0,.36,.034,.36,iron,g,.6,.010);
   for(const y of[0,.085]){lathe([[.128,0],[.062,.30]],o,0,.034+y,0,g,18,.5);}
   lathe([[.0995,0],[.0785,.095]],w,0,.034+.085+.13,0,g,18,.2);lathe([[.064,0],[.030,.155],[.022,.163],[0,.163]],o,0,.034+.085+.292,0,g,18,.5);}
  // Standing tap, its hose, and a bucket that has filled by itself.
  {const g=group(-3.72,G,-5.62,PI+.35),stone=toon('#8b979a',0,'concrete'),hose=toon('#4f8f86');
   cbox(0,.02,.20,.52,.06,.62,stone,g,.6,.014);box(0,.049,.24,.40,.006,.42,toon('#51626b',0,'concrete'),g,.4);cbox(0,.47,-.02,.115,.86,.115,stone,g,.8,.012);
   {const n=cyl(0,.74,.075,.013,.10,steel,g,10,.3);n.rotation.x=PI/2;tube([[0,.74,.10],[0,.742,.142],[0,.722,.160],[0,.690,.160]],.012,steel,g,10,.3);cyl(0,.768,.105,.007,.045,steel,g,8,.2);box(0,.792,.105,.066,.011,.013,steel,g,.3);}
   rod([.055,.62,.0],[.150,.632,.0],.010,steel,g,.3);
   for(let i=0;i<5;i++){const m=mesh(new THREE.TorusGeometry(.150+.010*(i%3),.0105,7,30),hose,.075+i*.0165,.485-.010*(i%3),.0,g,.25);m.rotation.y=PI/2;m.rotation.x=.04*(i-2);}
   tube([[.145,.35,.05],[.150,.22,.16],[.17,.078,.27],[.26,.066,.40],[.20,.066,.50],[.05,.066,.50]],.0105,hose,g,30,.25);
   lathe([[0,.004],[.098,.004],[.102,.012],[.135,.225],[.144,.232],[.144,.242],[.130,.242],[.122,.19]],toon('#5f8fae'),0,.052,.225,g,24,.7);cyl(0,.052+.196,.225,.125,.004,toon('#2b5876',.02),g,20,.1);
   tube([[-.142,.285,.225],[-.150,.20,.29],[-.08,.15,.385],[.08,.15,.385],[.150,.20,.29],[.142,.285,.225]],.0055,steel,g,24,.2);}
 }

 // ================================================================ 三毛猫
 // Modelled as one soft volume (smooth-blended ellipsoids, meshed once), so that the light
 // rolls over it unbroken; the three colours of fur are laid on by position.
 const cat=(()=>{
  const at=V(-1.02,G+.016,1.22),yaw=.34,S=1.16,g=group(at.x,at.y,at.z,yaw);g.scale.setScalar(S);
  const HEAD=1.09,neck=V(0,.272,.032),head=new THREE.Group();head.position.copy(neck);head.scale.setScalar(HEAD);head.rotation.set(-.05,.36,.07,'YXZ');g.add(head);head.updateMatrix();
  const toHead=head.matrix.clone().invert();
  const ell=(p,c,r)=>{const x=p.x-c[0],y=p.y-c[1],z=p.z-c[2],a=Math.hypot(x/r[0],y/r[1],z/r[2]),b=Math.hypot(x/r[0]/r[0],y/r[1]/r[1],z/r[2]/r[2]);return a*(a-1)/Math.max(b,1e-6);};
  const cap=(p,a,b,ra,rb)=>{const bx=b[0]-a[0],by=b[1]-a[1],bz=b[2]-a[2],x=p.x-a[0],y=p.y-a[1],z=p.z-a[2],t=Math.min(1,Math.max(0,(x*bx+y*by+z*bz)/(bx*bx+by*by+bz*bz)));return Math.hypot(x-bx*t,y-by*t,z-bz*t)-(ra+(rb-ra)*t);};
  const mix=(a,b,k2)=>{const h=Math.max(k2-Math.abs(a-b),0)/k2;return Math.min(a,b)-h*h*k2*.25;};
  const h=V();
  function sdf(p){
   const m=V(Math.abs(p.x),p.y,p.z); // the body is symmetrical, the head is not
   let d=ell(p,[0,.115,-.075],[.112,.112,.122]);d=mix(d,cap(p,[0,.13,-.06],[0,.246,.014],.094,.066),.05);
   d=mix(d,ell(m,[.074,.078,-.012],[.050,.076,.088]),.030);d=mix(d,ell(p,[0,.205,.040],[.058,.080,.044]),.035);
   d=mix(d,cap(m,[.034,.180,.050],[.032,.026,.070],.026,.0215),.018);d=mix(d,ell(m,[.032,.015,.084],[.0245,.018,.033]),.010);d=mix(d,ell(m,[.088,.014,.058],[.022,.017,.040]),.012);
   h.copy(p).applyMatrix4(toHead);const q=V(Math.abs(h.x),h.y,h.z);
   let e=ell(h,[0,.052,.012],[.081,.067,.068]);e=mix(e,ell(q,[.036,.032,.042],[.038,.030,.034]),.020);e=mix(e,ell(q,[.0125,.026,.070],[.0185,.0145,.016]),.012);e=mix(e,ell(h,[0,.012,.060],[.016,.012,.014]),.012);
   d=mix(d,e*HEAD,.026);return Math.max(d,.003-p.y);
  }
  // Naive surface nets.
  const cell=.0085,lo=V(-.150,-.012,-.215),n=[36,51,42],idx=(i,j,l)=>i+n[0]*(j+n[1]*l),val=new Float32Array(n[0]*n[1]*n[2]),vid=new Int32Array(val.length).fill(-1),pos=[],nor=[],tri=[],p=V();
  for(let l=0;l<n[2];l++)for(let j=0;j<n[1];j++)for(let i=0;i<n[0];i++)val[idx(i,j,l)]=sdf(p.set(lo.x+i*cell,lo.y+j*cell,lo.z+l*cell));
  for(let l=0;l<n[2]-1;l++)for(let j=0;j<n[1]-1;j++)for(let i=0;i<n[0]-1;i++){
   const c=[0,0,0];let hits=0;const v=(a,b,q)=>val[idx(i+a,j+b,l+q)];
   for(let a=0;a<2;a++)for(let b=0;b<2;b++){
    for(const [A,B,x,y,z,ax]of[[v(0,a,b),v(1,a,b),0,a,b,0],[v(a,0,b),v(a,1,b),a,0,b,1],[v(a,b,0),v(a,b,1),a,b,0,2]])if(A<0!==B<0){const t=A/(A-B);c[0]+=x+(ax===0?t:0);c[1]+=y+(ax===1?t:0);c[2]+=z+(ax===2?t:0);hits++;}}
   if(!hits)continue;p.set(lo.x+(i+c[0]/hits)*cell,lo.y+(j+c[1]/hits)*cell,lo.z+(l+c[2]/hits)*cell);vid[idx(i,j,l)]=pos.length/3;pos.push(p.x,p.y,p.z);
   const E=.002,x=p.x,y=p.y,z=p.z,gx=sdf(V(x+E,y,z))-sdf(V(x-E,y,z)),gy=sdf(V(x,y+E,z))-sdf(V(x,y-E,z)),gz=sdf(V(x,y,z+E))-sdf(V(x,y,z-E)),L=Math.hypot(gx,gy,gz)||1;nor.push(gx/L,gy/L,gz/L);
  }
  const step=[[1,0,0],[0,1,0],[0,0,1]];
  for(let l=1;l<n[2]-1;l++)for(let j=1;j<n[1]-1;j++)for(let i=1;i<n[0]-1;i++)for(let a=0;a<3;a++){
   const A=val[idx(i,j,l)],d=step[a],B=val[idx(i+d[0],j+d[1],l+d[2])];if(A<0===B<0)continue;const u=step[(a+1)%3],w=step[(a+2)%3];
   const q=[vid[idx(i-u[0]-w[0],j-u[1]-w[1],l-u[2]-w[2])],vid[idx(i-w[0],j-w[1],l-w[2])],vid[idx(i,j,l)],vid[idx(i-u[0],j-u[1],l-u[2])]];if(q.some(x=>x<0))continue;
   A<0?tri.push(q[0],q[1],q[2],q[0],q[2],q[3]):tri.push(q[0],q[2],q[1],q[0],q[3],q[2]);
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));geo.setIndex(tri);
  // Fur. Positions are taken back into the cat's own frame, and the head's, before painting.
  const f=v=>v.toFixed(5),vec=a=>`vec3(${a.map(f).join()})`,E=toHead.elements;
  const patch=(q,c,r)=>`length((${q}-${vec(c)})/${vec(r)})`;
  registerSurface('props_cat',`
 vec3 w=(s.p-${vec([at.x,at.y,at.z])})/${f(S)};vec3 q=vec3(${f(Math.cos(yaw))}*w.x-${f(Math.sin(yaw))}*w.z,w.y,${f(Math.sin(yaw))}*w.x+${f(Math.cos(yaw))}*w.z);
 vec3 h=mat3(${vec([E[0],E[1],E[2]])},${vec([E[4],E[5],E[6]])},${vec([E[8],E[9],E[10]])})*q+${vec([E[12],E[13],E[14]])};
 float r=(vnoise(vec2(q.x+q.z,q.y)*62.)-.5)*.30,face=step(-.012,h.y)*step(.240,q.y);
 float ginger=mix(min(${patch('q',[.10,.215,-.07],[.085,.085,.090])},${patch('q',[-.10,.10,-.12],[.070,.080,.070])}),${patch('h',[.062,.092,.012],[.060,.060,.085])},face);
 float black=mix(min(${patch('q',[-.075,.225,-.075],[.080,.075,.075])},${patch('q',[.125,.085,-.055],[.065,.066,.075])}),${patch('h',[-.070,.100,-.004],[.056,.058,.080])},face);
 ginger=min(ginger,length((q-vec3(.0,.035,-.20))/vec3(.12,.06,.09)));
 vec3 G=vec3(.50,.185,.050)*(.86+.24*step(.5,fract(q.y*34.+r*1.2+q.z*8.))),K=vec3(.028,.034,.055);
 c=mix(c,G,1.-smoothstep(.93,1.0,ginger+r));c=mix(c,K,1.-smoothstep(.93,1.0,black+r));
 float band=q.y-.231-.10*(q.z-.03);c=mix(c,vec3(.52,.055,.028),(1.-smoothstep(.0052,.0062,abs(band)))*(1.-face));
 c*=.93+.09*vnoise(vec2(q.x*160.+q.z*90.,q.y*46.))*s.fine;`);
  const fur=toon('#dcd0b8',.13,'props_cat'),night=toon('#141a28'),blush=toon('#c4716a',.08);
  mesh(geo,fur,0,0,0,g,.75);
  // Ears: soft cones, pink inside. One of them listens to the rain.
  const ears=[-1,1].map(s=>{const e=new THREE.Group();e.position.set(s*.045,.092,.006);e.rotation.set(-.10,s*.30,-s*.26,'ZYX');head.add(e);
   const c=new THREE.ConeGeometry(.037,.070,12,3);c.translate(0,.024,0);const m=mesh(c,fur,0,0,0,e,.5);m.scale.z=.46;
   const i=new THREE.ConeGeometry(.024,.048,10,1);i.translate(0,.020,0);mesh(i,blush,0,0,.0075,e,.1).scale.z=.42;return e;});animated(ears[1]);
  // The face is laid on the finished skin: walk in along z until we touch it.
  const skin=(x,y)=>{for(let z=.12;z>0;z-=.0004)if(sdf(p.set(x,y,z).applyMatrix4(head.matrix))<0)return z;return 0;};
  // Eyes: wide dark pupils in a ring of amber, each with one lit window in it.
  for(const s of[-1,1]){const ex=s*.0345,ey=.0500,z0=skin(ex,ey),slope=(skin(ex+.004,ey)-skin(ex-.004,ey))/.008,tilt=(skin(ex,ey+.004)-skin(ex,ey-.004))/.008;
   const e=new THREE.Group();e.position.set(ex,ey,z0-.0012);e.rotation.set(Math.atan(tilt),-Math.atan(slope),s*.10,'YXZ');head.add(e);
   const ball=(r,m,x,y,z,ink=.02)=>{const o=mesh(new THREE.SphereGeometry(1,16,12),m,x,y,z,e,ink);o.scale.set(...r);o.castShadow=false;};
   ball([.0150,.0140,.0034],night,0,.0010,0,.1);ball([.0136,.0122,.0044],toon('#b98a3c',.26),0,-.0004,0);ball([.0112,.0114,.0050],toon('#080c14'),0,.0008,.0003);
   ball([.0030,.0034,.0016],toon('#fff0cf',.9),.0040,.0042,.0044);ball([.0014,.0015,.0010],toon('#fff0cf',.5),-.0040,-.0044,.0046);}
  {const z=skin(0,.034);prism([[-.0068,.0034],[.0068,.0034],[.0019,-.0042],[-.0019,-.0042]],.005,blush,0,.0345,z,head,.1);
   for(const s of[-1,1])tube([[0,.0300,skin(0,.030)+.0004],[0,.0245,skin(0,.0245)+.0004],[s*.0065,.0195,skin(.0065,.0195)+.0004],[s*.0140,.0215,skin(.014,.0215)+.0004]],.0011,night,head,12,.02);}
  for(const s of[-1,1])for(let i=0;i<3;i++)rod([s*.024,.026-i*.004,.070],[s*(.090+.004*i),.036-i*.014,.052],.0006,toon('#f3e6cb',.15),head,0);
  // A collar and a bell: somebody misses her.
  {const zAt=(x,y)=>{for(let z=.16;z>-.1;z-=.0005)if(sdf(p.set(x,y,z))<0)return z;return 0;},by=.2190,bz=zAt(.004,by);
   mesh(new THREE.SphereGeometry(.0105,12,9),toon('#d9b45a',.12,'metal'),.004,by-.002,bz+.006,g,.3);box(.004,by-.006,bz+.0155,.011,.0022,.003,night,g,0);}
  // Tail laid round the feet; its last third has thoughts of its own.
  registerSurface('props_tail',`vec3 w=(s.p-${vec([at.x,at.y,at.z])})/${f(S)};float b=length(w.xz-vec2(-.02,-.02));float a=atan(w.z,w.x);c=mix(vec3(.48,.180,.050),vec3(.028,.034,.055),smoothstep(-.12,.0,sin(a*7.+.6)));`);
  const tail=toon('#dcd0b8',.10,'props_tail');
  taper([[.030,.050,-.170],[.105,.030,-.150],[.150,.024,-.070],[.152,.023,.020],[.118,.022,.090]],t=>.0225-.002*t,tail,g,20,.5,9);
  const tip=group(.118,.022,.090,0,g);taper([[0,0,0],[-.040,0,.030],[-.090,.001,.040],[-.135,.004,.030]],t=>.0205*Math.sqrt(Math.max(0,1-Math.pow(Math.max(0,(t-.72)/.28),2))),tail,tip,16,.5,9);mesh(new THREE.SphereGeometry(.0204,10,8),tail,0,0,0,tip,.05);animated(tip);
  return{ear:ears[1],tip,base:ears[1].rotation.clone()};
 })();
 // Someone has put down cardboard for her, and a dish.
 cbox(-1.02,G+.008,1.205,.50,.016,.42,toon('#b08a62'),world,.5,.004).rotation.y=.28;
 lathe([[.030,0],[.034,.008],[.062,.020],[.064,.024],[.058,.022],[.030,.010],[0,.010]],toon('#a9b8b4'),-.62,G,1.33,world,20,.5);{const b=mesh(new THREE.TorusGeometry(.0605,.0022,5,24),toon('#2f5f86'),-.62,G+.0225,1.33,world,.05);b.rotation.x=PI/2;}

 return{update(t){
  // Ear and tail-tip: long stillness, then a quick double flick.
  const flick=(p,s)=>{const q=(t+s)%p;return q<.9?Math.sin(q/.9*PI*2)*Math.sin(q/.9*PI):0;};
  cat.ear.rotation.z=cat.base.z-.22*Math.abs(flick(7.3,2));cat.ear.rotation.y=cat.base.y+.30*flick(7.3,2);
  cat.tip.rotation.y=.16*Math.sin(t*.7)+.34*flick(5.9,0);
  const q=t%17,f=Math.min(1,q/5.2),s=THREE.MathUtils.smoothstep(q,0,.5)*(1-THREE.MathUtils.smoothstep(q,16.4,17));
  falling.scale.setScalar(Math.max(s,.001));falling.position.set(3.86+.20*Math.sin(f*7.)*(1-f)+f*.12,1.30-(1.30-.216)*f,-2.55+.24*Math.cos(f*6.2)*(1-f)+f*.62);
  falling.rotation.set((1-f)*.55*Math.sin(f*17.),f*5.4,(1-f)*.6*Math.cos(f*14.));
 }};
}
