#!/usr/bin/env python3
"""
Lustyx (.lx) Static Documentation + Web Playground Site Builder (Facade)
========================================================================
외부 패키지 의존성 0개(Python 표준 라이브러리 전용)로 루트의 README.md, docs/*.md,
lustyx/ 패키지, 예제 .lx 파일, lustyx-vscode 자산을 통합 빌드해 web/dist/를 생성합니다.

실제 구현은 ``web/builder/`` 패키지에 역할별로 분리되어 있으며, 본 파일은
CLI 진입점(``python web/build.py``)과 기존 공개·테스트 심볼 재익스포트 파사드입니다.

사용법:
    python web/build.py
"""

from __future__ import annotations

import sys
from pathlib import Path

_WEB_DIR = Path(__file__).resolve().parent
if str(_WEB_DIR) not in sys.path:
    sys.path.insert(0, str(_WEB_DIR))

from builder import (  # noqa: E402, F401
    DIST_ROOT,
    DOC_SPECS,
    DOC_SPECS_EN,
    DOWNLOAD_SPEC,
    DOWNLOAD_SPEC_EN,
    GITHUB_REPO_URL,
    ICONS,
    LUSTYX_SHORT_VERSION,
    LUSTYX_VERSION,
    REPO_ROOT,
    SITE_BASE_URL,
    SITE_NAME,
    SRC_ROOT,
    WEB_ROOT,
    DocSpec,
    _CONC_BUILTINS,
    _CONSTANTS,
    _ESCAPE_RE,
    _IDENT_RE,
    _IO_BUILTINS,
    _KO_SPEC_BY_SLUG,
    _KW_DECL,
    _KW_FLOW,
    _KW_MOD,
    _KW_OP,
    _KW_STRUCT,
    _MAGIC,
    _METHODS,
    _NUM_RE,
    _OP_RE,
    _SELF_VARS,
    _SearchSectionExtractor,
    _TYPES,
    _asset_hash,
    _site_prefixes,
    build_examples_js,
    build_robots_txt,
    build_site,
    build_sitemap_xml,
    build_vscode_lang_bundle,
    convert_markdown,
    extract_search_entries,
    github_slugify,
    highlight_lustyx,
    is_table_separator,
    parse_list_block,
    render_doc_page,
    render_download_content,
    render_inline,
    render_inline_math,
    render_json_ld,
    rewrite_href,
    split_table_row,
    strip_md_inline,
)


if __name__ == "__main__":
    for _stream in (sys.stdout, sys.stderr):
        if hasattr(_stream, "reconfigure"):
            try:
                _stream.reconfigure(encoding="utf-8")
            except Exception:
                pass
    build_site()
