# 2.5D for Zeta · 개발 안내

[설치](INSTALLATION.md) · [사용법](USER_GUIDE.md) · [SRS](SRS.md) · [컨벤션](CONVENTIONS.md) · [이전 버전 복구](LEGACY_INSTALLATION.md)

## 로컬 구현 구조

[Manifest](../extension/manifest.json)가 각 정책을 사용하는 모듈보다 먼저 로드합니다. 마지막에 실행되는 플레이어가 장면 감시, 터치 토글과 제스처를 연결합니다. 플레이어가 URL과 상위 프레임을 확인하고 방 키와 터치 설정을 세션에 전달합니다. 세션은 같은 방에서 터치를 끌 때 입력창 식별 정보를 유지하고 방을 바꾸거나 떠날 때 초기화합니다.

| 변경하려는 동작 | 시작할 파일 |
| --- | --- |
| 보정 타원 배치, 이동 한계, 반지름과 보호선 검증, 좌표 복사 | [official-calibration-geometry.js](../src/zeta/official-calibration-geometry.js) |
| 보정 초안 편집과 저장 중 잠금, 적용과 취소 | [official-calibration.js](../src/zeta/official-calibration.js) |
| 얼굴 영역 지정, 보호선 이동과 부위별 크기 조절 화면 | [official-calibration-view.js](../src/zeta/official-calibration-view.js) |
| 이미지별 보정 키와 로컬 저장소 읽기·쓰기 순서 | [official-calibration-store.js](../src/zeta/official-calibration-store.js) |
| 터치 설정의 기본값, 복원과 저장 실패 처리 | [official-touch-settings.js](../src/zeta/official-touch-settings.js) |
| 식별값과 대사로 조작 대상 선택 및 장면 동일성 판정 | [official-scene.js](../src/zeta/official-scene.js) |
| 대사와 이미지 탐색, 노드별 식별값 부여, 화면 좌표와 원본 크기 측정, 변경 감시 | [official-player-dom.js](../src/zeta/official-player-dom.js) |
| 기존 메뉴를 피하는 토글 위치 계산 | [official-toggle-layout.js](../src/zeta/official-toggle-layout.js) |
| 터치 버튼과 안내 표시, 크기 측정과 배치 갱신 | [official-toggle-view.js](../src/zeta/official-toggle-view.js) |
| 방 전환, 터치 세션 시작·종료와 보정 편집 잠금 | [official-player-session.js](../src/zeta/official-player-session.js) |
| 브라우저 이벤트와 Chrome 저장소 연결, 세션 조립과 표시용 토큰 조회 | [official-player.js](../src/zeta/official-player.js) |
| 입력 시작·취소·한 번의 확정, 입력 감시와 화면 복원 감시의 종료 | [official-action-session.js](../src/zeta/official-action-session.js) |
| 행동별 지문, 초안 합성과 중복·길이 판정 | [official-draft.js](../src/zeta/official-draft.js) |
| 입력창 탐색과 변경 감지, 한글 조합 보호, 편집과 결과 확인 | [official-input.js](../src/zeta/official-input.js) |
| 화면 좌표 변환과 여러 인물의 호버 영역 중첩 판정 | [official-hover-policy.js](../src/zeta/official-hover-policy.js) |
| 인식 프레임과 메시지 포트, 요청 ID 확인, 시간 제한과 취소 전송 | [official-detector-client.js](../src/zeta/official-detector-client.js) |
| 보정값 우선 조회, 자동 결과 캐시, 얼굴·눈·윤곽 요청 순서와 취소 | [official-face-resolution.js](../src/zeta/official-face-resolution.js) |
| 화면 인물과 토큰 연결, 윤곽 필요 여부, 가림 확인과 손 표시 | [official-hover.js](../src/zeta/official-hover.js) |
| 홍채와 눈꺼풀 검증, 시선 방향 계산과 화면 복원 | [official-zones.mjs](../src/character/official-zones.mjs), [official-gaze.js](../src/zeta/official-gaze.js), [official-gaze-view.js](../src/zeta/official-gaze-view.js) |
| 타원 판정, 최대 이동 거리와 격자 계산, 호버·보정의 표시 가능 여부와 Canvas 패치·마스크 관리 | [official-touch-math.js](../src/zeta/official-touch-math.js)와 [official-touch-surface.js](../src/zeta/official-touch-surface.js) |
| 머리와 볼 전환, 머리 판정과 복원 | [official-touch-router.js](../src/zeta/official-touch-router.js), [official-hair.js](../src/zeta/official-hair.js), [official-hair-view.js](../src/zeta/official-hair-view.js) |
| 볼 클릭과 당김 판정, 조작 취소, 복원과 재잡기 | [official-cheek.js](../src/zeta/official-cheek.js) |
| 마우스 캡처와 후속 클릭 처리, 볼 변형과 정리 | [official-cheek-pointer.js](../src/zeta/official-cheek-pointer.js)와 [official-cheek-view.js](../src/zeta/official-cheek-view.js) |
| 이미지 서버 제한, 다운로드, 디코딩, 프레임 통신 | [detect.html](../src/character/detect.html)과 [detect.mjs](../src/character/detect.mjs) |
| MediaPipe 실행과 전신 일러스트 재시도 | [face-auto.mjs](../src/character/face-auto.mjs) |
| 얼굴 경계와 눈·입 기준점, 머리와 양쪽 볼의 타원 | [face-geometry.mjs](../src/character/face-geometry.mjs)와 [official-zones.mjs](../src/character/official-zones.mjs) |

