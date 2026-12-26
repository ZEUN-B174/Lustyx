# 01. Basics & Glossary

This guide covers Lustyx (`.lx`) v1.4.0 core terminology, the execution model (`foreplay` / `aftercare`), comments and newline rules, variables and constants, literals, operators, casting (`as`), and built-in I/O functions.

---

## 0. Lustyx Glossary

Lustyx uses thematic terminology throughout the language. Across the documentation, **Lustyx terms** are paired with their **standard programming equivalents** so you can map concepts immediately while enjoying the theme.

| Area | Lustyx Term & Keywords | Standard Programming Equivalent |
| --- | --- | --- |
| Entry Point | **Foreplay / Aftercare** (`foreplay` / `aftercare`) | Main entry block (`main()`) and closing keyword |
| Declarations | **Touch / Chastity** (`touch` / `chastity`) | Mutable variable (`let`) / Immutable constant (`const`) |
| Functions & Lambdas | **Position** (`pose`, type `Position`) / **One-Night** (`->`) | Function & method (`def`/`fn`) / Anonymous arrow lambda (`lambda`/`=>`) |
| Type Casting | **Roleplay** (`as`) | Explicit type conversion (type casting) |
| Conditionals & Match | **Probe / Deny** (`probe` / `deny`) · **Fantasy / Scene** (`fantasy` / `scene`) | Conditionals (`if`/`elif`/`else`) · Value match (`switch`/`match`) |
| Loops & Ranges | **Thrust / Caress** (`thrust` / `caress`) · **Edging / Till / Pace** (`edging` / `till` / `pace`) | `while` / `for` · Half-open & inclusive integer ranges (`range`) |
| Control Transfer | **Deeper / Safeword / Climax** (`deeper` / `safeword` / `climax`) | `continue` / `break` / `return` (and exit status code) |
| Exceptions | **Beg / Punish / Soothe / Spank** (`beg` / `punish` / `soothe` / `spank`) · **Scar** (`Scar`) | `try` / `catch` / `finally` / `throw` · Exception object |
| Decorators | **Gag / Blindfold** (`@gag` / `@blindfold`) | Output-muting / error-hiding decorators |
| Collections & Lock | **Harem** (`Harem`) · **Collar** (`collar` / `uncollar`) | Insertion-ordered Set (`Set`) · Runtime write-lock (`freeze`) |
| OOP | **Dom Role / Role / Sub** (`dom role` / `role` / `sub`) · **Contract** (`contract` / `submits_to`) | Inheritable base class / Class / Subclass · Interface (`implements`) |
| OOP Modifiers | **Obey / Master / Freeuse** (`obey` / `master` / `freeuse`) · **Exposed / Intimate / Locked** (`exposed` / `intimate` / `locked`) | Override / `super` / `static` · `public` / `protected` / `private` |
| Concurrency & Modules | **Cuffs / Partner / Orgy** (`cuffs` / `partner` / `orgy`) · **Invite** (`invite` / `from ... invite`) | Mutex lock / Single worker / Thread pool · Module import (`import`) |

---

## 1. Execution Model (`foreplay` / `aftercare`)

Like C's `main()`, Lustyx strictly separates **top-level declarations** from a **single main entry block `foreplay { ... } aftercare`**.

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

