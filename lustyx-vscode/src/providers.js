'use strict';

/**
 * VS Code Language Providers.
 * Completion, Hover, and SignatureHelp delegate to ../intellisense (shared with Monaco).
 */

const fs = require('fs');
const path = require('path');
const vscode = require('vscode');
const {
  STDLIB,
  tr,
} = require('../languageData');
const {
  extractReceiverExpression,
  inferExpressionType,
  resolveVariableAt,
  resolveFunctionAt,
  resolveExportedFunction,
  resolveRoleAt,
  resolveExportedRole,
  resolveContractAt,
  resolveExportedContract,
  getRoleMembers,
  findRoleInit,
  findEnclosingRole,
  isInRanges,
  isOffsetInComment,
  isOffsetInString,
} = require('../analyzer');
const {
  computeCompletions,
  computeHover,
  computeSignatureHelp,
} = require('../intellisense');
const {
  LANGUAGE_ID,
  DIAGNOSTIC_SOURCE,
  debounceTimers,
  getAnalysis,
  toVscodePosition,
  toVscodeRange,
  resolveLocalModuleFile,
  getExternalModuleAnalysis,
} = require('./state');

const VSCODE_COMPLETION_KIND_MAP = {
  Module: vscode.CompletionItemKind.Module,
  File: vscode.CompletionItemKind.File,
  Event: vscode.CompletionItemKind.Event,
  TypeParameter: vscode.CompletionItemKind.TypeParameter,
  Class: vscode.CompletionItemKind.Class,
  Interface: vscode.CompletionItemKind.Interface,
  Method: vscode.CompletionItemKind.Method,
  Property: vscode.CompletionItemKind.Property,
  Field: vscode.CompletionItemKind.Field,
  Constructor: vscode.CompletionItemKind.Constructor,
  Function: vscode.CompletionItemKind.Function,
  Variable: vscode.CompletionItemKind.Variable,
  Constant: vscode.CompletionItemKind.Constant,
  Snippet: vscode.CompletionItemKind.Snippet,
  Keyword: vscode.CompletionItemKind.Keyword,
};

function makeMarkdown(text) {
  const md = new vscode.MarkdownString(text || '');
  md.isTrusted = false;
  return md;
}

function createCompletionProvider() {
  return vscode.languages.registerCompletionItemProvider(
    LANGUAGE_ID,
    {
      provideCompletionItems(document, position, _token, context) {
        const docInfo = getAnalysis(document);
        const offset = docInfo.lineIndex.offsetAt(position.line, position.character);
        const lineText = document.lineAt(position.line).text;
        const beforeCursor = lineText.slice(0, position.character);
        const afterCursor = lineText.slice(position.character);

        const result = computeCompletions(docInfo, offset, beforeCursor, afterCursor, {
          isSpaceTrigger: Boolean(
            context &&
            context.triggerKind === vscode.CompletionTriggerKind.TriggerCharacter &&
            context.triggerCharacter === ' '
          ),
          listLocalModules() {
            if (document.uri.scheme !== 'file') return [];
            try {
              const dir = path.dirname(document.uri.fsPath);
              const currentBase = path.basename(document.uri.fsPath);
              const out = [];
              for (const entry of fs.readdirSync(dir)) {
                if (entry.endsWith('.lx') && entry !== currentBase) {
                  out.push({ stem: entry.slice(0, -3), filename: entry });
                }
              }
              return out;
            } catch {
              return [];
            }
          },
          getExternalModule(modPath) {
            const extFile = resolveLocalModuleFile(document, modPath);
            return extFile ? getExternalModuleAnalysis(extFile) : null;
          },
        });

        if (!result || !result.items || result.items.length === 0) {
          return undefined;
        }

        const modulePathRange =
          result.replaceMode === 'modulePath'
            ? new vscode.Range(
                position.line,
                Math.max(0, position.character - (result.modulePrefixLength || 0)),
                position.line,
                position.character
              )
            : null;

        return result.items.map((desc) => {
          const kind = VSCODE_COMPLETION_KIND_MAP[desc.kind] ?? vscode.CompletionItemKind.Text;
          const item = new vscode.CompletionItem(desc.label, kind);
          if (modulePathRange) {
            item.range = modulePathRange;
          } else if (desc.replaceLength > 0) {
            item.range = new vscode.Range(
              position.line,
              Math.max(0, position.character - desc.replaceLength),
              position.line,
              position.character
            );
          }
          if (desc.detail) item.detail = desc.detail;
          if (desc.documentation) item.documentation = makeMarkdown(desc.documentation);
          if (desc.sortText) item.sortText = desc.sortText;
          if (desc.isSnippet && desc.insertText) {
            item.insertText = new vscode.SnippetString(desc.insertText);
          } else if (desc.insertText) {
            item.insertText = desc.insertText;
          }
          return item;
        });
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

      const wordRange = document.getWordRangeAtPosition(position, /[\p{L}_][\p{L}\p{N}_]*/u);
      const word = wordRange ? document.getText(wordRange) : null;
      const wordStartOffset = wordRange
        ? docInfo.lineIndex.offsetAt(wordRange.start.line, wordRange.start.character)
        : offset;

      const res = computeHover(docInfo, offset, word, wordStartOffset, {
        getExternalModule(modPath) {
          const extFile = resolveLocalModuleFile(document, modPath);
          return extFile ? getExternalModuleAnalysis(extFile) : null;
        },
        describeLocalModule(modPath) {
          const resolvedFile = resolveLocalModuleFile(document, modPath);
          return {
            detail: resolvedFile
              ? tr(`로컬 모듈: ${path.basename(resolvedFile)}`, `Local module: ${path.basename(resolvedFile)}`)
              : tr('외부 모듈 (파일을 찾을 수 없음)', 'External module (file not found)'),
            doc: resolvedFile
              ? tr(`경로: \`${resolvedFile}\``, `Path: \`${resolvedFile}\``)
              : tr('현재 파일 디렉터리에서 해당 `.lx` 파일을 찾지 못했습니다.', 'Could not find the `.lx` file in the current directory.'),
          };
        },
      });

      if (!res) return undefined;
      const range = res.range
        ? toVscodeRange(docInfo.lineIndex, res.range.start, res.range.end)
        : wordRange;
      return new vscode.Hover(makeMarkdown(res.markdown), range);
    },
  });
}

