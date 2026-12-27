# AGENTS.md — AI Agent Guide for Lustyx (`.lx`) User Projects

This document is the ruleset for AI agents writing, executing, and debugging `.lx` scripts using the globally installed **Lustyx (`.lx`) v1.4.1** CLI (`lustyx`).
When writing or editing `.lx` code, **never mix in Python or JavaScript syntax — strictly follow the rules below.**

---

## 1. Run & Verification Commands (`lustyx`)

Once globally installed, `lustyx` is available from any directory:

```bash
lustyx <script.lx> [args..]     # Run a .lx script and pass CLI args (session.args())
lustyx --lang en <script.lx>    # Show CLI/runtime errors in English (or set LUSTYX_LANG=en)
lustyx --no-limits <script.lx>  # Relax thrust/range to unlimited (0) and max depth to 500 (--max-thrust/--max-depth/--max-range)
lustyx --check <script.lx>      # Syntax-check only (lex & parse; exit 0 OK, 1 error)
lustyx -                        # Execute code from stdin
lustyx -i <script.lx>           # Run script and drop into REPL keeping state (--inspect)
lustyx -q <script.lx>           # Suppress whisper() debug logs (--quiet)
lustyx                          # Interactive REPL (default when no file is given; --repl explicit)
lustyx -V                       # Print version (--version)
lustyx -h                       # Print help (--help)
```

### Mandatory Verification Rules
- After creating or modifying any `.lx` file, always run `lustyx --check <file.lx>` to verify syntax and execute `lustyx <file.lx>` to confirm **exit code 0** with no unintended `[WARNING]` (`NoAftercareWarning`).
- For interactive scripts calling `swallow()`, pipe test input via stdin to verify end-to-end execution.
- If `lustyx` is not found on `PATH`, direct the user to install the global CLI (`https://zeun-b174.github.io/Lustyx/en/`).

---

## 2. Hard Rules (Most Common AI Mistakes)

1. **Never Call Python/JS Built-in Methods**: `.append()`, `.pop()`, `.push()`, `.sort()`, `.insert()`, `.remove()`, `.clear()`, `.map()`, `.filter()`, `.strip()`, `.split()`, `.upper()`, `.lower()`, `.replace()`, `.join()`, `.keys()`, `.values()`, `.items()`, `.get()`, `.copy()`, `.reverse()`, `len()`, and `typeof` are **all blocked** (`LustRuntimeError` / `LustNameError`). Exclusively use Lustyx's dedicated methods in Section 4 (`.depth()`, `.tame()`, `.slip_in()`, `.banish()`, `.cleanse()`, etc.) plus `taste(x)` / `fits`.
2. **No Mixed-Type `+` or Dict `+`**: `"Score: " + 10` and `d1 + d2` raise `LustTypeError`. Use Moan-string `m"Score: {10}"` or `"Score: " + 10 as String` for strings, and `d1.entangle(d2)` for non-destructive Dict merging. (`+` only supports `Number + Number`, `String + String`/`Scar`, and `List + List`.)
3. **No Boolean Arithmetic, Bitwise, or Ordering**: `hard`/`soft` cannot be used with `+`, `-`, `*`, `/`, `~/`, `%`, `**`, `&`, `|`, `^`, `~`, `<<`, `>>`, `<`, `<=`, `>`, `>=`, unary `+`/`-`, or `harder`/`gentler` (`LustTypeError`). Also note floor division is **`~/`** (because `//` is a comment).
4. **No Code After `climax` in the Same Block**: Leaving trailing statements after `climax` in the same block raises **`PrematureClimaxError`**. Always put early returns at the end of a nested block (`probe (...) { climax x }`).
5. **Respect Newline Rules**:
   - Calls `fn(a)`, indexing `arr[0]`, `x harder`/`x gentler`, `climax expr`, and `spank expr` **must stay on the same line** (a newline after `climax` returns `dry`; a newline after `spank` acts as a re-raise).
   - Outside brackets (`()`, `[]`, `{}`), leading `+` or `-` on a new line starts a separate statement (block lambdas inside parentheses re-enable this rule). Put binary operators at the end of the line (`a +\nb`) or wrap in parentheses.
   - Method chaining with `.` may span multiple lines.
