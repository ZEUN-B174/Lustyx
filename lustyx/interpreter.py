from __future__ import annotations

import inspect
from pathlib import Path
import re
import sys
import threading
import time
from typing import Any, Callable, Iterator, Optional

from .ast_nodes import (
    AssignStmt, BegPunishStmt, BinaryExpr, CallExpr, CaressStmt, CastExpr,
    ClimaxStmt, CompoundAssignStmt, ContractDecl, DeeperStmt, DictExpr,
    ExprStmt, FantasyStmt, FitsExpr, ForeplayStmt, FromInviteStmt, IndexExpr,
    InviteStmt, KeywordArg, ListExpr, LiteralExpr, LockedDeclStmt, MemberExpr,
    MoanStringExpr, OneNightExpr, PositionDecl, PostfixMutateStmt,
    PunishClause, RangeExpr, RoleDecl, RoleFieldDecl, SafewordStmt, SpankStmt,
    TeaseStmt, TernaryExpr, ThrustStmt, UnaryExpr, VarDeclStmt, VarExpr,
)
from .environment import Environment, VariableCell
from .errors import (
    BUILTIN_TYPE_NAMES, BlindfoldedError, BoundaryViolationError, CallFrame,
    ChastityViolationError, CircularInviteError, ContractBreachError,
    DisobedienceError, IgnoredSafewordError, LustExit, LustRuntimeError,
    LustSyntaxError, LustTypeError, ModuleInviteError, OverstimulatedError,
    PrematureClimaxError, RESERVED_GLOBAL_TYPE_NAMES, RUNTIME_ERROR_TYPES,
    RangeLimitError, SpankError, SwearError, TooDeepError, _ClimaxSignal,
    _DeeperSignal, _SafewordSignal,
)
from .lexer import KEYWORDS
from .methods import container_contains, resolve_builtin_member
from .parser import check_syntax
from .stdlib import build_std_modules
from .values import (
    BoundMethod, CALLABLE_CAST_TYPES, FieldSlot, LustBuiltin, LustContract,
    LustCuffs, LustDict, LustErrorType, LustFunction, LustHarem, LustInstance,
    LustList, LustModule, LustOrgy, LustPartner, LustRole, LustScar, LustType,
    MasterProxy, ParamSpec, RoleMethod, StaticMethodRef, _check_member_access,
    _is_callable, _is_int, _is_number, _lust_equal, _safe_error_repr,
    _to_valid_timeout_secs, ensure_dict_key, format_lust_value, is_truthy,
    lust_type_name,
)
from .i18n import msg, msg as _i18n_msg


_PLAIN_INT_RE = re.compile(r"[0-9]+(?:_[0-9]+)*")


class _TlsState(threading.local):
    def __init__(self) -> None:
        super().__init__()
        self.gag_depth: int = 0
        self.call_depth: int = 0
        self.frame_stack: list[CallFrame] = []
        self.active_errors: list[LustRuntimeError] = []
        self.file_stack: list[Any] = []
        self.class_stack: list[Optional[LustRole]] = []
        self.module_depth: int = 0
        self.allow_root_redeclare: bool = False


