const reasons={future_feature:'조선소 구현 후 제공',research_busy:'다른 연구 진행 중',prerequisite_required:'선행 연구 필요',insufficient_gold:'금화 부족',not_enough_time:'남은 기간 부족',match_ended:'항해 기간 종료',research_stale_quote:'정보가 변경되었습니다. 다시 확인하세요.'};
const fmt=n=>{const s=Math.max(0,Math.ceil(n/1000)),d=Math.floor(s/86400),h=Math.floor(s/3600)%24,m=Math.floor(s/60)%60;return [d&&d+'일',h&&h+'시간',m&&m+'분',s<60&&s+'초'].filter(Boolean).join(' ')||'0초';};
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
export function mountResearchView(host,{getView,start,onClose}){
 if(!host||![getView,start,onClose].every(x=>typeof x==='function'))throw Error('research_adapter_required');
 const layer=el('section','bh-research');layer.setAttribute('role','dialog');layer.setAttribute('aria-modal','true');layer.setAttribute('aria-label','항해 연구');
 const header=el('header'),title=el('h2','','항해 연구'),close=el('button','','닫기');close.type='button';close.addEventListener('click',onClose);header.append(title,close);
 const notice=el('p','bh-research-notice','가상 시간 기준 연구 · 로컬 싱글 기록 · 온라인 서버 동기화 아님');
 const stats=el('p','bh-research-stats'),list=el('div','bh-research-catalog'),message=el('p','bh-research-message');message.setAttribute('aria-live','polite');
 layer.append(header,notice,stats,list,message);host.append(layer);
 let busy=false,visible=true,renderKey='';
 function refresh(){
  if(!visible)return;let v;try{v=getView();}catch{message.textContent='연구 상태를 불러오지 못했습니다.';return;}
  stats.textContent='보유 금화 '+v.gold.toLocaleString()+' · 완료 '+v.unlocks.length+'/'+v.techs.length;
  const key=JSON.stringify(v.techs.map(t=>[t.id,t.status,t.reason,v.revision,v.ledgerRevision]));
  if(key!==renderKey){
   renderKey=key;list.replaceChildren();
   for(const t of v.techs){
    const card=el('article','bh-research-card');card.dataset.tech=t.id;
    card.append(el('span','bh-research-track',t.track),el('h3','',t.label),el('p','',t.description),el('p','bh-research-cost','금화 '+t.gold+' · 가상 '+t.worldHours+'시간'));
    const status=el('span','bh-research-status'),bar=el('progress');bar.max=1;bar.value=t.progress;bar.setAttribute('aria-label',t.label+' 진행률');card.append(status,bar);
    const b=el('button','',t.status==='available'?'연구 시작':t.status==='completed'?'완료':t.status==='researching'?'연구 중':'잠김');b.type='button';b.disabled=t.status!=='available';
    b.addEventListener('click',async()=>{
     if(busy)return;busy=true;b.disabled=true;message.textContent='';
     try{
      // Current view captured only for quote; actual reducer rechecks all state.
      await start({techId:t.id,expectedRevision:v.revision,expectedLedgerRevision:v.ledgerRevision,expectedGold:t.gold,commandId:crypto.randomUUID()});
      message.textContent='연구를 시작했습니다.';
     }catch(e){message.textContent=reasons[e?.code]||'연구를 시작하지 못했습니다.';}finally{busy=false;renderKey='';refresh();}
    });
    card.append(b);list.append(card);
   }
  }
  for(const t of v.techs){const card=[...list.children].find(c=>c.dataset.tech===t.id);if(!card)continue;card.querySelector('.bh-research-status').textContent=t.status==='completed'?'완료 · 기술 해금':t.status==='researching'?'남은 시간 '+fmt(t.remainingMs):t.reason?reasons[t.reason]:'예상 '+fmt(t.durationMs);card.querySelector('progress').value=t.progress;}
 }
 function destroy(){visible=false;clearInterval(timer);layer.remove();}
 const timer=setInterval(refresh,1000);refresh();close.focus();return {refresh,destroy};
}