- **Top-Level Declarations Only**: Outside `foreplay`, only declarations (`invite`, `from ... invite`, `touch`, `chastity`, `pose`, `dom role`/`role`, `contract`, `locked ...`) and at most one `foreplay { ... } aftercare` block are allowed. Writing executable statements (`moan(...)`, assignments, `probe`, `thrust`/`caress`, etc.) outside `foreplay`, or nesting/duplicating `foreplay`, raises a **`LustSyntaxError`**. (Interactive REPL is the sole exception, allowing top-level execution for convenience.)
- **`foreplay` Required for Direct Execution**: Running a `.lx` script or stdin (`-`) directly requires exactly one `foreplay` block (otherwise **`LustRuntimeError`** is raised before evaluating top-level declarations). Top-level `pose` declarations are hoisted first so mutual recursion and earlier `touch`/`chastity` initializers can call them; remaining top-level declarations run in order, followed by the `foreplay` body.
- **Module Loading (`invite`) Behavior**: Library modules may omit `foreplay`. Even if a module includes a self-test `foreplay` block, importing it via `invite` **automatically skips `foreplay` without executing or warning**.
- **Returning Exit Codes (`climax`)**: Inside `foreplay`, `climax` (exit code `0`) or `climax 0..255` terminates the program immediately (`1..255` raises `LustExit`; out-of-range or non-integer values raise `LustTypeError`).
- **Aftercare Warning (`NoAftercareWarning`)**: Omitting `aftercare` after `foreplay { ... }` still executes cleanly, but emits `[WARNING] NoAftercareWarning` to `stderr`.
- **Root Scope Sharing**: Top-level `foreplay { ... }` shares the root `global_env`, so variables remain visible in `-i` (`--inspect`) mode and the Web Playground Inspector. (Top-level module `locked` declarations must still appear outside `foreplay`.)

---

## 2. Comments, Semicolons, and Newline Rules

### Comments & Semicolons
- Single-line comment: `// comment` (`#` is not a comment and raises a syntax error.)
- Block comment: `/* multi-line comment */` (non-nesting)
- Semicolon `;`: Optional; may be used to separate multiple statements on a single line.

### Newline Rules (Important)
Because semicolons are optional, **the following constructs must stay on the same line as the preceding token** to avoid ambiguity:

1. **Function call `(`**: `fn(a)` (putting `(a)` on the next line parses it as a separate grouped expression).
2. **Indexing `[`**: `arr[0]` (putting `[0]` on the next line parses it as a List literal statement).
3. **Increment / Decrement `harder` / `gentler`**: `count harder` (putting it on the next line causes an error).
4. **Return / Raise expressions**: `climax expr` and `spank expr` require `expr` on the same line. Breaking the line makes `climax` return `dry` and makes `spank` act as a bare re-raise.
5. **Binary `+` / `-` across lines**: Outside brackets (`()`, `[]`, `{}`), starting the next line with `+` or `-` begins a **separate statement** (e.g., `moan(x)\n-1` is two statements). To continue across lines, keep the operator at the end of the line (`a +\nb`) or wrap in parentheses (block lambdas `{ ... }` inside parentheses re-enable newline separation).
6. **Exception (Allowed)**: Method chaining with `.` may freely span multiple lines.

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

## 3. Variables (`touch`), Constants (`chastity`), and Scoping

Lustyx uses **lexical scoping**.

- **`touch` (Mutable Variable)**:
  - Declare and initialize (`touch x = 10`) or omit the initializer (`touch x`, initialized to `dry`).
  - **No Duplicate Declarations in the Same Scope**: Redeclaring an existing name in the same scope via `touch`/`chastity`/`pose`/`role`/`contract`/`invite` raises `LustRuntimeError` (or `ChastityViolationError` if the existing binding is `chastity`). Use assignment `x = ...` to update values (shadowing in nested blocks is allowed).
  - As a convenience, the **interactive REPL root scope** allows redeclaring non-constant bindings (`touch`, `pose`, etc.), though promoting an existing `touch` variable to `chastity` is still forbidden.
  - Outer-scope variables can be read and reassigned (`=`) from inner blocks.
- **`chastity` (Immutable Constant)**:
  - Requires `= initial_value` at declaration (`LustSyntaxError` otherwise).
  - Once bound, a `chastity` constant cannot be redeclared in the same scope or mutated via `=`, compound assignment, or `harder`/`gentler` (`ChastityViolationError`).
  - All global built-in functions (`moan`, `taste`, etc.) are also protected as `chastity` bindings.

