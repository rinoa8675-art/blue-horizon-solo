'use strict';
// Candidate public bridge v1 contract (not deployed when this example was authored).
// This game performs no direct HTTP calls and never receives a site session or token.
window.createFableMeldBridge=function(onChange){
 const platformOrigin='https://fablemeld.com', waitMs=15000;
 let phase='local', nonce=null, port=null, seq=0, pending=null, handshakeTimer=null;
 function change(next){phase=next;onChange(phase)}
 function clearHandshake(){if(handshakeTimer!==null){clearTimeout(handshakeTimer);handshakeTimer=null}}
 function reset(next='local'){
  clearHandshake();
  if(pending){const p=pending;pending=null;clearTimeout(p.timer);p.reject(new Error('cloud_request_failed'))}
  if(port){port.onmessage=null;port.close();port=null}
  nonce=null;seq=0;change(next);
 }
 function fromPlatform(event){return window.parent!==window&&event.source===window.parent&&event.origin===platformOrigin}
 function accept(event){
  if(!fromPlatform(event))return;
  const d=event.data;
  if(!d||typeof d!=='object'||typeof d.nonce!=='string'||d.nonce.length<1||d.nonce.length>256)return;
  if(d.type==='fablemeld:hello'){
   reset('connecting');nonce=d.nonce;
   try{window.parent.postMessage({type:'fablemeld:ack',nonce},platformOrigin)}
   catch{reset('failed');return}
   handshakeTimer=setTimeout(()=>reset('failed'),waitMs);
  }else if(d.type==='fablemeld:connected'&&phase==='connecting'&&d.nonce===nonce){
   if(!event.ports||event.ports.length!==1||typeof event.ports[0].postMessage!=='function'){reset('failed');return}
   clearHandshake();port=event.ports[0];
   port.onmessage=handleResult;
   port.start?.();change('connected');
  }
 }
 function handleResult(event){
  const d=event.data;
  if(!pending||!d||d.type!=='fablemeld:result'||d.seq!==pending.seq||typeof d.ok!=='boolean')return;
  const p=pending;pending=null;clearTimeout(p.timer);
  change('connected');
  if(d.ok)p.resolve(d.result);else{p.reject(new Error('cloud_request_failed'));reset('failed')}
 }
 window.addEventListener('message',accept);
 function send(op,payload){
  if(phase!=='connected'||!port||pending||!['save','load','score','rank'].includes(op))return Promise.reject(new Error('cloud_request_failed'));
  const request={type:'fablemeld:request',nonce,seq:++seq,op,payload};
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reset('failed'),waitMs);
   pending={seq:request.seq,resolve,reject,timer};
   change('pending');
   try{window.parent.postMessage(request,platformOrigin)}catch{reset('failed')}
  });
 }
 return {state:()=>phase,send};
};
