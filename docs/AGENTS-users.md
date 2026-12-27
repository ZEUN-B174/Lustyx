# AGENTS.md — Lustyx (`.lx`) 사용자 프로젝트용 AI 에이전트 가이드

이 문서는 전역 설치된 **Lustyx (`.lx`) v1.4.1** CLI(`lustyx`) 환경에서 `.lx` 스크립트를 작성·실행·디버깅할 때 사용하는 AI 에이전트 규칙서입니다.
`.lx` 코드를 작성하거나 수정할 때 **파이썬/JS 문법을 섞어 쓰지 말고 반드시 아래 규칙을 준수**하세요.

---

## 1. 실행 및 검증 명령 (`lustyx`)

전역 CLI가 설치되어 있으면 어느 디렉터리에서나 `lustyx` 명령으로 실행할 수 있습니다.

```bash
lustyx <script.lx> [args..]     # .lx 파일 실행 및 CLI 인자 전달 (session.args())
lustyx --lang ko|en <file.lx>   # 메시지 언어 지정 (LUSTYX_LANG 환경변수보다 우선)
lustyx --no-limits <script.lx>  # thrust/range 무제한(0), 호출 깊이 500으로 완화 (--max-thrust/--max-depth/--max-range)
lustyx --check <script.lx>      # 실행 없이 문법(렉싱·파싱)만 검사 (정상 0, 오류 1)
lustyx -                        # 표준 입력(stdin)에서 코드 실행
lustyx -i <script.lx>           # 실행 후 상태 유지한 채 REPL 진입 (--inspect)
lustyx -q <script.lx>           # whisper() 디버그 로그 비활성화 (--quiet)
lustyx                          # 대화형 REPL (파일 미지정 시 기본 동작, --repl 명시 가능)
lustyx -V                       # 버전 정보 출력 (--version)
lustyx -h                       # 도움말 출력 (--help)
```

### 필수 검증 규칙
- `.lx` 파일을 생성·수정했다면 반드시 `lustyx --check <파일.lx>`로 문법을 확인하고 `lustyx <파일.lx>`로 직접 실행해 **종료 코드 0** 및 의도치 않은 `[WARNING]`(`NoAftercareWarning`) 미발생을 확인하세요.
- `swallow()` 표준 입력을 받는 대화형 스크립트는 파이프로 테스트 입력을 넘겨 동작을 검증할 수 있습니다.
- `lustyx` 명령을 찾을 수 없다면 전역 CLI 설치 여부를 확인하세요 (`https://zeun-b174.github.io/Lustyx/`).

---

## 2. AI가 가장 자주 틀리는 절대 금지 사항 (Hard Rules)

1. **파이썬/JS 내장 메서드 호출 금지**: `.append()`, `.pop()`, `.push()`, `.sort()`, `.insert()`, `.remove()`, `.clear()`, `.map()`, `.filter()`, `.strip()`, `.split()`, `.upper()`, `.lower()`, `.replace()`, `.join()`, `.keys()`, `.values()`, `.items()`, `.get()`, `.copy()`, `.reverse()`, `len()`, `typeof` 등은 **전부 차단되어 `LustRuntimeError`**(또는 `LustNameError`)가 발생합니다. 반드시 4절의 Lustyx 전용 메서드(`.depth()`, `.tame()`, `.slip_in()`, `.banish()`, `.cleanse()` 등)와 `taste(x)` / `fits`만 쓰세요.
2. **`+` 이종 타입 결합 및 딕셔너리 `+` 금지**: `"점수: " + 10`이나 `d1 + d2`는 `LustTypeError`입니다. 문자열 결합은 Moan-string `m"점수: {10}"` 또는 `"점수: " + 10 as String`, 딕셔너리 비파괴 병합은 `d1.entangle(d2)`를 사용하세요. (`+`는 숫자+숫자, 문자열+문자열, `Scar`+문자열, 리스트+리스트만 허용)
3. **불리언 산술/비트/비교 금지**: `hard`/`soft`는 `+`, `-`, `*`, `/`, `~/`, `%`, `**`, `&`, `|`, `^`, `~`, `<<`, `>>`, `<`, `<=`, `>`, `>=`, 단항 `+`/`-`, `harder`/`gentler`에 사용할 수 없습니다(`LustTypeError`). 또한 정수 나눗셈은 `//`(한 줄 주석)가 아니라 **`~/`**입니다.
4. **같은 블록 내 `climax` 뒤 코드 금지**: `climax` 실행 시 같은 블록에 후속 문장이 남아 있으면 **`PrematureClimaxError`**가 발생합니다. 조기 반환은 반드시 `probe (...) { climax x }`처럼 하위 블록의 마지막 문장으로 작성하세요.
5. **줄바꿈 규칙 준수**:
   - 함수 호출 `fn(a)`, 인덱싱 `arr[0]`, 증감 `x harder`/`x gentler`, 반환값 있는 `climax expr` 및 `spank expr`는 **반드시 같은 줄**에 이어 써야 합니다. (`climax` 뒤 줄바꿈 시 `dry` 반환, `spank` 뒤 줄바꿈 시 재발생)
   - 이항 `+`/`-`는 괄호(`()`, `[]`, `{}`) 밖에서 다음 줄에 이어 쓰면 별도 문장으로 분리됩니다(예: `moan(x)\n-1`은 2문장, 단 괄호 안 블록 람다 내부에서는 다시 분리 적용). 여러 줄 연결은 줄 끝 연산자(`a +\nb`)나 괄호로 감싸세요.
   - `.` 메서드 체이닝은 여러 줄에 걸쳐 쓸 수 있습니다.
