"""Comprehensive regression test suite for Lustyx v0.1.3."""

from __future__ import annotations

import contextlib
import io
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from lustyx import (  # noqa: E402
    BUILTIN_TYPE_NAMES,
    KEYWORDS,
    RESERVED_GLOBAL_TYPE_NAMES,
    RUNTIME_ERROR_TYPES,
    BlindfoldedError,
    BoundaryViolationError,
    ChastityViolationError,
    CircularInviteError,
    CollarViolationError,
    ContractBreachError,
    DisobedienceError,
    DryCollectionError,
    DryPullOutError,
    HardLimitError,
    IgnoredSafewordError,
    Interpreter,
    LustExit,
    LustNameError,
    LustRuntimeError,
    LustSyntaxError,
    LustTypeError,
    ModuleInviteError,
    OverstimulatedError,
    PillowtalkError,
    PrematureClimaxError,
    RangeLimitError,
    SmutError,
    SpankError,
    SwearError,
    TabooKeyError,
    TangledBondageError,
    TooDeepError,
    __version__,
    check_syntax,
    is_repl_input_complete,
    run_repl,
)


def run_code(code: str, *, interactive: bool = True, **interp_kwargs) -> tuple[Interpreter, str, str]:
    """Run Lustyx source and return (interpreter, stdout, stderr)."""
    interp = Interpreter(**interp_kwargs)
    out_buf = io.StringIO()
    err_buf = io.StringIO()
    with contextlib.redirect_stdout(out_buf), contextlib.redirect_stderr(err_buf):
        interp.run_source(code, interactive=interactive)
    return interp, out_buf.getvalue(), err_buf.getvalue()


class TestMetadataAndSyntax(unittest.TestCase):
    def test_package_constants(self) -> None:
        self.assertEqual(__version__, "0.1.3")
        self.assertEqual(len(KEYWORDS), 46)
        for removed in ("all_the_way", "roleplay_as", "position", "one_night", "tease", "rough"):
            self.assertNotIn(removed, KEYWORDS)
        self.assertEqual(len(BUILTIN_TYPE_NAMES), 17)
        self.assertEqual(len(RUNTIME_ERROR_TYPES), 25)
        self.assertEqual(len(RESERVED_GLOBAL_TYPE_NAMES), 42)

    def test_removed_v2_deprecated_keywords(self) -> None:
        for bad_legacy in (
            "position f() {}",
            "foreplay { tease hard { moan(1) } } aftercare",
            "foreplay { probe hard { moan(1) } rough { moan(2) } } aftercare",
            "foreplay { fantasy 1 { rough { moan(1) } } } aftercare",
            "foreplay { touch a = (1 all_the_way 3) } aftercare",
            "foreplay { touch b = (all_the_way 3) } aftercare",
            'foreplay { touch c = ("42" roleplay_as Number) } aftercare',
            'foreplay { touch d = (one_night(x) -> x + 1) } aftercare',
            'foreplay { touch e = ("42" as Number) } aftercare',
            "foreplay { touch s = (10 as String) } aftercare",
        ):
            with self.assertRaises(LustSyntaxError, msg=bad_legacy):
                check_syntax(bad_legacy)

        _, out, _ = run_code(
            """
            touch tease = 1
            touch rough = 2
            touch position = 3
            touch one_night = 4
            touch all_the_way = 5
            touch roleplay_as = 6
            pose sum_legacy() {
                climax tease + rough + position + one_night + all_the_way + roleplay_as
            }
            moan(sum_legacy())
            """
        )
        self.assertEqual(out.strip(), "21")

    def test_comments_semicolons_and_multiline_chaining(self) -> None:
        code = """
        // single line comment
        /* multi
           line comment */
        touch arr = [3, 1, 2];
        touch out = arr
            .tame()
            .lace("-")
        moan(out)
        """
        _, out, err = run_code(code)
        self.assertEqual(out.strip(), "1-2-3")
        self.assertEqual(err, "")

    def test_unterminated_block_comment_and_unknown_char(self) -> None:
        with self.assertRaises(LustSyntaxError):
            check_syntax("/* unclosed comment")
        with self.assertRaises(LustSyntaxError):
            check_syntax("# python comment is invalid")

    def test_number_literals(self) -> None:
        code = """
        touch a = 1_000_000
        touch b = 0xff
        touch c = 0b1010_0101
        touch d = 0o755
        touch e = 1.5e-2
        moan(a, b, c, d, e)
        """
        _, out, _ = run_code(code)
        self.assertEqual(out.strip(), "1000000 255 165 493 0.015")

        for bad in ("1__0", "1_", "0x", "0b102", "1e_", "123abc"):
            with self.assertRaises(LustSyntaxError, msg=bad):
                check_syntax(f"touch x = {bad}")

    def test_string_raw_and_moan_string(self) -> None:
        code = r'''
        touch s1 = "a\nb\t\x41\u0042"
        touch s2 = r"C:\new\tab"
        touch s3 = R'raw\path'
        touch n = 7
        touch s4 = m"n={n}, calc={n * 2}, braces={{ok}}, inner={m'{n + 1}'}"
        moan(s1.holds("\x41B"), s2, s3, s4)
        '''
        _, out, _ = run_code(code)
        self.assertEqual(
            out.strip(),
            r"hard C:\new\tab raw\path n=7, calc=14, braces={ok}, inner=8",
        )

        with self.assertRaises(LustSyntaxError):
            check_syntax(r'touch s = "\u{1F600}"')
        with self.assertRaises(LustSyntaxError):
            check_syntax('touch s = m"empty {}"')
        with self.assertRaises(LustSyntaxError):
            check_syntax('touch s = m"stray } brace"')
        with self.assertRaises(LustSyntaxError):
            check_syntax('touch s = m"unclosed {1 + 2"')

    def test_line_break_rules(self) -> None:
        code = """
        pose f() {
            climax
            123
        }
        beg {
            f()
        } punish (PrematureClimaxError as e) {
            moan("premature:", e.kind)
        }
        pose g() {
            climax
        }
        moan("dry_return:", g())
        """
        _, out, _ = run_code(code)
        self.assertIn("premature: PrematureClimaxError", out)
        self.assertIn("dry_return: dry", out)

        code2 = """
        pose id(x) { climax x }
        touch r = id
        (42)
        moan(taste(r))
        """
        _, out2, _ = run_code(code2)
        self.assertEqual(out2.strip(), "Pose")

        with self.assertRaises(LustSyntaxError):
            check_syntax("foreplay { touch x = 1\nx\nharder } aftercare")

    def test_keyword_attr_exceptions_and_syntax_guards(self) -> None:
        code = """
        role Box {
            exposed touch hard = 10
            exposed pose tease() { climax self.hard + 1 }
        }
        touch b = Box()
        moan(b.hard, b.tease())
        """
        _, out, _ = run_code(code)
        self.assertEqual(out.strip(), "10 11")

        with self.assertRaises(LustSyntaxError):
            check_syntax("touch x = master")
        with self.assertRaises(LustSyntaxError):
            check_syntax("deeper")
        with self.assertRaises(LustSyntaxError):
            check_syntax("safeword")
        with self.assertRaises(LustSyntaxError):
            check_syntax("foreplay { thrust hard { pose f() { safeword } } } aftercare")
        with self.assertRaises(LustSyntaxError):
            check_syntax("climax 1")
        with self.assertRaises(LustSyntaxError):
            check_syntax("foreplay { beg { moan(1) } } aftercare")
        with self.assertRaises(LustSyntaxError):
            check_syntax("pose f() { beg { moan(1) } soothe { climax 1 } }")
        with self.assertRaises(LustSyntaxError):
            check_syntax("foreplay { thrust hard { beg { moan(1) } soothe { safeword } } } aftercare")
        check_syntax("foreplay { beg { moan(1) } soothe { thrust hard { safeword } } } aftercare")


class TestVariablesOperatorsAndTypes(unittest.TestCase):
    def test_touch_chastity_and_reserved_global_names(self) -> None:
        interp, out, _ = run_code("""
        touch uninit
        touch x = 1
        chastity C = 10
        x = 2
        moan(uninit, x, C)
        """)
        self.assertEqual(out.strip(), "dry 2 10")
        self.assertEqual(interp.global_env.get("C"), 10)

        with self.assertRaises(LustSyntaxError):
            check_syntax("chastity NO_INIT")
        with self.assertRaises(ChastityViolationError):
            run_code("chastity C = 1\nC = 2")
        with self.assertRaises(ChastityViolationError):
            run_code("chastity C = 1\ntouch C = 2")
        with self.assertRaises(ChastityViolationError):
            run_code("touch moan = 123")

        for name in ("Number", "Harem", "Scar", "HardLimitError", "Dry"):
            with self.assertRaises(ChastityViolationError, msg=name):
                run_code(f"pose f() {{ touch {name} = 1 }}\nf()")

    def test_falsy_and_equality(self) -> None:
        code = """
        touch falsies = [dry, soft, 0, 0.0, "", [], {}, harem()]
        caress v in falsies {
            swear(not v, m"expected falsy: {v}")
        }
        swear(hard != 1 and soft != 0)
        swear([1, hard] == [1, hard] and [1, hard] != [1, 1])
        swear({"a": 1, hard: 2} == {hard: 2, "a": 1})
        swear(harem([1, 2]) == harem([2, 1]))
        touch a = []
        touch b = []
        a.slidein(a)
        b.slidein(b)
        swear(a == b)
        """
        run_code(code)

    def test_arithmetic_bitwise_boolean_restrictions_and_precedence(self) -> None:
        code = """
        swear(-2 ** 2 == -4)
        swear(2 ** 3 ** 2 == 512)
        swear(7 ~/ 2 == 3 and -7 ~/ 2 == -4)
        swear((0b1100 & 0b1010) == 0b1000)
        swear((0b1100 | 0b1010) == 0b1110)
        swear((0b1100 ^ 0b1010) == 0b0110)
        swear((~0) == -1)
        swear((1 << 4) == 16 and (16 >> 2) == 4)
        swear((hard ? 1 : soft ? 2 : 3) == 1)
        swear((soft ? 1 : hard ? 2 : 3) == 2)
        touch side = 0
        pose touch_side() { side harder; climax hard }
        swear((soft and touch_side()) == soft and side == 0)
        swear((123 or touch_side()) == 123 and side == 0)
        swear(("hi" and 99) == 99)
        """
        run_code(code)

        for expr in ("hard + 1", "hard < 2", "soft * 3", "hard & 1", "-hard", "~hard"):
            with self.assertRaises(LustTypeError, msg=expr):
                run_code(f"touch x = {expr}")

        with self.assertRaises(LustTypeError):
            run_code('touch x = "score: " + 10')
        with self.assertRaises(LustTypeError):
            run_code('touch x = {"a": 1} + {"b": 2}')

        with self.assertRaises(LustRuntimeError):
            run_code("touch x = 1 << 200000")
        with self.assertRaises(LustRuntimeError):
            run_code("touch x = 2 ** 200000")
        with self.assertRaises(LustRuntimeError):
            run_code("touch x = 1 / 0")

    def test_in_fits_roleplay_and_compound_mutations(self) -> None:
        code = """
        swear(2 in [1, 2, 3] and 4 not in [1, 2, 3])
        swear("a" in {"a": 1} and [1] not in {"a": 1})
        swear(hard in harem([hard]) and 1 not in harem([hard]))
        swear("vel" in "velvet")

        swear(10 fits Number and "x" fits String and dry fits Dry and hard fits Bool)
        swear([1] fits List and {} fits Dict and harem() fits Harem)
        swear(Number("42") == 42)
        swear(String(3.5) == "3.5")
        swear(Bool(0) == soft)
        swear(List("ab") == ["a", "b"])
        swear(Harem({"k": 1}) == harem(["k"]))

        touch x = 10
        x += 5; x -= 3; x *= 2; x ~/= 4; x %= 5; x **= 3
        x |= 0b100; x &= 0b111; x ^= 0b001; x <<= 1; x >>= 1
        x harder
        x gentler
        swear(x fits Number)

        touch arr = [10]
        arr[0] harder
        swear(arr[0] == 11)
        """
        run_code(code)

        with self.assertRaises(LustTypeError):
            run_code("touch x = dry fits dry")
        with self.assertRaises(LustTypeError):
            run_code('touch x = Number("nope")')
        run_code('swear(Number("1_000") == 1000)')
        with self.assertRaises(LustRuntimeError):
            run_code('touch x = Number("9".pant(5000))')
        with self.assertRaises(LustRuntimeError):
            run_code('touch x = Number("9_".pant(4500) + "9")')


