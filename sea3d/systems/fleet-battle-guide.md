# Blue Horizon 독립 가상 함대전 엔진 연결 가이드

## 적용 범위

이 모듈의 위치·속도·방향·공격 판정·충돌·바람은 전부 임의의 오락용 게임 단위와 추상 규칙입니다. 실물 선박·무기·탄도·사격 성능을 모형화하지 않으며, 실전 전술이나 현실 장비에 사용할 자료가 아닙니다.

플레이어 3척, 기본 AI 3척(검토한 별도 게임 시나리오에서 AI 1~8척 설정 가능), 각각 독립 XZ 위치/heading/speed/선체 상태를 갖습니다. 100ms 고정 게임 tick, 시드 기반 재현 가능 게임 판정, 3가지 대형, 함선 선택·이동·방어·후퇴·추상 게임 행동, 종료 결과를 구현했습니다. 세 파일 외 기존 항해/렌더러/UI를 수정하지 않았습니다. 실제 모바일/PC 화면, 네트워크 멀티, 운영 서버 권위 전투 검증은 별도입니다.

## 항해/전투 모드 분리와 시작

현재 항해의 날씨 선체·보급 milli 상태(예: `weather.ships`)를 정확한 참가 함선 3개 ID로 전달합니다. 이미 선체가 0인 기록은 남기되 전투 불참, 최소 1척 살아 있어야 시작합니다. 기본 AI는 3척이므로 현재 렌더러가 AI 2개 메시만 가진다면 UI 연결 과정에서 실제 메시 개수를 맞춰야 합니다.

```js
import {
  BATTLE_TICK_MS, createFleetBattle, prepareBattleFleetFromVoyage,
  applyFleetBattleCommand, stepFleetBattle, getFleetBattleView,
  applyFleetBattleResultToVoyage, restoreFleetBattleState
} from './systems/fleet-battle.mjs';

let battle=null;
function enterBattle(weather) {
  // 로컬 항해 update/weather advance를 정지하고 별도 전투 장면으로 전환.
  // 같은 선체/보급 상태를 전투·항해 양쪽에서 동시에 수정하지 않음.
  battle=createFleetBattle({
    battleId:crypto.randomUUID(),seed:17,
    playerFleet:prepareBattleFleetFromVoyage(weather.ships),
    formation:'line',wind:{heading:0,strength:.4}
  });
}
function command(type,args={}) {
  battle=applyFleetBattleCommand(battle,{type,seq:battle.commandSeq+1,...args});
}
function stepLocalFrame(realFrameDeltaMs) {
  // 로컬 화면의 사용자 활동 시간만 사용하는 예시.
  // 실제 서버 권위 경쟁에서는 브라우저 clock을 신뢰하지 않음.
  frameAccumulator+=Math.min(Math.max(0,realFrameDeltaMs),500);
  while(frameAccumulator>=BATTLE_TICK_MS&&battle.phase==='running') {
    battle=stepFleetBattle(battle,1);
    frameAccumulator-=BATTLE_TICK_MS;
  }
  const view=getFleetBattleView(battle);
  // 실제 함선 mesh마다 view.ships를 ID로 찾아 개별 표시.
  // 기존 항해 formationOffsets/ship animation을 이 장면에 중복 적용 금지.
  return view;
}
```

`frameAccumulator`는 전투 시작 시 0으로 초기화하는 로컬 변수입니다. 로컬 화면이 닫히면 고정 tick이 더 진행되지 않으며 장기 월드의 오프라인 시간과 혼용하지 않습니다. 로컬 이어하기는 구조 검증된 `restoreFleetBattleState(JSON.stringify(battle))`를 사용합니다. 클라이언트 저장은 사용자가 변경할 수 있으므로 온라인 신뢰 데이터가 아닙니다.

## UI/렌더러에 필요한 정확한 명령

각 명령은 UI 선택에 대응하며 `seq:battle.commandSeq+1`를 포함합니다. HP·보급이나 성공 결과, 타 참가자, 실제 시계 입력을 받지 않습니다. 한 번 성공한 seq 재사용 거절.

