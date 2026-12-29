'use strict';

/**
 * Automated bug-hunting suite for Lustyx JS parser, static analyzer,
 * intellisense core, and web playground bundle parity.
 *
 * Environment variables:
 *   LUSTYX_FUZZ_SEED  - integer seed (default: 20261229) or "random"
 *   LUSTYX_FUZZ_ITERS - mutation fuzz iteration count (default: 200)
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const REPO_ROOT = path.resolve(__dirname, '..');
const VSCODE_DIR = path.join(REPO_ROOT, 'lustyx-vscode');
const { parseLustyx } = require(path.join(VSCODE_DIR, 'parser.js'));
const analyzer = require(path.join(VSCODE_DIR, 'analyzer.js'));
const intellisense = require(path.join(VSCODE_DIR, 'intellisense.js'));
const BUNDLE_PATH = path.join(REPO_ROOT, 'web', 'dist', 'playground', 'vendor', 'lustyx-lang.js');

const VALID_KINDS = new Set([
  'Class',
  'Constant',
  'Constructor',
  'Event',
  'Field',
  'File',
  'Function',
  'Interface',
  'Keyword',
  'Method',
  'Module',
  'Property',
  'Snippet',
  'TypeParameter',
  'Variable',
]);

function resolveSeed() {
  const raw = (process.env.LUSTYX_FUZZ_SEED || '').trim().toLowerCase();
  if (raw === 'random') {
    return (Date.now() ^ (process.pid * 2654435761)) >>> 0;
  }
  if (raw !== '') {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed)) {
      return parsed >>> 0;
    }
  }
  return 20261229;
}

function resolveIters() {
  const raw = (process.env.LUSTYX_FUZZ_ITERS || '').trim();
  if (raw !== '') {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return 200;
}

function createPrng(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, max) {
  return Math.floor(rng() * max);
}

function pick(rng, arr) {
  return arr[randInt(rng, arr.length)];
}

function excerptAround(text, offset, radius = 40) {
  const start = Math.max(0, offset - radius);
  const end = Math.min(text.length, offset + radius);
  const prefix = text.slice(start, offset).replace(/\r/g, '\\r').replace(/\n/g, '\\n');
  const suffix = text.slice(offset, end).replace(/\r/g, '\\r').replace(/\n/g, '\\n');
  return `${prefix}|${suffix}`;
}

function fail(seed, suite, sampleName, details) {
  console.error(`\n[JS FUZZ FAILURE]`);
  console.error(`  seed   : ${seed}`);
  console.error(`  suite  : ${suite}`);
  console.error(`  sample : ${sampleName}`);
  for (const [k, v] of Object.entries(details)) {
    console.error(`  ${k.padEnd(7)}: ${v}`);
  }
  process.exit(1);
}

function collectSamples() {
  const samples = [];
  for (const file of ['demo.lx', 'hello.lx', 'hello_world.lx', 'syntaxtest.lx', 'velvet_trial.lx']) {
    const fullPath = path.join(REPO_ROOT, file);
    if (fs.existsSync(fullPath)) {
      samples.push({
        name: file,
        text: fs.readFileSync(fullPath, 'utf8'),
        isFile: true,
      });
    }
  }

  // Grammar cross-feature samples targeting OOP, decorators, exceptions,
  // lambdas, nested moan-strings, multiline params, comments, and Unicode.
  samples.push(
    {
      name: 'synthetic:oop_full_matrix',
      text: [
        'from "std/pleasure" invite PI, smooth as sm',
        'contract Greetable {',
        '    exposed pose greet(name, times = 1)',
        '}',
        'dom role BaseEntity {',
        '    freeuse chastity KIND = "entity"',
        '    freeuse pose tag() { climax BaseEntity.KIND }',
        '    exposed touch label = "base"',
        '    intimate touch weight = 10',
        '    locked touch secret = 42',
        '    locked pose internal_calc(a, b = 2) {',
        '        climax a + b + self.secret',
        '    }',
        '    @gag',
        '    exposed pose greet(name, times = 1) {',
        '        moan(m"hi {name} x{times}")',
        '        climax self.internal_calc(times)',
        '    }',
        '}',
        'role SubEntity sub BaseEntity submits_to Greetable {',
        '    locked touch extra = "ok"',
        '    @blindfold',
        '    obey exposed pose greet(',
        '        name,',
        '        times = 2',
        '    ) {',
        '        climax master.greet(name, times)',
        '    }',
        '}',
        'foreplay {',
        '    touch e = SubEntity("sub", 20, 7, "x")',
        '    moan(e.greet("유저", 3))',
        '} aftercare',
      ].join('\n'),
    },
    {
      name: 'synthetic:control_errors_lambdas',
      text: [
        'pose compute(alpha, beta = 10) {',
        '    touch fn = (x, y = 1) -> x + y',
        '    touch blk = (a, b) -> {',
        '        probe a > b { climax a } deny { climax b }',
        '    }',
        '    climax fn(alpha, beta) + blk(alpha, beta)',
        '}',
        'foreplay {',
        '    touch xs = (0 edging 10 pace 2)',
        '    touch ys = (1 till 5)',
        '    beg {',
        '        fantasy compute(3, 4) {',
        '            scene 1, 2 { moan("low") }',
        '            scene 10, 11 { moan("mid") }',
        '            deny { spank "unexpected" }',
        '        }',
        '    } punish (SpankError, LustTypeError as err) {',
        '        whimper(err.kind, err.message, err.trace_text)',
        '        moan(m"nested={m"inner={err.line /* block */}"}")',
        '    } soothe {',
        '        // cleanup comment',
        '        moan("done")',
        '    }',
        '    caress i, v in xs {',
        '        probe i == 0 { deeper }',
        '        probe v > 100 { safeword }',
        '    }',
        '} aftercare',
      ].join('\n'),
    },
    {
      name: 'synthetic:strings_comments_edges',
      text: [
        'invite "std/afterglow" as glow',
        'from "std/pillowtalk" invite (',
        '    murmur,',
        '    decipher as parse_json,',
        ')',
        'chastity RAW = r"no\\escape {not_interp}"',
        'chastity MOAN = m"a={1 + 2} // still string\nline2={m"b={3 /* comment */ + 4}"}"',
        '/* outer block comment with "quotes" and pose fake(x) */',
        'pose 길동_함수(첫째 = "기본", 둘째 = 0xff) {',
        '    touch d = {"k": 1, hard: 2, 1: 3}',
        '    climax d.peek("k", 0) + (첫째.depth() > 0 ? 둘째 : 0)',
        '}',
        'foreplay {',
        '    touch ok = (1 fits Number) and not (dry fits String)',
        '    touch out = ok ? 길동_함수() : 0',
        '    moan(glow.pulse_ms(), parse_json(murmur({"x": out})), RAW, MOAN)',
        '} aftercare',
      ].join('\n'),
    },
    {
      name: 'synthetic:unclosed_and_unicode',
      text: [
        'pose test_fn(a, b = "x") {',
        '    touch s = m"hello {a + b}',
        '    /* unclosed comment',
      ].join('\n'),
    }
  );

  return samples;
}

