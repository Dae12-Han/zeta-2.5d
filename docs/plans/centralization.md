# 중앙화 리팩토링 검토안

- 작성일: 2026-12-13
- 상태: 2026-12-14 사용자 승인에 따라 네 작업 구현·로컬 검증 완료. 아래 설계는 사전 검토 기록이며 실제 결과는 [중앙화 검증 기록](../CENTRALIZATION_VALIDATION.md)을 따른다.
- 기준: 원격 `master`의 `030689ac5c5b90830f5274795c3664413590d837`.
- 작업 위치: `/Users/sowon/ksw/zeta-scene`. 프로젝트 전용 로컬 Git 저장소가 없어 상위 개인 저장소를 사용하지 않았다.
- 조사 범위: `src/`, `extension/`, `scripts/`의 원격 blob과 로컬 파일 대조 및 관련 호출·테스트 읽기.
- 기존 로컬 변경: `src/app/panel.mjs`의 `appearance=single` fixture 분기 한 줄은 원격에 없다. 이를 제외하면 조사한 원격 소스·스크립트·Manifest와 로컬 해시가 일치한다. 이 분기는 보존하고 후보 판단에서 제외했다.

## 요구와 수용 기준

중복된 정책의 수정 누락을 줄이고, 기능 추가 시 고쳐야 할 지점을 명확하게 한다. 단순히 같은 숫자나 비슷한 코드라는 이유만으로 합치지 않는다. 기존 동작·인식 범위·전송 조건·이미지 보안 정책을 유지하는 리팩토링을 전제로 한다.

| ID | 제안 구현의 수용 기준 |
| --- | --- |
| AC-1 | 눈맞춤의 위치 분류가 이력 판정·행동 선택·화면 안내에서 같은 정책을 따른다. |
| AC-2 | 터치의 이름·기본 행동·대상 부위·표정 필요 여부를 한 목록으로 관리하고 모든 소비자가 사용한다. |
| AC-3 | 기능 전환 시 다른 조작의 취소와 시트 닫기를 정해진 진입점에서 처리하며, 준비 중 취소 거절을 존중한다. |
| AC-4 | 자산 준비·무결성 검사에 쓰는 SDK 자산 목록을 빌드도 사용한다. |

## 조사와 갭

