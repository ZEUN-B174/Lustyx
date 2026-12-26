# 01. 기초 문법 & 용어 대조표

이 문서는 Lustyx (`.lx`) v1.4.0의 핵심 용어 대조표, 실행 모델(전희·애프터케어), 주석·줄바꿈 규칙, 변수와 상수, 리터럴, 연산자, 롤플레이(형변환), 기본 내장 입출력 함수를 설명합니다.

---

## 0. Lustyx 용어 대조표 (Glossary)

Lustyx는 언어 전반에 고유한 세계관 용어를 사용합니다. 문서 전체에서는 **`Lustyx 용어 (표준 용어)`**를 함께 표기해, 세계관을 살리면서도 표준 프로그래밍 개념과 바로 대조해 읽을 수 있도록 구성했습니다.

| 영역 | Lustyx 용어 & 키워드 | 표준 프로그래밍 대응 |
| --- | --- | --- |
| 진입점 | **전희 / 애프터케어** (`foreplay` / `aftercare`) | 메인 진입점 블록 (`main()`) 및 종료 구문 |
| 선언 | **터치 / 정조** (`touch` / `chastity`) | 가변 변수 (`let`) / 불변 상수 (`const`) |
| 함수 · 람다 | **포지션** (`pose`, 타입 `Position`) / **원나잇** (`->`) | 함수·메서드 (`def`/`fn`) / 익명 화살표 함수 (`lambda`/`=>`) |
| 형변환 | **롤플레이** (`as`) | 명시적 형변환 (타입 캐스팅) |
| 조건 · 분기 | **프로브 / 디나이** (`probe` / `deny`) · **판타지 / 씬** (`fantasy` / `scene`) | 조건문 (`if`/`elif`/`else`) · 값 분기 (`switch`/`match`) |
| 반복 · 범위 | **스러스트 / 애무** (`thrust` / `caress`) · **에징 / 틸 / 페이스** (`edging` / `till` / `pace`) | `while` / `for` · 반개구간·폐구간 범위 (`range`) |
| 흐름 제어 | **디퍼 / 세이프워드 / 클라이맥스** (`deeper` / `safeword` / `climax`) | `continue` / `break` / `return` (및 종료 코드 반환) |
| 예외 처리 | **애원 / 처벌 / 달래기 / 스팽크** (`beg` / `punish` / `soothe` / `spank`) · **흉터** (`Scar`) | `try` / `catch` / `finally` / `throw` · 예외 객체 |
| 데코레이터 | **재갈 / 안대** (`@gag` / `@blindfold`) | 출력 음소거 / 예외 위치·원인 은폐 데코레이터 |
| 컬렉션 · 잠금 | **하렘** (`Harem`) · **칼라** (`collar` / `uncollar`) | 삽입 순서 보존 집합 (`Set`) · 컬렉션 쓰기 잠금 (`freeze`) |
| 객체지향 | **주인 역할 / 역할 / 하인** (`dom role` / `role` / `sub`) · **규약** (`contract` / `submits_to`) | 상속 가능 부모 클래스 / 클래스 / 자식 상속 · 인터페이스 (`implements`) |
| OOP 수식어 | **복종 / 주인 / 공용** (`obey` / `master` / `freeuse`) · **노출 / 친밀 / 잠금** (`exposed` / `intimate` / `locked`) | 오버라이드 / `super` / `static` · `public` / `protected` / `private` |
| 동시성 · 모듈 | **수갑 / 파트너 / 오지** (`cuffs` / `partner` / `orgy`) · **초대** (`invite` / `from ... invite`) | 뮤텍스 락 / 단일 워커 / 스레드 풀 · 모듈 가져오기 (`import`) |

---

## 1. 전희와 애프터케어 (`foreplay` / `aftercare`, 실행 모델)

Lustyx는 C언어의 `main()`처럼 **최상위 선언부**와 **유일한 메인 진입점 `foreplay { ... } aftercare`**로 구조를 엄격히 분리합니다.

```lustyx
chastity MANOR = "Velvet Manor"

pose greet(target) {
    climax m"Welcome to {MANOR}, {target}"
}

foreplay {
    touch msg = greet("Guest")
    moan(msg)
    climax 0
} aftercare
```

