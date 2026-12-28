/** Read-only interpolation of server-approved travel. It never produces game commands or awards. */
export function createWorldVoyageDisplay({catalog,routes,clock=()=>performance.now()}){
 const ports=new Map(catalog.map(p=>[p.id,p]));let snapshot=null,baseClock=0,serverMs=0,signature='',connected=false,frozen=null;
 const parseTime=x=>typeof x==='number'?x:Date.parse(x);
 function pathFor(from,to){const route=routes.find(r=>r.from===from&&r.to===to||r.from===to&&r.to===from);const a=ports.get(from)?.anchor,b=ports.get(to)?.anchor;if(!route||!a||!b)return null;const via=route.from===from?(route.via??[]):[...(route.via??[])].reverse();return [a,...via,b].map(p=>({...p}));}
 function distance(a,b){const rad=Math.PI/180,dy=(b.latitude-a.latitude)*rad,dx=((((b.longitude-a.longitude)+540)%360)-180)*rad,y1=a.latitude*rad,y2=b.latitude*rad;const v=Math.sin(dy/2)**2+Math.cos(y1)*Math.cos(y2)*Math.sin(dx/2)**2;return 2*Math.asin(Math.min(1,Math.sqrt(v)));}
 function interpolate(path,t){const lengths=path.slice(1).map((p,i)=>distance(path[i],p)),total=lengths.reduce((a,b)=>a+b,0);if(!Number.isFinite(total)||total<=0)return {position:{...path[0]},legFrom:{...path[0]},legTo:{...path[1]}};let d=t*total;for(let i=0;i<lengths.length;i++){if(d<=lengths[i]||i===lengths.length-1){const k=lengths[i]?Math.min(1,d/lengths[i]):0,a=path[i],b=path[i+1],dl=((((b.longitude-a.longitude)+540)%360)-180);return {position:{latitude:a.latitude+(b.latitude-a.latitude)*k,longitude:((a.longitude+dl*k+540)%360)-180},legFrom:{...a},legTo:{...b}};}d-=lengths[i];}return {position:{...path.at(-1)},legFrom:{...path.at(-2)},legTo:{...path.at(-1)}};}
 function sample(){if(!connected)return frozen?{...frozen,lastPhase:frozen.phase,phase:'disconnected'}:{phase:'disconnected',position:null};if(!snapshot)return frozen?{...frozen,lastPhase:frozen.phase,phase:'reconnecting'}:{phase:'awaiting',position:null};const e=snapshot.economy,t=e?.transit;
  if(!t){const port=ports.get(e?.location);return port?{phase:'confirmed-port',port:e.location,position:{...port.anchor},progress:null}:{phase:'awaiting',position:null};}
  const task=snapshot.yourTasks?.find(x=>x.id===t.task&&x.lane==='travel'),path=pathFor(t.from,t.to),start=parseTime(task?.startedAt),end=parseTime(task?.endsAt);
  if(!path||!Number.isFinite(start)||!Number.isFinite(end)||end<=start||!Number.isFinite(serverMs))return {phase:'unknown-route',position:null,from:t.from,to:t.to};
  const now=serverMs+Math.max(0,clock()-baseClock),progress=Math.max(0,Math.min(1,(now-start)/(end-start)));return {worldId:snapshot.worldId,phase:progress>=1?'awaiting-arrival':'travelling',from:t.from,to:t.to,...interpolate(path,progress),path,progress,endsAt:end};
 }
 function update(value){const next=!!value?.connected;if(!next){if(connected&&snapshot)frozen=sample();connected=false;return;}connected=true;const s=value.snapshot;if(!s){snapshot=null;signature='';return;}const key=JSON.stringify([s.worldId,s.serverNow,s.nextSeq,s.economy?.location,s.economy?.transit,s.yourTasks]);if(key!==signature){const time=parseTime(s.serverNow);snapshot=structuredClone(s);serverMs=time;baseClock=clock();signature=key;frozen=null;}}
 return {update,sample};
}
