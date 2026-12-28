/**
 * Read-only global atlas candidate. Caller supplies bundled JSON reader, no
 * external HTTP nor storage side effects. No world-state authority or game UI.
 * All routes are fictional game geometry checked against pinned Natural Earth 1:110m.
 */
import {greatCircleDistanceKm} from './navigation.mjs';
export const ATLAS_SCHEMA_VERSION=1;
export const ATLAS_DATA_ROOT='../data/global-atlas/';
const id=x=>typeof x==='string'&&/^[a-z][a-z0-9_-]{0,47}$/.test(x)&&!['constructor','prototype'].includes(x);
const fail=m=>{throw new Error('global_atlas:'+m);};
const point=p=>p&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180;
const same=(a,b)=>a.latitude===b.latitude&&a.longitude===b.longitude;
const clone=x=>structuredClone(x);
const boundedYear=y=>Number.isSafeInteger(y)&&y>=1300&&y<=2000;
const pathKm=ps=>ps.slice(1).reduce((d,p,i)=>d+greatCircleDistanceKm(ps[i],p),0);
function assertIndex(x){
 if(!x||x.version!==1||!Array.isArray(x.ports)||!Array.isArray(x.regions)||!x.ports.length||x.ports.length>1000||x.regions.length>80||!/^[a-f0-9]{64}$/.test(x.mapSha256))fail('index_shape');
 const regions=new Map(),ports=new Map();
 for(const r of x.regions){if(!id(r.id)||regions.has(r.id)||r.file!=='regions/'+r.id+'.json'||!Number.isSafeInteger(r.count)||r.count<1||r.count>32)fail('region');regions.set(r.id,r);}
 for(const p of x.ports){if(!id(p.id)||ports.has(p.id)||!regions.has(p.region)||!point(p.anchor)||!Number.isFinite(p.arrivalRadiusKm)||p.arrivalRadiusKm<1||p.arrivalRadiusKm>25||(p.scenarioMinYear!==null&&!boundedYear(p.scenarioMinYear)))fail('port');ports.set(p.id,p);}
 for(const r of regions.values())if([...ports.values()].filter(p=>p.region===r.id).length!==r.count)fail('region_count');
 return {regions,ports};
}
function assertRoutes(x,i,ports){
 if(!x||x.version!==1||x.mapSha256!==i.mapSha256||!Array.isArray(x.routes)||x.routes.length>5000)fail('route_bundle');
 const routes=[],ids=new Set(),pairs=new Set();
 for(const r of x.routes){
  if(!id(r.id)||ids.has(r.id)||r.from===r.to||!ports.has(r.from)||!ports.has(r.to)||!Array.isArray(r.via)||r.via.length>128||!r.via.every(point)||r.scenarioMinYear!==undefined&&!boundedYear(r.scenarioMinYear))fail('route_shape');
  ids.add(r.id);const pair=[r.from,r.to].sort().join('/');
  if(pairs.has(pair))fail('duplicate_route_pair');pairs.add(pair);
  const points=[ports.get(r.from).anchor,...r.via,ports.get(r.to).anchor],distanceKm=pathKm(points);
  if(!(distanceKm>0)||r.distanceKm!==undefined&&Math.abs(distanceKm-r.distanceKm)>.01)fail('route_distance');
  routes.push({...clone(r),distanceKm,points});
 }
 return routes;
}
export function eligibleAtYear(port,year,{yearGates=true}={}){
 if(!boundedYear(year)||typeof yearGates!=='boolean')fail('year');
 return !yearGates||port.scenarioMinYear===null||year>=port.scenarioMinYear;
}
export async function loadGlobalAtlas(readJson){
 if(typeof readJson!=='function')fail('reader');
 const index=clone(await readJson('index.json')),maps=assertIndex(index);
 const routes=assertRoutes(await readJson('routes.json'),index,maps.ports);
 const {regions,ports}=maps,cache=new Map();
 const adjacent=new Map([...ports].map(([k])=>[k,[]]));
 for(const r of routes){adjacent.get(r.from).push(r);adjacent.get(r.to).push(r)}
 async function getRegion(regionId){
  if(!regions.has(regionId))fail('unknown_region');
  if(!cache.has(regionId))cache.set(regionId,Promise.resolve(readJson(regions.get(regionId).file)).then(raw=>{
   const r=clone(raw);
   if(r.version!==1||r.regionId!==regionId||!Array.isArray(r.ports)||r.ports.length!==regions.get(regionId).count)fail('region_shape');
   const seen=new Set();
   for(const p of r.ports){
    const i=ports.get(p.id);if(!i||i.region!==regionId||seen.has(p.id)||p.enginePort?.id!==p.id||!point(p.enginePort.anchor)||!same(i.anchor,p.enginePort.anchor)||i.arrivalRadiusKm!==p.enginePort.arrivalRadiusKm||i.scenarioMinYear!==p.scenarioMinYear)fail('region_port_mismatch');
    seen.add(p.id);
   }
   return r;
  }).catch(e=>{cache.delete(regionId);throw e}));
  return clone(await cache.get(regionId));
 }
 async function getPort(portId){
  if(!ports.has(portId))return null;
  return (await getRegion(ports.get(portId).region)).ports.find(p=>p.id===portId)??null;
 }
 // Region slice uses exact engine port shape, still subject to existing limits (32 local, current candidate server 16).
 async function getRegionEngineCatalog(regionId,options={}){
  const year=options.year??1625;
  return (await getRegion(regionId)).ports.filter(p=>eligibleAtYear(p,year,{yearGates:options.yearGates??false})).map(p=>clone(p.enginePort));
 }
 function planRoute(from,to,{year=1625,yearGates=false,allowedPortIds=null}={}){
  if(!ports.has(from)||!ports.has(to))return {ok:false,reason:'unknown_port'};
  if(allowedPortIds!==null&&(!Array.isArray(allowedPortIds)||allowedPortIds.some(x=>!ports.has(x))))fail('allowed_ports');
  const set=allowedPortIds?new Set(allowedPortIds):new Set(ports.keys());
  const permit=k=>set.has(k)&&eligibleAtYear(ports.get(k),year,{yearGates});
  if(!permit(from)||!permit(to))return {ok:false,reason:'locked_port'};
  const queue=new Set([...ports.keys()].filter(permit)),cost=new Map([[from,0]]),prior=new Map();
  while(queue.size){
   const u=[...queue].sort((a,b)=>(cost.get(a)??Infinity)-(cost.get(b)??Infinity)||a.localeCompare(b))[0];queue.delete(u);
   if(!cost.has(u)||u===to)break;
   for(const r of adjacent.get(u)){const v=r.from===u?r.to:r.from;if(!queue.has(v)||yearGates&&r.scenarioMinYear!==undefined&&year<r.scenarioMinYear)continue;
    const n=cost.get(u)+r.distanceKm;if(n<(cost.get(v)??Infinity)){cost.set(v,n);prior.set(v,{u,r});}
   }
  }
  if(!cost.has(to))return {ok:false,reason:'no_allowed_route'};
  const out=[],portIds=[to];for(let v=to;v!==from;){const {u,r}=prior.get(v);out.unshift({u,r});portIds.unshift(u);v=u;}
  const waypoints=[ports.get(from).anchor];for(const {u,r} of out)waypoints.push(...(r.from===u?r.points:[...r.points].reverse()).slice(1));
  return {ok:true,portIds,routeIds:out.map(x=>x.r.id),distanceKm:cost.get(to),waypoints:clone(waypoints),notice:index.notice};
 }
 return Object.freeze({
  index:()=>clone(index),routes:()=>routes.map(r=>clone(r)),
  getRegion,getPort,getRegionEngineCatalog,
  listPorts:({regionId=null,year=1625,yearGates=false}={})=>clone([...ports.values()].filter(p=>(regionId===null||p.region===regionId)&&eligibleAtYear(p,year,{yearGates}))),
  planRoute
 });
}
/** Catalog eligibility preview only. A trusted server must verify and debit any purchase. */
export function getShipOffer(ship,port,{year=1480,yearGates=true,research=[],permits=[]}={}){
 if(!ship?.availability||!port||!boundedYear(year)||typeof yearGates!=='boolean'||!Array.isArray(research)||!Array.isArray(permits))fail('ship_offer');
 const a=ship.availability;
 const reasons=[];
 if(yearGates&&year<a.minYear)reasons.push('era_locked');
 if(!a.regions.includes(port.region)&&!a.ports.includes(port.id))reasons.push('region_locked');
 if(a.research.some(x=>!research.includes(x)))reasons.push('research_required');
 if(a.permit&&!permits.includes(a.permit))reasons.push('permit_required');
 return {ok:reasons.length===0,reasons,priceCredits:ship.balance.priceCredits,authority:'catalog_preview_only'};
}