| type | args (type/seq 제외) | 게임 의미 |
|---|---|---|
| select | ids: ["flagship", "escort_1"] | 살아 있고 본인 조종 가능한 함선 1~3척 선택 |
| formation | formation: "line" / "column" / "split" | 선택 함선 대형 이동 목표 재계산, 순간이동 금지 |
| move | x, z, throttle: 0..1 | 추상 평면 목표 좌표와 속도 설정; 대형별 목표점으로 실제 이동 |
| helm | heading, throttle: 0..1 | 선택 함선의 추상 조타/속도 |
| attack | target: "enemy-1" | 선택 함선이 실제 화면 상대를 대상으로 하는 추상 게임 행동. 대상 종료 시 홀드 |
| defend | 없음 | 정지/방어 상태, 게임 피해 감소 |
| hold | 없음 | 정지 |
| retreat | 없음 | 선택 함선이 자기 편 경계에 실제로 도달해야 후퇴 완료 |

게임 방향 0은 -Z, +π/2는 +X. 렌더러가 Three.js의 -Z 방향 선수를 사용하는 경우 `mesh.rotation.y=-viewShip.heading`로 매핑하고 `mesh.position.set(viewShip.x, visualWaveY, viewShip.z)`처럼 각각 독립 표시합니다. XZ는 화면 게임 단위입니다. 기존 항해의 전지구 위경도와 직접 혼합하지 않습니다. `getFleetBattleView`는 각 함선의 id, team, x/z, heading, speed, radius, hull, supplies, active, status, order/target/cooldownTicks/selected, 순차 이벤트 및 결과를 반환합니다. 종료/침몰/후퇴한 함선은 UI에서 숨기거나 비활성 표시하며 해당 함선에 명령하지 않습니다. 모바일에서는 함선 터치 선택과 큰 명령 버튼을 사용하고 데스크톱 키보드 명령을 같은 reducer로 연결하세요. 이 파일은 UI 이벤트를 직접 설치하지 않습니다.

## 게임 규칙과 신뢰 경계

- 기존 대형 이름 line/column/split에 맞춘 실제 이동 목표점. 이동·회전·바람에 따른 임의 가속/감속, 손상·보급 상태가 게임 이동 버프에 영향. 물리 선박 조종 데이터를 의미하지 않음.
- 원형 게임 충돌 프록시로 중첩 해소, 속도 감소, 접촉 재발동 제한과 작은 게임 선체 피해. 최대 20회 투영 후 공간이 너무 좁으면 이전 유효 좌표로 돌려 겹침을 방지. 동시 행동 피해는 같은 tick의 유효 참가자에서 계산해 합산하고 0 선체 상태로 종료 처리.
- AI는 살아 있는 상대 게임 객체를 자동 선택하고 움직입니다. 저선체 AI는 후퇴 상태. 공격 행동은 고정 게임 cooldown과 시드 확률에 따른 추상 hit/miss이며 현실 조준·무기 발사·탄도 계산 없음.
- 전투기한은 고정 게임 tick 최대 3,600. 종료 outcome은 victory(상대 비활성), defeat(아군 전부 침몰), retreat(아군 비활성/후퇴 생존), draw(양측 동시에 비활성), timeout(양측 유효 함선 존재 상태에서 제한 종료)입니다. 시간 초과/후퇴를 임의 승리로 세지 않습니다.
- 회원 또는 실제 운영 서버 멀티: 이 로컬 엔진은 한 클라이언트의 선택/AI 시뮬레이션입니다. 2~8명 지원 예정인 실제 전투는 별도 서버 권위 규칙이 필요합니다. 미래 서버에서는 인증된 참가자와 그 소유 함선 ID/명령 seq/전장 세대, 서버 tick과 피해 판정을 검증하고 동일 트랜잭션으로 결과 확정 후 상태만 전달해야 합니다. 클라이언트의 battle JSON/시드/명령 결과/점수를 운영 서버 증거로 사용하지 않습니다. 네트워크/세션/토큰/직접 외부 API는 이 파일에 없음.

## 전투 종료 → 항해 복귀

