import {bankWalletDelta} from './bank.mjs';
import {restoreFleetBattleState,planFleetBattleSettlement} from './fleet-battle.mjs';
import {advanceVictory,applyVerifiedVictoryEvent,restoreVictoryState} from './victory.mjs';
import {verifyPortEconomy} from './port-economy.mjs';
// Local game only. Authoritative application code supplies actual battle and settlement receipt.
// UI may choose coins and goods, never configure the encounter/battle/result/reserve.
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/.test(x)&&!Object.hasOwn(Object.prototype,x)&&x!=='prototype';
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const need=(ok,code)=>{if(!ok)throw new NpcLootError(code)};
const clone=structuredClone,MAX_COINS=1e12,MAX_ENCOUNTERS=4096;
export class NpcLootError extends Error{constructor(code){super(code);this.name='NpcLootError';this.code=code;}}
const find=(s,battleId)=>s.encounters.find(e=>e.battleId===battleId);
const actor=(v,a)=>{const p=v.players.find(p=>p.id===a);need(p,'unknown_participant');return p;};
const roster=s=>s.ships.map(({id,team,initialHullMilli,initialSuppliesMilli,initialParts})=>({id,team,initialHullMilli,initialSuppliesMilli,initialParts:clone(initialParts)}));
const qtySum=goods=>goods.reduce((n,g)=>n+g.qty,0);
function validateLoot(s,v){
 need(exact(s,['version','matchId','baseCoins','baseItems','encounters'])&&s.version===1&&s.matchId===v.matchId&&int(s.baseCoins,0,MAX_COINS)&&plain(s.baseItems)&&Array.isArray(s.encounters)&&s.encounters.length<=MAX_ENCOUNTERS,'invalid_loot_state');
 need(new Set(s.encounters.map(e=>e.battleId)).size===s.encounters.length,'duplicate_encounter');
 for(const e of s.encounters){need(id(e.battleId)&&v.players.some(p=>p.id===e.actorId)&&int(e.seed,1,4294967295)&&Array.isArray(e.roster)&&e.roster.length>=4&&e.roster.length<=11&&int(e.initialCoins,0,1000)&&int(e.remainingCoins,0,e.initialCoins)&&Array.isArray(e.goods)&&e.goods.length<=64&&new Set(e.goods.map(g=>g.item)).size===e.goods.length&&e.goods.every(g=>v.profile.tradeItemIds.includes(g.item)&&int(g.initial,0,40)&&int(g.remaining,0,g.initial))&&['open','claimed','closed'].includes(e.state),'invalid_encounter');
  if(e.state==='open'||e.state==='closed')need(e.initialCoins===e.remainingCoins&&e.goods.every(g=>g.initial===g.remaining),'unclaimed_reserve_changed');
  if(e.state==='claimed')need(e.receipt&&e.receipt.coins===e.initialCoins-e.remainingCoins&&e.goods.every(g=>g.initial-g.remaining===(e.receipt.goods.find(x=>x.item===g.item)?.qty??0)),'invalid_claim_receipt');
 }
 return true;
}
export function verifyNpcLootLedger(state,port,victory){
 const v=restoreVictoryState(victory);validateLoot(state,v);verifyPortEconomy(port,v);
 const claimedCoins=state.encounters.reduce((n,e)=>n+e.initialCoins-e.remainingCoins,0);
 need(port.totalCoins===state.baseCoins+claimedCoins+v.players.reduce((n,p)=>n+bankWalletDelta(p.bank),0),'loot_coin_conservation');
 for(const item of v.profile.tradeItemIds){const moved=state.encounters.reduce((n,e)=>n+(e.goods.find(g=>g.item===item)?.initial??0)-(e.goods.find(g=>g.item===item)?.remaining??0),0);need((port.totalItems[item]??0)===(state.baseItems[item]??0)+moved,'loot_item_conservation');}
 return true;
}
export function createNpcLootState(port,victory){const v=restoreVictoryState(victory);verifyPortEconomy(port,v);return {version:1,matchId:v.matchId,baseCoins:port.totalCoins,baseItems:clone(port.totalItems),encounters:[]};}
function seeded(seed){let x=seed>>>0;return n=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)%n;};}
/** Trusted encounter creation only, called once for the real tick-zero battle. */
export function registerNpcLootEncounter(state,port,victory,battle,{actorId}){
 const v=restoreVictoryState(victory);verifyNpcLootLedger(state,port,v);actor(v,actorId);const b=restoreFleetBattleState(battle);
 need(v.profile.mode==='solo'&&v.phase==='running'&&b.phase==='running'&&b.tick===0&&b.commandSeq===0&&b.encounterKind==='npc'&&port.players[actorId]?.mode==='sea','npc_open_encounter_required');
 need(!find(state,b.battleId)&&state.encounters.length<MAX_ENCOUNTERS,'encounter_already_registered');
 const random=seeded(b.seed^0x9e3779b9),live=b.ships.filter(x=>x.team==='enemy'&&x.initialHullMilli>0).length;
 const initialCoins=live*(30+random(40));const goods=v.profile.tradeItemIds.map(item=>{const q=Math.min(40,live*(1+random(3)));return {item,initial:q,remaining:q};});
 const s=clone(state);s.encounters.push({battleId:b.battleId,actorId,seed:b.seed,roster:roster(b),initialCoins,remainingCoins:initialCoins,goods,state:'open',receipt:null});
 verifyNpcLootLedger(s,port,v);return s;
}
function certified(state,port,v,battle,ctx){
 verifyNpcLootLedger(state,port,v);const b=restoreFleetBattleState(battle),e=find(state,b.battleId);actor(v,ctx.actorId);
 need(v.profile.mode==='solo'&&e?.actorId===ctx.actorId&&b.seed===e.seed&&JSON.stringify(roster(b))===JSON.stringify(e.roster)&&b.phase==='ended'&&b.encounterKind==='npc','settled_npc_encounter_required');
 need(ctx.settledBattleIds.includes(b.battleId),'battle_not_settled');
 // Voyage resource snapshot must already match the actual final result. No rewards before damage settlement.
 const merged=planFleetBattleSettlement(b,ctx.voyageFleet,{...ctx.settlementClock,appliedBattleIds:ctx.settledBattleIds,partsById:ctx.partsById});
 need(merged.fleet.every((x,i)=>x.hullMilli===ctx.voyageFleet[i].hullMilli&&x.suppliesMilli===ctx.voyageFleet[i].suppliesMilli)&&merged.fleet.every(x=>ctx.partsById?.[x.id]?.sailMilli===merged.partsById[x.id].sailMilli&&ctx.partsById?.[x.id]?.steeringMilli===merged.partsById[x.id].steeringMilli),'battle_damage_not_settled');
 return {b,e};
}
export function quoteNpcLoot(state,port,victory,battle,ctx){
 const v=advanceVictory(victory,ctx.nowMs);const {b,e}=certified(state,port,v,battle,ctx),p=actor(v,ctx.actorId);
 need(v.phase==='running'&&port.players[ctx.actorId]?.mode==='sea','looting_unavailable');
 return {battleId:b.battleId,outcome:b.result.outcome,eligible:b.result.outcome==='victory'&&e.state==='open',coins:e.state==='open'&&b.result.outcome==='victory'?e.remainingCoins:0,goods:e.state==='open'&&b.result.outcome==='victory'?e.goods.filter(g=>g.remaining>0).map(g=>({item:g.item,qty:g.remaining})):[],freeCargo:port.cargoCapacity-qtySum(p.lots),ledgerRevision:p.ledgerRevision,shipCandidates:[],shipCaptureStatus:'surrender_not_supported',receipt:clone(e.receipt)};
}
/** Commit chosen amounts, even zero for abandon. All changes published together (save atomically). */
export function commitNpcLoot(state,port,victory,battle,selection,ctx){
 const v=advanceVictory(victory,ctx.nowMs),{b,e}=certified(state,port,v,battle,ctx),p=actor(v,ctx.actorId);
 need(exact(selection,['battleId','coins','goods','expectedLedgerRevision'])&&selection.battleId===b.battleId&&int(selection.coins,0,e.initialCoins)&&int(selection.expectedLedgerRevision,0,Number.MAX_SAFE_INTEGER)&&Array.isArray(selection.goods)&&selection.goods.length<=64&&selection.goods.every(g=>exact(g,['item','qty'])&&e.goods.some(x=>x.item===g.item)&&int(g.qty,1,e.goods.find(x=>x.item===g.item).initial))&&new Set(selection.goods.map(g=>g.item)).size===selection.goods.length,'invalid_loot_selection');
 const canonical={...selection,goods:clone(selection.goods).sort((a,b)=>a.item.localeCompare(b.item))};
 if(e.state==='claimed'){need(JSON.stringify(e.receipt.selection)===JSON.stringify(canonical),'loot_already_claimed');return {state,port,victory:v,result:clone(e.receipt),replayed:true};}
 need(v.phase==='running'&&port.players[ctx.actorId]?.mode==='sea'&&e.state==='open','looting_unavailable');
 need(b.result.outcome==='victory','non_victory_no_loot');need(selection.expectedLedgerRevision===p.ledgerRevision,'stale_loot_quote');
 need(qtySum(p.lots)+qtySum(selection.goods)<=port.cargoCapacity,'cargo_full');
 const s=clone(state),nextPort=clone(port),ent=find(s,b.battleId);
 ent.remainingCoins-=selection.coins;for(const g of selection.goods)ent.goods.find(x=>x.item===g.item).remaining-=g.qty;
 let nextV=v;
 if(selection.coins||selection.goods.length){nextV=applyVerifiedVictoryEvent(v,{seq:v.eventSeq+1,kind:'npc_loot',revision:p.ledgerRevision+1,coins:selection.coins,goods:clone(selection.goods)},{actorId:ctx.actorId,nowMs:v.lastNowMs});nextPort.totalCoins+=selection.coins;for(const g of selection.goods)nextPort.totalItems[g.item]=(nextPort.totalItems[g.item]??0)+g.qty;}
 ent.state='claimed';ent.receipt={battleId:b.battleId,coins:selection.coins,goods:clone(canonical.goods),selection:canonical,shipCandidates:[]};
 verifyNpcLootLedger(s,nextPort,nextV);return {state:s,port:nextPort,victory:nextV,result:clone(ent.receipt),replayed:false};
}
export function closeNpcLootEncounter(state,port,victory,battle,ctx){
 const v=advanceVictory(victory,ctx.nowMs),{b,e}=certified(state,port,v,battle,ctx);if(e.state==='closed')return state;
 need(e.state==='open'&&b.result.outcome!=='victory','non_victory_closure_required');const s=clone(state);find(s,b.battleId).state='closed';verifyNpcLootLedger(s,port,v);return s;
}
