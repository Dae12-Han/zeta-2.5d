# 이전 플레이어와 외형 백업 복구

[PR #39가 반영된 커밋](https://github.com/Dae12-Han/zeta-miyeonsi/tree/b657fd04b79401a1a00af79d672517c181ee5701)에 이전 패널과 데모, 외형 백업용 빌드가 함께 남아 있습니다. 현재 작업 폴더와 분리해서 필요한 경우에만 사용하세요.

**Git에서 복구하는 것은 소스 코드입니다.** 개인 외형은 기존 Chrome 프로필의 확장 저장소나 사용자가 내보낸 백업에 있습니다. 기존 확장을 삭제하거나 저장소를 초기화하면 Git으로 데이터를 복원할 수 없습니다.

## 이전 코드 꺼내기

전체 이력이 있는 저장소 루트에서 아래 명령을 실행하세요. Node.js 20 이상이 필요합니다. 마지막 명령은 모델과 WASM을 내려받아 해시를 확인합니다.

```sh
archive=$(mktemp -d)
git archive b657fd04b79401a1a00af79d672517c181ee5701 | tar -x -C "$archive"
cd "$archive"
pwd
npm run assets
npm run assets:verify
```

커밋이 없다고 나오면 원래 저장소에서 `git fetch origin master`로 이력을 받으세요. 얕은 복제본은 `git fetch --unshallow origin`이 필요할 수 있습니다. 당시 데모와 테스트가 필요하면 꺼낸 폴더의 [개발 안내](https://github.com/Dae12-Han/zeta-miyeonsi/blob/b657fd04b79401a1a00af79d672517c181ee5701/docs/DEVELOPMENT_GUIDE.md)를 참고하세요.

## 외형 내보내기

이전 패널에서 **장면 설정 → 저장한 외형 백업·가져오기 → 외형 백업 다운로드**를 사용할 수 있으면 먼저 그 메뉴로 백업하세요. 백업 파일에는 개인 이미지가 포함될 수 있습니다.

이미 업데이트했다면 아래에서 기존 설치 방식에 맞는 한 가지 절차만 사용하세요. 명령은 위에서 꺼낸 폴더에서 실행합니다. 이전 빌드는 사이드 패널과 일반 대화방 접근 권한을 사용합니다.

- **고정 ID 사용** — `chrome://extensions`에서 ID가 `pkifhdilgnbhmbbinobfhkhibcaojkel`이라면 `node scripts/build-legacy.mjs`를 실행합니다. 같은 Chrome 프로필에 꺼낸 폴더의 `dist/legacy`를 임시 로드하세요.
- **고정 ID 도입 전** — 키가 없는 설치본은 기존 절대 경로를 유지해야 합니다. 원래 폴더 위치를 기록하고 별도로 복사한 뒤 `node scripts/build.mjs "/기존/설치/절대경로" --legacy-id`에서 경로를 실제 값으로 바꿔 실행합니다. Chrome에서 기존 확장을 새로고침하세요. 다른 폴더를 새로 로드하면 기존 저장소에 접근할 수 없습니다.

내보낸 파일이 있는지 확인한 후 [현재 버전 설치 안내](INSTALLATION.md)에 따라 최신 소스에서 빌드하고 현재 설치 폴더를 다시 로드하세요. 고정 ID로 전환하면 이전 저장소가 자동 이관되지 않습니다. 현재 공식 플레이어에는 예전 외형을 가져오는 메뉴가 없습니다.
