# 터치 반응 구현에 참고한 자료

공개 구현·공식 문서를 읽고 구조를 참고했습니다. 제3자의 캐릭터 모델·모션 파일·SDK 코드를 복사하거나 실행하지 않았습니다. 이 자료들이 정지 사진 한 장을 완성된 Live2D 모델로 바꿔 주는 것은 아닙니다.

| 자료 | 확인한 내용 | 이번 구현에 반영한 부분 |
| --- | --- | --- |
| [pixi-live2d-display — Interactions](https://guansss.github.io/pixi-live2d-display/interactions/) / [저장소](https://github.com/guansss/pixi-live2d-display) | 포인터를 따라가는 focus, 부위에 맞았을 때 hit 이벤트를 보내는 tap 처리를 구분합니다. | `gesture-math.mjs`의 부위 판정과 `gestures.mjs`의 입력·반응 실행을 분리했습니다. 잘못 누른 부위에는 반응을 만들지 않습니다. |
| [Open-LLM-VTuber — Live2D interaction motion configuration](https://github.com/Open-LLM-VTuber/open-llm-vtuber.github.io/blob/main/i18n/en/docusaurus-plugin-content-docs/current/user-guide/live2d.md#45-interaction-motion-configuration) | head/body 같은 부위에 재생할 모션과 가중치를 설정합니다. 미리 준비된 Live2D 모델·모션을 전제로 합니다. | `interaction-profiles.mjs`에 모드별 힌트·행동 문장을 정리하고, 부위 → 제스처 조건 → 제한된 반응의 순서로 실행합니다. 이 데모는 명시적으로 고른 모드를 재현 가능하게 실행하며 랜덤 모션 선택은 사용하지 않습니다. |
| [Live2D Cubism — About Physics](https://docs.live2d.com/en/cubism-editor-manual/physics-operation/#Physical_model_setting) | 흔들림 크기, 반응 시간, 수렴 속도 등을 따로 조절합니다. | 부드러운 볼 복귀와 짧은 딱밤·코끝 충격의 스프링 설정을 분리했습니다. 속도·세기를 무제한으로 키우지 않고, 모드 변경·취소 시 잔여 반응을 초기화합니다. |

## 볼 당기기를 바꾼 이유

이전에는 화면 너비의 최대 12%를 넓은 가우시안 영역에 가해 눈·입 주변까지 함께 늘어났습니다. 이번에는 최대 2.8%로 제한하고, 두 눈 간격에 비례하는 작은 영역 안에서만 영향이 생기도록 바꿨습니다. 주변으로 갈수록 변형과 그 기울기가 0으로 사라집니다. 복귀 스프링도 감쇠를 높여 큰 고무 같은 반동을 줄였습니다. 이것은 어색함을 줄이기 위한 수정이며, 자연스러운 볼의 물리 모델을 검증했다는 뜻은 아닙니다.

## 새 반응의 실제 동작

- 간지럽히기: 이동량·방향 전환·시간을 검사합니다. 정지, 작은 흔들림, 단방향 이동은 제외합니다. 움직임을 멈추면 반응 세기가 줄어듭니다. 웃는 표정이나 웃음소리를 생성하지 않고 작은 고개 흔들림·피하기만 표현합니다.
- 딱밤: 이마에서 아래로 살짝 당겼다가 놓으면 작은 충격을 줍니다. 입력 세기에 상한과 짧은 재입력 간격을 둡니다.
- 뽀뽀: 볼에 토큰을 끌어 놓거나 볼을 눌렀을 때, 작은 고개 기울기와 홍조를 주고 서서히 원래로 돌립니다. 새 입 모양은 생성하지 않습니다.
- 코끝 톡: 코에 맞는 클릭에 작은 반동을 줍니다. 같은 사진에서 추가로 구현 가능한 반응으로 함께 넣었습니다.

반응 수치·타이밍은 이 데모를 위해 정한 값입니다. 위 자료에서 검증된 사람의 감정 반응 수치라고 주장하지 않습니다.
