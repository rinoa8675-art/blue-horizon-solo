/** Blue Horizon solo checkpoint. No network, browser storage, identity, or multiplayer authority. */
import {restoreVictoryState} from './victory.mjs';
import {verifyPortEconomy,DEFAULT_PORT_CATALOG,getPortContext} from './port-economy.mjs';
import {serializeWeatherSnapshot,restoreWeatherSnapshot,weatherRegionForPosition} from './weather.mjs';
import {verifyNpcLootLedger} from './npc-loot.mjs';
import {restoreResearchState} from './research.mjs';
import {greatCircleDistanceKm} from './navigation.mjs';
import {WORLD_PORT_CATALOG} from './world-progression.mjs';
export const SOLO_SAVE_SCHEMA='blue-horizon/solo',EXTENDED_SAVE_SCHEMA='blue-horizon/extended-solo',SOLO_SAVE_VERSION=1,BRIDGE_SAVE_LIMIT=15000,MAX_CHECKPOINT_BYTES=262144;
const clone=structuredClone,enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const int=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b,num=(v,a,b)=>typeof v==='number'&&Number.isFinite(v)&&v>=a&&v<=b;
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const exact=(o,k)=>plain(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const own=(o,k)=>Object.hasOwn(o,k),bytes=x=>enc.encode(JSON.stringify(x)).length;
export class SoloSaveError extends Error{constructor(code){super(code);this.name='SoloSaveError';this.code=code;}}
const need=(ok,code)=>{if(!ok)throw new SoloSaveError(code);};
const stable=o=>Array.isArray(o)?o.map(stable):plain(o)?Object.fromEntries(Object.keys(o).sort().map(k=>[k,stable(o[k])])):o;
const eq=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
const pos=p=>plain(p)&&num(p.latitude,-90,90)&&num(p.longitude,-180,180);
const posFields=p=>exact(p,['latitude','longitude'])&&pos(p);
const snapshotFields=['schema','version','actorId','gameClock','match','portEconomy','weather','battlePartsById','npcLoot','researchState','nav'];
const navFields=['state','strategy','region','target','lastWater','discovered','locationRevision','travelLog','battleIdSeq','battleReceipts','territorySeq','territoryReceipts'];
const ids=(a,seq,regex)=>Array.isArray(a)&&a.length<=4096&&new Set(a).size===a.length&&a.every(x=>typeof x==='string'&&regex.test(x)&&int(Number(x.match(regex)[1]),1,seq));
const activeKeys=['battleView','battleChoosing','quickEnded','pendingLoot','npcLootView','territoryView','territoryActive','researchPanel','portModalOpen','locationMenuVisible','sailing'];
export function assessCheckpointBoundary(runtime){need(exact(runtime,activeKeys)&&activeKeys.every(k=>typeof runtime[k]==='boolean'),'invalid_checkpoint_boundary');const active=activeKeys.filter(k=>runtime[k]);return {ok:active.length===0,active};}
function runValidate(s,{actorId,expectedMatchId,expectedProfile,landIndex,mode='classic'}){
 need(['classic','extended'].includes(mode),'checkpoint_mode_invalid');const schema=mode==='extended'?EXTENDED_SAVE_SCHEMA:SOLO_SAVE_SCHEMA;const catalog=mode==='extended'?WORLD_PORT_CATALOG:DEFAULT_PORT_CATALOG;
 need(exact(s,snapshotFields)&&s.schema===schema&&s.version===SOLO_SAVE_VERSION&&s.actorId===actorId,'unsupported_checkpoint');
 const v=restoreVictoryState(s.match);need(v.profile.mode==='solo'&&v.matchId===expectedMatchId&&eq(v.profile,expectedProfile)&&['running','finished'].includes(v.phase)&&v.players.length===1&&v.players[0].id===actorId,'checkpoint_match_mismatch');
 need(num(s.gameClock,v.startedAtMs,v.endsAtMs)&&Math.floor(s.gameClock)===v.lastNowMs,'checkpoint_clock_mismatch');
 const w=restoreWeatherSnapshot(serializeWeatherSnapshot(s.weather));need(w.cursorMs===Math.floor(s.gameClock),'checkpoint_weather_pending');
 verifyPortEconomy(s.portEconomy,v);verifyNpcLootLedger(s.npcLoot,s.portEconomy,v);restoreResearchState(s.researchState,v);
 need(s.portEconomy.startPortId==='lisbon'&&s.portEconomy.cargoCapacity===60&&exact(s.portEconomy.ports,catalog.map(p=>p.id)),'checkpoint_catalog_invalid');
 const baseItems={};for(const p of catalog){const saved=s.portEconomy.ports[p.id];need(saved.name===p.name&&saved.regionId===p.regionId&&greatCircleDistanceKm(saved.anchor,p.anchor)<.000001&&saved.arrivalRadiusKm===p.arrivalRadiusKm&&saved.power===p.power&&eq(saved.services,p.services)&&exact(saved.goods,p.goods.map(g=>g.id)),'checkpoint_catalog_invalid');for(const g of p.goods){baseItems[g.id]=(baseItems[g.id]??0)+g.stock;const x=saved.goods[g.id];need(x.referencePrice===g.price&&x.referenceStock===g.stock&&x.minPrice===g.minPrice&&x.maxPrice===g.maxPrice&&x.priceStep===g.priceStep,'checkpoint_catalog_invalid');}}
 need(s.npcLoot.baseCoins===v.profile.initialBalance+catalog.reduce((n,p)=>n+p.treasury,0)&&eq(s.npcLoot.baseItems,baseItems),'checkpoint_baseline_invalid');
 const n=s.nav,p=s.portEconomy.players[actorId];need(exact(n,navFields)&&exact(n.state,['heading','speed','latitude','longitude','formation','combat','time'])&&pos(n.state)&&num(n.state.heading,-1e9,1e9)&&n.state.speed===0&&n.state.combat===false&&num(n.state.time,0,2592000)&&['line','column'].includes(n.state.formation)&&['normal','reef-sails','detour','anchor'].includes(n.strategy),'checkpoint_navigation_invalid');
 need(Math.floor(n.state.time*1000)>=p.lastMotionAtMs&&posFields(n.lastWater)&&greatCircleDistanceKm(n.state,p.position)<.00001&&greatCircleDistanceKm(n.lastWater,p.position)<.00001&&landIndex?.classify(n.state)==='water','checkpoint_unsettled_position');
 const location=getPortContext(s.portEconomy,v,{actorId,nowMs:v.lastNowMs,navState:{latitude:n.state.latitude,longitude:n.state.longitude,speed:0,sailing:false},landIndex});need(p.mode==='sea'?location.place==='captain'&&!location.reason:location.portId===p.portId&&['inn','manor'].includes(location.place)&&!location.reason,'checkpoint_location_invalid');
 need(posFields(n.target)&&[...catalog.map(x=>x.anchor),{latitude:38.65,longitude:-9.85}].some(x=>greatCircleDistanceKm(x,n.target)<.000001),'checkpoint_target_invalid');
 const r=n.region;need(exact(r,['id','latitude','coastal','reefRisk','currentRisk','nearSafeHarbor'])&&typeof r.coastal==='boolean'&&r.reefRisk===0&&r.currentRisk===.35&&r.nearSafeHarbor===false&&eq(r,weatherRegionForPosition(n.state.latitude,n.state.longitude,{coastal:r.coastal,reefRisk:0,currentRisk:.35,nearSafeHarbor:false})),'checkpoint_region_invalid');
 need(typeof n.discovered==='boolean'&&n.discovered===v.discoveries.some(d=>d.placeId==='atlantic-mark'&&d.participantId===actorId)&&int(n.locationRevision,0,Number.MAX_SAFE_INTEGER-1),'checkpoint_navigation_revision');
 need(int(n.battleIdSeq,0,4096)&&ids(n.battleReceipts,n.battleIdSeq,/^npc-([1-9][0-9]*)$/)&&int(n.territorySeq,0,4096)&&ids(n.territoryReceipts,n.territorySeq,/^territory:city-([1-9][0-9]*)$/),'checkpoint_receipts_invalid');
 need(s.npcLoot.encounters.every(e=>e.state!=='open'&&n.battleReceipts.includes(e.battleId))&&n.battleReceipts.every(id=>s.npcLoot.encounters.some(e=>e.battleId===id&&e.state!=='open')),'checkpoint_battle_unsettled');
 need(Array.isArray(n.travelLog)&&n.travelLog.length<=512&&n.travelLog.every((x,i)=>exact(x,['type','port','time'])&&['dock','depart','territory'].includes(x.type)&&(x.port===null?x.type==='depart':own(s.portEconomy.ports,x.port))&&int(x.time,v.startedAtMs,v.lastNowMs)&&(i===0||x.time>=n.travelLog[i-1].time)),'checkpoint_travel_log_invalid');
 const expectedIds=['flagship','escort_1','escort_2'];need(w.ships.length===3&&expectedIds.every(id=>w.ships.some(x=>x.id===id))&&exact(s.battlePartsById,expectedIds)&&expectedIds.every(id=>{const b=s.battlePartsById[id];return exact(b,['sailMilli','steeringMilli'])&&int(b.sailMilli,0,100000)&&int(b.steeringMilli,0,100000)}),'checkpoint_fleet_parts_invalid');
 need(v.players[0].fleet.length===3&&w.ships.every(x=>v.players[0].fleet.some(f=>f.shipId===x.id&&f.classId==='caravel'&&f.hullBps===Math.floor(x.hullMilli/10)&&f.active===(x.hullMilli>0))),'checkpoint_fleet_ledger_mismatch');
 need(bytes(s)<=MAX_CHECKPOINT_BYTES,'checkpoint_size_limit');return clone(s);
}
export function validateSoloCheckpoint(snapshot,context){try{return runValidate(snapshot,context);}catch(e){if(e instanceof SoloSaveError)throw e;throw new SoloSaveError('checkpoint_invalid_'+(e?.code??'state'));}}
/** Trusted caller pauses the ordinary simulation; reconcile clock, position, weather and fleet before capture. */
export function createSoloCheckpoint(fields,context,runtime){const boundary=assessCheckpointBoundary(runtime);need(boundary.ok,'checkpoint_active_'+boundary.active.join('_'));return validateSoloCheckpoint({schema:context.mode==='extended'?EXTENDED_SAVE_SCHEMA:SOLO_SAVE_SCHEMA,version:SOLO_SAVE_VERSION,...clone(fields)},context);}
async function streamBytes(data,stream,max){const writer=stream.writable.getWriter();const read=stream.readable.getReader();const writing=(async()=>{await writer.write(data);await writer.close();})();writing.catch(()=>{});let length=0;const chunks=[];try{while(true){const chunk=await read.read();if(chunk.done)break;length+=chunk.value.length;if(length>max){await read.cancel('checkpoint_size_limit');throw new SoloSaveError('checkpoint_size_limit');}chunks.push(chunk.value);}await writing;}catch(e){if(e instanceof SoloSaveError)throw e;throw new SoloSaveError('checkpoint_codec_failed');}finally{read.releaseLock();writer.releaseLock();}const result=new Uint8Array(length);let at=0;for(const c of chunks){result.set(c,at);at+=c.length;}return result;}
function toBase64(a){let out='';for(let i=0;i<a.length;i+=4096)out+=String.fromCharCode(...a.subarray(i,i+4096));return btoa(out);}
function fromBase64(v){need(typeof v==='string'&&v.length<=BRIDGE_SAVE_LIMIT&&/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(v),'checkpoint_base64_invalid');return Uint8Array.from(atob(v),x=>x.charCodeAt(0));}
export async function encodeSoloCheckpoint(snapshot,context,{forceCompression=false}={}){const s=validateSoloCheckpoint(snapshot,context),raw={schema:s.schema,version:SOLO_SAVE_VERSION,codec:'json',payload:s};if(!forceCompression&&bytes(raw)<=BRIDGE_SAVE_LIMIT)return raw;need(typeof CompressionStream==='function','checkpoint_compression_unavailable');const packed=await streamBytes(enc.encode(JSON.stringify(s)),new CompressionStream('deflate'),MAX_CHECKPOINT_BYTES);const envelope={schema:s.schema,version:SOLO_SAVE_VERSION,codec:'deflate-base64',payload:toBase64(packed)};need(bytes(envelope)<=BRIDGE_SAVE_LIMIT,'checkpoint_bridge_limit');return envelope;}
export async function decodeSoloCheckpoint(envelope,context){need(exact(envelope,['schema','version','codec','payload'])&&envelope.schema===(context.mode==='extended'?EXTENDED_SAVE_SCHEMA:SOLO_SAVE_SCHEMA)&&envelope.version===SOLO_SAVE_VERSION&&bytes(envelope)<=BRIDGE_SAVE_LIMIT,'checkpoint_envelope_invalid');if(envelope.codec==='json')return validateSoloCheckpoint(envelope.payload,context);need(envelope.codec==='deflate-base64'&&typeof DecompressionStream==='function','checkpoint_codec_unavailable');try{const raw=await streamBytes(fromBase64(envelope.payload),new DecompressionStream('deflate'),MAX_CHECKPOINT_BYTES);return validateSoloCheckpoint(JSON.parse(dec.decode(raw)),context);}catch(e){if(e instanceof SoloSaveError)throw e;throw new SoloSaveError('checkpoint_decode_failed');}}
