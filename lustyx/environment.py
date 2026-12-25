from __future__ import annotations

from dataclasses import dataclass
import threading
from typing import Any, Callable, Optional

from .errors import (
    BoundaryViolationError,
    ChastityViolationError,
    LustNameError,
    LustRuntimeError,
    RESERVED_GLOBAL_TYPE_NAMES,
)
from .values import (
    BoundMethod,
    LustInstance,
    LustRole,
    StaticMethodRef,
    _MISSING_ATTR,
    _find_locked_owner,
)
from .i18n import msg


# =============================================================================
# 5. Lexical Environment & Interpreter
# =============================================================================


@dataclass(slots=True)
class VariableCell:
    value: Any
    is_const: bool = False


class Environment:
    """렉시컬 스코프를 관리하는 스레드 안전 환경."""

    def __init__(
        self,
        parent: Optional[Environment] = None,
        *,
        bound_instance: Optional[LustInstance] = None,
        bound_class: Optional[LustRole] = None,
        protected_parent: Optional[Environment] = None,
        is_root_scope: bool = False,
    ) -> None:
        self.parent = parent
        self.cells: dict[str, VariableCell] = {}
        self.bound_instance = bound_instance
        self.bound_class = bound_class
        self.protected_parent = protected_parent
        self.is_root_scope = is_root_scope
        self._lock = threading.RLock()

    def _check_parent_definable(self, name: str, line: Optional[int]) -> None:
        if self.parent is not None and name in RESERVED_GLOBAL_TYPE_NAMES:
            raise ChastityViolationError(
                msg(f"내장 타입 또는 예외 타입 이름 '{name}'은(는) 어떤 스코프에서도 재선언하거나 가릴 수 없습니다.", f"Cannot redeclare or shadow built-in type or error type '{name}' in any scope."),
                line,
            )
        if self.protected_parent is not None:
            with self.protected_parent._lock:
                pcell = self.protected_parent.cells.get(name)
                if pcell is not None and pcell.is_const:
                    raise ChastityViolationError(msg(f"잠겨 있는 상수 '{name}'을(를) 다시 선언하여 덮어쓸 수 없습니다.", f"Cannot redeclare and overwrite chastity constant '{name}'."), line)

    def check_definable(self, name: str, line: Optional[int] = None, *, allow_redeclare: bool = False) -> None:
        self._check_parent_definable(name, line)
        with self._lock:
            existing = self.cells.get(name)
            if existing is not None:
                if existing.is_const:
                    raise ChastityViolationError(msg(f"잠겨 있는 상수 '{name}'을(를) 다시 선언하여 덮어쓸 수 없습니다.", f"Cannot redeclare and overwrite chastity constant '{name}'."), line)
                if not allow_redeclare:
                    raise LustRuntimeError(
                        msg(f"같은 스코프에 '{name}'이(가) 이미 선언되어 있습니다. 값을 변경하려면 '{name} = ...'로 대입하세요.", f"'{name}' is already declared in the same scope. Use '{name} = ...' to update its value."),
                        line,
                    )

    def define(self, name: str, value: Any, is_const: bool = False, line: Optional[int] = None, *, allow_redeclare: bool = False) -> None:
        self._check_parent_definable(name, line)
        with self._lock:
            existing = self.cells.get(name)
            if existing is not None:
                if existing.is_const:
                    raise ChastityViolationError(msg(f"잠겨 있는 상수 '{name}'을(를) 다시 선언하여 덮어쓸 수 없습니다.", f"Cannot redeclare and overwrite chastity constant '{name}'."), line)
                if is_const:
                    raise LustRuntimeError(
                        msg(f"같은 스코프에 이미 선언된 '{name}'을(를) chastity 상수로 재선언할 수 없습니다.", f"Cannot redeclare '{name}' as a chastity constant in the same scope."),
                        line,
                    )
                if not allow_redeclare:
                    raise LustRuntimeError(
                        msg(f"같은 스코프에 '{name}'이(가) 이미 선언되어 있습니다. 값을 변경하려면 '{name} = ...'로 대입하세요.", f"'{name}' is already declared in the same scope. Use '{name} = ...' to update its value."),
                        line,
                    )
            self.cells[name] = VariableCell(value=value, is_const=is_const)

    def _resolve_in_bound(
        self, name: str, line: Optional[int], *, allow_methods: bool
    ) -> tuple[Any, Optional[BoundaryViolationError]]:
        if name in RESERVED_GLOBAL_TYPE_NAMES:
            return _MISSING_ATTR, None
        inst = self.bound_instance
        scope_role = self.bound_class or (inst.role if inst is not None else None)
        if scope_role is None:
            return _MISSING_ATTR, None
        if inst is not None:
            own_locked = inst._resolve_own_locked_member(name, self.bound_class, allow_methods=allow_methods)
            if own_locked is not _MISSING_ATTR:
                return own_locked, None
            cell = inst.resolve_field_cell(name, self.bound_class, line, max_role=scope_role)
            if cell is not None:
                return (cell.value if allow_methods else cell), None
            if allow_methods:
                if self.bound_class is scope_role:
                    own_locked = scope_role.methods.get(name)
                    if own_locked is not None and own_locked.visibility == "locked":
                        return BoundMethod(inst, own_locked), None
                if scope_role.find_inheritable_method(name) is not None:
                    method = inst.lookup_method(name, self.bound_class, line, ignore_foreign_locked=True)
                    if method is not None:
                        return BoundMethod(inst, method), None
        else:
            own_static_locked = scope_role._resolve_own_locked_static(name, self.bound_class, allow_methods=allow_methods)
            if own_static_locked is not _MISSING_ATTR:
                return own_static_locked, None
        scell = scope_role.resolve_static_field_cell(name, self.bound_class, line, ignore_foreign_locked=True)
        if scell is not None:
            return (scell.value if allow_methods else scell), None
        if allow_methods:
            smethod = scope_role.lookup_static_method(name, self.bound_class, line)
            if smethod is not None:
                return StaticMethodRef(scope_role, smethod), None
        if allow_methods and self.bound_class is not None and name == self.bound_class.name:
            return self.bound_class, None
        owner = _find_locked_owner(inst, scope_role, name, include_methods=allow_methods)
        if owner is not None:
            return _MISSING_ATTR, BoundaryViolationError(msg(f"잠겨 있는(locked) 멤버 '{owner.name}.{name}'에 외부에서 무단 접근했습니다.", f"Unauthorized external access to locked member '{owner.name}.{name}'."), line)
        return _MISSING_ATTR, None

    def _lookup_env_chain(self, name: str, line: Optional[int], *, allow_methods: bool) -> Any:
        env: Optional[Environment] = self
        deferred_err: Optional[BoundaryViolationError] = None
        while env is not None:
            with env._lock:
                cell = env.cells.get(name)
                if cell is not None:
                    return cell.value if allow_methods else cell
            val, b_err = env._resolve_in_bound(name, line, allow_methods=allow_methods)
            if val is not _MISSING_ATTR:
                return val
            if deferred_err is None and b_err is not None:
                deferred_err = b_err
            env = env.parent
        if deferred_err is not None:
            raise deferred_err
        raise LustNameError(msg(f"정의되지 않은 이름입니다: '{name}'", f"Undefined name: '{name}'."), line)

    def resolve_cell(self, name: str, line: Optional[int] = None) -> VariableCell:
        return self._lookup_env_chain(name, line, allow_methods=False)

    def get(self, name: str, line: Optional[int] = None) -> Any:
        return self._lookup_env_chain(name, line, allow_methods=True)

    def _resolve_writable_cell(self, name: str, line: Optional[int] = None) -> VariableCell:
        cell = self.resolve_cell(name, line)
        if cell.is_const:
            raise ChastityViolationError(msg(f"chastity 상수 '{name}'에는 다시 대입할 수 없습니다.", f"Cannot reassign chastity constant '{name}'."), line)
        return cell

    def assign(self, name: str, value: Any, line: Optional[int] = None) -> None:
        self._resolve_writable_cell(name, line).value = value

    def mutate(self, name: str, fn: Callable[[Any], Any], line: Optional[int] = None) -> None:
        cell = self._resolve_writable_cell(name, line)
        cell.value = fn(cell.value)
