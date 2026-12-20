from __future__ import annotations

import datetime
import inspect
import json
import math
import os
from pathlib import Path
import platform
import random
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
    DisobedienceError, DryCollectionError, DryPullOutError,
    IgnoredSafewordError, LustExit, LustRuntimeError, LustSyntaxError,
    LustTypeError, ModuleInviteError, OverstimulatedError, PillowtalkError,
    PrematureClimaxError, RESERVED_GLOBAL_TYPE_NAMES, RUNTIME_ERROR_TYPES,
    RangeLimitError, SpankError,
    SwearError, TabooKeyError, TooDeepError, _ClimaxSignal, _DeeperSignal,
    _SafewordSignal, __version__,
)
from .lexer import KEYWORDS
from .parser import check_syntax
from .values import (
    BoundMethod, CALLABLE_CAST_TYPES, FieldSlot, LustBuiltin, LustContract,
    LustCuffs, LustDict, LustErrorType, LustFunction, LustHarem, LustInstance,
    LustList, LustModule, LustOrgy, LustPartner, LustRole, LustScar, LustType,
    MasterProxy, ParamSpec, RoleMethod, StaticMethodRef, _check_member_access,
    _is_callable, _is_int, _is_number, _lust_equal, _to_valid_timeout_secs,
    ensure_dict_key, format_lust_value, is_truthy, lust_type_name,
)


_PLAIN_INT_RE = re.compile(r"[0-9]+(?:_[0-9]+)*")


def _safe_error_repr(val: Any) -> str:
    if isinstance(val, int) and not isinstance(val, bool) and val.bit_length() >= 14000:
        return "(초대형 정수)"
    if isinstance(val, bool):
        return "hard" if val else "soft"
    if val is None:
        return "dry"
    if isinstance(val, str):
        return val
    try:
        return format_lust_value(val)
    except Exception:
        return f"<{lust_type_name(val)}>"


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