- **최상위 선언부 전용 규칙**: 파일 최상위(`foreplay` 바깥)에는 선언문(`invite`, `from ... invite`, `touch`, `chastity`, `pose`, `dom role`/`role`, `contract`, `locked ...`)과 최대 1개의 `foreplay { ... } aftercare`만 작성할 수 있습니다. `moan(...)`, 대입문, 조건문(`probe`), 반복문(`thrust`/`caress`) 같은 실행문을 `foreplay` 밖에 쓰거나, `foreplay`를 중첩·중복 작성하면 **`LustSyntaxError`**가 발생합니다. (단, 대화형 REPL에서는 실험 편의를 위해 최상위 실행문을 바로 입력할 수 있습니다.)
- **직접 실행 시 `foreplay` 필수**: `.lx` 스크립트나 표준 입력(`-`)을 직접 실행할 때는 `foreplay` 블록이 반드시 1개 있어야 합니다(없으면 최상위 선언을 실행하기 전에 **`LustRuntimeError`** 발생). 최상위 `pose` 선언은 호이스팅되어 먼저 등록되므로 상호 재귀 및 앞선 `touch`/`chastity` 초기식에서 호출할 수 있고, 나머지 최상위 선언을 순서대로 평가한 뒤 `foreplay` 본문을 실행합니다.
- **모듈(`invite`) 로딩 시 동작**: 라이브러리 모듈 파일에는 `foreplay`를 생략할 수 있고, 모듈 파일 안에 테스트/데모용 `foreplay`가 있더라도 `invite`로 불러올 때는 **실행 및 경고 없이 자동으로 건너뜁니다**.
- **종료 코드 반환 (`climax`)**: `foreplay` 내부에서 `climax`(종료 코드 `0`) 또는 `climax 0..255`를 실행하면 즉시 프로그램을 종료합니다(`1..255`는 `LustExit` 발생, 정수 범위 밖이면 `LustTypeError`).
- **애프터케어 경고 (`NoAftercareWarning`)**: `foreplay { ... }` 블록 끝에 `aftercare`를 생략하면 실행 자체는 성공하더라도 표준 에러(`stderr`)로 `[WARNING] NoAftercareWarning`이 출력됩니다.
- **최상위 `foreplay`의 스코프**: 최상위 `foreplay { ... }`는 루트 스코프(`global_env`)를 공유하므로 `-i`(`--inspect`) 모드나 웹 인스펙터에서 실행 후 변수를 확인할 수 있습니다. (단, 모듈 `locked` 비공개 선언은 반드시 `foreplay` 바깥 최상위에만 둘 수 있습니다.)

---

## 2. 주석, 세미콜론 및 줄바꿈 규칙

### 주석과 세미콜론
- 한 줄 주석: `// 한 줄 주석` (`#`은 주석이 아니며 문법 오류입니다.)
- 블록 주석: `/* 여러 줄 주석 */` (중첩 불가)
- 세미콜론 `;`: 선택 사항입니다. 한 줄에 여러 문장을 쓸 때 구분자로 사용할 수 있습니다.

### 줄바꿈 규칙 (중요)
Lustyx는 세미콜론이 선택이므로, **모호성을 막기 위해 다음 구문은 앞 토큰과 같은 줄에 이어 써야 합니다.**

1. **함수 호출 `(`**: `fn(a)` (`fn` 다음 줄에 `(a)`를 쓰면 별도 괄호 표현식으로 파싱됩니다.)
2. **인덱싱 `[`**: `arr[0]` (`arr` 다음 줄에 `[0]`을 쓰면 리스트 리터럴 문장으로 파싱됩니다.)
3. **증감 문장 `harder` / `gentler`**: `count harder` (다음 줄에 쓰면 별도 식별자나 오류로 처리됩니다.)
4. **반환/예외 인자**: `climax expr` 및 `spank expr`에서 식을 반환·발생시키려면 반드시 같은 줄에 작성해야 합니다. 줄을 바꾸면 `climax`는 `dry`를 반환하고, `spank`는 단독 재발생으로 해석됩니다.
5. **이항 `+` / `-` 줄바꿈 분리**: 괄호(`()`, `[]`, `{}`) 밖에서 다음 줄에 `+` 또는 `-`로 시작하면 **별도 문장**으로 분리됩니다(예: `moan(x)\n-1`은 2개 문장). 여러 줄로 이어 쓰려면 `a +\nb`처럼 줄 끝에 연산자를 두거나 괄호로 감싸세요(단, 괄호 내부 블록 람다 `{ ... }` 안에서는 다시 줄바꿈 분리가 적용됩니다).
6. **예외(줄바꿈 허용)**: `.`을 이용한 메서드 체이닝은 여러 줄에 걸쳐 쓸 수 있습니다.

