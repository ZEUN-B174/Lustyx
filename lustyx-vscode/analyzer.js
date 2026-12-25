'use strict';

/**
 * Lustyx (.lx) v1.3.1 Static Analyzer, Type Inferencer & Quick Fix Provider
 */

const {
  KEYWORDS,
  CAST_TYPES,
  FITS_TYPES,
  ERROR_TYPES,
  BUILTINS,
  METHODS_BY_TYPE,
  STDLIB,
  FORBIDDEN_METHODS,
  FORBIDDEN_BUILTINS,
  tr,
} = require('./languageData');
const { parseLustyx, parseExpression } = require('./parser');

const RESERVED_GLOBAL_NAMES = new Set([
  ...Object.keys(FITS_TYPES),
  ...Object.keys(ERROR_TYPES).filter((k) => ERROR_TYPES[k].catchable),
]);

const FOREIGN_STMT_MAP = {
  def: { rep: 'pose', msg: "'def' 대신 'pose'로 함수를 선언하세요.", msgEn: "Use 'pose' instead of 'def' to declare a function." },
  function: { rep: 'pose', msg: "'function' 대신 'pose'로 함수를 선언하세요.", msgEn: "Use 'pose' instead of 'function' to declare a function." },
  let: { rep: 'touch', msg: "'let' 대신 'touch'로 변수를 선언하세요.", msgEn: "Use 'touch' instead of 'let' to declare a variable." },
  var: { rep: 'touch', msg: "'var' 대신 'touch'로 변수를 선언하세요.", msgEn: "Use 'touch' instead of 'var' to declare a variable." },
  const: { rep: 'chastity', msg: "'const' 대신 'chastity'로 상수를 선언하세요.", msgEn: "Use 'chastity' instead of 'const' to declare a constant." },
  if: { rep: 'probe', msg: "'if' 대신 'probe'를 사용하세요.", msgEn: "Use 'probe' instead of 'if'." },
  elif: { rep: 'deny probe', msg: "'elif' 대신 'deny probe'를 사용하세요.", msgEn: "Use 'deny probe' instead of 'elif'." },
  else: { rep: 'deny', msg: "'else' 대신 'deny'를 사용하세요.", msgEn: "Use 'deny' instead of 'else'." },
  while: { rep: 'thrust', msg: "'while' 대신 'thrust'를 사용하세요.", msgEn: "Use 'thrust' instead of 'while'." },
  for: { rep: 'caress', msg: "'for' 대신 'caress'를 사용하세요.", msgEn: "Use 'caress' instead of 'for'." },
  return: { rep: 'climax', msg: "'return' 대신 'climax'를 사용하세요.", msgEn: "Use 'climax' instead of 'return'." },
  break: { rep: 'safeword', msg: "'break' 대신 'safeword'를 사용하세요.", msgEn: "Use 'safeword' instead of 'break'." },
  continue: { rep: 'deeper', msg: "'continue' 대신 'deeper'를 사용하세요.", msgEn: "Use 'deeper' instead of 'continue'." },
  try: { rep: 'beg', msg: "'try' 대신 'beg'를 사용하세요.", msgEn: "Use 'beg' instead of 'try'." },
  catch: { rep: 'punish', msg: "'catch' 대신 'punish'를 사용하세요.", msgEn: "Use 'punish' instead of 'catch'." },
  except: { rep: 'punish', msg: "'except' 대신 'punish'를 사용하세요.", msgEn: "Use 'punish' instead of 'except'." },
  finally: { rep: 'soothe', msg: "'finally' 대신 'soothe'를 사용하세요.", msgEn: "Use 'soothe' instead of 'finally'." },
  throw: { rep: 'spank', msg: "'throw' 대신 'spank'를 사용하세요.", msgEn: "Use 'spank' instead of 'throw'." },
  raise: { rep: 'spank', msg: "'raise' 대신 'spank'를 사용하세요.", msgEn: "Use 'spank' instead of 'raise'." },
  class: { rep: 'role', msg: "'class' 대신 'role' (또는 상속 부모는 'dom role')을 사용하세요.", msgEn: "Use 'role' (or 'dom role' for an inheritable base class) instead of 'class'." },
  extends: { rep: 'sub', msg: "'extends' 대신 'sub'를 사용하세요.", msgEn: "Use 'sub' instead of 'extends'." },
  implements: { rep: 'submits_to', msg: "'implements' 대신 'submits_to'를 사용하세요.", msgEn: "Use 'submits_to' instead of 'implements'." },
  interface: { rep: 'contract', msg: "'interface' 대신 'contract'를 사용하세요.", msgEn: "Use 'contract' instead of 'interface'." },
  public: { rep: 'exposed', msg: "'public' 대신 'exposed'를 사용하세요.", msgEn: "Use 'exposed' instead of 'public'." },
  private: { rep: 'locked', msg: "'private' 대신 'locked'를 사용하세요.", msgEn: "Use 'locked' instead of 'private'." },
  protected: { rep: 'intimate', msg: "'protected' 대신 'intimate'를 사용하세요.", msgEn: "Use 'intimate' instead of 'protected'." },
  static: { rep: 'freeuse', msg: "'static' 대신 'freeuse'를 사용하세요.", msgEn: "Use 'freeuse' instead of 'static'." },
  override: { rep: 'obey', msg: "'override' 대신 'obey'를 사용하세요.", msgEn: "Use 'obey' instead of 'override'." },
};

const FOREIGN_EXPR_MAP = {
  this: { rep: 'self', msg: "'this' 대신 'self'를 사용하세요.", msgEn: "Use 'self' instead of 'this'." },
  super: { rep: 'master', msg: "'super' 대신 'master'를 사용하세요.", msgEn: "Use 'master' instead of 'super'." },
  true: { rep: 'hard', msg: "'true' 대신 'hard'를 사용하세요.", msgEn: "Use 'hard' instead of 'true'." },
  True: { rep: 'hard', msg: "'True' 대신 'hard'를 사용하세요.", msgEn: "Use 'hard' instead of 'True'." },
  false: { rep: 'soft', msg: "'false' 대신 'soft'를 사용하세요.", msgEn: "Use 'soft' instead of 'false'." },
  False: { rep: 'soft', msg: "'False' 대신 'soft'를 사용하세요.", msgEn: "Use 'soft' instead of 'False'." },
  None: { rep: 'dry', msg: "'None' 대신 'dry'를 사용하세요.", msgEn: "Use 'dry' instead of 'None'." },
  null: { rep: 'dry', msg: "'null' 대신 'dry'를 사용하세요.", msgEn: "Use 'dry' instead of 'null'." },
  undefined: { rep: 'dry', msg: "'undefined' 대신 'dry'를 사용하세요.", msgEn: "Use 'dry' instead of 'undefined'." },
};

class LineIndex {
  constructor(text) {
    this.text = text;
    this.lineStarts = [0];
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '\n') this.lineStarts.push(i + 1);
    }
  }

  positionAt(offset) {
    const clamped = Math.max(0, Math.min(offset, this.text.length));
    let lo = 0;
    let hi = this.lineStarts.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.lineStarts[mid] <= clamped) lo = mid + 1;
      else hi = mid - 1;
    }
    const line = Math.max(0, hi);
    return { line, character: clamped - this.lineStarts[line] };
  }

  offsetAt(line, character) {
    const l = Math.max(0, Math.min(line, this.lineStarts.length - 1));
    const lineStart = this.lineStarts[l];
    const nextStart = l + 1 < this.lineStarts.length ? this.lineStarts[l + 1] - 1 : this.text.length;
    return Math.min(lineStart + Math.max(0, character), nextStart);
  }
}

function isInRanges(ranges, offset, inclusiveEnd = false) {
  for (const r of ranges) {
    if (offset >= r.start && (inclusiveEnd ? offset <= r.end : offset < r.end)) {
      return true;
    }
  }
  return false;
}

function isOffsetInComment(commentRanges, offset) {
  for (const r of commentRanges) {
    if (r.kind === 'line' || r.closed === false) {
      if (offset > r.start && offset <= r.end) return true;
    } else if (offset > r.start && offset < r.end) {
      return true;
    }
  }
  return false;
}

function isOffsetInString(stringRanges, offset) {
  for (const r of stringRanges) {
    if (r.closed === false) {
      if (offset > r.start && offset <= r.end) return true;
    } else if (offset > r.start && offset < r.end) {
      return true;
    }
  }
  return false;
}

function isDeclarationNamePosition(beforeCursor) {
  if (/\b(?:touch|chastity|pose|position|role|contract|caress)\s+[A-Za-z0-9_]*$/.test(beforeCursor)) {
    return true;
  }
  if (/\bcaress\s+[A-Za-z_][A-Za-z0-9_]*\s*,\s*[A-Za-z0-9_]*$/.test(beforeCursor)) {
    return true;
  }
  if (/\b(?:invite|from)\b.*\bas\s+[A-Za-z0-9_]*$/.test(beforeCursor)) {
    return true;
  }
  if (/\bpunish\s*\([^)]*\bas\s+[A-Za-z0-9_]*$/.test(beforeCursor)) {
    return true;
  }
  return false;
}

