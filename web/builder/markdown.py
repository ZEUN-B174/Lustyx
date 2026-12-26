"""GFM-subset Markdown renderer with inline math, tables, and censor-bar spoilers."""

from __future__ import annotations

import html
import re
import unicodedata
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from .config import (
    GITHUB_REPO_URL,
    DocSpec,
    _site_prefixes,
)
from .highlighter import highlight_lustyx


def github_slugify(text: str, used: Dict[str, int]) -> str:
    # Strip markdown formatting before slugging
    plain = re.sub(r"`([^`]*)`", r"\1", text)
    plain = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", plain)
    plain = re.sub(r"[*_~]", "", plain).strip().lower()
    chars: List[str] = []
    for ch in plain:
        if ch == " ":
            chars.append("-")
        elif ch in ("-", "_"):
            chars.append(ch)
        else:
            cat = unicodedata.category(ch)
            if cat.startswith(("L", "N")):
                chars.append(ch)
    base = "".join(chars) or "section"
    count = used.get(base, 0)
    used[base] = count + 1
    return base if count == 0 else f"{base}-{count}"


def strip_md_inline(text: str) -> str:
    s = re.sub(r"`([^`]*)`", r"\1", text)
    s = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", s)
    s = re.sub(r"[*_~]", "", s)
    return s.strip()


def rewrite_href(href: str, doc: DocSpec) -> str:
    href = href.strip()
    scheme_probe = re.sub(r"[\s\x00-\x1f]+", "", href).lower()
    if scheme_probe.startswith(("javascript:", "vbscript:", "data:")):
        return "#"
    if href.startswith(("http://", "https://", "mailto:", "#")):
        return href

    root_prefix, lang_root = _site_prefixes(doc)
    path_part, sep, frag = href.partition("#")
    anchor = f"#{frag}" if sep else ""
    lang_qs = "&lang=en" if doc.lang == "en" else ""

    # Example .lx files -> open directly in Web Playground
    example_map = {
        "hello.lx": "hello",
        "hello_world.lx": "hello_world",
        "velvet_trial.lx": "velvet_trial",
        "demo.lx": "demo",
    }
    clean_name = Path(path_part).name
    if clean_name in example_map and path_part.endswith(".lx"):
        return f"{root_prefix}playground/index.html?example={example_map[clean_name]}{lang_qs}"

    if path_part.startswith(("assets/", "../assets/", "../../assets/")):
        return f"{root_prefix}assets/{Path(path_part).name}{anchor}"
    if path_part in ("logo.png", "../logo.png", "../../logo.png"):
        return f"{root_prefix}assets/erxe-alili-profile.png{anchor}"
    if path_part in ("README.en.md", "../README.en.md", "../../README.en.md"):
        return f"{root_prefix}en/index.html{anchor}"
    if path_part in ("../README.md", "../../README.md", "README.md"):
        if doc.slug == "vscode-extension" and path_part == "README.md":
            return f"{root_prefix}docs/vscode-extension.html{anchor}"
        if doc.lang == "en" and doc.is_home and path_part == "README.md":
            return f"{root_prefix}index.html{anchor}"
        return f"{lang_root}index.html{anchor}"
    if path_part in ("lustyx-vscode/README.md", "lustyx-vscode/README.en.md"):
        return f"{lang_root}docs/vscode-extension.html{anchor}"
    if path_part in ("lustyx-vscode/", "lustyx-vscode"):
        return f"{GITHUB_REPO_URL}/tree/main/lustyx-vscode"
    if path_part in ("docs/AGENTS-users.md", "docs/en/AGENTS-users.md", "AGENTS-users.md", "../docs/AGENTS-users.md"):
        return f"{lang_root}docs/AGENTS-users.html{anchor}"
    if path_part in ("AGENTS.md", "../AGENTS.md", "../../AGENTS.md"):
        return f"{GITHUB_REPO_URL}/blob/main/AGENTS.md{anchor}"
    if path_part in ("THIRD_PARTY_NOTICES.md", "../THIRD_PARTY_NOTICES.md", "../../THIRD_PARTY_NOTICES.md"):
        return f"{GITHUB_REPO_URL}/blob/main/THIRD_PARTY_NOTICES.md{anchor}"
    if path_part in ("LICENSE", "../LICENSE", "../../LICENSE"):
        if doc.slug == "vscode-extension" and path_part == "LICENSE":
            return f"{GITHUB_REPO_URL}/blob/main/lustyx-vscode/LICENSE{anchor}"
        return f"{GITHUB_REPO_URL}/blob/main/LICENSE{anchor}"
    if path_part.startswith(("docs/en/", "docs/")) and path_part.endswith(".md"):
        stem = Path(path_part).stem
        return f"{lang_root}docs/{stem}.html{anchor}"
    if path_part.endswith(".md") and "/" not in path_part:
        stem = Path(path_part).stem
        return f"{lang_root}docs/{stem}.html{anchor}"
    if path_part.startswith("../"):
        rel = path_part.lstrip("./")
        if rel.endswith(".md") and rel.startswith("docs/"):
            return f"{lang_root}docs/{Path(rel).stem}.html{anchor}"
        return f"{GITHUB_REPO_URL}/blob/main/{rel}{anchor}"

    return href


