import {destinationPoint,normalizeBearing} from './systems/navigation.mjs';
export function initialFleet(){return {heading:0,speed:0,latitude:38.65,longitude:-9.65,formation:'line',combat:false,time:0}}
export function updateFleet(s,dt,steering,sailing,{speedMultiplier=1,routeDistanceMultiplier=1,steeringMultiplier=1}={}){
 dt=Math.max(0,Math.min(.05,dt));s.time+=dt;s.heading+=steering*dt*.5*Math.max(0,Math.min(1,steeringMultiplier));
 const target=sailing?Math.max(0,Math.min(1.5,speedMultiplier)):0;s.speed+=(target-s.speed)*Math.min(1,dt*.7);
 const p=destinationPoint(s,normalizeBearing(s.heading*180/Math.PI),s.speed*dt*1.33/Math.max(1,routeDistanceMultiplier));s.latitude=p.latitude;s.longitude=p.longitude;return s;
}
export function formationOffsets(kind){return kind==='line'?[[-11,-9],[11,-9]]:[[-12,0],[-24,0]]}
