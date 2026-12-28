import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createLandIndex,greatCircleDistanceKm,advanceToward} from './navigation.mjs';
import {loadGlobalAtlas} from './global-atlas.mjs';
import {prepareGlobalCampaign,globalLocalLobby,globalVoyagePlan,globalAdjacentRoutes,globalShipPreview,GLOBAL_MOTION_CLOCK_RATE} from './global-campaign.mjs';
import {applyVictoryLobbyAction,validateVictoryProfile,getVictoryView,advanceVictory} from './victory.mjs';
import {createPortEconomy,verifyPortEconomy,executePortAction,recordPortVoyageSegment,quotePortTrade} from './port-economy.mjs';
import {createWeatherSnapshot} from './weather.mjs';
import {allowedLocationActions} from './location-menu.mjs';
const read=f=>JSON.parse(readFileSync(new URL('../data/global-atlas/'+f,import.meta.url)));
const atlas=await loadGlobalAtlas(read),ix=createLandIndex(JSON.parse(readFileSync(new URL('../data/ne_110m_land.json',import.meta.url))));
const full=await prepareGlobalCampaign(atlas,{scenarioId:'alternate_sandbox',startPortId:'lisbon'}),early=await prepareGlobalCampaign(atlas,{scenarioId:'early_1480',startPortId:'yeosu'}),late=await prepareGlobalCampaign(atlas,{scenarioId:'late_1592',startPortId:'yeosu'});
const ships=read('ships.json');
const results={};
function fixture(campaign){
 let v=globalLocalLobby(campaign,'captain',1000),now=1000,motion=0;
 for(const action of [{type:'vote',goal:'trade_profit',durationDays:30},{type:'ready',ready:true}])v=applyVictoryLobbyAction(v,action,{actorId:'captain',nowMs:now});
 let st=createPortEconomy(v,{landIndex:ix,ports:campaign.ports,startPortId:campaign.startPortId});
 let w=createWeatherSnapshot({seed:'global-local-test',nowMs:0,ships:[{id:'flagship',hull:100,supplies:100}]});
 const ctx=()=>({actorId:'captain',navState:{...st.players.captain.position,sailing:false,speed:0},landIndex:ix,nowMs:now,motionNowMs:motion});
 const apply=r=>{st=r.state;v=r.victory;w=r.weather??w;return r.result};
 const cmd=(type,fields={})=>apply(executePortAction(st,v,w,{type,seq:st.players.captain.seq+1,...fields},ctx()));
 const trade=(side,item,qty)=>{const q=quotePortTrade(st,v,{...ctx(),side,item,qty});return cmd('market.'+side,{item,qty,expectedPrice:q.expectedPrice,expectedRevision:q.expectedRevision,expectedTotal:q.expectedTotal,expectedLedgerRevision:q.expectedLedgerRevision})};
 const go=(to)=>{
  const from=st.players.captain.portId,route=globalVoyagePlan(campaign,from,to);assert.ok(route.ok,route.reason);cmd('depart');
  for(const dest of route.waypoints.slice(1)){
   let previous=st.players.captain.position;
   while(greatCircleDistanceKm(previous,dest)>.001){
    const next=advanceToward(previous,dest,12).position,dt=Math.ceil(greatCircleDistanceKm(previous,next)/1.33*1000)+1;
    motion+=dt;now+=dt*GLOBAL_MOTION_CLOCK_RATE;apply(recordPortVoyageSegment(st,v,{seq:st.players.captain.travelSeq+1,from:previous,to:next},{actorId:'captain',landIndex:ix,nowMs:now,motionNowMs:motion}));previous=next;
   }
  }
  cmd('dock',{portId:to});return route;
 };
 return {cmd,trade,go,get v(){return v},get s(){return st},get now(){return now},get clock(){return getVictoryView(v,{actorId:'captain',nowMs:now}).clock}};
}
test('global mode alone extends local catalog cap without loosening original or competition profile',()=>{
 assert.equal(full.ports.length,98);assert.ok(early.ports.length<98&&early.ports.length>64);assert.ok(late.ports.length<98&&late.ports.length>64);
 const original=structuredClone(full.profile);delete original.catalogScope;assert.equal(validateVictoryProfile(original),false);
 const multiplayer=structuredClone(full.profile);multiplayer.mode='competition';multiplayer.capacity=8;assert.equal(validateVictoryProfile(multiplayer),false);
 const f=fixture(full);assert.equal(Object.keys(f.s.ports).length,98);assert.ok(verifyPortEconomy(f.s,f.v));
 results.ports={alternate:98,early:early.ports.length,late:late.ports.length};
});
test('full shared ledger cross-region actual sail and trade Cádiz→Málaga without region reset',()=>{
 const f=fixture(full);f.cmd('dock',{portId:'lisbon'});
 const purchase=f.trade('buy','spice',2),startCoins=f.s.totalCoins;assert.equal(purchase.total,37);
 const cadiz=f.go('cadiz');assert.equal(f.s.players.captain.portId,'cadiz');
 const snapshotCoins=f.v.players[0].balance,lots=JSON.stringify(f.v.players[0].lots),beforeTime=f.now;
 const malaga=f.go('malaga');assert.equal(f.s.players.captain.portId,'malaga');
 assert.equal(f.s.totalCoins,startCoins);assert.equal(f.v.players[0].balance,snapshotCoins);assert.equal(JSON.stringify(f.v.players[0].lots),lots);assert.ok(f.now>beforeTime);assert.ok(f.v.discoveries.some(x=>x.placeId==='cadiz')&&f.v.discoveries.some(x=>x.placeId==='malaga'));
 const sell=f.trade('sell','spice',2);assert.ok(sell.profit>0);assert.ok(verifyPortEconomy(f.s,f.v));assert.equal(f.v.players[0].tradeProfit,sell.profit);
 results.crossRegion={purchase:purchase.total,sold:sell.total,profit:sell.profit,balance:sell.balance,cadizDistance:Math.round(cadiz.distanceKm),malagaDistance:Math.round(malaga.distanceKm),discoveries:f.v.discoveries.map(x=>x.placeId),worldDays:f.clock.virtualElapsedDays,motionReceipts:f.s.players.captain.travelSeq};
});
test('actual Korean-route shared economy Yeosu→Busan, no forced global balance reset',()=>{
 const f=fixture(late);f.cmd('dock',{portId:'yeosu'});const bought=f.trade('buy','tea',2);assert.equal(bought.total,35);
 assert.ok(globalAdjacentRoutes(late,'yeosu').some(r=>r.to==='busan'));
 const route=f.go('busan'),sold=f.trade('sell','tea',2);
 assert.equal(sold.total,39);assert.equal(sold.profit,4);assert.equal(sold.balance,1004);assert.equal(f.v.discoveries[0].placeId,'busan');assert.ok(verifyPortEconomy(f.s,f.v));
 results.korean={distance:Math.round(route.distanceKm),bought:bought.total,sold:sold.total,balance:sold.balance,profit:sold.profit,discovery:f.v.discoveries[0].placeId,worldDays:f.clock.virtualElapsedDays};
});
test('different eras and region-specific ship catalogue require research and permits; no live purchase',()=>{
 assert.deepEqual(globalShipPreview(early,ships,'yeosu',0).map(s=>s.id),['joseon_cargo']);
 assert.ok(!globalShipPreview(early,ships,'yeosu',20).some(s=>s.id==='turtle_ship'));
 const menu=globalShipPreview(late,ships,'yeosu',0),t=menu.find(s=>s.id==='turtle_ship');
 assert.ok(menu.some(s=>s.id==='panokseon'));assert.ok(t&&!t.offer.ok&&t.offer.reasons.includes('research_required')&&t.offer.reasons.includes('permit_required'));assert.equal(t.modelAssetStatus,'not-connected');
 assert.ok(!globalShipPreview(full,ships,'lisbon',0).some(s=>s.id==='turtle_ship'));
});
test('optional ship catalog location action only shown in a docked campaign capability',()=>{
 const s={actorId:'captain',location:{id:'yeosu',kind:'port',label:'여수',confirmed:true,revision:0},capabilities:{}};
 assert.ok(!allowedLocationActions(s).some(x=>x.id==='shipCatalog'));
 s.capabilities.shipCatalog={available:true};assert.ok(allowedLocationActions(s).some(x=>x.id==='shipCatalog'&&x.available));
 s.location.kind='sea';assert.ok(!allowedLocationActions(s).some(x=>x.id==='shipCatalog'));
});
test.after(()=>console.log('GLOBAL_PLAY_EVIDENCE '+JSON.stringify(results)));
