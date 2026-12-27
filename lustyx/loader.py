"""Module loading, hoisting collision checks, and invite execution for Lustyx."""

from __future__ import annotations

from pathlib import Path
import threading
from typing import TYPE_CHECKING, Any, Optional

from .ast_nodes import (
    ContractDecl, ForeplayStmt, FromInviteStmt, InviteStmt, LockedDeclStmt,
    PositionDecl, RoleDecl, VarDeclStmt,
)
from .environment import Environment
from .errors import (
    BoundaryViolationError, ChastityViolationError, CircularInviteError,
    LustRuntimeError, LustSyntaxError, ModuleInviteError, OverstimulatedError,
)
from .i18n import msg
from .lexer import KEYWORDS
from .parser import check_syntax
from .containers import LustModule

if TYPE_CHECKING:
    from .interpreter import Interpreter


def exec_invite(interp: Interpreter, stmt: InviteStmt, env: Environment) -> None:
    mod = load_module(interp, stmt.module_path, stmt.line)
    alias = stmt.alias if stmt.alias is not None else mod.name
    if not alias.isidentifier() or alias in KEYWORDS:
        raise ModuleInviteError(
            msg(
                f"모듈 이름 '{alias}'를 식별자로 사용할 수 없습니다. 'invite \"{stmt.module_path}\" as 별칭'으로 지정하세요.",
                f"Module name '{alias}' is not a valid identifier. Use 'invite \"{stmt.module_path}\" as <alias>'.",
            ),
            stmt.line,
        )
    env.define(alias, mod, is_const=True, line=stmt.line, allow_redeclare=interp._can_redeclare(env))


def exec_from_invite(interp: Interpreter, stmt: FromInviteStmt, env: Environment) -> None:
    mod = load_module(interp, stmt.module_path, stmt.line)
    allow_redeclare = interp._can_redeclare(env)
    seen_binds: set[str] = set()
    pending: list[tuple[str, Any]] = []
    for orig, bind in stmt.items:
        if mod.is_private(orig):
            raise BoundaryViolationError(
                msg(
                    f"모듈 '{mod.name}'의 비공개(locked) 멤버 '{orig}'는 from invite로 가져올 수 없습니다.",
                    f"Cannot import locked private member '{orig}' from module '{mod.name}'.",
                ),
                stmt.line,
            )
        if not mod.has_attr(orig):
            raise ModuleInviteError(
                msg(
                    f"모듈 '{mod.name}'에 '{orig}' 멤버가 없어 invite할 수 없습니다.",
                    f"Cannot invite '{orig}': module '{mod.name}' has no such member.",
                ),
                stmt.line,
            )
        if bind in seen_binds:
            raise LustRuntimeError(
                msg(
                    f"같은 from invite 문에 '{bind}'이(가) 중복 선언되어 있습니다.",
                    f"Duplicate binding '{bind}' in the same from invite statement.",
                ),
                stmt.line,
            )
        env.check_definable(bind, stmt.line, allow_redeclare=allow_redeclare)
        seen_binds.add(bind)
        pending.append((bind, mod.get_attr(orig, stmt.line)))
    for bind, val in pending:
        env.define(bind, val, line=stmt.line, allow_redeclare=allow_redeclare)


def check_hoisted_pose_collisions(interp: Interpreter, stmts: list[Any]) -> None:
    prior_consts: set[str] = set()
    for stmt in stmts:
        inner = stmt.decl if isinstance(stmt, LockedDeclStmt) else stmt
        if interp._is_hoisted_pose(stmt):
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


def stmt_bound_names(stmt: Any) -> list[str]:
    if isinstance(stmt, LockedDeclStmt):
        return stmt_bound_names(stmt.decl)
    if isinstance(stmt, (VarDeclStmt, PositionDecl, ContractDecl, RoleDecl)):
        return [stmt.name]
    if isinstance(stmt, InviteStmt):
        return [stmt.alias if stmt.alias is not None else Path(stmt.module_path).stem]
    if isinstance(stmt, FromInviteStmt):
        return [bind for _, bind in stmt.items]
    return []


