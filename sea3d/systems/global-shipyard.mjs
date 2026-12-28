/** Local-only, single-player docked shipyard transactions; no API or real payment. */
import {restoreVictoryState,advanceVictory,applyVerifiedVictoryEvent,getVictoryView} from './victory.mjs';
import {getPortContext,verifyPortEconomy} from './port-economy.mjs';
import {getResearchView} from './research.mjs';
import {getShipOffer} from './global-atlas.mjs';
export const MODELED_JOSEON_SHIPS=Object.freeze(['panokseon','turtle_ship']);
const JOSEON_PORTS=Object.freeze(['yeosu','busan']);
export const JOSEON_PERMIT_COST=180;
const clone=structuredClone;
const need=(ok,code)=>{if(!ok)throw Error('shipyard:'+code)};
const exact=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const validClass=x=>x==='caravel'||MODELED_JOSEON_SHIPS.includes(x);
const world=v=>v.profile.mode==='solo'&&v.profile.catalogScope==='global_solo_v1';
export function createGlobalShipyardState(victory){
 const v=restoreVictoryState(victory);need(world(v)&&v.phase==='running','local_global_required');
 return {version:1,matchId:v.matchId,revision:0,permit:false,flagshipClass:'caravel',receipts:[]};
}
function check(state,v,p){
 need(state?.version===1&&state.matchId===v.matchId&&typeof state.permit==='boolean'&&validClass(state.flagshipClass)&&Array.isArray(state.receipts)&&state.revision===state.receipts.length&&state.revision<=128,'invalid_state');
 let permit=false,c='caravel';
 for(let i=0;i<state.receipts.length;i++){
  const r=state.receipts[i];need(r.revision===i+1&&JOSEON_PORTS.includes(r.portId)&&Number.isSafeInteger(r.cost)&&r.cost>0&&Number.isSafeInteger(r.ledgerRevision)&&r.ledgerRevision<=p.ledgerRevision,'receipt');
  if(r.type==='permit'){need(!permit&&r.target==='joseon_shipwright'&&r.cost===JOSEON_PERMIT_COST,'permit_receipt');permit=true;}
  else{need(r.type==='purchase'&&permit&&MODELED_JOSEON_SHIPS.includes(r.target)&&r.target!==c,'ship_receipt');c=r.target;}
 }
 need(state.permit===permit&&state.flagshipClass===c,'state_mismatch');
 const flagship=p.fleet.find(x=>x.shipId==='flagship');if(flagship)need(flagship.classId===c,'fleet_mismatch');
 return flagship;
}
/** Validates restored local state against its ledger and pinned model prices. */
export function validateGlobalShipyardState(state,victory,actorId,catalog,research,campaign){
 const v=restoreVictoryState(victory),p=v.players.find(x=>x.id===actorId);need(world(v)&&p&&campaign?.scenario&&Array.isArray(research?.players),'local_global_required');
 const exactKeys=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===keys.slice().sort().join(',');
 need(exactKeys(state,['version','matchId','revision','permit','flagshipClass','receipts']),'invalid_state');check(state,v,p);
 const records=research.players.find(x=>x.id===actorId)?.records;need(Array.isArray(records),'research_required');let previousTime=-1,previousLedger=0;
 for(const r of state.receipts){
  need(exactKeys(r,['revision','type','target','portId','cost','ledgerRevision','nowMs'])&&Number.isSafeInteger(r.nowMs)&&r.nowMs>=v.startedAtMs&&r.nowMs<=v.lastNowMs&&r.nowMs>=previousTime&&r.ledgerRevision>previousLedger,'receipt_order');
  const completed=tech=>records.some(x=>x.techId===tech&&x.finishAtMs<=r.nowMs&&x.ledgerRevisionAfter<r.ledgerRevision);
  const days=Math.floor((r.nowMs-v.startedAtMs)*v.profile.virtualDays/(v.endsAtMs-v.startedAtMs)),year=campaign.scenario.startYear+Math.floor(days/365);
  if(r.type==='permit')need(completed('regional_shipwright')&&(!campaign.scenario.yearGates||year>=1555),'permit_prerequisite');
  else {const ship=catalog?.ships?.find(x=>x.id===r.target),a=ship?.availability;need(ship&&r.cost===ship.balance.priceCredits&&a?.ports?.includes(r.portId)&&(!campaign.scenario.yearGates||year>=a.minYear)&&a.research.every(completed),'receipt_prerequisite');}
  previousTime=r.nowMs;previousLedger=r.ledgerRevision;
 }
 return clone(state);
}
export function getGlobalShipyardView(state,victory,economy,research,campaign,catalog,ctx){
 const v=advanceVictory(victory,ctx.nowMs);need(world(v)&&v.phase==='running','local_global_required');
 verifyPortEconomy(economy,v);
 const p=v.players.find(x=>x.id===ctx.actorId);need(p,'participant');const flagship=check(state,v,p);
 const loc=getPortContext(economy,v,ctx);need(!loc.readOnly&&loc.portId&&JOSEON_PORTS.includes(loc.portId),'joseon_dock_required');
 const port=campaign.atlas.index().ports.find(x=>x.id===loc.portId);need(port&&campaign.availableIds.includes(loc.portId),'unknown_port');
 const researchView=getResearchView(research,v,economy,ctx);
 const days=getVictoryView(v,ctx).clock.virtualElapsedDays,year=campaign.scenario.startYear+Math.floor(days/365);
 const permitReasons=[...(state.permit?['already_granted']:[]),...(campaign.scenario.yearGates&&year<1555?['era_locked']:[]),...(!researchView.unlocks.includes('regional_shipwright')?['research_required']:[]),...(p.balance<JOSEON_PERMIT_COST?['insufficient_gold']:[])];
 const offers=catalog.ships.filter(s=>MODELED_JOSEON_SHIPS.includes(s.id)&&(!campaign.scenario.yearGates||year>=s.availability.minYear)).map(s=>{
  const g=getShipOffer(s,port,{year,yearGates:campaign.scenario.yearGates,research:researchView.unlocks,permits:state.permit?['joseon_shipwright']:[]});
  const reasons=[...g.reasons,...(p.balance<s.balance.priceCredits?['insufficient_gold']:[]),...(state.flagshipClass===s.id?['already_owned']:[]),...(!flagship?.active?['flagship_unavailable']:[])];
  return {id:s.id,name:s.name.ko,price:s.balance.priceCredits,reasons,ok:reasons.length===0};
 });
 return {year,portId:loc.portId,balance:p.balance,ledgerRevision:p.ledgerRevision,fleetRevision:p.fleetRevision,portActionSeq:economy.players[ctx.actorId].seq,revision:state.revision,permit:state.permit,permitReasons,permitOk:permitReasons.length===0,flagshipClass:state.flagshipClass,research:researchView.unlocks,offers,localOnly:true};
}
export function quoteGlobalShipyard(state,v,e,research,campaign,catalog,ctx,{type,target}){
 const view=getGlobalShipyardView(state,v,e,research,campaign,catalog,ctx);
 let price;
 if(type==='permit'){need(target==='joseon_shipwright'&&view.permitOk,view.permitReasons.join(',')||'permit_invalid');price=JOSEON_PERMIT_COST;}
 else{const offer=view.offers.find(s=>s.id===target);need(type==='purchase'&&offer?.ok,offer?.reasons.join(',')||'ship_invalid');price=offer.price;}
 return {type,target,portId:view.portId,price,expectedRevision:view.revision,expectedLedgerRevision:view.ledgerRevision,expectedFleetRevision:view.fleetRevision,expectedPortActionSeq:view.portActionSeq};
}
export function commitGlobalShipyard(state,victory,economy,research,campaign,catalog,ctx,quote,{modelReady=false}={}){
 const q=quoteGlobalShipyard(state,victory,economy,research,campaign,catalog,ctx,quote);
 need(exact(quote,q),'stale_quote');need(q.type!=='purchase'||modelReady===true,'model_not_ready');
 const v=advanceVictory(victory,ctx.nowMs),p=v.players.find(x=>x.id===ctx.actorId),s=clone(state),e=clone(economy);
 let next=applyVerifiedVictoryEvent(v,{kind:'wallet',seq:v.eventSeq+1,revision:p.ledgerRevision+1,balance:p.balance-q.price},ctx);
 e.serviceTreasury+=q.price;e.lastNowMs=ctx.nowMs;
 if(q.type==='permit')s.permit=true;else{
  const own=next.players.find(x=>x.id===ctx.actorId),fleet=clone(own.fleet);const f=fleet.find(x=>x.shipId==='flagship');need(f?.active,'flagship_unavailable');
  f.classId=q.target;s.flagshipClass=q.target;next=applyVerifiedVictoryEvent(next,{kind:'fleet',seq:next.eventSeq+1,revision:own.fleetRevision+1,ships:fleet},ctx);
 }
 const receipt={revision:s.revision+1,type:q.type,target:q.target,portId:q.portId,cost:q.price,ledgerRevision:p.ledgerRevision+1,nowMs:ctx.nowMs};
 s.receipts.push(receipt);s.revision++;check(s,next,next.players.find(x=>x.id===ctx.actorId));verifyPortEconomy(e,next);
 return {state:s,victory:next,economy:e,receipt,balance:p.balance-q.price};
}
