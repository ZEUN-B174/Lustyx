'use strict';

/**
 * Execution commands, integrated terminal management, and Code Runner integration.
 */

const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const vscode = require('vscode');
const { analyzeDocument } = require('../analyzer');
const { tr } = require('../languageData');
const {
  resolveRuntime,
  resolveExecutableRuntime,
  resolvePythonRuntime,
  buildRunCommandParts,
  buildCodeRunnerExecutorCommand,
  detectShellKind,
  formatTerminalCommand,
} = require('../runner');
const {
  LANGUAGE_ID,
  TERMINAL_NAME,
  CODE_RUNNER_EXTENSION_ID,
  CODE_RUNNER_SYNC_STATE_KEY,
  getLustTerminal,
  setLustTerminal,
  enqueueCodeRunnerSync,
  syncExtensionLanguage,
} = require('./state');

function getWorkspaceFolderPaths() {
  return (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath);
}

function getRunnerOptions(extensionPath, targetFile) {
  const config = vscode.workspace.getConfiguration('lustyx');
  return {
    executablePath: config.get('runner.executablePath', ''),
    pythonPath: config.get('runner.pythonPath', ''),
    interpreterPath: config.get('runner.interpreterPath', ''),
    workspaceFolders: getWorkspaceFolderPaths(),
    extensionPath,
    targetFile,
  };
}

async function resolveTargetFileUri(resourceUri) {
  let uri = resourceUri;
  if (!uri || !(uri instanceof vscode.Uri)) {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      vscode.window.showWarningMessage(tr('실행할 Lustyx (.lx) 파일을 먼저 열거나 선택하세요.', 'Open or select a Lustyx (.lx) file first.'));
      return null;
    }
    uri = editor.document.uri;
  }

  if (uri.scheme !== 'file') {
    const saveAndRunBtn = tr('저장 후 실행', 'Save and Run');
    const pick = await vscode.window.showWarningMessage(
      tr('저장되지 않은 파일은 실행할 수 없습니다. 먼저 .lx 파일로 저장할까요?', 'Unsaved files cannot be executed. Save as a .lx file first?'),
      saveAndRunBtn
    );
    if (pick !== saveAndRunBtn) return null;
    await vscode.commands.executeCommand('workbench.action.files.save');
    const active = vscode.window.activeTextEditor;
    if (!active || active.document.uri.scheme !== 'file') return null;
    uri = active.document.uri;
  }

  const config = vscode.workspace.getConfiguration('lustyx');
  if (config.get('runner.saveBeforeRun', true)) {
    const openDoc = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString());
    if (openDoc && openDoc.isDirty) {
      await openDoc.save();
    }
  }

  return uri;
}

function getOrCreateLustTerminal(cwd) {
  const existing = getLustTerminal();
  if (existing && existing.exitStatus === undefined) {
    return existing;
  }
  const term = vscode.window.createTerminal({
    name: TERMINAL_NAME,
    cwd,
    env: {
      PYTHONUTF8: '1',
      PYTHONIOENCODING: 'utf-8',
    },
  });
  setLustTerminal(term);
  return term;
}

async function promptMissingRuntime(requestedMode, failedResult, context, targetUri) {
  const runnerOpts = getRunnerOptions(context.extensionPath, targetUri.fsPath);
  const btnRunPy = tr('Python으로 실행', 'Run with Python');
  const btnRunExe = tr('exe로 실행', 'Run with exe');
  const btnPickPkg = tr('lustyx 패키지 선택...', 'Select lustyx package...');
  const btnPickExe = tr('실행 파일 선택...', 'Select executable...');
  const btnOpenSettings = tr('설정 열기', 'Open Settings');
  const buttons = [];

  if (requestedMode === 'executable') {
    if (resolvePythonRuntime(runnerOpts).ok) {
      buttons.push(btnRunPy);
    }
    buttons.push(btnPickExe, btnOpenSettings);
  } else if (requestedMode === 'python') {
    if (failedResult.missing === 'script') {
      buttons.push(btnPickPkg);
    }
    if (resolveExecutableRuntime(runnerOpts).ok) {
      buttons.push(btnRunExe);
    }
    buttons.push(btnOpenSettings);
  } else {
    buttons.push(btnPickPkg, btnPickExe, btnOpenSettings);
  }

  const choice = await vscode.window.showErrorMessage(failedResult.reason, ...buttons);
  if (!choice) return;

  if (choice === btnRunPy) {
    await runLustyxFile(context, targetUri, 'python');
    return;
  }
  if (choice === btnRunExe) {
    await runLustyxFile(context, targetUri, 'executable');
    return;
  }
  if (choice === btnPickPkg) {
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      canSelectFolders: true,
      canSelectFiles: true,
      openLabel: tr('lustyx 패키지 루트 또는 __main__.py 선택', 'Select lustyx package root or __main__.py'),
      filters: { Python: ['py'] },
    });
    if (picked && picked[0]) {
      const cfg = vscode.workspace.getConfiguration('lustyx');
      await cfg.update('runner.interpreterPath', picked[0].fsPath, vscode.ConfigurationTarget.Global);
      await runLustyxFile(context, targetUri, 'python');
    }
    return;
  }
  if (choice === btnPickExe) {
    const filters =
      process.platform === 'win32'
        ? { Executable: ['exe', 'cmd', 'bat'] }
        : undefined;
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      openLabel: tr('lustyx 실행 파일 선택', 'Select lustyx executable'),
      filters,
    });
    if (picked && picked[0]) {
      const cfg = vscode.workspace.getConfiguration('lustyx');
      await cfg.update('runner.executablePath', picked[0].fsPath, vscode.ConfigurationTarget.Global);
      await runLustyxFile(context, targetUri, 'executable');
    }
    return;
  }
  if (choice === btnOpenSettings) {
    await vscode.commands.executeCommand('workbench.action.openSettings', 'lustyx.runner');
  }
}

