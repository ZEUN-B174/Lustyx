"""Site configuration, shared SVG icons, and document specifications."""

from __future__ import annotations

import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Tuple

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

import lustyx  # noqa: E402

WEB_ROOT = REPO_ROOT / "web"
SRC_ROOT = WEB_ROOT / "src"
DIST_ROOT = WEB_ROOT / "dist"
GITHUB_REPO_URL = "https://github.com/ZEUN-B174/Lustyx"
SITE_BASE_URL = "https://zeun-b174.github.io/Lustyx"
SITE_NAME = "Lustyx"
LUSTYX_VERSION = lustyx.__version__
LUSTYX_SHORT_VERSION = ".".join(LUSTYX_VERSION.split(".")[:2])

ICONS: Dict[str, str] = {
    "play": '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><polygon points="4 3 20 12 4 21 4 3"/></svg>',
    "search": '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.2" y2="16.2"/></svg>',
    "menu": '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>',
    "close": '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>',
    "file": '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><polyline points="14 3 14 8 19 8"/></svg>',
    "layers": '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 3 3 8 12 13 21 8 12 3"/><polyline points="3 13 12 18 21 13"/></svg>',
    "external": '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><line x1="4" y1="20" x2="20" y2="4"/><polyline points="10 4 20 4 20 14"/></svg>',
    "arrow_right": '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><line x1="4" y1="12" x2="20" y2="12"/><polyline points="13 5 20 12 13 19"/></svg>',
    "download": '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    "copy": '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    "globe": '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
    "sun": '<svg class="ui-icon theme-icon-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
    "moon": '<svg class="ui-icon theme-icon-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
    "star": '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
}


@dataclass
class DocSpec:
    slug: str
    src_path: Path
    out_rel: str
    nav_num: str
    nav_title: str
    page_title: str
    description: str = ""
    is_home: bool = False
    is_download: bool = False
    lang: str = "ko"


DOC_SPECS: List[DocSpec] = [
    DocSpec(
        slug="home",
        src_path=REPO_ROOT / "README.md",
        out_rel="index.html",
        nav_num="00",
        nav_title="소개 & 치트시트",
        page_title="Lustyx (.lx) — 공식 문서 & 웹 인터프리터",
        description="순수 Python 표준 라이브러리 기반 커스텀 언어 Lustyx (.lx) 공식 문서 및 브라우저 Pyodide WASM 웹 플레이그라운드.",
        is_home=True,
    ),
    DocSpec(
        slug="01-basics",
        src_path=REPO_ROOT / "docs" / "01-basics.md",
        out_rel="docs/01-basics.html",
        nav_num="01",
        nav_title="기초 문법 & 용어",
        page_title="01. 기초 문법 & 용어 대조표 — Lustyx",
        description="Lustyx (.lx) 기초 문법 가이드: 용어 대조표(Glossary), 변수·상수(touch/chastity), 리터럴, Moan-string, 연산자 및 형변환(as).",
    ),
    DocSpec(
        slug="02-control-and-functions",
        src_path=REPO_ROOT / "docs" / "02-control-and-functions.md",
        out_rel="docs/02-control-and-functions.html",
        nav_num="02",
        nav_title="제어문 · 함수 · 예외",
        page_title="02. 제어문 · 포지션(함수) · 예외 처리 — Lustyx",
        description="Lustyx (.lx) 제어문(probe/fantasy/thrust/caress), 함수(pose), 화살표 람다(->), 데코레이터 및 beg/punish/soothe 예외 처리.",
    ),
    DocSpec(
        slug="03-data-structures-and-strings",
        src_path=REPO_ROOT / "docs" / "03-data-structures-and-strings.md",
        out_rel="docs/03-data-structures-and-strings.html",
        nav_num="03",
        nav_title="자료구조 & 문자열",
        page_title="03. 자료구조 (List · Dict · Harem) & 문자열 — Lustyx",
        description="Lustyx (.lx) List·Dict·Harem·String 기본 문법(인덱싱/수정/순회), 전용 메서드 68종과 불변 잠금(collar/uncollar) 가이드.",
    ),
    DocSpec(
        slug="04-oop",
        src_path=REPO_ROOT / "docs" / "04-oop.md",
        out_rel="docs/04-oop.html",
        nav_num="04",
        nav_title="객체지향 (Role · Contract)",
        page_title="04. 객체지향 (Role · 상속 · Contract) — Lustyx",
        description="Lustyx (.lx) 객체지향 가이드: dom role, sub 상속, contract 규약, exposed/intimate/locked 접근 제어와 freeuse 정적 멤버.",
    ),
    DocSpec(
        slug="05-concurrency-and-safety",
        src_path=REPO_ROOT / "docs" / "05-concurrency-and-safety.md",
        out_rel="docs/05-concurrency-and-safety.html",
        nav_num="05",
        nav_title="동시성 & 안전장치",
        page_title="05. 동시성 (Cuffs · Partner · Orgy) & 안전장치 — Lustyx",
        description="Lustyx (.lx) 동시성(cuffs 뮤텍스, partner 워커, orgy 스레드 풀)과 실행 상한 안전장치(safewords) 가이드.",
    ),
    DocSpec(
        slug="06-modules-and-stdlib",
        src_path=REPO_ROOT / "docs" / "06-modules-and-stdlib.md",
        out_rel="docs/06-modules-and-stdlib.html",
        nav_num="06",
        nav_title="모듈 & 표준 라이브러리",
        page_title="06. 모듈 (invite) & 표준 라이브러리 — Lustyx",
        description="Lustyx (.lx) 모듈 시스템(invite / from ... invite)과 5개 내장 표준 모듈(std/pleasure, afterglow, pillowtalk, smut, session) 레퍼런스.",
    ),
    DocSpec(
        slug="07-errors-and-repl",
        src_path=REPO_ROOT / "docs" / "07-errors-and-repl.md",
        out_rel="docs/07-errors-and-repl.html",
        nav_num="07",
        nav_title="예외 사전 & CLI / REPL",
        page_title="07. 예외(흉터) 사전 & CLI / REPL — Lustyx",
        description="Lustyx (.lx) 27종 커스텀 예외 계층, NoAftercareWarning 경고, CLI 옵션 및 대화형 REPL 사용 가이드.",
    ),
    DocSpec(
        slug="mascot",
        src_path=REPO_ROOT / "docs" / "mascot.md",
        out_rel="docs/mascot.html",
        nav_num=ICONS["star"],
        nav_title="공식 마스코트 (에르헤 알릴리)",
        page_title="공식 마스코트 — 에르헤 알릴리 (Erxe Alili) — Lustyx",
        description="Lustyx (.lx) 공식 마스코트 에르헤 알릴리(Erxe Alili) 프로필, 외형 특징 및 향후 설정 안내.",
    ),
    DocSpec(
        slug="vscode-extension",
        src_path=REPO_ROOT / "lustyx-vscode" / "README.md",
        out_rel="docs/vscode-extension.html",
        nav_num="VS",
        nav_title="VS Code 확장 안내",
        page_title="VS Code 확장 안내 — Lustyx",
        description="Lustyx (.lx) 전용 VS Code 확장 기능(문법 강조, IntelliSense, 실시간 파서 진단, Quick Fix, 원클릭 실행) 안내.",
    ),
    DocSpec(
        slug="AGENTS-users",
        src_path=REPO_ROOT / "docs" / "AGENTS-users.md",
        out_rel="docs/AGENTS-users.html",
        nav_num="AI",
        nav_title="AI 에이전트 가이드",
        page_title="AI 에이전트 가이드 (사용자용) — Lustyx",
        description="전역 CLI(lustyx) 환경에서 AI 에이전트가 정확한 Lustyx (.lx) 코드를 작성·검증하기 위한 규칙서 및 /llms.txt 안내.",
    ),
]

