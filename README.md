# CTRL Morse

모스부호의 점과 선으로 그린 단색 제목용 서체입니다. 정사각형은 점, 굵은 막대는 선이고 가는 획은 글자의 윤곽을 잡아 줍니다. 대소문자의 모양은 각각 다르지만 같은 알파벳은 같은 신호를 냅니다. 예를 들어 `G`와 `g` 모두 선 두 번과 점 한 번으로 읽습니다.

**[최신 버전 다운로드](https://github.com/ctrl3d/ctrl-morse/releases/latest)** · [글자와 신호 읽는 법](scripts/ctrl-morse/README.md)

![CTRL Morse의 영문 대소문자 52자와 숫자 10자, 각 글자의 모스부호](preview/CTRL-Morse.png)

## 서체 사용하기

영문 대문자 A–Z, 소문자 a–z, 숫자 0–9와 공백을 지원합니다. 숫자는 모두 너비가 같고, 숫자 `0`에는 대문자 `O`와 구별할 수 있도록 가는 사선을 넣었습니다.

[릴리스 페이지](https://github.com/ctrl3d/ctrl-morse/releases/latest)에서 `ctrl-morse-kit.zip`을 받아 압축을 풉니다.

| 파일 | 용도 |
| --- | --- |
| `CTRL-Morse-Regular.ttf` | 컴퓨터에 설치해 문서나 디자인에 사용 |
| `CTRL-Morse-Regular.woff2` | 웹 페이지의 `@font-face`에 연결 |
| `index.html` | 서체를 설치하지 않고 브라우저에서 입력하고 재생 |
| `CTRL-Morse-Glyphs.svg` · `svg/` | 전체 글자표와 글자별 벡터 파일 |

## 모스부호 들어 보기

1. 압축을 푼 폴더에서 `index.html`을 엽니다. 인터넷 연결 없이 사용할 수 있습니다.
2. 상단의 큰 문구를 눌러 `SOS 2026`을 입력하고 **문구 재생**을 누릅니다. 밑줄이 이동하며 각 글자의 신호음에 맞춰 획이 표시됩니다.
3. 글자표에서 `S`를 골라 **순서 보기**로 점 세 개의 위치를 확인합니다. **소리 듣기**로 한 글자만 반복해서 들어 볼 수 있습니다. 재생 중에는 Esc로 멈춥니다.
4. 자간을 조절한 뒤 **SVG 저장**을 누르면 입력한 문구를 벡터 파일로 받을 수 있습니다.

## 소스에서 빌드하기

Node.js 24와 Python 3.11 이상을 권장합니다. 아래 명령은 저장소 최상위 폴더에서 실행합니다.

```sh
npm ci
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r scripts/ctrl-morse/requirements.txt
npm run build
```

빌드하면 글자의 점과 선, 윤곽, 글자 폭과 문자 매핑을 검사하고 `output/ctrl-morse/`에 서체와 견본을 생성합니다. 글자 도형은 [letters.mjs](scripts/ctrl-morse/letters.mjs)에서, 미리보기는 [specimen.html](scripts/ctrl-morse/specimen.html)에서 수정합니다.

- `npm test`는 빌드한 미리보기를 Chrome에서 열어 입력, 신호 재생, SVG 저장과 화면 크기별 배치를 검사합니다. Chrome이 없다면 `npx playwright install chromium`을 실행한 뒤 `PW_BROWSER=chromium npm test`를 사용합니다.
- `npm run package`는 빌드한 뒤 배포 파일 72개를 `output/ctrl-morse-kit.zip`에 담습니다. 이미 빌드한 파일만 다시 묶을 때는 `python3 scripts/ctrl-morse/package.py`를 실행합니다.
