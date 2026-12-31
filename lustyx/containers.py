"""Core runtime values, collections, equality, type names, and formatting for Lustyx."""

from __future__ import annotations

from dataclasses import dataclass
import inspect
import json
import math
import threading
from typing import TYPE_CHECKING, Any, Callable, Optional

from .errors import (
    BoundaryViolationError,
    CollarViolationError,
    HardLimitError,
    LustNameError,
    LustRuntimeError,
    LustTypeError,
    OverstimulatedError,
    TabooKeyError,
)
from .oop import BoundMethod, LustInstance, LustRole, StaticMethodRef
from .i18n import msg

if TYPE_CHECKING:
    from pathlib import Path
    from .environment import Environment, VariableCell


def _is_int(val: Any) -> bool:
    return isinstance(val, int) and not isinstance(val, bool)


def _is_number(val: Any) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool)


def is_truthy(val: Any) -> bool:
    if val is None or val is False:
        return False
    if isinstance(val, (int, float)) and val == 0:
        return False
    if isinstance(val, (str, list, LustDict, LustHarem)) and len(val) == 0:
        return False
    return True


def ensure_dict_key(key: Any, line: Optional[int] = None) -> Any:
    if isinstance(key, float) and math.isnan(key):
        raise TabooKeyError(msg("NaN은 딕셔너리 키로 사용할 수 없습니다.", "NaN cannot be used as a Dict key."), line)
    if isinstance(key, (str, int, float, bool)) or key is None:
        return key
    raise TabooKeyError(msg(f"딕셔너리 키로 쓸 수 없는 금기 타입입니다: {lust_type_name(key)}", f"Taboo type cannot be used as a Dict key: {lust_type_name(key)}."), line)


MAX_COLLECTION_DEPTH = 256
MAX_STRING_LENGTH = 10_000_000


def ensure_string_length(
    length: int,
    line: Optional[int] = None,
    *,
    label: Optional[str] = None,
    limit: int = MAX_STRING_LENGTH,
) -> None:
    if length > limit:
        if label:
            raise LustRuntimeError(
                msg(
                    f"{label} 결과 문자열 길이가 허용 한도({limit}자)를 초과합니다.",
                    f"{label} result length exceeds the allowed limit ({limit} chars).",
                ),
                line,
            )
        raise LustRuntimeError(
            msg(
                f"문자열 길이가 허용 한도({limit}자)를 초과합니다.",
                f"String length exceeds the allowed limit ({limit} chars).",
            ),
            line,
        )


def _lust_equal(
    a: Any,
    b: Any,
    _seen: Optional[set[tuple[int, int]]] = None,
    _depth: int = 0,
) -> bool:
    """Bool(hard/soft)과 Number(1/0)를 엄격히 구분하는 재귀 동등 비교."""
    if (isinstance(a, float) and math.isnan(a)) or (isinstance(b, float) and math.isnan(b)):
        return False
    if a is b:
        return True
    if isinstance(a, bool) or isinstance(b, bool):
        return isinstance(a, bool) and isinstance(b, bool) and a is b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return a == b
    if (isinstance(a, list) and isinstance(b, list)) or (isinstance(a, LustDict) and isinstance(b, LustDict)):
        if _depth >= MAX_COLLECTION_DEPTH:
            raise OverstimulatedError(msg("동등 비교 중첩 깊이가 허용 한도를 초과했습니다.", "Equality comparison nesting depth exceeded the allowed limit."))
        pair = (id(a), id(b))
        seen = set() if _seen is None else _seen
        if pair in seen:
            return True
        seen.add(pair)
        try:
            next_depth = _depth + 1
            if isinstance(a, list):
                a_snap = list(a)
                b_snap = list(b)
                if len(a_snap) != len(b_snap):
                    return False
                for x, y in zip(a_snap, b_snap):
                    if not _lust_equal(x, y, seen, next_depth):
                        return False
                return True
            with a._lock:
                a_snap = list(a._data.items())
            with b._lock:
                b_snap = dict(b._data)
            if len(a_snap) != len(b_snap):
                return False
            for k, v in a_snap:
                if k not in b_snap or not _lust_equal(v, b_snap[k], seen, next_depth):
                    return False
            return True
        except RecursionError:
            raise OverstimulatedError(msg("동등 비교 중첩 깊이가 허용 한도를 초과했습니다.", "Equality comparison nesting depth exceeded the allowed limit.")) from None
        finally:
            seen.discard(pair)
    if isinstance(a, LustHarem) and isinstance(b, LustHarem):
        with a._lock:
            a_snap = set(a._data)
        with b._lock:
            b_snap = set(b._data)
        return a_snap == b_snap
    if isinstance(a, LustScar) and isinstance(b, LustScar):
        return (a.kind, a.message, a.line, a.file) == (b.kind, b.message, b.line, b.file)
    if isinstance(a, (list, LustDict, LustHarem, LustScar)) or isinstance(b, (list, LustDict, LustHarem, LustScar)):
        return False
    return bool(a == b)


