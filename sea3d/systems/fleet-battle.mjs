/**
 * Blue Horizon fictional local fleet-battle minigame.
 * All positions, timing, ranges, armor/damage and wind effects below are
 * arbitrary gameplay/display units; no real-world vehicle or weapon model.
 * No network, credentials, external data, or actual multiplayer authority.
 */
export const BATTLE_VERSION=1;
export const BATTLE_TICK_MS=100;
// Fictional game resource points (milli-units), not real supplies/ammunition.
export const BATTLE_SUPPLY_COST_MILLI_PER_TICK=25;
export const BATTLE_FORMATIONS=Object.freeze(['line','column','split']);
export const BATTLE_RESOLUTION_MODES=Object.freeze(['manual','quick-npc']);
export const BATTLE_LIMITS=Object.freeze({players:3,maxEnemies:8,maxTicks:3600,maxStepTicks:120,maxQuickTicks:600,arenaHalf:72,maxEvents:96});
const TAU=2*Math.PI,HALF=BATTLE_LIMITS.arenaHalf,DT=BATTLE_TICK_MS/1000;
const MAX_HULL=100000,MAX_SUPPLIES=1000000000,MAX_U32=4294967295,MAX_SPEED=4.8;
const ACTION_ZONE=16,COOLDOWN_TICKS=10,COLLISION_COOLDOWN=8,EPS=1e-7;
const id=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const own=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const num=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const norm=a=>((a%TAU)+TAU)%TAU;
const arc=(a,b)=>((b-a+Math.PI)%TAU+TAU)%TAU-Math.PI;
const active=s=>s.hullMilli>0&&!s.withdrawn;
const round=v=>Math.round(v*1e6)/1e6;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const headingTo=(x,z,aimX,aimZ)=>norm(Math.atan2(aimX-x,-(aimZ-z)));
const copy=v=>structuredClone(v);
export class FleetBattleError extends Error{constructor(code){super(code);this.name='FleetBattleError';this.code=code;}}
const need=(ok,code='invalid_battle_input')=>{if(!ok)throw new FleetBattleError(code);};
const windValid=w=>own(w,['heading','strength'])&&num(w.heading,-TAU,TAU)&&num(w.strength,0,1);
const boundedArena=(x,r)=>clamp(x,-HALF+r,HALF-r);
const visibleHull=s=>s.hullMilli/1000;
const intactParts=()=>({sailMilli:MAX_HULL,steeringMilli:MAX_HULL});
const validParts=p=>own(p,['sailMilli','steeringMilli'])&&int(p.sailMilli,0,MAX_HULL)&&int(p.steeringMilli,0,MAX_HULL);
const sameParts=(a,b)=>validParts(a)&&validParts(b)&&a.sailMilli===b.sailMilli&&a.steeringMilli===b.steeringMilli;
/** Abstract game condition modifiers, not real vessel behavior. */
export function fleetBattlePartModifiers(parts){need(validParts(parts),'invalid_part_conditions');return {moveMultiplier:round(.25+.75*parts.sailMilli/MAX_HULL),turnMultiplier:round(.25+.75*parts.steeringMilli/MAX_HULL)};}
const pairId=(a,b)=>[a.id,b.id].sort().join('|');
const inArena=s=>num(s.x,-HALF+s.radius-EPS,HALF-s.radius+EPS)&&num(s.z,-HALF+s.radius-EPS,HALF-s.radius+EPS);
function noOverlap(ships,tolerance=EPS){
 const live=ships.filter(active);if(live.some(x=>!Number.isFinite(x.x)||!Number.isFinite(x.z)))return false;
 for(let i=0;i<live.length;i++)for(let j=i+1;j<live.length;j++)if(distance(live[i],live[j])<live[i].radius+live[j].radius-tolerance)return false;
 return true;
}
/** Heading 0 = negative Z. Offsets are local to a group, in arbitrary display units. */
export function fleetBattleFormationOffsets(formation,count){
 need(BATTLE_FORMATIONS.includes(formation)&&int(count,1,8),'invalid_formation');
 if(count===1)return [{x:0,z:0}];
 const gap=9;
 if(formation==='line')return Array.from({length:count},(_,i)=>({x:(i-(count-1)/2)*gap,z:0}));
 if(formation==='column')return Array.from({length:count},(_,i)=>({x:0,z:(i-(count-1)/2)*gap}));
 return Array.from({length:count},(_,i)=>i===0?{x:0,z:-gap*.7}:{x:(i%2?-1:1)*gap*(1+Math.floor((i-1)/2)*.8),z:gap*.55+Math.floor((i-1)/2)*gap*.75});
}
function localToWorld(offset,heading){
 const c=Math.cos(heading),s=Math.sin(heading);
 // With zero heading, local -Z is forward. Rotation matches a game hull
 // whose mesh bow points toward negative Z.
 return {x:offset.x*c-offset.z*s,z:offset.x*s+offset.z*c};
}
function validShipInput(x){
 return (own(x,['id','hullMilli','suppliesMilli'])||own(x,['id','hullMilli','suppliesMilli','parts'])&&validParts(x.parts))&&id(x.id)&&int(x.hullMilli,0,MAX_HULL)&&int(x.suppliesMilli,0,MAX_SUPPLIES);
}
function makeShip(input,team,slot,count,formation){
 const radius=slot===0?3.6:2.8,baseZ=team==='player'?30:-30,heading=team==='player'?0:Math.PI,offset=localToWorld(fleetBattleFormationOffsets(formation,count)[slot],heading);
 return {id:input.id,team,slot,radius,x:round(offset.x),z:round(baseZ+offset.z),heading,speed:0,hullMilli:input.hullMilli,initialHullMilli:input.hullMilli,suppliesMilli:input.suppliesMilli,initialSuppliesMilli:input.suppliesMilli,parts:copy(input.parts??intactParts()),initialParts:copy(input.parts??intactParts()),withdrawn:false,cooldown:0,order:{type:'hold'}};
}
/** Convert exact voyage/weather milli-state records without touching their source. */
export function prepareBattleFleetFromVoyage(fleet,partsById){
 need(Array.isArray(fleet)&&fleet.length===3,'three_player_ships_required');
 const ids=fleet.map(s=>s?.id);
 if(partsById!==undefined)need(own(partsById,ids)&&ids.every(k=>id(k)&&validParts(partsById[k])),'invalid_voyage_parts');
 const out=fleet.map(s=>({id:s?.id,hullMilli:s?.hullMilli,suppliesMilli:s?.suppliesMilli,...(partsById!==undefined?{parts:copy(partsById[s.id])}:{})}));
 need(out.every(validShipInput)&&new Set(out.map(x=>x.id)).size===3,'invalid_voyage_fleet');return out;
}
function defaultsEnemy(){return Array.from({length:3},(_,i)=>({id:'enemy-'+(i+1),hullMilli:100000,suppliesMilli:100000}));}
export function createFleetBattle({battleId,seed,playerFleet,enemyFleet=defaultsEnemy(),formation='line',wind={heading:0,strength:.4},maxTicks=1800,encounterKind='npc'}){
 need(encounterKind==='npc','pvp_server_authority_required');
 need(id(battleId)&&int(seed,1,MAX_U32)&&BATTLE_FORMATIONS.includes(formation)&&windValid(wind)&&int(maxTicks,50,BATTLE_LIMITS.maxTicks),'invalid_battle_config');
 need(Array.isArray(playerFleet)&&playerFleet.length===3&&playerFleet.every(validShipInput)&&playerFleet.some(x=>x.hullMilli>0),'invalid_player_fleet');
 need(Array.isArray(enemyFleet)&&int(enemyFleet.length,1,BATTLE_LIMITS.maxEnemies)&&enemyFleet.every(validShipInput)&&enemyFleet.some(x=>x.hullMilli>0),'invalid_enemy_fleet');
 const all=[...playerFleet,...enemyFleet];need(new Set(all.map(x=>x.id)).size===all.length,'duplicate_ship_id');
 const ships=[...playerFleet.map((s,i)=>makeShip(s,'player',i,playerFleet.length,formation)),...enemyFleet.map((s,i)=>makeShip(s,'enemy',i,enemyFleet.length,'line'))];
 need(ships.every(inArena)&&noOverlap(ships),'invalid_initial_layout');
 return {version:BATTLE_VERSION,battleId,seed,rng:seed,encounterKind:'npc',resolutionMode:'manual',auto:false,phase:'running',tick:0,maxTicks,formation,wind:{heading:norm(wind.heading),strength:wind.strength},ships,selected:ships.filter(s=>s.team==='player'&&active(s)).map(s=>s.id),commandSeq:0,eventSeq:0,events:[],collisionPairs:[],result:null};
}
function validOrder(o){
 if(own(o,['type'])&&['hold','defend','retreat'].includes(o.type))return true;
 if(own(o,['type','heading','throttle'])&&o.type==='helm')return num(o.heading,0,TAU)&&num(o.throttle,0,1);
 if(own(o,['type','x','z','throttle','groupX','groupZ','groupHeading'])&&o.type==='move')return num(o.x,-HALF,HALF)&&num(o.z,-HALF,HALF)&&num(o.groupX,-HALF,HALF)&&num(o.groupZ,-HALF,HALF)&&num(o.groupHeading,0,TAU)&&num(o.throttle,0,1);
 return own(o,['type','target'])&&o.type==='attack'&&id(o.target);
}
function validateState(s){
 if(!own(s,['version','battleId','seed','rng','encounterKind','resolutionMode','auto','phase','tick','maxTicks','formation','wind','ships','selected','commandSeq','eventSeq','events','collisionPairs','result'])||s.version!==BATTLE_VERSION||!id(s.battleId)||s.encounterKind!=='npc'||!BATTLE_RESOLUTION_MODES.includes(s.resolutionMode)||typeof s.auto!=='boolean'||(s.resolutionMode==='quick-npc'&&(s.commandSeq!==0||s.auto))||!int(s.seed,1,MAX_U32)||!int(s.rng,1,MAX_U32)||!['running','ended'].includes(s.phase)||!int(s.maxTicks,50,BATTLE_LIMITS.maxTicks)||!int(s.tick,0,s.maxTicks)||!BATTLE_FORMATIONS.includes(s.formation)||!windValid(s.wind)||!int(s.commandSeq,0,Number.MAX_SAFE_INTEGER-1)||!int(s.eventSeq,0,Number.MAX_SAFE_INTEGER-1)||!Array.isArray(s.ships)||s.ships.length<4||s.ships.length>11)return false;
 if(s.ships.some(x=>!own(x,['id','team','slot','radius','x','z','heading','speed','hullMilli','initialHullMilli','suppliesMilli','initialSuppliesMilli','parts','initialParts','withdrawn','cooldown','order'])||!id(x.id)||!['player','enemy'].includes(x.team)||!int(x.slot,0,x.team==='player'?2:7)||x.radius!==(x.slot===0?3.6:2.8)||!inArena(x)||!num(x.heading,0,TAU)||!num(x.speed,0,MAX_SPEED)||!int(x.initialHullMilli,0,MAX_HULL)||!int(x.hullMilli,0,x.initialHullMilli)||!int(x.initialSuppliesMilli,0,MAX_SUPPLIES)||!int(x.suppliesMilli,0,x.initialSuppliesMilli)||!validParts(x.initialParts)||!validParts(x.parts)||x.parts.sailMilli>x.initialParts.sailMilli||x.parts.steeringMilli>x.initialParts.steeringMilli||typeof x.withdrawn!=='boolean'||(x.withdrawn&&x.hullMilli===0)||!int(x.cooldown,0,COOLDOWN_TICKS)||!validOrder(x.order)))return false;
 const ids=s.ships.map(x=>x.id),player=s.ships.filter(x=>x.team==='player'),enemy=s.ships.filter(x=>x.team==='enemy');
 if(player.length!==3||new Set(player.map(x=>x.slot)).size!==3||enemy.length<1||new Set(enemy.map(x=>x.slot)).size!==enemy.length||new Set(ids).size!==ids.length||!noOverlap(s.ships,2e-5))return false;
 if(s.ships.some(x=>x.order.type==='attack'&&!s.ships.some(t=>t.id===x.order.target&&t.team!==x.team)))return false;
 if(!Array.isArray(s.selected)||s.selected.length>3||new Set(s.selected).size!==s.selected.length||s.selected.some(idValue=>!player.some(x=>x.id===idValue&&active(x))))return false;
 if(!Array.isArray(s.events)||s.events.length>BATTLE_LIMITS.maxEvents||s.events.some(e=>!plain(e)||!int(e.seq,1,s.eventSeq)||!int(e.tick,0,s.tick)||typeof e.kind!=='string'))return false;
 if(!Array.isArray(s.collisionPairs)||s.collisionPairs.length>55||new Set(s.collisionPairs.map(p=>p?.pair)).size!==s.collisionPairs.length||s.collisionPairs.some(p=>!own(p,['pair','lastTick'])||typeof p.pair!=='string'||!int(p.lastTick,0,s.tick)||!s.ships.some(a=>s.ships.some(b=>a!==b&&pairId(a,b)===p.pair))))return false;
 if(s.phase==='running')return s.result===null&&s.tick<s.maxTicks&&player.some(active)&&enemy.some(active);
 return plain(s.result)&&JSON.stringify(s.result)===JSON.stringify(resultFor(s,s.result.outcome))&&['victory','defeat','retreat','draw','timeout'].includes(s.result.outcome)&&s.result.outcome===outcomeFor(s);
}
/** Structural local save check only. It cannot make client-originated state authoritative. */
export function restoreFleetBattleState(raw){
 let s=raw;if(typeof raw==='string'){need(raw.length<=256*1024,'battle_save_limit');try{s=JSON.parse(raw)}catch{throw new FleetBattleError('invalid_battle_save');}}
 if(plain(s)&&!Object.hasOwn(s,'encounterKind')&&!Object.hasOwn(s,'resolutionMode'))s={...s,encounterKind:'npc',resolutionMode:'manual'};
 if(plain(s)&&!Object.hasOwn(s,'auto'))s={...s,auto:false};
 if(plain(s)&&Array.isArray(s.ships)&&s.ships.every(x=>plain(x)&&!Object.hasOwn(x,'parts')&&!Object.hasOwn(x,'initialParts'))){s={...s,ships:s.ships.map(x=>({...x,parts:intactParts(),initialParts:intactParts()}))};if(s.phase==='ended'&&Array.isArray(s.result?.playerFleet)&&s.result.playerFleet.every(x=>plain(x)&&!Object.hasOwn(x,'parts')&&!Object.hasOwn(x,'initialParts')))s.result={...s.result,playerFleet:s.result.playerFleet.map(x=>({...x,initialParts:intactParts(),parts:intactParts()}))};}
 need(validateState(s),'invalid_battle_save');return copy(s);
}
function record(s,kind,detail={}){
 s.events.push({seq:++s.eventSeq,tick:s.tick,kind,...detail});if(s.events.length>BATTLE_LIMITS.maxEvents)s.events.shift();
}
function selectedShips(s){return s.ships.filter(x=>x.team==='player'&&active(x)&&s.selected.includes(x.id)).sort((a,b)=>a.slot-b.slot);}
function assignGroupMove(s,selected,x,z,throttle,heading){
 const ordered=[...selected].sort((a,b)=>a.slot-b.slot),offsets=fleetBattleFormationOffsets(s.formation,ordered.length);
 for(let i=0;i<ordered.length;i++){
  const ship=ordered[i],o=localToWorld(offsets[i],heading);
  ship.order={type:'move',x:boundedArena(x+o.x,ship.radius),z:boundedArena(z+o.z,ship.radius),throttle,groupX:x,groupZ:z,groupHeading:heading};
 }
}
function stopAutoOrders(s){if(!s.auto)return;s.auto=false;for(const ship of s.ships.filter(x=>x.team==='player'&&active(x)))ship.order={type:'hold'};}
/** Local player commands: no client HP, hit results, identities or real timestamps. */
export function applyFleetBattleCommand(state,command){
 const s=restoreFleetBattleState(state);need(s.phase==='running','battle_finished');need(s.resolutionMode==='manual','quick_npc_manual_input_denied');
 need(plain(command)&&typeof command.type==='string'&&s.commandSeq<Number.MAX_SAFE_INTEGER-1&&command.seq===s.commandSeq+1,'command_sequence');
 if(command.type==='auto'){
  need(own(command,['type','seq','enabled'])&&typeof command.enabled==='boolean','invalid_auto_toggle');
  if(command.enabled)s.auto=true;else stopAutoOrders(s);
 }else if(command.type==='select'){
  need(own(command,['type','seq','ids'])&&Array.isArray(command.ids)&&int(command.ids.length,1,3)&&new Set(command.ids).size===command.ids.length&&command.ids.every(idValue=>s.ships.some(ship=>ship.id===idValue&&ship.team==='player'&&active(ship))),'invalid_selection');
  s.selected=[...command.ids];
 }else{
  const selected=selectedShips(s);need(selected.length>0,'no_active_selection');stopAutoOrders(s);
  if(command.type==='formation'){
   need(own(command,['type','seq','formation'])&&BATTLE_FORMATIONS.includes(command.formation),'invalid_formation');
   s.formation=command.formation;
   // Preserve an active group destination when changing formation, otherwise
   // reform around the selected centroid; never teleport ships.
   const first=selected[0].order,keep=first.type==='move'&&selected.every(x=>x.order.type==='move'&&x.order.groupX===first.groupX&&x.order.groupZ===first.groupZ);
   const x=keep?first.groupX:selected.reduce((n,p)=>n+p.x,0)/selected.length,z=keep?first.groupZ:selected.reduce((n,p)=>n+p.z,0)/selected.length;
   assignGroupMove(s,selected,x,z,keep?first.throttle:.65,keep?first.groupHeading:selected[0].heading);
  }else if(command.type==='move'){
   need(own(command,['type','seq','x','z','throttle'])&&num(command.x,-HALF,HALF)&&num(command.z,-HALF,HALF)&&num(command.throttle,0,1),'invalid_move');
   const cx=selected.reduce((n,p)=>n+p.x,0)/selected.length,cz=selected.reduce((n,p)=>n+p.z,0)/selected.length,h=Math.hypot(command.x-cx,command.z-cz)<EPS?selected[0].heading:headingTo(cx,cz,command.x,command.z);
   assignGroupMove(s,selected,command.x,command.z,command.throttle,h);
  }else if(command.type==='helm'){
   need(own(command,['type','seq','heading','throttle'])&&num(command.heading,-TAU,TAU)&&num(command.throttle,0,1),'invalid_helm');
   for(const ship of selected)ship.order={type:'helm',heading:norm(command.heading),throttle:command.throttle};
  }else if(command.type==='attack'){
   need(own(command,['type','seq','target'])&&s.ships.some(x=>x.id===command.target&&x.team==='enemy'&&active(x)),'invalid_target');
   for(const ship of selected)ship.order={type:'attack',target:command.target};
  }else if(['defend','retreat','hold'].includes(command.type)){
   need(own(command,['type','seq']),'invalid_order');for(const ship of selected)ship.order={type:command.type};
  }else throw new FleetBattleError('invalid_command');
 }
 s.commandSeq=command.seq;return s;
}
function chooseAutoOrders(s,team){
 for(const ship of s.ships.filter(x=>x.team===team&&active(x))){
  if(ship.order.type==='retreat'||ship.hullMilli<=15000){ship.order={type:'retreat'};continue;}
  const choices=s.ships.filter(x=>x.team!==team&&active(x)).sort((a,b)=>distance(ship,a)-distance(ship,b)||(a.id<b.id?-1:a.id>b.id?1:0));
  ship.order=choices.length?{type:'attack',target:choices[0].id}:{type:'hold'};
 }
}
function motionIntent(ship,s){
 const o=ship.order;
 if(o.type==='helm')return {heading:o.heading,throttle:o.throttle};
 if(o.type==='hold'||o.type==='defend')return {heading:ship.heading,throttle:0};
 let x,z,throttle;
 if(o.type==='move'){x=o.x;z=o.z;throttle=o.throttle;}
 else if(o.type==='retreat'){x=ship.x;z=ship.team==='player'?HALF-ship.radius:-HALF+ship.radius;throttle=1;}
 else{
  const target=s.ships.find(x=>x.id===o.target&&x.team!==ship.team&&active(x));
  if(!target){ship.order={type:'hold'};return {heading:ship.heading,throttle:0};}
  const d=distance(ship,target);x=target.x;z=target.z;
  // Fictional game action zone, not a real weapon range or physical aim model.
  throttle=d>ACTION_ZONE*.82?.9:0;
 }
 const d=Math.hypot(x-ship.x,z-ship.z),heading=d>EPS?headingTo(ship.x,ship.z,x,z):ship.heading;
 if(o.type==='move'&&d<.65)throttle=0;
 if(o.type==='retreat'&&d<.12)throttle=0;
 return {heading,throttle};
}
/** Fictional visual wind buff/debuff; not real-world sailing physics. */
export function fleetBattleWindMultiplier(shipHeading,wind){
 need(num(shipHeading,-TAU,TAU)&&windValid(wind),'invalid_wind');
 return clamp(1+.22*wind.strength*Math.cos(shipHeading-wind.heading),.78,1.22);
}
function moveShips(s){
 for(const ship of s.ships){
  if(!active(ship)){ship.speed=0;continue;}
  const intent=motionIntent(ship,s),mod=fleetBattlePartModifiers(ship.parts),turnLimit=.23*mod.turnMultiplier,turn=clamp(arc(ship.heading,intent.heading),-turnLimit,turnLimit);
  ship.heading=norm(ship.heading+turn);
  const damageSlow=.45+.55*ship.hullMilli/MAX_HULL,supplySlow=ship.suppliesMilli===0?.65:1;
  const targetSpeed=3.7*intent.throttle*fleetBattleWindMultiplier(ship.heading,s.wind)*damageSlow*supplySlow*mod.moveMultiplier;
  ship.speed=clamp(ship.speed+(targetSpeed-ship.speed)*.3,0,MAX_SPEED);if(ship.speed<.002)ship.speed=0;
  const dx=Math.sin(ship.heading)*ship.speed*DT,dz=-Math.cos(ship.heading)*ship.speed*DT;
  ship.x=boundedArena(ship.x+dx,ship.radius);ship.z=boundedArena(ship.z+dz,ship.radius);
 }
}
function damage(s,ship,milli,source){
 if(!active(ship)||milli<=0)return;
 ship.hullMilli=Math.max(0,ship.hullMilli-milli);
 if(ship.hullMilli===0){ship.speed=0;ship.cooldown=0;ship.order={type:'hold'};record(s,'sunk',{shipId:ship.id,source});}
}
function separateCollisions(s,previous){
 const live=s.ships.filter(active),contact=new Map();
 // Up to 20 round-robin projection iterations; a failed packed geometry
 // step rolls back to last valid positions rather than leaving overlaps.
 for(let pass=0;pass<20;pass++){
  let changed=false;
  for(let i=0;i<live.length;i++)for(let j=i+1;j<live.length;j++){
   const a=live[i],b=live[j];let dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz),min=a.radius+b.radius;
   if(d>=min-1e-8)continue;
   changed=true;const key=pairId(a,b);
   if(!contact.has(key))contact.set(key,{a,b,impact:a.speed+b.speed});
   if(d<1e-10){dx=1;dz=0;d=1;}else{dx/=d;dz/=d;d=Math.hypot(b.x-a.x,b.z-a.z);}
   const push=(min-d+1e-5)*.5;
   a.x=boundedArena(a.x-dx*push,a.radius);a.z=boundedArena(a.z-dz*push,a.radius);
   b.x=boundedArena(b.x+dx*push,b.radius);b.z=boundedArena(b.z+dz*push,b.radius);
  }
  if(!changed)break;
 }
 if(!noOverlap(live,1e-6)){
  for(const ship of live){const p=previous.get(ship.id);ship.x=p.x;ship.z=p.z;ship.speed=0;}
  record(s,'collision_rollback');
 }
 for(const [key,{a,b,impact}] of contact){
  a.speed*=.35;b.speed*=.35;
  const tracked=s.collisionPairs.find(p=>p.pair===key);
  if(impact>.8&&(!tracked||s.tick-tracked.lastTick>=COLLISION_COOLDOWN)){
   if(tracked)tracked.lastTick=s.tick;else s.collisionPairs.push({pair:key,lastTick:s.tick});
   record(s,'collision',{shipA:a.id,shipB:b.id,damageMilli:1000,shipAHullLossMilli:active(a)?Math.min(1000,a.hullMilli):0,shipBHullLossMilli:active(b)?Math.min(1000,b.hullMilli):0});
   damage(s,a,1000,'collision');damage(s,b,1000,'collision');
  }
 }
 s.collisionPairs=s.collisionPairs.filter(p=>s.tick-p.lastTick<COLLISION_COOLDOWN);
}
function checkRetreat(s){
 for(const ship of s.ships.filter(x=>active(x)&&x.order.type==='retreat')){
  const gate=ship.team==='player'?HALF-ship.radius:-HALF+ship.radius;
  if(Math.abs(ship.z-gate)<=.15){ship.withdrawn=true;ship.speed=0;ship.cooldown=0;ship.order={type:'hold'};record(s,'withdrawn',{shipId:ship.id});}
 }
}
function rngNext(s){
 // Seeded fictional probability generator. Deterministic local replay only,
 // not a cryptographic or anti-cheat source.
 let x=s.rng>>>0;x^=x<<13;x^=x>>>17;x^=x<<5;s.rng=x>>>0;return s.rng;
}
function resolveActions(s){
 const live=s.ships.filter(active);
 for(const ship of live)if(ship.cooldown>0)ship.cooldown--;
 const attempts=[];
 // Every fictional action is decided on the same pre-action roster. Random
 // part-zone selection has no aim or real-world model; same seeded game RNG.
 for(const ship of live){
  if(ship.order.type!=='attack'||ship.cooldown!==0)continue;
  const target=live.find(x=>x.id===ship.order.target&&x.team!==ship.team);
  if(!target||distance(ship,target)>ACTION_ZONE)continue;
  ship.cooldown=COOLDOWN_TICKS;
  const hit=rngNext(s)%100<74;
  if(!hit){attempts.push({ship,target,hit:false});continue;}
  const roll=rngNext(s),zone=['hull','sail','steering'][(roll>>>8)%3],critical=(roll>>>16)%100<18;
  let rolledDamageMilli=7000+(roll%4)*1000+(critical&&zone==='hull'?2000:0);
  let rolledPartMilli=zone==='hull'?0:critical?24000:7000;
  if(target.order.type==='defend'){rolledDamageMilli=Math.floor(rolledDamageMilli*.55);rolledPartMilli=Math.floor(rolledPartMilli*.6);}
  attempts.push({ship,target,hit:true,zone,critical,rolledDamageMilli,rolledPartMilli});
 }
 // Allocate actual loss deterministically from a per-target pre-action budget.
 // Overkill is explicitly zero/partial instead of displaying fabricated damage.
 // Then commit the aggregated hull and each part exactly once for that target.
 const budgets=new Map();
 for(const a of attempts){
  if(!a.hit){record(s,'action_miss',{shipId:a.ship.id,targetId:a.target.id});continue;}
  let b=budgets.get(a.target.id);
  if(!b){b={target:a.target,hull:a.target.hullMilli,parts:copy(a.target.parts)};budgets.set(a.target.id,b);}
  const hullLossMilli=Math.min(b.hull,a.rolledDamageMilli);b.hull-=hullLossMilli;
  const key=a.zone==='sail'?'sailMilli':a.zone==='steering'?'steeringMilli':null;
  const partLossMilli=key&&hullLossMilli>0?Math.min(b.parts[key],a.rolledPartMilli):0;
  if(key)b.parts[key]-=partLossMilli;
  record(s,'action_hit',{shipId:a.ship.id,targetId:a.target.id,damageMilli:hullLossMilli,hullLossMilli,rolledDamageMilli:a.rolledDamageMilli,zone:a.zone,critical:a.critical,partLossMilli,partRemainingMilli:key?b.parts[key]:null});
 }
 for(const b of budgets.values()){
  const ship=b.target,old=ship.parts;ship.parts=b.parts;
  for(const [zone,key] of [['sail','sailMilli'],['steering','steeringMilli']])if(old[key]>0&&ship.parts[key]===0)record(s,'part_destroyed',{shipId:ship.id,zone,conditionMilli:0});
  damage(s,ship,ship.hullMilli-b.hull,'abstract_action');
 }
}
function outcomeFor(s){
 const p=s.ships.filter(x=>x.team==='player'),e=s.ships.filter(x=>x.team==='enemy'),pa=p.some(active),ea=e.some(active);
 if(!pa&&!ea)return 'draw';
 if(!ea)return 'victory';
 if(!pa)return p.some(x=>x.withdrawn&&x.hullMilli>0)?'retreat':'defeat';
 if(s.tick>=s.maxTicks)return 'timeout';
 return null;
}
function resultFor(s,outcome){
 return {battleId:s.battleId,outcome,endedTick:s.tick,playerFleet:s.ships.filter(x=>x.team==='player').sort((a,b)=>a.slot-b.slot).map(x=>({id:x.id,initialHullMilli:x.initialHullMilli,hullMilli:x.hullMilli,initialSuppliesMilli:x.initialSuppliesMilli,suppliesMilli:x.suppliesMilli,status:x.hullMilli===0?'sunk':x.withdrawn?'withdrawn':'survived',initialParts:copy(x.initialParts),parts:copy(x.parts)})),enemySummary:{sunk:s.ships.filter(x=>x.team==='enemy'&&x.hullMilli===0).length,withdrawn:s.ships.filter(x=>x.team==='enemy'&&x.withdrawn).length,active:s.ships.filter(x=>x.team==='enemy'&&active(x)).length}};
}
function stepOne(s){
 s.tick++;const roster=s.ships.filter(active),previous=new Map(roster.map(x=>[x.id,{x:x.x,z:x.z}]));
 // Same bounded game resource charge for every active fixed tick, regardless
 // of manual/quick resolution, no negative or consumption while withdrawn/sunk.
 for(const ship of roster)ship.suppliesMilli=Math.max(0,ship.suppliesMilli-BATTLE_SUPPLY_COST_MILLI_PER_TICK);
 if(s.resolutionMode==='quick-npc'||s.auto)chooseAutoOrders(s,'player');chooseAutoOrders(s,'enemy');moveShips(s);separateCollisions(s,previous);checkRetreat(s);resolveActions(s);
 for(const ship of s.ships){ship.x=round(ship.x);ship.z=round(ship.z);ship.speed=round(ship.speed);}
 // Round only visual positions to deterministic precision. A last-valid
 // guard prevents even tiny rounding-induced overlap accumulation.
 if(!noOverlap(s.ships,2e-6)){for(const ship of s.ships.filter(active)){const p=previous.get(ship.id);ship.x=p.x;ship.z=p.z;ship.speed=0;}}
 s.selected=s.selected.filter(idValue=>s.ships.some(x=>x.id===idValue&&active(x)));
 if(!s.selected.length){const next=s.ships.find(x=>x.team==='player'&&active(x));if(next)s.selected=[next.id];}
 const outcome=outcomeFor(s);
 if(outcome){s.phase='ended';s.result=resultFor(s,outcome);record(s,'battle_ended',{outcome});}
}
export function stepFleetBattle(state,ticks=1){
 need(int(ticks,1,BATTLE_LIMITS.maxStepTicks),'invalid_step_ticks');
 const s=restoreFleetBattleState(state);if(s.phase==='ended')return s;
 for(let i=0;i<ticks&&s.phase==='running';i++)stepOne(s);
 return s;
}
/** Renderer/UI adapter. No three.js or browser dependence. */
export function getFleetBattleView(state){
 const s=restoreFleetBattleState(state);
 return {battleId:s.battleId,phase:s.phase,encounterKind:s.encounterKind,resolutionMode:s.resolutionMode,auto:s.auto,tick:s.tick,elapsedMs:s.tick*BATTLE_TICK_MS,maxTicks:s.maxTicks,formation:s.formation,wind:copy(s.wind),selected:[...s.selected],ships:s.ships.map(x=>({id:x.id,team:x.team,slot:x.slot,x:x.x,z:x.z,heading:x.heading,speed:x.speed,radius:x.radius,hull:visibleHull(x),supplies:x.suppliesMilli/1000,parts:copy(x.parts),modifiers:fleetBattlePartModifiers(x.parts),active:active(x),status:x.hullMilli===0?'sunk':x.withdrawn?'withdrawn':'active',order:x.order.type,target:x.order.target??null,cooldownTicks:x.cooldown,selected:s.selected.includes(x.id)})),events:copy(s.events),result:s.result?copy(s.result):null};
}
/** Atomic caller-side result merge candidate for exact milli-state voyage fleet.
 * Existing weather fields preserved; hull/supplies decreased by actual battle state. A
 * stale/mixed voyage state fails closed. Re-applying same final hull is safe.
 */
