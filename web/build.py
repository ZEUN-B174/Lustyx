#!/usr/bin/env python3
"""
Lustyx (.lx) Static Documentation + Web Playground Site Builder
===============================================================
외부 패키지 의존성 0개(Python 표준 라이브러리 전용)로 루트의 README.md, docs/*.md,
lustyx/ 패키지, 예제 .lx 파일, lustyx-vscode 자산을 통합 빌드해 web/dist/를 생성합니다.

사용법:
    python web/build.py
"""

from __future__ import annotations

from datetime import datetime, timezone
import html
from html.parser import HTMLParser
import json
import re
import shutil
import sys
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Tuple

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

import lustyx  # noqa: E402
from lustyx.lexer import _scan_moan_expr_end  # noqa: E402

WEB_ROOT = REPO_ROOT / "web"
SRC_ROOT = WEB_ROOT / "src"
DIST_ROOT = WEB_ROOT / "dist"
GITHUB_REPO_URL = "https://github.com/ZEUN-B174/Lustyx"
SITE_BASE_URL = "https://zeun-b174.github.io/Lustyx"
SITE_NAME = "Lustyx"
LUSTYX_VERSION = lustyx.__version__
LUSTYX_SHORT_VERSION = ".".join(LUSTYX_VERSION.split(".")[:2])


@dataclass
class DocSpec:
    slug: str
    src_path: Path
    out_rel: str
    nav_num: str
    nav_title: str
    page_title: str
    description: str = ""
    is_home: bool = False
    is_download: bool = False


DOC_SPECS: List[DocSpec] = [
    DocSpec(
        slug="home",
        src_path=REPO_ROOT / "README.md",
        out_rel="index.html",
        nav_num="00",
        nav_title="소개 & 치트시트",
        page_title="Lustyx (.lx) — 공식 문서 & 웹 인터프리터",
        description="순수 Python 표준 라이브러리 기반 커스텀 언어 Lustyx (.lx) 공식 문서 및 브라우저 Pyodide WASM 웹 플레이그라운드.",
        is_home=True,
    ),
    DocSpec(
        slug="01-basics",
        src_path=REPO_ROOT / "docs" / "01-basics.md",
        out_rel="docs/01-basics.html",
        nav_num="01",
        nav_title="기초 문법 & 용어",
        page_title="01. 기초 문법 & 용어 대조표 — Lustyx",
        description="Lustyx (.lx) 기초 문법 가이드: 용어 대조표(Glossary), 변수·상수(touch/chastity), 리터럴, Moan-string, 연산자 및 형변환(as).",
    ),
    DocSpec(
        slug="02-control-and-functions",
        src_path=REPO_ROOT / "docs" / "02-control-and-functions.md",
        out_rel="docs/02-control-and-functions.html",
        nav_num="02",
        nav_title="제어문 · 함수 · 예외",
        page_title="02. 제어문 · 포지션(함수) · 예외 처리 — Lustyx",
        description="Lustyx (.lx) 제어문(probe/fantasy/thrust/caress), 함수(pose), 화살표 람다(->), 데코레이터 및 beg/punish/soothe 예외 처리.",
    ),
    DocSpec(
        slug="03-data-structures-and-strings",
        src_path=REPO_ROOT / "docs" / "03-data-structures-and-strings.md",
        out_rel="docs/03-data-structures-and-strings.html",
        nav_num="03",
        nav_title="자료구조 & 문자열",
        page_title="03. 자료구조 (List · Dict · Harem) & 문자열 — Lustyx",
        description="Lustyx (.lx) List·Dict·Harem·String 기본 문법(인덱싱/수정/순회), 전용 메서드 68종과 불변 잠금(collar/uncollar) 가이드.",
    ),
    DocSpec(
        slug="04-oop",
        src_path=REPO_ROOT / "docs" / "04-oop.md",
        out_rel="docs/04-oop.html",
        nav_num="04",
        nav_title="객체지향 (Role · Contract)",
        page_title="04. 객체지향 (Role · 상속 · Contract) — Lustyx",
        description="Lustyx (.lx) 객체지향 가이드: dom role, sub 상속, contract 규약, exposed/intimate/locked 접근 제어와 freeuse 정적 멤버.",
    ),
    DocSpec(
        slug="05-concurrency-and-safety",
        src_path=REPO_ROOT / "docs" / "05-concurrency-and-safety.md",
        out_rel="docs/05-concurrency-and-safety.html",
        nav_num="05",
        nav_title="동시성 & 안전장치",
        page_title="05. 동시성 (Cuffs · Partner · Orgy) & 안전장치 — Lustyx",
        description="Lustyx (.lx) 동시성(cuffs 뮤텍스, partner 워커, orgy 스레드 풀)과 실행 상한 안전장치(safewords) 가이드.",
    ),
    DocSpec(
        slug="06-modules-and-stdlib",
        src_path=REPO_ROOT / "docs" / "06-modules-and-stdlib.md",
        out_rel="docs/06-modules-and-stdlib.html",
        nav_num="06",
        nav_title="모듈 & 표준 라이브러리",
        page_title="06. 모듈 (invite) & 표준 라이브러리 — Lustyx",
        description="Lustyx (.lx) 모듈 시스템(invite / from ... invite)과 4개 내장 표준 모듈(std/pleasure, afterglow, pillowtalk, chamber) 레퍼런스.",
    ),
    DocSpec(
        slug="07-errors-and-repl",
        src_path=REPO_ROOT / "docs" / "07-errors-and-repl.md",
        out_rel="docs/07-errors-and-repl.html",
        nav_num="07",
        nav_title="예외 사전 & CLI / REPL",
        page_title="07. 예외(흉터) 사전 & CLI / REPL — Lustyx",
        description="Lustyx (.lx) 26종 커스텀 예외 계층, NoAftercareWarning 경고, CLI 옵션 및 대화형 REPL 사용 가이드.",
    ),
    DocSpec(
        slug="mascot",
        src_path=REPO_ROOT / "docs" / "mascot.md",
        out_rel="docs/mascot.html",
        nav_num='<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
        nav_title="공식 마스코트 (에르헤 알릴리)",
        page_title="공식 마스코트 — 에르헤 알릴리 (Erxe Alili) — Lustyx",
        description="Lustyx (.lx) 공식 마스코트 에르헤 알릴리(Erxe Alili) 프로필, 외형 특징 및 향후 설정 안내.",
    ),
    DocSpec(
        slug="vscode-extension",
        src_path=REPO_ROOT / "lustyx-vscode" / "README.md",
        out_rel="docs/vscode-extension.html",
        nav_num="VS",
        nav_title="VS Code 확장 안내",
        page_title="VS Code 확장 안내 — Lustyx",
        description="Lustyx (.lx) 전용 VS Code 확장 기능(문법 강조, IntelliSense, 실시간 파서 진단, Quick Fix, 원클릭 실행) 안내.",
    ),
    DocSpec(
        slug="AGENTS-users",
        src_path=REPO_ROOT / "docs" / "AGENTS-users.md",
        out_rel="docs/AGENTS-users.html",
        nav_num="AI",
        nav_title="AI 에이전트 가이드",
        page_title="AI 에이전트 가이드 (사용자용) — Lustyx",
        description="전역 CLI(lustyx) 환경에서 AI 에이전트가 정확한 Lustyx (.lx) 코드를 작성·검증하기 위한 규칙서 및 /llms.txt 안내.",
    ),
]

DOWNLOAD_SPEC = DocSpec(
    slug="download",
    src_path=REPO_ROOT / "web" / "build.py",
    out_rel="download.html",
    nav_num="DL",
    nav_title="다운로드",
    page_title="다운로드 (.exe · CLI · VS Code · AGENTS.md) — Lustyx",
    description="Windows 설치 마법사(.exe), macOS/Linux 단독 실행 파일, VS Code 확장(.vsix), AI 에이전트용 AGENTS.md를 한곳에서 내려받으세요.",
    is_download=True,
)


# =============================================================================
# Lustyx Velvet Manor Static Syntax Highlighter (Zero External Dependencies)
# =============================================================================

_KW_STRUCT = frozenset({"foreplay", "aftercare", "from", "invite"})
_KW_FLOW = frozenset(
    {
        "probe", "deny", "tease", "rough", "fantasy", "scene", "thrust", "caress", "in",
        "edging", "till", "all_the_way", "pace", "deeper", "safeword", "climax",
        "beg", "punish", "soothe", "spank", "as",
    }
)
_KW_DECL = frozenset({"touch", "chastity", "pose", "position", "one_night", "role", "contract"})
_KW_MOD = frozenset({"dom", "sub", "submits_to", "obey", "freeuse", "exposed", "intimate", "locked"})
_KW_OP = frozenset({"and", "or", "not", "roleplay_as", "fits", "harder", "gentler"})
_CONSTANTS = frozenset({"hard", "soft", "dry"})
_SELF_VARS = frozenset({"self", "master"})
_IO_BUILTINS = frozenset({"moan", "whimper", "whisper", "swallow", "refractory", "taste", "harem", "swear"})
_CONC_BUILTINS = frozenset({"cuffs", "partner", "orgy"})
_TYPES = frozenset(
    {
        "Dry", "Bool", "Number", "String", "List", "Dict", "Harem",
        "Position", "Role", "Contract", "Scar", "Module",
        "Cuffs", "Partner", "Orgy", "Type", "ErrorType",
        "LustError", "LustSyntaxError", "LustRuntimeError", "LustNameError", "LustTypeError",
        "TabooKeyError", "TooDeepError", "OverstimulatedError", "RangeLimitError",
        "DryCollectionError", "DryPullOutError", "HardLimitError", "ChastityViolationError",
        "CollarViolationError", "PrematureClimaxError", "IgnoredSafewordError",
        "TangledBondageError", "SpankError", "BoundaryViolationError",
        "ContractBreachError", "DisobedienceError", "ModuleInviteError",
        "CircularInviteError", "BlindfoldedError", "PillowtalkError", "SwearError",
    }
)
_MAGIC = frozenset({"init", "moan_as"})
_METHODS = frozenset(
    {
        "slide_in", "slip_in", "pull_out", "banish", "cleanse", "tame", "flip",
        "dress_up", "seduce", "melt_into", "stroke", "holds", "spot", "lace",
        "peel", "hold_back", "depth", "collar", "uncollar", "is_collared", "mirror",
        "unfasten", "kinks", "desires", "pairs", "peek", "entangle", "absorb",
        "claim", "release", "lineup", "overlap", "exclude", "clash", "bows_to", "dominates",
        "scream", "purr", "undress", "tear", "swap",
        "leads_with", "trails_with", "muffle", "pant",
        "is_active", "is_satisfied", "is_ruined",
        "tie_up", "untie", "dispatch", "finish",
    }
)

