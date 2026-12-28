/*
 * Blue Horizon — deterministic fictional maritime hazards, pure ES module.
 * No external calls; not real-world weather/navigation advice. Clock/region are
 * supplied by the game. This is local single-player gameplay, not live multiplayer.
 */
const HOUR=3600000,MAX_TIME=Number.MAX_SAFE_INTEGER-86400000;
const DEFAULT_SLOT=6*HOUR,MAX_SEGMENTS=48,MAX_NOTICES=96,MAX_LOG=128,VERSION=1;
const KINDS=['clear','storm','typhoon','high-waves','fog','reef','strong-current'];
const STRATEGIES=['normal','reef-sails','detour','anchor','shelter'];
const FORMATIONS=['line','column'];
const LABELS={clear:'맑음',storm:'폭풍',typhoon:'태풍', 'high-waves':'높은 파도',fog:'안개',reef:'암초', 'strong-current':'강한 해류'};
const TABLE={
 clear:{speed:1,hull:0,supply:0,visibility:1,wave:0.2},
 storm:{speed:.65,hull:1450,supply:430,visibility:.56,wave:2.7},
 typhoon:{speed:.38,hull:2600,supply:850,visibility:.34,wave:4.8},
 'high-waves':{speed:.76,hull:920,supply:250,visibility:.85,wave:3.2},
 fog:{speed:.55,hull:0,supply:180,visibility:.22,wave:.35},
 reef:{speed:.52,hull:1700,supply:140,visibility:.85,wave:.55},
 'strong-current':{speed:.82,hull:130,supply:330,visibility:.95,wave:.85}
};
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const exact=(x,required,optional=[])=>plain(x)&&required.every(k=>Object.hasOwn(x,k))&&Object.keys(x).every(k=>required.includes(k)||optional.includes(k));
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const num=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(x)&&!Object.hasOwn(Object.prototype,x)&&x!=='prototype';
const copy=x=>structuredClone(x);
const bad=code=>{throw new RangeError(code);};
const need=(ok,code)=>{if(!ok)bad(code);};
const validSeed=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(s);
const validSlot=n=>integer(n,HOUR,24*HOUR);
const validTime=t=>integer(t,0,MAX_TIME);
export const WEATHER_LIMITS=Object.freeze({maxAdvanceSegments:MAX_SEGMENTS,maxForecastSlots:8,maxNoticeLog:MAX_LOG,maxShips:8,defaultSlotMs:DEFAULT_SLOT});
/** Fictional five-degree climate tile. Reef/harbor flags must come from the game's map, not a real reef forecast. */
export function weatherRegionForPosition(latitude,longitude,{coastal=false,reefRisk=0,currentRisk=.35,nearSafeHarbor=false}={}){
 need(num(latitude,-90,90)&&num(longitude,-180,180),'invalid_position');
 const latIndex=clamp(Math.floor((latitude+90)/5),0,35),lonIndex=clamp(Math.floor((longitude+180)/5),0,71);
 return normalizeRegion({id:`tile_${latIndex}_${lonIndex}`,latitude:latIndex*5-87.5,coastal,reefRisk,currentRisk,nearSafeHarbor});
}
function normalizeRegion(r){
 need(exact(r,['id','latitude'],['coastal','reefRisk','currentRisk','nearSafeHarbor'])&&id(r.id)&&num(r.latitude,-90,90),'invalid_region');
 const coastal=r.coastal??false,nearSafeHarbor=r.nearSafeHarbor??false,reefRisk=r.reefRisk??0,currentRisk=r.currentRisk??.35;
 need(typeof coastal==='boolean'&&typeof nearSafeHarbor==='boolean'&&num(reefRisk,0,1)&&num(currentRisk,0,1)&&(!nearSafeHarbor||coastal)&&(!reefRisk||coastal),'invalid_region');
 return {id:r.id,latitude:r.latitude,coastal,reefRisk,currentRisk,nearSafeHarbor};
}
function normalizeNav(nav={}){
 need(exact(nav,[],['sailing','strategy','formation','headingRadians','navigationSkill','lookout']),'invalid_navigation');
 const v={sailing:nav.sailing??true,strategy:nav.strategy??'normal',formation:nav.formation??'line',headingRadians:nav.headingRadians??0,navigationSkill:nav.navigationSkill??0,lookout:nav.lookout??0};
 need(typeof v.sailing==='boolean'&&STRATEGIES.includes(v.strategy)&&FORMATIONS.includes(v.formation)&&num(v.headingRadians,-1e9,1e9)&&num(v.navigationSkill,0,1)&&num(v.lookout,0,1),'invalid_navigation');
 v.headingRadians=((v.headingRadians%(2*Math.PI))+2*Math.PI)%(2*Math.PI);return v;
}
// FNV-1a plus integer avalanche. Stable across frames/reloads, not cryptographic randomness.
function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h=Math.imul(h^s.charCodeAt(i),16777619);}h^=h>>>16;h=Math.imul(h,0x7feb352d);h^=h>>>15;h=Math.imul(h,0x846ca68b);return (h^(h>>>16))>>>0;}
const random=(key,channel)=>hash(key+':'+channel)/4294967296;
function signedAngle(a,b){return Math.atan2(Math.sin(a-b),Math.cos(a-b));}
function weatherKey(seed,r,slot){
 // Harbor presence is a mitigation context rather than a different weather sample.
 return [seed,r.id,r.latitude,r.coastal?1:0,r.reefRisk,r.currentRisk,slot].join(':');
}
function sample(seed,slotMs,r,slot){
 const key=weatherKey(seed,r,slot),u=random(key,'type'),lat=Math.abs(r.latitude);
 const tropical=lat>=8&&lat<=35,rough=lat>=35&&lat<=70;
 // Illustrative probabilities per virtual slot, not meteorological modelling.
 const weights=[['typhoon',tropical?.11:0],['storm',rough?.17:.12],['high-waves',rough?.13:.10],['fog',r.coastal?.12:.07],['reef',r.coastal?.18*r.reefRisk:0],['strong-current',.15*r.currentRisk]];
 let cumulative=0,kind='clear';for(const [k,p] of weights){cumulative+=p;if(u<cumulative){kind=k;break;}}
 const severity=kind==='clear'?0:1+Math.floor(random(key,'severity')*3);
 const bearing=random(key,'bearing')*2*Math.PI;
 const slotStart=slot*slotMs,slotEnd=Math.min(MAX_TIME,slotStart+slotMs);
 return {id:`wx_${slot}_${r.id}_${hash(key).toString(16)}_${kind}`,regionId:r.id,kind,label:LABELS[kind],severity,slot,startAt:slotStart,endAt:slotEnd,bearingRadians:bearing,fictionalWaveHeight:Math.round(TABLE[kind].wave*(kind==='clear'?1:.65+severity*.35)*10)/10,visibility:TABLE[kind].visibility};
}
export function sampleWeather({seed,slotMs=DEFAULT_SLOT,region,nowMs}){
 need(validSeed(seed)&&validSlot(slotMs)&&validTime(nowMs),'invalid_clock_or_seed');const r=normalizeRegion(region);return sample(seed,slotMs,r,Math.floor(nowMs/slotMs));
}
export function forecastWeather({seed,slotMs=DEFAULT_SLOT,region,nowMs,slots=4}){
 need(validSeed(seed)&&validSlot(slotMs)&&validTime(nowMs)&&integer(slots,1,8),'invalid_forecast');
 const r=normalizeRegion(region),first=Math.floor(nowMs/slotMs),out=[];
 for(let i=0;i<slots;i++){const slot=first+i;if(slot*slotMs>MAX_TIME)break;const w=sample(seed,slotMs,r,slot);out.push({...w,forecast:i!==0,warningLevel:w.kind==='clear'?'none':w.severity===3||w.kind==='typhoon'?'danger':w.severity===2?'warning':'watch'});}
 return out;
}
function calculate(w,r,n){
 const base=TABLE[w.kind],severity=w.severity,scale=w.kind==='clear'?0:(severity===1?.72:severity===2?1:1.3);
 const atShelter=n.strategy==='shelter'&&r.nearSafeHarbor,anchored=!n.sailing||n.strategy==='anchor'||(n.strategy==='shelter'&&!atShelter);
 let speed=w.kind==='clear'?1:1-(1-base.speed)*scale,damage=base.hull*scale,supply=base.supply*scale,routeFactor=1,drift=0;
 const skills=1-.3*n.navigationSkill,lookout=1-.5*n.lookout;
 damage*=skills;
 if(w.kind==='reef'){damage*=lookout;if(n.formation==='column')damage*=.7;}
 if(w.kind==='fog'){speed+=.12*n.lookout;damage=0;}
 if(w.kind==='strong-current'){
  const angle=signedAngle(w.bearingRadians,n.headingRadians);speed*=1+.30*scale*Math.cos(angle);drift=.035*scale*Math.sin(angle)*(1-.6*n.navigationSkill);
 }
 if(['storm','typhoon','high-waves'].includes(w.kind)){drift=.018*scale*Math.sin(signedAngle(w.bearingRadians,n.headingRadians));}
 if(n.strategy==='reef-sails'){speed*=.62;damage*=.42;supply*=.78;drift*=.55;}
 if(n.strategy==='detour'){speed*=.85;routeFactor=w.kind==='reef'?1.35:1.18;damage*=w.kind==='reef'?0:.65;supply*=.75;drift*=.35;}
 if(anchored){speed=0;routeFactor=1;drift=0;damage*=w.kind==='reef'?0:1.12;supply*=.65;}
 if(n.formation==='column'&&['storm','typhoon','high-waves'].includes(w.kind)){damage*=.88;}
 if(atShelter){speed=0;damage=0;supply=0;drift=0;routeFactor=1;}
 speed=clamp(speed,0,1.25);
 const warningLevel=w.kind==='clear'?'none':atShelter?'watch':w.severity===3||w.kind==='typhoon'?'danger':w.severity===2?'warning':'watch';
 const advice=[];
 if(w.kind==='storm'||w.kind==='typhoon')advice.push('reef-sails','detour',...(r.nearSafeHarbor?['shelter']:[]));
 if(w.kind==='high-waves')advice.push('reef-sails','column');
 if(w.kind==='fog')advice.push('slow-down','lookout','column');
 if(w.kind==='reef')advice.push('detour','lookout','column');
 if(w.kind==='strong-current')advice.push('correct-heading','detour');
 if(n.strategy==='shelter'&&!atShelter)advice.push('no-safe-harbor');
 return {warningLevel,advice,atShelter,anchored,speedMultiplier:speed,routeDistanceMultiplier:routeFactor,headingDriftRadiansPerGameHour:drift,hullMilliPerGameHour:Math.round(damage),extraSuppliesMilliPerGameHour:Math.round(supply),visibility:w.visibility,fictionalWaveHeight:w.fictionalWaveHeight};
}
export function evaluateWeather(snapshot,{region,navigation={},nowMs=snapshot.cursorMs}){
 validateSnapshot(snapshot);need(validTime(nowMs),'invalid_clock');const r=normalizeRegion(region),n=normalizeNav(navigation),w=sample(snapshot.seed,snapshot.slotMs,r,Math.floor(nowMs/snapshot.slotMs));
 const result=calculate(w,r,n);if(snapshot.ships.every(s=>s.hullMilli===0))result.speedMultiplier=0;
 else if(snapshot.ships.filter(s=>s.hullMilli>0).every(s=>s.suppliesMilli===0)){result.speedMultiplier*=.6;result.advice.push('resupply');}
 return {weather:w,...result};
}
export function createWeatherSnapshot({seed,nowMs=0,slotMs=DEFAULT_SLOT,ships}){
 need(validSeed(seed)&&validTime(nowMs)&&validSlot(slotMs),'invalid_clock_or_seed');
 need(Array.isArray(ships)&&ships.length>=1&&ships.length<=8&&ships.every(s=>exact(s,['id','hull','supplies'],['resistance'])&&id(s.id)&&num(s.hull,0,100)&&num(s.supplies,0,1000000)&&num(s.resistance??0,0,1))&&new Set(ships.map(s=>s.id)).size===ships.length,'invalid_fleet');
 const snapshot={version:VERSION,seed,slotMs,cursorMs:nowMs,noticeSlot:Math.floor(nowMs/slotMs),noticeIds:[],noticeOverflow:false,history:[],ships:ships.map(s=>({id:s.id,hullMilli:Math.round(s.hull*1000),suppliesMilli:Math.round(s.supplies*1000),resistance:s.resistance??0,hullCarry:0,supplyCarry:0}))};
 validateSnapshot(snapshot);return snapshot;
}
const eventId=s=>typeof s==='string'&&s.length<=160&&/^wx_[0-9]+_[A-Za-z0-9_-]+_[a-f0-9]+_(clear|storm|typhoon|high-waves|fog|reef|strong-current)$/.test(s);
function validNotice(e){return exact(e,['id','regionId','kind','severity','at','warningLevel'])&&eventId(e.id)&&id(e.regionId)&&KINDS.includes(e.kind)&&integer(e.severity,1,3)&&e.kind!=='clear'&&validTime(e.at)&&['watch','warning','danger'].includes(e.warningLevel);}
function validateSnapshot(s){
 need(exact(s,['version','seed','slotMs','cursorMs','noticeSlot','noticeIds','noticeOverflow','history','ships'])&&s.version===VERSION&&validSeed(s.seed)&&validSlot(s.slotMs)&&validTime(s.cursorMs),'invalid_weather_save');
 need(integer(s.noticeSlot,0,Math.floor(s.cursorMs/s.slotMs))&&s.noticeSlot>=Math.floor(s.cursorMs/s.slotMs)-1&&typeof s.noticeOverflow==='boolean'&&Array.isArray(s.noticeIds)&&s.noticeIds.length<=MAX_NOTICES&&s.noticeIds.every(eventId)&&new Set(s.noticeIds).size===s.noticeIds.length&&Array.isArray(s.history)&&s.history.length<=MAX_LOG&&s.history.every(validNotice),'invalid_weather_save');
 need(s.noticeIds.every(x=>x.startsWith('wx_'+s.noticeSlot+'_'))&&(!s.noticeOverflow||s.noticeIds.length===MAX_NOTICES)&&s.history.every(e=>e.at<=s.cursorMs)&&new Set(s.history.map(e=>e.id)).size===s.history.length,'invalid_weather_save');
 need(Array.isArray(s.ships)&&s.ships.length>=1&&s.ships.length<=8&&s.ships.every(x=>exact(x,['id','hullMilli','suppliesMilli','resistance','hullCarry','supplyCarry'])&&id(x.id)&&integer(x.hullMilli,0,100000)&&integer(x.suppliesMilli,0,1000000000)&&num(x.resistance,0,1)&&integer(x.hullCarry,0,HOUR-1)&&integer(x.supplyCarry,0,HOUR-1))&&new Set(s.ships.map(x=>x.id)).size===s.ships.length,'invalid_weather_save');return true;
}
const MAX_SAVE_BYTES=65536;
export function serializeWeatherSnapshot(snapshot){validateSnapshot(snapshot);const s=JSON.stringify(snapshot);need(new TextEncoder().encode(s).length<=MAX_SAVE_BYTES,'weather_save_too_large');return s;}
export function restoreWeatherSnapshot(text){
 need(typeof text==='string'&&text.length<=MAX_SAVE_BYTES&&new TextEncoder().encode(text).length<=MAX_SAVE_BYTES,'weather_save_too_large');
 let s;try{s=JSON.parse(text);}catch{bad('invalid_weather_save');}validateSnapshot(s);return s;
}
function applyLoss(ship,valueKey,carryKey,rate,dt){
 if(ship[valueKey]===0){ship[carryKey]=0;return 0;}
 const amount=rate*dt+ship[carryKey],loss=Math.min(ship[valueKey],Math.floor(amount/HOUR));ship[valueKey]-=loss;
 ship[carryKey]=ship[valueKey]===0?0:amount%HOUR;return loss;
}
function settleNotice(s,weather,level,events){
 if(s.noticeSlot!==weather.slot){s.noticeSlot=weather.slot;s.noticeIds=[];s.noticeOverflow=false;}
 if(weather.kind==='clear'||s.noticeIds.includes(weather.id))return;
 if(s.noticeIds.length>=MAX_NOTICES){s.noticeOverflow=true;return;}
 s.noticeIds.push(weather.id);
 const e={id:weather.id,regionId:weather.regionId,kind:weather.kind,severity:weather.severity,at:s.cursorMs,warningLevel:level};events.push(e);s.history.push(e);if(s.history.length>MAX_LOG)s.history.shift();
}
/**
 * Applies only elapsed game time, in at most maxSegments (hard cap 48).
 * Commit returned snapshot alongside the fleet/world save before further advances.
 * A repeated call using returned cursor with same target applies no additional damage.
 * Use separate calls for trusted historical route segments. Never apply current
 * position/shelter retrospectively to unknown offline transit.
 */
