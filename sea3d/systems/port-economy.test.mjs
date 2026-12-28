import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createLandIndex,destinationPoint,advanceToward,greatCircleDistanceKm,assessAnchorage} from './navigation.mjs';
import {createVictoryMatch,applyVictoryLobbyAction,applyVerifiedVictoryEvent,advanceVictory,getVictoryView,VICTORY_DAY_MS} from './victory.mjs';
import {createWeatherSnapshot} from './weather.mjs';
import {DEFAULT_PORT_CATALOG,PORT_PROFILE_FIELDS,createPortEconomy,executePortAction,recordPortVoyageSegment,getPortContext,getPortMarket,quotePortTrade,quotePortService,applyTrustedPortCapture,verifyPortEconomy,PortEconomyError} from './port-economy.mjs';
const ix=createLandIndex(JSON.parse(readFileSync(new URL('../data/ne_110m_land.geojson',import.meta.url),'utf8')));
const T=1_000_000,lisbon=DEFAULT_PORT_CATALOG[0].anchor,setubal=DEFAULT_PORT_CATALOG[1].anchor;
const nav=(p,sailing=false,speed=0)=>({...p,sailing,speed});
const profile=(mode='solo',initialBalance=1000)=>({mode,capacity:mode==='solo'?1:2,durationChoices:[7,30],worldStartDay:1,virtualDays:30,discoveryMode:'per_player',initialBalance,soloTargets:{wealth:2000,discovery:1,trade_profit:500,naval_power:20},discoveryIds:[...PORT_PROFILE_FIELDS.discoveryIds,'atlantic-mark'],tradeItemIds:[...PORT_PROFILE_FIELDS.tradeItemIds],ports:PORT_PROFILE_FIELDS.ports.map(x=>({...x})),shipClasses:[{id:'caravel',power:10}]});
function fixture(goal='wealth',duration=7,{mode='solo',initialBalance=1000,capacity=60}={}){
 let v=createVictoryMatch(profile(mode,initialBalance),{matchId:'test-world',nowMs:T});const ids=mode==='solo'?['captain']:['captain','rival'];
 for(const actorId of ids){const ctx={actorId,nowMs:T};v=applyVictoryLobbyAction(v,{type:'register'},ctx);v=applyVictoryLobbyAction(v,{type:'vote',goal,durationDays:duration},ctx);v=applyVictoryLobbyAction(v,{type:'ready',ready:true},ctx);}
 const s=createPortEconomy(v,{landIndex:ix,cargoCapacity:capacity});
 return {state:s,victory:v,weather:createWeatherSnapshot({seed:'fixture',nowMs:0,ships:[{id:'flagship',hull:82,supplies:68}]}),nowMs:T,motionMs:0,timeScale:mode==='solo'?3600:1,actorId:'captain'};
}
function context(f,a=f.actorId,p=f.state.players[a].position){return {actorId:a,navState:nav(p),landIndex:ix,nowMs:f.nowMs,motionNowMs:f.motionMs};}
function cmd(f,type,fields={},ctx=context(f)){const seq=f.state.players[ctx.actorId].seq+1;return executePortAction(f.state,f.victory,f.weather,{type,seq,...fields},ctx);}
function apply(f,r){f.state=r.state;f.victory=r.victory;f.weather=r.weather;return r;}
function dock(f,id){return apply(f,cmd(f,'dock',{portId:id}));}
function trade(f,side,item,qty){
 const q=quotePortTrade(f.state,f.victory,{...context(f),side,item,qty});
 return apply(f,cmd(f,'market.'+side,{item,qty,expectedPrice:q.expectedPrice,expectedRevision:q.expectedRevision,expectedTotal:q.expectedTotal,expectedLedgerRevision:q.expectedLedgerRevision}));
}
function deny(f,fn,code,status){const orig=structuredClone(f);assert.throws(fn,e=>e instanceof PortEconomyError&&e.code===code&&(status===undefined||e.status===status));assert.deepEqual(f,orig);}
function travel(f,dest,a=f.actorId,kmPerSecond=1.33){
 const start=f.state.players[a].position,points=[];let from=start;while(greatCircleDistanceKm(from,dest)>.001){
  const step=advanceToward(from,dest,12),to=step.position;const dt=Math.ceil(greatCircleDistanceKm(from,to)/kmPerSecond*1000)+1;f.motionMs+=dt;f.nowMs+=dt*f.timeScale;
  const seg={seq:f.state.players[a].travelSeq+1,from,to};const r=recordPortVoyageSegment(f.state,f.victory,seg,{actorId:a,landIndex:ix,nowMs:f.nowMs,motionNowMs:f.motionMs});f.state=r.state;f.victory=r.victory;points.push(to);from=to;
 }
 return points;
}
test('actual Natural Earth Lisbon and Setubal water, nearby coast, safe approximate route',()=>{
 for(const p of [lisbon,setubal]){assert.equal(ix.classify(p),'water');assert.equal(assessAnchorage(ix,p).status,'near_coast');}
 const route=ix.checkRoute(lisbon,setubal,{stepKm:5});assert.equal(route.status,'likely_water');assert.ok(route.distanceKm>45&&route.distanceKm<46);assert.equal(route.samples,11);
 const f=fixture();assert.ok(verifyPortEconomy(f.state,f.victory));const view=getPortContext(f.state,f.victory,context(f));assert.equal(view.place,'captain');assert.equal(view.label,'선장실');assert.equal(view.dockCandidates[0].id,'lisbon');assert.ok(!view.menu.some(x=>x.id==='market'));
});
test('dock only at map water in expected range and stopped; no remote teleport or unauthorized market',()=>{
 const f=fixture();
 deny(f,()=>cmd(f,'dock',{portId:'setubal'}),'arrival_range_or_water_required',403);
 deny(f,()=>cmd(f,'dock',{portId:'lisbon'},{...context(f),navState:nav(lisbon,true,1)}),'arrival_range_or_water_required',403);
 deny(f,()=>cmd(f,'dock',{portId:'lisbon'},{...context(f),navState:nav(setubal)}),'navigation_sync_required',409);
 deny(f,()=>quotePortTrade(f.state,f.victory,{...context(f),side:'buy',item:'spice',qty:1}),'docked_port_required',403);
 dock(f,'lisbon');const view=getPortContext(f.state,f.victory,context(f));assert.equal(view.place,'inn');assert.equal(view.label,'여관');assert.ok(view.menu.some(x=>x.id==='market'&&x.enabled));assert.equal(view.owner,false);
 const invalid=getPortContext(f.state,f.victory,{...context(f),navState:nav(setubal)});assert.equal(invalid.readOnly,true);assert.ok(!invalid.menu.some(x=>x.id==='market'));
 apply(f,cmd(f,'depart'));assert.equal(getPortContext(f.state,f.victory,context(f)).place,'captain');
});
test('buy/sell atomic expected quote, balance/stock/FIFO and duplicate retry; stale is 409',()=>{
 const f=fixture();dock(f,'lisbon');const q=quotePortTrade(f.state,f.victory,{...context(f),side:'buy',item:'spice',qty:4});
 assert.equal(q.expectedTotal,18+19+20+21);
 const action={type:'market.buy',seq:f.state.players.captain.seq+1,item:'spice',qty:4,expectedPrice:q.expectedPrice,expectedRevision:q.expectedRevision,expectedTotal:q.expectedTotal,expectedLedgerRevision:q.expectedLedgerRevision};
 const prior=structuredClone(f),r=executePortAction(f.state,f.victory,f.weather,action,context(f));assert.deepEqual(f,prior);apply(f,r);
 assert.equal(f.victory.players[0].balance,922);assert.equal(f.victory.players[0].lots[0].qty,4);assert.equal(f.state.ports.lisbon.goods.spice.stock,96);
 const retry=executePortAction(f.state,f.victory,f.weather,action,context(f));assert.equal(retry.replayed,true);assert.deepEqual(retry.result,r.result);assert.equal(retry.events.length,0);assert.equal(f.state.ports.lisbon.goods.spice.stock,96);
 deny(f,()=>executePortAction(f.state,f.victory,f.weather,{...action,qty:5},context(f)),'command_conflict',409);
 deny(f,()=>executePortAction(f.state,f.victory,f.weather,{...action,seq:action.seq+1},context(f)),'stale_quote',409);
 const lot2=trade(f,'buy','spice',2);assert.equal(lot2.result.total,22+23);
 const sell=trade(f,'sell','spice',5);const originalBasis=78+Math.floor(45/2);assert.equal(sell.result.basis,originalBasis);assert.equal(f.victory.players[0].lots[0].qty,1);assert.equal(f.victory.players[0].lots[0].cost,23);assert.equal(f.victory.players[0].tradeProfit,sell.result.total-originalBasis);assert.ok(verifyPortEconomy(f.state,f.victory));
});
test('same-location price curve cannot pump immediate buy/sell; market race with same price/revision fails stale',()=>{
 const f=fixture();dock(f,'lisbon');const before=f.victory.players[0].balance;const buy=trade(f,'buy','spice',30),sell=trade(f,'sell','spice',30);
 assert.equal(buy.result.total,sell.result.total);assert.equal(f.victory.players[0].balance,before);assert.equal(f.victory.players[0].tradeProfit,0);
 const m=fixture('wealth',7,{mode:'competition'});dock(m,'lisbon');m.actorId='rival';dock(m,'lisbon');
 const rivalCtx=context(m,'rival'),q=quotePortTrade(m.state,m.victory,{...rivalCtx,side:'buy',item:'spice',qty:8});m.actorId='captain';trade(m,'buy','spice',8);
 deny(m,()=>cmd(m,'market.buy',{item:'spice',qty:8,expectedPrice:q.expectedPrice,expectedRevision:q.expectedRevision,expectedTotal:q.expectedTotal,expectedLedgerRevision:q.expectedLedgerRevision},rivalCtx),'stale_quote',409);
});
test('insufficient gold, cargo capacity, wrong item and sell unowned fail without mutation',()=>{
 const f=fixture('wealth',7,{initialBalance:15,capacity:10});dock(f,'lisbon');const q=quotePortTrade(f.state,f.victory,{...context(f),side:'buy',item:'spice',qty:1});
 deny(f,()=>cmd(f,'market.buy',{item:'spice',qty:1,expectedPrice:q.expectedPrice,expectedRevision:q.expectedRevision,expectedTotal:q.expectedTotal,expectedLedgerRevision:q.expectedLedgerRevision}),'insufficient_gold',409);
 const sell=quotePortTrade(f.state,f.victory,{...context(f),side:'sell',item:'spice',qty:1});
 deny(f,()=>cmd(f,'market.sell',{item:'spice',qty:1,expectedPrice:sell.expectedPrice,expectedRevision:sell.expectedRevision,expectedTotal:sell.expectedTotal,expectedLedgerRevision:sell.expectedLedgerRevision}),'insufficient_cargo',409);
 deny(f,()=>quotePortTrade(f.state,f.victory,{...context(f),side:'buy',item:'ghost',qty:1}),'unknown_item',404);
 const c=fixture('wealth',7,{capacity:3});dock(c,'lisbon');trade(c,'buy','spice',3);const one=quotePortTrade(c.state,c.victory,{...context(c),side:'buy',item:'spice',qty:1});
 deny(c,()=>cmd(c,'market.buy',{item:'spice',qty:1,expectedPrice:one.expectedPrice,expectedRevision:one.expectedRevision,expectedTotal:one.expectedTotal,expectedLedgerRevision:one.expectedLedgerRevision}),'cargo_full',409);
});
test('verified sailing segment requires previous point, bounded acceleration, time sequence, water',()=>{
 const f=fixture(),ctx={actorId:'captain',landIndex:ix,nowMs:T+3600000,motionNowMs:1000};
 deny(f,()=>recordPortVoyageSegment(f.state,f.victory,{seq:1,from:lisbon,to:setubal},ctx),'voyage_speed_or_step_limit',409);
 deny(f,()=>recordPortVoyageSegment(f.state,f.victory,{seq:1,from:setubal,to:setubal},ctx),'voyage_start_mismatch',409);
 const good=destinationPoint(lisbon,175,1),seg={seq:1,from:lisbon,to:good};const r=recordPortVoyageSegment(f.state,f.victory,seg,ctx);f.state=r.state;f.victory=r.victory;f.nowMs=ctx.nowMs;f.motionMs=ctx.motionNowMs;
 const replay=recordPortVoyageSegment(f.state,f.victory,seg,ctx);assert.equal(replay.replayed,true);assert.equal(replay.state,f.state);
 deny(f,()=>recordPortVoyageSegment(f.state,f.victory,{...seg,to:destinationPoint(lisbon,170,1)},ctx),'voyage_sequence_conflict',409);
 const coast=destinationPoint(good,90,17);assert.equal(ix.classify(coast),'land');deny(f,()=>recordPortVoyageSegment(f.state,f.victory,{seq:2,from:good,to:coast},{...ctx,nowMs:T+20*3600000,motionNowMs:20000}),'voyage_land_or_unknown',403);
});
for(const duration of [7,30])for(const goal of ['wealth','trade_profit'])test('solo '+duration+' day '+goal+' real local itinerary reaches configured start target and wins at expiry',()=>{
 const f=fixture(goal,duration);dock(f,'lisbon');trade(f,'buy','spice',30);apply(f,cmd(f,'depart'));const route=travel(f,setubal);assert.ok(route.length>=4);dock(f,'setubal');const sold=trade(f,'sell','spice',30);
 assert.equal(sold.result.profit,1392);assert.equal(sold.result.balance,2392);assert.equal(f.victory.players[0].lots.length,0);assert.ok(f.motionMs<60000);assert.ok(f.nowMs<T+duration*VICTORY_DAY_MS);
 const reached=getVictoryView(f.victory,{actorId:'captain',nowMs:f.nowMs});assert.equal(reached.goalReached,true);assert.equal(reached.target,goal==='wealth'?2000:500);
 const end=T+duration*VICTORY_DAY_MS,finished=advanceVictory(f.victory,end);assert.equal(finished.result.winners[0],'captain');assert.equal(finished.result.target,goal==='wealth'?2000:500);assert.ok(verifyPortEconomy(f.state,finished));
 f.nowMs=end;f.victory=finished;deny(f,()=>cmd(f,'depart'),'match_not_running',409);
});
test('competition period highest score wins without solo target; tie semantics remain victory engine',()=>{
 const f=fixture('trade_profit',7,{mode:'competition'});dock(f,'lisbon');trade(f,'buy','spice',30);apply(f,cmd(f,'depart'));travel(f,setubal);dock(f,'setubal');trade(f,'sell','spice',30);
 let view=getVictoryView(f.victory,{actorId:'captain',nowMs:f.nowMs});assert.equal(view.target,null);assert.equal(view.goalReached,null);
 const end=advanceVictory(f.victory,T+7*VICTORY_DAY_MS);assert.equal(end.result.target,null);assert.deepEqual(end.result.winners,['captain']);assert.equal(end.result.standings[0].score,1392);assert.equal(end.result.standings[1].score,0);
});
test('rest/reupply/repair actual costs and state effects, exact quotes and duplicates; weather is not trade basis',()=>{
 const f=fixture();dock(f,'lisbon');apply(f,cmd(f,'depart'));travel(f,setubal);dock(f,'setubal');const b=f.victory.players[0].balance;const fatigue=f.state.players.captain.fatigueBps;assert.ok(fatigue>0);
 const qRest=quotePortService(f.state,f.victory,f.weather,{...context(f),type:'rest'});
 const aRest={type:'rest',seq:f.state.players.captain.seq+1,expectedCost:qRest.expectedCost,expectedLedgerRevision:qRest.expectedLedgerRevision,expectedResource:qRest.expectedResource};
 let r=executePortAction(f.state,f.victory,f.weather,aRest,context(f));apply(f,r);assert.equal(f.state.players.captain.fatigueBps,0);assert.equal(f.victory.players[0].balance,b-12);
 const again=executePortAction(f.state,f.victory,f.weather,aRest,context(f));assert.equal(again.replayed,true);assert.equal(again.events.length,0);
 const q1=quotePortService(f.state,f.victory,f.weather,{...context(f),type:'reupply',shipId:'flagship',units:20});
 apply(f,cmd(f,'reupply',{shipId:'flagship',units:20,expectedCost:q1.expectedCost,expectedLedgerRevision:q1.expectedLedgerRevision,expectedResource:q1.expectedResource}));assert.equal(f.weather.ships[0].suppliesMilli,88000);assert.equal(f.victory.players[0].balance,b-52);
 const q2=quotePortService(f.state,f.victory,f.weather,{...context(f),type:'repair',shipId:'flagship',units:100});assert.equal(q2.expectedCost,54);
 apply(f,cmd(f,'repair',{shipId:'flagship',units:100,expectedCost:q2.expectedCost,expectedLedgerRevision:q2.expectedLedgerRevision,expectedResource:q2.expectedResource}));assert.equal(f.weather.ships[0].hullMilli,100000);assert.equal(f.victory.players[0].balance,b-106);assert.equal(f.state.serviceTreasury,106);assert.equal(f.victory.players[0].tradeProfit,0);
 deny(f,()=>quotePortService(f.state,f.victory,f.weather,{...context(f),type:'repair',shipId:'flagship',units:1}),'nothing_to_recover',409);
 deny(f,()=>quotePortService(f.state,f.victory,f.weather,{...context(f),type:'repair',shipId:'not-owned',units:1}),'ship_not_owned',403);assert.ok(verifyPortEconomy(f.state,f.victory));
});
test('service stale resource/cost/revision and insufficient gold fail closed; disabled hull not revived',()=>{
 const f=fixture('wealth',7,{initialBalance:5});dock(f,'lisbon');const q=quotePortService(f.state,f.victory,f.weather,{...context(f),type:'repair',shipId:'flagship',units:10});
 deny(f,()=>cmd(f,'repair',{shipId:'flagship',units:10,expectedCost:q.expectedCost,expectedLedgerRevision:q.expectedLedgerRevision,expectedResource:q.expectedResource}),'insufficient_gold',409);
 deny(f,()=>cmd(f,'repair',{shipId:'flagship',units:10,expectedCost:q.expectedCost-1,expectedLedgerRevision:q.expectedLedgerRevision,expectedResource:q.expectedResource}),'stale_service_quote',409);
 f.weather.ships[0].hullMilli=0;deny(f,()=>quotePortService(f.state,f.victory,f.weather,{...context(f),type:'repair',shipId:'flagship',units:10}),'disabled_ship_requires_separate_recovery',409);
});
test('manor is only verified battle outcome, UI ownership action denied, raw victory claim alone does not open it',()=>{
 const f=fixture();dock(f,'lisbon');const raw={seq:f.victory.eventSeq+1,kind:'port_control',portId:'lisbon',controlled:true};
 const forged=applyVerifiedVictoryEvent(f.victory,raw,{actorId:'captain',nowMs:f.nowMs});assert.equal(getPortContext(f.state,forged,context(f)).place,'inn');
 deny(f,()=>cmd(f,'capture',{portId:'lisbon'}),'invalid_port_command',400);
 deny(f,()=>cmd(f,'dock',{portId:'lisbon',owner:true}),'invalid_port_command',400);
 deny(f,()=>applyTrustedPortCapture(f.state,f.victory,{battleId:'fake'},{nowMs:f.nowMs,resolveCaptureResult:()=>null}),'confirmed_capture_required',403);
 const result={battleId:'battle-1',matchId:f.victory.matchId,portId:'lisbon',winnerId:'captain',portRevision:1,status:'confirmed_win',resolvedAtMs:f.nowMs};
 const resolver=id=>id===result.battleId?result:null;
 const cap=applyTrustedPortCapture(f.state,f.victory,{battleId:result.battleId},{nowMs:f.nowMs,resolveCaptureResult:resolver});f.state=cap.state;f.victory=cap.victory;
 const view=getPortContext(f.state,f.victory,context(f));assert.equal(view.place,'manor');assert.equal(view.label,'저택');assert.ok(view.menu.some(x=>x.id==='region_overview'&&x.enabled));assert.equal(view.owner,true);
 const replay=applyTrustedPortCapture(f.state,f.victory,{battleId:result.battleId},{nowMs:f.nowMs,resolveCaptureResult:resolver});assert.equal(replay.replayed,true);assert.equal(replay.events.length,0);
 apply(f,cmd(f,'depart'));assert.equal(getPortContext(f.state,f.victory,context(f)).place,'captain');dock(f,'lisbon');assert.equal(getPortContext(f.state,f.victory,context(f)).place,'manor');
});
test('separate confirmed rival recapture removes manor from prior owner; stale battle cannot transfer',()=>{
 const f=fixture('wealth',7,{mode:'competition'});dock(f,'lisbon');const r1={battleId:'b1',matchId:f.victory.matchId,portId:'lisbon',winnerId:'captain',portRevision:1,status:'confirmed_win',resolvedAtMs:f.nowMs},r2={...r1,battleId:'b2',winnerId:'rival',portRevision:2};
 const resolveCaptureResult=id=>({b1:r1,b2:r2})[id];for(const battleId of ['b1','b2']){const r=applyTrustedPortCapture(f.state,f.victory,{battleId},{nowMs:f.nowMs,resolveCaptureResult});f.state=r.state;f.victory=r.victory;}
 assert.equal(getPortContext(f.state,f.victory,context(f)).place,'inn');f.actorId='rival';dock(f,'lisbon');assert.equal(getPortContext(f.state,f.victory,context(f)).place,'manor');
 deny(f,()=>applyTrustedPortCapture(f.state,f.victory,{battleId:'b1'},{nowMs:f.nowMs,resolveCaptureResult}),'capture_revision_conflict',409);
});
test('catalog invalid real land anchor, missing profile goods, wrong world, invalid state fail',()=>{
 const f=fixture();const badPorts=DEFAULT_PORT_CATALOG.map(p=>({...p}));badPorts[0]={...badPorts[0],anchor:{latitude:38.7,longitude:-9.0}};
 assert.throws(()=>createPortEconomy(f.victory,{landIndex:ix,ports:badPorts}),/invalid_game_anchor/);
 const wrong=createVictoryMatch({...profile(),tradeItemIds:['spice']},{matchId:'other',nowMs:T});let v=wrong;for(const a of [{type:'register'},{type:'vote',goal:'wealth',durationDays:7},{type:'ready',ready:true}])v=applyVictoryLobbyAction(v,a,{actorId:'captain',nowMs:T});
 assert.throws(()=>createPortEconomy(v,{landIndex:ix}),/victory_profile_missing_port_or_item/);
 assert.throws(()=>verifyPortEconomy(f.state,v),/invalid_economy_state/);
 const changed=structuredClone(f.state);changed.serviceTreasury++;assert.throws(()=>verifyPortEconomy(changed,f.victory),/coin_conservation/);
});