_MATH_SYMBOLS: Dict[str, str] = {
    "pi": "π",
    "cup": "∪",
    "cap": "∩",
    "setminus": "∖",
    "triangle": "△",
    "subseteq": "⊆",
    "supseteq": "⊇",
    "times": "×",
    "cdot": "·",
    "le": "≤",
    "ge": "≥",
    "ne": "≠",
    "infty": "∞",
    "pm": "±",
    "sin": "sin",
    "cos": "cos",
    "tan": "tan",
    "log": "log",
}


def _read_braced_arg(expr: str, pos: int) -> Optional[Tuple[str, int]]:
    while pos < len(expr) and expr[pos].isspace():
        pos += 1
    if pos >= len(expr) or expr[pos] != "{":
        return None
    depth = 1
    i = pos + 1
    while i < len(expr) and depth > 0:
        if expr[i] == "{":
            depth += 1
        elif expr[i] == "}":
            depth -= 1
        i += 1
    if depth != 0:
        return None
    return expr[pos + 1 : i - 1], i


def _render_math_fragment(expr: str) -> str:
    out: List[str] = []
    i = 0
    n = len(expr)
    while i < n:
        ch = expr[i]
        if ch == "\\":
            m = re.match(r"\\([A-Za-z]+)", expr[i:])
            if m:
                cmd = m.group(1)
                after = i + len(m.group(0))
                if cmd == "frac":
                    num_res = _read_braced_arg(expr, after)
                    if num_res is not None:
                        den_res = _read_braced_arg(expr, num_res[1])
                        if den_res is not None:
                            num_html = _render_math_fragment(num_res[0].strip())
                            den_html = _render_math_fragment(den_res[0].strip())
                            num_plain = re.sub(r"<[^>]+>", "", num_html)
                            den_plain = re.sub(r"<[^>]+>", "", den_html)
                            num_part = f"({num_html})" if any(c.isspace() or c in "+-*/" for c in num_plain) else num_html
                            den_part = f"({den_html})" if any(c.isspace() or c in "+-*/" for c in den_plain) else den_html
                            out.append(f"{num_part} / {den_part}")
                            i = den_res[1]
                            continue
                if cmd == "sqrt":
                    arg_res = _read_braced_arg(expr, after)
                    if arg_res is not None:
                        inner_raw = arg_res[0].strip()
                        inner_html = _render_math_fragment(inner_raw)
                        inner_plain = re.sub(r"<[^>]+>", "", inner_html)
                        if len(inner_plain) > 1 and not re.fullmatch(r"[A-Za-z0-9]+", inner_plain):
                            out.append(f"√({inner_html})")
                        else:
                            out.append(f"√{inner_html}")
                        i = arg_res[1]
                        continue
                if cmd in _MATH_SYMBOLS:
                    out.append(html.escape(_MATH_SYMBOLS[cmd]))
                    i = after
                    continue
            i += 1
            if i < n:
                out.append(html.escape(expr[i]))
                i += 1
            continue
        if ch in ("^", "_"):
            tag = "sup" if ch == "^" else "sub"
            arg_res = _read_braced_arg(expr, i + 1)
            if arg_res is not None:
                out.append(f"<{tag}>{_render_math_fragment(arg_res[0].strip())}</{tag}>")
                i = arg_res[1]
                continue
            if i + 1 < n and expr[i + 1].isalnum():
                out.append(f"<{tag}>{html.escape(expr[i + 1])}</{tag}>")
                i += 2
                continue
        out.append(html.escape(ch))
        i += 1
    return "".join(out)


def render_inline_math(expr: str) -> str:
    return f'<span class="math">{_render_math_fragment(expr.strip())}</span>'


