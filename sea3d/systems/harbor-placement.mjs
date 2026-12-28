import {greatCircleDistanceKm,normalizeLongitude} from './navigation.mjs';
/** Cosmetic only; never grants a port, dock, map route, owner or proximity reward. */
export function selectHarborVisual(position,catalog,dockedPortId=null){
 if(!position||!Number.isFinite(position.latitude)||!Number.isFinite(position.longitude)||!Array.isArray(catalog)||!catalog.length)return null;
 let result=null;
 for(const p of catalog){if(!p?.anchor||typeof p.id!=='string')continue;const distanceKm=greatCircleDistanceKm(position,p.anchor);if(!Number.isFinite(distanceKm))continue;if(dockedPortId&&p.id!==dockedPortId)continue;if(!result||distanceKm<result.distanceKm)result={id:p.id,anchor:p.anchor,distanceKm};}
 if(!result||result.distanceKm>12)return null;
 const east=normalizeLongitude(position.longitude-result.anchor.longitude)*900,north=(position.latitude-result.anchor.latitude)*900,detail=result.id==='lisbon';
 return {...result,detail,x:(detail?34:-60)-east,z:(detail?-55:-150)+north,terrainX:(detail?70:-120)-east,terrainZ:(detail?-125:-230)+north};
}
