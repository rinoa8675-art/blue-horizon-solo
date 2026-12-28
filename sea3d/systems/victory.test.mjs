import test from 'node:test';
import assert from 'node:assert/strict';
import {VICTORY_DAY_MS as DAY,VICTORY_GOALS,VictoryError,validateVictoryProfile,createVictoryMatch,applyVictoryLobbyAction,applyVerifiedVictoryEvent,advanceVictory,getVictoryView,restoreVictoryState} from './victory.mjs';
const T=Date.UTC(2026,0,1),a='captain-a',b='captain-b';
const profile=(mode='solo',capacity=1)=>({
 mode,capacity,durationChoices:[7,30],worldStartDay:1000,virtualDays:7300,initialBalance:1000,
 soloTargets:{wealth:1100,discovery:2,trade_profit:100,naval_power:120},
 discoveryIds:['lisbon','ceuta','cape'],tradeItemIds:['spice','silk','food'],
 ports:[{id:'lisbon',power:40},{id:'ceuta',power:60},{id:'cape',power:100}],
 shipClasses:[{id:'sloop',power:50},{id:'frigate',power:100},{id:'galleon',power:200}]
});
function match(goal='wealth',days=7,mode='solo',capacity=1,overrides={}){
 let state=createVictoryMatch({...profile(mode,capacity),...overrides},{matchId:'world-test',nowMs:T});
 const lobby=(actorId,action,nowMs=T)=>(state=applyVictoryLobbyAction(state,action,{actorId,nowMs}));
 const event=(actorId,p,nowMs=T)=>(state=applyVerifiedVictoryEvent(state,{seq:state.eventSeq+1,...p},{actorId,nowMs}));
 const join=(id,g=goal,d=days)=>{lobby(id,{type:'register'});lobby(id,{type:'vote',goal:g,durationDays:d});lobby(id,{type:'ready',ready:true});};
 const view=(id=a,nowMs=T)=>getVictoryView(state,{actorId:id,nowMs});
 const advance=now=>(state=advanceVictory(state,now));
 join(a);
 return {lobby,event,join,view,advance,state:()=>state};
}
const fail=(f,code)=>assert.throws(f,e=>e instanceof VictoryError&&e.code===code);
test('all four goal rules present; no trivial solo wealth target or unbounded profiles',()=>{
 assert.deepEqual(Object.keys(VICTORY_GOALS),['wealth','discovery','trade_profit','naval_power']);assert.ok(validateVictoryProfile(profile()));
 assert.equal(validateVictoryProfile({...profile(),soloTargets:{...profile().soloTargets,wealth:1000}}),false);
 assert.equal(validateVictoryProfile({...profile('competition',8),capacity:9}),false);
 assert.equal(validateVictoryProfile({...profile(),durationChoices:[1,100]}),false);
 assert.equal(validateVictoryProfile({...profile(),discoveryMode:'unapproved'}),false);
 assert.equal(validateVictoryProfile({...profile(),soloTargets:{...profile().soloTargets,discovery:4}}),false);
});
test('solo wealth target reached by verified balance, no automatic premature victory; final win and loss',()=>{
 const h=match();h.event(a,{kind:'wallet',revision:1,balance:1100},T+DAY);
 const active=h.view(a,T+DAY);assert.equal(active.phase,'running');assert.equal(active.goalReached,true);assert.equal(active.won,null);
 const won=h.view(a,T+7*DAY);assert.equal(won.won,true);assert.deepEqual(won.result.winners,[a]);assert.equal(won.result.standings[0].score,1100);
 const low=match();low.event(a,{kind:'wallet',revision:1,balance:1099});assert.equal(low.view(a,T+7*DAY).won,false);assert.deepEqual(low.view(a,T+7*DAY).result.winners,[]);
});
test('solo discoveries are unique, repeated or unregistered places do not farm points',()=>{
 const h=match('discovery');h.event(a,{kind:'discover',placeId:'ceuta'});h.event(a,{kind:'discover',placeId:'ceuta'});
 fail(()=>h.event(a,{kind:'discover',placeId:'fake-port'}),'invalid_discovery');assert.equal(h.view().selectedScore,1);
 h.event(a,{kind:'discover',placeId:'cape'});assert.equal(h.view(a,T+7*DAY).won,true);
});
test('solo actual trade profit uses net realized FIFO basis; unsold goods, wallet gifts excluded',()=>{
 const h=match('trade_profit');
 h.event(a,{kind:'trade_buy',revision:1,portId:'lisbon',item:'spice',qty:3,netAmount:101,balanceAfter:899});
 h.event(a,{kind:'trade_buy',revision:2,portId:'lisbon',item:'spice',qty:2,netAmount:70,balanceAfter:829});
 assert.equal(h.view().selectedScore,0);
 h.event(a,{kind:'trade_sell',revision:3,portId:'ceuta',item:'spice',qty:2,netAmount:100,balanceAfter:929});
 assert.equal(h.view().selectedScore,33); // floor(101*2/3)=67 cost
 h.event(a,{kind:'trade_sell',revision:4,portId:'ceuta',item:'spice',qty:3,netAmount:171,balanceAfter:1100});
 assert.equal(h.view().selectedScore,100); // remaining exact basis 34+70
 h.event(a,{kind:'wallet',revision:5,balance:5000});assert.equal(h.view().selectedScore,100);assert.equal(h.view(a,T+7*DAY).won,true);
});
test('loss-making actual trade score negative; fake sale, delta, revisions blocked; state unchanged',()=>{
 const h=match('trade_profit');h.event(a,{kind:'trade_buy',revision:1,portId:'lisbon',item:'silk',qty:1,netAmount:100,balanceAfter:900});
 const before=JSON.stringify(h.state());
 fail(()=>h.event(a,{kind:'trade_sell',revision:2,portId:'ceuta',item:'silk',qty:2,netAmount:500,balanceAfter:1400}),'insufficient_tracked_trade_basis');
 fail(()=>h.event(a,{kind:'trade_sell',revision:2,portId:'ceuta',item:'silk',qty:1,netAmount:500,balanceAfter:5000}),'ledger_balance_mismatch');
 fail(()=>h.event(a,{kind:'trade_sell',revision:1,portId:'ceuta',item:'silk',qty:1,netAmount:80,balanceAfter:980}),'invalid_settled_trade');
 assert.equal(JSON.stringify(h.state()),before);
 h.event(a,{kind:'trade_sell',revision:2,portId:'ceuta',item:'silk',qty:1,netAmount:80,balanceAfter:980});
 assert.equal(h.view().selectedScore,-20);assert.equal(h.view(a,T+7*DAY).won,false);
});
test('solo naval score from approved class, operational hull and current port; no visual fleet score',()=>{
 const h=match('naval_power');assert.equal(h.view().selectedScore,0);
 h.event(a,{kind:'fleet',revision:1,ships:[{shipId:'ship-1',classId:'frigate',hullBps:8000,active:true},{shipId:'ship-2',classId:'sloop',hullBps:2000,active:false}]});
 assert.equal(h.view().selectedScore,80);
 h.event(a,{kind:'port_control',portId:'lisbon',controlled:true});h.event(a,{kind:'port_control',portId:'lisbon',controlled:true});
 assert.equal(h.view().selectedScore,120);assert.equal(h.view(a,T+7*DAY).won,true);
});
test('2..8 hostless participants, full roster & voted-ready auto start; ninth and late membership denied',()=>{
 const h=match('wealth',7,'competition',8);assert.equal(h.state().phase,'lobby');
 for(let i=2;i<8;i++)h.join('captain-'+i,'trade_profit',30);
 assert.equal(h.state().phase,'lobby');h.join('captain-8','wealth',7);
 assert.equal(h.state().players.length,8);assert.equal(h.state().goal,'trade_profit');assert.equal(h.state().durationDays,30);assert.equal(h.state().phase,'running');
 fail(()=>h.lobby('captain-9',{type:'register'}),'lobby_not_joinable');
 fail(()=>h.lobby(a,{type:'leave'}),'lobby_frozen');
 assert.equal(h.lobby(a,{type:'register'}).players.length,8); // reconnect
 const q=match('discovery',7,'competition',2);q.join(b,'discovery',7);assert.equal(q.state().phase,'running');
});
test('fixed UTC ratio, 7-day faster than 30-day for same virtual span, saved offline restore exact',()=>{
 const f=match('wealth',7,'competition',2),s=match('wealth',30,'competition',2);f.join(b,'wealth',7);s.join(b,'wealth',30);
 assert.equal(f.view(a,T+DAY).clock.virtualElapsedDays,1042);assert.equal(s.view(a,T+DAY).clock.virtualElapsedDays,243);
 assert.equal(f.view(a,T+3.5*DAY).clock.worldDay,s.view(a,T+15*DAY).clock.worldDay);
 f.event(a,{kind:'wallet',revision:1,balance:1200},T+DAY);
 const saved=restoreVictoryState(JSON.stringify(f.state())),restored=getVictoryView(saved,{actorId:a,nowMs:T+7*DAY});
 assert.equal(restored.clock.virtualElapsedDays,7300);assert.equal(restored.won,true);assert.equal(restored.result.finishedAtMs,T+7*DAY);
 assert.equal(getVictoryView(advanceVictory(saved,T+8*DAY),{actorId:a,nowMs:T+9*DAY}).result.finishedAtMs,T+7*DAY);
});
test('default V6 discovery each participant receives their own first visit, repeat visits zero; equal scores share victory',()=>{
 const h=match('discovery',7,'competition',2);h.join(b,'discovery',7);
 h.event(a,{kind:'discover',placeId:'ceuta'});h.event(b,{kind:'discover',placeId:'ceuta'});
 h.event(a,{kind:'discover',placeId:'ceuta'});h.event(b,{kind:'discover',placeId:'ceuta'});
 assert.equal(h.view(a).discoveryMode,'per_player');assert.equal(h.view(a).selectedScore,1);assert.equal(h.view(b).selectedScore,1);assert.equal(h.state().discoveries.length,2);
 const restored=restoreVictoryState(JSON.stringify(h.state()));assert.equal(getVictoryView(restored,{actorId:b,nowMs:T}).selectedScore,1);
 const v=h.view(a,T+7*DAY);assert.deepEqual(v.result.winners,[a,b]);assert.ok(v.result.tie);assert.deepEqual(v.standings.map(x=>x.rank),[1,1]);
});
test('explicit optional world-first pioneer gives exclusive earliest committed discovery; repeats zero',()=>{
 const h=match('discovery',7,'competition',2,{discoveryMode:'world_first'});h.join(b,'discovery',7);
 h.event(a,{kind:'discover',placeId:'ceuta'});h.event(b,{kind:'discover',placeId:'ceuta'});h.event(a,{kind:'discover',placeId:'ceuta'});
 assert.equal(h.view(a).discoveryMode,'world_first');assert.equal(h.view(a).goals.find(g=>g.id==='discovery').label,'개척자');
 assert.equal(h.view(a).selectedScore,1);assert.equal(h.view(b).selectedScore,0);assert.equal(h.state().discoveries.length,1);
 h.event(b,{kind:'discover',placeId:'cape'});const v=h.view(a,T+7*DAY);assert.deepEqual(v.result.winners,[a,b]);assert.ok(v.result.tie);
});
test('maritime owner transfer and damaged fleet changes rankings; duplicated ship owner denied',()=>{
 const h=match('naval_power',7,'competition',2);h.join(b,'naval_power',7);
 h.event(a,{kind:'fleet',revision:1,ships:[{shipId:'ship-x',classId:'galleon',hullBps:5000,active:true}]});
 fail(()=>h.event(b,{kind:'fleet',revision:1,ships:[{shipId:'ship-x',classId:'galleon',hullBps:10000,active:true}]}),'duplicate_ship_owner');
 h.event(a,{kind:'port_control',portId:'cape',controlled:true});assert.equal(h.view(a).selectedScore,200);
 h.event(b,{kind:'port_control',portId:'cape',controlled:true});assert.equal(h.view(a).selectedScore,100);assert.equal(h.view(b).selectedScore,100);
 h.event(a,{kind:'fleet',revision:2,ships:[{shipId:'ship-x',classId:'galleon',hullBps:3000,active:true}]});assert.equal(h.view(a).selectedScore,60);
 assert.equal(h.view(b,T+7*DAY).won,true);
});
test('fraud fields, negative/nonfinite balances, repeated event seq, nonmember, late event and corrupted restore rejected',()=>{
 const h=match('wealth');
 fail(()=>h.event(a,{kind:'wallet',revision:1,balance:-1}),'invalid_wallet_snapshot');
 fail(()=>h.event(a,{kind:'wallet',revision:1,balance:Infinity}),'invalid_wallet_snapshot');
 fail(()=>h.event(a,{kind:'wallet',revision:1,balance:1200,clientTime:T+7*DAY}),'invalid_wallet_snapshot');
 fail(()=>h.event(a,{kind:'wallet',revision:1,balance:1200,seq:0}),'event_sequence_conflict');
 fail(()=>h.event('outsider',{kind:'wallet',revision:1,balance:2000}),'participant_required');
 fail(()=>h.event(a,{kind:'score',score:99999}),'unsupported_verified_event');
 h.event(a,{kind:'wallet',revision:1,balance:1200});
 fail(()=>h.event(a,{kind:'wallet',revision:2,balance:1300,seq:1}),'event_sequence_conflict');
 fail(()=>h.event(a,{kind:'wallet',revision:2,balance:1300},T+7*DAY),'match_not_running');
 const bad=structuredClone(h.state());bad.players[0].balance=-1;fail(()=>restoreVictoryState(bad),'invalid_save');
 const finished=advanceVictory(h.state(),T+7*DAY);finished.result.winners=[];fail(()=>restoreVictoryState(finished),'invalid_save');
});
test('eight participant trade-profit competition winner uses realized net result, not richest wallet',()=>{
 const h=match('trade_profit',30,'competition',8);for(let n=2;n<=8;n++)h.join('captain-'+n,'trade_profit',30);
 h.event(a,{kind:'trade_buy',revision:1,portId:'lisbon',item:'spice',qty:2,netAmount:100,balanceAfter:900},T+DAY);
 h.event(a,{kind:'trade_sell',revision:2,portId:'ceuta',item:'spice',qty:2,netAmount:180,balanceAfter:1080},T+2*DAY);
 h.event('captain-2',{kind:'wallet',revision:1,balance:9000},T+3*DAY);
 h.event('captain-3',{kind:'trade_buy',revision:1,portId:'lisbon',item:'silk',qty:1,netAmount:50,balanceAfter:950},T+DAY*4);
 h.event('captain-3',{kind:'trade_sell',revision:2,portId:'cape',item:'silk',qty:1,netAmount:100,balanceAfter:1050},T+5*DAY);
 const result=h.view(a,T+30*DAY).result;
 assert.equal(result.standings.length,8);assert.deepEqual(result.winners,[a]);assert.equal(result.standings[0].score,80);
 assert.equal(result.standings.find(x=>x.participantId==='captain-2').score,0);assert.equal(result.standings.find(x=>x.participantId==='captain-3').score,50);
});


