# 계층 구조와 의존성 규칙

신규 기능과 구조 변경은 아래 책임 분리·의존성 규칙을 설계 기준으로 사용한다. 기존 코드에 다른 디렉터리명이 있으면 실제 경로를 각 책임에 매핑한다. 현재 파일을 일괄 이동하거나 사용하지 않는 폴더를 만들지 않는다. 규칙에서 벗어나는 제안은 이유·영향·전환 조건을 스펙에 명시한다.

안쪽으로 향하는 소스 의존성과 UI/외부 기술로부터 핵심 로직을 분리하는 원칙은 [The Clean Architecture 원문](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html)을 따른다. 아래 폴더명과 adapters/infrastructure의 구분은 이 프로젝트에서 사용할 구체적인 배치 기준이다.

## 기본 구조

다음은 대상 소스 루트 아래에 둘 수 있는 **제안 구조**다. 현재 존재하는 경로라는 뜻은 아니다. 같은 코드를 쓰는 여러 실행 환경은 domain/application을 공유하고 진입점별로 조립한다.

```text
src/
  domain/                 핵심 정책·값·상태 전이·순수 계산
  application/
    use-cases/            사용자 목적에 따른 실행 순서와 상태 조정
    ports/                유스케이스가 요구하는 외부 기능의 계약
  adapters/
    presentation/         화면·입력 이벤트·표시용 데이터 변환
    messaging/            외부 요청/메시지 → 유스케이스 호출 변환
  infrastructure/         외부 기술을 사용하는 port 구현
    browser/              DOM·Chrome API 등 환경별 연동
    vision/               모델·SDK 연동 등 필요한 기술별 구현
  bootstrap/              실행 환경별 진입점·설정·의존성 조립
```

`domain`, `application`, `adapters`, `infrastructure`는 네 책임 영역이다. `bootstrap`은 이들을 연결하는 composition root다. domain→application→adapters→infrastructure 순으로 호출해야 한다는 뜻이 아니다. 안쪽 코드는 바깥 구현을 import하지 않고, 필요한 계약을 통해 호출한다.

## 계층별 책임

| 영역 | 넣을 코드 | 넣지 않을 코드 |
| --- | --- | --- |
| Domain | 제품의 핵심 판정·불변 조건·값·상태 전이·순수 수학. 필요한 시간/입력값은 인자로 받음 | DOM, Chrome API, fetch, 저장소, 모델 SDK, 화면 문자열·CSS 선택자, application 호출 |
| Application | 준비·실행·취소 등 유스케이스, 여러 정책/외부 작업의 조정, 요청 단위 상태·중복 실행 방지, 외부 기능의 port | DOM/SDK 객체 조작, 구체적인 저장/통신 구현 생성, 화면 표시·렌더링 |
| Adapters | UI controller/presenter/view, 이벤트·메시지를 유스케이스 입력으로 바꾸는 handler, 결과/오류의 표시, 화면용 Canvas/WebGL 렌더러 | 핵심 판정 재구현, 통신·저장 구현을 직접 골라 유스케이스에 연결하는 조립 |
| Infrastructure | application port를 구현하는 DOM/Chrome/HTTP/저장소/모델 SDK 연동, 외부 결과를 내부 데이터로 변환 | 유스케이스 실행 순서·제품 정책의 재정의, UI controller 호출 |
| Bootstrap | 설정 읽기·검증, 외부 구현 생성, 유스케이스/화면에 주입, 이벤트 연결·시작/종료 | 제품 판정·정책, 유스케이스별 실행 상태 |

여기서 adapters는 주로 입력·표시 측 변환을, infrastructure는 외부 기술 연동을 담당한다. 외부 port 구현에 필요한 변환 코드는 해당 infrastructure 모듈에 함께 둘 수 있다. 변환만을 위해 두 계층을 오가는 전달 클래스를 추가하지 않는다. 화면 전용 WebGL 렌더러는 presentation에 두고, 제품 정책과 분리한다.

## 허용되는 import

화살표 `A → B`는 A가 B를 import할 수 있다는 뜻이다. 같은 영역 내부의 모듈 참조는 가능하지만 순환 의존성을 만들지 않는다.

| import하는 영역 | 허용 대상 | 금지 대상 |
| --- | --- | --- |
| Domain | domain 내부, 환경 독립적인 표준 기능 | application, adapters, infrastructure, bootstrap, 브라우저/서버 전용 API·외부 SDK |
| Application | application 내부의 port/자료형, domain | adapters, infrastructure, bootstrap, 외부 SDK |
| Adapters | adapters 내부, application, domain | infrastructure의 구체 구현, bootstrap |
| Infrastructure | infrastructure 내부, application의 port/경계 자료형, domain | application의 유스케이스 호출, adapters, bootstrap |
| Bootstrap | 필요한 모든 영역 | 다른 영역에서 bootstrap을 역으로 import하는 것 |

유스케이스의 핵심 경계는 `adapters → application → domain`이다. 외부 기능은 `infrastructure → application/ports` 방향으로 계약에 의존한다. bootstrap이 실제 구현을 주입하므로 실행 중에는 application에서 외부 기능을 사용할 수 있다. 외부 SDK·프레임워크 의존성은 필요한 바깥 영역에만 둔다.

## Port와 주입

