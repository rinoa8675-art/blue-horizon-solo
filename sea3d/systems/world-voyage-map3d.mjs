/** Server display atlas only; a regional projection makes the approximate route leg legible. */
export function createWorldVoyageMap3D(THREE,geojson,catalog=[]){
 const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=512;const c=canvas.getContext('2d');
 const scene=new THREE.Scene();scene.background=new THREE.Color('#102f3c');const camera=new THREE.OrthographicCamera(-192,192,108,-108,.1,1500);camera.position.set(0,230,100);camera.lookAt(0,0,0);
 const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;const plane=new THREE.Mesh(new THREE.PlaneGeometry(360,180),new THREE.MeshBasicMaterial({map:tex}));plane.rotation.x=-Math.PI/2;scene.add(plane);
 const names=new Map(catalog.map(p=>[p.id,p.name]));const marker=new THREE.Mesh(new THREE.SphereGeometry(4.2,16,10),new THREE.MeshBasicMaterial({color:0xffd578}));scene.add(marker);let line=null,pathKey='',boundsKey='',bounds={west:-180,east:180,south:-90,north:90};
 const valid=p=>p&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180;
 function viewBounds(frame){const pts=Array.isArray(frame.path)&&frame.path.length>1&&frame.path.every(valid)?frame.path:valid(frame.position)?[frame.position]:[];if(!pts.length)return {west:-180,east:180,south:-90,north:90};
  const lats=pts.map(p=>p.latitude),lons=pts.map(p=>p.longitude),minLat=Math.min(...lats),maxLat=Math.max(...lats),minLon=Math.min(...lons),maxLon=Math.max(...lons);if(maxLon-minLon>180)return {west:-180,east:180,south:-90,north:90};
  const halfW=Math.min(180,Math.max(3,1.5*(maxLat-minLat),.85*(maxLon-minLon))),halfH=halfW/2;
  const cx=Math.max(-180+halfW,Math.min(180-halfW,(minLon+maxLon)/2)),cy=Math.max(-90+halfH,Math.min(90-halfH,(minLat+maxLat)/2));return {west:cx-halfW,east:cx+halfW,south:cy-halfH,north:cy+halfH};
 }
 const uv=(lon,lat)=>({x:(lon-bounds.west)/(bounds.east-bounds.west),y:(bounds.north-lat)/(bounds.north-bounds.south)});
 function labels(frame){if(frame.path?.length>1)return [[frame.from,frame.path[0]],[frame.to,frame.path.at(-1)]];if(valid(frame.position)&&frame.port)return [[frame.port,frame.position]];return []}
 function drawMap(frame){c.fillStyle='#174b65';c.fillRect(0,0,1024,512);c.strokeStyle='#7fa5b02a';c.lineWidth=1;for(let i=1;i<4;i++){c.beginPath();c.moveTo(256*i,0);c.lineTo(256*i,512);c.stroke();c.beginPath();c.moveTo(0,128*i);c.lineTo(1024,128*i);c.stroke();}
  c.fillStyle='#bdb18e';for(const f of geojson.features??[]){const g=f.geometry,polys=g?.type==='Polygon'?[g.coordinates]:g?.type==='MultiPolygon'?g.coordinates:[];for(const poly of polys){c.beginPath();for(const ring of poly){ring.forEach(([lon,lat],i)=>{const p=uv(lon,lat),x=p.x*1024,y=p.y*512;i?c.lineTo(x,y):c.moveTo(x,y)});c.closePath()}c.fill('evenodd')}}
  c.font='bold 44px system-ui,sans-serif';c.textBaseline='middle';for(const [id,p] of labels(frame)){if(!valid(p))continue;const q=uv(p.longitude,p.latitude),x=q.x*1024,y=q.y*512,label=names.get(id)??id??'—',w=Math.min(990,c.measureText(label).width+24),lx=Math.max(8,Math.min(1016-w,x+16)),ly=Math.max(31,Math.min(481,y-34));c.fillStyle='#112d3bee';c.fillRect(lx,ly-28,w,56);c.fillStyle='#fff0cf';c.fillText(label,lx+12,ly,w-24);c.beginPath();c.arc(x,y,7,0,Math.PI*2);c.fill();}
  tex.needsUpdate=true;
 }
 function point(p,y){const q=uv(p.longitude,p.latitude);return new THREE.Vector3((q.x-.5)*360,y,(q.y-.5)*180);}
 function update(frame){const next=viewBounds(frame),bk=JSON.stringify([next,labels(frame)]);if(bk!==boundsKey){bounds=next;boundsKey=bk;drawMap(frame);}marker.visible=!!valid(frame.position);if(marker.visible)marker.position.copy(point(frame.position,2));const key=JSON.stringify([boundsKey,frame.path??null]);if(key===pathKey)return;pathKey=key;if(line){scene.remove(line);line.geometry.dispose();line.material.dispose();line=null}if(frame.path?.length>1&&frame.path.every(valid)){line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(frame.path.map(p=>point(p,1))),new THREE.LineBasicMaterial({color:0xffd578}));scene.add(line)}}
 function render(renderer,width,height){const w=Math.max(1,Math.min(260,Math.floor(width*.30),Math.floor(height*.55))),h=Math.max(1,Math.floor(w*.55)),x=Math.max(8,width-w-10),y=10;camera.left=-192;camera.right=192;camera.top=192*h/w;camera.bottom=-camera.top;camera.updateProjectionMatrix();renderer.clearDepth();renderer.setScissorTest(true);renderer.setScissor(x,y,w,h);renderer.setViewport(x,y,w,h);renderer.render(scene,camera);renderer.setScissorTest(false);renderer.setViewport(0,0,width,height);}
 function dispose(){if(line){line.geometry.dispose();line.material.dispose()}plane.geometry.dispose();plane.material.dispose();marker.geometry.dispose();marker.material.dispose();tex.dispose()}
 return {update,render,dispose};
}
