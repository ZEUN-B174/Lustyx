from __future__ import annotations

from dataclasses import dataclass
import inspect
import json
import math
import queue
import sys
import threading
import time
from typing import TYPE_CHECKING, Any, Callable, NamedTuple, Optional
import weakref

from .errors import (
    BoundaryViolationError,
    ChastityViolationError,
    CollarViolationError,
    HardLimitError,
    LustExit,
    LustNameError,
    LustRuntimeError,
    LustTypeError,
    OverstimulatedError,
    TabooKeyError,
    TangledBondageError,
)

if TYPE_CHECKING:
    from pathlib import Path
    from .ast_nodes import RoleFieldDecl
    from .environment import Environment, VariableCell
    from .interpreter import Interpreter


# =============================================================================
# 2. Runtime Values, Equality, Formatting & Type Objects
# =============================================================================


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
        raise TabooKeyError("NaN은 딕셔너리 키로 사용할 수 없습니다.", line)
    if isinstance(key, (str, int, float, bool)) or key is None:
        return key
    raise TabooKeyError(f"딕셔너리 키로 쓸 수 없는 금기 타입입니다: {lust_type_name(key)}", line)


def _lust_equal(a: Any, b: Any, _seen: Optional[set[tuple[int, int]]] = None) -> bool:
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
        pair = (id(a), id(b))
        seen = set() if _seen is None else _seen
        if pair in seen:
            return True
        seen.add(pair)
        try:
            if isinstance(a, list):
                a_snap = list(a)
                b_snap = list(b)
                if len(a_snap) != len(b_snap):
                    return False
                return all(_lust_equal(x, y, seen) for x, y in zip(a_snap, b_snap))
            with a._lock:
                a_snap = list(a._data.items())
            with b._lock:
                b_snap = dict(b._data)
            if len(a_snap) != len(b_snap):
                return False
            return all(k in b_snap and _lust_equal(v, b_snap[k], seen) for k, v in a_snap)
        except RecursionError:
            raise OverstimulatedError("동등 비교 중첩 깊이가 허용 한도를 초과했습니다.") from None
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
    """collar / uncollar / is_collared 잠금 상태 관리 믹스인."""

    def _init_collar(self) -> None:
        self._lock = threading.RLock()
        self._collared = False
        self._has_collar_key = False
        self._collar_key: Any = None

    def ensure_uncollared(self, line: Optional[int] = None) -> None:
        with self._lock:
            if self._collared:
                raise CollarViolationError("collar로 잠겨 있는 컬렉션은 수정할 수 없습니다.", line)

    def apply_collar(self, args: tuple[Any, ...], line: Optional[int] = None) -> Any:
        if len(args) > 1:
            raise LustTypeError("collar()는 생략하거나 열쇠 1개만 전달할 수 있습니다.", line)
        if len(args) == 1 and isinstance(args[0], float) and math.isnan(args[0]):
            raise TabooKeyError("NaN은 collar 열쇠로 사용할 수 없습니다.", line)
        with self._lock:
            if self._collared:
                raise CollarViolationError("이미 collar가 채워져 있습니다.", line)
            self._collared = True
            self._has_collar_key = len(args) == 1
            self._collar_key = args[0] if self._has_collar_key else None
        return self

    def release_collar(self, args: tuple[Any, ...], line: Optional[int] = None) -> Any:
        with self._lock:
            if not self._collared:
                raise CollarViolationError("채워져 있지도 않은 collar를 풀려고 했습니다.", line)
            if not self._has_collar_key:
                raise CollarViolationError("열쇠 없는 영구 collar는 절대 풀 수 없습니다.", line)
            if len(args) != 1:
                raise CollarViolationError("collar를 풀려면 올바른 열쇠 1개가 필요합니다.", line)
            if not _lust_equal(args[0], self._collar_key):
                raise CollarViolationError("collar 열쇠가 일치하지 않습니다.", line)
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
        return HardLimitError(f"존재하지 않는 키 '{format_lust_value(key)}' — 하드 리밋에 손을 댔습니다.", line)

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
                    f"하렘(Harem)에 존재하지 않는 요소 '{format_lust_value(item)}'을(를) 제거할 수 없습니다.", line
                )
            del self._data[lk]

    def discard(self, item: Any, line: Optional[int] = None) -> bool:
        lk = _LustKey(ensure_dict_key(item, line))
        with self._lock:
            self.ensure_uncollared(line)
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

    name: str

    def matches(self, val: Any) -> bool:
        return lust_type_name(val) == self.name


@dataclass(frozen=True)
class LustErrorType:
    """전역 상수로 바인딩되는 24종 런타임 예외 타입 객체 (직접 호출 불가)."""

    name: str
    exc_cls: type[LustRuntimeError]


class LustScar:
    """punish 블록에서 포착되는 구조화 에러 객체."""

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
    def trace_text(self) -> str: return self._exc.format_full()

    @property
    def summary(self) -> str: return self._exc.format_summary()

    def matches_type(self, target: LustErrorType) -> bool:
        return isinstance(self._exc, target.exc_cls)

    def __eq__(self, other: object) -> bool:
        return isinstance(other, LustScar) and _lust_equal(self, other)

    def __repr__(self) -> str:
        return self.summary