function mergeBattleResult(s,voyageFleet,partsById,requireAlreadyFinal=false,requireInitial=false){
 need(s.phase==='ended','battle_not_finished');
 need(Array.isArray(voyageFleet)&&voyageFleet.length===3&&new Set(voyageFleet.map(x=>x?.id)).size===3,'invalid_voyage_fleet');
 for(const ship of voyageFleet){const r=s.result.playerFleet.find(x=>x.id===ship.id);need(r&&int(ship.hullMilli,0,MAX_HULL)&&int(ship.suppliesMilli,0,MAX_SUPPLIES),'voyage_fleet_mismatch');}
 const initialPartsById=Object.fromEntries(s.result.playerFleet.map(r=>[r.id,copy(r.initialParts)])),finalPartsById=Object.fromEntries(s.result.playerFleet.map(r=>[r.id,copy(r.parts)]));
 if(partsById===undefined){need(Object.values(initialPartsById).every(p=>sameParts(p,intactParts())),'voyage_parts_required');partsById=initialPartsById;}
 need(own(partsById,voyageFleet.map(x=>x.id))&&voyageFleet.every(x=>validParts(partsById[x.id])),'invalid_voyage_parts');
 const initial=voyageFleet.every(ship=>{const r=s.result.playerFleet.find(x=>x.id===ship.id);return ship.hullMilli===r.initialHullMilli&&ship.suppliesMilli===r.initialSuppliesMilli&&sameParts(partsById[ship.id],r.initialParts);});
 const final=voyageFleet.every(ship=>{const r=s.result.playerFleet.find(x=>x.id===ship.id);return ship.hullMilli===r.hullMilli&&ship.suppliesMilli===r.suppliesMilli&&sameParts(partsById[ship.id],r.parts);});
 need(requireAlreadyFinal?final:requireInitial?initial:(initial||final),'stale_voyage_fleet');
 return {battleId:s.battleId,outcome:s.result.outcome,fleet:voyageFleet.map(ship=>{const r=s.result.playerFleet.find(x=>x.id===ship.id);return {...copy(ship),hullMilli:r.hullMilli,suppliesMilli:r.suppliesMilli};}),initialPartsById,partsById:finalPartsById,sunkIds:s.result.playerFleet.filter(x=>x.status==='sunk').map(x=>x.id),withdrawnIds:s.result.playerFleet.filter(x=>x.status==='withdrawn').map(x=>x.id)};
}