function getCursorContext(text, off) {
  const lineStart = text.lastIndexOf('\n', off - 1) + 1;
  const linePrefix = text.slice(lineStart, off);
  const lineEndIdx = text.indexOf('\n', off);
  const afterCursor = text.slice(off, lineEndIdx === -1 ? text.length : lineEndIdx);
  const wordMatch = linePrefix.match(/[\p{L}\p{N}_]+$/u);
  const word = wordMatch ? wordMatch[0] : '';
  const wordStart = off - word.length;
  return { linePrefix, afterCursor, word, wordStart };
}

function checkCompletionResult(seed, suite, sampleName, text, off, linePrefix, compResult, doc) {
  if (compResult === null || compResult === undefined) return;
  if (typeof compResult !== 'object' || !Array.isArray(compResult.items)) {
    fail(seed, suite, sampleName, {
      offset: off,
      snippet: excerptAround(text, off),
      reason: 'computeCompletions returned non-object or missing items array',
      actual: JSON.stringify(compResult),
    });
  }

  for (const item of compResult.items) {
    if (!item || typeof item.label !== 'string' || item.label.length === 0) {
      fail(seed, suite, sampleName, {
        offset: off,
        snippet: excerptAround(text, off),
        reason: 'completion item has empty or non-string label',
        actual: JSON.stringify(item),
      });
    }
    if (!VALID_KINDS.has(item.kind)) {
      fail(seed, suite, sampleName, {
        offset: off,
        snippet: excerptAround(text, off),
        reason: `completion item has invalid kind: ${String(item.kind)}`,
        actual: JSON.stringify({ label: item.label, kind: item.kind }),
      });
    }
    if (item.replaceLength !== undefined) {
      if (
        typeof item.replaceLength !== 'number' ||
        !Number.isInteger(item.replaceLength) ||
        item.replaceLength < 0 ||
        item.replaceLength > linePrefix.length
      ) {
        fail(seed, suite, sampleName, {
          offset: off,
          snippet: excerptAround(text, off),
          reason: `completion item replaceLength out of bounds [0, ${linePrefix.length}]`,
          actual: JSON.stringify({ label: item.label, replaceLength: item.replaceLength, linePrefix }),
        });
      }
    }
  }

  if (analyzer.isParameterNamePosition(doc.masked, off) && compResult.items.length > 0) {
    fail(seed, suite, sampleName, {
      offset: off,
      snippet: excerptAround(text, off),
      reason: 'computeCompletions returned items at parameter name position',
      actual: compResult.items.slice(0, 8).map((i) => `${i.label}(${i.kind})`).join(', '),
    });
  }

  if (analyzer.isOffsetInComment(doc.commentRanges, off) && compResult.items.length > 0) {
    fail(seed, suite, sampleName, {
      offset: off,
      snippet: excerptAround(text, off),
      reason: 'computeCompletions returned items inside comment',
      actual: compResult.items.slice(0, 8).map((i) => `${i.label}(${i.kind})`).join(', '),
    });
  }

  if (analyzer.isOffsetInString(doc.stringRanges, off) && compResult.replaceMode !== 'modulePath') {
    const bad = compResult.items.filter((i) => i.kind === 'Snippet' || i.kind === 'Keyword');
    if (bad.length > 0) {
      fail(seed, suite, sampleName, {
        offset: off,
        snippet: excerptAround(text, off),
        reason: 'computeCompletions returned Snippet/Keyword inside non-module string literal',
        actual: bad.slice(0, 8).map((i) => `${i.label}(${i.kind})`).join(', '),
      });
    }
  }
}

