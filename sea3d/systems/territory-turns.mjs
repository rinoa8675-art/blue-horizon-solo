/**
 * Blue Horizon territory competition — local fictional strategy game rules.
 * Abstract public support, administration, diplomacy and resource points only.
 * Pure deterministic resolver; never changes world/economy entities itself.
 * Local closure is NOT server authority, anti-cheat, or secure secret storage.
 */
const SIDES=Object.freeze(['challenger','incumbent']);
const ID=/^[A-Za-z0-9_-]{1,64}$/;
const SAFE_VERSION=/^[A-Za-z0-9_.:-]{1,80}$/;
const int=(n,min,max,label)=>{if(!Number.isSafeInteger(n)||n<min||n>max)throw new RangeError(label+' outside '+min+'..'+max);return n;};
const id=(x,label)=>{if(typeof x!=='string'||!ID.test(x))throw new TypeError('invalid '+label);return x;};
const version=x=>{if(typeof x!=='string'||!SAFE_VERSION.test(x))throw new TypeError('invalid ownership version');return x;};
const exact=(v,keys,label)=>{if(!v||typeof v!=='object'||Array.isArray(v)||![Object.prototype,null].includes(Object.getPrototypeOf(v))||Object.keys(v).some(k=>!keys.includes(k)))throw new TypeError('invalid '+label);return v;};
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const deepFreeze=o=>{if(o&&typeof o==='object'&&!Object.isFrozen(o)){for(const v of Object.values(o))deepFreeze(v);Object.freeze(o)}return o};
export const TERRITORY_RULES=deepFreeze({version:1,maxRounds:12,minRounds:2,controlThreshold:36,drawMargin:4,
 pointMax:100,resourceMax:9999,timeoutOrder:'rest',
 notice:'Fictional turn-based local game simulation; persistent multiplayer ownership requires server-authoritative integration.'});
