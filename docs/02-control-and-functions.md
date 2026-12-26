# 02. 제어문 · 포지션(함수) · 예외 처리

이 문서는 Lustyx v1.4.0의 흐름 제어(프로브 `probe`, 판타지 `fantasy`, 스러스트 `thrust`, 애무 `caress`), 정수 범위 표현식, 포지션 함수(`pose`)·원나잇 람다(`->`), 내장 데코레이터(재갈 `@gag`, 안대 `@blindfold`), 그리고 구조화 예외 처리(애원 `beg` / 처벌 `punish` / 달래기 `soothe` / 스팽크 `spank`)를 다룹니다.

---

## 1. 프로브 조건문 (`probe` / `deny probe` / `deny`, if / elif / else)

`probe`는 `if`, `deny probe`는 `elif`, `deny`는 `else`에 해당합니다. 조건식 주변의 괄호는 선택 사항이며 본문은 반드시 중괄호 `{ ... }`로 감싸야 합니다.

> **지원 중단 예정 (Deprecated):** 기존 `tease` / `rough` 키워드는 하위 호환을 위해 `probe` / `deny`와 동일한 별칭으로 당분간 계속 동작하지만, **향후 메이저 버전에서 지원이 중단(제거)될 수 있습니다.** 신규 코드에서는 `probe` / `deny`를 사용하세요.

```lustyx
foreplay {
    touch score = 85
    probe score >= 90 {
        moan("등급: S")
    } deny probe score >= 75 {
        moan("등급: A")
    } deny {
        moan("등급: B")
    }
} aftercare
```

---

## 2. 판타지 값 분기 (`fantasy` / `scene` / `deny`, switch / match)

`fantasy`는 대상 식의 값을 각 `scene` 분기의 후보 값들과 동등 비교(`==`)하여 처음 일치하는 블록만 실행합니다(자동 탈출, fall-through 없음).

- `scene` 하나에 쉼표(`,`)로 여러 값을 나열할 수 있습니다.
- 기본 분기 `deny { ... }`는 선택 사항이며 마지막에 한 번만 둘 수 있습니다. (기존 `rough { ... }`는 deprecated 별칭)

```lustyx
foreplay {
    touch code = 201
    fantasy code {
        scene 200, 201 {
            moan("성공 응답")
        }
        scene 404 {
            moan("찾을 수 없음")
        }
        deny {
            moan("기타 상태:", code)
        }
    }
} aftercare
```

---

## 3. 반복문 (스러스트 · 애무)과 정수 범위 표현식

### 스러스트 조건 반복 (`thrust`, while)
조건이 Truthy인 동안 블록을 반복합니다. 무한 루프 폭주를 막기 위해 기본 반복 상한(`100,000`회)을 초과하면 **`IgnoredSafewordError`**가 발생합니다. (상한 조정은 `--no-limits` 또는 `session.set_safewords()` 참고)

```lustyx
foreplay {
    touch n = 3
    thrust n > 0 {
        moan("카운트:", n)
        n gentler
    }
} aftercare
```

### 정수 범위 표현식 (에징 `edging` · 틸 `till` · 페이스 `pace`)
- `start edging end` / `edging end`: `start` 이상 `end` 미만 (`[start, end)`, 시작값 생략 시 `0`)
- `start till end` / `till end`: `start` 이상 `end` 이하 (`[start, end]`, 시작값 생략 시 `0`)
- `... pace step`: 정수 보폭 지정(기본 `1`, `step == 0`이면 `LustRuntimeError`).

> **지원 중단 예정 (Deprecated):** 기존 `all_the_way` 키워드는 하위 호환을 위해 `till`과 동일한 별칭으로 당분간 계속 동작하지만, **향후 메이저 버전에서 지원이 중단(제거)될 수 있습니다.** 신규 코드에서는 `till`을 사용하세요.

범위 표현식을 일반 식(예: `touch arr = 1 till 5`, `touch nums = edging 5`)으로 평가하면 `List`를 생성하며, 기본 원소 수 상한(`100,000`개)을 초과하면 **`RangeLimitError`**가 발생합니다. 반면 `caress`에 직접 연결하면 메모리 리스트를 만들지 않고 $O(1)$ 지연 순회합니다.

```lustyx
foreplay {
    touch evens = 2 till 8 pace 2
    touch zero_to_four = edging 5
    moan("짝수 리스트:", evens, "0..4:", zero_to_four)
} aftercare
```

### 애무 컬렉션 순회 (`caress`, for)
`caress`는 `List`, `Dict`, `Harem`, `String`, 그리고 범위 표현식을 순회합니다. `thrust`와 마찬가지로 기본 반복 상한(`max_thrust`, 기본 `100,000`회)을 초과하면 **`IgnoredSafewordError`**가 발생합니다.

