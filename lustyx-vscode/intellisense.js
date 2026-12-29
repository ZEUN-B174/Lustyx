'use strict';

/**
 * Lustyx (.lx) v0.1.0 Editor-Agnostic IntelliSense Core (Pure JS)
 * Shared between VS Code (lustyx-vscode/) and Monaco (web playground).
 * Must NOT require Node-only or VS Code-only modules (fs, path, vscode).
 */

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
  getOwn,
  tr,
} = require('./languageData');
const {
  inferExpressionType,
  extractReceiverExpression,
  findEnclosingRole,
  isVarActiveAt,
  isSymbolVisibleAt,
  resolveVariableAt,
  resolveFunctionAt,
  resolveExportedFunction,
  resolveRoleAt,
  resolveExportedRole,
  resolveContractAt,
  resolveSymbolAt,
  getRoleMembers,
  findRoleInit,
  getAutoConstructorInfo,
  getAutoConstructorParams,
  getCallContext,
  isInRanges,
  isOffsetInComment,
  isOffsetInString,
  isDeclarationNamePosition,
  getEnclosingDelimiter,
  isParameterNamePosition,
} = require('./analyzer');
const { SNIPPETS } = require('./src/snippets');

function buildMarkdownDoc(headerCode, detail, doc, example) {
  const parts = [];
  if (headerCode) {
    parts.push('```lustyx\n' + headerCode + '\n```');
  }
  if (detail) {
    parts.push('**' + detail + '**');
  }
  if (doc) {
    parts.push(doc);
  }
  if (example) {
    parts.push('---\n```lustyx\n' + example + '\n```');
  }
  return parts.join('\n\n');
}

