# 07. 예외(흉터) 사전 & CLI / REPL

이 문서는 Lustyx v1.4.0의 27종 예외(흉터 `Scar`) 클래스 계층, 경고(`NoAftercareWarning`), 그리고 CLI 및 대화형 REPL 사용법을 정리합니다.

---

## 1. 예외 클래스 계층 및 경고

```text
Exception
└── LustError
    ├── LustSyntaxError
    └── LustRuntimeError              <-- 이하 25종은 RUNTIME_ERROR_TYPES (punish 포착 가능)
        ├── LustNameError
        ├── LustTypeError
        │   └── TabooKeyError
        ├── TooDeepError
        ├── OverstimulatedError
        ├── RangeLimitError
        ├── DryCollectionError
        │   └── DryPullOutError
        ├── HardLimitError
        ├── ChastityViolationError
        │   └── CollarViolationError
        ├── PrematureClimaxError
        ├── IgnoredSafewordError
        ├── TangledBondageError
        ├── SpankError
        ├── BoundaryViolationError
        ├── ContractBreachError
        ├── DisobedienceError
        ├── ModuleInviteError
        │   └── CircularInviteError
        ├── BlindfoldedError
        ├── PillowtalkError
        ├── SmutError
        └── SwearError

BaseException
└── LustExit                          <-- session.retreat(code) 및 foreplay climax 1..255 전용 (punish로 포착 불가)
```

### 예외별 발생 조건 전체 사전

| 예외 이름 | 부모 | 주요 발생 조건 |
| --- | --- | --- |
| `LustSyntaxError` | `LustError` | 렉싱·파싱 문법 오류(잘못된 토큰, 선행 `0` 10진 정수, 연쇄 비교/`in`/`fits`, 잘못된 `punish` 예외 타입, 닫히지 않은 블록/문자열, `foreplay` 밖 최상위 실행문, 중첩·중복 `foreplay`, `soothe` 내 탈출문 등). 실행 전 발생 |
| `LustRuntimeError` | `LustError` | 일반 런타임 오류(직접 실행 시 `foreplay` 누락, 0 나눗셈, 음수 제곱근, 미선언 `role` 필드 대입, 허용되지 않은 메서드 호출 등) |
| `LustNameError` | `LustRuntimeError` | 정의되지 않은 변수/함수/모듈 멤버/상위 메서드(`master.missing`) 참조 |
| `LustTypeError` | `LustRuntimeError` | 연산자/내장 함수/메서드/`fits`/`as`(`roleplay_as`)/인자 개수·키워드 불일치 등 타입·호출 규약 오류 |
| `TabooKeyError` | `LustTypeError` | `Dict` 키나 `Harem` 원소에 `String`/`Number`/`Bool`/`dry` 외의 값 또는 `NaN` 사용, `collar(NaN)` 열쇠 지정 |
| `TooDeepError` | `LustRuntimeError` | `List`/`String` 인덱싱 또는 `List.pull_out(idx)`가 범위를 벗어남 |
| `OverstimulatedError` | `LustRuntimeError` | 함수/메서드 호출 깊이(`max_depth`, 기본 150) 초과 또는 표현식·비교 중첩 깊이 한도 초과 |
| `RangeLimitError` | `LustRuntimeError` | 범위 표현식 리스트 크기가 `max_range`(기본 100,000) 초과 |
| `DryCollectionError` | `LustRuntimeError` | 빈 리스트에 `pleasure.bottom()`, `pleasure.peak()`, `pleasure.pick()` 호출 |
| `DryPullOutError` | `DryCollectionError` | 빈 리스트에 `list.pull_out()` 호출 |
| `HardLimitError` | `LustRuntimeError` | `Dict`에 없는 키를 `d[k]`/`d.unfasten(k)`로 접근하거나 `Harem`에 없는 요소를 `banish()`하려 함 |
| `ChastityViolationError` | `LustRuntimeError` | `chastity` 상수 재선언/재대입, 전역 예약 타입·예외명(42종) 재선언/가리기 시도 |
| `CollarViolationError` | `ChastityViolationError` | `collar()`로 잠긴 컬렉션 변이, 영구 잠금 해제 시도, 틀린 열쇠로 `uncollar()`, 이미 잠긴 대상 재잠금 |
| `PrematureClimaxError` | `LustRuntimeError` | 같은 블록 내 `climax` 뒤쪽에 도달 불가능한 후속 문장이 존재할 때 실행 시 발생 |
| `IgnoredSafewordError` | `LustRuntimeError` | `thrust` / `caress` 반복 횟수 또는 `smut.skim()` 줄 수가 `max_thrust`(기본 100,000) 초과 |
| `TangledBondageError` | `LustRuntimeError` | `cuffs` 셀프 데드락·타임아웃·비소유자 해제, `partner`/`orgy`의 `finish()` 타임아웃 또는 자기 대기 |
| `SpankError` | `LustRuntimeError` | `spank expr`로 명시적 사용자 예외 발생 |
| `BoundaryViolationError` | `LustRuntimeError` | `intimate`/`locked` `role` 멤버 또는 모듈 `locked` 멤버 무단 접근 |
| `ContractBreachError` | `LustRuntimeError` | `role`이 `submits_to`로 지정한 `contract` 메서드 미구현, 비-`exposed`, 또는 매개변수 수 비호환 |
| `DisobedienceError` | `LustRuntimeError` | 존재하지 않거나 `locked`인 메서드에 `obey` 지정, 정적/인스턴스 메서드 이름 충돌 |
| `ModuleInviteError` | `LustRuntimeError` | 모듈 파일 미발견, 경로 비어 있음, 문법 오류 포함 모듈, 미존재 멤버 `from ... invite` |
| `CircularInviteError` | `ModuleInviteError` | 모듈 간 순환 `invite` 감지 |
| `BlindfoldedError` | `LustRuntimeError` | `@blindfold` 함수/메서드에서 탈출한 런타임 예외의 위치·원인·스택을 은폐한 래퍼 |
| `PillowtalkError` | `LustRuntimeError` | `std/pillowtalk`의 `murmur()` / `decipher()` JSON 직렬화·파싱 실패 |
| `SmutError` | `LustRuntimeError` | `std/smut`의 파일 읽기/쓰기/삭제 실패, 빈 경로·NUL 바이트, 10MB 크기 상한 초과, UTF-8 디코딩 오류, 웹 `/workspace` 탈출 |
| `SwearError` | `LustRuntimeError` | `swear(cond, msg)` 단언 조건이 Falsy일 때 발생 |