6. **`foreplay` Entry Point, `aftercare`, and `soothe` Rules**:
   - Standard `.lx` scripts and stdin (`-`) only allow top-level declarations (`invite`, `from ... invite`, `touch`, `chastity`, `pose`, `dom role`/`role`, `contract`, `locked ...`) and **at most one `foreplay { ... } aftercare`** block (executable statements outside `foreplay` or nested/duplicate `foreplay` raise `LustSyntaxError`). Direct execution requires `foreplay` (`LustRuntimeError` if missing); imported modules may omit it or include one (auto-skipped on `invite`). REPL is the only mode allowing top-level execution without `foreplay`.
   - Always close `foreplay { ... } aftercare` with `aftercare` (omitting it emits `NoAftercareWarning`). Inside `foreplay`, `climax` (code `0`) or `climax 0..255` exits immediately (`1..255` raises `LustExit`).
   - `beg { ... }` requires at least one `punish` or `soothe`. Inside `soothe { ... }`, escaping via `climax`/`safeword`/`deeper` is forbidden (`LustSyntaxError`).
7. **Never Use Reserved Keywords (52) or Global Type/Error Names (42)**:
   - **52 Keywords** (only allowed after `.`, as call keyword-argument names, as `role` field/method names, `contract` method names, or `from ... invite` original member names with `as alias`):
     > `foreplay`, `aftercare`, `touch`, `chastity`, `hard`, `soft`, `dry`, `or`, `and`, `not`, `in`, `fits`, `edging`, `till`, `all_the_way`, `pace`, `roleplay_as`, `probe`, `deny`, `tease`, `rough`, `fantasy`, `scene`, `thrust`, `caress`, `deeper`, `safeword`, `pose`, `position`, `one_night`, `climax`, `beg`, `punish`, `soothe`, `as`, `spank`, `harder`, `gentler`, `dom`, `role`, `sub`, `submits_to`, `contract`, `exposed`, `intimate`, `locked`, `obey`, `freeuse`, `self`, `master`, `invite`, `from`
   - **6 Deprecated Legacy Keywords** (avoid in new code): `all_the_way` → `till`, `roleplay_as` → `as`, `position` → `pose`, `one_night(...) -> ...` → `(...) -> ...` / `x -> ...`, `tease` → `probe`, `rough` → `deny` (`Position` remains the runtime type name).
   - **42 Global Reserved Type & Error Names** (cannot be redeclared or shadowed in any scope — `ChastityViolationError`):
     > `Dry`, `Bool`, `Number`, `String`, `List`, `Dict`, `Harem`, `Position`, `Role`, `Contract`, `Scar`, `Module`, `Cuffs`, `Partner`, `Orgy`, `Type`, `ErrorType`, `LustRuntimeError`, `LustNameError`, `LustTypeError`, `TabooKeyError`, `TooDeepError`, `OverstimulatedError`, `RangeLimitError`, `DryCollectionError`, `DryPullOutError`, `HardLimitError`, `ChastityViolationError`, `CollarViolationError`, `PrematureClimaxError`, `IgnoredSafewordError`, `TangledBondageError`, `SpankError`, `BoundaryViolationError`, `ContractBreachError`, `DisobedienceError`, `ModuleInviteError`, `CircularInviteError`, `BlindfoldedError`, `PillowtalkError`, `SmutError`, `SwearError`
8. **Dict Safety**: Indexing, compound-assigning, incrementing/decrementing (`harder`/`gentler`), or calling `unfasten(k)` on a missing key raises `HardLimitError` (use `d.peek(k, default)` or `d.holds(k)` for safe access). Only `String`, `Number` (no `NaN`), `Bool`, and `dry` are allowed as keys (`TabooKeyError` otherwise).
9. **`collar` Locking Caution**: Calling `col.collar()` with no argument **permanently locks** the collection. Pass a key (`col.collar("key")` → `col.uncollar("key")`) whenever unlocking is needed (`hard` vs `1` are distinct keys; `NaN` raises `TabooKeyError`; lock/key violations raise `CollarViolationError`).
10. **No Undeclared `role` Fields**: All instance and static fields must be declared in the `role` body with `touch`/`chastity`; assigning to an undeclared field raises `LustRuntimeError`.

---

## 3. Compact Syntax Reference

- **Comments / Semicolons**: `// ...`, `/* ... */` (`#` unsupported) / `;` optional.
- **Variables / Constants**: `touch x = 1` (`touch x` defaults to `dry`), `chastity C = 1` (initializer required; redeclaration/reassignment raises `ChastityViolationError`). Same-scope duplicate declarations and `touch` → `chastity` promotion are forbidden (`LustRuntimeError`; inner block shadowing and REPL root non-const redeclaration allowed).
- **Literals & Falsy**:
  - `hard` (True), `soft` (False), `dry` (None)
  - Numbers: ints, floats, underscores (`1_000_000`), exponents (`1.5e-3`), radix (`0xff`, `0b1010`, `0o755`; no leading `0` on decimal integers: `010` → `LustSyntaxError`)
  - Strings: `"..."`/`'...'` (`\n`, `\t`, `\r`, `\\`, `\"`, `\'`, `\0`, `\xXX`, `\uXXXX`), raw `r"..."`/`R"..."`/`r'...'`/`R'...'`, Moan-string `m"..."`/`m'...'` (`{expr}` interpolation, `{{`/`}}` literal braces)
  - Collections: `[a, b]` (trailing comma OK), `{k: v}` (trailing comma OK, `hard` != `1`), `harem([iter])` (insertion-ordered Set, `hard` != `1`)
  - Only 8 Falsy values: `dry`, `soft`, `0`, `0.0`, `""`, `[]`, `{}`, empty `harem()`