_NUM_RE = re.compile(
    r"0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d[\d_]*)?"
)
_IDENT_RE = re.compile(r"[A-Za-z_]\w*")
_ESCAPE_RE = re.compile(r'\\(?:[ntr"\'\\0]|x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4})')
_OP_RE = re.compile(r"\*\*=|~/=|<<=|>>=|->|==|!=|<=|>=|\+=|-=|\*=|/=|%=|&=|\|=|\^=|\*\*|~/|<<|>>|[+\-*/%&|^~<>=?!]")


def _span(cls: str, text: str) -> str:
    return f'<span class="{cls}">{html.escape(text)}</span>'


def highlight_lustyx(code: str) -> str:
    out: List[str] = []
    i = 0
    n = len(code)
    prev_was_dot = False

    def scan_string(start: int, quote: str, *, is_moan: bool = False, is_raw: bool = False) -> int:
        idx = start
        prefix = code[start] + quote if (is_moan or is_raw) else quote
        out.append(_span("tok-string", prefix))
        idx += len(prefix)
        buf: List[str] = []

        def flush_buf() -> None:
            if buf:
                out.append(_span("tok-string", "".join(buf)))
                buf.clear()

        while idx < n:
            ch = code[idx]
            if ch == quote:
                buf.append(ch)
                flush_buf()
                return idx + 1
            if is_moan and ch in ("{", "}") and idx + 1 < n and code[idx + 1] == ch:
                flush_buf()
                out.append(_span("tok-escape", ch + ch))
                idx += 2
                continue
            if ch == "\\":
                if is_raw:
                    buf.append(code[idx : idx + 2])
                    idx += 2
                    continue
                esc_m = _ESCAPE_RE.match(code, idx)
                if esc_m:
                    flush_buf()
                    out.append(_span("tok-escape", esc_m.group(0)))
                    idx = esc_m.end()
                    continue
                buf.append(code[idx : idx + 2])
                idx += 2
                continue
            if is_moan and ch == "{":
                flush_buf()
                out.append(_span("tok-interp-brace", "{"))
                idx += 1
                expr_start = idx
                end_pos, err_kind = _scan_moan_expr_end(code, idx)
                if err_kind == "":
                    out.append(highlight_lustyx(code[expr_start : end_pos - 1]))
                    out.append(_span("tok-interp-brace", "}"))
                    idx = end_pos
                else:
                    out.append(highlight_lustyx(code[expr_start:n]))
                    idx = n
                continue
            buf.append(ch)
            idx += 1

        flush_buf()
        return idx

    while i < n:
        ch = code[i]
        # Line comment
        if ch == "/" and i + 1 < n and code[i + 1] == "/":
            end = code.find("\n", i)
            if end == -1:
                end = n
            out.append(_span("tok-comment", code[i:end]))
            i = end
            prev_was_dot = False
            continue
        # Block comment
        if ch == "/" and i + 1 < n and code[i + 1] == "*":
            end = code.find("*/", i + 2)
            end = n if end == -1 else end + 2
            out.append(_span("tok-comment", code[i:end]))
            i = end
            prev_was_dot = False
            continue
        # Decorator
        if ch == "@":
            m = _IDENT_RE.match(code, i + 1)
            if m:
                out.append(_span("tok-decorator", "@" + m.group(0)))
                i = m.end()
                prev_was_dot = False
                continue
        # Moan-string or Raw string literal
        if ch in ("m", "r", "R") and i + 1 < n and code[i + 1] in ('"', "'"):
            if i == 0 or not (code[i - 1].isalnum() or code[i - 1] == "_"):
                if ch == "m":
                    i = scan_string(i, code[i + 1], is_moan=True)
                else:
                    i = scan_string(i, code[i + 1], is_raw=True)
                prev_was_dot = False
                continue
        # Regular string
        if ch in ('"', "'"):
            i = scan_string(i, ch, is_moan=False)
            prev_was_dot = False
            continue
        # Number
        if ch.isdigit():
            m = _NUM_RE.match(code, i)
            if m:
                out.append(_span("tok-number", m.group(0)))
                i = m.end()
                prev_was_dot = False
                continue
        # Identifier / Keyword
        if ch.isalpha() or ch == "_":
            m = _IDENT_RE.match(code, i)
            word = m.group(0) if m else ch
            end = m.end() if m else i + 1
            next_is_call = end < n and code[end] == "("
            if prev_was_dot:
                if word in _METHODS:
                    out.append(_span("tok-method", word))
                elif word in _MAGIC:
                    out.append(_span("tok-magic", word))
                elif next_is_call:
                    out.append(_span("tok-func", word))
                else:
                    out.append(_span("tok-prop", word))
            elif word in _KW_STRUCT:
                out.append(_span("tok-kw-struct", word))
            elif word in _KW_FLOW:
                out.append(_span("tok-kw-flow", word))
            elif word in _KW_DECL:
                out.append(_span("tok-kw-decl", word))
            elif word in _KW_MOD:
                out.append(_span("tok-kw-mod", word))
            elif word in _KW_OP:
                out.append(_span("tok-op", word))
            elif word in _CONSTANTS:
                out.append(_span("tok-bool", word))
            elif word in _SELF_VARS:
                out.append(_span("tok-self", word))
            elif word in _IO_BUILTINS:
                out.append(_span("tok-io", word))
            elif word in _CONC_BUILTINS:
                out.append(_span("tok-method", word))
            elif word in _TYPES:
                out.append(_span("tok-type", word))
            elif word in _MAGIC:
                out.append(_span("tok-magic", word))
            elif next_is_call:
                out.append(_span("tok-func", word))
            else:
                out.append(html.escape(word))
            i = end
            prev_was_dot = False
            continue
        # Operator
        op_m = _OP_RE.match(code, i)
        if op_m:
            out.append(_span("tok-op", op_m.group(0)))
            i = op_m.end()
            prev_was_dot = False
            continue
        # Dot & punctuation
        out.append(html.escape(ch))
        prev_was_dot = ch == "."
        i += 1

    return "".join(out)


# =============================================================================
# GitHub-Flavored Markdown -> HTML Converter (Zero External Dependencies)
# =============================================================================

def github_slugify(text: str, used: Dict[str, int]) -> str:
    # Strip markdown formatting before slugging
    plain = re.sub(r"`([^`]*)`", r"\1", text)
    plain = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", plain)
    plain = re.sub(r"[*_~]", "", plain).strip().lower()
    chars: List[str] = []
    for ch in plain:
        if ch == " ":
            chars.append("-")
        elif ch in ("-", "_"):
            chars.append(ch)
        else:
            cat = unicodedata.category(ch)
            if cat.startswith(("L", "N")):
                chars.append(ch)
    base = "".join(chars) or "section"
    count = used.get(base, 0)
    used[base] = count + 1
    return base if count == 0 else f"{base}-{count}"


def strip_md_inline(text: str) -> str:
    s = re.sub(r"`([^`]*)`", r"\1", text)
    s = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", s)
    s = re.sub(r"[*_~]", "", s)
    return s.strip()


def rewrite_href(href: str, doc: DocSpec) -> str:
    href = href.strip()
    if href.startswith(("http://", "https://", "mailto:", "#")):
        return href

    root_prefix = "./" if "/" not in doc.out_rel else "../"
    path_part, sep, frag = href.partition("#")
    anchor = f"#{frag}" if sep else ""

    # Example .lx files -> open directly in Web Playground
    example_map = {
        "hello.lx": "hello",
        "hello_world.lx": "hello_world",
        "velvet_trial.lx": "velvet_trial",
        "demo.lx": "demo",
    }
    clean_name = Path(path_part).name
    if clean_name in example_map and path_part.endswith(".lx"):
        return f"{root_prefix}playground/index.html?example={example_map[clean_name]}"

    if path_part.startswith(("assets/", "../assets/")):
        return f"{root_prefix}assets/{Path(path_part).name}{anchor}"
    if path_part in ("logo.png", "../logo.png"):
        return f"{root_prefix}assets/erxe-alili-profile.png{anchor}"
    if path_part in ("../README.md", "README.md"):
        return f"{root_prefix}index.html{anchor}"
    if path_part == "lustyx-vscode/README.md":
        return f"{root_prefix}docs/vscode-extension.html{anchor}"
    if path_part in ("lustyx-vscode/", "lustyx-vscode"):
        return f"{GITHUB_REPO_URL}/tree/main/lustyx-vscode"
    if path_part in ("docs/AGENTS-users.md", "AGENTS-users.md", "../docs/AGENTS-users.md"):
        return f"{root_prefix}docs/AGENTS-users.html{anchor}"
    if path_part in ("AGENTS.md", "../AGENTS.md"):
        return f"{GITHUB_REPO_URL}/blob/main/AGENTS.md{anchor}"
    if path_part in ("THIRD_PARTY_NOTICES.md", "../THIRD_PARTY_NOTICES.md"):
        return f"{GITHUB_REPO_URL}/blob/main/THIRD_PARTY_NOTICES.md{anchor}"
    if path_part in ("LICENSE", "../LICENSE"):
        if doc.slug == "vscode-extension" and path_part == "LICENSE":
            return f"{GITHUB_REPO_URL}/blob/main/lustyx-vscode/LICENSE{anchor}"
        return f"{GITHUB_REPO_URL}/blob/main/LICENSE{anchor}"
    if path_part.startswith("docs/") and path_part.endswith(".md"):
        stem = Path(path_part).stem
        return f"{root_prefix}docs/{stem}.html{anchor}"
    if path_part.endswith(".md") and "/" not in path_part:
        stem = Path(path_part).stem
        return f"{root_prefix}docs/{stem}.html{anchor}"
    if path_part.startswith("../"):
        rel = path_part[3:]
        if rel.endswith(".md") and rel.startswith("docs/"):
            return f"{root_prefix}docs/{Path(rel).stem}.html{anchor}"
        return f"{GITHUB_REPO_URL}/blob/main/{rel}{anchor}"

    return href