@dataclass(slots=True)
class FieldSlot:
    cell: VariableCell
    visibility: str
    owner: LustRole
    access_owner: Optional[LustRole] = None


@dataclass(slots=True)
class RoleMethod:
    fn: LustFunction
    visibility: str
    owner_class: LustRole
    access_owner: Optional[LustRole] = None


class ContractMethodSig(NamedTuple):
    name: str
    params: list[ParamSpec]


@dataclass(eq=False)
class LustContract:
    name: str
    methods: list[ContractMethodSig]

    def __repr__(self) -> str:
        return f"<contract {self.name}>"


def _check_member_access(
    member_name: str,
    visibility: str,
    owner: LustRole,
    caller_class: Optional[LustRole],
    line: Optional[int],
    access_owner: Optional[LustRole] = None,
) -> None:
    if visibility == "exposed":
        return
    if visibility == "intimate":
        if caller_class is not None and caller_class.is_sub_of(access_owner or owner):
            return
        raise BoundaryViolationError(
            f"친밀한(intimate) 멤버 '{owner.name}.{member_name}'는 상속 관계 내부에서만 접근할 수 있습니다.", line
        )
    if visibility == "locked":
        if caller_class is owner:
            return
        raise BoundaryViolationError(
            f"잠겨 있는(locked) 멤버 '{owner.name}.{member_name}'에 외부에서 무단 접근했습니다.", line
        )


def _lookup_role_method(
    start_role: LustRole,
    table_attr: str,
    name: str,
    caller_class: Optional[LustRole],
    line: Optional[int],
    *,
    ignore_foreign_locked: bool = False,
) -> Optional[RoleMethod]:
    if table_attr != "static_methods" and caller_class is not None and start_role.is_sub_of(caller_class):
        own = getattr(caller_class, table_attr).get(name)
        if own is not None and own.visibility == "locked":
            return own
    cur: Optional[LustRole] = start_role
    foreign_locked: Optional[RoleMethod] = None
    while cur is not None:
        m = getattr(cur, table_attr).get(name)
        if m is not None:
            if m.visibility == "locked":
                if table_attr == "static_methods" and cur is caller_class:
                    return m
                if foreign_locked is None:
                    foreign_locked = m
            else:
                _check_member_access(name, m.visibility, m.owner_class, caller_class, line, m.access_owner)
                return m
        cur = cur.parent
    if not ignore_foreign_locked and foreign_locked is not None:
        _check_member_access(name, "locked", foreign_locked.owner_class, caller_class, line)
    return None


def _find_locked_owner(
    inst: Optional[LustInstance], role: LustRole, name: str, *, include_methods: bool
) -> Optional[LustRole]:
    fs = (inst._find_any_locked_slot(name, role) if inst is not None else None) or role._find_any_locked_static_slot(name)
    if fs is not None:
        return fs.owner
    if include_methods:
        fm = (role._find_any_locked_in_table("methods", name) if inst is not None else None) or role._find_any_locked_static_method(name)
        if fm is not None:
            return fm.owner_class
    return None


_MISSING_ATTR = object()


