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
export function allowedLocationActions(snapshot){const resolved=resolveLocationMenu(snapshot);if(!resolved)return [];return DEFINITIONS[resolved.kind].actions.map(([id,label,description])=>({id,label,description,available:snapshot.capabilities?.[id]?.available===true,reason:safeText(snapshot.capabilities?.[id]?.reason,'현재 게임 기능이 연결되지 않았습니다.')}))}
function recordLines(result){if(!Array.isArray(result?.lines))return[];return result.lines.slice(0,30).filter(x=>typeof x==='string').map(x=>x.slice(0,800))}
export function mountLocationMenu(root,adapter,{onOpen,onClose,autoRefreshMs=350,assetBase=new URL('../assets/location/',import.meta.url).href}={}){
 if(!root?.append||typeof adapter?.getSnapshot!=='function'||typeof adapter?.dispatch!=='function')throw new TypeError('location_menu_adapter_required');
 const dialog=el('section','bh-location-menu');dialog.hidden=true;dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','bh-location-title');
 const image=el('div','bh-location-art');image.setAttribute('aria-hidden','true');const shade=el('div','bh-location-shade');const shell=el('div','bh-location-shell'),header=el('header','bh-location-header'),brand=el('div','bh-location-brand'),eyebrow=el('span','bh-location-eyebrow','BLUE HORIZON · LOCATION'),h=el('h2','','장소');h.id='bh-location-title';brand.append(eyebrow,h);const close=el('button','bh-location-close','닫기 ✕');close.type='button';close.setAttribute('aria-label','장소 메뉴 닫기');header.append(brand,close);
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
  menu.replaceChildren();for(const action of actions){const b=el('button','bh-location-action');b.type='button';b.dataset.action=action.id;b.disabled=busy||!action.available;const text=el('span','bh-location-action-copy');text.append(el('strong','',action.label),el('small','',action.description));if(!action.available)text.append(el('small','bh-location-unavailable',action.reason));const arrow=el('span','bh-location-chevron',action.available?'›':'—');arrow.setAttribute('aria-hidden','true');b.append(text,arrow);b.addEventListener('click',()=>void act(action.id));menu.append(b)}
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
