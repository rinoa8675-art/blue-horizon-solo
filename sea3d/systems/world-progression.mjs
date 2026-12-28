/**
 * Original Blue Horizon optional Atlantic world expansion (candidate).
 * Historic-inspired city names + approximate offshore game marks, fictional markets/story.
 * No network, no live backend, no navigation chart; integrates only when explicitly selected.
 */
import {DEFAULT_PORT_CATALOG,executePortAction,getPortContext} from './port-economy.mjs';
import {assessAnchorage,greatCircleDistanceKm,destinationPoint,initialBearingDegrees} from './navigation.mjs';
import {restoreVictoryState,validateVictoryProfile} from './victory.mjs';
const freeze=v=>Object.freeze(v);
const anchor=(latitude,longitude)=>freeze({latitude,longitude});
const g=(id,price,stock,minPrice,maxPrice,priceStep=1)=>freeze({id,price,stock,minPrice,maxPrice,priceStep});
const make=(id,name,latitude,longitude,power,treasury,rest,repairUnit,goods)=>freeze({id,name,regionId:id+'-coast',anchor:anchor(latitude,longitude),arrivalRadiusKm:8,power,treasury,services:freeze({rest,reupplyUnit:2,repairUnit}),goods:freeze(goods)});
export const WORLD_NOTICE='Natural Earth 1:110m 게임용 지도 검증. 실제 항해용 방파제·여울·수심·교통로는 제공하지 않으며, 항구 위치·가격·이야기는 가상 게임 설정입니다.';
export const WORLD_CATALOG_VERSION=1;
export const WORLD_PORT_CATALOG=freeze([
 ...DEFAULT_PORT_CATALOG,
 make('porto','포르투',41.14,-8.97,12,21000,15,4,[g('wine',28,90,18,60),g('timber',30,85,18,56),g('cloth',70,20,49,105),g('spice',61,35,42,95),g('salt',42,24,22,70)]),
 make('coruna','라코루냐',43.57,-8.61,13,24000,18,4,[g('wine',65,25,39,98),g('timber',22,100,13,48),g('fish',16,100,9,32),g('cloth',49,45,28,78),g('salt',31,35,16,54)]),
 make('lagos','라고스',37.135,-8.985,11,20000,13,3,[g('cloth',54,33,30,84),g('salt',12,100,6,24),g('olive_oil',25,95,16,48),g('fish',18,90,10,34),g('spice',49,30,30,80)]),
 make('cadiz','카디스',36.495,-6.44,14,27000,18,4,[g('olive_oil',49,27,29,78),g('fish',45,30,26,70),g('salt',32,45,19,58),g('citrus',16,95,9,32),g('ceramics',29,85,17,54),g('wine',40,40,22,72)]),
 make('tangier','탕헤르',35.875,-5.8,15,30000,20,4,[g('ceramics',67,25,42,104),g('citrus',40,30,24,63),g('dye',26,95,15,50),g('cloth',58,40,34,88),g('wine',64,25,37,95)]),
 make('casablanca','카사블랑카',33.765,-7.76,16,32000,20,4,[g('dye',58,23,34,90),g('copper',32,85,19,60),g('salt',18,95,10,37),g('olive_oil',52,28,32,79),g('ceramics',56,42,33,90),g('timber',55,25,34,86)]),
 make('safi','사피',32.335,-9.485,17,33000,21,4,[g('copper',63,26,39,101),g('ceramics',24,100,14,47),g('fish',14,100,7,31),g('dye',48,40,28,74),g('salt',24,55,12,45)]),
 make('agadir','아가디르',30.43,-9.88,18,36000,24,5,[g('ceramics',53,30,33,82),g('citrus',13,100,7,28),g('fish',12,100,6,27),g('timber',66,25,38,100),g('copper',65,35,39,103),g('cloth',52,32,30,82)])
]);
export const WORLD_GOODS=freeze({spice:'향신료',cloth:'직물',salt:'소금',wine:'포도주',timber:'목재',fish:'말린 생선',olive_oil:'올리브유',citrus:'감귤',ceramics:'도자기',dye:'염료',copper:'구리'});
export const WORLD_PROFILE_FIELDS=freeze({
 ports:freeze(WORLD_PORT_CATALOG.map(p=>freeze({id:p.id,power:p.power}))),
 tradeItemIds:freeze([...new Set(WORLD_PORT_CATALOG.flatMap(p=>p.goods.map(x=>x.id)))]),
 discoveryIds:freeze(WORLD_PORT_CATALOG.filter(p=>p.id!=='lisbon').map(p=>p.id))
});
const byId=new Map(WORLD_PORT_CATALOG.map(p=>[p.id,p]));
const story=(stage,requires,chapter,story,task)=>freeze({stage,requires:freeze(requires),chapter,story,task});
/** Original thread, no copied game narrative. Task strings are mission hooks, not reward logic. */
export const WORLD_CHAPTERS=freeze({
 lisbon:story(1,[],'01 · 빈 항해일지','장부 보관인의 작은 항해일지를 받아들인다. 수평선 너머에 남은 기록들을 잇는 것이 당신의 첫 임무다.','향신료 소량 매입 후 수투발에서 첫 항해 기록을 남기세요.'),
 setubal:story(1,[],'02 · 첫 교역의 인장','오랜 항로를 잇는 첫 인장이 여관에 있다. 장부를 정리하고 여정을 북쪽과 남쪽으로 나눌 수 있다.','정상 입항으로 북쪽 포르투와 남쪽 라고스 항로를 엽니다.'),
 porto:story(2,['setubal'],'03 · 강가의 붉은 인장','창고 장부의 남은 한 장에서 북쪽 항구와의 오래된 거래 기록을 발견한다.','포도주를 라코루냐로 운반하거나 현지 입항 기록을 남기세요.'),
 coruna:story(3,['porto'],'04 · 북풍의 해도','옛 항해자가 남긴 바람 표기가 해도의 윗부분을 채운다. 뱃길은 무리한 직선 대신 바깥바다를 따라 이어진다.','지도에 표시된 중간 지점을 거쳐 정상 입항하세요.'),
 lagos:story(2,['setubal'],'05 · 남쪽을 비춘 불빛','소금 창고의 오래된 표식이 남쪽 항로의 첫 기록으로 남아 있다.','현지 물품을 확인하고 카디스로 향하는 연안을 준비하세요.'),
 cadiz:story(3,['lagos'],'06 · 도자기 상자의 서명','상자 바닥에 봉인된 장부의 서명은 해협 맞은편 장터를 가리킨다.','도자기 또는 감귤을 탕헤르로 가져갈 거래를 계획하세요.'),
 tangier:story(3,['cadiz'],'07 · 두 바다의 장부','낯선 항구의 서기는 장부의 나머지 절반이 남쪽 도시에 있다고 전한다.','정상 입항 후 카사블랑카 항로를 확인하세요.'),
 casablanca:story(4,['tangier'],'08 · 바람의 저울','시장 저울 옆의 문서에는 여섯 개의 기록을 이어 만든 새 항해일지의 설계가 있다.','구리를 싣거나 사피로 향하는 거래를 준비하세요.'),
 safi:story(4,['casablanca'],'09 · 푸른 유약의 인장','푸른 유약 표식이 찍힌 마지막 거래 문서에 더 남쪽의 정박 지점이 적혀 있다.','도자기를 아가디르에서 거래할 수 있습니다.'),
 agadir:story(4,['safi'],'10 · 수평선의 이름','완성된 항해일지에 선장의 이름을 기록할 차례다. 당신이 선택한 부·교역·발견·함대 목표가 이제 그 이야기의 결말을 정한다.','마지막 새 항구를 발견하고 선택한 승리 목표를 확인하세요.')
});
const edge=(id,from,to,via=[],title)=>freeze({id,from,to,via:freeze(via.map(([latitude,longitude])=>anchor(latitude,longitude))),title});
/** Each segment individually checked on existing map; never use blocked straight-line substitutes. */
export const WORLD_ROUTES=freeze([
 edge('lisbon-setubal','lisbon','setubal',[],'첫 교역 항로'),
 edge('lisbon-porto','lisbon','porto',[],'북쪽 연안 항로'),
 edge('setubal-lagos','setubal','lagos',[],'남쪽 연안 항로'),
 edge('porto-coruna','porto','coruna',[[41.5,-9.70],[43.5,-9.9]],'북쪽 바깥바다 항로'),
 edge('lagos-cadiz','lagos','cadiz',[[36.7,-9.05],[36.2,-7.2]],'남쪽 곶 우회 항로'),
 edge('cadiz-tangier','cadiz','tangier',[],'해협 입구 항로'),
 edge('tangier-casablanca','tangier','casablanca',[[35.95,-6.15],[35.05,-7.1],[34.05,-8.1]],'남서쪽 바깥바다 항로'),
 edge('casablanca-safi','casablanca','safi',[[33.9,-8],[33.2,-9],[32.5,-9.6]],'서쪽 연안 우회 항로'),
 edge('safi-agadir','safi','agadir',[[32.1,-10.1],[31.2,-10.35],[30.55,-10.3]],'마지막 곶 우회 항로'),
 edge('lagos-casablanca','lagos','casablanca',[[36.6,-9.4],[34.2,-8.3]],'개척 완료 후 바깥바다 지름 항로')
]);
export const WORLD_CLOCK_RECOMMENDATION=freeze({newCampaignOnly:true,gameMsPerMotionMs:900,existingClockUnchanged:3600,fixtureMotionKmPerSecond:1.33,notice:'장기 세계는 새 캠페인에 한해 예시 900 배율. 기존 시계/항해 테스트는 그대로 유지. 실제 통합팀이 새 게임 시작 전에 결정.'});
export const SUGGESTED_SOLO_TARGETS=freeze({7:freeze({wealth:4500,discovery:3,trade_profit:2500,naval_power:40}),30:freeze({wealth:10000,discovery:9,trade_profit:7500,naval_power:65})});
const validId=id=>typeof id==='string'&&byId.has(id);
const unique=values=>[...new Set(values)];
const routePoints=(r,reverse=false)=>{const a=[byId.get(r.from).anchor,...r.via,byId.get(r.to).anchor];return reverse?a.reverse():a};
const distance=p=>p.slice(1).reduce((sum,q,i)=>sum+greatCircleDistanceKm(p[i],q),0);
const status=(ok,why,extra={})=>({ok,reason:why,...extra});
export function mergeWorldVictoryProfile(base,{soloTargets}={}){
 if(!base||typeof base!=='object'||!Array.isArray(base.ports)||!Array.isArray(base.tradeItemIds)||!Array.isArray(base.discoveryIds))throw new TypeError('base victory profile required');
 const ports=new Map(base.ports.map(p=>[p.id,{...p}]));
 for(const p of WORLD_PROFILE_FIELDS.ports){if(ports.has(p.id)&&ports.get(p.id).power!==p.power)throw new Error('world_port_power_conflict:'+p.id);ports.set(p.id,{...p})}
 const next={...structuredClone(base),ports:[...ports.values()],tradeItemIds:unique([...base.tradeItemIds,...WORLD_PROFILE_FIELDS.tradeItemIds]),discoveryIds:unique([...base.discoveryIds,...WORLD_PROFILE_FIELDS.discoveryIds]),...(soloTargets?{soloTargets:{...soloTargets}}:{})};
 if(!validateVictoryProfile(next))throw new Error('expanded_victory_profile_invalid');return next;
}
/** Read-only progression view. Pass trusted local dock visits; for competition use server per-player dock receipts, never discovery-first global scores. */
export function getWorldProgression(visitedPortIds=[],goal=null){
 if(!Array.isArray(visitedPortIds)||visitedPortIds.some(x=>!validId(x)))throw new TypeError('known port visit IDs required');
 const visited=new Set(['lisbon',...visitedPortIds]);
 const ports=WORLD_PORT_CATALOG.map(p=>{const c=WORLD_CHAPTERS[p.id],missing=c.requires.filter(x=>!visited.has(x)),unlocked=missing.length===0;return {id:p.id,name:p.name,stage:c.stage,visited:visited.has(p.id),unlocked,missing,chapter:c.chapter,story:c.story,task:c.task}});
 const objectives={wealth:'현재 보유 금액의 목표를 확인하고 실거래 이익을 모으세요.',trade_profit:'실제 정산 교역 차익을 모으세요. 같은 항구 시세 반복은 차익이 아닙니다.',discovery:'새 항구에 실제 입항할 때 발급되는 발견 기록을 모으세요.',naval_power:'기존 함대와 실제 검증된 영지의 전력을 키우세요. 가상 함대전은 별도 게임 기능입니다.'};
 return {visited:[...visited],unlocked:ports.filter(p=>p.unlocked).map(p=>p.id),next:ports.filter(p=>p.unlocked&&!p.visited).map(p=>p.id),ports,goal,goalHint:objectives[goal]??'게임 시작 때 승리 목표를 선택하세요.',notice:WORLD_NOTICE};
}
export function getSoloWorldProgression(victory,actorId){
 const v=restoreVictoryState(victory);if(v.profile.mode!=='solo'||v.profile.discoveryMode!=='per_player')throw new Error('trusted_per_player_dock_ledger_required');
 if(!v.players.some(p=>p.id===actorId))throw new Error('world_participant_required');
 return getWorldProgression(v.discoveries.filter(x=>x.participantId===actorId&&validId(x.placeId)).map(x=>x.placeId),v.goal);
}
export function canUseWorldPort(portId,visitedPortIds=[]){
 if(!validId(portId))return status(false,'unknown_port');const v=getWorldProgression(visitedPortIds).ports.find(p=>p.id===portId);
 return v.unlocked?status(true,'unlocked'):status(false,'world_port_locked',{missing:v.missing});
}
/** Optional local campaign wrappers: do not alter the original port-economy module.
 * The trusted caller uses these for every dock/view; direct old-engine calls remain untouched.
 * Server-backed competitions require equivalent authoritative gate and per-player visits.
 */