```lustyx
foreplay {
    touch items = [3, 1, 2]
    touch result = items
        .tame()
        .lace(" - ")
    moan(result)
} aftercare
```

---

## 3. 터치 변수 (`touch`), 정조 상수 (`chastity`), 스코프

Lustyx는 **렉시컬 스코프(Lexical Scope)**를 사용합니다.

- **`touch` (가변 변수)**:
  - `touch x = 10`처럼 선언과 초기화를 동시에 하거나, `touch x`처럼 초깃값을 생략해 `dry`로 초기화할 수 있습니다.
  - **동일 스코프 중복 선언 금지**: 일반 스크립트·모듈·함수·블록에서 같은 스코프의 이미 선언된 이름을 `touch`/`chastity`/`pose`/`role`/`contract`/`invite`로 다시 선언하면 `LustRuntimeError`(기존이 `chastity`면 `ChastityViolationError`)가 발생합니다. 값을 바꿀 때는 `x = ...` 대입을 사용하세요(하위 블록 섀도잉은 허용).
  - 예외적으로 **대화형 REPL 최상위 스코프**에서는 비-상수(`touch`, `pose` 등) 재선언이 허용되지만, 기존 `touch` 변수를 `chastity`로 승격 재선언하는 것은 금지됩니다.
  - 바깥 스코프 변수는 안쪽 블록에서 읽고 대입(`=`)으로 수정할 수 있습니다.
- **`chastity` (불변 상수)**:
  - 선언 시 `= 초기값`이 **필수**입니다(`LustSyntaxError`).
  - 한 번 묶인 `chastity` 상수는 같은 스코프에서 재선언하거나 `=`·복합 대입·`harder`/`gentler`로 수정할 수 없습니다(`ChastityViolationError`).
  - 전역 내장 함수(`moan`, `taste` 등)도 `chastity`로 보호되어 최상위에서 덮어쓸 수 없습니다.

```lustyx
foreplay {
    touch mood = "calm"
    touch empty_slot        // dry로 초기화
    chastity MAX_DEPTH = 10

    mood = "intense"
    moan(mood, empty_slot, MAX_DEPTH)
} aftercare
```

---

## 4. 키워드 및 전역 예약 이름

### 예약 키워드 (52개)
아래 52개 키워드는 일반 변수·함수·`role`·매개변수 이름으로 사용할 수 없습니다(`LustSyntaxError`).

> `foreplay`, `aftercare`, `touch`, `chastity`, `hard`, `soft`, `dry`, `or`, `and`, `not`, `in`, `fits`, `edging`, `till`, `all_the_way`, `pace`, `roleplay_as`, `probe`, `deny`, `tease`, `rough`, `fantasy`, `scene`, `thrust`, `caress`, `deeper`, `safeword`, `pose`, `position`, `one_night`, `climax`, `beg`, `punish`, `soothe`, `as`, `spank`, `harder`, `gentler`, `dom`, `role`, `sub`, `submits_to`, `contract`, `exposed`, `intimate`, `locked`, `obey`, `freeuse`, `self`, `master`, `invite`, `from`

- **지원 중단 예정(Deprecated) 키워드 6종**: `all_the_way`(→ `till`), `roleplay_as`(→ `as`), `position`(→ `pose`), `one_night`(→ `(x) -> ...` / `x -> ...`), `tease`(→ `probe`), `rough`(→ `deny`)는 하위 호환을 위해 계속 동작하지만 향후 메이저 버전에서 제거될 수 있습니다. 신규 코드에서는 새 문법을 사용하세요(`Position` 타입명과 포지션·원나잇·롤플레이 개념 용어는 유지됩니다).

- 예외: `.` 뒤 속성명, 호출 시 키워드 인자명(예: `Config(pace=20)`), `role` 내부의 필드/메서드명, `contract` 내부 메서드명, `from "..." invite`의 원본 멤버명 자리에는 키워드를 쓸 수 있습니다. 단, `from "..." invite`로 예약어 멤버를 가져올 때는 `as 별칭`을 반드시 지정해야 합니다.
- `master`는 `role` 메서드 내부에서 `master.메서드(...)` 형태로만 사용할 수 있습니다.