function runAllOffsetSweep(seed, samples) {
  let totalOffsets = 0;
  for (const sample of samples) {
    const text = sample.text;
    let doc;
    try {
      doc = analyzer.analyzeDocument(text);
    } catch (err) {
      fail(seed, 'All-Offset Sweep (analyzeDocument)', sample.name, {
        offset: 0,
        error: err && err.stack ? err.stack : String(err),
      });
    }

    if (doc.masked.length !== text.length) {
      fail(seed, 'All-Offset Sweep (maskCode length)', sample.name, {
        offset: 0,
        reason: `masked.length (${doc.masked.length}) !== text.length (${text.length})`,
      });
    }

    for (let off = 0; off <= text.length; off++) {
      totalOffsets++;
      const { linePrefix, afterCursor, word, wordStart } = getCursorContext(text, off);
      let comp = null;
      let hover = null;

      try {
        comp = intellisense.computeCompletions(doc, off, linePrefix, afterCursor);
      } catch (err) {
        fail(seed, 'All-Offset Sweep (computeCompletions)', sample.name, {
          offset: off,
          snippet: excerptAround(text, off),
          error: err && err.stack ? err.stack : String(err),
        });
      }
      checkCompletionResult(seed, 'All-Offset Sweep', sample.name, text, off, linePrefix, comp, doc);

      if (word) {
        try {
          hover = intellisense.computeHover(doc, off, word, wordStart);
        } catch (err) {
          fail(seed, 'All-Offset Sweep (computeHover)', sample.name, {
            offset: off,
            snippet: excerptAround(text, off),
            word,
            error: err && err.stack ? err.stack : String(err),
          });
        }
        if (hover !== null && hover !== undefined) {
          if (analyzer.isOffsetInComment(doc.commentRanges, off)) {
            fail(seed, 'All-Offset Sweep (hover-in-comment)', sample.name, {
              offset: off,
              snippet: excerptAround(text, off),
              word,
              actual: JSON.stringify(hover).slice(0, 200),
            });
          }
          if (analyzer.isOffsetInString(doc.stringRanges, off)) {
            const inModulePath = (doc.imports || []).some(
              (im) => off >= im.pathStart && off <= im.pathEnd
            );
            if (!inModulePath) {
              fail(seed, 'All-Offset Sweep (hover-in-string)', sample.name, {
                offset: off,
                snippet: excerptAround(text, off),
                word,
                actual: JSON.stringify(hover).slice(0, 200),
              });
            }
          }
        }
      }

      try {
        intellisense.computeSignatureHelp(doc, off);
      } catch (err) {
        fail(seed, 'All-Offset Sweep (computeSignatureHelp)', sample.name, {
          offset: off,
          snippet: excerptAround(text, off),
          error: err && err.stack ? err.stack : String(err),
        });
      }
    }
  }
  return totalOffsets;
}