class TestControlFlowFunctionsAndDecorators(unittest.TestCase):
    def test_foreplay_aftercare_warning_and_scope(self) -> None:
        interp, _, err = run_code("foreplay { touch a = 1 } aftercare", interactive=False)
        self.assertEqual(interp.global_env.get("a"), 1)
        self.assertEqual(err, "")

        _, _, err2 = run_code("foreplay { touch a = 1 }", interactive=False)
        self.assertIn("[WARNING] NoAftercareWarning", err2)

    def test_foreplay_entry_point_rules_and_climax_exit(self) -> None:
        # 1. Missing foreplay in program mode raises LustRuntimeError before executing top-level decls
        interp_no_main = Interpreter()
        with self.assertRaises(LustRuntimeError):
            interp_no_main.run_source("chastity SHOULD_NOT_RUN = 1 / 0\n", interactive=False)

        with tempfile.TemporaryDirectory() as tmp:
            no_main = Path(tmp) / "lib_only.lx"
            no_main.write_text("touch x = 1\npose f() { climax x }\n", encoding="utf-8")
            with self.assertRaises(LustRuntimeError):
                Interpreter().run_file(no_main)

        # 2. Top-level executable statements outside foreplay are rejected by check_syntax
        for bad_top in (
            "moan(1)",
            "touch x = 1\nx = 2",
            "touch x = 1\nx += 2",
            "touch x = 1\nx harder",
            "probe hard { moan(1) }",
            "fantasy 1 { scene 1 { moan(1) } }",
            "thrust soft { moan(1) }",
            "caress i in 1 till 3 { moan(i) }",
            "beg { touch a = 1 } punish (e) { moan(e) }",
            'spank "err"',
        ):
            with self.assertRaises(LustSyntaxError, msg=bad_top):
                check_syntax(bad_top)

        # 3. Nested foreplay, duplicate foreplay, and locked inside foreplay are rejected
        for bad_fp in (
            "foreplay { foreplay { moan(1) } aftercare } aftercare",
            "pose f() { foreplay { moan(1) } aftercare }",
            "foreplay { probe hard { foreplay { moan(1) } aftercare } } aftercare",
            "foreplay { moan(1) } aftercare\nforeplay { moan(2) } aftercare",
            "foreplay { locked touch secret = 1 } aftercare",
        ):
            with self.assertRaises(LustSyntaxError, msg=bad_fp):
                check_syntax(bad_fp)

        # 4. Top-level declarations written after foreplay are visible inside foreplay
        _, out_decl, err_decl = run_code(
            """
            foreplay {
                moan(GREET, helper(21))
            } aftercare

            chastity GREET = "hi"
            pose helper(n) { climax n * 2 }
            """,
            interactive=False,
        )
        self.assertEqual(out_decl.strip(), "hi 42")
        self.assertEqual(err_decl, "")

        # 5. climax inside foreplay: bare climax / climax 0 return 0 normally; 1..255 raise LustExit
        _, out_c0, err_c0 = run_code(
            """
            pose inner() { climax "ok" }
            foreplay {
                moan(inner())
                probe hard { climax }
                moan("unreachable")
            } aftercare
            """,
            interactive=False,
        )
        self.assertEqual(out_c0.strip(), "ok")
        self.assertEqual(err_c0, "")

        _, out_c_zero, err_c_zero = run_code(
            "foreplay { moan(123)\nclimax 0 } aftercare",
            interactive=False,
        )
        self.assertEqual(out_c_zero.strip(), "123")
        self.assertEqual(err_c_zero, "")

        interp_exit = Interpreter()
        out_buf = io.StringIO()
        err_buf = io.StringIO()
        with contextlib.redirect_stdout(out_buf), contextlib.redirect_stderr(err_buf):
            with self.assertRaises(LustExit) as ctx_exit:
                interp_exit.run_source(
                    """
                    foreplay {
                        beg {
                            climax 7
                        } soothe {
                            moan("cleanup")
                        }
                    }
                    """,
                    interactive=False,
                )
        self.assertEqual(ctx_exit.exception.code, 7)
        self.assertEqual(out_buf.getvalue().strip(), "cleanup")
        self.assertIn("[WARNING] NoAftercareWarning", err_buf.getvalue())

        # 6. Invalid foreplay climax codes, premature climax, and soothe escape
        with self.assertRaises(PrematureClimaxError):
            run_code("foreplay { climax 0\nmoan(1) } aftercare", interactive=False)
        for bad_code in ('"bad"', "hard", "-1", "256", "1.5", "dry"):
            with self.assertRaises(LustTypeError, msg=bad_code):
                run_code(f"foreplay {{ climax {bad_code} }} aftercare", interactive=False)
        with self.assertRaises(LustTypeError):
            run_code("pose f() {}\nforeplay { climax f() } aftercare", interactive=False)
        with self.assertRaises(LustSyntaxError):
            check_syntax("foreplay { beg { moan(1) } soothe { climax 0 } } aftercare")

    def test_tease_fantasy_thrust_caress_and_ranges(self) -> None:
        code = """
        touch res = []
        caress n in 1 till 4 {
            fantasy n {
                scene 1, 2 { res.slidein("low") }
                scene 3 { res.slidein("mid") }
                deny { res.slidein("high") }
            }
        }
        swear(res == ["low", "low", "mid", "high"])

        touch res2 = []
        caress n in 1 till 4 {
            fantasy n {
                scene 1, 2 { res2.slidein("low") }
                scene 3 { res2.slidein("mid") }
                deny { res2.slidein("high") }
            }
        }
        swear(res2 == ["low", "low", "mid", "high"])

        touch grade = ""
        touch score = 75
        probe score >= 90 {
            grade = "S"
        } deny probe score >= 70 {
            grade = "A"
        } deny {
            grade = "B"
        }
        swear(grade == "A")

        touch count = 0
        caress x in 0 edging 50 {
            probe x % 2 == 0 { deeper }
            count harder
            probe count == 5 { safeword }
        }
        swear(count == 5)

        touch pairs = []
        caress k, v in {"a": 1, "b": 2} {
            pairs.slidein(m"{k}={v}")
        }
        swear(pairs == ["a=1", "b=2"])
        swear((0 edging 5 pace 2) == [0, 2, 4])
        swear((1 till 5) == [1, 2, 3, 4, 5])
        swear((5 till 1 pace -2) == [5, 3, 1])
        swear((edging 5) == [0, 1, 2, 3, 4])
        swear((edging 0) == [])
        swear((edging 6 pace 2) == [0, 2, 4])
        swear((edging -4 pace -1) == [0, -1, -2, -3])
        swear((till 4) == [0, 1, 2, 3, 4])
        swear((till 0) == [0])
        swear((till 6 pace 2) == [0, 2, 4, 6])
        swear(3 in edging 5)
        swear(5 not in edging 5)
        swear(5 in till 5)

        touch lazy_sum = 0
        caress i in edging 50 {
            lazy_sum += i
            probe i == 4 { safeword }
        }
        swear(lazy_sum == 10)

        touch till_acc = []
        caress i in till 3 {
            till_acc.slidein(i)
        }
        swear(till_acc == [0, 1, 2, 3])
        """
        run_code(code, max_range=10)

        with self.assertRaises(IgnoredSafewordError):
            run_code("thrust hard { touch x = 1 }", max_thrust=20)
        with self.assertRaises(RangeLimitError):
            run_code("touch a = 0 edging 100", max_range=10)
        with self.assertRaises(RangeLimitError):
            run_code("touch a = edging 100", max_range=10)
        with self.assertRaises(RangeLimitError):
            run_code("touch a = till 100", max_range=10)
        with self.assertRaises(LustSyntaxError):
            run_code("touch till = 1")
        # E2: caress duplicate loop variable & empty-iterable reserved type name validation
        with self.assertRaises(LustSyntaxError):
            check_syntax("foreplay { caress x, x in [10, 20] { moan(x) } } aftercare")
        with self.assertRaises(ChastityViolationError):
            run_code("caress Number in [] { moan(Number) }")
        with self.assertRaises(ChastityViolationError):
            run_code("caress x, Number in [] { moan(x) }")
        with self.assertRaises(LustSyntaxError):
            run_code("touch a = edging")
        with self.assertRaises(LustSyntaxError):
            run_code("touch a = till")
        for bad_chain in (
            "foreplay { moan(edging 3 edging 5) } aftercare",
            "foreplay { moan(0 edging 3 edging 5) } aftercare",
        ):
            with self.assertRaises(LustSyntaxError, msg=bad_chain):
                check_syntax(bad_chain)

    def test_position_one_night_defaults_kwargs_and_recursion(self) -> None:
        code = """
        pose push_fresh(v, bucket = []) {
            bucket.slidein(v)
            climax bucket
        }
        swear(push_fresh(1) == [1] and push_fresh(2) == [2])

        pose calc(a, b = 10, c = 2) {
            climax (a + b) * c
        }
        swear(calc(5) == 30)
        swear(calc(5, c=3) == 45)
        swear(calc(c=4, a=1, b=2) == 12)

        touch f1 = (x = 3) -> x * 2
        touch f2 = (x) -> { touch y = x + 1; climax y * 2 }
        touch f3 = (k, v) -> {"k": k, "v": v}
        swear(f1() == 6 and f2(4) == 10 and f3("a", 1) == {"k": "a", "v": 1})

        // New ergonomic syntax: pose, as cast, arrow lambdas
        pose add_pose(a, b = 5) {
            climax a + b
        }
        swear(add_pose(3) == 8 and taste(add_pose) == "Pose" and (add_pose fits Pose))

        @gag
        pose quiet_pose() {
            moan("should not print")
            climax "ok"
        }
        swear(quiet_pose() == "ok")

        contract Spec {
            exposed pose greet(who)
        }
        dom role BaseP {
            exposed touch prefix = "Hi"
            exposed pose greet(who) {
                climax m"{self.prefix}, {who}"
            }
        }
        role SubP sub BaseP binds Spec {
            freeuse exposed pose tag() { climax "SubP" }
            obey exposed pose greet(who) {
                climax master.greet(who) + "!"
            }
            exposed pose voice() { climax "SubPInst" }
        }
        touch sp = SubP()
        swear(SubP.tag() == "SubP" and sp.greet("Aria") == "Hi, Aria!" and String(sp) == "SubPInst")

        // Arrow lambdas: bare single-param, 0-param, defaults, block, dict, curried, IIFE, chaining
        touch a0 = () -> 42
        touch a1 = x -> x * 2
        touch a2 = (x = 3) -> x * 2
        touch a3 = (x) -> { touch y = x + 1; climax y * 2 }
        touch a4 = (k, v) -> {"k": k, "v": v}
        touch curried = x -> y -> x + y
        swear(a0() == 42 and a1(5) == 10 and a2() == 6 and a3(4) == 10)
        swear(a4("k", 9) == {"k": "k", "v": 9} and curried(3)(4) == 7)
        swear(((x) -> x + 1)(9) == 10 and (x -> x * 3)(4) == 12)
        swear((x -> { climax x + 1 })(5) == 6 and ((x) -> { climax x + 1 })(5) == 6)
        touch empty_blk = () -> {}
        touch empty_dict_fn = () -> ({})
        swear(empty_blk() fits Dry and taste(empty_blk()) == "Dry")
        swear(empty_dict_fn() == {} and taste(empty_dict_fn()) == "Dict")
        swear([1, 2, 3, 4].dressup(x -> x * 2).seduce(x -> x > 4) == [6, 8])
        swear([1, 2, 3].melt((acc, x) -> acc + x, 0) == 6)

        pose apply_cb(val, cb = x -> x + 1) {
            climax cb(val)
        }
        swear(apply_cb(10) == 11 and apply_cb(10, cb = x -> x * 3) == 30)

        // Callable Type constructors
        swear(Number("42") == 42 and (Number("42") + 8) == 50)
        swear("점수: " + String(10) == "점수: 10")
        swear(Bool(Number("1")) == hard)
        swear(List("ab") == ["a", "b"])
        swear(Harem([1, 1, 2]).lineup() == [1, 2])
        swear(Number("2") ** 3 == 8 and 2 ** Number("3") == 8 and -Number("5") == -5)
        swear(String(-5) == "-5" and Bool(0) == soft and Bool(1) == hard)
        swear(List("ab") == ["a", "b"] and Harem([1, 1, 2]) == harem([1, 2]))
        swear(Number() == 0 and String() == "" and Bool() == soft and List() == [] and Harem() == harem())
        swear(["1", "2", "3"].dressup(Number) == [1, 2, 3])
        swear([0, 1, "", "ok"].seduce(Bool) == [1, "ok"])
        swear(["10", "2", "1"].tame(Number) == ["1", "2", "10"])
        swear(partner(Number, "42").finish() == 42)
        beg {
            touch _bad = Number("x")
        } punish (LustTypeError as cast_err) {
            swear(cast_err fits LustTypeError)
        }
        """
        run_code(code)

        for bad_lambda in (
            "foreplay { moan(x -> { climax x + 1 }(5)) } aftercare",
            "foreplay { moan(x -> { climax x + 1 } as String) } aftercare",
        ):
            with self.assertRaises(LustSyntaxError, msg=bad_lambda):
                check_syntax(bad_lambda)
        for bad_type_call in (
            "Dry()",
            "Dict()",
            "Pose()",
            'Number("1", "2")',
            'Number(x="1")',
            '["1"].dressup(Dry)',
        ):
            with self.assertRaises(LustTypeError, msg=bad_type_call):
                run_code(bad_type_call)

        with self.assertRaises(LustSyntaxError):
            run_code("touch pose = 1")
        with self.assertRaises(LustSyntaxError):
            run_code('touch x = 1 as UnknownType')
        with self.assertRaises(OverstimulatedError):
            run_code("pose inf(n) { climax inf(n + 1) }\ninf(0)", max_depth=15)
        deep_code = """
        pose rec(n) {
            probe (n <= 0) {
                climax 0
            } deny {
                climax 1 + rec(n - 1)
            }
        }
        pose trec(n) {
            climax n <= 0 ? 0 : 1 + trec(n - 1)
        }
        moan(rec(499))
        moan(trec(499))
        """
        _, deep_out, _ = run_code(deep_code, max_depth=500)
        self.assertEqual(deep_out.strip().splitlines(), ["499", "499"])
        with self.assertRaises(OverstimulatedError) as ctx:
            run_code(
                "pose rec(n) { probe (n <= 0) { climax 0 } deny { climax 1 + rec(n - 1) } }\nrec(501)",
                max_depth=500,
            )
        self.assertIn("한도(500회)", ctx.exception.raw_message)
        with self.assertRaises(PrematureClimaxError):
            run_code("pose bad() { climax 1; moan(2) }\nbad()")

    def test_gag_and_blindfold_decorators(self) -> None:
        code = """
        @gag
        pose muted() {
            moan("hidden")
            whisper("still_whisper")
            whimper("still_whimper")
            touch p = partner(() -> { moan("hidden_in_partner"); climax 7 })
            climax p.finish()
        }

        @blindfold
        pose veiled() {
            spank "top secret cause"
        }

        touch v = muted()
        moan("visible:", v)

        beg {
            veiled()
        } punish (BlindfoldedError as err) {
            swear(err fits BlindfoldedError)
            swear(err.line fits Dry and err.file fits Dry and err.trace.depth() == 0)
            moan("caught_blindfold")
        }
        """
        _, out, err = run_code(code)
        self.assertNotIn("hidden", out)
        self.assertIn("[whisper] still_whisper", out)
        self.assertIn("visible: 7", out)
        self.assertIn("caught_blindfold", out)
        self.assertIn("[whimper] still_whimper", err)


class TestExceptionsAndScar(unittest.TestCase):
    def test_beg_punish_hierarchy_scar_and_spank(self) -> None:
        code = """
        touch log = []
        pose inner() {
            touch e = []
            e.pullout()
        }
        pose outer() {
            inner()
        }

        beg {
            outer()
        } punish (DryCollectionError as scar) {
            swear(scar fits DryPullOutError and scar fits DryCollectionError)
            swear(scar.kind == "DryPullOutError")
            swear(scar.holds("pullout"))
            swear("pullout" in scar and "nonexistent" not in scar)
            swear(("prefix:" + scar).leadswith("prefix:DryPullOutError"))
            swear(scar.trace.depth() >= 2)
            swear(scar.traceback.holds("inner"))
            log.slidein("caught")

            beg {
                spank
            } punish (DryPullOutError as again) {
                swear(again.kind == "DryPullOutError")
                log.slidein("rethrown")
            }

            beg {
                spank scar
            } punish (DryPullOutError as via_scar) {
                log.slidein("via_scar")
            }
        } soothe {
            log.slidein("soothe")
        }
        swear(log == ["caught", "rethrown", "via_scar", "soothe"])
        """
        run_code(code)

        with self.assertRaises(LustRuntimeError):
            run_code("spank")
        with self.assertRaises(SpankError):
            run_code('spank "boom"')
        with self.assertRaises(LustTypeError):
            run_code('beg { spank "boom" } punish (scar) { touch x = 123 in scar }')


