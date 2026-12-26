'use strict';

/**
 * Shared state, document/external-module caches, language sync, and coordinate helpers.
 */

const fs = require('fs');
const path = require('path');
const vscode = require('vscode');
const { STDLIB, getLang, setLang } = require('../languageData');
const { analyzeDocument } = require('../analyzer');

const LANGUAGE_ID = 'lustyx';
const DIAGNOSTIC_SOURCE = 'Lustyx';
const TERMINAL_NAME = 'Lustyx';
const MAX_EXTERNAL_MODULE_BYTES = 256 * 1024;
const CODE_RUNNER_EXTENSION_ID = 'formulahendry.code-runner';
const CODE_RUNNER_SYNC_STATE_KEY = 'lustyx.lastSyncedCodeRunnerCmd';
const MAX_EXTERNAL_MODULE_CACHE = 64;

const docCache = new Map();
const externalModuleCache = new Map();
const debounceTimers = new Map();
let codeRunnerSyncChain = Promise.resolve();
let lustTerminal = null;

function getLustTerminal() {
  return lustTerminal;
}

function setLustTerminal(term) {
  lustTerminal = term;
}

function enqueueCodeRunnerSync(taskFn) {
  const run = codeRunnerSyncChain.then(taskFn, taskFn);
  codeRunnerSyncChain = run.catch(() => {});
  return run;
}

function resolveExtensionLang(config) {
  const cfg = config || vscode.workspace.getConfiguration('lustyx');
  const raw = String(cfg.get('language', 'auto') || 'auto').trim().toLowerCase();
  if (raw === 'ko' || raw === 'en') return raw;
  const vsLang = String((vscode.env && vscode.env.language) || 'ko').trim().toLowerCase();
  return vsLang.startsWith('ko') ? 'ko' : 'en';
}

function syncExtensionLanguage(config) {
  const next = resolveExtensionLang(config);
  const prev = getLang();
  setLang(next);
  if (prev !== next) {
    docCache.clear();
    externalModuleCache.clear();
  }
  return next;
}

function getAnalysis(document) {
  const config = vscode.workspace.getConfiguration('lustyx');
  const lang = syncExtensionLanguage(config);
  const checkUndefined = config.get('diagnostics.checkUndefined', true);
  const key = document.uri.toString();
  const cached = docCache.get(key);
  if (cached && cached.version === document.version && cached.checkUndefined === checkUndefined && cached.lang === lang) {
    return cached.info;
  }
  const info = analyzeDocument(document.getText(), {
    checkUndefined,
    getExternalModule(modPath) {
      const extFile = resolveLocalModuleFile(document, modPath);
      return extFile ? getExternalModuleAnalysis(extFile) : null;
    },
  });
  docCache.set(key, { version: document.version, checkUndefined, lang, info });
  return info;
}

function toVscodePosition(lineIndex, offset) {
  const p = lineIndex.positionAt(offset);
  return new vscode.Position(p.line, p.character);
}

function toVscodeRange(lineIndex, startOffset, endOffset) {
  return new vscode.Range(
    toVscodePosition(lineIndex, startOffset),
    toVscodePosition(lineIndex, endOffset)
  );
}

function resolveLocalModuleFile(document, modulePath) {
  if (!modulePath || Object.prototype.hasOwnProperty.call(STDLIB, modulePath)) return null;
  if (document.uri.scheme !== 'file') return null;
  const dir = path.dirname(document.uri.fsPath);
  const direct = path.resolve(dir, modulePath);
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) {
    return direct;
  }
  if (!modulePath.endsWith('.lx')) {
    const withExt = `${direct}.lx`;
    if (fs.existsSync(withExt) && fs.statSync(withExt).isFile()) {
      return withExt;
    }
  }
  return null;
}

function getExternalModuleAnalysis(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size > MAX_EXTERNAL_MODULE_BYTES) return null;
    const cached = externalModuleCache.get(filePath);
    if (cached && cached.mtimeMs === stat.mtimeMs) {
      return cached.info;
    }
    const text = fs.readFileSync(filePath, 'utf8');
    const info = analyzeDocument(text);
    if (externalModuleCache.size >= MAX_EXTERNAL_MODULE_CACHE) {
      const oldestKey = externalModuleCache.keys().next().value;
      if (oldestKey !== undefined) externalModuleCache.delete(oldestKey);
    }
    externalModuleCache.set(filePath, { mtimeMs: stat.mtimeMs, info });
    return info;
  } catch {
    return null;
  }
}

function clearDebounceTimers() {
  for (const timer of debounceTimers.values()) {
    clearTimeout(timer);
  }
  debounceTimers.clear();
}

function clearAllState() {
  clearDebounceTimers();
  docCache.clear();
  externalModuleCache.clear();
  lustTerminal = null;
}

module.exports = {
  LANGUAGE_ID,
  DIAGNOSTIC_SOURCE,
  TERMINAL_NAME,
  MAX_EXTERNAL_MODULE_BYTES,
  CODE_RUNNER_EXTENSION_ID,
  CODE_RUNNER_SYNC_STATE_KEY,
  MAX_EXTERNAL_MODULE_CACHE,
  docCache,
  externalModuleCache,
  debounceTimers,
  getLustTerminal,
  setLustTerminal,
  enqueueCodeRunnerSync,
  resolveExtensionLang,
  syncExtensionLanguage,
  getAnalysis,
  toVscodePosition,
  toVscodeRange,
  resolveLocalModuleFile,
  getExternalModuleAnalysis,
  clearDebounceTimers,
  clearAllState,
};
