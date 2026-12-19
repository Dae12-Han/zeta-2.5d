# 2.5D

**최애와의 거리, 0.5차원.**

**2.5D for Zeta**는 제타 공식 비주얼노벨에서 캐릭터의 얼굴을 인식하는 Chrome 확장 프로그램입니다. 플레이 화면에서 **터치 꺼짐**이 보이면 눌러서 켜세요. 얼굴이 인식되면 머리나 볼에 마우스를 올렸을 때 펼친 손이 나타나고, 마우스 왼쪽 버튼을 누르는 동안에는 쥔 손으로 바뀝니다.

얼굴 인식은 브라우저 안에서 처리합니다. 볼을 누르거나 머리를 쓰다듬어 지문을 넣는 기능은 준비 중입니다.

## 설치 안내

Chrome 116 이상과 Node.js 20 이상에서 저장소 루트의 다음 명령을 실행하세요.

```sh
npm run build
npm run check:build
```

1. Chrome에서 `chrome://extensions`를 열고 개발자 모드를 켭니다.
2. **압축해제된 확장 프로그램 로드**에서 `dist/extension`을 선택합니다.
3. 제타의 공식 비주얼노벨 플레이 화면을 새로 엽니다. 일반 채팅방과 작품 소개 화면에서는 토글이 나타나지 않습니다.

[사용법](docs/USER_GUIDE.md) · [업데이트와 데이터 보존](docs/INSTALLATION.md) · [요구사항](docs/SRS.md) · [개발자 안내](docs/DEVELOPMENT_GUIDE.md)

## 서비스 아키텍처

공식 플레이 프레임에 등록된 [입력 모듈](src/zeta/official-input.js)과 [플레이어 모듈](src/zeta/official-player.js)이 방 전환과 설정을 처리합니다. Chrome 로컬 저장소에 켜짐 여부만 저장합니다. [호버 모듈](src/zeta/official-hover.js)은 인식된 부위에 손을 표시합니다. 이전 패널, 데모와 외형 백업 도구는 [Git 이력에서 복구](docs/LEGACY_INSTALLATION.md)할 수 있습니다.

## AI 개발 스킬

AI와 함께 **구현 전 계획 → 변경 범위 확인 → PR 리뷰**를 수행하는 세 스킬을 사용해요. 지침과 참고 자료를 저장소에 함께 담았어요.

| 스킬 | 맡기는 일 |
| --- | --- |
| [pjt-dev-spec](.agents/skills/pjt-dev-spec/SKILL.md) | 현재 코드와 요구사항을 조사하고 구현·검증 계획을 써요. |
| [scope-guard](.agents/skills/scope-guard/SKILL.md) | 요청과 실제 diff를 대조해 범위와 검수 누락을 확인해요. |
| [pr-review](.agents/skills/pr-review/SKILL.md) | 변경 코드·테스트·GitHub 상태를 확인해 결함과 머지 가능성을 정리해요. |

<details>
<summary>Codex에서 쓰는 예시와 개발 자료</summary>

```text
$pjt-dev-spec 새 지문 연출을 추가하기 전에 개발 스펙을 써 줘.
$scope-guard 이번 변경에 요청 범위를 벗어난 부분이나 검수 누락이 있는지 확인해 줘.
$pr-review 이번 PR의 변경과 검증 근거를 리뷰해 줘.
```

범위 검사 스크립트는 Python 3.10 이상과 프로젝트의 Git 저장소에서 실행해요.

[PR 본문 양식](.github/PULL_REQUEST_TEMPLATE.md) · [계층·의존성 규칙](.agents/skills/pjt-dev-spec/references/clean-architecture.md) · [코드 조사 지도](.agents/skills/pjt-dev-spec/references/project-context.md) · [스펙 템플릿](.agents/skills/pjt-dev-spec/assets/spec-template.md)

</details>

[사용자 피드백으로 다시 검증한 기록](docs/AI_CODE_VALIDATION.md) · [기능별 검증 현황](docs/DEVELOPMENT_GUIDE.md#검증-현황)
