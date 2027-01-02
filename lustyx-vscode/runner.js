'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { tr } = require('./languageData');

function isFile(filePath) {
  if (!filePath) return false;
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function expandWorkspaceVar(rawPath, workspaceFolders) {
  if (!rawPath || typeof rawPath !== 'string') return '';
  let resolved = rawPath.trim();
  if (!resolved) return '';
  if (resolved === '~' || resolved.startsWith('~/') || resolved.startsWith('~\\')) {
    resolved = path.join(os.homedir(), resolved.slice(1));
  }
  if (workspaceFolders && workspaceFolders.length > 0 && resolved.includes('${workspaceFolder}')) {
    resolved = resolved.replace(/\$\{workspaceFolder\}/g, workspaceFolders[0]);
  }
  return resolved;
}

function isWindowsAppsStub(filePath) {
  return /[/\\]Microsoft[/\\]WindowsApps[/\\]/i.test(filePath);
}

/**
 * Searches PATH for one of the candidate binary names.
 * On Windows, prefers real executables over Microsoft\WindowsApps stubs.
 */
function findOnPath(candidates, envPath, platform = process.platform, options = {}) {
  const allowStub = options.allowStub !== false;
  const pathStr = envPath !== undefined ? envPath : process.env.PATH || process.env.Path || '';
  if (!pathStr) return null;
  const sep = platform === 'win32' ? ';' : ':';
  const dirs = pathStr.split(sep).filter(Boolean);
  const exts = platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];

  let fallbackStub = null;

  for (const rawDir of dirs) {
    const dir = rawDir.trim().replace(/^"(.*)"$/, '$1');
    if (!dir) continue;
    for (const name of candidates) {
      const hasExt = path.extname(name) !== '';
      const tryExts = hasExt ? [''] : exts;
      for (const ext of tryExts) {
        const full = path.join(dir, name + ext);
        if (!isFile(full)) continue;
        if (platform === 'win32' && isWindowsAppsStub(full)) {
          if (allowStub && !fallbackStub) fallbackStub = full;
          continue;
        }
        return full;
      }
    }
  }

  return allowStub ? fallbackStub : null;
}

/**
 * Resolves the standalone `lustyx` executable.
 */
function resolveExecutableRuntime(options = {}) {
  const platform = options.platform || process.platform;
  const workspaceFolders = options.workspaceFolders || [];
  const env = options.env || process.env;
  const configured = expandWorkspaceVar(options.executablePath || '', workspaceFolders);

  if (configured) {
    if (path.isAbsolute(configured) || configured.includes('/') || configured.includes('\\')) {
      const abs =
        !path.isAbsolute(configured) && workspaceFolders.length > 0
          ? path.resolve(workspaceFolders[0], configured)
          : configured;
      if (isFile(abs)) {
        return {
          ok: true,
          mode: 'executable',
          executable: abs,
          argsPrefix: [],
          source: 'setting',
        };
      }
      return {
        ok: false,
        mode: 'executable',
        missing: 'executable',
        reason: tr(`설정한 실행 파일을 찾을 수 없습니다: ${abs}`, `Configured executable not found: ${abs}`),
      };
    }
    const foundConfigured = findOnPath([configured], env.PATH || env.Path, platform);
    if (foundConfigured) {
      return {
        ok: true,
        mode: 'executable',
        executable: foundConfigured,
        argsPrefix: [],
        source: 'setting',
      };
    }
    return {
      ok: false,
      mode: 'executable',
      missing: 'executable',
      reason: tr(`PATH에서 설정한 실행 파일 '${configured}'을(를) 찾을 수 없습니다.`, `Configured executable '${configured}' not found on PATH.`),
    };
  }

  const binNames = platform === 'win32' ? ['lustyx.exe'] : ['lustyx'];

  // 1. PATH lookup (matches what the user runs directly in terminal)
  const onPath = findOnPath(['lustyx'], env.PATH || env.Path, platform);
  if (onPath) {
    return {
      ok: true,
      mode: 'executable',
      executable: onPath,
      argsPrefix: [],
      source: 'path',
    };
  }

  // 2. Default global install directories (Setup Wizards / install.ps1 / install.sh)
  const defaultDirs = [];
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const programFiles = env.ProgramFiles || env.PROGRAMFILES || 'C:\\Program Files';
    defaultDirs.push(
      path.join(localAppData, 'Programs', 'Lustyx', 'bin'),
      path.join(localAppData, 'Lustyx', 'bin'),
      path.join(programFiles, 'Lustyx', 'bin')
    );
  } else {
    const xdgDataHome = env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
    defaultDirs.push(
      path.join(os.homedir(), '.local', 'bin'),
      path.join(xdgDataHome, 'lustyx', 'bin'),
      '/usr/local/bin',
      '/opt/lustyx/bin',
      '/opt/homebrew/bin'
    );
  }
  for (const dir of defaultDirs) {
    for (const bin of binNames) {
      const full = path.join(dir, bin);
      if (isFile(full)) {
        return {
          ok: true,
          mode: 'executable',
          executable: full,
          argsPrefix: [],
          source: 'default-install',
        };
      }
    }
  }

  // 3. Last-resort fallback: locally built binary in workspace `dist/`
  for (const ws of workspaceFolders) {
    for (const bin of binNames) {
      const distCandidate = path.join(ws, 'dist', bin);
      if (isFile(distCandidate)) {
        return {
          ok: true,
          mode: 'executable',
          executable: distCandidate,
          argsPrefix: [],
          source: 'workspace-dist',
        };
      }
    }
  }

  return {
    ok: false,
    mode: 'executable',
    missing: 'executable',
    reason:
      tr("설치된 'lustyx' 실행 파일을 찾지 못했습니다. 설치 마법사(Windows/Linux) 또는 install.ps1 / install.sh로 설치하거나 설정 'lustyx.runner.executablePath'를 지정하세요.", "Could not find an installed 'lustyx' executable. Install it via the Windows/Linux Setup Wizard or install.ps1 / install.sh, or set 'lustyx.runner.executablePath'."),
  };
}