class _CollarMixin:
    """collar / uncollar / iscollared 잠금 상태 관리 믹스인."""

    def _init_collar(self) -> None:
        self._lock = threading.RLock()
        self._collared = False
        self._has_collar_key = False
        self._collar_key: Any = None

    def ensure_uncollared(self, line: Optional[int] = None) -> None:
        with self._lock:
            if self._collared:
                raise CollarViolationError(msg("collar로 잠겨 있는 컬렉션은 수정할 수 없습니다.", "Cannot modify a collection locked with a collar."), line)

    def apply_collar(self, args: tuple[Any, ...], line: Optional[int] = None) -> Any:
        if len(args) > 1:
            raise LustTypeError(msg("collar()는 생략하거나 열쇠 1개만 전달할 수 있습니다.", "collar() accepts at most 1 key argument."), line)
        if len(args) == 1 and isinstance(args[0], float) and math.isnan(args[0]):
            raise TabooKeyError(msg("NaN은 collar 열쇠로 사용할 수 없습니다.", "NaN cannot be used as a collar key."), line)
        with self._lock:
            if self._collared:
                raise CollarViolationError(msg("이미 collar가 채워져 있습니다.", "This collection is already collared."), line)
            self._collared = True
            self._has_collar_key = len(args) == 1
            self._collar_key = args[0] if self._has_collar_key else None
        return self

    def release_collar(self, args: tuple[Any, ...], line: Optional[int] = None) -> Any:
        with self._lock:
            if not self._collared:
                raise CollarViolationError(msg("채워져 있지도 않은 collar를 풀려고 했습니다.", "Cannot uncollar a collection that is not collared."), line)
            if not self._has_collar_key:
                raise CollarViolationError(msg("열쇠 없는 영구 collar는 절대 풀 수 없습니다.", "A permanent keyless collar can never be removed."), line)
            if len(args) != 1:
                raise CollarViolationError(msg("collar를 풀려면 올바른 열쇠 1개가 필요합니다.", "Uncollaring requires exactly 1 matching key."), line)
            if not _lust_equal(args[0], self._collar_key):
                raise CollarViolationError(msg("collar 열쇠가 일치하지 않습니다.", "Collar key does not match."), line)
            self._collared = False
            self._has_collar_key = False
            self._collar_key = None
        return self


class _LustKey:
    """Dict/Harem 내부 키 래퍼: Bool(hard/soft)과 Number(1/0)의 해시·동등 충돌 방지."""

    __slots__ = ("value", "_tag")

    def __init__(self, value: Any) -> None:
        self.value = value
        self._tag = 0 if value is None else 1 if isinstance(value, bool) else 2 if isinstance(value, (int, float)) else 3

    def __hash__(self) -> int:
        return hash((self._tag, self.value))

    def __eq__(self, other: object) -> bool:
        return isinstance(other, _LustKey) and self._tag == other._tag and self.value == other.value


class LustList(_CollarMixin, list):
    """collar 잠금을 지원하는 Lustyx 리스트."""

    def __init__(self, iterable: Any = ()) -> None:
        super().__init__(iterable)
        self._init_collar()

    def __eq__(self, other: object) -> bool:
        return isinstance(other, list) and _lust_equal(self, other)


