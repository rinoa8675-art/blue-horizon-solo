import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createLandIndex,destinationPoint,greatCircleDistanceKm,advanceToward} from './navigation.mjs';
import {WORLD_PORT_CATALOG,WORLD_ROUTES} from './world-progression.mjs';
import {createVictoryMatch,applyVictoryLobbyAction,validateVictoryProfile} from './victory.mjs';
import {createPortEconomy,verifyPortEconomy,executePortAction,recordPortVoyageSegment,quotePortTrade} from './port-economy.mjs';
import {createWeatherSnapshot} from './weather.mjs';
import {loadGlobalAtlas,getShipOffer,eligibleAtYear} from './global-atlas.mjs';
const read=f=>JSON.parse(readFileSync(new URL('../data/global-atlas/'+f,import.meta.url)));
const src=readFileSync(new URL('../data/ne_110m_land.json',import.meta.url));
const ix=createLandIndex(JSON.parse(src));
const atlas=await loadGlobalAtlas(read),index=atlas.index(),report=read('generation-report.json');
const ports=index.ports,byId=new Map(ports.map(p=>[p.id,p]));
const ships=read('ships.json').ships;
const byShip=id=>ships.find(s=>s.id===id);
const fixture=p=>({mode:'solo',capacity:1,durationChoices:[7,30],worldStartDay:1,virtualDays:7300,discoveryMode:'per_player',initialBalance:1000,soloTargets:{wealth:2000,discovery:1,trade_profit:100,naval_power:20},discoveryIds:p.map(x=>x.id),tradeItemIds:[...new Set(p.flatMap(x=>x.goods.map(g=>g.id)))],ports:p.map(x=>({id:x.id,power:x.power})),shipClasses:[{id:'caravel',power:10}]});
const counts={};
test('98 ports, 9 regions, 125 bidirectional routes; exact map SHA',()=>{
 assert.equal(ports.length,98);assert.equal(index.regions.length,9);assert.equal(atlas.routes().length,125);
 assert.equal(report.coordinateReviewRequired,88);assert.equal(report.historySourceLinked,24);
 assert.equal(index.mapSha256,createHash('sha256').update(src).digest('hex'));
 assert.ok(index.regions.every(r=>r.count<=16));
 assert.equal(index.regions.reduce((n,r)=>n+r.count,0),98);
 assert.equal(report.failed.length,3);assert.equal(report.offshoreProxy.length,6);
});
test('legacy 10 port shape and ten legacy route geometry byte-equivalent JSON structures',async()=>{
 const legacy=await atlas.getRegionEngineCatalog('atlantic_iberia');
 assert.deepEqual(legacy,structuredClone(WORLD_PORT_CATALOG));
 for(const original of WORLD_ROUTES){const r=atlas.routes().find(x=>x.id===original.id);assert.deepEqual({id:r.id,from:r.from,to:r.to,via:r.via,title:r.title},structuredClone(original));}
});
test('all region files lazy; deduped concurrent loads; returned snapshots immutable relative to cache',async()=>{
 const calls=[],a=await loadGlobalAtlas(f=>{calls.push(f);return read(f)});
 assert.deepEqual(calls,['index.json','routes.json']);
 const [x,y]=await Promise.all([a.getRegion('east_asia'),a.getPort('busan')]);
 assert.equal(y.id,'busan');assert.equal(calls.filter(x=>x==='regions/east_asia.json').length,1);
 x.ports[0].enginePort.anchor.latitude=0;
 assert.notEqual((await a.getPort(x.ports[0].id)).enginePort.anchor.latitude,0);
 await assert.rejects(()=>a.getRegion('../../private'),/unknown_region/);
 assert.equal(await a.getPort('not-found'),null);
});
test('all anchors water; 24-point radius ring; map coast <=25km and no overlapping arrival rings',()=>{
 let coastMax=0;
 for(const p of ports){
  assert.equal(ix.classify(p.anchor),'water',p.id);
  const coast=ix.nearestCoastKm(p.anchor);coastMax=Math.max(coastMax,coast);
  assert.ok(coast<=25&&coast>=p.arrivalRadiusKm,p.id+':'+coast);
  for(let i=0;i<24;i++)assert.equal(ix.classify(destinationPoint(p.anchor,15*i,p.arrivalRadiusKm)),'water',p.id);
 }
 for(let i=0;i<ports.length;i++)for(let j=i+1;j<ports.length;j++)assert.ok(greatCircleDistanceKm(ports[i].anchor,ports[j].anchor)>ports[i].arrivalRadiusKm+ports[j].arrivalRadiusKm,ports[i].id+'/'+ports[j].id);
 counts.coastMaxKm=coastMax;counts.anchorCount=ports.length;counts.ringChecks=ports.length*24;
});
test('exact existing polygon boundary + both directions, 2km per 266 legs',()=>{
 let legs=0,samples=0,km=0;
 for(const route of atlas.routes()){
  for(let i=1;i<route.points.length;i++){
   const a=route.points[i-1],b=route.points[i],f=ix.checkRoute(a,b,{stepKm:2,maxSamples:8192}),r=ix.checkRoute(b,a,{stepKm:2,maxSamples:8192});
   assert.equal(f.status,'likely_water',route.id+' '+i+' forward');assert.equal(r.status,'likely_water',route.id+' '+i+' back');
   legs++;samples+=f.samples+r.samples;km+=f.distanceKm;
  }
 }
 assert.equal(legs,266);counts.legs=legs;counts.samples=samples;counts.routeNetworkKm=km;
});
test('all 98 ports connected from Lisbon; long paths actually use verified atlas edges',()=>{
 const paths={};
 for(const p of ports){const r=atlas.planRoute('lisbon',p.id);assert.equal(r.ok,true,p.id);assert.equal(r.portIds.at(-1),p.id);assert.deepEqual(r.waypoints.at(-1),p.anchor);
  if(['busan','yeosu','callao','acapulco','san_juan','calicut','copenhagen'].includes(p.id))paths[p.id]={distanceKm:Math.round(r.distanceKm),ports:r.portIds,waypointCount:r.waypoints.length};}
 const f=atlas.planRoute('lisbon','busan'),b=atlas.planRoute('busan','lisbon');assert.ok(Math.abs(f.distanceKm-b.distanceKm)<.001);assert.deepEqual(f.waypoints,[...b.waypoints].reverse());
 counts.examplePaths=paths;
});
test('restrict allowed IDs and later-era endpoint; deny unknown, never invent direct bypass',()=>{
 assert.equal(atlas.planRoute('lisbon','busan',{allowedPortIds:['lisbon','busan']}).reason,'no_allowed_route');
 assert.equal(atlas.planRoute('lisbon','valletta',{year:1480,yearGates:true}).reason,'locked_port');
 assert.throws(()=>atlas.planRoute('lisbon','busan',{allowedPortIds:['lisbon','ghost']}),/allowed_ports/);
 assert.equal(atlas.planRoute('lisbon','unknown').reason,'unknown_port');
 assert.equal(atlas.planRoute('acapulco','nagasaki',{year:1595,yearGates:true,allowedPortIds:['acapulco','nagasaki']}).reason,'no_allowed_route');
 assert.ok(atlas.planRoute('acapulco','nagasaki',{year:1600,yearGates:true,allowedPortIds:['acapulco','nagasaki']}).ok);
 assert.equal(eligibleAtYear(byId.get('salvador'),1548),false);assert.equal(eligibleAtYear(byId.get('salvador'),1549),true);
});
test('all region catalog shapes work with original local victory and economy reducer for new regional solo fixture',async()=>{
 for(const region of index.regions){
  const p=await atlas.getRegionEngineCatalog(region.id);
  const profile=fixture(p);assert.ok(validateVictoryProfile(profile),region.id);
  let v=createVictoryMatch(profile,{matchId:'atlas-'+region.id,nowMs:1000});
  for(const action of [{type:'register'},{type:'vote',goal:'discovery',durationDays:30},{type:'ready',ready:true}])v=applyVictoryLobbyAction(v,action,{actorId:'captain',nowMs:1000});
  const start=p.find(a=>p.some(b=>a!==b&&ix.checkRoute(a.anchor,b.anchor,{stepKm:5,maxSamples:8192}).status==='likely_water'));
  assert.ok(start,region.id);
  const e=createPortEconomy(v,{landIndex:ix,ports:p,startPortId:start.id});
  assert.ok(verifyPortEconomy(e,v),region.id);
 }
 // Honest boundary: full 98 cannot be injected into this old capped engine.
 const all=(await Promise.all(index.regions.map(r=>atlas.getRegionEngineCatalog(r.id)))).flat();
 assert.equal(validateVictoryProfile(fixture(all)),false);counts.regionalLocalVerified=9;
});
test('actual local Korean regional economy: Yeosu buy tea, checked Busan arrival, sell with committed profit',async()=>{
 const local=await atlas.getRegionEngineCatalog('east_asia');
 const profile=fixture(local);let now=1000,motion=0;
 let v=createVictoryMatch(profile,{matchId:'eastasia-proof',nowMs:now});
 for(const action of [{type:'register'},{type:'vote',goal:'trade_profit',durationDays:30},{type:'ready',ready:true}])v=applyVictoryLobbyAction(v,action,{actorId:'captain',nowMs:now});
 let st=createPortEconomy(v,{landIndex:ix,ports:local,startPortId:'yeosu'});
 let w=createWeatherSnapshot({seed:'east-asia',nowMs:0,ships:[{id:'flagship',hull:100,supplies:100}]});
 const ctx=()=>({actorId:'captain',navState:{...st.players.captain.position,sailing:false,speed:0},landIndex:ix,nowMs:now,motionNowMs:motion});
 const apply=r=>{st=r.state;v=r.victory;w=r.weather??w;return r.result};
 const cmd=(type,fields={})=>apply(executePortAction(st,v,w,{type,seq:st.players.captain.seq+1,...fields},ctx()));
 const trade=(side,item,qty)=>{const q=quotePortTrade(st,v,{...ctx(),side,item,qty});return cmd('market.'+side,{item,qty,expectedPrice:q.expectedPrice,expectedRevision:q.expectedRevision,expectedTotal:q.expectedTotal,expectedLedgerRevision:q.expectedLedgerRevision})};
 cmd('dock',{portId:'yeosu'});const bought=trade('buy','tea',2);
 cmd('depart');
 const route=atlas.planRoute('yeosu','busan',{allowedPortIds:local.map(p=>p.id)});assert.ok(route.ok);
 for(const dest of route.waypoints.slice(1)){
  let from=st.players.captain.position;
  while(greatCircleDistanceKm(from,dest)>.001){
   const to=advanceToward(from,dest,12).position,km=greatCircleDistanceKm(from,to),dt=Math.ceil(km/1.33*1000)+1;motion+=dt;now+=dt;
   apply(recordPortVoyageSegment(st,v,{seq:st.players.captain.travelSeq+1,from,to},{actorId:'captain',landIndex:ix,nowMs:now,motionNowMs:motion}));from=to;
  }
 }
 cmd('dock',{portId:'busan'});const sold=trade('sell','tea',2);
 assert.ok(sold.profit>0);assert.equal(v.players[0].tradeProfit,sold.profit);assert.ok(verifyPortEconomy(st,v));
 counts.koreanTrade={bought:bought.total,sold:sold.total,profit:sold.profit,balance:sold.balance,distanceKm:Math.round(route.distanceKm),travelReceipts:st.players.captain.travelSeq};
});
test('historical metadata does not claim exact port coordinates for generated anchors',async()=>{
 let linked=0;
 for(const r of index.regions)for(const p of (await atlas.getRegion(r.id)).ports){
  if(!p.legacy){assert.equal(p.source.coordinateStatus,'approximate-city-seed-not-WPI-verified');assert.ok(p.source.offsetKm<=160);}
  if(p.source.historyUrl){assert.ok(p.source.historyUrl.startsWith('https://'));linked++}
  for(const g of p.enginePort.goods)assert.ok(index.goods[g.id],g.id);
 }
 assert.equal(linked,24);
 const busan=await atlas.getPort('busan'),yeosu=await atlas.getPort('yeosu');
 assert.ok(busan.source.historyUrl.includes('busan.go.kr'));assert.ok(yeosu.source.historyUrl.includes('yeosu.go.kr'));
});
test('twelve game ship classes; Korean ships cannot unlock in historical 1480–1500',async()=>{
 assert.equal(ships.length,12);
 const busan=await atlas.getPort('busan'),yeosu=await atlas.getPort('yeosu'),lisbon=await atlas.getPort('lisbon');
 const research=['coast_navigation','regional_shipwright','fleet_management'],permits=['joseon_shipwright'];
 const t=byShip('turtle_ship'),pan=byShip('panokseon');
 assert.ok(getShipOffer(t,busan,{year:1480,research,permits}).reasons.includes('era_locked'));
 assert.ok(getShipOffer(pan,busan,{year:1500,research,permits}).reasons.includes('era_locked'));
 assert.ok(getShipOffer(pan,busan,{year:1555,research,permits}).ok);
 assert.ok(getShipOffer(t,yeosu,{year:1592,research,permits}).ok);
 assert.ok(getShipOffer(t,yeosu,{year:1591,research,permits}).reasons.includes('era_locked'));
 assert.ok(getShipOffer(t,yeosu,{year:1592,research}).reasons.includes('permit_required'));
 assert.ok(getShipOffer(t,yeosu,{year:1592,permits}).reasons.includes('research_required'));
 assert.ok(getShipOffer(t,lisbon,{year:1592,research,permits}).reasons.includes('region_locked'));
 assert.ok(getShipOffer(t,yeosu,{year:1480,yearGates:false,research,permits}).ok);
 assert.ok(t.balance.hull>byShip('caravel').balance.hull&&t.balance.endurance<byShip('caravel').balance.endurance);
 const mapIds=new Set(ports.map(p=>p.id)),regions=new Set(index.regions.map(r=>r.id));
 for(const s of ships){
  assert.ok(s.availability.ports.every(x=>mapIds.has(x))&&s.availability.regions.every(x=>regions.has(x)));
  assert.ok(s.availability.ports.length+s.availability.regions.length>0);
  assert.ok(Object.values(s.balance).every(x=>Number.isSafeInteger(x)&&x>0));
 }
});
test('malformed route and substituted region port rejected',async()=>{
 await assert.rejects(()=>loadGlobalAtlas(f=>{const v=read(f);if(f==='routes.json')v.routes[0].to='unknown';return v;}),/route_shape/);
 const a=await loadGlobalAtlas(f=>{const v=read(f);if(f==='regions/east_asia.json')v.ports[0].enginePort.anchor.latitude+=1;return v});
 await assert.rejects(()=>a.getRegion('east_asia'),/region_port_mismatch/);
});
test.after(()=>console.log('ATLAS_VALIDATION_REPORT '+JSON.stringify(counts)));
