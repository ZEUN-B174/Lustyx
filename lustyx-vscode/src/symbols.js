'use strict';

/**
 * Lustyx (.lx) v0.1.0 Type Inference & Symbol Resolution Helpers (Pure JS)
 * Extracted from analyzer.js.
 */

const {
  CAST_TYPES,
  BUILTINS,
  METHODS_BY_TYPE,
  STDLIB,
  getOwn,
} = require('../languageData');
const { parseExpression } = require('../parser');
const { extractReceiverExpression } = require('./text');

function _resolveVarType(v, strict) {
  if (!v || v.typeUncertain) return null;
  if (strict) {
    if (!v.isConst && v.inferredType === 'Dry') return null;
    if (v.externalRoleRef) return `ext-role:${v.externalRoleRef.roleName}`;
  }
  return v.inferredType || null;
}

function inferAstType(node, ctx, opts = {}) {
  const strict = Boolean(opts && opts.strict);
  if (!node) return null;
  switch (node.type) {
    case 'LiteralExpr':
      if (node.kind === 'NUMBER') return 'Number';
      if (node.kind === 'STRING') return 'String';
      if (node.kind === 'HARD' || node.kind === 'SOFT') return 'Bool';
      if (node.kind === 'DRY') return 'Dry';
      return null;
    case 'MoanStringExpr':
      return 'String';
    case 'ListExpr':
    case 'RangeExpr':
      return 'List';
    case 'DictExpr':
      return 'Dict';
    case 'OneNightExpr':
      return 'Position';
    case 'FitsExpr':
      return 'Bool';
    case 'UnaryExpr':
      if (node.op === 'not') return 'Bool';
      return 'Number';
    case 'TernaryExpr': {
      const tt = inferAstType(node.trueExpr, ctx, opts);
      const ft = inferAstType(node.falseExpr, ctx, opts);
      return tt && ft && tt === ft ? tt : null;
    }
    case 'BinaryExpr':
      if (['==', '!=', '<', '<=', '>', '>=', 'in', 'not in'].includes(node.op)) return 'Bool';
      if (['-', '*', '/', '~/', '%', '**', '&', '|', '^', '<<', '>>'].includes(node.op)) return 'Number';
      if (node.op === 'and' || node.op === 'or') {
        const lt = inferAstType(node.left, ctx, opts);
        const rt = inferAstType(node.right, ctx, opts);
        return lt && rt && lt === rt ? lt : null;
      }
      if (node.op === '+') {
        const lt = inferAstType(node.left, ctx, opts);
        const rt = inferAstType(node.right, ctx, opts);
        if (lt === 'String' || rt === 'String') return 'String';
        if (lt === 'List' || rt === 'List') return 'List';
        if (lt === 'Number' || rt === 'Number') return 'Number';
      }
      return null;
    case 'VarExpr': {
      if (node.name === 'self' && ctx.currentRole) return `role:${ctx.currentRole}`;
      if (node.name === 'master' && ctx.currentRole) {
        const curRole = ctx.rolesByName.get(ctx.currentRole);
        return curRole && curRole.parentName ? `master:${curRole.parentName}` : null;
      }
      if (typeof ctx.lookupVarExprSymbol === 'function') {
        const res = ctx.lookupVarExprSymbol(node.name);
        if (!res) return null;
        if (res.source === 'role-field') {
          if (strict && !res.field.isConst) return null;
          return res.field.inferredType || null;
        }
        if (res.source === 'role-method') return 'Position';
        const sym = res.sym;
        if (!sym) return null;
        if (sym.modulePath !== undefined) return `module:${sym.modulePath}`;
        if (sym.kind === 'role') return `role-static:${sym.name}`;
        if (sym.kind === 'function') return 'Position';
        if (sym.kind === 'variable') return _resolveVarType(sym, strict);
        return null;
      }
      const v = ctx.resolveVar ? ctx.resolveVar(node.name, node.start) : null;
      if (v && !v.isRootScope && !v.isTopLevel) {
        return _resolveVarType(v, strict);
      }
      const imp = ctx.importsByAlias && ctx.importsByAlias.get(node.name);
      if (imp) return `module:${imp.modulePath}`;
      if (ctx.rolesByName && ctx.rolesByName.has(node.name)) return `role-static:${node.name}`;
      if (ctx.functionsByName && ctx.functionsByName.has(node.name)) return 'Position';
      return _resolveVarType(v, strict);
    }
    case 'MemberExpr': {
      const rt = inferAstType(node.obj, ctx, opts);
      if (!rt) return null;
      if (rt.startsWith('module:')) {
        const mod = getOwn(STDLIB, rt.slice('module:'.length));
        const m = mod && mod.members.find((x) => x.label === node.attr);
        return m ? (m.isProperty ? m.returnType : 'Position') : null;
      }
      if (rt.startsWith('role:') || rt.startsWith('role-static:') || rt.startsWith('master:')) {
        const rn = rt.slice(rt.indexOf(':') + 1);
        const isSelfRef = node.obj.type === 'VarExpr' && node.obj.name === 'self';
        const mode = rt.startsWith('role-static:') ? 'static' : rt.startsWith('master:') ? 'master' : isSelfRef ? 'self' : 'external';
        const members = getRoleMembersFromMaps(ctx.rolesByName, rn, mode, ctx.currentRole);
        const f = members.fields.find((x) => x.name === node.attr);
        if (f) {
          if (strict && !f.isConst) return null;
          return f.inferredType || null;
        }
        if (members.methods.some((x) => x.name === node.attr)) return 'Position';
        return null;
      }
      const rtMethods = getOwn(METHODS_BY_TYPE, rt);
      if (rtMethods) {
        const m = rtMethods.find((x) => x.label === node.attr);
        return m ? (m.isProperty ? m.returnType : 'Position') : null;
      }
      return null;
    }
    case 'CallExpr': {
      if (node.callee.type === 'VarExpr') {
        const name = node.callee.name;
        if (typeof ctx.lookupVarExprSymbol === 'function') {
          const symRes = ctx.lookupVarExprSymbol(name);
          if (symRes) {
            if (symRes.source === 'role-method' || symRes.source === 'role-field') return null;
            if (symRes.source === 'symbol') {
              if (symRes.sym && symRes.sym.kind === 'role') return `role:${symRes.sym.name}`;
              return null;
            }
          }
        } else {
          const shadowed = ctx.resolveVar ? ctx.resolveVar(name, node.start) : null;
          if (shadowed) return null;
        }
        const builtin = getOwn(BUILTINS, name);
        if (builtin) return builtin.returnType || null;
        if (Object.prototype.hasOwnProperty.call(CAST_TYPES, name)) return name;
        if (ctx.rolesByName && ctx.rolesByName.has(name)) return `role:${name}`;
      }
      if (node.callee.type === 'MemberExpr') {
        const recvType = inferAstType(node.callee.obj, ctx, opts);
        if (recvType && recvType.startsWith('module:')) {
          const mod = getOwn(STDLIB, recvType.slice('module:'.length));
          const m = mod && mod.members.find((x) => x.label === node.callee.attr);
          return m ? m.returnType || null : null;
        }
        const recvMethods = recvType ? getOwn(METHODS_BY_TYPE, recvType) : undefined;
        if (recvMethods) {
          const m = recvMethods.find((x) => x.label === node.callee.attr);
          return m ? m.returnType || null : null;
        }
      }
      return null;
    }
    default:
      return null;
  }
}