class LustRole:
    """Lustyx 클래스(role / dom role) 정의."""

    def __init__(
        self,
        name: str,
        parent: Optional[LustRole],
        contracts: list[LustContract],
        field_decls: list[RoleFieldDecl],
        closure: Environment,
        is_dom: bool = False,
        source_file: str = "<main>",
        source_path: Optional[Path] = None,
    ) -> None:
        self.name = name
        self.parent = parent
        self.contracts = contracts
        self.field_decls = field_decls
        self.closure = closure
        self.is_dom = is_dom
        self.source_file = source_file
        self.source_path = source_path
        self.methods: dict[str, RoleMethod] = {}
        self.static_fields: dict[str, FieldSlot] = {}
        self.static_locked_fields: dict[tuple[LustRole, str], FieldSlot] = {}
        self.static_methods: dict[str, RoleMethod] = {}
        self._own_inst_field_names: set[str] = {fd.name for fd in field_decls if fd.visibility != "locked"}

    def is_sub_of(self, target: LustRole) -> bool:
        cur: Optional[LustRole] = self
        while cur is not None:
            if cur is target:
                return True
            cur = cur.parent
        return False

    def lineage(self) -> list[LustRole]:
        chain: list[LustRole] = []
        cur: Optional[LustRole] = self
        while cur is not None:
            chain.append(cur)
            cur = cur.parent
        chain.reverse()
        return chain

    def all_contracts(self) -> list[LustContract]:
        out: list[LustContract] = []
        for cls in self.lineage():
            for c in cls.contracts:
                if c not in out:
                    out.append(c)
        return out

    def find_method(self, name: str) -> Optional[RoleMethod]:
        cur: Optional[LustRole] = self
        while cur is not None:
            if name in cur.methods:
                return cur.methods[name]
            cur = cur.parent
        return None

    def lookup_init_method(
        self, caller_class: Optional[LustRole], line: Optional[int] = None
    ) -> Optional[RoleMethod]:
        m = self.find_method("init")
        if m is not None:
            _check_member_access("init", m.visibility, m.owner_class, caller_class, line, m.access_owner)
        return m

    def _find_inheritable_in_table(self, table_attr: str, name: str) -> Optional[RoleMethod]:
        cur: Optional[LustRole] = self
        while cur is not None:
            m = getattr(cur, table_attr).get(name)
            if m is not None and m.visibility != "locked":
                return m
            cur = cur.parent
        return None

    def find_inheritable_method(self, name: str) -> Optional[RoleMethod]:
        return self._find_inheritable_in_table("methods", name)

    def find_inheritable_static_method(self, name: str) -> Optional[RoleMethod]:
        return self._find_inheritable_in_table("static_methods", name)

    def find_inheritable_static_field(self, name: str) -> Optional[FieldSlot]:
        cur: Optional[LustRole] = self
        while cur is not None:
            slot = cur.static_fields.get(name)
            if slot is not None:
                return slot
            cur = cur.parent
        return None

    def _find_any_locked_static_slot(self, name: str) -> Optional[FieldSlot]:
        for owner in reversed(self.lineage()):
            slot = owner.static_locked_fields.get((owner, name))
            if slot is not None:
                return slot
        return None

    def _find_any_locked_in_table(self, table_attr: str, name: str) -> Optional[RoleMethod]:
        for owner in reversed(self.lineage()):
            m = getattr(owner, table_attr).get(name)
            if m is not None and m.visibility == "locked":
                return m
        return None

    def _find_any_locked_static_method(self, name: str) -> Optional[RoleMethod]:
        return self._find_any_locked_in_table("static_methods", name)

    def resolve_static_field_cell(
        self, name: str, caller_class: Optional[LustRole], line: Optional[int] = None,
        *, ignore_foreign_locked: bool = False,
    ) -> Optional[VariableCell]:
        cur: Optional[LustRole] = self
        while cur is not None:
            if cur is caller_class:
                own = cur.static_locked_fields.get((cur, name))
                if own is not None:
                    return own.cell
            slot = cur.static_fields.get(name)
            if slot is not None:
                _check_member_access(name, slot.visibility, slot.owner, caller_class, line, slot.access_owner)
                return slot.cell
            cur = cur.parent
        if not ignore_foreign_locked:
            foreign = self._find_any_locked_static_slot(name)
            if foreign is not None:
                _check_member_access(name, "locked", foreign.owner, caller_class, line)
        return None

    def lookup_static_method(
        self, name: str, caller_class: Optional[LustRole], line: Optional[int] = None,
    ) -> Optional[RoleMethod]:
        return _lookup_role_method(
            self, "static_methods", name, caller_class, line, ignore_foreign_locked=True,
        )

    def _resolve_own_locked_static(
        self, name: str, caller_class: Optional[LustRole], *, allow_methods: bool
    ) -> Any:
        if caller_class is not self:
            return _MISSING_ATTR
        own_sf = self.static_locked_fields.get((self, name))
        if own_sf is not None:
            return own_sf.cell.value if allow_methods else own_sf.cell
        if allow_methods and name not in self.static_fields:
            own_sm = self.static_methods.get(name)
            if own_sm is not None and own_sm.visibility == "locked":
                return StaticMethodRef(self, own_sm)
        return _MISSING_ATTR

    def get_static_attr(
        self, name: str, caller_class: Optional[LustRole], line: Optional[int] = None,
        optional: bool = False, ignore_foreign_locked: bool = False,
    ) -> Any:
        own_locked = self._resolve_own_locked_static(name, caller_class, allow_methods=True)
        if own_locked is not _MISSING_ATTR:
            return own_locked
        cell = self.resolve_static_field_cell(name, caller_class, line, ignore_foreign_locked=True)
        if cell is not None:
            return cell.value
        method = self.lookup_static_method(name, caller_class, line)
        if method is not None:
            return StaticMethodRef(self, method)
        if not ignore_foreign_locked:
            owner = _find_locked_owner(None, self, name, include_methods=True)
            if owner is not None:
                _check_member_access(name, "locked", owner, caller_class, line)
        if optional:
            return _MISSING_ATTR
        raise LustRuntimeError(f"role '{self.name}'에 freeuse(정적) 속성 또는 메서드 '{name}'가 없습니다.", line)

    def _resolve_writable_static_cell(
        self, name: str, caller_class: Optional[LustRole], line: Optional[int] = None,
    ) -> VariableCell:
        cell = self.resolve_static_field_cell(name, caller_class, line)
        if cell is None:
            raise LustRuntimeError(f"role '{self.name}'에 존재하지 않는 freeuse(정적) 필드 '{name}'에 대입할 수 없습니다.", line)
        if cell.is_const:
            raise ChastityViolationError(f"잠겨 있는 freeuse 상수 필드 '{self.name}.{name}'에 억지로 손을 댔습니다.", line)
        return cell

    def set_static_field(
        self, name: str, value: Any, caller_class: Optional[LustRole], line: Optional[int] = None,
    ) -> None:
        self._resolve_writable_static_cell(name, caller_class, line).value = value

    def __repr__(self) -> str:
        return f"<{'dom role' if self.is_dom else 'role'} {self.name}>"