function runTypingPrefixSweep(seed, samples) {
  const targets = samples.filter(
    (s) => s.name === 'syntaxtest.lx' || s.name === 'hello_world.lx' || s.name === 'synthetic:oop_full_matrix'
  );
  let totalPrefixes = 0;
  for (const sample of targets) {
    const full = sample.text;
    for (let i = 1; i <= full.length; i++) {
      totalPrefixes++;
      const sub = full.slice(0, i);
      let masked;
      let doc;
      try {
        masked = analyzer.maskCode(sub);
      } catch (err) {
        fail(seed, 'Typing-Prefix Sweep (maskCode)', sample.name, {
          offset: i,
          snippet: excerptAround(sub, i),
          error: err && err.stack ? err.stack : String(err),
        });
      }
      if (masked.masked.length !== sub.length) {
        fail(seed, 'Typing-Prefix Sweep (maskCode length)', sample.name, {
          offset: i,
          snippet: excerptAround(sub, i),
          reason: `masked.length (${masked.masked.length}) !== sub.length (${sub.length})`,
        });
      }
      try {
        doc = analyzer.analyzeDocument(sub);
      } catch (err) {
        fail(seed, 'Typing-Prefix Sweep (analyzeDocument)', sample.name, {
          offset: i,
          snippet: excerptAround(sub, i),
          error: err && err.stack ? err.stack : String(err),
        });
      }
      const { linePrefix, afterCursor, word, wordStart } = getCursorContext(sub, i);
      try {
        intellisense.computeCompletions(doc, i, linePrefix, afterCursor);
        if (word) intellisense.computeHover(doc, i, word, wordStart);
        intellisense.computeSignatureHelp(doc, i);
      } catch (err) {
        fail(seed, 'Typing-Prefix Sweep (intellisense)', sample.name, {
          offset: i,
          snippet: excerptAround(sub, i),
          error: err && err.stack ? err.stack : String(err),
        });
      }
    }
  }
  return totalPrefixes;
}

