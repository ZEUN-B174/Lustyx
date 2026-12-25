"""HTML page templates, download pages, and JSON-LD structured data."""

from __future__ import annotations

import html
import json
from typing import Dict, List, Optional, Tuple

from .config import (
    DOC_SPECS,
    DOC_SPECS_EN,
    GITHUB_REPO_URL,
    ICONS,
    LUSTYX_SHORT_VERSION,
    LUSTYX_VERSION,
    SITE_BASE_URL,
    SITE_NAME,
    DocSpec,
    _site_prefixes,
)


def render_json_ld(doc: DocSpec, canonical_url: str) -> str:
    is_en = doc.lang == "en"
    lang_tag = "en-US" if is_en else "ko-KR"
    home_url = f"{SITE_BASE_URL}/en/" if is_en else f"{SITE_BASE_URL}/"
    website_id = f"{SITE_BASE_URL}/#website"
    website_node: Dict[str, object] = {
        "@type": "WebSite",
        "@id": website_id,
        "name": SITE_NAME,
        "alternateName": ["Lustyx (.lx)", "Lustyx Official Docs" if is_en else "Lustyx 공식 문서"],
        "url": home_url,
        "inLanguage": lang_tag,
        "description": DOC_SPECS_EN[0].description if is_en else DOC_SPECS[0].description,
    }
    graph: List[Dict[str, object]] = [website_node]
    if doc.is_home:
        graph.append(
            {
                "@type": "SoftwareApplication",
                "name": SITE_NAME,
                "alternateName": "Lustyx (.lx)",
                "applicationCategory": "DeveloperApplication",
                "operatingSystem": "Windows, macOS, Linux, Web",
                "softwareVersion": LUSTYX_VERSION,
                "url": f"{SITE_BASE_URL}/",
                "downloadUrl": f"{GITHUB_REPO_URL}/releases/latest",
                "codeRepository": GITHUB_REPO_URL,
                "license": "https://opensource.org/licenses/MIT",
                "description": doc.description or doc.page_title,
            }
        )
    elif doc.is_download:
        graph.append(
            {
                "@type": "SoftwareApplication",
                "name": SITE_NAME,
                "alternateName": "Lustyx (.lx)",
                "applicationCategory": "DeveloperApplication",
                "operatingSystem": "Windows, macOS, Linux",
                "softwareVersion": LUSTYX_VERSION,
                "url": canonical_url,
                "downloadUrl": f"{GITHUB_REPO_URL}/releases/latest/download/lustyx-setup-windows-x64.exe",
                "codeRepository": GITHUB_REPO_URL,
                "license": "https://opensource.org/licenses/MIT",
                "description": doc.description or doc.page_title,
            }
        )
        graph.append(
            {
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {
                        "@type": "ListItem",
                        "position": 1,
                        "name": SITE_NAME,
                        "item": f"{SITE_BASE_URL}/",
                    },
                    {
                        "@type": "ListItem",
                        "position": 2,
                        "name": doc.nav_title,
                        "item": canonical_url,
                    },
                ],
            }
        )
    else:
        graph.append(
            {
                "@type": "TechArticle",
                "headline": doc.page_title,
                "description": doc.description or doc.page_title,
                "url": canonical_url,
                "inLanguage": lang_tag,
                "isPartOf": {"@id": website_id},
            }
        )
        graph.append(
            {
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {
                        "@type": "ListItem",
                        "position": 1,
                        "name": SITE_NAME,
                        "item": f"{SITE_BASE_URL}/",
                    },
                    {
                        "@type": "ListItem",
                        "position": 2,
                        "name": doc.nav_title,
                        "item": canonical_url,
                    },
                ],
            }
        )
    payload = {"@context": "https://schema.org", "@graph": graph}
    return json.dumps(payload, ensure_ascii=False).replace("</", "<\\/")