```lustyx
foreplay {
    touch mood = "calm"
    touch empty_slot        // initialized to dry
    chastity MAX_DEPTH = 10

    mood = "intense"
    moan(mood, empty_slot, MAX_DEPTH)
} aftercare
```

---

## 4. Reserved Keywords and Global Names

### Reserved Keywords (52)
The following 52 keywords cannot be used as regular variable, function, `role`, or parameter names (`LustSyntaxError`):

> `foreplay`, `aftercare`, `touch`, `chastity`, `hard`, `soft`, `dry`, `or`, `and`, `not`, `in`, `fits`, `edging`, `till`, `all_the_way`, `pace`, `roleplay_as`, `probe`, `deny`, `tease`, `rough`, `fantasy`, `scene`, `thrust`, `caress`, `deeper`, `safeword`, `pose`, `position`, `one_night`, `climax`, `beg`, `punish`, `soothe`, `as`, `spank`, `harder`, `gentler`, `dom`, `role`, `sub`, `submits_to`, `contract`, `exposed`, `intimate`, `locked`, `obey`, `freeuse`, `self`, `master`, `invite`, `from`

- **6 Deprecated Keywords**: `all_the_way` (→ `till`), `roleplay_as` (→ `as`), `position` (→ `pose`), `one_night` (→ `(x) -> ...` / `x -> ...`), `tease` (→ `probe`), and `rough` (→ `deny`) still work for backward compatibility but may be removed in a future major release. Prefer the modern keywords in new code (`Position` remains the runtime type name).
- **Exceptions**: Keywords are permitted after `.` (attribute names), as call keyword-argument names (e.g. `Config(pace=20)`), as `role` field/method names, `contract` method names, and original member names in `from "..." invite` (where an `as <alias>` clause is mandatory).
- `master` may only be used as `master.method(...)` inside `role` methods.

### Reserved Global Type & Error Names (42)
These 42 global names are reserved for built-in `Type` and `ErrorType` constants and **cannot be redeclared or shadowed in any scope** (including inside functions or as `role` names; raises `ChastityViolationError`):

- **Built-in Types (`BUILTIN_TYPE_NAMES`, 17)**:
  `Dry`, `Bool`, `Number`, `String`, `List`, `Dict`, `Harem`, `Position`, `Role`, `Contract`, `Scar`, `Module`, `Cuffs`, `Partner`, `Orgy`, `Type`, `ErrorType`
- **Catchable Runtime Error Types (`RUNTIME_ERROR_TYPES`, 25)**:
  `LustRuntimeError`, `LustNameError`, `LustTypeError`, `TabooKeyError`, `TooDeepError`, `OverstimulatedError`, `RangeLimitError`, `DryCollectionError`, `DryPullOutError`, `HardLimitError`, `ChastityViolationError`, `CollarViolationError`, `PrematureClimaxError`, `IgnoredSafewordError`, `TangledBondageError`, `SpankError`, `BoundaryViolationError`, `ContractBreachError`, `DisobedienceError`, `ModuleInviteError`, `CircularInviteError`, `BlindfoldedError`, `PillowtalkError`, `SmutError`, `SwearError`

---

## 5. Literals and Primitive Types

### Booleans & Null
- `hard`: Boolean true (`Bool`)
- `soft`: Boolean false (`Bool`)
- `dry`: Null / None (`Dry`)

### Numbers (`Number`)
- Supports integers and floating-point numbers.
- Supports underscore separators (`1_000_000`), scientific notation (`1.5e-3`, `2E4`), hex (`0xff`), binary (`0b1010_0101`), and octal (`0o755`).
- **No Leading Zeros on Decimal Integers**: `010`, `00`, or `0_1` raise `LustSyntaxError` (use `0o` for octal). `0`, `0.5`, `0.0`, and `0e5` are valid.

### Strings (`String`)
1. **Regular Strings**: `"..."` or `'...'`
   - Supported escapes: `\n`, `\t`, `\r`, `\\`, `\"`, `\'`, `\0`, `\xXX` (2 hex digits), `\uXXXX` (4 hex digits).
   - Unknown escapes or unterminated strings raise `LustSyntaxError`.
