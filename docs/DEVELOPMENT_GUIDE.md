# 2.5D for Zeta · 개발 안내

[설치](INSTALLATION.md) · [사용법](USER_GUIDE.md) · [SRS](SRS.md) · [컨벤션](CONVENTIONS.md) · [이전 버전 복구](LEGACY_INSTALLATION.md)

## 로컬 구현 구조

**코드 기준** 0.22.19. 런타임은 제타 플레이어 위의 콘텐츠 스크립트와 Chrome 확장의 숨김 얼굴 인식 프레임으로 구성됩니다.

### 실행 흐름

```mermaid
flowchart LR
    Page["제타 플레이어<br/>인물 이미지 · 대사 · 답장창"]
    Player["콘텐츠 스크립트<br/>official-player.js"]
    Detector["숨김 인식 프레임<br/>detect.html → detect.mjs · MediaPipe"]
    Storage["Chrome 로컬 저장소<br/>터치 설정 · 이미지별 보정값"]
    Assets["제타 이미지 CDN"]

    Page -->|"DOM · 마우스 이벤트"| Player
    Player -->|"손 커서 · Canvas 효과 · 초안 입력"| Page
    Player -->|"이미지 URL · 요청 ID"| Detector
    Detector -->|"얼굴 좌표 · 불투명 영역 · 윤곽"| Player
    Assets -->|"이미지 다운로드"| Detector
    Player <-->|"읽기 · 쓰기"| Storage
```

| 단계 | 실제 호출과 상태 |
| --- | --- |
| **1. 플레이어 시작** | [매니페스트](../extension/manifest.json)가 `labs.zeta-ai.io/*/vn/*`에서 클래식 스크립트를 순서대로 로드합니다. 마지막에 실행되는 [플레이어](../src/zeta/official-player.js)는 URL과 상위 프레임을 확인합니다. 공식 VN 방에서 터치를 켜면 [플레이어 세션](../src/zeta/official-player-session.js)이 조작 세션을 시작하고 플레이어가 포인터를 등록합니다. 같은 방에서 터치를 껐다 켜면 입력창 식별 정보가 유지됩니다. 방을 바꾸거나 떠나면 초기화됩니다. |
| **2. 인물 탐색과 좌표 결정** | [플레이어 DOM](../src/zeta/official-player-dom.js)이 대사 영역과 인물 이미지를 찾습니다. [호버 인물 목록](../src/zeta/official-hover-actors.js)이 인물별 토큰을 발급하고 [호버](../src/zeta/official-hover.js)가 현재 인물 정보로 후보를 구성하고 [가림 판정](../src/zeta/official-hover-occlusion.js)의 브라우저 히트 테스트 결과로 손 커서를 갱신합니다. [얼굴 좌표 선택](../src/zeta/official-face-resolution.js)은 원본 크기에 맞는 **저장 보정값 → 자동 인식 캐시 → 신규 인식** 순서로 좌표를 구합니다. 자동 결과 캐시는 세션당 최대 12개 주소를 보관합니다. |
| **3. 인식 프레임** | [인식 클라이언트](../src/zeta/official-detector-client.js)가 첫 요청에 [숨김 프레임](../src/character/detect.html)을 열고 `MessagePort`로 요청합니다. [프레임 진입점](../src/character/detect.mjs)은 허용된 제타 CDN 이미지 주소만 가져오고 브라우저에서 MediaPipe를 실행합니다. 포트로 반환하는 값은 요청 ID와 좌표·불투명 영역·윤곽 등 인식 결과입니다. 저장한 보정 좌표가 있으면 필요한 불투명 영역과 윤곽만 별도로 요청할 수 있습니다. 요청은 한 번에 하나씩 처리하고 준비 시간을 포함해 최대 15초를 기다립니다. |
| **4. 터치와 답장 초안** | [포인터 어댑터](../src/zeta/official-cheek-pointer.js) → [터치 라우터](../src/zeta/official-touch-router.js) → 머리·볼 세션 순서로 처음 누른 부위의 조작을 실행합니다. [행동 세션](../src/zeta/official-action-session.js)이 최초 인물 토큰·장면·입력창이 유효한지 확인해 지문을 한 번만 요청합니다. [초안 정책](../src/zeta/official-draft.js)이 인물 이름과 행동을 문장으로 만들고 [입력 연동](../src/zeta/official-input.js)이 기존 글을 보존하며 실제 답장창에 씁니다. 입력 후 80ms 확인을 거치며 전송은 사용자가 제타에서 합니다. |
| **5. 보정과 복원** | [플레이어 세션](../src/zeta/official-player-session.js)이 보정 중 터치를 잠급니다. [보정창 연결](../src/zeta/official-calibration-dialog.js)이 대상·장면을 감시하고 편집 세션과 뷰를 연결합니다. 적용 직전 이 어댑터가 화면에서 변형을 표시할 수 있는지 확인하고, 저장할 좌표를 이미지 원본 크기로 변환합니다. [보정 저장소](../src/zeta/official-calibration-store.js)는 이미지 주소로 만든 키에 좌표를 기록하며, 원본 크기까지 일치할 때 복원합니다. 저장이 실패하면 편집을 유지해 다시 적용할 수 있습니다. |