function createSignatureHelpProvider() {
  return vscode.languages.registerSignatureHelpProvider(
    LANGUAGE_ID,
    {
      provideSignatureHelp(document, position) {
        const docInfo = getAnalysis(document);
        const offset = docInfo.lineIndex.offsetAt(position.line, position.character);

        const res = computeSignatureHelp(docInfo, offset, {
          getExternalModule(modPath) {
            const extFile = resolveLocalModuleFile(document, modPath);
            return extFile ? getExternalModuleAnalysis(extFile) : null;
          },
        });
        if (!res) return undefined;

        const help = new vscode.SignatureHelp();
        help.signatures = res.signatures.map((sig) => {
          const si = new vscode.SignatureInformation(sig.label, makeMarkdown(sig.documentation));
          si.parameters = (sig.parameters || []).map(
            (p) => new vscode.ParameterInformation(p.label, makeMarkdown(p.documentation))
          );
          return si;
        });
        help.activeSignature = res.activeSignature;
        help.activeParameter = res.activeParameter;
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
              const extRole = resolveExportedRole(extInfo, word);
              if (extRole) {
                return new vscode.Location(extUri, toVscodeRange(extInfo.lineIndex, extRole.nameStart, extRole.nameEnd));
              }
              const extContract = resolveExportedContract(extInfo, word);
              if (extContract) {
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
      const enclosingRoleDef = findEnclosingRole(docInfo, offset);
      const localFn = resolveFunctionAt(docInfo, word, offset);
      const localVar = resolveVariableAt(docInfo, word, offset);
      const isNarrowerThanRole = (sym) =>
        sym &&
        !sym.isTopLevel &&
        !sym.isRootScope &&
        (!enclosingRoleDef || (sym.scopeStart >= enclosingRoleDef.start && sym.scopeEnd <= enclosingRoleDef.end));

      if (isNarrowerThanRole(localVar)) {
        return new vscode.Location(document.uri, toVscodeRange(docInfo.lineIndex, localVar.start, localVar.end));
      }
      if (isNarrowerThanRole(localFn)) {
        return new vscode.Location(document.uri, toVscodeRange(docInfo.lineIndex, localFn.nameStart, localFn.nameEnd));
      }
      if (enclosingRoleDef) {
        const encMethod = enclosingRoleDef.methods.find((mt) => offset >= mt.start && offset <= mt.end);
        const implicitMode = encMethod && encMethod.isStatic ? 'static' : 'self';
        const { fields, methods } = getRoleMembers(docInfo, enclosingRoleDef.name, implicitMode, enclosingRoleDef.name);
        const field = fields.find((f) => f.name === word);
        if (field) {
          return new vscode.Location(document.uri, toVscodeRange(docInfo.lineIndex, field.start, field.end));
        }
        const method = methods.find((mt) => mt.name === word);
        if (method) {
          return new vscode.Location(document.uri, toVscodeRange(docInfo.lineIndex, method.nameStart, method.nameEnd));
        }
      }

      const role = resolveRoleAt(docInfo, word, offset);
      if (role) {
        return new vscode.Location(document.uri, toVscodeRange(docInfo.lineIndex, role.nameStart, role.nameEnd));
      }
      const contract = resolveContractAt(docInfo, word, offset);
      if (contract) {
        return new vscode.Location(document.uri, toVscodeRange(docInfo.lineIndex, contract.nameStart, contract.nameEnd));
      }
      if (localFn) {
        return new vscode.Location(document.uri, toVscodeRange(docInfo.lineIndex, localFn.nameStart, localFn.nameEnd));
      }
      const imp = docInfo.imports.find((im) => im.alias === word);
      if (imp) {
        return new vscode.Location(document.uri, toVscodeRange(docInfo.lineIndex, imp.aliasStart, imp.aliasEnd));
      }
      if (localVar) {
        return new vscode.Location(document.uri, toVscodeRange(docInfo.lineIndex, localVar.start, localVar.end));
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


function scheduleDiagnostics(document, diagnosticCollection) {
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

module.exports = {
  createCompletionProvider,
  createHoverProvider,
  createSignatureHelpProvider,
  createDefinitionProvider,
  createDocumentSymbolProvider,
  createCodeActionProvider,
  createSemanticTokensProvider,
  updateDiagnostics,
  scheduleDiagnostics,
};