class LustDict(_CollarMixin):
    """collar 잠금과 Bool/Number 키 분리, 삽입 순서 보존을 지원하는 딕셔너리."""

    _lust_type_name = "Dict"

    def __init__(self, mapping: Any = ()) -> None:
        self._init_collar()
        self._data: dict[_LustKey, Any] = {}
        if isinstance(mapping, LustDict):
            with mapping._lock:
                self._data = dict(mapping._data)
        else:
            pairs = mapping.items() if isinstance(mapping, dict) else mapping
            for k, v in pairs:
                self._data[_LustKey(k)] = v

    def __len__(self) -> int:
        with self._lock:
            return len(self._data)

    def __contains__(self, key: Any) -> bool:
        with self._lock:
            return _LustKey(key) in self._data

    def __getitem__(self, key: Any) -> Any:
        with self._lock:
            return self._data[_LustKey(key)]

    def __setitem__(self, key: Any, value: Any) -> None:
        with self._lock:
            self._data[_LustKey(key)] = value

    def get(self, key: Any, default: Any = None) -> Any:
        with self._lock:
            return self._data.get(_LustKey(key), default)

    def pop(self, key: Any) -> Any:
        with self._lock:
            return self._data.pop(_LustKey(key))

    @staticmethod
    def _missing_key_error(key: Any, line: Optional[int]) -> HardLimitError:
        return HardLimitError(msg(f"존재하지 않는 키 '{_safe_error_repr(key)}' — 하드 리밋에 손을 댔습니다.", f"Key '{_safe_error_repr(key)}' does not exist — hit a hard limit."), line)

    def get_required(self, key: Any, line: Optional[int] = None, *, check_uncollared: bool = False) -> Any:
        with self._lock:
            if check_uncollared:
                self.ensure_uncollared(line)
            try:
                return self._data[_LustKey(key)]
            except KeyError:
                raise self._missing_key_error(key, line) from None

    def pop_required(self, key: Any, line: Optional[int] = None) -> Any:
        with self._lock:
            self.ensure_uncollared(line)
            try:
                return self._data.pop(_LustKey(key))
            except KeyError:
                raise self._missing_key_error(key, line) from None

    def keys(self) -> list[Any]:
        with self._lock:
            return [k.value for k in self._data]

    def values(self) -> list[Any]:
        with self._lock:
            return list(self._data.values())

    def items(self) -> list[tuple[Any, Any]]:
        with self._lock:
            return [(k.value, v) for k, v in self._data.items()]

    def update(self, other: Any) -> None:
        items = other.items() if isinstance(other, (LustDict, dict)) else list(other)
        with self._lock:
            for k, v in items:
                self._data[_LustKey(k)] = v

    def clear(self) -> None:
        with self._lock:
            self._data.clear()

    def __eq__(self, other: object) -> bool:
        return isinstance(other, LustDict) and _lust_equal(self, other)

    def __repr__(self) -> str:
        return format_lust_value(self)


