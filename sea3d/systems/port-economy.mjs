/**
 * Blue Horizon: fictional local-game port economy and place-dependent menus.
 * Real geographic inspiration only; offshore marks/prices are game abstractions.
 * Not actual navigation/investment, no external API, real money or live multiplayer.
 * Caller is the trusted local game reducer, NOT an arbitrary UI input boundary.
 */
import {greatCircleDistanceKm,normalizePosition,assessAnchorage} from './navigation.mjs';
import {advanceVictory,applyVerifiedVictoryEvent,restoreVictoryState,quoteVictoryFifoSale} from './victory.mjs';
import {serializeWeatherSnapshot,restoreWeatherSnapshot} from './weather.mjs';
export const PORT_ECONOMY_VERSION=1;
export const PORT_NOTICE='Fictional markets and offshore game marks inspired by historic ports. Natural Earth 1:110m is approximate and not a navigation chart. All money is game-only.';
const goods=(id,price,stock,minPrice,maxPrice,priceStep=1)=>Object.freeze({id,price,stock,minPrice,maxPrice,priceStep});
const port=(x)=>Object.freeze({...x,anchor:Object.freeze(x.anchor),services:Object.freeze(x.services),goods:Object.freeze(x.goods)});
export const DEFAULT_PORT_CATALOG=Object.freeze([
 port({id:'lisbon',name:'리스본',regionId:'lisbon-coast',anchor:{latitude:38.65,longitude:-9.65},arrivalRadiusKm:8,power:10,treasury:16000,services:{rest:15,reupplyUnit:2,repairUnit:4},goods:[goods('spice',18,100,12,36),goods('cloth',68,24,50,96),goods('salt',22,60,14,42)]}),
 port({id:'setubal',name:'세투발',regionId:'setubal-coast',anchor:{latitude:38.30,longitude:-9.38},arrivalRadiusKm:8,power:10,treasury:18000,services:{rest:12,reupplyUnit:2,repairUnit:3},goods:[goods('spice',92,22,65,120),goods('cloth',13,100,8,30),goods('salt',9,100,5,17)]})
]);
export const PORT_PROFILE_FIELDS=Object.freeze({ports:Object.freeze(DEFAULT_PORT_CATALOG.map(p=>Object.freeze({id:p.id,power:p.power}))),tradeItemIds:Object.freeze(['spice','cloth','salt']),discoveryIds:Object.freeze(['setubal'])});
export const OPTIONAL_LAGOS_GAME_ANCHOR=Object.freeze({id:'lagos',name:'라고스',anchor:Object.freeze({latitude:37,longitude:-9.02})});
const MAX_COIN=1e12,MAX_QTY=1e6,MAX_SEQ=Number.MAX_SAFE_INTEGER-1,MAX_RECEIPTS=32,MAX_PRICE=1e6,MAX_STOCK=100000,MAX_STEP_KM=25,MAX_GAME_SPEED_KM_S=2.0;
const plain=o=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&[Object.prototype,null].includes(Object.getPrototypeOf(o));
const exact=(o,keys,optional=[])=>plain(o)&&keys.every(k=>Object.hasOwn(o,k))&&Object.keys(o).every(k=>keys.includes(k)||optional.includes(k));
const int=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const num=(v,a,b)=>typeof v==='number'&&Number.isFinite(v)&&v>=a&&v<=b;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/.test(x)&&!Object.hasOwn(Object.prototype,x)&&x!=='prototype';
const has=(o,k)=>Object.hasOwn(o,k),get=(o,k)=>id(k)&&has(o,k)?o[k]:null,copy=structuredClone;
export class PortEconomyError extends Error{constructor(code,status=400){super(code);this.name='PortEconomyError';this.code=code;this.status=status;}}
const need=(ok,code='invalid_input',status=400)=>{if(!ok)throw new PortEconomyError(code,status);};
const sum=(xs,fn)=>xs.reduce((a,b)=>a+fn(b),0);
const safeMoney=(x)=>{need(int(x,0,MAX_COIN),'coin_bounds',409);return x;};
function position(p){need(plain(p)&&num(p.latitude,-90,90)&&num(p.longitude,-180,180),'invalid_position');return normalizePosition(p);}
function requireIndex(ix){need(ix&&typeof ix.classify==='function'&&typeof ix.checkRoute==='function'&&typeof ix.nearestCoastKm==='function','land_map_unavailable',503);}
function participant(v,a){const p=v.players.find(x=>x.id===a);need(id(a)&&p,'participant_required',403);return p;}
function economyPlayer(s,a){const p=get(s.players,a);need(p,'participant_required',403);return p;}
const catalogPort=(s,p)=>{const x=get(s.ports,p);need(x,'unknown_port',404);return x;};
const marketItem=(p,i)=>{const x=get(p.goods,i);need(x,'unknown_item',404);return x;};
function checkClock(s,v,t){need(int(t,Math.max(s.lastNowMs,v.lastNowMs),253402300799999-30*86400000),'clock_rollback',409);return t;}
function profileCovers(v,ports){need(ports.every(p=>v.profile.ports.some(x=>x.id===p.id&&x.power===p.power)&&p.goods.every(g=>v.profile.tradeItemIds.includes(g.id))),'victory_profile_missing_port_or_item',409);}
function checkCatalog(ports,ix,maxPorts=32){
 requireIndex(ix);need(Array.isArray(ports)&&ports.length>=2&&ports.length<=maxPorts&&new Set(ports.map(p=>p?.id)).size===ports.length,'invalid_catalog');
 const out={};for(const x of ports){
  need(exact(x,['id','name','regionId','anchor','arrivalRadiusKm','power','treasury','services','goods'])&&id(x.id)&&typeof x.name==='string'&&x.name.length>0&&x.name.length<=48&&id(x.regionId)&&num(x.arrivalRadiusKm,1,25)&&int(x.power,0,1e6)&&int(x.treasury,0,MAX_COIN),'invalid_port');
  const anchor=position(x.anchor);const assessed=assessAnchorage(ix,anchor,{nearCoastKm:25});need(assessed.status==='near_coast'&&ix.classify(anchor)==='water','invalid_game_anchor',409);
  const svc=x.services;need(exact(svc,['rest','reupplyUnit','repairUnit'])&&Object.values(svc).every(n=>int(n,1,10000)),'invalid_services');
  need(Array.isArray(x.goods)&&x.goods.length>=1&&x.goods.length<=24&&new Set(x.goods.map(g=>g?.id)).size===x.goods.length,'invalid_goods');
  const market={};for(const g of x.goods){
   need(exact(g,['id','price','stock','minPrice','maxPrice','priceStep'])&&id(g.id)&&int(g.stock,0,MAX_STOCK)&&int(g.minPrice,1,MAX_PRICE)&&int(g.maxPrice,g.minPrice,MAX_PRICE)&&int(g.price,g.minPrice,g.maxPrice)&&int(g.priceStep,0,MAX_PRICE),'invalid_goods');
   market[g.id]={price:g.price,stock:g.stock,referenceStock:g.stock,referencePrice:g.price,minPrice:g.minPrice,maxPrice:g.maxPrice,priceStep:g.priceStep,revision:1};
  }
  out[x.id]={id:x.id,name:x.name,regionId:x.regionId,anchor,arrivalRadiusKm:x.arrivalRadiusKm,power:x.power,treasury:x.treasury,services:copy(svc),goods:market,captureRevision:0,captureReceipt:null};
 }
 const all=Object.values(out);for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++)need(greatCircleDistanceKm(all[i].anchor,all[j].anchor)>all[i].arrivalRadiusKm+all[j].arrivalRadiusKm,'overlapping_port_ranges');
 return out;
}
function assertOpeningRoute(ix,ports,start){
 need(Object.values(ports).some(p=>p.id!==start.id&&ix.checkRoute(start.anchor,p.anchor,{stepKm:5,maxSamples:8192}).status==='likely_water'),'no_valid_opening_trade_route',503);
}
const rawPrice=(g,stock)=>g.referencePrice+(g.referenceStock-stock)*g.priceStep;
const priceAt=(g,stock)=>Math.min(g.maxPrice,Math.max(g.minPrice,rawPrice(g,stock)));
function totalPrice(g,qty,buy){
 // O(1) bounded marginal curve, reversible: buying and immediately selling same
 // lots in the same market does not earn from pumping one's own quote.
 const start=rawPrice(g,buy?g.stock:g.stock+qty),step=g.priceStep;
 if(step===0)return qty*priceAt(g,g.stock);
 const limited=i=>Math.min(qty,Math.max(0,i)),low=limited(Math.ceil((g.minPrice-start)/step)),high=limited(Math.ceil((g.maxPrice-start)/step)),n=high-low;
 const first=start+low*step,last=start+(high-1)*step;
 return low*g.minPrice+(n?n*(first+last)/2:0)+(qty-high)*g.maxPrice;
}
function inventories(v,a){const p=participant(v,a);const out={};for(const lot of p.lots)out[lot.item]=(out[lot.item]??0)+lot.qty;return out;}
function totalCargo(p){return sum(p.lots,x=>x.qty);}
function fifoCost(p,item,qty){let left=qty,cost=0;for(const lot of p.lots){if(lot.item!==item||left===0)continue;const n=Math.min(left,lot.qty);cost+=n===lot.qty?lot.cost:Number(BigInt(lot.cost)*BigInt(n)/BigInt(lot.qty));left-=n;}need(left===0,'insufficient_cargo',409);return cost;}
function verifyState(s,v){
 need(exact(s,['version','matchId','lastNowMs','cargoCapacity','startPortId','ports','players','serviceTreasury','totalCoins','totalItems'])&&s.version===PORT_ECONOMY_VERSION&&s.matchId===v.matchId&&plain(s.ports)&&plain(s.players)&&plain(s.totalItems)&&int(s.lastNowMs,v.startedAtMs??0,v.lastNowMs)&&int(s.cargoCapacity,1,MAX_QTY)&&int(s.totalCoins,0,MAX_COIN)&&int(s.serviceTreasury,0,MAX_COIN),'invalid_economy_state',409);
 need(Object.keys(s.players).length===v.players.length&&v.players.every(p=>Object.hasOwn(s.players,p.id))&&get(s.ports,s.startPortId),'economy_member_mismatch',409);
 let coins=s.serviceTreasury;const items={};
 for(const [portId,p] of Object.entries(s.ports)){
  need(p.id===portId&&v.profile.ports.some(x=>x.id===portId&&x.power===p.power)&&int(p.treasury,0,MAX_COIN)&&plain(p.goods)&&int(p.captureRevision,0,MAX_SEQ),'invalid_port_state',409);
  coins=safeMoney(coins+p.treasury);
  for(const [item,g] of Object.entries(p.goods)){need(v.profile.tradeItemIds.includes(item)&&int(g.stock,0,MAX_STOCK)&&int(g.revision,1,MAX_SEQ)&&int(g.price,g.minPrice,g.maxPrice)&&g.price===priceAt(g,g.stock),'invalid_market_state',409);items[item]=(items[item]??0)+g.stock;}
 }
 for(const p of v.players){
  const e=s.players[p.id];need(exact(e,['mode','portId','position','seq','receipts','travelSeq','travelReceipt','lastTravelAtMs','lastMotionAtMs','fatigueBps','fatigueCarry'])&&['sea','docked'].includes(e.mode)&&((e.mode==='sea'&&e.portId===null)||(e.mode==='docked'&&get(s.ports,e.portId)))&&int(e.seq,0,MAX_SEQ)&&int(e.travelSeq,0,MAX_SEQ)&&int(e.lastTravelAtMs,v.startedAtMs??0,s.lastNowMs)&&int(e.lastMotionAtMs,0,MAX_SEQ)&&int(e.fatigueBps,0,10000)&&int(e.fatigueCarry,0,999)&&Array.isArray(e.receipts)&&e.receipts.length<=MAX_RECEIPTS&&new Set(e.receipts.map(r=>r.seq)).size===e.receipts.length&&totalCargo(p)<=s.cargoCapacity,'invalid_player_economy',409);
  position(e.position);coins=safeMoney(coins+p.balance);
  for(const lot of p.lots)items[lot.item]=(items[lot.item]??0)+lot.qty;
 }
 need(coins===s.totalCoins,'coin_conservation',409);need(Object.keys(items).length===Object.keys(s.totalItems).length&&Object.entries(items).every(([k,n])=>n===s.totalItems[k]),'item_conservation',409);return true;
}
export function createPortEconomy(victory,{landIndex,ports=DEFAULT_PORT_CATALOG,startPortId='lisbon',cargoCapacity=60,motionNowMs=0}={}){
 const v=restoreVictoryState(victory);need(v.phase==='running'&&v.players.every(p=>p.balance===v.profile.initialBalance&&p.ledgerRevision===0&&p.lots.length===0),'new_running_match_required',409);
 need(int(cargoCapacity,1,1000),'invalid_cargo_capacity');need(int(motionNowMs,0,MAX_SEQ),'invalid_motion_clock');const catalog=checkCatalog(ports,landIndex,v.profile.catalogScope==='global_solo_v1'&&v.profile.mode==='solo'?128:32);profileCovers(v,ports);
 const start=get(catalog,startPortId);need(start,'unknown_start_port');assertOpeningRoute(landIndex,catalog,start);
 const players=Object.fromEntries(v.players.map(p=>[p.id,{mode:'sea',portId:null,position:copy(start.anchor),seq:0,receipts:[],travelSeq:0,travelReceipt:null,lastTravelAtMs:v.lastNowMs,lastMotionAtMs:motionNowMs,fatigueBps:0,fatigueCarry:0}]));
 const totalCoins=safeMoney(sum(v.players,p=>p.balance)+sum(Object.values(catalog),p=>p.treasury)),totalItems={};
 for(const p of Object.values(catalog))for(const [k,g] of Object.entries(p.goods))totalItems[k]=(totalItems[k]??0)+g.stock;
 const s={version:PORT_ECONOMY_VERSION,matchId:v.matchId,lastNowMs:v.lastNowMs,cargoCapacity,startPortId,ports:catalog,players,serviceTreasury:0,totalCoins,totalItems};verifyState(s,v);return s;
}
const commands={
 'dock':['type','seq','portId'],'depart':['type','seq'],
 'market.buy':['type','seq','item','qty','expectedPrice','expectedRevision','expectedTotal','expectedLedgerRevision'],
 'market.sell':['type','seq','item','qty','expectedPrice','expectedRevision','expectedTotal','expectedLedgerRevision'],
 rest:['type','seq','expectedCost','expectedLedgerRevision','expectedResource'],
 reupply:['type','seq','shipId','units','expectedCost','expectedLedgerRevision','expectedResource'],
 repair:['type','seq','shipId','units','expectedCost','expectedLedgerRevision','expectedResource']
};
function fingerprint(c){need(plain(c)&&typeof c.type==='string'&&has(commands,c.type)&&exact(c,commands[c.type])&&int(c.seq,1,MAX_SEQ)&&Object.values(c).every(v=>typeof v==='string'?id(v.replace('.','-')):int(v,0,MAX_SEQ)),'invalid_port_command');return JSON.stringify(Object.keys(c).sort().map(k=>[k,c[k]]));}
function nav(p,ctx){
 requireIndex(ctx.landIndex);const n=ctx.navState;need(exact(n,['latitude','longitude','speed','sailing'])&&num(n.speed,0,2)&&typeof n.sailing==='boolean','navigation_state_required',409);
 const pos=position(n);need(greatCircleDistanceKm(pos,p.position)<=.1,'navigation_sync_required',409);need(ctx.landIndex.classify(pos)==='water','not_map_water',403);
 return {...n,...pos};
}
function canDock(s,p,n,portId,ix){
 const port=get(s.ports,portId);if(!port||n.sailing||n.speed>.10||greatCircleDistanceKm(n,port.anchor)>port.arrivalRadiusKm)return false;
 return ix.classify(n)==='water'&&ix.classify(port.anchor)==='water'&&ix.checkRoute(n,port.anchor,{stepKm:2,maxSamples:128}).status==='likely_water';
}
const baseCaptain=['map','navigation','weather','cargo','fleet','log'];
const baseInn=['map','market','rest','reupply','repair','cargo','depart','log'];
const manorOnly=['region_overview']; // read-only; conquest/governance features are not simulated here.
function ownerOf(s,v,portId){const p=get(s.ports,portId),canonical=v.portControl.find(x=>x.portId===portId)?.participantId??null;return p?.captureRevision>0&&p.captureReceipt?.winnerId===canonical&&p.captureReceipt?.revision===p.captureRevision?canonical:null;}
export function getPortContext(state,victory,{actorId,navState,landIndex,nowMs}){
 const v=advanceVictory(victory,nowMs),s=state,p=economyPlayer(s,actorId);verifyState(s,v);participant(v,actorId);
 let n;try{n=nav(p,{navState,landIndex});}catch(e){if(!(e instanceof PortEconomyError))throw e;return {place:'captain',label:'선장실',portId:null,owner:false,regionId:null,menu:baseCaptain.map(id=>({id,enabled:['map','log'].includes(id)})),dockCandidates:[],reason:e.code,readOnly:true};}
 const active=v.phase==='running',makeMenu=ids=>ids.map(id=>({id,enabled:active||['map','log','cargo','region_overview'].includes(id)}));
 if(p.mode==='sea'){const dockCandidates=active?Object.values(s.ports).filter(x=>canDock(s,p,n,x.id,landIndex)).map(x=>({id:x.id,name:x.name,distanceKm:greatCircleDistanceKm(n,x.anchor)})):[];return {place:'captain',label:'선장실',portId:null,owner:false,regionId:null,menu:[...makeMenu(baseCaptain),{id:'dock',enabled:dockCandidates.length>0}],dockCandidates,readOnly:!active};}
 const port=catalogPort(s,p.portId);
 if(!canDock(s,p,n,port.id,landIndex))return {place:'captain',label:'선장실',portId:null,owner:false,regionId:null,menu:baseCaptain.map(id=>({id,enabled:['map','log'].includes(id)})),dockCandidates:[],reason:'dock_position_invalid',readOnly:true};
 const owned=ownerOf(s,v,port.id)===actorId;
 return {place:owned?'manor':'inn',label:owned?'저택':'여관',portId:port.id,portName:port.name,owner:owned,regionId:port.regionId,menu:makeMenu(owned?[...baseInn,...manorOnly]:baseInn),dockCandidates:[],readOnly:!active};
}
function docked(s,v,a,ctx){const p=economyPlayer(s,a),n=nav(p,ctx);need(p.mode==='docked'&&canDock(s,p,n,p.portId,ctx.landIndex),'docked_port_required',403);return catalogPort(s,p.portId);}
function quoteTrade(s,v,actorId,port,item,qty,buy){
 const p=participant(v,actorId),g=marketItem(port,item);need(int(qty,1,s.cargoCapacity),'invalid_quantity');
 const total=safeMoney(totalPrice(g,qty,buy));need(total>0,'invalid_price');
 return {side:buy?'buy':'sell',portId:port.id,item,qty,expectedPrice:g.price,expectedRevision:g.revision,expectedTotal:total,expectedLedgerRevision:p.ledgerRevision,firstUnitPrice:priceAt(g,g.stock+(buy?0:1)),marketStock:g.stock,balance:p.balance,owned:inventories(v,actorId)[item]??0,cargoUsed:totalCargo(p),cargoCapacity:s.cargoCapacity};
}
export function quotePortTrade(state,victory,{actorId,navState,landIndex,nowMs,side,item,qty}){
 const v=advanceVictory(victory,nowMs);verifyState(state,v);need(v.phase==='running','match_not_running',409);need(side==='buy'||side==='sell','invalid_side');const port=docked(state,v,actorId,{navState,landIndex});return quoteTrade(state,v,actorId,port,item,qty,side==='buy');
}
function stableWeather(value){need(value!==null&&value!==undefined,'fleet_resource_state_required',409);try{return restoreWeatherSnapshot(serializeWeatherSnapshot(value));}catch{throw new PortEconomyError('invalid_fleet_resource_state',409);}}
function serviceQuote(s,v,a,port,c,weather){
 const p=participant(v,a),e=economyPlayer(s,a);
 if(c.type==='rest'){
  need(e.fatigueBps>0,'nothing_to_recover',409);
  return {service:'rest',expectedCost:port.services.rest,expectedLedgerRevision:p.ledgerRevision,expectedResource:e.fatigueBps,restoredBps:e.fatigueBps};
 }
 need(['repair','reupply'].includes(c.type)&&id(c.shipId)&&int(c.units,1,100),'invalid_service');
 const w=stableWeather(weather),ship=w.ships.find(x=>x.id===c.shipId);
 need(ship,'ship_not_owned',403);need(ship.hullMilli>0,'disabled_ship_requires_separate_recovery',409);
 // A participant with a registered victory fleet must also own the exact active ship.
 if(v.profile.mode==='competition'||p.fleet.length)need(p.fleet.some(x=>x.shipId===c.shipId&&x.active),'ship_not_owned',403);
 const k=c.type==='repair'?'hullMilli':'suppliesMilli',current=ship[k],actual=Math.min(c.units*1000,Math.max(0,100000-current));need(actual>0,'nothing_to_recover',409);
 return {service:c.type,shipId:c.shipId,requestedUnits:c.units,actualMilli:actual,expectedCost:Math.ceil(actual/1000)*(c.type==='repair'?port.services.repairUnit:port.services.reupplyUnit),expectedLedgerRevision:p.ledgerRevision,expectedResource:current};
}
export function quotePortService(state,victory,weather,{actorId,navState,landIndex,nowMs,type,shipId,units}){
 const v=advanceVictory(victory,nowMs);verifyState(state,v);need(v.phase==='running','match_not_running',409);
 const port=docked(state,v,actorId,{navState,landIndex});return serviceQuote(state,v,actorId,port,{type,shipId,units},weather);
}
const event=(v,e,actorId,t)=>applyVerifiedVictoryEvent(v,{seq:v.eventSeq+1,...e},{actorId,nowMs:t});
function applyTrade(s,v,a,port,c,buy,t){
 const p=participant(v,a),q=quoteTrade(s,v,a,port,c.item,c.qty,buy),g=marketItem(port,c.item);
 need(c.expectedPrice===q.expectedPrice&&c.expectedRevision===q.expectedRevision&&c.expectedTotal===q.expectedTotal&&c.expectedLedgerRevision===q.expectedLedgerRevision,'stale_quote',409);
 const amount=q.expectedTotal,qty=c.qty;
 let basis=0,lootProceeds=0,profit=0;
 if(buy){need(g.stock>=qty,'market_stock_unavailable',409);need(totalCargo(p)+qty<=s.cargoCapacity,'cargo_full',409);need(p.balance>=amount,'insufficient_gold',409);g.stock-=qty;port.treasury=safeMoney(port.treasury+amount);}
 else{fifoCost(p,c.item,qty);const sale=quoteVictoryFifoSale(p.lots,c.item,qty,amount);({basis,lootProceeds,profit}=sale);need(port.treasury>=amount,'market_funds_unavailable',409);need(g.stock+qty<=MAX_STOCK,'market_stock_full',409);g.stock+=qty;port.treasury-=amount;}
 need(g.revision<MAX_SEQ,'revision_exhausted',409);g.revision++;g.price=priceAt(g,g.stock);
 const ev={kind:buy?'trade_buy':'trade_sell',revision:p.ledgerRevision+1,portId:port.id,item:c.item,qty,netAmount:amount,balanceAfter:p.balance+(buy?-amount:amount)};
 const next=event(v,ev,a,t),np=participant(next,a);
 need(np.balance===ev.balanceAfter&&np.tradeProfit===p.tradeProfit+(buy?0:profit),'victory_ledger_mismatch',409);
 return {victory:next,events:[{seq:next.eventSeq,...ev}],result:{type:c.type,portId:port.id,item:c.item,qty,total:amount,balance:np.balance,price:g.price,marketStock:g.stock,revision:g.revision,cargoUsed:totalCargo(np),basis,lootProceeds,profit:buy?0:profit,tradeProfit:np.tradeProfit}};
}
export function getPortMarket(state,victory,{actorId,navState,landIndex,nowMs}){
 const v=advanceVictory(victory,nowMs);verifyState(state,v);const p=participant(v,actorId),port=docked(state,v,actorId,{navState,landIndex});
 return {portId:port.id,portName:port.name,balance:p.balance,ledgerRevision:p.ledgerRevision,tradeProfit:p.tradeProfit,cargoUsed:totalCargo(p),cargoCapacity:state.cargoCapacity,inventory:inventories(v,actorId),goods:Object.entries(port.goods).map(([id,g])=>({id,stock:g.stock,price:g.price,buyPrice:g.price,sellPrice:priceAt(g,g.stock+1),revision:g.revision}))};
}
/** UI requests contain only the exact action schema. Trusted caller provides nav and owned resource snapshots. */
export function executePortAction(state,victory,weatherSnapshot,command,{actorId,navState,landIndex,nowMs,motionNowMs}){
 const v0=restoreVictoryState(victory),t=checkClock(state,v0,nowMs),v=advanceVictory(v0,t);verifyState(state,v);
 const p=economyPlayer(state,actorId),actor=participant(v,actorId),fp=fingerprint(command),previous=p.receipts.find(r=>r.seq===command.seq);
 if(previous){need(previous.fingerprint===fp,'command_conflict',409);return {state,victory:v,weather:weatherSnapshot,result:copy(previous.result),events:[],replayed:true};}
 need(command.seq===p.seq+1,'command_sequence_conflict',409);need(v.phase==='running','match_not_running',409);
 const next=copy(state),np=economyPlayer(next,actorId),n=nav(np,{navState,landIndex});next.lastNowMs=t;
 let result,weather=weatherSnapshot,match=v,events=[];
 if(command.type==='dock'){
  need(int(motionNowMs,np.lastMotionAtMs,MAX_SEQ),'invalid_motion_clock',409);need(np.mode==='sea','already_docked',409);need(canDock(next,np,n,command.portId,landIndex),'arrival_range_or_water_required',403);const port=catalogPort(next,command.portId);
  np.mode='docked';np.portId=port.id;np.lastTravelAtMs=t;np.lastMotionAtMs=motionNowMs;
  if(port.id!==next.startPortId&&v.profile.discoveryIds.includes(port.id)&&!v.discoveries.some(x=>x.placeId===port.id&&(v.profile.discoveryMode==='world_first'||x.participantId===actorId))){
   const e={kind:'discover',placeId:port.id};match=event(v,e,actorId,t);events=[{seq:match.eventSeq,...e}];
  }
  result={type:'dock',portId:port.id,place:ownerOf(next,match,port.id)===actorId?'manor':'inn'};
 }else if(command.type==='depart'){
  need(int(motionNowMs,np.lastMotionAtMs,MAX_SEQ),'invalid_motion_clock',409);docked(next,v,actorId,{navState,landIndex});np.mode='sea';np.portId=null;np.lastTravelAtMs=t;np.lastMotionAtMs=motionNowMs;result={type:'depart',place:'captain'};
 }else{
  const port=docked(next,v,actorId,{navState,landIndex});
  if(command.type==='market.buy'||command.type==='market.sell'){
   const r=applyTrade(next,v,actorId,port,command,command.type==='market.buy',t);result=r.result;match=r.victory;events=r.events;
  }else{
   const q=serviceQuote(next,v,actorId,port,command,weatherSnapshot);
   need(command.expectedCost===q.expectedCost&&command.expectedLedgerRevision===q.expectedLedgerRevision&&command.expectedResource===q.expectedResource,'stale_service_quote',409);
   need(actor.balance>=q.expectedCost,'insufficient_gold',409);next.serviceTreasury=safeMoney(next.serviceTreasury+q.expectedCost);
   if(command.type==='rest'){np.fatigueBps=0;np.fatigueCarry=0;}
   else{
    weather=stableWeather(weatherSnapshot);const ship=weather.ships.find(x=>x.id===command.shipId);
    const k=command.type==='repair'?'hullMilli':'suppliesMilli';ship[k]+=q.actualMilli;if(command.type==='repair')ship.hullCarry=0;else ship.supplyCarry=0;stableWeather(weather);
   }
   const ev={kind:'wallet',revision:actor.ledgerRevision+1,balance:actor.balance-q.expectedCost};match=event(v,ev,actorId,t);events=[{seq:match.eventSeq,...ev}];
   // If repair has a registered authoritative fleet in victory, synchronize the
   // repaired active ship in that same transaction; no resurrection or new ship.
   if(command.type==='repair'&&actor.fleet.length){
    const ship=weather.ships.find(x=>x.id===command.shipId),ships=copy(actor.fleet);const found=ships.find(x=>x.shipId===command.shipId);found.hullBps=Math.floor(ship.hullMilli/10);
    const e={kind:'fleet',revision:actor.fleetRevision+1,ships};match=event(match,e,actorId,t);events.push({seq:match.eventSeq,...e});
   }
   result={type:command.type,portId:port.id,cost:q.expectedCost,balance:participant(match,actorId).balance,...(command.type==='rest'?{fatigueBps:0}:{shipId:command.shipId,restoredMilli:q.actualMilli})};
  }
 }
 np.seq=command.seq;np.receipts.push({seq:command.seq,fingerprint:fp,result:copy(result)});if(np.receipts.length>MAX_RECEIPTS)np.receipts.shift();
 verifyState(next,match);return {state:next,victory:match,weather,result,events,replayed:false};
}
/**
 * Authoritative local navigation integration. A real movement step is committed
 * here alongside the game navigation state, not as a UI action. Bounded
 * water-route, distance/motion time and monotonic sequence prevent one-click teleport.
 * nowMs is the match/victory clock; motionNowMs is unaccelerated ACTIVE simulation
 * milliseconds (e.g. state.time*1000). Never use the accelerated world clock for speed.
 */