async function runLustyxFile(context, resourceUri, forcedMode) {
  const targetUri = await resolveTargetFileUri(resourceUri);
  if (!targetUri) return;

  const config = vscode.workspace.getConfiguration('lustyx');
  const mode = forcedMode || config.get('runner.mode', 'auto');
  const runnerOpts = getRunnerOptions(context.extensionPath, targetUri.fsPath);
  const resolved = resolveRuntime(mode, runnerOpts);

  if (!resolved.ok) {
    await promptMissingRuntime(mode, resolved, context, targetUri);
    return;
  }

  const filePath = targetUri.fsPath;
  const cwd = path.dirname(filePath);
  const quiet = config.get('runner.quiet', false);
  const clearTerminal = config.get('runner.clearTerminal', false);
  const extraArgs = config.get('runner.extraArgs', []);

  const lang = syncExtensionLanguage(config);
  const cmdParts = buildRunCommandParts(resolved, filePath, { quiet, extraArgs, lang });
  const terminal = getOrCreateLustTerminal(cwd);
  const shellPath =
    (terminal.creationOptions && terminal.creationOptions.shellPath) || vscode.env.shell || '';
  const shellKind = detectShellKind(shellPath, process.platform);
  const cmdLine = formatTerminalCommand(cmdParts, shellKind, {
    cwd,
    clear: clearTerminal,
    pythonPath: resolved.packageRoot || '',
  });

  terminal.show(true);
  terminal.sendText(cmdLine, true);
}

function syncCodeRunnerIntegration(context, opts = { manual: false }) {
  return enqueueCodeRunnerSync(() => _syncCodeRunnerIntegrationImpl(context, opts));
}

async function _syncCodeRunnerIntegrationImpl(context, { manual = false } = {}) {
  const config = vscode.workspace.getConfiguration('lustyx');
  if (!manual && !config.get('runner.integrateCodeRunner', true)) {
    return;
  }

  const codeRunnerExt = vscode.extensions.getExtension(CODE_RUNNER_EXTENSION_ID);
  if (!codeRunnerExt) {
    if (manual) {
      vscode.window.showInformationMessage(
        tr('Code Runner 확장(formulahendry.code-runner)이 설치되어 있지 않습니다.', 'Code Runner extension (formulahendry.code-runner) is not installed.')
      );
    }
    return;
  }

  const activeDoc = vscode.window.activeTextEditor && vscode.window.activeTextEditor.document;
  const targetFile =
    activeDoc && activeDoc.languageId === LANGUAGE_ID && activeDoc.uri.scheme === 'file'
      ? activeDoc.uri.fsPath
      : '';
  const mode = config.get('runner.mode', 'auto');
  const runnerOpts = getRunnerOptions(context.extensionPath, targetFile);
  const resolved = resolveRuntime(mode, runnerOpts);

  if (!resolved.ok) {
    if (manual) {
      vscode.window.showWarningMessage(tr(`Code Runner 동기화 실패: ${resolved.reason}`, `Failed to sync Code Runner: ${resolved.reason}`));
    }
    return;
  }

  const quiet = config.get('runner.quiet', false);
  const extraArgs = config.get('runner.extraArgs', []);
  const launcherPath = path.join(context.extensionPath, 'py_launcher.py');
  const lang = syncExtensionLanguage(config);
  const desiredCmd = buildCodeRunnerExecutorCommand(resolved, {
    quiet,
    extraArgs,
    lang,
    launcherPath,
    executablePath: runnerOpts.executablePath,
    pythonPath: runnerOpts.pythonPath,
  });
  if (!desiredCmd) return;

  const codeRunnerSettings = vscode.workspace.getConfiguration('code-runner');
  const inspected = codeRunnerSettings.inspect('executorMapByFileExtension');
  const currentMap = { ...((inspected && inspected.globalValue) || {}) };
  const existing = currentMap['.lx'];
  const lastSynced = context.globalState.get(CODE_RUNNER_SYNC_STATE_KEY);

  if (!manual && existing !== undefined && existing !== lastSynced) {
    return;
  }

  if (existing !== desiredCmd) {
    await codeRunnerSettings.update(
      'executorMapByFileExtension',
      { ...currentMap, '.lx': desiredCmd },
      vscode.ConfigurationTarget.Global
    );
  }
  await context.globalState.update(CODE_RUNNER_SYNC_STATE_KEY, desiredCmd);

  if (manual) {
    vscode.window.showInformationMessage(
      tr(`Code Runner의 .lx 실행기를 동기화했습니다: ${desiredCmd}`, `Synced Code Runner .lx executor: ${desiredCmd}`)
    );
  }
}

