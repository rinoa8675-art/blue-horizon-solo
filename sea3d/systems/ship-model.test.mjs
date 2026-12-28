import * as THREE from '../vendor/three.module.min.mjs';
import {createShipModelFactory,shipHullPoint,SHIP_MODEL_INFO} from './ship-model.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
test('Three r170 injection; hull has smoothly varying girth, deck above waterline and tapered bow',()=>{
 assert.equal(THREE.REVISION,'170');
 assert.equal(SHIP_MODEL_INFO.axes,'bow -Z, vertical +Y, stern +Z');
 assert.ok(Math.abs(shipHullPoint(-9.7,1)[0])<.1);assert.ok(shipHullPoint(0,.8)[0]>3);assert.ok(shipHullPoint(0,0)[1]<-2);
 assert.ok(shipHullPoint(0,1)[1]>1);assert.ok(shipHullPoint(8.25,1)[1]>2.5);
 for(let z=-9.5;z<8.0;z+=.25){for(let t=0;t<=1;t+=.1){const a=shipHullPoint(z,t),b=shipHullPoint(z,t,-1);assert.equal(a[0],-b[0]);assert.ok(a.every(Number.isFinite));}}
});
test('shared static geometry/material batches + per-flag tint and scale; LOD budgets decrease',()=>{
 const factory=createShipModelFactory(THREE,{quality:'medium',textureSize:256});
 const a=factory.createShip(1,'#a94231'),b=factory.createShip(.68,'#b79149'),low=factory.createShip(1,'#6d8e9b',{quality:'low'}),high=factory.createShip(1,'#6d8e9b',{quality:'high'});
 assert.equal(a.children.length,b.children.length);assert.equal(b.scale.x,.68);assert.ok(a.children.every((m,i)=>m.geometry===b.children[i].geometry));assert.ok(a.children.filter(m=>!m.name.includes('flag')).every(m=>b.children.find(n=>n.name===m.name).material===m.material));assert.notEqual(a.children.find(m=>m.name==='flag shape').material,b.children.find(m=>m.name==='flag shape').material);
 const budget=['low','medium','high'].map(q=>factory.budget(q));console.log(JSON.stringify(budget));assert.ok(budget[0].triangles<budget[1].triangles&&budget[1].triangles<budget[2].triangles);assert.ok(budget.every(q=>q.drawCalls<=20));assert.ok(budget[0].triangles<10000);assert.ok(budget[2].triangles<35000);
 assert.ok(low.userData.triangles<high.userData.triangles);factory.dispose();assert.throws(()=>factory.createShip(),/disposed/);
});
test('actual mesh attributes finite, normals present; textures deterministic and no external assets',()=>{
 const f=createShipModelFactory(THREE,{textureSize:256});const a=f.createShip(),b=f.createShip();
 for(const m of a.children){const p=m.geometry.getAttribute('position'),n=m.geometry.getAttribute('normal'),uv=m.geometry.getAttribute('uv');assert.equal(p.count,n.count);assert.equal(p.count,uv.count);assert.equal(m.geometry.index.count%3,0);assert.ok(m.geometry.index.array.every(x=>x>=0&&x<p.count));assert.ok(p.array.every(Number.isFinite));assert.ok(n.array.every(Number.isFinite));assert.ok(uv.array.every(Number.isFinite));if(m.material.map){const image=m.material.map.image;assert.ok(image.data instanceof Uint8Array);assert.equal(image.data.length,image.width*image.height*4);assert.ok(image.width<=512);assert.equal(m.material.map,b.children.find(x=>x.name===m.name).material.map);}}
 const box=new THREE.Box3().setFromObject(a);assert.ok(box.min.y<-2&&box.max.y>15);assert.ok(box.min.z<-12&&box.max.z>8);assert.ok(box.max.x-box.min.x>7);f.dispose();
});
test('sail surfaces are curved and flag mesh billows; all LOD shapes fit visual bounds',()=>{
 const f=createShipModelFactory(THREE,{textureSize:256});for(const q of SHIP_MODEL_INFO.qualities){const ship=f.createShip(1,'#a94231',{quality:q});for(const name of ['woven linen','compass linen','flag shape']){const m=ship.children.find(a=>a.name===name);assert.ok(m);const p=m.geometry.getAttribute('position');m.geometry.computeBoundingBox();assert.ok(m.geometry.boundingBox.max.z-m.geometry.boundingBox.min.z>1);}
 const bbox=new THREE.Box3().setFromObject(ship);assert.ok(bbox.max.y>16&&bbox.min.z<-12);}
 f.dispose();
});
test('invalid options rejected and no legacy box-only model',()=>{
 assert.throws(()=>createShipModelFactory(null),TypeError);const f=createShipModelFactory(THREE);assert.throws(()=>f.createShip(0),RangeError);assert.throws(()=>f.createShip(1,'url'),TypeError);assert.throws(()=>f.createShip(1,'#123456',{quality:'other'}),RangeError);assert.ok(f.createShip().children.some(x=>x.name==='hull shell'));f.dispose();
});
