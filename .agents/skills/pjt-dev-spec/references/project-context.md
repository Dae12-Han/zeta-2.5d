# Zeta Scene 코드 조사 지도

제타 웹 크롬 확장의 설계를 조사할 때 사용하는 참고 자료다. 작업 대상과 실제 파일이 일치하는 경우에만 적용한다.
다른 프로젝트를 다룰 때는 그 프로젝트의 소스와 규칙을 조사한다.

조사 기준: 2026-12-10 로컬 개발본. 원격에는 문서와 스킬을 먼저 올리는 단계이므로 아래 소스가 모두 있다고 가정하지 않는다.
작업을 시작할 때 실제 파일·설정과 최신 검증 기록을 다시 확인한다. 소스나 기록이 없다면 미확인으로 적고, 스킬의 설명을 실행 증거로 대신하지 않는다.

## 작업 위치와 규칙

- 스킬 디렉터리의 `../../..`가 이 스킬을 포함한 저장소 루트다. 그 위치의 [README](../../../../README.md)와 적용되는 상위·하위 AGENTS.md를 확인한다. AGENTS.md의 존재나 개인 환경을 가정하지 않는다.
- 별도의 소스 하위 폴더가 있다면 아래 짧은 경로를 그 소스 루트 기준으로 해석한다. 원본·실험·생성된 확장 폴더를 구별한다.
- Git 작업은 실제 프로젝트 저장소와 현재 승인 범위에 한정한다. 계정·연결 선택·커밋과 게시 범위는 사용자 지침과 해당 환경의 규칙을 따른다.
- 프로젝트와 무관한 상위 개인 저장소, 설치된 전역 스킬, 외부 작업본을 이 저장소의 구성으로 취급하지 않는다.

## 소스 탐색 순서

아래 경로는 로컬 구현에서 확인한 탐색 후보이며, 소스가 공개되기 전까지 Markdown 링크로 만들지 않는다.

| 영역 | 경로 후보 | 확인할 내용 |
| --- | --- | --- |
| 제품 설명 | `README.md` | 기획 의도·기능·이미지 요구·검증 범위 |
| 개발·검증 문서 | `docs/DEVELOPMENT_DRAFT.md`, `docs/DEMO_VALIDATION_PLAN.md`, `docs/EXPLICIT_NARRATION_VALIDATION.md` | 현재 설계와 과거 스냅샷, 실제 제타 미검증 항목 |
| 장면 UI | `extension/panel.mjs`, `panel.html`, `novel.mjs`, `reading.mjs` | 조립·읽기 위치·타이핑·페이지 분할·작성창 |
| 지문 처리 | `extension/story.js`, `narration.mjs` | DOM의 지문·화자·행 주체, 명시적 동작 판정과 중복 연출 상태 |
| 표정과 터치 | `extension/expression-touch.mjs`, `expression-pack.mjs`, `engine.js`, `renderer.js` | 표정 자산·검출 좌표·자동 pose·직접 터치 우선권 |
| 원본 사진 제스처 | `single-image-check/interaction-profiles.mjs`, `gesture-math.mjs`, `palm-lean.mjs`, `gestures.mjs`, `gesture-renderer.mjs` | 부위 판정·상태·변형 한도·표시·행동 콜백 |
| 얼굴 검출 | `face-auto.mjs`, `face-geometry.mjs`, `auto-check/dependencies.json` | MediaPipe 연동과 환경 독립 기하, 번들 모델·WASM 출처 |
| 제타 연동 | `extension/link.mjs`, `content.js`, `composer.js` | 활성 방·프레임·입력 준비・전송・충돌・중복 요청 |
| 패키징 | `extension/manifest.json`, `build.mjs` | 권한·CSP·명시적 복사 목록·빌드 출력 경로 |
| 로컬 모의 환경 | `extension/novel-demo.html`, `novel-demo.mjs`, `fixture.html`, `test-transport.mjs` | 작성한 예시 답변과 실제 제타 전송의 구분 |

