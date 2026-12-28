/** Local fictional city contest UI. The existing territory-turns engine is the sole result authority. */
import {TERRITORY_ORDERS,TERRITORY_RULES,availableOrders,createRoundCollector,createTerritoryResult} from './territory-turns.mjs';
const KO=Object.freeze({
 defend:['방어·안정화','준비도 회복'],negotiate:['협상','신뢰와 지지'],support:['지역 지원','지역 지지 상승'],
 petition:['외교 요청','통제 경쟁력'],rest:['정비','비용 없음 · 자원 회복'],withdraw:['후퇴','경쟁 종료']
});
const REASON=Object.freeze({threshold:'통제 점수 기준 도달',round_limit:'최대 라운드 도달',withdrawal:'한 측의 후퇴',both_withdrew:'양측 후퇴'});
const node=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e;};
const add=(parent,tag,cls,txt)=>{const e=node(tag,cls,txt);parent.append(e);return e;};
const orderText=o=>KO[o]?.[0]||'—';
const hash=(n,s)=>{let a=n>>>0;for(let i=0;i<s.length;i++)a=Math.imul(a^s.charCodeAt(i),16777619)>>>0;return a>>>0};
/** Deterministic local NPC/player auto choice only, never resolves competition. */
export function chooseTerritoryOrder(state,side){
 const avail=availableOrders(state,side).filter(x=>x.available&&x.order!=='withdraw').map(x=>x.order);
 const own=state.sides[side];if(!avail.includes('rest'))throw new Error('no fallback');
 if(own.resources<2)return 'rest';
 const preference=own.resources<5?['rest','defend','negotiate','petition']:
  own.support<55?['support','negotiate','defend','petition','rest']:
  own.trust<55?['negotiate','support','petition','defend','rest']:
  own.readiness<45?['defend','rest','negotiate','support','petition']:
  ['petition','support','negotiate','defend','rest'];
 const choices=preference.filter(x=>avail.includes(x));const r=hash(state.seed,side+':'+state.contestId+':'+state.round);
 return choices[r%Math.min(choices.length,3)]||'rest';
}
/**
 * Mount disposable local-only UI.
 * onResult(result, finalState) receives the engine's completion record exactly once.
 * onRetry(previousResult) may return a new active contest (fresh ID, current world version).
 * No economy or world ownership writes; parent must validate trusted result/version/ledger.
 */
