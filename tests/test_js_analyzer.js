'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const REPO_ROOT = path.resolve(__dirname, '..');
const VSCODE_DIR = path.join(REPO_ROOT, 'lustyx-vscode');
const lang = require(path.join(VSCODE_DIR, 'languageData.js'));
const parser = require(path.join(VSCODE_DIR, 'parser.js'));
const analyzer = require(path.join(VSCODE_DIR, 'analyzer.js'));
const runner = require(path.join(VSCODE_DIR, 'runner.js'));

// 1. Language spec counts & metadata sync (v1.2.2)
assert.strictEqual(Object.keys(lang.KEYWORDS).length, 52, 'Expected 52 keywords');
assert.strictEqual(Object.keys(lang.BUILTINS).length, 11, 'Expected 11 global builtins');
assert.strictEqual(Object.keys(lang.CAST_TYPES).length, 5, 'Expected 5 roleplay_as types');
assert.strictEqual(Object.keys(lang.FITS_TYPES).length, 17, 'Expected 17 fits types');
assert.strictEqual(Object.keys(lang.ERROR_TYPES).length, 26, 'Expected 26 error types');
assert.strictEqual(
  Object.values(lang.ERROR_TYPES).filter((e) => e.catchable).length,
  24,
  'Expected 24 catchable LustRuntimeError types'
);
assert.strictEqual(lang.METHODS_BY_TYPE.List.length, 21, 'Expected 21 List methods');
assert.strictEqual(lang.METHODS_BY_TYPE.Dict.length, 15, 'Expected 15 Dict methods');
assert.strictEqual(lang.METHODS_BY_TYPE.Harem.length, 20, 'Expected 20 Harem methods');
assert.strictEqual(lang.METHODS_BY_TYPE.String.length, 12, 'Expected 12 String methods');
assert.strictEqual(lang.METHODS_BY_TYPE.Scar.length, 6, 'Expected 6 Scar properties');
assert.strictEqual(lang.METHODS_BY_TYPE.Cuffs.length, 2, 'Expected 2 Cuffs methods');
assert.strictEqual(lang.METHODS_BY_TYPE.Partner.length, 6, 'Expected 6 Partner members');
assert.strictEqual(lang.METHODS_BY_TYPE.Orgy.length, 4, 'Expected 4 Orgy members');
assert.strictEqual(Object.keys(lang.STDLIB).length, 4, 'Expected 4 standard modules');
assert.strictEqual(lang.STDLIB['std/pleasure'].members.length, 17, 'Expected 17 std/pleasure members');
assert.strictEqual(lang.STDLIB['std/afterglow'].members.length, 12, 'Expected 12 std/afterglow members');
assert.strictEqual(lang.STDLIB['std/pillowtalk'].members.length, 2, 'Expected 2 std/pillowtalk members');
assert.strictEqual(lang.STDLIB['std/chamber'].members.length, 12, 'Expected 12 std/chamber members');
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
  '    exposed position ping(a, b) { climax a + b }',
  '}',
  'foreplay {',
  '    touch v = Vault(25)',
  '    touch t = glow.pulse_ms()',
  '    touch r = v.ping(1, 2)',
  '} aftercare',
].join('\n');

const info = analyzer.analyzeDocument(sampleDoc);
const piVar = info.variables.find((v) => v.name === 'PI');
const smoothVar = info.variables.find((v) => v.name === 'smooth');
assert.ok(piVar && piVar.inferredType === 'Number', 'PI should infer as Number');
assert.ok(smoothVar && smoothVar.inferredType === 'Position', 'smooth should infer as Position');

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
  ['hp'],
  'Auto constructor must include only exposed mutable touch fields'
);

