# 무료 CI와 플레이 회귀 검사

작성일은 2026-12-16이며 사용자 요청에 따라 구현한다. 조사 기준은 원격 master의 b2739d804de97fbf8e595abe05e5ed16ce905566, 확장 버전 0.8.12다.

## 수용 기준

- AC-1. PR, master push와 수동 실행에서 기존 테스트, 자산 해시, 확장 빌드와 경로, Pages 빌드를 검사한다.
- AC-2. 빌드된 확장을 Chromium에 설치해 대사·삽화·터치·전송·새 답변·재열기와 배경 표시를 검사한다.
- AC-3. 패널에서 전체 화면으로 전환하고 돌아올 때 초안과 배경을 유지한다.
- AC-4. 실패 시에만 모의 화면 PNG를 저장하고 CI에서 3일 보관한다. 녹화·trace는 생성하지 않는다.

## 조사와 설계

기존 scripts/test.mjs는 src·extension·scripts의 Node 테스트를 수집한다. scripts/build.mjs는 확장 폴더를 만들고 scripts/check-build.mjs가 포함 경로를 검사한다. 현재 자동 workflow는 공개 사용법 배포다. 브라우저 플레이의 연결 검사와 실패 캡처가 필요하다.

src/app/content.js의 런처에서 src/scene/overlay.js가 빌드된 panel.html을 연다. panel.mjs가 실제 ZetaLink·Composer·RoomBackdrop·GestureDemo를 연결한다. 이 경로를 그대로 사용한다. 테스트가 제타 URL의 HTML과 이미지 응답만 모의하고 별도 Chromium 프로필을 사용한다. 얼굴 검출은 기존 MediaPipe 모델로 실행한다.

테스트 코드는 tests/browser, 실행 설정은 playwright.config.mjs, 자동 실행 조립은 .github/workflows/ci.yml에 둔다. 제품의 정책·상태·렌더러는 그대로 호출한다. 새 의존성은 정확한 버전의 개발 전용 @playwright/test와 npm lock으로 고정한다.

배경 검사는 URL 존재뿐 아니라 canvas 픽셀·표시 크기·조상 요소의 display·visibility·opacity를 확인한다. 수정이 실제로 잡히는지는 배경 부모를 숨기는 대조 실험으로 확인한다.

## 실행과 비용

GitHub 표준 ubuntu-latest, Node 22, Chromium 한 worker를 사용한다. public 저장소의 표준 runner 실행은 무료다. 캡처는 실패한 검사에 한해 PNG로 저장하고 3일 보관한다. Actions는 확인한 commit SHA로 고정하며 contents: read 권한을 사용한다. PR 한 개에서 필요한 검사와 CI 연결을 함께 제공하며 1,000줄 이내를 목표로 한다.

참고한 공식 자료는 [Playwright 확장 검사](https://playwright.dev/docs/chrome-extensions)와 [GitHub Actions 과금 안내](https://docs.github.com/en/billing/concepts/product-billing/github-actions)다.

## 검증과 한계

npm ci → npm run assets → npm run assets:verify → npm test → npm run build → npm run check:build → npm run build:pages → npx playwright install --with-deps chromium → npm run test:browser 순서로 실행한다.

실제 제타 서버의 답변 생성과 UI 변경은 모의 검사 범위를 넘어간다. 로그인된 제타에서 확인한 결과와 이 자동 검사의 결과를 구분한다. CI 등록만으로 master 병합 제한이 생기지 않으며 필수 체크 설정은 저장소 관리 설정에서 별도로 관리한다.

## 로컬 검증 결과

2026-12-16 macOS·Node 24.22·Playwright 1.66.0 Chromium에서 기존 Node 테스트 310개, 자산 해시 6개, 확장 빌드·경로 69개와 Pages 링크 검사를 통과했다. npm ci 후 브라우저 플레이 검사 2개가 통과했으며 성공 실행에 PNG·영상·trace가 남지 않음을 확인했다.

별도의 임시 빌드에서 배경 부모를 CSS로 숨기자 배경 표시 단언이 실패하고 PNG 2개가 생성됐다. 빌드 파일을 복원한 뒤 두 검사 모두 재통과했다. 실제 제타 서버를 사용한 검증으로 해석하지 않는다.

첫 Ubuntu 실행에서 빌드 테스트가 SDK 파일을 요구하는 의존성을 확인해, workflow에서 자산 준비·해시 검사를 기존 테스트보다 먼저 실행하도록 수정했다.

Ubuntu의 소프트웨어 WebGL에서 큰 원본으로 볼 드래그가 시간 제한에 걸려, 모의 프로필 응답은 기존 캐릭터 자산을 비율 그대로 최대 512픽셀로 줄여 메모리에서 제공한다. 제품 이미지 처리·렌더링 코드는 그대로 실행하며, 원본 고해상도 이미지의 성능 검증은 이 CI 범위에 포함되지 않는다.
