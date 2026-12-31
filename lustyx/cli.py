from __future__ import annotations

import argparse
from pathlib import Path
import sys
import time
from typing import Optional

from . import __version__
from .errors import LustError, LustExit
from .i18n import SUPPORTED_LANGS, msg, normalize_lang, set_lang
from .interpreter import Interpreter
from .lexer import _scan_non_code_span
from .parser import check_syntax


# =============================================================================
# 6. Syntax Check, Interactive REPL & CLI
# =============================================================================


REPL_HELP_TEXT = """\
Lustyx (.lx) v0.1 REPL 도움말
----------------------------------
REPL 명령어:
  help, .help     이 도움말 표시
  reset, .reset   REPL 세션(변수·함수) 초기화
  exit, quit      REPL 종료 (웹: 세션 초기화, CLI: Ctrl+C 두 번 / Ctrl+D 가능)

자주 쓰는 문법 요약:
  touch x = 10            변수 선언      chastity C = 3.14       상수 선언
  hard / soft / dry       불리언 / Null  "str" / r"raw"          일반 · Raw 문자열
  m"값: {x}"              문자열 보간    cond ? a : b            삼항 조건
  x in arr / x not in d   포함 검사      7 ~/ 2 / (a & b)        정수 몫 · 비트 연산
  harem([1, 2, 2])        하렘(Harem)    swear(cond, "msg")      단언(assert)
  moan(x)                 표준 출력      whisper(x) / whimper(x) 디버그 / 에러 출력
  probe cond { ... }      조건문         fantasy x { scene ... } 값 분기 매칭
  caress x in 1 till 5 { ... }           반복문 (범위: edging / till / pace, 시작 생략=0)
  pose f(a, b = 1) { climax a + b }      함수(포지션) · 키워드 인자 · 람다(x -> x * 2)
  dom role / role / sub / contract       객체지향 (obey, freeuse, master, voice)
  cuffs() / partner(...) / orgy(2)       동시성 (웹 Pyodide 지연 실행 자동 폴백)
  invite "std/pleasure" as p             표준 모듈 (pleasure, afterglow, pillowtalk, smut, session)

팁: 괄호({} () []), 문자열, moan-string, 블록 주석(/* ... */)이 열려 있으면
    자동으로 여러 줄 입력(... )으로 이어집니다."""


REPL_HELP_TEXT_EN = """\
Lustyx (.lx) v0.1 REPL Help
----------------------------------
REPL commands:
  help, .help     Show this help message
  reset, .reset   Reset REPL session (variables & functions)
  exit, quit      Exit REPL (Web: resets session, CLI: Ctrl+C twice / Ctrl+D supported)

Quick syntax reference:
  touch x = 10            Variable       chastity C = 3.14       Constant
  hard / soft / dry       Bool / Null    "str" / r"raw"          Regular / Raw string
  m"val: {x}"             Interpolation  cond ? a : b            Ternary expression
  x in arr / x not in d   Membership     7 ~/ 2 / (a & b)        Floor div / Bitwise ops
  harem([1, 2, 2])        Harem (Set)    swear(cond, "msg")      Assertion
  moan(x)                 stdout         whisper(x) / whimper(x) Debug / stderr output
  probe cond { ... }      Conditional    fantasy x { scene ... } Value match switch
  caress x in 1 till 5 { ... }           Loop (ranges: edging / till / pace, default start=0)
  pose f(a, b = 1) { climax a + b }      Function (pose), kwargs, lambda (x -> x * 2)
  dom role / role / sub / contract       OOP (obey, freeuse, master, voice)
  cuffs() / partner(...) / orgy(2)       Concurrency (auto-deferred fallback on Pyodide)
  invite "std/pleasure" as p             Stdlib (pleasure, afterglow, pillowtalk, smut, session)

Tip: Unclosed brackets ({} () []), strings, moan-strings, or block comments (/* ... */)
     automatically continue on multi-line input (... )."""


def get_repl_help_text() -> str:
    """현재 언어 설정에 맞는 REPL 도움말 문자열을 반환합니다."""
    return msg(REPL_HELP_TEXT, REPL_HELP_TEXT_EN)