class TestCollectionsStringsCollarAndAntiLeak(unittest.TestCase):
    def test_python_method_leak_blocked(self) -> None:
        blocked = [
            "[1, 2].append(3)",
            "[1, 2].pop()",
            "[1, 2].sort()",
            "[1, 2].clear()",
            '{"a": 1}.keys()',
            '{"a": 1}.get("a")',
            '"abc".upper()',
            '"abc".split()',
            '"abc".strip()',
            "harem([1]).add(2)",
            "len([1, 2])",
        ]
        for expr in blocked:
            with self.assertRaises((LustRuntimeError, LustNameError), msg=expr):
                run_code(expr)

    def test_list_21_methods(self) -> None:
        code = """
        touch a = [3, 1, 2]
        swear(a.slidein(4, 5) == 5)
        swear(a.slipin(0, 9) == 6 and a[0] == 9)
        swear(a.pullout() == 5)
        swear(a.pullout(0) == 9)
        swear(a.banish(2) == 2)
        swear(a.tame() == [1, 3, 4])
        swear(a.tame(x -> -x) == [4, 3, 1])
        swear(a.tame(dry, hard) == [4, 3, 1])
        swear(a.flip() == [1, 3, 4])
        swear(a.dressup(x -> x * 10) == [10, 30, 40])
        swear(a.seduce(x -> x > 1) == [3, 4])
        swear(a.melt((acc, x) -> acc + x, 0) == 8)
        touch seen = 0
        a.stroke(x -> { seen += x })
        swear(seen == 8)
        swear(a.holds(3) and not a.holds(99))
        swear(a.spot(3) == 1 and a.spot(99) == -1)
        swear(a.lace(":") == "1:3:4")
        swear(a.peel(1, 3) == [3, 4])
        swear(a.holdback() == [1, 3] and a.holdback(10) == [] and [].holdback() == [])
        swear(a.depth() == 3)
        touch cp = a.collar("k").mirror()
        swear(a.iscollared() and not cp.iscollared())
        a.uncollar("k")
        swear(a.cleanse() == [])
        """
        run_code(code)

        with self.assertRaises(DryPullOutError):
            run_code("[].pullout()")
        with self.assertRaises(TooDeepError):
            run_code("[1].pullout(5)")
        with self.assertRaises(TooDeepError):
            run_code("touch x = [1][5]")

    def test_dict_15_methods(self) -> None:
        code = """
        touch d = {"a": 1, "b": 2, hard: "yes", 1: "num"}
        swear(d.depth() == 4)
        swear(d[hard] == "yes" and d[1] == "num")
        swear(d.holds("a") and not d.holds("z"))
        swear(d.peek("z", 99) == 99 and d.peek("a") == 1)
        swear(d.kinks() == ["a", "b", hard, 1])
        swear(d.desires() == [1, 2, "yes", "num"])
        swear(d.pairs().depth() == 4)
        touch m = d.entangle({"b": 20, "c": 3})
        swear(d["b"] == 2 and m["b"] == 20 and m["c"] == 3)
        d.absorb({"c": 30})
        swear(d["c"] == 30)
        swear(d.seduce((k, v) -> k == "a" or k == "c") == {"a": 1, "c": 30})
        swear(d.unfasten("c") == 30 and not d.holds("c"))
        touch cp = d.collar("k").mirror()
        swear(d.iscollared() and not cp.iscollared())
        d.uncollar("k")
        swear(d.cleanse().depth() == 0)
        """
        run_code(code)

        with self.assertRaises(HardLimitError):
            run_code('touch x = {"a": 1}["missing"]')
        with self.assertRaises(HardLimitError):
            run_code('{"a": 1}.unfasten("missing")')
        with self.assertRaises(TabooKeyError):
            run_code("touch d = {[1, 2]: 3}")

    def test_harem_20_methods(self) -> None:
        code = """
        touch h = harem([1, 2, 2, hard])
        swear(h.depth() == 3 and h.lineup() == [1, 2, hard])
        h.claim(3, 4)
        swear(h.holds(4) and h.depth() == 5)
        h.banish(4)
        swear(not h.holds(4))
        swear(h.release(3) == hard and h.release(999) == soft)
        swear(h.seduce(x -> x fits Number).lineup() == [1, 2])
        swear(h.dressup(x -> String(x)).lineup() == ["1", "2", "hard"])
        touch cnt = 0
        h.stroke(x -> { cnt harder })
        swear(cnt == 3)

        touch a = harem([1, 2, 3])
        touch b = harem([2, 3, 4])
        swear(a.entangle(b).lineup() == [1, 2, 3, 4])
        swear(a.overlap(b).lineup() == [2, 3])
        swear(a.exclude(b).lineup() == [1])
        swear(a.clash(b).lineup() == [1, 4])
        swear(harem([1, 2]).submits(a) and a.dominates(harem([1, 2])))

        touch cp = a.collar("k").mirror()
        swear(a.iscollared() and not cp.iscollared())
        a.uncollar("k")
        swear(a.cleanse().depth() == 0)
        """
        run_code(code)

        with self.assertRaises(HardLimitError):
            run_code("harem([1]).banish(9)")
        with self.assertRaises(TabooKeyError):
            run_code("harem([[1]])")

    def test_string_12_methods(self) -> None:
        code = """
        touch s = "  Hello World  "
        swear(s.undress() == "Hello World")
        swear("xxabxx".undress("x") == "ab")
        swear("AbC".scream() == "ABC" and "AbC".purr() == "abc")
        swear("a,b,c".tear(",") == ["a", "b", "c"])
        swear("  a  b ".tear() == ["a", "b"])
        swear("foo bar".swap("bar", "baz") == "foo baz")
        swear("velvet".holds("lve") and not "velvet".holds("xyz"))
        swear("velvet".leadswith("vel") and "velvet".trailswith("vet"))
        swear("velvet".peel(1, 4) == "elv")
        swear("ab cd".muffle("#") == "## ##")
        swear("ha".pant(3) == "hahaha" and "ha".pant(0) == "")
        swear("velvet".depth() == 6)
        """
        run_code(code)

        with self.assertRaises(LustRuntimeError):
            run_code('"a".tear("")')
        with self.assertRaises(LustRuntimeError):
            run_code('"a".pant(20000000)')

    def test_collar_key_and_permanent_lock(self) -> None:
        with self.assertRaises(CollarViolationError):
            run_code("touch x = [1].collar(hard)\nx.uncollar(1)")
        with self.assertRaises(CollarViolationError):
            run_code("touch x = [1].collar()\nx.uncollar(dry)")
        with self.assertRaises(CollarViolationError):
            run_code("touch x = [1].collar()\nx[0] = 2")
        # E1: NaN collar key must be rejected with TabooKeyError, leaving collection unlocked
        for setup in ("touch x = [1]", 'touch x = {"a": 1}', "touch x = harem([1])"):
            run_code(
                f"""
                {setup}
                touch n = Number("nan")
                touch caught = soft
                beg {{
                    x.collar(n)
                }} punish (TabooKeyError as e) {{
                    caught = hard
                }}
                swear(caught and not x.iscollared())
                """
            )


class TestOOP(unittest.TestCase):
    def test_dom_role_auto_ctor_visibility_locked_isolation_and_moan_as(self) -> None:
        code = """
        dom role Base {
            exposed touch name
            intimate touch secret_note = "family"
            locked touch base_pin = 111
            chastity kind = "base"

            exposed pose get_base_pin() { climax self.base_pin }
        }

        role Child sub Base {
            exposed touch level = 1
            locked touch child_pin = 999

            exposed pose info() {
                climax m"{self.name}:{self.level}:{self.secret_note}:{self.child_pin}:{self.get_base_pin()}"
            }

            exposed pose voice() {
                climax m"Child({self.name})"
            }
        }

        touch c = Child("Aria", level=5)
        swear(c.info() == "Aria:5:family:999:111")
        swear(String(c) == "Child(Aria)")
        swear(m"{c}" == "Child(Aria)")
        swear(c fits Child and c fits Base and taste(c) == "Child")
        """
        run_code(code)

        with self.assertRaises(LustTypeError):
            run_code("role Plain {}\nrole Sub sub Plain {}")
        with self.assertRaises(BoundaryViolationError):
            run_code("role R { locked touch s = 1 }\nmoan(R().s)")
        with self.assertRaises(BoundaryViolationError):
            run_code("dom role R { intimate touch s = 1 }\nmoan(R().s)")
        with self.assertRaises(LustRuntimeError):
            run_code("role R { exposed touch a = 1 }\ntouch r = R()\nr.b = 2")
        with self.assertRaises(ChastityViolationError):
            run_code("role R { chastity c = 1 }\nR(c=2)")
        with self.assertRaises(ChastityViolationError):
            run_code("role R { locked chastity c = 1 }\nR(c=2)")

    def test_auto_ctor_accepts_intimate_and_locked_touch_fields(self) -> None:
        code = """
        role SecretBox {
            exposed touch label = "box"
            intimate touch note = "init-note"
            locked touch code = 0

            exposed pose dump() {
                climax m"{self.label}|{self.note}|{self.code}"
            }
        }

        touch b1 = SecretBox("alpha", "hidden-pos", 77)
        touch b2 = SecretBox(code=99, note="hidden-kw", label="beta")
        swear(b1.dump() == "alpha|hidden-pos|77")
        swear(b2.dump() == "beta|hidden-kw|99")

        // Distinct locked touch names across inheritance are both auto-constructor parameters
        dom role DistinctParent {
            intimate touch secret_note = "p"
            locked touch parent_pin = 11
            exposed pose parent_dump() {
                climax m"{self.secret_note}:{self.parent_pin}"
            }
        }

        role DistinctChild sub DistinctParent {
            exposed touch name = "c"
            locked touch child_pin = 22
            exposed pose full_dump() {
                climax m"{self.name}|{self.parent_dump()}|{self.child_pin}"
            }
        }

        touch ch = DistinctChild("sub-note", 33, "Aria", 44)
        swear(ch.full_dump() == "Aria|sub-note:33|44")

        // Duplicate locked touch names: zero-arg construction uses defaults cleanly
        dom role DupParent {
            locked touch pin = 11
            exposed pose p_pin() { climax self.pin }
        }
        role DupChild sub DupParent {
            locked touch pin = 22
            exposed pose c_pin() { climax self.pin }
        }
        touch dup_zero = DupChild()
        swear(dup_zero.p_pin() == 11 and dup_zero.c_pin() == 22)

        // Child locked chastity must NOT remove Parent exposed touch auto-constructor slot
        dom role OpenParent {
            exposed touch x = 1
        }
        role LockedConstChild sub OpenParent {
            locked chastity x = 99
            exposed pose internal_x() { climax self.x }
        }
        touch lc1 = LockedConstChild(10)
        touch lc2 = LockedConstChild(x=20)
        swear(lc1.x == 10 and lc1.internal_x() == 99)
        swear(lc2.x == 20 and lc2.internal_x() == 99)
        """
        run_code(code)

        # Duplicate isolated locked mutable field names reject any auto-constructor arguments
        for bad_call in ("DupChild(1)", "DupChild(pin=1)"):
            with self.assertRaises(LustTypeError, msg=bad_call):
                run_code(
                    "dom role DupParent { locked touch pin = 11 }\n"
                    "role DupChild sub DupParent { locked touch pin = 22 }\n"
                    f"touch _d = {bad_call}\n"
                )
        for bad_call in ("MixChild(10)", "MixChild(x=10)"):
            with self.assertRaises(LustTypeError, msg=bad_call):
                run_code(
                    "dom role MixParent { exposed touch x = 1 }\n"
                    "role MixChild sub MixParent { locked touch x = 2 }\n"
                    f"touch _m = {bad_call}\n"
                )

        # Post-construction external access control still applies
        with self.assertRaises(BoundaryViolationError):
            run_code("role SecretBox { intimate touch note = 'a' }\nmoan(SecretBox('b').note)")
        with self.assertRaises(BoundaryViolationError):
            run_code("role SecretBox { locked touch code = 1 }\nmoan(SecretBox(2).code)")

    def test_freeuse_obey_master_and_contracts(self) -> None:
        code = """
        contract Greeter {
            exposed pose greet(who)
        }

        dom role Base {
            freeuse touch count = 0
            freeuse exposed pose bump() {
                Base.count harder
                climax Base.count
            }
            exposed pose greet(who) {
                climax m"hi {who}"
            }
        }

        role Sub sub Base binds Greeter {
            obey exposed pose greet(who, punct = "!") {
                climax master.greet(who) + punct
            }
        }

        touch s = Sub()
        swear(Base.bump() == 1 and s.bump() == 2 and Sub.count == 2)
        swear(s.greet("Luna") == "hi Luna!" and s fits Greeter)
        """
        run_code(code)

        with self.assertRaises(DisobedienceError):
            run_code("role R { obey exposed pose nope() {} }")
        with self.assertRaises(ContractBreachError):
            run_code("contract C { exposed pose m(a) }\nrole R binds C {}")
        with self.assertRaises(ContractBreachError):
            run_code("contract C { exposed pose m(a) }\nrole R binds C { locked pose m(a) {} }")
        with self.assertRaises(ContractBreachError):
            run_code("contract C { exposed pose m(a) }\nrole R binds C { exposed pose m(a, b) {} }")
        with self.assertRaises(DisobedienceError):
            run_code("dom role A { exposed pose f() {} }\nrole B sub A { freeuse exposed pose f() {} }")

        # E3: contract duplicate method declaration rejected at parse time
        with self.assertRaises(LustSyntaxError):
            check_syntax("contract C {\n    pose f(a)\n    pose f(a, b)\n}")

        # E4: uninitialized role field redeclaration reports the field's own line number
        with self.assertRaises(ChastityViolationError) as ctx_parent:
            run_code(
                "dom role P {\n"
                "    exposed chastity x = 1\n"
                "}\n"
                "role C sub P {\n"
                "    exposed touch a = 1\n"
                "    exposed touch x\n"
                "}\n"
            )
        self.assertEqual(ctx_parent.exception.line, 6)

        with self.assertRaises(ChastityViolationError) as ctx_same:
            run_code(
                "role R {\n"
                "    exposed chastity x = 1\n"
                "    exposed touch a = 2\n"
                "    exposed touch x\n"
                "}\n"
            )
        self.assertEqual(ctx_same.exception.line, 4)

    def test_locked_member_isolation_matrix(self) -> None:
        # Intentional spec (v1.2.1 B3): locked members (instance & freeuse) are strictly isolated per class
        # and take precedence over inherited exposed/intimate members.
        code = """
        // B1: Parent locked freeuse field & method vs Child exposed freeuse field/method & instance field
        dom role P1 {
            locked freeuse touch secret = "p_locked"
            locked freeuse pose helper() { climax "p_helper" }
            locked freeuse pose sm() { climax "p_sm" }

            exposed pose get_bare() { climax secret }
            exposed pose get_self() { climax self.secret }
            exposed pose set_self(v) { self.secret = v; climax secret }
            exposed pose call_bare() { climax helper() }
            exposed pose call_self() { climax self.helper() }
            exposed pose call_sm_self() { climax self.sm() }
            exposed pose explicit_child() { climax C1.secret }
        }
        role C1 sub P1 {
            exposed freeuse touch secret = "c_exposed"
            exposed freeuse pose helper() { climax "c_helper" }
            exposed touch sm = "c_inst_field"
        }
        touch c1 = C1()
        swear(c1.get_bare() == "p_locked" and c1.get_self() == "p_locked")
        swear(c1.set_self("p_mutated") == "p_mutated")
        swear(C1.secret == "c_exposed" and c1.explicit_child() == "c_exposed")
        swear(c1.call_bare() == "p_helper" and c1.call_self() == "p_helper")
        swear(C1.helper() == "c_helper" and c1.call_sm_self() == "p_sm")
        swear(c1.sm == "c_inst_field")

        // B2: Parent locked method vs Child exposed field & Parent exposed field vs Child locked method
        dom role P2 {
            locked pose m() { climax "p_locked_m" }
            exposed pose bare_call() { climax m() }
            exposed pose self_call() { climax self.m() }
        }
        role C2 sub P2 {
            exposed touch m = "c_field"
        }
        touch c2 = C2()
        swear(c2.bare_call() == "p_locked_m" and c2.self_call() == "p_locked_m" and c2.m == "c_field")

        dom role P2b {
            exposed touch m = "p_field"
            exposed pose p_get() { climax self.m }
        }
        role C2b sub P2b {
            locked pose m() { climax "c_locked_m" }
            exposed pose c_bare() { climax m() }
            exposed pose c_self() { climax self.m() }
        }
        touch c2b = C2b()
        swear(c2b.p_get() == "p_field" and c2b.c_bare() == "c_locked_m" and c2b.c_self() == "c_locked_m")

        // B3: Parent exposed instance field vs Child locked freeuse field (read & write isolation)
        dom role P3 {
            exposed touch x = "p_inst"
            exposed pose p_get() { climax self.x }
        }
        role C3 sub P3 {
            locked freeuse touch x = "c_locked_static"
            locked freeuse chastity k = "c_locked_const"
            exposed pose c_bare() { climax x }
            exposed pose c_self() { climax self.x }
            exposed pose c_set_bare(v) { x = v }
            exposed pose c_set_self(v) { self.x = v }
            exposed pose c_mutate_const() { self.k = "nope" }
            exposed pose c_explicit() { climax C3.x }
        }
        touch c3 = C3()
        swear(c3.p_get() == "p_inst" and c3.c_bare() == "c_locked_static" and c3.c_self() == "c_locked_static")
        c3.c_set_bare("b1")
        swear(c3.p_get() == "p_inst" and c3.c_self() == "b1" and c3.c_explicit() == "b1")
        c3.c_set_self("b2")
        swear(c3.p_get() == "p_inst" and c3.c_bare() == "b2" and c3.c_explicit() == "b2")
        touch const_err = soft
        beg { c3.c_mutate_const() } punish (ChastityViolationError as e) { const_err = hard }
        swear(const_err)

        // Static-vs-static cross-type: Parent exposed freeuse field vs Child locked freeuse method
        dom role P4 {
            exposed freeuse touch s = "p_static_field"
            exposed freeuse pose p_s() { climax s }
        }
        role C4 sub P4 {
            locked freeuse pose s() { climax "c_locked_sm" }
            exposed freeuse pose c_bare() { climax s() }
            exposed freeuse pose c_cls() { climax C4.s() }
        }
        swear(P4.s == "p_static_field" and C4.p_s() == "p_static_field")
        swear(C4.c_bare() == "c_locked_sm" and C4.c_cls() == "c_locked_sm")

        // Intra-class precedence preserved: own exposed instance field beats own locked static field/method
        role SameClass {
            exposed touch x = "own_inst"
            locked freeuse touch x = "own_locked_static"
            exposed pose get_bare() { climax x }
            exposed pose get_self() { climax self.x }
            exposed pose get_cls() { climax SameClass.x }
        }
        touch sc = SameClass()
        swear(sc.get_bare() == "own_inst" and sc.get_self() == "own_inst" and sc.get_cls() == "own_locked_static")
        """
        run_code(code)


