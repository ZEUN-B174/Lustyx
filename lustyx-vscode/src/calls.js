'use strict';

/**
 * Lustyx (.lx) v0.1.0 Static Call Signature & Argument Validator
 * Mirrors Python runtime validation in interpreter.py, oop.py, methods.py,
 * stdlib.py, containers.py, and concurrency.py.
 */

const {
  BUILTINS,
  CAST_TYPES,
  FITS_TYPES,
  ERROR_TYPES,
  METHODS_BY_TYPE,
  STDLIB,
  FORBIDDEN_METHODS,
  getOwn,
  tr,
} = require('../languageData');
const { suggestClosest } = require('./text');
const {
  inferAstType,
  inferStrictAstType,
  getRoleMembersFromMaps,
  resolveExportedFunction,
  resolveExportedRole,
  findRoleInit,
  getAutoConstructorInfo,
  getAutoConstructorParams,
} = require('./symbols');

function p(name, hasDefault = false, posOnly = false) {
  return { name, hasDefault: Boolean(hasDefault), posOnly: Boolean(posOnly) };
}

function fixedSpec(label, params, kind = 'builtin') {
  const normalized = params.map((spec) =>
    typeof spec === 'string' ? p(spec, false, false) : spec
  );
  let minPos = 0;
  for (const param of normalized) {
    if (!param.hasDefault) minPos++;
  }
  return {
    kind,
    label,
    params: normalized,
    minPos,
    maxPos: normalized.length,
    allowKw: true,
    allowAnyKw: false,
  };
}

function varPosSpec(label, minPos, maxPos = Infinity, kind = 'builtin', extra = {}) {
  return {
    kind,
    label,
    params: [],
    minPos,
    maxPos,
    allowKw: Boolean(extra.allowKw),
    allowAnyKw: Boolean(extra.allowAnyKw),
  };
}

function nonCallableSpec(label, msgKo, msgEn) {
  return {
    nonCallable: true,
    label,
    msgKo: msgKo || `LustTypeError: '${label}'은(는) 호출할 수 없는 대상입니다.`,
    msgEn: msgEn || `LustTypeError: '${label}' is not callable.`,
  };
}

const STDLIB_CONSTANTS = new Set(['std/pleasure:PI', 'std/pleasure:E', 'std/pleasure:GOLDEN_RATIO']);

function deriveCallSpecFromEntry(label, entry, isConstant = false) {
  if (entry.isProperty) {
    if (isConstant) {
      return nonCallableSpec(
        label,
        `LustTypeError: '${label}' 상수는 호출할 수 없습니다.`,
        `LustTypeError: Constant '${label}' is not callable.`
      );
    }
    return nonCallableSpec(
      label,
      `LustTypeError: '${label}' 속성은 호출할 수 없습니다.`,
      `LustTypeError: Property '${label}' is not callable.`
    );
  }
  const params = [];
  for (const paramEntry of entry.params || []) {
    const raw = (typeof paramEntry === 'string' ? paramEntry : paramEntry.label || '').trim();
    if (!raw || raw.startsWith('*')) continue;
    const eqIdx = raw.indexOf('=');
    if (eqIdx !== -1) {
      params.push(p(raw.slice(0, eqIdx).trim(), true));
    } else if (raw.endsWith('?')) {
      params.push(p(raw.slice(0, -1).trim(), true));
    } else {
      params.push(p(raw, false));
    }
  }
  return fixedSpec(label, params);
}

function makeCallSpecTable(entries, getLabel, overrides = {}, isConstFn = () => false) {
  const table = Object.create(null);
  for (const [name, entry] of Object.entries(entries)) {
    const label = getLabel(name);
    table[name] = Object.prototype.hasOwnProperty.call(overrides, name)
      ? overrides[name]
      : deriveCallSpecFromEntry(label, entry, isConstFn(name));
  }
  return table;
}

const BUILTIN_CALL_OVERRIDES = {
  moan: varPosSpec('moan', 0, Infinity),
  whimper: varPosSpec('whimper', 0, Infinity),
  whisper: varPosSpec('whisper', 0, Infinity),
  partner: varPosSpec('partner', 1, Infinity, 'partner', { allowKw: true, allowAnyKw: true }),
};

const BUILTIN_CALL_SPECS = makeCallSpecTable(BUILTINS, (name) => name, BUILTIN_CALL_OVERRIDES);

const METHOD_CALL_OVERRIDES = {
  List: {
    slide_in: varPosSpec('List.slide_in', 0, Infinity),
    pull_out: varPosSpec('List.pull_out', 0, 1),
    collar: varPosSpec('List.collar', 0, 1),
    uncollar: varPosSpec('List.uncollar', 1, 1),
  },
  Dict: {
    collar: varPosSpec('Dict.collar', 0, 1),
    uncollar: varPosSpec('Dict.uncollar', 1, 1),
  },
  Harem: {
    claim: varPosSpec('Harem.claim', 1, Infinity),
    collar: varPosSpec('Harem.collar', 0, 1),
    uncollar: varPosSpec('Harem.uncollar', 1, 1),
  },
  Orgy: {
    dispatch: varPosSpec('Orgy.dispatch', 1, Infinity, 'dispatch', { allowKw: true, allowAnyKw: true }),
  },
};