_MATH_SYMBOLS: Dict[str, str] = {
    "pi": "π",
    "cup": "∪",
    "cap": "∩",
    "setminus": "∖",
    "triangle": "△",
    "subseteq": "⊆",
    "supseteq": "⊇",
    "times": "×",
    "cdot": "·",
    "le": "≤",
    "ge": "≥",
    "ne": "≠",
    "infty": "∞",
    "pm": "±",
    "sin": "sin",
    "cos": "cos",
    "tan": "tan",
    "log": "log",
}


def _read_braced_arg(expr: str, pos: int) -> Optional[Tuple[str, int]]:
    while pos < len(expr) and expr[pos].isspace():
        pos += 1
    if pos >= len(expr) or expr[pos] != "{":
        return None
    depth = 1
    i = pos + 1
    while i < len(expr) and depth > 0:
        if expr[i] == "{":
            depth += 1
        elif expr[i] == "}":
            depth -= 1
        i += 1
    if depth != 0:
        return None
    return expr[pos + 1 : i - 1], i


def _render_math_fragment(expr: str) -> str:
    out: List[str] = []
    i = 0
    n = len(expr)
    while i < n:
        ch = expr[i]
        if ch == "\\":
            m = re.match(r"\\([A-Za-z]+)", expr[i:])
            if m:
                cmd = m.group(1)
                after = i + len(m.group(0))
                if cmd == "frac":
                    num_res = _read_braced_arg(expr, after)
                    if num_res is not None:
                        den_res = _read_braced_arg(expr, num_res[1])
                        if den_res is not None:
                            num_html = _render_math_fragment(num_res[0].strip())
                            den_html = _render_math_fragment(den_res[0].strip())
                            num_plain = re.sub(r"<[^>]+>", "", num_html)
                            den_plain = re.sub(r"<[^>]+>", "", den_html)
                            num_part = f"({num_html})" if any(c.isspace() or c in "+-*/" for c in num_plain) else num_html
                            den_part = f"({den_html})" if any(c.isspace() or c in "+-*/" for c in den_plain) else den_html
                            out.append(f"{num_part} / {den_part}")
                            i = den_res[1]
                            continue
                if cmd == "sqrt":
                    arg_res = _read_braced_arg(expr, after)
                    if arg_res is not None:
                        inner_raw = arg_res[0].strip()
                        inner_html = _render_math_fragment(inner_raw)
                        inner_plain = re.sub(r"<[^>]+>", "", inner_html)
                        if len(inner_plain) > 1 and not re.fullmatch(r"[A-Za-z0-9]+", inner_plain):
                            out.append(f"√({inner_html})")
                        else:
                            out.append(f"√{inner_html}")
                        i = arg_res[1]
                        continue
                if cmd in _MATH_SYMBOLS:
                    out.append(html.escape(_MATH_SYMBOLS[cmd]))
                    i = after
                    continue
            i += 1
            if i < n:
                out.append(html.escape(expr[i]))
                i += 1
            continue
        if ch in ("^", "_"):
            tag = "sup" if ch == "^" else "sub"
            arg_res = _read_braced_arg(expr, i + 1)
            if arg_res is not None:
                out.append(f"<{tag}>{_render_math_fragment(arg_res[0].strip())}</{tag}>")
                i = arg_res[1]
                continue
            if i + 1 < n and expr[i + 1].isalnum():
                out.append(f"<{tag}>{html.escape(expr[i + 1])}</{tag}>")
                i += 2
                continue
        out.append(html.escape(ch))
        i += 1
    return "".join(out)


def render_inline_math(expr: str) -> str:
    return f'<span class="math">{_render_math_fragment(expr.strip())}</span>'


def render_inline(text: str, doc: DocSpec) -> str:
    placeholders: List[str] = []

    def stash(html_snippet: str) -> str:
        idx = len(placeholders)
        placeholders.append(html_snippet)
        return f"\x00PH{idx}\x00"

    def format_emphasis(raw: str) -> str:
        escaped = html.escape(raw)
        escaped = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", escaped)
        escaped = re.sub(r"~~([^~]+)~~", r"<del>\1</del>", escaped)
        escaped = re.sub(r"(?<!\*)\*([^*\n]+)\*(?!\*)", r"<em>\1</em>", escaped)
        return escaped

    # 1. Inline code spans (double-backtick first so nested ` works, then single-backtick)
    def repl_code(m: re.Match[str]) -> str:
        return stash(f"<code>{html.escape(m.group(1))}</code>")

    s = re.sub(r"`` ?(.+?) ?``", repl_code, text)
    s = re.sub(r"`([^`]+)`", repl_code, s)

    # 1b. Markdown images ![alt](url) (before links so ! is not left dangling)
    def repl_image(m: re.Match[str]) -> str:
        alt = html.escape(m.group(1), quote=True)
        url = rewrite_href(m.group(2), doc)
        return stash(f'<img class="doc-img" src="{html.escape(url, quote=True)}" alt="{alt}" loading="lazy" />')

    s = re.sub(r"!\[([^\]]*)\]\(([^)]+)\)", repl_image, s)

    # 2. Markdown links [label](url)
    def repl_link(m: re.Match[str]) -> str:
        label = format_emphasis(m.group(1))
        url = rewrite_href(m.group(2), doc)
        extra = ' target="_blank" rel="noopener"' if url.startswith(("http://", "https://")) else ""
        return stash(f'<a href="{html.escape(url, quote=True)}"{extra}>{label}</a>')

    s = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", repl_link, s)

    # 2b. Inline LaTeX math $...$
    s = re.sub(
        r"(?<!\\)\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\w)",
        lambda m: stash(render_inline_math(m.group(1))),
        s,
    )

    # 2c. Safe inline <details><summary>...</summary>...</details> rendered as clickable censor bar
    def repl_details(m: re.Match[str]) -> str:
        summary_raw = m.group(1).strip() or "스포일러"
        summary_attr = html.escape(summary_raw, quote=True)
        aria_collapsed = html.escape(f"{summary_raw} (클릭하여 내용 보기)", quote=True)
        body = format_emphasis(m.group(2).strip())
        return stash(
            f'<span class="doc-censor" role="button" tabindex="0" aria-expanded="false" '
            f'aria-label="{aria_collapsed}" data-censor-label="{summary_attr}" '
            f'title="{summary_attr}"><span class="doc-censor-text" aria-hidden="true">{body}</span></span>'
        )

    s = re.sub(
        r"<details>\s*<summary>(.*?)</summary>(.*?)</details>",
        repl_details,
        s,
        flags=re.S | re.I,
    )

    # 3. Escape remaining raw HTML and apply bold / italic / strikethrough
    s = format_emphasis(s)

    # 4. Restore placeholders in reverse order so nested code spans inside links unpack cleanly
    for idx in range(len(placeholders) - 1, -1, -1):
        s = s.replace(f"\x00PH{idx}\x00", placeholders[idx])
    return s


def split_table_row(line: str) -> List[str]:
    stripped = line.strip()
    if stripped.startswith("|"):
        stripped = stripped[1:]
    if stripped.endswith("|") and not stripped.endswith(r"\|"):
        stripped = stripped[:-1]
    cells: List[str] = []
    buf: List[str] = []
    in_code = False
    i = 0
    while i < len(stripped):
        ch = stripped[i]
        if ch == "\\" and i + 1 < len(stripped) and stripped[i + 1] == "|":
            buf.append("|")
            i += 2
            continue
        if ch == "`":
            in_code = not in_code
            buf.append(ch)
            i += 1
            continue
        if ch == "|" and not in_code:
            cells.append("".join(buf).strip())
            buf.clear()
            i += 1
            continue
        buf.append(ch)
        i += 1
    cells.append("".join(buf).strip())
    return cells


def is_table_separator(line: str) -> bool:
    s = line.strip()
    if "|" not in s:
        return False
    cells = [c.strip() for c in split_table_row(s)]
    return bool(cells) and all(bool(re.match(r"^:?-{3,}:?$", c)) for c in cells)


