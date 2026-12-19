# 이미지 처리·Actions 보안 보강 검증

확인일: 2026-12-13. 기준 원격 커밋은 `d3ba219317787d74fa228e1a0640853ab7e6d3e1`이다.

## 발견한 문제와 변경

기존 이미지는 `Image.decode()`가 끝난 뒤 픽셀 수를 검사했다. 압축 파일의 10MB 제한만으로는 디코딩할 비트맵 크기를 제한하지 못했다. 프로필 이미지는 `response.blob()`으로 본문 전체를 읽었고 다운로드 용량·완료 시간 제한이 없었다.

모든 이미지 표시 경로를 `loadSafeImage()`로 연결했다. 등록 파일과 저장 파일은 Blob의 바이트 제한을 확인하고, 체험·프로필 이미지는 제한된 다운로드를 사용한다. PNG IHDR, JPEG SOF, WebP VP8/VP8L/VP8X 헤더에서 크기를 확인한 뒤에만 Image 객체·객체 URL을 만들고 디코딩한다. 디코딩 후에도 실제 크기와 헤더를 대조하고 객체 URL을 회수한다.

| 경계 | 적용한 정책 |
| --- | --- |
| 압축 파일·다운로드 본문 | 이미지 한 장당 최대 10MiB. Content-Length 선검사와 실제 수신 바이트 누적 검사를 함께 사용 |
| 디코딩 전 픽셀·한 변 | 최대 16,000,000픽셀, 한 변 최대 16,384픽셀 |
| 다운로드 시간 | 응답 헤더 수신 대기와 본문 전체 수신을 포함해 최대 15초. 초과 시 AbortController와 reader 취소 |
| 수신 메모리 | 최대 10MiB까지 커지는 단일 누적 버퍼 사용. 작은 청크마다 객체를 계속 보관하지 않음 |
| 이미지 형식 | 정지 PNG·JPEG·WebP. 잘린 헤더·크기 불일치·중복 크기 헤더와 APNG·애니메이션 WebP는 거절 |
| 다운로드 목적지 | 같은 출처의 번들·로컬 데모 자산과 `https://image.zeta-ai.io`. 자격증명 생략, 리다이렉트 거절 |
| 실패 처리 | 기존 이미지 적용·저장 성공 계약 유지. 분석 실패 이미지는 저장하지 않고 안내 표시 |

체험 자산·사용자 등록·저장 복원·제타 프로필이 같은 검사 경계를 사용한다. 새로운 라이브러리·실행 모델·Chrome 권한·CSP 완화는 추가하지 않았다.

## Actions 고정

공식 GitHub 저장소의 현재 major 태그가 가리키는 커밋을 API로 조회해 전체 SHA로 고정했다. 기존 major 버전과 워크플로 권한은 유지하고 버전은 주석으로 표시했다.

| 공식 Action | 유지한 버전 | 고정 SHA |
| --- | --- | --- |
| actions/checkout | v4 | `11d5960a326750d5838078e36cf38b85af677262` |
| actions/upload-pages-artifact | v3 | `56afc609e74202658d3ffba0e8f6dda462b719fa` |
| actions/configure-pages | v5 | `983d7736d9b0ae728b81ab479565c72886d7745b` |
| actions/deploy-pages | v5 | `368f82528645a54fb793d4d04e342629a3f51346` |

태그가 움직여도 이 워크플로가 실행하는 코드는 바뀌지 않는다. Action 업데이트 시에는 공식 저장소에서 새 커밋과 변경 내용을 확인해 SHA를 갱신해야 한다.

## 검증 결과

- 전체 자동 테스트 **147개 통과**, 실패·skip 0. 이미지 보안 경계 회귀 17개를 추가했다.
- 기존 디코딩 우선 패널로 되돌리면 실제 `loadPortrait` 어댑터를 검사하는 신규 회귀가 실패했다. 수정 코드를 복구했다.
- PNG·JPEG·WebP 헤더, 픽셀·한 변·바이트 한도, 잘린 입력·위장 형식·애니메이션·WebP 크기 불일치를 검사했다.
- 과대 헤더 입력은 Image 객체·객체 URL을 만들지 않음을 확인했다. 브라우저를 멈추는 실제 압축 폭탄은 디코딩하지 않았다.
- 누락·거짓 Content-Length, 정확히 10MiB인 응답, 누적 한도 초과 시 취소, 작은 청크의 누적 버퍼 확장을 검사했다.
- 응답 헤더와 본문이 각각 멈추는 모의 통신에서 마감 시간·abort·reader 취소를 확인했다. 회귀 검사는 대기 시간을 줄여 20ms를 사용하며 제품 기본값은 15초다.
- 실제 로컬 브라우저에서 준비 WebP 두 장·PNG·JPEG의 디코딩과 URL 회수 후 Canvas 표시, 등록 Blob, 과대 픽셀 파일의 디코더 진입 전 거절 **6/6**을 확인했다.
- 실행 자산 **6개 무결성 검사**, 확장 빌드·내부 경로 **50개 검사**, Pages 정적 빌드·링크 검사를 통과했다.
- 네 Action 참조가 공식 저장소에서 조회한 40자리 커밋 SHA인지 확인했다.

## 검증 범위와 한계

헤더 검사는 완전한 이미지 코덱 검증이나 브라우저 디코더의 모든 취약점 방어를 뜻하지 않는다. PNG CRC·압축 스트림의 완전한 유효성은 브라우저 디코더가 판정한다. 이 변경은 입력 크기·허용 형식·수신 시간을 제한한다.

애니메이션과 매우 긴 한 변을 가진 이미지는 이전보다 엄격하게 거절한다. 등록 이미지가 이 조건을 벗어나면 재등록 안내가 필요하다. 원래 파일·저장소를 자동 삭제하지 않는다. 프로필 CDN이 리다이렉트 URL을 제공하면 실패로 안내하며 다른 출처로 자동 추적하지 않는다.

이번 브라우저 검사는 로컬 이미지 로더를 확인한 것이며, 실제 제타 서버의 프로필 다운로드·장면·전송을 다시 검사한 것은 아니다. Pages 정적 빌드 통과와 GitHub Pages 호스팅 배포 성공도 구분한다.

## 구현·명세 근거

- [헤더 검사와 정책](https://github.com/Dae12-Han/zeta-miyeonsi/blob/b657fd04b79401a1a00af79d672517c181ee5701/src/character/image-safety.mjs) · [다운로드·디코딩 어댑터](https://github.com/Dae12-Han/zeta-miyeonsi/blob/b657fd04b79401a1a00af79d672517c181ee5701/src/character/image-loader.mjs) · [회귀 검사](https://github.com/Dae12-Han/zeta-miyeonsi/blob/b657fd04b79401a1a00af79d672517c181ee5701/src/character/image-safety.test.mjs)
- [PNG 명세](https://www.w3.org/TR/png-3/) · [WebP 컨테이너 명세](https://developers.google.com/speed/webp/docs/riff_container) · [JPEG 마커 파서 참고 구현](https://skia.googlesource.com/external/github.com/libjpeg-turbo/libjpeg-turbo/+/refs/heads/3.0.x/jdmarker.c)
- [GitHub Actions 보안 권고](https://docs.github.com/en/actions/reference/security/secure-use)