const METHOD_CALL_SPECS = Object.create(null);
for (const [owner, list] of Object.entries(METHODS_BY_TYPE)) {
  const byName = Object.create(null);
  for (const m of list) byName[m.label] = m;
  const ov = Object.prototype.hasOwnProperty.call(METHOD_CALL_OVERRIDES, owner) ? METHOD_CALL_OVERRIDES[owner] : {};
  METHOD_CALL_SPECS[owner] = makeCallSpecTable(byName, (name) => `${owner}.${name}`, ov);
}

const STDLIB_CALL_OVERRIDES = {
  'std/pleasure': {
    smooth: fixedSpec('pleasure.smooth', [p('x'), p('digits', true, true)]),
    bottom: varPosSpec('pleasure.bottom', 1, Infinity),
    peak: varPosSpec('pleasure.peak', 1, Infinity),
  },
};

const STDLIB_CALL_SPECS = Object.create(null);
for (const [modPath, mod] of Object.entries(STDLIB)) {
  const alias = mod.defaultAlias || modPath.split('/').pop();
  const byName = Object.create(null);
  for (const m of mod.members) byName[m.label] = m;
  const ov = Object.prototype.hasOwnProperty.call(STDLIB_CALL_OVERRIDES, modPath) ? STDLIB_CALL_OVERRIDES[modPath] : {};
  STDLIB_CALL_SPECS[modPath] = makeCallSpecTable(
    byName,
    (name) => `${alias}.${name}`,
    ov,
    (name) => STDLIB_CONSTANTS.has(`${modPath}:${name}`)
  );
}

const NON_CALLABLE_BUILTIN_TYPES = new Set([
  'Dry', 'Bool', 'Number', 'String', 'List', 'Dict', 'Harem',
  'Scar', 'Module', 'Cuffs', 'Partner', 'Orgy', 'Contract', 'Type', 'ErrorType',
]);

const TYPES_WITHOUT_METHODS = new Set([
  'Number', 'Bool', 'Dry', 'Position', 'Contract', 'Type', 'ErrorType',
]);

function buildUserCallSpec(label, paramSpecs) {
  const params = (paramSpecs || []).map((spec) =>
    typeof spec === 'string' ? p(spec, false, false) : p(spec.name, spec.hasDefault, spec.posOnly)
  );
  return fixedSpec(label, params, 'user');
}

function buildCastCallSpec(typeName) {
  return {
    kind: 'cast',
    label: typeName,
    params: [],
    minPos: 0,
    maxPos: 1,
    allowKw: false,
    allowAnyKw: false,
  };
}

function isDefinitelyNonCallableType(typeName, isConst) {
  if (!typeName) return false;
  if (typeName === 'Dry') return Boolean(isConst);
  return (
    NON_CALLABLE_BUILTIN_TYPES.has(typeName) ||
    typeName.startsWith('module:') ||
    typeName.startsWith('master:')
  );
}