def convert_markdown(md_text: str, doc: DocSpec) -> Tuple[str, List[Dict[str, object]]]:
    lines = md_text.replace("\r\n", "\n").split("\n")

    # Drop trailing manual markdown nav footer line on docs/*.md (replaced by Velvet pager cards)
    if not doc.is_home:
        while lines and not lines[-1].strip():
            lines.pop()
        if lines and "../README.md" in lines[-1] and "|" in lines[-1]:
            lines.pop()
            while lines and lines[-1].strip() in ("", "---"):
                lines.pop()

    out: List[str] = []
    headings: List[Dict[str, object]] = []
    used_slugs: Dict[str, int] = {}
    i = 0
    n = len(lines)

    while i < n:
        line = lines[i]
        stripped = line.strip()

        if not stripped:
            i += 1
            continue

        # Fenced code block
        fence_m = re.match(r"^(`{3,})(.*)$", stripped)
        if fence_m:
            fence = fence_m.group(1)
            lang = fence_m.group(2).strip().lower()
            i += 1
            code_lines: List[str] = []
            while i < n and not lines[i].strip().startswith(fence):
                code_lines.append(lines[i])
                i += 1
            if i < n:
                i += 1
            code_body = "\n".join(code_lines)
            is_lust = lang in ("lustyx", "lx", "lust")
            rendered_code = highlight_lustyx(code_body) if is_lust else html.escape(code_body)
            lang_label = "lustyx (.lx)" if is_lust else (lang or "text")
            run_btn_html = (
                '<button class="code-btn code-btn-run" type="button" data-action="run-code" aria-label="웹 플레이그라운드에서 코드 실행">'
                '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><polygon points="4 3 20 12 4 21 4 3"/></svg>'
                '실행</button>'
                if is_lust
                else ""
            )
            out.append(
                f'<div class="code-block{" is-lustyx" if is_lust else ""}">'
                f'<div class="code-header">'
                f'<span class="code-lang">{html.escape(lang_label)}</span>'
                f'<div class="code-actions">{run_btn_html}'
                f'<button class="code-btn" type="button" data-action="copy-code" aria-label="코드 복사">복사</button>'
                f'</div></div>'
                f'<pre tabindex="0"><code>{rendered_code}</code></pre>'
                f'</div>'
            )
            continue

        # Horizontal rule
        if re.match(r"^(?:---|___|\*\*\*)$", stripped):
            out.append("<hr />")
            i += 1
            continue

        # Heading
        h_m = re.match(r"^(#{1,6})\s+(.+?)\s*$", line)
        if h_m:
            level = len(h_m.group(1))
            raw_title = h_m.group(2)
            slug = github_slugify(raw_title, used_slugs)
            plain_title = strip_md_inline(raw_title)
            headings.append({"level": level, "id": slug, "title": plain_title})
            anchor_link = (
                f'<a class="heading-anchor" href="#{html.escape(slug, quote=True)}" aria-label="섹션 링크">#</a>'
                if level >= 2
                else ""
            )
            if doc.is_home and level == 1:
                out.append(
                    f'<h2 id="{html.escape(slug, quote=True)}" class="doc-lead-heading">'
                    f'{render_inline(raw_title, doc)}</h2>'
                )
            else:
                out.append(
                    f'<h{level} id="{html.escape(slug, quote=True)}">'
                    f'{render_inline(raw_title, doc)}{anchor_link}</h{level}>'
                )
            i += 1
            continue

        # Blockquote
        if stripped.startswith(">"):
            bq_lines: List[str] = []
            while i < n and lines[i].strip().startswith(">"):
                bq_lines.append(re.sub(r"^\s*>\s?", "", lines[i]))
                i += 1
            inner_html, _ = convert_markdown("\n".join(bq_lines), doc)
            out.append(f"<blockquote>{inner_html}</blockquote>")
            continue

        # GFM Table
        if "|" in line and i + 1 < n and is_table_separator(lines[i + 1]):
            headers = split_table_row(line)
            i += 2
            rows: List[List[str]] = []
            while i < n and lines[i].strip() and "|" in lines[i]:
                rows.append(split_table_row(lines[i]))
                i += 1
            thead = "".join(f"<th>{render_inline(h, doc)}</th>" for h in headers)
            tbody_rows: List[str] = []
            for r in rows:
                padded = r + [""] * max(0, len(headers) - len(r))
                tds = "".join(f"<td>{render_inline(c, doc)}</td>" for c in padded[: len(headers)])
                tbody_rows.append(f"<tr>{tds}</tr>")
            out.append(
                f'<div class="table-wrap" tabindex="0" role="region" aria-label="표"><table><thead><tr>{thead}</tr></thead>'
                f'<tbody>{"".join(tbody_rows)}</tbody></table></div>'
            )
            continue

        # Lists (unordered / ordered, with nested indentation)
        list_m = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", line)
        if list_m:
            list_html, i = parse_list_block(lines, i, doc)
            out.append(list_html)
            continue

        # Paragraph
        para_lines: List[str] = []
        while i < n:
            cur = lines[i]
            cur_s = cur.strip()
            if (
                not cur_s
                or cur_s.startswith(("```", ">"))
                or bool(re.match(r"^#{1,6}\s+.+$", cur))
                or re.match(r"^(?:---|___|\*\*\*)$", cur_s)
                or re.match(r"^(\s*)([-*]|\d+\.)\s+", cur)
                or ("|" in cur and i + 1 < n and is_table_separator(lines[i + 1]))
            ):
                break
            para_lines.append(cur_s)
            i += 1
        if not para_lines:
            para_lines.append(stripped)
            i += 1
        out.append(f"<p>{render_inline(' '.join(para_lines), doc)}</p>")

    return "\n".join(out), headings


def parse_list_block(lines: List[str], start: int, doc: DocSpec) -> Tuple[str, int]:
    first_m = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", lines[start])
    assert first_m is not None
    base_indent = len(first_m.group(1).expandtabs(4))
    is_ordered = first_m.group(2).endswith(".")
    tag = "ol" if is_ordered else "ul"
    items: List[str] = []
    i = start
    n = len(lines)

    while i < n:
        line = lines[i]
        if not line.strip():
            # Allow blank lines inside list if next non-empty line continues same/nested list
            j = i + 1
            while j < n and not lines[j].strip():
                j += 1
            if j < n:
                nxt_m = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", lines[j])
                if nxt_m and len(nxt_m.group(1).expandtabs(4)) >= base_indent:
                    i = j
                    continue
            break

        m = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", line)
        if not m:
            break
        indent = len(m.group(1).expandtabs(4))
        cur_ordered = m.group(2).endswith(".")
        if indent < base_indent or (indent == base_indent and cur_ordered != is_ordered):
            break
        if indent > base_indent:
            nested_html, i = parse_list_block(lines, i, doc)
            if items:
                items[-1] = items[-1] + "\n" + nested_html
            continue

        item_text = render_inline(m.group(3), doc)
        i += 1

        # Collect nested child lists or indented continuation lines
        while i < n:
            nxt = lines[i]
            if not nxt.strip():
                break
            sub_m = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", nxt)
            if sub_m:
                sub_indent = len(sub_m.group(1).expandtabs(4))
                if sub_indent > base_indent:
                    nested_html, i = parse_list_block(lines, i, doc)
                    item_text += "\n" + nested_html
                    continue
                break
            lead = len(nxt.expandtabs(4)) - len(nxt.expandtabs(4).lstrip(" "))
            if lead > base_indent:
                item_text += "<br />" + render_inline(nxt.strip(), doc)
                i += 1
                continue
            break

        items.append(item_text)

    body = "".join(f"<li>{item}</li>" for item in items)
    return f"<{tag}>{body}</{tag}>", i


# =============================================================================
# HTML Page Template Rendering
# =============================================================================

def render_json_ld(doc: DocSpec, canonical_url: str) -> str:
    website_id = f"{SITE_BASE_URL}/#website"
    website_node: Dict[str, object] = {
        "@type": "WebSite",
        "@id": website_id,
        "name": SITE_NAME,
        "alternateName": ["Lustyx (.lx)", "Lustyx 공식 문서"],
        "url": f"{SITE_BASE_URL}/",
        "inLanguage": "ko-KR",
        "description": DOC_SPECS[0].description,
    }
    graph: List[Dict[str, object]] = [website_node]
    if doc.is_home:
        graph.append(
            {
                "@type": "SoftwareApplication",
                "name": SITE_NAME,
                "alternateName": "Lustyx (.lx)",
                "applicationCategory": "DeveloperApplication",
                "operatingSystem": "Windows, macOS, Linux, Web",
                "softwareVersion": LUSTYX_VERSION,
                "url": f"{SITE_BASE_URL}/",
                "downloadUrl": f"{GITHUB_REPO_URL}/releases/latest",
                "codeRepository": GITHUB_REPO_URL,
                "license": "https://opensource.org/licenses/MIT",
                "description": doc.description or doc.page_title,
            }
        )
    elif doc.is_download:
        graph.append(
            {
                "@type": "SoftwareApplication",
                "name": SITE_NAME,
                "alternateName": "Lustyx (.lx)",
                "applicationCategory": "DeveloperApplication",
                "operatingSystem": "Windows, macOS, Linux",
                "softwareVersion": LUSTYX_VERSION,
                "url": canonical_url,
                "downloadUrl": f"{GITHUB_REPO_URL}/releases/latest/download/lustyx-setup-windows-x64.exe",
                "codeRepository": GITHUB_REPO_URL,
                "license": "https://opensource.org/licenses/MIT",
                "description": doc.description or doc.page_title,
            }
        )
        graph.append(
            {
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {
                        "@type": "ListItem",
                        "position": 1,
                        "name": SITE_NAME,
                        "item": f"{SITE_BASE_URL}/",
                    },
                    {
                        "@type": "ListItem",
                        "position": 2,
                        "name": doc.nav_title,
                        "item": canonical_url,
                    },
                ],
            }
        )
    else:
        graph.append(
            {
                "@type": "TechArticle",
                "headline": doc.page_title,
                "description": doc.description or doc.page_title,
                "url": canonical_url,
                "inLanguage": "ko-KR",
                "isPartOf": {"@id": website_id},
            }
        )
        graph.append(
            {
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {
                        "@type": "ListItem",
                        "position": 1,
                        "name": SITE_NAME,
                        "item": f"{SITE_BASE_URL}/",
                    },
                    {
                        "@type": "ListItem",
                        "position": 2,
                        "name": doc.nav_title,
                        "item": canonical_url,
                    },
                ],
            }
        )
    payload = {"@context": "https://schema.org", "@graph": graph}
    return json.dumps(payload, ensure_ascii=False).replace("</", "<\\/")


