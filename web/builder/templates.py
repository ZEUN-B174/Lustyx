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
                "url": home_url,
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
                        "item": home_url,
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
                        "item": home_url,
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


_DOWNLOAD_COPY: Dict[str, Dict[str, str]] = {
    "ko": {
        "title": "Lustyx (.lx) 다운로드",
        "intro": "Python 설치 없이 바로 실행되는 네이티브 실행 파일, VS Code 확장, Android 앱(<code>.apk</code>), AI 에이전트용 규칙서(<code>AGENTS.md</code>)를 한곳에서 내려받을 수 있습니다.",
        "h_recommended": "Windows 설치 마법사 (GUI)",
        "h_recommended_toc": "추천 다운로드",
        "badge_rec": "Windows x64 권장",
        "badge_noadmin": "관리자 권한 불필요",
        "badge_linux_rec": "Linux 권장",
        "badge_linux_ui": "GUI / TUI / CLI 자동 폴백",
        "h_recommended_linux": "Linux 설치 마법사 (.run)",
        "linux_hero_desc": "<code>zenity</code>/<code>kdialog</code> GUI → <code>whiptail</code>/<code>dialog</code> TUI → POSIX <code>sh</code> CLI를 자동 선택합니다. 일반 실행 시 사용자 범위(<code>~/.local</code>), <code>sudo</code> 실행 시 전역(<code>/opt/lustyx</code>)으로 설치되며 <code>.lx</code> MIME/아이콘 연결, 앱 메뉴, <code>PATH</code> 및 <code>uninstall.sh</code>를 제공합니다.",
        "dl_linux_x64": "lustyx-setup-linux-x64.run 다운로드",
        "dl_linux_arm64": "ARM64 (.run)",
        "linux_note": '실행 방법: <code>chmod +x lustyx-setup-linux-x64.run &amp;&amp; ./lustyx-setup-linux-x64.run</code> · Ubuntu 22.04+ (glibc 2.35+) 권장 · <a href="{dl_base}/SHA256SUMS.txt">SHA256SUMS.txt</a>로 무결성을 확인하세요.',
        "badge_android_rec": "Android 권장",
        "badge_android_min": "Android 7.0+",
        "h_recommended_android": "Android 앱 (APK)",
        "badge_ios_rec": "iOS / iPadOS 권장",
        "badge_ios_noinstall": "설치 불필요",
        "h_recommended_ios": "웹 플레이그라운드 (브라우저 바로 실행)",
        "ios_hero_desc": "iOS / iPadOS에서는 <code>.apk</code>나 <code>.exe</code>를 설치할 수 없습니다. 브라우저에서 Pyodide WASM 기반 Lustyx 웹 플레이그라운드를 별도 설치 없이 바로 실행해 보세요.",
        "ios_pg_btn": "웹 플레이그라운드 열기",
        "ios_note": "데스크톱(Windows / macOS / Linux) 및 Android APK 다운로드는 아래 섹션에서 계속 이용할 수 있습니다.",
        "hero_desc": "사용자 범위로 설치되며 <code>PATH</code> 자동 등록, <code>.lx</code> 전용 아이콘(<code>lustyx-file.ico</code>) 및 더블클릭 실행 연결, 시작 메뉴(REPL·문서), Windows 앱 제거를 모두 자동으로 설정합니다.",
        "dl_setup": "lustyx-setup-windows-x64.exe 다운로드",
        "dl_portable": "무설치 단독 .exe",
        "dl_releases": "GitHub Releases 전체 보기",
        "smartscreen": '코드 서명 인증서가 없는 오픈소스 바이너리이므로 Windows SmartScreen 경고가 뜰 수 있습니다. <em>추가 정보 → 실행</em>을 선택하거나 <a href="{dl_base}/SHA256SUMS.txt">SHA256SUMS.txt</a>로 무결성을 확인하세요.',
        "h_binaries": "단독 실행 파일 &amp; 타 OS",
        "h_binaries_toc": "단독 실행 파일 & 타 OS",
        "sec_link": "섹션 링크",
        "bin_intro": "최신 릴리스(<code>releases/latest</code>)에 올라온 플랫폼별 고정 파일명입니다. 무설치 단일 바이너리로 원하는 폴더에 두고 바로 실행할 수 있습니다.",
        "bin_aria": "플랫폼별 실행 파일 목록",
        "th_platform": "플랫폼",
        "th_arch": "아키텍처 / 형태",
        "th_dl": "파일 다운로드",
        "win_rec_label": "Windows (권장)",
        "win_rec_desc": "x64 GUI 설치 마법사 (<code>PATH</code>·<code>.lx</code> 연결 포함)",
        "win_port_desc": "x64 무설치 단독 실행 파일 (ARM64 에뮬레이션 호환)",
        "linux_setup_x64_label": "Linux (설치 마법사)",
        "linux_setup_x64_desc": "x64 <code>.run</code> (GUI/TUI/CLI + <code>.lx</code> 연결)",
        "linux_setup_arm64_label": "Linux (설치 마법사)",
        "linux_setup_arm64_desc": "ARM64 <code>.run</code> (GUI/TUI/CLI + <code>.lx</code> 연결)",
        "android_label": "Android (앱)",
        "android_arch": "ARM64 / x86_64 (Android 7.0+ APK)",
        "sum_label": "무결성 검증",
        "sum_desc": "전체 릴리스 자산 SHA-256 체크섬",
        "h_quick": "터미널 한 줄 설치",
        "quick_intro": "전역 <code>lustyx</code> 명령을 스크립트로 빠르게 설치·업데이트하려면 OS에 맞는 명령을 실행하세요. macOS에서는 <code>com.apple.quarantine</code> 속성도 자동으로 정리합니다.",
        "ps_cmd": "irm https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.ps1 | iex",
        "sh_cmd": "curl -fsSL https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.sh | sh",
        "copy_aria": "코드 복사",
        "copy_btn": "복사",
        "h_vscode": "VS Code 확장 (.vsix)",
        "vscode_desc": "문법 강조, IntelliSense 자동 완성, 실시간 파서 진단, Quick Fix, Alili Dark / Light 테마 및 <code>.lx</code> 파일 아이콘을 제공합니다.",
        "vscode_dl": "lustyx-vscode.vsix 다운로드",
        "vscode_guide": "상세 설치 가이드",
        "vscode_lang": "bash (수동 설치)",
        "h_android": "Android 앱 (.apk)",
        "android_desc": "Android 7.0+ (<code>minSdk 24</code>, <code>arm64-v8a</code> / <code>x86_64</code>) 지원. Chaquopy Python 3.13 오프라인 런타임, Sora Editor 기반 TextMate 문법 강조·자동 완성, 실시간 정적 분석·진단 및 Quick Fix, 공식 예제, 대화형 <code>swallow()</code> 입력을 내장합니다.",
        "android_dl": "lustyx-android.apk 다운로드",
        "android_repo": "Lustyx-android 저장소",
        "android_note": 'Play Store 외부에서 설치하는 앱이므로 기기 설정에서 <em>출처를 알 수 없는 앱 설치 허용</em>이 필요합니다. 설치 전 <a href="{dl_base}/SHA256SUMS.txt">SHA256SUMS.txt</a>로 무결성을 확인하세요.',
        "h_ai": "AI 에이전트 가이드 (AGENTS.md · /llms.txt)",
        "ai_desc": "사용자 <code>.lx</code> 프로젝트 루트에 <code>AGENTS.md</code>로 저장하거나, AI 프롬프트에 <code>{site_base}/llms.txt</code> 링크를 넘기면 파이썬/JS 문법 혼동 없이 정확한 Lustyx 코드를 작성·검증할 수 있습니다.",
        "ai_dl": "AGENTS.md 다운로드",
        "ai_copy": "마크다운 원문 복사",
        "ai_read": "문서로 읽기",
        "ai_raw": "/llms.txt 원문",
    },
    "en": {
        "title": "Download Lustyx (.lx)",
        "intro": "Download standalone native executables (no Python required), the VS Code extension, the Android app (<code>.apk</code>), and the AI agent ruleset (<code>AGENTS.md</code>) all in one place.",
        "h_recommended": "Windows Installer (GUI)",
        "h_recommended_toc": "Recommended",
        "badge_rec": "Windows x64 Recommended",
        "badge_noadmin": "No Admin Required",
        "badge_linux_rec": "Linux Recommended",
        "badge_linux_ui": "GUI / TUI / CLI Auto-Fallback",
        "h_recommended_linux": "Linux Setup Wizard (.run)",
        "linux_hero_desc": "Auto-selects <code>zenity</code>/<code>kdialog</code> GUI → <code>whiptail</code>/<code>dialog</code> TUI → POSIX <code>sh</code> CLI. Installs per-user (<code>~/.local</code>) by default or system-wide (<code>/opt/lustyx</code>) with <code>sudo</code>, configuring <code>.lx</code> MIME/icon association, app menu shortcuts, <code>PATH</code>, and <code>uninstall.sh</code>.",
        "dl_linux_x64": "Download lustyx-setup-linux-x64.run",
        "dl_linux_arm64": "ARM64 (.run)",
        "linux_note": 'Run: <code>chmod +x lustyx-setup-linux-x64.run &amp;&amp; ./lustyx-setup-linux-x64.run</code> · Requires glibc 2.35+ (Ubuntu 22.04+) · Verify integrity via <a href="{dl_base}/SHA256SUMS.txt">SHA256SUMS.txt</a>.',
        "badge_android_rec": "Android Recommended",
        "badge_android_min": "Android 7.0+",
        "h_recommended_android": "Android App (APK)",
        "badge_ios_rec": "iOS / iPadOS Recommended",
        "badge_ios_noinstall": "No Install Needed",
        "h_recommended_ios": "Web Playground (Run in Browser)",
        "ios_hero_desc": "iOS / iPadOS cannot install <code>.apk</code> or <code>.exe</code> files. Run Lustyx directly in your browser with the Pyodide WASM Web Playground — zero setup required.",
        "ios_pg_btn": "Open Web Playground",
        "ios_note": "Desktop (Windows / macOS / Linux) and Android APK downloads remain available in the sections below.",
        "hero_desc": "Installs per-user and automatically configures <code>PATH</code>, the custom <code>.lx</code> icon (<code>lustyx-file.ico</code>), double-click execution, Start Menu shortcuts (REPL, docs), and standard Windows uninstall support.",
        "dl_setup": "Download lustyx-setup-windows-x64.exe",
        "dl_portable": "Portable standalone .exe",
        "dl_releases": "All GitHub Releases",
        "smartscreen": 'Because this is an unsigned open-source binary, Windows SmartScreen may show a warning. Click <em>More info → Run anyway</em> or verify integrity via <a href="{dl_base}/SHA256SUMS.txt">SHA256SUMS.txt</a>.',
        "h_binaries": "Standalone Binaries &amp; Other Platforms",
        "h_binaries_toc": "Standalone Binaries & Other Platforms",
        "sec_link": "Section link",
        "bin_intro": "Fixed asset names published on the latest release (<code>releases/latest</code>). Drop the binary anywhere and run immediately with zero setup.",
        "bin_aria": "Platform binary downloads",
        "th_platform": "Platform",
        "th_arch": "Architecture / Format",
        "th_dl": "Download",
        "win_rec_label": "Windows (Recommended)",
        "win_rec_desc": "x64 GUI Installer (includes <code>PATH</code> &amp; <code>.lx</code> file association)",
        "win_port_desc": "x64 Portable Executable (ARM64 emulation compatible)",
        "linux_setup_x64_label": "Linux (Setup Wizard)",
        "linux_setup_x64_desc": "x64 <code>.run</code> (GUI/TUI/CLI + <code>.lx</code> assoc)",
        "linux_setup_arm64_label": "Linux (Setup Wizard)",
        "linux_setup_arm64_desc": "ARM64 <code>.run</code> (GUI/TUI/CLI + <code>.lx</code> assoc)",
        "android_label": "Android (App)",
        "android_arch": "ARM64 / x86_64 (Android 7.0+ APK)",
        "sum_label": "Checksums",
        "sum_desc": "SHA-256 checksums for all release assets",
        "h_quick": "One-Line Terminal Install",
        "quick_intro": "Install or update the global <code>lustyx</code> command from your terminal. On macOS, <code>com.apple.quarantine</code> is cleared automatically.",
        "ps_cmd": '$env:LUSTYX_LANG = "en"; irm https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.ps1 | iex',
        "sh_cmd": "curl -fsSL https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.sh | LUSTYX_LANG=en sh",
        "copy_aria": "Copy code",
        "copy_btn": "Copy",
        "h_vscode": "VS Code Extension (.vsix)",
        "vscode_desc": "Provides syntax highlighting, IntelliSense, real-time parser diagnostics &amp; Quick Fixes (ko/en), the Alili Dark &amp; Light themes, and custom <code>.lx</code> file icons.",
        "vscode_dl": "Download lustyx-vscode.vsix",
        "vscode_guide": "Installation Guide",
        "vscode_lang": "bash (manual install)",
        "h_android": "Android App (.apk)",
        "android_desc": "Supports Android 7.0+ (<code>minSdk 24</code>, <code>arm64-v8a</code> / <code>x86_64</code>). Bundles an offline Chaquopy Python 3.13 runtime, Sora Editor with TextMate highlighting &amp; autocomplete, real-time static diagnostics &amp; Quick Fixes, official examples, and interactive <code>swallow()</code> input.",
        "android_dl": "Download lustyx-android.apk",
        "android_repo": "Lustyx-android Repository",
        "android_note": 'Because this app is distributed outside Google Play, enable <em>Install unknown apps</em> in your device settings. Verify integrity against <a href="{dl_base}/SHA256SUMS.txt">SHA256SUMS.txt</a> before installing.',
        "h_ai": "AI Agent Guide (AGENTS.md · /en/llms.txt)",
        "ai_desc": "Save as <code>AGENTS.md</code> in your <code>.lx</code> project root or pass <code>{site_base}/en/llms.txt</code> to an AI assistant so it writes valid Lustyx code without Python/JS syntax mix-ups.",
        "ai_dl": "Download AGENTS.md",
        "ai_copy": "Copy Markdown",
        "ai_read": "Read Guide",
        "ai_raw": "Raw /en/llms.txt",
    },
}


