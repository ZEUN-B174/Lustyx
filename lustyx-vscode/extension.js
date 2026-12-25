'use strict';

/**
 * Lustyx (.lx) VS Code Extension — Activation Entry Point
 * Modules live under ./src/ (state.js, providers.js, commands.js) and ./intellisense.js.
 */

const vscode = require('vscode');
const {
  DIAGNOSTIC_SOURCE,
  docCache,
  externalModuleCache,
  debounceTimers,
  getLustTerminal,
  setLustTerminal,
  syncExtensionLanguage,
  clearDebounceTimers,
  clearAllState,
} = require('./src/state');
const {
  createCompletionProvider,
  createHoverProvider,
  createSignatureHelpProvider,
  createDefinitionProvider,
  createDocumentSymbolProvider,
  createSemanticTokensProvider,
  createCodeActionProvider,
  updateDiagnostics,
  scheduleDiagnostics,
} = require('./src/providers');
const {
  runLustyxFile,
  checkLustyxFile,
  syncCodeRunnerIntegration,
} = require('./src/commands');

function activate(context) {
  syncExtensionLanguage();
  const diagnosticCollection = vscode.languages.createDiagnosticCollection(DIAGNOSTIC_SOURCE);

  context.subscriptions.push(
    new vscode.Disposable(() => {
      clearDebounceTimers();
    }),
    diagnosticCollection,
    createCompletionProvider(),
    createHoverProvider(),
    createSignatureHelpProvider(),
    createDefinitionProvider(),
    createDocumentSymbolProvider(),
    createSemanticTokensProvider(),
    createCodeActionProvider(),
    vscode.commands.registerCommand('lustyx.runFile', (uri) =>
      runLustyxFile(context, uri, null)
    ),
    vscode.commands.registerCommand('lustyx.runFileExecutable', (uri) =>
      runLustyxFile(context, uri, 'executable')
    ),
    vscode.commands.registerCommand('lustyx.runFilePython', (uri) =>
      runLustyxFile(context, uri, 'python')
    ),
    vscode.commands.registerCommand('lustyx.checkFile', (uri) =>
      checkLustyxFile(context, uri)
    ),
    vscode.commands.registerCommand('lustyx.syncCodeRunner', () =>
      syncCodeRunnerIntegration(context, { manual: true })
    ),
    vscode.window.onDidCloseTerminal((closed) => {
      if (closed === getLustTerminal()) {
        setLustTerminal(null);
      }
    }),
    vscode.workspace.onDidOpenTextDocument((doc) => updateDiagnostics(doc, diagnosticCollection)),
    vscode.workspace.onDidChangeTextDocument((ev) => scheduleDiagnostics(ev.document, diagnosticCollection)),
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (doc && doc.languageId === 'lustyx') {
        docCache.clear();
        if (doc.uri && doc.uri.scheme === 'file') {
          externalModuleCache.delete(doc.uri.fsPath);
        }
        for (const openDoc of vscode.workspace.textDocuments) {
          updateDiagnostics(openDoc, diagnosticCollection);
        }
        return;
      }
      updateDiagnostics(doc, diagnosticCollection);
    }),
    vscode.workspace.onDidCloseTextDocument((doc) => {
      const key = doc.uri.toString();
      if (debounceTimers.has(key)) {
        clearTimeout(debounceTimers.get(key));
        debounceTimers.delete(key);
      }
      docCache.delete(key);
      diagnosticCollection.delete(doc.uri);
    }),
    vscode.workspace.onDidChangeConfiguration((ev) => {
      const langChanged = ev.affectsConfiguration('lustyx.language');
      if (langChanged) {
        syncExtensionLanguage();
      }
      if (
        langChanged ||
        ev.affectsConfiguration('lustyx.diagnostics.enable') ||
        ev.affectsConfiguration('lustyx.diagnostics.checkUndefined')
      ) {
        for (const doc of vscode.workspace.textDocuments) {
          updateDiagnostics(doc, diagnosticCollection);
        }
      }
      if (
        langChanged ||
        ev.affectsConfiguration('lustyx.runner.mode') ||
        ev.affectsConfiguration('lustyx.runner.executablePath') ||
        ev.affectsConfiguration('lustyx.runner.pythonPath') ||
        ev.affectsConfiguration('lustyx.runner.interpreterPath') ||
        ev.affectsConfiguration('lustyx.runner.quiet') ||
        ev.affectsConfiguration('lustyx.runner.extraArgs') ||
        ev.affectsConfiguration('lustyx.runner.integrateCodeRunner')
      ) {
        syncCodeRunnerIntegration(context, { manual: false }).catch(() => {});
      }
    })
  );

  // Diagnose already-open Lustyx files on activation
  for (const doc of vscode.workspace.textDocuments) {
    updateDiagnostics(doc, diagnosticCollection);
  }

  syncCodeRunnerIntegration(context, { manual: false }).catch(() => {});
}

function deactivate() {
  clearAllState();
}

module.exports = {
  activate,
  deactivate,
};