| 순서 | 현재 근거 | 중앙화할 책임과 효과 |
| --- | --- | --- |
| 1 | [눈맞춤 정책](https://github.com/Dae12-Han/zeta-miyeonsi/blob/b657fd04b79401a1a00af79d672517c181ee5701/src/scene/eye-contact-cues.mjs) 17–19행, [세션](https://github.com/Dae12-Han/zeta-miyeonsi/blob/b657fd04b79401a1a00af79d672517c181ee5701/src/scene/eye-contact-session.mjs) `move`, [화면](https://github.com/Dae12-Han/zeta-miyeonsi/blob/b657fd04b79401a1a00af79d672517c181ee5701/src/scene/eye-contact-view.mjs) 36–37행에 `.55`와 `.15` 반복 | 시선 피함·정면·중간 위치의 순수 분류. 현재 값은 같지만 한 곳만 조정하면 이력·행동·안내가 달라질 수 있다. |
| 2 | [동작 목록](https://github.com/Dae12-Han/zeta-miyeonsi/blob/b657fd04b79401a1a00af79d672517c181ee5701/src/touch/interaction-profiles.mjs) 3–12행, [쓰다듬기](https://github.com/Dae12-Han/zeta-miyeonsi/blob/b657fd04b79401a1a00af79d672517c181ee5701/src/touch/expression-touch.mjs) 14·57행, [대상 지정](https://github.com/Dae12-Han/zeta-miyeonsi/blob/b657fd04b79401a1a00af79d672517c181ee5701/src/zeta/link.mjs) 2–5행 | 동작 메타데이터. 일반 동작 8개와 쓰다듬기의 이름·행동, 대상 부위가 별도로 관리된다. 신규 동작 추가 시 대상 지정 누락을 줄인다. |
| 3 | [패널](https://github.com/Dae12-Han/zeta-miyeonsi/blob/b657fd04b79401a1a00af79d672517c181ee5701/src/app/panel.mjs) 49–56행, [당시 거리 화면 검증](../DISTANCE_INTERACTION_VALIDATION.md), [눈맞춤 화면](https://github.com/Dae12-Han/zeta-miyeonsi/blob/b657fd04b79401a1a00af79d672517c181ee5701/src/scene/eye-contact-view.mjs) 26–28행, [읽기 화면](https://github.com/Dae12-Han/zeta-miyeonsi/blob/b657fd04b79401a1a00af79d672517c181ee5701/src/scene/novel.mjs) 22–37행 | 모드 전환과 취소의 조립 책임. 동일한 시트 닫기와 상호 취소 배선을 한곳에서 관리한다. 현재 버그가 재현됐다는 판단은 아니다. |
| 4 | [자산 명세](../../scripts/runtime-assets.json)의 6개 경로, [준비 스크립트](../../scripts/prepare-assets.mjs), [빌드](../../scripts/build.mjs) 51–56행 | 다운로드·검사·복사 대상 목록. 이미 있는 JSON을 빌드에서도 읽어 자산 추가·변경 시 수동 목록 동기화를 줄인다. |

## 제안 설계와 호출 관계

### 1. 눈맞춤 위치 정책

- 기존 `eye-contact-cues.mjs`를 확장해 DOM 없는 `classifyEyeOffset(offset)`를 둔다. 신규 공통 폴더는 필요 없다.
- 반환값은 `away / center / turning`. 경계는 기존대로 `abs(offset) >= .55`, `abs(offset) <= .15`다.
- `EyeContactSession.move`와 `eyeContactAction`은 같은 함수를 사용한다. `publish()`가 현재 위치 분류를 함께 전달하고 `EyeContactView.render`는 이를 표시한다.
- 세션의 `avoided`·`returned` 이력은 유지한다. 현재 위치만으로 다시 눈을 맞췄다고 추론하지 않는다. DOM을 순수 정책에서 참조하지 않는다.

### 2. 동작 메타데이터

- 신규 계획 경로 `src/touch/gesture-catalog.mjs`에 ID별 `label / hint / action / targetPart / renderer / requiresExpressions`를 둔다. 동작의 물리 계산·포인터 처리·렌더러는 넣지 않는다.
- `interaction-profiles.mjs`의 기존 `modes` API는 일반 제스처 항목만 제공하는 호환 export로 유지한다. 쓰다듬기를 기존 `GestureDemo`의 모든 모드 순회에 그대로 추가하면 안 된다.
- `ExpressionTouch`는 쓰다듬기의 문구·기본 행동을 소비한다. `targetedAction`은 같은 목록의 부위를 사용하며 기존 이름 정제와 문장 치환 동작을 유지한다.
- 필요한 능력이 없는 동작은 기존처럼 숨긴다. 거리·눈맞춤은 별도 대화 반응 기능이므로 이 터치 목록에 억지로 포함하지 않는다.
- 신규 모듈은 확장 빌드 복사 목록에도 등록한다. 의존 방향은 UI·제타 어댑터 → 순수 동작 목록이다.

### 3. 장면 모드 전환

- 첫 단계는 `panel.mjs`의 중복 `onOpen`을 공통 함수로 묶고 취소 대상·전환 이유를 명시하는 것이다. 전역 이벤트 버스나 공통 세션 상속은 도입하지 않는다.
- 후속 분리 시 신규 계획 경로 `src/scene/scene-mode-session.mjs`가 활성 모드와 `cancel(): boolean` 계약을 소유하고, 패널에서 실제 세션을 주입한다. DOM의 dataset·ARIA·포커스는 화면 어댑터에서 갱신한다.
- `enter(next)`는 다른 조작의 취소 가능 여부를 확인한다. 준비 중 `cancel() === false`이면 새 모드 진입을 거절한다. 방·캐릭터 변경의 강제 초기화는 일반 사용자 취소와 구별한다.
- 순서는 진입 요청 → 기존 조작 취소 → 새 모드 열기다. 취소 거절은 기존 모드 유지, 작업 실패는 기존 개별 세션의 복구 정책을 따른다. 비동기 준비 완료가 새 방 상태를 덮지 않도록 기존 키 검사를 유지한다.
- 포인터 해제·취소 판정은 각 입력 어댑터에 남긴다. 볼 당김, 쓰다듬기, 눈맞춤은 현재 완료·취소 의미가 다르다.
- 이 항목은 영향이 넓어 1·2번과 별도로 구현하며, 구체 이벤트별 전환 표는 구현 전에 기존 동작과 대조해 확정한다.

### 4. 빌드 자산 목록

- 빌드가 기존 `runtime-assets.json`을 읽어 해당 6개 `asset.path`를 복사 목록에 포함한다. 명세의 버전·URL·해시는 변경하지 않는다.
- 일반 소스·문서·라이선스의 명시적 허용 목록은 유지한다. 저장소 전체를 재귀 복사하지 않는다. SDK 내부 파일명과 브라우저의 모듈 import까지 JSON으로 대체하지 않는다.

## 유지할 경계와 보류 후보

- [이미지 제한](https://github.com/Dae12-Han/zeta-miyeonsi/blob/b657fd04b79401a1a00af79d672517c181ee5701/src/character/image-safety.mjs)의 `IMAGE_LIMITS`는 이미 [로더](https://github.com/Dae12-Han/zeta-miyeonsi/blob/b657fd04b79401a1a00af79d672517c181ee5701/src/character/image-loader.mjs)와 [등록 세션](https://github.com/Dae12-Han/zeta-miyeonsi/blob/b657fd04b79401a1a00af79d672517c181ee5701/src/character/appearance-session.mjs)이 공유한다. 전역 constants 파일로 옮길 필요가 없다.
- 지문·거리·눈맞춤은 인식 범위가 다르다. 전체 정규식·부정 표현 목록을 하나로 합치면 기존 판정이 바뀔 수 있어 보류한다. 이름 처리 공통화도 별칭 충돌·소유격 규칙을 먼저 비교해야 한다.
- 거리와 눈맞춤의 세션은 유사하지만 사용 가능 조건·드래그 방향·이력·취소 복귀가 다르므로 하나의 거대 세션으로 합치지 않는다.
- `ZetaLink`와 classic content script의 채널 문자열·방 URL 규칙도 중복이 있으나 실행 형식이 달라 별도 검토 대상으로 둔다. 이번 우선순위에는 포함하지 않는다.

## 구현 단위와 검증 계획

각 행을 독립 커밋 또는 PR로 나눈다. 각 변경은 약 1,000줄 이하를 목표로 하며, 현재 단계에서 일괄 리팩토링을 제안하지 않는다.

| 순서 / 기준 | 변경 단위 | 필요한 검증 — 아직 실행하지 않음 |
| --- | --- | --- |
| 1 / AC-1 | 위치 분류와 세 소비자 전환 | 기존 `eye-contact.test.mjs`, ±.55·±.15의 직전·경계·직후, 이력과 ARIA 안내 일치. 정책만 바꿔도 세 소비자가 따라오는 대조 검사. |
| 2 / AC-2 | 동작 목록과 모든 소비자 전환, 빌드 경로 추가 | 일반 8개·표정 전용 쓰다듬기 분리, 각 동작의 대상 이름 지정, 표정 유무별 메뉴, 기존 기본 문장 동일성. |
| 3 / AC-4 | 빌드가 기존 자산 명세 재사용 | 임시 출력에서 6개 자산의 경로·크기·해시 확인. 소스·문서·라이선스 포함과 무관한 파일 제외 확인. |
| 4 / AC-3 | 모드 전환·취소 조립 | 눈맞춤↔거리↔터치↔작성창↔설정 전환, blur·숨김·방/캐릭터 변경, 준비 중 취소 거절, 늦은 준비 완료. 실제 제타 조작 회귀는 별도 환경 검증. |

구현 시 작업 위치는 저장소 루트다. `npm test`, `npm run assets:verify`, `node scripts/build.mjs /private/tmp/zeta-centralization-check`, `node scripts/check-build.mjs /private/tmp/zeta-centralization-check`를 실행한다. 실제 제타 검증과 자동 검사는 구별해 기록한다. 외부 의존성·권한·저장 스키마 변경은 계획하지 않는다.

구현 후 [개발자 안내](../DEVELOPMENT_GUIDE.md)의 구조·책임 설명과 관련 기능 검증 문서를 갱신한다. 12월 13일의 초기 조사는 정적 대조였으며, 12월 14일 구현 후 자동 검사와 로컬 브라우저 회귀 결과는 별도 검증 기록으로 구분한다. 실제 제타 재검증은 수행하지 않았다.