def render_inline(text: str, doc: DocSpec) -> str:
    placeholders: List[str] = []

    def stash(html_snippet: str) -> str:
        idx = len(placeholders)
        placeholders.append(html_snippet)
        return f"\x00PH{idx}\x00"

    def format_emphasis(raw: str) -> str:
        escaped = html.escape(raw)
        escaped = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", escaped)
        escaped = re.sub(r"~~([^~]+)~~", r"<del>\1</del>", escaped)
        escaped = re.sub(r"(?<!\*)\*([^*\n]+)\*(?!\*)", r"<em>\1</em>", escaped)
        return escaped

    def plain_attr_text(raw: str) -> str:
        resolved = raw
        for idx in range(len(placeholders) - 1, -1, -1):
            resolved = resolved.replace(f"\x00PH{idx}\x00", placeholders[idx])
        resolved = re.sub(r"<[^>]+>", "", resolved)
        return html.unescape(resolved)

    # 1. Inline code spans (double-backtick first so nested ` works, then single-backtick)
    def repl_code(m: re.Match[str]) -> str:
        return stash(f"<code>{html.escape(m.group(1))}</code>")

    s = re.sub(r"`` ?(.+?) ?``", repl_code, text)
    s = re.sub(r"`([^`]+)`", repl_code, s)

    # 1b. Markdown images ![alt](url) (before links so ! is not left dangling)
    def repl_image(m: re.Match[str]) -> str:
        alt = html.escape(plain_attr_text(m.group(1)), quote=True)
        url = rewrite_href(m.group(2), doc)
        return stash(f'<img class="doc-img" src="{html.escape(url, quote=True)}" alt="{alt}" loading="lazy" />')

    s = re.sub(r"!\[([^\]]*)\]\(((?:[^()\s]+|\([^()\s]*\))+)\)", repl_image, s)

    # 2. Markdown links [label](url)
    def repl_link(m: re.Match[str]) -> str:
        label = format_emphasis(m.group(1))
        url = rewrite_href(m.group(2), doc)
        extra = ' target="_blank" rel="noopener"' if url.startswith(("http://", "https://")) else ""
        return stash(f'<a href="{html.escape(url, quote=True)}"{extra}>{label}</a>')

    s = re.sub(r"\[([^\]]+)\]\(((?:[^()\s]+|\([^()\s]*\))+)\)", repl_link, s)

    # 2b. Inline LaTeX math $...$
    s = re.sub(
        r"(?<!\\)\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\w)",
        lambda m: stash(render_inline_math(m.group(1))),
        s,
    )

    # 2c. Safe inline <details><summary>...</summary>...</details> rendered as clickable censor bar
    def repl_details(m: re.Match[str]) -> str:
        default_label = "Spoiler" if doc.lang == "en" else "스포일러"
        summary_raw = plain_attr_text(m.group(1)).strip() or default_label
        summary_attr = html.escape(summary_raw, quote=True)
        aria_collapsed = html.escape(
            f"{summary_raw} (click to reveal)" if doc.lang == "en" else f"{summary_raw} (클릭하여 내용 보기)",
            quote=True,
        )
        body = format_emphasis(m.group(2).strip())
        return stash(
            f'<span class="doc-censor" role="button" tabindex="0" aria-expanded="false" '
            f'aria-label="{aria_collapsed}" data-censor-label="{summary_attr}" '
            f'title="{summary_attr}"><span class="doc-censor-text" aria-hidden="true">{body}</span></span>'
        )

    s = re.sub(
        r"<details>\s*<summary>(.*?)</summary>(.*?)</details>",
        repl_details,
        s,
        flags=re.S | re.I,
    )

    # 3. Escape remaining raw HTML and apply bold / italic / strikethrough
    s = format_emphasis(s)

    # 4. Restore placeholders in reverse order so nested code spans inside links unpack cleanly
    for idx in range(len(placeholders) - 1, -1, -1):
        s = s.replace(f"\x00PH{idx}\x00", placeholders[idx])
    return s


def split_table_row(line: str) -> List[str]:
    stripped = line.strip()
    if stripped.startswith("|"):
        stripped = stripped[1:]
    if stripped.endswith("|") and not stripped.endswith(r"\|"):
        stripped = stripped[:-1]
    cells: List[str] = []
    buf: List[str] = []
    in_code = False
    i = 0
    while i < len(stripped):
        ch = stripped[i]
        if ch == "\\" and i + 1 < len(stripped) and stripped[i + 1] == "|":
            buf.append("|")
            i += 2
            continue
        if ch == "`":
            in_code = not in_code
            buf.append(ch)
            i += 1
            continue
        if ch == "|" and not in_code:
            cells.append("".join(buf).strip())
            buf.clear()
            i += 1
            continue
        buf.append(ch)
        i += 1
    cells.append("".join(buf).strip())
    return cells


