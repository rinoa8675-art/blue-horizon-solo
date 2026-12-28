/* Blue Horizon original procedural visual-only carrack-inspired game ship.
 * Three.js 0.170.0 injected, no network, no vendor or runtime assets required.
 * A stylized period-inspired ship, not an archaeological reconstruction.
 * Axes: bow -Z, stern +Z; waterline Y=0. No navigation/weapon/physics logic.
 */
const LODS=Object.freeze({
 high:{length:42,cross:16,sailU:20,sailV:16,tube:5,railStep:.60,rig:10,props:true,detail:true,tex:512},
 medium:{length:30,cross:12,sailU:16,sailV:13,tube:5,railStep:.8,rig:8,props:true,detail:false,tex:256},
 low:{length:18,cross:8,sailU:9,sailV:8,tube:4,railStep:1.25,rig:5,props:false,detail:false,tex:256}
});
const stations=[
 [-9.7,.055,-.15,2.45],[-8.9,.92,-1.05,2.35],[-7.65,1.85,-1.72,2.16],
 [-5.9,2.70,-2.03,1.80],[-3.2,3.22,-2.20,1.52],[0,3.35,-2.28,1.43],
 [3.1,3.1,-2.07,1.62],[5.5,2.58,-1.58,2.02],[7.1,2.16,-.92,2.62],
 [8.25,1.78,-.65,3.03]
];
const palette={
 hull:[0x100b08,0x815031],deck:[0x9c7346,0xcfa16a],dark:[0x3a2115,0x65422a],
 gold:[0x98723a,0xd4ad59],paint:[0x66321d,0x9a4d34],cloth:[0xc5ae7c,0xf1e3bb]
};
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>t*t*(3-2*t);
const hash=(x,y,seed=0)=>{let h=Math.imul(x|0,73856093)^Math.imul(y|0,19349663)^Math.imul(seed|0,83492791);h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return ((h^(h>>>16))>>>0)/4294967296;};
function gradientNoise(x,y,seed){const i=Math.floor(x),j=Math.floor(y),u=smooth(x-i),v=smooth(y-j);return mix(mix(hash(i,j,seed),hash(i+1,j,seed),u),mix(hash(i,j+1,seed),hash(i+1,j+1,seed),u),v);}
function station(z){
 if(z<=stations[0][0])return stations[0];if(z>=stations.at(-1)[0])return stations.at(-1);
 let i=0;while(z>stations[i+1][0])i++;
 const a=stations[i],b=stations[i+1],t=(z-a[0])/(b[0]-a[0]),p0=stations[Math.max(0,i-1)],p3=stations[Math.min(stations.length-1,i+2)];
 const interp=k=>{const m0=(b[k]-p0[k])/(b[0]-p0[0])*(b[0]-a[0]),m1=(p3[k]-a[k])/(p3[0]-a[0])*(b[0]-a[0]);const t2=t*t,t3=t2*t;return (2*t3-3*t2+1)*a[k]+(t3-2*t2+t)*m0+(-2*t3+3*t2)*b[k]+(t3-t2)*m1;};
 return [z,Math.max(.045,interp(1)),interp(2),interp(3)];
}
export function shipHullPoint(z,t,side=1){
 const [,w,k,d]=station(z),q=clamp(t,0,1);
 const x=side*w*Math.pow(Math.sin(Math.PI*q/2),.67)*(1+.045*Math.sin(Math.PI*q)-.035*q);
 return [x,mix(k,d,q),z];
}
const deckY=z=>station(z)[3];
const deckWidth=z=>Math.abs(shipHullPoint(z,1,1)[0]);
function texture(THREE,size,kind,seed=11){
 const w=size,h=kind==='cloth'||kind==='emblem'?size:Math.max(128,size/2),data=new Uint8Array(w*h*4),rgb=kind==='deck'?[181,139,88]:kind==='hull'?[119,72,40]:kind==='cloth'||kind==='emblem'?[231,211,165]:kind==='flag'?[240,225,198]:[113,75,45];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=(x+.5)/w,v=(y+.5)/h,n=gradientNoise(u*14,v*12,seed),micro=hash(x,y,seed)-.5;let shade=1;
  if(kind==='cloth'||kind==='emblem'||kind==='flag'){
   const panel=u*6,panelId=Math.floor(panel),seam=Math.min(panel%1,1-panel%1),edge=Math.min(u,v,1-u,1-v);
   shade=.91+.08*n+.022*Math.sin(x*Math.PI*.86)*Math.cos(y*Math.PI*.82)+.045*micro+.045*(hash(panelId,7,seed)-.5);
   if(seam<.012)shade*=.68+.25*seam/.012;if(edge<.012)shade*=.77;
  }else{
   const rows=kind==='deck'?14:11,p=v*rows,row=Math.floor(p),line=Math.min(p%1,1-p%1),seg=(u*5+hash(row,14,seed)*.8)%1,joint=Math.min(seg,1-seg);
   const grain=Math.sin(v*h*.65+6*gradientNoise(u*4,v*39,seed)+.7*Math.sin(u*12+v*19))*.05+Math.sin(v*h*1.45+gradientNoise(u*12,v*80,seed)*5)*.028;
   shade=.88+.14*n+.14*(hash(row,5,seed)-.5)+grain+.055*micro;
   if(line<.022)shade*=.33+.48*line/.022;else if(line<.06)shade*=1.13;
   if(joint<.009&&line>.02)shade*=.55;
  }
  let r=rgb[0]*shade,g=rgb[1]*shade,b=rgb[2]*shade;
  // Original abstract compass rose: restrained faded rust motif on the main sail.
  if(kind==='emblem'){
   const dx=(u-.5)/.125,dy=(v-.5)/.125,rr=Math.hypot(dx,dy),angle=Math.atan2(dy,dx);
   if(Math.abs(rr-.84)<.045||rr<.11||(rr<.73&&rr<(.26+.46*Math.pow(Math.abs(Math.cos(4*angle)),10)))){const k=.65+.09*n;r=mix(r,142,k);g=mix(g,67,k);b=mix(b,43,k);}
  }
  const i=(y*w+x)*4;data[i]=clamp(Math.round(r),0,255);data[i+1]=clamp(Math.round(g),0,255);data[i+2]=clamp(Math.round(b),0,255);data[i+3]=255;
 }
 const tex=new THREE.DataTexture(data,w,h,THREE.RGBAFormat,THREE.UnsignedByteType);
 tex.colorSpace=THREE.SRGBColorSpace;tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearMipmapLinearFilter;tex.generateMipmaps=true;tex.anisotropy=4;tex.needsUpdate=true;tex.name='Original procedural '+kind;return tex;
}
function geometry(THREE,positions,indices,uvs,colors=null){
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));if(colors)g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();g.computeBoundingSphere();return g;
}
function grid(THREE,nu,nv,point,{reverse=false,colors=null}={}){
 const p=[],uv=[],idx=[],c=colors?[]:null;
 for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){const u=i/nu,v=j/nv,pos=point(u,v);p.push(...pos);uv.push(u,v);if(colors)c.push(...colors(u,v,pos));}
 for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){const a=j*(nu+1)+i,b=a+1,d=(j+1)*(nu+1)+i,e=d+1;if(reverse)idx.push(a,d,b,b,d,e);else idx.push(a,b,d,b,e,d);}
 return geometry(THREE,p,idx,uv,c);
}
function painter(THREE,lod){
 const tubeFactor=lod.props?(lod.detail?.82:.70):.47;const buckets=new Map(),tmp=new THREE.Matrix4(),q=new THREE.Quaternion(),v=new THREE.Vector3(),s=new THREE.Vector3(),e=new THREE.Euler();
 const add=(material,g,position=[0,0,0],rotation=[0,0,0],scale=[1,1,1])=>{
  const key=material.name;if(!buckets.has(key))buckets.set(key,{material,positions:[],normals:[],uvs:[],colors:[],indices:[]});
  const b=buckets.get(key);v.set(...position);e.set(...rotation);q.setFromEuler(e);s.set(...scale);tmp.compose(v,q,s);
  // Geometry is owned by this builder; preserve vertex reuse in material batches.
  g.applyMatrix4(tmp);const offset=b.positions.length/3;
  const pa=g.getAttribute('position'),na=g.getAttribute('normal'),ua=g.getAttribute('uv'),ca=g.getAttribute('color');
  for(let i=0;i<pa.count;i++){b.positions.push(pa.getX(i),pa.getY(i),pa.getZ(i));b.normals.push(na?na.getX(i):0,na?na.getY(i):1,na?na.getZ(i):0);b.uvs.push(ua?ua.getX(i):0,ua?ua.getY(i):0);b.colors.push(ca?ca.getX(i):1,ca?ca.getY(i):1,ca?ca.getZ(i):1);}
  if(g.index){for(let i=0;i<g.index.count;i++)b.indices.push(g.index.getX(i)+offset);}else for(let i=0;i<pa.count;i++)b.indices.push(i+offset);g.dispose();
 };
 const box=(m,dim,pos,rot=[0,0,0])=>add(m,new THREE.BoxGeometry(...dim),pos,rot);
 const sphere=(m,pos,r,scale=[1,1,1],seg=10)=>add(m,new THREE.SphereGeometry(r,seg,Math.max(5,Math.floor(seg/2))),pos,[0,0,0],scale);
 const tube=(m,pts,r,segments=16,radial=5)=>{
  if(pts.length<2)return;
  const curve=pts.length===2?new THREE.LineCurve3(new THREE.Vector3(...pts[0]),new THREE.Vector3(...pts[1])):new THREE.CatmullRomCurve3(pts.map(x=>new THREE.Vector3(...x)),false,'centripetal');
  add(m,new THREE.TubeGeometry(curve,Math.max(1,Math.round(segments*tubeFactor)),r,Math.max(3,Math.min(lod.tube,radial)),false));
 };
 const link=(m,a,b,r0,r1=r0,seg=6)=>{
  const va=new THREE.Vector3(...a),vb=new THREE.Vector3(...b),delta=vb.clone().sub(va),length=delta.length();if(length<1e-4)return;
  const x=new THREE.CylinderGeometry(r1,r0,length,seg,1,r0<=.12&&r1<=.12);const qq=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());const ee=new THREE.Euler().setFromQuaternion(qq);add(m,x,va.add(vb).multiplyScalar(.5).toArray(),[ee.x,ee.y,ee.z]);
 };
 const finish=()=>{
  const parts=[];
  for(const [,b] of buckets){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(b.positions,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(b.normals,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(b.uvs,2));if(b.material.vertexColors)g.setAttribute('color',new THREE.Float32BufferAttribute(b.colors,3));g.setIndex(b.indices);g.computeBoundingSphere();parts.push({geometry:g,material:b.material});}
  return parts;
 };
 return {add,box,sphere,tube,link,finish};
}
function materials(THREE,size){
 const tex={hull:texture(THREE,size,'hull'),deck:texture(THREE,size,'deck'),cloth:texture(THREE,size,'cloth'),emblem:texture(THREE,size,'emblem'),flag:texture(THREE,128,'flag')};
 const mat=(name,color,roughness=1,extra={})=>new THREE.MeshStandardMaterial({name,color,roughness,...extra});
 return {tex,hull:mat('hull shell',0xffffff,.88,{map:tex.hull,vertexColors:true,side:THREE.DoubleSide}),
 deck:mat('oiled deck planks',0xffffff,.82,{map:tex.deck,side:THREE.DoubleSide}),
 beam:mat('dark oak framing',0x50321e,.87),oak:mat('warm oak trim',0x945f32,.83),
 gold:mat('old brass gilding',0xb58a40,.56,{metalness:.28}),paint:mat('russet paint',0x823e2a,.76),
 black:mat('tarred timber',0x291e18,.94),rope:mat('natural hemp',0xbba273,.96),
 darkrope:mat('dark rigging',0x5e4b34,.96),cloth:mat('woven linen',0xffffff,.95,{map:tex.cloth,side:THREE.DoubleSide}),
 emblem:mat('compass linen',0xffffff,.95,{map:tex.emblem,side:THREE.DoubleSide}),
 glass:mat('amber glass',0x7eaaa8,.38,{metalness:.1,emissive:0x213833,emissiveIntensity:.2}),
 lantern:mat('lantern glass',0xf8bb69,.42,{emissive:0xa25c15,emissiveIntensity:.6})};
}
function buildHull(THREE,p,m,q){
 const z0=stations[0][0],z1=stations.at(-1)[0],length=z1-z0;
 const hullColor=(u,v,pos)=>{const wet=clamp((pos[1]+.95)/1.25,0,1),top=.87+.13*v,vari=.98+.035*Math.sin(u*22);return [mix(.49,1,wet)*top*vari,mix(.42,1,wet)*top*vari,mix(.36,1,wet)*top*vari];};
 for(const side of [-1,1]){
  p.add(m.hull,grid(THREE,q.length,q.cross,(u,v)=>shipHullPoint(z0+length*u,v,side),{reverse:side===1,colors:hullColor}));
  // Wide dark wales and warm decorative rails follow the curved longitudinal hull.
  for(const [t,r,mat] of [[.48,.085,m.beam],[.70,.095,m.black],[.865,.09,m.oak],[.955,.095,m.gold]]){
   const pts=[];for(let i=0;i<=q.length;i++){const a=shipHullPoint(z0+.1+(length-.2)*i/q.length,t,side);a[0]+=side*.028;pts.push(a);}p.tube(mat,pts,r,q.length,q.tube);
  }
 }
 // Stern transom caps the hull end; bow nearly converges but is capped too.
 for(const [z,reverse] of [[z0,true],[z1,false]])p.add(m.hull,grid(THREE,q.cross,q.cross,(u,v)=>{const a=shipHullPoint(z,v);return [a[0]*(2*u-1),a[1],z];},{reverse,colors:hullColor}));
 // Deck follows sheer and slight camber; UVs along the plank length.
 p.add(m.deck,grid(THREE,q.length,q.cross,(u,v)=>{const z=z0+length*u,x=(2*v-1)*deckWidth(z);return [x,deckY(z)+.085*(1-(2*v-1)**2),z];}));
 // Sculpted stem post and keel.
 const stem=[];for(let i=0;i<=10;i++){const t=i/10;stem.push([0,-1.8+t*4.65,-7.7-2.32*Math.pow(t,.67)]);}p.tube(m.beam,stem,.13,16,q.tube);p.tube(m.gold,stem.map(a=>[a[0],a[1]+.03,a[2]-.12]),.042,16,q.tube);
 p.tube(m.paint,[[0,2.36,-9.74],[0,2.75,-10.1],[0,3.15,-10.2],[0,3.42,-9.91]],.18,14,q.tube);
 p.sphere(m.gold,[0,3.45,-9.91],.21,[.8,1.1,1.2],10);
 // Decorative central waterline and closed visual shutters, not functional equipment.
 for(const side of [-1,1])for(let z=-5.8;z<=5.2;z+=q.detail?1.35:1.9){
  const pos=shipHullPoint(z,.78,side);const tangent=station(z+.05)[1]-station(z-.05)[1],yaw=side*Math.atan2(tangent,.1);
  p.box(m.black,[.085,.41,.43],[pos[0]+side*.055,pos[1],z],[0,yaw,0]);p.box(m.oak,[.10,.29,.31],[pos[0]+side*.105,pos[1],z],[0,yaw,0]);
  if(q.detail){p.box(m.gold,[.06,.055,.28],[pos[0]+side*.158,pos[1]+.115,z],[0,yaw,0]);}
 }
}
function rails(p,m,q,start,end,widthFn,yFn,{height=.68,posts=true}={}){
 for(const side of [-1,1]){
  const line=[];for(let i=0;i<=18;i++){const z=mix(start,end,i/18);line.push([side*widthFn(z),yFn(z)+height,z]);}
  p.tube(m.beam,line,.095,Math.max(10,Math.ceil((end-start)*2)),q.tube);
  p.tube(m.gold,line.map(a=>[a[0],a[1]+.04,a[2]]),.036,Math.max(10,Math.ceil((end-start)*2)),q.tube);
  const bottom=line.map(a=>[a[0],a[1]-height+.09,a[2]]);p.tube(m.paint,bottom,.105,Math.max(10,Math.ceil((end-start)*2)),q.tube);
  if(posts)for(let z=start;z<=end+.01;z+=q.railStep){
   const x=side*widthFn(Math.min(z,end)),y=yFn(Math.min(z,end));
   p.link(m.beam,[x,y+.04,z],[x,y+height,z],.055,.05,5);
   if(q.detail)p.box(m.gold,[.10,.065,.10],[x,y+height+.03,z]);
  }
 }
}
function deckPatch(THREE,p,m,q,start,end,widthFn,yFn){
 p.add(m.deck,grid(THREE,Math.max(3,Math.round((end-start)*2)),Math.max(4,Math.round(q.cross*.65)),(u,v)=>{const z=mix(start,end,u);return [(2*v-1)*widthFn(z),yFn(z)+.055*(1-(2*v-1)**2),z];}));
}
function castle(THREE,p,m,q,start,end,roofY,kind){
 const widthFn=z=>deckWidth(z)*(.91-.025*Math.sin((z-start)/(end-start)*Math.PI));
 const roofFn=z=>roofY+.12*Math.cos((z-start)/(end-start)*Math.PI);
 deckPatch(THREE,p,m,q,start,end,widthFn,roofFn);
 for(const side of [-1,1]){
  p.add(m.hull,grid(THREE,Math.max(5,Math.round((end-start)*4)),5,(u,v)=>{const z=mix(start,end,u);return [side*widthFn(z),mix(deckY(z),roofFn(z),v),z];},{reverse:side===1,colors:()=>[1,1,1]}));
  const zSpan=end-start;for(const frac of [.1,.56,.95]){const z=mix(start,end,frac),x=side*widthFn(z),y=deckY(z);p.link(m.beam,[x+side*.05,y,z],[x+side*.05,roofFn(z),z],.09,.09,q.tube);}
  const line=[];for(let z=start;z<=end+.01;z+=zSpan/12)line.push([side*(widthFn(z)+.035),roofFn(z)-.13,z]);p.tube(m.gold,line,.075,14,q.tube);
  if(kind==='aft')for(let z=start+.55;z<end-.3;z+=q.detail?.64:.95){const x=side*(widthFn(z)+.04),y=(deckY(z)+roofFn(z))*.5;
   if(roofFn(z)-deckY(z)<.65)continue;
   p.box(m.beam,[.12,.62,.46],[x,y,z]);p.box(m.glass,[.14,.44,.30],[x+side*.055,y,z]);p.box(m.gold,[.05,.085,.36],[x+side*.13,y+.26,z]);
   if(q.props)p.box(m.gold,[.05,.44,.038],[x+side*.14,y,z]);
  }
 }
 // Forward and aft facades, dark door/window arches and framed planking.
 for(const z of [start,end]){
  const w=widthFn(z),y0=deckY(z),y1=roofFn(z),side=z===start?-1:1;
  p.add(m.hull,grid(THREE,Math.max(5,q.cross),4,(u,v)=>[(2*u-1)*w,mix(y0,y1,v),z],{reverse:side===-1,colors:()=>[1,1,1]}));
  p.box(m.beam,[2*w,.13,.13],[0,y1-.09,z+side*.05]);
  if(z===start){p.box(m.black,[.76,Math.min(1.1,(y1-y0)*.85),.12],[0,(y1+y0)*.5,z-.08]);p.box(m.gold,[.86,.09,.14],[0,y1-.16,z-.08]);}
  else if(kind==='aft')for(const x of [-w*.62,0,w*.62]){p.box(m.beam,[.55,.60,.1],[x,(y1+y0)*.5,z+.065]);p.box(m.glass,[.38,.41,.12],[x,(y1+y0)*.5,z+.12]);p.box(m.gold,[.45,.06,.13],[x,(y1+y0)*.5+.26,z+.13]);}
 }
 rails(p,m,q,start,end,widthFn,roofFn,{height:.55});
 if(kind==='aft'){
  // Stern gallery, curved rear rail and lanterns.
  const z=end+.13,w=widthFn(end)+.15;p.tube(m.gold,[[-w,roofFn(end)+.45,z],[-w*.5,roofFn(end)+.51,z+.16],[0,roofFn(end)+.54,z+.22],[w*.5,roofFn(end)+.51,z+.16],[w,roofFn(end)+.45,z]],.07,18,q.tube);
  for(const x of [-w*.73,w*.73]){
   p.link(m.beam,[x,roofFn(end)+.08,z],[x,roofFn(end)+.7,z+.18],.075,.075,q.tube);
   p.add(m.lantern,new THREE.CylinderGeometry(.19,.14,.36,6),[x,roofFn(end)+.82,z+.18]);
   p.add(m.beam,new THREE.ConeGeometry(.25,.19,6),[x,roofFn(end)+1.095,z+.18]);p.sphere(m.gold,[x,roofFn(end)+1.20,z+.18],.07,[1,1,1],6);
  }
 }
}
function barrel(THREE,p,m,q,x,y,z,r=.29){
 const pts=[];for(let i=0;i<=10;i++){const v=i/10;pts.push(new THREE.Vector2(r*(.83+.17*Math.sin(Math.PI*v)),.60*v));}
 p.add(m.oak,new THREE.LatheGeometry(pts,q.detail?12:8),[x,y,z]);
 for(const v of [.13,.86])p.add(m.black,new THREE.CylinderGeometry(r*(.83+.17*Math.sin(Math.PI*v))+.025,r*(.83+.17*Math.sin(Math.PI*v))+.025,.06,q.detail?12:8),[x,y+.6*v,z]);
 p.add(m.beam,new THREE.CylinderGeometry(r*.8,r*.8,.04,10),[x,y+.59,z]);
}
function deckProps(THREE,p,m,q){
 // Main hatch with grooved lattice, clustered cargo and decorative rope coils.
 const y=deckY(-1.25)+.12;p.box(m.beam,[1.7,.18,2.25],[0,y,-1.25]);p.box(m.black,[1.4,.06,1.94],[0,y+.12,-1.25]);
 for(let x=-.64;x<=.65;x+=q.detail?.19:.31)p.box(m.oak,[.07,.065,1.93],[x,y+.18,-1.25]);for(let z=-2.13;z<=-.36;z+=q.detail?.20:.34)p.box(m.oak,[1.38,.065,.07],[0,y+.18,z]);
 const stairY=deckY(3.0);for(let i=0;i<6;i++)p.box(m.oak,[.85,.16,.3],[1.1,stairY+.13+i*.19,2.9+i*.3]);p.link(m.beam,[.58,stairY+.32,2.72],[.58,stairY+1.47,4.5],.05,.05,q.tube);p.link(m.beam,[1.62,stairY+.32,2.72],[1.62,stairY+1.47,4.5],.05,.05,q.tube);
 if(!q.props)return;
 for(const [x,z] of [[1.75,-3.4],[-1.7,-2.8],[1.7,2.3],[-1.65,2.6],[-1.35,3.1]])barrel(THREE,p,m,q,x,deckY(z)+.03,z,.27);
 for(const [x,z] of [[-.55,-5.3],[.45,2.55],[-1.8,1.8]]){const y=deckY(z)+.28;p.box(m.oak,[.75,.54,.64],[x,y,z]);for(const dx of [-.29,.29])p.box(m.beam,[.08,.57,.67],[x+dx,y,z]);}
 for(const [x,z] of [[1.7,-.2],[-1.8,.8]]){const y=deckY(z)+.10;const pts=[];for(let i=0;i<=40;i++){const a=i/40*Math.PI*6,r=.08+i/40*.29;pts.push([x+r*Math.cos(a),y,z+r*Math.sin(a)]);}p.tube(m.rope,pts,.028,42,q.tube);}
 // Aft helm silhouette and a small nonfunctional decorative wheel.
 const helmZ=6.05,helmY=4.15;p.link(m.beam,[0,helmY-.55,helmZ],[0,helmY+.27,helmZ],.12,.09,q.tube);
 p.add(m.oak,new THREE.TorusGeometry(.40,.045,5,q.detail?20:12),[0,helmY+.36,helmZ]);
 for(let i=0;i<8;i++){const a=i*Math.PI/4;p.link(m.oak,[0,helmY+.36,helmZ],[.47*Math.cos(a),helmY+.36+.47*Math.sin(a),helmZ],.025,.025,4);}
}
function sailPoint(spec,u,v){
 const x=(2*u-1)*mix(spec.topW,spec.bottomW,v)*.5;
 const central=Math.sin(Math.PI*u),bend=Math.pow(Math.max(0,central),.85)*Math.pow(Math.sin(Math.PI*v),.72);
 const baseY=spec.topY-spec.h*v+.35*central*Math.pow(v,4),corr=.095*Math.sin(u*5*Math.PI)*Math.sin(v*Math.PI);
 const z=spec.z+spec.yaw*x-spec.bill* bend+corr;
 return [x,baseY,z];
}
function squareSail(THREE,p,m,q,spec,emblem=false){
 p.add(emblem?m.emblem:m.cloth,grid(THREE,q.sailU,q.sailV,(u,v)=>sailPoint(spec,u,v),{reverse:true}));
 // Rolled cloth bolt ropes around the entire sculpted sail perimeter.
 for(const edge of ['top','bottom','left','right']){
  const pts=[];for(let i=0;i<=q.rig+3;i++){const t=i/(q.rig+3),u=edge==='left'?0:edge==='right'?1:t,v=edge==='top'?0:edge==='bottom'?1:t;pts.push(sailPoint(spec,u,v));}
  p.tube(m.rope,pts,edge==='top'?.039:.027,q.rig+3,q.tube);
 }
 const a=sailPoint(spec,0,0),b=sailPoint(spec,1,0);
 p.link(m.beam,[a[0]-.35,a[1]+.075,a[2]],[b[0]+.35,b[1]+.075,b[2]],.105,.085,q.tube);
 const lb=sailPoint(spec,0,1),rb=sailPoint(spec,1,1),d=deckY(spec.z)+.7;
 for(const a of [lb,rb]){const end=[Math.sign(a[0])*Math.min(2.7,deckWidth(spec.z)*.85),d,spec.z+1.13];p.tube(m.darkrope,[a,[a[0]*.8,mix(a[1],end[1],.52)-.22,mix(a[2],end[2],.5)],end],.026,q.rig,q.tube);}
}
function lateenSail(THREE,p,m,q,z,topY){
 const cornerA=[-3.35,topY-.9,z-.6],cornerB=[2.6,topY-3.8,z+.65],cornerC=[.95,topY-6.9,z+1.55];
 const point=(u,v)=>{const a=mix(0,u,1-v),b=v,c=1-a-b;const wave=1.0*Math.sin(Math.PI*a)*Math.sin(Math.PI*b)*Math.sin(Math.PI*c)*2.2;return [a*cornerB[0]+b*cornerC[0]+c*cornerA[0],a*cornerB[1]+b*cornerC[1]+c*cornerA[1],a*cornerB[2]+b*cornerC[2]+c*cornerA[2]-wave];};
 // Last row converges to a corner; no flat decal geometry.
 p.add(m.cloth,grid(THREE,q.sailU,q.sailV,point,{reverse:true}));
 p.link(m.beam,[cornerA[0]-.30,cornerA[1]+.15,cornerA[2]-.05],[cornerB[0]+.31,cornerB[1]-.15,cornerB[2]+.05],.105,.08,q.tube);
 for(const [edgeA,edgeB] of [[cornerA,cornerB],[cornerB,cornerC],[cornerC,cornerA]])p.tube(m.rope,[edgeA,edgeB],.03,1,q.tube);
 p.tube(m.darkrope,[cornerC,[.7,deckY(z)+2.85,z+1.8],[0,deckY(z)+2.1,z+1.6]],.028,7,q.tube);
}
function rigging(THREE,p,m,q,flagPainter){
 const masts=[{z:-4.8,y:13.3,foot:deckY(-4.8)+.04,w:6.9},{z:.6,y:16.3,foot:deckY(.6)+.04,w:8.2},{z:5.1,y:12.3,foot:4.28,w:5.2}];
 const flags=[];
 for(const [i,a] of masts.entries()){
  const top=a.y,foot=a.foot,z=a.z;const mid=foot+(top-foot)*.67;
  p.link(m.beam,[0,foot,z],[0,mid,z],.21,.135,q.detail?10:7);p.link(m.oak,[0,mid-.16,z],[0,top,z],.13,.055,q.detail?9:6);
  for(const y of [foot+.32,mid-.55,mid+.1])p.add(m.black,new THREE.CylinderGeometry(.23,.23,.115,q.tube+3),[0,y,z]);
  p.add(m.beam,new THREE.CylinderGeometry(.72,.52,.16,q.detail?14:9),[0,mid,z]);
  p.add(m.gold,new THREE.TorusGeometry(.68,.045,5,q.detail?20:10),[0,mid+.12,z],[Math.PI/2,0,0]);
  if(q.props)for(let k=0;k<8;k++){const angle=k*Math.PI/4;const x=.65*Math.cos(angle),zz=z+.65*Math.sin(angle);p.link(m.beam,[x,mid,zz],[x,mid+.40,zz],.036,.036,4);}
  if(q.props)p.add(m.oak,new THREE.TorusGeometry(.68,.032,4,14),[0,mid+.4,z],[Math.PI/2,0,0]);
  p.sphere(m.gold,[0,top+.04,z],.115,[1,1.2,1],8);
  if(i<2){
   const lowerTop=i===1?10.92:9.1,lowerH=i===1?5.35:4.55;
   squareSail(THREE,p,m,q,{z:z-.1,topY:lowerTop,h:lowerH,topW:a.w*.89,bottomW:a.w,bill:i===1?1.28:1.03,yaw:i===1?.09:-.09},i===1);
   const upperTop=top-1.06,upperH=i===1?3.65:3.0;
   squareSail(THREE,p,m,q,{z:z-.06,topY:upperTop,h:upperH,topW:a.w*.49,bottomW:a.w*.68,bill:.77,yaw:i===1?.09:-.09});
  }else lateenSail(THREE,p,m,q,z,top-.8);
  // Shrouds go to deck chainplates. Upper stays and ratlines visibly connect rig to hull.
  const lineY=mid+.18,span=i===2?.65:1.1;
  for(const side of [-1,1]){
   const anchorZ=z+.3,anchorX=side*deckWidth(anchorZ)*.92,anchorY=(i===2?4.16:deckY(anchorZ))+.12;
   const count=q.detail?5:q.props?4:2;
   const ends=[];
   for(let j=0;j<count;j++){const az=z-span+2*span*j/(count-1);const ax=side*deckWidth(az)*.94,ay=(i===2?4.18:deckY(az))+.12;
    p.tube(m.darkrope,[[0,lineY,z],[ax*.55,mix(lineY,ay,.55),mix(z,az,.55)],[ax,ay,az]],.025,q.rig,q.tube);ends.push([ax,ay,az]);if(q.props)p.sphere(m.beam,[ax,ay,az],.075,[.75,1,.75],6);
   }
   const rows=q.detail?7:q.props?4:2;
   for(let k=1;k<=rows;k++){const t=k/(rows+1)*.7;const a=ends[0],b=ends.at(-1);p.tube(m.darkrope,[[mix(a[0],0,t),mix(a[1],lineY,t),mix(a[2],z,t)],[mix(b[0],0,t),mix(b[1],lineY,t),mix(b[2],z,t)]],.019,1,4);}
  }
  // Flags taper and wave in model space; material tint is chosen per ship instance.
  const fTop=top-.34,w=i===1?2.1:i===0?1.5:1.22,h=i===1?.66:.54;
  flags.push({z,top:fTop,w,h});
 }
 // Bowsprit and standing stays (purely decorative).
 p.link(m.beam,[0,2.8,-7.45],[0,4.75,-13.0],.18,.055,q.tube+1);
 p.tube(m.darkrope,[[0,masts[0].y-.8,masts[0].z],[0,8.8,-8.4],[0,4.75,-13.0]],.034,16,q.tube);
 p.tube(m.darkrope,[[0,masts[1].y-.8,masts[1].z],[0,13.0,-2.3],[0,masts[0].y-.7,masts[0].z]],.028,q.rig,q.tube);
 p.tube(m.darkrope,[[0,masts[2].y-.9,masts[2].z],[0,13.1,3.0],[0,masts[1].y-.72,masts[1].z]],.027,q.rig,q.tube);
 p.tube(m.darkrope,[[0,4.65,-12.7],[-1.15,2.9,-7.9],[-1.8,2.65,-6.9]],.031,10,q.tube);
 p.tube(m.darkrope,[[0,4.65,-12.7],[1.15,2.9,-7.9],[1.8,2.65,-6.9]],.031,10,q.tube);
 for(const f of flags)flagPainter(f);
}
function build(THREE,m,q,placeholder){
 const p=painter(THREE,q);
 buildHull(THREE,p,m,q);
 rails(p,m,q,-7.82,4.18,z=>deckWidth(z)*.97,deckY,{height:.73});
 castle(THREE,p,m,q,4.1,8.15,4.13,'aft');castle(THREE,p,m,q,-8.45,-5.8,3.19,'fore');
 deckProps(THREE,p,m,q);
 rigging(THREE,p,m,q,f=>{
  const point=(u,v)=>{const x=.07+f.w*u,swallow=(u>.87?Math.sin((u-.87)/.13*Math.PI/2)*.23*(1-Math.abs(2*v-1)):0);return [x,f.top-f.h*v+swallow,f.z+.18*Math.sin(u*Math.PI*2.8)+.07*Math.sin(u*8+v*4)];};
  p.add(placeholder,grid(THREE,q.props?12:6,q.props?5:3,point,{reverse:true}));
 });
 return p.finish();
}
export function createShipModelFactory(THREE,{quality='medium',textureSize=512}={}){
 if(!THREE||typeof THREE.BufferGeometry!=='function'||typeof THREE.DataTexture!=='function'||!Object.hasOwn(LODS,quality))throw new TypeError('invalid Three.js or quality');
 if(![256,512].includes(textureSize))throw new RangeError('textureSize must be 256 or 512');
 const m=materials(THREE,textureSize),placeholder=new THREE.MeshStandardMaterial({name:'flag shape',color:0xffffff,roughness:.95,map:m.tex.flag,side:THREE.DoubleSide});
 const templates=new Map(),flagMaterials=new Map();let disposed=false;
 function template(q){if(disposed)throw new Error('ship factory disposed');if(!Object.hasOwn(LODS,q))throw new RangeError('unknown quality');if(!templates.has(q))templates.set(q,build(THREE,m,LODS[q],placeholder));return templates.get(q);}
 const flagMaterial=flag=>{if(typeof flag!=='string'||!/^#[0-9a-fA-F]{6}$/.test(flag))throw new TypeError('flag must be hex RGB');flag=flag.toLowerCase();if(!flagMaterials.has(flag))flagMaterials.set(flag,new THREE.MeshStandardMaterial({name:'Flag '+flag,color:flag,roughness:.95,map:m.tex.flag,side:THREE.DoubleSide}));return flagMaterials.get(flag);};
 function createShip(scale=1,flag='#a94231',{quality:lod=quality,shadows=true}={}){
  if(typeof scale!=='number'||!Number.isFinite(scale)||scale<=0||scale>10)throw new RangeError('ship scale');const parts=template(lod),flagM=flagMaterial(flag),ship=new THREE.Group();ship.name='Blue Horizon original carrack';ship.scale.setScalar(scale);
  for(const [i,x] of parts.entries()){
   const mesh=new THREE.Mesh(x.geometry,x.material===placeholder?flagM:x.material);mesh.name=x.material.name;mesh.castShadow=shadows&&lod!=='low';mesh.receiveShadow=shadows;ship.add(mesh);
  }
  ship.userData={asset:'blue-horizon-original-ship-v1',quality:lod,triangles:parts.reduce((n,x)=>n+x.geometry.index.count/3,0),drawCalls:parts.length};return ship;
 }
 function budget(q=quality){const parts=template(q);return {quality:q,triangles:parts.reduce((n,p)=>n+p.geometry.index.count/3,0),vertices:parts.reduce((n,p)=>n+p.geometry.getAttribute('position').count,0),drawCalls:parts.length,textureMax:textureSize};}
 function dispose(){if(disposed)return;disposed=true;for(const [,parts] of templates)for(const x of parts)x.geometry.dispose();for(const material of Object.values(m)){if(material&&material.isMaterial)material.dispose();}for(const tex of Object.values(m.tex))tex.dispose();placeholder.dispose();for(const x of flagMaterials.values())x.dispose();templates.clear();flagMaterials.clear();}
 return Object.freeze({createShip,budget,dispose});
}
export const SHIP_MODEL_INFO=Object.freeze({id:'blue-horizon-original-ship-v1',description:'Original visual-only carrack-inspired sailing ship; not a historical reconstruction or real design.',axes:'bow -Z, vertical +Y, stern +Z',qualities:Object.freeze(Object.keys(LODS))});
