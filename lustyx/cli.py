from __future__ import annotations

import argparse
from pathlib import Path
import sys
from typing import Optional

from . import __version__
from .errors import LustError, LustExit
from .interpreter import Interpreter
from .lexer import _scan_non_code_span
from .parser import check_syntax


# =============================================================================
# 6. Syntax Check, Interactive REPL & CLI
# =============================================================================


REPL_HELP_TEXT = """\
Lustyx (.lx) v1.2 REPL 도움말
----------------------------------
REPL 명령어:
  help            이 도움말 표시
  exit, quit      REPL 종료 (Ctrl+C / Ctrl+D 가능)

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
  dom role / role / sub / contract       객체지향 (obey, freeuse, master, moan_as)
  cuffs() / partner(...) / orgy(2)       동시성 (웹 Pyodide 지연 실행 자동 폴백)
  invite "std/pleasure" as p             표준 모듈 (pleasure, afterglow, pillowtalk, chamber)

팁: 괄호({} () []), 문자열, moan-string, 블록 주석(/* ... */)이 열려 있으면
    자동으로 여러 줄 입력(... )으로 이어집니다."""


def is_repl_input_complete(source: str) -> bool:
    """괄호({} () []), 문자열, moan-string, 블록 주석(/* ... */)이 모두 닫혔는지 판별합니다."""
    n = len(source)
    i = 0
    depth = 0
    while i < n:
        span = _scan_non_code_span(source, i)
        if span is not None:
            next_pos, err_kind = span
            if err_kind:
                return False
            i = next_pos
            continue
        ch = source[i]
        if ch in "([{":
            depth += 1
        elif ch in ")]}":
            depth -= 1
        i += 1
    return depth <= 0


def run_repl(debug: bool = True, interp: Optional[Interpreter] = None) -> int:
    """대화형 Lustyx REPL을 실행합니다."""
    if interp is None:
        interp = Interpreter(debug=debug)
    print(f"Lustyx (.lx) {__version__} Interactive REPL")
    print("도움말은 'help', 종료하려면 'exit' 또는 'quit'을 입력하세요.\n")

    buffer: list[str] = []
    while True:
        try:
            line = input("... " if buffer else "lx> ")
        except (EOFError, KeyboardInterrupt):
            print("\nREPL을 종료합니다.")
            return 0

        if not buffer and line.strip() == "help":
            print(REPL_HELP_TEXT)
            continue
        if not buffer and line.strip() in ("exit", "quit"):
            print("애프터케어 완료. REPL을 종료합니다.")
            return 0

        buffer.append(line)
        code = "\n".join(buffer)
        if is_repl_input_complete(code):
            buffer.clear()
            if not code.strip():
                continue
            try:
                interp.run_source(code, filename="<repl>", interactive=True)
            except KeyboardInterrupt:
                print("\n[중단] 실행이 취소되었습니다.", file=sys.stderr)
            except LustExit as exc:
                return exc.code
            except LustError as err:
                print(f"[에러] {err}", file=sys.stderr)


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
        description=f"Lustyx (.lx) {__version__} — 트리 워킹 인터프리터",
        epilog=(
            "실행 예시:\n"
            "  %(prog)s                              대화형 REPL 시작 (기본 동작)\n"
            "  %(prog)s hello.lx                     .lx 스크립트 파일 실행\n"
            "  %(prog)s script.lx arg1 arg2          스크립트에 CLI 인자(chamber.whispers()) 전달\n"
            "  %(prog)s -                            표준 입력(stdin)에서 코드 실행\n"
            "  %(prog)s -i hello.lx                  파일 실행 후 상태를 유지한 채 REPL 진입\n"
            "  %(prog)s -q hello.lx                  whisper() 디버그 로그 비활성화\n"
            "  %(prog)s --no-limits heavy.lx         thrust/range/재귀 상한 완화 실행\n"
            "  %(prog)s --check demo.lx              실행 없이 문법(렉싱·파싱)만 검사\n"
            "  %(prog)s -V                           버전 정보 출력"
        ),
    )
    parser.add_argument("file", nargs="?", help="실행할 .lx 소스 파일 경로 ('-' 지정 시 stdin 실행, 생략 시 REPL)")
    parser.add_argument("script_args", nargs=argparse.REMAINDER, help="스크립트에 전달할 CLI 인자 (chamber.whispers())")
    parser.add_argument("-h", "--help", action="help", default=argparse.SUPPRESS, help="도움말 표시 후 종료")
    parser.add_argument("-V", "--version", action="version", version=f"Lustyx {__version__}", help="버전 정보 출력 후 종료")
    parser.add_argument("-i", "--inspect", action="store_true", help="스크립트 실행 후 상태를 유지한 채 REPL 진입")
    parser.add_argument("--check", action="store_true", help="실행 없이 문법(렉싱·파싱)만 검사")
    parser.add_argument("-q", "--quiet", action="store_true", help="whisper() 디버그 로그 비활성화")
    parser.add_argument("--repl", action="store_true", help="대화형 REPL 모드 명시 시작")
    parser.add_argument("--max-thrust", type=int, default=None, metavar="N", help="thrust/caress 루프 최대 반복 횟수 (0은 무제한)")
    parser.add_argument("--max-depth", type=int, default=None, metavar="N", help=f"최대 호출 깊이 (1~{Interpreter.MAX_ALLOWED_CALL_DEPTH})")
    parser.add_argument("--max-range", type=int, default=None, metavar="N", help="범위 리스트 최대 원소 수 (0은 무제한)")
    parser.add_argument("--no-limits", action="store_true", help=f"thrust/range 무제한(0), 호출 깊이 {Interpreter.MAX_ALLOWED_CALL_DEPTH}으로 완화")
    return parser


