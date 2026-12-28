import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as THREE from '../vendor/three.module.min.mjs';
import {OCEAN_QUALITY,OCEAN_WAVES,buildOceanGeometry,sampleOcean,createOcean} from './ocean.mjs';
test('r170 fixture and bounded concentric geometry',()=>{
 assert.equal(THREE.REVISION,'170');
 for(const [quality,q] of Object.entries(OCEAN_QUALITY)){
  const g=buildOceanGeometry(THREE,{quality,radius:1200,nearRadius:36});
  assert.equal(g.attributes.position.count,1+q.rings*q.segments);
  assert.equal(g.index.count,q.segments*3+(q.rings-1)*q.segments*6);
  assert.ok(Math.max(...g.index.array.slice(-q.segments*6))<g.attributes.position.count);
  const v=g.attributes.position;for(let i=0;i<g.index.count;i+=3){const [a,b,c]=[0,1,2].map(j=>{const k=g.index.array[i+j];return new THREE.Vector3().fromBufferAttribute(v,k)});
   assert.ok(b.sub(a).cross(c.sub(a)).y>0,'front-facing triangle');}
  g.dispose();
 }
});
test('wave height normal deterministic, unit, bounded; time and direction vary',()=>{
 const s=sampleOcean(4,-17,2.5);assert.deepEqual(s,sampleOcean(4,-17,2.5));assert.ok(Math.abs(Math.hypot(...s.normal)-1)<1e-10);
 assert.notEqual(s.height,sampleOcean(4,-17,3.5).height);assert.notEqual(s.height,sampleOcean(10,-17,2.5).height);
 const max=OCEAN_WAVES.reduce((n,w)=>n+w.amplitude,0)*2;for(let i=-100;i<=100;i+=5){assert.ok(Math.abs(sampleOcean(i,i*.5,i/8,2).height)<=max+1e-12)}
 assert.equal(sampleOcean(100,200,50,0,3).height,3);
});
test('analytic slope agrees with numeric height finite difference',()=>{
 const x=42,z=-8,t=7,dx=.0001,s=sampleOcean(x,z,t);const X=(sampleOcean(x+dx,z,t).height-sampleOcean(x-dx,z,t).height)/(dx*2),Z=(sampleOcean(x,z+dx,t).height-sampleOcean(x,z-dx,t).height)/(dx*2);
 assert.ok(Math.abs(s.slope[0]-X)<1e-7);assert.ok(Math.abs(s.slope[1]-Z)<1e-7);
});
test('quality change, uniform-only time update, origin consistent, disposal',()=>{
 const o=createOcean(THREE,{quality:'low',seaLevel:2});const original=o.mesh.geometry,p=original.attributes.position.array.slice();o.update(4,{center:[30,40],seaState:1.2});
 assert.deepEqual(o.mesh.geometry.attributes.position.array,p);assert.equal(o.sample(2,3).height,sampleOcean(2,3,4,1.2,2).height);assert.equal(o.mesh.position.y,2);
 o.setCoast({center:[-120,-230],radii:[145,76]});o.setSun([2,5,-2]);o.setWakes([{position:[4,3],forward:[0,-1],strength:.8}]);
 assert.equal(o.mesh.material.uniforms.uWakeStrength.value[0],.8);o.setWakes([]);assert.equal(o.mesh.material.uniforms.uWakeStrength.value[0],0);
 o.setQuality('medium');assert.notEqual(original,o.mesh.geometry);assert.equal(o.performanceBudget.vertices,11041);const s=new THREE.Scene();s.add(o.mesh);o.dispose();o.dispose();assert.equal(s.children.length,0);assert.throws(()=>o.update(1));
});
test('inputs reject invalid or unbounded parameters',()=>{
 assert.throws(()=>createOcean(THREE,{quality:'invalid'}));assert.throws(()=>createOcean(THREE,{radius:4,nearRadius:8}));assert.throws(()=>sampleOcean(NaN,2));const o=createOcean(THREE);assert.throws(()=>o.setCoast({center:[0,0],radii:[-1,5]}));assert.throws(()=>o.setSun([0,0,0]));assert.throws(()=>o.setWakes([{position:[1,2],forward:[0,0]}]));o.dispose();
});
