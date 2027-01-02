'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const REPO_ROOT = path.resolve(__dirname, '..');
const VSCODE_DIR = path.join(REPO_ROOT, 'lustyx-vscode');
const spec = require(path.join(VSCODE_DIR, 'src', 'spec.js'));
const lang = require(path.join(VSCODE_DIR, 'languageData.js'));
const parser = require(path.join(VSCODE_DIR, 'parser.js'));
const analyzer = require(path.join(VSCODE_DIR, 'analyzer.js'));
const runner = require(path.join(VSCODE_DIR, 'runner.js'));

// 1. Language spec counts & metadata sync (v0.1.3)
assert.strictEqual(Object.keys(lang.KEYWORDS).length, 46, 'Expected 46 keywords');
assert.deepStrictEqual(lang.TOKEN_GROUPS, spec.TOKEN_GROUPS, 'languageData.TOKEN_GROUPS must match src/spec.js');
assert.deepStrictEqual(new Set(Object.keys(lang.KEYWORDS)), new Set(spec.ALL_KEYWORDS), 'KEYWORDS must match src/spec.js');
assert.deepStrictEqual(new Set(Object.keys(lang.BUILTINS)), new Set(spec.ALL_BUILTINS), 'BUILTINS must match src/spec.js');
assert.deepStrictEqual(new Set(Object.keys(lang.FITS_TYPES)), new Set(spec.ALL_TYPES), 'FITS_TYPES must match src/spec.js');
assert.deepStrictEqual(new Set(Object.keys(lang.ERROR_TYPES)), new Set(spec.ALL_ERROR_TYPES), 'ERROR_TYPES must match src/spec.js');
assert.strictEqual(Object.keys(lang.BUILTINS).length, 11, 'Expected 11 global builtins');
assert.strictEqual(Object.keys(lang.CAST_TYPES).length, 5, 'Expected 5 callable cast types');
assert.strictEqual(Object.keys(lang.FITS_TYPES).length, 17, 'Expected 17 fits types');
assert.strictEqual(Object.keys(lang.ERROR_TYPES).length, 27, 'Expected 27 error types');
assert.strictEqual(
  Object.values(lang.ERROR_TYPES).filter((e) => e.catchable).length,
  25,
  'Expected 25 catchable LustRuntimeError types'
);
assert.strictEqual(lang.METHODS_BY_TYPE.List.length, 21, 'Expected 21 List methods');
assert.strictEqual(lang.METHODS_BY_TYPE.Dict.length, 15, 'Expected 15 Dict methods');
assert.strictEqual(lang.METHODS_BY_TYPE.Harem.length, 20, 'Expected 20 Harem methods');
assert.strictEqual(lang.METHODS_BY_TYPE.String.length, 12, 'Expected 12 String methods');
assert.strictEqual(lang.METHODS_BY_TYPE.Scar.length, 18, 'Expected 6 Scar properties + 12 String methods');
assert.strictEqual(lang.METHODS_BY_TYPE.Cuffs.length, 2, 'Expected 2 Cuffs methods');
assert.strictEqual(lang.METHODS_BY_TYPE.Partner.length, 6, 'Expected 6 Partner members');
assert.strictEqual(lang.METHODS_BY_TYPE.Orgy.length, 4, 'Expected 4 Orgy members');
assert.strictEqual(Object.keys(lang.STDLIB).length, 5, 'Expected 5 standard modules');
assert.strictEqual(lang.STDLIB['std/pleasure'].members.length, 16, 'Expected 16 std/pleasure members');
assert.strictEqual(lang.STDLIB['std/afterglow'].members.length, 12, 'Expected 12 std/afterglow members');
assert.strictEqual(lang.STDLIB['std/pillowtalk'].members.length, 2, 'Expected 2 std/pillowtalk members');
assert.strictEqual(lang.STDLIB['std/smut'].members.length, 9, 'Expected 9 std/smut members');
assert.strictEqual(lang.STDLIB['std/session'].members.length, 8, 'Expected 8 std/session members');
assert.strictEqual(lang.STDLIB['std/chamber'], undefined, 'std/chamber must be removed');
assert.ok(lang.ERROR_TYPES.SmutError && lang.ERROR_TYPES.SmutError.catchable, 'SmutError must be catchable');
assert.strictEqual(lang.FORBIDDEN_METHODS.join.byType.Partner, 'finish');
assert.strictEqual(lang.FORBIDDEN_METHODS.join.byType.Orgy, 'finish');
assert.strictEqual(lang.FORBIDDEN_METHODS.join.byType.List, 'lace');

// 2. maskCode: multiline strings, raw strings, and comments inside moan-string interpolation
const multilineCode = 'touch s = "hello\nclimax 123"\ntouch rs = r"raw\\climax"\nforeplay { moan(s) } aftercare\n';
const masked1 = analyzer.maskCode(multilineCode);
assert.strictEqual(masked1.masked.length, multilineCode.length);
assert.ok(!masked1.masked.includes('climax'), 'Plain/raw string interior must be masked');

const moanCommentCode = 'touch x = 1\ntouch s = m"val={x /* climax */ + 2 // safeword\n}"\n';
const masked2 = analyzer.maskCode(moanCommentCode);
assert.strictEqual(masked2.masked.length, moanCommentCode.length);
assert.ok(!masked2.masked.includes('climax'), 'Block comment inside moan interpolation must be masked');
assert.ok(!masked2.masked.includes('safeword'), 'Line comment inside moan interpolation must be masked');
assert.ok(masked2.masked.includes('+ 2'), 'Expression inside moan interpolation must stay visible');

// 3. analyzeDocument, getCallContext, getRoleMembers, getAutoConstructorParams
const sampleDoc = [
  'from "std/pleasure" invite PI, smooth',
  'invite "std/afterglow" as glow',
  'dom role Vault {',
  '    freeuse chastity TAG = "V"',
  '    exposed touch hp = 10',
  '    intimate touch note = "hidden"',
  '    chastity kind = "vault"',
  '    exposed pose ping(a, b) { climax a + b }',
  '}',
  'foreplay {',
  '    touch v = Vault(25)',
  '    touch t = glow.millis()',
  '    touch r = v.ping(1, 2)',
  '} aftercare',
].join('\n');

const info = analyzer.analyzeDocument(sampleDoc);
const piVar = info.variables.find((v) => v.name === 'PI');
const smoothVar = info.variables.find((v) => v.name === 'smooth');
assert.ok(piVar && piVar.inferredType === 'Number', 'PI should infer as Number');
assert.ok(smoothVar && smoothVar.inferredType === 'Pose', 'smooth should infer as Pose');

const pingCallIdx = sampleDoc.indexOf('v.ping(1, 2)') + 'v.ping(1, '.length;
const ctx = analyzer.getCallContext(sampleDoc, info, pingCallIdx);
assert.ok(ctx, 'getCallContext should resolve member call');
assert.strictEqual(ctx.isMember, true);
assert.strictEqual(ctx.calleeName, 'ping');
assert.strictEqual(ctx.receiverType, 'role:Vault');
assert.strictEqual(ctx.activeParameter, 1);

const staticMembers = analyzer.getRoleMembers(info, 'Vault', 'static');
assert.ok(
  staticMembers.fields.some((f) => f.name === 'TAG' && f.isConst === true),
  'getRoleMembers static mode should expose freeuse chastity field with isConst'
);

const autoParams = analyzer.getAutoConstructorParams(info, 'Vault');
assert.deepStrictEqual(
  autoParams.map((p) => p.name),
  ['hp', 'note'],
  'Auto constructor must include all instance mutable touch fields regardless of visibility'
);

// 3b. Symbol offset metadata & FromInvite / master / obey regression checks
{
  const metaDoc = [
    'from "./mod.lx" invite helper',
    'contract Pingable { exposed pose ping(a) }',
    'dom role Base {',
    '    exposed touch hp = 10',
    '    freeuse pose util() { climax 1 }',
    '    locked pose secret() { climax 0 }',
    '    exposed pose ping(a) { climax a }',
    '}',
    'role Child sub Base binds Pingable {',
    '    obey exposed pose ping(a) { climax master.ping(a) + 1 }',
    '}',
    'foreplay {',
    '    touch c = Child()',
    '} aftercare',
  ].join('\n');

  const mInfo = analyzer.analyzeDocument(metaDoc);
  assert.strictEqual(mInfo.foreplayBlocks.length, 1);
  const fb = mInfo.foreplayBlocks[0];
  assert.strictEqual(typeof fb.keywordStart, 'number');
  assert.strictEqual(typeof fb.keywordEnd, 'number');
  assert.strictEqual(typeof fb.closePos, 'number');
  assert.strictEqual(fb.hasAftercare, true);

  const baseRole = mInfo.rolesByName.get('Base');
  assert.strictEqual(typeof baseRole.fields[0].declStart, 'number');
  assert.strictEqual(typeof baseRole.fields[0].declEnd, 'number');
  assert.strictEqual(typeof baseRole.fields[0].start, 'number');
  assert.strictEqual(typeof baseRole.fields[0].end, 'number');
  assert.strictEqual(typeof baseRole.fields[0].nameStart, 'number');
  assert.strictEqual(typeof baseRole.fields[0].nameEnd, 'number');
  assert.ok(
    baseRole.fields[0].declStart <= baseRole.fields[0].start &&
      baseRole.fields[0].start <= baseRole.fields[0].end &&
      baseRole.fields[0].end <= baseRole.fields[0].declEnd,
    'Role field offsets must satisfy declStart <= start <= end <= declEnd'
  );

  const pingMethod = baseRole.methods.find((m) => m.name === 'ping');
  assert.strictEqual(typeof pingMethod.bodyStart, 'number');
  assert.strictEqual(typeof pingMethod.bodyEnd, 'number');
  assert.ok(pingMethod.bodyStart < pingMethod.bodyEnd, 'Role method bodyStart must be < bodyEnd');

  const pingContract = mInfo.contractsByName.get('Pingable');
  const cm = pingContract.methods[0];
  assert.strictEqual(typeof cm.start, 'number');
  assert.strictEqual(typeof cm.end, 'number');
  assert.strictEqual(typeof cm.nameStart, 'number');
  assert.strictEqual(typeof cm.nameEnd, 'number');
  assert.ok(
    cm.start <= cm.nameStart && cm.nameStart <= cm.nameEnd && cm.nameEnd <= cm.end,
    'Contract method offsets must satisfy start <= nameStart <= nameEnd <= end'
  );

  assert.ok(
    !mInfo.diagnostics.some((d) => d.code === 'disobedience'),
    `Valid obey on direct parent dom role method must not report disobedience: ${JSON.stringify(mInfo.diagnostics)}`
  );

  const masterOffset = metaDoc.indexOf('master.ping');
  assert.strictEqual(analyzer.inferExpressionType('master', mInfo, masterOffset), 'master:Base');
  const masterMembers = analyzer.getRoleMembers(mInfo, 'Base', 'master');
  assert.ok(masterMembers.methods.some((m) => m.name === 'ping'), 'master mode must include parent exposed method');
  assert.ok(!masterMembers.methods.some((m) => m.name === 'secret'), 'master mode must exclude parent locked method');
  assert.ok(!masterMembers.methods.some((m) => m.name === 'util'), 'master mode must exclude parent freeuse method');

  const fromImp = mInfo.imports.find((im) => im.modulePath === './mod.lx');
  assert.ok(fromImp && fromImp.alias === null, 'from ... invite should record path import with alias: null');
  assert.strictEqual(typeof fromImp.pathStart, 'number');
  assert.strictEqual(typeof fromImp.pathEnd, 'number');

  const badObeyDoc = [
    'dom role Base { locked pose secret() {} }',
    'role Child sub Base {',
    '    obey exposed pose secret() {}',
    '    obey exposed pose ghost() {}',
    '}',
  ].join('\n');
  const badInfo = analyzer.analyzeDocument(badObeyDoc);
  const disDiags = badInfo.diagnostics.filter((d) => d.code === 'disobedience');
  assert.strictEqual(disDiags.length, 2, 'obey on locked or missing parent method must report disobedience');

  const lockedDoc = [
    'locked touch priv_v = 1',
    'locked chastity PRIV_C = 2',
    'locked pose priv_fn() { climax 3 }',
    'locked role PrivRole {}',
    'locked contract PrivContract { exposed pose ok() }',
    'touch pub_v = 1',
    'chastity PUB_C = 2',
    'pose pub_fn() { climax 3 }',
    'role PubRole {}',
    'contract PubContract { exposed pose ok() }',
  ].join('\n');
  const lockInfo = analyzer.analyzeDocument(lockedDoc);
  assert.strictEqual(lockInfo.variables.find((v) => v.name === 'priv_v').isLocked, true);
  assert.strictEqual(lockInfo.variables.find((v) => v.name === 'PRIV_C').isLocked, true);
  assert.strictEqual(lockInfo.functions.find((f) => f.name === 'priv_fn').isLocked, true);
  assert.strictEqual(lockInfo.rolesByName.get('PrivRole').isLocked, true);
  assert.strictEqual(lockInfo.contractsByName.get('PrivContract').isLocked, true);
  assert.strictEqual(lockInfo.variables.find((v) => v.name === 'pub_v').isLocked, false);
  assert.strictEqual(lockInfo.variables.find((v) => v.name === 'PUB_C').isLocked, false);
  assert.strictEqual(lockInfo.functions.find((f) => f.name === 'pub_fn').isLocked, false);
  assert.strictEqual(lockInfo.rolesByName.get('PubRole').isLocked, false);
  assert.strictEqual(lockInfo.contractsByName.get('PubContract').isLocked, false);
}

// 4. Parser 1:1 validation on all repo .lx files (0 parser syntax errors)
for (const lxFile of ['hello.lx', 'hello_world.lx', 'demo.lx', 'trial.lx']) {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'examples', lxFile), 'utf8');
  const parsed = parser.parseLustyx(src);
  assert.strictEqual(
    parsed.diagnostics.length,
    0,
    `${lxFile} should parse with 0 syntax diagnostics, got: ${JSON.stringify(parsed.diagnostics)}`
  );
}

// 5. Foreign-language, forbidden methods, aftercare, and premature climax diagnostics
{
  const foreignCode = [
    'def check(x) {',
    '  let n = 1',
    '  const MAX = 10',
    '  # python comment',
    '  if (!x && n === 1) {',
    '    n++',
    '  } elif (n !== 2 || x) {',
    '    return n',
    '  } else {',
    '    return MAX',
    '  }',
    '}',
  ].join('\n');
  const res = analyzer.analyzeDocument(foreignCode);
  const byFix = (rep) => res.diagnostics.find((d) => d.quickFix && d.quickFix.replaceText && d.quickFix.replaceText.trim() === rep);
  assert.ok(byFix('pose'), 'def should suggest pose');
  assert.ok(byFix('touch'), 'let should suggest touch');
  assert.ok(byFix('chastity'), 'const should suggest chastity');
  assert.ok(byFix('//'), '# should suggest //');
  assert.ok(byFix('probe'), 'if should suggest probe');
  assert.ok(byFix('not'), '! should suggest not');
  assert.ok(byFix('and'), '&& should suggest and');
  assert.ok(byFix('=='), '=== should suggest ==');
  assert.ok(byFix('harder'), '++ should suggest harder');
  assert.ok(byFix('deny probe'), 'elif should suggest deny probe');
  assert.ok(byFix('!='), '!== should suggest !=');
  assert.ok(byFix('or'), '|| should suggest or');
  assert.ok(byFix('climax'), 'return should suggest climax');
  assert.ok(byFix('deny'), 'else should suggest deny');
}

{
  const diagCode = [
    'foreplay {',
    '  touch arr = [1, 2]',
    '  arr.append(3)',
    '  pose bad() {',
    '    climax 1',
    '    moan(2)',
    '  }',
    '}',
  ].join('\n');
  const res = analyzer.analyzeDocument(diagCode);
  assert.ok(res.diagnostics.some((d) => d.code === 'no-aftercare' && d.severity === 'warning'), 'Missing aftercare warning');
  assert.ok(res.diagnostics.some((d) => d.code === 'forbidden-method' && d.quickFix.replaceText === 'slidein'), '.append -> .slidein');
  assert.ok(res.diagnostics.some((d) => d.code === 'premature-climax'), 'Code after climax must be flagged');
}

