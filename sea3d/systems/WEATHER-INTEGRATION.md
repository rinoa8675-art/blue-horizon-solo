# 푸른 수평선 — 항해 자연재해 연결 가이드 (싱글 후보)

**현재 상태:** 독립적인 게임용 가상 기상 ES 모듈과 Node 테스트. 실제 기상 예측, 실제 항해 안전 정보, 인터넷 날씨 연동이 아니다. 운영 FableMeld 서버/멀티 API/실기기 배포는 이 파일에서 수행하지 않는다. GitHub 기존 `sea3d/main.mjs` 및 `sea3d/simulation.mjs` 변경 없음.

확인한 기존 소스:
- `sea3d/simulation.mjs` initialFleet() => heading(라디안), speed, latitude, longitude, formation, combat, time. 현재 선체·보급 필드 없음.
- `updateFleet(state,dt,steering,sailing)`의 dt는 초이고 최대 0.05초. weather의 게임 시계는 밀리초이므로 직접 섞지 않는다.
- `main.mjs`는 3D 루프와 해수면/fog 렌더링, 함대 heading/formation을 갖고 있다. 기존 Three.js 외부 CDN 의존은 별개다. 새 weather.mjs는 CDN/HTTP/토큰 없이 작동한다.

## 1. 초기화 및 지역·예보

```js
import {
  createWeatherSnapshot, weatherRegionForPosition, forecastWeather,
  evaluateWeather, advanceWeather, weatherFleetStatus,
  serializeWeatherSnapshot, restoreWeatherSnapshot
} from './systems/weather.mjs';

let weather = createWeatherSnapshot({
  seed: 'captain-world-1', // 초기 게임에서 결정하고 저장. 절대로 매 프레임 새로 생성하지 않는다.
  nowMs: 0,              // 게임 시각 (밀리초); 실제 기기 타임존이 기준 아님
  ships: [
    {id:'flagship',hull:100,supplies:100,resistance:.15},
    {id:'escort_1',hull:100,supplies:100},
    {id:'escort_2',hull:100,supplies:100}
  ]
});
const region = weatherRegionForPosition(state.latitude,state.longitude,{
  coastal: false, reefRisk: 0, currentRisk: .35, nearSafeHarbor: false
});
const nav = {sailing:true,strategy:'normal',formation:state.formation,
  headingRadians:state.heading,navigationSkill:0,lookout:0};
const nowGameMs = weather.cursorMs;
const current = evaluateWeather(weather,{region,navigation:nav,nowMs:nowGameMs});
const upcoming = forecastWeather({seed:weather.seed,slotMs:weather.slotMs,
  region,nowMs:nowGameMs,slots:4}); // 현재 포함 최대 8칸
```

예보는 seed + 5도 가상 해역 + 게임 시각 구간을 기준으로 계속 같은 결과를 생성한다. 6게임시간(기본)마다 다른 기상. `coastal` / `reefRisk` / `currentRisk`는 게임 지형·지도에서 결정하고 같은 해역 정의 내에서 고정. 실제 지도에 암초 데이터가 없으면 reefRisk=0으로 유지한다. `nearSafeHarbor`는 실제 게임에서 안전 항구 도달/정박 가능한 경우에만 true로 지정한다. 입항하지 않은 바다에서 shelter가 기상 피해를 무효화하지 않는다. 지도 데이터의 안전 검증은 별도 필요.

## 2. 게임 루프와 보급·선체

```js
// gameNowMs는 '게임상의 현재 시각'을 하나의 게임 시계가 계산한 정수.
const tick = advanceWeather(weather,{nowMs:gameNowMs,region,
  navigation:nav,maxSegments:32});
weather = tick.snapshot; // 동일한 게임 상태 저장 트랜잭션에 함께 반영
for (const event of tick.events) showWeatherWarning(event);
const ships = weatherFleetStatus(weather); // hull %, supplies 단위, disabled/lowSupplies
const wx = tick.current;
```

- 풍랑/해류가 실제 조작에도 영향을 주도록 renderer가 아닌 항해 속도 계산에 `wx.speedMultiplier`와 `wx.routeDistanceMultiplier`를 반영한다. 단, 기본 dt 자체에 곱하면 게임시간·조향도 바뀌므로 이동 속도에만 반영한다. travel.headingDriftRadians는 이번 처리 시간에 누적된 가상 헤딩 편차다. `headingDriftRadiansPerGameHour`를 적용하는 방식과 중복 사용하지 않는다.
- 시각효과: ocean wave amplitude와 함선 roll을 fictionalWaveHeight에 따라 점진적으로 변화시키고, fog density를 visibility 역수에 맞춰 조절한다. 이 값은 게임 표현용이며 실제 미터/항해 표준이 아니다. 색/아이콘/경고음은 선택, 과도한 화면 흔들림 방지.
- hull, supplies는 소수점 3자리 정밀도. 기존 source는 별도 체력/보급 필드가 없으므로 초기 통합은 이 weather snapshot에서 조회할 수 있다. 전투/보급 시스템이 추가되면 하나의 공통 함대 상태에서 기상 손실만 원자적으로 적용하도록 통합하고 이중 상태를 금지한다. `losses`는 기상에 추가된 손실뿐이며 기본 식량 소비와 중복 차감하지 않는다. 각 ship의 선체 0은 disabled, 임의 삭제나 부활 없음. 보급 소진 시 함대 속도 감소, 재보급 안내; 모든 배가 disabled되면 정지.
- 기상 계산은 게임틱(예: 실제 화면의 0.25~1초 간격 또는 가상시간·전략·해역 변화 시)에 갱신하고, 렌더러는 마지막 modifier를 부드럽게 보간한다. 60FPS마다 큰 루프/예보를 다시 계산할 필요 없다.
- user가 전략을 바꾸거나 다른 해역으로 진입하는 정확한 시점까지 이전 상태·해역·전략으로 advance를 먼저 확정한 다음 새 입력 사용.

