# 06. Modules (`invite`) & Standard Library

Lustyx v1.3.1 provides file-based module loading (`invite` / `from ... invite`), top-level module privacy (`locked`), and 4 built-in standard library modules.

---

## 1. Module System (`invite`, `from ... invite`, `locked`)

### Importing Modules
- **`invite "path" [as alias]`**:
  - Loads a module and binds the `Module` object as a `chastity` constant in the current scope.
  - Omitting `as alias` uses the filename stem (or standard module name). If the stem is not a valid identifier or is a keyword, `ModuleInviteError` is raised — specify an explicit `as alias`.
- **`from "path" invite sym1, sym2 as alias`**:
  - Binds only the selected public symbols directly into the current scope.
  - Supports parenthesized multi-line lists: `from "std/pleasure" invite (PI, root,)`
  - If the original member name is a Lustyx keyword, an `as alias` clause is mandatory (`LustSyntaxError`).

### Resolution, Caching & Circular Imports
1. Checks the built-in `"std/..."` standard library cache first.
2. Resolves file modules relative to the importing file's directory (or the current working directory in REPL/stdin). If no extension is given and the file does not exist, automatically tries appending `.lx`.
3. Missing files or syntax errors inside the imported file raise **`ModuleInviteError`**.
4. Loaded modules are cached by absolute path and executed once. Circular imports (`a.lx` → `b.lx` → `a.lx`) raise **`CircularInviteError`**.

