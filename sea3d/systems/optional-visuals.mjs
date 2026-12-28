// Optional visual experiment. Existing ship groups and simulation stay intact.
export function mountOptionalVisuals({THREE, ships}) {
  const style=document.createElement('style');
  style.textContent=`#optional-panel{position:relative;display:flex;align-items:center;flex:none;margin-left:auto;font:14px/1.5 system-ui,sans-serif;color:#eef6f4;text-shadow:none;z-index:1}#optional-panel button{min-width:44px;min-height:44px;padding:7px 12px;color:#fff;background:#183b49;border:1px solid #c4a86c;border-radius:6px;font:inherit;cursor:pointer}#optional-card{position:fixed;top:calc(max(12px,env(safe-area-inset-top)) + 62px);right:max(8px,env(safe-area-inset-right));width:min(320px,calc(100vw - 16px));max-height:min(65vh,calc(100dvh - 120px));overflow:auto;padding:12px;background:#102934f5;border:1px solid #a69064;border-radius:8px;box-shadow:0 8px 24px #061b2a90;pointer-events:auto;text-shadow:none;white-space:normal}#optional-card[hidden],#history-card[hidden]{display:none}#history-card h2{font:700 16px/1.4 system-ui,sans-serif;margin:10px 0}#history-card img{width:100%;height:auto;border-radius:4px}#optional-card p{margin:8px 0;font:12px/1.5 system-ui,sans-serif}#optional-card small{overflow-wrap:anywhere;font:11px/1.4 system-ui,sans-serif}.bh-hud:has(>#optional-panel){z-index:2}.bh-hud:has(>#optional-panel)>.bh-cloud-button{margin-left:0}@media(max-height:500px){#optional-card{top:calc(max(5px,env(safe-area-inset-top)) + 56px)}}#optional-open:focus-visible,#optional-card button:focus-visible{outline:2px solid #f4d08c;outline-offset:2px}`;
  document.head.append(style);
  const panel=document.createElement('section');panel.id='optional-panel';panel.setAttribute('aria-label','선택형 화면 설정');
  const make=(tag,id,text)=>{const el=document.createElement(tag);if(id)el.id=id;if(text)el.textContent=text;return el;};
  const open=make('button','optional-open','화면·역사');open.type='button';open.setAttribute('aria-expanded','false');open.setAttribute('aria-controls','optional-card');
  const card=make('div','optional-card');card.hidden=true;
  const button=make('button','ship-choice','상세 선박 켜기');button.type='button';button.setAttribute('aria-pressed','false');
  const message=make('p','ship-message','기본 선박 사용 중 · 상세 모델은 실험 기능입니다.');message.setAttribute('role','status');
  const historyButton=make('button','history-toggle','역사 기록 견본');historyButton.type='button';historyButton.setAttribute('aria-expanded','false');historyButton.setAttribute('aria-controls','history-card');
  const history=make('article','history-card');history.hidden=true;
  const title=make('h2',null,'시다드벨랴 · 카보베르데');const photo=make('img');photo.src='./assets/history/cidade-velha.jpg';photo.alt='시다드벨랴의 상 필리프 요새';photo.loading='lazy';
  const description=make('p',null,'옛 이름 히베이라그란드인 이 도시는 15세기 포르투갈의 대서양 진출 과정에서 형성됐으며, 대서양을 오가는 교역과 노예무역의 거점이 되었습니다. 사진은 이후에 건설된 상 필리프 요새입니다.');
  const note=make('p',null,'실제 역사 자료를 바탕으로 한 기록 견본이며 게임 내 방문·발견과 아직 연결되지 않습니다.');
  const source=make('small',null,'출처: UNESCO 세계유산 목록 1310 · 사진: Xandu / Wikimedia Commons · 퍼블릭 도메인');
  history.append(title,photo,description,note,source);card.append(button,message,historyButton,history);panel.append(open,card);
  const hud=document.querySelector('.bh-hud'),mode=hud?.querySelector('.bh-mode');if(!hud||!mode){style.remove();return;}hud.insertBefore(panel,mode);
  open.onclick=()=>{card.hidden=!card.hidden;open.setAttribute('aria-expanded',String(!card.hidden));};
  historyButton.onclick=()=>{history.hidden=!history.hidden;historyButton.setAttribute('aria-expanded',String(!history.hidden));};
  let model=null,enabled=false,original=[],generation=0;
  function restore(){for(const [ship,children,clone] of original){ship.remove(clone);for(const [child,visible] of children)child.visible=visible;}original=[];enabled=false;}
  function reset(){generation++;restore();button.textContent='상세 선박 켜기';button.setAttribute('aria-pressed','false');message.textContent='기본 선박 사용 중';}
  button.onclick=async()=>{
    if(enabled){reset();return;}
    const attempt=++generation;button.disabled=true;message.textContent='상세 선박 불러오는 중…';
    try {
      const started=performance.now();
      if(!model){const {GLTFLoader}=await import('../vendor/loaders/GLTFLoader.js');const data=await new GLTFLoader().loadAsync('./assets/optional/ship-mobile.glb');model=data.scene;
        const box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
        if(!Number.isFinite(size.z)||size.z<=0)throw new Error('Invalid model bounds');
        const wrapper=new THREE.Group(),factor=18/size.z;model.scale.setScalar(factor);model.position.set(-center.x*factor,-box.min.y*factor-1,-center.z*factor);wrapper.add(model);wrapper.rotation.y=Math.PI; // The source pinnace aft is -Z; game stern is +Z.
        model=wrapper;
      }
      if(attempt!==generation)return;
      const staged=ships.map(ship=>[ship,ship.children.map(child=>[child,child.visible]),model.clone(true)]);
      original=staged;for(const [ship,children,clone] of staged){children.forEach(([child])=>child.visible=false);ship.add(clone);}
      enabled=true;button.textContent='기본 선박으로 복원';button.setAttribute('aria-pressed','true');message.textContent=`상세 선박 적용 · 준비 ${Math.round(performance.now()-started)} ms (기기·캐시에 따라 달라짐)`;
    }catch(error){if(attempt!==generation)return;restore();console.warn('Optional ship unavailable',error);message.textContent='상세 선박을 불러오지 못해 기본 선박을 유지합니다.';}
    finally{button.disabled=false;}
  };
  return {reset};
}
