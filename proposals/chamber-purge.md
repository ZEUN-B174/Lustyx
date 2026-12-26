# Proposal: `std/chamber` 숙청 및 역할별 표준 모듈 분리

- **상태**: Draft / Planned (미구현)
- **관련 이슈**: [#41 chamber 모듈 숙청하기](https://github.com/ZEUN-B174/Lustyx/issues/41)
- **연계 제안서**: [std-smut.md](./std-smut.md) ([#31 파일 읽는 기능 넣기](https://github.com/ZEUN-B174/Lustyx/issues/31))
- **결정 방향**: `std/chamber`를 삭제하고 **런타임 · 세션 모듈**과 **OS · 파일시스템 모듈** 2개로 분리

> [!NOTE]
> 이 문서는 구현 전 개편 방향을 정리한 제안서입니다.
> `docs/01~07-*.md`는 `web/build.py`로 공식 문서 사이트에 바로 배포되므로, 미구현 설계는 본 `proposals/` 디렉터리에 분리해 관리합니다.

---

## 1. 문제 진단 — 왜 `std/chamber`를 숙청하는가

현재 `std/chamber` 12개 함수는 성격이 서로 다른 3가지 영역이 한 모듈에 뒤섞여 있습니다.

| 성격 | 기존 함수 | 문제점 |
| :--- | :--- | :--- |
| **CLI · 진입점 메타** | `whispers()`, `entry_letter()`, `is_host()` | `whispers()`가 전역 디버그 함수 `whisper()`와 이름이 유사해 혼동됨. `entry_letter()`는 이름만 봐선 파일 경로인지 알기 어려움. |
| **OS · 환경변수** | `bed()`, `scent()`, `all_scents()`, `infuse_scent()`, `clear_scent()` | `bed()`/`infuse_scent()` 등 직관성이 낮고, 환경변수 CRUD까지 한데 몰려 있음. |
| **인터프리터 · 실행 제어** | `edition()`, `retreat()`, `safewords()`, `set_safewords()` | OS/CLI 메타와 섞여 단일 책임 원칙이 깨짐. |

여기에 파일 I/O(#31)까지 더하면 모듈 구조가 더 난잡해지므로, **`std/smut`(파일 내용 I/O)**과 함께 표준 모듈 전체를 단일 책임으로 재편합니다.

---

## 2. 개편 후 표준 라이브러리 전체 지도 (6모듈 단일 책임)

| 모듈 | 역할 | 비고 |
| :--- | :--- | :--- |
| `std/pleasure` | 수학 상수 · 연산 · 난수 | 기존 유지 |
| `std/afterglow` | 날짜 · 시각 · 경과 시간 | 기존 유지 |
| `std/pillowtalk` | JSON 직렬화 · 역직렬화 | 기존 유지 |
| `std/smut` *(신설, #31)* | 텍스트 파일 **내용** 읽기 · 쓰기 | [std-smut.md](./std-smut.md) |
| **신규 ① 런타임 · 세션** *(후보: `std/session` / `std/stage`)* | 실행 제어 · 안전장치 · 스크립트 인자 · 버전 | `chamber` 핵심 분리 |
| **신규 ② OS · 파일시스템** *(후보: `std/manor` / `std/realm`)* | 폴더 · 경로 · 파일 메타/삭제 · 플랫폼 · 환경변수 | `smut` 제외 OS 영역 + `chamber` OS 영역 통합 |

---

## 3. 신규 모듈 ①: 런타임 · 세션 제어 (후보: `std/session` / `std/stage`)

인터프리터 자체와 실행 중인 스크립트 세션만 다룹니다(OS 의존 없음).

| 시그니처 (초안) | 반환 | 설명 |
| :--- | :--- | :--- |
| `safewords()` | `Dict` | 현재 `max_thrust`, `max_depth`, `max_range` 조회 |
| `set_safewords(cfg)` | `Dict` | 실행 상한 동적 변경 |
| `retreat(code = 0)` | `Dry` | 종료 코드(`0..255`)로 즉시 종료 (`LustExit`) |
| `is_host()` | `Bool` | 정의 파일이 진입 스크립트인지(`hard`) `invite`된 모듈인지(`soft`) 판별 |
| `args()` *(감성 후보: `cues()`)* | `List` | CLI 스크립트 인자 리스트 (`whispers()` 대체) |
| `edition()` | `String` | 인터프리터 버전 문자열 (예: `"1.3.1"`) |

---

## 4. 신규 모듈 ②: OS · 파일시스템 · 경로 (후보: `std/manor` / `std/realm`)

`std/smut`에서 의도적으로 제외한 **파일시스템·경로 관리**와 기존 `chamber`의 **OS·환경변수** 영역을 통합합니다.

| 구분 | 시그니처 (초안) | 반환 | 설명 |
| :--- | :--- | :--- | :--- |
| **파일 · 폴더** | `exists(path)` | `Bool` | 파일 또는 폴더 존재 여부 |
| | `is_file(path)` | `Bool` | 일반 파일 여부 |
| | `is_dir(path)` | `Bool` | 디렉터리 여부 |
| | `shelf(dir = ".")` | `List` | 디렉터리 항목 이름 목록 (정렬) |
| | `carve(dir)` | `Dry` | 디렉터리 생성 (중간 폴더 포함, 이미 존재 시 무시) |
| | `burn(path)` | `Dry` | 파일 삭제 |
| | `size(path)` | `Number` | 파일 크기(바이트) |
| **경로 유틸** | `tie(*parts)` | `String` | OS 독립 경로 결합 |
| | `name(path)` | `String` | 파일명 (확장자 포함) |
| | `parent(path)` | `String` | 상위 디렉터리 경로 |
| | `ext(path)` | `String` | 확장자 (예: `".lx"`) |
| **OS · 환경** | `platform()` | `String` | `"windows"`, `"linux"`, `"macos"`, `"web"` (`bed()` 대체) |
| | `env(name, default = dry)` | `String \| Dry` | 환경변수 읽기 (`scent()` 대체, 읽기 전용으로 단순화) |

- **웹 플레이그라운드(Pyodide WASM) 정책**:
  - 파일·폴더·경로 함수는 가상 워크스페이스(`/workspace`) 기준으로 동작하고 외부 경로 탈출(`..` 등)은 차단합니다.
  - `platform()`은 `"web"`을 반환합니다.

---

## 5. 기존 `std/chamber` 12개 함수 마이그레이션 / 숙청 매핑

| 기존 `std/chamber` | 처리 | 이동 대상 / 사유 |
| :--- | :--- | :--- |
| `safewords()` | 이동 | 신규 ① `safewords()` |
| `set_safewords(cfg)` | 이동 | 신규 ① `set_safewords(cfg)` |
| `retreat(code = 0)` | 이동 | 신규 ① `retreat(code = 0)` |
| `is_host()` | 이동 | 신규 ① `is_host()` |
| `whispers()` | 이동 · 개명 | 신규 ① `args()` (또는 `cues()`) — 전역 `whisper()` 혼동 해소 |
| `edition()` | 이동 | 신규 ① `edition()` |
| `bed()` | 이동 · 개명 | 신규 ② `platform()` — 이름만 보고 OS인지 바로 알 수 있도록 개선 |
| `scent(name, default)` | 이동 · 개명 | 신규 ② `env(name, default)` — 읽기 전용 유지 여부 최종 검토 |
| `entry_letter()` | **숙청 (삭제)** | `is_host()`로 대부분 대체 가능, 실사용 빈도 매우 낮음 |
| `all_scents()` | **숙청 (삭제)** | 보안·노이즈 우려 및 저사용 |
| `infuse_scent(name, value)` | **숙청 (삭제)** | 스크립트 실행 중 전역 `os.environ` 변이 기능 저사용 |
| `clear_scent(name)` | **숙청 (삭제)** | 위와 동일 |

---

## 6. 호환성 정책 및 영향 범위

- 현재 외부 사용자 규모가 작으므로 deprecated 별칭 유지 부담을 남기기보다 **`std/chamber` 직접 삭제**를 우선안으로 둡니다.
- 구현·삭제 시 함께 갱신할 대상 체크리스트:
  - [ ] **`lustyx/`**: `stdlib.py`, `errors.py`(전용 예외 도입 시), `__init__.py`
  - [ ] **예제 `.lx` 파일**: `demo.lx`, `velvet_trial.lx` 등 `std/chamber` 참조 전수 치환
  - [ ] **`web/`**: `runtime/web_runner.py`, `builder/playground_assets.py` (예제·인스펙터), `builder/highlighter.py`, `src/playground/monaco-lustyx.js`
  - [ ] **`lustyx-vscode/`**: `languageData.js`, `src/calls.js`, `syntaxes/lustyx.tmLanguage.json`
  - [ ] **문서**: `docs/06-modules-and-stdlib.md`, `docs/07-errors-and-repl.md`, `docs/AGENTS-users.md` (및 `docs/en/`), `README.md`, `README.en.md`, `AGENTS.md`
  - [ ] **테스트**: `tests/test_lustyx.py`, `tests/test_web_runtime.py`, `tests/test_js_analyzer.js`, `tests/test_project_sync.py`

---

## 7. 추후 결정 항목 (Open Questions)

1. **최종 모듈명 확정**:
   - 신규 ①: `std/session` vs `std/stage` vs 기타
   - 신규 ②: `std/manor` vs `std/realm` vs 기타
2. **함수 네이밍 톤**: `args()` vs `cues()`, `platform()` vs 감성 명칭 등 최종 통일.
3. **환경변수 쓰기/전체 조회(`all_scents`/`infuse_scent`/`clear_scent`) 완전 숙청 확정 여부**.
4. **전용 예외 도입 여부**: 신규 ②에 `ManorError` 같은 전용 예외를 둘지, 기존 `LustRuntimeError`를 그대로 사용할지.
5. **버전 범프**: `v1.4.0`에서 처리할지 `v2.0.0` 메이저 개편으로 묶을지(구 키워드 6종 제거와 함께).
