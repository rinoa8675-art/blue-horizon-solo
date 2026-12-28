/* Context-sensitive location menu; UI only, not an ownership authority or game reducer. */
const DEFINITIONS=Object.freeze({
 cabin:Object.freeze({title:'선장실',subtitle:'해상 · 선내 지휘',description:'해도를 펼치고 항해 기록과 함대를 관리합니다.',asset:'captain-cabin.webp',actions:[
  ['chart','항해 해도','지도·진로·해역 정보'],['journal','항해 일지','항해 기록과 발견 내역'],['fleet','함대 관리','선박·선원·진형 상태'],['inventory','보급 및 화물','식량·자재·적재량'],['repair','선내 응급 수리','선체 보수와 필요한 자재'],['research','항해 연구','항법·선박 기술 개발']]}),
 inn:Object.freeze({title:'여관 숙소',subtitle:'마을 · 항구 체류',description:'항구에 도착했습니다. 휴식하고 다음 항해를 준비합니다.',asset:'inn-room.webp',actions:[
  ['rest','휴식','체력·피로 회복과 숙박'],['hiring','선원 모집','항해사·선원 고용'],['rumours','소문과 정보','항로·발견·의뢰 정보'],['market','시장 방문','교역품과 보급품'],['portActivities','항구 활동','선박 정비와 항구 시설'],['territoryContest','도시 점령전','도시 통제권 경쟁']]}),
 estate:Object.freeze({title:'나의 저택',subtitle:'점령 지역 · 영지 관리',description:'확인된 소유 지역의 운영과 발전을 관리합니다.',asset:'owned-estate.webp',actions:[
  ['management','영지 관리','영지 상태와 운영 정책'],['holdings','보유 자산','지역·시설·수익 현황'],['taxes','세금 및 회계','정산된 세금과 공금'],['development','지역 개발','시설 건설과 투자']]}),
});
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(v);
const revision=v=>Number.isSafeInteger(v)&&v>=0;
const safeText=(s,fallback='—')=>typeof s==='string'&&s.trim()?s.slice(0,250):fallback;
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
// Original line pictograms; adjacent text remains the accessible button name.
const locIconPaths={"chart":"M3 5l6-2 6 3 6-2v15l-6 2-6-3-6 2Z M9 3v15 M15 6v15","journal":"M5 3h13v18H5a2 2 0 0 1 0-4h13 M8 3v14 M11 7h4 M11 10h4","fleet":"M12 3v13 M11 4L4 14h7 M14 7l6 7h-6 M3 18l3 3h12l3-3","inventory":"M3 8l9-5 9 5v12H3Z M3 8l9 5 9-5 M12 13v7 M8 5l9 5","repair":"M4 20l8-8 M13 3a6 6 0 0 0-5 7l-5 5 4 4 5-5a6 6 0 0 0 7-5l-4 1-3-3Z","research":"M4 4h6l2 2 2-2h6v15h-6l-2 2-2-2H4Z M12 6v15 M7 9h2 M15 9h2","rest":"M3 19V7 M3 14h18v5 M3 17h18 M8 14v-3a3 3 0 0 1 6 0v3 M14 11h4a3 3 0 0 1 3 3","hiring":"M9 4a3 3 0 1 0 0 6a3 3 0 1 0 0-6Z M3 20v-3a6 6 0 0 1 12 0v3 M18 10v8 M14 14h8","rumours":"M3 5h13v10H8l-5 4Z M9 8h4 M7 11h6 M17 9h4v8l-3-2","market":"M4 9h16l-2-5H6Z M5 9v12h14V9 M8 21v-7h5v7 M15 14h2","portActivities":"M3 21h18 M4 17c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 M8 13V6l4-3 4 3v7 M8 8h8","territoryContest":"M3 21h18 M5 21V8l4 3V5l3 3 3-3v6l4-3v13 M10 16h4v5","management":"M4 21h16 M6 21V9l6-5 6 5v12 M9 12h6 M10 16h4v5 M12 4V2","holdings":"M3 7l9-4 9 4-9 4Z M3 12l9 4 9-4 M3 17l9 4 9-4","taxes":"M5 7c0-2 3-3 7-3s7 1 7 3-3 3-7 3-7-1-7-3Z M5 7v5c0 2 3 3 7 3s7-1 7-3V7 M5 12v5c0 2 3 3 7 3s7-1 7-3v-5","development":"M3 21h18 M5 21V11h5v10 M14 21V4h5v17 M15 8h3 M15 12h3 M15 16h3 M6 15h3","close":"M6 6l12 12 M18 6L6 18","arrow":"M9 6l6 6-6 6","lock":"M7 11V8a5 5 0 0 1 10 0v3 M5 11h14v9H5Z M12 15v2"};
function locIcon(id,cls='bh-location-icon',doc=document){const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('class',cls);svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');const p=doc.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',locIconPaths[id]||locIconPaths.arrow);p.setAttribute('fill','none');p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','1.65');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');svg.append(p);return svg}