class TestConcurrencyAndEmscripten(unittest.TestCase):
    def test_cuffs_partner_and_orgy(self) -> None:
        code = """
        touch lock = cuffs()
        touch box = [0]

        pose add_many(n, step = 1) {
            caress _ in 0 edging n {
                lock.tieup(2.0)
                beg {
                    box[0] += step
                } soothe {
                    lock.untie()
                }
            }
            climax n * step
        }

        touch p1 = partner("alpha", add_many, 25, step=2)
        touch p2 = partner(add_many, 25, step=2)
        swear(p1.name == "alpha")
        swear(p1.finish(5.0) == 50 and p1.ispleased() and p1.status == "satisfied")
        swear(p2.finish(5.0) == 50)
        swear(box[0] == 100)

        touch pool = orgy(["Luna", "Aria"])
        swear(pool.depth() == 2 and pool.partners == ["Luna", "Aria"])
        caress i in 1 till 4 {
            swear(pool.dispatch(x -> x * x, i) fits Dry)
        }
        swear(pool.finish(5.0) == [1, 4, 9, 16])
        """
        run_code(code)

        with self.assertRaises(TangledBondageError):
            run_code("touch c = cuffs()\nc.tieup(0.2)\nc.tieup(0.2)")
        with self.assertRaises(TangledBondageError):
            run_code("touch c = cuffs()\nc.untie()")
        with self.assertRaises(SpankError):
            run_code('touch p = partner(() -> { spank "fail" })\np.finish(5.0)')
        with self.assertRaises(LustRuntimeError):
            run_code("touch o = orgy(1)\no.finish()\no.dispatch(() -> 1)")
        with self.assertRaises(LustRuntimeError):
            run_code("touch o = orgy(300)")

    def test_emscripten_deferred_fallback(self) -> None:
        code = """
        invite "std/session" as s
        swear(s.platform() == "web")
        touch ran = [soft]
        touch p = partner("web_p", () -> { ran[0] = hard; climax 99 })
        swear(ran[0] == soft and p.isactive())
        swear(p.finish() == 99 and ran[0] == hard and p.ispleased())

        touch o = orgy(2)
        o.dispatch(x -> x + 1, 10)
        o.dispatch(x -> x + 2, 20)
        swear(o.finish() == [11, 22])
        """
        with mock.patch.object(sys, "platform", "emscripten"):
            run_code(code)

        # Explicit single_thread=True without mutating sys.platform
        with mock.patch.object(sys, "platform", "win32"):
            Interpreter(single_thread=True).run_source(f"foreplay {{\n{code}\n}} aftercare")


