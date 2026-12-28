import test from 'node:test';
import assert from 'node:assert/strict';
import {BATTLE_TICK_MS,BATTLE_SUPPLY_COST_MILLI_PER_TICK,BATTLE_LIMITS,fleetBattleFormationOffsets,fleetBattleWindMultiplier,createFleetBattle,applyFleetBattleCommand,stepFleetBattle,getFleetBattleView,prepareBattleFleetFromVoyage,applyFleetBattleResultToVoyage,restoreFleetBattleState,resolveQuickNpcBattle,computeFleetBattleTimeCost,planFleetBattleSettlement,FleetBattleError} from './fleet-battle.mjs';
const player=['flagship','escort_1','escort_2'].map(id=>({id,hullMilli:100000,suppliesMilli:100000}));
const enemy=(n=3)=>Array.from({length:n},(_,i)=>({id:'enemy-'+(i+1),hullMilli:100000,suppliesMilli:100000}));
const initial=(o={})=>createFleetBattle({battleId:'fixture-battle',seed:1,playerFleet:player,...o});
const denied=(fn,code)=>assert.throws(fn,e=>e instanceof FleetBattleError&&e.code===code);
const cmd=(s,type,args={})=>applyFleetBattleCommand(s,{type,seq:s.commandSeq+1,...args});
const ship=(s,id)=>s.ships.find(x=>x.id===id);
const alive=s=>s.hullMilli>0&&!s.withdrawn;
function separated(s){
 const a=s.ships.filter(alive);
 for(const p of s.ships){assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.z)&&Number.isFinite(p.speed));assert.ok(p.x>=-BATTLE_LIMITS.arenaHalf+p.radius-1e-6&&p.x<=BATTLE_LIMITS.arenaHalf-p.radius+1e-6);assert.ok(p.z>=-BATTLE_LIMITS.arenaHalf+p.radius-1e-6&&p.z<=BATTLE_LIMITS.arenaHalf-p.radius+1e-6);}
 for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++)assert.ok(Math.hypot(a[i].x-a[j].x,a[i].z-a[j].z)>=a[i].radius+a[j].radius-2e-5);
}
function finish(s,selectTargets=false){
 while(s.phase==='running'){
  if(selectTargets){
   const p=s.ships.filter(x=>x.team==='player'&&alive(x)),e=s.ships.filter(x=>x.team==='enemy'&&alive(x)).sort((a,b)=>a.hullMilli-b.hullMilli||a.id.localeCompare(b.id));
   const target=e[0]?.id;
   if(target&&p.some(x=>x.order.type!=='attack'||x.order.target!==target)){s=cmd(s,'select',{ids:p.map(x=>x.id)});s=cmd(s,'attack',{target});}
  }
  s=stepFleetBattle(s,1);separated(s);
 }
 return s;
}
test('separate battle snapshot 3 player vs 3 AI, bounded enemies and precise voyage values, no mutation',()=>{
 const travel=player.map((x,i)=>({...x,hullMilli:x.hullMilli-i*123,speed:2,resistance:.15,hullCarry:17}));
 const prepared=prepareBattleFleetFromVoyage(travel),s=initial({playerFleet:prepared});
 assert.equal(s.ships.filter(x=>x.team==='player').length,3);assert.equal(s.ships.filter(x=>x.team==='enemy').length,3);
 assert.equal(ship(s,'escort_1').hullMilli,99877);assert.equal(travel[1].hullMilli,99877);assert.equal(getFleetBattleView(s).elapsedMs,0);
 assert.equal(initial({enemyFleet:enemy(8)}).ships.length,11);denied(()=>initial({enemyFleet:enemy(9)}),'invalid_enemy_fleet');
 denied(()=>initial({playerFleet:player.slice(0,2)}),'invalid_player_fleet');denied(()=>initial({enemyFleet:[player[0]]}),'duplicate_ship_id');
 separated(s);
});
test('line/column/split formation commands create distinct destination orders and real movement, not teleport',()=>{
 let s=initial(),origin=s.ships.filter(x=>x.team==='player').map(x=>({x:x.x,z:x.z}));
 for(const f of ['line','column','split']){
  assert.equal(fleetBattleFormationOffsets(f,3).length,3);s=cmd(s,'formation',{formation:f});
  s=cmd(s,'move',{x:18,z:12,throttle:.75});
  const orders=s.ships.filter(x=>x.team==='player').map(x=>x.order);
  assert.equal(new Set(orders.map(o=>o.x+'|'+o.z)).size,3);assert.equal(s.formation,f);
 }
 assert.deepEqual(s.ships.filter(x=>x.team==='player').map(x=>({x:x.x,z:x.z})),origin);
 const moved=stepFleetBattle(s,35);assert.ok(moved.ships.filter(x=>x.team==='player').some((x,i)=>Math.hypot(x.x-origin[i].x,x.z-origin[i].z)>1));separated(moved);
});
test('selected ship helm leaves others uncommanded; heading convention negative Z and game wind multiplier affects motion',()=>{
 let favorable=initial({wind:{heading:0,strength:1}}),opposed=initial({wind:{heading:Math.PI,strength:1}});
 for(const name of ['favorable','opposed']){let s=name==='favorable'?favorable:opposed;s=cmd(s,'select',{ids:['flagship']});s=cmd(s,'helm',{heading:0,throttle:1});s=stepFleetBattle(s,15);if(name==='favorable')favorable=s;else opposed=s;}
 assert.ok(ship(favorable,'flagship').z<ship(opposed,'flagship').z);
 assert.ok(ship(favorable,'flagship').speed>ship(opposed,'flagship').speed);assert.equal(ship(favorable,'escort_1').order.type,'hold');
 assert.ok(fleetBattleWindMultiplier(0,{heading:0,strength:1})>fleetBattleWindMultiplier(0,{heading:Math.PI,strength:1}));
});
test('circular hull collision slows and causes bounded abstract damage while keeping all hulls nonoverlapping',()=>{
 let s=initial({enemyFleet:enemy(1)});Object.assign(ship(s,'flagship'),{x:-3.6,z:0,heading:Math.PI/2,speed:3});Object.assign(ship(s,'escort_1'),{x:3.6,z:0,heading:3*Math.PI/2,speed:3});Object.assign(ship(s,'escort_2'),{x:25,z:30});
 s=cmd(s,'select',{ids:['flagship']});s=cmd(s,'helm',{heading:Math.PI/2,throttle:1});s=cmd(s,'select',{ids:['escort_1']});s=cmd(s,'helm',{heading:3*Math.PI/2,throttle:1});
 const pre=ship(s,'flagship').hullMilli;let found=false;
 for(let i=0;i<10;i++){s=stepFleetBattle(s);separated(s);if(s.events.some(e=>e.kind==='collision'&&[e.shipA,e.shipB].includes('flagship'))){found=true;break;}}
 assert.ok(found);assert.equal(ship(s,'flagship').hullMilli,pre-1000);assert.ok(ship(s,'flagship').speed<2);assert.ok(ship(s,'escort_1').speed<2);
 const next=stepFleetBattle(s);assert.equal(ship(next,'flagship').hullMilli,ship(s,'flagship').hullMilli);separated(next);
});
function near(){
 const s=initial({enemyFleet:enemy(1)});
 Object.assign(ship(s,'flagship'),{x:0,z:0,heading:0,speed:0});
 Object.assign(ship(s,'escort_1'),{x:-22,z:25});
 Object.assign(ship(s,'escort_2'),{x:22,z:25});
 Object.assign(ship(s,'enemy-1'),{x:0,z:-11,heading:Math.PI,speed:0});
 separated(s);return s;
}
test('abstract action hits/misses, cooldown and AI target pursuit actually resolve',()=>{
 let s=cmd(near(),'select',{ids:['flagship']});s=cmd(s,'attack',{target:'enemy-1'});s=stepFleetBattle(s);
 assert.equal(ship(s,'flagship').cooldown,10);assert.equal(ship(s,'enemy-1').order.type,'attack');
 const actions=s.events.filter(e=>e.shipId==='flagship'&&['action_hit','action_miss'].includes(e.kind)).length;assert.equal(actions,1);
 s=stepFleetBattle(s,9);
 assert.equal(s.events.filter(e=>e.shipId==='flagship'&&['action_hit','action_miss'].includes(e.kind)).length,1);
 s=stepFleetBattle(s);assert.equal(s.events.filter(e=>e.shipId==='flagship'&&['action_hit','action_miss'].includes(e.kind)).length,2);separated(s);
});
test('defend order reduces deterministic fictional damage compared with hold',()=>{
 let hold=cmd(near(),'select',{ids:['flagship']}),defend=cmd(near(),'select',{ids:['flagship']});
 defend=cmd(defend,'defend');hold=stepFleetBattle(hold);defend=stepFleetBattle(defend);
 const base=100000-ship(hold,'flagship').hullMilli,guard=100000-ship(defend,'flagship').hullMilli;
 assert.ok(base>0);assert.ok(guard>0&&guard<base);assert.equal(ship(defend,'flagship').order.type,'defend');
});
test('fixed tick replay and chunk invariance, original states not mutated',()=>{
 let a=initial({seed:123}),b=initial({seed:123});a=cmd(a,'attack',{target:'enemy-1'});b=cmd(b,'attack',{target:'enemy-1'});const before=JSON.stringify(a);
 const batch=stepFleetBattle(a,120);for(let i=0;i<120;i++)b=stepFleetBattle(b,1);
 assert.equal(JSON.stringify(a),before);assert.deepEqual(batch,b);assert.equal(getFleetBattleView(batch).elapsedMs,batch.tick*BATTLE_TICK_MS);
 assert.deepEqual(restoreFleetBattleState(JSON.stringify(batch)),batch);separated(batch);
});
test('actual default 3-v-3 seeded victory and defeat paths, all enemy/player hull state terminal',()=>{
 const win=finish(initial({seed:1}),true);assert.equal(win.result.outcome,'victory');assert.ok(win.tick>100);assert.equal(win.result.enemySummary.active,0);assert.ok(win.result.playerFleet.some(x=>x.hullMilli>0));
 const lose=finish(initial({seed:3}),true);assert.equal(lose.result.outcome,'defeat');assert.ok(lose.result.playerFleet.every(x=>x.hullMilli===0));assert.ok(lose.result.enemySummary.active>0);
 assert.deepEqual(stepFleetBattle(win,120),win);denied(()=>cmd(win,'hold'),'battle_finished');
});
test('retreat reaches own boundary with surviving hulls, no teleport; timeout is not falsely victory',()=>{
 let s=cmd(initial(),'retreat'),before=ship(s,'flagship').z;
 s=stepFleetBattle(s,10);assert.equal(s.phase,'running');assert.ok(Math.abs(ship(s,'flagship').z-before)<6);
 const retreated=finish(s);assert.equal(retreated.result.outcome,'retreat');assert.ok(retreated.result.playerFleet.every(x=>x.status==='withdrawn'&&x.hullMilli>0));
 const timeout=finish(initial({maxTicks:50}));assert.equal(timeout.result.outcome,'timeout');assert.equal(timeout.result.endedTick,50);
});
test('battle result atomically merges into exact voyage/weather milli fleet; no stale overwrite or duplicate damage',()=>{
 const travel=player.map((x,i)=>({...x,hullMilli:x.hullMilli-i*123,resistance:.15,hullCarry:42,supplyCarry:11}));
 const source=initial({playerFleet:prepareBattleFleetFromVoyage(travel)});denied(()=>applyFleetBattleResultToVoyage(source,travel),'battle_not_finished');
 const done=finish(source,true),merged=applyFleetBattleResultToVoyage(done,travel);
 assert.ok(merged.fleet.some((x,i)=>x.hullMilli<travel[i].hullMilli));assert.equal(merged.fleet[0].hullCarry,42);assert.equal(merged.fleet[0].supplyCarry,11);assert.equal(merged.fleet[0].suppliesMilli,done.result.playerFleet.find(x=>x.id===travel[0].id).suppliesMilli);assert.ok(merged.fleet[0].suppliesMilli<travel[0].suppliesMilli);assert.equal(travel[0].hullMilli,100000);
 assert.deepEqual(applyFleetBattleResultToVoyage(done,merged.fleet).fleet,merged.fleet);
 const stale=structuredClone(travel);stale[0].hullMilli=99999;denied(()=>applyFleetBattleResultToVoyage(done,stale),'stale_voyage_fleet');
 const wrong=structuredClone(travel);wrong[0].suppliesMilli--;denied(()=>applyFleetBattleResultToVoyage(done,wrong),'stale_voyage_fleet');
});
test('invalid command, malformed save, opponent selection, HP input and replay blocked',()=>{
 const s=initial(),original=JSON.stringify(s);
 denied(()=>cmd(s,'select',{ids:['enemy-1']}),'invalid_selection');denied(()=>cmd(s,'attack',{target:'flagship'}),'invalid_target');denied(()=>cmd(s,'helm',{heading:Infinity,throttle:1}),'invalid_helm');
 denied(()=>cmd(s,'move',{x:1e9,z:0,throttle:1}),'invalid_move');denied(()=>cmd(s,'attack',{target:'enemy-1',damageMilli:99999}),'invalid_target');
 denied(()=>applyFleetBattleCommand(s,{type:'hold',seq:0}),'command_sequence');denied(()=>stepFleetBattle(s,121),'invalid_step_ticks');assert.equal(JSON.stringify(s),original);
 const bad=structuredClone(s);bad.ships[0].x=NaN;denied(()=>restoreFleetBattleState(bad),'invalid_battle_save');
 const healed=structuredClone(s);healed.ships[0].hullMilli=100001;denied(()=>restoreFleetBattleState(healed),'invalid_battle_save');
});
test('eight deterministic seeds maintain finite, collision-free state through 3v3 completion',()=>{
 const outcomes=[];
 for(let seed=1;seed<=8;seed++){const s=finish(initial({seed}),true);outcomes.push(s.result.outcome);separated(s);}
 assert.ok(outcomes.includes('victory'));assert.ok(outcomes.includes('defeat'));assert.ok(outcomes.every(x=>['victory','defeat','retreat','draw','timeout'].includes(x)));
});
test('mutual same-tick game collision exhaustion has a draw, never fabricated win',()=>{
 const p=player.map((x,i)=>({...x,hullMilli:i===0?1000:0})),e=enemy(1);e[0].hullMilli=1000;
 let s=initial({playerFleet:p,enemyFleet:e});
 Object.assign(ship(s,'flagship'),{x:0,z:3.65,heading:0,speed:3});
 Object.assign(ship(s,'enemy-1'),{x:0,z:-3.65,heading:Math.PI,speed:3});
 s=cmd(s,'helm',{heading:0,throttle:1});s=stepFleetBattle(s);
 assert.equal(s.result.outcome,'draw');assert.equal(ship(s,'flagship').hullMilli,0);assert.equal(ship(s,'enemy-1').hullMilli,0);
});
const quick=(s,tickBudget=600)=>resolveQuickNpcBattle(s,{encounterKind:'npc',mode:'quick-npc',tickBudget});
function finishQuick(s){while(s.phase==='running')s=quick(s).state;return s;}
const DAY=86400000,T=Date.UTC(2026,0,1);
const clock=(days=7)=>({worldStartAtMs:T,worldEndAtMs:T+days*DAY,battleStartedAtMs:T+DAY,virtualDays:7300});
const settlementContext=(timeline,now,appliedBattleIds=[])=>({timeline,...clock(),trustedNowMs:now,appliedBattleIds});
test('quick NPC bounded chunk advances identical real ticks; unfinished returns null, replay and chunk invariance',()=>{
 const s=initial({seed:2}),before=JSON.stringify(s),part=quick(s,50);
 assert.equal(part.advancedTicks,50);assert.equal(part.elapsedBattleMs,5000);assert.equal(part.resolved,false);assert.equal(part.result,null);assert.equal(part.state.resolutionMode,'quick-npc');assert.equal(JSON.stringify(s),before);
 const batch=quick(part.state,100).state;let singles=part.state;for(let i=0;i<100;i++)singles=stepFleetBattle(singles,1);
 assert.deepEqual(batch,singles);separated(batch);
 denied(()=>planFleetBattleSettlement(part.state,player,settlementContext('solo_frozen_clock',T+DAY)),'battle_not_finished');
 denied(()=>quick(s,601),'invalid_quick_options');
});
test('quick mode explicit NPC only, no PvP fake, no switching after manual input, no manual override during quick',()=>{
 const s=initial();
 denied(()=>initial({encounterKind:'pvp'}),'pvp_server_authority_required');
 denied(()=>resolveQuickNpcBattle(s,{encounterKind:'pvp',mode:'quick-npc',tickBudget:100}),'pvp_quick_server_authority_required');
 denied(()=>resolveQuickNpcBattle(s,{encounterKind:'npc',mode:'manual',tickBudget:100}),'invalid_quick_options');
 denied(()=>quick(stepFleetBattle(s,1),10),'quick_mode_requires_unstarted_battle');
 denied(()=>quick(cmd(s,'hold'),10),'quick_mode_requires_unstarted_battle');
 denied(()=>cmd(quick(s,10).state,'defend'),'quick_npc_manual_input_denied');
 const old=structuredClone(s);delete old.encounterKind;delete old.resolutionMode;
 assert.equal(restoreFleetBattleState(old).resolutionMode,'manual');
});
test('quick simulation uses actual damage and deterministic wins AND losses without guaranteed free victory',()=>{
 const lost=finishQuick(initial({seed:1})),won=finishQuick(initial({seed:2})),again=finishQuick(initial({seed:2}));
 assert.equal(lost.result.outcome,'defeat');assert.ok(lost.result.playerFleet.every(x=>x.hullMilli===0));
 assert.equal(won.result.outcome,'victory');assert.ok(won.result.playerFleet.some(x=>x.hullMilli<100000));
 assert.deepEqual(won,again);assert.ok(won.tick>50);assert.equal(won.result.endedTick,won.tick);separated(won);
 const replay=quick(won,600);assert.equal(replay.advancedTicks,0);assert.deepEqual(replay.state,won);
 denied(()=>applyFleetBattleResultToVoyage(won,player),'quick_npc_timed_settlement_required');
});
test('manual and quick same ticks have identical elapsed clock; 7-day world costs more virtual time than 30-day',()=>{
 const manual=stepFleetBattle(initial({seed:2}),50),fast=quick(initial({seed:2}),50).state;
 const m=computeFleetBattleTimeCost(manual,clock(7)),q=computeFleetBattleTimeCost(fast,clock(7)),slow=computeFleetBattleTimeCost(fast,clock(30));
 assert.deepEqual(m,q);assert.equal(q.elapsedBattleMs,5000);assert.equal(q.dueAtMs,T+DAY+5000);
 assert.equal(q.virtualElapsedMs,Math.ceil(5000*7300/7));assert.equal(slow.virtualElapsedMs,Math.ceil(5000*7300/30));assert.ok(q.virtualElapsedMs>slow.virtualElapsedMs);
});
test('solo frozen clock fast result requires full time effect + hull + one receipt, replay adds zero time',()=>{
 const s=finishQuick(initial({seed:2})),cost=computeFleetBattleTimeCost(s,clock());
 const p=planFleetBattleSettlement(s,player,settlementContext('solo_frozen_clock',T+DAY));
 assert.equal(p.resolutionMode,'quick-npc');assert.equal(p.settlementKey,s.battleId);assert.equal(p.alreadyApplied,false);assert.equal(p.time.advanceVirtualMs,cost.virtualElapsedMs);assert.ok(p.time.advanceVirtualMs>0);
 assert.ok(p.fleet.some((x,i)=>x.hullMilli<player[i].hullMilli));
 const replay=planFleetBattleSettlement(s,p.fleet,settlementContext('solo_frozen_clock',T+DAY,[s.battleId]));assert.equal(replay.alreadyApplied,true);assert.equal(replay.time.advanceVirtualMs,0);assert.deepEqual(replay.fleet,p.fleet);
 // Receipt and applied hull result must agree; no partially committed local transaction.
 denied(()=>planFleetBattleSettlement(s,player,settlementContext('solo_frozen_clock',T+DAY,[s.battleId])),'stale_voyage_fleet');
 denied(()=>planFleetBattleSettlement(s,p.fleet,settlementContext('solo_frozen_clock',T+DAY)),'stale_voyage_fleet');
});
test('persistent UTC no early result or deadline bypass; no double advancing shared world',()=>{
 const s=finishQuick(initial({seed:2})),cost=computeFleetBattleTimeCost(s,clock());
 denied(()=>planFleetBattleSettlement(s,player,settlementContext('persistent_utc',cost.dueAtMs-1)),'battle_time_pending');
 const settled=planFleetBattleSettlement(s,player,settlementContext('persistent_utc',cost.dueAtMs));
 assert.equal(settled.time.advanceVirtualMs,0);assert.equal(settled.time.elapsedBattleMs,s.tick*BATTLE_TICK_MS);assert.equal(settled.time.dueAtMs,cost.dueAtMs);
 denied(()=>planFleetBattleSettlement(s,player,settlementContext('persistent_utc',T+7*DAY+1)),'battle_world_deadline');
 const short={...clock(),worldEndAtMs:T+DAY+1000};
 assert.equal(computeFleetBattleTimeCost(s,short).withinWorldDeadline,false);
 denied(()=>planFleetBattleSettlement(s,player,{timeline:'solo_frozen_clock',...short,trustedNowMs:T+DAY,appliedBattleIds:[]}),'battle_world_deadline');
});
test('same active tick supply charge for direct and quick NPC, exhaustion clamps zero and withdrawn/sunk stop charging',()=>{
 const manual=stepFleetBattle(initial({seed:2}),50),fast=quick(initial({seed:2}),50).state;
 for(const p of [...manual.ships,...fast.ships])assert.equal(p.suppliesMilli,100000-50*BATTLE_SUPPLY_COST_MILLI_PER_TICK);
 const scarce=player.map((x,i)=>({...x,suppliesMilli:i===0?1:x.suppliesMilli}));
 const exhausted=stepFleetBattle(initial({playerFleet:scarce}),2);assert.equal(ship(exhausted,'flagship').suppliesMilli,0);
 const retreat=finish(cmd(initial(),'retreat'));assert.ok(retreat.result.playerFleet.every(x=>x.suppliesMilli<100000&&x.suppliesMilli>=Math.max(0,100000-retreat.tick*BATTLE_SUPPLY_COST_MILLI_PER_TICK)));
 assert.deepEqual(stepFleetBattle(retreat,10),retreat);
});
test('settlement applies precise supply loss once as well as hull; mismatched supplies fail closed',()=>{
 const s=finishQuick(initial({seed:2})),plan=planFleetBattleSettlement(s,player,settlementContext('solo_frozen_clock',T+DAY));
 for(const ship of plan.fleet){const r=s.result.playerFleet.find(x=>x.id===ship.id);assert.equal(ship.hullMilli,r.hullMilli);assert.equal(ship.suppliesMilli,r.suppliesMilli);assert.ok(ship.suppliesMilli<r.initialSuppliesMilli);}
 const replay=planFleetBattleSettlement(s,plan.fleet,settlementContext('solo_frozen_clock',T+DAY,[s.battleId]));assert.deepEqual(replay.fleet,plan.fleet);assert.equal(replay.time.advanceVirtualMs,0);
 const mixed=structuredClone(plan.fleet);mixed[0].suppliesMilli=player[0].suppliesMilli;denied(()=>planFleetBattleSettlement(s,mixed,settlementContext('solo_frozen_clock',T+DAY,[s.battleId])),'stale_voyage_fleet');
});
test('accelerated local 1 second = 1 fictional hour exact ratio uses elapsed ticks and actual world span',()=>{
 const s=quick(initial({seed:2}),50).state;
 const t=computeFleetBattleTimeCost(s,{worldStartAtMs:0,worldEndAtMs:7*DAY/3600,battleStartedAtMs:10000,virtualDays:7});
 assert.equal(t.elapsedBattleMs,5000);assert.equal(t.virtualElapsedMs,5000*3600);assert.equal(t.dueAtMs,15000);assert.equal(t.withinWorldDeadline,true);
});
