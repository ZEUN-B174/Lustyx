"""Project-wide metadata sync, VS Code manifest, and Web/Markdown link integrity tests."""

from __future__ import annotations

from html.parser import HTMLParser
import importlib.util
import json
import re
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from urllib.parse import unquote

REPO_ROOT = Path(__file__).resolve().parent.parent
WEB_DIR = REPO_ROOT / "web"
VSCODE_DIR = REPO_ROOT / "lustyx-vscode"

for p in (str(REPO_ROOT), str(WEB_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

import build as web_build  # noqa: E402
import lustyx  # noqa: E402
from lustyx import errors as ls_errors  # noqa: E402
from lustyx import interpreter as ls_interp  # noqa: E402
from lustyx import lexer as ls_lexer  # noqa: E402


def _parse_js_word_set(text: str, pattern: str) -> set[str]:
    m = re.search(pattern, text, re.S)
    assert m is not None, f"Pattern not found: {pattern}"
    return set(re.findall(r"['\"]([A-Za-z_][A-Za-z0-9_]*)['\"]", m.group(1)))


class _HtmlLinkCollector(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.ids: set[str] = set()
        self.refs: list[tuple[str, str, str]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        d = dict(attrs)
        if d.get("id"):
            self.ids.add(d["id"])  # type: ignore[arg-type]
        for attr in ("href", "src"):
            val = d.get(attr)
            if val:
                self.refs.append((tag, attr, val))


class TestProjectSync(unittest.TestCase):
    def test_five_way_language_metadata_sync(self) -> None:
        interp = ls_interp.Interpreter()
        py_keywords = set(ls_lexer.KEYWORDS)
        py_builtins = {
            k for k, cell in interp.builtins_env.cells.items() if isinstance(cell.value, lustyx.LustBuiltin)
        }
        py_types_and_errors = set(ls_errors.BUILTIN_TYPE_NAMES) | set(ls_errors.RUNTIME_ERROR_TYPES) | {
            "LustError",
            "LustSyntaxError",
        }
        py_stdlib = {
            name: set(mod.exports.keys())
            for name, mod in interp._module_cache.items()
            if name.startswith("std/")
        }

        # 1. web/build.py static highlighter
        web_kw = (
            web_build._KW_STRUCT
            | web_build._KW_FLOW
            | web_build._KW_DECL
            | web_build._KW_MOD
            | web_build._KW_OP
            | web_build._CONSTANTS
            | web_build._SELF_VARS
        )
        web_bi = web_build._IO_BUILTINS | web_build._CONC_BUILTINS
        self.assertEqual(web_kw, py_keywords)
        self.assertEqual(web_bi, py_builtins)
        self.assertEqual(set(web_build._TYPES), py_types_and_errors)

        # 2. web/src/playground/monaco-lustyx.js Monarch tokenizer
        monaco_src = (WEB_DIR / "src" / "playground" / "monaco-lustyx.js").read_text(encoding="utf-8")
        m_kw: set[str] = set()
        for key in (
            "structKeywords",
            "flowKeywords",
            "declKeywords",
            "modifierKeywords",
            "opKeywords",
            "constants",
            "selfVars",
        ):
            m_kw |= _parse_js_word_set(monaco_src, rf"{key}\s*:\s*\[([^\]]+)\]")
        m_bi = _parse_js_word_set(monaco_src, r"ioBuiltins\s*:\s*\[([^\]]+)\]") | _parse_js_word_set(
            monaco_src, r"concurrencyBuiltins\s*:\s*\[([^\]]+)\]"
        )
        m_types = _parse_js_word_set(monaco_src, r"types\s*:\s*\[([^\]]+)\]")
        m_methods = _parse_js_word_set(monaco_src, r"knownMethods\s*:\s*\[([^\]]+)\]")
        self.assertEqual(m_kw, py_keywords)
        self.assertEqual(m_bi, py_builtins)
        self.assertEqual(m_types, py_types_and_errors)
        self.assertEqual(m_methods, set(web_build._METHODS))

        # 3. lustyx-vscode/syntaxes/lustyx.tmLanguage.json
        tm = json.loads((VSCODE_DIR / "syntaxes" / "lustyx.tmLanguage.json").read_text(encoding="utf-8"))

        def _extract_tm(section: str, *, skip_magic: bool = False) -> set[str]:
            words: set[str] = set()
            for pat in tm["repository"][section]["patterns"]:
                if skip_magic and "magic" in pat["name"]:
                    continue
                m = re.search(r"\(([^)]+)\)", pat["match"])
                if m:
                    words.update(m.group(1).split("|"))
            return words

        self.assertEqual(_extract_tm("keywords"), py_keywords)
        self.assertEqual(_extract_tm("builtins"), py_builtins)
        self.assertEqual(_extract_tm("types"), py_types_and_errors)
        self.assertEqual(_extract_tm("methods", skip_magic=True), set(web_build._METHODS))

        # 4. lustyx-vscode/languageData.js stdlib + 86 runtime methods/properties
        ld_src = (VSCODE_DIR / "languageData.js").read_text(encoding="utf-8")
        for mod_name, py_exports in py_stdlib.items():
            m = re.search(rf"'{re.escape(mod_name)}'\s*:\s*\{{.*?members\s*:\s*\[(.*?)\]\s*,?\s*\}}", ld_src, re.S)
            self.assertIsNotNone(m, mod_name)
            js_members = set(re.findall(r"mth\(\s*'([^']+)'", m.group(1)))
            self.assertEqual(js_members, py_exports, mod_name)

        m_mbt = re.search(r"const METHODS_BY_TYPE = \{(.*?)\n\};", ld_src, re.S)
        m_collar = re.search(r"const COLLAR_METHODS = .*?\[(.*?)\];", ld_src, re.S)
        self.assertIsNotNone(m_mbt)
        self.assertIsNotNone(m_collar)
        collar_methods = set(re.findall(r"mth\(\s*'([^']+)'", m_collar.group(1)))

        setup_code = {
            "List": "touch x = [1, 2]",
            "Dict": 'touch x = {"a": 1}',
            "Harem": "touch x = harem([1, 2])",
            "String": 'touch x = "hello"',
            "Scar": 'touch x = dry\nbeg { spank "err" } punish (e) { x = e }',
            "Cuffs": "touch x = cuffs()",
            "Partner": "touch x = partner(one_night() -> 1)\nx.finish()",
            "Orgy": "touch x = orgy(1)\nx.finish()",
        }
        ld_callable: set[str] = set()
        for grp_m in re.finditer(r"(\w+)\s*:\s*\[(.*?)\n  \],", m_mbt.group(1), re.S):
            owner, body = grp_m.group(1), grp_m.group(2)
            members = set(re.findall(r"mth\(\s*'([^']+)'", body))
            if "COLLAR_METHODS" in body:
                members |= collar_methods
                ld_callable |= collar_methods
            for mm in re.finditer(r"mth\(\s*'([^']+)'[^)]*\)", body):
                if not mm.group(0).rstrip().endswith("true)"):
                    ld_callable.add(mm.group(1))
            for mem in sorted(members):
                it = ls_interp.Interpreter()
                it.run_source(setup_code[owner] + f"\ntouch _m = x.{mem}\n", interactive=True)

        self.assertEqual(ld_callable, set(web_build._METHODS))

    def test_vscode_manifest_and_js_module_connections(self) -> None:
        # All JSON and code-snippets files must be valid JSON
        for pat in ("*.json", "*.code-snippets"):
            for jf in REPO_ROOT.rglob(pat):
                if ".git" in jf.parts or "dist" in jf.parts:
                    continue
                json.loads(jf.read_text(encoding="utf-8-sig"))

        pkg_raw = (VSCODE_DIR / "package.json").read_text(encoding="utf-8")
        pkg = json.loads(pkg_raw)
        self.assertFalse(re.search(r"[가-힣]", pkg_raw), "package.json should localize strings via package.nls*.json")
        nls_en = json.loads((VSCODE_DIR / "package.nls.json").read_text(encoding="utf-8"))
        nls_ko = json.loads((VSCODE_DIR / "package.nls.ko.json").read_text(encoding="utf-8"))
        self.assertEqual(set(nls_en.keys()), set(nls_ko.keys()))
        nls_refs = set(re.findall(r"%([A-Za-z0-9_.-]+)%", pkg_raw))
        self.assertTrue(nls_refs, "package.json should reference package.nls.json keys")
        self.assertEqual(nls_refs, set(nls_en.keys()))
        snippets_raw = (VSCODE_DIR / "snippets" / "lustyx.code-snippets").read_text(encoding="utf-8")
        self.assertFalse(re.search(r"[가-힣]", snippets_raw), "lustyx.code-snippets descriptions should be in English")
        self.assertIsInstance(pkg.get("icon"), str)
        self.assertTrue(pkg["icon"].strip())
        pkg_paths = [pkg["main"], pkg["icon"]]
        for lang in pkg["contributes"]["languages"]:
            pkg_paths.append(lang["configuration"])
            pkg_paths.extend(lang.get("icon", {}).values())
        for g in pkg["contributes"]["grammars"]:
            pkg_paths.append(g["path"])
        for s in pkg["contributes"]["snippets"]:
            pkg_paths.append(s["path"])
        for t in pkg["contributes"]["themes"]:
            pkg_paths.append(t["path"])
        for rel in pkg_paths:
            self.assertTrue((VSCODE_DIR / rel).resolve().is_file(), rel)

        ext_src = (VSCODE_DIR / "extension.js").read_text(encoding="utf-8")
        pkg_cmds = {c["command"] for c in pkg["contributes"]["commands"]}
        reg_cmds = set(re.findall(r"registerCommand\(\s*['\"]([^'\"]+)['\"]", ext_src))
        self.assertEqual(pkg_cmds, reg_cmds)

        pkg_submenus = {s["id"] for s in pkg["contributes"].get("submenus", [])}
        for items in pkg["contributes"]["menus"].values():
            for it in items:
                if "command" in it:
                    self.assertIn(it["command"], pkg_cmds)
                else:
                    self.assertIn("submenu", it)
                    self.assertIn(it["submenu"], pkg_submenus)
                    self.assertIn(it["submenu"], pkg["contributes"]["menus"])
        for ev in pkg.get("activationEvents", []):
            if ev.startswith("onCommand:"):
                self.assertIn(ev.split(":", 1)[1], pkg_cmds)

        pkg_cfg = {k.removeprefix("lustyx.") for k in pkg["contributes"]["configuration"]["properties"]}
        ext_cfg = set(re.findall(r"config\.get\(\s*['\"]([^'\"]+)['\"]", ext_src))
        ext_cfg |= set(re.findall(r"cfg\.update\(\s*['\"]([^'\"]+)['\"]", ext_src))
        ext_cfg |= {k.removeprefix("lustyx.") for k in re.findall(r"affectsConfiguration\(\s*['\"]([^'\"]+)['\"]", ext_src)}
        self.assertEqual(ext_cfg, pkg_cfg)

        js_files = ["languageData.js", "parser.js", "analyzer.js", "runner.js", "extension.js"]
        exports_map: dict[str, set[str]] = {}
        for jf in js_files:
            src = (VSCODE_DIR / jf).read_text(encoding="utf-8")
            m = re.search(r"module\.exports\s*=\s*\{([^}]+)\}", src)
            exports_map[jf] = (
                {x.strip().split(":")[0].strip() for x in m.group(1).split(",") if x.strip()} if m else set()
            )
        for jf in js_files:
            src = (VSCODE_DIR / jf).read_text(encoding="utf-8")
            for m in re.finditer(r"const\s*\{([^}]+)\}\s*=\s*require\(\s*['\"](\./[^'\"]+)['\"]\s*\)", src):
                req_names = {x.strip().split(":")[0].strip() for x in m.group(1).split(",") if x.strip()}
                target = m.group(2).removeprefix("./")
                if not target.endswith(".js"):
                    target += ".js"
                self.assertTrue((VSCODE_DIR / target).is_file(), target)
                self.assertEqual(req_names - exports_map[target], set(), (jf, target))

        bundle_exports = exports_map["languageData.js"] | exports_map["parser.js"] | exports_map["analyzer.js"]
        monaco_src = (WEB_DIR / "src" / "playground" / "monaco-lustyx.js").read_text(encoding="utf-8")
        for prop in set(re.findall(r"\bLang\.([A-Za-z_][A-Za-z0-9_]*)", monaco_src)):
            self.assertIn(prop, bundle_exports)

    def test_vscode_vsix_builder_and_installers(self) -> None:
        builder_path = VSCODE_DIR / "build_vsix.py"
        self.assertTrue(builder_path.is_file())

        spec = importlib.util.spec_from_file_location("lustyx_build_vsix", builder_path)
        self.assertIsNotNone(spec)
        assert spec is not None and spec.loader is not None
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)

        pkg = json.loads((VSCODE_DIR / "package.json").read_text(encoding="utf-8"))
        with tempfile.TemporaryDirectory() as tmp:
            out_vsix = Path(tmp) / "lustyx-vscode.vsix"
            built = mod.build_vsix(source_dir=VSCODE_DIR, output_path=out_vsix)
            self.assertEqual(built, out_vsix.resolve())
            self.assertTrue(built.is_file())

            with zipfile.ZipFile(built, "r") as zf:
                names = set(zf.namelist())
                required = {
                    "[Content_Types].xml",
                    "extension.vsixmanifest",
                    "extension/package.json",
                    "extension/package.nls.json",
                    "extension/package.nls.ko.json",
                    "extension/README.en.md",
                    "extension/extension.js",
                    "extension/parser.js",
                    "extension/analyzer.js",
                    "extension/languageData.js",
                    "extension/runner.js",
                    "extension/py_launcher.py",
                    "extension/language-configuration.json",
                    "extension/syntaxes/lustyx.tmLanguage.json",
                    "extension/snippets/lustyx.code-snippets",
                    "extension/themes/alili-color-theme.json",
                    "extension/icons/lustyx-dark.svg",
                    "extension/icons/lustyx-light.svg",
                    "extension/icons/lustyx-icon.png",
                    "extension/README.md",
                    "extension/LICENSE",
                }
                self.assertEqual(required - names, set())
                for excluded in (
                    "extension/build_vsix.py",
                    "extension/install.ps1",
                    "extension/install.sh",
                    "extension/.vscodeignore",
                ):
                    self.assertNotIn(excluded, names)

                ct_root = ET.fromstring(zf.read("[Content_Types].xml"))
                ct_ns = "http://schemas.openxmlformats.org/package/2006/content-types"
                self.assertEqual(ct_root.tag, f"{{{ct_ns}}}Types")
                ct_exts = {
                    el.attrib["Extension"]: el.attrib["ContentType"]
                    for el in ct_root.findall(f"{{{ct_ns}}}Default")
                }
                for ext in ("vsixmanifest", "json", "js", "md", "svg", "png", "code-snippets"):
                    self.assertIn(ext, ct_exts)
                    self.assertFalse(ext.startswith("."))
                self.assertNotIn("", ct_exts)

                mf_root = ET.fromstring(zf.read("extension.vsixmanifest"))
                vsx_ns = "http://schemas.microsoft.com/developer/vsx-schema/2011"
                self.assertEqual(mf_root.tag, f"{{{vsx_ns}}}PackageManifest")
                identity = mf_root.find(f".//{{{vsx_ns}}}Identity")
                self.assertIsNotNone(identity)
                assert identity is not None
                self.assertEqual(identity.attrib["Id"], pkg["name"])
                self.assertEqual(identity.attrib["Publisher"], pkg["publisher"])
                self.assertEqual(identity.attrib["Version"], pkg["version"])

                target = mf_root.find(f".//{{{vsx_ns}}}InstallationTarget")
                self.assertIsNotNone(target)
                assert target is not None
                self.assertEqual(target.attrib["Id"], "Microsoft.VisualStudio.Code")

                manifest_asset = mf_root.find(
                    f".//{{{vsx_ns}}}Asset[@Type='Microsoft.VisualStudio.Code.Manifest']"
                )
                self.assertIsNotNone(manifest_asset)
                assert manifest_asset is not None
                self.assertEqual(manifest_asset.attrib["Path"], "extension/package.json")

                icon_asset = mf_root.find(
                    f".//{{{vsx_ns}}}Asset[@Type='Microsoft.VisualStudio.Services.Icons.Default']"
                )
                self.assertIsNotNone(icon_asset)
                assert icon_asset is not None
                self.assertEqual(icon_asset.attrib["Path"], "extension/icons/lustyx-icon.png")
                self.assertEqual(icon_asset.attrib.get("Addressable"), "true")

        ps1_path = VSCODE_DIR / "install.ps1"
        sh_path = VSCODE_DIR / "install.sh"
        self.assertTrue(ps1_path.is_file())
        self.assertTrue(sh_path.is_file())
        self.assertNotIn(b"\r\n", sh_path.read_bytes())

    def test_windows_installer_and_release_caching_config(self) -> None:
        iss_dir = REPO_ROOT / "installer" / "windows"
        iss_path = iss_dir / "lustyx.iss"
        cmd_path = iss_dir / "lustyx-run.cmd"
        self.assertTrue(iss_path.is_file())
        self.assertTrue(cmd_path.is_file())

        iss_raw = iss_path.read_bytes()
        self.assertTrue(iss_raw.startswith(b"\xef\xbb\xbf"), "lustyx.iss must have UTF-8 BOM for Inno Setup")
        iss_text = iss_raw.decode("utf-8-sig")
        self.assertRegex(iss_text, r"AppId=\{\{[0-9A-Fa-f-]+\}(?!\})")
        self.assertIn("WizardIsTaskSelected", iss_text)
        self.assertIn("[InstallDelete]", iss_text)
        self.assertIn(r'Name: "{localappdata}\Lustyx\cache"', iss_text)
        self.assertIn("CleanupLegacyScriptInstall", iss_text)
        self.assertIn("lustyx-file.ico", iss_text)
        self.assertLess(
            iss_text.index('Name: "english"'),
            iss_text.index('Name: "korean"'),
            "english must be first in [Languages] so third-language Windows falls back to English",
        )
        self.assertIn("https://zeun-b174.github.io/Lustyx/en/", iss_text)
        self.assertIn("LUSTYX_LANG", iss_text)
        self.assertIn('Parameters: "--lang en"', iss_text)
        self.assertNotIn("velvet_trial.lx", iss_text)
        self.assertNotIn("OpenSample", iss_text)
        self.assertNotIn(r"{app}\examples", iss_text)

        for key in ("LicenseFile=", "SetupIconFile="):
            m = re.search(rf"^{key}(.+)$", iss_text, re.M)
            self.assertIsNotNone(m, key)
            assert m is not None
            target = (iss_dir / m.group(1).strip().replace("\\", "/")).resolve()
            self.assertTrue(target.is_file(), f"{key}{m.group(1).strip()}")

        for m in re.finditer(r'^Source:\s*"([^"]+)"', iss_text, re.M):
            src = m.group(1)
            if src == "{#SourceExe}":
                continue
            target = (iss_dir / src.replace("\\", "/")).resolve()
            self.assertTrue(target.is_file(), f"Missing installer source file: {src}")

        cmd_raw = cmd_path.read_bytes()
        self.assertFalse(cmd_raw.startswith(b"\xef\xbb\xbf"), "lustyx-run.cmd must not have UTF-8 BOM")
        cmd_text = cmd_raw.decode("ascii")
        self.assertIn("lustyx.exe", cmd_text)
        self.assertIn("EnableDelayedExpansion", cmd_text)
        self.assertIn("!SCRIPT_NAME!", cmd_text)
        self.assertIn("endlocal", cmd_text)
        self.assertLess(cmd_text.index("endlocal"), cmd_text.index("lustyx.exe"))

        ps1_text = (REPO_ROOT / "install.ps1").read_text(encoding="utf-8-sig")
        self.assertIn("DoNotExpandEnvironmentNames", ps1_text)
        self.assertIn("ExpandString", ps1_text)
        self.assertIn(r"Programs\Lustyx\bin\lustyx.exe", ps1_text)
        self.assertIn("--lang en", ps1_text)
        self.assertIn("LUSTYX_LANG=en", ps1_text)
        sh_text = (REPO_ROOT / "install.sh").read_text(encoding="utf-8")
        self.assertIn("--lang en", sh_text)
        self.assertIn("LUSTYX_LANG=en", sh_text)

        release_raw = (REPO_ROOT / ".github" / "workflows" / "release.yml").read_bytes()
        self.assertNotIn(b"\r\n", release_raw, "release.yml must use LF line endings")
        release_text = release_raw.decode("utf-8")
        for needle in (
            "actions/cache@v4",
            "NUITKA_CACHE_DIR",
            "NUITKA_CACHE_DIR_DOWNLOADS",
            "CCACHE_DIR",
            "timeout-minutes:",
            "lustyx-setup-windows-x64",
            r"installer\windows\lustyx.iss",
            "### English",
            "### 한국어",
            "https://zeun-b174.github.io/Lustyx/en/",
            "--lang en --help",
        ):
            self.assertIn(needle, release_text, needle)
        self.assertNotIn("brew install ccache", release_text)

    def test_executable_and_mascot_icon_assets(self) -> None:
        import struct

        for ico_path in (
            REPO_ROOT / "assets" / "lustyx.ico",
            REPO_ROOT / "assets" / "lustyx-file.ico",
        ):
            self.assertTrue(ico_path.is_file(), str(ico_path))
            ico_data = ico_path.read_bytes()
            self.assertGreaterEqual(len(ico_data), 22)
            reserved, ico_type, count = struct.unpack_from("<HHH", ico_data, 0)
            self.assertEqual(reserved, 0)
            self.assertEqual(ico_type, 1)
            self.assertGreaterEqual(count, 4)

            png_sig = b"\x89PNG\r\n\x1a\n"
            has_256 = False
            for i in range(count):
                entry_off = 6 + i * 16
                w, h, _colors, _res, _planes, _bpp, size, offset = struct.unpack_from("<BBBBHHII", ico_data, entry_off)
                self.assertGreater(size, 0)
                self.assertLessEqual(offset + size, len(ico_data))
                self.assertTrue(ico_data[offset : offset + 8] == png_sig, f"{ico_path.name} frame {i} is not a PNG")
                if w == 0 and h == 0:
                    has_256 = True
            self.assertTrue(has_256, f"{ico_path.name} must include a 256x256 frame")

        release_yml = (REPO_ROOT / ".github" / "workflows" / "release.yml").read_text(encoding="utf-8")
        self.assertIn("--windows-icon-from-ico", release_yml)
        self.assertIn("lustyx.ico", release_yml)

        for png_path in (
            REPO_ROOT / "assets" / "erxe-alili-profile.png",
            VSCODE_DIR / "icons" / "lustyx-icon.png",
        ):
            self.assertTrue(png_path.is_file(), str(png_path))
            self.assertTrue(png_path.read_bytes().startswith(png_sig), str(png_path))

    def test_web_playground_dom_worker_and_markdown_links(self) -> None:
        pg_html = (WEB_DIR / "src" / "playground" / "index.html").read_text(encoding="utf-8")
        html_ids = set(re.findall(r'\bid="([^"]+)"', pg_html))
        app_src = (WEB_DIR / "src" / "playground" / "app.js").read_text(encoding="utf-8")
        for dom_id in set(re.findall(r"getElementById\(\s*['\"]([^'\"]+)['\"]\s*\)", app_src)):
            self.assertIn(dom_id, html_ids)

        builder_files = [WEB_DIR / "build.py", *sorted((WEB_DIR / "builder").glob("*.py"))]
        build_src = "\n".join(p.read_text(encoding="utf-8") for p in builder_files if p.is_file())
        docs_js = (WEB_DIR / "src" / "docs" / "docs.js").read_text(encoding="utf-8")
        build_ids = set(re.findall(r'\bid="([^"]+)"', build_src))
        for dom_id in set(re.findall(r"getElementById\(\s*['\"]([^'\"]+)['\"]\s*\)", docs_js)):
            self.assertIn(dom_id, build_ids)

        worker_src = (WEB_DIR / "src" / "playground" / "worker.js").read_text(encoding="utf-8")
        app_sends = set(re.findall(r"worker\.postMessage\(\{\s*type:\s*'([^']+)'", app_src))
        worker_handles = set(re.findall(r"msg\.type\s*===\s*'([^']+)'", worker_src))
        self.assertEqual(app_sends, worker_handles)

        worker_sends = set(re.findall(r"self\.postMessage\(\{\s*(?:\n\s*)?type:\s*'([^']+)'", worker_src))
        app_handles = set(re.findall(r"msg\.type\s*===\s*'([^']+)'", app_src))
        self.assertEqual(worker_sends, app_handles)

        m = re.search(r"LUSTYX_FILES\s*=\s*\[([^\]]+)\]", worker_src)
        self.assertIsNotNone(m)
        worker_py = set(re.findall(r"['\"]([^'\"]+)['\"]", m.group(1)))
        actual_py = {p.name for p in (REPO_ROOT / "lustyx").glob("*.py")}
        self.assertEqual(worker_py, actual_py)

        # Markdown links & built HTML links/anchors
        md_files = [
            REPO_ROOT / "README.md",
            REPO_ROOT / "AGENTS.md",
            VSCODE_DIR / "README.md",
            *sorted((REPO_ROOT / "docs").glob("*.md")),
        ]
        for mdf in md_files:
            in_fence = False
            for line in mdf.read_text(encoding="utf-8-sig").splitlines():
                if line.strip().startswith("```"):
                    in_fence = not in_fence
                    continue
                if in_fence:
                    continue
                cleaned = re.sub(r"`[^`]+`", "", line)
                for match in re.finditer(r"!?\[([^\]]*)\]\(([^)]+)\)", cleaned):
                    href = match.group(2).strip()
                    if href.startswith(("http://", "https://", "mailto:")):
                        continue
                    path_part, _, _ = href.partition("#")
                    if path_part:
                        target = (mdf.parent / unquote(path_part)).resolve()
                        self.assertTrue(target.exists(), f"{mdf.name} -> {href}")

        with tempfile.TemporaryDirectory() as tmp:
            dist = web_build.build_site(Path(tmp).resolve(), quiet=True).resolve()
            manifest = json.loads((dist / "playground" / "runtime" / "manifest.json").read_text(encoding="utf-8"))
            self.assertEqual(manifest["version"], lustyx.__version__)
            self.assertEqual(set(manifest["files"]), actual_py)

            page_ids: dict[Path, set[str]] = {}
            page_refs: dict[Path, list[tuple[str, str, str]]] = {}
            for hf in sorted(dist.rglob("*.html")):
                collector = _HtmlLinkCollector()
                collector.feed(hf.read_text(encoding="utf-8"))
                page_ids[hf.resolve()] = collector.ids
                page_refs[hf.resolve()] = collector.refs

            for hf, refs in page_refs.items():
                for _, _, val in refs:
                    if val.startswith(("http://", "https://", "mailto:", "data:", "javascript:")):
                        continue
                    no_frag, has_frag, frag = val.partition("#")
                    path_part, _, _ = no_frag.partition("?")
                    target = hf if not path_part else (hf.parent / unquote(path_part)).resolve()
                    self.assertTrue(target.exists(), f"{hf.relative_to(dist)} -> {val}")
                    if has_frag and frag and target in page_ids:
                        self.assertIn(unquote(frag), page_ids[target], f"{hf.relative_to(dist)} -> {val}")

            for entry in json.loads((dist / "search-index.json").read_text(encoding="utf-8")):
                path_part, has_frag, frag = entry["url"].partition("#")
                target = (dist / path_part).resolve()
                self.assertTrue(target.is_file(), entry["url"])
                if has_frag and frag and target in page_ids:
                    self.assertIn(frag, page_ids[target], entry["url"])


if __name__ == "__main__":
    unittest.main()
