/**
 * Blue Horizon local fictional fleet battle renderer/HUD.
 * Rendering and input dispatch only; all battle positions, health, events and outcome come from
 * fleet-battle.mjs. No physical weapon model, network, credentials, or server authority.
 * Owns a distinct scene/camera/factory/ocean; the caller owns renderer and application mode.
 */
import {BATTLE_TICK_MS,BATTLE_LIMITS,restoreFleetBattleState,getFleetBattleView,applyFleetBattleCommand,stepFleetBattle} from './fleet-battle.mjs';
import {createOcean} from './ocean.mjs';
import {createShipModelFactory} from './ship-model.mjs';

const COLORS=Object.freeze({player:'#77cbd6',enemy:'#e3947c',selected:'#e9c783'});
const FORM=Object.freeze({line:'횡대',column:'종대',split:'분산'});
const ORD=Object.freeze({hold:'대기',move:'이동',helm:'이동',attack:'공격',defend:'방어',retreat:'후퇴'});
const OUT=Object.freeze({victory:'승리',defeat:'패배',retreat:'후퇴 완료',draw:'무승부',timeout:'시간 종료'});
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const label=s=>s.team==='player'?(s.slot===0?'기함':'호위선 '+s.slot):(s.slot===0?'적 기함':'적 호위선 '+s.slot);
const shortLabel=s=>s.team==='player'?(s.slot===0?'기함':'호'+s.slot):(s.slot===0?'적 기':'적'+s.slot);
const el=(tag,cls='',text='')=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n};
// Original authored line icons, no image assets or external icon library.
const ICONS=Object.freeze({
 compass:'M12 2v3m0 14v3M2 12h3m14 0h3 M12 5a7 7 0 1 1 0 14 7 7 0 0 1 0-14Z M15.7 8.3l-2.1 5.3-5.3 2.1 2.1-5.3Z',
 camera:'M4 5h16v14H4z M8 12h8m-4-4v8 M5 8l3-3m8 0 3 3',
 effects:'M3 8V4h5m8 0h5v4m0 8v4h-5m-8 0H3v-4 M12 5v4m0 6v4m-7-7h4m6 0h4 M10 10l4 4m0-4-4 4',
 'select-all':'M4 6l3-3 3 3-3 5z M14 6l3-3 3 3-3 5z M9 15l3-3 3 3-3 6z M7 11v3m10-3v3',
 line:'M2 9l3-4 3 4-3 6z M9 9l3-4 3 4-3 6z M16 9l3-4 3 4-3 6z M3 18h18',
 column:'M9 5l3-3 3 3-3 4z M9 12l3-3 3 3-3 4z M9 19l3-3 3 3-3 3z',
 split:'M9 5l3-3 3 3-3 5z M2 14l3-4 3 4-3 6z M16 14l3-4 3 4-3 6z M9 13l-2 2m8-2 2 2',
 attack:'M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z M12 9v6m-3-3h6',
 defend:'M12 3 20 6v6c0 4-4 7-8 9-4-2-8-5-8-9V6Z M8 12l3 3 5-6',
 hold:'M12 5v15 M8 5a4 4 0 1 1 8 0 4 4 0 0 1-8 0Z M7 14H3c0 5 4 7 9 7s9-2 9-7h-4',
 retreat:'M7 5 2 10l5 5 M3 10h11a7 7 0 0 1 7 7v2',
 auto:'M12 4a8 8 0 1 1-7.4 5 M4 4v6h6 M12 8v4l3 2',
 ship:'M3 16h18l-3 4H6z M12 2v14 M11 4 5 13h6z M14 5l5 8h-5z',
 return:'M9 4 3 10l6 6 M3 10h14a4 4 0 0 1 4 4v4',
 hull:'M3 14h18l-3 5H6z M8 14v-3h8v3 M4 21h16',
 sail:'M11 3v18 M10 5 4 15h6z M13 5l7 10h-7z',
 helm:'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16Z M12 2v20M2 12h20M5 5l14 14M19 5 5 19 M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z'
});
function icon(type,cls=''){const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('class','bhb-icon '+cls);svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.65');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');const p=document.createElementNS(ns,'path');p.setAttribute('d',ICONS[type]||ICONS.compass);svg.append(p);return svg}
function button(text,action,cls=''){const b=el('button','bhb-button '+cls);b.type='button';b.dataset.action=action;if(text){b.append(icon(action),el('span','bhb-button-label',text));b.setAttribute('aria-label',text)}return b}
function buttonLabel(b,t){const label=b.querySelector('.bhb-button-label');if(label)label.textContent=t;b.setAttribute('aria-label',t)}
const ZONE=Object.freeze({hull:'선체',sail:'돛',steering:'조타'});const zoneIcon=z=>z==='steering'?'helm':z==='sail'?'sail':'hull';const pctLoss=v=>String(Math.round(Math.max(0,v)*10/1000)/10);
const pct=s=>clamp(Math.round(s.hull),0,100);
const live=s=>s.active;