```js
function returnToVoyage(weather) {
  if(battle.phase!=='ended')throw Error('전투가 끝나지 않았습니다. 필요하면 후퇴 명령을 선택하세요.');
  const result=applyFleetBattleResultToVoyage(battle,weather.ships);
  // 원래 날씨 cursor, resistance, hullCarry, supplyCarry 등 기존 필드는 보존.
  weather={...weather,ships:result.fleet};
  // 결과 UI 표시 후 전투 장면 제거, 항해 모드 복귀.
  // result.sunkIds 배제, result.withdrawnIds는 살아 있는 함선으로 취급.
  return {weather,outcome:result.outcome};
}
```

원본 선체·보급 milli 값과 3개 ID가 전투 시작 스냅샷과 같아야 일괄 업데이트하며, 이미 동일 결과가 적용된 경우 다시 적용돼도 피해가 두 번 붙지 않습니다. 중간에 다른 항해 변화/함대 교체가 발생했으면 stale 상태로 거절. 선체 복구/임의 보급/승리 보상 생성 없음. 전투 활동 함선마다 tick당 가상 보급 25 milli(0.025 게임포인트)를 동일 소모합니다. 0 미만 금지, 침몰·후퇴 뒤 소모 중지. 기존 날씨 잔여 필드는 보존하지만 확정 보급은 전투 최종 값으로 갱신합니다. 기존 hull 및 supplies 초기/최종 값 모두 정확 일치해야 반영됩니다.

실제 해상 세력 목표를 연결할 때 전투 종료 뒤 확정된 본인 함선 생존/선체 상태를 권위 있는 로컬 함대 reducer에서 반영하고, 승리 모듈의 검증된 fleet snapshot을 갱신하는 어댑터가 필요합니다. 이 모듈은 임의 항구 점령·순위 점수·재산·다른 회원의 원장 변경을 일으키지 않습니다.

## 검증

`node --check sea3d/systems/fleet-battle.mjs`

`node --test sea3d/systems/fleet-battle.test.mjs`

13/13 실제 로컬 Node 테스트 통과: 3척/AI 3척·8척 상한, 대형 실제 이동, 선택/조타/바람 차이, 충돌 감속·피해·중첩 방지, 추상 hit/miss와 cooldown, 방어 피해 감소, 동일 시드 1틱/배치 진행 일치, 기본 3대3 실계산 승리/패배, 후퇴/시간 초과, 양측 동시 고갈 무승부, 항해 복귀 원복 방지/동일 결과 중복 적용 안전, 부정 명령/비정상 값 거절, 8개 시드 전체 종료까지 유한 좌표 및 비중첩 검사. 실제 기본 시뮬레이션 8개 시드 예시에서 6승/2패로 양방향 결과가 나왔으나 게임의 최종 체감 난이도 검증은 아닙니다.

## NPC 직접 전투 / 빠른 전투 후보 및 공통 시간 결산

싱글과 장기 경쟁의 NPC 만남 모두 모드 선택을 지원하는 독립 로컬 후보입니다. 현재 장기 경쟁 서버의 실제 전투 권위와 플레이어 대 플레이어(PvP)는 미구현입니다. NPC/빠른 전투 기능을 PvP나 실제 운영 멀티 지원이라고 표시하면 안 됩니다. PvP는 미래 인증된 서버가 직접 공동 전투를 운영해야 하므로 해당 encounter의 로컬 실행과 빠른 전투를 거절합니다.

```js
import {
  createFleetBattle, resolveQuickNpcBattle, computeFleetBattleTimeCost,
  planFleetBattleSettlement
} from './systems/fleet-battle.mjs';

// 직접 전투는 createFleetBattle 뒤 기존 명령/step을 사용.
// 빠른 NPC 전투는 시작 전(다른 명령/수동 tick이 없는 상태) 선택.
let q=resolveQuickNpcBattle(battle,{
  encounterKind:'npc', mode:'quick-npc', tickBudget:600
});
battle=q.state;
if(!q.resolved){
  // 다음 UI 작업 구간에 같은 상태를 계속 실행. 승패 미확정, 항해 복귀 불가.
  q=resolveQuickNpcBattle(battle,{
    encounterKind:'npc',mode:'quick-npc',tickBudget:600
  });
  battle=q.state;
}
```