def _safe_print(text: object, *, file=None) -> None:
    stream = sys.stdout if file is None else file
    out = str(text)
    try:
        print(out, file=stream)
    except UnicodeEncodeError:
        enc = getattr(stream, "encoding", None) or "utf-8"
        safe = out.encode(enc, errors="replace").decode(enc, errors="replace")
        print(safe, file=stream)


def inspect_repl_input(source: str) -> dict[str, object]:
    """괄호({} () []), 문자열, moan-string, 블록 주석(/* ... */)의 열림 상태를 상세 반환합니다."""
    n = len(source)
    i = 0
    depth = 0
    closer_map = {"(": ")", "[": "]", "{": "}"}
    closers: list[str] = []
    try:
        while i < n:
            span = _scan_non_code_span(source, i)
            if span is not None:
                next_pos, err_kind = span
                if err_kind:
                    if err_kind == "depth":
                        return {"complete": True, "expected": [], "unclosedKind": None}
                    if err_kind in ("str", "escape"):
                        ch_at = source[next_pos] if next_pos < n else ""
                        quote = source[next_pos + 1] if ch_at in ("r", "R", "m") and next_pos + 1 < n else ch_at
                        unclosed = "moan_string" if ch_at == "m" else "string"
                        return {"complete": False, "expected": [quote], "unclosedKind": unclosed}
                    if err_kind == "moan":
                        quote = source[next_pos + 1] if next_pos + 1 < n else '"'
                        return {"complete": False, "expected": [quote], "unclosedKind": "moan_string"}
                    if err_kind == "expr":
                        return {"complete": False, "expected": ["}"], "unclosedKind": "moan_expr"}
                    if err_kind == "comment":
                        return {"complete": False, "expected": ["*/"], "unclosedKind": "comment"}
                    return {"complete": False, "expected": [], "unclosedKind": err_kind}
                i = next_pos
                continue
            ch = source[i]
            if ch in closer_map:
                depth += 1
                closers.append(closer_map[ch])
            elif ch in ")]}":
                depth -= 1
                if closers and closers[-1] == ch:
                    closers.pop()
                elif ch in closers:
                    idx = len(closers) - 1 - closers[::-1].index(ch)
                    del closers[idx]
            i += 1
    except RecursionError:
        return {"complete": True, "expected": [], "unclosedKind": None}
    if depth > 0:
        return {"complete": False, "expected": list(reversed(closers)), "unclosedKind": "bracket"}
    return {"complete": True, "expected": [], "unclosedKind": None}


def is_repl_input_complete(source: str) -> bool:
    """괄호({} () []), 문자열, moan-string, 블록 주석(/* ... */)이 모두 닫혔는지 판별합니다."""
    return bool(inspect_repl_input(source)["complete"])


def _fresh_repl_interpreter(prev: Interpreter) -> Interpreter:
    """기존 REPL 실행 옵션을 유지한 채 새 Interpreter 인스턴스를 생성합니다."""
    return Interpreter(
        debug=prev.debug,
        max_thrust=prev.max_thrust,
        max_depth=prev.max_depth,
        max_range=prev.max_range,
        script_args=list(prev.script_args),
        single_thread=prev.single_thread,
        fs_root=prev.fs_root,
    )


_REPL_INTERRUPT_DEBOUNCE_SEC = 0.35
_REPL_EXIT_CONFIRM_MIN_SEC = 0.15
_REPL_WIN_EOF_GRACE_SEC = 0.02


def _is_interactive_stdin() -> bool:
    isatty = getattr(sys.stdin, "isatty", None)
    return bool(callable(isatty) and isatty())


def _monotonic() -> float:
    return time.monotonic()


def _sleep_brief(secs: float) -> None:
    time.sleep(secs)


