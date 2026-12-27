# Lustyx (`.lx`) VS Code Extension (v2.0.0)
**한국어** | [English Guide](https://zeun-b174.github.io/Lustyx/en/docs/vscode-extension.html)

Lustyx **v2.0.0** 전용 VS Code 확장 패키지입니다. 외부 의존성(`node_modules`) 없이 순수 JavaScript로 동작합니다.

## 제공 기능

- **문법 하이라이팅 & 괄호/주석 지원**: 46개 키워드, 11개 전역 내장 함수(`moan`, `whimper`, `whisper`, `swallow`, `refractory`, `taste`, `harem`, `cuffs`, `partner`, `orgy`, `swear`), 68개 전용 메서드(`List`/`Dict`/`Harem`/`String`), 동시성·`Scar` 멤버, `~/`·비트 연산자, `r"..."` Raw 문자열·`m"..."` Moan-string 보간 하이라이팅, `@gag`/`@blindfold`, 2종 주석(`//`, `/* */`)
- **원클릭 파일 실행 (exe / Python) · Run Code 통합 · 문법 검사 (`--check`)**:
  - 탐색기(`.lx` 파일 우클릭), 에디터 본문 우클릭, 탭 우클릭의 **`Lustyx ▶` 서브메뉴**에서 **기본 실행**, **exe (`lustyx`) 실행**, **Python (`python -m lustyx`) 실행**, **`--check` 문법 검사**를 깔끔하게 선택
  - 에디터 우측 상단의 VS Code 표준 실행 드롭다운(`▶ ▾`, `editor/title/run`)에 통합되어 별도 재생 버튼 중복 없이 실행하며, `swallow()` 표준 입력과 UTF-8 출력을 완벽 지원
  - **Code Runner 확장 연동**: `formulahendry.code-runner`가 설치되어 있으면 `code-runner.executorMapByFileExtension`에 `.lx` 실행기를 자동 등록해 `Run Code`(`Ctrl+Alt+N`)로도 바로 실행 가능 (`Lustyx: Code Runner에 .lx 실행기 동기화` 명령 지원)
  - 실행기 미탐지 시 파일/패키지 선택, 다른 런타임 전환, 설정 열기 안내 제공
- **스마트 자동완성 (IntelliSense)**:
  - 46개 키워드, 11개 전역 함수, `@gag`/`@blindfold`, `as` / `fits` 타입, `invite "..."` 및 `from "..." invite ...` 표준·로컬 모듈 경로 자동완성
  - 경량 타입 추론을 통한 `.` 뒤 컨텍스트별 메서드 추천 (`List`/`Dict`/`Harem`/`String`/`Scar`/`Cuffs`/`Partner`/`Orgy`, 5개 표준 모듈 `std/pleasure`·`std/afterglow`·`std/pillowtalk`·`std/smut`·`std/session`, `self`/`master`/`role` 인스턴스 및 `freeuse` 정적 멤버, 외부 `.lx` 모듈 export)
- **호버 문서 (Hover) & 진단 다국어 (`ko` / `en`)**: `lustyx.language`(기본 `"auto"`, VS Code UI 언어 자동 추종) 설정에 따라 키워드·함수·메서드·특수 메서드(`init`, `moan_as`)·표준 모듈·사용자 정의 심볼의 시그니처, 설명, 예제 및 진단을 한국어/영어로 표시
- **함수 인자 힌트 (Signature Help)**: `(` 또는 `,` 입력 시 내장 함수·전용 메서드·표준 모듈·사용자 `pose` 및 `role` 생성자(`init` / 자동 생성자) 매개변수 팝업
- **엄격한 실시간 파서 진단 & Quick Fix (전구 버튼)**:
  - `lustyx/` v2.0.0 문법과 1:1 호환되는 내장 렉서/재귀 하강 파서(`parser.js`)로 닫히지 않은 문자열/주석/괄호, 잘못된 이스케이프·숫자(선행 `0` 10진 정수 포함)·데코레이터·`punish` 예외 타입·`as` 타입, 연쇄 비교/`in`/`fits`, `foreplay` 밖 최상위 실행문, 중첩·중복 `foreplay`, 함수/`foreplay` 밖 `climax`, 루프 밖 `safeword`/`deeper`, 예약어 식별자 오용, 매개변수 중복·순서 오류 등을 실시간 감지
  - 타 언어 습관(`if`/`elif`/`else`, `for`/`while`, `def`/`function`, `let`/`var`/`const`, `class`/`extends`/`implements`, `return`/`break`/`continue`, `try`/`catch`/`except`/`finally`, `throw`/`raise`, `true`/`false`/`None`/`null`, `this`/`super`, `&&`/`||`/`!`/`===`/`!==`/`++`/`--`/`#` 주석, `console.log()`)을 즉시 잡아내고 원클릭 Lustyx 치환 Quick Fix 제공
  - 선언되지 않은 변수 대입(`x = 1` → `touch x = 1`), 미선언 식별자, 동일 스코프 중복 선언(`duplicate-declaration`), `chastity`/내장 함수/전역 예약 타입(42종) 재선언, `.append()`/`.pop()`/`.sort()`/`.split()`/`len()` 등 차단된 파이썬/JS 메서드·함수 감지 및 원클릭 치환
  - `foreplay` 뒤 `aftercare` 누락 경고 및 원클릭 추가, `climax` 뒤 도달 불가 코드(`PrematureClimaxError`), `beg`/`soothe` 탈출문 오류, 일반 `role` 상속·`obey`·`contract` 위반, 표준 모듈 미존재 멤버 검사
- **정의로 이동 (`Ctrl+클릭` / `F12`) & 아웃라인 (`Ctrl+Shift+O`)**: 파일 내 변수·함수·`role`·`contract` 및 `invite` 로컬 `.lx` 파일로 이동
- **코드 스니펫 22종, 에르헤 알릴리(마스코트) 확장 메인 아이콘, 보라색 하트 `.lx` 파일 아이콘, Alili Dark / Alili Light 전용 테마**

## 설치 / 업데이트 방법

> **참고:** 최신 VS Code는 `.vscode/extensions/` 폴더에 수동 복사만 하면 내부 `extensions.json` 인덱스에 등록되지 않아 인식이 안 되거나 VS Code 업데이트 후 자동으로 사라질 수 있습니다. 아래 정식 `.vsix` 설치 방식을 사용하세요.

### 1) 원클릭 설치 스크립트 (권장)

**로컬 저장소에서 바로 빌드·설치** (Node.js / `vsce` 불필요, Python 3 사용)

```powershell
# Windows (PowerShell)
powershell -ExecutionPolicy Bypass -File .\lustyx-vscode\install.ps1
```

```sh
# macOS / Linux
sh lustyx-vscode/install.sh
```

**GitHub Releases에서 바로 다운로드·설치** (SHA-256 검증 포함)

```powershell
# Windows (PowerShell)
irm https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/lustyx-vscode/install.ps1 | iex
```

```sh
# macOS / Linux
curl -fsSL https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/lustyx-vscode/install.sh | sh
```

- 다른 에디터 CLI(예: Cursor 등)에 설치하려면 `-Editor cursor` / `--editor cursor`를 전달하세요.
- 제거하려면 `.\lustyx-vscode\install.ps1 -Uninstall` 또는 `sh lustyx-vscode/install.sh --uninstall`을 실행하세요.

### 2) `.vsix` 패키지 직접 빌드 및 수동 설치 (Node/`vsce` 불필요)

```bash
python lustyx-vscode/build_vsix.py
code --install-extension lustyx-vscode/lustyx-lang-2.0.0.vsix --force
```

또는 VS Code 확장 패널(`Ctrl+Shift+X`) 우측 상단 `...` 메뉴 → **`Install from VSIX...`**에서 생성된 `lustyx-lang-2.0.0.vsix`를 선택하세요.

### 3) 개발 중 폴더 직접 연결

1. VS Code에서 `Ctrl+Shift+P` 실행
2. **`Developer: Install Extension from Location...`** 선택
3. `lustyx-vscode` 폴더(`package.json`이 있는 폴더)를 선택 후 창 새로고침(`Developer: Reload Window`)

## 설정

- `lustyx.language` (기본값 `"auto"`): 확장 호버·진단·실행기 메시지 언어 (`"auto"` / `"ko"` / `"en"`, `"auto"`는 VS Code UI 언어를 자동 추종)
- `lustyx.diagnostics.enable` (기본값 `true`): `.lx` 파일 실시간 정적 진단 및 Quick Fix 활성화 여부
- `lustyx.diagnostics.checkUndefined` (기본값 `true`): 선언되지 않은 식별자 및 `touch` 없는 변수 대입 검사 활성화 여부
- `lustyx.runner.mode` (기본값 `"auto"`): 상단 재생 버튼(`Lustyx: 파일 실행`) 기본 런타임 (`"auto"` / `"executable"` / `"python"`)
- `lustyx.runner.executablePath` (기본값 `""`): `lustyx` 실행 파일 경로 (비워 두면 PATH 및 Windows 설치 마법사·`install.ps1`/`install.sh` 기본 설치 경로에서 자동 탐색)
- `lustyx.runner.pythonPath` (기본값 `""`): Python 실행 파일 경로 (비워 두면 자동 탐색)
- `lustyx.runner.interpreterPath` (기본값 `""`): `lustyx` 패키지 루트(또는 `lustyx/__main__.py`) 경로 (`${workspaceFolder}` 지원, 비워 두면 파일 상위 폴더/워크스페이스에서 자동 탐색)
- `lustyx.runner.quiet` (기본값 `false`): 실행 시 `-q` (`--quiet`) 옵션을 전달해 `whisper()` 출력 숨김
- `lustyx.runner.saveBeforeRun` (기본값 `true`): 실행·검사 전 변경된 `.lx` 파일 자동 저장
- `lustyx.runner.clearTerminal` (기본값 `false`): 매 실행 전 Lustyx 통합 터미널 화면 지우기
- `lustyx.runner.extraArgs` (기본값 `[]`): 실행 시 파일 경로 앞에 추가로 전달할 CLI 인자 (예: `["-i"]`)
- `lustyx.runner.integrateCodeRunner` (기본값 `true`): Code Runner 확장이 설치된 경우 `code-runner.executorMapByFileExtension`에 `.lx` 실행기를 자동 등록할지 여부

## 라이선스

이 확장은 **MIT License** 하에 배포됩니다. 자세한 내용은 [`LICENSE`](LICENSE) 파일을 참고하세요.