빠른 전투는 기존 `stepFleetBattle`의 동일한 fixed tick/충돌/게이지/AI/게임판정을 호출합니다. 양측의 단순 오락용 자동 행동 규칙을 적용하며 HP나 RNG를 리셋하지 않습니다. 한 호출 최대 600 tick(게임 전투 시간 최대 60초), 전체 시간은 기존 maxTicks 상한을 그대로 적용합니다. 제한 내에 끝나지 않으면 `resolved:false,result:null`; 같은 snapshot으로 계속 처리할 때만 결과가 확정됩니다. 시작 후 수동↔빠른 변경, 빠른 상태 수동 명령, 결과 무조건 승리, PvP 빠른 계산, 임의 점수/선체/시간 제출은 허용하지 않습니다.

### 보수적 세계 시간

수동과 빠른 전투 모두 실제로 처리한 tick × 100ms의 동일 전투 시간이 듭니다. 빠른 계산은 화면/애니메이션을 생략할 뿐 시간 비용을 없애지 않습니다. 최종 전체 tick에서 한 번만 계산하고, chunk별 올림 값을 합하지 않습니다.

```js
const worldClock={
  worldStartAtMs: authoritativeWorldStart,
  worldEndAtMs: authoritativeWorldEnd,
  battleStartedAtMs: authoritativeEncounterStart,
  virtualDays: 7300 // 기존 세계 규칙이 정한 고정 가상기간
};
const cost=computeFleetBattleTimeCost(battle,worldClock);
// elapsedBattleMs, virtualElapsedMs (같은 가상기간 비율, 정수 밀리초 올림),
// dueAtMs(최소 결과 효력 시각), withinWorldDeadline.
```

- **싱글/로컬 세계 시계 정지 방식:** 전투 중 세계 시계를 잠시 정지했다면 `timeline:'solo_frozen_clock'`으로 결산 계획을 생성합니다. 최종 항해 함대 hull 결과, `time.advanceVirtualMs`, `settlementKey`를 동일 로컬 상태 갱신으로 반영합니다. 빠른 전투는 즉시 UI에 돌아와도 게임 날짜는 동일 tick만큼 경과해야 합니다. 기존 수동 전투도 이 계획을 사용하면 같은 시간 규칙이 적용됩니다. 이미 시간이 실시간으로 흘렀다면 또 시간을 가산하지 않습니다.
- **멀티/서버 UTC 방식:** `timeline:'persistent_utc'`로 계산하면 shared 세계 시계가 이미 흐르기 때문에 `advanceVirtualMs:0`. 대신 서버 UTC가 `battleStartedAtMs+elapsedBattleMs`에 도달하기 전에는 시간 미도래로 확정 거절. 빠른 결과를 브라우저에서 계산해 즉시 승리/보상/항해 진행 재개로 사용하면 안 됩니다. 실제 운영에서는 서버가 결과를 계산/예약하고 해당 참가자를 완료 시각까지 전투 중 상태로 유지해야 합니다. 종료 기한 이후의 신규 결과 반영도 거절합니다.
- 세계가 끝나기 전 잔여 시간이 50 tick(5초) 미만이면 신규 전투 시작을 거절하는 정책을 권장합니다. 아니면 `maxTicks=Math.min(기존 제한, Math.floor(잔여 실제 ms/100))`로 최초 서버 승인 설정을 내리고 실행합니다. 이 후보의 결산 계획은 세계 기한을 넘긴 전투 결과를 그대로 보상하지 않습니다.

```js
const plan=planFleetBattleSettlement(battle,weather.ships,{
  // 싱글 로컬이면 solo_frozen_clock, 미래 서버 권위면 persistent_utc
  timeline:'solo_frozen_clock',
  ...worldClock,
  trustedNowMs: authoritativeNow,   // 서버 경쟁에서 UI가 보낸 시간 금지
  appliedBattleIds: trustedSettlementLedger
});
if(!plan.alreadyApplied){
  // 원자적 적용 필요한 단일 효과:
  // 1) weather.ships = plan.fleet // 실제 hullMilli + suppliesMilli 손실 모두 반영
  // 2) 로컬 정지 세계면 gameWorldVirtualMs += plan.time.advanceVirtualMs
  // 3) settlementLedger에 plan.settlementKey 저장
  // 세 가지를 함께 commit하거나 실패 시 전체 보류.
}
```

