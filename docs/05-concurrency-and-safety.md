# 05. 동시성 (`Cuffs` · `Partner` · `Orgy`) & 안전장치

Lustyx v1.4.0은 뮤텍스 락, 단일 백그라운드 워커, 스레드 풀을 언어 차원에서 내장합니다.

---

## 1. 동시성 실행 모델 (네이티브 스레드 & 웹 Pyodide 폴백)

- **네이티브 환경 (Windows / Linux / macOS)**: `partner()`와 `orgy()`는 Python `threading.Thread` 기반의 데몬 워커 스레드에서 실제로 병렬 실행됩니다.
- **웹 브라우저 환경 (Pyodide / Emscripten)**: OS 스레드를 만들 수 없는 싱글스레드 환경(`sys.platform == "emscripten"`)에서는 인터프리터가 자동으로 **지연 순차 실행(deferred execution)**으로 폴백합니다. 즉, `.finish()` 호출 시점에 예약된 작업이 안전하게 실행·수집되므로 동일한 `.lx` 동시성 코드가 CLI와 웹 플레이그라운드 모두에서 동작합니다.
- **컨텍스트 전파**: 워커 생성 시 호출자의 `@gag` 상태, 파일 스택, 모듈 깊이, 인클로징 `role` 컨텍스트가 워커로 전달됩니다.

---

## 2. 수갑 (`cuffs()`, 뮤텍스 락)

`cuffs()`는 데드락과 타임아웃을 감지하는 상호 배제 락(`Cuffs`)을 생성합니다.

- **`tie_up(timeout=2.0)`**: 잠금을 획득합니다. `timeout`은 `0` 이상의 유한한 초(seconds) 단위 숫자입니다.
  - 동일 스레드가 이미 자신이 소유한 `cuffs`를 다시 잠그려 하면 **즉시 `TangledBondageError`**(Self-Deadlock)가 발생합니다.
  - 지정한 `timeout` 안에 다른 스레드가 풀지 않아 잠금을 얻지 못하면 **`TangledBondageError`**가 발생합니다.
- **`untie()`**: 잠금을 해제합니다.
  - 잠겨 있지 않거나 다른 스레드가 소유한 `cuffs`를 풀려 하면 **`TangledBondageError`**가 발생합니다.

```lustyx
foreplay {
    touch lock = cuffs()
    touch shared = [0]

    pose bump(n) {
        caress _ in edging n {
            lock.tie_up(2.0)
            beg {
                shared[0] = shared[0] + 1
            } soothe {
                lock.untie()
            }
        }
    }

    touch p1 = partner("A", bump, 50)
    touch p2 = partner("B", bump, 50)
    p1.finish()
    p2.finish()
    moan("합계:", shared[0])   // 100
} aftercare
```

---

## 3. 파트너 (`partner`, 단일 백그라운드 워커)

`partner([name,] fn, *args, **kwargs)`는 백그라운드 데몬 스레드를 생성해 즉시 실행하고 `Partner` 객체를 반환합니다.

- `name`을 생략하면 `"partner_1"`, `"partner_2"`처럼 자동 이름이 부여됩니다. `name`은 비어 있지 않은 문자열이어야 합니다(`LustTypeError`).
- `fn`은 `pose`, 화살표 람다(`->`), 또는 바인딩된 `role` 메서드 등 호출 가능한 객체(`Position`)여야 합니다.

### `Partner` 속성 및 메서드

| 멤버 | 반환값 | 설명 |
| --- | --- | --- |
| `.name` | `String` | 워커 이름 |
| `.status` | `String` | `"active"` (실행 중), `"satisfied"` (성공 완료), `"ruined"` (예외로 실패) |
| `.is_active()` | `Bool` | 현재 실행 중인지 여부 |
| `.is_satisfied()` | `Bool` | 성공 완료 여부 |
| `.is_ruined()` | `Bool` | 예외 발생으로 실패했는지 여부 |
| `.finish(timeout=dry)` | 작업 반환값 | 완료될 때까지 대기 후 반환값 반환 (`timeout`은 초 단위 숫자 또는 `dry`). 타임아웃 또는 자기 자신 대기는 **`TangledBondageError`**. 워커 내부에서 에러가 발생했다면 해당 예외를 그대로 재발생 |

