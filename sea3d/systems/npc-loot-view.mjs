/** Local fictional NPC result selection. Authority is npc-loot reducer + actual battle settlement. */
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const add=(p,tag,cls,text)=>{const n=el(tag,cls,text);p.append(n);return n};
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const labels=Object.freeze({grain:'곡물',salt:'소금',spice:'향신료',timber:'목재',silk:'비단',wine:'포도주',iron:'철',cloth:'직물'});
export function mountNpcLootView(root,{quote,onCommit,onDone=()=>{}}){
 if(!(root instanceof HTMLElement)||!quote?.eligible||typeof onCommit!=='function'||typeof onDone!=='function')throw new TypeError('eligible loot quote required');
 if(!integer(quote.coins)||!integer(quote.freeCargo)||!integer(quote.ledgerRevision)||!Array.isArray(quote.goods)||quote.goods.some(g=>!integer(g.qty)||typeof g.item!=='string'))throw new TypeError('invalid quote');
 const q=structuredClone(quote),values=new Map(q.goods.map(g=>[g.item,0]));let coins=0,busy=false,disposed=false;
 const p=el('section','bhloot');p.setAttribute('role','dialog');p.setAttribute('aria-modal','true');p.setAttribute('aria-label','NPC 전투 획득물 선택');
 const h=add(p,'div','bhloot-head');add(h,'div','bhloot-kicker','BLUE HORIZON · NPC 전투 승리');add(h,'h2','','획득할 금화와 화물 선택');add(h,'p','','전투 피해 적용 완료 · 한 번만 선택 가능합니다.');
 const content=add(p,'div','bhloot-content'),wallet=add(content,'div','bhloot-wallet');
 add(wallet,'strong','','금화');add(wallet,'span','','획득 가능 '+q.coins);
 const inputs=new Map();const maxBtns=new Map();const rows=new Map();
 function makeAmount(parent,key,max,read,write){
  const ctl=add(parent,'div','bhloot-amount'),minus=add(ctl,'button','','−');
  minus.type='button';minus.dataset.lootMinus=key;minus.setAttribute('aria-label',key+' 줄이기');
  const input=add(ctl,'input','');input.type='number';input.inputMode='numeric';input.min='0';input.max=String(max);input.step='1';input.value='0';input.dataset.lootAmount=key;input.setAttribute('aria-label',key+' 수량');
  const plus=add(ctl,'button','','+');plus.type='button';plus.dataset.lootPlus=key;plus.setAttribute('aria-label',key+' 늘리기');
  const all=add(ctl,'button','bhloot-max','최대');all.type='button';all.dataset.lootMax=key;
  const set=n=>{if(busy||disposed)return;write(Math.max(0,Math.min(max,Number.isSafeInteger(n)?n:0)));update();};
  input.addEventListener('change',()=>set(Number(input.value)));minus.addEventListener('click',()=>set(read()-1));plus.addEventListener('click',()=>set(read()+1));all.addEventListener('click',()=>set(max));
  inputs.set(key,{input,minus,plus,read,max});maxBtns.set(key,all);
 }
 makeAmount(wallet,'coins',q.coins,()=>coins,n=>coins=n);
 const goodsHead=add(content,'div','bhloot-goods-head');add(goodsHead,'strong','','화물');const capacity=add(goodsHead,'span','','');
 const goods=add(content,'div','bhloot-goods');
 const total=()=>[...values.values()].reduce((n,x)=>n+x,0);
 for(const g of q.goods){
  const r=add(goods,'div','bhloot-row');rows.set(g.item,r);
  const a=add(r,'div','bhloot-item');add(a,'strong','',labels[g.item]||g.item);add(a,'small','','획득 가능 '+g.qty);
  makeAmount(r,g.item,g.qty,()=>values.get(g.item),n=>values.set(g.item,Math.min(n,q.freeCargo-(total()-values.get(g.item)))));
 }
 add(content,'p','bhloot-ship','선박 나포: 항복 판정 미지원 · 나포 대상 없음');
 const status=add(p,'p','bhloot-status','미선택 금화·화물은 이번 전투에서 포기됩니다.');status.setAttribute('role','status');
 const foot=add(p,'footer','bhloot-footer'),abandon=add(foot,'button','bhloot-alt','모두 포기'),claim=add(foot,'button','bhloot-primary','선택한 획득물 받기');
 abandon.type=claim.type='button';abandon.dataset.lootAction='abandon';claim.dataset.lootAction='claim';
 function update(){
  capacity.textContent='빈 적재 '+q.freeCargo+' · 선택 '+total();
  for(const [key,{input,minus,plus,read,max}] of inputs){const n=read(),limit=key==='coins'?max:Math.min(max,q.freeCargo-(total()-n));input.value=String(n);input.max=String(limit);input.disabled=busy;minus.disabled=busy||n===0;plus.disabled=busy||n>=limit;maxBtns.get(key).disabled=busy||n===limit;}
  claim.disabled=busy||coins===0&&total()===0;abandon.disabled=busy;
 }
 function selection(zero=false){
  return {battleId:q.battleId,coins:zero?0:coins,goods:zero?[]:q.goods.filter(g=>values.get(g.item)>0).map(g=>({item:g.item,qty:values.get(g.item)})),expectedLedgerRevision:q.ledgerRevision};
 }
 async function commit(zero){
  if(busy||disposed)return;
  if(!zero){for(const [key,{input,max}] of inputs){
   const n=Number(input.value);if(!integer(n)||n>max){status.textContent='유효한 정수 수량을 입력하세요.';return;}
   if(key==='coins')coins=n;else values.set(key,n);
  }}
  if(!zero&&total()>q.freeCargo){status.textContent='빈 적재량을 초과했습니다.';update();return;}
  busy=true;update();status.textContent='획득물 확인 중…';
  try{const receipt=await onCommit(selection(zero));
   if(disposed)return;destroy();onDone(receipt);
  }catch(e){if(!disposed){busy=false;update();status.textContent='선택 적용 실패: '+String(e?.code||'획득물 검증 오류');}}
 }
 abandon.addEventListener('click',()=>commit(true));claim.addEventListener('click',()=>commit(false));
 function destroy(){if(disposed)return;disposed=true;p.remove();}
 root.append(p);update();
 return Object.freeze({destroy});
}

