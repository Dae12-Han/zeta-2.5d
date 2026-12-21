# 2.5D

**최애와의 거리, 0.5차원.**

**2.5D for Zeta**는 제타 공식 비주얼노벨에서 캐릭터의 얼굴을 인식하는 Chrome 확장 프로그램입니다. 플레이 화면에서 **터치 꺼짐**이 보이면 눌러서 켜세요. 얼굴이 인식되면 머리나 볼에 마우스를 올렸을 때 펼친 손이 나타나고, 마우스 왼쪽 버튼을 누르는 동안에는 쥔 손으로 바뀝니다.

답장 입력창이 보이면 버튼을 누르지 않고 장면 위에서 마우스를 움직여 보세요. 양쪽 눈을 인식하면 눈동자가 포인터를 따라옵니다. 여러 인물이 보일 때는 현재 화자 한 명을 구분할 수 있어야 합니다. 마우스를 움직이기만 하면 초안과 대화는 그대로 유지됩니다.

대사를 읽는 중에도 머리를 쓰다듬거나 볼을 클릭하고 살짝 당겨 보세요. 머리나 볼 타원 바로 밖에서도 인물 위에 손 모양이 뜨면 클릭하거나 드래그할 수 있습니다. 답장 입력창이 열리기 전에는 캐릭터만 움직입니다. 입력창이 열린 뒤 머리나 볼에서 드래그를 시작하면 타원 밖으로 멀리 끌어도 같은 인물의 어깨나 옷 위에서 놓을 때 초안에 행동 지문이 한 줄 추가됩니다. 다른 터치 부위나 빈 배경에서 놓으면 취소됩니다. 머리를 클릭만 하면 머리카락이 잠깐 눌리고 지문은 들어가지 않습니다. 인물 수와 관계없이 터치한 캐릭터의 이름이 지문에 들어갑니다. 예를 들어 하늘의 머리를 쓰다듬으면 `*하늘의 머리를 부드럽게 쓰다듬는다.*`가 추가됩니다. 작성 중인 글은 그대로 남습니다. 내용을 확인하고 제타에서 직접 전송하세요. 얼굴 인식은 브라우저 안에서 처리합니다.

터치 위치가 어긋나면 **위치 보정**을 누르세요. 일부 인물만 인식되지 않으면 **위치 보정**에서 이름 옆에 **영역 지정**이 표시된 인물을 선택하세요. 아무도 인식되지 않으면 **영역 지정** 버튼을 누르세요. 얼굴 영역은 머리카락 위부터 턱 끝까지 그려 주세요.

머리나 양쪽 볼 중 하나를 선택하고 **가로**와 **세로** 슬라이더로 타원 크기를 맞추세요. 머리 타원 아래에 민트색 **보호선**을 놓으세요. 보호선 아래는 머리를 쓰다듬어도 움직이지 않습니다. 타원과 보호선을 조정하고 적용하면 같은 Chrome 프로필에서 이미지 주소와 원본 크기가 같을 때 다른 방에서도 저장한 위치와 크기를 사용합니다.

## 설치 안내

Chrome 116 이상과 Node.js 20 이상에서 저장소 루트의 다음 명령을 실행하세요.

```sh
npm run build
npm run check:build
```

1. Chrome에서 `chrome://extensions`를 열고 개발자 모드를 켭니다.
2. **압축해제된 확장 프로그램 로드**에서 `dist/extension`을 선택합니다.
3. 제타의 공식 비주얼노벨 플레이 화면을 새로 엽니다. 일반 채팅방과 작품 소개 화면에서는 토글이 나타나지 않습니다.

[사용법](docs/USER_GUIDE.md) · [업데이트와 데이터 보존](docs/INSTALLATION.md) · [요구사항](docs/SRS.md) · [개발자 안내](docs/DEVELOPMENT_GUIDE.md) · [얼굴 보정과 시선 검증 기록](docs/gaze-validation.md)

## 서비스 아키텍처

[장면 판정](src/zeta/official-scene.js)은 이미지와 대사 영역의 식별값, 이미지 주소, 인물 이름과 대사를 비교해 처음 누른 장면이 유지되는지 확인합니다. [터치 버튼](src/zeta/official-toggle-view.js)은 기존 메뉴를 피할 수 있는 위치에 표시됩니다.