export class WorldProgressionError extends Error{
 constructor(code,missing=[]){super(code);this.name='WorldProgressionError';this.code=code;this.missing=missing}
}
export function executeWorldPortAction(state,victory,weather,command,context){
 if(command?.type==='dock'){
  const p=getSoloWorldProgression(victory,context?.actorId),gate=canUseWorldPort(command.portId,p.visited);
  if(!gate.ok)throw new WorldProgressionError(gate.reason,gate.missing??[]);
 }
 return executePortAction(state,victory,weather,command,context);
}
export function getWorldPortContext(state,victory,context){
 const p=getSoloWorldProgression(victory,context?.actorId),base=getPortContext(state,victory,context);
 if(!Array.isArray(base.dockCandidates))return base;
 const locked=base.dockCandidates.filter(x=>!p.unlocked.includes(x.id)).map(x=>({...x,missing:p.ports.find(z=>z.id===x.id)?.missing??[]}));
 return {...base,dockCandidates:base.dockCandidates.filter(x=>p.unlocked.includes(x.id)),lockedDockCandidates:locked};
}
/** Exact map-only proof: anchor classified water, near coast <=25km, radius ring sampled; every route leg both directions checked at 2km. No chart claims. */
export function validateWorldAtlas(ix){
 if(!ix?.classify||!ix?.checkRoute||!ix?.nearestCoastKm)throw new TypeError('existing land index required');
 const ports=WORLD_PORT_CATALOG.map(p=>{const a=assessAnchorage(ix,p.anchor,{nearCoastKm:25}),ring=Array.from({length:24},(_,i)=>destinationPoint(p.anchor,i*15,p.arrivalRadiusKm)),ringWater=ring.every(q=>ix.classify(q)==='water');
  return {id:p.id,anchor:{...p.anchor},status:a.status,coastKm:a.coastKm,arrivalRadiusKm:p.arrivalRadiusKm,ringWater};});
 const routes=WORLD_ROUTES.map(r=>{const p=routePoints(r),segments=p.slice(1).map((q,i)=>{const f=ix.checkRoute(p[i],q,{stepKm:2,maxSamples:8192}),b=ix.checkRoute(q,p[i],{stepKm:2,maxSamples:8192});
  return {from:{...p[i]},to:{...q},distanceKm:f.distanceKm,forward:f.status,reverse:b.status,forwardSamples:f.samples??0,reverseSamples:b.samples??0};});
  return {id:r.id,from:r.from,to:r.to,title:r.title,distanceKm:distance(p),segments,ok:segments.every(s=>s.forward==='likely_water'&&s.reverse==='likely_water')};});
 let overlap=false;for(let i=0;i<WORLD_PORT_CATALOG.length;i++)for(let j=i+1;j<WORLD_PORT_CATALOG.length;j++){const a=WORLD_PORT_CATALOG[i],b=WORLD_PORT_CATALOG[j];if(greatCircleDistanceKm(a.anchor,b.anchor)<=a.arrivalRadiusKm+b.arrivalRadiusKm)overlap=true;}
 return {ok:!overlap&&ports.every(p=>p.status==='near_coast'&&p.ringWater)&&routes.every(p=>p.ok),ports,routes,overlap,notice:WORLD_NOTICE};
}
/** Dijkstra on unlocked, explicitly checked multi-leg route graph. Does not issue movement/dock commands. */
export function planWorldRoute(ix,{from,to,visitedPortIds=[]}){
 if(!validId(from)||!validId(to))return status(false,'unknown_port');
 const progression=getWorldProgression(visitedPortIds),allowed=new Set(progression.unlocked);
 if(!allowed.has(from)||!allowed.has(to))return status(false,'world_port_locked',{missing:progression.ports.find(p=>p.id===(!allowed.has(to)?to:from)).missing});
 if(from===to)return status(true,'already_at_port',{distanceKm:0,ports:[from],waypoints:[{...byId.get(from).anchor}],routeIds:[],notice:WORLD_NOTICE});
 const proof=validateWorldAtlas(ix);if(!proof.ok)return status(false,'map_validation_failed');
 const routes=WORLD_ROUTES.filter(r=>allowed.has(r.from)&&allowed.has(r.to)),queue=new Set(allowed),best=new Map([[from,0]]),prior=new Map();
 while(queue.size){const u=[...queue].sort((a,b)=>(best.get(a)??Infinity)-(best.get(b)??Infinity)||a.localeCompare(b))[0];queue.delete(u);if(!best.has(u))break;if(u===to)break;
  for(const r of routes){const v=r.from===u?r.to:r.to===u?r.from:null;if(!v||!queue.has(v))continue;const value=best.get(u)+distance(routePoints(r));if(value<(best.get(v)??Infinity)){best.set(v,value);prior.set(v,{u,r})}}
 }
 if(!prior.has(to))return status(false,'no_unlocked_route');
 let cursor=to;const hops=[];while(cursor!==from){const x=prior.get(cursor);hops.unshift({from:x.u,to:cursor,r:x.r});cursor=x.u}
 const waypoints=[{...byId.get(from).anchor}],ports=[from];for(const hop of hops){ports.push(hop.to);waypoints.push(...routePoints(hop.r,hop.r.from!==hop.from).slice(1).map(p=>({...p})))}
 return status(true,'checked_game_route',{distanceKm:best.get(to),ports,routeIds:hops.map(h=>h.r.id),waypoints,notice:WORLD_NOTICE});
}
/** Initial reference-price hint only; actual quote uses unchanged port market API. */
export function referenceTradeHints(from,to,qty=5){
 if(!validId(from)||!validId(to)||!Number.isSafeInteger(qty)||qty<1||qty>20)throw new TypeError('valid trade endpoints and 1..20 quantity');
 const a=byId.get(from),b=byId.get(to),hints=[];
 for(const buy of a.goods){const sell=b.goods.find(g=>g.id===buy.id);if(!sell||buy.stock<qty)continue;
  let cost=0,revenue=0;for(let i=0;i<qty;i++){cost+=Math.min(buy.maxPrice,buy.price+i*buy.priceStep);revenue+=Math.max(sell.minPrice,sell.price-(i+1)*sell.priceStep)}
  if(revenue>cost)hints.push({item:buy.id,name:WORLD_GOODS[buy.id]??buy.id,qty,referenceCost:cost,referenceRevenue:revenue,referenceProfit:revenue-cost});}
 return hints.sort((x,y)=>y.referenceProfit-x.referenceProfit||x.item.localeCompare(y.item));
}
