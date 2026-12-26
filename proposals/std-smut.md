# Proposal: `std/smut` — 텍스트 파일 내용 읽기 · 쓰기 표준 모듈

- **상태**: Draft / Planned (미구현)
- **관련 이슈**: [#31 파일 읽는 기능 넣기](https://github.com/ZEUN-B174/Lustyx/issues/31)
- **참고 이슈**: [#41 chamber 모듈 숙청하기](https://github.com/ZEUN-B174/Lustyx/issues/41) — [chamber-purge.md](./chamber-purge.md)
- **대상 범위**: `std/smut` — 순수 **파일 내용 읽기 · 쓰기** 전담 (폴더 생성·목록·삭제·경로 결합 등 OS 파일시스템 관리는 의도적으로 제외)
- **권장 별칭**: `invite "std/smut" as smut`

> [!NOTE]
> 이 문서는 구현 전 설계 합의 내용을 정리한 제안서입니다.
> `docs/01~07-*.md`는 `web/build.py`로 공식 문서 사이트에 바로 배포되므로, 미구현 기능 스펙은 본 `proposals/` 디렉터리에 분리해 관리합니다.

---

## 1. 설계 원칙

1. **단일 책임 원칙**
   - `std/pillowtalk`이 JSON 직렬화·역직렬화만 담당하듯, `std/smut`는 **텍스트 파일 내용 I/O만** 전담합니다.
   - `exists`, `is_file`, `is_dir`, `mkdir`, `listdir`, `remove`, `join` 같은 파일시스템·경로 관리는 OS 영역이므로 포함하지 않습니다.
2. **파이썬 `open()`보다 간결한 이중 API (원샷 + 핸들)**
   - **일상 90%**: 파일 열기·닫기·UTF-8 보일러플레이트 없이 한 줄로 끝내는 **원샷 함수** 제공.
   - **스트리밍 · 부분 읽기 · 수동 제어**: `Smut` 파일 핸들과 자동 닫기 콜백(`indulge`) 제공.
   - 모듈 원샷 함수와 `Smut` 핸들 메서드의 **동사 이름을 통일**해 학습 비용을 줄입니다(`devour`, `pages`, `inscribe`).
3. **UTF-8 고정**
   - Windows 환경에서 기본 인코딩(`cp949`) 때문에 한글이 깨지는 문제를 원천 차단하기 위해 기본 인코딩을 UTF-8로 고정합니다.
4. **가독성 높은 영단어 모드명**
   - 1970년대 C `fopen` 약어(`"r"`, `"w"`, `"a"`, `"x"`, `"r+"`, `"w+"`, `"a+"`) 대신 읽자마자 의미가 드러나는 영단어 **5종**만 허용합니다.
5. **명확한 줄바꿈 · EOF 규칙**
   - `pages()`와 `caress` 줄 순회는 줄 끝 `\r\n` / `\n`을 자동으로 제거해 돌려줍니다.
   - `book.sip()`(한 줄 읽기)은 파일 끝(EOF)에서 빈 문자열 `""` 대신 **`dry`**를 반환해, 빈 줄(`""`)과 파일 끝(`dry`)을 명확히 구분합니다.

---

## 2. 타입 및 예외 스펙

### 2.1 내장 타입: `Smut`
- `BUILTIN_TYPE_NAMES`에 `"Smut"` 추가 예정 (전역 예약 타입명, 어떤 스코프에서도 재선언·가리기 금지 → `ChastityViolationError`).
- `taste(book) == "Smut"`, `book fits Smut` 지원.

### 2.2 전용 예외: `SmutError`
- `LustRuntimeError` 하위 클래스로 `RUNTIME_ERROR_TYPES`에 추가 예정 (`punish (SmutError as err)` 포착 가능).
- 발생 조건:
  - 파일이 존재하지 않음 (`"read"`, `"read_write"`, 원샷 `devour`/`pages`)
  - 파일이 이미 존재함 (`"create"`)
  - 권한 오류 또는 디렉터리 경로를 파일로 열려는 시도
  - 허용되지 않은 `mode` 문자열 전달(예: `"r"`, `"r+"` 등 — 허용 5종 안내 포함)
  - 이미 닫힌(`seal()`된) 핸들에서 읽기·쓰기·탐색 시도
  - 읽기 전용 핸들에 쓰기 시도 / 쓰기 전용 핸들에 읽기 시도
  - UTF-8 디코딩 오류

---

## 3. 모듈 함수 명세 (6개)

### 3.1 한 줄 원샷 함수 (4개 — 자동 열기 · 자동 닫기 · UTF-8)

| 시그니처 | 반환 | 설명 |
| :--- | :--- | :--- |
| `smut.devour(path)` | `String` | 파일 전체 텍스트를 UTF-8로 읽습니다. |
| `smut.pages(path)` | `List` | 파일의 모든 줄을 `\r\n`/`\n` 제거 후 `List[String]`으로 반환합니다. |
| `smut.inscribe(path, text)` | `Number` | UTF-8 텍스트를 덮어쓰기(파일이 없으면 생성)하고 기록한 문자 수를 반환합니다. |
| `smut.scribble(path, text)` | `Number` | UTF-8 텍스트를 파일 끝에 이어쓰기(파일이 없으면 생성)하고 기록한 문자 수를 반환합니다. |

### 3.2 핸들 열기 · 자동 닫기 함수 (2개)

| 시그니처 | 반환 | 설명 |
| :--- | :--- | :--- |
| `smut.spread(path, mode = "read")` | `Smut` | 지정 모드로 파일을 열고 `Smut` 핸들을 반환합니다. |
| `smut.indulge(path, fn, mode = "read")` | `Any` | 파일을 열어 `fn(book)`을 호출하고, 예외 여부와 무관하게 `book.seal()`한 뒤 `fn`의 반환값을 돌려줍니다. |

---

## 4. 파일 모드 명세 (5종)

C `fopen` 약어(`"r"`, `"w"`, `"a"`, `"x"`, `"r+"` 등)는 지원하지 않으며, 아래 영단어 **5종**만 허용합니다.

| 모드명 | 파이썬 대응 | 동작 |
| :--- | :--- | :--- |
| `"read"` *(기본값)* | `"r"` | 읽기 전용. 파일이 없으면 `SmutError`. |
| `"write"` | `"w"` | 쓰기 · 덮어쓰기. 없으면 생성, 있으면 내용을 비우고 새로 씀. |
| `"append"` | `"a"` | 이어쓰기. 없으면 생성, 있으면 파일 끝에 추가. |
| `"create"` | `"x"` | 새 파일 생성 전용. 이미 파일이 존재하면 `SmutError`. |
| `"read_write"` | `"r+"` | 기존 내용을 유지한 채 읽기 + 쓰기. 파일이 없으면 `SmutError`. |

- `book.mode` 속성도 위 문자열(`"read"`, `"write"`, `"append"`, `"create"`, `"read_write"`) 그대로 반환합니다.
- 잘못된 모드 전달 시 허용 목록 5종을 포함한 `SmutError`를 발생시킵니다.

---

## 5. `Smut` 핸들 명세 (속성 2 + 메서드 10 + `caress` 순회)

### 5.1 읽기 전용 속성 (2개)

| 속성 | 타입 | 설명 |
| :--- | :--- | :--- |
| `book.path` | `String` | 열 때 전달한 파일 경로 문자열 |
| `book.mode` | `String` | 현재 모드 (`"read"`, `"write"`, `"append"`, `"create"`, `"read_write"`) |

### 5.2 메서드 (10개)

| 시그니처 | 반환 | 설명 |
| :--- | :--- | :--- |
| `book.devour(n = dry)` | `String` | `dry`면 남은 전체를, 양의 정수 `n`이면 최대 `n`글자를 읽습니다. |
| `book.sip()` | `String \| Dry` | 한 줄을 읽어 `\r\n`/`\n`을 제거해 반환합니다. 파일 끝(EOF)이면 `dry`. |
| `book.pages()` | `List` | 남은 모든 줄을 `\r\n`/`\n` 제거 후 `List[String]`으로 반환합니다. |
| `book.inscribe(text)` | `Number` | 문자열을 기록하고 쓴 문자 수를 반환합니다. |
| `book.spill()` | `Dry` | 내부 쓰기 버퍼를 즉시 반영합니다(`flush`). |
| `book.bookmark()` | `Number` | 현재 스트림 위치 오프셋을 반환합니다(`tell`). |
| `book.turn_to(pos)` | `Number` | 지정한 오프셋 `pos`로 이동하고 새 위치를 반환합니다(`seek`). |
| `book.rewind()` | `Number` | 스트림 위치를 맨 앞(`0`)으로 되돌립니다. |
| `book.seal()` | `Dry` | 파일을 닫습니다. 이미 닫혀 있어도 오류 없이 안전하게 무시합니다(idempotent). |
| `book.is_sealed()` | `Bool` | 파일이 닫혔으면 `hard`, 열려 있으면 `soft`. |

### 5.3 `caress` 순회 지원
- `caress line in book { ... }` — 한 줄씩 지연 스트리밍 (`\r\n`/`\n` 제거).
- `caress idx, line in book { ... }` — 0부터 시작하는 줄 인덱스와 함께 순회.
- 닫힌 핸들을 순회하려 하면 `SmutError`.

---

## 6. 사용 예제

### 6.1 원샷 API + `std/pillowtalk` JSON 조합
```lustyx
invite "std/smut" as smut
invite "std/pillowtalk" as pt

foreplay {
    smut.inscribe("diary.txt", "첫 번째 줄\n")
    smut.scribble("diary.txt", "두 번째 줄\n")

    touch raw = smut.devour("diary.txt")
    touch lines = smut.pages("diary.txt")      // ["첫 번째 줄", "두 번째 줄"]
    moan(lines.depth(), raw.depth())

    touch cfg = pt.decipher(smut.devour("config.json"))
    moan(cfg["name"])
} aftercare
```

### 6.2 `indulge` 자동 닫기 + `caress` 스트리밍
```lustyx
invite "std/smut" as smut

foreplay {
    touch count = smut.indulge("app.log", book -> {
        touch n = 0
        caress line in book {
            probe line.holds("ERROR") {
                n harder
            }
        }
        climax n
    })
    moan(m"에러 줄 수: {count}")
} aftercare
```

### 6.3 `spread` 수동 제어 + `soothe` 정리 + `SmutError` 처리
```lustyx
invite "std/smut" as smut

foreplay {
    beg {
        touch book = smut.spread("notes.txt", "read")
        beg {
            thrust hard {
                touch ln = book.sip()
                probe ln fits Dry { safeword }
                moan(ln)
            }
        } soothe {
            book.seal()
        }
    } punish (SmutError as err) {
        whimper(m"파일 오류: {err.message}")
    }
} aftercare
```

---

## 7. 실행 환경별 경로 정책

- **로컬 CLI (`python -m lustyx` / `lustyx`)**:
  - 현재 작업 디렉터리(CWD) 기준 상대 경로 및 절대 경로 지원.
- **웹 플레이그라운드 (Pyodide WASM)**:
  - 가상 워크스페이스(`/workspace`) 기준으로 상대 경로를 해석해, 에디터 탭에 생성한 파일(예: `config.json`)을 그대로 읽고 쓸 수 있도록 연동.
  - 워크스페이스 루트 외부 탈출(`..` 등)은 차단하고 `SmutError` 발생.
  - 실행 완료 후 인스펙터/파일 탭 동기화 여부는 구현 시 결정.

---

## 8. 구현 시 5-way 동기화 체크리스트

- [ ] **`lustyx/`**:
  - `lustyx/errors.py`: `SmutError` (`RUNTIME_ERROR_TYPES`), `"Smut"` (`BUILTIN_TYPE_NAMES`)
  - `lustyx/containers.py` / `lustyx/values.py`: `LustSmut` 런타임 핸들 래퍼, `lust_type_name`, `fits`
  - `lustyx/stdlib.py`: `_build_smut_module()` 및 `build_std_modules()` 등록
  - `lustyx/interpreter.py`: `Smut` 멤버 접근 및 `caress` 순회 지원
  - `lustyx/__init__.py`: 공개 심볼 재익스포트
- [ ] **`web/`**:
  - `web/runtime/web_runner.py`: `/workspace` 기준 경로 제한 훅 연동
  - `web/builder/highlighter.py`: `_TYPES`, `_METHODS` 갱신
  - `web/src/playground/monaco-lustyx.js`: `types`, `knownMethods` 갱신
- [ ] **`lustyx-vscode/`**:
  - `lustyx-vscode/languageData.js`: `FITS_TYPES`, `ERROR_TYPES`, `METHODS_BY_TYPE.Smut`, `STDLIB['std/smut']` (한/영)
  - `lustyx-vscode/src/calls.js`: `METHOD_CALL_SPECS.Smut`, `STDLIB_CALL_SPECS['std/smut']`
  - `lustyx-vscode/syntaxes/lustyx.tmLanguage.json`: `types`, `methods` 갱신
- [ ] **문서**:
  - `docs/06-modules-and-stdlib.md`, `docs/07-errors-and-repl.md`, `docs/AGENTS-users.md` (및 `docs/en/` 영문판)
  - `README.md`, `README.en.md`, `AGENTS.md`
- [ ] **테스트**:
  - `tests/test_lustyx.py`: 원샷 4종, 모드 5종, `spread`/`indulge`, `Smut` 메서드 10종, `caress`, `SmutError` 케이스
  - `tests/test_web_runtime.py`: Pyodide `/workspace` 읽기/쓰기 및 경로 탈출 차단
  - `tests/test_js_analyzer.js`: 메타데이터 수량 및 인텔리센스/호출 시그니처 검증
  - `tests/test_project_sync.py`: 5-way 메타데이터 및 `calls.js` 패리티 검증

---

## 9. 추후 논의 항목 (Open Questions)

1. **바이너리 I/O**: 향후 이미지·바이트 파일 처리가 필요해질 경우 별도 `Bytes` 타입과 함께 확장할지 여부.
2. **OS 파일시스템 모듈 분리 (#41 연계)**: 폴더 생성·목록 조회·파일 삭제·존재 확인·경로 결합은 [chamber-purge.md](./chamber-purge.md)의 신규 OS·파일시스템 모듈 설계에서 별도로 다룹니다.
3. **인코딩 옵션**: 기본 UTF-8 고정 외에 선택적 `encoding` 인자(예: `cp949` 레거시 파일 읽기) 지원 필요 여부.
4. **웹 플레이그라운드 UI 반영**: `std/smut`로 새로 쓴 파일이 좌측 에디터 파일 탭 목록에 자동 표시되게 할지 여부.
