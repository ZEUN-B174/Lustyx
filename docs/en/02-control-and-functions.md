# 02. Control Flow, Functions (`pose`) & Exceptions

This guide covers Lustyx v1.4.0 control flow (`probe`, `fantasy`, `thrust`, `caress`), integer range expressions, functions (`pose`), arrow lambdas (`->`), built-in decorators (`@gag`, `@blindfold`), and structured exception handling (`beg` / `punish` / `soothe` / `spank`).

---

## 1. Conditionals (`probe` / `deny probe` / `deny`)

`probe` corresponds to `if`, `deny probe` to `elif`, and `deny` to `else`. Parentheses around conditions are optional; bodies must be enclosed in `{ ... }`.

> **Deprecated:** Legacy `tease` and `rough` remain as aliases for `probe` and `deny`, but **may be removed in a future major version**. Use `probe` / `deny` in new code.

```lustyx
foreplay {
    touch score = 85
    probe score >= 90 {
        moan("Grade: S")
    } deny probe score >= 75 {
        moan("Grade: A")
    } deny {
        moan("Grade: B")
    }
} aftercare
```

---

## 2. Value Matching (`fantasy` / `scene` / `deny`)

`fantasy` compares the subject expression against each `scene` candidate using `==` and runs only the first matching branch (no fall-through).

- A single `scene` may list multiple comma-separated values.
- The default `deny { ... }` branch is optional and may appear at most once at the end (legacy `rough` is deprecated).

```lustyx
foreplay {
    touch code = 201
    fantasy code {
        scene 200, 201 {
            moan("Success")
        }
        scene 404 {
            moan("Not Found")
        }
        deny {
            moan("Other status:", code)
        }
    }
} aftercare
```

---

## 3. Loops (`thrust` / `caress`) and Range Expressions

### Conditional Loop (`thrust`, while)
Repeats while the condition is truthy. To prevent runaway infinite loops, exceeding the default limit (`100,000` iterations) raises **`IgnoredSafewordError`** (adjustable via `--no-limits` or `session.set_safewords()`).

```lustyx
foreplay {
    touch n = 3
    thrust n > 0 {
        moan("Count:", n)
        n gentler
    }
} aftercare
```

### Integer Range Expressions (`edging` · `till` · `pace`)
- `start edging end` / `edging end`: Half-open range `[start, end)` (omitted `start` defaults to `0`).
- `start till end` / `till end`: Inclusive range `[start, end]` (omitted `start` defaults to `0`).
- `... pace step`: Integer step size (default `1`; `step == 0` raises `LustRuntimeError`).

> **Deprecated:** Legacy `all_the_way` remains as an alias for `till`, but **may be removed in a future major version**. Use `till` in new code.

Evaluating a range as a standalone expression (e.g., `touch arr = 1 till 5`, `touch nums = edging 5`) constructs a `List` and raises **`RangeLimitError`** if it exceeds `max_range` (default `100,000`). When used directly as a `caress` iterable, however, it streams lazily in $O(1)$ memory without allocating a List.

```lustyx
foreplay {
    touch evens = 2 till 8 pace 2
    touch zero_to_four = edging 5
    moan("Evens:", evens, "0..4:", zero_to_four)
} aftercare
```

### Collection Iteration (`caress`, for)
`caress` iterates over `List`, `Dict`, `Harem`, `String`, and range expressions. Like `thrust`, exceeding `max_thrust` (default `100,000`) raises **`IgnoredSafewordError`**.

- **1-variable form (`caress x in target`)**: Binds elements (or characters) for `List`/`Harem`/`String`/ranges, and keys for `Dict`.
- **2-variable form (`caress a, b in target`)**: Binds `(index, value)` for `List`/`Harem`/`String`/ranges, and `(key, value)` for `Dict`.

### Loop Control (`deeper` / `safeword`, continue / break)
- `deeper`: Skips the remainder of the current iteration (`continue`).
- `safeword`: Immediately exits the innermost loop (`break`).
- Both are only valid inside `thrust` or `caress` bodies and cannot cross function (`pose`/lambda) boundaries (`LustSyntaxError`).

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

## 4. Functions (`pose`) and Arrow Lambdas (`->`)

### Function Declarations (`pose`) & Return/Exit (`climax`)
- Functions (runtime type `Position`) are declared with **`pose`**.
- Default parameter values (`b = 10`) are **evaluated fresh on every call** in the call environment (no mutable default-argument pitfall).
- Supports both positional and keyword arguments (`fn(b=20, a=5)`).
- Reaching the end of a function without `climax` returns `dry`.
- **`climax` inside `foreplay` (Exit Code)**: Like `return` in C's `main()`, bare `climax` or `climax 0` exits cleanly with status `0`, while `climax 1..255` exits with that code via `LustExit` (non-integers or out-of-range values raise `LustTypeError`).
- **Early Returns & `PrematureClimaxError`**: Leaving unreachable statements after `climax` in the same block raises **`PrematureClimaxError`** at runtime. Always place early returns at the end of a nested block such as `probe cond { climax val }`.
- `climax expr` must stay on the **same line**; a newline right after `climax` returns `dry` (or exit code `0` in `foreplay`).
- Exceeding the call depth limit (default `150`) raises **`OverstimulatedError`**.

