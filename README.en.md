# Lustyx (`.lx`) v0.1.3

[한국어](README.md) | **English**

Official Website: https://zeun-b174.github.io/Lustyx/en/

A pure-Python recursive-descent interpreter implementing core computer science concepts (lexical scoping, closures, decorators, OOP with inheritance/contracts/access control, concurrency mutexes/workers/thread pools, structured exceptions with stack traces, and math/date/JSON/file I/O/runtime standard modules) wrapped entirely in **Lustyx** vocabulary and lore. If you're wondering why on earth I made this — honestly it started as a joke out of boredom, then I had way too much fun talking with an LLM and somehow ended up here.

> **Note:** Lustyx is a purely educational/experimental programming language project borrowing adult-humor and parody terminology; it has nothing to do with actual NSFW media or non-consensual behavior. Seriously, **do not commit to a gimmick like this** — or if you must, **at least don't make it this ridiculously massive**; it will melt both your tokens and your sanity.

- **Zero-Dependency Package Architecture**: Runs strictly on the Python standard library with no external packages required (`lustyx/` package).
- **Full-Immersion Design**: Prevents Python built-in methods from leaking through and provides 68 dedicated methods across `List`, `Dict`, `Harem`, and `String`, plus a 27-class custom exception hierarchy (25 catchable `LustRuntimeError` subclasses).
- **Practical Runtime Environment**: Supports `.lx` script execution (CLI arguments, exit codes, configurable execution limits, `--lang ko|en`), full call stack traces, an interactive REPL with auto-balancing brackets, 5 built-in standard modules (`std/pleasure`, `std/afterglow`, `std/pillowtalk`, `std/smut`, `std/session`), and single-threaded deferred concurrency fallback in the browser (Pyodide WASM).

---

## Quick Start

### Option 1) Global CLI Install (No Python Required — GitHub Releases)

Downloads and verifies (SHA-256) a standalone binary for Windows (x64), Linux (x64 / ARM64), or macOS (Apple Silicon / Intel), making `lustyx` available from any directory.