def render_download_content() -> Tuple[str, List[Dict[str, object]]]:
    dl_base = f"{GITHUB_REPO_URL}/releases/latest/download"
    svg_download = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>'
    svg_copy = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>'
    svg_external = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><line x1="4" y1="20" x2="20" y2="4"/><polyline points="10 4 20 4 20 14"/></svg>'
    svg_arrow_right = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><line x1="4" y1="12" x2="20" y2="12"/><polyline points="13 5 20 12 13 19"/></svg>'

    ps_cmd = "irm https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.ps1 | iex"
    sh_cmd = "curl -fsSL https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.sh | sh"
    vsix_cmd = "code --install-extension lustyx-vscode.vsix"

    headings: List[Dict[str, object]] = [
        {"level": 1, "id": "download-title", "title": "Lustyx (.lx) 다운로드"},
        {"level": 2, "id": "dl-recommended-title", "title": "Windows 설치 마법사 (GUI)"},
        {"level": 2, "id": "binaries", "title": "단독 실행 파일 & 타 OS"},
        {"level": 2, "id": "quick-install", "title": "터미널 한 줄 설치"},
        {"level": 2, "id": "vscode-extension", "title": "VS Code 확장 (.vsix)"},
        {"level": 2, "id": "ai-agent-guide", "title": "AI 에이전트 가이드 (AGENTS.md · /llms.txt)"},
    ]

    article_html = f"""
<h1 id="download-title">Lustyx (.lx) 다운로드</h1>
<p>Python 설치 없이 바로 실행되는 네이티브 실행 파일, VS Code 확장, AI 에이전트용 규칙서(<code>AGENTS.md</code>)를 한곳에서 내려받을 수 있습니다.</p>

<section class="dl-hero-card" aria-labelledby="dl-recommended-title">
  <div class="dl-badge-row">
    <span class="dl-badge is-primary">Windows x64 권장</span>
    <span class="dl-badge">v{html.escape(LUSTYX_VERSION)}</span>
    <span class="dl-badge">관리자 권한 불필요</span>
  </div>
  <h2 id="dl-recommended-title" class="dl-hero-title">Windows 설치 마법사 (GUI)</h2>
  <p class="dl-hero-desc">
    사용자 범위로 설치되며 <code>PATH</code> 자동 등록, <code>.lx</code> 전용 아이콘(<code>lustyx-file.ico</code>) 및 더블클릭 실행 연결,
    시작 메뉴(REPL·예제·문서), Windows 앱 제거를 모두 자동으로 설정합니다.
  </p>
  <div class="dl-actions">
    <a class="btn btn-primary" href="{dl_base}/lustyx-setup-windows-x64.exe">{svg_download}<span>lustyx-setup-windows-x64.exe 다운로드</span></a>
    <a class="btn btn-ghost" href="{dl_base}/lustyx-windows-x64.exe">무설치 단독 .exe</a>
    <a class="btn btn-ghost" href="{GITHUB_REPO_URL}/releases/latest" target="_blank" rel="noopener"><span>GitHub Releases 전체 보기</span>{svg_external}</a>
  </div>
  <p class="dl-note">
    코드 서명 인증서가 없는 오픈소스 바이너리이므로 Windows SmartScreen 경고가 뜰 수 있습니다.
    <em>추가 정보 → 실행</em>을 선택하거나 <a href="{dl_base}/SHA256SUMS.txt">SHA256SUMS.txt</a>로 무결성을 확인하세요.
  </p>
</section>

<h2 id="binaries">단독 실행 파일 &amp; 타 OS<a class="heading-anchor" href="#binaries" aria-label="섹션 링크">#</a></h2>
<p>최신 릴리스(<code>releases/latest</code>)에 올라온 플랫폼별 고정 파일명입니다. 무설치 단일 바이너리로 원하는 폴더에 두고 바로 실행할 수 있습니다.</p>
<div class="table-wrap" tabindex="0" role="region" aria-label="플랫폼별 실행 파일 목록">
  <table>
    <thead>
      <tr>
        <th>플랫폼</th>
        <th>아키텍처 / 형태</th>
        <th>파일 다운로드</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Windows (권장)</td>
        <td>x64 GUI 설치 마법사 (<code>PATH</code>·<code>.lx</code> 연결 포함)</td>
        <td><a href="{dl_base}/lustyx-setup-windows-x64.exe"><code>lustyx-setup-windows-x64.exe</code></a></td>
      </tr>
      <tr>
        <td>Windows</td>
        <td>x64 무설치 단독 실행 파일 (ARM64 에뮬레이션 호환)</td>
        <td><a href="{dl_base}/lustyx-windows-x64.exe"><code>lustyx-windows-x64.exe</code></a></td>
      </tr>
      <tr>
        <td>macOS</td>
        <td>Apple Silicon (ARM64)</td>
        <td><a href="{dl_base}/lustyx-macos-arm64"><code>lustyx-macos-arm64</code></a></td>
      </tr>
      <tr>
        <td>macOS</td>
        <td>Intel (x64)</td>
        <td><a href="{dl_base}/lustyx-macos-x64"><code>lustyx-macos-x64</code></a></td>
      </tr>
      <tr>
        <td>Linux</td>
        <td>x64 (<code>x86_64</code>)</td>
        <td><a href="{dl_base}/lustyx-linux-x64"><code>lustyx-linux-x64</code></a></td>
      </tr>
      <tr>
        <td>Linux</td>
        <td>ARM64 (<code>aarch64</code>)</td>
        <td><a href="{dl_base}/lustyx-linux-arm64"><code>lustyx-linux-arm64</code></a></td>
      </tr>
      <tr>
        <td>무결성 검증</td>
        <td>전체 릴리스 자산 SHA-256 체크섬</td>
        <td><a href="{dl_base}/SHA256SUMS.txt"><code>SHA256SUMS.txt</code></a></td>
      </tr>
    </tbody>
  </table>
</div>

<h2 id="quick-install">터미널 한 줄 설치<a class="heading-anchor" href="#quick-install" aria-label="섹션 링크">#</a></h2>
<p>전역 <code>lustyx</code> 명령을 스크립트로 빠르게 설치·업데이트하려면 OS에 맞는 명령을 실행하세요. macOS에서는 <code>com.apple.quarantine</code> 속성도 자동으로 정리합니다.</p>
<div class="code-block">
  <div class="code-header">
    <span class="code-lang">powershell (Windows)</span>
    <div class="code-actions"><button class="code-btn" type="button" data-action="copy-code" aria-label="코드 복사">복사</button></div>
  </div>
  <pre tabindex="0"><code>{html.escape(ps_cmd)}</code></pre>
</div>
<div class="code-block">
  <div class="code-header">
    <span class="code-lang">sh (macOS / Linux)</span>
    <div class="code-actions"><button class="code-btn" type="button" data-action="copy-code" aria-label="코드 복사">복사</button></div>
  </div>
  <pre tabindex="0"><code>{html.escape(sh_cmd)}</code></pre>
</div>

<h2 id="vscode-extension">VS Code 확장 (.vsix)<a class="heading-anchor" href="#vscode-extension" aria-label="섹션 링크">#</a></h2>
<div class="dl-card">
  <p>문법 강조, IntelliSense 자동 완성, 실시간 파서 진단, Quick Fix, Alili Dark 테마 및 <code>.lx</code> 파일 아이콘을 제공합니다.</p>
  <div class="dl-actions">
    <a class="btn btn-primary" href="{dl_base}/lustyx-vscode.vsix">{svg_download}<span>lustyx-vscode.vsix 다운로드</span></a>
    <a class="btn btn-ghost" href="./docs/vscode-extension.html"><span>상세 설치 가이드</span>{svg_arrow_right}</a>
  </div>
</div>
<div class="code-block">
  <div class="code-header">
    <span class="code-lang">bash (수동 설치)</span>
    <div class="code-actions"><button class="code-btn" type="button" data-action="copy-code" aria-label="코드 복사">복사</button></div>
  </div>
  <pre tabindex="0"><code>{html.escape(vsix_cmd)}</code></pre>
</div>

<h2 id="ai-agent-guide">AI 에이전트 가이드 (AGENTS.md · /llms.txt)<a class="heading-anchor" href="#ai-agent-guide" aria-label="섹션 링크">#</a></h2>
<div class="dl-card">
  <p>
    사용자 <code>.lx</code> 프로젝트 루트에 <code>AGENTS.md</code>로 저장하거나, AI 프롬프트에 <code>{SITE_BASE_URL}/llms.txt</code> 링크를 넘기면
    파이썬/JS 문법 혼동 없이 정확한 Lustyx 코드를 작성·검증할 수 있습니다.
  </p>
  <div class="dl-actions">
    <a class="btn btn-primary" href="./llms.txt" download="AGENTS.md">{svg_download}<span>AGENTS.md 다운로드</span></a>
    <button class="btn btn-ghost" type="button" data-action="copy-llms" data-llms-url="./llms.txt">{svg_copy}<span>마크다운 원문 복사</span></button>
    <a class="btn btn-ghost" href="./docs/AGENTS-users.html"><span>문서로 읽기</span>{svg_arrow_right}</a>
    <a class="btn btn-ghost" href="./llms.txt"><span>/llms.txt 원문</span>{svg_external}</a>
  </div>
</div>
"""
    return article_html, headings


