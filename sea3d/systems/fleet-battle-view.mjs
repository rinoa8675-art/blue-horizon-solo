/**
 * Blue Horizon local fictional fleet battle renderer/HUD.
 * Rendering and input dispatch only; all battle positions, health, events and outcome come from
 * fleet-battle.mjs. No physical weapon model, network, credentials, or server authority.
 * Owns a distinct scene/camera/factory/ocean; the caller owns renderer and application mode.
 */
import {BATTLE_TICK_MS,BATTLE_LIMITS,restoreFleetBattleState,getFleetBattleView,applyFleetBattleCommand,stepFleetBattle} from './fleet-battle.mjs';
import {createOcean} from './ocean.mjs';
import {createShipModelFactory} from './ship-model.mjs';

const COLORS=Object.freeze({player:'#69d5f5',enemy:'#ff9b82',selected:'#f3e3a0'});
const FORM=Object.freeze({line:'횡대',column:'종대',split:'분산'});
const ORD=Object.freeze({hold:'대기',move:'이동',helm:'이동',attack:'공격',defend:'방어',retreat:'후퇴'});
const OUT=Object.freeze({victory:'승리',defeat:'패배',retreat:'후퇴 완료',draw:'무승부',timeout:'시간 종료'});
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const label=s=>s.team==='player'?(s.slot===0?'기함':'호위선 '+s.slot):(s.slot===0?'적 기함':'적 호위선 '+s.slot);
const shortLabel=s=>s.team==='player'?(s.slot===0?'기함':'호'+s.slot):(s.slot===0?'적 기':'적'+s.slot);
const el=(tag,cls='',text='')=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n};
const button=(text,action,cls='')=>{const b=el('button','bhb-button '+cls,text);b.type='button';b.dataset.action=action;return b};
const pct=s=>clamp(Math.round(s.hull),0,100);
const live=s=>s.active;