HTML/CSS/JavaScript와 ES modules, 일부 브라우저 global/CommonJS 호환 코드, Canvas/WebGL을 사용한다.
자동 테스트는 Node 내장 `node:test`와 `assert`를 쓴다. npm·TypeScript·서버 프레임워크·CI 설정이 있다고 가정하지 않는다.
새 라이브러리를 검토할 때는 실제 의존 기록과 빌드 포함 여부를 확인한다.

## 설계에서 보존할 경계

- [계층 규칙](clean-architecture.md)으로 현재 책임을 매핑한다. 지문 판정·제스처 수학 같은 순수 정책은 DOM·Chrome·모델 SDK에 의존하지 않게 한다. 혼합된 파일을 문서만으로 분리됐다고 판정하지 않는다.
- 행동 준비와 명시적 전송을 구별한다. 기존 공백·줄바꿈·직접 수정한 대사를 보존하고, 방/탭 변경·입력 충돌·중복 요청을 검사한다. 결과가 불명확한 전송은 기록을 확인하기 전에 자동 재시도하지 않는다.
- 자동 지문 연출은 메시지나 새 행동 문장을 생성하지 않는다. 화면에 표시된 완성 문장만 사용하고, 주체·인용·부정·가정·스트리밍과 페이지 경계를 검토한다.
- 준비한 두 표정 이미지와 원본 한 장의 표현 능력을 구별한다. 작은 2D 변형을 3D 회전으로, 로컬 연출을 제타 AI의 감정 상태로 설명하지 않는다.
- 문자 판정에는 유료 API·분류 모델을 사용하지 않는 현재 제품 범위를 확인한다. 얼굴 검출용 MediaPipe 자산과 별도 모델 실험을 구분한다. 다른 기술을 요청받으면 비용·용량·브라우저 실행 조건을 비교한다.
- 캐릭터·이미지·방·창 상태가 바뀔 때 취소와 오래된 비동기 결과를 다룬다. 준비되지 않은 표정·실패한 얼굴 검출은 지원하는 기능만 표시한다.
- 로그인 토큰·쿠키·비공개 채팅 API·외부 이미지/지문 업로드를 사용하지 않는 현재 경계를 확인한다. 사용자 요청이 이를 바꾸면 구체적인 데이터 흐름과 권한 영향을 스펙에 드러낸다.

## 검증·빌드 명령 후보

**실제 소스 루트에서 파일과 명령을 확인한 뒤**, 변경에 필요한 검사만 선택한다. 문서만 작성할 때 빌드나 브라우저 검증을 기계적으로 실행하지 않는다.

```sh
# 정책·입력·표시 경계와 기존 엔진의 회귀 검사
node --test extension/*.test.mjs engine.test.cjs face-geometry.test.mjs single-image-check/gesture-math.test.mjs single-image-check/interaction-profiles.test.mjs single-image-check/palm-lean.test.mjs single-image-check/warp.test.mjs

# 패키징을 검증할 때: 기존 build.mjs와 출력 경로 계약을 먼저 확인
node extension/build.mjs /tmp/zeta-scene-extension-check
```

검사 수·속도·용량은 실행 시점의 코드와 산출물로 측정한다. 과거 PASS를 현재 실행 결과로 인용하지 않는다.
규칙 기반 지문 평가를 다시 할 때는 표본과 정답의 출처, 대상 인물 단서, 미검출·오검출을 함께 기록한다.

순수 정책/가짜 port 테스트, 로컬 고정 답변, 설치된 확장, 실제 제타 방의 결과를 구별한다.
실제 방에서는 대상 프로필·방을 확인하고, 사용자 입력을 보존하며, 승인된 범위의 검증만 수행한다.
시간 초과나 프로필 변경으로 왕복을 끝내지 못했다면 미검증으로 남긴다. 실제 메시지를 보내지 않고도 확인할 수 있는 부분은 독립적으로 진행한다.