### 경고 (Warning)
- **`NoAftercareWarning`**: `foreplay { ... }` 블록 끝에 `aftercare`를 생략하면 실행 완료 시 표준 에러(`stderr`)로 `[WARNING] NoAftercareWarning`이 출력됩니다. 실행을 중단하지는 않습니다.

---

## 2. CLI 실행 옵션 (`python -m lustyx` / `lustyx`)

전역 설치가 되어 있다면 `lustyx`로, 저장소 로컬에서는 `python -m lustyx`로 실행할 수 있습니다.

| 옵션 | 설명 |
| --- | --- |
| `(인자 없음)` / `--repl` | 대화형 REPL 시작 |
| `<file> [args...]` | `.lx` 파일 실행 (`file`이 `-`면 표준 입력 실행). 뒤따르는 인자는 `session.args()`로 전달 |
| `-i` / `--inspect` | 파일 실행 후 전역 상태를 유지한 채 REPL로 진입 |
| `--check` | 실행하지 않고 렉싱·파싱만 수행해 문법 오류 검증 (정상 종료 코드 `0`, 오류 `1`) |
| `-q` / `--quiet` | `whisper()` 디버그 출력 비활성화 |
| `--lang ko\|en` | 오류·경고·CLI·REPL 메시지 언어 지정 (`LUSTYX_LANG` 환경변수보다 우선) |
| `--max-thrust N` | `thrust`/`caress` 루프 최대 반복 횟수 (`0`은 무제한, 기본 `100,000`) |
| `--max-depth N` | 최대 호출 깊이 (`1~500`, 기본 `150`) |
| `--max-range N` | 범위 리스트 최대 원소 수 (`0`은 무제한, 기본 `100,000`) |
| `--no-limits` | `max_thrust=0`, `max_range=0`, `max_depth=500`으로 실행 상한 완화 |
| `-V` / `--version` | 버전 문자열(`Lustyx 1.4.0`) 출력 후 종료 |
| `-h` / `--help` | 도움말 출력 후 종료 |

```bash
# 예시
python -m lustyx --check hello.lx
python -m lustyx -q --no-limits heavy.lx
```

---

## 3. 대화형 REPL 사용법

파일 경로를 주지 않고 실행하면 대화형 REPL(`lx> `)이 시작됩니다. REPL에서는 실험 편의를 위해 `foreplay` 없이도 최상위 문장·표현식을 바로 실행할 수 있습니다.

- **표현식 자동 출력**: CLI REPL과 웹 플레이그라운드 REPL 모두 단일 표현식을 입력했을 때 결과가 `dry`가 아니면 `=> 값 (타입)` 형식으로 자동 출력합니다 (`moan(...)` 등 `dry`를 반환하는 호출은 중복 출력하지 않습니다).
- **자동 멀티라인 입력**: 괄호(`{}` `()` `[]`), 문자열(`"..."`, `r"..."`, `m"..."`), 블록 주석(`/* ... */`)이 닫히지 않은 상태에서 엔터를 누르면 자동으로 `... ` 프롬프트로 이어집니다. CLI에서 멀티라인 입력 중 `Ctrl+C`를 누르면 현재 입력 버퍼만 취소됩니다.
- **내장 REPL 명령 (CLI · 웹 공통)**:
  - `help` 또는 `.help`: v1.4.0 문법 요약 도움말 표시
  - `reset` 또는 `.reset`: 현재 REPL 세션의 변수·함수 상태 초기화
  - `exit` 또는 `quit`: CLI에서는 REPL 종료(`Ctrl+C` / `Ctrl+D` 지원), 웹에서는 애프터케어 안내 후 세션 초기화 (`session.retreat(code)` / `foreplay { climax n }` 종료 시에도 웹은 세션을 초기화)
- **REPL 재선언**: 대화형 REPL 최상위 스코프에서는 실험 편의를 위해 비-상수(`touch`, `pose` 등) 재선언이 허용되지만, 기존 `touch` 변수를 `chastity`로 승격 재선언하거나 내부 블록/함수에서 중복 선언하는 것은 금지됩니다.
- **인스펙트 모드 (`-i`)**: 스크립트에서 발생한 `LustError`나 종료 후 변수·함수 상태를 그대로 유지한 채 `lx>` 프롬프트로 진입해 디버깅할 수 있습니다.