[플레이어 세션](src/zeta/official-player-session.js)이 방 전환과 터치 설정에 따라 조작을 시작하거나 종료하고, 위치 보정 중에는 다른 조작을 막습니다. [플레이어](src/zeta/official-player.js)는 브라우저 이벤트와 입력창, [호버](src/zeta/official-hover.js)를 연결합니다. [얼굴 좌표 선택 모듈](src/zeta/official-face-resolution.js)은 저장한 보정값을 먼저 확인합니다. 같은 주소와 원본 크기로 인식한 결과는 재사용하고, 필요한 얼굴·눈·윤곽 정보만 [인식 클라이언트](src/zeta/official-detector-client.js)에 요청합니다. [시선 계산](src/zeta/official-gaze.js)과 [눈동자 표시](src/zeta/official-gaze-view.js)는 눈 윤곽과 홍채를 인식한 경우에만 작동합니다. 눈 좌표는 보정값에 저장하지 않습니다.

[터치 라우터](src/zeta/official-touch-router.js)는 처음 누른 부위에 따라 [머리](src/zeta/official-hair.js)와 [볼](src/zeta/official-cheek.js) 중 한 곳에만 조작을 전달합니다. 플레이어는 처음 누른 인물의 토큰으로 현재 이미지를 찾습니다. 대상이 바뀌면 표시와 입력을 취소합니다. [행동 입력 세션](src/zeta/official-action-session.js)은 처음 누른 시점의 장면과 입력창을 확인해 지문을 한 번만 요청합니다. [초안 모듈](src/zeta/official-draft.js)은 행동별 문구를 정하고 마지막 내용 줄과 같은 지문을 건너뜁니다. [입력 모듈](src/zeta/official-input.js)은 기존 글을 보존하며 입력창에 지문을 추가합니다.

[위치 보정](src/zeta/official-calibration.js)과 저장소는 같은 [좌표 계산 모듈](src/zeta/official-calibration-geometry.js)로 타원의 크기와 겹침, 머리 보호선을 확인합니다. 적용한 좌표와 이미지 크기는 [이미지 주소의 해시](src/zeta/official-calibration-store.js)를 키로 Chrome 로컬 저장소에 보관합니다. 터치 설정은 모든 방에서 공유합니다. 이전 패널, 데모와 외형 백업 도구는 [Git 이력에서 복구](docs/LEGACY_INSTALLATION.md)할 수 있습니다.

## AI 기반 개발 및 검증

AI와 협업하면서 설계 누락, 요청 범위를 벗어난 코드 수정, 불충분한 검증으로 인한 문제를 줄이기 위해 프로젝트에 맞는 세 가지 AI 스킬을 직접 제작하고 CI를 구축했습니다.

Codex의 [저장소 작업 가이드](AGENTS.md)에서 작업별로 읽을 문서와 사용할 스킬, 검증 순서를 확인할 수 있습니다.

**구현 전 계획 → 구현 → 변경 범위 확인 → CI 자동 검증 → PR 리뷰**

<details>
<summary><strong>1. 구현 전 설계</strong> · pjt-dev-spec</summary>

AI가 요구사항을 전달받고 바로 구현에 착수하면 기존 코드의 구조와 의존성을 놓치거나 이미 있는 기능을 중복 구현할 수 있습니다. 이를 방지하기 위해 구현 전에 현재 코드를 조사하고 설계 결정의 근거를 문서화하는 스킬을 제작했습니다.

- 기존 코드와 요구사항의 차이 분석
- 구현 방식 비교 및 아키텍처 설계
- 기존 코드의 재사용 가능성과 의존성 검토
- 구현 순서와 완료 조건, 검증 기준 정의

[스킬 지침 보기](.agents/skills/pjt-dev-spec/SKILL.md)

</details>

<details>
<summary><strong>2. 변경 범위 관리</strong> · scope-guard</summary>

AI가 코드를 수정하면서 요청하지 않은 리팩토링을 진행하거나 기존의 별개 문제까지 함께 수정하면 작업 범위가 커집니다. 각 변경이 요청을 충족하는 데 필요한지 판단하기 위해 사용자 요청과 실제 코드 변경 사항을 대조하는 스킬을 제작했습니다.

