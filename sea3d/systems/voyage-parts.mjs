/** Fictional game operational fleet modifier; no real navigation or ship engineering model. */
import {fleetBattlePartModifiers} from './fleet-battle.mjs';
export function operationalVoyagePartModifiers(ships,partsById){
 if(!Array.isArray(ships)||!partsById||typeof partsById!=='object'||Object.keys(partsById).length!==ships.length)throw new TypeError('invalid component snapshot');
 const seen=new Set(),active=[];
 for(const ship of ships){
  if(!ship||typeof ship.id!=='string'||seen.has(ship.id)||!Number.isSafeInteger(ship.hullMilli)||ship.hullMilli<0||ship.hullMilli>100000||!Object.hasOwn(partsById,ship.id))throw new TypeError('invalid fleet component snapshot');
  seen.add(ship.id);const mod=fleetBattlePartModifiers(partsById[ship.id]);
  if(ship.hullMilli>0)active.push(mod);
 }
 if(!active.length)return {moveMultiplier:0,turnMultiplier:0,operationalShips:0};
 return {moveMultiplier:Math.min(...active.map(x=>x.moveMultiplier)),turnMultiplier:Math.round(active.reduce((n,x)=>n+x.turnMultiplier,0)/active.length*1e6)/1e6,operationalShips:active.length};
}

