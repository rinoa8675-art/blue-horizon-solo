import {getBankView} from './systems/bank.mjs';
import {executeBankAtPort} from './systems/bank-integration.mjs';
import {mountBank} from './systems/bank-view.mjs';
import * as THREE from './vendor/three.module.min.mjs';
import {createOcean} from './systems/ocean.mjs';
import {createShipModelFactory} from './systems/ship-model.mjs';
import {createHarborDetail} from './systems/harbor-detail.mjs';
import {selectHarborVisual} from './systems/harbor-placement.mjs';
import {createLandIndex,formatCoordinates,normalizeLongitude,greatCircleDistanceKm,initialBearingDegrees,assessAnchorage} from './systems/navigation.mjs';
import {createWeatherSnapshot,weatherRegionForPosition,evaluateWeather,advanceWeather,weatherFleetStatus,forecastWeather} from './systems/weather.mjs';
import {mountVoyageUI} from './systems/voyage-ui.mjs';
import {PORT_PROFILE_FIELDS,DEFAULT_PORT_CATALOG,createPortEconomy,getPortContext,getPortMarket,quotePortTrade,quotePortService,executePortAction,recordPortVoyageSegment,applyTrustedPortCapture} from './systems/port-economy.mjs';
import {mountPortEconomyView} from './systems/port-economy-view.mjs';
import {quoteFleetPartRepair,planFleetPartRepair} from './systems/fleet-maintenance.mjs';
import {operationalVoyagePartModifiers} from './systems/voyage-parts.mjs';
import {mountLocationMenu,allowedLocationActions,resolveLocationMenu} from './systems/location-menu.mjs';
import {createResearchState,getResearchView,startResearch,researchWeatherModifiers} from './systems/research.mjs';
import {mountResearchView} from './systems/research-view.mjs';
import {mountTerritoryView} from './systems/territory-view.mjs';
import {createTerritoryContest,createTerritoryResult,planTerritoryResultApplication} from './systems/territory-turns.mjs';
import {createFleetBattle,prepareBattleFleetFromVoyage,resolveQuickNpcBattle,planFleetBattleSettlement,BATTLE_TICK_MS} from './systems/fleet-battle.mjs';
import {createFleetBattleView} from './systems/fleet-battle-view.mjs';
import {createNpcLootState,registerNpcLootEncounter,quoteNpcLoot,commitNpcLoot,closeNpcLootEncounter} from './systems/npc-loot.mjs';
import {mountNpcLootView} from './systems/npc-loot-view.mjs';
import {createVictoryMatch,getVictoryView,applyVictoryLobbyAction,applyVerifiedVictoryEvent,advanceVictory} from './systems/victory.mjs';
import {initialFleet,updateFleet,formationOffsets} from './simulation.mjs';
import {createSoloCheckpoint,validateSoloCheckpoint,assessCheckpointBoundary} from './systems/solo-checkpoint.mjs';
import {mountSoloCloudUI} from './systems/solo-cloud-view.mjs';
import {WorldBridge} from './systems/world-bridge.mjs';
import {mountWorldCampaign} from './systems/world-campaign-view.mjs';
import {createWorldVoyageDisplay} from './systems/world-voyage-display.mjs';
import {createWorldVoyageMap3D} from './systems/world-voyage-map3d.mjs';
import {WORLD_PORT_CATALOG,WORLD_ROUTES,mergeWorldVictoryProfile,getSoloWorldProgression,getWorldPortContext,executeWorldPortAction,planWorldRoute,SUGGESTED_SOLO_TARGETS,WORLD_CLOCK_RECOMMENDATION} from './systems/world-progression.mjs';
import {mountWorldDestinationView} from './systems/world-destination-view.mjs';
import {loadGlobalAtlas} from './systems/global-atlas.mjs';
import {prepareGlobalCampaign,globalLocalLobby,globalVoyagePlan,globalAdjacentRoutes,globalShipPreview,GLOBAL_MOTION_CLOCK_RATE} from './systems/global-campaign.mjs';
import {mountGlobalModeControls,mountGlobalRoutePicker,mountGlobalShipPreview} from './systems/global-mode-view.mjs';
import {createGlobalPortSearch} from './systems/global-port-search.mjs';
import {createGlobalSaveContext} from './systems/global-checkpoint.mjs';
import {prepareGlobalRestoreModel} from './systems/global-restore-model.mjs';
import {canUseSoloCheckpoint} from './systems/campaign-save-policy.mjs';
import {createGlobalShipyardState,getGlobalShipyardView,quoteGlobalShipyard,commitGlobalShipyard} from './systems/global-shipyard.mjs';
import {mountGlobalShipyard} from './systems/global-shipyard-view.mjs';
import {loadJoseonModel,disposeModel} from './systems/joseon-model.mjs';
const $=s=>document.querySelector(s),canvas=$('#scene'),world=$('#world');let data=null,landIndex=null,sailing=false,steer=0,navWarning='',lastRiskCheck=0;
const state=initialFleet(),start={latitude:state.latitude,longitude:state.longitude};let lastWater={...start};
const actor='solo-captain',discoveryTarget={latitude:38.65,longitude:-9.85};let target={...discoveryTarget},targetName='대서양 표식 (가상 발견 목표)',portEconomy=null,locationRevision=0,portModalOpen=false,travelLog=[],territoryView=null,territorySeq=0,territoryReceipts=[],territoryActive=null;
const profile={mode:'solo',capacity:1,durationChoices:[7,30],worldStartDay:1,virtualDays:30,discoveryMode:'per_player',initialBalance:1000,soloTargets:{wealth:2000,discovery:1,trade_profit:500,naval_power:40},discoveryIds:['atlantic-mark',...PORT_PROFILE_FIELDS.discoveryIds],tradeItemIds:[...PORT_PROFILE_FIELDS.tradeItemIds],ports:PORT_PROFILE_FIELDS.ports.map(p=>({...p})),shipClasses:[{id:'caravel',power:10}]};
let extendedWorld=false,atlasView=null,activeRoute=null,routeAuto=false,routeIndex=0;
let globalWorld=false,globalCampaign=null,globalLoading=false,globalAtlas=null,globalShipCatalog=null,globalShipView=null,globalShipyard=null;
const usesRouteAtlas=()=>extendedWorld||globalWorld;
const globalRead=async path=>{const r=await fetch('./data/global-atlas/'+path);if(!r.ok)throw Error('global_data_missing');return r.json()};
async function selectGlobalCampaign(options={}){
 if(globalLoading||match.phase!=='lobby')return {ok:false,message:'새 항해 시작 전만 변경 가능합니다.'};globalLoading=true;
 try{globalAtlas??=await loadGlobalAtlas(globalRead);globalShipCatalog??=await globalRead('ships.json');const candidate=await prepareGlobalCampaign(globalAtlas,options);if(match.phase!=='lobby')throw Error('lobby_closed');
 globalSaveContext=null;globalSaveContextPending=null;globalSaveContextError='';globalCampaign=candidate;globalWorld=true;extendedWorld=false;match=globalLocalLobby(candidate,actor,clockMs());CLOCK_RATE=GLOBAL_MOTION_CLOCK_RATE;return {ok:true};
 }catch{return {ok:false,message:'세계 항해 지도를 불러오지 못했습니다. 기존 모드는 유지됩니다.'};}finally{globalLoading=false;}
}
const globalYearInfo=()=>{if(!globalCampaign)return null;const v=getVictoryView(match,{actorId:actor,nowMs:clockMs()}),days=v.clock?.virtualElapsedDays??0;return {elapsedYears:days/365,yearLabel:(globalCampaign.scenario.yearGates?'세계 시간 ':'가상 시대 · ')+(globalCampaign.scenario.startYear+Math.floor(days/365))+'년 '+(days%365+1)+'일 / 20년',scenarioId:globalCampaign.scenario.id,startPortId:globalCampaign.startPortId,portCount:globalCampaign.ports.length,loading:globalLoading};};
let battleView=null,battleStartClock=0,battleStartLocal=0,battlePaused=false,battleIdSeq=0,battleReceipts=[],quickEnded=null,battleChoosing=false;
let npcLoot=null,pendingLoot=null,npcLootView=null;
let researchState=null,researchPanel=null,bankPanel=null;
let cloudControls=null,cloudBridge=null,cloudBusy=false,cloudModal=false,globalSaveContext=null,globalSaveContextPending=null,globalSaveContextError='';
const makeLobby=(expanded=false)=>applyVictoryLobbyAction(createVictoryMatch(expanded?mergeWorldVictoryProfile({...profile,durationChoices:[30]},{soloTargets:SUGGESTED_SOLO_TARGETS[30]}):profile,{matchId:expanded?'blue-horizon-world-campaign':'blue-horizon-3d-test',nowMs:0}),{type:'register'},{actorId:actor,nowMs:0});
let match=makeLobby(),discovered=false;
const catalog=()=>globalWorld?globalCampaign.ports:extendedWorld?WORLD_PORT_CATALOG:DEFAULT_PORT_CATALOG;
const currentPortContext=()=>extendedWorld?getWorldPortContext(portEconomy,match,portCtx()):getPortContext(portEconomy,match,portCtx());
function closeAtlas(){atlasView?.destroy();atlasView=null;$('#voyage-ui').inert=false;ui.update();}
function openAtlas(){
 if(atlasView||!data||!landIndex||!portEconomy)return;
 if(globalWorld){const dock=dockedHarbor(),from=dock?.id??null;atlasView=mountGlobalRoutePicker({root:document.body,portId:from,portName:dock?.name,choices:globalAdjacentRoutes(globalCampaign,from),yearLabel:globalYearInfo().yearLabel,selectedTo:activeRoute?.to,onChooseRoute:proposal=>{
  const fresh=globalVoyagePlan(globalCampaign,proposal.from,proposal.to);
  if(match.phase!=='running'||sailing||proposal.from!==dockedHarbor()?.id||!globalAdjacentRoutes(globalCampaign,proposal.from).some(r=>r.id===proposal.routeId&&r.to===proposal.to)||!fresh.ok||fresh.waypoints.length<2)return {accepted:false};
  if(landIndex.checkRoute(state,fresh.waypoints[0],{stepKm:2,maxSamples:128}).status!=='likely_water')return {accepted:false};
  activeRoute={...fresh,from:proposal.from,to:proposal.to};routeIndex=greatCircleDistanceKm(state,fresh.waypoints[0])<.5?1:0;routeAuto=false;setPortDestination(activeRoute.to);return {accepted:true};
 },onOpenAtlas:()=>{atlasView?.destroy();atlasView=null;openGlobalAtlasSearch();},onClose:closeAtlas});$('#voyage-ui').inert=true;return;}
 const getContext=()=>({verifiedCurrentPortId:dockedHarbor()?.id??null,visitedPortIds:getSoloWorldProgression(match,actor).visited,goal:match.goal,canChooseRoute:match.phase==='running'&&!!dockedHarbor()&&!sailing});
 atlasView=mountWorldDestinationView({root:document.body,landIndex,geojson:data,getContext,onChooseRoute:proposal=>{
  const c=getContext(),fresh=planWorldRoute(landIndex,{from:c.verifiedCurrentPortId,to:proposal.to,visitedPortIds:c.visitedPortIds});
  if(!c.canChooseRoute||proposal.from!==c.verifiedCurrentPortId||!fresh.ok||fresh.waypoints.length<2)return {accepted:false};
  // From verified current dock position, require a safe connector back to the chart's origin.
  if(landIndex.checkRoute(state,fresh.waypoints[0],{stepKm:2,maxSamples:128}).status!=='likely_water')return {accepted:false};
  activeRoute={...fresh,from:proposal.from,to:proposal.to};routeIndex=greatCircleDistanceKm(state,fresh.waypoints[0])<.5?1:0;routeAuto=false;
  setPortDestination(activeRoute.to);return {accepted:true};
 },onClose:closeAtlas});$('#voyage-ui').inert=true;
}
function openGlobalAtlasSearch(){
 if(atlasView||!globalWorld||!data||!landIndex||!portEconomy)return;
 const search=createGlobalPortSearch({campaign:globalCampaign,actorId:actor,getDock:()=>dockedHarbor()?.id??null,getMatch:()=>match});
 atlasView=mountWorldDestinationView({root:document.body,landIndex,geojson:data,catalog:search.catalog,regions:search.regions,routes:search.routes,getProgression:search.progression,planRoute:search.plan,validateAtlas:search.proof,tradeHints:search.tradeHints,notice:search.notice,isRouteOpen:search.routeOpen,getContext:()=>({...search.context(),canChooseRoute:search.context().canChooseRoute&&!sailing}),onChooseRoute:proposal=>{
  const from=dockedHarbor()?.id??null,fresh=search.plan(landIndex,{from,to:proposal.to});
  if(match.phase!=='running'||sailing||proposal.from!==from||!fresh.ok||fresh.waypoints.length<2||landIndex.checkRoute(state,fresh.waypoints[0],{stepKm:2,maxSamples:128}).status!=='likely_water')return {accepted:false};
  activeRoute={...fresh,from,to:proposal.to};routeIndex=greatCircleDistanceKm(state,fresh.waypoints[0])<.5?1:0;routeAuto=false;setPortDestination(activeRoute.to);return {accepted:true};
 },onClose:closeAtlas});$('#voyage-ui').inert=true;
}
function nextRouteSteering(dt,components){
 if(!usesRouteAtlas()||!routeAuto||!sailing||!activeRoute)return steer;
 const waypoint=activeRoute.waypoints[routeIndex];if(!waypoint)return 0;
 const d=greatCircleDistanceKm(state,waypoint),end=routeIndex===activeRoute.waypoints.length-1;
 if(d< (end?1:.4)){
  if(end){sailing=false;state.speed=0;routeAuto=false;syncPortVoyage();navWarning='선택 항로 도착 · 항구 메뉴에서 입항하세요.';return 0;}
  routeIndex++;
 }
 const q=activeRoute.waypoints[routeIndex],heading=initialBearingDegrees(state,q)*Math.PI/180;
 const delta=Math.atan2(Math.sin(heading-state.heading),Math.cos(heading-state.heading));
 return Math.max(-1,Math.min(1,delta/Math.max(.001,dt*.5*components.turnMultiplier)));
}
let strategy='normal',gameClock=0,lastWeatherAt=0,region=weatherRegionForPosition(state.latitude,state.longitude,{coastal:true,reefRisk:0,currentRisk:.35,nearSafeHarbor:false});
let weather=createWeatherSnapshot({seed:'blue-horizon-voyage-11',nowMs:0,ships:[{id:'flagship',hull:100,supplies:100,resistance:.15},{id:'escort_1',hull:100,supplies:100},{id:'escort_2',hull:100,supplies:100}]});
let battlePartsById=Object.fromEntries(weather.ships.map(ship=>[ship.id,{sailMilli:100000,steeringMilli:100000}]));
// Harbor shelter comes only from the verified local port reducer, not from map proximity or a UI setting.
function dockedHarbor(){const dock=portEconomy?.players[actor];return dock?.mode==='docked'&&portEconomy?.ports[dock.portId]?portEconomy.ports[dock.portId]:null;}
function weatherContext(atMs=weather.cursorMs){const harbor=dockedHarbor();return {region:harbor?weatherRegionForPosition(harbor.anchor.latitude,harbor.anchor.longitude,{coastal:true,reefRisk:0,currentRisk:0,nearSafeHarbor:true}):region,navigation:{sailing:harbor?false:sailing,strategy:harbor?'shelter':strategy,formation:state.formation,headingRadians:state.heading,...(researchState?researchWeatherModifiers(researchState,match,{actorId:actor,nowMs:Math.max(clockMs(),atMs),effectAtMs:atMs}):{navigationSkill:0,lookout:0})}};}
const nav=()=>weatherContext().navigation;
// Flush the old context at a dock/depart boundary, so arrival never erases earlier sea exposure.
function nextResearchBoundary(from,target){const records=researchState?.players.find(p=>p.id===actor)?.records??[];return records.reduce((end,r)=>r.finishAtMs>from&&r.finishAtMs<end?r.finishAtMs:end,target);}
function settleWeatherBoundary(){const target=clockMs();let candidate=weather,step=null;for(let i=0;candidate.cursorMs<target&&i<64;i++){step=advanceWeather(candidate,{...weatherContext(candidate.cursorMs),nowMs:nextResearchBoundary(candidate.cursorMs,target),maxSegments:32});candidate=step.snapshot;}if(candidate.cursorMs!==target)throw Error('weather_boundary_incomplete');weather=candidate;lastWeatherAt=weather.cursorMs;wx=evaluateWeather(weather,{...weatherContext(weather.cursorMs),nowMs:weather.cursorMs});publishFleetSnapshot();}

