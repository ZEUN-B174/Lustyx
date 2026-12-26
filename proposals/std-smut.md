# Proposal: `std/smut` — 파일 읽기 · 쓰기 · 폴더 · 경로 표준 모듈

- **상태**: Draft / Planned (미구현)
- **관련 이슈**: [#31 파일 읽는 기능 넣기](https://github.com/ZEUN-B174/Lustyx/issues/31)
- **연계 제안서**: [chamber-purge.md](./chamber-purge.md) ([#41 chamber 모듈 숙청하기](https://github.com/ZEUN-B174/Lustyx/issues/41))
- **대상 범위**: `std/smut` — 텍스트 파일 내용 I/O + 파일 · 폴더 관리 + OS 독립 경로 유틸 통합 전담
- **권장 별칭**: `invite "std/smut" as smut`

> [!NOTE]
> 이 문서는 구현 전 설계 합의 내용을 정리한 제안서입니다.
> `docs/01~07-*.md`는 `web/build.py`로 공식 문서 사이트에 바로 배포되므로, 미구현 기능 스펙은 본 `proposals/` 디렉터리에 분리해 관리합니다.

---

## 1. 설계 원칙

1. **파일 작업은 `std/smut` 하나로 완결**
   - 실무에서 가장 흔한 흐름(존재 확인 → 폴더 생성 → 읽기/쓰기 → 정리/삭제)을 모듈 **1개만 `invite`**해서 끝낼 수 있도록 텍스트 I/O, 파일·폴더 관리, 경로 유틸을 하나로 묶습니다.
   - OS 플랫폼 · 환경변수 · 실행 세션 제어는 [chamber-purge.md](./chamber-purge.md)의 `std/session`으로 분리합니다.
2. **전용 타입 없는 초경량 API (`std/pillowtalk` 스타일)**
   - 전역 예약 타입 `Smut`과 파일 핸들 객체(`spread`, `indulge`, `seal`, `sip`, `spill`, `bookmark`, `turn_to`, `rewind`, `mode` 5종, `caress` 핸들 순회)를 **전부 두지 않습니다**.
   - 모든 I/O는 자동 열기 · 자동 닫기를 보장하는 순수 함수(+ 지연 스트리밍 콜백 `skim`)로 제공해 파일 핸들 누수, 이중 `beg` 중첩, UTF-8 바이트 오프셋 `tell`/`seek` 함정, 전역 예약 타입 증가를 원천 차단합니다.
3. **UTF-8 고정 + 안전장치(Safeword)**
   - Windows 기본 인코딩(`cp949`)으로 인한 한글 깨짐을 막기 위해 UTF-8로 고정합니다.
   - `devour()` / `read_pages()`는 `pant()`(1,000만자 제한)와 일관되게 최대 읽기 크기 상한(기본 **10MB**)을 두어 의도치 않은 대용량 파일 메모리 고갈을 방지합니다.
   - `skim()`은 한 줄씩 $O(1)$ 메모리로 처리하되 `max_thrust`(기본 100,000줄, `--no-limits` / `set_safewords()` 연동) 안전장치를 적용합니다.
4. **단일 메타포 + 직관 네이밍 (`std/afterglow` 톤)**
   - 책 · 페이지 · 책장 메타포 하나로 통일하되, 문서를 보지 않아도 뜻이 한눈에 읽히는 명칭을 사용합니다.
   - 잡다한 비유 혼합(`sip`, `spill`, `rewind`, `seal`)이나 암호급 은유(`bed`, `scent`류)는 피하고, 모든 읽기/쓰기 함수는 대칭 구조로 맞춥니다(`read_pages` ↔ `write_pages`, `devour` ↔ `inscribe`/`scribble`).
5. **명확한 줄바꿈 · 쓰기 · 예외 경계**
   - `read_pages()`와 `skim()`은 `splitlines()` 기준으로 줄 끝 `\r\n` / `\n`을 제거합니다(`""` → `[]`, `"a\n"` → `["a"]`, `"a\n\n"` → `["a", ""]`).
   - `write_pages(path, lines)`는 빈 리스트면 `""`, 비어 있지 않으면 `"\n".join(lines) + "\n"`으로 기록합니다.
   - 쓰기 함수(`inscribe`, `scribble`, `write_pages`)는 모두 **`Dry`**를 반환합니다(파이썬 `f.write()`의 문자 수 반환 관례를 따르지 않음).
   - 쓰기 시 부모 폴더가 없으면 자동으로 만들지 않고 `SmutError`를 발생시킵니다(`make_shelf()` 명시 호출).

---

## 2. 예외 스펙 (전용 타입 없음)

### 2.1 내장 타입 변경 없음
- `BUILTIN_TYPE_NAMES`에는 새 타입을 **추가하지 않습니다**(전역 예약 타입 수 유지).

### 2.2 전용 예외: `SmutError`
- `LustRuntimeError` 하위 클래스로 `RUNTIME_ERROR_TYPES`에 `SmutError` 1종만 추가합니다 (`punish (SmutError as err)` 포착 가능).
- **`LustTypeError` vs `SmutError` 경계**:
  - **`LustTypeError` (인자 타입 오류)**:
    - `path` / `dir` / `text` / `parts` 요소가 `String`이 아님
    - `skim()`의 `fn`이 호출 가능 객체가 아님, 또는 `limit`이 양의 정수/`dry`가 아님
    - `write_pages()`의 `lines`가 `List`가 아니거나 요소 중 `String`이 아닌 값이 있음
    - `join_path()`에 인자가 0개 전달됨
  - **`SmutError` (I/O · 파일시스템 · 경로 오류)**:
    - 파일/디렉터리가 존재하지 않음 (`devour`, `read_pages`, `skim`, `size`, `shelf`, `burn`)
    - 디렉터리 경로를 파일로 열거나 `size()` / `burn()` 하려는 시도
    - 일반 파일이 이미 존재하는 경로에 `make_shelf()` 호출
    - 부모 폴더가 존재하지 않는 경로에 쓰기 (`inscribe`, `scribble`, `write_pages`)
    - 권한 오류 또는 기타 OS I/O 오류
    - UTF-8 디코딩 오류
    - `devour()` / `read_pages()` 파일 크기 상한(기본 10MB) 초과
    - Pyodide 웹 플레이그라운드에서 `/workspace` 루트 외부 경로 탈출(`..`, 외부 절대 경로 등)

---

## 3. 모듈 함수 명세 (총 17개)

### 3.1 텍스트 파일 I/O (6개 — 자동 열기 · 자동 닫기 · UTF-8)

| 시그니처 | 반환 | 설명 |
| :--- | :--- | :--- |
| `smut.devour(path)` | `String` | 파일 전체 텍스트를 UTF-8로 읽습니다(기본 10MB 상한). |
| `smut.read_pages(path)` | `List` | 파일의 모든 줄을 `\r\n`/`\n` 제거 후 `List[String]`으로 반환합니다(기본 10MB 상한). |
| `smut.skim(path, fn, limit = dry)` | `Dry` | 한 줄씩 $O(1)$ 메모리로 지연 스트리밍하며 각 줄(`\r\n`/`\n` 제거)마다 `fn(line)`을 호출합니다. `limit` 지정 시 최대 `limit`줄만 읽고 종료하며, 예외 여부와 무관하게 파일을 자동으로 닫습니다(`max_thrust` 안전장치 적용). |
| `smut.inscribe(path, text)` | `Dry` | UTF-8 텍스트를 덮어씁니다(파일이 없으면 생성, 부모 폴더가 없으면 `SmutError`). |
| `smut.scribble(path, text)` | `Dry` | UTF-8 텍스트를 파일 끝에 이어씁니다(파일이 없으면 생성, 부모 폴더가 없으면 `SmutError`). |
| `smut.write_pages(path, lines)` | `Dry` | `List[String]`을 줄 단위로 덮어씁니다(빈 리스트면 `""`, 아니면 각 줄 끝 `\n` 포함; 부모 폴더가 없으면 `SmutError`). |

### 3.2 파일 · 폴더 관리 (7개)

| 시그니처 | 반환 | 설명 |
| :--- | :--- | :--- |
| `smut.exists(path)` | `Bool` | 파일 또는 디렉터리가 존재하면 `hard`, 없으면 `soft`. |
| `smut.is_file(path)` | `Bool` | 일반 파일이면 `hard`, 아니면 `soft`. |
| `smut.is_dir(path)` | `Bool` | 디렉터리면 `hard`, 아니면 `soft`. |
| `smut.size(path)` | `Number` | 일반 파일의 크기(바이트). 없거나 파일이 아니면 `SmutError`. |
| `smut.shelf(dir = ".")` | `List` | 디렉터리 항목 이름 목록을 정렬된 `List[String]`으로 반환합니다. |
| `smut.make_shelf(dir)` | `Dry` | 디렉터리를 생성합니다(중간 폴더 포함, 이미 존재하면 무시; 같은 경로에 일반 파일이 있으면 `SmutError`). |
| `smut.burn(path)` | `Dry` | 일반 파일을 삭제합니다(안전상 디렉터리 삭제는 거부하고 `SmutError`). |

### 3.3 경로 유틸 (4개 — OS 독립)

| 시그니처 | 반환 | 설명 |
| :--- | :--- | :--- |
| `smut.join_path(*parts)` | `String` | OS 독립 방식으로 경로 조각들을 결합합니다(최소 1개 문자열 인자). |
| `smut.file_name(path)` | `String` | 경로에서 파일명(확장자 포함)을 추출합니다. |
| `smut.parent(path)` | `String` | 상위 디렉터리 경로를 반환합니다. |
| `smut.ext(path)` | `String` | 파일 확장자를 반환합니다(예: `".lx"`, 확장자가 없으면 `""`). |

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

### 4.3 폴더 · 경로 조합 + `SmutError` 예외 처리
```lustyx
invite "std/smut" as smut

foreplay {
    touch folder = "logs"
    smut.make_shelf(folder)

    touch target = smut.join_path(folder, "session.log")
    smut.inscribe(target, "start\n")

    caress item in smut.shelf(folder) {
        touch full = smut.join_path(folder, item)
        probe smut.is_file(full) and smut.ext(full) == ".log" {
            moan(m"{smut.file_name(full)} ({smut.size(full)} bytes) in {smut.parent(full)}")
        }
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
  - 가상 워크스페이스(`/workspace`) 기준으로 상대 경로를 해석해, 에디터 탭에 생성한 파일(예: `config.json`)을 그대로 읽고 쓸 수 있도록 연동.
  - 워크스페이스 루트 외부 탈출(`..`, 외부 절대 경로 등)은 차단하고 `SmutError` 발생.
  - 실행 완료 후 인스펙터/파일 탭 동기화 여부는 구현 시 결정.

---

## 6. 구현 시 5-way 동기화 체크리스트

- [ ] **`lustyx/`**:
  - `lustyx/errors.py`: `SmutError` (`RUNTIME_ERROR_TYPES`) 추가 (`BUILTIN_TYPE_NAMES` 변경 없음)
  - `lustyx/stdlib.py`: `_build_smut_module()` 및 `build_std_modules()` 등록 (17개 함수, 10MB 상한 및 `max_thrust` 안전장치 연동)
  - `lustyx/__init__.py`: `SmutError` 공개 심볼 재익스포트
- [ ] **`web/`**:
  - `web/runtime/web_runner.py`: `/workspace` 기준 경로 제한 훅 연동
  - `web/builder/highlighter.py` / `web/src/playground/monaco-lustyx.js`: 필요 시 표준 모듈 메타데이터 동기화 (`BUILTIN_TYPE_NAMES`/메서드 추가 없음)
- [ ] **`lustyx-vscode/`**:
  - `lustyx-vscode/languageData.js`: `ERROR_TYPES`에 `SmutError`, `STDLIB['std/smut']` (한/영 17개 함수) 추가
  - `lustyx-vscode/src/calls.js`: `STDLIB_CALL_SPECS['std/smut']` 추가
  - `lustyx-vscode/syntaxes/lustyx.tmLanguage.json`: `SmutError` 등 예외명 강조 갱신
- [ ] **문서**:
  - `docs/06-modules-and-stdlib.md`, `docs/07-errors-and-repl.md`, `docs/AGENTS-users.md` (및 `docs/en/` 영문판)
  - `README.md`, `README.en.md`, `AGENTS.md`
- [ ] **테스트**:
  - `tests/test_lustyx.py`: I/O 6종(`devour`/`read_pages`/`skim`/`inscribe`/`scribble`/`write_pages`), 파일·폴더 7종, 경로 4종, `limit`/`max_thrust`/10MB 상한, `LustTypeError` vs `SmutError` 경계 케이스
  - `tests/test_web_runtime.py`: Pyodide `/workspace` 읽기/쓰기/폴더 관리 및 경로 탈출 차단
  - `tests/test_js_analyzer.js`: `SmutError` 및 `std/smut` 인텔리센스/호출 시그니처 검증
  - `tests/test_project_sync.py`: 5-way 메타데이터 및 `calls.js` 패리티 검증

---

## 7. 추후 논의 항목 (Open Questions)

1. **바이너리 I/O**: 향후 이미지 · 바이트 파일 처리가 필요해질 경우 별도 `Bytes` 타입과 함께 확장할지 여부.
2. **인코딩 옵션**: 기본 UTF-8 고정 외에 선택적 `encoding` 인자(예: `cp949` 레거시 파일 읽기) 지원 필요 여부.
3. **폴더 · 파일 추가 연산**: 빈 디렉터리 삭제(`clear_shelf`), 이동(`move`), 복사(`copy`) 함수를 나중에 추가할지 여부.
4. **대용량 상한 연동**: `devour()` / `read_pages()` 기본 10MB 상한을 `safewords` 설정(`max_file_bytes`)과 연동해 동적 조절할지 여부.
5. **웹 플레이그라운드 UI 반영**: `std/smut`로 새로 쓴 파일 · 폴더가 좌측 에디터 파일 탭 목록에 자동 표시되게 할지 여부.