- **Operators**:
  - Ternary: `cond ? a : b` (short-circuiting, right-associative)
  - Logical: `and`, `or` (short-circuiting, operand-returning), `not` (`&&`/`||`/`!` unsupported)
  - Comparison / Membership / Type: `==`, `!=` (`hard != 1`, `NaN != NaN`, recursive collection equality); non-chainable `<`, `<=`, `>`, `>=`, `x in col` / `x not in col`, `expr fits Type|ErrorType|Role|Contract` (combine with `and`; check `dry` with `x fits Dry`)
  - Arithmetic & Bitwise: `+`, `-`, `*`, `/` (float), `~/` (floor div), `%`, `**` (right-assoc, `-2 ** 2 == -4`), unary `+`/`-`, bitwise `&`, `|`, `^`, `~`, `<<`, `>>` (integers only, no `Bool`, 100,000-bit limit)
  - Casting: `expr as String|Number|Bool|List|Harem` or callable `String(x)`/`Number(x)`/`Bool(x)`/`List(x)`/`Harem(x)` (`roleplay_as` deprecated)
  - Compound assignment: `+=`, `-=`, `*=`, `/=`, `~/=`, `%=`, `**=`, `&=`, `|=`, `^=`, `<<=`, `>>=` / Postfix: `target harder` (+1), `target gentler` (-1)
- **Control Flow**:
  - `probe cond { ... } deny probe cond2 { ... } deny { ... }` (`tease`/`rough` deprecated)
  - `fantasy expr { scene v1, v2 { ... } ... [deny { ... }] }` (no fall-through; `rough` deprecated)
  - `thrust cond { ... }` / `caress x in iter { ... }` / `caress a, b in iter { ... }` (default 100,000 limit → `IgnoredSafewordError`; `List`/`Harem`/`String`/range yield `(idx, val)`, `Dict` yields `(key, val)`; direct `RangeExpr` streams lazily in $O(1)$)
  - Ranges (`LustList`, default max 100,000 → `RangeLimitError`, lazy in `caress`): `[start] edging end` (`[start, end)`), `[start] till end` (`[start, end]`, omitted start defaults to `0`; `all_the_way` deprecated), optional `... pace step` (`step != 0`)
  - `deeper` (`continue`), `safeword` (`break`) — outside loops or across function boundaries raises `LustSyntaxError`
- **Functions, Lambdas & Decorators**:
  - `pose fn(a, b = 10) { climax a + b }` (top-level `pose` hoisted; keyword args supported; defaults evaluated per call; default return `dry`; default max depth 150 → `OverstimulatedError`; `position` deprecated)
  - `x -> expr` / `(x = 0) -> expr` / `(a, b) -> { ... }` / `(x) -> {"k": x}` (lowest precedence — wrap `(x -> { ... })(v)` to call immediately; `() -> {}` is empty block returning `dry`, use `() -> ({})` for empty Dict; `one_night` deprecated)
  - Decorators (`pose` & `role` methods only): `@gag` (mutes `moan`, propagates to subcalls & workers; keeps `whimper`/`whisper`), `@blindfold` (wraps escaping `LustRuntimeError` in locationless `BlindfoldedError`)
- **Exceptions**:
  - `beg { ... } [punish (Err1, Err2 as err) { ... }...] [punish (err) { ... }] [soothe { ... }]`: error types statically validated against 25 `RUNTIME_ERROR_TYPES`. `err` is a `Scar` (`.kind`, `.message`, `.line`, `.file`, `.trace`, `.trace_text` + String `+`/`in`/methods).
  - `spank expr` (re-raises `Scar`, else `SpankError`); bare `spank` inside `punish` preserves original error & trace.

---

## 4. Complete Built-ins & Dedicated Methods List

