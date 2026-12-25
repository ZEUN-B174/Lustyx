"""Search index extraction, sitemap.xml, and robots.txt builders."""

from __future__ import annotations

import html
import re
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from .config import SITE_BASE_URL, SRC_ROOT, DocSpec, _KO_SPEC_BY_SLUG


class _SearchSectionExtractor(HTMLParser):
    """Extracts heading-scoped plain-text sections from rendered article HTML."""

    _BLOCK_TAGS = frozenset(
        {"p", "li", "tr", "td", "th", "pre", "blockquote", "div", "br", "hr", "ul", "ol", "table"}
    )
    _HEADING_TAGS = frozenset({"h1", "h2", "h3", "h4"})

    def __init__(self, doc: DocSpec, headings: List[Dict[str, object]]) -> None:
        super().__init__(convert_charrefs=True)
        self.doc = doc
        self.entries: List[Dict[str, object]] = []
        self._root_entry: Dict[str, object] = {
            "title": doc.nav_title,
            "pageTitle": doc.page_title,
            "sectionPath": doc.page_title,
            "url": doc.out_rel[3:] if (doc.lang == "en" and doc.out_rel.startswith("en/")) else doc.out_rel,
            "level": 1,
            "keywords": " ".join(str(h["title"]) for h in headings[:8]),
            "content": "",
        }
        self._current_entry: Dict[str, object] = self._root_entry
        self._current_buf: List[str] = []
        self._heading_tag: str = ""
        self._heading_level: Optional[int] = None
        self._heading_id: str = ""
        self._heading_buf: List[str] = []
        self._current_h2: str = ""
        self._current_h3: str = ""
        self._blockquote_depth: int = 0
        self._skip_depth: int = 0
        self.entries.append(self._root_entry)

    def _flush_content(self) -> None:
        text = re.sub(r"\s+", " ", "".join(self._current_buf)).strip()
        if text:
            existing = str(self._current_entry.get("content") or "")
            self._current_entry["content"] = f"{existing} {text}".strip() if existing else text
        self._current_buf.clear()

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        attr_map = dict(attrs)
        classes = set((attr_map.get("class") or "").split())

        if self._skip_depth > 0:
            self._skip_depth += 1
            return
        if "code-header" in classes or "heading-anchor" in classes:
            self._skip_depth = 1
            return
        if "doc-censor" in classes:
            label = attr_map.get("data-censor-label") or attr_map.get("title") or ("Spoiler" if self.doc.lang == "en" else "스포일러")
            self._current_buf.append(f" [{label}] ")
            self._skip_depth = 1
            return

        if tag == "blockquote":
            self._blockquote_depth += 1

        if tag in self._HEADING_TAGS and self._blockquote_depth == 0:
            self._flush_content()
            self._heading_tag = tag
            self._heading_level = 1 if (tag == "h2" and "doc-lead-heading" in classes) else int(tag[1])
            self._heading_id = attr_map.get("id") or ""
            self._heading_buf.clear()
            return

        if tag in self._BLOCK_TAGS:
            self._current_buf.append(" ")

    def handle_endtag(self, tag: str) -> None:
        if self._skip_depth > 0:
            self._skip_depth -= 1
            return

        if tag == "blockquote" and self._blockquote_depth > 0:
            self._blockquote_depth -= 1

        if self._heading_level is not None and tag == self._heading_tag:
            title = re.sub(r"\s+", " ", "".join(self._heading_buf)).strip()
            level = self._heading_level
            slug = self._heading_id
            self._heading_tag = ""
            self._heading_level = None
            self._heading_id = ""
            self._heading_buf.clear()

            if level == 1:
                # Intro text after h1 stays attached to the page-level root entry.
                self._current_entry = self._root_entry
            elif title and slug:
                if level == 2:
                    self._current_h2 = title
                    self._current_h3 = ""
                    section_path = self.doc.nav_title
                elif level == 3:
                    self._current_h3 = title
                    section_path = (
                        f"{self.doc.nav_title} › {self._current_h2}"
                        if self._current_h2
                        else self.doc.nav_title
                    )
                else:
                    parts = [self.doc.nav_title]
                    if self._current_h2:
                        parts.append(self._current_h2)
                    if self._current_h3:
                        parts.append(self._current_h3)
                    section_path = " › ".join(parts)

                entry: Dict[str, object] = {
                    "title": title,
                    "pageTitle": self.doc.nav_title,
                    "sectionPath": section_path,
                    "url": f"{self.doc.out_rel[3:] if (self.doc.lang == 'en' and self.doc.out_rel.startswith('en/')) else self.doc.out_rel}#{slug}",
                    "level": level,
                    "keywords": "",
                    "content": "",
                }
                self.entries.append(entry)
                self._current_entry = entry
            return

        if tag in self._BLOCK_TAGS:
            self._current_buf.append(" ")

    def handle_data(self, data: str) -> None:
        if self._skip_depth > 0:
            return
        if self._heading_level is not None:
            self._heading_buf.append(data)
        else:
            self._current_buf.append(data)

    def finish(self) -> List[Dict[str, object]]:
        self._flush_content()
        return self.entries


def extract_search_entries(
    doc: DocSpec, article_html: str, headings: List[Dict[str, object]]
) -> List[Dict[str, object]]:
    parser = _SearchSectionExtractor(doc, headings)
    parser.feed(article_html)
    parser.close()
    return parser.finish()


def _format_lastmod(path: Path) -> str:
    mtime = path.stat().st_mtime
    return datetime.fromtimestamp(mtime, tz=timezone.utc).strftime("%Y-%m-%d")


def build_sitemap_xml(docs: List[DocSpec]) -> str:
    entries: List[Tuple[str, str]] = []
    for doc in docs:
        if doc.is_home:
            loc = f"{SITE_BASE_URL}/en/" if doc.lang == "en" else f"{SITE_BASE_URL}/"
        else:
            loc = f"{SITE_BASE_URL}/{doc.out_rel}"
        src_for_mtime = doc.src_path
        if not src_for_mtime.is_file() and doc.lang == "en" and doc.slug in _KO_SPEC_BY_SLUG:
            src_for_mtime = _KO_SPEC_BY_SLUG[doc.slug].src_path
        entries.append((loc, _format_lastmod(src_for_mtime)))

    playground_index = SRC_ROOT / "playground" / "index.html"
    if playground_index.is_file():
        entries.append((f"{SITE_BASE_URL}/playground/", _format_lastmod(playground_index)))

    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    for loc, lastmod in entries:
        lines.append("  <url>")
        lines.append(f"    <loc>{html.escape(loc, quote=False)}</loc>")
        lines.append(f"    <lastmod>{lastmod}</lastmod>")
        lines.append("  </url>")
    lines.append("</urlset>")
    return "\n".join(lines) + "\n"


def build_robots_txt() -> str:
    return f"User-agent: *\nAllow: /\n\nSitemap: {SITE_BASE_URL}/sitemap.xml\n"