/** Quick NPC resolver uses the identical fixed-tick engine and existing state.
 * Bounded synchronous chunk, deterministic seed and hull retained; no auto win
 * or reset. Local PvP is deliberately unsupported; future server auth required.
 */
export function resolveQuickNpcBattle(state,options){
 need(own(options,['encounterKind','mode','tickBudget']),'invalid_quick_options');
 need(options.encounterKind==='npc','pvp_quick_server_authority_required');
 need(options.mode==='quick-npc'&&int(options.tickBudget,1,BATTLE_LIMITS.maxQuickTicks),'invalid_quick_options');
 let s=restoreFleetBattleState(state);need(s.encounterKind==='npc','pvp_quick_server_authority_required');
 if(s.resolutionMode==='manual'){
  need(s.phase==='running'&&s.tick===0&&s.commandSeq===0,'quick_mode_requires_unstarted_battle');
  s.resolutionMode='quick-npc';
 }else need(s.resolutionMode==='quick-npc','invalid_quick_mode');
 const initialTick=s.tick;let remaining=options.tickBudget;
 while(s.phase==='running'&&remaining>0){
  const chunk=Math.min(remaining,BATTLE_LIMITS.maxStepTicks);
  s=stepFleetBattle(s,chunk);remaining-=chunk;
 }
 return {state:s,mode:'quick-npc',resolved:s.phase==='ended',advancedTicks:s.tick-initialTick,elapsedBattleMs:s.tick*BATTLE_TICK_MS,result:s.result?copy(s.result):null};
}