export const TERRITORY_ORDERS=deepFreeze({
 defend:{cost:2,label:'Stabilize / 방어',pressure:4,trust:1,support:1,readiness:4,regen:0},
 negotiate:{cost:3,label:'Negotiate / 협상',pressure:5,trust:4,support:2,readiness:0,regen:0},
 support:{cost:5,label:'Community support / 지원',pressure:6,trust:2,support:5,readiness:0,regen:0},
 petition:{cost:3,label:'Civic petition / 외교 요청',pressure:8,trust:1,support:0,readiness:-1,regen:0},
 rest:{cost:0,label:'Rest / 정비',pressure:1,trust:0,support:0,readiness:4,regen:1},
 withdraw:{cost:0,label:'Withdraw / 후퇴',pressure:0,trust:0,support:0,readiness:0,regen:0}
});
function side(v){
 exact(v,['factionId','resources','support','trust','readiness'],'side');
 return {factionId:id(v.factionId,'factionId'),resources:int(v.resources,0,TERRITORY_RULES.resourceMax,'resources'),
 support:int(v.support,0,100,'support'),trust:int(v.trust,0,100,'trust'),readiness:int(v.readiness,0,100,'readiness')};
}
function copySides(s){
 exact(s,SIDES,'sides');
 return {challenger:side(s.challenger),incumbent:side(s.incumbent)};
}
function stateCore(s){
 exact(s,['schema','contestId','territoryId','ownerAtStart','ownershipVersion','seed','round','maxRounds','control','sides','status','outcome','history'],'territory state');
 if(s.schema!==1)throw new TypeError('unsupported state schema');
 const sides=copySides(s.sides);
 if(sides.challenger.factionId===sides.incumbent.factionId)throw new TypeError('distinct factions required');
 if(s.ownerAtStart!==sides.incumbent.factionId)throw new Error('incumbent must match original owner');
 const maxRounds=int(s.maxRounds,1,TERRITORY_RULES.maxRounds,'maxRounds'),round=int(s.round,1,maxRounds,'round');
 const status=s.status;if(!['active','finished'].includes(status))throw new TypeError('invalid status');
 if(!Array.isArray(s.history)||s.history.length!==(status==='active'?round-1:round))throw new Error('invalid round history length');
 for(let j=0;j<s.history.length;j++){const r=s.history[j];if(!r||r.round!==j+1||!Number.isSafeInteger(r.controlBefore)||Math.abs(r.controlBefore)>100||!Number.isSafeInteger(r.controlAfter)||Math.abs(r.controlAfter)>100||r.controlBefore!==(j===0?0:s.history[j-1].controlAfter))throw new Error('invalid history chain');}
 if(s.control!==(s.history.length?s.history.at(-1).controlAfter:0))throw new Error('control differs from history');
 if(status==='active'&&s.outcome!==null)throw new Error('active contest must not have outcome');
 if(status==='finished'&&(!s.outcome||!['challenger','incumbent','draw'].includes(s.outcome.winner)||!['withdrawal','both_withdrew','threshold','round_limit'].includes(s.outcome.reason)))throw new Error('invalid outcome');
 return {schema:1,contestId:id(s.contestId,'contestId'),territoryId:id(s.territoryId,'territoryId'),
 ownerAtStart:id(s.ownerAtStart,'ownerAtStart'),ownershipVersion:version(s.ownershipVersion),seed:int(s.seed,0,0xffffffff,'seed'),
 round,maxRounds,control:int(s.control,-100,100,'control'),sides,status,outcome:s.outcome===null?null:{winner:s.outcome.winner,reason:s.outcome.reason},history:JSON.parse(JSON.stringify(s.history))};
}
/** Initial ownership is supplied by world layer, never overwritten here. */
export function createTerritoryContest({contestId,territoryId,ownershipVersion,seed,challenger,incumbent,maxRounds=8}){
 return deepFreeze(stateCore({schema:1,contestId,territoryId,ownerAtStart:incumbent?.factionId,ownershipVersion,seed,
   round:1,maxRounds,control:0,sides:{challenger,incumbent},status:'active',outcome:null,history:[]}));
}
export function availableOrders(state,which){
 const s=stateCore(state);if(!SIDES.includes(which))throw new TypeError('unknown side');
 if(s.status!=='active')return [];
 return Object.keys(TERRITORY_ORDERS).map(order=>({order,cost:TERRITORY_ORDERS[order].cost,available:s.sides[which].resources>=TERRITORY_ORDERS[order].cost}));
}
function normalizedOrder(input,resources){
 exact(input,['order'],'order');
 const order=input.order;if(typeof order!=='string'||!Object.hasOwn(TERRITORY_ORDERS,order))throw new TypeError('unknown order');
 if(TERRITORY_ORDERS[order].cost>resources)throw new RangeError('insufficient resources');
 return {order};
}
function mix(seed,label){
 // Explicit unsigned deterministic game PRNG, not cryptographic.
 let h=seed>>>0;
 for(let j=0;j<label.length;j++){h=Math.imul(h^label.charCodeAt(j),0x01000193)>>>0;}
 h^=h>>>16;h=Math.imul(h,0x7feb352d);h^=h>>>15;h=Math.imul(h,0x846ca68b);h^=h>>>16;
 return h>>>0;
}
function roll(s,which){return (mix(s.seed,s.contestId+'|'+s.round+'|'+which)%5)-2;}
function resolveOne(old,order,ownRoll){
 const spec=TERRITORY_ORDERS[order];const spend=spec.cost;
 const next={...old,resources:clamp(old.resources-spend+spec.regen,0,TERRITORY_RULES.resourceMax),
 support:clamp(old.support+spec.support,0,100),trust:clamp(old.trust+spec.trust,0,100),
 readiness:clamp(old.readiness+spec.readiness-(order==='rest'||order==='withdraw'?0:1),0,100)};
 // Score derived from previous-round values, not opponent's order or mutated state.
 const leverage=spec.pressure+Math.floor(old.support/20)+Math.floor(old.trust/25)+Math.floor(old.readiness/25)+ownRoll;
 return {next,spend,leverage};
}
function end(s,control,orders){
 const cx=orders.challenger.order==='withdraw',ix=orders.incumbent.order==='withdraw';
 if(cx&&ix)return {winner:'draw',reason:'both_withdrew'};
 if(cx)return {winner:'incumbent',reason:'withdrawal'};
 if(ix)return {winner:'challenger',reason:'withdrawal'};
 if(s.round>=TERRITORY_RULES.minRounds&&Math.abs(control)>=TERRITORY_RULES.controlThreshold)
  return {winner:control>0?'challenger':'incumbent',reason:'threshold'};
 if(s.round===s.maxRounds)return {winner:Math.abs(control)<TERRITORY_RULES.drawMargin?'draw':control>0?'challenger':'incumbent',reason:'round_limit'};
 return null;
}
/** Pure simultaneous resolution: both decisions and budgets validated before either applies. */
export function resolveTerritoryRound(state,orders,{timedOut=[]}={}){
 const s=stateCore(state);if(s.status!=='active')throw new Error('contest already finished');
 exact(orders,SIDES,'orders');
 if(!Array.isArray(timedOut)||new Set(timedOut).size!==timedOut.length||timedOut.some(x=>!SIDES.includes(x)))throw new TypeError('invalid timeout side list');
 const chosen={challenger:normalizedOrder(orders.challenger,s.sides.challenger.resources),
   incumbent:normalizedOrder(orders.incumbent,s.sides.incumbent.resources)};
 if(timedOut.some(x=>chosen[x].order!==TERRITORY_RULES.timeoutOrder))throw new Error('timeout must use fallback order');
 const a=resolveOne(s.sides.challenger,chosen.challenger.order,roll(s,'challenger'));
 const b=resolveOne(s.sides.incumbent,chosen.incumbent.order,roll(s,'incumbent'));
 const withdrew=chosen.challenger.order==='withdraw'||chosen.incumbent.order==='withdraw';
 const control=withdrew?s.control:clamp(s.control+a.leverage-b.leverage,-100,100);
 const outcome=end(s,control,chosen);
 // No unnecessary resource spend upon any withdrawal, preserving unchanged sides.
 const sides=withdrew?s.sides:{challenger:a.next,incumbent:b.next};
 const item={round:s.round,orders:{challenger:chosen.challenger.order,incumbent:chosen.incumbent.order},
   timedOut:SIDES.filter(x=>timedOut.includes(x)),spent:{challenger:withdrew?0:a.spend,incumbent:withdrew?0:b.spend},
   leverage:{challenger:withdrew?0:a.leverage,incumbent:withdrew?0:b.leverage},controlBefore:s.control,controlAfter:control};
 return deepFreeze({...s,control,sides,status:outcome?'finished':'active',round:outcome?s.round:s.round+1,outcome,history:[...s.history,item]});
}
/**
 * Local round input collector locks one immutable snapshot and one choice per side.
 * Does not expose submitted choices until resolved. Tick values are logical integer
 * milliseconds supplied by trusted caller; server must own time and identity in multiplayer.
 */