> **Windows GUI Installer (Recommended for non-developers):** Prefer installing without a terminal? Download and run `lustyx-setup-windows-x64.exe` from [GitHub Releases](https://github.com/ZEUN-B174/Lustyx/releases/latest). It installs per-user without admin privileges and automatically sets up `PATH`, the custom purple-heart `.lx` file icon (`lustyx-file.ico`), double-click execution, Start Menu shortcuts (REPL, docs), cleanup of prior `install.ps1` installs, and standard Windows uninstall support.
>
> **Linux Setup Wizard (`.run`):** Download `lustyx-setup-linux-x64.run` (or `lustyx-setup-linux-arm64.run`) from [GitHub Releases](https://github.com/ZEUN-B174/Lustyx/releases/latest) and run `chmod +x lustyx-setup-linux-x64.run && ./lustyx-setup-linux-x64.run`. It auto-selects `zenity`/`kdialog` GUI -> `whiptail`/`dialog` TUI -> POSIX `sh` CLI, installs per-user (`~/.local`) by default or system-wide (`/opt/lustyx`) with `sudo`, and configures `.lx` MIME/icon association, app menu shortcuts, `PATH`/`LUSTYX_LANG`, and `uninstall.sh`.

```powershell
# Windows (PowerShell)
irm https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.ps1 | iex
```

```sh
# macOS / Linux
curl -fsSL https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.sh | sh
```

```bash
# Running Lustyx after global install
lustyx --lang en                  # Start interactive REPL in English (or set LUSTYX_LANG=en)
lustyx --lang en hello.lx         # Run a .lx script file
lustyx app.lx arg1 arg2           # Pass CLI arguments (session.args())
lustyx --no-limits heavy.lx       # Relax thrust/range to unlimited (0) and max depth to 500
lustyx -                          # Execute a .lx program from stdin
lustyx -q hello_world.lx          # Suppress whisper() debug logs (--quiet)
lustyx --check demo.lx            # Syntax-check (lex & parse) without executing
```

```powershell
# Global uninstall (Windows PowerShell)
$env:LUSTYX_UNINSTALL="1"; irm https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.ps1 | iex
```

```sh
# Global uninstall (macOS / Linux)
curl -fsSL https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.sh | LUSTYX_UNINSTALL=1 sh
```

> If you already have the installer scripts locally, you can also uninstall via `.\install.ps1 -Uninstall` (Windows) or `sh install.sh --uninstall` (macOS / Linux).

### Option 2) Run Directly from Local Python Repository

```bash
git clone https://github.com/ZEUN-B174/Lustyx.git
cd Lustyx
python -m lustyx --lang en                 # Interactive REPL (English messages)
python -m lustyx --lang en hello.lx        # Run a .lx script
python -m lustyx -                         # Execute code from stdin
python -m lustyx --check demo.lx           # Syntax check only
python -m lustyx -i hello.lx               # Run script and drop into REPL keeping state
```

---

## Lustyx v0.1.3 at a Glance

```lustyx
foreplay {
    invite "std/pleasure" as p
    chastity TITLE = "Lustyx"

    contract Greeter {
        exposed pose greet(target)
    }

    dom role Host binds Greeter {
        exposed touch name
        locked touch secret_count = 0

        exposed pose greet(target) {
            self.secret_count harder
            climax m"[{TITLE}] {self.name} -> {target} (#{self.secret_count})"
        }
    }

    touch host = Host("Aria")
    touch guests = ["Luna", "Sera"]
    caress idx, guest in guests {
        moan(m"{idx + 1}. {host.greet(guest)}")
    }

    touch tags = harem(["vip", "alili", "vip"])
    moan("Unique tags:", tags.depth())
    moan("Pi:", p.smooth(p.PI, 4))
} aftercare
```

---

## Core Syntax Cheat Sheet

| Area | Lustyx Syntax | Notes |
| --- | --- | --- |
| Entry Block | `foreplay { ... } aftercare` | Single top-level main entry point (`climax [0..255]` sets exit code; omitting `aftercare` emits `NoAftercareWarning`) |
| Variables / Constants | `touch x = 1`, `chastity PI = 3.14` | `chastity` requires an initializer (reassignment raises `ChastityViolationError`); duplicate declarations in the same scope are forbidden (except top-level non-constants in REPL) |
| Primitive Types | `Number`, `String`, `Bool` (`hard`/`soft`), `Dry` (`dry`) | Falsy values: `dry`, `soft`, `0`, `0.0`, `""`, `[]`, `{}`, empty `harem()` |
| Strings | `"regular"`, `r"raw\n"`, `m"interp {x}"` | Escape literal braces inside `m"..."` as `{{` / `}}` |
| Collections | `[1, 2]`, `{"a": 1}`, `harem([1, 2])` | `hard` and `1` are strictly distinct keys/elements |
| Operators | `and`, `or`, `not`, `in`, `not in`, `fits`, `~/`, `**`, `? :` | Floor division is `~/`; cast via callable types `Number(x)`, `String(x)`, `Bool(x)`, `List(x)`, `Harem(x)` |
| Inc / Assign | `x += 2`, `x harder`, `x gentler` | `harder` / `gentler` must remain on the same line as the target |
| Conditionals | `probe cond { ... } deny probe cond2 { ... } deny { ... }` | Equivalent to `if / elif / else` |
| Value Matching | `fantasy x { scene 1, 2 { ... } deny { ... } }` | No fall-through; comma-separated multi-value scenes |
| Loops | `thrust cond { ... }`, `caress a, b in iter { ... }` | Loop control: `deeper` (continue), `safeword` (break) |
| Ranges | `edging 5`, `0 edging 5`, `1 till 5 pace 2` | `edging`: end-exclusive, `till`: end-inclusive, omitted start defaults to `0` |
| Functions / Lambdas | `pose f(a, b = 1) { climax a + b }`, `x -> x * 2`, `(a, b) -> a + b` | Keyword args supported, default return `dry`, `() -> {}` is an empty block |
| Decorators | `@gag`, `@blindfold` | Allowed on `pose` functions and `role` methods |
| Exceptions | `beg { ... } punish (HardLimitError as err) { ... } soothe { ... }` | Raise via `spank "message"`, re-raise via bare `spank` |
| OOP | `dom role`, `role ... sub ... binds ...`, `contract` | `exposed`, `intimate`, `locked`, `obey`, `freeuse`, `master` |
| Concurrency | `cuffs()`, `partner(...)`, `orgy(...)` | Auto single-threaded deferred execution on `finish()` in Pyodide (web) |
| Modules | `invite "std/pleasure" as p`, `from "std/session" invite args` | Module-private top-level declarations via `locked` |

---

## Documentation Index

| Document | Contents |
| --- | --- |
| [01. Basics & Glossary](docs/en/01-basics.md) | Term glossary, `foreplay`/`aftercare`, variables & constants, literals (`r""`/`m""`), operators, `fits`/`as`, I/O |
| [02. Control Flow, Functions & Exceptions](docs/en/02-control-and-functions.md) | `probe`, `fantasy`, `thrust`, `caress`, ranges (`edging`/`till`), `pose`, lambdas (`->`), `@gag`/`@blindfold`, `beg`/`punish`/`soothe`/`spank` |
| [03. Data Structures & Strings](docs/en/03-data-structures-and-strings.md) | `List`, `Dict`, `Harem`, `String` fundamentals, 68 dedicated methods, and `collar` locking |
| [04. Object-Oriented Programming (Role & Contract)](docs/en/04-oop.md) | `dom role`/`role`/`sub`, auto-constructors vs `init`, `voice`, access control, `freeuse`, `obey`, `master`, `contract` |
| [05. Concurrency & Safety Limits](docs/en/05-concurrency-and-safety.md) | `cuffs`, `partner`, `orgy`, Pyodide deferred fallback, runtime limits & `session.safewords()` |
| [06. Modules & Standard Library](docs/en/06-modules-and-stdlib.md) | `invite`, `from ... invite`, `locked` exports, `std/pleasure`, `std/afterglow`, `std/pillowtalk`, `std/smut`, `std/session` |
| [07. Error Reference & CLI / REPL](docs/en/07-errors-and-repl.md) | 27-class `Scar` exception hierarchy, `LustExit`, `NoAftercareWarning`, CLI flags (`--lang`), and REPL guide |
| [AI Agent Guide (Users)](docs/en/AGENTS-users.md) | Ruleset for writing and verifying `.lx` scripts using the global `lustyx` CLI |
| [AI Agent Guide (Repository, Korean)](AGENTS.md) | Internal guide for interpreter development and repository maintenance |
| [Official Mascot (Erxe Alili)](docs/en/mascot.md) | Profile, visual design, lore, and fan-work guidelines for official mascot Erxe Alili |
| [VS Code Extension Guide](lustyx-vscode/README.en.md) | One-click `.vsix` install, syntax highlighting, IntelliSense, Alili Dark & Light themes, and bilingual ko/en diagnostics |

---

## License

- **Source Code & Documentation Text:** [MIT License](LICENSE) (`Copyright (c) 2026 ZEUN (ZEUN-B174)`)
- **Mascot, Logo & Visual Assets:** Official mascot **Erxe Alili** artwork (`logo.png`, `assets/erxe-alili-profile.png`, `assets/lustyx.ico`, `lustyx-vscode/icons/lustyx-icon.png`) and OG preview images remain **All Rights Reserved** separately from the MIT code license, while broadly welcoming fan art, derivative works, and small-scale doujin/indie creations under the [Fan-Work Guidelines](docs/en/mascot.md) (no hate speech, harassment, malicious defamation, or unauthorized resale of official raw assets; fan-art tag `#ErxeFanart` welcome).
- **Third-Party Libraries & Build Tools:** The Web Playground loads **Pyodide** (MPL-2.0) and **Monaco Editor** (MIT) via CDN; standalone binaries and the Windows installer are built with **Nuitka** (AGPLv3 + Runtime Library Exception) and **Inno Setup**. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for details.