def run_repl(debug: bool = True, interp: Optional[Interpreter] = None) -> int:
    """대화형 Lustyx REPL을 실행합니다."""
    if interp is None:
        interp = Interpreter(debug=debug)
    print(f"Lustyx (.lx) {__version__} Interactive REPL")
    print(
        msg(
            "도움말은 'help', 세션 초기화는 'reset', 종료하려면 'exit' 또는 'quit'을 입력하세요.\n",
            "Type 'help' for assistance, 'reset' to clear the session, or 'exit' / 'quit' to leave.\n",
        )
    )

    buffer: list[str] = []
    last_cancel_at: Optional[float] = None
    last_interrupt_at: Optional[float] = None
    exit_armed = False
    exit_armed_at = 0.0

    def _handle_interrupt() -> bool:
        nonlocal last_cancel_at, last_interrupt_at, exit_armed, exit_armed_at
        now = _monotonic()
        last_interrupt_at = now
        if buffer:
            buffer.clear()
            exit_armed = False
            last_cancel_at = now
            print(msg("\n입력 버퍼를 취소했습니다.", "\nInput cancelled."))
            return False
        if last_cancel_at is not None and (now - last_cancel_at) < _REPL_INTERRUPT_DEBOUNCE_SEC:
            return False
        if exit_armed:
            if (now - exit_armed_at) < _REPL_EXIT_CONFIRM_MIN_SEC:
                return False
            print(msg("\nREPL을 종료합니다.", "\nExiting REPL."))
            return True
        exit_armed = True
        exit_armed_at = now
        print(
            msg(
                "\n종료하려면 Ctrl+C를 한 번 더 누르거나 'exit'를 입력하세요.",
                "\nPress Ctrl+C again or type 'exit' to exit REPL.",
            )
        )
        return False

    while True:
        try:
            try:
                line = input("... " if buffer else "lx> ")
            except KeyboardInterrupt:
                if _handle_interrupt():
                    return 0
                continue
            except EOFError:
                if _is_interactive_stdin():
                    if last_interrupt_at is not None and (_monotonic() - last_interrupt_at) < _REPL_INTERRUPT_DEBOUNCE_SEC:
                        last_interrupt_at = None
                        continue
                    if sys.platform == "win32":
                        try:
                            _sleep_brief(_REPL_WIN_EOF_GRACE_SEC)
                        except KeyboardInterrupt:
                            if _handle_interrupt():
                                return 0
                            continue
                print(msg("\nREPL을 종료합니다.", "\nExiting REPL."))
                return 0
            except UnicodeDecodeError:
                _safe_print(
                    msg(
                        "표준 입력을 읽을 수 없습니다 (유효하지 않은 UTF-8).",
                        "Failed to read stdin (invalid UTF-8).",
                    ),
                    file=sys.stderr,
                )
                return 1
        except KeyboardInterrupt:
            if _handle_interrupt():
                return 0
            continue

        exit_armed = False
        last_cancel_at = None
        last_interrupt_at = None

        if not buffer:
            cmd = line.strip()
            if cmd in ("help", ".help"):
                print(get_repl_help_text())
                continue
            if cmd in ("reset", ".reset"):
                interp = _fresh_repl_interpreter(interp)
                print(msg("REPL 세션이 초기화되었습니다.", "REPL session has been reset."))
                continue
            if cmd in ("exit", "quit", ".exit", ".quit"):
                print(msg("애프터케어 완료. REPL을 종료합니다.", "Aftercare complete. Exiting REPL."))
                return 0

        buffer.append(line)
        code = "\n".join(buffer)
        if is_repl_input_complete(code):
            buffer.clear()
            if not code.strip():
                continue
            try:
                evaluated = interp.eval_repl(code, filename="<repl>")
                if evaluated is not None:
                    val_str, val_type = evaluated
                    _safe_print(f"=> {val_str} ({val_type})")
            except KeyboardInterrupt:
                now = _monotonic()
                exit_armed = False
                last_cancel_at = now
                last_interrupt_at = now
                print(
                    msg("\n[중단] 실행이 취소되었습니다.", "\n[Interrupted] Execution cancelled."),
                    file=sys.stderr,
                )
            except LustExit as exc:
                return exc.code
            except LustError as err:
                _safe_print(msg(f"[에러] {err}", f"[Error] {err}"), file=sys.stderr)


def _ensure_utf8_stdio() -> None:
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8")
            except Exception:
                pass