// 6. runner.js package resolution and terminal quoting
{
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lust-runner-'));
  try {
    const pkgDir = path.join(tmpDir, 'lustyx');
    fs.mkdirSync(pkgDir);
    fs.writeFileSync(path.join(pkgDir, '__init__.py'), '__version__ = "0.1.3"\n', 'utf8');
    fs.writeFileSync(path.join(pkgDir, '__main__.py'), 'from lustyx.cli import main\n', 'utf8');
    const scriptFile = path.join(tmpDir, 'test.lx');
    fs.writeFileSync(scriptFile, 'moan(1)\n', 'utf8');

    const pyName = process.platform === 'win32' ? 'python.exe' : 'python3';
    const fakePy = path.join(tmpDir, pyName);
    fs.writeFileSync(fakePy, '', 'utf8');

    const resolved = runner.resolvePythonRuntime({
      workspaceFolders: [tmpDir],
      targetFile: scriptFile,
      pythonPath: fakePy,
    });
    assert.strictEqual(resolved.ok, true);
    assert.deepStrictEqual(resolved.argsPrefix, ['-m', 'lustyx']);
    assert.strictEqual(resolved.packageRoot, tmpDir);

    const parts = runner.buildRunCommandParts(resolved, scriptFile, { quiet: true });
    assert.deepStrictEqual(parts, [fakePy, '-m', 'lustyx', '-q', scriptFile]);

    const psCmd = runner.formatTerminalCommand(parts, 'powershell', { pythonPath: resolved.packageRoot });
    assert.ok(psCmd.includes('$env:PYTHONPATH'), 'PowerShell command must set PYTHONPATH');

    const posixCmd = runner.formatTerminalCommand(parts, 'posix', { pythonPath: resolved.packageRoot });
    assert.ok(posixCmd.includes('PYTHONPATH='), 'POSIX command must set PYTHONPATH');

    assert.strictEqual(runner.detectShellKind('/usr/bin/fish'), 'fish');
    const fishCmd = runner.formatTerminalCommand(parts, 'fish', { pythonPath: resolved.packageRoot });
    assert.ok(!fishCmd.includes('${PYTHONPATH:+'), 'fish command must not use bash parameter expansion');
    assert.ok(fishCmd.includes('env PYTHONPATH='), 'fish command must set PYTHONPATH safely');

    const launcherPath = path.join(VSCODE_DIR, 'py_launcher.py');
    const crPyCmd = runner.buildCodeRunnerExecutorCommand(resolved, {
      launcherPath,
      pythonPath: fakePy,
      quiet: true,
      extraArgs: ['--no-limits'],
    });
    assert.ok(crPyCmd.includes('-X utf8 -u'), 'Code Runner Python cmd must enforce UTF-8 unbuffered');
    assert.ok(crPyCmd.includes('py_launcher.py'), 'Code Runner Python cmd must invoke py_launcher.py');
    assert.ok(crPyCmd.includes(' -q --no-limits'), 'Code Runner cmd must forward quiet and extraArgs');

    const crExePathCmd = runner.buildCodeRunnerExecutorCommand({
      ok: true,
      mode: 'executable',
      executable: 'C:\\Lustyx\\bin\\lustyx.exe',
      source: 'path',
    });
    assert.strictEqual(crExePathCmd, 'lustyx');

    const crExeSpacedCmd = runner.buildCodeRunnerExecutorCommand(
      {
        ok: true,
        mode: 'executable',
        executable: 'C:\\Program Files\\Lustyx\\lustyx.exe',
        source: 'setting',
      },
      { platform: 'win32' }
    );
    assert.strictEqual(crExeSpacedCmd, '"C:\\Program Files\\Lustyx\\lustyx.exe"');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// 6b. Parser error recovery (no infinite loop) & raw string backslash diag deduplication & analyzer precision fixes
{
  for (const broken of ['}', 'touch x = 1; )', 'foreplay { probe hard { moan(1) } ) }']) {
    const parsed = parser.parseLustyx(broken);
    assert.ok(parsed.diagnostics.length > 0, `Broken code should report diagnostics cleanly: ${broken}`);
  }

  const rawEnd = parser.parseLustyx('touch s = r"abc\\');
  assert.strictEqual(rawEnd.diagnostics.length, 1, 'Unterminated raw string ending in backslash must emit 1 diag');

  const invConst = analyzer.analyzeDocument('invite "std/pleasure" as p\nforeplay { p = 1 } aftercare\n');
  assert.ok(invConst.diagnostics.some((d) => d.code === 'chastity-violation'), 'invite alias must be chastity');

  const userMethods = analyzer.analyzeDocument([
    'role Cache {',
    '    exposed pose get(k) { climax k }',
    '    exposed pose clear() {}',
    '}',
    'foreplay {',
    '    touch c = Cache()',
    '    moan(c.get("a"))',
    '    c.clear()',
    '} aftercare',
  ].join('\n'));
  assert.ok(!userMethods.diagnostics.some((d) => d.code === 'forbidden-method'), 'User role methods must not trigger forbidden-method');

  const topExec = analyzer.analyzeDocument('moan(1)\n');
  assert.ok(topExec.diagnostics.some((d) => d.code === 'syntax-error'), 'Top-level executable statement outside foreplay must report syntax error');

  const dupForeplay = analyzer.analyzeDocument('foreplay { moan(1) } aftercare\nforeplay { moan(2) } aftercare\n');
  assert.ok(dupForeplay.diagnostics.some((d) => d.code === 'syntax-error'), 'Duplicate foreplay must report syntax error');

  const nestedForeplay = analyzer.analyzeDocument('foreplay { foreplay { moan(1) } aftercare } aftercare\n');
  assert.ok(nestedForeplay.diagnostics.some((d) => d.code === 'syntax-error'), 'Nested foreplay must report syntax error');

  const lockedInForeplay = analyzer.analyzeDocument('foreplay { locked touch x = 1 } aftercare\n');
  assert.ok(lockedInForeplay.diagnostics.some((d) => d.code === 'syntax-error'), 'locked inside foreplay must report syntax error');

  const fpClimaxOk = parser.parseLustyx('foreplay { climax 0 } aftercare\n');
  assert.strictEqual(fpClimaxOk.diagnostics.length, 0, 'climax inside foreplay must parse cleanly');

  const fpClimaxPremature = analyzer.analyzeDocument('foreplay { climax 0\nmoan(1) } aftercare\n');
  assert.ok(fpClimaxPremature.diagnostics.some((d) => d.code === 'premature-climax'), 'Code after climax in foreplay must flag premature-climax');

  const undefMut = analyzer.analyzeDocument('foreplay {\n  unknown += 1\n  unknown harder\n} aftercare\n');
  assert.strictEqual(undefMut.diagnostics.filter((d) => d.code === 'undefined-identifier').length, 2);

  // 2-pass declaration hoisting: mutual recursion & forward role instantiation
  const mutualRec = analyzer.analyzeDocument([
    'pose ping(n) {',
    '    probe n <= 0 { climax 0 }',
    '    climax pong(n - 1)',
    '}',
    'pose pong(n) {',
    '    climax ping(n - 1)',
    '}',
    'pose make_hero() {',
    '    climax Hero("Aria")',
    '}',
    'role Hero {',
    '    exposed touch name = "Guest"',
    '}',
    'foreplay {',
    '    moan(make_hero().name)',
    '} aftercare',
  ].join('\n'));
  assert.strictEqual(
    mutualRec.diagnostics.filter((d) => d.code === 'undefined-identifier').length,
    0,
    `2-pass analyzer must allow mutual recursion and forward roles: ${JSON.stringify(mutualRec.diagnostics)}`
  );

  // New ergonomic syntax: pose, callable casts, arrow lambdas, range shorthand
  const modernSyntax = analyzer.analyzeDocument([
    'contract Greeter {',
    '    exposed pose hi(who)',
    '}',
    'role Bot binds Greeter {',
    '    exposed pose hi(who) {',
    '        climax "hi " + String(who)',
    '    }',
    '}',
    'pose double_all(xs) {',
    '    climax xs.dressup(x -> x * 2).seduce((x) -> x > 2)',
    '}',
    'foreplay {',
    '    touch a = edging 5',
    '    touch b = till 5 pace 2',
    '    touch c = 1 till 5',
    '    touch f = () -> 42',
    '    touch n = Number("10")',
    '    moan(double_all(a), f(), n, Bot().hi(b))',
    '    caress i in edging 5 { moan(i) }',
    '    caress j in till 3 { moan(j) }',
    '} aftercare',
  ].join('\n'));
  assert.strictEqual(
    modernSyntax.diagnostics.length,
    0,
    `Modern syntax (pose, as, arrow, till, edging N) must analyze cleanly: ${JSON.stringify(modernSyntax.diagnostics)}`
  );

  // Removed v0.1.3 legacy keywords are now regular identifiers and invalid as syntax
  for (const removedKw of ['all_the_way', 'roleplay_as', 'position', 'one_night', 'tease', 'rough']) {
    assert.strictEqual(Object.prototype.hasOwnProperty.call(lang.KEYWORDS, removedKw), false, `${removedKw} must not be in KEYWORDS`);
    const asVar = analyzer.analyzeDocument(`foreplay { touch ${removedKw} = 1; moan(${removedKw}) } aftercare\n`);
    assert.strictEqual(asVar.diagnostics.length, 0, `${removedKw} should be usable as a regular identifier: ${JSON.stringify(asVar.diagnostics)}`);
  }
  const removedSyntaxCases = [
    'position old_fn(x) { climax x }',
    'foreplay { touch a = (1 all_the_way 5) } aftercare',
    'foreplay { touch b = (all_the_way 3) } aftercare',
    'foreplay { touch c = ("42" roleplay_as Number) } aftercare',
    'foreplay { touch d = (one_night(x) -> x + 1) } aftercare',
    'foreplay { touch e = ("42" as Number) } aftercare',
    'foreplay { tease hard { moan(1) } } aftercare',
    'foreplay { probe hard { moan(1) } rough { moan(2) } } aftercare',
    'foreplay { fantasy 1 { rough { moan(1) } } } aftercare',
  ];
  for (const legacyCode of removedSyntaxCases) {
    const res = analyzer.analyzeDocument(legacyCode);
    assert.ok(res.diagnostics.some((d) => d.code === 'syntax-error'), `Legacy syntax must fail in v0.1.3: ${legacyCode}`);
    assert.ok(!res.diagnostics.some((d) => d.code === 'deprecated-keyword'), `No deprecated-keyword warnings expected in v0.1.3: ${legacyCode}`);
  }

  const tillAsVar = analyzer.analyzeDocument('foreplay { touch till = 1 } aftercare\n');
  assert.ok(tillAsVar.diagnostics.some((d) => d.code === 'syntax-error'), 'till is a reserved keyword');
  const poseAsVar = analyzer.analyzeDocument('foreplay { touch pose = 1 } aftercare\n');
  assert.ok(poseAsVar.diagnostics.some((d) => d.code === 'syntax-error'), 'pose is a reserved keyword');

  // Completion guard helpers: comments (EOL & unclosed), strings (including m"..." interpolation), decl positions
  const commentSrc = 'touch x = 1 // comment';
  const cMasked = analyzer.maskCode(commentSrc);
  assert.strictEqual(analyzer.isOffsetInComment(cMasked.commentRanges, commentSrc.length), true, 'EOL of // comment must be inside comment');
  assert.strictEqual(analyzer.isOffsetInComment(cMasked.commentRanges, commentSrc.indexOf('//') + 2), true, 'Right after // must be inside comment');
  assert.strictEqual(analyzer.isOffsetInComment(cMasked.commentRanges, commentSrc.indexOf('//')), false, 'Before // must be outside comment');

  const closedBlockSrc = '/* hi */ touch a = 1';
  const cbMasked = analyzer.maskCode(closedBlockSrc);
  assert.strictEqual(analyzer.isOffsetInComment(cbMasked.commentRanges, closedBlockSrc.indexOf('*/') + 2), false, 'Right after closed */ must be outside comment');
  assert.strictEqual(analyzer.isOffsetInComment(cbMasked.commentRanges, closedBlockSrc.indexOf('hi')), true, 'Inside /* hi */ must be inside comment');

  const unclosedBlockSrc = '/* typing';
  const ubMasked = analyzer.maskCode(unclosedBlockSrc);
  assert.strictEqual(analyzer.isOffsetInComment(ubMasked.commentRanges, unclosedBlockSrc.length), true, 'EOL of unclosed /* must be inside comment');

  const moanSrc = 'touch s = m"val={x.depth()} end"';
  const mMasked = analyzer.maskCode(moanSrc);
  assert.strictEqual(analyzer.isOffsetInString(mMasked.stringRanges, moanSrc.indexOf('val')), true, 'Text part of moan-string is inside string');
  assert.strictEqual(analyzer.isOffsetInString(mMasked.stringRanges, moanSrc.indexOf('x.depth')), false, 'Interpolation {expr} of moan-string must allow completion');
  assert.strictEqual(analyzer.isOffsetInString(mMasked.stringRanges, moanSrc.indexOf('end')), true, 'Trailing text part of moan-string is inside string');

  assert.strictEqual(analyzer.isDeclarationNamePosition('    touch '), true);
  assert.strictEqual(analyzer.isDeclarationNamePosition('    touch my_v'), true);
  assert.strictEqual(analyzer.isDeclarationNamePosition('    pose '), true);
  assert.strictEqual(analyzer.isDeclarationNamePosition('    caress i, '), true);
  assert.strictEqual(analyzer.isDeclarationNamePosition('    touch x = '), false);
  assert.strictEqual(analyzer.isDeclarationNamePosition('    moan('), false);

  // Callable Type inference + arrow lambda precedence / empty block () -> {} vs () -> ({})
  const typeCallDoc = 'foreplay {\n    touch n = Number("42")\n    touch s = String(n)\n} aftercare\n';
  const typeCallInfo = analyzer.analyzeDocument(typeCallDoc);
  assert.strictEqual(typeCallInfo.variables.find((v) => v.name === 'n').inferredType, 'Number');
  assert.strictEqual(typeCallInfo.variables.find((v) => v.name === 's').inferredType, 'String');

  const emptyBlkParsed = parser.parseLustyx('foreplay { touch f = () -> {} } aftercare\n');
  assert.strictEqual(emptyBlkParsed.diagnostics.length, 0);
  const emptyBlkExpr = emptyBlkParsed.ast.body[0].body[0].value;
  assert.strictEqual(emptyBlkExpr.type, 'OneNightExpr');
  assert.strictEqual(emptyBlkExpr.isBlock, true);

  const emptyDictParsed = parser.parseLustyx('foreplay { touch f = () -> ({}) } aftercare\n');
  assert.strictEqual(emptyDictParsed.diagnostics.length, 0);
  const emptyDictExpr = emptyDictParsed.ast.body[0].body[0].value;
  assert.strictEqual(emptyDictExpr.type, 'OneNightExpr');
  assert.strictEqual(emptyDictExpr.isBlock, false);
  assert.strictEqual(emptyDictExpr.body.type, 'DictExpr');

  const badLambdaPostfix = parser.parseLustyx('foreplay { moan(x -> { climax x + 1 }(5)) } aftercare\n');
  assert.ok(badLambdaPostfix.diagnostics.some((d) => d.code === 'syntax-error'), 'Unparenthesized lambda block call must be a syntax error');

  const newBranchRes = analyzer.analyzeDocument([
    'foreplay {',
    '  touch x = 1',
    '  probe x == 1 {',
    '    moan(1)',
    '  } deny probe x == 2 {',
    '    moan(2)',
    '  } deny {',
    '    moan(3)',
    '  }',
    '  fantasy x {',
    '    scene 1 { moan(1) }',
    '    deny { moan(2) }',
    '  }',
    '} aftercare',
  ].join('\n'));
  assert.strictEqual(newBranchRes.diagnostics.length, 0, 'probe/deny should produce zero diagnostics');

  // E2 & E3: caress duplicate/reserved loop vars and duplicate contract methods
  const dupCaress = analyzer.analyzeDocument('foreplay { caress x, x in [1, 2] { moan(x) } } aftercare\n');
  assert.ok(dupCaress.diagnostics.some((d) => d.code === 'syntax-error'), 'Duplicate caress loop variables must be a syntax error');
  const reservedCaress = analyzer.analyzeDocument('foreplay { caress Number in [] { moan(Number) } } aftercare\n');
  assert.ok(reservedCaress.diagnostics.some((d) => d.code === 'chastity-violation'), 'Reserved type name in caress must be a chastity violation');
  const dupContract = analyzer.analyzeDocument('contract C {\n  pose f(a)\n  pose f(a, b)\n}\n');
  assert.ok(dupContract.diagnostics.some((d) => d.code === 'syntax-error'), 'Duplicate contract method must be a syntax error');

  // obey & contract diagnostics + caller-scoped static locked visibility
  const obeyNoParent = analyzer.analyzeDocument('role R { obey exposed pose f() {} }\n');
  assert.ok(obeyNoParent.diagnostics.some((d) => d.code === 'disobedience'), 'obey without parent must report disobedience');
  const obeyLocked = analyzer.analyzeDocument('dom role P { exposed pose f() {} }\nrole C sub P { locked obey pose f() {} }\n');
  assert.ok(obeyLocked.diagnostics.some((d) => d.code === 'disobedience'), 'locked obey must report disobedience');

  const inheritedContractOk = analyzer.analyzeDocument('contract C { pose m(a) }\ndom role P binds C { exposed pose m(a) {} }\nrole Child sub P {}\n');
  assert.strictEqual(inheritedContractOk.diagnostics.length, 0, 'Inherited contract satisfied by parent should have zero diagnostics');
  const inheritedContractFail = analyzer.analyzeDocument('contract C { pose m(a) }\ndom role P binds C {}\nrole Child sub P {}\n');
  assert.strictEqual(inheritedContractFail.diagnostics.filter((d) => d.code === 'contract-breach').length, 2, 'Both P and Child must report contract-breach');

  const staticContractFail = analyzer.analyzeDocument('contract C { pose m(a) }\nrole R binds C { freeuse exposed pose m(a) {} }\n');
  assert.ok(staticContractFail.diagnostics.some((d) => d.code === 'contract-breach'), 'freeuse method must not satisfy instance contract');

  const arityFail = analyzer.analyzeDocument('contract C { pose m(a) }\nrole R binds C { exposed pose m(a, b) {} }\n');
  assert.ok(arityFail.diagnostics.some((d) => d.code === 'contract-breach'), 'Arity mismatch must report contract-breach');
  const arityOk = analyzer.analyzeDocument('contract C { pose m(a) }\nrole R binds C { exposed pose m(a, b = 1) {} }\n');
  assert.strictEqual(arityOk.diagnostics.length, 0, 'Optional extra param must satisfy contract');

  const staticLockedInfo = analyzer.analyzeDocument('role MyRole {\n  locked freeuse touch secret = 1\n  locked freeuse pose helper() { climax secret }\n}\n');
  const ownStatic = analyzer.getRoleMembers(staticLockedInfo, 'MyRole', 'static', 'MyRole');
  assert.ok(ownStatic.fields.some((f) => f.name === 'secret') && ownStatic.methods.some((m) => m.name === 'helper'), 'Caller class static access must include own locked freeuse members');
  const extStatic = analyzer.getRoleMembers(staticLockedInfo, 'MyRole', 'static', null);
  assert.ok(!extStatic.fields.some((f) => f.name === 'secret') && !extStatic.methods.some((m) => m.name === 'helper'), 'External static access must hide locked freeuse members');
}

// 6c. AUDIT v1.2.2 regression checks (V1-V4, V6-V9)
{
  // V1: offset-0 pose/foreplay params and locals must not be marked isTopLevel
  const v1Pose = analyzer.analyzeDocument('pose greet(who) {\n  touch local_msg = "hi"\n  climax local_msg\n}');
  assert.strictEqual(v1Pose.variables.find((v) => v.name === 'who').isTopLevel, false);
  assert.strictEqual(v1Pose.variables.find((v) => v.name === 'local_msg').isTopLevel, false);

  const v1Fp = analyzer.analyzeDocument('foreplay {\n  touch fp_local = 1\n} aftercare');
  assert.strictEqual(v1Fp.variables.find((v) => v.name === 'fp_local').isTopLevel, false);

  const v1Top = analyzer.analyzeDocument('touch real_top = 1\nforeplay { moan(real_top) } aftercare');
  assert.strictEqual(v1Top.variables.find((v) => v.name === 'real_top').isTopLevel, true);

  // V2: foreplay runs after all top-level decls and reuses root scope
  const v2Fp = analyzer.analyzeDocument(
    'foreplay {\n  moan(APP_NAME)\n  moan(pleasure.PI)\n} aftercare\nchastity APP_NAME = "Lustyx"\ninvite "std/pleasure" as pleasure'
  );
  assert.strictEqual(
    v2Fp.diagnostics.filter((d) => d.code === 'undefined-identifier').length,
    0,
    `Declarations after foreplay must be visible inside foreplay: ${JSON.stringify(v2Fp.diagnostics)}`
  );

  const v2Fn = analyzer.analyzeDocument('chastity X = 1\nforeplay {\n  touch X = 2\n} aftercare');
  assert.ok(
    v2Fn.diagnostics.some((d) => d.code === 'chastity-violation'),
    'Redeclaring top-level chastity inside foreplay must report chastity-violation'
  );

  // V3: valid v1.2.2 code must produce 0 diagnostics
  for (const [label, src] of [
    ['unary --5 & 1--2', 'foreplay {\n  touch a = --5\n  touch b = 1--2\n  moan(a, b)\n} aftercare'],
    ['foreign keyword as var', 'foreplay {\n  touch class = 10\n  touch var = 20\n  touch null = 30\n  class\n  moan(class + var + null)\n} aftercare'],
    ['non-root builtin shadowing', 'pose foo() {\n  touch moan = 1\n  climax moan\n}\nrole R {\n  exposed touch taste = 1\n  exposed pose bump() { taste = 2 }\n}\nforeplay { moan(foo(), R(1).taste) } aftercare'],
    ['user-defined print/len', 'pose print(x) { moan(x) }\npose len(x) { climax x.depth() }\nforeplay {\n  print(len([1, 2]))\n} aftercare'],
    ['unknown receiver .get()/.clear()', 'role Box {\n  exposed pose get() { climax 1 }\n  exposed pose clear() { climax 0 }\n}\npose use_box(b) {\n  moan(b.get(), b.clear())\n}\nforeplay { use_box(Box()) } aftercare'],
  ]) {
    const r = analyzer.analyzeDocument(src);
    assert.strictEqual(r.diagnostics.length, 0, `V3 (${label}) expected 0 diags, got: ${JSON.stringify(r.diagnostics)}`);
  }

  // V4: WindowsApps stub skipped in favor of py.exe, and POSIX PYTHONPATH separator on win32 vs linux
  const tmpWin = fs.mkdtempSync(path.join(os.tmpdir(), 'lust-win-stub-'));
  try {
    const stubDir = path.join(tmpWin, 'Microsoft', 'WindowsApps');
    const realDir = path.join(tmpWin, 'Launcher');
    const pkgDir = path.join(tmpWin, 'lustyx');
    fs.mkdirSync(stubDir, { recursive: true });
    fs.mkdirSync(realDir, { recursive: true });
    fs.mkdirSync(pkgDir, { recursive: true });
    fs.writeFileSync(path.join(pkgDir, '__init__.py'), '__version__ = "0.1.3"\n', 'utf8');
    fs.writeFileSync(path.join(pkgDir, '__main__.py'), 'from lustyx.cli import main\n', 'utf8');
    fs.writeFileSync(path.join(stubDir, 'python.exe'), '', 'utf8');
    fs.writeFileSync(path.join(realDir, 'py.exe'), '', 'utf8');
    const scriptFile = path.join(tmpWin, 'a.lx');
    fs.writeFileSync(scriptFile, 'foreplay {} aftercare\n', 'utf8');
    const resWin = runner.resolvePythonRuntime({
      platform: 'win32',
      env: { PATH: `${stubDir};${realDir}` },
      workspaceFolders: [tmpWin],
      targetFile: scriptFile,
    });
    assert.strictEqual(resWin.ok, true);
    assert.ok(
      resWin.executable.toLowerCase().endsWith('py.exe'),
      `Expected py.exe instead of WindowsApps stub, got: ${resWin.executable}`
    );

    const posixWin = runner.formatTerminalCommand(['python', '-m', 'lustyx'], 'posix', {
      platform: 'win32',
      pythonPath: 'C:\\Lustyx',
    });
    assert.ok(posixWin.includes('${PYTHONPATH:+;$PYTHONPATH}'), `Expected ';' separator on win32 Git Bash: ${posixWin}`);

    const posixLinux = runner.formatTerminalCommand(['python3', '-m', 'lustyx'], 'posix', {
      platform: 'linux',
      pythonPath: '/opt/lustyx',
    });
    assert.ok(posixLinux.includes('${PYTHONPATH:+:$PYTHONPATH}'), `Expected ':' separator on linux: ${posixLinux}`);
  } finally {
    fs.rmSync(tmpWin, { recursive: true, force: true });
  }

  // V6: inferExpressionType handles type calls and chained calls
  const emptyInfo = analyzer.analyzeDocument('');
  assert.strictEqual(analyzer.inferExpressionType('String(123)', emptyInfo, 0), 'String');
  assert.strictEqual(analyzer.inferExpressionType('harem([1, 2]).lineup()', emptyInfo, 0), 'List');
  assert.strictEqual(analyzer.inferExpressionType('orgy(2).finish()', emptyInfo, 0), 'List');
  assert.strictEqual(analyzer.inferExpressionType('m"a,b".tear(",")', emptyInfo, 0), 'List');

  // V7: reserved names rejected in pose/contract/from invite as/punish/params; intimate override hides parent exposed
  const v7a = analyzer.analyzeDocument(
    'pose String(List) {}\ncontract Dict {}\nfrom "std/pleasure" invite PI as Number\nforeplay {\n  beg { spank 1 } punish (Bool) {}\n} aftercare'
  );
  assert.strictEqual(
    v7a.diagnostics.filter((d) => d.code === 'chastity-violation').length,
    5,
    `Expected 5 chastity-violation diags for reserved names, got: ${JSON.stringify(v7a.diagnostics)}`
  );

  const v7b = analyzer.analyzeDocument([
    'contract Greeter { exposed pose hi() }',
    'dom role Base { exposed pose hi() { moan("hi") } }',
    'role Child sub Base binds Greeter {',
    '  intimate obey pose hi() { moan("secret") }',
    '}',
    'foreplay { touch c = Child() } aftercare',
  ].join('\n'));
  assert.ok(v7b.diagnostics.some((d) => d.code === 'contract-breach'), 'intimate override must trigger contract-breach');
  assert.strictEqual(
    analyzer.getRoleMembers(v7b, 'Child', 'external').methods.length,
    0,
    'intimate override must hide parent exposed method externally'
  );

  // V8: nested moan-string masking
  const v8 = analyzer.analyzeDocument('foreplay {\n  touch s = m"outer: {m"inner: {"if"}"}"\n  moan(s)\n} aftercare');
  assert.strictEqual(v8.diagnostics.length, 0, `Nested moan-string must not emit false diag: ${JSON.stringify(v8.diagnostics)}`);

  // V9: sibling branch variable scope isolation
  const v9Probe = 'foreplay {\n  probe hard {\n    touch a = 1\n  } deny {\n    moan(a)\n  }\n} aftercare';
  const v9ProbeInfo = analyzer.analyzeDocument(v9Probe);
  assert.strictEqual(analyzer.resolveVariableAt(v9ProbeInfo, 'a', v9Probe.indexOf('moan(a)') + 5), null);

  const v9Fantasy = 'foreplay {\n  fantasy 1 {\n    scene 1 { touch f = 1 }\n    deny { moan(f) }\n  }\n} aftercare';
  const v9FantasyInfo = analyzer.analyzeDocument(v9Fantasy);
  assert.strictEqual(analyzer.resolveVariableAt(v9FantasyInfo, 'f', v9Fantasy.indexOf('moan(f)') + 5), null);

  const v9Beg = 'foreplay {\n  beg {\n    touch b = 1\n  } soothe {\n    moan(b)\n  }\n} aftercare';
  const v9BegInfo = analyzer.analyzeDocument(v9Beg);
  assert.strictEqual(analyzer.resolveVariableAt(v9BegInfo, 'b', v9Beg.indexOf('moan(b)') + 5), null);
}

// 7. Browser bundle (web/dist/playground/vendor/lustyx-lang.js) load check if built
const bundlePath = path.join(REPO_ROOT, 'web', 'dist', 'playground', 'vendor', 'lustyx-lang.js');
if (fs.existsSync(bundlePath)) {
  const bundleSrc = fs.readFileSync(bundlePath, 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(bundleSrc, sandbox);
  assert.ok(sandbox.window.LustyxLang, 'Browser bundle must attach window.LustyxLang');
  assert.strictEqual(Object.keys(sandbox.window.LustyxLang.KEYWORDS).length, 46);
  const bRes = sandbox.window.LustyxLang.analyzeDocument('foreplay { moan(1) } aftercare');
  assert.strictEqual(bRes.diagnostics.length, 0);
}

// 8. v1.2.3 Audit Regressions (I3, I4, V1-V6)
{
  // I3: same-name field & method in the same role
  const i3Inst = analyzer.analyzeDocument('role R { exposed touch f = 1\n exposed pose f() { climax 2 } }\nforeplay {} aftercare');
  assert.ok(i3Inst.diagnostics.some((d) => d.code === 'syntax-error'), 'same-name instance field/method must error');
  const i3Static = analyzer.analyzeDocument('role R { freeuse exposed pose f() { climax 2 }\n freeuse exposed touch f = 1 }\nforeplay {} aftercare');
  assert.ok(i3Static.diagnostics.some((d) => d.code === 'syntax-error'), 'same-name static field/method must error');

  // I4: parenthesized assignment / harder rejected; grouped receiver allowed
  const i4a = analyzer.analyzeDocument('foreplay { touch x = 1; (x) = 2 } aftercare');
  assert.ok(i4a.diagnostics.some((d) => d.code === 'syntax-error'), '(x) = 2 must error');
  const i4b = analyzer.analyzeDocument('foreplay { touch x = 1; (x) harder } aftercare');
  assert.ok(i4b.diagnostics.some((d) => d.code === 'syntax-error'), '(x) harder must error');
  const i4c = analyzer.analyzeDocument('foreplay { touch a = [1]; (a)[0] = 2 } aftercare');
  assert.strictEqual(i4c.diagnostics.length, 0, `(a)[0] = 2 must pass, got: ${JSON.stringify(i4c.diagnostics)}`);

  // V1: importsByAlias & functionsByName exposed on analyzeDocument() result
  const v1Src = 'invite "std/afterglow" as g\ninvite "std/session" as s\ninvite "std/smut" as smut\nforeplay {\n  g.moment().\n}\n';
  const v1Info = analyzer.analyzeDocument(v1Src);
  assert.ok(v1Info.importsByAlias instanceof Map, 'importsByAlias must be exposed');
  assert.ok(v1Info.functionsByName instanceof Map, 'functionsByName must be exposed');
  const v1Dot = v1Src.indexOf('g.moment().') + 'g.moment()'.length;
  assert.strictEqual(analyzer.inferExpressionType('g.moment()', v1Info, v1Dot), 'Dict');
  assert.strictEqual(analyzer.inferExpressionType('s.args()', v1Info, v1Dot), 'List');
  assert.strictEqual(analyzer.inferExpressionType('smut.devour("a.txt")', v1Info, v1Dot), 'String');
  assert.strictEqual(analyzer.inferExpressionType('smut.readpages("a.txt")', v1Info, v1Dot), 'List');
  assert.strictEqual(analyzer.inferExpressionType('smut.exists("a.txt")', v1Info, v1Dot), 'Bool');
  assert.strictEqual(analyzer.inferExpressionType('smut.size("a.txt")', v1Info, v1Dot), 'Number');
  assert.strictEqual(analyzer.inferExpressionType('g.stamp()', v1Info, v1Dot), 'String');

  // V2: isTopLevel tracked on functions, roles, and contracts
  const v2Info = analyzer.analyzeDocument([
    'pose outer() {',
    '  pose inner_fn() { climax 1 }',
    '  role InnerRole { exposed touch x = 1 }',
    '  contract InnerContract { exposed pose m() }',
    '  climax inner_fn()',
    '}',
    'role TopRole {}',
    'contract TopContract { exposed pose m() }',
    'foreplay { touch _ = outer() } aftercare',
  ].join('\n'));
  assert.strictEqual(v2Info.functions.find((f) => f.name === 'outer').isTopLevel, true);
  assert.strictEqual(v2Info.functions.find((f) => f.name === 'inner_fn').isTopLevel, false);
  assert.strictEqual(v2Info.roles.find((r) => r.name === 'TopRole').isTopLevel, true);
  assert.strictEqual(v2Info.roles.find((r) => r.name === 'InnerRole').isTopLevel, false);
  assert.strictEqual(v2Info.contracts.find((c) => c.name === 'TopContract').isTopLevel, true);
  assert.strictEqual(v2Info.contracts.find((c) => c.name === 'InnerContract').isTopLevel, false);

  // V3: no block-level hoisting inside foreplay/functions; top-level mutual recursion & self-recursion still pass
  const v3Bad = analyzer.analyzeDocument('foreplay {\n  forward_fn()\n  pose forward_fn() { moan(1) }\n} aftercare');
  assert.ok(v3Bad.diagnostics.some((d) => d.code === 'undefined-identifier'), 'forward call inside foreplay must warn');
  const v3Good = analyzer.analyzeDocument([
    'pose a(n) { probe n <= 0 { climax 0 }; climax b(n - 1) }',
    'pose b(n) { climax a(n) }',
    'foreplay {',
    '  pose fact(n) { probe n <= 1 { climax 1 }; climax n * fact(n - 1) }',
    '  moan(a(2), fact(3))',
    '} aftercare',
  ].join('\n'));
  assert.strictEqual(v3Good.diagnostics.length, 0, `Expected no diagnostics for valid recursion: ${JSON.stringify(v3Good.diagnostics)}`);

  // V4: extractReceiverExpression supports Dict literals
  const v4Src = '{"a": 1}.';
  const v4Info = analyzer.analyzeDocument(v4Src);
  const v4Recv = analyzer.extractReceiverExpression(v4Src, v4Info.masked, v4Src.length - 1);
  assert.strictEqual(v4Recv, '{"a": 1}');
  assert.strictEqual(analyzer.inferExpressionType(v4Recv, v4Info, v4Src.length - 1), 'Dict');

  // V5: RoleDecl validates parentExpr and contractExprs
  const v5Info = analyzer.analyzeDocument('role Child sub MissingDom binds MissingContract {}\nforeplay { touch c = Child() } aftercare');
  const v5Undef = v5Info.diagnostics.filter((d) => d.code === 'undefined-identifier');
  assert.strictEqual(v5Undef.length, 2, `Expected 2 undefined-identifier diags, got: ${JSON.stringify(v5Info.diagnostics)}`);

  // V6: PowerShell & CMD PYTHONPATH deduplication guard
  const psDedup = runner.formatTerminalCommand(['python', '-m', 'lustyx', 'a.lx'], 'powershell', { pythonPath: 'C:\\Lustyx' });
  assert.ok(psDedup.includes('-contains'), `PowerShell command must guard duplicate PYTHONPATH: ${psDedup}`);
  const cmdDedup = runner.formatTerminalCommand(['python', '-m', 'lustyx', 'a.lx'], 'cmd', { pythonPath: 'C:\\Lustyx' });
  assert.ok(cmdDedup.includes('findstr'), `CMD command must guard duplicate PYTHONPATH: ${cmdDedup}`);

  // V8: CMD PYTHONPATH quotes echo target & Code Runner quotes $ / ; args
  const cmdSafe = runner.formatTerminalCommand(['python', '-m', 'lustyx', 'a.lx'], 'cmd', { pythonPath: 'C:\\Work (dev)\\Lustyx' });
  assert.ok(cmdSafe.includes('echo ";%PYTHONPATH%;"'), `CMD command must quote echo target: ${cmdSafe}`);
  assert.ok(cmdSafe.includes('findstr'), `CMD command must keep findstr dedup: ${cmdSafe}`);
  const crQuoted = runner.buildCodeRunnerExecutorCommand(
    { ok: true, mode: 'executable', executable: 'C:\\Lustyx\\lustyx.exe', source: 'path' },
    { platform: 'win32', extraArgs: ['--tag=$foo', 'a;b'] }
  );
  assert.ok(crQuoted.includes('"--tag=$foo"'), `Code Runner must quote $ args: ${crQuoted}`);
  assert.ok(crQuoted.includes('"a;b"'), `Code Runner must quote ; args: ${crQuoted}`);

  // Semantics hardening checks (ASI, duplicate-declaration, leading-zero ints, non-associative comparison)
  const asiSep = parser.parseLustyx('foreplay {\n  touch a = 1\n  - 2\n  touch xs = [1, 2]\n  xs.stroke(x -> {\n    moan(x)\n    -1\n  })\n} aftercare');
  assert.strictEqual(asiSep.diagnostics.length, 0, `ASI separation should parse cleanly: ${JSON.stringify(asiSep.diagnostics)}`);
  assert.strictEqual(asiSep.ast.body[0].body.length, 4, 'Expected 4 statements in foreplay body (newline -2 must separate)');
  const strokeArg = asiSep.ast.body[0].body[3].expr.args[0];
  assert.strictEqual(strokeArg.body.length, 2, 'Block lambda inside parens must separate newline -1 as new stmt');

  const asiCont = parser.parseLustyx('foreplay {\n  touch a = 1 +\n    2\n  touch b = (1\n    + 2\n    - 3)\n  touch c = m"{1\n    + 2}"\n} aftercare');
  assert.strictEqual(asiCont.diagnostics.length, 0, `ASI continuation should parse cleanly: ${JSON.stringify(asiCont.diagnostics)}`);

  const dupVar = analyzer.analyzeDocument('foreplay {\n  touch x = 1\n  touch x = 2\n} aftercare');
  assert.ok(dupVar.diagnostics.some((d) => d.code === 'duplicate-declaration'), 'Expected duplicate-declaration for touch x; touch x');

  const dupPromo = analyzer.analyzeDocument('foreplay {\n  touch y = 1\n  chastity y = 2\n} aftercare');
  assert.ok(dupPromo.diagnostics.some((d) => d.code === 'duplicate-declaration'), 'Expected duplicate-declaration for touch y; chastity y');

  const constRole = analyzer.analyzeDocument('chastity R = 1\nrole R {}\nforeplay {} aftercare');
  assert.ok(constRole.diagnostics.some((d) => d.code === 'chastity-violation'), 'Expected chastity-violation for chastity R; role R');

  const badZero = parser.parseLustyx('foreplay { touch x = 010 } aftercare');
  assert.ok(badZero.diagnostics.length > 0, 'Expected leading-zero decimal integer error');
  const okZero = parser.parseLustyx('foreplay { touch x = 0; touch y = 0.5; touch z = 0o10; touch w = 0e5 } aftercare');
  assert.strictEqual(okZero.diagnostics.length, 0, `Valid zero literals should pass: ${JSON.stringify(okZero.diagnostics)}`);

  const badCmp = parser.parseLustyx('foreplay { touch a = 1 < 2 < 3 } aftercare');
  assert.ok(badCmp.diagnostics.length > 0, 'Expected non-associative < error');
  const badFits = parser.parseLustyx('foreplay { touch a = 1 fits Number fits Bool } aftercare');
  assert.ok(badFits.diagnostics.length > 0, 'Expected non-associative fits error');
  const okFits = parser.parseLustyx('foreplay { touch a = 1 fits Number == hard } aftercare');
  assert.strictEqual(okFits.diagnostics.length, 0, `fits followed by == should pass: ${JSON.stringify(okFits.diagnostics)}`);

  // runner.resolveExecutableRuntime discovers Windows Setup Wizard & install.ps1 default paths
  const tmpWinRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lustyx-win-paths-'));
  try {
    const fakeLocal = path.join(tmpWinRoot, 'LocalAppData');
    const fakePF = path.join(tmpWinRoot, 'ProgramFiles');
    const wizardUserExe = path.join(fakeLocal, 'Programs', 'Lustyx', 'bin', 'lustyx.exe');
    const scriptExe = path.join(fakeLocal, 'Lustyx', 'bin', 'lustyx.exe');
    const wizardAdminExe = path.join(fakePF, 'Lustyx', 'bin', 'lustyx.exe');

    fs.mkdirSync(path.dirname(wizardAdminExe), { recursive: true });
    fs.writeFileSync(wizardAdminExe, '');
    let found = runner.resolveExecutableRuntime({
      platform: 'win32',
      env: { PATH: '', Path: '', LOCALAPPDATA: fakeLocal, ProgramFiles: fakePF },
      workspaceFolders: [],
    });
    assert.strictEqual(found.ok, true);
    assert.strictEqual(found.executable, wizardAdminExe);

    fs.mkdirSync(path.dirname(scriptExe), { recursive: true });
    fs.writeFileSync(scriptExe, '');
    found = runner.resolveExecutableRuntime({
      platform: 'win32',
      env: { PATH: '', Path: '', LOCALAPPDATA: fakeLocal, ProgramFiles: fakePF },
      workspaceFolders: [],
    });
    assert.strictEqual(found.ok, true);
    assert.strictEqual(found.executable, scriptExe);

    fs.mkdirSync(path.dirname(wizardUserExe), { recursive: true });
    fs.writeFileSync(wizardUserExe, '');
    found = runner.resolveExecutableRuntime({
      platform: 'win32',
      env: { PATH: '', Path: '', LOCALAPPDATA: fakeLocal, ProgramFiles: fakePF },
      workspaceFolders: [],
    });
    assert.strictEqual(found.ok, true);
    assert.strictEqual(found.executable, wizardUserExe);
  } finally {
    fs.rmSync(tmpWinRoot, { recursive: true, force: true });
  }
}

// v1.3.1 Stage 2: V1-V6 unit checks & Python <-> JS differential cross-check
{
  const { spawnSync } = require('child_process');

  // V1: moan-string interpolation first char is NOT inside stringRanges for strict-end check,
  // and extension.js Hover no longer uses inclusiveEnd=true on stringRanges.
  const v1HoverSrc = 'touch x = 1\nforeplay { moan(m"hi {x}") } aftercare';
  const v1HoverInfo = analyzer.analyzeDocument(v1HoverSrc);
  const v1XOffset = v1HoverSrc.indexOf('{x}') + 1;
  assert.strictEqual(
    analyzer.isOffsetInString(v1HoverInfo.stringRanges, v1XOffset),
    false,
    'First char of moan-string interpolation must not be treated as inside string literal'
  );
  const extSrc = [
    path.join(VSCODE_DIR, 'extension.js'),
    ...fs.readdirSync(path.join(VSCODE_DIR, 'src')).filter((f) => f.endsWith('.js')).map((f) => path.join(VSCODE_DIR, 'src', f)),
  ].map((p) => fs.readFileSync(p, 'utf8')).join('\n');
  assert.ok(
    !extSrc.includes('isInRanges(docInfo.stringRanges, offset, true)'),
    'extension providers must not use inclusiveEnd=true on stringRanges'
  );

  // V2: hoisting parity (top-level pose deferred, RoleDecl/ContractDecl NOT hoisted)
  const v2LateConst = analyzer.analyzeDocument('pose greet() { moan(G) }\nchastity G = "hi"\nforeplay { greet() } aftercare');
  assert.strictEqual(v2LateConst.diagnostics.filter((d) => d.severity === 'error').length, 0, JSON.stringify(v2LateConst.diagnostics));
  const v2LateFpVar = analyzer.analyzeDocument('pose helper() { moan(secret) }\nforeplay { touch secret = 42; helper() } aftercare');
  assert.strictEqual(v2LateFpVar.diagnostics.filter((d) => d.severity === 'error').length, 0, JSON.stringify(v2LateFpVar.diagnostics));
  const v2EarlyRole = analyzer.analyzeDocument('touch x = Foo()\nrole Foo { exposed touch a = 1 }\nforeplay {} aftercare');
  assert.ok(v2EarlyRole.diagnostics.some((d) => d.code === 'undefined-identifier'), 'Forward role instantiation must flag undefined-identifier');

  // V3: self/master disallowed outside instance role context & freeuse cannot see instance fields
  const v3SelfOutside = analyzer.analyzeDocument('foreplay { moan(self) } aftercare');
  assert.ok(v3SelfOutside.diagnostics.some((d) => d.code === 'undefined-identifier'), 'self outside role must error');
  const v3StaticInst = analyzer.analyzeDocument('role A { exposed touch x = 1; freeuse pose f() { climax x } }\nforeplay {} aftercare');
  assert.ok(v3StaticInst.diagnostics.some((d) => d.code === 'undefined-identifier'), 'freeuse method referencing instance field must error');
  const v3StaticOk = analyzer.analyzeDocument('role A { freeuse exposed touch k = 1; freeuse pose f() { climax k } }\nforeplay { moan(A.f()) } aftercare');
  assert.strictEqual(v3StaticOk.diagnostics.filter((d) => d.severity === 'error').length, 0, JSON.stringify(v3StaticOk.diagnostics));

  // V4: shadowed local variable does not hijack references above its declaration
  const v4ShadowSrc = 'touch x = "hello"\npose foo() {\n  moan(x)\n  touch x = 123\n  moan(x)\n}\nforeplay { foo() } aftercare';
  const v4ShadowInfo = analyzer.analyzeDocument(v4ShadowSrc);
  const firstMoanX = v4ShadowSrc.indexOf('moan(x)') + 'moan('.length;
  const secondMoanX = v4ShadowSrc.lastIndexOf('moan(x)') + 'moan('.length;
  assert.strictEqual(analyzer.resolveVariableAt(v4ShadowInfo, 'x', firstMoanX).inferredType, 'String');
  assert.strictEqual(analyzer.resolveVariableAt(v4ShadowInfo, 'x', secondMoanX).inferredType, 'Number');

  // V5: subclass exposed member does not overwrite caller ancestor's own locked member
  const v5LockInfo = analyzer.analyzeDocument('dom role P { locked touch x = 1 }\nrole C sub P { exposed touch x = 2 }\nforeplay {} aftercare');
  const pView = analyzer.getRoleMembers(v5LockInfo, 'C', 'external', 'P').fields.find((f) => f.name === 'x');
  assert.ok(pView && pView.visibility === 'locked' && pView.declaredIn === 'P', `Expected P.locked x, got: ${JSON.stringify(pView)}`);
  const extView = analyzer.getRoleMembers(v5LockInfo, 'C', 'external', null).fields.find((f) => f.name === 'x');
  assert.ok(extView && extView.visibility === 'exposed' && extView.declaredIn === 'C', `Expected C.exposed x, got: ${JSON.stringify(extView)}`);

  // V6: shared resolveFunctionAt & resolveExportedFunction helpers respect scope & isTopLevel
  const v6Src = 'pose outer() {\n  pose inner() { climax 1 }\n  climax inner()\n}\nforeplay { moan(outer()) } aftercare';
  const v6Info = analyzer.analyzeDocument(v6Src);
  assert.strictEqual(analyzer.resolveExportedFunction(v6Info, 'inner'), null);
  assert.ok(analyzer.resolveExportedFunction(v6Info, 'outer'));
  assert.ok(analyzer.resolveFunctionAt(v6Info, 'inner', v6Src.indexOf('climax inner()')));
  assert.strictEqual(analyzer.resolveFunctionAt(v6Info, 'inner', v6Src.indexOf('foreplay')), null);

  // Differential cross-check against real Python interpreter when available
  const pyRt = runner.resolvePythonRuntime({ workspaceFolders: [REPO_ROOT] });
  if (pyRt.ok) {
    const mustPassCases = [
      ['pose-to-late-chastity', 'pose greet() { moan(G) }\nchastity G = "hi"\nforeplay { greet() } aftercare'],
      ['pose-to-foreplay-var', 'pose helper() { moan(secret) }\nforeplay { touch secret = 42; helper() } aftercare'],
      ['pose-to-later-role', 'pose make_hero() { climax Hero("Aria") }\nrole Hero { exposed touch name = "Guest" }\nforeplay { moan(make_hero().name) } aftercare'],
      ['mutual-recursion', 'pose a(n) { probe n <= 0 { climax 0 }; climax b(n - 1) }\npose b(n) { climax a(n) }\nforeplay { moan(a(2)) } aftercare'],
      ['valid-freeuse-static', 'role A { freeuse exposed touch k = 1; freeuse pose f() { climax k } }\nforeplay { moan(A.f()) } aftercare'],
      ['valid-self-and-master', 'dom role B { exposed pose hi() { climax "hi" } }\nrole S sub B { obey exposed pose hi() { climax master.hi() + self.tag }; exposed touch tag = "!" }\nforeplay { moan(S().hi()) } aftercare'],
      ['shadow-outer-before-inner', 'touch x = "hello"\npose foo() { moan(x); touch x = 123; moan(x) }\nforeplay { foo() } aftercare'],
      ['locked-parent-isolation', 'dom role P { locked touch x = 1; exposed pose get_p() { climax self.x } }\nrole C sub P { exposed touch x = 2 }\nforeplay { touch c = C(); moan(c.get_p(), c.x) } aftercare'],
    ];
    const mustFailCases = [
      ['forward-role-instantiation', 'touch x = Foo()\nrole Foo { exposed touch a = 1 }\nforeplay {} aftercare'],
      ['self-outside-role', 'foreplay { moan(self) } aftercare'],
      ['master-outside-role', 'foreplay { moan(master.hi()) } aftercare'],
      ['freeuse-sees-instance-field', 'role A { exposed touch x = 1; freeuse pose f() { climax x } }\nforeplay { moan(A.f()) } aftercare'],
      ['forward-call-in-foreplay', 'foreplay { fwd(); pose fwd() { moan(1) } } aftercare'],
      ['missing-sub-and-contract', 'role C sub MissingDom binds MissingContract {}\nforeplay {} aftercare'],
    ];

    const pyEnv = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', PYTHONPATH: pyRt.packageRoot || '' };
    const runPy = (code) =>
      spawnSync(pyRt.executable, [...pyRt.argsPrefix, '-'], {
        input: code,
        encoding: 'utf-8',
        cwd: REPO_ROOT,
        env: pyEnv,
        timeout: 10000,
      });

    for (const [label, code] of mustPassCases) {
      const res = runPy(code);
      assert.strictEqual(res.status, 0, `Differential mustPass '${label}' failed in Python: ${res.stderr}`);
      const diags = analyzer.analyzeDocument(code).diagnostics.filter((d) => d.severity === 'error');
      assert.strictEqual(diags.length, 0, `Differential mustPass '${label}' flagged JS errors: ${JSON.stringify(diags)}`);
    }
    for (const [label, code] of mustFailCases) {
      const res = runPy(code);
      assert.notStrictEqual(res.status, 0, `Differential mustFail '${label}' unexpectedly passed in Python`);
      const diags = analyzer.analyzeDocument(code).diagnostics.filter((d) => d.severity === 'error');
      assert.ok(diags.length >= 1, `Differential mustFail '${label}' missed in JS analyzer`);
    }
  }
  // V7: moan-string unclosed block comment single diag, removed `as` cast syntax error, ternary/and/or inference
  const v7Moan = analyzer.analyzeDocument('touch s = m"{ /* unclosed }"\nforeplay {} aftercare');
  assert.strictEqual(v7Moan.diagnostics.filter((d) => d.code === 'syntax-error').length, 1, JSON.stringify(v7Moan.diagnostics));
  const v7CastParse = parser.parseLustyx('foreplay { touch x = (1 as Int) } aftercare');
  assert.ok(v7CastParse.diagnostics.some((d) => d.code === 'syntax-error'), 'expr as Type must be a syntax error in v0.1.3');
  const v7CastNumParse = parser.parseLustyx('foreplay { touch x = (1 as Number) } aftercare');
  assert.ok(v7CastNumParse.diagnostics.some((d) => d.code === 'syntax-error'), 'expr as Number must be a syntax error in v0.1.3');
  const v7InferSrc = 'touch a = hard ? "x" : "y"\ntouch b = 0 or 42\nforeplay {} aftercare';
  const v7InferInfo = analyzer.analyzeDocument(v7InferSrc);
  assert.strictEqual(v7InferInfo.variables.find((v) => v.name === 'a').inferredType, 'String');
  assert.strictEqual(v7InferInfo.variables.find((v) => v.name === 'b').inferredType, 'Number');

  // V9: extension.js cleans up debounceTimers on deactivate and clears externalModuleCache on lang switch
  assert.ok(extSrc.includes('externalModuleCache.clear()'), 'syncExtensionLanguage/deactivate must clear externalModuleCache');
  assert.ok(extSrc.includes('codeRunnerSyncChain'), 'syncCodeRunnerIntegration must be serialized');
  assert.ok(extSrc.includes('clearTimeout(timer)'), 'deactivate must clear pending debounceTimers');

  // V10: Scar has 18 members, std/smut & std/session docs present, tmLanguage guards keywords with (?<!\\.)
  assert.strictEqual(lang.METHODS_BY_TYPE.Scar.length, 18);
  assert.ok(lang.STDLIB['std/session'].members.find((m) => m.label === 'args'), 'std/session.args must exist');
  assert.ok(lang.STDLIB['std/smut'].members.find((m) => m.label === 'skim'), 'std/smut.skim must exist');
  const tmRaw = JSON.parse(fs.readFileSync(path.join(VSCODE_DIR, 'syntaxes', 'lustyx.tmLanguage.json'), 'utf8'));
  for (const pat of tmRaw.repository.keywords.patterns) {
    assert.ok(pat.match.startsWith('(?<!\\.)'), `tmLanguage keyword rule missing (?<!\\.): ${pat.match}`);
  }
}

// R1: Shared intellisense.js core + browser bundle export checks
{
  const vm = require('vm');
  const intellisense = require(path.join(VSCODE_DIR, 'intellisense'));

  // 1. computeCompletions: invite module path, @ decorator, `as` alias suppression, fits, punish, member, general
  const modSrc = 'invite "std/"\nforeplay {} aftercare';
  const modInfo = analyzer.analyzeDocument(modSrc);
  const modOff = modSrc.indexOf('std/') + 4;
  const modRes = intellisense.computeCompletions(modInfo, modOff, 'invite "std/', '"\n', {});
  assert.strictEqual(modRes.replaceMode, 'modulePath');
  assert.ok(modRes.items.some((x) => x.label === 'std/pleasure'));

  const decSrc = '@\npose f() {}\nforeplay {} aftercare';
  const decRes = intellisense.computeCompletions(analyzer.analyzeDocument(decSrc), 1, '@', '', {});
  assert.ok(decRes.items.some((x) => x.label === 'gag'));

  const castSrc = 'touch x = 1 as \nforeplay {} aftercare';
  const castOff = castSrc.indexOf('as ') + 3;
  const castRes = intellisense.computeCompletions(analyzer.analyzeDocument(castSrc), castOff, 'touch x = 1 as ', '', {});
  assert.strictEqual(castRes, null, '`as` is alias-only in v0.1.3 and must suppress completion noise');

  const aliasSrc = 'from "std/pleasure" invite (\n  PI as \n)\nforeplay {} aftercare';
  const aliasOff = aliasSrc.indexOf('as ') + 3;
  const aliasRes = intellisense.computeCompletions(analyzer.analyzeDocument(aliasSrc), aliasOff, '  PI as ', '', {});
  assert.strictEqual(aliasRes, null, 'from ... invite (... as ...) must not offer cast types');

  const fitsSrc = 'role Hero { exposed touch hp = 1 }\nforeplay { touch ok = 1 fits  } aftercare';
  const fitsOff = fitsSrc.indexOf('fits ') + 5;
  const fitsRes = intellisense.computeCompletions(analyzer.analyzeDocument(fitsSrc), fitsOff, 'foreplay { touch ok = 1 fits ', ' }', {});
  assert.ok(fitsRes.items.some((x) => x.label === 'Hero') && fitsRes.items.some((x) => x.label === 'Number'));

  const punishSrc = 'foreplay { beg {} punish () {} } aftercare';
  const punishOff = punishSrc.indexOf('punish (') + 'punish ('.length;
  const punishRes = intellisense.computeCompletions(analyzer.analyzeDocument(punishSrc), punishOff, 'foreplay { beg {} punish (', ') {} }', {});
  assert.ok(punishRes.items.some((x) => x.label === 'HardLimitError'));

  const memSrc = 'invite "std/pleasure" as pl\nforeplay { pl. } aftercare';
  const memOff = memSrc.indexOf('pl.') + 3;
  const memRes = intellisense.computeCompletions(analyzer.analyzeDocument(memSrc), memOff, 'foreplay { pl.', ' }', {});
  assert.ok(memRes.items.some((x) => x.label === 'restrain'));

  const listSrc = 'touch arr = [1, 2]\nforeplay { arr. } aftercare';
  const listOff = listSrc.indexOf('arr.') + 4;
  const listRes = intellisense.computeCompletions(analyzer.analyzeDocument(listSrc), listOff, 'foreplay { arr.', ' }', {});
  assert.ok(listRes.items.some((x) => x.label === 'slidein'));

  // 2. computeHover: variable, hoisted pose, role, stdlib member, comment/string suppression
  const hovSrc = 'invite "std/pleasure" as pl\n// moan\npose greet(name) { climax name }\nrole Hero { exposed touch hp = 100 }\nforeplay {\n  touch s = "hi"\n  moan(pl.restrain(1, 0, 2), greet(s), Hero(100))\n} aftercare';
  const hovInfo = analyzer.analyzeDocument(hovSrc);
  assert.strictEqual(intellisense.computeHover(hovInfo, hovSrc.indexOf('moan') + 1, 'moan', hovSrc.indexOf('moan'), {}), null);
  assert.ok(intellisense.computeHover(hovInfo, hovSrc.indexOf('greet(s)') + 1, 'greet', hovSrc.indexOf('greet(s)'), {}).markdown.includes('pose greet(name)'));
  assert.ok(intellisense.computeHover(hovInfo, hovSrc.indexOf('Hero(100)') + 1, 'Hero', hovSrc.indexOf('Hero(100)'), {}).markdown.includes('role Hero'));
  assert.ok(intellisense.computeHover(hovInfo, hovSrc.indexOf('restrain') + 1, 'restrain', hovSrc.indexOf('restrain'), {}).markdown.includes('restrain'));
  assert.ok(intellisense.computeHover(hovInfo, hovSrc.indexOf('greet(s)') + 6, 's', hovSrc.indexOf('greet(s)') + 6, {}).markdown.includes('String'));

  // 3. computeSignatureHelp: builtin, stdlib member, user pose, role auto-constructor
  const sigSrc = 'invite "std/pleasure" as pl\npose add(a, b) { climax a + b }\nrole Hero { exposed touch name = "A"; exposed touch hp = 1 }\nforeplay {\n  pl.restrain(1, 2, )\n  add(1, )\n  Hero("x", )\n  moan(1, )\n} aftercare';
  const sigInfo = analyzer.analyzeDocument(sigSrc);
  const plSig = intellisense.computeSignatureHelp(sigInfo, sigSrc.indexOf('pl.restrain(1, 2, )') + 'pl.restrain(1, 2, '.length, {});
  assert.strictEqual(plSig.activeParameter, 2);
  const addSig = intellisense.computeSignatureHelp(sigInfo, sigSrc.indexOf('add(1, )') + 'add(1, '.length, {});
  assert.strictEqual(addSig.activeParameter, 1);
  const heroSig = intellisense.computeSignatureHelp(sigInfo, sigSrc.indexOf('Hero("x", )') + 'Hero("x", '.length, {});
  assert.strictEqual(heroSig.activeParameter, 1);
  assert.ok(heroSig.signatures[0].label.includes('name?') && heroSig.signatures[0].label.includes('hp?'));
  const moanSig = intellisense.computeSignatureHelp(sigInfo, sigSrc.indexOf('moan(1, )') + 'moan(1, '.length, {});
  assert.ok(moanSig && moanSig.signatures[0].label.includes('moan'));

  // 4. Verify bundled web/dist/playground/vendor/lustyx-lang.js exposes intellisense functions
  const bundlePath = path.join(REPO_ROOT, 'web', 'dist', 'playground', 'vendor', 'lustyx-lang.js');
  if (fs.existsSync(bundlePath)) {
    const sandbox = { console };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(bundlePath, 'utf8'), sandbox, { filename: 'lustyx-lang.js' });
    assert.strictEqual(typeof sandbox.LustyxLang.computeCompletions, 'function');
    assert.strictEqual(typeof sandbox.LustyxLang.computeHover, 'function');
    assert.strictEqual(typeof sandbox.LustyxLang.computeSignatureHelp, 'function');
    const bInfo = sandbox.LustyxLang.analyzeDocument(modSrc);
    assert.ok(sandbox.LustyxLang.computeCompletions(bInfo, modOff, 'invite "std/', '"\n', {}).items.length > 0);
  }
}

// Guardrails: analyzeDocument schema contract, 4-symbol scope symmetry, and intellisense smoke checks
{
  const intellisense = require(path.join(VSCODE_DIR, 'intellisense'));

  // 1. analyzeDocument() return schema contract
  const schemaInfo = analyzer.analyzeDocument('touch x = 1\nforeplay { moan(x) } aftercare');
  const requiredStrKeys = ['text', 'masked'];
  const requiredArrKeys = [
    'stringRanges', 'commentRanges', 'foreplayBlocks',
    'imports', 'variables', 'functions', 'roles', 'contracts', 'diagnostics',
  ];
  const requiredMapKeys = ['importsByAlias', 'functionsByName', 'rolesByName', 'contractsByName'];
  for (const k of requiredStrKeys) {
    assert.strictEqual(typeof schemaInfo[k], 'string', `analyzeDocument().${k} must be string`);
  }
  assert.ok(schemaInfo.lineIndex && typeof schemaInfo.lineIndex === 'object', 'analyzeDocument().lineIndex must be object');
  for (const k of requiredArrKeys) {
    assert.ok(Array.isArray(schemaInfo[k]), `analyzeDocument().${k} must be Array`);
  }
  for (const k of requiredMapKeys) {
    assert.ok(schemaInfo[k] instanceof Map, `analyzeDocument().${k} must be Map`);
  }

  // 2. 4-symbol (variables, functions, roles, contracts) scope symmetry from offset 0
  const symSrc = [
    'pose outer(param_x) {',
    '  touch inner_v = 1',
    '  pose inner_fn() { climax 1 }',
    '  role InnerRole { exposed touch a = 1 }',
    '  contract InnerContract { exposed pose m() }',
    '  climax inner_v',
    '}',
    'foreplay {',
    '  outer(1)',
    '  ',
    '} aftercare',
  ].join('\n');
  const symInfo = analyzer.analyzeDocument(symSrc);
  const innerVar = symInfo.variables.find((v) => v.name === 'inner_v');
  const paramVar = symInfo.variables.find((v) => v.name === 'param_x');
  const innerFn = symInfo.functions.find((f) => f.name === 'inner_fn');
  const innerRole = symInfo.roles.find((r) => r.name === 'InnerRole');
  const innerContract = symInfo.contracts.find((c) => c.name === 'InnerContract');
  assert.ok(paramVar && paramVar.isTopLevel === false, 'param_x must not be top-level');
  assert.ok(innerVar && innerVar.isTopLevel === false, 'inner_v must not be top-level');
  assert.ok(innerFn && innerFn.isTopLevel === false, 'inner_fn must not be top-level');
  assert.ok(innerRole && innerRole.isTopLevel === false, 'InnerRole must not be top-level');
  assert.ok(innerContract && innerContract.isTopLevel === false, 'InnerContract must not be top-level');
  assert.strictEqual(analyzer.resolveExportedFunction(symInfo, 'inner_fn'), null);
  assert.strictEqual(analyzer.resolveExportedRole(symInfo, 'InnerRole'), null);
  assert.strictEqual(analyzer.resolveExportedContract(symInfo, 'InnerContract'), null);

  const fpOff = symSrc.indexOf('\n  \n} aftercare') + 3;
  assert.strictEqual(analyzer.resolveRoleAt(symInfo, 'InnerRole', fpOff), null);
  assert.strictEqual(analyzer.resolveContractAt(symInfo, 'InnerContract', fpOff), null);
  const fpComp = intellisense.computeCompletions(symInfo, fpOff, '  ', '', {});
  const fpLabels = new Set((fpComp && fpComp.items ? fpComp.items : []).map((x) => x.label));
  for (const leaked of ['param_x', 'inner_v', 'inner_fn', 'InnerRole', 'InnerContract']) {
    assert.ok(!fpLabels.has(leaked), `Inner symbol '${leaked}' leaked into foreplay completions`);
  }
  const fpFitsComp = intellisense.computeCompletions(symInfo, fpOff, '  x fits ', '', {});
  const fpFitsLabels = new Set((fpFitsComp && fpFitsComp.items ? fpFitsComp.items : []).map((x) => x.label));
  assert.ok(!fpFitsLabels.has('InnerRole'), 'InnerRole leaked into foreplay fits completions');
  assert.ok(!fpFitsLabels.has('InnerContract'), 'InnerContract leaked into foreplay fits completions');
  assert.strictEqual(intellisense.computeHover(symInfo, fpOff, 'inner_v', fpOff, {}), null);
  assert.strictEqual(intellisense.computeHover(symInfo, fpOff, 'inner_fn', fpOff, {}), null);
  assert.strictEqual(intellisense.computeHover(symInfo, fpOff, 'InnerRole', fpOff, {}), null);
  assert.strictEqual(intellisense.computeHover(symInfo, fpOff, 'InnerContract', fpOff, {}), null);

  const sigLeakSrc = 'pose outer() { pose inner_fn(a, b) { climax a + b }; role InnerRole { exposed touch a = 1 }; climax inner_fn(1, 2) }\nforeplay { inner_fn(1, ); InnerRole(1, ) } aftercare';
  const sigLeakInfo = analyzer.analyzeDocument(sigLeakSrc);
  const sigLeakOff = sigLeakSrc.indexOf('inner_fn(1, )') + 'inner_fn(1, '.length;
  assert.strictEqual(intellisense.computeSignatureHelp(sigLeakInfo, sigLeakOff, {}), null, 'inner_fn leaked into foreplay signature help');
  const sigRoleLeakOff = sigLeakSrc.indexOf('InnerRole(1, )') + 'InnerRole(1, '.length;
  assert.strictEqual(intellisense.computeSignatureHelp(sigLeakInfo, sigRoleLeakOff, {}), null, 'InnerRole leaked into foreplay signature help');

  // 3. intellisense.js smoke checks across OOP, module, comment/string, and unknown symbol contexts
  const smokeSrc = [
    'invite "std/pleasure" as pl',
    'dom role Base {',
    '  freeuse exposed touch count = 0',
    '  exposed pose greet(msg) { climax msg }',
    '}',
    'role Sub sub Base {',
    '  exposed touch tag = "x"',
    '  obey exposed pose greet(msg) {',
    '    touch a = self.tag',
    '    touch b = master.greet(msg)',
    '    climax a + b',
    '  }',
    '}',
    'foreplay {',
    '  touch s = Sub("hi")',
    '  touch x = s.greet("yo")',
    '  touch y = Base.count',
    '  touch z = pl.restrain(1, 0, 2)',
    '  // greet in comment',
    '  touch str = "greet in string"',
    '  touch u = unknown_sym',
    '} aftercare',
  ].join('\n');
  const smokeInfo = analyzer.analyzeDocument(smokeSrc);
  const smokeTargets = [
    ['s.', 'greet'],
    ['Base.', 'count'],
    ['self.', 'tag'],
    ['master.', 'greet'],
    ['pl.', 'restrain'],
    ['// ', 'greet'],
    ['"', 'greet'],
    ['touch u = ', 'unknown_sym'],
  ];
  for (const [prefix, word] of smokeTargets) {
    const idx = smokeSrc.indexOf(prefix + word);
    assert.ok(idx >= 0, `Missing smoke target: ${prefix}${word}`);
    const dotOff = idx + prefix.length;
    intellisense.computeCompletions(smokeInfo, dotOff, prefix, word, {});
    intellisense.computeHover(smokeInfo, dotOff + 1, word, dotOff, {});
    intellisense.computeSignatureHelp(smokeInfo, dotOff + word.length, {});
  }

  // 4. English i18n zero-Hangul check, Scar.depth() doc precedence, and src/commands.js imports
  const prevLang = lang.getLang();
  try {
    lang.setLang('en');
    const hangulRe = /[가-힣]/;
    for (const [tableName, tableObj] of [
      ['KEYWORDS', lang.KEYWORDS],
      ['DECORATORS', lang.DECORATORS],
      ['BUILTINS', lang.BUILTINS],
    ]) {
      for (const [k, v] of Object.entries(tableObj)) {
        for (const field of ['detail', 'doc', 'example']) {
          if (typeof v[field] === 'string') {
            assert.ok(!hangulRe.test(v[field]), `Korean leaked in ${tableName}.${k}.${field} (en): ${v[field]}`);
          }
        }
      }
    }
    for (const [owner, list] of Object.entries(lang.METHODS_BY_TYPE)) {
      for (const m of list) {
        for (const field of ['detail', 'doc', 'example']) {
          if (typeof m[field] === 'string') {
            assert.ok(!hangulRe.test(m[field]), `Korean leaked in METHODS_BY_TYPE.${owner}.${m.label}.${field} (en): ${m[field]}`);
          }
        }
      }
    }
    for (const [modName, spec] of Object.entries(lang.STDLIB)) {
      assert.ok(!hangulRe.test(spec.doc || ''), `Korean leaked in STDLIB.${modName}.doc (en): ${spec.doc}`);
      for (const m of spec.members) {
        for (const field of ['detail', 'doc', 'example']) {
          if (typeof m[field] === 'string') {
            assert.ok(!hangulRe.test(m[field]), `Korean leaked in STDLIB.${modName}.${m.label}.${field} (en): ${m[field]}`);
          }
        }
      }
    }
    const scarDepth = lang.METHODS_BY_TYPE.Scar.find((m) => m.label === 'depth');
    assert.ok(scarDepth && !/element count/i.test(scarDepth.detail), `Scar.depth() used collection doc in en mode: ${JSON.stringify(scarDepth)}`);
    assert.ok(scarDepth && /character/i.test(scarDepth.doc), `Scar.depth() should use String doc in en mode: ${JSON.stringify(scarDepth)}`);
    lang.setLang('ko');
    assert.strictEqual(lang.KEYWORDS.spank.example, 'spank "허용되지 않은 상태"');
    assert.strictEqual(lang.BUILTINS.swear.example, 'swear(x > 0, "양수 필요")');
  } finally {
    lang.setLang(prevLang);
  }

  const commandsSrc = fs.readFileSync(path.join(VSCODE_DIR, 'src', 'commands.js'), 'utf8');
  for (const needed of ["require('fs')", 'analyzeDocument', 'LANGUAGE_ID', 'syncExtensionLanguage']) {
    assert.ok(commandsSrc.includes(needed), `src/commands.js missing import/reference: ${needed}`);
  }
}

// Issue #40: Comprehensive static call-signature & argument validation checks
{
  const { spawnSync } = require('child_process');
  const codesOf = (src, opts = {}) =>
    analyzer.analyzeDocument(src, opts).diagnostics.map((d) => d.code);
  const diagsOf = (src, opts = {}) =>
    analyzer.analyzeDocument(src, opts).diagnostics.filter((d) => d.severity === 'error');
  const hasCode = (src, code, opts = {}) => codesOf(src, opts).includes(code);

  // 1. User pose functions (missing, defaults, too many, kwargs, duplicates, hoisting, shadowing)
  assert.ok(hasCode('pose f(a, b) { climax a + b }\nforeplay { f(1) } aftercare', 'missing-argument'));
  assert.ok(hasCode('pose f(a, b, c) { climax a + b + c }\nforeplay { f(1) } aftercare', 'missing-argument'));
  assert.ok(
    analyzer.analyzeDocument('pose f(a, b, c) { climax a + b + c }\nforeplay { f(1) } aftercare')
      .diagnostics.find((d) => d.code === 'missing-argument').message.includes("'b'")
  );
  assert.strictEqual(diagsOf('pose f(a, b = 10) { climax a + b }\nforeplay { f(1); f(1, 2); f(b=2, a=1) } aftercare').length, 0);
  assert.ok(hasCode('pose f(a, b = 10) { climax a + b }\nforeplay { f(b=2) } aftercare', 'missing-argument'));
  assert.ok(hasCode('pose f(a) { climax a }\nforeplay { f(1, 2) } aftercare', 'too-many-arguments'));
  assert.ok(hasCode('pose f(a, b) { climax a + b }\nforeplay { f(1, x=2) } aftercare', 'unexpected-keyword-arg'));
  const kwTypoDiag = analyzer.analyzeDocument('pose f(alpha) { climax alpha }\nforeplay { f(alpa=1) } aftercare')
    .diagnostics.find((d) => d.code === 'unexpected-keyword-arg');
  assert.ok(kwTypoDiag && kwTypoDiag.quickFix && kwTypoDiag.quickFix.replaceText === 'alpha', 'Expected keyword typo quickFix');
  assert.ok(hasCode('pose f(a, b) { climax a + b }\nforeplay { f(a=1, a=2) } aftercare', 'duplicate-keyword-arg'));
  assert.ok(hasCode('pose f(a, b) { climax a + b }\nforeplay { f(1, a=2) } aftercare', 'duplicate-argument'));
  // Hoisted mutual recursion
  assert.strictEqual(
    diagsOf('pose a(n) { probe n <= 0 { climax 0 }; climax b(n - 1) }\npose b(n) { climax a(n) }\nforeplay { a(2) } aftercare').length,
    0
  );
  assert.ok(
    hasCode('pose a(n) { climax b() }\npose b(x) { climax x }\nforeplay { a(1) } aftercare', 'missing-argument')
  );
  // Local pose & shadowed parameter hiding builtin
  assert.ok(
    hasCode('foreplay { pose inner(x, y) { climax x + y }; inner(1) } aftercare', 'missing-argument')
  );
  assert.strictEqual(
    diagsOf('pose g(moan) { moan(1, 2, 3) }\nforeplay { g(x -> x) } aftercare').length,
    0,
    'Parameter shadowing builtin moan must not trigger builtin validation'
  );

  // 2. Lambdas (OneNightExpr) immediately invoked & bound to touch/chastity vars
  assert.ok(hasCode('foreplay { ((a, b) -> a + b)(1) } aftercare', 'missing-argument'));
  assert.ok(hasCode('foreplay { touch fn = (a, b) -> a + b; fn(1) } aftercare', 'missing-argument'));
  assert.ok(hasCode('foreplay { chastity fn = (a, b) -> a + b; fn(1, 2, 3) } aftercare', 'too-many-arguments'));
  assert.strictEqual(
    diagsOf('foreplay { touch fn = (a, b) -> a + b; fn = x -> x; fn(1) } aftercare').length,
    0,
    'Reassigned touch lambda variable must clear old callableSig'
  );

  // 3. All 11 builtins
  assert.ok(hasCode('foreplay { taste() } aftercare', 'missing-argument'));
  assert.ok(hasCode('foreplay { refractory() } aftercare', 'missing-argument'));
  assert.ok(hasCode('foreplay { swear() } aftercare', 'missing-argument'));
  assert.ok(hasCode('foreplay { cuffs(1) } aftercare', 'too-many-arguments'));
  assert.ok(hasCode('foreplay { moan(a=1) } aftercare', 'unexpected-keyword-arg'));
  assert.ok(hasCode('foreplay { partner() } aftercare', 'missing-argument'));
  assert.ok(hasCode('foreplay { partner("w") } aftercare', 'missing-argument'));
  assert.ok(hasCode('foreplay { orgy(1, 2) } aftercare', 'too-many-arguments'));
  assert.ok(hasCode('foreplay { harem(1, 2) } aftercare', 'too-many-arguments'));
  assert.strictEqual(
    diagsOf('foreplay { moan(1, 2, 3); swallow(); swallow("p"); harem(); harem([1]); orgy(); orgy(2); cuffs(); taste(1); swear(hard, "ok"); partner("w", x -> x, 1); partner(x -> x, 1) } aftercare').length,
    0
  );

  // 4. Callable vs non-callable types & error types
  assert.ok(hasCode('foreplay { String(1, 2) } aftercare', 'too-many-arguments'));
  assert.ok(hasCode('foreplay { String(x=1) } aftercare', 'unexpected-keyword-arg'));
  assert.ok(hasCode('foreplay { Dict() } aftercare', 'not-callable'));
  assert.ok(hasCode('foreplay { HardLimitError() } aftercare', 'not-callable'));
  assert.strictEqual(
    diagsOf('foreplay { String(); String(1); Number("2"); Bool(1); List("ab"); Harem([1]) } aftercare').length,
    0
  );

  // 5. Builtin methods (List, Dict, Harem, String, Scar, Cuffs, Partner, Orgy)
  assert.ok(hasCode('foreplay { touch a = [1]; a.slipin(0) } aftercare', 'missing-argument'));
  assert.ok(hasCode('foreplay { touch a = [1]; a.pullout(0, 1) } aftercare', 'too-many-arguments'));
  assert.ok(hasCode('foreplay { touch a = [1]; a.tame(fn=x -> x) } aftercare', 'unexpected-keyword-arg'));
  assert.strictEqual(diagsOf('foreplay { touch a = [1]; a.slidein(); a.slidein(2, 3) } aftercare').length, 0);
  assert.ok(hasCode('foreplay { touch d = {"a": 1}; d.peek() } aftercare', 'missing-argument'));
  assert.ok(hasCode('foreplay { touch h = harem(); h.claim() } aftercare', 'missing-argument'));
  assert.ok(hasCode('foreplay { touch s = "hi"; s.swap("h") } aftercare', 'missing-argument'));
  assert.ok(hasCode('foreplay { beg { spank "x" } punish (err) { err.kind() } } aftercare', 'not-callable'));
  assert.ok(hasCode('foreplay { touch c = cuffs(); c.untie(1) } aftercare', 'too-many-arguments'));
  assert.ok(hasCode('foreplay { touch pt = partner(() -> 1); pt.name() } aftercare', 'not-callable'));
  assert.ok(hasCode('foreplay { touch pool = orgy(1); pool.partners(); pool.dispatch() } aftercare', 'not-callable'));
  assert.ok(hasCode('foreplay { touch pool = orgy(1); pool.dispatch() } aftercare', 'missing-argument'));
  // Unknown method + quickFix
  const unkMethodDiag = analyzer.analyzeDocument('foreplay { touch a = [1]; a.slid_in(2) } aftercare')
    .diagnostics.find((d) => d.code === 'unknown-method');
  assert.ok(unkMethodDiag && unkMethodDiag.quickFix && unkMethodDiag.quickFix.replaceText === 'slidein');
  // No duplicate diag alongside forbidden-method
  const appendDiags = diagsOf('foreplay { touch a = [1]; a.append(2) } aftercare');
  assert.strictEqual(appendDiags.length, 1);
  assert.strictEqual(appendDiags[0].code, 'forbidden-method');
  // Mutable dry-initialized or reassigned variable must NOT false-positive
  assert.strictEqual(
    diagsOf('foreplay { touch x; probe hard { x = [1, 2] }; moan(x.depth()) } aftercare').length,
    0,
    'Mutable variable initialized as dry must not false-positive unknown-method'
  );
  assert.strictEqual(
    diagsOf('foreplay { touch x = 1; x = [1, 2]; moan(x.depth()) } aftercare').length,
    0,
    'Reassigned variable with type change must not false-positive unknown-method'
  );

  // 6. Stdlib modules & from ... invite
  assert.ok(hasCode('invite "std/pleasure" as pl\nforeplay { pl.restrain(1, 2) } aftercare', 'missing-argument'));
  assert.ok(hasCode('invite "std/pleasure" as pl\nforeplay { pl.PI() } aftercare', 'not-callable'));
  assert.ok(hasCode('invite "std/pleasure" as pl\nforeplay { pl.smooth(3.14, digits=2) } aftercare', 'unexpected-keyword-arg'));
  assert.ok(hasCode('invite "std/pleasure" as pl\nforeplay { pl.bottom() } aftercare', 'missing-argument'));
  assert.ok(hasCode('invite "std/pleasure" as pl\nforeplay { pl.typo(1) } aftercare', 'unknown-module-member'));
  assert.ok(hasCode('invite "std/afterglow" as ag\nforeplay { ag.markdate(2026, 12) } aftercare', 'missing-argument'));
  assert.ok(hasCode('invite "std/pillowtalk" as pt\nforeplay { pt.murmur() } aftercare', 'missing-argument'));
  assert.ok(hasCode('invite "std/session" as s\nforeplay { s.env() } aftercare', 'missing-argument'));
  assert.ok(hasCode('invite "std/smut" as smut\nforeplay { smut.inscribe("a.txt") } aftercare', 'missing-argument'));
  assert.ok(hasCode('invite "std/smut" as smut\nforeplay { smut.skim("a.txt") } aftercare', 'missing-argument'));
  assert.ok(hasCode('from "std/pleasure" invite PI, restrain\nforeplay { PI(); restrain(1) } aftercare', 'not-callable'));
  assert.ok(hasCode('from "std/pleasure" invite PI, restrain\nforeplay { PI(); restrain(1) } aftercare', 'missing-argument'));
  assert.strictEqual(
    diagsOf('invite "std/pleasure" as pl\ninvite "std/afterglow" as ag\nforeplay { pl.smooth(3.14, 2); pl.bottom(1, 2); ag.markdate(2026, 12, 25) } aftercare').length,
    0
  );

  // 7. OOP (init, inherited init, locked init, auto-ctor, methods, static, boundary, incomplete lineage)
  assert.ok(hasCode('role R { pose init(a, b) { self.a = a }\nexposed touch a = 0 }\nforeplay { R(1) } aftercare', 'missing-argument'));
  assert.ok(
    hasCode(
      'dom role B { exposed pose init(x) { self.x = x }; exposed touch x = 0 }\nrole C sub B {}\nforeplay { C() } aftercare',
      'missing-argument'
    )
  );
  assert.ok(
    hasCode(
      'role Secret { locked pose init() {} }\nforeplay { Secret() } aftercare',
      'boundary-violation'
    )
  );
  assert.ok(hasCode('role A { exposed touch x = 1; exposed touch y = 2 }\nforeplay { A(1, 2, 3) } aftercare', 'too-many-arguments'));
  const autoKwTypo = analyzer.analyzeDocument('role A { exposed touch name = "a" }\nforeplay { A(nme="b") } aftercare')
    .diagnostics.find((d) => d.code === 'unexpected-keyword-arg');
  assert.ok(autoKwTypo && autoKwTypo.quickFix && autoKwTypo.quickFix.replaceText === 'name');
  assert.ok(hasCode('role A { chastity k = 1 }\nforeplay { A(k=2) } aftercare', 'chastity-violation'));
  assert.ok(hasCode('role A { locked chastity s = 1 }\nforeplay { A(s=2) } aftercare', 'chastity-violation'));
  assert.ok(!hasCode('role A { locked touch s = 1 }\nforeplay { A(s=2) } aftercare', 'unexpected-keyword-arg'));
  assert.ok(!hasCode('role A { intimate touch p = 1 }\nforeplay { A(p=2) } aftercare', 'unexpected-keyword-arg'));
  assert.ok(hasCode('role A { exposed touch x = 1 }\nforeplay { A(1, x=2) } aftercare', 'duplicate-argument'));
  assert.ok(
    hasCode(
      'role A {\n  exposed pose greet(a, b) { climax a + b }\n  exposed pose test() { climax self.greet(1) }\n}\nforeplay { touch a = A(); a.greet(1) } aftercare',
      'missing-argument'
    )
  );
  assert.ok(
    hasCode(
      'role A {\n  exposed pose greet(a, b) { climax a + b }\n  exposed pose test() { climax greet(1) }\n}\nforeplay {} aftercare',
      'missing-argument'
    )
  );
  assert.ok(
    hasCode(
      'dom role B { exposed pose hi(a, b) { climax a } }\nrole S sub B { obey exposed pose hi(a, b) { climax master.hi(a) } }\nforeplay {} aftercare',
      'missing-argument'
    )
  );
  assert.ok(
    hasCode(
      'role A { freeuse pose add(a, b) { climax a + b } }\nforeplay { A.add(1) } aftercare',
      'missing-argument'
    )
  );
  assert.ok(
    hasCode(
      'role A { exposed pose inst(x) { climax x } }\nforeplay { A.inst(1) } aftercare',
      'unknown-method'
    )
  );
  assert.ok(
    hasCode(
      'role A { locked pose secret() {} }\nforeplay { touch a = A(); a.secret() } aftercare',
      'boundary-violation'
    )
  );
  // External parent lineage incomplete -> must NOT false-positive
  assert.strictEqual(
    diagsOf('invite "./ext.lx" as ext\nrole Sub sub ext.Base { exposed touch tag = "x" }\nforeplay { touch s = Sub(1, 2, 3); s.inherited_fn() } aftercare').length,
    0,
    'Incomplete external lineage must not false-positive'
  );

  // 8. External module callback
  const extModInfo = analyzer.analyzeDocument([
    'pose helper(a, b) { climax a + b }',
    'role Guest { exposed touch name = "A"; exposed touch tier = 1; exposed pose greet(who) { climax who } }',
    'locked pose hidden() {}',
  ].join('\n'));
  const extOpts = { getExternalModule: (modPath) => (modPath === './mod.lx' ? extModInfo : null) };
  assert.ok(hasCode('invite "./mod.lx" as m\nforeplay { m.helper(1) } aftercare', 'missing-argument', extOpts));
  assert.ok(hasCode('invite "./mod.lx" as m\nforeplay { m.Guest(1, 2, 3) } aftercare', 'too-many-arguments', extOpts));
  assert.ok(hasCode('invite "./mod.lx" as m\nforeplay { touch g = m.Guest("x", 2); g.greet() } aftercare', 'missing-argument', extOpts));
  assert.ok(hasCode('from "./mod.lx" invite helper\nforeplay { helper(1) } aftercare', 'missing-argument', extOpts));
  assert.strictEqual(
    diagsOf('invite "./mod.lx" as m\nforeplay { m.helper(1, 2); touch g = m.Guest("x"); g.greet("y") } aftercare', extOpts).length,
    0
  );

  // 9. English i18n zero-Hangul check for new call-validation diagnostics
  const prevLang = lang.getLang();
  try {
    lang.setLang('en');
    const enSamples = [
      'pose f(a, b) { climax a + b }\nforeplay { f(1); f(1, 2, 3); f(1, z=2); f(1, a=2); f(a=1, a=2) } aftercare',
      'invite "std/pleasure" as pl\nforeplay { pl.PI(); pl.typo(1) } aftercare',
      'role A { exposed touch x = 1; locked pose sec() {} }\nforeplay { touch a = A(1, 2); A(y=1); a.sec(); a.miss() } aftercare',
      'foreplay { Dict(); partner("w"); touch p = partner(() -> 1); p.name() } aftercare',
    ];
    for (const s of enSamples) {
      const ds = analyzer.analyzeDocument(s).diagnostics;
      assert.ok(ds.length > 0);
      for (const d of ds) {
        assert.ok(!/[가-힣]/.test(d.message), `Korean leaked in en call diagnostic: ${d.message}`);
        if (d.quickFix && d.quickFix.title) {
          assert.ok(!/[가-힣]/.test(d.quickFix.title), `Korean leaked in en quickFix title: ${d.quickFix.title}`);
        }
      }
    }
  } finally {
    lang.setLang(prevLang);
  }

  // 10. Bundled repo .lx files must produce 0 analyzer errors (including hello_world.lx explicit ChastityViolationError demo)
  for (const lxFile of ['hello.lx', 'hello_world.lx', 'demo.lx', 'trial.lx']) {
    const src = fs.readFileSync(path.join(REPO_ROOT, 'examples', lxFile), 'utf8');
    const errs = analyzer.analyzeDocument(src).diagnostics.filter((d) => d.severity === 'error');
    assert.strictEqual(errs.length, 0, `${lxFile} unexpected analyzer errors: ${JSON.stringify(errs)}`);
  }

  // 11. Python <-> JS differential cross-check for call validation
  const pyRt = runner.resolvePythonRuntime({ workspaceFolders: [REPO_ROOT] });
  if (pyRt.ok) {
    const pyEnv = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', PYTHONPATH: pyRt.packageRoot || '' };
    const runPy = (code) =>
      spawnSync(pyRt.executable, [...pyRt.argsPrefix, '-'], {
        input: code,
        encoding: 'utf-8',
        cwd: REPO_ROOT,
        env: pyEnv,
        timeout: 10000,
      });

    const callMustPass = [
      ['pose-defaults-kwargs', 'pose f(a, b = 10) { climax a + b }\nforeplay { moan(f(1), f(1, 2), f(b=2, a=1)) } aftercare'],
      ['list-slide-in-empty', 'foreplay { touch a = [1]; a.slidein(); moan(a.depth()) } aftercare'],
      ['auto-ctor-kwargs', 'role Hero { exposed touch name = "A"; exposed touch hp = 1 }\nforeplay { touch h = Hero(hp=99); moan(h.name, h.hp) } aftercare'],
      ['lambda-reassigned', 'foreplay { touch fn = (a, b) -> a + b; fn = x -> x; moan(fn(5)) } aftercare'],
      ['mutable-dry-then-list', 'foreplay { touch x; probe hard { x = [1, 2] }; moan(x.depth()) } aftercare'],
    ];
    const callMustFail = [
      ['pose-missing-arg', 'pose f(a, b) { climax a + b }\nforeplay { f(1) } aftercare'],
      ['pose-too-many-args', 'pose f(a) { climax a }\nforeplay { f(1, 2) } aftercare'],
      ['pose-bad-kwarg', 'pose f(a) { climax a }\nforeplay { f(z=1) } aftercare'],
      ['list-slip-in-missing', 'foreplay { touch a = [1]; a.slipin(0) } aftercare'],
      ['pleasure-smooth-kwarg', 'invite "std/pleasure" as pl\nforeplay { pl.smooth(3.14, digits=2) } aftercare'],
      ['pleasure-pi-call', 'invite "std/pleasure" as pl\nforeplay { pl.PI() } aftercare'],
      ['scar-kind-call', 'foreplay { beg { spank "x" } punish (e) { e.kind() } } aftercare'],
      ['role-auto-ctor-overflow', 'role A { exposed touch x = 1 }\nforeplay { A(1, 2) } aftercare'],
      ['partner-name-only', 'foreplay { partner("only_name") } aftercare'],
      ['dict-call', 'foreplay { Dict() } aftercare'],
    ];
    for (const [label, code] of callMustPass) {
      const res = runPy(code);
      assert.strictEqual(res.status, 0, `Call diff mustPass '${label}' failed in Python: ${res.stderr}`);
      const ds = diagsOf(code);
      assert.strictEqual(ds.length, 0, `Call diff mustPass '${label}' flagged JS errors: ${JSON.stringify(ds)}`);
    }
    for (const [label, code] of callMustFail) {
      const res = runPy(code);
      assert.notStrictEqual(res.status, 0, `Call diff mustFail '${label}' passed in Python`);
      const ds = diagsOf(code);
      assert.ok(ds.length >= 1, `Call diff mustFail '${label}' missed in JS analyzer`);
    }
  }
}

// --- Round 2 Batch 1 Regressions (V1, V2, V4, V6, V14) ---
{
  const childProcess = require('child_process');
  const intellisense = require(path.join(VSCODE_DIR, 'intellisense'));
  const analyzeDocument = analyzer.analyzeDocument;
  const diagsOf = (code) => analyzeDocument(code).diagnostics;

  // V1: cmd.exe parenthesized if/else so chained command executes even when PYTHONPATH is already set
  const cmdWrapped = runner.formatTerminalCommand(
    ['echo', 'V1_RAN'],
    'cmd',
    { pythonPath: 'C:\\Work (dev)\\Lustyx' }
  );
  assert.ok(
    cmdWrapped.includes('(if defined PYTHONPATH '),
    `CMD PYTHONPATH guard must be parenthesized before &&: ${cmdWrapped}`
  );
  if (process.platform === 'win32') {
    const cmdRes = childProcess.spawnSync(
      'cmd.exe',
      ['/d', '/c', cmdWrapped],
      {
        encoding: 'utf8',
        windowsVerbatimArguments: true,
        env: { ...process.env, PYTHONPATH: 'C:\\Other' },
      }
    );
    assert.strictEqual(cmdRes.status, 0, `cmd.exe V1 failed: ${cmdRes.stderr}`);
    assert.ok(
      (cmdRes.stdout || '').includes('V1_RAN'),
      `cmd.exe skipped chained command when PYTHONPATH was set: stdout=${JSON.stringify(cmdRes.stdout)} cmd=${cmdWrapped}`
    );
  }

  // V2: parameters / loop vars / punish vars carry kind: 'variable'
  const v2Params = diagsOf('pose demo(taste, cuffs) {\n  taste()\n  cuffs(42)\n}\nforeplay { demo(() -> 1, x -> x) } aftercare');
  assert.strictEqual(v2Params.length, 0, `V2 params shadowing builtins false positives: ${JSON.stringify(v2Params)}`);
  const v2PunishReassign = diagsOf('foreplay {\n  beg { spank "boom" } punish (err) {\n    err = [1, 2]\n    err.slidein(3)\n  }\n} aftercare');
  assert.strictEqual(v2PunishReassign.length, 0, `V2 reassigned punish var false positive: ${JSON.stringify(v2PunishReassign)}`);
  const v2PunishCall = diagsOf('foreplay {\n  beg { spank "boom" } punish (err) {\n    err()\n  }\n} aftercare');
  assert.ok(
    v2PunishCall.some((d) => d.message.includes('LustTypeError')),
    `V2 direct call on Scar punish var must emit LustTypeError: ${JSON.stringify(v2PunishCall)}`
  );

  // V4: unsound type inference for or/and/ternary
  const v4Or = diagsOf('foreplay {\n  touch count = 0\n  touch label = count or "default"\n  moan(label.scream())\n} aftercare');
  assert.strictEqual(v4Or.length, 0, `V4 'or' false positive: ${JSON.stringify(v4Or)}`);
  const v4And = diagsOf('foreplay {\n  touch s = ""\n  touch res = s and 42\n  moan(res.depth())\n} aftercare');
  assert.strictEqual(v4And.length, 0, `V4 'and' false positive: ${JSON.stringify(v4And)}`);
  const v4Tern = diagsOf('pose demo(flag, arr) {\n  touch x = flag ? arr : "fallback"\n  probe x fits List { x.slidein(1) }\n}\nforeplay { demo(hard, [0]) } aftercare');
  assert.strictEqual(v4Tern.length, 0, `V4 ternary false positive: ${JSON.stringify(v4Tern)}`);

  // V6: deeply nested expressions must emit diagnostic instead of crashing with RangeError
  const deepSrc = 'foreplay { ' + '('.repeat(300) + '1' + ')'.repeat(300) + ' } aftercare';
  const deepInfo = analyzeDocument(deepSrc);
  assert.ok(
    deepInfo.diagnostics.some((d) => d.message.includes('OverstimulatedError')),
    `V6 deep nesting must emit OverstimulatedError diagnostic: ${JSON.stringify(deepInfo.diagnostics)}`
  );

  // V14: prototype keys ('toString', 'constructor') must never crash analyzer or intellisense
  for (const protoSrc of [
    'invite "toString" as m\nforeplay { moan(m.x) } aftercare',
    'invite "constructor" as m\nforeplay { moan(m.x) } aftercare',
    'from "toString" invite x\nforeplay { moan(x) } aftercare',
  ]) {
    const pInfo = analyzeDocument(protoSrc);
    const offset = protoSrc.indexOf('m.') >= 0 ? protoSrc.indexOf('m.') + 2 : 0;
    intellisense.computeCompletions(pInfo, offset, protoSrc.slice(0, offset), '', {});
    intellisense.computeHover(pInfo, protoSrc.indexOf('m') >= 0 ? protoSrc.indexOf('m') : 0, 'm', 0, {});
    intellisense.computeSignatureHelp(pInfo, offset, protoSrc.slice(0, offset), {});
  }

  // --- Round 2 Batch 2 Regressions (V8, V11, V15) ---
  // V15: keyword-matching string literals must fail expectAttrName() in parser.js
  for (const badAttr of [
    'role W { exposed touch "hard" = 42 }\nforeplay {} aftercare',
    'role W { exposed pose "pose"() { climax 1 } }\nforeplay {} aftercare',
    'foreplay { touch w = {}; moan(w."hard") } aftercare',
  ]) {
    const ds = diagsOf(badAttr);
    assert.ok(
      ds.some((d) => d.code === 'syntax-error'),
      `V15 must reject string literal as attr/member name: ${badAttr} -> ${JSON.stringify(ds)}`
    );
  }

  // V11: missed role OOP errors (duplicate chastity, parent chastity, instance+freeuse collision, invalid voice)
  const v11DupChastity = diagsOf('role A { chastity X = 1\n touch X = 2 }\nforeplay {} aftercare');
  assert.ok(
    v11DupChastity.some((d) => d.code === 'chastity-violation'),
    `V11 duplicate chastity field must emit chastity-violation: ${JSON.stringify(v11DupChastity)}`
  );
  const v11ParentChastity = diagsOf('dom role P { exposed chastity X = 1 }\nrole C sub P { exposed touch X = 2 }\nforeplay {} aftercare');
  assert.ok(
    v11ParentChastity.some((d) => d.code === 'chastity-violation'),
    `V11 parent chastity redeclaration must emit chastity-violation: ${JSON.stringify(v11ParentChastity)}`
  );
  const v11StaticClash = diagsOf('role B { exposed pose f() {}\n freeuse exposed pose f() {} }\nforeplay {} aftercare');
  assert.ok(
    v11StaticClash.some((d) => d.code === 'disobedience'),
    `V11 instance+freeuse method collision must emit disobedience: ${JSON.stringify(v11StaticClash)}`
  );
  const v11BadMoanAs = diagsOf('role C { locked pose voice(x) { climax "c" } }\nforeplay {} aftercare');
  assert.ok(
    v11BadMoanAs.filter((d) => d.code === 'invalid-voice').length >= 2,
    `V11 locked voice(x) must emit visibility and required-param errors: ${JSON.stringify(v11BadMoanAs)}`
  );

  // V8: VS Code providers.js must honor replaceMode === 'modulePath' via item.range
  const providersSrc = fs.readFileSync(path.join(VSCODE_DIR, 'src', 'providers.js'), 'utf8');
  assert.ok(
    providersSrc.includes("result.replaceMode === 'modulePath'") && providersSrc.includes('item.range = modulePathRange'),
    'V8 providers.js must set item.range when replaceMode is modulePath'
  );

  // --- Round 2 Phase 2A & Phase 3 Regressions (V3, V5, V7, V9, V10, V12, V13, C12) ---
  // V3: local param/var shadows flat file-wide import/role/pose maps
  for (const v3Src of [
    'invite "std/pleasure" as p\npose demo(p) { moan(p.scream()) }\nforeplay { demo("hi") } aftercare',
    'pose helper(a) { climax a }\npose demo() { touch helper = "hello"\n moan(helper.scream()) }\nforeplay { demo() } aftercare',
    'role User { exposed touch name = "" }\npose greet(User) { moan(User.scream()) }\nforeplay { greet("alice") } aftercare',
  ]) {
    const ds = diagsOf(v3Src);
    assert.strictEqual(ds.length, 0, `V3 shadowed local false positive: ${v3Src} -> ${JSON.stringify(ds)}`);
  }

  // V5: role members shadow outer global pose/chastity inside role methods
  const v5Method = diagsOf('pose greet(a, b) { climax a + b }\nrole Maid {\n  exposed pose greet(x) { climax x }\n  exposed pose run() { moan(greet("hi")) }\n}\nforeplay { touch m = Maid()\n m.run() } aftercare');
  assert.strictEqual(v5Method.length, 0, `V5 role method shadowed by global pose false positive: ${JSON.stringify(v5Method)}`);
  const v5Field = diagsOf('chastity x = 1\nrole Box {\n  exposed touch x = 10\n  exposed pose bump() { x = 20\n climax x }\n}\nforeplay { touch b = Box()\n moan(b.bump()) } aftercare');
  assert.strictEqual(v5Field.length, 0, `V5 role field shadowed by global chastity false positive: ${JSON.stringify(v5Field)}`);

  // V7: mutable Dry and typeUncertain variables do not cause forbidden-method or stale '+' type errors
  const v7Dry = diagsOf('role Cache {\n  exposed pose get(k) { climax k }\n  exposed pose clear() { climax dry }\n}\nforeplay {\n  touch c\n  c = Cache()\n  moan(c.get("a"))\n  c.clear()\n} aftercare');
  assert.strictEqual(v7Dry.length, 0, `V7 mutable Dry false positive: ${JSON.stringify(v7Dry)}`);
  const v7Plus = diagsOf('foreplay {\n  touch x = "hi"\n  x = [1]\n  touch y = x + [2]\n  moan(y.slidein(3))\n} aftercare');
  assert.strictEqual(v7Plus.length, 0, `V7 reassigned '+' stale type false positive: ${JSON.stringify(v7Plus)}`);

  // V9: hoisted pose mutation & loop back-edge reassignment invalidate stale inferred types
  const v9Hoist = diagsOf('touch val = 0\npose switch_str() { val = "hello" }\nforeplay {\n  switch_str()\n  moan(val.scream())\n} aftercare');
  assert.strictEqual(v9Hoist.length, 0, `V9 hoisted pose mutation false positive: ${JSON.stringify(v9Hoist)}`);
  const v9Loop = diagsOf('foreplay {\n  touch cur = "hello"\n  caress i in edging 2 {\n    probe cur fits List { cur.slidein(i) }\n    cur = [1, 2]\n  }\n} aftercare');
  assert.strictEqual(v9Loop.length, 0, `V9 loop back-edge mutation false positive: ${JSON.stringify(v9Loop)}`);

  // V10: narrowest enclosing scope wins over later root-scope variable in resolveVariableAt
  const v10Src = 'foreplay {\n  pose f(x) { moan(x) }\n  touch x = 123\n  f("hi")\n} aftercare';
  const v10Info = analyzeDocument(v10Src);
  const v10Use = v10Src.indexOf('moan(x)') + 5;
  const v10Resolved = analyzer.resolveVariableAt(v10Info, 'x', v10Use);
  assert.ok(v10Resolved && v10Resolved.isParam, `V10 expected param 'x', got: ${JSON.stringify(v10Resolved)}`);

  // V12: languageData.js parameter names match Python runtime (f / seq)
  for (const [owner, mName, expectedParam] of [
    ['List', 'dressup', 'f'],
    ['List', 'seduce', 'f'],
    ['List', 'melt', 'f'],
    ['List', 'stroke', 'f'],
    ['Dict', 'seduce', 'f'],
    ['Harem', 'seduce', 'f'],
    ['Harem', 'dressup', 'f'],
    ['Harem', 'stroke', 'f'],
  ]) {
    const entry = lang.METHODS_BY_TYPE[owner].find((m) => m.label === mName);
    const firstParam = entry && entry.params[0] && (typeof entry.params[0] === 'string' ? entry.params[0] : entry.params[0].label);
    assert.strictEqual(firstParam, expectedParam, `V12 ${owner}.${mName} param mismatch: ${JSON.stringify(entry && entry.params)}`);
  }
  const pickEntry = lang.STDLIB['std/pleasure'].members.find((m) => m.label === 'pick');
  const pickParam = pickEntry && pickEntry.params[0] && (typeof pickEntry.params[0] === 'string' ? pickEntry.params[0] : pickEntry.params[0].label);
  assert.strictEqual(pickParam, 'seq', `V12 pleasure.pick param mismatch: ${JSON.stringify(pickEntry && pickEntry.params)}`);

  // V13: detectShellKind matches basename only
  assert.strictEqual(
    runner.detectShellKind('C:\\Users\\ash\\AppData\\Local\\Programs\\nu\\nu.exe', 'win32'),
    'powershell',
    'V13 must not match "sh" inside directory names'
  );

  // C12: keyword-named role field accepted as keyword arg in JS parser/analyzer
  const c12Diags = diagsOf('role Config { exposed touch pace = 10 }\nforeplay { touch c = Config(pace=20) } aftercare');
  assert.strictEqual(c12Diags.length, 0, `C12 keyword-named role field kwarg failed: ${JSON.stringify(c12Diags)}`);

  // Residual audit regressions & structural JS guardrails
  // V6: unary / not / pow deep recursion hits nesting guard & RangeError catch produces well-formed diagnostic
  for (const deepSrc of [
    'foreplay { ' + '-'.repeat(20000) + '1 } aftercare',
    'foreplay { ' + 'not '.repeat(200) + 'hard } aftercare',
    'foreplay { ' + '2 ** '.repeat(200) + '1 } aftercare',
  ]) {
    const deepRes = parser.parseLustyx(deepSrc);
    assert.ok(deepRes.diagnostics.length > 0, 'V6 deep unary/not/pow must emit diagnostic');
    const d0 = deepRes.diagnostics[0];
    assert.strictEqual(typeof d0.message, 'string', `V6 diagnostic message must be string: ${JSON.stringify(d0)}`);
    assert.strictEqual(d0.code, 'syntax-error', `V6 diagnostic code mismatch: ${JSON.stringify(d0)}`);
    assert.strictEqual(d0.severity, 'error', `V6 diagnostic severity mismatch: ${JSON.stringify(d0)}`);
  }

  // C5: punish (LustTypeError) and punish (Number) emit syntax-error in JS parser
  for (const badName of ['LustTypeError', 'Number', 'String']) {
    const c5Res = parser.parseLustyx(`foreplay { beg { moan(1) } punish (${badName}) { moan(2) } } aftercare`);
    assert.ok(
      c5Res.diagnostics.some((d) => d.code === 'syntax-error'),
      `C5 punish (${badName}) must emit syntax-error: ${JSON.stringify(c5Res.diagnostics)}`
    );
  }

  // V3 & V7: shadowed CallExpr / inferExpressionType / inferStrictAstType ternary Dry
  const v3CallDiags = diagsOf('role Foo { exposed touch x = 1 }\npose demo(Foo, harem) {\n  touch a = Foo()\n  moan(a.scream())\n  touch b = harem()\n  moan(b.scream())\n}\nforeplay { demo(() -> "hi", () -> "yo") } aftercare');
  assert.strictEqual(v3CallDiags.length, 0, `V3 shadowed CallExpr false positive: ${JSON.stringify(v3CallDiags)}`);
  const v3ShadowSrc = 'invite "std/pleasure" as p\nrole Foo { exposed touch x = 1 }\npose demo(p, Foo) {\n  p\n  Foo\n}\nforeplay { demo("hi", 1) } aftercare';
  const v3ShadowInfo = analyzeDocument(v3ShadowSrc);
  const pOff = v3ShadowSrc.indexOf('  p\n') + 2;
  const fooOff = v3ShadowSrc.indexOf('  Foo\n') + 2;
  assert.strictEqual(analyzer.inferExpressionType('p', v3ShadowInfo, pOff), null, 'V3 param p must shadow import p');
  assert.strictEqual(analyzer.inferExpressionType('Foo', v3ShadowInfo, fooOff), null, 'V3 param Foo must shadow role Foo');
  const v7UncSrc = 'foreplay {\n  touch v = "hi"\n  v = 123\n  moan(v)\n} aftercare';
  const v7UncInfo = analyzeDocument(v7UncSrc);
  assert.strictEqual(
    analyzer.inferExpressionType('v', v7UncInfo, v7UncSrc.indexOf('moan(v)') + 5),
    null,
    'V7 inferExpressionType must respect typeUncertain'
  );
  const v7TernaryDiags = diagsOf('role Cache { exposed pose get(k) { climax k } }\nforeplay {\n  touch a = dry\n  touch b = dry\n  moan((hard ? a : b).get("k"))\n} aftercare');
  assert.strictEqual(v7TernaryDiags.length, 0, `V7 ternary Dry false positive: ${JSON.stringify(v7TernaryDiags)}`);

  // V5: Hover and SignatureHelp inside role method prefer enclosing role member over outer pose
  const v5Src = 'pose greet(a, b) { climax a + b }\nrole Maid {\n  exposed pose greet(x) { climax x }\n  exposed pose run() { moan(greet("hi")) }\n}\nforeplay { touch m = Maid(); m.run() } aftercare';
  const v5Info = analyzeDocument(v5Src);
  const v5CallOff = v5Src.indexOf('greet("hi")');
  const v5Hover = intellisense.computeHover(v5Info, v5CallOff, 'greet', v5CallOff, v5Src);
  assert.ok(v5Hover && v5Hover.markdown.includes('pose greet(x)'), `V5 hover must prefer Maid.greet(x): ${JSON.stringify(v5Hover)}`);
  const v5Sig = intellisense.computeSignatureHelp(v5Info, v5CallOff + 'greet('.length, {});
  assert.ok(v5Sig && v5Sig.signatures[0].label.includes('Maid.greet(x)'), `V5 sigHelp must prefer Maid.greet(x): ${JSON.stringify(v5Sig)}`);

  // V9: loop callback/lambda mutation marks outer variable typeUncertain
  const v9LambdaDiags = diagsOf('foreplay {\n  touch val = 0\n  caress i in 1 till 2 {\n    probe i == 2 { moan(val.scream()) }\n    [1].stroke(x -> { val = "hello" })\n  }\n} aftercare');
  assert.strictEqual(v9LambdaDiags.length, 0, `V9 loop lambda mutation false positive: ${JSON.stringify(v9LambdaDiags)}`);

  // V10: hoisted pose above foreplay resolves foreplay root variable
  const v10RootSrc = 'pose helper() { moan(x) }\nforeplay {\n  touch x = 123\n  helper()\n} aftercare';
  const v10RootInfo = analyzeDocument(v10RootSrc);
  const v10RootRes = analyzer.resolveVariableAt(v10RootInfo, 'x', v10RootSrc.indexOf('moan(x)') + 5);
  assert.ok(v10RootRes && v10RootRes.name === 'x', 'V10 hoisted pose must resolve foreplay root var');

  // R4 parity: findRoleInit skips inherited locked init
  const r4Info = analyzeDocument('dom role GP { exposed touch x = 0; exposed pose init(v) { self.x = v } }\ndom role P sub GP { locked pose init() { self.x = 99 } }\nrole C sub P { exposed touch y = 1 }\nforeplay { touch c = C(42) } aftercare');
  const r4Init = analyzer.findRoleInit(r4Info, 'C');
  assert.ok(r4Init && r4Init.declaredIn === 'GP', `R4 findRoleInit must skip inherited locked init: ${JSON.stringify(r4Init)}`);

  // Reverse contract bypass in analyzer.js
  const revContractDiags = diagsOf('contract Greeter { pose greet() }\ndom role Base binds Greeter { exposed pose greet() { climax "hi" } }\nrole Child sub Base { exposed touch greet = "x" }\nforeplay { touch c = Child() } aftercare');
  assert.ok(revContractDiags.some((d) => d.code === 'contract-breach'), 'Reverse contract field shadowing must emit contract-breach');

  // V14 prototype-key fuzzing across analyzer + intellisense
  for (const protoKey of ['toString', 'valueOf', 'constructor']) {
    const pSrc = `invite "${protoKey}" as m\nrole R {\n  exposed pose ${protoKey}() { climax 1 }\n  exposed pose run() { ${protoKey}() }\n}\nforeplay {\n  touch r = R()\n  r.${protoKey}()\n  moan(${protoKey})\n} aftercare`;
    const pInfo = analyzeDocument(pSrc);
    const declOff = pSrc.indexOf(`pose ${protoKey}()`) + 5;
    const declHover = intellisense.computeHover(pInfo, declOff, protoKey, declOff, pSrc);
    assert.ok(declHover && !declHover.markdown.includes('undefined'), `V14 decl hover corrupted for ${protoKey}: ${JSON.stringify(declHover)}`);
    const callOff = pSrc.indexOf(`r.${protoKey}()`) + 2;
    const callHover = intellisense.computeHover(pInfo, callOff, protoKey, callOff, pSrc);
    assert.ok(callHover && !callHover.markdown.includes('undefined'), `V14 member hover corrupted for ${protoKey}: ${JSON.stringify(callHover)}`);
    const impOff = pSrc.indexOf(`moan(${protoKey})`) + 5;
    const impHover = intellisense.computeHover(pInfo, impOff, protoKey, impOff, pSrc);
    assert.ok(!impHover || !impHover.markdown.includes('undefined'), `V14 var/special hover corrupted for ${protoKey}: ${JSON.stringify(impHover)}`);
    intellisense.computeCompletions(pInfo, callOff, pSrc.slice(0, callOff), pSrc.slice(callOff), {});
    intellisense.computeSignatureHelp(pInfo, callOff + protoKey.length + 1, {});
  }

  // Mock vscode provider load & smoke test (catches missing imports like findEnclosingRole in providers.js)
  {
    const Module = require('module');
    const origLoad = Module._load;
    let defProvider = null;
    const fakeVscode = {
      Position: class Position { constructor(line, character) { this.line = line; this.character = character; } },
      Range: class Range { constructor(a, b, c, d) { if (typeof a === 'number') { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } else { this.start = a; this.end = b; } } },
      Location: class Location { constructor(uri, range) { this.uri = uri; this.range = range; } },
      Uri: { file: (f) => ({ scheme: 'file', fsPath: f, toString: () => f }) },
      languages: {
        registerDefinitionProvider: (_lang, provider) => { defProvider = provider; return { dispose() {} }; },
        registerCompletionItemProvider: () => ({ dispose() {} }),
        registerHoverProvider: () => ({ dispose() {} }),
        registerSignatureHelpProvider: () => ({ dispose() {} }),
        registerDocumentSymbolProvider: () => ({ dispose() {} }),
        registerCodeActionsProvider: () => ({ dispose() {} }),
        registerDocumentSemanticTokensProvider: () => ({ dispose() {} }),
      },
      workspace: {
        getConfiguration: () => ({ get: () => undefined }),
        workspaceFolders: [],
      },
      DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 },
      DiagnosticTag: { Deprecated: 2 },
      CompletionItemKind: {},
      SymbolKind: {},
      CodeActionKind: { QuickFix: 'quickfix' },
      SemanticTokensLegend: class SemanticTokensLegend {},
      SemanticTokensBuilder: class SemanticTokensBuilder {},
      MarkdownString: class MarkdownString {},
    };
    const statePath = require.resolve(path.join(VSCODE_DIR, 'src', 'state.js'));
    const provPath = require.resolve(path.join(VSCODE_DIR, 'src', 'providers.js'));
    delete require.cache[statePath];
    delete require.cache[provPath];
    Module._load = function (request, parent, isMain) {
      if (request === 'vscode') return fakeVscode;
      return origLoad.apply(this, arguments);
    };
    try {
      const stateMod = require(statePath);
      const provMod = require(provPath);
      const tmpModDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lustyx-vs-'));
      try {
        const tsFile = path.join(tmpModDir, 'toString.lx');
        fs.writeFileSync(tsFile, 'foreplay {} aftercare\n', 'utf8');
        const fakeMain = { uri: { scheme: 'file', fsPath: path.join(tmpModDir, 'main.lx') } };
        assert.strictEqual(
          stateMod.resolveLocalModuleFile(fakeMain, 'toString'),
          tsFile,
          'V14 state.resolveLocalModuleFile must not confuse "toString" with STDLIB'
        );
      } finally {
        fs.rmSync(tmpModDir, { recursive: true, force: true });
      }

      provMod.createDefinitionProvider();
      const defSrc = 'pose greet(a, b) { climax a + b }\nrole Maid {\n  exposed pose greet(x) { climax x }\n  exposed pose run() { greet("hi") }\n}\nforeplay {} aftercare';
      const defInfo = analyzeDocument(defSrc);
      const docStub = {
        uri: fakeVscode.Uri.file('/tmp/def_test.lx'),
        languageId: 'lustyx',
        version: 1,
        getText: (range) => {
          if (!range) return defSrc;
          return defSrc.slice(
            defInfo.lineIndex.offsetAt(range.start.line, range.start.character),
            defInfo.lineIndex.offsetAt(range.end.line, range.end.character)
          );
        },
        getWordRangeAtPosition: (pos) => {
          const off = defInfo.lineIndex.offsetAt(pos.line, pos.character);
          let s = off;
          let e = off;
          while (s > 0 && /[\p{L}\p{N}_]/u.test(defSrc[s - 1])) s--;
          while (e < defSrc.length && /[\p{L}\p{N}_]/u.test(defSrc[e])) e++;
          return e > s ? new fakeVscode.Range(defInfo.lineIndex.positionAt(s).line, defInfo.lineIndex.positionAt(s).character, defInfo.lineIndex.positionAt(e).line, defInfo.lineIndex.positionAt(e).character) : undefined;
        },
      };
      const callPos = defInfo.lineIndex.positionAt(defSrc.indexOf('greet("hi")'));
      const loc = defProvider.provideDefinition(docStub, callPos);
      assert.ok(loc && loc.range.start.line === 2, `V5 providers.provideDefinition must jump to Maid.greet (line 2): ${JSON.stringify(loc)}`);
    } finally {
      Module._load = origLoad;
      delete require.cache[statePath];
      delete require.cache[provPath];
    }
  }

  // V8: POSIX Code Runner single-quoting + live interactive cmd.exe test on Windows
  const crPosix = runner.buildCodeRunnerExecutorCommand(
    { ok: true, mode: 'executable', executable: '/usr/local/bin/lustyx', source: 'path' },
    { platform: 'linux', extraArgs: ['--tag=$foo', '`id`'] }
  );
  assert.ok(crPosix.includes("'--tag=$foo'"), `V8 POSIX Code Runner must single-quote $: ${crPosix}`);
  assert.ok(crPosix.includes("'`id`'"), `V8 POSIX Code Runner must single-quote backticks: ${crPosix}`);
  if (process.platform === 'win32') {
    const { spawnSync } = require('child_process');
    for (const pyPath of ['C:\\My Folder\\Lustyx', 'C:\\Work (dev)\\Lustyx', 'C:\\Work & dev\\Lustyx']) {
      const cmdLine = runner.formatTerminalCommand(
        ['python', '-c', "import os, sys; print('PY=' + repr(os.environ.get('PYTHONPATH'))); print('ARG=' + repr(sys.argv[1]))", 'prefix%OS%suffix'],
        'cmd',
        { pythonPath: pyPath }
      );
      for (const existing of [undefined, 'C:\\other', pyPath]) {
        const env = { ...process.env };
        if (existing) env.PYTHONPATH = existing; else delete env.PYTHONPATH;
        const r = spawnSync('cmd.exe', ['/d', '/q'], { input: cmdLine + '\r\nexit\r\n', env, encoding: 'utf8' });
        assert.strictEqual(r.stderr.trim(), '', `V8 cmd.exe stderr for ${pyPath} (existing=${existing}): ${r.stderr}`);
        assert.ok(r.stdout.includes("ARG='prefix%OS%suffix'"), `V8 cmd.exe must not expand %OS%: ${r.stdout}`);
        const expectedPy = !existing ? pyPath : (existing === pyPath ? pyPath : `${pyPath};${existing}`);
        assert.ok(r.stdout.includes(`PY=${JSON.stringify(expectedPy).replace(/^"|"$/g, "'").replace(/\\\\/g, '\\\\')}`) || r.stdout.includes(expectedPy), `V8 cmd.exe PYTHONPATH mismatch for ${pyPath}: ${r.stdout}`);
      }
    }
  }
  // Null-prototype lookup tables & unified inferStrictAstType export check
  assert.strictEqual(lang.STDLIB.toString, undefined, 'STDLIB must have null prototype');
  assert.strictEqual(lang.SPECIAL_METHODS.valueOf, undefined, 'SPECIAL_METHODS must have null prototype');
  assert.strictEqual(lang.METHODS_BY_TYPE.constructor, undefined, 'METHODS_BY_TYPE must have null prototype');
  assert.strictEqual(typeof lang.getOwn, 'function', 'languageData must export shared getOwn');
  assert.strictEqual(
    require(path.join(VSCODE_DIR, 'src', 'calls.js')).inferStrictAstType,
    require(path.join(VSCODE_DIR, 'src', 'symbols.js')).inferStrictAstType,
    'calls.js must re-export unified inferStrictAstType from symbols.js'
  );

  // =========================================================================
  // Round-3 sibling-bug regressions (B1-B10, B12, B13, C1, C4)
  // =========================================================================
  {
    const { parseLustyx } = require(path.join(VSCODE_DIR, 'parser.js'));
    const {
      computeHover,
      computeSignatureHelp,
      computeCompletions,
    } = require(path.join(VSCODE_DIR, 'intellisense.js'));

    // B1: deeply nested moan-strings enforce MAX_PARSE_DEPTH without uncaught RangeError
    const moan200 = 'foreplay { touch s = ' + 'm"{'.repeat(200) + '1' + '}"'.repeat(200) + ' } aftercare';
    const p200 = parseLustyx(moan200);
    assert.ok(p200.diagnostics.length > 0, 'B1 depth-200 nested moan-string must report depth diagnostic');
    const moan4000 = 'foreplay { touch s = ' + 'm"{'.repeat(4000) + '1' + '}"'.repeat(4000) + ' } aftercare';
    const a4000 = analyzeDocument(moan4000);
    assert.ok(a4000.diagnostics.length > 0, 'B1 depth-4000 nested moan-string must not throw RangeError');

    // B2: block-local role and contract must not overwrite top-level rolesByName / contractsByName
    const b2RoleSrc = [
      'role User {',
      '  exposed touch name = "global"',
      '  exposed pose greet() { climax self.name }',
      '}',
      'foreplay {',
      '  probe hard {',
      '    role User { exposed touch id = 1 }',
      '    touch u1 = User(1)',
      '  }',
      '  touch u2 = User(name="Alice")',
      '  moan(u2.greet())',
      '} aftercare',
    ].join('\n');
    const b2RoleDiags = analyzeDocument(b2RoleSrc).diagnostics.filter(
      (d) => d.code === 'unexpected-keyword-arg' || d.code === 'unknown-method'
    );
    assert.strictEqual(b2RoleDiags.length, 0, `B2 local role must not overwrite top-level User: ${JSON.stringify(b2RoleDiags)}`);
    const b2ContractSrc = [
      'contract C { exposed pose ok() }',
      'foreplay {',
      '  probe hard { contract C { exposed pose bad(x, y) } }',
      '  role Impl binds C { exposed pose ok() { climax 1 } }',
      '} aftercare',
    ].join('\n');
    const b2ContractDiags = analyzeDocument(b2ContractSrc).diagnostics.filter((d) => d.code === 'contract-breach');
    assert.strictEqual(b2ContractDiags.length, 0, `B2 local contract must not overwrite top-level C: ${JSON.stringify(b2ContractDiags)}`);

    // B3: getRoleMembersFromMaps MRO field <-> method mutual shadowing
    const b3MethodShadowsField = [
      'dom role Parent { exposed chastity act = 1 }',
      'role Child sub Parent { exposed pose act() { climax 2 } }',
      'foreplay { touch r = Child().act() } aftercare',
    ].join('\n');
    assert.strictEqual(
      analyzeDocument(b3MethodShadowsField).diagnostics.filter((d) => d.code === 'not-callable').length,
      0,
      'B3 child method shadowing parent field must be callable'
    );
    const b3FieldShadowsMethod = [
      'dom role Parent { exposed pose act() { climax 1 } }',
      'role Child sub Parent { exposed touch act = 99 }',
      'foreplay { touch c = Child(); moan(c.act) } aftercare',
    ].join('\n');
    const b3Info = analyzeDocument(b3FieldShadowsMethod);
    const b3ActIdx = b3FieldShadowsMethod.indexOf('c.act') + 2;
    const b3Hover = computeHover(b3Info, b3ActIdx, 'act', b3ActIdx);
    assert.ok(b3Hover && b3Hover.markdown.includes('Child') && b3Hover.markdown.includes('touch act'), `B3 child field must shadow parent method on hover: ${JSON.stringify(b3Hover)}`);

    // B4: freeuse static method callerRoleName & completion mode
    const b4Src = [
      'role Secret {',
      '  locked freeuse touch code = 42',
      '  locked freeuse pose calc(a, b) { climax a + b }',
      '  exposed touch inst_only = 7',
      '  exposed freeuse pose run() {',
      '    moan(code, calc(1, 2))',
      '  }',
      '}',
    ].join('\n');
    const b4Info = analyzeDocument(b4Src);
    const b4CodeIdx = b4Src.indexOf('moan(code') + 5;
    const b4CodeHover = computeHover(b4Info, b4CodeIdx, 'code', b4CodeIdx);
    assert.ok(b4CodeHover && b4CodeHover.markdown.includes('code'), `B4 hover on locked freeuse field must resolve: ${JSON.stringify(b4CodeHover)}`);
    const b4Sig = computeSignatureHelp(b4Info, b4Src.indexOf('calc(1, 2)') + 5);
    assert.ok(b4Sig && b4Sig.signatures[0].label.includes('calc'), `B4 signatureHelp on locked freeuse method must resolve: ${JSON.stringify(b4Sig)}`);
    const b4Comps = computeCompletions(b4Info, b4Src.indexOf('moan(code') + 5).items.map((i) => i.label);
    assert.ok(b4Comps.includes('code'), 'B4 completion inside freeuse method must include locked freeuse field');
    assert.ok(!b4Comps.includes('inst_only'), 'B4 completion inside freeuse method must not leak instance-only field');

    // B5: CallExpr in inferAstType must respect local pose shadowing builtins
    const b5Src = [
      'role Box { exposed pose m() { climax 1 } }',
      'pose test() {',
      '  pose taste(x) { climax Box() }',
      '  touch r = taste(1)',
      '  moan(r.m())',
      '}',
    ].join('\n');
    assert.strictEqual(
      analyzeDocument(b5Src).diagnostics.filter((d) => d.code === 'unknown-method').length,
      0,
      'B5 local pose shadowing builtin taste() must not infer String'
    );

    // B6: Hover & SignatureHelp prioritize local / role members over BUILTINS / top-level imports / roles
    const b6Src = [
      'invite "std/pleasure" as p',
      'role Item { exposed touch x = 1 }',
      'role Box {',
      '  exposed touch taste = 99',
      '  exposed pose moan(a, b) { climax a + b }',
      '  exposed pose run(p) {',
      '    touch Item = 123',
      '    moan(p, taste, Item)',
      '  }',
      '}',
    ].join('\n');
    const b6Info = analyzeDocument(b6Src);
    const b6CallIdx = b6Src.indexOf('moan(p, taste, Item)');
    const b6PHover = computeHover(b6Info, b6CallIdx + 5, 'p', b6CallIdx + 5);
    assert.ok(b6PHover && (b6PHover.markdown.includes('Parameter') || b6PHover.markdown.includes('매개변수')), `B6 hover on param p must prefer param over import: ${JSON.stringify(b6PHover)}`);
    const b6TasteHover = computeHover(b6Info, b6CallIdx + 8, 'taste', b6CallIdx + 8);
    assert.ok(b6TasteHover && b6TasteHover.markdown.includes('Box'), `B6 hover on field taste must prefer Box field over builtin: ${JSON.stringify(b6TasteHover)}`);
    const b6ItemHover = computeHover(b6Info, b6CallIdx + 15, 'Item', b6CallIdx + 15);
    assert.ok(b6ItemHover && b6ItemHover.markdown.includes('touch Item'), `B6 hover on local var Item must prefer local var over role: ${JSON.stringify(b6ItemHover)}`);
    const b6Sig = computeSignatureHelp(b6Info, b6CallIdx + 5);
    assert.ok(b6Sig && b6Sig.signatures[0].label.includes('Box.moan'), `B6 signatureHelp must prefer Box.moan over builtin: ${JSON.stringify(b6Sig)}`);

    // B7: externalRoleRef lookup must not let outer variable override enclosing role field
    const extModSrc = 'role Ext { exposed pose ext_only() { climax 1 } }';
    const extModInfo = analyzeDocument(extModSrc);
    const b7Src = [
      'invite "./ext.lx" as ext',
      'touch x = ext.Ext()',
      'role Local {',
      '  exposed touch x = 1',
      '  exposed pose run() { moan(x.custom_method()) }',
      '}',
    ].join('\n');
    const b7Diags = analyzeDocument(b7Src, {
      getExternalModule: (mp) => (mp === './ext.lx' ? extModInfo : null),
    }).diagnostics.filter((d) => d.code === 'unknown-method');
    assert.strictEqual(b7Diags.length, 0, `B7 enclosing role field must not be shadowed by outer externalRoleRef: ${JSON.stringify(b7Diags)}`);

    // B8: FantasyStmt subject and scene values mutation prescan
    for (const [label, body] of [
      ['subject', 'fantasy (() -> { x = Obj(); climax i })() { scene 1 { moan(i) } }'],
      ['scene-value', 'fantasy i { scene (() -> { x = Obj(); climax 1 })() { moan(i) } }'],
    ]) {
      const b8Src = [
        'role Obj { exposed pose ping() { climax 1 } }',
        'foreplay {',
        '  touch x = "hello"',
        '  caress i in [1, 2] {',
        '    probe i == 2 { moan(x.ping()) }',
        `    ${body}`,
        '  }',
        '} aftercare',
      ].join('\n');
      const b8Diags = analyzeDocument(b8Src).diagnostics.filter((d) => d.code === 'unknown-method');
      assert.strictEqual(b8Diags.length, 0, `B8 fantasy ${label} reassignment must mark x uncertain: ${JSON.stringify(b8Diags)}`);
    }

    // B9: cmd.exe quoting for pythonPath containing %OS% and trailing backslash argument
    if (process.platform === 'win32') {
      const { spawnSync } = require('child_process');
      const pyPct = 'C:\\tmp%OS%\\lustyx';
      const cmdPct = runner.formatTerminalCommand(
        ['python', '-c', "import os, sys; print('PY=' + repr(os.environ.get('PYTHONPATH'))); print('ARG=' + repr(sys.argv[1]))", 'C:\\dir with space\\'],
        'cmd',
        { pythonPath: pyPct }
      );
      for (const existing of [undefined, 'C:\\pre (1) & x']) {
        const env = { ...process.env };
        if (existing) env.PYTHONPATH = existing; else delete env.PYTHONPATH;
        const r = spawnSync('cmd.exe', ['/d', '/q'], { input: cmdPct + '\r\nexit\r\n', env, encoding: 'utf8' });
        assert.strictEqual(r.stderr.trim(), '', `B9 cmd.exe stderr: ${r.stderr}`);
        assert.ok(r.stdout.includes("ARG='C:\\\\dir with space\\\\'"), `B9 trailing backslash corrupted: ${r.stdout}`);
        const expected = existing ? `${pyPct};${existing}` : pyPct;
        assert.ok(r.stdout.includes(`PY='${expected.replace(/\\/g, '\\\\')}'`), `B9 PYTHONPATH %OS% expanded (existing=${existing}): ${r.stdout}`);
      }
    }

    // B10: punish (LustError) / punish (LustSyntaxError) allowed; typed punish (Err as Number) rejected
    for (const okName of ['LustError', 'LustSyntaxError']) {
      const okDiag = analyzeDocument(`foreplay { beg { spank "boom" } punish (${okName}) { moan(${okName}) } } aftercare`).diagnostics;
      assert.strictEqual(okDiag.filter((d) => d.code === 'syntax-error').length, 0, `B10 punish (${okName}) must be allowed: ${JSON.stringify(okDiag)}`);
    }
    const badTyped = parseLustyx('foreplay { beg { touch x = 1 } punish (LustRuntimeError as Number) { moan(1) } } aftercare');
    assert.ok(badTyped.diagnostics.length > 0, 'B10/A6 typed punish (LustRuntimeError as Number) must be rejected');

    // B12: top-level constant declared below foreplay appears in completion inside foreplay
    const b12Src = 'foreplay {\n  moan(APP)\n} aftercare\nchastity APP_NAME = "Lustyx"\n';
    const b12Comps = computeCompletions(analyzeDocument(b12Src), b12Src.indexOf('APP)') + 3).items.map((i) => i.label);
    assert.ok(b12Comps.includes('APP_NAME'), `B12 completion must include top-level APP_NAME below foreplay: ${b12Comps.slice(0, 20)}`);

    // B13: nested soothe blocks emit only 1 diagnostic per illegal climax
    const b13Diags = parseLustyx('foreplay { beg { moan(1) } soothe { beg { moan(2) } soothe { climax 0 } } } aftercare').diagnostics;
    assert.strictEqual(b13Diags.length, 1, `B13 nested soothe must emit exactly 1 diagnostic: ${JSON.stringify(b13Diags)}`);

    // C1 & C4: Execute real web/src/playground/app.js in a Node vm sandbox
    const vm = require('vm');
    const appJsPath = path.join(VSCODE_DIR, '..', 'web', 'src', 'playground', 'app.js');
    const appJsCode = fs.readFileSync(appJsPath, 'utf8');
    const wsPayload = {
      entry: 'main.lx',
      files: {
        'main.lx': 'foreplay { moan("ws-ok") } aftercare\n',
        'helper.lx': 'chastity X = 1\n',
        'dir/a.lx': 'touch a = 1\n',
        'dir': 'collision\n',
        './helper.lx': 'dup\n',
        '__proto__': 'evil\n',
      },
    };
    const wsHash = '#ws=b:' + Buffer.from(JSON.stringify(wsPayload), 'utf8').toString('base64');
    const makeEl = () => ({
      className: '',
      textContent: '',
      innerHTML: '',
      value: '',
      title: '',
      style: {},
      dataset: {},
      disabled: false,
      checked: false,
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      addEventListener() {},
      appendChild() {},
      setAttribute() {},
      removeAttribute() {},
      getAttribute() { return null; },
      querySelector() { return makeEl(); },
      querySelectorAll() { return []; },
      focus() {},
      click() {},
    });
    const elCache = new Map();
    const fakeDoc = {
      documentElement: { lang: 'ko', dataset: {}, getAttribute() { return null; }, setAttribute() {}, removeAttribute() {} },
      body: makeEl(),
      getElementById(id) {
        if (!elCache.has(id)) elCache.set(id, makeEl());
        return elCache.get(id);
      },
      querySelector() { return makeEl(); },
      querySelectorAll() { return []; },
      createElement() { return makeEl(); },
      addEventListener() {},
    };
    const editorValue = { text: '' };
    const fakeEditor = {
      getValue: () => editorValue.text,
      setValue: (v) => {
        if (typeof v !== 'string') throw new TypeError('editor.setValue expects string');
        editorValue.text = v;
      },
      focus() {},
      setLang() {},
      setTheme() {},
      highlightErrorLine() {},
    };
    const fakeWin = {
      __LUSTYX_TEST_HOOKS__: true,
      location: { hash: wsHash, pathname: '/playground/', search: '', href: `https://example.com/playground/${wsHash}` },
      history: { replaceState() {} },
      localStorage: { getItem() { return null; }, setItem() {} },
      matchMedia: () => ({ matches: false, addEventListener() {} }),
      addEventListener() {},
      LUSTYX_EXAMPLES: {
        hello_world: { files: { 'main.lx': 'foreplay { moan("hello") } aftercare\n' } },
      },
      LustEditorFactory: { createLustEditor: async () => fakeEditor },
      prompt: () => null,
      atob: (s) => Buffer.from(s, 'base64').toString('binary'),
      btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
      navigator: { clipboard: { writeText: async () => {} } },
    };
    const sandbox = {
      window: fakeWin,
      document: fakeDoc,
      TextEncoder,
      TextDecoder,
      Uint8Array,
      URLSearchParams,
      Worker: class { postMessage() {} terminate() {} addEventListener() {} },
      SharedArrayBuffer: undefined,
      setTimeout,
      clearTimeout,
      console: { log() {}, warn() {}, error() {} },
      fetch: async () => ({ ok: false }),
      prompt: () => null,
      atob: fakeWin.atob,
      btoa: fakeWin.btoa,
      navigator: fakeWin.navigator,
    };
    const pgDir = path.join(VSCODE_DIR, '..', 'web', 'src', 'playground');
    const uiI18nCode = fs.readFileSync(path.join(pgDir, 'ui-i18n.js'), 'utf8');
    const shareZipCode = fs.readFileSync(path.join(pgDir, 'share-zip.js'), 'utf8');
    vm.runInNewContext(uiI18nCode, sandbox, { filename: 'ui-i18n.js' });
    vm.runInNewContext(shareZipCode, sandbox, { filename: 'share-zip.js' });
    vm.runInNewContext(appJsCode, sandbox, { filename: 'app.js' });
    const hooks = fakeWin.__LUSTYX_TEST_HOOKS__;
    assert.strictEqual(typeof hooks.hasPathCollision, 'function', 'C1 app.js must define hasPathCollision()');
    (async () => {
      await hooks.resolveInitialWorkspace();
      const st = hooks.getState();
      assert.strictEqual(st.activeFile, 'main.lx', 'C1 #ws= must load shared workspace instead of hello_world');
      assert.strictEqual(st.files['main.lx'], wsPayload.files['main.lx'], 'C1 #ws= main.lx content mismatch');
      assert.strictEqual(st.files['helper.lx'], 'chastity X = 1\n', 'C1/C2 duplicate ./helper.lx must be skipped');
      assert.ok(!('dir' in st.files), 'C1 colliding dir file must be skipped');
      assert.strictEqual(Object.getPrototypeOf(st.files), null, 'C4 files map must have null prototype');
      assert.strictEqual(st.files['__proto__'], undefined, 'C4 __proto__ key must be rejected');

      hooks.setWorkspace({ 'main.lx': 'ok' }, 'constructor');
      assert.strictEqual(hooks.getState().activeFile, 'main.lx', 'C4 setWorkspace must ignore prototype key constructor');
      hooks.openFileAndHighlightLine('toString', 1);
      assert.strictEqual(hooks.getState().activeFile, 'main.lx', 'C4 openFileAndHighlightLine must ignore prototype key toString');
    })().catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
  }
}

// R2: Issue #45 — parameter-name completion suppression & context-aware snippets (including plain `role`)
{
  const vm = require('vm');
  const intellisense = require(path.join(VSCODE_DIR, 'intellisense'));

  function completeAtMarker(source, opts = {}) {
    const marker = '|';
    const offset = source.indexOf(marker);
    assert.ok(offset !== -1, `Missing marker in: ${source}`);
    const clean = source.slice(0, offset) + source.slice(offset + marker.length);
    const lineStart = clean.lastIndexOf('\n', offset - 1) + 1;
    const lineEndRaw = clean.indexOf('\n', offset);
    const lineEnd = lineEndRaw === -1 ? clean.length : lineEndRaw;
    const beforeCursor = clean.slice(lineStart, offset);
    const afterCursor = clean.slice(offset, lineEnd);
    const info = analyzer.analyzeDocument(clean);
    return intellisense.computeCompletions(info, offset, beforeCursor, afterCursor, opts);
  }

  // 1. Parameter name positions must suppress ALL completions (including dom-role)
  const suppressedParamCases = [
    ['pose init param', 'dom role Circle {\n  pose init(di|)\n}'],
    ['pose second param', 'pose fn(a, di|) {}'],
    ['multiline pose param after default list', 'exposed pose fn(\n  a = [1, 2],\n  di|\n) {}'],
    ['contract method param', 'contract Shape {\n  exposed pose area(di|)\n}'],
    ['arrow lambda param', 'foreplay {\n  touch f = (a, di|) -> a\n} aftercare'],
    ['role field decl name', 'dom role Circle {\n  intimate touch di|\n}'],
  ];
  for (const [label, src] of suppressedParamCases) {
    const res = completeAtMarker(src);
    assert.strictEqual(res, null, `Expected null completions for ${label}, got ${JSON.stringify(res && res.items && res.items.slice(0, 5).map((x) => x.label))}`);
  }

  // 2. Default-value expression after `=` still completes values, NOT declaration/statement snippets
  const defaultValRes = completeAtMarker('dom role Circle {\n  pose init(diameter = dr|) {}\n}');
  assert.ok(defaultValRes && defaultValRes.items.length > 0, 'Default value position must still offer completions');
  const defaultValLabels = new Set(defaultValRes.items.map((x) => x.label));
  assert.ok(defaultValLabels.has('dry'), 'Default value position must include dry');
  assert.ok(!defaultValRes.items.some((x) => x.kind === 'Snippet' && ['dom-role', 'role', 'foreplay', 'probe'].includes(x.label)), 'Default value position must not offer declaration/statement snippets');

  // 3. Call argument position offers variables like `diameter`, NOT declaration/statement snippets
  const callArgRes = completeAtMarker('foreplay {\n  touch diameter = 10\n  moan(di|)\n} aftercare');
  assert.ok(callArgRes && callArgRes.items.some((x) => x.label === 'diameter' && x.kind === 'Variable'), 'Call arg must offer diameter variable');
  assert.ok(!callArgRes.items.some((x) => x.kind === 'Snippet' && ['dom-role', 'role', 'foreplay', 'probe'].includes(x.label)), 'Call arg must not offer declaration/statement snippets');

  // 4. Top-level start of line offers composite snippets, bare keywords ranked ABOVE snippets, and NO pruned single-keyword snippets (Issue #46)
  const topRes = completeAtMarker('|');
  assert.ok(topRes && topRes.items.length > 0);
  for (const expected of ['foreplay', 'dom-role', 'role-sub', 'invite-pleasure']) {
    assert.ok(topRes.items.some((x) => x.label === expected && x.kind === 'Snippet'), `Top-level must include snippet ${expected}`);
  }
  for (const kw of ['role', 'foreplay', 'invite']) {
    assert.ok(topRes.items.some((x) => x.label === kw && x.kind === 'Keyword'), `Bare ${kw} keyword must remain available`);
  }
  for (const removed of ['role', 'contract', 'pose']) {
    assert.ok(!topRes.items.some((x) => x.label === removed && x.kind === 'Snippet'), `Pruned snippet ${removed} must not appear at top level`);
  }
  const topForeplayKw = topRes.items.find((x) => x.label === 'foreplay' && x.kind === 'Keyword');
  const topForeplaySnip = topRes.items.find((x) => x.label === 'foreplay' && x.kind === 'Snippet');
  assert.ok(topForeplayKw.sortText < topForeplaySnip.sortText, 'Keyword foreplay must sort above snippet foreplay');
  const topInviteKw = topRes.items.find((x) => x.label === 'invite' && x.kind === 'Keyword');
  const topInvitePleasureSnip = topRes.items.find((x) => x.label === 'invite-pleasure' && x.kind === 'Snippet');
  assert.ok(topInviteKw.sortText < topInvitePleasureSnip.sortText, 'Keyword invite must sort above snippet invite-pleasure');

  // 5. Inside foreplay { | } offers composite boilerplate snippets and keywords ranked above snippets, NOT pruned short snippets or top-level-only snippets
  const fpBodyRes = completeAtMarker('foreplay {\n  |\n} aftercare');
  assert.ok(fpBodyRes);
  for (const expected of ['probe-deny', 'fantasy', 'caress2', 'beg-punish', 'dom-role', 'cuffs']) {
    assert.ok(fpBodyRes.items.some((x) => x.label === expected && x.kind === 'Snippet'), `foreplay body must include snippet ${expected}`);
  }
  for (const kw of ['probe', 'thrust', 'caress', 'fantasy']) {
    assert.ok(fpBodyRes.items.some((x) => x.label === kw && x.kind === 'Keyword'), `foreplay body must include keyword ${kw}`);
  }
  for (const forbidden of ['probe', 'thrust', 'caress', 'pose', 'role', 'contract', 'foreplay', 'invite-pleasure']) {
    assert.ok(!fpBodyRes.items.some((x) => x.label === forbidden && x.kind === 'Snippet'), `foreplay body must not include snippet ${forbidden}`);
  }
  const fpProbeKw = fpBodyRes.items.find((x) => x.label === 'probe' && x.kind === 'Keyword');
  const fpProbeDenySnip = fpBodyRes.items.find((x) => x.label === 'probe-deny' && x.kind === 'Snippet');
  assert.ok(fpProbeKw.sortText < fpProbeDenySnip.sortText, 'Keyword probe must sort above snippet probe-deny');
  const fpFantasyKw = fpBodyRes.items.find((x) => x.label === 'fantasy' && x.kind === 'Keyword');
  const fpFantasySnip = fpBodyRes.items.find((x) => x.label === 'fantasy' && x.kind === 'Snippet');
  assert.ok(fpFantasyKw.sortText < fpFantasySnip.sortText, 'Keyword fantasy must sort above snippet fantasy');

  // 6. Inside role body offers `init`/`voice`, NOT pruned `pose` or statement/declaration snippets
  const roleBodyRes = completeAtMarker('dom role Circle {\n  |\n}');
  assert.ok(roleBodyRes);
  assert.ok(roleBodyRes.items.some((x) => x.label === 'init'), 'role body must include init');
  assert.ok(roleBodyRes.items.some((x) => x.label === 'voice'), 'role body must include voice');
  for (const forbidden of ['pose', 'dom-role', 'role', 'foreplay', 'probe', 'probe-deny']) {
    assert.ok(!roleBodyRes.items.some((x) => x.label === forbidden && x.kind === 'Snippet'), `role body must not include snippet ${forbidden}`);
  }

  // 7. Hyphenated snippet prefix sets replaceLength cleanly
  const hyphenRes = completeAtMarker('dom-r|');
  const domRoleSnip = hyphenRes && hyphenRes.items.find((x) => x.label === 'dom-role' && x.kind === 'Snippet');
  assert.ok(domRoleSnip, 'dom-r| must match dom-role snippet');
  assert.strictEqual(domRoleSnip.replaceLength, 5, 'dom-r| must set replaceLength=5 on dom-role');
  const probeHyphenRes = completeAtMarker('foreplay {\n  probe-d|\n} aftercare');
  const probeDenySnip = probeHyphenRes && probeHyphenRes.items.find((x) => x.label === 'probe-deny' && x.kind === 'Snippet');
  assert.ok(probeDenySnip, 'probe-d| must match probe-deny snippet');
  assert.strictEqual(probeDenySnip.replaceLength, 7, 'probe-d| must set replaceLength=7 on probe-deny');

  // 8. Browser bundle exposes the updated computeCompletions behavior (Issue #46)
  const bundlePath = path.join(REPO_ROOT, 'web', 'dist', 'playground', 'vendor', 'lustyx-lang.js');
  if (fs.existsSync(bundlePath)) {
    const sandbox = { console };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(bundlePath, 'utf8'), sandbox, { filename: 'lustyx-lang.js' });
    const paramSrc = 'dom role Circle {\n  pose init(di)\n}';
    const paramOff = paramSrc.indexOf('di)') + 2;
    assert.strictEqual(
      sandbox.LustyxLang.computeCompletions(sandbox.LustyxLang.analyzeDocument(paramSrc), paramOff, '  pose init(di', ')', {}),
      null,
      'Bundled lustyx-lang.js must suppress completions in parameter names'
    );
    const bTop = sandbox.LustyxLang.computeCompletions(sandbox.LustyxLang.analyzeDocument(''), 0, '', '', {});
    const bTopForeplayKw = bTop && bTop.items.find((x) => x.label === 'foreplay' && x.kind === 'Keyword');
    const bTopForeplaySnip = bTop && bTop.items.find((x) => x.label === 'foreplay' && x.kind === 'Snippet');
    assert.ok(bTopForeplayKw && bTopForeplaySnip && bTopForeplayKw.sortText < bTopForeplaySnip.sortText, 'Bundled lustyx-lang.js must sort keyword foreplay above snippet foreplay');
    const fpSrc = 'foreplay {\n  \n} aftercare';
    const bFp = sandbox.LustyxLang.computeCompletions(sandbox.LustyxLang.analyzeDocument(fpSrc), fpSrc.indexOf('\n  \n') + 3, '  ', '', {});
    assert.ok(bFp && !bFp.items.some((x) => x.label === 'probe' && x.kind === 'Snippet'), 'Bundled lustyx-lang.js must not include pruned probe snippet');
    assert.ok(bFp && bFp.items.some((x) => x.label === 'probe-deny' && x.kind === 'Snippet'), 'Bundled lustyx-lang.js must include probe-deny snippet');
  }
}