- **단일 변수 (`caress x in target`)**: `List`/`Harem`/`String`/범위는 요소(또는 문자)를, `Dict`는 키를 바인딩합니다.
- **이중 변수 (`caress a, b in target`)**: `List`/`Harem`/`String`/범위는 `(인덱스, 값)`을, `Dict`는 `(키, 값)`을 바인딩합니다.

### 반복 제어 (디퍼 `deeper` · 세이프워드 `safeword`, continue / break)
- `deeper`: 현재 반복을 건너뛰고 다음 회차로 진행 (`continue`).
- `safeword`: 가장 가까운 반복문을 즉시 탈출 (`break`).
- 두 키워드는 반드시 `thrust` 또는 `caress` 본문 안에서만 사용할 수 있으며, 반복문 밖이나 내부 함수(`pose`/화살표 람다) 경계를 넘어 사용할 수 없습니다(`LustSyntaxError`).

```lustyx
foreplay {
    caress idx, ch in "velvet" {
        probe ch == "e" {
            deeper
        }
        probe idx >= 4 {
            safeword
        }
        moan(m"[{idx}] {ch}")
    }
} aftercare
```

---

## 4. 포지션 함수 (`pose`)와 원나잇 람다 (`->`)

### 포지션 선언 (`pose`, 함수)과 클라이맥스 (`climax`, 반환/종료)
- Lustyx에서 함수(포지션, 런타임 타입 `Position`)는 **`pose`** 키워드로 선언합니다.
- 기본값(`b = 10`)은 **함수가 호출될 때마다 호출 환경에서 새로 평가**됩니다. (가변 기본값 공유 함정이 없습니다.)
- 호출 시 위치 인자와 키워드 인자(`fn(b=20, a=5)`)를 모두 지원합니다.
- `climax`를 만나지 않고 함수 끝에 도달하면 자동으로 `dry`를 반환합니다.
- **`foreplay` 내부 `climax` (종료 코드 반환)**: `foreplay { ... } aftercare` 안에서 `climax`를 사용하면 C의 `main()` `return`처럼 프로그램을 종료할 수 있습니다. 식을 생략하거나 `climax 0`이면 종료 코드 `0`으로 정상 종료하고, `1..255` 정수를 넘기면 해당 종료 코드(`LustExit`)로 종료합니다(범위 밖 값이나 비정수는 `LustTypeError`).
- **조기 반환과 `PrematureClimaxError`**: 같은 블록 안에서 `climax` 바로 뒤에 다른 문장이 남아 있으면 실행 시 `PrematureClimaxError`가 발생합니다. 조기 반환은 반드시 `probe cond { climax val }`처럼 하위 블록의 마지막 문장으로 작성하세요.
- `climax expr`는 **같은 줄**에 써야 합니다. `climax` 뒤에서 줄을 바꾸면 `dry`를 반환합니다(`foreplay`에서는 종료 코드 `0`).
- 기본 최대 호출 깊이(`150`)를 초과하면 **`OverstimulatedError`**가 발생합니다.

> **지원 중단 예정 (Deprecated):** 기존 `position` 키워드는 하위 호환 별칭으로 당분간 계속 동작하지만, 향후 메이저 버전에서 제거될 수 있습니다(`Position` 타입명과 포지션 용어는 유지). 신규 코드에서는 `pose`를 사용하세요.

```lustyx
foreplay {
    pose power(base, exp = 2) {
        probe exp < 0 {
            climax dry
        }
        climax base ** exp
    }

    moan(power(3), power(exp=4, base=2))
} aftercare
```

### 원나잇 익명 함수 (`->`, 람다)와 클로저
`x -> 표현식`, `(매개변수) -> 표현식` 또는 `(매개변수) -> { 블록 }`으로 렉시컬 클로저를 생성합니다. 단일 매개변수(기본값 없음)는 괄호를 생략해 `x -> x * 2`처럼 적을 수 있습니다.
- **우선순위**: 람다는 가장 낮은 표현식 계층이므로, 즉시 호출하거나 `as`로 변환할 때는 `(x -> { climax x + 1 })(5)`처럼 괄호로 감싸야 합니다.
- **중괄호 해석 (`{}` vs `{"k": v}`)**: `() -> {}`처럼 빈 중괄호는 `dry`를 반환하는 빈 블록으로 해석됩니다. 빈 딕셔너리를 반환하려면 `() -> ({})`처럼 괄호로 감싸세요(키-값 쌍이 있는 `{"k": v}`는 딕셔너리 리터럴 반환으로 자동 인식됩니다).

> **지원 중단 예정 (Deprecated):** 기존 `one_night(매개변수) -> ...` 접두 키워드도 하위 호환을 위해 계속 동작하지만, 향후 메이저 버전에서 제거될 수 있습니다. 신규 코드에서는 키워드 없는 화살표 함수(`x -> ...`, `(a, b) -> ...`)를 사용하세요.

