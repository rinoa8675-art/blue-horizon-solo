/**
 * Blue Horizon — approximate game navigation on a spherical Earth.
 * No I/O. All coordinates use degrees and {latitude,longitude}; inputs immutable.
 * Not suitable for real navigation, charts, grounding avoidance, weather, or safety.
 */
export const EARTH_RADIUS_KM=6371.0088;
export const NAVIGATION_NOTICE='Approximate game map (Natural Earth 1:110m). Narrow waters, docks, shoals and small islands may be absent. Not for real navigation.';
const RAD=Math.PI/180, DEG=180/Math.PI, EPS=1e-9;
const finite=(v,name)=>{if(typeof v!=='number'||!Number.isFinite(v))throw new TypeError(name+' must be a finite number');return v;};
const mod=(n,m)=>((n%m)+m)%m;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function normalizeLongitude(lon){const x=mod(finite(lon,'longitude')+180,360)-180;return x===0?0:x;}
export function normalizeBearing(deg){return mod(finite(deg,'bearing'),360);}
export function normalizePosition(p){
 if(!p||typeof p!=='object')throw new TypeError('position required');
 const latitude=finite(p.latitude,'latitude'),longitude=normalizeLongitude(p.longitude);
 if(latitude < -90||latitude > 90)throw new RangeError('latitude outside [-90,90]');
 return {latitude:latitude===0?0:latitude,longitude};
}
const nearLon=(lon,ref)=>lon+360*Math.round((ref-lon)/360);
export function greatCircleDistanceKm(a,b){
 a=normalizePosition(a);b=normalizePosition(b);
 const p=a.latitude*RAD,q=b.latitude*RAD,l=(normalizeLongitude(b.longitude-a.longitude))*RAD;
 const h=Math.sin((q-p)/2)**2+Math.cos(p)*Math.cos(q)*Math.sin(l/2)**2;
 return 2*EARTH_RADIUS_KM*Math.asin(Math.sqrt(clamp(h,0,1)));
}
export function initialBearingDegrees(a,b){
 a=normalizePosition(a);b=normalizePosition(b);
 const distance=greatCircleDistanceKm(a,b);
 if(distance<1e-8||Math.abs(distance-Math.PI*EARTH_RADIUS_KM)<1e-4)return null;
 const p=a.latitude*RAD,q=b.latitude*RAD,l=normalizeLongitude(b.longitude-a.longitude)*RAD;
 return normalizeBearing(Math.atan2(Math.sin(l)*Math.cos(q),Math.cos(p)*Math.sin(q)-Math.sin(p)*Math.cos(q)*Math.cos(l))*DEG);
}
export function destinationPoint(p,bearingDegrees,distanceKm){
 p=normalizePosition(p);const t=normalizeBearing(bearingDegrees)*RAD,d=finite(distanceKm,'distanceKm')/EARTH_RADIUS_KM;
 if(d<0)throw new RangeError('distanceKm must be nonnegative');
 if(d===0)return p;
 const a=p.latitude*RAD,l=p.longitude*RAD;
 const q=Math.asin(clamp(Math.sin(a)*Math.cos(d)+Math.cos(a)*Math.sin(d)*Math.cos(t),-1,1));
 const m=l+Math.atan2(Math.sin(t)*Math.sin(d)*Math.cos(a),Math.cos(d)-Math.sin(a)*Math.sin(q));
 return normalizePosition({latitude:q*DEG,longitude:m*DEG});
}
/** Advance toward target, not past it. Coincident/antipodal bearings are explicit. */
export function advanceToward(from,to,maxDistanceKm){
 const a=normalizePosition(from),b=normalizePosition(to);
 const limit=finite(maxDistanceKm,'maxDistanceKm');if(limit<0)throw new RangeError('maxDistanceKm must be nonnegative');
 const remaining=greatCircleDistanceKm(a,b);
 if(limit>=remaining)return {position:b,arrived:true,remainingKm:0,bearingDegrees:initialBearingDegrees(a,b)};
 const bearingDegrees=initialBearingDegrees(a,b);
 if(bearingDegrees===null)return {position:a,arrived:false,remainingKm:remaining,bearingDegrees:null,reason:'ambiguous_bearing'};
 return {position:destinationPoint(a,bearingDegrees,limit),arrived:false,remainingKm:remaining-limit,bearingDegrees};
}
/** Display rounded absolute coordinates with correct hemisphere; rounding can produce zero. */
export function formatCoordinates(position,decimals=2,{locale='en'}={}){
 const {latitude,longitude}=normalizePosition(position);
 if(!Number.isInteger(decimals)||decimals<0||decimals>6)throw new RangeError('decimals outside 0..6');
 const labels=locale==='ko'?['북위','남위','동경','서경']:['N','S','E','W'];
 const la=Math.abs(latitude).toFixed(decimals),lo=Math.abs(longitude).toFixed(decimals);
 const ns=latitude<0?labels[1]:labels[0],ew=longitude<0?labels[3]:labels[2];
 return locale==='ko'?ns+' '+la+'° · '+ew+' '+lo+'°':la+'° '+ns+' · '+lo+'° '+ew;
}
const bbox=pts=>pts.reduce((b,p)=>[Math.min(b[0],p[0]),Math.min(b[1],p[1]),Math.max(b[2],p[0]),Math.max(b[3],p[1])],[Infinity,Infinity,-Infinity,-Infinity]);
const within=(x,y,b)=>x>=b[0]-EPS&&x<=b[2]+EPS&&y>=b[1]-EPS&&y<=b[3]+EPS;
function parseRing(raw){
 if(!Array.isArray(raw)||raw.length<4)throw new TypeError('GeoJSON ring too short');
 const pts=raw.map(v=>{
  if(!Array.isArray(v)||v.length<2)throw new TypeError('invalid GeoJSON coordinate');
  const lon=finite(v[0],'GeoJSON longitude'),lat=finite(v[1],'GeoJSON latitude');
  if(lon < -180 || lon >180 || lat < -90 || lat >90)throw new RangeError('GeoJSON coordinate outside world');
  return [lon,lat];
 });
 if(pts[0][0]!==pts.at(-1)[0]||pts[0][1]!==pts.at(-1)[1])throw new TypeError('GeoJSON ring must be closed');
 // Natural Earth's Antarctica polygon explicitly closes along the -90° pole seam.
 // Preserve that full-world strip; otherwise unwrap genuine dateline crossing rings.
 const polarSeam=pts.some((p,i)=>i>0&&Math.abs(p[0]-pts[i-1][0])>=359.999999&&Math.abs(p[1])>=89.999999&&Math.abs(pts[i-1][1])>=89.999999);
 if(!polarSeam){for(let i=1;i<pts.length;i++)pts[i][0]=nearLon(pts[i][0],pts[i-1][0]);}
 const bounds=bbox(pts);if(bounds[2]-bounds[0]>360+EPS)throw new RangeError('unsupported winding ring');
 if(!polarSeam&&Math.abs(pts.at(-1)[0]-pts[0][0])>EPS)throw new RangeError('unsupported polar winding ring; split at date line');
 const edges=pts.slice(1).map((p,i)=>({a:pts[i],b:p,bounds:bbox([pts[i],p])}));
 return {pts,bounds,edges};
}
function polygonFor(rings){
 if(!Array.isArray(rings)||rings.length===0)throw new TypeError('polygon must have exterior ring');
 return {exterior:parseRing(rings[0]),holes:rings.slice(1).map(parseRing)};
}
function addGeometry(g,polys){
 if(!g)return;
 if(g.type==='Polygon')polys.push(polygonFor(g.coordinates));
 else if(g.type==='MultiPolygon'){if(!Array.isArray(g.coordinates))throw new TypeError('invalid multipolygon');for(const r of g.coordinates)polys.push(polygonFor(r))}
 else if(g.type==='GeometryCollection'){if(!Array.isArray(g.geometries))throw new TypeError('invalid geometry collection');for(const v of g.geometries)addGeometry(v,polys)}
 else throw new TypeError('land geometry must be Polygon/MultiPolygon');
}
/** Prebuild once after application's existing GeoJSON loads. Fail explicitly on malformed data. */
export function createLandIndex(geojson){
 if(!geojson||typeof geojson!=='object')throw new TypeError('land GeoJSON required');
 const polys=[];
 if(geojson.type==='FeatureCollection'){
  if(!Array.isArray(geojson.features))throw new TypeError('invalid FeatureCollection');
  for(const f of geojson.features){if(f?.type!=='Feature')throw new TypeError('invalid feature');addGeometry(f.geometry,polys);}
 }else if(geojson.type==='Feature')addGeometry(geojson.geometry,polys);
 else addGeometry(geojson,polys);
 if(polys.length===0)throw new RangeError('empty land dataset');
 // Keep the validated details private and immutable through the returned closure.
 return Object.freeze({
  polygonCount:polys.length,
  classify:position=>classify(polys,normalizePosition(position)),
  checkRoute:(a,b,options)=>trace(polys,a,b,options),
  nearestCoastKm:position=>nearest(polys,normalizePosition(position))
 });
}
function xyPointOnEdge(x,y,a,b){
 const dx=b[0]-a[0],dy=b[1]-a[1],q=Math.hypot(dx,dy);
 if(q===0)return Math.hypot(x-a[0],y-a[1])<=EPS;
 return Math.abs(dx*(y-a[1])-dy*(x-a[0]))<=EPS*q&&within(x,y,bbox([a,b]));
}
function ringContain(x,y,ring){
 if(y<ring.bounds[1]-EPS||y>ring.bounds[3]+EPS)return 'outside';
 const center=(ring.bounds[0]+ring.bounds[2])/2,xx=nearLon(x,center);
 // The seam may be represented by either -180 or +180, so test both projections when needed.
 for(const lon of [xx,xx-360,xx+360]){
  if(!within(lon,y,ring.bounds))continue;
  let inside=false;
  for(const {a,b} of ring.edges){
   if(xyPointOnEdge(lon,y,a,b))return 'boundary';
   if((a[1]>y)!==(b[1]>y)&&lon<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  if(inside)return 'inside';
 }
 return 'outside';
}
function classify(polys,p){
 let boundary=false;
 for(const poly of polys){
  const outer=ringContain(p.longitude,p.latitude,poly.exterior);
  if(outer==='outside')continue;
  if(outer==='boundary'){boundary=true;continue;}
  let hole=false;
  for(const r of poly.holes){
   const c=ringContain(p.longitude,p.latitude,r);
   if(c==='boundary')boundary=true;
   if(c!=='outside')hole=true;
  }
  if(!hole)return 'land';
 }
 return boundary?'boundary':'water';
}
const overlap=(a,b)=>a[0]<=b[2]+EPS&&a[2]>=b[0]-EPS&&a[1]<=b[3]+EPS&&a[3]>=b[1]-EPS;
const orient=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
/** Projected short-segment crossing; catches narrow polygons skipped by samples. */
function intersects(a,b,c,d){
 if(!overlap(bbox([a,b]),bbox([c,d])))return false;
 const x=orient(a,b,c),y=orient(a,b,d),z=orient(c,d,a),w=orient(c,d,b);
 if((x>EPS&&y< -EPS||x< -EPS&&y>EPS)&&(z>EPS&&w< -EPS||z< -EPS&&w>EPS))return true;
 return Math.abs(x)<=EPS&&xyPointOnEdge(c[0],c[1],a,b)||Math.abs(y)<=EPS&&xyPointOnEdge(d[0],d[1],a,b)||
  Math.abs(z)<=EPS&&xyPointOnEdge(a[0],a[1],c,d)||Math.abs(w)<=EPS&&xyPointOnEdge(b[0],b[1],c,d);
}
function crossAny(polys,p,q){
 const a=[p.longitude,p.latitude],b=[nearLon(q.longitude,p.longitude),q.latitude];
 const routeBox=bbox([a,b]),mid=(a[0]+b[0])/2;
 for(const poly of polys)for(const ring of [poly.exterior,...poly.holes]){
  const center=(ring.bounds[0]+ring.bounds[2])/2,s=360*Math.round((center-mid)/360);
  for(const shift of [s,s-360,s+360]){
   const ra=[a[0]+shift,a[1]],rb=[b[0]+shift,b[1]],bb=[routeBox[0]+shift,routeBox[1],routeBox[2]+shift,routeBox[3]];
   if(!overlap(bb,ring.bounds))continue;
   for(const e of ring.edges){if(overlap(bb,e.bounds)&&intersects(ra,rb,e.a,e.b))return true;}
  }
 }
 return false;
}
function trace(polys,from,to,{stepKm=15,maxSamples=4096}={}){
 const a=normalizePosition(from),b=normalizePosition(to),distanceKm=greatCircleDistanceKm(a,b);
 if(!Number.isFinite(stepKm)||stepKm<=0||stepKm>100)throw new RangeError('stepKm outside (0,100]');
 if(!Number.isInteger(maxSamples)||maxSamples<2||maxSamples>8192)throw new RangeError('maxSamples outside 2..8192');
 const result=(status,reason,extra={})=>({status,reason,distanceKm,notice:NAVIGATION_NOTICE,...extra});
 if(Math.abs(a.latitude)>89.9||Math.abs(b.latitude)>89.9)return result('unknown','polar_route');
 const start=classify(polys,a);if(start!=='water')return result('land_or_coast','start_'+start,{position:a});
 if(distanceKm<1e-8)return result('likely_water','sampled_approximation',{samples:1,position:a});
 const brg=initialBearingDegrees(a,b);if(brg===null)return result('unknown','ambiguous_antipodal');
 const n=Math.ceil(distanceKm/stepKm);if(n+1>maxSamples)return result('unknown','sample_budget_exceeded');
 let prev=a;
 for(let j=1;j<=n;j++){
  const p=j===n?b:destinationPoint(a,brg,distanceKm*j/n);
  if(Math.abs(p.latitude)>89.9)return result('unknown','polar_route',{samples:j});
  const c=classify(polys,p);
  if(c!=='water')return result('land_or_coast','sample_'+c,{samples:j+1,position:p});
  if(crossAny(polys,prev,p))return result('land_or_coast','boundary_crossing',{samples:j+1,position:p,previous:prev});
  prev=p;
 }
 return result('likely_water','sampled_approximation',{samples:n+1});
}
function nearest(polys,p){
 // Local tangent approximation to map edges, not a geodesic minimum; intentionally capped near pole.
 if(Math.abs(p.latitude)>89.9)return null;
 let best=Infinity;const scale=EARTH_RADIUS_KM*RAD,c=Math.cos(p.latitude*RAD);
 // Project an entire edge consistently (avoid creating a fake dateline-spanning segment).
 for(const poly of polys)for(const ring of [poly.exterior,...poly.holes])for(const {a,b} of ring.edges){
  const mid=(a[0]+b[0])/2,s=360*Math.round((p.longitude-mid)/360);
  for(const shift of [s,s-360,s+360]){
   const ax=(a[0]+shift-p.longitude)*scale*c,ay=(a[1]-p.latitude)*scale;
   const bx=(b[0]+shift-p.longitude)*scale*c,by=(b[1]-p.latitude)*scale;
   const dx=bx-ax,dy=by-ay,n=dx*dx+dy*dy,t=n===0?0:clamp(-(ax*dx+ay*dy)/n,0,1);
   best=Math.min(best,Math.hypot(ax+t*dx,ay+t*dy));
  }
 }
 return Number.isFinite(best)?best:null;
}
export function assessAnchorage(index,position,{nearCoastKm=25}={}){
 const p=normalizePosition(position);
 if(!Number.isFinite(nearCoastKm)||nearCoastKm<=0||nearCoastKm>200)throw new RangeError('nearCoastKm outside (0,200]');
 if(!index?.classify||!index?.nearestCoastKm)return {status:'unknown',reason:'land_map_unavailable',notice:NAVIGATION_NOTICE};
 const map=index.classify(p);
 if(map!=='water')return {status:'land_or_coast',reason:map,notice:NAVIGATION_NOTICE};
 const coastKm=index.nearestCoastKm(p);
 if(coastKm===null)return {status:'unknown',reason:'coast_distance_unavailable',notice:NAVIGATION_NOTICE};
 return {status:coastKm<=nearCoastKm?'near_coast':'offshore_map_water',reason:'approximate_only',coastKm,notice:NAVIGATION_NOTICE};
}