// R3. Fuzz-discovered regressions: parser-level invalid-punish-type & explicit ChastityViolationError catch suppression
{
  const typoPunish = 'foreplay {\n  beg { touch x = 1 } punish (LustRuntttimeError as e) { moan(e.kind) }\n} aftercare\n';
  const typoParsed = parser.parseLustyx(typoPunish).diagnostics.filter((d) => d.code === 'invalid-punish-type');
  const typoAnalyzed = analyzer.analyzeDocument(typoPunish).diagnostics.filter((d) => d.code === 'invalid-punish-type');
  assert.strictEqual(typoParsed.length, 1, `parseLustyx must report exactly 1 invalid-punish-type, got: ${JSON.stringify(typoParsed)}`);
  assert.strictEqual(typoAnalyzed.length, 1, `analyzeDocument must report exactly 1 invalid-punish-type (no duplicate), got: ${JSON.stringify(typoAnalyzed)}`);

  const uncatchablePunish = 'foreplay {\n  beg { touch x = 1 } punish (LustSyntaxError as e) { moan(e.kind) }\n} aftercare\n';
  assert.strictEqual(
    parser.parseLustyx(uncatchablePunish).diagnostics.filter((d) => d.code === 'invalid-punish-type').length,
    1,
    'parseLustyx must reject uncatchable LustSyntaxError in punish clause'
  );
  assert.strictEqual(
    analyzer.analyzeDocument(uncatchablePunish).diagnostics.filter((d) => d.code === 'invalid-punish-type').length,
    1,
    'analyzeDocument must report exactly 1 invalid-punish-type for LustSyntaxError'
  );

  const explicitChastity = 'chastity TARGET = "World"\nforeplay {\n  beg { TARGET = "Goodbye" } punish (ChastityViolationError as e) { whimper(e.kind) }\n} aftercare\n';
  assert.strictEqual(
    analyzer.analyzeDocument(explicitChastity).diagnostics.filter((d) => d.code === 'chastity-violation').length,
    0,
    'Explicit punish (ChastityViolationError as e) must suppress chastity-violation inside beg block'
  );

  const catchAllChastity = 'chastity TARGET = "World"\nforeplay {\n  beg { TARGET = "Goodbye" } punish (err) { whimper(err.kind) }\n} aftercare\n';
  assert.strictEqual(
    analyzer.analyzeDocument(catchAllChastity).diagnostics.filter((d) => d.code === 'chastity-violation').length,
    1,
    'Catch-all punish (err) must still report chastity-violation'
  );

  const plainChastity = 'chastity TARGET = "World"\nforeplay {\n  TARGET = "Goodbye"\n} aftercare\n';
  assert.strictEqual(
    analyzer.analyzeDocument(plainChastity).diagnostics.filter((d) => d.code === 'chastity-violation').length,
    1,
    'Plain chastity reassignment must report chastity-violation'
  );
}

