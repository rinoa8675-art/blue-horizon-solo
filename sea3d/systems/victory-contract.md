# 푸른 수평선 게임 승리 목표 연동 계약 (독립 로컬 후보)

## 구현 사실과 범위

- 개발 대상: `rinoa8675-art/blue-horizon-solo`.
- 확인한 GitHub 기본 브랜치 원본: `sea3d/main.mjs` blob `c620a6a872bcebad07902ebc360e091fcb663f5f`, `sea3d/simulation.mjs` blob `33f16ecd9610ffe4035195f70531e69bc6c052ef`. 확인 시점 원본은 선박 이동·좌표·대형·맵 표시 및 적 선박의 시각 시험만 구현되어 있었습니다. 실제 상점 원장·최초 발견 등록·전투 판정이 보인 것은 아닙니다. 별도 개발방의 아직 게시되지 않은 변경은 확인하지 않았습니다.
- 이 결과는 `victory.mjs`, `victory.test.mjs`, 이 문서의 독립 후보입니다. 기존 main/렌더러/전투/지도 데이터 및 GitHub를 수정하지 않았습니다. 실제 게임 UI와 서버 미연동 상태이며 완료한 게임이나 운영 멀티 API라고 표시하면 안 됩니다.

## 목표 네 가지

| ID | 목표 | 점수 원칙 |
|---|---|---|
| wealth | 재산 | 검증된 가상 금화 잔액. V6 `economy_balance`와 동일 개념. 미판매 화물 평가액·실제 금전·임의 점수는 제외. |
| discovery | 발견 | 기본 per_player: 각 참가자가 검증된 장소를 처음 방문하면 1점. 다른 참가자의 첫 방문도 독립적으로 1점, 본인의 반복 방문만 0점. V6 계약과 동일. 선택 world_first는 전역 최초 1명에만 수여하는 별도 개척자 규칙 후보. |
| trade_profit | 실제 교역 수익 | 실제 체결된 순매도 대금에서 그 수량의 FIFO 매입 원가를 차감한 누적 손익. 구매만 해서는 0점, 순손실은 음수, 임의 잔액 증가·초기 무료 물품·미체결 주문 제외. |
| naval_power | 해상 세력 | 현재 소유·운용 중인 검증 선박의 선급 기본 전력 × 선체 상태 비율(정수 내림) + 현재 지배 중인 항구의 승인 전력. 파괴/비운용 선박과 이미 잃은 항구는 0점. 중복 소유/반복 정복 점수 누적 없음. |

싱글: 시작 시 선택 목표, 기간, 목표 기준값이 고정됩니다. 기한 종료시 실제 점수가 기준 이상이면 승리, 미만이면 패배. 중간 달성은 표시할 뿐 임의 조기 종료 없음. 목표 기준은 출시 전 원본 게임 경제/지도/전투 설계와 밸런스 검증을 통해 확정해야 합니다. 테스트는 가상금화 1,100/개인별 최초 방문 2곳/실현 교역 이익 100/해상 전력 120의 예시 기준으로 각 실제 승리 변화를 확인했을 뿐 실제 플레이 소요시간/난이도 정량 검증은 아닙니다.

장기 경쟁: 2~8인. 등록 후 전원이 목표·7일/30일 기간에 투표하고 준비하면 자동 시작, 방장 특권 없음. 목표와 기간 각각 다수결이며 동률은 정해진 선택지 순서. 시작하면 멤버/목표/기간 고정, 중간 접속 해제나 기기 종료는 게임 시간 중지/탈퇴 처리 아님. 정해진 기한이 끝나면 선택 목표 최고 점수 승리, 동점 모두 공동 승리. 8명이 입장 가능하고 9번째 입장 거절. 이 코드는 공유 상태를 모의한 로컬 계산기이며 실제 8인 네트워크 플레이가 아님.

게임 시간: 고정 UTC 시작/종료 시각과 같은 가상 기간(예시 7,300일)으로 `worldDay = worldStartDay + floor(clamp(elapsed/(end-start),0,1)*virtualDays)`. 7일 방은 실제 하루에 가상 1,042일(내림), 30일 방은 243일. 절반 시점의 가상 날짜 동일. 서버 권위 시각 또는 로컬 테스트의 명시적 가상 시각만 사용. 프레임률이나 참가자의 PC 시계에 따라 경쟁 결과를 바꾸지 않습니다.

