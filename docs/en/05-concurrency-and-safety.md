# 05. Concurrency (`Cuffs` · `Partner` · `Orgy`) & Safety Limits

Lustyx v1.4.0 includes built-in mutex locks, single background workers, and worker thread pools directly in the language runtime.

---

## 1. Execution Model (Native Threads & Browser Pyodide Fallback)

- **Native Platforms (Windows / Linux / macOS)**: `partner()` and `orgy()` run concurrently on Python `threading.Thread` daemon worker threads.
- **Browser Environment (Pyodide / Emscripten)**: In single-threaded WASM (`sys.platform == "emscripten"`), the interpreter core automatically falls back to **deferred sequential execution** when `.finish()` is called — meaning the exact same `.lx` concurrency code runs seamlessly in both CLI and the Web Playground.
- **Context Propagation**: Spawning a worker inherits the caller's `@gag` state, file stack, module depth, and enclosing `role` context.

---

## 2. Mutex Lock (`cuffs()`)

`cuffs()` creates a mutual-exclusion lock (`Cuffs`) with built-in self-deadlock and timeout detection.

- **`tie_up(timeout=2.0)`**: Acquires the lock. `timeout` must be a finite number `>= 0` (in seconds).
  - Attempting to re-lock a `cuffs` already owned by the same thread immediately raises **`TangledBondageError`** (self-deadlock).
  - Failing to acquire the lock within `timeout` raises **`TangledBondageError`**.
- **`untie()`**: Releases the lock.
  - Calling `untie()` when unlocked or owned by another thread raises **`TangledBondageError`**.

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
    moan("Total:", shared[0])   // 100
} aftercare
```

---

## 3. Single Background Worker (`partner`)

`partner([name,] fn, *args, **kwargs)` starts a background daemon worker immediately and returns a `Partner` handle.

- Omitting `name` auto-assigns `"partner_1"`, `"partner_2"`, etc. Explicit names must be non-empty Strings (`LustTypeError`).
- `fn` must be callable (`Position`: `pose`, arrow lambda `->`, or bound `role` method).

### `Partner` Properties & Methods

| Member | Returns | Description |
| --- | --- | --- |
| `.name` | `String` | Worker name |
| `.status` | `String` | `"active"` (running), `"satisfied"` (completed cleanly), or `"ruined"` (failed with error) |
| `.is_active()` | `Bool` | Whether the worker is still running |
| `.is_satisfied()` | `Bool` | Whether the worker succeeded without error |
| `.is_ruined()` | `Bool` | Whether the worker failed with an error |
| `.finish(timeout=dry)` | Task return value | Waits for completion and returns the result (`timeout` in seconds or `dry`). Timeout or self-wait raises **`TangledBondageError`**; worker exceptions are re-raised as-is |

```lustyx
foreplay {
    pose work(label, ms) {
        refractory(ms)
        climax m"{label}:done"
    }

    touch w = partner("worker-1", work, "alpha", 10)
    moan("Result:", w.finish(5.0), "| Status:", w.status)
} aftercare
```

---

## 4. Worker Thread Pool (`orgy`)

`orgy(n_or_names=2)` creates a fixed-size worker pool (`Orgy`) where multiple `partner` threads pull tasks from a shared queue.

- Accepts an integer `>= 1` (e.g., `orgy(4)`, max `256` — exceeding raises `LustRuntimeError`) or a non-empty List of partner names (e.g., `orgy(["Luna", "Aria"])`, max `256`).

### `Orgy` Properties & Methods

| Member | Returns | Description |
| --- | --- | --- |
| `.partners` | `List` | List of partner names in the pool |
| `.depth()` | `Number` | Pool size (number of workers) |
| `.dispatch(fn, *args, **kwargs)` | `dry` | Enqueues a task (calling after `finish()` raises `LustRuntimeError`) |
| `.finish(timeout=dry)` | `List` | Waits for all queued tasks and returns results **in dispatch order**. Timeout or self-wait raises **`TangledBondageError`**; if any task failed, re-raises the first error |

```lustyx
foreplay {
    touch pool = orgy(["Luna", "Aria"])
    caress x in 1 till 4 {
        pool.dispatch(v -> v * v, x)
    }
    touch results = pool.finish(5.0)
    moan("Partners:", pool.partners, "| Results:", results)   // [1, 4, 9, 16]
} aftercare
```

---

## 5. Runtime Safety Limits (`safewords`)

Default safety limits protect the interpreter against infinite loops and excessive memory usage:

| Limit | Default | Error on Exceed | How to Adjust |
| --- | --- | --- | --- |
| `thrust` / `caress` iterations & `smut.skim()` lines | `100,000` | `IgnoredSafewordError` | `--max-thrust N` (`0` = unlimited), `--no-limits`, `session.set_safewords()` |
| Range expression List size | `100,000` | `RangeLimitError` | `--max-range N` (`0` = unlimited), `--no-limits`, `session.set_safewords()` (not applied when streaming directly in `caress`) |
| Function / method call depth | `150` (max `500`) | `OverstimulatedError` | `--max-depth N` (`1`-`500`), `--no-limits` (`500`), `session.set_safewords()` |
| Bit shift (`<<`) / integer `**` | `100,000` bits | `LustRuntimeError` | Fixed safety cap |
| `String.pant(n)` output length | `10,000,000` chars | `LustRuntimeError` | Fixed safety cap |
| `orgy` partner count (`MAX_ORGY_PARTNERS`) | `256` | `LustRuntimeError` | Fixed safety cap |
| `smut.devour` / `read_pages` / `skim` line size | `10MB` | `SmutError` | Fixed safety cap |

```lustyx
foreplay {
    invite "std/session" as s
    moan("Current limits:", s.safewords())
    s.set_safewords({"max_thrust": 200000, "max_depth": 250})
    moan("Updated limits:", s.safewords())
} aftercare
```