const WORLD_DAY_MS=86400000,MAX_UTC=253402300799999;
/** Calculate total elapsed game/world cost from immutable trusted world clock.
 * The virtual duration uses exact integer CEILING so a quick result cannot
 * obtain a rounding discount. Use TOTAL terminal ticks once, never per-chunk
 * ceiling accumulation. No browser time is accepted in gameplay commands.
 */
export function computeFleetBattleTimeCost(state,clock){
 const s=restoreFleetBattleState(state);
 need(own(clock,['worldStartAtMs','worldEndAtMs','battleStartedAtMs','virtualDays'])&&int(clock.worldStartAtMs,0,MAX_UTC)&&int(clock.worldEndAtMs,clock.worldStartAtMs+1,MAX_UTC)&&int(clock.battleStartedAtMs,clock.worldStartAtMs,clock.worldEndAtMs)&&int(clock.virtualDays,1,36525),'invalid_battle_clock');
 const elapsedBattleMs=s.tick*BATTLE_TICK_MS,span=clock.worldEndAtMs-clock.worldStartAtMs;
 const dueAtMs=clock.battleStartedAtMs+elapsedBattleMs;
 // BigInt avoids loss of exactness in multiplication.
 const virtualSpan=BigInt(clock.virtualDays)*BigInt(WORLD_DAY_MS),duration=BigInt(elapsedBattleMs),denom=BigInt(span);
 const virtualElapsedMsBig=(duration*virtualSpan+denom-1n)/denom;
 need(virtualElapsedMsBig<=BigInt(Number.MAX_SAFE_INTEGER),'battle_clock_limit');
 return {elapsedBattleMs,virtualElapsedMs:Number(virtualElapsedMsBig),dueAtMs,withinWorldDeadline:dueAtMs<=clock.worldEndAtMs};
}
/** Legacy manual local merge only. Quick resolution ALWAYS uses explicit
 * settlement planning including world time and a battle receipt. */
