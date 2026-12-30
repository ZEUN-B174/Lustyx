"""End-to-end static site build pipeline with SHA-256 asset cache busting."""

from __future__ import annotations

import hashlib
import json
import re
import shutil
from pathlib import Path
from typing import Dict, List, Optional

from .config import (
    DIST_ROOT,
    DOC_SPECS,
    DOC_SPECS_EN,
    DOWNLOAD_SPEC,
    DOWNLOAD_SPEC_EN,
    LUSTYX_SHORT_VERSION,
    LUSTYX_VERSION,
    REPO_ROOT,
    SRC_ROOT,
    WEB_ROOT,
    DocSpec,
    _KO_SPEC_BY_SLUG,
)
from .markdown import convert_markdown
from .playground_assets import build_examples_js, build_vscode_lang_bundle
from .search import build_robots_txt, build_sitemap_xml, extract_search_entries
from .templates import render_doc_page, render_download_content


def _asset_hash(path: Path) -> str:
    """Return an 8-character SHA-256 fingerprint for cache busting."""
    return hashlib.sha256(path.read_bytes()).hexdigest()[:8]


def build_site(out_dir: Optional[Path] = None, *, quiet: bool = False) -> Path:
    dist_root = Path(out_dir) if out_dir is not None else DIST_ROOT
    if dist_root.exists():
        shutil.rmtree(dist_root)
    (dist_root / "assets").mkdir(parents=True, exist_ok=True)
    (dist_root / "docs").mkdir(parents=True, exist_ok=True)
    (dist_root / "playground" / "runtime").mkdir(parents=True, exist_ok=True)
    (dist_root / "playground" / "vendor").mkdir(parents=True, exist_ok=True)

    # Ensure GitHub Pages serves dotfiles / raw files without Jekyll interference
    (dist_root / ".nojekyll").write_text("", encoding="utf-8")

    # Publish user-facing AI agent guide at /llms.txt
    user_agents_md = REPO_ROOT / "docs" / "AGENTS-users.md"
    if user_agents_md.is_file():
        shutil.copy2(user_agents_md, dist_root / "llms.txt")

    # Copy shared assets
    shutil.copy2(SRC_ROOT / "styles" / "alili.css", dist_root / "assets" / "alili.css")
    shutil.copy2(SRC_ROOT / "docs" / "docs.js", dist_root / "assets" / "docs.js")
    shutil.copy2(
        REPO_ROOT / "lustyx-vscode" / "icons" / "lustyx-dark.svg",
        dist_root / "assets" / "lustyx-dark.svg",
    )
    shutil.copy2(
        REPO_ROOT / "lustyx-vscode" / "icons" / "lustyx-light.svg",
        dist_root / "assets" / "lustyx-light.svg",
    )
    shutil.copy2(REPO_ROOT / "assets" / "lustyx.ico", dist_root / "favicon.ico")
    shutil.copy2(
        REPO_ROOT / "lustyx-vscode" / "icons" / "lustyx-icon.png",
        dist_root / "assets" / "favicon.png",
    )
    src_assets_dir = SRC_ROOT / "assets"
    if src_assets_dir.is_dir():
        for asset_file in src_assets_dir.iterdir():
            if asset_file.is_file():
                shutil.copy2(asset_file, dist_root / "assets" / asset_file.name)
    repo_assets_dir = REPO_ROOT / "assets"
    if repo_assets_dir.is_dir():
        for asset_file in repo_assets_dir.iterdir():
            if asset_file.is_file() and asset_file.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp", ".svg"}:
                shutil.copy2(asset_file, dist_root / "assets" / asset_file.name)

    # Copy playground frontend + runtime Python files
    for src_file in (SRC_ROOT / "playground").iterdir():
        if src_file.is_file():
            dst_file = dist_root / "playground" / src_file.name
            if src_file.name == "index.html":
                pg_html = src_file.read_text(encoding="utf-8")
                pg_html = re.sub(
                    r'<span class="brand-badge">v\d+\.\d+ Web</span>',
                    f'<span class="brand-badge">v{LUSTYX_SHORT_VERSION} Web</span>',
                    pg_html,
                )
                pg_html = re.sub(
                    r'<span id="safewords-summary" class="tab-badge">v\d+\.\d+</span>',
                    f'<span id="safewords-summary" class="tab-badge">v{LUSTYX_SHORT_VERSION}</span>',
                    pg_html,
                )
                dst_file.write_text(pg_html, encoding="utf-8")
            else:
                shutil.copy2(src_file, dst_file)

    lust_pkg_dst = dist_root / "playground" / "runtime" / "lustyx"
    lust_pkg_dst.mkdir(parents=True, exist_ok=True)
    pkg_filenames: List[str] = []
    for py_file in sorted((REPO_ROOT / "lustyx").glob("*.py")):
        shutil.copy2(py_file, lust_pkg_dst / py_file.name)
        pkg_filenames.append(py_file.name)
    shutil.copy2(
        WEB_ROOT / "runtime" / "web_runner.py",
        dist_root / "playground" / "runtime" / "web_runner.py",
    )
    (dist_root / "playground" / "runtime" / "manifest.json").write_text(
        json.dumps({"version": LUSTYX_VERSION, "files": pkg_filenames}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    # Generate browser bundles
    (dist_root / "playground" / "vendor" / "lustyx-lang.js").write_text(
        build_vscode_lang_bundle(), encoding="utf-8"
    )
    (dist_root / "playground" / "examples.js").write_text(
        build_examples_js(), encoding="utf-8"
    )

    # Compute content hashes for cache busting on all static CSS/JS assets
    alili_css_v = _asset_hash(dist_root / "assets" / "alili.css")
    docs_v = _asset_hash(dist_root / "assets" / "docs.js")
    doc_asset_versions: Dict[str, str] = {
        "alili.css": alili_css_v,
        "docs.js": docs_v,
    }
    pg_css_v = _asset_hash(dist_root / "playground" / "playground.css")
    lang_js_v = _asset_hash(dist_root / "playground" / "vendor" / "lustyx-lang.js")
    examples_v = _asset_hash(dist_root / "playground" / "examples.js")
    monaco_v = _asset_hash(dist_root / "playground" / "monaco-lustyx.js")
    ui_i18n_v = _asset_hash(dist_root / "playground" / "ui-i18n.js")
    share_zip_v = _asset_hash(dist_root / "playground" / "share-zip.js")
    worker_out = dist_root / "playground" / "worker.js"
    app_out = dist_root / "playground" / "app.js"
    if worker_out.is_file() and app_out.is_file():
        worker_v = _asset_hash(worker_out)
        app_text = app_out.read_text(encoding="utf-8")
        app_text = app_text.replace("'./worker.js'", f"'./worker.js?v={worker_v}'")
        app_out.write_text(app_text, encoding="utf-8")
    app_v = _asset_hash(app_out)

    pg_index_out = dist_root / "playground" / "index.html"
    if pg_index_out.is_file():
        pg_html = pg_index_out.read_text(encoding="utf-8")
        pg_replacements = (
            ('href="../assets/alili.css"', f'href="../assets/alili.css?v={alili_css_v}"'),
            ('href="./playground.css"', f'href="./playground.css?v={pg_css_v}"'),
            ('src="./vendor/lustyx-lang.js"', f'src="./vendor/lustyx-lang.js?v={lang_js_v}"'),
            ('src="./examples.js"', f'src="./examples.js?v={examples_v}"'),
            ('src="./monaco-lustyx.js"', f'src="./monaco-lustyx.js?v={monaco_v}"'),
            ('src="./ui-i18n.js"', f'src="./ui-i18n.js?v={ui_i18n_v}"'),
            ('src="./share-zip.js"', f'src="./share-zip.js?v={share_zip_v}"'),
            ('src="./app.js"', f'src="./app.js?v={app_v}"'),
        )
        for old, new in pg_replacements:
            pg_html = pg_html.replace(old, new)
        pg_index_out.write_text(pg_html, encoding="utf-8")

    # Build Markdown documentation pages + search index
    search_index: List[Dict[str, object]] = []
    available_docs = [d for d in DOC_SPECS if d.src_path.is_file()]

    for idx, doc in enumerate(available_docs):
        md_text = doc.src_path.read_text(encoding="utf-8-sig")
        article_html, headings = convert_markdown(md_text, doc)
        prev_doc = available_docs[idx - 1] if idx > 0 else None
        next_doc = available_docs[idx + 1] if idx + 1 < len(available_docs) else None

        page_html = render_doc_page(
            doc, article_html, headings, prev_doc, next_doc, asset_versions=doc_asset_versions
        )
        out_path = dist_root / doc.out_rel
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(page_html, encoding="utf-8")

        # Add page, headings, and full section content to quick search index
        search_index.extend(extract_search_entries(doc, article_html, headings))

    # Add dedicated download page (ko)
    dl_html, dl_headings = render_download_content("ko")
    dl_page_html = render_doc_page(
        DOWNLOAD_SPEC, dl_html, dl_headings, None, None, available_docs, asset_versions=doc_asset_versions
    )
    (dist_root / DOWNLOAD_SPEC.out_rel).write_text(dl_page_html, encoding="utf-8")
    search_index.extend(extract_search_entries(DOWNLOAD_SPEC, dl_html, dl_headings))

    (dist_root / "search-index.json").write_text(
        json.dumps(search_index, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    # Build English documentation pages (/en/) + /en/search-index.json + /en/llms.txt
    (dist_root / "en" / "docs").mkdir(parents=True, exist_ok=True)
    user_agents_md_en = REPO_ROOT / "docs" / "en" / "AGENTS-users.md"
    if user_agents_md_en.is_file():
        shutil.copy2(user_agents_md_en, dist_root / "en" / "llms.txt")
    elif user_agents_md.is_file():
        shutil.copy2(user_agents_md, dist_root / "en" / "llms.txt")
    search_index_en: List[Dict[str, object]] = []
    available_docs_en: List[DocSpec] = [
        d
        for d in DOC_SPECS_EN
        if d.src_path.is_file() or (d.slug in _KO_SPEC_BY_SLUG and _KO_SPEC_BY_SLUG[d.slug].src_path.is_file())
    ]
    for idx, doc in enumerate(available_docs_en):
        is_fallback = not doc.src_path.is_file()
        src_file = _KO_SPEC_BY_SLUG[doc.slug].src_path if is_fallback else doc.src_path
        md_text = src_file.read_text(encoding="utf-8-sig")
        article_html, headings = convert_markdown(md_text, doc)
        if is_fallback:
            article_html = (
                '<div class="lang-fallback-note" role="note">'
                '<strong>Note:</strong> The English translation for this guide is coming soon. '
                'Showing the Korean original below in the meantime.'
                '</div>\n'
                + article_html
            )
        prev_doc = available_docs_en[idx - 1] if idx > 0 else None
        next_doc = available_docs_en[idx + 1] if idx + 1 < len(available_docs_en) else None

        page_html = render_doc_page(
            doc, article_html, headings, prev_doc, next_doc, available_docs_en, asset_versions=doc_asset_versions
        )
        out_path = dist_root / doc.out_rel
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(page_html, encoding="utf-8")
        search_index_en.extend(extract_search_entries(doc, article_html, headings))

    dl_html_en, dl_headings_en = render_download_content("en")
    dl_page_html_en = render_doc_page(
        DOWNLOAD_SPEC_EN, dl_html_en, dl_headings_en, None, None, available_docs_en, asset_versions=doc_asset_versions
    )
    (dist_root / DOWNLOAD_SPEC_EN.out_rel).write_text(dl_page_html_en, encoding="utf-8")
    search_index_en.extend(extract_search_entries(DOWNLOAD_SPEC_EN, dl_html_en, dl_headings_en))

    (dist_root / "en" / "search-index.json").write_text(
        json.dumps(search_index_en, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    (dist_root / "sitemap.xml").write_text(
        build_sitemap_xml([*available_docs, DOWNLOAD_SPEC, *available_docs_en, DOWNLOAD_SPEC_EN]),
        encoding="utf-8",
    )
    (dist_root / "robots.txt").write_text(
        build_robots_txt(),
        encoding="utf-8",
    )

    if not quiet:
        print(
            f"[build] Lustyx 통합 정적 사이트 빌드 완료 -> {dist_root} "
            f"(문서 {len(available_docs)}페이지, 검색 항목 {len(search_index)}개)"
        )
    return dist_root