let wx=evaluateWeather(weather,{...weatherContext(),nowMs:0});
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
let optionalVisualControls=null;import('./systems/optional-visuals.mjs').then(({mountOptionalVisuals})=>{optionalVisualControls=mountOptionalVisuals({THREE,ships});}).catch(error=>console.warn('Optional visuals unavailable',error));
const ocean=createOcean(THREE,{quality:slowMode()?'low':'medium',radius:1380,nearRadius:48,seaState:1,sunDirection:sun.position.clone().normalize(),horizonColor:'#a7c7cb',zenithColor:'#477da2',fogColor:'#a0b9b7',fogDensity:.0035,deepColor:'#0a405c',shallowColor:'#34a99b'});
scene.add(ocean.mesh);
renderer.setPixelRatio(Math.min(devicePixelRatio||1,ocean.performanceBudget.pixelRatio));
// A temporary coastline scene; the world map uses actual Natural Earth polygons.
const terrain=new THREE.Mesh(new THREE.SphereGeometry(1,24,16),mat('#4b6454'));terrain.position.set(-120,-7,-230);terrain.scale.set(200,33,65);terrain.receiveShadow=true;scene.add(terrain);
const port=new THREE.Group();port.position.set(-60,0,-150);scene.add(port);const genericPort=new THREE.Group();port.add(genericPort);box(genericPort,65,2,3,0,1,0,mat('#c4b49b'));for(let i=0;i<20;i++){let x=(i%7)*8-25,z=-Math.floor(i/7)*8-5,h=3+(i*7%5);box(genericPort,5,h,5,x,h/2,z,mat(i%3?'#ccbda1':'#af9d82'));const roof=new THREE.Mesh(new THREE.ConeGeometry(4,2,4),mat('#a7624b'));roof.position.set(x,h+1,z);roof.rotation.y=Math.PI/4;genericPort.add(roof)}
let harborDetail=null;function fitHarborDetail(){const quality=slowMode()?'low':'high';if(harborDetail?.statistics.quality===quality)return;if(harborDetail){port.remove(harborDetail.group);harborDetail.dispose();}harborDetail=createHarborDetail(THREE,{quality,shadows:!slowMode()});port.add(harborDetail.group);harborDetail.group.visible=false;}fitHarborDetail();
function placeHarborVisual(){const visual=selectHarborVisual(state,catalog(),dockedHarbor()?.id??null);port.visible=terrain.visible=!!visual;genericPort.visible=!!visual&&!visual.detail;harborDetail.group.visible=!!visual&&visual.detail;port.userData.visualPortId=visual?.id??null;port.userData.visualKind=visual?.detail?'lisbon-detail':visual?'generic':null;if(visual){port.position.set(visual.x,0,visual.z);terrain.position.set(visual.terrainX,visual.detail?-14:-7,visual.terrainZ);terrain.scale.set(visual.detail?130:200,visual.detail?23:33,visual.detail?55:65);}return visual;}
const enemies=new THREE.Group();enemies.visible=false;scene.add(enemies);const enemyA=makeShip(.83,'#652c27'),enemyB=makeShip(.65,'#652c27');enemies.add(enemyA,enemyB);enemyA.position.set(-20,0,-55);enemyB.position.set(4,0,-65);enemyA.rotation.y=enemyB.rotation.y=Math.PI; // Visual placeholders only, not simulated combat.
function renderWorld(){if(!data)return;const w=world.clientWidth,h=world.clientHeight,d=Math.min(devicePixelRatio,2);world.width=w*d;world.height=h*d;let c=world.getContext('2d');c.scale(d,d);c.fillStyle='#174b65';c.fillRect(0,0,w,h);c.fillStyle='#c7bd91';for(const f of data.features){let geometry=f.geometry;let polys=geometry.type==='Polygon'?[geometry.coordinates]:geometry.type==='MultiPolygon'?geometry.coordinates:[];for(const poly of polys){c.beginPath();for(const ring of poly){ring.forEach(([lon,lat],i)=>{const x=(lon+180)/360*w,y=(90-lat)/180*h;i?c.lineTo(x,y):c.moveTo(x,y)});c.closePath()}c.fill('evenodd')}}let x=(state.longitude+180)/360*w,y=(90-state.latitude)/180*h;c.fillStyle='#ffdd87';c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fill();const tx=(target.longitude+180)/360*w,ty=(90-target.latitude)/180*h;c.strokeStyle='#ffcf78';c.setLineDash([3,3]);c.beginPath();c.moveTo(x,y);c.lineTo(tx,ty);c.stroke();c.setLineDash([]);c.fillStyle='#ffcf78';c.beginPath();c.arc(tx,ty,4,0,Math.PI*2);c.fill();c.font='12px system-ui';c.fillText(targetName.split(' ')[0],tx+8,ty+12)}
fetch('./data/ne_110m_land.json').then(r=>{if(!r.ok)throw Error();return r.json()}).then(j=>{data=j;try{landIndex=createLandIndex(j)}catch{landIndex=null}$('#hint').textContent=landIndex?'세계 지도 · 게임용 해안선':'세계 지도 · 항로 판단 보류';renderWorld()}).catch(()=>$('#hint').textContent='세계 지도 자료를 불러오지 못했습니다');
function fit(){fitHarborDetail();ocean.setQuality(slowMode()?'low':'medium');renderer.setPixelRatio(Math.min(devicePixelRatio||1,ocean.performanceBudget.pixelRatio));renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();if(!$('#mapPanel').hidden)renderWorld();if(battleView){battleView.resize(innerWidth,innerHeight);battleView.setQuality(slowMode()?'low':'medium');}}window.addEventListener('resize',fit);
$('#mapToggle').onclick=()=>{$('#mapPanel').hidden=false;renderWorld()};$('#mapClose').onclick=()=>$('#mapPanel').hidden=true;$('#sail').onclick=()=>{sailing=!sailing;$('#sail').textContent=sailing?'정지':'출항'};$('#formation').onclick=()=>{state.formation=state.formation==='line'?'column':'line'};$('#combat').onclick=()=>{state.combat=!state.combat;enemies.visible=state.combat;$('#notice').textContent=state.combat?'적 함선은 시각 배치 시험입니다. 포격·AI·멀티 전투는 아직 없습니다.':'이 화면은 초기 3D 시험판입니다. 역사 고증·전투·멀티플레이는 개발 중입니다.'};
for(const [id,dir] of [['left',-1],['right',1]]){let b=$('#'+id);b.addEventListener('pointerdown',e=>{e.preventDefault();steer=dir;b.setPointerCapture(e.pointerId)});for(const ev of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(ev,()=>steer=0)}window.addEventListener('blur',()=>steer=0);window.addEventListener('keydown',e=>{if(e.key==='ArrowLeft')steer=-1;if(e.key==='ArrowRight')steer=1});window.addEventListener('keyup',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight')steer=0});
// Local voyage prototype only: one real second advances one fictional weather hour
// while sailing. The competitive room clock is a separate server contract.
let last=performance.now(),lastUi=0,lastMapAt=0,lastCloudUi=0;

const fillWeather=()=>{
 const ships=weatherFleetStatus(weather),avg=k=>Math.floor(ships.reduce((sum,x)=>sum+x[k],0)/ships.length);
 $('#weatherStatus').textContent=wx.weather.label+' · 선체 '+avg('hull')+'% · 보급 '+avg('supplies');
 $('#weatherHint').textContent=navWarning||'예보: '+forecastWeather({seed:weather.seed,slotMs:weather.slotMs,region:weatherContext().region,nowMs:weather.cursorMs,slots:2})[1]?.label;
};
$('#weatherMode').onchange=e=>strategy=e.target.value;
const labels={flagship:'기함',escort_1:'호위선 1',escort_2:'호위선 2'};
const clockMs=()=>Math.floor(gameClock);
function snapshot(){
 const status=weatherFleetStatus(weather);
 return {campaign:globalWorld?'global':extendedWorld?'extended':'classic',globalCampaign:globalYearInfo()??{loading:globalLoading},victory:getVictoryView(match,{actorId:actor,nowMs:clockMs()}), mode:match.phase==='finished'?'finished':battleView?'combat':portEconomy?.players[actor]?.mode==='docked'?'port':sailing?'sailing':'anchored',
 position:{latitude:state.latitude,longitude:state.longitude},headingRadians:state.heading,
 speedKnots:Math.max(0,state.speed*1.33/1.852),weather:wx,forecast:forecastWeather({seed:weather.seed,slotMs:weather.slotMs,region:weatherContext().region,nowMs:weather.cursorMs,slots:4}),
 ships:status.map(x=>({...x,label:labels[x.id],supplyCapacity:100,parts:{...battlePartsById[x.id]}})),flagshipId:'flagship',strategy,formation:state.formation,
 route:{destinationName:targetName+(routeAuto?' · 자동항해':''),distanceKm:greatCircleDistanceKm(state,target),bearingDeg:initialBearingDegrees(state,routeAuto&&activeRoute?activeRoute.waypoints[routeIndex]:target),anchorStatus:assessAnchorage(landIndex,state).status,blocked:!!navWarning&&navWarning.includes('육지')},
 capabilities:{goals:landIndex?['discovery','wealth','trade_profit','naval_power']:[],goalReasons:{wealth:'지도·경제 준비 중',trade_profit:'지도·경제 준비 중',naval_power:'항구 지배 미연결'},sailing:!!landIndex&&status.some(x=>x.hull>0),steering:status.some(x=>x.hull>0),formation:true,map:!!data,location:!!portEconomy,port:!!portEconomy,combat:match.phase==='running'&&portEconomy?.players[actor]?.mode!=='docked'&&status.some(x=>x.hull>0),strategies:['normal','reef-sails','detour','anchor']}};
}
function dispatch(a){
 if(cloudBusy||cloudModal)return {ok:false,message:'서버 저장 확인을 마치고 계속하세요.'};
 const running=match.phase==='running';
 if(pendingLoot)return {ok:false,message:'전투 획득물을 먼저 선택하거나 포기하세요.'};
 try{
 if(a.type==='setGlobalOptions'){if(!globalWorld)return {ok:false,message:'세계 항해를 먼저 선택하세요.'};return selectGlobalCampaign({scenarioId:a.scenarioId,startPortId:a.startPortId});}
 if(globalLoading)return {ok:false,message:'세계 지도를 불러오는 중입니다.'};
 if(a.type==='setCampaign'){
 if(match.phase!=='lobby'||!['classic','extended','global'].includes(a.campaign))return {ok:false,message:'새 항해 시작 전만 변경 가능합니다.'};
 if(a.campaign==='global')return selectGlobalCampaign();
 globalWorld=false;globalCampaign=null;globalSaveContext=null;globalSaveContextPending=null;globalSaveContextError='';extendedWorld=a.campaign==='extended';match=makeLobby(extendedWorld);CLOCK_RATE=extendedWorld?WORLD_CLOCK_RECOMMENDATION.gameMsPerMotionMs:3600;
 }else if(a.type==='start'){
 if(cloudControls&&!cloudControls.startAllowed())return {ok:false,message:'서버 저장을 먼저 확인하고 이어하기 또는 새 항해를 선택하세요.'};
 if(match.phase!=='lobby'||!landIndex||!['discovery','wealth','trade_profit','naval_power'].includes(a.goal)||![7,30].includes(a.durationDays))return {ok:false,message:'지도 준비 후 사용 가능한 싱글 목표를 선택하세요.'};
 const proposed=applyVictoryLobbyAction(match,{type:'vote',goal:a.goal,durationDays:a.durationDays},{actorId:actor,nowMs:clockMs()});
 const started=applyVictoryLobbyAction(proposed,{type:'ready',ready:true},{actorId:actor,nowMs:clockMs()});
 const opening=createPortEconomy(started,{landIndex,motionNowMs:motionNowMs(),...(globalWorld?{ports:globalCampaign.ports,startPortId:globalCampaign.startPortId}:extendedWorld?{ports:WORLD_PORT_CATALOG}:{})});
 match=started;portEconomy=opening;
 if(globalWorld){Object.assign(state,{...globalCampaign.startAnchor,speed:0,heading:0});lastWater={...globalCampaign.startAnchor};region=weatherRegionForPosition(state.latitude,state.longitude,{coastal:true,reefRisk:0,currentRisk:.35,nearSafeHarbor:false});}
 npcLoot=createNpcLootState(portEconomy,match);
  researchState=createResearchState(match);
 publishFleetSnapshot();
 if(globalWorld)globalShipyard=createGlobalShipyardState(match);
 if(globalWorld)setPortDestination(globalCampaign.startPortId);else if(extendedWorld)setPortDestination('lisbon');else if(a.goal!=='discovery')setPortDestination('setubal');
 state.heading=initialBearingDegrees(state,target)*Math.PI/180;
 }else if(a.type==='openMap'){if(usesRouteAtlas()&&portEconomy){openAtlas();return {ok:true};}if(!data)return {ok:false,message:'지도 준비 중입니다.'};$('#mapPanel').hidden=false;renderWorld();}
 else if(!running)return {ok:false,message:'먼저 항해 목표를 선택하고 시작하세요.'};
 else if(a.type==='openLocation'){syncPortVoyage();locationMenu.open();}
 else if(a.type==='openPort'){syncPortVoyage();portView.open('overview');}
 else if(a.type==='steer'&&[-1,0,1].includes(a.direction)){if(a.direction!==0)routeAuto=false;steer=a.direction;}
 else if(a.type==='setSailing'&&typeof a.sailing==='boolean'){
 if(!landIndex)return {ok:false,message:'지도 준비 중입니다.'};if(a.sailing&&!weatherFleetStatus(weather).some(x=>x.hull>0))return {ok:false,message:'운항 가능한 함선이 없습니다.'};if(a.sailing&&strategy==='anchor')strategy='normal';if(a.sailing&&portEconomy?.players[actor]?.mode==='docked'){
  if(usesRouteAtlas()&&(!activeRoute||activeRoute.from!==dockedHarbor()?.id))return {ok:false,message:'항해일지에서 검증된 목적지를 먼저 선택하세요.'};
  commitPort({type:'depart',seq:nextPortSeq()});
 }
 if(usesRouteAtlas()&&a.sailing&&activeRoute)routeAuto=true;
 sailing=a.sailing;if(!sailing){routeAuto=false;state.speed=0;syncPortVoyage();}
 }
 else if(a.type==='setStrategy'&&['normal','reef-sails','detour','anchor'].includes(a.strategy)){strategy=a.strategy;if(strategy==='anchor'){sailing=false;state.speed=0;}}
 else if(a.type==='setCombat'&&a.combat===true){if(battleView||battleChoosing||quickEnded)return {ok:false,message:'전투를 진행 중입니다.'};if(!weatherFleetStatus(weather).some(x=>x.hull>0))return {ok:false,message:'전투 가능한 함선이 없습니다.'};if(portEconomy?.players[actor]?.mode==='docked')return {ok:false,message:'항구 내에서는 해상전투를 시작할 수 없습니다.'};battleChoosing=true;sailing=false;steer=0;state.speed=0;syncPortVoyage();$('#battle-choice-message').textContent='';$('#battle-choice').hidden=false;}
 else if(a.type==='setFormation'&&['line','column'].includes(a.formation)){state.formation=a.formation;}
 else return {ok:false,message:'이 시험판에서 지원하지 않는 기능입니다.'};
 return {ok:true};
 }catch(e){return {ok:false,message:'게임 요청을 처리하지 못했습니다.'};}
}
// Local port economy: one authoritative victory ledger, separate active motion
// and accelerated match clocks. UI only submits exact reducer intents.
const motionNowMs=()=>Math.floor(state.time*1000);
const portCtx=()=>({actorId:actor,landIndex,navState:{latitude:state.latitude,longitude:state.longitude,speed:state.speed,sailing},nowMs:clockMs(),motionNowMs:motionNowMs()});
function setPortDestination(id){
 const p=catalog().find(x=>x.id===id);if(!p)return;
 target={...p.anchor};targetName=p.name+' 항구 (게임 정박점)';
}
function syncPortVoyage(){
 if(!portEconomy||match.phase!=='running')return;
 const p=portEconomy.players[actor];
 if(p.mode!=='sea')return;
 const to={latitude:state.latitude,longitude:state.longitude};
 if(greatCircleDistanceKm(p.position,to)<.000001)return;
 try{
 const r=recordPortVoyageSegment(portEconomy,match,{seq:p.travelSeq+1,from:p.position,to},portCtx());
 portEconomy=r.state;match=r.victory;
 }catch(e){
 state.latitude=p.position.latitude;state.longitude=p.position.longitude;lastWater={...p.position};sailing=false;state.speed=0;
 navWarning='항로 확인 실패 · 이전 안전 위치로 복귀';throw e;
 }
}
const nextPortSeq=()=>portEconomy.players[actor].seq+1;
function commitPort(command){
 if(command.type==='dock'||command.type==='depart')settleWeatherBoundary();
 const r=(extendedWorld?executeWorldPortAction:executePortAction)(portEconomy,match,weather,command,portCtx());
 portEconomy=r.state;match=r.victory;weather=r.weather;
 if(r.result.type==='dock'||r.result.type==='depart'){
 locationRevision++;travelLog.push({type:r.result.type,port:r.result.portId??null,time:clockMs()});
 if(r.result.type==='dock'){sailing=false;state.speed=0;routeAuto=false;if(usesRouteAtlas()){activeRoute=null;setPortDestination(r.result.portId);}}
 }
 if(r.result.type==='depart'&&usesRouteAtlas()){if(activeRoute){const q=activeRoute.waypoints[routeIndex];state.heading=initialBearingDegrees(state,q)*Math.PI/180;}}
 if(r.result.type==='depart'&&!usesRouteAtlas()&&match.goal!=='discovery'){
 const prev=travelLog.slice(0,-1).reverse().find(x=>x.type==='dock')?.port;
 setPortDestination(prev==='setubal'?'lisbon':'setubal');state.heading=initialBearingDegrees(state,target)*Math.PI/180;
 }
 wx=evaluateWeather(weather,{...weatherContext(),nowMs:weather.cursorMs});
 return r.result;
}
function economySnapshot(){
 if(!portEconomy)return {context:null,market:null,ships:[]};
 const c=currentPortContext(),p=match.players.find(x=>x.id===actor),ep=portEconomy.players[actor];
 let market=null;if(c.portId)try{market=getPortMarket(portEconomy,match,portCtx());}catch{}
 return {context:c,market,balance:p.balance,tradeProfit:p.tradeProfit,cargoUsed:p.lots.reduce((n,x)=>n+x.qty,0),cargoCapacity:portEconomy.cargoCapacity,ships:weatherFleetStatus(weather).map(x=>({...x,label:labels[x.id],parts:{...battlePartsById[x.id]}})),fatigueBps:ep.fatigueBps,portActionSeq:ep.seq,gameClockMs:clockMs()};
}
function economyDispatch(a){
 try{
 if(!portEconomy||match.phase!=='running')return {ok:false,code:'match_not_running'};
 if(a.type==='dock'){syncPortVoyage();return {ok:true,result:commitPort({type:'dock',seq:nextPortSeq(),portId:a.portId})};}
 if(a.type==='depart'){if(usesRouteAtlas()&&(!activeRoute||activeRoute.from!==dockedHarbor()?.id))return {ok:false,code:'world_destination_required',message:'항해일지에서 목적지를 먼저 선택하세요.'};return {ok:true,result:commitPort({type:'depart',seq:nextPortSeq()})};}
 if(a.type==='quoteTrade')return {ok:true,quote:quotePortTrade(portEconomy,match,{...portCtx(),side:a.side,item:a.item,qty:a.qty})};
 if(a.type==='quotePartRepair')return {ok:true,quote:quoteFleetPartRepair(portEconomy,match,weather,battlePartsById,{shipId:a.shipId,zone:a.zone,units:a.units},portCtx())};
 if(a.type==='commitPartRepair'){
  const r=planFleetPartRepair(portEconomy,match,weather,battlePartsById,a.quote,portCtx());
  // Exact parts, service treasury, wallet ledger, and game time committed together.
  portEconomy=r.state;match=r.victory;weather=r.weather;battlePartsById=r.partsById;gameClock=r.nextClockMs;
  locationRevision++;return {ok:true,result:{...r.result,nextClockMs:r.nextClockMs}};
 }
 if(a.type==='quoteService'){const q=quotePortService(portEconomy,match,weather,{...portCtx(),type:a.service,shipId:a.shipId,units:a.units});return {ok:true,quote:{...q,service:a.service}};}
 if(a.type==='commitTrade'){
 const q=a.quote;if(!['buy','sell'].includes(q?.side))return {ok:false,code:'invalid_port_command'};
 return {ok:true,result:commitPort({type:'market.'+q.side,seq:nextPortSeq(),item:q.item,qty:q.qty,expectedPrice:q.expectedPrice,expectedRevision:q.expectedRevision,expectedTotal:q.expectedTotal,expectedLedgerRevision:q.expectedLedgerRevision})};
 }
 if(a.type==='commitService'){
 const q=a.quote;if(!['rest','reupply','repair'].includes(q?.service))return {ok:false,code:'invalid_port_command'};
 return {ok:true,result:commitPort({type:q.service,seq:nextPortSeq(),...(q.service==='rest'?{}:{shipId:q.shipId,units:q.requestedUnits}),expectedCost:q.expectedCost,expectedLedgerRevision:q.expectedLedgerRevision,expectedResource:q.expectedResource})};
 }
 return {ok:false,code:'invalid_port_command'};
 }catch(e){return {ok:false,code:e.code||'navigation_sync_required'};}
}
const portView=mountPortEconomyView($('#port-economy-root'),{getSnapshot:economySnapshot,dispatch:economyDispatch});
function locationSnapshot(){
 const e=economySnapshot(),c=e.context;if(!c)return {};
 const p=c.portId?portEconomy.ports[c.portId]:null,port=!!c.portId,active=match.phase==='running';
 const cap=(available,reason='현재 이 장소에서 사용할 수 없습니다.')=>({available,reason});
 return {actorId:actor,location:{id:c.portId??'at-sea',kind:port?'port':'sea',label:c.portName??(globalWorld?'세계 항해 중':'대서양 항해 중'),revision:locationRevision,confirmed:true},
 ownership:c.owner&&p?{status:'owned',ownerId:actor,locationId:c.portId,revision:p.captureRevision,confirmed:true}:null,
 summary:[{label:'금화',value:e.balance},{label:'실현 교역 손익',value:e.tradeProfit},{label:'선창',value:e.cargoUsed+'/'+e.cargoCapacity}],
 capabilities:{territoryContest:cap(port&&active&&!c.owner&&weatherFleetStatus(weather).some(x=>x.hull>0),'자기 도시 또는 항해 중에는 시작할 수 없습니다.'),chart:cap(!!data),journal:cap(true),fleet:cap(true),bank:cap(port&&active),shipCatalog:cap(globalWorld&&port&&active),inventory:cap(true),repair:cap(false,'선내 수리는 지원하지 않습니다. 입항 후 수리하세요.'),research:cap(active&&!!researchState,'연구는 항해 시작 후 가능합니다.'),rest:cap(port&&active),hiring:cap(false,'고용 시스템 준비 중'),rumours:cap(port),market:cap(port&&active),portActivities:cap(port&&active),management:cap(c.owner),holdings:cap(c.owner),taxes:cap(false,'세금 시스템 준비 중'),development:cap(false,'개발 시스템 준비 중')}};
}
function locationDispatch(a){
 const snap=locationSnapshot(),r=resolveLocationMenu(snap);
 if(!r||a.type!=='locationMenu'||a.context?.locationId!==r.locationId||a.context?.locationRevision!==r.locationRevision||!allowedLocationActions(snap).some(x=>x.id===a.action&&x.available))return {ok:false,message:'현재 위치 또는 권한을 다시 확인하세요.'};
 const e=economySnapshot();
 if(a.action==='territoryContest'){locationMenu.close();try{openTerritoryContest();return {ok:true};}catch(e){return {ok:false,message:e.message||'도시 점령전을 시작할 수 없습니다.'};}}
 if(a.action==='bank'&&dockedHarbor()){locationMenu.close();document.querySelector('#voyage-ui').inert=true;bankPanel=mountBank({root:document.body,getView:()=>getBankView(match.players.find(p=>p.id===actor),match,clockMs()),onCommit:command=>{const r=executeBankAtPort(match,portEconomy,npcLoot,command,portCtx());match=r.victory;portEconomy=r.economy;ui.update();},onClose:()=>{bankPanel.destroy();bankPanel=null;document.querySelector('#voyage-ui').inert=false;ui.update();}});return {ok:true};} if(a.action==='research'){locationMenu.close();openResearch();return {ok:true};}
  if(a.action==='chart'){locationMenu.close();if(globalWorld){openAtlas();return {ok:true};}$('#mapPanel').hidden=false;renderWorld();return {ok:true};}
 if(['rest','market','portActivities'].includes(a.action)){locationMenu.close();portView.open(a.action==='market'?'market':a.action==='rest'?'rest':'overview');return {ok:true};}
 if(a.action==='shipCatalog'&&globalWorld&&dockedHarbor()){locationMenu.close();const close=()=>{globalShipView?.destroy();globalShipView=null;$('#voyage-ui').inert=false;ui.update();};const info=globalYearInfo(),dock=dockedHarbor(),allShips=globalShipPreview(globalCampaign,globalShipCatalog,dock.id,info.elapsedYears);
 if(globalShipyard&&['yeosu','busan'].includes(dock.id)){
  const args=()=>[globalShipyard,match,portEconomy,researchState,globalCampaign,globalShipCatalog,portCtx()];
  globalShipView=mountGlobalShipyard({root:document.body,portName:dock.name,yearLabel:info.yearLabel,allShips,getView:()=>getGlobalShipyardView(...args()),onQuote:request=>quoteGlobalShipyard(...args(),request),onCommit:async quote=>{
   let model=null;try{
    if(quote.type==='purchase')model=await loadJoseonModel(quote.target,{mobile:slowMode()});
    const result=commitGlobalShipyard(...args(),quote,{modelReady:!!model});
    globalShipyard=result.state;match=result.victory;portEconomy=result.economy;
    if(model){optionalVisualControls?.reset();const old=ships[0];fleet.remove(old);ships[0]=model;fleet.add(model);if(old.userData?.asset==='joseon-original-game-art')disposeModel(old);}
    ui.update();return result;
   }catch(e){if(model)disposeModel(model);throw e;}
  },onClose:close,mobile:slowMode()});
 }else globalShipView=mountGlobalShipPreview({root:document.body,title:dock.name,yearLabel:info.yearLabel,ships:allShips,onClose:close});
 $('#voyage-ui').inert=true;return {ok:true};}
 if(a.action==='fleet')return {ok:true,panel:{title:'실제 함대 상태',lines:e.ships.map(s=>s.label+' · 선체 '+s.hull+'% · 보급 '+s.supplies+' · 돛 '+(s.parts.sailMilli/1000).toFixed(1)+'% · 조타 '+(s.parts.steeringMilli/1000).toFixed(1)+'%')}};
 if(a.action==='inventory')return {ok:true,panel:{title:'현재 화물',lines:['선창 '+e.cargoUsed+'/'+e.cargoCapacity,...match.players.find(x=>x.id===actor).lots.map(x=>x.item+' '+x.qty)]}};
 if(a.action==='journal')return {ok:true,panel:{title:'항해 기록',lines:travelLog.length?travelLog.slice(-8).map(x=>(x.type==='dock'?'입항 ':'출항 ')+(x.port??'')+' · '+Math.floor(x.time/3600000)+'시간') : ['아직 입항·출항 기록이 없습니다.']}};
 if(a.action==='rumours')return {ok:true,panel:{title:'실제 항구 항로 정보',lines:catalog().filter(p=>p.id!==e.context.portId).map(p=>p.name+' · 약 '+greatCircleDistanceKm(state,p.anchor).toFixed(1)+' km')}};
 if(['management','holdings'].includes(a.action)&&e.context.owner)return {ok:true,panel:{title:'확정 점령 지역',lines:[e.context.portName,'소유권 확인됨 · 시설 및 세금은 준비 중']}};
 return {ok:false,message:'이 기능은 아직 연결되지 않았습니다.'};
}
function openResearch(){
 if(researchPanel||!researchState)return;steer=0;settleWeatherBoundary();sailing=false;state.speed=0;syncPortVoyage();
 const host=$('#research-root');host.hidden=false;$('#voyage-ui').inert=true;
 researchPanel=mountResearchView(host,{getView:()=>getResearchView(researchState,match,portEconomy,{actorId:actor,nowMs:clockMs()}),start:command=>{const r=startResearch(researchState,match,portEconomy,command,portCtx());researchState=r.state;match=r.victory;portEconomy=r.economy;ui.update();},onClose:()=>{researchPanel.destroy();researchPanel=null;host.hidden=true;$('#voyage-ui').inert=false;ui.update();}});
}
// True local fleet/city outcome integration. No client-supplied owner or
// victory points. Future multiplayer must compute this on the trusted server.
function publishFleetSnapshot(){
 if(match.phase!=='running'||clockMs()>=match.endsAtMs)return;
 const p=match.players.find(x=>x.id===actor);
 const fleet=weather.ships.map(x=>({shipId:x.id,classId:globalWorld&&x.id==='flagship'?(globalShipyard?.flagshipClass??'caravel'):'caravel',hullBps:Math.floor(x.hullMilli/10),active:x.hullMilli>0}));
 if(JSON.stringify(p.fleet)===JSON.stringify(fleet))return;
 match=applyVerifiedVictoryEvent(match,{seq:match.eventSeq+1,kind:'fleet',revision:p.fleetRevision+1,ships:fleet},{actorId:actor,nowMs:clockMs()});
}
const TERRITORY_ROUND_HOURS=12;
function makeLocalContest(portId){
 const p=portEconomy.ports[portId],c=getPortContext(portEconomy,match,portCtx());
 if(c.portId!==portId||c.owner||!weatherFleetStatus(weather).some(x=>x.hull>0))throw Error('정박한 미점령 도시에서만 시작할 수 있습니다.');
 const remaining=Math.floor((match.endsAtMs-clockMs()-1)/(TERRITORY_ROUND_HOURS*3600000));
 if(remaining<2)throw Error('남은 게임 시간이 부족합니다.');
 const sequence=++territorySeq,id='city-'+sequence,owner='npc-'+portId,version='r'+p.captureRevision;
 const supportPoints=Math.max(1,Math.min(20,Math.floor(weather.ships.reduce((sum,x)=>sum+x.suppliesMilli,0)/weather.ships.length/5000)));
 const faction=(factionId,resources)=>({factionId,resources,support:50,trust:50,readiness:50});
 const contest=createTerritoryContest({contestId:id,territoryId:portId,ownershipVersion:version,seed:(sequence*1234567)>>>0,challenger:faction(actor,supportPoints),incumbent:faction(owner,20),maxRounds:Math.min(8,remaining)});
 territoryActive={contestId:id,portId,owner,version,startClock:clockMs(),captureRevision:p.captureRevision};
 return contest;
}
function commitLocalTerritory(result,finalState){
 const actual=createTerritoryResult(finalState),active=territoryActive;
 if(!active||actual.contestId!==active.contestId||JSON.stringify(actual)!==JSON.stringify(result))throw Error('도시 판정 검증 실패');
 const current=portEconomy.ports[active.portId];
 const plan=planTerritoryResultApplication(actual,{territoryId:active.portId,ownerId:active.owner,ownershipVersion:'r'+current.captureRevision,appliedResultIds:territoryReceipts});
 if(plan.status!=='ready')throw Error('이미 처리했거나 소유권이 바뀌었습니다.');
 const nextClock=active.startClock+actual.rounds*TERRITORY_ROUND_HOURS*3600000;
 if(nextClock>=match.endsAtMs)throw Error('경기 종료 이후 결과입니다.');
 if(plan.ownerChanged&&plan.nextOwner===actor){
  const record={battleId:actual.contestId,matchId:match.matchId,portId:active.portId,winnerId:actor,portRevision:current.captureRevision+1,status:'confirmed_win',resolvedAtMs:nextClock};
  const r=applyTrustedPortCapture(portEconomy,match,{battleId:actual.contestId},{resolveCaptureResult:id=>id===record.battleId?record:null,nowMs:nextClock});
  portEconomy=r.state;match=r.victory;locationRevision++;
 }
 territoryReceipts.push(actual.resultId);gameClock=nextClock;territoryActive=null;
 travelLog.push({type:'territory',port:actual.territoryId,time:nextClock});navWarning=plan.ownerChanged?'도시 점령 성공 · 저택 사용 가능':'도시 점령 실패 또는 무승부 · 기존 소유권 유지';
}
function openTerritoryContest(){
 if(territoryView)throw Error('이미 점령전을 진행 중입니다.');
 const c=getPortContext(portEconomy,match,portCtx());if(!c.portId)throw Error('먼저 도시 항구에 정박하세요.');
 const contest=makeLocalContest(c.portId);
 $('#territory-root').hidden=false;$('#voyage-ui').hidden=true;
 territoryView=mountTerritoryView($('#territory-root'),{contest,title:c.portName+' 도시 점령전',playerSide:'challenger',roundDurationMs:12000,gameHoursPerRound:TERRITORY_ROUND_HOURS,onResult:commitLocalTerritory,onRetry:()=>makeLocalContest(c.portId),onClose:()=>{territoryView=null;territoryActive=null;$('#territory-root').hidden=true;$('#voyage-ui').hidden=false;ui.update();}});
}
const locationMenu=mountLocationMenu($('#location-menu-root'),{getSnapshot:locationSnapshot,dispatch:locationDispatch},{onOpen:()=>{steer=0;$('#voyage-ui').inert=true;},onClose:()=>{$('#voyage-ui').inert=false;}});
// Solo only. Battle and voyage use one reducer state, and the local accelerated
// clock is advanced by elapsed battle ticks exactly once on settlement. The
// persistent online UTC clock is a separate authoritative server contract.
let CLOCK_RATE=3600;
function startNpcBattle(mode){
 if(!battleChoosing||match.phase!=='running')return;
 const maxTicks=Math.min(1800,Math.floor((match.endsAtMs-clockMs())/(CLOCK_RATE*BATTLE_TICK_MS)));
 if(maxTicks<50){$('#battle-choice-message').textContent='남은 게임 시간이 부족합니다.';return;}
 try{
 const seq=++battleIdSeq,seed=(seq*2654435761>>>0)||1;
 const initial=createFleetBattle({battleId:'npc-'+seq,seed,playerFleet:prepareBattleFleetFromVoyage(weather.ships,battlePartsById),formation:state.formation,wind:{heading:0,strength:.4},maxTicks,encounterKind:'npc'});
 const registeredLoot=registerNpcLootEncounter(npcLoot,portEconomy,match,initial,{actorId:actor});
 battleStartClock=clockMs();battleStartLocal=Math.floor(battleStartClock/CLOCK_RATE);
 battlePaused=false;
 if(mode==='direct'){
  $('#battle-root').hidden=false;$('#voyage-ui').hidden=true;$('#battle-pause-panel').hidden=false;$('#battle-pause').textContent='일시정지';
  battleView=createFleetBattleView(THREE,{renderer,root:$('#battle-root'),initialState:initial,quality:slowMode()?'low':'medium',onReturn:ended=>{settleBattle(ended);if(pendingLoot)showNpcLoot();battleView.dispose();battleView=null;$('#battle-root').hidden=true;$('#battle-pause-panel').hidden=true;$('#voyage-ui').hidden=!!pendingLoot;ui.update();}});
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
 npcLoot=registeredLoot;battleChoosing=false;$('#battle-choice').hidden=true;
 }catch(e){$('#battle-root').hidden=true;$('#battle-pause-panel').hidden=true;$('#voyage-ui').hidden=false;$('#battle-choice-message').textContent='전투를 시작하지 못했습니다: '+String(e.code||'전투 준비 오류');}
}
function lootContext(settlementClock,settledBattleIds,voyageFleet,partsById,at){return {actorId:actor,nowMs:at,settlementClock,settledBattleIds,voyageFleet,partsById};}
function settleBattle(ended){
 const localEnd=Math.floor(match.endsAtMs/CLOCK_RATE);
 const settlementClock={timeline:'solo_frozen_clock',worldStartAtMs:0,worldEndAtMs:localEnd,battleStartedAtMs:battleStartLocal,virtualDays:match.durationDays,trustedNowMs:battleStartLocal};
 const plan=planFleetBattleSettlement(ended,weather.ships,{...settlementClock,appliedBattleIds:battleReceipts,partsById:battlePartsById});
 if(plan.alreadyApplied)return;
 // Compute all effects before replacing authoritative local references.
 const nextClock=Math.min(match.endsAtMs,battleStartClock+plan.time.advanceVirtualMs);
 const at=Math.floor(nextClock),nextWeather={...weather,ships:plan.fleet};
 const nextWx=evaluateWeather(nextWeather,{...weatherContext(nextWeather.cursorMs),nowMs:nextWeather.cursorMs});
 const nextReceipts=[...battleReceipts,plan.settlementKey];
 let nextMatch=advanceVictory(match,at),nextLoot=npcLoot,claim=null;
 if(nextMatch.phase==='running'){
  const p=nextMatch.players.find(x=>x.id===actor);
  const fleet=plan.fleet.map(x=>({shipId:x.id,classId:globalWorld&&x.id==='flagship'?(globalShipyard?.flagshipClass??'caravel'):'caravel',hullBps:Math.floor(x.hullMilli/10),active:x.hullMilli>0}));
  if(JSON.stringify(p.fleet)!==JSON.stringify(fleet))nextMatch=applyVerifiedVictoryEvent(nextMatch,{seq:nextMatch.eventSeq+1,kind:'fleet',revision:p.fleetRevision+1,ships:fleet},{actorId:actor,nowMs:at});
 }
 const ctx=lootContext(settlementClock,nextReceipts,plan.fleet,plan.partsById,at);
 if(plan.outcome!=='victory')nextLoot=closeNpcLootEncounter(nextLoot,portEconomy,nextMatch,ended,ctx);
 else if(nextMatch.phase==='running'){
  const quote=quoteNpcLoot(nextLoot,portEconomy,nextMatch,ended,ctx);
  if(quote.eligible)claim={ended,settlementClock,quote};
 }
 // Commit damage, time, battle receipt, and encounter state together. Pending loot is not yet owned.
 weather=nextWeather;wx=nextWx;battlePartsById=plan.partsById;match=nextMatch;npcLoot=nextLoot;battleReceipts=nextReceipts;gameClock=nextClock;pendingLoot=claim;
 navWarning='NPC 전투 결과 적용 · '+({victory:'승리',defeat:'패배',retreat:'후퇴',draw:'무승부',timeout:'시간 종료'}[plan.outcome]||plan.outcome);
 if(plan.outcome==='victory'&&!claim)navWarning+=' · 경기 종료로 획득물 없음';
 sailing=false;steer=0;state.speed=0;
 if(!weatherFleetStatus(weather).some(x=>x.hull>0))navWarning='함대 전멸 · 운항 불가';
}
function showNpcLoot(){
 if(!pendingLoot||npcLootView)return;
 const pending=pendingLoot;
 // One frozen encounter only. Re-derive quote from actual committed fleet and receipt.
 const ctx=lootContext(pending.settlementClock,battleReceipts,weather.ships,battlePartsById,clockMs());
 const quote=quoteNpcLoot(npcLoot,portEconomy,match,pending.ended,ctx);
 if(!quote.eligible)throw Error('loot_not_eligible');
 npcLootView=mountNpcLootView($('#npc-loot-root'),{quote,
  onCommit:selection=>{
   if(pendingLoot!==pending)throw Error('loot_not_pending');
   const r=commitNpcLoot(npcLoot,portEconomy,match,pending.ended,selection,lootContext(pending.settlementClock,battleReceipts,weather.ships,battlePartsById,clockMs()));
   // Reducer validates selection and both ledgers before any global write.
   npcLoot=r.state;portEconomy=r.port;match=r.victory;
   return r.result;
  },
  onDone:receipt=>{
   if(pendingLoot!==pending)return;
   pendingLoot=null;npcLootView=null;$('#npc-loot-root').hidden=true;$('#voyage-ui').hidden=false;
   navWarning=receipt.coins||receipt.goods.length?'획득 완료 · 금화 '+receipt.coins+' / 화물 '+receipt.goods.reduce((n,g)=>n+g.qty,0):'획득물을 포기했습니다.';
   locationRevision++;ui.update();
  }
 });
 $('#npc-loot-root').hidden=false;$('#voyage-ui').hidden=true;
}
$('#battle-direct').onclick=()=>startNpcBattle('direct');
$('#battle-quick').onclick=()=>startNpcBattle('quick');
$('#battle-cancel').onclick=()=>{battleChoosing=false;$('#battle-choice').hidden=true;};
$('#battle-pause').onclick=()=>{battlePaused=!battlePaused;$('#battle-pause').textContent=battlePaused?'계속':'일시정지';};
$('#battle-quick-return').onclick=()=>{if(!quickEnded)return;try{settleBattle(quickEnded);if(pendingLoot)showNpcLoot();quickEnded=null;$('#battle-quick-result').hidden=true;ui.update();}catch(e){$('#battle-quick-summary').textContent='복귀 실패: '+String(e.code||'결과 적용 오류');}};
const ui=mountVoyageUI($('#voyage-ui'),{getSnapshot:snapshot,dispatch},{subtitle:'로컬 싱글 3D 항해 시험 · 가속 게임 시간'});
mountGlobalModeControls($('#voyage-ui'),{getSnapshot:snapshot,dispatch});

function saveContext(mode=extendedWorld?'extended':'classic'){return landIndex?{actorId:actor,mode,expectedMatchId:mode==='extended'?'blue-horizon-world-campaign':'blue-horizon-3d-test',expectedProfile:mode==='extended'?mergeWorldVictoryProfile({...profile,durationChoices:[30]},{soloTargets:SUGGESTED_SOLO_TARGETS[30]}):profile,landIndex}:null;}
function selectedSaveContext(){if(!globalWorld)return saveContext();if(!globalSaveContext&&landIndex&&!globalSaveContextPending&&!globalSaveContextError){const candidate=globalCampaign;const pending=createGlobalSaveContext({campaign:candidate,shipCatalog:globalShipCatalog,landIndex,actorId:actor}).then(ctx=>{if(globalWorld&&globalCampaign===candidate)globalSaveContext=ctx;}).catch(()=>{if(globalWorld&&globalCampaign===candidate)globalSaveContextError='세계 저장 자료를 준비하지 못했습니다. 시대 또는 출발지를 다시 선택하세요.';}).finally(()=>{if(globalSaveContextPending===pending)globalSaveContextPending=null;});globalSaveContextPending=pending;}return globalSaveContext;}
const globalContextCache=new Map();async function resolveGlobalSaveContext(meta){if(!landIndex)throw Error('checkpoint_global_context_invalid');const key=JSON.stringify([meta?.scenarioId,meta?.startPortId,meta?.rulesVersion,meta?.dataFingerprint]);if(!globalContextCache.has(key)){globalAtlas??=await loadGlobalAtlas(globalRead);globalShipCatalog??=await globalRead('ships.json');const campaign=await prepareGlobalCampaign(globalAtlas,{scenarioId:meta?.scenarioId,startPortId:meta?.startPortId}),ctx=await createGlobalSaveContext({campaign,shipCatalog:globalShipCatalog,landIndex,actorId:actor});if(ctx.globalRulesVersion!==meta?.rulesVersion||ctx.dataFingerprint!==meta?.dataFingerprint)throw Error('checkpoint_global_data_mismatch');globalContextCache.set(key,ctx);}return globalContextCache.get(key);}
function saveBoundary(){return {battleView:!!battleView,battleChoosing:!!battleChoosing,quickEnded:!!quickEnded,pendingLoot:!!pendingLoot,npcLootView:!!npcLootView,territoryView:!!territoryView,territoryActive:!!territoryActive,researchPanel:!!researchPanel,portModalOpen:!$('#port-economy-root .pem-panel').hidden,locationMenuVisible:!!locationMenu.visible,sailing:!!sailing};}
function safeCheckpoint(){return canUseSoloCheckpoint({globalWorld,serverVisualActive:worldVisualActive})&&!bankPanel&&!globalShipView&&!atlasView&&!routeAuto&&['running','finished'].includes(match.phase)&&!!portEconomy&&state.speed===0&&assessCheckpointBoundary(saveBoundary()).ok;}
function captureCloudCheckpoint(){
 if(!safeCheckpoint())throw Error('checkpoint_active');
 // Settle actual prior exposure before snapping position/clock; no rollback or offline advancement.
 if(match.phase==='running'){syncPortVoyage();settleWeatherBoundary();match=advanceVictory(match,clockMs());publishFleetSnapshot();}
 const confirmed=portEconomy.players[actor].position;
 if(greatCircleDistanceKm(state,confirmed)<.000001)lastWater={...confirmed};
 const coast=landIndex.nearestCoastKm(state),km=typeof coast==='number'?coast:coast?.distanceKm;
 region=weatherRegionForPosition(state.latitude,state.longitude,{coastal:Number.isFinite(km)&&km<30,reefRisk:0,currentRisk:.35,nearSafeHarbor:false});
 wx=evaluateWeather(weather,{...weatherContext(weather.cursorMs),nowMs:weather.cursorMs});
 const context=selectedSaveContext();if(!context)throw Error('checkpoint_global_context_invalid');return createSoloCheckpoint({actorId:actor,gameClock,match,portEconomy,weather,battlePartsById,npcLoot,researchState,...(globalWorld?{scenarioId:globalCampaign.scenario.id,startPortId:globalCampaign.startPortId,globalRulesVersion:context.globalRulesVersion,dataFingerprint:context.dataFingerprint,globalShipyard}:{}),nav:{state,strategy,region,target,lastWater,discovered,locationRevision,travelLog,battleIdSeq,battleReceipts,territorySeq,territoryReceipts}},context,saveBoundary());
}
async function restoreCloudCheckpoint(value){
 if(!canUseSoloCheckpoint({globalWorld,serverVisualActive:worldVisualActive})||match.phase!=='lobby'||!assessCheckpointBoundary(saveBoundary()).ok)throw Error('checkpoint_active');
 const context=selectedSaveContext();if(!context)throw Error('checkpoint_global_context_invalid');const s=validateSoloCheckpoint(value,context),n=s.nav,priorMatch=match,priorCampaign=globalCampaign;let restoredModel=null;if(globalWorld){const isCurrent=()=>globalWorld&&globalCampaign===priorCampaign&&match===priorMatch&&!worldVisualActive&&!atlasView&&!globalShipView&&cloudBridge?.state()==='connected';restoredModel=await prepareGlobalRestoreModel({shipId:s.globalShipyard.flagshipClass,mobile:slowMode(),load:loadJoseonModel,isCurrent,dispose:disposeModel});if(!isCurrent()){if(restoredModel)disposeModel(restoredModel);throw Error('cloud_not_connected');}}
 // Atomic application of a fully validated immutable copy. No settlement or command replay.
 CLOCK_RATE=globalWorld?GLOBAL_MOTION_CLOCK_RATE:extendedWorld?WORLD_CLOCK_RECOMMENDATION.gameMsPerMotionMs:3600;activeRoute=null;routeAuto=false;routeIndex=0;match=s.match;portEconomy=s.portEconomy;weather=s.weather;battlePartsById=s.battlePartsById;npcLoot=s.npcLoot;researchState=s.researchState;gameClock=s.gameClock;if(globalWorld){globalShipyard=s.globalShipyard;if(restoredModel){optionalVisualControls?.reset();const old=ships[0];fleet.remove(old);ships[0]=restoredModel;fleet.add(restoredModel);if(old.userData?.asset==='joseon-original-game-art')disposeModel(old);}}
 Object.assign(state,n.state);strategy=n.strategy;region=n.region;target=n.target;lastWater=n.lastWater;discovered=n.discovered;locationRevision=n.locationRevision;travelLog=n.travelLog;battleIdSeq=n.battleIdSeq;battleReceipts=n.battleReceipts;territorySeq=n.territorySeq;territoryReceipts=n.territoryReceipts;
 const portTarget=catalog().find(p=>greatCircleDistanceKm(p.anchor,target)<.000001);targetName=portTarget?portTarget.name+' 항구 (게임 목적지)':'대서양 표지 (발견 목표)';
 sailing=false;steer=0;state.speed=0;lastWeatherAt=weather.cursorMs;last=performance.now();wx=evaluateWeather(weather,{...weatherContext(weather.cursorMs),nowMs:weather.cursorMs});navWarning='서버 저장에서 항해를 복원했습니다.';ui.update();renderWorld();
}
let worldVisualActive=false,worldVisualBackup=null,worldControls=null,worldMap3d=null,worldVisiblePorts=[],worldAutoRefreshKey='';
const worldDisplay=createWorldVoyageDisplay({catalog:WORLD_PORT_CATALOG,routes:WORLD_ROUTES});
function setWorldVisualMode(active){
 if(active&&!worldVisualActive){worldVisualBackup={fleetPosition:fleet.position.clone(),fleetRotation:fleet.rotation.clone(),fleetVisible:fleet.visible,portPosition:port.position.clone(),terrainPosition:terrain.position.clone(),terrainScale:terrain.scale.clone(),genericVisible:genericPort.visible,harborVisible:harborDetail.group.visible,fogDensity:scene.fog.density,cameraPosition:camera.position.clone(),cameraQuaternion:camera.quaternion.clone(),portVisible:port.visible,terrainVisible:terrain.visible,ships:ships.map(s=>({position:s.position.clone(),rotation:s.rotation.clone(),visible:s.visible}))};$('#voyage-ui').hidden=true;}
 if(!active&&worldVisualActive&&worldVisualBackup){fleet.position.copy(worldVisualBackup.fleetPosition);fleet.rotation.copy(worldVisualBackup.fleetRotation);fleet.visible=worldVisualBackup.fleetVisible;port.position.copy(worldVisualBackup.portPosition);terrain.position.copy(worldVisualBackup.terrainPosition);terrain.scale.copy(worldVisualBackup.terrainScale);genericPort.visible=worldVisualBackup.genericVisible;harborDetail.group.visible=worldVisualBackup.harborVisible;scene.fog.density=worldVisualBackup.fogDensity;camera.position.copy(worldVisualBackup.cameraPosition);camera.quaternion.copy(worldVisualBackup.cameraQuaternion);port.visible=worldVisualBackup.portVisible;terrain.visible=worldVisualBackup.terrainVisible;ships.forEach((s,i)=>{s.position.copy(worldVisualBackup.ships[i].position);s.rotation.copy(worldVisualBackup.ships[i].rotation);s.visible=worldVisualBackup.ships[i].visible});$('#voyage-ui').hidden=false;worldVisualBackup=null;}
 worldVisualActive=active;
}
function renderWorldVoyage(now){
 const frame=worldDisplay.sample(),progress=frame.progress??0,bearing=frame.legFrom&&frame.legTo?initialBearingDegrees(frame.legFrom,frame.legTo):null,names=new Map(WORLD_PORT_CATALOG.map(p=>[p.id,p.name]));const name=id=>names.get(id)??id??'—';
 const label=frame.phase==='travelling'?`${name(frame.from)} → ${name(frame.to)} · 항해 표시 ${Math.round(progress*100)}%`:frame.phase==='awaiting-arrival'?'예상 항해시간 종료 · 서버 도착 확인 대기':frame.phase==='confirmed-port'?`${name(frame.port)} · 서버가 정박 확인`:frame.phase==='disconnected'?'연결 끊김 · 마지막 표시 위치 고정':frame.phase==='reconnecting'?'재연결 중 · 마지막 표시 위치에서 서버 상태 대기':frame.phase==='unknown-route'?'이 항로의 지도 자료를 준비 중입니다':'서버 항해 상태 확인 중';
 const coord=frame.position?` · 표시 좌표${frame.phase==="confirmed-port"?"(게임 항구)":"(추정)"} ${Math.abs(frame.position.latitude).toFixed(3)}°${frame.position.latitude>=0?"N":"S"} ${Math.abs(frame.position.longitude).toFixed(3)}°${frame.position.longitude>=0?"E":"W"}`:'';const course=Number.isFinite(bearing)?` · 표시 방위 ${String(Math.round(bearing)%360).padStart(3,'0')}°`:'';worldControls?.setVisualStatus(`${label}${coord}${course} · 후보 화면 · 전투·연구·보급 미지원`);
 if(frame.phase==='awaiting-arrival'){const key=`${frame.worldId}:${frame.from}:${frame.to}:${frame.endsAt}`;if(key!==worldAutoRefreshKey){worldAutoRefreshKey=key;worldControls?.refresh();}}
 const visible=!!frame.position;fleet.visible=visible;fleet.position.set((progress-.5)*18,0,0);const heading=Number.isFinite(bearing)?bearing*Math.PI/180:0;fleet.rotation.y=Number.isFinite(heading)?heading:0;
 const offsets=formationOffsets('line');ships[0].position.set(0,0,0);ships[1].position.set(offsets[0][0],0,offsets[0][1]);ships[2].position.set(offsets[1][0],0,offsets[1][1]);ships.forEach(s=>{s.visible=true;s.rotation.set(0,0,0)});port.visible=false;terrain.visible=false;
 if(frame.phase==='confirmed-port'||frame.lastPhase==='confirmed-port'){const visual=selectHarborVisual(frame.position,WORLD_PORT_CATALOG,frame.port);if(visual){port.visible=terrain.visible=true;genericPort.visible=!visual.detail;harborDetail.group.visible=!!visual.detail;port.position.set(visual.x,0,visual.z);terrain.position.set(visual.terrainX,visual.detail?-14:-7,visual.terrainZ);terrain.scale.set(visual.detail?130:200,visual.detail?23:33,visual.detail?55:65);}}
 const t=now/1000;ocean.setCoast(null);ocean.update(t,{center:[fleet.position.x,fleet.position.z],seaState:1});ocean.setWakes([]);scene.fog.density=.0035;camera.position.set(fleet.position.x+26,20,42);camera.lookAt(fleet.position.x,4,-7);renderer.render(scene,camera);
 if(data){if(!worldMap3d){worldMap3d=createWorldVoyageMap3D(THREE,data,WORLD_PORT_CATALOG);worldMap3d.setPorts(worldVisiblePorts);}worldMap3d.update(frame);worldMap3d.render(renderer,innerWidth,innerHeight);}
}
if(window.parent!==window&&typeof window.createFableMeldBridge==='function'){
 const worldBridge=new WorldBridge({window,onState:s=>worldControls?.connection(s)});
 worldControls=mountWorldCampaign({bridge:worldBridge,catalog:WORLD_PORT_CATALOG,canOpen:()=>!cloudBusy,onModal:value=>{cloudModal=value;steer=0;},onVisualState:v=>worldDisplay.update(v),onVisualMode:setWorldVisualMode,onPortDirectory:ports=>{worldVisiblePorts=ports;if(worldMap3d)worldMap3d.setPorts(ports)}});
 const bridge=window.createFableMeldBridge(()=>cloudControls?.update());cloudBridge=bridge;
 cloudControls=mountSoloCloudUI({bridge,getContext:()=>selectedSaveContext(),getOtherContext:()=>saveContext(extendedWorld?'classic':'extended'),getSlotContexts:()=>({classic:saveContext('classic'),extended:saveContext('extended')}),resolveGlobalContext:resolveGlobalSaveContext,getContextError:()=>globalWorld?globalSaveContextError:'',getMode:()=>globalWorld?'global':extendedWorld?'extended':'classic',isSupported:()=>canUseSoloCheckpoint({globalWorld,serverVisualActive:worldVisualActive}),getPhase:()=>match.phase,capture:captureCloudCheckpoint,restore:restoreCloudCheckpoint,isSafe:safeCheckpoint,onModal:value=>{cloudModal=value;steer=0;},onBusy:value=>{cloudBusy=value;steer=0;}});
 cloudControls.update();
}

function loop(now){
 const dt=Math.max(0,Math.min(.05,(now-last)/1000));last=now;
 if(cloudControls&&now-lastCloudUi>=200){lastCloudUi=now;cloudControls.update();}
 if(worldVisualActive){renderWorldVoyage(now);requestAnimationFrame(loop);return;}
 if(cloudBusy||cloudModal){renderer.render(scene,camera);requestAnimationFrame(loop);return;}
 if(territoryView){renderer.render(scene,camera);requestAnimationFrame(loop);return;}
 if(battleView){if(!battlePaused)battleView.update(dt);battleView.render();requestAnimationFrame(loop);return;}
 portModalOpen=!$('#port-economy-root .pem-panel').hidden;$('#voyage-ui').inert=portModalOpen||locationMenu.visible||!!researchPanel||!!atlasView||!!globalShipView||!!bankPanel;
 if(battleChoosing||quickEnded||pendingLoot||portModalOpen||locationMenu.visible||atlasView||globalShipView||bankPanel){renderer.render(scene,camera);requestAnimationFrame(loop);return;}
 if(match.phase==='running')gameClock=Math.min(match.endsAtMs,gameClock+dt*CLOCK_RATE*1000);
 if(gameClock-lastWeatherAt>=900000||wx.weather.regionId!==weatherContext().region.id){
  const step=advanceWeather(weather,{nowMs:nextResearchBoundary(weather.cursorMs,Math.floor(gameClock)),...weatherContext(weather.cursorMs),maxSegments:8});
  weather=step.snapshot;wx=evaluateWeather(weather,{...weatherContext(weather.cursorMs),nowMs:weather.cursorMs});lastWeatherAt=weather.cursorMs;publishFleetSnapshot();
  if(step.travel.headingDriftRadians)state.heading+=step.travel.headingDriftRadians;
 }
 const components=operationalVoyagePartModifiers(weather.ships,battlePartsById);
 if(globalWorld&&globalShipyard&&globalShipyard.flagshipClass!=='caravel'){const selected=globalShipCatalog.ships.find(x=>x.id===globalShipyard.flagshipClass);if(selected){components.moveMultiplier*=selected.balance.speed/88;components.turnMultiplier*=selected.balance.handling/88;}}
 if(!components.operationalShips){sailing=false;steer=0;state.speed=0;}
 updateFleet(state,dt,nextRouteSteering(dt,components),sailing,{speedMultiplier:wx.speedMultiplier*components.moveMultiplier,steeringMultiplier:components.turnMultiplier,routeDistanceMultiplier:wx.routeDistanceMultiplier});
 if(landIndex&&sailing&&now-lastRiskCheck>900){
  lastRiskCheck=now;
  const info=landIndex.classify(state),route=landIndex.checkRoute(lastWater,state);
  if(info==='land'||info==='coast'||route.status==='land_or_coast'){state.latitude=lastWater.latitude;state.longitude=lastWater.longitude;sailing=false;state.speed=0;$('#sail').textContent='출항';navWarning='게임 지도에서 육지 접근 · 항로 변경 필요';}
  else {navWarning=route.status==='unknown'?'지도 해상도 한계 · 항로 주의':'';if(info==='water'&&route.status==='likely_water'){try{syncPortVoyage();lastWater={latitude:state.latitude,longitude:state.longitude};}catch{}}const coast=landIndex.nearestCoastKm(state);const dist=typeof coast==='number'?coast:coast?.distanceKm;region=weatherRegionForPosition(state.latitude,state.longitude,{coastal:Number.isFinite(dist)&&dist<30,reefRisk:0,currentRisk:.35,nearSafeHarbor:false});}
 }
 if(match.phase==='running'){
   if(!usesRouteAtlas()&&!discovered&&match.goal==='discovery'&&clockMs()<match.endsAtMs&&greatCircleDistanceKm(state,discoveryTarget)<=4){
     match=applyVerifiedVictoryEvent(match,{seq:match.eventSeq+1,kind:'discover',placeId:'atlantic-mark'},{actorId:actor,nowMs:clockMs()});discovered=true;sailing=false;state.speed=0;try{syncPortVoyage();}catch{}navWarning='대서양 표식 발견 · 목표 달성';
   }
   if(!usesRouteAtlas()&&match.goal!=='discovery'&&sailing&&greatCircleDistanceKm(state,target)<=6){sailing=false;state.speed=0;try{syncPortVoyage();}catch{}navWarning='항구 접근 · 항구 메뉴에서 입항하세요.';}
   match=advanceVictory(match,clockMs());
   if(match.phase==='finished'){sailing=false;steer=0;state.speed=0;}
 }
 const t=state.time,visualHarbor=placeHarborVisual();
 fleet.rotation.y=state.heading;const offsets=formationOffsets(state.formation);ships[0].position.set(0,0,0);ships[1].position.set(offsets[0][0],0,offsets[0][1]);ships[2].position.set(offsets[1][0],0,offsets[1][1]);
 const liveWeather=weatherFleetStatus(weather);ships.forEach((ship,i)=>ship.visible=(liveWeather.find(x=>x.id===['flagship','escort_1','escort_2'][i])?.hull??0)>0);
 const seaState=Math.max(.35,Math.min(2,wx.fictionalWaveHeight/1.6+.5));ocean.setCoast(terrain.visible&&Math.hypot(terrain.position.x,terrain.position.z)<750?{center:[terrain.position.x,terrain.position.z],radii:[terrain.scale.x,terrain.scale.z],shallowRange:44,strength:1}:null);ocean.update(t,{center:[fleet.position.x,fleet.position.z],seaState});
 const fogDensity=.0035+(1-wx.visibility)*.014;scene.fog.density=fogDensity;ocean.setFog('#a0b9b7',fogDensity);
 fleet.updateMatrixWorld(true);const direction=new THREE.Vector3(0,0,-1).applyAxisAngle(new THREE.Vector3(0,1,0),state.heading);
 const wakes=ships.map((ship,i)=>{const w=ship.getWorldPosition(new THREE.Vector3()),sw=ocean.sample(w.x,w.z,t);ship.position.y=sw.height;ship.rotation.z=Math.atan(sw.slope[0])*.55;ship.rotation.x=-Math.atan(sw.slope[1])*.55;return {position:[w.x,w.z],forward:[direction.x,direction.z],strength:Math.max(0,Math.min(1,state.speed))}});ocean.setWakes(sailing?wakes:[]);
 const viewLisbon=visualHarbor?.detail&&dockedHarbor()?.id==='lisbon';const desired=viewLisbon?new THREE.Vector3(20,slowMode()?29:24,slowMode()?57:47):new THREE.Vector3(slowMode()?28:25,slowMode()?18:21,slowMode()?44:39).applyAxisAngle(new THREE.Vector3(0,1,0),state.heading);camera.position.lerp(desired,.035);camera.lookAt(viewLisbon?12:slowMode()?4:2,4,viewLisbon?(slowMode()?-12:-20):-7);
 if(now-lastUi>200){lastUi=now;$('#status').textContent='함선 '+ships.length+'척 · '+(state.formation==='line'?'횡대':'종대')+' · '+(sailing?'항해 중':'정지');$('#position').textContent=formatCoordinates(state,2,{locale:'ko'});fillWeather();}
 if(!$('#mapPanel').hidden&&now-lastMapAt>900){lastMapAt=now;renderWorld()}
 renderer.render(scene,camera);requestAnimationFrame(loop)
}
fillWeather();requestAnimationFrame(loop);
