import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createLandIndex} from './navigation.mjs';
import {createVictoryMatch,applyVictoryLobbyAction} from './victory.mjs';
import {createWeatherSnapshot} from './weather.mjs';
import {DEFAULT_PORT_CATALOG,PORT_PROFILE_FIELDS,createPortEconomy,executePortAction,verifyPortEconomy} from './port-economy.mjs';
import {quoteFleetPartRepair,planFleetPartRepair} from './fleet-maintenance.mjs';
const ix=createLandIndex(JSON.parse(readFileSync(new URL('../data/ne_110m_land.geojson',import.meta.url),'utf8')));
const T=1_000_000,actorId='captain',lisbon=DEFAULT_PORT_CATALOG[0].anchor;
function fixture({balance=1000,dock=true,hull=82}={}){
 const ctx={actorId,navState:{...lisbon,sailing:false,speed:0},landIndex:ix,nowMs:T,motionNowMs:0};
 const profile={mode:'solo',capacity:1,durationChoices:[7,30],worldStartDay:1,virtualDays:30,discoveryMode:'per_player',initialBalance:balance,soloTargets:{wealth:2000,discovery:1,trade_profit:500,naval_power:20},discoveryIds:[...PORT_PROFILE_FIELDS.discoveryIds,'atlantic-mark'],tradeItemIds:[...PORT_PROFILE_FIELDS.tradeItemIds],ports:PORT_PROFILE_FIELDS.ports.map(x=>({...x})),shipClasses:[{id:'caravel',power:10}]};
 let victory=createVictoryMatch(profile,{matchId:'part-repair-test',nowMs:T});
 for(const action of [{type:'register'},{type:'vote',goal:'wealth',durationDays:7},{type:'ready',ready:true}])victory=applyVictoryLobbyAction(victory,action,ctx);
 let state=createPortEconomy(victory,{landIndex:ix,cargoCapacity:60});
 const weather=createWeatherSnapshot({seed:'fixture',nowMs:0,ships:[{id:'flagship',hull,supplies:68}]});
 if(dock){const r=executePortAction(state,victory,weather,{type:'dock',seq:1,portId:'lisbon'},ctx);state=r.state;victory=r.victory;}
 return {state,victory,weather,parts:{flagship:{sailMilli:0,steeringMilli:45001}},ctx};
}
const cmd={shipId:'flagship',zone:'sail',units:10};
const quote=(f,c=cmd)=>quoteFleetPartRepair(f.state,f.victory,f.weather,f.parts,c,f.ctx);
const plan=(f,q)=>planFleetPartRepair(f.state,f.victory,f.weather,f.parts,q,f.ctx);
const denied=(fn,code)=>assert.throws(fn,e=>e.code===code);
test('partial docked repair costs real local coins/time; original snapshots unchanged; strict weather remains unchanged',()=>{
 const f=fixture(),before=structuredClone({state:f.state,victory:f.victory,weather:f.weather,parts:f.parts}),q=quote(f),r=plan(f,q);
 assert.equal(q.cost,40);assert.equal(q.durationMs,3000000);assert.equal(r.victory.players[0].balance,960);assert.equal(r.state.serviceTreasury,40);assert.equal(r.nextClockMs,T+3000000);assert.equal(r.partsById.flagship.sailMilli,10000);assert.equal(r.partsById.flagship.steeringMilli,45001);assert.equal(r.victory.players[0].tradeProfit,0);assert.equal(r.weather,f.weather);assert.ok(verifyPortEconomy(r.state,r.victory));
 assert.deepEqual({state:f.state,victory:f.victory,weather:f.weather,parts:f.parts},before);
 const re={...f,state:r.state,victory:r.victory,parts:r.partsById,ctx:{...f.ctx,nowMs:r.nextClockMs}};denied(()=>plan(re,q),'stale_part_repair_quote');
});
test('partial-unit ceiling and repair cap; no free repair/full repair',()=>{
 const f=fixture(),q=quote(f,{...cmd,zone:'steering',units:100}),r=plan(f,q);assert.equal(q.restoredMilli,54999);assert.equal(q.cost,220);assert.equal(r.partsById.flagship.steeringMilli,100000);
 denied(()=>quote({...f,parts:r.partsById},{...cmd,zone:'steering'}),'nothing_to_recover');
});
test('sailing/sea/not docked and wrong location denied',()=>{
 denied(()=>quote(fixture({dock:false})),'docked_port_required');
 const f=fixture();denied(()=>quote({...f,ctx:{...f.ctx,navState:{...f.ctx.navState,sailing:true,speed:1}}}),'docked_port_required');
 denied(()=>quote({...f,ctx:{...f.ctx,navState:{...DEFAULT_PORT_CATALOG[1].anchor,sailing:false,speed:0}}}),'docked_port_required');
});
test('low coins, fake quote, ledger changes and sunk ship refused',()=>{
 const low=fixture({balance:5});denied(()=>plan(low,quote(low)),'insufficient_gold');
 const f=fixture(),q=quote(f);denied(()=>plan(f,{...q,cost:0}),'stale_part_repair_quote');
 denied(()=>plan(f,{...q,durationMs:0}),'stale_part_repair_quote');
 denied(()=>quote(fixture({hull:0})),'disabled_ship_requires_separate_recovery');
 denied(()=>quote(f,{...cmd,shipId:'ghost'}),'ship_not_owned');
});
test('clock rollback/deadline and malformed exact maps denied',()=>{
 const f=fixture();denied(()=>quote({...f,ctx:{...f.ctx,nowMs:T-1}}),'clock_rollback');
 denied(()=>quote({...f,ctx:{...f.ctx,nowMs:f.victory.endsAtMs-1000}}),'part_repair_world_deadline');
 denied(()=>quote({...f,parts:{flagship:{sailMilli:-1,steeringMilli:100000}}}),'invalid_voyage_parts');
});
