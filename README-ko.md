# pi-img-preview

[English](README.md) · **한국어** · [日本語](README-ja.md) · [简体中文](README-zh-CN.md) · [Français](README-fr.md) · [Español](README-es.md) · [Português (Brasil)](README-pt-BR.md)

터미널 전용 그래픽 프로토콜 없이 [Pi 코딩 에이전트](https://pi.dev) 편집기 위에서 로컬 이미지를 미리 봅니다. 초안에 적은 이미지 경로를 한 줄의 레이블 목록으로 표시합니다. **F8**을 누르거나 Pi의 전체 화면 모드에서 레이블을 클릭하면 미리 보기가 열립니다.

**상태:** 0.1.1은 npm에 게시되었습니다. macOS와 Linux를 지원하며 Node.js 22.19 이상이 필요합니다. Pi 1.5.2를 기준으로 개발했습니다. Windows의 기본 경로 표기는 지원하지 않습니다.

## 설치

```sh
pi install npm:pi-img-preview
```

제거하려면 `pi remove npm:pi-img-preview`를 실행하세요.

### 소스에서 실행

소스 저장소를 가져온 뒤 해당 디렉터리에서 실행하세요.

```sh
npm ci --ignore-scripts
npm run build
pi -e ./dist/index.js
```

`-e`는 이번 실행에서만 확장을 불러옵니다. 소스에서 빌드한 확장을 계속 사용하려면 빌드 후 `pi install /absolute/path/to/checkout`을 실행하세요. 제거하려면 `pi remove /absolute/path/to/checkout`을 실행하세요. 다시 빌드하거나 업데이트한 뒤에는 Pi를 재시작하세요. 테스트한 Pi 버전에서는 `/reload`를 실행해도 기존 모듈이 메모리에 남을 수 있습니다.

## 사용법

1. Pi에서 **Ctrl+V**로 이미지를 붙여넣거나, 로컬 이미지 파일을 터미널에 끌어다 놓거나, 경로를 직접 입력합니다.
2. **F8**을 눌러 첫 이미지를 미리 봅니다. 다시 누르면 다음 이미지로 넘어가고, 마지막 이미지에서 한 번 더 누르면 미리 보기가 닫힙니다. 미디어 키가 있는 키보드에서는 **Fn+F8**이 필요할 수 있습니다.
3. 전체 화면 모드(`pi --tui-mode fullscreen`)에서는 레이블을 클릭해 미리 보기를 열고 닫을 수 있습니다. 보이지 않는 레이블이 더 있으면 줄 끝의 `←` 또는 `→`를 클릭해 넘기세요. 일반 모드에서는 **F8**을 사용하세요.

이미지 영역을 생략한 조작부 예시입니다.

```text
[expanded image]
▾ landscape.png  ▸ portrait.png  ▸ with spaces.png  ▸ tiny.png
```

레이블은 초안에 나온 순서대로 한 줄에 표시됩니다. 한 줄에 다 들어가지 않으면 페이지를 넘겨 볼 수 있습니다. 미리 보기는 한 번에 하나만 열립니다.

```text
[expanded image]
← ▸ portrait.png  ▾ with spaces.png  →
```

최대 네 개의 이미지에 레이블이 표시됩니다. **F8**로 미리 보기를 열면 필요할 때 해당 레이블이 있는 페이지로 이동합니다. 미리 보기는 터미널 폭에 맞춰 표시되며 편집기와 하단 정보 영역에 필요한 공간은 남겨 둡니다. 경로를 지우거나 초안을 제출하면 해당 미리 보기가 사라집니다. 이 확장은 **초안이나 제출 내용을 수정하지 않습니다.** 클립보드를 읽거나 모델 요청에 이미지를 첨부하지도 않습니다.

### 경로 예시

```text
./screenshot.png
@./photo.jpg
"/Users/me/Pictures/photo with spaces.png"
/Users/me/Pictures/photo\ with\ spaces.png
~/Pictures/animation.gif
file:///Users/me/Pictures/photo%20one.webp
Compare ./overview.png, then ./detail.png.
![overview](./overview.png)
--image=./photo.jpg
'./overview.png''./detail.png'
```

상대 경로는 세션의 작업 디렉터리를 기준으로 해석합니다. 문장 안에 공백이 포함된 경로를 쓰려면 경로 전체를 따옴표로 감싸거나 각 공백 앞에 `\`를 붙이세요. Finder에서 가져온 절대 경로는 한 줄에 단독으로 쓰면 따옴표 없이도 인식합니다. 확장은 셸 명령을 실행하거나 변수와 글롭을 확장하지 않습니다. 이미지 파일명이 문장부호로 끝나면 해당 경로를 먼저 확인하고, 파일이 없을 때만 끝의 문장부호를 뺀 경로를 시도합니다.

Finder에서 파일을 끌어다 놓을 때 경로에 `comappleCloudDocs`가 들어가는 경우, `com~apple~CloudDocs` 아래에 있는 파일을 대신 열 수 있습니다. 이 경로 보정은 미리 보기에만 적용됩니다. 제출한 뒤 Pi가 그 파일을 읽어야 한다면 초안의 경로를 직접 고치세요. 원격 URL은 가져오지 않으며, SSH로 작업할 때는 Pi를 실행하는 컴퓨터에 해당 경로가 있어야 합니다.

### 미리 보기가 나오지 않을 때

이미지 디코딩이 끝날 때까지 잠시 기다리세요. 남길 초안이 있다면 따로 저장한 뒤 빈 편집기에서 `/img-preview-status`를 실행하세요. 확장이 켜져 있는지, 목록에 오른 이미지 수, 마지막 디코딩 결과와 대체 경로 사용 여부를 확인할 수 있습니다. 로컬 경로나 파일명은 출력하지 않습니다.

파일 내용으로 이미지 형식을 판별합니다. PNG, JPEG(EXIF 방향 정보 자동 반영), 정적 WebP, GIF의 첫 프레임을 지원합니다. SVG, HEIC, 애니메이션 WebP 등 지원하지 않는 파일이나 읽을 수 없는 파일은 건너뜁니다.

## 렌더링 방식

미리 보기는 색상을 입힌 텍스트입니다. 위쪽 절반을 채우는 `▀` 문자 하나에 픽셀 두 개를 담습니다. 전경색은 위쪽 픽셀, 배경색은 아래쪽 픽셀을 표시합니다. 색상 쌍이 바뀔 때 SGR 이스케이프 시퀀스로 두 색을 설정합니다. 90×50픽셀 미리 보기는 90열과 25행을 차지합니다. SGR 색상을 지원하는 터미널과 `▀`(U+2580)를 표시할 수 있는 글꼴, 충분한 공간이 필요합니다.

| 색상 모드 | 미리 보기 |
| --- | --- |
| 24비트 색상 (`COLORTERM=truecolor`, iTerm2, Kitty, WezTerm, Ghostty, VS Code, Windows Terminal 또는 `PI_TRUE_COLOR=1`) | 원본에 가까운 색상 |
| 256색 (Apple Terminal, 트루컬러 설정이 감지되지 않는 `screen`/`tmux`, 인식할 수 없는 터미널 또는 `PI_TRUE_COLOR=0`) | xterm 팔레트로 변환하므로 그라데이션에 색상 경계가 나타날 수 있음 |
| 색상 없음 (`NO_COLOR` 또는 `TERM=dumb`) | 미리 보기 꺼짐 |

## 색상과 투명도

| 환경 변수 | 기본값 | 값 |
| --- | --- | --- |
| `PI_IMG_PREVIEW_COLOR` | `auto` | `auto`, `truecolor`, `256` |
| `PI_IMG_PREVIEW_BACKGROUND` | `#1e1e1e` | `#RRGGBB` |

자동 감지가 맞지 않으면 `PI_IMG_PREVIEW_COLOR=truecolor` 또는 `PI_IMG_PREVIEW_COLOR=256`으로 지정하세요. 두 값 모두 Pi의 `PI_TRUE_COLOR` 설정보다 우선합니다. 투명한 이미지의 배경이 어색하면 터미널 배경색과 맞추세요. 흰색 배경이라면 `PI_IMG_PREVIEW_BACKGROUND='#ffffff'`를 사용하세요. `NO_COLOR`를 설정하거나 `TERM=dumb`으로 실행하면 색상 모드와 관계없이 미리 보기가 꺼집니다.

## 제한과 개발

- 대화형 TUI에서만 동작합니다. 초안은 300 ms마다 확인하며 디코딩 시간이 추가로 걸립니다. 클립보드를 주기적으로 확인하거나 파일 변경을 감시하지 않습니다. 출력, JSON, RPC 모드에서는 초안을 주기적으로 확인하지 않습니다.
- 최대 10 MiB이면서 1,600만 픽셀 이하인 일반 파일을 지원합니다. 세션당 Photon WASM 워커를 한 번에 하나만 실행하며, 디코딩 제한 시간은 5초입니다. 파일은 읽기 전용으로 열고, 처리 중 변경된 파일은 미리 보기에 표시하지 않습니다. 이 제한은 안전장치이며 보안 샌드박스는 아닙니다.
- 디코딩된 이미지 8개와 디코딩 실패 결과 최대 32개를 경로와 파일 메타데이터를 기준으로 별도 캐시에 저장합니다. 탐색은 후보 경로 32개로, 초안 길이는 UTF-16 코드 단위 65,536개로 제한됩니다.

```sh
npm run check
npm test
npm run demo
npm pack --dry-run --ignore-scripts
```

`npm run demo`는 `.demo/`에 테스트용 이미지를 만들고 같은 렌더러로 위젯을 출력합니다. Pi 세션을 실행하지는 않습니다. 소스 저장소에서 [검증 가이드](https://github.com/stellarsailor/pi-img-preview/blob/main/docs/verification.md)와 [터미널 수동 테스트 목록](https://github.com/stellarsailor/pi-img-preview/blob/main/docs/manual-testing.md)을 확인할 수 있습니다.

[MIT](LICENSE). 이미지 디코딩에는 Apache-2.0 라이선스인 [Photon](https://github.com/silvia-odwyer/photon)을 사용합니다. 레이블 배치는 Pi의 TUI 폭 계산 도구를 사용합니다.
