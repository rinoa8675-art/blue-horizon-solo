/** Read-only adapter from the locally verified world campaign to the generic atlas selector. */
import {globalAdjacentRoutes,globalVoyagePlan} from './global-campaign.mjs';
export function createGlobalPortSearch({campaign,actorId,getDock,getMatch}){
 if(!campaign?.atlas||typeof getDock!=='function'||typeof getMatch!=='function')throw Error('global_search_invalid');
 const index=campaign.atlas.index(),routes=campaign.atlas.routes(),available=new Set(campaign.availableIds);
 function visited(){const match=getMatch();return [...new Set([campaign.startPortId,...(match?.discoveries??[]).filter(x=>x.participantId===actorId).map(x=>x.placeId)])];}
 const adjacentCache=new Map();function adjacency(from){if(!from)return [];if(!adjacentCache.has(from))adjacentCache.set(from,globalAdjacentRoutes(campaign,from));return adjacentCache.get(from);}
 function context(){const dock=getDock(),v=visited();return {verifiedCurrentPortId:dock,visitedPortIds:v,goal:getMatch()?.goal??null,canChooseRoute:!!dock&&getMatch()?.phase==='running'};}
 function progression(ids){const from=getDock(),next=adjacency(from).map(x=>x.to),unlocked=[...new Set([...(from?[from]:[]),...next])];return {visited:ids.filter(id=>index.ports.some(p=>p.id===id)),unlocked,next,goalHint:'실제 입항한 항구만 방문으로 표시합니다.',ports:index.ports.map(p=>({id:p.id,name:p.name.ko,visited:ids.includes(p.id),unlocked:unlocked.includes(p.id),stage:0,chapter:p.name.ko,story:'검증된 세계 항로 · 단일 싱글 월드',task:'현재 항구에서 연결된 다음 항구를 선택하세요.',missing:[],lockReason:!available.has(p.id)?'선택한 시대에는 이 항구가 아직 열리지 않았습니다.':'현재 항구에서 직접 연결된 항로가 없습니다.'}))};}
 function plan(_index,{from,to}){if(from!==getDock()||!adjacency(from).some(x=>x.to===to))return {ok:false,reason:'not_adjacent'};const result=globalVoyagePlan(campaign,from,to);return result.ok?{...result,ports:result.portIds}:result;}
 return {catalog:index.ports,regions:index.regions,routes,context,progression,plan,proof:()=>({ok:true,routes}),tradeHints:()=>[],notice:index.notice,routeOpen:r=>{const dock=getDock();return !!dock&&adjacency(dock).some(a=>a.id===r.id)}};
}
