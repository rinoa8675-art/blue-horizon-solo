import test from 'node:test';
import assert from 'node:assert/strict';
import {WEATHER_LIMITS,createWeatherSnapshot,weatherRegionForPosition,sampleWeather,forecastWeather,evaluateWeather,advanceWeather,serializeWeatherSnapshot,restoreWeatherSnapshot,weatherFleetStatus} from './weather.mjs';
const H=3600000,SLOT=6*H;
const region={id:'warm_coast',latitude:20,coastal:true,reefRisk:1,currentRisk:1,nearSafeHarbor:false};
const seed='blue-horizon-fixture';
const fleet=[{id:'flagship',hull:100,supplies:100,resistance:.15},{id:'escort',hull:100,supplies:80,resistance:0}];
const kinds=['clear','storm','typhoon','high-waves','fog','reef','strong-current'];
function when(kind,minSeverity=1,r=region){for(let i=0;i<3000;i++){const t=i*SLOT,w=sampleWeather({seed,region:r,nowMs:t});if(w.kind===kind&&w.severity>=minSeverity)return t;}throw Error('missing deterministic kind '+kind);}
const snapshot=(t=0,ships=fleet)=>createWeatherSnapshot({seed,nowMs:t,ships});
const ev=(s,nav={},r=region)=>evaluateWeather(s,{region:r,navigation:nav});
const ad=(s,t,nav={},r=region,maxSegments=32)=>advanceWeather(s,{nowMs:t,region:r,navigation:nav,maxSegments});
test('all seven fictional conditions occur under fixed seed; forecast deterministic and matches actual slot',()=>{
 for(const kind of kinds){const t=when(kind,kind==='clear'?0:1);assert.equal(sampleWeather({seed,region,nowMs:t}).kind,kind);}
 const a=forecastWeather({seed,region,nowMs:12345,slots:8}),b=forecastWeather({seed,region,nowMs:12345,slots:8});assert.deepEqual(a,b);assert.equal(a[0].forecast,false);assert.equal(a[7].forecast,true);
 for(const w of a){const actual=sampleWeather({seed,region,nowMs:w.startAt});assert.equal(w.id,actual.id);assert.equal(w.kind,actual.kind);}
 assert.ok(forecastWeather({seed:'another-seed',region,nowMs:12345,slots:8}).some((w,i)=>w.id!==a[i].id));
});
test('region tile and geography rules; no open sea reef or high-latitude typhoon; harbor flags cannot invent coastline',()=>{
 const a=weatherRegionForPosition(20.1,-17.9),b=weatherRegionForPosition(20.2,-17.8);assert.deepEqual(a,b);assert.equal(a.coastal,false);
 for(let i=0;i<600;i++){const open=sampleWeather({seed,region:{id:'open',latitude:70},nowMs:i*SLOT});assert.notEqual(open.kind,'typhoon');assert.notEqual(open.kind,'reef');}
 assert.throws(()=>weatherRegionForPosition(91,0),/invalid_position/);assert.throws(()=>weatherRegionForPosition(20,0,{nearSafeHarbor:true}),/invalid_region/);
 assert.throws(()=>weatherRegionForPosition(20,0,{reefRisk:1}),/invalid_region/);
 const w=sampleWeather({seed,region,nowMs:when('storm')});const harbor=sampleWeather({seed,region:{...region,nearSafeHarbor:true},nowMs:w.startAt});assert.equal(w.id,harbor.id);
});
test('storm and typhoon warn, damage hull, consume extra supplies, slow ships; sail reduction and shelter mitigate',()=>{
 for(const kind of ['storm','typhoon','high-waves']){
  const t=when(kind,3),s=snapshot(t),normal=ev(s),reef=ev(s,{strategy:'reef-sails'});
  assert.equal(normal.weather.kind,kind);assert.equal(normal.warningLevel,'danger');assert.ok(normal.speedMultiplier<1);assert.ok(normal.hullMilliPerGameHour>0);assert.ok(normal.extraSuppliesMilliPerGameHour>0);
  assert.ok(reef.speedMultiplier<normal.speedMultiplier);assert.ok(reef.hullMilliPerGameHour<normal.hullMilliPerGameHour);
  const n=ad(s,t+H),m=ad(s,t+H,{strategy:'reef-sails'});assert.ok(n.losses.flagship.hullMilli>m.losses.flagship.hullMilli);assert.ok(n.losses.escort.hullMilli>n.losses.flagship.hullMilli);
  const sheltered=ad(s,t+H,{strategy:'shelter'},{...region,nearSafeHarbor:true});assert.equal(sheltered.losses.flagship.hullMilli,0);assert.equal(sheltered.losses.flagship.suppliesMilli,0);assert.equal(sheltered.travel.speedMultiplier,0);
  const notSafe=ev(s,{strategy:'shelter'});assert.equal(notSafe.atShelter,false);assert.ok(notSafe.hullMilliPerGameHour>0);assert.ok(notSafe.advice.includes('no-safe-harbor'));assert.equal(notSafe.speedMultiplier,0);
 }
});
test('reef permits detour at longer distance, column/lookout reduce risk; fog restricts visibility; current changes heading and speed',()=>{
 const reef=snapshot(when('reef',3)),r=ev(reef),d=ev(reef,{strategy:'detour'}),l=ev(reef,{lookout:1,formation:'column'});
 assert.equal(d.hullMilliPerGameHour,0);assert.ok(d.routeDistanceMultiplier>1);assert.ok(l.hullMilliPerGameHour<r.hullMilliPerGameHour);
 const fog=snapshot(when('fog',3)),f=ev(fog),look=ev(fog,{lookout:1});assert.ok(f.visibility<.3);assert.ok(look.speedMultiplier>f.speedMultiplier);assert.ok(f.advice.includes('lookout'));
 const current=snapshot(when('strong-current',3)),c=ev(current),bearing=c.weather.bearingRadians;
 const tail=ev(current,{headingRadians:bearing}),head=ev(current,{headingRadians:bearing+Math.PI}),cross=ev(current,{headingRadians:bearing+Math.PI/2});
 assert.ok(tail.speedMultiplier>head.speedMultiplier);assert.ok(Math.abs(cross.headingDriftRadiansPerGameHour)>.01);assert.ok(Math.abs(ev(current,{headingRadians:bearing+Math.PI/2,navigationSkill:1}).headingDriftRadiansPerGameHour)<Math.abs(cross.headingDriftRadiansPerGameHour));
});
test('notice and elapsed-time damage idempotent across same target, split calls, save/restore',()=>{
 const t=when('storm',3),s=snapshot(t),start=structuredClone(s),one=ad(s,t+H),p=ad(s,t+H/2),q=ad(p.snapshot,t+H);
 assert.deepEqual(s,start);assert.equal(one.events.length,1);assert.equal(p.events.length,1);assert.equal(q.events.length,0);assert.deepEqual(q.snapshot,one.snapshot);
 const serialized=serializeWeatherSnapshot(q.snapshot),restored=restoreWeatherSnapshot(serialized);assert.deepEqual(restored,q.snapshot);
 const retry=ad(restored,t+H);assert.deepEqual(retry.snapshot,q.snapshot);assert.equal(retry.events.length,0);assert.equal(retry.processedMs,0);assert.deepEqual(retry.losses,{flagship:{hullMilli:0,suppliesMilli:0},escort:{hullMilli:0,suppliesMilli:0}});
});
test('region reentry within slot does not announce identical event twice; actual exposure still damages',()=>{
 const t=when('reef',3),s=snapshot(t),a=ad(s,t+H/3);
 let r2={...region,id:'alternate_coast'};for(let i=0;i<100&&sampleWeather({seed,region:r2,nowMs:t}).kind==='clear';i++)r2={...region,id:'alternate_'+i};
 const b=ad(a.snapshot,t+2*H/3,{},r2),c=ad(b.snapshot,t+H);
 assert.equal(a.events.length,1);assert.equal(c.events.length,0);assert.ok(c.losses.flagship.hullMilli>0);assert.equal(new Set(c.snapshot.history.map(e=>e.id)).size,c.snapshot.history.length);
});
test('offline advancement bounded, remainder explicit, sequenced chunks converge to same save as small batches',()=>{
 const s=snapshot(),target=20*SLOT+123456,first=ad(s,target,{},region,3);
 assert.equal(first.complete,false);assert.equal(first.segments,3);assert.equal(first.remainingMs,target-first.snapshot.cursorMs);assert.ok(first.remainingMs>0);
 let current=first.snapshot;let passes=1;while(current.cursorMs<target&&passes++<100){const res=ad(current,target,{},region,3);assert.ok(res.snapshot.cursorMs>current.cursorMs);assert.ok(res.segments<=3);current=res.snapshot;}
 assert.equal(current.cursorMs,target);
 let gradual=s;while(gradual.cursorMs<target)gradual=ad(gradual,Math.min(target,gradual.cursorMs+H)).snapshot;
 assert.deepEqual(current,gradual);assert.ok(current.history.length<=WEATHER_LIMITS.maxNoticeLog);
 assert.throws(()=>ad(s,target,{},region,WEATHER_LIMITS.maxAdvanceSegments+1),/invalid_segment_limit/);
});
test('depletion thresholds split correctly, no negative resource, disabled fleet stops, exhausted supplies slow',()=>{
 const t=when('typhoon',3),s=snapshot(t,[{id:'weak',hull:.3,supplies:.05},{id:'spare',hull:.1,supplies:.1}]);
 const long=ad(s,t+H),shortA=ad(s,t+120000),shortB=ad(shortA.snapshot,t+H);
 assert.deepEqual(long.snapshot,shortB.snapshot);assert.ok(weatherFleetStatus(long.snapshot).every(x=>x.hull===0&&x.supplies>=0&&x.disabled));assert.equal(long.current.speedMultiplier,0);
 assert.ok(Math.abs(long.travel.speedMultiplier-(shortA.travel.speedMultiplier*120000+shortB.travel.speedMultiplier*(H-120000))/H)<1e-12);
 const exhausted=ev(snapshot(t,[{id:'hungry',hull:100,supplies:0}]));assert.ok(exhausted.advice.includes('resupply'));assert.ok(exhausted.speedMultiplier<ev(snapshot(t)).speedMultiplier);
});
test('warnings bounded under many same-slot regions, no history duplication after cap',()=>{
 const s=snapshot(0);let current=s,eventCount=0,firstRegion=null;
 for(let i=0;i<600&&eventCount<WEATHER_LIMITS.maxNoticeLog;i++){
  const r={...region,id:'wxregion_'+i};if(sampleWeather({seed,region:r,nowMs:0}).kind==='clear')continue;
  firstRegion??=r;const res=ad(current,current.cursorMs+1,{},r);current=res.snapshot;eventCount+=res.events.length;
 }
 assert.equal(current.noticeIds.length,96);assert.ok(current.noticeOverflow);assert.equal(current.history.length,96);
 const again=ad(current,current.cursorMs+1,{},firstRegion);assert.equal(again.events.length,0);assert.ok(again.snapshot.noticeOverflow);
});
test('clock rollback, malformed snapshot and invalid nav/fleet inputs rejected without mutation',()=>{
 const s=snapshot(1000),start=structuredClone(s);assert.throws(()=>ad(s,999),/clock_rollback/);assert.deepEqual(s,start);
 assert.throws(()=>ad(s,1001,{strategy:'teleport'}),/invalid_navigation/);
 assert.throws(()=>createWeatherSnapshot({seed,ships:[{id:'x',hull:-1,supplies:1}]}),/invalid_fleet/);
 assert.throws(()=>createWeatherSnapshot({seed,ships:Array.from({length:9},(_,i)=>({id:'x'+i,hull:100,supplies:1}))}),/invalid_fleet/);
 assert.throws(()=>restoreWeatherSnapshot(JSON.stringify({...s,seed:'http://bad'})),/invalid_weather_save/);
 assert.throws(()=>restoreWeatherSnapshot(JSON.stringify({...s,ships:[{...s.ships[0],hullMilli:-1}]})),/invalid_weather_save/);
 assert.throws(()=>restoreWeatherSnapshot('x'.repeat(65537)),/weather_save_too_large/);
 assert.throws(()=>forecastWeather({seed,region,nowMs:0,slots:9}),/invalid_forecast/);
});