def render_download_content(lang: str = "ko") -> Tuple[str, List[Dict[str, object]]]:
    if lang == "en":
        return _render_download_content_en()
    dl_base = f"{GITHUB_REPO_URL}/releases/latest/download"
    svg_download = ICONS["download"]
    svg_copy = ICONS["copy"]
    svg_external = ICONS["external"]
    svg_arrow_right = ICONS["arrow_right"]

    ps_cmd = "irm https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.ps1 | iex"
    sh_cmd = "curl -fsSL https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.sh | sh"
    vsix_cmd = "code --install-extension lustyx-vscode.vsix"

    headings: List[Dict[str, object]] = [
        {"level": 1, "id": "download-title", "title": "Lustyx (.lx) 다운로드"},
        {"level": 2, "id": "dl-recommended-title", "title": "Windows 설치 마법사 (GUI)"},
        {"level": 2, "id": "binaries", "title": "단독 실행 파일 & 타 OS"},
        {"level": 2, "id": "quick-install", "title": "터미널 한 줄 설치"},
        {"level": 2, "id": "vscode-extension", "title": "VS Code 확장 (.vsix)"},
        {"level": 2, "id": "ai-agent-guide", "title": "AI 에이전트 가이드 (AGENTS.md · /llms.txt)"},
    ]

    article_html = f"""
<h1 id="download-title">Lustyx (.lx) 다운로드</h1>
<p>Python 설치 없이 바로 실행되는 네이티브 실행 파일, VS Code 확장, AI 에이전트용 규칙서(<code>AGENTS.md</code>)를 한곳에서 내려받을 수 있습니다.</p>

<section class="dl-hero-card" aria-labelledby="dl-recommended-title">
  <div class="dl-badge-row">
    <span class="dl-badge is-primary">Windows x64 권장</span>
    <span class="dl-badge">v{html.escape(LUSTYX_VERSION)}</span>
    <span class="dl-badge">관리자 권한 불필요</span>
  </div>
  <h2 id="dl-recommended-title" class="dl-hero-title">Windows 설치 마법사 (GUI)</h2>
  <p class="dl-hero-desc">
    사용자 범위로 설치되며 <code>PATH</code> 자동 등록, <code>.lx</code> 전용 아이콘(<code>lustyx-file.ico</code>) 및 더블클릭 실행 연결,
    시작 메뉴(REPL·문서), Windows 앱 제거를 모두 자동으로 설정합니다.
  </p>
  <div class="dl-actions">
    <a class="btn btn-primary" href="{dl_base}/lustyx-setup-windows-x64.exe">{svg_download}<span>lustyx-setup-windows-x64.exe 다운로드</span></a>
    <a class="btn btn-ghost" href="{dl_base}/lustyx-windows-x64.exe">무설치 단독 .exe</a>
    <a class="btn btn-ghost" href="{GITHUB_REPO_URL}/releases/latest" target="_blank" rel="noopener"><span>GitHub Releases 전체 보기</span>{svg_external}</a>
  </div>
  <p class="dl-note">
    코드 서명 인증서가 없는 오픈소스 바이너리이므로 Windows SmartScreen 경고가 뜰 수 있습니다.
    <em>추가 정보 → 실행</em>을 선택하거나 <a href="{dl_base}/SHA256SUMS.txt">SHA256SUMS.txt</a>로 무결성을 확인하세요.
  </p>
</section>

<h2 id="binaries">단독 실행 파일 &amp; 타 OS<a class="heading-anchor" href="#binaries" aria-label="섹션 링크">#</a></h2>
<p>최신 릴리스(<code>releases/latest</code>)에 올라온 플랫폼별 고정 파일명입니다. 무설치 단일 바이너리로 원하는 폴더에 두고 바로 실행할 수 있습니다.</p>
<div class="table-wrap" tabindex="0" role="region" aria-label="플랫폼별 실행 파일 목록">
  <table>
    <thead>
      <tr>
        <th>플랫폼</th>
        <th>아키텍처 / 형태</th>
        <th>파일 다운로드</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Windows (권장)</td>
        <td>x64 GUI 설치 마법사 (<code>PATH</code>·<code>.lx</code> 연결 포함)</td>
        <td><a href="{dl_base}/lustyx-setup-windows-x64.exe"><code>lustyx-setup-windows-x64.exe</code></a></td>
      </tr>
      <tr>
        <td>Windows</td>
        <td>x64 무설치 단독 실행 파일 (ARM64 에뮬레이션 호환)</td>
        <td><a href="{dl_base}/lustyx-windows-x64.exe"><code>lustyx-windows-x64.exe</code></a></td>
      </tr>
      <tr>
        <td>macOS</td>
        <td>Apple Silicon (ARM64)</td>
        <td><a href="{dl_base}/lustyx-macos-arm64"><code>lustyx-macos-arm64</code></a></td>
      </tr>
      <tr>
        <td>macOS</td>
        <td>Intel (x64)</td>
        <td><a href="{dl_base}/lustyx-macos-x64"><code>lustyx-macos-x64</code></a></td>
      </tr>
      <tr>
        <td>Linux</td>
        <td>x64 (<code>x86_64</code>)</td>
        <td><a href="{dl_base}/lustyx-linux-x64"><code>lustyx-linux-x64</code></a></td>
      </tr>
      <tr>
        <td>Linux</td>
        <td>ARM64 (<code>aarch64</code>)</td>
        <td><a href="{dl_base}/lustyx-linux-arm64"><code>lustyx-linux-arm64</code></a></td>
      </tr>
      <tr>
        <td>무결성 검증</td>
        <td>전체 릴리스 자산 SHA-256 체크섬</td>
        <td><a href="{dl_base}/SHA256SUMS.txt"><code>SHA256SUMS.txt</code></a></td>
      </tr>
    </tbody>
  </table>
</div>

<h2 id="quick-install">터미널 한 줄 설치<a class="heading-anchor" href="#quick-install" aria-label="섹션 링크">#</a></h2>
<p>전역 <code>lustyx</code> 명령을 스크립트로 빠르게 설치·업데이트하려면 OS에 맞는 명령을 실행하세요. macOS에서는 <code>com.apple.quarantine</code> 속성도 자동으로 정리합니다.</p>
<div class="code-block">
  <div class="code-header">
    <span class="code-lang">powershell (Windows)</span>
    <div class="code-actions"><button class="code-btn" type="button" data-action="copy-code" aria-label="코드 복사">복사</button></div>
  </div>
  <pre tabindex="0"><code>{html.escape(ps_cmd)}</code></pre>
</div>
<div class="code-block">
  <div class="code-header">
    <span class="code-lang">sh (macOS / Linux)</span>
    <div class="code-actions"><button class="code-btn" type="button" data-action="copy-code" aria-label="코드 복사">복사</button></div>
  </div>
  <pre tabindex="0"><code>{html.escape(sh_cmd)}</code></pre>
</div>

<h2 id="vscode-extension">VS Code 확장 (.vsix)<a class="heading-anchor" href="#vscode-extension" aria-label="섹션 링크">#</a></h2>
<div class="dl-card">
  <p>문법 강조, IntelliSense 자동 완성, 실시간 파서 진단, Quick Fix, Alili Dark 테마 및 <code>.lx</code> 파일 아이콘을 제공합니다.</p>
  <div class="dl-actions">
    <a class="btn btn-primary" href="{dl_base}/lustyx-vscode.vsix">{svg_download}<span>lustyx-vscode.vsix 다운로드</span></a>
    <a class="btn btn-ghost" href="./docs/vscode-extension.html"><span>상세 설치 가이드</span>{svg_arrow_right}</a>
  </div>
</div>
<div class="code-block">
  <div class="code-header">
    <span class="code-lang">bash (수동 설치)</span>
    <div class="code-actions"><button class="code-btn" type="button" data-action="copy-code" aria-label="코드 복사">복사</button></div>
  </div>
  <pre tabindex="0"><code>{html.escape(vsix_cmd)}</code></pre>
</div>

<h2 id="ai-agent-guide">AI 에이전트 가이드 (AGENTS.md · /llms.txt)<a class="heading-anchor" href="#ai-agent-guide" aria-label="섹션 링크">#</a></h2>
<div class="dl-card">
  <p>
    사용자 <code>.lx</code> 프로젝트 루트에 <code>AGENTS.md</code>로 저장하거나, AI 프롬프트에 <code>{SITE_BASE_URL}/llms.txt</code> 링크를 넘기면
    파이썬/JS 문법 혼동 없이 정확한 Lustyx 코드를 작성·검증할 수 있습니다.
  </p>
  <div class="dl-actions">
    <a class="btn btn-primary" href="./llms.txt" download="AGENTS.md">{svg_download}<span>AGENTS.md 다운로드</span></a>
    <button class="btn btn-ghost" type="button" data-action="copy-llms" data-llms-url="./llms.txt">{svg_copy}<span>마크다운 원문 복사</span></button>
    <a class="btn btn-ghost" href="./docs/AGENTS-users.html"><span>문서로 읽기</span>{svg_arrow_right}</a>
    <a class="btn btn-ghost" href="./llms.txt"><span>/llms.txt 원문</span>{svg_external}</a>
  </div>
</div>
"""
    return article_html, headings


