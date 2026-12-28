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
const put=(node,text)=>{text=String(text??'—');const target=node.querySelector?.(':scope > .bh-btn-label')||node;if(target.textContent!==text)target.textContent=text};

// Original line pictograms; adjacent text remains the accessible button name.
const bhIconPaths={"left":"M15 5l-7 7 7 7 M20 5l-7 7 7 7","right":"M9 5l7 7-7 7 M4 5l7 7-7 7","sail":"M12 3v15 M11 4L4 16h7 M14 6l6 10h-6 M3 19l3 2h12l3-2","anchor":"M12 5v15 M8 7h8 M4 12v3c0 3 4 5 8 5s8-2 8-5v-3 M4 12l-2 2 M20 12l2 2 M12 3a2 2 0 1 0 0 4a2 2 0 1 0 0-4Z","formation":"M12 3l3 5-3 2-3-2Z M5 13l3 5-3 2-3-2Z M19 13l3 5-3 2-3-2Z","map":"M3 5l6-2 6 3 6-2v15l-6 2-6-3-6 2Z M9 3v15 M15 6v15","combat":"M4 4l5 2-1 3 9 9 3-3 1 3-3 3-3-1 3-3 M20 4l-5 2 1 3-4 4 M8 15l-3 3-2-2 3-3","room":"M4 3h10l6 5v13H4Z M8 21v-6h5v6 M8 8h3 M8 11h7 M14 3v5h6","port":"M3 21h18 M4 17c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 M8 13V6l4-3 4 3v7 M8 8h8 M12 3v5","strategy":"M4 5h16 M4 12h16 M4 19h16 M8 3v4 M15 10v4 M10 17v4","start":"M4 12h15 M14 6l6 6-6 6","position":"M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12Z M12 7a2 2 0 1 0 0 4a2 2 0 1 0 0-4Z","heading":"M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18Z M15.5 8.5l-2 5-5 2 2-5Z","speed":"M4 17a9 9 0 1 1 16 0 M12 14l5-5 M7 17h10","objective":"M12 3v3 M12 18v3 M3 12h3 M18 12h3 M12 6a6 6 0 1 0 0 12a6 6 0 1 0 0-12Z M12 11v2","discovery":"M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18Z M16 8l-3 6-5 2 2-5Z","wealth":"M5 7c0-2 3-3 7-3s7 1 7 3-3 3-7 3-7-1-7-3Z M5 7v5c0 2 3 3 7 3s7-1 7-3V7 M5 12v5c0 2 3 3 7 3s7-1 7-3v-5","trade_profit":"M4 7h15 M15 3l4 4-4 4 M20 17H5 M9 13l-4 4 4 4","naval_power":"M12 3l8 3v7c0 4-4 7-8 9-4-2-8-5-8-9V6Z M12 8v9 M8 12h8","arrow":"M9 6l6 6-6 6"};
function bhIcon(id,cls='bh-icon',doc=document){const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('class',cls);svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');const p=doc.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',bhIconPaths[id]||bhIconPaths.arrow);p.setAttribute('fill','none');p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','1.65');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');svg.append(p);return svg}
function button(label,action,cls='bh-btn'){const e=el('button',cls);e.type='button';if(action)e.dataset.action=action;e.dataset.icon=action;e.append(bhIcon(action),el('span','bh-btn-label',label));return e}
function setButtonIcon(b,name){if(b.dataset.icon!==name){b.dataset.icon=name;b.querySelector(':scope > svg')?.replaceWith(bhIcon(name))}}
export function headingLabel(radians){if(!Number.isFinite(radians))return '—';const deg=normalizeBearing(radians*180/Math.PI);return String(Math.round(deg)%360).padStart(3,'0')+'° '+DIRECTIONS[Math.round(deg/45)%8]}
export function coordinateLabel(position){try{return formatCoordinates(position,2,{locale:'en'})}catch{return '좌표 확인 중'}}
export function remainingLabel(ms){if(!Number.isSafeInteger(ms)||ms<0)return '—';const mins=Math.ceil(ms/60000),d=Math.floor(mins/1440),h=Math.floor(mins%1440/60);return d>0?d+'일 '+h+'시간':h>0?h+'시간 '+mins%60+'분':mins+'분'}
function metric(label,icon){const box=el('div','bh-metric'),key=el('span','bh-metric-label',label),value=el('strong','','—');key.prepend(bhIcon(icon,'bh-metric-icon'));box.append(key,value);return {box,value}}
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
 const top=el('div','bh-top');const coords=metric('위치','position'),heading=metric('방향','heading'),speed=metric('속도','speed'),goalProgress=metric('목표 / 남은 기간','objective');top.append(coords.box,heading.box,speed.box,goalProgress.box);upper.append(top);
 const alert=el('div','bh-alert');alert.setAttribute('role','status');const alertText=el('strong'),advice=el('span');alert.append(alertText,advice);upper.append(alert);
 const details=el('details','bh-details');details.open=typeof matchMedia==='function'&&matchMedia('(min-width:900px) and (min-height:620px)').matches;const summary=el('summary','', '함대 상태 · 항해 정보'),panel=el('div','bh-detail-body');const hull=bar('선체'),supply=bar('보급'),weatherInfo=el('p','bh-detail-line'),forecast=el('p','bh-detail-line'),course=el('p','bh-detail-line'),fleet=el('div','bh-fleet'),note=el('p','bh-note','게임용 가상 기상과 대략적 해도입니다. 실제 항해에 사용할 수 없습니다.');panel.append(hull.box,supply.box,weatherInfo,forecast,course,fleet,note);details.append(summary,panel);upper.append(details);
 const error=el('p','bh-feedback');error.setAttribute('role','status');error.hidden=true;ui.append(error);
 const controls=el('nav','bh-controls');controls.setAttribute('aria-label','항해 조작');const navigation=el('div','bh-steer-row'),left=button('좌현','left'),sail=button('출항','sail','bh-btn bh-primary'),right=button('우현','right');left.setAttribute('aria-label','좌현 조타');right.setAttribute('aria-label','우현 조타');navigation.append(left,sail,right);
 const actionRow=el('div','bh-action-row'),formation=button('진형','formation'),map=button('세계 지도','map'),combat=button('전투 준비 중','combat'),room=button('장소','room'),port=button('항구','port'),strategyLabel=el('label','bh-strategy'),strategies=el('select');strategies.setAttribute('aria-label','항해 전략');for(const [id,label] of Object.entries(STRATEGY)){const opt=el('option','',label);opt.value=id;strategies.append(opt)}strategyLabel.append(bhIcon('strategy'),el('span','bh-strategy-title','전략'),strategies);actionRow.append(strategyLabel,formation,map,combat,room,port);controls.append(navigation,actionRow);ui.append(controls);
 const overlay=el('section','bh-start');overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-labelledby','bh-voyage-start-title');const startCard=el('div','bh-start-card');const kicker=el('p','bh-eyebrow','BLUE HORIZON · SINGLE PLAYER'),startTitle=el('h2','','새 항해의 시작');startTitle.id='bh-voyage-start-title';const intro=el('p','bh-note','목표와 기간을 선택하세요. 선택 후 실제 게임 규칙으로 항해를 시작합니다.'),goals=el('fieldset','bh-goals'),goalLegend=el('legend','','승리 목표');goals.append(goalLegend);
 const durations=el('fieldset','bh-periods'),periodLegend=el('legend','','경기 기간');durations.append(periodLegend);const durationHint=el('p','bh-note','기간은 규칙 엔진의 경기 시간 기준입니다. 게임 내 항해일과 다를 수 있습니다.'),startMessage=el('p','bh-start-message'),start=button('항해 시작','start','bh-btn bh-primary bh-start-btn');const campaign=el('label','bh-period bh-campaign-option'),campaignInput=el('input');campaignInput.type='checkbox';campaignInput.setAttribute('aria-label','대서양 확장 캠페인');campaign.append(campaignInput,el('span','','대서양 확장 캠페인 · 10항구 / 30일'),el('small','','별도 느린 게임 시계 · 기존 항해와 분리'));startCard.append(kicker,startTitle,intro,campaign,goals,durations,durationHint,startMessage,start);overlay.append(startCard);ui.append(overlay);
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
  goals.replaceChildren(goalLegend);for(const g of offered){const l=el('label','bh-goal-option'),i=el('input');i.type='radio';i.name='bh-goal';i.value=g.id;i.checked=goalChosen===g.id;i.disabled=!allowed.includes(g.id);const description=el('span'),h=el('strong','',GOALS[g.id][0]),p=el('small','',GOALS[g.id][1]+(Number.isFinite(g.target)?' · 목표 '+num(g.target):''));description.append(h,p);if(i.disabled)description.append(el('small','bh-unavailable',capabilities?.goalReasons?.[g.id]||'현재 플레이에서는 준비 중'));l.append(bhIcon(g.id,'bh-goal-icon'),description,i);i.addEventListener('change',()=>{goalChosen=i.value;refreshStart()});goals.append(l)}
  durations.replaceChildren(periodLegend);for(const d of periods){const l=el('label','bh-period'),i=el('input');i.type='radio';i.name='bh-duration';i.value=String(d);i.checked=durationChosen===d;l.append(i,el('span','',d+'일'));i.addEventListener('change',()=>{durationChosen=d;refreshStart()});durations.append(l)}
 }
 function refreshStart(){start.disabled=pending||goalChosen===null||durationChosen===null;put(startMessage,lastError||(start.disabled?'지원하는 항해 목표와 기간을 확인하세요.':'선택한 목표로 시작합니다.'))}
 function render(){
  if(disposed)return;try{snap=adapter.getSnapshot()||{}}catch(e){displayError('항해 상태를 읽지 못했습니다.');return}
  const v=snap.victory,cap=snap.capabilities||{},phase=v?.phase;const active=phase==='running'&&snap.mode!=='finished',isCombat=snap.mode==='combat';const modal=phase!=='running'&&phase!=='finished';
  if(overlay.hidden===modal){overlay.hidden=!modal;if(modal)release()}
  controls.inert=modal||phase==='finished';details.inert=modal||phase==='finished';hud.inert=modal;top.inert=modal;
  if(modal){campaignInput.checked=snap.campaign==='extended';configureChoices(v,cap);refreshStart()}
  const wx=snap.weather||{},weather=wx.weather||{},warning=Object.hasOwn(WARNING,wx.warningLevel)?wx.warningLevel:'unknown';
  put(mode,MODES[snap.mode]||'상태 확인 중');mode.dataset.mode=snap.mode||'unknown';
  put(coords.value,coordinateLabel(snap.position));put(heading.value,headingLabel(snap.headingRadians));
  put(speed.value,typeof snap.speedKnots==='number'?num(snap.speedKnots,1)+' kn':'—');
  put(goalProgress.value,v?.goal?((GOALS[v.goal]?.[0]||'목표')+' '+num(v.selectedScore)+(Number.isFinite(v.target)?'/'+num(v.target):'')+' · '+remainingLabel(v.clock?.remainingMs)+(v.goalReached?' · 달성':'')):'목표 선택 전');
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
  steeringAvailable=allowedSteer;if(!allowedSteer)release();left.disabled=right.disabled=!allowedSteer;sail.disabled=!allowedSail;put(sail,sailing?'정선':'출항');setButtonIcon(sail,sailing?'anchor':'sail');sail.setAttribute('aria-pressed',String(sailing));
  formation.disabled=!active||cap.formation!==true;put(formation,snap.formation==='column'?'진형 · 종렬':snap.formation==='line'?'진형 · 횡렬':'진형');
  map.disabled=cap.map!==true;room.disabled=!active||cap.location!==true;port.disabled=!active||cap.port!==true;combat.disabled=!active||cap.combat!==true;put(combat,isCombat?'전투 종료':cap.combat===true?'전투 진입':'전투 준비 중');
  strategies.disabled=!active||isCombat||!Array.isArray(cap.strategies)||cap.strategies.length===0;for(const o of strategies.options)o.disabled=!cap.strategies?.includes(o.value);if(Object.hasOwn(STRATEGY,snap.strategy)){strategies.value=snap.strategy;put(strategyLabel.querySelector('.bh-strategy-title'),STRATEGY[snap.strategy]);}
  result.hidden=phase!=='finished';if(phase==='finished')put(result,v.won===true?'항해 종료 · 목표 달성':v.won===false?'항해 종료 · 목표 미달':'항해 종료 · 결과 확인 중');
 }
 campaignInput.addEventListener('change',()=>void command({type:'setCampaign',campaign:campaignInput.checked?'extended':'classic'}));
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