## 통합 동작

```js
import {
  createVictoryMatch, applyVictoryLobbyAction, applyVerifiedVictoryEvent,
  advanceVictory, getVictoryView, restoreVictoryState
} from './systems/victory.mjs';

// 실제 게임의 검토된 장소/아이템/선급/항구 및 목표치 규칙에서 생성.
// 아래는 테스트용 데이터이지 최종 밸런스가 아님.
const profile={
  mode:'solo', capacity:1, durationChoices:[7,30], discoveryMode:'per_player',
  worldStartDay:1000, virtualDays:7300, initialBalance:1000,
  soloTargets:{wealth:1100,discovery:2,trade_profit:100,naval_power:120},
  discoveryIds:['lisbon','ceuta','cape'],
  tradeItemIds:['spice','silk','food'],
  ports:[{id:'lisbon',power:40},{id:'ceuta',power:60}],
  shipClasses:[{id:'sloop',power:50},{id:'frigate',power:100}]
};
const actorId='local-captain';
const start=Date.now(); // 로컬 싱글용; 서버 경쟁에서는 신뢰된 서버 UTC 사용
let v=createVictoryMatch(profile,{matchId:crypto.randomUUID(),nowMs:start});
v=applyVictoryLobbyAction(v,{type:'register'},{actorId,nowMs:start});
v=applyVictoryLobbyAction(v,{type:'vote',goal:'trade_profit',durationDays:7},{actorId,nowMs:start});
v=applyVictoryLobbyAction(v,{type:'ready',ready:true},{actorId,nowMs:start});
// 경쟁 모드 capacity 2..8이면 모든 참가자가 register/vote/ready 해야 자동 시작.

// UI에서는 현재 선택·점수·남은 시간/결과만 읽는다.
let view=getVictoryView(v,{actorId,nowMs:Date.now()});
```

실제 로컬 게임 reducer가 거래/발견/함대/항구 상태를 **먼저** 검증·확정한 후 결과에 맞춰 다음 이벤트 중 하나를 전달합니다. 예시 값만 반환하는 가짜 UI는 금지합니다.

```js
// 예: 로컬 상점 reducer의 정확한 체결 결과부터 전달
v=applyVerifiedVictoryEvent(v,{
  seq:v.eventSeq+1,kind:'trade_buy',revision:1,
  portId:'lisbon',item:'spice',qty:2,netAmount:100,balanceAfter:900
},{actorId,nowMs:Date.now()});
// 이후 서버/로컬 reducer에서 실제 목적지 도착·판매 체결 뒤:
v=applyVerifiedVictoryEvent(v,{
  seq:v.eventSeq+1,kind:'trade_sell',revision:2,
  portId:'ceuta',item:'spice',qty:2,netAmount:220,balanceAfter:1120
},{actorId,nowMs:Date.now()});
view=getVictoryView(v,{actorId,nowMs:Date.now()}); // 실제 실현 손익 120

// 저장은 전체 JSON, 로컬 복구 시 구조 검사.
const save=JSON.stringify(v);
v=restoreVictoryState(save);
v=advanceVictory(v,Date.now());
```

이벤트 정확한 스키마:

| kind | 필드(seq, kind 공통) | 신뢰 경계 |
|---|---|---|
| wallet | revision, balance | 확정된 가상 원장 스냅샷. 증가만으로 교역 수익 증가 없음. |
| trade_buy/sell | revision, portId, item, qty, netAmount, balanceAfter | 실제 체결 수량·순결제/순수령액·원장 버전·잔액. 기존 잔액과 실제 차액 확인. |
| discover | placeId | 실제 검증된 장소 방문 이벤트. 기본 계정별 최초 1점; world_first를 명시한 후보 규칙에서만 전역 첫 수여. |
| fleet | revision, ships:[{shipId,classId,hullBps,active}] | 실제 소유 함선 스냅샷. hullBps 0~10000 (1/10000). class 전력은 승인 규칙에서 계산. |
| port_control | portId, controlled | 실제 점령/상실 판정 결과. 다른 플레이어의 점령이면 소유자가 바뀜. |