test('competition needs no target, ignores legacy target caps, highest score only at deadline',()=>{
 const p=profile('competition',2);delete p.soloTargets;
 assert.ok(validateVictoryProfile(p));
 const solo=profile();delete solo.soloTargets;assert.equal(validateVictoryProfile(solo),false);
 let s=createVictoryMatch(p,{matchId:'no-cap',nowMs:T});
 for(const actorId of [a,b]){
  for(const action of [{type:'register'},{type:'vote',goal:'wealth',durationDays:7},{type:'ready',ready:true}])
   s=applyVictoryLobbyAction(s,action,{actorId,nowMs:T});
 }
 s=applyVerifiedVictoryEvent(s,{seq:1,kind:'wallet',revision:1,balance:50000},{actorId:a,nowMs:T+DAY});
 s=applyVerifiedVictoryEvent(s,{seq:2,kind:'wallet',revision:1,balance:70000},{actorId:b,nowMs:T+2*DAY});
 const before=getVictoryView(s,{actorId:a,nowMs:T+6*DAY});
 assert.equal(before.target,null);assert.equal(before.goalReached,null);assert.equal(before.won,null);
 assert.ok(before.goals.every(g=>!Object.hasOwn(g,'target')));
 const final=getVictoryView(restoreVictoryState(JSON.stringify(s)),{actorId:b,nowMs:T+7*DAY});
 assert.equal(final.won,true);assert.deepEqual(final.result.winners,[b]);
 assert.equal(final.result.target,null);assert.equal(final.result.standings[0].score,70000);
});