function runMutationFuzz(seed, rng, samples, iters) {
  const tokens = [
    '\n', ' ', '.', '(', ')', '{', '}', '[', ']', 'm"', '"', "'", 'r"',
    '//', '/*', '*/', '->', '?', ':', 'hard', 'soft', 'dry', '0', '0x', '1e',
    '\\', '\x00', '한글', '@gag ', '@blindfold ', 'pose ', 'role ', 'dom ',
    'climax ', 'spank ', 'beg ', 'punish ', 'soothe ', 'fantasy ', 'scene ',
    'toString', 'constructor', '__proto__',
  ];

  // Deterministic deep-nesting stress inputs
  const stressCases = [
    { name: 'stress:deep_moan', text: 'touch x = ' + 'm"{'.repeat(180) + '1' + '}"'.repeat(180) },
    { name: 'stress:deep_parens', text: 'foreplay { touch x = ' + '('.repeat(220) + '1' + ')'.repeat(220) + ' } aftercare' },
    { name: 'stress:deep_braces', text: 'foreplay { ' + 'probe hard { '.repeat(200) + 'moan(1)' + ' }'.repeat(200) + ' } aftercare' },
    { name: 'stress:deep_brackets', text: 'foreplay { touch x = ' + '['.repeat(220) + '1' + ']'.repeat(220) + ' } aftercare' },
  ];

  const cases = [...stressCases];
  for (let i = 0; i < iters; i++) {
    const base = pick(rng, samples);
    const src = base.text;
    const op = pick(rng, ['trunc', 'del', 'ins', 'nl', 'dup', 'nest']);
    const pos = src.length > 0 ? randInt(rng, src.length) : 0;
    let mutated;
    if (op === 'trunc') {
      mutated = src.slice(0, pos);
    } else if (op === 'del') {
      const end = Math.min(src.length, pos + 1 + randInt(rng, 10));
      mutated = src.slice(0, pos) + src.slice(end);
    } else if (op === 'ins') {
      mutated = src.slice(0, pos) + pick(rng, tokens) + src.slice(pos);
    } else if (op === 'nl') {
      mutated = src.slice(0, pos) + '\n' + src.slice(pos);
    } else if (op === 'dup') {
      const seg = src.slice(pos, Math.min(src.length, pos + 1 + randInt(rng, 8)));
      mutated = src.slice(0, pos) + seg + seg + src.slice(pos);
    } else {
      const open = pick(rng, ['m"{', '(', '{', '[']);
      const close = open === 'm"{' ? '}"' : open === '(' ? ')' : open === '{' ? '}' : ']';
      const depth = 20 + randInt(rng, 160);
      mutated = src.slice(0, pos) + open.repeat(depth) + '1' + close.repeat(depth) + src.slice(pos);
    }
    cases.push({ name: `mut#${i}(${op}@${base.name})`, text: mutated });
  }

  for (const c of cases) {
    let masked;
    try {
      masked = analyzer.maskCode(c.text);
    } catch (err) {
      fail(seed, 'Mutation Fuzz (maskCode)', c.name, {
        error: err && err.stack ? err.stack : String(err),
        sample: c.text.slice(0, 120),
      });
    }
    if (masked.masked.length !== c.text.length) {
      fail(seed, 'Mutation Fuzz (maskCode length)', c.name, {
        reason: `masked.length (${masked.masked.length}) !== text.length (${c.text.length})`,
        sample: c.text.slice(0, 120),
      });
    }
    try {
      parseLustyx(c.text);
    } catch (err) {
      fail(seed, 'Mutation Fuzz (parseLustyx)', c.name, {
        error: err && err.stack ? err.stack : String(err),
        sample: c.text.slice(0, 120),
      });
    }
    try {
      analyzer.analyzeDocument(c.text);
    } catch (err) {
      fail(seed, 'Mutation Fuzz (analyzeDocument)', c.name, {
        error: err && err.stack ? err.stack : String(err),
        sample: c.text.slice(0, 120),
      });
    }
  }
  return cases.length;
}

