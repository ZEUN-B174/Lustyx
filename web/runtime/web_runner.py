"""
Lustyx v1.3.1 Web Runtime Adapter (Pyodide / Browser Web Worker)
====================================================================
lustyx 패키지 코어를 수정하지 않고 브라우저(Emscripten/Pyodide) 환경 및
로컬 싱글스레드 테스트 환경에서 100% 호환 실행하기 위한 경량 어댑터 모듈입니다.
"""

from __future__ import annotations

from collections import deque
from contextlib import nullcontext
from itertools import islice
import json
from pathlib import Path
import platform
import shutil
import sys
import time
from typing import Any, Callable, Optional

import lustyx
from lustyx.i18n import msg, normalize_lang, use_lang
from lustyx.errors import (
    LustError,
    LustExit,
    LustRuntimeError,
    OverstimulatedError,
)
from lustyx.values import (
    LustDict,
    LustErrorType,
    LustHarem,
    LustInstance,
    LustOrgy,
    LustPartner,
    LustScar,
    LustType,
    format_lust_value,
    lust_type_name,
)


def _preview_value(
    val: Any,
    _seen: set[int],
    *,
    _max_items: int = 24,
    _max_str: int = 160,
) -> str:
    if val is None:
        return "dry"
    if isinstance(val, bool):
        return "hard" if val else "soft"
    if isinstance(val, int) and val.bit_length() >= 14000:
        return msg("(초대형 정수)", "(huge integer)")
    if isinstance(val, str):
        return val[:_max_str] + "…" if len(val) > _max_str else val
    if isinstance(val, LustInstance):
        return f"<{val.role.name} instance>"
    if isinstance(val, LustScar):
        return val.summary
    if isinstance(val, LustType):
        return f"<Type {val.name}>"
    if isinstance(val, LustErrorType):
        return f"<ErrorType {val.name}>"
    if isinstance(val, LustHarem):
        obj_id = id(val)
        if obj_id in _seen:
            return "harem([...])"
        _seen.add(obj_id)
        try:
            with val._lock:
                sample = [k.value for k in islice(val._data, _max_items + 1)]
            truncated = len(sample) > _max_items
            parts = [_preview_value(v, _seen, _max_items=_max_items, _max_str=_max_str) for v in sample[:_max_items]]
            if truncated:
                parts.append("…")
            return "harem([" + ", ".join(parts) + "])"
        finally:
            _seen.discard(obj_id)
    if isinstance(val, (list, LustDict)):
        obj_id = id(val)
        if obj_id in _seen:
            return "[...]" if isinstance(val, list) else "{...}"
        _seen.add(obj_id)
        try:
            if isinstance(val, list):
                truncated = len(val) > _max_items
                sample = val[:_max_items]
                parts = [_preview_value(v, _seen, _max_items=_max_items, _max_str=_max_str) for v in sample]
                if truncated:
                    parts.append("…")
                return "[" + ", ".join(parts) + "]"
            with val._lock:
                sample_items = [(k.value, v) for k, v in islice(val._data.items(), _max_items + 1)]
            truncated = len(sample_items) > _max_items
            parts = [
                f"{_preview_value(k, _seen, _max_items=_max_items, _max_str=_max_str)}: "
                f"{_preview_value(v, _seen, _max_items=_max_items, _max_str=_max_str)}"
                for k, v in sample_items[:_max_items]
            ]
            if truncated:
                parts.append("…")
            return "{" + ", ".join(parts) + "}"
        finally:
            _seen.discard(obj_id)
    return str(val)


def _safe_preview(val: Any, max_len: int = 120) -> str:
    try:
        text = _preview_value(val, set())
    except (Exception, LustExit):
        text = f"<{lust_type_name(val)}>"
    if len(text) > max_len:
        return text[: max_len - 1] + "…"
    return text