| 재해 | 경고/영향 | 회피/대응 |
| --- | --- | --- |
| 폭풍 | 선체 손실·보급 추가 소모·속도 저하·항로 편차 | 감속/돛 줄이기(`reef-sails`), 우회, 실제 안전 항구 |
| 태풍 | 가장 높은 위험, 크게 흔들리고 선체 손상 | 우회·돛 줄이기, 실제 안전 항구 |
| 높은 파도 | 속도 저하, 손상·보급 소모 | 돛 줄이기, 종대 |
| 안개 | 시야 크게 축소, 항해 속도 저하 | 감속, 견시 강화, 종대 |
| 암초 | 게임상 해안/암초 위험 해역에서 충돌 손실 | 우회(`detour`) 시 암초 피해 0, 경로 길어짐; 견시·종대 |
| 강한 해류 | 순류/역류 속도 차이, 횡방향 편차 | 항로 조정, 항해 능력, 우회 |

전략: normal, reef-sails, detour, anchor, shelter. `lookout`, `navigationSkill`, ship resistance는 0~1. Anchor 또는 항해 정지 시 이동은 0이지만 폭풍 피해는 남을 수 있다. Shelter는 안전항구에서만 피해 및 기상 추가 보급 손실을 방지한다.

## 3. 오프라인 진행 및 저장

```js
// 전체 저장 스냅샷의 한 필드로 같이 저장
const saveWeather = serializeWeatherSnapshot(weather);
const recovered = restoreWeatherSnapshot(saveWeather);
// 동일 cursor + 동일 target 재요청은 시간/손실/새 알림 0
```

`advanceWeather`는 기본 32개, 최대 48개 시간/피해 경계까지만 처리하며 `complete:false,remainingMs` 반환 시 사용자에게 앞으로 처리할 시간이 남았다고 표시하고 다음 게임틱/복구 작업에서 이어서 처리한다. 임의로 시간 점프하여 손실을 건너뛰지 않는다. 같은 고정 해역/전략이면 장시간 오프라인과 짧은 틱 분할 결과가 동일하다(피해량·소모량·이벤트). 해역 이동/전략이 바뀌는 오프라인 항해는 별도 항해 계획의 실제 구간 순서대로 호출해야 하며 최종 위치를 과거 전체 시간에 적용할 수 없다. 이 모듈은 경로/자동항해/기본식량/연구를 단독으로 시뮬레이션하지 않는다.

경고 이벤트 ID는 구간/지역/seed/재해 고유. 동일 스냅샷으로 시간 재처리를 막으려면 **반환된 cursor와 선체/보급을 함께 저장**한다. 이미 처리한 시간 재요청은 추가 효과 없음. 상태와 저장 파일은 싱글의 로컬 게임 자료이지 위변조 방지 또는 멀티 서버 인증이 아니다. 128개 경고 기록·구간 내 96개 알림 ID 상한으로 저장 늘어남 방지. 상한 도달 시 추가 경고 ID 중복 생성 대신 다음 시간 구간에서 재개한다.

향후 서버 V6 후보 연동은 별도: 실제 시간/가상 시간 변환은 서버 권위, 서버 검증 세계 위치·해역·전략·항해 구간만 사용, 동일 world transaction에 기상/선체/보급/항해일지 저장. 클라이언트가 날씨 seed나 안전항구를 바꿔 판정을 결정할 수 없어야 한다. 오프라인 Push 알림 시스템과 실제 연동/권한은 별도 검증 필요. 현재 이 기능이 운영 멀티에 연결됐다고 표현하지 않는다.

## 검증

`node --test sea3d/systems/weather.test.mjs`: 10/10 통과. 모든 재해 발생, 예보 일치, 지역/항구 검증, 6종 피해/회피, 선체·보급 소진 경계, 오프라인 시간 분할, 알림 재진입 및 저장/복구, 잘못된 입력·시계 후퇴 거부. 실제 3D 메인 연결/렌더링·휴대폰·FableMeld 운영 멀티 동작은 이 독립 테스트로 확인하지 않았다.