> **Deprecated:** Legacy `position` remains as an alias for `pose` (`Position` remains the type name), but may be removed in a future major version. Use `pose` in new code.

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

### Arrow Lambdas (`->`) and Closures
Create lexical closures with `x -> expr`, `(params) -> expr`, or `(params) -> { block }`. A single parameter without a default value can omit parentheses (`x -> x * 2`).
- **Precedence**: Lambdas have the lowest expression precedence. Wrap them in parentheses for immediate invocation or casting: `(x -> { climax x + 1 })(5)`.
- **Braces (`{}` vs `{"k": v}`)**: Empty braces `() -> {}` parse as an empty block returning `dry`. To return an empty `Dict`, wrap it in parentheses: `() -> ({})`. Non-empty dictionary literals like `(x) -> {"k": x}` are automatically recognized as expressions.

> **Deprecated:** Legacy `one_night(params) -> ...` prefix still works for compatibility, but may be removed in a future major version. Prefer plain arrow syntax (`x -> ...`, `(a, b) -> ...`).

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

## 5. Built-in Decorators (`@gag` · `@blindfold`)

Lustyx v1.4.0 supports `@gag` and `@blindfold` on `pose` functions and `role` methods (duplicates or unknown decorator names raise `LustSyntaxError`).

- **`@gag`**: Mutes all `moan()` output during execution and propagates to nested calls as well as spawned `partner`/`orgy` workers (`whimper` and `whisper` remain active).
- **`@blindfold`**: Intercepts any `LustRuntimeError` escaping the function/method and replaces it with a **`BlindfoldedError`** stripped of line number, file, cause, and stack trace.

```lustyx
foreplay {
    @gag
    pose silent_task() {
        moan("This message is muted.")
        whisper("whisper still passes through.")
        climax "done"
    }

    @blindfold
    pose risky() {
        spank "secret internal failure"
    }

    moan(silent_task())
    beg {
        risky()
    } punish (BlindfoldedError as err) {
        moan("Hidden error:", err.kind, "| line:", err.line)
    }
} aftercare
```

---

## 6. Exception Handling (`beg` / `punish` / `soothe` / `spank`)

### `beg ... punish ... soothe` (try / catch / finally)
- Every `beg { ... }` must be followed by at least one `punish` or `soothe` block (`LustSyntaxError`).
- Typed catch: `punish (HardLimitError, TooDeepError as err) { ... }` (error type names are statically validated at parse time against the 25 `RUNTIME_ERROR_TYPES`; typos or non-runtime types raise `LustSyntaxError`).
- Catch-all: `punish (err) { ... }` (no additional `punish` clauses may follow a catch-all).
- `soothe { ... }`: Always runs regardless of errors. Escaping an enclosing function or loop via `climax`, `safeword`, or `deeper` inside `soothe` is forbidden (`LustSyntaxError`; `safeword`/`deeper` belonging to a loop opened *inside* `soothe` are allowed).
- Note: `LustExit` (from `session.retreat(code)` or `foreplay` `climax 1..255`) is a process exit signal and is not caught by `punish`.

### `Scar` (Caught Error Object) & `spank` (Raise / Re-raise)
The variable bound by `punish` receives a **`Scar`** object:
- Properties: `.kind` (error class name), `.message` (raw message), `.line` (line number), `.file` (source file), `.trace` (list of `{name, file, line}` dicts), `.trace_text` (formatted full stack trace).
- Supports String concatenation (`"Error: " + err`), substring membership (`"keyword" in err`), and String methods (`.holds()`, `.scream()`, etc.).
- `spank expr`: Re-raises the original error if `expr` is a `Scar`; otherwise raises **`SpankError`**.
- Bare `spank` (nothing else on the same line): Inside a `punish` block, re-raises the active error preserving its original type and stack trace.

```lustyx
foreplay {
    beg {
        touch data = {"a": 1}
        moan(data["missing"])
    } punish (HardLimitError as scar) {
        moan("Kind:", scar.kind)
        moan("Message:", scar.message)
        beg {
            spank   // re-raise original HardLimitError
        } punish (HardLimitError as rethrown) {
            moan("Re-caught:", rethrown.kind)
        }
    } soothe {
        moan("soothe cleanup complete")
    }
} aftercare
```
