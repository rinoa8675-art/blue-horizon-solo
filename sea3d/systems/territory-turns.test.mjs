import test from 'node:test';
import assert from 'node:assert/strict';
import {
 TERRITORY_RULES,TERRITORY_ORDERS,createTerritoryContest,availableOrders,resolveTerritoryRound,
 createRoundCollector,createTerritoryResult,planTerritoryResultApplication,territoryEstateContext
} from './territory-turns.mjs';
const faction=(factionId,resources=20,support=50,trust=50,readiness=50)=>({factionId,resources,support,trust,readiness});
const make=(over={})=>createTerritoryContest({contestId:'quay-001',territoryId:'lisbon',ownershipVersion:'v42',seed:123456,
 challenger:faction('blue'),incumbent:faction('gold'),maxRounds:8,...over});
const orders=(challenger,incumbent)=>({challenger:{order:challenger},incumbent:{order:incumbent}});
const world=(over={})=>({territoryId:'lisbon',ownerId:'gold',ownershipVersion:'v42',appliedResultIds:[],...over});
test('explicit seed/version/ownership and distinct teams; immutable initial state',()=>{
 const s=make();assert.equal(s.seed,123456);assert.equal(s.round,1);assert.equal(s.control,0);
 assert.equal(s.ownerAtStart,'gold');assert.equal(s.status,'active');assert.ok(Object.isFrozen(s.sides.challenger));
 assert.throws(()=>make({seed:-1}),RangeError);assert.throws(()=>make({seed:1.5}),RangeError);
 assert.throws(()=>make({incumbent:faction('blue')}));assert.throws(()=>make({ownershipVersion:''}),TypeError);
 assert.throws(()=>make({challenger:faction('blue',-1)}),RangeError);
});
test('budget is determined by frozen pre-round sides, invalid orders do not consume anything',()=>{
 const s=make({challenger:faction('blue',2)});
 const avail=availableOrders(s,'challenger');assert.equal(avail.find(x=>x.order==='support').available,false);
 assert.equal(avail.find(x=>x.order==='defend').available,true);
 assert.throws(()=>resolveTerritoryRound(s,orders('support','negotiate')),RangeError);
 assert.throws(()=>resolveTerritoryRound(s,orders('invalid','defend')),TypeError);
 assert.throws(()=>resolveTerritoryRound(s,{challenger:{order:'defend',cost:0},incumbent:{order:'rest'}}),TypeError);
 assert.equal(s.sides.challenger.resources,2);assert.equal(s.sides.incumbent.resources,20);
 const t=resolveTerritoryRound(s,orders('defend','rest'));
 assert.equal(t.sides.challenger.resources,0);assert.equal(t.sides.incumbent.resources,21);
 assert.equal(t.history[0].spent.challenger,2);assert.equal(t.history[0].spent.incumbent,0);
});
test('deterministic same seed and round, object order irrelevant, input immutability',()=>{
 const initial=make(),s=JSON.parse(JSON.stringify(initial)),before=JSON.stringify(s);
 const a=resolveTerritoryRound(s,orders('support','negotiate'));
 const b=resolveTerritoryRound(make(),{incumbent:{order:'negotiate'},challenger:{order:'support'}});
 assert.deepEqual(a,b);assert.equal(JSON.stringify(s),before);assert.equal(Object.isFrozen(s),false);
 assert.equal(a.sides.challenger.support,55);assert.equal(a.sides.incumbent.trust,54);
 const second=resolveTerritoryRound(a,orders('defend','support'));
 assert.equal(JSON.stringify(a),JSON.stringify(b));assert.equal(second.history[1].controlBefore,a.control);
 assert.equal(second.history[1].round,2);assert.equal(second.round,3);
});
test('same seed across reload serializable and different seeds influence outcomes',()=>{
 const s=make();const a=resolveTerritoryRound(s,orders('petition','petition'));
 assert.deepEqual(resolveTerritoryRound(JSON.parse(JSON.stringify(s)),orders('petition','petition')),a);
 const values=new Set(Array.from({length:20},(_,seed)=>resolveTerritoryRound(make({seed}),orders('petition','petition')).control));
 assert.ok(values.size>1);
});
test('collector only exposes submitted sides, first order locked, no second-player advantage from order of calls',()=>{
 const a=createRoundCollector(make(),{openedAt:10,deadlineAt:100});
 const b=createRoundCollector(make(),{openedAt:10,deadlineAt:100});
 const st=a.submit('challenger',{order:'support'},20);
 assert.deepEqual(st.submitted,['challenger']);assert.equal(st.ready,false);assert.equal('orders' in st,false);
 assert.equal(a.resolve(21),null);assert.throws(()=>a.submit('challenger',{order:'withdraw'},22));
 a.submit('incumbent',{order:'negotiate'},25);
 b.submit('incumbent',{order:'negotiate'},20);b.submit('challenger',{order:'support'},25);
 assert.deepEqual(a.resolve(26),b.resolve(26));
 assert.equal(a.status().resolved,true);
 assert.throws(()=>a.submit('incumbent',{order:'withdraw'},28));
 assert.deepEqual(a.resolve(29),b.resolve(29));
});
test('collector copies external state before either side chooses',()=>{
 const mutable=JSON.parse(JSON.stringify(make({challenger:faction('blue',5)})));
 const collector=createRoundCollector(mutable,{openedAt:0,deadlineAt:10});
 mutable.sides.challenger.resources=0;mutable.sides.challenger.support=100;mutable.seed=99;
 collector.submit('challenger',{order:'support'},1);collector.submit('incumbent',{order:'rest'},2);
 const res=collector.resolve(3),expected=resolveTerritoryRound(make({challenger:faction('blue',5)}),orders('support','rest'));
 assert.deepEqual(res,expected);assert.equal(mutable.sides.challenger.resources,0);
});
test('deadline and timeout fallback deterministic, late and reversed clock rejected',()=>{
 const c=createRoundCollector(make(),{openedAt:0,deadlineAt:1000});
 c.submit('challenger',{order:'defend'},100);assert.equal(c.resolve(999),null);
 assert.throws(()=>c.submit('incumbent',{order:'support'},1000),RangeError);
 assert.throws(()=>c.resolve(998),RangeError);
 const r=c.resolve(1000);assert.deepEqual(r.history[0].timedOut,['incumbent']);
 assert.equal(r.history[0].orders.incumbent,'rest');assert.equal(r.sides.incumbent.resources,21);
 const d=createRoundCollector(make({maxRounds:1}),{openedAt:0,deadlineAt:1}).resolve(1);
 assert.deepEqual(d.history[0].timedOut,['challenger','incumbent']);assert.equal(d.status,'finished');
 assert.throws(()=>resolveTerritoryRound(make(),orders('defend','rest'),{timedOut:['challenger']}));
});
test('withdrawal, both withdrawal, resource preservation and finished lock',()=>{
 for(const [a,b,winner,reason] of [['withdraw','support','incumbent','withdrawal'],['support','withdraw','challenger','withdrawal'],['withdraw','withdraw','draw','both_withdrew']]){
  const start=make(),r=resolveTerritoryRound(start,orders(a,b));
  assert.equal(r.status,'finished');assert.deepEqual(r.outcome,{winner,reason});assert.deepEqual(r.sides,start.sides);
  assert.deepEqual(r.history[0].spent,{challenger:0,incumbent:0});assert.throws(()=>resolveTerritoryRound(r,orders('defend','defend')));
  assert.deepEqual(availableOrders(r,'challenger'),[]);
 }
});
test('round limit wins, draw and control threshold',()=>{
 let r=make({maxRounds:1,challenger:faction('blue',20,100,100,100),incumbent:faction('gold',20,0,0,0)});
 r=resolveTerritoryRound(r,orders('petition','rest'));assert.deepEqual(r.outcome,{winner:'challenger',reason:'round_limit'});
 let other=make({maxRounds:1,challenger:faction('blue',20,0,0,0),incumbent:faction('gold',20,100,100,100)});
 other=resolveTerritoryRound(other,orders('rest','petition'));assert.deepEqual(other.outcome,{winner:'incumbent',reason:'round_limit'});
 const draws=Array.from({length:20},(_,seed)=>resolveTerritoryRound(make({maxRounds:1,seed}),orders('rest','rest'))).filter(s=>s.outcome.winner==='draw');
 assert.ok(draws.length>0);assert.equal(draws[0].outcome.reason,'round_limit');
 let win=make({maxRounds:12,challenger:faction('blue',100,100,100,100),incumbent:faction('gold',100,0,0,0)});
 for(let i=0;i<12&&win.status==='active';i++)win=resolveTerritoryRound(win,orders('petition','rest'));
 assert.equal(win.outcome.winner,'challenger');assert.equal(win.outcome.reason,'threshold');assert.ok(win.round>=TERRITORY_RULES.minRounds);
});
test('bounded resources/points, malformed history and state rejected',()=>{
 const s=make({challenger:faction('blue',9999,100,100,100),incumbent:faction('gold',0,0,0,0)});
 const r=resolveTerritoryRound(s,orders('rest','rest'));
 assert.equal(r.sides.challenger.resources,9999);assert.equal(r.sides.challenger.support,100);
 assert.equal(r.sides.incumbent.resources,1);assert.equal(r.sides.challenger.readiness,100);
 const x=JSON.parse(JSON.stringify(r));x.history[0].controlAfter=101;
 assert.throws(()=>resolveTerritoryRound(x,orders('rest','rest')));
 assert.throws(()=>make({maxRounds:13}),RangeError);
});
test('completion record and optimistic ownership check, no direct world mutation',()=>{
 assert.throws(()=>createTerritoryResult(make()));
 const done=resolveTerritoryRound(make(),orders('support','withdraw')),result=createTerritoryResult(done);
 assert.equal(result.resultId,'territory:quay-001');assert.equal(result.nextOwner,'blue');
 assert.equal(result.ownerChanged,true);assert.equal(result.expectedOwner,'gold');
 const w=world(),p=planTerritoryResultApplication(result,w);
 assert.equal(p.status,'ready');assert.equal(p.nextOwner,'blue');assert.equal(p.requiresAtomicLedgerAndVersion,true);
 assert.equal(w.ownerId,'gold');assert.deepEqual(w.appliedResultIds,[]);
 assert.equal(planTerritoryResultApplication(result,world({ownerId:'blue',ownershipVersion:'v43',appliedResultIds:[result.resultId]})).status,'already_applied');
 assert.equal(planTerritoryResultApplication(result,world({ownershipVersion:'v43'})).status,'ownership_conflict');
 assert.equal(planTerritoryResultApplication(result,world({ownerId:'red'})).status,'ownership_conflict');
 assert.equal(planTerritoryResultApplication(result,world({territoryId:'porto'})).status,'wrong_territory');
 assert.throws(()=>planTerritoryResultApplication({...result,nextOwner:'gold'},w),TypeError);
});
test('draw/incumbent result retains owner but still requires idempotent record',()=>{
 const r=createTerritoryResult(resolveTerritoryRound(make(),orders('withdraw','withdraw')));
 assert.equal(r.winner,'draw');assert.equal(r.nextOwner,'gold');assert.equal(r.ownerChanged,false);
 const plan=planTerritoryResultApplication(r,world());assert.equal(plan.status,'ready');assert.equal(plan.ownerChanged,false);
 assert.equal(planTerritoryResultApplication(r,world({appliedResultIds:new Set([r.resultId])})).status,'already_applied');
});
test('declarative estate NPC menus owner vs visitor; no permission grant',()=>{
 const owner=territoryEstateContext({territoryId:'lisbon',ownerId:'blue',viewerFactionId:'blue',ownershipVersion:'v43'});
 assert.equal(owner.mode,'owner_estate');assert.equal(owner.npcs.length,4);
 assert.ok(owner.npcs.find(x=>x.role==='steward').actions.includes('manage_estate_budget'));
 const visitor=territoryEstateContext({territoryId:'lisbon',ownerId:'blue',viewerFactionId:'gold',ownershipVersion:'v43'});
 assert.equal(visitor.mode,'visitor');assert.equal(visitor.canRequestOwnerMenus,false);assert.equal(visitor.npcs.length,1);
 assert.equal(visitor.npcs[0].actions.some(x=>x.includes('manage')),false);
 assert.ok(owner.notice.includes('world layer'));assert.ok(Object.isFrozen(owner.npcs));
});

