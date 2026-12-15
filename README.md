# 너와, 다음 장면

*제타에서 이어온 우리 이야기, 이번엔 조금 더 가까이.*

**「…그래서, 나 보고 싶었어?」**

늘 가던 제타 대화방에서 장면을 열었다. 화면에는 그 애가 있고, 방금 채팅창에서 읽은 말이 대사창에 떠 있었다.

뭐라고 답할까 잠깐 고민하다가, 그냥 솔직하게 썼다.

**「응. 많이.」**

《**너와, 다음 장면**》은 제타에서 채팅으로 읽던 이야기를 미연시 화면으로 바꿔 주는 크롬 확장이에요.

[설치·실행](#설치-안내) · [화면으로 보는 사용법](docs/USER_GUIDE.md) · [답장 선택지 사용법](docs/USER_GUIDE.md#제타-답장-선택지-쓰기) · [서비스 아키텍처](#서비스-아키텍처) · [개발자 안내](docs/DEVELOPMENT_GUIDE.md) · [전체 문서 안내](docs/README.md)

<p align="center">
  <a href="docs/USER_GUIDE.md"><img src="docs/images/readme/cassian-dialogue.jpg" width="600" alt="제타 ‘로판 엑스트라로 빙의되었다.’ 대화방에서 카시안의 대사가 보이는 장면"></a>
</p>

*오늘도 끄려다가 한 장면 더. …이번에는 정말 마지막이라니까요.*

## 우리, 이런 것도 해볼까요?

제타 **〈로판 엑스트라로 빙의되었다.〉**의 캐릭터와 삽화로 같은 크기의 화면에서 조작을 녹화했어요. 대사와 선택지는 시연용 예시예요.

<table>
  <tr>
    <th width="25%">첫 장면 열기</th>
    <th width="25%">한 줄씩 읽기</th>
    <th width="25%">내 캐릭터로 대답</th>
    <th width="25%">너에게 닿기</th>
  </tr>
  <tr>
    <td valign="top">도입부를 읽고, 바로 시작하거나 첫 대사를 써요.<br><br><a href="docs/images/readme/rofan-opening-demo.gif"><img src="docs/images/readme/rofan-opening-demo.gif" width="172" alt="도입부를 넘기고 바로 시작으로 첫 답변을 받는 장면"></a></td>
    <td valign="top">대사와 삽화를 한 장면씩 넘겨 봐요.<br><br><a href="docs/images/readme/rofan-reading-demo.gif"><img src="docs/images/readme/rofan-reading-demo.gif" width="172" alt="아르웬의 대사와 연회장 삽화를 한 장면씩 넘기는 모습"></a></td>
    <td valign="top">직접 쓰거나 제타의 답장 선택지를 골라요.<br><br><a href="docs/images/readme/rofan-reply-demo.gif"><img src="docs/images/readme/rofan-reply-demo.gif" width="172" alt="내 캐릭터 또또와 예시 답장 선택지가 보이고 연필 버튼으로 답장을 수정하는 모습"></a></td>
    <td valign="top">쓰다듬거나 볼을 당겨 답장에 담아요.<br><br><a href="docs/images/readme/rofan-touch-demo.gif"><img src="docs/images/readme/rofan-touch-demo.gif" width="172" alt="아르웬의 볼을 당겼다 놓고 답장에 행동을 준비하는 모습"></a></td>
  </tr>
  <tr>
    <th width="25%">전체 화면</th>
    <th width="25%">지문 속 반응 보기</th>
    <th width="25%">내 모습으로 만나기</th>
    <th width="25%">눈맞춤에 답하기</th>
  </tr>
  <tr>
    <td valign="top">장면을 제타 탭 전체로 펼쳐요.<br><br><a href="docs/images/readme/rofan-fullscreen-demo.gif"><img src="docs/images/readme/rofan-fullscreen-demo.gif" width="172" alt="사이드 패널에서 전체 화면으로 열고 다시 돌아가는 장면"></a></td>
    <td valign="top">지문에 맞춰 표정과 동작을 보여줘요.<br><br><a href="docs/images/readme/rofan-narration-demo.gif"><img src="docs/images/readme/rofan-narration-demo.gif" width="172" alt="고개를 살짝 숙였다는 지문에 아르웬이 반응하는 모습"></a></td>
    <td valign="top">내가 준비한 이미지로 외형을 바꿔요.<br><br><a href="docs/images/readme/rofan-appearance-demo.gif"><img src="docs/images/readme/rofan-appearance-demo.gif" width="172" alt="전체 화면에서 반신 이미지를 등록해 아르웬의 외형이 바뀌는 모습"></a></td>
    <td valign="top">시선을 피했다 다시 마주 봐요. (개선 데모)<br><br><a href="docs/images/readme/rofan-eye-demo.gif"><img src="docs/images/readme/rofan-eye-demo.gif" width="172" alt="아르웬과 시선을 피했다 다시 마주 보고 행동을 답장에 담는 데모"></a></td>
  </tr>
</table>

준비한 행동에 내 말을 더하고 **대답하기**를 눌러 보내요. [이미지 등록부터 전송까지 화면으로 따라가기 →](docs/USER_GUIDE.md)

## 설치 안내

Chrome 116 이상, Node.js 20 이상과 npm, Git이 필요해요. 별도 `npm install`이나 유료 AI API 키는 필요하지 않아요. 최초 자산 준비에는 인터넷 연결이 필요해요.

### 1. 소스 받기·빌드하기

```sh
git clone https://github.com/Dae12-Han/zeta-miyeonsi.git
cd zeta-miyeonsi
npm run assets
npm run assets:verify
npm run build
npm run check:build
```

비공개 저장소라면 읽기 권한이 있는 계정으로 인증해 주세요. 빌드가 끝나면 `dist/extension/manifest.json`이 만들어져요.

### 2. Chrome에 설치하기

1. 제타를 사용할 Chrome 프로필에서 `chrome://extensions`를 열어요.
2. **개발자 모드 → 압축해제된 확장 프로그램을 로드합니다**를 눌러요.
3. 폴더 선택 창에서 클론한 `zeta-miyeonsi` 폴더를 열어요. 그 안의 `dist`를 열고 **`extension` 폴더**를 선택해요.

   ```text
   zeta-miyeonsi/
   ├── dist/
   │   └── extension/  ← Chrome에서 선택할 폴더
   └── extension/      ← 빌드에 쓰는 소스 폴더
   ```

4. 확장 목록에 **너와, 다음 장면**이 나타나는지 확인해요.

### 3. 제타에서 만나기

1. 같은 Chrome 프로필로 [제타 웹](https://zeta-ai.io)에 로그인하고 대화방을 열어요.
2. 방의 **`✧ 터치 장면`**을 눌러요. 연결을 기다리는 화면이 뜨거나 장면 버튼이 안 보이면 Chrome 확장 아이콘으로 사이드 패널을 열고 **현재 대화방 연결하기**를 눌러요.
   - 사이드 패널에서 **전체 화면**을 누르면 현재 제타 탭에 장면을 크게 열어요. 오른쪽 위 **제타로 돌아가기**로 원래 대화방을 다시 볼 수 있어요.
3. [두 가지 방법 중 하나로 이미지를 준비](#내가-좋아하는-그-모습으로)한 뒤 **장면 설정 → 기본 이미지 → 선택한 이미지 등록·사용**으로 등록해요.
4. 아직 시작하지 않은 방에서는 **▶ 바로 시작**으로 제타의 첫 답변을 받거나 **직접 입력**으로 첫 대사를 보낼 수 있어요. 방에 도입 이미지가 있으면 장면 배경으로 보여요. 이야기가 이어지면 마지막 대사에서 **›**를 눌러 내 차례로 넘어가요.
   - 제타 대화방 메뉴에서 **선택지**를 켜면, 내 차례에 제타가 제안한 답장이 떠요. 선택지 본문을 누르면 바로 보냅니다. 문장을 고치려면 옆의 **연필**을 누르고, 목록을 다시 보려면 **선택지로 돌아가기**를 눌러요. **직접 입력**으로 원하는 답장을 쓸 수도 있어요.

설치 후에는 로컬 서버를 켜둘 필요가 없어요. [자세한 설정·권한·조작 방법](docs/INSTALLATION.md) · [이미 설치한 확장 업데이트하기](docs/DEVELOPMENT_GUIDE.md#업데이트한-코드-적용)

<a id="이미지와-실행-비용"></a>

## 내가 좋아하는 그 모습으로

1. **ChatGPT·Gemini 등에서 만들기:** 원하는 모습을 만들어 PNG·JPEG·WebP 파일로 저장해요. 이미 파일이 있다면 바로 등록할 수 있어요.
2. **제타에서 함께 만들기:** 다른 이미지 생성 도구 사용이 어렵다면 **장면 설정 → 제타 이미지 제작 열기**를 눌러요. 제타의 새 플롯이나 작성 중인 플롯에서 **캐릭터 이미지 → 이미지 생성하기**를 열고 원하는 모습을 만든 뒤 **다운로드**해요. 플롯을 발행하기 전에 받을 수 있어요.

두 방법 모두 원래 장면으로 돌아와 **등록할 캐릭터**를 확인해요. **기본 이미지**에서 파일을 선택하고 **선택한 이미지 등록·사용**을 눌러요. [이미지 준비·등록 자세히 보기](docs/USER_GUIDE.md#2-캐릭터-이미지-준비하기)

- **기본 한 장:** 얼굴을 검출해 작은 움직임과 터치를 표현해요.
- **기본 + 같은 캐릭터의 눈 감은 미소:** 미소·눈 감기도 표현해요. 얼굴 방향과 구도가 비슷한 두 장을 준비해 주세요.
- **저장:** 이 Chrome 프로필에 캐릭터별로 보관해요. 다른 기기·프로필로 동기화되지는 않아요.

생성 비용과 제한은 사용하는 도구의 안내를 확인해 주세요. **공통 데모 외형으로 조작 연습하기**를 열면 준비된 은발 이미지로 터치를 체험할 수 있어요.

얼굴 분석과 지문 판정은 브라우저 안에서 실행해요. 대화·등록 이미지를 별도 AI 분석 서버로 보내지 않아요. [이미지 조건·저장·삭제와 데이터 처리](docs/INSTALLATION.md#내-장면-이미지-넣기)

## 현재 한계

- **얼굴이 잘 보여야 해요.** 한 사람의 눈·코·입이 보이는 정면에 가까운 이미지가 잘 맞아요. 얼굴이 너무 작거나 가려져 있으면 터치에 필요한 얼굴 위치를 찾지 못할 수 있어요.
- **작은 움직임 위주로 표현해요.** 브라우저에서 원본 이미지를 조금씩 움직여 볼 당기기나 고개 숙이기를 표현해요. 몸을 돌리거나 자세를 바꾸는 큰 동작은 지원하지 않아요. 미소나 눈 감기를 표현하려면 같은 캐릭터를 비슷한 구도로 그린 표정 이미지가 한 장 더 필요해요.

[이미지 조건과 등록 방법](docs/INSTALLATION.md#내-장면-이미지-넣기) · [실제 검증 결과](docs/DEVELOPMENT_GUIDE.md#검증-현황)

## 서비스 아키텍처

Chrome 확장이 열린 제타 대화방의 지문·대사·선택지를 읽어 사이드 패널과 전체 화면에 표시해요. 답장을 보내면 제타 웹의 입력창과 전송 기능을 사용하고, 새 답변은 제타가 만들어요.

```mermaid
flowchart LR
    subgraph browser["사용자 Chrome"]
        scene["장면 UI<br/>사이드 패널 · 제타 탭 전체 화면"]
        bridge["콘텐츠 스크립트"]
        chat["제타 웹 대화방"]
        render["브라우저 내 처리<br/>지문 판정 · 얼굴 분석 · 터치 연출"]
        db[("등록한 외형<br/>IndexedDB")]
        scene <-->|"Chrome 확장 메시지"| bridge
        bridge <-->|"화면의 대화 읽기 · 답장 전달"| chat
        scene --- render
        scene <-->|"캐릭터별 외형 저장·복원"| db
    end
    chat <-->|"메시지 · 답변"| zeta["제타 서비스"]
    render -->|"프로필·배경 이미지 요청"| cdn["제타 이미지 서버"]
```

별도로 운영하는 앱 서버 없이 동작해요. 얼굴 분석과 장면 연출은 브라우저 안에서 실행하고, 등록한 외형은 현재 Chrome 프로필에 저장해요. [화면 전환·데이터 저장·배포 구조 보기](docs/DEVELOPMENT_GUIDE.md#서비스-아키텍처)

코드에서는 대사 읽기와 초안 합성 규칙을 Chrome 통신·저장소·화면 조작에서 분리해 테스트해요. [클린 아키텍처 구성도와 실제 코드 위치](docs/DEVELOPMENT_GUIDE.md#클린-아키텍처)

## AI 개발 스킬

AI와 함께 **구현 전 계획 → 변경 범위 확인 → PR 리뷰**를 수행하는 세 스킬을 사용해요. 지침과 참고 자료를 저장소에 함께 담았어요.

| 스킬 | 언제 쓰나요? | 맡기는 일 |
| --- | --- | --- |
| [pjt-dev-spec](.agents/skills/pjt-dev-spec/SKILL.md) | 새 기능·구조 변경을 구현하기 전 | 현재 코드 조사 → 갭 분석 → 설계 검토 → 개발 스펙 작성. 요구사항과 구현·검증 계획을 연결해요. |
| [scope-guard](.agents/skills/scope-guard/SKILL.md) | 기능 구현·버그 수정·리뷰 중 | 요청과 실제 diff를 대조해 무관한 변경과 검수 누락을 확인해요. 충돌 해결에서는 양쪽 기능을 보존할 근거도 살펴봐요. |
| [pr-review](.agents/skills/pr-review/SKILL.md) | PR 리뷰·머지 가능 여부 확인 | 실제 diff·호출 경로·테스트·실제 환경 검증·최신 GitHub 상태를 대조해 결함과 머지 판단을 정리해요. 확장 업데이트·외형 이관·캐릭터 전환 검토 항목도 포함해요. |

Codex에서 저장소를 열고 이렇게 요청하면 돼요.

```text
$pjt-dev-spec 지문 연출에 새 동작을 추가하기 전에 현재 코드를 조사하고 개발 스펙을 작성해 줘.

$scope-guard 이번 기능의 diff에 무관한 변경이나 검수 누락이 있는지 확인해 줘.

$pr-review 이번 PR의 변경과 검증 근거를 리뷰하고 머지 가능 여부를 알려 줘.
```

PR을 만들 때는 [본문 양식](.github/PULL_REQUEST_TEMPLATE.md)에 변경 내용·실제 검증 결과·영향과 남은 확인을 적어 주세요. 관련 스펙과 검증 문서도 함께 연결하면 돼요.

[계층·의존성 규칙](.agents/skills/pjt-dev-spec/references/clean-architecture.md) · [코드 조사 지도](.agents/skills/pjt-dev-spec/references/project-context.md) · [스펙 템플릿](.agents/skills/pjt-dev-spec/assets/spec-template.md)

AI가 만든 코드도 실제 사용에서는 다시 확인해야 했어요. 사용자 피드백으로 드러난 문제와 개선 과정은 [AI 코드 재검증 기록](docs/AI_CODE_VALIDATION.md)에, 확인한 동작과 남은 범위는 [개발자 안내](docs/DEVELOPMENT_GUIDE.md#검증-현황)에 정리했어요.

스킬 검사 통과가 기능 검증을 대신하지는 않아요. 범위 검사 스크립트는 Python 3.10 이상과 프로젝트의 실제 Git 저장소에서 실행해요.