- 외부 효과·환경 의존성·교체할 기술이 필요한 경계에 port를 둔다. 모든 함수에 interface나 use-case wrapper를 만들지 않는다. 순수 계산은 domain 함수를 직접 재사용할 수 있다.
- 계약은 소비하는 핵심 계층이 소유한다. 유스케이스의 외부 기능은 기본적으로 `application/ports/`에 정의하고, 내부 코드가 그 계약을 infrastructure에서 가져오지 않게 한다.
- 현재 JavaScript에서는 함수 인자·객체 주입과 JSDoc/계약 문서·동작 테스트로 표현할 수 있다. TypeScript나 추상 클래스·DI 프레임워크를 새로 도입할 필요는 없다.
- port의 입출력은 핵심 계층이 이해하는 평범한 데이터다. DOM 노드, Chrome Tab 객체, SDK 결과, HTTP Response를 그대로 내부에 전달하지 않는다. 이미지 같은 큰 환경 자원은 외부가 관리하고, 내부에 필요한 메타데이터/핸들 계약만 정의한다.
- 외부 구현을 선택해 유스케이스에 연결하는 코드는 bootstrap에 둔다. 전역 싱글턴·서비스 로케이터로 핵심 코드가 구현을 찾아가게 하지 않는다.
- 정책은 domain에, 유스케이스의 실행 순서는 application에 둔다. UI/외부 구현은 이를 소비하며 같은 정책을 다시 정의하지 않는다.

다음은 파일/함수 이름을 설명하기 위한 조립 예시다. 실제 구현 경로·생성자라는 뜻은 아니다.

```js
// bootstrap/panel.mjs
import { createPrepareAction } from '../application/use-cases/prepare-action.mjs';
import { createComposerPort } from '../infrastructure/browser/composer-port.mjs';
import { mountPanel } from '../adapters/presentation/panel.mjs';

const composer = createComposerPort({ document });
const prepareAction = createPrepareAction({ composer });
mountPanel({ prepareAction });
```

`createPrepareAction`은 주입받은 composer 계약만 사용하고 `document`나 `createComposerPort`를 import하지 않는다. 구체 계약에는 메서드·입출력·오류·동시성·취소 조건을 스펙에 적는다.

## 현재 코드에 대한 배치 예시

아래는 변경을 설계할 때 사용할 후보 분리이며 파일 이동 지시가 아니다. 실제 수정 시 최신 호출자와 테스트를 다시 조사한다.

| 현재 책임 | 배치 후보 | 분리할 경계 |
| --- | --- | --- |
| `src/touch/palm-lean.mjs`, `src/touch/gesture-math.mjs`의 상태/계산 | domain | 외부에서 시간·좌표를 입력받는 기존 순수 로직 유지 |
| `src/zeta/composer.js`의 문장 합성 규칙 | domain | 공백·중복·길이 판정을 DOM 접근과 분리 |
| 같은 파일의 준비/전송 조정 | application | 요청 ID·문맥·중복 실행 상태와 실행 순서를 소유하고 외부 port 사용 |
| 같은 파일의 실제 입력창 읽기/쓰기·클릭 | infrastructure/browser | DOM 선택자·native setter·input 이벤트·클릭 결과 관측 |
| `src/app/panel.mjs`, `src/app/content.js`의 UI/메시지 처리 | adapters + bootstrap | 화면/메시지 변환과 외부 구현 조립을 분리 |
| `src/character/face-auto.mjs`의 MediaPipe 실행 | infrastructure/vision | SDK·Canvas·모델 로드와 내부 얼굴 자료형 사이 변환 |
| `src/touch/gesture-renderer.mjs`의 화면 표시 | adapters/presentation | 렌더링만 담당하고 제스처 자격/전송 정책은 소유하지 않음 |

이 예시의 짧은 경로는 [프로젝트 조사 지도](project-context.md)에서 확인할 소스 루트 기준이다. 다른 기능에는 같은 책임 판정법을 적용하고 이 모듈명을 그대로 만들지 않는다.

## 스펙과 검증에 남길 것

1. 변경 책임별 계층·실제 경로·허용 의존성과 정책 소유자를 명시한다. 기존 위반을 유지해야 하면 범위·사유·개선 조건을 적는다.
2. 사용자가 보는 실행 흐름과 소스 import 방향을 구분해 설명한다. 외부 연동이 있으면 port 소유·소비자·구현·bootstrap 위치를 연결한다.
3. domain은 환경 없이 정책·상태 전이를 검증한다. application은 가짜 port로 성공·실패·취소·중복과 호출 효과를 검증한다. adapter/infrastructure는 실제 경계의 변환·연동을 검증한다.
4. 기존 lint/import 검사기가 있으면 금지 import·순환 참조를 검증한다. 없으면 변경 파일의 import와 전역 API 접근을 검토하고 방법을 기록한다. 문서 작성만을 위해 검사 도구나 의존성을 설치하지 않는다.
5. 점진적 분리는 핵심 정책/계약 → 유스케이스 → 외부 구현·입력/표시 연결 → 진입점·빌드/회귀 순서로 계획하되, 각 단계가 실행 가능하도록 필요시 한 작업 단위로 묶는다. 오래된 코드가 남았다는 이유로 신규 코드의 안쪽→바깥쪽 의존을 허용하지 않는다.
