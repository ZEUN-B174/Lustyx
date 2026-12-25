'use strict';

const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const vscode = require('vscode');
const {
  KEYWORDS,
  SPECIAL_VARS,
  SPECIAL_METHODS,
  CAST_TYPES,
  FITS_TYPES,
  ERROR_TYPES,
  DECORATORS,
  BUILTINS,
  METHODS_BY_TYPE,
  STDLIB,
  ALL_METHODS_BY_NAME,
  getLang,
  setLang,
  tr,
} = require('./languageData');
const {
  analyzeDocument,
  inferExpressionType,
  extractReceiverExpression,
  findEnclosingRole,
  resolveVariableAt,
  resolveFunctionAt,
  resolveExportedFunction,
  getRoleMembers,
  findRoleInit,
  getAutoConstructorParams,
  getCallContext,
  isInRanges,
  isOffsetInComment,
  isOffsetInString,
  isDeclarationNamePosition,
} = require('./analyzer');
const {
  resolveRuntime,
  resolveExecutableRuntime,
  resolvePythonRuntime,
  buildRunCommandParts,
  buildCodeRunnerExecutorCommand,
  detectShellKind,
  formatTerminalCommand,
} = require('./runner');

const LANGUAGE_ID = 'lustyx';
const DIAGNOSTIC_SOURCE = 'Lustyx';
const TERMINAL_NAME = 'Lustyx';
const MAX_EXTERNAL_MODULE_BYTES = 256 * 1024;
const CODE_RUNNER_EXTENSION_ID = 'formulahendry.code-runner';
const CODE_RUNNER_SYNC_STATE_KEY = 'lustyx.lastSyncedCodeRunnerCmd';

// Cache analyzed documents by URI + version + options
const docCache = new Map();
// Cache external .lx module analyses by absolute file path + mtimeMs (capped at 64 entries)
const externalModuleCache = new Map();
const MAX_EXTERNAL_MODULE_CACHE = 64;
// Active diagnostic debounce timers (cleared on deactivate)
const debounceTimers = new Map();
// Promise chain to serialize Code Runner config writes
let codeRunnerSyncChain = Promise.resolve();
// Shared Lustyx integrated terminal instance
let lustTerminal = null;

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
  const info = analyzeDocument(document.getText(), { checkUndefined });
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

/**
 * Resolves a local `invite "path"` module path relative to the current `.lx` file.
 */