- 모든 상태 전이는 새로운 상태를 돌려주고 원본 불변. 실패 시 기존 상태 유지. 이벤트 전역 seq는 연속 증가, 개별 원장/함대 revision 엄격 증가. 재전송·역순·기한 이후 이벤트 거절, 비숫자/음수 잔액/범위 초과/중복 선박/허위 장소/미획득 상품 과매도 등 차단. 현재 경쟁 반환값은 순위 및 참가자별 선택 점수만 제공, 다른 이용자의 원장/선박 세부 목록 노출 안 함.
- FIFO 매입 원가: 부분 판매 시 BigInt 정확 정수 원가 배분 및 마지막 잔량에서 나머지 정산. 추적 가능한 실제 매입 로트만 수익 인정. 초기 지급/노획 화물 판매가 혼합되어 별도 원가로 분리할 수 없는 경우 교역 수익으로 반영하지 말고 실제 확정 잔액만 wallet으로 동기화해야 합니다. 출발·도착·판매의 허위 판정은 외부 권위 reducer가 거절해야 합니다.
- 신규 로트 최대 512개/사람, 함선 24척/사람, 장소 512개(기본 계정별 최대 8×512개 고유 방문 기록), 항구 64개, 품목 64개. 재산/순손익 ±1조 범위, 수량 최대 100만. 경합은 단일 공유 상태의 동시성 제어 이후 처리합니다. 이 모듈 자체는 동시 저장/트랜잭션을 구현하지 않습니다.

## FableMeld V6 연동과 검토 경계

공식 후보 계약: https://fablemeld.com/games/api-docs.html 및 https://fablemeld.com/games/openapi.json 의 `x-fablemeld-private-persistent-world-child-contract`. 장기 월드 서버의 `wealth/economy_balance` 및 `discovery` 계약을 존중합니다. 현재 V6 discovery는 계정별 최초 방문 1점·재방문 0점 계약입니다. discoveryMode를 생략하면 per_player가 기본이며, 프로필 생성 시 고정합니다. 별도 검토된 world_first(개척자) 규칙은 명시적으로 선택할 때만 전역 최초 한 명에게 수여합니다. 전역 최초 판정, 실현 교역 원가 손익, 해상 지배 점수의 운영 서버 API는 별도로 구현·검증해야 합니다. 이전 시험판에서 모드 없이 전역 독점만 기록된 저장 데이터는 누락한 타인 방문을 복구할 수 없으므로 실제 경쟁 데이터로 마이그레이션하지 않습니다.

운영 멀티에서 이 파일을 브라우저 신뢰 경계로 쓰면 안 됩니다. 브라우저의 로컬 JS/저장은 조작 가능합니다. 운영 게임의 클라이언트에서는 서버가 제공하는 확정 목표·시각·목표 점수·승리 결과만 그립니다. 승인된 부모창의 공식 요청/응답과 권한 검증을 사용하고 직접 HTTP/토큰/세션·임의 점수 업로드 금지. 향후 서버는 참가 권한/manifest/원본 상태/실제 체결·도착·참가자별 최초 방문·선박 소유·점령 결과와 연속 seq를 같은 durable transaction에서 검증/반영해야 합니다. 7일/30일 유저 테스트 및 온/오프라인 실제 복귀 테스트가 필요합니다.

## 검증 로그

`node --check sea3d/systems/victory.mjs`
`node --test sea3d/systems/victory.test.mjs`

13개 테스트: 네 목표의 싱글 승리/실패 (예시 밸런스), 실제 매수·매도 FIFO·손실·위조 입력, 기본 참가자별 최초 방문 각 1점 및 반복 0점, 명시적 world_first 전역 첫 수여, 선체 상태·항구 지배·중복 함선 차단, 2~8인 등록 및 9번째 거절, 호스트 없는 다수결/자동 시작, 7/30 실제기간 비율, 저장 복원·기한·동점 및 8인 교역 이익 최고 승리 조건. 실제 원본 UI/서버 연동은 아직 미검증입니다.
