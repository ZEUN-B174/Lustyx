from __future__ import annotations

from contextlib import contextmanager
import os
import threading
from typing import Iterator, Optional

SUPPORTED_LANGS: tuple[str, ...] = ("ko", "en")
DEFAULT_LANG: str = "ko"

_lock = threading.RLock()
_explicit_lang: Optional[str] = None


def normalize_lang(raw: Optional[str], *, strict: bool = False) -> str:
    """언어 태그('ko', 'en', 'en-US', 'ko_KR' 등)를 'ko' 또는 'en'으로 정규화합니다."""
    if raw is None:
        return DEFAULT_LANG
    cleaned = str(raw).strip().lower().replace("_", "-")
    if not cleaned:
        if strict:
            raise ValueError(f"Unsupported language: {raw!r} (expected 'ko' or 'en').")
        return DEFAULT_LANG
    base = cleaned.split("-", 1)[0]
    if base in SUPPORTED_LANGS:
        return base
    if strict:
        raise ValueError(f"Unsupported language: {raw!r} (expected 'ko' or 'en').")
    return DEFAULT_LANG


def get_lang() -> str:
    """현재 활성화된 언어 코드('ko' 또는 'en')를 반환합니다."""
    lang = _explicit_lang
    if lang is not None:
        return lang
    return normalize_lang(os.environ.get("LUSTYX_LANG"), strict=False)


def set_lang(lang: Optional[str]) -> str:
    """전역 출력 언어를 'ko' 또는 'en'으로 설정합니다 (None이면 LUSTYX_LANG/기본값으로 복원)."""
    global _explicit_lang
    with _lock:
        if lang is None:
            _explicit_lang = None
            return get_lang()
        normalized = normalize_lang(lang, strict=True)
        _explicit_lang = normalized
        return normalized


@contextmanager
def use_lang(lang: Optional[str]) -> Iterator[str]:
    """컨텍스트 블록 안에서만 출력 언어를 임시로 전환합니다."""
    global _explicit_lang
    with _lock:
        prev = _explicit_lang
        active = set_lang(lang)
    try:
        yield active
    finally:
        with _lock:
            _explicit_lang = prev


def msg(ko: str, en: str) -> str:
    """현재 언어 설정에 따라 한국어 또는 영어 메시지를 반환합니다."""
    return en if get_lang() == "en" else ko