### 전역 예약 타입 및 예외 이름 (42개)
아래 42개 전역 이름은 `Type`과 `ErrorType` 상수로 예약되어 있어 **어떤 스코프(함수 내부, `role` 이름 포함)에서도 재선언하거나 가릴 수 없습니다(`ChastityViolationError`)**.

- **내장 타입 (`BUILTIN_TYPE_NAMES`, 17개)**:
  `Dry`, `Bool`, `Number`, `String`, `List`, `Dict`, `Harem`, `Position`, `Role`, `Contract`, `Scar`, `Module`, `Cuffs`, `Partner`, `Orgy`, `Type`, `ErrorType`
- **런타임 예외 타입 (`RUNTIME_ERROR_TYPES`, 25개)**:
  `LustRuntimeError`, `LustNameError`, `LustTypeError`, `TabooKeyError`, `TooDeepError`, `OverstimulatedError`, `RangeLimitError`, `DryCollectionError`, `DryPullOutError`, `HardLimitError`, `ChastityViolationError`, `CollarViolationError`, `PrematureClimaxError`, `IgnoredSafewordError`, `TangledBondageError`, `SpankError`, `BoundaryViolationError`, `ContractBreachError`, `DisobedienceError`, `ModuleInviteError`, `CircularInviteError`, `BlindfoldedError`, `PillowtalkError`, `SmutError`, `SwearError`

---

## 5. 리터럴과 기본 자료형

### 불리언과 Null
- `hard`: 참 (`Bool`)
- `soft`: 거짓 (`Bool`)
- `dry`: 값 없음 / Null (`Dry`)

### 숫자 (`Number`)
- 정수 및 부동소수점 실수를 지원합니다.
- 가독성을 위한 밑줄 구분자(`1_000_000`), 과학적 지수 표기(`1.5e-3`, `2E4`), 16진수(`0xff`), 2진수(`0b1010_0101`), 8진수(`0o755`)를 지원합니다.
- **선행 `0` 금지**: 10진수 정수 리터럴은 `010`, `00`, `0_1`처럼 불필요한 선행 `0`으로 시작할 수 없습니다(`LustSyntaxError`, 8진수는 `0o` 접두어 사용). `0`, `0.5`, `0.0`, `0e5`는 정상 허용됩니다.

### 문자열 (`String`)
1. **일반 문자열**: `"..."` 또는 `'...'`
   - 지원 이스케이프: `\n`, `\t`, `\r`, `\\`, `\"`, `\'`, `\0`, `\xXX`(2자리 16진수), `\uXXXX`(4자리 16진수)
   - 알 수 없는 이스케이프나 닫히지 않은 문자열은 `LustSyntaxError`가 발생합니다.
2. **Raw 문자열**: `r"..."`, `R"..."`, `r'...'`, `R'...'`
   - 백슬래시 이스케이프를 해석하지 않고 문자 그대로 유지합니다(정규식 패턴, Windows 경로 등 작성 시 유용). 단, 끝 따옴표 직전의 단독 백슬래시는 허용되지 않습니다.
3. **Moan-string (문자열 보간)**: `m"..."` 또는 `m'...'`
   - 중괄호 `{expr}` 안의 표현식을 평가해 `format_lust_value` 규칙(`moan_as()` 포함)으로 문자열에 삽입합니다.
   - 중괄호 문자 자체를 출력하려면 `{{`와 `}}`로 두 번 겹쳐 적습니다.

```lustyx
foreplay {
    touch a = 0xff
    touch ratio = 1.5e-2
    touch path = r"C:\velvet\room"
    touch name = "Aria"
    moan(m"{name}의 방: {path}, 코드={a}, 비율={ratio} {{ok}}")
} aftercare
```

### 컬렉션 리터럴
- **리스트 (`List`)**: `[1, "two", hard,]` (후행 쉼표 허용)
- **딕셔너리 (`Dict`)**: `{"key": 10, hard: "yes", 1: "one",}` (후행 쉼표 허용)
  - 딕셔너리 키는 `String`, `Number`(NaN 제외), `Bool`, `dry`만 허용되며, 리스트·딕셔너리·하렘·인스턴스 등을 키로 쓰면 **`TabooKeyError`**가 발생합니다.
  - `hard`와 `1`, `soft`와 `0`은 서로 다른 키로 엄격히 구분됩니다.