6. **`foreplay` 진입점 · `aftercare` · `soothe` 규칙**:
   - 일반 `.lx` 파일/표준 입력(`-`)은 C의 `main()`처럼 최상위에 선언문(`invite`, `from ... invite`, `touch`, `chastity`, `pose`, `dom role`/`role`, `contract`, `locked ...`)과 **최대 1개의 `foreplay { ... } aftercare`**만 허용합니다(일반 실행문을 `foreplay` 밖에 쓰거나 중첩·중복 `foreplay`를 쓰면 `LustSyntaxError`). 직접 실행 시 `foreplay`가 없으면 `LustRuntimeError`가 발생하며, 모듈(`invite`)로 불러올 때는 `foreplay`가 없어도 되고 있어도 실행·경고 없이 자동 건너뜁니다(REPL만 예외적으로 `foreplay` 없이 최상위 실행 허용).
   - `foreplay { ... } aftercare` 끝의 `aftercare`를 생략하지 마세요(`NoAftercareWarning`). `foreplay` 내부에서 `climax`(종료 코드 `0`) 또는 `climax 0..255`로 종료할 수 있습니다(`1..255`는 `LustExit`).
   - 예외 정리용 `beg { ... } [punish (...) { ... }...] [soothe { ... }]`에서는 `punish`와 `soothe` 중 하나 이상이 필수이며, `soothe { ... }` 내부에서 바깥으로 탈출하는 `climax`/`safeword`/`deeper`는 금지됩니다(`LustSyntaxError`).
7. **키워드(52개) 및 전역 예약 타입/예외명(42개) 사용 금지**:
   - **키워드 52개** (`.attr`, 호출 키워드 인자명, `role` 필드/메서드명, `contract` 메서드명, `from ... invite` 원본 멤버명 제외):
     > `foreplay`, `aftercare`, `touch`, `chastity`, `hard`, `soft`, `dry`, `or`, `and`, `not`, `in`, `fits`, `edging`, `till`, `all_the_way`, `pace`, `roleplay_as`, `probe`, `deny`, `tease`, `rough`, `fantasy`, `scene`, `thrust`, `caress`, `deeper`, `safeword`, `pose`, `position`, `one_night`, `climax`, `beg`, `punish`, `soothe`, `as`, `spank`, `harder`, `gentler`, `dom`, `role`, `sub`, `submits_to`, `contract`, `exposed`, `intimate`, `locked`, `obey`, `freeuse`, `self`, `master`, `invite`, `from`
   - **Deprecated 구 문법 키워드 6종** (향후 메이저 버전에서 제거될 수 있으므로 신규 코드에서는 새 문법 사용): `all_the_way` → `till`, `roleplay_as` → `as`, `position` → `pose`, `one_night(...) -> ...` → `(...) -> ...` / `x -> ...`, `tease` → `probe`, `rough` → `deny` (`Position` 타입명 및 용어는 유지)
   - **전역 예약 타입/예외명 42개** (어떤 스코프에서도 변수·함수·`role` 이름으로 재선언/가리기 금지 — `ChastityViolationError`):
     > `Dry`, `Bool`, `Number`, `String`, `List`, `Dict`, `Harem`, `Position`, `Role`, `Contract`, `Scar`, `Module`, `Cuffs`, `Partner`, `Orgy`, `Type`, `ErrorType`, `LustRuntimeError`, `LustNameError`, `LustTypeError`, `TabooKeyError`, `TooDeepError`, `OverstimulatedError`, `RangeLimitError`, `DryCollectionError`, `DryPullOutError`, `HardLimitError`, `ChastityViolationError`, `CollarViolationError`, `PrematureClimaxError`, `IgnoredSafewordError`, `TangledBondageError`, `SpankError`, `BoundaryViolationError`, `ContractBreachError`, `DisobedienceError`, `ModuleInviteError`, `CircularInviteError`, `BlindfoldedError`, `PillowtalkError`, `SmutError`, `SwearError`
