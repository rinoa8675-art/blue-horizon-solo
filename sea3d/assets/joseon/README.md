# 푸른 수평선 · 조선 선박 3D 외형 후보
**순수 게임용 원본 스타일 모델 / 2026-12-28 / 별도 자산 후보**

## 무엇이 들어 있는가
- `geobukseon_lod0.glb`, `geobukseon_lod1.glb`: 거북등 모양의 덮개, 장식용 용머리, 두 돛, 해상에서 읽히는 청록/주홍 실루엣.
- `panokseon_lod0.glb`, `panokseon_lod1.glb`: 2층 선체, 개방형 높은 상갑판, 전통 지붕을 연상시키는 작은 개방형 누각, 짙은 옻색·황토색의 장식.
- 고해상도(LOD0) 원본 Blender 편집 파일 2개 및 독립 Python 생성 스크립트.
- 실제 내보낸 GLB를 Blender에 재수입해 촬영한 이미지 2개, 색상표와 모델 검증 결과 JSON.
- 파싱 검증 스크립트 `validate_glb.mjs`는 현재 게임의 vendored Three r170 GLTFLoader를 받아 파일을 직접 로드하고 검사한다.

## 엔진 적용 조건
- 좌표는 Three/glTF 기준 **bow -Z, Y up, 물 위 기준 높이 Y=0**, root 원점은 물선 중앙 부근.
- 게임 art units. 거북선 LOD0 길이 약19.31, 판옥선17.78. 기존 약18의 시각 스케일에 맞춰 필요 시 `18 / bbox.size.z` uniform scale. **현재 원점이 물선이므로 최저점(minY)을 0으로 올리지 않는다.** 높이는 현 엔진의 물선에 맞춘다.
- `GLTFLoader().loadAsync(localSameOriginPath)`로 로드, 프로젝트 기존 low/high 설정에 따라 LOD1/0을 선택. 모델 로드 실패하면 원래 시각 모델 유지. bbox는 장식/돛을 포함하며 전투나 충돌 또는 항해 판정에 쓰지 않는다.
- 3 material primitives / 모델, 색상을 vertex color로 저장해 외부 이미지·텍스처 요청 0, Draco/KTX2 등 추가 decoder 필요 없음. 4개 파일 모두 1 MiB 미만. LOD1 장거리 및 모바일 권장, LOD0 가까이에서 표시.
- 실제 문화유산 재현·축척·구조·무기 작동·선박 성능 모델은 아님. 게임용 외관만 제작. 물리, 이동, 전투, 시대·구입/연구·지역 조건 및 랭킹은 기존 게임의 별도 시스템에서 결정.
- 별도의 `asset-manifest.json`에 후보 ID·시대 연결 주석·정확한 SHA/용량/삼각형 정보. 시대 gate는 기존 역사 데이터의 권위에 따르며 후보 사진만 보여준다고 해금되지 않는다. 판옥선 1555, 거북선 1592 기준 기존 확장 데이터와 연결하는 안은 역사 시나리오 잠금의 **게임 후보** 값이며, 다른 시대 선택/명시적 가상 모드와 구분한다.

## 출처 및 라이선스
- 국립진주박물관 [2024년 문화가 있는 날 ‘거북선, 판옥선’](https://jinju.museum.go.kr/kor/html/sub03/0301.html?GotoPage=2&mode=V&no=ecf4a753434f5bcc26bc5ad5ac440879) 및 [박물관 보도자료](https://jinju.museum.go.kr/kor/html/sub06/0602.html?mode=V&no=274b862f3ed176bef497f1ced395d438): 두 선형을 시각적·역사적 용어의 참고로 사용. 박물관의 모형 사진·파일·도면은 이 자산에 복사하거나 포함하지 않았으며 비례를 재현하지 않았다. 지붕의 재료·디테일은 사료상 확정 주장하지 않는다.
- 국립국어원 [로마자 일반명사 표기 관련 Q&A](https://www.korean.go.kr/front/mcfaq/mcfaqView.do?mcfaq_seq=8896&mn_id=62&pageIndex=3): 파일 이름 geobukseon 표기 참고.
- 나무·천·청록 장식·용머리·누각·색상·모델 메시 모두 이번 작업에서 생성한 원본 게임 자산. 외부 3D/텍스처/폰트 복사 없음. 프로젝트 사용을 위한 독립 자산 후보로 전달하며, 프로젝트 소유자의 최종 공개 라이선스 결정과 별개로 보관한다.
- Three.js는 기존 프로젝트 vendored 의존성을 검증에 사용했을 뿐 ZIP에 재배포하지 않는다.

## 검증 및 한계
- Blender 4.3.2에서 네 파일을 직접 내보냈고, 실제 GLB 재수입/삼각형 검사 및 LOD0 두 종 이미지 렌더 완료. Blender Cycles (CPU) 기반 미리보기.
- 외부 리소스 0, 3개 primitive, vertex color·normal·유효 좌표, 1MiB 미만, 4/4 Three r170 loader 실제 파싱 검사, 퇴화 삼각형 0을 검사.
- 모델별 SHA256, 삼각형, bbox 등은 build_stats.json 및 three_validation.json 참고.
- 이 자료는 standalone 후보이며 게임 엔진의 기존 main.mjs, 운영 서버, 데이터베이스를 수정하지 않았다.
- 실제 게임 화면에서 렌더 성능/FPS, 모바일 실기기, 8인 룸, 실제 국가·선박 획득에 대한 연동 검증 미수행. 모델용 원본 코드 및 데이터만 전달.

## 재생성
```sh
blender -b -t 6 --python build_joseon_ships.py -- /your/output/folder
node validate_glb.mjs /path/to/blue-horizon/sea3d/vendor
```
검증 스크립트를 실제 내보낸 모델 파일 옆에 복사한 상태에서 실행한다. Blender 파일의 렌더 외관을 위한 프리뷰 바다/광원은 GLB에 포함되지 않는다.