function resolveLocalModuleFile(document, modulePath) {
  if (!modulePath || STDLIB[modulePath]) return null;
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

function buildMarkdownDoc(headerCode, detail, doc, example) {
  const md = new vscode.MarkdownString();
  md.isTrusted = false;
  if (headerCode) {
    md.appendCodeblock(headerCode, LANGUAGE_ID);
  }
  if (detail) {
    md.appendMarkdown(`**${detail}**\n\n`);
  }
  if (doc) {
    md.appendMarkdown(`${doc}\n`);
  }
  if (example) {
    md.appendMarkdown('\n---\n');
    md.appendCodeblock(example, LANGUAGE_ID);
  }
  return md;
}

function makeCallableSnippet(name, params, textAfterCursor) {
  // Don't append parens if '(' already follows the cursor
  if (/^\s*\(/.test(textAfterCursor || '')) {
    return name;
  }
  if (!params || params.length === 0) {
    return new vscode.SnippetString(`${name}()$0`);
  }
  return new vscode.SnippetString(`${name}($1)$0`);
}

function makeMethodCompletion(m, textAfterCursor, sortPrefix = '1') {
  const item = new vscode.CompletionItem(
    m.label,
    m.isProperty ? vscode.CompletionItemKind.Property : vscode.CompletionItemKind.Method
  );
  item.detail = m.signature || m.detail;
  item.documentation = buildMarkdownDoc(m.signature, m.detail, m.doc, m.example);
  item.sortText = `${sortPrefix}_${m.label}`;
  if (!m.isProperty) {
    item.insertText = makeCallableSnippet(m.label, m.params, textAfterCursor);
  }
  return item;
}

function makeRoleFieldCompletion(f, sortPrefix = '0') {
  const item = new vscode.CompletionItem(f.name, vscode.CompletionItemKind.Field);
  const typeLabel = f.inferredType ? `: ${f.inferredType}` : '';
  const staticPrefix = f.isStatic ? 'freeuse ' : '';
  const modLabel = `${staticPrefix}${f.visibility} ${f.isConst ? 'chastity' : 'touch'}`;
  item.detail = `(${f.declaredIn}) ${modLabel} ${f.name}${typeLabel}`;
  item.documentation = buildMarkdownDoc(
    `${modLabel} ${f.name}${f.initExpr ? ` = ${f.initExpr}` : ''}`,
    `${f.declaredIn} ${f.isStatic ? tr('freeuse 정적 필드', 'freeuse static field') : tr('필드', 'field')}`,
    f.initExpr ? tr(`초기값: \`${f.initExpr}\``, `Initial value: \`${f.initExpr}\``) : tr('초기값: `dry`', 'Initial value: `dry`')
  );
  item.sortText = `${sortPrefix}_0_${f.name}`;
  return item;
}

function makeRoleMethodCompletion(m, textAfterCursor, sortPrefix = '0') {
  const item = new vscode.CompletionItem(m.name, vscode.CompletionItemKind.Method);
  const staticPrefix = m.isStatic ? 'freeuse ' : '';
  const sig = `${staticPrefix}pose ${m.name}(${m.params.join(', ')})`;
  item.detail = `(${m.declaredIn}) ${m.visibility} ${sig}`;
  item.documentation = buildMarkdownDoc(sig, `${m.declaredIn} ${m.isStatic ? tr('freeuse 정적 메서드', 'freeuse static method') : tr('메서드', 'method')}`, '');
  item.sortText = `${sortPrefix}_1_${m.name}`;
  item.insertText = makeCallableSnippet(m.name, m.params, textAfterCursor);
  return item;
}

function makeExternalModuleCompletions(modInfo, modulePath, textAfterCursor) {
  const items = [];
  for (const fn of modInfo.functions) {
    if (!fn.isTopLevel || fn.isLocked) continue;
    const item = new vscode.CompletionItem(fn.name, vscode.CompletionItemKind.Function);
    const sig = `pose ${fn.name}(${fn.params.join(', ')})`;
    item.detail = `[${modulePath}] ${sig}`;
    item.documentation = buildMarkdownDoc(sig, tr(`모듈 '${modulePath}' 함수`, `Function from module '${modulePath}'`), '');
    item.insertText = makeCallableSnippet(fn.name, fn.params, textAfterCursor);
    items.push(item);
  }
  for (const r of modInfo.roles) {
    if (!r.isTopLevel || r.isLocked) continue;
    const item = new vscode.CompletionItem(r.name, vscode.CompletionItemKind.Class);
    const sig = `${r.isDom ? 'dom ' : ''}role ${r.name}`;
    item.detail = `[${modulePath}] ${sig}`;
    item.documentation = buildMarkdownDoc(sig, tr(`모듈 '${modulePath}' 클래스`, `Role from module '${modulePath}'`), '');
    items.push(item);
  }
  for (const c of modInfo.contracts) {
    if (!c.isTopLevel || c.isLocked) continue;
    const item = new vscode.CompletionItem(c.name, vscode.CompletionItemKind.Interface);
    item.detail = `[${modulePath}] contract ${c.name}`;
    items.push(item);
  }
  for (const v of modInfo.variables) {
    if (!v.isTopLevel || v.isLocked) continue; // Only top-level public exports
    const item = new vscode.CompletionItem(
      v.name,
      v.isConst ? vscode.CompletionItemKind.Constant : vscode.CompletionItemKind.Variable
    );
    item.detail = `[${modulePath}] ${v.isConst ? 'chastity' : 'touch'} ${v.name}${v.inferredType ? `: ${v.inferredType}` : ''}`;
    items.push(item);
  }
  return items;
}

function createCompletionProvider() {
  return vscode.languages.registerCompletionItemProvider(
    LANGUAGE_ID,
    {
      provideCompletionItems(document, position, _token, context) {
        const docInfo = getAnalysis(document);
        const text = docInfo.text;
        const offset = docInfo.lineIndex.offsetAt(position.line, position.character);

        // Ignore inside comments (including end-of-line in `// ...` and unclosed `/* ...`)
        if (isOffsetInComment(docInfo.commentRanges, offset)) {
          return undefined;
        }

        const lineText = document.lineAt(position.line).text;
        const beforeCursor = lineText.slice(0, position.character);
        const afterCursor = lineText.slice(position.character);

        // 1. Inside string literal (outside m"..." interpolation): offer module paths for `invite "..."` or `from "..."`
        if (isOffsetInString(docInfo.stringRanges, offset)) {
          if (/\b(?:invite|from)\s+["'][^"']*$/.test(beforeCursor)) {
            const items = [];
            for (const modName of Object.keys(STDLIB)) {
              const item = new vscode.CompletionItem(modName, vscode.CompletionItemKind.Module);
              item.detail = tr(`표준 모듈 (기본 별칭: ${STDLIB[modName].defaultAlias})`, `Standard module (default alias: ${STDLIB[modName].defaultAlias})`);
              item.documentation = new vscode.MarkdownString(STDLIB[modName].doc);
              item.sortText = `0_${modName}`;
              items.push(item);
            }
            // Local sibling .lx files
            if (document.uri.scheme === 'file') {
              try {
                const dir = path.dirname(document.uri.fsPath);
                const currentBase = path.basename(document.uri.fsPath);
                for (const entry of fs.readdirSync(dir)) {
                  if (entry.endsWith('.lx') && entry !== currentBase) {
                    const stem = entry.slice(0, -3);
                    const item = new vscode.CompletionItem(stem, vscode.CompletionItemKind.File);
                    item.detail = tr(`로컬 모듈 (${entry})`, `Local module (${entry})`);
                    item.sortText = `1_${stem}`;
                    items.push(item);
                  }
                }
              } catch {
                // Ignore filesystem errors
              }
            }
            return items;
          }
          return undefined;
        }

        // 2. Decorator completion after '@'
        if (/@[A-Za-z0-9_]*$/.test(beforeCursor)) {
          return Object.values(DECORATORS).map((d) => {
            const item = new vscode.CompletionItem(d.label, vscode.CompletionItemKind.Event);
            item.detail = d.detail;
            item.documentation = buildMarkdownDoc(`@${d.label}`, d.detail, d.doc, d.example);
            return item;
          });
        }

        // 3. Cast type completion after `as ` (excluding invite/punish alias, including multiline parens) or `roleplay_as `
        const isInsideAliasParens = (masked, curOffset) => {
          let pDepth = 0;
          for (let k = curOffset - 1; k >= 0; k--) {
            const ch = masked[k];
            if (ch === ')') pDepth++;
            else if (ch === '(') {
              if (pDepth > 0) {
                pDepth--;
              } else {
                const head = masked.slice(Math.max(0, k - 32), k);
                return /\b(invite|punish)\s*$/.test(head);
              }
            } else if ((ch === '{' || ch === '}' || ch === ';') && pDepth === 0) {
              return false;
            }
          }
          return false;
        };
        if (
          /\broleplay_as\s+[A-Za-z0-9_]*$/.test(beforeCursor) ||
          (/\bas\s+[A-Za-z0-9_]*$/.test(beforeCursor) &&
            !/\b(invite|punish)\b/.test(beforeCursor) &&
            !isInsideAliasParens(docInfo.masked, offset))
        ) {
          return Object.values(CAST_TYPES).map((t) => {
            const item = new vscode.CompletionItem(t.label, vscode.CompletionItemKind.TypeParameter);
            item.detail = t.detail;
            item.documentation = buildMarkdownDoc(`expr as ${t.label}`, t.detail, t.doc);
            return item;
          });
        }

        // 3b. Type / ErrorType / Role / Contract completion after `fits `
        if (/\bfits\s+[A-Za-z0-9_]*$/.test(beforeCursor)) {
          const items = Object.values(FITS_TYPES).map((t) => {
            const item = new vscode.CompletionItem(t.label, vscode.CompletionItemKind.TypeParameter);
            item.detail = t.detail;
            item.documentation = buildMarkdownDoc(`expr fits ${t.label}`, t.detail, t.doc);
            item.sortText = `1_${t.label}`;
            return item;
          });
          for (const e of Object.values(ERROR_TYPES).filter((x) => x.catchable)) {
            const item = new vscode.CompletionItem(e.label, vscode.CompletionItemKind.Class);
            item.detail = e.parent ? `${e.detail} (< ${e.parent})` : e.detail;
            item.documentation = buildMarkdownDoc(
              e.parent ? `${e.label} < ${e.parent}` : e.label,
              e.detail,
              e.doc
            );
            item.sortText = `2_${e.label}`;
            items.push(item);
          }
          for (const r of docInfo.roles) {
            const item = new vscode.CompletionItem(r.name, vscode.CompletionItemKind.Class);
            item.detail = `${r.isDom ? 'dom ' : ''}role ${r.name}`;
            item.sortText = `0_0_${r.name}`;
            items.push(item);
          }
          for (const c of docInfo.contracts) {
            const item = new vscode.CompletionItem(c.name, vscode.CompletionItemKind.Interface);
            item.detail = `contract ${c.name}`;
            item.sortText = `0_1_${c.name}`;
            items.push(item);
          }
          return items;
        }

        // 3c. Runtime exception type completion inside `punish (ErrType1, ...)`
        if (/\bpunish\s*\(\s*(?:[A-Za-z_][A-Za-z0-9_]*\s*,\s*)*[A-Za-z0-9_]*$/.test(beforeCursor)) {
          return Object.values(ERROR_TYPES)
            .filter((e) => e.catchable)
            .map((e) => {
              const item = new vscode.CompletionItem(e.label, vscode.CompletionItemKind.Class);
              item.detail = e.parent ? `${e.detail} (< ${e.parent})` : e.detail;
              item.documentation = buildMarkdownDoc(
                e.parent ? `${e.label} < ${e.parent}` : e.label,
                e.detail,
                e.doc,
                `beg {\n    ...\n} punish (${e.label} as err) {\n    whimper(err)\n}`
              );
              item.sortText = `0_${e.label}`;
              return item;
            });
        }

        // 4. Member completion after '.'
        const memberMatch = beforeCursor.match(/\.([A-Za-z0-9_]*)$/);
        if (memberMatch) {
          const dotOffset = offset - memberMatch[0].length;
          const receiverExpr = extractReceiverExpression(text, docInfo.masked, dotOffset);
          const receiverType = inferExpressionType(receiverExpr, docInfo, dotOffset);

          if (receiverType && receiverType.startsWith('module:')) {
            const modPath = receiverType.slice('module:'.length);
            if (STDLIB[modPath]) {
              return STDLIB[modPath].members.map((m) => makeMethodCompletion(m, afterCursor, '0'));
            }
            const extFile = resolveLocalModuleFile(document, modPath);
            if (extFile) {
              const extInfo = getExternalModuleAnalysis(extFile);
              if (extInfo) {
                return makeExternalModuleCompletions(extInfo, modPath, afterCursor);
              }
            }
          }

          if (receiverType && receiverType.startsWith('role-static:')) {
            const roleName = receiverType.slice('role-static:'.length);
            const encStaticRole = docInfo.roles.find((r) => offset >= r.start && offset <= r.end);
            const { fields, methods } = getRoleMembers(docInfo, roleName, 'static', encStaticRole ? encStaticRole.name : null);
            return [
              ...fields.map((f) => makeRoleFieldCompletion(f, '0')),
              ...methods.map((m) => makeRoleMethodCompletion(m, afterCursor, '0')),
            ];
          }

          if (receiverType && receiverType.startsWith('role:')) {
            const roleName = receiverType.slice('role:'.length);
            const accessMode = receiverExpr === 'self' ? 'self' : 'external';
            const encInstRole = docInfo.roles.find((r) => offset >= r.start && offset <= r.end);
            const { fields, methods } = getRoleMembers(docInfo, roleName, accessMode, encInstRole ? encInstRole.name : null);
            return [
              ...fields.map((f) => makeRoleFieldCompletion(f, '0')),
              ...methods.map((m) => makeRoleMethodCompletion(m, afterCursor, '0')),
            ];
          }

          if (receiverType && receiverType.startsWith('master:')) {
            const parentName = receiverType.slice('master:'.length);
            const { methods } = getRoleMembers(docInfo, parentName, 'master');
            return methods.map((m) => makeRoleMethodCompletion(m, afterCursor, '0'));
          }

          if (receiverType && METHODS_BY_TYPE[receiverType]) {
            return METHODS_BY_TYPE[receiverType].map((m) => makeMethodCompletion(m, afterCursor, '0'));
          }

          // Unknown receiver type -> show all built-in methods (deduplicated with combined owners)
          const fallbackItems = [];
          for (const [name, list] of ALL_METHODS_BY_NAME.entries()) {
            // Skip stdlib-only names when receiver is not a stdlib module
            const nonStd = list.filter((x) => !x.owner.startsWith('std/'));
            if (nonStd.length === 0) continue;
            const primary = nonStd[0];
            const owners = [...new Set(nonStd.map((x) => x.owner))].join(' / ');
            const item = makeMethodCompletion(primary, afterCursor, '2');
            item.detail = `[${owners}] ${primary.signature}`;
            fallbackItems.push(item);
          }
          return fallbackItems;
        }

        // 5. General completions (scoped symbols + builtins + keywords + types)
        const enclosingRole = findEnclosingRole(docInfo, offset);
        const insideRoleMethodBody =
          !!enclosingRole &&
          enclosingRole.methods.some((mt) => mt.bodyStart !== null && offset > mt.bodyStart && offset < mt.bodyEnd);

        // 5.0 Inside role declaration right after `pose ` / `position `: offer special methods (`init`, `moan_as`)
        if (enclosingRole && !insideRoleMethodBody && /\b(?:pose|position)\s+[A-Za-z_0-9]*$/.test(beforeCursor)) {
          const specialItems = [];
          for (const sm of Object.values(SPECIAL_METHODS)) {
            const kind =
              sm.label === 'init' ? vscode.CompletionItemKind.Constructor : vscode.CompletionItemKind.Method;
            const item = new vscode.CompletionItem(sm.label, kind);
            item.detail = sm.signature;
            item.documentation = buildMarkdownDoc(sm.signature, sm.detail, sm.doc, sm.example);
            item.sortText = `0_0_${sm.label}`;
            if (!/^\s*\(/.test(afterCursor)) {
              item.insertText =
                sm.label === 'init'
                  ? new vscode.SnippetString('init($1) {\n\t$0\n}')
                  : new vscode.SnippetString('moan_as() {\n\tclimax $0\n}');
            }
            specialItems.push(item);
          }
          return specialItems;
        }

        // 5.0b Inheritance & contract targets (`role Sub sub |`, `submits_to |`)
        if (/\brole\s+[A-Za-z_][A-Za-z0-9_]*\s+sub\s+[A-Za-z0-9_]*$/.test(beforeCursor)) {
          return docInfo.roles
            .filter((r) => r.isDom)
            .map((r) => {
              const item = new vscode.CompletionItem(r.name, vscode.CompletionItemKind.Class);
              item.detail = `dom role ${r.name}`;
              item.sortText = `0_0_${r.name}`;
              return item;
            });
        }
        if (/\bsubmits_to\s+(?:[A-Za-z_][A-Za-z0-9_.]*\s*,\s*)*[A-Za-z0-9_]*$/.test(beforeCursor)) {
          return docInfo.contracts.map((c) => {
            const item = new vscode.CompletionItem(c.name, vscode.CompletionItemKind.Interface);
            item.detail = `contract ${c.name}`;
            item.sortText = `0_0_${c.name}`;
            return item;
          });
        }

        // 5.0c Suppress keyword/symbol noise when naming a new declaration or pressing spacebar outside context triggers
        if (isDeclarationNamePosition(beforeCursor)) {
          return undefined;
        }
        if (
          context &&
          context.triggerKind === vscode.CompletionTriggerKind.TriggerCharacter &&
          context.triggerCharacter === ' '
        ) {
          return undefined;
        }

        const items = [];
        const seen = new Set();

        // 5a. Imports
        for (const imp of docInfo.imports) {
          if (!imp.alias || seen.has(imp.alias)) continue;
          seen.add(imp.alias);
          const item = new vscode.CompletionItem(imp.alias, vscode.CompletionItemKind.Module);
          item.detail = tr(`모듈 "${imp.modulePath}"`, `Module "${imp.modulePath}"`);
          item.documentation = STDLIB[imp.modulePath]
            ? new vscode.MarkdownString(STDLIB[imp.modulePath].doc)
            : new vscode.MarkdownString(tr(`외부 모듈 \`"${imp.modulePath}"\``, `External module \`"${imp.modulePath}"\``));
          item.sortText = `0_0_${imp.alias}`;
          items.push(item);
        }

        // 5b. Visible local/global variables
        for (const v of docInfo.variables) {
          if (v.start > offset || offset < v.scopeStart || offset > v.scopeEnd) continue;
          if (seen.has(v.name)) continue;
          seen.add(v.name);
          const item = new vscode.CompletionItem(
            v.name,
            v.isConst ? vscode.CompletionItemKind.Constant : vscode.CompletionItemKind.Variable
          );
          const typeTag = v.inferredType ? `: ${v.inferredType}` : '';
          item.detail = `${v.isConst ? 'chastity' : v.isParam ? 'param' : 'touch'} ${v.name}${typeTag}`;
          item.sortText = `0_1_${v.name}`;
          items.push(item);
        }

        // 5c. User functions
        for (const fn of docInfo.functions) {
          if (!fn.isTopLevel && (fn.start > offset || offset < fn.scopeStart || offset > fn.scopeEnd)) continue;
          if (seen.has(fn.name)) continue;
          seen.add(fn.name);
          const item = new vscode.CompletionItem(fn.name, vscode.CompletionItemKind.Function);
          const sig = `pose ${fn.name}(${fn.params.join(', ')})`;
          item.detail = sig;
          item.documentation = buildMarkdownDoc(sig, tr('사용자 정의 함수', 'User-defined function'), '');
          item.insertText = makeCallableSnippet(fn.name, fn.params, afterCursor);
          item.sortText = `0_2_${fn.name}`;
          items.push(item);
        }

        // 5d. User roles & contracts
        for (const r of docInfo.roles) {
          if (!r.isTopLevel && (r.start > offset || offset < r.scopeStart || offset > r.scopeEnd)) continue;
          if (seen.has(r.name)) continue;
          seen.add(r.name);
          const item = new vscode.CompletionItem(r.name, vscode.CompletionItemKind.Class);
          const initMethod = findRoleInit(docInfo, r.name);
          const autoParams = initMethod ? [] : getAutoConstructorParams(docInfo, r.name);
          const sig = `${r.isDom ? 'dom ' : ''}role ${r.name}${r.parentName ? ` sub ${r.parentName}` : ''}`;
          item.detail = sig;
          const ctorSummary = initMethod
            ? tr(`생성자: ${r.name}(${initMethod.params.join(', ')})`, `Constructor: ${r.name}(${initMethod.params.join(', ')})`)
            : autoParams.length > 0
              ? tr(`자동 생성자: ${r.name}(${autoParams.map((p) => `${p.name}?`).join(', ')})`, `Auto-constructor: ${r.name}(${autoParams.map((p) => `${p.name}?`).join(', ')})`)
              : tr(`기본 생성자: ${r.name}()`, `Default constructor: ${r.name}()`);
          item.documentation = buildMarkdownDoc(sig, ctorSummary, '');
          item.sortText = `0_3_${r.name}`;
          items.push(item);
        }
        for (const c of docInfo.contracts) {
          if (!c.isTopLevel && (c.start > offset || offset < c.scopeStart || offset > c.scopeEnd)) continue;
          if (seen.has(c.name)) continue;
          seen.add(c.name);
          const item = new vscode.CompletionItem(c.name, vscode.CompletionItemKind.Interface);
          item.detail = `contract ${c.name}`;
          item.sortText = `0_4_${c.name}`;
          items.push(item);
        }

        // 5e. self / master, special role methods & implicit role fields inside roles
        if (enclosingRole) {
          if (!insideRoleMethodBody) {
            for (const sm of Object.values(SPECIAL_METHODS)) {
              if (seen.has(sm.label)) continue;
              seen.add(sm.label);
              const kind =
                sm.label === 'init' ? vscode.CompletionItemKind.Constructor : vscode.CompletionItemKind.Method;
              const item = new vscode.CompletionItem(sm.label, kind);
              item.detail = sm.signature;
              item.documentation = buildMarkdownDoc(sm.signature, sm.detail, sm.doc, sm.example);
              item.sortText = `0_0_${sm.label}`;
              item.insertText =
                sm.label === 'init'
                  ? new vscode.SnippetString('pose init($1) {\n\t$0\n}')
                  : new vscode.SnippetString('exposed pose moan_as() {\n\tclimax $0\n}');
              items.push(item);
            }
          }
          const { fields: roleFields } = getRoleMembers(docInfo, enclosingRole.name, 'self');
          for (const f of roleFields) {
            if (seen.has(f.name)) continue;
            seen.add(f.name);
            items.push(makeRoleFieldCompletion(f, '0_0'));
          }
          for (const key of Object.keys(SPECIAL_VARS)) {
            if (key === 'master' && !enclosingRole.parentName) continue;
            const sv = SPECIAL_VARS[key];
            const item = new vscode.CompletionItem(sv.label, vscode.CompletionItemKind.Keyword);
            item.detail = sv.detail;
            item.documentation = buildMarkdownDoc(sv.label, sv.detail, sv.doc);
            item.sortText = `0_0_${sv.label}`;
            items.push(item);
            seen.add(sv.label);
          }
        }

        // 5f. Built-in functions
        for (const b of Object.values(BUILTINS)) {
          if (seen.has(b.label)) continue;
          seen.add(b.label);
          const item = new vscode.CompletionItem(b.label, vscode.CompletionItemKind.Function);
          item.detail = b.signature;
          item.documentation = buildMarkdownDoc(b.signature, b.detail, b.doc, b.example);
          item.insertText = makeCallableSnippet(b.label, b.params, afterCursor);
          item.sortText = `1_${b.label}`;
          items.push(item);
        }

        // 5g. Cast types
        for (const t of Object.values(CAST_TYPES)) {
          if (seen.has(t.label)) continue;
          seen.add(t.label);
          const item = new vscode.CompletionItem(t.label, vscode.CompletionItemKind.TypeParameter);
          item.detail = t.detail;
          item.documentation = buildMarkdownDoc(t.label, t.detail, t.doc);
          item.sortText = `2_${t.label}`;
          items.push(item);
        }

        // 5h. Keywords
        for (const kw of Object.values(KEYWORDS)) {
          if (kw.deprecated || seen.has(kw.label)) continue;
          seen.add(kw.label);
          const isLit = kw.label === 'hard' || kw.label === 'soft' || kw.label === 'dry';
          const item = new vscode.CompletionItem(
            kw.label,
            isLit ? vscode.CompletionItemKind.Constant : vscode.CompletionItemKind.Keyword
          );
          item.detail = `[${kw.category}] ${kw.detail}`;
          item.documentation = buildMarkdownDoc(kw.label, kw.detail, kw.doc, kw.example);
          item.sortText = `3_${kw.label}`;
          items.push(item);
        }

        return items;
      },
    },
    '.',
    '@',
    '"',
    "'",
    ' '
  );
}

function createHoverProvider() {
  return vscode.languages.registerHoverProvider(LANGUAGE_ID, {
    provideHover(document, position) {
      const docInfo = getAnalysis(document);
      const offset = docInfo.lineIndex.offsetAt(position.line, position.character);

      // Ignore inside comments
      if (isInRanges(docInfo.commentRanges, offset, false)) {
        return undefined;
      }

      // Hover on invite/from module path string
      const impPath = docInfo.imports.find((im) => offset >= im.pathStart && offset <= im.pathEnd);
      if (impPath) {
        if (STDLIB[impPath.modulePath]) {
          const std = STDLIB[impPath.modulePath];
          const memberList = std.members.map((m) => `\`${m.label}\``).join(', ');
          return new vscode.Hover(
            buildMarkdownDoc(
              `invite "${impPath.modulePath}"${impPath.alias ? ` as ${impPath.alias}` : ''}`,
              std.doc,
              tr(`제공 심볼 (${std.members.length}종): ${memberList}`, `Exported symbols (${std.members.length}): ${memberList}`)
            ),
            toVscodeRange(docInfo.lineIndex, impPath.pathStart, impPath.pathEnd)
          );
        }
        const resolvedFile = resolveLocalModuleFile(document, impPath.modulePath);
        return new vscode.Hover(
          buildMarkdownDoc(
            `invite "${impPath.modulePath}"`,
            resolvedFile ? tr(`로컬 모듈: ${path.basename(resolvedFile)}`, `Local module: ${path.basename(resolvedFile)}`) : tr('외부 모듈 (파일을 찾을 수 없음)', 'External module (file not found)'),
            resolvedFile ? tr(`경로: \`${resolvedFile}\``, `Path: \`${resolvedFile}\``) : tr('현재 파일 디렉터리에서 해당 `.lx` 파일을 찾지 못했습니다.', 'Could not find the `.lx` file in the current directory.')
          ),
          toVscodeRange(docInfo.lineIndex, impPath.pathStart, impPath.pathEnd)
        );
      }

      // Ignore inside regular string literals (strict end so moan-string interpolation start works)
      if (isOffsetInString(docInfo.stringRanges, offset)) {
        return undefined;
      }

      const wordRange = document.getWordRangeAtPosition(position, /[\p{L}_][\p{L}\p{N}_]*/u);
      if (!wordRange) return undefined;
      const word = document.getText(wordRange);
      const wordStartOffset = docInfo.lineIndex.offsetAt(wordRange.start.line, wordRange.start.character);

      // 1. Decorator hover (@gag, @blindfold)
      if (wordStartOffset > 0 && docInfo.masked[wordStartOffset - 1] === '@') {
        const dec = DECORATORS[word];
        if (dec) {
          return new vscode.Hover(
            buildMarkdownDoc(`@${dec.label}`, dec.detail, dec.doc, dec.example),
            wordRange
          );
        }
        return undefined;
      }

      // 2. Member hover (after '.')
      let prevIdx = wordStartOffset - 1;
      while (prevIdx >= 0 && /[ \t]/.test(docInfo.masked[prevIdx])) prevIdx--;
      if (prevIdx >= 0 && docInfo.masked[prevIdx] === '.') {
        const receiverExpr = extractReceiverExpression(docInfo.text, docInfo.masked, prevIdx);
        const receiverType = inferExpressionType(receiverExpr, docInfo, prevIdx);

        // 2a. Stdlib module member
        if (receiverType && receiverType.startsWith('module:')) {
          const modPath = receiverType.slice('module:'.length);
          if (STDLIB[modPath]) {
            const m = STDLIB[modPath].members.find((x) => x.label === word);
            if (m) {
              return new vscode.Hover(
                buildMarkdownDoc(`${modPath}.${m.signature}`, m.detail, m.doc, m.example),
                wordRange
              );
            }
          } else {
            const extFile = resolveLocalModuleFile(document, modPath);
            if (extFile) {
              const extInfo = getExternalModuleAnalysis(extFile);
              if (extInfo) {
                const extFn = extInfo.functions.find((f) => f.name === word && f.isTopLevel && !f.isLocked);
                if (extFn) {
                  const sig = `pose ${extFn.name}(${extFn.params.join(', ')})`;
                  return new vscode.Hover(
                    buildMarkdownDoc(sig, tr(`모듈 "${modPath}" 함수`, `Function from module "${modPath}"`), ''),
                    wordRange
                  );
                }
                const extRole = extInfo.rolesByName.get(word);
                if (extRole && extRole.isTopLevel && !extRole.isLocked) {
                  const sig = `${extRole.isDom ? 'dom ' : ''}role ${extRole.name}`;
                  return new vscode.Hover(
                    buildMarkdownDoc(sig, tr(`모듈 "${modPath}" 클래스`, `Role from module "${modPath}"`), ''),
                    wordRange
                  );
                }
                const extVar = extInfo.variables.find((v) => v.name === word && v.isTopLevel && !v.isLocked);
                if (extVar) {
                  const sig = `${extVar.isConst ? 'chastity' : 'touch'} ${extVar.name}${extVar.inferredType ? `: ${extVar.inferredType}` : ''}`;
                  return new vscode.Hover(
                    buildMarkdownDoc(sig, tr(`모듈 "${modPath}" 변수`, `Variable from module "${modPath}"`), extVar.initExpr ? tr(`초기값: \`${extVar.initExpr}\``, `Initial value: \`${extVar.initExpr}\``) : ''),
                    wordRange
                  );
                }
              }
            }
          }
        }

        // 2b. Role / static role / master member
        if (
          receiverType &&
          (receiverType.startsWith('role:') ||
            receiverType.startsWith('role-static:') ||
            receiverType.startsWith('master:'))
        ) {
          const isMaster = receiverType.startsWith('master:');
          const isStatic = receiverType.startsWith('role-static:');
          const roleName = receiverType.slice(receiverType.indexOf(':') + 1);
          const accessMode = isMaster ? 'master' : isStatic ? 'static' : receiverExpr === 'self' ? 'self' : 'external';
          const encHoverRole = docInfo.roles.find((r) => offset >= r.start && offset <= r.end);
          const { fields, methods } = getRoleMembers(docInfo, roleName, accessMode, encHoverRole ? encHoverRole.name : null);

          const method = methods.find((m) => m.name === word);
          if (method) {
            const sig = `${method.isStatic ? 'freeuse ' : ''}${method.visibility} pose ${method.name}(${method.params.join(', ')})`;
            const specialMeta = !method.isStatic ? SPECIAL_METHODS[method.name] : null;
            return new vscode.Hover(
              buildMarkdownDoc(
                sig,
                specialMeta
                  ? `${method.declaredIn} — ${specialMeta.detail}`
                  : `${method.declaredIn} ${method.isStatic ? tr('freeuse 정적 메서드', 'freeuse static method') : tr('메서드', 'method')}`,
                specialMeta ? specialMeta.doc : ''
              ),
              wordRange
            );
          }
          const field = fields.find((f) => f.name === word);
          if (field) {
            const sig = `${field.isStatic ? 'freeuse ' : ''}${field.visibility} ${field.isConst ? 'chastity' : 'touch'} ${field.name}${field.inferredType ? `: ${field.inferredType}` : ''}`;
            return new vscode.Hover(
              buildMarkdownDoc(
                sig,
                `${field.declaredIn} ${field.isStatic ? tr('freeuse 정적 필드', 'freeuse static field') : tr('필드', 'field')}`,
                field.initExpr ? tr(`초기값: \`${field.initExpr}\``, `Initial value: \`${field.initExpr}\``) : ''
              ),
              wordRange
            );
          }
        }

        // 2c. Exact built-in type method
        if (receiverType && METHODS_BY_TYPE[receiverType]) {
          const m = METHODS_BY_TYPE[receiverType].find((x) => x.label === word);
          if (m) {
            return new vscode.Hover(
              buildMarkdownDoc(`${receiverType}.${m.signature}`, m.detail, m.doc, m.example),
              wordRange
            );
          }
        }

        // 2d. Fallback: look up method name across all known built-in types & stdlib
        const matches = ALL_METHODS_BY_NAME.get(word);
        if (matches && matches.length > 0) {
          const md = new vscode.MarkdownString();
          matches.forEach((m, idx) => {
            if (idx > 0) md.appendMarkdown('\n---\n');
            md.appendCodeblock(`${m.owner}.${m.signature}`, LANGUAGE_ID);
            md.appendMarkdown(`**${m.detail}**\n\n${m.doc}\n`);
            if (m.example) {
              md.appendCodeblock(m.example, LANGUAGE_ID);
            }
          });
          return new vscode.Hover(md, wordRange);
        }

        return undefined;
      }

      // 3. Built-in functions
      if (BUILTINS[word]) {
        const b = BUILTINS[word];
        return new vscode.Hover(
          buildMarkdownDoc(b.signature, b.detail, b.doc, b.example),
          wordRange
        );
      }

      // 4. Keywords
      if (KEYWORDS[word]) {
        const kw = KEYWORDS[word];
        return new vscode.Hover(
          buildMarkdownDoc(`${kw.label}  // [${kw.category}]`, kw.detail, kw.doc, kw.example),
          wordRange
        );
      }

      // 5. Special variables (self, master) & cast types
      if (SPECIAL_VARS[word]) {
        const sv = SPECIAL_VARS[word];
        const role = findEnclosingRole(docInfo, offset);
        const extra =
          role && word === 'self'
            ? tr(`\n\n현재 클래스: \`${role.name}\``, `\n\nCurrent role: \`${role.name}\``)
            : role && word === 'master' && role.parentName
              ? tr(`\n\n부모 클래스: \`${role.parentName}\``, `\n\nParent dom role: \`${role.parentName}\``)
              : '';
        return new vscode.Hover(
          buildMarkdownDoc(sv.label, sv.detail, sv.doc + extra),
          wordRange
        );
      }
      if (FITS_TYPES[word]) {
        const ct = FITS_TYPES[word];
        return new vscode.Hover(buildMarkdownDoc(ct.label, ct.detail, ct.doc), wordRange);
      }
      if (ERROR_TYPES[word]) {
        const et = ERROR_TYPES[word];
        const header = et.parent ? `${et.label} < ${et.parent}` : et.label;
        const catchNote = et.catchable ? tr('\n\n`punish (' + et.label + ' as err)`로 포착 가능', '\n\nCatchable with `punish (' + et.label + ' as err)`') : '';
        return new vscode.Hover(
          buildMarkdownDoc(header, et.detail, et.doc + catchNote),
          wordRange
        );
      }

      // 6. User-defined symbols in current file (imports, roles, contracts, functions, variables)
      const imp = docInfo.imports.find((im) => im.alias === word);
      if (imp) {
        const std = STDLIB[imp.modulePath];
        return new vscode.Hover(
          buildMarkdownDoc(
            `invite "${imp.modulePath}" as ${imp.alias}`,
            std ? tr(`표준 모듈 (${std.doc})`, `Standard module (${std.doc})`) : tr('외부 모듈 (chastity)', 'External module (chastity)'),
            std ? tr(`제공 심볼: ${std.members.map((m) => `\`${m.label}\``).join(', ')}`, `Exported symbols: ${std.members.map((m) => `\`${m.label}\``).join(', ')}`) : ''
          ),
          wordRange
        );
      }

      const role = docInfo.rolesByName.get(word);
      if (role) {
        const header =
          `${role.isDom ? 'dom ' : ''}role ${role.name}` +
          (role.parentName ? ` sub ${role.parentName}` : '') +
          (role.contracts.length > 0 ? ` submits_to ${role.contracts.join(', ')}` : '');
        const initM = findRoleInit(docInfo, role.name);
        const autoParams = initM ? [] : getAutoConstructorParams(docInfo, role.name);
        const details = [];
        if (initM) {
          const inheritedTag = initM.declaredIn !== role.name ? tr(` (상속: \`${initM.declaredIn}.init\`)`, ` (inherited: \`${initM.declaredIn}.init\`)`) : '';
          details.push(tr(`생성자: \`${role.name}(${initM.params.join(', ')})\`${inheritedTag}`, `Constructor: \`${role.name}(${initM.params.join(', ')})\`${inheritedTag}`));
        } else {
          details.push(
            tr(`자동 생성자: \`${role.name}(${autoParams.map((p) => `${p.name}?`).join(', ')})\``, `Auto-constructor: \`${role.name}(${autoParams.map((p) => `${p.name}?`).join(', ')})\``)
          );
        }
        if (role.fields.length > 0) details.push(tr(`필드: ${role.fields.map((f) => `\`${f.name}\``).join(', ')}`, `Fields: ${role.fields.map((f) => `\`${f.name}\``).join(', ')}`));
        const nonInit = role.methods.filter((m) => m.name !== 'init');
        if (nonInit.length > 0) details.push(tr(`메서드: ${nonInit.map((m) => `\`${m.name}()\``).join(', ')}`, `Methods: ${nonInit.map((m) => `\`${m.name}()\``).join(', ')}`));
        return new vscode.Hover(
          buildMarkdownDoc(header, role.isDom ? tr('상속 가능한 부모 클래스 (dom role)', 'Inheritable base class (dom role)') : tr('클래스 (role)', 'Class (role)'), details.join('\n\n')),
          wordRange
        );
      }

      const contract = docInfo.contractsByName.get(word);
      if (contract) {
        const sigs = contract.methods
          .map((m) => `- \`pose ${m.name}(${m.params.join(', ')})\``)
          .join('\n');
        return new vscode.Hover(
          buildMarkdownDoc(`contract ${contract.name}`, tr('계약 인터페이스 (contract)', 'Contract interface (contract)'), sigs || tr('선언된 메서드 없음', 'No methods declared')),
          wordRange
        );
      }

      const fn = resolveFunctionAt(docInfo, word, offset);
      if (fn) {
        const sig = `pose ${fn.name}(${fn.params.join(', ')})`;
        return new vscode.Hover(
          buildMarkdownDoc(sig, tr('사용자 정의 함수', 'User-defined function'), ''),
          wordRange
        );
      }

      // Role method declaration hover (including special methods `init` and `moan_as`)
      const enclosingRoleHover = findEnclosingRole(docInfo, offset);
      if (enclosingRoleHover) {
        const declaredMethod = enclosingRoleHover.methods.find(
          (mt) => mt.name === word && offset >= mt.nameStart && offset <= mt.nameEnd
        );
        if (declaredMethod) {
          const sig = `${declaredMethod.isStatic ? 'freeuse ' : ''}${declaredMethod.visibility} pose ${declaredMethod.name}(${declaredMethod.params.join(', ')})`;
          const specialMeta = !declaredMethod.isStatic ? SPECIAL_METHODS[declaredMethod.name] : null;
          return new vscode.Hover(
            buildMarkdownDoc(
              sig,
              specialMeta
                ? `${enclosingRoleHover.name} — ${specialMeta.detail}`
                : `${enclosingRoleHover.name} ${declaredMethod.isStatic ? tr('freeuse 정적 메서드', 'freeuse static method') : tr('메서드', 'method')}`,
              specialMeta ? specialMeta.doc : '',
              specialMeta ? specialMeta.example : ''
            ),
            wordRange
          );
        }
      }

      const variable = resolveVariableAt(docInfo, word, offset);
      if (variable) {
        const kindLabel = variable.isConst
          ? 'chastity'
          : variable.isParam
            ? tr('매개변수', 'Parameter')
            : variable.isLoopVar
              ? tr('caress 루프 변수', 'caress loop variable')
              : 'touch';
        const typeStr = variable.inferredType ? `: ${variable.inferredType}` : '';
        return new vscode.Hover(
          buildMarkdownDoc(
            `${variable.isConst ? 'chastity' : 'touch'} ${variable.name}${typeStr}`,
            kindLabel,
            variable.initExpr ? tr(`초기화: \`${variable.initExpr}\``, `Initialized to: \`${variable.initExpr}\``) : ''
          ),
          wordRange
        );
      }

      // Implicit role field / method / special method hover inside role
      if (enclosingRoleHover) {
        if (SPECIAL_METHODS[word]) {
          const sm = SPECIAL_METHODS[word];
          return new vscode.Hover(
            buildMarkdownDoc(sm.signature, sm.detail, sm.doc, sm.example),
            wordRange
          );
        }
        const { fields, methods } = getRoleMembers(docInfo, enclosingRoleHover.name, 'self');
        const field = fields.find((f) => f.name === word);
        if (field) {
          const sig = `${field.isStatic ? 'freeuse ' : ''}${field.visibility} ${field.isConst ? 'chastity' : 'touch'} ${field.name}${field.inferredType ? `: ${field.inferredType}` : ''}`;
          return new vscode.Hover(
            buildMarkdownDoc(sig, tr(`${field.declaredIn} 필드`, `${field.declaredIn} field`), field.initExpr ? tr(`초기값: \`${field.initExpr}\``, `Initial value: \`${field.initExpr}\``) : ''),
            wordRange
          );
        }
        const method = methods.find((mt) => mt.name === word);
        if (method) {
          const sig = `${method.isStatic ? 'freeuse ' : ''}${method.visibility} pose ${method.name}(${method.params.join(', ')})`;
          return new vscode.Hover(
            buildMarkdownDoc(sig, `${method.declaredIn} ${method.isStatic ? tr('freeuse 정적 메서드', 'freeuse static method') : tr('메서드', 'method')}`, ''),
            wordRange
          );
        }
      }

      return undefined;
    },
  });
}

function toSignatureInfo(sigString, doc, params) {
  const si = new vscode.SignatureInformation(sigString, new vscode.MarkdownString(doc || ''));
  si.parameters = (params || []).map((p) => {
    if (typeof p === 'string') {
      return new vscode.ParameterInformation(p);
    }
    return new vscode.ParameterInformation(p.label, new vscode.MarkdownString(p.doc || ''));
  });
  return si;
}

function createSignatureHelpProvider() {
  return vscode.languages.registerSignatureHelpProvider(
    LANGUAGE_ID,
    {
      provideSignatureHelp(document, position) {
        const docInfo = getAnalysis(document);
        const offset = docInfo.lineIndex.offsetAt(position.line, position.character);
        if (isInRanges(docInfo.commentRanges, offset, false)) return undefined;

        const ctx = getCallContext(docInfo.text, docInfo, offset);
        if (!ctx) return undefined;

        const signatures = [];

        if (ctx.isMember) {
          const { receiverType, receiverExpr, calleeName } = ctx;

          if (receiverType && receiverType.startsWith('module:')) {
            const modPath = receiverType.slice('module:'.length);
            if (STDLIB[modPath]) {
              const m = STDLIB[modPath].members.find((x) => x.label === calleeName && !x.isProperty);
              if (m) signatures.push(toSignatureInfo(`${modPath}.${m.signature}`, m.doc, m.params));
            } else {
              const extFile = resolveLocalModuleFile(document, modPath);
              if (extFile) {
                const extInfo = getExternalModuleAnalysis(extFile);
                const extFn = resolveExportedFunction(extInfo, calleeName);
                if (extFn) {
                  signatures.push(
                    toSignatureInfo(
                      `${extFn.name}(${extFn.params.join(', ')})`,
                      tr(`모듈 "${modPath}" 함수`, `Function from module "${modPath}"`),
                      extFn.params
                    )
                  );
                }
              }
            }
          } else if (
            receiverType &&
            (receiverType.startsWith('role:') ||
              receiverType.startsWith('role-static:') ||
              receiverType.startsWith('master:'))
          ) {
            const isMaster = receiverType.startsWith('master:');
            const isStatic = receiverType.startsWith('role-static:');
            const roleName = receiverType.slice(receiverType.indexOf(':') + 1);
            const accessMode = isMaster ? 'master' : isStatic ? 'static' : receiverExpr === 'self' ? 'self' : 'external';
            const encSigRole = docInfo.roles.find((r) => offset >= r.start && offset <= r.end);
            const { methods } = getRoleMembers(docInfo, roleName, accessMode, encSigRole ? encSigRole.name : null);
            const m = methods.find((x) => x.name === calleeName);
            if (m) {
              signatures.push(
                toSignatureInfo(
                  `${m.declaredIn}.${m.name}(${m.params.join(', ')})`,
                  `${m.isStatic ? 'freeuse ' : ''}${m.visibility} ${tr('메서드', 'method')}`,
                  m.params
                )
              );
            }
          } else if (receiverType && METHODS_BY_TYPE[receiverType]) {
            const m = METHODS_BY_TYPE[receiverType].find((x) => x.label === calleeName && !x.isProperty);
            if (m) signatures.push(toSignatureInfo(`${receiverType}.${m.signature}`, m.doc, m.params));
          } else {
            const matches = ALL_METHODS_BY_NAME.get(calleeName) || [];
            for (const m of matches) {
              if (!m.isProperty) {
                signatures.push(toSignatureInfo(`${m.owner}.${m.signature}`, m.doc, m.params));
              }
            }
          }
        } else {
          const { calleeName } = ctx;
          if (BUILTINS[calleeName]) {
            const b = BUILTINS[calleeName];
            signatures.push(toSignatureInfo(b.signature, b.doc, b.params));
          } else {
            const fn = resolveFunctionAt(docInfo, calleeName, offset);
            if (fn) {
              signatures.push(
                toSignatureInfo(
                  `pose ${fn.name}(${fn.params.join(', ')})`,
                  tr('사용자 정의 함수', 'User-defined function'),
                  fn.params
                )
              );
            }
            const role = docInfo.rolesByName.get(calleeName);
            if (role) {
              const initM = findRoleInit(docInfo, role.name);
              if (initM) {
                signatures.push(
                  toSignatureInfo(
                    `${role.name}(${initM.params.join(', ')}) -> ${role.name}`,
                    tr(`${role.name} 생성자 (${initM.declaredIn}.init)`, `${role.name} constructor (${initM.declaredIn}.init)`),
                    initM.params
                  )
                );
              } else {
                const autoParams = getAutoConstructorParams(docInfo, role.name);
                const paramInfos = autoParams.map((p) => ({
                  label: `${p.name}?`,
                  doc: tr(`${p.declaredIn}의 ${p.visibility} touch 필드 (기본값: ${p.initExpr || 'dry'})`, `${p.visibility} touch field of ${p.declaredIn} (default: ${p.initExpr || 'dry'})`),
                }));
                signatures.push(
                  toSignatureInfo(
                    `${role.name}(${autoParams.map((p) => `${p.name}?`).join(', ')}) -> ${role.name}`,
                    autoParams.length > 0
                      ? tr(`${role.name} 자동 생성자 (선언된 인스턴스 touch 필드 순서대로 초기화)`, `${role.name} auto-constructor (initializes exposed instance touch fields in order)`)
                      : tr(`${role.name} 기본 생성자`, `${role.name} default constructor`),
                    paramInfos
                  )
                );
              }
            }
          }
        }

        if (signatures.length === 0) return undefined;

        const help = new vscode.SignatureHelp();
        help.signatures = signatures;
        help.activeSignature = 0;
        const paramCount = signatures[0].parameters.length;
        help.activeParameter = paramCount > 0 ? Math.min(ctx.activeParameter, paramCount - 1) : 0;
        return help;
      },
    },
    '(',
    ','
  );
}

function createDefinitionProvider() {
  return vscode.languages.registerDefinitionProvider(LANGUAGE_ID, {
    provideDefinition(document, position) {
      const docInfo = getAnalysis(document);
      const offset = docInfo.lineIndex.offsetAt(position.line, position.character);

      if (isInRanges(docInfo.commentRanges, offset, false)) return undefined;

      // 1. Go to local module file from `invite "path"`
      const impPath = docInfo.imports.find((im) => offset >= im.pathStart && offset <= im.pathEnd);
      if (impPath) {
        const extFile = resolveLocalModuleFile(document, impPath.modulePath);
        if (extFile) {
          return new vscode.Location(vscode.Uri.file(extFile), new vscode.Position(0, 0));
        }
        return undefined;
      }

      const wordRange = document.getWordRangeAtPosition(position, /[\p{L}_][\p{L}\p{N}_]*/u);
      if (!wordRange) return undefined;
      const word = document.getText(wordRange);
      const wordStartOffset = docInfo.lineIndex.offsetAt(wordRange.start.line, wordRange.start.character);

      // 2. Member definition (self.x / master.x / obj.x / mod.x)
      let prevIdx = wordStartOffset - 1;
      while (prevIdx >= 0 && /[ \t]/.test(docInfo.masked[prevIdx])) prevIdx--;
      if (prevIdx >= 0 && docInfo.masked[prevIdx] === '.') {
        const receiverExpr = extractReceiverExpression(docInfo.text, docInfo.masked, prevIdx);
        const receiverType = inferExpressionType(receiverExpr, docInfo, prevIdx);

        if (
          receiverType &&
          (receiverType.startsWith('role:') ||
            receiverType.startsWith('role-static:') ||
            receiverType.startsWith('master:'))
        ) {
          const isMaster = receiverType.startsWith('master:');
          const isStatic = receiverType.startsWith('role-static:');
          const roleName = receiverType.slice(receiverType.indexOf(':') + 1);
          const accessMode = isMaster ? 'master' : isStatic ? 'static' : receiverExpr === 'self' ? 'self' : 'external';
          const encDefRole = docInfo.roles.find((r) => offset >= r.start && offset <= r.end);
          const { fields, methods } = getRoleMembers(docInfo, roleName, accessMode, encDefRole ? encDefRole.name : null);

          const m = methods.find((x) => x.name === word);
          if (m) {
            return new vscode.Location(document.uri, toVscodeRange(docInfo.lineIndex, m.nameStart, m.nameEnd));
          }
          const f = fields.find((x) => x.name === word);
          if (f) {
            return new vscode.Location(document.uri, toVscodeRange(docInfo.lineIndex, f.start, f.end));
          }
        }

        if (receiverType && receiverType.startsWith('module:')) {
          const modPath = receiverType.slice('module:'.length);
          const extFile = resolveLocalModuleFile(document, modPath);
          if (extFile) {
            const extInfo = getExternalModuleAnalysis(extFile);
            if (extInfo) {
              const extUri = vscode.Uri.file(extFile);
              const extFn = resolveExportedFunction(extInfo, word);
              if (extFn) {
                return new vscode.Location(extUri, toVscodeRange(extInfo.lineIndex, extFn.nameStart, extFn.nameEnd));
              }
              const extRole = extInfo.rolesByName.get(word);
              if (extRole && extRole.isTopLevel && !extRole.isLocked) {
                return new vscode.Location(extUri, toVscodeRange(extInfo.lineIndex, extRole.nameStart, extRole.nameEnd));
              }
              const extContract = extInfo.contractsByName.get(word);
              if (extContract && extContract.isTopLevel && !extContract.isLocked) {
                return new vscode.Location(extUri, toVscodeRange(extInfo.lineIndex, extContract.nameStart, extContract.nameEnd));
              }
              const extVar = extInfo.variables.find((v) => v.name === word && v.isTopLevel && !v.isLocked);
              if (extVar) {
                return new vscode.Location(extUri, toVscodeRange(extInfo.lineIndex, extVar.start, extVar.end));
              }
            }
          }
        }
        return undefined;
      }

      // 3. Same-file definitions
      const role = docInfo.rolesByName.get(word);
      if (role) {
        return new vscode.Location(document.uri, toVscodeRange(docInfo.lineIndex, role.nameStart, role.nameEnd));
      }
      const contract = docInfo.contractsByName.get(word);
      if (contract) {
        return new vscode.Location(document.uri, toVscodeRange(docInfo.lineIndex, contract.nameStart, contract.nameEnd));
      }
      const fn = resolveFunctionAt(docInfo, word, offset);
      if (fn) {
        return new vscode.Location(document.uri, toVscodeRange(docInfo.lineIndex, fn.nameStart, fn.nameEnd));
      }
      const imp = docInfo.imports.find((im) => im.alias === word);
      if (imp) {
        return new vscode.Location(document.uri, toVscodeRange(docInfo.lineIndex, imp.aliasStart, imp.aliasEnd));
      }
      const variable = resolveVariableAt(docInfo, word, offset);
      if (variable) {
        return new vscode.Location(document.uri, toVscodeRange(docInfo.lineIndex, variable.start, variable.end));
      }

      const enclosingRoleDef = findEnclosingRole(docInfo, offset);
      if (enclosingRoleDef) {
        const { fields, methods } = getRoleMembers(docInfo, enclosingRoleDef.name, 'self');
        const field = fields.find((f) => f.name === word);
        if (field) {
          return new vscode.Location(document.uri, toVscodeRange(docInfo.lineIndex, field.start, field.end));
        }
        const method = methods.find((mt) => mt.name === word);
        if (method) {
          return new vscode.Location(document.uri, toVscodeRange(docInfo.lineIndex, method.nameStart, method.nameEnd));
        }
      }

      return undefined;
    },
  });
}

function createDocumentSymbolProvider() {
  return vscode.languages.registerDocumentSymbolProvider(LANGUAGE_ID, {
    provideDocumentSymbols(document) {
      const docInfo = getAnalysis(document);
      const { lineIndex } = docInfo;
      const symbols = [];

      // Roles with child fields & methods
      for (const r of docInfo.roles) {
        if (!r.isTopLevel) continue;
        const range = toVscodeRange(lineIndex, r.start, r.end);
        const selRange = toVscodeRange(lineIndex, r.nameStart, r.nameEnd);
        const detail = `${r.isDom ? 'dom role' : 'role'}${r.parentName ? ` sub ${r.parentName}` : ''}`;
        const sym = new vscode.DocumentSymbol(r.name, detail, vscode.SymbolKind.Class, range, selRange);

        for (const f of r.fields) {
          const fRange = toVscodeRange(lineIndex, f.declStart, f.declEnd);
          const fSel = toVscodeRange(lineIndex, f.start, f.end);
          sym.children.push(
            new vscode.DocumentSymbol(
              f.name,
              `${f.visibility}${f.inferredType ? ` : ${f.inferredType}` : ''}`,
              f.isConst ? vscode.SymbolKind.Constant : vscode.SymbolKind.Field,
              fRange,
              fSel
            )
          );
        }
        for (const m of r.methods) {
          const mRange = toVscodeRange(lineIndex, m.start, m.end);
          const mSel = toVscodeRange(lineIndex, m.nameStart, m.nameEnd);
          sym.children.push(
            new vscode.DocumentSymbol(
              m.name,
              `(${m.params.join(', ')})`,
              m.name === 'init' ? vscode.SymbolKind.Constructor : vscode.SymbolKind.Method,
              mRange,
              mSel
            )
          );
        }
        symbols.push(sym);
      }

      // Contracts with method signatures
      for (const c of docInfo.contracts) {
        if (!c.isTopLevel) continue;
        const range = toVscodeRange(lineIndex, c.start, c.end);
        const selRange = toVscodeRange(lineIndex, c.nameStart, c.nameEnd);
        const sym = new vscode.DocumentSymbol(c.name, 'contract', vscode.SymbolKind.Interface, range, selRange);
        for (const m of c.methods) {
          const mRange = toVscodeRange(lineIndex, m.start, m.end);
          const mSel = toVscodeRange(lineIndex, m.nameStart, m.nameEnd);
          sym.children.push(
            new vscode.DocumentSymbol(m.name, `(${m.params.join(', ')})`, vscode.SymbolKind.Method, mRange, mSel)
          );
        }
        symbols.push(sym);
      }

      // Top-level & standalone functions
      for (const fn of docInfo.functions) {
        if (!fn.isTopLevel) continue;
        const range = toVscodeRange(lineIndex, fn.start, fn.end);
        const selRange = toVscodeRange(lineIndex, fn.nameStart, fn.nameEnd);
        symbols.push(
          new vscode.DocumentSymbol(
            fn.name,
            `(${fn.params.join(', ')})`,
            vscode.SymbolKind.Function,
            range,
            selRange
          )
        );
      }

      // Top-level variables & constants
      for (const v of docInfo.variables) {
        if (!v.isTopLevel || v.declStart === undefined) continue;
        const range = toVscodeRange(lineIndex, v.declStart, v.declEnd);
        const selRange = toVscodeRange(lineIndex, v.start, v.end);
        symbols.push(
          new vscode.DocumentSymbol(
            v.name,
            v.inferredType || (v.isConst ? 'chastity' : 'touch'),
            v.isConst ? vscode.SymbolKind.Constant : vscode.SymbolKind.Variable,
            range,
            selRange
          )
        );
      }

      // Foreplay entry blocks
      for (const fb of docInfo.foreplayBlocks) {
        const endOffset = fb.closePos !== undefined ? fb.closePos + 1 : fb.keywordEnd;
        const range = toVscodeRange(lineIndex, fb.keywordStart, endOffset);
        const selRange = toVscodeRange(lineIndex, fb.keywordStart, fb.keywordEnd);
        symbols.push(
          new vscode.DocumentSymbol(
            'foreplay',
            fb.hasAftercare ? 'main block (aftercare)' : 'main block (no aftercare)',
            vscode.SymbolKind.Namespace,
            range,
            selRange
          )
        );
      }

      return symbols;
    },
  });
}

function createCodeActionProvider() {
  return vscode.languages.registerCodeActionsProvider(
    LANGUAGE_ID,
    {
      provideCodeActions(document, _range, context) {
        const docInfo = getAnalysis(document);
        const actions = [];

        for (const diag of context.diagnostics) {
          if (diag.source !== DIAGNOSTIC_SOURCE) continue;
          const matching = docInfo.diagnostics.find((d) => {
            if (!d.quickFix || d.code !== diag.code) return false;
            const r = toVscodeRange(docInfo.lineIndex, d.start, d.end);
            return r.isEqual(diag.range);
          });
          if (!matching || !matching.quickFix) continue;

          const qf = matching.quickFix;
          const action = new vscode.CodeAction(qf.title, vscode.CodeActionKind.QuickFix);
          action.diagnostics = [diag];
          action.isPreferred = true;
          const edit = new vscode.WorkspaceEdit();
          if (qf.insertOffset !== undefined) {
            edit.insert(document.uri, toVscodePosition(docInfo.lineIndex, qf.insertOffset), qf.insertText);
          } else if (qf.replaceStart !== undefined) {
            edit.replace(
              document.uri,
              toVscodeRange(docInfo.lineIndex, qf.replaceStart, qf.replaceEnd),
              qf.replaceText
            );
          }
          action.edit = edit;
          actions.push(action);
        }

        return actions;
      },
    },
    { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }
  );
}

function updateDiagnostics(document, collection) {
  if (!document || document.languageId !== LANGUAGE_ID) return;

  const config = vscode.workspace.getConfiguration('lustyx');
  if (!config.get('diagnostics.enable', true)) {
    collection.delete(document.uri);
    return;
  }

  const docInfo = getAnalysis(document);
  const vsDiags = docInfo.diagnostics.map((d) => {
    const range = toVscodeRange(docInfo.lineIndex, d.start, d.end);
    const severity =
      d.severity === 'warning'
        ? vscode.DiagnosticSeverity.Warning
        : d.severity === 'info'
          ? vscode.DiagnosticSeverity.Information
          : vscode.DiagnosticSeverity.Error;
    const diag = new vscode.Diagnostic(range, d.message, severity);
    diag.source = DIAGNOSTIC_SOURCE;
    diag.code = d.code;
    if (Array.isArray(d.tags) && d.tags.includes('deprecated') && vscode.DiagnosticTag) {
      diag.tags = [vscode.DiagnosticTag.Deprecated];
    }
    return diag;
  });

  collection.set(document.uri, vsDiags);
}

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
  if (lustTerminal && lustTerminal.exitStatus === undefined) {
    return lustTerminal;
  }
  lustTerminal = vscode.window.createTerminal({
    name: TERMINAL_NAME,
    cwd,
    env: {
      PYTHONUTF8: '1',
      PYTHONIOENCODING: 'utf-8',
    },
  });
  return lustTerminal;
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
  const run = codeRunnerSyncChain.then(
    () => _syncCodeRunnerIntegrationImpl(context, opts),
    () => _syncCodeRunnerIntegrationImpl(context, opts)
  );
  codeRunnerSyncChain = run.catch(() => {});
  return run;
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
          tr(`Lustyx 문법 오류 ${errs.length}건 (${fileName}:${pos.line + 1}): ${first.message}`, `Lustyx syntax error (${errs.length} found at ${fileName}:${pos.line + 1}): ${first.message}`)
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

function createSemanticTokensProvider() {
  const legend = new vscode.SemanticTokensLegend(['class', 'interface'], ['declaration']);
  const provider = {
    provideDocumentSemanticTokens(document) {
      const builder = new vscode.SemanticTokensBuilder(legend);
      const docInfo = getAnalysis(document);
      const roleNames = new Set(docInfo.roles.map((r) => r.name));
      const contractNames = new Set(docInfo.contracts.map((c) => c.name));
      if (roleNames.size === 0 && contractNames.size === 0) {
        return builder.build();
      }
      const masked = docInfo.masked;
      const identRe = /(?<![\p{L}\p{N}_])[\p{L}_][\p{L}\p{N}_]*(?![\p{L}\p{N}_])/gu;
      let match;
      while ((match = identRe.exec(masked)) !== null) {
        const word = match[0];
        let tokenType = -1;
        if (roleNames.has(word)) {
          tokenType = 0;
        } else if (contractNames.has(word)) {
          tokenType = 1;
        } else {
          continue;
        }
        let prevIdx = match.index - 1;
        while (prevIdx >= 0 && /[ \t]/.test(masked[prevIdx])) prevIdx--;
        if (prevIdx >= 0 && masked[prevIdx] === '.') {
          continue;
        }
        const pos = docInfo.lineIndex.positionAt(match.index);
        const linePrefix = masked.slice(masked.lastIndexOf('\n', match.index - 1) + 1, match.index);
        const isDecl = /\b(?:dom\s+role|role|contract)\s+$/.test(linePrefix);
        builder.push(pos.line, pos.character, word.length, tokenType, isDecl ? 1 : 0);
      }
      return builder.build();
    },
  };
  return vscode.languages.registerDocumentSemanticTokensProvider(LANGUAGE_ID, provider, legend);
}

function activate(context) {
  syncExtensionLanguage();
  const diagnosticCollection = vscode.languages.createDiagnosticCollection(DIAGNOSTIC_SOURCE);

  function scheduleDiagnostics(document) {
    if (!document || document.languageId !== LANGUAGE_ID) return;
    const key = document.uri.toString();
    if (debounceTimers.has(key)) {
      clearTimeout(debounceTimers.get(key));
    }
    const timer = setTimeout(() => {
      debounceTimers.delete(key);
      updateDiagnostics(document, diagnosticCollection);
    }, 220);
    debounceTimers.set(key, timer);
  }

  context.subscriptions.push(
    new vscode.Disposable(() => {
      for (const timer of debounceTimers.values()) {
        clearTimeout(timer);
      }
      debounceTimers.clear();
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
      if (closed === lustTerminal) {
        lustTerminal = null;
      }
    }),
    vscode.workspace.onDidOpenTextDocument((doc) => updateDiagnostics(doc, diagnosticCollection)),
    vscode.workspace.onDidChangeTextDocument((ev) => scheduleDiagnostics(ev.document)),
    vscode.workspace.onDidSaveTextDocument((doc) => updateDiagnostics(doc, diagnosticCollection)),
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
  for (const timer of debounceTimers.values()) {
    clearTimeout(timer);
  }
  debounceTimers.clear();
  docCache.clear();
  externalModuleCache.clear();
  lustTerminal = null;
}

module.exports = {
  activate,
  deactivate,
};