def _render_download_content_en() -> Tuple[str, List[Dict[str, object]]]:
    dl_base = f"{GITHUB_REPO_URL}/releases/latest/download"
    svg_download = ICONS["download"]
    svg_copy = ICONS["copy"]
    svg_external = ICONS["external"]
    svg_arrow_right = ICONS["arrow_right"]

    ps_cmd = "irm https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.ps1 | iex"
    sh_cmd = "curl -fsSL https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.sh | sh"
    vsix_cmd = "code --install-extension lustyx-vscode.vsix"

    headings: List[Dict[str, object]] = [
        {"level": 1, "id": "download-title", "title": "Download Lustyx (.lx)"},
        {"level": 2, "id": "dl-recommended-title", "title": "Windows Installer (GUI)"},
        {"level": 2, "id": "binaries", "title": "Standalone Binaries & Other OS"},
        {"level": 2, "id": "quick-install", "title": "One-Line Terminal Install"},
        {"level": 2, "id": "vscode-extension", "title": "VS Code Extension (.vsix)"},
        {"level": 2, "id": "ai-agent-guide", "title": "AI Agent Guide (AGENTS.md · /llms.txt)"},
    ]

    article_html = f"""
<h1 id="download-title">Download Lustyx (.lx)</h1>
<p>Download standalone native executables (no Python required), the VS Code extension, and the AI agent ruleset (<code>AGENTS.md</code>) all in one place.</p>

<section class="dl-hero-card" aria-labelledby="dl-recommended-title">
  <div class="dl-badge-row">
    <span class="dl-badge is-primary">Windows x64 Recommended</span>
    <span class="dl-badge">v{html.escape(LUSTYX_VERSION)}</span>
    <span class="dl-badge">No Admin Required</span>
  </div>
  <h2 id="dl-recommended-title" class="dl-hero-title">Windows Installer (GUI)</h2>
  <p class="dl-hero-desc">
    Installs per-user and automatically configures <code>PATH</code>, the custom <code>.lx</code> icon (<code>lustyx-file.ico</code>), double-click execution,
    Start Menu shortcuts (REPL, docs), and standard Windows uninstall support.
  </p>
  <div class="dl-actions">
    <a class="btn btn-primary" href="{dl_base}/lustyx-setup-windows-x64.exe">{svg_download}<span>Download lustyx-setup-windows-x64.exe</span></a>
    <a class="btn btn-ghost" href="{dl_base}/lustyx-windows-x64.exe">Portable standalone .exe</a>
    <a class="btn btn-ghost" href="{GITHUB_REPO_URL}/releases/latest" target="_blank" rel="noopener"><span>All GitHub Releases</span>{svg_external}</a>
  </div>
  <p class="dl-note">
    Because this is an unsigned open-source binary, Windows SmartScreen may show a warning.
    Click <em>More info → Run anyway</em> or verify integrity via <a href="{dl_base}/SHA256SUMS.txt">SHA256SUMS.txt</a>.
  </p>
</section>

<h2 id="binaries">Standalone Binaries &amp; Other OS<a class="heading-anchor" href="#binaries" aria-label="Section link">#</a></h2>
<p>Fixed asset names published on the latest release (<code>releases/latest</code>). Drop the binary anywhere and run immediately with zero setup.</p>
<div class="table-wrap" tabindex="0" role="region" aria-label="Platform binary downloads">
  <table>
    <thead>
      <tr>
        <th>Platform</th>
        <th>Architecture / Format</th>
        <th>Download</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Windows (Recommended)</td>
        <td>x64 GUI Installer (includes <code>PATH</code> &amp; <code>.lx</code> file association)</td>
        <td><a href="{dl_base}/lustyx-setup-windows-x64.exe"><code>lustyx-setup-windows-x64.exe</code></a></td>
      </tr>
      <tr>
        <td>Windows</td>
        <td>x64 Portable Executable (ARM64 emulation compatible)</td>
        <td><a href="{dl_base}/lustyx-windows-x64.exe"><code>lustyx-windows-x64.exe</code></a></td>
      </tr>
      <tr>
        <td>macOS</td>
        <td>Apple Silicon (ARM64)</td>
        <td><a href="{dl_base}/lustyx-macos-arm64"><code>lustyx-macos-arm64</code></a></td>
      </tr>
      <tr>
        <td>macOS</td>
        <td>Intel (x64)</td>
        <td><a href="{dl_base}/lustyx-macos-x64"><code>lustyx-macos-x64</code></a></td>
      </tr>
      <tr>
        <td>Linux</td>
        <td>x64 (<code>x86_64</code>)</td>
        <td><a href="{dl_base}/lustyx-linux-x64"><code>lustyx-linux-x64</code></a></td>
      </tr>
      <tr>
        <td>Linux</td>
        <td>ARM64 (<code>aarch64</code>)</td>
        <td><a href="{dl_base}/lustyx-linux-arm64"><code>lustyx-linux-arm64</code></a></td>
      </tr>
      <tr>
        <td>Checksums</td>
        <td>SHA-256 checksums for all release assets</td>
        <td><a href="{dl_base}/SHA256SUMS.txt"><code>SHA256SUMS.txt</code></a></td>
      </tr>
    </tbody>
  </table>
</div>

<h2 id="quick-install">One-Line Terminal Install<a class="heading-anchor" href="#quick-install" aria-label="Section link">#</a></h2>
<p>Install or update the global <code>lustyx</code> command from your terminal. On macOS, <code>com.apple.quarantine</code> is cleared automatically.</p>
<div class="code-block">
  <div class="code-header">
    <span class="code-lang">powershell (Windows)</span>
    <div class="code-actions"><button class="code-btn" type="button" data-action="copy-code" aria-label="Copy code">Copy</button></div>
  </div>
  <pre tabindex="0"><code>{html.escape(ps_cmd)}</code></pre>
</div>
<div class="code-block">
  <div class="code-header">
    <span class="code-lang">sh (macOS / Linux)</span>
    <div class="code-actions"><button class="code-btn" type="button" data-action="copy-code" aria-label="Copy code">Copy</button></div>
  </div>
  <pre tabindex="0"><code>{html.escape(sh_cmd)}</code></pre>
</div>

<h2 id="vscode-extension">VS Code Extension (.vsix)<a class="heading-anchor" href="#vscode-extension" aria-label="Section link">#</a></h2>
<div class="dl-card">
  <p>Provides syntax highlighting, IntelliSense, real-time parser diagnostics &amp; Quick Fixes (ko/en), Alili Dark theme, and custom <code>.lx</code> file icons.</p>
  <div class="dl-actions">
    <a class="btn btn-primary" href="{dl_base}/lustyx-vscode.vsix">{svg_download}<span>Download lustyx-vscode.vsix</span></a>
    <a class="btn btn-ghost" href="./docs/vscode-extension.html"><span>Installation Guide</span>{svg_arrow_right}</a>
  </div>
</div>
<div class="code-block">
  <div class="code-header">
    <span class="code-lang">bash (manual install)</span>
    <div class="code-actions"><button class="code-btn" type="button" data-action="copy-code" aria-label="Copy code">Copy</button></div>
  </div>
  <pre tabindex="0"><code>{html.escape(vsix_cmd)}</code></pre>
</div>

<h2 id="ai-agent-guide">AI Agent Guide (AGENTS.md · /llms.txt)<a class="heading-anchor" href="#ai-agent-guide" aria-label="Section link">#</a></h2>
<div class="dl-card">
  <p>
    Save as <code>AGENTS.md</code> in your <code>.lx</code> project root or pass <code>{SITE_BASE_URL}/en/llms.txt</code> to an AI assistant
    so it writes valid Lustyx code without Python/JS syntax mix-ups.
  </p>
  <div class="dl-actions">
    <a class="btn btn-primary" href="./llms.txt" download="AGENTS.md">{svg_download}<span>Download AGENTS.md</span></a>
    <button class="btn btn-ghost" type="button" data-action="copy-llms" data-llms-url="./llms.txt">{svg_copy}<span>Copy Markdown</span></button>
    <a class="btn btn-ghost" href="./docs/AGENTS-users.html"><span>Read Guide</span>{svg_arrow_right}</a>
    <a class="btn btn-ghost" href="./llms.txt"><span>Raw /en/llms.txt</span>{svg_external}</a>
  </div>
</div>
"""
    return article_html, headings