function inferStrictAstType(node, ctx) {
  return inferAstType(node, ctx, { strict: true });
}

function getRoleLineage(rolesByName, roleOrName) {
  const lineage = [];
  const visited = new Set();
  let cur =
    typeof roleOrName === 'string'
      ? rolesByName
        ? rolesByName.get(roleOrName)
        : null
      : roleOrName;
  while (cur && !visited.has(cur.name)) {
    visited.add(cur.name);
    lineage.push(cur);
    cur = cur.parentName && rolesByName ? rolesByName.get(cur.parentName) : null;
  }
  lineage.reverse();
  return lineage;
}

function isRoleSubOf(rolesByName, childName, ancestorName) {
  if (!rolesByName || !childName || !ancestorName) return false;
  const visited = new Set();
  let cur = rolesByName.get(childName);
  while (cur && !visited.has(cur.name)) {
    if (cur.name === ancestorName) return true;
    visited.add(cur.name);
    cur = cur.parentName ? rolesByName.get(cur.parentName) : null;
  }
  return false;
}

function isInsideRoleBody(docInfo, role, offset) {
  if (!docInfo || !role || typeof role.nameEnd !== 'number') return false;
  const openBrace = docInfo.masked ? docInfo.masked.indexOf('{', role.nameEnd) : -1;
  return openBrace >= 0 && offset > openBrace;
}