- **하렘 (`Harem`)**: `harem([1, 2, 2, hard])`로 생성하는 삽입 순서 보존 집합입니다.
- 리스트·딕셔너리·하렘·문자열의 인덱싱, 수정, 전용 메서드(68종), `collar` 잠금은 [03. 자료구조 (List · Dict · Harem) & 문자열](03-data-structures-and-strings.md)에서 자세히 다룹니다.

### 참/거짓 (Truthy / Falsy) 판별 규칙
조건식(`probe`, `thrust`, `and`, `or`, `not`, `? :`, `swear`)에서 **Falsy**로 취급되는 값은 아래 8가지만 해당하며, 나머지 모든 값은 Truthy입니다.
- `dry`, `soft`, `0`, `0.0`, `""`, `[]`, `{}`, 빈 `harem()`

---

## 6. 연산자와 우선순위

### 연산자 우선순위 (낮음 → 높음)

| 우선순위 | 연산자 | 결합성 | 설명 |
| --- | --- | --- | --- |
| 1 | `cond ? a : b` | 우결합 | 삼항 조건 (단락 평가) |
| 2 | `or` | 좌결합 | 논리 OR (단락 평가, 결정된 피연산자 값 반환) |
| 3 | `and` | 좌결합 | 논리 AND (단락 평가, 결정된 피연산자 값 반환) |
| 4 | `not` | 우결합 | 논리 NOT (`Bool` 반환) |
| 5 | `==`, `!=` | 좌결합 | 재귀 동등 비교 (`hard != 1`, `NaN != NaN`) |
| 6 | `<`, `<=`, `>`, `>=`, `in`, `not in`, `fits` | 비결합 | 대소 비교, 포함 검사, 타입/역할/규약/예외 판별 (연쇄 표기 불가 — `and` 사용) |
| 7 | `edging`, `till` (+ `pace`) | 비결합 / 전위 | 정수 범위 리스트 생성 (시작값 생략 시 `0`; `all_the_way`는 deprecated 별칭) |
| 8 | `\|` | 좌결합 | 비트 OR (정수 전용) |
| 9 | `^` | 좌결합 | 비트 XOR (정수 전용) |
| 10 | `&` | 좌결합 | 비트 AND (정수 전용) |
| 11 | `<<`, `>>` | 좌결합 | 비트 시프트 (정수 전용, 결과 최대 100,000비트) |
| 12 | `+`, `-` | 좌결합 | 산술 가감, 문자열/리스트 연결(`+`) |
| 13 | `*`, `/`, `~/`, `%` | 좌결합 | 곱셈, 실수 나눗셈(`/`), 정수 바닥 몫(`~/`), 나머지(`%`) |
| 14 | `as` | 좌결합 | 명시적 형변환(롤플레이; `roleplay_as`는 deprecated 별칭) |
| 15 | 단항 `+`, `-`, `~` / `**` | 우결합 | 부호 반전, 비트 NOT, 거듭제곱(`-2 ** 2 == -4`) |
| 16 | `.attr`, `fn(...)`, `col[idx]` | 좌결합 | 멤버 접근, 호출, 인덱싱 |

### 주요 연산자 주의사항
- **`+` 결합 제한**: 숫자는 숫자끼리, 문자열은 문자열(또는 `Scar`)끼리, 리스트는 리스트끼리만 `+`가 가능합니다. `"점수: " + 10`이나 `dict1 + dict2`는 **`LustTypeError`**입니다.
- **불리언 연산 금지**: `hard`/`soft`에 산술(`+`, `-`, `*`, `/`, `~/`, `%`, `**`), 비트(`&`, `|`, `^`, `~`, `<<`, `>>`), 대소 비교(`<`, `<=`, `>`, `>=`), 단항 `+`/`-`를 적용하면 **`LustTypeError`**가 발생합니다.
- **정수 나눗셈**: `//`는 한 줄 주석이므로 정수 나눗셈 몫은 **`~/`**를 사용합니다(`7 ~/ 2 == 3`).
- **`in` / `not in`**:
  - `List`: 요소 동등 비교(`==`)
  - `Dict`: 키 존재 여부 (`TabooKeyError` 대상 타입은 오류 대신 `soft` 반환)
  - `Harem`: 요소 포함 여부
  - `String` / `Scar`: 부분 문자열 포함 여부 (왼쪽 피연산자도 반드시 `String`이어야 함)
