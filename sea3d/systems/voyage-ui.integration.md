# 푸른 수평선 항해 UI 독립 통합 가이드

로컬 후보이며 기존 `sea3d/index.html`, `main.mjs`, `style.css`, `simulation.mjs`를 바꾸지 않았습니다. 운영 멀티·경제·저장·전투 시스템이 완성되었다는 뜻이 아닙니다.

## Renderer에 연결
1. 화면 전체에 **position: relative 또는 absolute**인 전용 mount 노드 `#voyage-ui`를 canvas의 형제 노드로 추가합니다. `<link rel="stylesheet" href="./systems/voyage-ui.css">`를 로드합니다.
2. 기존 header/aside/bottom/notice 조작 UI는 새 UI를 켤 때 숨기되, 지도 모달의 기존 open/close 함수를 유지합니다. 두 조작 UI를 동시에 활성화하지 않습니다.
3. 다음과 같이 현재 엔진을 연결합니다. `dispatch`는 사용자 의도만 받고, 실제 게임 reducer가 승인된 상태를 변경합니다. UI는 서버/게임 규칙을 우회하거나 자체 승리·피해·위치 값을 생성하지 않습니다.

```js
import {mountVoyageUI} from './systems/voyage-ui.mjs';
const ui=mountVoyageUI(document.querySelector('#voyage-ui'),{
  getSnapshot:()=>({
    victory: getVictoryView(match, {actorId, nowMs:gameClockMs}),
    mode, // 'port' | 'anchored' | 'sailing' | 'combat' | 'finished'
    position:{latitude:state.latitude,longitude:state.longitude},
    headingRadians:state.heading,
    // 실제 속도 단위가 kn인 경우에만 전달. 기존 simulation.speed는 0~1 비율이므로 직접 사용 금지.
    speedKnots: confirmedKnots,
    strategy,formation:state.formation,
    weather: evaluateWeather(weather,{region,navigation:nav}),
    forecast: forecastWeather({seed:weather.seed,slotMs:weather.slotMs,region,nowMs:weather.cursorMs,slots:4}),
    ships: weatherFleetStatus(weather).map(ship=>({...ship,label:displayName(ship.id),supplyCapacity:confirmedCapacity(ship.id)})),
    flagshipId:'flagship',route:{destinationName,distanceKm,bearingDeg,anchorStatus,blocked},
    capabilities:{
      goals:['discovery'], // 실제 플레이 완료 가능한 목표만 추가
      goalReasons:{wealth:'시장 구현 중',trade_profit:'거래 구현 중',naval_power:'전투 구현 중'},
      sailing:true,steering:true,formation:true,map:true,combat:false,
      strategies:['normal','reef-sails','detour','anchor']
    }
  }),
  dispatch:action=>gameReducerCommand(action), // sync/Promise, true/false 혹은 {ok,message}
  subscribe:fn=>onGameSnapshot(fn) // 선택사항; unsubscribe 반환 시 250ms polling 대신 사용
});
```

**액션:** `start:{goal,durationDays}`는 register된 solo participant의 vote/ready 적용, `setSailing:{sailing}`, `steer:{direction:-1|0|1}`, `setFormation:{formation:'line'|'column'}`, `setStrategy:{strategy}`, `setCombat:{combat:boolean}`, `openMap`. 비동기 응답 후 getSnapshot을 읽어 확인하며, 실패 시 이전 엔진 상태와 오류를 유지합니다. 지도/전투 실행의 권한·가능 조건은 reducer가 다시 검증해야 합니다. 툴이 숨겨지거나 blur/page hidden 시 조타 0을 보냅니다. 전투 중 조타/출항/전략을 UI에서 중지하지만 전투 시스템이 필요시 별도 조작을 제공하십시오.

- 7/30일은 victory 엔진의 clock 기준입니다. `worldDay`와 동일하다고 가정하지 않습니다. 목표 도달 후에도 판정은 엔진의 finished/won 참조.
- 날씨가 없으면 미확인, 좌표 형식 N/S/E/W, 보급 최대량이 없는 경우 퍼센트 대신 잔여량 표시. 지도는 대략적인 공식 데이터. `shelter`는 안전 항구 증거가 있을 때에만 capability에 포함합니다.
- 모바일 portrait: 상단 위치·방위·속도·목표+위험, 세부 함대 정보는 접힘, 조작은 아래 두 줄. landscape: 한 줄 도구 영역, 중앙 렌더 화면 확보; 44px 이상. 데스크톱 세부 패널 기본 열림. 스크롤 가능한 상세/시작 창.
- 편의 UI가 자동항해/항구 진입/전투 판정을 만들지 않습니다. 다중 플레이의 서버 clock/state, 경쟁 판정은 별도의 권위 경계가 필요합니다.

## 독립 데모
`sea3d/voyage-ui-demo/index.html`를 local HTTP 서버로 열면 실제 navigation, weather, victory 모듈과 로컬 발견 목표를 연결합니다. 1개 합성 표식에 직접 접근하며, 시간은 데모용 가속. 실 해상 교역, 전투, 3D 렌더링을 흉내내지 않고 미연결 기능을 비활성화합니다. 대서양 앞바다에서 첫 목표는 서쪽; 출항·조타·정선·돛 줄이기·진형 변경·지도 확인 가능. 일반 서버/운영 DB/계정/API를 사용하지 않습니다.

브라우저 재검증: 저장소 루트에서 puppeteer-core가 설치된 환경과 Chrome 실행 파일을 지정하고 node sea3d/voyage-ui-demo/browser-test.mjs 실행. 환경 변수 BLUE_HORIZON_CHROME, 필요한 경우 BLUE_HORIZON_PUPPETEER(모듈 파일 절대 경로)를 설정합니다. 로컬 서버·스크린샷 출력만 사용. 실제 브라우저 테스트는 1440×900, 390×844, 844×390, 7/30일 시작, 이동·조타·지도·정선·발견 목표 확인입니다.