function getImplicitRoleMode(role, offset) {
  if (!role) return 'self';
  const encMethod = (role.methods || []).find((mt) => offset >= mt.start && offset <= mt.end);
  const encStaticField =
    !encMethod &&
    (role.fields || []).find((f) => f.isStatic && offset > f.end && offset <= f.declEnd);
  return (encMethod && encMethod.isStatic) || encStaticField ? 'static' : 'self';
}

function parseRoleReceiver(receiverType, receiverExpr) {
  if (!receiverType) return null;
  if (receiverType.startsWith('master:')) {
    return {
      roleName: receiverType.slice('master:'.length),
      accessMode: 'master',
      isMaster: true,
      isStatic: false,
    };
  }
  if (receiverType.startsWith('role-static:')) {
    return {
      roleName: receiverType.slice('role-static:'.length),
      accessMode: 'static',
      isMaster: false,
      isStatic: true,
    };
  }
  if (receiverType.startsWith('role:')) {
    return {
      roleName: receiverType.slice('role:'.length),
      accessMode: receiverExpr === 'self' ? 'self' : 'external',
      isMaster: false,
      isStatic: false,
    };
  }
  return null;
}

function getRoleMembersFromMaps(rolesByName, roleName, accessMode = 'external', callerRoleName = null) {
  const target = rolesByName.get(roleName);
  if (!target) return { fields: [], methods: [] };
  const lineage = getRoleLineage(rolesByName, target);
  const effectiveCaller = accessMode === 'self' ? (callerRoleName || roleName) : callerRoleName;

  const fieldMap = new Map();
  const methodMap = new Map();

  for (const cls of lineage) {
    const allowIntimate =
      accessMode === 'master' || accessMode === 'self' || isRoleSubOf(rolesByName, effectiveCaller, cls.name);

    for (const f of cls.fields) {
      if (accessMode === 'static' && !f.isStatic) continue;
      if (accessMode === 'master') continue;
      if (f.visibility === 'locked' && cls.name !== effectiveCaller) continue;
      const prevField = fieldMap.get(f.name);
      if (prevField && prevField.visibility === 'locked' && prevField.declaredIn === effectiveCaller) continue;
      if (f.visibility === 'intimate' && !allowIntimate) {
        fieldMap.delete(f.name);
        continue;
      }
      fieldMap.set(f.name, f);
      const prevM = methodMap.get(f.name);
      if (
        prevM &&
        !(prevM.visibility === 'locked' && prevM.declaredIn === effectiveCaller) &&
        (!f.isStatic || prevM.isStatic)
      ) {
        methodMap.delete(f.name);
      }
    }

    for (const m of cls.methods) {
      if (accessMode === 'static' && !m.isStatic) continue;
      if (accessMode === 'master' && m.isStatic) continue;
      if (m.visibility === 'locked' && cls.name !== effectiveCaller) continue;
      const prevMethod = methodMap.get(m.name);
      if (prevMethod && prevMethod.visibility === 'locked' && prevMethod.declaredIn === effectiveCaller) continue;
      if (m.visibility === 'intimate' && !allowIntimate) {
        methodMap.delete(m.name);
        continue;
      }
      methodMap.set(m.name, m);
      const prevF = fieldMap.get(m.name);
      if (
        prevF &&
        !(prevF.visibility === 'locked' && prevF.declaredIn === effectiveCaller) &&
        (!m.isStatic || prevF.isStatic)
      ) {
        fieldMap.delete(m.name);
      }
    }
  }

  return {
    fields: Array.from(fieldMap.values()),
    methods: Array.from(methodMap.values()),
  };
}


