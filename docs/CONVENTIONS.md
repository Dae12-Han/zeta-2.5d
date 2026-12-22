# 개발·커밋 컨벤션

이 문서는 코드 작성, Git 작업, 버전 관리와 검증에 적용하는 공통 기준입니다. 기존 코드의 작성 형식과 앞으로 적용할 권장 사항을 구분합니다. 사용자 지시가 우선합니다.

## 커밋 메시지

[Conventional Commits 1.0.0](https://www.conventionalcommits.org/ko/v1.0.0/)을 바탕으로 **영문 소문자 타입·scope + 한국어 설명**을 사용합니다. 공식 규격에서 scope는 선택 사항이지만, 이 프로젝트에서는 일반 개발 커밋에 scope를 작성합니다. Git이 생성하는 merge·revert 메시지는 예외로 둡니다.

```text
type(scope): 변경 내용

변경이 필요했던 이유와 중요한 동작·설계 차이

검증: 실제 실행한 검사와 결과 또는 미실행 사유
```

제목은 한 가지 변경을 구체적으로 설명하고 마침표는 붙이지 않습니다. 단순 변경은 제목만으로 충분합니다. 본문은 제목과 빈 줄로 구분하며, 복잡한 변경은 이유·검증·한계를 남깁니다. `수정`, `작업 완료`, `여러 가지 개선`처럼 변경 대상을 알 수 없는 제목은 피합니다.

| 타입 | 사용하는 경우 | 예시 |
| --- | --- | --- |
| `feat` | 새 사용자 기능 | `feat(scene): 지문에 맞춘 고개 숙임 연출 추가` |
| `fix` | 기존 동작의 오류 수정 | `fix(touch): 캡처 종료 순서에 따른 드래그 누락 수정` |
| `refactor` | 외부 동작을 유지하는 내부 구조 변경 | `refactor(scene): 눈맞춤 위치 판정 중앙화` |
| `docs` | 설명·설계·검증 문서 변경 | `docs(conventions): 개발·커밋 규칙 정리` |
| `test` | 제품 구현을 바꾸지 않는 테스트 변경 | `test(scene): 준비 중 모드 전환 회귀 검사 추가` |
| `build` | 패키징·의존성·빌드 방식 변경 | `build(assets): 실행 자산 복사 대상 갱신` |
| `ci` | GitHub Actions 등 자동 실행 설정 변경 | `ci(pages): 공식 Actions를 전체 커밋 SHA로 고정` |
| `chore` | 위 항목에 해당하지 않는 관리 작업 | `chore(repo): 생성 파일 제외 규칙 정리` |

scope는 확장자가 아닌 **영향받는 책임**을 적습니다. 대표적으로 `scene`, `touch`, `character`, `zeta`, `images`, `build`, `assets`, `pages`, `skills`, `guide`, `validation`, `conventions`를 사용하고, 기존 책임으로 설명되지 않을 때 추가합니다. 파일이 여러 개여도 하나의 기능 변경이면 대표 scope를 고릅니다.

빌드 코드의 내부 중복만 정리하면 `refactor(build)`, 출력물·실행 환경·의존 조건을 바꾸면 `build(...)`로 구분합니다. 버그 수정에 필요한 회귀 테스트가 함께 들어가면 `fix(...)` 커밋에 포함합니다.

사용자가 기존 방식으로 이용할 수 없게 되는 호환성 변경에는 `!` 또는 `BREAKING CHANGE:`를 사용하고, 영향과 이전 방법을 설명합니다. 파일 이동이나 함수 추출만으로 이 표시를 붙이지 않습니다. 버전 번호·변경 이력의 자동 생성은 현재 설정되어 있지 않습니다.

## 커밋·PR 단위

- 한 커밋에는 하나의 목적을 담고, 해당 상태에서 필요한 소스·테스트·빌드 연결을 함께 포함합니다. import 대상이 없는 중간 상태로 나누지 않습니다.
- 독립적인 기능·리팩토링은 작업별로 나눕니다. 문서만 따로 검토할 수 있으면 `docs(...)` 커밋으로 분리합니다.
- 기능 수정에 무관한 전체 포맷 변경·이름 변경·기존 문제 수선을 섞지 않습니다. 기존 로컬 사용자 변경은 별도로 보존합니다.
- PR은 변경 코드 약 1,000줄 이하를 목표로 합니다. 초과하면 분리하지 않은 이유와 검증 단위를 설명합니다.
- PR 설명에는 해결한 문제, 변경 후 동작, 실행한 검증, 남은 한계를 적습니다. 구현 과정의 모든 시도보다 최종 결과를 설명합니다.

### 브랜치 이름

기준 브랜치는 `master`입니다. 작업 브랜치는 `<타입>/<짧은-작업명>` 형식으로 짓습니다. 타입은 위 커밋 타입 표에서 작업 목적에 맞게 고르고, 작업명은 소문자 영문과 하이픈으로 작성합니다.

- 버그 수정은 `fix/avatar-target`
- 리팩터링은 `refactor/scene-state`
- 기능 추가는 `feat/image-import`
- 문서 변경은 `docs/install-guide`

사용자가 브랜치 이름을 지정하면 그 이름을 사용합니다. push·PR 생성·공개 범위는 해당 작업에서 승인된 범위를 따릅니다.

## Chrome 확장 버전

사용자가 설치할 확장 코드, 화면, 권한 또는 실행 자산이 바뀌면 버전을 올립니다. 확장에 영향을 주지 않는 문서, 테스트, GitHub Pages 변경은 현재 버전을 사용합니다.

- 새 기능을 추가하면 가운데 번호를 올리고 끝 번호를 0으로 맞춥니다. 예를 들어 `0.1.1`에서 `0.2.0`으로 올립니다.
- 버그 수정이나 작은 화면 개선은 끝 번호를 올립니다. 예를 들어 `0.2.0`에서 `0.2.1`로 올립니다.
- 한 업데이트로 묶어서 전달하는 변경은 가장 큰 변경에 맞춰 번호를 한 번 올립니다. `extension/manifest.json`과 `package.json`에 같은 번호를 쓰고, `npm run build` 뒤 `dist/extension/manifest.json`에서 확인합니다.

압축해제된 확장은 설치한 폴더에 다시 빌드한 뒤 `chrome://extensions`에서 새로고침하면 새 버전이 표시됩니다.

## 파일·이름·작성 형식

| 대상 | 기준 |
| --- | --- |
| 일반 JavaScript 모듈 | `.mjs`, 파일명은 `kebab-case` |
| classic content script·기존 호환 엔진 | 기존 `.js` 실행 형식 유지. import만 추가해 실행 형식을 깨뜨리지 않기 |
| 함수·변수 | `camelCase`, 함수는 동작이 드러나는 이름 |
| 클래스 | `PascalCase`, 예: `SceneModeSession` |
| 공유 정책 상수 | `UPPER_SNAKE_CASE`, 예: `IMAGE_LIMITS` |
| 테스트 | 대상 옆의 `*.test.mjs`·`*.test.cjs`. 기존 `.test.js`도 수집 가능 |
| 개발 문서 | 기존 `docs/` 명명 방식 유지. 작업 설계는 `docs/plans/<topic>.md` |

기존 파일을 수정할 때는 주변의 들여쓰기·따옴표·세미콜론 형식을 따릅니다. 새 JavaScript 파일은 UTF-8·LF, 공백 2칸, 작은따옴표, 세미콜론을 권장합니다. 한 줄에 여러 상태 변경을 과도하게 압축하기보다 조건·부수 효과를 읽을 수 있게 나눕니다. 이 권장 형식을 맞추기 위한 기존 파일 전체 재정렬은 별도 작업으로 분리합니다.

재할당하지 않는 값은 `const`, 변경되는 상태만 `let`을 사용합니다. 외부에서 공유하는 정책·메타데이터는 수정 지점을 하나로 두고 필요할 때 불변 객체로 제공합니다. 모든 객체를 일괄 동결하거나 작은 함수마다 추상 클래스를 만들지는 않습니다.

현재 formatter·ESLint·commitlint·Git hook은 설정되어 있지 않습니다. 이 문서의 규칙이 자동으로 강제된다고 가정하지 않습니다.

## 모듈 책임과 중앙화

기능별 폴더 구조는 [개발자 안내](DEVELOPMENT_GUIDE.md)를 따릅니다. 새 변경은 다음 경계를 지킵니다.

- **정책·상태:** DOM·Chrome·SDK 없이 판정할 수 있는 규칙과 상태 전이는 순수 모듈에 둡니다.
- **화면·입력:** DOM, ARIA, 포커스, 포인터와 Canvas 렌더링은 뷰·어댑터가 담당합니다.
- **외부 연동:** 실제 제타 입력창·Chrome 메시지·IndexedDB·얼굴 SDK는 각 연동 모듈에서 처리합니다.
- **조립:** 공식 플레이어의 연결은 `src/zeta/official-player.js`에서, 얼굴 분석은 `src/character/detect.mjs`에서 조립합니다. 핵심 정책에서 조립 모듈을 역으로 가져오지 않습니다.

새 제품 모듈은 파일 단위로 [아키텍처 검사](../scripts/check-architecture.mjs)의 `layers`에 한 역할만 등록합니다. 아래 표는 소스에서 직접 참조할 수 있는 방향입니다.

| 참조하는 역할 | 책임 | 직접 참조할 수 있는 역할 |
| --- | --- | --- |
| domain | 계산·검증·판정 | domain |
| application | 세션과 작업 순서 | domain, application의 계약 전용 파일 |
| adapters | 화면과 사용자 조작 | domain, application, adapters |
| infrastructure | 저장소·제타 입력창·인식 연동 | domain, infrastructure, application의 계약 전용 파일 |
| bootstrap | 플레이어와 인식 프레임의 조립 | domain, application, adapters, infrastructure |

현재 외부 동작은 함수 인자로 주입하며 `applicationContracts`에 등록한 계약 전용 파일은 없습니다. 머리·볼 모듈은 계산과 세션을 함께 담아 파일 전체가 application입니다. 세션끼리 직접 참조하지 않습니다.

domain과 application은 DOM·Chrome 등 실행 환경의 값을 인자로 받습니다. 모든 역할에서 순환 의존과 조립 진입점 참조를 금지합니다. 배포용 콘텐츠 스크립트가 사용하는 전역 API는 해당 스크립트보다 먼저 한 번만 등록합니다.

같은 의미의 정책을 여러 소비자가 쓰면 소유 모듈을 정해 공유합니다. 모든 상수를 전역 `constants` 파일에 모으지는 않습니다.

| 공유 정보 | 소유 파일 |
| --- | --- |
| 입력 시작·취소·한 번의 확정, 입력 감시와 화면 복원 감시의 종료 | [official-action-session.js](../src/zeta/official-action-session.js) |
| 행동별 지문, 초안 합성과 중복·길이 판정 | [official-draft.js](../src/zeta/official-draft.js) |
| 답장 입력창 탐색, 원문 읽기와 편집 결과 확인 | [official-input.js](../src/zeta/official-input.js) |
| 터치 설정값과 읽기·저장 응답 순서 | [official-touch-settings.js](../src/zeta/official-touch-settings.js) |
| 식별값과 대사로 조작 대상 선택 및 장면 동일성 판정 | [official-scene.js](../src/zeta/official-scene.js) |
| 대사와 이미지 탐색, 노드별 식별값 부여, 화면 좌표와 원본 크기 측정, 변경 감시 | [official-player-dom.js](../src/zeta/official-player-dom.js) |
| DOM 변경 이력에서 중간 대사와 당시 가시성 판정 | [official-dialogue-history.js](../src/zeta/official-dialogue-history.js) |
| 답장 중 인물 밝기 적용·숨김·복원 | [official-reply-highlight-view.js](../src/zeta/official-reply-highlight-view.js) |
| 기존 메뉴를 피하는 토글 위치 계산 | [official-toggle-layout.js](../src/zeta/official-toggle-layout.js) |
| 터치 버튼과 안내 표시, 크기 측정과 배치 갱신 | [official-toggle-view.js](../src/zeta/official-toggle-view.js) |
| 방 전환, 터치 세션 시작·종료와 보정 편집 잠금 | [official-player-session.js](../src/zeta/official-player-session.js) |
| 브라우저 이벤트와 Chrome 저장소 연결, 세션 조립과 표시용 토큰 조회 | [official-player.js](../src/zeta/official-player.js) |
| 수동 보정 타원 배치, 이동 한계, 반지름과 보호선 검증, 좌표 복사 | [official-calibration-geometry.js](../src/zeta/official-calibration-geometry.js) |
| 보정창 연결, 대상 감시, 저장 좌표 변환과 종료 정리 | [official-calibration-dialog.js](../src/zeta/official-calibration-dialog.js) |
| 보정 초안 편집, 적용 전 화면 검사 호출, 저장 중 잠금과 취소 | [official-calibration.js](../src/zeta/official-calibration.js) |
| 이미지별 보정 키와 읽기·쓰기 순서 | [official-calibration-store.js](../src/zeta/official-calibration-store.js) |
| 자동 인식 결과의 얼굴 부위 배치 | [official-zones.mjs](../src/character/official-zones.mjs) |
| 타원 내부 판정 | [official-touch-math.js](../src/zeta/official-touch-math.js) |
| 터치 패치 경계, 픽셀 정렬과 클립 여백 계산 | [official-touch-surface-layout.js](../src/zeta/official-touch-surface-layout.js) |
| 화면 좌표 변환과 단일 호버 대상 판정 | [official-hover-policy.js](../src/zeta/official-hover-policy.js) |
| 얼굴 인식 프레임 연결, 요청별 응답 확인과 시간 제한, 취소 전송 | [official-detector-client.js](../src/zeta/official-detector-client.js) |
| 보정값과 자동 인식 결과 선택, 캐시 관리, 얼굴 인식·불투명 영역·윤곽 요청 순서와 취소 | [official-face-resolution.js](../src/zeta/official-face-resolution.js) |
| 화면 인물 목록, 토큰 교체 및 인식 결과 반영 | [official-hover-actors.js](../src/zeta/official-hover-actors.js) |
| 가림을 확인하는 브라우저 히트 테스트와 무대 레이어 판정 | [official-hover-occlusion.js](../src/zeta/official-hover-occlusion.js) |
| 호버 후보 구성, 윤곽 필요 여부와 표시 대상 결정 | [official-hover.js](../src/zeta/official-hover.js) |
| 손 이미지와 접점 표시, 기본 커서 숨김과 복원 | [official-hand-cursor-view.js](../src/zeta/official-hand-cursor-view.js) |
| 이미지 서버·용량·해상도 제한 | [detect.mjs](../src/character/detect.mjs) |
| SDK 실행 자산의 경로·URL·크기·해시 | [runtime-assets.json](../scripts/runtime-assets.json) |

비슷해 보여도 판정 목적이 다른 지문 규칙, 눈맞춤의 이력, 포인터별 완료·취소 방식은 차이를 확인한 뒤 공통화합니다. 중앙화로 다른 기능의 인식 범위나 안전 조건을 묵시적으로 넓히지 않습니다.

### 책임 변경과 재검토

기존 모듈에 기능을 더할 때는 **새로 결정하는 규칙, 독립적으로 취소할 상태, 교체 가능한 외부 기술**이 있는지 확인합니다. 예를 들어 호버의 안내 문구는 화면에서 바꿀 수 있습니다. 저장값과 자동 인식 중 어느 쪽을 먼저 쓸지 결정하는 코드는 화면이 사라져도 검증할 수 있어야 합니다.

- 책임이 바뀌면 설계에 수용 기준 ID, 변경 전후 소유 모듈, 실제 소비자와 의존 변화, 확장 또는 분리 이유, 잘못 연결하면 실패할 검사를 한 번 기록합니다. 구현·리뷰에서는 그 기록과 실제 호출 경로를 대조합니다. 책임이 그대로인 작은 수정에는 별도 표가 필요 없습니다.
- 기존 모듈 확장으로 의존 방향이 뒤집히거나 같은 상태를 두 곳에서 결정하게 되면 설계에서 소유자를 다시 정합니다. 이전 경로가 취소·실패 때도 새 결정을 우회하지 않는지 확인합니다. 파일 길이나 참조 개수만으로 분리를 강제하지 않습니다.

기존 구조의 일부를 의도적으로 남길 때는 [기술 부채 기록](architecture-debt.md)을 경로와 계약으로 검색합니다. 새 항목에는 고유 ID, 기준 SHA와 코드 근거, 담당 모듈과 책임, 유지 사유와 위험, 현재 보호하는 검사, 다음 검토 계기와 해소 조건을 적습니다. 관련 없는 기존 문제까지 등록할 필요는 없습니다.

관련 경로를 바꿀 때 설계자와 리뷰어는 이동·삭제된 파일도 따라갑니다. 검토 계기가 되면 같은 ID에 검토한 SHA와 결론을 남깁니다. **유지**하면 남은 위험과 다음 계기를, **재계획**하면 바뀐 작업 단위와 이유를 적습니다. **해소**하려면 이전 경로 제거와 회귀 검사 근거가 모두 필요합니다. 같은 문제가 돌아오면 그 ID를 다시 엽니다. 기록이 있어도 금지된 의존이나 실패한 검사를 허용하지 않습니다.

## 상태·데이터·전송

비동기 작업은 방·캐릭터·이미지가 바뀐 뒤 늦게 끝날 수 있습니다. 결과를 적용하기 전에 현재 작업의 키·revision을 확인하고, 취소·초기화·실패 복구를 명시합니다.

행동 준비와 실제 메시지 전송은 구별합니다. 사용자의 대사·공백·줄바꿈을 보존하고 입력 충돌·방 변경·중복 요청을 확인합니다. 전송 결과가 불명확하면 자동 재전송하지 않습니다. 표정 연출은 새로운 캐릭터 답변이나 감정을 생성했다고 설명하지 않습니다.

제품 문구는 사용자가 해야 할 다음 행동을 알려주고, 실제 제타와 로컬 예시를 구별합니다. 등록 이미지는 기존 로컬 처리 경계를 유지하며 외부 전송·추가 권한이 필요하면 별도 요구로 명시합니다. 외부 자산은 [출처·라이선스 안내](../THIRD_PARTY_NOTICES.md)를 따르고, Actions는 기존처럼 전체 커밋 SHA로 고정합니다.

## 검증과 기록

변경 범위에 맞는 검사를 실행합니다. 아래 명령은 저장소 루트 기준이며, 파일·함수 이름만 확인하거나 과거 통과 기록을 현재 결과로 재사용하지 않습니다.

| 변경 | 기본 검증 |
| --- | --- |
| 정책·세션·동작 코드 개발 중 | 관련 경계값·취소·실패 회귀 검사와 `npm run verify` |
| 브라우저 동작·모듈 연결·패키징·실행 자산 변경 완료 전 | `npm run verify:full`과 변경한 동작의 실제 사용 경로 확인 |
| 공개 사용법 HTML·캡처·Pages 빌드 | `npm run build:pages`, 영향받은 브라우저 링크·표시 확인 |
| 설명 문서만 변경 | `npm run check:repo`와 문서의 명령·예시를 실제 코드와 대조 |

준비 단계와 각 명령의 검사 범위는 [빌드와 테스트](DEVELOPMENT_GUIDE.md#빌드와-테스트)를 따릅니다. 테스트는 사용자 동작, 경계값, 결과 소비·실패 복구를 확인합니다. 연결 누락 위험이 있으면 실제 조립 경계에서 검증합니다. 단순 문구 수정에는 기능 테스트를 새로 만들지 않습니다.

검증 문서에는 **대상 코드·날짜·환경·입력·기대 결과·관찰 결과·한계**를 남깁니다. 자동 테스트, 로컬 모의 전송, 설치한 확장, 실제 제타 서버의 결과를 각각 구분합니다. 미실행·실패·환경 제약을 통과로 적지 않습니다.

## AI와 함께 작업하기

Codex의 작업 순서와 스킬 선택 기준은 [저장소 작업 가이드](../AGENTS.md#작업별-스킬)에서 관리합니다.

스킬 지침과 범위 검사 통과는 기능 테스트·사용자 승인·실제 환경 검증을 대신하지 않습니다. `dist/`는 원본이 아니므로 `src/`·`scripts/` 등 원본을 고친 뒤 다시 빌드합니다.