function isRoleLineageComplete(rolesByName, roleName) {
  if (!rolesByName || !roleName) return false;
  const visited = new Set();
  let cur = rolesByName.get(roleName);
  if (!cur) return false;
  while (cur) {
    if (visited.has(cur.name)) return true;
    visited.add(cur.name);
    if (!cur.parentName) return true;
    const next = rolesByName.get(cur.parentName);
    if (!next) return false;
    cur = next;
  }
  return true;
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

function getRoleLineage(rolesByName, roleName) {
  const lineage = [];
  const visited = new Set();
  let cur = rolesByName ? rolesByName.get(roleName) : null;
  while (cur && !visited.has(cur.name)) {
    visited.add(cur.name);
    lineage.push(cur);
    cur = cur.parentName ? rolesByName.get(cur.parentName) : null;
  }
  lineage.reverse();
  return lineage;
}

function findHiddenRoleMember(rolesByName, roleName, memberName, accessMode, callerRoleName) {
  const lineage = getRoleLineage(rolesByName, roleName).reverse();
  for (const cls of lineage) {
    const checkList = accessMode === 'static'
      ? [...cls.fields.filter((f) => f.isStatic), ...cls.methods.filter((m) => m.isStatic)]
      : accessMode === 'master'
        ? cls.methods.filter((m) => !m.isStatic)
        : [...cls.fields, ...cls.methods];
    for (const mem of checkList) {
      if (mem.name !== memberName) continue;
      if (mem.visibility === 'locked' && cls.name !== callerRoleName) {
        return {
          owner: cls.name,
          visibility: 'locked',
          msgKo: accessMode === 'master'
            ? `BoundaryViolationError: 상위 dom의 잠겨 있는(locked) 멤버 '${cls.name}.${memberName}'에는 master로도 접근할 수 없습니다.`
            : `BoundaryViolationError: 잠겨 있는(locked) 멤버 '${cls.name}.${memberName}'에 외부에서 무단 접근했습니다.`,
          msgEn: accessMode === 'master'
            ? `BoundaryViolationError: Cannot access parent dom's locked member '${cls.name}.${memberName}' even via master.`
            : `BoundaryViolationError: Unauthorized external access to locked member '${cls.name}.${memberName}'.`,
        };
      }
      if (mem.visibility === 'intimate' && !isRoleSubOf(rolesByName, callerRoleName, cls.name)) {
        return {
          owner: cls.name,
          visibility: 'intimate',
          msgKo: `BoundaryViolationError: 친밀한(intimate) 멤버 '${cls.name}.${memberName}'는 상속 관계 내부에서만 접근할 수 있습니다.`,
          msgEn: `BoundaryViolationError: Intimate member '${cls.name}.${memberName}' can only be accessed within the inheritance hierarchy.`,
        };
      }
    }
  }
  return null;
}

function buildRoleCallSpec(rolesByName, roleName, callerRoleName) {
  if (!rolesByName || !rolesByName.has(roleName)) return null;
  const initM = findRoleInit({ rolesByName }, roleName);
  if (initM) {
    if (initM.visibility === 'locked' && callerRoleName !== initM.declaredIn) {
      return {
        boundaryError: {
          msgKo: `BoundaryViolationError: 잠겨 있는(locked) 생성자 '${initM.declaredIn}.init'에 외부에서 무단 접근했습니다.`,
          msgEn: `BoundaryViolationError: Unauthorized external access to locked constructor '${initM.declaredIn}.init'.`,
        },
      };
    }
    if (initM.visibility === 'intimate' && !isRoleSubOf(rolesByName, callerRoleName, initM.declaredIn)) {
      return {
        boundaryError: {
          msgKo: `BoundaryViolationError: 친밀한(intimate) 생성자 '${initM.declaredIn}.init'는 상속 관계 내부에서만 접근할 수 있습니다.`,
          msgEn: `BoundaryViolationError: Intimate constructor '${initM.declaredIn}.init' can only be accessed within the inheritance hierarchy.`,
        },
      };
    }
    const specs = initM.paramSpecs || (initM.params || []).map((name) => p(name, false));
    return buildUserCallSpec(`${roleName}.init`, specs);
  }
  if (!isRoleLineageComplete(rolesByName, roleName)) return null;

  const { params: autoParams, ambiguousNames } = getAutoConstructorInfo({ rolesByName }, roleName);
  const autoNames = new Set(autoParams.map((f) => f.name));
  const nonAutoFields = new Map();
  for (const cls of getRoleLineage(rolesByName, roleName)) {
    for (const f of cls.fields) {
      if (f.isStatic) continue;
      if (!autoNames.has(f.name)) {
        nonAutoFields.set(f.name, {
          isConst: Boolean(f.isConst),
          visibility: f.visibility,
          declaredIn: cls.name,
        });
      }
    }
  }
  return {
    kind: 'auto-ctor',
    label: roleName,
    params: autoParams.map((f) => p(f.name, true)),
    minPos: 0,
    maxPos: autoParams.length,
    allowKw: true,
    allowAnyKw: false,
    nonAutoFields,
    ambiguousFields: ambiguousNames,
  };
}

function resolveExprCallableSpec(expr, ctx, lookupSymbol, getImplicitRoleMembers) {
  if (!expr || typeof expr !== 'object') return null;

  if (expr.type === 'OneNightExpr') {
    const paramSpecs = (expr.params || []).map((param) => p(param.name, Boolean(param.defaultExpr)));
    return buildUserCallSpec('<lambda>', paramSpecs);
  }

  if (
    expr.type === 'LiteralExpr' ||
    expr.type === 'MoanStringExpr' ||
    expr.type === 'ListExpr' ||
    expr.type === 'DictExpr' ||
    expr.type === 'RangeExpr' ||
    expr.type === 'FitsExpr'
  ) {
    const t = inferAstType(expr, ctx) || expr.type;
    return nonCallableSpec(
      t,
      `LustTypeError: '${t}' 값은 호출할 수 없습니다.`,
      `LustTypeError: Value of type '${t}' is not callable.`
    );
  }

  if (expr.type === 'VarExpr') {
    const name = expr.name;
    if (name === 'self' || name === 'master') {
      if (ctx.roleContext === 'instance') {
        return nonCallableSpec(
          name,
          `LustTypeError: '${name}'은(는) 호출할 수 없습니다.`,
          `LustTypeError: '${name}' is not callable.`
        );
      }
      return null;
    }

    if (ctx && typeof ctx.lookupVarExprSymbol === 'function') {
      const scoped = ctx.lookupVarExprSymbol(name);
      if (scoped) {
        if (scoped.source === 'role-method') {
          const m = scoped.method;
          return buildUserCallSpec(`${m.declaredIn}.${m.name}`, m.paramSpecs || (m.params || []).map((n) => p(n, false)));
        }
        if (scoped.source === 'role-field') {
          const f = scoped.field;
          if (f.callableSig) return f.callableSig;
          if (f.isConst && isDefinitelyNonCallableType(f.inferredType, true)) {
            return nonCallableSpec(
              f.name,
              `LustTypeError: '${f.name}' (${f.inferredType})은(는) 호출할 수 없습니다.`,
              `LustTypeError: '${f.name}' (${f.inferredType}) is not callable.`
            );
          }
          return null;
        }
      }
    }

    const sym = typeof lookupSymbol === 'function' ? lookupSymbol(name) : null;
    if (sym) {
      if (sym.kind === 'function') {
        return buildUserCallSpec(sym.name, sym.paramSpecs || (sym.params || []).map((n) => p(n, false)));
      }
      if (sym.kind === 'role') {
        return buildRoleCallSpec(ctx.rolesByName, sym.name, ctx.currentRole);
      }
      if (sym.kind === 'contract') {
        return nonCallableSpec(
          sym.name,
          `LustTypeError: contract '${sym.name}'은(는) 직접 호출할 수 없습니다.`,
          `LustTypeError: Contract '${sym.name}' is not directly callable.`
        );
      }
      if (sym.modulePath !== undefined) {
        return nonCallableSpec(
          sym.alias || sym.modulePath,
          `LustTypeError: 모듈 '${sym.alias || sym.modulePath}'은(는) 호출할 수 없습니다.`,
          `LustTypeError: Module '${sym.alias || sym.modulePath}' is not callable.`
        );
      }
      if (sym.kind === 'variable') {
        if (sym.callableSig) return sym.callableSig;
        if (sym.externalRole) {
          return buildRoleCallSpec(sym.externalRole.extInfo.rolesByName, sym.externalRole.roleName, null);
        }
        if (!sym.typeUncertain && isDefinitelyNonCallableType(sym.inferredType, sym.isConst)) {
          return nonCallableSpec(
            sym.name,
            `LustTypeError: '${sym.name}' (${sym.inferredType})은(는) 호출할 수 없습니다.`,
            `LustTypeError: '${sym.name}' (${sym.inferredType}) is not callable.`
          );
        }
        return null;
      }
    }

    const implicitMembers = typeof getImplicitRoleMembers === 'function' ? getImplicitRoleMembers() : null;
    if (implicitMembers) {
      const m = implicitMembers.methods.find((x) => x.name === name);
      if (m) {
        return buildUserCallSpec(`${m.declaredIn}.${m.name}`, m.paramSpecs || (m.params || []).map((n) => p(n, false)));
      }
      const f = implicitMembers.fields.find((x) => x.name === name);
      if (f) {
        if (f.callableSig) return f.callableSig;
        if (f.isConst && isDefinitelyNonCallableType(f.inferredType, true)) {
          return nonCallableSpec(
            f.name,
            `LustTypeError: '${f.name}' (${f.inferredType})은(는) 호출할 수 없습니다.`,
            `LustTypeError: '${f.name}' (${f.inferredType}) is not callable.`
          );
        }
        return null;
      }
    }

    if (Object.prototype.hasOwnProperty.call(BUILTIN_CALL_SPECS, name)) {
      return BUILTIN_CALL_SPECS[name];
    }
    if (Object.prototype.hasOwnProperty.call(CAST_TYPES, name)) {
      return buildCastCallSpec(name);
    }
    if (Object.prototype.hasOwnProperty.call(FITS_TYPES, name)) {
      return nonCallableSpec(
        name,
        `LustTypeError: 타입 '${name}'은(는) 직접 호출할 수 없습니다 (String, Number, Bool, List, Harem만 호출 가능).`,
        `LustTypeError: Type '${name}' is not directly callable (only String, Number, Bool, List, and Harem are callable).`
      );
    }
    if (Object.prototype.hasOwnProperty.call(ERROR_TYPES, name) && ERROR_TYPES[name].catchable) {
      return nonCallableSpec(
        name,
        `LustTypeError: 예외 타입 '${name}'은(는) 직접 호출할 수 없습니다.`,
        `LustTypeError: ErrorType '${name}' is not directly callable.`
      );
    }
    return null;
  }

  if (expr.type === 'MemberExpr') {
    if (expr.obj.type === 'VarExpr' && expr.obj.name === 'console' && expr.attr === 'log') {
      return null;
    }

    const strictObjType = inferStrictAstType(expr.obj, ctx);
    if (
      strictObjType &&
      (Object.prototype.hasOwnProperty.call(METHODS_BY_TYPE, strictObjType) ||
        strictObjType === 'Number' ||
        strictObjType === 'Bool' ||
        strictObjType === 'Dry') &&
      Object.prototype.hasOwnProperty.call(FORBIDDEN_METHODS, expr.attr)
    ) {
      return null;
    }

    // External role instance returned from mod.Role(...)
    if (expr.obj.type === 'VarExpr') {
      let sym = null;
      if (typeof ctx.lookupVarExprSymbol === 'function') {
        const res = ctx.lookupVarExprSymbol(expr.obj.name);
        sym = res && res.source === 'symbol' ? res.sym : null;
      } else if (typeof lookupSymbol === 'function') {
        sym = lookupSymbol(expr.obj.name);
      }
      if (sym && sym.kind === 'variable' && sym.externalRoleRef && !sym.typeUncertain) {
        const { extInfo, roleName } = sym.externalRoleRef;
        const members = getRoleMembersFromMaps(extInfo.rolesByName, roleName, 'external', null);
        const f = members.fields.find((x) => x.name === expr.attr);
        if (f) {
          if (f.callableSig) return f.callableSig;
          if (f.isConst && isDefinitelyNonCallableType(f.inferredType, true)) {
            return nonCallableSpec(
              `${roleName}.${f.name}`,
              `LustTypeError: '${roleName}.${f.name}' (${f.inferredType})은(는) 호출할 수 없습니다.`,
              `LustTypeError: '${roleName}.${f.name}' (${f.inferredType}) is not callable.`
            );
          }
          return null;
        }
        const m = members.methods.find((x) => x.name === expr.attr);
        if (m) {
          return buildUserCallSpec(`${m.declaredIn}.${m.name}`, m.paramSpecs || (m.params || []).map((n) => p(n, false)));
        }
        if (isRoleLineageComplete(extInfo.rolesByName, roleName)) {
          const hidden = findHiddenRoleMember(extInfo.rolesByName, roleName, expr.attr, 'external', null);
          if (hidden) return { boundaryError: { msgKo: hidden.msgKo, msgEn: hidden.msgEn, attrTok: expr.attrTok } };
          return {
            unknownMethod: {
              ownerLabel: roleName,
              candidates: members.methods.map((x) => x.name),
              attrTok: expr.attrTok,
            },
          };
        }
        return null;
      }
    }

    if (!strictObjType) return null;

    if (strictObjType.startsWith('module:')) {
      const modPath = strictObjType.slice('module:'.length);
      if (getOwn(STDLIB, modPath)) {
        const specMap = getOwn(STDLIB_CALL_SPECS, modPath);
        if (specMap && Object.prototype.hasOwnProperty.call(specMap, expr.attr)) {
          return specMap[expr.attr];
        }
        // MemberExpr already emits unknown-module-member for stdlib modules
        return null;
      }
      if (ctx.getExternalModule) {
        const extInfo = ctx.getExternalModule(modPath);
        if (extInfo) {
          const extFn = resolveExportedFunction(extInfo, expr.attr);
          if (extFn) {
            return buildUserCallSpec(
              `${modPath}.${extFn.name}`,
              extFn.paramSpecs || (extFn.params || []).map((n) => p(n, false))
            );
          }
          const extRole = resolveExportedRole(extInfo, expr.attr);
          if (extRole) {
            return buildRoleCallSpec(extInfo.rolesByName, extRole.name, null);
          }
        }
      }
      return null;
    }

    if (
      strictObjType.startsWith('role:') ||
      strictObjType.startsWith('role-static:') ||
      strictObjType.startsWith('master:')
    ) {
      const rn = strictObjType.slice(strictObjType.indexOf(':') + 1);
      const isSelfRef = expr.obj.type === 'VarExpr' && expr.obj.name === 'self';
      const mode = strictObjType.startsWith('role-static:')
        ? 'static'
        : strictObjType.startsWith('master:')
          ? 'master'
          : isSelfRef
            ? 'self'
            : 'external';
      const members = getRoleMembersFromMaps(ctx.rolesByName, rn, mode, ctx.currentRole);
      if (mode !== 'master') {
        const f = members.fields.find((x) => x.name === expr.attr);
        if (f) {
          if (f.callableSig) return f.callableSig;
          if (f.isConst && isDefinitelyNonCallableType(f.inferredType, true)) {
            return nonCallableSpec(
              `${rn}.${f.name}`,
              `LustTypeError: '${rn}.${f.name}' (${f.inferredType})은(는) 호출할 수 없습니다.`,
              `LustTypeError: '${rn}.${f.name}' (${f.inferredType}) is not callable.`
            );
          }
          return null;
        }
      }
      const m = members.methods.find((x) => x.name === expr.attr);
      if (m) {
        return buildUserCallSpec(
          `${m.declaredIn}.${m.name}`,
          m.paramSpecs || (m.params || []).map((n) => p(n, false))
        );
      }
      if (isRoleLineageComplete(ctx.rolesByName, rn)) {
        const hidden = findHiddenRoleMember(ctx.rolesByName, rn, expr.attr, mode, ctx.currentRole);
        if (hidden) {
          return { boundaryError: { msgKo: hidden.msgKo, msgEn: hidden.msgEn, attrTok: expr.attrTok } };
        }
        return {
          unknownMethod: {
            ownerLabel: mode === 'static' ? `role ${rn} (freeuse)` : rn,
            candidates: members.methods.map((x) => x.name),
            attrTok: expr.attrTok,
          },
        };
      }
      return null;
    }

    if (Object.prototype.hasOwnProperty.call(METHOD_CALL_SPECS, strictObjType)) {
      const specMap = METHOD_CALL_SPECS[strictObjType];
      if (Object.prototype.hasOwnProperty.call(specMap, expr.attr)) {
        return specMap[expr.attr];
      }
      return {
        unknownMethod: {
          ownerLabel: strictObjType,
          candidates: Object.keys(specMap),
          attrTok: expr.attrTok,
        },
      };
    }

    if (TYPES_WITHOUT_METHODS.has(strictObjType)) {
      return {
        unknownMethod: {
          ownerLabel: strictObjType,
          candidates: [],
          attrTok: expr.attrTok,
        },
      };
    }
  }

  return null;
}

function validateCallExpr(expr, ctx, lookupSymbol, getImplicitRoleMembers, addLocalDiag) {
  const posArgs = [];
  const kwArgs = [];
  const seenKwNames = new Set();

  for (const arg of expr.args || []) {
    if (arg && arg.type === 'KeywordArg') {
      if (seenKwNames.has(arg.name)) {
        const tok = arg.nameTok || arg;
        addLocalDiag(
          tok.start,
          tok.end,
          tr(
            `LustTypeError: 키워드 인자 '${arg.name}'가 중복 전달되었습니다.`,
            `LustTypeError: Duplicate keyword argument: '${arg.name}'.`
          ),
          'duplicate-keyword-arg',
          'error'
        );
      } else {
        seenKwNames.add(arg.name);
      }
      kwArgs.push(arg);
    } else {
      posArgs.push(arg);
    }
  }

  const spec = resolveExprCallableSpec(expr.callee, ctx, lookupSymbol, getImplicitRoleMembers);
  if (!spec) return;

  if (spec.boundaryError) {
    const target = spec.boundaryError.attrTok || expr.callee;
    addLocalDiag(
      target.start,
      target.end,
      tr(spec.boundaryError.msgKo, spec.boundaryError.msgEn),
      'boundary-violation',
      'error'
    );
    return;
  }

  if (spec.unknownMethod) {
    const { ownerLabel, candidates, attrTok } = spec.unknownMethod;
    const suggestion = candidates.length > 0 ? suggestClosest(attrTok.value, candidates) : null;
    const qf = suggestion
      ? {
          title: tr(`'.${suggestion}'(으)로 수정`, `Change to '.${suggestion}'`),
          replaceStart: attrTok.start,
          replaceEnd: attrTok.end,
          replaceText: suggestion,
        }
      : null;
    addLocalDiag(
      attrTok.start,
      attrTok.end,
      tr(
        `LustRuntimeError: ${ownerLabel}에 메서드 '${attrTok.value}'가 없습니다.${suggestion ? ` ('${suggestion}'을(를) 의도하셨나요?)` : ''}`,
        `LustRuntimeError: ${ownerLabel} has no method '${attrTok.value}'.${suggestion ? ` (Did you mean '${suggestion}'?)` : ''}`
      ),
      'unknown-method',
      'error',
      qf
    );
    return;
  }

  if (spec.nonCallable) {
    addLocalDiag(
      expr.callee.start,
      expr.callee.end,
      tr(spec.msgKo, spec.msgEn),
      'not-callable',
      'error'
    );
    return;
  }

  if (spec.kind === 'partner') {
    if (posArgs.length === 0) {
      addLocalDiag(
        expr.start,
        expr.end,
        tr(
          "LustTypeError: partner()에는 실행할 함수(pose, 화살표 함수 또는 role 메서드)가 필요합니다.",
          'LustTypeError: partner() requires a callable function (pose, arrow function, or role method).'
        ),
        'missing-argument',
        'error'
      );
    } else if (posArgs.length === 1 && inferStrictAstType(posArgs[0], ctx) === 'String') {
      addLocalDiag(
        expr.start,
        expr.end,
        tr(
          'LustTypeError: partner(name, fn, *args)에는 이름 뒤에 실행할 함수를 넘겨야 합니다.',
          'LustTypeError: partner(name, fn, *args) requires a callable function after the name.'
        ),
        'missing-argument',
        'error'
      );
    }
    return;
  }

  if (spec.kind === 'dispatch') {
    if (posArgs.length === 0) {
      addLocalDiag(
        expr.start,
        expr.end,
        tr(
          'LustTypeError: Orgy.dispatch() 호출 시 필수 매개변수 \'fn\'이(가) 누락되었습니다.',
          "LustTypeError: 'Orgy.dispatch()' missing required parameter 'fn'."
        ),
        'missing-argument',
        'error'
      );
    }
    return;
  }

  if (spec.kind === 'cast') {
    for (const kw of kwArgs) {
      const tok = kw.nameTok || kw;
      addLocalDiag(
        tok.start,
        tok.end,
        tr(
          `LustTypeError: '${spec.label}()'은(는) 키워드 인자를 받을 수 없습니다.`,
          `LustTypeError: '${spec.label}()' does not accept keyword arguments.`
        ),
        'unexpected-keyword-arg',
        'error'
      );
    }
    if (posArgs.length > 1) {
      const extraStart = posArgs[1].start;
      const extraEnd = posArgs[posArgs.length - 1].end;
      addLocalDiag(
        extraStart,
        extraEnd,
        tr(
          `LustTypeError: '${spec.label}()'은(는) 최대 1개의 위치 인자만 받습니다 (전달: ${posArgs.length}개).`,
          `LustTypeError: '${spec.label}()' accepts at most 1 positional argument (got ${posArgs.length}).`
        ),
        'too-many-arguments',
        'error'
      );
    }
    return;
  }

  if (spec.kind === 'auto-ctor') {
    if (Array.isArray(spec.ambiguousFields) && spec.ambiguousFields.length > 0) {
      if (posArgs.length > 0 || kwArgs.length > 0) {
        const namesStr = spec.ambiguousFields.map((n) => `'${n}'`).join(', ');
        const firstArg = posArgs[0] || kwArgs[0];
        const lastArg = (expr.args && expr.args[expr.args.length - 1]) || firstArg;
        addLocalDiag(
          firstArg.start,
          lastArg.end,
          tr(
            `LustTypeError: role '${spec.label}'에 동명의 격리된(locked) 가변 필드(${namesStr})가 중복되어 자동 생성자에 인자를 전달할 수 없습니다. 'pose init(...)' 생성자를 직접 정의하세요.`,
            `LustTypeError: Role '${spec.label}' has duplicate isolated (locked) mutable field names (${namesStr}), so arguments cannot be passed to the auto-constructor. Define an explicit 'pose init(...)' constructor.`
          ),
          'ambiguous-auto-ctor',
          'error'
        );
      }
      return;
    }
    if (posArgs.length > spec.params.length) {
      const extraStart = posArgs[spec.params.length].start;
      const extraEnd = posArgs[posArgs.length - 1].end;
      const unit = spec.params.length === 1 ? 'argument' : 'arguments';
      addLocalDiag(
        extraStart,
        extraEnd,
        tr(
          `LustTypeError: role '${spec.label}' 자동 생성자는 최대 ${spec.params.length}개의 인자만 받을 수 있습니다 (전달: ${posArgs.length}개).`,
          `LustTypeError: Auto-constructor for role '${spec.label}' accepts at most ${spec.params.length} ${unit} (got ${posArgs.length}).`
        ),
        'too-many-arguments',
        'error'
      );
    }
    const autoNames = spec.params.map((x) => x.name);
    const autoSet = new Set(autoNames);
    const boundByPos = new Set(autoNames.slice(0, posArgs.length));
    for (const kw of kwArgs) {
      const tok = kw.nameTok || kw;
      if (boundByPos.has(kw.name)) {
        addLocalDiag(
          tok.start,
          tok.end,
          tr(
            `LustTypeError: role '${spec.label}' 자동 생성자의 필드 '${kw.name}'에 위치 인자와 키워드 인자가 동시에 전달되었습니다.`,
            `LustTypeError: Auto-constructor for role '${spec.label}' got multiple values for field '${kw.name}'.`
          ),
          'duplicate-argument',
          'error'
        );
      } else if (!autoSet.has(kw.name)) {
        const nonAuto = spec.nonAutoFields && spec.nonAutoFields.get(kw.name);
        if (nonAuto && nonAuto.isConst) {
          addLocalDiag(
            tok.start,
            tok.end,
            tr(
              `ChastityViolationError: 잠겨 있는 상수 필드 '${spec.label}.${kw.name}'는 자동 생성자 키워드 인자로 덮어쓸 수 없습니다.`,
              `ChastityViolationError: Chastity constant field '${spec.label}.${kw.name}' cannot be overwritten via auto-constructor keyword argument.`
            ),
            'chastity-violation',
            'error'
          );
        } else {
          const suggestion = suggestClosest(kw.name, autoNames);
          const qf = suggestion
            ? {
                title: tr(`'${suggestion}'(으)로 수정`, `Change to '${suggestion}'`),
                replaceStart: tok.start,
                replaceEnd: tok.end,
                replaceText: suggestion,
              }
            : null;
          addLocalDiag(
            tok.start,
            tok.end,
            tr(
              `LustTypeError: role '${spec.label}' 자동 생성자에 알 수 없는 필드 키워드 인자 '${kw.name}'가 전달되었습니다.${suggestion ? ` ('${suggestion}'을(를) 의도하셨나요?)` : ''}`,
              `LustTypeError: Auto-constructor for role '${spec.label}' got an unknown field keyword argument '${kw.name}'.${suggestion ? ` (Did you mean '${suggestion}'?)` : ''}`
            ),
            'unexpected-keyword-arg',
            'error',
            qf
          );
        }
      }
    }
    return;
  }

  // kind === 'user' || kind === 'builtin'
  const callLabel = spec.kind === 'builtin' ? `${spec.label}()` : spec.label;
  if (Number.isFinite(spec.maxPos) && posArgs.length > spec.maxPos) {
    const extraStart = posArgs[spec.maxPos].start;
    const extraEnd = posArgs[posArgs.length - 1].end;
    const unit = spec.maxPos === 1 ? 'argument' : 'arguments';
    addLocalDiag(
      extraStart,
      extraEnd,
      tr(
        `LustTypeError: '${callLabel}'은(는) 최대 ${spec.maxPos}개의 위치 인자만 받습니다 (전달: ${posArgs.length}개).`,
        `LustTypeError: '${callLabel}' accepts at most ${spec.maxPos} positional ${unit} (got ${posArgs.length}).`
      ),
      'too-many-arguments',
      'error'
    );
  }

  const kwAllowedNames = new Set(spec.params.filter((x) => !x.posOnly).map((x) => x.name));
  const boundByPos = new Set(spec.params.slice(0, posArgs.length).map((x) => x.name));
  const validKwProvided = new Set();

  for (const kw of kwArgs) {
    const tok = kw.nameTok || kw;
    if (!spec.allowAnyKw && (!spec.allowKw || !kwAllowedNames.has(kw.name))) {
      const suggestion = spec.allowKw ? suggestClosest(kw.name, Array.from(kwAllowedNames)) : null;
      const qf = suggestion
        ? {
            title: tr(`'${suggestion}'(으)로 수정`, `Change to '${suggestion}'`),
            replaceStart: tok.start,
            replaceEnd: tok.end,
            replaceText: suggestion,
          }
        : null;
      addLocalDiag(
        tok.start,
        tok.end,
        tr(
          `LustTypeError: '${callLabel}'은(는) 알 수 없는 키워드 인자 '${kw.name}'를 받을 수 없습니다.${suggestion ? ` ('${suggestion}'을(를) 의도하셨나요?)` : ''}`,
          `LustTypeError: '${callLabel}' got an unexpected keyword argument '${kw.name}'.${suggestion ? ` (Did you mean '${suggestion}'?)` : ''}`
        ),
        'unexpected-keyword-arg',
        'error',
        qf
      );
    } else if (boundByPos.has(kw.name)) {
      addLocalDiag(
        tok.start,
        tok.end,
        tr(
          `LustTypeError: '${callLabel}'의 매개변수 '${kw.name}'에 위치 인자와 키워드 인자가 동시에 전달되었습니다.`,
          `LustTypeError: '${callLabel}' got multiple values for parameter '${kw.name}'.`
        ),
        'duplicate-argument',
        'error'
      );
    } else {
      validKwProvided.add(kw.name);
    }
  }

  if (spec.params.length > 0) {
    const missing = spec.params
      .filter((param) => !param.hasDefault && !boundByPos.has(param.name) && !validKwProvided.has(param.name))
      .map((param) => `'${param.name}'`);
    if (missing.length > 0) {
      addLocalDiag(
        expr.start,
        expr.end,
        tr(
          `LustTypeError: '${callLabel}' 호출 시 필수 매개변수 ${missing.join(', ')}이(가) 누락되었습니다.`,
          `LustTypeError: '${callLabel}' missing required ${missing.length === 1 ? 'parameter' : 'parameters'}: ${missing.join(', ')}.`
        ),
        'missing-argument',
        'error'
      );
    }
  } else if (spec.minPos > 0 && posArgs.length < spec.minPos) {
    const unit = spec.minPos === 1 ? 'argument' : 'arguments';
    addLocalDiag(
      expr.start,
      expr.end,
      tr(
        `LustTypeError: '${callLabel}'에는 최소 ${spec.minPos}개의 인자가 필요합니다 (전달: ${posArgs.length}개).`,
        `LustTypeError: '${callLabel}' requires at least ${spec.minPos} ${unit} (got ${posArgs.length}).`
      ),
      'missing-argument',
      'error'
    );
  }
}

module.exports = {
  BUILTIN_CALL_SPECS,
  METHOD_CALL_SPECS,
  STDLIB_CALL_SPECS,
  buildUserCallSpec,
  inferStrictAstType,
  resolveExprCallableSpec,
  validateCallExpr,
};