class Interpreter:
    """Lustyx v1.4 AST 인터프리터."""

    MAX_THRUST_ITERATIONS = 100_000
    MAX_RANGE_SIZE = 100_000
    MAX_CALL_DEPTH = 150
    MAX_ALLOWED_CALL_DEPTH = 500
    MAX_SAFE_PY_RECURSION_LIMIT = 6000
    MAX_PANT_LENGTH = 10_000_000
    MAX_BIT_LIMIT = 100_000
    MAX_ORGY_PARTNERS = 256
    MAX_SMUT_FILE_BYTES = 10 * 1024 * 1024

    def __init__(
        self,
        *,
        debug: bool = True,
        max_thrust: Optional[int] = MAX_THRUST_ITERATIONS,
        max_depth: Optional[int] = MAX_CALL_DEPTH,
        max_range: Optional[int] = MAX_RANGE_SIZE,
        script_args: Optional[list[str]] = None,
        single_thread: Optional[bool] = None,
        fs_root: Optional[str | Path] = None,
    ) -> None:
        self.debug = debug
        self.single_thread: bool = (sys.platform == "emscripten") if single_thread is None else bool(single_thread)
        self.max_thrust = 0 if (max_thrust is None or int(max_thrust) <= 0) else int(max_thrust)
        self.max_range = 0 if (max_range is None or int(max_range) <= 0) else int(max_range)
        depth = self.MAX_CALL_DEPTH if max_depth is None else int(max_depth)
        if not (1 <= depth <= self.MAX_ALLOWED_CALL_DEPTH):
            raise LustRuntimeError(msg(f"max_depth는 1~{self.MAX_ALLOWED_CALL_DEPTH} 사이여야 합니다 (전달: {depth}).", f"max_depth must be between 1 and {self.MAX_ALLOWED_CALL_DEPTH} (got {depth})."))
        self.max_depth = depth
        self._apply_call_depth_limit(depth)
        self.script_args: list[str] = list(script_args) if script_args is not None else []
        self.fs_root: Optional[Path] = Path(fs_root) if fs_root is not None else None
        self._io_lock = threading.RLock()
        self._stdin_lock = threading.Lock()
        self._partner_lock = threading.Lock()
        self._partner_counter = 0
        self._module_lock = threading.RLock()
        self._module_cache: dict[str, LustModule] = {}
        self._loading_modules: dict[str, tuple[int, threading.Event]] = {}
        self._module_waiters: dict[int, str] = {}
        self._host_files: set[Any] = set()
        self._tls = _TlsState()
        self.builtins_env = Environment(is_root_scope=True)
        self.global_env = Environment(parent=self.builtins_env, protected_parent=self.builtins_env, is_root_scope=True)
        self._register_globals()
        self._register_std_modules()

    def _apply_call_depth_limit(self, depth: int) -> None:
        target = min(self.MAX_SAFE_PY_RECURSION_LIMIT, depth * 12 + 500)
        if sys.getrecursionlimit() < target:
            try:
                sys.setrecursionlimit(target)
            except (RecursionError, ValueError):
                pass

    def _next_partner_name(self) -> str:
        with self._partner_lock:
            self._partner_counter += 1
            return f"partner_{self._partner_counter}"

    def _snapshot_tls(self) -> tuple[Any, ...]:
        t = self._tls
        return (
            t.gag_depth, t.call_depth, t.frame_stack, t.active_errors,
            t.file_stack, t.class_stack, t.module_depth, t.allow_root_redeclare,
        )

    def _restore_tls(self, snap: tuple[Any, ...]) -> None:
        t = self._tls
        (
            t.gag_depth, t.call_depth, t.frame_stack, t.active_errors,
            t.file_stack, t.class_stack, t.module_depth, t.allow_root_redeclare,
        ) = snap

    def _reset_tls(
        self,
        *,
        gag_depth: int = 0,
        call_depth: int = 0,
        file_stack: Optional[list[Any]] = None,
        module_depth: int = 0,
        class_stack: Optional[list[Any]] = None,
    ) -> None:
        self._tls.gag_depth = gag_depth
        self._tls.call_depth = call_depth
        self._tls.frame_stack = []
        self._tls.active_errors = []
        self._tls.file_stack = list(file_stack) if file_stack else []
        self._tls.class_stack = list(class_stack) if class_stack else []
        self._tls.module_depth = module_depth
        self._tls.allow_root_redeclare = False

    def _can_redeclare(self, env: Environment) -> bool:
        return self._tls.allow_root_redeclare and env is self.global_env

    def _is_host(self) -> bool:
        if not self._tls.file_stack or not self._host_files:
            return self._tls.module_depth == 0
        cur = self._tls.file_stack[-1]
        key = cur.resolve() if isinstance(cur, Path) else cur
        return key in self._host_files

    @staticmethod
    def _is_hoisted_pose(stmt: Any) -> bool:
        return isinstance(stmt, PositionDecl) or (
            isinstance(stmt, LockedDeclStmt) and isinstance(stmt.decl, PositionDecl)
        )

    def _run_worker_call(
        self,
        fn: Any,
        call_args: list[Any],
        kw: dict[str, Any],
        parent_gag: int,
        parent_files: list[Any],
        *,
        parent_module_depth: int = 0,
        parent_class: Optional[LustRole] = None,
        restore_tls: bool,
        err_prefix: str,
    ) -> tuple[bool, Any, Optional[BaseException]]:
        saved_tls = self._snapshot_tls() if restore_tls else None
        self._reset_tls(
            gag_depth=parent_gag,
            call_depth=saved_tls[1] if saved_tls is not None else 0,
            file_stack=parent_files,
            module_depth=parent_module_depth,
            class_stack=[parent_class] if parent_class is not None else None,
        )
        try:
            return True, self.call_function(fn, call_args, None, kwargs=kw), None
        except (LustRuntimeError, LustExit) as exc:
            return False, None, exc
        except Exception as exc:
            return False, None, LustRuntimeError(f"{err_prefix}: {exc}")
        finally:
            if saved_tls is not None:
                self._restore_tls(saved_tls)
            else:
                self._reset_tls()

    def _push_frame(
        self, name: str, file: str, frame_line: Optional[int], call_line: Optional[int]
    ) -> tuple[Optional[CallFrame], Optional[int]]:
        frames = self._tls.frame_stack
        caller_frame = frames[-1] if frames else None
        prev_caller_line = caller_frame.line if caller_frame is not None else None
        if caller_frame is not None and call_line is not None:
            caller_frame.line = call_line
        frames.append(CallFrame(name, file, frame_line))
        return caller_frame, prev_caller_line

    def _pop_frame(self, caller_frame: Optional[CallFrame], prev_caller_line: Optional[int]) -> None:
        self._tls.frame_stack.pop()
        if caller_frame is not None:
            caller_frame.line = prev_caller_line

    def _current_file_label(self) -> str:
        if not self._tls.file_stack:
            return "<main>"
        top = self._tls.file_stack[-1]
        return top.name if isinstance(top, Path) else str(top)

    def _current_exec_file(self) -> str:
        if self._tls.frame_stack:
            return self._tls.frame_stack[-1].file
        return self._current_file_label()

    def _current_file_path(self) -> Optional[Path]:
        if not self._tls.file_stack:
            return None
        top = self._tls.file_stack[-1]
        return top if isinstance(top, Path) else None

    def _current_call_line(self) -> Optional[int]:
        return self._tls.frame_stack[-1].line if self._tls.frame_stack else None

    @staticmethod
    def _ensure_callable(fn: Any, method_name: str, line: Optional[int] = None) -> None:
        if not _is_callable(fn):
            raise LustTypeError(msg(f"{method_name}()의 첫 번째 인자는 호출 가능한 함수여야 합니다.", f"First argument of {method_name}() must be a callable function."), line)

    def _current_class(self) -> Optional[LustRole]:
        return self._tls.class_stack[-1] if self._tls.class_stack else None

    def _write_io(
        self, text: str, *, stderr: bool = False, end: str = "\n", flush_stdout_first: bool = False
    ) -> None:
        with self._io_lock:
            stream = sys.stderr if stderr else sys.stdout
            try:
                if flush_stdout_first:
                    sys.stdout.flush()
                if text or end:
                    stream.write(text + end)
                stream.flush()
            except UnicodeEncodeError:
                raise LustRuntimeError(msg("출력할 수 없는 유니코드 문자가 포함되어 있습니다.", "Output contains unencodable Unicode characters.")) from None
            except OSError as err:
                raise LustRuntimeError(msg(f"표준 입출력 쓰기 실패: {err}", f"Failed to write to stdout/stderr: {err}")) from None

    def _emit_stdout(self, text: str) -> None:
        self._write_io(text)

    def _emit_stderr(self, text: str) -> None:
        self._write_io(text, stderr=True, flush_stdout_first=True)

    @staticmethod
    def _try_to_harem(val: Any, line: Optional[int] = None) -> Optional[LustHarem]:
        if isinstance(val, (LustHarem, list)):
            return LustHarem(val, line=line)
        if isinstance(val, LustDict):
            return LustHarem(val.keys(), line=line)
        if isinstance(val, str):
            return LustHarem(list(val), line=line)
        return None

    def _emit_warning(self, name: str, message: str) -> None:
        self._emit_stderr(f"[WARNING] {name}: {message}")

    def _emit_moan(self, text: str) -> None:
        self._emit_stdout(text)

    def _emit_whimper(self, text: str) -> None:
        self._emit_stderr(f"[whimper] {text}")

    def _emit_whisper(self, text: str) -> None:
        self._emit_stdout(f"[whisper] {text}")

    def _read_stdin(self, prompt_text: str) -> str:
        with self._stdin_lock:
            self._write_io(prompt_text, end="")
            try:
                return input()
            except EOFError:
                raise LustRuntimeError(msg("표준 입력(EOF)이 종료되어 swallow()로 더 이상 읽을 수 없습니다.", "Reached EOF on stdin; swallow() cannot read further input.")) from None
            except (UnicodeDecodeError, OSError) as err:
                raise LustRuntimeError(msg(f"표준 입력 읽기 실패: {err}", f"Failed to read from stdin: {err}")) from None

    def _sleep(self, secs: float) -> None:
        try:
            time.sleep(secs)
        except OverflowError:
            raise LustRuntimeError(msg("refractory(ms) 값이 허용 가능한 대기 시간 범위를 초과했습니다.", "refractory(ms) value exceeded the allowed wait duration.")) from None

    def _create_partner(self, raw_args: tuple[Any, ...], call_kwargs: dict[str, Any]) -> LustPartner:
        return LustPartner(raw_args, self, call_kwargs=call_kwargs)

    def _create_orgy(self, n_or_names: Any) -> LustOrgy:
        return LustOrgy(n_or_names, self)

    def _register_globals(self) -> None:
        for type_name in BUILTIN_TYPE_NAMES:
            self.builtins_env.define(type_name, LustType(type_name), is_const=True)
        for err_name, err_cls in RUNTIME_ERROR_TYPES.items():
            self.builtins_env.define(err_name, LustErrorType(err_name, err_cls), is_const=True)

        def builtin_moan(*args: Any) -> None:
            if self._tls.gag_depth <= 0:
                self._emit_moan(" ".join(format_lust_value(a) for a in args))

        def builtin_whimper(*args: Any) -> None:
            self._emit_whimper(" ".join(format_lust_value(a) for a in args))

        def builtin_whisper(*args: Any) -> None:
            if self.debug:
                self._emit_whisper(" ".join(format_lust_value(a) for a in args))

        def builtin_swallow(prompt: Any = "") -> str:
            prompt_text = "" if prompt is None else format_lust_value(prompt)
            return self._read_stdin(prompt_text)

        def builtin_refractory(ms: Any) -> None:
            secs = _to_valid_timeout_secs(
                ms,
                msg("refractory(ms)에는 0 이상의 유한한 밀리초 숫자가 필요합니다.", "refractory(ms) requires a finite non-negative number of milliseconds."),
                msg("refractory(ms) 값이 허용 가능한 대기 시간 범위를 초과했습니다.", "refractory(ms) value exceeded the allowed wait duration."),
                divisor=1000.0,
            )
            self._sleep(secs)

        _unset = object()

        def builtin_harem(iterable: Any = _unset) -> LustHarem:
            if iterable is _unset:
                return LustHarem()
            res = self._try_to_harem(iterable)
            if res is not None:
                return res
            raise LustTypeError(
                msg(f"harem()은 List, Harem, Dict 또는 String에서만 생성할 수 있습니다 (전달: {lust_type_name(iterable)}).", f"harem() can only be constructed from List, Harem, Dict, or String (got {lust_type_name(iterable)}).")
            )

        def builtin_swear(cond: Any, msg: Any = None) -> bool:
            if not is_truthy(cond):
                raise SwearError(_i18n_msg("swear 단언(assertion) 조건이 거짓(soft)입니다.", "swear assertion condition evaluated to soft (false).") if msg is None else format_lust_value(msg))
            return True

        builtins = {
            "moan": builtin_moan,
            "whimper": builtin_whimper,
            "whisper": builtin_whisper,
            "swallow": builtin_swallow,
            "refractory": builtin_refractory,
            "taste": lambda x: lust_type_name(x),
            "harem": builtin_harem,
            "cuffs": lambda: LustCuffs(),
            "partner": lambda *args, **kwargs: self._create_partner(args, kwargs),
            "orgy": lambda n_or_names=2: self._create_orgy(n_or_names),
            "swear": builtin_swear,
        }
        for name, fn in builtins.items():
            self.builtins_env.define(name, LustBuiltin(name, fn), is_const=True)

    def _register_std_modules(self) -> None:
        self._module_cache.update(build_std_modules(self))

    def _attach_error_context(self, err: LustRuntimeError, line: Optional[int]) -> LustRuntimeError:
        if err._is_blindfolded:
            return err
        if err.line is None:
            err.line = line
        if err.file is None:
            err.file = self._current_exec_file()
        if not err._trace_captured:
            trace = [CallFrame(f.name, f.file, f.line) for f in self._tls.frame_stack]
            if trace and err.line is not None and trace[-1].line is None:
                trace[-1].line = err.line
            err.trace = trace
            err._trace_captured = True
        return err

    def run_source(self, source: str, filename: str | Path = "<main>", *, interactive: bool = False) -> Any:
        stmts = check_syntax(source, interactive=interactive)
        if self._tls.module_depth == 0:
            self._host_files.add(filename.resolve() if isinstance(filename, Path) else filename)
        self._tls.file_stack.append(filename)
        prev_redeclare = self._tls.allow_root_redeclare
        self._tls.allow_root_redeclare = bool(interactive)
        cur_line: Optional[int] = None
        try:
            if interactive:
                last_val: Any = None
                for stmt in stmts:
                    cur_line = getattr(stmt, "line", None)
                    last_val = self.exec_stmt(stmt, self.global_env)
                return last_val
            foreplay_stmt = next((s for s in stmts if isinstance(s, ForeplayStmt)), None)
            if foreplay_stmt is None:
                raise LustRuntimeError(msg("실행할 메인 블록(foreplay { ... } aftercare)이 없습니다.", "No main block (foreplay { ... } aftercare) to execute."))
            self._check_hoisted_pose_collisions(stmts)
            for stmt in stmts:
                if self._is_hoisted_pose(stmt):
                    cur_line = getattr(stmt, "line", None)
                    self.exec_stmt(stmt, self.global_env)
            for stmt in stmts:
                if isinstance(stmt, ForeplayStmt) or self._is_hoisted_pose(stmt):
                    continue
                cur_line = getattr(stmt, "line", None)
                self.exec_stmt(stmt, self.global_env)
            cur_line = foreplay_stmt.line
            return self.exec_stmt(foreplay_stmt, self.global_env)
        except LustRuntimeError as err:
            raise self._attach_error_context(err, err.line if err.line is not None else cur_line)
        except RecursionError:
            raise self._attach_error_context(
                OverstimulatedError(msg("호출 또는 표현식 중첩 깊이가 파이썬 실행 한도를 초과했습니다.", "Call or expression nesting depth exceeded the Python recursion limit.")),
                cur_line,
            ) from None
        finally:
            self._tls.allow_root_redeclare = prev_redeclare
            self._tls.file_stack.pop()

    def eval_repl(self, source: str, filename: str | Path = "<repl>") -> Optional[tuple[str, str]]:
        """REPL 입력 조각을 평가합니다.

        단일 표현식(ExprStmt)의 평가 결과가 dry(None)가 아닌 경우
        ``(포맷된 값 문자열, 타입명)`` 튜플을 반환하고, 그 외에는 ``None``을 반환합니다.
        """
        stmts = check_syntax(source, interactive=True)
        if self._tls.module_depth == 0:
            self._host_files.add(filename.resolve() if isinstance(filename, Path) else filename)
        self._tls.file_stack.append(filename)
        prev_redeclare = self._tls.allow_root_redeclare
        self._tls.allow_root_redeclare = True
        cur_line: Optional[int] = None
        try:
            if len(stmts) == 1 and isinstance(stmts[0], ExprStmt):
                cur_line = getattr(stmts[0], "line", None)
                val = self.eval_expr(stmts[0].expr, self.global_env)
                if val is not None:
                    return format_lust_value(val, _line=cur_line), lust_type_name(val)
                return None
            for stmt in stmts:
                cur_line = getattr(stmt, "line", None)
                self.exec_stmt(stmt, self.global_env)
            return None
        except _ClimaxSignal:
            raise self._attach_error_context(
                LustRuntimeError(
                    msg(
                        "'climax'는 pose(position), 화살표 함수(->) 또는 foreplay 블록 내부에서만 사용할 수 있습니다.",
                        "'climax' can only be used inside a pose (position), arrow function (->), or foreplay block.",
                    ),
                    cur_line,
                ),
                cur_line,
            ) from None
        except (_SafewordSignal, _DeeperSignal):
            raise self._attach_error_context(
                LustRuntimeError(
                    msg(
                        "'safeword'/'deeper'는 반복문(thrust/caress) 내부에서만 사용할 수 있습니다.",
                        "'safeword'/'deeper' can only be used inside a loop (thrust/caress).",
                    ),
                    cur_line,
                ),
                cur_line,
            ) from None
        except LustRuntimeError as err:
            raise self._attach_error_context(err, err.line if err.line is not None else cur_line)
        except RecursionError:
            raise self._attach_error_context(
                OverstimulatedError(
                    msg(
                        "호출 또는 표현식 중첩 깊이가 파이썬 실행 한도를 초과했습니다.",
                        "Call or expression nesting depth exceeded the Python recursion limit.",
                    ),
                    cur_line,
                ),
                cur_line,
            ) from None
        finally:
            self._tls.allow_root_redeclare = prev_redeclare
            self._tls.file_stack.pop()

    def run_file(self, path: str | Path) -> Any:
        resolved = Path(path).resolve()
        resolved_str = str(resolved)
        if self._tls.module_depth == 0:
            self._host_files.add(resolved)
        self._script_loaded = False
        source = resolved.read_text(encoding="utf-8-sig")
        self._script_loaded = True
        tid = threading.get_ident()
        my_evt = threading.Event()
        registered = False
        with self._module_lock:
            if resolved_str not in self._loading_modules:
                self._loading_modules[resolved_str] = (tid, my_evt)
                registered = True
        try:
            return self.run_source(source, filename=resolved)
        finally:
            if registered:
                with self._module_lock:
                    if self._loading_modules.get(resolved_str) == (tid, my_evt):
                        self._loading_modules.pop(resolved_str, None)
                    my_evt.set()

    def exec_block(self, stmts: list[Any], parent_env: Environment, *, reuse_env: bool = False) -> Any:
        env = parent_env if reuse_env else Environment(parent=parent_env)
        last_val: Any = None
        for idx, stmt in enumerate(stmts):
            try:
                last_val = self.exec_stmt(stmt, env)
            except _ClimaxSignal as sig:
                if isinstance(stmt, ClimaxStmt) and idx < len(stmts) - 1:
                    next_line = getattr(stmts[idx + 1], "line", stmt.line)
                    raise self._attach_error_context(
                        PrematureClimaxError(
                            msg(f"로직이 끝나지 않았는데 너무 일찍 climax를 호출했습니다 (line {next_line} 이후 도달 불가).", f"Called climax too early while statements remain (unreachable code starting at line {next_line})."),
                            stmt.line,
                        ),
                        stmt.line,
                    )
                raise sig
        return last_val

    def _warn_if_no_aftercare(self, stmt: ForeplayStmt) -> None:
        if not stmt.has_aftercare:
            self._emit_warning(
                "NoAftercareWarning",
                msg("foreplay 블록 끝에 aftercare가 누락되었습니다. 끝났으면 애프터케어까지 확실히 하세요.", "Missing 'aftercare' at the end of foreplay block. Always finish with proper aftercare."),
            )

    def exec_stmt(self, stmt: Any, env: Environment) -> Any:
        stmt_type = type(stmt)
        if stmt_type is ExprStmt:
            return self.eval_expr(stmt.expr, env)
        if stmt_type is TeaseStmt:
            if is_truthy(self.eval_expr(stmt.condition, env)):
                return self.exec_block(stmt.then_body, env)
            if stmt.else_body is not None:
                return self.exec_block(stmt.else_body, env)
            return None
        if stmt_type is ClimaxStmt:
            has_val = stmt.value is not None
            raise _ClimaxSignal(self.eval_expr(stmt.value, env) if has_val else None, stmt.line, has_value=has_val)
        handler = self._STMT_DISPATCH.get(stmt_type)
        if handler is None:
            raise LustRuntimeError(msg(f"알 수 없는 문장입니다: {stmt_type.__name__}", f"Unknown statement type: {stmt_type.__name__}."), getattr(stmt, "line", None))
        return handler(self, stmt, env)

    def _exec_foreplay(self, stmt: ForeplayStmt, env: Environment) -> int:
        try:
            # Intentional spec (v1.2 B3): foreplay reuses global_env so -i REPL and Web Inspector can read its variables.
            self.exec_block(stmt.body, env, reuse_env=env.is_root_scope)
            return 0
        except _ClimaxSignal as sig:
            code = sig.value if sig.has_value else 0
            if not _is_int(code) or not (0 <= code <= 255):
                err_line = sig.line if sig.line is not None else stmt.line
                raise self._attach_error_context(
                    LustTypeError(msg("foreplay의 climax 종료 코드는 0~255 사이의 정수여야 합니다.", "foreplay climax exit code must be an integer between 0 and 255."), err_line),
                    err_line,
                ) from None
            if code != 0:
                raise LustExit(code)
            return 0
        finally:
            self._warn_if_no_aftercare(stmt)

    def _exec_var_decl(self, stmt: VarDeclStmt, env: Environment) -> None:
        env.define(
            stmt.name,
            self.eval_expr(stmt.value, env) if stmt.value is not None else None,
            is_const=stmt.is_const,
            line=stmt.line,
            allow_redeclare=self._can_redeclare(env),
        )

    def _exec_assign(self, stmt: AssignStmt, env: Environment) -> None:
        self._assign_target(stmt.target, self.eval_expr(stmt.value, env), env, stmt.line)

    def _exec_fantasy(self, stmt: FantasyStmt, env: Environment) -> Any:
        subject = self.eval_expr(stmt.subject, env)
        for branch in stmt.scenes:
            if any(_lust_equal(subject, self.eval_expr(c, env)) for c in branch.values):
                return self.exec_block(branch.body, env)
        if stmt.default_body is not None:
            return self.exec_block(stmt.default_body, env)
        return None

    def _exec_thrust(self, stmt: ThrustStmt, env: Environment) -> None:
        iterations = 0
        while is_truthy(self.eval_expr(stmt.condition, env)):
            iterations += 1
            if self.max_thrust > 0 and iterations > self.max_thrust:
                raise self._attach_error_context(
                    IgnoredSafewordError(
                        msg(f"thrust 루프가 {_safe_error_repr(self.max_thrust)}회를 초과하여 강제 중단되었습니다.", f"thrust loop exceeded {_safe_error_repr(self.max_thrust)} iterations and was forcefully stopped."), stmt.line
                    ),
                    stmt.line,
                )
            try:
                self.exec_block(stmt.body, env)
            except _DeeperSignal:
                continue
            except _SafewordSignal:
                break

    def _exec_caress(self, stmt: CaressStmt, env: Environment) -> None:
        probe_env = Environment(parent=env)
        probe_env.check_definable(stmt.first_var, stmt.line)
        if stmt.second_var is not None:
            probe_env.check_definable(stmt.second_var, stmt.line)
        iterations = 0
        for entry in self._iter_caress_entries(stmt, env):
            iterations += 1
            if self.max_thrust > 0 and iterations > self.max_thrust:
                raise self._attach_error_context(
                    IgnoredSafewordError(
                        msg(f"caress 루프가 {_safe_error_repr(self.max_thrust)}회를 초과하여 강제 중단되었습니다.", f"caress loop exceeded {_safe_error_repr(self.max_thrust)} iterations and was forcefully stopped."),
                        stmt.line,
                    ),
                    stmt.line,
                )
            loop_env = Environment(parent=env)
            loop_env.define(stmt.first_var, entry[0], line=stmt.line)
            if stmt.second_var is not None:
                loop_env.define(stmt.second_var, entry[1], line=stmt.line)
            try:
                self.exec_block(stmt.body, loop_env, reuse_env=True)
            except _DeeperSignal:
                continue
            except _SafewordSignal:
                break

    def _exec_deeper(self, stmt: DeeperStmt, env: Environment) -> None:
        raise _DeeperSignal()

    def _exec_safeword(self, stmt: SafewordStmt, env: Environment) -> None:
        raise _SafewordSignal()

    def _exec_position_decl(self, stmt: PositionDecl, env: Environment) -> None:
        fn = LustFunction(
            stmt.name, stmt.params, stmt.body, True, env,
            gag=stmt.gag, blindfold=stmt.blindfold,
            source_file=self._current_exec_file(),
            enclosing_class=self._current_class(),
            source_path=self._current_file_path(),
        )
        env.define(stmt.name, fn, line=stmt.line, allow_redeclare=self._can_redeclare(env))

    def _exec_contract_decl(self, stmt: ContractDecl, env: Environment) -> None:
        env.define(stmt.name, LustContract(stmt.name, stmt.methods), line=stmt.line, allow_redeclare=self._can_redeclare(env))

    def _exec_locked_decl(self, stmt: LockedDeclStmt, env: Environment) -> None:
        self.exec_stmt(stmt.decl, env)

    def _exec_invite(self, stmt: InviteStmt, env: Environment) -> None:
        mod = self._load_module(stmt.module_path, stmt.line)
        alias = stmt.alias if stmt.alias is not None else mod.name
        if not alias.isidentifier() or alias in KEYWORDS:
            raise ModuleInviteError(
                msg(f"모듈 이름 '{alias}'를 식별자로 사용할 수 없습니다. 'invite \"{stmt.module_path}\" as 별칭'으로 지정하세요.", f"Module name '{alias}' is not a valid identifier. Use 'invite \"{stmt.module_path}\" as <alias>'."),
                stmt.line,
            )
        env.define(alias, mod, is_const=True, line=stmt.line, allow_redeclare=self._can_redeclare(env))

    def _exec_from_invite(self, stmt: FromInviteStmt, env: Environment) -> None:
        mod = self._load_module(stmt.module_path, stmt.line)
        allow_redeclare = self._can_redeclare(env)
        seen_binds: set[str] = set()
        pending: list[tuple[str, Any]] = []
        for orig, bind in stmt.items:
            if mod.is_private(orig):
                raise BoundaryViolationError(
                    msg(f"모듈 '{mod.name}'의 비공개(locked) 멤버 '{orig}'는 from invite로 가져올 수 없습니다.", f"Cannot import locked private member '{orig}' from module '{mod.name}'."), stmt.line
                )
            if not mod.has_attr(orig):
                raise ModuleInviteError(msg(f"모듈 '{mod.name}'에 '{orig}' 멤버가 없어 invite할 수 없습니다.", f"Cannot invite '{orig}': module '{mod.name}' has no such member."), stmt.line)
            if bind in seen_binds:
                raise LustRuntimeError(
                    msg(f"같은 from invite 문에 '{bind}'이(가) 중복 선언되어 있습니다.", f"Duplicate binding '{bind}' in the same from invite statement."), stmt.line
                )
            env.check_definable(bind, stmt.line, allow_redeclare=allow_redeclare)
            seen_binds.add(bind)
            pending.append((bind, mod.get_attr(orig, stmt.line)))
        for bind, val in pending:
            env.define(bind, val, line=stmt.line, allow_redeclare=allow_redeclare)

    def _check_hoisted_pose_collisions(self, stmts: list[Any]) -> None:
        prior_consts: set[str] = set()
        for stmt in stmts:
            inner = stmt.decl if isinstance(stmt, LockedDeclStmt) else stmt
            if self._is_hoisted_pose(stmt):
                pose_decl = inner
                if pose_decl.name in prior_consts:
                    raise ChastityViolationError(
                        msg(
                            f"chastity 상수 '{pose_decl.name}'을(를) 같은 스코프의 pose '{pose_decl.name}'로 덮어쓸 수 없습니다.",
                            f"Cannot overwrite chastity constant '{pose_decl.name}' with pose '{pose_decl.name}' in the same scope.",
                        ),
                        pose_decl.line,
                    )
                continue
            if isinstance(inner, VarDeclStmt) and inner.is_const:
                prior_consts.add(inner.name)
            elif isinstance(inner, InviteStmt):
                prior_consts.add(inner.alias if inner.alias is not None else Path(inner.module_path).stem)

    @staticmethod
    def _stmt_bound_names(stmt: Any) -> list[str]:
        if isinstance(stmt, LockedDeclStmt):
            return Interpreter._stmt_bound_names(stmt.decl)
        if isinstance(stmt, (VarDeclStmt, PositionDecl, ContractDecl, RoleDecl)):
            return [stmt.name]
        if isinstance(stmt, InviteStmt):
            return [stmt.alias if stmt.alias is not None else Path(stmt.module_path).stem]
        if isinstance(stmt, FromInviteStmt):
            return [bind for _, bind in stmt.items]
        return []

    def _exec_module_stmts(self, stmts: list[Any], mod_env: Environment, private_names: set[str]) -> None:
        self._check_hoisted_pose_collisions(stmts)
        ordered = [s for s in stmts if self._is_hoisted_pose(s)] + [
            s for s in stmts if not isinstance(s, ForeplayStmt) and not self._is_hoisted_pose(s)
        ]
        for stmt in ordered:
            before = set(mod_env.cells)
            self.exec_stmt(stmt, mod_env)
            bound = set(self._stmt_bound_names(stmt)) | (set(mod_env.cells) - before)
            if isinstance(stmt, LockedDeclStmt):
                private_names.update(bound)
            else:
                private_names.difference_update(bound)

    def _load_module(self, raw_path: str, line: int) -> LustModule:
        if not raw_path or not raw_path.strip() or "\x00" in raw_path:
            raise ModuleInviteError(msg("모듈 경로가 비어 있거나 유효하지 않습니다.", "Module path is empty or invalid."), line)
        with self._module_lock:
            if raw_path in self._module_cache:
                return self._module_cache[raw_path]

        fstack = self._tls.file_stack
        if self.fs_root is not None:
            try:
                root = self.fs_root.resolve()
            except (OSError, ValueError) as err:
                raise ModuleInviteError(msg(f"유효하지 않은 워크스페이스 루트입니다 ({err}).", f"Invalid workspace root ({err})."), line)
            base_dir = fstack[-1].parent if (fstack and isinstance(fstack[-1], Path)) else root
            raw_norm = raw_path.replace("\\", "/")
            p_raw = Path(raw_norm)
            cand = p_raw if (raw_norm.startswith("/") or p_raw.is_absolute() or p_raw.drive) else (base_dir / raw_norm)

            def _resolve_in_root(p: Path) -> Path:
                try:
                    rp = p.resolve()
                except (OSError, ValueError) as err:
                    raise ModuleInviteError(msg(f"유효하지 않은 모듈 경로입니다: '{raw_path}' ({err})", f"Invalid module path: '{raw_path}' ({err})."), line)
                if not rp.is_relative_to(root):
                    raise ModuleInviteError(msg(f"워크스페이스 루트 외부 모듈에는 접근할 수 없습니다: '{raw_path}'", f"Cannot invite module outside workspace root: '{raw_path}'."), line)
                return rp

            resolved_path = _resolve_in_root(cand)
            try:
                is_file = resolved_path.is_file()
            except OSError as err:
                raise ModuleInviteError(msg(f"모듈 경로를 확인할 수 없습니다: '{raw_path}' ({err})", f"Failed to inspect module path '{raw_path}' ({err})."), line)
            if not is_file and cand.suffix != ".lx" and cand.name:
                with_ext = cand.parent / (cand.name + ".lx")
                resolved_ext = _resolve_in_root(with_ext)
                try:
                    ext_is_file = resolved_ext.is_file()
                except OSError as err:
                    raise ModuleInviteError(msg(f"모듈 경로를 확인할 수 없습니다: '{raw_path}' ({err})", f"Failed to inspect module path '{raw_path}' ({err})."), line)
                if ext_is_file:
                    cand = with_ext
                    resolved_path = resolved_ext
                    is_file = True
            try:
                exists = resolved_path.exists()
            except OSError as err:
                raise ModuleInviteError(msg(f"모듈 경로를 확인할 수 없습니다: '{raw_path}' ({err})", f"Failed to inspect module path '{raw_path}' ({err})."), line)
            if not exists or not is_file:
                raise ModuleInviteError(msg(f"모듈을 찾을 수 없습니다: '{raw_path}' (탐색 경로: {cand})", f"Module not found: '{raw_path}' (searched: {cand})."), line)
        else:
            base_dir = fstack[-1].parent if (fstack and isinstance(fstack[-1], Path)) else Path.cwd()
            cand = Path(raw_path)
            if not cand.is_absolute():
                cand = base_dir / cand
            try:
                if not cand.is_file() and cand.suffix != ".lx" and cand.name:
                    with_ext = cand.parent / (cand.name + ".lx")
                    if with_ext.is_file():
                        cand = with_ext
                if not cand.exists() or not cand.is_file():
                    raise ModuleInviteError(msg(f"모듈을 찾을 수 없습니다: '{raw_path}' (탐색 경로: {cand})", f"Module not found: '{raw_path}' (searched: {cand})."), line)
                resolved_path = cand.resolve()
            except (OSError, ValueError) as err:
                raise ModuleInviteError(msg(f"유효하지 않은 모듈 경로입니다: '{raw_path}' ({err})", f"Invalid module path: '{raw_path}' ({err})."), line)
        resolved = str(resolved_path)
        tid = threading.get_ident()
        while True:
            wait_evt: Optional[threading.Event] = None
            with self._module_lock:
                if resolved in self._module_cache:
                    return self._module_cache[resolved]
                loading = self._loading_modules.get(resolved)
                if loading is not None:
                    cur: Optional[int] = loading[0]
                    while cur is not None:
                        if cur == tid:
                            raise CircularInviteError(msg(f"순환 모듈 invite가 감지되었습니다: '{cand.name}'", f"Circular module invite detected: '{cand.name}'."), line)
                        target_mod = self._module_waiters.get(cur)
                        if target_mod is None:
                            break
                        next_loading = self._loading_modules.get(target_mod)
                        cur = next_loading[0] if next_loading is not None else None
                    self._module_waiters[tid] = resolved
                    wait_evt = loading[1]
                else:
                    my_evt = threading.Event()
                    self._loading_modules[resolved] = (tid, my_evt)
                    break
            if wait_evt is not None:
                try:
                    if not wait_evt.wait(timeout=10.0):
                        raise CircularInviteError(
                            msg(f"모듈 '{cand.name}' 로딩 대기 중 순환 참조 또는 교착 상태가 감지되었습니다.", f"Circular reference or deadlock detected while waiting for module '{cand.name}' to load."), line
                        )
                finally:
                    with self._module_lock:
                        self._module_waiters.pop(tid, None)

        fstack.append(resolved_path)
        caller_frame, prev_caller_line = self._push_frame(f"<module {cand.stem}>", cand.name, None, line)
        prev_depth = self._tls.module_depth
        prev_classes = self._tls.class_stack
        prev_errors = self._tls.active_errors
        self._tls.module_depth = prev_depth + 1
        self._tls.class_stack = []
        self._tls.active_errors = []
        try:
            source = resolved_path.read_text(encoding="utf-8-sig")
            stmts = check_syntax(source)
            mod_env = Environment(parent=self.builtins_env, protected_parent=self.builtins_env, is_root_scope=True)
            private_names: set[str] = set()
            self._exec_module_stmts(stmts, mod_env, private_names)
            mod_obj = LustModule(cand.stem, {}, source=cand.name, cells=mod_env.cells, private_names=private_names)
            with self._module_lock:
                self._module_cache[resolved] = mod_obj
            return mod_obj
        except LustSyntaxError as err:
            raise ModuleInviteError(msg(f"모듈 '{cand.name}' 문법 오류: {err.format_summary()}", f"Syntax error in module '{cand.name}': {err.format_summary()}"), line) from None
        except LustRuntimeError as err:
            raise self._attach_error_context(err, err.line if err.line is not None else line)
        except RecursionError:
            raise self._attach_error_context(
                OverstimulatedError(msg("호출 또는 표현식 중첩 깊이가 파이썬 실행 한도를 초과했습니다.", "Call or expression nesting depth exceeded the Python recursion limit.")), line
            ) from None
        except (OSError, UnicodeDecodeError) as err:
            raise ModuleInviteError(msg(f"모듈 읽기 실패 ('{raw_path}'): {err}", f"Failed to read module '{raw_path}': {err}"), line)
        finally:
            self._tls.class_stack = prev_classes
            self._tls.active_errors = prev_errors
            self._tls.module_depth = prev_depth
            self._pop_frame(caller_frame, prev_caller_line)
            fstack.pop()
            with self._module_lock:
                self._loading_modules.pop(resolved, None)
                my_evt.set()

    @staticmethod
    def _list_get(container: Any, idx: int, line: int) -> Any:
        try:
            return container[idx]
        except (IndexError, OverflowError):
            raise TooDeepError(msg(f"너무 깊게 찔러서 인덱스를 벗어났습니다: {_safe_error_repr(idx)} (현재 깊이: {len(container)})", f"Index out of bounds (went too deep): {_safe_error_repr(idx)} (length: {len(container)})."), line)

    @staticmethod
    def _list_set(container: LustList, idx: int, val: Any, line: int) -> None:
        try:
            container[idx] = val
        except (IndexError, OverflowError):
            raise TooDeepError(msg(f"너무 깊게 찔러서 인덱스를 벗어났습니다: {_safe_error_repr(idx)} (현재 깊이: {len(container)})", f"Index out of bounds (went too deep): {_safe_error_repr(idx)} (length: {len(container)})."), line)

    @staticmethod
    def _param_arity(params: list[ParamSpec]) -> tuple[int, int]:
        return sum(1 for p in params if p.default is None), len(params)

    def _exec_role_decl(self, stmt: RoleDecl, env: Environment) -> None:
        if stmt.name in RESERVED_GLOBAL_TYPE_NAMES:
            raise ChastityViolationError(
                msg(f"내장 타입 또는 예외 타입 이름 '{stmt.name}'은(는) role 이름으로 사용할 수 없습니다.", f"Built-in type or error type name '{stmt.name}' cannot be used as a role name."),
                stmt.line,
            )
        parent_role: Optional[LustRole] = None
        if stmt.parent_name is not None:
            candidate = self.eval_expr(stmt.parent_expr, env)
            if not isinstance(candidate, LustRole):
                raise LustTypeError(msg(f"'{stmt.parent_name}'은(는) 상속 가능한 dom role이 아닙니다.", f"'{stmt.parent_name}' is not an inheritable dom role."), stmt.line)
            if not candidate.is_dom:
                raise LustTypeError(
                    msg(f"일반 role '{stmt.parent_name}'은(는) 상속할 수 없습니다. 상위 클래스는 'dom role'로 선언하세요.", f"Cannot inherit from plain role '{stmt.parent_name}'. Declare the parent class as 'dom role'."), stmt.line
                )
            parent_role = candidate

        contracts: list[LustContract] = []
        for cname, cexpr in zip(stmt.contracts, stmt.contract_exprs):
            c_obj = self.eval_expr(cexpr, env)
            if not isinstance(c_obj, LustContract):
                raise LustTypeError(msg(f"'{cname}'은(는) 복종 가능한 contract가 아닙니다.", f"'{cname}' is not an implementable contract."), stmt.line)
            contracts.append(c_obj)

        inst_fields = [f for f in stmt.fields if not f.is_static]
        static_fields = [f for f in stmt.fields if f.is_static]
        seen_inst_fields: dict[str, RoleFieldDecl] = {}
        for fd in inst_fields:
            fd_line = fd.line
            prev_fd = seen_inst_fields.get(fd.name)
            if prev_fd is not None:
                if prev_fd.is_const:
                    raise ChastityViolationError(msg(f"잠겨 있는 상수 필드 '{stmt.name}.{fd.name}'을(를) 다시 선언하여 덮어쓸 수 없습니다.", f"Cannot redeclare and overwrite chastity constant field '{stmt.name}.{fd.name}'."), fd_line)
            if parent_role is not None and fd.visibility != "locked":
                for anc in parent_role.lineage():
                    for pfd in anc.field_decls:
                        if not pfd.is_static and pfd.visibility != "locked" and pfd.name == fd.name and pfd.is_const:
                            raise ChastityViolationError(msg(f"잠겨 있는 상수 필드 '{anc.name}.{fd.name}'을(를) 하위 role에서 재선언할 수 없습니다.", f"Cannot redeclare chastity constant field '{anc.name}.{fd.name}' in a sub role."), fd_line)
            seen_inst_fields[fd.name] = fd
        seen_static_fields: dict[str, RoleFieldDecl] = {}
        for fd in static_fields:
            fd_line = fd.line
            prev_fd = seen_static_fields.get(fd.name)
            if prev_fd is not None:
                if prev_fd.is_const:
                    raise ChastityViolationError(msg(f"잠겨 있는 freeuse 상수 필드 '{stmt.name}.{fd.name}'을(를) 다시 선언하여 덮어쓸 수 없습니다.", f"Cannot redeclare and overwrite freeuse chastity constant field '{stmt.name}.{fd.name}'."), fd_line)
            if parent_role is not None and fd.visibility != "locked":
                p_sf = parent_role.find_inheritable_static_field(fd.name)
                if p_sf is not None and p_sf.cell.is_const:
                    raise ChastityViolationError(msg(f"잠겨 있는 freeuse 상수 필드 '{p_sf.owner.name}.{fd.name}'을(를) 하위 role에서 재선언할 수 없습니다.", f"Cannot redeclare freeuse chastity constant field '{p_sf.owner.name}.{fd.name}' in a sub role."), fd_line)
            seen_static_fields[fd.name] = fd

        role_obj = LustRole(
            stmt.name, parent_role, contracts, inst_fields, env,
            is_dom=stmt.is_dom,
            source_file=self._current_exec_file(),
            source_path=self._current_file_path(),
        )

        for md in stmt.methods:
            if md.name == "moan_as":
                if md.visibility != "exposed":
                    raise LustTypeError(msg("moan_as()는 exposed(공개) 메서드로 선언해야 합니다.", "moan_as() must be declared as an exposed (public) method."), md.line)
                if self._param_arity(md.params)[0] > 0:
                    raise LustTypeError(msg(f"moan_as()는 필수 매개변수 없이 호출될 수 있어야 합니다 ('{stmt.name}.moan_as').", f"moan_as() must be callable with no required parameters ('{stmt.name}.moan_as')."), md.line)
            fn = LustFunction(
                md.name, md.params, md.body, True, env, gag=md.gag, blindfold=md.blindfold,
                source_file=self._current_exec_file(),
                source_path=self._current_file_path(),
            )
            if md.is_static:
                if md.name in role_obj.methods:
                    raise DisobedienceError(
                        msg(f"role '{stmt.name}'에 같은 이름의 인스턴스 메서드와 freeuse(정적) 메서드 '{md.name}'를 함께 선언할 수 없습니다.", f"Cannot declare both instance method and freeuse (static) method '{md.name}' in role '{stmt.name}'."),
                        md.line,
                    )
                if parent_role is not None and parent_role.find_inheritable_method(md.name) is not None:
                    raise DisobedienceError(
                        msg(f"상위 dom의 인스턴스 메서드 '{md.name}'와 같은 이름의 freeuse(정적) 메서드를 선언할 수 없습니다.", f"Cannot declare freeuse (static) method '{md.name}' with the same name as parent dom's instance method."),
                        md.line,
                    )
                p_st = parent_role.find_inheritable_static_method(md.name) if (parent_role and md.visibility != "locked") else None
                acc_owner = (p_st.access_owner or p_st.owner_class) if p_st is not None else role_obj
                role_obj.static_methods[md.name] = RoleMethod(fn, md.visibility, role_obj, acc_owner)
                continue
            if md.name in role_obj.static_methods:
                raise DisobedienceError(
                    msg(f"role '{stmt.name}'에 같은 이름의 freeuse(정적) 메서드와 인스턴스 메서드 '{md.name}'를 함께 선언할 수 없습니다.", f"Cannot declare both freeuse (static) method and instance method '{md.name}' in role '{stmt.name}'."),
                    md.line,
                )
            if parent_role is not None and parent_role.find_inheritable_static_method(md.name) is not None:
                raise DisobedienceError(
                    msg(f"상위 dom의 freeuse(정적) 메서드 '{md.name}'와 같은 이름의 인스턴스 메서드를 선언할 수 없습니다.", f"Cannot declare instance method '{md.name}' with the same name as parent dom's freeuse (static) method."),
                    md.line,
                )
            p_m = parent_role.find_inheritable_method(md.name) if parent_role is not None else None
            if md.is_override:
                if md.visibility == "locked":
                    raise DisobedienceError(msg(f"locked(비공개) 메서드 '{stmt.name}.{md.name}'에는 obey를 사용할 수 없습니다.", f"Cannot use 'obey' on locked (private) method '{stmt.name}.{md.name}'."), md.line)
                if p_m is None:
                    raise DisobedienceError(
                        msg(f"'{stmt.name}.{md.name}'에 obey를 선언했지만 상위 dom 클래스에 오버라이드할 수 있는 메서드가 없습니다.", f"'{stmt.name}.{md.name}' is marked 'obey', but no overridable method exists in the parent dom role."), md.line
                    )
            acc_owner = (p_m.access_owner or p_m.owner_class) if (md.visibility != "locked" and p_m is not None) else role_obj
            role_obj.methods[md.name] = RoleMethod(fn, md.visibility, role_obj, acc_owner)

        for contract in role_obj.all_contracts():
            for sig in contract.methods:
                found: Optional[RoleMethod] = None
                shadowed_by_field = False
                for cls in reversed(role_obj.lineage()):
                    if sig.name in cls._own_inst_field_names:
                        shadowed_by_field = True
                        break
                    m = cls.methods.get(sig.name)
                    if m is not None and m.visibility != "locked":
                        found = m
                        break
                if shadowed_by_field:
                    raise ContractBreachError(
                        msg(f"role '{stmt.name}'의 필드가 contract '{contract.name}'의 규약 메서드 '{sig.name}'를 가려 규약을 충족할 수 없습니다.", f"Field in role '{stmt.name}' shadows method '{sig.name}' required by contract '{contract.name}'."), stmt.line
                    )
                if found is None or found.visibility != "exposed":
                    if found is None and role_obj.find_method(sig.name) is None:
                        raise ContractBreachError(
                            msg(f"role '{stmt.name}'이(가) contract '{contract.name}'의 필수 메서드 '{sig.name}'를 구현하지 않았습니다.", f"Role '{stmt.name}' does not implement required method '{sig.name}' of contract '{contract.name}'."), stmt.line
                        )
                    raise ContractBreachError(
                        msg(f"contract '{contract.name}'의 규약 메서드 '{sig.name}'는 exposed(공개)로 구현해야 합니다.", f"Contract method '{sig.name}' of contract '{contract.name}' must be implemented as exposed (public)."), stmt.line
                    )
                sig_min, sig_max = self._param_arity(sig.params)
                impl_min, impl_max = self._param_arity(found.fn.params)
                if not (impl_min <= sig_min and impl_max >= sig_max):
                    raise ContractBreachError(
                        msg(f"contract '{contract.name}'의 '{sig.name}'은(는) 매개변수 {len(sig.params)}개 규약과 호환되지 않습니다 (구현: {len(found.fn.params)}개).", f"Method '{sig.name}' does not match contract '{contract.name}' signature: expected {len(sig.params)} {'parameter' if len(sig.params) == 1 else 'parameters'} (implemented: {len(found.fn.params)})."),
                        stmt.line,
                    )

        env.check_definable(stmt.name, stmt.line, allow_redeclare=self._can_redeclare(env))

        if static_fields:
            self._tls.class_stack.append(role_obj)
            try:
                static_env = Environment(parent=env, bound_class=role_obj)
                for fd in static_fields:
                    val = self.eval_expr(fd.init, static_env) if fd.init is not None else None
                    p_sf = parent_role.find_inheritable_static_field(fd.name) if (parent_role and fd.visibility != "locked") else None
                    sf_owner = (p_sf.access_owner or p_sf.owner) if p_sf is not None else role_obj
                    slot = FieldSlot(VariableCell(val, fd.is_const), fd.visibility, role_obj, sf_owner)
                    if fd.visibility == "locked":
                        role_obj.static_locked_fields[(role_obj, fd.name)] = slot
                    else:
                        role_obj.static_fields[fd.name] = slot
            finally:
                self._tls.class_stack.pop()

        env.define(stmt.name, role_obj, line=stmt.line, allow_redeclare=self._can_redeclare(env))

    def _write_index_slot(self, container: LustList | LustDict, key_or_idx: Any, val: Any, line: int) -> None:
        with container._lock:
            container.ensure_uncollared(line)
            if isinstance(container, LustList):
                self._list_set(container, key_or_idx, val, line)
            else:
                container[key_or_idx] = val

    def _assign_target(self, target: Any, val: Any, env: Environment, line: int) -> None:
        if isinstance(target, VarExpr):
            env.assign(target.name, val, line)
            return
        if isinstance(target, MemberExpr):
            obj = self.eval_expr(target.obj, env)
            caller = self._current_class()
            if isinstance(obj, LustInstance):
                obj.set_field(target.attr, val, caller, line)
                return
            if isinstance(obj, LustRole):
                obj.set_static_field(target.attr, val, caller, line)
                return
            raise LustTypeError(msg("role 또는 인스턴스의 필드에만 대입할 수 있습니다.", "Attribute assignment is only allowed on role or instance fields."), line)
        if isinstance(target, IndexExpr):
            container = self.eval_expr(target.obj, env)
            idx = self.eval_expr(target.index, env)
            if isinstance(container, LustList):
                if not _is_int(idx):
                    raise LustTypeError(msg("리스트 인덱스는 정수여야 합니다.", "List index must be an integer."), line)
                self._write_index_slot(container, idx, val, line)
                return
            if isinstance(container, LustDict):
                self._write_index_slot(container, ensure_dict_key(idx, line), val, line)
                return
        raise LustTypeError(msg("인덱스 대입은 리스트 또는 딕셔너리에만 가능합니다.", "Index assignment is only supported on List or Dict."), line)

    def _mutate_index(self, target: IndexExpr, env: Environment, line: int, fn: Callable[[Any], Any]) -> None:
        container = self.eval_expr(target.obj, env)
        idx = self.eval_expr(target.index, env)
        if isinstance(container, LustList):
            if not _is_int(idx):
                raise LustTypeError(msg("리스트 인덱스는 정수여야 합니다.", "List index must be an integer."), line)
            container.ensure_uncollared(line)
            cur = self._list_get(container, idx, line)
            self._write_index_slot(container, idx, fn(cur), line)
            return
        if isinstance(container, LustDict):
            key = ensure_dict_key(idx, line)
            cur = container.get_required(key, line, check_uncollared=True)
            self._write_index_slot(container, key, fn(cur), line)
            return
        raise LustTypeError(msg("인덱스 변경은 리스트 또는 딕셔너리에만 가능합니다.", "Index mutation is only supported on List or Dict."), line)

    def _mutate_member(
        self, target: MemberExpr, env: Environment, line: int,
        compute: Callable[[Any], Any],
    ) -> None:
        obj = self.eval_expr(target.obj, env)
        caller = self._current_class()
        if isinstance(obj, LustInstance):
            cell = obj._resolve_writable_cell(target.attr, caller, line)
            cell.value = compute(cell.value)
        elif isinstance(obj, LustRole):
            cell = obj._resolve_writable_static_cell(target.attr, caller, line)
            cell.value = compute(cell.value)
        else:
            raise LustTypeError(msg("role 또는 인스턴스의 필드에만 변경 연산을 적용할 수 있습니다.", "Attribute mutation is only allowed on role or instance fields."), line)

    def _exec_compound_assign(self, stmt: CompoundAssignStmt, env: Environment) -> None:
        def _compute(cur: Any) -> Any:
            return self._eval_binary(stmt.op, cur, self.eval_expr(stmt.value, env), stmt.line)

        if isinstance(stmt.target, VarExpr):
            env.mutate(stmt.target.name, _compute, stmt.line)
        elif isinstance(stmt.target, IndexExpr):
            self._mutate_index(stmt.target, env, stmt.line, _compute)
        elif isinstance(stmt.target, MemberExpr):
            self._mutate_member(stmt.target, env, stmt.line, _compute)

    def _exec_postfix_mutate(self, stmt: PostfixMutateStmt, env: Environment) -> None:
        delta = 1 if stmt.op == "harder" else -1
        def _inc(cur: Any, label: str) -> Any:
            if not _is_number(cur):
                raise LustTypeError(msg(f"'{stmt.op}'는 숫자 {label}에만 사용할 수 있습니다.", f"'{stmt.op}' can only be used on numeric {label}s."), stmt.line)
            return cur + delta

        if isinstance(stmt.target, VarExpr):
            env.mutate(stmt.target.name, lambda cur: _inc(cur, msg("변수", "variable")), stmt.line)
        elif isinstance(stmt.target, IndexExpr):
            self._mutate_index(stmt.target, env, stmt.line, lambda cur: _inc(cur, msg("요소", "element")))
        elif isinstance(stmt.target, MemberExpr):
            self._mutate_member(stmt.target, env, stmt.line, lambda cur: _inc(cur, msg("필드", "field")))

    def _iter_caress_entries(self, stmt: CaressStmt, env: Environment) -> Iterator[tuple[Any, ...]]:
        if isinstance(stmt.iterable, RangeExpr):
            seq: Any = self._eval_range_obj(stmt.iterable, env, check_limit=False)
        else:
            target = self.eval_expr(stmt.iterable, env)
            if isinstance(target, LustDict):
                entries = [(k,) for k in target.keys()] if stmt.second_var is None else [(k, v) for k, v in target.items()]
                yield from entries
                return
            if isinstance(target, (LustHarem, list, str)):
                seq = target.to_list() if isinstance(target, LustHarem) else list(target)
            else:
                raise LustTypeError(
                    msg(f"caress 반복 대상은 List, Dict, Harem, String 또는 범위여야 합니다 (전달: {lust_type_name(target)}).", f"caress target must be a List, Dict, Harem, String, or range (got {lust_type_name(target)})."), stmt.line
                )
        for idx, val in enumerate(seq):
            yield (val,) if stmt.second_var is None else (idx, val)

    def _exec_beg_punish(self, stmt: BegPunishStmt, env: Environment) -> None:
        try:
            try:
                try:
                    self.exec_block(stmt.try_body, env)
                except RecursionError:
                    raise OverstimulatedError(msg("호출 또는 표현식 중첩 깊이가 파이썬 실행 한도를 초과했습니다.", "Call or expression nesting depth exceeded the Python recursion limit."), stmt.line) from None
            except LustRuntimeError as err:
                self._attach_error_context(err, stmt.line)
                scar = LustScar(err)
                matched: Optional[PunishClause] = None
                for clause in stmt.punish_clauses:
                    if clause.err_types is None:
                        matched = clause
                        break
                    for name in clause.err_types:
                        t_obj = env.get(name, clause.line)
                        if not isinstance(t_obj, LustErrorType):
                            raise LustTypeError(msg(f"punish 대상 '{name}'은(는) 유효한 예외 타입(ErrorType)이 아닙니다.", f"punish target '{name}' is not a valid ErrorType."), clause.line)
                        if scar.matches_type(t_obj):
                            matched = clause
                            break
                    if matched is not None:
                        break
                if matched is None:
                    raise
                catch_env = Environment(parent=env)
                catch_env.define(matched.err_name, scar, line=matched.line)
                self._tls.active_errors.append(err)
                try:
                    self.exec_block(matched.body, catch_env, reuse_env=True)
                finally:
                    self._tls.active_errors.pop()
        finally:
            if stmt.soothe_body is not None:
                self.exec_block(stmt.soothe_body, env)

    def _exec_spank(self, stmt: SpankStmt, env: Environment) -> None:
        if stmt.value is None:
            if not self._tls.active_errors:
                raise self._attach_error_context(
                    LustRuntimeError(msg("단독 'spank'는 punish 블록 내부에서만 사용할 수 있습니다.", "Bare 'spank' (re-raise) can only be used inside a punish block."), stmt.line), stmt.line
                )
            raise self._tls.active_errors[-1]
        val = self.eval_expr(stmt.value, env)
        if isinstance(val, LustScar):
            raise val._exc
        raise self._attach_error_context(SpankError(format_lust_value(val, _line=stmt.line), stmt.line), stmt.line)

    # --- Expressions ---

    def eval_expr(self, expr: Any, env: Environment) -> Any:
        expr_type = type(expr)
        if expr_type is LiteralExpr:
            return expr.value
        if expr_type is VarExpr:
            return env.get(expr.name, expr.line)
        if expr_type is BinaryExpr:
            if expr.op == "and":
                left = self.eval_expr(expr.left, env)
                return self.eval_expr(expr.right, env) if is_truthy(left) else left
            if expr.op == "or":
                left = self.eval_expr(expr.left, env)
                return left if is_truthy(left) else self.eval_expr(expr.right, env)
            left, right = self.eval_expr(expr.left, env), self.eval_expr(expr.right, env)
            if expr.op == "in": return self._eval_in(left, right, expr.line)
            if expr.op == "not in": return not self._eval_in(left, right, expr.line)
            return self._eval_binary(expr.op, left, right, expr.line)
        if expr_type is CallExpr:
            callee = self.eval_expr(expr.callee, env)
            pos_args: list[Any] = []
            kw_args: dict[str, Any] = {}
            for arg in expr.args:
                if isinstance(arg, KeywordArg):
                    if arg.name in kw_args:
                        raise LustTypeError(msg(f"키워드 인자 '{arg.name}'가 중복 전달되었습니다.", f"Duplicate keyword argument: '{arg.name}'."), arg.line)
                    kw_args[arg.name] = self.eval_expr(arg.value, env)
                else:
                    pos_args.append(self.eval_expr(arg, env))
            return self.call_function(callee, pos_args, expr.line, kwargs=kw_args)
        if expr_type is TernaryExpr:
            return self.eval_expr(expr.true_expr if is_truthy(self.eval_expr(expr.condition, env)) else expr.false_expr, env)
        handler = self._EXPR_DISPATCH.get(expr_type)
        if handler is None:
            raise LustRuntimeError(msg(f"알 수 없는 표현식입니다: {expr_type.__name__}", f"Unknown expression type: {expr_type.__name__}."), getattr(expr, "line", None))
        return handler(self, expr, env)

    def _eval_moan_string(self, expr: MoanStringExpr, env: Environment) -> str:
        return "".join(
            p if k == "lit" else format_lust_value(self.eval_expr(p, env), _line=getattr(p, "line", expr.line))
            for k, p in expr.parts
        )

    def _eval_list(self, expr: ListExpr, env: Environment) -> LustList:
        return LustList(self.eval_expr(el, env) for el in expr.elements)

    def _eval_dict(self, expr: DictExpr, env: Environment) -> LustDict:
        d = LustDict()
        for k_e, v_e in expr.entries:
            d[ensure_dict_key(self.eval_expr(k_e, env), getattr(k_e, "line", expr.line))] = self.eval_expr(v_e, env)
        return d

    def _eval_one_night(self, expr: OneNightExpr, env: Environment) -> LustFunction:
        return LustFunction(
            "<one_night>", expr.params, expr.body, expr.is_block, env,
            source_file=self._current_exec_file(),
            enclosing_class=self._current_class(),
            source_path=self._current_file_path(),
        )

    def _eval_unary(self, expr: UnaryExpr, env: Environment) -> Any:
        val = self.eval_expr(expr.operand, env)
        if expr.op == "not": return not is_truthy(val)
        if expr.op in ("+", "-"):
            if not _is_number(val):
                raise LustTypeError(msg(f"단항 '{expr.op}' 연산자는 숫자에만 사용할 수 있습니다.", f"Unary '{expr.op}' operator can only be used on Numbers."), expr.line)
            return +val if expr.op == "+" else -val
        if expr.op == "~":
            if not _is_int(val):
                raise LustTypeError(msg("비트 NOT('~') 연산자는 정수에만 사용할 수 있습니다.", "Bitwise NOT ('~') operator can only be used on integers."), expr.line)
            return ~val
        return None

    def _eval_fits(self, expr: FitsExpr, env: Environment) -> bool:
        val = self.eval_expr(expr.expr, env)
        target = self.eval_expr(expr.target, env)
        if isinstance(target, LustType): return target.matches(val)
        if isinstance(target, LustErrorType): return isinstance(val, LustScar) and val.matches_type(target)
        if isinstance(target, LustRole): return isinstance(val, LustInstance) and val.role.is_sub_of(target)
        if isinstance(target, LustContract): return isinstance(val, LustInstance) and target in val.role.all_contracts()
        raise LustTypeError(msg("fits 오른쪽에는 내장 타입(Type), 예외 타입(ErrorType), role 또는 contract만 올 수 있습니다.", "Right-hand side of 'fits' must be a built-in Type, ErrorType, role, or contract."), expr.line)

    def _eval_range(self, expr: RangeExpr, env: Environment) -> LustList:
        return LustList(self._eval_range_obj(expr, env, check_limit=True))

    def _eval_cast_expr(self, expr: CastExpr, env: Environment) -> Any:
        return self._eval_cast(self.eval_expr(expr.expr, env), expr.target_type, expr.line)

    def _eval_member_expr(self, expr: MemberExpr, env: Environment) -> Any:
        return self._eval_member(self.eval_expr(expr.obj, env), expr.attr, expr.line)

    def _eval_index_expr(self, expr: IndexExpr, env: Environment) -> Any:
        return self._eval_index(self.eval_expr(expr.obj, env), self.eval_expr(expr.index, env), expr.line)

    _container_contains = staticmethod(container_contains)

    def _eval_in(self, left: Any, right: Any, line: int) -> bool:
        return container_contains(
            right,
            left,
            line=line,
            str_err_msg=msg("문자열 대상 'in' 연산의 왼쪽 피연산자는 문자열(String)이어야 합니다.", "Left operand of 'in' with a String must be a String."),
        )

    def _eval_range_obj(self, expr: RangeExpr, env: Environment, *, check_limit: bool) -> range:
        start = self.eval_expr(expr.start, env)
        end = self.eval_expr(expr.end, env)
        step = self.eval_expr(expr.step, env) if expr.step is not None else 1
        if not _is_int(start): raise LustTypeError(msg("범위 시작값은 정수여야 합니다.", "Range start value must be an integer."), expr.line)
        if not _is_int(end): raise LustTypeError(msg("범위 끝값은 정수여야 합니다.", "Range end value must be an integer."), expr.line)
        if not _is_int(step): raise LustTypeError(msg("범위 보폭(pace)은 정수여야 합니다.", "Range step (pace) must be an integer."), expr.line)
        if step == 0: raise LustRuntimeError(msg("범위 보폭(pace)은 0이 될 수 없습니다.", "Range step (pace) cannot be 0."), expr.line)
        stop = (end + 1 if step > 0 else end - 1) if expr.inclusive else end
        if check_limit and self.max_range > 0:
            count = 0 if ((step > 0 and start >= stop) or (step < 0 and start <= stop)) else (abs(stop - start) - 1) // abs(step) + 1
            if count > self.max_range:
                c_str = _safe_error_repr(count)
                limit_str = _safe_error_repr(self.max_range)
                raise RangeLimitError(msg(f"범위가 너무 깊습니다: {c_str}개 (최대 {limit_str}개까지 허용).", f"Range is too large: {c_str} items (maximum allowed: {limit_str})."), expr.line)
        return range(start, stop, step)

    def _eval_binary(self, op: str, left: Any, right: Any, line: int) -> Any:
        if op == "==": return _lust_equal(left, right)
        if op == "!=": return not _lust_equal(left, right)
        if op == "+":
            if isinstance(left, str) and isinstance(right, str): return left + right
            if isinstance(left, str) and isinstance(right, LustScar): return left + right.summary
            if isinstance(left, LustScar) and isinstance(right, str): return left.summary + right
            if isinstance(left, list) and isinstance(right, list): return LustList(list(left) + list(right))
            if _is_number(left) and _is_number(right):
                try: return left + right
                except OverflowError: raise LustRuntimeError(msg("수치 연산 결과가 허용 범위를 초과했습니다.", "Numeric operation result overflowed the allowed range."), line)
            raise LustTypeError(msg("더하기(+)는 같은 타입(숫자/문자열/리스트)끼리만 가능합니다.", "Addition (+) is only supported between matching types (Number, String, or List)."), line)
        if op in ("<", "<=", ">", ">="):
            if (_is_number(left) and _is_number(right)) or (isinstance(left, str) and isinstance(right, str)):
                return left < right if op == "<" else left <= right if op == "<=" else left > right if op == ">" else left >= right
            raise LustTypeError(msg(f"연산자 '{op}'는 숫자끼리 또는 문자열끼리만 사용할 수 있습니다.", f"Operator '{op}' can only compare Numbers with Numbers or Strings with Strings."), line)
        if op in ("&", "|", "^", "<<", ">>"):
            if not (_is_int(left) and _is_int(right)):
                raise LustTypeError(msg(f"비트 연산자 '{op}'는 정수(Number)끼리만 사용할 수 있습니다.", f"Bitwise operator '{op}' can only be used on integers."), line)
            if op == "&": return left & right
            if op == "|": return left | right
            if op == "^": return left ^ right
            if right < 0: raise LustRuntimeError(msg(f"비트 시프트('{op}') 횟수는 음수일 수 없습니다.", f"Bitwise shift ('{op}') count cannot be negative."), line)
            if op == "<<":
                if left != 0 and (right > self.MAX_BIT_LIMIT or left.bit_length() + right > self.MAX_BIT_LIMIT):
                    raise LustRuntimeError(msg("비트 시프트 결과가 허용 한도(100,000비트)를 초과했습니다.", "Bitwise shift result exceeded the allowed limit (100,000 bits)."), line)
                return left << right
            return left >> right
        if op in ("-", "*", "/", "~/", "%", "**"):
            if not (_is_number(left) and _is_number(right)):
                raise LustTypeError(msg(f"연산자 '{op}'는 숫자끼리만 사용할 수 있습니다.", f"Operator '{op}' can only be used on Numbers."), line)
            try:
                if op == "-": return left - right
                if op == "*": return left * right
                if op in ("/", "~/", "%") and right == 0:
                    raise LustRuntimeError(msg("0으로 나머지를 구할 수 없습니다.", "Modulo by zero is not allowed.") if op == "%" else msg("0으로 나눌 수 없습니다.", "Division by zero is not allowed."), line)
                if op == "/": return left / right
                if op == "~/": return left // right
                if op == "%": return left % right
                if isinstance(left, int) and isinstance(right, int) and right > 0 and abs(left) >= 2 and right * abs(left).bit_length() > self.MAX_BIT_LIMIT:
                    raise LustRuntimeError(msg("거듭제곱 결과가 허용 한도를 초과했습니다.", "Exponentiation result exceeded the allowed limit."), line)
                try:
                    res = left ** right
                except ZeroDivisionError:
                    raise LustRuntimeError(msg("0을 음수 거듭제곱할 수 없습니다.", "Cannot raise 0 to a negative power."), line)
                if isinstance(res, complex):
                    raise LustRuntimeError(msg("음수의 실수 거듭제곱(복소수)은 지원하지 않습니다.", "Raising a negative number to a fractional power (complex result) is not supported."), line)
                return res
            except (OverflowError, MemoryError):
                raise LustRuntimeError(msg("수치 연산 결과가 허용 범위를 초과했습니다.", "Numeric operation result overflowed the allowed range."), line)
        raise LustRuntimeError(msg(f"지원하지 않는 연산자입니다: '{op}'", f"Unsupported operator: '{op}'."), line)

    def _eval_cast(self, val: Any, target: str, line: Optional[int]) -> Any:
        if target == "String": return format_lust_value(val, _line=line)
        if target == "Bool": return is_truthy(val)
        if target == "Number":
            if isinstance(val, bool): return 1 if val else 0
            if isinstance(val, (int, float)): return val
            if isinstance(val, str):
                text = val.strip()
                if not text: raise LustTypeError(msg(f"'{val}'을(를) Number로 roleplay할 수 없습니다.", f"Cannot cast (roleplay) '{val}' to Number."), line)
                body = text[1:] if text[0] in "+-" else text
                is_plain_int = bool(_PLAIN_INT_RE.fullmatch(body))
                try: return int(text)
                except ValueError:
                    if is_plain_int: raise LustRuntimeError(msg("정수 문자열의 자릿수가 허용 한도를 초과했습니다.", "Integer string digit count exceeded the allowed limit."), line)
                try: return float(text)
                except (ValueError, OverflowError): pass
            raise LustTypeError(msg(f"'{_safe_error_repr(val)}'을(를) Number로 roleplay할 수 없습니다.", f"Cannot cast (roleplay) '{_safe_error_repr(val)}' to Number."), line)
        if target == "Harem":
            res = self._try_to_harem(val, line=line)
            if res is not None:
                return res
            raise LustTypeError(msg(f"'{_safe_error_repr(val)}'을(를) Harem로 roleplay할 수 없습니다.", f"Cannot cast (roleplay) '{_safe_error_repr(val)}' to Harem."), line)
        if target == "List":
            if isinstance(val, LustList): return LustList(val)
            if isinstance(val, LustHarem): return val.to_list()
            if isinstance(val, LustDict): return LustList(val.keys())
            if isinstance(val, str): return LustList(list(val))
            raise LustTypeError(msg(f"'{_safe_error_repr(val)}'을(를) List로 roleplay할 수 없습니다.", f"Cannot cast (roleplay) '{_safe_error_repr(val)}' to List."), line)
        raise LustTypeError(msg(f"알 수 없는 형변환(as) 대상 타입입니다: '{target}' (String, Number, Bool, List, Harem 지원)", f"Unknown cast (as) target type: '{target}' (supported: String, Number, Bool, List, Harem)."), line)

    def _eval_index(self, obj: Any, idx: Any, line: int) -> Any:
        if isinstance(obj, LustDict):
            return obj.get_required(ensure_dict_key(idx, line), line)
        if isinstance(obj, (list, str)) and _is_int(idx):
            return self._list_get(obj, idx, line)
        raise LustTypeError(msg("인덱스 접근은 리스트/문자열(정수) 또는 딕셔너리(키)에만 가능합니다.", "Indexing is only supported on List/String (integer index) or Dict (key)."), line)

    # --- Member Resolution (68 Collection & String Methods + Scar Attributes) ---

    def _eval_member(self, obj: Any, attr: str, line: int) -> Any:
        if isinstance(obj, LustInstance):
            return obj.get_attr(attr, self._current_class(), line)
        if isinstance(obj, LustRole):
            return obj.get_static_attr(attr, self._current_class(), line)
        if isinstance(obj, MasterProxy):
            return obj.get_attr(attr, self._current_class(), line)
        if isinstance(obj, LustModule):
            return obj.get_attr(attr, line)
        if isinstance(obj, LustCuffs):
            if attr == "tie_up": return LustBuiltin("Cuffs.tie_up", obj.tie_up)
            if attr == "untie": return LustBuiltin("Cuffs.untie", obj.untie)
            raise LustRuntimeError(msg(f"Cuffs 객체에 메서드 '{attr}'가 없습니다.", f"Cuffs object has no method '{attr}'."), line)
        if isinstance(obj, LustPartner):
            if attr == "name": return obj.name
            if attr == "status": return obj.status
            if attr == "is_active": return LustBuiltin("Partner.is_active", obj.is_active)
            if attr == "is_satisfied": return LustBuiltin("Partner.is_satisfied", obj.is_satisfied)
            if attr == "is_ruined": return LustBuiltin("Partner.is_ruined", obj.is_ruined)
            if attr == "finish": return LustBuiltin("Partner.finish", lambda timeout=None: obj.finish(timeout))
            raise LustRuntimeError(msg(f"Partner 객체에 속성 또는 메서드 '{attr}'가 없습니다.", f"Partner object has no attribute or method '{attr}'."), line)
        if isinstance(obj, LustOrgy):
            if attr == "partners": return obj.partners
            if attr == "depth": return LustBuiltin("Orgy.depth", obj.depth)
            if attr == "dispatch":
                def _dispatch(fn: Any, /, *args: Any, **kwargs: Any) -> None:
                    return obj.dispatch(fn, *args, **kwargs)
                return LustBuiltin("Orgy.dispatch", _dispatch)
            if attr == "finish": return LustBuiltin("Orgy.finish", lambda timeout=None: obj.finish(timeout))
            raise LustRuntimeError(msg(f"Orgy 객체에 속성 또는 메서드 '{attr}'가 없습니다.", f"Orgy object has no attribute or method '{attr}'."), line)
        if isinstance(obj, LustScar):
            if attr in ("kind", "message", "line", "file", "trace", "trace_text"):
                return getattr(obj, attr)
            compat = self._resolve_builtin_member(obj.summary, attr, line)
            if compat is not None:
                return compat
            raise LustRuntimeError(msg(f"스카(Scar) 객체에 속성 '{attr}'가 없습니다.", f"Scar object has no attribute '{attr}'."), line)
        if isinstance(obj, (LustList, LustDict, LustHarem, str)):
            member = self._resolve_builtin_member(obj, attr, line)
            if member is not None:
                return member
            label = msg("리스트", "List") if isinstance(obj, LustList) else msg("딕셔너리", "Dict") if isinstance(obj, LustDict) else msg("하렘(Harem)", "Harem") if isinstance(obj, LustHarem) else msg("문자열", "String")
            raise LustRuntimeError(msg(f"{label}에 메서드 '{attr}'가 없습니다.", f"{label} has no method '{attr}'."), line)
        raise LustTypeError(msg(f"{lust_type_name(obj)} 타입에는 속성 또는 메서드 '{attr}'에 접근할 수 없습니다.", f"Cannot access attribute or method '{attr}' on type {lust_type_name(obj)}."), line)

    def _resolve_builtin_member(self, obj: Any, attr: str, line: int) -> Optional[LustBuiltin]:
        return resolve_builtin_member(self, obj, attr, line)

    # --- Function Calling ---

    def _validate_user_args(
        self, fn_label: str, params: list[ParamSpec], pos_args: list[Any],
        kw_args: dict[str, Any], line: Optional[int],
    ) -> dict[str, Any]:
        """Validate positional and keyword arguments before pushing callee frame."""
        if len(pos_args) > len(params):
            raise LustTypeError(msg(f"'{fn_label}'은(는) 최대 {len(params)}개의 위치 인자만 받습니다 (전달: {len(pos_args)}개).", f"'{fn_label}' accepts at most {len(params)} positional {'argument' if len(params) == 1 else 'arguments'} (got {len(pos_args)})."), line)
        param_names = {p.name for p in params}
        for k in kw_args:
            if k not in param_names:
                raise LustTypeError(msg(f"'{fn_label}'은(는) 알 수 없는 키워드 인자 '{k}'를 받을 수 없습니다.", f"'{fn_label}' got an unexpected keyword argument '{k}'."), line)
        bound: dict[str, Any] = {}
        for i, val in enumerate(pos_args):
            p_name = params[i].name
            if p_name in kw_args:
                raise LustTypeError(msg(f"'{fn_label}'의 매개변수 '{p_name}'에 위치 인자와 키워드 인자가 동시에 전달되었습니다.", f"'{fn_label}' got multiple values for parameter '{p_name}'."), line)
            bound[p_name] = val
        for p in params:
            if p.name not in bound and p.name not in kw_args and p.default is None:
                raise LustTypeError(msg(f"'{fn_label}' 호출 시 필수 매개변수 '{p.name}'이(가) 누락되었습니다.", f"'{fn_label}' missing required parameter '{p.name}'."), line)
        return bound

    def _bind_user_params(
        self, params: list[ParamSpec], bound: dict[str, Any],
        kw_args: dict[str, Any], call_env: Environment, line: Optional[int],
    ) -> None:
        for p in params:
            if p.name in bound:
                val = bound[p.name]
            elif p.name in kw_args:
                val = kw_args[p.name]
            else:
                assert p.default is not None
                val = self.eval_expr(p.default, call_env)
            call_env.define(p.name, val, line=line)

    def _bind_builtin_args(
        self, callee: LustBuiltin, pos_args: list[Any], kw_args: dict[str, Any], line: Optional[int]
    ) -> tuple[list[Any], dict[str, Any]]:
        if callee.signature is None:
            return pos_args, kw_args
        sig = callee.signature
        params = list(sig.parameters.values())
        has_var_pos = any(p.kind == inspect.Parameter.VAR_POSITIONAL for p in params)
        has_var_kw = any(p.kind == inspect.Parameter.VAR_KEYWORD for p in params)
        pos_params = [
            p for p in params
            if p.kind in (inspect.Parameter.POSITIONAL_ONLY, inspect.Parameter.POSITIONAL_OR_KEYWORD)
        ]
        kw_params = {
            p.name: p for p in params
            if p.kind in (inspect.Parameter.POSITIONAL_OR_KEYWORD, inspect.Parameter.KEYWORD_ONLY)
        }
        if not has_var_kw:
            for k in kw_args:
                if k not in kw_params:
                    raise LustTypeError(msg(f"'{callee.name}()'은(는) 알 수 없는 키워드 인자 '{k}'를 받을 수 없습니다.", f"'{callee.name}()' got an unexpected keyword argument '{k}'."), line)
        if not has_var_pos and len(pos_args) > len(pos_params):
            raise LustTypeError(
                msg(f"'{callee.name}()'은(는) 최대 {len(pos_params)}개의 위치 인자만 받습니다 (전달: {len(pos_args)}개).", f"'{callee.name}()' accepts at most {len(pos_params)} positional {'argument' if len(pos_params) == 1 else 'arguments'} (got {len(pos_args)})."), line
            )
        for p in pos_params[:len(pos_args)]:
            if p.kind == inspect.Parameter.POSITIONAL_OR_KEYWORD and p.name in kw_args:
                raise LustTypeError(
                    msg(f"'{callee.name}()'의 매개변수 '{p.name}'에 위치 인자와 키워드 인자가 동시에 전달되었습니다.", f"'{callee.name}()' got multiple values for parameter '{p.name}'."), line
                )
        for p in params:
            if p.kind in (inspect.Parameter.VAR_POSITIONAL, inspect.Parameter.VAR_KEYWORD):
                continue
            if p.default is not inspect.Parameter.empty:
                continue
            if p.kind in (inspect.Parameter.POSITIONAL_ONLY, inspect.Parameter.POSITIONAL_OR_KEYWORD):
                if pos_params.index(p) < len(pos_args):
                    continue
            if p.kind in (inspect.Parameter.POSITIONAL_OR_KEYWORD, inspect.Parameter.KEYWORD_ONLY):
                if p.name in kw_args:
                    continue
            raise LustTypeError(msg(f"'{callee.name}()' 호출 시 필수 매개변수 '{p.name}'이(가) 누락되었습니다.", f"'{callee.name}()' missing required parameter '{p.name}'."), line)
        try:
            sig.bind(*pos_args, **kw_args)
        except TypeError:
            raise LustTypeError(msg(f"'{callee.name}()' 호출 중 인자 오류가 발생했습니다.", f"Argument error while calling '{callee.name}()'."), line) from None
        return pos_args, kw_args

    def _invoke_user_fn(
        self, fn_label: str, fn: LustFunction, call_env: Environment,
        owner_class: Optional[LustRole], args: list[Any], kw: dict[str, Any], line: Optional[int],
    ) -> Any:
        next_depth = self._tls.call_depth + 1
        if next_depth > self.max_depth:
            err = self._attach_error_context(
                OverstimulatedError(msg(f"호출 깊이가 너무 깊어 한도({self.max_depth}회)를 초과했습니다.", f"Maximum call depth ({self.max_depth}) exceeded."), line), line
            )
            if fn.blindfold: raise BlindfoldedError() from None
            raise err
        try:
            bound = self._validate_user_args(fn_label, fn.params, args, kw, line)
        except LustRuntimeError as err:
            if fn.blindfold: raise BlindfoldedError() from None
            raise self._attach_error_context(err, line)
        self._tls.call_depth = next_depth
        caller_frame, prev_caller_line = self._push_frame(fn_label, fn.source_file, None, line)
        self._tls.file_stack.append(fn.source_path if fn.source_path is not None else fn.source_file)
        self._tls.class_stack.append(owner_class)
        if fn.gag:
            self._tls.gag_depth += 1
        try:
            self._bind_user_params(fn.params, bound, kw, call_env, line)
            try:
                if fn.is_block:
                    self.exec_block(fn.body, call_env, reuse_env=True)
                    return None
                return self.eval_expr(fn.body, call_env)
            except _ClimaxSignal as sig:
                return sig.value
        except LustRuntimeError as err:
            if fn.blindfold: raise BlindfoldedError() from None
            raise self._attach_error_context(err, line)
        except RecursionError:
            if fn.blindfold: raise BlindfoldedError() from None
            raise self._attach_error_context(
                OverstimulatedError(msg("재귀 호출 깊이가 파이썬 실행 한도를 초과했습니다.", "Recursion depth exceeded the Python execution limit."), line), line
            ) from None
        finally:
            if fn.gag:
                self._tls.gag_depth -= 1
            self._tls.class_stack.pop()
            self._tls.file_stack.pop()
            self._pop_frame(caller_frame, prev_caller_line)
            self._tls.call_depth -= 1

    def call_function(
        self, callee: Any, args: list[Any], line: Optional[int] = None, *, kwargs: Optional[dict[str, Any]] = None
    ) -> Any:
        kw = kwargs or {}
        if isinstance(callee, LustFunction):
            return self._invoke_user_fn(callee.name, callee, Environment(parent=callee.closure), callee.enclosing_class, args, kw, line)
        if isinstance(callee, BoundMethod):
            fn = callee.method.fn
            call_env = Environment(parent=fn.closure, bound_instance=callee.instance, bound_class=callee.method.owner_class)
            call_env.define("self", callee.instance, is_const=True)
            call_env.define("master", MasterProxy(callee.instance, callee.method.owner_class), is_const=True)
            return self._invoke_user_fn(f"{callee.instance.role.name}.{fn.name}", fn, call_env, callee.method.owner_class, args, kw, line)
        if isinstance(callee, StaticMethodRef):
            fn = callee.method.fn
            call_env = Environment(parent=fn.closure, bound_class=callee.method.owner_class)
            return self._invoke_user_fn(f"{callee.role.name}.{fn.name}", fn, call_env, callee.method.owner_class, args, kw, line)
        if isinstance(callee, LustRole):
            return self._instantiate_role(callee, args, kw, line)

        if isinstance(callee, LustType):
            if callee.name not in CALLABLE_CAST_TYPES:
                raise self._attach_error_context(
                    LustTypeError(
                        msg(f"타입 '{callee.name}'은(는) 직접 호출할 수 없습니다 (String, Number, Bool, List, Harem만 호출 가능).", f"Type '{callee.name}' is not directly callable (only String, Number, Bool, List, and Harem are callable)."),
                        line,
                    ),
                    line,
                )
            next_depth = self._tls.call_depth + 1
            if next_depth > self.max_depth:
                raise self._attach_error_context(
                    OverstimulatedError(msg(f"호출 깊이가 너무 깊어 한도({self.max_depth}회)를 초과했습니다.", f"Maximum call depth ({self.max_depth}) exceeded."), line), line
                )
            self._tls.call_depth = next_depth
            caller_frame, prev_caller_line = self._push_frame(f"{callee.name}()", self._current_exec_file(), line, line)
            try:
                if kw:
                    raise LustTypeError(msg(f"'{callee.name}()'은(는) 키워드 인자를 받을 수 없습니다.", f"'{callee.name}()' does not accept keyword arguments."), line)
                if len(args) > 1:
                    raise LustTypeError(
                        msg(f"'{callee.name}()'은(는) 최대 1개의 위치 인자만 받습니다 (전달: {len(args)}개).", f"'{callee.name}()' accepts at most 1 positional argument (got {len(args)})."), line
                    )
                if not args:
                    if callee.name == "String": return ""
                    if callee.name == "Number": return 0
                    if callee.name == "Bool": return False
                    if callee.name == "List": return LustList()
                    return LustHarem()
                return self._eval_cast(args[0], callee.name, line)
            except LustRuntimeError as err:
                raise self._attach_error_context(err, line)
            except RecursionError:
                raise self._attach_error_context(
                    OverstimulatedError(msg("재귀 호출 깊이가 파이썬 실행 한도를 초과했습니다.", "Recursion depth exceeded the Python execution limit."), line), line
                ) from None
            finally:
                self._pop_frame(caller_frame, prev_caller_line)
                self._tls.call_depth -= 1

        if isinstance(callee, LustBuiltin):
            next_depth = self._tls.call_depth + 1
            if next_depth > self.max_depth:
                raise self._attach_error_context(
                    OverstimulatedError(msg(f"호출 깊이가 너무 깊어 한도({self.max_depth}회)를 초과했습니다.", f"Maximum call depth ({self.max_depth}) exceeded."), line), line
                )
            self._tls.call_depth = next_depth
            caller_frame, prev_caller_line = self._push_frame(callee.name, self._current_exec_file(), line, line)
            try:
                pos, bound_kw = self._bind_builtin_args(callee, args, kw, line)
                return callee.fn(*pos, **bound_kw)
            except LustRuntimeError as err:
                raise self._attach_error_context(err, line)
            except RecursionError:
                raise self._attach_error_context(
                    OverstimulatedError(msg("재귀 호출 깊이가 파이썬 실행 한도를 초과했습니다.", "Recursion depth exceeded the Python execution limit."), line), line
                ) from None
            except TypeError:
                raise self._attach_error_context(LustTypeError(msg(f"'{callee.name}()' 호출 중 인자 오류가 발생했습니다.", f"Argument error while calling '{callee.name}()'."), line), line) from None
            finally:
                self._pop_frame(caller_frame, prev_caller_line)
                self._tls.call_depth -= 1

        raise self._attach_error_context(LustTypeError(msg(f"호출할 수 없는 대상입니다: {_safe_error_repr(callee)}", f"Object is not callable: {_safe_error_repr(callee)}."), line), line)

    def _instantiate_role(self, role_cls: LustRole, args: list[Any], kw: dict[str, Any], line: Optional[int]) -> LustInstance:
        next_depth = self._tls.call_depth + 1
        if next_depth > self.max_depth:
            raise self._attach_error_context(
                OverstimulatedError(msg(f"호출 깊이가 너무 깊어 한도({self.max_depth}회)를 초과했습니다.", f"Maximum call depth ({self.max_depth}) exceeded."), line), line
            )
        self._tls.call_depth = next_depth
        caller_frame, prev_caller_line = self._push_frame(f"{role_cls.name}()", self._current_exec_file(), None, line)
        try:
            inst = LustInstance(role_cls, interpreter=self)
            auto_slots: list[tuple[str, FieldSlot]] = []
            for cls in role_cls.lineage():
                self._tls.class_stack.append(cls)
                self._tls.file_stack.append(cls.source_path if cls.source_path is not None else cls.source_file)
                top_frame = self._tls.frame_stack[-1]
                prev_frame_file = top_frame.file
                top_frame.file = cls.source_file
                try:
                    init_env = Environment(parent=cls.closure, bound_instance=inst, bound_class=cls)
                    init_env.define("self", inst, is_const=True)
                    init_env.define("master", MasterProxy(inst, cls), is_const=True)
                    for fd in cls.field_decls:
                        try:
                            val = self.eval_expr(fd.init, init_env) if fd.init is not None else None
                        except LustRuntimeError as exc:
                            raise self._attach_error_context(exc, exc.line if exc.line is not None else getattr(fd.init, "line", fd.line or line))
                        prev = None if fd.visibility == "locked" else inst.fields.get(fd.name)
                        acc_owner = (prev.access_owner or prev.owner) if prev is not None else cls
                        slot = FieldSlot(VariableCell(val, fd.is_const), fd.visibility, cls, acc_owner)
                        if fd.visibility == "locked":
                            inst.locked_fields[(cls, fd.name)] = slot
                            continue
                        inst.fields[fd.name] = slot
                        idx = next((i for i, (n, _) in enumerate(auto_slots) if n == fd.name), None)
                        if fd.visibility != "exposed" or fd.is_const:
                            if idx is not None:
                                auto_slots.pop(idx)
                        elif idx is not None:
                            auto_slots[idx] = (fd.name, slot)
                        else:
                            auto_slots.append((fd.name, slot))
                finally:
                    top_frame.file = prev_frame_file
                    self._tls.file_stack.pop()
                    self._tls.class_stack.pop()

            caller = self._current_class()
            init_m = role_cls.lookup_init_method(caller, line)
            if init_m is not None:
                init_ret = self.call_function(BoundMethod(inst, init_m), args, line, kwargs=kw)
                if init_ret is not None:
                    raise LustTypeError(
                        msg(f"'{role_cls.name}.init()' 생성자는 값을 반환할 수 없습니다 (단독 'climax'만 허용).", f"Constructor '{role_cls.name}.init()' cannot return a value (only bare 'climax' is allowed)."),
                        line,
                    )
            elif args or kw:
                if len(args) > len(auto_slots):
                    raise LustTypeError(
                        msg(f"role '{role_cls.name}' 자동 생성자는 최대 {len(auto_slots)}개의 인자만 받을 수 있습니다 (전달: {len(args)}개).", f"Auto-constructor for role '{role_cls.name}' accepts at most {len(auto_slots)} {'argument' if len(auto_slots) == 1 else 'arguments'} (got {len(args)})."),
                        line,
                    )
                assigned: set[str] = set()
                for (fname, slot), arg_val in zip(auto_slots, args):
                    slot.cell.value = arg_val
                    assigned.add(fname)
                by_name = {fname: slot for fname, slot in auto_slots}
                for k, v in kw.items():
                    if k in assigned:
                        raise LustTypeError(msg(f"role '{role_cls.name}' 자동 생성자의 필드 '{k}'에 위치 인자와 키워드 인자가 동시에 전달되었습니다.", f"Auto-constructor for role '{role_cls.name}' got multiple values for field '{k}'."), line)
                    if k not in by_name:
                        if caller is not None and role_cls.is_sub_of(caller) and (caller, k) in inst.locked_fields:
                            raise LustTypeError(msg(f"role '{role_cls.name}' 자동 생성자는 exposed 가변(touch) 필드만 초기화할 수 있습니다 ('{k}'는 locked 필드입니다).", f"Auto-constructor for role '{role_cls.name}' can only initialize exposed mutable (touch) fields ('{k}' is a locked field)."), line)
                        non_auto = inst.fields.get(k)
                        if non_auto is not None:
                            if non_auto.visibility != "exposed":
                                _check_member_access(k, non_auto.visibility, non_auto.owner, caller, line, non_auto.access_owner)
                                article = "an" if non_auto.visibility[:1].lower() in "aeiou" else "a"
                                raise LustTypeError(msg(f"role '{role_cls.name}' 자동 생성자는 exposed 가변(touch) 필드만 초기화할 수 있습니다 ('{k}'는 {non_auto.visibility} 필드입니다).", f"Auto-constructor for role '{role_cls.name}' can only initialize exposed mutable (touch) fields ('{k}' is {article} {non_auto.visibility} field)."), line)
                            if non_auto.cell.is_const:
                                raise ChastityViolationError(msg(f"잠겨 있는 상수 필드 '{role_cls.name}.{k}'는 자동 생성자 키워드 인자로 덮어쓸 수 없습니다.", f"Chastity constant field '{role_cls.name}.{k}' cannot be overwritten via auto-constructor keyword argument."), line)
                        fl = inst._find_any_locked_slot(k)
                        if fl is not None:
                            _check_member_access(k, "locked", fl.owner, caller, line)
                        raise LustTypeError(msg(f"role '{role_cls.name}' 자동 생성자에 알 수 없는 필드 키워드 인자 '{k}'가 전달되었습니다.", f"Auto-constructor for role '{role_cls.name}' got an unknown field keyword argument '{k}'."), line)
                    by_name[k].cell.value = v
            return inst
        except LustRuntimeError as exc:
            raise self._attach_error_context(exc, line)
        except RecursionError:
            raise self._attach_error_context(
                OverstimulatedError(msg("재귀 호출 깊이가 파이썬 실행 한도를 초과했습니다.", "Recursion depth exceeded the Python execution limit."), line), line
            ) from None
        finally:
            self._pop_frame(caller_frame, prev_caller_line)
            self._tls.call_depth -= 1

    _STMT_DISPATCH: dict[type, Callable[[Interpreter, Any, Environment], Any]] = {
        ForeplayStmt: _exec_foreplay,
        VarDeclStmt: _exec_var_decl,
        AssignStmt: _exec_assign,
        CompoundAssignStmt: _exec_compound_assign,
        PostfixMutateStmt: _exec_postfix_mutate,
        FantasyStmt: _exec_fantasy,
        ThrustStmt: _exec_thrust,
        CaressStmt: _exec_caress,
        DeeperStmt: _exec_deeper,
        SafewordStmt: _exec_safeword,
        PositionDecl: _exec_position_decl,
        ContractDecl: _exec_contract_decl,
        RoleDecl: _exec_role_decl,
        LockedDeclStmt: _exec_locked_decl,
        InviteStmt: _exec_invite,
        FromInviteStmt: _exec_from_invite,
        BegPunishStmt: _exec_beg_punish,
        SpankStmt: _exec_spank,
    }

    _EXPR_DISPATCH: dict[type, Callable[[Interpreter, Any, Environment], Any]] = {
        MoanStringExpr: _eval_moan_string,
        ListExpr: _eval_list,
        DictExpr: _eval_dict,
        OneNightExpr: _eval_one_night,
        UnaryExpr: _eval_unary,
        FitsExpr: _eval_fits,
        RangeExpr: _eval_range,
        CastExpr: _eval_cast_expr,
        MemberExpr: _eval_member_expr,
        IndexExpr: _eval_index_expr,
    }
