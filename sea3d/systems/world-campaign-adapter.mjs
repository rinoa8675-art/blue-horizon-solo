/** Server-owned candidate campaign. Does not touch single-player state or storage. */
export function createWorldCampaignAdapter({bridge,onChange=()=>{}}){
 let worldId='',snapshot=null,quote=null,connected=false,busy=false,generation=0,room=null;
 const validWorldId=id=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id);
 const state=()=>({connected,busy,worldId,snapshot:structuredClone(snapshot),quote:structuredClone(quote)});
 const notify=()=>onChange(state());
 function connection(ready,nextRoom=null){if(ready&&Number.isInteger(nextRoom)&&nextRoom>=1&&nextRoom<=8){if(room!==null&&room!==nextRoom)worldId='';room=nextRoom;}connected=!!ready;generation++;snapshot=null;quote=null;notify();}
 function setWorld(id){if(busy)throw Error('world_busy');const candidate=typeof id==='string'?id.trim().toLowerCase():'';if(!validWorldId(candidate))throw Error('world_id_invalid');worldId=candidate;snapshot=null;quote=null;notify();}
 async function call(op,payload,{snapshotResult=true}={}){
  if(!connected||!bridge.ready)throw Error('world_not_ready');if(busy)throw Error('world_busy');busy=true;const epoch=generation;notify();
  try{const result=await bridge.request(op,payload);if(epoch!==generation||!connected)throw Error('world_connection_changed');
   if(snapshotResult){if(!result||result.worldId!==worldId||!Number.isSafeInteger(result.nextSeq)||!result.economy&&result.state==='running')throw Error('world_snapshot_invalid');snapshot=structuredClone(result);}return result;
  }catch(error){snapshot=null;quote=null;throw error;}finally{busy=false;notify();}
 }
 const needSnapshot=()=>{if(!snapshot||snapshot.worldId!==worldId||!Number.isSafeInteger(snapshot.nextSeq))throw Error('world_refresh_required');return snapshot;};
 const qtyOK=q=>Number.isSafeInteger(q)&&q>0&&q<=20;
 return {state,connection,setWorld,
  async discover(){const result=await call('discover',{}, {snapshotResult:false});if(result?.available===true){worldId='';snapshot=null;quote=null;notify();}else if(result?.available===false&&validWorldId(result.worldId)){setWorld(result.worldId);if(result.joined===true)await this.refresh();}else throw Error('world_discover_invalid');return result;},
  async create({capacity,durationDays}){if(!Number.isInteger(capacity)||capacity<2||capacity>8||![7,30].includes(durationDays))throw Error('world_settings_invalid');const r=await call('create',{requestId:crypto.randomUUID(),capacity,durationDays},{snapshotResult:false});setWorld(r.worldId);return this.refresh();},
  async join(){if(!worldId)throw Error('world_id_invalid');const r=await call('join',{worldId});return r;},
  refresh(){if(!worldId)throw Error('world_id_invalid');quote=null;return call('status',{worldId});},
  vote(goal,durationDays){const s=needSnapshot();if(typeof goal!=='string'||!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(goal)||!s.goals?.some(g=>g.id===goal)||!s.availableDurationDays?.includes(durationDays))throw Error('vote_invalid');quote=null;return call('vote',{worldId,seq:s.nextSeq,goal,durationDays});},
  ready(){const s=needSnapshot();quote=null;return call('ready',{worldId,seq:s.nextSeq,ready:true});},
  travel(task,cargo={}){const s=needSnapshot();if(!Array.isArray(s.economy?.routes)||!s.economy.routes.some(r=>r.task===task))throw Error('route_not_available');if(!cargo||typeof cargo!=='object'||Array.isArray(cargo)||Object.values(cargo).some(q=>!qtyOK(q)))throw Error('cargo_invalid');quote=null;return call('travel',{worldId,seq:s.nextSeq,task,cargo});},
  cancelTravel(){const s=needSnapshot();if(!s.economy?.transit)throw Error('not_travelling');quote=null;return call('cancelTravel',{worldId,seq:s.nextSeq});},
  async getQuote(item,qty,side){needSnapshot();quote=null;notify();if(typeof item!=='string'||!item||!qtyOK(qty)||!['buy','sell'].includes(side))throw Error('quote_invalid');const r=await call('economyQuote',{worldId,item,qty,side});const q=r.economyQuote;if(!q||q.item!==item||q.qty!==qty||q.side!==side||q.location!==r.economy?.location||!Number.isSafeInteger(q.expectedPrice)||q.expectedPrice<1||!Number.isSafeInteger(q.expectedRevision)||q.expectedRevision<1||!Number.isSafeInteger(q.total)||q.total<1){snapshot=null;notify();throw Error('quote_invalid');}quote={...q,worldId,item,qty,side};notify();return structuredClone(quote);},
  battleStatus(){if(!worldId)throw Error('world_id_invalid');quote=null;return call('battleStatus',{worldId});},
  battleOpen(kind){const s=needSnapshot();if(s.state!=='running'||!['pvp','coop'].includes(kind))throw Error('battle_mode_invalid');quote=null;return call('battleOpen',{worldId,seq:s.nextSeq,kind});},
  battleReady(ready){const s=needSnapshot(),b=s.battle;if(!b||b.state!=='proposed'||typeof ready!=='boolean')throw Error('battle_not_proposed');quote=null;return call('battleReady',{worldId,seq:s.nextSeq,battleId:b.battleId,ready});},
  battleAct(action,target=null){const s=needSnapshot(),b=s.battle,a=b?.arena;if(b?.state!=='running'||!a||!Number.isSafeInteger(a.nextSeq)||!Number.isSafeInteger(a.revision)||!((action==='guard'&&target===null)||(action==='strike'&&(target==='shared-npc'||validWorldId(target)))))throw Error('battle_action_invalid');quote=null;return call('battleAct',{worldId,seq:s.nextSeq,battleId:b.battleId,battleSeq:a.nextSeq,expectedRevision:a.revision,action,target});},
  trade(){const s=needSnapshot(),q=quote;if(!q||q.worldId!==worldId)throw Error('quote_required');quote=null;return call('economy',{worldId,seq:s.nextSeq,action:q.side==='buy'?'market.buy':'market.sell',args:{item:q.item,qty:q.qty,expectedPrice:q.expectedPrice,expectedRevision:q.expectedRevision}});}
 };
}
