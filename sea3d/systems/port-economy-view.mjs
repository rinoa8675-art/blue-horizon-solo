/**
 * Port economy UI — renders only the trusted adapter's current snapshot.
 * Sends intents, never accesses/mutates game state, sets prices, balances,
 * arrival/owner results, or generates simulated success.
 */
const ITEM_NAMES={wine:'포도주',timber:'목재',fish:'건조 생선',olive_oil:'올리브유',citrus:'감귤',ceramics:'도자기',dye:'염료',copper:'구리',spice:'향신료',cloth:'직물',salt:'소금',wool:'양모',iron:'철',glass:'유리',gold:'금',coconut:'야자',cotton:'면화',incense:'향료',silver:'은',rice:'쌀',silk:'비단',tea:'차',paper:'종이',pepper:'후추',cacao:'카카오',sugar:'설탕'};
const SERVICE_NAMES={rest:'휴식',reupply:'보급',repair:'수리'};
const PLACE_NAMES={captain:'선장실',inn:'여관',manor:'저택'};
const ERRORS={stale_part_repair_quote:'부품 상태·잔액이 바뀌었습니다. 다시 견적을 확인하세요.',part_repair_world_deadline:'남은 게임 시간이 부족합니다.',invalid_part_repair:'부품 수리 요청이 올바르지 않습니다.',invalid_voyage_parts:'부품 상태를 확인할 수 없습니다.',invalid_quantity:'수량이 적재 한도를 초과했습니다.',invalid_port_command:'거래 요청이 올바르지 않습니다.',stale_quote:'시세 또는 잔고가 바뀌었습니다. 최신 견적을 다시 확인하세요.',stale_service_quote:'보급·수리 상태가 바뀌었습니다. 견적을 다시 확인하세요.',insufficient_gold:'금화가 부족합니다.',cargo_full:'선창 여유가 부족합니다.',insufficient_cargo:'보유 물량이 부족합니다.',market_stock_unavailable:'항구 재고가 부족합니다.',market_funds_unavailable:'상인의 금화가 부족합니다.',docked_port_required:'입항한 항구에서 이용할 수 있습니다.',arrival_range_or_water_required:'입항 가능 위치에서 완전히 정지하세요.',nothing_to_recover:'회복할 항목이 없습니다.',disabled_ship_requires_separate_recovery:'침몰·운항 불능 함선은 별도 복구가 필요합니다.',ship_not_owned:'해당 함선을 이용할 수 없습니다.',match_not_running:'게임이 종료되었거나 아직 시작하지 않았습니다.',navigation_sync_required:'항해 위치를 확인 중입니다.',land_map_unavailable:'지도 검증을 준비 중입니다.'};
const allowedSections=['overview','market','rest','reupply','repair','parts','region'];
const safeNum=x=>typeof x==='number'&&Number.isFinite(x);
const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const fmt=x=>safeNum(x)?Math.floor(x).toLocaleString('ko-KR'):'—';
const fmtUnit=x=>safeNum(x)?x.toLocaleString('ko-KR',{maximumFractionDigits:3}):'—';
const nameItem=x=>ITEM_NAMES[x]??String(x??'');
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
function node(doc,tag,cls,text){const e=doc.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}