def render_download_content(lang: str = "ko") -> Tuple[str, List[Dict[str, object]]]:
    c = _DOWNLOAD_COPY["en" if lang == "en" else "ko"]
    dl_base = f"{GITHUB_REPO_URL}/releases/latest/download"
    pg_href = "../playground/index.html?lang=en" if lang == "en" else "./playground/index.html"
    svg_download = ICONS["download"]
    svg_play = ICONS["play"]
    svg_copy = ICONS["copy"]
    svg_external = ICONS["external"]
    svg_arrow_right = ICONS["arrow_right"]
    vsix_cmd = "code --install-extension lustyx-vscode.vsix --force"

    headings: List[Dict[str, object]] = [
        {"level": 1, "id": "download-title", "title": c["title"]},
        {"level": 2, "id": "dl-recommended", "title": c["h_recommended_toc"]},
        {"level": 2, "id": "binaries", "title": c["h_binaries_toc"]},
        {"level": 2, "id": "quick-install", "title": c["h_quick"]},
        {"level": 2, "id": "vscode-extension", "title": c["h_vscode"]},
        {"level": 2, "id": "android-app", "title": c["h_android"]},
        {"level": 2, "id": "ai-agent-guide", "title": c["h_ai"]},
    ]

    article_html = f"""
<h1 id="download-title">{c["title"]}</h1>
<p>{c["intro"]}</p>

<div id="dl-recommended">
  <section class="dl-hero-card" data-hero-os="default" aria-labelledby="dl-recommended-title">
    <div class="dl-badge-row">
      <span class="dl-badge is-primary">{c["badge_rec"]}</span>
      <span class="dl-badge">v{html.escape(LUSTYX_VERSION)}</span>
      <span class="dl-badge">{c["badge_noadmin"]}</span>
    </div>
    <h2 id="dl-recommended-title" class="dl-hero-title">{c["h_recommended"]}</h2>
    <p class="dl-hero-desc">{c["hero_desc"]}</p>
    <div class="dl-actions">
      <a class="btn btn-primary" href="{dl_base}/lustyx-setup-windows-x64.exe">{svg_download}<span>{c["dl_setup"]}</span></a>
      <a class="btn btn-ghost" href="{dl_base}/lustyx-windows-x64.exe">{c["dl_portable"]}</a>
      <a class="btn btn-ghost" href="{GITHUB_REPO_URL}/releases" target="_blank" rel="noopener"><span>{c["dl_releases"]}</span>{svg_external}</a>
    </div>
    <p class="dl-note">{c["smartscreen"].format(dl_base=dl_base)}</p>
  </section>

  <section class="dl-hero-card" data-hero-os="linux" aria-labelledby="dl-recommended-linux-title">
    <div class="dl-badge-row">
      <span class="dl-badge is-primary">{c["badge_linux_rec"]}</span>
      <span class="dl-badge">v{html.escape(LUSTYX_VERSION)}</span>
      <span class="dl-badge">{c["badge_linux_ui"]}</span>
    </div>
    <h2 id="dl-recommended-linux-title" class="dl-hero-title">{c["h_recommended_linux"]}</h2>
    <p class="dl-hero-desc">{c["linux_hero_desc"]}</p>
    <div class="dl-actions">
      <a class="btn btn-primary" href="{dl_base}/lustyx-setup-linux-x64.run">{svg_download}<span>{c["dl_linux_x64"]}</span></a>
      <a class="btn btn-ghost" href="{dl_base}/lustyx-setup-linux-arm64.run">{c["dl_linux_arm64"]}</a>
      <a class="btn btn-ghost" href="{GITHUB_REPO_URL}/releases" target="_blank" rel="noopener"><span>{c["dl_releases"]}</span>{svg_external}</a>
    </div>
    <p class="dl-note">{c["linux_note"].format(dl_base=dl_base)}</p>
  </section>

  <section class="dl-hero-card" data-hero-os="android" aria-labelledby="dl-recommended-android-title">
    <div class="dl-badge-row">
      <span class="dl-badge is-primary">{c["badge_android_rec"]}</span>
      <span class="dl-badge">v{html.escape(LUSTYX_VERSION)}</span>
      <span class="dl-badge">{c["badge_android_min"]}</span>
    </div>
    <h2 id="dl-recommended-android-title" class="dl-hero-title">{c["h_recommended_android"]}</h2>
    <p class="dl-hero-desc">{c["android_desc"]}</p>
    <div class="dl-actions">
      <a class="btn btn-primary" href="{dl_base}/lustyx-android.apk">{svg_download}<span>{c["android_dl"]}</span></a>
      <a class="btn btn-ghost" href="https://github.com/ZEUN-B174/Lustyx-android" target="_blank" rel="noopener"><span>{c["android_repo"]}</span>{svg_external}</a>
      <a class="btn btn-ghost" href="{GITHUB_REPO_URL}/releases" target="_blank" rel="noopener"><span>{c["dl_releases"]}</span>{svg_external}</a>
    </div>
    <p class="dl-note">{c["android_note"].format(dl_base=dl_base)}</p>
  </section>

  <section class="dl-hero-card" data-hero-os="ios" aria-labelledby="dl-recommended-ios-title">
    <div class="dl-badge-row">
      <span class="dl-badge is-primary">{c["badge_ios_rec"]}</span>
      <span class="dl-badge">v{html.escape(LUSTYX_VERSION)}</span>
      <span class="dl-badge">{c["badge_ios_noinstall"]}</span>
    </div>
    <h2 id="dl-recommended-ios-title" class="dl-hero-title">{c["h_recommended_ios"]}</h2>
    <p class="dl-hero-desc">{c["ios_hero_desc"]}</p>
    <div class="dl-actions">
      <a class="btn btn-primary" href="{pg_href}">{svg_play}<span>{c["ios_pg_btn"]}</span></a>
      <a class="btn btn-ghost" href="{GITHUB_REPO_URL}/releases" target="_blank" rel="noopener"><span>{c["dl_releases"]}</span>{svg_external}</a>
    </div>
    <p class="dl-note">{c["ios_note"]}</p>
  </section>
</div>

<h2 id="binaries">{c["h_binaries"]}<a class="heading-anchor" href="#binaries" aria-label="{c["sec_link"]}">#</a></h2>
<p>{c["bin_intro"]}</p>
<div class="table-wrap" tabindex="0" role="region" aria-label="{c["bin_aria"]}">
  <table>
    <thead>
      <tr>
        <th>{c["th_platform"]}</th>
        <th>{c["th_arch"]}</th>
        <th>{c["th_dl"]}</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>{c["win_rec_label"]}</td>
        <td>{c["win_rec_desc"]}</td>
        <td><a href="{dl_base}/lustyx-setup-windows-x64.exe"><code>lustyx-setup-windows-x64.exe</code></a></td>
      </tr>
      <tr>
        <td>Windows</td>
        <td>{c["win_port_desc"]}</td>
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
        <td>{c["linux_setup_x64_label"]}</td>
        <td>{c["linux_setup_x64_desc"]}</td>
        <td><a href="{dl_base}/lustyx-setup-linux-x64.run"><code>lustyx-setup-linux-x64.run</code></a></td>
      </tr>
      <tr>
        <td>{c["linux_setup_arm64_label"]}</td>
        <td>{c["linux_setup_arm64_desc"]}</td>
        <td><a href="{dl_base}/lustyx-setup-linux-arm64.run"><code>lustyx-setup-linux-arm64.run</code></a></td>
      </tr>
      <tr>
        <td>Linux</td>
        <td>x64 (<code>x86_64</code>, glibc 2.35+)</td>
        <td><a href="{dl_base}/lustyx-linux-x64"><code>lustyx-linux-x64</code></a></td>
      </tr>
      <tr>
        <td>Linux</td>
        <td>ARM64 (<code>aarch64</code>, glibc 2.35+)</td>
        <td><a href="{dl_base}/lustyx-linux-arm64"><code>lustyx-linux-arm64</code></a></td>
      </tr>
      <tr>
        <td>{c["android_label"]}</td>
        <td>{c["android_arch"]}</td>
        <td><a href="{dl_base}/lustyx-android.apk"><code>lustyx-android.apk</code></a></td>
      </tr>
      <tr>
        <td>{c["sum_label"]}</td>
        <td>{c["sum_desc"]}</td>
        <td><a href="{dl_base}/SHA256SUMS.txt"><code>SHA256SUMS.txt</code></a></td>
      </tr>
    </tbody>
  </table>
</div>

<h2 id="quick-install">{c["h_quick"]}<a class="heading-anchor" href="#quick-install" aria-label="{c["sec_link"]}">#</a></h2>
<p>{c["quick_intro"]}</p>
<div class="code-block">
  <div class="code-header">
    <span class="code-lang">powershell (Windows)</span>
    <div class="code-actions"><button class="code-btn" type="button" data-action="copy-code" aria-label="{c["copy_aria"]}">{c["copy_btn"]}</button></div>
  </div>
  <pre tabindex="0"><code>{html.escape(c["ps_cmd"])}</code></pre>
</div>
<div class="code-block">
  <div class="code-header">
    <span class="code-lang">sh (macOS / Linux)</span>
    <div class="code-actions"><button class="code-btn" type="button" data-action="copy-code" aria-label="{c["copy_aria"]}">{c["copy_btn"]}</button></div>
  </div>
  <pre tabindex="0"><code>{html.escape(c["sh_cmd"])}</code></pre>
</div>

<h2 id="vscode-extension">{c["h_vscode"]}<a class="heading-anchor" href="#vscode-extension" aria-label="{c["sec_link"]}">#</a></h2>
<div class="dl-card">
  <p>{c["vscode_desc"]}</p>
  <div class="dl-actions">
    <a class="btn btn-primary" href="{dl_base}/lustyx-vscode.vsix">{svg_download}<span>{c["vscode_dl"]}</span></a>
    <a class="btn btn-ghost" href="./docs/vscode-extension.html"><span>{c["vscode_guide"]}</span>{svg_arrow_right}</a>
  </div>
</div>
<div class="code-block">
  <div class="code-header">
    <span class="code-lang">{c["vscode_lang"]}</span>
    <div class="code-actions"><button class="code-btn" type="button" data-action="copy-code" aria-label="{c["copy_aria"]}">{c["copy_btn"]}</button></div>
  </div>
  <pre tabindex="0"><code>{html.escape(vsix_cmd)}</code></pre>
</div>

<h2 id="android-app">{c["h_android"]}<a class="heading-anchor" href="#android-app" aria-label="{c["sec_link"]}">#</a></h2>
<div class="dl-card">
  <p>{c["android_desc"]}</p>
  <div class="dl-actions">
    <a class="btn btn-primary" href="{dl_base}/lustyx-android.apk">{svg_download}<span>{c["android_dl"]}</span></a>
    <a class="btn btn-ghost" href="https://github.com/ZEUN-B174/Lustyx-android" target="_blank" rel="noopener"><span>{c["android_repo"]}</span>{svg_external}</a>
  </div>
  <p class="dl-note">{c["android_note"].format(dl_base=dl_base)}</p>
</div>

<h2 id="ai-agent-guide">{c["h_ai"]}<a class="heading-anchor" href="#ai-agent-guide" aria-label="{c["sec_link"]}">#</a></h2>
<div class="dl-card">
  <p>{c["ai_desc"].format(site_base=SITE_BASE_URL)}</p>
  <div class="dl-actions">
    <a class="btn btn-primary" href="./llms.txt" download="AGENTS.md">{svg_download}<span>{c["ai_dl"]}</span></a>
    <button class="btn btn-ghost" type="button" data-action="copy-llms" data-llms-url="./llms.txt">{svg_copy}<span>{c["ai_copy"]}</span></button>
    <a class="btn btn-ghost" href="./docs/AGENTS-users.html"><span>{c["ai_read"]}</span>{svg_arrow_right}</a>
    <a class="btn btn-ghost" href="./llms.txt"><span>{c["ai_raw"]}</span>{svg_external}</a>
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
    v_css = f"?v={asset_versions['alili.css']}" if asset_versions and "alili.css" in asset_versions else ""
    v_js = f"?v={asset_versions['docs.js']}" if asset_versions and "docs.js" in asset_versions else ""
    pg_href = f"{root_prefix}playground/index.html?lang=en" if is_en else f"{root_prefix}playground/index.html"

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
    svg_external = ICONS["external"]
    svg_arrow_right = ICONS["arrow_right"]
    svg_download = ICONS["download"]
    svg_copy = ICONS["copy"]
    svg_globe = ICONS["globe"]
    svg_sun = ICONS["sun"]
    svg_moon = ICONS["moon"]

    hero_html = ""
    if doc.is_home:
        hero_eyebrow = "Alili Edition · Python Standard Library &amp; Browser WASM" if is_en else "Alili Edition · Python 표준 라이브러리 &amp; 브라우저 WASM"
        hero_desc = (
            "A zero-dependency pure-Python interpreter and browser-based Web IDE in one place. Click <strong>Run</strong> on any code block in the docs to execute it immediately in the Web Playground."
            if is_en
            else "순수 Python 표준 라이브러리 기반 인터프리터와 브라우저 내장 웹 IDE를 한곳에서 만나보세요. 문서의 모든 예제 코드 블록에서 <strong>실행</strong> 버튼을 누르면 즉시 웹 플레이그라운드에서 실행됩니다."
        )
        hero_pg = "Open Web Playground" if is_en else "웹 플레이그라운드 열기"
        hero_dl = "Download (PC · Android)" if is_en else "다운로드 (PC · Android)"
        hero_start = "Start with Basics" if is_en else "기초 문법 시작하기"
        hero_kw = "46 Keywords" if is_en else "46 키워드"
        hero_exc = "27 Custom Exceptions" if is_en else "27 커스텀 예외"
        hero_feat = "OOP · Concurrency · Modules" if is_en else "OOP · 동시성 · 모듈"
        hero_wasm = "Serverless WASM" if is_en else "서버 0대 WASM"
        hero_html = f"""
        <section class="hero-banner">
          <div class="hero-eyebrow">{hero_eyebrow}</div>
          <h1 class="hero-title">Lustyx (.lx)</h1>
          <p class="hero-desc">{hero_desc}</p>
          <div class="hero-actions">
            <a class="btn btn-primary" href="{pg_href}">{svg_play}<span>{hero_pg}</span></a>
            <a class="btn btn-ghost" href="./download.html">{svg_download}<span>{hero_dl}</span></a>
            <a class="btn btn-ghost" href="./docs/01-basics.html"><span>{hero_start}</span>{svg_arrow_right}</a>
          </div>
          <div class="hero-meta">
            <span>{hero_kw}</span>
            <span class="hero-meta-sep">·</span>
            <span>{hero_exc}</span>
            <span class="hero-meta-sep">·</span>
            <span>{hero_feat}</span>
            <span class="hero-meta-sep">·</span>
            <span>{hero_wasm}</span>
          </div>
        </section>
        """

    agents_bar_html = ""
    if doc.slug == "AGENTS-users":
        llms_href = f"{lang_root}llms.txt"
        agents_aria = "Download and copy AI agent guide" if is_en else "AI 에이전트 가이드 다운로드 및 복사"
        agents_desc = (
            "This guide mirrors the raw AI agent ruleset at <code>/en/llms.txt</code>. Save it as <code>AGENTS.md</code> in your project root or pass the link to your AI assistant."
            if is_en
            else "이 문서는 AI 에이전트용 원문(<code>/llms.txt</code>)과 동일합니다. 프로젝트 루트에 <code>AGENTS.md</code>로 저장하거나 AI에게 링크를 넘겨 사용하세요."
        )
        agents_dl = "Download AGENTS.md" if is_en else "AGENTS.md 다운로드"
        agents_copy = "Copy Markdown" if is_en else "마크다운 복사"
        agents_raw = "Raw /en/llms.txt" if is_en else "/llms.txt 원문"
        agents_bar_html = f"""
        <section class="agents-action-bar" aria-label="{agents_aria}">
          <p class="agents-action-desc">{agents_desc}</p>
          <div class="dl-actions">
            <a class="btn btn-primary" href="{llms_href}" download="AGENTS.md">{svg_download}<span>{agents_dl}</span></a>
            <button class="btn btn-ghost" type="button" data-action="copy-llms" data-llms-url="{llms_href}">{svg_copy}<span>{agents_copy}</span></button>
            <a class="btn btn-ghost" href="{llms_href}"><span>{agents_raw}</span>{svg_external}</a>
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
    sidebar_run_title = "Links" if is_en else "바로가기"
    sidebar_dl_label = "Download (PC · Android)" if is_en else "다운로드 (PC · Android)"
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

    footer_aria = "License and third-party notices" if is_en else "라이선스 및 서드파티 고지"
    footer_code = "Code &amp; Docs" if is_en else "코드·문서"
    footer_mascot = "Mascot &amp; Logo" if is_en else "마스코트·로고"
    footer_fan_anchor = "#license--fan-work-guidelines" if is_en else "#라이선스--2차-창작-가이드라인"
    footer_fan_label = "Fan-Work Guidelines" if is_en else "2차 창작 가이드라인"
    footer_tpn = "Third-Party Notices" if is_en else "서드파티 고지"
    footer_html = f"""
      <footer class="docs-footer" aria-label="{footer_aria}">
        <p>
          {footer_code}: <a href="{GITHUB_REPO_URL}/blob/main/LICENSE" target="_blank" rel="noopener">MIT License</a>
          (© 2026 ZEUN) ·
          {footer_mascot}: <a href="{lang_root}docs/mascot.html{footer_fan_anchor}">{footer_fan_label}</a> ·
          <a href="{GITHUB_REPO_URL}/blob/main/THIRD_PARTY_NOTICES.md" target="_blank" rel="noopener">{footer_tpn}</a>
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
  {"""<script>(function(){try{var ua=navigator.userAgent||'',pl=(navigator.userAgentData&&navigator.userAgentData.platform)||navigator.platform||'';if(/Android/i.test(ua)||/^Android$/i.test(pl)){document.documentElement.setAttribute('data-os','android');}else if(/iPhone|iPad|iPod/i.test(ua)||(pl==='MacIntel'&&navigator.maxTouchPoints>1)){document.documentElement.setAttribute('data-os','ios');}else if(/Linux/i.test(ua)||/^Linux/i.test(pl)){document.documentElement.setAttribute('data-os','linux');}}catch(e){}})();</script>""" if doc.is_download else ""}
  <link rel="stylesheet" href="{root_prefix}assets/alili.css{v_css}" />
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
      <div class="sidebar-group sidebar-mobile-only">
        <div class="sidebar-title">{sidebar_run_title}</div>
        <ul class="sidebar-list">
          <li><a class="sidebar-link{dl_sidebar_cls}" href="{lang_root}download.html"{dl_sidebar_aria}><span class="sidebar-num">{svg_download}</span><span>{sidebar_dl_label}</span></a></li>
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