**조작이 끝나는 조건.** 머리와 볼은 같은 인물의 허용되는 영역에서 드래그를 마칠 수 있습니다. 빈 배경에서 끝나는 머리 드래그와 볼을 얼굴 바깥쪽으로 당기는 드래그도 허용 조건에 해당합니다. 다른 인물·부위 위에 놓으면 취소합니다. 답장창이 없을 때 시작한 터치와 머리 클릭에는 시각 효과만 표시됩니다. 상세 판정은 [SRS의 T28·T47·T50·T51](SRS.md#6-수용-테스트)를 참고하세요.

**장면 변경과 정리.** [장면 감시](../src/zeta/official-player-dom.js)는 노드 식별값과 현재 대사를 대조합니다. [대사 변경 이력](../src/zeta/official-dialogue-history.js)은 DOM 변경 기록을 역순으로 살펴 대사가 잠시 표시됐다가 원복된 경우를 판정합니다. 장면 감시는 이 결과를 받아 기존 조작을 취소합니다. 인물이 교체되면 토큰을 다시 발급하고 보정창·기존 조작·이전 인식 요청을 정리합니다. 대사 컨테이너만 교체되면 터치 좌표를 유지하고 이전 답장 강조와 진행 중인 불투명 영역·윤곽 보조 요청을 해제합니다. 입력 확정이 끝난 뒤에도 화면 효과가 복원되는 동안에는 장면 감시가 이어집니다. 탭을 숨기면 인물 목록을 비우고, 터치를 끄거나 방을 떠나면 세션의 캐시와 인식 프레임도 정리합니다.

### 5계층별 모듈 책임

[아키텍처 검사기](../scripts/check-architecture.mjs)에 등록된 37개 제품 모듈의 배치입니다. `src/zeta/`는 공식 플레이어와의 연동, `src/character/`는 인식 프레임과 얼굴 계산을 담습니다. 아래 계층은 **소스의 직접 의존 방향**을 정의합니다. 실행 중 사용하는 저장·입력·감시 함수는 [조립 코드](../src/zeta/official-player.js)에서 주입합니다. [계층별 허용 방향](CONVENTIONS.md#모듈-책임과-중앙화)

| 계층 | 책임 | 모듈 |
| --- | --- | --- |
| **Bootstrap** | 플레이어와 인식 프레임의 진입점. 외부 구현과 세션·화면을 연결합니다. | [official-player](../src/zeta/official-player.js), [detect](../src/character/detect.mjs) |
| **Domain** | 얼굴과 터치 부위의 기하, 보정 타원·보호선, 타원과 좌표 계산, 터치 패치 배치와 픽셀 정렬 | [face-geometry](../src/character/face-geometry.mjs), [official-zones](../src/character/official-zones.mjs), [official-calibration-geometry](../src/zeta/official-calibration-geometry.js), [official-touch-math](../src/zeta/official-touch-math.js), [official-touch-surface-layout](../src/zeta/official-touch-surface-layout.js) |
| **Domain** | 장면 동일성·대상 선택, 호버 후보와 화면 좌표, 지문 합성·중복·길이, 토글 배치 | [official-scene](../src/zeta/official-scene.js), [official-hover-policy](../src/zeta/official-hover-policy.js), [official-draft](../src/zeta/official-draft.js), [official-toggle-layout](../src/zeta/official-toggle-layout.js) |
| **Application** | 방·편집 잠금, 터치 설정의 복원과 저장, 조작 확정·취소와 답장 강조 대상 선택 | [official-player-session](../src/zeta/official-player-session.js), [official-touch-settings](../src/zeta/official-touch-settings.js), [official-action-session](../src/zeta/official-action-session.js) |
| **Application** | 머리·볼 경로 선택과 제스처 상태, 보정 편집과 저장 중 잠금, 저장값·캐시·인식 선택 | [official-touch-router](../src/zeta/official-touch-router.js), [official-hair](../src/zeta/official-hair.js), [official-cheek](../src/zeta/official-cheek.js), [official-calibration](../src/zeta/official-calibration.js), [official-face-resolution](../src/zeta/official-face-resolution.js) |
| **Adapters** | 화면 인물 목록·토큰, 가림과 무대 레이어 확인, 호버 후보와 표시 대상 결정, 브라우저 포인터 이벤트 | [official-hover-actors](../src/zeta/official-hover-actors.js), [official-hover-occlusion](../src/zeta/official-hover-occlusion.js), [official-hover](../src/zeta/official-hover.js), [official-cheek-pointer](../src/zeta/official-cheek-pointer.js) |
| **Adapters** | 손 커서 표시·복원, 머리·볼 표시와 Canvas·마스크 복원, 답장 중 인물 밝기, 터치 토글·안내 | [official-hand-cursor-view](../src/zeta/official-hand-cursor-view.js), [official-hair-view](../src/zeta/official-hair-view.js), [official-cheek-view](../src/zeta/official-cheek-view.js), [official-touch-surface](../src/zeta/official-touch-surface.js), [official-reply-highlight-view](../src/zeta/official-reply-highlight-view.js), [official-toggle-view](../src/zeta/official-toggle-view.js) |
| **Adapters** | 보정 대상·감시·저장 좌표 연결과 실제 타원 편집 화면 | [official-calibration-dialog](../src/zeta/official-calibration-dialog.js), [official-calibration-view](../src/zeta/official-calibration-view.js) |
| **Infrastructure** | 제타 DOM 탐색과 장면 감시, 중간 대사 변경 이력 판정, 실제 입력·한글 조합 보호, Chrome 로컬 저장소, 인식 통신과 SDK 실행 | [official-player-dom](../src/zeta/official-player-dom.js), [official-dialogue-history](../src/zeta/official-dialogue-history.js), [official-input](../src/zeta/official-input.js), [official-calibration-store](../src/zeta/official-calibration-store.js), [official-detector-client](../src/zeta/official-detector-client.js), [face-auto](../src/character/face-auto.mjs) |

[터치 조립 시험](../src/zeta/official-touch-contract.test.mjs)은 두 부위의 세션과 표시기에 넘기는 토큰·좌표에 DOM 노드나 AbortSignal이 섞이지 않는지 확인합니다. 화면 합성에 필요한 이미지는 플레이어가 현재 토큰으로 조회합니다. [보정 시험](../src/zeta/official-calibration.test.mjs)은 편집 세션을 로드하지 않는 저장·복원 경로도 검증합니다.

## 빌드와 테스트

저장소 루트에서 Node.js 20 이상으로 `npm ci`를 실행하세요. 개발 중에는 `npm run verify`로 버전·문서 링크, 아키텍처와 단위 테스트를 확인합니다. 기본 검증은 모델과 Chromium 없이 실행할 수 있고, 실행 자산을 복사하는 빌드 통합 테스트는 제외합니다.

브라우저와 배포본까지 확인할 때는 다음 순서로 실행합니다. 처음 두 명령은 [모델과 WASM](../scripts/runtime-assets.json), Chromium을 처음 준비하거나 버전을 바꿀 때 필요합니다.

```sh
npm run assets
npx playwright install chromium
npm run verify:full
```

[전체 검증](../scripts/verify.mjs)은 저장소와 아키텍처 검사, 자산 무결성, 빌드 통합 테스트를 포함한 `npm test`, 확장 빌드와 경로 검사, 공개 가이드 빌드, Playwright 순서로 실행합니다. 두 명령 모두 단계별 소요 시간을 출력합니다. 실패하면 해당 명령과 미실행 단계를 표시하고 중단합니다. 실패 원인을 수정한 뒤 같은 검증 명령을 다시 실행하세요.

`npm run check:architecture`는 [다섯 역할의 허용 방향](CONVENTIONS.md#모듈-책임과-중앙화)을 `src/` 제품 코드 전체에 적용합니다. 정적·동적 import, 재내보내기, require와 `ZetaOfficial*` 전역의 직접 접근·구조 분해를 추적합니다. 금지된 참조가 있으면 파일·행, 출발·도착 역할과 대상 경로를 표시하고 실패합니다. 규칙을 수정할 때는 `node --test scripts/check-architecture.test.mjs`로 허용·거부 사례를 함께 확인하세요.

클래식 콘텐츠 스크립트의 최상위 `this`와 이를 상속하는 화살표 함수의 `this`는 `globalThis`와 같은 전역으로 분석합니다. 일반 함수의 수신 객체, 클래스 필드 초기화와 정적 블록의 `this`, ES 모듈 최상위의 `this`는 이 규칙에서 제외합니다.

domain과 application은 화면 크기·배율 등 주요 브라우저 전역에 직접 접근할 수 없습니다. 인식 SDK는 `face-auto.mjs`가 지정된 `vision_bundle.mjs`를 참조하는 경우에만 허용합니다. 인식 프레임에서는 `detect.mjs`가 동적으로 불러오는 모듈까지 플레이어 전용 전역 사용을 검사합니다. 시작 시점의 제공자는 정적 import와 재내보내기로 연결된 모듈에서만 찾습니다.

동적 import 간의 실행 순서, 런타임 별칭과 주입한 객체 내부는 정적 분석 범위 밖입니다. 콜백과 전달값은 조립 코드와 테스트에서 확인하세요. manifest의 누락 파일·중복 등록·전역 제공 순서를 검사하며 확장 권한과 고정 스크립트 목록은 별도 Node 테스트로 확인합니다.

[빌드](../scripts/build.mjs)는 자산을 확인하고 필요한 파일만 `dist/extension`에 복사합니다. 브라우저 테스트는 이 폴더를 로드하므로 소스를 수정하면 먼저 다시 빌드하세요. Chrome에 이미 설치했다면 확장을 새로고침한 뒤 작성하던 문장을 보관하고 제타 탭도 새로고침하세요.

### 하네스 기록 보관과 조회

같은 로컬 저장소의 모든 작업 트리가 Git 공용 폴더 아래 `zeta-harness/`에 기록합니다. 연결된 작업 트리를 삭제해도 다른 작업 트리에서 그대로 조회할 수 있습니다. 저장소 자체를 삭제하면 함께 사라지며 원격 저장소에는 전송되지 않습니다.

```sh
node scripts/harness.mjs summary
node scripts/harness.mjs summary --pr 123 --details
```

기존 작업 트리의 `.harness/` 기록은 해당 트리를 삭제하기 전에 새 도구로 `node scripts/harness.mjs migrate`를 실행해 복사하세요. 원본은 유지되며 다시 실행해도 같은 기록이 중복되지 않습니다. 오류가 있으면 원본을 보존하세요. 구버전에서 추가로 기록했다면 다시 이관해야 합니다.

`summary --all-worktrees`는 아직 이관하지 않은 기록까지 합쳐 조회합니다. 외부 폴더 설정과 이관 결과는 [집계와 보관](../.agents/skills/scope-guard/references/effects.md#집계와-보관)을 참고하세요.

### 장면 변경 회귀 검사

[장면 감시](../src/zeta/official-player-dom.js)를 바꾸면 빌드한 뒤 `npm run test:browser -- --grep 'T06|T38|T50|T51'`로 먼저 확인합니다. [4F의 대조군](plans/player-architecture.md#4f--이동한-대사와-숨김-장식의-판정-및-회귀-기준)에 새 사례를 추가할 때는 같은 최종 화면에 도달하는 두 순서를 비교합니다. 예를 들어 대사를 표시한 뒤 숨김 영역으로 옮기면 취소하고, 먼저 옮긴 뒤 편집하면 한 번만 입력해야 합니다.

[T06의 지원 범위](SRS.md#t06-장면-변경-감지-범위)를 기준으로 [4G의 종료 조건](plans/player-architecture.md#4g--장면-변경-감지-범위와-종료-기준)을 확인합니다. `T06: dialogue root` 세 검사에 포함된 56개 조건은 한 작업 안에서 복구할 때와 두 프레임 뒤 복구할 때 같은 결과가 나와야 합니다. 두 프레임은 비교용이며 취소를 기다리는 시간이 아닙니다.

[4H의 대조군](plans/player-architecture.md#4h--표시-상자가-없는-부모-아래의-대사-변경)은 `T06: dialogue under display:contents` 세 검사로 실행합니다. 부모에 표시 영역이 없어도 자식이나 텍스트가 보일 수 있으므로 텍스트 범위의 `getClientRects()`와 자식의 가시성을 확인합니다.

변경 순간의 실제 표시 여부와 동작 종료 후 초안을 따로 확인합니다. 머리·양 볼에서 원문, 지문 개수, 캔버스와 마스크 복원, 전송과 진행 횟수를 확인합니다. 수정 전 실패와 정상 조작 복귀를 대조하고 최종 검증은 `npm run verify:full`로 실행합니다.

### PR의 직접 의존성 비교

로컬에서 [비교 도구](../scripts/architecture-diff.mjs)에 두 커밋의 전체 SHA를 전달하세요. 아래는 PR의 최신 기준 브랜치가 `origin/master`이고 현재 HEAD가 검토할 커밋인 경우입니다. 단계별 PR이면 실제 대상 브랜치로 바꾸세요.

```sh
base=$(git merge-base origin/master HEAD)
target=$(git rev-parse HEAD)
node scripts/architecture-diff.mjs "$base" "$target"
```

도구는 커밋을 체크아웃하지 않고 각 시점의 제품 소스와 manifest를 읽습니다. 추가·삭제 모듈, 출발 파일과 도착 파일로 구분한 직접 참조의 변화, 직접 참조가 그대로인 수정 파일을 표시합니다. 같은 참조가 반복되거나 행만 이동해도 참조 수는 늘지 않습니다. 파일 이동은 이전 경로 삭제와 새 경로 추가로 표시합니다. 미커밋 변경과 새 파일은 [범위 검사](../.agents/skills/scope-guard/SKILL.md)로 따로 확인합니다.

[PR 워크플로](../.github/workflows/ci.yml)의 `Compare PR module dependencies` 단계는 검증 중인 병합 커밋의 첫 부모가 이벤트의 base와 일치할 때 **첫 부모 → 병합 커밋**을 비교합니다. 로컬의 **공통 조상 → PR head**와 구분해 두 SHA를 기록하세요. 이 단계는 리뷰용입니다. 허용된 참조 추가는 사용 근거를 확인하고, 금지 의존은 기존 `npm run check:architecture`가 실패시킵니다. 비교 단계가 실패해도 필수 검사는 계속됩니다. push와 수동 실행에서는 비교 단계를 생략합니다.

**비교 불가**가 표시되면 기준 커밋 누락, 부모 불일치, 해석 오류의 원인을 확인하세요. 비교할 두 커밋을 확보한 뒤 아래 명령으로 실제 변경을 확인합니다. 커밋을 확보할 수 없으면 PR의 변경 파일과 참조 검색으로 확인한 범위와 남은 공백을 기록하세요.

```sh
git diff "$base" "$target" -- src extension/manifest.json scripts/check-architecture.mjs
```

참조 수가 그대로여도 `layers` 재분류와 기존 모듈에 추가된 판정·상태를 살펴보세요. 콜백, 런타임 별칭, 주입 객체 내부 전달은 호출자부터 실제 소비자까지 추적하고 관련 동작 테스트로 검증하세요.

## GitHub Actions에서 검증한 확장 설치하기

1. **Actions → Extension CI**에서 신뢰할 수 있는 브랜치의 성공한 실행을 엽니다. 배포용으로는 `master` 실행을 선택하세요.
2. **Artifacts**에서 `zeta-2.5d-extension-<실행 SHA>` ZIP을 받습니다. 보관 기간은 7일입니다.
3. ZIP을 풀고 [설치 안내](INSTALLATION.md)에 따라 `manifest.json`이 있는 폴더를 Chrome에 로드합니다.

PR과 `master` 푸시에서 버전 일치, 문서 링크, 단위 테스트, 확장 및 사용법 빌드를 검사합니다. `npm run check:repo`는 Git에서 추적하는 Markdown의 상대 링크와 이미지 경로, Markdown 제목과 HTML ID를 검사합니다. 외부 URL에는 접속하지 않습니다.

README, docs 아래 Markdown, 사용법 HTML과 문서 이미지만 변경되면 Chromium 검사와 ZIP 업로드를 생략합니다. 확장에 동봉하는 설치 안내와 서드파티 고지는 전체 검사를 실행합니다. 비교 기준이 불확실하거나 ZIP이 필요한 경우 **Extension CI → Run workflow**로 전체 검사를 실행할 수 있습니다.

사용법 배포는 **Publish usage guide → Run workflow**에서 수동으로 실행합니다. 먼저 저장소의 **Settings → Pages**에서 GitHub Actions 배포를 활성화해야 합니다. Pages가 꺼져 있어도 CI에서 사용법 빌드를 검증합니다.

## 검증 현황

- 단위 검사는 얼굴 위치와 영역 판정, 지문 합성, 확장 ID와 권한, 잘못된 빌드 경로와 교체 실패 시 복원을 확인합니다.
- [Chromium 검사](../tests/browser/official-input.spec.mjs)는 모의 제타 화면에서 번들 모델과 샘플 일러스트를 사용합니다. 머리와 볼 조작 검사는 빌드된 확장을 그대로 로드하고 마우스 입력부터 초안과 화면 복원까지 확인합니다. 편집기 단독 검사에는 별도 테스트 호출부를 사용합니다. 실제 서버 답변이나 개인 프로필 복원은 검사하지 않습니다.
- `npm run test:browser -- --grep "M2|T22|FR-13"`로 [머리 쓰다듬기](plans/head-stroke.md)의 효과와 초안 입력, 한글 조합, 복원 중 장면 교체를 확인합니다. [4단계 검증 기록](head-stroke-validation.md)에 모의 화면 결과와 실제 서비스에서 확인할 항목을 정리했습니다.
- `npm run test:browser -- --grep NFR-01`로 쓰다듬기, 볼 클릭과 당김을 각각 20회 측정할 수 있습니다. 테스트 결과 폴더의 `reply-ms.json`에 버튼 해제부터 입력 이벤트까지의 시간을 밀리초로 남깁니다.
- `npm run test:browser -- --grep "calibration|image switch discards|failed storage"`로 [위치 보정](plans/face-calibration.md)을 확인합니다. 시험용 확장의 편집·저장 검사와 배포본의 인물 선택, 적용한 위치에서의 지문 입력, 재시작 복원 검사를 구분합니다.
- 실제 플레이 화면에서는 터치를 켜고 Shift를 누른 채 터치 버튼을 클릭하면 인식 영역이 표시됩니다. 녹색은 현재 손이 닿은 부위입니다. 같은 조작으로 숨길 수 있습니다. 인물 이동, 메뉴 겹침, 터치 끄기에도 손이 남지 않는지 확인하세요.

[정리 기준과 검증 계획](plans/official-player-only.md) · [과거 검증 기록](README.md) · [이전 개발 안내](https://github.com/Dae12-Han/zeta-2.5d/blob/b657fd04b79401a1a00af79d672517c181ee5701/docs/DEVELOPMENT_GUIDE.md)
