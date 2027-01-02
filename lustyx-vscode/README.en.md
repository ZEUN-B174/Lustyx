# Lustyx (`.lx`) VS Code Extension (v0.1.2)

[한국어](README.md) | **English**

Official VS Code extension for **Lustyx v0.1.2**, written in pure JavaScript with zero external dependencies (`node_modules`).

## Features

- **Syntax Highlighting & Bracket/Comment Support**: Highlights all 46 keywords, 11 global built-in functions (`moan`, `whimper`, `whisper`, `swallow`, `refractory`, `taste`, `harem`, `cuffs`, `partner`, `orgy`, `swear`), 68 collection/string methods (`List`/`Dict`/`Harem`/`String`), concurrency & `Scar` members, `~/` & bitwise operators, `r"..."` raw strings, `m"..."` moan-string interpolations, `@gag`/`@blindfold`, and `//` + `/* */` comments.
- **One-Click Execution (lustyx CLI / Python) · Code Runner Sync · Syntax Check (`--check`)**:
  - Choose **Run File**, **Run with `lustyx` CLI**, **Run with Python (`python -m lustyx`)**, or **Check Syntax (`--check`)** from the **`Lustyx ▶` submenu** in Explorer, Editor, and Tab context menus.
  - Integrates cleanly into VS Code's standard Run dropdown (`▶ ▾`, `editor/title/run`) with full `swallow()` stdin and UTF-8 support.
  - **Code Runner Integration**: Automatically registers `.lx` in `code-runner.executorMapByFileExtension` when `formulahendry.code-runner` is installed (`Ctrl+Alt+N`), plus a manual sync command (`Lustyx: Sync .lx executor to Code Runner`).
  - Guided fallback prompts when no runtime is detected (pick executable/package, switch runtime, or open settings).
- **Smart IntelliSense**:
  - Completes all 46 keywords, 11 built-ins, `@gag`/`@blindfold`, `fits` types, and `invite "..."` / `from "..." invite ...` standard & local module paths.
  - Context-aware member completion after `.` powered by lightweight type inference (`List`/`Dict`/`Harem`/`String`/`Scar`/`Cuffs`/`Partner`/`Orgy`, 5 stdlib modules, `self`/`master`/`role` instance & `freeuse` static members, and external `.lx` module exports).
- **Bilingual Hover Docs & Diagnostics (`ko` / `en`)**:
  - Follows VS Code's UI language automatically (`lustyx.language: "auto"`) or can be explicitly set to `"ko"` or `"en"`.
  - Hovering over keywords, functions, methods, special hooks (`init`, `voice`), stdlib modules, or user symbols displays signatures, localized descriptions, and examples.
- **Signature Help**: Parameter hints on `(` and `,` for built-ins, type methods, stdlib modules, user `pose` functions, and `role` constructors (`init` / auto-constructors).
- **Strict Real-Time Parser Diagnostics & Quick Fixes**:
  - Built-in pure-JS lexer/recursive-descent parser (`parser.js`) aligned 1:1 with `lustyx/` v0.1.2 detects unclosed strings/comments/brackets, invalid escapes/numbers/decorators/`punish` types, chained comparisons, top-level executable statements outside `foreplay`, misplaced `climax`/`safeword`/`deeper`, and parameter errors in real time.
  - Catches foreign language habits (`if`/`elif`/`else`, `for`/`while`, `def`/`function`, `let`/`var`/`const`, `class`/`extends`/`implements`, `return`/`break`/`continue`, `try`/`catch`/`except`/`finally`, `throw`/`raise`, `true`/`false`/`None`/`null`, `this`/`super`, `&&`/`||`/`!`/`===`/`!==`/`++`/`--`/`#` comments, `console.log()`, `.append()`, `.pop()`, `len()`, etc.) with one-click Quick Fixes.
  - Flags missing `aftercare` (with Quick Fix), unreachable code after `climax` (`PrematureClimaxError`), invalid jump statements inside `soothe` (`climax`/`safeword`/`deeper`), `chastity`/reserved-name violations, duplicate declarations, and OOP/`contract` breaches.
