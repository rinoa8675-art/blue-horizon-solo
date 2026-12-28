/** Official FableMeld child bridge adapter: never requests network/storage/tokens itself. */
import {SoloSaveError,encodeSoloCheckpoint,decodeSoloCheckpoint,BRIDGE_SAVE_LIMIT} from './solo-checkpoint.mjs';
const copy=structuredClone,need=(ok,code)=>{if(!ok)throw new SoloSaveError(code);};
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x),rev=x=>Number.isSafeInteger(x)&&x>=0;
const same=(a,b)=>a?.updatedAt===b?.updatedAt&&a?.revision===b?.revision&&JSON.stringify(a?.data)===JSON.stringify(b?.data);
/** Existing official createFableMeldBridge result: state() + send(op,payload).
 * CAS off by default; turn on only after platform explicitly supports revision.
 * V1 fallback preflight+readback is not atomic across tabs.
 */
export function createSoloCloudSave({bridge,context,otherContext=null,casEnabled=false,onStatus=()=>{},minSaveIntervalMs=5000,clock=Date.now}){
 need(bridge&&typeof bridge.state==='function'&&typeof bridge.send==='function'&&typeof casEnabled==='boolean'&&Number.isSafeInteger(minSaveIntervalMs)&&minSaveIntervalMs>=5000,'invalid_cloud_adapter');
 let status='idle',baseline=null,loadedCheckpoint=null,accepted=false,busy=false,lastWrite=-Infinity;
 const view=()=>({status,accepted,loaded:baseline!==null,hasSave:baseline?.data!==null&&baseline!==null,busy,atomicCAS:casEnabled,updatedAt:baseline?.updatedAt??null,revision:baseline?.revision??null});
 const mark=s=>{status=s;onStatus(view());};
 const requireConnection=()=>need(bridge.state()==='connected','cloud_not_connected');
 async function exclusive(fn){need(!busy,'cloud_busy');requireConnection();busy=true;try{return await fn();}finally{busy=false;onStatus(view());}}
 async function read(){requireConnection();const result=await bridge.send('load',{});need(plain(result)&&Object.hasOwn(result,'data')&&Object.hasOwn(result,'updatedAt')&&(result.updatedAt===null||typeof result.updatedAt==='string'||Number.isSafeInteger(result.updatedAt)),'cloud_load_receipt_invalid');if(casEnabled)need(rev(result.revision)&&(result.data===null||result.revision>0),'cloud_revision_unavailable');return {data:copy(result.data),updatedAt:result.updatedAt,...(casEnabled?{revision:result.revision}:{})};}
 const dual=!!otherContext,slot=context.mode==='extended'?'extended':'classic',contexts=slot==='extended'?{classic:otherContext,extended:context}:{classic:context,extended:otherContext};
 async function unpack(data){
  if(data===null)return {classic:null,extended:null};
  if(!dual)return {classic:await decodeSoloCheckpoint(data,context),extended:null};
  let entries;
  if(data.schema==='blue-horizon/solo')entries={classic:data,extended:null};
  else {need(plain(data)&&Object.keys(data).sort().join(',')==='classic,extended,schema,version'&&data.schema==='blue-horizon/campaign-saves'&&data.version===1,'campaign_bundle_invalid');entries={classic:data.classic,extended:data.extended};}
  const result={};for(const key of ['classic','extended'])result[key]=entries[key]===null?null:await decodeSoloCheckpoint(entries[key],contexts[key]);return result;
 }
 async function pack(checkpoint){if(!dual)return encodeSoloCheckpoint(checkpoint,context);const states=await unpack(baseline.data);states[slot]=checkpoint;const classic=states.classic===null?null:await encodeSoloCheckpoint(states.classic,contexts.classic,{forceCompression:true});const extended=states.extended===null?null:await encodeSoloCheckpoint(states.extended,contexts.extended,{forceCompression:true});const bundle={schema:'blue-horizon/campaign-saves',version:1,classic,extended};need(new TextEncoder().encode(JSON.stringify(bundle)).length<=BRIDGE_SAVE_LIMIT,'checkpoint_bridge_limit');return bundle;}

 async function load(){return exclusive(async()=>{accepted=false;baseline=null;loadedCheckpoint=null;mark('loading');try{const row=await read();const snapshot=(await unpack(row.data))[slot];baseline=row;loadedCheckpoint=snapshot;if(snapshot===null){accepted=true;mark('empty');return {kind:'empty',checkpoint:null,updatedAt:row.updatedAt};}mark('restore_required');return {kind:'saved',checkpoint:copy(snapshot),updatedAt:row.updatedAt};}catch(e){mark('load_failed');throw e;}});}
 // Call after application commits the restored state or explicitly confirms discarding an existing save.
 function acceptLoaded({mode}){need(!busy&&status==='restore_required'&&baseline&&loadedCheckpoint,'restore_not_pending');need(mode==='restored'||mode==='replace_after_user_confirmation','restore_acceptance_invalid');accepted=true;mark('ready');}
 async function save(checkpoint){return exclusive(async()=>{need(accepted&&baseline&&['empty','ready','saved'].includes(status),'load_or_restore_required');const now=clock();need(Number.isFinite(now)&&now-lastWrite>=minSaveIntervalMs,'cloud_save_throttled');const envelope=await pack(checkpoint);mark('checking');let sent=false;try{const fresh=await read();if(!same(baseline,fresh)){accepted=false;mark('conflict');throw new SoloSaveError('cloud_save_conflict');}mark('saving');sent=true;lastWrite=now;const receipt=await bridge.send('save',{data:envelope,...(casEnabled?{expectedRevision:baseline.revision}:{})});need(receipt?.saved===true&&Object.hasOwn(receipt,'updatedAt')&&(!casEnabled||rev(receipt.revision)&&receipt.revision===baseline.revision+1),'cloud_save_receipt_invalid');const after=await read();need(JSON.stringify(after.data)===JSON.stringify(envelope)&&after.updatedAt===receipt.updatedAt&&(!casEnabled||after.revision===receipt.revision),'cloud_save_readback_mismatch');await unpack(after.data);baseline=after;loadedCheckpoint=copy(checkpoint);mark('saved');return {saved:true,updatedAt:after.updatedAt,atomicCAS:casEnabled};}catch(e){accepted=false;if(status!=='conflict')mark(e?.code==='save_conflict'||e?.message==='save_conflict'?'conflict':sent?'write_uncertain':'load_failed');throw e;}});}
 return {load,acceptLoaded,save,status:view};
}