function defaultModuleAlias(modulePath) {
  if (!modulePath || typeof modulePath !== 'string') return 'mod';
  const cleaned = modulePath.replace(/\\/g, '/').replace(/\/+$/, '');
  const last = cleaned.split('/').pop() || 'mod';
  return last.endsWith('.lx') ? last.slice(0, -3) : last;
}

function maskCode(text) {
  const n = text.length;
  const out = new Array(n);
  const stringRanges = [];
  const commentRanges = [];
  let i = 0;

  const blankChar = (ch) => (ch === '\n' ? '\n' : ' ');

  function maskMoanString(startIdx) {
    let p = startIdx;
    let segStart = p;
    let closed = false;
    const quote = text[p + 1];
    out[p++] = ' ';
    out[p++] = ' ';
    while (p < n) {
      const c = text[p];
      if (c === '\\' && p + 1 < n) {
        out[p] = blankChar(text[p]); p++;
        out[p] = blankChar(text[p]); p++;
        continue;
      }
      if (c === quote) {
        out[p++] = ' ';
        closed = true;
        break;
      }
      if (c === '{') {
        if (p + 1 < n && text[p + 1] === '{') {
          out[p++] = ' ';
          out[p++] = ' ';
          continue;
        }
        out[p++] = '{';
        stringRanges.push({ start: segStart, end: p, closed: true });
        p = maskMoanInterpolation(p);
        segStart = p;
        continue;
      }
      out[p] = blankChar(c);
      p++;
    }
    if (p > segStart) {
      stringRanges.push({ start: segStart, end: p, closed });
    }
    return p;
  }

  function maskMoanInterpolation(startIdx) {
    let p = startIdx;
    let depth = 1;
    while (p < n && depth > 0) {
      const ch = text[p];
      const nxt = p + 1 < n ? text[p + 1] : '\0';
      const prevOk = p === 0 || !/[\p{L}\p{N}_]/u.test(text[p - 1]);
      if (ch === '/' && nxt === '/') {
        const cStart = p;
        while (p < n && text[p] !== '\n') out[p++] = ' ';
        commentRanges.push({ start: cStart, end: p, kind: 'line', closed: false });
        continue;
      }
      if (ch === '/' && nxt === '*') {
        const cStart = p;
        let closed = false;
        out[p++] = ' ';
        out[p++] = ' ';
        while (p < n && !(text[p] === '*' && p + 1 < n && text[p + 1] === '/')) {
          out[p] = blankChar(text[p]);
          p++;
        }
        if (p + 1 < n) {
          out[p++] = ' ';
          out[p++] = ' ';
          closed = true;
        }
        commentRanges.push({ start: cStart, end: p, kind: 'block', closed });
        continue;
      }
      if (prevOk && ch === 'm' && (nxt === '"' || nxt === "'")) {
        p = maskMoanString(p);
        continue;
      }
      if (ch === '"' || ch === "'" || (prevOk && (ch === 'r' || ch === 'R') && (nxt === '"' || nxt === "'"))) {
        const isRaw = ch === 'r' || ch === 'R';
        const quote = isRaw ? nxt : ch;
        const sStart = p;
        let closed = false;
        out[p++] = ' ';
        if (isRaw) out[p++] = ' ';
        while (p < n) {
          if (text[p] === '\\' && p + 1 < n) {
            out[p] = blankChar(text[p]); p++;
            out[p] = blankChar(text[p]); p++;
            continue;
          }
          if (text[p] === quote) {
            out[p++] = ' ';
            closed = true;
            break;
          }
          out[p] = blankChar(text[p]);
          p++;
        }
        stringRanges.push({ start: sStart, end: p, closed });
        continue;
      }
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      out[p] = text[p];
      p++;
    }
    return p;
  }

  while (i < n) {
    const ch = text[i];
    const nxt = i + 1 < n ? text[i + 1] : '\0';
    const prevOk = i === 0 || !/[\p{L}\p{N}_]/u.test(text[i - 1]);

    if (ch === '/' && nxt === '/') {
      const start = i;
      while (i < n && text[i] !== '\n') out[i++] = ' ';
      commentRanges.push({ start, end: i, kind: 'line', closed: false });
      continue;
    }
    if (ch === '/' && nxt === '*') {
      const start = i;
      let closed = false;
      out[i++] = ' ';
      out[i++] = ' ';
      while (i < n && !(text[i] === '*' && i + 1 < n && text[i + 1] === '/')) {
        out[i] = blankChar(text[i]);
        i++;
      }
      if (i + 1 < n) {
        out[i++] = ' ';
        out[i++] = ' ';
        closed = true;
      }
      commentRanges.push({ start, end: i, kind: 'block', closed });
      continue;
    }
    if (prevOk && ch === 'm' && (nxt === '"' || nxt === "'")) {
      i = maskMoanString(i);
      continue;
    }
    if (ch === '"' || ch === "'" || (prevOk && (ch === 'r' || ch === 'R') && (nxt === '"' || nxt === "'"))) {
      const isRaw = ch === 'r' || ch === 'R';
      const quote = isRaw ? nxt : ch;
      const sStart = i;
      let closed = false;
      out[i++] = ' ';
      if (isRaw) out[i++] = ' ';
      while (i < n) {
        if (text[i] === '\\' && i + 1 < n) {
          out[i] = blankChar(text[i]); i++;
          out[i] = blankChar(text[i]); i++;
          continue;
        }
        if (text[i] === quote) {
          out[i++] = ' ';
          closed = true;
          break;
        }
        out[i] = blankChar(text[i]);
        i++;
      }
      stringRanges.push({ start: sStart, end: i, closed });
      continue;
    }
    out[i] = ch;
    i++;
  }

  return { masked: out.join(''), stringRanges, commentRanges };
}

function editDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 3) return 99;
  const dp = Array.from({ length: m + 1 }, (_, i) => i);
  for (let j = 1; j <= n; j++) {
    let prev = dp[0];
    dp[0] = j;
    for (let i = 1; i <= m; i++) {
      const tmp = dp[i];
      dp[i] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[i], dp[i - 1]);
      prev = tmp;
    }
  }
  return dp[m];
}

function suggestClosest(name, candidates) {
  let best = null;
  let bestDist = 3;
  for (const c of candidates) {
    if (!c || c === name) continue;
    const d = editDistance(name, c);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

function inferAstType(node, ctx) {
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
      const tt = inferAstType(node.trueExpr, ctx);
      const ft = inferAstType(node.falseExpr, ctx);
      if (tt && ft) return tt === ft ? tt : null;
      return tt || ft;
    }
    case 'BinaryExpr':
      if (['==', '!=', '<', '<=', '>', '>=', 'in', 'not in'].includes(node.op)) return 'Bool';
      if (['-', '*', '/', '~/', '%', '**', '&', '|', '^', '<<', '>>'].includes(node.op)) return 'Number';
      if (node.op === 'and' || node.op === 'or') {
        const lt = inferAstType(node.left, ctx);
        const rt = inferAstType(node.right, ctx);
        if (lt && rt && lt === rt) return lt;
        return node.op === 'or' ? (lt || rt) : (rt || lt);
      }
      if (node.op === '+') {
        const lt = inferAstType(node.left, ctx);
        const rt = inferAstType(node.right, ctx);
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
      const imp = ctx.importsByAlias.get(node.name);
      if (imp) return `module:${imp.modulePath}`;
      if (ctx.rolesByName.has(node.name)) return `role-static:${node.name}`;
      if (ctx.functionsByName.has(node.name)) return 'Position';
      const v = ctx.resolveVar(node.name, node.start);
      return v ? v.inferredType : null;
    }
    case 'MemberExpr': {
      const rt = inferAstType(node.obj, ctx);
      if (!rt) return null;
      if (rt.startsWith('module:')) {
        const mod = STDLIB[rt.slice('module:'.length)];
        const m = mod && mod.members.find((x) => x.label === node.attr);
        return m ? (m.isProperty ? m.returnType : 'Position') : null;
      }
      if (rt.startsWith('role:') || rt.startsWith('role-static:') || rt.startsWith('master:')) {
        const rn = rt.slice(rt.indexOf(':') + 1);
        const isSelfRef = node.obj.type === 'VarExpr' && node.obj.name === 'self';
        const mode = rt.startsWith('role-static:') ? 'static' : rt.startsWith('master:') ? 'master' : isSelfRef ? 'self' : 'external';
        const members = getRoleMembersFromMaps(ctx.rolesByName, rn, mode, ctx.currentRole);
        const f = members.fields.find((x) => x.name === node.attr);
        if (f) return f.inferredType;
        if (members.methods.some((x) => x.name === node.attr)) return 'Position';
        return null;
      }
      if (METHODS_BY_TYPE[rt]) {
        const m = METHODS_BY_TYPE[rt].find((x) => x.label === node.attr);
        return m ? (m.isProperty ? m.returnType : 'Position') : null;
      }
      return null;
    }
    case 'CallExpr': {
      if (node.callee.type === 'VarExpr') {
        const name = node.callee.name;
        if (BUILTINS[name]) return BUILTINS[name].returnType || null;
        if (Object.prototype.hasOwnProperty.call(CAST_TYPES, name)) return name;
        if (ctx.rolesByName.has(name)) return `role:${name}`;
      }
      if (node.callee.type === 'MemberExpr') {
        const recvType = inferAstType(node.callee.obj, ctx);
        if (recvType && recvType.startsWith('module:')) {
          const mod = STDLIB[recvType.slice('module:'.length)];
          const m = mod && mod.members.find((x) => x.label === node.callee.attr);
          return m ? m.returnType || null : null;
        }
        if (recvType && METHODS_BY_TYPE[recvType]) {
          const m = METHODS_BY_TYPE[recvType].find((x) => x.label === node.callee.attr);
          return m ? m.returnType || null : null;
        }
      }
      return null;
    }
    default:
      return null;
  }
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
    }
  }

  return {
    fields: Array.from(fieldMap.values()),
    methods: Array.from(methodMap.values()),
  };
}

