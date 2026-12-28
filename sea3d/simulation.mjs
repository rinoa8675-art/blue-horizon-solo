export function initialFleet(){return {heading:0,speed:0,latitude:38.72,longitude:-9.14,formation:'line',combat:false,time:0}}
export function updateFleet(s,dt,steering,sailing){dt=Math.max(0,Math.min(.05,dt));s.time+=dt;s.heading+=steering*dt*.5;const target=sailing?1:0;s.speed+=(target-s.speed)*Math.min(1,dt*.7);s.latitude+=Math.cos(s.heading)*s.speed*dt*.012;s.longitude+=Math.sin(s.heading)*s.speed*dt*.015;return s}
export function formationOffsets(kind){return kind==='line'?[[-11,-9],[11,-9]]:[[-12,0],[-24,0]]}
