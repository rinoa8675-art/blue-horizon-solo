/** Server-authoritative fictional turn battle UI. No local combat adjudication or payout. */
import * as THREE from '../vendor/three.module.min.mjs';
import {createShipModelFactory} from './ship-model.mjs';
const make=(tag,text='',cls='')=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e};
const button=(label,role)=>{const e=make('button',label);e.type='button';e.setAttribute("data-battle-role",role);return e};
const LABELS={pvp:'플레이어 대결',coop:'NPC 협동전',proposed:'참가 동의 대기',running:'서버 판정 진행',finished:'전투 종료',cancelled:'전투 취소'};
const RESULTS={pvp_win:'플레이어 승리',draw:'무승부',coop_win:'협동 승리',coop_loss:'협동 패배',timeout:'시간 종료'};
const PALETTE=['#b98743','#438bb9','#b95d50','#62a67e','#a38ac5','#d58b5d','#83aaaa','#cbad6a'];
export function battlePresentation(snapshot){
 const b=snapshot?.battle,a=b?.arena,players=Array.isArray(a?.players)?a.players:[],members=Array.isArray(b?.ready)?b.ready:[];
 const roster=members.map(x=>x.id).sort(),name=id=>id==='shared-npc'?'공동 NPC':`함선 ${Math.max(0,roster.indexOf(id))+1}`;
 const rows=players.map(p=>({id:p.memberId,name:name(p.memberId),hp:p.hp,max:10,committed:p.committed,points:p.points,mine:p.memberId===snapshot.me,flag:PALETTE[roster.indexOf(p.memberId)%8]||PALETTE[0]}));
 if(a?.npc)rows.push({id:a.npc.id,name:name(a.npc.id),hp:a.npc.hp,max:players.length*4,committed:false,points:0,mine:false,flag:'#ae453a'});
 const enabled=!!snapshot&&Object.hasOwn(snapshot,'battle')&&snapshot.state==='running',me=rows.find(x=>x.mine),running=enabled&&b?.state==='running'&&a?.phase==='running';
 return {enabled,battle:b,rows,roster,name,mayAct:!!(running&&me&&me.hp>0&&!me.committed),targets:running?rows.filter(x=>x.hp>0&&(b.kind==='coop'?x.id==='shared-npc':!x.mine&&x.id!=='shared-npc')):[],terminal:b?.state==='cancelled'?'전투 취소 · '+(b.reason==='world_ended'?'월드 종료':b.reason==='ready_timeout'?'참가 동의 시간 종료':'서버 취소'):b?.state==='finished'?(RESULTS[a?.result?.outcome]??'서버 전투 종료')+(a?.result?.winners?.length?' · '+a.result.winners.map(name).join(', '):''):null};
}
function createScene(canvas){
 const mobile=innerWidth<900||matchMedia('(pointer: coarse)').matches;
 const renderer=new THREE.WebGLRenderer({canvas,antialias:!mobile});renderer.setPixelRatio(1);renderer.outputColorSpace=THREE.SRGBColorSpace;
 const scene=new THREE.Scene();scene.background=new THREE.Color('#567d85');scene.add(new THREE.HemisphereLight('#ffe7bf','#254252',2));const sun=new THREE.DirectionalLight('#ffe4b6',2.5);sun.position.set(-30,48,20);scene.add(sun);
 const sea=new THREE.Mesh(new THREE.PlaneGeometry(240,240),new THREE.MeshStandardMaterial({color:'#306c78',roughness:.65}));sea.rotation.x=-Math.PI/2;sea.position.y=-1;scene.add(sea);
 const camera=new THREE.PerspectiveCamera(43,1,.1,250),factory=createShipModelFactory(THREE,{quality:'low',textureSize:256});
 const ships=new Map(),markers=new Map(),markerGeo=new THREE.RingGeometry(2.5,3.3,28),markerMaterial=new THREE.MeshBasicMaterial({color:'#ffb15d',transparent:true,opacity:.8,side:THREE.DoubleSide});
 let raf,dead=false,lastGeneration='';
 function update(rows,generation){
  if(generation!==lastGeneration){for(const v of ships.values())scene.remove(v.ship);for(const m of markers.values())scene.remove(m);ships.clear();markers.clear();lastGeneration=generation;}
  const cols=Math.min(4,rows.length),spacing=22;let i=0;
  for(const row of rows){let v=ships.get(row.id);if(!v){const ship=factory.createShip(.68,row.flag,{quality:'low',shadows:false});scene.add(ship);v={ship,hp:row.hp,flash:0};ships.set(row.id,v);const marker=new THREE.Mesh(markerGeo,markerMaterial);marker.rotation.x=-Math.PI/2;marker.visible=false;scene.add(marker);markers.set(row.id,marker);}
   const col=i%cols,line=Math.floor(i/cols),x=(col-(cols-1)/2)*spacing,z=line*21-(Math.ceil(rows.length/cols)-1)*10;v.ship.position.set(x,0,z);v.ship.rotation.y=row.id==='shared-npc'?Math.PI:line?Math.PI:0;v.ship.visible=row.hp>0;v.ship.scale.setScalar(rows.length<=3?1.05:.68);if(row.hp<v.hp)v.flash=performance.now()+1000;v.hp=row.hp;const marker=markers.get(row.id);marker.position.set(x,.5,z);i++;}
  camera.position.set(8,cols>2?56:30,cols>2?62:35);camera.lookAt(0,0,0);
 }
 function draw(now){if(dead)return;const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);if(canvas.width!==w||canvas.height!==h){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
  for(const [id,v] of ships){v.ship.position.y=Math.sin(now*.001+v.ship.position.x)*.14;v.ship.rotation.z=now<v.flash?Math.sin(now*.026)*.075:0;const marker=markers.get(id);marker.visible=now<v.flash;marker.scale.setScalar(1+Math.sin(now*.012)*.22);}renderer.render(scene,camera);raf=requestAnimationFrame(draw);}
 raf=requestAnimationFrame(draw);return {update,destroy(){dead=true;cancelAnimationFrame(raf);factory.dispose();sea.geometry.dispose();sea.material.dispose();markerGeo.dispose();markerMaterial.dispose();renderer.dispose();}};
}
export function mountWorldBattleView({campaign,run,host,onVisibility=()=>{}}){
 const launch=button('서버 턴 전투','open');launch.hidden=true;host.append(launch);
 const panel=make('section','','wb-panel');panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-label','서버 턴 전투');panel.setAttribute('aria-modal','true');
 const header=make('header'),title=make('h2','서버 턴 전투 · 검증 후보'),back=button('월드 메뉴','close');header.append(title,back);
 const status=make('p','서버 상태 확인 중…','wb-status');status.setAttribute('role','status');
 const note=make('p','서버에서 모든 체력과 결과를 판정합니다. 실시간 조종·전리품·보상은 지원하지 않습니다.','wb-note');
 const canvas=make('canvas','','wb-scene');canvas.setAttribute('aria-label','서버 체력에 따른 3D 함선 연출');
 const cards=make('div','','wb-cards'),actions=make('nav','','wb-actions'),pvp=button('플레이어 대결 제안','pvp'),coop=button('NPC 협동전 제안','coop'),ready=button('참가 동의','ready'),unready=button('동의 취소','unready'),target=make('select');target.setAttribute('aria-label','전투 대상');const strike=button('공격 선택','strike'),guard=button('방어 선택','guard'),refresh=button('서버 상태 확인','refresh');
 actions.append(pvp,coop,ready,unready,target,strike,guard,refresh);panel.append(header,status,note,canvas,cards,actions);document.body.append(panel);
 let view=null,scene=null,shown=false,previousRows=new Map(),lastId=null,lastPoll=0;
 function close(){shown=false;panel.hidden=true;scene?.destroy();scene=null;previousRows.clear();onVisibility(false)}
 function render(v){view=v;const s=v.snapshot,b=battlePresentation(s),active=v.connected&&b.enabled,paused=!v.connected||!s,can=active&&!v.busy;launch.hidden=!s||!Object.hasOwn(s,'battle');launch.disabled=!active||v.busy;
  if(!shown)return;
  const current=b.battle,a=current?.arena,busy=v.busy;status.textContent=paused?'연결 또는 최신 서버 상태 확인 중 · 조작 중지':b.terminal??(current?`${LABELS[current.kind]} · ${LABELS[current.state]} ${a?('· 턴 '+(a.tick+1)):' · '+current.ready.filter(x=>x.ready).length+'/'+current.ready.length+'명 동의'}`:'전투 방식을 선택하세요.');
  canvas.hidden=!a;if(a){try{scene??=createScene(canvas);scene.update(b.rows,current.battleId)}catch{canvas.hidden=true;}}else{scene?.destroy();scene=null;}
  if(current?.battleId!==lastId){previousRows.clear();lastId=current?.battleId??null;}
  cards.replaceChildren();if(a)for(const row of b.rows){const card=make('article','','wb-card');card.dataset.member=row.id;card.dataset.hp=String(row.hp);card.dataset.committed=String(row.committed);const before=previousRows.get(row.id),loss=before===undefined?0:Math.max(0,before-row.hp);card.append(make('strong',row.name+(row.mine?' · 나':'')),make('span',`HP ${row.hp}/${row.max}`),make('span',row.hp===0?'전투 불능':row.committed?'서버 선택 접수':'선택 대기'));const meter=make('progress');meter.max=row.max;meter.value=row.hp;card.append(meter);if(loss){card.append(make('span',`확정 피해 −${loss}`,'wb-hit'));card.classList.add('wb-damaged');}cards.append(card);previousRows.set(row.id,row.hp);}else if(current)for(const m of current.ready)cards.append(make('p',b.name(m.id)+(m.id===s.me?' · 나':'')+' · '+(m.ready?'동의 완료':'대기'),'wb-card'));
  const old=target.value;target.replaceChildren();for(const row of b.targets){const o=make('option',row.name);o.value=row.id;target.append(o);}if(b.targets.some(x=>x.id===old))target.value=old;
  const offer=!current||['finished','cancelled'].includes(current.state);pvp.hidden=coop.hidden=!offer;ready.hidden=unready.hidden=current?.state!=='proposed';strike.hidden=guard.hidden=target.hidden=current?.state!=='running';
  pvp.disabled=coop.disabled=!can||!offer;ready.disabled=!can||current?.ready?.find(x=>x.id===s?.me)?.ready===true;unready.disabled=!can||current?.ready?.find(x=>x.id===s?.me)?.ready!==true;strike.disabled=!can||!b.mayAct||!b.targets.length;guard.disabled=!can||!b.mayAct;target.disabled=!can||!b.mayAct;refresh.disabled=!v.connected||busy||!v.worldId;
 }
 const open=()=>{shown=true;panel.hidden=false;onVisibility(true);render(campaign.state());void run(()=>campaign.battleStatus())};
 launch.onclick=open;back.onclick=close;pvp.onclick=()=>run(()=>campaign.battleOpen('pvp'));coop.onclick=()=>run(()=>campaign.battleOpen('coop'));ready.onclick=()=>run(()=>campaign.battleReady(true));unready.onclick=()=>run(()=>campaign.battleReady(false));strike.onclick=()=>run(()=>campaign.battleAct('strike',target.value));guard.onclick=()=>run(()=>campaign.battleAct('guard'));refresh.onclick=()=>run(()=>campaign.battleStatus());
 const timer=setInterval(()=>{if(!shown||!view?.connected||view.busy||!view.worldId)return;const b=view.snapshot?.battle;if(!b||!['proposed','running'].includes(b.state))return;if(performance.now()-lastPoll<1600)return;lastPoll=performance.now();void run(()=>campaign.battleStatus());},400);timer.unref?.();
 return {render,close,open,visible:()=>shown};
}