/** All evidence must be supplied by the trusted game reducer/server adapter, never URL/query/DOM.
 * Unknown location cannot be made a port by the UI. In multiplayer the server rechecks ownership
 * and current location before any action; this function only selects visible menu. */
export function resolveLocationMenu(snapshot){
 const l=snapshot?.location,actor=snapshot?.actorId;
 if(!validId(actor)||!l||l.confirmed!==true||!validId(l.id)||!revision(l.revision)||!['sea','port','town','territory'].includes(l.kind))return null;
 const owner=snapshot.ownership;
 const owns=l.kind!=='sea'&&owner?.confirmed===true&&owner.status==='owned'&&owner.locationId===l.id&&owner.ownerId===actor&&revision(owner.revision);
 const kind=l.kind==='sea'?'cabin':owns?'estate':l.kind==='port'||l.kind==='town'?'inn':null;
 if(!kind)return null;
 return Object.freeze({kind,actorId:actor,locationId:l.id,locationKind:l.kind,locationRevision:l.revision,ownerRevision:owns?owner.revision:null,label:safeText(l.label,DEFINITIONS[kind].title)});
}
const key=x=>x?JSON.stringify([x.kind,x.actorId,x.locationId,x.locationKind,x.locationRevision,x.ownerRevision]):'';
export function allowedLocationActions(snapshot){const resolved=resolveLocationMenu(snapshot);if(!resolved)return [];return [...DEFINITIONS[resolved.kind].actions,...(resolved.kind!=='cabin'&&snapshot.capabilities?.research?.available===true?[['research','항해 연구','기술 연구 및 진행 상태']]:[]),...(resolved.kind!=='cabin'&&snapshot.capabilities?.bank?.available===true?[['bank','항구 은행','게임 금화 예금·대출·상환']]:[]),...(resolved.kind!=='cabin'&&snapshot.capabilities?.shipCatalog?.available===true?[['shipCatalog','지역 선박 도감','시대와 지역별 해금 조건']]:[])].map(([id,label,description])=>({id,label,description,available:snapshot.capabilities?.[id]?.available===true,reason:safeText(snapshot.capabilities?.[id]?.reason,'현재 게임 기능이 연결되지 않았습니다.')}))}
function recordLines(result){if(!Array.isArray(result?.lines))return[];return result.lines.slice(0,30).filter(x=>typeof x==='string').map(x=>x.slice(0,800))}
export function mountLocationMenu(root,adapter,{onOpen,onClose,autoRefreshMs=350,assetBase=new URL('../assets/location/',import.meta.url).href}={}){
 if(!root?.append||typeof adapter?.getSnapshot!=='function'||typeof adapter?.dispatch!=='function')throw new TypeError('location_menu_adapter_required');
 const dialog=el('section','bh-location-menu');dialog.hidden=true;dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','bh-location-title');
 const image=el('div','bh-location-art');image.setAttribute('aria-hidden','true');const shade=el('div','bh-location-shade');const shell=el('div','bh-location-shell'),header=el('header','bh-location-header'),brand=el('div','bh-location-brand'),eyebrow=el('span','bh-location-eyebrow','BLUE HORIZON · LOCATION'),h=el('h2','','장소');h.id='bh-location-title';brand.append(eyebrow,h);const close=el('button','bh-location-close','닫기');close.type='button';close.prepend(locIcon('close'));close.setAttribute('aria-label','장소 메뉴 닫기');header.append(brand,close);
 const content=el('div','bh-location-content'),intro=el('section','bh-location-intro'),contextLine=el('p','bh-location-context'),desc=el('p','bh-location-description'),stats=el('dl','bh-location-stats'),panel=el('section','bh-location-panel'),panelTitle=el('h3','','이 장소의 활동'),menu=el('div','bh-location-actions'),feedback=el('div','bh-location-feedback'),feedbackTitle=el('h4'),feedbackList=el('ul');feedback.setAttribute('role','status');feedback.hidden=true;feedback.append(feedbackTitle,feedbackList);panel.append(panelTitle,menu,feedback);intro.append(contextLine,desc,stats);content.append(intro,panel);shell.append(header,content);dialog.append(image,shade,shell);root.append(dialog);
 let disposed=false,visible=false,previousFocus=null,busy=false,epoch=0,contextKey='',signature='',context=null,unsubscribe=null,timer=null;
 function get(){try{return adapter.getSnapshot()||{}}catch{return {}}}
 function clearResult(){feedback.hidden=true;feedbackTitle.textContent='';feedbackList.replaceChildren()}
 function showResult(title,lines=[],error=false){feedback.hidden=false;feedback.dataset.error=error?'true':'false';feedbackTitle.textContent=title;feedbackList.replaceChildren();for(const line of lines)feedbackList.append(el('li','',line))}
 function render(){
  if(!visible||disposed)return;const snapshot=get(),next=resolveLocationMenu(snapshot),nextKey=key(next);
  if(nextKey!==contextKey){contextKey=nextKey;context=next;signature='';busy=false;++epoch;clearResult()}
  if(!next){dialog.dataset.location='unknown';image.style.backgroundImage='none';image.dataset.asset='';h.textContent='장소 확인 중';contextLine.textContent='현재 위치 또는 소유 정보가 확인되지 않았습니다.';desc.textContent='정확한 위치 정보가 도착하면 가능한 메뉴를 표시합니다.';stats.replaceChildren();menu.replaceChildren();return}
  const d=DEFINITIONS[next.kind],actions=allowedLocationActions(snapshot);
  dialog.dataset.location=next.kind;const uri=new URL(d.asset,assetBase).href;if(image.dataset.asset!==uri){image.dataset.asset=uri;image.style.backgroundImage='url("'+uri+'")'}h.textContent=d.title;eyebrow.textContent='BLUE HORIZON · '+d.subtitle;contextLine.textContent=next.label;desc.textContent=d.description;
  const shown=Array.isArray(snapshot.summary)?snapshot.summary.filter(x=>x&&typeof x.label==='string'&&['string','number'].includes(typeof x.value)).slice(0,8):[];
  const sig=JSON.stringify([nextKey,actions,busy,shown]);if(sig===signature)return;signature=sig;
  stats.replaceChildren();for(const row of shown){const item=el('div','bh-location-stat');item.append(el('dt','',safeText(row.label)),el('dd','',safeText(String(row.value))));stats.append(item)}
  menu.replaceChildren();for(const action of actions){const b=el('button','bh-location-action');b.type='button';b.dataset.action=action.id;b.disabled=busy||!action.available;const text=el('span','bh-location-action-copy');text.append(el('strong','',action.label),el('small','',action.description));if(!action.available)text.append(el('small','bh-location-unavailable',action.reason));const icon=el('span','bh-location-icon-frame');icon.append(locIcon(action.id));const arrow=locIcon(action.available?'arrow':'lock','bh-location-chevron');b.append(icon,text,arrow);b.addEventListener('click',()=>void act(action.id));menu.append(b)}
 }
 async function act(id){
  if(!visible||disposed||busy)return;const snapshot=get(),latest=resolveLocationMenu(snapshot),permission=allowedLocationActions(snapshot).find(x=>x.id===id);
  if(key(latest)!==contextKey||!permission?.available){render();showResult('현재 사용할 수 없습니다.',[permission?.reason||'위치 또는 소유 정보가 변경되었습니다.'],true);return}
  busy=true;signature='';const call=++epoch;showResult('처리 중…');render();
  try{
   const reply=await adapter.dispatch({type:'locationMenu',action:id,context:{...latest}});
   if(disposed||!visible||call!==epoch||key(resolveLocationMenu(get()))!==contextKey){render();return}
   if(reply?.ok===false||reply===false){showResult('작업을 완료하지 못했습니다.',[safeText(reply?.message,'게임 상태를 다시 확인하세요.')],true)}
   else if(reply?.panel){showResult(safeText(reply.panel.title,'결과'),recordLines(reply.panel))}
   else if(reply?.message){showResult(safeText(reply.message))}
   else{clearResult()} // No fabricated success if engine returns no result.
  }catch(e){if(!disposed&&visible&&call===epoch)showResult('작업을 완료하지 못했습니다.',[safeText(e?.message,'다시 확인해 주세요.')],true)}
  finally{if(!disposed&&visible&&call===epoch){busy=false;signature='';render()}}
 }
 function open(){if(disposed||visible)return;previousFocus=document.activeElement;visible=true;dialog.hidden=false;contextKey='';signature='';image.dataset.asset='';render();onOpen?.();close.focus()}
 function shut(){if(!visible)return;visible=false;dialog.hidden=true;++epoch;busy=false;contextKey='';signature='';clearResult();onClose?.();if(previousFocus?.isConnected&&typeof previousFocus.focus==='function')previousFocus.focus()}
 close.addEventListener('click',shut);
 function keyboard(e){if(!visible)return;if(e.key==='Escape'){e.preventDefault();shut();return}if(e.key==='Tab'){const nodes=[...dialog.querySelectorAll('button:not([disabled])')];if(nodes.length===0)return;if(e.shiftKey&&document.activeElement===nodes[0]){e.preventDefault();nodes.at(-1).focus()}else if(!e.shiftKey&&document.activeElement===nodes.at(-1)){e.preventDefault();nodes[0].focus()}}}
 window.addEventListener('keydown',keyboard);
 if(typeof adapter.subscribe==='function')unsubscribe=adapter.subscribe(render);if(typeof unsubscribe!=='function')timer=setInterval(render,Math.max(100,autoRefreshMs));
 return {element:dialog,open,close:shut,update:render,get visible(){return visible},unmount(){if(disposed)return;shut();disposed=true;if(typeof unsubscribe==='function')unsubscribe();if(timer!==null)clearInterval(timer);window.removeEventListener('keydown',keyboard);dialog.remove()}};
}