function _scopeSpan(sym) {
  return sym && typeof sym.scopeEnd === 'number' && typeof sym.scopeStart === 'number'
    ? sym.scopeEnd - sym.scopeStart
    : Infinity;
}

function findEnclosingRole(docInfo, offset) {
  if (!docInfo || !Array.isArray(docInfo.roles)) return null;
  let best = null;
  let bestSpan = Infinity;
  for (let i = docInfo.roles.length - 1; i >= 0; i--) {
    const r = docInfo.roles[i];
    if (offset >= r.start && offset <= r.end) {
      const span = r.end - r.start;
      if (span < bestSpan) {
        best = r;
        bestSpan = span;
      }
    }
  }
  return best;
}

function isVarActiveAt(v, offset) {
  if (v.isParam || v.isLoopVar || v.isTopLevel || v.isRootScope) {
    return offset >= v.scopeStart && offset <= v.scopeEnd;
  }
  const declEnd = typeof v.declEnd === 'number' ? v.declEnd : v.end;
  return (offset >= v.start && offset <= v.end) || (offset >= declEnd && offset <= v.scopeEnd);
}

function resolveVariableAt(docInfo, name, offset) {
  if (!docInfo || !Array.isArray(docInfo.variables)) return null;
  let best = null;
  let bestSpan = Infinity;
  for (let i = docInfo.variables.length - 1; i >= 0; i--) {
    const v = docInfo.variables[i];
    if (v.name === name && isVarActiveAt(v, offset)) {
      const span = _scopeSpan(v);
      if (span < bestSpan) {
        best = v;
        bestSpan = span;
      }
    }
  }
  return best;
}

function isSymbolVisibleAt(sym, offset) {
  if (!sym) return false;
  if (sym.isTopLevel) return true;
  if (offset < sym.scopeStart || offset > sym.scopeEnd) return false;
  return typeof sym.start !== 'number' || offset >= sym.start;
}

function _resolveNarrowestScoped(list, name, offset) {
  if (!Array.isArray(list)) return null;
  let best = null;
  let bestSpan = Infinity;
  for (let i = list.length - 1; i >= 0; i--) {
    const item = list[i];
    if (item.name === name && !item.isTopLevel && offset >= item.scopeStart && offset <= item.scopeEnd) {
      const span = _scopeSpan(item);
      if (span < bestSpan) {
        best = item;
        bestSpan = span;
      }
    }
  }
  if (best) return best;
  return list.find((item) => item.name === name && item.isTopLevel) || null;
}

function resolveFunctionAt(docInfo, name, offset) {
  if (!docInfo) return null;
  return _resolveNarrowestScoped(docInfo.functions, name, offset);
}

function resolveExportedFunction(extInfo, name) {
  if (!extInfo || !Array.isArray(extInfo.functions)) return null;
  return extInfo.functions.find((f) => f.name === name && f.isTopLevel && !f.isLocked) || null;
}

function resolveRoleAt(docInfo, name, offset) {
  if (!docInfo) return null;
  return _resolveNarrowestScoped(docInfo.roles, name, offset);
}

function resolveExportedRole(extInfo, name) {
  if (!extInfo || !Array.isArray(extInfo.roles)) return null;
  return extInfo.roles.find((r) => r.name === name && r.isTopLevel && !r.isLocked) || null;
}

function resolveContractAt(docInfo, name, offset) {
  if (!docInfo) return null;
  return _resolveNarrowestScoped(docInfo.contracts, name, offset);
}

function resolveExportedContract(extInfo, name) {
  if (!extInfo || !Array.isArray(extInfo.contracts)) return null;
  return extInfo.contracts.find((c) => c.name === name && c.isTopLevel && !c.isLocked) || null;
}

/**
 * Unified lexical symbol resolver shared by Hover, SignatureHelp, Definition,
 * Completion, and inferExpressionType.
 *
 * Precedence:
 *   1. Enclosing role header self-name
 *   2. Enclosing role body declared method/field name
 *   3. Local symbols (narrowest scopeSpan; tie: variable > function > role > contract)
 *   4. Implicit enclosing role members (inside role body; respects freeuse/static & callerRoleName)
 *   5. Outer scoped symbols (narrowest scopeSpan), then top-level (role > contract > function > import > variable)
 *   6. Built-in functions (if includeBuiltins !== false)
 *   7. Callable cast types (if includeCastTypes === true)
 */