8. **딕셔너리 안전 규칙**: 없는 키에 `d[k]` 접근/복합 대입/증감/`unfasten(k)` 시 `HardLimitError`가 발생합니다(안전 조회는 `d.peek(k, default)` 또는 `d.holds(k)`). 키는 `String`/`Number`(NaN 제외)/`Bool`/`dry`만 허용됩니다(그 외 `TabooKeyError`).
9. **`collar` 잠금 주의**: `col.collar()`(인자 없음)는 **영구 잠금**이라 절대 풀 수 없습니다. 다시 풀려면 반드시 열쇠를 넘겨 `col.collar("key")` → `col.uncollar("key")`를 쓰세요(`hard`와 `1`은 다른 열쇠로 구분, `NaN`은 열쇠 불가 → `TabooKeyError`, 잠금/열쇠 위반 시 `CollarViolationError`).
10. **`role` 미선언 필드 대입 금지**: 인스턴스·정적 필드는 반드시 `role` 본문에서 미리 선언(`touch`/`chastity`)해야 합니다. 선언되지 않은 필드에 대입하면 `LustRuntimeError`가 발생합니다.

---

## 3. 핵심 문법 압축 요약

- **주석 / 세미콜론**: `// ...`, `/* ... */` (`#` 주석 미지원) / `;` 선택
- **변수 / 상수**: `touch x = 1` (`touch x`는 `dry` 초기화), `chastity C = 1` (초기화 필수; 재선언·재대입 시 `ChastityViolationError`). 동일 스코프 중복 선언 및 `touch`→`chastity` 승격 금지(`LustRuntimeError`, 하위 블록 섀도잉 허용, REPL 최상위 비-상수 재선언만 예외 허용).
- **리터럴 / Falsy**:
  - `hard`(True), `soft`(False), `dry`(None)
  - 숫자: 정수·실수·구분자(`1_000_000`)·지수(`1.5e-3`)·진법(`0xff`, `0b1010`, `0o755`; 10진 정수 선행 `0` 금지: `010`→`LustSyntaxError`)
  - 문자열: `"..."`/`'...'` (`\n`, `\t`, `\r`, `\\`, `\"`, `\'`, `\0`, `\xXX`, `\uXXXX`), Raw 문자열 `r"..."`/`R"..."`/`r'...'`/`R'...'`, Moan-string `m"..."`/`m'...'` (표현식 보간 `{expr}`, `{{`/`}}` 리터럴 중괄호)
  - 컬렉션: `[a, b]` (후행 쉼표 허용), `{k: v}` (후행 쉼표 허용, `hard`/`1` 키 분리), `harem([iter])` (`Harem`, `hard`/`1` 분리, 삽입 순서 보존)
  - Falsy는 `dry`, `soft`, `0`, `0.0`, `""`, `[]`, `{}`, 빈 `harem()`뿐