// 3b. Symbol offset metadata & FromInvite / master / obey regression checks
{
  const metaDoc = [
    'from "./mod.lx" invite helper',
    'contract Pingable { exposed position ping(a) }',
    'dom role Base {',
    '    exposed touch hp = 10',
    '    freeuse position util() { climax 1 }',
    '    locked position secret() { climax 0 }',
    '    exposed position ping(a) { climax a }',
    '}',
    'role Child sub Base submits_to Pingable {',
    '    obey exposed position ping(a) { climax master.ping(a) + 1 }',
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
    'dom role Base { locked position secret() {} }',
    'role Child sub Base {',
    '    obey exposed position secret() {}',
    '    obey exposed position ghost() {}',
    '}',
  ].join('\n');
  const badInfo = analyzer.analyzeDocument(badObeyDoc);
  const disDiags = badInfo.diagnostics.filter((d) => d.code === 'disobedience');
  assert.strictEqual(disDiags.length, 2, 'obey on locked or missing parent method must report disobedience');

  const lockedDoc = [
    'locked touch priv_v = 1',
    'locked chastity PRIV_C = 2',
    'locked position priv_fn() { climax 3 }',
    'locked role PrivRole {}',
    'locked contract PrivContract { exposed position ok() }',
    'touch pub_v = 1',
    'chastity PUB_C = 2',
    'position pub_fn() { climax 3 }',
    'role PubRole {}',
    'contract PubContract { exposed position ok() }',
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
for (const lxFile of ['hello.lx', 'hello_world.lx', 'demo.lx', 'velvet_trial.lx']) {
  const src = fs.readFileSync(path.join(REPO_ROOT, lxFile), 'utf8');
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
    '  position bad() {',
    '    climax 1',
    '    moan(2)',
    '  }',
    '}',
  ].join('\n');
  const res = analyzer.analyzeDocument(diagCode);
  assert.ok(res.diagnostics.some((d) => d.code === 'no-aftercare' && d.severity === 'warning'), 'Missing aftercare warning');
  assert.ok(res.diagnostics.some((d) => d.code === 'forbidden-method' && d.quickFix.replaceText === 'slide_in'), '.append -> .slide_in');
  assert.ok(res.diagnostics.some((d) => d.code === 'premature-climax'), 'Code after climax must be flagged');
}

// 6. runner.js package resolution and terminal quoting
{
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lust-runner-'));
  try {
    const pkgDir = path.join(tmpDir, 'lustyx');
    fs.mkdirSync(pkgDir);
    fs.writeFileSync(path.join(pkgDir, '__init__.py'), '__version__ = "1.2.2"\n', 'utf8');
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

    const crExeSpacedCmd = runner.buildCodeRunnerExecutorCommand({
      ok: true,
      mode: 'executable',
      executable: 'C:\\Program Files\\Lustyx\\lustyx.exe',
      source: 'setting',
    });
    assert.strictEqual(crExeSpacedCmd, '"C:\\Program Files\\Lustyx\\lustyx.exe"');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// 6b. Parser error recovery (no infinite loop) & raw string backslash diag deduplication & analyzer precision fixes
{
  for (const broken of ['}', 'touch x = 1; )', 'foreplay { tease hard { moan(1) } ) }']) {
    const parsed = parser.parseLustyx(broken);
    assert.ok(parsed.diagnostics.length > 0, `Broken code should report diagnostics cleanly: ${broken}`);
  }

  const rawEnd = parser.parseLustyx('touch s = r"abc\\');
  assert.strictEqual(rawEnd.diagnostics.length, 1, 'Unterminated raw string ending in backslash must emit 1 diag');

  const invConst = analyzer.analyzeDocument('invite "std/pleasure" as p\nforeplay { p = 1 } aftercare\n');
  assert.ok(invConst.diagnostics.some((d) => d.code === 'chastity-violation'), 'invite alias must be chastity');

  const userMethods = analyzer.analyzeDocument([
    'role Cache {',
    '    exposed position get(k) { climax k }',
    '    exposed position clear() {}',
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
    'position ping(n) {',
    '    tease n <= 0 { climax 0 }',
    '    climax pong(n - 1)',
    '}',
    'position pong(n) {',
    '    climax ping(n - 1)',
    '}',
    'position make_hero() {',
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

  // New ergonomic syntax: pose, as cast, arrow lambdas, range shorthand
  const modernSyntax = analyzer.analyzeDocument([
    'contract Greeter {',
    '    exposed pose hi(who)',
    '}',
    'role Bot submits_to Greeter {',
    '    exposed pose hi(who) {',
    '        climax "hi " + who as String',
    '    }',
    '}',
    'pose double_all(xs) {',
    '    climax xs.dress_up(x -> x * 2).seduce((x) -> x > 2)',
    '}',
    'foreplay {',
    '    touch a = edging 5',
    '    touch b = till 5 pace 2',
    '    touch c = 1 till 5',
    '    touch f = () -> 42',
    '    touch n = "10" as Number',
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

  // Deprecated keywords (all_the_way, roleplay_as, one_night, position) warnings + Quick Fixes
  const depSyntax = analyzer.analyzeDocument([
    'contract OldSpec {',
    '    exposed position ping()',
    '}',
    'role OldRole submits_to OldSpec {',
    '    exposed position ping() { climax 1 }',
    '}',
    'position old_fn(x) { climax x }',
    'foreplay {',
    '    touch a = 1 all_the_way 5',
    '    touch b = all_the_way 3',
    '    touch c = "42" roleplay_as Number',
    '    touch d = one_night(x) -> x + 1',
    '    moan(a, b, c, d(1), old_fn(2), OldRole().ping())',
    '} aftercare',
  ].join('\n'));
  const depDiags = depSyntax.diagnostics.filter((d) => d.code === 'deprecated-keyword');
  assert.strictEqual(depDiags.length, 7, `Expected 7 deprecated-keyword warnings, got ${depDiags.length}`);
  for (const d of depDiags) {
    assert.strictEqual(d.severity, 'warning');
    assert.ok(Array.isArray(d.tags) && d.tags.includes('deprecated'));
    assert.ok(d.quickFix && typeof d.quickFix.replaceText === 'string');
  }
  assert.ok(depDiags.some((d) => d.quickFix.replaceText === 'till'));
  assert.ok(depDiags.some((d) => d.quickFix.replaceText === 'as'));
  assert.ok(depDiags.some((d) => d.quickFix.replaceText === 'pose'));
  assert.ok(depDiags.some((d) => d.quickFix.replaceText === ''));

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

  const oldBranchRes = analyzer.analyzeDocument([
    'foreplay {',
    '  touch x = 1',
    '  tease x == 1 {',
    '    moan(1)',
    '  } rough tease x == 2 {',
    '    moan(2)',
    '  } rough {',
    '    moan(3)',
    '  }',
    '  fantasy x {',
    '    scene 1 { moan(1) }',
    '    rough { moan(2) }',
    '  }',
    '} aftercare',
  ].join('\n'));
  const oldBranchDepDiags = oldBranchRes.diagnostics.filter((d) => d.code === 'deprecated-keyword');
  assert.strictEqual(oldBranchDepDiags.length, 5, 'Expected 5 deprecated-keyword diagnostics for tease/rough');
  assert.ok(oldBranchDepDiags.some((d) => d.quickFix && d.quickFix.replaceText === 'probe'), 'tease should quick-fix to probe');
  assert.ok(oldBranchDepDiags.some((d) => d.quickFix && d.quickFix.replaceText === 'deny'), 'rough should quick-fix to deny');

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

  const inheritedContractOk = analyzer.analyzeDocument('contract C { pose m(a) }\ndom role P submits_to C { exposed pose m(a) {} }\nrole Child sub P {}\n');
  assert.strictEqual(inheritedContractOk.diagnostics.length, 0, 'Inherited contract satisfied by parent should have zero diagnostics');
  const inheritedContractFail = analyzer.analyzeDocument('contract C { pose m(a) }\ndom role P submits_to C {}\nrole Child sub P {}\n');
  assert.strictEqual(inheritedContractFail.diagnostics.filter((d) => d.code === 'contract-breach').length, 2, 'Both P and Child must report contract-breach');

  const staticContractFail = analyzer.analyzeDocument('contract C { pose m(a) }\nrole R submits_to C { freeuse exposed pose m(a) {} }\n');
  assert.ok(staticContractFail.diagnostics.some((d) => d.code === 'contract-breach'), 'freeuse method must not satisfy instance contract');

  const arityFail = analyzer.analyzeDocument('contract C { pose m(a) }\nrole R submits_to C { exposed pose m(a, b) {} }\n');
  assert.ok(arityFail.diagnostics.some((d) => d.code === 'contract-breach'), 'Arity mismatch must report contract-breach');
  const arityOk = analyzer.analyzeDocument('contract C { pose m(a) }\nrole R submits_to C { exposed pose m(a, b = 1) {} }\n');
  assert.strictEqual(arityOk.diagnostics.length, 0, 'Optional extra param must satisfy contract');

  const staticLockedInfo = analyzer.analyzeDocument('role MyRole {\n  locked freeuse touch secret = 1\n  locked freeuse pose helper() { climax secret }\n}\n');
  const ownStatic = analyzer.getRoleMembers(staticLockedInfo, 'MyRole', 'static', 'MyRole');
  assert.ok(ownStatic.fields.some((f) => f.name === 'secret') && ownStatic.methods.some((m) => m.name === 'helper'), 'Caller class static access must include own locked freeuse members');
  const extStatic = analyzer.getRoleMembers(staticLockedInfo, 'MyRole', 'static', null);
  assert.ok(!extStatic.fields.some((f) => f.name === 'secret') && !extStatic.methods.some((m) => m.name === 'helper'), 'External static access must hide locked freeuse members');
}

// 7. Browser bundle (web/dist/playground/vendor/lustyx-lang.js) load check if built
const bundlePath = path.join(REPO_ROOT, 'web', 'dist', 'playground', 'vendor', 'lustyx-lang.js');
if (fs.existsSync(bundlePath)) {
  const bundleSrc = fs.readFileSync(bundlePath, 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(bundleSrc, sandbox);
  assert.ok(sandbox.window.LustyxLang, 'Browser bundle must attach window.LustyxLang');
  assert.strictEqual(Object.keys(sandbox.window.LustyxLang.KEYWORDS).length, 52);
  const bRes = sandbox.window.LustyxLang.analyzeDocument('foreplay { moan(1) } aftercare');
  assert.strictEqual(bRes.diagnostics.length, 0);
}

console.log('test_js_analyzer.js: ALL v1.2.2 CHECKS PASSED');