터치를 켜면 `mountTouch`가 포인터를 한 번 등록합니다. 라우터가 처음 누른 부위에 따라 머리와 볼 세션 중 하나를 선택합니다. 답장 입력창이 없을 때 시작한 터치는 화면에만 반영합니다. 처음 누른 장면과 답장 입력창이 유지된 채 같은 부위 안에서 놓으면 행동 입력 세션이 머리 쓰다듬기(M2), 볼 찌르기(M9), 볼 당기기(M10)에 맞는 문구를 초안 모듈에서 찾아 입력을 한 번 요청합니다. 플레이어의 `captureAction`은 처음 확인한 입력창을 고정합니다. 입력 모듈은 포커스를 옮긴 직후 다시 검사하고 입력 80ms 뒤에 초안이 유지됐는지 확인합니다. 머리 클릭은 시각 효과만 표시합니다. 한글 조합 중인 답장 칸에 포커스가 있으면 해당 누름만 차단합니다. 입력이 끝나도 복원 중에는 장면을 감시하며 터치를 끄거나 방을 떠나면 포인터와 표시를 정리합니다. 확장은 대사를 전송하지 않습니다.

머리와 볼 세션은 처음 누른 인물의 토큰을 표시기에 전달합니다. 두 표시기는 플레이어가 주입한 `openSurface`를 호출합니다. 플레이어는 현재 세션에서 토큰에 해당하는 이미지를 찾을 때만 합성기를 엽니다. 같은 주소와 이름의 다른 인물로 대체하지 않습니다.

`official-player-dom.js`는 대사 영역과 이미지에 노드별 식별값을 부여합니다. 장면 판정에는 식별값과 문자열만 전달합니다. 감시 중에 대사가 잠시 바뀌었다가 돌아오는 경우를 구분하기 위해 DOM 변경 기록에서 대사 영역의 제거, 새로 나타났다 사라진 문구와 이전 텍스트를 확인합니다. 답장 폼의 글자 수와 버튼 문구는 대사에서 제외합니다.

호버는 인물별 토큰과 영역으로 후보를 고른 뒤 실제 이미지가 가려졌는지 확인합니다. [조립 시험](../src/zeta/official-touch-contract.test.mjs)은 세션과 표시기에 전달한 값, 장면 판정과 화면 좌표 계산에 들어간 인자를 검사합니다. 객체의 속성, `Map`의 키와 값, `Set`의 항목을 따라가며 시험에 사용한 이미지·입력창·신호 등의 참조가 섞이는지 확인합니다.

플레이어는 터치 세션마다 얼굴 좌표 선택 모듈에 원본 크기 측정, 보정값 읽기와 인식 클라이언트의 `detect`를 연결합니다. 호버는 인물별 토큰, 이미지 주소와 자연 크기를 전달합니다. 선택 모듈은 보정값을 먼저 읽고 원본 크기가 맞는 자동 인식 결과를 최대 12개 주소까지 재사용합니다. 터치 영역을 먼저 표시하고 눈과 윤곽은 같은 인식기에서 한 번에 한 건씩 처리합니다.

보정 편집 세션과 저장소는 먼저 로드된 `official-calibration-geometry.js`의 `issue`와 `snapshot`을 공유합니다. 편집 세션은 적용 직전에 플레이어가 제공한 `placementIssue`로 현재 화면에서 변형할 여백도 확인합니다. 저장소는 이미지 원본 크기에 맞는 보정값만 복원합니다. [보정 시험](../src/zeta/official-calibration.test.mjs)에서 편집 세션을 로드하지 않고 저장과 복원을 별도로 확인합니다.

인식 클라이언트는 첫 요청에 숨김 프레임을 붙이고 준비 시간까지 포함해 요청마다 최대 15초를 기다립니다. 인물이 바뀌면 선택 모듈이 이전 요청을 취소합니다. 전송 전에는 요청을 버리고 전송 후에는 포트로 `null`을 보냅니다. 대사 컨테이너만 바뀌면 터치 좌표를 유지하고 눈과 윤곽 요청을 중단합니다. 탭을 숨기면 목록을 비우고 터치를 끄거나 방을 떠나면 캐시와 인식 프레임도 정리합니다.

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
- 현재 소스로 확장을 빌드한 뒤 `npm run test:browser -- --grep FR-18`로 시선의 방향·복원, 볼 조작, 저장한 보정값 복원과 화자 전환을 확인합니다. [0.15.1 검증 기록](gaze-validation.md)에 모의 화면의 픽셀 비교와 실제 제타에서 확인할 항목을 정리했습니다.
- 실제 플레이 화면에서는 터치를 켜고 Shift를 누른 채 터치 버튼을 클릭하면 인식 영역이 표시됩니다. 녹색은 현재 손이 닿은 부위입니다. 같은 조작으로 숨길 수 있습니다. 인물 이동, 메뉴 겹침, 터치 끄기에도 손이 남지 않는지 확인하세요.

[정리 기준과 검증 계획](plans/official-player-only.md) · [과거 검증 기록](README.md) · [이전 개발 안내](https://github.com/Dae12-Han/zeta-2.5d/blob/b657fd04b79401a1a00af79d672517c181ee5701/docs/DEVELOPMENT_GUIDE.md)
