# 06. 모듈 (`invite`) & 표준 라이브러리

Lustyx v1.2.3은 파일 기반 모듈 로딩(`invite` / `from ... invite`), 최상위 비공개(`locked`), 그리고 4종의 내장 표준 모듈을 제공합니다.

---

## 1. 초대 모듈 시스템 (`invite`, `from ... invite`, `locked`)

### 모듈 가져오기
- **`invite "경로" [as 별칭]`**:
  - 모듈을 불러와 현재 스코프에 `chastity` 상수로 `Module` 객체를 바인딩합니다.
  - `as 별칭`을 생략하면 파일명의 스템(또는 표준 모듈 이름)을 사용합니다. (별칭으로 쓸 수 없는 파일명이나 키워드라면 `ModuleInviteError`가 발생하므로 `as`로 지정하세요.)
- **`from "경로" invite 심볼1, 심볼2 as 별칭`**:
  - 지정한 멤버만 현재 스코프에 직접 바인딩합니다.
  - 괄호로 여러 줄에 나누어 쓸 수 있습니다: `from "std/pleasure" invite (PI, root,)`
  - 원본 멤버 이름이 Lustyx 키워드인 경우에는 반드시 `as 별칭`을 함께 지정해야 합니다(`LustSyntaxError`).

### 경로 탐색 · 캐싱 · 순환 참조
1. `"std/..."` 형태의 표준 모듈 캐시를 먼저 확인합니다.
2. 파일 모듈은 현재 실행 중인 파일의 디렉터리(REPL/표준 입력에서는 현재 작업 디렉터리)를 기준으로 탐색하며, 확장자가 없고 파일이 없으면 자동으로 `.lx`를 붙여 다시 찾습니다.
3. 찾지 못하면 **`ModuleInviteError`**, 모듈 파일 내 문법 오류가 있으면 **`ModuleInviteError`**가 발생합니다.
4. 동일 모듈은 절대 경로 기준으로 캐싱되어 한 번만 실행되며, 순환 임포트(`a.lx` → `b.lx` → `a.lx`) 감지 시 **`CircularInviteError`**가 발생합니다.

### 최상위 비공개(`locked`), 모듈 `foreplay` 건너뛰기 & 호스트 가드
- 모듈 파일의 `foreplay` 바깥 최상위 레벨에서 `touch`, `chastity`, `pose`, `@gag`/`@blindfold pose`, `dom`/`role`, `contract` 앞에 `locked`를 붙이면 외부에서 `mod.이름` 또는 `from ... invite 이름`으로 접근할 수 없습니다(**`BoundaryViolationError`**). (`foreplay` 내부에서 `locked`를 쓰면 `LustSyntaxError`가 발생합니다.)
- 모듈 파일에는 `foreplay` 블록이 없어도 되며, 자가 테스트·데모용으로 `foreplay { ... } aftercare`가 들어 있더라도 `invite`로 불러올 때는 실행하지 않고(`NoAftercareWarning` 경고도 없이) 자동으로 건너뜁니다.
- `chamber.is_host()`는 **정의 파일 기준**(Python `__name__ == "__main__"` 방식)으로, 진입 스크립트 파일에 정의된 코드가 실행 중이면 `hard`, `invite`된 모듈 파일에 정의된 코드가 실행 중이면(메인에서 호출되어도) `soft`를 반환합니다.
- 모듈 최상위 `pose` 선언(및 `locked pose`)도 호이스팅되어 상호 재귀 및 앞선 최상위 초기화 식에서 호출할 수 있습니다.

```lustyx
foreplay {
    from "std/pleasure" invite (PI, smooth)
    invite "std/chamber" as ch

    probe ch.is_host() {
        moan("직접 실행 중! PI =", smooth(PI, 3))
    }
} aftercare
```

---

## 2. 표준 모듈 1: `std/pleasure` (수학 & 무작위)

상수 3종과 함수 14종을 제공합니다.

### 상수
- `PI`: 원주율 $\pi$
- `E`: 자연상수 $e$
- `GOLDEN_RATIO`: 황금비 $\frac{1 + \sqrt{5}}{2}$

