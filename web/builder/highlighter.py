"""Zero-dependency Lustyx static syntax highlighter."""

from __future__ import annotations

import html
import re
from typing import List

from .config import REPO_ROOT  # noqa: F401 - ensures REPO_ROOT is on sys.path
from lustyx.lexer import _scan_moan_expr_end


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

