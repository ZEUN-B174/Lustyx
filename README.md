# Lustyx (`.lx`) v0.1.2

**한국어** | [English](README.en.md)

공식 홈페이지: https://zeun-b174.github.io/Lustyx/

컴퓨터공학의 핵심 개념(렉시컬 스코프, 클로저, 데코레이터, OOP·상속·규약·접근 제어, 동시성 뮤텍스·워커·스레드 풀, 구조화 예외·스택 트레이스, 수학/날짜/JSON/파일 I/O/런타임 표준 모듈)을 **Lustyx** 어휘와 세계관으로 구현한 순수 Python 재귀 하강(Recursive-Descent) 인터프리터입니다. 왜 이딴걸 만들었는지 궁금하시다면 아니 원래는 걍 심심풀이로 만들려던거였는데 llm이랑 신나서 대화하다가 이지경까지 옴;

> **안내:** Lustyx는 성인 유머·패러디 콘셉트의 키워드와 용어를 차용한 순수 교육·실험용 프로그래밍 언어 프로젝트이며, 실제 성인 미디어(NSFW 콘텐츠)나 비동의적 행위와는 무관합니다. 여러분은 **이런걸로 컨셉질 하지 마세요** 아니 할거면 **이렇게 방대하게 만들지만 마셈** 토큰이랑 정신력만 녹음

- **무의존성 패키지 아키텍처**: Python 표준 라이브러리만 사용하며 외부 패키지 설치가 필요 없습니다(`lustyx/` 패키지).
- **완전한 몰입(Full-Immersion)**: 파이썬 내장 메서드의 누수를 차단하고 리스트·딕셔너리·하렘(`Harem`)·문자열 전용 메서드 68개와 커스텀 예외 계층 27종(`LustRuntimeError` 계열 25종)을 제공합니다.
- **실용적인 실행 환경**: `.lx` 스크립트 실행(CLI 인자·종료 코드·실행 상한 조절), 호출 스택 트레이스, 중괄호 자동 균형을 지원하는 대화형 REPL, 5개 내장 표준 모듈(`std/pleasure`, `std/afterglow`, `std/pillowtalk`, `std/smut`, `std/session`), 웹(Pyodide) 지연 동시성 폴백을 제공합니다.

---

## 빠른 시작 (Quick Start)

### 방법 1) 전역 CLI 설치 (Python 불필요 — GitHub Releases)

Windows(x64), Linux(x64 / ARM64), macOS(Apple Silicon / Intel) 단일 실행 파일을 SHA-256 검증 후 전역 설치합니다. 설치 후 어느 폴더에서나 `lustyx` 명령으로 실행할 수 있습니다.

