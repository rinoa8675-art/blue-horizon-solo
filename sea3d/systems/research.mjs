import { restoreVictoryState, advanceVictory, applyVerifiedVictoryEvent } from './victory.mjs';
import { verifyPortEconomy, getPortContext } from './port-economy.mjs';
const catalog=[
 {id:'sail_trim',track:'항해',label:'돛 조정술',description:'기상 피해·조류 편향 완화 (항해 숙련 20%)',gold:120,worldHours:24,requires:null,unlock:'sail_trim'},
 {id:'shipwright',track:'조선',label:'선체 보강 기술',description:'조선소 기능 연결 후 제공',future:true,gold:180,worldHours:48,requires:null,unlock:'shipwright'},
 {id:'charting',track:'항해술',label:'해도 작성술',description:'안개 감속·암초 피해 완화 (견시 숙련 30%)',gold:140,worldHours:36,requires:null,unlock:'charting'},
 {id:'sail_mastery',track:'항해',label:'항해 숙련',description:'기상 피해·조류 편향 완화 (항해 숙련 45%)',gold:220,worldHours:72,requires:'sail_trim',unlock:'sail_mastery'},
 {id:'advanced_hull',track:'조선',label:'정교한 선체',description:'조선소 기능 연결 후 제공',future:true,gold:300,worldHours:96,requires:'shipwright',unlock:'advanced_hull'},
 {id:'route_mastery',track:'항해술',label:'항로 숙련',description:'안개 감속·암초 피해 완화 (견시 숙련 60%)',gold:240,worldHours:72,requires:'charting',unlock:'route_mastery'}
].map(Object.freeze);
export const RESEARCH_CATALOG=Object.freeze(catalog);
const globalCatalog=[
 {id:'coast_navigation',track:'항법',label:'연안 항법',description:'지역 선박 항해를 위한 선행 연구',gold:110,worldHours:24,requires:null,unlock:'coast_navigation'},
 {id:'regional_shipwright',track:'조선',label:'현지 조선술',description:'조선소 허가를 위한 선행 연구',gold:180,worldHours:48,requires:'coast_navigation',unlock:'regional_shipwright'},
 {id:'fleet_management',track:'조선',label:'함대 관리',description:'후기 지역 기함 교체를 위한 선행 연구',gold:200,worldHours:48,requires:'regional_shipwright',unlock:'fleet_management'}
].map(Object.freeze);
const catalogFor=v=>v.profile.mode==='solo'&&v.profile.catalogScope==='global_solo_v1'?[...catalog,...globalCatalog]:catalog;
const byId=(x,v)=>catalogFor(v).find(t=>t.id===x);
const copy=structuredClone, int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const plain=o=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&[Object.prototype,null].includes(Object.getPrototypeOf(o));
const exact=(o,ks)=>plain(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
export class ResearchError extends Error{constructor(code){super(code);this.name='ResearchError';this.code=code;}}
const need=(x,c)=>{if(!x)throw new ResearchError(c)};
function player(v,id){const p=v.players.find(x=>x.id===id);need(p,'research_player_required');return p;}
function checkedClock(v,t){need(int(t,v.lastNowMs,Number.MAX_SAFE_INTEGER),'research_clock_rollback');return advanceVictory(v,t);}
export function researchDurationMs(v,techId){
 const t=byId(techId,v);need(t&&v.startedAtMs!==null&&v.endsAtMs>v.startedAtMs&&int(v.profile.virtualDays,1,36525),'research_duration_unknown');
 const a=BigInt(t.worldHours)*BigInt(v.endsAtMs-v.startedAtMs),b=BigInt(v.profile.virtualDays)*24n;
 return Number((a+b-1n)/b);
}
export function createResearchState(victory){
 const v=restoreVictoryState(victory);need(v.phase==='running','research_match_not_running');
 return {version:1,matchId:v.matchId,lastNowMs:v.lastNowMs,players:v.players.map(p=>({id:p.id,revision:0,records:[]}))};
}
function validate(s,v){
 need(exact(s,['version','matchId','lastNowMs','players'])&&s.version===1&&s.matchId===v.matchId&&int(s.lastNowMs,v.startedAtMs,v.lastNowMs)&&Array.isArray(s.players)&&s.players.length===v.players.length,'research_invalid_state');
 const ids=new Set;
 for(const p of s.players){
  need(exact(p,['id','revision','records'])&&v.players.some(x=>x.id===p.id)&&!ids.has(p.id)&&Array.isArray(p.records)&&p.records.length<=catalogFor(v).length&&p.revision===p.records.length,'research_invalid_player');ids.add(p.id);
  const seen=new Map;let lastEnd=v.startedAtMs;
  for(const r of p.records){
   const t=byId(r?.techId,v);need(t&&!t.future&&exact(r,['techId','revision','startAtMs','finishAtMs','gold','ledgerRevisionBefore','ledgerRevisionAfter','commandId'])&&!seen.has(t.id)&&r.revision===seen.size+1&&r.gold===t.gold&&int(r.startAtMs,lastEnd,s.lastNowMs)&&r.finishAtMs===r.startAtMs+researchDurationMs(v,t.id)&&r.finishAtMs<=v.endsAtMs&&int(r.ledgerRevisionBefore,0,Number.MAX_SAFE_INTEGER-2)&&r.ledgerRevisionAfter===r.ledgerRevisionBefore+1&&r.ledgerRevisionAfter<=player(v,p.id).ledgerRevision&&typeof r.commandId==='string'&&/^[A-Za-z0-9_-]{8,64}$/.test(r.commandId)&&![...seen.values()].some(q=>q.commandId===r.commandId),'research_invalid_record');
   need(!t.requires||(seen.has(t.requires)&&seen.get(t.requires).finishAtMs<=r.startAtMs),'research_prerequisite_invalid');seen.set(t.id,r);lastEnd=r.finishAtMs;
  }
 }
}
export function restoreResearchState(value,victory){const v=restoreVictoryState(victory);validate(value,v);return copy(value);}
export function getResearchView(state,victory,economy,{actorId,nowMs}){
 const before=restoreVictoryState(victory),v=checkedClock(before,nowMs);validate(state,v);verifyPortEconomy(economy,v);const p=player(v,actorId),r=state.players.find(x=>x.id===actorId);
 const effective=Math.min(nowMs,v.endsAtMs),records=r.records,active=records.find(q=>q.finishAtMs>effective);
 const unlocks=records.filter(q=>q.finishAtMs<=effective).map(q=>byId(q.techId,v).unlock);
 return {matchId:v.matchId,actorId,revision:r.revision,ledgerRevision:p.ledgerRevision,gold:p.balance,nowMs:effective,endsAtMs:v.endsAtMs,active:active?.techId??null,unlocks,localOnly:true,techs:catalogFor(v).map(t=>{
  const rec=records.find(q=>q.techId===t.id),durationMs=researchDurationMs(v,t.id),finishAtMs=effective+durationMs;
  const reason=rec?null:v.phase!=='running'?'match_ended':t.future?'future_feature':active?'research_busy':t.requires&&!unlocks.includes(t.requires)?'prerequisite_required':p.balance<t.gold?'insufficient_gold':finishAtMs>v.endsAtMs?'not_enough_time':null;
  return {...t,durationMs,status:rec?(rec.finishAtMs<=effective?'completed':'researching'):(reason?'locked':'available'),reason,finishAtMs:rec?.finishAtMs??finishAtMs,remainingMs:rec?Math.max(0,rec.finishAtMs-effective):durationMs,progress:rec?Math.min(1,Math.max(0,(effective-rec.startAtMs)/durationMs)):0};
 })};
}
export function startResearch(state,victory,economy,command,ctx){
 const {actorId,nowMs}=ctx,v0=restoreVictoryState(victory),v=checkedClock(v0,nowMs);validate(state,v);verifyPortEconomy(economy,v);
 const p=player(v,actorId),r=state.players.find(x=>x.id===actorId);
 need(exact(command,['techId','expectedRevision','expectedLedgerRevision','expectedGold','commandId'])&&byId(command.techId,v)&&int(command.expectedRevision,0,catalogFor(v).length)&&int(command.expectedLedgerRevision,0,Number.MAX_SAFE_INTEGER-2)&&int(command.expectedGold,1,1e6)&&typeof command.commandId==='string'&&/^[A-Za-z0-9_-]{8,64}$/.test(command.commandId),'research_invalid_command');
 const prior=r.records.find(q=>q.commandId===command.commandId);
 if(prior){need(prior.techId===command.techId&&prior.revision===command.expectedRevision+1&&prior.ledgerRevisionBefore===command.expectedLedgerRevision&&prior.gold===command.expectedGold,'research_command_conflict');return {state:copy(state),victory:v,economy:copy(economy),receipt:copy(prior),replayed:true};}
 const view=getResearchView(state,v,economy,{actorId,nowMs}),tech=view.techs.find(x=>x.id===command.techId);
 need(command.expectedRevision===r.revision&&command.expectedLedgerRevision===p.ledgerRevision&&command.expectedGold===tech.gold,'research_stale_quote');
 need(tech.status==='available',tech.reason??'research_already_started');
 const place=getPortContext(economy,v,{...ctx,actorId,nowMs});need(!place.readOnly&&['captain','inn','manor'].includes(place.place),'research_context_invalid');
 const nextV=applyVerifiedVictoryEvent(v,{kind:'wallet',seq:v.eventSeq+1,revision:p.ledgerRevision+1,balance:p.balance-tech.gold},{actorId,nowMs});
 const nextE=copy(economy);nextE.serviceTreasury+=tech.gold;nextE.lastNowMs=nowMs;verifyPortEconomy(nextE,nextV);
 const next=copy(state),nextP=next.players.find(x=>x.id===actorId);
 const receipt={techId:tech.id,revision:r.revision+1,startAtMs:nowMs,finishAtMs:tech.finishAtMs,gold:tech.gold,ledgerRevisionBefore:p.ledgerRevision,ledgerRevisionAfter:p.ledgerRevision+1,commandId:command.commandId};
 nextP.records.push(receipt);nextP.revision++;next.lastNowMs=nowMs;validate(next,nextV);
 return {state:next,victory:nextV,economy:nextE,receipt:copy(receipt),replayed:false};
}

export function researchWeatherModifiers(state,victory,{actorId,nowMs,effectAtMs=nowMs}){
 if(!state)return {navigationSkill:0,lookout:0};
 const v=checkedClock(restoreVictoryState(victory),nowMs);validate(state,v);player(v,actorId);need(int(effectAtMs,v.startedAtMs,nowMs),'research_effect_clock_invalid');const p=state.players.find(x=>x.id===actorId),done=new Set(p.records.filter(r=>r.finishAtMs<=Math.min(effectAtMs,v.endsAtMs)).map(r=>r.techId));
 return {navigationSkill:done.has('sail_mastery')?.45:done.has('sail_trim')?.20:0,lookout:done.has('route_mastery')?.60:done.has('charting')?.30:0};
}
