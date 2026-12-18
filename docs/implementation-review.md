# 초기 구현 검토 | 제타 터치 대화

2026-12-19 · [제품 요구사항](SRS.md) 검토를 위한 코드 기록. 아래 동작은 채택 여부를 별도로 판단한다.

## 이번 버전의 기준 화면

제타 공식 비주얼노벨 플레이 화면만 지원한다. 아래 브랜치의 개별 기능은 별도로 검토한다.

| 확인한 버전 | 사용자 경험 | 제안 |
|---|---|---|
| [master · 473f67a](https://github.com/Dae12-Han/zeta-miyeonsi/tree/473f67a) | 확장 프로그램이 제타 채팅을 별도 읽기 화면으로 구성한다. 장면 탐색과 답변 선택 등도 제공한다. | 터치 관련 모듈만 검토한다. 별도 읽기 화면을 유지하거나 삭제할지는 이번 결정에서 제외한다. |
| [codex/direct-cheek-interaction · 0e4f520](https://github.com/Dae12-Han/zeta-miyeonsi/tree/0e4f520) | 공식 비주얼노벨의 인물 위에서 조작하고, 행동을 확인한 뒤 제타 답장에 담는다. | 현재 목표와 가장 가까운 비교 기준이다. 기본 브랜치에는 아직 포함되지 않았다. |

## 기존 구현에서 가져올 것과 바꿀 것

| 구분 | 확인한 동작 | 리팩토링 제안 |
|---|---|---|
| 보완 필요 | [공식 화면 연결](https://github.com/Dae12-Han/zeta-miyeonsi/blob/0e4f520/src/app/panel.mjs#L279-L308)은 얼굴 자동 인식을 호출하고 실패 시 안내한다. 이 경로에서는 직접 보정하는 UI를 확인하지 못했다. | 자동 인식은 재사용 후보로 두고, 인식 실패 시 얼굴 영역 지정과 비율 기반 배치를 FR-17에 맞춰 추가한다. 위치 보정과 취소는 FR-09를 공통으로 적용한다. |
| 유지 후보 | [화면 연동](https://github.com/Dae12-Han/zeta-miyeonsi/blob/0e4f520/src/zeta/official-vn-touch.mjs)은 인물 위치에 맞춰 조작 영역을 배치하고 제타 메뉴가 가리는 곳에서는 기본 조작을 보호한다. | 화면 전환, 인물 위치 변경, 메뉴 겹침을 회귀 테스트로 유지한다. |
| 재정의 | [동작 목록](https://github.com/Dae12-Han/zeta-miyeonsi/blob/0e4f520/src/touch/gesture-catalog.mjs)과 [조작 UI](https://github.com/Dae12-Han/zeta-miyeonsi/blob/0e4f520/src/zeta/official-vn-controls.mjs)는 9가지 모드를 제공한다. 볼 당기기가 기본이며 사용자가 다른 행동을 선택할 수 있다. | 같은 부위에서 클릭과 드래그만으로 행동을 구분하도록 정의한다. 기존 9개 모드를 전부 지원할 필요는 없다. |
| 분리 후보 | [제스처 처리](https://github.com/Dae12-Han/zeta-miyeonsi/blob/0e4f520/src/touch/gestures.mjs)는 볼을 당기고 놓을 때의 움직임, 다시 잡기, 행동 확정을 함께 처리한다. | D7에 따라 볼 당김과 복원 효과를 재사용 후보로 두고, 어떤 행동으로 확정할지는 별도로 테스트한다. 단순히 마우스를 올리거나 조작을 취소하면 행동을 만들지 않는다. |
| 정책 결정 | [행동 후보](https://github.com/Dae12-Han/zeta-miyeonsi/blob/0e4f520/src/touch/touch-reply.mjs)는 조작 후 한 건만 보관한다. 새 후보가 이전 후보를 대체하고 ‘답장에 담기’를 눌러야 입력한다. | D1에 따라 후보 확인과 별도 담기 단계를 생략하고 입력창에 바로 반영한다. |
| 유지 후보 | [입력창 연동](https://github.com/Dae12-Han/zeta-miyeonsi/blob/0e4f520/src/zeta/official-vn-composer.mjs)은 한글 조합 중 입력을 막고, 쓰기 직전 원문과 입력창이 그대로인지 확인한다. | 전송 방식과 관계없이 조합 중인 글과 사용자가 수정한 원문을 보호한다. |
| 정책 결정 | [초안 병합](https://github.com/Dae12-Han/zeta-miyeonsi/blob/0e4f520/src/zeta/draft-policy.js)은 행동을 원문 앞에 한 줄로 추가한다. 동일한 줄이 있으면 중복 삽입하지 않고 길이 초과 시 거부한다. | D3에 따라 원문 뒤에 새 줄로 추가하도록 변경한다. D6에 따라 중복 비교 범위를 원문 전체에서 마지막 내용 줄로 좁힌다. |

## 시선 따라오기 재사용 제안

기존 [공식 화면 이벤트 처리](https://github.com/Dae12-Han/zeta-miyeonsi/blob/0e4f520/src/zeta/official-vn-touch.mjs)는 시선 모드를 선택한 경우에만 마우스 이동을 전달한다. [눈 중심 기준 방향 계산](https://github.com/Dae12-Han/zeta-miyeonsi/blob/0e4f520/src/touch/gesture-math.mjs)과 원위치 복귀를 재사용하되 별도 모드 선택 없이 동작하도록 검토한다. 지문 생성과 분리해 T44~46으로 확인한다.

## 첫 구현과 검증 순서 제안

1. 기존 볼 당김과 복원 동작 위에 M9 클릭과 M10 드래그를 연결한다. 수동 지정도 같은 두 동작으로 검증한다.
2. 제타 입력창에서 원문 보존, 연속 중복 방지, 취소를 T05·T23~25·T40으로 확인한다.
3. 머리 쓰다듬기를 연결해 T16·T20의 해당 항목을 반복한다. 코와 이마는 조작이 발생하지 않는지 확인한다. 자동 인식과 수동 지정에서 보정 취소 동작을 T43으로 확인한다.

## 첫 비교 시나리오 제안

기존 효과가 있는 볼 한 부위부터 확인한다. 볼 클릭은 ‘볼을 톡 건드린다’, 드래그는 ‘볼을 살짝 당긴다’로 가정한다. 볼과 머리는 모두 지원 대상이다. 부위별 행동은 아직 제안 단계다.

1. 동작 메뉴를 열지 않고 두 행동을 각각 한 번 수행한다. 드래그 후 클릭 행동이 추가로 생기지 않아야 한다.
2. 빈 입력창에 지문이 한 번만 들어가고 사용자가 직접 전송하기 전까지 대화에 등록되지 않는지 확인한다.
3. ‘괜찮아?’를 작성한 상태에서 동작을 반복한다. 원문이 보존되는지, 새 행동을 취소할 수 있는지 확인한다.

## 검증 범위

0e4f520에서 아래 단위 테스트 21개가 통과했다. 새 복합 조작과 실제 제타 화면은 이번에 검증하지 않았다. [기존 브라우저 검증 기록](https://github.com/Dae12-Han/zeta-miyeonsi/blob/0e4f520/docs/OFFICIAL_VN_TOUCH_VALIDATION.md)은 해당 버전의 관찰 결과로만 사용한다.

```sh
node --test src/touch/touch-reply.test.mjs src/zeta/official-vn.test.mjs src/touch/gesture-pointer.test.mjs
```
