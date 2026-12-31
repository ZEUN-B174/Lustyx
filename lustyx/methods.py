"""Builtin collection and string method resolvers for Lustyx."""

from __future__ import annotations

import math
from typing import TYPE_CHECKING, Any, Callable, Optional

from .errors import (
    DryPullOutError,
    LustRuntimeError,
    LustTypeError,
    TabooKeyError,
    TooDeepError,
)
from .containers import (
    LustBuiltin,
    LustDict,
    LustHarem,
    LustList,
    LustScar,
    _is_callable,
    _is_int,
    _is_number,
    _lust_equal,
    _safe_error_repr,
    ensure_dict_key,
    ensure_string_length,
    format_lust_value,
    is_truthy,
    lust_type_name,
)
from .i18n import msg

if TYPE_CHECKING:
    from .interpreter import Interpreter


def container_contains(
    container: Any,
    needle: Any,
    *,
    line: Optional[int] = None,
    str_err_msg: Optional[str] = None,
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
            raise LustTypeError(
                msg("holds()의 인자는 문자열(String)이어야 합니다.", "holds() argument must be a String.")
                if str_err_msg is None
                else str_err_msg,
                line,
            )
        return needle in container
    if isinstance(container, LustScar):
        if not isinstance(needle, str):
            raise LustTypeError(
                msg("holds()의 인자는 문자열(String)이어야 합니다.", "holds() argument must be a String.")
                if str_err_msg is None
                else str_err_msg,
                line,
            )
        return needle in container.summary
    raise LustTypeError(
        msg(f"'in' 연산은 List, Dict, Harem, String 또는 Scar에만 사용할 수 있습니다 (전달: {lust_type_name(container)}).", f"The 'in' operator is only supported on List, Dict, Harem, String, or Scar (got {lust_type_name(container)})."), line
    )


def slice_peel(seq: Any, start: Any, end: Any, line: Optional[int] = None) -> Any:
    if not _is_int(start): raise LustTypeError(msg("peel()의 시작 인덱스는 정수여야 합니다.", "peel() start index must be an integer."), line)
    if end is not None and not _is_int(end): raise LustTypeError(msg("peel()의 끝 인덱스는 정수이거나 dry여야 합니다.", "peel() end index must be an integer or dry."), line)
    sliced = seq[start:end]
    return LustList(sliced) if isinstance(seq, LustList) else sliced


def _resolve_collection_common_method(obj: Any, attr: str) -> Optional[LustBuiltin]:
    if attr == "collar":
        return LustBuiltin(f"{lust_type_name(obj)}.collar", lambda *args: obj.apply_collar(args))
    if attr == "uncollar":
        return LustBuiltin(f"{lust_type_name(obj)}.uncollar", lambda *args: obj.release_collar(args))
    if attr == "iscollared":
        return LustBuiltin(f"{lust_type_name(obj)}.iscollared", lambda: bool(obj._collared))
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
    return None


def _resolve_list_method(interp: Interpreter, obj: LustList, attr: str) -> Optional[LustBuiltin]:
    fn: Optional[Callable[..., Any]] = None
    if attr == "slidein":
        def _slide_in(*items: Any) -> int:
            with obj._lock:
                obj.ensure_uncollared()
                obj.extend(items)
                return len(obj)
        fn = _slide_in
    elif attr == "slipin":
        def _slip_in(idx: Any, item: Any) -> int:
            if not _is_int(idx):
                raise LustTypeError(msg("slipin()의 첫 번째 인자(인덱스)는 정수여야 합니다.", "First argument (index) of slipin() must be an integer."))
            with obj._lock:
                obj.ensure_uncollared()
                n = len(obj)
                obj.insert(n if idx > n else (0 if idx < -n else idx), item)
                return len(obj)
        fn = _slip_in
    elif attr == "pullout":
        def _pull_out(*args: Any) -> Any:
            if args and not (len(args) == 1 and _is_int(args[0])):
                raise LustTypeError(msg("pullout()의 인자는 생략하거나 정수 인덱스 1개여야 합니다.", "pullout() accepts no arguments or 1 integer index."))
            with obj._lock:
                obj.ensure_uncollared()
                if not obj:
                    raise DryPullOutError(msg("비어 있는 리스트에서 억지로 pullout()을 시도했습니다.", "Cannot pullout() from an empty List."))
                if not args:
                    return obj.pop()
                try:
                    return obj.pop(args[0])
                except (IndexError, OverflowError):
                    raise TooDeepError(msg(f"너무 깊게 찔러서 인덱스를 벗어났습니다: {_safe_error_repr(args[0])} (현재 깊이: {len(obj)})", f"Index out of bounds (went too deep): {_safe_error_repr(args[0])} (length: {len(obj)})."))
        fn = _pull_out
    elif attr == "banish":
        def _banish(item: Any) -> Any:
            with obj._lock:
                obj.ensure_uncollared()
                for i, x in enumerate(obj):
                    if _lust_equal(x, item):
                        return obj.pop(i)
            raise LustRuntimeError(msg(f"리스트에서 '{_safe_error_repr(item)}'을(를) 찾을 수 없어 banish()에 실패했습니다.", f"banish() failed: '{_safe_error_repr(item)}' not found in List."))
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
                raise LustTypeError(msg("tame()의 두 번째 인자(reverse)는 Bool(hard/soft)이어야 합니다.", "Second argument (reverse) of tame() must be a Bool (hard/soft)."))
            if key_fn is not None and not _is_callable(key_fn):
                raise LustTypeError(msg("tame()의 첫 번째 인자(key_fn)는 호출 가능한 함수이거나 dry여야 합니다.", "First argument (key_fn) of tame() must be a callable function or dry."))
            snap = list(obj)
            if not snap:
                return obj
            call_line = interp._current_call_line()
            decorated: list[tuple[Any, Any]] = []
            key_kind: Optional[str] = None
            for item in snap:
                k = item if key_fn is None else interp.call_function(key_fn, [item], call_line)
                if _is_number(k):
                    if isinstance(k, float) and math.isnan(k):
                        raise LustTypeError(msg("NaN 값은 tame()으로 정렬할 수 없습니다.", "Cannot sort NaN values with tame()."))
                    cur_kind = "num"
                elif isinstance(k, str):
                    cur_kind = "str"
                else:
                    raise LustTypeError(msg("tame() 정렬 키는 모두 숫자 또는 문자열이어야 합니다.", "All tame() sort keys must be Numbers or Strings."))
                if key_kind is not None and key_kind != cur_kind:
                    raise LustTypeError(msg("tame() 정렬 시 서로 다른 타입의 정렬 키를 섞어서 비교할 수 없습니다.", "Cannot mix different sort key types in tame()."))
                key_kind = cur_kind
                decorated.append((k, item))
            decorated.sort(key=lambda pair: pair[0], reverse=reverse)
            with obj._lock:
                obj.ensure_uncollared()
                if len(obj) != len(snap) or any(a is not b for a, b in zip(obj, snap)):
                    raise LustRuntimeError(msg("tame() 정렬 중 원본 리스트가 수정되어 정렬을 완료할 수 없습니다.", "Source List was modified during tame() sorting."))
                obj[:] = [pair[1] for pair in decorated]
            return obj
        fn = _tame
    elif attr == "dressup":
        def _dress_up(f: Any) -> LustList:
            interp._ensure_callable(f, "List.dressup")
            call_line = interp._current_call_line()
            return LustList(interp.call_function(f, [x], call_line) for x in list(obj))
        fn = _dress_up
    elif attr == "seduce":
        def _seduce(f: Any) -> LustList:
            interp._ensure_callable(f, "List.seduce")
            call_line = interp._current_call_line()
            return LustList(x for x in list(obj) if is_truthy(interp.call_function(f, [x], call_line)))
        fn = _seduce
    elif attr == "melt":
        def _melt_into(f: Any, initial: Any) -> Any:
            interp._ensure_callable(f, "List.melt")
            call_line = interp._current_call_line()
            acc = initial
            for x in list(obj):
                acc = interp.call_function(f, [acc, x], call_line)
            return acc
        fn = _melt_into
    elif attr == "stroke":
        def _stroke(f: Any) -> None:
            interp._ensure_callable(f, "List.stroke")
            call_line = interp._current_call_line()
            for x in list(obj):
                interp.call_function(f, [x], call_line)
        fn = _stroke
    elif attr == "holds":
        fn = lambda item: container_contains(obj, item)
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
                raise LustTypeError(msg("lace()의 구분자(sep)는 문자열(String)이어야 합니다.", "lace() separator (sep) must be a String."))
            call_line = interp._current_call_line()
            snap = list(obj)
            if not snap:
                return ""
            sep_len = len(sep)
            total_len = sep_len * (len(snap) - 1)
            ensure_string_length(total_len, call_line, label="lace()", limit=interp.MAX_PANT_LENGTH)
            parts: list[str] = []
            for x in snap:
                piece = format_lust_value(x, _line=call_line)
                total_len += len(piece)
                ensure_string_length(total_len, call_line, label="lace()", limit=interp.MAX_PANT_LENGTH)
                parts.append(piece)
            return sep.join(parts)
        fn = _lace
    elif attr == "peel":
        fn = lambda start=0, end=None: slice_peel(obj, start, end)
    elif attr == "holdback":
        def _hold_back(count: Any = 1) -> LustList:
            if not _is_int(count) or count < 0: raise LustTypeError(msg("holdback()에는 0 이상의 정수가 필요합니다.", "holdback() requires a non-negative integer."))
            return LustList(obj) if count == 0 else LustList() if (not obj or count >= len(obj)) else LustList(obj[:-count])
        fn = _hold_back
    return LustBuiltin(f"List.{attr}", fn) if fn is not None else None


def _resolve_dict_method(interp: Interpreter, obj: LustDict, attr: str) -> Optional[LustBuiltin]:
    fn: Optional[Callable[..., Any]] = None
    if attr == "kinks": fn = lambda: LustList(obj.keys())
    elif attr == "desires": fn = lambda: LustList(obj.values())
    elif attr == "pairs": fn = lambda: LustList(LustList([k, v]) for k, v in obj.items())
    elif attr == "holds":
        fn = lambda k: container_contains(obj, k)
    elif attr == "peek":
        def _peek(k: Any, default: Any = None) -> Any:
            try:
                key = ensure_dict_key(k)
            except TabooKeyError:
                return default
            return obj.get(key, default)
        fn = _peek
    elif attr == "unfasten":
        fn = lambda k: obj.pop_required(ensure_dict_key(k))
    elif attr == "entangle":
        def _entangle(other: Any) -> LustDict:
            if not isinstance(other, LustDict): raise LustTypeError(msg("entangle()에는 딕셔너리를 넘겨야 합니다.", "entangle() requires a Dict."))
            merged = LustDict(obj)
            merged.update(other)
            return merged
        fn = _entangle
    elif attr == "absorb":
        def _absorb(other: Any) -> LustDict:
            if not isinstance(other, LustDict): raise LustTypeError(msg("absorb()에는 딕셔너리를 넘겨야 합니다.", "absorb() requires a Dict."))
            snap = other.items()
            with obj._lock:
                obj.ensure_uncollared()
                obj.update(snap)
                return obj
        fn = _absorb
    elif attr == "seduce":
        def _seduce(f: Any) -> LustDict:
            interp._ensure_callable(f, "Dict.seduce")
            call_line = interp._current_call_line()
            res = LustDict()
            for k, v in obj.items():
                if is_truthy(interp.call_function(f, [k, v], call_line)):
                    res[k] = v
            return res
        fn = _seduce
    return LustBuiltin(f"Dict.{attr}", fn) if fn is not None else None


def _resolve_harem_method(interp: Interpreter, obj: LustHarem, attr: str) -> Optional[LustBuiltin]:
    fn: Optional[Callable[..., Any]] = None
    set_ops = {
        "entangle": obj.union, "overlap": obj.intersection, "exclude": obj.difference,
        "clash": obj.symmetric_difference, "submits": obj.issubset, "dominates": obj.issuperset,
    }
    if attr in set_ops:
        op_fn = set_ops[attr]
        def _set_op(other: Any) -> Any:
            if not isinstance(other, LustHarem):
                raise LustTypeError(msg(f"Harem.{attr}()에는 하렘(Harem)을 넘겨야 합니다.", f"Harem.{attr}() requires a Harem."))
            return op_fn(other)
        fn = _set_op
    elif attr == "claim":
        def _claim(*items: Any) -> LustHarem:
            if not items: raise LustTypeError(msg("Harem.claim()에는 최소 1개의 요소가 필요합니다.", "Harem.claim() requires at least 1 element."))
            obj.add_many(items)
            return obj
        fn = _claim
    elif attr == "banish":
        def _banish(item: Any) -> LustHarem:
            obj.remove(item)
            return obj
        fn = _banish
    elif attr == "release": fn = lambda item: obj.discard(item)
    elif attr == "holds": fn = lambda item: container_contains(obj, item)
    elif attr == "lineup": fn = lambda: obj.to_list()
    elif attr == "seduce":
        def _seduce(f: Any) -> LustHarem:
            interp._ensure_callable(f, "Harem.seduce")
            call_line = interp._current_call_line()
            return LustHarem([x for x in obj.to_list() if is_truthy(interp.call_function(f, [x], call_line))])
        fn = _seduce
    elif attr == "dressup":
        def _dress_up(f: Any) -> LustHarem:
            interp._ensure_callable(f, "Harem.dressup")
            call_line = interp._current_call_line()
            return LustHarem([interp.call_function(f, [x], call_line) for x in obj.to_list()])
        fn = _dress_up
    elif attr == "stroke":
        def _stroke(f: Any) -> None:
            interp._ensure_callable(f, "Harem.stroke")
            call_line = interp._current_call_line()
            for x in obj.to_list():
                interp.call_function(f, [x], call_line)
        fn = _stroke
    return LustBuiltin(f"Harem.{attr}", fn) if fn is not None else None


def _resolve_string_method(interp: Interpreter, obj: str, attr: str) -> Optional[LustBuiltin]:
    fn: Optional[Callable[..., Any]] = None
    if attr == "scream": fn = lambda: obj.upper()
    elif attr == "purr": fn = lambda: obj.lower()
    elif attr == "undress":
        def _undress(chars: Any = None) -> str:
            if chars is not None and not isinstance(chars, str):
                raise LustTypeError(msg("undress()의 제거 문자 인자는 문자열(String)이거나 dry여야 합니다.", "undress() chars argument must be a String or dry."))
            return obj.strip(chars)
        fn = _undress
    elif attr == "tear":
        def _tear(sep: Any = None) -> LustList:
            if sep is None:
                return LustList(obj.split())
            if not isinstance(sep, str):
                raise LustTypeError(msg("tear()의 구분자(sep)는 문자열(String)이거나 dry여야 합니다.", "tear() separator (sep) must be a String or dry."))
            if sep == "":
                raise LustRuntimeError(msg("tear()의 구분자는 빈 문자열일 수 없습니다.", "tear() separator cannot be an empty String."))
            return LustList(obj.split(sep))
        fn = _tear
    elif attr == "swap":
        def _swap(old: Any, new: Any) -> str:
            if not isinstance(old, str) or not isinstance(new, str):
                raise LustTypeError(msg("swap()의 인자는 모두 문자열(String)이어야 합니다.", "All arguments to swap() must be Strings."))
            if old == "":
                new_len = len(obj) + (len(obj) + 1) * len(new)
            elif len(new) > len(old):
                new_len = len(obj) + obj.count(old) * (len(new) - len(old))
            else:
                new_len = len(obj)
            ensure_string_length(new_len, label="swap()", limit=interp.MAX_PANT_LENGTH)
            return obj.replace(old, new)
        fn = _swap
    elif attr == "holds":
        fn = lambda sub: container_contains(obj, sub)
    elif attr == "leadswith":
        def _leads_with(prefix: Any) -> bool:
            if not isinstance(prefix, str):
                raise LustTypeError(msg("leadswith()의 인자는 문자열(String)이어야 합니다.", "leadswith() argument must be a String."))
            return obj.startswith(prefix)
        fn = _leads_with
    elif attr == "trailswith":
        def _trails_with(suffix: Any) -> bool:
            if not isinstance(suffix, str):
                raise LustTypeError(msg("trailswith()의 인자는 문자열(String)이어야 합니다.", "trailswith() argument must be a String."))
            return obj.endswith(suffix)
        fn = _trails_with
    elif attr == "peel":
        fn = lambda start=0, end=None: slice_peel(obj, start, end)
    elif attr == "muffle":
        def _muffle(mask: Any = "*") -> str:
            if not isinstance(mask, str):
                raise LustTypeError(msg("muffle()의 마스킹 문자는 문자열(String)이어야 합니다.", "muffle() mask must be a String."))
            if len(mask) > 1:
                non_ws = sum(1 for ch in obj if not ch.isspace())
                new_len = (len(obj) - non_ws) + non_ws * len(mask)
                ensure_string_length(new_len, label="muffle()", limit=interp.MAX_PANT_LENGTH)
            return "".join(ch if ch.isspace() else mask for ch in obj)
        fn = _muffle
    elif attr == "pant":
        def _pant(n: Any) -> str:
            if not _is_int(n) or n < 0: raise LustTypeError(msg("pant()에는 0 이상의 정수가 필요합니다.", "pant() requires a non-negative integer."))
            if not obj or n == 0: return ""
            if n > interp.MAX_PANT_LENGTH // len(obj):
                raise LustRuntimeError(msg(f"pant() 결과 문자열 길이가 허용 한도({interp.MAX_PANT_LENGTH}자)를 초과합니다.", f"pant() result length exceeds the allowed limit ({interp.MAX_PANT_LENGTH} chars)."))
            return obj * n
        fn = _pant
    elif attr == "depth": fn = lambda: len(obj)
    return LustBuiltin(f"String.{attr}", fn) if fn is not None else None


def resolve_builtin_member(interp: Interpreter, obj: Any, attr: str, line: int) -> Optional[LustBuiltin]:
    if isinstance(obj, (LustList, LustDict, LustHarem)):
        common = _resolve_collection_common_method(obj, attr)
        if common is not None:
            return common
    if isinstance(obj, LustList): return _resolve_list_method(interp, obj, attr)
    if isinstance(obj, LustDict): return _resolve_dict_method(interp, obj, attr)
    if isinstance(obj, LustHarem): return _resolve_harem_method(interp, obj, attr)
    if isinstance(obj, str): return _resolve_string_method(interp, obj, attr)
    return None
