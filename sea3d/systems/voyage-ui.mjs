/* Independent Blue Horizon voyage UI. View-only adapter: no simulation, network or save authority. */
import {formatCoordinates,normalizeBearing} from './navigation.mjs';
const GOALS={discovery:['발견','새로운 장소 최초 방문'],wealth:['부','보유 금화 잔액'],trade_profit:['무역 이익','실현된 무역 순이익'],naval_power:['해상 세력','선체 상태에 따른 함대 전력·항구 지배']};
const MODES={port:'정박',sailing:'항해 중',anchored:'정선',combat:'전투 중',finished:'항해 종료'};
const WEATHER={clear:'맑음',storm:'폭풍',typhoon:'태풍','high-waves':'높은 파도',fog:'안개',reef:'암초','strong-current':'강한 해류'};
const WARNING={none:'평온',watch:'주의',warning:'경고',danger:'위험'};
const STRATEGY={normal:'정상 항해','reef-sails':'돛 줄이기',detour:'우회',anchor:'정선',shelter:'피항'};
const ADVICE={'reef-sails':'돛을 줄이세요',detour:'위험 해역을 우회하세요',shelter:'안전 항구로 피항하세요',column:'종렬을 고려하세요','slow-down':'감속하세요',lookout:'견시를 강화하세요','correct-heading':'방향을 보정하세요','no-safe-harbor':'안전한 항구가 없습니다',resupply:'보급이 필요합니다'};
const DIRECTIONS=['N','NE','E','SE','S','SW','W','NW'];
const num=(x,d=0)=>typeof x==='number'&&Number.isFinite(x)?x.toLocaleString('ko-KR',{maximumFractionDigits:d}):'—';
const pct=x=>typeof x==='number'&&Number.isFinite(x)?Math.max(0,Math.min(100,x)):null;
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
const put=(node,text)=>{text=String(text??'—');if(node.textContent!==text)node.textContent=text};
function button(label,action,cls='bh-btn'){const e=el('button',cls,label);e.type='button';if(action)e.dataset.action=action;return e}
export function headingLabel(radians){if(!Number.isFinite(radians))return '—';const deg=normalizeBearing(radians*180/Math.PI);return String(Math.round(deg)%360).padStart(3,'0')+'° '+DIRECTIONS[Math.round(deg/45)%8]}
export function coordinateLabel(position){try{return formatCoordinates(position,2,{locale:'en'})}catch{return '좌표 확인 중'}}
export function remainingLabel(ms){if(!Number.isSafeInteger(ms)||ms<0)return '—';const mins=Math.ceil(ms/60000),d=Math.floor(mins/1440),h=Math.floor(mins%1440/60);return d>0?d+'일 '+h+'시간':h>0?h+'시간 '+mins%60+'분':mins+'분'}
function metric(label){const box=el('div','bh-metric'),key=el('span','',label),value=el('strong','','—');box.append(key,value);return {box,value}}
function bar(label){const box=el('div','bh-meter'),title=el('span','',label),value=el('strong','','—'),track=el('progress');track.max=100;track.setAttribute('aria-label',label);box.append(title,value,track);return {box,value,track}}
function meterSet(m,value){const p=pct(value);if(p===null){m.track.removeAttribute('value');put(m.value,'—')}else{m.track.value=p;put(m.value,num(value,1)+'%')}m.box.dataset.level=p===null?'unknown':p<=20?'danger':p<=45?'watch':'normal'}
/**
 * adapter.getSnapshot() returns latest trusted snapshot; dispatch(action) does actual
 * work, never interpreted as success until getSnapshot reports it. subscribe optional.
 */