- **Go to Definition (`Ctrl+Click` / `F12`) & Document Outline (`Ctrl+Shift+O`)** across local symbols and `.lx` files loaded via `invite`.
- **17 Code Snippets, Erxe Alili Extension Icon, Purple-Heart `.lx` File Icon, and Alili Dark & Alili Light Themes**.

## Installation / Update

> **Note:** Simply copying files into `.vscode/extensions/` may fail to register in modern VS Code's `extensions.json`. Use the official `.vsix` installation methods below.

### 1) One-Click Installer Script (Recommended)

**Build & install directly from a local clone** (no Node.js / `vsce` needed; uses Python 3):

```powershell
# Windows (PowerShell)
powershell -ExecutionPolicy Bypass -File .\lustyx-vscode\install.ps1
```

```sh
# macOS / Linux
sh lustyx-vscode/install.sh
```

**Download & install directly from GitHub Releases** (with SHA-256 verification):

```powershell
# Windows (PowerShell)
irm https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/lustyx-vscode/install.ps1 | iex
```

```sh
# macOS / Linux
curl -fsSL https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/lustyx-vscode/install.sh | sh
```

- Pass `-Editor cursor` / `--editor cursor` to install into another VS Code-compatible editor.
- Uninstall via `.\lustyx-vscode\install.ps1 -Uninstall` or `sh lustyx-vscode/install.sh --uninstall`.

### 2) Build `.vsix` Package Manually (No Node / `vsce` Required)

```bash
python lustyx-vscode/build_vsix.py
code --install-extension lustyx-vscode/lustyx-lang-0.1.2.vsix --force
```

Or open the Extensions view (`Ctrl+Shift+X`) → `...` menu → **`Install from VSIX...`** and select `lustyx-lang-0.1.2.vsix`.

### 3) Link Folder During Development

1. Press `Ctrl+Shift+P` in VS Code.
2. Run **`Developer: Install Extension from Location...`**.
3. Select the `lustyx-vscode` folder (containing `package.json`) and reload the window.

## Settings

- `lustyx.language` (default `"auto"`): Language for diagnostics, hover docs, extension messages, and CLI `--lang` (`"auto"` / `"ko"` / `"en"`).
- `lustyx.diagnostics.enable` (default `true`): Enable real-time static diagnostics and Quick Fixes for `.lx` files.
- `lustyx.diagnostics.checkUndefined` (default `true`): Warn on undefined identifiers and variable assignments without `touch`.
- `lustyx.runner.mode` (default `"auto"`): Default runtime for the Run button (`"auto"` / `"executable"` / `"python"`).
- `lustyx.runner.executablePath` (default `""`): Path to the `lustyx` binary (auto-discovered on `PATH` and default Windows/Linux Setup Wizard and `install.ps1`/`install.sh` install paths if empty).
- `lustyx.runner.pythonPath` (default `""`): Path to Python executable (auto-discovered if empty).
- `lustyx.runner.interpreterPath` (default `""`): Path to the `lustyx` package root or `lustyx/__main__.py` (supports `${workspaceFolder}`).
- `lustyx.runner.quiet` (default `false`): Pass `-q` (`--quiet`) to suppress `whisper()` output.
- `lustyx.runner.saveBeforeRun` (default `true`): Auto-save dirty `.lx` files before running or checking.
- `lustyx.runner.clearTerminal` (default `false`): Clear the Lustyx terminal before each run.
- `lustyx.runner.extraArgs` (default `[]`): Extra CLI arguments placed before the script path (e.g. `["-i"]`).
- `lustyx.runner.integrateCodeRunner` (default `true`): Automatically sync `.lx` executor into Code Runner when installed.

## License

This extension is distributed under the **MIT License**. See [`LICENSE`](LICENSE) for details.