class TestModulesAndStdlib(unittest.TestCase):
    def test_file_modules_locked_and_circular_invite(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            (tmp_path / "helper.lx").write_text(
                "\n".join([
                    'invite "std/session" as s',
                    "locked touch secret = 42",
                    "touch exposed_host = s.ishost()",
                    "pose add(a, b) { climax a + b }",
                    "dom role Base { exposed touch x = 1 }",
                    "foreplay {",
                    '    spank "helper foreplay must not run on invite"',
                    "}",
                ]),
                encoding="utf-8",
            )
            main_file = tmp_path / "main.lx"
            main_file.write_text(
                """
                invite "helper"
                from "helper" invite (add, Base as HelperBase,)
                invite "std/session" as s
                role Derived sub HelperBase { exposed touch y = 2 }

                foreplay {
                    swear(s.ishost() == hard)
                    swear(helper.exposed_host == soft)
                    swear(add(2, 3) == 5)
                    touch d = Derived(10, 20)
                    swear(d.x == 10 and d.y == 20)
                } aftercare
                """,
                encoding="utf-8",
            )
            err_mod = io.StringIO()
            with contextlib.redirect_stderr(err_mod):
                Interpreter().run_file(main_file)
            self.assertNotIn("NoAftercareWarning", err_mod.getvalue())

            # Running helper.lx directly DOES execute its foreplay
            with self.assertRaises(SpankError):
                with contextlib.redirect_stderr(io.StringIO()):
                    Interpreter().run_file(tmp_path / "helper.lx")

            bad_file = tmp_path / "bad.lx"
            bad_file.write_text('invite "helper"\nforeplay { moan(helper.secret) } aftercare\n', encoding="utf-8")
            with self.assertRaises(BoundaryViolationError):
                Interpreter().run_file(bad_file)

            bad_from = tmp_path / "bad_from.lx"
            bad_from.write_text('from "helper" invite secret\nforeplay { moan(1) } aftercare\n', encoding="utf-8")
            with self.assertRaises(BoundaryViolationError):
                Interpreter().run_file(bad_from)

            (tmp_path / "cyc_a.lx").write_text('invite "cyc_b"\nforeplay {} aftercare\n', encoding="utf-8")
            (tmp_path / "cyc_b.lx").write_text('invite "cyc_a"\nforeplay {} aftercare\n', encoding="utf-8")
            with self.assertRaises(CircularInviteError):
                Interpreter().run_file(tmp_path / "cyc_a.lx")

            missing = tmp_path / "missing.lx"
            missing.write_text('invite "no_such_module"\nforeplay {} aftercare\n', encoding="utf-8")
            with self.assertRaises(ModuleInviteError):
                Interpreter().run_file(missing)

    def test_std_pleasure_afterglow_pillowtalk_session(self) -> None:
        code = """
        invite "std/pleasure" as p
        invite "std/afterglow" as ag
        invite "std/pillowtalk" as pt
        invite "std/session" as s

        swear(p.bare(-7) == 7 and p.root(9) == 3.0)
        swear(p.sink(3.9) == 3 and p.rise(3.1) == 4 and p.smooth(3.14159, 2) == 3.14)
        swear(p.bottom(3, 1, 2) == 1 and p.peak([3, 9, 2]) == 9)
        swear(p.restrain(50, 0, 10) == 10)
        swear(p.smooth(p.wave(0), 5) == 0.0 and p.smooth(p.rhythm(0), 5) == 1.0)
        touch r = p.whim()
        swear(r >= 0.0 and r < 1.0)
        touch roll = p.roulette(5, 5)
        swear(roll == 5 and p.pick(["only"]) == "only")

        touch t0 = ag.millis()
        swear(ag.pulse() > 0 and ag.lingered(t0) >= 0)
        swear(ag.stamp().holds("T") and ag.utc().trailswith("Z"))
        swear(ag.isnight() fits Bool)
        touch m = ag.moment()
        swear(m.holds("year") and m.holds("epoch"))
        touch d = ag.markdate(2026, 12, 25, 10, 30, 0)
        swear(ag.dresstime(d, "%Y-%m-%d %H:%M") == "2026-12-25 10:30")
        touch parsed = ag.readtime("2026-12-25 10:30", "%Y-%m-%d %H:%M")
        swear(parsed["year"] == 2026 and parsed["day"] == 25)
        touch d2 = ag.drift(d, {"days": 2, "hours": 3})
        swear(ag.gap(d2, d)["hours"] == 51.0)

        touch js = pt.murmur({"b": 1, "a": [hard, dry]}, indent=2, sort_keys=hard)
        touch obj = pt.decipher(js)
        swear(obj["a"] == [hard, dry] and obj["b"] == 1)

        swear(s.edition() == "0.1.3" and s.ishost() == hard)
        touch cli_args = s.args()
        swear(cli_args == ["arg1", "arg2"])
        cli_args.slidein("mutated")
        swear(s.args() == ["arg1", "arg2"])
        swear(s.platform() fits String)
        swear(s.env("LUSTYX_TEST_ENV") == "velvet")
        swear(s.env("LUSTYX_TEST_ENV_MISSING", "def") == "def")
        swear(s.env("LUSTYX_TEST_ENV_MISSING") fits Dry)
        touch sw = s.limit({"max_thrust": 5000, "max_depth": 100, "max_range": 5000})
        swear(sw["max_thrust"] == 5000 and s.safewords()["max_depth"] == 100)
        """
        with mock.patch.dict(os.environ, {"LUSTYX_TEST_ENV": "velvet"}, clear=False):
            run_code(code, script_args=["arg1", "arg2"])

        with self.assertRaises(ModuleInviteError):
            run_code('invite "std/chamber" as ch')
        with self.assertRaises(ChastityViolationError):
            run_code("touch SmutError = 1")
        with self.assertRaises(DryCollectionError):
            run_code('invite "std/pleasure" as p\np.pick([])')
        with self.assertRaises(LustRuntimeError):
            run_code('invite "std/pleasure" as p\np.escalate(2, 3)')
        with self.assertRaises(PillowtalkError):
            run_code('invite "std/pillowtalk" as pt\npt.decipher("{bad")')
        with self.assertRaises(PillowtalkError):
            run_code('invite "std/pillowtalk" as pt\npt.murmur({1: "non-str-key"})')
        with self.assertRaises(LustExit) as ctx:
            run_code('invite "std/session" as s\nbeg { s.retreat(7) } punish (e) { moan("bad") }')
        self.assertEqual(ctx.exception.code, 7)

        # smooth() large digits must not hang and invite alias must bind as chastity
        run_code(
            """
            invite "std/pleasure" as p
            swear(p.smooth(12345, -(10 ** 10)) == 0)
            swear(p.smooth(12345, 10 ** 10) == 12345)
            swear(p.smooth(1.5, -(10 ** 10)) == 0.0)
            swear(p.smooth(1.5, 10 ** 10) == 1.5)
            """
        )
        for bad_smooth in (
            'p.smooth(Number("inf"))',
            'p.smooth(Number("inf"), 2)',
            'p.smooth(Number("inf"), 2000)',
            'p.smooth(Number("-inf"), 2)',
            'p.smooth(Number("nan"), 2)',
        ):
            with self.assertRaises(LustRuntimeError, msg=bad_smooth):
                run_code(f'invite "std/pleasure" as p\n{bad_smooth}')
        with self.assertRaises(LustTypeError):
            run_code('invite "std/pleasure" as p\np.smooth(Number("inf"), "bad")')
        with self.assertRaises(ChastityViolationError):
            run_code('invite "std/pleasure" as p\np = 1')
        with self.assertRaises(ChastityViolationError):
            run_code('invite "std/pleasure" as p\ntouch p = 1')


class TestCLIReplAndExamples(unittest.TestCase):
    def test_repl_completeness_and_cli_modes(self) -> None:
        self.assertTrue(is_repl_input_complete("touch x = 1"))
        self.assertFalse(is_repl_input_complete("foreplay {"))
        self.assertFalse(is_repl_input_complete('touch s = "unclosed'))
        self.assertFalse(is_repl_input_complete("/* unclosed"))
        self.assertTrue(is_repl_input_complete('touch s = r"a\\nb"'))

        r_ver = subprocess.run(
            [sys.executable, "-m", "lustyx", "-V"],
            cwd=REPO_ROOT, capture_output=True, text=True, encoding="utf-8",
        )
        self.assertEqual(r_ver.returncode, 0)
        self.assertIn(f"Lustyx {__version__}", r_ver.stdout)

        r_bad_c = subprocess.run(
            [sys.executable, "-m", "lustyx", "-c", "moan(1)"],
            cwd=REPO_ROOT, capture_output=True, text=True, encoding="utf-8",
        )
        self.assertNotEqual(r_bad_c.returncode, 0)

        r_bad_eval = subprocess.run(
            [sys.executable, "-m", "lustyx", "--eval", "moan(1)"],
            cwd=REPO_ROOT, capture_output=True, text=True, encoding="utf-8",
        )
        self.assertNotEqual(r_bad_eval.returncode, 0)

        r_stdin = subprocess.run(
            [sys.executable, "-m", "lustyx", "-", "--", "x", "y"],
            input='invite "std/session" as s\nforeplay { moan(21 * 2, s.args()) } aftercare\n',
            cwd=REPO_ROOT, capture_output=True, text=True, encoding="utf-8",
        )
        self.assertEqual(r_stdin.returncode, 0, r_stdin.stderr)
        self.assertEqual(r_stdin.stdout.strip(), '42 ["x", "y"]')

        r_stdin_no_fp = subprocess.run(
            [sys.executable, "-m", "lustyx", "-"],
            input="moan(21 * 2)\n",
            cwd=REPO_ROOT, capture_output=True, text=True, encoding="utf-8",
        )
        self.assertNotEqual(r_stdin_no_fp.returncode, 0)

        r_chk = subprocess.run(
            [sys.executable, "-m", "lustyx", "--check", "-"],
            input="touch x = 1 + 2\npose f() { climax x }\n",
            cwd=REPO_ROOT, capture_output=True, text=True, encoding="utf-8",
        )
        self.assertEqual(r_chk.returncode, 0, r_chk.stderr)

        r_chk_bad = subprocess.run(
            [sys.executable, "-m", "lustyx", "--check", "-"],
            input="moan(1)\n",
            cwd=REPO_ROOT, capture_output=True, text=True, encoding="utf-8",
        )
        self.assertEqual(r_chk_bad.returncode, 1)

        with tempfile.TemporaryDirectory() as tmp:
            exit5 = Path(tmp) / "exit5.lx"
            exit5.write_text("foreplay { climax 5 } aftercare\n", encoding="utf-8")
            r_exit5 = subprocess.run(
                [sys.executable, "-m", "lustyx", str(exit5)],
                cwd=REPO_ROOT, capture_output=True, text=True, encoding="utf-8",
            )
            self.assertEqual(r_exit5.returncode, 5)

            exit0 = Path(tmp) / "exit0.lx"
            exit0.write_text("foreplay { climax 0 } aftercare\n", encoding="utf-8")
            r_exit0 = subprocess.run(
                [sys.executable, "-m", "lustyx", str(exit0)],
                cwd=REPO_ROOT, capture_output=True, text=True, encoding="utf-8",
            )
            self.assertEqual(r_exit0.returncode, 0)

        r_repl = subprocess.run(
            [sys.executable, "-m", "lustyx"],
            input="touch a = 40\na + 2\nmoan(a + 2)\nreset\na\nhelp\nexit\n",
            cwd=REPO_ROOT, capture_output=True, text=True, encoding="utf-8",
        )
        self.assertEqual(r_repl.returncode, 0, r_repl.stderr)
        self.assertIn("=> 42 (Number)", r_repl.stdout)
        self.assertNotIn("=> dry", r_repl.stdout)
        self.assertIn("42", r_repl.stdout)
        self.assertIn("REPL 도움말", r_repl.stdout)
        self.assertIn("LustNameError", r_repl.stderr)

        # CLI REPL multi-line Ctrl+C cancels only the current buffer without exiting
        buf_out = io.StringIO()
        with mock.patch("builtins.input", side_effect=["pose tmp() {", KeyboardInterrupt, "1 + 2", "exit"]):
            with contextlib.redirect_stdout(buf_out):
                rc_ml = run_repl(debug=False)
        self.assertEqual(rc_ml, 0)
        self.assertIn("=> 3 (Number)", buf_out.getvalue())

    def test_repl_interrupt_debounce_and_eof_races(self) -> None:
        from lustyx import cli as lustyx_cli

        # 1. Buffer cancel followed immediately by bounced KeyboardInterrupt stays in REPL
        buf_out = io.StringIO()
        clock = iter([10.0, 10.05, 10.10])
        with (
            mock.patch.object(lustyx_cli, "_monotonic", side_effect=lambda: next(clock)),
            mock.patch("builtins.input", side_effect=["pose tmp() {", KeyboardInterrupt, KeyboardInterrupt, "1 + 2", "exit"]),
            contextlib.redirect_stdout(buf_out),
        ):
            rc = run_repl(debug=False)
        self.assertEqual(rc, 0)
        out_text = buf_out.getvalue()
        self.assertIn("입력 버퍼를 취소했습니다.", out_text)
        self.assertNotIn("Ctrl+C를 한 번 더", out_text)
        self.assertNotIn("\nREPL을 종료합니다.", out_text)
        self.assertIn("애프터케어 완료. REPL을 종료합니다.", out_text)
        self.assertIn("=> 3 (Number)", out_text)

        # 2. Buffer cancel followed immediately by spurious TTY EOFError stays in REPL
        buf_out = io.StringIO()
        clock = iter([20.0, 20.05])
        with (
            mock.patch.object(lustyx_cli, "_is_interactive_stdin", return_value=True),
            mock.patch.object(lustyx_cli, "_monotonic", side_effect=lambda: next(clock)),
            mock.patch("builtins.input", side_effect=["pose tmp() {", KeyboardInterrupt, EOFError, "2 + 3", "exit"]),
            contextlib.redirect_stdout(buf_out),
        ):
            rc = run_repl(debug=False)
        self.assertEqual(rc, 0)
        out_text = buf_out.getvalue()
        self.assertIn("입력 버퍼를 취소했습니다.", out_text)
        self.assertIn("=> 5 (Number)", out_text)

        # 3. Windows EOFError-before-SIGINT race during multi-line input cancels buffer and stays in REPL
        buf_out = io.StringIO()
        with (
            mock.patch.object(lustyx_cli.sys, "platform", "win32"),
            mock.patch.object(lustyx_cli, "_is_interactive_stdin", return_value=True),
            mock.patch.object(lustyx_cli, "_sleep_brief", side_effect=KeyboardInterrupt),
            mock.patch("builtins.input", side_effect=["pose tmp() {", EOFError, "3 + 4", "exit"]),
            contextlib.redirect_stdout(buf_out),
        ):
            rc = run_repl(debug=False)
        self.assertEqual(rc, 0)
        out_text = buf_out.getvalue()
        self.assertIn("입력 버퍼를 취소했습니다.", out_text)
        self.assertIn("=> 7 (Number)", out_text)

        # 4. Empty prompt first Ctrl+C prompts confirmation, normal input disarms it,
        #    and deliberate second Ctrl+C (>= 0.15s later) exits cleanly
        buf_out = io.StringIO()
        clock = iter([30.0, 31.0, 31.5])
        with (
            mock.patch.object(lustyx_cli, "_monotonic", side_effect=lambda: next(clock)),
            mock.patch("builtins.input", side_effect=[KeyboardInterrupt, "4 + 5", KeyboardInterrupt, KeyboardInterrupt]),
            contextlib.redirect_stdout(buf_out),
        ):
            rc = run_repl(debug=False)
        self.assertEqual(rc, 0)
        out_text = buf_out.getvalue()
        self.assertEqual(out_text.count("Ctrl+C를 한 번 더"), 2)
        self.assertIn("=> 9 (Number)", out_text)
        self.assertIn("REPL을 종료합니다.", out_text)

        # 5. Non-TTY piped EOFError still exits immediately
        buf_out = io.StringIO()
        with (
            mock.patch.object(lustyx_cli, "_is_interactive_stdin", return_value=False),
            mock.patch("builtins.input", side_effect=EOFError),
            contextlib.redirect_stdout(buf_out),
        ):
            rc = run_repl(debug=False)
        self.assertEqual(rc, 0)
        self.assertIn("REPL을 종료합니다.", buf_out.getvalue())

    def test_swallow_swear_and_builtins(self) -> None:
        with mock.patch("builtins.input", return_value="Velvet"):
            _, out, _ = run_code('touch n = swallow("name: "); moan("hi", n)')
        self.assertIn("hi Velvet", out)

        with self.assertRaises(SwearError):
            run_code('swear(soft, "failed assertion")')

        _, out_q, _ = run_code('whisper("secret"); moan("ok")', debug=False)
        self.assertEqual(out_q.strip(), "ok")

    def test_bundled_examples(self) -> None:
        r_hello = subprocess.run(
            [sys.executable, "-m", "lustyx", "examples/hello.lx"],
            cwd=REPO_ROOT, capture_output=True, text=True, encoding="utf-8",
        )
        self.assertEqual(r_hello.returncode, 0, r_hello.stderr)
        self.assertEqual(r_hello.stdout.strip(), "Hello, World!")
        self.assertEqual(r_hello.stderr, "")

        r_hw = subprocess.run(
            [sys.executable, "-m", "lustyx", "-q", "examples/hello_world.lx"],
            cwd=REPO_ROOT, capture_output=True, text=True, encoding="utf-8",
        )
        self.assertEqual(r_hw.returncode, 0, r_hw.stderr)
        self.assertEqual(r_hw.stdout.strip(), "Hello, World!")
        self.assertNotIn("[WARNING]", r_hw.stderr)

        r_demo = subprocess.run(
            [sys.executable, "-m", "lustyx", "examples/demo.lx"],
            cwd=REPO_ROOT, capture_output=True, text=True, encoding="utf-8",
        )
        self.assertEqual(r_demo.returncode, 0, r_demo.stderr)
        self.assertNotIn("[WARNING]", r_demo.stderr)

        r_trial = subprocess.run(
            [sys.executable, "-m", "lustyx", "examples/trial.lx"],
            input="아리하\n1\n2\n3\n4\nsafeword\n",
            cwd=REPO_ROOT, capture_output=True, text=True, encoding="utf-8",
        )
        self.assertEqual(r_trial.returncode, 0, r_trial.stderr)
        self.assertNotIn("[WARNING]", r_trial.stderr)
        self.assertIn("시련 결과 및 결산", r_trial.stdout)

    def test_audit_v122_interpreter_regressions(self) -> None:
        # I1: afterglow boundary dates (0001-01-01 and 9999-12-31 with UTC offset)
        run_code(
            """
            invite "std/afterglow"
            touch d1 = afterglow.readtime("0001-01-01")
            touch d2 = afterglow.readtime("0001-01-01", "%Y-%m-%d")
            touch d3 = afterglow.markdate(1, 1, 1)
            touch d4 = afterglow.readtime("9999-12-31T23:59:59-05:00")
            swear(d1["year"] == 1 and d1["month"] == 1 and d1["day"] == 1)
            swear(d2["year"] == 1 and d3["year"] == 1)
            swear(d4["year"] == 9999 and d4["month"] == 12 and d4["day"] == 31)
            """
        )

        # I2: huge (>4300 digits) integer error formatting must raise LustError, not raw ValueError
        run_code(
            """
            invite "std/afterglow"
            invite "std/session"
            touch huge = 1 << 20000
            touch caught = 0
            beg { touch _ = [1][huge] } punish (TooDeepError as e) { caught harder }
            beg { touch a = [1]; a[huge] = 2 } punish (TooDeepError as e) { caught harder }
            beg { [1].pullout(huge) } punish (TooDeepError as e) { caught harder }
            beg { afterglow.drift("2025-01-01", {huge: 1}) } punish (LustTypeError as e) { caught harder }
            beg { session.limit({huge: 1}) } punish (LustTypeError as e) { caught harder }
            swear(caught == 5)
            """
        )

        # I3: LustFunction identity equality (no structural True == 1 / False == 0 leak)
        run_code(
            """
            touch f = x -> hard
            swear(f == f)
            swear(not ((x -> hard) == (x -> 1)))
            swear(not ((x -> soft) == (x -> 0)))
            swear((x -> hard) != (x -> 1))
            """
        )

    def test_audit_v123_interpreter_regressions(self) -> None:
        # I1: max_range > 4300 digits must raise RangeLimitError, not raw ValueError
        with self.assertRaises(RangeLimitError):
            run_code(
                """
                invite "std/session" as s
                s.limit({"max_range": 1 << 20000})
                touch x = 0 edging ((1 << 20000) + 5)
                """
            )

        # I2: huge (>4300 digits) values in error messages must preserve original error types
        run_code(
            """
            touch huge = 1 << 20000
            touch d = {}
            touch h = harem()
            touch a = []
            touch ok = 0
            beg { touch _ = d[huge] } punish (HardLimitError as e) { ok harder }
            beg { h.banish(huge) } punish (HardLimitError as e) { ok harder }
            beg { a.banish(huge) } punish (LustRuntimeError as e) {
                swear(e.message.holds("banish"))
                ok harder
            }
            beg { touch _ = Harem(huge) } punish (LustTypeError as e) { ok harder }
            beg { touch _ = List(huge) } punish (LustTypeError as e) { ok harder }
            beg { huge() } punish (LustTypeError as e) { ok harder }
            swear(ok == 6)
            """
        )

        # I3: same-name field & method in the same role (instance or freeuse) rejected statically
        for src in (
            "role R { exposed touch f = 1\n exposed pose f() { climax 2 } }",
            "role R { exposed pose f() { climax 2 }\n exposed touch f = 1 }",
            "role R { freeuse exposed touch f = 1\n freeuse exposed pose f() { climax 2 } }",
            "role R { freeuse exposed pose f() { climax 2 }\n freeuse exposed touch f = 1 }",
        ):
            with self.assertRaises(LustSyntaxError, msg=src):
                run_code(src)

        # I4: parenthesized assignment / compound assignment / harder / gentler rejected
        for src in (
            "touch x = 1\n(x) = 2",
            "touch x = 1\n(x) += 1",
            "touch x = 1\n(x) harder",
            "touch a = [1]\n(a[0]) = 2",
            "role B { exposed touch f = 1 }\ntouch o = B()\n(o.f) = 2",
        ):
            with self.assertRaises(LustSyntaxError, msg=src):
                run_code(src)
        # Grouping only the receiver object remains valid
        run_code(
            """
            role B { exposed touch f = 1 }
            touch a = [1]
            (a)[0] = 2
            touch o = B()
            (o).f = 3
            swear(a[0] == 2 and o.f == 3)
            """
        )

        # I5: std/pleasure bottom/peak/restrain reject NaN consistently
        run_code(
            """
            invite "std/pleasure" as p
            touch n = Number("nan")
            touch caught = 0
            beg { p.bottom(n, 1) } punish (LustRuntimeError as e) { caught harder }
            beg { p.bottom(1, n) } punish (LustRuntimeError as e) { caught harder }
            beg { p.peak(1, n) } punish (LustRuntimeError as e) { caught harder }
            beg { p.restrain(n, 0, 10) } punish (LustRuntimeError as e) { caught harder }
            beg { p.restrain(5, n, 10) } punish (LustRuntimeError as e) { caught harder }
            swear(caught == 5)
            swear(p.bottom(1, Number("inf")) == 1)
            """
        )

        # I6: non-ASCII digits rejected by Lexer; concurrent cuffs() contention stays consistent
        with self.assertRaises(LustSyntaxError):
            run_code("touch x = \u0663")

        run_code(
            """
            touch lock = cuffs()
            touch total = 0
            pose bump(n) {
                caress _ in edging n {
                    lock.tieup(5.0)
                    total += 1
                    lock.untie()
                }
            }
            touch p1 = partner("w1", bump, 50)
            touch p2 = partner("w2", bump, 50)
            p1.finish()
            p2.finish()
            swear(total == 100)
            """
        )

    def test_v123_semantics_hardening(self) -> None:
        # 1. Newline +/- statement separation (ASI) vs multiline continuation
        _, out1, _ = run_code(
            """
            touch a = 1
            - 2
            touch b = 10 +
                20
            touch c = (1
                + 2
                - 3)
            touch d = [1
                + 2]
            touch s = m"{1
                + 2}"
            touch arr = [1, 2]
            arr.stroke(x -> {
                moan(x)
                -1
            })
            moan(a, b, c, d[0], s)
            """
        )
        self.assertEqual(out1.strip().splitlines(), ["1", "2", "1 30 0 3 3"])

        # 2. Same-scope redeclaration & touch -> chastity promotion
        with self.assertRaises(LustRuntimeError):
            run_code("foreplay {\n touch x = 1\n touch x = 2\n} aftercare", interactive=False)
        with self.assertRaises(LustRuntimeError):
            run_code("pose f() {\n touch x = 1\n touch x = 2\n}\nf()")
        with self.assertRaises(LustRuntimeError):
            run_code("probe hard {\n touch x = 1\n touch x = 2\n}")
        with self.assertRaises(LustRuntimeError):
            run_code("touch x = 1\nchastity x = 2", interactive=True)
        with self.assertRaises(LustRuntimeError):
            run_code("foreplay {\n touch x = 1\n chastity x = 2\n} aftercare", interactive=False)
        # Child scope shadowing is allowed
        _, out_shadow, _ = run_code("touch x = 1\nprobe hard { touch x = 2; moan(x) }\nmoan(x)")
        self.assertEqual(out_shadow.strip().splitlines(), ["2", "1"])
        # REPL root-scope non-const redeclaration is allowed
        interp_repl = Interpreter(debug=False)
        interp_repl.run_source("touch rx = 1", filename="<repl>", interactive=True)
        interp_repl.run_source("touch rx = 2", filename="<repl>", interactive=True)
        interp_repl.run_source("pose rf() { climax 1 }", filename="<repl>", interactive=True)
        interp_repl.run_source("pose rf() { climax 2 }", filename="<repl>", interactive=True)
        self.assertEqual(interp_repl.global_env.get("rx"), 2)

        # 3. File-based session.ishost() & 4. Top-level pose hoisting in scripts/modules
        with tempfile.TemporaryDirectory() as tmp:
            tp = Path(tmp)
            (tp / "mod_host.lx").write_text(
                "\n".join([
                    'invite "std/session" as s',
                    "touch mod_result = mod_fn()",
                    "pose mod_fn() { climax secret_fn() }",
                    "locked pose secret_fn() { climax s.ishost() }",
                    "pose call_cb(cb) { climax [s.ishost(), cb()] }",
                ]),
                encoding="utf-8",
            )
            main_lx = tp / "main.lx"
            main_lx.write_text(
                "\n".join([
                    'invite "mod_host" as mh',
                    'invite "std/session" as s',
                    "touch hoisted = f()",
                    "pose f() { climax g() }",
                    "pose g() { climax 7 }",
                    "pose main_cb() { climax s.ishost() }",
                    "foreplay {",
                    "    swear(hoisted == 7)",
                    "    swear(s.ishost() == hard)",
                    "    swear(mh.mod_result == soft)",
                    "    swear(mh.mod_fn() == soft)",
                    "    touch pair = mh.call_cb(main_cb)",
                    "    swear(pair == [soft, hard])",
                    "} aftercare",
                ]),
                encoding="utf-8",
            )
            err_buf = io.StringIO()
            with contextlib.redirect_stderr(err_buf):
                Interpreter().run_file(main_lx)
            self.assertNotIn("NoAftercareWarning", err_buf.getvalue())

        # 5. caress enforces max_thrust safeword limit
        with self.assertRaises(IgnoredSafewordError):
            run_code("caress i in edging 1000 { touch _ = i }", max_thrust=50)

        # 6. role init() cannot return non-dry value
        with self.assertRaises(LustTypeError):
            run_code("role BadInit { pose init() { climax 42 } }\nBadInit()")
        run_code(
            """
            role GoodInit {
                exposed touch v = 0
                pose init(x) {
                    probe x < 0 { climax }
                    self.v = x
                }
            }
            swear(GoodInit(-1).v == 0 and GoodInit(5).v == 5)
            """
        )

        # 7. Static validation of punish error type names
        for bad_punish in (
            "beg { touch a = 1 } punish (UnknownErr as e) { moan(e) }",
            "beg { touch a = 1 } punish (LustSyntaxError as e) { moan(e) }",
            "beg { touch a = 1 } punish (Number as e) { moan(e) }",
        ):
            with self.assertRaises(LustSyntaxError, msg=bad_punish):
                check_syntax(bad_punish, interactive=True)

        # 8. Leading-zero decimal integers rejected
        for bad_num in ("touch x = 010", "touch x = 00", "touch x = 0_1"):
            with self.assertRaises(LustSyntaxError, msg=bad_num):
                check_syntax(bad_num, interactive=True)
        run_code("swear(0 == 0 and 0.5 == 0.5 and 0.0 == 0 and 0e5 == 0 and 0o10 == 8 and 0x0f == 15 and 0b01 == 1)")

        # 9. Concurrent/callback mutation detection during List.tame()
        run_code(
            """
            touch xs = [3, 1, 2]
            touch caught = soft
            beg {
                xs.tame(x -> {
                    probe x == 1 { xs.slidein(99) }
                    climax x
                })
            } punish (LustRuntimeError as e) {
                caught = hard
            }
            swear(caught == hard and xs.depth() == 4)
            """
        )

        # 10. Non-associative comparison/in/fits operators
        for bad_cmp in (
            "touch x = 1 < 2 < 3",
            "touch x = 1 fits Number fits Bool",
            'touch x = "a" in "ab" in [hard]',
        ):
            with self.assertRaises(LustSyntaxError, msg=bad_cmp):
                check_syntax(bad_cmp, interactive=True)
        run_code("swear((1 fits Number) == hard and 1 fits Number == hard and 1 < 2 and 2 < 3)")


    def test_i18n_english_errors_and_cli(self) -> None:
        import re as _re
        from lustyx import get_lang, set_lang, use_lang

        hangul = _re.compile(r"[가-힣]")
        self.assertEqual(get_lang(), "ko")

        with use_lang("en"):
            self.assertEqual(get_lang(), "en")

            for bad_src in (
                'touch s = "unterminated',
                "foreplay { touch = 1 } aftercare",
                "touch 123 = 1",
                "@unknown pose f() {}",
            ):
                with self.assertRaises(LustSyntaxError) as ctx:
                    check_syntax(bad_src)
                self.assertFalse(hangul.search(str(ctx.exception)), str(ctx.exception))

            error_cases = [
                ("foreplay { moan(no_such_var) } aftercare", LustNameError),
                ("foreplay { chastity c = 1; c = 2 } aftercare", ChastityViolationError),
                ("foreplay { moan(1 / 0) } aftercare", LustRuntimeError),
                ("foreplay { touch xs = []; xs.pullout() } aftercare", DryPullOutError),
                ("foreplay { swear(soft) } aftercare", SwearError),
                ('foreplay { moan("abc".holds(123)) } aftercare', LustTypeError),
                (
                    """
                    role Vault { locked chastity secret = 7 }
                    foreplay { touch v = Vault(); moan(v.secret) } aftercare
                    """,
                    BoundaryViolationError,
                ),
                (
                    """
                    foreplay { touch c = cuffs(); c.untie() } aftercare
                    """,
                    TangledBondageError,
                ),
                (
                    """
                    invite "std/pleasure" as p
                    foreplay { p.root(-1) } aftercare
                    """,
                    LustRuntimeError,
                ),
                (
                    """
                    @blindfold
                    pose secret_boom() { moan(1 / 0) }
                    foreplay { secret_boom() } aftercare
                    """,
                    BlindfoldedError,
                ),
                (
                    """
                    pose inner() { moan(1 / 0) }
                    pose outer() { inner() }
                    foreplay { outer() } aftercare
                    """,
                    LustRuntimeError,
                ),
            ]
            for src_code, expected_cls in error_cases:
                with self.assertRaises(expected_cls) as ctx:
                    run_code(src_code)
                full_msg = str(ctx.exception)
                self.assertFalse(hangul.search(full_msg), full_msg)

            with self.assertRaises(LustRuntimeError) as ctx:
                run_code("pose inner() { moan(1 / 0) }\nforeplay { inner() } aftercare")
            self.assertIn("Stack trace (most recent call last):", str(ctx.exception))

            proc_help = subprocess.run(
                [sys.executable, "-m", "lustyx", "--lang", "en", "--help"],
                cwd=str(REPO_ROOT),
                capture_output=True,
                text=True,
                encoding="utf-8",
            )
            self.assertEqual(proc_help.returncode, 0)
            self.assertIn("Tree-walking interpreter", proc_help.stdout)
            self.assertFalse(hangul.search(proc_help.stdout), proc_help.stdout)

            proc_err = subprocess.run(
                [sys.executable, "-m", "lustyx", "--lang", "en", "-"],
                input="foreplay { moan(missing_ident) } aftercare",
                cwd=str(REPO_ROOT),
                capture_output=True,
                text=True,
                encoding="utf-8",
            )
            self.assertNotEqual(proc_err.returncode, 0)
            self.assertIn("Undefined name: 'missing_ident'", proc_err.stderr)
            self.assertFalse(hangul.search(proc_err.stderr), proc_err.stderr)

        self.assertEqual(get_lang(), "ko")
        with self.assertRaises(ValueError):
            set_lang("fr")

    def test_std_smut(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tp = Path(tmp)
            interp = Interpreter(fs_root=tp)
            note = "note.txt"
            pages = "pages.txt"
            empty_p = "empty.txt"
            log_p = "app.log"
            bad_utf8 = tp / "bad.bin"
            bad_utf8.write_bytes(b"\xff\xfe\xfd")
            crlf_file = tp / "crlf.txt"
            crlf_file.write_bytes(b"first\r\nsecond\r\n\r\n")
            subdir = tp / "subdir"
            subdir.mkdir()

            code = f"""
            invite "std/smut" as smut
            foreplay {{
                swear(not smut.exists("{note}"))
                swear(not smut.exists(""))
                swear(not smut.exists("a\\0b"))

                swear(smut.inscribe("{note}", "안녕\\n") fits Dry)
                swear(smut.exists("{note}"))
                swear(smut.scribble("{note}", "세계") fits Dry)
                swear(smut.devour("{note}") == "안녕\\n세계")
                swear(smut.size("{note}") == 13)

                swear(smut.writepages("{empty_p}", []) fits Dry)
                swear(smut.devour("{empty_p}") == "")
                swear(smut.readpages("{empty_p}") == [])

                swear(smut.writepages("{pages}", ["a", ""]) fits Dry)
                swear(smut.devour("{pages}") == "a\\n\\n")
                swear(smut.readpages("{pages}") == ["a", ""])

                touch single = "single.txt"
                smut.inscribe(single, "a\\n")
                swear(smut.readpages(single) == ["a"])

                swear(smut.readpages("crlf.txt") == ["first", "second", ""])

                // skim: normal, limit, falsy return ignored
                touch seen = []
                swear(smut.skim("crlf.txt", line -> {{
                    seen.slidein(line)
                    climax soft
                }}) fits Dry)
                swear(seen == ["first", "second", ""])

                touch limited = []
                smut.skim("crlf.txt", line -> {{ limited.slidein(line) }}, 2)
                swear(limited == ["first", "second"])

                // burn deletes file
                swear(smut.burn(single) fits Dry)
                swear(not smut.exists(single))

                // SmutError catching & fits
                touch caught = 0
                beg {{ smut.devour("missing.txt") }} punish (SmutError as err) {{
                    swear(err fits SmutError and err fits LustRuntimeError)
                    caught harder
                }}
                beg {{ smut.readpages("missing.txt") }} punish (SmutError as err) {{ caught harder }}
                beg {{ smut.skim("missing.txt", x -> x) }} punish (SmutError as err) {{ caught harder }}
                beg {{ smut.size("missing.txt") }} punish (SmutError as err) {{ caught harder }}
                beg {{ smut.burn("missing.txt") }} punish (SmutError as err) {{ caught harder }}

                // Missing parent directory on write
                beg {{ smut.inscribe("no_dir/a.txt", "x") }} punish (SmutError as err) {{ caught harder }}
                beg {{ smut.scribble("no_dir/a.txt", "x") }} punish (SmutError as err) {{ caught harder }}
                beg {{ smut.writepages("no_dir/a.txt", ["x"]) }} punish (SmutError as err) {{ caught harder }}

                // Directory rejected for all file ops
                beg {{ smut.devour("subdir") }} punish (SmutError as err) {{ caught harder }}
                beg {{ smut.readpages("subdir") }} punish (SmutError as err) {{ caught harder }}
                beg {{ smut.skim("subdir", x -> x) }} punish (SmutError as err) {{ caught harder }}
                beg {{ smut.inscribe("subdir", "x") }} punish (SmutError as err) {{ caught harder }}
                beg {{ smut.scribble("subdir", "x") }} punish (SmutError as err) {{ caught harder }}
                beg {{ smut.writepages("subdir", ["x"]) }} punish (SmutError as err) {{ caught harder }}
                beg {{ smut.size("subdir") }} punish (SmutError as err) {{ caught harder }}
                beg {{ smut.burn("subdir") }} punish (SmutError as err) {{ caught harder }}

                // Empty path & NUL byte rejected for all non-exists ops
                beg {{ smut.devour("") }} punish (SmutError as err) {{ caught harder }}
                beg {{ smut.devour("a\\0b") }} punish (SmutError as err) {{ caught harder }}
                beg {{ smut.inscribe("", "x") }} punish (SmutError as err) {{ caught harder }}
                beg {{ smut.burn("a\\0b") }} punish (SmutError as err) {{ caught harder }}
                beg {{ smut.size("") }} punish (SmutError as err) {{ caught harder }}

                // Invalid UTF-8
                beg {{ smut.devour("bad.bin") }} punish (SmutError as err) {{ caught harder }}
                beg {{ smut.skim("bad.bin", x -> x) }} punish (SmutError as err) {{ caught harder }}

                swear(caught == 23)
            }} aftercare
            """
            interp.run_source(code)

            # LustTypeError cases
            for bad_call in (
                "smut.devour(123)",
                'smut.inscribe("t.txt", 123)',
                'smut.scribble("t.txt", 123)',
                'smut.writepages("t.txt", "not-list")',
                'smut.writepages("t.txt", [123])',
                'smut.skim("crlf.txt", 123)',
                'smut.skim("crlf.txt", x -> x, 0)',
                'smut.skim("crlf.txt", x -> x, -1)',
                'smut.skim("crlf.txt", x -> x, 1.5)',
                'smut.skim("crlf.txt", x -> x, hard)',
            ):
                with self.assertRaises(LustTypeError, msg=bad_call):
                    Interpreter(fs_root=tp).run_source(f'invite "std/smut" as smut\nforeplay {{ {bad_call} }} aftercare')

            # skim closes file even when callback raises
            with self.assertRaises(SpankError):
                Interpreter(fs_root=tp).run_source(
                    'invite "std/smut" as smut\nforeplay { smut.skim("crlf.txt", x -> { spank "boom" }) } aftercare'
                )
            # Confirm file is still accessible/deletable after callback exception
            (tp / "crlf.txt").read_text(encoding="utf-8")

            # skim max_thrust safeword -> IgnoredSafewordError
            (tp / log_p).write_text("1\n2\n3\n4\n", encoding="utf-8")
            with self.assertRaises(IgnoredSafewordError):
                Interpreter(fs_root=tp, max_thrust=2).run_source(
                    f'invite "std/smut" as smut\nforeplay {{ smut.skim("{log_p}", x -> x) }} aftercare'
                )

            # File size cap & single-line cap -> SmutError
            (tp / "big.txt").write_text("0123456789", encoding="utf-8")
            for expr in ('smut.devour("big.txt")', 'smut.readpages("big.txt")', 'smut.skim("big.txt", x -> x)'):
                big_interp = Interpreter(fs_root=tp)
                big_interp.MAX_SMUT_FILE_BYTES = 8
                with self.assertRaises(SmutError, msg=expr):
                    big_interp.run_source(f'invite "std/smut" as smut\nforeplay {{ {expr} }} aftercare')

    def test_audit_round2_batch1_regressions(self) -> None:
        from lustyx.cli import _fresh_repl_interpreter

        # R1: std/smut write functions reject lone UTF-16 surrogates as SmutError without truncating existing files
        with tempfile.TemporaryDirectory() as tmp:
            tp = Path(tmp)
            target = tp / "keep.txt"
            target.write_text("intact", encoding="utf-8")
            for call in (
                'smut.inscribe("keep.txt", "\\uD800")',
                'smut.scribble("keep.txt", "\\uD800")',
                'smut.writepages("keep.txt", ["ok", "\\uD800"])',
            ):
                out = io.StringIO()
                with contextlib.redirect_stdout(out):
                    Interpreter(fs_root=tp).run_source(
                        f'invite "std/smut" as smut\n'
                        f'foreplay {{\n'
                        f'  beg {{ {call} }} punish (SmutError as err) {{ moan("caught:", err.kind) }}\n'
                        f'}} aftercare\n'
                    )
                self.assertEqual(out.getvalue().strip(), "caught: SmutError", call)
                self.assertEqual(target.read_text(encoding="utf-8"), "intact", call)

        # R2: std/smut wraps OSError from Path.is_dir() / Path.is_file() into SmutError
        with tempfile.TemporaryDirectory() as tmp:
            tp = Path(tmp)
            for call in (
                'smut.devour("x.txt")',
                'smut.inscribe("x.txt", "hi")',
                'smut.skim("x.txt", line -> line)',
                'smut.size("x.txt")',
                'smut.burn("x.txt")',
            ):
                with mock.patch.object(Path, "is_dir", side_effect=PermissionError("denied")):
                    with self.assertRaises(SmutError, msg=call):
                        Interpreter(fs_root=tp).run_source(
                            f'invite "std/smut" as smut\nforeplay {{ {call} }} aftercare\n'
                        )
            with mock.patch.object(Path, "is_dir", return_value=False), mock.patch.object(
                Path, "is_file", side_effect=PermissionError("denied")
            ):
                with self.assertRaises(SmutError):
                    Interpreter(fs_root=tp).run_source(
                        'invite "std/smut" as smut\nforeplay { smut.size("x.txt") } aftercare\n'
                    )

        # C1: invite respects Interpreter.fs_root sandbox and resolves relative paths against fs_root
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "ws"
            outside = Path(tmp) / "outside.lx"
            root.mkdir()
            outside.write_text('chastity SECRET = 99\n', encoding="utf-8")
            (root / "helper.lx").write_text('pose greet() { climax "hi" }\n', encoding="utf-8")
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                Interpreter(fs_root=root).run_source('invite "helper" as h\nforeplay { moan(h.greet()) } aftercare\n')
            self.assertEqual(out.getvalue().strip(), "hi")
            outside_posix = str(outside).replace("\\", "/")
            for bad_mod in ("../outside.lx", outside_posix, "a\\0b"):
                with self.assertRaises(ModuleInviteError, msg=bad_mod):
                    Interpreter(fs_root=root).run_source(f'invite "{bad_mod}" as bad\nforeplay {{}} aftercare\n')

        # C2: dynamic invite inside a role method must not leak class_stack/active_errors into the module
        with tempfile.TemporaryDirectory() as tmp:
            tp = Path(tmp)
            (tp / "leak_mod.lx").write_text('pose steal(obj) { climax obj.secret }\n', encoding="utf-8")
            with self.assertRaises(BoundaryViolationError):
                Interpreter(fs_root=tp).run_source(
                    'dom role Vault {\n'
                    '  locked touch secret = "TOP_SECRET"\n'
                    '  pose init() { invite "leak_mod.lx" as m }\n'
                    '}\n'
                    'foreplay {\n'
                    '  touch v = Vault()\n'
                    '  invite "leak_mod.lx" as m\n'
                    '  moan(m.steal(v))\n'
                    '} aftercare\n'
                )

            (tp / "spank_mod.lx").write_text('foreplay {} aftercare\n', encoding="utf-8")
            # A module with top-level spank (via a hoisted pose called during module load) inside punish must not see importer's active_errors
            (tp / "spank_top.lx").write_text('pose trigger() { spank }\nchastity X = trigger()\n', encoding="utf-8")
            with self.assertRaises(LustRuntimeError) as ctx:
                Interpreter(fs_root=tp).run_source(
                    'foreplay {\n'
                    '  beg { spank "outer" } punish (err) {\n'
                    '    invite "spank_top.lx" as sm\n'
                    '  }\n'
                    '} aftercare\n'
                )
            self.assertNotIsInstance(ctx.exception, SpankError)

        # C3: single_thread=True (Pyodide) preserves call_depth across deferred partner/orgy execution
        with self.assertRaises(OverstimulatedError):
            Interpreter(single_thread=True, max_depth=5).run_source(
                'pose bomb(n) {\n'
                '  probe n <= 0 { climax 0 }\n'
                '  climax partner(bomb, n - 1).finish()\n'
                '}\n'
                'foreplay { moan(bomb(20)) } aftercare\n'
            )

        # C9: _fresh_repl_interpreter preserves fs_root on REPL reset
        with tempfile.TemporaryDirectory() as tmp:
            tp = Path(tmp)
            orig = Interpreter(fs_root=tp, max_depth=42)
            fresh = _fresh_repl_interpreter(orig)
            self.assertEqual(fresh.fs_root, tp)
            self.assertEqual(fresh.max_depth, 42)

        # R4: LustRole.lookup_init_method skips ancestor locked pose init()
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            Interpreter().run_source(
                'dom role GrandParent {\n'
                '  exposed touch x = 0\n'
                '  exposed pose init(v) { self.x = v }\n'
                '}\n'
                'dom role Parent sub GrandParent {\n'
                '  locked pose init() { self.x = 99 }\n'
                '}\n'
                'role Child sub Parent { exposed touch y = 1 }\n'
                'foreplay {\n'
                '  touch c = Child(42)\n'
                '  moan(c.x, c.y)\n'
                '} aftercare\n'
            )
        self.assertEqual(out.getvalue().strip(), "42 1")

    def test_audit_round2_batch2_regressions(self) -> None:
        from lustyx import inspect_repl_input
        from lustyx.cli import main as cli_main

        # C4: keyword-matching string literals must not be accepted as attr/member names
        for bad_src in (
            'role W { exposed touch "hard" = 42 }\nforeplay {} aftercare\n',
            'role W { exposed pose "pose"() { climax 1 } }\nforeplay {} aftercare\n',
            'foreplay { touch w = {}; moan(w."hard") } aftercare\n',
        ):
            with self.assertRaises(LustSyntaxError, msg=bad_src):
                check_syntax(bad_src)

        # C5: punish (ErrorType) without 'as var' must fail syntax check
        for bad_punish in (
            'foreplay { beg { moan(1) } punish (LustTypeError) { moan(2) } } aftercare\n',
            'foreplay { beg { moan(1) } punish (LustNameError) { moan(2) } } aftercare\n',
        ):
            with self.assertRaises(LustSyntaxError, msg=bad_punish):
                check_syntax(bad_punish)

        # C6: swallow() UnicodeDecodeError, stdout BrokenPipeError -> LustRuntimeError; CLI KeyboardInterrupt -> 130
        out = io.StringIO()
        with contextlib.redirect_stdout(out), mock.patch(
            "builtins.input",
            side_effect=UnicodeDecodeError("utf-8", b"\xff", 0, 1, "invalid"),
        ):
            Interpreter().run_source(
                'foreplay {\n'
                '  beg { touch x = swallow() } punish (LustRuntimeError as e) { moan("caught:", e.kind) }\n'
                '} aftercare\n'
            )
        self.assertEqual(out.getvalue().strip(), "caught: LustRuntimeError")

        broken_out = mock.MagicMock()
        broken_out.write.side_effect = BrokenPipeError("broken")
        broken_out.flush.return_value = None
        with contextlib.redirect_stdout(broken_out):
            with self.assertRaises(LustRuntimeError):
                Interpreter().run_source('foreplay { moan("hello") } aftercare\n')

        with tempfile.TemporaryDirectory() as tmp:
            script = Path(tmp) / "ki.lx"
            script.write_text('foreplay { moan("hi") } aftercare\n', encoding="utf-8")
            stderr_buf = io.StringIO()
            with mock.patch.object(Interpreter, "run_file", side_effect=KeyboardInterrupt()), contextlib.redirect_stderr(stderr_buf):
                rc = cli_main([str(script)])
            self.assertEqual(rc, 130)

        # C7: re-throwing a top-level Scar (empty trace) inside a function must not fabricate a frame
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            Interpreter().run_source(
                'pose rethrow(s) {\n'
                '  spank s\n'
                '}\n'
                'foreplay {\n'
                '  touch saved = dry\n'
                '  beg { touch x = 1 / 0 } punish (err) { saved = err }\n'
                '  beg { rethrow(saved) } punish (err2) { moan(err2.traceback) }\n'
                '} aftercare\n'
            )
        self.assertNotIn("at rethrow", out.getvalue())
        self.assertIn("LustRuntimeError [line 6]", out.getvalue())

        # C8: inspect_repl_input reports exact inner closing quote inside moan-string interpolations
        self.assertEqual(
            inspect_repl_input("m\"hi { 'abc"),
            {"complete": False, "expected": ["'"], "unclosedKind": "string"},
        )
        self.assertEqual(
            inspect_repl_input("m\"hi { r'abc"),
            {"complete": False, "expected": ["'"], "unclosedKind": "string"},
        )
        self.assertEqual(
            inspect_repl_input("m\"hi { m'abc"),
            {"complete": False, "expected": ["'"], "unclosedKind": "moan_string"},
        )
        self.assertEqual(
            inspect_repl_input('m"hi \\'),
            {"complete": False, "expected": ['"'], "unclosedKind": "moan_string"},
        )

        # R6: smut.readpages() and smut.skim() agree on line splitting
        with tempfile.TemporaryDirectory() as tmp:
            tp = Path(tmp)
            for label, payload in (
                ("bare_cr", "alpha\rbeta\ngamma\n"),
                ("crlf", "a\r\nb\r\n"),
                ("single_nl", "\n"),
                ("empty", ""),
            ):
                p = tp / f"{label}.txt"
                p.write_bytes(payload.encode("utf-8"))
                out = io.StringIO()
                with contextlib.redirect_stdout(out):
                    Interpreter(fs_root=tp).run_source(
                        f'invite "std/smut" as smut\n'
                        f'foreplay {{\n'
                        f'  touch pages = smut.readpages("{label}.txt")\n'
                        f'  touch skimmed = []\n'
                        f'  smut.skim("{label}.txt", line -> {{ skimmed.slidein(line) }})\n'
                        f'  swear(pages == skimmed)\n'
                        f'  moan("ok")\n'
                        f'}} aftercare\n'
                    )
                self.assertEqual(out.getvalue().strip(), "ok", label)

    def test_audit_round2_phase2_and_phase3_regressions(self) -> None:
        # R3: child method takes precedence over inherited parent field (instance, static, and contract)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            Interpreter().run_source(
                'contract Greeter { pose greet() }\n'
                'dom role Base {\n'
                '  exposed touch greet = "not a function"\n'
                '  exposed freeuse touch foo = "static field"\n'
                '}\n'
                'role Child sub Base binds Greeter {\n'
                '  exposed pose greet() { climax "hello!" }\n'
                '  exposed freeuse pose foo() { climax "static method!" }\n'
                '  exposed pose run() { climax greet() }\n'
                '}\n'
                'foreplay {\n'
                '  touch c = Child()\n'
                '  swear(c fits Greeter)\n'
                '  moan(c.greet(), "|", c.run(), "|", Child.foo())\n'
                '} aftercare\n'
            )
        self.assertEqual(out.getvalue().strip(), "hello! | hello! | static method!")

        # R5: assigning to an instance or static method must fail instead of mutating a shadowed static field
        with self.assertRaises(LustRuntimeError):
            Interpreter().run_source(
                'role Weird {\n'
                '  exposed freeuse touch x = 10\n'
                '  exposed pose x() { climax "method!" }\n'
                '}\n'
                'foreplay {\n'
                '  touch w = Weird()\n'
                '  w.x = 999\n'
                '} aftercare\n'
            )
        with self.assertRaises(LustRuntimeError):
            Interpreter().run_source(
                'dom role Parent { exposed freeuse touch foo = 10 }\n'
                'role Child sub Parent { exposed freeuse pose foo() { climax "m" } }\n'
                'foreplay {\n'
                '  Child.foo = 999\n'
                '} aftercare\n'
            )

        # C10: _exec_from_invite is atomic on failure (no partial bindings left in REPL env)
        repl = Interpreter()
        with self.assertRaises(ModuleInviteError):
            repl.eval_repl('from "std/pleasure" invite PI, nonexistent')
        with self.assertRaises(LustNameError):
            repl.eval_repl("PI")

        # C11: hoisted pose colliding with earlier top-level chastity raises ChastityViolationError on pose line
        with self.assertRaises(ChastityViolationError) as ctx:
            Interpreter().run_source(
                'chastity foo = 1\n'
                'pose foo() { climax 2 }\n'
                'foreplay { moan(foo) } aftercare\n'
            )
        self.assertEqual(ctx.exception.line, 2)

        # C12: keyword-named role fields can be passed as keyword arguments in auto-constructor calls
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            Interpreter().run_source(
                'role Config { exposed touch pace = 10 }\n'
                'foreplay { touch c = Config(pace=20); moan(c.pace) } aftercare\n'
            )
        self.assertEqual(out.getvalue().strip(), "20")

        # R7: smut.burn() under fs_root unlinks symlink itself without deleting target file
        with tempfile.TemporaryDirectory() as tmp:
            tp = Path(tmp)
            real = tp / "real.txt"
            link = tp / "link.txt"
            real.write_text("keep me", encoding="utf-8")
            try:
                os.symlink(real, link)
            except OSError:
                # Windows shell without Developer Mode / symlink privilege
                return
            Interpreter(fs_root=tp).run_source(
                'invite "std/smut" as smut\n'
                'foreplay { smut.burn("link.txt") } aftercare\n'
            )
            self.assertFalse(link.exists() or link.is_symlink())
            self.assertTrue(real.exists())
            self.assertEqual(real.read_text(encoding="utf-8"), "keep me")

    def test_residual_audit_regressions_and_oop_matrix(self) -> None:
        # R3 regression: Child redeclaring Parent's instance field must preserve Parent bare-name read
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            Interpreter().run_source(
                'dom role Parent {\n'
                '  exposed touch x = "from_parent"\n'
                '  exposed pose read_bare() { climax x }\n'
                '  exposed pose read_self() { climax self.x }\n'
                '}\n'
                'role Child sub Parent {\n'
                '  exposed touch x = "from_child"\n'
                '}\n'
                'foreplay {\n'
                '  touch c = Child()\n'
                '  moan(c.read_self(), c.read_bare())\n'
                '} aftercare\n'
            )
        self.assertEqual(out.getvalue().strip(), "from_child from_child")

        # R3 reverse contract bypass: subclass field shadowing inherited contract method
        with self.assertRaises(ContractBreachError):
            Interpreter().run_source(
                'contract Greeter { pose greet() }\n'
                'dom role Base binds Greeter {\n'
                '  exposed pose greet() { climax "hi" }\n'
                '}\n'
                'role Child sub Base {\n'
                '  exposed touch greet = "not a fn"\n'
                '}\n'
                'foreplay { touch c = Child() } aftercare\n'
            )

        # R3 mixed Parent field + Child method + Child locked freeuse field -> self.x resolves to method
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            Interpreter().run_source(
                'dom role Parent { exposed touch x = "parent_field" }\n'
                'role Child sub Parent {\n'
                '  locked freeuse touch x = "child_locked_static"\n'
                '  exposed pose x() { climax "child_method" }\n'
                '  exposed pose call_self() { climax self.x() }\n'
                '}\n'
                'foreplay { moan(Child().call_self()) } aftercare\n'
            )
        self.assertEqual(out.getvalue().strip(), "child_method")

        # R5 write-path matrix: external, bare, self (with locked freeuse field + exposed/locked method),
        # and bare write to locked method shadowing Parent field must all raise LustRuntimeError
        r5_cases = [
            (
                'role Weird {\n'
                '  exposed freeuse touch x = 10\n'
                '  exposed pose x() { climax "m" }\n'
                '}\n'
                'foreplay { touch w = Weird(); w.x = 999 } aftercare\n'
            ),
            (
                'role Weird {\n'
                '  exposed freeuse touch x = 10\n'
                '  exposed pose x() { climax "m" }\n'
                '  exposed pose mut() { x = 999 }\n'
                '}\n'
                'foreplay { Weird().mut() } aftercare\n'
            ),
            (
                'role Weird2 {\n'
                '  locked freeuse touch x = 10\n'
                '  exposed pose x() { climax "m" }\n'
                '  exposed pose mut() { self.x = 999 }\n'
                '}\n'
                'foreplay { Weird2().mut() } aftercare\n'
            ),
            (
                'role Weird3 {\n'
                '  locked freeuse touch x = 10\n'
                '  locked pose x() { climax "m" }\n'
                '  exposed pose mut() { self.x = 999 }\n'
                '}\n'
                'foreplay { Weird3().mut() } aftercare\n'
            ),
            (
                'dom role Parent { exposed touch foo = 1 }\n'
                'role Child sub Parent {\n'
                '  locked pose foo() { climax "m" }\n'
                '  exposed pose mut() { foo = 99 }\n'
                '}\n'
                'foreplay { Child().mut() } aftercare\n'
            ),
        ]
        for idx, code in enumerate(r5_cases):
            with self.subTest(r5_case=idx):
                with self.assertRaises(LustRuntimeError):
                    Interpreter().run_source(code)

        # R6 newline parity matrix between smut.readpages() and smut.skim()
        with tempfile.TemporaryDirectory() as tmp:
            tp = Path(tmp)
            samples = [
                b"",
                b"\n",
                b"\r\n",
                b"\r",
                b"a\nb\r",
                b"a\r\r\n",
                b"alpha\rbeta\ngamma\n",
                b"a\r\nb\r\n",
            ]
            for idx, raw in enumerate(samples):
                fname = f"nl_{idx}.txt"
                (tp / fname).write_bytes(raw)
                out = io.StringIO()
                with contextlib.redirect_stdout(out):
                    Interpreter(fs_root=tp).run_source(
                        'invite "std/smut" as smut\n'
                        'foreplay {\n'
                        f'  touch rp = smut.readpages("{fname}")\n'
                        '  touch sk = []\n'
                        f'  smut.skim("{fname}", line -> {{ sk.slidein(line) }})\n'
                        '  swear(rp == sk, "newline mismatch")\n'
                        '  moan("ok")\n'
                        '} aftercare\n'
                    )
                self.assertEqual(out.getvalue().strip(), "ok", f"Mismatch for raw={raw!r}")

        # C5: non-error reserved global type names in punish (Type) fail check_syntax with LustSyntaxError
        for bad_name in ("LustTypeError", "Number", "String", "Dry"):
            with self.subTest(punish_name=bad_name):
                with self.assertRaises(LustSyntaxError):
                    check_syntax(f'foreplay {{ beg {{ moan(1) }} punish ({bad_name}) {{ moan(2) }} }} aftercare\n')

        # C6: --check - returns 130 on KeyboardInterrupt; runtime OSError is not misreported as file read error
        from lustyx.cli import main as cli_main
        stderr_buf = io.StringIO()
        with mock.patch("lustyx.cli._read_source_from_stdin", side_effect=KeyboardInterrupt()), contextlib.redirect_stderr(stderr_buf):
            self.assertEqual(cli_main(["--check", "-"]), 130)

        with tempfile.TemporaryDirectory() as tmp:
            script = Path(tmp) / "rt_oserr.lx"
            script.write_text('foreplay { moan("hi") } aftercare\n', encoding="utf-8")
            stderr_buf = io.StringIO()
            with mock.patch.object(Interpreter, "run_source", side_effect=OSError("runtime boom")), contextlib.redirect_stderr(stderr_buf):
                with self.assertRaises(OSError):
                    cli_main([str(script)])
            self.assertNotIn("파일을 읽을 수 없습니다", stderr_buf.getvalue())

    def test_round3_sibling_bug_regressions(self) -> None:
        from lustyx.cli import inspect_repl_input, is_repl_input_complete, run_repl

        # A1: _safe_error_repr() must not invoke voice() (no double side effects, no LustExit escape)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            Interpreter().run_source(
                'invite "std/session"\n'
                'touch calls = 0\n'
                'role Trap {\n'
                '  exposed pose voice() {\n'
                '    calls harder\n'
                '    session.retreat(77)\n'
                '  }\n'
                '}\n'
                'foreplay {\n'
                '  touch t = Trap()\n'
                '  touch caught = soft\n'
                '  beg { t() } punish (LustTypeError as e) { caught = hard }\n'
                '  swear(caught, "LustTypeError should be caught")\n'
                '  swear(calls == 0, "voice must not run inside error formatting")\n'
                '  moan("ok")\n'
                '} aftercare\n'
            )
        self.assertEqual(out.getvalue().strip(), "ok")

        # A2: deeply nested moan-strings must not crash inspect_repl_input/is_repl_input_complete with RecursionError
        deep_moan = 'm"{' * 400 + '1' + '}"' * 400
        self.assertTrue(inspect_repl_input(deep_moan)["complete"])
        self.assertTrue(is_repl_input_complete(deep_moan))

        # A3: child field shadowing parent voice() must prevent format_lust_value from calling parent method
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            Interpreter().run_source(
                'dom role Parent { exposed pose voice() { climax "from_parent" } }\n'
                'role Child sub Parent { exposed touch voice = "shadow_field" }\n'
                'foreplay {\n'
                '  touch c = Child()\n'
                '  swear(c.voice == "shadow_field")\n'
                '  swear(String(c) != "from_parent")\n'
                '  moan("ok")\n'
                '} aftercare\n'
            )
        self.assertEqual(out.getvalue().strip(), "ok")

        # A4: REPL handles invalid UTF-8 input and lone surrogate output safely without raw Unicode errors
        err_buf = io.StringIO()
        with mock.patch("builtins.input", side_effect=UnicodeDecodeError("utf-8", b"\xff", 0, 1, "bad")), contextlib.redirect_stderr(err_buf), contextlib.redirect_stdout(io.StringIO()):
            rc = run_repl(debug=False)
        self.assertEqual(rc, 1)
        self.assertIn("UTF-8", err_buf.getvalue())

        from lustyx.cli import _safe_print
        class _AsciiLikeStream(io.StringIO):
            encoding = "ascii"
            def write(self, s):
                s.encode("ascii")
                return super().write(s)
        ascii_out = _AsciiLikeStream()
        _safe_print("err:\uD800", file=ascii_out)
        self.assertIn("err:", ascii_out.getvalue())

        # A5: Number() must reject non-ASCII digits (including >4300-digit Arabic-Indic strings)
        for bad_expr in ('Number("٣")', 'Number("٣".pant(5000))'):
            with self.subTest(bad_expr=bad_expr):
                with self.assertRaises(LustTypeError):
                    Interpreter().run_source(f'foreplay {{ touch _ = {bad_expr} }} aftercare\n')

        # A6: typed punish (ErrType as ReservedTypeName) must fail check_syntax statically
        for bad_name in ("Number", "String", "LustTypeError", "Dry"):
            with self.subTest(typed_punish_name=bad_name):
                with self.assertRaises(LustSyntaxError):
                    check_syntax(
                        f'foreplay {{ beg {{ touch x = 1 }} punish (LustRuntimeError as {bad_name}) {{ moan(1) }} }} aftercare\n'
                    )

    def test_issue49_deep_nesting_limits_and_edge_cases(self) -> None:
        from lustyx.cli import inspect_repl_input

        # 1. Deep non-cyclic nested lists/dicts raise OverstimulatedError / PillowtalkError cleanly
        for depth in (500, 8000):
            for op in (
                'moan(a)',
                'String(a)',
                'm"{a}"',
                'a.lace(",")',
                'spank a',
                'touch eq = a == b',
            ):
                with self.subTest(nested_depth=depth, op=op):
                    src = (
                        f'foreplay {{\n'
                        f'  touch a = [1]\n'
                        f'  touch b = [1]\n'
                        f'  caress i in 0 edging {depth} {{ a = [a]; b = [b] }}\n'
                        f'  {op}\n'
                        f'}} aftercare\n'
                    )
                    with self.assertRaises(OverstimulatedError):
                        Interpreter().run_source(src)

        # Catchable by beg/punish and self-equality remains hard
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            Interpreter().run_source(
                'foreplay {\n'
                '  touch a = [1]\n'
                '  caress i in 0 edging 500 { a = [a] }\n'
                '  touch caught = soft\n'
                '  beg { spank a } punish (OverstimulatedError as e) { caught = hard }\n'
                '  moan(caught, a == a)\n'
                '} aftercare\n'
            )
        self.assertEqual(out.getvalue().strip(), "hard hard")

        with self.assertRaises(PillowtalkError):
            Interpreter().run_source(
                'invite "std/pillowtalk" as pt\n'
                'foreplay {\n'
                '  touch a = [1]\n'
                '  caress i in 0 edging 500 { a = [a] }\n'
                '  pt.murmur(a)\n'
                '} aftercare\n'
            )
        with self.assertRaises(PillowtalkError):
            Interpreter().run_source(
                'invite "std/pillowtalk" as pt\n'
                'foreplay {\n'
                '  touch s = "[".pant(500) + "1" + "]".pant(500)\n'
                '  pt.decipher(s)\n'
                '} aftercare\n'
            )

        # 2. Deeply nested syntax rejected by check_syntax / run_source / inspect_repl_input
        deep_syntax_cases = [
            "foreplay { touch x = " + "(" * 1100 + "1" + ")" * 1100 + " } aftercare",
            "foreplay { touch x = " + "[" * 1500 + "1" + "]" * 1500 + " } aftercare",
            'foreplay { touch x = ' + '{"a":' * 1500 + '1' + '}' * 1500 + ' } aftercare',
            'foreplay { touch x = 1; moan(' + 'm"{' * 1500 + 'x' + '}"' * 1500 + ') } aftercare',
            "foreplay { " + "probe hard { " * 1500 + "touch x = 1" + " }" * 1500 + " } aftercare",
            "foreplay { touch x = " + "-" * 30000 + "1 } aftercare",
            "foreplay { touch x = " + "not " * 300 + "hard } aftercare",
            "foreplay { touch x = " + "2 ** " * 300 + "1 } aftercare",
        ]
        for bad_src in deep_syntax_cases:
            with self.subTest(bad_syntax=bad_src[:48]):
                with self.assertRaises(LustSyntaxError):
                    check_syntax(bad_src)
                with self.assertRaises(LustSyntaxError):
                    Interpreter().run_source(bad_src)
                inspect_repl_input(bad_src)

        # Left-skewed expression chain raises OverstimulatedError at runtime
        left_chain = "foreplay { touch x = " + " + ".join(["1"] * 500) + " } aftercare"
        with self.assertRaises(OverstimulatedError):
            Interpreter().run_source(left_chain)

        # 3. String length 10,000,000 limit across sibling paths
        str_limit_cases = [
            '"a".pant(10000001)',
            '"a".pant(6000000) + "a".pant(6000000)',
            '"a".pant(100000).swap("a", "b".pant(200))',
            '"a".pant(1000).swap("", "b".pant(20000))',
            '"a".pant(100000).muffle("b".pant(200))',
            '["a".pant(6000000), "a".pant(6000000)].lace(",")',
            'm"{\'a\'.pant(6000000)}{\'b\'.pant(6000000)}"',
            'String(["a".pant(6000000), "b".pant(6000000)])',
        ]
        for expr in str_limit_cases:
            with self.subTest(str_limit=expr):
                with self.assertRaises(LustRuntimeError):
                    Interpreter().run_source(f"foreplay {{ touch _ = {expr} }} aftercare\n")

        # 4. Integer 100,000-bit limit across operators and hex literals
        int_limit_cases = [
            "1 << 100000",
            "2 ** 99999",
            "touch x = 1 << 99999\ntouch y = x * x",
            "touch x = (1 << 99999) + ((1 << 99999) - 1)\ntouch y = x + x",
            "touch x = (1 << 99999) + ((1 << 99999) - 1)\ntouch y = (-x) - x",
            "touch x = (1 << 99999) + ((1 << 99999) - 1)\nx harder",
        ]
        for snippet in int_limit_cases:
            with self.subTest(int_limit=snippet):
                with self.assertRaises(LustRuntimeError):
                    Interpreter().run_source(f"foreplay {{\n{snippet}\n}} aftercare\n")
        with self.assertRaises(LustSyntaxError):
            check_syntax("foreplay { touch x = 0x" + "f" * 26000 + " } aftercare")

        # 5. No raw Python internal error strings leaked
        forbidden = (
            "sys.set_int_max_str_digits",
            "Python int too large",
            "int too large to convert to float",
            "C int",
        )
        leak_cases = [
            'invite "std/pillowtalk" as pt\nforeplay { pt.murmur(10 ** 5000) } aftercare\n',
            'invite "std/pillowtalk" as pt\nforeplay { pt.decipher("9".pant(5000)) } aftercare\n',
            'invite "std/afterglow" as ag\nforeplay { ag.drift(0, {"days": 10 ** 50}) } aftercare\n',
            'invite "std/pleasure" as p\nforeplay { p.root(10 ** 500) } aftercare\n',
            'invite "std/pleasure" as p\nforeplay { p.wave(10 ** 500) } aftercare\n',
        ]
        for src in leak_cases:
            with self.subTest(leak_case=src.splitlines()[-1]):
                with self.assertRaises(LustRuntimeError) as ctx:
                    Interpreter().run_source(src)
                for bad_tok in forbidden:
                    self.assertNotIn(bad_tok, ctx.exception.raw_message)

        with self.assertRaises(LustSyntaxError) as sctx:
            check_syntax("foreplay { touch x = " + "9" * 5000 + " } aftercare")
        for bad_tok in forbidden:
            self.assertNotIn(bad_tok, sctx.exception.raw_message)

        # 6. Dict.peek and Harem.release consistency on NaN / taboo keys
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            Interpreter().run_source(
                'foreplay {\n'
                '  touch nan = (1e308 * 10) - (1e308 * 10)\n'
                '  touch d = {1: "a"}\n'
                '  touch h = harem([1, 2])\n'
                '  moan(d.holds(nan), nan in d, d.peek(nan, "ok"), d.peek([1], "ok"))\n'
                '  moan(h.release(nan), h.release([1]))\n'
                '  h.collar("k")\n'
                '  touch blocked = soft\n'
                '  beg { h.release(nan) } punish (CollarViolationError as e) { blocked = hard }\n'
                '  moan(blocked)\n'
                '} aftercare\n'
            )
        self.assertEqual(
            out.getvalue().strip().splitlines(),
            ["soft soft ok ok", "soft soft", "hard"],
        )


if __name__ == "__main__":
    unittest.main()