def is_table_separator(line: str) -> bool:
    s = line.strip()
    if "|" not in s:
        return False
    cells = [c.strip() for c in split_table_row(s)]
    return bool(cells) and all(bool(re.match(r"^:?-{3,}:?$", c)) for c in cells)


def convert_markdown(md_text: str, doc: DocSpec) -> Tuple[str, List[Dict[str, object]]]:
    lines = md_text.replace("\r\n", "\n").split("\n")

    # Drop trailing manual markdown nav footer line on docs/*.md (replaced by Velvet pager cards)
    if not doc.is_home:
        while lines and not lines[-1].strip():
            lines.pop()
        if lines and ("../README.md" in lines[-1] or "README.en.md" in lines[-1]) and "|" in lines[-1]:
            lines.pop()
            while lines and lines[-1].strip() in ("", "---"):
                lines.pop()

    out: List[str] = []
    headings: List[Dict[str, object]] = []
    used_slugs: Dict[str, int] = {}
    i = 0
    n = len(lines)

    while i < n:
        line = lines[i]
        stripped = line.strip()

        if not stripped:
            i += 1
            continue

        # Fenced code block
        fence_m = re.match(r"^(`{3,})(.*)$", stripped)
        if fence_m:
            fence = fence_m.group(1)
            lang = fence_m.group(2).strip().lower()
            i += 1
            code_lines: List[str] = []
            while i < n and not lines[i].strip().startswith(fence):
                code_lines.append(lines[i])
                i += 1
            if i < n:
                i += 1
            code_body = "\n".join(code_lines)
            is_lust = lang in ("lustyx", "lx", "lust")
            rendered_code = highlight_lustyx(code_body) if is_lust else html.escape(code_body)
            lang_label = "lustyx (.lx)" if is_lust else (lang or "text")
            is_en_doc = doc.lang == "en"
            run_aria = "Run code in Web Playground" if is_en_doc else "웹 플레이그라운드에서 코드 실행"
            run_label = "Run" if is_en_doc else "실행"
            copy_aria = "Copy code" if is_en_doc else "코드 복사"
            copy_label = "Copy" if is_en_doc else "복사"
            run_btn_html = (
                f'<button class="code-btn code-btn-run" type="button" data-action="run-code" aria-label="{run_aria}">'
                '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><polygon points="4 3 20 12 4 21 4 3"/></svg>'
                f'{run_label}</button>'
                if is_lust
                else ""
            )
            out.append(
                f'<div class="code-block{" is-lustyx" if is_lust else ""}">'
                f'<div class="code-header">'
                f'<span class="code-lang">{html.escape(lang_label)}</span>'
                f'<div class="code-actions">{run_btn_html}'
                f'<button class="code-btn" type="button" data-action="copy-code" aria-label="{copy_aria}">{copy_label}</button>'
                f'</div></div>'
                f'<pre tabindex="0"><code>{rendered_code}</code></pre>'
                f'</div>'
            )
            continue

        # Horizontal rule
        if re.match(r"^(?:---|___|\*\*\*)$", stripped):
            out.append("<hr />")
            i += 1
            continue

        # Heading
        h_m = re.match(r"^(#{1,6})\s+(.+?)\s*$", line)
        if h_m:
            level = len(h_m.group(1))
            raw_title = h_m.group(2)
            slug = github_slugify(raw_title, used_slugs)
            plain_title = strip_md_inline(raw_title)
            headings.append({"level": level, "id": slug, "title": plain_title})
            sec_aria = "Section link" if doc.lang == "en" else "섹션 링크"
            anchor_link = (
                f'<a class="heading-anchor" href="#{html.escape(slug, quote=True)}" aria-label="{sec_aria}">#</a>'
                if level >= 2
                else ""
            )
            if doc.is_home and level == 1:
                out.append(
                    f'<h2 id="{html.escape(slug, quote=True)}" class="doc-lead-heading">'
                    f'{render_inline(raw_title, doc)}</h2>'
                )
            else:
                out.append(
                    f'<h{level} id="{html.escape(slug, quote=True)}">'
                    f'{render_inline(raw_title, doc)}{anchor_link}</h{level}>'
                )
            i += 1
            continue

        # Blockquote
        if stripped.startswith(">"):
            bq_lines: List[str] = []
            while i < n and lines[i].strip().startswith(">"):
                bq_lines.append(re.sub(r"^\s*>\s?", "", lines[i]))
                i += 1
            inner_html, _ = convert_markdown("\n".join(bq_lines), doc)
            out.append(f"<blockquote>{inner_html}</blockquote>")
            continue

        # GFM Table
        if "|" in line and i + 1 < n and is_table_separator(lines[i + 1]):
            headers = split_table_row(line)
            i += 2
            rows: List[List[str]] = []
            while i < n and lines[i].strip() and "|" in lines[i]:
                rows.append(split_table_row(lines[i]))
                i += 1
            thead = "".join(f"<th>{render_inline(h, doc)}</th>" for h in headers)
            tbody_rows: List[str] = []
            for r in rows:
                padded = r + [""] * max(0, len(headers) - len(r))
                tds = "".join(f"<td>{render_inline(c, doc)}</td>" for c in padded[: len(headers)])
                tbody_rows.append(f"<tr>{tds}</tr>")
            tbl_aria = "Table" if doc.lang == "en" else "표"
            out.append(
                f'<div class="table-wrap" tabindex="0" role="region" aria-label="{tbl_aria}"><table><thead><tr>{thead}</tr></thead>'
                f'<tbody>{"".join(tbody_rows)}</tbody></table></div>'
            )
            continue

        # Lists (unordered / ordered, with nested indentation)
        list_m = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", line)
        if list_m:
            list_html, i = parse_list_block(lines, i, doc)
            out.append(list_html)
            continue

        # Paragraph
        para_lines: List[str] = []
        while i < n:
            cur = lines[i]
            cur_s = cur.strip()
            if (
                not cur_s
                or cur_s.startswith(("```", ">"))
                or bool(re.match(r"^#{1,6}\s+.+$", cur))
                or re.match(r"^(?:---|___|\*\*\*)$", cur_s)
                or re.match(r"^(\s*)([-*]|\d+\.)\s+", cur)
                or ("|" in cur and i + 1 < n and is_table_separator(lines[i + 1]))
            ):
                break
            para_lines.append(cur_s)
            i += 1
        if not para_lines:
            para_lines.append(stripped)
            i += 1
        out.append(f"<p>{render_inline(' '.join(para_lines), doc)}</p>")

    return "\n".join(out), headings