export function createFleetBattleView(THREE,{renderer,root,initialState,onReturn=()=>{},quality='medium'}={}){
 if(!THREE?.Scene||!renderer?.render||!renderer?.domElement||!root?.appendChild)throw new TypeError('THREE, renderer, root and battle state required');
 if(!['low','medium','high'].includes(quality))throw new RangeError('unknown battle quality');
 if(typeof onReturn!=='function')throw new TypeError('onReturn callback required');
 let state=restoreFleetBattleState(initialState),view=getFleetBattleView(state),elapsed=0,acc=0,disposed=false,returned=false,mode='overview',chosen=view.ships.find(s=>s.team==='enemy'&&live(s))?.id??null;
 let lastEvent=view.events.at(-1)?.seq??0,message='명령을 내릴 함선과 상대를 선택하세요.',effectCount=0,cinematic=!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,focusHit=null,zoom=0;const damageFloats=[];
 const canvas=renderer.domElement,scene=new THREE.Scene(),fog=new THREE.Color('#acc9d0');
 scene.background=fog;scene.fog=new THREE.FogExp2(fog,.0028);
 const overview=new THREE.PerspectiveCamera(52,1,.2,1350),tactical=new THREE.OrthographicCamera(-82,82,82,-82,.2,700);
 tactical.position.set(0,205,0);tactical.up.set(0,0,-1);tactical.lookAt(0,0,0);
 const sky=new THREE.HemisphereLight('#e8f2ec','#305365',2.4),sun=new THREE.DirectionalLight('#ffedca',2.8);
 sun.position.set(-68,110,-100);scene.add(sky,sun);
 const ocean=createOcean(THREE,{quality,radius:1250,nearRadius:75,seaState:.83,sunDirection:sun.position.clone().normalize(),horizonColor:'#acc9d0',zenithColor:'#487b9d',fogColor:'#acc9d0',fogDensity:.0028,deepColor:'#10435d',shallowColor:'#33958d'});scene.add(ocean.mesh);
 const factory=createShipModelFactory(THREE,{quality,textureSize:quality==='low'?256:512}),models=new Map();
 const ringGeometry=new THREE.RingGeometry(.94,1,48).rotateX(-Math.PI/2);
 const targetRingGeometry=new THREE.RingGeometry(.78,.88,40).rotateX(-Math.PI/2);
 const borderGeo=new THREE.BufferGeometry().setFromPoints([[-72,-72],[72,-72],[72,72],[-72,72]].map(p=>new THREE.Vector3(p[0],1.12,p[1])));
 const border=new THREE.LineLoop(borderGeo,new THREE.LineBasicMaterial({color:'#badbe0',transparent:true,opacity:.44,depthTest:false}));border.visible=false;scene.add(border);
 // Marker effects are abstract feedback: one flash, impact and smoky puff. No trajectories/weapon modeling.
 const texSize=48,texBytes=new Uint8Array(texSize*texSize*4);
 for(let y=0;y<texSize;y++)for(let x=0;x<texSize;x++){
  const i=(y*texSize+x)*4,r=Math.hypot((x+.5-texSize/2)/(texSize/2),(y+.5-texSize/2)/(texSize/2));
  texBytes[i]=texBytes[i+1]=texBytes[i+2]=255;texBytes[i+3]=Math.round(255*Math.pow(Math.max(0,1-r),1.7));
 }
 const glowTex=new THREE.DataTexture(texBytes,texSize,texSize,THREE.RGBAFormat);glowTex.needsUpdate=true;
 const fx=Array.from({length:30},()=>{const m=new THREE.SpriteMaterial({map:glowTex,color:0xffffff,transparent:true,opacity:0,depthWrite:false,depthTest:true});const sprite=new THREE.Sprite(m);sprite.visible=false;scene.add(sprite);return {sprite,life:0,max:1,size:1,rise:0}});
 function spawn(ship,kind){
  const f=fx.find(x=>x.life<=0)||fx.reduce((a,b)=>a.life<b.life?a:b);
  if(!ship)return;f.max=kind==='smoke'?1.5:.58;f.life=f.max;f.size=kind==='smoke'?2.6:3.2;f.rise=kind==='smoke'?1.4:.4;
  const {sprite}=f;sprite.material.color.set(kind==='smoke'?'#8da5ac':kind==='impact'?'#ffe1a0':'#ffd48a');
  sprite.material.opacity=kind==='smoke'?.56:.95;sprite.position.set(ship.x,ocean.sample(ship.x,ship.z).height+2.2,ship.z);sprite.scale.setScalar(f.size);sprite.visible=true;effectCount++;
 }
 const shell=el('section','bhb');shell.dataset.battleMode='active';shell.setAttribute('aria-label','함대전 화면');root.append(shell);
 const top=el('header','bhb-top'),titleBox=el('div','bhb-title'),sub=el('div','bhb-eyebrow','BLUE HORIZON  /  함대 지휘'),title=el('h2','','해상 교전'),summary=el('div','bhb-summary');
 const masthead=el('div','bhb-masthead'),crest=el('div','bhb-crest');crest.append(icon('compass'));titleBox.append(sub,title,summary);masthead.append(crest,titleBox);top.append(masthead);
 const topRight=el('div','bhb-top-actions'),switchView=button('전술','camera','bhb-top-button'),cinematicButton=button('연출 켬','effects','bhb-top-button'),clock=el('div','bhb-clock','00:00');topRight.append(clock,cinematicButton,switchView);top.append(topRight);shell.append(top);
 const worldLabels=el('div','bhb-world-labels');worldLabels.setAttribute('aria-hidden','true');shell.append(worldLabels);
 function floatDamage(target,e,destroyed=false){
  if(!target)return;const zone=Object.hasOwn(ZONE,e.zone)?e.zone:'hull',crit=e.critical===true;
  // Combine a same-tick part destruction with its actual hit card, instead of obscuring the actual loss.
  if(destroyed){const recent=[...damageFloats].reverse().find(f=>f.id===target.id&&f.node.dataset.zone===zone&&elapsed-f.started<.15);
   if(recent){recent.node.classList.add('destroyed');recent.node.dataset.destroyed='true';recent.node.querySelector('.bhb-damage-label').textContent=(recent.node.dataset.critical==='true'?'치명 · ':'')+ZONE[zone]+' 파괴';recent.duration=1.75;return}}
  const body=el('div','bhb-damage zone-'+zone+(crit?' critical':'')+(destroyed?' destroyed':''));
  body.dataset.zone=zone;body.dataset.critical=String(crit);body.dataset.destroyed=String(destroyed);body.dataset.damageMilli=String(Number.isFinite(e.hullLossMilli)?e.hullLossMilli:Number.isFinite(e.damageMilli)?e.damageMilli:0);
  body.append(icon(zoneIcon(zone)),el('span','bhb-damage-label',destroyed?ZONE[zone]+' 파괴':(crit?'치명 · ':'')+ZONE[zone]));
  if(!destroyed){const hull=Number.isFinite(e.hullLossMilli)?e.hullLossMilli:e.damageMilli;if(Number.isFinite(hull))body.append(el('b','bhb-damage-value','선체 −'+pctLoss(hull)+'%p'));
   if(zone!=='hull'&&Number.isFinite(e.partLossMilli)&&e.partLossMilli>0)body.append(el('span','bhb-damage-part',ZONE[zone]+' −'+pctLoss(e.partLossMilli)+'%p'))}
  worldLabels.append(body);damageFloats.push({id:target.id,node:body,started:elapsed,duration:destroyed?1.75:1.25});
  while(damageFloats.length>12){damageFloats.shift().node.remove()}
 }
 function focusOn(target,priority){if(!target||!cinematic||mode!=='overview')return;if(focusHit&&elapsed-focusHit.started<.88&&focusHit.priority>=priority)return;focusHit={id:target.id,started:elapsed,priority};shell.dataset.hitFocus=target.id;shell.dataset.hitPriority=String(priority)}
 function drawParts(s,m){
  const parts=s.parts,mod=s.modifiers;if(!parts){m.parts.hidden=true;return}
  const key=JSON.stringify([parts.sailMilli,parts.steeringMilli,mod?.moveMultiplier,mod?.turnMultiplier]);
  if(key===m.partsKey)return;m.partsKey=key;m.parts.hidden=false;m.parts.replaceChildren();
  for(const [zone,condition,modifier] of [['sail',parts.sailMilli,mod?.moveMultiplier],['steering',parts.steeringMilli,mod?.turnMultiplier]]){
   if(!Number.isFinite(condition))continue;const part=el('span','bhb-part zone-'+zone+(condition===0?' broken':''));part.dataset.zone=zone;part.dataset.conditionMilli=String(condition);
   const name=ZONE[zone],debuff=Number.isFinite(modifier)&&modifier<1?(zone==='sail'?'속도 ':'선회 ')+Math.round(modifier*100)+'%':'';
   part.append(icon(zoneIcon(zone)),el('span','',condition===0?name+' 파괴':name+' '+Math.round(condition/1000)+'%'));
   if(debuff)part.append(el('small','bhb-debuff',debuff));part.title=name+' 상태 '+Math.round(condition/1000)+'%'+(debuff?' · '+debuff:'');m.parts.append(part);
  }
 }
 const roster=el('div','bhb-rosters'),allies=el('section','bhb-roster bhb-allies'),enemies=el('section','bhb-roster bhb-enemies');
 const allyTitle=el('h3','','아군 함대'),enemyTitle=el('h3','','상대 함대');allyTitle.prepend(icon('ship'));enemyTitle.prepend(icon('ship'));allies.append(allyTitle);enemies.append(enemyTitle);const allyRow=el('div','bhb-roster-row'),enemyRow=el('div','bhb-roster-row');allies.append(allyRow);enemies.append(enemyRow);roster.append(allies,enemies);shell.append(roster);
 const eventBox=el('div','bhb-event'),eventK=el('span','bhb-event-tag','함대 통신'),eventT=el('span','bhb-event-text',message);eventT.setAttribute('role','status');eventT.setAttribute('aria-live','polite');eventBox.append(eventK,eventT);shell.append(eventBox);
 const controls=el('footer','bhb-controls'),commandTitle=el('div','bhb-command-label','선택된 함선'),formRow=el('div','bhb-action-row'),actionRow=el('div','bhb-action-row');
 const all=button('전체','select-all'),formButtons=Object.keys(FORM).map(k=>button(FORM[k],k));
 const attack=button('공격','attack','bhb-attack'),defend=button('방어','defend'),hold=button('대기','hold'),retreat=button('후퇴','retreat','bhb-retreat'),auto=button('자동','auto','bhb-auto');
 const toolbar=el('div','bhb-toolbar'),formGroup=el('div','bhb-control-group'),actionGroup=el('div','bhb-control-group');formGroup.append(el('span','bhb-group-label','진형 · 함선'),formRow);actionGroup.append(el('span','bhb-group-label','전투 명령'),actionRow);
 formRow.append(all,...formButtons);actionRow.append(attack,defend,hold,retreat,auto);toolbar.append(formGroup,actionGroup);controls.append(commandTitle,toolbar);shell.append(controls);
 const outcome=el('div','bhb-result');outcome.hidden=true;const resultCard=el('section','bhb-result-card'),resultTag=el('div','bhb-eyebrow','LOCAL BATTLE · 결과'),resultTitle=el('h2'),resultText=el('p'),resultRows=el('div','bhb-result-rows'),returnButton=button('항해로 돌아가기','return','bhb-return');resultCard.append(resultTag,resultTitle,resultText,resultRows,returnButton);outcome.append(resultCard);shell.append(outcome);

 for(const s of view.ships){
  const group=new THREE.Group(),ship=factory.createShip(s.radius/10.4,s.team==='player'?(s.slot===0?'#49a3d9':'#7ccac1'):(s.slot===0?'#b74f43':'#e4a161'),{quality,shadows:false});
  group.add(ship);scene.add(group);
  const ring=new THREE.Mesh(ringGeometry,new THREE.MeshBasicMaterial({color:s.team==='player'?COLORS.player:COLORS.enemy,transparent:true,opacity:.82,depthWrite:false,side:THREE.DoubleSide}));
  ring.scale.setScalar(s.radius+1);ring.position.y=.19;group.add(ring);
  const targetRing=new THREE.Mesh(targetRingGeometry,new THREE.MeshBasicMaterial({color:COLORS.selected,transparent:true,opacity:.95,depthWrite:false,side:THREE.DoubleSide}));targetRing.scale.setScalar(s.radius+1.48);targetRing.position.y=.22;group.add(targetRing);targetRing.visible=false;
  group.position.set(s.x,0,s.z);group.rotation.y=-s.heading;
  const marker=el('div','bhb-marker '+s.team),markerName=el('span','bhb-marker-name',label(s)),markerMeter=el('span','bhb-marker-meter'),markerFill=el('span','bhb-marker-fill');markerMeter.append(markerFill);marker.append(markerName,markerMeter);marker.dataset.shipId=s.id;worldLabels.append(marker);
  const card=button('',s.team==='player'?'select-ship':'select-target','bhb-ship-card '+s.team);card.dataset.shipId=s.id;
  const name=el('span','bhb-ship-name',label(s)),health=el('span','bhb-ship-health'),meter=el('span','bhb-meter'),fill=el('span','bhb-fill'),order=el('span','bhb-order'),parts=el('span','bhb-parts'),emblem=el('span','bhb-ship-emblem');emblem.append(icon('ship'));
  meter.append(fill);card.append(emblem,name,health,meter,order,parts);(s.team==='player'?allyRow:enemyRow).append(card);
  models.set(s.id,{group,ship,ring,targetRing,marker,markerName,markerFill,card,health,fill,order,parts,partsKey:'',rendered:false});
 }
 function notify(t){message=t;eventT.textContent=t}
 function command(data){
  if(disposed||state.phase!=='running')return false;
  try{state=applyFleetBattleCommand(state,{...data,seq:state.commandSeq+1});sync();return true}
  catch(e){notify('명령이 적용되지 않았습니다. 선택한 함선을 확인해 주세요.');return false}
 }
 function selectAll(){const ids=view.ships.filter(s=>s.team==='player'&&live(s)).map(s=>s.id);if(ids.length&&command({type:'select',ids}))notify('아군 '+ids.length+'척을 선택했습니다.')}
 function pick(s){
  if(!s||!live(s)||state.phase!=='running')return;
  if(s.team==='player'){if(command({type:'select',ids:[s.id]}))notify(label(s)+' 선택')}
  else{chosen=s.id;refreshHud();notify(label(s)+' 선택 · 공격 버튼으로 명령')}
 }
 function refreshHud(){
  const players=view.ships.filter(s=>s.team==='player'),enemy=view.ships.filter(s=>s.team==='enemy');
  const alive=players.filter(live).length,foes=enemy.filter(live).length;
  const selected=view.selected.map(id=>view.ships.find(s=>s.id===id)).filter(Boolean);
  summary.textContent='아군 '+alive+'/'+players.length+' · 상대 '+foes+'/'+enemy.length+' · '+FORM[view.formation];
  const seconds=Math.floor(view.elapsedMs/1000);clock.textContent=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
  if(!enemy.some(s=>s.id===chosen&&live(s)))chosen=enemy.find(live)?.id??null;
  commandTitle.textContent=(view.auto?'자동 지휘 중 · ':'직접 지휘 · ')+'선택 '+selected.length+'척 · '+(enemy.find(s=>s.id===chosen)?label(enemy.find(s=>s.id===chosen)):'상대 없음');
  commandTitle.dataset.selected=selected.map(s=>s.id).join(',');
  for(const s of view.ships){
   const m=models.get(s.id),isChosen=s.team==='enemy'&&s.id===chosen,selectedShip=s.team==='player'&&s.selected;
   const health=pct(s);m.health.textContent=health+'%';m.card.dataset.hull=String(health);m.card.dataset.status=s.status;m.card.dataset.order=s.order;
   m.fill.style.width=health+'%';m.markerFill.style.width=health+'%';m.order.textContent=s.status==='sunk'?'전투 불가':s.status==='withdrawn'?'후퇴':ORD[s.order]||'대기';
   drawParts(s,m);m.card.setAttribute('aria-pressed',String(selectedShip||isChosen));m.card.disabled=!live(s)||view.phase!=='running';
   m.ring.material.color.set(selectedShip?COLORS.selected:s.team==='player'?COLORS.player:COLORS.enemy);m.targetRing.visible=isChosen;
   m.marker.classList.toggle('chosen',selectedShip||isChosen);
  }
  const running=view.phase==='running';all.disabled=!running||!alive;
  for(const b of formButtons){b.disabled=!running||!selected.length;b.setAttribute('aria-pressed',String(view.formation===b.dataset.action))}
  attack.disabled=!running||!selected.length||!chosen;defend.disabled=hold.disabled=retreat.disabled=!running||!selected.length;
  auto.disabled=!running||view.resolutionMode!=='manual'||view.encounterKind!=='npc';auto.setAttribute('aria-pressed',String(view.auto===true));buttonLabel(auto,view.auto?'자동 ON':'자동');shell.dataset.auto=String(view.auto===true);
  cinematicButton.setAttribute('aria-pressed',String(cinematic));buttonLabel(cinematicButton,cinematic?'연출 켬':'연출 끔');shell.dataset.cinematic=String(cinematic);
  shell.dataset.phase=view.phase;shell.dataset.tick=String(view.tick);shell.dataset.camera=mode;shell.dataset.selected=view.selected.join(',');shell.dataset.target=chosen||'';shell.dataset.eventSeq=String(lastEvent);
 }
 function sync(){view=getFleetBattleView(state);const newEvents=view.events.filter(e=>e.seq>lastEvent);
  for(const e of newEvents){
   lastEvent=e.seq;const ship=view.ships.find(s=>s.id===e.shipId),target=view.ships.find(s=>s.id===e.targetId);
   if(e.kind==='action_hit'){spawn(ship,'flash');spawn(target,'impact');spawn(target,'smoke');floatDamage(target,e);focusOn(target,e.critical===true?2:1);const zone=Object.hasOwn(ZONE,e.zone)?e.zone:'hull',loss=Number.isFinite(e.hullLossMilli)?e.hullLossMilli:e.damageMilli;notify((target?label(target):'상대')+' · '+(e.critical===true?'치명 ':'')+ZONE[zone]+' 피격 · 선체 −'+pctLoss(Number.isFinite(loss)?loss:0)+'%p')}
   else if(e.kind==='part_destroyed'){spawn(ship,'impact');spawn(ship,'smoke');floatDamage(ship,e,true);focusOn(ship,3);notify((ship?label(ship):'함선')+' · '+(ZONE[e.zone]||'부위')+' 파괴 · 상태창 확인')}
   else if(e.kind==='action_miss'){spawn(ship,'flash');notify((ship?label(ship):'함선')+' 공격 실패')}
   else if(e.kind==='sunk'){spawn(ship,'smoke');notify((ship?label(ship):'함선')+' 전투 불가')}
   else if(e.kind==='withdrawn')notify((ship?label(ship):'함선')+' 후퇴 완료');
   else if(e.kind==='battle_ended')notify('전투 종료 · '+(OUT[e.outcome]||'종료'));
  }
  refreshHud();
  if(view.phase==='ended'&&outcome.hidden){
   outcome.hidden=false;const r=view.result;resultTitle.textContent=OUT[r.outcome]||'종료';resultText.textContent='전투 시간 '+clock.textContent+' · 상대 전투 불가 '+r.enemySummary.sunk+'척 / 후퇴 '+r.enemySummary.withdrawn+'척';
   resultRows.replaceChildren();for(const s of r.playerFleet){const v=view.ships.find(x=>x.id===s.id),row=el('div','bhb-result-row');row.append(el('b','',v?label(v):'아군 함선'),el('span','',Math.round(s.hullMilli/1000)+'% · '+(s.status==='sunk'?'전투 불가':s.status==='withdrawn'?'후퇴':'생존')));resultRows.append(row)}
   shell.dataset.outcome=r.outcome;returnButton.focus({preventScroll:true});
  }
 }
 function setCamera(next){mode=next==='tactical'?'tactical':'overview';if(mode==='tactical'){focusHit=null;zoom=0}border.visible=mode==='tactical';buttonLabel(switchView,mode==='tactical'?'항해':'전술');switchView.setAttribute('aria-pressed',String(mode==='tactical'));refreshHud();look(1)}
 function click(e){const b=e.target.closest('button[data-action]');if(!b||b.disabled)return;const a=b.dataset.action;
  if(a==='camera'){setCamera(mode==='tactical'?'overview':'tactical');return}
  if(a==='effects'){cinematic=!cinematic;if(!cinematic){focusHit=null;zoom=0;look(1)}refreshHud();notify(cinematic?'피격 확대 연출 켜짐':'피격 확대 연출 꺼짐');return}
  if(a==='auto'){const enable=!view.auto;if(command({type:'auto',enabled:enable}))notify(enable?'실시간 자동 지휘 시작 · 직접 명령시 자동 해제':'자동 지휘 종료 · 직접 지휘 가능');return}
  if(a==='return'){if(view.phase==='ended'&&!returned){returned=true;returnButton.disabled=true;try{onReturn(restoreFleetBattleState(state))}catch{if(!disposed){returned=false;returnButton.disabled=false;resultText.textContent='항해 복귀를 완료하지 못했습니다. 결과는 유지됩니다. 다시 시도해 주세요.'}}}return}
  if(a==='select-all'){selectAll();return}
  if(a==='select-ship'||a==='select-target'){pick(view.ships.find(s=>s.id===b.dataset.shipId));return}
  if(Object.hasOwn(FORM,a)){if(command({type:'formation',formation:a}))notify('진형 변경 · '+FORM[a]);return}
  if(a==='attack'&&chosen){if(command({type:'attack',target:chosen}))notify('선택 함선 공격 명령 · '+label(view.ships.find(s=>s.id===chosen)));return}
  if(['defend','hold','retreat'].includes(a)&&command({type:a}))notify('선택 함선 '+ORD[a]+' 명령');
 }
 shell.addEventListener('click',click);
 const projected=new THREE.Vector3(),ray=new THREE.Raycaster(),plane=new THREE.Plane(new THREE.Vector3(0,1,0),0),hit=new THREE.Vector3();
 const camera=()=>mode==='tactical'?tactical:overview;
 function point(e){
  if(disposed||view.phase!=='running'||e.button>0)return;const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;if(x<0||y<0||x>r.width||y>r.height)return;
  let best=null,near=e.pointerType==='touch'?36:30;
  for(const s of view.ships.filter(live)){const m=models.get(s.id);projected.copy(m.group.position);projected.y+=1.9;projected.project(camera());if(projected.z>1)continue;const dx=(projected.x*.5+.5)*r.width-x,dy=(.5-projected.y*.5)*r.height-y,d=Math.hypot(dx,dy);if(d<near){near=d;best=s}}
  if(best){pick(best);return}
  if(mode==='tactical'){ray.setFromCamera(new THREE.Vector2(x/r.width*2-1,1-y/r.height*2),tactical);if(ray.ray.intersectPlane(plane,hit)&&Math.abs(hit.x)<BATTLE_LIMITS.arenaHalf&&Math.abs(hit.z)<BATTLE_LIMITS.arenaHalf){if(command({type:'move',x:hit.x,z:hit.z,throttle:.8}))notify('전술 이동 명령')}}
 }
 canvas.addEventListener('pointerup',point);
 let width=1,height=1,tacticalUnits=1;
 function resize(w=canvas.clientWidth,h=canvas.clientHeight){width=Math.max(1,w);height=Math.max(1,h);overview.aspect=width/height;overview.fov=height<550?49:52;overview.updateProjectionMatrix();look(1)}
 function fitTactical(ships,alpha){
  const compact=height<550||width<900,portrait=width<580&&height>width;
  const top=portrait?210:compact?64:85,bottom=height-(portrait?170:compact?110:132);
  const usableH=Math.max(95,bottom-top),usableW=Math.max(120,width-(portrait?20:compact?260:340));
  const xmin=Math.min(...ships.map(s=>s.x)),xmax=Math.max(...ships.map(s=>s.x)),zmin=Math.min(...ships.map(s=>s.z)),zmax=Math.max(...ships.map(s=>s.z));
  const units=Math.max(.14,(xmax-xmin+22)/usableW,(zmax-zmin+22)/usableH);
  tacticalUnits+=(units-tacticalUnits)*alpha;
  const cx=(xmin+xmax)*.5,cz=(zmin+zmax)*.5+(height*.5-(top+bottom)*.5)*tacticalUnits;
  tactical.position.lerp(new THREE.Vector3(cx,205,cz),alpha);tactical.up.set(0,0,-1);tactical.lookAt(tactical.position.x,0,tactical.position.z);
  tactical.left=-width*tacticalUnits*.5;tactical.right=width*tacticalUnits*.5;tactical.top=height*tacticalUnits*.5;tactical.bottom=-height*tacticalUnits*.5;tactical.updateProjectionMatrix();
 }

 function look(alpha){
  const active=view.ships.filter(live),ships=active.length?active:view.ships;let cx=ships.reduce((n,s)=>n+s.x,0)/ships.length,cz=ships.reduce((n,s)=>n+s.z,0)/ships.length;
  // Presentation-only 0.88s hit focus; no engine time, input or state changes.
  const span=Math.max(20,...ships.map(s=>Math.hypot(s.x-cx,s.z-cz)));let dist=clamp(span*1.41+19,37,108);
  zoom=0;
  if(focusHit&&cinematic&&mode==='overview'){
   const age=elapsed-focusHit.started,target=view.ships.find(s=>s.id===focusHit.id);
   if(target&&age>=0&&age<.88){zoom=Math.sin(Math.PI*age/.88);const t=zoom*.72;cx+=(target.x-cx)*t;cz+=(target.z-cz)*t;dist*=1-.42*zoom}
   else{focusHit=null;shell.dataset.hitFocus='';shell.dataset.hitPriority='0'}
  }
  shell.dataset.hitZoom=zoom.toFixed(3);
  overview.position.lerp(new THREE.Vector3(cx+dist*.46,dist*.64,cz+dist*.97),focusHit&&zoom>0?Math.max(alpha,.24):alpha);overview.lookAt(cx,height<550?-2.6:0,cz);if(mode==='tactical')fitTactical(ships,alpha);
 }
 function update(dt){
  if(disposed)return;dt=clamp(Number.isFinite(dt)?dt:0,0,.25);elapsed+=dt;
  if(state.phase==='running'){
   acc+=dt*1000;
   const n=Math.floor((acc+1e-8)/BATTLE_TICK_MS);if(n){acc-=n*BATTLE_TICK_MS;state=stepFleetBattle(state,n);sync()}
  }
  ocean.update(elapsed);
  const a=1-Math.exp(-dt*13);
  for(const s of view.ships){
   const m=models.get(s.id);
   const p=m.group.position;p.x+=(s.x-p.x)*(m.rendered?a:1);p.z+=(s.z-p.z)*(m.rendered?a:1);const sea=ocean.sample(p.x,p.z);
   p.y=sea.height;m.group.rotation.y=-s.heading;
   m.ship.rotation.z=sea.slope[0]*.14;m.ship.rotation.x=-sea.slope[1]*.14;
   m.group.visible=s.status!=='withdrawn';
   if(s.status==='sunk'){m.ship.position.y=-2.8;m.ship.rotation.z=.18;m.ring.visible=false;m.targetRing.visible=false}
   else{m.ship.position.y=0;m.ring.visible=true}
   m.marker.hidden=s.status!=='active';m.rendered=true;
  }
  // Only 3 visual wakes, tied to actual active player motion.
  ocean.setWakes(view.ships.filter(s=>s.team==='player'&&s.active&&s.speed>.45).slice(0,3).map(s=>({position:[s.x,s.z],forward:[Math.sin(s.heading),-Math.cos(s.heading)],strength:Math.min(1,s.speed/3.7)})));
  for(const f of fx)if(f.life>0){f.life-=dt;const age=1-Math.max(0,f.life)/f.max;f.sprite.position.y+=dt*f.rise;f.sprite.material.opacity=Math.max(0,1-age)*.68;f.sprite.scale.setScalar(f.size*(1+age*1.6));if(f.life<=0)f.sprite.visible=false}
  for(let i=damageFloats.length-1;i>=0;i--)if(elapsed-damageFloats[i].started>=damageFloats[i].duration){damageFloats[i].node.remove();damageFloats.splice(i,1)}
  look(1-Math.exp(-dt*3.6));shell.dataset.effectCount=String(effectCount);
 }
 function render(){
  if(disposed)return;const cam=camera();renderer.render(scene,cam);
  const r=canvas.getBoundingClientRect(),host=shell.getBoundingClientRect();
  for(const s of view.ships){const m=models.get(s.id);if(!live(s)){m.marker.hidden=true;continue}
   projected.copy(m.group.position);projected.y+=6.0*s.radius/3.6;projected.project(cam);
   const px=(projected.x*.5+.5)*r.width+r.left-host.left,py=(.5-projected.y*.5)*r.height+r.top-host.top;
   m.markerName.textContent=(width<900||height<550||mode==='tactical')?shortLabel(s):label(s);
   m.marker.hidden=projected.z>1||Math.abs(projected.x)>1||Math.abs(projected.y)>1;
   m.marker.dataset.screenX=px.toFixed(2);m.marker.dataset.screenY=py.toFixed(2);
   m.marker.style.left=px.toFixed(2)+'px';m.marker.style.top=(py-(mode==='tactical'&&s.slot%2===1?20:0)).toFixed(2)+'px';
  }
  const floatStacks=new Map();
  for(const f of [...damageFloats].reverse()){
   const m=models.get(f.id);if(!m)continue;projected.copy(m.group.position);projected.y+=3.5;projected.project(cam);const age=clamp((elapsed-f.started)/f.duration,0,1),px=(projected.x*.5+.5)*r.width+r.left-host.left,py=(.5-projected.y*.5)*r.height+r.top-host.top,stack=floatStacks.get(f.id)||0;
   floatStacks.set(f.id,stack+1);
   f.node.style.left=px.toFixed(2)+'px';f.node.style.top=(py-12-24*age-stack*(height<550?40:46)).toFixed(2)+'px';f.node.style.opacity=String(Math.min(1,(1-age)*3));f.node.hidden=projected.z>1||Math.abs(projected.x)>1||Math.abs(projected.y)>1;
  }
 }
 function setQuality(q){if(disposed)return;if(!['low','medium','high'].includes(q))throw new RangeError('unknown battle quality');ocean.setQuality(q);/* Ship LOD fixed for this short battle to avoid rebuilding six models. */}
 function dispose(){if(disposed)return;disposed=true;canvas.removeEventListener('pointerup',point);shell.removeEventListener('click',click);shell.remove();
  for(const m of models.values()){m.group.removeFromParent();m.ring.material.dispose();m.targetRing.material.dispose()}
  ringGeometry.dispose();targetRingGeometry.dispose();borderGeo.dispose();border.material.dispose();for(const f of fx)f.sprite.material.dispose();glowTex.dispose();factory.dispose();ocean.dispose();scene.clear();
 }
 resize();sync();update(0);render();
 return Object.freeze({update,render,resize,setCamera,setQuality,getView:()=>getFleetBattleView(state),getEndedState:()=>state.phase==='ended'?restoreFleetBattleState(state):null,dispose,get isEnded(){return state.phase==='ended'},get performanceBudget(){return{ships:factory.budget(quality),ocean:ocean.performanceBudget}}});
}