class LustHarem(_CollarMixin):
    """collar 잠금, Bool/Number 키 분리, 삽입 순서 보존을 지원하는 집합(Harem)."""

    _lust_type_name = "Harem"

    def __init__(self, items: Any = (), line: Optional[int] = None) -> None:
        self._init_collar()
        self._data: dict[_LustKey, None] = {}
        if isinstance(items, LustHarem):
            with items._lock:
                self._data = dict(items._data)
        else:
            for item in items:
                self._data[_LustKey(ensure_dict_key(item, line))] = None

    def __len__(self) -> int:
        with self._lock:
            return len(self._data)

    def __contains__(self, item: Any) -> bool:
        try:
            k = ensure_dict_key(item)
        except TabooKeyError:
            return False
        with self._lock:
            return _LustKey(k) in self._data

    def add_many(self, items: Any, line: Optional[int] = None) -> None:
        keys = [_LustKey(ensure_dict_key(item, line)) for item in items]
        with self._lock:
            self.ensure_uncollared(line)
            for lk in keys:
                self._data[lk] = None

    def remove(self, item: Any, line: Optional[int] = None) -> None:
        lk = _LustKey(ensure_dict_key(item, line))
        with self._lock:
            self.ensure_uncollared(line)
            if lk not in self._data:
                raise HardLimitError(
                    msg(f"하렘(Harem)에 존재하지 않는 요소 '{_safe_error_repr(item)}'을(를) 제거할 수 없습니다.", f"Cannot remove non-existent element '{_safe_error_repr(item)}' from Harem."), line
                )
            del self._data[lk]

    def discard(self, item: Any, line: Optional[int] = None) -> bool:
        with self._lock:
            self.ensure_uncollared(line)
            try:
                lk = _LustKey(ensure_dict_key(item, line))
            except TabooKeyError:
                return False
            if lk in self._data:
                del self._data[lk]
                return True
            return False

    def clear(self, line: Optional[int] = None) -> None:
        with self._lock:
            self.ensure_uncollared(line)
            self._data.clear()

    def to_list(self) -> LustList:
        with self._lock:
            return LustList(k.value for k in self._data)

    def _snapshot_keys(self) -> list[_LustKey]:
        with self._lock:
            return list(self._data)

    @staticmethod
    def _from_keys(keys: list[_LustKey]) -> LustHarem:
        res = LustHarem()
        for lk in keys:
            res._data[lk] = None
        return res

    def union(self, other: LustHarem) -> LustHarem:
        if self is other:
            return LustHarem(self)
        return self._from_keys(self._snapshot_keys() + other._snapshot_keys())

    def intersection(self, other: LustHarem) -> LustHarem:
        if self is other:
            return LustHarem(self)
        a_keys = self._snapshot_keys()
        b_set = set(other._snapshot_keys())
        return self._from_keys([k for k in a_keys if k in b_set])

    def difference(self, other: LustHarem) -> LustHarem:
        if self is other:
            return LustHarem()
        a_keys = self._snapshot_keys()
        b_set = set(other._snapshot_keys())
        return self._from_keys([k for k in a_keys if k not in b_set])

    def symmetric_difference(self, other: LustHarem) -> LustHarem:
        if self is other:
            return LustHarem()
        a_keys = self._snapshot_keys()
        b_keys = other._snapshot_keys()
        a_set, b_set = set(a_keys), set(b_keys)
        return self._from_keys([k for k in a_keys if k not in b_set] + [k for k in b_keys if k not in a_set])

    def issubset(self, other: LustHarem) -> bool:
        if self is other:
            return True
        return set(self._snapshot_keys()).issubset(other._snapshot_keys())

    def issuperset(self, other: LustHarem) -> bool:
        if self is other:
            return True
        return set(self._snapshot_keys()).issuperset(other._snapshot_keys())

    def __eq__(self, other: object) -> bool:
        return isinstance(other, LustHarem) and _lust_equal(self, other)

    def __repr__(self) -> str:
        return format_lust_value(self)


@dataclass(frozen=True)
class LustType:
    """전역 상수로 바인딩되는 17종 내장 타입 객체."""

    _lust_type_name = "Type"

    name: str

    def matches(self, val: Any) -> bool:
        return lust_type_name(val) == self.name


@dataclass(frozen=True)
class LustErrorType:
    """전역 상수로 바인딩되는 25종 런타임 예외 타입 객체 (직접 호출 불가)."""

    _lust_type_name = "ErrorType"

    name: str
    exc_cls: type[LustRuntimeError]


class LustScar:
    """punish 블록에서 포착되는 구조화 에러 객체."""

    _lust_type_name = "Scar"

    def __init__(self, exc: LustRuntimeError) -> None:
        self._exc = exc

    @property
    def kind(self) -> str: return self._exc.kind

    @property
    def message(self) -> str: return self._exc.raw_message

    @property
    def line(self) -> Optional[int]: return self._exc.line

    @property
    def file(self) -> Optional[str]: return self._exc.file

    @property
    def trace(self) -> LustList:
        return LustList(LustDict({"name": f.name, "file": f.file, "line": f.line}) for f in self._exc.trace)

    @property
    def traceback(self) -> str: return self._exc.format_full()

    @property
    def summary(self) -> str: return self._exc.format_summary()

    def matches_type(self, target: LustErrorType) -> bool:
        return isinstance(self._exc, target.exc_cls)

    def __eq__(self, other: object) -> bool:
        return isinstance(other, LustScar) and _lust_equal(self, other)

    def __repr__(self) -> str:
        return self.summary