def _read_source_from_stdin() -> str:
    src = sys.stdin.read()
    return src[1:] if src.startswith("\ufeff") else src


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="lustyx" if Path(sys.argv[0]).name == "__main__.py" else None,
        add_help=False,
        allow_abbrev=False,
        formatter_class=argparse.RawDescriptionHelpFormatter,
        description=msg(
            f"Lustyx (.lx) {__version__} — 트리 워킹 인터프리터",
            f"Lustyx (.lx) {__version__} — Tree-walking interpreter",
        ),
        epilog=msg(
            "실행 예시:\n"
            "  %(prog)s                              대화형 REPL 시작 (기본 동작)\n"
            "  %(prog)s hello.lx                     .lx 스크립트 파일 실행\n"
            "  %(prog)s script.lx arg1 arg2          스크립트에 CLI 인자(session.args()) 전달\n"
            "  %(prog)s -                            표준 입력(stdin)에서 코드 실행\n"
            "  %(prog)s -i hello.lx                  파일 실행 후 상태를 유지한 채 REPL 진입\n"
            "  %(prog)s -q hello.lx                  whisper() 디버그 로그 비활성화\n"
            "  %(prog)s --no-limits heavy.lx         thrust/range/재귀 상한 완화 실행\n"
            "  %(prog)s --check demo.lx              실행 없이 문법(렉싱·파싱)만 검사\n"
            "  %(prog)s --lang en hello.lx           영어 메시지 모드로 실행\n"
            "  %(prog)s -V                           버전 정보 출력",
            "Examples:\n"
            "  %(prog)s                              Start interactive REPL (default)\n"
            "  %(prog)s hello.lx                     Run a .lx script file\n"
            "  %(prog)s script.lx arg1 arg2          Pass CLI arguments (session.args())\n"
            "  %(prog)s -                            Execute code from stdin\n"
            "  %(prog)s -i hello.lx                  Enter REPL after executing file\n"
            "  %(prog)s -q hello.lx                  Disable whisper() debug logs\n"
            "  %(prog)s --no-limits heavy.lx         Relax thrust/range/recursion limits\n"
            "  %(prog)s --check demo.lx              Check syntax (lexing/parsing) only\n"
            "  %(prog)s --lang en hello.lx           Run with English error/CLI messages\n"
            "  %(prog)s -V                           Show version and exit",
        ),
    )
    parser.add_argument(
        "file",
        nargs="?",
        help=msg(
            "실행할 .lx 소스 파일 경로 ('-' 지정 시 stdin 실행, 생략 시 REPL)",
            "Path to .lx source file ('-' for stdin, omit for REPL)",
        ),
    )
    parser.add_argument(
        "script_args",
        nargs=argparse.REMAINDER,
        help=msg(
            "스크립트에 전달할 CLI 인자 (session.args())",
            "CLI arguments passed to the script (session.args())",
        ),
    )
    parser.add_argument(
        "-h",
        "--help",
        action="help",
        default=argparse.SUPPRESS,
        help=msg("도움말 표시 후 종료", "Show this help message and exit"),
    )
    parser.add_argument(
        "-V",
        "--version",
        action="version",
        version=f"Lustyx {__version__}",
        help=msg("버전 정보 출력 후 종료", "Show version info and exit"),
    )
    parser.add_argument(
        "-i",
        "--inspect",
        action="store_true",
        help=msg(
            "스크립트 실행 후 상태를 유지한 채 REPL 진입",
            "Enter interactive REPL after running the script",
        ),
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help=msg(
            "실행 없이 문법(렉싱·파싱)만 검사",
            "Check syntax (lexing and parsing) without executing",
        ),
    )
    parser.add_argument(
        "-q",
        "--quiet",
        action="store_true",
        help=msg("whisper() 디버그 로그 비활성화", "Disable whisper() debug output"),
    )
    parser.add_argument(
        "--repl",
        action="store_true",
        help=msg("대화형 REPL 모드 명시 시작", "Explicitly start interactive REPL mode"),
    )
    parser.add_argument(
        "--lang",
        choices=SUPPORTED_LANGS,
        default=None,
        help=msg(
            "에러 및 CLI 출력 언어 선택 (ko 또는 en, 미지정 시 LUSTYX_LANG/ko)",
            "Output language for errors and CLI (ko or en; defaults to LUSTYX_LANG or ko)",
        ),
    )
    parser.add_argument(
        "--max-thrust",
        type=int,
        default=None,
        metavar="N",
        help=msg(
            "thrust/caress 루프 최대 반복 횟수 (0은 무제한)",
            "Max iterations for thrust/caress loops (0 for unlimited)",
        ),
    )
    parser.add_argument(
        "--max-depth",
        type=int,
        default=None,
        metavar="N",
        help=msg(
            f"최대 호출 깊이 (1~{Interpreter.MAX_ALLOWED_CALL_DEPTH})",
            f"Max call depth (1-{Interpreter.MAX_ALLOWED_CALL_DEPTH})",
        ),
    )
    parser.add_argument(
        "--max-range",
        type=int,
        default=None,
        metavar="N",
        help=msg(
            "범위 리스트 최대 원소 수 (0은 무제한)",
            "Max elements in a range list (0 for unlimited)",
        ),
    )
    parser.add_argument(
        "--no-limits",
        action="store_true",
        help=msg(
            f"thrust/range 무제한(0), 호출 깊이 {Interpreter.MAX_ALLOWED_CALL_DEPTH}으로 완화",
            f"Relax limits: unlimited thrust/range (0) and max depth {Interpreter.MAX_ALLOWED_CALL_DEPTH}",
        ),
    )
    return parser