def render_doc_page(
    doc: DocSpec,
    article_html: str,
    headings: List[Dict[str, object]],
    prev_doc: Optional[DocSpec],
    next_doc: Optional[DocSpec],
) -> str:
    root_prefix = "./" if "/" not in doc.out_rel else "../"

    # Sidebar nav items
    sidebar_items: List[str] = []
    for item in DOC_SPECS:
        href = f"{root_prefix}{item.out_rel}"
        is_active = item.slug == doc.slug
        active = " active" if is_active else ""
        aria_current = ' aria-current="page"' if is_active else ""
        sidebar_items.append(
            f'<li><a class="sidebar-link{active}" href="{href}"{aria_current}>'
            f'<span class="sidebar-num">{item.nav_num}</span>'
            f'<span>{html.escape(item.nav_title)}</span></a></li>'
        )

    # Right-side TOC (h2 & h3)
    toc_entries = [h for h in headings if h["level"] in (2, 3)]
    toc_html = ""
    if toc_entries:
        lis = "".join(
            f'<li><a class="toc-link level-{h["level"]}" href="#{html.escape(str(h["id"]), quote=True)}">'
            f'{html.escape(str(h["title"]))}</a></li>'
            for h in toc_entries
        )
        toc_html = f'<div class="toc-title">이 페이지 목차</div><ul class="toc-list">{lis}</ul>'

    # Home Hero Banner
    svg_play = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><polygon points="4 3 20 12 4 21 4 3"/></svg>'
    svg_search = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.2" y2="16.2"/></svg>'
    svg_menu = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>'
    svg_close = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>'
    svg_file = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><polyline points="14 3 14 8 19 8"/></svg>'
    svg_layers = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 3 3 8 12 13 21 8 12 3"/><polyline points="3 13 12 18 21 13"/></svg>'
    svg_external = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><line x1="4" y1="20" x2="20" y2="4"/><polyline points="10 4 20 4 20 14"/></svg>'
    svg_arrow_right = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><line x1="4" y1="12" x2="20" y2="12"/><polyline points="13 5 20 12 13 19"/></svg>'
    svg_download = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>'
    svg_copy = '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>'

    hero_html = ""
    if doc.is_home:
        hero_html = f"""
        <section class="hero-banner">
          <div class="hero-eyebrow">Alili Edition · Python 표준 라이브러리 &amp; 브라우저 WASM</div>
          <h1 class="hero-title">Lustyx (.lx)</h1>
          <p class="hero-desc">
            순수 Python 표준 라이브러리 기반 인터프리터와 브라우저 내장 웹 IDE를 한곳에서 만나보세요.
            문서의 모든 예제 코드 블록에서 <strong>실행</strong> 버튼을 누르면 즉시 웹 플레이그라운드에서 실행됩니다.
          </p>
          <div class="hero-actions">
            <a class="btn btn-primary" href="./playground/index.html">{svg_play}<span>웹 플레이그라운드 열기</span></a>
            <a class="btn btn-ghost" href="./download.html">{svg_download}<span>다운로드 (.exe)</span></a>
            <a class="btn btn-ghost" href="./docs/01-basics.html"><span>기초 문법 시작하기</span>{svg_arrow_right}</a>
          </div>
          <div class="hero-meta">
            <span>52 키워드</span>
            <span class="hero-meta-sep">·</span>
            <span>26 커스텀 예외</span>
            <span class="hero-meta-sep">·</span>
            <span>OOP · 동시성 · 모듈</span>
            <span class="hero-meta-sep">·</span>
            <span>서버 0대 WASM</span>
          </div>
        </section>
        """

    agents_bar_html = ""
    if doc.slug == "AGENTS-users":
        agents_bar_html = f"""
        <section class="agents-action-bar" aria-label="AI 에이전트 가이드 다운로드 및 복사">
          <p class="agents-action-desc">
            이 문서는 AI 에이전트용 원문(<code>/llms.txt</code>)과 동일합니다.
            프로젝트 루트에 <code>AGENTS.md</code>로 저장하거나 AI에게 링크를 넘겨 사용하세요.
          </p>
          <div class="dl-actions">
            <a class="btn btn-primary" href="../llms.txt" download="AGENTS.md">{svg_download}<span>AGENTS.md 다운로드</span></a>
            <button class="btn btn-ghost" type="button" data-action="copy-llms" data-llms-url="../llms.txt">{svg_copy}<span>마크다운 복사</span></button>
            <a class="btn btn-ghost" href="../llms.txt"><span>/llms.txt 원문</span>{svg_external}</a>
          </div>
        </section>
        """

    home_nav_cls = " active" if doc.is_home else ""
    home_nav_aria = ' aria-current="page"' if doc.is_home else ""
    dl_nav_cls = " active" if doc.is_download else ""
    dl_nav_aria = ' aria-current="page"' if doc.is_download else ""
    guide_active = not doc.is_home and not doc.is_download
    guide_nav_cls = " active" if guide_active else ""
    guide_nav_aria = ' aria-current="page"' if guide_active else ""

    dl_sidebar_cls = " active" if doc.is_download else ""
    dl_sidebar_aria = ' aria-current="page"' if doc.is_download else ""

    # Prev / Next Pager
    prev_card = (
        f'<a class="pager-card prev" href="{root_prefix}{prev_doc.out_rel}">'
        f'<span class="pager-label">← 이전 문서</span>'
        f'<span class="pager-title">{html.escape(prev_doc.nav_title)}</span></a>'
        if prev_doc
        else "<div></div>"
    )
    if next_doc:
        next_card = (
            f'<a class="pager-card next" href="{root_prefix}{next_doc.out_rel}">'
            f'<span class="pager-label">다음 문서 →</span>'
            f'<span class="pager-title">{html.escape(next_doc.nav_title)}</span></a>'
        )
    else:
        next_card = (
            f'<a class="pager-card next" href="{root_prefix}playground/index.html">'
            f'<span class="pager-label">직접 실행해 보기 →</span>'
            f'<span class="pager-title">Lustyx 웹 플레이그라운드</span></a>'
        )

    canonical_url = f"{SITE_BASE_URL}/" if doc.is_home else f"{SITE_BASE_URL}/{doc.out_rel}"
    og_image_url = f"{SITE_BASE_URL}/assets/og-docs.png"
    meta_desc = doc.description or doc.page_title
    esc_title = html.escape(doc.page_title, quote=True)
    esc_desc = html.escape(meta_desc, quote=True)
    esc_url = html.escape(canonical_url, quote=True)
    esc_img = html.escape(og_image_url, quote=True)
    esc_alt = html.escape(f"{doc.page_title} 미리보기 이미지", quote=True)
    json_ld = render_json_ld(doc, canonical_url)

    return f"""<!DOCTYPE html>
<html lang="ko" data-root="{root_prefix}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="google-site-verification" content="SQCMf-94-kRSaZ7CA9lF3iP7HyTflYq62Da4VXypwgw" />
  <title>{html.escape(doc.page_title)}</title>
  <meta name="application-name" content="{SITE_NAME}" />
  <meta name="apple-mobile-web-app-title" content="{SITE_NAME}" />
  <link rel="icon" href="{root_prefix}favicon.ico" sizes="any" />
  <link rel="icon" type="image/svg+xml" href="{root_prefix}assets/lustyx-dark.svg" />
  <link rel="icon" type="image/png" sizes="256x256" href="{root_prefix}assets/favicon.png" />
  <link rel="apple-touch-icon" href="{root_prefix}assets/favicon.png" />
  <meta name="description" content="{esc_desc}" />
  <meta name="theme-color" content="#e86a92" />
  <link rel="canonical" href="{esc_url}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="{SITE_NAME}" />
  <meta property="og:locale" content="ko_KR" />
  <meta property="og:url" content="{esc_url}" />
  <meta property="og:title" content="{esc_title}" />
  <meta property="og:description" content="{esc_desc}" />
  <meta property="og:image" content="{esc_img}" />
  <meta property="og:image:type" content="image/png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="{esc_alt}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="{esc_title}" />
  <meta name="twitter:description" content="{esc_desc}" />
  <meta name="twitter:image" content="{esc_img}" />
  <meta name="twitter:image:alt" content="{esc_alt}" />
  <script type="application/ld+json">{json_ld}</script>
  <link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin />
  <link rel="stylesheet" crossorigin href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" crossorigin href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap" />
  <link rel="stylesheet" href="{root_prefix}assets/velvet.css" />
</head>
<body>
  <a class="skip-link" href="#main-content">본문으로 건너뛰기</a>
  <header class="site-header">
    <div class="header-left">
      <button id="menu-toggle" class="menu-toggle" type="button" aria-label="사이드바 메뉴 열기" aria-controls="docs-sidebar">{svg_menu}</button>
      <a class="brand-link" href="{root_prefix}index.html">
        <span class="brand-icon" aria-hidden="true">
          <img src="{root_prefix}assets/lustyx-dark.svg" width="18" height="18" alt="" />
        </span>
        <span>Lustyx</span>
        <span class="brand-badge">v{LUSTYX_SHORT_VERSION}</span>
      </a>
      <nav class="nav-links" aria-label="주요 메뉴">
        <a class="nav-link{home_nav_cls}" href="{root_prefix}index.html"{home_nav_aria}>홈</a>
        <a class="nav-link{guide_nav_cls}" href="{root_prefix}docs/01-basics.html"{guide_nav_aria}>가이드</a>
        <a class="nav-link{dl_nav_cls}" href="{root_prefix}download.html"{dl_nav_aria}>다운로드</a>
        <a class="nav-link" href="{root_prefix}playground/index.html">플레이그라운드</a>
      </nav>
    </div>

    <div class="header-right">
      <button id="search-trigger" class="search-trigger" type="button" aria-keyshortcuts="Control+K">
        {svg_search}
        <span class="search-label">문서 검색</span>
        <kbd>Ctrl K</kbd>
      </button>
      <a class="btn btn-primary header-pg-btn" href="{root_prefix}playground/index.html" aria-label="웹 플레이그라운드 열기">
        <span class="header-pg-full">{svg_play}<span>플레이그라운드</span></span>
        <span class="header-pg-short" aria-hidden="true">IDE</span>
      </a>
      <a class="btn btn-ghost header-github-btn" href="{GITHUB_REPO_URL}" target="_blank" rel="noopener">GitHub</a>
    </div>
  </header>

  <div id="sidebar-backdrop" class="sidebar-backdrop"></div>

  <div class="docs-shell">
    <aside id="docs-sidebar" class="docs-sidebar" aria-label="문서 목차">
      <div class="sidebar-group">
        <div class="sidebar-title">공식 가이드</div>
        <ul class="sidebar-list">
          {"".join(sidebar_items)}
        </ul>
      </div>
      <div class="sidebar-group">
        <div class="sidebar-title">다운로드 &amp; 실행</div>
        <ul class="sidebar-list">
          <li><a class="sidebar-link{dl_sidebar_cls}" href="{root_prefix}download.html"{dl_sidebar_aria}><span class="sidebar-num">{svg_download}</span><span>다운로드 (.exe · CLI)</span></a></li>
          <li><a class="sidebar-link" href="{root_prefix}playground/index.html"><span class="sidebar-num">{svg_play}</span><span>웹 인터프리터 IDE</span></a></li>
          <li><a class="sidebar-link" href="{root_prefix}playground/index.html?example=hello_world"><span class="sidebar-num">{svg_file}</span><span>hello_world.lx</span></a></li>
          <li><a class="sidebar-link" href="{root_prefix}playground/index.html?example=velvet_trial"><span class="sidebar-num">{svg_file}</span><span>velvet_trial.lx</span></a></li>
          <li><a class="sidebar-link" href="{root_prefix}playground/index.html?example=multifile"><span class="sidebar-num">{svg_layers}</span><span>멀티파일 invite 데모</span></a></li>
          <li><a class="sidebar-link" href="{GITHUB_REPO_URL}" target="_blank" rel="noopener"><span class="sidebar-num">{svg_external}</span><span>GitHub 저장소</span></a></li>
        </ul>
      </div>
    </aside>

    <main id="main-content" class="docs-main" tabindex="-1">
      {hero_html}
      {agents_bar_html}
      <article class="markdown-body">
        {article_html}
      </article>
      <nav class="pager" aria-label="문서 이동">
        {prev_card}
        {next_card}
      </nav>
      <footer class="docs-footer" aria-label="라이선스 및 서드파티 고지">
        <p>
          코드·문서: <a href="{GITHUB_REPO_URL}/blob/main/LICENSE" target="_blank" rel="noopener">MIT License</a>
          (© 2026 ZEUN) ·
          마스코트·로고: <a href="{root_prefix}docs/mascot.html#라이선스--2차-창작-가이드라인">2차 창작 가이드라인</a> ·
          <a href="{GITHUB_REPO_URL}/blob/main/THIRD_PARTY_NOTICES.md" target="_blank" rel="noopener">서드파티 고지</a>
        </p>
      </footer>
    </main>

    <aside class="docs-toc" aria-label="페이지 목차">
      {toc_html}
    </aside>
  </div>

  <div id="search-backdrop" class="search-backdrop" role="dialog" aria-modal="true" aria-label="문서 빠른 검색" aria-hidden="true">
    <div class="search-modal">
      <div class="search-input-wrap">
        {svg_search}
        <input id="search-input" class="search-input" type="text" role="combobox" aria-label="문서 검색어 입력" aria-expanded="true" aria-controls="search-results" aria-autocomplete="list" placeholder="제목, 본문 내용, 메서드, 에러명으로 검색... (예: collar, 영구 잠금, NoAftercareWarning)" autocomplete="off" />
        <kbd class="search-esc-kbd">ESC</kbd>
        <button id="search-close" class="search-close-btn" type="button" aria-label="검색 닫기">{svg_close}</button>
      </div>
      <div id="search-status" class="search-status" aria-live="polite"></div>
      <div id="search-results" class="search-results" role="listbox" aria-label="검색 결과"></div>
    </div>
  </div>

  <div id="a11y-announcer" class="sr-only" aria-live="polite" aria-atomic="true"></div>
  <script src="{root_prefix}assets/docs.js"></script>
</body>
</html>
"""


