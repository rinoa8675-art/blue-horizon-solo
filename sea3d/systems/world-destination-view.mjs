/** Blue Horizon optional world destination selector. No network, no voyage authority.
 * Caller supplies actual map, verified dock context and independent route activation callback.
 */
import {listPorts,normalizePortCatalog} from './port-directory.mjs';
import {WORLD_PORT_CATALOG,WORLD_ROUTES,WORLD_NOTICE,getWorldProgression,planWorldRoute,referenceTradeHints,validateWorldAtlas} from './world-progression.mjs';
const NS='http://www.w3.org/2000/svg',stages={1:'첫 출항',2:'갈라지는 항로',3:'북풍과 해협',4:'남쪽의 기록'},goals={wealth:'부',trade_profit:'교역',discovery:'발견',naval_power:'함대 전력'};
const el=(tag,cls='',text='')=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e};
function svg(tag,attrs={},text=''){const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text)e.textContent=text;return e}
function button(label,action,cls=''){const b=el('button','bwd-button '+cls,label);b.type='button';b.dataset.action=action;return b}
const iconPath={compass:'M12 2v3m0 14v3M2 12h3m14 0h3 M12 5a7 7 0 1 1 0 14 7 7 0 0 1 0-14Z M15.7 8.3l-2.1 5.3-5.3 2.1 2.1-5.3Z',anchor:'M12 5v15 M8 5a4 4 0 1 1 8 0 4 4 0 0 1-8 0Z M7 14H3c0 5 4 7 9 7s9-2 9-7h-4',lock:'M6 10V7a6 6 0 1 1 12 0v3 M4 10h16v10H4z M12 13v4',check:'M4 12l5 5 11-11',book:'M12 6c-3-3-7-3-10-2v15c3-1 7-1 10 2 3-3 7-3 10-2V4c-3-1-7-1-10 2z M12 6v15',arrow:'M3 12h18m-7-7 7 7-7 7',close:'M5 5l14 14M19 5 5 19'};
const icon=t=>{const e=svg('svg',{viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',class:'bwd-icon'});e.append(svg('path',{d:iconPath[t]||iconPath.compass}));return e};
const fmtKm=n=>Math.round(n).toLocaleString('ko-KR')+' km';
const frame={x:25,y:28,w:450,h:670};
function landPath(geojson,project){
 if(!geojson||geojson.type!=='FeatureCollection'||!Array.isArray(geojson.features))throw new TypeError('registered local map required');
 const paths=[];
 for(const feature of geojson.features){const g=feature?.geometry,polys=g?.type==='Polygon'?[g.coordinates]:g?.type==='MultiPolygon'?g.coordinates:[];if(!Array.isArray(polys))continue;
  for(const poly of polys){if(!Array.isArray(poly))continue;let path='';for(const ring of poly){if(!Array.isArray(ring)||ring.length<3||ring.length>100000)continue;
   const points=ring.filter(p=>Array.isArray(p)&&p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1])).map(p=>project({longitude:p[0],latitude:p[1]}));
   if(points.length<3)continue;path+=points.map((p,i)=>(i?'L':'M')+p.map(n=>n.toFixed(2)).join(',')).join(' ')+' Z ';
  }if(path)paths.push(path)}
 }return paths;
}
let counter=0;
/**
 * getContext() is a trusted caller adapter:
 * {verifiedCurrentPortId: string|null, visitedPortIds: string[], goal: string|null, canChooseRoute: boolean}
 * Supply verifiedCurrentPortId only from actual docked/stopped/synced economy, not map clicks or target.
 * onChooseRoute(candidate) must re-check caller state; return {accepted:true} to acknowledge proposal.
 * This selector never starts sailing, moves a ship, changes discoveries, or submits a victory.
 */
export function mountWorldDestinationView({root,landIndex,geojson,getContext,onChooseRoute,onClose=()=>{},catalog=WORLD_PORT_CATALOG,routes=WORLD_ROUTES,getProgression=getWorldProgression,planRoute=planWorldRoute,validateAtlas=validateWorldAtlas,tradeHints=referenceTradeHints,notice=WORLD_NOTICE,regions=[],isRouteOpen=null}={}){
 if(!root?.appendChild||typeof getContext!=='function'||typeof onChooseRoute!=='function')throw new TypeError('root/context/route callback required');
 catalog=normalizePortCatalog(catalog,regions);const byId=new Map(catalog.map(p=>[p.id,p]));if(byId.size!==catalog.length||!catalog.length)throw new Error('invalid port catalogue');
 const anchors=catalog.map(p=>p.anchor).filter(p=>Number.isFinite(p?.latitude)&&Number.isFinite(p?.longitude));if(anchors.length!==catalog.length)throw new Error('invalid port coordinates');
 const minLon=Math.min(...anchors.map(p=>p.longitude)),maxLon=Math.max(...anchors.map(p=>p.longitude)),minLat=Math.min(...anchors.map(p=>p.latitude)),maxLat=Math.max(...anchors.map(p=>p.latitude));const px=Math.max(2,(maxLon-minLon)*.1),py=Math.max(2,(maxLat-minLat)*.1);const bounds={west:Math.max(-180,minLon-px),east:Math.min(180,maxLon+px),south:Math.max(-90,minLat-py),north:Math.min(90,maxLat+py)};
 const project=p=>[frame.x+(p.longitude-bounds.west)/(bounds.east-bounds.west)*frame.w,frame.y+(bounds.north-p.latitude)/(bounds.north-bounds.south)*frame.h],pointString=p=>project(p).map(n=>n.toFixed(2)).join(',');
 const proof=validateAtlas(landIndex);if(!proof.ok)throw new Error('world map validation failed');
 const land=landPath(geojson,project);if(!land.length)throw new Error('empty local map');
 let disposed=false,selected=null,filter='all',region='all',query='',snapshot=null,plan=null,pending=false,ctxError=false;
 const shell=el('section','bwd-overlay');shell.setAttribute('role','dialog');shell.setAttribute('aria-modal','true');shell.setAttribute('aria-label','세계 항해일지 · 목적지 선택');
 const panel=el('div','bwd-panel'),header=el('header','bwd-header'),brand=el('div','bwd-brand'),crest=el('div','bwd-crest');crest.append(icon('compass'));
 const titleBox=el('div'),eyebrow=el('div','bwd-eyebrow','BLUE HORIZON · WORLD ATLAS'),title=el('h2','','세계 항해일지'),sub=el('div','bwd-sub','검증된 게임 항로 · 목적지 선택');titleBox.append(eyebrow,title,sub);brand.append(crest,titleBox);
 const close=button('닫기','close','bwd-close');close.prepend(icon('close'));header.append(brand,close);panel.append(header);
 const current=el('div','bwd-current'),currentIcon=icon('anchor'),currentText=el('div','bwd-current-text'),currentName=el('b',''),currentDesc=el('span'),goalText=el('span','bwd-goal');currentText.append(currentName,currentDesc);current.append(currentIcon,currentText,goalText);panel.append(current);
 const layout=el('div','bwd-layout'),mapCard=el('section','bwd-map-card'),mapTop=el('div','bwd-map-top');mapTop.append(el('h3','','개척 해도'),el('span','','가상 해도 · 실제 항해용 아님'));mapCard.append(mapTop);
 const map=svg('svg',{viewBox:'0 0 500 720',class:'bwd-map',role:'img','aria-label':'Natural Earth 게임 지도 기반 세계 항구 및 경유 노선'});
 const defs=svg('defs'),clip=svg('clipPath',{id:'bwd-clip-'+(++counter)});clip.append(svg('rect',{x:frame.x,y:frame.y,width:frame.w,height:frame.h,rx:5}));defs.append(clip);map.append(defs);
 map.append(svg('rect',{x:0,y:0,width:500,height:720,fill:'#122f3d'}));const chart=svg('g',{'clip-path':'url(#bwd-clip-'+counter+')'});chart.append(svg('rect',{x:frame.x,y:frame.y,width:frame.w,height:frame.h,fill:'#244954'}));
 for(const p of land)chart.append(svg('path',{d:p,class:'bwd-land','fill-rule':'evenodd'}));
 for(const lat of Array.from({length:5},(_,i)=>Math.round(bounds.south+(bounds.north-bounds.south)*i/4))){const a=project({latitude:lat,longitude:bounds.west}),b=project({latitude:lat,longitude:bounds.east});chart.append(svg('path',{d:'M'+a.join(',')+' L'+b.join(','),class:'bwd-gridline'}));map.append(svg('text',{x:frame.x+3,y:a[1]-3,class:'bwd-gridlabel'},Math.abs(lat)+'°'+(lat<0?'S':'N')))}
 for(const lon of Array.from({length:5},(_,i)=>Math.round(bounds.west+(bounds.east-bounds.west)*i/4))){const a=project({latitude:bounds.south,longitude:lon}),b=project({latitude:bounds.north,longitude:lon});chart.append(svg('path',{d:'M'+a.join(',')+' L'+b.join(','),class:'bwd-gridline'}));map.append(svg('text',{x:a[0]+2,y:frame.y+frame.h+15,class:'bwd-gridlabel'},Math.abs(lon)+'°'+(lon<0?'W':'E')))}
 const lineLayer=svg('g'),activeLayer=svg('g'),portLayer=svg('g');chart.append(lineLayer,activeLayer,portLayer);map.append(chart,svg('rect',{x:frame.x,y:frame.y,width:frame.w,height:frame.h,rx:5,fill:'none',stroke:'#a59770','stroke-opacity':.44}));
 const compass=svg('g',{class:'bwd-map-compass',transform:'translate(65 82)'});compass.append(svg('circle',{r:23,fill:'#163341',stroke:'#bba77d'}),svg('path',{d:'M0 -18L5 2 0 -1 -5 2Z',fill:'#e8d1a4'}),svg('path',{d:'M0 18L5 -2 0 1 -5 -2Z',fill:'#80b3b1'}),svg('text',{x:0,y:-27,'text-anchor':'middle',fill:'#e7d7b7','font-size':11},'N'));map.append(compass);
 mapCard.append(map);const legend=el('div','bwd-legend');for(const [c,t] of [['current','현재'],['open','개척 가능'],['visited','발견'],['locked','미개척'],['route','선택 항로']]){const n=el('span','bwd-legend-item');n.append(el('i','bwd-key '+c),el('span','',t));legend.append(n)}mapCard.append(legend);layout.append(mapCard);
 const right=el('section','bwd-content'),listHeader=el('div','bwd-list-header'),listTitle=el('h3','','목적지'),count=el('span','bwd-count'),filters=el('div','bwd-filters');
 const filtersDef={all:'전체',open:'열린 항구',visited:'방문',unvisited:'미방문',locked:'잠김'};for(const [id,t] of Object.entries(filtersDef)){const b=button(t,'filter','bwd-filter');b.dataset.filter=id;filters.append(b)}listHeader.append(listTitle,count);const findBox=el('div','bwd-find'),search=el('input','bwd-search'),regionSelect=el('select','bwd-region');search.type='search';search.placeholder='항구 이름 검색';search.setAttribute('aria-label','항구 검색');regionSelect.setAttribute('aria-label','지역 필터');findBox.append(search,regionSelect);right.append(listHeader,findBox,filters);
 const list=el('div','bwd-port-list');list.setAttribute('aria-label','목적지 목록');right.append(list);
 const detail=el('section','bwd-details'),detailHead=el('div','bwd-detail-head'),detailTitle=el('h3'),detailBadge=el('span','bwd-stage-badge');detailHead.append(detailTitle,detailBadge);
 const story=el('div','bwd-story'),storyTitle=el('b'),storyBody=el('p'),task=el('p','bwd-task');storyTitle.prepend(icon('book'));story.append(storyTitle,storyBody,task);
 const routeBox=el('section','bwd-route'),routeTitle=el('h4','','항로 계획'),routeLine=el('p','bwd-route-line'),routeMeta=el('p','bwd-route-meta'),legList=el('ol','bwd-leg-list');routeBox.append(routeTitle,routeLine,routeMeta,legList);
 const trades=el('div','bwd-trade-hints'),cta=button('항로 선택','choose','bwd-choose');cta.append(icon('arrow'));const status=el('p','bwd-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');detail.append(detailHead,story,routeBox,trades,cta,status);right.append(detail);layout.append(right);panel.append(layout);
 const footer=el('p','bwd-notice',notice);panel.append(footer);shell.append(panel);root.append(shell);
 const key=ctx=>JSON.stringify([ctx.verifiedCurrentPortId,ctx.canChooseRoute,[...ctx.progress.visited].sort(),ctx.goal]);
 function readContext(){
  try{
   const c=getContext();if(!c||!Array.isArray(c.visitedPortIds)||typeof c.canChooseRoute!=='boolean')throw new Error();
   const raw=getProgression(c.visitedPortIds,c.goal??null);if(!raw||!Array.isArray(raw.ports)||!Array.isArray(raw.visited)||!Array.isArray(raw.unlocked))throw new Error();const progress={...raw,ports:raw.ports.filter(p=>byId.has(p.id)).map(p=>({...p,name:byId.get(p.id).name}))},verified=typeof c.verifiedCurrentPortId==='string'&&byId.has(c.verifiedCurrentPortId)&&progress.visited.includes(c.verifiedCurrentPortId)&&progress.unlocked.includes(c.verifiedCurrentPortId)?c.verifiedCurrentPortId:null;
   ctxError=false;return {verifiedCurrentPortId:verified,canChooseRoute:!!verified&&c.canChooseRoute,progress,goal:c.goal??null};
  }catch{ctxError=true;return {verifiedCurrentPortId:null,canChooseRoute:false,progress:getProgression([]),goal:null}}
 }
 function getSelected(){return snapshot.progress.ports.find(p=>p.id===selected)}
 function renderMap(){
  lineLayer.replaceChildren();activeLayer.replaceChildren();portLayer.replaceChildren();
  for(const r of routes){if(!byId.has(r.from)||!byId.has(r.to))continue;const points=[byId.get(r.from).anchor,...(r.via??[]),byId.get(r.to).anchor],open=isRouteOpen?isRouteOpen(r):snapshot.progress.unlocked.includes(r.from)&&snapshot.progress.unlocked.includes(r.to);
   lineLayer.append(svg('polyline',{points:points.map(pointString).join(' '),class:'bwd-map-route '+(open?'open':'locked')}))}
  if(plan?.ok&&plan.waypoints.length>1){activeLayer.append(svg('polyline',{points:plan.waypoints.map(pointString).join(' '),class:'bwd-map-active'}));for(const p of plan.waypoints.slice(1,-1)){const [x,y]=project(p);activeLayer.append(svg('circle',{cx:x,cy:y,r:3.2,class:'bwd-waypoint'}))}}
  for(const p of snapshot.progress.ports){
   const [x,y]=project(byId.get(p.id).anchor),state=p.id===snapshot.verifiedCurrentPortId?'current':p.visited?'visited':p.unlocked?'open':'locked',g=svg('g',{class:'bwd-map-port '+state+(p.id===selected?' selected':''),'data-port':p.id});
   const labelAnchor=x>frame.x+frame.w*.7?'end':'start',dx=labelAnchor==='end'?-9:9,dy=3;
   if(p.id===selected)g.append(svg('circle',{cx:x,cy:y,r:11,class:'bwd-selected-ring'}));g.append(svg('circle',{cx:x,cy:y,r:p.id===snapshot.verifiedCurrentPortId?6.2:4.6}),svg('text',{x:x+dx,y:y+dy,'text-anchor':labelAnchor,class:'bwd-map-port-label'},snapshot.progress.ports.length<=25||p.id===selected||p.id===snapshot.verifiedCurrentPortId?p.name:''));portLayer.append(g);
  }
 }
 function renderList(){
  list.replaceChildren();for(const [id] of Object.entries(filtersDef))filters.querySelector('[data-filter='+id+']').setAttribute('aria-pressed',String(id===filter));
  const entries=snapshot.progress.ports.map(p=>({...byId.get(p.id),...p}));const directory=listPorts({ports:entries,visitedIds:snapshot.progress.visited,unlockedIds:snapshot.progress.unlocked,query,region,status:filter});const items=directory.items;const previous=regionSelect.value;regionSelect.replaceChildren();for(const [id,label] of [['all','모든 지역'],...directory.regions.map(x=>[x,x])]){const o=el('option','',label);o.value=id;regionSelect.append(o)}regionSelect.value=previous||region;
  count.textContent=items.length+'개 항구';
  for(const stage of [...new Set(items.map(p=>p.stage??0))].sort((a,b)=>a-b)){const sub=items.filter(p=>(p.stage??0)===stage);if(!sub.length)continue;const heading=el('div','bwd-stage-heading');heading.append(el('span','','0'+stage),el('span','',stages[stage]??'기타 항구'));list.append(heading);
   for(const p of sub){
    const b=button('','port','bwd-port-row');b.dataset.portId=p.id;b.setAttribute('aria-pressed',String(p.id===selected));
    const state=p.id===snapshot.verifiedCurrentPortId?'current':p.visited?'visited':p.unlocked?'open':'locked';
    const mark=el('span','bwd-port-mark '+state);mark.append(icon(state==='locked'?'lock':state==='visited'?'check':'anchor'));
    const name=el('span','bwd-port-name'),strong=el('b','',p.name),note=el('small','',(p.chapter??p.area??'').replace(/^\d+ · /,''));name.append(strong,note);
    const badge=el('span','bwd-port-status '+state,state==='current'?'현재':state==='visited'?'발견':state==='open'?'개척 가능':'잠김');b.append(mark,name,badge);list.append(b);
   }
  }
  if(!items.length)list.append(el('p','bwd-empty','해당 항구가 없습니다.'));
 }
 function refreshDetail(){
  const p=getSelected();plan=null;trades.replaceChildren();legList.replaceChildren();if(!p){cta.disabled=true;return}
  detailTitle.textContent=p.name;detailBadge.textContent=(p.stage?'단계 '+p.stage+' · ':'')+(p.visited?'발견 완료':p.unlocked?'개척 가능':'미개척');detailBadge.dataset.status=p.unlocked?'open':'locked';
  storyTitle.replaceChildren(icon('book'),document.createTextNode(p.chapter??p.name));storyBody.textContent=p.story??'';task.textContent=p.task??'';
  if(!p.unlocked){routeLine.textContent='아직 항로가 열리지 않았습니다.';routeMeta.textContent=p.lockReason||('선행 발견: '+(p.missing??[]).map(id=>byId.get(id)?.name||id).join(' · '));cta.disabled=true;status.textContent=p.lockReason||'선행 항구에 실제 입항 후 선택할 수 있습니다.'}
  else if(!snapshot.canChooseRoute){routeLine.textContent='현재 정박이 확인되지 않았습니다.';routeMeta.textContent='항구에 입항해 현재 위치가 확인되면 출항 항로를 선택할 수 있습니다.';cta.disabled=true;status.textContent=ctxError?'현재 게임 상태를 읽을 수 없습니다.':'항해 중에는 항로 선택을 사용할 수 없습니다.'}
  else if(p.id===snapshot.verifiedCurrentPortId){routeLine.textContent='현재 정박 중인 항구입니다.';routeMeta.textContent='다른 개척 가능 항구를 선택하세요.';cta.disabled=true;status.textContent=''}
  else{
   plan=planRoute(landIndex,{from:snapshot.verifiedCurrentPortId,to:p.id,visitedPortIds:snapshot.progress.visited});
   if(!plan.ok){routeLine.textContent='확인된 항로가 없습니다.';routeMeta.textContent='현재 지도/개척 상태에서 항로를 선택할 수 없습니다.';cta.disabled=true;status.textContent='지도 검사 실패 또는 개척 잠금'}
   else{routeLine.textContent=plan.ports.map(id=>byId.get(id).name).join(' → ');routeMeta.textContent=fmtKm(plan.distanceKm)+' · 경유점 '+Math.max(0,plan.waypoints.length-2)+'개 · 검증된 게임 지도 노선';
    for(const id of plan.routeIds){const r=proof.routes.find(x=>x.id===id),li=el('li','',(r?.title??id)+' · '+fmtKm(r?.distanceKm??0));legList.append(li)}
    const hints=tradeHints(snapshot.verifiedCurrentPortId,p.id,5);if(hints.length){trades.append(el('h4','','시세 참고 · 5개 기준'));for(const h of hints.slice(0,2)){const row=el('div','bwd-trade-row');row.append(el('span','',h.name),el('b','','+'+h.referenceProfit.toLocaleString('ko-KR')+' 예상 동전'));trades.append(row)}trades.append(el('small','','초기 기준 시세입니다. 실제 정산은 항구 시장에서 다시 확인.'))}
    cta.disabled=pending;status.textContent='항로 선택만 진행합니다. 실제 이동·입항은 별도 검증됩니다.';
   }
  }
  renderMap();
 }
 function refresh(){if(disposed)return;snapshot=readContext();shell.dataset.canChoose=String(snapshot.canChooseRoute);shell.dataset.currentPort=snapshot.verifiedCurrentPortId||'';
  const p=byId.get(snapshot.verifiedCurrentPortId);currentName.textContent=p?p.name+' · 현재 정박 확인':'현재 정박 미확인';currentDesc.textContent='발견 '+snapshot.progress.visited.length+'/'+catalog.length+' · 열린 항구 '+snapshot.progress.unlocked.length;
  goalText.textContent='목표 '+(goals[snapshot.goal]||'미선택');goalText.title=snapshot.progress.goalHint;
  if(!selected||!byId.has(selected))selected=snapshot.progress.next?.[0]??snapshot.progress.unlocked.find(id=>id!==snapshot.verifiedCurrentPortId)??catalog[0].id;
  renderList();refreshDetail();shell.dataset.selectedPort=selected;
 }
 function select(id){if(!byId.has(id)||disposed)return;selected=id;refresh()}
 async function choose(){
  if(disposed||pending||!plan?.ok||cta.disabled)return;
  const priorKey=key(snapshot),next=readContext();if(key(next)!==priorKey||!next.canChooseRoute){snapshot=next;refresh();status.textContent='현재 위치 또는 개척 상태가 변경되었습니다. 항로를 다시 확인하세요.';return}
  const fresh=planRoute(landIndex,{from:next.verifiedCurrentPortId,to:selected,visitedPortIds:next.progress.visited});
  if(!fresh.ok){refresh();status.textContent='항로 재검사 실패. 선택하지 않았습니다.';return}
  pending=true;cta.disabled=true;status.textContent='항로 선택을 확인하는 중입니다.';
  try{const accepted=await onChooseRoute(structuredClone({...fresh,from:next.verifiedCurrentPortId,to:selected}));if(!disposed){pending=false;refresh();status.textContent=accepted?.accepted===true?'항로 선택 확인. 실제 출항과 이동은 별도입니다.':'항로가 적용되지 않았습니다.';shell.dataset.routeAcknowledged=String(accepted?.accepted===true)}}
  catch{if(!disposed){pending=false;refresh();status.textContent='항로 선택 처리 실패. 이동하지 않았습니다.';shell.dataset.routeAcknowledged='false'}}
 }
 function click(e){const b=e.target.closest('button[data-action]');if(!b||b.disabled)return;const a=b.dataset.action;if(a==='port')select(b.dataset.portId);else if(a==='filter'&&Object.hasOwn(filtersDef,b.dataset.filter)){filter=b.dataset.filter;renderList()}else if(a==='choose')void choose();else if(a==='close')onClose()}
 function keydown(e){if(e.key==='Escape'){e.stopPropagation();onClose()}}
 search.addEventListener('input',()=>{query=search.value;renderList()});regionSelect.addEventListener('change',()=>{region=regionSelect.value;renderList()});shell.addEventListener('click',click);shell.addEventListener('keydown',keydown);refresh();close.focus({preventScroll:true});
 return Object.freeze({refresh,select,close:()=>onClose(),destroy(){if(disposed)return;disposed=true;shell.removeEventListener('click',click);shell.removeEventListener('keydown',keydown);shell.remove()},get selectedPort(){return selected},get proposal(){return plan?.ok?structuredClone(plan):null}});
}