// R4. Unified resolveSymbolAt shadowing precedence integration tests
{
  const intelli = require(path.join(VSCODE_DIR, 'intellisense.js'));
  const Module = require('module');
  const origLoad = Module._load;

  function withDefProvider(fn) {
    let defProvider = null;
    const fakeVscode = {
      workspace: {
        getConfiguration: () => ({ get: (_key, fallback) => fallback }),
      },
      languages: {
        registerDefinitionProvider: (_lang, provider) => {
          defProvider = provider;
          return { dispose() {} };
        },
      },
      Uri: { file: (p) => ({ fsPath: p, scheme: 'file', toString: () => `file://${p}` }) },
      Position: class Position {
        constructor(line, character) {
          this.line = line;
          this.character = character;
        }
      },
      Range: class Range {
        constructor(a, b, c, d) {
          if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
            this.start = a;
            this.end = b;
          } else {
            this.start = { line: a, character: b };
            this.end = { line: c, character: d };
          }
        }
      },
      Location: class Location {
        constructor(uri, range) {
          this.uri = uri;
          this.range = range;
        }
      },
      CompletionItemKind: {},
      MarkdownString: class MarkdownString {},
    };
    const statePath = require.resolve(path.join(VSCODE_DIR, 'src', 'state.js'));
    const provPath = require.resolve(path.join(VSCODE_DIR, 'src', 'providers.js'));
    delete require.cache[statePath];
    delete require.cache[provPath];
    Module._load = function (request) {
      if (request === 'vscode') return fakeVscode;
      return origLoad.apply(this, arguments);
    };
    try {
      const provMod = require(provPath);
      provMod.createDefinitionProvider();
      let stubSeq = 0;
      const makeDocStub = (src, info) => {
        const uri = fakeVscode.Uri.file(`/tmp/r4_test_${++stubSeq}.lx`);
        return {
          uri,
          languageId: 'lustyx',
          version: 1,
          getText: (range) => {
            if (!range) return src;
            return src.slice(
              info.lineIndex.offsetAt(range.start.line, range.start.character),
              info.lineIndex.offsetAt(range.end.line, range.end.character)
            );
          },
          getWordRangeAtPosition: (pos) => {
            const off = info.lineIndex.offsetAt(pos.line, pos.character);
            let s = off;
            let e = off;
            while (s > 0 && /[\p{L}\p{N}_]/u.test(src[s - 1])) s--;
            while (e < src.length && /[\p{L}\p{N}_]/u.test(src[e])) e++;
            return e > s
              ? new fakeVscode.Range(
                  info.lineIndex.positionAt(s).line,
                  info.lineIndex.positionAt(s).character,
                  info.lineIndex.positionAt(e).line,
                  info.lineIndex.positionAt(e).character
                )
              : undefined;
          },
        };
      };
      return fn(defProvider, makeDocStub);
    } finally {
      Module._load = origLoad;
      delete require.cache[statePath];
      delete require.cache[provPath];
    }
  }

  withDefProvider((defProvider, makeDocStub) => {
    // 1. Local variable > enclosing role field > outer global
    const s1 = [
      'chastity val = 100',
      'role Box {',
      '  exposed touch val = "field"',
      '  exposed pose read() {',
      '    touch val = hard',
      '    moan(val)',
      '  }',
      '}',
      'foreplay {} aftercare',
    ].join('\n');
    const i1 = analyzer.analyzeDocument(s1);
    const o1 = s1.indexOf('moan(val)') + 5;
    const r1 = analyzer.resolveSymbolAt(i1, 'val', o1);
    assert.strictEqual(r1.kind, 'variable', 'Local var must beat role field and outer global');
    assert.strictEqual(r1.symbol.inferredType, 'Bool');
    assert.strictEqual(analyzer.inferExpressionType('val', i1, o1), 'Bool');
    assert.ok(intelli.computeHover(i1, o1, 'val', o1).markdown.includes('touch val: Bool'));
    const c1 = intelli.computeCompletions(i1, o1, '    moan(', 'val)', {});
    assert.strictEqual(c1.items.find((x) => x.label === 'val').kind, 'Variable');
    const loc1 = defProvider.provideDefinition(makeDocStub(s1, i1), i1.lineIndex.positionAt(o1));
    assert.strictEqual(loc1.range.start.line, 4, 'Definition must jump to local touch val (line 4)');

    // 2. Inner block pose x > outer param touch x (narrower scope span wins)
    const s2 = [
      'pose outer(x) {',
      '  probe hard {',
      '    pose x(a) { climax a }',
      '    climax x(1)',
      '  }',
      '}',
      'foreplay {} aftercare',
    ].join('\n');
    const i2 = analyzer.analyzeDocument(s2);
    const o2 = s2.indexOf('climax x(1)') + 7;
    const r2 = analyzer.resolveSymbolAt(i2, 'x', o2);
    assert.strictEqual(r2.kind, 'function', 'Inner block pose x must beat outer param x');
    const sig2 = intelli.computeSignatureHelp(i2, s2.indexOf('x(1)') + 2);
    assert.ok(sig2 && sig2.signatures[0].label.includes('pose x(a)'));

    // 3. Local role Box > top-level pose Box
    const s3 = [
      'pose Box(a, b) { climax a + b }',
      'pose make() {',
      '  role Box { exposed touch v = 1 }',
      '  climax Box(2)',
      '}',
      'foreplay {} aftercare',
    ].join('\n');
    const i3 = analyzer.analyzeDocument(s3);
    const o3 = s3.indexOf('climax Box(2)') + 7;
    const r3 = analyzer.resolveSymbolAt(i3, 'Box', o3);
    assert.strictEqual(r3.kind, 'role', 'Local role Box must beat top-level pose Box');
    assert.ok(intelli.computeHover(i3, o3, 'Box', o3).markdown.includes('role Box'));
    const loc3 = defProvider.provideDefinition(makeDocStub(s3, i3), i3.lineIndex.positionAt(o3));
    assert.strictEqual(loc3.range.start.line, 2, 'Definition must jump to local role Box (line 2)');
    const sig3 = intelli.computeSignatureHelp(i3, s3.indexOf('Box(2)') + 4);
    assert.ok(sig3 && sig3.signatures[0].label.startsWith('Box(v?) -> Box'));

    // 4. Local touch p = "str" > invite "std/pleasure" as p
    const s4 = [
      'invite "std/pleasure" as p',
      'pose f() {',
      '  touch p = "str"',
      '  moan(p)',
      '}',
      'foreplay {} aftercare',
    ].join('\n');
    const i4 = analyzer.analyzeDocument(s4);
    const o4 = s4.indexOf('moan(p)') + 5;
    assert.strictEqual(analyzer.resolveSymbolAt(i4, 'p', o4).kind, 'variable');
    assert.strictEqual(analyzer.inferExpressionType('p', i4, o4), 'String');
    assert.ok(intelli.computeHover(i4, o4, 'p', o4).markdown.includes('touch p: String'));
    const c4 = intelli.computeCompletions(i4, o4, '  moan(', 'p)', {});
    assert.strictEqual(c4.items.find((x) => x.label === 'p').kind, 'Variable');

    // 5. freeuse static method ignores instance field/method & resolves own locked freeuse via callerRoleName
    const s5 = [
      'chastity inst = 999',
      'dom role R {',
      '  exposed touch inst = "nope"',
      '  freeuse locked chastity sec = 7',
      '  freeuse pose show() {',
      '    moan(inst, sec)',
      '  }',
      '}',
      'foreplay {} aftercare',
    ].join('\n');
    const i5 = analyzer.analyzeDocument(s5);
    const oInst = s5.indexOf('moan(inst, sec)') + 5;
    const oSec = s5.indexOf('sec)') ;
    assert.strictEqual(analyzer.resolveSymbolAt(i5, 'inst', oInst).kind, 'variable', 'freeuse must ignore instance field inst and fall back to global');
    const rSec = analyzer.resolveSymbolAt(i5, 'sec', oSec);
    assert.strictEqual(rSec.kind, 'role-field', 'freeuse must resolve own locked freeuse field sec');
    assert.strictEqual(rSec.symbol.isStatic, true);

    // 6. Header `role Sub sub Parent { exposed touch Parent = 1 }`: Parent in header is dom role Parent
    const s6 = [
      'dom role Parent {}',
      'role Sub sub Parent {',
      '  exposed touch Parent = 1',
      '}',
      'foreplay {} aftercare',
    ].join('\n');
    const i6 = analyzer.analyzeDocument(s6);
    const oParentHdr = s6.indexOf('sub Parent') + 4;
    const rParentHdr = analyzer.resolveSymbolAt(i6, 'Parent', oParentHdr);
    assert.strictEqual(rParentHdr.kind, 'role', 'Header sub Parent must resolve to dom role Parent, not own field');
    const loc6 = defProvider.provideDefinition(makeDocStub(s6, i6), i6.lineIndex.positionAt(oParentHdr));
    assert.strictEqual(loc6.range.start.line, 0, 'Definition on header Parent must jump to line 0');

    // 7. Regular string literal "myVar" must suppress provideDefinition
    const s7 = [
      'touch myVar = 1',
      'foreplay { moan("myVar") } aftercare',
    ].join('\n');
    const i7 = analyzer.analyzeDocument(s7);
    const oStr = s7.indexOf('"myVar"') + 2;
    assert.strictEqual(
      defProvider.provideDefinition(makeDocStub(s7, i7), i7.lineIndex.positionAt(oStr)),
      undefined,
      'provideDefinition must return undefined inside plain string literal'
    );
  });

  // 8. Browser bundle exposes LustyxLang.resolveSymbolAt with identical behavior
  const bundlePath = path.join(REPO_ROOT, 'web', 'dist', 'playground', 'vendor', 'lustyx-lang.js');
  if (fs.existsSync(bundlePath)) {
    const sandbox = { console };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(bundlePath, 'utf8'), sandbox, { filename: 'lustyx-lang.js' });
    assert.strictEqual(typeof sandbox.LustyxLang.resolveSymbolAt, 'function', 'Bundled LustyxLang must export resolveSymbolAt');
    assert.deepStrictEqual(
      JSON.parse(JSON.stringify(sandbox.LustyxLang.TOKEN_GROUPS)),
      spec.TOKEN_GROUPS,
      'Bundled LustyxLang.TOKEN_GROUPS must match src/spec.js'
    );
    const bSrc = 'dom role Parent {}\nrole Sub sub Parent {\n  exposed touch Parent = 1\n}\nforeplay {} aftercare';
    const bInfo = sandbox.LustyxLang.analyzeDocument(bSrc);
    const bRes = sandbox.LustyxLang.resolveSymbolAt(bInfo, 'Parent', bSrc.indexOf('sub Parent') + 4);
    assert.strictEqual(bRes && bRes.kind, 'role');
  }
}

