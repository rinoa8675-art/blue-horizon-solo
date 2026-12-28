/** Start mode / immediate next-leg picker / ship preview. The full atlas search is separate. */
import {GLOBAL_START_PORTS,GLOBAL_SCENARIOS} from './global-campaign.mjs';
const el=(doc,tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const button=(doc,text,action)=>{const b=el(doc,'button','bh-global-button',text);b.type='button';if(action)b.dataset.globalAction=action;return b};
export function mountGlobalModeControls(host,{getSnapshot,dispatch}){
 const doc=host.ownerDocument,old=host.querySelector('.bh-campaign-option'),card=host.querySelector('.bh-start-card');
 if(!old||!card)throw Error('global_start_ui_missing');
 const section=el(doc,'section','bh-global-start'),label=el(doc,'label','bh-period bh-global-check'),input=el(doc,'input');input.type='checkbox';input.setAttribute('aria-label','세계 항해 모드');
 label.append(input,el(doc,'span','','세계 항해 · 98항구 후보'));section.append(label);
 const options=el(doc,'div','bh-global-options');const era=el(doc,'select'),start=el(doc,'select');
 era.setAttribute('aria-label','세계 항해 시대');start.setAttribute('aria-label','세계 항해 출발 항구');
 for(const p of GLOBAL_SCENARIOS){const o=el(doc,'option','',p.label);o.value=p.id;era.append(o)}
 for(const p of GLOBAL_START_PORTS){const o=el(doc,'option','',p.label);o.value=p.id;start.append(o)}
 const l1=el(doc,'label','','시대 선택'),l2=el(doc,'label','','출발 항구');l1.append(era);l2.append(start);options.append(l1,l2);
 const status=el(doc,'p','bh-global-note');status.setAttribute('role','status');section.append(options,status);old.after(section);
 const brand=host.querySelector('.bh-brand'),badge=el(doc,'span','bh-global-time');badge.hidden=true;brand?.append(badge);
 let busy=false,error='';
 function refresh(){const s=getSnapshot(),g=s.globalCampaign;const mode=s.campaign==='global';
  if(!busy)input.checked=mode;options.hidden=!mode;input.disabled=busy||g?.loading===true;era.disabled=start.disabled=busy;
  if(mode&&g&&!busy){era.value=g.scenarioId;start.value=g.startPortId;}
  badge.hidden=!mode;badge.textContent=mode?(g?.yearLabel??'세계 시간')+' · 로컬 세션':'';
  status.textContent=error||(mode?((g?.portCount??0)+'개 시대별 항구 · 7/30일 로컬 세션 · 20년 표시(가속 시간). 클라우드 수동 저장 후보 · 멀티 미연결.'):g?.loading?'세계 지도를 불러오는 중…':'지역 3D 외형은 기존 임시 모델을 사용합니다.');
 }
 async function send(action){busy=true;error='';refresh();try{const r=await dispatch(action);if(r===false||r?.ok===false)error=r?.message||'선택하지 못했습니다.';}catch{error='세계 항해 설정을 읽지 못했습니다.';}finally{busy=false;refresh();}}
 input.onchange=()=>void send({type:'setCampaign',campaign:input.checked?'global':'classic'});
 era.onchange=start.onchange=()=>void send({type:'setGlobalOptions',scenarioId:era.value,startPortId:start.value});
 const timer=setInterval(refresh,250);refresh();return {update:refresh,destroy(){clearInterval(timer);section.remove();badge.remove()}};
}
export function mountGlobalRoutePicker({root,portId,portName,choices,yearLabel,selectedTo,onChooseRoute,onClose,onOpenAtlas=null}){
 const d=root.ownerDocument,o=el(d,'section','bh-global-panel');o.setAttribute('role','dialog');o.setAttribute('aria-label','세계 항해 인접 항로');o.setAttribute('aria-modal','true');
 const header=el(d,'header','bh-global-header'),h=el(d,'h2','','세계 항해 · 다음 항구'),close=button(d,'닫기','close');header.append(h,close);o.append(header,el(d,'p','bh-global-sub',(portName||'정박 전')+' · '+yearLabel),el(d,'p','bh-global-note','확인된 인접 항로만 선택할 수 있습니다. 항구에 입항한 다음 출항하세요. 전체 항구 검색에서 지역과 방문 상태를 확인할 수 있습니다.'));
 if(onOpenAtlas){const atlas=button(d,'전체 항구 검색','global-search');atlas.onclick=onOpenAtlas;o.append(atlas)}
 const content=el(d,'div','bh-global-choices'),s=el(d,'p','bh-global-note');s.setAttribute('role','status');o.append(content,s);
 if(!portId||!choices.length)content.append(el(d,'p','','먼저 항구에 정박한 뒤 항로를 선택하세요.'));
 for(const r of choices){const b=button(d,r.name+' · '+Math.round(r.distanceKm)+' km','route-'+r.to);b.dataset.portId=r.to;b.setAttribute('aria-pressed',String(r.to===selectedTo));b.onclick=()=>{
   const outcome=onChooseRoute({from:portId,to:r.to,routeId:r.id});
   if(outcome?.accepted){s.textContent=r.name+' 항로 선택 완료 · 출항 버튼을 누르세요.';for(const x of content.querySelectorAll('button'))x.setAttribute('aria-pressed',String(x===b));}
   else s.textContent='현재 위치 또는 항로를 다시 확인하세요.';
  };content.append(b)}
 close.onclick=onClose;root.append(o);return {destroy(){o.remove()}};
}
export function mountGlobalShipPreview({root,title,yearLabel,ships,onClose}){
 const d=root.ownerDocument,o=el(d,'section','bh-global-panel');o.setAttribute('role','dialog');o.setAttribute('aria-label','지역 선박 도감');o.setAttribute('aria-modal','true');
 const header=el(d,'header','bh-global-header'),h=el(d,'h2','','지역 선박 도감 · '+title),close=button(d,'닫기','close-ship');header.append(h,close);o.append(header,el(d,'p','bh-global-sub',yearLabel),el(d,'p','bh-global-note','도감 미리보기 · 실제 구매·현재 함대 교체·지역 3D 모델 연동 전입니다. 초기 시대 잠금 선종은 표시하지 않습니다.'));
 const area=el(d,'div','bh-global-choices');o.append(area);
 if(!ships.length)area.append(el(d,'p','','이 항구에서는 표시 가능한 선박 견본이 없습니다.'));
 for(const s of ships){const card=el(d,'article','bh-global-ship');card.dataset.shipId=s.id;card.append(el(d,'strong','',s.name),el(d,'p','',s.role),el(d,'p','',s.offer.ok?'카탈로그 조건 충족 · 구매 미연결':'해금 조건 · '+[s.research.length?'연구: '+s.research.join(', '):null,s.permit?'현지 허가: '+s.permit:null].filter(Boolean).join(' / ')),el(d,'small','',s.year+'년 이후 · 가격 견본 '+s.priceCredits+'금화 · 모델 연결 전'));area.append(card);}
 close.onclick=onClose;root.append(o);return {destroy(){o.remove()}};
}
