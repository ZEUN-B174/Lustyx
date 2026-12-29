"""Automated bug-hunting suite: differential syntax/analysis, type oracle, and runtime fuzzing.

Environment variables:
  LUSTYX_FUZZ_SEED  - integer seed (default: 20261229) or "random"
  LUSTYX_FUZZ_ITERS - mutation fuzz iteration count (default: 200)
"""

from __future__ import annotations

import ast
import contextlib
import io
import json
import os
import pathlib
import random
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unittest

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from lustyx import (  # noqa: E402
    BoundaryViolationError,
    CircularInviteError,
    Interpreter,
    LustError,
    LustExit,
    LustSyntaxError,
    LustTypeError,
    ModuleInviteError,
    OverstimulatedError,
    SpankError,
    TangledBondageError,
    check_syntax,
    is_repl_input_complete,
)
from web.builder.highlighter import highlight_lustyx  # noqa: E402
from web.runtime.web_runner import WebRuntime  # noqa: E402


def _resolve_seed() -> int:
    raw = os.environ.get("LUSTYX_FUZZ_SEED", "").strip().lower()
    if raw == "random":
        return int(time.time_ns() ^ os.getpid()) & 0xFFFFFFFF
    if raw:
        try:
            return int(raw, 10) & 0xFFFFFFFF
        except ValueError:
            pass
    return 20261229


def _resolve_iters() -> int:
    raw = os.environ.get("LUSTYX_FUZZ_ITERS", "").strip()
    if raw:
        try:
            val = int(raw, 10)
            if val > 0:
                return val
        except ValueError:
            pass
    return 200


def _generate_grammar_programs(seed: int, count: int = 44) -> list[tuple[str, str]]:
    """Generate diverse, syntactically valid Lustyx programs combining language features."""
    rng = random.Random(seed + 17)
    programs: list[tuple[str, str]] = []

    # Fixed high-coverage cross-feature programs (always included)
    programs.append(
        (
            "gen:oop_decorators_exceptions",
            """
contract Speaker {
    exposed pose speak(msg_text, times = 1)
}
dom role BaseSpeaker {
    freeuse chastity KIND = "speaker"
    freeuse pose get_kind() { climax BaseSpeaker.KIND }
    exposed touch name = "base"
    intimate touch level = 1
    locked touch secret = 7
    locked pose _boost(n) { climax n + self.secret }
    @gag
    exposed pose speak(msg_text, times = 1) {
        moan(m"{msg_text} x{times}")
        climax self._boost(times)
    }
}
role LoudSpeaker sub BaseSpeaker submits_to Speaker {
    locked touch tag = "loud"
    @blindfold
    obey exposed pose speak(msg_text, times = 1) {
        climax master.speak(msg_text, times)
    }
}
foreplay {
    touch s = LoudSpeaker("hero", 3, 9, "!")
    beg {
        touch r = s.speak(m"hi {s.name}", 2)
        probe r > 0 { moan(r) } deny { spank "bad" }
    } punish (BlindfoldedError as err) {
        whimper(err.kind)
    } soothe {
        moan(BaseSpeaker.get_kind())
    }
} aftercare
""",
        )
    )
    programs.append(
        (
            "gen:nested_moan_lambda_unicode",
            """
pose 합산(시작 = 0, 보폭 = 1) {
    touch fn = (a, b = 보폭) -> a + b
    touch blk = (x) -> {
        probe x > 0 { climax x } deny { climax -x }
    }
    touch acc = 시작
    caress v in (1 till 5 pace 보폭) {
        acc += fn(blk(v))
    }
    climax acc
}
foreplay {
    touch out = 합산(보폭=2)
    touch msg_s = m"res={m"{out /* inline comment */ + 1}"}"
    moan(msg_s)
} aftercare
""",
        )
    )
    programs.append(
        (
            "gen:fantasy_ranges_ternary_bits",
            """
foreplay {
    touch xs = (0 edging 8 pace 2)
    touch d = {"a": 1, hard: 2, 1: 3}
    touch total = 0
    caress idx, val in xs {
        fantasy val {
            scene 0, 2 { total += val }
            scene 4, 6 { total += (idx % 2 == 0 ? (val << 1) : (val | 1)) }
            deny { total += 1 }
        }
    }
    touch h = harem(xs)
    moan(total, d.peek(hard, 0), h.depth())
} aftercare
""",
        )
    )

    # Randomized combinations from safe building blocks (guaranteed termination)
    vis_opts = ["exposed", "intimate", "locked"]
    deco_opts = ["", "@gag\n", "@blindfold\n"]
    expr_opts = [
        "1 + 2 * 3",
        "10 ~/ 3 + (7 % 4)",
        "(2 ** 3) & 15",
        "(1 << 3) | 1",
        "hard and not soft ? 10 : 20",
        "dry or 42",
        'm"v={1 + 2} {m"sub={3}"}"',
        'r"raw\\{not_interp}"',
        "(0 edging 5).depth()",
        "(1 till 4 pace 1).hold_back(1).lace(\"-\")",
        "[3, 1, 2].tame().pull_out()",
        '{"k": 1, hard: 2}.peek(hard, 0)',
        "harem([1, 2, 2]).overlap(harem([2, 3])).depth()",
        '"hello".scream().purr().depth()',
        "String(123)",
        "Number(\"45\")",
        "Bool(1)",
        "List(harem([1]))",
        "Harem([1, 1, 2])",
        "1 fits Number and not (dry fits String)",
    ]

    for i in range(len(programs), count):
        vis = rng.choice(vis_opts)
        deco = rng.choice(deco_opts)
        e1 = rng.choice(expr_opts)
        e2 = rng.choice(expr_opts)
        use_role = rng.random() < 0.55
        use_beg = rng.random() < 0.55
        use_fantasy = rng.random() < 0.5
        fn_name = f"gen_fn_{i}"
        if rng.random() < 0.2:
            fn_name = f"함수_{i}"

        parts: list[str] = []
        if use_role:
            parts.append(
                f"""
dom role Base_{i} {{
    {vis} touch f_{i} = 1
    freeuse chastity C_{i} = {i}
    {deco}exposed pose calc(x, y = 2) {{
        climax x + y
    }}
}}
role Sub_{i} sub Base_{i} {{
    locked touch s_{i} = "ok"
    obey exposed pose calc(x, y = 2) {{
        climax master.calc(x, y) + 1
    }}
}}"""
            )
        parts.append(
            f"""
pose {fn_name}(a, b = 3) {{
    touch lam = (z) -> z
    touch v1 = {e1}
    climax [v1, lam(a), b]
}}"""
        )
        body_lines = [
            f"    touch r_{i} = {fn_name}(1, b=2)",
            f"    touch e_{i} = {e2}",
        ]
        if use_role:
            body_lines.append(f'    touch obj_{i} = Sub_{i}({i}, "hi")')
            body_lines.append(f"    touch c_{i} = obj_{i}.calc(1)")
        if use_fantasy:
            body_lines.append(
                f"    fantasy {i % 3} {{\n"
                "        scene 0, 1 { moan(1) }\n"
                "        deny { moan(2) }\n"
                "    }"
            )
        if use_beg:
            body_lines.append(
                "    beg {\n"
                f"        moan(r_{i}, e_{i})\n"
                "    } punish (LustTypeError as err) {\n"
                "        whimper(err.kind)\n"
                "    } soothe {\n"
                "        whisper(\"ok\")\n"
                "    }"
            )
        else:
            body_lines.append(f"    moan(r_{i}, e_{i})")
        parts.append("foreplay {\n" + "\n".join(body_lines) + "\n} aftercare")
        programs.append((f"gen:combo_{i}", "\n".join(parts)))
    return programs