export function recordPortVoyageSegment(state,victory,segment,{actorId,landIndex,nowMs,motionNowMs}){
 const v0=restoreVictoryState(victory),t=checkClock(state,v0,nowMs),v=advanceVictory(v0,t);verifyState(state,v);requireIndex(landIndex);
 const p=economyPlayer(state,actorId);participant(v,actorId);need(exact(segment,['seq','from','to'])&&int(segment.seq,1,MAX_SEQ),'invalid_voyage_segment');
 const from=position(segment.from),to=position(segment.to),fp=JSON.stringify([from,to]);
 if(segment.seq===p.travelSeq){need(p.travelReceipt?.fingerprint===fp,'voyage_sequence_conflict',409);return {state,victory:v,result:copy(p.travelReceipt.result),replayed:true};}
 need(v.phase==='running'&&p.mode==='sea'&&segment.seq===p.travelSeq+1,'voyage_not_allowed',409);need(int(motionNowMs,p.lastMotionAtMs,MAX_SEQ),'invalid_motion_clock',409);
 need(greatCircleDistanceKm(from,p.position)<=.05,'voyage_start_mismatch',409);const distance=greatCircleDistanceKm(from,to),elapsed=motionNowMs-p.lastMotionAtMs;
 need(distance<=MAX_STEP_KM&&distance<=MAX_GAME_SPEED_KM_S*elapsed/1000+.05,'voyage_speed_or_step_limit',409);
 need(landIndex.checkRoute(from,to,{stepKm:3,maxSamples:128}).status==='likely_water','voyage_land_or_unknown',403);
 const next=copy(state),np=economyPlayer(next,actorId);next.lastNowMs=t;np.position=to;np.travelSeq=segment.seq;np.lastTravelAtMs=t;np.lastMotionAtMs=motionNowMs;
 // Integer basis-point fatigue based on trusted movement, independent of steering UI.
 const fatigueRaw=Math.round(distance*1000)*5+np.fatigueCarry;np.fatigueBps=Math.min(10000,np.fatigueBps+Math.floor(fatigueRaw/1000));np.fatigueCarry=np.fatigueBps===10000?0:fatigueRaw%1000;
 const result={distanceKm:distance,position:copy(to),fatigueBps:np.fatigueBps,travelSeq:np.travelSeq};np.travelReceipt={fingerprint:fp,result:copy(result)};
 verifyState(next,v);return {state:next,victory:v,result,replayed:false};
}
/** No capture command exists in UI. Requires a trusted battle ledger resolver. */
export function applyTrustedPortCapture(state,victory,{battleId},{resolveCaptureResult,nowMs}){
 const v0=restoreVictoryState(victory),t=checkClock(state,v0,nowMs),v=advanceVictory(v0,t);verifyState(state,v);
 need(id(battleId)&&typeof resolveCaptureResult==='function','capture_authority_required',403);
 const r=resolveCaptureResult(battleId);
 need(exact(r,['battleId','matchId','portId','winnerId','portRevision','status','resolvedAtMs'])&&r.battleId===battleId&&r.matchId===v.matchId&&r.status==='confirmed_win'&&id(r.winnerId)&&int(r.portRevision,1,MAX_SEQ)&&int(r.resolvedAtMs,v.startedAtMs,v.endsAtMs-1)&&r.resolvedAtMs<=t,'confirmed_capture_required',403);
 participant(v,r.winnerId);const p=catalogPort(state,r.portId);
 if(r.portRevision===p.captureRevision){need(p.captureReceipt?.battleId===battleId&&p.captureReceipt.winnerId===r.winnerId,'capture_revision_conflict',409);return {state,victory:v,result:copy(p.captureReceipt),events:[],replayed:true};}
 need(v.phase==='running'&&r.portRevision===p.captureRevision+1,'capture_revision_conflict',409);
 const next=copy(state),port=catalogPort(next,r.portId);next.lastNowMs=t;port.captureRevision=r.portRevision;port.captureReceipt={battleId,winnerId:r.winnerId,portId:r.portId,revision:r.portRevision};
 const e={kind:'port_control',portId:r.portId,controlled:true},match=event(v,e,r.winnerId,t);
 verifyState(next,match);return {state:next,victory:match,result:copy(port.captureReceipt),events:[{seq:match.eventSeq,...e}],replayed:false};
}
export function verifyPortEconomy(state,victory){return verifyState(state,restoreVictoryState(victory));}