// R5. Auto-constructor locked field isolation & duplicate-name rejection (1b spec)
{
  const intelli = require(path.join(VSCODE_DIR, 'intellisense.js'));

  // 1) Distinct locked touch names across inheritance are both included
  const distinctSrc = [
    'dom role Parent { intimate touch note = "p"\n locked touch parent_pin = 11 }',
    'role Child sub Parent { exposed touch name = "c"\n locked touch child_pin = 22 }',
    'foreplay { touch ch = Child("a", 1, "b", 2) } aftercare',
  ].join('\n');
  const distinctDoc = analyzer.analyzeDocument(distinctSrc);
  assert.strictEqual(distinctDoc.diagnostics.filter((d) => d.severity === 'error').length, 0);
  const distinctInfo = analyzer.getAutoConstructorInfo(distinctDoc, 'Child');
  assert.deepStrictEqual(
    distinctInfo.params.map((f) => f.name),
    ['note', 'parent_pin', 'name', 'child_pin']
  );
  assert.deepStrictEqual(distinctInfo.ambiguousNames, []);

  // 2) Duplicate locked touch names: 0-arg allowed, any arg emits ambiguous-auto-ctor
  const dupZeroSrc = [
    'dom role DupParent { locked touch pin = 11 }',
    'role DupChild sub DupParent { locked touch pin = 22 }',
    'foreplay { touch d = DupChild() } aftercare',
  ].join('\n');
  const dupZeroDoc = analyzer.analyzeDocument(dupZeroSrc);
  assert.strictEqual(dupZeroDoc.diagnostics.filter((d) => d.severity === 'error').length, 0);
  const dupInfo = analyzer.getAutoConstructorInfo(dupZeroDoc, 'DupChild');
  assert.deepStrictEqual(dupInfo.params, []);
  assert.deepStrictEqual(dupInfo.ambiguousNames, ['pin']);
  const dupHover = intelli.computeHover(dupZeroDoc, dupZeroSrc.indexOf('DupChild()'), 'DupChild', dupZeroSrc.indexOf('DupChild()'));
  assert.ok(dupHover && dupHover.markdown.includes('pose init'), 'Hover on ambiguous role must mention pose init');
  const dupSig = intelli.computeSignatureHelp(dupZeroDoc, dupZeroSrc.indexOf('DupChild()') + 'DupChild('.length);
  assert.ok(dupSig && dupSig.signatures[0].label === 'DupChild() -> DupChild');

  for (const call of ['DupChild(1)', 'DupChild(pin=1)']) {
    const src = `dom role DupParent { locked touch pin = 11 }\nrole DupChild sub DupParent { locked touch pin = 22 }\nforeplay { touch d = ${call} } aftercare`;
    const errs = analyzer.analyzeDocument(src).diagnostics.filter((d) => d.severity === 'error');
    assert.strictEqual(errs.length, 1, `Expected 1 error for ${call}, got: ${JSON.stringify(errs)}`);
    assert.strictEqual(errs[0].code, 'ambiguous-auto-ctor');
  }

  // 3) Parent exposed touch + Child locked touch: ambiguous-auto-ctor
  const mixSrc = 'dom role MixP { exposed touch x = 1 }\nrole MixC sub MixP { locked touch x = 2 }\nforeplay { touch m = MixC(10) } aftercare';
  const mixErrs = analyzer.analyzeDocument(mixSrc).diagnostics.filter((d) => d.severity === 'error');
  assert.strictEqual(mixErrs.length, 1);
  assert.strictEqual(mixErrs[0].code, 'ambiguous-auto-ctor');

  // 4) Child locked chastity must NOT remove Parent exposed touch slot
  const lcSrc = 'dom role OpenP { exposed touch x = 1 }\nrole LockedCC sub OpenP { locked chastity x = 99 }\nforeplay { touch a = LockedCC(10)\n touch b = LockedCC(x=20) } aftercare';
  const lcDoc = analyzer.analyzeDocument(lcSrc);
  assert.strictEqual(lcDoc.diagnostics.filter((d) => d.severity === 'error').length, 0);
  const lcInfo = analyzer.getAutoConstructorInfo(lcDoc, 'LockedCC');
  assert.deepStrictEqual(lcInfo.params.map((f) => f.name), ['x']);
  assert.deepStrictEqual(lcInfo.ambiguousNames, []);

  // 5) Browser bundle exports getAutoConstructorInfo
  const bundlePath = path.join(REPO_ROOT, 'web', 'dist', 'playground', 'vendor', 'lustyx-lang.js');
  if (fs.existsSync(bundlePath)) {
    const sandbox = { console };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(bundlePath, 'utf8'), sandbox, { filename: 'lustyx-lang.js' });
    assert.strictEqual(typeof sandbox.LustyxLang.getAutoConstructorInfo, 'function');
    const bInfo = sandbox.LustyxLang.getAutoConstructorInfo(
      sandbox.LustyxLang.analyzeDocument(dupZeroSrc),
      'DupChild'
    );
    assert.deepStrictEqual(JSON.parse(JSON.stringify(bInfo.ambiguousNames)), ['pin']);
  }
}

