/** Offline-only global campaign profile and read-only catalogue. No server/API/save claims. */
import {validateVictoryProfile,createVictoryMatch,applyVictoryLobbyAction} from './victory.mjs';
import {eligibleAtYear,getShipOffer} from './global-atlas.mjs';
export const GLOBAL_LOCAL_SCOPE='global_solo_v1';
export const GLOBAL_START_PORTS=Object.freeze([{id:'lisbon',label:'리스본 · 서유럽'},{id:'yeosu',label:'여수 · 조선'}]);
export const GLOBAL_SCENARIOS=Object.freeze([
 Object.freeze({id:'early_1480',label:'1480 시작 · 시대별 잠금',startYear:1480,yearGates:true}),
 Object.freeze({id:'late_1592',label:'1592 시작 · 시대별 잠금',startYear:1592,yearGates:true}),
 Object.freeze({id:'alternate_sandbox',label:'가상 시대 혼합 · 전체 세계',startYear:1480,yearGates:false})
]);
// The game clock is intentionally a local, openly accelerated clock, not server time.
export const GLOBAL_MOTION_CLOCK_RATE=90;
export async function prepareGlobalCampaign(atlas,{scenarioId='early_1480',startPortId='lisbon'}={}){
 const scenario=GLOBAL_SCENARIOS.find(s=>s.id===scenarioId);
 if(!scenario||!GLOBAL_START_PORTS.some(p=>p.id===startPortId))throw Error('invalid_global_campaign_selection');
 const summaries=atlas.listPorts({year:scenario.startYear,yearGates:scenario.yearGates});
 const allowed=new Set(summaries.map(x=>x.id));
 const regions=atlas.index().regions;
 const all=(await Promise.all(regions.map(r=>atlas.getRegion(r.id)))).flatMap(r=>r.ports);
 const ports=all.filter(x=>allowed.has(x.id)).map(x=>structuredClone(x.enginePort));
 const start=ports.find(x=>x.id===startPortId);if(!start||ports.length>128)throw Error('global_catalog_invalid');
 const profile={mode:'solo',capacity:1,catalogScope:GLOBAL_LOCAL_SCOPE,durationChoices:[7,30],worldStartDay:1,virtualDays:7300,discoveryMode:'per_player',initialBalance:1000,soloTargets:{wealth:3000,discovery:2,trade_profit:300,naval_power:40},discoveryIds:ports.filter(p=>p.id!==startPortId).map(p=>p.id),tradeItemIds:[...new Set(ports.flatMap(p=>p.goods.map(g=>g.id)))],ports:ports.map(p=>({id:p.id,power:p.power})),shipClasses:[{id:'caravel',power:10},{id:'panokseon',power:14},{id:'turtle_ship',power:15}]};
 if(!validateVictoryProfile(profile))throw Error('global_profile_invalid');
 return {scenario,startPortId,startAnchor:{...start.anchor},ports,profile,availableIds:[...allowed],atlas};
}
export function globalLocalLobby(campaign,actorId,nowMs=0){
 return applyVictoryLobbyAction(createVictoryMatch(campaign.profile,{matchId:'blue-horizon-global-local-v1',nowMs}),{type:'register'},{actorId,nowMs});
}
export function globalVoyagePlan(campaign,from,to){
 if(!campaign.availableIds.includes(from)||!campaign.availableIds.includes(to))return {ok:false,reason:'locked_port'};
 return campaign.atlas.planRoute(from,to,{year:campaign.scenario.startYear,yearGates:campaign.scenario.yearGates,allowedPortIds:campaign.availableIds});
}
/** First UI routes are adjacent verified ports, not the other team's full atlas search. */
export function globalAdjacentRoutes(campaign,from){
 if(!campaign||!campaign.availableIds.includes(from))return [];
 const allowed=new Set(campaign.availableIds),index=campaign.atlas.index(),byId=new Map(index.ports.map(p=>[p.id,p]));
 return campaign.atlas.routes().flatMap(r=>{
  const v=r.from===from?r.to:r.to===from?r.from:null;
  if(!v||!allowed.has(v))return [];
  if(campaign.scenario.yearGates&&r.scenarioMinYear!==undefined&&campaign.scenario.startYear<r.scenarioMinYear)return [];
  return [{id:r.id,to:v,name:byId.get(v).name.ko,region:byId.get(v).region,distanceKm:r.distanceKm}];
 }).sort((a,b)=>a.distanceKm-b.distanceKm||a.to.localeCompare(b.to));
}
export function globalShipPreview(campaign,shipCatalog,portId,elapsedYears=0){
 const port=campaign.atlas.index().ports.find(p=>p.id===portId);
 if(!port||!campaign.availableIds.includes(portId))return [];
 const year=campaign.scenario.startYear+Math.max(0,Math.floor(elapsedYears));
 return shipCatalog.ships.filter(s=>{
  const a=s.availability,regional=a.ports.includes(portId)||a.regions.includes(port.region);
  return regional&&(!campaign.scenario.yearGates||year>=a.minYear);
 }).map(s=>({id:s.id,name:s.name.ko,role:s.role,year:s.availability.minYear,priceCredits:s.balance.priceCredits,offer:getShipOffer(s,port,{year,yearGates:campaign.scenario.yearGates,research:[],permits:[]}),modelAssetStatus:'not-connected',research:[...s.availability.research],permit:s.availability.permit}));
}
