'use strict';

/**
 * Lustyx (.lx) v1.4.0 Static Call Signature & Argument Validator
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
  tr,
} = require('../languageData');
const { suggestClosest } = require('./text');

const getOwn = (obj, key) => (obj && Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined);
const {
  inferAstType,
  getRoleMembersFromMaps,
  resolveExportedFunction,
  resolveExportedRole,
  findRoleInit,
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

const BUILTIN_CALL_SPECS = {
  moan: varPosSpec('moan', 0, Infinity),
  whimper: varPosSpec('whimper', 0, Infinity),
  whisper: varPosSpec('whisper', 0, Infinity),
  swallow: fixedSpec('swallow', [p('prompt', true)]),
  refractory: fixedSpec('refractory', [p('ms')]),
  taste: fixedSpec('taste', [p('x')]),
  harem: fixedSpec('harem', [p('iterable', true)]),
  cuffs: fixedSpec('cuffs', []),
  partner: varPosSpec('partner', 1, Infinity, 'partner', { allowKw: true, allowAnyKw: true }),
  orgy: fixedSpec('orgy', [p('n_or_names', true)]),
  swear: fixedSpec('swear', [p('cond'), p('msg', true)]),
};

function makeCollectionCommonSpecs(owner) {
  return {
    collar: varPosSpec(`${owner}.collar`, 0, 1),
    uncollar: varPosSpec(`${owner}.uncollar`, 1, 1),
    is_collared: fixedSpec(`${owner}.is_collared`, []),
    depth: fixedSpec(`${owner}.depth`, []),
    mirror: fixedSpec(`${owner}.mirror`, []),
    cleanse: fixedSpec(`${owner}.cleanse`, []),
  };
}

function makeStringSpecs(owner) {
  return {
    scream: fixedSpec(`${owner}.scream`, []),
    purr: fixedSpec(`${owner}.purr`, []),
    undress: fixedSpec(`${owner}.undress`, [p('chars', true)]),
    tear: fixedSpec(`${owner}.tear`, [p('sep', true)]),
    swap: fixedSpec(`${owner}.swap`, [p('old'), p('new')]),
    holds: fixedSpec(`${owner}.holds`, [p('sub')]),
    leads_with: fixedSpec(`${owner}.leads_with`, [p('prefix')]),
    trails_with: fixedSpec(`${owner}.trails_with`, [p('suffix')]),
    peel: fixedSpec(`${owner}.peel`, [p('start', true), p('end', true)]),
    muffle: fixedSpec(`${owner}.muffle`, [p('mask', true)]),
    pant: fixedSpec(`${owner}.pant`, [p('n')]),
    depth: fixedSpec(`${owner}.depth`, []),
  };
}

const METHOD_CALL_SPECS = {
  List: {
    slide_in: varPosSpec('List.slide_in', 0, Infinity),
    slip_in: fixedSpec('List.slip_in', [p('idx'), p('item')]),
    pull_out: varPosSpec('List.pull_out', 0, 1),
    banish: fixedSpec('List.banish', [p('item')]),
    flip: fixedSpec('List.flip', []),
    tame: fixedSpec('List.tame', [p('key_fn', true), p('reverse', true)]),
    dress_up: fixedSpec('List.dress_up', [p('f')]),
    seduce: fixedSpec('List.seduce', [p('f')]),
    melt_into: fixedSpec('List.melt_into', [p('f'), p('initial')]),
    stroke: fixedSpec('List.stroke', [p('f')]),
    holds: fixedSpec('List.holds', [p('item')]),
    spot: fixedSpec('List.spot', [p('item')]),
    lace: fixedSpec('List.lace', [p('sep', true)]),
    peel: fixedSpec('List.peel', [p('start', true), p('end', true)]),
    hold_back: fixedSpec('List.hold_back', [p('count', true)]),
    ...makeCollectionCommonSpecs('List'),
  },
  Dict: {
    kinks: fixedSpec('Dict.kinks', []),
    desires: fixedSpec('Dict.desires', []),
    pairs: fixedSpec('Dict.pairs', []),
    holds: fixedSpec('Dict.holds', [p('k')]),
    peek: fixedSpec('Dict.peek', [p('k'), p('default', true)]),
    unfasten: fixedSpec('Dict.unfasten', [p('k')]),
    entangle: fixedSpec('Dict.entangle', [p('other')]),
    absorb: fixedSpec('Dict.absorb', [p('other')]),
    seduce: fixedSpec('Dict.seduce', [p('f')]),
    ...makeCollectionCommonSpecs('Dict'),
  },
  Harem: {
    claim: varPosSpec('Harem.claim', 1, Infinity),
    banish: fixedSpec('Harem.banish', [p('item')]),
    release: fixedSpec('Harem.release', [p('item')]),
    holds: fixedSpec('Harem.holds', [p('item')]),
    lineup: fixedSpec('Harem.lineup', []),
    seduce: fixedSpec('Harem.seduce', [p('f')]),
    dress_up: fixedSpec('Harem.dress_up', [p('f')]),
    stroke: fixedSpec('Harem.stroke', [p('f')]),
    entangle: fixedSpec('Harem.entangle', [p('other')]),
    overlap: fixedSpec('Harem.overlap', [p('other')]),
    exclude: fixedSpec('Harem.exclude', [p('other')]),
    clash: fixedSpec('Harem.clash', [p('other')]),
    bows_to: fixedSpec('Harem.bows_to', [p('other')]),
    dominates: fixedSpec('Harem.dominates', [p('other')]),
    ...makeCollectionCommonSpecs('Harem'),
  },
  String: makeStringSpecs('String'),
  Scar: {
    kind: nonCallableSpec('Scar.kind', "LustTypeError: 'Scar.kind' 속성은 호출할 수 없습니다.", "LustTypeError: Property 'Scar.kind' is not callable."),
    message: nonCallableSpec('Scar.message', "LustTypeError: 'Scar.message' 속성은 호출할 수 없습니다.", "LustTypeError: Property 'Scar.message' is not callable."),
    line: nonCallableSpec('Scar.line', "LustTypeError: 'Scar.line' 속성은 호출할 수 없습니다.", "LustTypeError: Property 'Scar.line' is not callable."),
    file: nonCallableSpec('Scar.file', "LustTypeError: 'Scar.file' 속성은 호출할 수 없습니다.", "LustTypeError: Property 'Scar.file' is not callable."),
    trace: nonCallableSpec('Scar.trace', "LustTypeError: 'Scar.trace' 속성은 호출할 수 없습니다.", "LustTypeError: Property 'Scar.trace' is not callable."),
    trace_text: nonCallableSpec('Scar.trace_text', "LustTypeError: 'Scar.trace_text' 속성은 호출할 수 없습니다.", "LustTypeError: Property 'Scar.trace_text' is not callable."),
    ...makeStringSpecs('Scar'),
  },
  Cuffs: {
    tie_up: fixedSpec('Cuffs.tie_up', [p('timeout', true)]),
    untie: fixedSpec('Cuffs.untie', []),
  },
  Partner: {
    name: nonCallableSpec('Partner.name', "LustTypeError: 'Partner.name' 속성은 호출할 수 없습니다.", "LustTypeError: Property 'Partner.name' is not callable."),
    status: nonCallableSpec('Partner.status', "LustTypeError: 'Partner.status' 속성은 호출할 수 없습니다.", "LustTypeError: Property 'Partner.status' is not callable."),
    is_active: fixedSpec('Partner.is_active', []),
    is_satisfied: fixedSpec('Partner.is_satisfied', []),
    is_ruined: fixedSpec('Partner.is_ruined', []),
    finish: fixedSpec('Partner.finish', [p('timeout', true)]),
  },
  Orgy: {
    partners: nonCallableSpec('Orgy.partners', "LustTypeError: 'Orgy.partners' 속성은 호출할 수 없습니다.", "LustTypeError: Property 'Orgy.partners' is not callable."),
    depth: fixedSpec('Orgy.depth', []),
    dispatch: varPosSpec('Orgy.dispatch', 1, Infinity, 'dispatch', { allowKw: true, allowAnyKw: true }),
    finish: fixedSpec('Orgy.finish', [p('timeout', true)]),
  },
};

const STDLIB_CALL_SPECS = {
  'std/pleasure': {
    PI: nonCallableSpec('pleasure.PI', "LustTypeError: 'pleasure.PI' 상수는 호출할 수 없습니다.", "LustTypeError: Constant 'pleasure.PI' is not callable."),
    E: nonCallableSpec('pleasure.E', "LustTypeError: 'pleasure.E' 상수는 호출할 수 없습니다.", "LustTypeError: Constant 'pleasure.E' is not callable."),
    GOLDEN_RATIO: nonCallableSpec('pleasure.GOLDEN_RATIO', "LustTypeError: 'pleasure.GOLDEN_RATIO' 상수는 호출할 수 없습니다.", "LustTypeError: Constant 'pleasure.GOLDEN_RATIO' is not callable."),
    bare: fixedSpec('pleasure.bare', [p('x')]),
    root: fixedSpec('pleasure.root', [p('x')]),
    escalate: fixedSpec('pleasure.escalate', [p('x'), p('y')]),
    floor_me: fixedSpec('pleasure.floor_me', [p('x')]),
    ceiling: fixedSpec('pleasure.ceiling', [p('x')]),
    smooth: fixedSpec('pleasure.smooth', [p('x'), p('digits', true, true)]),
    bottom: varPosSpec('pleasure.bottom', 1, Infinity),
    peak: varPosSpec('pleasure.peak', 1, Infinity),
    restrain: fixedSpec('pleasure.restrain', [p('v'), p('lo'), p('hi')]),
    wave: fixedSpec('pleasure.wave', [p('x')]),
    rhythm: fixedSpec('pleasure.rhythm', [p('x')]),
    whim: fixedSpec('pleasure.whim', []),
    roulette: fixedSpec('pleasure.roulette', [p('a'), p('b')]),
    pick: fixedSpec('pleasure.pick', [p('seq')]),
  },
  'std/afterglow': {
    pulse: fixedSpec('afterglow.pulse', []),
    pulse_ms: fixedSpec('afterglow.pulse_ms', []),
    stamp: fixedSpec('afterglow.stamp', []),
    is_after_hours: fixedSpec('afterglow.is_after_hours', []),
    lingered_ms: fixedSpec('afterglow.lingered_ms', [p('start_ms')]),
    moment: fixedSpec('afterglow.moment', []),
    world_moment: fixedSpec('afterglow.world_moment', []),
    dress_time: fixedSpec('afterglow.dress_time', [p('val'), p('fmt', true)]),
    read_time: fixedSpec('afterglow.read_time', [p('text'), p('fmt', true)]),
    drift: fixedSpec('afterglow.drift', [p('val'), p('delta')]),
    gap: fixedSpec('afterglow.gap', [p('a'), p('b')]),
    mark_date: fixedSpec('afterglow.mark_date', [
      p('year'), p('month'), p('day'), p('hour', true), p('minute', true), p('second', true),
    ]),
  },
  'std/pillowtalk': {
    murmur: fixedSpec('pillowtalk.murmur', [p('value'), p('indent', true), p('sort_keys', true)]),
    decipher: fixedSpec('pillowtalk.decipher', [p('text')]),
  },
  'std/smut': {
    devour: fixedSpec('smut.devour', [p('path')]),
    read_pages: fixedSpec('smut.read_pages', [p('path')]),
    skim: fixedSpec('smut.skim', [p('path'), p('fn'), p('limit', true)]),
    inscribe: fixedSpec('smut.inscribe', [p('path'), p('text')]),
    scribble: fixedSpec('smut.scribble', [p('path'), p('text')]),
    write_pages: fixedSpec('smut.write_pages', [p('path'), p('lines')]),
    exists: fixedSpec('smut.exists', [p('path')]),
    size: fixedSpec('smut.size', [p('path')]),
    burn: fixedSpec('smut.burn', [p('path')]),
  },
  'std/session': {
    safewords: fixedSpec('session.safewords', []),
    set_safewords: fixedSpec('session.set_safewords', [p('cfg')]),
    retreat: fixedSpec('session.retreat', [p('code', true)]),
    is_host: fixedSpec('session.is_host', []),
    args: fixedSpec('session.args', []),
    edition: fixedSpec('session.edition', []),
    platform: fixedSpec('session.platform', []),
    env: fixedSpec('session.env', [p('name'), p('default', true)]),
  },
};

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

  const autoParams = getAutoConstructorParams({ rolesByName }, roleName);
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
  };
}

function inferStrictAstType(node, ctx) {
  if (!node) return null;
  if (node.type === 'VarExpr') {
    if (node.name === 'self' || node.name === 'master') return inferAstType(node, ctx);
    if (typeof ctx.lookupVarExprSymbol === 'function') {
      const res = ctx.lookupVarExprSymbol(node.name);
      if (!res) return null;
      if (res.source === 'role-field') {
        if (!res.field.isConst) return null;
        return res.field.inferredType || null;
      }
      if (res.source === 'role-method') return 'Position';
      const sym = res.sym;
      if (!sym) return null;
      if (sym.modulePath !== undefined) return `module:${sym.modulePath}`;
      if (sym.kind === 'role') return `role-static:${sym.name}`;
      if (sym.kind === 'function') return 'Position';
      if (sym.kind === 'variable') {
        if (sym.typeUncertain) return null;
        if (!sym.isConst && sym.inferredType === 'Dry') return null;
        if (sym.externalRoleRef) return `ext-role:${sym.externalRoleRef.roleName}`;
        return sym.inferredType || null;
      }
      return null;
    }
    const v = ctx.resolveVar ? ctx.resolveVar(node.name, node.start) : null;
    if (v && !v.isRootScope && !v.isTopLevel) {
      if (v.typeUncertain) return null;
      if (!v.isConst && v.inferredType === 'Dry') return null;
      if (v.externalRoleRef) return `ext-role:${v.externalRoleRef.roleName}`;
      return v.inferredType || null;
    }
    if (ctx.importsByAlias && ctx.importsByAlias.has(node.name)) return `module:${ctx.importsByAlias.get(node.name).modulePath}`;
    if (ctx.rolesByName && ctx.rolesByName.has(node.name)) return `role-static:${node.name}`;
    if (ctx.functionsByName && ctx.functionsByName.has(node.name)) return 'Position';
    if (!v) return null;
    if (v.typeUncertain) return null;
    if (!v.isConst && v.inferredType === 'Dry') return null;
    if (v.externalRoleRef) return `ext-role:${v.externalRoleRef.roleName}`;
    return v.inferredType || null;
  }
  if (node.type === 'MemberExpr') {
    const rt = inferStrictAstType(node.obj, ctx);
    if (!rt) return null;
    if (rt.startsWith('module:')) {
      const modPath = rt.slice('module:'.length);
      const stdMod = getOwn(STDLIB, modPath);
      if (stdMod) {
        const m = stdMod.members.find((x) => x.label === node.attr);
        return m ? (m.isProperty ? m.returnType : 'Position') : null;
      }
      return null;
    }
    if (rt.startsWith('role:') || rt.startsWith('role-static:') || rt.startsWith('master:')) {
      const rn = rt.slice(rt.indexOf(':') + 1);
      const isSelfRef = node.obj.type === 'VarExpr' && node.obj.name === 'self';
      const mode = rt.startsWith('role-static:') ? 'static' : rt.startsWith('master:') ? 'master' : isSelfRef ? 'self' : 'external';
      const members = getRoleMembersFromMaps(ctx.rolesByName, rn, mode, ctx.currentRole);
      const f = members.fields.find((x) => x.name === node.attr);
      if (f) {
        if (!f.isConst) return null;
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
  if (node.type === 'TernaryExpr') {
    const tt = inferStrictAstType(node.trueExpr, ctx);
    const ft = inferStrictAstType(node.falseExpr, ctx);
    return tt && ft && tt === ft ? tt : null;
  }
  if (node.type === 'BinaryExpr' && (node.op === 'and' || node.op === 'or')) {
    const lt = inferStrictAstType(node.left, ctx);
    const rt = inferStrictAstType(node.right, ctx);
    return lt && rt && lt === rt ? lt : null;
  }
  if (node.type === 'CallExpr') {
    if (node.callee.type === 'VarExpr') {
      const name = node.callee.name;
      const shadowed = ctx.resolveVar ? ctx.resolveVar(name, node.start) : null;
      if (shadowed) return null;
      const builtin = getOwn(BUILTINS, name);
      if (builtin) return builtin.returnType || null;
      if (Object.prototype.hasOwnProperty.call(CAST_TYPES, name)) return name;
      if (ctx.rolesByName && ctx.rolesByName.has(name)) return `role:${name}`;
    }
    if (node.callee.type === 'MemberExpr') {
      const recvType = inferStrictAstType(node.callee.obj, ctx);
      if (recvType && recvType.startsWith('module:')) {
        const modPath = recvType.slice('module:'.length);
        const stdMod = getOwn(STDLIB, modPath);
        if (stdMod) {
          const m = stdMod.members.find((x) => x.label === node.callee.attr);
          return m ? m.returnType || null : null;
        }
      }
      const recvMethods = recvType ? getOwn(METHODS_BY_TYPE, recvType) : undefined;
      if (recvMethods) {
        const m = recvMethods.find((x) => x.label === node.callee.attr);
        return m ? m.returnType || null : null;
      }
    }
    return null;
  }
  return inferAstType(node, ctx);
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
      const sym = typeof lookupSymbol === 'function' ? lookupSymbol(expr.obj.name) : null;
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
        if (nonAuto && nonAuto.visibility !== 'exposed') {
          addLocalDiag(
            tok.start,
            tok.end,
            tr(
              `LustTypeError: role '${spec.label}' 자동 생성자는 exposed 가변(touch) 필드만 초기화할 수 있습니다 ('${kw.name}'는 ${nonAuto.visibility} 필드입니다).`,
              `LustTypeError: Auto-constructor for role '${spec.label}' can only initialize exposed mutable (touch) fields ('${kw.name}' is a ${nonAuto.visibility} field).`
            ),
            'unexpected-keyword-arg',
            'error'
          );
        } else if (nonAuto && nonAuto.isConst) {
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
  buildCastCallSpec,
  isRoleLineageComplete,
  buildRoleCallSpec,
  inferStrictAstType,
  resolveExprCallableSpec,
  validateCallExpr,
};
