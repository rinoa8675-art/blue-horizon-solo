/** Bundled local game art only. No external assets or real-world engineering. */
import * as THREE from '../vendor/three.module.min.mjs';
import {GLTFLoader} from '../vendor/loaders/GLTFLoader.js';
const files={panokseon:'panokseon',turtle_ship:'geobukseon'};
export async function loadJoseonModel(shipId,{mobile=false}={}){
 if(!Object.hasOwn(files,shipId))throw Error('unknown_model');
 const lod=mobile?1:0,asset=files[shipId]+'_lod'+lod+'.glb';
 const gltf=await new GLTFLoader().loadAsync(new URL('../assets/joseon/'+asset,import.meta.url).href);
 if(!gltf?.scene)throw Error('model_unavailable');
 const unit=gltf.scene;unit.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(unit);
 const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
 if(!Number.isFinite(size.z)||size.z<1||!Number.isFinite(size.x)||size.x<1)throw Error('invalid_model_bounds');
 // Original art already points bow -Z and Y=0 waterline.
 // Center horizontal visual bounds only and preserve Y=0 (no waterline shift).
 const wrap=new THREE.Group(),fit=18/size.z;unit.position.x-=center.x;unit.position.z-=center.z;wrap.add(unit);wrap.scale.setScalar(fit);wrap.name='Joseon '+shipId;wrap.userData={asset:'joseon-original-game-art',shipId,lod,filename:asset,waterlineY:0,bow:'-Z'};
 unit.traverse(o=>{if(o.isMesh){o.castShadow=!mobile;o.receiveShadow=true;}});
 return wrap;
}
export function disposeModel(model){model?.traverse(o=>{if(o.isMesh){o.geometry?.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])m?.dispose()}})}
export function mountJoseonPreview(canvas,{mobile=false}={}){
 const r=new THREE.WebGLRenderer({canvas,antialias:!mobile,alpha:false});r.setPixelRatio(1);r.outputColorSpace=THREE.SRGBColorSpace;
 const scene=new THREE.Scene();scene.background=new THREE.Color('#163b4a');scene.add(new THREE.HemisphereLight('#e8f0e0','#38515b',2.5));const sun=new THREE.DirectionalLight('#ffe8bf',3);sun.position.set(-15,25,14);scene.add(sun);
 const sea=new THREE.Mesh(new THREE.PlaneGeometry(75,75),new THREE.MeshStandardMaterial({color:'#245e70',roughness:.75,transparent:true,opacity:.75}));sea.rotation.x=-Math.PI/2;sea.position.y=-.65;scene.add(sea);
 const cam=new THREE.PerspectiveCamera(44,1,.1,150);cam.position.set(21,16,25);cam.lookAt(0,3,0);
 let active=true,epoch=0,model=null,frame;
 function render(){if(!active)return;const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);if(canvas.width!==w||canvas.height!==h){r.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix()}if(model)model.rotation.y+=.004;r.render(scene,cam);frame=requestAnimationFrame(render)}
 frame=requestAnimationFrame(render);
 return {async show(shipId){const call=++epoch,next=await loadJoseonModel(shipId,{mobile});if(!active||call!==epoch){disposeModel(next);return null;}if(model){scene.remove(model);disposeModel(model)}model=next;scene.add(model);return {shipId,lod:model.userData.lod};},destroy(){active=false;epoch++;cancelAnimationFrame(frame);if(model)disposeModel(model);sea.geometry.dispose();sea.material.dispose();r.dispose();r.forceContextLoss();}};
}