class WebInterpreter(lustyx.Interpreter):
    """브라우저 Web Worker와 구조화 이벤트로 통신하는 Lustyx v1.3.1 인터프리터."""

    def __init__(
        self,
        debug: bool = True,
        emit_fn: Optional[Callable[[dict[str, Any]], None]] = None,
        swallow_fn: Optional[Callable[[str], str]] = None,
        sleep_fn: Optional[Callable[[float], None]] = None,
        single_thread: Optional[bool] = None,
    ) -> None:
        self._emit_fn = emit_fn or (lambda _evt: None)
        self._swallow_fn = swallow_fn
        self._sleep_fn = sleep_fn
        self._tracked_partners: deque[LustPartner] = deque(maxlen=25)
        self._tracked_orgies: deque[LustOrgy] = deque(maxlen=25)
        super().__init__(debug=debug, single_thread=single_thread)

    def _emit_event(self, event: dict[str, Any]) -> None:
        self._emit_fn(event)

    def _emit_stdout(self, text: str) -> None:
        with self._io_lock:
            self._emit_event({"kind": "moan", "text": text})

    def _emit_stderr(self, text: str) -> None:
        with self._io_lock:
            msg = text[len("[whimper] "):] if text.startswith("[whimper] ") else text
            self._emit_event({"kind": "whimper", "text": msg})

    def _emit_warning(self, name: str, message: str) -> None:
        with self._io_lock:
            self._emit_event({"kind": "warning", "name": name, "text": message})

    def _emit_moan(self, text: str) -> None:
        with self._io_lock:
            self._emit_event({"kind": "moan", "text": text})

    def _emit_whimper(self, text: str) -> None:
        with self._io_lock:
            self._emit_event({"kind": "whimper", "text": text})

    def _emit_whisper(self, text: str) -> None:
        with self._io_lock:
            self._emit_event({"kind": "whisper", "text": text})

    def _read_stdin(self, prompt_text: str) -> str:
        if self._swallow_fn is None:
            raise LustRuntimeError(
                msg("현재 환경에서는 대화형 swallow() 입력 브리지가 연결되어 있지 않습니다.", "Interactive swallow() input bridge is not connected in this environment.")
            )
        with self._stdin_lock:
            try:
                return str(self._swallow_fn(prompt_text))
            except LustError:
                raise
            except Exception as err:
                raise LustRuntimeError(msg(f"swallow() 입력 오류: {err}", f"swallow() input error: {err}")) from None

    def _sleep(self, secs: float) -> None:
        if self._sleep_fn is not None:
            self._sleep_fn(secs)
        else:
            super()._sleep(secs)

    def _create_partner(self, raw_args: tuple[Any, ...], call_kwargs: dict[str, Any]) -> LustPartner:
        p = LustPartner(raw_args, self, call_kwargs=call_kwargs)
        self._tracked_partners.append(p)
        return p

    def _create_orgy(self, n_or_names: Any) -> LustOrgy:
        o = LustOrgy(n_or_names, self)
        self._tracked_orgies.append(o)
        return o

    def _platform_label(self) -> str:
        if self.single_thread or sys.platform == "emscripten":
            return "web"
        sys_name = platform.system().lower()
        return "macos" if sys_name == "darwin" else (sys_name or sys.platform)

    def get_inspector_state(self) -> dict[str, Any]:
        """현재 동시성 워커, 실행 안전장치 상한, 최상위 변수 스냅샷을 반환합니다."""
        workers: list[dict[str, Any]] = []
        for idx, p in enumerate(self._tracked_partners, start=1):
            snap = p.snapshot()
            st = snap["status"]
            entry: dict[str, Any] = {
                "id": f"P{idx}",
                "kind": "partner",
                "name": snap["name"],
                "status": st,
            }
            if st == "satisfied":
                entry["detail"] = _safe_preview(snap["value"], 80)
            elif st == "ruined" and snap["error"] is not None:
                entry["detail"] = str(snap["error"])[:100]
            workers.append(entry)

        for idx, o in enumerate(self._tracked_orgies, start=1):
            snap = o.snapshot()
            partners = snap["partners"]
            depth = snap["depth"]
            workers.append(
                {
                    "id": f"O{idx}",
                    "kind": "orgy",
                    "name": f"orgy({depth}): " + ", ".join(partners[:4]) + ("…" if depth > 4 else ""),
                    "status": snap["status"],
                    "detail": msg(f"작업 대기 {snap['pending_tasks']}건", f"{snap['pending_tasks']} pending tasks"),
                }
            )

        globals_list: list[dict[str, Any]] = []
        for name, cell in self.global_env.cells.items():
            globals_list.append(
                {
                    "name": name,
                    "kind": "chastity" if cell.is_const else "touch",
                    "type": lust_type_name(cell.value),
                    "value": _safe_preview(cell.value, 96),
                }
            )

        return {
            "workers": workers,
            "safewords": {
                "version": lustyx.__version__,
                "platform": self._platform_label(),
                "max_thrust": self.max_thrust,
                "max_depth": self.max_depth,
                "max_range": self.max_range,
            },
            "globals": globals_list,
        }


