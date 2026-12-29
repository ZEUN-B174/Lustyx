# 07. Error Reference (`Scar`) & CLI / REPL

This guide documents Lustyx v2.0.0's 27-class exception (`Scar`) hierarchy, warnings (`NoAftercareWarning`), CLI options, and interactive REPL usage.

---

## 1. Exception Hierarchy and Warnings

```text
Exception
└── LustError
    ├── LustSyntaxError
    └── LustRuntimeError              <-- 25 classes below are RUNTIME_ERROR_TYPES (catchable via punish)
        ├── LustNameError
        ├── LustTypeError
        │   └── TabooKeyError
        ├── TooDeepError
        ├── OverstimulatedError
        ├── RangeLimitError
        ├── DryCollectionError
        │   └── DryPullOutError
        ├── HardLimitError
        ├── ChastityViolationError
        │   └── CollarViolationError
        ├── PrematureClimaxError
        ├── IgnoredSafewordError
        ├── TangledBondageError
        ├── SpankError
        ├── BoundaryViolationError
        ├── ContractBreachError
        ├── DisobedienceError
        ├── ModuleInviteError
        │   └── CircularInviteError
        ├── BlindfoldedError
        ├── PillowtalkError
        ├── SmutError
        └── SwearError

BaseException
└── LustExit                          <-- session.retreat(code) and foreplay climax 1..255 only (uncatchable)
```

### Complete Error Reference

| Error Class | Parent | Primary Causes |
| --- | --- | --- |
| `LustSyntaxError` | `LustError` | Lexing/parsing syntax errors (bad token, leading `0` decimal integer, chained comparison/`in`/`fits`, invalid `punish` error type, unclosed block/string, top-level executable statement outside `foreplay`, nested/duplicate `foreplay`, invalid `soothe` jump). Raised before execution |
| `LustRuntimeError` | `LustError` | General runtime errors (missing `foreplay` on direct execution, division by zero, negative square root, assignment to undeclared `role` field, blocked Python/JS method call) |
| `LustNameError` | `LustRuntimeError` | Reference to undefined variable, function, module member, or parent method (`master.missing`) |
| `LustTypeError` | `LustRuntimeError` | Type or call-signature mismatches in operators, built-ins, methods, `fits`, callable type conversions, or argument counts/keywords |
| `TabooKeyError` | `LustTypeError` | Using non-`String`/`Number`/`Bool`/`dry` values or `NaN` as a `Dict` key, `Harem` element, or `collar(NaN)` key |
| `TooDeepError` | `LustRuntimeError` | Out-of-bounds indexing on `List`/`String` or `List.pull_out(idx)` |
| `OverstimulatedError` | `LustRuntimeError` | Exceeding function/method recursion depth (`max_depth`, default 150) or expression/equality nesting limit |
| `RangeLimitError` | `LustRuntimeError` | Range expression List exceeding `max_range` (default 100,000) |
| `DryCollectionError` | `LustRuntimeError` | Calling `pleasure.bottom()`, `pleasure.peak()`, or `pleasure.pick()` on an empty List |
| `DryPullOutError` | `DryCollectionError` | Calling `list.pull_out()` on an empty List |
| `HardLimitError` | `LustRuntimeError` | Accessing a missing `Dict` key (`d[k]`/`d.unfasten(k)`) or calling `banish()` on a missing `Harem` element |
| `ChastityViolationError` | `LustRuntimeError` | Redeclaring/reassigning a `chastity` constant or shadowing any of the 42 reserved type/error names |
| `CollarViolationError` | `ChastityViolationError` | Mutating a collared collection, unlocking a permanent collar, wrong key in `uncollar()`, or re-collaring an already locked collection |
| `PrematureClimaxError` | `LustRuntimeError` | Executing `climax` while unreachable trailing statements remain in the same block |
| `IgnoredSafewordError` | `LustRuntimeError` | `thrust` / `caress` loop iterations or `smut.skim()` lines exceeding `max_thrust` (default 100,000) |
| `TangledBondageError` | `LustRuntimeError` | `cuffs` self-deadlock, timeout, or unauthorized `untie()`; `partner`/`orgy.finish()` timeout or self-wait |
| `SpankError` | `LustRuntimeError` | Explicit user error raised via `spank expr` |
| `BoundaryViolationError` | `LustRuntimeError` | Unauthorized access to `intimate`/`locked` `role` members or module `locked` symbols |
| `ContractBreachError` | `LustRuntimeError` | Missing, non-`exposed`, or signature-incompatible `contract` method on a `role` |
| `DisobedienceError` | `LustRuntimeError` | Applying `obey` to a non-existent or `locked` parent method, or static/instance method name collision |
| `ModuleInviteError` | `LustRuntimeError` | Missing module file, empty path, syntax error inside module, or missing symbol in `from ... invite` |
| `CircularInviteError` | `ModuleInviteError` | Circular `invite` dependency detected between modules |
| `BlindfoldedError` | `LustRuntimeError` | Wrapper stripping location, cause, and trace from runtime errors escaping a `@blindfold` function/method |
| `PillowtalkError` | `LustRuntimeError` | JSON serialization/deserialization failure in `std/pillowtalk` `murmur()` / `decipher()` |
| `SmutError` | `LustRuntimeError` | File I/O, missing/directory path, empty/NUL path, 10MB limit, UTF-8 decode, or web `/workspace` sandbox escape failure in `std/smut` |
| `SwearError` | `LustRuntimeError` | Falsy condition passed to `swear(cond, msg)` |