function runBundleParity(seed, samples) {
  if (!fs.existsSync(BUNDLE_PATH)) {
    return { skipped: true, checked: 0 };
  }
  const bundleSrc = fs.readFileSync(BUNDLE_PATH, 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(bundleSrc, sandbox);
  const webLang = sandbox.window.LustyxLang;
  if (!webLang) {
    fail(seed, 'Bundle Parity', path.basename(BUNDLE_PATH), {
      reason: 'window.LustyxLang missing from bundle',
    });
  }

  const targets = samples.filter(
    (s) =>
      s.name === 'syntaxtest.lx' ||
      s.name === 'demo.lx' ||
      s.name.startsWith('synthetic:')
  );
  let checkedOffsets = 0;

  for (const sample of targets) {
    const text = sample.text;
    const nodeDoc = analyzer.analyzeDocument(text);
    const webDoc = webLang.analyzeDocument(text);

    const nodeErrs = (nodeDoc.diagnostics || [])
      .filter((d) => d.severity === 'error')
      .map((d) => `${d.code}@${d.start}`);
    const webErrs = (webDoc.diagnostics || [])
      .filter((d) => d.severity === 'error')
      .map((d) => `${d.code}@${d.start}`);
    if (JSON.stringify(nodeErrs) !== JSON.stringify(webErrs)) {
      fail(seed, 'Bundle Parity (diagnostics)', sample.name, {
        node: JSON.stringify(nodeErrs),
        web: JSON.stringify(webErrs),
      });
    }

    // Representative offsets across the document
    const step = Math.max(1, Math.floor(text.length / 25));
    const offsets = new Set([0, text.length]);
    for (let off = 0; off < text.length; off += step) offsets.add(off);

    for (const off of offsets) {
      checkedOffsets++;
      const { linePrefix, afterCursor } = getCursorContext(text, off);
      const nc = intellisense.computeCompletions(nodeDoc, off, linePrefix, afterCursor);
      const wc = webLang.computeCompletions(webDoc, off, linePrefix, afterCursor);
      const nLabels = nc && Array.isArray(nc.items) ? nc.items.map((i) => `${i.label}:${i.kind}`).sort() : null;
      const wLabels = wc && Array.isArray(wc.items) ? wc.items.map((i) => `${i.label}:${i.kind}`).sort() : null;
      if (JSON.stringify(nLabels) !== JSON.stringify(wLabels)) {
        fail(seed, 'Bundle Parity (completions)', sample.name, {
          offset: off,
          snippet: excerptAround(text, off),
          nodeCount: nLabels ? nLabels.length : 'null',
          webCount: wLabels ? wLabels.length : 'null',
          nodeOnly: nLabels && wLabels ? nLabels.filter((x) => !wLabels.includes(x)).slice(0, 8).join(', ') : String(nLabels),
          webOnly: nLabels && wLabels ? wLabels.filter((x) => !nLabels.includes(x)).slice(0, 8).join(', ') : String(wLabels),
        });
      }
    }
  }
  return { skipped: false, checked: targets.length, offsets: checkedOffsets };
}

function main() {
  const t0 = Date.now();
  const seed = resolveSeed();
  const iters = resolveIters();
  const rng = createPrng(seed);
  const samples = collectSamples();

  const totalOffsets = runAllOffsetSweep(seed, samples);
  const totalPrefixes = runTypingPrefixSweep(seed, samples);
  const totalMutations = runMutationFuzz(seed, rng, samples, iters);
  const parity = runBundleParity(seed, samples);
  const elapsedMs = Date.now() - t0;

  const parityMsg = parity.skipped
    ? 'parity=skipped(no bundle)'
    : `parity=${parity.checked}docs/${parity.offsets}offsets`;
  console.log(
    `JS FUZZ PASSED (seed=${seed}, iters=${iters}, samples=${samples.length}, offsets=${totalOffsets}, prefixes=${totalPrefixes}, mutations=${totalMutations}, ${parityMsg}, ${elapsedMs}ms)`
  );
}

main();