export function applyFleetBattleResultToVoyage(state,voyageFleet,partsById){
 const s=restoreFleetBattleState(state);need(s.resolutionMode==='manual','quick_npc_timed_settlement_required');
 return mergeBattleResult(s,voyageFleet,partsById);
}
/**
 * Trusted outer reducer settlement plan. Return hull merge + time effect +
 * battleId receipt together. Caller MUST durably/atomically commit all three
 * or none. This pure local module is not a real server transaction.
 *
 * solo_frozen_clock: local voyage/world clock was frozen during encounter;
 * add scaled virtual elapsed time exactly once before publishing result.
 * persistent_utc: global real UTC continues; no virtual double advance, but
 * outcome not eligible until battleStart + identical fixed-tick duration.
 */
export function planFleetBattleSettlement(state,voyageFleet,context){
 const s=restoreFleetBattleState(state);need(s.phase==='ended','battle_not_finished');
 const contextKeys=['timeline','worldStartAtMs','worldEndAtMs','battleStartedAtMs','virtualDays','trustedNowMs','appliedBattleIds'];
 need((own(context,contextKeys)||own(context,[...contextKeys,'partsById']))&&['solo_frozen_clock','persistent_utc'].includes(context.timeline)&&int(context.trustedNowMs,context.battleStartedAtMs,MAX_UTC)&&Array.isArray(context.appliedBattleIds)&&context.appliedBattleIds.length<=4096&&context.appliedBattleIds.every(id)&&new Set(context.appliedBattleIds).size===context.appliedBattleIds.length,'invalid_battle_settlement_context');
 const cost=computeFleetBattleTimeCost(s,{worldStartAtMs:context.worldStartAtMs,worldEndAtMs:context.worldEndAtMs,battleStartedAtMs:context.battleStartedAtMs,virtualDays:context.virtualDays});
 const alreadyApplied=context.appliedBattleIds.includes(s.battleId);
 if(!alreadyApplied){
  need(cost.withinWorldDeadline&&context.trustedNowMs<=context.worldEndAtMs,'battle_world_deadline');
  if(context.timeline==='persistent_utc')need(context.trustedNowMs>=cost.dueAtMs,'battle_time_pending');
 }
 const merged=mergeBattleResult(s,voyageFleet,context.partsById,alreadyApplied,!alreadyApplied);
 return {...merged,encounterKind:s.encounterKind,resolutionMode:s.resolutionMode,settlementKey:s.battleId,alreadyApplied,time:{...cost,timeline:context.timeline,advanceVirtualMs:!alreadyApplied&&context.timeline==='solo_frozen_clock'?cost.virtualElapsedMs:0}};
}
