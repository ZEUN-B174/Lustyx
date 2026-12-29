"""OOP role declaration execution and instance construction for Lustyx."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, Optional

from .ast_nodes import RoleDecl, RoleFieldDecl
from .environment import Environment, VariableCell
from .errors import (
    ChastityViolationError, ContractBreachError, DisobedienceError,
    LustRuntimeError, LustTypeError, OverstimulatedError,
    RESERVED_GLOBAL_TYPE_NAMES,
)
from .i18n import msg
from .containers import LustFunction, ParamSpec
from .oop import (
    BoundMethod, FieldSlot, LustContract, LustInstance,
    LustRole, MasterProxy, RoleMethod, _check_member_access,
)

if TYPE_CHECKING:
    from .interpreter import Interpreter


def param_arity(params: list[ParamSpec]) -> tuple[int, int]:
    return sum(1 for p in params if p.default is None), len(params)


def exec_role_decl(interp: Interpreter, stmt: RoleDecl, env: Environment) -> None:
    if stmt.name in RESERVED_GLOBAL_TYPE_NAMES:
        raise ChastityViolationError(
            msg(f"내장 타입 또는 예외 타입 이름 '{stmt.name}'은(는) role 이름으로 사용할 수 없습니다.", f"Built-in type or error type name '{stmt.name}' cannot be used as a role name."),
            stmt.line,
        )
    parent_role: Optional[LustRole] = None
    if stmt.parent_name is not None:
        candidate = interp.eval_expr(stmt.parent_expr, env)
        if not isinstance(candidate, LustRole):
            raise LustTypeError(msg(f"'{stmt.parent_name}'은(는) 상속 가능한 dom role이 아닙니다.", f"'{stmt.parent_name}' is not an inheritable dom role."), stmt.line)
        if not candidate.is_dom:
            raise LustTypeError(
                msg(f"일반 role '{stmt.parent_name}'은(는) 상속할 수 없습니다. 상위 클래스는 'dom role'로 선언하세요.", f"Cannot inherit from plain role '{stmt.parent_name}'. Declare the parent class as 'dom role'."), stmt.line
            )
        parent_role = candidate

    contracts: list[LustContract] = []
    for cname, cexpr in zip(stmt.contracts, stmt.contract_exprs):
        c_obj = interp.eval_expr(cexpr, env)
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
        source_file=interp._current_exec_file(),
        source_path=interp._current_file_path(),
    )

    for md in stmt.methods:
        if md.name == "moan_as":
            if md.visibility != "exposed":
                raise LustTypeError(msg("moan_as()는 exposed(공개) 메서드로 선언해야 합니다.", "moan_as() must be declared as an exposed (public) method."), md.line)
            if param_arity(md.params)[0] > 0:
                raise LustTypeError(msg(f"moan_as()는 필수 매개변수 없이 호출될 수 있어야 합니다 ('{stmt.name}.moan_as').", f"moan_as() must be callable with no required parameters ('{stmt.name}.moan_as')."), md.line)
        fn = LustFunction(
            md.name, md.params, md.body, True, env, gag=md.gag, blindfold=md.blindfold,
            source_file=interp._current_exec_file(),
            source_path=interp._current_file_path(),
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
            sig_min, sig_max = param_arity(sig.params)
            impl_min, impl_max = param_arity(found.fn.params)
            if not (impl_min <= sig_min and impl_max >= sig_max):
                raise ContractBreachError(
                    msg(f"contract '{contract.name}'의 '{sig.name}'은(는) 매개변수 {len(sig.params)}개 규약과 호환되지 않습니다 (구현: {len(found.fn.params)}개).", f"Method '{sig.name}' does not match contract '{contract.name}' signature: expected {len(sig.params)} {'parameter' if len(sig.params) == 1 else 'parameters'} (implemented: {len(found.fn.params)})."),
                    stmt.line,
                )

    env.check_definable(stmt.name, stmt.line, allow_redeclare=interp._can_redeclare(env))

    if static_fields:
        interp._tls.class_stack.append(role_obj)
        try:
            static_env = Environment(parent=env, bound_class=role_obj)
            for fd in static_fields:
                val = interp.eval_expr(fd.init, static_env) if fd.init is not None else None
                p_sf = parent_role.find_inheritable_static_field(fd.name) if (parent_role and fd.visibility != "locked") else None
                sf_owner = (p_sf.access_owner or p_sf.owner) if p_sf is not None else role_obj
                slot = FieldSlot(VariableCell(val, fd.is_const), fd.visibility, role_obj, sf_owner)
                if fd.visibility == "locked":
                    role_obj.static_locked_fields[(role_obj, fd.name)] = slot
                else:
                    role_obj.static_fields[fd.name] = slot
        finally:
            interp._tls.class_stack.pop()

    env.define(stmt.name, role_obj, line=stmt.line, allow_redeclare=interp._can_redeclare(env))


def instantiate_role(
    interp: Interpreter, role_cls: LustRole, args: list[Any], kw: dict[str, Any], line: Optional[int]
) -> LustInstance:
    next_depth = interp._tls.call_depth + 1
    if next_depth > interp.max_depth:
        raise interp._attach_error_context(
            OverstimulatedError(msg(f"호출 깊이가 너무 깊어 한도({interp.max_depth}회)를 초과했습니다.", f"Maximum call depth ({interp.max_depth}) exceeded."), line), line
        )
    interp._tls.call_depth = next_depth
    caller_frame, prev_caller_line = interp._push_frame(f"{role_cls.name}()", interp._current_exec_file(), None, line)
    try:
        inst = LustInstance(role_cls, interpreter=interp)
        auto_entries: list[tuple[str, FieldSlot, bool, LustRole]] = []
        for cls in role_cls.lineage():
            interp._tls.class_stack.append(cls)
            interp._tls.file_stack.append(cls.source_path if cls.source_path is not None else cls.source_file)
            top_frame = interp._tls.frame_stack[-1]
            prev_frame_file = top_frame.file
            top_frame.file = cls.source_file
            try:
                init_env = Environment(parent=cls.closure, bound_instance=inst, bound_class=cls)
                init_env.define("self", inst, is_const=True)
                init_env.define("master", MasterProxy(inst, cls), is_const=True)
                for fd in cls.field_decls:
                    try:
                        val = interp.eval_expr(fd.init, init_env) if fd.init is not None else None
                    except LustRuntimeError as exc:
                        raise interp._attach_error_context(exc, exc.line if exc.line is not None else getattr(fd.init, "line", fd.line or line))
                    is_locked = fd.visibility == "locked"
                    prev = None if is_locked else inst.fields.get(fd.name)
                    acc_owner = (prev.access_owner or prev.owner) if prev is not None else cls
                    slot = FieldSlot(VariableCell(val, fd.is_const), fd.visibility, cls, acc_owner)
                    if is_locked:
                        inst.locked_fields[(cls, fd.name)] = slot
                        if fd.is_const:
                            continue
                        same_cls_idx = next(
                            (i for i, (n, _, lk, owner) in enumerate(auto_entries) if lk and owner is cls and n == fd.name),
                            None,
                        )
                        if same_cls_idx is not None:
                            auto_entries[same_cls_idx] = (fd.name, slot, True, cls)
                        else:
                            auto_entries.append((fd.name, slot, True, cls))
                    else:
                        inst.fields[fd.name] = slot
                        idx = next(
                            (i for i, (n, _, lk, _) in enumerate(auto_entries) if not lk and n == fd.name),
                            None,
                        )
                        if fd.is_const:
                            if idx is not None:
                                auto_entries.pop(idx)
                        elif idx is not None:
                            auto_entries[idx] = (fd.name, slot, False, cls)
                        else:
                            auto_entries.append((fd.name, slot, False, cls))
            finally:
                top_frame.file = prev_frame_file
                interp._tls.file_stack.pop()
                interp._tls.class_stack.pop()

        auto_slots: list[tuple[str, FieldSlot]] = [(n, s) for n, s, _, _ in auto_entries]
        name_counts: dict[str, int] = {}
        for n, _, _, _ in auto_entries:
            name_counts[n] = name_counts.get(n, 0) + 1
        ambiguous_names = [n for n, c in name_counts.items() if c > 1]

        caller = interp._current_class()
        init_m = role_cls.lookup_init_method(caller, line)
        if init_m is not None:
            init_ret = interp.call_function(BoundMethod(inst, init_m), args, line, kwargs=kw)
            if init_ret is not None:
                raise LustTypeError(
                    msg(f"'{role_cls.name}.init()' 생성자는 값을 반환할 수 없습니다 (단독 'climax'만 허용).", f"Constructor '{role_cls.name}.init()' cannot return a value (only bare 'climax' is allowed)."),
                    line,
                )
        elif args or kw:
            if ambiguous_names:
                names_str = ", ".join(f"'{n}'" for n in ambiguous_names)
                raise LustTypeError(
                    msg(
                        f"role '{role_cls.name}'에 동명의 격리된(locked) 가변 필드({names_str})가 중복되어 자동 생성자에 인자를 전달할 수 없습니다. 'pose init(...)' 생성자를 직접 정의하세요.",
                        f"Role '{role_cls.name}' has duplicate isolated (locked) mutable field names ({names_str}), so arguments cannot be passed to the auto-constructor. Define an explicit 'pose init(...)' constructor.",
                    ),
                    line,
                )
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
                    non_auto = inst.fields.get(k)
                    if non_auto is not None and non_auto.cell.is_const:
                        raise ChastityViolationError(msg(f"잠겨 있는 상수 필드 '{role_cls.name}.{k}'는 자동 생성자 키워드 인자로 덮어쓸 수 없습니다.", f"Chastity constant field '{role_cls.name}.{k}' cannot be overwritten via auto-constructor keyword argument."), line)
                    for cls_anc in reversed(role_cls.lineage()):
                        locked_slot = inst.locked_fields.get((cls_anc, k))
                        if locked_slot is not None and locked_slot.cell.is_const:
                            raise ChastityViolationError(msg(f"잠겨 있는 상수 필드 '{role_cls.name}.{k}'는 자동 생성자 키워드 인자로 덮어쓸 수 없습니다.", f"Chastity constant field '{role_cls.name}.{k}' cannot be overwritten via auto-constructor keyword argument."), line)
                    raise LustTypeError(msg(f"role '{role_cls.name}' 자동 생성자에 알 수 없는 필드 키워드 인자 '{k}'가 전달되었습니다.", f"Auto-constructor for role '{role_cls.name}' got an unknown field keyword argument '{k}'."), line)
                by_name[k].cell.value = v
        return inst
    except LustRuntimeError as exc:
        raise interp._attach_error_context(exc, line)
    except RecursionError:
        raise interp._attach_error_context(
            OverstimulatedError(msg("재귀 호출 깊이가 파이썬 실행 한도를 초과했습니다.", "Recursion depth exceeded the Python execution limit."), line), line
        ) from None
    finally:
        interp._pop_frame(caller_frame, prev_caller_line)
        interp._tls.call_depth -= 1
