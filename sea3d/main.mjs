import * as THREE from './vendor/three.module.min.mjs';
import {createOcean} from './systems/ocean.mjs';
import {createShipModelFactory} from './systems/ship-model.mjs';
import {createLandIndex,formatCoordinates,normalizeLongitude,greatCircleDistanceKm,initialBearingDegrees,assessAnchorage} from './systems/navigation.mjs';
import {createWeatherSnapshot,weatherRegionForPosition,evaluateWeather,advanceWeather,weatherFleetStatus,forecastWeather} from './systems/weather.mjs';
import {mountVoyageUI} from './systems/voyage-ui.mjs';
import {createFleetBattle,prepareBattleFleetFromVoyage,resolveQuickNpcBattle,planFleetBattleSettlement,BATTLE_TICK_MS} from './systems/fleet-battle.mjs';
import {createFleetBattleView} from './systems/fleet-battle-view.mjs';
import {createVictoryMatch,getVictoryView,applyVictoryLobbyAction,applyVerifiedVictoryEvent,advanceVictory} from './systems/victory.mjs';
import {initialFleet,updateFleet,formationOffsets} from './simulation.mjs';
const $=s=>document.querySelector(s),canvas=$('#scene'),world=$('#world');let data=null,landIndex=null,sailing=false,steer=0,navWarning='',lastRiskCheck=0;
const state=initialFleet(),start={latitude:state.latitude,longitude:state.longitude};let lastWater={...start};
const actor='solo-captain',target={latitude:38.65,longitude:-9.85},targetName='대서양 표식 (가상 발견 목표)';
const profile={mode:'solo',capacity:1,durationChoices:[7,30],worldStartDay:1,virtualDays:30,discoveryMode:'per_player',initialBalance:1000,soloTargets:{wealth:2000,discovery:1,trade_profit:500,naval_power:20},discoveryIds:['atlantic-mark'],tradeItemIds:['spice'],ports:[{id:'lisbon',power:10}],shipClasses:[{id:'caravel',power:10}]};
let battleView=null,battleStartClock=0,battleStartLocal=0,battlePaused=false,battleIdSeq=0,battleReceipts=[],quickEnded=null,battleChoosing=false;
let match=applyVictoryLobbyAction(createVictoryMatch(profile,{matchId:'blue-horizon-3d-test',nowMs:0}),{type:'register'},{actorId:actor,nowMs:0}),discovered=false;
let strategy='normal',gameClock=0,lastWeatherAt=0,region=weatherRegionForPosition(state.latitude,state.longitude,{coastal:true,reefRisk:0,currentRisk:.35,nearSafeHarbor:false});
let weather=createWeatherSnapshot({seed:'blue-horizon-voyage-11',nowMs:0,ships:[{id:'flagship',hull:100,supplies:100,resistance:.15},{id:'escort_1',hull:100,supplies:100},{id:'escort_2',hull:100,supplies:100}]});
const nav=()=>({sailing,strategy,formation:state.formation,headingRadians:state.heading,navigationSkill:0,lookout:0});
let wx=evaluateWeather(weather,{region,navigation:nav(),nowMs:0});
const slowMode=()=>innerWidth<900||innerHeight<550||matchMedia('(pointer: coarse)').matches;
let renderer;try{renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})}catch(e){$('#hint').textContent='이 브라우저에서 3D 화면을 시작하지 못했습니다.';$('#status').textContent='WebGL 사용 불가';$('#notice').textContent='3D 지원 브라우저와 그래픽 가속 상태를 확인해 주세요.';throw e;}renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setSize(innerWidth,innerHeight);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
const scene=new THREE.Scene();scene.background=new THREE.Color('#a7c7cb');scene.fog=new THREE.FogExp2('#a0b9b7',.0035);
const camera=new THREE.PerspectiveCamera(48,innerWidth/innerHeight,.3,1500);camera.position.set(26,20,42);
scene.add(new THREE.HemisphereLight('#edf0db','#183b4d',2.0));const sun=new THREE.DirectionalLight('#ffe3aa',2.7);sun.position.set(-90,140,-90);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-80;sun.shadow.camera.right=80;sun.shadow.camera.top=80;sun.shadow.camera.bottom=-80;scene.add(sun);
const mat=(color,roughness=.85,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
function box(parent,w,h,d,x,y,z,m){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o}
const shipFactory=createShipModelFactory(THREE,{quality:slowMode()?'low':'medium',textureSize:slowMode()?256:512});
function makeShip(scale=1,flag='#a94231'){return shipFactory.createShip(scale,flag,{quality:slowMode()?'low':scale===1?'high':'medium',shadows:!slowMode()})}
const fleet=new THREE.Group();scene.add(fleet);const ships=[makeShip(1),makeShip(.68,'#b79149'),makeShip(.68,'#6d8e9b')];ships.forEach(s=>fleet.add(s));
const ocean=createOcean(THREE,{quality:slowMode()?'low':'medium',radius:1380,nearRadius:48,seaState:1,sunDirection:sun.position.clone().normalize(),horizonColor:'#a7c7cb',zenithColor:'#477da2',fogColor:'#a0b9b7',fogDensity:.0035,deepColor:'#0a405c',shallowColor:'#34a99b'});
scene.add(ocean.mesh);
renderer.setPixelRatio(Math.min(devicePixelRatio||1,ocean.performanceBudget.pixelRatio));
// A temporary coastline scene; the world map uses actual Natural Earth polygons.
const terrain=new THREE.Mesh(new THREE.SphereGeometry(1,24,16),mat('#4b6454'));terrain.position.set(-120,-7,-230);terrain.scale.set(200,33,65);terrain.receiveShadow=true;scene.add(terrain);
const port=new THREE.Group();port.position.set(-60,0,-150);scene.add(port);box(port,65,2,3,0,1,0,mat('#c4b49b'));for(let i=0;i<20;i++){let x=(i%7)*8-25,z=-Math.floor(i/7)*8-5,h=3+(i*7%5);box(port,5,h,5,x,h/2,z,mat(i%3?'#ccbda1':'#af9d82'));const roof=new THREE.Mesh(new THREE.ConeGeometry(4,2,4),mat('#a7624b'));roof.position.set(x,h+1,z);roof.rotation.y=Math.PI/4;port.add(roof)}
const enemies=new THREE.Group();enemies.visible=false;scene.add(enemies);const enemyA=makeShip(.83,'#652c27'),enemyB=makeShip(.65,'#652c27');enemies.add(enemyA,enemyB);enemyA.position.set(-20,0,-55);enemyB.position.set(4,0,-65);enemyA.rotation.y=enemyB.rotation.y=Math.PI; // Visual placeholders only, not simulated combat.
function renderWorld(){if(!data)return;const w=world.clientWidth,h=world.clientHeight,d=Math.min(devicePixelRatio,2);world.width=w*d;world.height=h*d;let c=world.getContext('2d');c.scale(d,d);c.fillStyle='#174b65';c.fillRect(0,0,w,h);c.fillStyle='#c7bd91';for(const f of data.features){let geometry=f.geometry;let polys=geometry.type==='Polygon'?[geometry.coordinates]:geometry.type==='MultiPolygon'?geometry.coordinates:[];for(const poly of polys){c.beginPath();for(const ring of poly){ring.forEach(([lon,lat],i)=>{const x=(lon+180)/360*w,y=(90-lat)/180*h;i?c.lineTo(x,y):c.moveTo(x,y)});c.closePath()}c.fill('evenodd')}}let x=(state.longitude+180)/360*w,y=(90-state.latitude)/180*h;c.fillStyle='#ffdd87';c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fill();const tx=(target.longitude+180)/360*w,ty=(90-target.latitude)/180*h;c.strokeStyle='#ffcf78';c.setLineDash([3,3]);c.beginPath();c.moveTo(x,y);c.lineTo(tx,ty);c.stroke();c.setLineDash([]);c.fillStyle='#ffcf78';c.beginPath();c.arc(tx,ty,4,0,Math.PI*2);c.fill();c.font='12px system-ui';c.fillText('표식',tx+8,ty+12)}
fetch('./data/ne_110m_land.geojson').then(r=>{if(!r.ok)throw Error();return r.json()}).then(j=>{data=j;try{landIndex=createLandIndex(j)}catch{landIndex=null}$('#hint').textContent=landIndex?'세계 지도 · 게임용 해안선':'세계 지도 · 항로 판단 보류';renderWorld()}).catch(()=>$('#hint').textContent='세계 지도 자료를 불러오지 못했습니다');
function fit(){ocean.setQuality(slowMode()?'low':'medium');renderer.setPixelRatio(Math.min(devicePixelRatio||1,ocean.performanceBudget.pixelRatio));renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();if(!$('#mapPanel').hidden)renderWorld();if(battleView){battleView.resize(innerWidth,innerHeight);battleView.setQuality(slowMode()?'low':'medium');}}window.addEventListener('resize',fit);
$('#mapToggle').onclick=()=>{$('#mapPanel').hidden=false;renderWorld()};$('#mapClose').onclick=()=>$('#mapPanel').hidden=true;$('#sail').onclick=()=>{sailing=!sailing;$('#sail').textContent=sailing?'정지':'출항'};$('#formation').onclick=()=>{state.formation=state.formation==='line'?'column':'line'};$('#combat').onclick=()=>{state.combat=!state.combat;enemies.visible=state.combat;$('#notice').textContent=state.combat?'적 함선은 시각 배치 시험입니다. 포격·AI·멀티 전투는 아직 없습니다.':'이 화면은 초기 3D 시험판입니다. 역사 고증·전투·멀티플레이는 개발 중입니다.'};
for(const [id,dir] of [['left',-1],['right',1]]){let b=$('#'+id);b.addEventListener('pointerdown',e=>{e.preventDefault();steer=dir;b.setPointerCapture(e.pointerId)});for(const ev of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(ev,()=>steer=0)}window.addEventListener('blur',()=>steer=0);window.addEventListener('keydown',e=>{if(e.key==='ArrowLeft')steer=-1;if(e.key==='ArrowRight')steer=1});window.addEventListener('keyup',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight')steer=0});
// Local voyage prototype only: one real second advances one fictional weather hour
// while sailing. The competitive room clock is a separate server contract.
let last=performance.now(),lastUi=0,lastMapAt=0;

const fillWeather=()=>{
 const ships=weatherFleetStatus(weather),avg=k=>Math.floor(ships.reduce((sum,x)=>sum+x[k],0)/ships.length);
 $('#weatherStatus').textContent=wx.weather.label+' · 선체 '+avg('hull')+'% · 보급 '+avg('supplies');
 $('#weatherHint').textContent=navWarning||'예보: '+forecastWeather({seed:weather.seed,slotMs:weather.slotMs,region,nowMs:weather.cursorMs,slots:2})[1]?.label;
};
$('#weatherMode').onchange=e=>strategy=e.target.value;
const labels={flagship:'기함',escort_1:'호위선 1',escort_2:'호위선 2'};
const clockMs=()=>Math.floor(gameClock);
function snapshot(){
 const status=weatherFleetStatus(weather);
 return {victory:getVictoryView(match,{actorId:actor,nowMs:clockMs()}), mode:match.phase==='finished'?'finished':battleView?'combat':sailing?'sailing':'anchored',
 position:{latitude:state.latitude,longitude:state.longitude},headingRadians:state.heading,
 speedKnots:Math.max(0,state.speed*1.33/1.852),weather:wx,forecast:forecastWeather({seed:weather.seed,slotMs:weather.slotMs,region,nowMs:weather.cursorMs,slots:4}),
 ships:status.map(x=>({...x,label:labels[x.id],supplyCapacity:100})),flagshipId:'flagship',strategy,formation:state.formation,
 route:{destinationName:targetName,distanceKm:greatCircleDistanceKm(state,target),bearingDeg:initialBearingDegrees(state,target),anchorStatus:assessAnchorage(landIndex,state).status,blocked:!!navWarning&&navWarning.includes('육지')},
 capabilities:{goals:['discovery'],goalReasons:{wealth:'시장·금화 원장 미연결',trade_profit:'무역 시스템 미연결',naval_power:'함대전·항구 지배 미연결'},sailing:!!landIndex&&status.some(x=>x.hull>0),steering:status.some(x=>x.hull>0),formation:true,map:!!data,combat:match.phase==='running'&&status.some(x=>x.hull>0),strategies:['normal','reef-sails','detour','anchor']}};
}
function dispatch(a){
 const running=match.phase==='running';
 try{
 if(a.type==='start'){
 if(match.phase!=='lobby'||a.goal!=='discovery'||![7,30].includes(a.durationDays))return {ok:false,message:'현재 발견 목표의 싱글 시험만 시작할 수 있습니다.'};
 match=applyVictoryLobbyAction(match,{type:'vote',goal:a.goal,durationDays:a.durationDays},{actorId:actor,nowMs:clockMs()});
 match=applyVictoryLobbyAction(match,{type:'ready',ready:true},{actorId:actor,nowMs:clockMs()});
 state.heading=initialBearingDegrees(state,target)*Math.PI/180;
 }else if(a.type==='openMap'){if(!data)return {ok:false,message:'지도 준비 중입니다.'};$('#mapPanel').hidden=false;renderWorld();}
 else if(!running)return {ok:false,message:'먼저 항해 목표를 선택하고 시작하세요.'};
 else if(a.type==='steer'&&[-1,0,1].includes(a.direction)){steer=a.direction;}
 else if(a.type==='setSailing'&&typeof a.sailing==='boolean'){
 if(!landIndex)return {ok:false,message:'지도 준비 중입니다.'};if(a.sailing&&!weatherFleetStatus(weather).some(x=>x.hull>0))return {ok:false,message:'운항 가능한 함선이 없습니다.'};if(a.sailing&&strategy==='anchor')strategy='normal';sailing=a.sailing;if(!sailing)state.speed=0;
 }
 else if(a.type==='setStrategy'&&['normal','reef-sails','detour','anchor'].includes(a.strategy)){strategy=a.strategy;if(strategy==='anchor'){sailing=false;state.speed=0;}}
 else if(a.type==='setCombat'&&a.combat===true){if(battleView||battleChoosing||quickEnded)return {ok:false,message:'전투를 진행 중입니다.'};if(!weatherFleetStatus(weather).some(x=>x.hull>0))return {ok:false,message:'전투 가능한 함선이 없습니다.'};battleChoosing=true;sailing=false;steer=0;state.speed=0;$('#battle-choice-message').textContent='';$('#battle-choice').hidden=false;}
 else if(a.type==='setFormation'&&['line','column'].includes(a.formation)){state.formation=a.formation;}
 else return {ok:false,message:'이 시험판에서 지원하지 않는 기능입니다.'};
 return {ok:true};
 }catch(e){return {ok:false,message:'게임 요청을 처리하지 못했습니다.'};}
}
// Solo only. Battle and voyage use one reducer state, and the local accelerated
// clock is advanced by elapsed battle ticks exactly once on settlement. The
// persistent online UTC clock is a separate authoritative server contract.
const CLOCK_RATE=3600;
function startNpcBattle(mode){
 if(!battleChoosing||match.phase!=='running')return;
 const maxTicks=Math.min(1800,Math.floor((match.endsAtMs-clockMs())/(CLOCK_RATE*BATTLE_TICK_MS)));
 if(maxTicks<50){$('#battle-choice-message').textContent='남은 게임 시간이 부족합니다.';return;}
 try{
 const seq=++battleIdSeq,seed=(seq*2654435761>>>0)||1;
 const initial=createFleetBattle({battleId:'npc-'+seq,seed,playerFleet:prepareBattleFleetFromVoyage(weather.ships),formation:state.formation,wind:{heading:0,strength:.4},maxTicks,encounterKind:'npc'});
 battleStartClock=clockMs();battleStartLocal=Math.floor(battleStartClock/CLOCK_RATE);
 battlePaused=false;
 if(mode==='direct'){
  $('#battle-root').hidden=false;$('#voyage-ui').hidden=true;$('#battle-pause-panel').hidden=false;$('#battle-pause').textContent='일시정지';
  battleView=createFleetBattleView(THREE,{renderer,root:$('#battle-root'),initialState:initial,quality:slowMode()?'low':'medium',onReturn:ended=>{settleBattle(ended);battleView.dispose();battleView=null;$('#battle-root').hidden=true;$('#battle-pause-panel').hidden=true;$('#voyage-ui').hidden=false;ui.update();}});
 }else{
  let next=initial;
  for(let i=0;i<6&&next.phase==='running';i++)next=resolveQuickNpcBattle(next,{encounterKind:'npc',mode:'quick-npc',tickBudget:600}).state;
  if(next.phase!=='ended')throw Error('battle_not_finished');
  quickEnded=next;
  const result=next.result;
  const words={victory:'승리',defeat:'패배',retreat:'후퇴',draw:'무승부',timeout:'시간 종료'};
  const elapsedHours=result.endedTick*BATTLE_TICK_MS*CLOCK_RATE/3600000;
  $('#battle-quick-summary').textContent=words[result.outcome]+' · 게임 시간 '+elapsedHours.toFixed(1)+'시간 · 생존 '+result.playerFleet.filter(x=>x.hullMilli>0).length+'척 / '+result.playerFleet.length+'척';
  $('#battle-quick-result').hidden=false;
 }
 battleChoosing=false;$('#battle-choice').hidden=true;
 }catch(e){$('#battle-root').hidden=true;$('#battle-pause-panel').hidden=true;$('#voyage-ui').hidden=false;$('#battle-choice-message').textContent='전투를 시작하지 못했습니다: '+String(e.code||'전투 준비 오류');}
}
function settleBattle(ended){
 // The local game clock runs at CLOCK_RATE. Construct its equivalent
 // synthetic duration contract for the common manual/quick settlement.
 const localEnd=Math.floor(match.endsAtMs/CLOCK_RATE);
 const plan=planFleetBattleSettlement(ended,weather.ships,{timeline:'solo_frozen_clock',worldStartAtMs:0,worldEndAtMs:localEnd,battleStartedAtMs:battleStartLocal,virtualDays:match.durationDays,trustedNowMs:battleStartLocal,appliedBattleIds:battleReceipts});
 if(plan.alreadyApplied)return;
 // Frame clock can be fractional; the authoritative tick charge is exact
 // and never advanced twice. Preserve the original weather cursor and fields.
 const nextClock=Math.min(match.endsAtMs,battleStartClock+plan.time.advanceVirtualMs);
 weather={...weather,ships:plan.fleet};
 wx=evaluateWeather(weather,{region,navigation:nav(),nowMs:weather.cursorMs});
 battleReceipts.push(plan.settlementKey);gameClock=nextClock;
 navWarning='NPC 전투 결과 적용 · '+({victory:'승리',defeat:'패배',retreat:'후퇴',draw:'무승부',timeout:'시간 종료'}[plan.outcome]||plan.outcome);
 sailing=false;steer=0;state.speed=0;
 if(!weatherFleetStatus(weather).some(x=>x.hull>0))navWarning='함대 전멸 · 운항 불가';
}
$('#battle-direct').onclick=()=>startNpcBattle('direct');
$('#battle-quick').onclick=()=>startNpcBattle('quick');
$('#battle-cancel').onclick=()=>{battleChoosing=false;$('#battle-choice').hidden=true;};
$('#battle-pause').onclick=()=>{battlePaused=!battlePaused;$('#battle-pause').textContent=battlePaused?'계속':'일시정지';};
$('#battle-quick-return').onclick=()=>{if(!quickEnded)return;try{settleBattle(quickEnded);quickEnded=null;$('#battle-quick-result').hidden=true;ui.update();}catch(e){$('#battle-quick-summary').textContent='복귀 실패: '+String(e.code||'결과 적용 오류');}};
const ui=mountVoyageUI($('#voyage-ui'),{getSnapshot:snapshot,dispatch},{subtitle:'로컬 싱글 3D 항해 시험 · 가속 게임 시간'});

function loop(now){
 const dt=Math.max(0,Math.min(.05,(now-last)/1000));last=now;
 if(battleView){if(!battlePaused)battleView.update(dt);battleView.render();requestAnimationFrame(loop);return;}
 if(battleChoosing||quickEnded){renderer.render(scene,camera);requestAnimationFrame(loop);return;}
 if(match.phase==='running')gameClock=Math.min(match.endsAtMs,gameClock+dt*3600000);
 if(gameClock-lastWeatherAt>=900000||wx.weather.regionId!==region.id){
  const step=advanceWeather(weather,{nowMs:Math.floor(gameClock),region,navigation:nav(),maxSegments:8});
  weather=step.snapshot;wx=step.current;lastWeatherAt=weather.cursorMs;
  if(step.travel.headingDriftRadians)state.heading+=step.travel.headingDriftRadians;
 }
 updateFleet(state,dt,steer,sailing,{speedMultiplier:wx.speedMultiplier,routeDistanceMultiplier:wx.routeDistanceMultiplier});
 if(landIndex&&sailing&&now-lastRiskCheck>900){
  lastRiskCheck=now;
  const info=landIndex.classify(state),route=landIndex.checkRoute(lastWater,state);
  if(info==='land'||info==='coast'||route.status==='land_or_coast'){state.latitude=lastWater.latitude;state.longitude=lastWater.longitude;sailing=false;state.speed=0;$('#sail').textContent='출항';navWarning='게임 지도에서 육지 접근 · 항로 변경 필요';}
  else {navWarning=route.status==='unknown'?'지도 해상도 한계 · 항로 주의':'';if(info==='water'&&route.status==='likely_water')lastWater={latitude:state.latitude,longitude:state.longitude};const coast=landIndex.nearestCoastKm(state);const dist=typeof coast==='number'?coast:coast?.distanceKm;region=weatherRegionForPosition(state.latitude,state.longitude,{coastal:Number.isFinite(dist)&&dist<30,reefRisk:0,currentRisk:.35,nearSafeHarbor:false});}
 }
 if(match.phase==='running'){
   if(!discovered&&clockMs()<match.endsAtMs&&greatCircleDistanceKm(state,target)<=4){
     match=applyVerifiedVictoryEvent(match,{seq:match.eventSeq+1,kind:'discover',placeId:'atlantic-mark'},{actorId:actor,nowMs:clockMs()});discovered=true;sailing=false;state.speed=0;navWarning='대서양 표식 발견 · 목표 달성';
   }
   match=advanceVictory(match,clockMs());
   if(match.phase==='finished'){sailing=false;steer=0;state.speed=0;}
 }
 const t=state.time,distance=(state.latitude-start.latitude)*900,east=normalizeLongitude(state.longitude-start.longitude)*900;
 port.position.set(-60-east,0,-150+distance);terrain.position.set(-120-east,-7,-230+distance);
 fleet.rotation.y=state.heading;const offsets=formationOffsets(state.formation);ships[0].position.set(0,0,0);ships[1].position.set(offsets[0][0],0,offsets[0][1]);ships[2].position.set(offsets[1][0],0,offsets[1][1]);
 const liveWeather=weatherFleetStatus(weather);ships.forEach((ship,i)=>ship.visible=(liveWeather.find(x=>x.id===['flagship','escort_1','escort_2'][i])?.hull??0)>0);
 const seaState=Math.max(.35,Math.min(2,wx.fictionalWaveHeight/1.6+.5));ocean.setCoast(Math.hypot(terrain.position.x,terrain.position.z)<750?{center:[terrain.position.x,terrain.position.z],radii:[terrain.scale.x,terrain.scale.z],shallowRange:44,strength:1}:null);ocean.update(t,{center:[fleet.position.x,fleet.position.z],seaState});
 const fogDensity=.0035+(1-wx.visibility)*.014;scene.fog.density=fogDensity;ocean.setFog('#a0b9b7',fogDensity);
 fleet.updateMatrixWorld(true);const direction=new THREE.Vector3(0,0,-1).applyAxisAngle(new THREE.Vector3(0,1,0),state.heading);
 const wakes=ships.map((ship,i)=>{const w=ship.getWorldPosition(new THREE.Vector3()),sw=ocean.sample(w.x,w.z,t);ship.position.y=sw.height;ship.rotation.z=Math.atan(sw.slope[0])*.55;ship.rotation.x=-Math.atan(sw.slope[1])*.55;return {position:[w.x,w.z],forward:[direction.x,direction.z],strength:Math.max(0,Math.min(1,state.speed))}});ocean.setWakes(sailing?wakes:[]);
 const desired=new THREE.Vector3(slowMode()?28:25,slowMode()?18:21,slowMode()?44:39).applyAxisAngle(new THREE.Vector3(0,1,0),state.heading);camera.position.lerp(desired,.035);camera.lookAt(slowMode()?4:2,4,-7);
 if(now-lastUi>200){lastUi=now;$('#status').textContent='함선 '+ships.length+'척 · '+(state.formation==='line'?'횡대':'종대')+' · '+(sailing?'항해 중':'정지');$('#position').textContent=formatCoordinates(state,2,{locale:'ko'});fillWeather();}
 if(!$('#mapPanel').hidden&&now-lastMapAt>900){lastMapAt=now;renderWorld()}
 renderer.render(scene,camera);requestAnimationFrame(loop)
}
fillWeather();requestAnimationFrame(loop);