class BoundMethod:
    def __init__(self, instance: LustInstance, method: RoleMethod) -> None:
        self.instance = instance
        self.method = method

    def __repr__(self) -> str:
        return f"<bound position {self.instance.role.name}.{self.method.fn.name}>"


class StaticMethodRef:
    def __init__(self, role: LustRole, method: RoleMethod) -> None:
        self.role = role
        self.method = method

    def __repr__(self) -> str:
        return f"<freeuse position {self.role.name}.{self.method.fn.name}>"


class MasterProxy:
    def __init__(self, instance: LustInstance, current_role: LustRole) -> None:
        self.instance = instance
        self.current_role = current_role

    def get_attr(self, name: str, caller_class: Optional[LustRole] = None, line: Optional[int] = None) -> BoundMethod:
        if self.current_role.parent is None:
            raise LustRuntimeError(
                f"'{self.current_role.name}'에는 상위 dom 클래스가 없어 master.{name}에 접근할 수 없습니다.", line
            )
        method = self.current_role.parent.find_inheritable_method(name)
        if method is None:
            raw_m = self.current_role.parent.find_method(name)
            if raw_m is not None and raw_m.visibility == "locked":
                raise BoundaryViolationError(
                    f"상위 dom의 잠겨 있는(locked) 메서드 '{raw_m.owner_class.name}.{name}'에는 master로도 접근할 수 없습니다.", line
                )
            raise LustNameError(f"상위 dom 클래스 '{self.current_role.parent.name}'에 메서드 '{name}'가 없습니다.", line)
        if caller_class is not None:
            _check_member_access(name, method.visibility, method.owner_class, caller_class, line, method.access_owner)
        return BoundMethod(self.instance, method)

    def __repr__(self) -> str:
        return f"<master -> {self.current_role.parent.name if self.current_role.parent else 'dry'}>"


class LustInstance:
    """role 인스턴스 (locked 멤버는 소유 클래스별로 완전 격리)."""

    def __init__(self, role: LustRole, interpreter: Optional[Interpreter] = None) -> None:
        self.role = role
        self._interpreter = interpreter
        self.fields: dict[str, FieldSlot] = {}
        self.locked_fields: dict[tuple[LustRole, str], FieldSlot] = {}

    def _find_any_locked_slot(self, name: str, max_role: Optional[LustRole] = None) -> Optional[FieldSlot]:
        for owner in reversed((max_role or self.role).lineage()):
            slot = self.locked_fields.get((owner, name))
            if slot is not None:
                return slot
        return None

    def _find_any_locked_method(self, name: str) -> Optional[RoleMethod]:
        return self.role._find_any_locked_in_table("methods", name)

    def resolve_field_cell(
        self, name: str, caller_class: Optional[LustRole], line: Optional[int] = None,
        *, max_role: Optional[LustRole] = None,
    ) -> Optional[VariableCell]:
        if caller_class is not None and self.role.is_sub_of(caller_class):
            own = self.locked_fields.get((caller_class, name))
            if own is not None:
                return own.cell
        slot = self.fields.get(name)
        if slot is not None:
            if max_role is not None and not max_role.is_sub_of(slot.access_owner or slot.owner):
                return None
            _check_member_access(name, slot.visibility, slot.owner, caller_class, line, slot.access_owner)
            return slot.cell
        return None

    def lookup_method(
        self, name: str, caller_class: Optional[LustRole], line: Optional[int] = None,
        *, ignore_foreign_locked: bool = False,
    ) -> Optional[RoleMethod]:
        return _lookup_role_method(
            self.role, "methods", name, caller_class, line, ignore_foreign_locked=ignore_foreign_locked,
        )

    def _resolve_own_locked_member(
        self, name: str, caller_class: Optional[LustRole], *, allow_methods: bool
    ) -> Any:
        if caller_class is None or not self.role.is_sub_of(caller_class):
            return _MISSING_ATTR
        own_lf = self.locked_fields.get((caller_class, name))
        if own_lf is not None:
            return own_lf.cell.value if allow_methods else own_lf.cell
        if name in caller_class._own_inst_field_names:
            return _MISSING_ATTR
        own_m = caller_class.methods.get(name)
        if allow_methods and own_m is not None:
            if own_m.visibility == "locked":
                return BoundMethod(self, own_m)
            if name not in self.fields:
                return _MISSING_ATTR
        own_lsf = caller_class.static_locked_fields.get((caller_class, name))
        if own_lsf is not None:
            return own_lsf.cell.value if allow_methods else own_lsf.cell
        if name in caller_class.static_fields:
            return _MISSING_ATTR
        if allow_methods:
            own_lsm = caller_class.static_methods.get(name)
            if own_lsm is not None and own_lsm.visibility == "locked":
                return StaticMethodRef(caller_class, own_lsm)
        return _MISSING_ATTR

    def get_attr(self, name: str, caller_class: Optional[LustRole], line: Optional[int] = None) -> Any:
        own_locked = self._resolve_own_locked_member(name, caller_class, allow_methods=True)
        if own_locked is not _MISSING_ATTR:
            return own_locked
        cell = self.resolve_field_cell(name, caller_class, line)
        if cell is not None:
            return cell.value
        method = self.lookup_method(name, caller_class, line, ignore_foreign_locked=True)
        if method is not None:
            return BoundMethod(self, method)
        static_val = self.role.get_static_attr(name, caller_class, line, optional=True, ignore_foreign_locked=True)
        if static_val is not _MISSING_ATTR:
            return static_val
        owner = _find_locked_owner(self, self.role, name, include_methods=True)
        if owner is not None:
            _check_member_access(name, "locked", owner, caller_class, line)
        raise LustRuntimeError(f"'{self.role.name}' 인스턴스에 속성 또는 메서드 '{name}'가 없습니다.", line)

    def _resolve_writable_cell(self, name: str, caller_class: Optional[LustRole], line: Optional[int] = None) -> VariableCell:
        own_locked = self._resolve_own_locked_member(name, caller_class, allow_methods=False)
        cell = own_locked if own_locked is not _MISSING_ATTR else self.resolve_field_cell(name, caller_class, line)
        if cell is None:
            cell = self.role.resolve_static_field_cell(name, caller_class, line, ignore_foreign_locked=True)
        if cell is None:
            owner = _find_locked_owner(self, self.role, name, include_methods=False)
            if owner is not None:
                _check_member_access(name, "locked", owner, caller_class, line)
            raise LustRuntimeError(f"'{self.role.name}' 인스턴스에 존재하지 않는 필드 '{name}'에 대입할 수 없습니다.", line)
        if cell.is_const:
            raise ChastityViolationError(f"잠겨 있는 상수 필드 '{self.role.name}.{name}'에 억지로 손을 댔습니다.", line)
        return cell

    def set_field(self, name: str, value: Any, caller_class: Optional[LustRole], line: Optional[int] = None) -> None:
        self._resolve_writable_cell(name, caller_class, line).value = value

    def __repr__(self) -> str:
        return f"<{self.role.name} instance>"