class WebRuntime:
    """Web Worker 안에서 스크립트 실행 및 영속 REPL을 관리하는 세션 매니저."""

    def __init__(
        self,
        workspace_root: str = "/workspace",
        emit_fn: Optional[Callable[[dict[str, Any]], None]] = None,
        swallow_fn: Optional[Callable[[str], str]] = None,
        sleep_fn: Optional[Callable[[float], None]] = None,
        single_thread: Optional[bool] = None,
        lang: Optional[str] = None,
    ) -> None:
        self.workspace_root = Path(workspace_root)
        self.emit_fn = emit_fn or (lambda _evt: None)
        self.swallow_fn = swallow_fn
        self.sleep_fn = sleep_fn
        self.single_thread = single_thread
        self.lang: Optional[str] = normalize_lang(lang, strict=True) if lang is not None else None
        self._repl_interp: Optional[WebInterpreter] = None
        self._repl_buffer: list[str] = []
        self._workspace_files: dict[str, str] = {}

    def set_lang(self, lang: Optional[str]) -> Optional[str]:
        self.lang = normalize_lang(lang, strict=True) if lang is not None else None
        return self.lang

    def _lang_ctx(self, lang: Optional[str] = None):
        effective = self.lang if lang is None else normalize_lang(lang, strict=True)
        return use_lang(effective) if effective is not None else nullcontext()

    def _safe_workspace_path(self, rel_name: str) -> Path:
        cleaned = rel_name.replace("\\", "/").lstrip("/")
        parts = [p for p in cleaned.split("/") if p and p != "."]
        if not parts or any(p == ".." for p in parts):
            raise LustRuntimeError(msg(f"허용되지 않는 워크스페이스 파일 이름입니다: {rel_name}", f"Disallowed workspace filename: {rel_name}"))
        return self.workspace_root.joinpath(*parts)

    def _sync_workspace(self, files: dict[str, str]) -> None:
        self._workspace_files = dict(files)
        if self.workspace_root.exists():
            shutil.rmtree(self.workspace_root)
        self.workspace_root.mkdir(parents=True, exist_ok=True)
        for name, content in files.items():
            target = self._safe_workspace_path(name)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content, encoding="utf-8")

    def _resolve_error_file(
        self, err: LustError, workspace_files: Optional[dict[str, str]] = None
    ) -> Optional[str]:
        if getattr(err, "_is_blindfolded", False) or not err.file:
            return None
        raw = str(err.file).replace("\\", "/")
        if raw.startswith("<") or raw == "__repl__.lx" or raw.endswith("/__repl__.lx"):
            return None
        if workspace_files:
            if raw in workspace_files:
                return raw
            ws_posix = str(self.workspace_root).replace("\\", "/").rstrip("/") + "/"
            if raw.startswith(ws_posix):
                rel = raw[len(ws_posix) :]
                if rel in workspace_files:
                    return rel
            try:
                ws_resolved = str(self.workspace_root.resolve()).replace("\\", "/").rstrip("/") + "/"
                raw_resolved = str(Path(err.file).resolve()).replace("\\", "/")
                if raw_resolved.startswith(ws_resolved):
                    rel = raw_resolved[len(ws_resolved) :]
                    if rel in workspace_files:
                        return rel
            except Exception:
                pass
            target_name = Path(raw).name
            matches = [k for k in workspace_files if Path(k).name == target_name]
            if len(matches) == 1:
                return matches[0]
        return raw

    def _error_payload(
        self,
        err: LustError,
        *,
        needs_more: Optional[bool] = None,
        workspace_files: Optional[dict[str, str]] = None,
    ) -> dict[str, Any]:
        err_file = self._resolve_error_file(err, workspace_files)
        payload: dict[str, Any] = {
            "ok": False,
            "errorType": err.kind,
            "line": err.line,
            "file": err_file,
            "message": err.raw_message,
            "fullError": str(err),
        }
        if needs_more is not None:
            payload["needsMore"] = needs_more
        self.emit_fn(
            {
                "kind": "error",
                "errorType": err.kind,
                "line": err.line,
                "file": err_file,
                "message": err.raw_message,
                "text": str(err),
            }
        )
        return payload

    def run_workspace(
        self,
        files_json: str,
        entry_file: str = "main.lx",
        debug: bool = True,
        lang: Optional[str] = None,
    ) -> str:
        with self._lang_ctx(lang):
            return self._run_workspace_impl(files_json, entry_file=entry_file, debug=debug)

    def _internal_error_payload(
        self, exc: Exception, *, needs_more: Optional[bool] = None
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "ok": False,
            "errorType": exc.__class__.__name__,
            "line": None,
            "message": str(exc),
            "fullError": f"{exc.__class__.__name__}: {exc}",
        }
        if needs_more is not None:
            payload["needsMore"] = needs_more
        self.emit_fn(
            {
                "kind": "error",
                "errorType": exc.__class__.__name__,
                "line": None,
                "message": str(exc),
                "text": msg(
                    f"내부 런타임 오류 ({exc.__class__.__name__}): {exc}",
                    f"Internal runtime error ({exc.__class__.__name__}): {exc}",
                ),
            }
        )
        return payload

    def _run_workspace_impl(
        self,
        files_json: str,
        entry_file: str = "main.lx",
        debug: bool = True,
    ) -> str:
        interp = WebInterpreter(
            debug=debug,
            emit_fn=self.emit_fn,
            swallow_fn=self.swallow_fn,
            sleep_fn=self.sleep_fn,
            single_thread=self.single_thread,
        )

        started = time.perf_counter()
        result: dict[str, Any] = {"ok": True}
        files: Optional[dict[str, str]] = None
        try:
            files = json.loads(files_json)
            self._sync_workspace(files)
            entry_path = self._safe_workspace_path(entry_file)
            if not entry_path.is_file():
                raise LustRuntimeError(msg(f"실행할 파일 '{entry_file}'을 찾을 수 없습니다.", f"Entry file '{entry_file}' not found."))
            interp.run_file(entry_path)
        except LustExit as sig:
            result["exitCode"] = sig.code
        except RecursionError:
            result = self._error_payload(
                OverstimulatedError(msg("호출 또는 표현식 중첩 깊이가 한도를 초과했습니다.", "Call or expression nesting depth exceeded the limit."))
            )
        except LustError as err:
            result = self._error_payload(err, workspace_files=files)
        except Exception as exc:
            result = self._internal_error_payload(exc)
        finally:
            result["elapsedMs"] = round((time.perf_counter() - started) * 1000.0, 2)
            result["inspector"] = interp.get_inspector_state()

        return json.dumps(result, ensure_ascii=False)

    def repl_reset(self, debug: bool = True, lang: Optional[str] = None) -> str:
        with self._lang_ctx(lang):
            return self._repl_reset_impl(debug=debug)

    def _reset_repl_interpreter(self, debug: bool = True) -> None:
        self._repl_interp = WebInterpreter(
            debug=debug,
            emit_fn=self.emit_fn,
            swallow_fn=self.swallow_fn,
            sleep_fn=self.sleep_fn,
            single_thread=self.single_thread,
        )
        self._repl_buffer.clear()

    def _repl_reset_impl(self, debug: bool = True) -> str:
        self._reset_repl_interpreter(debug=debug)
        assert self._repl_interp is not None
        return json.dumps(
            {
                "ok": True,
                "needsMore": False,
                "reset": True,
                "inspector": self._repl_interp.get_inspector_state(),
            },
            ensure_ascii=False,
        )

    def repl_eval(
        self,
        line: str,
        debug: bool = True,
        files_json: Optional[str] = None,
        lang: Optional[str] = None,
    ) -> str:
        with self._lang_ctx(lang):
            return self._repl_eval_impl(line, debug=debug, files_json=files_json)

    def _repl_eval_impl(self, line: str, debug: bool = True, files_json: Optional[str] = None) -> str:
        if self._repl_interp is None:
            self._reset_repl_interpreter(debug=debug)
        else:
            self._repl_interp.debug = debug
        assert self._repl_interp is not None

        if files_json is not None:
            try:
                files: dict[str, str] = json.loads(files_json)
                self._sync_workspace(files)
            except LustError as err:
                payload = self._error_payload(err, needs_more=False, workspace_files=self._workspace_files)
                payload["inspector"] = self._repl_interp.get_inspector_state()
                return json.dumps(payload, ensure_ascii=False)
            except Exception as exc:
                payload = self._internal_error_payload(exc, needs_more=False)
                payload["inspector"] = self._repl_interp.get_inspector_state()
                return json.dumps(payload, ensure_ascii=False)

        if not self._repl_buffer:
            cmd = line.strip()
            if cmd in ("help", ".help"):
                return json.dumps(
                    {
                        "ok": True,
                        "needsMore": False,
                        "help": lustyx.get_repl_help_text(),
                        "inspector": self._repl_interp.get_inspector_state(),
                    },
                    ensure_ascii=False,
                )
            if cmd in (".reset", "reset"):
                return self._repl_reset_impl(debug=debug)
            if cmd in ("exit", "quit", ".exit", ".quit"):
                self._reset_repl_interpreter(debug=debug)
                assert self._repl_interp is not None
                return json.dumps(
                    {
                        "ok": True,
                        "needsMore": False,
                        "exited": True,
                        "exitCode": 0,
                        "message": msg(
                            "애프터케어 완료. REPL 세션을 종료하고 초기화했습니다.",
                            "Aftercare complete. REPL session ended and reset.",
                        ),
                        "inspector": self._repl_interp.get_inspector_state(),
                    },
                    ensure_ascii=False,
                )

        self._repl_buffer.append(line)
        code = "\n".join(self._repl_buffer)
        if not lustyx.is_repl_input_complete(code):
            return json.dumps(
                {
                    "ok": True,
                    "needsMore": True,
                    "inspector": self._repl_interp.get_inspector_state(),
                },
                ensure_ascii=False,
            )

        self._repl_buffer.clear()
        if not code.strip():
            return json.dumps(
                {
                    "ok": True,
                    "needsMore": False,
                    "inspector": self._repl_interp.get_inspector_state(),
                },
                ensure_ascii=False,
            )

        interp = self._repl_interp
        result: dict[str, Any] = {"ok": True, "needsMore": False}
        entry_anchor = self.workspace_root / "__repl__.lx"
        try:
            evaluated = interp.eval_repl(code, filename=entry_anchor)
            if evaluated is not None:
                result["value"], result["valueType"] = evaluated
        except LustExit as sig:
            self._reset_repl_interpreter(debug=debug)
            result["exited"] = True
            result["exitCode"] = sig.code
        except RecursionError:
            result = self._error_payload(
                OverstimulatedError(
                    msg(
                        "호출 또는 표현식 중첩 깊이가 한도를 초과했습니다.",
                        "Call or expression nesting depth exceeded the limit.",
                    )
                ),
                needs_more=False,
                workspace_files=self._workspace_files,
            )
        except LustError as err:
            result = self._error_payload(err, needs_more=False, workspace_files=self._workspace_files)
        except Exception as exc:
            result = self._internal_error_payload(exc, needs_more=False)
        finally:
            if self._repl_interp is not None:
                result["inspector"] = self._repl_interp.get_inspector_state()

        return json.dumps(result, ensure_ascii=False)