# =============================================================================
# Build Pipeline
# =============================================================================

def build_vscode_lang_bundle() -> str:
    lang_data = (REPO_ROOT / "lustyx-vscode" / "languageData.js").read_text(encoding="utf-8")
    parser_js = (REPO_ROOT / "lustyx-vscode" / "parser.js").read_text(encoding="utf-8")
    analyzer = (REPO_ROOT / "lustyx-vscode" / "analyzer.js").read_text(encoding="utf-8")
    return (
        "/* Auto-generated browser bundle from lustyx-vscode/languageData.js, parser.js & analyzer.js */\n"
        "(function (global) {\n"
        "  'use strict';\n"
        "  const langMod = { exports: {} };\n"
        "  (function (module, exports) {\n"
        + lang_data
        + "\n  })(langMod, langMod.exports);\n"
        "  const parserMod = { exports: {} };\n"
        "  (function (module, exports, require) {\n"
        + parser_js
        + "\n  })(parserMod, parserMod.exports, function (id) {\n"
        "    if (id === './languageData') return langMod.exports;\n"
        "    throw new Error('Unknown module: ' + id);\n"
        "  });\n"
        "  const analyzerMod = { exports: {} };\n"
        "  (function (module, exports, require) {\n"
        + analyzer
        + "\n  })(analyzerMod, analyzerMod.exports, function (id) {\n"
        "    if (id === './languageData') return langMod.exports;\n"
        "    if (id === './parser') return parserMod.exports;\n"
        "    throw new Error('Unknown module: ' + id);\n"
        "  });\n"
        "  global.LustyxLang = Object.assign({}, langMod.exports, parserMod.exports, analyzerMod.exports);\n"
        "})(window);\n"
    )


def build_examples_js() -> str:
    hello_code = (REPO_ROOT / "hello.lx").read_text(encoding="utf-8-sig")
    hello_world_code = (REPO_ROOT / "hello_world.lx").read_text(encoding="utf-8-sig")
    velvet_trial_code = (REPO_ROOT / "velvet_trial.lx").read_text(encoding="utf-8-sig")
    demo_code = (REPO_ROOT / "demo.lx").read_text(encoding="utf-8-sig")

    multifile_main = """// 멀티파일 invite / from ... invite 데모
// 상단의 'atelier.lx' 탭도 클릭해서 함께 수정해 보세요!
invite "./atelier.lx" as atelier
from "./atelier.lx" invite house_motto

foreplay {
    moan("=== 멀티파일 모듈 invite 실행 ===")
    moan(house_motto())

    touch guest = atelier.VelvetGuest("Aria", 3)
    moan(m"환영합니다: {guest}")
    guest.toast()
} aftercare
"""
    multifile_atelier = """// atelier.lx — main.lx에서 invite되는 커스텀 모듈
chastity MANOR_NAME = "Velvet Manor"
locked touch internal_secret = "외부 비공개"

pose house_motto() {
    climax m"[{MANOR_NAME}] 완벽한 몰입, 철저한 애프터케어."
}

role VelvetGuest {
    exposed touch name = "Guest"
    exposed touch tier = 1

    exposed pose moan_as() {
        climax m"{self.name} (Tier {self.tier})"
    }

    exposed pose toast() {
        whisper("멀티파일 모듈 메서드 호출됨")
        moan(m"{self.name}님이 {MANOR_NAME} 라운지에서 건배합니다!")
    }
}
"""
    concurrency_inspector_code = """// 동시성 워커(partner · orgy · cuffs) & 인스펙터 체험 예제
// 실행 후 우측 '인스펙터' 탭을 열어 워커 상태, safewords 상한, 전역 심볼을 확인해 보세요!

invite "std/chamber" as ch

pose prepare_token(label) {
    refractory(20)
    climax label.scream()
}

foreplay {
    touch lock = cuffs()
    touch p1 = partner("Aria", prepare_token, "velvet")
    touch p2 = partner("Luna", prepare_token, "manor")
    moan("파트너 결과:", p1.finish(), p2.finish())

    touch pool = orgy(["Sera", "Kira"])
    touch box = [0]
    caress n in 1 till 4 {
        pool.dispatch((v) -> {
            lock.tie_up(2.0)
            beg {
                box[0] += v
            } soothe {
                lock.untie()
            }
            climax v * 10
        }, n)
    }
    moan("풀 결과:", pool.finish(), "| 합계:", box[0])
    moan("안전장치:", ch.safewords())
} aftercare
"""

    examples = {
        "hello": {
            "entry": "hello.lx",
            "files": {"hello.lx": hello_code},
            "note": "hello.lx 예제를 불러왔습니다.",
        },
        "hello_world": {
            "entry": "hello_world.lx",
            "files": {"hello_world.lx": hello_world_code},
            "note": "hello_world.lx 풀 기능 예제를 불러왔습니다.",
        },
        "velvet_trial": {
            "entry": "velvet_trial.lx",
            "files": {"velvet_trial.lx": velvet_trial_code},
            "note": "velvet_trial.lx 대화형 게임을 불러왔습니다. 실행 후 콘솔에서 직접 입력해 보세요!",
        },
        "demo": {
            "entry": "demo.lx",
            "files": {"demo.lx": demo_code},
            "note": f"demo.lx v{LUSTYX_SHORT_VERSION} 종합 데모를 불러왔습니다.",
        },
        "multifile": {
            "entry": "main.lx",
            "files": {"main.lx": multifile_main, "atelier.lx": multifile_atelier},
            "note": "멀티파일 워크스페이스(main.lx + atelier.lx)를 불러왔습니다.",
        },
        "concurrency_inspector": {
            "entry": "concurrency_demo.lx",
            "files": {"concurrency_demo.lx": concurrency_inspector_code},
            "note": "실행 후 우측 '인스펙터' 탭에서 워커와 실행 상한, 전역 심볼을 확인해 보세요!",
        },
    }
    return (
        "/* Auto-generated playground example presets from root .lx files */\n"
        "window.LUSTYX_EXAMPLES = "
        + json.dumps(examples, ensure_ascii=False, indent=2)
        + ";\n"
    )


