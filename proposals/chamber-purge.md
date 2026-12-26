# Proposal: `std/chamber` 숙청 및 5모듈 표준 라이브러리 개편

- **상태**: Implemented (구현 완료 — `Interpreter.main_script_path` 제거, `std/chamber` 즉시 삭제, 버전 범프는 별도 릴리스 시 진행)
- **관련 이슈**: [#41 chamber 모듈 숙청하기](https://github.com/ZEUN-B174/Lustyx/issues/41)
- **연계 제안서**: [std-smut.md](./std-smut.md) ([#31 파일 읽는 기능 넣기](https://github.com/ZEUN-B174/Lustyx/issues/31))
- **결정 방향**: **`v1.4.0`에서 `std/chamber`를 즉시 삭제**(Breaking Change)하고, 남은 **런타임 · OS 환경 핵심 8개 함수만 `std/session`**(권장 별칭 `invite "std/session" as session` 또는 `s`)으로 정리. 경량 텍스트 파일 I/O(`std/smut`, 9개)와 함께 전체 표준 라이브러리를 **5모듈** 체계로 단순화

> [!NOTE]
> 이 문서는 구현 전 개편 방향을 정리한 제안서입니다.
> `docs/01~07-*.md`는 `web/build.py`로 공식 문서 사이트에 바로 배포되므로, 미구현 설계는 본 `proposals/` 디렉터리에 분리해 관리합니다.

---

## 1. 문제 진단 — 왜 `std/chamber`를 숙청하는가

현재 `std/chamber` 12개 함수는 성격이 서로 다른 3가지 영역이 한 모듈에 뒤섞여 있습니다.

| 성격 | 기존 함수 | 문제점 |
| :--- | :--- | :--- |
| **CLI · 진입점 메타** | `whispers()`, `entry_letter()`, `is_host()` | `whispers()`가 전역 디버그 함수 `whisper()`와 이름이 유사해 혼동됨. `entry_letter()`는 이름만 봐선 파일 경로인지 알기 어려움. |
| **OS · 환경변수** | `bed()`, `scent()`, `all_scents()`, `infuse_scent()`, `clear_scent()` | `bed()` / `scent()` / `infuse_scent()` 등 암호형 네이밍으로 직관성이 낮고, 환경변수 CRUD까지 한데 몰려 있음. |
| **인터프리터 · 실행 제어** | `edition()`, `retreat()`, `safewords()`, `set_safewords()` | OS/CLI 메타와 섞여 단일 책임 원칙이 깨짐. |

지금 시점에 별도의 OS/파일시스템 모듈(`std/manor` 등)을 신설하면 "깔끔해진 `chamber 2.0`"이 될 우려가 있고, 반대로 디렉터리·경로 유틸을 `std/smut`에 몰아넣으면 텍스트 파일 I/O 모듈의 정체성이 흐려집니다.
따라서 **디렉터리·경로 유틸은 당장 두지 않고**, `std/smut`은 경량 텍스트 파일 I/O(9개)에만 집중시키며, 남은 **런타임 · OS 환경 핵심 8개 함수만 `std/session`**으로 재편합니다.

---

## 2. 네이밍 톤 원칙 (`std/afterglow` 스타일)

신규·개편 표준 모듈은 모두 아래 기준을 따릅니다.

- **`std/afterglow` 스타일**: 하나의 일관된 메타포 안에서 이름을 짓되, 문서를 보지 않아도 한눈에 뜻이 보이는 직관성을 우선합니다.
- 잡다한 비유를 한 모듈 안에 섞거나(`sip`, `spill`, `rewind` 등), 뜻을 추측하기 어려운 암호형 은유(`bed()`, `scent()`, `entry_letter()`)는 지양합니다.

---

## 3. 개편 후 표준 라이브러리 전체 지도 (5모듈 단일 책임)

| 모듈 | 역할 | 비고 |
| :--- | :--- | :--- |
| `std/pleasure` | 수학 상수 · 연산 · 난수 | 기존 유지 |
| `std/afterglow` | 날짜 · 시각 · 경과 시간 | 기존 유지 |
| `std/pillowtalk` | JSON 직렬화 · 역직렬화 | 기존 유지 |
| `std/smut` *(신설, #31)* | 텍스트 파일 읽기 · 쓰기 · 기본 파일 보조 (9개) | [std-smut.md](./std-smut.md) |
| `std/session` *(신설, `chamber` 숙청 후속)* | 실행 제어 · 안전장치 · 스크립트 인자 · 버전 · 플랫폼 · 환경변수 (8개) | 권장 별칭: `session` / `s` |

> 디렉터리 생성·목록 조회·경로 유틸(`mkdir`, `ls`, `join_path` 등)은 현재 의도적으로 제외되어 있으며, 실제 수요가 생길 때 별도 모듈로 분리 검토합니다.

---

## 4. 신규 모듈: `std/session` (실행 세션 제어 · 환경, 8개)

현재 실행 중인 스크립트 1회(세션)의 제어 · 실행 정보 · 읽기 전용 실행 환경만 간결하게 다룹니다.

| 시그니처 | 반환 | 설명 |
| :--- | :--- | :--- |
| `session.safewords()` | `Dict` | 현재 `max_thrust`, `max_depth`, `max_range` 조회 |
| `session.set_safewords(cfg)` | `Dict` | 실행 상한 동적 변경 |
| `session.retreat(code = 0)` | `Dry` | 종료 코드(`0..255`)로 즉시 종료 (`LustExit`) |
| `session.is_host()` | `Bool` | 정의 파일이 진입 스크립트인지(`hard`) `invite`된 모듈인지(`soft`) 판별 |
| `session.args()` | `List` | CLI 스크립트 인자 리스트 (`whispers()` 대체) |
| `session.edition()` | `String` | 인터프리터 버전 문자열 (예: `"1.4.0"`) |
| `session.platform()` | `String` | 실행 플랫폼 (`"windows"`, `"linux"`, `"macos"`, `"web"` — `bed()` 대체) |
| `session.env(name, default = dry)` | `String \| Dry` | 환경변수 읽기 (`scent()` 대체, 읽기 전용으로 단순화) |

- **구현 메모**:
  - `session.args()`는 호출 시마다 `interp.script_args`의 새 `LustList` 복사본을 반환해 사용자 코드의 변이가 인터프리터 내부 상태에 영향을 주지 않게 합니다.
  - 기존 Lustyx 용어(`safewords`, `retreat`, `is_host`)와 직관적 일반 용어(`args`, `platform`, `env`)를 함께 두는 것은 가독성을 우선한 의도적 선택입니다.
- **웹 플레이그라운드(Pyodide WASM) 정책**:
  - `platform()`은 `"web"`을 반환합니다.

---

## 5. 기존 `std/chamber` 12개 함수 마이그레이션 / 숙청 매핑

| 기존 `std/chamber` | 처리 | 이동 대상 / 사유 |
| :--- | :--- | :--- |
| `safewords()` | 이동 | `session.safewords()` |
| `set_safewords(cfg)` | 이동 | `session.set_safewords(cfg)` |
| `retreat(code = 0)` | 이동 | `session.retreat(code = 0)` |
| `is_host()` | 이동 | `session.is_host()` |
| `whispers()` | 이동 · 개명 | `session.args()` — 전역 `whisper()` 혼동 해소 |
| `edition()` | 이동 | `session.edition()` |
| `bed()` | 이동 · 개명 | `session.platform()` — 이름만 보고 OS인지 바로 알 수 있도록 개선 |
| `scent(name, default)` | 이동 · 개명 | `session.env(name, default)` — 읽기 전용으로 단순화 |
| `entry_letter()` | **숙청 (삭제)** | `is_host()`로 대부분 대체 가능, 실사용 빈도 매우 낮음 *(구현 시 `Interpreter.main_script_path` 제거 또는 외부 API 호환 유지 여부 함께 결정)* |
| `all_scents()` | **숙청 (확정)** | 실수로 시크릿 · 토큰 전체 노출 리스크 및 저사용 |
| `infuse_scent(name, value)` | **숙청 (확정)** | `subprocess` 미지원 환경에서 실익 낮음 + 스레드 · Pyodide 전역 `os.environ` 변이 부작용 |
| `clear_scent(name)` | **숙청 (확정)** | 위와 동일 (`session.env()` 읽기 전용만 유지) |

*(이동 8개 + 숙청 4개 = 기존 12개 — 환경변수 쓰기 · 전체 조회 3종 완전 삭제 확정)*

---

## 6. 호환성 정책 및 영향 범위

- **확정 정책**: 현재 외부 사용자 규모가 작으므로 deprecated 별칭 유지 부담을 남기지 않고, **`v1.4.0`에서 `std/chamber`를 즉시 삭제**합니다.
  - 릴리스 노트 / CHANGELOG에 **Breaking Change**로 명시합니다.
  - 기존 deprecated 구 키워드 6종 제거는 별도 메이저 릴리스(`v2.0.0`) 과제로 유지합니다.
- 구현 · 삭제 시 함께 갱신할 대상 체크리스트:
  - [ ] **`lustyx/`**: `stdlib.py`, `cli.py` (`REPL_HELP_TEXT` / `REPL_HELP_TEXT_EN` 표준 모듈 목록 및 `--help`의 `chamber.whispers()` 문구), `errors.py` (`LustExit` 독스트링의 `std/chamber.retreat`), `interpreter.py` (`main_script_path` 정리 여부 확인), `__init__.py` (전용 예외 없음 — 기존 `LustRuntimeError` / `LustTypeError` / `LustExit` 사용)
  - [ ] **예제 `.lx` 파일**: `demo.lx`, `velvet_trial.lx` 등 `std/chamber` 참조 전수 치환
  - [ ] **`web/`**: `runtime/web_runner.py`, `builder/config.py` (한/영 문서 사이트 메타 설명 `4개` → `5개`), `builder/playground_assets.py` (예제 · 인스펙터), `builder/highlighter.py`, `src/playground/monaco-lustyx.js`
  - [ ] **`lustyx-vscode/`**: `languageData.js` (`STDLIB` / `EN_STDLIB`, `KEYWORDS.invite` 예제), `src/calls.js`, `snippets/lustyx.code-snippets` (`invite-chamber` → `invite-session`), `syntaxes/lustyx.tmLanguage.json`, `README.md` / `README.en.md`
  - [ ] **문서**: `docs/06-modules-and-stdlib.md`, `docs/07-errors-and-repl.md`, `docs/AGENTS-users.md` (및 `docs/en/`), `README.md`, `README.en.md`, `AGENTS.md`
  - [ ] **테스트**: `tests/test_lustyx.py`, `tests/test_web_runtime.py`, `tests/test_js_analyzer.js`, `tests/test_project_sync.py`

---

## 7. 추후 결정 항목 (Open Questions)

1. **`Interpreter.main_script_path` 정리 여부**: `entry_letter()` 삭제 후 코드베이스 내에서 참조가 사라지므로, 외부 Python API 호환용으로 남길지 함께 제거할지 구현 시 결정.
2. **디렉터리 · 경로 유틸 별도 모듈 신설 여부**: 실제 수요가 생길 경우 `std/smut`과 분리된 별도 모듈로 재검토.