function resolveSymbolAt(docInfo, word, offset, opts = {}) {
  if (!docInfo || !word) return null;
  const includeBuiltins = opts.includeBuiltins !== false;
  const includeCastTypes = Boolean(opts.includeCastTypes);

  const enclosingRole = findEnclosingRole(docInfo, offset);
  let inRoleBody = false;
  if (enclosingRole) {
    if (
      word === enclosingRole.name &&
      typeof enclosingRole.nameStart === 'number' &&
      typeof enclosingRole.nameEnd === 'number' &&
      offset >= enclosingRole.nameStart &&
      offset <= enclosingRole.nameEnd
    ) {
      return { kind: 'role', symbol: enclosingRole, isLocal: !enclosingRole.isTopLevel };
    }
    inRoleBody = isInsideRoleBody(docInfo, enclosingRole, offset);
    if (inRoleBody) {
      const declMethod = (enclosingRole.methods || []).find(
        (mt) => mt.name === word && offset >= mt.nameStart && offset <= mt.nameEnd
      );
      if (declMethod) {
        return {
          kind: 'role-method',
          symbol: declMethod,
          role: enclosingRole,
          isDeclaration: true,
        };
      }
      const declField = (enclosingRole.fields || []).find(
        (f) => f.name === word && offset >= f.start && offset <= f.end
      );
      if (declField) {
        return {
          kind: 'role-field',
          symbol: declField,
          role: enclosingRole,
          isDeclaration: true,
        };
      }
    }
  }

  const variable = resolveVariableAt(docInfo, word, offset);
  const fn = resolveFunctionAt(docInfo, word, offset);
  const role = resolveRoleAt(docInfo, word, offset);
  const contract = resolveContractAt(docInfo, word, offset);

  const pickNarrowest = (candidates) => {
    let best = null;
    let bestSpan = Infinity;
    for (const c of candidates) {
      const span = _scopeSpan(c.symbol);
      if (span < bestSpan) {
        best = c;
        bestSpan = span;
      }
    }
    return best;
  };

  // Candidates ordered by tie-break priority: variable > function > role > contract
  const typedCandidates = [
    variable ? { kind: 'variable', symbol: variable } : null,
    fn ? { kind: 'function', symbol: fn } : null,
    role ? { kind: 'role', symbol: role } : null,
    contract ? { kind: 'contract', symbol: contract } : null,
  ].filter(Boolean);

  const isLocalCandidate = (c) => {
    const sym = c.symbol;
    if (sym.isTopLevel || sym.isRootScope) return false;
    if (inRoleBody && enclosingRole) {
      return sym.scopeStart >= enclosingRole.start && sym.scopeEnd <= enclosingRole.end;
    }
    return true;
  };

  // 3. Local symbols
  const localBest = pickNarrowest(typedCandidates.filter(isLocalCandidate));
  if (localBest) {
    return { kind: localBest.kind, symbol: localBest.symbol, isLocal: true };
  }

  // 4. Implicit enclosing role members (only inside role body)
  if (inRoleBody && enclosingRole) {
    const implicitMode = getImplicitRoleMode(enclosingRole, offset);
    const { fields, methods } = getRoleMembers(docInfo, enclosingRole.name, implicitMode, enclosingRole.name);
    const rMethod = methods.find((mt) => mt.name === word);
    if (rMethod) {
      return { kind: 'role-method', symbol: rMethod, role: enclosingRole };
    }
    const rField = fields.find((f) => f.name === word);
    if (rField) {
      return { kind: 'role-field', symbol: rField, role: enclosingRole };
    }
  }

  // 5. Outer non-top-level symbols (narrowest scopeSpan)
  const outerScoped = pickNarrowest(
    typedCandidates.filter((c) => !c.symbol.isTopLevel && !c.symbol.isRootScope)
  );
  if (outerScoped) {
    return { kind: outerScoped.kind, symbol: outerScoped.symbol, isLocal: false };
  }

  // 5b. Top-level / root-scope symbols: role > contract > function > import > variable
  if (role) return { kind: 'role', symbol: role, isLocal: false };
  if (contract) return { kind: 'contract', symbol: contract, isLocal: false };
  if (fn) return { kind: 'function', symbol: fn, isLocal: false };
  const imp = (docInfo.imports || []).find((im) => im.alias === word);
  if (imp) return { kind: 'import', symbol: imp };
  if (variable) return { kind: 'variable', symbol: variable, isLocal: false };

  // 6. Built-in functions
  if (includeBuiltins) {
    const b = getOwn(BUILTINS, word);
    if (b) return { kind: 'builtin', name: word, meta: b };
  }

  // 7. Callable cast types
  if (includeCastTypes) {
    const ct = getOwn(CAST_TYPES, word);
    if (ct) return { kind: 'cast-type', name: word, meta: ct };
  }

  return null;
}

