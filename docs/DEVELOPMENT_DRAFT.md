# Zeta Scene 개발 문서

기준: 2026-12-10. 현재 제타 대화를 장면으로 읽고, 손동작을 행동 문장으로 이어가는 Chrome 확장입니다.
답변·관계는 제타가 만들고 확장은 입력과 화면 연출을 담당합니다.

## 기획과 구현 과정

문장으로 쓰던 쓰다듬기·볼 받치기 같은 행동을 직접 해보는 감각을 목표로 했습니다.
처음에는 두 표정 이미지를 자동 정렬하는 작은 데모를 만들고, 원본 한 장의 제한된 변형과 여러 제스처를 추가했습니다.
이후 실제 제타 입력 준비와 명시적 전송, 원래 방 위에서 읽는 장면 화면으로 연결했습니다.

사진을 크게 늘리는 것만으로는 인물이 장면에 있는 느낌이 부족해 원본 비율·알파·얼굴 영역에 따라 배치를 조절했습니다.
불투명 사진은 원본과 글자를 보존하고, 준비된 투명 이미지에는 얼굴 기준 배치를 적용합니다.
원본 한 장에서 새 눈·입 모양을 만드는 대신, 준비한 두 표정의 눈·입 주변을 정렬·합성합니다.

무료 로컬 감정 모델도 별도로 비교했으나 용량·속도 개선만으로 대상 인물과 실제 표정의 오판을 해결하지 못했습니다.
제품에는 해당 분류 모델을 넣지 않고 명확한 지문의 세 동작을 규칙으로 연결했습니다.
모델 비교용 원문·가중치·벤치마크 폴더는 공개 제품 소스와 분리합니다.

AI 도구는 기획 후보 조사, 코드·테스트 초안, 설계 검토와 검증 기록 정리에 사용했습니다.
동작 범위와 표현 방식은 직접 조작한 결과와 사용자 피드백으로 수정했습니다.

## 구조

| 책임 | 코드 |
| --- | --- |
| 얼굴 검출·좌표 계산 | `src/character/face-auto.mjs`, `src/character/face-geometry.mjs` |
| 표정·스프링 엔진 | `src/touch/engine.js`, `src/touch/renderer.js` |
| 제스처 판정·UI | `src/touch/`의 math·profiles·palm-lean·gestures·renderer |
| 실제 제타 DOM·입력 | `src/zeta/story.js`, `src/zeta/composer.js`, `src/app/content.js`, `src/zeta/link.mjs` |
| 읽기 상태·장면 UI | `src/scene/reading.mjs`, `src/scene/novel.mjs`, `src/app/panel.mjs`, `src/scene/scene.css` |
| 사진 배치 | `src/character/portrait-layout.mjs`, `src/character/image-metrics.mjs`, `src/character/portrait-view.mjs` |
| 지문 판정·중복 정책 | `src/scene/narration.mjs`의 parser와 session |
| 자동 pose와 직접 터치 | `src/touch/expression-touch.mjs` |
| 패키징 | `scripts/prepare-assets.mjs`, `scripts/build.mjs` |

지문·수학 정책은 DOM 없이 테스트하고, 환경 의존성은 표시·외부 연동 경계에 둡니다.
기존 JavaScript 구조를 유지하며 새 DI 프레임워크나 분류 모델 런타임을 추가하지 않았습니다.

## 유지하는 계약

- 공백·줄바꿈·사용자 편집을 보존하고 준비와 전송을 나눕니다.
- 방·탭·요청 ID·입력 충돌을 확인하며 결과가 불명확한 전송은 자동 재시도하지 않습니다.
- 이미지·대상 변경·창 비활성화에서 제스처와 오래된 비동기 결과를 취소합니다.
- 자동 pose는 행동 콜백을 호출하지 않고 직접 손동작의 복귀까지 우선합니다.
- 지문은 실제로 표시된 완성 문장 범위만 사용하고 폴링·스트리밍의 중복을 관리합니다.
- 얼굴 검출 성공, 이미지 합성 성공과 자연스러운 반응은 별도로 판단합니다.

## 범위와 다음 검증

현재 고개 동작은 작은 2D 변형이며 Live2D·3D 모델을 생성하지 않습니다.
웃음·눈 감기는 사전에 준비한 같은 캐릭터의 두 표정이 필요합니다.
호칭·복잡한 절의 동작 판정에는 미검출·오판 가능성이 남습니다.
실제 제타의 새 답변부터 자동 표정까지의 왕복 재검증과 다른 표정 파일 적용 흐름을 확인해야 합니다.

설치와 명령은 [확장 설명서](../docs/INSTALLATION.md), 현재 증거는 [검증 결과](EXPLICIT_NARRATION_VALIDATION.md),
완료 기준은 [남은 검증](DEMO_VALIDATION_PLAN.md)을 따릅니다.