2. **Raw Strings**: `r"..."`, `R"..."`, `r'...'`, `R'...'`
   - Keeps backslashes verbatim (useful for regex patterns or Windows paths). A lone trailing backslash immediately before the closing quote is not allowed.
3. **Moan-Strings (Interpolation)**: `m"..."` or `m'...'`
   - Evaluates `{expr}` expressions and formats them via `format_lust_value` (including custom `moan_as()` hooks).
   - Double braces `{{` and `}}` produce literal `{` and `}`.

```lustyx
foreplay {
    touch a = 0xff
    touch ratio = 1.5e-2
    touch path = r"C:\velvet\room"
    touch name = "Aria"
    moan(m"{name}'s room: {path}, code={a}, ratio={ratio} {{ok}}")
} aftercare
```

### Collection Literals
- **List (`List`)**: `[1, "two", hard,]` (trailing comma allowed)
- **Dict (`Dict`)**: `{"key": 10, hard: "yes", 1: "one",}` (trailing comma allowed)
  - Only `String`, `Number` (excluding `NaN`), `Bool`, and `dry` are valid keys; other types raise **`TabooKeyError`**.
  - `hard` and `1`, as well as `soft` and `0`, are strictly distinct keys.
- **Harem (`Harem`)**: Insertion-ordered set created via `harem([1, 2, 2, hard])`.
- See [03. Data Structures (List · Dict · Harem) & Strings](03-data-structures-and-strings.md) for indexing, mutation, all 68 dedicated methods, and `collar` locking.

### Truthy / Falsy Rules
In conditional contexts (`probe`, `thrust`, `and`, `or`, `not`, `? :`, `swear`), only these **8 values are Falsy**; everything else is Truthy:
- `dry`, `soft`, `0`, `0.0`, `""`, `[]`, `{}`, empty `harem()`

---

## 6. Operators and Precedence

### Operator Precedence (Lowest to Highest)

| Priority | Operator | Associativity | Description |
| --- | --- | --- | --- |
| 1 | `cond ? a : b` | Right | Ternary conditional (short-circuiting) |
| 2 | `or` | Left | Logical OR (short-circuiting, returns deciding operand) |
| 3 | `and` | Left | Logical AND (short-circuiting, returns deciding operand) |
| 4 | `not` | Right | Logical NOT (returns `Bool`) |
| 5 | `==`, `!=` | Left | Recursive equality (`hard != 1`, `NaN != NaN`) |
| 6 | `<`, `<=`, `>`, `>=`, `in`, `not in`, `fits` | Non-assoc | Ordering, membership, type/role/contract/error test (non-chainable — use `and`) |
| 7 | `edging`, `till` (+ `pace`) | Non-assoc / Prefix | Integer range list (omitted start defaults to `0`; `all_the_way` deprecated) |
| 8 | `\|` | Left | Bitwise OR (integers only) |
| 9 | `^` | Left | Bitwise XOR (integers only) |
| 10 | `&` | Left | Bitwise AND (integers only) |
| 11 | `<<`, `>>` | Left | Bitwise shifts (integers only, max 100,000 bits) |
| 12 | `+`, `-` | Left | Arithmetic add/sub, String/List concatenation (`+`) |
| 13 | `*`, `/`, `~/`, `%` | Left | Multiplication, float division (`/`), floor division (`~/`), modulo (`%`) |
| 14 | `as` | Left | Explicit type cast (`roleplay_as` deprecated) |
| 15 | Unary `+`, `-`, `~` / `**` | Right | Sign, bitwise NOT, exponentiation (`-2 ** 2 == -4`) |
| 16 | `.attr`, `fn(...)`, `col[idx]` | Left | Member access, call, indexing |