test('7-day accelerated solo still reaches nearby trade port at 45% baseline movement speed',()=>{
 const f=fixture('trade_profit',7);dock(f,'lisbon');trade(f,'buy','spice',30);apply(f,cmd(f,'depart'));travel(f,setubal,'captain',1.33*.45);dock(f,'setubal');trade(f,'sell','spice',30);
 assert.ok(f.motionMs>65000&&f.motionMs<90000);assert.ok(f.nowMs<T+7*VICTORY_DAY_MS);assert.equal(getVictoryView(f.victory,{actorId:'captain',nowMs:f.nowMs}).goalReached,true);
});
test('accelerated victory clock cannot be substituted for movement clock or reused after departure',()=>{
 const f=fixture();dock(f,'lisbon');f.nowMs+=24*3600000;f.motionMs+=24000;apply(f,cmd(f,'depart'));
 const far=destinationPoint(lisbon,171,12);
 deny(f,()=>recordPortVoyageSegment(f.state,f.victory,{seq:1,from:lisbon,to:far},{actorId:'captain',landIndex:ix,nowMs:f.nowMs+3600000,motionNowMs:f.motionMs+1000}),'voyage_speed_or_step_limit',409);
 deny(f,()=>recordPortVoyageSegment(f.state,f.victory,{seq:1,from:lisbon,to:far},{actorId:'captain',landIndex:ix,nowMs:f.nowMs+3600000,motionNowMs:f.motionMs-1}),'invalid_motion_clock',409);
});

test('starting port is known and does not grant discovery; first real Setubal docking records discovery once',()=>{
 const f=fixture('discovery',7);dock(f,'lisbon');assert.equal(getVictoryView(f.victory,{actorId:'captain',nowMs:f.nowMs}).metrics.discovery,0);
 apply(f,cmd(f,'depart'));travel(f,setubal);const first=dock(f,'setubal');assert.equal(first.events[0].kind,'discover');assert.equal(getVictoryView(f.victory,{actorId:'captain',nowMs:f.nowMs}).metrics.discovery,1);
 apply(f,cmd(f,'depart'));const again=dock(f,'setubal');assert.equal(again.events.length,0);assert.equal(getVictoryView(f.victory,{actorId:'captain',nowMs:f.nowMs}).metrics.discovery,1);
});
