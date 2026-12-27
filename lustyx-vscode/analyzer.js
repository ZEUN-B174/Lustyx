'use strict';

/**
 * Lustyx (.lx) v1.4.1 Static Analyzer, Type Inferencer & Quick Fix Provider
 * Text utilities live in ./src/text.js; symbol/type helpers live in ./src/symbols.js.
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
  getOwn,
  tr,
} = require('./languageData');
const { parseLustyx } = require('./parser');
const {
  LineIndex,
  isInRanges,
  isOffsetInComment,
  isOffsetInString,
  isDeclarationNamePosition,
  defaultModuleAlias,
  maskCode,
  suggestClosest,
  extractReceiverExpression,
} = require('./src/text');
const {
  inferAstType,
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
} = require('./src/symbols');
const {
  STDLIB_CALL_SPECS,
  buildUserCallSpec,
  inferStrictAstType,
  resolveExprCallableSpec,
  validateCallExpr,
} = require('./src/calls');

function makeVarEntry(fields) {
  return { kind: 'variable', ...fields };
}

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
  let roleMethodFrameIdx = -1;

  function literalExprType(node) {
    if (!node) return null;
    if (node.type === 'LiteralExpr') {
      if (node.kind === 'NUMBER') return 'Number';
      if (node.kind === 'STRING') return 'String';
      if (node.kind === 'HARD' || node.kind === 'SOFT') return 'Bool';
      if (node.kind === 'DRY') return 'Dry';
    }
    if (node.type === 'MoanStringExpr') return 'String';
    if (node.type === 'ListExpr' || node.type === 'RangeExpr') return 'List';
    if (node.type === 'DictExpr') return 'Dict';
    return null;
  }

  function collectAssignedRhsFromExpr(expr, targetMap, intoFunctions) {
    if (!expr || typeof expr !== 'object') return;
    switch (expr.type) {
      case 'OneNightExpr':
        if (!intoFunctions) return;
        if (expr.isBlock) collectAssignedRhs(expr.body, targetMap, true);
        else collectAssignedRhsFromExpr(expr.body, targetMap, true);
        return;
      case 'CallExpr':
        collectAssignedRhsFromExpr(expr.callee, targetMap, intoFunctions);
        for (const a of expr.args || []) {
          collectAssignedRhsFromExpr(a.type === 'KeywordArg' ? a.value : a, targetMap, intoFunctions);
        }
        return;
      case 'MemberExpr':
        collectAssignedRhsFromExpr(expr.obj, targetMap, intoFunctions);
        return;
      case 'IndexExpr':
        collectAssignedRhsFromExpr(expr.obj, targetMap, intoFunctions);
        collectAssignedRhsFromExpr(expr.index, targetMap, intoFunctions);
        return;
      case 'BinaryExpr':
        collectAssignedRhsFromExpr(expr.left, targetMap, intoFunctions);
        collectAssignedRhsFromExpr(expr.right, targetMap, intoFunctions);
        return;
      case 'UnaryExpr':
      case 'CastExpr':
      case 'FitsExpr':
        collectAssignedRhsFromExpr(expr.operand || expr.expr, targetMap, intoFunctions);
        return;
      case 'TernaryExpr':
        collectAssignedRhsFromExpr(expr.condition, targetMap, intoFunctions);
        collectAssignedRhsFromExpr(expr.trueExpr, targetMap, intoFunctions);
        collectAssignedRhsFromExpr(expr.falseExpr, targetMap, intoFunctions);
        return;
      case 'ListExpr':
        for (const el of expr.elements || []) collectAssignedRhsFromExpr(el, targetMap, intoFunctions);
        return;
      case 'DictExpr':
        for (const [k, v] of expr.entries || []) {
          collectAssignedRhsFromExpr(k, targetMap, intoFunctions);
          collectAssignedRhsFromExpr(v, targetMap, intoFunctions);
        }
        return;
      case 'MoanStringExpr':
        for (const sub of expr.exprAsts || []) collectAssignedRhsFromExpr(sub, targetMap, intoFunctions);
        return;
      case 'RangeExpr':
        collectAssignedRhsFromExpr(expr.startExpr, targetMap, intoFunctions);
        collectAssignedRhsFromExpr(expr.endExpr, targetMap, intoFunctions);
        if (expr.stepExpr) collectAssignedRhsFromExpr(expr.stepExpr, targetMap, intoFunctions);
        return;
      default:
        return;
    }
  }

  function collectAssignedRhs(stmts, targetMap, intoFunctions) {
    if (!Array.isArray(stmts)) return;
    for (const s of stmts) {
      if (!s) continue;
      switch (s.type) {
        case 'LockedDeclStmt':
          collectAssignedRhs([s.decl], targetMap, intoFunctions);
          break;
        case 'AssignStmt':
          if (s.target && s.target.type === 'VarExpr') {
            if (!targetMap.has(s.target.name)) targetMap.set(s.target.name, []);
            targetMap.get(s.target.name).push(s.value);
          }
          collectAssignedRhsFromExpr(s.value, targetMap, intoFunctions);
          break;
        case 'CompoundAssignStmt':
        case 'PostfixMutateStmt':
          if (s.value) collectAssignedRhsFromExpr(s.value, targetMap, intoFunctions);
          break;
        case 'VarDeclStmt':
          if (s.value) collectAssignedRhsFromExpr(s.value, targetMap, intoFunctions);
          break;
        case 'ExprStmt':
        case 'ClimaxStmt':
        case 'SpankStmt':
          if (s.expr) collectAssignedRhsFromExpr(s.expr, targetMap, intoFunctions);
          if (s.value) collectAssignedRhsFromExpr(s.value, targetMap, intoFunctions);
          break;
        case 'ForeplayStmt':
        case 'ThrustStmt':
        case 'CaressStmt':
          if (s.condition) collectAssignedRhsFromExpr(s.condition, targetMap, intoFunctions);
          if (s.iterable) collectAssignedRhsFromExpr(s.iterable, targetMap, intoFunctions);
          collectAssignedRhs(s.body, targetMap, intoFunctions);
          break;
        case 'TeaseStmt':
          collectAssignedRhsFromExpr(s.condition, targetMap, intoFunctions);
          collectAssignedRhs(s.thenBody, targetMap, intoFunctions);
          for (const eb of s.elifBranches || []) {
            collectAssignedRhsFromExpr(eb.condition, targetMap, intoFunctions);
            collectAssignedRhs(eb.body, targetMap, intoFunctions);
          }
          if (s.elseBody) collectAssignedRhs(s.elseBody, targetMap, intoFunctions);
          break;
        case 'FantasyStmt':
          collectAssignedRhsFromExpr(s.subject, targetMap, intoFunctions);
          for (const sc of s.scenes || []) {
            for (const v of sc.values || []) collectAssignedRhsFromExpr(v, targetMap, intoFunctions);
            collectAssignedRhs(sc.body, targetMap, intoFunctions);
          }
          if (s.defaultBody) collectAssignedRhs(s.defaultBody, targetMap, intoFunctions);
          break;
        case 'BegPunishStmt':
          collectAssignedRhs(s.tryBody, targetMap, intoFunctions);
          for (const pc of s.punishClauses || []) collectAssignedRhs(pc.body, targetMap, intoFunctions);
          if (s.sootheBody) collectAssignedRhs(s.sootheBody, targetMap, intoFunctions);
          break;
        case 'PositionDecl':
          if (intoFunctions) collectAssignedRhs(s.body, targetMap, true);
          break;
        case 'RoleDecl':
          if (intoFunctions) {
            for (const m of s.methods || []) collectAssignedRhs(m.body, targetMap, true);
          }
          break;
        default:
          break;
      }
    }
  }

  function hasDifferentTypeMutation(vEntry, rhsList) {
    if (!vEntry || vEntry.isConst || !Array.isArray(rhsList) || rhsList.length === 0) return false;
    for (const rhs of rhsList) {
      const rt = literalExprType(rhs);
      if (!rt || rt !== vEntry.inferredType) return true;
    }
    return false;
  }

  const fnAssignedRhs = new Map();
  for (const s of ast.body || []) {
    if (!s) continue;
    const inner = s.type === 'LockedDeclStmt' ? s.decl : s;
    if (inner && inner.type === 'PositionDecl') collectAssignedRhs(inner.body, fnAssignedRhs, true);
    else if (inner && inner.type === 'RoleDecl') {
      for (const m of inner.methods || []) collectAssignedRhs(m.body, fnAssignedRhs, true);
    }
  }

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
      const article = /^[aeiou]/i.test(kindLabel) ? 'an' : 'a';
      addLocalDiag(
        start,
        end,
        tr(`ChastityViolationError: 전역 내장 함수 '${name}'은(는) ${kindLabel}(으)로 가릴 수 없습니다.`, `ChastityViolationError: Cannot shadow global built-in function '${name}' with ${article} ${kindLabel}.`),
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

  function lookupSymbolWithRole(name) {
    if (roleMethodFrameIdx >= 0 && ctx.currentRole) {
      for (let i = scopeStack.length - 1; i >= roleMethodFrameIdx; i--) {
        if (scopeStack[i].has(name)) return { source: 'symbol', sym: scopeStack[i].get(name) };
      }
      const members = getImplicitRoleMembers();
      if (members) {
        const m = members.methods.find((x) => x.name === name);
        if (m) return { source: 'role-method', method: m };
        const f = members.fields.find((x) => x.name === name);
        if (f) return { source: 'role-field', field: f };
      }
      for (let i = roleMethodFrameIdx - 1; i >= 0; i--) {
        if (scopeStack[i].has(name)) return { source: 'symbol', sym: scopeStack[i].get(name) };
      }
      return null;
    }
    const sym = lookupSymbol(name);
    return sym ? { source: 'symbol', sym } : null;
  }

  const ctx = {
    currentRole: null,
    roleContext: null,
    importsByAlias,
    rolesByName,
    functionsByName,
    resolveVar,
    lookupVarExprSymbol: lookupSymbolWithRole,
    getExternalModule: typeof options.getExternalModule === 'function' ? options.getExternalModule : null,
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
        let flaggedForbiddenMethod = false;
        if (Object.prototype.hasOwnProperty.call(FORBIDDEN_METHODS, expr.attr)) {
          const fm = FORBIDDEN_METHODS[expr.attr];
          const recvType = inferStrictAstType(expr.obj, ctx);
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
            flaggedForbiddenMethod = true;
          }
        }
        if (!flaggedForbiddenMethod) {
          const recvType = inferAstType(expr.obj, ctx);
          if (recvType && recvType.startsWith('module:')) {
            const modPath = recvType.slice('module:'.length);
            const stdMod = getOwn(STDLIB, modPath);
            if (stdMod && !stdMod.members.some((m) => m.label === expr.attr)) {
              const candidates = stdMod.members.map((m) => m.label);
              const suggestion = suggestClosest(expr.attr, candidates);
              const qf = suggestion
                ? { title: tr(`'.${suggestion}'(으)로 수정`, `Change to '.${suggestion}'`), replaceStart: expr.attrTok.start, replaceEnd: expr.attrTok.end, replaceText: suggestion }
                : null;
              addLocalDiag(
                expr.attrTok.start,
                expr.attrTok.end,
                tr(
                  `ModuleInviteError: 표준 모듈 '${modPath}'에 '${expr.attr}' 멤버가 없습니다.${suggestion ? ` ('${suggestion}'을(를) 의도하셨나요?)` : ''}`,
                  `ModuleInviteError: Standard module '${modPath}' has no member '${expr.attr}'.${suggestion ? ` (Did you mean '${suggestion}'?)` : ''}`
                ),
                'unknown-module-member',
                'error',
                qf
              );
            }
          }
        }
        return;
      }
      case 'CallExpr': {
        let isForbiddenBuiltin = false;
        if (expr.callee.type === 'VarExpr') {
          const cname = expr.callee.name;
          const isUserRoleMember = isImplicitRoleMemberName(cname);
          if (
            !lookupSymbol(cname) &&
            !isUserRoleMember &&
            Object.prototype.hasOwnProperty.call(FORBIDDEN_BUILTINS, cname)
          ) {
            isForbiddenBuiltin = true;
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
        if (!isForbiddenBuiltin) {
          validateCallExpr(expr, ctx, lookupSymbol, getImplicitRoleMembers, addLocalDiag);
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
          const vEntry = makeVarEntry({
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
          });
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
    const paramSpecs = stmt.params.map((p) => ({ name: p.name, hasDefault: Boolean(p.defaultExpr) }));
    return {
      kind: 'function',
      name: stmt.name,
      params: stmt.params.map((p) => p.name),
      paramSpecs,
      minParams: paramSpecs.filter((p) => !p.hasDefault).length,
      maxParams: paramSpecs.length,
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
      kind: 'contract',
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
      callableSig: null,
      declaredIn: stmt.name,
    }));
    const methodsList = stmt.methods.map((m) => {
      const paramSpecs = m.params.map((p) => ({ name: p.name, hasDefault: Boolean(p.defaultExpr) }));
      return {
        name: m.name,
        params: m.params.map((p) => p.name),
        paramSpecs,
        minParams: paramSpecs.filter((p) => !p.hasDefault).length,
        maxParams: paramSpecs.length,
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
      };
    });
    return {
      kind: 'role',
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

  const scopedRolesStack = [];
  const scopedContractsStack = [];

  function recordScopedRole(name) {
    if (!scopedRolesStack.length) return;
    const saved = scopedRolesStack[scopedRolesStack.length - 1];
    if (!saved.has(name)) {
      saved.set(name, rolesByName.has(name) ? { existed: true, val: rolesByName.get(name) } : { existed: false });
    }
  }

  function recordScopedContract(name) {
    if (!scopedContractsStack.length) return;
    const saved = scopedContractsStack[scopedContractsStack.length - 1];
    if (!saved.has(name)) {
      saved.set(name, contractsByName.has(name) ? { existed: true, val: contractsByName.get(name) } : { existed: false });
    }
  }

  function checkBlock(stmts, blockStart, blockEnd) {
    const savedRoles = new Map();
    const savedContracts = new Map();
    scopedRolesStack.push(savedRoles);
    scopedContractsStack.push(savedContracts);
    let sawClimax = false;
    try {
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
    } finally {
      scopedRolesStack.pop();
      scopedContractsStack.pop();
      for (const [name, prev] of savedRoles.entries()) {
        if (prev.existed) rolesByName.set(name, prev.val);
        else rolesByName.delete(name);
      }
      for (const [name, prev] of savedContracts.entries()) {
        if (prev.existed) contractsByName.set(name, prev.val);
        else contractsByName.delete(name);
      }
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
          checkBlock(stmt.body, reuseRoot ? 0 : stmt.start, reuseRoot ? text.length : stmt.end);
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
        const stdMod = getOwn(STDLIB, stmt.modulePath);
        const extInfo = !stdMod && ctx.getExternalModule ? ctx.getExternalModule(stmt.modulePath) : null;
        for (const item of stmt.items) {
          let inferred = null;
          let callableSig = null;
          let externalRole = null;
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
              const specMap = getOwn(STDLIB_CALL_SPECS, stmt.modulePath);
              if (specMap && Object.prototype.hasOwnProperty.call(specMap, item.orig)) {
                callableSig = specMap[item.orig];
              }
            }
          } else if (extInfo) {
            const extFn = resolveExportedFunction(extInfo, item.orig);
            if (extFn) {
              inferred = 'Position';
              callableSig = buildUserCallSpec(
                item.bind,
                extFn.paramSpecs || (extFn.params || []).map((n) => ({ name: n, hasDefault: false }))
              );
            } else {
              const extRole = resolveExportedRole(extInfo, item.orig);
              if (extRole) {
                inferred = `role-static:${extRole.name}`;
                externalRole = { extInfo, roleName: extRole.name };
              }
            }
          }
          checkDefinableName(item.bind, item.bindTok.start, item.bindTok.end, tr('invite 멤버', 'invited member'));
          const vEntry = {
            kind: 'variable',
            name: item.bind,
            isConst: false,
            isTopLevel: scopeStack.length === 1 && !inForeplay,
            isRootScope: scopeStack.length === 1,
            isParam: false,
            isLoopVar: false,
            typeUncertain: false,
            scopeStart,
            scopeEnd,
            start: item.bindTok.start,
            end: item.bindTok.end,
            declStart: stmt.start,
            declEnd: stmt.end,
            initExpr: `${stmt.modulePath}.${item.orig}`,
            inferredType: inferred,
            callableSig,
            externalRole,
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
        let callableSig = null;
        let externalRoleRef = null;
        if (
          stmt.value &&
          (stmt.value.type === 'OneNightExpr' ||
            stmt.value.type === 'VarExpr' ||
            stmt.value.type === 'MemberExpr')
        ) {
          const resolvedSpec = resolveExprCallableSpec(stmt.value, ctx, lookupSymbol, getImplicitRoleMembers);
          if (
            resolvedSpec &&
            !resolvedSpec.nonCallable &&
            !resolvedSpec.boundaryError &&
            !resolvedSpec.unknownMethod
          ) {
            callableSig = stmt.value.type === 'OneNightExpr'
              ? { ...resolvedSpec, label: stmt.name }
              : resolvedSpec;
          }
        }
        if (stmt.value && stmt.value.type === 'CallExpr' && ctx.getExternalModule) {
          const callee = stmt.value.callee;
          if (callee.type === 'MemberExpr' && callee.obj.type === 'VarExpr') {
            const imp = importsByAlias.get(callee.obj.name);
            if (imp && !getOwn(STDLIB, imp.modulePath)) {
              const extInfo = ctx.getExternalModule(imp.modulePath);
              const extRole = resolveExportedRole(extInfo, callee.attr);
              if (extRole) externalRoleRef = { extInfo, roleName: extRole.name };
            }
          } else if (callee.type === 'VarExpr') {
            const symRes = lookupSymbolWithRole(callee.name);
            const sym = symRes && symRes.source === 'symbol' ? symRes.sym : null;
            if (sym && sym.kind === 'variable' && sym.externalRole) {
              externalRoleRef = sym.externalRole;
            }
          }
        }
        const vEntry = {
          kind: 'variable',
          name: stmt.name,
          isConst: stmt.isConst,
          isLocked: Boolean(isLocked),
          isTopLevel: scopeStack.length === 1 && !inForeplay,
          isRootScope: scopeStack.length === 1,
          isParam: false,
          isLoopVar: false,
          typeUncertain: false,
          scopeStart,
          scopeEnd,
          start: stmt.nameTok.start,
          end: stmt.nameTok.end,
          declStart: stmt.start,
          declEnd: stmt.end,
          initExpr: stmt.value ? text.slice(stmt.value.start, stmt.value.end).trim() : null,
          inferredType,
          callableSig,
          externalRoleRef,
        };
        variables.push(vEntry);
        if (!vEntry.isConst && fnAssignedRhs.has(stmt.name) && hasDifferentTypeMutation(vEntry, fnAssignedRhs.get(stmt.name))) {
          vEntry.typeUncertain = true;
          vEntry.callableSig = null;
        }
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
          const scopedRes = lookupSymbolWithRole(tName);
          const existing = scopedRes && scopedRes.source === 'symbol' ? scopedRes.sym : null;
          const roleField = scopedRes && scopedRes.source === 'role-field' ? scopedRes.field : null;
          const isRoleMethodAssign = Boolean(scopedRes && scopedRes.source === 'role-method');
          if (
            (existing && existing.isConst) ||
            (roleField && roleField.isConst) ||
            (!existing &&
              !roleField &&
              !isRoleMethodAssign &&
              (RESERVED_GLOBAL_NAMES.has(tName) || Object.prototype.hasOwnProperty.call(BUILTINS, tName)))
          ) {
            addLocalDiag(
              stmt.target.start,
              stmt.target.end,
              tr(`ChastityViolationError: chastity 상수 '${tName}'에는 다시 대입할 수 없습니다.`, `ChastityViolationError: Cannot reassign chastity constant '${tName}'.`),
              'chastity-violation',
              'error'
            );
          } else if (checkUndefined && !existing && !roleField && !isRoleMethodAssign && !knownGlobals.has(tName)) {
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
          } else if (existing && !existing.isConst && existing.kind === 'variable') {
            existing.callableSig = null;
            existing.externalRole = null;
            existing.externalRoleRef = null;
            if (stmt.type === 'AssignStmt') {
              const newType = stmt.value ? inferAstType(stmt.value, ctx) : 'Dry';
              if (!newType || newType !== existing.inferredType) {
                existing.typeUncertain = true;
              }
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
      case 'ThrustStmt': {
        checkExpr(stmt.condition);
        const loopAssigned = new Map();
        collectAssignedRhs(stmt.body, loopAssigned, true);
        for (const [name, rhsList] of loopAssigned.entries()) {
          const res = lookupSymbolWithRole(name);
          if (res && res.source === 'symbol' && res.sym.kind === 'variable' && hasDifferentTypeMutation(res.sym, rhsList)) {
            res.sym.typeUncertain = true;
            res.sym.callableSig = null;
          }
        }
        scopeStack.push(new Map());
        checkBlock(stmt.body, stmt.bodyStart ?? stmt.start, stmt.bodyEnd ?? stmt.end);
        scopeStack.pop();
        return;
      }
      case 'CaressStmt': {
        checkExpr(stmt.iterable);
        const loopAssigned = new Map();
        collectAssignedRhs(stmt.body, loopAssigned, true);
        for (const [name, rhsList] of loopAssigned.entries()) {
          const res = lookupSymbolWithRole(name);
          if (res && res.source === 'symbol' && res.sym.kind === 'variable' && hasDifferentTypeMutation(res.sym, rhsList)) {
            res.sym.typeUncertain = true;
            res.sym.callableSig = null;
          }
        }
        scopeStack.push(new Map());
        const addLoopVar = (tok) => {
          checkDefinableName(tok.value, tok.start, tok.end, tr('반복 변수', 'loop variable'));
          const vEntry = makeVarEntry({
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
          });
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
        if (!isTopLevel) recordScopedContract(stmt.name);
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
        const seenInstFields = new Map();
        const seenStaticFields = new Map();
        const ancestorRoles = [];
        if (stmt.parentName && rolesByName.has(stmt.parentName)) {
          const seenAnc = new Set();
          let anc = rolesByName.get(stmt.parentName);
          while (anc && !seenAnc.has(anc.name)) {
            seenAnc.add(anc.name);
            ancestorRoles.push(anc);
            anc = anc.parentName ? rolesByName.get(anc.parentName) : null;
          }
        }
        for (let idx = 0; idx < stmt.fields.length; idx++) {
          const f = stmt.fields[idx];
          const seenMap = f.isStatic ? seenStaticFields : seenInstFields;
          const prevField = seenMap.get(f.name);
          if (prevField && prevField.isConst) {
            addLocalDiag(
              f.nameTok.start,
              f.nameTok.end,
              tr(
                `ChastityViolationError: 잠겨 있는 ${f.isStatic ? 'freeuse ' : ''}상수 필드 '${stmt.name}.${f.name}'을(를) 다시 선언하여 덮어쓸 수 없습니다.`,
                `ChastityViolationError: Cannot redeclare and overwrite ${f.isStatic ? 'freeuse ' : ''}chastity constant field '${stmt.name}.${f.name}'.`
              ),
              'chastity-violation',
              'error'
            );
          }
          if (ancestorRoles.length > 0 && f.visibility !== 'locked') {
            for (const anc of ancestorRoles) {
              const pField = (anc.fields || []).find(
                (pf) => Boolean(pf.isStatic) === Boolean(f.isStatic) && pf.visibility !== 'locked' && pf.name === f.name && pf.isConst
              );
              if (pField) {
                addLocalDiag(
                  f.nameTok.start,
                  f.nameTok.end,
                  tr(
                    `ChastityViolationError: 잠겨 있는 ${f.isStatic ? 'freeuse ' : ''}상수 필드 '${anc.name}.${f.name}'을(를) 하위 role에서 재선언할 수 없습니다.`,
                    `ChastityViolationError: Cannot redeclare ${f.isStatic ? 'freeuse ' : ''}chastity constant field '${anc.name}.${f.name}' in a sub role.`
                  ),
                  'chastity-violation',
                  'error'
                );
                break;
              }
            }
          }
          seenMap.set(f.name, f);
          if (f.init && roleObj.fields[idx]) {
            roleObj.fields[idx].inferredType = inferAstType(f.init, ctx);
            if (f.isConst && f.init.type === 'OneNightExpr') {
              const resolvedSpec = resolveExprCallableSpec(f.init, ctx, lookupSymbol, getImplicitRoleMembers);
              if (resolvedSpec && !resolvedSpec.nonCallable) {
                roleObj.fields[idx].callableSig = { ...resolvedSpec, label: `${stmt.name}.${f.name}` };
              }
            }
          }
        }
        roles.push(roleObj);
        if (!isTopLevel) recordScopedRole(stmt.name);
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

        const ownInstMethodNames = new Set();
        const ownStaticMethodNames = new Set();
        const inhInstMethodNames = new Set();
        const inhStaticMethodNames = new Set();
        for (const anc of ancestorRoles) {
          for (const am of anc.methods || []) {
            if (am.visibility === 'locked') continue;
            if (am.isStatic) inhStaticMethodNames.add(am.name);
            else inhInstMethodNames.add(am.name);
          }
        }

        for (const m of stmt.methods) {
          if (m.isStatic) {
            if (ownInstMethodNames.has(m.name) || inhInstMethodNames.has(m.name)) {
              addLocalDiag(
                m.nameTok.start,
                m.nameTok.end,
                tr(
                  `DisobedienceError: 인스턴스 메서드 '${m.name}'와 같은 이름의 freeuse(정적) 메서드를 선언할 수 없습니다.`,
                  `DisobedienceError: Cannot declare freeuse (static) method '${m.name}' with the same name as an instance method.`
                ),
                'disobedience',
                'error'
              );
            }
            ownStaticMethodNames.add(m.name);
          } else {
            if (ownStaticMethodNames.has(m.name) || inhStaticMethodNames.has(m.name)) {
              addLocalDiag(
                m.nameTok.start,
                m.nameTok.end,
                tr(
                  `DisobedienceError: freeuse(정적) 메서드 '${m.name}'와 같은 이름의 인스턴스 메서드를 선언할 수 없습니다.`,
                  `DisobedienceError: Cannot declare instance method '${m.name}' with the same name as a freeuse (static) method.`
                ),
                'disobedience',
                'error'
              );
            }
            ownInstMethodNames.add(m.name);
            if (m.name === 'moan_as') {
              if (m.visibility !== 'exposed') {
                addLocalDiag(
                  m.nameTok.start,
                  m.nameTok.end,
                  tr(
                    'LustTypeError: moan_as()는 exposed(공개) 메서드로 선언해야 합니다.',
                    'LustTypeError: moan_as() must be declared as an exposed (public) method.'
                  ),
                  'invalid-moan-as',
                  'error'
                );
              }
              const requiredParams = (m.params || []).filter((p) => !p.defaultExpr).length;
              if (requiredParams > 0) {
                addLocalDiag(
                  m.nameTok.start,
                  m.nameTok.end,
                  tr(
                    `LustTypeError: moan_as()는 필수 매개변수 없이 호출될 수 있어야 합니다 ('${stmt.name}.moan_as').`,
                    `LustTypeError: moan_as() must be callable with no required parameters ('${stmt.name}.moan_as').`
                  ),
                  'invalid-moan-as',
                  'error'
                );
              }
            }
          }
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
            let shadowedByField = false;
            for (let ri = roleLineage.length - 1; ri >= 0; ri--) {
              const rCls = roleLineage[ri];
              if ((rCls.fields || []).some((f) => !f.isStatic && f.visibility !== 'locked' && f.name === sig.name)) {
                shadowedByField = true;
                break;
              }
              if ((rCls.methods || []).some((m) => !m.isStatic && m.visibility !== 'locked' && m.name === sig.name)) {
                break;
              }
            }
            if (shadowedByField) {
              addLocalDiag(
                stmt.nameTok.start,
                stmt.nameTok.end,
                tr(`ContractBreachError: role '${stmt.name}'의 필드가 contract '${cname}'의 규약 메서드 '${sig.name}'를 가려 규약을 충족할 수 없습니다.`, `ContractBreachError: Field in role '${stmt.name}' shadows method '${sig.name}' required by contract '${cname}'.`),
                'contract-breach',
                'error'
              );
              continue;
            }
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
                tr(`ContractBreachError: contract '${cname}'의 '${sig.name}'은(는) 매개변수 ${sig.maxParams}개 규약과 호환되지 않습니다 (구현: ${impl.maxParams}개).`, `ContractBreachError: Method '${sig.name}' does not match contract '${cname}' parameter count (${sig.maxParams} expected, ${impl.maxParams} implemented).`),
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
              const meta = getOwn(ERROR_TYPES, et.value);
              if (!meta || !meta.catchable) {
                addLocalDiag(et.start, et.end, tr(`punish 절에서 포착할 수 없는 예외 타입 '${et.value}'입니다.`, `Error type '${et.value}' cannot be caught in a punish clause.`), 'invalid-punish-type', 'error');
              }
            }
          }
          scopeStack.push(new Map());
          checkDefinableName(pc.errName, pc.errNameTok.start, pc.errNameTok.end, tr('예외 변수', 'error variable'));
          const vEntry = makeVarEntry({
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
          });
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
      const vEntry = makeVarEntry({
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
      });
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
      const prevRoleFrameIdx = roleMethodFrameIdx;
      roleMethodFrameIdx = scopeStack.length;
      scopeStack.push(new Map());
      try {
        for (const p of m.params) {
          if (p.defaultExpr) checkExpr(p.defaultExpr);
          checkDefinableName(p.name, p.tok.start, p.tok.end, tr('매개변수', 'parameter'));
          const vEntry = makeVarEntry({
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
          });
          variables.push(vEntry);
          defineSymbol(p.name, vEntry);
        }
        checkBlock(m.body, m.start, m.end);
      } finally {
        scopeStack.pop();
        roleMethodFrameIdx = prevRoleFrameIdx;
      }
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


module.exports = {
  LineIndex,
  maskCode,
  analyzeDocument,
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
  resolveExportedContract,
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
