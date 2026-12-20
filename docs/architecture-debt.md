# 플레이어 구조에서 미룬 변경

[책임 변경과 재검토](CONVENTIONS.md#책임-변경과-재검토)에 따라 관리한다. 아래 두 항목은 [플레이어 리팩토링 계획](plans/player-architecture.md)의 0A에서 [master 72a2a64](https://github.com/Dae12-Han/zeta-2.5d/commit/72a2a64b9e84b062655b13ee613bf5a28e1f03d2)를 읽고 등록했다. 행 번호는 이 커밋 기준이다. 보호 검사에는 다음 변경에서 유지할 범위를 적었다. 실행 결과는 [단계별 검증 기록](player-architecture-validation.md)에 구분한다.

## D-01 · 호버가 얼굴 결과도 선택함

**열림 · 2A에서 통신 이관 후 유지 · 기준 `bc83f09`**

- [official-hover.js](../src/zeta/official-hover.js) 292~450행에서 `remember`가 자동 결과를 저장하고 `advance`가 보정값, 캐시, 신규 인식 순서를 선택한다. `requestEyes`와 `finishEyes`도 같은 세션에서 눈 요청을 조정한다. 화면은 결과를 그리며 `onActors`로 [플레이어](../src/zeta/official-player.js)의 보정 대상 목록을 갱신한다.
- **2A 재검토**에서 플레이어가 [인식 클라이언트](../src/zeta/official-detector-client.js)를 만들고 호버에 `detect`를 주입하는 경로를 확인했다. 프레임과 포트, 요청 ID와 15초 제한은 클라이언트로 옮겼다. 보정값·캐시 선택과 눈 요청의 취소 시점은 호버에서 결정하므로 화면 변경으로 저장값을 건너뛰거나 이전 응답을 새 인물에 적용할 위험이 남는다.
- **보호 검사**는 [SRS](SRS.md)의 T33~37과 T44~46이다. [보정 시험](../tests/browser/face-calibration.spec.mjs)과 [플레이어 시험](../tests/browser/official-input.spec.mjs)에서 편집 취소·대상 교체·눈 인식 실패 후 좌표 보존을 확인한다. 이 검사만으로 캐시와 취소의 소유자가 하나임을 증명할 수 없다.
- **다음 검토**는 인식·캐시·눈 요청 변경 시와 2B다. 2B에서 `official-face-resolution.js`가 선택·캐시·취소를 전담하고 호버의 중복 판단이 사라졌는지 확인한다. 가짜 인식기로 저장값 우선, 크기 불일치 시 재인식, 취소 뒤 늦은 성공·실패 무시를 검증하고 화면 회귀도 통과하면 해소한다.

## D-02 · 볼 표시를 위한 이미지 전달이 남아 있음

**열림 · 1B에서 일부 이관 후 유지 · 기준 `e38b7cc`**

- **발견 당시** [플레이어](../src/zeta/official-player.js) 201~203행의 `begin`이 이미지 노드와 AbortSignal을 반환했고, 48~64행의 `beginAction`이 두 부위에 같은 핸들을 전달했다. [볼 조작](../src/zeta/official-cheek.js) 124~126행이 이미지를 넘겨 [볼 표시기](../src/zeta/official-cheek-view.js) 65~69행에서 표면을 열었다.
- **1B 재검토**에서 [행동 입력 세션](../src/zeta/official-action-session.js)의 반환값과 플레이어의 `mountTouch`를 확인했다. 두 부위 모두 신호 전달을 없앴고 머리 핸들에서 이미지도 제거했다. 볼 표시기의 `prepare`가 이미지를 요구해 `beginAction`에서 볼 핸들에만 이미지를 연결한다. 대상이 바뀐 뒤 예전 이미지로 표시가 시작될 위험이 남는다. [조립 시험](../src/zeta/official-player-session.test.mjs)으로 전달 범위를 고정했다.
- **보호 검사**는 [플레이어 시험](../tests/browser/official-input.spec.mjs)의 M2·M9·M10과 [볼 데모 비교](../tests/browser/cheek-demo.spec.mjs)다. 표시 성공만 확인하면 세션에 남은 노드나 신호는 놓칠 수 있다.
- **다음 검토**는 핸들·표시기 변경 시와 3단계다. 3단계에서 두 세션 모두 노드와 신호를 받지 않고, 표시기만 주입된 함수로 현재 토큰을 조회하는지 확인한다. 예전 이미지 대체 경로를 제거하고 토큰 누락 시 표시 거절, 노드 재삽입 시 검사 실패, 데모와 빌드한 확장의 회귀 통과를 확인하면 해소한다.