export function createRoundCollector(state,{openedAt=0,deadlineAt=30000}={}){
 const st=stateCore(state);if(st.status!=='active')throw new Error('contest already finished');
 // JSON clone avoids freezing/mutating any caller-owned snapshot history.
 const snapshot=deepFreeze(JSON.parse(JSON.stringify(st)));
 int(openedAt,0,Number.MAX_SAFE_INTEGER,'openedAt');int(deadlineAt,1,Number.MAX_SAFE_INTEGER,'deadlineAt');
 if(deadlineAt<=openedAt)throw new RangeError('deadline must follow opening');
 const locked=new Map();let last=openedAt,resolved=null;
 const tick=t=>{int(t,openedAt,Number.MAX_SAFE_INTEGER,'tick');if(t<last)throw new RangeError('time cannot go backward');last=t;};
 const status=()=>deepFreeze({round:snapshot.round,deadlineAt,submitted:SIDES.filter(x=>locked.has(x)),
  ready:locked.size===2,resolved:!!resolved});
 return Object.freeze({
 status,
 submit(which,input,at){
  if(resolved)throw new Error('round resolved');
  if(!SIDES.includes(which))throw new TypeError('unknown side');
  if(!Number.isSafeInteger(at)||at<last||at>=deadlineAt)throw new RangeError('outside submission window');
  const order=normalizedOrder(input,snapshot.sides[which].resources);
  if(locked.has(which))throw new Error('side already submitted');
  tick(at);locked.set(which,order);return status();
 },
 resolve(at){
  tick(at);
  if(resolved)return resolved;
  if(locked.size<2&&at<deadlineAt)return null;
  const missing=SIDES.filter(x=>!locked.has(x)),orders={};
  for(const which of SIDES)orders[which]=locked.get(which)||{order:TERRITORY_RULES.timeoutOrder};
  resolved=resolveTerritoryRound(snapshot,orders,{timedOut:missing});return resolved;
 }
 });
}
/**
 * Returns a portable completion record, not a world write.
 * Distinct resultId for each globally unique contestId; server must enforce uniqueness.
 * Caller must retain the trusted final snapshot and validate ownership CAS/idempotency.
 */
