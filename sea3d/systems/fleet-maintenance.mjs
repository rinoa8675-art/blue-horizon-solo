/** Fictional single-player maintenance. Pure return plan; caller commits all fields together. */
import {getPortContext,verifyPortEconomy,PortEconomyError} from './port-economy.mjs';
import {advanceVictory,applyVerifiedVictoryEvent,restoreVictoryState} from './victory.mjs';
import {serializeWeatherSnapshot,restoreWeatherSnapshot} from './weather.mjs';

const HUNDRED=100000,MAX_COIN=1e12,REPAIR_UNIT_MS=300000;
const zones={sail:'sailMilli',steering:'steeringMilli'};
const int=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const exact=(o,keys)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&[Object.prototype,null].includes(Object.getPrototypeOf(o))&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const need=(ok,code,status=409)=>{if(!ok)throw new PortEconomyError(code,status);};
const copy=structuredClone;

function verifiedInputs(state,victory,weather,partsById,ctx){
 const v=restoreVictoryState(victory);
 need(v.profile.mode==='solo','solo_part_service_only',403);
 need(int(ctx.nowMs,Math.max(state.lastNowMs,v.lastNowMs),Number.MAX_SAFE_INTEGER),'clock_rollback');
 const match=advanceVictory(v,ctx.nowMs);
 need(match.phase==='running','match_not_running');
 verifyPortEconomy(state,match);
 const portView=getPortContext(state,match,ctx);
 need(portView.portId&&!portView.readOnly&&['inn','manor'].includes(portView.place),'docked_port_required',403);
 let w;try{w=restoreWeatherSnapshot(serializeWeatherSnapshot(weather));}catch{throw new PortEconomyError('invalid_fleet_resource_state',409);}
 const ids=w.ships.map(ship=>ship.id);
 need(exact(partsById,ids)&&ids.every(id=>exact(partsById[id],['sailMilli','steeringMilli'])&&Object.values(partsById[id]).every(p=>int(p,0,HUNDRED))),'invalid_voyage_parts');
 const actor=match.players.find(p=>p.id===ctx.actorId);
 need(actor,'participant_required',403);
 return {match,port:state.ports[portView.portId],actor,w};
}
export function quoteFleetPartRepair(state,victory,weather,partsById,{shipId,zone,units},ctx){
 need(Object.hasOwn(zones,zone)&&int(units,1,100)&&typeof shipId==='string','invalid_part_repair',400);
 const {match,port,actor,w}=verifiedInputs(state,victory,weather,partsById,ctx);
 const ship=w.ships.find(x=>x.id===shipId);
 need(ship,'ship_not_owned',403);
 need(ship.hullMilli>0,'disabled_ship_requires_separate_recovery');
 if(actor.fleet.length)need(actor.fleet.some(x=>x.shipId===shipId&&x.active),'ship_not_owned',403);
 const expectedPartMilli=partsById[shipId][zones[zone]];
 const restoredMilli=Math.min(units*1000,HUNDRED-expectedPartMilli);
 need(restoredMilli>0,'nothing_to_recover');
 const actualUnits=Math.ceil(restoredMilli/1000);
 const cost=actualUnits*port.services.repairUnit,durationMs=actualUnits*REPAIR_UNIT_MS;
 need(int(cost,1,MAX_COIN)&&int(durationMs,1,Number.MAX_SAFE_INTEGER),'invalid_part_cost');
 need(ctx.nowMs+durationMs<match.endsAtMs,'part_repair_world_deadline');
 return {shipId,zone,units,portId:port.id,expectedPartMilli,expectedLedgerRevision:actor.ledgerRevision,expectedPortActionSeq:state.players[ctx.actorId].seq,restoredMilli,cost,durationMs};
}
/** UI supplies exact quote it displayed; trusted caller supplies current game clock/nav/snapshots. */
export function planFleetPartRepair(state,victory,weather,partsById,command,ctx){
 const keys=['shipId','zone','units','portId','expectedPartMilli','expectedLedgerRevision','expectedPortActionSeq','restoredMilli','cost','durationMs'];
 need(exact(command,keys),'invalid_part_repair_quote',400);
 const quote=quoteFleetPartRepair(state,victory,weather,partsById,command,ctx);
 need(keys.every(k=>command[k]===quote[k]),'stale_part_repair_quote');
 const {match,actor}=verifiedInputs(state,victory,weather,partsById,ctx);
 need(actor.balance>=quote.cost,'insufficient_gold');
 const nextClockMs=ctx.nowMs+quote.durationMs;
 const next=copy(state),parts=copy(partsById);
 need(int(next.serviceTreasury+quote.cost,0,MAX_COIN),'coin_bounds');
 next.serviceTreasury+=quote.cost;next.lastNowMs=nextClockMs;
 const event={kind:'wallet',seq:match.eventSeq+1,revision:actor.ledgerRevision+1,balance:actor.balance-quote.cost};
 const nextVictory=applyVerifiedVictoryEvent(match,event,{actorId:ctx.actorId,nowMs:nextClockMs});
 parts[quote.shipId][zones[quote.zone]]+=quote.restoredMilli;
 verifyPortEconomy(next,nextVictory);
 return {state:next,victory:nextVictory,weather,partsById:parts,nextClockMs,events:[event],result:{...quote,balance:actor.balance-quote.cost,partMilli:parts[quote.shipId][zones[quote.zone]]}};
}
