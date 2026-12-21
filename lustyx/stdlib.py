"""Standard library modules for Lustyx (std/pleasure, std/afterglow, std/pillowtalk, std/chamber)."""

from __future__ import annotations

import datetime
import json
import math
import os
import platform
import random
import sys
import time
from typing import TYPE_CHECKING, Any, Callable

from . import __version__
from .errors import (
    DryCollectionError,
    LustExit,
    LustRuntimeError,
    LustTypeError,
    PillowtalkError,
)
from .values import (
    LustBuiltin,
    LustDict,
    LustList,
    LustModule,
    _is_int,
    _is_number,
    _safe_error_repr,
    is_truthy,
    lust_type_name,
)

if TYPE_CHECKING:
    from .interpreter import Interpreter


def _build_pleasure_module() -> LustModule:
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
            if isinstance(item, float) and math.isnan(item):
                raise LustRuntimeError(f"{fn_name} 계산 오류: NaN 값은 비교할 수 없습니다.")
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
        if any(isinstance(x, float) and math.isnan(x) for x in (v, lo, hi)):
            raise LustRuntimeError("restrain(v, lo, hi) 계산 오류: NaN 값은 전달할 수 없습니다.")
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

    return LustModule(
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


def _build_afterglow_module() -> LustModule:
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

    return LustModule(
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


def _build_pillowtalk_module() -> LustModule:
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

    return LustModule(
        "pillowtalk",
        {"murmur": LustBuiltin("pillowtalk.murmur", pt_murmur), "decipher": LustBuiltin("pillowtalk.decipher", pt_decipher)},
        source="<std/pillowtalk>",
    )


def _build_chamber_module(interp: Interpreter) -> LustModule:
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
        if interp.single_thread or sys.platform == "emscripten": return "web"
        sys_name = platform.system().lower()
        return "macos" if sys_name == "darwin" else (sys_name or sys.platform)

    def c_retreat(code: Any = 0) -> None:
        if not _is_int(code) or not (0 <= code <= 255):
            raise LustTypeError("chamber.retreat(code)에는 0~255 사이의 정수 종료 코드가 필요합니다.")
        raise LustExit(code)

    def c_safewords() -> LustDict:
        return LustDict({"max_thrust": interp.max_thrust, "max_depth": interp.max_depth, "max_range": interp.max_range})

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
                if _is_int(v) and 1 <= v <= interp.MAX_ALLOWED_CALL_DEPTH: nd = v
                else: raise LustTypeError(f"max_depth는 1 이상 {interp.MAX_ALLOWED_CALL_DEPTH} 이하의 정수여야 합니다.")
            else:
                raise LustTypeError(f"알 수 없는 실행 상한 설정 키입니다: '{_safe_error_repr(k)}' (max_thrust, max_depth, max_range 지원).")
        if nt is not None: interp.max_thrust = nt
        if nr is not None: interp.max_range = nr
        if nd is not None:
            interp.max_depth = nd
            interp._apply_call_depth_limit(nd)
        return c_safewords()

    return LustModule(
        "chamber",
        {
            "whispers": LustBuiltin("chamber.whispers", lambda: LustList(interp.script_args)),
            "entry_letter": LustBuiltin("chamber.entry_letter", lambda: interp.main_script_path),
            "scent": LustBuiltin("chamber.scent", c_scent),
            "all_scents": LustBuiltin("chamber.all_scents", lambda: LustDict(os.environ.copy().items())),
            "infuse_scent": LustBuiltin("chamber.infuse_scent", c_infuse),
            "clear_scent": LustBuiltin("chamber.clear_scent", c_clear),
            "bed": LustBuiltin("chamber.bed", c_bed),
            "edition": LustBuiltin("chamber.edition", lambda: __version__),
            "is_host": LustBuiltin("chamber.is_host", lambda: interp._tls.module_depth == 0),
            "retreat": LustBuiltin("chamber.retreat", c_retreat),
            "safewords": LustBuiltin("chamber.safewords", c_safewords),
            "set_safewords": LustBuiltin("chamber.set_safewords", c_set_safewords),
        },
        source="<std/chamber>",
    )


def build_std_modules(interp: Interpreter) -> dict[str, LustModule]:
    return {
        "std/pleasure": _build_pleasure_module(),
        "std/afterglow": _build_afterglow_module(),
        "std/pillowtalk": _build_pillowtalk_module(),
        "std/chamber": _build_chamber_module(interp),
    }