function analyzeDocument(text, options = {}) {
  const checkUndefined = options.checkUndefined !== false;
  const lineIndex = new LineIndex(text);
  const { masked, stringRanges, commentRanges } = maskCode(text);
  const parsed = parseLustyx(text);
  const diagnostics = [...parsed.diagnostics];
  const ast = parsed.ast;

  const foreplayBlocks = [];
  const imports = [];
  const importsByAlias = new Map();
  const variables = [];
  const functions = [];
  const functionsByName = new Map();
  const roles = [];
  const rolesByName = new Map();
  const contracts = [];
  const contractsByName = new Map();

  const scopeStack = [new Map()];
  const currentScope = () => scopeStack[scopeStack.length - 1];
  const declaredNameOffsets = new Set();
  let inForeplay = false;

  const lookupSymbol = (name) => {
    for (let i = scopeStack.length - 1; i >= 0; i--) {
      if (scopeStack[i].has(name)) return scopeStack[i].get(name);
    }
    return null;
  };

  const defineSymbol = (name, entry) => {
    currentScope().set(name, entry);
  };

  const checkDefinableName = (name, start, end, kindLabel = tr('이름', 'name'), ownPredeclared = null) => {
    declaredNameOffsets.add(start);
    if (RESERVED_GLOBAL_NAMES.has(name)) {
      addLocalDiag(
        start,
        end,
        tr(`ChastityViolationError: 내장 타입 또는 예외 타입 이름 '${name}'은(는) 어떤 스코프에서도 재선언하거나 가릴 수 없습니다.`, `ChastityViolationError: Cannot redeclare or shadow built-in type or error type '${name}' in any scope.`),
        'chastity-violation',
        'error'
      );
      return false;
    }
    if (scopeStack.length === 1 && Object.prototype.hasOwnProperty.call(BUILTINS, name)) {
      addLocalDiag(
        start,
        end,
        tr(`ChastityViolationError: 전역 내장 함수 '${name}'은(는) ${kindLabel}(으)로 가릴 수 없습니다.`, `ChastityViolationError: Cannot shadow global built-in function '${name}' with a ${kindLabel}.`),
        'chastity-violation',
        'error'
      );
      return false;
    }
    const existing = currentScope().get(name);
    if (existing && existing !== ownPredeclared && !unvisitedPredeclared.has(existing)) {
      if (existing.isConst) {
        addLocalDiag(
          start,
          end,
          tr(`ChastityViolationError: chastity 상수 '${name}'을(를) 다시 선언하여 덮어쓸 수 없습니다.`, `ChastityViolationError: Cannot redeclare and overwrite chastity constant '${name}'.`),
          'chastity-violation',
          'error'
        );
      } else {
        addLocalDiag(
          start,
          end,
          tr(`LustRuntimeError: 같은 스코프에 '${name}'이(가) 이미 선언되어 있습니다. 값을 변경하려면 '${name} = ...'로 대입하세요.`, `LustRuntimeError: '${name}' is already declared in the same scope. Use '${name} = ...' to update its value.`),
          'duplicate-declaration',
          'error'
        );
      }
      return false;
    }
    return true;
  };

  const resolveVar = (name, offset) => {
    for (let i = variables.length - 1; i >= 0; i--) {
      const v = variables[i];
      if (v.name === name && isVarActiveAt(v, offset)) {
        return v;
      }
    }
    return null;
  };

  const ctx = {
    currentRole: null,
    roleContext: null,
    importsByAlias,
    rolesByName,
    functionsByName,
    resolveVar,
  };

  function getImplicitRoleMembers() {
    if (!ctx.currentRole) return null;
    const mode = ctx.roleContext === 'static' ? 'static' : 'self';
    return getRoleMembersFromMaps(rolesByName, ctx.currentRole, mode, ctx.currentRole);
  }

  function isImplicitRoleMemberName(name) {
    const members = getImplicitRoleMembers();
    if (!members) return false;
    return members.fields.some((f) => f.name === name) || members.methods.some((m) => m.name === name);
  }

  const addLocalDiag = (start, end, message, code, severity = 'error', quickFix = null, tags = null) => {
    const entry = {
      start,
      end: Math.max(start + 1, end),
      message,
      code,
      severity,
      quickFix,
    };
    if (Array.isArray(tags) && tags.length > 0) entry.tags = tags;
    diagnostics.push(entry);
  };

  // Pre-seed globals so checkUndefined accepts builtins and reserved types
  const knownGlobals = new Set([
    ...Object.keys(BUILTINS),
    ...Object.keys(FITS_TYPES),
    ...Object.keys(ERROR_TYPES).filter((k) => ERROR_TYPES[k].catchable),
  ]);

  function checkExpr(expr) {
    if (!expr || typeof expr !== 'object') return;
    switch (expr.type) {
      case 'MoanStringExpr':
        for (const sub of expr.exprAsts || []) checkExpr(sub);
        return;
      case 'ListExpr':
        for (const el of expr.elements) checkExpr(el);
        return;
      case 'DictExpr':
        for (const [k, v] of expr.entries) {
          checkExpr(k);
          checkExpr(v);
        }
        return;
      case 'UnaryExpr':
        checkExpr(expr.operand);
        return;
      case 'BinaryExpr':
        checkExpr(expr.left);
        checkExpr(expr.right);
        return;
      case 'TernaryExpr':
        checkExpr(expr.condition);
        checkExpr(expr.trueExpr);
        checkExpr(expr.falseExpr);
        return;
      case 'RangeExpr':
        if (expr.opKind === 'ALL_THE_WAY' && typeof expr.opStart === 'number') {
          addLocalDiag(
            expr.opStart,
            expr.opEnd,
            tr("'all_the_way'는 향후 메이저 버전에서 지원이 중단될 수 있는 구 문법입니다. 대신 'till'을 사용하세요.", "'all_the_way' is deprecated and may be removed in a future major version. Use 'till' instead."),
            'deprecated-keyword',
            'warning',
            {
              title: tr("'all_the_way'를 'till'로 치환", "Replace 'all_the_way' with 'till'"),
              replaceStart: expr.opStart,
              replaceEnd: expr.opEnd,
              replaceText: 'till',
            },
            ['deprecated']
          );
        }
        checkExpr(expr.startExpr);
        checkExpr(expr.endExpr);
        if (expr.stepExpr) checkExpr(expr.stepExpr);
        return;
      case 'CastExpr':
        if (expr.opKind === 'ROLEPLAY_AS' && typeof expr.opStart === 'number') {
          addLocalDiag(
            expr.opStart,
            expr.opEnd,
            tr("'roleplay_as'는 향후 메이저 버전에서 지원이 중단될 수 있는 구 문법입니다. 대신 'as'를 사용하세요.", "'roleplay_as' is deprecated and may be removed in a future major version. Use 'as' instead."),
            'deprecated-keyword',
            'warning',
            {
              title: tr("'roleplay_as'를 'as'로 치환", "Replace 'roleplay_as' with 'as'"),
              replaceStart: expr.opStart,
              replaceEnd: expr.opEnd,
              replaceText: 'as',
            },
            ['deprecated']
          );
        }
        if (expr.typeTok && !Object.prototype.hasOwnProperty.call(CAST_TYPES, expr.targetType)) {
          addLocalDiag(
            expr.typeTok.start,
            expr.typeTok.end,
            tr(
              `LustTypeError: 알 수 없는 형변환 대상 타입 '${expr.targetType}'입니다 (String, Number, Bool, List, Harem 지원).`,
              `LustTypeError: Unknown cast target type '${expr.targetType}' (supported: String, Number, Bool, List, Harem).`
            ),
            'unknown-cast-type',
            'error'
          );
        }
        checkExpr(expr.expr);
        return;
      case 'FitsExpr':
        checkExpr(expr.expr);
        if (expr.target) checkExpr(expr.target);
        return;
      case 'IndexExpr':
        checkExpr(expr.obj);
        checkExpr(expr.index);
        return;
      case 'MemberExpr': {
        if (
          expr.obj.type === 'VarExpr' &&
          expr.obj.name === 'console' &&
          expr.attr === 'log'
        ) {
          addLocalDiag(
            expr.start,
            expr.end,
            tr("JS의 'console.log'는 지원되지 않습니다. 대신 'moan'을 사용하세요.", "JavaScript's 'console.log' is not supported. Use 'moan' instead."),
            'foreign-console',
            'error',
            { title: tr("'console.log'를 'moan'으로 변경", "Replace 'console.log' with 'moan'"), replaceStart: expr.start, replaceEnd: expr.end, replaceText: 'moan' }
          );
          return;
        }
        checkExpr(expr.obj);
        if (Object.prototype.hasOwnProperty.call(FORBIDDEN_METHODS, expr.attr)) {
          const fm = FORBIDDEN_METHODS[expr.attr];
          const recvType = inferAstType(expr.obj, ctx);
          const isKnownBuiltinType =
            recvType &&
            (Object.prototype.hasOwnProperty.call(METHODS_BY_TYPE, recvType) ||
              recvType === 'Number' ||
              recvType === 'Bool' ||
              recvType === 'Dry');
          if (isKnownBuiltinType) {
            const rep = fm.byType[recvType] || fm.defaultReplacement;
            addLocalDiag(
              expr.attrTok.start,
              expr.attrTok.end,
              fm.reason,
              'forbidden-method',
              'error',
              { title: tr(`'.${expr.attr}'를 '.${rep}'로 변경`, `Replace '.${expr.attr}' with '.${rep}'`), replaceStart: expr.attrTok.start, replaceEnd: expr.attrTok.end, replaceText: rep }
            );
          }
        }
        return;
      }
      case 'CallExpr': {
        if (expr.callee.type === 'VarExpr') {
          const cname = expr.callee.name;
          const isUserRoleMember = isImplicitRoleMemberName(cname);
          if (
            !lookupSymbol(cname) &&
            !isUserRoleMember &&
            Object.prototype.hasOwnProperty.call(FORBIDDEN_BUILTINS, cname)
          ) {
            const fb = FORBIDDEN_BUILTINS[cname];
            addLocalDiag(
              expr.callee.start,
              expr.callee.end,
              fb.reason,
              'forbidden-builtin',
              'error',
              cname === 'len'
                ? null
                : { title: tr(`'${cname}'을(를) '${fb.replacement}'로 변경`, `Replace '${cname}' with '${fb.replacement}'`), replaceStart: expr.callee.start, replaceEnd: expr.callee.end, replaceText: fb.replacement }
            );
          } else {
            checkExpr(expr.callee);
          }
        } else {
          checkExpr(expr.callee);
        }
        for (const arg of expr.args) {
          checkExpr(arg.type === 'KeywordArg' ? arg.value : arg);
        }
        return;
      }
      case 'OneNightExpr': {
        if (typeof expr.legacyKwStart === 'number') {
          addLocalDiag(
            expr.legacyKwStart,
            expr.legacyKwEnd,
            tr("'one_night'는 향후 메이저 버전에서 지원이 중단될 수 있는 구 문법입니다. 대신 '(매개변수) -> ...' 또는 'x -> ...' 화살표 함수를 사용하세요.", "'one_night' is deprecated and may be removed in a future major version. Use arrow functions '(params) -> ...' or 'x -> ...' instead."),
            'deprecated-keyword',
            'warning',
            {
              title: tr("'one_night' 키워드 제거", "Remove 'one_night' keyword"),
              replaceStart: expr.legacyKwStart,
              replaceEnd: typeof expr.legacyRemoveEnd === 'number' ? expr.legacyRemoveEnd : expr.legacyKwEnd,
              replaceText: '',
            },
            ['deprecated']
          );
        }
        scopeStack.push(new Map());
        for (const p of expr.params) {
          if (p.defaultExpr) checkExpr(p.defaultExpr);
          checkDefinableName(p.name, p.tok.start, p.tok.end, tr('매개변수', 'parameter'));
          const vEntry = {
            name: p.name,
            isConst: false,
            isTopLevel: false,
            isParam: true,
            isLoopVar: false,
            scopeStart: expr.start,
            scopeEnd: expr.end,
            start: p.tok.start,
            end: p.tok.end,
            declStart: p.tok.start,
            declEnd: p.tok.end,
            initExpr: null,
            inferredType: null,
          };
          variables.push(vEntry);
          defineSymbol(p.name, vEntry);
        }
        if (expr.isBlock) checkBlock(expr.body, expr.start, expr.end);
        else checkExpr(expr.body);
        scopeStack.pop();
        return;
      }
      case 'VarExpr': {
        const name = expr.name;
        if (name === 'self' || name === 'master') {
          if (ctx.roleContext !== 'instance') {
            if (checkUndefined) {
              addLocalDiag(
                expr.start,
                expr.end,
                tr(
                  `'${name}'는 role의 인스턴스 메서드(또는 인스턴스 필드 초기화식) 내부에서만 사용할 수 있습니다.`,
                  `'${name}' can only be used inside a role instance method (or instance field initializer).`
                ),
                'undefined-identifier',
                'error'
              );
            }
          }
          return;
        }
        const isImplicitRoleMember = isImplicitRoleMemberName(name);
        if (!lookupSymbol(name) && !isImplicitRoleMember && Object.prototype.hasOwnProperty.call(FOREIGN_EXPR_MAP, name)) {
          const fe = FOREIGN_EXPR_MAP[name];
          addLocalDiag(
            expr.start,
            expr.end,
            tr(fe.msg, fe.msgEn),
            'foreign-literal',
            'error',
            { title: tr(`'${name}'을(를) '${fe.rep}'로 변경`, `Replace '${name}' with '${fe.rep}'`), replaceStart: expr.start, replaceEnd: expr.end, replaceText: fe.rep }
          );
          return;
        }
        if (!lookupSymbol(name) && !isImplicitRoleMember && Object.prototype.hasOwnProperty.call(FOREIGN_STMT_MAP, name)) {
          const fs = FOREIGN_STMT_MAP[name];
          addLocalDiag(
            expr.start,
            expr.end,
            tr(fs.msg, fs.msgEn),
            'foreign-keyword',
            'error',
            { title: tr(`'${name}'을(를) '${fs.rep}'로 변경`, `Replace '${name}' with '${fs.rep}'`), replaceStart: expr.start, replaceEnd: expr.end, replaceText: fs.rep }
          );
          return;
        }
        if (checkUndefined && !lookupSymbol(name) && !knownGlobals.has(name)) {
          // Inside a role, check implicit field/method names
          if (isImplicitRoleMember) {
            return;
          }
          const candidates = [
            ...knownGlobals,
            ...variables.map((v) => v.name),
            ...functions.map((f) => f.name),
            ...roles.map((r) => r.name),
          ];
          const suggestion = suggestClosest(name, candidates);
          const qf = suggestion
            ? { title: tr(`'${suggestion}'(으)로 수정`, `Change to '${suggestion}'`), replaceStart: expr.start, replaceEnd: expr.end, replaceText: suggestion }
            : null;
          addLocalDiag(
            expr.start,
            expr.end,
            tr(`정의되지 않은 식별자 '${name}'입니다.${suggestion ? ` ('${suggestion}'을(를) 의도하셨나요?)` : ''}`, `Undefined identifier '${name}'.${suggestion ? ` (Did you mean '${suggestion}'?)` : ''}`),
            'undefined-identifier',
            'error',
            qf
          );
        }
        return;
      }
      default:
        return;
    }
  }

  const predeclared = new WeakMap();
  const unvisitedPredeclared = new WeakSet();

  function buildPositionObj(stmt, isLocked, isTopLevel = false, scopeStart = 0, scopeEnd = text.length) {
    return {
      name: stmt.name,
      params: stmt.params.map((p) => p.name),
      isLocked: Boolean(isLocked),
      isTopLevel: Boolean(isTopLevel),
      scopeStart,
      scopeEnd,
      start: stmt.start,
      end: stmt.end,
      nameStart: stmt.nameTok.start,
      nameEnd: stmt.nameTok.end,
      gag: stmt.gag,
      blindfold: stmt.blindfold,
    };
  }

  function buildContractObj(stmt, isLocked, isTopLevel = false, scopeStart = 0, scopeEnd = text.length) {
    return {
      name: stmt.name,
      isLocked: Boolean(isLocked),
      isTopLevel: Boolean(isTopLevel),
      scopeStart,
      scopeEnd,
      start: stmt.start,
      end: stmt.end,
      nameStart: stmt.nameTok.start,
      nameEnd: stmt.nameTok.end,
      methods: stmt.methods.map((m) => ({
        name: m.name,
        params: m.params.map((p) => p.name),
        minParams: m.params.filter((p) => !p.defaultExpr).length,
        maxParams: m.params.length,
        start: m.start,
        end: m.end,
        nameStart: m.nameTok.start,
        nameEnd: m.nameTok.end,
      })),
    };
  }

  function buildRoleObj(stmt, isLocked, isTopLevel = false, scopeStart = 0, scopeEnd = text.length) {
    const fieldsList = stmt.fields.map((f) => ({
      name: f.name,
      isConst: f.isConst,
      visibility: f.visibility,
      isStatic: f.isStatic,
      start: f.nameTok.start,
      end: f.nameTok.end,
      declStart: f.start,
      declEnd: f.end,
      nameStart: f.nameTok.start,
      nameEnd: f.nameTok.end,
      initExpr: f.init ? text.slice(f.init.start, f.init.end).trim() : null,
      inferredType: null,
      declaredIn: stmt.name,
    }));
    const methodsList = stmt.methods.map((m) => ({
      name: m.name,
      params: m.params.map((p) => p.name),
      minParams: m.params.filter((p) => !p.defaultExpr).length,
      maxParams: m.params.length,
      visibility: m.visibility,
      isOverride: m.isOverride,
      isStatic: m.isStatic,
      gag: m.gag,
      blindfold: m.blindfold,
      start: m.start,
      end: m.end,
      bodyStart: m.bodyStart ?? null,
      bodyEnd: m.bodyEnd ?? null,
      nameStart: m.nameTok.start,
      nameEnd: m.nameTok.end,
      declaredIn: stmt.name,
    }));
    return {
      name: stmt.name,
      isDom: stmt.isDom,
      isLocked: Boolean(isLocked),
      isTopLevel: Boolean(isTopLevel),
      scopeStart,
      scopeEnd,
      parentName: stmt.parentName,
      contracts: stmt.contracts,
      start: stmt.start,
      end: stmt.end,
      nameStart: stmt.nameTok.start,
      nameEnd: stmt.nameTok.end,
      fields: fieldsList,
      methods: methodsList,
    };
  }

  function predeclareStmt(stmt, isLocked, isRootScope) {
    if (!stmt) return;
    if (stmt.type === 'LockedDeclStmt') {
      predeclareStmt(stmt.decl, true, isRootScope);
      return;
    }
    if (stmt.type === 'ForeplayStmt') {
      return;
    }
    const isTop = Boolean(isRootScope);
    if (stmt.type === 'PositionDecl') {
      if (!predeclared.has(stmt)) {
        const fnObj = buildPositionObj(stmt, isLocked, isTop, 0, text.length);
        predeclared.set(stmt, fnObj);
        if (isTop && !functionsByName.has(stmt.name)) functionsByName.set(stmt.name, fnObj);
        if (!currentScope().has(stmt.name)) defineSymbol(stmt.name, fnObj);
      }
    }
  }

  function predeclareBlock(stmts, isRootScope = false) {
    if (!Array.isArray(stmts)) return;
    for (const stmt of stmts) {
      predeclareStmt(stmt, false, isRootScope);
    }
  }

  function checkBlock(stmts, blockStart, blockEnd) {
    let sawClimax = false;
    for (const stmt of stmts) {
      if (!stmt) continue;
      if (sawClimax) {
        addLocalDiag(
          stmt.start,
          stmt.end,
          tr('PrematureClimaxError: 같은 블록 내 climax 뒤에 도달할 수 없는 코드가 있습니다.', 'PrematureClimaxError: Unreachable code after climax in the same block.'),
          'premature-climax',
          'error'
        );
      }
      checkStmt(stmt, blockStart, blockEnd);
      if (stmt.type === 'ClimaxStmt') sawClimax = true;
    }
  }

  function checkStmt(stmt, scopeStart, scopeEnd, isLocked = false) {
    if (!stmt) return;
    switch (stmt.type) {
      case 'LockedDeclStmt':
        checkStmt(stmt.decl, scopeStart, scopeEnd, true);
        return;
      case 'ForeplayStmt': {
        foreplayBlocks.push({
          start: stmt.start,
          end: stmt.end,
          keywordStart: stmt.start,
          keywordEnd: stmt.keywordEnd ?? stmt.start + 'foreplay'.length,
          closePos: stmt.blockEnd - 1,
          hasAftercare: stmt.hasAftercare,
        });
        if (!stmt.hasAftercare) {
          addLocalDiag(
            stmt.blockEnd - 1,
            stmt.blockEnd,
            tr('NoAftercareWarning: foreplay 블록 끝에 aftercare가 누락되었습니다.', "NoAftercareWarning: Missing 'aftercare' at the end of foreplay block."),
            'no-aftercare',
            'warning',
            { title: tr('aftercare 키워드 추가', "Add 'aftercare' keyword"), insertOffset: stmt.blockEnd, insertText: ' aftercare' }
          );
        }
        const reuseRoot = scopeStack.length === 1;
        const prevInForeplay = inForeplay;
        if (!reuseRoot) scopeStack.push(new Map());
        inForeplay = true;
        try {
          checkBlock(stmt.body, stmt.start, stmt.end);
        } finally {
          inForeplay = prevInForeplay;
          if (!reuseRoot) scopeStack.pop();
        }
        return;
      }
      case 'InviteStmt': {
        const alias = stmt.alias || defaultModuleAlias(stmt.modulePath);
        const aliasStart = (stmt.aliasTok || { start: stmt.pathStart }).start;
        const aliasEnd = (stmt.aliasTok || { end: stmt.pathEnd }).end;
        checkDefinableName(alias, aliasStart, aliasEnd, tr('모듈 별칭', 'module alias'));
        const imp = {
          modulePath: stmt.modulePath,
          alias,
          isConst: true,
          aliasStart,
          aliasEnd,
          pathStart: stmt.pathStart,
          pathEnd: stmt.pathEnd,
          start: stmt.start,
          end: stmt.end,
        };
        imports.push(imp);
        importsByAlias.set(alias, imp);
        defineSymbol(alias, imp);
        return;
      }
      case 'FromInviteStmt': {
        imports.push({
          modulePath: stmt.modulePath,
          alias: null,
          aliasStart: stmt.pathStart,
          aliasEnd: stmt.pathEnd,
          pathStart: stmt.pathStart,
          pathEnd: stmt.pathEnd,
          start: stmt.start,
          end: stmt.end,
        });
        const stdMod = STDLIB[stmt.modulePath];
        for (const item of stmt.items) {
          let inferred = null;
          if (stdMod) {
            const mem = stdMod.members.find((m) => m.label === item.orig);
            if (!mem) {
              addLocalDiag(
                item.origTok.start,
                item.origTok.end,
                tr(`ModuleInviteError: 표준 모듈 '${stmt.modulePath}'에 '${item.orig}' 멤버가 없습니다.`, `ModuleInviteError: Standard module '${stmt.modulePath}' has no member '${item.orig}'.`),
                'unknown-module-member',
                'error'
              );
            } else {
              inferred = mem.isProperty ? mem.returnType : 'Position';
            }
          }
          checkDefinableName(item.bind, item.bindTok.start, item.bindTok.end, tr('invite 멤버', 'invited member'));
          const vEntry = {
            name: item.bind,
            isConst: false,
            isTopLevel: scopeStack.length === 1 && !inForeplay,
            isRootScope: scopeStack.length === 1,
            isParam: false,
            isLoopVar: false,
            scopeStart,
            scopeEnd,
            start: item.bindTok.start,
            end: item.bindTok.end,
            declStart: stmt.start,
            declEnd: stmt.end,
            initExpr: `${stmt.modulePath}.${item.orig}`,
            inferredType: inferred,
          };
          variables.push(vEntry);
          defineSymbol(item.bind, vEntry);
        }
        return;
      }
      case 'VarDeclStmt': {
        checkDefinableName(stmt.name, stmt.nameTok.start, stmt.nameTok.end, tr('변수', 'variable'));
        if (stmt.value) checkExpr(stmt.value);
        const inferredType = stmt.value ? inferAstType(stmt.value, ctx) : 'Dry';
        const vEntry = {
          name: stmt.name,
          isConst: stmt.isConst,
          isLocked: Boolean(isLocked),
          isTopLevel: scopeStack.length === 1 && !inForeplay,
          isRootScope: scopeStack.length === 1,
          isParam: false,
          isLoopVar: false,
          scopeStart,
          scopeEnd,
          start: stmt.nameTok.start,
          end: stmt.nameTok.end,
          declStart: stmt.start,
          declEnd: stmt.end,
          initExpr: stmt.value ? text.slice(stmt.value.start, stmt.value.end).trim() : null,
          inferredType,
        };
        variables.push(vEntry);
        defineSymbol(stmt.name, vEntry);
        return;
      }
      case 'AssignStmt':
      case 'CompoundAssignStmt':
      case 'PostfixMutateStmt': {
        if (stmt.target.type === 'VarExpr') {
          const tName = stmt.target.name;
          if (tName === 'self' || tName === 'master') {
            if (ctx.roleContext === 'instance') {
              addLocalDiag(
                stmt.target.start,
                stmt.target.end,
                tr(`ChastityViolationError: '${tName}'에는 다시 대입할 수 없습니다.`, `ChastityViolationError: Cannot reassign '${tName}'.`),
                'chastity-violation',
                'error'
              );
            } else if (checkUndefined) {
              addLocalDiag(
                stmt.target.start,
                stmt.target.end,
                tr(
                  `'${tName}'는 role의 인스턴스 메서드(또는 인스턴스 필드 초기화식) 내부에서만 사용할 수 있습니다.`,
                  `'${tName}' can only be used inside a role instance method (or instance field initializer).`
                ),
                'undefined-identifier',
                'error'
              );
            }
            if (stmt.value) checkExpr(stmt.value);
            return;
          }
          const existing = lookupSymbol(tName);
          const roleMembers = !existing ? getImplicitRoleMembers() : null;
          const roleField = roleMembers ? roleMembers.fields.find((f) => f.name === tName) : null;
          if (
            (existing && existing.isConst) ||
            (roleField && roleField.isConst) ||
            (!existing &&
              !roleField &&
              (RESERVED_GLOBAL_NAMES.has(tName) || Object.prototype.hasOwnProperty.call(BUILTINS, tName)))
          ) {
            addLocalDiag(
              stmt.target.start,
              stmt.target.end,
              tr(`ChastityViolationError: chastity 상수 '${tName}'에는 다시 대입할 수 없습니다.`, `ChastityViolationError: Cannot reassign chastity constant '${tName}'.`),
              'chastity-violation',
              'error'
            );
          } else if (checkUndefined && !existing && !roleField && !knownGlobals.has(tName)) {
            if (stmt.type === 'AssignStmt') {
              addLocalDiag(
                stmt.target.start,
                stmt.target.end,
                tr(`선언되지 않은 변수 '${tName}'에 대입했습니다. 'touch ${tName} = ...'로 먼저 선언하세요.`, `Assignment to undeclared variable '${tName}'. Declare it first with 'touch ${tName} = ...'.`),
                'undeclared-assign',
                'error',
                { title: tr(`'touch ' 추가하여 변수 선언`, `Add 'touch ' to declare variable`), insertOffset: stmt.start, insertText: 'touch ' }
              );
            } else {
              addLocalDiag(
                stmt.target.start,
                stmt.target.end,
                tr(`정의되지 않은 변수 '${tName}'를 변경하려고 했습니다.`, `Attempted to mutate undefined variable '${tName}'.`),
                'undefined-identifier',
                'error'
              );
            }
          }
        } else {
          checkExpr(stmt.target);
        }
        if (stmt.value) checkExpr(stmt.value);
        return;
      }
      case 'ExprStmt': {
        checkExpr(stmt.expr);
        return;
      }
      case 'TeaseStmt':
        if (stmt.kwKind === 'TEASE' && typeof stmt.kwStart === 'number') {
          addLocalDiag(
            stmt.kwStart,
            stmt.kwEnd,
            tr("'tease'는 향후 메이저 버전에서 지원이 중단될 수 있는 구 문법입니다. 대신 'probe'를 사용하세요.", "'tease' is deprecated and may be removed in a future major version. Use 'probe' instead."),
            'deprecated-keyword',
            'warning',
            {
              title: tr("'tease'를 'probe'로 치환", "Replace 'tease' with 'probe'"),
              replaceStart: stmt.kwStart,
              replaceEnd: stmt.kwEnd,
              replaceText: 'probe',
            },
            ['deprecated']
          );
        }
        if (stmt.elseKwKind === 'ROUGH' && typeof stmt.elseKwStart === 'number') {
          addLocalDiag(
            stmt.elseKwStart,
            stmt.elseKwEnd,
            tr("'rough'는 향후 메이저 버전에서 지원이 중단될 수 있는 구 문법입니다. 대신 'deny'를 사용하세요.", "'rough' is deprecated and may be removed in a future major version. Use 'deny' instead."),
            'deprecated-keyword',
            'warning',
            {
              title: tr("'rough'를 'deny'로 치환", "Replace 'rough' with 'deny'"),
              replaceStart: stmt.elseKwStart,
              replaceEnd: stmt.elseKwEnd,
              replaceText: 'deny',
            },
            ['deprecated']
          );
        }
        checkExpr(stmt.condition);
        scopeStack.push(new Map());
        checkBlock(stmt.thenBody, stmt.thenStart ?? stmt.start, stmt.thenEnd ?? stmt.end);
        scopeStack.pop();
        if (stmt.elseBody) {
          scopeStack.push(new Map());
          checkBlock(stmt.elseBody, stmt.elseStart ?? stmt.start, stmt.elseEnd ?? stmt.end);
          scopeStack.pop();
        }
        return;
      case 'FantasyStmt':
        checkExpr(stmt.subject);
        for (const sc of stmt.scenes) {
          for (const v of sc.values) checkExpr(v);
          scopeStack.push(new Map());
          checkBlock(sc.body, sc.start ?? stmt.start, sc.end ?? stmt.end);
          scopeStack.pop();
        }
        if (stmt.defaultBody) {
          if (stmt.defaultKwKind === 'ROUGH' && typeof stmt.defaultKwStart === 'number') {
            addLocalDiag(
              stmt.defaultKwStart,
              stmt.defaultKwEnd,
              tr("'rough'는 향후 메이저 버전에서 지원이 중단될 수 있는 구 문법입니다. 대신 'deny'를 사용하세요.", "'rough' is deprecated and may be removed in a future major version. Use 'deny' instead."),
              'deprecated-keyword',
              'warning',
              {
                title: tr("'rough'를 'deny'로 치환", "Replace 'rough' with 'deny'"),
                replaceStart: stmt.defaultKwStart,
                replaceEnd: stmt.defaultKwEnd,
                replaceText: 'deny',
              },
              ['deprecated']
            );
          }
          scopeStack.push(new Map());
          checkBlock(stmt.defaultBody, stmt.defaultStart ?? stmt.start, stmt.defaultEnd ?? stmt.end);
          scopeStack.pop();
        }
        return;
      case 'ThrustStmt':
        checkExpr(stmt.condition);
        scopeStack.push(new Map());
        checkBlock(stmt.body, stmt.bodyStart ?? stmt.start, stmt.bodyEnd ?? stmt.end);
        scopeStack.pop();
        return;
      case 'CaressStmt': {
        checkExpr(stmt.iterable);
        scopeStack.push(new Map());
        const addLoopVar = (tok) => {
          checkDefinableName(tok.value, tok.start, tok.end, tr('반복 변수', 'loop variable'));
          const vEntry = {
            name: tok.value,
            isConst: false,
            isTopLevel: false,
            isParam: false,
            isLoopVar: true,
            scopeStart: stmt.bodyStart,
            scopeEnd: stmt.end,
            start: tok.start,
            end: tok.end,
            declStart: stmt.start,
            declEnd: stmt.bodyStart,
            initExpr: null,
            inferredType: null,
          };
          variables.push(vEntry);
          defineSymbol(tok.value, vEntry);
        };
        addLoopVar(stmt.firstTok);
        if (stmt.secondTok) addLoopVar(stmt.secondTok);
        checkBlock(stmt.body, stmt.bodyStart, stmt.end);
        scopeStack.pop();
        return;
      }
      case 'PositionDecl': {
        if (stmt.kwKind === 'POSITION' && typeof stmt.kwStart === 'number') {
          addLocalDiag(
            stmt.kwStart,
            stmt.kwEnd,
            tr("'position'은 향후 메이저 버전에서 지원이 중단될 수 있는 구 문법입니다. 대신 'pose'를 사용하세요.", "'position' is deprecated and may be removed in a future major version. Use 'pose' instead."),
            'deprecated-keyword',
            'warning',
            {
              title: tr("'position'을 'pose'로 치환", "Replace 'position' with 'pose'"),
              replaceStart: stmt.kwStart,
              replaceEnd: stmt.kwEnd,
              replaceText: 'pose',
            },
            ['deprecated']
          );
        }
        const isTopLevel = scopeStack.length === 1 && !inForeplay;
        const fnObj = predeclared.get(stmt) || buildPositionObj(stmt, isLocked, isTopLevel, scopeStart, scopeEnd);
        checkDefinableName(stmt.name, stmt.nameTok.start, stmt.nameTok.end, tr('함수', 'function'), fnObj);
        functions.push(fnObj);
        if (isTopLevel) functionsByName.set(stmt.name, fnObj);
        defineSymbol(stmt.name, fnObj);

        if (isTopLevel) {
          deferredTopBodies.push(() => checkPositionBody(stmt));
        } else {
          checkPositionBody(stmt);
        }
        return;
      }
      case 'ContractDecl': {
        for (const cm of stmt.methods) {
          if (cm.kwKind === 'POSITION' && typeof cm.kwStart === 'number') {
            addLocalDiag(
              cm.kwStart,
              cm.kwEnd,
              tr("'position'은 향후 메이저 버전에서 지원이 중단될 수 있는 구 문법입니다. 대신 'pose'를 사용하세요.", "'position' is deprecated and may be removed in a future major version. Use 'pose' instead."),
              'deprecated-keyword',
              'warning',
              {
                title: tr("'position'을 'pose'로 치환", "Replace 'position' with 'pose'"),
                replaceStart: cm.kwStart,
                replaceEnd: cm.kwEnd,
                replaceText: 'pose',
              },
              ['deprecated']
            );
          }
        }
        const isTopLevel = scopeStack.length === 1 && !inForeplay;
        const cObj = predeclared.get(stmt) || buildContractObj(stmt, isLocked, isTopLevel, scopeStart, scopeEnd);
        unvisitedPredeclared.delete(cObj);
        checkDefinableName(stmt.name, stmt.nameTok.start, stmt.nameTok.end, 'contract', cObj);
        contracts.push(cObj);
        contractsByName.set(stmt.name, cObj);
        defineSymbol(stmt.name, cObj);
        return;
      }
      case 'RoleDecl': {
        const isTopLevel = scopeStack.length === 1 && !inForeplay;
        const rolePre = predeclared.get(stmt) || null;
        if (rolePre) unvisitedPredeclared.delete(rolePre);
        checkDefinableName(stmt.name, stmt.nameTok.start, stmt.nameTok.end, 'role', rolePre);
        if (stmt.parentExpr) checkExpr(stmt.parentExpr);
        for (const cexpr of stmt.contractExprs || []) checkExpr(cexpr);
        if (stmt.parentName && rolesByName.has(stmt.parentName)) {
          const parentRole = rolesByName.get(stmt.parentName);
          if (!parentRole.isDom) {
            addLocalDiag(
              stmt.nameTok.start,
              stmt.nameTok.end,
              tr(`LustTypeError: 일반 role '${stmt.parentName}'은(는) 상속할 수 없습니다. 상위 클래스는 'dom role'로 선언하세요.`, `LustTypeError: Cannot inherit from plain role '${stmt.parentName}'. Declare the parent class as 'dom role'.`),
              'non-dom-inherit',
              'error'
            );
          }
        }
        const roleObj = predeclared.get(stmt) || buildRoleObj(stmt, isLocked, isTopLevel, scopeStart, scopeEnd);
        for (let idx = 0; idx < stmt.fields.length; idx++) {
          const f = stmt.fields[idx];
          if (f.init && roleObj.fields[idx]) {
            roleObj.fields[idx].inferredType = inferAstType(f.init, ctx);
          }
        }
        roles.push(roleObj);
        rolesByName.set(stmt.name, roleObj);
        defineSymbol(stmt.name, roleObj);

        const prevRole = ctx.currentRole;
        const prevRoleContext = ctx.roleContext;
        ctx.currentRole = stmt.name;
        ctx.roleContext = 'static';
        for (const f of stmt.fields) {
          if (f.isStatic && f.init) checkExpr(f.init);
        }
        ctx.currentRole = prevRole;
        ctx.roleContext = prevRoleContext;

        for (const m of stmt.methods) {
          if (m.kwKind === 'POSITION' && typeof m.kwStart === 'number') {
            addLocalDiag(
              m.kwStart,
              m.kwEnd,
              tr("'position'은 향후 메이저 버전에서 지원이 중단될 수 있는 구 문법입니다. 대신 'pose'를 사용하세요.", "'position' is deprecated and may be removed in a future major version. Use 'pose' instead."),
              'deprecated-keyword',
              'warning',
              {
                title: tr("'position'을 'pose'로 치환", "Replace 'position' with 'pose'"),
                replaceStart: m.kwStart,
                replaceEnd: m.kwEnd,
                replaceText: 'pose',
              },
              ['deprecated']
            );
          }
          if (m.isOverride) {
            if (m.visibility === 'locked') {
              addLocalDiag(
                m.nameTok.start,
                m.nameTok.end,
                tr(`DisobedienceError: locked(비공개) 메서드 '${stmt.name}.${m.name}'에는 obey를 사용할 수 없습니다.`, `DisobedienceError: Cannot use 'obey' on locked (private) method '${stmt.name}.${m.name}'.`),
                'disobedience',
                'error'
              );
            } else if (!stmt.parentName) {
              addLocalDiag(
                m.nameTok.start,
                m.nameTok.end,
                tr(`DisobedienceError: '${stmt.name}.${m.name}'에 obey를 선언했지만 상속받은 상위 dom 클래스가 없습니다.`, `DisobedienceError: '${stmt.name}.${m.name}' is marked 'obey', but this role does not inherit from a parent dom role.`),
                'disobedience',
                'error'
              );
            } else if (rolesByName.has(stmt.parentName)) {
              const parentMembers = getRoleMembersFromMaps(rolesByName, stmt.parentName, 'master');
              if (!parentMembers.methods.some((pm) => pm.name === m.name)) {
                addLocalDiag(
                  m.nameTok.start,
                  m.nameTok.end,
                  tr(`DisobedienceError: 상위 dom '${stmt.parentName}'에 오버라이드 가능한 '${m.name}' 메서드가 없습니다.`, `DisobedienceError: Parent dom role '${stmt.parentName}' has no overridable method '${m.name}'.`),
                  'disobedience',
                  'error'
                );
              }
            }
          }
        }

        if (isTopLevel) {
          deferredTopBodies.push(() => checkRoleMemberBodies(stmt));
        } else {
          checkRoleMemberBodies(stmt);
        }

        const allContractNames = [];
        const seenContracts = new Set();
        const roleLineage = [];
        const seenRoles = new Set();
        let curRoleObj = rolesByName.get(stmt.name);
        while (curRoleObj && !seenRoles.has(curRoleObj.name)) {
          seenRoles.add(curRoleObj.name);
          roleLineage.push(curRoleObj);
          curRoleObj = curRoleObj.parentName ? rolesByName.get(curRoleObj.parentName) : null;
        }
        roleLineage.reverse();
        for (const rObj of roleLineage) {
          for (const cname of rObj.contracts || []) {
            if (!seenContracts.has(cname)) {
              seenContracts.add(cname);
              allContractNames.push(cname);
            }
          }
        }
        const exposedInstMethods = getRoleMembersFromMaps(rolesByName, stmt.name, 'external').methods.filter((m) => !m.isStatic);
        for (const cname of allContractNames) {
          const cObj = contractsByName.get(cname);
          if (!cObj) continue;
          for (const sig of cObj.methods) {
            const impl = exposedInstMethods.find((m) => m.name === sig.name);
            if (!impl) {
              addLocalDiag(
                stmt.nameTok.start,
                stmt.nameTok.end,
                tr(`ContractBreachError: role '${stmt.name}'이(가) contract '${cname}'의 exposed 메서드 '${sig.name}'를 구현하지 않았습니다.`, `ContractBreachError: Role '${stmt.name}' does not implement exposed method '${sig.name}' required by contract '${cname}'.`),
                'contract-breach',
                'error'
              );
            } else if (
              typeof impl.minParams === 'number' &&
              typeof sig.minParams === 'number' &&
              !(impl.minParams <= sig.minParams && impl.maxParams >= sig.maxParams)
            ) {
              addLocalDiag(
                stmt.nameTok.start,
                stmt.nameTok.end,
                tr(`ContractBreachError: contract '${cname}'의 '${sig.name}'은(는) 매개변수 ${sig.maxParams}개 규약과 호환되지 않습니다 (구현: ${impl.maxParams}개).`, `ContractBreachError: Method '${sig.name}' does not match contract '${cname}' parameter count (${sig.maxParams} required, ${impl.maxParams} implemented).`),
                'contract-breach',
                'error'
              );
            }
          }
        }
        return;
      }
      case 'ClimaxStmt':
        if (stmt.value) checkExpr(stmt.value);
        return;
      case 'BegPunishStmt':
        scopeStack.push(new Map());
        checkBlock(stmt.tryBody, stmt.tryStart ?? stmt.start, stmt.tryEnd ?? stmt.end);
        scopeStack.pop();
        for (const pc of stmt.punishClauses) {
          if (pc.errTypes) {
            for (const et of pc.errTypes) {
              const meta = ERROR_TYPES[et.value];
              if (!meta || !meta.catchable) {
                addLocalDiag(et.start, et.end, tr(`punish 절에서 포착할 수 없는 예외 타입 '${et.value}'입니다.`, `Error type '${et.value}' cannot be caught in a punish clause.`), 'invalid-punish-type', 'error');
              }
            }
          }
          scopeStack.push(new Map());
          checkDefinableName(pc.errName, pc.errNameTok.start, pc.errNameTok.end, tr('예외 변수', 'error variable'));
          const vEntry = {
            name: pc.errName,
            isConst: false,
            isTopLevel: false,
            isParam: false,
            isLoopVar: false,
            scopeStart: pc.start,
            scopeEnd: pc.end,
            start: pc.errNameTok.start,
            end: pc.errNameTok.end,
            declStart: pc.errNameTok.start,
            declEnd: pc.errNameTok.end,
            initExpr: null,
            inferredType: 'Scar',
          };
          variables.push(vEntry);
          defineSymbol(pc.errName, vEntry);
          checkBlock(pc.body, pc.start, pc.end);
          scopeStack.pop();
        }
        if (stmt.sootheBody) {
          scopeStack.push(new Map());
          checkBlock(stmt.sootheBody, stmt.sootheStart ?? stmt.start, stmt.sootheEnd ?? stmt.end);
          scopeStack.pop();
        }
        return;
      case 'SpankStmt':
        if (stmt.value) checkExpr(stmt.value);
        return;
      default:
        return;
    }
  }

  const deferredTopBodies = [];

  function checkPositionBody(stmt) {
    scopeStack.push(new Map());
    for (const p of stmt.params) {
      if (p.defaultExpr) checkExpr(p.defaultExpr);
      checkDefinableName(p.name, p.tok.start, p.tok.end, tr('매개변수', 'parameter'));
      const vEntry = {
        name: p.name,
        isConst: false,
        isTopLevel: false,
        isParam: true,
        isLoopVar: false,
        scopeStart: stmt.start,
        scopeEnd: stmt.end,
        start: p.tok.start,
        end: p.tok.end,
        declStart: p.tok.start,
        declEnd: p.tok.end,
        initExpr: null,
        inferredType: null,
      };
      variables.push(vEntry);
      defineSymbol(p.name, vEntry);
    }
    checkBlock(stmt.body, stmt.start, stmt.end);
    scopeStack.pop();
  }

  function checkRoleMemberBodies(stmt) {
    const prevRole = ctx.currentRole;
    const prevRoleContext = ctx.roleContext;
    ctx.currentRole = stmt.name;
    ctx.roleContext = 'instance';
    for (const f of stmt.fields) {
      if (!f.isStatic && f.init) checkExpr(f.init);
    }
    for (const m of stmt.methods) {
      ctx.roleContext = m.isStatic ? 'static' : 'instance';
      scopeStack.push(new Map());
      for (const p of m.params) {
        if (p.defaultExpr) checkExpr(p.defaultExpr);
        checkDefinableName(p.name, p.tok.start, p.tok.end, tr('매개변수', 'parameter'));
        const vEntry = {
          name: p.name,
          isConst: false,
          isTopLevel: false,
          isParam: true,
          isLoopVar: false,
          scopeStart: m.start,
          scopeEnd: m.end,
          start: p.tok.start,
          end: p.tok.end,
          declStart: p.tok.start,
          declEnd: p.tok.end,
          initExpr: null,
          inferredType: null,
        };
        variables.push(vEntry);
        defineSymbol(p.name, vEntry);
      }
      checkBlock(m.body, m.start, m.end);
      scopeStack.pop();
    }
    ctx.currentRole = prevRole;
    ctx.roleContext = prevRoleContext;
  }

  predeclareBlock(ast.body, true);

  // Match interpreter execution order: execute all top-level declarations first, then foreplay,
  // and check hoisted top-level pose/role bodies after root-scope declarations & foreplay bindings exist.
  const deferredForeplays = [];
  for (const stmt of ast.body) {
    if (stmt && stmt.type === 'ForeplayStmt') {
      deferredForeplays.push(stmt);
      continue;
    }
    checkStmt(stmt, 0, text.length);
  }
  for (const fp of deferredForeplays) {
    checkStmt(fp, 0, text.length);
  }
  for (const runBody of deferredTopBodies) {
    runBody();
  }

  // Scan masked text only when parsing had syntax errors so valid identifiers are never falsely flagged
  if (parsed.diagnostics.length > 0) {
    const existingForeignOffsets = new Set(
      diagnostics
        .filter((d) => d.code === 'foreign-keyword' || d.code === 'foreign-literal' || d.code === 'foreign-console')
        .map((d) => d.start)
    );
    const foreignRegex = /\b(def|function|let|var|const|if|elif|else|while|for|return|break|continue|try|catch|except|finally|throw|raise|class|extends|implements|interface|public|private|protected|static|override|this|super|true|True|false|False|None|null|undefined)\b/g;
    let fm;
    while ((fm = foreignRegex.exec(masked)) !== null) {
      const start = fm.index;
      const word = fm[1];
      if (existingForeignOffsets.has(start) || declaredNameOffsets.has(start)) continue;
      // Do not flag member names right after '.'
      let prevIdx = start - 1;
      while (prevIdx >= 0 && /\s/.test(masked[prevIdx])) prevIdx--;
      if (prevIdx >= 0 && masked[prevIdx] === '.') continue;
      // Do not flag words that resolve to declared symbols at this offset
      if (
        resolveVar(word, start) ||
        functionsByName.has(word) ||
        rolesByName.has(word) ||
        contractsByName.has(word) ||
        importsByAlias.has(word)
      ) {
        continue;
      }
      const info = FOREIGN_STMT_MAP[word] || FOREIGN_EXPR_MAP[word];
      if (info) {
        addLocalDiag(
          start,
          start + word.length,
          tr(info.msg, info.msgEn),
          'foreign-keyword',
          'error',
          { title: tr(`'${word}'을(를) '${info.rep}'로 변경`, `Replace '${word}' with '${info.rep}'`), replaceStart: start, replaceEnd: start + word.length, replaceText: info.rep }
        );
        existingForeignOffsets.add(start);
      }
    }
  }

  return {
    text,
    masked,
    lineIndex,
    stringRanges,
    commentRanges,
    foreplayBlocks,
    imports,
    importsByAlias,
    variables,
    functions,
    functionsByName,
    roles,
    rolesByName,
    contracts,
    contractsByName,
    diagnostics,
  };
}