### Module-Private `locked`, Skipped `foreplay`, and Host Guard
- Prefixing a top-level declaration outside `foreplay` (`touch`, `chastity`, `pose`, `@gag`/`@blindfold pose`, `dom`/`role`, `contract`) with `locked` hides it from external `mod.name` and `from ... invite name` access (**`BoundaryViolationError`**). Using `locked` inside `foreplay` raises `LustSyntaxError`.
- Modules do not need a `foreplay` block; if one is present for standalone testing, `invite` skips it automatically without running it or emitting `NoAftercareWarning`.
- `chamber.is_host()` checks the **defining file** (like Python's `__name__ == "__main__"`): returns `hard` for code defined in the main entry script and `soft` for code defined in an imported module (even when called from main).
- Top-level `pose` (and `locked pose`) declarations inside modules are hoisted just like in entry scripts.

```lustyx
foreplay {
    from "std/pleasure" invite (PI, smooth)
    invite "std/chamber" as ch

    probe ch.is_host() {
        moan("Running as host! PI =", smooth(PI, 3))
    }
} aftercare
```

---

## 2. Standard Module 1: `std/pleasure` (Math & Randomness)

Provides 3 mathematical constants and 14 functions.

### Constants
- `PI`: $\pi$
- `E`: Euler's number $e$
- `GOLDEN_RATIO`: Golden ratio $\frac{1 + \sqrt{5}}{2}$

### Functions
| Function | Description | Notes |
| --- | --- | --- |
| `bare(x)` | Absolute value `|x|` | Numbers only |
| `root(x)` | Square root $\sqrt{x}$ | `x < 0` raises `LustRuntimeError` |
| `escalate(x, y)` | Float power $x^y$ | Math domain/range error raises `LustRuntimeError` |
| `floor_me(x)` | Floor integer | |
| `ceiling(x)` | Ceiling integer | |
| `smooth(x[, digits])` | Rounds to integer or `digits` decimal places | `digits` must be an integer |
| `bottom(*nums \| list)` | Minimum value | Empty list raises `DryCollectionError` |
| `peak(*nums \| list)` | Maximum value | Empty list raises `DryCollectionError` |
| `restrain(v, lo, hi)` | Clamps `v` into `[lo, hi]` | `lo > hi` raises `LustRuntimeError` |
| `wave(x)` | $\sin(x)$ (radians) | |
| `rhythm(x)` | $\cos(x)$ (radians) | |
| `whim()` | Uniform random float in `[0.0, 1.0)` | |
| `roulette(a, b)` | Random integer `a <= n <= b` | `a > b` raises `LustRuntimeError` |
| `pick(list)` | Picks 1 random element from a List | Empty list raises `DryCollectionError` |

```lustyx
foreplay {
    invite "std/pleasure" as p
    moan("Root:", p.root(16), "| Clamped:", p.restrain(150, 0, 100))
    moan("Peak:", p.peak([3, 9, 2]), "| Pick:", p.pick(["red", "velvet"]))
} aftercare
```

---

## 3. Standard Module 2: `std/afterglow` (Date & Time)

Provides 12 date and time utility functions.

| Function | Return Type | Description |
| --- | --- | --- |
| `pulse()` | `Number` | Current Unix epoch seconds (float) |
| `pulse_ms()` | `Number` | Current Unix epoch milliseconds (int) |
| `stamp()` | `String` | Current local ISO-8601 string (`YYYY-MM-DDTHH:MM:SS`) |
| `is_after_hours()` | `Bool` | Returns `hard` if local hour is `>= 22` or `< 5` |
| `lingered_ms(start_ms)` | `Number` | Elapsed milliseconds (`pulse_ms() - start_ms`) |
| `moment()` | `Dict` | Local date/time Dict (`year`, `month`, `day`, `hour`, `minute`, `second`, `weekday`, `iso`, `epoch`) |
| `world_moment()` | `String` | Current UTC ISO-8601 string ending in `"Z"` |
| `dress_time(val, fmt="%Y-%m-%d %H:%M:%S")` | `String` | Formats an epoch number, ISO string, or `moment()` Dict via `strftime` |
| `read_time(text, fmt=dry)` | `Dict` | Parses an ISO string (or custom `fmt` via `strptime`) into a `moment()` Dict |
| `drift(val, delta)` | `String` | Shifts a timestamp by a `delta` Dict (`weeks`, `days`, `hours`, `minutes`, `seconds`, `milliseconds`) and returns an ISO string |
| `gap(a, b)` | `Dict` | Returns difference `a - b` as `{"seconds", "minutes", "hours", "days"}` |
| `mark_date(year, month, day, hour=0, minute=0, second=0)` | `Dict` | Constructs a date Dict from integer components |

```lustyx
foreplay {
    invite "std/afterglow" as ag
    touch d = ag.mark_date(2026, 12, 25, 21, 30, 0)
    touch next_day = ag.drift(d, {"days": 1, "hours": 2})
    moan("Formatted:", ag.dress_time(next_day, "%Y/%m/%d %H:%M"))
    moan("Diff (hours):", ag.gap(next_day, d)["hours"])
} aftercare
```

---

## 4. Standard Module 3: `std/pillowtalk` (JSON Serialization)

Dedicated JSON module; conversion errors raise **`PillowtalkError`**.

- **`murmur(value, indent=dry, sort_keys=soft)`**: Serializes Lustyx values (`Number`, `String`, `Bool`, `dry`, `List`, and String-keyed `Dict`) to a JSON string.
  - `indent` must be `dry` or an integer in `0`-`64`.
  - `NaN`/`Infinity`, cyclic references, non-String Dict keys, and non-JSON types (`Harem`, `Role` instances, etc.) raise `PillowtalkError`.
- **`decipher(text)`**: Parses a JSON string into Lustyx values (objects as `Dict`, arrays as `List`).
  - Non-standard JSON tokens (`NaN`, `Infinity`, `-Infinity`) or malformed JSON raise `PillowtalkError`.

```lustyx
foreplay {
    invite "std/pillowtalk" as pt
    touch payload = {"room": "Velvet", "vip": hard, "tags": ["a", "b"]}
    touch raw_json = pt.murmur(payload, indent=2, sort_keys=hard)
    moan(raw_json)
    touch parsed = pt.decipher(raw_json)
    moan("Restored:", parsed["room"], parsed["tags"])
} aftercare
```

---

## 5. Standard Module 4: `std/chamber` (CLI, Environment & Runtime Control)

Provides 12 runtime control utilities.

| Function | Returns / Behavior | Description |
| --- | --- | --- |
| `whispers()` | `List` | CLI arguments passed to the script |
| `entry_letter()` | `String` or `dry` | Absolute path of the main script (`dry` in REPL/stdin) |
| `scent(name, default=dry)` | `String` or `default` | Reads environment variable `name` |
| `all_scents()` | `Dict` | Copy of all current process environment variables |
| `infuse_scent(name, value)` | `String` | Sets environment variable `name` and returns `value` |
| `clear_scent(name)` | `Bool` | Deletes environment variable `name`; returns `hard` if it existed |
| `bed()` | `String` | Runtime platform (`"windows"`, `"linux"`, `"macos"`, or `"web"` on Pyodide) |
| `edition()` | `String` | Interpreter version (`"1.3.1"`) |
| `is_host()` | `Bool` | `hard` if the calling code is defined in the entry script, `soft` if in an imported module |
| `retreat(code=0)` | Exits immediately | Raises `LustExit` with code `0`-`255` (uncatchable by `punish`) |
| `safewords()` | `Dict` | Current limits `{"max_thrust", "max_depth", "max_range"}` |
| `set_safewords(cfg)` | `Dict` | Updates `{"max_thrust": N\|dry, "max_depth": 1..500, "max_range": N\|dry}` and returns the updated Dict |

```lustyx
foreplay {
    invite "std/chamber" as ch
    moan("Version:", ch.edition(), "| Platform:", ch.bed(), "| Host:", ch.is_host())
    moan("CLI args:", ch.whispers())
} aftercare
```