### Warning
- **`NoAftercareWarning`**: Emitted to `stderr` as `[WARNING] NoAftercareWarning` when a `foreplay { ... }` block omits `aftercare`. Does not halt execution.

---

## 2. CLI Options (`python -m lustyx` / `lustyx`)

Run `lustyx` when installed globally, or `python -m lustyx` from a local repository clone.

| Option | Description |
| --- | --- |
| `(no args)` / `--repl` | Starts interactive REPL |
| `<file> [args...]` | Executes `.lx` script (`-` reads from stdin); trailing args are passed to `session.args()` |
| `-i` / `--inspect` | Drops into REPL after script execution while preserving global state |
| `--check` | Syntax-checks (lexes & parses) without executing (exit `0` on OK, `1` on error) |
| `-q` / `--quiet` | Suppresses `whisper()` debug output |
| `--lang ko\|en` | Sets error, CLI, and REPL language (`LUSTYX_LANG` env var also supported; default `ko`) |
| `--max-thrust N` | Max `thrust`/`caress` iterations (`0` = unlimited, default `100,000`) |
| `--max-depth N` | Max call stack depth (`1`-`500`, default `150`) |
| `--max-range N` | Max elements in range expression List (`0` = unlimited, default `100,000`) |
| `--no-limits` | Relaxes limits to `max_thrust=0`, `max_range=0`, `max_depth=500` |
| `-V` / `--version` | Prints version string (`Lustyx 2.0.0`) and exits |
| `-h` / `--help` | Prints CLI help and exits |

```bash
# Examples
python -m lustyx --lang en --check hello.lx
python -m lustyx --lang en -q --no-limits heavy.lx
```

---

## 3. Interactive REPL

Launching without a file path opens the interactive REPL (`lx> `). For convenience, REPL allows running top-level statements and expressions directly without wrapping them in `foreplay`.

- **Automatic Expression Echo**: Both the CLI REPL and Web Playground REPL automatically display `=> value (Type)` when a single expression evaluates to a non-`dry` value (calls returning `dry`, such as `moan(...)`, are not echoed redundantly).
- **Automatic Multi-line Input**: Pressing Enter while brackets (`{}`, `()`, `[]`), strings (`"..."`, `r"..."`, `m"..."`), or block comments (`/* ... */`) remain open switches to the `... ` continuation prompt automatically. Pressing `Ctrl+C` during multi-line input in the CLI cancels only the current buffer.
- **Built-in Commands (CLI & Web)**:
  - `help` or `.help`: Displays a concise v2.0.0 syntax cheat sheet.
  - `reset` or `.reset`: Resets the current REPL session (variables and functions).
  - `exit` or `quit`: Exits the CLI REPL (`Ctrl+C` twice / `Ctrl+D` also supported), or prints the aftercare notice and resets the Web REPL session (same reset behavior on `session.retreat(code)` / `foreplay { climax n }`).
- **REPL Redeclarations**: The REPL root scope allows redeclaring non-constant bindings (`touch`, `pose`, etc.) for experimentation, while still forbidding `touch` → `chastity` promotion and duplicate declarations inside inner blocks/functions.
- **Inspect Mode (`-i`)**: Preserves variables and functions after a script finishes (or raises a `LustError`) and drops into `lx>` for live debugging.