def render_doc_page(
    doc: DocSpec,
    article_html: str,
    headings: List[Dict[str, object]],
    prev_doc: Optional[DocSpec],
    next_doc: Optional[DocSpec],
    all_specs: Optional[List[DocSpec]] = None,
    asset_versions: Optional[Dict[str, str]] = None,
) -> str:
    is_en = doc.lang == "en"
    specs = all_specs if all_specs is not None else (DOC_SPECS_EN if is_en else DOC_SPECS)
    root_prefix, lang_root = _site_prefixes(doc)
    v_css = f"?v={asset_versions['velvet.css']}" if asset_versions and "velvet.css" in asset_versions else ""
    v_js = f"?v={asset_versions['docs.js']}" if asset_versions and "docs.js" in asset_versions else ""
    pg_href = f"{root_prefix}playground/index.html?lang=en" if is_en else f"{root_prefix}playground/index.html"
    pg_ex = lambda name: f"{root_prefix}playground/index.html?example={name}&lang=en" if is_en else f"{root_prefix}playground/index.html?example={name}"

    if is_en:
        counterpart_rel = doc.out_rel[3:] if doc.out_rel.startswith("en/") else doc.out_rel
        lang_switch_href = f"{root_prefix}{counterpart_rel}"
        lang_switch_label = "English"
        lang_switch_aria = "English — 한국어로 전환"
        lang_switch_title = "Switch language (English / 한국어)"
        lang_switch_target = "ko"
    else:
        lang_switch_href = f"{root_prefix}en/{doc.out_rel}"
        lang_switch_label = "한국어"
        lang_switch_aria = "한국어 — Switch to English"
        lang_switch_title = "언어 전환 (한국어 / English)"
        lang_switch_target = "en"

    sidebar_items: List[str] = []
    for item in specs:
        href = f"{root_prefix}{item.out_rel}"
        is_active = item.slug == doc.slug
        active = " active" if is_active else ""
        aria_current = ' aria-current="page"' if is_active else ""
        sidebar_items.append(
            f'<li><a class="sidebar-link{active}" href="{href}"{aria_current}>'
            f'<span class="sidebar-num">{item.nav_num}</span>'
            f'<span>{html.escape(item.nav_title)}</span></a></li>'
        )

    toc_entries = [h for h in headings if h["level"] in (2, 3)]
    toc_html = ""
    if toc_entries:
        lis = "".join(
            f'<li><a class="toc-link level-{h["level"]}" href="#{html.escape(str(h["id"]), quote=True)}">'
            f'{html.escape(str(h["title"]))}</a></li>'
            for h in toc_entries
        )
        toc_title = "On this page" if is_en else "이 페이지 목차"
        toc_html = f'<div class="toc-title">{toc_title}</div><ul class="toc-list">{lis}</ul>'

    svg_play = ICONS["play"]
    svg_search = ICONS["search"]
    svg_menu = ICONS["menu"]
    svg_close = ICONS["close"]
    svg_file = ICONS["file"]
    svg_layers = ICONS["layers"]
    svg_external = ICONS["external"]
    svg_arrow_right = ICONS["arrow_right"]
    svg_download = ICONS["download"]
    svg_copy = ICONS["copy"]
    svg_globe = ICONS["globe"]
    svg_sun = ICONS["sun"]
    svg_moon = ICONS["moon"]

    hero_html = ""
    if doc.is_home:
        if is_en:
            hero_html = f"""
        <section class="hero-banner">
          <div class="hero-eyebrow">Alili Edition · Python Standard Library &amp; Browser WASM</div>
          <h1 class="hero-title">Lustyx (.lx)</h1>
          <p class="hero-desc">
            A zero-dependency pure-Python interpreter and browser-based Web IDE in one place.
            Click <strong>Run</strong> on any code block in the docs to execute it immediately in the Web Playground.
          </p>
          <div class="hero-actions">
            <a class="btn btn-primary" href="{pg_href}">{svg_play}<span>Open Web Playground</span></a>
            <a class="btn btn-ghost" href="./download.html">{svg_download}<span>Download (.exe)</span></a>
            <a class="btn btn-ghost" href="./docs/01-basics.html"><span>Start with Basics</span>{svg_arrow_right}</a>
          </div>
          <div class="hero-meta">
            <span>52 Keywords</span>
            <span class="hero-meta-sep">·</span>
            <span>26 Custom Exceptions</span>
            <span class="hero-meta-sep">·</span>
            <span>OOP · Concurrency · Modules</span>
            <span class="hero-meta-sep">·</span>
            <span>Serverless WASM</span>
          </div>
        </section>
        """
        else:
            hero_html = f"""
        <section class="hero-banner">
          <div class="hero-eyebrow">Alili Edition · Python 표준 라이브러리 &amp; 브라우저 WASM</div>
          <h1 class="hero-title">Lustyx (.lx)</h1>
          <p class="hero-desc">
            순수 Python 표준 라이브러리 기반 인터프리터와 브라우저 내장 웹 IDE를 한곳에서 만나보세요.
            문서의 모든 예제 코드 블록에서 <strong>실행</strong> 버튼을 누르면 즉시 웹 플레이그라운드에서 실행됩니다.
          </p>
          <div class="hero-actions">
            <a class="btn btn-primary" href="{pg_href}">{svg_play}<span>웹 플레이그라운드 열기</span></a>
            <a class="btn btn-ghost" href="./download.html">{svg_download}<span>다운로드 (.exe)</span></a>
            <a class="btn btn-ghost" href="./docs/01-basics.html"><span>기초 문법 시작하기</span>{svg_arrow_right}</a>
          </div>
          <div class="hero-meta">
            <span>52 키워드</span>
            <span class="hero-meta-sep">·</span>
            <span>26 커스텀 예외</span>
            <span class="hero-meta-sep">·</span>
            <span>OOP · 동시성 · 모듈</span>
            <span class="hero-meta-sep">·</span>
            <span>서버 0대 WASM</span>
          </div>
        </section>
        """

    agents_bar_html = ""
    if doc.slug == "AGENTS-users":
        llms_href = f"{lang_root}llms.txt"
        if is_en:
            agents_bar_html = f"""
        <section class="agents-action-bar" aria-label="Download and copy AI agent guide">
          <p class="agents-action-desc">
            This guide mirrors the raw AI agent ruleset at <code>/en/llms.txt</code>.
            Save it as <code>AGENTS.md</code> in your project root or pass the link to your AI assistant.
          </p>
          <div class="dl-actions">
            <a class="btn btn-primary" href="{llms_href}" download="AGENTS.md">{svg_download}<span>Download AGENTS.md</span></a>
            <button class="btn btn-ghost" type="button" data-action="copy-llms" data-llms-url="{llms_href}">{svg_copy}<span>Copy Markdown</span></button>
            <a class="btn btn-ghost" href="{llms_href}"><span>Raw /en/llms.txt</span>{svg_external}</a>
          </div>
        </section>
        """
        else:
            agents_bar_html = f"""
        <section class="agents-action-bar" aria-label="AI 에이전트 가이드 다운로드 및 복사">
          <p class="agents-action-desc">
            이 문서는 AI 에이전트용 원문(<code>/llms.txt</code>)과 동일합니다.
            프로젝트 루트에 <code>AGENTS.md</code>로 저장하거나 AI에게 링크를 넘겨 사용하세요.
          </p>
          <div class="dl-actions">
            <a class="btn btn-primary" href="{llms_href}" download="AGENTS.md">{svg_download}<span>AGENTS.md 다운로드</span></a>
            <button class="btn btn-ghost" type="button" data-action="copy-llms" data-llms-url="{llms_href}">{svg_copy}<span>마크다운 복사</span></button>
            <a class="btn btn-ghost" href="{llms_href}"><span>/llms.txt 원문</span>{svg_external}</a>
          </div>
        </section>
        """

    home_nav_cls = " active" if doc.is_home else ""
    home_nav_aria = ' aria-current="page"' if doc.is_home else ""
    dl_nav_cls = " active" if doc.is_download else ""
    dl_nav_aria = ' aria-current="page"' if doc.is_download else ""
    guide_active = not doc.is_home and not doc.is_download
    guide_nav_cls = " active" if guide_active else ""
    guide_nav_aria = ' aria-current="page"' if guide_active else ""

    dl_sidebar_cls = " active" if doc.is_download else ""
    dl_sidebar_aria = ' aria-current="page"' if doc.is_download else ""

    prev_label = "← Previous" if is_en else "← 이전 문서"
    next_label = "Next →" if is_en else "다음 문서 →"
    prev_card = (
        f'<a class="pager-card prev" href="{root_prefix}{prev_doc.out_rel}">'
        f'<span class="pager-label">{prev_label}</span>'
        f'<span class="pager-title">{html.escape(prev_doc.nav_title)}</span></a>'
        if prev_doc
        else "<div></div>"
    )
    if next_doc:
        next_card = (
            f'<a class="pager-card next" href="{root_prefix}{next_doc.out_rel}">'
            f'<span class="pager-label">{next_label}</span>'
            f'<span class="pager-title">{html.escape(next_doc.nav_title)}</span></a>'
        )
    else:
        next_card = (
            f'<a class="pager-card next" href="{pg_href}">'
            f'<span class="pager-label">{"Try it live →" if is_en else "직접 실행해 보기 →"}</span>'
            f'<span class="pager-title">{"Lustyx Web Playground" if is_en else "Lustyx 웹 플레이그라운드"}</span></a>'
        )

    canonical_url = (
        f"{SITE_BASE_URL}/en/"
        if (doc.is_home and is_en)
        else (f"{SITE_BASE_URL}/" if doc.is_home else f"{SITE_BASE_URL}/{doc.out_rel}")
    )
    og_image_url = f"{SITE_BASE_URL}/assets/og-docs.png"
    og_locale = "en_US" if is_en else "ko_KR"
    esc_title = html.escape(doc.page_title)
    esc_desc = html.escape(doc.description or doc.page_title, quote=True)
    esc_canon = html.escape(canonical_url, quote=True)
    esc_img = html.escape(og_image_url, quote=True)
    esc_alt = html.escape(
        f"{doc.page_title} preview image" if is_en else f"{doc.page_title} 미리보기 이미지",
        quote=True,
    )
    json_ld = render_json_ld(doc, canonical_url)

    skip_label = "Skip to content" if is_en else "본문으로 건너뛰기"
    menu_aria = "Open sidebar menu" if is_en else "사이드바 메뉴 열기"
    nav_aria = "Primary navigation" if is_en else "주요 메뉴"
    nav_home = "Home" if is_en else "홈"
    nav_guide = "Guide" if is_en else "가이드"
    nav_dl = "Download" if is_en else "다운로드"
    nav_pg = "Playground" if is_en else "플레이그라운드"
    search_label = "Search docs" if is_en else "문서 검색"
    pg_btn_aria = "Open Web Playground" if is_en else "웹 플레이그라운드 열기"
    sidebar_aria = "Documentation navigation" if is_en else "문서 목차"
    sidebar_guide_title = "Official Guide" if is_en else "공식 가이드"
    sidebar_run_title = "Download &amp; Run" if is_en else "다운로드 &amp; 실행"
    sidebar_dl_label = "Download (.exe · CLI)" if is_en else "다운로드 (.exe · CLI)"
    sidebar_ide_label = "Web Interpreter IDE" if is_en else "웹 인터프리터 IDE"
    sidebar_multi_label = "Multi-file invite demo" if is_en else "멀티파일 invite 데모"
    sidebar_gh_label = "GitHub Repository" if is_en else "GitHub 저장소"
    pager_aria = "Document navigation" if is_en else "문서 이동"
    toc_aria = "Table of contents" if is_en else "페이지 목차"
    search_dialog_aria = "Quick documentation search" if is_en else "문서 빠른 검색"
    search_input_aria = "Enter search query" if is_en else "문서 검색어 입력"
    search_placeholder = (
        "Search headings, text, methods, or errors... (e.g. collar, NoAftercareWarning)"
        if is_en
        else "제목, 본문 내용, 메서드, 에러명으로 검색... (예: collar, 영구 잠금, NoAftercareWarning)"
    )
    search_close_aria = "Close search" if is_en else "검색 닫기"
    search_results_aria = "Search results" if is_en else "검색 결과"
    theme_toggle_label = "Switch to light mode" if is_en else "라이트 모드로 전환"

    if is_en:
        footer_html = f"""
      <footer class="docs-footer" aria-label="License and third-party notices">
        <p>
          Code &amp; Docs: <a href="{GITHUB_REPO_URL}/blob/main/LICENSE" target="_blank" rel="noopener">MIT License</a>
          (© 2026 ZEUN) ·
          Mascot &amp; Logo: <a href="{lang_root}docs/mascot.html#license--fan-work-guidelines">Fan-Work Guidelines</a> ·
          <a href="{GITHUB_REPO_URL}/blob/main/THIRD_PARTY_NOTICES.md" target="_blank" rel="noopener">Third-Party Notices</a>
        </p>
      </footer>"""
    else:
        footer_html = f"""
      <footer class="docs-footer" aria-label="라이선스 및 서드파티 고지">
        <p>
          코드·문서: <a href="{GITHUB_REPO_URL}/blob/main/LICENSE" target="_blank" rel="noopener">MIT License</a>
          (© 2026 ZEUN) ·
          마스코트·로고: <a href="{lang_root}docs/mascot.html#라이선스--2차-창작-가이드라인">2차 창작 가이드라인</a> ·
          <a href="{GITHUB_REPO_URL}/blob/main/THIRD_PARTY_NOTICES.md" target="_blank" rel="noopener">서드파티 고지</a>
        </p>
      </footer>"""

    return f"""<!DOCTYPE html>
<html lang="{doc.lang}" data-root="{root_prefix}" data-lang-root="{lang_root}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="google-site-verification" content="SQCMf-94-kRSaZ7CA9lF3iP7HyTflYq62Da4VXypwgw" />
  <title>{esc_title}</title>
  <meta name="application-name" content="{SITE_NAME}" />
  <meta name="apple-mobile-web-app-title" content="{SITE_NAME}" />
  <link rel="icon" href="{root_prefix}favicon.ico" sizes="any" />
  <link rel="icon" type="image/svg+xml" href="{root_prefix}assets/lustyx-dark.svg" />
  <link rel="icon" type="image/png" sizes="256x256" href="{root_prefix}assets/favicon.png" />
  <link rel="apple-touch-icon" href="{root_prefix}assets/favicon.png" />
  <meta name="description" content="{esc_desc}" />
  <meta name="theme-color" content="#e86a92" />
  <link rel="canonical" href="{esc_canon}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="{SITE_NAME}" />
  <meta property="og:locale" content="{og_locale}" />
  <meta property="og:url" content="{esc_canon}" />
  <meta property="og:title" content="{esc_title}" />
  <meta property="og:description" content="{esc_desc}" />
  <meta property="og:image" content="{esc_img}" />
  <meta property="og:image:type" content="image/png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="{esc_alt}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="{esc_title}" />
  <meta name="twitter:description" content="{esc_desc}" />
  <meta name="twitter:image" content="{esc_img}" />
  <meta name="twitter:image:alt" content="{esc_alt}" />
  <script type="application/ld+json">{json_ld}</script>
  <link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin />
  <link rel="stylesheet" crossorigin href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" crossorigin href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Noto+Sans+Tifinagh&display=swap" />
  <script>(function(){{try{{if(localStorage.getItem('lustyx-theme')==='light'){{document.documentElement.setAttribute('data-theme','light');}}}}catch(e){{}}}})();</script>
  <link rel="stylesheet" href="{root_prefix}assets/velvet.css{v_css}" />
</head>
<body>
  <a class="skip-link" href="#main-content">{skip_label}</a>
  <header class="site-header">
    <div class="header-left">
      <button id="menu-toggle" class="menu-toggle" type="button" aria-label="{menu_aria}" aria-controls="docs-sidebar">{svg_menu}</button>
      <a class="brand-link" href="{lang_root}index.html">
        <span class="brand-icon" aria-hidden="true">
          <img class="brand-logo-img" src="{root_prefix}assets/lustyx-dark.svg" width="18" height="18" alt="" />
        </span>
        <span>Lustyx</span>
        <span class="brand-badge">v{LUSTYX_SHORT_VERSION}</span>
      </a>
      <nav class="nav-links" aria-label="{nav_aria}">
        <a class="nav-link{home_nav_cls}" href="{lang_root}index.html"{home_nav_aria}>{nav_home}</a>
        <a class="nav-link{guide_nav_cls}" href="{lang_root}docs/01-basics.html"{guide_nav_aria}>{nav_guide}</a>
        <a class="nav-link{dl_nav_cls}" href="{lang_root}download.html"{dl_nav_aria}>{nav_dl}</a>
        <a class="nav-link" href="{pg_href}">{nav_pg}</a>
      </nav>
    </div>

    <div class="header-right">
      <button id="search-trigger" class="search-trigger" type="button" aria-keyshortcuts="Control+K">
        {svg_search}
        <span class="search-label">{search_label}</span>
        <kbd>Ctrl K</kbd>
      </button>
      <a class="btn btn-primary header-pg-btn" href="{pg_href}" aria-label="{pg_btn_aria}">
        <span class="header-pg-full">{svg_play}<span>{nav_pg}</span></span>
        <span class="header-pg-short" aria-hidden="true">IDE</span>
      </a>
      <a class="btn btn-ghost header-github-btn" href="{GITHUB_REPO_URL}" target="_blank" rel="noopener">GitHub</a>
      <a class="btn header-lang-btn" href="{lang_switch_href}" data-target-lang="{lang_switch_target}" title="{lang_switch_title}" aria-label="{lang_switch_aria}">
        {svg_globe}<span>{lang_switch_label}</span>
      </a>
      <button id="theme-toggle" class="btn btn-ghost header-theme-btn" type="button" title="{theme_toggle_label}" aria-label="{theme_toggle_label}" aria-pressed="false">
        {svg_sun}{svg_moon}
      </button>
    </div>
  </header>

  <div id="sidebar-backdrop" class="sidebar-backdrop"></div>

  <div class="docs-shell">
    <aside id="docs-sidebar" class="docs-sidebar" aria-label="{sidebar_aria}">
      <div class="sidebar-group">
        <div class="sidebar-title">{sidebar_guide_title}</div>
        <ul class="sidebar-list">
          {"".join(sidebar_items)}
        </ul>
      </div>
      <div class="sidebar-group">
        <div class="sidebar-title">{sidebar_run_title}</div>
        <ul class="sidebar-list">
          <li><a class="sidebar-link{dl_sidebar_cls}" href="{lang_root}download.html"{dl_sidebar_aria}><span class="sidebar-num">{svg_download}</span><span>{sidebar_dl_label}</span></a></li>
          <li><a class="sidebar-link" href="{pg_href}"><span class="sidebar-num">{svg_play}</span><span>{sidebar_ide_label}</span></a></li>
          <li><a class="sidebar-link" href="{pg_ex('hello_world')}"><span class="sidebar-num">{svg_file}</span><span>hello_world.lx</span></a></li>
          <li><a class="sidebar-link" href="{pg_ex('velvet_trial')}"><span class="sidebar-num">{svg_file}</span><span>velvet_trial.lx</span></a></li>
          <li><a class="sidebar-link" href="{pg_ex('multifile')}"><span class="sidebar-num">{svg_layers}</span><span>{sidebar_multi_label}</span></a></li>
          <li><a class="sidebar-link" href="{GITHUB_REPO_URL}" target="_blank" rel="noopener"><span class="sidebar-num">{svg_external}</span><span>{sidebar_gh_label}</span></a></li>
        </ul>
      </div>
    </aside>

    <main id="main-content" class="docs-main" tabindex="-1">
      {hero_html}
      {agents_bar_html}
      <article class="markdown-body">
        {article_html}
      </article>
      <nav class="pager" aria-label="{pager_aria}">
        {prev_card}
        {next_card}
      </nav>
      {footer_html}
    </main>

    <aside class="docs-toc" aria-label="{toc_aria}">
      {toc_html}
    </aside>
  </div>

  <div id="search-backdrop" class="search-backdrop" role="dialog" aria-modal="true" aria-label="{search_dialog_aria}" aria-hidden="true">
    <div class="search-modal">
      <div class="search-input-wrap">
        {svg_search}
        <input id="search-input" class="search-input" type="text" role="combobox" aria-label="{search_input_aria}" aria-expanded="true" aria-controls="search-results" aria-autocomplete="list" placeholder="{search_placeholder}" autocomplete="off" />
        <kbd class="search-esc-kbd">ESC</kbd>
        <button id="search-close" class="search-close-btn" type="button" aria-label="{search_close_aria}">{svg_close}</button>
      </div>
      <div id="search-status" class="search-status" aria-live="polite"></div>
      <div id="search-results" class="search-results" role="listbox" aria-label="{search_results_aria}"></div>
    </div>
  </div>

  <div id="a11y-announcer" class="sr-only" aria-live="polite" aria-atomic="true"></div>
  <script src="{root_prefix}assets/docs.js{v_js}"></script>
</body>
</html>
"""