### Global Built-in Functions (11, all `chastity`)
- `moan(*args)` (stdout), `whimper(*args)` (stderr `[whimper]`), `whisper(*args)` (stdout `[whisper]`, hidden by `--quiet`)
- `swallow(prompt="")` (stdin → String), `refractory(ms)` (sleep ms)
- `taste(x)` (runtime type name String: `"Number"`, `"String"`, `"Bool"`, `"Dry"`, `"List"`, `"Dict"`, `"Harem"`, `"Position"`, `"Role"`, `"Contract"`, `"Scar"`, `"Module"`, `"Cuffs"`, `"Partner"`, `"Orgy"`, `"Type"`, `"ErrorType"`, or instance `role` name)
- `harem([iterable])` (insertion-ordered `Harem` from `List`/`Harem`/`Dict`/`String`)
- `swear(cond, msg=dry)` (assert: raises `SwearError` if falsy)
- `cuffs()` (mutex), `partner([name,] fn, *args, **kwargs)` (single worker thread), `orgy(n_or_names=2)` (worker thread pool)

### List Methods (21)
- Mutating (collar-checked): `slide_in(*items) -> len`, `slip_in(idx, item) -> len`, `pull_out([idx]) -> val` (`DryPullOutError` if empty), `banish(item) -> val`, `cleanse() -> self`, `tame(key_fn=dry, reverse=soft) -> self`, `flip() -> self`
- Query/Transform: `dress_up(f)`, `seduce(f)`, `melt_into(f, initial)`, `stroke(f)`, `holds(item)`, `spot(item)` (`-1` if absent), `lace(sep=", ")`, `peel(start=0, end=dry)`, `hold_back(count=1)`, `depth()`
- Lock/Copy: `collar([key]) -> self`, `uncollar(key) -> self`, `is_collared() -> Bool`, `mirror() -> uncollared copy`

### Dict Methods (15)
- Mutating (collar-checked): `unfasten(k) -> val` (`HardLimitError` if missing), `cleanse() -> self`, `absorb(other) -> self`
- Query/Transform: `kinks()`, `desires()`, `pairs()`, `holds(k)`, `peek(k, default=dry)`, `entangle(other)`, `seduce(f)` (`f(k, v)`), `depth()`
- Lock/Copy: `collar([key]) -> self`, `uncollar(key) -> self`, `is_collared() -> Bool`, `mirror() -> uncollared copy`

### Harem Methods (20)
- Mutating (collar-checked): `claim(*items) -> self` (>= 1 arg), `banish(item) -> self` (`HardLimitError` if missing), `release(item) -> Bool`, `cleanse() -> self`
- Query/Transform: `holds(item)`, `lineup() -> List`, `seduce(f) -> Harem`, `dress_up(f) -> Harem`, `stroke(f)`, `depth()`
- Set Ops: `entangle(other)` (union), `overlap(other)` (intersection), `exclude(other)` (difference), `clash(other)` (symmetric diff), `bows_to(other)` (subset), `dominates(other)` (superset)
- Lock/Copy: `collar([key]) -> self`, `uncollar(key) -> self`, `is_collared() -> Bool`, `mirror() -> uncollared copy`

### String Methods (12)
- `scream()` (upper), `purr()` (lower), `undress(chars=dry)` (strip), `tear(sep=dry)` (split → List), `swap(old, new)` (replace), `holds(sub)`, `leads_with(prefix)`, `trails_with(suffix)`, `peel(start=0, end=dry)`, `muffle(mask="*")`, `pant(n)` (max 10,000,000 chars), `depth()`

---

## 5. OOP, Concurrency & Modules

### OOP (`dom role`, `role`, `contract`, `freeuse`, `moan_as`)
- Syntax: `dom role DomRole { ... }`, `role SubRole sub DomRole submits_to C1, C2 { ... }` (dotted `mod.Name` allowed; inheriting plain `role` raises `LustTypeError`).
- Constructors & `moan_as`: `pose init(...)` runs on instantiation (returning non-`dry` raises `LustTypeError`; bare `climax` OK). Only when neither the `role` nor any ancestor `dom role` defines an inheritable (non-`locked`) `init` does Lustyx generate an **auto-constructor** filling all instance mutable (`touch`) fields regardless of visibility (`exposed`/`intimate`/`locked`) from root `dom role` down (otherwise ancestor `init` is inherited; `locked pose init` is skipped; `chastity`/`freeuse` excluded; supports keyword args; post-construction access control still applies). `exposed pose moan_as() { climax "..." }` customizes `moan`/`m"..."`/`as String` (must return `String`).
- Static members (`freeuse`): `freeuse touch/chastity`, `freeuse pose` (accessible via `Role.attr` or instance fallback; incompatible with `obey`/`init`/`moan_as`; cannot collide with instance methods).
- Visibility (default `exposed`, max 1 per member): `exposed`, `intimate` (subclasses), `locked` (declaring class only — **strictly isolated between parent and child**). Violations raise `BoundaryViolationError`.
- `obey`: Must override a non-`locked` parent method (`DisobedienceError` otherwise). Call parent via `master.method(...)`.
- `contract Name { [exposed] pose m(a, b = 1) }`: Validated immediately at `role` declaration (`ContractBreachError`).