export function mountTerritoryView(container,{contest,title='도시 통제권 경쟁',playerSide='challenger',roundDurationMs=12000,
 gameHoursPerRound=6,onResult=()=>{},onRetry=null,onClose=()=>{}}={}){
 if(!(container instanceof HTMLElement))throw new TypeError('mount container required');
 if(!['challenger','incumbent'].includes(playerSide))throw new TypeError('invalid player side');
 if(!Number.isInteger(roundDurationMs)||roundDurationMs<1000||roundDurationMs>120000)throw new RangeError('invalid round duration');
 if(!Number.isInteger(gameHoursPerRound)||gameHoursPerRound<1||gameHoursPerRound>72)throw new RangeError('invalid game time');
 if(typeof onResult!=='function'||typeof onClose!=='function'||onRetry!==null&&typeof onRetry!=='function')throw new TypeError('invalid callback');
 function validActive(s){
  if(!s||s.status!=='active')throw new TypeError('active contest required');
  availableOrders(s,playerSide); // rules validate the snapshot
  return JSON.parse(JSON.stringify(s));
 }
 let state=validActive(contest),auto=false,selected=null,disposed=false,reported=false,finishedResult=null,collector=null,
  startAt=0,deadlineAt=0,timer=0,interval=0,callbackError=false,retryBusy=false;
 const rivalSide=playerSide==='challenger'?'incumbent':'challenger';const seenContestIds=new Set([state.contestId]);
 const panel=node('section','bhtv');panel.setAttribute('aria-label','도시 통제권 경쟁');
 const top=add(panel,'header','bhtv-header'),heading=add(top,'div','bhtv-title');
 add(heading,'div','bhtv-eyebrow','BLUE HORIZON · 지역 전략');add(heading,'h2','',String(title));
 const roundBox=add(top,'div','bhtv-roundbox'),roundText=add(roundBox,'strong','bhtv-round'),clock=add(roundBox,'span','bhtv-clock');
 const stats=add(panel,'div','bhtv-stats'),mine=add(stats,'article','bhtv-side bhtv-own'),rival=add(stats,'article','bhtv-side bhtv-rival');
 const mkSide=(el,name)=>{const h=add(el,'h3','',name),resources=add(el,'b','bhtv-resource'),metrics=add(el,'div','bhtv-metrics');return {h,resources,metrics};};
 const mineUI=mkSide(mine,'우리 측'),rivalUI=mkSide(rival,'NPC 상대');
 const control=add(panel,'div','bhtv-control'),controlTop=add(control,'div','bhtv-control-label');
 add(controlTop,'span','','기존 통제권');const balance=add(controlTop,'strong','');add(controlTop,'span','','도전 측');
 const meter=add(control,'div','bhtv-meter');meter.setAttribute('role','meter');meter.setAttribute('aria-valuemin','-100');meter.setAttribute('aria-valuemax','100');
 const marker=add(meter,'i','');
 const actionArea=add(panel,'section','bhtv-actions'),actionHead=add(actionArea,'div','bhtv-actionhead');
 add(actionHead,'h3','','명령 선택');const autoButton=add(actionHead,'button','bhtv-auto','자동 OFF');autoButton.type='button';autoButton.dataset.action='auto';autoButton.setAttribute('aria-pressed','false');
 const grid=add(actionArea,'div','bhtv-orders'),buttons=new Map();
 for(const [order,spec] of Object.entries(TERRITORY_ORDERS)){
  const b=add(grid,'button','bhtv-order');b.type='button';b.dataset.order=order;b.setAttribute('aria-label',KO[order].join(' · ')+' · '+(spec.cost?'자원 '+spec.cost:'무료'));
  add(b,'b','',KO[order][0]);add(b,'span','',KO[order][1]);add(b,'small','',spec.cost?'자원 '+spec.cost:'무료');
  if(order==='withdraw')b.classList.add('bhtv-withdraw');buttons.set(order,b);
 }
 const status=add(panel,'p','bhtv-status');status.setAttribute('role','status');
 const summary=add(panel,'section','bhtv-last');add(summary,'h3','','직전 라운드 결과');const history=add(summary,'div','bhtv-history');
 const footer=add(panel,'footer','bhtv-footer'),lockButton=add(footer,'button','bhtv-primary','명령 확정');
 lockButton.type='button';lockButton.dataset.action='lock';
 const resultPanel=add(panel,'section','bhtv-result');resultPanel.hidden=true;
 const badge=add(resultPanel,'p','bhtv-result-badge'),resultTitle=add(resultPanel,'h3',''),resultDetails=add(resultPanel,'p','');
 const resultNotice=add(resultPanel,'p','bhtv-result-notice','로컬 판정 완료 · 세계 소유권은 상위 시스템이 별도 검증합니다.');
 const endButtons=add(resultPanel,'div','bhtv-end-buttons'),retry=add(endButtons,'button','bhtv-secondary','재도전 요청'),close=add(endButtons,'button','bhtv-primary','돌아가기');
 retry.type='button';retry.dataset.action='retry';close.type='button';close.dataset.action='close';
 container.append(panel);

 const now=()=>Math.floor(performance.now());
 function clearTimers(){if(timer){clearTimeout(timer);timer=0;}if(interval){clearInterval(interval);interval=0;}}
 const frozenSnapshot=()=>JSON.parse(JSON.stringify(state));
 function renderSide(ui,side,label){const s=state.sides[side];ui.h.textContent=label+' · '+s.factionId;
  ui.resources.textContent='자원 '+s.resources;ui.metrics.textContent='지지 '+s.support+'  ·  신뢰 '+s.trust+'  ·  준비 '+s.readiness;}
 function updateClock(){
  if(disposed)return;const left=state.status==='active'?Math.max(0,deadlineAt-now()):0;
  clock.textContent=state.status==='active'?Math.ceil(left/1000)+'초 · 턴 '+gameHoursPerRound+'시간':'판정 완료';
  panel.dataset.remainingMs=String(left);
 }
 function render(){
  const ended=state.status==='finished',locked=collector?.status().submitted.includes(playerSide)||false;
  panel.dataset.phase=ended?'finished':locked?'locked':'selecting';panel.dataset.round=String(state.round);
  roundText.textContent='라운드 '+state.round+' / '+state.maxRounds;updateClock();
  renderSide(mineUI,playerSide,'우리 측');renderSide(rivalUI,rivalSide,'NPC 상대');
  balance.textContent='통제 '+(state.control>0?'+':'')+state.control;
  meter.setAttribute('aria-valuenow',String(state.control));marker.style.left=((state.control+100)/2)+'%';
  const avail=new Map(availableOrders(state,playerSide).map(x=>[x.order,x.available]));
  for(const [order,b] of buttons){
   const chosen=selected===order;b.setAttribute('aria-pressed',String(chosen));
   b.disabled=ended||locked||auto||!avail.get(order);b.classList.toggle('bhtv-picked',chosen);
  }
  autoButton.disabled=ended;autoButton.setAttribute('aria-pressed',String(auto));autoButton.textContent='자동 '+(auto?'ON':'OFF');
  lockButton.disabled=ended||locked||auto||!selected||!avail.get(selected);
  lockButton.textContent=locked?'명령 봉인됨':selected?'명령 확정 · '+orderText(selected):'명령 확정';
  status.textContent=ended?'경쟁 종료':locked?'양측 명령 봉인 완료 · 마감 때 함께 공개됩니다.':'NPC 명령 제출 완료 · 우리 명령을 선택하세요. 시간 초과 시 정비.';
  const last=state.history.at(-1);
  history.replaceChildren();
  if(last){
   const info=add(history,'span','',last.round+'턴 · 우리: '+orderText(last.orders[playerSide])+' / NPC: '+orderText(last.orders[rivalSide]));
   const d=last.controlAfter-last.controlBefore;add(history,'b','', '통제 '+(d>=0?'+':'')+d+' · 비용 '+last.spent[playerSide]);
   if(last.timedOut.length)add(history,'small','','시간초과: '+last.timedOut.map(x=>x===playerSide?'우리':'NPC').join(', '));
  }else add(history,'span','','아직 공개된 명령 없음');
  resultPanel.hidden=!ended;actionArea.hidden=ended;footer.hidden=ended;
  if(ended&&finishedResult){
   panel.dataset.outcome=state.outcome.winner;
   const winner=state.outcome.winner,win=winner===playerSide,draw=winner==='draw';
   badge.textContent=draw?'동률':win?'승리':'패배';
   resultTitle.textContent=draw?'무승부':win?'경쟁 승리':'경쟁 패배';
   resultDetails.textContent=REASON[state.outcome.reason]+' · '+(finishedResult.ownerChanged?'통제권 변경 제안':'기존 통제권 유지')+' · '+state.round+'턴 / 게임 시간 '+(state.round*gameHoursPerRound)+'시간';
   resultNotice.textContent=callbackError?'판정 결과 전달 실패 · 세계 상태 변경 여부를 상위 화면에서 확인하세요.':'로컬 판정 완료 · 세계 소유권은 상위 시스템이 별도 검증합니다.';
   retry.disabled=!onRetry||retryBusy;retry.textContent=retryBusy?'재도전 확인 중…':onRetry?'재도전 요청':'재도전은 상위 화면에서';
  }
 }
 function lockSelection(){
  if(disposed||state.status!=='active'||!selected||collector.status().submitted.includes(playerSide))return false;
  if(now()>=deadlineAt){resolveAtDeadline();return false;}
  try{collector.submit(playerSide,{order:selected},Math.max(startAt,now()));render();return true;}
  catch{status.textContent='선택을 저장하지 못했습니다. 이번 라운드 상태를 다시 확인하세요.';return false;}
 }
 function resolveAtDeadline(){
  if(disposed||state.status!=='active')return;
  const t=now();if(t<deadlineAt){timer=setTimeout(resolveAtDeadline,Math.max(1,deadlineAt-t));return;}
  clearTimers();const next=collector.resolve(Math.max(deadlineAt,t));if(!next)throw new Error('engine did not resolve at deadline');
  state=next;
  if(state.status==='finished'){
   finishedResult=createTerritoryResult(state);
   if(!reported){
    reported=true;try{
     const resultId=finishedResult.resultId,r=onResult(finishedResult,frozenSnapshot());
     if(r&&typeof r.then==='function')r.catch(()=>{if(!disposed&&finishedResult?.resultId===resultId){callbackError=true;render()}});
    }catch{callbackError=true;}
   }
   render();
  }else beginRound();
 }
 function beginRound(){
  clearTimers();selected=null;startAt=now();deadlineAt=startAt+roundDurationMs;
  collector=createRoundCollector(state,{openedAt:startAt,deadlineAt});
  // NPC selection fixed from original snapshot before any player input.
  collector.submit(rivalSide,{order:chooseTerritoryOrder(state,rivalSide)},startAt);
  render();
  if(auto){selected=chooseTerritoryOrder(state,playerSide);lockSelection();}
  timer=setTimeout(resolveAtDeadline,roundDurationMs);
  interval=setInterval(updateClock,100);
 }
 for(const [order,b] of buttons)b.addEventListener('click',()=>{
  if(b.disabled)return;selected=order;render();
 });
 lockButton.addEventListener('click',lockSelection);
 autoButton.addEventListener('click',()=>{
  if(state.status!=='active')return;auto=!auto;render();
  if(auto&&!collector.status().submitted.includes(playerSide)){
   selected=chooseTerritoryOrder(state,playerSide);lockSelection();
  }
 });
 retry.addEventListener('click',async()=>{
  if(disposed||!onRetry||retryBusy||!finishedResult)return;
  const previous=finishedResult;retryBusy=true;render();
  try{
   const next=await onRetry(previous);
   if(disposed)return;
   const fresh=validActive(next);
   if(seenContestIds.has(fresh.contestId)||fresh.territoryId!==previous.territoryId||fresh.round!==1)
    throw new Error('retry needs new contest ID and same territory');
   seenContestIds.add(fresh.contestId);state=fresh;auto=false;reported=false;finishedResult=null;callbackError=false;retryBusy=false;delete panel.dataset.outcome;beginRound();
  }catch{
   retryBusy=false;if(!disposed){render();resultNotice.textContent='재도전할 수 없습니다. 상위 세계 상태를 확인하세요.';}
  }
 });
 close.addEventListener('click',()=>{
  if(disposed||state.status!=='finished')return;
  const r=finishedResult;destroy();onClose(r);
 });
 function destroy(){if(disposed)return;disposed=true;clearTimers();panel.remove();}
 beginRound();
 return Object.freeze({destroy,getState:frozenSnapshot,
  getView:()=>({state:frozenSnapshot(),phase:panel.dataset.phase,auto,selected,submitted:collector?.status().submitted||[],
   result:finishedResult,remainingMs:Math.max(0,deadlineAt-now()),roundDurationMs,gameHoursPerRound})});
}