def _collect_syntax_seeds(seed: int) -> list[tuple[str, str]]:
    seeds: list[tuple[str, str]] = []
    for p in sorted(REPO_ROOT.glob("*.lx")):
        seeds.append((p.name, p.read_text(encoding="utf-8")))

    fence = "`" * 3
    pat = re.compile(fence + r"lustyx\r?\n(.*?)\r?\n" + fence, re.S)
    for p in sorted((REPO_ROOT / "docs").rglob("*.md")):
        txt = p.read_text(encoding="utf-8")
        rel = p.relative_to(REPO_ROOT).as_posix()
        for idx, m in enumerate(pat.finditer(txt)):
            seeds.append((f"{rel}:{idx}", m.group(1)))

    test_src = (REPO_ROOT / "tests" / "test_lustyx.py").read_text(encoding="utf-8")
    tree = ast.parse(test_src)
    seen: set[str] = set()
    keywords = (
        "foreplay", "pose ", "role ", "touch ", "chastity ",
        "caress ", "probe ", "beg ", "contract ", "invite ",
    )
    for node in ast.walk(tree):
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            s = node.value
            if len(s) >= 8 and any(k in s for k in keywords) and s not in seen:
                seen.add(s)
                seeds.append((f"test_lustyx:{getattr(node, 'lineno', 0)}", s))

    seeds.extend(_generate_grammar_programs(seed, count=44))
    return seeds


def _mutate_samples(seeds: list[tuple[str, str]], seed: int, iters: int) -> list[tuple[str, str]]:
    rng = random.Random(seed)
    inject = [
        "\n", " ", ".", "(", ")", "{", "}", "[", "]", 'm"', '"', "'", 'r"',
        "//", "/*", "*/", "->", "?", ":", "hard", "soft", "dry", "0", "0x", "1e",
        "\\", "\x00", "한글", "@gag ", "010", "edging ", "till ", "pace ",
        "fits ", "climax ", "spank ",
    ]
    mutants: list[tuple[str, str]] = []
    for i in range(iters):
        name, code = rng.choice(seeds)
        if not code:
            continue
        op = rng.choice(["trunc", "del", "ins", "nl", "dup"])
        pos = rng.randrange(len(code))
        if op == "trunc":
            m = code[:pos]
        elif op == "del":
            end = min(len(code), pos + rng.randint(1, 10))
            m = code[:pos] + code[end:]
        elif op == "ins":
            m = code[:pos] + rng.choice(inject) + code[pos:]
        elif op == "nl":
            m = code[:pos] + "\n" + code[pos:]
        else:
            seg = code[pos : min(len(code), pos + rng.randint(1, 8))]
            m = code[:pos] + seg + seg + code[pos:]
        mutants.append((f"mut#{i}({op}@{name})", m))
    return mutants


