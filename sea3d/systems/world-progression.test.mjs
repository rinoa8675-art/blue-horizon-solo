import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createLandIndex,advanceToward,greatCircleDistanceKm} from './navigation.mjs';
import {DEFAULT_PORT_CATALOG,PORT_PROFILE_FIELDS,createPortEconomy,executePortAction,recordPortVoyageSegment,getPortContext,quotePortTrade,quotePortService,verifyPortEconomy} from './port-economy.mjs';
import {createVictoryMatch,applyVictoryLobbyAction,getVictoryView,advanceVictory,VICTORY_DAY_MS,validateVictoryProfile} from './victory.mjs';
import {createWeatherSnapshot} from './weather.mjs';
import {WORLD_PORT_CATALOG,WORLD_PROFILE_FIELDS,WORLD_ROUTES,WORLD_CHAPTERS,WORLD_CLOCK_RECOMMENDATION,SUGGESTED_SOLO_TARGETS,mergeWorldVictoryProfile,getWorldProgression,getSoloWorldProgression,canUseWorldPort,executeWorldPortAction,getWorldPortContext,validateWorldAtlas,planWorldRoute,referenceTradeHints,WorldProgressionError} from './world-progression.mjs';
const mapBytes=readFileSync(new URL('../data/ne_110m_land.geojson',import.meta.url)),ix=createLandIndex(JSON.parse(mapBytes.toString('utf8')));
const T=1_000_000,A='captain',byId=id=>WORLD_PORT_CATALOG.find(p=>p.id===id),atlas=validateWorldAtlas(ix);
const baseProfile={mode:'solo',capacity:1,durationChoices:[7,30],worldStartDay:1,virtualDays:30,discoveryMode:'per_player',initialBalance:1000,soloTargets:{wealth:2000,discovery:1,trade_profit:500,naval_power:20},discoveryIds:[...PORT_PROFILE_FIELDS.discoveryIds,'atlantic-mark'],tradeItemIds:[...PORT_PROFILE_FIELDS.tradeItemIds],ports:structuredClone(PORT_PROFILE_FIELDS.ports),shipClasses:[{id:'caravel',power:10}]};
let itineraryReport=null;
function fixture(goal='discovery',duration=30,{timeScale=WORLD_CLOCK_RECOMMENDATION.gameMsPerMotionMs,targets=SUGGESTED_SOLO_TARGETS[30]}={}){
 const p=mergeWorldVictoryProfile(baseProfile,{soloTargets:targets});let v=createVictoryMatch(p,{matchId:'world-atlas-proof',nowMs:T});
 for(const action of [{type:'register'},{type:'vote',goal,durationDays:duration},{type:'ready',ready:true}])v=applyVictoryLobbyAction(v,action,{actorId:A,nowMs:T});
 const state=createPortEconomy(v,{landIndex:ix,ports:WORLD_PORT_CATALOG,cargoCapacity:60});
 return {state,victory:v,weather:createWeatherSnapshot({seed:'world-atlas-proof',nowMs:0,ships:[{id:'flagship',hull:100,supplies:100}]}),nowMs:T,motionMs:0,timeScale,legs:0,km:0};
}
function ctx(f){return {actorId:A,navState:{...f.state.players[A].position,sailing:false,speed:0},landIndex:ix,nowMs:f.nowMs,motionNowMs:f.motionMs}}
function cmd(f,type,fields={}){const seq=f.state.players[A].seq+1;return executeWorldPortAction(f.state,f.victory,f.weather,{type,seq,...fields},ctx(f))}
function apply(f,r){f.state=r.state;f.victory=r.victory;f.weather=r.weather;return r}
function dock(f,id){return apply(f,cmd(f,'dock',{portId:id}))}
function depart(f){return apply(f,cmd(f,'depart'))}
function travel(f,dest){
 let from=f.state.players[A].position;
 while(greatCircleDistanceKm(from,dest)>.001){const to=advanceToward(from,dest,12).position,km=greatCircleDistanceKm(from,to),dt=Math.ceil(km/1.33*1000)+1;f.motionMs+=dt;f.nowMs+=dt*f.timeScale;
  const r=recordPortVoyageSegment(f.state,f.victory,{seq:f.state.players[A].travelSeq+1,from,to},{actorId:A,landIndex:ix,nowMs:f.nowMs,motionNowMs:f.motionMs});apply(f,{...r,weather:f.weather});f.legs++;f.km+=km;from=to}
}
function go(f,from,to){const v=getSoloWorldProgression(f.victory,A),plan=planWorldRoute(ix,{from,to,visitedPortIds:v.visited});assert.equal(plan.ok,true);depart(f);for(const q of plan.waypoints.slice(1))travel(f,q);dock(f,to);return plan}
function trade(f,side,item,qty){const q=quotePortTrade(f.state,f.victory,{...ctx(f),side,item,qty});return apply(f,cmd(f,'market.'+side,{item,qty,expectedPrice:q.expectedPrice,expectedRevision:q.expectedRevision,expectedTotal:q.expectedTotal,expectedLedgerRevision:q.expectedLedgerRevision})).result}
function rest(f){if(!f.state.players[A].fatigueBps)return 0;const q=quotePortService(f.state,f.victory,f.weather,{...ctx(f),type:'rest'});const r=apply(f,cmd(f,'rest',{expectedCost:q.expectedCost,expectedLedgerRevision:q.expectedLedgerRevision,expectedResource:q.expectedResource}));assert.equal(f.state.players[A].fatigueBps,0);return r.result.cost}
test('existing origin ports remain exact unchanged references; new schema valid',()=>{
 assert.equal(WORLD_PORT_CATALOG.length,10);assert.equal(WORLD_PORT_CATALOG[0],DEFAULT_PORT_CATALOG[0]);assert.equal(WORLD_PORT_CATALOG[1],DEFAULT_PORT_CATALOG[1]);assert.deepEqual(WORLD_PROFILE_FIELDS.ports.slice(0,2),PORT_PROFILE_FIELDS.ports);assert.equal(WORLD_PROFILE_FIELDS.tradeItemIds.length,11);assert.equal(WORLD_PROFILE_FIELDS.discoveryIds.length,9);
 const p=mergeWorldVictoryProfile(baseProfile);assert.ok(validateVictoryProfile(p));assert.deepEqual(p.soloTargets,baseProfile.soloTargets);assert.ok(p.discoveryIds.includes('atlantic-mark'));assert.equal(baseProfile.ports.length,2);
 assert.throws(()=>mergeWorldVictoryProfile({...baseProfile,ports:[{id:'lisbon',power:99}]}),/world_port_power_conflict/);
});
test('exact Natural Earth map: anchors and 24-point arrival ring, all 25 route legs both ways water; no overlap',()=>{
 assert.equal(atlas.ok,true);assert.equal(atlas.ports.length,10);assert.equal(atlas.routes.length,10);assert.equal(atlas.routes.reduce((n,r)=>n+r.segments.length,0),25);assert.ok(atlas.ports.every(p=>p.status==='near_coast'&&p.ringWater&&p.coastKm>=8&&p.coastKm<25));
 const blocked=['porto-coruna','lagos-cadiz','tangier-casablanca','casablanca-safi','safi-agadir'];
 for(const id of blocked){const r=WORLD_ROUTES.find(x=>x.id===id);assert.equal(ix.checkRoute(byId(r.from).anchor,byId(r.to).anchor,{stepKm:2}).status,'land_or_coast');assert.ok(atlas.routes.find(x=>x.id===id).ok)}
});
test('staged progression, no locked shortcut, bidirectional route and exact original opening; unknown fails',()=>{
 let p=getWorldProgression([],'discovery');assert.deepEqual(p.unlocked,['lisbon','setubal']);
 assert.deepEqual(canUseWorldPort('porto',[]),{ok:false,reason:'world_port_locked',missing:['setubal']});
 assert.equal(planWorldRoute(ix,{from:'lisbon',to:'agadir',visitedPortIds:[]}).ok,false);
 p=getWorldProgression(['setubal']);assert.deepEqual(p.next,['porto','lagos']);const route=planWorldRoute(ix,{from:'setubal',to:'porto',visitedPortIds:['setubal']});assert.deepEqual(route.ports,['setubal','lisbon','porto']);
 const reverse=planWorldRoute(ix,{from:'porto',to:'setubal',visitedPortIds:['setubal','porto']});assert.deepEqual(reverse.waypoints,[...route.waypoints].reverse());assert.equal(reverse.distanceKm,route.distanceKm);
 const first=planWorldRoute(ix,{from:'lisbon',to:'setubal',visitedPortIds:[]});assert.equal(first.distanceKm,atlas.routes[0].distanceKm);
 assert.throws(()=>getWorldProgression(['ghost']),/known port/);assert.equal(canUseWorldPort('ghost',[]).reason,'unknown_port');
});
test('all 11 goods present in at least two markets; every edge has actual bounded reference trading opportunity',()=>{
 for(const item of WORLD_PROFILE_FIELDS.tradeItemIds)assert.ok(WORLD_PORT_CATALOG.filter(p=>p.goods.some(g=>g.id===item)).length>=2,item);
 for(const r of WORLD_ROUTES)assert.ok(referenceTradeHints(r.from,r.to,5).some(h=>h.referenceProfit>0),r.id);
 assert.equal(referenceTradeHints('lisbon','setubal',5)[0].item,'spice');assert.ok(Object.keys(WORLD_CHAPTERS).length===10);
});
test('new local campaign dock gate prevents premature Porto despite actual map arrival; old economy unchanged',()=>{
 const f=fixture();dock(f,'lisbon');depart(f);travel(f,byId('porto').anchor);
 const open=getPortContext(f.state,f.victory,ctx(f));assert.ok(open.dockCandidates.some(x=>x.id==='porto'));
 const filtered=getWorldPortContext(f.state,f.victory,ctx(f));assert.equal(filtered.dockCandidates.some(x=>x.id==='porto'),false);assert.ok(filtered.lockedDockCandidates.some(x=>x.id==='porto'&&x.missing.includes('setubal')));
 const orig=structuredClone(f.state);assert.throws(()=>cmd(f,'dock',{portId:'porto'}),e=>e instanceof WorldProgressionError&&e.code==='world_port_locked');assert.deepEqual(f.state,orig);
 // Existing port-economy intentionally stays unchanged: the wrapper is mandatory for new campaign.
 assert.equal(f.victory.discoveries.length,0);
});
test('actual existing Lisbon/Setubal quote and sale still unchanged when using expanded catalog',()=>{
 const f=fixture('wealth',7,{timeScale:3600,targets:baseProfile.soloTargets});dock(f,'lisbon');
 const bought=trade(f,'buy','spice',30);assert.equal(bought.total,909);
 go(f,'lisbon','setubal');const sold=trade(f,'sell','spice',30);assert.equal(sold.profit,1392);assert.equal(sold.balance,2392);assert.equal(getVictoryView(f.victory,{actorId:A,nowMs:f.nowMs}).goalReached,true);assert.ok(verifyPortEconomy(f.state,f.victory));
});
test('actual full staged 30-day itinerary: all nine dock discoveries, 8 trades, real conservation and chosen victory',()=>{
 const f=fixture('discovery',30),visits=[],deals=[];dock(f,'lisbon');trade(f,'buy','spice',5);
 const itinerary=[
  ['setubal','spice','cloth'],['porto','cloth','wine'],['coruna','wine',null],['lagos',null,'fish'],['cadiz','fish','ceramics'],['tangier','ceramics','dye'],['casablanca','dye','copper'],['safi','copper','ceramics'],['agadir','ceramics',null]
 ];
 let last='lisbon',totalRest=0,routeKm=0;
 for(const [port,sell,buy] of itinerary){const plan=go(f,last,port);routeKm+=plan.distanceKm;if(sell){const r=trade(f,'sell',sell,5);assert.ok(r.profit>0);deals.push({port,item:sell,profit:r.profit,balance:r.balance})}if(buy)trade(f,'buy',buy,5);totalRest+=rest(f);
  const pr=getSoloWorldProgression(f.victory,A);assert.ok(pr.visited.includes(port));visits.push({id:port,day:(f.nowMs-T)/VICTORY_DAY_MS,unlockedNext:pr.next});last=port;assert.ok(verifyPortEconomy(f.state,f.victory));}
 const v=getVictoryView(f.victory,{actorId:A,nowMs:f.nowMs});assert.equal(v.goalReached,true);assert.equal(v.target,9);assert.equal(f.victory.discoveries.length,9);assert.ok(f.nowMs<T+30*VICTORY_DAY_MS);assert.equal(f.state.players[A].position.latitude,byId('agadir').anchor.latitude);
 const final=advanceVictory(f.victory,T+30*VICTORY_DAY_MS);assert.equal(final.result.winners[0],A);assert.ok(verifyPortEconomy(f.state,final));
 itineraryReport={visited:visits,routeKm,recordedKm:f.km,actualRecordedSegments:f.legs,tradeDeals:deals,totalRestCost:totalRest,finalBalance:f.victory.players[0].balance,tradeProfit:f.victory.players[0].tradeProfit,gameDays:(f.nowMs-T)/VICTORY_DAY_MS,timeScale:f.timeScale,goal:'discovery',target:v.target,goalReached:v.goalReached,finalResult:final.result,notice:'Actual local port engine and authoritative-like motion receipt validation, not a live server or real weather/physical sea trial.'};
 console.log('WORLD ITINERARY',JSON.stringify(itineraryReport));
});
test('candidate report records exact map and route checks',()=>{
 assert.ok(itineraryReport);
 const report={mapSha256:createHash('sha256').update(mapBytes).digest('hex'),atlas,itinerary:itineraryReport,referenceTradeHints:WORLD_ROUTES.map(r=>({route:r.id,hints:referenceTradeHints(r.from,r.to,5)}))};
 writeFileSync(new URL('../../world-atlas-report.json',import.meta.url),JSON.stringify(report,null,2));
});

