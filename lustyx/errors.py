from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Optional
from .i18n import msg


# =============================================================================
# 1. Stack Frames, Control-Flow Signals & Exception Hierarchy (27 Classes)
# =============================================================================


@dataclass(slots=True)
class CallFrame:
    name: str
    file: str
    line: Optional[int] = None


class LustError(Exception):
    """Lustyx 모든 예외의 최상위 클래스."""

    def __init__(
        self,
        message: str,
        line: Optional[int] = None,
        *,
        file: Optional[str] = None,
        trace: Optional[list[CallFrame]] = None,
    ) -> None:
        self.raw_message = message
        self.line = line
        self.file = file
        self.trace: list[CallFrame] = list(trace) if trace else []
        self._trace_captured: bool = trace is not None
        self._is_blindfolded = False
        super().__init__(self.format_summary())

    @property
    def kind(self) -> str:
        return self.__class__.__name__

    def format_summary(self) -> str:
        loc = f" [line {self.line}]" if self.line is not None else ""
        return f"{self.kind}{loc}: {self.raw_message}"

    def format_full(self) -> str:
        summary = self.format_summary()
        if self._is_blindfolded or not self.trace:
            return summary
        lines = [summary, msg("  스택 추적 (최근 호출이 아래):", "  Stack trace (most recent call last):")]
        for frame in self.trace:
            loc = f"{frame.file}:{frame.line}" if frame.line is not None else frame.file
            lines.append(f"    at {frame.name} ({loc})")
        return "\n".join(lines)

    def __str__(self) -> str:
        return self.format_full()


class LustSyntaxError(LustError): pass
class LustRuntimeError(LustError): pass
class LustNameError(LustRuntimeError): pass
class LustTypeError(LustRuntimeError): pass
class TabooKeyError(LustTypeError): pass
class TooDeepError(LustRuntimeError): pass
class OverstimulatedError(LustRuntimeError): pass
class RangeLimitError(LustRuntimeError): pass
class DryCollectionError(LustRuntimeError): pass
class DryPullOutError(DryCollectionError): pass
class HardLimitError(LustRuntimeError): pass
class ChastityViolationError(LustRuntimeError): pass
class CollarViolationError(ChastityViolationError): pass
class PrematureClimaxError(LustRuntimeError): pass
class IgnoredSafewordError(LustRuntimeError): pass
class TangledBondageError(LustRuntimeError): pass
class SpankError(LustRuntimeError): pass
class BoundaryViolationError(LustRuntimeError): pass
class ContractBreachError(LustRuntimeError): pass
class DisobedienceError(LustRuntimeError): pass
class ModuleInviteError(LustRuntimeError): pass
class CircularInviteError(ModuleInviteError): pass
class PillowtalkError(LustRuntimeError): pass
class SmutError(LustRuntimeError): pass
class SwearError(LustRuntimeError): pass


class BlindfoldedError(LustRuntimeError):
    """@blindfold 함수/메서드에서 탈출한 예외의 위치·원인·스택 은폐."""

    def __init__(self) -> None:
        super().__init__(
            msg("??? (blindfolded: 눈이 가려져 에러 발생 위치와 상세 원인을 알 수 없습니다.)", "??? (blindfolded: error location and details are hidden.)"),
            line=None,
            file=None,
            trace=[],
        )
        self._is_blindfolded = True


RUNTIME_ERROR_TYPES: dict[str, type[LustRuntimeError]] = {
    cls.__name__: cls
    for cls in (
        LustRuntimeError, LustNameError, LustTypeError, TabooKeyError, TooDeepError,
        OverstimulatedError, RangeLimitError, DryCollectionError, DryPullOutError,
        HardLimitError, ChastityViolationError, CollarViolationError, PrematureClimaxError,
        IgnoredSafewordError, TangledBondageError, SpankError, BoundaryViolationError,
        ContractBreachError, DisobedienceError, ModuleInviteError, CircularInviteError,
        BlindfoldedError, PillowtalkError, SmutError, SwearError,
    )
}

BUILTIN_TYPE_NAMES: tuple[str, ...] = (
    "Dry", "Bool", "Number", "String", "List", "Dict", "Harem", "Position",
    "Role", "Contract", "Scar", "Module", "Cuffs", "Partner", "Orgy", "Type", "ErrorType",
)

RESERVED_GLOBAL_TYPE_NAMES: frozenset[str] = frozenset(BUILTIN_TYPE_NAMES) | frozenset(RUNTIME_ERROR_TYPES)


class _ClimaxSignal(Exception):
    def __init__(self, value: Any, line: Optional[int] = None, *, has_value: bool = False) -> None:
        super().__init__()
        self.value = value
        self.line = line
        self.has_value = has_value


class _SafewordSignal(Exception):
    pass


class _DeeperSignal(Exception):
    pass


class LustExit(BaseException):
    """std/session.retreat(code) 또는 foreplay climax code 종료 신호 (punish로 포착되지 않음)."""

    def __init__(self, code: int = 0) -> None:
        super().__init__(code)
        self.code = code