class LustModule:
    """invite로 불러온 모듈 네임스페이스 객체."""

    _lust_type_name = "Module"

    def __init__(
        self,
        name: str,
        exports: dict[str, Any],
        source: str = "<builtin>",
        cells: Optional[dict[str, VariableCell]] = None,
        private_names: Optional[set[str]] = None,
    ) -> None:
        self.name = name
        self.exports = exports
        self.source = source
        self._cells = cells
        self._private_names: set[str] = set(private_names) if private_names else set()

    def is_private(self, attr: str) -> bool:
        return attr in self._private_names

    def has_attr(self, attr: str) -> bool:
        if attr in self._private_names:
            return False
        if self._cells is not None:
            return attr in self._cells
        return attr in self.exports

    def get_attr(self, attr: str, line: Optional[int] = None) -> Any:
        if attr in self._private_names:
            raise BoundaryViolationError(
                msg(f"모듈 '{self.name}'의 비공개(locked) 멤버 '{attr}'에는 외부에서 접근할 수 없습니다.", f"Cannot access locked private member '{attr}' of module '{self.name}' from outside."), line
            )
        if self._cells is not None and attr in self._cells:
            return self._cells[attr].value
        if attr in self.exports:
            return self.exports[attr]
        raise LustNameError(msg(f"모듈 '{self.name}'에 '{attr}' 멤버가 없습니다.", f"Module '{self.name}' has no member '{attr}'."), line)

    def __repr__(self) -> str:
        return f"<module '{self.name}' ({self.source})>"


class LustBuiltin:
    """파이썬 함수 내부 속성 노출을 막는 내장 함수 래퍼."""

    _lust_type_name = "Pose"

    def __init__(self, name: str, fn: Callable[..., Any]) -> None:
        self.name = name
        self.fn = fn
        try:
            self.signature: Optional[inspect.Signature] = inspect.signature(fn)
        except (TypeError, ValueError):
            self.signature = None

    def __repr__(self) -> str:
        return f"<position {self.name}>"


@dataclass(slots=True)
class ParamSpec:
    name: str
    default: Optional[Any] = None


@dataclass(eq=False)
class LustFunction:
    _lust_type_name = "Pose"

    name: str
    params: list[ParamSpec]
    body: Any
    is_block: bool
    closure: Environment
    gag: bool = False
    blindfold: bool = False
    source_file: str = "<main>"
    enclosing_class: Optional[LustRole] = None
    source_path: Optional[Path] = None

    def __repr__(self) -> str:
        return f"<position {self.name}>"


_CALLABLE_TYPES = (LustFunction, BoundMethod, StaticMethodRef, LustBuiltin, LustRole)
CALLABLE_CAST_TYPES: frozenset[str] = frozenset({"String", "Number", "Bool", "List", "Harem"})


def _is_callable(obj: Any) -> bool:
    return isinstance(obj, _CALLABLE_TYPES) or (isinstance(obj, LustType) and obj.name in CALLABLE_CAST_TYPES)


def lust_type_name(val: Any) -> str:
    if val is None: return "Dry"
    if isinstance(val, bool): return "Bool"
    if isinstance(val, (int, float)): return "Number"
    if isinstance(val, str): return "String"
    if isinstance(val, list): return "List"
    if isinstance(val, LustInstance): return val.role.name
    tname = getattr(type(val), "_lust_type_name", None)
    if tname is not None:
        return tname
    return type(val).__name__


