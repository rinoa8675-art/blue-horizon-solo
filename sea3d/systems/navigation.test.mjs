import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {EARTH_RADIUS_KM,NAVIGATION_NOTICE,normalizeLongitude,normalizeBearing,normalizePosition,greatCircleDistanceKm,initialBearingDegrees,destinationPoint,advanceToward,formatCoordinates,createLandIndex,assessAnchorage} from './navigation.mjs';
const P=(latitude,longitude)=>({latitude,longitude});
const approx=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<=tol,'expected '+a+' within '+tol+' of '+b);
const rect=(left,bottom,right,top)=>[[left,bottom],[right,bottom],[right,top],[left,top],[left,bottom]];
const polygon=(...rings)=>({type:'Polygon',coordinates:rings});
const f=g=>({type:'Feature',properties:{},geometry:g});
const coll=(...geometries)=>({type:'FeatureCollection',features:geometries.map(f)});
test('longitude, bearings, finite/range input and immutable coordinates',()=>{
 assert.equal(normalizeLongitude(180),-180);assert.equal(normalizeLongitude(-181),179);
 assert.equal(normalizeLongitude(721),1);assert.equal(normalizeBearing(-90),270);
 const x=P(90,181);assert.deepEqual(normalizePosition(x),P(90,-179));assert.deepEqual(x,P(90,181));
 assert.throws(()=>normalizePosition(P(91,0)),RangeError);assert.throws(()=>normalizePosition(P(0,NaN)),TypeError);
 assert.throws(()=>normalizePosition(P('0',0)),TypeError);
});
test('great-circle quarter circumference, symmetries and date line',()=>{
 approx(greatCircleDistanceKm(P(0,0),P(0,90)),Math.PI*EARTH_RADIUS_KM/2);
 const a=P(0,179),b=P(0,-179);approx(greatCircleDistanceKm(a,b),EARTH_RADIUS_KM*Math.PI/90);
 approx(greatCircleDistanceKm(a,b),greatCircleDistanceKm(b,a));
 assert.equal(initialBearingDegrees(a,b),90);assert.equal(initialBearingDegrees(b,a),270);
 assert.equal(initialBearingDegrees(a,a),null);assert.equal(initialBearingDegrees(P(0,0),P(0,180)),null);
});
test('destination follows shortest bearing, wraps longitude and crosses pole',()=>{
 const p=P(0,179),q=destinationPoint(p,90,EARTH_RADIUS_KM*Math.PI/90);
 approx(q.latitude,0);approx(q.longitude,-179);
 const pole=destinationPoint(P(89,10),0,EARTH_RADIUS_KM*Math.PI/90);
 approx(pole.latitude,89);approx(pole.longitude,-170);
 const r=destinationPoint(P(38.65,-9.65),60,750);
 approx(greatCircleDistanceKm(P(38.65,-9.65),r),750);approx(initialBearingDegrees(P(38.65,-9.65),r),60);
 assert.throws(()=>destinationPoint(P(0,0),90,-1),RangeError);
});
test('advance toward target does not overshoot and handles antipodal ambiguity',()=>{
 const a=P(0,179),b=P(0,-179),r=advanceToward(a,b,50);
 assert.equal(r.arrived,false);approx(greatCircleDistanceKm(a,r.position),50);
 assert.deepEqual(advanceToward(a,b,999).position,b);assert.equal(advanceToward(a,b,999).arrived,true);
 assert.equal(advanceToward(P(0,0),P(0,180),100).reason,'ambiguous_bearing');
});
test('correct W/E N/S localization and normalized longitude',()=>{
 assert.equal(formatCoordinates(P(-25.43,44.24)), '25.43° S · 44.24° E');
 assert.equal(formatCoordinates(P(38.72,-9.14),2,{locale:'ko'}),'북위 38.72° · 서경 9.14°');
 assert.equal(formatCoordinates(P(-2,-181),0),'2° S · 179° E');assert.throws(()=>formatCoordinates(P(0,0),9),RangeError);
});
test('polygon, multipolygon, hole, overlap and coast classification',()=>{
 const index=createLandIndex(coll(polygon(rect(-2,-2,2,2),rect(-.5,-.5,.5,.5)),{type:'MultiPolygon',coordinates:[[rect(10,10,12,12)],[rect(20,20,22,22)]]}));
 assert.equal(index.polygonCount,3);assert.equal(index.classify(P(1,1)),'land');
 assert.equal(index.classify(P(0,0)),'water');assert.equal(index.classify(P(0,.5)),'boundary');
 assert.equal(index.classify(P(11,11)),'land');assert.equal(index.classify(P(21,20)),'boundary');
 assert.equal(index.classify(P(50,50)),'water');
 assert.equal(createLandIndex(coll(polygon(rect(-2,-2,2,2)),polygon(rect(1,-2,4,2)))).classify(P(0,2)),'land');
});
test('antimeridian-crossing polygon is not treated as most of the globe',()=>{
 const index=createLandIndex(coll(polygon(rect(179,-1,-179,1))));
 assert.equal(index.classify(P(0,179.5)),'land');assert.equal(index.classify(P(0,-179.5)),'land');
 assert.equal(index.classify(P(0,180)),'land');assert.equal(index.classify(P(0,0)),'water');
 assert.equal(index.classify(P(0,179)),'boundary');
 assert.equal(index.checkRoute(P(0,178.9),P(0,-178.9)).status,'land_or_coast');
 assert.equal(index.checkRoute(P(2,178.9),P(2,-178.9)).status,'likely_water');
});
test('great-circle route catches small land polygon between endpoint samples',()=>{
 const index=createLandIndex(coll(polygon(rect(.09,-.005,.11,.005))));
 assert.equal(index.classify(P(0,0)),'water');assert.equal(index.classify(P(0,.2)),'water');
 const r=index.checkRoute(P(0,0),P(0,.2),{stepKm:100});
 assert.equal(r.status,'land_or_coast');assert.equal(r.reason,'boundary_crossing');
 assert.equal(index.checkRoute(P(.2,0),P(.2,.2),{stepKm:100}).status,'likely_water');
 assert.equal(index.checkRoute(P(0,.1),P(0,.2)).reason,'start_land');
});
test('route ending at boundary, water-only zero distance, budget, pole and antipodes',()=>{
 const index=createLandIndex(coll(polygon(rect(1,-1,2,1))));
 assert.equal(index.checkRoute(P(0,0),P(0,1)).status,'land_or_coast');
 assert.equal(index.checkRoute(P(0,0),P(0,0)).samples,1);
 assert.equal(index.checkRoute(P(0,0),P(0,50),{stepKm:1,maxSamples:3}).reason,'sample_budget_exceeded');
 assert.equal(index.checkRoute(P(90,0),P(88,0)).reason,'polar_route');
 assert.equal(index.checkRoute(P(0,0),P(0,180)).reason,'ambiguous_antipodal');
 assert.throws(()=>index.checkRoute(P(0,0),P(0,10),{stepKm:0}),RangeError);
});
test('approximate anchorage: map unavailable, land, coast and offshore',()=>{
 const i=createLandIndex(coll(polygon(rect(0,0,2,2))));
 assert.equal(assessAnchorage(null,P(0,0)).status,'unknown');
 assert.equal(assessAnchorage(i,P(1,1)).status,'land_or_coast');
 assert.equal(assessAnchorage(i,P(1,-.1)).status,'near_coast');
 assert.equal(assessAnchorage(i,P(1,-10)).status,'offshore_map_water');
 assert.equal(assessAnchorage(i,P(90,0)).status,'unknown');
 assert.ok(assessAnchorage(i,P(1,-.1)).notice.includes('Not for real navigation'));
 assert.equal(i.nearestCoastKm(P(1,0)),0);
});
test('reject invalid geometry rather than silently treating it as all ocean',()=>{
 assert.throws(()=>createLandIndex(null));assert.throws(()=>createLandIndex(coll()));
 assert.throws(()=>createLandIndex({type:'Point',coordinates:[0,0]}));
 assert.throws(()=>createLandIndex(polygon([[0,0],[1,0],[1,1],[0,1]])),TypeError);
 assert.throws(()=>createLandIndex(polygon(rect(-180,-91,180,90))),RangeError);
});
const bundledMap=new URL('../data/ne_110m_land.geojson',import.meta.url); const actual=process.env.BLUE_HORIZON_LAND_GEOJSON||(existsSync(bundledMap)?bundledMap:null);
test('existing Natural Earth data: Lisbon, offshore, Atlantic, land traversal, Antarctica', {skip:!actual},()=>{
 const index=createLandIndex(JSON.parse(readFileSync(actual,'utf8')));
 assert.equal(index.polygonCount,127);assert.equal(index.classify(P(38.72,-9.14)),'land');
 assert.equal(index.classify(P(38.65,-9.65)),'water');assert.equal(assessAnchorage(index,P(38.65,-9.65)).status,'near_coast');
 assert.equal(index.classify(P(0,-30)),'water');assert.equal(index.classify(P(48.8566,2.3522)),'land');
 assert.equal(index.classify(P(35.6895,139.6917)),'land');assert.equal(index.classify(P(-85,0)),'land');
 assert.equal(index.checkRoute(P(0,179),P(0,-179)).status,'likely_water');
 assert.equal(index.checkRoute(P(40,-15),P(50,6)).status,'land_or_coast');
 assert.equal(index.checkRoute(P(0,-30),P(10,-30)).status,'likely_water');
 assert.ok(NAVIGATION_NOTICE.includes('1:110m'));
});

