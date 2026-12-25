"""Concurrency primitives for Lustyx: cuffs mutex, partner worker, and orgy pool."""

from __future__ import annotations

import math
import queue
import sys
import threading
import time
from typing import TYPE_CHECKING, Any, Callable, Optional
import weakref

from .containers import LustList, _is_callable, _is_int, _is_number
from .errors import LustExit, LustRuntimeError, LustTypeError, TangledBondageError
from .i18n import msg

if TYPE_CHECKING:
    from .interpreter import Interpreter


def _current_partner_label() -> Optional[str]:
    tname = threading.current_thread().name
    if tname.startswith("lust-partner:"):
        return tname[len("lust-partner:") :]
    return None


class LustCuffs:
    """데드락/타임아웃 감지가 가능한 뮤텍스(cuffs)."""

    _lust_type_name = "Cuffs"

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._meta_lock = threading.Lock()
        self._owner: Optional[int] = None
        self._owner_name: Optional[str] = None

    def _owner_desc(self) -> str:
        return msg(f"다른 partner('{self._owner_name}')", f"another partner ('{self._owner_name}')") if self._owner_name else msg("다른 partner", "another partner")

    def tie_up(self, timeout: Any = 2.0) -> None:
        wait_secs = _to_valid_timeout_secs(
            timeout,
            msg("tie_up(timeout)에는 0 이상의 유한한 숫자가 필요합니다.", "tie_up(timeout) requires a finite non-negative number."),
            msg("tie_up(timeout) 값이 허용 가능한 대기 시간 범위를 초과했습니다.", "tie_up(timeout) value exceeded the allowed wait duration."),
        )
        tid = threading.get_ident()
        with self._meta_lock:
            if self._owner == tid:
                raise TangledBondageError(msg("이미 본인이 채워둔 수갑(cuffs)을 또 잠그려다 스스로 얽혔습니다 (Self-Deadlock).", "Self-deadlock: tried to tie_up cuffs already held by the current partner."))
        acquired = self._lock.acquire(timeout=wait_secs)
        if not acquired:
            with self._meta_lock:
                desc = self._owner_desc()
            raise TangledBondageError(msg(f"{desc}가 수갑(cuffs)을 풀어주지 않아 데드락 타임아웃이 발생했습니다.", f"Deadlock timeout: {desc} did not release cuffs in time."))
        with self._meta_lock:
            self._owner = tid
            self._owner_name = _current_partner_label()

    def untie(self) -> None:
        tid = threading.get_ident()
        with self._meta_lock:
            if self._owner is None:
                raise TangledBondageError(msg("묶여 있지도 않은 수갑(cuffs)을 풀려고 했습니다.", "Tried to untie cuffs that are not currently locked."))
            if self._owner != tid:
                raise TangledBondageError(msg(f"{self._owner_desc()}가 채운 수갑을 무단으로 풀 수 없습니다.", f"Cannot untie cuffs locked by {self._owner_desc()}."))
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
        msg(f"{label}(timeout)에는 0 이상의 유한한 숫자 또는 dry가 필요합니다.", f"{label}(timeout) requires a finite non-negative number or dry."),
        msg(f"{label}(timeout) 값이 허용 가능한 대기 시간 범위를 초과했습니다.", f"{label}(timeout) value exceeded the allowed wait duration."),
        line,
    )


