import {bankDay,validateBank,bankNetWorth,applyBankChoice} from './bank.mjs';
/**
 * Blue Horizon victory rules, LOCAL SIMULATION candidate.
 * No network/API, identity, anti-cheat, storage or authentication implementation.
 * Only the trusted game reducer (or future production server adapter) may pass
 * participants, UTC clock and already committed ledger/arrival/fleet events.
 */
export const VICTORY_VERSION=1, VICTORY_DAY_MS=86400000, MAX_VICTORY_PLAYERS=8;
export const VICTORY_GOALS=Object.freeze({
 wealth:{label:'재산',meaning:'가상 순자산 (지갑 + 예금 − 채무)',unit:'금화'},
 discovery:{label:'발견',meaning:'참가자별 최초 고유 장소 방문',unit:'개'},
 trade_profit:{label:'교역 수익',meaning:'실제 순매도 대금 − FIFO 매입 원가',unit:'금화'},
 naval_power:{label:'해상 세력',meaning:'보유 운용 선박 전력 + 현재 지배 항구 전력',unit:'점'}
});
export const DISCOVERY_MODES=Object.freeze({PER_PLAYER:"per_player",WORLD_FIRST:"world_first"});
const discoveryMode=p=>p.discoveryMode??DISCOVERY_MODES.PER_PLAYER;
const GOALS=Object.keys(VICTORY_GOALS),MAX_MONEY=1e12,MAX_QTY=1e6,MAX_LOTS=512,MAX_SHIPS=24,MAX_TIME=253402300799999;
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const own=(v,ks)=>plain(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const id=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const clone=v=>structuredClone(v);
const need=(ok,code='invalid_victory_input')=>{if(!ok)throw new VictoryError(code);};
export class VictoryError extends Error{constructor(code){super(code);this.name='VictoryError';this.code=code;}}
const uniqueIds=(v,max,min=0)=>Array.isArray(v)&&v.length>=min&&v.length<=max&&v.every(id)&&new Set(v).size===v.length;
const powerList=(v,max,min,powerMin)=>Array.isArray(v)&&v.length>=min&&v.length<=max&&v.every(x=>own(x,['id','power'])&&id(x.id)&&int(x.power,powerMin,1e6))&&new Set(v.map(x=>x.id)).size===v.length;
const sum=(list,fn)=>list.reduce((n,x)=>n+fn(x),0);
export function validateVictoryProfile(p){
 const profileKeys=['mode','capacity','durationChoices','worldStartDay','virtualDays','initialBalance','discoveryIds','tradeItemIds','ports','shipClasses'];
 if(!plain(p))return false;
 if(p.mode==='solo'||Object.hasOwn(p,'soloTargets'))profileKeys.push('soloTargets');
 if(Object.hasOwn(p,'catalogScope')){if(p.mode!=='solo'||p.catalogScope!=='global_solo_v1')return false;profileKeys.push('catalogScope');}
 if(!own(p,profileKeys)&&!own(p,[...profileKeys,'discoveryMode']))return false;
 if(Object.hasOwn(p,'discoveryMode')&&!Object.values(DISCOVERY_MODES).includes(p.discoveryMode))return false;
 if(!['solo','competition'].includes(p.mode)||(p.mode==='solo'?p.capacity!==1:!int(p.capacity,2,MAX_VICTORY_PLAYERS)))return false;
 if(!Array.isArray(p.durationChoices)||p.durationChoices.length<1||p.durationChoices.length>2||new Set(p.durationChoices).size!==p.durationChoices.length||p.durationChoices.some(d=>![7,30].includes(d))||!int(p.worldStartDay,-3652500,3652500)||!int(p.virtualDays,1,36525))return false;
 if(!int(p.initialBalance,0,MAX_MONEY)||!uniqueIds(p.discoveryIds,512,1)||!uniqueIds(p.tradeItemIds,64,1)||!powerList(p.ports,p.catalogScope==='global_solo_v1'?128:64,1,0)||!powerList(p.shipClasses,32,1,1))return false;
 if(p.mode==='competition'&&!Object.hasOwn(p,'soloTargets'))return true;
 if(!own(p.soloTargets,GOALS)||!int(p.soloTargets.wealth,p.initialBalance+1,MAX_MONEY)||!int(p.soloTargets.discovery,1,p.discoveryIds.length)||!int(p.soloTargets.trade_profit,1,MAX_MONEY))return false;
 return int(p.soloTargets.naval_power,1,MAX_SHIPS*Math.max(...p.shipClasses.map(c=>c.power))+sum(p.ports,x=>x.power));
}
function checkedClock(nowMs){need(int(nowMs,0,MAX_TIME-30*VICTORY_DAY_MS),'invalid_clock');return nowMs;}
function newPlayer(state,idValue){return {id:idValue,voteGoal:null,voteDuration:null,ready:false,balance:state.profile.initialBalance,ledgerRevision:0,tradeProfit:0,lots:[],fleet:[],fleetRevision:0};}
const actor=(s,actorId)=>{need(id(actorId),'invalid_participant');const p=s.players.find(x=>x.id===actorId);need(p,'participant_required');return p;};
const memberIds=s=>s.players.map(p=>p.id);
export function createVictoryMatch(profile,{matchId,nowMs}){
 need(validateVictoryProfile(profile),'invalid_victory_profile');need(id(matchId),'invalid_match_id');checkedClock(nowMs);
 return {version:VICTORY_VERSION,matchId,phase:'lobby',profile:{...clone(profile),discoveryMode:discoveryMode(profile)},createdAtMs:nowMs,lastNowMs:nowMs,startedAtMs:null,endsAtMs:null,goal:null,durationDays:null,players:[],discoveries:[],portControl:[],eventSeq:0,result:null};
}
function validPlayer(p,s){
 const prof=s.profile;
 if(!own(p,['id','voteGoal','voteDuration','ready','balance','ledgerRevision','tradeProfit','lots','fleet','fleetRevision',...(Object.hasOwn(p,'bank')?['bank']:[])])||!id(p.id)||typeof p.ready!=='boolean'||!(p.voteGoal===null||GOALS.includes(p.voteGoal))||!(p.voteDuration===null||prof.durationChoices.includes(p.voteDuration))||(p.ready&&(p.voteGoal===null||p.voteDuration===null))||!int(p.balance,0,MAX_MONEY)||!int(p.ledgerRevision,0,Number.MAX_SAFE_INTEGER-1)||!int(p.tradeProfit,-MAX_MONEY,MAX_MONEY)||!int(p.fleetRevision,0,Number.MAX_SAFE_INTEGER-1))return false;
 if(!Array.isArray(p.lots)||p.lots.length>MAX_LOTS||p.lots.some(x=>(!own(x,['item','qty','cost'])&&!(own(x,['item','qty','cost','source'])&&x.source==='loot'&&x.cost===0))||!prof.tradeItemIds.includes(x.item)||!int(x.qty,1,MAX_QTY)||!int(x.cost,0,MAX_MONEY)))return false;
 if(Object.hasOwn(p,'bank')&&(prof.mode!=='solo'||s.phase==='lobby'||!validateBank(p.bank,bankDay(s),prof.virtualDays)))return false; return validFleet(p.fleet,prof);
}
function validFleet(ships,prof){
 return Array.isArray(ships)&&ships.length<=MAX_SHIPS&&ships.every(x=>own(x,['shipId','classId','hullBps','active'])&&id(x.shipId)&&prof.shipClasses.some(c=>c.id===x.classId)&&int(x.hullBps,0,10000)&&typeof x.active==='boolean'&&(!x.active||x.hullBps>0))&&new Set(ships.map(x=>x.shipId)).size===ships.length;
}
function validateState(s){
 if(!own(s,['version','matchId','phase','profile','createdAtMs','lastNowMs','startedAtMs','endsAtMs','goal','durationDays','players','discoveries','portControl','eventSeq','result'])||s.version!==VICTORY_VERSION||!id(s.matchId)||!['lobby','running','finished'].includes(s.phase)||!validateVictoryProfile(s.profile)||!int(s.createdAtMs,0,MAX_TIME)||!int(s.lastNowMs,s.createdAtMs,MAX_TIME)||!int(s.eventSeq,0,Number.MAX_SAFE_INTEGER-1)||!Array.isArray(s.players)||s.players.length>s.profile.capacity||s.players.some(p=>!validPlayer(p,s))||new Set(memberIds(s)).size!==s.players.length)return false;
 const members=memberIds(s),ships=s.players.flatMap(p=>p.fleet.map(x=>x.shipId));
 if(new Set(ships).size!==ships.length)return false;
 const worldFirst=discoveryMode(s.profile)===DISCOVERY_MODES.WORLD_FIRST;
 const discoveryKey=x=>worldFirst?x.placeId:x.participantId+'|'+x.placeId;
 if(!Array.isArray(s.discoveries)||s.discoveries.length>s.profile.discoveryIds.length*(worldFirst?1:s.profile.capacity)||s.discoveries.some(x=>!own(x,['placeId','participantId','eventSeq'])||!s.profile.discoveryIds.includes(x.placeId)||!members.includes(x.participantId)||!int(x.eventSeq,1,s.eventSeq))||new Set(s.discoveries.map(discoveryKey)).size!==s.discoveries.length||new Set(s.discoveries.map(x=>x.eventSeq)).size!==s.discoveries.length)return false;
 if(!Array.isArray(s.portControl)||s.portControl.length>s.profile.ports.length||s.portControl.some(x=>!own(x,['portId','participantId'])||!s.profile.ports.some(p=>p.id===x.portId)||!members.includes(x.participantId))||new Set(s.portControl.map(x=>x.portId)).size!==s.portControl.length)return false;
 if(s.phase==='lobby')return s.startedAtMs===null&&s.endsAtMs===null&&s.goal===null&&s.durationDays===null&&s.result===null&&s.eventSeq===0&&s.discoveries.length===0&&s.portControl.length===0&&s.players.every(p=>p.balance===s.profile.initialBalance&&p.ledgerRevision===0&&p.tradeProfit===0&&p.lots.length===0&&p.fleet.length===0&&p.fleetRevision===0);
 if(!GOALS.includes(s.goal)||!s.profile.durationChoices.includes(s.durationDays)||!int(s.startedAtMs,s.createdAtMs,s.lastNowMs)||s.endsAtMs!==s.startedAtMs+s.durationDays*VICTORY_DAY_MS||s.players.length!==s.profile.capacity||!s.players.every(p=>p.ready))return false;
 if(s.phase==='running')return s.result===null&&s.lastNowMs<s.endsAtMs;
 if(s.lastNowMs<s.endsAtMs)return false;
 return JSON.stringify(s.result)===JSON.stringify(finalResult(s));
}
/** Structural restore only. A browser user can still alter local saves. */
export function restoreVictoryState(value){
 let s=value;
 if(typeof value==='string'){need(value.length<=2*1024*1024,'save_limit');try{s=JSON.parse(value)}catch{throw new VictoryError('invalid_save');}}
 need(validateState(s),'invalid_save');return clone(s);
}
function snapshotClock(s,nowMs){
 const elapsed=s.startedAtMs===null?0:Math.min(s.endsAtMs-s.startedAtMs,Math.max(0,nowMs-s.startedAtMs));
 const days=s.startedAtMs===null?0:Math.floor(elapsed*s.profile.virtualDays/(s.endsAtMs-s.startedAtMs));
 return {serverNowMs:nowMs,startAtMs:s.startedAtMs,endAtMs:s.endsAtMs,durationDays:s.durationDays,worldDay:s.profile.worldStartDay+days,virtualElapsedDays:days,virtualDays:s.profile.virtualDays,remainingMs:s.endsAtMs===null?null:Math.max(0,s.endsAtMs-nowMs)};
}
function score(s,p,goal){
 if(goal==='wealth')return bankNetWorth(p,s);
 if(goal==='discovery')return s.discoveries.filter(x=>x.participantId===p.id).length;
 if(goal==='trade_profit')return p.tradeProfit;
 if(goal==='naval_power'){
  const fleet=sum(p.fleet,x=>x.active?Math.floor(s.profile.shipClasses.find(c=>c.id===x.classId).power*x.hullBps/10000):0);
  const ports=sum(s.portControl.filter(x=>x.participantId===p.id),x=>s.profile.ports.find(z=>z.id===x.portId).power);
  return fleet+ports;
 }
 throw new VictoryError('invalid_goal');
}
function ranking(s){
 if(!s.goal)return [];
 const sorted=s.players.map(p=>({participantId:p.id,score:score(s,p,s.goal)})).sort((a,b)=>b.score-a.score||a.participantId.localeCompare(b.participantId));
 return sorted.map((x,i)=>({...x,rank:sorted.findIndex(y=>y.score===x.score)+1}));
}
function finalResult(s){
 const standings=ranking(s),target=s.profile.mode==='solo'?s.profile.soloTargets[s.goal]:null;
 const winners=s.profile.mode==='solo'?(standings[0].score>=target?[standings[0].participantId]:[]):standings.filter(x=>x.rank===1).map(x=>x.participantId);
 return {goal:s.goal,finishedAtMs:s.endsAtMs,standings,target,winners,tie:winners.length>1,mode:s.profile.mode};
}
/** Explicit authoritative time input. Never pass an iframe/client timestamp in multiplayer. */
export function advanceVictory(state,nowMs){
 checkedClock(nowMs);const s=restoreVictoryState(state),now=Math.max(s.lastNowMs,nowMs);s.lastNowMs=now;
 if(s.phase==='running'&&now>=s.endsAtMs){s.phase='finished';s.result=finalResult(s);}
 return s;
}
function startIfReady(s,nowMs){
 if(s.phase!=='lobby'||s.players.length!==s.profile.capacity||!s.players.every(p=>p.ready&&p.voteGoal&&p.voteDuration!==null))return;
 const chosen=(options,key)=>options.reduce((a,b)=>s.players.filter(p=>p[key]===b).length>s.players.filter(p=>p[key]===a).length?b:a,options[0]);
 s.goal=chosen(GOALS,'voteGoal');s.durationDays=chosen(s.profile.durationChoices,'voteDuration');s.startedAtMs=nowMs;s.endsAtMs=nowMs+s.durationDays*VICTORY_DAY_MS;s.phase='running';
}
/** Lobby actions only. actor/clock must be supplied by authoritative adapter, not user fields. */
export function applyVictoryLobbyAction(state,action,{actorId,nowMs}){
 const s=advanceVictory(state,nowMs),now=s.lastNowMs;need(id(actorId),'invalid_participant');need(plain(action)&&typeof action.type==='string','invalid_lobby_action');
 if(action.type==='register'){
  need(own(action,['type']),'invalid_lobby_action');
  if(s.players.some(p=>p.id===actorId))return s; // reconnect same participant
  need(s.phase==='lobby'&&s.players.length<s.profile.capacity,'lobby_not_joinable');s.players.push(newPlayer(s,actorId));return s;
 }
 need(s.phase==='lobby','lobby_frozen');const p=actor(s,actorId);
 if(action.type==='vote'){need(own(action,['type','goal','durationDays'])&&GOALS.includes(action.goal)&&s.profile.durationChoices.includes(action.durationDays),'invalid_vote');p.voteGoal=action.goal;p.voteDuration=action.durationDays;p.ready=false;}
 else if(action.type==='ready'){need(own(action,['type','ready'])&&typeof action.ready==='boolean'&&(!action.ready||(p.voteGoal!==null&&p.voteDuration!==null)),'invalid_ready');p.ready=action.ready;startIfReady(s,now);}
 else if(action.type==='leave'){need(own(action,['type']),'invalid_lobby_action');s.players=s.players.filter(x=>x.id!==actorId);}
 else throw new VictoryError('invalid_lobby_action');
 return s;
}
/** FIFO sale split. Loot revenue increases wealth but is never trade profit. */
export function quoteVictoryFifoSale(lots,item,qty,amount){
 need(Array.isArray(lots)&&int(qty,1,MAX_QTY)&&int(amount,0,MAX_MONEY),'invalid_fifo_sale');
 const next=clone(lots);let remaining=qty,basis=0,lootProceeds=0,sold=0;
 for(const lot of next){if(lot.item!==item||!remaining)continue;
  const take=Math.min(remaining,lot.qty),cost=take===lot.qty?lot.cost:Number(BigInt(lot.cost)*BigInt(take)/BigInt(lot.qty));
  const revenue=Number(BigInt(amount)*BigInt(sold+take)/BigInt(qty)-BigInt(amount)*BigInt(sold)/BigInt(qty));
  if(lot.source==='loot')lootProceeds+=revenue;else basis+=cost;
  lot.qty-=take;lot.cost-=cost;remaining-=take;sold+=take;
 }
 need(!remaining&&int(basis,0,MAX_MONEY),'insufficient_tracked_trade_basis');
 return {lots:next.filter(x=>x.qty>0),basis,lootProceeds,profit:amount-basis-lootProceeds};
}
function updateTrade(s,p,e,buy){
 need(own(e,['seq','kind','revision','portId','item','qty','netAmount','balanceAfter'])&&s.profile.ports.some(x=>x.id===e.portId)&&s.profile.tradeItemIds.includes(e.item)&&int(e.qty,1,MAX_QTY)&&int(e.netAmount,buy?1:0,MAX_MONEY)&&int(e.balanceAfter,0,MAX_MONEY)&&int(e.revision,p.ledgerRevision+1,Number.MAX_SAFE_INTEGER-1),'invalid_settled_trade');
 need(e.balanceAfter===(buy?p.balance-e.netAmount:p.balance+e.netAmount),'ledger_balance_mismatch');
 if(buy){need(p.lots.length<MAX_LOTS,'trade_lot_limit');p.lots.push({item:e.item,qty:e.qty,cost:e.netAmount});}
 else{const sale=quoteVictoryFifoSale(p.lots,e.item,e.qty,e.netAmount);p.lots=sale.lots;const profit=p.tradeProfit+sale.profit;need(int(profit,-MAX_MONEY,MAX_MONEY),'trade_profit_limit');p.tradeProfit=profit;}
 p.balance=e.balanceAfter;p.ledgerRevision=e.revision;
}
/** Trusted simulation event integration. Not a public API or safe browser input boundary.
 * No arbitrary score increment. A caller must prove the game operation committed.
 */
export function applyVerifiedVictoryEvent(state,event,{actorId,nowMs}){
 const s=advanceVictory(state,nowMs);need(s.phase==='running','match_not_running');const p=actor(s,actorId);
 need(plain(event)&&typeof event.kind==='string'&&s.eventSeq<Number.MAX_SAFE_INTEGER-1&&int(event.seq,s.eventSeq+1,s.eventSeq+1),'event_sequence_conflict');
 if(event.kind==='bank'){need(s.profile.mode==='solo'&&own(event,['seq','kind','command']),'bank_event_invalid');const r=applyBankChoice(p,s,event.command);p.bank=r.bank;p.balance=r.balance;p.ledgerRevision++;}else if(event.kind==='wallet'){
  need(own(event,['seq','kind','revision','balance'])&&int(event.revision,p.ledgerRevision+1,Number.MAX_SAFE_INTEGER-1)&&int(event.balance,0,MAX_MONEY),'invalid_wallet_snapshot');
  p.balance=event.balance;p.ledgerRevision=event.revision;
 }else if(event.kind==='npc_loot'){
  need(own(event,['seq','kind','revision','coins','goods'])&&event.revision===p.ledgerRevision+1&&int(event.coins,0,MAX_MONEY)&&Array.isArray(event.goods)&&event.goods.length<=64&&event.goods.every(g=>own(g,['item','qty'])&&s.profile.tradeItemIds.includes(g.item)&&int(g.qty,1,MAX_QTY))&&new Set(event.goods.map(g=>g.item)).size===event.goods.length&&event.coins+event.goods.length>0&&int(p.balance+event.coins,0,MAX_MONEY)&&p.lots.length+event.goods.length<=MAX_LOTS,'invalid_npc_loot_event');
  p.balance+=event.coins;p.ledgerRevision=event.revision;for(const g of event.goods)p.lots.push({item:g.item,qty:g.qty,cost:0,source:'loot'});
 }else if(event.kind==='trade_buy'||event.kind==='trade_sell')updateTrade(s,p,event,event.kind==='trade_buy');
 else if(event.kind==='discover'){
  need(own(event,['seq','kind','placeId'])&&s.profile.discoveryIds.includes(event.placeId),'invalid_discovery');
  const worldFirst=discoveryMode(s.profile)===DISCOVERY_MODES.WORLD_FIRST;
  if(!s.discoveries.some(x=>x.placeId===event.placeId&&(worldFirst||x.participantId===p.id)))s.discoveries.push({placeId:event.placeId,participantId:p.id,eventSeq:event.seq});
 }else if(event.kind==='fleet'){
  need(own(event,['seq','kind','revision','ships'])&&int(event.revision,p.fleetRevision+1,Number.MAX_SAFE_INTEGER-1)&&validFleet(event.ships,s.profile),'invalid_fleet_snapshot');
  const others=new Set(s.players.filter(x=>x.id!==p.id).flatMap(x=>x.fleet.map(ship=>ship.shipId)));
  need(!event.ships.some(ship=>others.has(ship.shipId)),'duplicate_ship_owner');p.fleet=clone(event.ships);p.fleetRevision=event.revision;
 }else if(event.kind==='port_control'){
  need(own(event,['seq','kind','portId','controlled'])&&s.profile.ports.some(x=>x.id===event.portId)&&typeof event.controlled==='boolean','invalid_port_control');
  const existing=s.portControl.find(x=>x.portId===event.portId);
  if(event.controlled){s.portControl=s.portControl.filter(x=>x.portId!==event.portId);s.portControl.push({portId:event.portId,participantId:p.id});}
  else if(existing?.participantId===p.id)s.portControl=s.portControl.filter(x=>x.portId!==event.portId);
  else need(false,'port_control_not_owned');
 }else throw new VictoryError('unsupported_verified_event');
 s.eventSeq=event.seq;return s;
}
/** User view has only opaque participants, selected objective and standings. */
export function getVictoryView(state,{actorId,nowMs}){
 const s=advanceVictory(state,nowMs),p=actor(s,actorId),goal=s.goal;
 const metrics=Object.fromEntries(GOALS.map(g=>[g,score(s,p,g)]));
 const selected=goal?metrics[goal]:null,target=s.profile.mode==='solo'&&goal?s.profile.soloTargets[goal]:null;
 return {matchId:s.matchId,phase:s.phase,mode:s.profile.mode,capacity:s.profile.capacity,discoveryMode:discoveryMode(s.profile),participantId:p.id,clock:snapshotClock(s,s.lastNowMs),goals:GOALS.map(g=>({id:g,...VICTORY_GOALS[g],...(g==='discovery'&&discoveryMode(s.profile)===DISCOVERY_MODES.WORLD_FIRST?{label:'개척자',meaning:'월드 최초 고유 장소 발견 독점'}:{}),...(s.profile.mode==='solo'?{target:s.profile.soloTargets[g]}:{})})),goal,availableDurationDays:[...s.profile.durationChoices],players:s.players.map(x=>({id:x.id,voteGoal:x.voteGoal,voteDuration:x.voteDuration,ready:x.ready})),standings:ranking(s),metrics,selectedScore:selected,target,goalReached:target===null?null:selected>=target,won:s.phase==='finished'?s.result.winners.includes(p.id):null,result:s.result?clone(s.result):null};
}