- **연산자**:
  - 삼항 조건 `cond ? a : b` (단락 평가, 우결합)
  - 논리 `and`, `or`(단락 평가, 피연산자 값 반환), `not` (`&&`/`||`/`!` 미지원)
  - 비교·포함·타입: `==`, `!=` (`hard != 1`, `NaN != NaN`, 컬렉션 재귀 비교), 비결합 `<`, `<=`, `>`, `>=`, `x in col` / `x not in col` (`List`/`Dict`/`Harem`/`String`/`Scar`), `expr fits Type|ErrorType|Role|Contract` (연쇄 표기 불가 → `and` 사용; `dry` 확인은 `x fits Dry`)
  - 산술·비트: `+`, `-`, `*`, `/`(실수), `~/`(정수 바닥 나눗셈), `%`, `**`(우결합 거듭제곱, `-2 ** 2 == -4`), 단항 `+`/`-`, 비트 연산 `&`, `|`, `^`, `~`, `<<`, `>>` (정수 전용, `Bool` 금지, 시프트·거듭제곱 100,000비트 제한)
  - 형변환(롤플레이) `expr as String|Number|Bool|List|Harem` 또는 직접 타입 호출 `String(x)`/`Number(x)`/`Bool(x)`/`List(x)`/`Harem(x)` (고차함수 콜백 전달 가능, `roleplay_as`는 deprecated 별칭)
  - 복합 대입 `+=`, `-=`, `*=`, `/=`, `~/=`, `%=`, `**=`, `&=`, `|=`, `^=`, `<<=`, `>>=` / 증감 문장 `target harder`(+1) / `target gentler`(-1)
- **제어문**:
  - `probe cond { ... } deny probe cond2 { ... } deny { ... }` (`tease`/`rough`는 deprecated 별칭)
  - `fantasy expr { scene v1, v2 { ... } ... [deny { ... }] }` (자동 탈출, 값 동등 비교 분기; `rough`는 deprecated 별칭)
  - `thrust cond { ... }` / `caress x in iter { ... }` / `caress a, b in iter { ... }` (모두 기본 최대 100,000회 초과 시 `IgnoredSafewordError`; `--no-limits`/`session.set_safewords()`로 조절 가능; `List`/`Harem`/`String`/`RangeExpr`: `(idx, val)`, `Dict`: `(key, val)`; `RangeExpr` 직결 시 $O(1)$ 지연 순회)
  - 정수 범위 표현식(`LustList` 생성, 기본 최대 100,000개 초과 시 `RangeLimitError`, `caress` 직결 시 지연 순회): `[start] edging end` (`[start, end)`), `[start] till end` (`[start, end]`, 시작값 생략 시 `0`; 구 별칭 `all_the_way`는 향후 메이저 버전에서 제거될 수 있는 deprecated 문법이므로 신규 코드에서는 `till` 사용), 선택 보폭 `... pace step` (정수 전용, `step == 0` 불가)
  - `deeper` (`continue`), `safeword` (`break`) — 반복문 외부 및 내부 함수 경계 너머 사용 시 `LustSyntaxError`
- **함수(포지션) / 화살표 람다(원나잇) / 데코레이터**:
  - `pose fn(a, b = 10) { climax a + b }` (최상위 `pose`는 호이스팅되어 상호 재귀·앞선 초기화식 호출 가능; 키워드 인자 `fn(b=2)` 지원, 기본값은 호출 시점 평가, 중복 매개변수명 정적 차단, 기본 반환 `dry`, 기본 호출 깊이 150 초과 시 `OverstimulatedError`; `position`은 deprecated 별칭)
  - `x -> expr` / `(x = 0) -> expr` / `(a, b) -> { ... }` / `(x) -> {"k": x}` (표현식 최하위 우선순위 — 즉시 호출 시 `(x -> { ... })(v)` 괄호 필수; `() -> {}`는 빈 블록(`dry`), 빈 Dict는 `() -> ({})`; `one_night(...) -> ...`는 deprecated 별칭)
  - **데코레이터**: `@gag` (`moan` 음소거, 하위 호출·`partner`·`orgy`에 전파; `whimper`/`whisper` 유지), `@blindfold` (탈출 `LustRuntimeError`를 위치·원인·스택 없는 `BlindfoldedError`로 은폐) — `pose` 및 `role` 메서드 전용
