# 외부 자산과 참고 자료

## 얼굴 검출 런타임

MediaPipe Tasks Vision 0.10.21을 브라우저 안에서 실행합니다. SDK는 Apache License 2.0이며
원문은 `LICENSES/MediaPipe-LICENSE.txt`에 포함합니다.

- SDK·WASM: `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/`
- 얼굴 모델: `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task`
- 공식 프로젝트: [MediaPipe](https://github.com/google-ai-edge/mediapipe)
- 파일별 URL·크기·SHA256: [runtime-assets.json](scripts/runtime-assets.json)

`npm run assets`가 고정된 자산을 내려받고 해시를 확인합니다. 얼굴 모델·WASM은 Git에 넣지 않으며,
빌드할 때 준비된 로컬 자산을 확장에 복사합니다. 설치된 확장은 실행 중 CDN에서 코드를 불러오지 않습니다.

## 프로젝트 이미지

- `assets/characters/base.webp`, `assets/characters/joy.webp`: 이 프로젝트에서 앞서 준비한 기본·눈 감은 미소 이미지입니다.
  사용자가 선택해 체험하는 외형이며, 현재 제타 캐릭터와 같은 인물이라고 판정하는 자산이 아닙니다.
- `assets/backgrounds/evening-room.png`: 개발 중 생성한 공통 연출 배경입니다.
  생성 방법과 용도는 [출처 기록](assets/backgrounds/evening-room.source.json)을 따릅니다.

제3자 제타 프로필 사진, 로컬 원본 검증 샘플과 비공개 대화 원문은 이 저장소에 포함하지 않습니다.
모든 코드·이미지에 일괄 적용되는 새로운 배포 라이선스를 이 문서에서 부여하지 않습니다.

터치 구조에 참고한 공개 자료는 [구현 참고](docs/INTERACTION_REFERENCES.md)에 정리합니다.