class TestFuzzAndDifferential(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.seed = _resolve_seed()
        cls.iters = _resolve_iters()
        cls.node = shutil.which("node")

    def test_differential_python_vs_js_parser_and_highlighter(self) -> None:
        if self.node is None:
            self.skipTest("node not installed")

        seeds = _collect_syntax_seeds(self.seed)
        mutants = _mutate_samples(seeds, self.seed, self.iters)
        all_samples = seeds + mutants

        payload = []
        raw_py_errors = []
        highlighter_errors = []

        for name, code in all_samples:
            py_ok = True
            py_err = ""
            try:
                check_syntax(code)
            except (LustSyntaxError, OverstimulatedError) as exc:
                py_ok = False
                py_err = f"{type(exc).__name__}: {exc}"
            except Exception as exc:  # pragma: no cover - bug detection
                raw_py_errors.append((name, f"{type(exc).__name__}: {exc}", code[:120]))
                py_ok = False
                py_err = f"RAW_{type(exc).__name__}: {exc}"
            payload.append({"name": name, "code": code, "py_ok": py_ok, "py_err": py_err})

            try:
                highlight_lustyx(code)
            except Exception as exc:  # pragma: no cover - bug detection
                highlighter_errors.append((name, f"{type(exc).__name__}: {exc}", code[:120]))

        self.assertEqual(
            raw_py_errors,
            [],
            f"seed={self.seed}: check_syntax raised raw Python exceptions: {raw_py_errors[:5]}",
        )
        self.assertEqual(
            highlighter_errors,
            [],
            f"seed={self.seed}: highlight_lustyx crashed: {highlighter_errors[:5]}",
        )

        js_driver = r"""
const fs = require("fs");
const { parseLustyx } = require("./lustyx-vscode/parser.js");
const { analyzeDocument } = require("./lustyx-vscode/analyzer.js");
const items = JSON.parse(fs.readFileSync(0, "utf8"));
const diffs = [];
for (const it of items) {
  let pr;
  try {
    pr = parseLustyx(it.code);
  } catch (e) {
    diffs.push({ kind: "JS_PARSE_CRASH", name: it.name, err: String(e), code: it.code.slice(0, 160) });
    continue;
  }
  const errs = (pr.diagnostics || []).filter(d => d.severity === "error");
  const jsOk = errs.length === 0;
  if (it.py_ok && !jsOk) {
    diffs.push({ kind: "PY_OK_JS_FAIL", name: it.name, js: errs[0].message, code: it.code.slice(0, 160) });
  } else if (!it.py_ok && jsOk) {
    diffs.push({ kind: "PY_FAIL_JS_OK", name: it.name, py: it.py_err, code: it.code.slice(0, 160) });
  }
  try {
    analyzeDocument(it.code);
  } catch (e) {
    diffs.push({ kind: "JS_ANALYZE_CRASH", name: it.name, err: String(e), code: it.code.slice(0, 160) });
  }
}
process.stdout.write(JSON.stringify(diffs));
"""
        proc = subprocess.run(
            [self.node, "-e", js_driver],
            input=json.dumps(payload),
            capture_output=True,
            text=True,
            encoding="utf-8",
            cwd=str(REPO_ROOT),
        )
        self.assertEqual(proc.returncode, 0, f"Node driver failed: {proc.stderr}")
        diffs = json.loads(proc.stdout)
        self.assertEqual(
            diffs,
            [],
            f"seed={self.seed}, checked={len(all_samples)}: Python vs JS parser diffs found: {json.dumps(diffs[:10], ensure_ascii=False, indent=2)}",
        )

    def test_runnable_vs_js_analyzer_fp_and_type_inference_oracle(self) -> None:
        if self.node is None:
            self.skipTest("node not installed")

        # 1) Runnable programs false-positive check (exclude intentional exception tests & external I/O)
        candidates: list[tuple[str, str]] = []
        for p in sorted(REPO_ROOT.glob("*.lx")):
            text = p.read_text(encoding="utf-8")
            if p.name == "velvet_trial.lx" or "swallow" not in text:
                candidates.append((p.name, text))

        for name, code in _generate_grammar_programs(self.seed, count=44):
            if "punish" not in code and "swallow" not in code:
                candidates.append((name, code))

        # Collect complete top-level runnable snippets from test_lustyx.py
        test_src = (REPO_ROOT / "tests" / "test_lustyx.py").read_text(encoding="utf-8")
        tree = ast.parse(test_src)
        seen: set[str] = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Constant) and isinstance(node.value, str):
                s = node.value
                if "foreplay" not in s or len(s) < 16 or s in seen:
                    continue
                if any(
                    bad in s
                    for bad in (
                        "swallow", "refractory", "smut", "punish", "spank",
                        'invite ".', 'invite "./', "partner(", "orgy(",
                    )
                ):
                    continue
                # Skip multi-file test snippets with uncalled external helper references
                if any(tok in s for tok in ("secret_fn", "s.is_host()", "climax g()")):
                    continue
                seen.add(s)
                candidates.append((f"test_lustyx:{getattr(node, 'lineno', 0)}", s))

        runnable: list[dict[str, str]] = []
        for name, code in candidates:
            if name == "velvet_trial.lx":
                runnable.append({"name": name, "code": code})
                continue
            try:
                check_syntax(code)
                interp = Interpreter()
                with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                    interp.run_source(code, interactive=False)
                runnable.append({"name": name, "code": code})
            except (Exception, LustExit):
                continue

        # 2) Type inference oracle program: compare JS inferredType vs runtime taste()
        oracle_bindings: list[tuple[str, str]] = [
            ("t_num_int", "42"),
            ("t_num_float", "3.14"),
            ("t_num_add", "1 + 2"),
            ("t_num_div", "7 / 2"),
            ("t_num_idiv", "7 ~/ 2"),
            ("t_str", '"hello"'),
            ("t_str_raw", 'r"raw"'),
            ("t_str_moan", 'm"val={1 + 2}"'),
            ("t_str_add", '"a" + "b"'),
            ("t_bool_t", "hard"),
            ("t_bool_f", "soft"),
            ("t_bool_cmp", "1 < 2"),
            ("t_bool_in", '1 in [1, 2]'),
            ("t_bool_fits", "1 fits Number"),
            ("t_dry", "dry"),
            ("t_list", "[1, 2, 3]"),
            ("t_list_range", "0 edging 4"),
            ("t_list_add", "[1] + [2]"),
            ("t_list_kinks", '{"a": 1}.kinks()'),
            ("t_list_lineup", "harem([1, 2]).lineup()"),
            ("t_list_tear", '"a,b".tear(",")'),
            ("t_dict", '{"a": 1}'),
            ("t_dict_entangle", '{"a": 1}.entangle({"b": 2})'),
            ("t_harem", "harem([1, 2])"),
            ("t_harem_ov", "harem([1, 2]).overlap(harem([2, 3]))"),
            ("t_str_scream", '"hi".scream()'),
            ("t_str_lace", '[1, 2].lace("-")'),
            ("t_num_depth", "[1, 2].depth()"),
            ("t_num_spot", "[1, 2].spot(2)"),
            ("t_bool_holds", "[1, 2].holds(1)"),
            ("t_bool_collared", "[1, 2].is_collared()"),
            ("t_cast_str", "String(123)"),
            ("t_cast_num", 'Number("45")'),
            ("t_cast_bool", "Bool(0)"),
            ("t_cast_list", "List(harem([1]))"),
            ("t_cast_harem", "Harem([1, 2])"),
            ("t_tern_same", "hard ? 10 : 20"),
            ("t_and_same", "hard and 5"),
            ("t_or_same", "0 or 7"),
            ("t_lam", "x -> x + 1"),
            ("t_cuffs", "cuffs()"),
            ("t_std_pi", "p.PI"),
            ("t_std_root", "p.root(9)"),
            ("t_std_pulse", "glow.pulse_ms()"),
            ("t_std_murmur", 'pt.murmur({"x": 1})'),
            ("t_role_inst", "Box(10)"),
            ("t_role_static", "Box.TAG"),
            ("t_role_method", "Box(10).get_val()"),
            ("t_list_dup", "[1, 2].mirror()"),
            ("t_dict_dup", '{"a": 1}.mirror()'),
            ("t_harem_dup", "harem([1]).mirror()"),
        ]
        oracle_lines = [
            'invite "std/pleasure" as p',
            'invite "std/afterglow" as glow',
            'invite "std/pillowtalk" as pt',
            "dom role Box {",
            '    freeuse chastity TAG = "box"',
            "    exposed touch val = 0",
            "    exposed pose get_val() { climax self.val }",
            "}",
            "foreplay {",
        ]
        for var_name, expr in oracle_bindings:
            oracle_lines.append(f"    touch {var_name} = {expr}")
        oracle_lines.append("    touch _report = {")
        for var_name, _ in oracle_bindings:
            oracle_lines.append(f'        "{var_name}": taste({var_name}),')
        oracle_lines.append("    }")
        oracle_lines.append("    moan(pt.murmur(_report))")
        oracle_lines.append("} aftercare")
        oracle_code = "\n".join(oracle_lines)

        interp = Interpreter()
        out_buf = io.StringIO()
        with contextlib.redirect_stdout(out_buf), contextlib.redirect_stderr(io.StringIO()):
            interp.run_source(oracle_code, interactive=False)
        actual_types = json.loads(out_buf.getvalue().strip())

        js_driver = r"""
const fs = require("fs");
const { analyzeDocument } = require("./lustyx-vscode/analyzer.js");
const req = JSON.parse(fs.readFileSync(0, "utf8"));

const fps = [];
for (const it of req.runnable) {
  const doc = analyzeDocument(it.code);
  const errs = (doc.diagnostics || []).filter(d => d.severity === "error");
  if (errs.length > 0) {
    fps.push({ name: it.name, errors: errs.map(e => ({ code: e.code, msg: e.message })) });
  }
}

const oracleDoc = analyzeDocument(req.oracleCode);
const oracleErrors = (oracleDoc.diagnostics || []).filter(d => d.severity === "error");
const inferred = {};
for (const v of oracleDoc.variables) {
  if (v.name.startsWith("t_")) {
    inferred[v.name] = v.inferredType || null;
  }
}

process.stdout.write(JSON.stringify({ fps, oracleErrors, inferred }));
"""
        proc = subprocess.run(
            [self.node, "-e", js_driver],
            input=json.dumps({"runnable": runnable, "oracleCode": oracle_code}),
            capture_output=True,
            text=True,
            encoding="utf-8",
            cwd=str(REPO_ROOT),
        )
        self.assertEqual(proc.returncode, 0, f"Node driver failed: {proc.stderr}")
        res = json.loads(proc.stdout)

        self.assertEqual(
            res["fps"],
            [],
            f"seed={self.seed}: JS analyzer reported errors on runnable programs: {json.dumps(res['fps'][:10], ensure_ascii=False, indent=2)}",
        )
        self.assertEqual(
            res["oracleErrors"],
            [],
            f"JS analyzer reported errors on type oracle program: {res['oracleErrors']}",
        )

        type_mismatches = []
        for var_name, _ in oracle_bindings:
            inf = res["inferred"].get(var_name)
            act = actual_types.get(var_name)
            if not inf or inf in ("any", "unknown"):
                continue
            normalized = inf[5:] if inf.startswith("role:") else ("Module" if inf.startswith("std/") else inf)
            if normalized != act:
                type_mismatches.append((var_name, inf, act))

        self.assertEqual(
            type_mismatches,
            [],
            f"JS type inference mismatched runtime taste(): {type_mismatches}",
        )

    def test_runtime_adversarial_operators_methods_builtins_and_stdlib(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            interp = Interpreter(fs_root=tmpdir)
            setup = r"""
invite "std/pleasure" as p
invite "std/afterglow" as a
invite "std/pillowtalk" as pt
invite "std/smut" as sm
invite "std/session" as sess

dom role BadMoanType {
    exposed pose moan_as() { climax 12345 }
}
dom role BadMoanRaise {
    exposed pose moan_as() { spank "boom" }
}
dom role BadMoanLoop {
    exposed pose moan_as() { climax m"{self}" }
}

touch _c_list = [1, 2].collar()
touch _c_dict = {"a": 1}.collar()
touch _c_harem = harem([1]).collar()
touch _scar = dry
beg {
    1 + "x"
} punish (err) {
    _scar = err
}
touch _vals = [
    dry, hard, soft, 0, -0.0, 1, -1, 1.5,
    Number("inf"), Number("-inf"), Number("nan"),
    1 << 20000, -(1 << 20000),
    "", "abc", "123", "٣", "\x00",
    [], [1, 2], {}, {"a": 1},
    harem(), harem([1]),
    _c_list, _c_dict, _c_harem,
    _scar, BadMoanType(), BadMoanRaise(), BadMoanLoop(),
    cuffs(), x -> x, Number, LustTypeError, p,
]
"""
            with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                interp.run_source(setup, interactive=True)

            # Build matrix script executed directly against pre-initialized interp
            vals_len = interp.run_source("_vals.depth()", interactive=True)
            rng = random.Random(self.seed + 99)
            raw_leaks: list[tuple[str, str, str]] = []

            def run_snippet(expr: str) -> None:
                try:
                    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                        interp.run_source(expr, interactive=True)
                except (LustError, LustExit):
                    pass
                except Exception as exc:  # pragma: no cover - bug detection
                    raw_leaks.append((expr, type(exc).__name__, str(exc)[:140]))

            # 1) Operators over adversarial pairs (deterministic sample covering full pool)
            bin_ops = ["+", "-", "*", "/", "~/", "%", "**", "&", "|", "^", "<<", ">>", "==", "!=", "<", "<=", ">", ">=", "in", "not in"]
            un_ops = ["-", "+", "~", "not "]
            for i in range(vals_len):
                for op in un_ops:
                    run_snippet(f"{op}_vals[{i}]")
                run_snippet(f"_vals[{i}] fits Number")
                run_snippet(f"_vals[{i}] fits LustTypeError")
            for _ in range(min(300, max(120, self.iters))):
                i = rng.randrange(vals_len)
                j = rng.randrange(vals_len)
                op = rng.choice(bin_ops)
                run_snippet(f"_vals[{i}] {op} _vals[{j}]")

            # 2) All methods on List, Dict, Harem, String, Scar, Cuffs
            method_targets = {
                "[1, 2]": [
                    "slide_in", "slip_in", "pull_out", "banish", "flip", "tame",
                    "dress_up", "seduce", "melt_into", "stroke", "holds", "spot",
                    "lace", "peel", "hold_back", "collar", "uncollar", "is_collared",
                    "mirror", "cleanse", "depth",
                ],
                '{"a": 1}': [
                    "kinks", "desires", "pairs", "holds", "peek", "unfasten",
                    "entangle", "absorb", "seduce", "collar", "uncollar",
                    "is_collared", "mirror", "cleanse", "depth",
                ],
                "harem([1])": [
                    "claim", "banish", "release", "holds", "lineup", "seduce",
                    "dress_up", "stroke", "entangle", "overlap", "exclude",
                    "clash", "bows_to", "dominates", "collar", "uncollar",
                    "is_collared", "mirror", "cleanse", "depth",
                ],
                '"abc"': [
                    "scream", "purr", "undress", "tear", "swap", "holds",
                    "leads_with", "trails_with", "peel", "muffle", "pant", "depth",
                ],
                "_scar": [
                    "kind", "message", "line", "file", "trace", "trace_text",
                    "scream", "purr", "undress", "tear", "swap", "holds",
                    "leads_with", "trails_with", "peel", "muffle", "pant", "depth",
                ],
                "cuffs()": ["tie_up", "untie"],
            }
            # Safe adversarial index picks (avoid hanging cuffs.tie_up with huge float)
            safe_idx = [0, 1, 2, 3, 5, 6, 7, 8, 10, 11, 13, 14, 15, 16, 17, 18, 20, 22, 27, 28, 32]
            for target, methods in method_targets.items():
                for m in methods:
                    if target == "cuffs()" and m == "tie_up":
                        for arg in ("0", "-1", 'Number("nan")', 'Number("inf")', '"x"', "1 << 20000"):
                            run_snippet(f"cuffs().tie_up({arg})")
                        continue
                    if m in ("kind", "message", "line", "file", "trace", "trace_text"):
                        run_snippet(f"{target}.{m}")
                        continue
                    run_snippet(f"{target}.{m}()")
                    a = rng.choice(safe_idx)
                    b = rng.choice(safe_idx)
                    run_snippet(f"{target}.{m}(_vals[{a}])")
                    run_snippet(f"{target}.{m}(_vals[{a}], _vals[{b}])")
                    run_snippet(f"{target}.{m}(no_such_kw=1)")

            # 3) Builtins and safe stdlib functions
            builtins = [
                "moan", "whimper", "whisper", "taste", "harem", "swear",
                "String", "Number", "Bool", "List", "Harem",
            ]
            for fn in builtins:
                run_snippet(f"{fn}()")
                a = rng.choice(safe_idx)
                run_snippet(f"{fn}(_vals[{a}])")
                run_snippet(f"{fn}(_vals[{a}], bad_kw=1)")

            std_calls = [
                "p.bare", "p.bottom", "p.ceiling", "p.escalate", "p.floor_me",
                "p.peak", "p.pick", "p.restrain", "p.rhythm", "p.root",
                "p.roulette", "p.smooth", "p.wave", "p.whim",
                "a.dress_time", "a.drift", "a.gap", "a.is_after_hours",
                "a.lingered_ms", "a.mark_date", "a.moment", "a.pulse",
                "a.pulse_ms", "a.read_time", "a.stamp", "a.world_moment",
                "pt.decipher", "pt.murmur",
                "sess.args", "sess.edition", "sess.env", "sess.is_host",
                "sess.platform", "sess.safewords", "sess.set_safewords",
            ]
            for fn in std_calls:
                run_snippet(f"{fn}()")
                a = rng.choice(safe_idx)
                b = rng.choice(safe_idx)
                run_snippet(f"{fn}(_vals[{a}])")
                run_snippet(f"{fn}(_vals[{a}], _vals[{b}])")

            # 4) std/smut sandboxed adversarial paths inside tmpdir
            adv_paths = ['""', '"../escape.txt"', '"/etc/passwd"', '"C:\\\\Windows"', '"a\\x00b"', '"ok.txt"', "123", "dry", "1 << 20000"]
            for ap in adv_paths:
                run_snippet(f"sm.exists({ap})")
                run_snippet(f"sm.size({ap})")
                run_snippet(f"sm.skim({ap})")
                run_snippet(f"sm.devour({ap})")
                run_snippet(f"sm.read_pages({ap})")
                run_snippet(f"sm.burn({ap})")
                run_snippet(f'sm.inscribe({ap}, "hello")')
                run_snippet(f'sm.scribble({ap}, "hi")')
                run_snippet(f'sm.write_pages({ap}, ["a", "b"])')

            self.assertEqual(
                raw_leaks,
                [],
                f"seed={self.seed}: raw Python exceptions leaked from runtime: {raw_leaks[:10]}",
            )

    def test_repl_completeness_and_stateful_web_runtime_fuzz(self) -> None:
        # 1) is_repl_input_complete fuzzing
        seeds = _collect_syntax_seeds(self.seed)
        mutants = _mutate_samples(seeds, self.seed + 5, 200)
        for name, code in mutants:
            try:
                res = is_repl_input_complete(code)
            except Exception as exc:  # pragma: no cover - bug detection
                self.fail(f"seed={self.seed}: is_repl_input_complete raised {type(exc).__name__} on {name}: {exc}")
            self.assertIsInstance(res, bool)

        # 2) Stateful WebRuntime random action sequence
        rng = random.Random(self.seed + 11)
        steps = max(25, self.iters // 4)
        with tempfile.TemporaryDirectory() as tmpdir:
            rt = WebRuntime(workspace_root=tmpdir, emit_fn=lambda _ev: None)
            valid_files = json.dumps({"main.lx": "foreplay {\n  moan(1 + 2)\n} aftercare\n"})
            bad_json_cases = [
                "{broken",
                "[]",
                json.dumps({"main.lx": 123}),
                json.dumps({"../escape.lx": "foreplay {} aftercare"}),
                json.dumps({"a/b": "x", "a": "y"}),
                json.dumps({"C:\\bad.lx": "x"}),
            ]
            repl_inputs = [
                "1 + 2",
                "touch x = 10",
                "x + 5",
                "pose f(a) {",
                "  climax a * 2",
                "}",
                "f(3)",
                '1 + "bad"',
                "010",
                'invite "std/session" as s; s.retreat(0)',
                'm"nested {m"hi {1}"}"',
                "/* unclosed comment",
            ]

            for step in range(steps):
                action = rng.choice(["run_ok", "run_bad", "repl", "reset"])
                try:
                    if action == "run_ok":
                        raw = rt.run_workspace(valid_files, entry_file="main.lx", debug=False, lang="ko")
                    elif action == "run_bad":
                        raw = rt.run_workspace(rng.choice(bad_json_cases), entry_file="main.lx", debug=False, lang="en")
                    elif action == "repl":
                        line = rng.choice(repl_inputs)
                        fjson = rng.choice([None, valid_files, "{broken"])
                        raw = rt.repl_eval(line, debug=False, files_json=fjson, lang=rng.choice(["ko", "en"]))
                    else:
                        raw = rt.repl_reset(debug=False, lang="ko")
                except Exception as exc:  # pragma: no cover - bug detection
                    self.fail(f"seed={self.seed}, step={step}, action={action}: WebRuntime leaked {type(exc).__name__}: {exc}")

                data = json.loads(raw)
                self.assertIsInstance(data, dict)
                self.assertIn("ok", data)

            # Recovery invariant: after repl_reset, normal expression must execute cleanly
            reset_data = json.loads(rt.repl_reset(debug=False, lang="ko"))
            self.assertTrue(reset_data.get("ok"), f"repl_reset failed: {reset_data}")
            eval_data = json.loads(rt.repl_eval("1 + 1", debug=False, lang="ko"))
            self.assertTrue(eval_data.get("ok"), f"post-reset repl_eval failed: {eval_data}")

    def test_multifile_invite_graph_fuzz(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            root = pathlib.Path(tmpdir)
            files: dict[str, str] = {}

            # 1) Diamond shared DAG: main -> a, b -> shared (shared initialized once, foreplay skipped without warning)
            files["shared.lx"] = (
                'touch init_log = ["loaded"]\n'
                "pose count() { climax init_log.depth() }\n"
                "foreplay {\n"
                '    moan("SHOULD_NOT_RUN")\n'
                "}\n"
            )
            files["mod_a.lx"] = (
                'invite "./shared" as sh\n'
                "pose bump_a() {\n"
                '    sh.init_log.slide_in("a")\n'
                "    climax sh.init_log.depth()\n"
                "}\n"
            )
            files["mod_b.lx"] = (
                'invite "./shared" as sh\n'
                "pose bump_b() {\n"
                '    sh.init_log.slide_in("b")\n'
                "    climax sh.init_log.depth()\n"
                "}\n"
            )
            files["main_diamond.lx"] = (
                'invite "./mod_a" as a\n'
                'invite "./mod_b" as b\n'
                'invite "./shared" as sh\n'
                "foreplay {\n"
                "    touch ra = a.bump_a()\n"
                "    touch rb = b.bump_b()\n"
                "    swear(ra == 2 and rb == 3)\n"
                "    swear(sh.count() == 3)\n"
                '    moan("DIAMOND_OK")\n'
                "} aftercare\n"
            )

            # 2) Cross-module dom role / contract / multiline from ... invite / locked isolation
            files["base_mod.lx"] = (
                'locked touch SECRET = "top_secret"\n'
                "locked pose secret_fn() { climax 99 }\n"
                "locked role HiddenRole { exposed touch x = 1 }\n"
                "contract Spec {\n"
                "    exposed pose greet(who)\n"
                "}\n"
                "dom role Base {\n"
                "    exposed touch name = \"base\"\n"
                "    intimate touch power = 10\n"
                "    locked touch token = 77\n"
                "    exposed pose get_token() { climax self.token }\n"
                "    exposed pose greet(who) { climax m\"{self.name}:{who}\" }\n"
                "}\n"
            )
            files["main_oop.lx"] = (
                'invite "./base_mod" as bm\n'
                "from \"./base_mod\" invite (\n"
                "    Base,\n"
                "    Spec as S,\n"
                ")\n"
                "role Child sub bm.Base submits_to S {\n"
                "    obey exposed pose greet(who) {\n"
                '        climax master.greet(who) + m"+{self.power}"\n'
                "    }\n"
                "}\n"
                "foreplay {\n"
                '    touch c = Child("kid", 5, 11)\n'
                '    swear(c.greet("hi") == "kid:hi+5")\n'
                "    swear(c.get_token() == 11)\n"
                "    swear(c fits S and c fits bm.Base and c fits Base)\n"
                "} aftercare\n"
            )

            # Write all base files
            for name, src in files.items():
                (root / name).write_text(src, encoding="utf-8")

            # Run diamond DAG
            out_buf = io.StringIO()
            err_buf = io.StringIO()
            interp = Interpreter(fs_root=root)
            with contextlib.redirect_stdout(out_buf), contextlib.redirect_stderr(err_buf):
                interp.run_file(root / "main_diamond.lx")
            self.assertEqual(out_buf.getvalue().strip(), "DIAMOND_OK")
            self.assertNotIn("SHOULD_NOT_RUN", out_buf.getvalue())
            self.assertNotIn("NoAftercareWarning", err_buf.getvalue())

            # Run cross-module OOP
            interp2 = Interpreter(fs_root=root)
            with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                interp2.run_file(root / "main_oop.lx")

            # 3) Locked symbol access must raise BoundaryViolationError
            locked_cases = [
                'from "./base_mod" invite SECRET\nforeplay {} aftercare\n',
                'invite "./base_mod" as bm\nforeplay { moan(bm.SECRET) } aftercare\n',
                'invite "./base_mod" as bm\nforeplay { bm.secret_fn() } aftercare\n',
                'invite "./base_mod" as bm\nforeplay { touch h = bm.HiddenRole() } aftercare\n',
            ]
            for idx, bad_code in enumerate(locked_cases):
                bad_path = root / f"locked_{idx}.lx"
                bad_path.write_text(bad_code, encoding="utf-8")
                with self.assertRaises(BoundaryViolationError, msg=bad_code):
                    it = Interpreter(fs_root=root)
                    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                        it.run_file(bad_path)

            # 4) Cycle graphs (2, 3, 4 nodes) must raise CircularInviteError (never raw RecursionError)
            rng = random.Random(self.seed + 202)
            for cycle_len in (2, 3, 4):
                prefix = f"cyc{cycle_len}_"
                names = [f"{prefix}{i}" for i in range(cycle_len)]
                for i in range(cycle_len):
                    nxt = names[(i + 1) % cycle_len]
                    extra = ""
                    if cycle_len >= 3 and rng.random() < 0.5:
                        extra = f'invite "./shared" as sh_{i}\n'
                    src = extra + f'invite "./{nxt}" as nxt\nforeplay {{}} aftercare\n'
                    (root / f"{names[i]}.lx").write_text(src, encoding="utf-8")
                    files[f"{names[i]}.lx"] = src
                with self.assertRaises(CircularInviteError, msg=f"cycle_len={cycle_len}"):
                    it = Interpreter(fs_root=root)
                    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                        it.run_file(root / f"{names[0]}.lx")

            # 5) Missing module / missing member must raise ModuleInviteError
            missing_cases = [
                'invite "./does_not_exist"\nforeplay {} aftercare\n',
                'from "./base_mod" invite nope\nforeplay {} aftercare\n',
            ]
            for idx, miss_code in enumerate(missing_cases):
                miss_path = root / f"miss_{idx}.lx"
                miss_path.write_text(miss_code, encoding="utf-8")
                with self.assertRaises(ModuleInviteError, msg=miss_code):
                    it = Interpreter(fs_root=root)
                    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                        it.run_file(miss_path)

            # 6) JS analyzeDocument must never crash on any generated module file
            if self.node is not None:
                js_driver = r"""
const fs = require("fs");
const { analyzeDocument } = require("./lustyx-vscode/analyzer.js");
const items = JSON.parse(fs.readFileSync(0, "utf8"));
const crashes = [];
for (const [name, code] of items) {
  try {
    analyzeDocument(code);
  } catch (e) {
    crashes.push({ name, err: String(e) });
  }
}
process.stdout.write(JSON.stringify(crashes));
"""
                proc = subprocess.run(
                    [self.node, "-e", js_driver],
                    input=json.dumps(list(files.items())),
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    cwd=str(REPO_ROOT),
                )
                self.assertEqual(proc.returncode, 0, proc.stderr)
                self.assertEqual(json.loads(proc.stdout), [])

    def test_oop_multilevel_inheritance_matrix_fuzz(self) -> None:
        rng = random.Random(self.seed + 303)
        case_count = 24
        js_checks: list[dict[str, object]] = []

        for i in range(case_count):
            g_sec_val = 100 + i
            p_sec_val = 200 + i
            c_sec_val = 300 + i
            g_int_val = 10 + i
            p_int_val = 20 + i
            g_static_sec = 700 + i
            p_vis = rng.choice(["intimate", "exposed"])
            c_sec_vis = rng.choice(["locked", "exposed"])
            init_mode = rng.choice(["auto", "g_init", "p_init", "p_locked_init_skip_to_g", "p_locked_init_auto"])

            g_init_block = ""
            p_init_block = ""
            ctor_call = "C()"
            expect_g_sec = g_sec_val
            expect_p_sec = p_sec_val
            expect_c_sec = c_sec_val

            if init_mode == "auto":
                # 1b spec: duplicate isolated `locked touch sec` allows zero-arg C() only (defaults preserved)
                ctor_call = "C()"
                expect_g_sec = g_sec_val
                expect_p_sec = p_sec_val
                expect_c_sec = c_sec_val
            elif init_mode == "g_init":
                g_init_block = f"    exposed pose init(v) {{ self.sec = v }}\n"
                ctor_call = f"C({g_sec_val + 5})"
                expect_g_sec = g_sec_val + 5
            elif init_mode == "p_init":
                p_init_block = f"    exposed pose init(v) {{ self.sec = v }}\n"
                ctor_call = f"C({p_sec_val + 6})"
                expect_p_sec = p_sec_val + 6
            elif init_mode == "p_locked_init_skip_to_g":
                g_init_block = f"    exposed pose init(v) {{ self.sec = v }}\n"
                p_init_block = f"    locked pose init(v) {{ self.sec = 9999 }}\n"
                ctor_call = f"C({g_sec_val + 7})"
                expect_g_sec = g_sec_val + 7
            else:
                # p has locked init only, G has no init -> auto constructor rejects args on duplicate `sec`
                p_init_block = f"    locked pose init(v) {{ self.sec = 9999 }}\n"
                ctor_call = "C()"
                expect_g_sec = g_sec_val
                expect_p_sec = p_sec_val
                expect_c_sec = c_sec_val

            extra_auto_assertions = ""
            if init_mode in ("auto", "p_locked_init_auto"):
                extra_auto_assertions = (
                    "    beg { touch _bad = C(1); swear(soft) } punish (LustTypeError as _ae) {}\n"
                )

            code = (
                "contract K {\n"
                "    exposed pose chain()\n"
                "}\n"
                "dom role G {\n"
                f"    locked touch sec = {g_sec_val}\n"
                f"    intimate touch g_int = {g_int_val}\n"
                f"    freeuse locked chastity g_st_sec = {g_static_sec}\n"
                "    freeuse exposed pose get_g_st_sec() { climax G.g_st_sec }\n"
                + g_init_block
                + "    exposed pose get_g_sec() { climax self.sec }\n"
                '    exposed pose chain() { climax "G" }\n'
                "}\n"
                "dom role P sub G {\n"
                f"    locked touch sec = {p_sec_val}\n"
                f"    {p_vis} touch p_int = {p_int_val}\n"
                + p_init_block
                + "    exposed pose get_p_sec() { climax self.sec }\n"
                '    obey exposed pose chain() { climax master.chain() + "->P" }\n'
                "}\n"
                "role C sub P submits_to K {\n"
                f"    {c_sec_vis} touch sec = {c_sec_val}\n"
                "    exposed pose get_c_sec() { climax self.sec }\n"
                "    exposed pose read_ints() { climax [self.g_int, self.p_int] }\n"
                '    obey exposed pose chain() { climax master.chain() + "->C" }\n'
                "}\n"
                "foreplay {\n"
                f"    touch obj = {ctor_call}\n"
                f"    swear(obj.get_g_sec() == {expect_g_sec})\n"
                f"    swear(obj.get_p_sec() == {expect_p_sec})\n"
                f"    swear(obj.get_c_sec() == {expect_c_sec})\n"
                '    swear(obj.chain() == "G->P->C")\n'
                f"    swear(G.get_g_st_sec() == {g_static_sec})\n"
                "    touch ints = obj.read_ints()\n"
                "    swear(ints.depth() == 2)\n"
                + extra_auto_assertions
                + "    beg { touch _x = obj.g_int; swear(soft) } punish (BoundaryViolationError as _e) {}\n"
                "    beg { touch _y = G.g_st_sec; swear(soft) } punish (BoundaryViolationError as _e2) {}\n"
                "} aftercare\n"
            )

            interp = Interpreter()
            with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                interp.run_source(code, interactive=False)

            js_checks.append(
                {
                    "name": f"oop_matrix_{i}_{init_mode}_{p_vis}_{c_sec_vis}",
                    "code": code,
                    "pVis": p_vis,
                    "cSecVis": c_sec_vis,
                    "expectAmbiguous": init_mode in ("auto", "p_locked_init_auto"),
                }
            )

        if self.node is not None:
            js_driver = r"""
const fs = require("fs");
const { analyzeDocument, getRoleMembers } = require("./lustyx-vscode/analyzer.js");
const cases = JSON.parse(fs.readFileSync(0, "utf8"));
const issues = [];
for (const c of cases) {
  const doc = analyzeDocument(c.code);
  const errs = (doc.diagnostics || []).filter(d => d.severity === "error");
  if (c.expectAmbiguous) {
    if (errs.length !== 1 || errs[0].code !== "ambiguous-auto-ctor") {
      issues.push({ name: c.name, kind: "expected-ambiguous-auto-ctor", errs: errs.map(e => ({ code: e.code, msg: e.message })) });
      continue;
    }
  } else if (errs.length > 0) {
    issues.push({ name: c.name, kind: "false-positive", errs: errs.map(e => ({ code: e.code, msg: e.message })) });
    continue;
  }
  const extMembers = getRoleMembers(doc, "C", "external", null);
  const extFieldNames = new Set(extMembers.fields.map(f => f.name));
  if (extFieldNames.has("g_int")) issues.push({ name: c.name, kind: "ext-leaked-g_int" });
  if (c.pVis !== "exposed" && extFieldNames.has("p_int")) issues.push({ name: c.name, kind: "ext-leaked-p_int" });
  if (c.cSecVis !== "exposed" && extFieldNames.has("sec")) issues.push({ name: c.name, kind: "ext-leaked-sec" });

  const selfMembers = getRoleMembers(doc, "C", "self", "C");
  const selfFieldNames = new Set(selfMembers.fields.map(f => f.name));
  if (!selfFieldNames.has("g_int")) issues.push({ name: c.name, kind: "self-missing-g_int" });
  if (!selfFieldNames.has("p_int")) issues.push({ name: c.name, kind: "self-missing-p_int" });
  if (selfMembers.fields.some(f => f.visibility === "locked" && f.declaredIn !== "C")) {
    issues.push({ name: c.name, kind: "self-leaked-ancestor-locked" });
  }
}
process.stdout.write(JSON.stringify(issues));
"""
            proc = subprocess.run(
                [self.node, "-e", js_driver],
                input=json.dumps(js_checks),
                capture_output=True,
                text=True,
                encoding="utf-8",
                cwd=str(REPO_ROOT),
            )
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertEqual(json.loads(proc.stdout), [])

    def test_concurrency_multithread_stress(self) -> None:
        # 1) cuffs mutex protecting shared list state across 4 orgy workers (8 x 25 = 200)
        code_mutex = """
        touch lock = cuffs()
        touch box = [0]
        pose worker(steps) {
            caress _ in 0 edging steps {
                lock.tie_up(2.0)
                beg {
                    box[0] = box[0] + 1
                } soothe {
                    lock.untie()
                }
            }
            climax hard
        }
        touch pool = orgy(4)
        caress _ in 0 edging 8 {
            pool.dispatch(worker, 25)
        }
        touch results = pool.finish(5.0)
        swear(results.depth() == 8)
        swear(box[0] == 200)
        """
        interp = Interpreter()
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            interp.run_source(code_mutex, interactive=True)

        # 2) Mixed succeeding and failing partners: status transitions and exception propagation
        code_mixed = """
        touch ok1 = partner(() -> 10 + 1)
        touch ok2 = partner(() -> 10 + 2)
        touch ok3 = partner(() -> 10 + 3)
        touch ok4 = partner(() -> 10 + 4)
        touch bad1 = partner(() -> { spank "boom" })
        touch bad2 = partner(() -> { 1 + "oops" })
        swear(ok1.finish(5.0) == 11 and ok1.status == "satisfied" and ok1.is_satisfied() == hard)
        swear(ok2.finish(5.0) == 12 and ok2.is_satisfied() == hard)
        swear(ok3.finish(5.0) == 13 and ok3.is_satisfied() == hard)
        swear(ok4.finish(5.0) == 14 and ok4.is_satisfied() == hard)
        touch caught1 = soft
        beg { bad1.finish(5.0) } punish (SpankError as e) { caught1 = hard }
        swear(caught1 and bad1.status == "ruined" and bad1.is_ruined() == hard)
        touch caught2 = soft
        beg { bad2.finish(5.0) } punish (LustTypeError as e) { caught2 = hard }
        swear(caught2 and bad2.status == "ruined" and bad2.is_ruined() == hard)
        """
        interp2 = Interpreter()
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            interp2.run_source(code_mixed, interactive=True)

        # 3) @gag propagation into partner and orgy workers
        code_gag = """
        @gag
        pose quiet_parent() {
            touch p = partner(() -> {
                moan("MUTED_PARTNER")
                climax 1
            })
            touch pool = orgy(2)
            pool.dispatch(() -> {
                moan("MUTED_ORGY_1")
                climax 2
            })
            pool.dispatch(() -> {
                moan("MUTED_ORGY_2")
                climax 3
            })
            swear(p.finish(5.0) == 1)
            swear(pool.finish(5.0) == [2, 3])
        }
        foreplay {
            quiet_parent()
        } aftercare
        """
        out_gag = io.StringIO()
        interp3 = Interpreter()
        with contextlib.redirect_stdout(out_gag), contextlib.redirect_stderr(io.StringIO()):
            interp3.run_source(code_gag, interactive=False)
        self.assertEqual(out_gag.getvalue(), "")

        # 4) Self-deadlock and non-owner untie must raise TangledBondageError (never raw RuntimeError)
        with self.assertRaises(TangledBondageError):
            it = Interpreter()
            with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                it.run_source("touch c = cuffs()\nc.tie_up(0.05)\nc.tie_up(0.05)\n", interactive=True)

        with self.assertRaises(TangledBondageError):
            it = Interpreter()
            with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                it.run_source(
                    "touch c = cuffs()\n"
                    "touch p = partner(() -> {\n"
                    "    c.tie_up(1.0)\n"
                    "    refractory(120)\n"
                    "    c.untie()\n"
                    "})\n"
                    "refractory(30)\n"
                    "beg {\n"
                    "    c.untie()\n"
                    "} punish (TangledBondageError as e) {\n"
                    "    p.finish(5.0)\n"
                    "    spank\n"
                    "}\n"
                    "p.finish(5.0)\n",
                    interactive=True,
                )

    def test_js_fuzz_suite_passes(self) -> None:
        if self.node is None:
            self.skipTest("node not installed")
        proc = subprocess.run(
            [self.node, str(REPO_ROOT / "tests" / "test_js_fuzz.js")],
            capture_output=True,
            text=True,
            encoding="utf-8",
            cwd=str(REPO_ROOT),
        )
        self.assertEqual(
            proc.returncode,
            0,
            f"test_js_fuzz.js failed:\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}",
        )


if __name__ == "__main__":
    unittest.main()