- **예외 처리 · 스택 트레이스**:
  - `beg { ... } [punish (ErrType1, ErrType2 as err) { ... }...] [punish (err) { ... }] [soothe { ... }]`: `punish` 예외 타입명은 파싱 시 정적 검증(25종 `RUNTIME_ERROR_TYPES` 외 `LustSyntaxError`). `err`는 `Scar` 객체(`.kind`, `.message`, `.line`, `.file`, `.trace`, `.trace_text` + 문자열 `+`/`in`/메서드 호환). 미포착 예외는 스택 트레이스 자동 출력.
  - `spank expr` (`Scar`면 원본 예외 재발생, 그 외 `SpankError`), `punish` 블록 내 단독 `spank` (원본 예외·스택 보존 재발생).

---

## 4. 내장 함수 및 전용 메서드 전체 목록

### 전역 내장 함수 (11개, 모두 `chastity`)
- `moan(*args)` (stdout), `whimper(*args)` (stderr `[whimper]`), `whisper(*args)` (stdout `[whisper]`, `--quiet` 시 숨김)
- `swallow(prompt="")` (stdin → String), `refractory(ms)` (sleep ms)
- `taste(x)` (런타임 타입명 문자열 반환: `"Number"`, `"String"`, `"Bool"`, `"Dry"`, `"List"`, `"Dict"`, `"Harem"`, `"Position"`, `"Role"`, `"Contract"`, `"Scar"`, `"Module"`, `"Cuffs"`, `"Partner"`, `"Orgy"`, `"Type"`, `"ErrorType"`, 또는 인스턴스의 `role` 이름)
- `harem([iterable])` (삽입 순서 보존·`collar` 지원 `Harem` 생성 — `List`/`Harem`/`Dict`/`String` 허용)
- `swear(cond, msg=dry)` (단언문: `cond`가 falsy면 `SwearError` 발생)
- `cuffs()` (뮤텍스 생성), `partner([name,] fn, *args, **kwargs)` (단일 스레드 생성·즉시 실행), `orgy(n_or_names=2)` (파트너 스레드 풀 생성 — 1 이상 정수 또는 이름 리스트)

### List 메서드 (21개)
- 변이(잠금 검사): `slide_in(*items) -> len`, `slip_in(idx, item) -> len`, `pull_out([idx]) -> val` (빈 리스트 시 `DryPullOutError`), `banish(item) -> val`, `cleanse() -> self`, `tame(key_fn=dry, reverse=soft) -> self` (정렬 중 원본 수정 감지 시 `LustRuntimeError`), `flip() -> self`
- 조회/변환: `dress_up(f)`, `seduce(f)`, `melt_into(f, initial)`, `stroke(f)`, `holds(item)`, `spot(item)` (없으면 -1), `lace(sep=", ")`, `peel(start=0, end=dry)`, `hold_back(count=1)` (끝 `count`개 제외, 빈 리스트/`count >= len` 시 `[]`), `depth()`
- 잠금/복제: `collar([key]) -> self`, `uncollar(key) -> self`, `is_collared() -> Bool`, `mirror() -> uncollared copy`

### Dict 메서드 (15개)
- 변이(잠금 검사): `unfasten(k) -> val` (없으면 `HardLimitError`), `cleanse() -> self`, `absorb(other) -> self` (제자리 병합)
- 조회/변환: `kinks()` (키 리스트), `desires()` (값 리스트), `pairs()` (`[k, v]` 리스트), `holds(k)` (포함 여부), `peek(k, default=dry)`, `entangle(other)` (비파괴 병합), `seduce(f)` (`f(k, v)` 필터), `depth()`
- 잠금/복제: `collar([key]) -> self`, `uncollar(key) -> self`, `is_collared() -> Bool`, `mirror() -> uncollared copy`

### Harem 메서드 (20개)
- 변이(잠금 검사): `claim(*items) -> self` (최소 1개 인자), `banish(item) -> self` (없으면 `HardLimitError`), `release(item) -> Bool`, `cleanse() -> self`
- 조회/변환: `holds(item)`, `lineup() -> List`, `seduce(f) -> Harem`, `dress_up(f) -> Harem`, `stroke(f)`, `depth()`
- 집합 연산: `entangle(other)` (합집합), `overlap(other)` (교집합), `exclude(other)` (차집합), `clash(other)` (대칭차집합), `bows_to(other)` (부분집합), `dominates(other)` (상위집합)
- 잠금/복제: `collar([key]) -> self`, `uncollar(key) -> self`, `is_collared() -> Bool`, `mirror() -> uncollared copy`