### Key Operator Rules
- **Strict `+` Types**: Only `Number + Number`, `String + String` (or `Scar`), and `List + List` are allowed. `"Score: " + 10` or `dict1 + dict2` raises **`LustTypeError`**.
- **No Boolean Arithmetic/Ordering**: Applying arithmetic (`+`, `-`, `*`, `/`, `~/`, `%`, `**`), bitwise (`&`, `|`, `^`, `~`, `<<`, `>>`), ordering (`<`, `<=`, `>`, `>=`), or unary `+`/`-` to `hard`/`soft` raises **`LustTypeError`**.
- **Floor Division**: Because `//` starts a single-line comment, integer floor division uses **`~/`** (`7 ~/ 2 == 3`).
- **`in` / `not in`**:
  - `List`: Element equality (`==`)
  - `Dict`: Key existence (unhashable/`TabooKeyError` types return `soft` instead of raising)
  - `Harem`: Element membership
  - `String` / `Scar`: Substring containment (left operand must be a `String`)
- **`fits` Type Check**:
  - Supports `Type`, `ErrorType`, `Role`, or `Contract` on the right: `x fits Number`, `x fits Dry`, `inst fits Host`, `inst fits Greeter`, `err fits HardLimitError`.
- **Explicit Casting (`as` and Callable Types)**:
  - Supports 5 target types: `String`, `Number`, `Bool`, `List`, `Harem`.
  - Use **`expr as Type`** or **`Type(expr)`** (calling with no args returns defaults: `Number()` → `0`, `String()` → `""`, `Bool()` → `soft`, `List()` → `[]`, `Harem()` → `harem()`).
  - `as` binds looser than `**` and unary operators, so use `("2" as Number) ** 3` or `Number("2") ** 3`. Type objects are first-class callables, so `["1", "2"].dress_up(Number)` works directly.
  - Examples: `"42" as Number` / `Number("42")`, `10 as String` / `String(10)`, `"abc" as List` (`["a", "b", "c"]`), `{"a": 1} as Harem` (`harem(["a"])`).
  - > **Deprecated:** Legacy `roleplay_as` remains as a compatibility alias but may be removed in a future major version. Prefer `as` or callable types.

### Compound Assignment and `harder` / `gentler`
- Compound assignments: `+=`, `-=`, `*=`, `/=`, `~/=`, `%=`, `**=`, `&=`, `|=`, `^=`, `<<=`, `>>=`
- Postfix mutation statements: `target harder` (+1) and `target gentler` (-1) — valid on numeric variables, List elements, `Dict` entries (`d["k"] harder`), mutable `role` fields, and mutable `freeuse` static fields (`Counter.created harder`).

---

## 7. Built-in I/O and Utility Functions

All global built-in functions are protected as `chastity` constants.

| Function | Description | Notes |
| --- | --- | --- |
| `moan(*args)` | Prints space-separated values to `stdout` | Muted inside `@gag` scopes |
| `whimper(*args)` | Prints to `stderr` with `[whimper] ` prefix | Unaffected by `@gag` |
| `whisper(*args)` | Prints debug logs to `stdout` with `[whisper] ` prefix | Hidden under `-q` / `--quiet` |
| `swallow(prompt="")` | Prints optional prompt and reads one line from `stdin` as `String` | Raises `LustRuntimeError` on EOF |
| `refractory(ms)` | Sleeps for `ms >= 0` milliseconds | Raises `LustTypeError` on negative/non-finite values |
| `taste(x)` | Returns runtime type name as a `String` | `"Number"`, `"String"`, `"Bool"`, `"Dry"`, `"List"`, `"Dict"`, `"Harem"`, or instance `role` name |
| `swear(cond, msg=dry)` | Raises `SwearError` if `cond` is falsy; otherwise returns `hard` | Assertion helper |

```lustyx
foreplay {
    touch x = 7 ~/ 2
    swear(x == 3, "Floor division should equal 3.")
    moan("Type:", taste(x), "| fits Number:", x fits Number)
    whisper("Debug log: x =", x)
} aftercare
```