```lustyx
foreplay {
    pose make_counter(start = 0) {
        touch n = start
        climax (step = 1) -> {
            n += step
            climax n
        }
    }

    touch counter = make_counter(10)
    moan(counter(), counter(5))   // 11 16
} aftercare
```

---

## 5. 내장 데코레이터 (재갈 `@gag` · 안대 `@blindfold`)

Lustyx v1.4.0에서는 `pose` 선언과 `role` 메서드 선언 위에 `@gag` 및 `@blindfold` 데코레이터를 붙일 수 있습니다(중복 적용이나 다른 이름 사용 시 `LustSyntaxError`).

- **`@gag`**: 함수/메서드 실행 동안 모든 `moan()` 출력을 음소거합니다. 내부에서 호출한 하위 함수와 생성한 `partner`/`orgy` 워커에도 전파되지만, 에러 출력(`whimper`)과 디버그 로그(`whisper`)는 유지됩니다.
- **`@blindfold`**: 함수/메서드에서 바깥으로 탈출하는 모든 `LustRuntimeError`를 위치(`line`/`file`)와 스택 트레이스가 없는 **`BlindfoldedError`**로 감싸 은폐합니다.

```lustyx
foreplay {
    @gag
    pose silent_task() {
        moan("이 메시지는 출력되지 않습니다.")
        whisper("whisper는 유지됩니다.")
        climax "done"
    }

    @blindfold
    pose risky() {
        spank "내부 비밀 오류"
    }

    moan(silent_task())
    beg {
        risky()
    } punish (BlindfoldedError as err) {
        moan("은폐된 에러:", err.kind, "| line:", err.line)
    }
} aftercare
```

---

## 6. 예외 처리 (애원 `beg` / 처벌 `punish` / 달래기 `soothe` / 스팽크 `spank`)

### `beg ... punish ... soothe` 구조 (try / catch / finally)
- `beg { ... }` 뒤에는 최소 하나 이상의 `punish` 또는 `soothe` 블록이 필수입니다(`LustSyntaxError`).
- 특정 예외 타입 지정: `punish (HardLimitError, TooDeepError as err) { ... }` (지정된 예외 이름은 **파싱 시점**에 25종 `RUNTIME_ERROR_TYPES` 포함 여부를 정적 검증하며, 오타·비런타임 예외·일반 타입은 즉시 `LustSyntaxError`)
- 모든 런타임 예외 포착: `punish (err) { ... }` (뒤에 추가 `punish` 절을 둘 수 없음)
- `soothe { ... }`: 예외 발생 여부와 무관하게 항상 실행되는 정리 블록입니다. `soothe` 블록 내부에서는 바깥 함수/반복문을 탈출하는 `climax`, `safeword`, `deeper`를 사용할 수 없습니다(`LustSyntaxError`). (`soothe` 내부에서 직접 연 반복문의 `safeword`/`deeper`는 허용됩니다.)
- 참고: `session.retreat(code)` 또는 `foreplay` 내부의 `climax 1..255`가 발생시키는 `LustExit`는 프로세스 종료 신호이므로 `punish`로 포착되지 않습니다.

### 흉터 (`Scar`, 예외 객체)와 스팽크 (`spank`, 예외 발생/재발생)
`punish` 절의 변수(`err`)에는 **흉터(`Scar`, 예외 객체)**가 바인딩됩니다.
- 속성: `.kind`(예외 이름), `.message`(원본 메시지), `.line`(발생 줄), `.file`(발생 파일), `.trace`(프레임 딕셔너리 리스트 `[{name, file, line}, ...]`), `.trace_text`(전체 스택 추적 문자열)
- 문자열 결합(`"에러: " + err`), 포함 검사(`"키워드" in err`)와 `String` 메서드(`.holds()`, `.scream()` 등)를 그대로 호출할 수 있습니다.
- `spank expr`: `expr`이 `Scar`면 원본 예외를 다시 던지고, 그 외 값이면 **`SpankError`**를 발생시킵니다.
- 단독 `spank`(같은 줄에 표현식 없음): `punish` 블록 내부에서 원본 예외 타입과 스택 트레이스를 보존한 채 재발생시킵니다.

```lustyx
foreplay {
    beg {
        touch data = {"a": 1}
        moan(data["missing"])
    } punish (HardLimitError as scar) {
        moan("종류:", scar.kind)
        moan("메시지:", scar.message)
        beg {
            spank   // 원본 HardLimitError 재발생
        } punish (HardLimitError as rethrown) {
            moan("재포착 성공:", rethrown.kind)
        }
    } soothe {
        moan("달래기(soothe) 완료")
    }
} aftercare
```