async function checkLustyxFile(context, resourceUri) {
  const targetUri = await resolveTargetFileUri(resourceUri);
  if (!targetUri) return;

  const filePath = targetUri.fsPath;
  const fileName = path.basename(filePath);
  const config = vscode.workspace.getConfiguration('lustyx');
  const mode = config.get('runner.mode', 'auto');
  const runnerOpts = getRunnerOptions(context.extensionPath, filePath);
  const resolved = resolveRuntime(mode, runnerOpts);

  if (!resolved.ok) {
    // Fallback to built-in pure-JS parser when no external interpreter is installed
    try {
      const text = fs.readFileSync(filePath, 'utf8');
      const info = analyzeDocument(text, {
        checkUndefined: config.get('diagnostics.checkUndefined', true),
      });
      const errs = info.diagnostics.filter((d) => d.severity === 'error');
      if (errs.length === 0) {
        vscode.window.showInformationMessage(tr(`Lustyx 문법 검사 통과! (${fileName}, 내장 파서)`, `Lustyx syntax check passed! (${fileName}, built-in parser)`));
      } else {
        const first = errs[0];
        const pos = info.lineIndex.positionAt(first.start);
        vscode.window.showErrorMessage(
          tr(`Lustyx 문법 오류 ${errs.length}건 (${fileName}:${pos.line + 1}): ${first.message}`, `Lustyx syntax error (${errs.length} total; ${fileName}:${pos.line + 1}): ${first.message}`)
        );
      }
    } catch (err) {
      vscode.window.showErrorMessage(tr(`파일을 읽을 수 없습니다: ${err.message}`, `Failed to read file: ${err.message}`));
    }
    return;
  }

  const lang = syncExtensionLanguage(config);
  const cmdParts = buildRunCommandParts(resolved, filePath, { check: true, lang });
  const exe = cmdParts[0];
  const args = cmdParts.slice(1);
  const modeLabel = resolved.mode === 'python' ? 'Python' : 'exe';

  const execEnv = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', LUSTYX_LANG: lang };
  if (resolved.packageRoot) {
    execEnv.PYTHONPATH = execEnv.PYTHONPATH
      ? `${resolved.packageRoot}${path.delimiter}${execEnv.PYTHONPATH}`
      : resolved.packageRoot;
  }

  const isWinBatch = process.platform === 'win32' && /\.(cmd|bat)$/i.test(exe);
  const spawnExe = isWinBatch ? (process.env.ComSpec || 'cmd.exe') : exe;
  const spawnArgs = isWinBatch ? ['/d', '/s', '/c', `"${formatTerminalCommand(cmdParts, 'cmd')}"`] : args;
  const spawnOpts = {
    cwd: path.dirname(filePath),
    env: execEnv,
    timeout: 15000,
    ...(isWinBatch ? { windowsVerbatimArguments: true } : {}),
  };

  execFile(
    spawnExe,
    spawnArgs,
    spawnOpts,
    (err, _stdout, stderr) => {
      if (!err) {
        vscode.window.showInformationMessage(
          tr(`Lustyx --check (${modeLabel}): 문법 검사 통과! (${fileName})`, `Lustyx --check (${modeLabel}): Syntax check passed! (${fileName})`)
        );
        return;
      }
      const detail = (stderr || err.message || '').trim();
      const lineMatch = detail.match(/\[line\s+(\d+)\]/);
      vscode.window.showErrorMessage(tr(`Lustyx --check (${modeLabel}) 실패: ${detail}`, `Lustyx --check (${modeLabel}) failed: ${detail}`));

      if (lineMatch) {
        const lineNum = Math.max(0, parseInt(lineMatch[1], 10) - 1);
        const editor = vscode.window.visibleTextEditors.find((ed) =>
          process.platform === 'win32'
            ? ed.document.uri.fsPath.toLowerCase() === filePath.toLowerCase()
            : ed.document.uri.fsPath === filePath
        );
        if (editor) {
          const pos = new vscode.Position(lineNum, 0);
          editor.selection = new vscode.Selection(pos, pos);
          editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
        }
      }
    }
  );
}


module.exports = {
  getWorkspaceFolderPaths,
  getRunnerOptions,
  resolveTargetFileUri,
  getOrCreateLustTerminal,
  runLustyxFile,
  checkLustyxFile,
  syncCodeRunnerIntegration,
};
