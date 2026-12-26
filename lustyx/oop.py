"""OOP runtime model for Lustyx: roles, instances, contracts, and access control."""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, NamedTuple, Optional

from .errors import (
    BoundaryViolationError,
    ChastityViolationError,
    LustNameError,
    LustRuntimeError,
)
from .i18n import msg

if TYPE_CHECKING:
    from pathlib import Path
    from .ast_nodes import RoleFieldDecl
    from .containers import LustFunction, ParamSpec
    from .environment import Environment, VariableCell
    from .interpreter import Interpreter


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
    _lust_type_name = "Contract"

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
            msg(f"친밀한(intimate) 멤버 '{owner.name}.{member_name}'는 상속 관계 내부에서만 접근할 수 있습니다.", f"Intimate member '{owner.name}.{member_name}' can only be accessed within the inheritance hierarchy."), line
        )
    if visibility == "locked":
        if caller_class is owner:
            return
        raise BoundaryViolationError(
            msg(f"잠겨 있는(locked) 멤버 '{owner.name}.{member_name}'에 외부에서 무단 접근했습니다.", f"Unauthorized external access to locked member '{owner.name}.{member_name}'."), line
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

    _lust_type_name = "Role"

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
        m = self.methods.get("init")
        if m is None:
            m = self.find_inheritable_method("init")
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

    def _resolve_mro_static(
        self, name: str, caller_class: Optional[LustRole], line: Optional[int] = None
    ) -> tuple[str, Any]:
        for cls in reversed(self.lineage()):
            slot = cls.static_fields.get(name)
            if slot is not None:
                _check_member_access(name, slot.visibility, slot.owner, caller_class, line, slot.access_owner)
                return "field", slot.cell
            m = cls.static_methods.get(name)
            if m is not None and m.visibility != "locked":
                _check_member_access(name, m.visibility, m.owner_class, caller_class, line, m.access_owner)
                return "method", m
        return "missing", None

    def get_static_attr(
        self, name: str, caller_class: Optional[LustRole], line: Optional[int] = None,
        optional: bool = False, ignore_foreign_locked: bool = False,
    ) -> Any:
        own_locked = self._resolve_own_locked_static(name, caller_class, allow_methods=True)
        if own_locked is not _MISSING_ATTR:
            return own_locked
        kind, val = self._resolve_mro_static(name, caller_class, line)
        if kind == "field":
            return val.value
        if kind == "method":
            return StaticMethodRef(self, val)
        if not ignore_foreign_locked:
            owner = _find_locked_owner(None, self, name, include_methods=True)
            if owner is not None:
                _check_member_access(name, "locked", owner, caller_class, line)
        if optional:
            return _MISSING_ATTR
        raise LustRuntimeError(msg(f"role '{self.name}'에 freeuse(정적) 속성 또는 메서드 '{name}'가 없습니다.", f"Role '{self.name}' has no freeuse (static) attribute or method '{name}'."), line)

    def _resolve_writable_static_cell_optional(
        self, name: str, caller_class: Optional[LustRole], line: Optional[int] = None,
        *, ignore_foreign_locked: bool = False,
    ) -> Optional[VariableCell]:
        own_locked = self._resolve_own_locked_static(name, caller_class, allow_methods=False)
        if own_locked is not _MISSING_ATTR:
            if own_locked.is_const:
                raise ChastityViolationError(msg(f"잠겨 있는 freeuse 상수 필드 '{self.name}.{name}'에 억지로 손을 댔습니다.", f"Cannot modify freeuse chastity constant field '{self.name}.{name}'."), line)
            return own_locked
        own_locked_val = self._resolve_own_locked_static(name, caller_class, allow_methods=True)
        if isinstance(own_locked_val, StaticMethodRef):
            raise LustRuntimeError(msg(f"role '{self.name}'의 freeuse(정적) 메서드 '{name}'에는 대입할 수 없습니다.", f"Cannot assign to freeuse (static) method '{name}' on role '{self.name}'."), line)
        kind, val = self._resolve_mro_static(name, caller_class, line)
        if kind == "field":
            if val.is_const:
                raise ChastityViolationError(msg(f"잠겨 있는 freeuse 상수 필드 '{self.name}.{name}'에 억지로 손을 댔습니다.", f"Cannot modify freeuse chastity constant field '{self.name}.{name}'."), line)
            return val
        if kind == "method":
            raise LustRuntimeError(msg(f"role '{self.name}'의 freeuse(정적) 메서드 '{name}'에는 대입할 수 없습니다.", f"Cannot assign to freeuse (static) method '{name}' on role '{self.name}'."), line)
        if not ignore_foreign_locked:
            owner = _find_locked_owner(None, self, name, include_methods=False)
            if owner is not None:
                _check_member_access(name, "locked", owner, caller_class, line)
        return None

    def _resolve_writable_static_cell(
        self, name: str, caller_class: Optional[LustRole], line: Optional[int] = None,
    ) -> VariableCell:
        cell = self._resolve_writable_static_cell_optional(name, caller_class, line, ignore_foreign_locked=False)
        if cell is None:
            raise LustRuntimeError(msg(f"role '{self.name}'에 존재하지 않는 freeuse(정적) 필드 '{name}'에 대입할 수 없습니다.", f"Cannot assign to non-existent freeuse (static) field '{name}' on role '{self.name}'."), line)
        return cell

    def set_static_field(
        self, name: str, value: Any, caller_class: Optional[LustRole], line: Optional[int] = None,
    ) -> None:
        self._resolve_writable_static_cell(name, caller_class, line).value = value

    def __repr__(self) -> str:
        return f"<{'dom role' if self.is_dom else 'role'} {self.name}>"


class BoundMethod:
    _lust_type_name = "Position"

    def __init__(self, instance: LustInstance, method: RoleMethod) -> None:
        self.instance = instance
        self.method = method

    def __repr__(self) -> str:
        return f"<bound position {self.instance.role.name}.{self.method.fn.name}>"


class StaticMethodRef:
    _lust_type_name = "Position"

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
                msg(f"'{self.current_role.name}'에는 상위 dom 클래스가 없어 master.{name}에 접근할 수 없습니다.", f"'{self.current_role.name}' has no parent dom role to access master.{name}."), line
            )
        method = self.current_role.parent.find_inheritable_method(name)
        if method is None:
            raw_m = self.current_role.parent.find_method(name)
            if raw_m is not None and raw_m.visibility == "locked":
                raise BoundaryViolationError(
                    msg(f"상위 dom의 잠겨 있는(locked) 메서드 '{raw_m.owner_class.name}.{name}'에는 master로도 접근할 수 없습니다.", f"Cannot access parent dom's locked method '{raw_m.owner_class.name}.{name}' even via master."), line
                )
            raise LustNameError(msg(f"상위 dom 클래스 '{self.current_role.parent.name}'에 메서드 '{name}'가 없습니다.", f"Parent dom role '{self.current_role.parent.name}' has no method '{name}'."), line)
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
        # Intentional spec (v1.2.1 B3 / v1.2.3 §5): caller_class's own locked members
        # (including locked freeuse) take precedence over inherited exposed/intimate members
        # so parent/child locked namespaces remain completely isolated.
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

    def _resolve_mro_instance(
        self, name: str, caller_class: Optional[LustRole], line: Optional[int] = None,
        *, max_role: Optional[LustRole] = None,
    ) -> tuple[str, Any]:
        slot = self.fields.get(name)
        for cls in reversed((max_role or self.role).lineage()):
            if slot is not None and slot.owner is cls:
                _check_member_access(name, slot.visibility, slot.owner, caller_class, line, slot.access_owner)
                return "field", slot.cell
            m = cls.methods.get(name)
            if m is not None and m.visibility != "locked":
                _check_member_access(name, m.visibility, m.owner_class, caller_class, line, m.access_owner)
                return "method", m
        return "missing", None

    def get_attr(self, name: str, caller_class: Optional[LustRole], line: Optional[int] = None) -> Any:
        own_locked = self._resolve_own_locked_member(name, caller_class, allow_methods=True)
        if own_locked is not _MISSING_ATTR:
            return own_locked
        kind, val = self._resolve_mro_instance(name, caller_class, line)
        if kind == "field":
            return val.value
        if kind == "method":
            return BoundMethod(self, val)
        static_val = self.role.get_static_attr(name, caller_class, line, optional=True, ignore_foreign_locked=True)
        if static_val is not _MISSING_ATTR:
            return static_val
        owner = _find_locked_owner(self, self.role, name, include_methods=True)
        if owner is not None:
            _check_member_access(name, "locked", owner, caller_class, line)
        raise LustRuntimeError(msg(f"'{self.role.name}' 인스턴스에 속성 또는 메서드 '{name}'가 없습니다.", f"'{self.role.name}' instance has no attribute or method '{name}'."), line)

    def _resolve_writable_cell(self, name: str, caller_class: Optional[LustRole], line: Optional[int] = None) -> VariableCell:
        own_locked = self._resolve_own_locked_member(name, caller_class, allow_methods=False)
        if own_locked is not _MISSING_ATTR:
            if own_locked.is_const:
                raise ChastityViolationError(msg(f"잠겨 있는 상수 필드 '{self.role.name}.{name}'에 억지로 손을 댔습니다.", f"Cannot modify chastity constant field '{self.role.name}.{name}'."), line)
            return own_locked
        own_locked_val = self._resolve_own_locked_member(name, caller_class, allow_methods=True)
        if isinstance(own_locked_val, (BoundMethod, StaticMethodRef)):
            raise LustRuntimeError(msg(f"'{self.role.name}'의 메서드 '{name}'에는 대입할 수 없습니다.", f"Cannot assign to method '{name}' on '{self.role.name}'."), line)
        kind, val = self._resolve_mro_instance(name, caller_class, line)
        if kind == "field":
            if val.is_const:
                raise ChastityViolationError(msg(f"잠겨 있는 상수 필드 '{self.role.name}.{name}'에 억지로 손을 댔습니다.", f"Cannot modify chastity constant field '{self.role.name}.{name}'."), line)
            return val
        if kind == "method":
            raise LustRuntimeError(msg(f"'{self.role.name}'의 메서드 '{name}'에는 대입할 수 없습니다.", f"Cannot assign to method '{name}' on '{self.role.name}'."), line)
        cell = self.role._resolve_writable_static_cell_optional(name, caller_class, line, ignore_foreign_locked=True)
        if cell is not None:
            return cell
        owner = _find_locked_owner(self, self.role, name, include_methods=False)
        if owner is not None:
            _check_member_access(name, "locked", owner, caller_class, line)
        raise LustRuntimeError(msg(f"'{self.role.name}' 인스턴스에 존재하지 않는 필드 '{name}'에 대입할 수 없습니다.", f"Cannot assign to non-existent field '{name}' on '{self.role.name}' instance."), line)

    def set_field(self, name: str, value: Any, caller_class: Optional[LustRole], line: Optional[int] = None) -> None:
        self._resolve_writable_cell(name, caller_class, line).value = value

    def __repr__(self) -> str:
        return f"<{self.role.name} instance>"