### String 메서드 (12개)
- `scream()` (upper), `purr()` (lower), `undress(chars=dry)` (strip), `tear(sep=dry)` (split → List), `swap(old, new)` (replace), `holds(sub)`, `leads_with(prefix)`, `trails_with(suffix)`, `peel(start=0, end=dry)`, `muffle(mask="*")`, `pant(n)` (최대 10,000,000자), `depth()`

---

## 5. OOP · 동시성 · 모듈

### OOP (`dom role`, `role`, `contract`, `freeuse`, `moan_as`)
- 선언: `dom role DomRole { ... }` (dominant role, 주인 클래스), `role SubRole sub DomRole submits_to C1, C2 { ... }` (`sub` = submissive, 하인 클래스; `sub`·`submits_to`에 `mod.Name` 점 표기 허용; 일반 `role` 상속 시 `LustTypeError`)
- 생성자/자동 생성자/문자열화: `pose init(...) { ... }` 정의 시 인스턴스 생성 시 호출(비-`dry` 반환 금지 → `LustTypeError`, 단독 `climax` 허용). **본인·상위 `dom role` 체인에 상속 가능한(비-`locked`) `init`이 없을 때만** 가장 위 주인 `dom role`부터 접근 제어(`exposed`/`intimate`/`locked`)와 무관하게 선언된 모든 인스턴스 가변(`touch`) 필드 순서대로 값을 채우는 자동 생성자가 동작합니다(상위 비-`locked` `init`은 상속, `locked pose init`은 건너뜀; `chastity`/`freeuse` 필드 제외, 키워드 인자 지원, 생성 후 외부 접근 제어는 그대로 유지). `exposed pose moan_as() { climax "..." }` 정의 시 `moan`/`m"..."`/`as String`에서 자동 호출됩니다(문자열 반환 필수).
- 정적 멤버(`freeuse`): `freeuse touch/chastity`, `freeuse pose`으로 클래스 레벨 필드·메서드 선언(`Role.attr` 및 인스턴스 폴백 접근 가능, `obey`·`init`·`moan_as`와 병용 불가, 인스턴스 메서드와 동명 혼용 불가).
- 접근 제어(기본 `exposed`, 멤버당 최대 1개): `exposed`(공개), `intimate`(상속 내부), `locked`(본 클래스 전용, 인스턴스·`freeuse` 멤버 모두 **주인·하인 클래스 간 완전 격리**). 위반 시 `BoundaryViolationError`.
- `obey`: 주인 `dom role`에 오버라이드 가능한(비-`locked`) 메서드가 없으면 `DisobedienceError`. 주인 메서드 호출은 `master.method(...)`.
- `contract Name { [exposed] pose m(a, b = 1) }`: `role` 선언 시 즉시 검증(존재, `exposed`, 인자 수 호환) → 위반 시 `ContractBreachError`.

### 동시성 (`cuffs`, `partner`, `orgy`)
- `cuffs()`: `.tie_up(timeout=2.0)`, `.untie()` (셀프 데드락·타임아웃·비소유자 해제는 `TangledBondageError`).
- `partner([name,] fn, *args, **kwargs)`: 단일 데몬 스레드 즉시 실행(`Partner`: `.name`, `.status`는 `"active"`/`"satisfied"`/`"ruined"`, `.is_active()`, `.is_satisfied()`, `.is_ruined()`, `.finish(timeout=dry)` — 타임아웃·자기대기 시 `TangledBondageError`; Pyodide/Emscripten에서는 `finish()` 시 지연 순차 실행).
- `orgy(n_or_names=2)`: 여러 `partner` 스레드가 큐 작업을 분담하는 스레드 풀(`orgy(n)` 또는 `orgy(["Luna", "Aria"])`, `.partners`, `.depth()`, `.dispatch(fn, *args, **kwargs) -> dry`, `.finish(timeout=dry) -> List`; Pyodide/Emscripten에서는 `finish()` 시 순차 실행).