def _split_cli_double_dash(raw_argv: list[str]) -> tuple[list[str], Optional[list[str]]]:
    opts_with_value = {"--max-thrust", "--max-depth", "--max-range"}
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


def main(argv: Optional[list[str]] = None) -> int:
    _ensure_utf8_stdio()
    parser = build_arg_parser()
    raw_argv = list(sys.argv[1:] if argv is None else argv)
    cli_argv, post_dash_args = _split_cli_double_dash(raw_argv)
    args = parser.parse_args(cli_argv)

    script_args: list[str] = list(args.script_args or [])
    if post_dash_args is not None:
        if args.file is None and not args.repl and post_dash_args:
            args.file = post_dash_args[0]
            script_args = post_dash_args[1:]
        else:
            script_args = post_dash_args

    if args.max_thrust is not None and args.max_thrust < 0:
        parser.error("--max-thrust는 0 이상의 정수여야 합니다.")
    if args.max_range is not None and args.max_range < 0:
        parser.error("--max-range는 0 이상의 정수여야 합니다.")
    if args.max_depth is not None and not (1 <= args.max_depth <= Interpreter.MAX_ALLOWED_CALL_DEPTH):
        parser.error(f"--max-depth는 1 이상 {Interpreter.MAX_ALLOWED_CALL_DEPTH} 이하의 정수여야 합니다.")

    max_thrust = args.max_thrust if args.max_thrust is not None else (0 if args.no_limits else Interpreter.MAX_THRUST_ITERATIONS)
    max_range = args.max_range if args.max_range is not None else (0 if args.no_limits else Interpreter.MAX_RANGE_SIZE)
    max_depth = args.max_depth if args.max_depth is not None else (Interpreter.MAX_ALLOWED_CALL_DEPTH if args.no_limits else Interpreter.MAX_CALL_DEPTH)

    if args.repl and args.file is not None:
        parser.error("--repl 옵션은 파일 경로와 함께 사용할 수 없습니다. -i/--inspect를 사용하세요.")
    if args.check:
        if args.repl or args.inspect:
            parser.error("--check 옵션은 --repl 또는 -i/--inspect 옵션과 함께 사용할 수 없습니다.")
        if args.file is None:
            parser.error("--check 옵션에는 검사할 파일 경로 또는 '-' (stdin)가 필요합니다.")

    if args.file is None:
        interp_repl = Interpreter(
            debug=not args.quiet, script_args=script_args,
            max_thrust=max_thrust, max_depth=max_depth, max_range=max_range,
        )
        return run_repl(debug=not args.quiet, interp=interp_repl)

    if args.check:
        if args.file == "-":
            try:
                source = _read_source_from_stdin()
            except (OSError, UnicodeDecodeError) as err:
                print(f"표준 입력을 읽을 수 없습니다: {err}", file=sys.stderr)
                return 1
        else:
            try:
                source = Path(args.file).resolve().read_text(encoding="utf-8-sig")
            except (OSError, UnicodeDecodeError) as err:
                print(f"파일을 읽을 수 없습니다: {err}", file=sys.stderr)
                return 1
        try:
            check_syntax(source)
        except LustError as err:
            print(err, file=sys.stderr)
            return 1
        return 0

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
                print(f"표준 입력을 읽을 수 없습니다: {err}", file=sys.stderr)
                return 1
            interp.run_source(source, filename="<stdin>")
        else:
            try:
                interp.run_file(args.file)
            except (OSError, UnicodeDecodeError) as err:
                print(f"파일을 읽을 수 없습니다: {err}", file=sys.stderr)
                return 1
    except LustExit as exc:
        if not args.inspect:
            return exc.code
    except LustError as err:
        print(err, file=sys.stderr)
        if not args.inspect:
            return 1

    if args.inspect:
        return run_repl(debug=not args.quiet, interp=interp)
    return 0