빠른 전투의 기존 `applyFleetBattleResultToVoyage` 직접 호출은 timed settlement 필요 오류로 거절합니다. 동일 결산 영수증 재호출은 시간 가산 0, 이미 적용된 hull 상태 일치도 확인합니다. 영수증이 있는데 hull/보급 미반영 또는 결과만 적용하고 영수증 없는 상태는 거절합니다. 이 함수는 계획만 반환하는 순수 로컬 후보이므로 실제 원자적 저장과 신뢰된 영수증은 호출자(미래 서버)가 구현해야 합니다. 실제 클라이언트는 자체 계산한 결과를 인증된 운영 API로 제출해 바로 반영하면 안 됩니다.

추가 검증: 기존 13개 테스트를 보존하고 9개 추가, 총 **22/22 통과**. 600 tick 제한/미종료 null, 수동 전투와 같은 tick 비율, 명시 PvP 거절, 진행 중 모드 바꾸기 거절, 빠른 실제 선체 손실과 승패(시드 예시 12개 중 8승/4패), 동일 시드·chunk 재현성, 싱글 1회 시간 비용/영수증 재적용 시 0, persistent 최소 효력 UTC 이전/세계 마감 이후 거절, 동일 활동 tick 공급 소모·바닥 보급 0·종료 후 멈춤·보급/시간 중복 결산 차단.

로컬 가속 세계 1실제초=1게임시간(3600배)을 쓸 경우 시간 입력은 **절대 시각이 아니라** `worldEndAtMs-worldStartAtMs=virtualDays*86400000/3600`의 세계 기간으로 고정합니다. 예: 가상 7일이면 실제 세계 지속 168,000ms. 100ms 전투 tick은 동일한 360,000ms 가상 경과를 뜻하며 수동/빠른 전투 모두 같은 계산입니다. 모드 변경이나 부정확한 반올림으로 자유 시간/자원을 얻지 않도록 보수적 기한과 결산 영수증을 유지해야 합니다.

## 직접 NPC 전투 실시간 자동 지휘

빠른 전투와 별도입니다. 직접 전투 화면에서 다음 버튼을 사용하고, 게임 tick은 항상 기존 수동 루프(100ms)로 실제 진행합니다.

```js
battle=applyFleetBattleCommand(battle,{type:'auto',seq:battle.commandSeq+1,enabled:true});
const view=getFleetBattleView(battle); // view.auto === true
// OFF:
battle=applyFleetBattleCommand(battle,{type:'auto',seq:battle.commandSeq+1,enabled:false});
```

ON은 살아 있는 플레이어 함선 모두의 추상 게임 AI 행동을 각 일반 tick에서 처리합니다. 빠른 전투와 동일한 게임 규칙/시간/보급/HP/부위 피해·시드 판정이지만 tick을 건너뛰지 않습니다. 선박 선택(select)만 하면 자동전투를 유지해 정보를 볼 수 있습니다. 유효한 직접 조작(move, helm, attack, defend, retreat, hold, formation)을 입력하거나 OFF하면 자동을 해제하고 기존 자동 명령을 멈춥니다. 선택한 직접 명령 대상 이외의 함선은 hold. 해제는 HP, 부위 조건, 보급, 게임 시각, cooldown을 리셋하지 않습니다. manual NPC 전용, PvP 자동과 실제 서버 멀티는 미지원. 빠른 NPC 모드에서는 자동 토글/수동 조작을 거절합니다.

## 실제 게임 피격 표시, 부위 치명타/파괴 및 이어지는 부위 디버프

모든 부위 판정은 실제 조준/무기/실물 선박 모델이 아닌 시드 기반의 임의 오락 단위입니다.