function getRoleMembers(docInfo, roleName, accessMode = 'external', callerRoleName = null) {
  return getRoleMembersFromMaps(docInfo.rolesByName, roleName, accessMode, callerRoleName);
}

function findRoleInit(docInfo, roleOrName) {
  const lineage = getRoleLineage(docInfo.rolesByName, roleOrName).reverse();
  const startName = lineage.length > 0 ? lineage[0].name : roleOrName;
  for (const cur of lineage) {
    const m = cur.methods.find((x) => x.name === 'init' && (cur.name === startName || x.visibility !== 'locked'));
    if (m) return m;
  }
  return null;
}

function getAutoConstructorInfo(docInfo, roleOrName) {
  const lineage = getRoleLineage(docInfo.rolesByName, roleOrName);
  if (lineage.length === 0) return { params: [], ambiguousNames: [] };

  const entries = [];
  for (const cls of lineage) {
    for (const f of cls.fields) {
      if (f.isStatic) continue;
      const isLocked = f.visibility === 'locked';
      if (isLocked) {
        if (f.isConst) continue;
        const sameClsIdx = entries.findIndex(
          (e) => e.isLocked && e.owner === cls.name && e.field.name === f.name
        );
        if (sameClsIdx !== -1) {
          entries[sameClsIdx] = { field: f, isLocked: true, owner: cls.name };
        } else {
          entries.push({ field: f, isLocked: true, owner: cls.name });
        }
      } else {
        const idx = entries.findIndex((e) => !e.isLocked && e.field.name === f.name);
        if (f.isConst) {
          if (idx !== -1) entries.splice(idx, 1);
        } else if (idx !== -1) {
          entries[idx] = { field: f, isLocked: false, owner: cls.name };
        } else {
          entries.push({ field: f, isLocked: false, owner: cls.name });
        }
      }
    }
  }

  const counts = new Map();
  for (const e of entries) {
    counts.set(e.field.name, (counts.get(e.field.name) || 0) + 1);
  }
  const ambiguousNames = [];
  for (const [name, count] of counts.entries()) {
    if (count > 1) ambiguousNames.push(name);
  }

  return {
    params: ambiguousNames.length > 0 ? [] : entries.map((e) => e.field),
    ambiguousNames,
  };
}

function getAutoConstructorParams(docInfo, roleOrName) {
  return getAutoConstructorInfo(docInfo, roleOrName).params;
}

function _mapResolvedToLookup(res) {
  if (!res) return null;
  if (res.kind === 'role-field') return { source: 'role-field', field: res.symbol };
  if (res.kind === 'role-method') return { source: 'role-method', method: res.symbol };
  if (
    res.kind === 'variable' ||
    res.kind === 'function' ||
    res.kind === 'role' ||
    res.kind === 'contract' ||
    res.kind === 'import'
  ) {
    return { source: 'symbol', sym: res.symbol };
  }
  return null;
}

