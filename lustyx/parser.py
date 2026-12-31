from __future__ import annotations

from typing import Any, Callable, Optional

from .ast_nodes import (
    AssignStmt, BegPunishStmt, BinaryExpr, CallExpr, CaressStmt,
    ClimaxStmt, CompoundAssignStmt, ContractDecl, DeeperStmt, DictExpr,
    ExprStmt, FantasyStmt, FitsExpr, ForeplayStmt, FromInviteStmt, IndexExpr,
    InviteStmt, KeywordArg, ListExpr, LiteralExpr, LockedDeclStmt, MemberExpr,
    MoanStringExpr, OneNightExpr, PositionDecl, PostfixMutateStmt,
    PunishClause, RangeExpr, RoleDecl, RoleFieldDecl, RoleMethodDecl,
    SafewordStmt, SceneBranch, SpankStmt, ProbeStmt, TernaryExpr, ThrustStmt,
    UnaryExpr, VarDeclStmt, VarExpr,
)
from .errors import LustSyntaxError, OverstimulatedError, RESERVED_GLOBAL_TYPE_NAMES, RUNTIME_ERROR_TYPES
from .lexer import KEYWORDS, Lexer, MAX_SYNTAX_DEPTH, Token
from .containers import ParamSpec
from .oop import ContractMethodSig
from .i18n import msg


_KEYWORD_TOKEN_KINDS: frozenset[str] = frozenset(KEYWORDS.values())

_COMPOUND_OPS: dict[str, str] = {
    "PLUS_ASSIGN": "+", "MINUS_ASSIGN": "-", "STAR_ASSIGN": "*", "SLASH_ASSIGN": "/",
    "FLOORDIV_ASSIGN": "~/", "MOD_ASSIGN": "%", "POW_ASSIGN": "**", "AMP_ASSIGN": "&",
    "PIPE_ASSIGN": "|", "CARET_ASSIGN": "^", "LSHIFT_ASSIGN": "<<", "RSHIFT_ASSIGN": ">>",
}


_TOP_LEVEL_DECL_KINDS: frozenset[str] = frozenset(
    {"AT", "FOREPLAY", "INVITE", "FROM", "LOCKED", "TOUCH", "CHASTITY", "POSE", "CONTRACT", "DOM", "ROLE"}
)


_BINOP_PREC: dict[str, int] = {
    "PIPE": 1,
    "CARET": 2,
    "AMP": 3,
    "LSHIFT": 4,
    "RSHIFT": 4,
    "PLUS": 5,
    "MINUS": 5,
    "STAR": 6,
    "SLASH": 6,
    "FLOORDIV": 6,
    "MOD": 6,
}