### 함수
| 함수 | 설명 | 비고 |
| --- | --- | --- |
| `bare(x)` | 절댓값 `|x|` | 숫자 전용 |
| `root(x)` | 제곱근 $\sqrt{x}$ | `x < 0` 시 `LustRuntimeError` |
| `escalate(x, y)` | 거듭제곱 $x^y$ (`Float`) | 수학 오류 시 `LustRuntimeError` |
| `floor_me(x)` | 내림 정수 | |
| `ceiling(x)` | 올림 정수 | |
| `smooth(x[, digits])` | 반올림 (`digits` 생략 시 정수, 지정 시 소수 자릿수) | `digits`는 정수 |
| `bottom(*nums \| list)` | 최솟값 | 빈 리스트 시 `DryCollectionError` |
| `peak(*nums \| list)` | 최댓값 | 빈 리스트 시 `DryCollectionError` |
| `restrain(v, lo, hi)` | `v`를 `[lo, hi]` 구간으로 클램프 | `lo > hi` 시 `LustRuntimeError` |
| `wave(x)` | $\sin(x)$ (라디안) | |
| `rhythm(x)` | $\cos(x)$ (라디안) | |
| `whim()` | `[0.0, 1.0)` 균일 난수 실수 | |
| `roulette(a, b)` | `a <= n <= b` 정수 난수 | `a > b` 시 `LustRuntimeError` |
| `pick(list)` | 리스트에서 무작위 요소 1개 선택 | 빈 리스트 시 `DryCollectionError` |

```lustyx
foreplay {
    invite "std/pleasure" as p
    moan("근:", p.root(16), "| 클램프:", p.restrain(150, 0, 100))
    moan("최대:", p.peak([3, 9, 2]), "| 선택:", p.pick(["red", "velvet"]))
} aftercare
```

---

## 3. 표준 모듈 2: `std/afterglow` (날짜 & 시간)

12개의 시간·날짜 유틸리티 함수를 제공합니다.

| 함수 | 반환 타입 | 설명 |
| --- | --- | --- |
| `pulse()` | `Number` | 현재 Unix Epoch 초(float) |
| `pulse_ms()` | `Number` | 현재 Unix Epoch 밀리초(int) |
| `stamp()` | `String` | 현재 로컬 시각 ISO-8601 문자열 (`YYYY-MM-DDTHH:MM:SS`) |
| `is_after_hours()` | `Bool` | 현재 로컬 시각이 22시 이상이거나 5시 미만이면 `hard` |
| `lingered_ms(start_ms)` | `Number` | 현재 `pulse_ms()`와 `start_ms`의 경과 밀리초 차이 |
| `moment()` | `Dict` | 현재 로컬 날짜·시각 딕셔너리 (`year`, `month`, `day`, `hour`, `minute`, `second`, `weekday`, `iso`, `epoch`) |
| `world_moment()` | `String` | 현재 UTC ISO-8601 문자열 (끝에 `"Z"`) |
| `dress_time(val, fmt="%Y-%m-%d %H:%M:%S")` | `String` | epoch 숫자, ISO 문자열 또는 `moment()` 딕셔너리를 `strftime` 서식으로 포맷 |
| `read_time(text, fmt=dry)` | `Dict` | ISO 문자열(또는 `fmt` 지정 시 `strptime` 파싱)을 `moment()` 형식 딕셔너리로 변환 |
| `drift(val, delta)` | `String` | `delta` 딕셔너리(`weeks`, `days`, `hours`, `minutes`, `seconds`, `milliseconds`)만큼 더하거나 뺀 ISO 문자열 |
| `gap(a, b)` | `Dict` | 두 시각 `a - b`의 차이를 `{"seconds", "minutes", "hours", "days"}` 딕셔너리로 반환 |
| `mark_date(year, month, day, hour=0, minute=0, second=0)` | `Dict` | 지정한 정수 날짜·시각의 딕셔너리 생성 |