- 요청 사항과 실제 Git diff 대조
- 필수 연동 수정과 범위 밖 변경 구분
- 기존 사용자 작업 및 기능 보존 확인
- 변경 사항과 검수 항목의 누락 점검

[스킬 지침 보기](.agents/skills/scope-guard/SKILL.md)

</details>

<details>
<summary><strong>3. 자동화된 검증</strong> · GitHub Actions CI</summary>

코드를 수정하면 기존 기능이 동작하지 않는 회귀 문제가 생길 수 있습니다. 수동 검증에서 빠뜨리기 쉬운 항목을 매 PR마다 같은 환경과 기준으로 검사하고 회귀를 조기에 발견하기 위해 CI를 구축했습니다.

- 확장 프로그램 버전과 문서 링크 검사
- 단위 테스트 및 실행 자산 무결성 검사
- 확장 프로그램 빌드 및 파일 경로 검사
- 공개 가이드 빌드 검사
- Playwright를 활용한 Chromium 브라우저 동작 검증

CI가 문서만 변경된 것으로 판정한 PR에서는 브라우저 검사를 건너뜁니다. 브라우저 검사는 모의 제타 화면에서 빌드된 확장 프로그램을 실행하며, 실제 제타 서비스에서의 동작은 별도로 검증합니다.

[워크플로 보기](.github/workflows/ci.yml)

</details>

<details>
<summary><strong>4. PR 리뷰 및 머지 판단</strong> · pr-review</summary>

AI가 구현을 완료했다고 보고하거나 자동 테스트를 통과하더라도 실제 사용자 환경에서는 문제가 발생할 수 있습니다. PR 설명만으로는 코드의 영향과 검증 범위를 파악하기 어려워 실제 변경 코드와 실행 경로, 검증 근거를 함께 검토하는 스킬을 제작했습니다.

- 실제 변경 코드와 호출 경로 추적
- 잠재적 결함 및 기존 기능의 회귀 가능성 검토
- 자동 테스트와 실제 서비스 검증 결과 구분
- 최신 GitHub 상태와 CI 결과를 바탕으로 머지 가능 여부 판단

[스킬 지침 보기](.agents/skills/pr-review/SKILL.md)

</details>

<details>
<summary><strong>실제 개발 과정에서 발견한 문제</strong> · 검증 사례 4건</summary>

AI가 작성한 코드를 실제 사용 환경에서 다시 검증하면서 발견한 문제와 당시 테스트에서 놓친 조건을 정리했습니다.

| 사례 | 기존 검증에서 놓친 부분 |
| --- | --- |
| 새 답변이 도착해도 이전 답변이 표시되는 문제 | 실제 제타와 테스트 환경의 DOM 구조 차이 |
| 볼을 크게 당기면 윤곽이 뾰족해지는 문제 | 작은 얼굴에서 최대로 드래그했을 때의 변형 |
| 볼 드래그가 간헐적으로 무시되는 문제 | 실제 브라우저에서 포인터 캡처가 해제되는 순서 |
| 특정 미소 지문에 반응하지 않는 문제 | 테스트 예시와 실제 AI 답변의 표현 차이 |

[AI 코드 재검증 기록](docs/AI_CODE_VALIDATION.md) · [사용자 피드백과 PR 리뷰를 통해 개선한 사례](docs/FEEDBACK_FIXES.md) · [기능별 검증 현황](docs/DEVELOPMENT_GUIDE.md#검증-현황)

</details>

<details>
<summary><strong>Codex에서 쓰는 예시와 개발 자료</strong></summary>

```text
$pjt-dev-spec 새 지문 연출을 추가하기 전에 개발 스펙을 써 줘.
$scope-guard 이번 변경에 요청 범위를 벗어난 부분이나 검수 누락이 있는지 확인해 줘.
$pr-review 이번 PR의 변경과 검증 근거를 리뷰해 줘.
```

범위 검사 스크립트는 Python 3.10 이상과 프로젝트의 Git 저장소에서 실행합니다.

[PR 본문 양식](.github/PULL_REQUEST_TEMPLATE.md) · [계층·의존성 규칙](.agents/skills/pjt-dev-spec/references/clean-architecture.md) · [코드 조사 지도](.agents/skills/pjt-dev-spec/references/project-context.md) · [스펙 템플릿](.agents/skills/pjt-dev-spec/assets/spec-template.md)

</details>
