# 개발 스펙: 기능별 소스 배치와 실험 경로 정리

- 작성일: 2026-12-10
- 상태: 사용자 승인에 따라 구조 구현 완료. 실제 검증 범위는 [구조 정리 검증](../REPOSITORY_LAYOUT_VALIDATION.md)을 따른다.
- 요구: 루트에 노출된 엔진·테스트와 실험명 아래 제품 코드를 기능 단위로 찾기 쉽게 정리한다.
- 근거: 현재 원격 78개 파일, package.json·manifest·빌드·모듈 의존 관계를 읽어 확인했다.

## 기준선의 요구와 갭

| 기준 | 현재 근거 | 목표와 선택 |
| --- | --- | --- |
| AC-1 | 루트의 engine.js, engine.test.cjs, face-auto.mjs, face-geometry.mjs, renderer.js | src 아래 기능별로 이동하고 테스트는 대상 모듈 옆에 유지 |
| AC-2 | single-image-check의 gestures·math·renderer·템플릿은 실제 패널에서 사용 | 실험명을 제거하고 touch 기능으로 편입 |
| AC-3 | auto-check에는 제품 실행에 필요한 MediaPipe 자산이 준비됨 | SDK·WASM·모델은 vendor/mediapipe로 분리 |
| AC-4 | extension 안에 제품 UI·빌드·fixture·데모가 섞임 | 제품·개발 스크립트·로컬 모의 환경을 구분 |
| AC-5 | HTML·ES module·manifest·fetch와 빌드 복사 목록이 현재 경로에 의존 | 호출자·소비 경로를 함께 갱신하고 실행 동작을 유지 |

이번 작업은 탐색 구조와 경로 계약 변경이다. 새 기능·프레임워크·모듈 형식 변경은 포함하지 않는다.

## 제안 구조

```text
.agents/skills/             기존 개발 스킬
src/
  touch/                   반응 엔진·제스처 판정·터치 표시
    engine.js
    engine.test.cjs
    gesture-math.mjs
    gesture-math.test.mjs
  character/               얼굴 검출·기하·사진 배치·표정 정렬
  scene/                   대사 읽기·지문 반응·장면 HTML/CSS
  zeta/                    실제 제타 DOM·입력·전송·통신
  app/                     패널·content script·background 진입점과 조립
extension/
  manifest.json            Chrome 확장 메타데이터
assets/
  characters/              준비한 기본·미소 이미지와 pack 설정
  backgrounds/             배경 이미지와 출처 기록
vendor/mediapipe/           준비 스크립트로 받는 자산, Git 제외
demos/                     가짜 대화창·예시 답변·모의 통신
scripts/                   자산 준비·빌드
docs/                      기획·설계·검증
```

각 기능의 단위 테스트는 같은 폴더에 둔다. 공통 통합 테스트가 실제로 생길 때만 별도 tests 폴더를 검토한다.
최상위에는 README·package.json·ignore·출처/라이선스 안내를 남긴다.

## 책임과 의존성 검토

| 실제 책임 | 제안 위치 | 지킬 경계 |
| --- | --- | --- |
| domain: 스프링·제스처 수학·얼굴 기하·읽기 정책·지문 판정 | touch, character, scene의 순수 모듈 | 시간·좌표·문자열을 인자로 받고 DOM·Chrome·SDK를 import하지 않음 |
| application: 지문 재생 상태·중복·방/대상 변경 | scene의 NarrationSession | present/clear port를 사용하며 렌더러를 생성하지 않음 |
| adapters: NovelView·GestureDemo·renderer·사진 표시 | scene, touch, character의 UI/표시 모듈 | 판정은 순수 정책을 소비하고 재정의하지 않음 |
| infrastructure: 얼굴 SDK·제타 DOM·Chrome 통신 | character의 검출기, zeta | SDK와 DOM 자료를 내부 계약으로 변환 |
| bootstrap: 생성·주입·시작 | app | 실행 환경별 조립을 모으되 제품 정책을 새로 넣지 않음 |

기능별 폴더가 계층 자체는 아니다. composer.js에는 정책·상태·DOM이, panel.mjs에는 UI·외부 연동·조립이 혼재한다.
이번 경로 이동은 그 혼재를 해결하지 않는다. 기존 경계는 보존하고 책임 분리는 별도 과제로 판단한다.
utils/core 폴더로 이름만 옮기거나 파일마다 새 추상 계층을 만들지 않는다.

## 구현 단위와 전환

1. touch·character와 인접 테스트를 옮기고 모든 import·HTML 참조·빌드 복사 소비자를 동시에 갱신한다.
2. scene·zeta·app과 manifest의 진입 경로를 정리한다. content script 실행 순서와 전역/CJS/ESM 호환을 보존한다.
3. demos·assets·vendor·scripts를 정리하고 URL/fetch·자산 해시 목록·ignore·README와 스킬 조사 지도를 갱신한다.

각 커밋은 변경된 경로의 생산자·소비자와 해당 검증을 포함한다. 중간 상태도 테스트·빌드가 가능해야 한다.
파일 이동은 Git의 rename 인식과 실제 diff로 검토한다. 독립 논리 변경을 함께 넣지 않는다.
커밋/PR은 약 1,000줄 안팎으로 분할하고, 원자적 경로 갱신 때문에 초과한다면 분리하지 않은 이유를 기록한다.
빌드 출력의 최상위 dist/extension과 npm 명령은 유지한다. 내부 상대 경로는 새 배치에 맞춰 명시적으로 복사한다.

## 검증과 문서 반영

- AC-1–4: 원격/로컬 파일 지도와 소스 목록으로 새 위치·누락·중복을 확인한다.
- AC-5: npm test의 81개 제품 검사, 자산 해시, npm run build를 확인한다.
- 빌드 산출물의 manifest·HTML·ES module·동적 import·fetch·이미지 경로가 실제 파일로 이어지는지 검사한다.
- 로컬 데모에서 준비한 이미지 로드→읽기→직접 전송→고정 답변/표정→복귀를 확인한다.
- 설치된 Chrome의 장면 열기·SDK 로드·원문 읽기·터치/입력 준비를 확인한다. 실제 서버 왕복 미검증은 유지한다.
- README 설치·구현 구조, 개발 문서, pjt-dev-spec 조사 지도, 외부 자산 안내를 새 경로로 갱신한다.

각 이동 단계에서 기존 81개 검사·빌드·산출물 경로 검사를 실행했다. 브라우저·실제 제타 검증의 범위는 별도 검증 기록을 따른다.
