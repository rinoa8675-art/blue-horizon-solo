// Optional visual experiment. Existing ship groups and simulation stay intact.
export function mountOptionalVisuals({THREE, ships}) {
  const style=document.createElement('style');
  style.textContent=`#optional-panel{position:fixed;z-index:80;right:max(8px,env(safe-area-inset-right));top:max(55px,env(safe-area-inset-top));max-width:min(320px,calc(100vw - 16px));font:14px/1.5 system-ui,sans-serif;color:#eef6f4}#optional-panel button{min-height:44px;padding:7px 12px;color:#fff;background:#183b49;border:1px solid #c4a86c;border-radius:6px}#optional-card{background:#102934f5;padding:12px;border:1px solid #a69064;border-radius:8px;max-height:65vh;overflow:auto}#optional-card[hidden],#history-card[hidden]{display:none}#history-card img{width:100%;height:auto;border-radius:4px}#optional-card p{margin:8px 0;font-size:12px}#optional-card small{overflow-wrap:anywhere}`;
  document.head.append(style);
  const panel=document.createElement('aside');panel.id='optional-panel';panel.setAttribute('aria-label','선택형 화면 설정');
  const make=(tag,id,text)=>{const el=document.createElement(tag);if(id)el.id=id;if(text)el.textContent=text;return el;};
  const open=make('button','optional-open','화면·역사');open.type='button';open.setAttribute('aria-expanded','false');
  const card=make('div','optional-card');card.hidden=true;
  const button=make('button','ship-choice','상세 선박 켜기');button.type='button';button.setAttribute('aria-pressed','false');
  const message=make('p','ship-message','기본 선박 사용 중 · 상세 모델은 실험 기능입니다.');message.setAttribute('role','status');
  const historyButton=make('button','history-toggle','역사 기록 견본');historyButton.type='button';historyButton.setAttribute('aria-expanded','false');
  const history=make('article','history-card');history.hidden=true;
  const title=make('h2',null,'시다드벨랴 · 카보베르데');const photo=make('img');photo.src='./assets/history/cidade-velha.jpg';photo.alt='시다드벨랴의 상 필리프 요새';photo.loading='lazy';
  const description=make('p',null,'옛 이름 히베이라그란드인 이 도시는 15세기 포르투갈의 대서양 진출 과정에서 형성됐으며, 대서양을 오가는 교역과 노예무역의 거점이 되었습니다. 사진은 이후에 건설된 상 필리프 요새입니다.');
  const note=make('p',null,'실제 역사 자료를 바탕으로 한 기록 견본이며 게임 내 방문·발견과 아직 연결되지 않습니다.');
  const source=make('small',null,'출처: UNESCO 세계유산 목록 1310 · 사진: Xandu / Wikimedia Commons · 퍼블릭 도메인');
  history.append(title,photo,description,note,source);card.append(button,message,historyButton,history);panel.append(open,card);
  document.body.append(panel);
  open.onclick=()=>{card.hidden=!card.hidden;open.setAttribute('aria-expanded',String(!card.hidden));};
  historyButton.onclick=()=>{history.hidden=!history.hidden;historyButton.setAttribute('aria-expanded',String(!history.hidden));};
  let model=null,enabled=false,original=[];
  button.onclick=async()=>{
    if(enabled){for(const [ship,children,clone] of original){ship.remove(clone);for(const [child,visible] of children)child.visible=visible;}original=[];enabled=false;button.textContent='상세 선박 켜기';button.setAttribute('aria-pressed','false');message.textContent='기본 선박 사용 중';return;}
    button.disabled=true;message.textContent='상세 선박 불러오는 중…';
    try {
      const started=performance.now();
      if(!model){const {GLTFLoader}=await import('../vendor/loaders/GLTFLoader.js');const data=await new GLTFLoader().loadAsync('./assets/optional/ship-mobile.glb');model=data.scene;
        const box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
        if(!Number.isFinite(size.z)||size.z<=0)throw new Error('Invalid model bounds');
        const wrapper=new THREE.Group(),factor=18/size.z;model.scale.setScalar(factor);model.position.set(-center.x*factor,-box.min.y*factor-1,-center.z*factor);wrapper.add(model);model=wrapper;
      }
      for(const ship of ships){const children=ship.children.map(child=>[child,child.visible]);children.forEach(([child])=>child.visible=false);const clone=model.clone(true);ship.add(clone);original.push([ship,children,clone]);}
      enabled=true;button.textContent='기본 선박으로 복원';button.setAttribute('aria-pressed','true');message.textContent=`상세 선박 적용 · 준비 ${Math.round(performance.now()-started)} ms (기기·캐시에 따라 달라짐)`;
    }catch(error){console.warn('Optional ship unavailable',error);message.textContent='상세 선박을 불러오지 못해 기본 선박을 유지합니다.';}
    finally{button.disabled=false;}
  };
}
