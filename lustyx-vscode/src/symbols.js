'use strict';

/**
 * Lustyx (.lx) v1.4.1 Type Inference & Symbol Resolution Helpers (Pure JS)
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
    case 'CastExpr':
      return Object.prototype.hasOwnProperty.call(CAST_TYPES, node.targetType) ? node.targetType : null;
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

function getRoleMembersFromMaps(rolesByName, roleName, accessMode = 'external', callerRoleName = null) {
  const target = rolesByName.get(roleName);
  if (!target) return { fields: [], methods: [] };
  const lineage = [];
  let cur = target;
  const visited = new Set();
  while (cur && !visited.has(cur.name)) {
    visited.add(cur.name);
    lineage.push(cur);
    cur = cur.parentName ? rolesByName.get(cur.parentName) : null;
  }
  lineage.reverse();

  const effectiveCaller = accessMode === 'self' ? (callerRoleName || roleName) : callerRoleName;
  function callerIsSubOf(ancestorName) {
    if (!effectiveCaller) return false;
    let c = rolesByName.get(effectiveCaller);
    const seen = new Set();
    while (c && !seen.has(c.name)) {
      if (c.name === ancestorName) return true;
      seen.add(c.name);
      c = c.parentName ? rolesByName.get(c.parentName) : null;
    }
    return false;
  }

  const fieldMap = new Map();
  const methodMap = new Map();

  for (const cls of lineage) {
    const allowIntimate = accessMode === 'master' || accessMode === 'self' || callerIsSubOf(cls.name);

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


function findEnclosingRole(docInfo, offset) {
  for (const r of docInfo.roles) {
    if (offset >= r.start && offset <= r.end) return r;
  }
  return null;
}

function isVarActiveAt(v, offset) {
  if (v.isParam || v.isLoopVar || v.isTopLevel || v.isRootScope) {
    return offset >= v.scopeStart && offset <= v.scopeEnd;
  }
  const declEnd = typeof v.declEnd === 'number' ? v.declEnd : v.end;
  return (offset >= v.start && offset <= v.end) || (offset >= declEnd && offset <= v.scopeEnd);
}

function resolveVariableAt(docInfo, name, offset) {
  let best = null;
  let bestSpan = Infinity;
  for (let i = docInfo.variables.length - 1; i >= 0; i--) {
    const v = docInfo.variables[i];
    if (v.name === name && isVarActiveAt(v, offset)) {
      const span =
        typeof v.scopeEnd === 'number' && typeof v.scopeStart === 'number'
          ? v.scopeEnd - v.scopeStart
          : Infinity;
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

function resolveFunctionAt(docInfo, name, offset) {
  if (!docInfo || !Array.isArray(docInfo.functions)) return null;
  for (let i = docInfo.functions.length - 1; i >= 0; i--) {
    const f = docInfo.functions[i];
    if (f.name === name && !f.isTopLevel && offset >= f.scopeStart && offset <= f.scopeEnd) {
      return f;
    }
  }
  return docInfo.functions.find((f) => f.name === name && f.isTopLevel) || null;
}

function resolveExportedFunction(extInfo, name) {
  if (!extInfo || !Array.isArray(extInfo.functions)) return null;
  return extInfo.functions.find((f) => f.name === name && f.isTopLevel && !f.isLocked) || null;
}

function resolveRoleAt(docInfo, name, offset) {
  if (!docInfo || !Array.isArray(docInfo.roles)) return null;
  for (let i = docInfo.roles.length - 1; i >= 0; i--) {
    const r = docInfo.roles[i];
    if (r.name === name && !r.isTopLevel && offset >= r.scopeStart && offset <= r.scopeEnd) {
      return r;
    }
  }
  return docInfo.roles.find((r) => r.name === name && r.isTopLevel) || null;
}

function resolveExportedRole(extInfo, name) {
  if (!extInfo || !Array.isArray(extInfo.roles)) return null;
  return extInfo.roles.find((r) => r.name === name && r.isTopLevel && !r.isLocked) || null;
}

function resolveContractAt(docInfo, name, offset) {
  if (!docInfo || !Array.isArray(docInfo.contracts)) return null;
  for (let i = docInfo.contracts.length - 1; i >= 0; i--) {
    const c = docInfo.contracts[i];
    if (c.name === name && !c.isTopLevel && offset >= c.scopeStart && offset <= c.scopeEnd) {
      return c;
    }
  }
  return docInfo.contracts.find((c) => c.name === name && c.isTopLevel) || null;
}

function resolveExportedContract(extInfo, name) {
  if (!extInfo || !Array.isArray(extInfo.contracts)) return null;
  return extInfo.contracts.find((c) => c.name === name && c.isTopLevel && !c.isLocked) || null;
}

function getRoleMembers(docInfo, roleName, accessMode = 'external', callerRoleName = null) {
  return getRoleMembersFromMaps(docInfo.rolesByName, roleName, accessMode, callerRoleName);
}

function findRoleInit(docInfo, roleName) {
  const visited = new Set();
  let cur = docInfo.rolesByName.get(roleName);
  while (cur && !visited.has(cur.name)) {
    visited.add(cur.name);
    const m = cur.methods.find((x) => x.name === 'init' && (cur.name === roleName || x.visibility !== 'locked'));
    if (m) return m;
    cur = cur.parentName ? docInfo.rolesByName.get(cur.parentName) : null;
  }
  return null;
}

function getAutoConstructorParams(docInfo, roleName) {
  const target = docInfo.rolesByName.get(roleName);
  if (!target) return [];
  const lineage = [];
  const visited = new Set();
  let cur = target;
  while (cur && !visited.has(cur.name)) {
    visited.add(cur.name);
    lineage.push(cur);
    cur = cur.parentName ? docInfo.rolesByName.get(cur.parentName) : null;
  }
  lineage.reverse();

  const slots = [];
  for (const cls of lineage) {
    for (const f of cls.fields) {
      if (f.isStatic || f.visibility === 'locked') continue;
      const idx = slots.findIndex((s) => s.name === f.name);
      if (f.visibility !== 'exposed' || f.isConst) {
        if (idx !== -1) slots.splice(idx, 1);
      } else if (idx !== -1) {
        slots[idx] = f;
      } else {
        slots.push(f);
      }
    }
  }
  return slots;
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
    const v = resolveVariableAt(docInfo, s, offset);
    if (v && !v.isRootScope && !v.isTopLevel) {
      return v.typeUncertain ? null : (v.inferredType || null);
    }
    const imp = docInfo.imports.find((im) => im.alias === s);
    if (imp) return `module:${imp.modulePath}`;
    if (docInfo.rolesByName.has(s)) return `role-static:${s}`;
    if (v) return v.typeUncertain ? null : (v.inferredType || null);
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
  getRoleMembers,
  findRoleInit,
  getAutoConstructorParams,
  inferExpressionType,
  getCallContext,
};