export function createTerritoryResult(state){
 const s=stateCore(state);if(s.status!=='finished')throw new Error('contest not finished');
 const nextOwner=s.outcome.winner==='challenger'?s.sides.challenger.factionId:s.ownerAtStart;
 return deepFreeze({schema:1,kind:'territory_contest_result',resultId:'territory:'+s.contestId,contestId:s.contestId,
 territoryId:s.territoryId,expectedOwner:s.ownerAtStart,expectedOwnershipVersion:s.ownershipVersion,
 nextOwner,ownerChanged:nextOwner!==s.ownerAtStart,winner:s.outcome.winner,reason:s.outcome.reason,
 rounds:s.round,control:s.control,remainingResources:{challenger:s.sides.challenger.resources,incumbent:s.sides.incumbent.resources}});
}
/** Validate a trusted engine result against world version & used IDs. Pure planning only.
 * A local object can be forged: production server must generate its own result/ledger.
 */
export function planTerritoryResultApplication(result,{territoryId,ownerId,ownershipVersion,appliedResultIds=[]}){
 exact(result,['schema','kind','resultId','contestId','territoryId','expectedOwner','expectedOwnershipVersion','nextOwner','ownerChanged','winner','reason','rounds','control','remainingResources'],'result');
 if(result.schema!==1||result.kind!=='territory_contest_result'||result.resultId!=='territory:'+id(result.contestId,'contestId'))throw new TypeError('invalid result');
 if(!Array.isArray(appliedResultIds)&&!(appliedResultIds instanceof Set))throw new TypeError('invalid ledger');
 const used=appliedResultIds instanceof Set?appliedResultIds.has(result.resultId):appliedResultIds.includes(result.resultId);
 id(territoryId,'territoryId');id(ownerId,'ownerId');version(ownershipVersion);
 id(result.territoryId,'territoryId');id(result.expectedOwner,'expectedOwner');id(result.nextOwner,'nextOwner');version(result.expectedOwnershipVersion);
 int(result.rounds,1,TERRITORY_RULES.maxRounds,'result rounds');int(result.control,-100,100,'result control');exact(result.remainingResources,SIDES,'remainingResources');for(const x of SIDES)int(result.remainingResources[x],0,TERRITORY_RULES.resourceMax,'remainingResources');
 if(!['challenger','incumbent','draw'].includes(result.winner)||!['withdrawal','both_withdrew','threshold','round_limit'].includes(result.reason)
  ||typeof result.ownerChanged!=='boolean'||result.ownerChanged!==(result.expectedOwner!==result.nextOwner)
  ||result.ownerChanged!==(result.winner==='challenger'))throw new TypeError('inconsistent result');
 if(territoryId!==result.territoryId)return {status:'wrong_territory',resultId:result.resultId};
 if(used)return {status:'already_applied',resultId:result.resultId};
 if(ownerId!==result.expectedOwner||ownershipVersion!==result.expectedOwnershipVersion)
  return {status:'ownership_conflict',resultId:result.resultId};
 return deepFreeze({status:'ready',resultId:result.resultId,territoryId,expectedOwner:ownerId,
 expectedOwnershipVersion:ownershipVersion,nextOwner:result.nextOwner,ownerChanged:result.ownerChanged,
 requiresAtomicLedgerAndVersion:true});
}
const ESTATE_ROLES=deepFreeze([
 {role:'steward',label:'저택 관리인',actions:['view_local_overview','manage_estate_budget']},
 {role:'harbor_clerk',label:'항구 서기',actions:['view_port_records','request_port_services']},
 {role:'community_delegate',label:'지역 대표',actions:['view_community_status','review_local_support']},
 {role:'trade_liaison',label:'교역 연락관',actions:['view_market_overview','review_trade_requests']}
]);
/** Declarative menu context. Not a privilege grant or economy mutation. */
export function territoryEstateContext({territoryId,ownerId,viewerFactionId,ownershipVersion}){
 id(territoryId,'territoryId');id(ownerId,'ownerId');id(viewerFactionId,'viewerFactionId');version(ownershipVersion);
 const owns=ownerId===viewerFactionId;
 return deepFreeze({territoryId,ownerId,ownershipVersion,mode:owns?'owner_estate':'visitor',canRequestOwnerMenus:owns,
 npcs:owns?ESTATE_ROLES.map(x=>({...x,actions:[...x.actions]})):[{role:'community_delegate',label:'지역 대표',actions:['view_community_status']}],
 notice:'Menu context only; world layer must recheck current owner and user authorization for every action.'});
}

