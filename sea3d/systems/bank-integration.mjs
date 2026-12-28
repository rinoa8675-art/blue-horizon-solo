import {applyVerifiedVictoryEvent} from './victory.mjs';
import {getPortContext,verifyPortEconomy} from './port-economy.mjs';
import {verifyNpcLootLedger} from './npc-loot.mjs';
export function executeBankAtPort(match,economy,loot,command,ctx){
 verifyPortEconomy(economy,match);verifyNpcLootLedger(loot,economy,match);
 const port=getPortContext(economy,match,ctx);if(!port.portId||!['inn','manor'].includes(port.place)||match.phase!=='running')throw Error('bank_docked_required');
 const before=match.players.find(p=>p.id===ctx.actorId),victory=applyVerifiedVictoryEvent(match,{kind:'bank',seq:match.eventSeq+1,command},{actorId:ctx.actorId,nowMs:ctx.nowMs});
 const after=victory.players.find(p=>p.id===ctx.actorId),next=structuredClone(economy);next.totalCoins+=after.balance-before.balance;verifyPortEconomy(next,victory);verifyNpcLootLedger(loot,next,victory);
 return {victory,economy:next};
}