class LustPartner:
    """단일 백그라운드 워커(partner) — Pyodide 환경에서는 finish() 시 지연 순차 실행."""

    _lust_type_name = "Partner"

    def __init__(
        self, raw_args: tuple[Any, ...], interpreter: Interpreter, call_kwargs: Optional[dict[str, Any]] = None
    ) -> None:
        if not raw_args:
            raise LustTypeError(msg("partner()에는 실행할 함수(pose, 화살표 함수 또는 role 메서드)가 필요합니다.", "partner() requires a callable function (pose, arrow function, or role method)."))
        if isinstance(raw_args[0], str):
            if not raw_args[0].strip():
                raise LustTypeError(msg("partner()의 이름은 비어 있지 않은 문자열이어야 합니다.", "partner() name must be a non-empty String."))
            if len(raw_args) < 2:
                raise LustTypeError(msg("partner(name, fn, *args)에는 이름 뒤에 실행할 함수를 넘겨야 합니다.", "partner(name, fn, *args) requires a callable function after the name."))
            name, fn, call_args = raw_args[0], raw_args[1], list(raw_args[2:])
        else:
            name, fn, call_args = interpreter._next_partner_name(), raw_args[0], list(raw_args[1:])
        if not _is_callable(fn):
            raise LustTypeError(msg("partner()에는 pose, 화살표 함수 또는 role 메서드를 넘겨야 합니다.", "partner() requires a pose, arrow function, or role method."))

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
                    restore_tls=restore_tls, err_prefix=msg(f"partner '{self._name}' 실행 중 오류", f"Error while running partner '{self._name}'"),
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
                msg(f"partner '{self._name}'이(가) 자기 자신의 종료를 기다리려다 스스로 얽혔습니다 (Self-Deadlock).", f"Self-deadlock: partner '{self._name}' tried to wait for itself."), _line
            )
        if deferred is not None:
            with self._lock:
                self._deferred = None
            deferred()
        else:
            if not self._done.wait(timeout=wait_secs):
                raise TangledBondageError(
                    msg(f"partner '{self._name}'이(가) 제한 시간({timeout}초) 내에 끝나지 않아 타임아웃이 발생했습니다.", f"Timeout: partner '{self._name}' did not finish within {timeout}s."), _line
                )
            if self._thread is not None:
                self._thread.join()
        with self._lock:
            status, val, err = self._status, self._value, self._error
        if status == "satisfied":
            return val
        if isinstance(err, (LustRuntimeError, LustExit)):
            raise err
        raise LustRuntimeError(msg(f"partner '{self._name}' 실행 중 오류: {err}", f"Error in partner '{self._name}': {err}"), _line)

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

    _lust_type_name = "Orgy"

    @staticmethod
    def _parse_partners(partners: Any, interpreter: Interpreter) -> list[str]:
        max_partners = getattr(interpreter, "MAX_ORGY_PARTNERS", 256)
        if _is_int(partners):
            if partners < 1:
                raise LustTypeError(msg("orgy(partners)의 파트너 수는 1 이상의 정수여야 합니다.", "orgy(partners) count must be an integer >= 1."))
            if partners > max_partners:
                raise LustRuntimeError(
                    msg(
                        f"orgy(partners)의 파트너 수가 허용 상한({max_partners}명)을 초과했습니다.",
                        f"orgy(partners) count exceeds the maximum limit ({max_partners}).",
                    )
                )
            return [interpreter._next_partner_name() for _ in range(partners)]
        if isinstance(partners, list):
            snap = list(partners)
            if not snap:
                raise LustTypeError(msg("orgy(partners)에는 최소 1명 이상의 파트너가 필요합니다.", "orgy(partners) requires at least 1 partner."))
            if len(snap) > max_partners:
                raise LustRuntimeError(
                    msg(
                        f"orgy(partners)의 파트너 수가 허용 상한({max_partners}명)을 초과했습니다.",
                        f"orgy(partners) count exceeds the maximum limit ({max_partners}).",
                    )
                )
            for item in snap:
                if not isinstance(item, str) or not item.strip():
                    raise LustTypeError(msg("orgy(partners)의 파트너 이름은 모두 비어 있지 않은 문자열이어야 합니다.", "All partner names in orgy(partners) must be non-empty Strings."))
            return snap
        raise LustTypeError(msg("orgy(partners)에는 1 이상의 정수 또는 파트너 이름 문자열 리스트가 필요합니다.", "orgy(partners) requires an integer >= 1 or a List of partner name Strings."))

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
            raise LustTypeError(msg("orgy.dispatch()에는 pose, 화살표 함수 또는 role 메서드를 넘겨야 합니다.", "orgy.dispatch() requires a pose, arrow function, or role method."))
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
                    restore_tls=self._single_thread, err_prefix=msg("orgy 작업 실행 중 오류", "Error while running orgy task"),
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
                raise LustRuntimeError(msg("이미 finish()로 종료된 orgy 풀에는 작업을 추가할 수 없습니다.", "Cannot dispatch tasks to an orgy pool that has already finished."))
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
                    msg("orgy 풀의 partner가 자기 자신이 속한 orgy의 finish()를 기다리려다 스스로 얽혔습니다 (Self-Deadlock).", "Self-deadlock: a partner inside an orgy pool tried to wait on its own orgy.finish()."), _line
                )
        if self._single_thread:
            with self._lock:
                if self._finished:
                    raise LustRuntimeError(msg("이미 finish()로 종료된 orgy 풀입니다.", "This orgy pool has already been closed with finish()."), _line)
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
                    raise LustRuntimeError(msg("이미 finish()로 종료된 orgy 풀입니다.", "This orgy pool has already been closed with finish()."), _line)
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
                                msg(f"orgy 풀이 제한 시간({timeout}초) 내에 모든 작업을 끝내지 못해 타임아웃이 발생했습니다.", f"Timeout: orgy pool did not complete all tasks within {timeout}s."), _line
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
                raise LustRuntimeError(msg("orgy 작업이 비정상적으로 종료되었습니다.", "An orgy task terminated abnormally."), _line)
            results.append(task.value)
        return results

    def __repr__(self) -> str:
        count = len(self._partner_names)
        preview = ", ".join(self._partner_names[:5]) + (", ..." if count > 5 else "")
        return f"<Orgy ({count} partners: {preview})>"