def _split_cli_double_dash(raw_argv: list[str]) -> tuple[list[str], Optional[list[str]]]:
    opts_with_value = {"--max-thrust", "--max-depth", "--max-range", "--lang"}
    i = 0
    while i < len(raw_argv):
        tok = raw_argv[i]
        if tok == "--":
            return raw_argv[:i], raw_argv[i + 1 :]
        if tok in opts_with_value:
            i += 2
            continue
        if tok.startswith("-") and tok != "-":
            i += 1
            continue
        break
    return raw_argv, None


def _preapply_cli_lang(cli_argv: list[str]) -> None:
    """--help 출력 전에도 --lang 옵션이 반영되도록 미리 유효한 언어만 적용합니다."""
    i = 0
    while i < len(cli_argv):
        tok = cli_argv[i]
        if tok == "--lang" and i + 1 < len(cli_argv):
            try:
                set_lang(normalize_lang(cli_argv[i + 1], strict=True))
            except ValueError:
                pass
            i += 2
            continue
        if tok.startswith("--lang="):
            try:
                set_lang(normalize_lang(tok.split("=", 1)[1], strict=True))
            except ValueError:
                pass
            i += 1
            continue
        if tok.startswith("-") and tok != "-":
            if tok in {"--max-thrust", "--max-depth", "--max-range"}:
                i += 2
            else:
                i += 1
            continue
        break


