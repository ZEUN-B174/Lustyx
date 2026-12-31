from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Optional

from .errors import LustSyntaxError
from .i18n import msg
from .spec import ALL_KEYWORDS


# =============================================================================
# 3. Lexer (with Token.end_line & Moan-string Interpolation Scanning)
# =============================================================================


@dataclass(slots=True)
class Token:
    kind: str
    value: Any
    line: int
    end_line: int


KEYWORDS: dict[str, str] = {w: w.upper() for w in ALL_KEYWORDS}

MULTI_OPS: tuple[tuple[str, str], ...] = (
    ("~/=", "FLOORDIV_ASSIGN"), ("**=", "POW_ASSIGN"), ("<<=", "LSHIFT_ASSIGN"),
    (">>=", "RSHIFT_ASSIGN"), ("~/", "FLOORDIV"),
    ("**", "POW"), ("<<", "LSHIFT"), (">>", "RSHIFT"),
    ("->", "ARROW"), ("==", "EQ"), ("!=", "NEQ"), ("<=", "LTE"), (">=", "GTE"),
    ("+=", "PLUS_ASSIGN"), ("-=", "MINUS_ASSIGN"), ("*=", "STAR_ASSIGN"),
    ("/=", "SLASH_ASSIGN"), ("%=", "MOD_ASSIGN"), ("&=", "AMP_ASSIGN"),
    ("|=", "PIPE_ASSIGN"), ("^=", "CARET_ASSIGN"),
)

SINGLE_OPS: dict[str, str] = {
    "+": "PLUS", "-": "MINUS", "*": "STAR", "/": "SLASH", "%": "MOD",
    "&": "AMP", "|": "PIPE", "^": "CARET", "~": "TILDE", "<": "LT", ">": "GT",
    "=": "ASSIGN", "?": "QUESTION", ":": "COLON", "(": "LPAREN", ")": "RPAREN",
    "{": "LBRACE", "}": "RBRACE", "[": "LBRACKET", "]": "RBRACKET",
    ",": "COMMA", ".": "DOT", ";": "SEMI", "@": "AT",
}

MAX_SYNTAX_DEPTH = 100
MAX_INT_LITERAL_BITS = 100_000

_SIMPLE_ESCAPES = {"n": "\n", "t": "\t", "r": "\r", "\\": "\\", '"': '"', "'": "'", "0": "\0"}


def _is_ascii_digit(ch: str) -> bool:
    return "0" <= ch <= "9"


def _scan_quoted_end(source: str, pos: int, quote: str) -> int:
    n = len(source)
    pos += 1
    while pos < n:
        ch = source[pos]
        if ch == "\\":
            if pos + 1 >= n:
                return -2
            pos += 2
            continue
        if ch == quote:
            return pos + 1
        pos += 1
    return -1


def _scan_block_comment_end(source: str, pos: int) -> int:
    n = len(source)
    pos += 2
    while pos + 1 < n and not (source[pos] == "*" and source[pos + 1] == "/"):
        pos += 1
    return -1 if pos + 1 >= n else pos + 2


def _scan_moan_end(source: str, pos: int, _depth: int = 0) -> tuple[int, str]:
    if _depth >= MAX_SYNTAX_DEPTH:
        return pos, "depth"
    n = len(source)
    start = pos
    pos += 1  # 'm'
    quote = source[pos]
    pos += 1
    while pos < n:
        ch = source[pos]
        if ch == "\\":
            if pos + 1 >= n:
                return start, "escape"
            pos += 2
            continue
        if ch == quote:
            return pos + 1, ""
        if ch == "{":
            if pos + 1 < n and source[pos + 1] == "{":
                pos += 2
                continue
            end_pos, err_kind = _scan_moan_expr_end(source, pos + 1, _depth + 1)
            if err_kind:
                return end_pos, err_kind
            pos = end_pos
            continue
        pos += 1
    return start, "moan"


def _scan_non_code_span(source: str, pos: int, _depth: int = 0) -> Optional[tuple[int, str]]:
    n = len(source)
    ch = source[pos]
    nxt = source[pos + 1] if pos + 1 < n else "\0"
    is_ident_start = pos == 0 or not (source[pos - 1].isalnum() or source[pos - 1] == "_")
    if ch in ('"', "'") or (is_ident_start and ch in ("r", "R") and nxt in ('"', "'")):
        q_pos, quote = (pos, ch) if ch in ('"', "'") else (pos + 1, nxt)
        end_pos = _scan_quoted_end(source, q_pos, quote)
        return (pos, "escape" if end_pos == -2 else "str") if end_pos < 0 else (end_pos, "")
    if is_ident_start and ch == "m" and nxt in ('"', "'"):
        return _scan_moan_end(source, pos, _depth)
    if ch == "/" and nxt == "/":
        pos += 2
        while pos < n and source[pos] != "\n":
            pos += 1
        return pos, ""
    if ch == "/" and nxt == "*":
        end_pos = _scan_block_comment_end(source, pos)
        return (pos, "comment") if end_pos < 0 else (end_pos, "")
    return None


