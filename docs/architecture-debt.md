# 플레이어 구조에서 미룬 변경

[책임 변경과 재검토](CONVENTIONS.md#책임-변경과-재검토)에 따라 관리한다. 아래 두 항목은 [플레이어 리팩토링 계획](plans/player-architecture.md)의 0A에서 [master 72a2a64](https://github.com/Dae12-Han/zeta-2.5d/commit/72a2a64b9e84b062655b13ee613bf5a28e1f03d2)를 읽고 등록했다. 행 번호는 이 커밋 기준이다. 보호 검사에는 다음 변경에서 유지할 범위를 적었다. 실행 결과는 [단계별 검증 기록](player-architecture-validation.md)에 구분한다.

## D-01 · 호버가 얼굴 결과도 선택함

**열림 · 0A에서 유지 · `72a2a64`**

- [official-hover.js](../src/zeta/official-hover.js) 292~450행에서 `remember`가 자동 결과를 저장하고 `advance`가 보정값, 캐시, 신규 인식 순서를 선택한다. `requestEyes`와 `finishEyes`도 같은 세션에서 눈 요청을 조정한다. 화면은 결과를 그리며 `onActors`로 [플레이어](../src/zeta/official-player.js)의 보정 대상 목록을 갱신한다.
- 인식 통신과 선택 규칙을 순서대로 분리하는 동안 기존 보정·시선 동작을 유지한다. 이 경계에서는 화면 변경만으로 저장값을 건너뛰거나 이전 요청의 응답을 새 인물에 적용할 위험이 있다.
- **보호 검사**는 [SRS](SRS.md)의 T33~37과 T44~46이다. [보정 시험](../tests/browser/face-calibration.spec.mjs)과 [플레이어 시험](../tests/browser/official-input.spec.mjs)에서 편집 취소·대상 교체·눈 인식 실패 후 좌표 보존을 확인한다. 이 검사만으로 캐시와 취소의 소유자가 하나임을 증명할 수 없다.
- **다음 검토**는 인식·캐시·눈 요청 변경 시와 2A·2B다. 2A에서 포트와 프레임만 옮겼다면 유지한다. 2B에서 `official-face-resolution.js`가 선택·캐시·취소를 전담하고 호버의 중복 판단이 사라졌는지 확인한다. 가짜 인식기로 저장값 우선, 크기 불일치 시 재인식, 취소 뒤 늦은 성공·실패 무시를 검증하고 화면 회귀도 통과하면 해소한다.

## D-02 · 입력 핸들이 이미지와 신호를 세션에 전달함

**열림 · 0A에서 유지 · `72a2a64`**

- [official-player.js](../src/zeta/official-player.js) 201~203행의 `begin`이 이미지 노드와 AbortSignal을 반환한다. 48~64행에서 `beginAction`이 핸들을 펼쳐 전달한다. [official-cheek.js](../src/zeta/official-cheek.js) 124~126행이 `handle.image`를 넘기고 [볼 표시기](../src/zeta/official-cheek-view.js) 65~69행이 표면을 연다. 머리 표시기는 이미 토큰으로 이미지를 찾지만 같은 핸들을 받는다.
- 입력 확정 규칙과 표시 계약을 단계별로 바꾸기 위해 현 경로를 유지한다. 새 핸들에 외부 객체가 복제되거나 대상이 바뀐 뒤 예전 이미지로 표시가 시작될 위험이 있다.
- **보호 검사**는 [플레이어 시험](../tests/browser/official-input.spec.mjs)의 M2·M9·M10과 [볼 데모 비교](../tests/browser/cheek-demo.spec.mjs)다. 표시 성공만 확인하면 세션에 남은 노드나 신호는 놓칠 수 있다.
- **다음 검토**는 핸들·표시기 변경 시와 1B·3단계다. 1B에서 호환 코드가 남으면 위치를 확인하고 유지한다. 3단계에서 두 세션 모두 노드와 신호를 받지 않고, 표시기만 주입된 함수로 현재 토큰을 조회하는지 확인한다. 예전 이미지 대체 경로를 제거하고 토큰 누락 시 표시 거절, 노드 재삽입 시 검사 실패, 데모와 빌드한 확장의 회귀 통과를 확인하면 해소한다.
