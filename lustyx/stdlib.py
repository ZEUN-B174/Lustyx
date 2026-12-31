"""Standard library modules for Lustyx (std/pleasure, std/afterglow, std/pillowtalk, std/smut, std/session)."""

from __future__ import annotations

import datetime
import json
import math
import os
from pathlib import Path
import platform
import random
import sys
import time
from typing import TYPE_CHECKING, Any, Callable, Optional

from . import __version__
from .errors import (
    DryCollectionError,
    IgnoredSafewordError,
    LustExit,
    LustRuntimeError,
    LustTypeError,
    PillowtalkError,
    SmutError,
)
from .containers import (
    LustBuiltin,
    LustDict,
    LustList,
    LustModule,
    MAX_COLLECTION_DEPTH,
    _is_callable,
    _is_int,
    _is_number,
    _safe_error_repr,
    is_truthy,
    lust_type_name,
)
from .i18n import msg

if TYPE_CHECKING:
    from .interpreter import Interpreter


def _build_pleasure_module() -> LustModule:
    def _req_num(val: Any, fn_name: str) -> Any:
        if not _is_number(val):
            raise LustTypeError(msg(f"{fn_name}에는 숫자만 전달할 수 있습니다.", f"{fn_name} only accepts Numbers."))
        return val

    def _pleasure_agg(fn: Callable[..., Any], fn_name: str, args: tuple[Any, ...]) -> Any:
        if not args:
            raise LustTypeError(msg(f"{fn_name}에는 최소 1개의 숫자가 필요합니다.", f"{fn_name} requires at least 1 Number."))
        seq = list(args[0]) if (len(args) == 1 and isinstance(args[0], list)) else args
        if not seq:
            raise DryCollectionError(msg(f"비어 있는 리스트에서는 {fn_name}을 구할 수 없습니다.", f"Cannot compute {fn_name} of an empty List."))
        for item in seq:
            _req_num(item, fn_name)
            if isinstance(item, float) and math.isnan(item):
                raise LustRuntimeError(msg(f"{fn_name} 계산 오류: NaN 값은 비교할 수 없습니다.", f"{fn_name} error: cannot compare NaN values."))
        return fn(seq)

    def _math_error(label: str, err: Exception) -> LustRuntimeError:
        if isinstance(err, OverflowError):
            return LustRuntimeError(
                msg(f"{label} 계산 오류: 숫자 값이 허용 범위를 초과했습니다.", f"{label} error: numeric value is out of range.")
            )
        return LustRuntimeError(
            msg(f"{label} 계산 오류: 입력 값이 정의역을 벗어났습니다.", f"{label} error: input value is out of domain.")
        )

    def p_root(x: Any) -> float:
        v = _req_num(x, "root()")
        if v < 0: raise LustRuntimeError(msg("root()에 음수를 전달할 수 없습니다.", "Cannot pass a negative number to root()."))
        try: return math.sqrt(v)
        except (ValueError, OverflowError) as err: raise _math_error("root()", err) from None

    def p_smooth(x: Any, *rest: Any) -> Any:
        v = _req_num(x, "smooth()")
        if rest and not (len(rest) == 1 and _is_int(rest[0])):
            raise LustTypeError(msg("smooth()의 자릿수 인자는 정수여야 합니다 (최대 2개 인자).", "smooth() digits argument must be an integer (max 2 arguments)."))
        if isinstance(v, float) and not math.isfinite(v):
            raise LustRuntimeError(msg("smooth() 계산 오류: 비유한 부동소수점(inf/nan)은 반올림할 수 없습니다.", "smooth() error: cannot round non-finite floats (inf/nan)."))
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
                raise LustRuntimeError(msg("smooth() 계산 오류: 자릿수(digits) 범위가 허용 한도를 초과했습니다.", "smooth() error: digits argument is out of the allowed range."))
            return round(v, digits)
        except (ValueError, OverflowError) as err:
            raise _math_error("smooth()", err) from None

    def _math_unary(fn: Callable[[Any], Any], label: str) -> Callable[[Any], Any]:
        def _wrapped(x: Any) -> Any:
            val = _req_num(x, label)
            try:
                return fn(val)
            except (ValueError, OverflowError) as err:
                raise _math_error(label, err) from None
        return _wrapped

    def p_restrain(v: Any, lo: Any, hi: Any) -> Any:
        _req_num(v, "restrain()"); _req_num(lo, "restrain()"); _req_num(hi, "restrain()")
        if any(isinstance(x, float) and math.isnan(x) for x in (v, lo, hi)):
            raise LustRuntimeError(msg("restrain(v, lo, hi) 계산 오류: NaN 값은 전달할 수 없습니다.", "restrain(v, lo, hi) error: NaN values are not allowed."))
        if lo > hi: raise LustRuntimeError(msg("restrain(v, lo, hi)의 하한(lo)은 상한(hi)보다 클 수 없습니다.", "restrain(v, lo, hi): lower bound (lo) cannot exceed upper bound (hi)."))
        return max(lo, min(hi, v))

    def p_roulette(a: Any, b: Any) -> int:
        if not (_is_int(a) and _is_int(b)): raise LustTypeError(msg("roulette(a, b)에는 정수 2개가 필요합니다.", "roulette(a, b) requires 2 integers."))
        if a > b: raise LustRuntimeError(msg("roulette(a, b)의 시작값은 끝값보다 클 수 없습니다.", "roulette(a, b): start value cannot exceed end value."))
        return random.randint(a, b)

    def p_pick(seq: Any) -> Any:
        if not isinstance(seq, list): raise LustTypeError(msg("pick()에는 리스트를 넘겨야 합니다.", "pick() requires a List."))
        snap = list(seq)
        if not snap: raise DryCollectionError(msg("비어 있는 리스트에서는 아무것도 pick()할 수 없습니다.", "Cannot pick() from an empty List."))
        return random.choice(snap)

    return LustModule(
        "pleasure",
        {
            "PI": math.pi, "E": math.e, "PHI": (1.0 + math.sqrt(5.0)) / 2.0,
            "bare": LustBuiltin("pleasure.bare", _math_unary(abs, "bare()")),
            "root": LustBuiltin("pleasure.root", p_root),
            "sink": LustBuiltin("pleasure.sink", _math_unary(math.floor, "sink()")),
            "rise": LustBuiltin("pleasure.rise", _math_unary(math.ceil, "rise()")),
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
                raise LustTypeError(msg(f"{fn_name}에는 유한한 epoch 숫자 또는 ISO 문자열이 필요합니다.", f"{fn_name} requires a finite epoch Number or ISO String."))
            try: return datetime.datetime.fromtimestamp(float(val))
            except (OverflowError, OSError, ValueError): raise LustRuntimeError(msg(f"{fn_name}: 유효하지 않은 타임스탬프입니다.", f"{fn_name}: invalid timestamp.")) from None
        if isinstance(val, str):
            text = val.strip()
            if text.endswith(("Z", "z")): text = text[:-1] + "+00:00"
            try: return datetime.datetime.fromisoformat(text)
            except ValueError: raise LustRuntimeError(msg(f"{fn_name}: 유효하지 않은 ISO 날짜/시각 문자열입니다.", f"{fn_name}: invalid ISO date/time string.")) from None
        if isinstance(val, LustDict):
            iso = val.get("iso")
            if isinstance(iso, str):
                return _parse_dt(iso, fn_name)
        raise LustTypeError(msg(f"{fn_name}에는 epoch 숫자, ISO 문자열 또는 날짜 딕셔너리가 필요합니다.", f"{fn_name} requires an epoch Number, ISO String, or date Dict."))

    def a_lingered(start_ms: Any) -> int:
        if not _is_number(start_ms): raise LustTypeError(msg("afterglow.lingered(start_ms)에는 숫자가 필요합니다.", "afterglow.lingered(start_ms) requires a Number."))
        return int(time.time() * 1000) - start_ms

    def a_dress_time(val: Any, fmt: Any = "%Y-%m-%d %H:%M:%S") -> str:
        if not isinstance(fmt, str): raise LustTypeError(msg("afterglow.dresstime()의 서식(fmt)은 문자열이어야 합니다.", "afterglow.dresstime() format (fmt) must be a String."))
        try: return _parse_dt(val, "afterglow.dresstime()").strftime(fmt)
        except ValueError: raise LustRuntimeError(msg("afterglow.dresstime(): 잘못된 날짜 서식입니다.", "afterglow.dresstime(): invalid date format.")) from None

    def a_read_time(text: Any, fmt: Any = None) -> LustDict:
        if not isinstance(text, str): raise LustTypeError(msg("afterglow.readtime()의 첫 번째 인자는 문자열이어야 합니다.", "First argument to afterglow.readtime() must be a String."))
        if fmt is None: return _dt_to_dict(_parse_dt(text, "afterglow.readtime()"))
        if not isinstance(fmt, str): raise LustTypeError(msg("afterglow.readtime()의 서식(fmt)은 문자열이거나 dry여야 합니다.", "afterglow.readtime() format (fmt) must be a String or dry."))
        try: return _dt_to_dict(datetime.datetime.strptime(text, fmt))
        except ValueError: raise LustRuntimeError(msg("afterglow.readtime(): 날짜 문자열 파싱에 실패했습니다.", "afterglow.readtime(): failed to parse date string.")) from None

    def a_drift(val: Any, delta: Any) -> str:
        dt = _parse_dt(val, "afterglow.drift()")
        if not isinstance(delta, LustDict): raise LustTypeError(msg("afterglow.drift()의 두 번째 인자는 딕셔너리여야 합니다.", "Second argument to afterglow.drift() must be a Dict."))
        allowed = {"weeks", "days", "hours", "minutes", "seconds", "milliseconds"}
        kw: dict[str, float] = {}
        for k, v in delta.items():
            if not isinstance(k, str) or k not in allowed:
                raise LustTypeError(msg(f"afterglow.drift(): 지원하지 않는 시간 단위 '{_safe_error_repr(k)}'입니다.", f"afterglow.drift(): unsupported time unit '{_safe_error_repr(k)}'."))
            if not _is_number(v) or (isinstance(v, float) and not math.isfinite(v)):
                raise LustTypeError(msg(f"afterglow.drift(): '{k}' 값은 유한한 숫자여야 합니다.", f"afterglow.drift(): '{k}' must be a finite Number."))
            try: fv = float(v)
            except OverflowError: raise LustRuntimeError(msg("afterglow.drift(): 날짜 범위를 벗어났습니다.", "afterglow.drift(): date out of range.")) from None
            if not math.isfinite(fv):
                raise LustRuntimeError(msg("afterglow.drift(): 날짜 범위를 벗어났습니다.", "afterglow.drift(): date out of range."))
            kw[k] = fv
        try: shifted = dt + datetime.timedelta(**kw)
        except OverflowError: raise LustRuntimeError(msg("afterglow.drift(): 날짜 범위를 벗어났습니다.", "afterglow.drift(): date out of range.")) from None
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
            if not _is_int(v): raise LustTypeError(msg(f"afterglow.markdate(): '{label}'은(는) 정수여야 합니다.", f"afterglow.markdate(): '{label}' must be an integer."))
        try: return _dt_to_dict(datetime.datetime(year, month, day, hour, minute, second))
        except (ValueError, OverflowError): raise LustRuntimeError(msg("afterglow.markdate(): 유효하지 않은 날짜 또는 허용 범위를 벗어난 값입니다.", "afterglow.markdate(): invalid date or out-of-range value.")) from None

    return LustModule(
        "afterglow",
        {
            "pulse": LustBuiltin("afterglow.pulse", time.time),
            "millis": LustBuiltin("afterglow.millis", lambda: int(time.time() * 1000)),
            "stamp": LustBuiltin("afterglow.stamp", lambda: datetime.datetime.now().isoformat(timespec="seconds")),
            "isnight": LustBuiltin("afterglow.isnight", lambda: (h := datetime.datetime.now().hour) >= 22 or h < 5),
            "lingered": LustBuiltin("afterglow.lingered", a_lingered),
            "moment": LustBuiltin("afterglow.moment", lambda: _dt_to_dict(datetime.datetime.now())),
            "utc": LustBuiltin("afterglow.utc", lambda: datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")),
            "dresstime": LustBuiltin("afterglow.dresstime", a_dress_time),
            "readtime": LustBuiltin("afterglow.readtime", a_read_time),
            "drift": LustBuiltin("afterglow.drift", a_drift),
            "gap": LustBuiltin("afterglow.gap", a_gap),
            "markdate": LustBuiltin("afterglow.markdate", a_mark_date),
        },
        source="<std/afterglow>",
    )


def _build_pillowtalk_module() -> LustModule:
    # --- std/pillowtalk (murmur & decipher only) ---
    def _check_json_nesting_depth(text: str, max_depth: int = MAX_COLLECTION_DEPTH) -> None:
        if text.count("[") + text.count("{") <= max_depth:
            return
        depth = 0
        in_str = False
        esc = False
        for ch in text:
            if in_str:
                if esc:
                    esc = False
                elif ch == "\\":
                    esc = True
                elif ch == '"':
                    in_str = False
            elif ch == '"':
                in_str = True
            elif ch in "[{":
                depth += 1
                if depth > max_depth:
                    raise PillowtalkError(msg("JSON 중첩 깊이가 허용 한도를 초과했습니다.", "JSON nesting depth exceeded the allowed limit."))
            elif ch in "]}" and depth > 0:
                depth -= 1

    def _to_json(val: Any, seen: set[int], depth: int = 0) -> Any:
        if val is None or isinstance(val, (bool, int, str)): return val
        if isinstance(val, float):
            if not math.isfinite(val): raise PillowtalkError(msg("NaN 또는 Infinity는 JSON으로 직렬화할 수 없습니다.", "NaN or Infinity cannot be serialized to JSON."))
            return val
        if isinstance(val, (list, LustDict)):
            if depth >= MAX_COLLECTION_DEPTH:
                raise PillowtalkError(msg("JSON 중첩 깊이가 허용 한도를 초과했습니다.", "JSON nesting depth exceeded the allowed limit."))
            oid = id(val)
            if oid in seen: raise PillowtalkError(msg("순환 참조가 있는 컬렉션은 JSON으로 직렬화할 수 없습니다.", "Collections with circular references cannot be serialized to JSON."))
            seen.add(oid)
            try:
                next_depth = depth + 1
                if isinstance(val, list):
                    return [_to_json(x, seen, next_depth) for x in list(val)]
                out: dict[str, Any] = {}
                for k, v in val.items():
                    if not isinstance(k, str):
                        raise PillowtalkError(msg(f"JSON 객체의 키는 문자열(String)이어야 합니다 (현재 키 타입: {lust_type_name(k)}).", f"JSON object keys must be Strings (got {lust_type_name(k)})."))
                    out[k] = _to_json(v, seen, next_depth)
                return out
            finally:
                seen.discard(oid)
        raise PillowtalkError(msg(f"JSON으로 직렬화할 수 없는 타입입니다: {lust_type_name(val)}.", f"Type is not JSON serializable: {lust_type_name(val)}."))

    def _from_json(val: Any, depth: int = 0) -> Any:
        if isinstance(val, dict):
            if depth >= MAX_COLLECTION_DEPTH:
                raise PillowtalkError(msg("JSON 중첩 깊이가 허용 한도를 초과했습니다.", "JSON nesting depth exceeded the allowed limit."))
            next_depth = depth + 1
            return LustDict((k, _from_json(v, next_depth)) for k, v in val.items())
        if isinstance(val, list):
            if depth >= MAX_COLLECTION_DEPTH:
                raise PillowtalkError(msg("JSON 중첩 깊이가 허용 한도를 초과했습니다.", "JSON nesting depth exceeded the allowed limit."))
            next_depth = depth + 1
            return LustList(_from_json(x, next_depth) for x in val)
        return val

    def pt_murmur(value: Any, indent: Any = None, sort_keys: Any = False) -> str:
        if indent is not None and not (_is_int(indent) and indent >= 0):
            raise LustTypeError(msg("pillowtalk.murmur()의 indent는 0 이상의 정수이거나 dry여야 합니다.", "pillowtalk.murmur() indent must be a non-negative integer or dry."))
        if indent is not None and indent > 64:
            raise PillowtalkError(msg("pillowtalk.murmur()의 indent는 64 이하의 정수여야 합니다.", "pillowtalk.murmur() indent must be an integer <= 64."))
        try:
            return json.dumps(_to_json(value, set()), ensure_ascii=False, indent=indent, sort_keys=is_truthy(sort_keys), allow_nan=False)
        except PillowtalkError:
            raise
        except RecursionError:
            raise PillowtalkError(msg("JSON 중첩 깊이가 허용 한도를 초과했습니다.", "JSON nesting depth exceeded the allowed limit.")) from None
        except MemoryError:
            raise PillowtalkError(msg("JSON 직렬화 실패: 결과 크기가 허용 메모리를 초과했습니다.", "JSON serialization failed: result size exceeded available memory.")) from None
        except ValueError as err:
            err_text = str(err)
            if "Exceeds the limit" in err_text or "max_str_digits" in err_text:
                raise PillowtalkError(msg("JSON 직렬화 실패: 정수의 자릿수가 문자열 변환 허용 한도를 초과했습니다.", "JSON serialization failed: integer digit count exceeded the string conversion limit.")) from None
            raise PillowtalkError(msg("JSON 직렬화에 실패했습니다.", "JSON serialization failed.")) from None
        except (TypeError, OverflowError):
            raise PillowtalkError(msg("JSON 직렬화에 실패했습니다.", "JSON serialization failed.")) from None

    def pt_decipher(text: Any) -> Any:
        if not isinstance(text, str): raise LustTypeError(msg("pillowtalk.decipher()에는 JSON 문자열이 필요합니다.", "pillowtalk.decipher() requires a JSON String."))
        def _bad_const(tok: str) -> Any: raise PillowtalkError(msg(f"표준 JSON에서 허용되지 않는 상수입니다: '{tok}'", f"Constant not allowed in standard JSON: '{tok}'."))
        def _parse_f(tok: str) -> float:
            v = float(tok)
            if not math.isfinite(v): raise PillowtalkError(msg(f"표준 JSON에서 허용 범위를 벗어난 부동소수점입니다: '{tok}'", f"Float value out of range in standard JSON: '{tok}'."))
            return v
        try:
            _check_json_nesting_depth(text)
            return _from_json(json.loads(text, parse_constant=_bad_const, parse_float=_parse_f))
        except PillowtalkError:
            raise
        except RecursionError:
            raise PillowtalkError(msg("JSON 중첩 깊이가 허용 한도를 초과했습니다.", "JSON nesting depth exceeded the allowed limit.")) from None
        except json.JSONDecodeError as err:
            raise PillowtalkError(msg(f"JSON 파싱 실패 (줄 {err.lineno}, 열 {err.colno}): {err.msg}", f"JSON parsing failed (line {err.lineno}, column {err.colno}): {err.msg}")) from None
        except ValueError as err:
            err_text = str(err)
            if "Exceeds the limit" in err_text or "max_str_digits" in err_text:
                raise PillowtalkError(msg("JSON 파싱 실패: 정수의 자릿수가 허용 한도를 초과했습니다.", "JSON parsing failed: integer digit count exceeded the allowed limit.")) from None
            raise PillowtalkError(msg("JSON 파싱에 실패했습니다.", "JSON parsing failed.")) from None

    return LustModule(
        "pillowtalk",
        {"murmur": LustBuiltin("pillowtalk.murmur", pt_murmur), "decipher": LustBuiltin("pillowtalk.decipher", pt_decipher)},
        source="<std/pillowtalk>",
    )


def _build_smut_module(interp: Interpreter) -> LustModule:
    def _resolve_path(
        raw: Any, fn_name: str, *, allow_empty_soft: bool = False, follow_symlinks: bool = True
    ) -> Optional[Path]:
        if not isinstance(raw, str):
            raise LustTypeError(msg(f"smut.{fn_name}()의 경로(path)는 문자열(String)이어야 합니다.", f"smut.{fn_name}() path must be a String."))
        if not raw or "\x00" in raw:
            if allow_empty_soft:
                return None
            raise SmutError(msg(f"smut.{fn_name}(): 유효하지 않은 빈 경로 또는 NUL 문자 포함 경로입니다.", f"smut.{fn_name}(): invalid empty path or path containing NUL byte."))
        if interp.fs_root is not None:
            raw_norm = raw.replace("\\", "/")
            try:
                root = interp.fs_root.resolve()
                p_raw = Path(raw_norm)
                cand = p_raw if (raw_norm.startswith("/") or p_raw.is_absolute() or p_raw.drive) else (root / raw_norm)
                if not follow_symlinks and cand.name and cand.name not in (".", ".."):
                    parent_resolved = cand.parent.resolve()
                    link_path = parent_resolved / cand.name
                    if not link_path.is_relative_to(root):
                        raise SmutError(msg(f"smut.{fn_name}(): 워크스페이스 루트 외부 경로에는 접근할 수 없습니다: '{raw}'.", f"smut.{fn_name}(): path escapes workspace root: '{raw}'."))
                    if not link_path.is_symlink():
                        resolved_target = cand.resolve()
                        if not resolved_target.is_relative_to(root):
                            raise SmutError(msg(f"smut.{fn_name}(): 워크스페이스 루트 외부 경로에는 접근할 수 없습니다: '{raw}'.", f"smut.{fn_name}(): path escapes workspace root: '{raw}'."))
                    return link_path
                resolved = cand.resolve()
            except (OSError, ValueError) as err:
                raise SmutError(msg(f"smut.{fn_name}(): 유효하지 않은 경로 '{raw}' ({err}).", f"smut.{fn_name}(): invalid path '{raw}' ({err})."))
            if not resolved.is_relative_to(root):
                raise SmutError(msg(f"smut.{fn_name}(): 워크스페이스 루트 외부 경로에는 접근할 수 없습니다: '{raw}'.", f"smut.{fn_name}(): path escapes workspace root: '{raw}'."))
            return resolved
        return Path(raw)

    def _is_dir_safe(p: Path, fn_name: str) -> bool:
        try:
            return p.is_dir()
        except OSError as err:
            raise SmutError(msg(f"smut.{fn_name}(): 경로 상태를 확인할 수 없습니다 ({err}).", f"smut.{fn_name}(): failed to inspect path ({err})."))

    def _is_file_safe(p: Path, fn_name: str) -> bool:
        try:
            return p.is_file()
        except OSError as err:
            raise SmutError(msg(f"smut.{fn_name}(): 경로 상태를 확인할 수 없습니다 ({err}).", f"smut.{fn_name}(): failed to inspect path ({err})."))

    def _read_bounded_utf8(p: Path, fn_name: str) -> str:
        max_bytes = interp.MAX_SMUT_FILE_BYTES
        if _is_dir_safe(p, fn_name):
            raise SmutError(msg(f"smut.{fn_name}(): 디렉터리는 파일로 읽을 수 없습니다: '{p}'.", f"smut.{fn_name}(): cannot read a directory as a file: '{p}'."))
        try:
            st = p.stat()
        except OSError as err:
            raise SmutError(msg(f"smut.{fn_name}(): 파일 정보를 읽을 수 없습니다 ({err}).", f"smut.{fn_name}(): failed to stat file ({err})."))
        if st.st_size > max_bytes:
            raise SmutError(msg(f"smut.{fn_name}(): 파일 크기가 허용 상한({max_bytes} bytes)을 초과했습니다.", f"smut.{fn_name}(): file size exceeds the allowed limit ({max_bytes} bytes)."))
        try:
            with open(p, "rb") as f:
                data = f.read(max_bytes + 1)
        except OSError as err:
            raise SmutError(msg(f"smut.{fn_name}(): 파일 읽기 실패 ({err}).", f"smut.{fn_name}(): failed to read file ({err})."))
        if len(data) > max_bytes:
            raise SmutError(msg(f"smut.{fn_name}(): 파일 크기가 허용 상한({max_bytes} bytes)을 초과했습니다.", f"smut.{fn_name}(): file size exceeds the allowed limit ({max_bytes} bytes)."))
        try:
            return data.decode("utf-8")
        except UnicodeDecodeError as err:
            raise SmutError(msg(f"smut.{fn_name}(): UTF-8 디코딩 실패 ({err}).", f"smut.{fn_name}(): UTF-8 decode failed ({err})."))

    def _write_utf8(p: Path, content: str, mode: str, fn_name: str) -> None:
        if _is_dir_safe(p, fn_name):
            raise SmutError(msg(f"smut.{fn_name}(): 디렉터리에는 쓸 수 없습니다: '{p}'.", f"smut.{fn_name}(): cannot write to a directory: '{p}'."))
        try:
            data = content.encode("utf-8")
        except UnicodeEncodeError as err:
            raise SmutError(msg(f"smut.{fn_name}(): UTF-8 인코딩 실패 ({err}).", f"smut.{fn_name}(): UTF-8 encode failed ({err})."))
        bin_mode = "wb" if mode == "w" else "ab"
        try:
            with open(p, bin_mode) as f:
                f.write(data)
        except OSError as err:
            raise SmutError(msg(f"smut.{fn_name}(): 파일 쓰기 실패 ({err}).", f"smut.{fn_name}(): failed to write file ({err})."))

    def s_devour(path: Any) -> str:
        p = _resolve_path(path, "devour")
        assert p is not None
        return _read_bounded_utf8(p, "devour")

    def s_read_pages(path: Any) -> LustList:
        p = _resolve_path(path, "readpages")
        assert p is not None
        text = _read_bounded_utf8(p, "readpages")
        if not text:
            return LustList([])
        lines: list[str] = []
        start = 0
        n = len(text)
        while start < n:
            nl = text.find("\n", start)
            if nl == -1:
                lines.append(text[start:])
                break
            end = nl - 1 if nl > start and text[nl - 1] == "\r" else nl
            lines.append(text[start:end])
            start = nl + 1
        return LustList(lines)

    def s_skim(path: Any, fn: Any, limit: Any = None) -> None:
        p = _resolve_path(path, "skim")
        assert p is not None
        if not _is_callable(fn):
            raise LustTypeError(msg("smut.skim()의 두 번째 인자(fn)는 호출 가능한 함수여야 합니다.", "smut.skim() second argument (fn) must be callable."))
        if limit is not None and not (_is_int(limit) and limit >= 1):
            raise LustTypeError(msg("smut.skim()의 limit는 1 이상의 정수이거나 dry여야 합니다.", "smut.skim() limit must be a positive integer (>= 1) or dry."))
        if _is_dir_safe(p, "skim"):
            raise SmutError(msg(f"smut.skim(): 디렉터리는 읽을 수 없습니다: '{p}'.", f"smut.skim(): cannot stream a directory: '{p}'."))
        max_line = interp.MAX_SMUT_FILE_BYTES
        call_line = interp._current_call_line()
        count = 0
        try:
            f = open(p, "rb")
        except OSError as err:
            raise SmutError(msg(f"smut.skim(): 파일 열기 실패 ({err}).", f"smut.skim(): failed to open file ({err})."))
        with f:
            while True:
                if limit is not None and count >= limit:
                    break
                try:
                    raw_line = f.readline(max_line + 1)
                except OSError as err:
                    raise SmutError(msg(f"smut.skim(): 파일 읽기 실패 ({err}).", f"smut.skim(): failed to read file ({err})."))
                if not raw_line:
                    break
                if len(raw_line) > max_line:
                    raise SmutError(msg(f"smut.skim(): 단일 줄 크기가 허용 상한({max_line} bytes)을 초과했습니다.", f"smut.skim(): line length exceeds the allowed limit ({max_line} bytes)."))
                count += 1
                if interp.max_thrust > 0 and count > interp.max_thrust:
                    raise IgnoredSafewordError(
                        msg(f"smut.skim() 처리 줄 수가 max_thrust({_safe_error_repr(interp.max_thrust)})를 초과하여 중단되었습니다.", f"smut.skim() exceeded max_thrust ({_safe_error_repr(interp.max_thrust)}) lines and was stopped."),
                        call_line,
                    )
                try:
                    line = raw_line.decode("utf-8")
                except UnicodeDecodeError as err:
                    raise SmutError(msg(f"smut.skim(): UTF-8 디코딩 실패 ({err}).", f"smut.skim(): UTF-8 decode failed ({err})."))
                if line.endswith("\r\n"):
                    line = line[:-2]
                elif line.endswith("\n"):
                    line = line[:-1]
                interp.call_function(fn, [line], call_line)
        return None

    def s_inscribe(path: Any, text: Any) -> None:
        p = _resolve_path(path, "inscribe")
        assert p is not None
        if not isinstance(text, str):
            raise LustTypeError(msg("smut.inscribe()의 텍스트(text)는 문자열(String)이어야 합니다.", "smut.inscribe() text must be a String."))
        _write_utf8(p, text, "w", "inscribe")
        return None

    def s_scribble(path: Any, text: Any) -> None:
        p = _resolve_path(path, "scribble")
        assert p is not None
        if not isinstance(text, str):
            raise LustTypeError(msg("smut.scribble()의 텍스트(text)는 문자열(String)이어야 합니다.", "smut.scribble() text must be a String."))
        _write_utf8(p, text, "a", "scribble")
        return None

    def s_write_pages(path: Any, lines: Any) -> None:
        p = _resolve_path(path, "writepages")
        assert p is not None
        if not isinstance(lines, list):
            raise LustTypeError(msg("smut.writepages()의 lines는 리스트(List)여야 합니다.", "smut.writepages() lines must be a List."))
        snap = list(lines)
        for item in snap:
            if not isinstance(item, str):
                raise LustTypeError(msg("smut.writepages()의 lines 요소는 모두 문자열(String)이어야 합니다.", "All elements of smut.writepages() lines must be Strings."))
        content = "" if not snap else ("\n".join(snap) + "\n")
        _write_utf8(p, content, "w", "writepages")
        return None

    def s_exists(path: Any) -> bool:
        p = _resolve_path(path, "exists", allow_empty_soft=True)
        if p is None:
            return False
        try:
            return p.exists()
        except OSError:
            return False

    def s_size(path: Any) -> int:
        p = _resolve_path(path, "size")
        assert p is not None
        if _is_dir_safe(p, "size") or not _is_file_safe(p, "size"):
            raise SmutError(msg(f"smut.size(): 일반 파일이 아니거나 존재하지 않습니다: '{p}'.", f"smut.size(): not a regular file or does not exist: '{p}'."))
        try:
            return p.stat().st_size
        except OSError as err:
            raise SmutError(msg(f"smut.size(): 파일 크기 조회 실패 ({err}).", f"smut.size(): failed to stat file ({err})."))

    def s_burn(path: Any) -> None:
        p = _resolve_path(path, "burn", follow_symlinks=False)
        assert p is not None
        try:
            is_sym = p.is_symlink()
        except OSError as err:
            raise SmutError(msg(f"smut.burn(): 경로 상태를 확인할 수 없습니다 ({err}).", f"smut.burn(): failed to inspect path ({err})."))
        if not is_sym and _is_dir_safe(p, "burn"):
            raise SmutError(msg(f"smut.burn(): 디렉터리는 삭제할 수 없습니다: '{p}'.", f"smut.burn(): cannot delete a directory: '{p}'."))
        try:
            p.unlink()
        except OSError as err:
            raise SmutError(msg(f"smut.burn(): 파일 삭제 실패 ({err}).", f"smut.burn(): failed to delete file ({err})."))
        return None

    return LustModule(
        "smut",
        {
            "devour": LustBuiltin("smut.devour", s_devour),
            "readpages": LustBuiltin("smut.readpages", s_read_pages),
            "skim": LustBuiltin("smut.skim", s_skim),
            "inscribe": LustBuiltin("smut.inscribe", s_inscribe),
            "scribble": LustBuiltin("smut.scribble", s_scribble),
            "writepages": LustBuiltin("smut.writepages", s_write_pages),
            "exists": LustBuiltin("smut.exists", s_exists),
            "size": LustBuiltin("smut.size", s_size),
            "burn": LustBuiltin("smut.burn", s_burn),
        },
        source="<std/smut>",
    )


def _build_session_module(interp: Interpreter) -> LustModule:
    def _require_env_name(name: Any, fn_name: str) -> str:
        if not isinstance(name, str) or not name:
            raise LustTypeError(msg(f"session.{fn_name}()의 환경변수 이름은 비어 있지 않은 문자열이어야 합니다.", f"Environment variable name for session.{fn_name}() must be a non-empty String."))
        return name

    def s_env(name: Any, default: Any = None) -> Any:
        return os.environ.get(_require_env_name(name, "env"), default)

    def s_platform() -> str:
        if interp.single_thread or sys.platform == "emscripten": return "web"
        sys_name = platform.system().lower()
        return "macos" if sys_name == "darwin" else (sys_name or sys.platform)

    def s_retreat(code: Any = 0) -> None:
        if not _is_int(code) or not (0 <= code <= 255):
            raise LustTypeError(msg("session.retreat(code)에는 0~255 사이의 정수 종료 코드가 필요합니다.", "session.retreat(code) requires an integer exit code between 0 and 255."))
        raise LustExit(code)

    def s_safewords() -> LustDict:
        return LustDict({"max_thrust": interp.max_thrust, "max_depth": interp.max_depth, "max_range": interp.max_range})

    def s_set_safewords(cfg: Any) -> LustDict:
        if not isinstance(cfg, LustDict):
            raise LustTypeError(msg("session.limit()에는 딕셔너리({max_thrust, max_depth, max_range})가 필요합니다.", "session.limit() requires a Dict ({max_thrust, max_depth, max_range})."))
        nt = nr = nd = None
        for k, v in cfg.items():
            if k == "max_thrust":
                if v is None: nt = 0
                elif _is_int(v) and v >= 0: nt = v
                else: raise LustTypeError(msg("max_thrust는 0 이상의 정수 또는 dry(무제한)여야 합니다.", "max_thrust must be a non-negative integer or dry (unlimited)."))
            elif k == "max_range":
                if v is None: nr = 0
                elif _is_int(v) and v >= 0: nr = v
                else: raise LustTypeError(msg("max_range는 0 이상의 정수 또는 dry(무제한)여야 합니다.", "max_range must be a non-negative integer or dry (unlimited)."))
            elif k == "max_depth":
                if _is_int(v) and 1 <= v <= interp.MAX_ALLOWED_CALL_DEPTH: nd = v
                else: raise LustTypeError(msg(f"max_depth는 1 이상 {interp.MAX_ALLOWED_CALL_DEPTH} 이하의 정수여야 합니다.", f"max_depth must be an integer between 1 and {interp.MAX_ALLOWED_CALL_DEPTH}."))
            else:
                raise LustTypeError(msg(f"알 수 없는 실행 상한 설정 키입니다: '{_safe_error_repr(k)}' (max_thrust, max_depth, max_range 지원).", f"Unknown runtime limit key: '{_safe_error_repr(k)}' (supported: max_thrust, max_depth, max_range)."))
        if nt is not None: interp.max_thrust = nt
        if nr is not None: interp.max_range = nr
        if nd is not None:
            interp.max_depth = nd
            interp._apply_call_depth_limit(nd)
        return s_safewords()

    return LustModule(
        "session",
        {
            "safewords": LustBuiltin("session.safewords", s_safewords),
            "limit": LustBuiltin("session.limit", s_set_safewords),
            "retreat": LustBuiltin("session.retreat", s_retreat),
            "ishost": LustBuiltin("session.ishost", lambda: interp._is_host()),
            "args": LustBuiltin("session.args", lambda: LustList(interp.script_args)),
            "edition": LustBuiltin("session.edition", lambda: __version__),
            "platform": LustBuiltin("session.platform", s_platform),
            "env": LustBuiltin("session.env", s_env),
        },
        source="<std/session>",
    )


def build_std_modules(interp: Interpreter) -> dict[str, LustModule]:
    return {
        "std/pleasure": _build_pleasure_module(),
        "std/afterglow": _build_afterglow_module(),
        "std/pillowtalk": _build_pillowtalk_module(),
        "std/smut": _build_smut_module(interp),
        "std/session": _build_session_module(interp),
    }