> **Windows 설치 마법사 (GUI, 비개발자 권장):** 터미널 없이 설치하려면 [GitHub Releases](https://github.com/ZEUN-B174/Lustyx/releases/latest)에서 `lustyx-setup-windows-x64.exe`를 내려받아 실행하세요. 관리자 권한 없이 사용자 범위로 설치되며 PATH 자동 등록, `.lx` 전용 보라색 하트 파일 아이콘(`lustyx-file.ico`)·더블클릭 실행 연결, 시작 메뉴(REPL·문서), 기존 `install.ps1` 설치본 자동 정리 및 Windows 앱 제거를 지원합니다.
>
> **Linux 설치 마법사 (`.run`):** [GitHub Releases](https://github.com/ZEUN-B174/Lustyx/releases/latest)에서 `lustyx-setup-linux-x64.run`(또는 `lustyx-setup-linux-arm64.run`)을 받아 `chmod +x lustyx-setup-linux-x64.run && ./lustyx-setup-linux-x64.run`으로 실행하세요. `zenity`/`kdialog` GUI → `whiptail`/`dialog` TUI → CLI 자동 폴백을 지원하며, 기본 사용자 범위(`~/.local`) 또는 `sudo` 실행 시 전역(`/opt/lustyx`) 설치, `.lx` MIME/아이콘 연결, 앱 메뉴, `PATH`/`LUSTYX_LANG` 설정 및 `uninstall.sh` 제거를 제공합니다.

```powershell
# Windows (PowerShell)
irm https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.ps1 | iex
```

```sh
# macOS / Linux
curl -fsSL https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.sh | sh
```

```bash
# 전역 설치 후 실행 예시
lustyx                      # 대화형 REPL 실행 (또는 lustyx --repl)
lustyx hello.lx             # .lx 스크립트 실행
lustyx app.lx arg1 arg2     # 스크립트에 CLI 인자(session.args()) 전달
lustyx --no-limits heavy.lx # thrust/range 무제한(0), 호출 깊이 500으로 완화
lustyx -                    # 표준 입력(stdin)에서 .lx 프로그램 실행
lustyx -q hello_world.lx    # whisper() 디버그 로그 끄기 (--quiet)
lustyx --check demo.lx      # 실행 없이 문법(렉싱·파싱)만 검사
```

```powershell
# 전역 제거 (Windows PowerShell)
$env:LUSTYX_UNINSTALL="1"; irm https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.ps1 | iex
```

```sh
# 전역 제거 (macOS / Linux)
curl -fsSL https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.sh | LUSTYX_UNINSTALL=1 sh
```

> 로컬에 스크립트가 있다면 `.\install.ps1 -Uninstall`(Windows) 또는 `sh install.sh --uninstall`(macOS / Linux)로도 제거할 수 있습니다.

### 방법 2) 로컬 Python 저장소에서 직접 실행

```bash
git clone https://github.com/ZEUN-B174/Lustyx.git
cd Lustyx
python -m lustyx                           # 대화형 REPL 실행
python -m lustyx hello.lx                  # .lx 스크립트 실행
python -m lustyx -                         # 표준 입력(stdin)에서 코드 실행
python -m lustyx --check demo.lx           # 문법 검사 전용
python -m lustyx -i hello.lx               # 실행 후 상태 유지한 채 REPL 진입
```

---

## 한눈에 보는 Lustyx v0.1.2 맛보기

```lustyx
foreplay {
    invite "std/pleasure" as p
    chastity TITLE = "Lustyx"

    contract Greeter {
        exposed pose greet(target)
    }

    dom role Host binds Greeter {
        exposed touch name
        locked touch secret_count = 0

        exposed pose greet(target) {
            self.secret_count harder
            climax m"[{TITLE}] {self.name} -> {target} (#{self.secret_count})"
        }
    }

    touch host = Host("Aria")
    touch guests = ["Luna", "Sera"]
    caress idx, guest in guests {
        moan(m"{idx + 1}. {host.greet(guest)}")
    }

    touch tags = harem(["vip", "alili", "vip"])
    moan("고유 태그 수:", tags.depth())
    moan("원주율:", p.smooth(p.PI, 4))
} aftercare
```

---

## 핵심 문법 치트시트

| 영역 | Lustyx 문법 | 비고 |
| --- | --- | --- |
| 블록 구조 | `foreplay { ... } aftercare` | 파일 최상위 유일한 메인 진입점(`climax [0..255]` 종료 코드 반환, `aftercare` 생략 시 `NoAftercareWarning`) |
| 변수 / 상수 | `touch x = 1`, `chastity PI = 3.14` | `chastity`는 초기화 필수(재대입 시 `ChastityViolationError`), 동일 스코프 중복 선언 금지(REPL 최상위 비-상수 제외) |
| 기본 타입 | `Number`, `String`, `Bool`(`hard`/`soft`), `Dry`(`dry`) | Falsy: `dry`, `soft`, `0`, `0.0`, `""`, `[]`, `{}`, 빈 `harem()` |
| 문자열 | `"일반"`, `r"raw\n"`, `m"보간 {x}"` | `m"..."` 안 리터럴 중괄호는 `{{` / `}}` |
| 컬렉션 | `[1, 2]`, `{"a": 1}`, `harem([1, 2])` | `hard`와 `1`은 다른 키/요소로 구분 |
| 연산자 | `and`, `or`, `not`, `in`, `not in`, `fits`, `~/`, `**`, `? :` | 정수 나눗셈은 `~/`, 형변환은 `Number(x)`·`String(x)`·`Bool(x)`·`List(x)`·`Harem(x)` 타입 호출 |
| 증감 / 대입 | `x += 2`, `x harder`, `x gentler` | `harder`/`gentler`는 같은 줄 필수 |
| 조건문 | `probe cond { ... } deny probe cond2 { ... } deny { ... }` | `if / elif / else` 대응 |
| 값 분기 | `fantasy x { scene 1, 2 { ... } deny { ... } }` | 자동 탈출, 다중 값 쉼표 나열 가능 |
| 반복문 | `thrust cond { ... }`, `caress a, b in iter { ... }` | 제어: `deeper`(continue), `safeword`(break) |
| 범위 | `edging 5`, `0 edging 5`, `1 till 5 pace 2` | `edging`: 끝 제외, `till`: 끝 포함, 시작 생략 시 `0` |
| 함수 / 람다 | `pose f(a, b = 1) { climax a + b }`, `x -> x * 2`, `(a, b) -> a + b` | 키워드 인자 지원, 기본 반환 `dry`, `() -> {}`는 빈 블록 |
| 데코레이터 | `@gag`, `@blindfold` | `pose` 및 `role` 메서드 전용 |
| 예외 처리 | `beg { ... } punish (HardLimitError as err) { ... } soothe { ... }` | 발생 `spank "메시지"`, 재발생 단독 `spank` |
| OOP | `dom role`, `role ... sub ... binds ...`, `contract` | `exposed`, `intimate`, `locked`, `obey`, `freeuse`, `master` |
| 동시성 | `cuffs()`, `partner(...)`, `orgy(...)` | 웹(Pyodide)에서는 `finish()` 시 지연 실행 |
| 모듈 | `invite "std/pleasure" as p`, `from "std/session" invite args` | 비공개 최상위 선언 `locked` |

---

## 상세 문서 목차

| 문서 | 다루는 내용 |
| --- | --- |
| [01. 기초 문법 & 용어](docs/01-basics.md) | 용어 대조표(Glossary), 전희·애프터케어(`foreplay`/`aftercare`), 변수·상수, 리터럴(`r""`/`m""`), 연산자, `fits`/롤플레이(`as`), 입출력 |
| [02. 제어문 · 함수 · 예외](docs/02-control-and-functions.md) | `probe`, `fantasy`, `thrust`, `caress`, 범위(`edging`/`till`), 포지션(`pose`), 원나잇(`->`), 재갈·안대(`@gag`/`@blindfold`), `beg`/`punish`/`soothe`/`spank` |
| [03. 자료구조 & 문자열](docs/03-data-structures-and-strings.md) | `List`·`Dict`·하렘(`Harem`)·`String` 기본 조작(인덱싱/대입/순회), 전용 메서드 68종, 칼라(`collar`) 잠금 |
| [04. 객체지향 (Role · Contract)](docs/04-oop.md) | 주인·하인 역할(`dom role`/`role`/`sub`), 자동 생성자 vs `init`, `voice`, 접근 제어, `freeuse`, `obey`, `master`, `contract` |
| [05. 동시성 & 안전장치](docs/05-concurrency-and-safety.md) | 수갑(`cuffs`), 파트너(`partner`), 오지(`orgy`), Pyodide 지연 실행 폴백, 실행 상한 및 `session.safewords()` |
| [06. 모듈 & 표준 라이브러리](docs/06-modules-and-stdlib.md) | `invite`, `from ... invite`, `locked` 비공개, `std/pleasure`, `std/afterglow`, `std/pillowtalk`, `std/smut`, `std/session` |
| [07. 예외 사전 & CLI / REPL](docs/07-errors-and-repl.md) | 27종 예외(흉터 `Scar`) 계층, `LustExit`, `NoAftercareWarning`, CLI 옵션 및 REPL 가이드 |
| [AI 에이전트 가이드 (사용자용)](docs/AGENTS-users.md) | 전역 CLI(`lustyx`) 기반 `.lx` 스크립트 작성용 AI 규칙서 |
| [AI 에이전트 가이드 (저장소용)](AGENTS.md) | 인터프리터 개발 및 저장소 유지보수용 AI 규칙서 |
| [공식 마스코트 (에르헤 알릴리)](docs/mascot.md) | Lustyx 공식 마스코트 에르헤 알릴리(Erxe Alili) 프로필, 외형 특징 및 2차 창작 가이드라인 |
| [VS Code 확장 안내](lustyx-vscode/README.md) | `.vsix` 원클릭 설치, 문법 강조, 스니펫, Alili Dark / Light 테마, 마스코트 확장 아이콘 및 보라색 하트 `.lx` 파일 아이콘 안내 |

---

## 라이선스

- **소스 코드 및 문서 텍스트:** [MIT License](LICENSE) (`Copyright (c) 2026 ZEUN (ZEUN-B174)`)
- **마스코트·로고·이미지 에셋:** 공식 마스코트 에르헤 알릴리(Erxe Alili) 관련 이미지(`logo.png`, `assets/erxe-alili-profile.png`, `assets/lustyx.ico`, `lustyx-vscode/icons/lustyx-icon.png`) 및 OG 이미지는 코드 MIT와 구분하여 권리를 보유하되(All Rights Reserved), [2차 창작 가이드라인](docs/mascot.md)에 따라 팬아트·2차 창작·소규모 동인 활동을 폭넓게 허용합니다(혐오·차별·악의적 훼손 및 공식 원본 에셋 무단 재판매 금지 · 팬아트 태그 권장 `#ErxeFanart`).
- **외부 라이브러리 및 배포 빌드 도구:** 웹 플레이그라운드는 CDN으로 **Pyodide** (MPL-2.0)와 **Monaco Editor** (MIT)를 로드하며, 독립 실행 파일·Windows 설치 마법사 빌드에는 **Nuitka** (AGPLv3 + Runtime Library Exception)와 **Inno Setup**이 사용됩니다. 자세한 고지 사항은 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)를 참고하세요.