```lustyx
foreplay {
    invite "std/afterglow" as ag
    touch d = ag.mark_date(2026, 12, 25, 21, 30, 0)
    touch next_day = ag.drift(d, {"days": 1, "hours": 2})
    moan("포맷:", ag.dress_time(next_day, "%Y/%m/%d %H:%M"))
    moan("차이(시간):", ag.gap(next_day, d)["hours"])
} aftercare
```

---

## 4. 표준 모듈 3: `std/pillowtalk` (JSON 직렬화 · 역직렬화)

JSON 변환 전용 모듈이며 변환 실패 시 **`PillowtalkError`**가 발생합니다.

- **`murmur(value, indent=dry, sort_keys=soft)`**: Lustyx 값(`Number`, `String`, `Bool`, `dry`, `List`, 키가 `String`인 `Dict`)을 JSON 문자열로 직렬화합니다.
  - `indent`는 `dry` 또는 `0~64` 사이의 정수여야 합니다.
  - `NaN`/`Infinity`, 순환 참조 컬렉션, 문자열이 아닌 딕셔너리 키, 직렬화 불가 객체(`Harem`, `Role` 인스턴스 등)는 `PillowtalkError`가 발생합니다.
- **`decipher(text)`**: JSON 문자열을 Lustyx 값(`Dict`는 `LustDict`, 배열은 `LustList`)으로 파싱합니다.
  - 비표준 JSON 상수(`NaN`, `Infinity`, `-Infinity`)나 잘못된 JSON 문법은 `PillowtalkError`가 발생합니다.

```lustyx
foreplay {
    invite "std/pillowtalk" as pt
    touch payload = {"room": "Velvet", "vip": hard, "tags": ["a", "b"]}
    touch raw_json = pt.murmur(payload, indent=2, sort_keys=hard)
    moan(raw_json)
    touch parsed = pt.decipher(raw_json)
    moan("복원:", parsed["room"], parsed["tags"])
} aftercare
```

---

## 5. 표준 모듈 4: `std/chamber` (CLI · 환경 · 런타임 제어)

12개의 실행 환경 제어 함수를 제공합니다.

| 함수 | 반환/동작 | 설명 |
| --- | --- | --- |
| `whispers()` | `List` | 스크립트에 전달된 CLI 인자 리스트 |
| `entry_letter()` | `String` 또는 `dry` | 실행 중인 메인 스크립트 파일의 절대 경로 (`-c`/REPL/stdin에서는 `dry`) |
| `scent(name, default=dry)` | `String` 또는 `default` | 환경 변수 `name` 조회 |
| `all_scents()` | `Dict` | 현재 프로세스 환경 변수 전체 복사본 |
| `infuse_scent(name, value)` | `String` | 환경 변수 설정 후 `value` 반환 |
| `clear_scent(name)` | `Bool` | 환경 변수 삭제 후 존재했으면 `hard`, 없었으면 `soft` |
| `bed()` | `String` | 실행 플랫폼 (`"windows"`, `"linux"`, `"macos"`, Pyodide에서는 `"web"`) |
| `edition()` | `String` | 인터프리터 버전 (`"1.2.3"`) |
| `is_host()` | `Bool` | 정의 파일이 진입 스크립트면 `hard`, `invite`된 모듈 파일이면 `soft` |
| `retreat(code=0)` | 즉시 종료 | `0~255` 종료 코드로 `LustExit` 발생 (`punish`로 포착 불가) |
| `safewords()` | `Dict` | 현재 실행 상한 `{"max_thrust", "max_depth", "max_range"}` 반환 |
| `set_safewords(cfg)` | `Dict` | `{"max_thrust": N\|dry, "max_depth": 1..500, "max_range": N\|dry}` 갱신 후 새 상한 반환 |

```lustyx
foreplay {
    invite "std/chamber" as ch
    moan("버전:", ch.edition(), "| 플랫폼:", ch.bed(), "| 호스트:", ch.is_host())
    moan("CLI 인자:", ch.whispers())
} aftercare
```