class Parser:
    """토큰 스트림을 AST로 파싱합니다."""

    def __init__(self, tokens: list[Token], *, interactive: bool = False, _nest_depth: int = 0) -> None:
        self.tokens = tokens
        self.pos = 0
        self.interactive = interactive
        self._loop_depth = 0
        self._func_depth = 0
        self._block_depth = 0
        self._paren_depth = 0
        self._nest_depth = _nest_depth
        self._in_foreplay = False
        self._seen_foreplay = False

    def _enter_depth(self, line: int) -> None:
        self._nest_depth += 1
        if self._nest_depth > MAX_SYNTAX_DEPTH:
            raise LustSyntaxError(
                msg(
                    f"구문 중첩 깊이가 허용 한도({MAX_SYNTAX_DEPTH})를 초과했습니다.",
                    f"Syntax nesting depth exceeded the allowed limit ({MAX_SYNTAX_DEPTH}).",
                ),
                line,
            )

    def _exit_depth(self) -> None:
        self._nest_depth -= 1

    def _current(self) -> Token: return self.tokens[self.pos]
    def _peek(self, offset: int = 1) -> Token:
        idx = self.pos + offset
        return self.tokens[idx] if 0 <= idx < len(self.tokens) else self.tokens[-1]
    def _previous(self) -> Token: return self.tokens[self.pos - 1]
    def _check(self, kind: str) -> bool: return self._current().kind == kind

    def _advance_token(self) -> Token:
        tok = self._current()
        self.pos += 1
        return tok

    def _match(self, *kinds: str) -> Optional[Token]:
        return self._advance_token() if self._current().kind in kinds else None

    def _expect(self, kind: str, message: str) -> Token:
        tok = self._current()
        if tok.kind != kind:
            raise LustSyntaxError(message, tok.line)
        self.pos += 1
        return tok

    def _expect_attr_name(self, message: str) -> Token:
        tok = self._current()
        if tok.kind == "IDENT" or tok.kind in _KEYWORD_TOKEN_KINDS:
            self.pos += 1
            return tok
        raise LustSyntaxError(message, tok.line)

    def _skip_semicolons(self) -> None:
        while self._match("SEMI"):
            pass

    def _same_line_as_prev(self) -> bool:
        return self.pos == 0 or self._current().line == self._previous().end_line

    def parse_program(self) -> list[Any]:
        stmts: list[Any] = []
        self._skip_semicolons()
        while not self._check("EOF"):
            if not self.interactive and self._current().kind not in _TOP_LEVEL_DECL_KINDS:
                tok = self._current()
                if tok.kind in ("CLIMAX", "DEEPER", "SAFEWORD"):
                    stmts.append(self._parse_statement())
                else:
                    raise LustSyntaxError(
                        msg("최상위 레벨에는 선언문(invite, touch, chastity, pose, role, contract, locked)과 foreplay 블록만 올 수 있습니다. 실행 코드는 foreplay { ... } aftercare 블록 안에 작성하세요.", "Only declarations (invite, touch, chastity, pose, role, contract, locked) and a foreplay block are allowed at the top level. Write executable code inside a foreplay { ... } aftercare block."),
                        tok.line,
                    )
            else:
                stmts.append(self._parse_statement())
            self._skip_semicolons()
        return stmts

    def parse_single_expr(self) -> Any:
        self._paren_depth += 1
        try:
            expr = self._parse_expression()
        finally:
            self._paren_depth -= 1
        if not self._check("EOF"):
            tok = self._current()
            raise LustSyntaxError(msg(f"보간 표현식 뒤에 예상치 못한 토큰 '{tok.value}'가 있습니다.", f"Unexpected token '{tok.value}' after interpolation expression."), tok.line)
        return expr

    def _parse_block(self) -> list[Any]:
        open_tok = self._expect("LBRACE", msg("'{'가 필요합니다.", "Expected '{'."))
        self._enter_depth(open_tok.line)
        self._block_depth += 1
        saved_paren = self._paren_depth
        self._paren_depth = 0
        stmts: list[Any] = []
        try:
            self._skip_semicolons()
            while not self._check("RBRACE") and not self._check("EOF"):
                stmts.append(self._parse_statement())
                self._skip_semicolons()
            self._expect("RBRACE", msg("블록을 닫는 '}'가 필요합니다.", "Expected '}' to close block."))
        finally:
            self._paren_depth = saved_paren
            self._block_depth -= 1
            self._exit_depth()
        return stmts

    def _parse_loop_block(self) -> list[Any]:
        self._loop_depth += 1
        try:
            return self._parse_block()
        finally:
            self._loop_depth -= 1

    def _parse_func_block(self) -> list[Any]:
        saved_loop = self._loop_depth
        self._loop_depth = 0
        self._func_depth += 1
        try:
            return self._parse_block()
        finally:
            self._func_depth -= 1
            self._loop_depth = saved_loop

    def _parse_statement(self) -> Any:
        kind = self._current().kind
        if kind == "AT": return self._parse_decorated_position()
        if kind == "FOREPLAY": return self._parse_foreplay()
        if kind == "INVITE": return self._parse_invite()
        if kind == "FROM": return self._parse_from_invite()
        if kind == "LOCKED": return self._parse_locked_decl()
        if kind in ("TOUCH", "CHASTITY"): return self._parse_var_decl()
        if kind == "PROBE": return self._parse_probe()
        if kind == "FANTASY": return self._parse_fantasy()
        if kind == "THRUST": return self._parse_thrust()
        if kind == "CARESS": return self._parse_caress()
        if kind in ("DEEPER", "SAFEWORD"):
            tok = self._advance_token()
            if self._loop_depth <= 0:
                raise LustSyntaxError(msg(f"'{tok.value}'는 반복문(thrust/caress) 내부에서만 사용할 수 있습니다.", f"'{tok.value}' can only be used inside a loop (thrust/caress)."), tok.line)
            return DeeperStmt(tok.line) if kind == "DEEPER" else SafewordStmt(tok.line)
        if kind == "POSE": return self._parse_position(gag=False, blindfold=False)
        if kind == "CONTRACT": return self._parse_contract()
        if kind in ("DOM", "ROLE"): return self._parse_role()
        if kind == "CLIMAX": return self._parse_climax()
        if kind == "BEG": return self._parse_beg()
        if kind == "SPANK": return self._parse_spank()
        return self._parse_expr_or_assign_stmt()

    def _parse_decorator_step(self, gag: bool, blindfold: bool) -> tuple[bool, bool]:
        at_tok = self._previous()
        dname = self._expect("IDENT", msg("'@' 뒤에 데코레이터 이름이 필요합니다.", "Expected decorator name after '@'.")).value
        if dname == "gag":
            if gag: raise LustSyntaxError(msg("@gag 데코레이터가 중복 적용되었습니다.", "Duplicate @gag decorator."), at_tok.line)
            return True, blindfold
        if dname == "blindfold":
            if blindfold: raise LustSyntaxError(msg("@blindfold 데코레이터가 중복 적용되었습니다.", "Duplicate @blindfold decorator."), at_tok.line)
            return gag, True
        raise LustSyntaxError(msg(f"지원하지 않는 데코레이터입니다: '@{dname}' (@gag, @blindfold만 지원)", f"Unsupported decorator: '@{dname}' (only @gag and @blindfold are supported)."), at_tok.line)

    def _parse_decorated_position(self) -> PositionDecl:
        gag = blindfold = False
        while self._match("AT"):
            gag, blindfold = self._parse_decorator_step(gag, blindfold)
        if self._current().kind != "POSE":
            raise LustSyntaxError(msg("데코레이터(@gag/@blindfold) 뒤에는 pose 선언이 와야 합니다.", "Decorators (@gag/@blindfold) must be followed by a pose declaration."), self._current().line)
        return self._parse_position(gag=gag, blindfold=blindfold)

    def _parse_foreplay(self) -> ForeplayStmt:
        tok = self._expect("FOREPLAY", msg("'foreplay'가 필요합니다.", "Expected 'foreplay'."))
        if self._block_depth > 0:
            raise LustSyntaxError(msg("'foreplay' 블록은 파일 최상위 레벨에서만 사용할 수 있습니다.", "'foreplay' block is only allowed at the top level of a file."), tok.line)
        if self._seen_foreplay:
            raise LustSyntaxError(msg("한 파일에 'foreplay' 블록은 하나만 정의할 수 있습니다.", "Only one 'foreplay' block can be defined per file."), tok.line)
        self._seen_foreplay = True
        prev_in_foreplay = self._in_foreplay
        self._in_foreplay = True
        try:
            body = self._parse_block()
        finally:
            self._in_foreplay = prev_in_foreplay
        return ForeplayStmt(body, bool(self._match("AFTERCARE")), tok.line)

    def _parse_invite(self) -> InviteStmt:
        tok = self._expect("INVITE", msg("'invite'가 필요합니다.", "Expected 'invite'."))
        path_tok = self._expect("STRING", msg("invite 뒤에는 모듈 경로 문자열이 필요합니다.", "Expected a module path string after 'invite'."))
        alias = self._expect("IDENT", msg("'as' 뒤에 모듈 별칭(식별자)이 필요합니다.", "Expected a module alias identifier after 'as'.")).value if self._match("AS") else None
        return InviteStmt(path_tok.value, alias, tok.line)

    def _parse_from_invite(self) -> FromInviteStmt:
        tok = self._expect("FROM", msg("'from'이 필요합니다.", "Expected 'from'."))
        path_tok = self._expect("STRING", msg("from 뒤에는 모듈 경로 문자열이 필요합니다.", "Expected a module path string after 'from'."))
        self._expect("INVITE", msg("from 모듈 경로 뒤에 'invite'가 필요합니다.", "Expected 'invite' after module path in 'from' statement."))
        has_parens = bool(self._match("LPAREN"))
        items: list[tuple[str, str]] = []
        while True:
            if has_parens and self._check("RPAREN"):
                break
            orig_tok = self._expect_attr_name(msg("가져올 멤버 이름(식별자)이 필요합니다.", "Expected a member name identifier to invite."))
            if self._match("AS"):
                bind = self._expect("IDENT", msg("'as' 뒤에 별칭(식별자)이 필요합니다.", "Expected an alias identifier after 'as'.")).value
            else:
                if orig_tok.kind != "IDENT":
                    raise LustSyntaxError(
                        msg(f"예약어 멤버 '{orig_tok.value}'를 from invite로 가져올 때는 'as 별칭'을 지정해야 합니다.", f"Keyword member '{orig_tok.value}' imported via 'from ... invite' requires an 'as <alias>' clause."), orig_tok.line
                    )
                bind = orig_tok.value
            items.append((orig_tok.value, bind))
            if not self._match("COMMA"):
                break
        if has_parens:
            self._expect("RPAREN", msg("')'가 필요합니다.", "Expected ')'."))
        if not items:
            raise LustSyntaxError(msg("from ... invite에는 최소 1개의 멤버 이름이 필요합니다.", "'from ... invite' requires at least 1 member name."), tok.line)
        return FromInviteStmt(path_tok.value, items, tok.line)

    def _parse_locked_decl(self) -> LockedDeclStmt:
        tok = self._expect("LOCKED", msg("'locked'가 필요합니다.", "Expected 'locked'."))
        if self._block_depth > 0:
            raise LustSyntaxError(msg("최상위 'locked' 비공개 선언은 모듈 최상위 레벨(foreplay 바깥)에서만 사용할 수 있습니다.", "Top-level 'locked' private declarations are only allowed at module top level (outside foreplay)."), tok.line)
        cur = self._current().kind
        if cur in ("TOUCH", "CHASTITY"): decl: Any = self._parse_var_decl()
        elif cur == "POSE": decl = self._parse_position(gag=False, blindfold=False)
        elif cur == "AT": decl = self._parse_decorated_position()
        elif cur in ("DOM", "ROLE"): decl = self._parse_role()
        elif cur == "CONTRACT": decl = self._parse_contract()
        else:
            raise LustSyntaxError(msg("'locked' 뒤에는 touch, chastity, pose, role 또는 contract 선언만 올 수 있습니다.", "'locked' can only precede touch, chastity, pose, role, or contract declarations."), self._current().line)
        return LockedDeclStmt(decl, tok.line)

    def _parse_var_decl(self, *, allow_keyword_name: bool = False) -> VarDeclStmt:
        tok = self._advance_token()
        is_const = tok.kind == "CHASTITY"
        name = self._expect_attr_name(msg("변수 이름이 필요합니다.", "Expected a variable name.")) if allow_keyword_name else self._expect("IDENT", msg("변수 이름이 필요합니다.", "Expected a variable name."))
        var_name = name.value
        value = self._parse_expression() if self._match("ASSIGN") else None
        if is_const and value is None:
            raise LustSyntaxError(msg(f"chastity 상수 '{var_name}' 선언에는 '= 초기값'이 필수입니다.", f"chastity constant '{var_name}' requires an '= initial_value' initializer."), tok.line)
        return VarDeclStmt(var_name, value, is_const, tok.line)

    def _parse_probe(self) -> ProbeStmt:
        if not self._match("PROBE"):
            raise LustSyntaxError(msg("'probe'가 필요합니다.", "Expected 'probe'."), self._current().line)
        tok = self._previous()
        self._enter_depth(tok.line)
        try:
            cond = self._parse_expression()
            then_body = self._parse_block()
            else_body = None
            if self._match("DENY"):
                else_body = [self._parse_probe()] if self._check("PROBE") else self._parse_block()
            return ProbeStmt(cond, then_body, else_body, tok.line)
        finally:
            self._exit_depth()

    def _parse_fantasy(self) -> FantasyStmt:
        tok = self._expect("FANTASY", msg("'fantasy'가 필요합니다.", "Expected 'fantasy'."))
        subject = self._parse_expression()
        self._expect("LBRACE", msg("fantasy 본문을 여는 '{'가 필요합니다.", "Expected '{' to open fantasy body."))
        scenes: list[SceneBranch] = []
        default_body: Optional[list[Any]] = None
        self._skip_semicolons()
        while not self._check("RBRACE") and not self._check("EOF"):
            if self._match("SCENE"):
                s_tok = self._previous()
                if default_body is not None:
                    raise LustSyntaxError(msg("'deny' 기본 분기 뒤에 추가 'scene' 분기를 둘 수 없습니다.", "Cannot add a 'scene' branch after the default 'deny' branch."), s_tok.line)
                values = [self._parse_expression()]
                while self._match("COMMA"):
                    values.append(self._parse_expression())
                scenes.append(SceneBranch(values, self._parse_block()))
            elif self._match("DENY"):
                r_tok = self._previous()
                if default_body is not None:
                    raise LustSyntaxError(msg("fantasy 블록에 'deny' 기본 분기는 한 번만 둘 수 있습니다.", "Only one default 'deny' branch is allowed in a fantasy block."), r_tok.line)
                default_body = self._parse_block()
            else:
                raise LustSyntaxError(msg("fantasy 블록 내부에는 'scene' 또는 'deny'만 올 수 있습니다.", "Only 'scene' or 'deny' branches are allowed inside a fantasy block."), self._current().line)
            self._skip_semicolons()
        self._expect("RBRACE", msg("fantasy 블록을 닫는 '}'가 필요합니다.", "Expected '}' to close fantasy block."))
        return FantasyStmt(subject, scenes, default_body, tok.line)

    def _parse_thrust(self) -> ThrustStmt:
        tok = self._expect("THRUST", msg("'thrust'가 필요합니다.", "Expected 'thrust'."))
        cond = self._parse_expression()
        return ThrustStmt(cond, self._parse_loop_block(), tok.line)

    def _parse_caress(self) -> CaressStmt:
        tok = self._expect("CARESS", msg("'caress'가 필요합니다.", "Expected 'caress'."))
        first = self._expect("IDENT", msg("반복 변수 이름이 필요합니다.", "Expected a loop variable name.")).value
        second = None
        if self._match("COMMA"):
            second_tok = self._expect("IDENT", msg("두 번째 반복 변수 이름이 필요합니다.", "Expected a second loop variable name."))
            if second_tok.value == first:
                raise LustSyntaxError(msg(f"caress 반복 변수 이름이 중복되었습니다: '{second_tok.value}'", f"Duplicate caress loop variable name: '{second_tok.value}'."), second_tok.line)
            second = second_tok.value
        self._expect("IN", msg("'caress' 반복 변수 뒤에 'in'이 필요합니다.", "Expected 'in' after 'caress' loop variable."))
        iterable = self._parse_expression()
        return CaressStmt(first, second, iterable, self._parse_loop_block(), tok.line)

    def _parse_params(self) -> list[ParamSpec]:
        open_tok = self._expect("LPAREN", msg("매개변수 목록을 여는 '('가 필요합니다.", "Expected '(' to open parameter list."))
        self._enter_depth(open_tok.line)
        params: list[ParamSpec] = []
        seen_names: set[str] = set()
        seen_default = False
        self._paren_depth += 1
        try:
            while not self._check("RPAREN"):
                p_tok = self._expect("IDENT", msg("매개변수 이름이 필요합니다.", "Expected a parameter name."))
                if p_tok.value in seen_names:
                    raise LustSyntaxError(msg(f"중복된 매개변수 이름입니다: '{p_tok.value}'", f"Duplicate parameter name: '{p_tok.value}'."), p_tok.line)
                seen_names.add(p_tok.value)
                if self._match("ASSIGN"):
                    seen_default = True
                    default_expr = self._parse_expression()
                else:
                    if seen_default:
                        raise LustSyntaxError(msg("기본값이 있는 매개변수 뒤에 기본값이 없는 매개변수를 둘 수 없습니다.", "Non-default parameter cannot follow a parameter with a default value."), p_tok.line)
                    default_expr = None
                params.append(ParamSpec(p_tok.value, default_expr))
                if not self._match("COMMA"):
                    break
            self._expect("RPAREN", msg("매개변수 목록을 닫는 ')'가 필요합니다.", "Expected ')' to close parameter list."))
        finally:
            self._paren_depth -= 1
            self._exit_depth()
        return params

    def _parse_position(self, *, gag: bool, blindfold: bool, allow_keyword_name: bool = False) -> PositionDecl:
        if not self._match("POSE"):
            raise LustSyntaxError(msg("'pose'가 필요합니다.", "Expected 'pose'."), self._current().line)
        tok = self._previous()
        name = (self._expect_attr_name(msg("함수 이름이 필요합니다.", "Expected a function name.")) if allow_keyword_name else self._expect("IDENT", msg("함수 이름이 필요합니다.", "Expected a function name."))).value
        params = self._parse_params()
        return PositionDecl(name, params, self._parse_func_block(), gag, blindfold, tok.line)

    def _parse_dotted_name_expr(self, first_msg: str, attr_msg: str) -> tuple[str, Any]:
        first_tok = self._expect("IDENT", first_msg)
        full = first_tok.value
        expr: Any = VarExpr(first_tok.value, first_tok.line)
        while self._match("DOT"):
            attr_tok = self._expect_attr_name(attr_msg)
            full += "." + attr_tok.value
            expr = MemberExpr(expr, attr_tok.value, attr_tok.line)
        return full, expr

    def _parse_contract(self) -> ContractDecl:
        tok = self._expect("CONTRACT", msg("'contract'가 필요합니다.", "Expected 'contract'."))
        name = self._expect("IDENT", msg("contract 이름이 필요합니다.", "Expected a contract name.")).value
        self._expect("LBRACE", msg("contract 본문을 여는 '{'가 필요합니다.", "Expected '{' to open contract body."))
        methods: list[ContractMethodSig] = []
        seen_methods: set[str] = set()
        self._skip_semicolons()
        while not self._check("RBRACE") and not self._check("EOF"):
            if self._match("EXPOSED"):
                if self._check("EXPOSED"):
                    raise LustSyntaxError(msg("'exposed' 수식어는 메서드당 한 번만 지정할 수 있습니다.", "The 'exposed' modifier can only be specified once per method."), self._current().line)
            if not self._match("POSE"):
                raise LustSyntaxError(msg("contract 내부에는 '[exposed] pose 이름(매개변수)' 형식의 메서드 규약만 선언할 수 있습니다.", "Only method signatures in the form '[exposed] pose name(params)' are allowed inside a contract."), self._current().line)
            m_tok = self._expect_attr_name(msg("규약 메서드 이름이 필요합니다.", "Expected a contract method name."))
            if m_tok.value in seen_methods:
                raise LustSyntaxError(msg(f"contract '{name}'에 메서드 '{m_tok.value}'가 중복 선언되었습니다.", f"Duplicate method '{m_tok.value}' in contract '{name}'."), m_tok.line)
            seen_methods.add(m_tok.value)
            methods.append(ContractMethodSig(m_tok.value, self._parse_params()))
            self._skip_semicolons()
        self._expect("RBRACE", msg("contract 본문을 닫는 '}'가 필요합니다.", "Expected '}' to close contract body."))
        return ContractDecl(name, methods, tok.line)

    def _parse_role(self) -> RoleDecl:
        start_tok = self._current()
        is_dom = bool(self._match("DOM"))
        self._expect("ROLE", msg("'role' 키워드가 필요합니다.", "Expected 'role' keyword."))
        name = self._expect("IDENT", msg("role 이름이 필요합니다.", "Expected a role name.")).value
        parent_name: Optional[str] = None
        parent_expr: Optional[Any] = None
        if self._match("SUB"):
            parent_name, parent_expr = self._parse_dotted_name_expr(msg("상속받을 상위 dom role 이름이 필요합니다.", "Expected a parent dom role name to inherit from."), msg("상위 dom role 속성 이름이 필요합니다.", "Expected a parent dom role attribute name."))
        contracts: list[str] = []
        contract_exprs: list[Any] = []
        if self._match("BINDS"):
            while True:
                cname, cexpr = self._parse_dotted_name_expr(msg("이행할 contract 이름이 필요합니다.", "Expected a contract name to implement."), msg("contract 속성 이름이 필요합니다.", "Expected a contract attribute name."))
                contracts.append(cname)
                contract_exprs.append(cexpr)
                if not self._match("COMMA"):
                    break
        self._expect("LBRACE", msg("role 본문을 여는 '{'가 필요합니다.", "Expected '{' to open role body."))
        fields: list[RoleFieldDecl] = []
        methods: list[RoleMethodDecl] = []
        seen_inst_fields: dict[str, bool] = {}
        seen_static_fields: dict[str, bool] = {}
        seen_inst_methods: set[str] = set()
        seen_static_methods: set[str] = set()
        self._skip_semicolons()
        while not self._check("RBRACE") and not self._check("EOF"):
            gag = blindfold = vis_set = is_override = is_static = False
            visibility = "exposed"
            while True:
                if self._match("AT"):
                    gag, blindfold = self._parse_decorator_step(gag, blindfold)
                elif self._match("EXPOSED", "INTIMATE", "LOCKED"):
                    if vis_set: raise LustSyntaxError(msg("접근 제어자는 멤버당 한 번만 지정할 수 있습니다.", "Access modifier can only be specified once per member."), self._previous().line)
                    visibility = self._previous().value
                    vis_set = True
                elif self._match("OBEY"):
                    if is_override: raise LustSyntaxError(msg("'obey' 수식어는 멤버당 한 번만 지정할 수 있습니다.", "The 'obey' modifier can only be specified once per member."), self._previous().line)
                    is_override = True
                elif self._match("FREEUSE"):
                    if is_static: raise LustSyntaxError(msg("'freeuse' 수식어는 멤버당 한 번만 지정할 수 있습니다.", "The 'freeuse' modifier can only be specified once per member."), self._previous().line)
                    is_static = True
                else:
                    break
            cur = self._current()
            if cur.kind in ("TOUCH", "CHASTITY"):
                if gag or blindfold or is_override:
                    raise LustSyntaxError(msg("데코레이터(@)와 obey는 pose 메서드 선언에만 붙일 수 있습니다.", "Decorators (@) and 'obey' can only be applied to pose method declarations."), cur.line)
                vd = self._parse_var_decl(allow_keyword_name=True)
                seen_map = seen_static_fields if is_static else seen_inst_fields
                other_methods = seen_static_methods if is_static else seen_inst_methods
                if vd.name in other_methods:
                    kind_label = msg("freeuse(정적)", "freeuse (static)") if is_static else msg("인스턴스", "instance")
                    raise LustSyntaxError(
                        msg(f"role '{name}'에 같은 이름의 {kind_label} 메서드와 필드 '{vd.name}'를 함께 선언할 수 없습니다.", f"Cannot declare both {kind_label} method and field '{vd.name}' in role '{name}'."),
                        vd.line,
                    )
                if vd.name in seen_map:
                    if not seen_map[vd.name]:
                        kind_label = msg("freeuse(정적) 필드", "freeuse (static) field") if is_static else msg("인스턴스 필드", "instance field")
                        raise LustSyntaxError(msg(f"role '{name}'에 {kind_label} '{vd.name}'가 중복 선언되었습니다.", f"Duplicate {kind_label} '{vd.name}' in role '{name}'."), vd.line)
                else:
                    seen_map[vd.name] = vd.is_const
                fields.append(RoleFieldDecl(vd.name, vd.value, vd.is_const, visibility, is_static, vd.line))
            elif cur.kind == "POSE":
                if is_static and is_override:
                    raise LustSyntaxError(msg("freeuse(정적) 메서드는 obey로 오버라이드할 수 없습니다.", "freeuse (static) methods cannot be overridden with 'obey'."), cur.line)
                pd = self._parse_position(gag=gag, blindfold=blindfold, allow_keyword_name=True)
                if is_static and pd.name in ("init", "voice"):
                    raise LustSyntaxError(msg(f"특수 메서드 '{pd.name}'는 freeuse(정적)로 선언할 수 없습니다.", f"Special method '{pd.name}' cannot be declared as freeuse (static)."), pd.line)
                seen_set = seen_static_methods if is_static else seen_inst_methods
                other_fields = seen_static_fields if is_static else seen_inst_fields
                if pd.name in other_fields:
                    kind_label = msg("freeuse(정적)", "freeuse (static)") if is_static else msg("인스턴스", "instance")
                    raise LustSyntaxError(
                        msg(f"role '{name}'에 같은 이름의 {kind_label} 필드와 메서드 '{pd.name}'를 함께 선언할 수 없습니다.", f"Cannot declare both {kind_label} field and method '{pd.name}' in role '{name}'."),
                        pd.line,
                    )
                if pd.name in seen_set:
                    kind_label = msg("freeuse(정적) 메서드", "freeuse (static) method") if is_static else msg("메서드", "method")
                    raise LustSyntaxError(msg(f"role '{name}'에 {kind_label} '{pd.name}'가 중복 선언되었습니다.", f"Duplicate {kind_label} '{pd.name}' in role '{name}'."), pd.line)
                seen_set.add(pd.name)
                methods.append(RoleMethodDecl(pd.name, pd.params, pd.body, pd.gag, pd.blindfold, visibility, is_override, is_static, pd.line))
            else:
                raise LustSyntaxError(msg("role 본문에는 필드(touch/chastity) 또는 메서드(pose)만 선언할 수 있습니다.", "Only fields (touch/chastity) or methods (pose) can be declared in a role body."), cur.line)
            self._skip_semicolons()
        self._expect("RBRACE", msg("role 본문을 닫는 '}'가 필요합니다.", "Expected '}' to close role body."))
        return RoleDecl(name, is_dom, parent_name, parent_expr, contracts, contract_exprs, fields, methods, start_tok.line)

    def _parse_climax(self) -> ClimaxStmt:
        tok = self._expect("CLIMAX", msg("'climax'가 필요합니다.", "Expected 'climax'."))
        if self._func_depth <= 0 and not self._in_foreplay:
            raise LustSyntaxError(msg("'climax'는 pose, 화살표 함수(->) 또는 foreplay 블록 내부에서만 사용할 수 있습니다.", "'climax' can only be used inside a pose, arrow function (->), or foreplay block."), tok.line)
        val = None
        if not self._check("RBRACE") and not self._check("SEMI") and not self._check("EOF") and self._same_line_as_prev():
            val = self._parse_expression()
        return ClimaxStmt(val, tok.line)

    def _validate_soothe_stmts(self, stmts: list[Any], *, in_loop: bool) -> None:
        for s in stmts:
            if isinstance(s, ClimaxStmt):
                raise LustSyntaxError(msg("'soothe' 블록에서는 'climax'로 바깥 함수나 foreplay로 빠져나갈 수 없습니다.", "Cannot use 'climax' inside a 'soothe' block to exit an enclosing function or foreplay block."), s.line)
            if isinstance(s, (SafewordStmt, DeeperStmt)) and not in_loop:
                kw = "safeword" if isinstance(s, SafewordStmt) else "deeper"
                raise LustSyntaxError(msg(f"'soothe' 블록에서는 '{kw}'로 바깥 반복문을 빠져나갈 수 없습니다.", f"Cannot use '{kw}' inside a 'soothe' block to exit an enclosing loop."), s.line)
            if isinstance(s, ProbeStmt):
                self._validate_soothe_stmts(s.then_body, in_loop=in_loop)
                if s.else_body is not None:
                    self._validate_soothe_stmts(s.else_body, in_loop=in_loop)
            elif isinstance(s, FantasyStmt):
                for br in s.scenes:
                    self._validate_soothe_stmts(br.body, in_loop=in_loop)
                if s.default_body is not None:
                    self._validate_soothe_stmts(s.default_body, in_loop=in_loop)
            elif isinstance(s, (ThrustStmt, CaressStmt)):
                self._validate_soothe_stmts(s.body, in_loop=True)
            elif isinstance(s, BegPunishStmt):
                self._validate_soothe_stmts(s.try_body, in_loop=in_loop)
                for p in s.punish_clauses:
                    self._validate_soothe_stmts(p.body, in_loop=in_loop)
                if s.soothe_body is not None:
                    self._validate_soothe_stmts(s.soothe_body, in_loop=in_loop)

    def _parse_beg(self) -> BegPunishStmt:
        tok = self._expect("BEG", msg("'beg'가 필요합니다.", "Expected 'beg'."))
        try_body = self._parse_block()
        punish_clauses: list[PunishClause] = []
        has_catch_all = False
        while self._match("PUNISH"):
            p_tok = self._previous()
            if has_catch_all:
                raise LustSyntaxError(msg("전체 예외를 포착하는 punish (err) 뒤에 추가 punish 블록을 둘 수 없습니다.", "Cannot add another 'punish' clause after a catch-all 'punish (err)'."), p_tok.line)
            self._expect("LPAREN", msg("'punish' 뒤에 '('가 필요합니다.", "Expected '(' after 'punish'."))
            first_tok = self._expect("IDENT", msg("예외 변수 또는 예외 타입 이름이 필요합니다.", "Expected an error variable or error type name."))
            err_types: Optional[list[str]] = None
            if self._check("COMMA") or self._check("AS"):
                err_type_toks = [first_tok]
                while self._match("COMMA"):
                    err_type_toks.append(self._expect("IDENT", msg("예외 타입 이름이 필요합니다.", "Expected an error type name.")))
                for et in err_type_toks:
                    if et.value not in RUNTIME_ERROR_TYPES:
                        raise LustSyntaxError(msg(f"punish 절에서 포착할 수 없는 예외 타입입니다: '{et.value}'", f"Error type cannot be caught in a punish clause: '{et.value}'."), et.line)
                err_types = [et.value for et in err_type_toks]
                self._expect("AS", msg("예외 타입 지정 뒤에는 'as 변수명'이 필요합니다.", "Expected 'as <var>' after error type specification."))
                err_name_tok = self._expect("IDENT", msg("예외 변수 이름이 필요합니다.", "Expected an error variable name."))
                if err_name_tok.value in RESERVED_GLOBAL_TYPE_NAMES:
                    raise LustSyntaxError(
                        msg(
                            f"예약된 내장 타입 이름 '{err_name_tok.value}'은(는) 예외 변수명으로 사용할 수 없습니다.",
                            f"Reserved built-in type name '{err_name_tok.value}' cannot be used as an error variable name.",
                        ),
                        err_name_tok.line,
                    )
                err_name = err_name_tok.value
            else:
                if first_tok.value in RUNTIME_ERROR_TYPES:
                    raise LustSyntaxError(
                        msg(
                            f"예외 타입 '{first_tok.value}' 뒤에는 'as 변수명'이 필요합니다. (예: punish ({first_tok.value} as err))",
                            f"Expected 'as <var>' after error type '{first_tok.value}' (e.g., punish ({first_tok.value} as err)).",
                        ),
                        first_tok.line,
                    )
                if first_tok.value in RESERVED_GLOBAL_TYPE_NAMES:
                    raise LustSyntaxError(
                        msg(
                            f"예약된 내장 타입 이름 '{first_tok.value}'은(는) 예외 변수명으로 사용할 수 없습니다.",
                            f"Reserved built-in type name '{first_tok.value}' cannot be used as an error variable name.",
                        ),
                        first_tok.line,
                    )
                err_name = first_tok.value
                has_catch_all = True
            self._expect("RPAREN", msg("')'가 필요합니다.", "Expected ')'."))
            punish_clauses.append(PunishClause(err_types, err_name, self._parse_block(), p_tok.line))

        soothe_body = None
        if self._match("SOOTHE"):
            soothe_body = self._parse_block()
            self._validate_soothe_stmts(soothe_body, in_loop=False)
        if not punish_clauses and soothe_body is None:
            raise LustSyntaxError(msg("'beg' 블록 뒤에는 'punish' 또는 'soothe'가 필요합니다.", "Expected 'punish' or 'soothe' after 'beg' block."), self._current().line)
        return BegPunishStmt(try_body, punish_clauses, soothe_body, tok.line)

    def _parse_spank(self) -> SpankStmt:
        tok = self._expect("SPANK", msg("'spank'가 필요합니다.", "Expected 'spank'."))
        val = None
        if not self._check("RBRACE") and not self._check("SEMI") and not self._check("EOF") and self._same_line_as_prev():
            val = self._parse_expression()
        return SpankStmt(val, tok.line)

    def _parse_expr_or_assign_stmt(self) -> Any:
        expr = self._parse_expression()
        is_grouped = self._previous().kind == "RPAREN"
        if self._match("ASSIGN"):
            tok = self._previous()
            if is_grouped or not isinstance(expr, (VarExpr, IndexExpr, MemberExpr)):
                raise LustSyntaxError(msg("대입('=')의 왼쪽은 변수, 속성 또는 인덱스 접근이어야 합니다.", "Left-hand side of assignment ('=') must be a variable, attribute, or index expression."), tok.line)
            return AssignStmt(expr, self._parse_expression(), tok.line)
        if self._current().kind in _COMPOUND_OPS:
            op_tok = self._advance_token()
            if is_grouped or not isinstance(expr, (VarExpr, IndexExpr, MemberExpr)):
                raise LustSyntaxError(msg(f"복합 대입('{op_tok.value}')의 왼쪽은 변수, 속성 또는 인덱스 접근이어야 합니다.", f"Left-hand side of compound assignment ('{op_tok.value}') must be a variable, attribute, or index expression."), op_tok.line)
            return CompoundAssignStmt(expr, _COMPOUND_OPS[op_tok.kind], self._parse_expression(), op_tok.line)
        if self._current().kind in ("HARDER", "GENTLER") and self._same_line_as_prev():
            op_tok = self._advance_token()
            if is_grouped or not isinstance(expr, (VarExpr, IndexExpr, MemberExpr)):
                raise LustSyntaxError(msg(f"'{op_tok.value}'는 변수, 속성 또는 인덱스 접근에만 사용할 수 있습니다.", f"'{op_tok.value}' can only be applied to a variable, attribute, or index expression."), op_tok.line)
            return PostfixMutateStmt(expr, op_tok.value, op_tok.line)
        return ExprStmt(expr, getattr(expr, "line", self._current().line))

    # --- Expression Precedence ---

    def _parse_expression(self) -> Any:
        if self._check("IDENT") and self._peek(1).kind == "ARROW":
            param_tok = self._advance_token()
            self._advance_token()
            return self._parse_lambda_body([ParamSpec(param_tok.value, None)], param_tok.line)
        if self._check("LPAREN") and self._looks_like_arrow_lambda():
            tok = self._current()
            params = self._parse_params()
            self._expect("ARROW", msg("화살표 함수 매개변수 뒤에 '->'가 필요합니다.", "Expected '->' after arrow function parameters."))
            return self._parse_lambda_body(params, tok.line)
        cond = self._parse_or()
        if self._match("QUESTION"):
            tok = self._previous()
            self._enter_depth(tok.line)
            try:
                t_expr = self._parse_expression()
                self._expect("COLON", msg("삼항 연산자 '?' 뒤에 ':'가 필요합니다.", "Expected ':' after ternary operator '?'."))
                return TernaryExpr(cond, t_expr, self._parse_expression(), tok.line)
            finally:
                self._exit_depth()
        return cond

    def _parse_or(self) -> Any:
        # Iterative precedence parser for: or (1) < and (2) < prefix not < ==, != (3)
        or_values: list[Any] = []
        or_ops: list[Token] = []
        and_values: list[Any] = []
        and_ops: list[Token] = []

        while True:
            nots: list[Token] = []
            while self._match("NOT"):
                tok = self._previous()
                if self._nest_depth + len(nots) + 1 > MAX_SYNTAX_DEPTH:
                    raise LustSyntaxError(
                        msg(
                            f"구문 중첩 깊이가 허용 한도({MAX_SYNTAX_DEPTH})를 초과했습니다.",
                            f"Syntax nesting depth exceeded the allowed limit ({MAX_SYNTAX_DEPTH}).",
                        ),
                        tok.line,
                    )
                nots.append(tok)
            val = self._parse_comparison()
            while self._match("EQ", "NEQ"):
                eq_tok = self._previous()
                val = BinaryExpr(eq_tok.value, val, self._parse_comparison(), eq_tok.line)
            for nt in reversed(nots):
                val = UnaryExpr("not", val, nt.line)
            and_values.append(val)

            if self._match("AND"):
                and_ops.append(self._previous())
                continue
            and_res = and_values[0]
            for op_tok, rhs in zip(and_ops, and_values[1:]):
                and_res = BinaryExpr(op_tok.value, and_res, rhs, op_tok.line)
            and_values.clear()
            and_ops.clear()
            or_values.append(and_res)
            if self._match("OR"):
                or_ops.append(self._previous())
                continue
            break

        res = or_values[0]
        for op_tok, rhs in zip(or_ops, or_values[1:]):
            res = BinaryExpr(op_tok.value, res, rhs, op_tok.line)
        return res

    def _parse_comparison(self) -> Any:
        expr = self._parse_range()
        if self._match("LT", "LTE", "GT", "GTE", "IN"):
            tok = self._previous()
            expr = BinaryExpr(tok.value, expr, self._parse_range(), tok.line)
        elif self._check("NOT") and self._peek(1).kind == "IN":
            tok = self._advance_token()
            self._advance_token()
            expr = BinaryExpr("not in", expr, self._parse_range(), tok.line)
        elif self._match("FITS"):
            tok = self._previous()
            expr = FitsExpr(expr, self._parse_range(), tok.line)
        return expr

    def _parse_range(self) -> Any:
        if self._match("EDGING", "TILL"):
            tok = self._previous()
            end_expr = self._parse_bitor()
            step_expr = self._parse_bitor() if self._match("PACE") else None
            return RangeExpr(LiteralExpr(0, tok.line), end_expr, tok.kind != "EDGING", step_expr, tok.line)
        expr = self._parse_bitor()
        if self._match("EDGING", "TILL"):
            tok = self._previous()
            end_expr = self._parse_bitor()
            step_expr = self._parse_bitor() if self._match("PACE") else None
            expr = RangeExpr(expr, end_expr, tok.kind != "EDGING", step_expr, tok.line)
        return expr

    def _parse_bitor(self) -> Any:
        values: list[Any] = [self._parse_unary()]
        ops: list[tuple[Token, int]] = []
        while True:
            tok = self._current()
            prec = _BINOP_PREC.get(tok.kind)
            if prec is None:
                break
            if tok.kind in ("PLUS", "MINUS") and not (self._paren_depth > 0 or self._same_line_as_prev()):
                break
            self._advance_token()
            while ops and ops[-1][1] >= prec:
                op_tok, _ = ops.pop()
                right = values.pop()
                left = values.pop()
                values.append(BinaryExpr(op_tok.value, left, right, op_tok.line))
            ops.append((tok, prec))
            values.append(self._parse_unary())
        while ops:
            op_tok, _ = ops.pop()
            right = values.pop()
            left = values.pop()
            values.append(BinaryExpr(op_tok.value, left, right, op_tok.line))
        return values[0]

    def _parse_unary(self) -> Any:
        pow_stack: list[tuple[Token, Any, list[Token]]] = []
        total_depth = 0
        while True:
            prefix_toks: list[Token] = []
            while self._match("PLUS", "MINUS", "TILDE"):
                tok = self._previous()
                total_depth += 1
                if self._nest_depth + total_depth > MAX_SYNTAX_DEPTH:
                    raise LustSyntaxError(
                        msg(
                            f"구문 중첩 깊이가 허용 한도({MAX_SYNTAX_DEPTH})를 초과했습니다.",
                            f"Syntax nesting depth exceeded the allowed limit ({MAX_SYNTAX_DEPTH}).",
                        ),
                        tok.line,
                    )
                prefix_toks.append(tok)
            expr = self._parse_postfix()
            if self._match("POW"):
                pow_tok = self._previous()
                total_depth += 1
                if self._nest_depth + total_depth > MAX_SYNTAX_DEPTH:
                    raise LustSyntaxError(
                        msg(
                            f"구문 중첩 깊이가 허용 한도({MAX_SYNTAX_DEPTH})를 초과했습니다.",
                            f"Syntax nesting depth exceeded the allowed limit ({MAX_SYNTAX_DEPTH}).",
                        ),
                        pow_tok.line,
                    )
                pow_stack.append((pow_tok, expr, prefix_toks))
                continue
            for tok in reversed(prefix_toks):
                expr = UnaryExpr(tok.value, expr, tok.line)
            while pow_stack:
                pow_tok, base_expr, base_prefixes = pow_stack.pop()
                expr = BinaryExpr("**", base_expr, expr, pow_tok.line)
                for tok in reversed(base_prefixes):
                    expr = UnaryExpr(tok.value, expr, tok.line)
            return expr

    def _parse_postfix(self) -> Any:
        expr = self._parse_primary()
        while True:
            if self._match("DOT"):
                tok = self._previous()
                attr = self._expect_attr_name(msg("'.' 뒤에 속성 또는 메서드 이름이 필요합니다.", "Expected an attribute or method name after '.'.")).value
                expr = MemberExpr(expr, attr, tok.line)
            elif self._check("LPAREN") and self._same_line_as_prev():
                lp = self._advance_token()
                self._enter_depth(lp.line)
                try:
                    expr = CallExpr(expr, self._parse_call_args(), lp.line)
                finally:
                    self._exit_depth()
            elif self._check("LBRACKET") and self._same_line_as_prev():
                lb = self._advance_token()
                self._enter_depth(lb.line)
                self._paren_depth += 1
                try:
                    idx_expr = self._parse_expression()
                    self._expect("RBRACKET", msg("인덱스를 닫는 ']'가 필요합니다.", "Expected ']' to close index expression."))
                finally:
                    self._paren_depth -= 1
                    self._exit_depth()
                expr = IndexExpr(expr, idx_expr, lb.line)
            else:
                break
        return expr

    def _parse_call_args(self) -> list[Any]:
        args: list[Any] = []
        seen_kw = False
        self._paren_depth += 1
        try:
            while not self._check("RPAREN"):
                if (self._check("IDENT") or self._current().kind in _KEYWORD_TOKEN_KINDS) and self._peek(1).kind == "ASSIGN":
                    name_tok = self._advance_token()
                    self._advance_token()
                    seen_kw = True
                    args.append(KeywordArg(name_tok.value, self._parse_expression(), name_tok.line))
                else:
                    if seen_kw:
                        raise LustSyntaxError(msg("키워드 인자 뒤에 위치 인자를 둘 수 없습니다.", "Positional argument cannot follow a keyword argument."), self._current().line)
                    args.append(self._parse_expression())
                if not self._match("COMMA"):
                    break
            self._expect("RPAREN", msg("함수 호출을 닫는 ')'가 필요합니다.", "Expected ')' to close function call."))
        finally:
            self._paren_depth -= 1
        return args

    def _looks_like_dict_literal(self) -> bool:
        if not self._check("LBRACE"):
            return False
        i = self.pos + 1
        if i >= len(self.tokens):
            return False
        if self.tokens[i].kind == "RBRACE":
            return False
        stmt_starters = {
            "FOREPLAY", "TOUCH", "CHASTITY", "PROBE", "FANTASY", "THRUST", "CARESS",
            "DEEPER", "SAFEWORD", "POSE", "CLIMAX", "BEG", "SPANK", "CONTRACT",
            "DOM", "ROLE", "LOCKED", "FROM", "INVITE", "AT",
        }
        if self.tokens[i].kind in stmt_starters:
            return False
        depth = 0
        ternary_depth = 0
        while i < len(self.tokens):
            kind = self.tokens[i].kind
            if kind in ("LPAREN", "LBRACKET", "LBRACE"):
                depth += 1
            elif kind in ("RPAREN", "RBRACKET", "RBRACE"):
                if depth == 0:
                    return False
                depth -= 1
            elif depth == 0:
                if kind == "QUESTION":
                    ternary_depth += 1
                elif kind == "COLON":
                    if ternary_depth > 0:
                        ternary_depth -= 1
                    else:
                        return True
                elif kind in ("SEMI", "EOF"):
                    return False
            i += 1
        return False

    def _looks_like_arrow_lambda(self) -> bool:
        if not self._check("LPAREN"):
            return False
        depth = 0
        i = self.pos
        n = len(self.tokens)
        while i < n:
            kind = self.tokens[i].kind
            if kind in ("LPAREN", "LBRACKET", "LBRACE"):
                depth += 1
            elif kind in ("RPAREN", "RBRACKET", "RBRACE"):
                depth -= 1
                if depth == 0:
                    return kind == "RPAREN" and i + 1 < n and self.tokens[i + 1].kind == "ARROW"
            i += 1
        return False

    def _parse_lambda_body(self, params: list[ParamSpec], line: int) -> OneNightExpr:
        self._enter_depth(line)
        try:
            if self._check("LBRACE") and not self._looks_like_dict_literal():
                return OneNightExpr(params, self._parse_func_block(), True, line)
            return OneNightExpr(params, self._parse_expression(), False, line)
        finally:
            self._exit_depth()

    def _parse_primary(self) -> Any:
        tok = self._current()
        if self._match("NUMBER", "STRING"): return LiteralExpr(tok.value, tok.line)
        if self._match("HARD"): return LiteralExpr(True, tok.line)
        if self._match("SOFT"): return LiteralExpr(False, tok.line)
        if self._match("DRY"): return LiteralExpr(None, tok.line)
        if self._match("MOAN_STRING"):
            self._enter_depth(tok.line)
            try:
                parts = [
                    ("lit", p)
                    if k == "lit"
                    else (
                        "expr",
                        Parser(
                            Lexer(p[0], start_line=p[1], _nest_depth=self._nest_depth).tokenize(),
                            _nest_depth=self._nest_depth,
                        ).parse_single_expr(),
                    )
                    for k, p in tok.value
                ]
            finally:
                self._exit_depth()
            return MoanStringExpr(parts, tok.line)
        if self._match("IDENT", "SELF"): return VarExpr(tok.value, tok.line)
        if self._match("MASTER"):
            if not self._check("DOT"):
                raise LustSyntaxError(msg("'master'는 'master.메서드(...)' 형태로만 사용할 수 있습니다.", "'master' can only be used in the form 'master.method(...)'."), tok.line)
            return VarExpr(tok.value, tok.line)
        if self._check("LBRACE"):
            tok = self._advance_token()
            self._enter_depth(tok.line)
            entries: list[tuple[Any, Any]] = []
            self._paren_depth += 1
            try:
                while not self._check("RBRACE"):
                    key_expr = self._parse_expression()
                    self._expect("COLON", msg("딕셔너리 키와 값 사이에 ':'가 필요합니다.", "Expected ':' between Dict key and value."))
                    entries.append((key_expr, self._parse_expression()))
                    if not self._match("COMMA"):
                        break
                self._expect("RBRACE", msg("딕셔너리를 닫는 '}'가 필요합니다.", "Expected '}' to close Dict literal."))
            finally:
                self._paren_depth -= 1
                self._exit_depth()
            return DictExpr(entries, tok.line)
        if self._match("LBRACKET"):
            self._enter_depth(tok.line)
            elements: list[Any] = []
            self._paren_depth += 1
            try:
                while not self._check("RBRACKET"):
                    elements.append(self._parse_expression())
                    if not self._match("COMMA"):
                        break
                self._expect("RBRACKET", msg("리스트를 닫는 ']'가 필요합니다.", "Expected ']' to close List literal."))
            finally:
                self._paren_depth -= 1
                self._exit_depth()
            return ListExpr(elements, tok.line)
        if self._match("LPAREN"):
            self._enter_depth(tok.line)
            self._paren_depth += 1
            try:
                expr = self._parse_expression()
                self._expect("RPAREN", msg("괄호를 닫는 ')'가 필요합니다.", "Expected ')' to close parenthesized expression."))
            finally:
                self._paren_depth -= 1
                self._exit_depth()
            return expr
        tok_desc = msg("파일 끝(EOF)", "end of file (EOF)") if tok.kind == "EOF" else f"'{tok.value}'"
        raise LustSyntaxError(msg(f"예상치 못한 토큰입니다: {tok_desc}", f"Unexpected token: {tok_desc}."), tok.line)

    def _parse_dict(self) -> DictExpr:
        tok = self._expect("LBRACE", msg("딕셔너리를 여는 '{'가 필요합니다.", "Expected '{' to open Dict literal."))
        self._enter_depth(tok.line)
        entries: list[tuple[Any, Any]] = []
        self._paren_depth += 1
        try:
            while not self._check("RBRACE"):
                key_expr = self._parse_expression()
                self._expect("COLON", msg("딕셔너리 키와 값 사이에 ':'가 필요합니다.", "Expected ':' between Dict key and value."))
                entries.append((key_expr, self._parse_expression()))
                if not self._match("COMMA"):
                    break
            self._expect("RBRACE", msg("딕셔너리를 닫는 '}'가 필요합니다.", "Expected '}' to close Dict literal."))
        finally:
            self._paren_depth -= 1
            self._exit_depth()
        return DictExpr(entries, tok.line)


def check_syntax(source: str, *, interactive: bool = False) -> list[Any]:
    """코드를 실행하지 않고 렉싱과 파싱만 수행해 문법 오류를 검증합니다."""
    try:
        return Parser(Lexer(source).tokenize(), interactive=interactive).parse_program()
    except RecursionError:
        raise OverstimulatedError(msg("호출 또는 표현식 중첩 깊이가 한도를 초과했습니다.", "Call or expression nesting depth exceeded the limit.")) from None