// Verify docs.js .skip-link handler focuses #main-content without scroll jump and scrolls to top: 0 on repeated clicks
{
  const docsJsPath = path.join(REPO_ROOT, 'web', 'src', 'docs', 'docs.js');
  const docsJsCode = fs.readFileSync(docsJsPath, 'utf8');
  const skipListeners = {};
  const focusCalls = [];
  const scrollCalls = [];
  const mainTarget = {
    focus(opts) {
      focusCalls.push(opts);
    },
  };
  const skipLinkEl = {
    getAttribute(attr) {
      return attr === 'href' ? '#main-content' : null;
    },
    addEventListener(type, fn) {
      skipListeners[type] = fn;
    },
  };
  const docStub = {
    documentElement: {
      dataset: { root: './', langRoot: './' },
      lang: 'ko',
      getAttribute: () => null,
      setAttribute: () => {},
      removeAttribute: () => {},
    },
    body: {
      classList: {
        contains: () => false,
        remove: () => {},
        toggle: () => false,
      },
    },
    getElementById(id) {
      return id === 'main-content' ? mainTarget : null;
    },
    querySelector(sel) {
      return sel === '.skip-link' ? skipLinkEl : null;
    },
    querySelectorAll: () => [],
    addEventListener: () => {},
  };
  const winStub = {
    document: docStub,
    scrollTo(opts) {
      scrollCalls.push(opts);
    },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: (cb) => cb(),
    localStorage: { getItem: () => null, setItem: () => {} },
    console: { log() {}, warn() {}, error() {} },
  };
  winStub.window = winStub;
  winStub.globalThis = winStub;
  vm.runInNewContext(docsJsCode, winStub, { filename: 'docs.js' });

  assert.strictEqual(typeof skipListeners.click, 'function', 'docs.js must attach click listener to .skip-link');
  for (let i = 0; i < 2; i++) {
    let prevented = false;
    skipListeners.click({ preventDefault() { prevented = true; } });
    assert.strictEqual(prevented, true, `skip-link click #${i + 1} must call preventDefault()`);
  }
  assert.strictEqual(focusCalls.length, 2, 'skip-link must focus #main-content on every click');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(focusCalls[0])), { preventScroll: true });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(focusCalls[1])), { preventScroll: true });
  assert.strictEqual(scrollCalls.length, 2, 'skip-link must call window.scrollTo on every click');
  assert.strictEqual(scrollCalls[0].top, 0);
  assert.strictEqual(scrollCalls[1].top, 0);
  assert.strictEqual(scrollCalls[0].behavior, 'auto');
  assert.strictEqual(scrollCalls[1].behavior, 'auto');
}