function makeCallableInsert(name, params, afterCursor) {
  if (/^\s*\(/.test(afterCursor || '')) {
    return { insertText: name, isSnippet: false };
  }
  if (!params || params.length === 0) {
    return { insertText: `${name}()$0`, isSnippet: true };
  }
  return { insertText: `${name}($1)$0`, isSnippet: true };
}

function makeMethodDescriptor(m, afterCursor, sortPrefix = '1') {
  const desc = {
    label: m.label,
    kind: m.isProperty ? 'Property' : 'Method',
    detail: m.signature || m.detail,
    documentation: buildMarkdownDoc(m.signature, m.detail, m.doc, m.example),
    sortText: `${sortPrefix}_${m.label}`,
  };
  if (!m.isProperty) {
    const ins = makeCallableInsert(m.label, m.params, afterCursor);
    desc.insertText = ins.insertText;
    desc.isSnippet = ins.isSnippet;
  } else {
    desc.insertText = m.label;
    desc.isSnippet = false;
  }
  return desc;
}

function makeRoleFieldDescriptor(f, sortPrefix = '0') {
  const typeLabel = f.inferredType ? `: ${f.inferredType}` : '';
  const staticPrefix = f.isStatic ? 'freeuse ' : '';
  const modLabel = `${staticPrefix}${f.visibility} ${f.isConst ? 'chastity' : 'touch'}`;
  return {
    label: f.name,
    kind: 'Field',
    detail: `(${f.declaredIn}) ${modLabel} ${f.name}${typeLabel}`,
    documentation: buildMarkdownDoc(
      `${modLabel} ${f.name}${f.initExpr ? ` = ${f.initExpr}` : ''}`,
      `${f.declaredIn} ${f.isStatic ? tr('freeuse 정적 필드', 'freeuse static field') : tr('필드', 'field')}`,
      f.initExpr
        ? tr(`초기값: \`${f.initExpr}\``, `Initial value: \`${f.initExpr}\``)
        : tr('초기값: `dry`', 'Initial value: `dry`')
    ),
    insertText: f.name,
    isSnippet: false,
    sortText: `${sortPrefix}_0_${f.name}`,
  };
}

function makeRoleMethodDescriptor(m, afterCursor, sortPrefix = '0') {
  const staticPrefix = m.isStatic ? 'freeuse ' : '';
  const params = m.params || [];
  const sig = `${staticPrefix}pose ${m.name}(${params.join(', ')})`;
  const ins = makeCallableInsert(m.name, params, afterCursor);
  return {
    label: m.name,
    kind: 'Method',
    detail: `(${m.declaredIn}) ${m.visibility} ${sig}`,
    documentation: buildMarkdownDoc(
      sig,
      `${m.declaredIn} ${m.isStatic ? tr('freeuse 정적 메서드', 'freeuse static method') : tr('메서드', 'method')}`,
      ''
    ),
    insertText: ins.insertText,
    isSnippet: ins.isSnippet,
    sortText: `${sortPrefix}_1_${m.name}`,
  };
}

function makeExternalModuleDescriptors(modInfo, modulePath, afterCursor) {
  const items = [];
  for (const fn of modInfo.functions || []) {
    if (!fn.isTopLevel || fn.isLocked) continue;
    const params = fn.params || [];
    const sig = `pose ${fn.name}(${params.join(', ')})`;
    const ins = makeCallableInsert(fn.name, params, afterCursor);
    items.push({
      label: fn.name,
      kind: 'Function',
      detail: `[${modulePath}] ${sig}`,
      documentation: buildMarkdownDoc(
        sig,
        tr(`모듈 '${modulePath}' 함수`, `Function from module '${modulePath}'`),
        ''
      ),
      insertText: ins.insertText,
      isSnippet: ins.isSnippet,
    });
  }
  for (const r of modInfo.roles || []) {
    if (!r.isTopLevel || r.isLocked) continue;
    const sig = `${r.isDom ? 'dom ' : ''}role ${r.name}`;
    items.push({
      label: r.name,
      kind: 'Class',
      detail: `[${modulePath}] ${sig}`,
      documentation: buildMarkdownDoc(
        sig,
        tr(`모듈 '${modulePath}' 클래스`, `Role from module '${modulePath}'`),
        ''
      ),
      insertText: r.name,
      isSnippet: false,
    });
  }
  for (const c of modInfo.contracts || []) {
    if (!c.isTopLevel || c.isLocked) continue;
    items.push({
      label: c.name,
      kind: 'Interface',
      detail: `[${modulePath}] contract ${c.name}`,
      insertText: c.name,
      isSnippet: false,
    });
  }
  for (const v of modInfo.variables || []) {
    if (!v.isTopLevel || v.isLocked) continue;
    items.push({
      label: v.name,
      kind: v.isConst ? 'Constant' : 'Variable',
      detail: `[${modulePath}] ${v.isConst ? 'chastity' : 'touch'} ${v.name}${v.inferredType ? `: ${v.inferredType}` : ''}`,
      insertText: v.name,
      isSnippet: false,
    });
  }
  return items;
}

/**
 * Compute editor-agnostic completion descriptors for a Lustyx document.
 *
 * @param {object} docInfo - Result of analyzeDocument()
 * @param {number} offset - Cursor character offset
 * @param {string} linePrefix - Text on the current line before cursor
 * @param {string} afterCursor - Text on the current line after cursor
 * @param {object} [opts]
 * @param {() => Array<{stem: string, filename: string}>} [opts.listLocalModules]
 * @param {(modulePath: string) => object|null} [opts.getExternalModule]
 * @param {boolean} [opts.isSpaceTrigger]
 * @returns {{replaceMode: 'word'|'modulePath', modulePrefixLength?: number, items: Array<object>}|null}
 */
function computeCompletions(docInfo, offset, linePrefix, afterCursor, opts = {}) {
  if (!docInfo) return null;
  const text = docInfo.text;
  const beforeCursor = linePrefix || '';
  const tail = afterCursor || '';

  // Suppress inside comments (including end-of-line in `// ...` and unclosed `/* ...`)
  if (isOffsetInComment(docInfo.commentRanges, offset)) {
    return null;
  }

  // 1. Inside string literal (outside m"..." interpolation): module paths for `invite "..."` / `from "..."`
  if (isOffsetInString(docInfo.stringRanges, offset)) {
    const strMatch = beforeCursor.match(/\b(?:invite|from)\s+["']([^"']*)$/);
    if (strMatch) {
      const items = [];
      for (const modName of Object.keys(STDLIB)) {
        const spec = STDLIB[modName];
        items.push({
          label: modName,
          kind: 'Module',
          detail: tr(
            `표준 모듈 (기본 별칭: ${spec.defaultAlias})`,
            `Standard module (default alias: ${spec.defaultAlias})`
          ),
          documentation: spec.doc,
          insertText: modName,
          isSnippet: false,
          sortText: `0_${modName}`,
        });
      }
      if (typeof opts.listLocalModules === 'function') {
        const locals = opts.listLocalModules() || [];
        for (const entry of locals) {
          if (!entry || !entry.stem) continue;
          items.push({
            label: entry.stem,
            kind: 'File',
            detail: tr(`로컬 모듈 (${entry.filename || entry.stem + '.lx'})`, `Local module (${entry.filename || entry.stem + '.lx'})`),
            insertText: entry.stem,
            isSnippet: false,
            sortText: `1_${entry.stem}`,
          });
        }
      }
      return {
        replaceMode: 'modulePath',
        modulePrefixLength: strMatch[1].length,
        items,
      };
    }
    return null;
  }

  // 2. Decorator completion after '@'
  if (/@[A-Za-z0-9_]*$/.test(beforeCursor)) {
    return {
      replaceMode: 'word',
      items: Object.values(DECORATORS).map((d) => ({
        label: d.label,
        kind: 'Event',
        detail: d.detail,
        documentation: buildMarkdownDoc(`@${d.label}`, d.detail, d.doc, d.example),
        insertText: d.label,
        isSnippet: false,
      })),
    };
  }

  // 3b. Type / ErrorType / Role / Contract completion after `fits `
  if (/\bfits\s+[A-Za-z0-9_]*$/.test(beforeCursor)) {
    const items = Object.values(FITS_TYPES).map((t) => ({
      label: t.label,
      kind: 'TypeParameter',
      detail: t.detail,
      documentation: buildMarkdownDoc(`expr fits ${t.label}`, t.detail, t.doc),
      insertText: t.label,
      isSnippet: false,
      sortText: `1_${t.label}`,
    }));
    for (const e of Object.values(ERROR_TYPES).filter((x) => x.catchable)) {
      items.push({
        label: e.label,
        kind: 'Class',
        detail: e.parent ? `${e.detail} (< ${e.parent})` : e.detail,
        documentation: buildMarkdownDoc(
          e.parent ? `${e.label} < ${e.parent}` : e.label,
          e.detail,
          e.doc
        ),
        insertText: e.label,
        isSnippet: false,
        sortText: `2_${e.label}`,
      });
    }
    for (const r of docInfo.roles || []) {
      if (!isSymbolVisibleAt(r, offset)) continue;
      items.push({
        label: r.name,
        kind: 'Class',
        detail: `${r.isDom ? 'dom ' : ''}role ${r.name}`,
        insertText: r.name,
        isSnippet: false,
        sortText: `0_0_${r.name}`,
      });
    }
    for (const c of docInfo.contracts || []) {
      if (!isSymbolVisibleAt(c, offset)) continue;
      items.push({
        label: c.name,
        kind: 'Interface',
        detail: `contract ${c.name}`,
        insertText: c.name,
        isSnippet: false,
        sortText: `0_1_${c.name}`,
      });
    }
    return { replaceMode: 'word', items };
  }

  // 3c. Runtime exception type completion inside `punish (ErrType1, ...)`
  if (/\bpunish\s*\(\s*(?:[A-Za-z_][A-Za-z0-9_]*\s*,\s*)*[A-Za-z0-9_]*$/.test(beforeCursor)) {
    return {
      replaceMode: 'word',
      items: Object.values(ERROR_TYPES)
        .filter((e) => e.catchable)
        .map((e) => ({
          label: e.label,
          kind: 'Class',
          detail: e.parent ? `${e.detail} (< ${e.parent})` : e.detail,
          documentation: buildMarkdownDoc(
            e.parent ? `${e.label} < ${e.parent}` : e.label,
            e.detail,
            e.doc,
            `beg {\n    ...\n} punish (${e.label} as err) {\n    whimper(err)\n}`
          ),
          insertText: e.label,
          isSnippet: false,
          sortText: `0_${e.label}`,
        })),
    };
  }

  // 4. Member completion after '.'
  const memberMatch = beforeCursor.match(/\.([A-Za-z0-9_]*)$/);
  if (memberMatch) {
    const dotOffset = offset - memberMatch[0].length;
    const receiverExpr = extractReceiverExpression(text, docInfo.masked, dotOffset);
    const receiverType = inferExpressionType(receiverExpr, docInfo, dotOffset);

    if (receiverType && receiverType.startsWith('module:')) {
      const modPath = receiverType.slice('module:'.length);
      const stdMod = getOwn(STDLIB, modPath);
      if (stdMod) {
        return {
          replaceMode: 'word',
          items: stdMod.members.map((m) => makeMethodDescriptor(m, tail, '0')),
        };
      }
      if (typeof opts.getExternalModule === 'function') {
        const extInfo = opts.getExternalModule(modPath);
        if (extInfo) {
          return {
            replaceMode: 'word',
            items: makeExternalModuleDescriptors(extInfo, modPath, tail),
          };
        }
      }
    }

    if (receiverType && receiverType.startsWith('role-static:')) {
      const roleName = receiverType.slice('role-static:'.length);
      const encStaticRole = (docInfo.roles || []).find((r) => offset >= r.start && offset <= r.end);
      const { fields, methods } = getRoleMembers(
        docInfo,
        roleName,
        'static',
        encStaticRole ? encStaticRole.name : null
      );
      return {
        replaceMode: 'word',
        items: [
          ...fields.map((f) => makeRoleFieldDescriptor(f, '0')),
          ...methods.map((m) => makeRoleMethodDescriptor(m, tail, '0')),
        ],
      };
    }

    if (receiverType && receiverType.startsWith('role:')) {
      const roleName = receiverType.slice('role:'.length);
      const accessMode = receiverExpr === 'self' ? 'self' : 'external';
      const encInstRole = (docInfo.roles || []).find((r) => offset >= r.start && offset <= r.end);
      const { fields, methods } = getRoleMembers(
        docInfo,
        roleName,
        accessMode,
        encInstRole ? encInstRole.name : null
      );
      return {
        replaceMode: 'word',
        items: [
          ...fields.map((f) => makeRoleFieldDescriptor(f, '0')),
          ...methods.map((m) => makeRoleMethodDescriptor(m, tail, '0')),
        ],
      };
    }

    if (receiverType && receiverType.startsWith('master:')) {
      const parentName = receiverType.slice('master:'.length);
      const { methods } = getRoleMembers(docInfo, parentName, 'master');
      return {
        replaceMode: 'word',
        items: methods.map((m) => makeRoleMethodDescriptor(m, tail, '0')),
      };
    }

    const recvMethods = receiverType ? getOwn(METHODS_BY_TYPE, receiverType) : undefined;
    if (recvMethods) {
      return {
        replaceMode: 'word',
        items: recvMethods.map((m) => makeMethodDescriptor(m, tail, '0')),
      };
    }

    // Unknown receiver type -> show all built-in methods (deduplicated, excluding stdlib-only names)
    const fallbackItems = [];
    for (const [, list] of ALL_METHODS_BY_NAME.entries()) {
      const nonStd = list.filter((x) => !x.owner.startsWith('std/'));
      if (nonStd.length === 0) continue;
      const primary = nonStd[0];
      const owners = [...new Set(nonStd.map((x) => x.owner))].join(' / ');
      const item = makeMethodDescriptor(primary, tail, '2');
      item.detail = `[${owners}] ${primary.signature}`;
      fallbackItems.push(item);
    }
    return { replaceMode: 'word', items: fallbackItems };
  }

  // 5. General completions (scoped symbols + builtins + keywords + types)
  const enclosingRole = findEnclosingRole(docInfo, offset);
  const insideRoleMethodBody =
    !!enclosingRole &&
    enclosingRole.methods.some((mt) => mt.bodyStart !== null && offset > mt.bodyStart && offset < mt.bodyEnd);

  // 5.0 Inside role declaration right after `pose `: offer special methods (`init`, `moan_as`)
  if (enclosingRole && !insideRoleMethodBody && /\bpose\s+[A-Za-z_0-9]*$/.test(beforeCursor)) {
    const specialItems = [];
    for (const sm of Object.values(SPECIAL_METHODS)) {
      const hasParen = /^\s*\(/.test(tail);
      specialItems.push({
        label: sm.label,
        kind: sm.label === 'init' ? 'Constructor' : 'Method',
        detail: sm.signature,
        documentation: buildMarkdownDoc(sm.signature, sm.detail, sm.doc, sm.example),
        insertText: hasParen
          ? sm.label
          : sm.label === 'init'
            ? 'init($1) {\n\t$0\n}'
            : 'moan_as() {\n\tclimax $0\n}',
        isSnippet: !hasParen,
        sortText: `0_0_${sm.label}`,
      });
    }
    return { replaceMode: 'word', items: specialItems };
  }

  // 5.0b Inheritance & contract targets (`role Sub sub |`, `submits_to |`)
  if (/\brole\s+[A-Za-z_][A-Za-z0-9_]*\s+sub\s+[A-Za-z0-9_]*$/.test(beforeCursor)) {
    return {
      replaceMode: 'word',
      items: (docInfo.roles || [])
        .filter((r) => r.isDom && isSymbolVisibleAt(r, offset))
        .map((r) => ({
          label: r.name,
          kind: 'Class',
          detail: `dom role ${r.name}`,
          insertText: r.name,
          isSnippet: false,
          sortText: `0_0_${r.name}`,
        })),
    };
  }
  if (/\bsubmits_to\s+(?:[A-Za-z_][A-Za-z0-9_.]*\s*,\s*)*[A-Za-z0-9_]*$/.test(beforeCursor)) {
    return {
      replaceMode: 'word',
      items: (docInfo.contracts || [])
        .filter((c) => isSymbolVisibleAt(c, offset))
        .map((c) => ({
          label: c.name,
          kind: 'Interface',
          detail: `contract ${c.name}`,
          insertText: c.name,
          isSnippet: false,
          sortText: `0_0_${c.name}`,
        })),
    };
  }

  // 5.0c Suppress keyword/symbol noise when naming a new declaration, parameter, alias, or pressing spacebar
  if (
    isDeclarationNamePosition(beforeCursor) ||
    isParameterNamePosition(docInfo.masked, offset) ||
    /\bas\s+[A-Za-z0-9_]*$/.test(beforeCursor) ||
    opts.isSpaceTrigger
  ) {
    return null;
  }

  const items = [];
  const seen = new Set();

  // 5a-5e. User symbols in unified lexical order (local -> role members -> top-level/imports)
  const addImportItem = (imp) => {
    if (!imp.alias || seen.has(imp.alias)) return;
    seen.add(imp.alias);
    items.push({
      label: imp.alias,
      kind: 'Module',
      detail: tr(`모듈 "${imp.modulePath}"`, `Module "${imp.modulePath}"`),
      documentation: getOwn(STDLIB, imp.modulePath)
        ? getOwn(STDLIB, imp.modulePath).doc
        : tr(`외부 모듈 \`"${imp.modulePath}"\``, `External module \`"${imp.modulePath}"\``),
      insertText: imp.alias,
      isSnippet: false,
      sortText: `0_0_${imp.alias}`,
    });
  };
  const addVarItem = (v) => {
    if (seen.has(v.name)) return;
    seen.add(v.name);
    const typeTag = v.inferredType ? `: ${v.inferredType}` : '';
    items.push({
      label: v.name,
      kind: v.isConst ? 'Constant' : 'Variable',
      detail: `${v.isConst ? 'chastity' : v.isParam ? 'param' : 'touch'} ${v.name}${typeTag}`,
      insertText: v.name,
      isSnippet: false,
      sortText: `0_1_${v.name}`,
    });
  };
  const addFnItem = (fn) => {
    if (seen.has(fn.name)) return;
    seen.add(fn.name);
    const params = fn.params || [];
    const sig = `pose ${fn.name}(${params.join(', ')})`;
    const ins = makeCallableInsert(fn.name, params, tail);
    items.push({
      label: fn.name,
      kind: 'Function',
      detail: sig,
      documentation: buildMarkdownDoc(sig, tr('사용자 정의 함수', 'User-defined function'), ''),
      insertText: ins.insertText,
      isSnippet: ins.isSnippet,
      sortText: `0_2_${fn.name}`,
    });
  };
  const addRoleItem = (r) => {
    if (seen.has(r.name)) return;
    seen.add(r.name);
    const initMethod = findRoleInit(docInfo, r);
    const autoInfo = initMethod ? { params: [], ambiguousNames: [] } : getAutoConstructorInfo(docInfo, r);
    const sig = `${r.isDom ? 'dom ' : ''}role ${r.name}${r.parentName ? ` sub ${r.parentName}` : ''}`;
    const ctorSummary = initMethod
      ? tr(
          `생성자: ${r.name}(${initMethod.params.join(', ')})`,
          `Constructor: ${r.name}(${initMethod.params.join(', ')})`
        )
      : autoInfo.ambiguousNames.length > 0
        ? tr(
            `기본 생성자: ${r.name}() (동명 locked 필드 ${autoInfo.ambiguousNames.join(', ')} 중복 — 인자 전달 시 pose init(...) 필요)`,
            `Default constructor: ${r.name}() (duplicate locked fields ${autoInfo.ambiguousNames.join(', ')} — define pose init(...) to pass args)`
          )
        : autoInfo.params.length > 0
          ? tr(
              `자동 생성자: ${r.name}(${autoInfo.params.map((p) => `${p.name}?`).join(', ')})`,
              `Auto-constructor: ${r.name}(${autoInfo.params.map((p) => `${p.name}?`).join(', ')})`
            )
          : tr(`기본 생성자: ${r.name}()`, `Default constructor: ${r.name}()`);
    items.push({
      label: r.name,
      kind: 'Class',
      detail: sig,
      documentation: buildMarkdownDoc(sig, ctorSummary, ''),
      insertText: r.name,
      isSnippet: false,
      sortText: `0_3_${r.name}`,
    });
  };
  const addContractItem = (c) => {
    if (seen.has(c.name)) return;
    seen.add(c.name);
    items.push({
      label: c.name,
      kind: 'Interface',
      detail: `contract ${c.name}`,
      insertText: c.name,
      isSnippet: false,
      sortText: `0_4_${c.name}`,
    });
  };

  // Collect candidate names active at cursor, then emit the winner from resolveSymbolAt
  const candidateNames = new Set();
  for (const imp of docInfo.imports || []) {
    if (imp.alias) candidateNames.add(imp.alias);
  }
  for (const v of docInfo.variables || []) {
    if (isVarActiveAt(v, offset)) candidateNames.add(v.name);
  }
  for (const fn of docInfo.functions || []) {
    if (isSymbolVisibleAt(fn, offset)) candidateNames.add(fn.name);
  }
  for (const r of docInfo.roles || []) {
    if (isSymbolVisibleAt(r, offset)) candidateNames.add(r.name);
  }
  for (const c of docInfo.contracts || []) {
    if (isSymbolVisibleAt(c, offset)) candidateNames.add(c.name);
  }

  let implicitModeComp = 'self';
  if (enclosingRole) {
    const encMethodComp = enclosingRole.methods.find((mt) => offset >= mt.start && offset <= mt.end);
    const encStaticFieldComp =
      !encMethodComp &&
      enclosingRole.fields.find((f) => f.isStatic && offset > f.end && offset <= f.declEnd);
    implicitModeComp = (encMethodComp && encMethodComp.isStatic) || encStaticFieldComp ? 'static' : 'self';
    const { fields: roleFields, methods: roleMethods } = getRoleMembers(
      docInfo,
      enclosingRole.name,
      implicitModeComp,
      enclosingRole.name
    );
    for (const f of roleFields) candidateNames.add(f.name);
    for (const m of roleMethods) candidateNames.add(m.name);
  }

  for (const name of candidateNames) {
    const winner = resolveSymbolAt(docInfo, name, offset, { includeBuiltins: false });
    if (!winner) continue;
    switch (winner.kind) {
      case 'import':
        addImportItem(winner.symbol);
        break;
      case 'variable':
        addVarItem(winner.symbol);
        break;
      case 'function':
        addFnItem(winner.symbol);
        break;
      case 'role':
        addRoleItem(winner.symbol);
        break;
      case 'contract':
        addContractItem(winner.symbol);
        break;
      case 'role-field':
        if (!seen.has(winner.symbol.name)) {
          seen.add(winner.symbol.name);
          items.push(makeRoleFieldDescriptor(winner.symbol, '0_0'));
        }
        break;
      case 'role-method':
        if (!seen.has(winner.symbol.name)) {
          seen.add(winner.symbol.name);
          items.push(makeRoleMethodDescriptor(winner.symbol, tail, '0_0'));
        }
        break;
      default:
        break;
    }
  }

  if (enclosingRole) {
    if (!insideRoleMethodBody) {
      for (const sm of Object.values(SPECIAL_METHODS)) {
        if (seen.has(sm.label)) continue;
        seen.add(sm.label);
        items.push({
          label: sm.label,
          kind: sm.label === 'init' ? 'Constructor' : 'Method',
          detail: sm.signature,
          documentation: buildMarkdownDoc(sm.signature, sm.detail, sm.doc, sm.example),
          insertText:
            sm.label === 'init'
              ? 'pose init($1) {\n\t$0\n}'
              : 'exposed pose moan_as() {\n\tclimax $0\n}',
          isSnippet: true,
          sortText: `0_0_${sm.label}`,
        });
      }
    }
    if (implicitModeComp !== 'static') {
      for (const key of Object.keys(SPECIAL_VARS)) {
        if (key === 'master' && !enclosingRole.parentName) continue;
        if (seen.has(key)) continue;
        const sv = SPECIAL_VARS[key];
        seen.add(key);
        items.push({
          label: sv.label,
          kind: 'Keyword',
          detail: sv.detail,
          documentation: buildMarkdownDoc(sv.label, sv.detail, sv.doc),
          insertText: sv.label,
          isSnippet: false,
          sortText: `0_0_${sv.label}`,
        });
      }
    }
  }

  // 5f. Built-in functions
  for (const b of Object.values(BUILTINS)) {
    if (seen.has(b.label)) continue;
    seen.add(b.label);
    const ins = makeCallableInsert(b.label, b.params, tail);
    items.push({
      label: b.label,
      kind: 'Function',
      detail: b.signature,
      documentation: buildMarkdownDoc(b.signature, b.detail, b.doc, b.example),
      insertText: ins.insertText,
      isSnippet: ins.isSnippet,
      sortText: `1_${b.label}`,
    });
  }

  // 5g. Cast types
  for (const t of Object.values(CAST_TYPES)) {
    if (seen.has(t.label)) continue;
    seen.add(t.label);
    items.push({
      label: t.label,
      kind: 'TypeParameter',
      detail: t.detail,
      documentation: buildMarkdownDoc(t.label, t.detail, t.doc),
      insertText: t.label,
      isSnippet: false,
      sortText: `2_${t.label}`,
    });
  }

  // 5h. Context-aware snippets
  const delim = getEnclosingDelimiter(docInfo.masked, offset);
  const isTopLevel = delim === null;
  const inRoleBody = Boolean(enclosingRole && !insideRoleMethodBody);
  const inContractBody = (docInfo.contracts || []).some(
    (c) => c.bodyStart !== null && offset > c.bodyStart && offset < c.bodyEnd
  );
  const inDictLiteral = Boolean(
    delim &&
      delim.kind === '{' &&
      /(?:[=(\[,:?]|(?:\b(?:climax|spank|and|or|not|in)))$/.test(
        docInfo.masked.slice(0, delim.index).trimEnd()
      )
  );
  const beforeWord = beforeCursor.replace(/[\p{L}\p{N}_-]*$/u, '').trimEnd();
  const isAtStatementStart =
    (!delim || (delim.kind === '{' && !inDictLiteral)) &&
    (beforeWord === '' || /[;{}]$/.test(beforeWord));
  const isAfterRoleModifier =
    inRoleBody &&
    /(?:^|[;{]\s*|(?:^|\s)(?:exposed|intimate|locked|freeuse|obey))\s*$/.test(beforeWord);
  const inExecutableBlock = !isTopLevel && !inRoleBody && !inContractBody && !inDictLiteral;
  const hyphenMatch = beforeCursor.match(/[A-Za-z][A-Za-z0-9_-]*-[A-Za-z0-9_-]*$/);
  const snippetReplaceLength = hyphenMatch ? hyphenMatch[0].length : 0;

  const allowSnippetScope = (scope) => {
    if (scope === 'topLevel') return isTopLevel && isAtStatementStart;
    if (scope === 'declaration') return (isTopLevel || inExecutableBlock) && isAtStatementStart;
    if (scope === 'memberOrStatement') {
      return (isAtStatementStart && (isTopLevel || inExecutableBlock || inRoleBody)) || isAfterRoleModifier;
    }
    if (scope === 'statement') return inExecutableBlock && isAtStatementStart;
    if (scope === 'expression') {
      return !inContractBody && !(isTopLevel && isAtStatementStart) && !(inRoleBody && isAtStatementStart) && !isAfterRoleModifier;
    }
    return false;
  };

  for (const snip of SNIPPETS) {
    if (!allowSnippetScope(snip.scope)) continue;
    const prefixes = snip.prefixes || [snip.prefix];
    const descText = typeof snip.description === 'function' ? snip.description() : snip.description;
    for (const prefix of prefixes) {
      const desc = {
        label: prefix,
        kind: 'Snippet',
        detail: `${snip.name} (snippet)`,
        documentation: buildMarkdownDoc(snip.body, descText, ''),
        insertText: snip.body,
        isSnippet: true,
        sortText: `3_0_${prefix}`,
      };
      if (snippetReplaceLength > 0 && prefix.includes('-')) {
        desc.replaceLength = snippetReplaceLength;
      }
      items.push(desc);
    }
  }

  // 5i. Keywords
  for (const kw of Object.values(KEYWORDS)) {
    if (kw.deprecated || seen.has(kw.label)) continue;
    seen.add(kw.label);
    const isLit = kw.label === 'hard' || kw.label === 'soft' || kw.label === 'dry';
    items.push({
      label: kw.label,
      kind: isLit ? 'Constant' : 'Keyword',
      detail: `[${kw.category}] ${kw.detail}`,
      documentation: buildMarkdownDoc(kw.label, kw.detail, kw.doc, kw.example),
      insertText: kw.label,
      isSnippet: false,
      sortText: `3_1_${kw.label}`,
    });
  }

  return { replaceMode: 'word', items };
}

/**
 * Compute editor-agnostic hover markdown for a Lustyx document.
 *
 * @param {object} docInfo - Result of analyzeDocument()
 * @param {number} offset - Cursor offset
 * @param {string|null} word - Identifier under cursor (null if none)
 * @param {number} wordStartOffset - Start offset of `word`
 * @param {object} [opts]
 * @param {(modulePath: string) => object|null} [opts.getExternalModule]
 * @param {(modulePath: string) => {detail: string, doc: string}|null} [opts.describeLocalModule]
 * @returns {{markdown: string, range?: {start: number, end: number}}|null}
 */
function computeHover(docInfo, offset, word, wordStartOffset, opts = {}) {
  if (!docInfo) return null;

  // Ignore inside comments
  if (isInRanges(docInfo.commentRanges, offset, false)) {
    return null;
  }

  // Hover on invite/from module path string
  const impPath = (docInfo.imports || []).find((im) => offset >= im.pathStart && offset <= im.pathEnd);
  if (impPath) {
    const std = getOwn(STDLIB, impPath.modulePath);
    if (std) {
      const memberList = std.members.map((m) => `\`${m.label}\``).join(', ');
      return {
        markdown: buildMarkdownDoc(
          `invite "${impPath.modulePath}"${impPath.alias ? ` as ${impPath.alias}` : ''}`,
          std.doc,
          tr(
            `제공 심볼 (${std.members.length}종): ${memberList}`,
            `Exported symbols (${std.members.length}): ${memberList}`
          )
        ),
        range: { start: impPath.pathStart, end: impPath.pathEnd },
      };
    }
    if (typeof opts.describeLocalModule === 'function') {
      const desc = opts.describeLocalModule(impPath.modulePath);
      if (desc) {
        return {
          markdown: buildMarkdownDoc(`invite "${impPath.modulePath}"`, desc.detail, desc.doc),
          range: { start: impPath.pathStart, end: impPath.pathEnd },
        };
      }
    }
    return null;
  }

  // Ignore inside regular string literals (strict end so moan-string interpolation start works)
  if (isOffsetInString(docInfo.stringRanges, offset)) {
    return null;
  }

  if (!word) return null;

  // 1. Decorator hover (@gag, @blindfold)
  if (wordStartOffset > 0 && docInfo.masked[wordStartOffset - 1] === '@') {
    const dec = getOwn(DECORATORS, word);
    if (dec) {
      return { markdown: buildMarkdownDoc(`@${dec.label}`, dec.detail, dec.doc, dec.example) };
    }
    return null;
  }

  // 2. Member hover (after '.')
  let prevIdx = wordStartOffset - 1;
  while (prevIdx >= 0 && /[ \t]/.test(docInfo.masked[prevIdx])) prevIdx--;
  if (prevIdx >= 0 && docInfo.masked[prevIdx] === '.') {
    const receiverExpr = extractReceiverExpression(docInfo.text, docInfo.masked, prevIdx);
    const receiverType = inferExpressionType(receiverExpr, docInfo, prevIdx);

    // 2a. Stdlib / external module member
    if (receiverType && receiverType.startsWith('module:')) {
      const modPath = receiverType.slice('module:'.length);
      const stdMod = getOwn(STDLIB, modPath);
      if (stdMod) {
        const m = stdMod.members.find((x) => x.label === word);
        if (m) {
          return { markdown: buildMarkdownDoc(`${modPath}.${m.signature}`, m.detail, m.doc, m.example) };
        }
      } else if (typeof opts.getExternalModule === 'function') {
        const extInfo = opts.getExternalModule(modPath);
        if (extInfo) {
          const extFn = (extInfo.functions || []).find((f) => f.name === word && f.isTopLevel && !f.isLocked);
          if (extFn) {
            const sig = `pose ${extFn.name}(${extFn.params.join(', ')})`;
            return {
              markdown: buildMarkdownDoc(
                sig,
                tr(`모듈 "${modPath}" 함수`, `Function from module "${modPath}"`),
                ''
              ),
            };
          }
          const extRole = resolveExportedRole(extInfo, word);
          if (extRole) {
            const sig = `${extRole.isDom ? 'dom ' : ''}role ${extRole.name}`;
            return {
              markdown: buildMarkdownDoc(
                sig,
                tr(`모듈 "${modPath}" 클래스`, `Role from module "${modPath}"`),
                ''
              ),
            };
          }
          const extVar = (extInfo.variables || []).find((v) => v.name === word && v.isTopLevel && !v.isLocked);
          if (extVar) {
            const sig = `${extVar.isConst ? 'chastity' : 'touch'} ${extVar.name}${extVar.inferredType ? `: ${extVar.inferredType}` : ''}`;
            return {
              markdown: buildMarkdownDoc(
                sig,
                tr(`모듈 "${modPath}" 변수`, `Variable from module "${modPath}"`),
                extVar.initExpr
                  ? tr(`초기값: \`${extVar.initExpr}\``, `Initial value: \`${extVar.initExpr}\``)
                  : ''
              ),
            };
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
      const encHoverRole = findEnclosingRole(docInfo, offset);
      const { fields, methods } = getRoleMembers(
        docInfo,
        roleName,
        accessMode,
        encHoverRole ? encHoverRole.name : null
      );

      const method = methods.find((m) => m.name === word);
      if (method) {
        const sig = `${method.isStatic ? 'freeuse ' : ''}${method.visibility} pose ${method.name}(${method.params.join(', ')})`;
        const specialMeta = !method.isStatic ? getOwn(SPECIAL_METHODS, method.name) : null;
        return {
          markdown: buildMarkdownDoc(
            sig,
            specialMeta
              ? `${method.declaredIn} — ${specialMeta.detail}`
              : `${method.declaredIn} ${method.isStatic ? tr('freeuse 정적 메서드', 'freeuse static method') : tr('메서드', 'method')}`,
            specialMeta ? specialMeta.doc : ''
          ),
        };
      }
      const field = fields.find((f) => f.name === word);
      if (field) {
        const sig = `${field.isStatic ? 'freeuse ' : ''}${field.visibility} ${field.isConst ? 'chastity' : 'touch'} ${field.name}${field.inferredType ? `: ${field.inferredType}` : ''}`;
        return {
          markdown: buildMarkdownDoc(
            sig,
            `${field.declaredIn} ${field.isStatic ? tr('freeuse 정적 필드', 'freeuse static field') : tr('필드', 'field')}`,
            field.initExpr ? tr(`초기값: \`${field.initExpr}\``, `Initial value: \`${field.initExpr}\``) : ''
          ),
        };
      }
    }

    // 2c. Exact built-in type method
    const recvMethods = receiverType ? getOwn(METHODS_BY_TYPE, receiverType) : undefined;
    if (recvMethods) {
      const m = recvMethods.find((x) => x.label === word);
      if (m) {
        return { markdown: buildMarkdownDoc(`${receiverType}.${m.signature}`, m.detail, m.doc, m.example) };
      }
    }

    // 2d. Fallback across all known built-in types & stdlib
    const matches = ALL_METHODS_BY_NAME.get(word);
    if (matches && matches.length > 0) {
      const md = matches
        .map((m) => buildMarkdownDoc(`${m.owner}.${m.signature}`, m.detail, m.doc, m.example))
        .join('\n\n---\n\n');
      return { markdown: md };
    }

    return null;
  }

  // 3. Keywords, special vars, reserved types & catchable error types
  const kw = getOwn(KEYWORDS, word);
  if (kw) {
    return { markdown: buildMarkdownDoc(`${kw.label}  // [${kw.category}]`, kw.detail, kw.doc, kw.example) };
  }
  const sv = getOwn(SPECIAL_VARS, word);
  if (sv) {
    const role = findEnclosingRole(docInfo, offset);
    const extra =
      role && word === 'self'
        ? tr(`\n\n현재 클래스: \`${role.name}\``, `\n\nCurrent role: \`${role.name}\``)
        : role && word === 'master' && role.parentName
          ? tr(`\n\n부모 클래스: \`${role.parentName}\``, `\n\nParent dom role: \`${role.parentName}\``)
          : '';
    return { markdown: buildMarkdownDoc(sv.label, sv.detail, sv.doc + extra) };
  }
  const ct = getOwn(FITS_TYPES, word);
  if (ct) {
    return { markdown: buildMarkdownDoc(ct.label, ct.detail, ct.doc) };
  }
  const et = getOwn(ERROR_TYPES, word);
  if (et && et.catchable) {
    const header = et.parent ? `${et.label} < ${et.parent}` : et.label;
    const catchNote = tr(
      `\n\n\`punish (${et.label} as err)\`로 포착 가능`,
      `\n\nCatchable with \`punish (${et.label} as err)\``
    );
    return { markdown: buildMarkdownDoc(header, et.detail, et.doc + catchNote) };
  }

  // 4. User-defined symbols & builtins resolved via single lexical resolver
  const enclosingRoleHover = findEnclosingRole(docInfo, offset);

  const formatVariableHover = (v) => {
    const kindLabel = v.isConst
      ? 'chastity'
      : v.isParam
        ? tr('매개변수', 'Parameter')
        : v.isLoopVar
          ? tr('caress 루프 변수', 'caress loop variable')
          : 'touch';
    const typeStr = v.inferredType ? `: ${v.inferredType}` : '';
    return {
      markdown: buildMarkdownDoc(
        `${v.isConst ? 'chastity' : 'touch'} ${v.name}${typeStr}`,
        kindLabel,
        v.initExpr
          ? tr(`초기화: \`${v.initExpr}\``, `Initialized to: \`${v.initExpr}\``)
          : ''
      ),
    };
  };

  const formatRoleHover = (r) => {
    const header =
      `${r.isDom ? 'dom ' : ''}role ${r.name}` +
      (r.parentName ? ` sub ${r.parentName}` : '') +
      (r.contracts.length > 0 ? ` submits_to ${r.contracts.join(', ')}` : '');
    const initM = findRoleInit(docInfo, r);
    const autoInfo = initM ? { params: [], ambiguousNames: [] } : getAutoConstructorInfo(docInfo, r);
    const details = [];
    if (initM) {
      const inheritedTag =
        initM.declaredIn !== r.name
          ? tr(` (상속: \`${initM.declaredIn}.init\`)`, ` (inherited: \`${initM.declaredIn}.init\`)`)
          : '';
      details.push(
        tr(
          `생성자: \`${r.name}(${initM.params.join(', ')})\`${inheritedTag}`,
          `Constructor: \`${r.name}(${initM.params.join(', ')})\`${inheritedTag}`
        )
      );
    } else if (autoInfo.ambiguousNames.length > 0) {
      details.push(
        tr(
          `기본 생성자: \`${r.name}()\` — 동명의 격리(\`locked\`) 가변 필드(${autoInfo.ambiguousNames.map((n) => `\`${n}\``).join(', ')})가 중복되어 인자를 전달할 수 없습니다. \`pose init(...)\`을 직접 정의하세요.`,
          `Default constructor: \`${r.name}()\` — duplicate isolated (\`locked\`) mutable fields (${autoInfo.ambiguousNames.map((n) => `\`${n}\``).join(', ')}) prevent passing arguments. Define \`pose init(...)\`.`
        )
      );
    } else {
      details.push(
        tr(
          `자동 생성자: \`${r.name}(${autoInfo.params.map((p) => `${p.name}?`).join(', ')})\``,
          `Auto-constructor: \`${r.name}(${autoInfo.params.map((p) => `${p.name}?`).join(', ')})\``
        )
      );
    }
    if (r.fields.length > 0) {
      details.push(
        tr(
          `필드: ${r.fields.map((f) => `\`${f.name}\``).join(', ')}`,
          `Fields: ${r.fields.map((f) => `\`${f.name}\``).join(', ')}`
        )
      );
    }
    const nonInit = r.methods.filter((m) => m.name !== 'init');
    if (nonInit.length > 0) {
      details.push(
        tr(
          `메서드: ${nonInit.map((m) => `\`${m.name}()\``).join(', ')}`,
          `Methods: ${nonInit.map((m) => `\`${m.name}()\``).join(', ')}`
        )
      );
    }
    return {
      markdown: buildMarkdownDoc(
        header,
        r.isDom
          ? tr('상속 가능한 부모 클래스 (dom role)', 'Inheritable base class (dom role)')
          : tr('클래스 (role)', 'Class (role)'),
        details.join('\n\n')
      ),
    };
  };

  const formatContractHover = (c) => {
    const sigs = c.methods.map((m) => `- \`pose ${m.name}(${m.params.join(', ')})\``).join('\n');
    return {
      markdown: buildMarkdownDoc(
        `contract ${c.name}`,
        tr('계약 인터페이스 (contract)', 'Contract interface (contract)'),
        sigs || tr('선언된 메서드 없음', 'No methods declared')
      ),
    };
  };

  const resolved = resolveSymbolAt(docInfo, word, offset, { includeBuiltins: true });
  if (resolved) {
    switch (resolved.kind) {
      case 'role-method': {
        const mt = resolved.symbol;
        const sig = `${mt.isStatic ? 'freeuse ' : ''}${mt.visibility} pose ${mt.name}(${mt.params.join(', ')})`;
        const specialMeta = resolved.isDeclaration && !mt.isStatic ? getOwn(SPECIAL_METHODS, mt.name) : null;
        return {
          markdown: buildMarkdownDoc(
            sig,
            specialMeta
              ? `${mt.declaredIn} — ${specialMeta.detail}`
              : `${mt.declaredIn} ${mt.isStatic ? tr('freeuse 정적 메서드', 'freeuse static method') : tr('메서드', 'method')}`,
            specialMeta ? specialMeta.doc : '',
            specialMeta ? specialMeta.example : ''
          ),
        };
      }
      case 'role-field': {
        const f = resolved.symbol;
        const sig = `${f.isStatic ? 'freeuse ' : ''}${f.visibility} ${f.isConst ? 'chastity' : 'touch'} ${f.name}${f.inferredType ? `: ${f.inferredType}` : ''}`;
        return {
          markdown: buildMarkdownDoc(
            sig,
            tr(`${f.declaredIn} 필드`, `${f.declaredIn} field`),
            f.initExpr ? tr(`초기값: \`${f.initExpr}\``, `Initial value: \`${f.initExpr}\``) : ''
          ),
        };
      }
      case 'variable':
        return formatVariableHover(resolved.symbol);
      case 'function': {
        const fn = resolved.symbol;
        const sig = `pose ${fn.name}(${fn.params.join(', ')})`;
        return { markdown: buildMarkdownDoc(sig, tr('사용자 정의 함수', 'User-defined function'), '') };
      }
      case 'role':
        return formatRoleHover(resolved.symbol);
      case 'contract':
        return formatContractHover(resolved.symbol);
      case 'import': {
        const imp = resolved.symbol;
        const std = getOwn(STDLIB, imp.modulePath);
        return {
          markdown: buildMarkdownDoc(
            `invite "${imp.modulePath}" as ${imp.alias}`,
            std ? tr(`표준 모듈 (${std.doc})`, `Standard module (${std.doc})`) : tr('외부 모듈 (chastity)', 'External module (chastity)'),
            std
              ? tr(
                  `제공 심볼: ${std.members.map((m) => `\`${m.label}\``).join(', ')}`,
                  `Exported symbols: ${std.members.map((m) => `\`${m.label}\``).join(', ')}`
                )
              : ''
          ),
        };
      }
      case 'builtin': {
        const builtin = resolved.meta;
        return { markdown: buildMarkdownDoc(builtin.signature, builtin.detail, builtin.doc, builtin.example) };
      }
      default:
        break;
    }
  }

  // Fallback: special methods inside enclosing role body & non-catchable error types
  if (enclosingRoleHover) {
    const openBrace =
      docInfo.masked && typeof enclosingRoleHover.nameEnd === 'number'
        ? docInfo.masked.indexOf('{', enclosingRoleHover.nameEnd)
        : -1;
    if (openBrace >= 0 && offset > openBrace) {
      const sm = getOwn(SPECIAL_METHODS, word);
      if (sm) {
        return { markdown: buildMarkdownDoc(sm.signature, sm.detail, sm.doc, sm.example) };
      }
    }
  }
  if (et) {
    const header = et.parent ? `${et.label} < ${et.parent}` : et.label;
    return { markdown: buildMarkdownDoc(header, et.detail, et.doc) };
  }

  return null;
}

function toSignatureDescriptor(label, documentation, params) {
  return {
    label,
    documentation: documentation || '',
    parameters: (params || []).map((p) => {
      if (typeof p === 'string') {
        return { label: p, documentation: '' };
      }
      return { label: p.label, documentation: p.doc || p.documentation || '' };
    }),
  };
}

/**
 * Compute editor-agnostic signature help for a Lustyx document.
 *
 * @param {object} docInfo - Result of analyzeDocument()
 * @param {number} offset - Cursor offset
 * @param {object} [opts]
 * @param {(modulePath: string) => object|null} [opts.getExternalModule]
 * @returns {{activeSignature: number, activeParameter: number, signatures: Array<object>}|null}
 */
function computeSignatureHelp(docInfo, offset, opts = {}) {
  if (!docInfo) return null;
  if (isInRanges(docInfo.commentRanges, offset, false)) return null;

  const ctx = getCallContext(docInfo.text, docInfo, offset);
  if (!ctx) return null;

  const signatures = [];

  if (ctx.isMember) {
    const { receiverType, receiverExpr, calleeName } = ctx;

    if (receiverType && receiverType.startsWith('module:')) {
      const modPath = receiverType.slice('module:'.length);
      const stdMod = getOwn(STDLIB, modPath);
      if (stdMod) {
        const m = stdMod.members.find((x) => x.label === calleeName && !x.isProperty);
        if (m) signatures.push(toSignatureDescriptor(`${modPath}.${m.signature}`, m.doc, m.params));
      } else if (typeof opts.getExternalModule === 'function') {
        const extInfo = opts.getExternalModule(modPath);
        const extFn = resolveExportedFunction(extInfo, calleeName);
        if (extFn) {
          signatures.push(
            toSignatureDescriptor(
              `${extFn.name}(${extFn.params.join(', ')})`,
              tr(`모듈 "${modPath}" 함수`, `Function from module "${modPath}"`),
              extFn.params
            )
          );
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
      const encSigRole = findEnclosingRole(docInfo, offset);
      const { methods } = getRoleMembers(
        docInfo,
        roleName,
        accessMode,
        encSigRole ? encSigRole.name : null
      );
      const m = methods.find((x) => x.name === calleeName);
      if (m) {
        signatures.push(
          toSignatureDescriptor(
            `${m.declaredIn}.${m.name}(${m.params.join(', ')})`,
            `${m.isStatic ? 'freeuse ' : ''}${m.visibility} ${tr('메서드', 'method')}`,
            m.params
          )
        );
      }
    } else if (receiverType && getOwn(METHODS_BY_TYPE, receiverType)) {
      const m = getOwn(METHODS_BY_TYPE, receiverType).find((x) => x.label === calleeName && !x.isProperty);
      if (m) signatures.push(toSignatureDescriptor(`${receiverType}.${m.signature}`, m.doc, m.params));
    } else {
      const matches = ALL_METHODS_BY_NAME.get(calleeName) || [];
      for (const m of matches) {
        if (!m.isProperty) {
          signatures.push(toSignatureDescriptor(`${m.owner}.${m.signature}`, m.doc, m.params));
        }
      }
    }
  } else {
    const { calleeName } = ctx;
    const resolved = resolveSymbolAt(docInfo, calleeName, offset, {
      includeBuiltins: true,
      includeCastTypes: true,
    });
    if (resolved) {
      switch (resolved.kind) {
        case 'function': {
          const fn = resolved.symbol;
          signatures.push(
            toSignatureDescriptor(
              `pose ${fn.name}(${fn.params.join(', ')})`,
              tr('사용자 정의 함수', 'User-defined function'),
              fn.params
            )
          );
          break;
        }
        case 'role-method': {
          const rm = resolved.symbol;
          signatures.push(
            toSignatureDescriptor(
              `${rm.declaredIn}.${rm.name}(${rm.params.join(', ')})`,
              `${rm.isStatic ? 'freeuse ' : ''}${rm.visibility} ${tr('메서드', 'method')}`,
              rm.params
            )
          );
          break;
        }
        case 'role': {
          const role = resolved.symbol;
          const initM = findRoleInit(docInfo, role);
          if (initM) {
            signatures.push(
              toSignatureDescriptor(
                `${role.name}(${initM.params.join(', ')}) -> ${role.name}`,
                tr(
                  `${role.name} 생성자 (${initM.declaredIn}.init)`,
                  `${role.name} constructor (${initM.declaredIn}.init)`
                ),
                initM.params
              )
            );
          } else {
            const autoInfo = getAutoConstructorInfo(docInfo, role);
            if (autoInfo.ambiguousNames.length > 0) {
              signatures.push(
                toSignatureDescriptor(
                  `${role.name}() -> ${role.name}`,
                  tr(
                    `${role.name} 기본 생성자 (동명 locked 필드 ${autoInfo.ambiguousNames.join(', ')} 중복 — 인자 전달 시 pose init(...) 정의 필요)`,
                    `${role.name} default constructor (duplicate locked fields ${autoInfo.ambiguousNames.join(', ')} — define pose init(...) to pass arguments)`
                  ),
                  []
                )
              );
            } else {
              const autoParams = autoInfo.params;
              const paramInfos = autoParams.map((p) => ({
                label: `${p.name}?`,
                doc: tr(
                  `${p.declaredIn}의 ${p.visibility} touch 필드 (기본값: ${p.initExpr || 'dry'})`,
                  `${p.visibility} touch field of ${p.declaredIn} (default: ${p.initExpr || 'dry'})`
                ),
              }));
              signatures.push(
                toSignatureDescriptor(
                  `${role.name}(${autoParams.map((p) => `${p.name}?`).join(', ')}) -> ${role.name}`,
                  autoParams.length > 0
                    ? tr(
                        `${role.name} 자동 생성자 (선언된 인스턴스 touch 필드 순서대로 초기화)`,
                        `${role.name} auto-constructor (initializes instance touch fields in order)`
                      )
                    : tr(`${role.name} 기본 생성자`, `${role.name} default constructor`),
                  paramInfos
                )
              );
            }
          }
          break;
        }
        case 'builtin': {
          const b = resolved.meta;
          signatures.push(toSignatureDescriptor(b.signature, b.doc, b.params));
          break;
        }
        case 'cast-type': {
          const ct = resolved.meta;
          signatures.push(toSignatureDescriptor(`${ct.label}(value) -> ${ct.label}`, ct.doc, ['value']));
          break;
        }
        default:
          break;
      }
    }
  }

  if (signatures.length === 0) return null;

  const paramCount = signatures[0].parameters.length;
  return {
    activeSignature: 0,
    activeParameter: paramCount > 0 ? Math.min(ctx.activeParameter, paramCount - 1) : 0,
    signatures,
  };
}

module.exports = {
  computeCompletions,
  computeHover,
  computeSignatureHelp,
};
