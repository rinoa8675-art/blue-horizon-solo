import test from 'node:test';
import assert from 'node:assert/strict';
import {operationalVoyagePartModifiers} from './voyage-parts.mjs';
import {initialFleet,updateFleet} from '../simulation.mjs';
const parts=(s=100000,t=100000)=>({sailMilli:s,steeringMilli:t});
const ships=[{id:'a',hullMilli:100000},{id:'b',hullMilli:65000},{id:'c',hullMilli:0}];
test('minimum game sail and mean steering only across surviving fleet',()=>{
 const p={a:parts(100000,0),b:parts(0,100000),c:parts(0,0)};
 assert.deepEqual(operationalVoyagePartModifiers(ships,p),{moveMultiplier:.25,turnMultiplier:.625,operationalShips:2});
 assert.deepEqual(operationalVoyagePartModifiers(ships.map(s=>({...s,hullMilli:0})),p),{moveMultiplier:0,turnMultiplier:0,operationalShips:0});
 assert.deepEqual(operationalVoyagePartModifiers(ships,{a:parts(),b:parts(),c:parts(0,0)}),{moveMultiplier:1,turnMultiplier:1,operationalShips:2});
 assert.throws(()=>operationalVoyagePartModifiers(ships,{a:parts(),b:parts()}));
});
test('fictional steering and speed modifiers affect actual updateFleet motion',()=>{
 const a=initialFleet(),b=initialFleet(),q=operationalVoyagePartModifiers(ships,{a:parts(0,0),b:parts(0,0),c:parts(0,0)});
 for(let i=0;i<20;i++){updateFleet(a,.05,1,true);updateFleet(b,.05,1,true,{speedMultiplier:q.moveMultiplier,steeringMultiplier:q.turnMultiplier});}
 assert.ok(Math.abs(b.heading-a.heading*.25)<1e-8);assert.ok(Math.abs(b.speed-a.speed*.25)<1e-8);
 assert.ok(b.latitude!==a.latitude||b.longitude!==a.longitude);
});