function extractReceiverExpression(text, masked, dotOffset) {
  let i = dotOffset - 1;
  while (i >= 0 && /\s/.test(text[i])) i--;
  if (i < 0) return '';
  let end = i + 1;
  let paren = 0;
  let brack = 0;
  let brace = 0;
  while (i >= 0) {
    const ch = masked[i];
    if (ch === ')') paren++;
    else if (ch === '(') {
      if (paren === 0) break;
      paren--;
    } else if (ch === ']') brack++;
    else if (ch === '[') {
      if (brack === 0) break;
      brack--;
    } else if (ch === '}') brace++;
    else if (ch === '{') {
      if (brace === 0) break;
      brace--;
    } else if (paren === 0 && brack === 0 && brace === 0) {
      if (!/[A-Za-z0-9_.\u0080-\uffff]/.test(ch)) {
        // Include string literal receiver ending right at i
        if (i + 1 === end && (text[i] === '"' || text[i] === "'")) {
          const q = text[i];
          i--;
          while (i >= 0) {
            if (text[i] === q && text[i - 1] !== '\\') break;
            i--;
          }
          return text.slice(Math.max(0, i), end).trim();
        }
        break;
      }
    }
    i--;
  }
  return text.slice(i + 1, end).trim();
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
  for (let i = docInfo.variables.length - 1; i >= 0; i--) {
    const v = docInfo.variables[i];
    if (v.name === name && isVarActiveAt(v, offset)) {
      return v;
    }
  }
  return null;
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

function getRoleMembers(docInfo, roleName, accessMode = 'external', callerRoleName = null) {
  return getRoleMembersFromMaps(docInfo.rolesByName, roleName, accessMode, callerRoleName);
}

function findRoleInit(docInfo, roleName) {
  const visited = new Set();
  let cur = docInfo.rolesByName.get(roleName);
  while (cur && !visited.has(cur.name)) {
    visited.add(cur.name);
    const m = cur.methods.find((x) => x.name === 'init');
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
  if (/^[A-Za-z_]\w*$/.test(s)) {
    const imp = docInfo.imports.find((im) => im.alias === s);
    if (imp) return `module:${imp.modulePath}`;
    if (docInfo.rolesByName.has(s)) return `role-static:${s}`;
    const v = resolveVariableAt(docInfo, s, offset);
    if (v && v.inferredType) return v.inferredType;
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
  LineIndex,
  maskCode,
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
  defaultModuleAlias,
};