function inferExpressionType(exprText, docInfo, offset) {
  if (!exprText) return null;
  const s = exprText.trim();
  if (!s) return null;
  if (s === 'self') {
    const r = findEnclosingRole(docInfo, offset);
    return r ? `role:${r.name}` : null;
  }
  if (s === 'master') {
    const r = findEnclosingRole(docInfo, offset);
    return r && r.parentName ? `master:${r.parentName}` : null;
  }
  const parsedExpr = parseExpression(s);
  if (parsedExpr && parsedExpr.expr) {
    const encRole = findEnclosingRole(docInfo, offset);
    const exprCtx = {
      currentRole: encRole ? encRole.name : null,
      importsByAlias: docInfo.importsByAlias || new Map(),
      rolesByName: docInfo.rolesByName || new Map(),
      functionsByName: docInfo.functionsByName || new Map(),
      resolveVar: (name) => resolveVariableAt(docInfo, name, offset),
      lookupVarExprSymbol: (name) =>
        _mapResolvedToLookup(resolveSymbolAt(docInfo, name, offset, { includeBuiltins: false })),
    };
    const inferred = inferAstType(parsedExpr.expr, exprCtx);
    if (inferred !== null) return inferred;
  }
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")) || /^m["']/.test(s) || /^[rR]["']/.test(s)) {
    return 'String';
  }
  if (s.startsWith('[') && s.endsWith(']')) return 'List';
  if (s.startsWith('{') && s.endsWith('}')) return 'Dict';
  if (/^\d/.test(s)) return 'Number';
  if (s === 'hard' || s === 'soft') return 'Bool';
  if (s === 'dry') return 'Dry';
  if (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(s)) {
    const res = resolveSymbolAt(docInfo, s, offset, { includeBuiltins: false });
    if (!res) return null;
    if (res.kind === 'import') return `module:${res.symbol.modulePath}`;
    if (res.kind === 'role') return `role-static:${res.symbol.name}`;
    if (res.kind === 'function' || res.kind === 'role-method') return 'Position';
    if (res.kind === 'role-field') return res.symbol.inferredType || null;
    if (res.kind === 'variable') {
      return res.symbol.typeUncertain ? null : (res.symbol.inferredType || null);
    }
  }
  return null;
}

function getCallContext(text, docInfo, offset) {
  const masked = docInfo.masked || text;
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let commaCount = 0;

  for (let i = offset - 1; i >= 0; i--) {
    const ch = masked[i];
    if (ch === ')') parenDepth++;
    else if (ch === ']') bracketDepth++;
    else if (ch === '}') braceDepth++;
    else if (ch === '[') {
      if (bracketDepth > 0) bracketDepth--;
      else return null;
    } else if (ch === '{') {
      if (braceDepth > 0) braceDepth--;
      else return null;
    } else if (ch === ',' && parenDepth === 0 && bracketDepth === 0 && braceDepth === 0) {
      commaCount++;
    } else if (ch === '(') {
      if (parenDepth > 0) {
        parenDepth--;
      } else {
        let j = i - 1;
        while (j >= 0 && /\s/.test(text[j])) j--;
        if (j < 0) return null;
        let end = j + 1;
        while (j >= 0 && /[A-Za-z0-9_\u0080-\uffff]/.test(text[j])) j--;
        const calleeName = text.slice(j + 1, end);
        if (!calleeName) return null;
        while (j >= 0 && /\s/.test(text[j])) j--;
        if (j >= 0 && text[j] === '.') {
          const receiverExpr = extractReceiverExpression(text, masked, j);
          const receiverType = inferExpressionType(receiverExpr, docInfo, j);
          return {
            isMember: true,
            calleeName,
            receiverExpr,
            receiverType,
            activeParameter: commaCount,
            openParenOffset: i,
          };
        }
        return {
          isMember: false,
          calleeName,
          receiverExpr: null,
          receiverType: null,
          activeParameter: commaCount,
          openParenOffset: i,
        };
      }
    }
  }
  return null;
}


module.exports = {
  inferAstType,
  inferStrictAstType,
  getRoleLineage,
  isRoleSubOf,
  isInsideRoleBody,
  getImplicitRoleMode,
  parseRoleReceiver,
  getRoleMembersFromMaps,
  findEnclosingRole,
  isVarActiveAt,
  isSymbolVisibleAt,
  resolveVariableAt,
  resolveFunctionAt,
  resolveExportedFunction,
  resolveRoleAt,
  resolveExportedRole,
  resolveContractAt,
  resolveExportedContract,
  resolveSymbolAt,
  getRoleMembers,
  findRoleInit,
  getAutoConstructorInfo,
  getAutoConstructorParams,
  inferExpressionType,
  getCallContext,
};