def exec_module_stmts(
    interp: Interpreter, stmts: list[Any], mod_env: Environment, private_names: set[str]
) -> None:
    check_hoisted_pose_collisions(interp, stmts)
    ordered = [s for s in stmts if interp._is_hoisted_pose(s)] + [
        s for s in stmts if not isinstance(s, ForeplayStmt) and not interp._is_hoisted_pose(s)
    ]
    for stmt in ordered:
        before = set(mod_env.cells)
        interp.exec_stmt(stmt, mod_env)
        bound = set(stmt_bound_names(stmt)) | (set(mod_env.cells) - before)
        if isinstance(stmt, LockedDeclStmt):
            private_names.update(bound)
        else:
            private_names.difference_update(bound)


def load_module(interp: Interpreter, raw_path: str, line: int) -> LustModule:
    if not raw_path or not raw_path.strip() or "\x00" in raw_path:
        raise ModuleInviteError(msg("모듈 경로가 비어 있거나 유효하지 않습니다.", "Module path is empty or invalid."), line)
    with interp._module_lock:
        if raw_path in interp._module_cache:
            return interp._module_cache[raw_path]

    fstack = interp._tls.file_stack
    if interp.fs_root is not None:
        try:
            root = interp.fs_root.resolve()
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
        with interp._module_lock:
            if resolved in interp._module_cache:
                return interp._module_cache[resolved]
            loading = interp._loading_modules.get(resolved)
            if loading is not None:
                cur: Optional[int] = loading[0]
                while cur is not None:
                    if cur == tid:
                        raise CircularInviteError(msg(f"순환 모듈 invite가 감지되었습니다: '{cand.name}'", f"Circular module invite detected: '{cand.name}'."), line)
                    target_mod = interp._module_waiters.get(cur)
                    if target_mod is None:
                        break
                    next_loading = interp._loading_modules.get(target_mod)
                    cur = next_loading[0] if next_loading is not None else None
                interp._module_waiters[tid] = resolved
                wait_evt = loading[1]
            else:
                my_evt = threading.Event()
                interp._loading_modules[resolved] = (tid, my_evt)
                break
        if wait_evt is not None:
            try:
                if not wait_evt.wait(timeout=10.0):
                    raise CircularInviteError(
                        msg(f"모듈 '{cand.name}' 로딩 대기 중 순환 참조 또는 교착 상태가 감지되었습니다.", f"Circular reference or deadlock detected while waiting for module '{cand.name}' to load."), line
                    )
            finally:
                with interp._module_lock:
                    interp._module_waiters.pop(tid, None)

    fstack.append(resolved_path)
    caller_frame, prev_caller_line = interp._push_frame(f"<module {cand.stem}>", cand.name, None, line)
    prev_depth = interp._tls.module_depth
    prev_classes = interp._tls.class_stack
    prev_errors = interp._tls.active_errors
    interp._tls.module_depth = prev_depth + 1
    interp._tls.class_stack = []
    interp._tls.active_errors = []
    try:
        source = resolved_path.read_text(encoding="utf-8-sig")
        stmts = check_syntax(source)
        mod_env = Environment(parent=interp.builtins_env, protected_parent=interp.builtins_env, is_root_scope=True)
        private_names: set[str] = set()
        exec_module_stmts(interp, stmts, mod_env, private_names)
        mod_obj = LustModule(cand.stem, {}, source=cand.name, cells=mod_env.cells, private_names=private_names)
        with interp._module_lock:
            interp._module_cache[resolved] = mod_obj
        return mod_obj
    except LustSyntaxError as err:
        raise ModuleInviteError(msg(f"모듈 '{cand.name}' 문법 오류: {err.format_summary()}", f"Syntax error in module '{cand.name}': {err.format_summary()}"), line) from None
    except LustRuntimeError as err:
        raise interp._attach_error_context(err, err.line if err.line is not None else line)
    except RecursionError:
        raise interp._attach_error_context(
            OverstimulatedError(msg("호출 또는 표현식 중첩 깊이가 파이썬 실행 한도를 초과했습니다.", "Call or expression nesting depth exceeded the Python recursion limit.")), line
        ) from None
    except (OSError, UnicodeDecodeError) as err:
        raise ModuleInviteError(msg(f"모듈 읽기 실패 ('{raw_path}'): {err}", f"Failed to read module '{raw_path}': {err}"), line)
    finally:
        interp._tls.class_stack = prev_classes
        interp._tls.active_errors = prev_errors
        interp._tls.module_depth = prev_depth
        interp._pop_frame(caller_frame, prev_caller_line)
        fstack.pop()
        with interp._module_lock:
            interp._loading_modules.pop(resolved, None)
            my_evt.set()
