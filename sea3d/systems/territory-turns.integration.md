# 푸른 수평선 — 도시 통제권 라운드 전략 게임 연결 가이드
로컬 게임 로직 후보. 해상 함대전은 별도 실시간 모드, 도시는 **양측 동시 명령 선택 → 결과 공개 → 다음 라운드**의 느린 전략 모드. 현실 공격·무력·무기·군사기술 묘사는 없으며 충성/지원/신뢰/정비 같은 가상 점수만 사용한다. 기존 main/index/style, 항해/전투/economy 코드는 변경하지 않음.

## 신규 3개 파일
- territory-turns.mjs: 결정론적 라운드 engine / 로컬 봉인 입력 / 결과 계약 / 저택 NPC context
- territory-turns.test.mjs: Node 내장 test runner, 13개 테스트
- territory-turns.integration.md: 이 가이드

## 1. 게임 화면 연결
현재 도시 owner, 버전, 양측 가상 자원을 economy/world layer에서 조회해서 contest를 만든다. seed 및 maxRounds는 명시적. contestId는 모든 경쟁에서 고유해야 한다. 이 로직 자체는 세계 데이터에 쓰지 않는다.

```js
import {createTerritoryContest,createRoundCollector,availableOrders,createTerritoryResult,
        planTerritoryResultApplication,territoryEstateContext} from './systems/territory-turns.mjs';

let state=createTerritoryContest({
 contestId:'local-lisbon-001',territoryId:'lisbon',ownershipVersion:'v1',
 seed:123456,maxRounds:8,
 challenger:{factionId:'blue',resources:20,support:50,trust:50,readiness:50},
 incumbent:{factionId:'gold',resources:20,support:50,trust:50,readiness:50}
});
const input=createRoundCollector(state,{openedAt:0,deadlineAt:30000});
const myChoices=availableOrders(state,'challenger'); // 비용과 가능 여부
input.submit('challenger',{order:'support'},1500);
input.submit('incumbent',{order:'negotiate'},2000);
// 상태는 제출 여부만 표시하며 미공개 명령을 보여주지 않는다.
const next=input.resolve(2001); // 두 명이 제출하지 않고 시간이 남았으면 null
if(next) state=next; // 다음 라운드 입력창은 새로운 collector 생성
```
기본 라운드 8, 선택 가능 1~12. 지원/신뢰/정비는 0~100, 자원 0~9999 정수. 게임 수치 및 seed/round에 따라 결정론적으로 처리되며 어느 쪽 프론트엔드가 먼저 또는 나중에 호출하더라도 결과는 동일하다.
- defend (방어/안정화, 2): 준비 점수 유지/상승
- negotiate (협상, 3): 신뢰 및 지원
- support (지원, 5): 지역 지지
- petition (외교 요청, 3): 시민 의견 수치
- rest (정비, 0): 준비/추상 자원 1 복구
- withdraw (후퇴, 0): 즉시 경쟁 종료. 상대도 비용을 사용하지 않음.
명령 및 지출은 양측 이전 라운드 스냅샷으로 먼저 검증한다. 동일 라운드에서 재선택 금지. 입력 객체의 추가 필드는 거절한다. 만료까지 미제출하면 rest 처리하고 history에 timeout 표시. 완료 결과는 challenger / incumbent / draw이며 종료 원인은 threshold, round_limit, withdrawal, both_withdrew. 동률은 기존 통제권 유지.

## 2. 세계 소유권 적용 경계
```js
const result=createTerritoryResult(state); // 완료 전 호출은 오류
const decision=planTerritoryResultApplication(result,{
  territoryId:current.id,ownerId:current.ownerId,
  ownershipVersion:current.version,appliedResultIds:ledger.resultIds
});
if(decision.status==='ready'){
  // 여기서만 world/economy 레이어에 결과를 전달.
  // 원자적 조건부 버전 체크 + resultId 기록 + 비용/소유권 적용은 별도 서버 책임.
}
```
반환 status: ready, wrong_territory, ownership_conflict, already_applied. resultId=territory:<고유 contestId>. ownerChanged=false(동률/기존 보유자 승리)도 중복 기록을 막기 위해 ledger에 소비 기록. plan은 기존 owner/버전이 동일한지 검사하나 직접 업데이트하지 않는다. 지속 월드에서는 원자 트랜잭션 내에서 contestId uniqueness, expectedOwner, expectedOwnershipVersion, ledger result unique 제약, 비용 예약/사용 정산을 확인한다. 이미 기록되면 재적용 금지.
가상 자원은 round snapshot 내 게임 수치이며 실제 economy 세계 잔액이 아님. 실제 economy 연동 시 경쟁 시작 전 자원 예약, 완료 결과 상태/round history와 비교 및 정산 정책은 economy 팀이 결정해야 한다. 로컬 결과를 그대로 신뢰하는 방식은 금지.

## 3. 점령 지역 저택·NPC
```js
const context=territoryEstateContext({
 territoryId:current.id,ownerId:current.ownerId,
 viewerFactionId:player.factionId,ownershipVersion:current.version
});
```
owner_estate면 저택 관리인(개요/예산), 항구 서기(항구 기록/서비스), 지역 대표(지역 현황/지원), 교역 연락관(시장/거래 요청) 메뉴 선언. visitor는 지역 현황 열람만 제공. 이 반환은 UI 선언형 데이터로만 사용하며 실제 기능을 실행할 권한을 부여하지 않는다. 계정 신원, 현재 owner, 버전, 자원은 각각 별도 세계/economy 서버에서 다시 검증해야 한다.

## 4. 향후 멀티플레이 / 장기 지속 월드
현재는 로컬 엔진 후보이며 보안 경계가 아니다. JS closure 내부 명령 미노출은 일반 UI의 선입력 비공개 편의일 뿐 다른 클라이언트나 변조 도구에 대한 보안 기능이 아님. 로컬 seed는 재현 가능하지만 암호학적 난수/공정성 인증이 아니다. 멀티플레이에서는 서버가 세션 인증/측별 권한, contest snapshot/seed, deadline과 clock, 각 측 명령의 비공개 저장/중복방지, 최종 deterministic resolver, 재시작 복구, 리소스 예약, 소유권 CAS 및 ledger를 담당하는 실제 구현이 필요하다. 사용자별 입력 노출, 리플레이, 재연결, 병렬 경쟁, 동시 소유권 변경 테스트도 서버 단계에서 실시. 현재 서버 권위 동작 또는 운영 배포는 미구현.

## 5. 검증 명령
`node --test sea3d/systems/territory-turns.test.mjs`
13/13 통과: 유효성/범위, 자원 비용, 동일 seed와 round, 순서 독립성, snapshot 격리, 봉인 선택, timeout, 후퇴/동률/승패/최대 라운드, history, 결과 재사용/ownership conflict, NPC context. 실제 화면에서는 통합 후 사용자 조작/타이머/화면 전환 추가 검증 필요.