def format_lust_value(
    value: Any,
    _seen: Optional[set[int]] = None,
    *,
    _in_container: bool = False,
    _line: Optional[int] = None,
    _allow_voice: bool = True,
    _depth: int = 0,
    _budget: Optional[list[int]] = None,
) -> str:
    budget = [0] if _budget is None else _budget
    if _in_container and isinstance(value, str):
        rendered = json.dumps(value, ensure_ascii=False)
        budget[0] += len(rendered)
        ensure_string_length(budget[0], _line)
        return rendered
    if value is True:
        budget[0] += 4
        ensure_string_length(budget[0], _line)
        return "hard"
    if value is False:
        budget[0] += 4
        ensure_string_length(budget[0], _line)
        return "soft"
    if value is None:
        budget[0] += 3
        ensure_string_length(budget[0], _line)
        return "dry"
    if _allow_voice and isinstance(value, LustInstance) and value._interpreter is not None:
        moan_m = None
        for cls in reversed(value.role.lineage()):
            if "voice" in cls._own_inst_field_names:
                moan_m = None
                break
            cand = cls.methods.get("voice")
            if cand is not None and cand.visibility != "locked":
                moan_m = cand
                break
        if moan_m is not None and moan_m.visibility == "exposed":
            rendered = value._interpreter.call_function(BoundMethod(value, moan_m), [], _line)
            if not isinstance(rendered, str):
                raise LustTypeError(msg(f"'{value.role.name}.voice()'는 문자열(String)을 반환해야 합니다.", f"'{value.role.name}.voice()' must return a String."), _line)
            budget[0] += len(rendered)
            ensure_string_length(budget[0], _line)
            return rendered
    if isinstance(value, LustScar):
        rendered = value.summary
        budget[0] += len(rendered)
        ensure_string_length(budget[0], _line)
        return rendered
    if isinstance(value, LustType):
        rendered = f"<Type {value.name}>"
        budget[0] += len(rendered)
        ensure_string_length(budget[0], _line)
        return rendered
    if isinstance(value, LustErrorType):
        rendered = f"<ErrorType {value.name}>"
        budget[0] += len(rendered)
        ensure_string_length(budget[0], _line)
        return rendered
    if isinstance(value, LustHarem):
        if _depth >= MAX_COLLECTION_DEPTH:
            raise OverstimulatedError(msg("문자열 변환 중첩 깊이가 허용 한도를 초과했습니다.", "String conversion nesting depth exceeded the allowed limit."), _line)
        items = value.to_list()
        budget[0] += 9  # "harem([" + "])"
        if len(items) > 1:
            budget[0] += 2 * (len(items) - 1)
        ensure_string_length(budget[0], _line)
        parts: list[str] = []
        next_depth = _depth + 1
        for v in items:
            parts.append(format_lust_value(v, _in_container=True, _line=_line, _allow_voice=_allow_voice, _depth=next_depth, _budget=budget))
        return "harem([" + ", ".join(parts) + "])"
    if isinstance(value, (list, LustDict)):
        if _depth >= MAX_COLLECTION_DEPTH:
            raise OverstimulatedError(msg("문자열 변환 중첩 깊이가 허용 한도를 초과했습니다.", "String conversion nesting depth exceeded the allowed limit."), _line)
        seen = set() if _seen is None else _seen
        obj_id = id(value)
        if obj_id in seen:
            budget[0] += 5
            ensure_string_length(budget[0], _line)
            return "[...]" if isinstance(value, list) else "{...}"
        seen.add(obj_id)
        try:
            next_depth = _depth + 1
            if isinstance(value, list):
                snap = list(value)
                budget[0] += 2  # "[]"
                if len(snap) > 1:
                    budget[0] += 2 * (len(snap) - 1)
                ensure_string_length(budget[0], _line)
                parts = []
                for v in snap:
                    parts.append(format_lust_value(v, seen, _in_container=True, _line=_line, _allow_voice=_allow_voice, _depth=next_depth, _budget=budget))
                return "[" + ", ".join(parts) + "]"
            entries = value.items()
            budget[0] += 2  # "{}"
            if len(entries) > 1:
                budget[0] += 2 * (len(entries) - 1)
            budget[0] += 2 * len(entries)  # ": "
            ensure_string_length(budget[0], _line)
            items = []
            for k, v in entries:
                ks = format_lust_value(k, seen, _in_container=True, _line=_line, _allow_voice=_allow_voice, _depth=next_depth, _budget=budget)
                vs = format_lust_value(v, seen, _in_container=True, _line=_line, _allow_voice=_allow_voice, _depth=next_depth, _budget=budget)
                items.append(f"{ks}: {vs}")
            return "{" + ", ".join(items) + "}"
        except RecursionError:
            raise OverstimulatedError(msg("문자열 변환 중첩 깊이가 허용 한도를 초과했습니다.", "String conversion nesting depth exceeded the allowed limit."), _line) from None
        finally:
            seen.discard(obj_id)
    try:
        rendered = str(value)
    except ValueError:
        raise LustRuntimeError(msg("정수의 자릿수가 문자열 변환 허용 한도를 초과했습니다.", "Integer digit count exceeded the string conversion limit."), _line)
    budget[0] += len(rendered)
    ensure_string_length(budget[0], _line)
    return rendered


def _safe_error_repr(val: Any) -> str:
    if isinstance(val, int) and not isinstance(val, bool) and val.bit_length() >= 14000:
        return msg("(초대형 정수)", "(huge integer)")
    if isinstance(val, bool):
        return "hard" if val else "soft"
    if val is None:
        return "dry"
    if isinstance(val, str):
        return val
    try:
        return format_lust_value(val, _allow_voice=False)
    except Exception:
        return f"<{lust_type_name(val)}>"
