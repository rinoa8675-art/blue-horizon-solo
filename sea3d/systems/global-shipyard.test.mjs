import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createLandIndex} from './navigation.mjs';
import {loadGlobalAtlas} from './global-atlas.mjs';
import {prepareGlobalCampaign,globalLocalLobby} from './global-campaign.mjs';
import {applyVictoryLobbyAction,applyVerifiedVictoryEvent} from './victory.mjs';
import {createPortEconomy,verifyPortEconomy,executePortAction} from './port-economy.mjs';
import {createWeatherSnapshot} from './weather.mjs';
import {createResearchState,getResearchView,startResearch} from './research.mjs';
import {createGlobalShipyardState,getGlobalShipyardView,quoteGlobalShipyard,commitGlobalShipyard} from './global-shipyard.mjs';
const read=f=>JSON.parse(readFileSync(new URL('../data/global-atlas/'+f,import.meta.url)));
const atlas=await loadGlobalAtlas(read),catalog=read('ships.json'),ix=createLandIndex(JSON.parse(readFileSync(new URL('../data/ne_110m_land.json',import.meta.url))));
async function fixture(scenarioId='late_1592',startPortId='yeosu',gold=30000){
 const c=await prepareGlobalCampaign(atlas,{scenarioId,startPortId});c.profile.initialBalance=gold;c.profile.soloTargets.wealth=gold+1; // test funding only
 let v=globalLocalLobby(c,'captain',1000),now=1000;
 for(const a of [{type:'vote',goal:'wealth',durationDays:30},{type:'ready',ready:true}])v=applyVictoryLobbyAction(v,a,{actorId:'captain',nowMs:now});
 let e=createPortEconomy(v,{landIndex:ix,ports:c.ports,startPortId});
 const ctx=()=>({actorId:'captain',nowMs:now,motionNowMs:0,navState:{...e.players.captain.position,sailing:false,speed:0},landIndex:ix});
 const w=createWeatherSnapshot({seed:'shipyard-test',nowMs:0,ships:[{id:'flagship',hull:100,supplies:100}]});
 ({state:e,victory:v}=executePortAction(e,v,w,{seq:1,type:'dock',portId:startPortId},ctx()));
 v=applyVerifiedVictoryEvent(v,{kind:'fleet',seq:v.eventSeq+1,revision:1,ships:[{shipId:'flagship',classId:'caravel',hullBps:7500,active:true},{shipId:'escort_1',classId:'caravel',hullBps:9000,active:true}]},ctx());
 let s=createGlobalShipyardState(v),r=createResearchState(v);
 const args=()=>[s,v,e,r,c,catalog,ctx()];
 const view=()=>getGlobalShipyardView(...args());
 const quote=(type,target)=>quoteGlobalShipyard(...args(),{type,target});
 const commit=(q,modelReady=false)=>{const res=commitGlobalShipyard(...args(),q,{modelReady});({state:s,victory:v,economy:e}=res);return res};
 function research(id){const a=getResearchView(r,v,e,ctx()),t=a.techs.find(x=>x.id===id);const res=startResearch(r,v,e,{techId:id,expectedRevision:a.revision,expectedLedgerRevision:a.ledgerRevision,expectedGold:t.gold,commandId:'test-'+id},ctx());({state:r,victory:v,economy:e}=res);now=res.receipt.finishAtMs;return res;}
 return {view,quote,commit,research,read:()=>({s,v,e,r}),args};
}
test('early era hides modeled ships, alternate unlocks visibility only, wrong port denies',async()=>{
 const early=await fixture('early_1480');assert.equal(early.view().offers.length,0);assert.ok(early.view().permitReasons.includes('era_locked'));
 const alt=await fixture('alternate_sandbox');assert.equal(alt.view().offers.length,2);assert.ok(!alt.view().permitOk);
 const wrong=await fixture('late_1592','lisbon');assert.throws(()=>wrong.view(),/joseon_dock_required/);
});
test('late era research and permit do not confer free ownership; acquisition conserves actual funds and hull',async()=>{
 const f=await fixture();assert.ok(f.view().offers.every(s=>!s.ok));assert.throws(()=>f.quote('permit','joseon_shipwright'),/research_required/);
 f.research('coast_navigation');f.research('regional_shipwright');
 assert.equal(f.view().balance,29710);assert.equal(f.view().permitOk,true);
 const p=f.quote('permit','joseon_shipwright');const permit=f.commit(p);assert.equal(permit.balance,29530);assert.throws(()=>f.commit(p));
 assert.equal(f.view().offers.find(s=>s.id==='panokseon').ok,true);assert.equal(f.view().offers.find(s=>s.id==='turtle_ship').ok,false);
 const q=f.quote('purchase','panokseon');assert.throws(()=>f.commit(q,false),/model_not_ready/);assert.equal(f.view().balance,29530);
 const result=f.commit(q,true);assert.equal(result.balance,22130);
 assert.deepEqual(result.victory.players[0].fleet,[{shipId:'flagship',classId:'panokseon',hullBps:7500,active:true},{shipId:'escort_1',classId:'caravel',hullBps:9000,active:true}]);
 assert.ok(verifyPortEconomy(result.economy,result.victory));assert.throws(()=>f.commit(q,true));
 f.research('fleet_management');const turtle=f.commit(f.quote('purchase','turtle_ship'),true);assert.equal(turtle.balance,11430);assert.equal(turtle.victory.players[0].fleet[0].classId,'turtle_ship');assert.ok(verifyPortEconomy(turtle.economy,turtle.victory));
});
test('normal opening funds after research and permit still not enough; no hidden credit',async()=>{
 const f=await fixture('late_1592','yeosu',1000);for(const t of ['coast_navigation','regional_shipwright','fleet_management'])f.research(t);f.commit(f.quote('permit','joseon_shipwright'));
 assert.equal(f.view().balance,330);assert.ok(f.view().offers.every(s=>s.reasons.includes('insufficient_gold')));assert.throws(()=>f.quote('purchase','turtle_ship'),/insufficient_gold/);
});