def _scan_moan_expr_end(source: str, pos: int, _depth: int = 0) -> tuple[int, str]:
    if _depth > MAX_SYNTAX_DEPTH:
        return pos, "depth"
    n = len(source)
    depth = 1
    while pos < n and depth > 0:
        span = _scan_non_code_span(source, pos, _depth)
        if span is not None:
            next_pos, err_kind = span
            if err_kind:
                return next_pos, err_kind
            pos = next_pos
            continue
        ch = source[pos]
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
        pos += 1
    return (pos, "") if depth == 0 else (pos, "expr")


class Lexer:
    """Lustyx 소스 코드를 토큰 스트림으로 변환합니다."""

    def __init__(self, source: str, *, start_line: int = 1, _nest_depth: int = 0) -> None:
        self.source = source
        self.length = len(source)
        self.pos = 0
        self.line = start_line
        self._nest_depth = _nest_depth

    def _peek(self, offset: int = 0) -> str:
        idx = self.pos + offset
        return self.source[idx] if 0 <= idx < self.length else "\0"

    def _advance(self) -> str:
        ch = self.source[self.pos]
        self.pos += 1
        if ch == "\n":
            self.line += 1
        return ch

    def _skip_ws_and_comments(self) -> None:
        while self.pos < self.length:
            ch = self._peek()
            if ch in (" ", "\t", "\r", "\n"):
                self._advance()
            elif ch == "/" and self._peek(1) == "/":
                while self.pos < self.length and self._peek() != "\n":
                    self._advance()
            elif ch == "/" and self._peek(1) == "*":
                end_pos = _scan_block_comment_end(self.source, self.pos)
                if end_pos < 0:
                    raise LustSyntaxError(msg("닫히지 않은 블록 주석(/* ... */)입니다.", "Unterminated block comment (/* ... */)."), self.line)
                self.line += self.source.count("\n", self.pos, end_pos)
                self.pos = end_pos
            else:
                break

    def _read_escape(self, start_line: int) -> str:
        if self.pos >= self.length:
            raise LustSyntaxError(msg("문자열 이스케이프 시퀀스가 끝나지 않았습니다.", "Unterminated string escape sequence."), start_line)
        esc = self._advance()
        if esc in _SIMPLE_ESCAPES:
            return _SIMPLE_ESCAPES[esc]
        if esc in ("x", "u"):
            if esc == "u" and self._peek() == "{":
                raise LustSyntaxError(msg("가변 길이 유니코드 이스케이프('\\u{...}')는 지원하지 않습니다.", "Variable-length Unicode escape ('\\u{...}') is not supported."), self.line)
            width = 2 if esc == "x" else 4
            hex_str = self.source[self.pos : self.pos + width]
            if len(hex_str) < width or not all(c in "0123456789abcdefABCDEF" for c in hex_str):
                raise LustSyntaxError(msg(f"잘못된 '\\{esc}{'X'*width}' 이스케이프 시퀀스입니다.", f"Invalid '\\{esc}{'X'*width}' escape sequence."), self.line)
            self.pos += width
            return chr(int(hex_str, 16))
        raise LustSyntaxError(msg(f"알 수 없는 문자열 이스케이프 시퀀스: '\\{esc}'", f"Unknown string escape sequence: '\\{esc}'."), self.line)

    def _read_string(self, quote: str, *, raw: bool = False) -> Token:
        start_line = self.line
        if raw:
            self._advance()
            quote = self._advance()
        else:
            self._advance()
        chars: list[str] = []
        while self.pos < self.length and self._peek() != quote:
            ch = self._advance()
            if ch == "\\":
                if raw:
                    if self.pos >= self.length:
                        raise LustSyntaxError(msg("닫히지 않은 raw 문자열 리터럴입니다.", "Unterminated raw string literal."), start_line)
                    chars.append("\\" + self._advance())
                else:
                    chars.append(self._read_escape(start_line))
            else:
                chars.append(ch)
        if self.pos >= self.length:
            raise LustSyntaxError(
                msg("닫히지 않은 raw 문자열 리터럴입니다.", "Unterminated raw string literal.") if raw else msg("닫히지 않은 문자열 리터럴입니다.", "Unterminated string literal."),
                start_line,
            )
        self._advance()
        return Token("STRING", "".join(chars), start_line, self.line)

    def _scan_moan_expr_source(self, start_line: int) -> tuple[str, int]:
        expr_start_line = self.line
        old_pos = self.pos
        end_pos, err_kind = _scan_moan_expr_end(self.source, old_pos, _depth=self._nest_depth + 1)
        if err_kind == "depth":
            raise LustSyntaxError(
                msg(
                    f"구문 중첩 깊이가 허용 한도({MAX_SYNTAX_DEPTH})를 초과했습니다.",
                    f"Syntax nesting depth exceeded the allowed limit ({MAX_SYNTAX_DEPTH}).",
                ),
                expr_start_line,
            )
        if err_kind == "escape":
            raise LustSyntaxError(msg("문자열 이스케이프 시퀀스가 끝나지 않았습니다.", "Unterminated string escape sequence."), start_line)
        if err_kind == "str":
            raise LustSyntaxError(msg("닫히지 않은 문자열 리터럴입니다.", "Unterminated string literal."), start_line)
        if err_kind == "moan":
            raise LustSyntaxError(msg("닫히지 않은 moan-string 리터럴입니다.", "Unterminated moan-string literal."), start_line)
        if err_kind == "comment":
            c_line = self.line + self.source.count("\n", old_pos, end_pos)
            raise LustSyntaxError(msg("닫히지 않은 블록 주석(/* ... */)입니다.", "Unterminated block comment (/* ... */)."), c_line)
        if err_kind == "expr":
            raise LustSyntaxError(msg("moan-string 보간 '{...}'가 닫히지 않았습니다.", "Unterminated moan-string interpolation '{...}'."), expr_start_line)
        self.line += self.source.count("\n", old_pos, end_pos)
        self.pos = end_pos
        return self.source[old_pos : end_pos - 1], expr_start_line

    def _read_moan_string(self) -> Token:
        start_line = self.line
        self._advance()
        quote = self._advance()
        parts: list[tuple[str, Any]] = []
        lit_buf: list[str] = []

        def _flush() -> None:
            if lit_buf:
                parts.append(("lit", "".join(lit_buf)))
                lit_buf.clear()

        while self.pos < self.length and self._peek() != quote:
            ch = self._peek()
            if ch == "\\":
                self._advance()
                lit_buf.append(self._read_escape(start_line))
            elif ch == "{":
                self._advance()
                if self._peek() == "{":
                    self._advance()
                    lit_buf.append("{")
                else:
                    _flush()
                    expr_src, expr_line = self._scan_moan_expr_source(start_line)
                    if not expr_src.strip():
                        raise LustSyntaxError(msg("moan-string 보간 '{}' 안의 표현식이 비어 있습니다.", "Empty expression inside moan-string interpolation '{}'."), expr_line)
                    parts.append(("expr", (expr_src, expr_line)))
            elif ch == "}":
                self._advance()
                if self._peek() == "}":
                    self._advance()
                    lit_buf.append("}")
                else:
                    raise LustSyntaxError(msg("moan-string 안에 짝이 맞지 않는 '}'가 있습니다.", "Unmatched '}' inside moan-string."), self.line)
            else:
                lit_buf.append(self._advance())
        if self.pos >= self.length:
            raise LustSyntaxError(msg("닫히지 않은 moan-string 리터럴입니다.", "Unterminated moan-string literal."), start_line)
        self._advance()
        _flush()
        return Token("MOAN_STRING", parts, start_line, self.line)

    def _read_number(self) -> Token:
        start_line = self.line
        start = self.pos

        def _clean_digits(digits: str, msg: str) -> str:
            if not digits or digits.startswith("_") or digits.endswith("_") or "__" in digits:
                raise LustSyntaxError(msg, start_line)
            return digits.replace("_", "")

        if self._peek() == "0" and self._peek(1) in ("x", "X", "b", "B", "o", "O"):
            self._advance()
            prefix = self._advance().lower()
            base, valid = {"x": (16, "0123456789abcdefABCDEF"), "b": (2, "01"), "o": (8, "01234567")}[prefix]
            digits: list[str] = []
            while self.pos < self.length and (self._peek() in valid or self._peek() == "_"):
                digits.append(self._advance())
            if self.pos < self.length and (self._peek().isalnum() or self._peek() == "_"):
                raise LustSyntaxError(msg(f"잘못된 0{prefix} 진수 리터럴입니다.", f"Invalid 0{prefix} numeric literal."), start_line)
            clean_d = _clean_digits("".join(digits), msg(f"잘못된 0{prefix} 진수 리터럴입니다.", f"Invalid 0{prefix} numeric literal."))
            stripped = clean_d.lstrip("0")
            bits_per_digit = {16: 4, 2: 1, 8: 3}[base]
            if stripped and (len(stripped) - 1) * bits_per_digit >= MAX_INT_LITERAL_BITS:
                raise LustSyntaxError(
                    msg(
                        f"정수 리터럴이 허용 크기({MAX_INT_LITERAL_BITS:,}비트)를 초과했습니다.",
                        f"Integer literal exceeded the allowed size ({MAX_INT_LITERAL_BITS:,} bits).",
                    ),
                    start_line,
                )
            val = int(clean_d, base)
            if val.bit_length() > MAX_INT_LITERAL_BITS:
                raise LustSyntaxError(
                    msg(
                        f"정수 리터럴이 허용 크기({MAX_INT_LITERAL_BITS:,}비트)를 초과했습니다.",
                        f"Integer literal exceeded the allowed size ({MAX_INT_LITERAL_BITS:,} bits).",
                    ),
                    start_line,
                )
            return Token("NUMBER", val, start_line, self.line)

        is_float = False
        while self.pos < self.length and (_is_ascii_digit(self._peek()) or self._peek() == "_"):
            self._advance()
        if self._peek() == "." and _is_ascii_digit(self._peek(1)):
            is_float = True
            self._advance()
            while self.pos < self.length and (_is_ascii_digit(self._peek()) or self._peek() == "_"):
                self._advance()
        if self._peek() in ("e", "E"):
            is_float = True
            self._advance()
            if self._peek() in ("+", "-"):
                self._advance()
            exp_digits: list[str] = []
            while self.pos < self.length and (_is_ascii_digit(self._peek()) or self._peek() == "_"):
                exp_digits.append(self._advance())
            _clean_digits("".join(exp_digits), msg("잘못된 지수 표기 숫자 리터럴입니다.", "Invalid scientific notation numeric literal."))
        if self.pos < self.length and (self._peek().isalpha() or self._peek() == "_"):
            raise LustSyntaxError(msg("숫자 리터럴 뒤에 잘못된 문자가 이어집니다.", "Invalid trailing character after numeric literal."), start_line)

        raw = self.source[start : self.pos]
        if "__" in raw or raw.endswith("_") or "._" in raw or "_." in raw or "e_" in raw.lower() or "_e" in raw.lower():
            raise LustSyntaxError(msg(f"잘못된 숫자 리터럴입니다: '{raw}'", f"Invalid numeric literal: '{raw}'."), start_line)
        clean = raw.replace("_", "")
        if not is_float and len(clean) > 1 and clean.startswith("0"):
            raise LustSyntaxError(
                msg(f"10진수 정수 리터럴은 불필요한 선행 0으로 시작할 수 없습니다: '{raw}' (8진수는 0o 접두어 사용)", f"Decimal integer literals cannot have leading zeros: '{raw}' (use 0o prefix for octal)."),
                start_line,
            )
        try:
            val: int | float = float(clean) if is_float else int(clean)
        except ValueError:
            if not is_float and len(clean) > 4000:
                raise LustSyntaxError(
                    msg(
                        "정수 리터럴의 자릿수가 허용 한도를 초과했습니다.",
                        "Integer literal digit count exceeded the allowed limit.",
                    ),
                    start_line,
                ) from None
            raise LustSyntaxError(
                msg(
                    f"잘못된 숫자 리터럴입니다: '{raw[:64]}'",
                    f"Invalid numeric literal: '{raw[:64]}'.",
                ),
                start_line,
            ) from None
        return Token("NUMBER", val, start_line, self.line)

    def _read_ident(self) -> Token:
        start_line = self.line
        start = self.pos
        while self.pos < self.length and (self._peek().isalnum() or self._peek() == "_"):
            self._advance()
        word = self.source[start : self.pos]
        return Token(KEYWORDS.get(word, "IDENT"), word, start_line, self.line)

    def tokenize(self) -> list[Token]:
        tokens: list[Token] = []
        while True:
            self._skip_ws_and_comments()
            if self.pos >= self.length:
                tokens.append(Token("EOF", None, self.line, self.line))
                return tokens
            ch, nxt, line = self._peek(), self._peek(1), self.line
            if ch in ("r", "R") and nxt in ('"', "'"):
                tokens.append(self._read_string(nxt, raw=True))
            elif ch == "m" and nxt in ('"', "'"):
                tokens.append(self._read_moan_string())
            elif ch in ('"', "'"):
                tokens.append(self._read_string(ch))
            elif _is_ascii_digit(ch):
                tokens.append(self._read_number())
            elif ch.isalpha() or ch == "_":
                tokens.append(self._read_ident())
            else:
                for sym, kind in MULTI_OPS:
                    if self.source.startswith(sym, self.pos):
                        for _ in sym:
                            self._advance()
                        tokens.append(Token(kind, sym, line, self.line))
                        break
                else:
                    if ch in SINGLE_OPS:
                        self._advance()
                        tokens.append(Token(SINGLE_OPS[ch], ch, line, self.line))
                    else:
                        raise LustSyntaxError(msg(f"인식할 수 없는 문자입니다: {ch!r}", f"Unrecognized character: {ch!r}."), line)