class Interpreter:
    """Lustyx v1.2 AST 인터프리터."""

    MAX_THRUST_ITERATIONS = 100_000
    MAX_RANGE_SIZE = 100_000
    MAX_CALL_DEPTH = 150
    MAX_ALLOWED_CALL_DEPTH = 500
    MAX_SAFE_PY_RECURSION_LIMIT = 6000
    MAX_PANT_LENGTH = 10_000_000
    MAX_BIT_LIMIT = 100_000

    def __init__(
        self,
        *,
        debug: bool = True,
        max_thrust: Optional[int] = MAX_THRUST_ITERATIONS,
        max_depth: Optional[int] = MAX_CALL_DEPTH,
        max_range: Optional[int] = MAX_RANGE_SIZE,
        script_args: Optional[list[str]] = None,
        main_script_path: Optional[str] = None,
        single_thread: Optional[bool] = None,
    ) -> None:
        self.debug = debug
        self.single_thread: bool = (sys.platform == "emscripten") if single_thread is None else bool(single_thread)
        self.max_thrust = 0 if (max_thrust is None or int(max_thrust) <= 0) else int(max_thrust)
        self.max_range = 0 if (max_range is None or int(max_range) <= 0) else int(max_range)
        depth = self.MAX_CALL_DEPTH if max_depth is None else int(max_depth)
        if not (1 <= depth <= self.MAX_ALLOWED_CALL_DEPTH):
            raise LustRuntimeError(f"max_depth는 1~{self.MAX_ALLOWED_CALL_DEPTH} 사이여야 합니다 (전달: {depth}).")
        self.max_depth = depth
        self._apply_call_depth_limit(depth)
        self.script_args: list[str] = list(script_args) if script_args is not None else []
        self.main_script_path = main_script_path
        self._io_lock = threading.RLock()
        self._stdin_lock = threading.Lock()
        self._partner_lock = threading.Lock()
        self._partner_counter = 0
        self._module_lock = threading.RLock()
        self._module_cache: dict[str, LustModule] = {}
        self._loading_modules: dict[str, tuple[int, threading.Event]] = {}
        self._module_waiters: dict[int, str] = {}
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
            t.file_stack, t.class_stack, t.module_depth,
        )

    def _restore_tls(self, snap: tuple[Any, ...]) -> None:
        t = self._tls
        (
            t.gag_depth, t.call_depth, t.frame_stack, t.active_errors,
            t.file_stack, t.class_stack, t.module_depth,
        ) = snap

    def _reset_tls(
        self,
        *,
        gag_depth: int = 0,
        file_stack: Optional[list[Any]] = None,
        module_depth: int = 0,
        class_stack: Optional[list[Any]] = None,
    ) -> None:
        self._tls.gag_depth = gag_depth
        self._tls.call_depth = 0
        self._tls.frame_stack = []
        self._tls.active_errors = []
        self._tls.file_stack = list(file_stack) if file_stack else []
        self._tls.class_stack = list(class_stack) if class_stack else []
        self._tls.module_depth = module_depth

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
            raise LustTypeError(f"{method_name}()의 첫 번째 인자는 호출 가능한 함수여야 합니다.", line)

    def _current_class(self) -> Optional[LustRole]:
        return self._tls.class_stack[-1] if self._tls.class_stack else None

    def _write_io(
        self, text: str, *, stderr: bool = False, end: str = "\n", flush_stdout_first: bool = False
    ) -> None:
        with self._io_lock:
            if flush_stdout_first:
                sys.stdout.flush()
            stream = sys.stderr if stderr else sys.stdout
            try:
                if text or end:
                    stream.write(text + end)
                stream.flush()
            except UnicodeEncodeError:
                raise LustRuntimeError("출력할 수 없는 유니코드 문자가 포함되어 있습니다.") from None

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

    def _register_globals(self) -> None:
        for type_name in BUILTIN_TYPE_NAMES:
            self.builtins_env.define(type_name, LustType(type_name), is_const=True)
        for err_name, err_cls in RUNTIME_ERROR_TYPES.items():
            self.builtins_env.define(err_name, LustErrorType(err_name, err_cls), is_const=True)

        def builtin_moan(*args: Any) -> None:
            if self._tls.gag_depth <= 0:
                self._emit_stdout(" ".join(format_lust_value(a) for a in args))

        def builtin_whimper(*args: Any) -> None:
            self._emit_stderr(f"[whimper] {' '.join(format_lust_value(a) for a in args)}")

        def builtin_whisper(*args: Any) -> None:
            if self.debug:
                self._emit_stdout(f"[whisper] {' '.join(format_lust_value(a) for a in args)}")

        def builtin_swallow(prompt: Any = "") -> str:
            prompt_text = "" if prompt is None else format_lust_value(prompt)
            with self._stdin_lock:
                self._write_io(prompt_text, end="")
                try:
                    return input()
                except EOFError:
                    raise LustRuntimeError("표준 입력(EOF)이 종료되어 swallow()로 더 이상 읽을 수 없습니다.") from None

        def builtin_refractory(ms: Any) -> None:
            secs = _to_valid_timeout_secs(
                ms,
                "refractory(ms)에는 0 이상의 유한한 밀리초 숫자가 필요합니다.",
                "refractory(ms) 값이 허용 가능한 대기 시간 범위를 초과했습니다.",
                divisor=1000.0,
            )
            try:
                time.sleep(secs)
            except OverflowError:
                raise LustRuntimeError("refractory(ms) 값이 허용 가능한 대기 시간 범위를 초과했습니다.") from None

        _unset = object()

        def builtin_harem(iterable: Any = _unset) -> LustHarem:
            if iterable is _unset:
                return LustHarem()
            res = self._try_to_harem(iterable)
            if res is not None:
                return res
            raise LustTypeError(
                f"harem()은 List, Harem, Dict 또는 String에서만 생성할 수 있습니다 (전달: {lust_type_name(iterable)})."
            )

        def builtin_swear(cond: Any, msg: Any = None) -> bool:
            if not is_truthy(cond):
                raise SwearError("swear 단언(assertion) 조건이 거짓(soft)입니다." if msg is None else format_lust_value(msg))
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
            "partner": lambda *args, **kwargs: LustPartner(args, self, call_kwargs=kwargs),
            "orgy": lambda n_or_names=2: LustOrgy(n_or_names, self),
            "swear": builtin_swear,
        }
        for name, fn in builtins.items():
            self.builtins_env.define(name, LustBuiltin(name, fn), is_const=True)

    def _register_std_modules(self) -> None:
        def _req_num(val: Any, fn_name: str) -> Any:
            if not _is_number(val):
                raise LustTypeError(f"{fn_name}에는 숫자만 전달할 수 있습니다.")
            return val

        def _pleasure_agg(fn: Callable[..., Any], fn_name: str, args: tuple[Any, ...]) -> Any:
            if not args:
                raise LustTypeError(f"{fn_name}에는 최소 1개의 숫자가 필요합니다.")
            seq = list(args[0]) if (len(args) == 1 and isinstance(args[0], list)) else args
            if not seq:
                raise DryCollectionError(f"비어 있는 리스트에서는 {fn_name}을 구할 수 없습니다.")
            for item in seq:
                _req_num(item, fn_name)
            return fn(seq)

        def p_root(x: Any) -> float:
            v = _req_num(x, "root()")
            if v < 0: raise LustRuntimeError("root()에 음수를 전달할 수 없습니다.")
            try: return math.sqrt(v)
            except (ValueError, OverflowError) as err: raise LustRuntimeError(f"root() 계산 오류: {err}")

        def p_escalate(x: Any, y: Any) -> float:
            try: return math.pow(_req_num(x, "escalate()"), _req_num(y, "escalate()"))
            except (ValueError, OverflowError) as err: raise LustRuntimeError(f"escalate() 계산 오류: {err}")

        def p_smooth(x: Any, *rest: Any) -> Any:
            v = _req_num(x, "smooth()")
            if rest and not (len(rest) == 1 and _is_int(rest[0])):
                raise LustTypeError("smooth()의 자릿수 인자는 정수여야 합니다 (최대 2개 인자).")
            if isinstance(v, float) and not math.isfinite(v):
                raise LustRuntimeError("smooth() 계산 오류: 비유한 부동소수점(inf/nan)은 반올림할 수 없습니다.")
            try:
                if not rest:
                    return round(v)
                digits = rest[0]
                if abs(digits) > 1000:
                    if isinstance(v, float):
                        return 0.0 if digits < 0 else v
                    if digits > 0:
                        return v
                    if v == 0 or abs(v).bit_length() < abs(digits) * 3:
                        return 0
                    raise OverflowError("자릿수(digits) 범위가 허용 한도를 초과했습니다.")
                return round(v, digits)
            except (ValueError, OverflowError) as err:
                raise LustRuntimeError(f"smooth() 계산 오류: {err}")

        def _math_unary(fn: Callable[[Any], Any], label: str) -> Callable[[Any], Any]:
            def _wrapped(x: Any) -> Any:
                val = _req_num(x, label)
                try:
                    return fn(val)
                except (ValueError, OverflowError) as err:
                    raise LustRuntimeError(f"{label} 계산 오류: {err}")
            return _wrapped

        def p_restrain(v: Any, lo: Any, hi: Any) -> Any:
            _req_num(v, "restrain()"); _req_num(lo, "restrain()"); _req_num(hi, "restrain()")
            if lo > hi: raise LustRuntimeError("restrain(v, lo, hi)의 하한(lo)은 상한(hi)보다 클 수 없습니다.")
            return max(lo, min(hi, v))

        def p_roulette(a: Any, b: Any) -> int:
            if not (_is_int(a) and _is_int(b)): raise LustTypeError("roulette(a, b)에는 정수 2개가 필요합니다.")
            if a > b: raise LustRuntimeError("roulette(a, b)의 시작값은 끝값보다 클 수 없습니다.")
            return random.randint(a, b)

        def p_pick(seq: Any) -> Any:
            if not isinstance(seq, list): raise LustTypeError("pick()에는 리스트를 넘겨야 합니다.")
            snap = list(seq)
            if not snap: raise DryCollectionError("비어 있는 리스트에서는 아무것도 pick()할 수 없습니다.")
            return random.choice(snap)

        self._module_cache["std/pleasure"] = LustModule(
            "pleasure",
            {
                "PI": math.pi, "E": math.e, "GOLDEN_RATIO": (1.0 + math.sqrt(5.0)) / 2.0,
                "bare": LustBuiltin("pleasure.bare", _math_unary(abs, "bare()")),
                "root": LustBuiltin("pleasure.root", p_root),
                "escalate": LustBuiltin("pleasure.escalate", p_escalate),
                "floor_me": LustBuiltin("pleasure.floor_me", _math_unary(math.floor, "floor_me()")),
                "ceiling": LustBuiltin("pleasure.ceiling", _math_unary(math.ceil, "ceiling()")),
                "smooth": LustBuiltin("pleasure.smooth", p_smooth),
                "bottom": LustBuiltin("pleasure.bottom", lambda *a: _pleasure_agg(min, "bottom()", a)),
                "peak": LustBuiltin("pleasure.peak", lambda *a: _pleasure_agg(max, "peak()", a)),
                "restrain": LustBuiltin("pleasure.restrain", p_restrain),
                "wave": LustBuiltin("pleasure.wave", _math_unary(math.sin, "wave()")),
                "rhythm": LustBuiltin("pleasure.rhythm", _math_unary(math.cos, "rhythm()")),
                "whim": LustBuiltin("pleasure.whim", random.random),
                "roulette": LustBuiltin("pleasure.roulette", p_roulette),
                "pick": LustBuiltin("pleasure.pick", p_pick),
            },
            source="<std/pleasure>",
        )

        # --- std/afterglow ---
        def _dt_to_dict(dt: datetime.datetime) -> LustDict:
            try:
                epoch = dt.timestamp()
            except (OSError, OverflowError, ValueError):
                offset = (
                    dt.utcoffset()
                    if dt.tzinfo is not None
                    else (datetime.datetime.now().astimezone().utcoffset() or datetime.timedelta(0))
                )
                if offset is None:
                    offset = datetime.timedelta(0)
                epoch = (dt.replace(tzinfo=None) - datetime.datetime(1970, 1, 1) - offset).total_seconds()
            return LustDict({
                "year": dt.year, "month": dt.month, "day": dt.day,
                "hour": dt.hour, "minute": dt.minute, "second": dt.second,
                "weekday": dt.weekday(), "iso": dt.isoformat(timespec="seconds"), "epoch": epoch,
            })

        def _parse_dt(val: Any, fn_name: str) -> datetime.datetime:
            if _is_number(val):
                if isinstance(val, float) and not math.isfinite(val):
                    raise LustTypeError(f"{fn_name}에는 유한한 epoch 숫자 또는 ISO 문자열이 필요합니다.")
                try: return datetime.datetime.fromtimestamp(float(val))
                except (OverflowError, OSError, ValueError) as err: raise LustRuntimeError(f"{fn_name}: 유효하지 않은 타임스탬프입니다 ({err}).")
            if isinstance(val, str):
                text = val.strip()
                if text.endswith(("Z", "z")): text = text[:-1] + "+00:00"
                try: return datetime.datetime.fromisoformat(text)
                except ValueError as err: raise LustRuntimeError(f"{fn_name}: ISO 날짜/시각 문자열 파싱 실패 ({err}).")
            if isinstance(val, LustDict):
                iso = val.get("iso")
                if isinstance(iso, str):
                    return _parse_dt(iso, fn_name)
            raise LustTypeError(f"{fn_name}에는 epoch 숫자, ISO 문자열 또는 날짜 딕셔너리가 필요합니다.")

        def a_lingered(start_ms: Any) -> int:
            if not _is_number(start_ms): raise LustTypeError("afterglow.lingered_ms(start_ms)에는 숫자가 필요합니다.")
            return int(time.time() * 1000) - start_ms

        def a_dress_time(val: Any, fmt: Any = "%Y-%m-%d %H:%M:%S") -> str:
            if not isinstance(fmt, str): raise LustTypeError("afterglow.dress_time()의 서식(fmt)은 문자열이어야 합니다.")
            try: return _parse_dt(val, "afterglow.dress_time()").strftime(fmt)
            except ValueError as err: raise LustRuntimeError(f"afterglow.dress_time(): 잘못된 날짜 서식입니다 ({err}).")

        def a_read_time(text: Any, fmt: Any = None) -> LustDict:
            if not isinstance(text, str): raise LustTypeError("afterglow.read_time()의 첫 번째 인자는 문자열이어야 합니다.")
            if fmt is None: return _dt_to_dict(_parse_dt(text, "afterglow.read_time()"))
            if not isinstance(fmt, str): raise LustTypeError("afterglow.read_time()의 서식(fmt)은 문자열이거나 dry여야 합니다.")
            try: return _dt_to_dict(datetime.datetime.strptime(text, fmt))
            except ValueError as err: raise LustRuntimeError(f"afterglow.read_time(): 날짜 파싱 실패 ({err}).")

        def a_drift(val: Any, delta: Any) -> str:
            dt = _parse_dt(val, "afterglow.drift()")
            if not isinstance(delta, LustDict): raise LustTypeError("afterglow.drift()의 두 번째 인자는 딕셔너리여야 합니다.")
            allowed = {"weeks", "days", "hours", "minutes", "seconds", "milliseconds"}
            kw: dict[str, float] = {}
            for k, v in delta.items():
                if not isinstance(k, str) or k not in allowed:
                    raise LustTypeError(f"afterglow.drift(): 지원하지 않는 시간 단위 '{_safe_error_repr(k)}'입니다.")
                if not _is_number(v) or (isinstance(v, float) and not math.isfinite(v)):
                    raise LustTypeError(f"afterglow.drift(): '{k}' 값은 유한한 숫자여야 합니다.")
                try: fv = float(v)
                except OverflowError as err: raise LustRuntimeError(f"afterglow.drift(): 날짜 범위를 벗어났습니다 ({err}).")
                if not math.isfinite(fv):
                    raise LustRuntimeError("afterglow.drift(): 날짜 범위를 벗어났습니다.")
                kw[k] = fv
            try: shifted = dt + datetime.timedelta(**kw)
            except OverflowError as err: raise LustRuntimeError(f"afterglow.drift(): 날짜 범위를 벗어났습니다 ({err}).")
            spec = "seconds" if shifted.microsecond == 0 else ("milliseconds" if shifted.microsecond % 1000 == 0 else "microseconds")
            return shifted.isoformat(timespec=spec)

        def a_gap(a: Any, b: Any) -> LustDict:
            dt_a, dt_b = _parse_dt(a, "afterglow.gap()"), _parse_dt(b, "afterglow.gap()")
            if (dt_a.tzinfo is None) != (dt_b.tzinfo is None):
                local_tz = datetime.datetime.now().astimezone().tzinfo
                if dt_a.tzinfo is None: dt_a = dt_a.replace(tzinfo=local_tz)
                if dt_b.tzinfo is None: dt_b = dt_b.replace(tzinfo=local_tz)
            secs = (dt_a - dt_b).total_seconds()
            return LustDict({"seconds": secs, "minutes": secs / 60.0, "hours": secs / 3600.0, "days": secs / 86400.0})

        def a_mark_date(year: Any, month: Any, day: Any, hour: Any = 0, minute: Any = 0, second: Any = 0) -> LustDict:
            for label, v in (("year", year), ("month", month), ("day", day), ("hour", hour), ("minute", minute), ("second", second)):
                if not _is_int(v): raise LustTypeError(f"afterglow.mark_date(): '{label}'은(는) 정수여야 합니다.")
            try: return _dt_to_dict(datetime.datetime(year, month, day, hour, minute, second))
            except (ValueError, OverflowError) as err: raise LustRuntimeError(f"afterglow.mark_date(): 유효하지 않은 날짜입니다 ({err}).")

        self._module_cache["std/afterglow"] = LustModule(
            "afterglow",
            {
                "pulse": LustBuiltin("afterglow.pulse", time.time),
                "pulse_ms": LustBuiltin("afterglow.pulse_ms", lambda: int(time.time() * 1000)),
                "stamp": LustBuiltin("afterglow.stamp", lambda: datetime.datetime.now().isoformat(timespec="seconds")),
                "is_after_hours": LustBuiltin("afterglow.is_after_hours", lambda: (h := datetime.datetime.now().hour) >= 22 or h < 5),
                "lingered_ms": LustBuiltin("afterglow.lingered_ms", a_lingered),
                "moment": LustBuiltin("afterglow.moment", lambda: _dt_to_dict(datetime.datetime.now())),
                "world_moment": LustBuiltin("afterglow.world_moment", lambda: datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")),
                "dress_time": LustBuiltin("afterglow.dress_time", a_dress_time),
                "read_time": LustBuiltin("afterglow.read_time", a_read_time),
                "drift": LustBuiltin("afterglow.drift", a_drift),
                "gap": LustBuiltin("afterglow.gap", a_gap),
                "mark_date": LustBuiltin("afterglow.mark_date", a_mark_date),
            },
            source="<std/afterglow>",
        )

        # --- std/pillowtalk (murmur & decipher only) ---
        def _to_json(val: Any, seen: set[int]) -> Any:
            if val is None or isinstance(val, (bool, int, str)): return val
            if isinstance(val, float):
                if not math.isfinite(val): raise PillowtalkError("NaN 또는 Infinity는 JSON으로 직렬화할 수 없습니다.")
                return val
            if isinstance(val, (list, LustDict)):
                oid = id(val)
                if oid in seen: raise PillowtalkError("순환 참조가 있는 컬렉션은 JSON으로 직렬화할 수 없습니다.")
                seen.add(oid)
                try:
                    if isinstance(val, list): return [_to_json(x, seen) for x in list(val)]
                    out: dict[str, Any] = {}
                    for k, v in val.items():
                        if not isinstance(k, str):
                            raise PillowtalkError(f"JSON 객체의 키는 문자열(String)이어야 합니다 (현재 키 타입: {lust_type_name(k)}).")
                        out[k] = _to_json(v, seen)
                    return out
                finally:
                    seen.discard(oid)
            raise PillowtalkError(f"JSON으로 직렬화할 수 없는 타입입니다: {lust_type_name(val)}.")

        def _from_json(val: Any) -> Any:
            if isinstance(val, dict): return LustDict((k, _from_json(v)) for k, v in val.items())
            if isinstance(val, list): return LustList(_from_json(x) for x in val)
            return val

        def pt_murmur(value: Any, indent: Any = None, sort_keys: Any = False) -> str:
            if indent is not None and not (_is_int(indent) and indent >= 0):
                raise LustTypeError("pillowtalk.murmur()의 indent는 0 이상의 정수이거나 dry여야 합니다.")
            if indent is not None and indent > 64:
                raise PillowtalkError("pillowtalk.murmur()의 indent는 64 이하의 정수여야 합니다.")
            try:
                return json.dumps(_to_json(value, set()), ensure_ascii=False, indent=indent, sort_keys=is_truthy(sort_keys), allow_nan=False)
            except RecursionError:
                raise PillowtalkError("JSON 중첩 깊이가 허용 한도를 초과했습니다.") from None
            except (TypeError, ValueError, OverflowError, MemoryError) as err:
                raise PillowtalkError(f"JSON 직렬화 실패: {err}")

        def pt_decipher(text: Any) -> Any:
            if not isinstance(text, str): raise LustTypeError("pillowtalk.decipher()에는 JSON 문자열이 필요합니다.")
            def _bad_const(tok: str) -> Any: raise PillowtalkError(f"표준 JSON에서 허용되지 않는 상수입니다: '{tok}'")
            def _parse_f(tok: str) -> float:
                v = float(tok)
                if not math.isfinite(v): raise PillowtalkError(f"표준 JSON에서 허용 범위를 벗어난 부동소수점입니다: '{tok}'")
                return v
            try:
                return _from_json(json.loads(text, parse_constant=_bad_const, parse_float=_parse_f))
            except PillowtalkError:
                raise
            except RecursionError:
                raise PillowtalkError("JSON 중첩 깊이가 허용 한도를 초과했습니다.") from None
            except ValueError as err:
                raise PillowtalkError(f"JSON 파싱 실패: {err}")

        self._module_cache["std/pillowtalk"] = LustModule(
            "pillowtalk",
            {"murmur": LustBuiltin("pillowtalk.murmur", pt_murmur), "decipher": LustBuiltin("pillowtalk.decipher", pt_decipher)},
            source="<std/pillowtalk>",
        )

        # --- std/chamber ---
        def _require_env_name(name: Any, fn_name: str) -> str:
            if not isinstance(name, str) or not name:
                raise LustTypeError(f"chamber.{fn_name}()의 환경변수 이름은 비어 있지 않은 문자열이어야 합니다.")
            return name

        def c_scent(name: Any, default: Any = None) -> Any:
            return os.environ.get(_require_env_name(name, "scent"), default)

        def c_infuse(name: Any, value: Any) -> str:
            key = _require_env_name(name, "infuse_scent")
            if not isinstance(value, str): raise LustTypeError("chamber.infuse_scent()의 값은 문자열이어야 합니다.")
            try:
                os.environ[key] = value
            except ValueError as err:
                raise LustRuntimeError(f"chamber.infuse_scent(): 유효하지 않은 환경변수 이름 또는 값입니다 ({err}).")
            return value

        def c_clear(name: Any) -> bool:
            return os.environ.pop(_require_env_name(name, "clear_scent"), None) is not None

        def c_bed() -> str:
            if self.single_thread or sys.platform == "emscripten": return "web"
            sys_name = platform.system().lower()
            return "macos" if sys_name == "darwin" else (sys_name or sys.platform)

        def c_retreat(code: Any = 0) -> None:
            if not _is_int(code) or not (0 <= code <= 255):
                raise LustTypeError("chamber.retreat(code)에는 0~255 사이의 정수 종료 코드가 필요합니다.")
            raise LustExit(code)

        def c_safewords() -> LustDict:
            return LustDict({"max_thrust": self.max_thrust, "max_depth": self.max_depth, "max_range": self.max_range})

        def c_set_safewords(cfg: Any) -> LustDict:
            if not isinstance(cfg, LustDict):
                raise LustTypeError("chamber.set_safewords()에는 딕셔너리({max_thrust, max_depth, max_range})가 필요합니다.")
            nt = nr = nd = None
            for k, v in cfg.items():
                if k == "max_thrust":
                    if v is None: nt = 0
                    elif _is_int(v) and v >= 0: nt = v
                    else: raise LustTypeError("max_thrust는 0 이상의 정수 또는 dry(무제한)여야 합니다.")
                elif k == "max_range":
                    if v is None: nr = 0
                    elif _is_int(v) and v >= 0: nr = v
                    else: raise LustTypeError("max_range는 0 이상의 정수 또는 dry(무제한)여야 합니다.")
                elif k == "max_depth":
                    if _is_int(v) and 1 <= v <= self.MAX_ALLOWED_CALL_DEPTH: nd = v
                    else: raise LustTypeError(f"max_depth는 1 이상 {self.MAX_ALLOWED_CALL_DEPTH} 이하의 정수여야 합니다.")
                else:
                    raise LustTypeError(f"알 수 없는 실행 상한 설정 키입니다: '{_safe_error_repr(k)}' (max_thrust, max_depth, max_range 지원).")
            if nt is not None: self.max_thrust = nt
            if nr is not None: self.max_range = nr
            if nd is not None:
                self.max_depth = nd
                self._apply_call_depth_limit(nd)
            return c_safewords()

        self._module_cache["std/chamber"] = LustModule(
            "chamber",
            {
                "whispers": LustBuiltin("chamber.whispers", lambda: LustList(self.script_args)),
                "entry_letter": LustBuiltin("chamber.entry_letter", lambda: self.main_script_path),
                "scent": LustBuiltin("chamber.scent", c_scent),
                "all_scents": LustBuiltin("chamber.all_scents", lambda: LustDict(os.environ.copy().items())),
                "infuse_scent": LustBuiltin("chamber.infuse_scent", c_infuse),
                "clear_scent": LustBuiltin("chamber.clear_scent", c_clear),
                "bed": LustBuiltin("chamber.bed", c_bed),
                "edition": LustBuiltin("chamber.edition", lambda: __version__),
                "is_host": LustBuiltin("chamber.is_host", lambda: self._tls.module_depth == 0),
                "retreat": LustBuiltin("chamber.retreat", c_retreat),
                "safewords": LustBuiltin("chamber.safewords", c_safewords),
                "set_safewords": LustBuiltin("chamber.set_safewords", c_set_safewords),
            },
            source="<std/chamber>",
        )

    def _attach_error_context(self, err: LustRuntimeError, line: Optional[int]) -> LustRuntimeError:
        if err._is_blindfolded:
            return err
        if err.line is None:
            err.line = line
        if err.file is None:
            err.file = self._current_exec_file()
        if not err.trace:
            trace = [CallFrame(f.name, f.file, f.line) for f in self._tls.frame_stack]
            if trace and err.line is not None and trace[-1].line is None:
                trace[-1].line = err.line
            err.trace = trace
        return err

    def run_source(self, source: str, filename: str | Path = "<main>", *, interactive: bool = False) -> Any:
        stmts = check_syntax(source, interactive=interactive)
        self._tls.file_stack.append(filename)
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
                raise LustRuntimeError("실행할 메인 블록(foreplay { ... } aftercare)이 없습니다.")
            for stmt in stmts:
                if isinstance(stmt, ForeplayStmt):
                    continue
                cur_line = getattr(stmt, "line", None)
                self.exec_stmt(stmt, self.global_env)
            cur_line = foreplay_stmt.line
            return self.exec_stmt(foreplay_stmt, self.global_env)
        except LustRuntimeError as err:
            raise self._attach_error_context(err, err.line if err.line is not None else cur_line)
        except RecursionError:
            raise self._attach_error_context(
                OverstimulatedError("호출 또는 표현식 중첩 깊이가 파이썬 실행 한도를 초과했습니다."),
                cur_line,
            ) from None
        finally:
            self._tls.file_stack.pop()

    def run_file(self, path: str | Path) -> Any:
        resolved = Path(path).resolve()
        resolved_str = str(resolved)
        if self.main_script_path is None:
            self.main_script_path = resolved_str
        source = resolved.read_text(encoding="utf-8-sig")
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
                            f"로직이 끝나지 않았는데 너무 일찍 climax를 호출했습니다 (line {next_line} 이후 도달 불가).",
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
                "foreplay 블록 끝에 aftercare가 누락되었습니다. 끝났으면 애프터케어까지 확실히 하세요.",
            )

    def exec_stmt(self, stmt: Any, env: Environment) -> Any:
        if isinstance(stmt, ForeplayStmt):
            try:
                self.exec_block(stmt.body, env, reuse_env=env.is_root_scope)
                return 0
            except _ClimaxSignal as sig:
                code = sig.value if sig.has_value else 0
                if not _is_int(code) or not (0 <= code <= 255):
                    err_line = sig.line if sig.line is not None else stmt.line
                    raise self._attach_error_context(
                        LustTypeError("foreplay의 climax 종료 코드는 0~255 사이의 정수여야 합니다.", err_line),
                        err_line,
                    ) from None
                if code != 0:
                    raise LustExit(code)
                return 0
            finally:
                self._warn_if_no_aftercare(stmt)
        if isinstance(stmt, VarDeclStmt):
            env.define(stmt.name, self.eval_expr(stmt.value, env) if stmt.value is not None else None, is_const=stmt.is_const, line=stmt.line)
        elif isinstance(stmt, AssignStmt):
            self._assign_target(stmt.target, self.eval_expr(stmt.value, env), env, stmt.line)
        elif isinstance(stmt, CompoundAssignStmt):
            self._exec_compound_assign(stmt, env)
        elif isinstance(stmt, PostfixMutateStmt):
            self._exec_postfix_mutate(stmt, env)
        elif isinstance(stmt, ExprStmt):
            return self.eval_expr(stmt.expr, env)
        elif isinstance(stmt, TeaseStmt):
            if is_truthy(self.eval_expr(stmt.condition, env)):
                return self.exec_block(stmt.then_body, env)
            if stmt.else_body is not None:
                return self.exec_block(stmt.else_body, env)
        elif isinstance(stmt, FantasyStmt):
            subject = self.eval_expr(stmt.subject, env)
            for branch in stmt.scenes:
                if any(_lust_equal(subject, self.eval_expr(c, env)) for c in branch.values):
                    return self.exec_block(branch.body, env)
            if stmt.default_body is not None:
                return self.exec_block(stmt.default_body, env)
        elif isinstance(stmt, ThrustStmt):
            iterations = 0
            while is_truthy(self.eval_expr(stmt.condition, env)):
                iterations += 1
                if self.max_thrust > 0 and iterations > self.max_thrust:
                    raise self._attach_error_context(
                        IgnoredSafewordError(f"thrust 루프가 {self.max_thrust}회를 초과하여 강제 중단되었습니다.", stmt.line),
                        stmt.line,
                    )
                try:
                    self.exec_block(stmt.body, env)
                except _DeeperSignal:
                    continue
                except _SafewordSignal:
                    break
        elif isinstance(stmt, CaressStmt):
            probe_env = Environment(parent=env)
            probe_env.check_definable(stmt.first_var, stmt.line)
            if stmt.second_var is not None:
                probe_env.check_definable(stmt.second_var, stmt.line)
            for entry in self._iter_caress_entries(stmt, env):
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
        elif isinstance(stmt, DeeperStmt):
            raise _DeeperSignal()
        elif isinstance(stmt, SafewordStmt):
            raise _SafewordSignal()
        elif isinstance(stmt, PositionDecl):
            fn = LustFunction(
                stmt.name, stmt.params, stmt.body, True, env,
                gag=stmt.gag, blindfold=stmt.blindfold,
                source_file=self._current_exec_file(),
                enclosing_class=self._current_class(),
                source_path=self._current_file_path(),
            )
            env.define(stmt.name, fn, line=stmt.line)
        elif isinstance(stmt, ContractDecl):
            env.define(stmt.name, LustContract(stmt.name, stmt.methods), line=stmt.line)
        elif isinstance(stmt, RoleDecl):
            self._exec_role_decl(stmt, env)
        elif isinstance(stmt, LockedDeclStmt):
            self.exec_stmt(stmt.decl, env)
        elif isinstance(stmt, InviteStmt):
            mod = self._load_module(stmt.module_path, stmt.line)
            alias = stmt.alias if stmt.alias is not None else mod.name
            if not alias.isidentifier() or alias in KEYWORDS:
                raise ModuleInviteError(
                    f"모듈 이름 '{alias}'를 식별자로 사용할 수 없습니다. 'invite \"{stmt.module_path}\" as 별칭'으로 지정하세요.",
                    stmt.line,
                )
            env.define(alias, mod, is_const=True, line=stmt.line)
        elif isinstance(stmt, FromInviteStmt):
            mod = self._load_module(stmt.module_path, stmt.line)
            for orig, bind in stmt.items:
                if mod.is_private(orig):
                    raise BoundaryViolationError(
                        f"모듈 '{mod.name}'의 비공개(locked) 멤버 '{orig}'는 from invite로 가져올 수 없습니다.", stmt.line
                    )
                if not mod.has_attr(orig):
                    raise ModuleInviteError(f"모듈 '{mod.name}'에 '{orig}' 멤버가 없어 invite할 수 없습니다.", stmt.line)
                env.define(bind, mod.get_attr(orig, stmt.line), line=stmt.line)
        elif isinstance(stmt, ClimaxStmt):
            has_val = stmt.value is not None
            raise _ClimaxSignal(self.eval_expr(stmt.value, env) if has_val else None, stmt.line, has_value=has_val)
        elif isinstance(stmt, BegPunishStmt):
            self._exec_beg_punish(stmt, env)
        elif isinstance(stmt, SpankStmt):
            self._exec_spank(stmt, env)
        else:
            raise LustRuntimeError(f"알 수 없는 문장입니다: {type(stmt).__name__}", getattr(stmt, "line", None))
        return None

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
        for stmt in stmts:
            if isinstance(stmt, ForeplayStmt):
                continue
            before = set(mod_env.cells)
            self.exec_stmt(stmt, mod_env)
            bound = set(self._stmt_bound_names(stmt)) | (set(mod_env.cells) - before)
            if isinstance(stmt, LockedDeclStmt):
                private_names.update(bound)
            else:
                private_names.difference_update(bound)

    def _load_module(self, raw_path: str, line: int) -> LustModule:
        if not raw_path or not raw_path.strip():
            raise ModuleInviteError("모듈 경로가 비어 있습니다.", line)
        with self._module_lock:
            if raw_path in self._module_cache:
                return self._module_cache[raw_path]

        fstack = self._tls.file_stack
        base_dir = fstack[-1].parent if (fstack and isinstance(fstack[-1], Path)) else Path.cwd()
        cand = Path(raw_path)
        if not cand.is_absolute():
            cand = base_dir / cand
        if not cand.is_file() and cand.suffix != ".lx" and cand.name:
            with_ext = cand.parent / (cand.name + ".lx")
            if with_ext.is_file():
                cand = with_ext
        if not cand.exists() or not cand.is_file():
            raise ModuleInviteError(f"모듈을 찾을 수 없습니다: '{raw_path}' (탐색 경로: {cand})", line)

        resolved_path = cand.resolve()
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
                            raise CircularInviteError(f"순환 모듈 invite가 감지되었습니다: '{cand.name}'", line)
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
                            f"모듈 '{cand.name}' 로딩 대기 중 순환 참조 또는 교착 상태가 감지되었습니다.", line
                        )
                finally:
                    with self._module_lock:
                        self._module_waiters.pop(tid, None)

        fstack.append(resolved_path)
        caller_frame, prev_caller_line = self._push_frame(f"<module {cand.stem}>", cand.name, None, line)
        prev_depth = self._tls.module_depth
        self._tls.module_depth = prev_depth + 1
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
            raise ModuleInviteError(f"모듈 '{cand.name}' 문법 오류: {err.format_summary()}", line) from None
        except LustRuntimeError as err:
            raise self._attach_error_context(err, err.line if err.line is not None else line)
        except RecursionError:
            raise self._attach_error_context(
                OverstimulatedError("호출 또는 표현식 중첩 깊이가 파이썬 실행 한도를 초과했습니다."), line
            ) from None
        except (OSError, UnicodeDecodeError) as err:
            raise ModuleInviteError(f"모듈 읽기 실패 ('{raw_path}'): {err}", line)
        finally:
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
            raise TooDeepError(f"너무 깊게 찔러서 인덱스를 벗어났습니다: {_safe_error_repr(idx)} (현재 깊이: {len(container)})", line)

    @staticmethod
    def _list_set(container: LustList, idx: int, val: Any, line: int) -> None:
        try:
            container[idx] = val
        except (IndexError, OverflowError):
            raise TooDeepError(f"너무 깊게 찔러서 인덱스를 벗어났습니다: {_safe_error_repr(idx)} (현재 깊이: {len(container)})", line)

    @staticmethod
    def _param_arity(params: list[ParamSpec]) -> tuple[int, int]:
        return sum(1 for p in params if p.default is None), len(params)

    def _exec_role_decl(self, stmt: RoleDecl, env: Environment) -> None:
        if stmt.name in RESERVED_GLOBAL_TYPE_NAMES:
            raise ChastityViolationError(
                f"내장 타입 또는 예외 타입 이름 '{stmt.name}'은(는) role 이름으로 사용할 수 없습니다.",
                stmt.line,
            )
        parent_role: Optional[LustRole] = None
        if stmt.parent_name is not None:
            candidate = self.eval_expr(stmt.parent_expr, env)
            if not isinstance(candidate, LustRole):
                raise LustTypeError(f"'{stmt.parent_name}'은(는) 상속 가능한 dom role이 아닙니다.", stmt.line)
            if not candidate.is_dom:
                raise LustTypeError(
                    f"일반 role '{stmt.parent_name}'은(는) 상속할 수 없습니다. 상위 클래스는 'dom role'로 선언하세요.", stmt.line
                )
            parent_role = candidate

        contracts: list[LustContract] = []
        for cname, cexpr in zip(stmt.contracts, stmt.contract_exprs):
            c_obj = self.eval_expr(cexpr, env)
            if not isinstance(c_obj, LustContract):
                raise LustTypeError(f"'{cname}'은(는) 복종 가능한 contract가 아닙니다.", stmt.line)
            contracts.append(c_obj)

        inst_fields = [f for f in stmt.fields if not f.is_static]
        static_fields = [f for f in stmt.fields if f.is_static]
        seen_inst_fields: dict[str, RoleFieldDecl] = {}
        for fd in inst_fields:
            fd_line = fd.line
            prev_fd = seen_inst_fields.get(fd.name)
            if prev_fd is not None:
                if prev_fd.is_const:
                    raise ChastityViolationError(f"잠겨 있는 상수 필드 '{stmt.name}.{fd.name}'을(를) 다시 선언하여 덮어쓸 수 없습니다.", fd_line)
            if parent_role is not None and fd.visibility != "locked":
                for anc in parent_role.lineage():
                    for pfd in anc.field_decls:
                        if not pfd.is_static and pfd.visibility != "locked" and pfd.name == fd.name and pfd.is_const:
                            raise ChastityViolationError(f"잠겨 있는 상수 필드 '{anc.name}.{fd.name}'을(를) 하위 role에서 재선언할 수 없습니다.", fd_line)
            seen_inst_fields[fd.name] = fd
        seen_static_fields: dict[str, RoleFieldDecl] = {}
        for fd in static_fields:
            fd_line = fd.line
            prev_fd = seen_static_fields.get(fd.name)
            if prev_fd is not None:
                if prev_fd.is_const:
                    raise ChastityViolationError(f"잠겨 있는 freeuse 상수 필드 '{stmt.name}.{fd.name}'을(를) 다시 선언하여 덮어쓸 수 없습니다.", fd_line)
            if parent_role is not None and fd.visibility != "locked":
                p_sf = parent_role.find_inheritable_static_field(fd.name)
                if p_sf is not None and p_sf.cell.is_const:
                    raise ChastityViolationError(f"잠겨 있는 freeuse 상수 필드 '{p_sf.owner.name}.{fd.name}'을(를) 하위 role에서 재선언할 수 없습니다.", fd_line)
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
                    raise LustTypeError("moan_as()는 exposed(공개) 메서드로 선언해야 합니다.", md.line)
                if self._param_arity(md.params)[0] > 0:
                    raise LustTypeError(f"moan_as()는 필수 매개변수 없이 호출될 수 있어야 합니다 ('{stmt.name}.moan_as').", md.line)
            fn = LustFunction(
                md.name, md.params, md.body, True, env, gag=md.gag, blindfold=md.blindfold,
                source_file=self._current_exec_file(),
                source_path=self._current_file_path(),
            )
            if md.is_static:
                if md.name in role_obj.methods:
                    raise DisobedienceError(
                        f"role '{stmt.name}'에 같은 이름의 인스턴스 메서드와 freeuse(정적) 메서드 '{md.name}'를 함께 선언할 수 없습니다.",
                        md.line,
                    )
                if parent_role is not None and parent_role.find_inheritable_method(md.name) is not None:
                    raise DisobedienceError(
                        f"상위 dom의 인스턴스 메서드 '{md.name}'와 같은 이름의 freeuse(정적) 메서드를 선언할 수 없습니다.",
                        md.line,
                    )
                p_st = parent_role.find_inheritable_static_method(md.name) if (parent_role and md.visibility != "locked") else None
                acc_owner = (p_st.access_owner or p_st.owner_class) if p_st is not None else role_obj
                role_obj.static_methods[md.name] = RoleMethod(fn, md.visibility, role_obj, acc_owner)
                continue
            if md.name in role_obj.static_methods:
                raise DisobedienceError(
                    f"role '{stmt.name}'에 같은 이름의 freeuse(정적) 메서드와 인스턴스 메서드 '{md.name}'를 함께 선언할 수 없습니다.",
                    md.line,
                )
            if parent_role is not None and parent_role.find_inheritable_static_method(md.name) is not None:
                raise DisobedienceError(
                    f"상위 dom의 freeuse(정적) 메서드 '{md.name}'와 같은 이름의 인스턴스 메서드를 선언할 수 없습니다.",
                    md.line,
                )
            p_m = parent_role.find_inheritable_method(md.name) if parent_role is not None else None
            if md.is_override:
                if md.visibility == "locked":
                    raise DisobedienceError(f"locked(비공개) 메서드 '{stmt.name}.{md.name}'에는 obey를 사용할 수 없습니다.", md.line)
                if p_m is None:
                    raise DisobedienceError(
                        f"'{stmt.name}.{md.name}'에 obey를 선언했지만 상위 dom 클래스에 오버라이드할 수 있는 메서드가 없습니다.", md.line
                    )
            acc_owner = (p_m.access_owner or p_m.owner_class) if (md.visibility != "locked" and p_m is not None) else role_obj
            role_obj.methods[md.name] = RoleMethod(fn, md.visibility, role_obj, acc_owner)

        for contract in role_obj.all_contracts():
            for sig in contract.methods:
                found = role_obj.find_inheritable_method(sig.name)
                if found is None or found.visibility != "exposed":
                    if found is None and role_obj.find_method(sig.name) is None:
                        raise ContractBreachError(
                            f"role '{stmt.name}'이(가) contract '{contract.name}'의 필수 메서드 '{sig.name}'를 구현하지 않았습니다.", stmt.line
                        )
                    raise ContractBreachError(
                        f"contract '{contract.name}'의 규약 메서드 '{sig.name}'는 exposed(공개)로 구현해야 합니다.", stmt.line
                    )
                sig_min, sig_max = self._param_arity(sig.params)
                impl_min, impl_max = self._param_arity(found.fn.params)
                if not (impl_min <= sig_min and impl_max >= sig_max):
                    raise ContractBreachError(
                        f"contract '{contract.name}'의 '{sig.name}'은(는) 매개변수 {len(sig.params)}개 규약과 호환되지 않습니다 (구현: {len(found.fn.params)}개).",
                        stmt.line,
                    )

        env.check_definable(stmt.name, stmt.line)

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

        env.define(stmt.name, role_obj, line=stmt.line)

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
            raise LustTypeError("role 또는 인스턴스의 필드에만 대입할 수 있습니다.", line)
        if isinstance(target, IndexExpr):
            container = self.eval_expr(target.obj, env)
            idx = self.eval_expr(target.index, env)
            if isinstance(container, LustList):
                if not _is_int(idx):
                    raise LustTypeError("리스트 인덱스는 정수여야 합니다.", line)
                self._write_index_slot(container, idx, val, line)
                return
            if isinstance(container, LustDict):
                self._write_index_slot(container, ensure_dict_key(idx, line), val, line)
                return
        raise LustTypeError("인덱스 대입은 리스트 또는 딕셔너리에만 가능합니다.", line)

    def _mutate_index(self, target: IndexExpr, env: Environment, line: int, fn: Callable[[Any], Any]) -> None:
        container = self.eval_expr(target.obj, env)
        idx = self.eval_expr(target.index, env)
        if isinstance(container, LustList):
            if not _is_int(idx):
                raise LustTypeError("리스트 인덱스는 정수여야 합니다.", line)
            container.ensure_uncollared(line)
            cur = self._list_get(container, idx, line)
            self._write_index_slot(container, idx, fn(cur), line)
            return
        if isinstance(container, LustDict):
            key = ensure_dict_key(idx, line)
            cur = container.get_required(key, line, check_uncollared=True)
            self._write_index_slot(container, key, fn(cur), line)
            return
        raise LustTypeError("인덱스 변경은 리스트 또는 딕셔너리에만 가능합니다.", line)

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
            raise LustTypeError("role 또는 인스턴스의 필드에만 변경 연산을 적용할 수 있습니다.", line)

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
                raise LustTypeError(f"'{stmt.op}'는 숫자 {label}에만 사용할 수 있습니다.", stmt.line)
            return cur + delta

        if isinstance(stmt.target, VarExpr):
            env.mutate(stmt.target.name, lambda cur: _inc(cur, "변수"), stmt.line)
        elif isinstance(stmt.target, IndexExpr):
            self._mutate_index(stmt.target, env, stmt.line, lambda cur: _inc(cur, "요소"))
        elif isinstance(stmt.target, MemberExpr):
            self._mutate_member(stmt.target, env, stmt.line, lambda cur: _inc(cur, "필드"))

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
                    f"caress 반복 대상은 List, Dict, Harem, String 또는 범위여야 합니다 (전달: {lust_type_name(target)}).", stmt.line
                )
        for idx, val in enumerate(seq):
            yield (val,) if stmt.second_var is None else (idx, val)

    def _exec_beg_punish(self, stmt: BegPunishStmt, env: Environment) -> None:
        try:
            try:
                try:
                    self.exec_block(stmt.try_body, env)
                except RecursionError:
                    raise OverstimulatedError("호출 또는 표현식 중첩 깊이가 파이썬 실행 한도를 초과했습니다.", stmt.line) from None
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
                            raise LustTypeError(f"punish 대상 '{name}'은(는) 유효한 예외 타입(ErrorType)이 아닙니다.", clause.line)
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
                    LustRuntimeError("단독 'spank'는 punish 블록 내부에서만 사용할 수 있습니다.", stmt.line), stmt.line
                )
            raise self._tls.active_errors[-1]
        val = self.eval_expr(stmt.value, env)
        if isinstance(val, LustScar):
            raise val._exc
        raise self._attach_error_context(SpankError(format_lust_value(val, _line=stmt.line), stmt.line), stmt.line)

    # --- Expressions ---

    def eval_expr(self, expr: Any, env: Environment) -> Any:
        if isinstance(expr, LiteralExpr): return expr.value
        if isinstance(expr, VarExpr): return env.get(expr.name, expr.line)
        if isinstance(expr, MoanStringExpr):
            return "".join(
                p if k == "lit" else format_lust_value(self.eval_expr(p, env), _line=getattr(p, "line", expr.line))
                for k, p in expr.parts
            )
        if isinstance(expr, ListExpr):
            return LustList(self.eval_expr(el, env) for el in expr.elements)
        if isinstance(expr, DictExpr):
            d = LustDict()
            for k_e, v_e in expr.entries:
                d[ensure_dict_key(self.eval_expr(k_e, env), getattr(k_e, "line", expr.line))] = self.eval_expr(v_e, env)
            return d
        if isinstance(expr, OneNightExpr):
            return LustFunction("<one_night>", expr.params, expr.body, expr.is_block, env, source_file=self._current_exec_file(), enclosing_class=self._current_class(), source_path=self._current_file_path())
        if isinstance(expr, UnaryExpr):
            val = self.eval_expr(expr.operand, env)
            if expr.op == "not": return not is_truthy(val)
            if expr.op in ("+", "-"):
                if not _is_number(val):
                    raise LustTypeError(f"단항 '{expr.op}' 연산자는 숫자에만 사용할 수 있습니다.", expr.line)
                return +val if expr.op == "+" else -val
            if expr.op == "~":
                if not _is_int(val):
                    raise LustTypeError("비트 NOT('~') 연산자는 정수에만 사용할 수 있습니다.", expr.line)
                return ~val
        if isinstance(expr, TernaryExpr):
            return self.eval_expr(expr.true_expr if is_truthy(self.eval_expr(expr.condition, env)) else expr.false_expr, env)
        if isinstance(expr, FitsExpr):
            val = self.eval_expr(expr.expr, env)
            target = self.eval_expr(expr.target, env)
            if isinstance(target, LustType): return target.matches(val)
            if isinstance(target, LustErrorType): return isinstance(val, LustScar) and val.matches_type(target)
            if isinstance(target, LustRole): return isinstance(val, LustInstance) and val.role.is_sub_of(target)
            if isinstance(target, LustContract): return isinstance(val, LustInstance) and target in val.role.all_contracts()
            raise LustTypeError("fits 오른쪽에는 내장 타입(Type), 예외 타입(ErrorType), role 또는 contract만 올 수 있습니다.", expr.line)
        if isinstance(expr, BinaryExpr):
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
        if isinstance(expr, RangeExpr):
            return LustList(self._eval_range_obj(expr, env, check_limit=True))
        if isinstance(expr, CastExpr):
            return self._eval_cast(self.eval_expr(expr.expr, env), expr.target_type, expr.line)
        if isinstance(expr, MemberExpr):
            return self._eval_member(self.eval_expr(expr.obj, env), expr.attr, expr.line)
        if isinstance(expr, IndexExpr):
            return self._eval_index(self.eval_expr(expr.obj, env), self.eval_expr(expr.index, env), expr.line)
        if isinstance(expr, CallExpr):
            callee = self.eval_expr(expr.callee, env)
            pos_args: list[Any] = []
            kw_args: dict[str, Any] = {}
            for arg in expr.args:
                if isinstance(arg, KeywordArg):
                    if arg.name in kw_args:
                        raise LustTypeError(f"키워드 인자 '{arg.name}'가 중복 전달되었습니다.", arg.line)
                    kw_args[arg.name] = self.eval_expr(arg.value, env)
                else:
                    pos_args.append(self.eval_expr(arg, env))
            return self.call_function(callee, pos_args, expr.line, kwargs=kw_args)
        raise LustRuntimeError(f"알 수 없는 표현식입니다: {type(expr).__name__}", getattr(expr, "line", None))

    @staticmethod
    def _container_contains(
        container: Any,
        needle: Any,
        *,
        line: Optional[int] = None,
        str_err_msg: str = "holds()의 인자는 문자열(String)이어야 합니다.",
    ) -> bool:
        if isinstance(container, list):
            return any(_lust_equal(x, needle) for x in list(container))
        if isinstance(container, LustDict):
            try:
                return ensure_dict_key(needle, line) in container
            except TabooKeyError:
                return False
        if isinstance(container, LustHarem):
            return needle in container
        if isinstance(container, str):
            if not isinstance(needle, str):
                raise LustTypeError(str_err_msg, line)
            return needle in container
        if isinstance(container, LustScar):
            if not isinstance(needle, str):
                raise LustTypeError(str_err_msg, line)
            return needle in container.summary
        raise LustTypeError(
            f"'in' 연산은 List, Dict, Harem, String 또는 Scar에만 사용할 수 있습니다 (전달: {lust_type_name(container)}).", line
        )

    def _eval_in(self, left: Any, right: Any, line: int) -> bool:
        return self._container_contains(
            right,
            left,
            line=line,
            str_err_msg="문자열 대상 'in' 연산의 왼쪽 피연산자는 문자열(String)이어야 합니다.",
        )

    def _eval_range_obj(self, expr: RangeExpr, env: Environment, *, check_limit: bool) -> range:
        start = self.eval_expr(expr.start, env)
        end = self.eval_expr(expr.end, env)
        step = self.eval_expr(expr.step, env) if expr.step is not None else 1
        if not _is_int(start): raise LustTypeError("범위 시작값은 정수여야 합니다.", expr.line)
        if not _is_int(end): raise LustTypeError("범위 끝값은 정수여야 합니다.", expr.line)
        if not _is_int(step): raise LustTypeError("범위 보폭(pace)은 정수여야 합니다.", expr.line)
        if step == 0: raise LustRuntimeError("범위 보폭(pace)은 0이 될 수 없습니다.", expr.line)
        stop = (end + 1 if step > 0 else end - 1) if expr.inclusive else end
        if check_limit and self.max_range > 0:
            count = 0 if ((step > 0 and start >= stop) or (step < 0 and start <= stop)) else (abs(stop - start) - 1) // abs(step) + 1
            if count > self.max_range:
                c_str = str(count) if count.bit_length() < 14000 else "(초대형)"
                raise RangeLimitError(f"범위가 너무 깊습니다: {c_str}개 (최대 {self.max_range}개까지 허용).", expr.line)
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
                except OverflowError: raise LustRuntimeError("수치 연산 결과가 허용 범위를 초과했습니다.", line)
            raise LustTypeError("더하기(+)는 같은 타입(숫자/문자열/리스트)끼리만 가능합니다.", line)
        if op in ("<", "<=", ">", ">="):
            if (_is_number(left) and _is_number(right)) or (isinstance(left, str) and isinstance(right, str)):
                return left < right if op == "<" else left <= right if op == "<=" else left > right if op == ">" else left >= right
            raise LustTypeError(f"연산자 '{op}'는 숫자끼리 또는 문자열끼리만 사용할 수 있습니다.", line)
        if op in ("&", "|", "^", "<<", ">>"):
            if not (_is_int(left) and _is_int(right)):
                raise LustTypeError(f"비트 연산자 '{op}'는 정수(Number)끼리만 사용할 수 있습니다.", line)
            if op == "&": return left & right
            if op == "|": return left | right
            if op == "^": return left ^ right
            if right < 0: raise LustRuntimeError(f"비트 시프트('{op}') 횟수는 음수일 수 없습니다.", line)
            if op == "<<":
                if left != 0 and (right > self.MAX_BIT_LIMIT or left.bit_length() + right > self.MAX_BIT_LIMIT):
                    raise LustRuntimeError("비트 시프트 결과가 허용 한도(100,000비트)를 초과했습니다.", line)
                return left << right
            return left >> right
        if op in ("-", "*", "/", "~/", "%", "**"):
            if not (_is_number(left) and _is_number(right)):
                raise LustTypeError(f"연산자 '{op}'는 숫자끼리만 사용할 수 있습니다.", line)
            try:
                if op == "-": return left - right
                if op == "*": return left * right
                if op in ("/", "~/", "%") and right == 0:
                    raise LustRuntimeError("0으로 나머지를 구할 수 없습니다." if op == "%" else "0으로 나눌 수 없습니다.", line)
                if op == "/": return left / right
                if op == "~/": return left // right
                if op == "%": return left % right
                if isinstance(left, int) and isinstance(right, int) and right > 0 and abs(left) >= 2 and right * abs(left).bit_length() > self.MAX_BIT_LIMIT:
                    raise LustRuntimeError("거듭제곱 결과가 허용 한도를 초과했습니다.", line)
                try:
                    res = left ** right
                except ZeroDivisionError:
                    raise LustRuntimeError("0을 음수 거듭제곱할 수 없습니다.", line)
                if isinstance(res, complex):
                    raise LustRuntimeError("음수의 실수 거듭제곱(복소수)은 지원하지 않습니다.", line)
                return res
            except (OverflowError, MemoryError):
                raise LustRuntimeError("수치 연산 결과가 허용 범위를 초과했습니다.", line)
        raise LustRuntimeError(f"지원하지 않는 연산자입니다: '{op}'", line)

    def _eval_cast(self, val: Any, target: str, line: Optional[int]) -> Any:
        if target == "String": return format_lust_value(val, _line=line)
        if target == "Bool": return is_truthy(val)
        if target == "Number":
            if isinstance(val, bool): return 1 if val else 0
            if isinstance(val, (int, float)): return val
            if isinstance(val, str):
                text = val.strip()
                if not text: raise LustTypeError(f"'{val}'을(를) Number로 roleplay할 수 없습니다.", line)
                body = text[1:] if text[0] in "+-" else text
                is_plain_int = bool(_PLAIN_INT_RE.fullmatch(body))
                try: return int(text)
                except ValueError:
                    if is_plain_int: raise LustRuntimeError("정수 문자열의 자릿수가 허용 한도를 초과했습니다.", line)
                try: return float(text)
                except (ValueError, OverflowError): pass
            raise LustTypeError(f"'{format_lust_value(val, _line=line)}'을(를) Number로 roleplay할 수 없습니다.", line)
        if target == "Harem":
            res = self._try_to_harem(val, line=line)
            if res is not None:
                return res
            raise LustTypeError(f"'{format_lust_value(val, _line=line)}'을(를) Harem로 roleplay할 수 없습니다.", line)
        if target == "List":
            if isinstance(val, LustList): return LustList(val)
            if isinstance(val, LustHarem): return val.to_list()
            if isinstance(val, LustDict): return LustList(val.keys())
            if isinstance(val, str): return LustList(list(val))
            raise LustTypeError(f"'{format_lust_value(val, _line=line)}'을(를) List로 roleplay할 수 없습니다.", line)
        raise LustTypeError(f"알 수 없는 형변환(as) 대상 타입입니다: '{target}' (String, Number, Bool, List, Harem 지원)", line)

    def _eval_index(self, obj: Any, idx: Any, line: int) -> Any:
        if isinstance(obj, LustDict):
            return obj.get_required(ensure_dict_key(idx, line), line)
        if isinstance(obj, (list, str)) and _is_int(idx):
            return self._list_get(obj, idx, line)
        raise LustTypeError("인덱스 접근은 리스트/문자열(정수) 또는 딕셔너리(키)에만 가능합니다.", line)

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
            raise LustRuntimeError(f"Cuffs 객체에 메서드 '{attr}'가 없습니다.", line)
        if isinstance(obj, LustPartner):
            if attr == "name": return obj.name
            if attr == "status": return obj.status
            if attr == "is_active": return LustBuiltin("Partner.is_active", obj.is_active)
            if attr == "is_satisfied": return LustBuiltin("Partner.is_satisfied", obj.is_satisfied)
            if attr == "is_ruined": return LustBuiltin("Partner.is_ruined", obj.is_ruined)
            if attr == "finish": return LustBuiltin("Partner.finish", lambda timeout=None: obj.finish(timeout))
            raise LustRuntimeError(f"Partner 객체에 속성 또는 메서드 '{attr}'가 없습니다.", line)
        if isinstance(obj, LustOrgy):
            if attr == "partners": return obj.partners
            if attr == "depth": return LustBuiltin("Orgy.depth", obj.depth)
            if attr == "dispatch":
                def _dispatch(fn: Any, /, *args: Any, **kwargs: Any) -> None:
                    return obj.dispatch(fn, *args, **kwargs)
                return LustBuiltin("Orgy.dispatch", _dispatch)
            if attr == "finish": return LustBuiltin("Orgy.finish", lambda timeout=None: obj.finish(timeout))
            raise LustRuntimeError(f"Orgy 객체에 속성 또는 메서드 '{attr}'가 없습니다.", line)
        if isinstance(obj, LustScar):
            if attr in ("kind", "message", "line", "file", "trace", "trace_text"):
                return getattr(obj, attr)
            compat = self._resolve_builtin_member(obj.summary, attr, line)
            if compat is not None:
                return compat
            raise LustRuntimeError(f"스카(Scar) 객체에 속성 '{attr}'가 없습니다.", line)
        if isinstance(obj, (LustList, LustDict, LustHarem, str)):
            member = self._resolve_builtin_member(obj, attr, line)
            if member is not None:
                return member
            label = "리스트" if isinstance(obj, LustList) else "딕셔너리" if isinstance(obj, LustDict) else "하렘(Harem)" if isinstance(obj, LustHarem) else "문자열"
            raise LustRuntimeError(f"{label}에 메서드 '{attr}'가 없습니다.", line)
        raise LustTypeError(f"{lust_type_name(obj)} 타입에는 속성 또는 메서드 '{attr}'에 접근할 수 없습니다.", line)

    def _resolve_builtin_member(self, obj: Any, attr: str, line: int) -> Optional[LustBuiltin]:
        if isinstance(obj, (LustList, LustDict, LustHarem)):
            if attr == "collar":
                return LustBuiltin(f"{lust_type_name(obj)}.collar", lambda *args: obj.apply_collar(args))
            if attr == "uncollar":
                return LustBuiltin(f"{lust_type_name(obj)}.uncollar", lambda *args: obj.release_collar(args))
            if attr == "is_collared":
                return LustBuiltin(f"{lust_type_name(obj)}.is_collared", lambda: bool(obj._collared))
            if attr == "depth":
                return LustBuiltin(f"{lust_type_name(obj)}.depth", lambda: len(obj))
            if attr == "mirror":
                return LustBuiltin(f"{lust_type_name(obj)}.mirror", lambda: type(obj)(obj))
            if attr == "cleanse":
                def _cleanse() -> Any:
                    if isinstance(obj, LustHarem):
                        obj.clear()
                    else:
                        with obj._lock:
                            obj.ensure_uncollared()
                            obj.clear()
                    return obj
                return LustBuiltin(f"{lust_type_name(obj)}.cleanse", _cleanse)
        if isinstance(obj, LustList): return self._resolve_list_method(obj, attr)
        if isinstance(obj, LustDict): return self._resolve_dict_method(obj, attr)
        if isinstance(obj, LustHarem): return self._resolve_harem_method(obj, attr)
        if isinstance(obj, str): return self._resolve_string_method(obj, attr)
        return None

    def _resolve_list_method(self, obj: LustList, attr: str) -> Optional[LustBuiltin]:
        fn: Optional[Callable[..., Any]] = None
        if attr == "slide_in":
            def _slide_in(*items: Any) -> int:
                with obj._lock:
                    obj.ensure_uncollared()
                    obj.extend(items)
                    return len(obj)
            fn = _slide_in
        elif attr == "slip_in":
            def _slip_in(idx: Any, item: Any) -> int:
                if not _is_int(idx):
                    raise LustTypeError("slip_in()의 첫 번째 인자(인덱스)는 정수여야 합니다.")
                with obj._lock:
                    obj.ensure_uncollared()
                    n = len(obj)
                    obj.insert(n if idx > n else (0 if idx < -n else idx), item)
                    return len(obj)
            fn = _slip_in
        elif attr == "pull_out":
            def _pull_out(*args: Any) -> Any:
                if args and not (len(args) == 1 and _is_int(args[0])):
                    raise LustTypeError("pull_out()의 인자는 생략하거나 정수 인덱스 1개여야 합니다.")
                with obj._lock:
                    obj.ensure_uncollared()
                    if not obj:
                        raise DryPullOutError("비어 있는 리스트에서 억지로 pull_out()을 시도했습니다.")
                    if not args:
                        return obj.pop()
                    try:
                        return obj.pop(args[0])
                    except (IndexError, OverflowError):
                        raise TooDeepError(f"너무 깊게 찔러서 인덱스를 벗어났습니다: {_safe_error_repr(args[0])} (현재 깊이: {len(obj)})")
            fn = _pull_out
        elif attr == "banish":
            def _banish(item: Any) -> Any:
                with obj._lock:
                    obj.ensure_uncollared()
                    for i, x in enumerate(obj):
                        if _lust_equal(x, item):
                            return obj.pop(i)
                raise LustRuntimeError(f"리스트에서 '{format_lust_value(item)}'을(를) 찾을 수 없어 banish()에 실패했습니다.")
            fn = _banish
        elif attr == "flip":
            def _flip() -> LustList:
                with obj._lock:
                    obj.ensure_uncollared()
                    obj.reverse()
                    return obj
            fn = _flip
        elif attr == "tame":
            def _tame(key_fn: Any = None, reverse: Any = False) -> LustList:
                obj.ensure_uncollared()
                if not isinstance(reverse, bool):
                    raise LustTypeError("tame()의 두 번째 인자(reverse)는 Bool(hard/soft)이어야 합니다.")
                if key_fn is not None and not _is_callable(key_fn):
                    raise LustTypeError("tame()의 첫 번째 인자(key_fn)는 호출 가능한 함수이거나 dry여야 합니다.")
                snap = list(obj)
                if not snap:
                    return obj
                call_line = self._current_call_line()
                decorated: list[tuple[Any, Any]] = []
                key_kind: Optional[str] = None
                for item in snap:
                    k = item if key_fn is None else self.call_function(key_fn, [item], call_line)
                    if _is_number(k):
                        if isinstance(k, float) and math.isnan(k):
                            raise LustTypeError("NaN 값은 tame()으로 정렬할 수 없습니다.")
                        cur_kind = "num"
                    elif isinstance(k, str):
                        cur_kind = "str"
                    else:
                        raise LustTypeError("tame() 정렬 키는 모두 숫자 또는 문자열이어야 합니다.")
                    if key_kind is not None and key_kind != cur_kind:
                        raise LustTypeError("tame() 정렬 시 서로 다른 타입의 정렬 키를 섞어서 비교할 수 없습니다.")
                    key_kind = cur_kind
                    decorated.append((k, item))
                decorated.sort(key=lambda pair: pair[0], reverse=reverse)
                with obj._lock:
                    obj.ensure_uncollared()
                    obj[:] = [pair[1] for pair in decorated]
                return obj
            fn = _tame
        elif attr == "dress_up":
            def _dress_up(f: Any) -> LustList:
                self._ensure_callable(f, "List.dress_up")
                call_line = self._current_call_line()
                return LustList(self.call_function(f, [x], call_line) for x in list(obj))
            fn = _dress_up
        elif attr == "seduce":
            def _seduce(f: Any) -> LustList:
                self._ensure_callable(f, "List.seduce")
                call_line = self._current_call_line()
                return LustList(x for x in list(obj) if is_truthy(self.call_function(f, [x], call_line)))
            fn = _seduce
        elif attr == "melt_into":
            def _melt_into(f: Any, initial: Any) -> Any:
                self._ensure_callable(f, "List.melt_into")
                call_line = self._current_call_line()
                acc = initial
                for x in list(obj):
                    acc = self.call_function(f, [acc, x], call_line)
                return acc
            fn = _melt_into
        elif attr == "stroke":
            def _stroke(f: Any) -> None:
                self._ensure_callable(f, "List.stroke")
                call_line = self._current_call_line()
                for x in list(obj):
                    self.call_function(f, [x], call_line)
            fn = _stroke
        elif attr == "holds":
            fn = lambda item: self._container_contains(obj, item)
        elif attr == "spot":
            def _spot(item: Any) -> int:
                for i, x in enumerate(list(obj)):
                    if _lust_equal(x, item):
                        return i
                return -1
            fn = _spot
        elif attr == "lace":
            def _lace(sep: Any = ", ") -> str:
                if not isinstance(sep, str):
                    raise LustTypeError("lace()의 구분자(sep)는 문자열(String)이어야 합니다.")
                call_line = self._current_call_line()
                return sep.join(format_lust_value(x, _line=call_line) for x in list(obj))
            fn = _lace
        elif attr == "peel":
            fn = lambda start=0, end=None: self._slice_peel(obj, start, end)
        elif attr == "hold_back":
            def _hold_back(count: Any = 1) -> LustList:
                if not _is_int(count) or count < 0: raise LustTypeError("hold_back()에는 0 이상의 정수가 필요합니다.")
                return LustList(obj) if count == 0 else LustList() if (not obj or count >= len(obj)) else LustList(obj[:-count])
            fn = _hold_back
        return LustBuiltin(f"List.{attr}", fn) if fn is not None else None

    def _resolve_dict_method(self, obj: LustDict, attr: str) -> Optional[LustBuiltin]:
        fn: Optional[Callable[..., Any]] = None
        if attr == "kinks": fn = lambda: LustList(obj.keys())
        elif attr == "desires": fn = lambda: LustList(obj.values())
        elif attr == "pairs": fn = lambda: LustList(LustList([k, v]) for k, v in obj.items())
        elif attr == "holds":
            fn = lambda k: self._container_contains(obj, k)
        elif attr == "peek":
            fn = lambda k, default=None: obj.get(ensure_dict_key(k), default)
        elif attr == "unfasten":
            fn = lambda k: obj.pop_required(ensure_dict_key(k))
        elif attr == "entangle":
            def _entangle(other: Any) -> LustDict:
                if not isinstance(other, LustDict): raise LustTypeError("entangle()에는 딕셔너리를 넘겨야 합니다.")
                merged = LustDict(obj)
                merged.update(other)
                return merged
            fn = _entangle
        elif attr == "absorb":
            def _absorb(other: Any) -> LustDict:
                if not isinstance(other, LustDict): raise LustTypeError("absorb()에는 딕셔너리를 넘겨야 합니다.")
                snap = other.items()
                with obj._lock:
                    obj.ensure_uncollared()
                    obj.update(snap)
                    return obj
            fn = _absorb
        elif attr == "seduce":
            def _seduce(f: Any) -> LustDict:
                self._ensure_callable(f, "Dict.seduce")
                call_line = self._current_call_line()
                res = LustDict()
                for k, v in obj.items():
                    if is_truthy(self.call_function(f, [k, v], call_line)):
                        res[k] = v
                return res
            fn = _seduce
        return LustBuiltin(f"Dict.{attr}", fn) if fn is not None else None

    def _resolve_harem_method(self, obj: LustHarem, attr: str) -> Optional[LustBuiltin]:
        fn: Optional[Callable[..., Any]] = None
        set_ops = {
            "entangle": obj.union, "overlap": obj.intersection, "exclude": obj.difference,
            "clash": obj.symmetric_difference, "bows_to": obj.issubset, "dominates": obj.issuperset,
        }
        if attr in set_ops:
            op_fn = set_ops[attr]
            def _set_op(other: Any) -> Any:
                if not isinstance(other, LustHarem):
                    raise LustTypeError(f"Harem.{attr}()에는 하렘(Harem)을 넘겨야 합니다.")
                return op_fn(other)
            fn = _set_op
        elif attr == "claim":
            def _claim(*items: Any) -> LustHarem:
                if not items: raise LustTypeError("Harem.claim()에는 최소 1개의 요소가 필요합니다.")
                obj.add_many(items)
                return obj
            fn = _claim
        elif attr == "banish":
            def _banish(item: Any) -> LustHarem:
                obj.remove(item)
                return obj
            fn = _banish
        elif attr == "release": fn = lambda item: obj.discard(item)
        elif attr == "holds": fn = lambda item: self._container_contains(obj, item)
        elif attr == "lineup": fn = lambda: obj.to_list()
        elif attr == "seduce":
            def _seduce(f: Any) -> LustHarem:
                self._ensure_callable(f, "Harem.seduce")
                call_line = self._current_call_line()
                return LustHarem([x for x in obj.to_list() if is_truthy(self.call_function(f, [x], call_line))])
            fn = _seduce
        elif attr == "dress_up":
            def _dress_up(f: Any) -> LustHarem:
                self._ensure_callable(f, "Harem.dress_up")
                call_line = self._current_call_line()
                return LustHarem([self.call_function(f, [x], call_line) for x in obj.to_list()])
            fn = _dress_up
        elif attr == "stroke":
            def _stroke(f: Any) -> None:
                self._ensure_callable(f, "Harem.stroke")
                call_line = self._current_call_line()
                for x in obj.to_list():
                    self.call_function(f, [x], call_line)
            fn = _stroke
        return LustBuiltin(f"Harem.{attr}", fn) if fn is not None else None

    def _resolve_string_method(self, obj: str, attr: str) -> Optional[LustBuiltin]:
        fn: Optional[Callable[..., Any]] = None
        if attr == "scream": fn = lambda: obj.upper()
        elif attr == "purr": fn = lambda: obj.lower()
        elif attr == "undress":
            def _undress(chars: Any = None) -> str:
                if chars is not None and not isinstance(chars, str):
                    raise LustTypeError("undress()의 제거 문자 인자는 문자열(String)이거나 dry여야 합니다.")
                return obj.strip(chars)
            fn = _undress
        elif attr == "tear":
            def _tear(sep: Any = None) -> LustList:
                if sep is None:
                    return LustList(obj.split())
                if not isinstance(sep, str):
                    raise LustTypeError("tear()의 구분자(sep)는 문자열(String)이거나 dry여야 합니다.")
                if sep == "":
                    raise LustRuntimeError("tear()의 구분자는 빈 문자열일 수 없습니다.")
                return LustList(obj.split(sep))
            fn = _tear
        elif attr == "swap":
            def _swap(old: Any, new: Any) -> str:
                if not isinstance(old, str) or not isinstance(new, str):
                    raise LustTypeError("swap()의 인자는 모두 문자열(String)이어야 합니다.")
                return obj.replace(old, new)
            fn = _swap
        elif attr == "holds":
            fn = lambda sub: self._container_contains(obj, sub)
        elif attr == "leads_with":
            def _leads_with(prefix: Any) -> bool:
                if not isinstance(prefix, str):
                    raise LustTypeError("leads_with()의 인자는 문자열(String)이어야 합니다.")
                return obj.startswith(prefix)
            fn = _leads_with
        elif attr == "trails_with":
            def _trails_with(suffix: Any) -> bool:
                if not isinstance(suffix, str):
                    raise LustTypeError("trails_with()의 인자는 문자열(String)이어야 합니다.")
                return obj.endswith(suffix)
            fn = _trails_with
        elif attr == "peel":
            fn = lambda start=0, end=None: self._slice_peel(obj, start, end)
        elif attr == "muffle":
            def _muffle(mask: Any = "*") -> str:
                if not isinstance(mask, str):
                    raise LustTypeError("muffle()의 마스킹 문자는 문자열(String)이어야 합니다.")
                return "".join(ch if ch.isspace() else mask for ch in obj)
            fn = _muffle
        elif attr == "pant":
            def _pant(n: Any) -> str:
                if not _is_int(n) or n < 0: raise LustTypeError("pant()에는 0 이상의 정수가 필요합니다.")
                if not obj or n == 0: return ""
                if n > self.MAX_PANT_LENGTH // len(obj):
                    raise LustRuntimeError(f"pant() 결과 문자열 길이가 허용 한도({self.MAX_PANT_LENGTH}자)를 초과합니다.")
                return obj * n
            fn = _pant
        elif attr == "depth": fn = lambda: len(obj)
        return LustBuiltin(f"String.{attr}", fn) if fn is not None else None

    @staticmethod
    def _slice_peel(seq: Any, start: Any, end: Any, line: Optional[int] = None) -> Any:
        if not _is_int(start): raise LustTypeError("peel()의 시작 인덱스는 정수여야 합니다.", line)
        if end is not None and not _is_int(end): raise LustTypeError("peel()의 끝 인덱스는 정수이거나 dry여야 합니다.", line)
        sliced = seq[start:end]
        return LustList(sliced) if isinstance(seq, LustList) else sliced

    # --- Function Calling ---

    def _validate_user_args(
        self, fn_label: str, params: list[ParamSpec], pos_args: list[Any],
        kw_args: dict[str, Any], line: Optional[int],
    ) -> dict[str, Any]:
        """Validate positional and keyword arguments before pushing callee frame."""
        if len(pos_args) > len(params):
            raise LustTypeError(f"'{fn_label}'은(는) 최대 {len(params)}개의 위치 인자만 받습니다 (전달: {len(pos_args)}개).", line)
        param_names = {p.name for p in params}
        for k in kw_args:
            if k not in param_names:
                raise LustTypeError(f"'{fn_label}'은(는) 알 수 없는 키워드 인자 '{k}'를 받을 수 없습니다.", line)
        bound: dict[str, Any] = {}
        for i, val in enumerate(pos_args):
            p_name = params[i].name
            if p_name in kw_args:
                raise LustTypeError(f"'{fn_label}'의 매개변수 '{p_name}'에 위치 인자와 키워드 인자가 동시에 전달되었습니다.", line)
            bound[p_name] = val
        for p in params:
            if p.name not in bound and p.name not in kw_args and p.default is None:
                raise LustTypeError(f"'{fn_label}' 호출 시 필수 매개변수 '{p.name}'이(가) 누락되었습니다.", line)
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
                    raise LustTypeError(f"'{callee.name}()'은(는) 알 수 없는 키워드 인자 '{k}'를 받을 수 없습니다.", line)
        if not has_var_pos and len(pos_args) > len(pos_params):
            raise LustTypeError(
                f"'{callee.name}()'은(는) 최대 {len(pos_params)}개의 위치 인자만 받습니다 (전달: {len(pos_args)}개).", line
            )
        for p in pos_params[:len(pos_args)]:
            if p.kind == inspect.Parameter.POSITIONAL_OR_KEYWORD and p.name in kw_args:
                raise LustTypeError(
                    f"'{callee.name}()'의 매개변수 '{p.name}'에 위치 인자와 키워드 인자가 동시에 전달되었습니다.", line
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
            raise LustTypeError(f"'{callee.name}()' 호출 시 필수 매개변수 '{p.name}'이(가) 누락되었습니다.", line)
        try:
            sig.bind(*pos_args, **kw_args)
        except TypeError:
            raise LustTypeError(f"'{callee.name}()' 호출 중 인자 오류가 발생했습니다.", line) from None
        return pos_args, kw_args

    def _invoke_user_fn(
        self, fn_label: str, fn: LustFunction, call_env: Environment,
        owner_class: Optional[LustRole], args: list[Any], kw: dict[str, Any], line: Optional[int],
    ) -> Any:
        next_depth = self._tls.call_depth + 1
        if next_depth > self.max_depth:
            err = self._attach_error_context(
                OverstimulatedError(f"호출 깊이가 너무 깊어 한도({self.max_depth}회)를 초과했습니다.", line), line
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
                OverstimulatedError("재귀 호출 깊이가 파이썬 실행 한도를 초과했습니다.", line), line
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
                        f"타입 '{callee.name}'은(는) 직접 호출할 수 없습니다 (String, Number, Bool, List, Harem만 호출 가능).",
                        line,
                    ),
                    line,
                )
            next_depth = self._tls.call_depth + 1
            if next_depth > self.max_depth:
                raise self._attach_error_context(
                    OverstimulatedError(f"호출 깊이가 너무 깊어 한도({self.max_depth}회)를 초과했습니다.", line), line
                )
            self._tls.call_depth = next_depth
            caller_frame, prev_caller_line = self._push_frame(f"{callee.name}()", self._current_exec_file(), line, line)
            try:
                if kw:
                    raise LustTypeError(f"'{callee.name}()'은(는) 키워드 인자를 받을 수 없습니다.", line)
                if len(args) > 1:
                    raise LustTypeError(
                        f"'{callee.name}()'은(는) 최대 1개의 위치 인자만 받습니다 (전달: {len(args)}개).", line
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
                    OverstimulatedError("재귀 호출 깊이가 파이썬 실행 한도를 초과했습니다.", line), line
                ) from None
            finally:
                self._pop_frame(caller_frame, prev_caller_line)
                self._tls.call_depth -= 1

        if isinstance(callee, LustBuiltin):
            next_depth = self._tls.call_depth + 1
            if next_depth > self.max_depth:
                raise self._attach_error_context(
                    OverstimulatedError(f"호출 깊이가 너무 깊어 한도({self.max_depth}회)를 초과했습니다.", line), line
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
                    OverstimulatedError("재귀 호출 깊이가 파이썬 실행 한도를 초과했습니다.", line), line
                ) from None
            except TypeError:
                raise self._attach_error_context(LustTypeError(f"'{callee.name}()' 호출 중 인자 오류가 발생했습니다.", line), line) from None
            finally:
                self._pop_frame(caller_frame, prev_caller_line)
                self._tls.call_depth -= 1

        raise self._attach_error_context(LustTypeError(f"호출할 수 없는 대상입니다: {format_lust_value(callee, _line=line)}", line), line)

    def _instantiate_role(self, role_cls: LustRole, args: list[Any], kw: dict[str, Any], line: Optional[int]) -> LustInstance:
        next_depth = self._tls.call_depth + 1
        if next_depth > self.max_depth:
            raise self._attach_error_context(
                OverstimulatedError(f"호출 깊이가 너무 깊어 한도({self.max_depth}회)를 초과했습니다.", line), line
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
                self.call_function(BoundMethod(inst, init_m), args, line, kwargs=kw)
            elif args or kw:
                if len(args) > len(auto_slots):
                    raise LustTypeError(
                        f"role '{role_cls.name}' 자동 생성자는 최대 {len(auto_slots)}개의 인자만 받을 수 있습니다 (전달: {len(args)}개).",
                        line,
                    )
                assigned: set[str] = set()
                for (fname, slot), arg_val in zip(auto_slots, args):
                    slot.cell.value = arg_val
                    assigned.add(fname)
                by_name = {fname: slot for fname, slot in auto_slots}
                for k, v in kw.items():
                    if k in assigned:
                        raise LustTypeError(f"role '{role_cls.name}' 자동 생성자의 필드 '{k}'에 위치 인자와 키워드 인자가 동시에 전달되었습니다.", line)
                    if k not in by_name:
                        if caller is not None and role_cls.is_sub_of(caller) and (caller, k) in inst.locked_fields:
                            raise LustTypeError(f"role '{role_cls.name}' 자동 생성자는 exposed 가변(touch) 필드만 초기화할 수 있습니다 ('{k}'는 locked 필드입니다).", line)
                        non_auto = inst.fields.get(k)
                        if non_auto is not None:
                            if non_auto.visibility != "exposed":
                                _check_member_access(k, non_auto.visibility, non_auto.owner, caller, line, non_auto.access_owner)
                                raise LustTypeError(f"role '{role_cls.name}' 자동 생성자는 exposed 가변(touch) 필드만 초기화할 수 있습니다 ('{k}'는 {non_auto.visibility} 필드입니다).", line)
                            if non_auto.cell.is_const:
                                raise ChastityViolationError(f"잠겨 있는 상수 필드 '{role_cls.name}.{k}'는 자동 생성자 키워드 인자로 덮어쓸 수 없습니다.", line)
                        fl = inst._find_any_locked_slot(k)
                        if fl is not None:
                            _check_member_access(k, "locked", fl.owner, caller, line)
                        raise LustTypeError(f"role '{role_cls.name}' 자동 생성자에 알 수 없는 필드 키워드 인자 '{k}'가 전달되었습니다.", line)
                    by_name[k].cell.value = v
            return inst
        except LustRuntimeError as exc:
            raise self._attach_error_context(exc, line)
        except RecursionError:
            raise self._attach_error_context(
                OverstimulatedError("재귀 호출 깊이가 파이썬 실행 한도를 초과했습니다.", line), line
            ) from None
        finally:
            self._pop_frame(caller_frame, prev_caller_line)
            self._tls.call_depth -= 1