- **`fits` 타입 검사**:
  - `x fits Number`, `x fits String`, `x fits Dry`, `inst fits Host`, `inst fits Greeter`, `err fits HardLimitError`처럼 오른쪽에 `Type`, `ErrorType`, `Role`, `Contract`를 둘 수 있습니다.
- **롤플레이 (`as` 및 타입 생성자 호출, 명시적 형변환)**:
  - 대상 타입은 `String`, `Number`, `Bool`, `List`, `Harem` 5종을 지원합니다.
  - **`expr as Type`** 또는 **`Type(expr)`** 형태로 변환할 수 있습니다(인자 없이 `Number()`, `String()`, `Bool()`, `List()`, `Harem()` 호출 시 각각 `0`, `""`, `soft`, `[]`, `harem()` 반환).
  - `as`는 `**`·단항 연산자보다 우선순위가 낮으므로 `("2" as Number) ** 3`처럼 괄호를 쓰거나, 우선순위 충돌이 없는 타입 호출 `Number("2") ** 3`을 사용하세요. `Number`, `String` 등은 일급 객체이므로 `["1", "2"].dress_up(Number)`처럼 고차 함수에도 바로 넘길 수 있습니다.
  - 예: `"42" as Number` / `Number("42")`, `10 as String` / `String(10)`, `"abc" as List` (`["a", "b", "c"]`), `{"a": 1} as Harem` (`harem(["a"])`).
  - > **지원 중단 예정 (Deprecated):** 기존 `roleplay_as` 키워드도 하위 호환을 위해 계속 동작하지만, 향후 메이저 버전에서 제거될 수 있습니다. 신규 코드에서는 `as` 또는 타입 호출을 사용하세요.

### 복합 대입과 `harder` / `gentler`
- 복합 대입: `+=`, `-=`, `*=`, `/=`, `~/=`, `%=`, `**=`, `&=`, `|=`, `^=`, `<<=`, `>>=`
- 증감 문장: `target harder` (+1), `target gentler` (-1) — 변수, 리스트 요소, `Dict` 항목(`d["k"] harder`), `role` 가변 필드, 가변 `freeuse` 정적 필드(`Counter.created harder`)에 사용할 수 있으며 현재 값이 숫자(`Number`)여야 합니다.

---

## 7. 기본 입출력 및 유틸 내장 함수

모든 전역 내장 함수는 `chastity` 상수로 보호됩니다.

| 함수 | 설명 | 비고 |
| --- | --- | --- |
| `moan(*args)` | 공백으로 구분해 표준 출력(`stdout`) | `@gag` 스코프 안에서는 음소거됨 |
| `whimper(*args)` | `[whimper] ...` 접두어로 표준 에러(`stderr`) 출력 | `@gag` 영향을 받지 않음 |
| `whisper(*args)` | `[whisper] ...` 접두어로 표준 출력(`stdout`) | `-q` / `--quiet` 플래그 시 숨김 |
| `swallow(prompt="")` | 프롬프트 출력 후 표준 입력(`stdin`) 한 줄을 `String`으로 반환 | EOF 시 `LustRuntimeError` |
| `refractory(ms)` | 지정한 밀리초(`ms >= 0`) 동안 대기 | 음수·비유한값 시 `LustTypeError` |
| `taste(x)` | 값의 런타임 타입 이름을 문자열로 반환 | `"Number"`, `"String"`, `"Bool"`, `"Dry"`, `"List"`, `"Dict"`, `"Harem"`, 인스턴스의 `role` 이름 등 |
| `swear(cond, msg=dry)` | `cond`가 Falsy면 `SwearError` 발생, Truthy면 `hard` 반환 | 단언문(assertion) |

```lustyx
foreplay {
    touch x = 7 ~/ 2
    swear(x == 3, "정수 몫 계산이 올바릅니다.")
    moan("타입:", taste(x), "| fits Number:", x fits Number)
    whisper("디버그 로그: x =", x)
} aftercare
```
