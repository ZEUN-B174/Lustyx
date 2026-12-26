# Proposal: `std/smut` — 경량 텍스트 파일 I/O 표준 모듈

- **상태**: Implemented (구현 완료 — 웹 플레이그라운드는 A안: `fs_root` 샌드박스 연동, 에디터 탭 미동기화)
- **관련 이슈**: [#31 파일 읽는 기능 넣기](https://github.com/ZEUN-B174/Lustyx/issues/31)
- **연계 제안서**: [chamber-purge.md](./chamber-purge.md) ([#41 chamber 모듈 숙청하기](https://github.com/ZEUN-B174/Lustyx/issues/41))
- **대상 범위**: `std/smut` — UTF-8 텍스트 파일 읽기·쓰기 + 기본 파일 보조 유틸(9개) 전담 (디렉터리 · 경로 유틸 제외)
- **권장 별칭**: `invite "std/smut" as smut`

> [!NOTE]
> 이 문서는 구현 전 설계 합의 내용을 정리한 제안서입니다.
> `docs/01~07-*.md`는 `web/build.py`로 공식 문서 사이트에 바로 배포되므로, 미구현 기능 스펙은 본 `proposals/` 디렉터리에 분리해 관리합니다.

---

## 1. 설계 원칙

1. **텍스트 파일 I/O에만 집중 (`std/pillowtalk` 스타일 초경량 구성)**
   - 모듈 이름(`smut`)과 책임이 100% 맞닿도록 **텍스트 I/O 6개 + 기본 파일 보조 3개(총 9개)**만 제공합니다.
   - 디렉터리 생성·목록 조회(`mkdir`, `ls` 등) 및 경로 유틸(`join_path`, `parent`, `ext` 등)은 의도적으로 제외합니다. 추후 실제 수요가 커지면 별도 모듈로 분리 검토합니다.
   - OS 플랫폼 · 환경변수 · 실행 세션 제어는 [chamber-purge.md](./chamber-purge.md)의 `std/session`으로 분리합니다.
2. **전용 타입 없는 초경량 API**
   - 전역 예약 타입 `Smut`과 파일 핸들 객체(`spread`, `indulge`, `seal`, `sip`, `spill`, `bookmark`, `turn_to`, `rewind`, `mode` 5종, `caress` 핸들 순회)를 **전부 두지 않습니다**.
   - 모든 I/O는 자동 열기 · 자동 닫기를 보장하는 순수 함수(+ 지연 스트리밍 콜백 `skim`)로 제공해 파일 핸들 누수, 이중 `beg` 중첩, UTF-8 바이트 오프셋 `tell`/`seek` 함정, 전역 예약 타입 증가를 원천 차단합니다.
3. **순수 UTF-8 고정 + 안전장치(Safeword)**
   - Windows 기본 인코딩(`cp949`)으로 인한 한글 깨짐을 막기 위해 **순수 UTF-8(`utf-8`)**로 고정합니다(묵시적 BOM 제거는 하지 않아 왕복 I/O가 정확히 보존되며, `utf-8-sig` / `encoding` 옵션은 7절 Open Questions에서 별도 검토).
   - `devour()` / `read_pages()`는 `pant()`(1,000만자 제한)와 일관되게 최대 읽기 크기 상한(기본 **10MB**)을 적용합니다. TOCTOU·특수 파일(FIFO/파이프)·동시 쓰기 메모리 초과를 막기 위해 `stat()` 사전 검사 **+ 바이너리 `read(MAX_BYTES + 1)`**로 실제 바이트를 끊어 읽은 뒤 UTF-8로 디코딩합니다.
   - `skim()`은 한 줄씩 $O(1)$ 메모리로 처리하며 다음 안전장치를 함께 적용합니다:
     - `max_thrust`(기본 100,000줄, `--no-limits` / `session.set_safewords()` 연동) 초과 시 **`IgnoredSafewordError`** 발생.
     - 개행 없는 초대형 파일로 인한 OOM을 막기 위해 단일 줄 바이트 상한(`readline(MAX_LINE_BYTES + 1)`, 기본 **10MB**, 초과 시 **`SmutError`**)을 적용.
     - 콜백 `fn(line)`의 반환값은 무시합니다(falsy 반환을 조기 중단으로 오해하지 않도록 하며, 항상 `Dry` 반환).
4. **단일 메타포 + 직관 네이밍 (`std/afterglow` 톤)**
   - 책 · 페이지 메타포 하나로 통일(`devour`, `read_pages`, `skim`, `inscribe`, `scribble`, `write_pages`, `burn`)하되, 존재·크기 확인은 직관적인 이름(`exists`, `size`)을 사용합니다.
   - 잡다한 비유 혼합(`sip`, `spill`, `rewind`, `seal`)이나 암호급 은유(`bed`, `scent`류)는 피하고, 모든 읽기/쓰기 함수는 대칭 구조로 맞춥니다(`read_pages` ↔ `write_pages`, `devour` ↔ `inscribe`/`scribble`).
5. **명확한 줄바꿈 · 쓰기 · 빈 경로 경계**
   - `read_pages()`와 `skim()`은 `splitlines()` 기준으로 줄 끝 `\r\n` / `\n`을 제거합니다(`""` → `[]`, `"a\n"` → `["a"]`, `"a\n\n"` → `["a", ""]`).
   - `write_pages(path, lines)`는 빈 리스트면 `""`, 비어 있지 않으면 `"\n".join(lines) + "\n"`으로 기록합니다.
   - 쓰기 함수(`inscribe`, `scribble`, `write_pages`)는 모두 **`Dry`**를 반환합니다(파이썬 `f.write()`의 문자 수 반환 관례를 따르지 않음).
   - 쓰기 시 부모 폴더가 없으면 자동으로 만들지 않고 `SmutError`를 발생시킵니다.
   - **빈 경로(`""`) · NUL 바이트(`\0`) 처리**: Python에서 `Path("").exists()`는 현재 디렉터리(`.`)로 해석되어 `True`를 반환하므로, 빈 문자열 `""`이나 `\0` 포함 경로는 명시적으로 차단합니다(`exists()`는 `soft` 반환, 나머지 8개 함수는 모두 `SmutError` 발생).

---

## 2. 예외 스펙 (전용 타입 없음)

### 2.1 내장 타입 변경 없음 · 예외 1종 추가
- `BUILTIN_TYPE_NAMES`에는 새 타입을 **추가하지 않습니다**(전역 예약 타입 수 유지).
- `LustRuntimeError` 하위 클래스로 `RUNTIME_ERROR_TYPES`에 **`SmutError`** 1종만 추가합니다(`punish (SmutError as err)` 포착 가능).
  - 예외 클래스 총계: **26종 → 27종**
  - 전역 예약 타입/예외명 총계: **41개 → 42개**

### 2.2 예외 경계 (`LustTypeError` vs `SmutError` vs `IgnoredSafewordError`)
- **`LustTypeError` (인자 타입 오류)**:
  - `path` / `text`가 `String`이 아님
  - `skim()`의 `fn`이 호출 가능 객체가 아님, 또는 `limit`이 양의 정수(`>= 1`)나 `dry`가 아님 (`0`, 음수, 실수, `Bool`은 모두 `LustTypeError`)
  - `write_pages()`의 `lines`가 `List`가 아니거나 요소 중 `String`이 아닌 값이 있음
- **`SmutError` (I/O · 파일 · 경로 오류)**:
  - 빈 문자열 `""` 또는 `\0` 포함 경로 (`exists()`만 예외적으로 `soft` 반환)
  - 파일이 존재하지 않음 (`devour`, `read_pages`, `skim`, `size`, `burn`)
  - 디렉터리 경로를 파일로 열거나 `size()` / `burn()` 하려는 시도
  - 부모 폴더가 존재하지 않는 경로에 쓰기 (`inscribe`, `scribble`, `write_pages`)
  - 권한 오류 또는 기타 OS I/O 오류
  - UTF-8 디코딩 오류
  - `devour()` / `read_pages()` 파일 크기 상한(기본 10MB) 초과 또는 `skim()` 단일 줄 바이트 상한(기본 10MB) 초과
  - Pyodide 웹 플레이그라운드에서 `/workspace` 루트 외부 경로 탈출(`..`, 외부 절대 경로, 심볼릭 링크 탈출 등 — `exists()` 포함)
- **`IgnoredSafewordError` (반복 안전장치 초과)**:
  - `skim()` 처리 줄 수가 `max_thrust`(기본 100,000줄, `--no-limits` / `session.set_safewords()` 연동)를 초과

---

## 3. 모듈 함수 명세 (총 9개)

### 3.1 텍스트 파일 I/O (6개 — 자동 열기 · 자동 닫기 · 순수 UTF-8)

| 시그니처 | 반환 | 설명 |
| :--- | :--- | :--- |
| `smut.devour(path)` | `String` | 파일 전체 텍스트를 UTF-8로 읽습니다(`stat` 사전 검사 + `read(MAX_BYTES + 1)`, 기본 10MB 상한). |
| `smut.read_pages(path)` | `List` | 파일의 모든 줄을 `\r\n`/`\n` 제거 후 `List[String]`으로 반환합니다(기본 10MB 상한). |
| `smut.skim(path, fn, limit = dry)` | `Dry` | 한 줄씩 $O(1)$ 메모리로 지연 스트리밍하며 각 줄(`\r\n`/`\n` 제거)마다 `fn(line)`을 호출합니다(`fn` 반환값 무시). `limit` 지정 시 최대 `limit`줄(1 이상의 정수)만 읽고 종료하며, 예외 여부와 무관하게 파일을 자동으로 닫습니다(`max_thrust` 초과 시 `IgnoredSafewordError`, 단일 줄 10MB 초과 시 `SmutError`). |
| `smut.inscribe(path, text)` | `Dry` | UTF-8 텍스트를 덮어씁니다(파일이 없으면 생성, 부모 폴더가 없으면 `SmutError`). |
| `smut.scribble(path, text)` | `Dry` | UTF-8 텍스트를 파일 끝에 이어씁니다(파일이 없으면 생성, 부모 폴더가 없으면 `SmutError`). |
| `smut.write_pages(path, lines)` | `Dry` | `List[String]`을 줄 단위로 덮어씁니다(빈 리스트면 `""`, 아니면 각 줄 끝 `\n` 포함; 부모 폴더가 없으면 `SmutError`). |

### 3.2 기본 파일 보조 (3개)

| 시그니처 | 반환 | 설명 |
| :--- | :--- | :--- |
| `smut.exists(path)` | `Bool` | `path`에 파일 또는 디렉터리가 존재하면 `hard`, 없거나 빈 경로/`\0`이면 `soft`(웹 `/workspace` 샌드박스 탈출은 `SmutError`). |
| `smut.size(path)` | `Number` | 일반 파일의 크기(바이트). 없거나 디렉터리면 `SmutError`. |
| `smut.burn(path)` | `Dry` | 일반 파일을 삭제합니다(안전상 디렉터리 삭제는 거부하고 `SmutError`). |

---

## 4. 사용 예제

### 4.1 설정 파일 확인 · 읽기 · `std/pillowtalk` JSON 조합
```lustyx
invite "std/smut" as smut
invite "std/pillowtalk" as pt

foreplay {
    touch cfg_path = "config.json"

    probe not smut.exists(cfg_path) {
        touch defaults = {"name": "Erxe", "theme": "velvet"}
        smut.inscribe(cfg_path, pt.murmur(defaults, 2))
    }

    touch cfg = pt.decipher(smut.devour(cfg_path))
    moan(m"설정 이름: {cfg["name"]}")
} aftercare
```

### 4.2 줄 단위 처리 (`read_pages` / `write_pages`) + 대용량 로그 스트리밍 (`skim`)
```lustyx
invite "std/smut" as smut

foreplay {
    smut.write_pages("diary.txt", ["첫 번째 줄", "두 번째 줄", ""])
    smut.scribble("diary.txt", "세 번째 줄\n")

    touch lines = smut.read_pages("diary.txt")
    touch filtered = lines.seduce(line -> line.depth() > 0)
    moan(m"비어 있지 않은 줄 수: {filtered.depth()}")

    touch err_count = 0
    smut.skim("app.log", line -> {
        probe line.holds("ERROR") {
            err_count harder
        }
    }, 5000)
    moan(m"앞 5000줄 중 에러 수: {err_count}")
} aftercare
```

### 4.3 파일 생성 · 크기 확인 · 삭제 + `SmutError` 예외 처리
```lustyx
invite "std/smut" as smut

foreplay {
    touch note = "secret.txt"
    smut.inscribe(note, "aftercare notes\n")

    probe smut.exists(note) {
        moan(m"{note}: {smut.size(note)} bytes")
        smut.burn(note)
    }

    beg {
        smut.burn("missing.txt")
    } punish (SmutError as err) {
        whimper(m"파일 오류: {err.message}")
    }
} aftercare
```

---

## 5. 실행 환경별 경로 정책

- **로컬 CLI (`python -m lustyx` / `lustyx`)**:
  - 현재 작업 디렉터리(CWD) 기준 상대 경로 및 절대 경로 지원.
- **웹 플레이그라운드 (Pyodide WASM)**:
  - `Interpreter`에 선택적 `fs_root: Optional[Path] = None` 샌드박스 옵션을 추가하고, `WebInterpreter`에서 `fs_root=self.workspace_root`(`/workspace`)를 전달합니다. Pyodide의 기본 CWD(`/home/pyodide` 등) 대신 `fs_root` 기준으로 상대 경로를 해석합니다.
  - 샌드박스 탈출 검사는 문자열 `startswith`가 아닌 **`Path.resolve()` + `is_relative_to(root_resolved)`**를 사용해 `/workspace2` 접두사 오탐과 심볼릭 링크 탈출을 함께 차단하고, 위반 시 `SmutError`를 발생시킵니다.
  - **현재 구조상 제약 참고**: `WebRuntime.run_workspace()`는 매 실행마다 `workspace_root`를 `shutil.rmtree` 후 에디터 탭 파일만 다시 동기화합니다. 따라서 `smut.inscribe()`로 생성한 파일은 실행 간 유지되지 않습니다(탭 자동 동기화 여부는 7절 Open Questions #5).

---

## 6. 구현 시 5-way 동기화 체크리스트

- [ ] **`lustyx/`**:
  - `lustyx/errors.py`: `SmutError` (`RUNTIME_ERROR_TYPES`) 추가 (`BUILTIN_TYPE_NAMES` 변경 없음, 예외 26→27종 / 예약명 41→42개)
  - `lustyx/interpreter.py`: `fs_root: Optional[Path] = None` 샌드박스 옵션 추가
  - `lustyx/stdlib.py`: `_build_smut_module()` 및 `build_std_modules()` 등록 (9개 함수, `stat`+`read(MAX_BYTES + 1)` 10MB 상한, `readline(MAX_LINE_BYTES + 1)` 단일 줄 상한, `max_thrust` 연동)
  - `lustyx/__init__.py`: `SmutError` 공개 심볼 재익스포트
  - `lustyx/cli.py`: `REPL_HELP_TEXT` / `REPL_HELP_TEXT_EN` 표준 모듈 목록 갱신
- [ ] **`web/`**:
  - `web/runtime/web_runner.py`: `WebInterpreter`에 `fs_root=self.workspace_root` 전달
  - `web/src/playground/monaco-lustyx.js`: `types` 배열에 `'SmutError'` **필수 추가** (`test_five_way_language_metadata_sync`가 `RUNTIME_ERROR_TYPES`와 완전 일치를 검증)
  - `web/builder/config.py`: 공식 문서 사이트 한/영 메타 설명(`4개 내장 표준 모듈` → `5개`) 갱신
  - `web/builder/playground_assets.py`: 필요 시 `std/smut` 예제 추가
- [ ] **`lustyx-vscode/`**:
  - `lustyx-vscode/languageData.js`: `ERROR_TYPES` / `EN_ERROR_TYPES`에 `SmutError`, `STDLIB['std/smut']` / `EN_STDLIB['std/smut']` (한/영 9개 함수) 추가
  - `lustyx-vscode/src/calls.js`: `STDLIB_CALL_SPECS['std/smut']` 추가 (Python 함수 파라미터명과 정확히 일치)
  - `lustyx-vscode/syntaxes/lustyx.tmLanguage.json`: `SmutError` 예외명 강조 갱신
  - `lustyx-vscode/snippets/lustyx.code-snippets`: `invite-smut` 스니펫 추가
- [ ] **문서**:
  - `docs/06-modules-and-stdlib.md`, `docs/07-errors-and-repl.md`, `docs/AGENTS-users.md` (및 `docs/en/` 영문판)
  - `README.md`, `README.en.md`, `AGENTS.md`
- [ ] **테스트**:
  - `tests/test_lustyx.py`: I/O 6종(`devour`/`read_pages`/`skim`/`inscribe`/`scribble`/`write_pages`), 보조 3종(`exists`/`size`/`burn`), 빈 경로/`\0`, `limit`/`max_thrust`/`IgnoredSafewordError`/10MB 파일·단일 줄 상한, `LustTypeError` vs `SmutError` 경계 케이스
  - `tests/test_web_runtime.py`: Pyodide `/workspace` 읽기/쓰기/삭제 및 `is_relative_to` 기반 경로 탈출 차단
  - `tests/test_js_analyzer.js`: `SmutError` 및 `std/smut` 인텔리센스/호출 시그니처 검증
  - `tests/test_project_sync.py`: 5-way 메타데이터 및 `calls.js` 패리티 검증

---

## 7. 추후 논의 항목 (Open Questions)

1. **디렉터리 · 경로 유틸 별도 모듈**: `mkdir`, `ls`, `is_dir`, `join_path`, `parent`, `ext` 등의 실사용 수요가 커지면 `std/smut`에 덧붙이지 않고 별도 모듈로 분리 검토할지 여부.
2. **바이너리 I/O**: 향후 이미지 · 바이트 파일 처리가 필요해질 경우 별도 `Bytes` 타입과 함께 확장할지 여부.
3. **인코딩 / BOM 옵션**: 순수 UTF-8 고정 외에 선택적 `encoding` 인자(`utf-8-sig`, `cp949` 등) 지원 필요 여부.
4. **대용량 상한 연동**: `devour()` / `read_pages()` 파일 크기 상한 및 `skim()` 단일 줄 상한(기본 10MB)을 `session.set_safewords()`(`max_file_bytes`)와 연동해 동적 조절할지 여부.
5. **웹 플레이그라운드 파일 탭 동기화**: `std/smut`로 새로 쓴 파일이 좌측 에디터 파일 탭에 자동 반영되어 다음 실행(`run_workspace()`의 `rmtree` 초기화 이후)에도 유지되게 할지 여부.