// Verify web-only Easter eggs: F12 console banner & Docs search secret keywords (ko & en) + Playground banner
{
  const docsJsCode = fs.readFileSync(path.join(REPO_ROOT, 'web', 'src', 'docs', 'docs.js'), 'utf8');

  async function createDocsSandbox(lang) {
    const logs = [];
    const inputListeners = {};
    const triggerListeners = {};
    const searchInputEl = {
      value: '',
      attrs: {},
      focus() {},
      addEventListener(type, fn) { inputListeners[type] = fn; },
      setAttribute(k, v) { this.attrs[k] = v; },
      removeAttribute(k) { delete this.attrs[k]; },
    };
    const searchResultsEl = { innerHTML: '', addEventListener() {}, querySelectorAll: () => [] };
    const searchStatusEl = { textContent: '' };
    const searchTriggerEl = { addEventListener(type, fn) { triggerListeners[type] = fn; } };
    const searchBackdropEl = {
      classes: new Set(),
      classList: {
        contains(c) { return searchBackdropEl.classes.has(c); },
        add(c) { searchBackdropEl.classes.add(c); },
        remove(c) { searchBackdropEl.classes.delete(c); },
      },
      setAttribute() {},
      addEventListener() {},
      querySelector: () => null,
    };
    const docStub = {
      documentElement: {
        dataset: { root: lang === 'en' ? '../' : './', langRoot: './' },
        lang,
        getAttribute: () => null,
        setAttribute() {},
        removeAttribute() {},
      },
      body: { classList: { contains: () => false, remove() {}, toggle: () => false } },
      getElementById(id) {
        if (id === 'search-input') return searchInputEl;
        if (id === 'search-results') return searchResultsEl;
        if (id === 'search-status') return searchStatusEl;
        if (id === 'search-trigger') return searchTriggerEl;
        if (id === 'search-backdrop') return searchBackdropEl;
        return null;
      },
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
    };
    const sampleIndex = [
      { title: 'safeword', url: 'docs/02-control-and-functions.html#safeword', pageTitle: 'Control', sectionPath: 'Control', level: 2, content: 'Loop break statement safeword.' },
      { title: 'probe', url: 'docs/02-control-and-functions.html#probe', pageTitle: 'Control', sectionPath: 'Control', level: 2, content: 'Conditional branch probe.' },
    ];
    const winStub = {
      document: docStub,
      scrollTo() {},
      matchMedia: () => ({ matches: false }),
      requestAnimationFrame: (cb) => cb(),
      setTimeout: (cb) => cb(),
      localStorage: { getItem: () => null, setItem() {} },
      fetch: async () => ({ ok: true, json: async () => sampleIndex }),
      console: { log: (...args) => logs.push(args), warn() {}, error() {} },
    };
    winStub.window = winStub;
    winStub.globalThis = winStub;
    vm.runInNewContext(docsJsCode, winStub, { filename: 'docs.js' });
    // Trigger search open to load search index
    assert.strictEqual(typeof triggerListeners.click, 'function');
    await triggerListeners.click();
    return {
      logs,
      search(query) {
        searchInputEl.value = query;
        inputListeners.input();
        return { html: searchResultsEl.innerHTML, status: searchStatusEl.textContent, activeDesc: searchInputEl.attrs['aria-activedescendant'] };
      },
    };
  }

  (async () => {
    const koDocs = await createDocsSandbox('ko');
    assert.strictEqual(koDocs.logs.length, 1, 'docs.js (ko) must log F12 banner exactly once');
    assert.ok(String(koDocs.logs[0][0]).includes('Alili Edition'), 'docs.js (ko) banner must mention Alili Edition');
    assert.ok(String(koDocs.logs[0][0]).includes('교수님'), 'docs.js (ko) banner must include Korean hint');

    const profRes = koDocs.search('교수님');
    assert.ok(profRes.html.includes('search-item-secret'), 'Searching 교수님 must render secret card even with 0 doc matches');
    assert.ok(profRes.status.includes('숨겨진 항목 발견'), `Unexpected status for 교수님: ${profRes.status}`);
    assert.strictEqual(profRes.activeDesc, 'search-option-0');

    const swRes = koDocs.search('safeword');
    assert.ok(swRes.html.includes('id="search-option-0" class="search-item search-item-secret selected"'), 'safeword secret card must be #search-option-0');
    assert.ok(swRes.html.includes('id="search-option-1" class="search-item"'), 'regular safeword doc match must shift to #search-option-1');
    assert.ok(swRes.status.includes('(+ ✨ 1)'), `Expected (+ ✨ 1) in status: ${swRes.status}`);

    const normalRes = koDocs.search('probe');
    assert.ok(!normalRes.html.includes('search-item-secret'), 'Normal query probe must not show secret card');

    const enDocs = await createDocsSandbox('en');
    assert.strictEqual(enDocs.logs.length, 1, 'docs.js (en) must log F12 banner exactly once');
    assert.ok(String(enDocs.logs[0][0]).includes('professor'), 'docs.js (en) banner must be localized in English');
    const enProf = enDocs.search('professor');
    assert.ok(enProf.html.includes('Alert! Professor Detected'), 'English secret card must render for professor');
    assert.ok(enProf.status.includes('Secret entry discovered'), `Unexpected en status: ${enProf.status}`);

    // Playground app.js F12 banner check
    const pgDir = path.join(REPO_ROOT, 'web', 'src', 'playground');
    const pgLogs = [];
    const dummyEl = () => ({
      textContent: '', innerHTML: '', value: '', checked: false, disabled: false, style: {}, dataset: {},
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      addEventListener() {}, setAttribute() {}, removeAttribute() {}, getAttribute: () => null,
      appendChild() {}, querySelector: () => null, querySelectorAll: () => [], focus() {},
    });
    const pgWin = {
      location: { hash: '', pathname: '/playground/', search: '', href: 'https://example.com/playground/' },
      history: { replaceState() {} },
      localStorage: { getItem: () => null, setItem() {} },
      matchMedia: () => ({ matches: false, addEventListener() {} }),
      addEventListener() {},
      LUSTYX_EXAMPLES: { hello_world: { files: { 'main.lx': 'foreplay { moan(1) } aftercare\n' } } },
      LustEditorFactory: { createLustEditor: async () => ({ getValue: () => '', setValue() {}, setLang() {}, setTheme() {} }) },
      prompt: () => null,
      atob: (s) => Buffer.from(s, 'base64').toString('binary'),
      btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
      navigator: { clipboard: { writeText: async () => {} } },
    };
    const pgSandbox = {
      window: pgWin,
      document: {
        documentElement: { lang: 'ko', getAttribute: () => null, setAttribute() {}, removeAttribute() {} },
        body: dummyEl(),
        getElementById: () => dummyEl(),
        querySelector: () => dummyEl(),
        querySelectorAll: () => [],
        addEventListener() {},
        createElement: () => dummyEl(),
      },
      TextEncoder, TextDecoder, Uint8Array, URLSearchParams,
      Worker: class { postMessage() {} terminate() {} addEventListener() {} },
      SharedArrayBuffer: undefined,
      setTimeout, clearTimeout,
      console: { log: (...args) => pgLogs.push(args), warn() {}, error() {} },
      fetch: async () => ({ ok: false }),
      prompt: () => null,
      atob: pgWin.atob, btoa: pgWin.btoa, navigator: pgWin.navigator,
    };
    vm.runInNewContext(fs.readFileSync(path.join(pgDir, 'ui-i18n.js'), 'utf8'), pgSandbox, { filename: 'ui-i18n.js' });
    vm.runInNewContext(fs.readFileSync(path.join(pgDir, 'share-zip.js'), 'utf8'), pgSandbox, { filename: 'share-zip.js' });
    vm.runInNewContext(fs.readFileSync(path.join(pgDir, 'app.js'), 'utf8'), pgSandbox, { filename: 'app.js' });
    assert.strictEqual(pgLogs.length, 1, 'app.js must log F12 Alili IDE banner on bootstrap');
    assert.ok(String(pgLogs[0][0]).includes('Alili IDE'), 'app.js banner must mention Alili IDE');
  })().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

console.log('test_js_analyzer.js: ALL v0.1.3 CHECKS PASSED');