- action_hit 이벤트: shipId,targetId,damageMilli,hullLossMilli,rolledDamageMilli,zone,critical,partLossMilli,partRemainingMilli. damageMilli와 hullLossMilli는 같은 실제 차감 선체 값(1000분의1 게임포인트). 동시에 여러 공격을 받아 선체가 먼저 고갈된 경우 나머지 event는 0 또는 남은 선체만큼만 표시. rolledDamageMilli는 추상 게임 계산의 상한 전 값입니다.
- zone: hull(선체)/sail(돛)/steering(조타 장치). 시드로 임의 선택. critical은 오락용 임계 판정 여부. hull zone의 partRemainingMilli는 null, 그 외 0~100000. UI는 실제 차감 값만 표시하고 0 손실의 이벤트를 추가 피해로 표시하지 않습니다.
- part_destroyed: shipId,zone,conditionMilli:0. sail/steering 조건이 양수→0이 된 바로 그 tick에 1회만 발생. 이후 같은 부위를 다시 피격해도 부위 파괴 이벤트 재생성 없음. UI에서는 파괴 이벤트 우선 강조 및 지속적인 파괴 상태 표시 가능. collision에는 두 함선 각각의 실제 차감 shipAHullLossMilli,shipBHullLossMilli도 있습니다.
- getFleetBattleView(battle).ships[i].parts = {sailMilli,steeringMilli}; 범위 0~100000, 0=파괴. modifiers = {moveMultiplier,turnMultiplier}, 각각 최소 0.25/최대1의 임의 게임 디버프이며 실제 전투 이동/조타에서 적용합니다. 피격 시 이벤트만 표시하고 움직임은 동일한 가짜 상태가 아닙니다. 부위 0이라도 최소한의 오락용 조작 가능성을 남겨 소프트락 방지.
- 같은 tick에서 행동을 먼저 결정하고 대상별 이전 선체·부위 조건을 한 번만 차감 예산으로 사용합니다. 각 이벤트에 실제 배분 손실을 기록한 후 대상별 합산 손실 1회 적용. 음수, 초과 차감, 중복 침몰/파괴 없음. 자동·빠른·직접 같은 엔진입니다.

### 항해 복귀 및 다음 전투의 부위 조건

날씨/항해 함선 스키마는 변경하지 않고 별도의 실제 부위 조건 ID 맵을 유지합니다.

```js
// 최초 전투(모든 함선 intact)만 partsById 생략 가능. 그 뒤 항상 보존 맵을 전달.
const initialFleet=prepareBattleFleetFromVoyage(weather.ships, partsById);
battle=createFleetBattle({battleId:crypto.randomUUID(),seed:17,playerFleet:initialFleet});
// 종료 후 직접/빠른 공통 결산:
const plan=planFleetBattleSettlement(battle,weather.ships,{
  timeline:'solo_frozen_clock',...worldClock,trustedNowMs,
  appliedBattleIds: trustedSettlementLedger,
  partsById
});
if(!plan.alreadyApplied) {
  // 실제 원자 상태 적용: hull+supplies + 별도 partsById + time + 영수증
  weather={...weather,ships:plan.fleet};
  partsById=plan.partsById;
  // gameWorldVirtualMs += plan.time.advanceVirtualMs;
  // trustedSettlementLedger.push(plan.settlementKey);
}
// 항해에서의 오락용 지속 디버프 표시/적용:
// const modifiers=fleetBattlePartModifiers(partsById.flagship);
```

partsById 정확한 형태: {flagship:{sailMilli,steeringMilli},escort_1:{...},escort_2:{...}}. 각 ship ID 일치와 범위 검증. result.playerFleet[i].initialParts/parts와 merge 반환 initialPartsById/partsById를 보존합니다. hull·보급·부위 조건이 전체 최초 조건 또는 전체 완료 조건과 일치해야 합니다. 재결산 영수증이 존재할 때는 최종 세 종류가 모두 일치해야 하며, 파괴 부위가 있는 상태의 재결산은 최종 partsById를 명시해야 합니다. 한 번 부위 파괴 이후 다음 전투 시작 시 이전 partsById를 그대로 전달해야 하며, 기본 정상값으로 새로 초기화하면 안 됩니다. 실제 수리는 별도 검증된 항구 수리/비용/시간 명령을 통해 조건을 올리는 후속 구현입니다. 이 엔진이 자동 복구하지 않습니다. 이전 부위 기능이 없던 로컬 버전의 저장 상태만 호환상 intact 기본값으로 해석합니다. 실제 서버 신뢰 경계에서 임의 client 저장은 허용하지 않습니다.

기존 22개 회귀와 6개 신규 회귀(실시간 auto on/off, 동일 quick tick, 과대피해 표시 방지, 치명타/1회 파괴, 실제 이동·조타 약화, 다음 전투 부위 조건 유지) 총 28/28 통과. PC/모바일 렌더러와 운영 서버는 아직 독립 검증되지 않았습니다.