def parse_list_block(lines: List[str], start: int, doc: DocSpec) -> Tuple[str, int]:
    first_m = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", lines[start])
    assert first_m is not None
    base_indent = len(first_m.group(1).expandtabs(4))
    is_ordered = first_m.group(2).endswith(".")
    tag = "ol" if is_ordered else "ul"
    items: List[str] = []
    i = start
    n = len(lines)

    while i < n:
        line = lines[i]
        if not line.strip():
            # Allow blank lines inside list if next non-empty line continues same/nested list
            j = i + 1
            while j < n and not lines[j].strip():
                j += 1
            if j < n:
                nxt_m = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", lines[j])
                if nxt_m and len(nxt_m.group(1).expandtabs(4)) >= base_indent:
                    i = j
                    continue
            break

        m = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", line)
        if not m:
            break
        indent = len(m.group(1).expandtabs(4))
        cur_ordered = m.group(2).endswith(".")
        if indent < base_indent or (indent == base_indent and cur_ordered != is_ordered):
            break
        if indent > base_indent:
            nested_html, i = parse_list_block(lines, i, doc)
            if items:
                items[-1] = items[-1] + "\n" + nested_html
            continue

        item_text = render_inline(m.group(3), doc)
        i += 1

        # Collect nested child lists or indented continuation lines
        while i < n:
            nxt = lines[i]
            if not nxt.strip():
                break
            sub_m = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", nxt)
            if sub_m:
                sub_indent = len(sub_m.group(1).expandtabs(4))
                if sub_indent > base_indent:
                    nested_html, i = parse_list_block(lines, i, doc)
                    item_text += "\n" + nested_html
                    continue
                break
            lead = len(nxt.expandtabs(4)) - len(nxt.expandtabs(4).lstrip(" "))
            if lead > base_indent:
                item_text += "<br />" + render_inline(nxt.strip(), doc)
                i += 1
                continue
            break

        items.append(item_text)

    body = "".join(f"<li>{item}</li>" for item in items)
    return f"<{tag}>{body}</{tag}>", i