```lustyx
foreplay {
    pose work(label, ms) {
        refractory(ms)
        climax m"{label}:done"
    }

    touch w = partner("worker-1", work, "alpha", 10)
    moan("완료 결과:", w.finish(5.0), "| 상태:", w.status)
} aftercare
```

---

## 4. 오지 (`orgy`, 워커 스레드 풀)

`orgy(n_or_names=2)`는 여러 `partner` 스레드가 작업 큐를 공유해 처리하는 고정 크기 스레드 풀(`Orgy`)을 생성합니다.

- 인자로 `1` 이상의 정수(예: `orgy(4)`, 최대 `256`명 — 초과 시 `LustRuntimeError`) 또는 비어 있지 않은 파트너 이름 리스트(예: `orgy(["Luna", "Aria"])`, 최대 `256`명)를 전달할 수 있습니다.

### `Orgy` 속성 및 메서드

| 멤버 | 반환값 | 설명 |
| --- | --- | --- |
| `.partners` | `List` | 풀에 소속된 파트너 이름 리스트 |
| `.depth()` | `Number` | 풀 크기(워커 수) |
| `.dispatch(fn, *args, **kwargs)` | `dry` | 작업 큐에 비동기 작업 등록 (이미 `finish()`된 풀에 호출 시 `LustRuntimeError`) |
| `.finish(timeout=dry)` | `List` | 등록된 모든 작업이 끝날 때까지 대기한 뒤 **등록 순서대로** 결과 리스트 반환. 타임아웃·자기대기 시 **`TangledBondageError`**, 작업 중 에러가 있었다면 첫 번째 실패 예외를 재발생 |

```lustyx
foreplay {
    touch pool = orgy(["Luna", "Aria"])
    caress x in 1 till 4 {
        pool.dispatch(v -> v * v, x)
    }
    touch results = pool.finish(5.0)
    moan("파트너:", pool.partners, "| 결과:", results)   // [1, 4, 9, 16]
} aftercare
```

---

## 5. 런타임 안전장치 & 실행 상한

무한 루프나 과도한 메모리 할당으로부터 인터프리터를 보호하기 위해 기본 상한이 설정되어 있습니다.

| 보호 대상 | 기본 상한 | 초과 시 예외 | 조정 방법 |
| --- | --- | --- | --- |
| `thrust` / `caress` 반복 및 `smut.skim()` 줄 수 | `100,000`회 | `IgnoredSafewordError` | `--max-thrust N` (`0` 무제한), `--no-limits`, `session.set_safewords()` |
| 범위 표현식 리스트 크기 | `100,000`개 | `RangeLimitError` | `--max-range N` (`0` 무제한), `--no-limits`, `session.set_safewords()` (`caress` 직결 시 상한 미적용) |
| 함수·메서드 호출 깊이 | `150` (최대 `500`) | `OverstimulatedError` | `--max-depth N` (`1~500`), `--no-limits` (`500`), `session.set_safewords()` |
| 비트 시프트(`<<`) / 정수 `**` | `100,000`비트 | `LustRuntimeError` | 고정 안전 상한 |
| `String.pant(n)` 결과 길이 | `10,000,000`자 | `LustRuntimeError` | 고정 안전 상한 |
| `orgy` 파트너 수 (`MAX_ORGY_PARTNERS`) | `256`명 | `LustRuntimeError` | 고정 안전 상한 |
| `smut.devour` / `read_pages` / `skim` 줄 크기 | `10MB` | `SmutError` | 고정 안전 상한 |

```lustyx
foreplay {
    invite "std/session" as s
    moan("현재 상한:", s.safewords())
    s.set_safewords({"max_thrust": 200000, "max_depth": 250})
    moan("변경 후:", s.safewords())
} aftercare
```
