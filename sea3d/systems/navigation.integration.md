# 푸른 수평선 — 항해 모듈 연결 가이드
독립 유틸리티. 기존 sea3d/main.mjs 및 simulation.mjs는 이 작업에서 변경하지 않음. 외부 네트워크/키/신규 데이터/라이브러리 없음.

## 변경 파일 3개
- sea3d/systems/navigation.mjs : 순수 함수 및 GeoJSON land index.
- sea3d/systems/navigation.test.mjs : Node 내장 test runner, 실제 기존 Natural Earth map 자동 발견 (다른 경로에서는 BLUE_HORIZON_LAND_GEOJSON 지정).
- sea3d/systems/navigation.integration.md : 본 문서.

## 1. 기존 simulation.mjs 연결 예시 (부모가 통합)
현재 state는 latitude, longitude(도)와 heading(라디안)을 사용한다. 기존 steering/sailing/formation/combat/time는 유지한다. 속도 1일 때 약 1.33 km/s 게임 시간으로 환산하면 초기 위도 증가량 .012°/s와 근접. 현실 배 속도가 아니라 게임 이동 속도다.
```js
import {destinationPoint,normalizeBearing} from './systems/navigation.mjs';
const maxGameKmPerSecond=1.33;
const position=destinationPoint(state,normalizeBearing(state.heading*180/Math.PI),
                                state.speed*dt*maxGameKmPerSecond);
state.latitude=position.latitude;
state.longitude=position.longitude;
```
위도는 [-90,90] 밖의 잘못된 입력을 명시적으로 거절한다. 경도는 [-180,180)로 정규화되어 날짜변경선을 넘어도 월드맵 표시가 유지된다. 지형/항구 위치를 계산할 때 단순 경도 빼기 대신 normalizeLongitude(state.longitude-origin.longitude) 또는 greatCircleDistanceKm/initialBearingDegrees를 사용해야 날짜변경선에서 오브젝트가 순간이동하지 않는다. 현재 근해 3D 배경은 Lisbon 중심 고정 연출이므로 세계 항해 지형 위치를 표현하는 별도 변경이 필요하다.

## 2. 지도 로딩·좌표 UI·항해 경고
```js
import { createLandIndex,formatCoordinates,assessAnchorage,NAVIGATION_NOTICE,
         greatCircleDistanceKm,initialBearingDegrees,advanceToward } from './systems/navigation.mjs';
// 기존 fetch('./data/ne_110m_land.geojson') 성공 후 한 번만.
let land=null;
try { land=createLandIndex(data); } catch { /* 지도 없음으로 표시하고 항해 판정 보류 */ }
document.querySelector('#position').textContent=formatCoordinates(state,2,{locale:'ko'});
const destination={latitude:40,longitude:-15};
const route=land?.checkRoute(state,destination)??{status:'unknown',reason:'land_map_unavailable'};
const anchor=assessAnchorage(land,state);
// 화면 안내: route.status 'land_or_coast' / 'likely_water' / 'unknown'
// anchor.status 'land_or_coast' / 'near_coast' / 'offshore_map_water' / 'unknown'
// likely_water 는 지도에서 표본·선분에 육지 경계가 없었다는 뜻이지 안전 판정 아님.
```
- 초기 Lisbon city 38.72,-9.14는 현재 지도에서 land임을 실제 검사로 확인. 항구 UI 유지하면서 게임 배 출항점 별도 설정 권장: 38.65,-9.65는 이 지도에서 water, 대략 13.9 km 해안 거리(near_coast)로 확인. 실제 항구 출입구/정박 가능 지점 아님.
- 목표가 있는 경우 advanceToward(from,to,stepKm)을 이용하면 초과 이동을 막는다. 한 번에 목적지까지 직진하지 말고 먼저 checkRoute를 수행, 막히면 게임 waypoint를 선택. 자동항해 경로탐색은 이 모듈이 제공하지 않는다.
- 수동 이동 충돌 예고: 이동 이전/후 짧은 선분을 검사하거나 일정 간격으로 검사하여 경고. coarse map에서는 도시/좁은 항구/협수로 오판 가능하므로 닻/항구 진입 게이트는 별도 실제 게임 항구 데이터와 룰에 따라 적용. 이 유틸만으로 지상/해상 물리 충돌을 무조건 차단하지 말 것.
- 장거리 route.checkRoute 및 nearestCoastKm는 지도 로딩 후 사용자 선택/저주기 갱신에 사용. 매 프레임 전 세계 항로 검사 금지. 기본 stepKm 15, maxSamples 4096; 제한 넘으면 unknown. 극지 89.9° 초과 및 정반대 지점 경로는 unknown.
- 브라우저 UI에 NAVIGATION_NOTICE와 한국어 고지(게임용 대략적 지도 1:110m, 실제 항법 불가)를 함께 표시. 거리 km는 구면 지구 반지름 6371.0088 km로 계산한다. 위경도 포맷 N/S/E/W 또는 한국어 북위/남위/동경/서경.

## 3. 검증
Node `node --test sea3d/systems/navigation.test.mjs`. 독립 작업 디렉터리에서는 기존 지도 파일 경로를 BLUE_HORIZON_LAND_GEOJSON 환경변수로 지정.
실제 프로젝트 지도 127 polygon 검사 포함 12/12 통과: 날짜변경선, 극점 넘어 이동, antipodal 모호성, 좌표 범위, polygon/hole/MultiPolygon, 좁은 합성 섬의 선분 교차, 제한/오류, 정박 경고, Lisbon·Paris·Tokyo·Antarctica 실제 지도 점 및 대서양/날짜변경선 항로 검증. 대양 가운데 water 또는 육지를 건너는 항로 land_or_coast를 확인.

## 4. 남은 한계
- 1:110m Natural Earth 저해상도 해안선, 평면 위경도 polygon/ring 판정 및 수 km 단위 great-circle 표본+투영 선분 검사. 극지/좁은 협수로/작은 섬/지형 오차 존재. 해안거리 local tangent 근사이며 고위도/장거리에는 부정확. 수심·조석·바람·암초·항만·통항로 없음. 안전 항해나 실제 정박 안내에 절대 사용 금지.
- 모듈 단위 테스트 및 현재 map data 통합 테스트를 완료했지만 기존 3D renderer/state 연결 및 UI 플레이는 부모 통합 작업에서 검증해야 함.

