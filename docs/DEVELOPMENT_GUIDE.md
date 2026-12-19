# 개발자 안내

설치·첫 실행은 [README](../README.md#설치-안내), 화면별 조작은 [사용법](USER_GUIDE.md)을 참고하세요. 이 문서는 구현 구조·개발 명령·검증 기록을 모은 진입점입니다.

코드 작성·중앙화·검증·커밋 규칙은 [개발·커밋 컨벤션](CONVENTIONS.md)을 따릅니다.

## 현재 배포 구조

`npm run build`는 `extension/manifest.json`에 등록한 세 콘텐츠 스크립트와 얼굴 인식 모듈, 모델, 설치 안내를 `dist/extension`에 복사합니다. `npm run check:build`로 경로를 확인합니다. 빌드 시 MediaPipe 자산을 검증하고 누락된 파일을 내려받습니다.

- `official-hover.js`는 현재 캐릭터 이미지를 확장 프레임의 `detect.mjs`에 전달하고 반환된 좌표를 화면에 맞춥니다. 터치가 켜진 상태에서 Shift를 누른 채 터치 버튼을 클릭하면 인식 영역을 확인할 수 있습니다. 여러 인물의 영역이 겹치면 해당 위치에 반응하지 않습니다. 녹색은 커서가 닿은 부위입니다.

- `official-player.js`가 공식 플레이 방에 토글을 표시하고 프레임과 방 전환을 처리합니다.
- `official-input.js`는 제스처 확정 시 호출할 초안 처리 모듈입니다. 제스처 호출은 아직 테스트 환경에서만 연결합니다.
- 전체 회귀 검사는 `npm ci`, `npm run assets`, `npm test`, `npm run build`, `npx playwright install chromium`, `npm run test:browser` 순서로 실행합니다. 과거 패널 검사는 별도 `dist/legacy` 빌드를 사용합니다.
- 이전 외형을 백업하는 방법은 [백업 안내](LEGACY_INSTALLATION.md)를 참고하세요. 기존 프로필의 저장소를 삭제하거나 새 형식으로 변환하지 않습니다.

## 이전 버전의 아키텍처와 검증 기록

이하 내용은 사이드 패널을 사용하던 버전의 개발 기록입니다. 현재 설치와 조작은 [사용법](USER_GUIDE.md)을 따르세요.

Chrome Manifest V3 확장이 사용자 브라우저에서 동작합니다. 사이드 패널과 제타 탭을 채우는 전체 화면은 같은 장면 UI를 사용합니다. [README의 구성도](../README.md#서비스-아키텍처) · [확장 Manifest](../extension/manifest.json)

| 흐름 | 처리 방식 |
| --- | --- |
| 제타 대화 읽기 | 장면 UI가 Chrome 확장 메시지로 연결된 탭의 상태를 조회합니다. 콘텐츠 스크립트가 제타 웹과 채팅 프레임의 DOM에서 화면에 표시된 대화, 화자, 선택지, 도입부를 읽습니다. |
| 답장·선택지 보내기 | 확장이 현재 방과 입력 상태를 확인한 뒤 제타 웹의 입력창·전송 버튼 또는 선택지를 조작합니다. 전송과 답변 생성은 제타가 처리하며, 새 답변은 대화 화면에서 다시 읽습니다. |
| 사이드 패널과 전체 화면 전환 | 두 화면은 제타 탭의 콘텐츠 스크립트를 통해 읽던 위치와 미전송 초안을 넘깁니다. 방과 전환 ID를 대조하고, 복귀할 상태를 받은 뒤 전체 화면을 닫습니다. |
| 이미지와 연출 | 제타 프로필·도입 이미지는 제타 이미지 서버에서 가져옵니다. MediaPipe 모델·WASM을 번들에 포함하고, 얼굴 분석·지문 판정·Canvas 연출을 브라우저 안에서 실행합니다. |

등록한 외형은 확장 프로그램의 IndexedDB에 캐릭터별로 저장합니다. 방의 도입 이미지 주소는 로컬 캐시에 남기고, 화면 전환에 필요한 읽던 위치와 초안은 열린 탭의 메모리로 전달합니다. [외형 저장소](../src/character/appearance-store.mjs) · [배경 캐시](../src/scene/room-backdrop.mjs) · [장면 전환](../src/app/content.js)

`npm run build`는 Chrome에 불러올 확장을 `dist/extension`에 만듭니다. GitHub Pages에는 공개 사용 안내와 예시 이미지를 배포합니다. 확장 실행과 제타 대화 연결에는 GitHub Pages가 필요하지 않습니다. [확장 빌드](../scripts/build.mjs) · [사용 안내 배포](../.github/workflows/pages.yml)

## 클린 아키텍처

화면이나 저장소가 달라져도 대사 읽기, 초안 합성, 동작 판정을 독립적으로 검증할 수 있도록 책임을 나눕니다. 아래 화살표는 설계 기준의 **코드 의존 방향**을 나타냅니다. 현재 코드는 `scene/`, `character/`, `touch/`처럼 기능별 폴더에 있어서, 각 구성 요소의 실제 위치는 표에서 확인할 수 있습니다. [저장소의 계층·의존성 규칙](../.agents/skills/pjt-dev-spec/references/clean-architecture.md)

```mermaid
flowchart TB
    bootstrap["조립 · Bootstrap"]
    adapters["화면·메시지 어댑터"]
    infrastructure["외부 연동 · Infrastructure"]
    subgraph application["애플리케이션"]
        usecases["유스케이스 · 실행 순서"]
        ports["포트 · 외부 기능의 계약"]
        usecases --> ports
    end
    domain["도메인 · 핵심 규칙"]
    bootstrap --> adapters
    bootstrap --> usecases
    bootstrap --> infrastructure
    adapters --> usecases
    adapters --> domain
    infrastructure --> ports
    infrastructure --> domain
    usecases --> domain
```

| 책임 | 실제 코드 |
| --- | --- |
| **도메인** | 대사를 페이지로 나누고 읽던 위치를 계산합니다. 터치 좌표와 움직임을 계산하고, 행동 문장과 답장 초안을 합치는 규칙을 둡니다. [읽기 규칙](../src/scene/reading.mjs) · [터치 계산](../src/touch/gesture-math.mjs) · [초안 합성](../src/zeta/draft-policy.js) |
| **애플리케이션** | 장면 모드 전환·취소, 눈맞춤 행동 준비, 외형 복원·등록의 순서를 관리합니다. 등록에는 저장소의 `get`·`put`·`delete`와 화면에 적용하는 함수를 인자로 받습니다. [장면 모드](../src/scene/scene-mode-session.mjs) · [눈맞춤 세션](../src/scene/eye-contact-session.mjs) · [외형 세션](../src/character/appearance-session.mjs) |
| **어댑터** | 버튼과 포인터 입력을 세션 호출로 바꾸고, 대사·포커스·접근성 상태와 Canvas 연출을 화면에 표시합니다. [장면 모드 화면](../src/scene/scene-mode-view.mjs) · [대사 화면](../src/scene/novel.mjs) · [터치 렌더러](../src/touch/gesture-renderer.mjs) |
| **외부 연동** | Chrome 메시지와 제타 DOM을 연결하고, IndexedDB와 MediaPipe를 호출합니다. [Chrome 연결](../src/zeta/link.mjs) · [제타 입력창](../src/zeta/composer.js) · [이미지 저장소](../src/character/appearance-store.mjs) · [얼굴 분석](../src/character/face-auto.mjs) |
| **조립** | 진입점에서 화면·세션·외부 연동 구현을 연결합니다. 현재 패널 진입점에는 방 동기화와 답장 전송 순서도 들어 있으며, 콘텐츠 스크립트 진입점에는 메시지 수신과 전체 화면 전환 처리가 함께 있습니다. [패널 진입점](../src/app/panel.mjs) · [장면 모드 조립](../src/app/scene-modes.mjs) · [콘텐츠 스크립트](../src/app/content.js) |

외형 등록이 의존성 주입의 한 예입니다. 패널이 IndexedDB 저장소와 이미지 표시 함수를 `AppearanceSession`에 넘깁니다. 세션은 이미지 적용에 성공한 뒤 저장하고, 캐릭터가 바뀌면 이전 요청의 결과를 적용하지 않습니다. 가짜 저장소와 표시 함수를 넣은 테스트로 이 순서를 검증합니다. [외형 세션 테스트](../src/character/appearance-session.test.mjs)

## 로컬 구현 구조

```text
src/
  touch/        반응 엔진·제스처·렌더링과 인접 테스트
  character/    얼굴 검출·기하·사진 배치·표정 정렬
  scene/        대사 읽기·지문 반응·장면 HTML/CSS
  zeta/         실제 제타 DOM·입력·통신
  app/          패널·content script·background 조립
extension/      Chrome Manifest
assets/         캐릭터·배경 이미지와 출처
vendor/mediapipe/  준비 스크립트로 받는 실행 자산, Git 제외
demos/          가짜 대화창·예시 답변
scripts/        자산 준비·테스트 실행·빌드·경로 검사
docs/           설치·설계·검증 문서
.agents/skills/ 개발 스킬
```

테스트는 대상 코드 옆의 `*.test.mjs`·`*.test.cjs`로 둡니다. `npm test`가 `src/`·`extension/`·`scripts/`의 테스트 파일을 수집합니다.

### 자동 CI와 브라우저 플레이 검사

`Extension CI`는 PR, master push와 수동 실행에서 기존 테스트, 자산 무결성, 확장 빌드·경로, Pages 빌드, Chromium 플레이 검사를 실행합니다. 공개 저장소의 표준 Ubuntu runner를 사용합니다.

브라우저 검사를 로컬에서 실행하려면 개발 의존성과 Chromium을 준비합니다.

```sh
npm ci
npm run assets
npm run build
npx playwright install chromium
npm run test:browser
```

빌드된 확장과 실제 콘텐츠 스크립트·패널·얼굴 검출·전송 어댑터를 사용합니다. 테스트는 제타 형태의 모의 대화방에서 삽화 넘기기, 볼 당기기, 답장 전송·새 답변, 재열기, 패널과 전체 화면의 초안·배경 복원을 확인합니다. 배경 canvas의 픽셀과 화면 표시 상태도 단언합니다.

실패한 검사만 `test-results/`에 PNG를 남깁니다. CI는 해당 PNG만 artifact로 올려 3일 보관하며 성공한 실행은 캡처를 보관하지 않습니다. 녹화와 trace도 생성하지 않습니다. 실제 제타 서버 응답·로그인과 사이트 UI 변경은 로그인된 Chrome에서 별도 검증해야 합니다.

검사 명세는 [무료 CI 스펙](plans/free-ci.md)에 있습니다. 저장소 관리 설정에서 `Tests, build and play flow`를 필수 체크로 지정하면 검사 실패 시 병합을 제한할 수 있습니다.

0.8.12의 CI 실행과 로그인된 Chrome에서 확인한 결과는 [CI와 실제 제타 검증](#ci와-실제-제타-검증)에 기록했습니다.



| 구성 | 책임 |
| --- | --- |
| Chrome Manifest V3·content scripts | 현재 제타 방의 표시된 대화와 입력창을 연결합니다. |
| 전체 화면 | 현재 제타 탭에 장면을 띄우고, 같은 방의 패널과 읽던 위치·미전송 초안을 주고받습니다. |
| 읽기 화면 | 지문·대사를 페이지로 나누고 실제로 읽고 있는 범위를 전달합니다. |
| 지문 규칙·재생 상태 | 대상과 동작을 확인하고, 페이지·방 변경과 중복 연출을 관리합니다. |
| Canvas·반응 엔진 | 손동작 판정, 표정 이미지 합성, 작은 움직임과 복귀를 처리합니다. |
| 로컬 얼굴 분석 | MediaPipe Tasks Vision으로 얼굴 기준점을 검출합니다. |
| 입력·전송 어댑터 | 원래 입력과의 충돌, 방 변경, 중복 전송을 검사합니다. |

눈맞춤 위치는 `src/scene/eye-contact-cues.mjs`, 터치 동작 정보는 `src/touch/gesture-catalog.mjs`가 소유합니다. 기능 전환은 `SceneModeSession`이 취소 가능 여부를 판단하고 `SceneModeView`가 메뉴·ARIA·포커스를 표시하며, `src/app/scene-modes.mjs`에서 실제 세션과 뷰를 조립합니다. SDK 자산은 준비·무결성 검사·빌드가 같은 `scripts/runtime-assets.json` 목록을 사용합니다. [중앙화 검증 기록](CENTRALIZATION_VALIDATION.md)을 참고하세요.

초안 합성은 `src/zeta/draft-policy.js`를 classic Composer와 ES 모듈 패널이 공유하고, `.mjs` 브리지는 로더 차이만 연결합니다. 캐릭터 변경 시 늦은 준비 결과를 막는 revision 검사와 함께 [컨벤션 검토 후 검증 기록](CONVENTION_REVIEW_VALIDATION.md)에 정리했습니다.

전체 화면은 [패널](../src/app/panel.mjs)과 [제타 탭의 연결 코드](../src/app/content.js) 사이에서 방과 전환 ID를 확인합니다. 읽던 위치는 원본 대사의 ID와 문자 위치로 전달해 화면 폭이 달라져도 같은 대사를 찾아요. [패널 동기화 검사](../src/app/panel-sync.test.mjs)와 [장면 열기·닫기 검사](../src/app/content.test.mjs)에서 연결 지연, 다른 탭 전환, 복귀 요청 실패를 검증합니다.

지문 판정과 재생 정책은 DOM·Chrome API에서 분리해 테스트할 수 있도록 구성했습니다. 텍스트 분류 모델은 추가하지 않았으며, 기존 얼굴 분석용 모델과 WASM은 확장에 번들합니다.

## 지문을 표정으로 연결하는 방식

텍스트 감정 분류 모델 대신 **명확한 동작과 주체를 확인하는 한국어 규칙**을 사용합니다.

| 지문 예시 | 연출 |
| --- | --- |
| `하루의 입꼬리가 살짝 올라갔다.` | 미소 |
| `하루는 눈을 천천히 감았다.` | 눈 감기 |
| `하루는 고개를 살짝 숙였다.` | 작은 고개 내림 |

다른 인물의 행동, 사용자 메시지, 인용, 부정·가정과 불명확한 주체는 건너뛰도록 설계했습니다. 완성된 문장이 실제로 표시된 뒤 반응하고, 같은 문장을 반복 조회해도 자동 연출을 반복하지 않습니다. 사용자가 직접 터치하면 터치 반응을 우선합니다.

모든 한국어를 이해하는 기능은 아닙니다. 호칭으로만 등장하는 인물이나 복잡한 문장은 놓치거나 잘못 해석할 수 있습니다.

## 개발 명령

Node.js 20 이상과 npm을 사용하며, 저장소 루트에서 실행합니다. 별도 npm 패키지 설치는 필요하지 않습니다.

| 명령 | 하는 일 |
| --- | --- |
| `npm run assets` | 고정 버전의 공식 얼굴 분석 SDK·WASM·모델 준비 |
| `npm run assets:verify` | 실행 자산 6개의 크기·SHA256 검사 |
| `npm test` | 소스 옆 테스트 수집·실행 |
| `npm run build` | 필요한 파일을 `dist/extension`에 복사 |
| `npm run build:legacy` | 0.1.0의 기존 ID에서 외형을 백업하기 위한 최초 이관용 빌드 |
| `npm run check:build` | 빌드의 Manifest·HTML·모듈·템플릿·이미지 참조 경로 검사 |
| `npm run demo` | Python 3으로 로컬 데모 서버 실행 |

개발은 원본 소스에서 진행하고 다시 빌드합니다. `dist/extension` 안의 파일을 직접 수정하는 방식은 사용하지 않습니다. 실행 자산의 출처·라이선스는 [외부 자산 안내](../THIRD_PARTY_NOTICES.md)를 따릅니다.

## 로컬 데모

확장을 설치하기 전에 화면과 조작 흐름을 확인할 수 있습니다.
먼저 `npm run assets`로 실행 자산을 준비한 뒤, Python 3이 있는 환경에서 실행합니다.

```sh
npm run demo
```

서버가 실행된 터미널을 유지한 채 다음 주소를 엽니다.

[준비된 캐릭터와 미소 지문 데모](http://127.0.0.1:8799/demos/novel-demo.html?sample=prepared&narration=smile)

`대답하기 → 대사 입력 → 제타에 전송`으로 고정 예시 답변과 표정 연결을 체험합니다.
이 화면은 **로컬 가짜 대화창**이며 실제 제타로 메시지를 보내지 않습니다.
[눈맞춤 데모](http://127.0.0.1:8799/demos/novel-demo.html?sample=prepared&interaction=eye-contact)는 `눈맞춤에 답하기 → 장면을 옆으로 드래그 → 반대쪽으로 돌아오기 → 행동 준비`로 체험합니다.
주소의 `narration=smile`을 `eyes` 또는 `bow`로 바꾸면 눈 감기·고개 숙임도 확인할 수 있습니다.
데모 서버는 해당 터미널에서 `Ctrl+C`로 종료합니다.

## 업데이트한 코드 적용

기존에 받아 둔 저장소 폴더에서 다음 명령을 실행합니다. 로컬에서 코드를 수정했다면 변경을 먼저 보존합니다.

0.1.0에서 처음 업데이트한다면 일반 빌드 전에 [외형 백업·최초 이관](LEGACY_INSTALLATION.md)을 진행합니다. 0.1.1부터 Manifest 공개 키를 유지해 설치 폴더 변경에도 ID·저장소를 보존합니다. `build:legacy`는 이전 ID의 백업을 위한 일회성 경로이며, 최초 이관 이후에는 아래 일반 빌드를 사용합니다.

```sh
git pull
npm run assets
npm run build
```

이후 `chrome://extensions`에서 해당 확장의 **새로고침**을 누릅니다. 이미 열어 둔 제타 방에서는 Chrome 확장 아이콘으로 사이드 패널을 연 뒤 **현재 대화방 연결하기**를 누릅니다.

## 실행이 안 될 때

| 증상 | 확인할 내용 |
| --- | --- |
| `package.json`을 찾지 못함 | 터미널의 현재 폴더가 `zeta-miyeonsi`인지 확인합니다. |
| 확장을 로드할 때 manifest 오류 | `npm run build`를 마친 뒤 `dist/extension`을 선택했는지 확인합니다. |
| 모델·WASM을 불러오지 못함 | `npm run assets`, `npm run assets:verify`, `npm run build` 순서로 실행합니다. |
| 제타에 장면 버튼이 없음 | 설치한 Chrome 프로필의 실제 대화방에서 Chrome 확장 아이콘을 열고 **현재 대화방 연결하기**를 누릅니다. |
| 전체 화면을 열어도 사이드 패널이 남음 | 현재 제타 탭에서 전체 화면이 열렸는지 확인하고 사이드 패널을 직접 닫습니다. |
| 로컬 데모에서 8799 포트 사용 중 오류 | 이전에 실행한 데모 서버가 있는지 확인합니다. 이미 실행 중인 데모라면 위 주소로 접속합니다. |
| 연결·전송 시간 초과 | 원래 제타 대화 기록과 입력창에서 결과를 먼저 확인합니다. 결과 확인 전에는 재전송하지 않습니다. |

## 검증 현황

### CI와 실제 제타 검증

2026-12-16에 원격 `master`의 `551a3ef`를 기준으로 확장 0.8.12를 검증했습니다. [검증 기준 커밋](https://github.com/Dae12-Han/zeta-miyeonsi/commit/551a3ef113d07bc4041631952c43bf4ec8e41f0c)

#### GitHub Actions

`Extension CI`의 `Tests, build and play flow`가 통과했습니다. 실행 자산 준비·무결성, 기존 테스트, 확장 빌드·경로, Pages 빌드, 모의 제타 대화방에서의 Chromium 플레이 검사가 모두 성공했습니다. 같은 커밋의 로컬 빌드에서도 확장 참조 경로 69개를 확인했습니다. [CI 실행 결과](https://github.com/Dae12-Han/zeta-miyeonsi/actions/runs/49720831071)

#### 실제 제타

로그인된 Chrome의 Gemini 프로필에서 0.8.12를 다시 로드하고, 「로판 엑스트라로 빙의되었다.」 대화방에서 아래 순서로 한 차례 확인했습니다.

| 확인 항목 | 조작과 결과 |
| --- | --- |
| 연회장 배경 유지 | 사이드 패널에서 연회장 배경을 확인했습니다. `전체 화면`으로 바꾸고 대사를 넘긴 뒤에도 배경이 유지됐고, 새 답변 장면에도 같은 배경이 보였습니다. |
| 터치와 초안 준비 | 세드릭의 장면에서 `너에게 닿기 → 볼 살짝 당기기`를 골라 볼의 원을 드래그했습니다. `준비한 행동 확인`을 열자 세드릭을 대상으로 한 행동 문장이 확장 답장 칸과 제타 입력창에 들어 있었습니다. |
| 전송 | 확장에서 `대답하기`를 한 번 눌렀습니다. 제타 원본 대화에 행동 메시지 한 건이 올라갔고 확장에는 다음 답변을 기다리는 화면이 표시됐습니다. |
| 새 답변 | 제타에 세드릭의 답변이 도착하자 확장이 그 답변의 첫 문장으로 자동 전환했습니다. |
| 제타로 복귀 | `제타로 돌아가기`를 눌러 같은 방으로 복귀했습니다. 제타 대화에서 내 메시지 한 건과 새 답변을 확인했고 입력창은 비어 있었습니다. 사이드 패널을 다시 열자 같은 대사와 연회장 배경이 보였습니다. |

### 최근 검증 · 2026-12-15 머지

전체 화면 재연결과 대화 중 삽화 표시가 `0.6.0`에 반영됐습니다. 아래 실제 제타 결과는 두 변경을 함께 빌드한 `0.5.5`를 Chrome에 로드해 확인한 기록입니다.

| 범위 | 확인한 내용·근거 |
| --- | --- |
| 전체 화면 재연결 | 플롯 프로필에서 대화방에 들어간 뒤 새로고침 없이 전체 화면을 열었습니다. 다음 장면으로 넘기고 제타로 돌아온 뒤 사이드 패널을 다시 열자 읽던 위치가 이어졌습니다. [PR #25 검증](https://github.com/Dae12-Han/zeta-miyeonsi/pull/25) |
| 대화 중 삽화 | 실제 제타에서 아르웬의 대사 뒤 22번째 장면에 연회장 삽화가 표시되고, 23번째 장면에 나레이션이 이어졌습니다. 사이드 패널과 전체 화면 양쪽에서 같은 삽화를 확인했습니다. [PR #26 검증](https://github.com/Dae12-Han/zeta-miyeonsi/pull/26) |

각 PR 브랜치에서 `npm test` 270개가 통과했습니다.

### 이전 검증 기록

아래 표의 자동 검사 결과는 2026-12-14 컨벤션 검토 후 수정본 기준입니다. 같은 날 게시본 `3a7316d`를 Chrome Gemini 프로필에 로드·재로드해 실제 제타의 캐릭터 전환 경합·입력 보존·거리 조작·전송을 확인하고, 늦은 실패·자동 외형 재연결·다른 방 전환을 추가 검증했습니다. 실제 제타 결과는 각 기록의 검증 시점을 따릅니다. 표의 결과는 각 기록의 환경·표본에 한정되며, 다른 캐릭터·기기까지 동일하게 동작한다는 보장은 아닙니다.

| 범위 | 확인한 내용·근거 |
| --- | --- |
| 자동 검사 | 컨벤션 검토 후 수정본의 전체 테스트 175개, 실행 자산 6개 무결성, 확장 빌드와 참조 경로 56개를 통과했습니다. [컨벤션 검토 후 검사](CONVENTION_REVIEW_VALIDATION.md) · [중앙화 검사](CENTRALIZATION_VALIDATION.md) · [이미지·Actions 보안 검사](SECURITY_HARDENING.md) · [신규 시작 검사](FRESH_START_VALIDATION.md) |
| 캐릭터 전환 경합 | 실제 Composer의 준비 성공 응답을 보류한 A→B·A→B→A와 실제 `draft_changed` 실패를 보류한 A→B에서 이전 완료·대기 상태 미적용과 입력 보존을 확인했습니다. [첫 후속 검증](CONVENTION_REVIEW_VALIDATION.md#live-zeta-2026-12-14) · [추가 경합 검증](CONVENTION_REVIEW_VALIDATION.md#live-zeta-races-2026-12-14) |
| 자동 외형 재연결 | 확장 option의 선택 값을 임시로 불일치시킨 뒤 실제 context 조회·목록 교체로 자동 재연결을 실행했습니다. 수동 change 이벤트 없이 이전 성공 응답을 배제하고 native 초안을 보존했습니다. 서버의 프로필 이미지를 실제 변경한 결과는 아닙니다. [재현 방법·한계](CONVENTION_REVIEW_VALIDATION.md#live-zeta-races-2026-12-14) |
| 다른 방 전환 | 실제 활성 탭을 다른 제타 방으로 전환하고, 이미 진행 중인 조회로 새 방에 연결한 뒤 이전 성공·실패 응답이 새 안내·입력을 덮지 않음을 확인했습니다. 이전 요청 종료 후 새 준비와 대기 유지도 확인했습니다. 보류 중 새 pending ID를 먼저 만드는 조합은 VM 검사 범위입니다. [순서·결과](CONVENTION_REVIEW_VALIDATION.md#live-zeta-races-2026-12-14) |
| 추가 검사 전송·복원 | 네 경합 판정 구간의 앱 전송 요청은 0회였습니다. 이후 창 복귀 조작 중 테스트 문장 1건이 실제 전송됐습니다. 두 방의 초안과 원래 캐릭터·동작·준비 상태, 통신 함수를 복원했습니다. [실수·복원·검증 범위](CONVENTION_REVIEW_VALIDATION.md#live-zeta-races-2026-12-14) |
| 입력 보존·거리·전송 후속 검사 | 같은 게시본에서 공백·LF 줄바꿈 보존, 가까이·멀리 드래그·중립·취소·확정, 실제 전송·서버 답변·장면 자동 전환·원래 방 복귀를 확인했습니다. 정상 검증 1건 외 조작 실수 전송 1건이 있었고 경합 검사 중 추가 전송은 없었습니다. 복원과 한계도 [후속 기록](CONVENTION_REVIEW_VALIDATION.md#live-zeta-2026-12-14)에 구분했습니다. |
| 실제 제타 연결 | 장면 열기·터치·명시적 전송·새 서버 답변·장면 자동 전환·읽던 페이지 유지·원래 방 복귀를 확인했습니다. [실제 전환 검사](REPOSITORY_LAYOUT_VALIDATION.md#최신-답변-누락-수정과-실제-전환-재검증--2026-12-10) |
| 준비 표정 연출 | 실제 서버 답변의 미소·눈 감기와 조작 없는 중립 복귀, 같은 페이지의 중복 재생 방지를 확인했습니다. 연출 검증 요청으로 얻은 제한된 답변입니다. [표정 검사](EXPLICIT_NARRATION_VALIDATION.md) |
| 이미지·재시작 | 실제 파일 선택창에서 기본·미소 이미지 등록, 장면 재열기 복원과 별도 신규 설치 흐름을 확인했습니다. [이미지 검사](SCENE_IMAGES_VALIDATION.md) · [신규 시작 검사](FRESH_START_VALIDATION.md) |
| 외형 업데이트 유지 | 0.1.1의 고정 ID·외형 백업 이관을 추가했습니다. 자동 검사 183개, 두 빌드 각 58개 경로·72개 파일 일치가 통과했습니다. 실제 제타의 같은 다중 캐릭터 방에서 공통 데모의 선택·파일을 두 캐릭터 키에 연결해 기존 ID→고정 ID 이관, 저장 분리, 같은 위치 재로드와 다른 폴더 업데이트 후 복원을 확인했습니다. 캐릭터 고유 외형 생성 검사는 아닙니다. 실제 이미지 백업 왕복에서 원본 바이트도 일치했습니다. 파일 입력은 DevTools로 채웠으며 실제 가져오기 처리를 거쳤습니다. 기존 초안·대화가 보존됐고 이번 후속 전송은 0회입니다. [절차·완료 범위](SCENE_IMAGES_VALIDATION.md#appearance-update-2026-12-14) |
| 제타 이미지 제작·등록 UI | 만들기·파일 선택·캐릭터별 등록의 세 단계와 새 탭 제작 진입을 추가했습니다. 전체 테스트 183개·자산 6개·최종 빌드 경로 57개·공개 안내 Pages 빌드, 320px 로컬 화면의 키보드·스크롤을 확인했습니다. 실제 서도혁 방에서 제타 생성 기록의 JPG 다운로드→기본 파일 선택창→등록→확장 재로드·사이트 새로고침 후 복원을 통과했습니다. 생성 결과는 옆모습·발끝 잘림과 원본 얼굴 차이가 있어 완전한 전신·동일 인물 생성으로 보지 않습니다. [절차·한계](SCENE_IMAGES_VALIDATION.md#zeta-image-flow-2026-12-14) |
| 볼 당김 | 최대 입력의 변위·격자 검사를 수행했습니다. 캡처 종료 순서 수정 후 실제 제타의 좌우·대각선 큰 드래그 10회에서 입력·놓은 뒤 복귀를 확인했습니다. [변형 검사](CHEEK_PULL_VALIDATION.md) · [반복 입력 검사](FRESH_START_VALIDATION.md#캡처-종료-순서에-따른-간헐적-누락-수정) |
| 거리 상호작용 | 실제 제타에서 미리 보기·취소·행동 준비·전송·새 답변 전환, 지원 지문의 거리 적용과 다음 대사의 초기화를 확인했습니다. [거리 검사](DISTANCE_INTERACTION_VALIDATION.md) |
| 눈맞춤 데모 | 로컬에서 피하기→복귀·취소·초안 보존·명시적 전송·고정 예시 답변과 좁은 화면을 확인했습니다. 실제 서버의 눈맞춤 지문·전송 검증으로 집계하지 않습니다. [시선 검사](EYE_CONTACT_VALIDATION.md) |

실제 지문 34개를 세 동작 기준으로 다시 검토한 개발 표본에서는 정답 동작 4개 중 3개를 검출했고 잘못 추가한 동작은 없었습니다. 한 사람이 주석한 소규모 표본이며 일반적인 분류 정확도를 뜻하지 않습니다. [표본과 한계](EXPLICIT_NARRATION_VALIDATION.md#이전-로컬-화면-검증)를 따릅니다.

긴 삽입구·복합 문장·불명확한 대상은 놓칠 수 있습니다. 다른 캐릭터의 표정 파일 품질, 다양한 구도·기기의 자연스러움과 실제 사용성은 추가 검증 대상입니다. 지문 미검출의 알려진 범위와 [남은 검증 계획](DEMO_VALIDATION_PLAN.md)을 확인하세요.

## 개발 과정과 판단 근거

각 문서의 목적과 검증 범위는 [전체 문서 안내](README.md)에서 찾을 수 있어요.

| 문서 | 담은 내용 |
| --- | --- |
| [개발 문서](DEVELOPMENT_DRAFT.md) | 기획 의도·계층별 책임·유지하는 계약·기능 구현 과정 |
| [결정 기록](decision-log.md) | 선택한 방식·대안·판단을 바꾼 계기·한계 |
| [AI 코드 재검증 기록](AI_CODE_VALIDATION.md) | 사용자 피드백으로 발견한 실패·원인·수정·재검증 사례 |
| [상호작용 표현 조사](INTERACTION_EXPRESSION_RESEARCH.md) | 실제 표현을 기능 기획에 연결한 조사 |
| [구현 참고 자료](INTERACTION_REFERENCES.md) | 상호작용·렌더링 구현에서 참고한 자료 |

AI 개발 스킬의 역할·사용 예시는 [README](../README.md#ai-개발-스킬)에 있습니다.