// Original line pictograms; adjacent text remains the accessible button name.
const pemIconPaths={"map":"M3 5l6-2 6 3 6-2v15l-6 2-6-3-6 2Z M9 3v15 M15 6v15","market":"M4 9h16l-2-5H6Z M5 9v12h14V9 M8 21v-7h5v7 M15 14h2","rest":"M3 19V7 M3 14h18v5 M3 17h18 M8 14v-3a3 3 0 0 1 6 0v3 M14 11h4a3 3 0 0 1 3 3","inventory":"M3 8l9-5 9 5v12H3Z M3 8l9 5 9-5 M12 13v7 M8 5l9 5","repair":"M4 20l8-8 M13 3a6 6 0 0 0-5 7l-5 5 4 4 5-5a6 6 0 0 0 7-5l-4 1-3-3Z","management":"M4 21h16 M6 21V9l6-5 6 5v12 M9 12h6 M10 16h4v5 M12 4V2","close":"M6 6l12 12 M18 6L6 18","sail":"M12 3v15 M11 4L4 16h7 M14 6l6 10h-6 M3 19l3 2h12l3-2","quote":"M5 4h14v16H5Z M8 8h8 M8 12h6 M8 16h4","check":"M4 12l5 5L20 6","arrow":"M9 6l6 6-6 6","anchor":"M12 5v15 M8 7h8 M4 12v3c0 3 4 5 8 5s8-2 8-5v-3 M4 12l-2 2 M20 12l2 2 M12 3a2 2 0 1 0 0 4a2 2 0 1 0 0-4Z","wealth":"M5 7c0-2 3-3 7-3s7 1 7 3-3 3-7 3-7-1-7-3Z M5 7v5c0 2 3 3 7 3s7-1 7-3V7 M5 12v5c0 2 3 3 7 3s7-1 7-3v-5","trade_profit":"M4 7h15 M15 3l4 4-4 4 M20 17H5 M9 13l-4 4 4 4","cargo":"M3 8l9-5 9 5v12H3Z M3 8l9 5 9-5 M12 13v7 M8 5l9 5","battery":"M3 7h16v10H3Z M19 10h2v4h-2 M6 10h3 M6 14h3"};
function pemIcon(id,cls='pem-icon',doc=document){const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('class',cls);svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');const p=doc.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',pemIconPaths[id]||pemIconPaths.arrow);p.setAttribute('fill','none');p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','1.65');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');svg.append(p);return svg}
const pemRoles={close:'close','tab-overview':'map','tab-market':'market','tab-rest':'rest','tab-reupply':'inventory','tab-repair':'repair','tab-parts':'repair','tab-region':'management',depart:'sail','trade-quote-button':'quote','trade-commit':'check','service-quote-button':'quote','service-commit':'check'};
const btn=(doc,text,role)=>{const b=node(doc,'button','pem-btn');b.type='button';if(role)b.dataset.role=role;b.append(pemIcon(pemRoles[role]||(role?.startsWith('dock')?'anchor':'arrow'),'pem-icon',doc),node(doc,'span','pem-btn-label',text));return b;};
function label(doc,text,control){const e=node(doc,'label','pem-label');e.append(node(doc,'span','',text),control);return e;}
function show(e,v){e.hidden=!v;}
const inputsValid=(side,item,qty)=>['buy','sell'].includes(side)&&typeof item==='string'&&item.length>0&&int(qty,1,100000);
function quoteTradeValid(q,side,item,qty){
 return plain(q)&&q.side===side&&q.item===item&&q.qty===qty&&int(q.expectedPrice,1,1e12)&&int(q.expectedRevision,1,Number.MAX_SAFE_INTEGER)&&int(q.expectedTotal,1,1e12)&&int(q.expectedLedgerRevision,0,Number.MAX_SAFE_INTEGER);
}
function quoteServiceValid(q,service,shipId,units){
 return plain(q)&&q.service===service&&int(q.expectedCost,1,1e12)&&int(q.expectedLedgerRevision,0,Number.MAX_SAFE_INTEGER)&&int(q.expectedResource,0,1e9)&&(service==='rest'||(q.shipId===shipId&&q.requestedUnits===units&&int(q.actualMilli,1,100000)));
}
export function mountPortEconomyView(container,adapter,{className=''}={}){
 if(!container?.ownerDocument||typeof adapter?.getSnapshot!=='function'||typeof adapter?.dispatch!=='function')throw new TypeError('port economy adapter required');
 const doc=container.ownerDocument,panel=node(doc,'section','pem-panel'+(className?' '+className:''));panel.hidden=true;
 panel.dataset.role='port-economy-panel';panel.setAttribute('role','dialog');panel.setAttribute('aria-label','항해 경제');panel.setAttribute('aria-modal','false');
 const header=node(doc,'header','pem-header'),brand=node(doc,'div','pem-heading'),eyebrow=node(doc,'span','pem-eyebrow','항해 경제 · 게임 금화'),title=node(doc,'h2','','선장실'),location=node(doc,'p','pem-location','항해 중');
 brand.append(eyebrow,title,location);const closeButton=btn(doc,'닫기','close');closeButton.classList.add('pem-close');header.append(brand,closeButton);
 const metrics=node(doc,'div','pem-metrics'),metricVals={};
 for(const [key,labelText] of [['balance','금화 잔액'],['profit','실현 교역 손익'],['cargo','선창'],['fatigue','선원 피로']]){
  const box=node(doc,'div','pem-metric'),v=node(doc,'strong','','—');v.dataset.role=key;
  const metricLabel=node(doc,'span','pem-metric-label',labelText);metricLabel.prepend(pemIcon(({balance:'wealth',profit:'trade_profit',cargo:'cargo',fatigue:'battery'})[key],'pem-metric-icon',doc));box.append(metricLabel,v);metrics.append(box);metricVals[key]=v;
 }
 const tabs=node(doc,'nav','pem-tabs'),tabButtons={};
 for(const [id,text] of [['overview','위치'],['market','시장'],['rest','휴식'],['reupply','보급'],['repair','선체 수리'],['parts','부품 수리'],['region','점령지']]){
  const b=btn(doc,text,'tab-'+id);b.setAttribute('aria-pressed','false');b.addEventListener('click',()=>open(id));tabs.append(b);tabButtons[id]=b;
 }
 const status=node(doc,'p','pem-status');status.dataset.role='status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const overview=node(doc,'section','pem-section'),overDesc=node(doc,'p','pem-description'),candidateList=node(doc,'div','pem-docks'),depart=btn(doc,'출항','depart');
 overview.append(overDesc,candidateList,depart);
 const marketPane=node(doc,'section','pem-section'),marketRows=node(doc,'div','pem-market-list');marketRows.dataset.role='market-list';
 const tradeForm=node(doc,'div','pem-form'),side=doc.createElement('select'),item=doc.createElement('select'),qty=doc.createElement('input');
 side.dataset.role='trade-side';item.dataset.role='trade-item';qty.dataset.role='trade-qty';qty.type='number';qty.min='1';qty.max='1000';qty.step='1';qty.inputMode='numeric';qty.value='1';
 for(const [v,t] of [['buy','매수'],['sell','매도']]){const o=node(doc,'option','',t);o.value=v;side.append(o);}
 tradeForm.append(label(doc,'거래 방식',side),label(doc,'상품',item),label(doc,'수량',qty));
 const quoteBox=node(doc,'div','pem-quote'),quoteText=node(doc,'p','pem-quote-text','수량을 선택하고 실제 견적을 확인하세요.');
 quoteText.dataset.role='trade-quote';const tradeQuoteBtn=btn(doc,'견적 확인','trade-quote-button'),tradeCommitBtn=btn(doc,'실행','trade-commit');tradeCommitBtn.classList.add('pem-primary');
 quoteBox.append(quoteText,tradeQuoteBtn,tradeCommitBtn);marketPane.append(marketRows,tradeForm);
 const servicePane=node(doc,'section','pem-section'),svcTitle=node(doc,'h3','','서비스'),svcDesc=node(doc,'p','pem-description',''),ship=doc.createElement('select'),units=doc.createElement('input');
 ship.dataset.role='service-ship';units.dataset.role='service-units';units.type='number';units.min='1';units.max='100';units.step='1';units.inputMode='numeric';units.value='20';
 const svcShip=label(doc,'함선',ship),svcUnits=label(doc,'수량 / 회복량',units),svcForm=node(doc,'div','pem-form');svcForm.append(svcShip,svcUnits);
 const svcText=node(doc,'p','pem-quote-text','실제 비용 견적을 확인하세요.');svcText.dataset.role='service-quote';const svcQuoteBtn=btn(doc,'비용 확인','service-quote-button'),svcCommit=btn(doc,'실행','service-commit');svcCommit.classList.add('pem-primary');
 const svcBox=node(doc,'div','pem-quote');svcBox.append(svcText,svcQuoteBtn,svcCommit);servicePane.append(svcTitle,svcDesc,svcForm);
 const partPane=node(doc,'section','pem-section pem-part-pane'),partTitle=node(doc,'h3','','부품 수리'),partList=node(doc,'div','pem-market-list pem-parts-list'),partShip=doc.createElement('select'),partZone=doc.createElement('select'),partUnits=doc.createElement('input');
 partShip.dataset.role='part-ship';partZone.dataset.role='part-zone';partUnits.dataset.role='part-units';partUnits.type='number';partUnits.min='1';partUnits.max='100';partUnits.step='1';partUnits.inputMode='numeric';partUnits.value='10';
 for(const [id,name] of [['sail','돛'],['steering','조타']]){const opt=node(doc,'option','',name);opt.value=id;partZone.append(opt);}
 const partForm=node(doc,'div','pem-form pem-parts-form');partForm.append(label(doc,'함선',partShip),label(doc,'부품',partZone),label(doc,'수리 요청량(%)',partUnits));
 partPane.append(partTitle,partList,partForm,node(doc,'p','pem-note','부품 수리만 적용되며 선체 회복은 별도 선체 수리에서 진행합니다.'));
 const partBox=node(doc,'div','pem-quote'),partText=node(doc,'p','pem-quote-text','부품 상태와 실제 비용·시간 견적을 확인하세요.');partText.dataset.role='part-quote';
 const partQuoteBtn=btn(doc,'비용·시간 확인','part-quote-button'),partCommit=btn(doc,'수리 확정','part-commit');partCommit.classList.add('pem-primary');partBox.append(partText,partQuoteBtn,partCommit);
 const regionPane=node(doc,'section','pem-section'),regionText=node(doc,'p','pem-description');regionText.dataset.role='region-overview';regionPane.append(regionText);
 const foot=node(doc,'p','pem-note','가상의 게임 금화·시장입니다. 시세와 보유량은 실제 게임 상태로 검증되며 시세가 바뀌면 다시 견적을 요청해야 합니다.');
 const content=node(doc,'div','pem-content');content.append(overview,marketPane,servicePane,partPane,regionPane,foot);const actions=node(doc,'div','pem-actions');actions.append(quoteBox,svcBox,partBox);panel.append(header,metrics,tabs,status,content,actions);container.append(panel);
 let section='overview',tradeQuote=null,serviceQuote=null,partQuote=null,partKey='',partShipKey='',busy=false,opener=null,dead=false,snapshot=null,rowKey='',dockKey='',shipKey='',itemKey='',notice='',noticeError=false;
 function read(){
  try{const s=adapter.getSnapshot();return plain(s)&&plain(s.context)?s:null;}catch{return null;}
 }
 const available=(id,c=snapshot?.context)=>c?.menu?.some(x=>x.id===id&&x.enabled)===true;
 const atPort=()=>['inn','manor'].includes(snapshot?.context?.place);
 const marketGood=()=>snapshot?.market?.goods?.find(x=>x.id===item.value);
 const selectedShip=()=>snapshot?.ships?.find(x=>x.id===ship.value);
 function allowSection(s,c){if(s==='overview')return true;if(s==='region')return c?.place==='manor'&&c.owner===true&&available('region_overview',c);if(s==='parts')return ['inn','manor'].includes(c?.place)&&available('repair',c);return ['inn','manor'].includes(c?.place)&&available(s,c);}
 function setStatus(text='',error=false){notice=String(text);noticeError=error;status.textContent=notice;status.classList.toggle('pem-error',error);show(status,!!notice);}
 function describeError(e){const code=e?.code??e?.error?.code??'';return ERRORS[code]??(typeof e?.message==='string'?e.message:'요청이 거절되었습니다.');}
 function setOptions(select,items,key,name,keep=select.value){const values=items.filter(x=>plain(x)&&typeof x[key]==='string');select.replaceChildren();for(const x of values){const o=node(doc,'option','',name(x));o.value=x[key];select.append(o);}if(values.some(x=>x[key]===keep))select.value=keep;}
 function clearTrade(){tradeQuote=null;quoteText.textContent='수량을 선택하고 실제 견적을 확인하세요.';}
 function clearService(){serviceQuote=null;svcText.textContent='실제 비용 견적을 확인하세요.';}
 function clearPart(){partQuote=null;partText.textContent='부품 상태와 실제 비용·시간 견적을 확인하세요.';}
 function invalidate(){clearTrade();clearService();clearPart();}
 const partCondition=(selected,zone)=>zone==='sail'?selected?.parts?.sailMilli:zone==='steering'?selected?.parts?.steeringMilli:null;
 const partValid=(q,id,zone,n)=>plain(q)&&Object.keys(q).length===10&&q.shipId===id&&q.zone===zone&&q.units===n&&typeof q.portId==='string'&&int(q.expectedPartMilli,0,99999)&&int(q.expectedLedgerRevision,0,Number.MAX_SAFE_INTEGER)&&int(q.expectedPortActionSeq,0,Number.MAX_SAFE_INTEGER)&&int(q.restoredMilli,1,100000)&&int(q.cost,1,1e12)&&int(q.durationMs,1,Number.MAX_SAFE_INTEGER);
 function refresh(){
  if(dead||panel.hidden)return;snapshot=read();
  const c=snapshot?.context,market=snapshot?.market;
  title.textContent=c?.label??PLACE_NAMES[c?.place]??'선장실';
  location.textContent=c?.portName??(c?.place==='captain'?'해상 · 선장실':'현재 위치 확인 중');
  const balance=market?.balance??snapshot?.balance,profit=market?.tradeProfit??snapshot?.tradeProfit;
  metricVals.balance.textContent=fmt(balance);
  metricVals.profit.textContent=fmt(profit);metricVals.profit.classList.toggle('pem-negative',safeNum(profit)&&profit<0);metricVals.profit.classList.toggle('pem-positive',safeNum(profit)&&profit>0);
  const cargoUsed=market?.cargoUsed??snapshot?.cargoUsed,cargoCapacity=market?.cargoCapacity??snapshot?.cargoCapacity;
  metricVals.cargo.textContent=safeNum(cargoUsed)&&safeNum(cargoCapacity)?fmt(cargoUsed)+' / '+fmt(cargoCapacity):'—';
  metricVals.fatigue.textContent=safeNum(snapshot?.fatigueBps)?(snapshot.fatigueBps/100).toFixed(1)+'%':'—';
  if(!allowSection(section,c)){section='overview';invalidate();}
  for(const [key,b] of Object.entries(tabButtons)){const ok=allowSection(key,c);b.disabled=!ok||busy;b.classList.toggle('pem-active',key===section);b.setAttribute('aria-pressed',String(key===section));}
  show(overview,section==='overview');show(marketPane,section==='market');show(servicePane,['rest','reupply','repair'].includes(section));show(partPane,section==='parts');show(regionPane,section==='region');show(quoteBox,section==='market');show(svcBox,['rest','reupply','repair'].includes(section));show(partBox,section==='parts');show(actions,['market','rest','reupply','repair','parts'].includes(section));
  const candidates=Array.isArray(c?.dockCandidates)?c.dockCandidates:[];
  overDesc.textContent=!c?'게임을 시작하고 지도 상태가 준비되면 항해 경제를 이용할 수 있습니다.':c.reason?'현재 위치를 검증 중입니다. 이동 또는 정박 상태를 확인하세요.':c.readOnly?'현재 경기가 종료되었거나 아직 시작하지 않았습니다.':c.place==='captain'?'해상에서는 선장실을 이용합니다. 항구의 입항 범위에서 완전히 정지해야 입항할 수 있습니다.':c.place==='manor'?'확정 점령 결과를 확인한 저택입니다. 시장과 항구 서비스, 점령지 개요를 이용할 수 있습니다.':'입항한 항구의 여관입니다. 시장, 휴식, 보급 및 수리를 이용할 수 있습니다.';
  const nextDockKey=JSON.stringify(candidates.map(x=>[x.id,x.name,x.distanceKm]));
  if(nextDockKey!==dockKey){dockKey=nextDockKey;candidateList.replaceChildren();for(const d of candidates){if(!plain(d)||typeof d.id!=='string')continue;const row=node(doc,'div','pem-row'),desc=node(doc,'div','pem-row-title'),b=btn(doc,'입항','dock-'+d.id);desc.append(node(doc,'strong','',d.name??d.id),node(doc,'small','',safeNum(d.distanceKm)?d.distanceKm.toFixed(1)+' km':'입항 범위'));b.dataset.port=d.id;b.addEventListener('click',()=>doSimple({type:'dock',portId:d.id},'입항 결과',true));row.append(desc,b);candidateList.append(row);}}
  for(const b of candidateList.querySelectorAll('button'))b.disabled=busy||!available('dock',c);
  show(depart,c?.place==='inn'||c?.place==='manor');depart.disabled=busy||!available('depart',c);
  const goods=Array.isArray(market?.goods)?market.goods:[];
  const nextRows=JSON.stringify(goods.map(g=>[g.id,g.stock,g.price,g.buyPrice,g.sellPrice,g.revision,market?.inventory?.[g.id]??0]));
  if(nextRows!==rowKey){rowKey=nextRows;marketRows.replaceChildren();for(const g of goods){if(!plain(g)||typeof g.id!=='string')continue;
   const row=node(doc,'div','pem-row'),desc=node(doc,'div','pem-row-title'),vals=node(doc,'div','pem-row-values'),pick=btn(doc,'선택','pick-'+g.id);
   desc.append(node(doc,'strong','',nameItem(g.id)),node(doc,'small','','시장 재고 '+fmt(g.stock)+' · 보유 '+fmt(market?.inventory?.[g.id]??0)));
   vals.append(node(doc,'span','','매수 '+fmt(g.buyPrice??g.price)),node(doc,'span','','매도 '+fmt(g.sellPrice??g.price)));
   pick.addEventListener('click',()=>{item.value=g.id;clearTrade();refresh();});row.append(desc,vals,pick);marketRows.append(row);
  }}
  const nextItems=JSON.stringify(goods.map(g=>g.id));if(nextItems!==itemKey){itemKey=nextItems;setOptions(item,goods,'id',x=>nameItem(x.id));clearTrade();}
  const ships=Array.isArray(snapshot?.ships)?snapshot.ships:[];
  const nextShips=JSON.stringify(ships.map(x=>x.id));if(nextShips!==shipKey){shipKey=nextShips;setOptions(ship,ships,'id',x=>x.label??x.id);clearService();}
  const nextPartShips=JSON.stringify(ships.map(x=>[x.id,x.hull,x.parts]));
  if(nextPartShips!==partKey){partKey=nextPartShips;partList.replaceChildren();for(const x of ships){
   const row=node(doc,'div','pem-row'),desc=node(doc,'div','pem-row-title'),vals=node(doc,'div','pem-row-values');
   row.dataset.partShip=x.id;desc.append(node(doc,'strong','',x.label??x.id),node(doc,'small','',x.hull>0?'선체 '+fmt(x.hull)+'%':'침몰·운항 불능'));
   for(const [z,n] of [['sail','돛'],['steering','조타']]){const v=partCondition(x,z),stat=node(doc,'span','',n+' '+(int(v,0,100000)?fmtUnit(v/1000)+'%':'—'));stat.dataset.partCondition=z;stat.dataset.milli=String(v??'');vals.append(stat);}
   row.append(desc,vals);partList.append(row);
  }}
  const operational=ships.filter(x=>x.hull>0&&!x.disabled&&int(partCondition(x,'sail'),0,100000)&&int(partCondition(x,'steering'),0,100000));
  const partKeys=JSON.stringify(operational.map(x=>x.id));if(partShipKey!==partKeys){partShipKey=partKeys;setOptions(partShip,operational,'id',x=>x.label??x.id);clearPart();}
  const chosenPartShip=operational.find(x=>x.id===partShip.value),chosenCondition=partCondition(chosenPartShip,partZone.value),pn=Number(partUnits.value);
  const partInput=section==='parts'&&atPort()&&available('repair',c)&&!!chosenPartShip&&int(chosenCondition,0,99999)&&int(pn,1,100);
  if(partQuote&&(!partValid(partQuote,partShip.value,partZone.value,pn)||partQuote.portId!==c?.portId||partQuote.expectedPartMilli!==chosenCondition||partQuote.expectedLedgerRevision!==market?.ledgerRevision||partQuote.expectedPortActionSeq!==snapshot?.portActionSeq)){clearPart();if(section==='parts')setStatus('부품 상태가 바뀌었습니다. 다시 견적을 확인하세요.',true);}
  let partReason='';if(partQuote){const q=partQuote;if(safeNum(balance)&&q.cost>balance)partReason='금화 부족';partText.textContent=(q.zone==='sail'?'돛':'조타')+' '+fmtUnit(q.restoredMilli/1000)+'% 회복 · '+fmt(q.cost)+' 금화 · 게임 시간 '+fmtUnit(q.durationMs/60000)+'분'+(partReason?' · '+partReason:'');}
  for(const input of [partShip,partZone,partUnits])input.disabled=busy||section!=='parts'||!atPort();
  partQuoteBtn.disabled=busy||!partInput;partCommit.disabled=busy||!partInput||!partQuote||!!partReason;
  const g=marketGood(),qtyN=Number(qty.value);
  if(tradeQuote&&(!quoteTradeValid(tradeQuote,side.value,item.value,qtyN)||tradeQuote.expectedRevision!==g?.revision||tradeQuote.expectedLedgerRevision!==market?.ledgerRevision)){
   clearTrade();setStatus('거래 상태가 변경되었습니다. 최신 견적을 다시 확인하세요.',true);
  }
  const tradeInput=atPort()&&available('market',c)&&!!g&&inputsValid(side.value,item.value,qtyN);
  for(const el of [side,item,qty])el.disabled=busy||!atPort()||!available('market',c);
  for(const b of marketRows.querySelectorAll('button'))b.disabled=busy||!atPort()||!available('market',c);
  tradeQuoteBtn.disabled=busy||!tradeInput;
  let tradeReason='';
  if(tradeQuote){const q=tradeQuote,owned=market?.inventory?.[q.item]??0;
   if(q.side==='buy'&&safeNum(market?.balance)&&q.expectedTotal>market.balance)tradeReason='금화 부족';
   else if(q.side==='buy'&&safeNum(g?.stock)&&g.stock<q.qty)tradeReason='시장 재고 부족';
   else if(q.side==='buy'&&safeNum(market?.cargoUsed)&&safeNum(market?.cargoCapacity)&&market.cargoUsed+q.qty>market.cargoCapacity)tradeReason='선창 부족';
   else if(q.side==='sell'&&owned<q.qty)tradeReason='보유 물량 부족';
   quoteText.textContent=(q.side==='buy'?'매수 ':'매도 ')+nameItem(q.item)+' '+fmt(q.qty)+'개 · 총 '+fmt(q.expectedTotal)+' 금화'+(tradeReason?' · '+tradeReason:'');
  }
  tradeCommitBtn.disabled=busy||!tradeInput||!tradeQuote||!!tradeReason;
  const isSvc=['rest','reupply','repair'].includes(section),isRest=section==='rest';
  svcTitle.textContent=SERVICE_NAMES[section]??'항구 서비스';
  show(svcForm,!isRest);show(svcShip,!isRest);show(svcUnits,!isRest);
  const selected=selectedShip(),resource=isRest?snapshot?.fatigueBps:Math.round((section==='repair'?selected?.hull:selected?.supplies)*1000);
  svcDesc.textContent=isRest?(safeNum(snapshot?.fatigueBps)?'현재 피로 '+(snapshot.fatigueBps/100).toFixed(1)+'%. ':'')+'휴식으로 피로 회복.':selected?(selected.label??selected.id)+' · 선체 '+fmt(selected.hull)+'% · 보급 '+fmt(selected.supplies):'함선을 선택하세요.';
  const svcInput=isSvc&&atPort()&&available(section,c)&&(isRest||!!selected&&!selected.disabled&&int(Number(units.value),1,100));
  if(serviceQuote&&(!quoteServiceValid(serviceQuote,section,ship.value,Number(units.value))||serviceQuote.expectedLedgerRevision!==market?.ledgerRevision||serviceQuote.expectedResource!==resource)){
   clearService();if(isSvc)setStatus('서비스 상태가 변경되었습니다. 비용 견적을 다시 확인하세요.',true);
  }
  let svcReason='';if(serviceQuote){const q=serviceQuote;if(safeNum(balance)&&q.expectedCost>balance)svcReason='금화 부족';
   svcText.textContent=SERVICE_NAMES[q.service]+' · '+(q.service==='rest'?(q.restoredBps/100).toFixed(1)+'% 피로 회복':fmtUnit(q.actualMilli/1000)+' 단위 회복')+' · 비용 '+fmt(q.expectedCost)+' 금화'+(svcReason?' · '+svcReason:'');
  }
  ship.disabled=busy||!isSvc||!atPort();units.disabled=busy||!isSvc||!atPort();svcQuoteBtn.disabled=busy||!svcInput;svcCommit.disabled=busy||!svcInput||!serviceQuote||!!svcReason;
  regionText.textContent=c?.place==='manor'&&c.owner===true?'점령지 '+String(c.regionId??'')+' · '+String(c.portName??'')+'의 확정 소유 결과입니다. 지역 경영 확장 기능은 아직 제공되지 않습니다.':'확정 소유 결과가 확인되지 않았습니다.';
 }
 async function request(intent,handle){
  if(busy||dead)return;busy=true;setStatus('게임에서 요청 확인 중…');refresh();
  try{const r=await adapter.dispatch(intent);if(r?.ok!==true){setStatus(describeError(r),true);return;}if(!dead)handle(r);}
  catch(e){if(!dead)setStatus(describeError(e),true);}
  finally{busy=false;if(!dead)refresh();}
 }
 function doSimple(intent,name,docked=false){request(intent,r=>{const seen=read()?.context;invalidate();const verified=docked?(['inn','manor'].includes(seen?.place)&&seen?.portId===intent.portId):seen?.place==='captain';section=verified&&docked?'market':'overview';content.scrollTop=0;setStatus(verified?(r.message??name+' 확인 완료'):'현재 위치 변경을 확인하지 못했습니다.',!verified);});}
 function open(s='overview'){
  if(dead)throw new Error('view destroyed');if(s==='port'||s==='dock'||s==='manor')s='overview';if(s==='region_overview')s='region';if(!allowedSections.includes(s))s='overview';
  if(panel.hidden)opener=doc.activeElement;
  const want=s,c=read()?.context;section=allowSection(s,c)?s:'overview';invalidate();setStatus(want!==section?'입항 상태에서 이용할 수 있습니다.':'');panel.hidden=false;content.scrollTop=0;refresh();closeButton.focus({preventScroll:true});
 }
 function close(){if(dead)return;panel.hidden=true;invalidate();setStatus('');if(opener?.isConnected&&typeof opener.focus==='function')opener.focus({preventScroll:true});}
 function render(){refresh();}
 function destroy(){if(dead)return;dead=true;panel.remove();opener=null;}
 closeButton.addEventListener('click',close);panel.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
 depart.addEventListener('click',()=>doSimple({type:'depart'},'출항 결과'));
 for(const el of [side,item,qty])el.addEventListener('input',()=>{clearTrade();setStatus('');refresh();});
 for(const el of [ship,units])el.addEventListener('input',()=>{clearService();setStatus('');refresh();});
 for(const el of [partShip,partZone,partUnits])el.addEventListener('input',()=>{clearPart();setStatus('');refresh();});
 partQuoteBtn.addEventListener('click',()=>{const shipId=partShip.value,zone=partZone.value,n=Number(partUnits.value);clearPart();request({type:'quotePartRepair',shipId,zone,units:n},r=>{if(!partValid(r.quote,shipId,zone,n)){setStatus('게임의 부품 견적을 확인하지 못했습니다.',true);return;}partQuote=structuredClone(r.quote);setStatus('실제 금화·시간 견적 확인. 수리 확정 전 내용을 확인하세요.');});});
 partCommit.addEventListener('click',()=>{if(!partQuote)return;const q=structuredClone(partQuote);request({type:'commitPartRepair',quote:q},r=>{clearPart();const observed=read(),actual=observed?.ships?.find(x=>x.id===q.shipId),ok=plain(r.result)&&r.result.cost===q.cost&&r.result.durationMs===q.durationMs&&observed?.balance===r.result.balance&&observed?.gameClockMs===r.result.nextClockMs&&partCondition(actual,q.zone)===r.result.partMilli&&r.result.partMilli===q.expectedPartMilli+q.restoredMilli;setStatus(ok?('부품 수리 완료 · '+fmt(q.cost)+' 금화 / '+fmtUnit(q.durationMs/60000)+'분'):'최신 부품 상태를 확인하지 못했습니다.',!ok);});});
 tradeQuoteBtn.addEventListener('click',()=>{
  const qSide=side.value,qItem=item.value,qQty=Number(qty.value);if(!inputsValid(qSide,qItem,qQty))return;clearTrade();
  request({type:'quoteTrade',side:qSide,item:qItem,qty:qQty},r=>{if(!quoteTradeValid(r.quote,qSide,qItem,qQty)){setStatus('게임의 거래 견적을 확인하지 못했습니다.',true);return;}tradeQuote=structuredClone(r.quote);setStatus('실제 견적 확인. 실행 전에 총액을 확인하세요.');});
 });
 tradeCommitBtn.addEventListener('click',()=>{if(!tradeQuote)return;const q=structuredClone(tradeQuote);request({type:'commitTrade',quote:q},r=>{clearTrade();const observed=read()?.market,ok=plain(r.result)&&r.result.type==='market.'+q.side&&r.result.item===q.item&&r.result.qty===q.qty&&r.result.total===q.expectedTotal&&observed?.balance===r.result.balance&&observed?.ledgerRevision>q.expectedLedgerRevision;setStatus(ok?(r.message??('거래 완료 · '+fmt(r.result.total)+' 금화')):'거래 결과의 최신 게임 상태를 확인하지 못했습니다.',!ok);});});
 svcQuoteBtn.addEventListener('click',()=>{
  const service=section,id=ship.value,n=Number(units.value);clearService();request({type:'quoteService',service,...(service==='rest'?{}:{shipId:id,units:n})},r=>{if(!quoteServiceValid(r.quote,service,id,n)){setStatus('게임의 비용 견적을 받지 못했습니다.',true);return;}serviceQuote=structuredClone(r.quote);setStatus('실제 비용 확인. 실행 전에 비용을 확인하세요.');});
 });
 svcCommit.addEventListener('click',()=>{if(!serviceQuote)return;const q=structuredClone(serviceQuote);request({type:'commitService',quote:q},r=>{clearService();const observed=read(),ok=plain(r.result)&&r.result.type===q.service&&r.result.cost===q.expectedCost&&observed?.market?.balance===r.result.balance&&observed?.market?.ledgerRevision>q.expectedLedgerRevision;setStatus(ok?(r.message??(SERVICE_NAMES[q.service]+' 완료 · '+fmt(r.result.cost)+' 금화')):'서비스 결과의 최신 게임 상태를 확인하지 못했습니다.',!ok);});});
 return Object.freeze({open,close,render,destroy});
}