export function createFleetBattleView(THREE,{renderer,root,initialState,onReturn=()=>{},quality='medium'}={}){
 if(!THREE?.Scene||!renderer?.render||!renderer?.domElement||!root?.appendChild)throw new TypeError('THREE, renderer, root and battle state required');
 if(!['low','medium','high'].includes(quality))throw new RangeError('unknown battle quality');
 if(typeof onReturn!=='function')throw new TypeError('onReturn callback required');
 let state=restoreFleetBattleState(initialState),view=getFleetBattleView(state),elapsed=0,acc=0,disposed=false,returned=false,mode='overview',chosen=view.ships.find(s=>s.team==='enemy'&&live(s))?.id??null;
 let lastEvent=view.events.at(-1)?.seq??0,message='명령을 내릴 함선과 상대를 선택하세요.',effectCount=0;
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
 const top=el('header','bhb-top'),titleBox=el('div','bhb-title'),sub=el('div','bhb-eyebrow','BLUE HORIZON · LOCAL TACTICAL BATTLE'),title=el('h2','','함대전'),summary=el('div','bhb-summary');
 titleBox.append(sub,title,summary);top.append(titleBox);
 const topRight=el('div','bhb-top-actions'),switchView=button('전술 시점','camera'),clock=el('div','bhb-clock','00:00');topRight.append(clock,switchView);top.append(topRight);shell.append(top);
 const worldLabels=el('div','bhb-world-labels');worldLabels.setAttribute('aria-hidden','true');shell.append(worldLabels);
 const roster=el('div','bhb-rosters'),allies=el('section','bhb-roster bhb-allies'),enemies=el('section','bhb-roster bhb-enemies');
 allies.append(el('h3','','아군 함대'));enemies.append(el('h3','','상대 함대'));const allyRow=el('div','bhb-roster-row'),enemyRow=el('div','bhb-roster-row');allies.append(allyRow);enemies.append(enemyRow);roster.append(allies,enemies);shell.append(roster);
 const eventBox=el('div','bhb-event'),eventK=el('span','bhb-event-tag','함대 통신'),eventT=el('span','bhb-event-text',message);eventT.setAttribute('role','status');eventT.setAttribute('aria-live','polite');eventBox.append(eventK,eventT);shell.append(eventBox);
 const controls=el('footer','bhb-controls'),commandTitle=el('div','bhb-command-label','선택된 함선'),formRow=el('div','bhb-action-row'),actionRow=el('div','bhb-action-row');
 const all=button('모두 선택','select-all'),formButtons=Object.keys(FORM).map(k=>button(FORM[k],k));
 const attack=button('공격','attack','bhb-attack'),defend=button('방어','defend'),hold=button('대기','hold'),retreat=button('후퇴','retreat','bhb-retreat');
 formRow.append(all,...formButtons);actionRow.append(attack,defend,hold,retreat);controls.append(commandTitle,formRow,actionRow);shell.append(controls);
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
  const name=el('span','bhb-ship-name',label(s)),health=el('span','bhb-ship-health'),meter=el('span','bhb-meter'),fill=el('span','bhb-fill'),order=el('span','bhb-order');
  meter.append(fill);card.append(name,health,meter,order);(s.team==='player'?allyRow:enemyRow).append(card);
  models.set(s.id,{group,ship,ring,targetRing,marker,markerName,markerFill,card,health,fill,order,rendered:false});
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
  commandTitle.textContent='선택 '+selected.length+'척 · 상대 '+(enemy.find(s=>s.id===chosen)?label(enemy.find(s=>s.id===chosen)):'없음');
  commandTitle.dataset.selected=selected.map(s=>s.id).join(',');
  for(const s of view.ships){
   const m=models.get(s.id),isChosen=s.team==='enemy'&&s.id===chosen,selectedShip=s.team==='player'&&s.selected;
   const health=pct(s);m.health.textContent=health+'%';m.card.dataset.hull=String(health);m.card.dataset.status=s.status;m.card.dataset.order=s.order;
   m.fill.style.width=health+'%';m.markerFill.style.width=health+'%';m.order.textContent=s.status==='sunk'?'전투 불가':s.status==='withdrawn'?'후퇴':ORD[s.order]||'대기';
   m.card.setAttribute('aria-pressed',String(selectedShip||isChosen));m.card.disabled=!live(s)||view.phase!=='running';
   m.ring.material.color.set(selectedShip?COLORS.selected:s.team==='player'?COLORS.player:COLORS.enemy);m.targetRing.visible=isChosen;
   m.marker.classList.toggle('chosen',selectedShip||isChosen);
  }
  const running=view.phase==='running';all.disabled=!running||!alive;
  for(const b of formButtons){b.disabled=!running||!selected.length;b.setAttribute('aria-pressed',String(view.formation===b.dataset.action))}
  attack.disabled=!running||!selected.length||!chosen;defend.disabled=hold.disabled=retreat.disabled=!running||!selected.length;
  shell.dataset.phase=view.phase;shell.dataset.tick=String(view.tick);shell.dataset.camera=mode;shell.dataset.selected=view.selected.join(',');shell.dataset.target=chosen||'';shell.dataset.eventSeq=String(lastEvent);
 }
 function sync(){view=getFleetBattleView(state);const newEvents=view.events.filter(e=>e.seq>lastEvent);
  for(const e of newEvents){
   lastEvent=e.seq;const ship=view.ships.find(s=>s.id===e.shipId),target=view.ships.find(s=>s.id===e.targetId);
   if(e.kind==='action_hit'){spawn(ship,'flash');spawn(target,'impact');spawn(target,'smoke');notify((ship?label(ship):'함선')+'의 공격 성공 · '+(target?label(target):'상대')+' 선체 '+(target?pct(target):'—')+'%')}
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
 function setCamera(next){mode=next==='tactical'?'tactical':'overview';border.visible=mode==='tactical';switchView.textContent=mode==='tactical'?'항해 시점':'전술 시점';switchView.setAttribute('aria-pressed',String(mode==='tactical'));refreshHud();look(1)}
 function click(e){const b=e.target.closest('button[data-action]');if(!b||b.disabled)return;const a=b.dataset.action;
  if(a==='camera'){setCamera(mode==='tactical'?'overview':'tactical');return}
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
  const top=portrait?220:compact?74:101,bottom=height-(compact?158:166);
  const usableH=Math.max(95,bottom-top),usableW=Math.max(120,width-(portrait?20:compact?260:340));
  const xmin=Math.min(...ships.map(s=>s.x)),xmax=Math.max(...ships.map(s=>s.x)),zmin=Math.min(...ships.map(s=>s.z)),zmax=Math.max(...ships.map(s=>s.z));
  const units=Math.max(.14,(xmax-xmin+22)/usableW,(zmax-zmin+22)/usableH);
  tacticalUnits+=(units-tacticalUnits)*alpha;
  const cx=(xmin+xmax)*.5,cz=(zmin+zmax)*.5+(height*.5-(top+bottom)*.5)*tacticalUnits;
  tactical.position.lerp(new THREE.Vector3(cx,205,cz),alpha);tactical.up.set(0,0,-1);tactical.lookAt(tactical.position.x,0,tactical.position.z);
  tactical.left=-width*tacticalUnits*.5;tactical.right=width*tacticalUnits*.5;tactical.top=height*tacticalUnits*.5;tactical.bottom=-height*tacticalUnits*.5;tactical.updateProjectionMatrix();
 }

 function look(alpha){
  const active=view.ships.filter(live),ships=active.length?active:view.ships,cx=ships.reduce((n,s)=>n+s.x,0)/ships.length,cz=ships.reduce((n,s)=>n+s.z,0)/ships.length;
  // Ocean and both formations fit; drift remains anchored to actual game ship positions.
  const span=Math.max(20,...ships.map(s=>Math.hypot(s.x-cx,s.z-cz))),dist=clamp(span*1.41+23,42,108);
  overview.position.lerp(new THREE.Vector3(cx+dist*.46,dist*.70,cz+dist*.97),alpha);overview.lookAt(cx,height<550?-2.6:0,cz);if(mode==='tactical')fitTactical(ships,alpha);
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
 }
 function setQuality(q){if(disposed)return;if(!['low','medium','high'].includes(q))throw new RangeError('unknown battle quality');ocean.setQuality(q);/* Ship LOD fixed for this short battle to avoid rebuilding six models. */}
 function dispose(){if(disposed)return;disposed=true;canvas.removeEventListener('pointerup',point);shell.removeEventListener('click',click);shell.remove();
  for(const m of models.values()){m.group.removeFromParent();m.ring.material.dispose();m.targetRing.material.dispose()}
  ringGeometry.dispose();targetRingGeometry.dispose();borderGeo.dispose();border.material.dispose();for(const f of fx)f.sprite.material.dispose();glowTex.dispose();factory.dispose();ocean.dispose();scene.clear();
 }
 resize();sync();update(0);render();
 return Object.freeze({update,render,resize,setCamera,setQuality,getView:()=>getFleetBattleView(state),getEndedState:()=>state.phase==='ended'?restoreFleetBattleState(state):null,dispose,get isEnded(){return state.phase==='ended'},get performanceBudget(){return{ships:factory.budget(quality),ocean:ocean.performanceBudget}}});
}