export function advanceWeather(snapshot,{nowMs,region,navigation={},maxSegments=32}){
 validateSnapshot(snapshot);need(validTime(nowMs)&&nowMs>=snapshot.cursorMs,'clock_rollback');need(integer(maxSegments,1,MAX_SEGMENTS),'invalid_segment_limit');
 const r=normalizeRegion(region),n=normalizeNav(navigation),s=copy(snapshot),events=[],losses=Object.fromEntries(s.ships.map(x=>[x.id,{hullMilli:0,suppliesMilli:0}]));let segments=0,weightedSpeedMs=0,weightedRouteMs=0,driftRadians=0,processedMs=0;
 while(s.cursorMs<nowMs&&segments<maxSegments){
  const slot=Math.floor(s.cursorMs/s.slotMs),w=sample(s.seed,s.slotMs,r,slot),effect=calculate(w,r,n);let dt=Math.min(nowMs,(slot+1)*s.slotMs)-s.cursorMs;
  settleNotice(s,w,effect.warningLevel,events);
  if(s.ships.every(x=>x.hullMilli===0))effect.speedMultiplier=0;
  else if(s.ships.filter(x=>x.hullMilli>0).every(x=>x.suppliesMilli===0))effect.speedMultiplier*=.6;
  // Re-evaluate travel at the exact depletion/collapse boundary rather than at frame boundaries.
  // This keeps long offline processing and short frame batches equivalent.
  for(const ship of s.ships){if(ship.hullMilli===0)continue;const hr=Math.round(effect.hullMilliPerGameHour*(1-ship.resistance*.65)),sr=effect.extraSuppliesMilliPerGameHour;
   if(hr>0)dt=Math.min(dt,Math.ceil((ship.hullMilli*HOUR-ship.hullCarry)/hr));
   if(sr>0&&ship.suppliesMilli>0)dt=Math.min(dt,Math.ceil((ship.suppliesMilli*HOUR-ship.supplyCarry)/sr));
  }
  for(const ship of s.ships){
   if(ship.hullMilli===0)continue;
   const resistance=1-ship.resistance*.65;
   losses[ship.id].hullMilli+=applyLoss(ship,'hullMilli','hullCarry',Math.round(effect.hullMilliPerGameHour*resistance),dt);
   losses[ship.id].suppliesMilli+=applyLoss(ship,'suppliesMilli','supplyCarry',effect.extraSuppliesMilliPerGameHour,dt);
  }
  weightedSpeedMs+=effect.speedMultiplier*dt;weightedRouteMs+=effect.routeDistanceMultiplier*dt;driftRadians+=effect.headingDriftRadiansPerGameHour*dt/HOUR;processedMs+=dt;s.cursorMs+=dt;segments++;
 }
 validateSnapshot(s);
 return {snapshot:s,events,losses,segments,complete:s.cursorMs===nowMs,processedMs,remainingMs:nowMs-s.cursorMs,travel:{speedMultiplier:processedMs?weightedSpeedMs/processedMs:0,routeDistanceMultiplier:processedMs?weightedRouteMs/processedMs:1,headingDriftRadians:driftRadians},current:evaluateWeather(s,{region:r,navigation:n,nowMs:s.cursorMs})};
}
export function weatherFleetStatus(snapshot){
 validateSnapshot(snapshot);return snapshot.ships.map(x=>({id:x.id,hull:x.hullMilli/1000,supplies:x.suppliesMilli/1000,disabled:x.hullMilli===0,lowSupplies:x.suppliesMilli<=10000}));
}