class _SearchSectionExtractor(HTMLParser):
    """Extracts heading-scoped plain-text sections from rendered article HTML."""

    _BLOCK_TAGS = frozenset(
        {"p", "li", "tr", "td", "th", "pre", "blockquote", "div", "br", "hr", "ul", "ol", "table"}
    )
    _HEADING_TAGS = frozenset({"h1", "h2", "h3", "h4"})

    def __init__(self, doc: DocSpec, headings: List[Dict[str, object]]) -> None:
        super().__init__(convert_charrefs=True)
        self.doc = doc
        self.entries: List[Dict[str, object]] = []
        self._root_entry: Dict[str, object] = {
            "title": doc.nav_title,
            "pageTitle": doc.page_title,
            "sectionPath": doc.page_title,
            "url": doc.out_rel,
            "level": 1,
            "keywords": " ".join(str(h["title"]) for h in headings[:8]),
            "content": "",
        }
        self._current_entry: Dict[str, object] = self._root_entry
        self._current_buf: List[str] = []
        self._heading_tag: str = ""
        self._heading_level: Optional[int] = None
        self._heading_id: str = ""
        self._heading_buf: List[str] = []
        self._current_h2: str = ""
        self._current_h3: str = ""
        self._blockquote_depth: int = 0
        self._skip_depth: int = 0
        self.entries.append(self._root_entry)

    def _flush_content(self) -> None:
        text = re.sub(r"\s+", " ", "".join(self._current_buf)).strip()
        if text:
            existing = str(self._current_entry.get("content") or "")
            self._current_entry["content"] = f"{existing} {text}".strip() if existing else text
        self._current_buf.clear()

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        attr_map = dict(attrs)
        classes = set((attr_map.get("class") or "").split())

        if self._skip_depth > 0:
            self._skip_depth += 1
            return
        if "code-header" in classes or "heading-anchor" in classes:
            self._skip_depth = 1
            return
        if "doc-censor" in classes:
            label = attr_map.get("data-censor-label") or attr_map.get("title") or "스포일러"
            self._current_buf.append(f" [{label}] ")
            self._skip_depth = 1
            return

        if tag == "blockquote":
            self._blockquote_depth += 1

        if tag in self._HEADING_TAGS and self._blockquote_depth == 0:
            self._flush_content()
            self._heading_tag = tag
            self._heading_level = 1 if (tag == "h2" and "doc-lead-heading" in classes) else int(tag[1])
            self._heading_id = attr_map.get("id") or ""
            self._heading_buf.clear()
            return

        if tag in self._BLOCK_TAGS:
            self._current_buf.append(" ")

    def handle_endtag(self, tag: str) -> None:
        if self._skip_depth > 0:
            self._skip_depth -= 1
            return

        if tag == "blockquote" and self._blockquote_depth > 0:
            self._blockquote_depth -= 1

        if self._heading_level is not None and tag == self._heading_tag:
            title = re.sub(r"\s+", " ", "".join(self._heading_buf)).strip()
            level = self._heading_level
            slug = self._heading_id
            self._heading_tag = ""
            self._heading_level = None
            self._heading_id = ""
            self._heading_buf.clear()

            if level == 1:
                # Intro text after h1 stays attached to the page-level root entry.
                self._current_entry = self._root_entry
            elif title and slug:
                if level == 2:
                    self._current_h2 = title
                    self._current_h3 = ""
                    section_path = self.doc.nav_title
                elif level == 3:
                    self._current_h3 = title
                    section_path = (
                        f"{self.doc.nav_title} › {self._current_h2}"
                        if self._current_h2
                        else self.doc.nav_title
                    )
                else:
                    parts = [self.doc.nav_title]
                    if self._current_h2:
                        parts.append(self._current_h2)
                    if self._current_h3:
                        parts.append(self._current_h3)
                    section_path = " › ".join(parts)

                entry: Dict[str, object] = {
                    "title": title,
                    "pageTitle": self.doc.nav_title,
                    "sectionPath": section_path,
                    "url": f"{self.doc.out_rel}#{slug}",
                    "level": level,
                    "keywords": "",
                    "content": "",
                }
                self.entries.append(entry)
                self._current_entry = entry
            return

        if tag in self._BLOCK_TAGS:
            self._current_buf.append(" ")

    def handle_data(self, data: str) -> None:
        if self._skip_depth > 0:
            return
        if self._heading_level is not None:
            self._heading_buf.append(data)
        else:
            self._current_buf.append(data)

    def finish(self) -> List[Dict[str, object]]:
        self._flush_content()
        return self.entries


def extract_search_entries(
    doc: DocSpec, article_html: str, headings: List[Dict[str, object]]
) -> List[Dict[str, object]]:
    parser = _SearchSectionExtractor(doc, headings)
    parser.feed(article_html)
    parser.close()
    return parser.finish()


def _format_lastmod(path: Path) -> str:
    mtime = path.stat().st_mtime
    return datetime.fromtimestamp(mtime, tz=timezone.utc).strftime("%Y-%m-%d")


def build_sitemap_xml(docs: List[DocSpec]) -> str:
    entries: List[Tuple[str, str]] = []
    for doc in docs:
        loc = f"{SITE_BASE_URL}/" if doc.is_home else f"{SITE_BASE_URL}/{doc.out_rel}"
        entries.append((loc, _format_lastmod(doc.src_path)))

    playground_index = SRC_ROOT / "playground" / "index.html"
    if playground_index.is_file():
        entries.append((f"{SITE_BASE_URL}/playground/", _format_lastmod(playground_index)))

    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    for loc, lastmod in entries:
        lines.append("  <url>")
        lines.append(f"    <loc>{html.escape(loc, quote=False)}</loc>")
        lines.append(f"    <lastmod>{lastmod}</lastmod>")
        lines.append("  </url>")
    lines.append("</urlset>")
    return "\n".join(lines) + "\n"


def build_robots_txt() -> str:
    return f"User-agent: *\nAllow: /\n\nSitemap: {SITE_BASE_URL}/sitemap.xml\n"


def build_site(out_dir: Optional[Path] = None, *, quiet: bool = False) -> Path:
    dist_root = Path(out_dir) if out_dir is not None else DIST_ROOT
    if dist_root.exists():
        shutil.rmtree(dist_root)
    (dist_root / "assets").mkdir(parents=True, exist_ok=True)
    (dist_root / "docs").mkdir(parents=True, exist_ok=True)
    (dist_root / "playground" / "runtime").mkdir(parents=True, exist_ok=True)
    (dist_root / "playground" / "vendor").mkdir(parents=True, exist_ok=True)

    # Ensure GitHub Pages serves dotfiles / raw files without Jekyll interference
    (dist_root / ".nojekyll").write_text("", encoding="utf-8")

    # Publish user-facing AI agent guide at /llms.txt
    user_agents_md = REPO_ROOT / "docs" / "AGENTS-users.md"
    if user_agents_md.is_file():
        shutil.copy2(user_agents_md, dist_root / "llms.txt")

    # Copy shared assets
    shutil.copy2(SRC_ROOT / "styles" / "velvet.css", dist_root / "assets" / "velvet.css")
    shutil.copy2(SRC_ROOT / "docs" / "docs.js", dist_root / "assets" / "docs.js")
    shutil.copy2(
        REPO_ROOT / "lustyx-vscode" / "icons" / "lustyx-dark.svg",
        dist_root / "assets" / "lustyx-dark.svg",
    )
    shutil.copy2(REPO_ROOT / "assets" / "lustyx.ico", dist_root / "favicon.ico")
    shutil.copy2(
        REPO_ROOT / "lustyx-vscode" / "icons" / "lustyx-icon.png",
        dist_root / "assets" / "favicon.png",
    )
    src_assets_dir = SRC_ROOT / "assets"
    if src_assets_dir.is_dir():
        for asset_file in src_assets_dir.iterdir():
            if asset_file.is_file():
                shutil.copy2(asset_file, dist_root / "assets" / asset_file.name)
    repo_assets_dir = REPO_ROOT / "assets"
    if repo_assets_dir.is_dir():
        for asset_file in repo_assets_dir.iterdir():
            if asset_file.is_file() and asset_file.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp", ".svg"}:
                shutil.copy2(asset_file, dist_root / "assets" / asset_file.name)

    # Copy playground frontend + runtime Python files
    for src_file in (SRC_ROOT / "playground").iterdir():
        if src_file.is_file():
            dst_file = dist_root / "playground" / src_file.name
            if src_file.name == "index.html":
                pg_html = src_file.read_text(encoding="utf-8")
                pg_html = re.sub(
                    r'<span class="brand-badge">v\d+\.\d+ Web</span>',
                    f'<span class="brand-badge">v{LUSTYX_SHORT_VERSION} Web</span>',
                    pg_html,
                )
                pg_html = re.sub(
                    r'<span id="safewords-summary" class="tab-badge">v\d+\.\d+</span>',
                    f'<span id="safewords-summary" class="tab-badge">v{LUSTYX_SHORT_VERSION}</span>',
                    pg_html,
                )
                dst_file.write_text(pg_html, encoding="utf-8")
            else:
                shutil.copy2(src_file, dst_file)

    lust_pkg_dst = dist_root / "playground" / "runtime" / "lustyx"
    lust_pkg_dst.mkdir(parents=True, exist_ok=True)
    pkg_filenames: List[str] = []
    for py_file in sorted((REPO_ROOT / "lustyx").glob("*.py")):
        shutil.copy2(py_file, lust_pkg_dst / py_file.name)
        pkg_filenames.append(py_file.name)
    shutil.copy2(
        WEB_ROOT / "runtime" / "web_runner.py",
        dist_root / "playground" / "runtime" / "web_runner.py",
    )
    (dist_root / "playground" / "runtime" / "manifest.json").write_text(
        json.dumps({"version": LUSTYX_VERSION, "files": pkg_filenames}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    # Generate browser bundles
    (dist_root / "playground" / "vendor" / "lustyx-lang.js").write_text(
        build_vscode_lang_bundle(), encoding="utf-8"
    )
    (dist_root / "playground" / "examples.js").write_text(
        build_examples_js(), encoding="utf-8"
    )

    # Build Markdown documentation pages + search index
    search_index: List[Dict[str, object]] = []
    available_docs = [d for d in DOC_SPECS if d.src_path.is_file()]

    for idx, doc in enumerate(available_docs):
        md_text = doc.src_path.read_text(encoding="utf-8-sig")
        article_html, headings = convert_markdown(md_text, doc)
        prev_doc = available_docs[idx - 1] if idx > 0 else None
        next_doc = available_docs[idx + 1] if idx + 1 < len(available_docs) else None

        page_html = render_doc_page(doc, article_html, headings, prev_doc, next_doc)
        out_path = dist_root / doc.out_rel
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(page_html, encoding="utf-8")

        # Add page, headings, and full section content to quick search index
        search_index.extend(extract_search_entries(doc, article_html, headings))

    # Add dedicated download page
    dl_html, dl_headings = render_download_content()
    dl_page_html = render_doc_page(DOWNLOAD_SPEC, dl_html, dl_headings, None, None)
    (dist_root / DOWNLOAD_SPEC.out_rel).write_text(dl_page_html, encoding="utf-8")
    search_index.extend(extract_search_entries(DOWNLOAD_SPEC, dl_html, dl_headings))

    (dist_root / "search-index.json").write_text(
        json.dumps(search_index, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    (dist_root / "sitemap.xml").write_text(
        build_sitemap_xml([*available_docs, DOWNLOAD_SPEC]),
        encoding="utf-8",
    )
    (dist_root / "robots.txt").write_text(
        build_robots_txt(),
        encoding="utf-8",
    )

    if not quiet:
        print(
            f"[build] Lustyx 통합 정적 사이트 빌드 완료 -> {dist_root} "
            f"(문서 {len(available_docs)}페이지, 검색 항목 {len(search_index)}개)"
        )
    return dist_root


if __name__ == "__main__":
    for _stream in (sys.stdout, sys.stderr):
        if hasattr(_stream, "reconfigure"):
            try:
                _stream.reconfigure(encoding="utf-8")
            except Exception:
                pass
    build_site()