### 모듈 시스템 (`invite` / `from ... invite`) & 표준 모듈 (5개)
- `invite "path" [as alias]`: `as` 생략 시 파일 스템으로 `chastity` 바인딩.
- `from "path" invite a, b as alias` (괄호 멀티라인 `from "path" invite (a, b,)` 지원): 지정 멤버만 직접 바인딩(비공개 심볼은 `BoundaryViolationError`, 미존재 멤버 시 `ModuleInviteError`, 예약어 원본 멤버는 `as 별칭` 필수).
- **모듈 비공개(`locked`) & 호스트 가드**: `foreplay` 바깥 모듈 최상위 선언(`touch`/`chastity`/`pose`/`role`/`contract`) 앞에 `locked`를 붙이면 외부에서 접근/임포트 불가(`BoundaryViolationError`; `foreplay` 내부 `locked`는 `LustSyntaxError`). `session.is_host()`는 정의 파일 기준(진입 스크립트 파일이면 `hard`, `invite`된 모듈 파일이면 `soft`)입니다. 또한 `invite`로 불러온 모듈에 `foreplay`가 있어도 실행하지 않고 건너뛰며, 최상위 `pose`는 호이스팅됩니다.
- **표준 모듈 (5개)**:
  - `std/pleasure`: `PI`, `E`, `GOLDEN_RATIO`, `bare(x)`, `root(x)`, `escalate(x, y)`, `floor_me(x)`, `ceiling(x)`, `smooth(x[, digits])`, `bottom(*nums|list)`, `peak(*nums|list)`, `restrain(v, lo, hi)`, `wave(x)`, `rhythm(x)`, `whim()`, `roulette(a, b)`, `pick(seq)`
  - `std/afterglow`: `pulse()`, `pulse_ms()`, `stamp()`, `is_after_hours()`, `lingered_ms(start_ms)`, `moment()`, `world_moment()`, `dress_time(val[, fmt])`, `read_time(text[, fmt])`, `drift(val, delta)`, `gap(a, b)`, `mark_date(year, month, day[, hour, minute, second])`
  - `std/pillowtalk`: JSON 전용 — `murmur(value, indent=dry, sort_keys=soft)`, `decipher(text)` (`PillowtalkError`)
  - `std/smut`: 경량 UTF-8 텍스트 파일 I/O(기본 10MB 상한, `SmutError`) — `devour(path)`, `read_pages(path)`, `skim(path, fn, limit=dry)`, `inscribe(path, text)`, `scribble(path, text)`, `write_pages(path, lines)`, `exists(path)`, `size(path)`, `burn(path)`
  - `std/session`: `safewords()`, `set_safewords({max_thrust, max_depth, max_range})`, `retreat(code=0)`, `is_host()`, `args()`, `edition()`, `platform()`, `env(name, default=dry)`

---

## 6. 예외(27종 + `LustExit`) 및 경고(1종) 요약

- **계층**: `LustError` → `LustSyntaxError` / `LustRuntimeError` (+ 24종 하위 = 총 25종 `RUNTIME_ERROR_TYPES`)
- **25종 런타임 예외**: `LustRuntimeError`, `LustNameError`, `LustTypeError`, `TabooKeyError`, `TooDeepError`, `OverstimulatedError`, `RangeLimitError`, `DryCollectionError`, `DryPullOutError`, `HardLimitError`, `ChastityViolationError`, `CollarViolationError`, `PrematureClimaxError`, `IgnoredSafewordError`, `TangledBondageError`, `SpankError`, `BoundaryViolationError`, `ContractBreachError`, `DisobedienceError`, `ModuleInviteError`, `CircularInviteError`, `BlindfoldedError`, `PillowtalkError`, `SmutError`, `SwearError`
- **`LustExit`** (`BaseException`): `session.retreat(code)` 또는 `foreplay` 내 `climax 1..255` 종료 신호 — `punish`로 포착되지 않음.
- **경고 (stderr `[WARNING]`)**: `NoAftercareWarning` (`foreplay { ... }` 끝 `aftercare` 누락).