function isPackageRoot(dirPath) {
  if (!dirPath) return false;
  return (
    isFile(path.join(dirPath, 'lustyx', '__main__.py')) &&
    isFile(path.join(dirPath, 'lustyx', '__init__.py'))
  );
}

/**
 * Searches for the `lustyx` package root (or a custom .py entrypoint)
 * near the target file, in workspaces, or beside the extension.
 */
function findInterpreterScript(options = {}) {
  const workspaceFolders = options.workspaceFolders || [];
  const configured = expandWorkspaceVar(options.interpreterPath || '', workspaceFolders);

  if (configured) {
    const abs =
      !path.isAbsolute(configured) && workspaceFolders.length > 0
        ? path.resolve(workspaceFolders[0], configured)
        : configured;
    if (isPackageRoot(abs)) {
      return { path: abs, kind: 'package', source: 'setting' };
    }
    if (path.basename(abs) === 'lustyx' && isFile(path.join(abs, '__main__.py'))) {
      return { path: path.dirname(abs), kind: 'package', source: 'setting' };
    }
    if (
      path.basename(abs) === '__main__.py' &&
      path.basename(path.dirname(abs)) === 'lustyx' &&
      isFile(abs)
    ) {
      return { path: path.dirname(path.dirname(abs)), kind: 'package', source: 'setting' };
    }
    if (isFile(abs)) {
      return { path: abs, kind: 'script', source: 'setting' };
    }
    return { path: null, configuredPath: abs, source: 'setting-missing' };
  }

  // 1. Walk up from target .lx file directory (max 6 levels)
  if (options.targetFile) {
    let dir = path.dirname(path.resolve(options.targetFile));
    for (let i = 0; i < 6; i++) {
      if (isPackageRoot(dir)) {
        return { path: dir, kind: 'package', source: 'ancestor' };
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }

  // 2. Workspace folders
  for (const ws of workspaceFolders) {
    if (isPackageRoot(ws)) {
      return { path: ws, kind: 'package', source: 'workspace' };
    }
  }

  // 3. Parent directory of the extension itself (when running directly from the repo)
  if (options.extensionPath) {
    const parentDir = path.resolve(options.extensionPath, '..');
    if (isPackageRoot(parentDir)) {
      return { path: parentDir, kind: 'package', source: 'extension-parent' };
    }
  }

  return { path: null, source: 'not-found' };
}

/**
 * Resolves the Python executable + `lustyx` package (`-m lustyx`) runtime.
 */
function resolvePythonRuntime(options = {}) {
  const platform = options.platform || process.platform;
  const workspaceFolders = options.workspaceFolders || [];
  const env = options.env || process.env;

  const scriptInfo = findInterpreterScript(options);
  if (!scriptInfo.path) {
    const msg =
      scriptInfo.source === 'setting-missing'
        ? tr(`설정한 lustyx 패키지/인터프리터 경로를 찾을 수 없습니다: ${scriptInfo.configuredPath}`, `Configured lustyx package/interpreter path not found: ${scriptInfo.configuredPath}`)
        : tr("lustyx 패키지(lustyx/__main__.py)를 찾지 못했습니다. 설정 'lustyx.runner.interpreterPath'에서 경로를 지정하세요.", "Could not find the lustyx package (lustyx/__main__.py). Set its path in 'lustyx.runner.interpreterPath'.");
    return {
      ok: false,
      mode: 'python',
      missing: 'script',
      reason: msg,
    };
  }

  const configuredPy = expandWorkspaceVar(options.pythonPath || '', workspaceFolders);
  let pyBin = null;
  if (configuredPy) {
    if (path.isAbsolute(configuredPy) || configuredPy.includes('/') || configuredPy.includes('\\')) {
      const abs =
        !path.isAbsolute(configuredPy) && workspaceFolders.length > 0
          ? path.resolve(workspaceFolders[0], configuredPy)
          : configuredPy;
      if (!isFile(abs)) {
        return {
          ok: false,
          mode: 'python',
          missing: 'python',
          reason: tr(`설정한 Python 실행 파일을 찾을 수 없습니다: ${abs}`, `Configured Python executable not found: ${abs}`),
        };
      }
      pyBin = abs;
    } else {
      pyBin = findOnPath([configuredPy], env.PATH || env.Path, platform);
      if (!pyBin) {
        return {
          ok: false,
          mode: 'python',
          missing: 'python',
          reason: tr(`PATH에서 설정한 Python '${configuredPy}'을(를) 찾을 수 없습니다.`, `Configured Python '${configuredPy}' not found on PATH.`),
        };
      }
    }
  } else {
    const pathVal = env.PATH || env.Path;
    if (platform === 'win32') {
      pyBin =
        findOnPath(['python', 'python3'], pathVal, platform, { allowStub: false }) ||
        findOnPath(['py'], pathVal, platform, { allowStub: false }) ||
        findOnPath(['python', 'python3'], pathVal, platform, { allowStub: true });
    } else {
      pyBin = findOnPath(['python3', 'python'], pathVal, platform);
    }
    if (!pyBin) {
      return {
        ok: false,
        mode: 'python',
        missing: 'python',
        reason:
          tr("시스템에서 Python 실행 파일(python / python3)을 찾지 못했습니다. Python을 설치하거나 설정 'lustyx.runner.pythonPath'를 지정하세요.", "Could not find a Python executable (python / python3). Install Python or set 'lustyx.runner.pythonPath'."),
      };
    }
  }

  const baseName = path.basename(pyBin).toLowerCase();
  const pyExtra = baseName === 'py' || baseName === 'py.exe' ? ['-3'] : [];

  if (scriptInfo.kind === 'package') {
    return {
      ok: true,
      mode: 'python',
      executable: pyBin,
      argsPrefix: [...pyExtra, '-m', 'lustyx'],
      packageRoot: scriptInfo.path,
      scriptPath: path.join(scriptInfo.path, 'lustyx', '__main__.py'),
      source: scriptInfo.source,
    };
  }

  return {
    ok: true,
    mode: 'python',
    executable: pyBin,
    argsPrefix: [...pyExtra, scriptInfo.path],
    packageRoot: '',
    scriptPath: scriptInfo.path,
    source: scriptInfo.source,
  };
}

/**
 * Resolves the requested runtime mode ('auto' | 'executable' | 'python').
 */
function resolveRuntime(requestedMode, options = {}) {
  const mode = requestedMode || 'auto';
  if (mode === 'executable') return resolveExecutableRuntime(options);
  if (mode === 'python') return resolvePythonRuntime(options);

  // Auto mode:
  // 1. Respect explicit path configuration
  if (options.interpreterPath && options.interpreterPath.trim()) {
    const py = resolvePythonRuntime(options);
    if (py.ok) return py;
    const exe = resolveExecutableRuntime(options);
    return exe.ok ? exe : py;
  }
  if (options.executablePath && options.executablePath.trim()) {
    const exe = resolveExecutableRuntime(options);
    if (exe.ok) return exe;
    const py = resolvePythonRuntime(options);
    return py.ok ? py : exe;
  }

  // 2. If a local lustyx package sits in the workspace or file ancestor, prefer Python (repo workflow)
  const scriptInfo = findInterpreterScript(options);
  if (scriptInfo.path && (scriptInfo.source === 'ancestor' || scriptInfo.source === 'workspace')) {
    const py = resolvePythonRuntime(options);
    if (py.ok) return py;
  }

  // 3. Otherwise prefer installed standalone executable (`lustyx`), falling back to Python
  const exe = resolveExecutableRuntime(options);
  if (exe.ok) return exe;

  const py = resolvePythonRuntime(options);
  if (py.ok) return py;

  return {
    ok: false,
    mode: 'auto',
    missing: 'both',
    reason:
      tr("Lustyx 실행기(lustyx 실행 파일 또는 Python + lustyx 패키지)를 찾지 못했습니다. 설정에서 경로를 지정하거나 실행 파일을 설치하세요.", "Could not find a Lustyx runtime (lustyx executable or Python + lustyx package). Configure a path in settings or install the executable."),
  };
}

/**
 * Builds the exact argv array `[executable, ...args]` for running or checking a `.lx` file.
 */
function buildRunCommandParts(resolved, filePath, runOptions = {}) {
  const parts = [resolved.executable, ...(resolved.argsPrefix || [])];
  if (runOptions.lang === 'ko' || runOptions.lang === 'en') {
    parts.push('--lang', runOptions.lang);
  }
  if (runOptions.check) {
    parts.push('--check');
  } else if (runOptions.quiet) {
    parts.push('-q');
  }
  if (Array.isArray(runOptions.extraArgs)) {
    for (const arg of runOptions.extraArgs) {
      if (typeof arg === 'string' && arg.length > 0) {
        parts.push(arg);
      }
    }
  }
  parts.push(filePath);
  return parts;
}

/**
 * Detects the shell family for safe quoting in VS Code's integrated terminal.
 */
function detectShellKind(shellPath, platform = process.platform) {
  const base = (shellPath || '').split(/[\\/]/).pop().toLowerCase();
  if (base.includes('powershell') || base.includes('pwsh')) return 'powershell';
  if (base.includes('cmd.exe') || base === 'cmd') return 'cmd';
  if (base.includes('fish')) return 'fish';
  if (base.includes('bash') || base.includes('zsh') || base === 'sh' || base === 'sh.exe' || base.includes('wsl')) {
    return 'posix';
  }
  return platform === 'win32' ? 'powershell' : 'posix';
}

function quotePowerShell(arg) {
  return `'${String(arg).replace(/'/g, "''")}'`;
}

function quoteCmd(arg) {
  const s = String(arg).replace(/[\r\n]/g, '');
  if (!/[\s"&|<>^()%!]/.test(s) && s.length > 0) return s;
  const escaped = s
    .replace(/(\\+)(?="|$)/g, '$1$1')
    .replace(/"/g, '""')
    .replace(/%/g, '"^%"');
  return `"${escaped}"`;
}

function quotePosix(arg) {
  return `'${String(arg).replace(/'/g, "'\\''")}'`;
}

/**
 * Formats a shell-safe command line for sending to an integrated terminal.
 */
function formatTerminalCommand(commandParts, shellKind, options = {}) {
  const segments = [];
  if (shellKind === 'powershell') {
    if (options.clear) segments.push('Clear-Host');
    if (options.cwd) segments.push(`Set-Location -LiteralPath ${quotePowerShell(options.cwd)}`);
    if (options.pythonPath) {
      const quotedPy = quotePowerShell(options.pythonPath);
      segments.push(
        `if (-not (($env:PYTHONPATH -split ';') -contains ${quotedPy})) { $env:PYTHONPATH = ${quotedPy} + $(if ($env:PYTHONPATH) { ';' + $env:PYTHONPATH } else { '' }) }`
      );
    }
    segments.push(`& ${commandParts.map(quotePowerShell).join(' ')}`);
    return segments.join('; ');
  }
  if (shellKind === 'cmd') {
    if (options.clear) segments.push('cls');
    if (options.cwd) segments.push(`cd /d ${quoteCmd(options.cwd)}`);
    if (options.pythonPath) {
      const cleanPy = String(options.pythonPath).replace(/[\r\n"]/g, '');
      if (cleanPy.includes('%')) {
        const findstrPy = cleanPy.replace(/%/g, '"^%"');
        const caretPy = cleanPy.replace(/([&|<>^()%])/g, '^$1');
        segments.push(
          `(if defined PYTHONPATH (echo ";%PYTHONPATH%;" | findstr /i /l /c:";${findstrPy};" >nul || (set _LX_PY=${caretPy}&& call set "PYTHONPATH=%_LX_PY%;%PYTHONPATH%" && set _LX_PY=)) else (set PYTHONPATH=${caretPy}))`
        );
      } else {
        segments.push(
          `(if defined PYTHONPATH (echo ";%PYTHONPATH%;" | findstr /i /l /c:";${cleanPy};" >nul || set "PYTHONPATH=${cleanPy};%PYTHONPATH%") else (set "PYTHONPATH=${cleanPy}"))`
        );
      }
    }
    segments.push(commandParts.map(quoteCmd).join(' '));
    return segments.join(' && ');
  }
  if (shellKind === 'fish') {
    if (options.clear) segments.push('clear');
    if (options.cwd) segments.push(`cd ${quotePosix(options.cwd)}`);
    const cmdStr = commandParts.map(quotePosix).join(' ');
    if (options.pythonPath) {
      segments.push(`env PYTHONPATH=(string join ':' -- ${quotePosix(options.pythonPath)} $PYTHONPATH) ${cmdStr}`);
    } else {
      segments.push(cmdStr);
    }
    return segments.join('; and ');
  }
  // posix (bash / zsh / sh / git-bash)
  const platform = options.platform || process.platform;
  const pathSep = platform === 'win32' ? ';' : ':';
  if (options.clear) segments.push('clear');
  if (options.cwd) segments.push(`cd ${quotePosix(options.cwd)}`);
  const cmdStr = commandParts.map(quotePosix).join(' ');
  if (options.pythonPath) {
    segments.push(`PYTHONPATH=${quotePosix(options.pythonPath)}\${PYTHONPATH:+${pathSep}$PYTHONPATH} ${cmdStr}`);
  } else {
    segments.push(cmdStr);
  }
  return segments.join(' && ');
}

function quoteCodeRunnerArg(arg, platform = process.platform) {
  const s = String(arg);
  if (/[\s"&|<>^();$`'%!]/.test(s) || s.length === 0) {
    if (platform !== 'win32') {
      return quotePosix(s);
    }
    return `"${s.replace(/"/g, '\\"')}"`;
  }
  return s;
}

/**
 * Builds a Code Runner `executorMapByFileExtension[".lx"]` command string.
 * Leaves out the trailing file placeholder so Code Runner appends the target file safely.
 */
function buildCodeRunnerExecutorCommand(resolved, options = {}) {
  if (!resolved || !resolved.ok) return '';
  const platform = options.platform || process.platform;
  const env = options.env || process.env;
  const pathVal = env.PATH || env.Path;
  const parts = [];

  if (resolved.mode === 'executable') {
    const exeCmd =
      resolved.source === 'path' ? 'lustyx' : quoteCodeRunnerArg(resolved.executable, platform);
    parts.push(exeCmd);
  } else {
    const base = path.basename(resolved.executable);
    const shortName = platform === 'win32' ? base.replace(/\.exe$/i, '') : base;
    const isExplicitPath =
      options.pythonPath &&
      (path.isAbsolute(options.pythonPath) ||
        options.pythonPath.includes('/') ||
        options.pythonPath.includes('\\'));
    const onPath = !isExplicitPath && findOnPath([shortName], pathVal, platform);
    const pyCmd =
      onPath && path.resolve(onPath) === path.resolve(resolved.executable)
        ? shortName
        : quoteCodeRunnerArg(resolved.executable, platform);
    parts.push(pyCmd);

    const argsPrefix = resolved.argsPrefix || [];
    if (argsPrefix[0] === '-3') {
      parts.push('-3');
    }
    parts.push('-X', 'utf8', '-u');

    if (resolved.packageRoot) {
      if (options.launcherPath) {
        parts.push(quoteCodeRunnerArg(options.launcherPath, platform), quoteCodeRunnerArg(resolved.packageRoot, platform));
      } else {
        parts.push('-m', 'lustyx');
      }
    } else if (resolved.scriptPath) {
      parts.push(quoteCodeRunnerArg(resolved.scriptPath, platform));
    }
  }

  if (options.lang === 'ko' || options.lang === 'en') {
    parts.push('--lang', options.lang);
  }
  if (options.quiet) {
    parts.push('-q');
  }
  if (Array.isArray(options.extraArgs)) {
    for (const arg of options.extraArgs) {
      if (typeof arg === 'string' && arg.length > 0) {
        parts.push(quoteCodeRunnerArg(arg, platform));
      }
    }
  }

  return parts.join(' ');
}

module.exports = {
  isPackageRoot,
  findOnPath,
  findInterpreterScript,
  resolveExecutableRuntime,
  resolvePythonRuntime,
  resolveRuntime,
  buildRunCommandParts,
  buildCodeRunnerExecutorCommand,
  detectShellKind,
  formatTerminalCommand,
};