def main(argv: Optional[list[str]] = None) -> int:
    _ensure_utf8_stdio()
    raw_argv = list(sys.argv[1:] if argv is None else argv)
    cli_argv, post_dash_args = _split_cli_double_dash(raw_argv)
    _preapply_cli_lang(cli_argv)
    parser = build_arg_parser()
    args = parser.parse_args(cli_argv)

    if args.lang is not None:
        set_lang(args.lang)

    script_args: list[str] = list(args.script_args or [])
    if post_dash_args is not None:
        if args.file is None and not args.repl and post_dash_args:
            args.file = post_dash_args[0]
            script_args = post_dash_args[1:]
        else:
            script_args = post_dash_args

    if args.max_thrust is not None and args.max_thrust < 0:
        parser.error(
            msg(
                "--max-thrust는 0 이상의 정수여야 합니다.",
                "--max-thrust must be a non-negative integer.",
            )
        )
    if args.max_range is not None and args.max_range < 0:
        parser.error(
            msg(
                "--max-range는 0 이상의 정수여야 합니다.",
                "--max-range must be a non-negative integer.",
            )
        )
    if args.max_depth is not None and not (1 <= args.max_depth <= Interpreter.MAX_ALLOWED_CALL_DEPTH):
        parser.error(
            msg(
                f"--max-depth는 1 이상 {Interpreter.MAX_ALLOWED_CALL_DEPTH} 이하의 정수여야 합니다.",
                f"--max-depth must be an integer between 1 and {Interpreter.MAX_ALLOWED_CALL_DEPTH}.",
            )
        )

    max_thrust = args.max_thrust if args.max_thrust is not None else (0 if args.no_limits else Interpreter.MAX_THRUST_ITERATIONS)
    max_range = args.max_range if args.max_range is not None else (0 if args.no_limits else Interpreter.MAX_RANGE_SIZE)
    max_depth = args.max_depth if args.max_depth is not None else (Interpreter.MAX_ALLOWED_CALL_DEPTH if args.no_limits else Interpreter.MAX_CALL_DEPTH)

    if args.repl and args.file is not None:
        parser.error(
            msg(
                "--repl 옵션은 파일 경로와 함께 사용할 수 없습니다. -i/--inspect를 사용하세요.",
                "--repl cannot be used with a file path. Use -i/--inspect instead.",
            )
        )
    if args.check:
        if args.repl or args.inspect:
            parser.error(
                msg(
                    "--check 옵션은 --repl 또는 -i/--inspect 옵션과 함께 사용할 수 없습니다.",
                    "--check cannot be combined with --repl or -i/--inspect.",
                )
            )
        if args.file is None:
            parser.error(
                msg(
                    "--check 옵션에는 검사할 파일 경로 또는 '-' (stdin)가 필요합니다.",
                    "--check requires a file path or '-' (stdin).",
                )
            )

    if args.file is None:
        interp_repl = Interpreter(
            debug=not args.quiet, script_args=script_args,
            max_thrust=max_thrust, max_depth=max_depth, max_range=max_range,
        )
        return run_repl(debug=not args.quiet, interp=interp_repl)

    if args.check:
        try:
            if args.file == "-":
                try:
                    source = _read_source_from_stdin()
                except (OSError, UnicodeDecodeError) as err:
                    print(msg(f"표준 입력을 읽을 수 없습니다: {err}", f"Failed to read stdin: {err}"), file=sys.stderr)
                    return 1
            else:
                try:
                    source = Path(args.file).resolve().read_text(encoding="utf-8-sig")
                except (OSError, UnicodeDecodeError) as err:
                    print(msg(f"파일을 읽을 수 없습니다: {err}", f"Failed to read file: {err}"), file=sys.stderr)
                    return 1
            try:
                check_syntax(source)
            except LustError as err:
                _safe_print(err, file=sys.stderr)
                return 1
            return 0
        except KeyboardInterrupt:
            print(msg("\n실행이 중단되었습니다 (KeyboardInterrupt).", "\nExecution interrupted (KeyboardInterrupt)."), file=sys.stderr)
            return 130

    interp = Interpreter(
        debug=not args.quiet,
        script_args=script_args,
        max_thrust=max_thrust,
        max_depth=max_depth,
        max_range=max_range,
    )
    try:
        if args.file == "-":
            try:
                source = _read_source_from_stdin()
            except (OSError, UnicodeDecodeError) as err:
                print(msg(f"표준 입력을 읽을 수 없습니다: {err}", f"Failed to read stdin: {err}"), file=sys.stderr)
                return 1
            interp.run_source(source, filename="<stdin>")
        else:
            try:
                interp.run_file(args.file)
            except (OSError, UnicodeDecodeError) as err:
                if getattr(interp, "_script_loaded", False):
                    raise
                print(msg(f"파일을 읽을 수 없습니다: {err}", f"Failed to read file: {err}"), file=sys.stderr)
                return 1
    except KeyboardInterrupt:
        print(msg("\n실행이 중단되었습니다 (KeyboardInterrupt).", "\nExecution interrupted (KeyboardInterrupt)."), file=sys.stderr)
        return 130
    except LustExit as exc:
        if not args.inspect:
            return exc.code
    except LustError as err:
        _safe_print(err, file=sys.stderr)
        if not args.inspect:
            return 1

    if args.inspect:
        return run_repl(debug=not args.quiet, interp=interp)
    return 0
