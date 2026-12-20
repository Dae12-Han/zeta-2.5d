# 플레이어 구조에서 미룬 변경

[책임 변경과 재검토](CONVENTIONS.md#책임-변경과-재검토)에 따라 관리한다. 아래 두 항목은 [플레이어 리팩토링 계획](plans/player-architecture.md)의 0A에서 [master 72a2a64](https://github.com/Dae12-Han/zeta-2.5d/commit/72a2a64b9e84b062655b13ee613bf5a28e1f03d2)를 읽고 등록했다. 행 번호는 이 커밋 기준이다. 보호 검사에는 다음 변경에서 유지할 범위를 적었다. 실행 결과는 [단계별 검증 기록](player-architecture-validation.md)에 구분한다.

## D-01 · 호버가 얼굴 결과도 선택함

**해소 · 2B · 기준 `55f1d94`**

- **발견 당시** [official-hover.js](../src/zeta/official-hover.js) 292~450행에서 `remember`가 자동 결과를 저장하고 `advance`가 보정값, 캐시, 신규 인식 순서를 선택했다. `requestEyes`와 `finishEyes`도 같은 세션에서 눈 요청을 조정했다. 화면은 결과를 그리며 `onActors`로 [플레이어](../src/zeta/official-player.js)의 보정 대상 목록을 갱신했다.
- **2A 재검토**에서는 `bc83f09`를 기준으로 플레이어가 [인식 클라이언트](../src/zeta/official-detector-client.js)를 만들고 호버에 `detect`를 주입하는 경로를 확인했다. 프레임과 포트, 요청 ID와 15초 제한은 클라이언트로 옮겼다. 보정값·캐시 선택과 눈 요청의 취소 시점은 호버에서 결정해 화면 변경으로 저장값을 건너뛰거나 이전 응답을 새 인물에 적용할 위험이 남았다.
- **보호 검사**는 [SRS](SRS.md)의 T33~37과 T44~46이다. [보정 시험](../tests/browser/face-calibration.spec.mjs)과 [플레이어 시험](../tests/browser/official-input.spec.mjs)에서 편집 취소·대상 교체·눈 인식 실패 후 좌표 보존을 확인한다. 이 검사만으로 캐시와 취소의 소유자가 하나임을 증명할 수 없다.
- **2B 재검토**에서 [얼굴 좌표 선택 모듈](../src/zeta/official-face-resolution.js)로 보정값과 자동 결과 선택, 캐시, 인식 순서와 취소가 이관됐다. 호버는 화면 인물에 토큰을 붙이고 장면 변경과 윤곽 필요 여부를 전달한다. 호버에 별도 캐시나 인식 우선순위 판정이 남지 않았다.
- **해소 근거**는 [2B 검증 기록](player-architecture-validation.md#2b--얼굴-좌표-선택과-요청-취소)에 남겼다. [가짜 저장소·인식기 검사](../src/zeta/official-face-resolution.test.mjs)에서 저장값 우선과 크기 불일치 시 재인식, 취소 후 늦은 성공·실패 무시를 확인했다. 배포본에서 보정·시선·다인 장면 회귀가 통과했다. 호버가 인식 순서나 캐시를 다시 관리하면 이 항목을 재검토한다.
- **4B 재검토**(`baa71c6`)에서 호버가 장면 변경과 눈 요청 취소를 전달하고 얼굴 좌표 선택 모듈이 저장값·캐시 순서와 진행 중 요청을 관리하는 경로를 확인했다. [책임 대조 결과](player-architecture-validation.md#4b--다섯-역할의-의존성-검사)에 따라 해소 상태를 유지한다.

## D-02 · 볼 표시를 위한 이미지 전달이 남아 있음

**해소 · 3단계 · 기준 `a479ed0`**

- **발견 당시** [플레이어](../src/zeta/official-player.js) 201~203행의 `begin`이 이미지 노드와 AbortSignal을 반환했고, 48~64행의 `beginAction`이 두 부위에 같은 핸들을 전달했다. [볼 조작](../src/zeta/official-cheek.js) 124~126행이 이미지를 넘겨 [볼 표시기](../src/zeta/official-cheek-view.js) 65~69행에서 표면을 열었다.
- **1B 재검토**에서 `e38b7cc`를 기준으로 [행동 입력 세션](../src/zeta/official-action-session.js)의 반환값과 플레이어의 `mountTouch`를 확인했다. 두 부위 모두 신호 전달을 없앴고 머리 핸들에서 이미지도 제거했다. 볼 표시기의 `prepare`가 이미지를 요구해 `beginAction`에서 볼 핸들에만 이미지를 연결한다. 대상이 바뀐 뒤 예전 이미지로 표시가 시작될 위험이 남는다. [조립 시험](../src/zeta/official-player-session.test.mjs)으로 전달 범위를 고정했다.
- **보호 검사**는 [플레이어 시험](../tests/browser/official-input.spec.mjs)의 M2·M9·M10과 [볼 데모 비교](../tests/browser/cheek-demo.spec.mjs)다. 표시 성공만 확인하면 세션에 남은 노드나 신호는 놓칠 수 있다.
- **3단계 재검토**에서 볼 핸들에 이미지를 추가하던 코드를 제거했다. 머리와 볼 표시기는 최초 토큰을 플레이어에 전달한다. 플레이어는 현재 세션에서 해당 토큰으로만 이미지를 찾는다. 데모의 각 패널과 단독 표시 시험에도 동일한 조회 방식을 적용했다.
- **해소 근거**는 [3단계 검증 기록](player-architecture-validation.md#3--터치-대상-토큰과-장면-식별값)에 남겼다. [조립 시험](../src/zeta/official-touch-contract.test.mjs)에서 중첩된 외부 참조, 누락·교체된 토큰과 만료 후 입력을 검출했다. 볼 데모 비교와 빌드한 확장의 동작·복원 시험이 통과했다. 핸들이나 표시 준비 인자에 노드·신호가 다시 들어가거나 토큰 조회 실패 시 이전 이미지로 대체하면 이 항목을 다시 연다.
- **4B 재검토**(`baa71c6`)에서 볼의 `prepare`에 토큰을 넘기고 플레이어가 현재 세션에서 이미지를 다시 조회하는 경로를 확인했다. 조회 실패 시 표면을 열지 않는다. [책임 대조 결과](player-architecture-validation.md#4b--다섯-역할의-의존성-검사)에 따라 해소 상태를 유지한다.
