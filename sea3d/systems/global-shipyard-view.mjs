import {mountJoseonPreview} from './joseon-model.mjs';
const el=(doc,tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const btn=(doc,text,id)=>{const b=el(doc,'button','bh-global-button',text);b.type='button';b.dataset.shipyardAction=id;return b};
const reasons={era_locked:'시대 제한',region_locked:'지역 제한',research_required:'연구 미완료',permit_required:'현지 조선소 허가 필요',insufficient_gold:'금화 부족',already_owned:'현재 기함',already_granted:'허가 보유',flagship_unavailable:'기함 운항 불가'};
const labels={coast_navigation:'연안 항법',regional_shipwright:'현지 조선술',fleet_management:'함대 관리'};
const reasonList=r=>r.map(x=>reasons[x]??x).join(' · ');
export function mountGlobalShipyard({root,portName,yearLabel,allShips,getView,onQuote,onCommit,onClose,mobile}){
 const d=root.ownerDocument,modal=el(d,'section','bh-global-panel bh-shipyard');modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-label','조선 지역 조선소');
 const header=el(d,'header','bh-global-header'),title=el(d,'h2','','지역 선박 · '+portName),close=btn(d,'닫기','close');header.append(title,close);modal.append(header,el(d,'p','bh-global-sub',yearLabel),el(d,'p','bh-global-note','게임 금화로 기함을 교체하는 지역 조선소 후보. 실제 조선 선박 3D 도감. 다른 지역 선박은 견본만 표시. 운영·멀티·서버 저장 미연결.'));
 const info=el(d,'p','bh-global-note'),permit=btn(d,'조선소 허가 신청 180금화','permit'),msgs=el(d,'p','bh-global-note');msgs.setAttribute('role','status');
 const previewArea=el(d,'section','bh-ship-preview');previewArea.hidden=true;const canvas=el(d,'canvas','bh-ship-canvas');canvas.setAttribute('aria-label','지역 선박 3D 미리보기');const modelStatus=el(d,'p','bh-global-note');previewArea.append(canvas,modelStatus);
 const content=el(d,'div','bh-global-choices'),confirm=btn(d,'확정','confirm');confirm.hidden=true;
 modal.append(info,permit,msgs,previewArea,content,confirm);root.append(modal);
 let quote=null,busy=false,preview=null,dead=false,previewEpoch=0;
 function render(){
  if(dead)return;let view;try{view=getView()}catch{msgs.textContent='정박과 현재 항해 상태를 확인하세요.';return;}
  info.textContent='잔액 '+view.balance+'금화 · 현지 허가 '+(view.permit?'보유':'미보유')+' · 기함 '+view.flagshipClass+' · 연구 '+(view.research.map(x=>labels[x]??x).join(', ')||'미완료');
  permit.disabled=busy||!view.permitOk;permit.textContent=view.permit?'조선소 허가 보유':'조선소 허가 신청 180금화'+(!view.permitOk?' · '+reasonList(view.permitReasons):'');
  content.replaceChildren();
  for(const s of allShips){
   const offer=view.offers.find(o=>o.id===s.id),card=el(d,'article','bh-global-ship');card.dataset.shipId=s.id;card.append(el(d,'strong','',s.name),el(d,'p','',s.role));
   if(offer){
    card.append(el(d,'small','',s.year+'년 이후 · '+offer.price+'금화 · '+(offer.ok?'교체 가능':reasonList(offer.reasons))));
    const show=btn(d,'3D 모델 보기','preview-'+s.id),buy=btn(d,'기함 교체 견적','buy-'+s.id);show.disabled=busy;buy.disabled=busy||!offer.ok;
    show.onclick=async()=>{const call=++previewEpoch;previewArea.hidden=false;modelStatus.textContent='지역 모델 불러오는 중…';try{preview??=mountJoseonPreview(canvas,{mobile});const r=await preview.show(s.id);if(r&&!dead&&call===previewEpoch)modelStatus.textContent=s.name+' · '+(r.lod?'모바일 경량':'상세')+' 모델 · 도감 미리보기';}catch{if(call===previewEpoch&&!dead)modelStatus.textContent='모델을 불러오지 못했습니다. 기존 함대는 유지됩니다.';}};
    buy.onclick=()=>request('purchase',s.id);card.append(show,buy);
   }else card.append(el(d,'small','','카탈로그 견본 · 모델/구매 미연결'));
   content.append(card);
  }
  confirm.hidden=!quote;confirm.disabled=busy;
 }
 function request(type,target){if(busy)return;try{quote=onQuote({type,target});msgs.textContent=(type==='permit'?'현지 허가 신청':'기함 교체')+' 비용 '+quote.price+'금화. 확정해야 차감됩니다.';}catch(e){quote=null;msgs.textContent='견적 실패 · '+String(e.message??e);}render();}
 permit.onclick=()=>request('permit','joseon_shipwright');
 confirm.onclick=async()=>{if(busy||!quote)return;busy=true;render();try{const outcome=await onCommit(quote);msgs.textContent=outcome.receipt.type==='permit'?'허가 취득 완료 · 잔액 '+outcome.balance+'금화':'기함 교체 완료 · 잔액 '+outcome.balance+'금화';quote=null;}catch(e){msgs.textContent='실행 실패 · 기존 함대와 잔액 보존 · '+String(e.message??e);quote=null;}finally{busy=false;render();}};
 close.onclick=()=>{if(!busy)onClose()};render();
 return {destroy(){dead=true;previewEpoch++;preview?.destroy();modal.remove()}};
}