export function mountVoyageUI(root,adapter,{title='푸른 수평선',subtitle='독립 항해 · 싱글플레이',autoRefreshMs=250}={}){
 if(!root?.append||typeof adapter?.getSnapshot!=='function'||typeof adapter?.dispatch!=='function')throw new TypeError('voyage_adapter_required');
 const ui=el('section','bh-voyage-ui');ui.setAttribute('aria-label','항해 조작 화면');root.append(ui);
 const upper=el('div','bh-upper');ui.append(upper);const hud=el('header','bh-hud'),brand=el('div','bh-brand'),tag=el('span','bh-eyebrow',subtitle),name=el('h1','',title),mode=el('span','bh-mode','—');brand.append(tag,name);hud.append(brand,mode);upper.append(hud);
 const top=el('div','bh-top');const coords=metric('위치'),heading=metric('방향'),speed=metric('속도'),goalProgress=metric('목표 / 남은 기간');top.append(coords.box,heading.box,speed.box,goalProgress.box);upper.append(top);
 const alert=el('div','bh-alert');alert.setAttribute('role','status');const alertText=el('strong'),advice=el('span');alert.append(alertText,advice);upper.append(alert);
 const details=el('details','bh-details');details.open=typeof matchMedia==='function'&&matchMedia('(min-width:900px) and (min-height:620px)').matches;const summary=el('summary','', '함대 상태 · 항해 정보'),panel=el('div','bh-detail-body');const hull=bar('선체'),supply=bar('보급'),weatherInfo=el('p','bh-detail-line'),forecast=el('p','bh-detail-line'),course=el('p','bh-detail-line'),fleet=el('div','bh-fleet'),note=el('p','bh-note','게임용 가상 기상과 대략적 해도입니다. 실제 항해에 사용할 수 없습니다.');panel.append(hull.box,supply.box,weatherInfo,forecast,course,fleet,note);details.append(summary,panel);upper.append(details);
 const error=el('p','bh-feedback');error.setAttribute('role','status');error.hidden=true;ui.append(error);
 const controls=el('nav','bh-controls');controls.setAttribute('aria-label','항해 조작');const navigation=el('div','bh-steer-row'),left=button('◀ 좌현','left'),sail=button('출항','sail','bh-btn bh-primary'),right=button('우현 ▶','right');left.setAttribute('aria-label','좌현 조타');right.setAttribute('aria-label','우현 조타');navigation.append(left,sail,right);
 const actionRow=el('div','bh-action-row'),formation=button('진형','formation'),map=button('세계 지도','map'),combat=button('전투 준비 중','combat'),room=button('장소','room'),port=button('항구','port'),strategyLabel=el('label','bh-strategy'),strategies=el('select');strategies.setAttribute('aria-label','항해 전략');for(const [id,label] of Object.entries(STRATEGY)){const opt=el('option','',label);opt.value=id;strategies.append(opt)}strategyLabel.append(strategies);actionRow.append(strategyLabel,formation,map,combat,room,port);controls.append(navigation,actionRow);ui.append(controls);
 const overlay=el('section','bh-start');overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-labelledby','bh-voyage-start-title');const startCard=el('div','bh-start-card');const kicker=el('p','bh-eyebrow','BLUE HORIZON · SINGLE PLAYER'),startTitle=el('h2','','새 항해의 시작');startTitle.id='bh-voyage-start-title';const intro=el('p','bh-note','목표와 기간을 선택하세요. 선택 후 실제 게임 규칙으로 항해를 시작합니다.'),goals=el('fieldset','bh-goals'),goalLegend=el('legend','','승리 목표');goals.append(goalLegend);
 const durations=el('fieldset','bh-periods'),periodLegend=el('legend','','경기 기간');durations.append(periodLegend);const durationHint=el('p','bh-note','기간은 규칙 엔진의 경기 시간 기준입니다. 게임 내 항해일과 다를 수 있습니다.'),startMessage=el('p','bh-start-message'),start=button('항해 시작','start','bh-btn bh-primary bh-start-btn');startCard.append(kicker,startTitle,intro,goals,durations,durationHint,startMessage,start);overlay.append(startCard);ui.append(overlay);
 const result=el('div','bh-result');result.hidden=true;result.setAttribute('role','status');ui.append(result);
 let snap=null,disposed=false,pending=false,held=0,heldPointer=null,goalChosen=null,durationChosen=null,choiceSignature='',fleetSignature='',lastError='',steeringAvailable=true;
 function displayError(message){lastError=String(message||'요청을 완료하지 못했습니다.');put(error,lastError);error.hidden=false;if(!overlay.hidden)put(startMessage,lastError)}
 function clearError(){lastError='';error.hidden=true;put(error,'')}
 function command(action,{busy=false}={}){
  if(disposed)return Promise.resolve(false);
  if(busy&&pending)return Promise.resolve(false);
  if(busy){pending=true;start.disabled=true;start.setAttribute('aria-busy','true')}
  clearError();
  try{return Promise.resolve(adapter.dispatch(action)).then(value=>{
    if(value===false||value?.ok===false){displayError(value?.message||'현재 사용할 수 없습니다.');return false}
    render();return true
  }).catch(e=>{displayError(e?.message||'요청을 완료하지 못했습니다.');render();return false}).finally(()=>{if(busy){pending=false;start.removeAttribute('aria-busy');render()}})}
  catch(e){displayError(e?.message||'요청을 완료하지 못했습니다.');if(busy){pending=false;start.removeAttribute('aria-busy')}render();return Promise.resolve(false)}
 }
 function release(){if(held!==0){held=0;heldPointer=null;void command({type:'steer',direction:0})}}
 function hold(direction,pointerId=null){if(!steeringAvailable||held!==0)return;held=direction;heldPointer=pointerId;void command({type:'steer',direction})}
 function configureChoices(v,capabilities){
  const offered=(v?.goals||[]).filter(g=>Object.hasOwn(GOALS,g.id)),allowed=Array.isArray(capabilities?.goals)?capabilities.goals:[],periods=(v?.availableDurationDays||[]).filter(d=>[7,30].includes(d));
  const signature=JSON.stringify([offered.map(g=>[g.id,g.target]),allowed,periods,capabilities?.goalReasons||{}]);if(signature===choiceSignature)return;choiceSignature=signature;
  const enabled=offered.filter(g=>allowed.includes(g.id));if(!enabled.some(g=>g.id===goalChosen))goalChosen=enabled.find(g=>g.id==='discovery')?.id??enabled[0]?.id??null;if(!periods.includes(durationChosen))durationChosen=periods.includes(7)?7:periods[0]??null;
  goals.replaceChildren(goalLegend);for(const g of offered){const l=el('label','bh-goal-option'),i=el('input');i.type='radio';i.name='bh-goal';i.value=g.id;i.checked=goalChosen===g.id;i.disabled=!allowed.includes(g.id);const description=el('span'),h=el('strong','',GOALS[g.id][0]),p=el('small','',GOALS[g.id][1]+(Number.isFinite(g.target)?' · 목표 '+num(g.target):''));description.append(h,p);if(i.disabled)description.append(el('small','bh-unavailable',capabilities?.goalReasons?.[g.id]||'현재 플레이에서는 준비 중'));l.append(i,description);i.addEventListener('change',()=>{goalChosen=i.value;refreshStart()});goals.append(l)}
  durations.replaceChildren(periodLegend);for(const d of periods){const l=el('label','bh-period'),i=el('input');i.type='radio';i.name='bh-duration';i.value=String(d);i.checked=durationChosen===d;l.append(i,el('span','',d+'일'));i.addEventListener('change',()=>{durationChosen=d;refreshStart()});durations.append(l)}
 }
 function refreshStart(){start.disabled=pending||goalChosen===null||durationChosen===null;put(startMessage,lastError||(start.disabled?'지원하는 항해 목표와 기간을 확인하세요.':'선택한 목표로 시작합니다.'))}
 function render(){
  if(disposed)return;try{snap=adapter.getSnapshot()||{}}catch(e){displayError('항해 상태를 읽지 못했습니다.');return}
  const v=snap.victory,cap=snap.capabilities||{},phase=v?.phase;const active=phase==='running'&&snap.mode!=='finished',isCombat=snap.mode==='combat';const modal=phase!=='running'&&phase!=='finished';
  if(overlay.hidden===modal){overlay.hidden=!modal;if(modal)release()}
  controls.inert=modal||phase==='finished';details.inert=modal||phase==='finished';hud.inert=modal;top.inert=modal;
  if(modal){configureChoices(v,cap);refreshStart()}
  const wx=snap.weather||{},weather=wx.weather||{},warning=Object.hasOwn(WARNING,wx.warningLevel)?wx.warningLevel:'unknown';
  put(mode,MODES[snap.mode]||'상태 확인 중');mode.dataset.mode=snap.mode||'unknown';
  put(coords.value,coordinateLabel(snap.position));put(heading.value,headingLabel(snap.headingRadians));
  put(speed.value,typeof snap.speedKnots==='number'?num(snap.speedKnots,1)+' kn':'—');
  put(goalProgress.value,v?.goal?((GOALS[v.goal]?.[0]||'목표')+' '+num(v.selectedScore)+'/'+num(v.target)+' · '+remainingLabel(v.clock?.remainingMs)+(v.goalReached?' · 달성':'')):'목표 선택 전');
  alert.dataset.level=warning;put(alertText,weather.kind&&WEATHER[weather.kind]?(WARNING[warning]||'확인 중')+' · '+WEATHER[weather.kind]:'기상 확인 중');
  const tips=Array.isArray(wx.advice)?wx.advice.map(x=>ADVICE[x]).filter(Boolean).join(' · '):'';put(advice,tips||'');advice.hidden=!tips;
  const ships=Array.isArray(snap.ships)?snap.ships:[], flagship=ships.find(x=>x.id===snap.flagshipId)||ships[0];
  const supplyPercent=typeof flagship?.supplies==='number'&&typeof flagship?.supplyCapacity==='number'&&flagship.supplyCapacity>0?flagship.supplies/flagship.supplyCapacity*100:null;
  meterSet(hull,flagship?.hull);meterSet(supply,supplyPercent);if(supplyPercent===null&&Number.isFinite(flagship?.supplies))put(supply.value,num(flagship.supplies,1)+' 잔여');
  put(summary,'함대 상태 · 선체 '+(Number.isFinite(flagship?.hull)?num(flagship.hull)+'%':'—')+' · 보급 '+(supplyPercent===null?(Number.isFinite(flagship?.supplies)?num(flagship.supplies)+' 잔여':'—'):num(supplyPercent)+'%'));
  put(weatherInfo,weather.kind?('파도 '+num(wx.fictionalWaveHeight,1)+' m · 시야 '+(Number.isFinite(wx.visibility)?num(wx.visibility*100)+'%':'—')+' · 이동효과 '+(Number.isFinite(wx.speedMultiplier)?num(wx.speedMultiplier*100)+'%':'—')):'기상 데이터 대기');
  const fc=Array.isArray(snap.forecast)?snap.forecast.filter(x=>x?.forecast===true).slice(0,3):[];put(forecast,fc.length?'예보 · '+fc.map(x=>(WEATHER[x.kind]||'미확인')+' '+(WARNING[x.warningLevel]||'')).join(' → '):'예보 없음');
  const route=snap.route||{}, anchor={land_or_coast:'육지/해안 경고',near_coast:'연안 접근','offshore_map_water':'외해 지도상 수역',unknown:'지도 검사 미확인'}[route.anchorStatus]||'지도 검사 미확인';
  const dest=route.destinationName?route.destinationName+' · '+num(route.distanceKm,1)+' km · 방위 '+num(route.bearingDeg)+'°':'목적지 미설정';put(course,dest+' · '+anchor+(route.blocked?' · 경로 차단':''));
  const newFleetSig=JSON.stringify(ships.map(s=>[s.id,s.label,s.hull,s.supplies,s.disabled]));
  if(newFleetSig!==fleetSignature){fleetSignature=newFleetSig;fleet.replaceChildren();for(const s of ships){const line=el('div','bh-ship');line.append(el('span','',s.label||s.id),el('small','',s.disabled?'운항 불가':'선체 '+num(s.hull,1)+'% · 보급 '+num(s.supplies,1)));fleet.append(line)}}
  const sailing=snap.mode==='sailing',allowedSail=active&&!isCombat&&cap.sailing===true,allowedSteer=active&&!isCombat&&cap.steering===true;
  steeringAvailable=allowedSteer;if(!allowedSteer)release();left.disabled=right.disabled=!allowedSteer;sail.disabled=!allowedSail;put(sail,sailing?'정선':'출항');sail.setAttribute('aria-pressed',String(sailing));
  formation.disabled=!active||cap.formation!==true;put(formation,snap.formation==='column'?'진형 · 종렬':snap.formation==='line'?'진형 · 횡렬':'진형');
  map.disabled=cap.map!==true;room.disabled=!active||cap.location!==true;port.disabled=!active||cap.port!==true;combat.disabled=!active||cap.combat!==true;put(combat,isCombat?'전투 종료':cap.combat===true?'전투 진입':'전투 준비 중');
  strategies.disabled=!active||isCombat||!Array.isArray(cap.strategies)||cap.strategies.length===0;for(const o of strategies.options)o.disabled=!cap.strategies?.includes(o.value);if(Object.hasOwn(STRATEGY,snap.strategy))strategies.value=snap.strategy;
  result.hidden=phase!=='finished';if(phase==='finished')put(result,v.won===true?'항해 종료 · 목표 달성':v.won===false?'항해 종료 · 목표 미달':'항해 종료 · 결과 확인 중');
 }
 const startAction=()=>{if(goalChosen!==null&&durationChosen!==null)void command({type:'start',goal:goalChosen,durationDays:durationChosen},{busy:true})};
 start.addEventListener('click',startAction);sail.addEventListener('click',()=>void command({type:'setSailing',sailing:snap?.mode!=='sailing'}));formation.addEventListener('click',()=>void command({type:'setFormation',formation:snap?.formation==='line'?'column':'line'}));map.addEventListener('click',()=>void command({type:'openMap'}));combat.addEventListener('click',()=>void command({type:'setCombat',combat:snap?.mode!=='combat'}));room.addEventListener('click',()=>void command({type:'openLocation'}));port.addEventListener('click',()=>void command({type:'openPort'}));strategies.addEventListener('change',()=>void command({type:'setStrategy',strategy:strategies.value}));
 for(const [b,d] of [[left,-1],[right,1]]){
  b.addEventListener('pointerdown',e=>{if(b.disabled||e.button!==0)return;e.preventDefault();try{b.setPointerCapture(e.pointerId)}catch{}hold(d,e.pointerId)});
  for(const kind of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(kind,e=>{if(heldPointer===e.pointerId)release()});
  b.addEventListener('keydown',e=>{if([' ','Enter'].includes(e.key)&&!e.repeat){e.preventDefault();hold(d)}});b.addEventListener('keyup',e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();release()}});
 }
 const blur=()=>release(),visibility=()=>{if(document.hidden)release()},keyDown=e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key)||e.repeat||e.ctrlKey||e.altKey||e.metaKey||!steeringAvailable||!overlay.hidden||e.target?.closest?.('input,select,textarea,button,[contenteditable]'))return;e.preventDefault();hold(e.key==='ArrowLeft'?-1:1)},keyUp=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)&&heldPointer===null)release()};
 window.addEventListener('blur',blur);document.addEventListener('visibilitychange',visibility);window.addEventListener('keydown',keyDown);window.addEventListener('keyup',keyUp);
 const unsubscribe=typeof adapter.subscribe==='function'?adapter.subscribe(render):null,timer=typeof unsubscribe==='function'?null:setInterval(render,Math.max(100,autoRefreshMs));render();
 return {element:ui,update:render,unmount(){if(disposed)return;release();disposed=true;if(timer!==null)clearInterval(timer);if(typeof unsubscribe==='function')unsubscribe();window.removeEventListener('blur',blur);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('keydown',keyDown);window.removeEventListener('keyup',keyUp);ui.remove()}};
}
