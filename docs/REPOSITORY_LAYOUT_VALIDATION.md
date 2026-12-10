# 기능별 구조 정리 검증

기준선: `3eb71abeb861b2b014a2180c7547a0644b756f6c` · 확인일: 2026-12-10.
기능별 소스·인접 테스트·진입점·자산·데모·개발 스크립트를 분리했다.
기존 동작·CJS/브라우저 global/ES module 방식과 Chrome 권한·CSP는 유지했다.

## 이동 단위

| 단위 | 변경 | 실행한 검증 |
| --- | --- | --- |
| 1 | touch·character와 테스트, 해당 import·HTML·빌드 참조 | 기존 81개 테스트, 빌드, 산출물 경로 검사 통과 |
| 2 | scene·zeta·app, Manifest의 서비스 워커·패널·content scripts·공개 리소스 | 기존 81개 테스트, 빌드, 산출물 경로 검사 통과 |
| 3 | demos·assets·vendor·scripts, 자산 해시 목록과 Git 제외 경로 | 기존 81개 테스트, 자산 해시, 빌드·경로 검사 통과 |
| 4 | README·설치 안내·개발 문서·스킬 조사 지도 | 상대 링크와 새 경로·명령 대조 |

`npm test`는 `scripts/test.mjs`가 `*.test.mjs`·`*.test.cjs`·`*.test.js`만 수집한다.
모의 통신 파일을 제품 테스트로 집계하지 않으며 기존 81개의 테스트 이름과 동작 검사를 유지한다.
빌드 출력과 실행 명령은 계속 `dist/extension`, `npm run build`를 사용한다.

최종 추적 파일만 별도 빈 폴더에 복사한 뒤에도 테스트 81개를 통과했다.
그 폴더에서 `npm run assets`로 새 vendor 경로에 공식 자산을 내려받고,
`assets:verify`·`build`·`check:build`를 순서대로 통과했다.
테스트 이름 81개, 주요 판정 코드·이미지 바이트와 Chrome 권한·CSP는 기준선과 대조했다.

## 경로 검사와 실패 대조

`npm run check:build`는 빌드 안의 Manifest 진입점, HTML·CSS, 모듈 import,
이미지·템플릿·SDK 경로를 확인한다. 로컬 fixture 전용 동적 import는 실행 환경 분기에 따라 배포에서 제외한다.

- 빌드된 `src/touch/gesture-view.html`을 잠시 숨겼을 때 경로 검사가 실패하고 해당 누락을 보고했다.
- SDK 파일을 잠시 변조했을 때 `npm run assets:verify`가 실패하고 무결성 오류를 보고했다.
- 두 파일을 복구한 뒤 두 검사 모두 다시 통과했다.
- 기본 출력 폴더는 빌드할 때 새로 생성해 과거 경로의 파일이 남아 검사를 통과시키지 않게 했다.

## 재배치 후 로컬 브라우저

`http://127.0.0.1:8799/demos/novel-demo.html?sample=prepared&narration=smile`에서 확인했다.

| 흐름 | 관찰 |
| --- | --- |
| 이미지·모델 | 준비한 기본/미소, 새 vendor 경로의 SDK·WASM 로드와 얼굴 검출 |
| 읽기 | 미소 지문, 다음 대사·이전 지문 이동, 미소 연출 기록 |
| 터치 | 쓰다듬기 재생 → 기존 행동 판정 → 원래 모의 입력창에 행동 문장 준비 |
| 전송 | 준비한 행동에 대사 추가 → 명시적 전송 정확히 1회 |
| 답변 | 고정 예시 답변으로 이동, eyes 1.000·smile 0.900 합성 |
| 복귀 | 장면 닫기 후 iframe 0개·원래 입력 빈 상태, 재진입 시 이어진 답변 표시 |

직접 포인터 왕복의 새 수동 검증은 이 실행에 포함하지 않았다. 재생 경로·엔진 검사와 구분한다.

## 남아 있는 한계

브라우저에 출처를 특정하지 못한 `MutationObserver.observe`의 Node 인자 예외가 수집됐다.
재배치 전 기준선 페이지를 별도 서버에서 열어 같은 예외를 재현했다. 두 버전의 모의 대화 흐름은 동작했다.
예외가 없었다고 기록하거나 관련 없는 코드 수정으로 범위를 넓히지 않았다.
`INFO: Created TensorFlow Lite XNNPACK delegate for CPU.` 메시지는 error 수준 수집과 별개로 모델 초기화 안내다.

이번 실행에서 실제 Chrome에 재배치 버전을 다시 로드하거나 제타 서버로 새 메시지를 보내지는 않았다.
설치된 Chrome의 새 경로 실행과 실제 새 답변→표정 왕복은 [남은 검증](DEMO_VALIDATION_PLAN.md)을 따른다.
로컬 고정 답변 검증을 실제 제타 응답 검증으로 집계하지 않는다.