def _current_partner_label() -> Optional[str]:
    tname = threading.current_thread().name
    if tname.startswith("lust-partner:"):
        return tname[len("lust-partner:") :]
    return None


class LustModule:
    """invite로 불러온 모듈 네임스페이스 객체."""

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
                f"모듈 '{self.name}'의 비공개(locked) 멤버 '{attr}'에는 외부에서 접근할 수 없습니다.", line
            )
        if self._cells is not None and attr in self._cells:
            return self._cells[attr].value
        if attr in self.exports:
            return self.exports[attr]
        raise LustNameError(f"모듈 '{self.name}'에 '{attr}' 멤버가 없습니다.", line)

    def __repr__(self) -> str:
        return f"<module '{self.name}' ({self.source})>"


class LustCuffs:
    """데드락/타임아웃 감지가 가능한 뮤텍스(cuffs)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._owner: Optional[int] = None
        self._owner_name: Optional[str] = None

    def _owner_desc(self) -> str:
        return f"다른 partner('{self._owner_name}')" if self._owner_name else "다른 partner"

    def tie_up(self, timeout: Any = 2.0) -> None:
        wait_secs = _to_valid_timeout_secs(
            timeout,
            "tie_up(timeout)에는 0 이상의 유한한 숫자가 필요합니다.",
            "tie_up(timeout) 값이 허용 가능한 대기 시간 범위를 초과했습니다.",
        )
        tid = threading.get_ident()
        if self._owner == tid:
            raise TangledBondageError("이미 본인이 채워둔 수갑(cuffs)을 또 잠그려다 스스로 얽혔습니다 (Self-Deadlock).")
        acquired = self._lock.acquire(timeout=wait_secs)
        if not acquired:
            raise TangledBondageError(f"{self._owner_desc()}가 수갑(cuffs)을 풀어주지 않아 데드락 타임아웃이 발생했습니다.")
        self._owner = tid
        self._owner_name = _current_partner_label()

    def untie(self) -> None:
        tid = threading.get_ident()
        if self._owner is None:
            raise TangledBondageError("묶여 있지도 않은 수갑(cuffs)을 풀려고 했습니다.")
        if self._owner != tid:
            raise TangledBondageError(f"{self._owner_desc()}가 채운 수갑을 무단으로 풀 수 없습니다.")
        self._owner = None
        self._owner_name = None
        self._lock.release()

    def __repr__(self) -> str:
        return "<Cuffs>"


def _to_valid_timeout_secs(
    timeout: Any, type_msg: str, overflow_msg: str, line: Optional[int] = None, *, divisor: float = 1.0
) -> float:
    if not _is_number(timeout) or timeout < 0 or (isinstance(timeout, float) and not math.isfinite(timeout)):
        raise LustTypeError(type_msg, line)
    try:
        secs = float(timeout) / divisor
    except OverflowError:
        raise LustRuntimeError(overflow_msg, line) from None
    if not math.isfinite(secs) or secs > threading.TIMEOUT_MAX:
        raise LustRuntimeError(overflow_msg, line)
    return secs


def _validate_wait_timeout(timeout: Any, label: str, line: Optional[int] = None) -> Optional[float]:
    if timeout is None:
        return None
    return _to_valid_timeout_secs(
        timeout,
        f"{label}(timeout)에는 0 이상의 유한한 숫자 또는 dry가 필요합니다.",
        f"{label}(timeout) 값이 허용 가능한 대기 시간 범위를 초과했습니다.",
        line,
    )


class LustPartner:
    """단일 백그라운드 워커(partner) — Pyodide 환경에서는 finish() 시 지연 순차 실행."""

    def __init__(
        self, raw_args: tuple[Any, ...], interpreter: Interpreter, call_kwargs: Optional[dict[str, Any]] = None
    ) -> None:
        if not raw_args:
            raise LustTypeError("partner()에는 실행할 함수(pose, 화살표 함수 또는 role 메서드)가 필요합니다.")
        if isinstance(raw_args[0], str):
            if not raw_args[0].strip():
                raise LustTypeError("partner()의 이름은 비어 있지 않은 문자열이어야 합니다.")
            if len(raw_args) < 2:
                raise LustTypeError("partner(name, fn, *args)에는 이름 뒤에 실행할 함수를 넘겨야 합니다.")
            name, fn, call_args = raw_args[0], raw_args[1], list(raw_args[2:])
        else:
            name, fn, call_args = interpreter._next_partner_name(), raw_args[0], list(raw_args[1:])
        if not _is_callable(fn):
            raise LustTypeError("partner()에는 pose, 화살표 함수 또는 role 메서드를 넘겨야 합니다.")

        self._name = name
        self._lock = threading.Lock()
        self._done = threading.Event()
        self._status = "active"
        self._value: Any = None
        self._error: Optional[BaseException] = None
        self._thread_id: Optional[int] = None
        self._thread: Optional[threading.Thread] = None
        self._deferred: Optional[Callable[[], None]] = None

        parent_gag = interpreter._tls.gag_depth
        parent_files = list(interpreter._tls.file_stack)
        parent_module_depth = interpreter._tls.module_depth
        parent_class = interpreter._current_class()
        kw = dict(call_kwargs) if call_kwargs else {}

        def _execute(*, restore_tls: bool) -> None:
            if restore_tls:
                with self._lock:
                    self._thread_id = threading.get_ident()
            try:
                ok, val, err = interpreter._run_worker_call(
                    fn, call_args, kw, parent_gag, parent_files,
                    parent_module_depth=parent_module_depth,
                    parent_class=parent_class,
                    restore_tls=restore_tls, err_prefix=f"partner '{self._name}' 실행 중 오류",
                )
                with self._lock:
                    if ok:
                        self._value = val
                        self._status = "satisfied"
                    else:
                        self._error = err
                        self._status = "ruined"
            finally:
                with self._lock:
                    if self._status == "active":
                        self._status = "ruined"
                    self._thread_id = None
                self._done.set()

        if interpreter.single_thread or sys.platform == "emscripten":
            self._deferred = lambda: _execute(restore_tls=True)
        else:
            def runner() -> None:
                with self._lock:
                    self._thread_id = threading.get_ident()
                _execute(restore_tls=False)

            self._thread = threading.Thread(target=runner, name=f"lust-partner:{name}", daemon=True)
            self._thread.start()

    @property
    def name(self) -> str: return self._name

    @property
    def status(self) -> str:
        with self._lock:
            return self._status

    def is_active(self) -> bool: return self.status == "active"
    def is_satisfied(self) -> bool: return self.status == "satisfied"
    def is_ruined(self) -> bool: return self.status == "ruined"

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            return {
                "name": self._name,
                "status": self._status,
                "value": self._value,
                "error": self._error,
            }

    def finish(self, timeout: Any = None, *, _line: Optional[int] = None) -> Any:
        wait_secs = _validate_wait_timeout(timeout, "partner.finish", _line)
        tid = threading.get_ident()
        with self._lock:
            own_tid = self._thread_id
            deferred = self._deferred
        if own_tid == tid or self._thread is threading.current_thread():
            raise TangledBondageError(
                f"partner '{self._name}'이(가) 자기 자신의 종료를 기다리려다 스스로 얽혔습니다 (Self-Deadlock).", _line
            )
        if deferred is not None:
            with self._lock:
                self._deferred = None
            deferred()
        else:
            if not self._done.wait(timeout=wait_secs):
                raise TangledBondageError(
                    f"partner '{self._name}'이(가) 제한 시간({timeout}초) 내에 끝나지 않아 타임아웃이 발생했습니다.", _line
                )
            if self._thread is not None:
                self._thread.join()
        with self._lock:
            status, val, err = self._status, self._value, self._error
        if status == "satisfied":
            return val
        if isinstance(err, (LustRuntimeError, LustExit)):
            raise err
        raise LustRuntimeError(f"partner '{self._name}' 실행 중 오류: {err}", _line)

    def __repr__(self) -> str:
        return f"<Partner {self._name} ({self.status})>"


class _OrgyTask:
    __slots__ = ("run", "done", "value", "error", "ok")

    def __init__(self, run: Callable[[], Any]) -> None:
        self.run = run
        self.done = threading.Event()
        self.value: Any = None
        self.error: Optional[BaseException] = None
        self.ok = False


class LustOrgy:
    """고정 크기 워커 풀(orgy) — Pyodide 환경에서는 finish() 시 순차 실행."""

    @staticmethod
    def _parse_partners(partners: Any, interpreter: Interpreter) -> list[str]:
        if _is_int(partners):
            if partners < 1:
                raise LustTypeError("orgy(partners)의 파트너 수는 1 이상의 정수여야 합니다.")
            return [interpreter._next_partner_name() for _ in range(partners)]
        if isinstance(partners, list):
            snap = list(partners)
            if not snap:
                raise LustTypeError("orgy(partners)에는 최소 1명 이상의 파트너가 필요합니다.")
            for item in snap:
                if not isinstance(item, str) or not item.strip():
                    raise LustTypeError("orgy(partners)의 파트너 이름은 모두 비어 있지 않은 문자열이어야 합니다.")
            return snap
        raise LustTypeError("orgy(partners)에는 1 이상의 정수 또는 파트너 이름 문자열 리스트가 필요합니다.")

    @staticmethod
    def _worker_loop(q: queue.Queue[Optional[_OrgyTask]], lock: threading.Lock, worker_tids: set[int]) -> None:
        tid = threading.get_ident()
        with lock:
            worker_tids.add(tid)
        try:
            while True:
                task = q.get()
                if task is None:
                    return
                task.run()
        finally:
            with lock:
                worker_tids.discard(tid)

    @staticmethod
    def _shutdown_workers(q: queue.Queue[Optional[_OrgyTask]], count: int) -> None:
        for _ in range(count):
            q.put(None)

    def __init__(self, partners: Any, interpreter: Interpreter) -> None:
        self._partner_names = self._parse_partners(partners, interpreter)
        self._interpreter = interpreter
        self._lock = threading.Lock()
        self._queue: queue.Queue[Optional[_OrgyTask]] = queue.Queue()
        self._tasks: list[_OrgyTask] = []
        self._worker_tids: set[int] = set()
        self._closing = False
        self._finished = False
        self._single_thread = interpreter.single_thread or sys.platform == "emscripten"
        self._threads: list[threading.Thread] = []
        if not self._single_thread:
            for pname in self._partner_names:
                t = threading.Thread(
                    target=LustOrgy._worker_loop, args=(self._queue, self._lock, self._worker_tids),
                    name=f"lust-partner:{pname}", daemon=True,
                )
                self._threads.append(t)
                t.start()
            self._finalizer = weakref.finalize(self, LustOrgy._shutdown_workers, self._queue, len(self._partner_names))

    @property
    def partners(self) -> LustList:
        return LustList(self._partner_names)

    def depth(self) -> int:
        return len(self._partner_names)

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            return {
                "partners": list(self._partner_names),
                "depth": len(self._partner_names),
                "status": "finished" if self._finished else "active",
                "pending_tasks": len(self._tasks),
            }

    def dispatch(self, fn: Any, /, *args: Any, **kwargs: Any) -> None:
        if not _is_callable(fn):
            raise LustTypeError("orgy.dispatch()에는 pose, 화살표 함수 또는 role 메서드를 넘겨야 합니다.")
        parent_gag = self._interpreter._tls.gag_depth
        parent_files = list(self._interpreter._tls.file_stack)
        parent_module_depth = self._interpreter._tls.module_depth
        parent_class = self._interpreter._current_class()
        arg_list, kw = list(args), dict(kwargs)

        def _exec_task() -> None:
            try:
                ok, val, err = self._interpreter._run_worker_call(
                    fn, arg_list, kw, parent_gag, parent_files,
                    parent_module_depth=parent_module_depth,
                    parent_class=parent_class,
                    restore_tls=self._single_thread, err_prefix="orgy 작업 실행 중 오류",
                )
                if ok:
                    task.value = val
                    task.ok = True
                else:
                    task.error = err
            finally:
                task.done.set()

        task = _OrgyTask(_exec_task)
        with self._lock:
            if self._finished or self._closing:
                raise LustRuntimeError("이미 finish()로 종료된 orgy 풀에는 작업을 추가할 수 없습니다.")
            self._tasks.append(task)
        if not self._single_thread:
            self._queue.put(task)
        return None

    def finish(self, timeout: Any = None, *, _line: Optional[int] = None) -> LustList:
        wait_secs = _validate_wait_timeout(timeout, "orgy.finish", _line)
        tid = threading.get_ident()
        with self._lock:
            if tid in self._worker_tids:
                raise TangledBondageError(
                    "orgy 풀의 partner가 자기 자신이 속한 orgy의 finish()를 기다리려다 스스로 얽혔습니다 (Self-Deadlock).", _line
                )
        if self._single_thread:
            with self._lock:
                if self._finished:
                    raise LustRuntimeError("이미 finish()로 종료된 orgy 풀입니다.", _line)
                self._finished = True
                tasks = list(self._tasks)
                self._tasks.clear()
                self._worker_tids.add(tid)
            try:
                for task in tasks:
                    task.run()
            finally:
                with self._lock:
                    self._worker_tids.discard(tid)
        else:
            deadline = None if wait_secs is None else (time.monotonic() + wait_secs)
            with self._lock:
                if self._finished or self._closing:
                    raise LustRuntimeError("이미 finish()로 종료된 orgy 풀입니다.", _line)
                self._closing = True
                tasks = list(self._tasks)
            try:
                for task in tasks:
                    if deadline is None:
                        task.done.wait()
                    else:
                        rem = deadline - time.monotonic()
                        if not task.done.wait(timeout=max(0.0, rem)):
                            raise TangledBondageError(
                                f"orgy 풀이 제한 시간({timeout}초) 내에 모든 작업을 끝내지 못해 타임아웃이 발생했습니다.", _line
                            )
            except BaseException:
                with self._lock:
                    self._closing = False
                raise
            with self._lock:
                self._finished = True
                self._closing = False
                self._tasks.clear()
            if hasattr(self, "_finalizer"):
                self._finalizer.detach()
            self._shutdown_workers(self._queue, len(self._threads))
            for t in self._threads:
                t.join()

        results = LustList()
        for task in tasks:
            if not task.ok:
                if isinstance(task.error, BaseException):
                    raise task.error
                raise LustRuntimeError("orgy 작업이 비정상적으로 종료되었습니다.", _line)
            results.append(task.value)
        return results

    def __repr__(self) -> str:
        count = len(self._partner_names)
        preview = ", ".join(self._partner_names[:5]) + (", ..." if count > 5 else "")
        return f"<Orgy ({count} partners: {preview})>"


class LustBuiltin:
    """파이썬 함수 내부 속성 노출을 막는 내장 함수 래퍼."""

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
    if isinstance(val, LustDict): return "Dict"
    if isinstance(val, LustHarem): return "Harem"
    if isinstance(val, (LustFunction, LustBuiltin, BoundMethod, StaticMethodRef)): return "Position"
    if isinstance(val, LustRole): return "Role"
    if isinstance(val, LustContract): return "Contract"
    if isinstance(val, LustInstance): return val.role.name
    if isinstance(val, LustScar): return "Scar"
    if isinstance(val, LustModule): return "Module"
    if isinstance(val, LustCuffs): return "Cuffs"
    if isinstance(val, LustPartner): return "Partner"
    if isinstance(val, LustOrgy): return "Orgy"
    if isinstance(val, LustType): return "Type"
    if isinstance(val, LustErrorType): return "ErrorType"
    return type(val).__name__


def format_lust_value(
    value: Any, _seen: Optional[set[int]] = None, *, _in_container: bool = False, _line: Optional[int] = None
) -> str:
    if _in_container and isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if value is True: return "hard"
    if value is False: return "soft"
    if value is None: return "dry"
    if isinstance(value, LustInstance) and value._interpreter is not None:
        moan_m = value.role.find_inheritable_method("moan_as")
        if moan_m is not None and moan_m.visibility == "exposed":
            rendered = value._interpreter.call_function(BoundMethod(value, moan_m), [], _line)
            if not isinstance(rendered, str):
                raise LustTypeError(f"'{value.role.name}.moan_as()'는 문자열(String)을 반환해야 합니다.", _line)
            return rendered
    if isinstance(value, LustScar): return value.summary
    if isinstance(value, LustType): return f"<Type {value.name}>"
    if isinstance(value, LustErrorType): return f"<ErrorType {value.name}>"
    if isinstance(value, LustHarem):
        return "harem([" + ", ".join(format_lust_value(v, _in_container=True, _line=_line) for v in value.to_list()) + "])"
    if isinstance(value, (list, LustDict)):
        seen = set() if _seen is None else _seen
        obj_id = id(value)
        if obj_id in seen:
            return "[...]" if isinstance(value, list) else "{...}"
        seen.add(obj_id)
        try:
            if isinstance(value, list):
                return "[" + ", ".join(format_lust_value(v, seen, _in_container=True, _line=_line) for v in list(value)) + "]"
            items = [f"{format_lust_value(k, seen, _in_container=True, _line=_line)}: {format_lust_value(v, seen, _in_container=True, _line=_line)}" for k, v in value.items()]
            return "{" + ", ".join(items) + "}"
        except RecursionError:
            raise OverstimulatedError("문자열 변환 중첩 깊이가 허용 한도를 초과했습니다.", _line) from None
        finally:
            seen.discard(obj_id)
    try:
        return str(value)
    except ValueError:
        raise LustRuntimeError("정수의 자릿수가 문자열 변환 허용 한도를 초과했습니다.", _line)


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
