/** Original game-native fictional early-modern harbor detail, designed for Three r170.
 * No textures, external assets, or historical port replicas. Geometry only.
 * Batch by shape and material: roof, masonry/timber, barrel and gable trim.
 */
export const HARBOR_QUALITY=Object.freeze({low:{buildings:5,details:1,stone:12},medium:{buildings:5,details:2,stone:20},high:{buildings:6,details:3,stone:28}});
const COLORS=Object.freeze({stone:'#9c8f76',stoneLight:'#b6a990',stoneDark:'#776d5b',grout:'#696356',wall:'#d9b88f',plaster:'#e5d2ae',ochre:'#c49665',rose:'#bd8d71',roof:'#934e3c',roofDark:'#743d30',roofLight:'#af6750',wood:'#654936',woodLight:'#987451',beam:'#48392d',iron:'#384343',glass:'#33464a',window:'#597174',cloth:'#d5b87d',flag:'#9c4439',grass:'#72794d'});
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function roofGeometry(T){
 // A triangular prism with local x width, y rise, z depth. Base lies at y=0.
 const pts=[[-.5,0,.5],[.5,0,.5],[0,1,.5],[-.5,0,-.5],[.5,0,-.5],[0,1,-.5]];
 const idx=[0,1,2,3,5,4,0,2,5,0,5,3,1,4,5,1,5,2,0,3,4,0,4,1],verts=[];
 for(const i of idx)verts.push(...pts[i]);
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(verts,3));g.computeVertexNormals();g.computeBoundingBox();return g;
}
export function createHarborDetail(T,{quality='medium',shadows=false}={}){
 if(!HARBOR_QUALITY[quality]||!T?.InstancedMesh)throw new TypeError('harbor_invalid_quality_or_three');
 const cfg=HARBOR_QUALITY[quality],group=new T.Group();group.name='original-early-modern-harbor';group.userData={quality,original:true};
 const shapes={box:new T.BoxGeometry(1,1,1),roof:roofGeometry(T),cylinder:new T.CylinderGeometry(.5,.5,1,quality==='low'?6:8,1),cone:new T.ConeGeometry(.5,1,8,1)};
 const buckets=new Map,mat=new T.MeshStandardMaterial({color:0xffffff,roughness:.86,metalness:0}),q=new T.Quaternion(),obj=new T.Object3D(),color=new T.Color();
 function put(shape,tint,x,y,z,w,h,d,rx=0,ry=0,rz=0){
  if(![x,y,z,w,h,d,rx,ry,rz].every(Number.isFinite)||Math.min(w,h,d)<=0)throw Error('harbor_bad_geometry');
  const list=buckets.get(shape)??[];obj.position.set(x,y,z);obj.rotation.set(rx,ry,rz);obj.scale.set(w,h,d);obj.updateMatrix();list.push([obj.matrix.clone(),color.set(tint).clone()]);buckets.set(shape,list);
 }
 const box=(...a)=>put('box',...a),roof=(...a)=>put('roof',...a),cyl=(...a)=>put('cylinder',...a),cone=(...a)=>put('cone',...a);
 // Quayside layered walls, coping stones and paving; front water edge at z=0.
 box(COLORS.stoneDark,0,.45,-4,68,1.9,9);box(COLORS.stone,0,1.48,-4,68,.4,9.2);box(COLORS.stoneLight,0,1.76,.58,68,.28,.9);
 box(COLORS.stone,0,1.25,-17,66,2.2,18);box(COLORS.grout,0,2.40,-17,66,.13,18);
 for(let i=0;i<cfg.stone;i++){const x=-32.5+(65*i)/(cfg.stone-1);box(i%3?COLORS.stone:COLORS.stoneLight,x,1.05,.57,Math.min(4.8,Math.max(1.15,61/cfg.stone)),.55,.12);}
 for(let i=0;i<8;i++){const x=-29+i*8.3;cyl(COLORS.wood,x,2.08,.15,.48,.78,.48);cyl(COLORS.iron,x,2.45,.15,.60,.14,.60);}
 // Timber landing pier and mooring posts, off-center to leave the stone frontage readable.
 box(COLORS.wood,-17,1.72,4.2,9,.36,8);for(let i=0;i<7;i++)box(COLORS.woodLight,-17,1.95,1+i*1.12,9,.12,.88);
 for(const x of [-21.2,-12.8])for(const z of [2,7.5]){box(COLORS.beam,x,.9,z,.48,2.62,.48);box(COLORS.woodLight,x,2.25,z,.56,.17,.56);}
 // Flight of stone stairs links landing quay to raised town square.
 for(let i=0;i<5;i++)box(i%2?COLORS.stone:COLORS.stoneLight,8,1.45+i*.18,-5.0-i*.48,4.6,.25,1.15);
 // Distinct facade archetypes: warehouse, inn, chandlery and merchant house.
 const buildings=[
  {x:-23,w:11,h:7,d:9,t:COLORS.ochre,r:COLORS.roofDark,kind:'warehouse'},
  {x:-10,w:10,h:10,d:9,t:COLORS.plaster,r:COLORS.roof,kind:'inn'},
  {x:2,w:9,h:8.8,d:8.6,t:COLORS.rose,r:COLORS.roofLight,kind:'chandlery'},
  {x:14,w:10,h:9.6,d:9,t:COLORS.wall,r:COLORS.roof,kind:'merchant'},
  {x:26,w:11,h:6.8,d:8.2,t:COLORS.ochre,r:COLORS.roofDark,kind:'warehouse'},
  {x:-1,w:11,h:10.3,d:8.5,t:COLORS.plaster,r:COLORS.roofDark,kind:'office',back:true}
 ];
 const ground=2.48;
 function arch(x,y,z,w,h,tint){
  // Decorative arch voussoirs around dark recessed doorway; geometry is not a doorway collider.
  box(COLORS.beam,x,y+h*.36,z,w*.8,h*.72,.16);
  for(let i=0;i<7;i++){let theta=Math.PI*(i+.5)/7,rr=w*.45;box(tint,x+Math.cos(theta)*rr,y+h*.66+Math.sin(theta)*rr,z+.1,w*.22,w*.22,.27,0,0,theta-Math.PI/2);}
  box(tint,x-w*.51,y+h*.33,z+.10,w*.15,h*.68,.25);box(tint,x+w*.51,y+h*.33,z+.10,w*.15,h*.68,.25);
 }
 for(const b of buildings.slice(0,cfg.buildings)){
  const {x,w,h,d,t,r,kind}=b,z=b.back?-25:-12.8,front=z+d/2,top=ground+h;
  box(COLORS.stoneDark,x,ground+.23,z,w+.40,.46,d+.4);
  box(t,x,ground+h*.5,z,w,h,d);
  box(COLORS.stoneLight,x,ground+1,z,w+.12,.27,d+.10);
  box(COLORS.beam,x,top-.15,z,w+.28,.34,d+.34);
  roof(r,x,top,z,w+.75,w*.30,d+.8);
  box(COLORS.roofDark,x,top+w*.30,z,.22,.17,d+.9); // ridge
  // Roofline timber rafters and eaves.
  if(cfg.details>1)for(let j=0;j<Math.round(d/1.65);j++)for(const side of [-1,1])box(COLORS.beam,x+side*w*.49,top-.24,z-d*.42+j*1.65,.32,.36,.36);
  if(kind==='warehouse'){arch(x,ground,front+.07,w*.40,h*.53,COLORS.stoneLight);box(COLORS.wood,x,ground+h*.22,front+.25,w*.24,.11,.19);for(const sign of [-1,1])box(COLORS.beam,x+sign*w*.33,ground+h*.72,front+.10,.75,.85,.15);}
  else {
   arch(x,ground,front+.07,w*.23,h*.36,COLORS.stoneLight);
   const floors=kind==='inn'?2:1,columns=cfg.details===1?2:3;
   for(let row=0;row<floors;row++)for(let col=0;col<columns;col++){
    const xx=x-w*.33+(w*.66*col)/(columns-1),yy=ground+h*.47+row*h*.26;
    box(COLORS.stoneLight,xx,yy,front+.08,1.25,1.58,.18);box(COLORS.glass,xx,yy,front+.19,.9,1.25,.09);
    box(COLORS.wood,xx,yy,front+.24,.10,1.25,.06);box(COLORS.wood,xx,yy,front+.24,.9,.09,.06);
    if(cfg.details>1)for(const side of [-1,1])box(COLORS.woodLight,xx+side*.72,yy,front+.16,.37,1.35,.12);
    box(COLORS.stoneDark,xx,yy-.85,front+.17,1.38,.17,.32);
   }
   // Hanging sign bracket, color panel and awning beam.
   box(COLORS.beam,x+w*.32,ground+h*.42,front+.65,.13,.12,1.35);
   box(kind==='inn'?COLORS.flag:COLORS.cloth,x+w*.32,ground+h*.36,front+1.14,.9,.64,.12);
   if(kind==='chandlery'){box(COLORS.cloth,x,ground+3.20,front+1.05,w*.72,.17,2.1,-.16);for(const side of [-1,1])box(COLORS.beam,x+side*w*.32,ground+1.62,front+2,.14,3.15,.14);}
  }
  // Corner stone quoins and chimney.
  for(const sign of [-1,1])for(let j=0;j<4;j++)box(COLORS.stoneLight,x+sign*(w/2-.13),ground+1.4+j*(h-2)/4,front+.06,.36,.24,.2);
  box(COLORS.stoneDark,x+w*.24,top+w*.22,z-d*.28,.82,1.9,.82);box(COLORS.roofDark,x+w*.24,top+w*.22+1,z-d*.28,1.05,.17,1.05);
 }
 // Cargo staging groups: original crates, barrels, sail cloth and crane silhouette.
 const cargo=[[-28,-2],[-25,-3],[-5,-2],[12,-2],[23,-2],[27,-3]];
 for(const [x,z] of cargo.slice(0,cfg.details===1?4:6)){
  box(COLORS.woodLight,x,2.30,z,1.36,1.08,1.32);for(const y of [2,2.60])box(COLORS.beam,x,y,z+.69,1.38,.12,.08);
  box(COLORS.wood,x,2.84,z,1.36,.12,1.32);cyl(COLORS.wood,x+1.55,2.26,z,.92,1.0,.92);for(const y of [1.91,2.57])cyl(COLORS.iron,x+1.55,y,z,.98,.13,.98);
 }
 box(COLORS.beam,24,4.1,-4,.48,4.7,.48);
 box(COLORS.wood,24,6.15,-1,.36,.34,6);box(COLORS.wood,24,4.9,-2.65,.29,3.7,.29,Math.PI/4);
 box(COLORS.beam,24,4.52,1.75,.075,3.0,.075);box(COLORS.iron,24,3.0,1.75,.28,.22,.24);
 // Beacon at quay entrance: stylised small lantern rather than a navigational signal.
 box(COLORS.stoneDark,32,3.10,0,1.35,2.7,1.35);box(COLORS.stoneLight,32,4.45,0,1.55,.27,1.55);box(COLORS.cloth,32,4.86,0,.87,.68,.87);cone(COLORS.roofDark,32,5.50,0,1.35,.7,1.35);
 let tris=0,instances=0,drawCalls=0;
 for(const [shape,list] of buckets){
  const geo=shapes[shape],mesh=new T.InstancedMesh(geo,mat,list.length);mesh.name='harbor-batch-'+shape;
  list.forEach(([m,c],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,c)});mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;mesh.castShadow=shadows;mesh.receiveShadow=true;mesh.computeBoundingBox();mesh.computeBoundingSphere();group.add(mesh);
  tris+=(geo.index?geo.index.count:geo.attributes.position.count)/3*list.length;instances+=list.length;drawCalls++;
 }
 const statistics=Object.freeze({quality,triangles:tris,instances,drawCalls,textureBytes:0});group.userData.statistics=statistics;
 return {group,statistics,dispose(){for(const g of Object.values(shapes))g.dispose();mat.dispose();group.clear();}};
}