### Concurrency (`cuffs`, `partner`, `orgy`)
- `cuffs()`: `.tie_up(timeout=2.0)`, `.untie()` (self-deadlock, timeout, or unauthorized untie raises `TangledBondageError`).
- `partner([name,] fn, *args, **kwargs)`: `.name`, `.status` (`"active"`/`"satisfied"`/`"ruined"`), `.is_active()`, `.is_satisfied()`, `.is_ruined()`, `.finish(timeout=dry)` (`TangledBondageError` on timeout/self-wait; deferred on Pyodide).
- `orgy(n_or_names=2)`: `.partners`, `.depth()`, `.dispatch(fn, *args, **kwargs) -> dry`, `.finish(timeout=dry) -> List` (sequential on Pyodide).

### Modules (`invite` / `from ... invite`) & Standard Library (5)
- `invite "path" [as alias]`: Binds `Module` as `chastity` (defaults to stem).
- `from "path" invite a, b as alias` (multi-line parentheses supported): Binds public members directly (`BoundaryViolationError` for `locked`, `ModuleInviteError` for missing, `as alias` required for keyword names).
- Top-level `locked` outside `foreplay` marks symbols module-private (`BoundaryViolationError`; inside `foreplay` → `LustSyntaxError`). `session.is_host()` checks the defining file. Imported modules skip `foreplay` and hoist top-level `pose`.
- **5 Standard Modules**:
  - `std/pleasure`: `PI`, `E`, `GOLDEN_RATIO`, `bare(x)`, `root(x)`, `escalate(x, y)`, `floor_me(x)`, `ceiling(x)`, `smooth(x[, digits])`, `bottom(*nums|list)`, `peak(*nums|list)`, `restrain(v, lo, hi)`, `wave(x)`, `rhythm(x)`, `whim()`, `roulette(a, b)`, `pick(seq)`
  - `std/afterglow`: `pulse()`, `pulse_ms()`, `stamp()`, `is_after_hours()`, `lingered_ms(start_ms)`, `moment()`, `world_moment()`, `dress_time(val[, fmt])`, `read_time(text[, fmt])`, `drift(val, delta)`, `gap(a, b)`, `mark_date(year, month, day[, hour, minute, second])`
  - `std/pillowtalk`: JSON — `murmur(value, indent=dry, sort_keys=soft)`, `decipher(text)` (`PillowtalkError`)
  - `std/smut`: Lightweight UTF-8 text file I/O (10MB limit, `SmutError`) — `devour(path)`, `read_pages(path)`, `skim(path, fn, limit=dry)`, `inscribe(path, text)`, `scribble(path, text)`, `write_pages(path, lines)`, `exists(path)`, `size(path)`, `burn(path)`
  - `std/session`: `safewords()`, `set_safewords({max_thrust, max_depth, max_range})`, `retreat(code=0)`, `is_host()`, `args()`, `edition()`, `platform()`, `env(name, default=dry)`

---

## 6. Exceptions (27 + `LustExit`) & Warning (1) Summary

- **Hierarchy**: `LustError` → `LustSyntaxError` / `LustRuntimeError` (+ 24 subclasses = 25 `RUNTIME_ERROR_TYPES`)
- **25 Catchable Runtime Errors**: `LustRuntimeError`, `LustNameError`, `LustTypeError`, `TabooKeyError`, `TooDeepError`, `OverstimulatedError`, `RangeLimitError`, `DryCollectionError`, `DryPullOutError`, `HardLimitError`, `ChastityViolationError`, `CollarViolationError`, `PrematureClimaxError`, `IgnoredSafewordError`, `TangledBondageError`, `SpankError`, `BoundaryViolationError`, `ContractBreachError`, `DisobedienceError`, `ModuleInviteError`, `CircularInviteError`, `BlindfoldedError`, `PillowtalkError`, `SmutError`, `SwearError`
- **`LustExit`** (`BaseException`): Exit signal from `session.retreat(code)` or `foreplay` `climax 1..255` — not caught by `punish`.
- **Warning (`stderr` `[WARNING]`)**: `NoAftercareWarning` (omitted `aftercare` after `foreplay { ... }`).
