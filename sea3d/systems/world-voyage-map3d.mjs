/** A visual-only tilted atlas; authoritative position is supplied by the server display model. */
export function createWorldVoyageMap3D(THREE,geojson){
 const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=512;const c=canvas.getContext('2d');c.fillStyle='#174b65';c.fillRect(0,0,1024,512);c.fillStyle='#bdb18e';
 for(const f of geojson.features??[]){const g=f.geometry,polys=g?.type==='Polygon'?[g.coordinates]:g?.type==='MultiPolygon'?g.coordinates:[];for(const poly of polys){c.beginPath();for(const ring of poly){ring.forEach(([lon,lat],i)=>{const x=(lon+180)/360*1024,y=(90-lat)/180*512;i?c.lineTo(x,y):c.moveTo(x,y)});c.closePath()}c.fill('evenodd')}}
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(38,2,.1,2000);camera.position.set(0,180,300);camera.lookAt(0,0,0);
 const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;const plane=new THREE.Mesh(new THREE.PlaneGeometry(360,180),new THREE.MeshBasicMaterial({map:tex}));plane.rotation.x=-Math.PI/2;scene.add(plane);
 const marker=new THREE.Mesh(new THREE.SphereGeometry(3.8,12,8),new THREE.MeshBasicMaterial({color:0xffd578}));scene.add(marker);let line=null,pathKey='';
 function update(frame){marker.visible=!!frame.position;if(frame.position)marker.position.set(frame.position.longitude,2,-frame.position.latitude);const key=JSON.stringify(frame.path??null);if(key===pathKey)return;pathKey=key;if(line){scene.remove(line);line.geometry.dispose();line.material.dispose();line=null}if(frame.path?.length>1){const points=frame.path.map(p=>new THREE.Vector3(p.longitude,1,-p.latitude));line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:0xffd578}));scene.add(line)}}
 function render(renderer,width,height){const w=Math.max(1,Math.min(320,Math.floor(width*.38))),h=Math.max(1,Math.floor(w*.55)),x=Math.max(8,width-w-10),y=10;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.clearDepth();renderer.setScissorTest(true);renderer.setScissor(x,y,w,h);renderer.setViewport(x,y,w,h);renderer.render(scene,camera);renderer.setScissorTest(false);renderer.setViewport(0,0,width,height);}
 function dispose(){if(line){line.geometry.dispose();line.material.dispose()}plane.geometry.dispose();plane.material.dispose();marker.geometry.dispose();marker.material.dispose();tex.dispose()}
 return {update,render,dispose};
}