DOWNLOAD_SPEC = DocSpec(
    slug="download",
    src_path=REPO_ROOT / "web" / "build.py",
    out_rel="download.html",
    nav_num="DL",
    nav_title="다운로드",
    page_title="다운로드 (.exe · CLI · VS Code · Android · AGENTS.md) — Lustyx",
    description="Windows 설치 마법사(.exe), macOS/Linux 단독 실행 파일, VS Code 확장(.vsix), Android 앱(.apk), AI 에이전트용 AGENTS.md를 한곳에서 내려받으세요.",
    is_download=True,
)

DOC_SPECS_EN: List[DocSpec] = [
    DocSpec(
        slug="home",
        src_path=REPO_ROOT / "README.en.md",
        out_rel="en/index.html",
        nav_num="00",
        nav_title="Overview & Cheat Sheet",
        page_title="Lustyx (.lx) — Official Docs & Web Interpreter",
        description="Official documentation and browser Pyodide WASM Web Playground for Lustyx (.lx), a custom language with a zero-dependency pure-Python interpreter.",
        is_home=True,
        lang="en",
    ),
    DocSpec(
        slug="01-basics",
        src_path=REPO_ROOT / "docs" / "en" / "01-basics.md",
        out_rel="en/docs/01-basics.html",
        nav_num="01",
        nav_title="Basics & Glossary",
        page_title="01. Basics & Glossary — Lustyx",
        description="Lustyx (.lx) basics: glossary, variables/constants (touch/chastity), literals, moan-strings, operators, and casting (as).",
        lang="en",
    ),
    DocSpec(
        slug="02-control-and-functions",
        src_path=REPO_ROOT / "docs" / "en" / "02-control-and-functions.md",
        out_rel="en/docs/02-control-and-functions.html",
        nav_num="02",
        nav_title="Control Flow, Functions & Errors",
        page_title="02. Control Flow, Functions & Exceptions — Lustyx",
        description="Lustyx (.lx) control flow (probe/fantasy/thrust/caress), functions (pose), arrow lambdas (->), decorators, and beg/punish/soothe.",
        lang="en",
    ),
    DocSpec(
        slug="03-data-structures-and-strings",
        src_path=REPO_ROOT / "docs" / "en" / "03-data-structures-and-strings.md",
        out_rel="en/docs/03-data-structures-and-strings.html",
        nav_num="03",
        nav_title="Data Structures & Strings",
        page_title="03. Data Structures (List · Dict · Harem) & Strings — Lustyx",
        description="Lustyx (.lx) List, Dict, Harem, and String fundamentals, 68 dedicated methods, and collar/uncollar locking.",
        lang="en",
    ),
    DocSpec(
        slug="04-oop",
        src_path=REPO_ROOT / "docs" / "en" / "04-oop.md",
        out_rel="en/docs/04-oop.html",
        nav_num="04",
        nav_title="OOP (Role & Contract)",
        page_title="04. Object-Oriented Programming (Role · Inheritance · Contract) — Lustyx",
        description="Lustyx (.lx) OOP guide: dom role, sub inheritance, contracts, exposed/intimate/locked visibility, and freeuse static members.",
        lang="en",
    ),
    DocSpec(
        slug="05-concurrency-and-safety",
        src_path=REPO_ROOT / "docs" / "en" / "05-concurrency-and-safety.md",
        out_rel="en/docs/05-concurrency-and-safety.html",
        nav_num="05",
        nav_title="Concurrency & Safety Limits",
        page_title="05. Concurrency (Cuffs · Partner · Orgy) & Safety Limits — Lustyx",
        description="Lustyx (.lx) concurrency (cuffs mutex, partner workers, orgy thread pool) and runtime safety limits (safewords).",
        lang="en",
    ),
    DocSpec(
        slug="06-modules-and-stdlib",
        src_path=REPO_ROOT / "docs" / "en" / "06-modules-and-stdlib.md",
        out_rel="en/docs/06-modules-and-stdlib.html",
        nav_num="06",
        nav_title="Modules & Standard Library",
        page_title="06. Modules (invite) & Standard Library — Lustyx",
        description="Lustyx (.lx) module system (invite / from ... invite) and 5 built-in standard modules (pleasure, afterglow, pillowtalk, smut, session).",
        lang="en",
    ),
    DocSpec(
        slug="07-errors-and-repl",
        src_path=REPO_ROOT / "docs" / "en" / "07-errors-and-repl.md",
        out_rel="en/docs/07-errors-and-repl.html",
        nav_num="07",
        nav_title="Error Reference & CLI / REPL",
        page_title="07. Error Reference (Scar) & CLI / REPL — Lustyx",
        description="Lustyx (.lx) 27-class custom exception hierarchy, NoAftercareWarning, CLI flags (--lang), and interactive REPL guide.",
        lang="en",
    ),
    DocSpec(
        slug="mascot",
        src_path=REPO_ROOT / "docs" / "en" / "mascot.md",
        out_rel="en/docs/mascot.html",
        nav_num=ICONS["star"],
        nav_title="Official Mascot (Erxe Alili)",
        page_title="Official Mascot — Erxe Alili — Lustyx",
        description="Profile, visual design, lore, and fan-work guidelines for Lustyx (.lx) official mascot Erxe Alili.",
        lang="en",
    ),
    DocSpec(
        slug="vscode-extension",
        src_path=REPO_ROOT / "lustyx-vscode" / "README.en.md",
        out_rel="en/docs/vscode-extension.html",
        nav_num="VS",
        nav_title="VS Code Extension",
        page_title="VS Code Extension Guide — Lustyx",
        description="Official Lustyx (.lx) VS Code extension: syntax highlighting, IntelliSense, real-time parser diagnostics, Quick Fixes, and one-click run.",
        lang="en",
    ),
    DocSpec(
        slug="AGENTS-users",
        src_path=REPO_ROOT / "docs" / "en" / "AGENTS-users.md",
        out_rel="en/docs/AGENTS-users.html",
        nav_num="AI",
        nav_title="AI Agent Guide",
        page_title="AI Agent Guide (Users) — Lustyx",
        description="Ruleset and /en/llms.txt reference for AI agents writing and verifying Lustyx (.lx) scripts via the global CLI.",
        lang="en",
    ),
]

DOWNLOAD_SPEC_EN = DocSpec(
    slug="download",
    src_path=REPO_ROOT / "web" / "build.py",
    out_rel="en/download.html",
    nav_num="DL",
    nav_title="Download",
    page_title="Download (.exe · CLI · VS Code · Android · AGENTS.md) — Lustyx",
    description="Download the Windows installer (.exe), standalone binaries for macOS/Linux, VS Code extension (.vsix), Android app (.apk), and AGENTS.md.",
    is_download=True,
    lang="en",
)

_KO_SPEC_BY_SLUG: Dict[str, DocSpec] = {d.slug: d for d in DOC_SPECS}


def _site_prefixes(doc: DocSpec) -> Tuple[str, str]:
    depth = doc.out_rel.count("/")
    root_prefix = "./" if depth == 0 else "../" * depth
    if doc.lang == "en":
        en_depth = depth - 1
        lang_root = "./" if en_depth <= 0 else "../" * en_depth
    else:
        lang_root = root_prefix
    return root_prefix, lang_root


