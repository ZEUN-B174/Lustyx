"""Project-wide metadata sync, VS Code manifest, and Web/Markdown link integrity tests."""

from __future__ import annotations

import ast
import builtins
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

        # 0. lustyx/spec.py SSOT matches Python runtime
        from lustyx import spec as ls_spec

        self.assertEqual(set(ls_spec.ALL_KEYWORDS), py_keywords)
        self.assertEqual(set(ls_spec.ALL_BUILTINS), py_builtins)
        self.assertEqual(set(ls_spec.BUILTIN_TYPE_NAMES) | set(ls_spec.ALL_ERROR_NAMES), py_types_and_errors)

        # 0b. Generated JS spec.js and TextMate tmLanguage.json match lustyx/spec.py
        tools_dir = str(REPO_ROOT / "tools")
        if tools_dir not in sys.path:
            sys.path.insert(0, tools_dir)
        import sync_spec

        self.assertEqual(sync_spec.check_sync(), [], "Run `python tools/sync_spec.py` to fix spec drift")

        import shutil
        import subprocess

        node = shutil.which("node")
        if node is not None:
            proc = subprocess.run(
                [node, "-e", "console.log(JSON.stringify(require('./lustyx-vscode/src/spec.js').TOKEN_GROUPS))"],
                cwd=REPO_ROOT,
                capture_output=True,
                text=True,
                check=True,
            )
            js_tg = json.loads(proc.stdout)
            expected_tg = {k: list(v) for k, v in ls_spec.TOKEN_GROUPS.items()}
            self.assertEqual(js_tg, expected_tg)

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

        # 2. web/src/playground/monaco-lustyx.js consumes Lang.TOKEN_GROUPS (no hardcoded token arrays)
        monaco_src = (WEB_DIR / "src" / "playground" / "monaco-lustyx.js").read_text(encoding="utf-8")
        self.assertIn("Lang.TOKEN_GROUPS", monaco_src)
        for key in (
            "structKeywords",
            "flowKeywords",
            "declKeywords",
            "modifierKeywords",
            "opKeywords",
            "constants",
            "selfVars",
            "ioBuiltins",
            "concurrencyBuiltins",
            "magicMethods",
            "knownMethods",
        ):
            self.assertRegex(monaco_src, rf"{key}\s*:\s*\[\.\.\.\(tg\.{key}\s*\|\|\s*\[\]\)\]")
        self.assertRegex(monaco_src, r"types\s*:\s*\[\.\.\.\(tg\.types\s*\|\|\s*\[\]\),\s*\.\.\.\(tg\.errorTypes\s*\|\|\s*\[\]\)\]")

        # 3. lustyx-vscode/syntaxes/lustyx.tmLanguage.json
        tm = json.loads((VSCODE_DIR / "syntaxes" / "lustyx.tmLanguage.json").read_text(encoding="utf-8"))

        def _extract_tm(section: str, *, skip_magic: bool = False) -> set[str]:
            words: set[str] = set()
            for pat in tm["repository"][section]["patterns"]:
                if skip_magic and "magic" in pat["name"]:
                    continue
                m = re.search(r"\((?!\?)([^)]+)\)", pat["match"])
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
        m_str = re.search(r"const STRING_METHODS = .*?\[(.*?)\];", ld_src, re.S)
        self.assertIsNotNone(m_mbt)
        self.assertIsNotNone(m_collar)
        self.assertIsNotNone(m_str)
        collar_methods = set(re.findall(r"mth\(\s*'([^']+)'", m_collar.group(1)))
        string_methods = set(re.findall(r"mth\(\s*'([^']+)'", m_str.group(1)))

        setup_code = {
            "List": "touch x = [1, 2]",
            "Dict": 'touch x = {"a": 1}',
            "Harem": "touch x = harem([1, 2])",
            "String": 'touch x = "hello"',
            "Scar": 'touch x = dry\nbeg { spank "err" } punish (e) { x = e }',
            "Cuffs": "touch x = cuffs()",
            "Partner": "touch x = partner(() -> 1)\nx.finish()",
            "Orgy": "touch x = orgy(1)\nx.finish()",
        }
        ld_callable: set[str] = set()
        for grp_m in re.finditer(r"(\w+)\s*:\s*\[(.*?)\n  \],", m_mbt.group(1), re.S):
            owner, body = grp_m.group(1), grp_m.group(2)
            members = set(re.findall(r"mth\(\s*'([^']+)'", body))
            if "COLLAR_METHODS" in body:
                members |= collar_methods
                ld_callable |= collar_methods
            if "STRING_METHODS" in body:
                members |= string_methods
                ld_callable |= string_methods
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
        self.assertEqual(pkg["contributes"].get("snippets", []), [], "static contributes.snippets must be omitted so snippets stay context-aware")
        self.assertTrue((VSCODE_DIR / "src" / "snippets.js").is_file(), "src/snippets.js must exist")
        self.assertIsInstance(pkg.get("icon"), str)
        self.assertTrue(pkg["icon"].strip())
        pkg_paths = [pkg["main"], pkg["icon"]]
        for lang in pkg["contributes"]["languages"]:
            pkg_paths.append(lang["configuration"])
            pkg_paths.extend(lang.get("icon", {}).values())
        for g in pkg["contributes"]["grammars"]:
            pkg_paths.append(g["path"])
        for t in pkg["contributes"]["themes"]:
            pkg_paths.append(t["path"])
        themes_by_label = {t["label"]: t for t in pkg["contributes"]["themes"]}
        self.assertIn("Alili Dark (Lustyx)", themes_by_label)
        self.assertIn("Alili Light (Lustyx)", themes_by_label)
        self.assertEqual(themes_by_label["Alili Dark (Lustyx)"]["uiTheme"], "vs-dark")
        self.assertEqual(themes_by_label["Alili Light (Lustyx)"]["uiTheme"], "vs")
        dark_theme = json.loads((VSCODE_DIR / "themes" / "alili-color-theme.json").read_text(encoding="utf-8"))
        light_theme = json.loads((VSCODE_DIR / "themes" / "alili-light-color-theme.json").read_text(encoding="utf-8"))
        self.assertEqual(dark_theme["type"], "dark")
        self.assertEqual(light_theme["type"], "light")
        self.assertEqual(light_theme["colors"]["editor.background"], "#F5EFFA")
        for rel in pkg_paths:
            self.assertTrue((VSCODE_DIR / rel).resolve().is_file(), rel)

        ext_src = (VSCODE_DIR / "extension.js").read_text(encoding="utf-8")
        ext_all_src = "\n".join(
            p.read_text(encoding="utf-8")
            for p in [VSCODE_DIR / "extension.js", *sorted((VSCODE_DIR / "src").glob("*.js"))]
        )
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
        ext_cfg = set(re.findall(r"config\.get\(\s*['\"]([^'\"]+)['\"]", ext_all_src))
        ext_cfg |= set(re.findall(r"cfg\.update\(\s*['\"]([^'\"]+)['\"]", ext_all_src))
        ext_cfg |= {k.removeprefix("lustyx.") for k in re.findall(r"affectsConfiguration\(\s*['\"]([^'\"]+)['\"]", ext_all_src)}
        self.assertEqual(ext_cfg, pkg_cfg)

        js_paths = sorted(
            [p for p in VSCODE_DIR.glob("*.js")] + [p for p in (VSCODE_DIR / "src").glob("*.js")]
        )
        js_rel_files = [p.relative_to(VSCODE_DIR).as_posix() for p in js_paths]
        exports_map: dict[str, set[str]] = {}
        for p, rel in zip(js_paths, js_rel_files):
            src = p.read_text(encoding="utf-8")
            m = re.search(r"module\.exports\s*=\s*\{([^}]+)\}", src)
            exports_map[rel] = (
                {x.strip().split(":")[0].strip() for x in m.group(1).split(",") if x.strip()} if m else set()
            )
        for p, rel in zip(js_paths, js_rel_files):
            src = p.read_text(encoding="utf-8")
            for m in re.finditer(r"const\s*\{([^}]+)\}\s*=\s*require\(\s*['\"](\.\.?/[^'\"]+)['\"]\s*\)", src):
                req_names = {x.strip().split(":")[0].strip() for x in m.group(1).split(",") if x.strip()}
                target_path = (p.parent / m.group(2)).resolve()
                if target_path.suffix != ".js":
                    target_path = target_path.with_suffix(".js")
                self.assertTrue(target_path.is_file(), (rel, m.group(2)))
                target_rel = target_path.relative_to(VSCODE_DIR.resolve()).as_posix()
                self.assertEqual(req_names - exports_map[target_rel], set(), (rel, target_rel))

        bundle_exports = (
            exports_map["languageData.js"]
            | exports_map["parser.js"]
            | exports_map["analyzer.js"]
            | exports_map["intellisense.js"]
        )
        monaco_src = (WEB_DIR / "src" / "playground" / "monaco-lustyx.js").read_text(encoding="utf-8")
        for prop in set(re.findall(r"\bLang\.([A-Za-z_][A-Za-z0-9_]*)", monaco_src)):
            self.assertIn(prop, bundle_exports)

    def test_vscode_call_specs_parity_with_python_runtime(self) -> None:
        """Ensure lustyx-vscode/src/calls.js covers all runtime builtins, stdlib members, and type methods."""
        import shutil
        import subprocess

        node = shutil.which("node")
        if node is None:
            self.skipTest("node not installed")

        js_script = (
            "const c = require('./lustyx-vscode/src/calls.js');"
            "const dump = (map) => Object.fromEntries(Object.entries(map).map(([k, s]) => "
            "[k, s.nonCallable ? {nonCallable: true} : {kind: s.kind, minPos: s.minPos, maxPos: Number.isFinite(s.maxPos) ? s.maxPos : null, "
            "allowKw: s.allowKw, allowAnyKw: s.allowAnyKw, params: s.params}]));"
            "console.log(JSON.stringify({"
            "builtins: dump(c.BUILTIN_CALL_SPECS),"
            "methods: Object.fromEntries(Object.entries(c.METHOD_CALL_SPECS).map(([t, m]) => [t, dump(m)])),"
            "stdlib: Object.fromEntries(Object.entries(c.STDLIB_CALL_SPECS).map(([m, s]) => [m, dump(s)]))"
            "}));"
        )
        proc = subprocess.run(
            [node, "-e", js_script],
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
            check=True,
        )
        js_specs = json.loads(proc.stdout)

        import inspect
        interp = ls_interp.Interpreter()

        def _check_sig_parity(py_val: object, js_spec: dict, label: str) -> None:
            if not isinstance(py_val, lustyx.LustBuiltin):
                self.assertTrue(js_spec.get("nonCallable"), f"{label} should be marked nonCallable")
                return
            self.assertFalse(js_spec.get("nonCallable"), f"{label} should be callable")
            sig = py_val.signature
            if sig is None:
                return
            py_params = list(sig.parameters.values())
            has_var_pos = any(p.kind == inspect.Parameter.VAR_POSITIONAL for p in py_params)
            has_var_kw = any(p.kind == inspect.Parameter.VAR_KEYWORD for p in py_params)
            if has_var_pos or has_var_kw:
                return
            expected_names = [p.name for p in py_params]
            expected_defaults = [p.default is not inspect.Parameter.empty for p in py_params]
            js_params = js_spec["params"]
            self.assertEqual([p["name"] for p in js_params], expected_names, f"{label} param names mismatch")
            self.assertEqual([p["hasDefault"] for p in js_params], expected_defaults, f"{label} defaults mismatch")

        # 1. Builtins
        py_builtins = {
            k: cell.value for k, cell in interp.builtins_env.cells.items() if isinstance(cell.value, lustyx.LustBuiltin)
        }
        self.assertEqual(set(js_specs["builtins"].keys()), set(py_builtins.keys()))
        for name, b_val in py_builtins.items():
            _check_sig_parity(b_val, js_specs["builtins"][name], f"builtin.{name}")

        # 2. Stdlib modules
        py_stdlib = {
            name: mod.exports for name, mod in interp._module_cache.items() if name.startswith("std/")
        }
        self.assertEqual(set(js_specs["stdlib"].keys()), set(py_stdlib.keys()))
        for mod_name, exports in py_stdlib.items():
            self.assertEqual(set(js_specs["stdlib"][mod_name].keys()), set(exports.keys()), mod_name)
            for mem_name, mem_val in exports.items():
                _check_sig_parity(mem_val, js_specs["stdlib"][mod_name][mem_name], f"{mod_name}.{mem_name}")

        # 3. Builtin type methods & properties
        samples = {
            "List": interp.run_source("[1, 2]", interactive=True),
            "Dict": interp.run_source("{1: 2}", interactive=True),
            "Harem": interp.run_source("harem([1])", interactive=True),
            "String": "hi",
            "Scar": interp.run_source('touch _scar; beg { spank "x" } punish (e) { _scar = e }; _scar', interactive=True),
            "Cuffs": interp.run_source("cuffs()", interactive=True),
            "Partner": interp.run_source("partner(() -> 1)", interactive=True),
            "Orgy": interp.run_source("orgy(1)", interactive=True),
        }
        self.assertEqual(set(js_specs["methods"].keys()), set(samples.keys()))
        for type_name, obj in samples.items():
            for attr, spec in js_specs["methods"][type_name].items():
                member = interp._eval_member(obj, attr, 1)
                _check_sig_parity(member, spec, f"{type_name}.{attr}")

    def test_js_sources_valid_syntax(self) -> None:
        """Guardrail: ensure all JS files under web/src and lustyx-vscode pass node --check."""
        import shutil
        import subprocess

        node = shutil.which("node")
        if node is None:
            self.skipTest("node not installed")

        js_files = sorted(
            [
                *(WEB_DIR / "src").rglob("*.js"),
                *VSCODE_DIR.rglob("*.js"),
            ]
        )
        bundle = WEB_DIR / "dist" / "playground" / "vendor" / "lustyx-lang.js"
        if bundle.is_file():
            js_files.append(bundle)

        for jf in js_files:
            if "node_modules" in jf.parts:
                continue
            proc = subprocess.run(
                [node, "--check", str(jf)],
                capture_output=True,
                text=True,
            )
            self.assertEqual(proc.returncode, 0, f"JS syntax error in {jf}:\n{proc.stderr}")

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
                    "extension/intellisense.js",
                    "extension/languageData.js",
                    "extension/runner.js",
                    "extension/src/lexer.js",
                    "extension/src/spec.js",
                    "extension/src/text.js",
                    "extension/src/snippets.js",
                    "extension/src/symbols.js",
                    "extension/src/calls.js",
                    "extension/src/state.js",
                    "extension/src/providers.js",
                    "extension/src/commands.js",
                    "extension/py_launcher.py",
                    "extension/language-configuration.json",
                    "extension/syntaxes/lustyx.tmLanguage.json",
                    "extension/themes/alili-color-theme.json",
                    "extension/themes/alili-light-color-theme.json",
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
                for ext in ("vsixmanifest", "json", "js", "md", "svg", "png"):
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

        vsc_ps1 = ps1_path.read_text(encoding="utf-8-sig")
        self.assertIn("$__prevErrorActionPreference", vsc_ps1)
        self.assertIn("$__prevProgressPreference", vsc_ps1)
        self.assertIn("$ProgressPreference = 'SilentlyContinue'", vsc_ps1)
        self.assertIn("sys.version_info[0] >= 3", vsc_ps1)
        self.assertIn("-not [string]::IsNullOrWhiteSpace($cmd.Source)", vsc_ps1)
        self.assertIn("$prevPyProbePref = $ErrorActionPreference", vsc_ps1)

        # Verify dynamic extensionKind in build_vsix.py
        manifest_default = mod._render_vsix_manifest(pkg, ["package.json", "LICENSE", "README.md"])
        self.assertIn('Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="ui,workspace"', manifest_default)
        manifest_custom = mod._render_vsix_manifest({**pkg, "extensionKind": ["workspace"]}, ["package.json"])
        self.assertIn('Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="workspace"', manifest_custom)

    def test_windows_installer_and_release_caching_config(self) -> None:
        iss_dir = REPO_ROOT / "installer" / "windows"
        iss_path = iss_dir / "lustyx.iss"
        cmd_path = iss_dir / "lustyx-run.cmd"
        self.assertTrue(iss_path.is_file())
        self.assertTrue(cmd_path.is_file())

        iss_raw = iss_path.read_bytes()
        self.assertTrue(iss_raw.startswith(b"\xef\xbb\xbf"), "lustyx.iss must have UTF-8 BOM for Inno Setup")
        self.assertIn(b"\r\n", iss_raw, "lustyx.iss must use CRLF line endings")
        self.assertNotIn(b"\n", iss_raw.replace(b"\r\n", b""), "lustyx.iss must not contain bare LF line endings")
        iss_text = iss_raw.decode("utf-8-sig")
        self.assertRegex(iss_text, r"AppId=\{\{[0-9A-Fa-f-]+\}(?!\})")
        self.assertIn("WizardIsTaskSelected", iss_text)
        self.assertIn("CloseApplications=yes", iss_text)
        self.assertIn("CloseApplicationsFilter=*.exe,*.dll,*.pyd", iss_text)
        self.assertIn('Source: "{#SourceDistDir}\\*"', iss_text)
        self.assertIn("[InstallDelete]", iss_text)
        self.assertIn(r'Name: "{localappdata}\Lustyx\cache"', iss_text)
        self.assertIn(r'Type: files; Name: "{app}\bin\*.dll"', iss_text)
        self.assertIn(r'Type: files; Name: "{app}\bin\*.pyd"', iss_text)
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
        self.assertNotIn("trial.lx", iss_text)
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
            if src == r"{#SourceDistDir}\*":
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
        self.assertIn("$__prevErrorActionPreference", ps1_text)
        self.assertIn("$__prevProgressPreference", ps1_text)
        self.assertIn("$ProgressPreference = 'SilentlyContinue'", ps1_text)
        self.assertIn(".lustyx.exe.tmp.", ps1_text)
        self.assertIn("Resolve-LustyxLang -Raw $Lang -Explicit:$LangExplicit", ps1_text)

        sh_raw = (REPO_ROOT / "install.sh").read_bytes()
        self.assertNotIn(b"\r\n", sh_raw, "install.sh must use LF line endings")
        sh_text = sh_raw.decode("utf-8")
        self.assertIn("--lang en", sh_text)
        self.assertIn("LUSTYX_LANG=en", sh_text)
        self.assertIn("^[[:space:]]*(export[[:space:]]+LUSTYX_LANG=", sh_text)
        self.assertIn('TMP_DEST="$(mktemp "$INSTALL_DIR/.lustyx.tmp.XXXXXX")"', sh_text)
        self.assertIn("glibc 2.35+", sh_text)

        # Inno Setup ownership/uninstall isolation & .lx cleanup checks
        self.assertIn("uninsdeletevalue uninsdeletekeyifempty", iss_text)
        self.assertIn('Type: dirifempty; Name: "{localappdata}\\Lustyx"', iss_text)
        self.assertIn("procedure CleanupWizardInstallLanguage;", iss_text)
        self.assertIn("procedure CleanupLegacyScriptLang;", iss_text)
        self.assertIn("procedure RemoveLxFileAssociation;", iss_text)
        self.assertIn("HasExisting and (not IsAdminInstallMode) and RegQueryStringValue", iss_text)
        uninst_idx = iss_text.index("procedure CurUninstallStepChanged")
        uninst_body = iss_text[uninst_idx:]
        self.assertIn("CleanupWizardInstallLanguage;", uninst_body)
        self.assertNotIn("CleanupLegacyScriptLang", uninst_body)

        release_raw = (REPO_ROOT / ".github" / "workflows" / "release.yml").read_bytes()
        self.assertFalse(release_raw.startswith(b"\xef\xbb\xbf"), "release.yml must not have UTF-8 BOM")
        self.assertNotIn(b"\r\n", release_raw, "release.yml must use LF line endings")
        release_text = release_raw.decode("utf-8")
        for needle in (
            "actions/cache@v4",
            "NUITKA_CACHE_DIR",
            "NUITKA_CACHE_DIR_DOWNLOADS",
            "CCACHE_DIR",
            "timeout-minutes:",
            "--standalone",
            "dist-standalone",
            "/DSourceDistDir=",
            "lustyx-setup-windows-x64",
            r"installer\windows\lustyx.iss",
            "### English",
            "### 한국어",
            "https://zeun-b174.github.io/Lustyx/en/",
            "--lang en --help",
            "Verify release version parity",
            "ubuntu-22.04",
            "ubuntu-22.04-arm",
            "glibc 2.35+",
            "#### 포함 파일",
            "| VS Code Extension | All platforms | `lustyx-vscode.vsix` |",
            "| Android (App) | ARM64 / x86_64 (Android 7.0+ APK) | `lustyx-android.apk` |",
            "| Checksums | SHA-256 for all assets | `SHA256SUMS.txt` |",
        ):
            self.assertIn(needle, release_text, needle)
        standalone_step_start = release_text.index("Build Windows standalone bundle (for Setup Wizard)")
        standalone_step_end = release_text.index("Build Windows installer wizard (Inno Setup)")
        standalone_step_body = release_text[standalone_step_start:standalone_step_end]
        self.assertNotIn("--output-filename", standalone_step_body, "Nuitka --standalone rejects --output-filename")
        self.assertNotIn("brew install ccache", release_text)
        self.assertNotIn("ubuntu-24.04-arm", release_text)

        # Linux self-extracting .run Setup Wizard checks
        linux_dir = REPO_ROOT / "installer" / "linux"
        for fname in ("wizard.sh", "uninstall.sh", "lustyx-run.sh", "build_installer.py"):
            fpath = linux_dir / fname
            self.assertTrue(fpath.is_file(), str(fpath))
            raw = fpath.read_bytes()
            self.assertFalse(raw.startswith(b"\xef\xbb\xbf"), f"{fname} must not have UTF-8 BOM")
            if fname.endswith(".sh"):
                self.assertNotIn(b"\r\n", raw, f"{fname} must use LF line endings")

        for needle in (
            "Build Linux standalone bundle (for Setup Wizard)",
            "Build Linux installer wizard (.run)",
            "lustyx-setup-linux-x64.run",
            "lustyx-setup-linux-arm64.run",
            "installer/linux/build_installer.py",
        ):
            self.assertIn(needle, release_text, needle)
        linux_standalone_start = release_text.index("Build Linux standalone bundle (for Setup Wizard)")
        linux_standalone_end = release_text.index("Build Linux installer wizard (.run)")
        linux_standalone_body = release_text[linux_standalone_start:linux_standalone_end]
        self.assertNotIn("--output-filename", linux_standalone_body, "Nuitka --standalone rejects --output-filename")

        ci_raw = (REPO_ROOT / ".github" / "workflows" / "ci.yml").read_bytes()
        self.assertNotIn(b"\r\n", ci_raw, "ci.yml must use LF line endings")
        ci_text = ci_raw.decode("utf-8")
        self.assertIn("node --check lustyx-vscode/src/calls.js", ci_text)
        self.assertIn("node --check lustyx-vscode/src/spec.js", ci_text)
        self.assertIn("python tools/sync_spec.py --check", ci_text)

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

        # Markdown links & built HTML links/anchors (Korean + English docs)
        md_files = [
            REPO_ROOT / "README.md",
            REPO_ROOT / "README.en.md",
            REPO_ROOT / "AGENTS.md",
            VSCODE_DIR / "README.md",
            VSCODE_DIR / "README.en.md",
            *sorted((REPO_ROOT / "docs").glob("*.md")),
            *sorted((REPO_ROOT / "docs" / "en").glob("*.md")),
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

            for idx_name in ("search-index.json", "en/search-index.json"):
                base_dir = dist / "en" if idx_name.startswith("en/") else dist
                for entry in json.loads((dist / idx_name).read_text(encoding="utf-8")):
                    path_part, has_frag, frag = entry["url"].partition("#")
                    target = (base_dir / path_part).resolve()
                    self.assertTrue(target.is_file(), f"{idx_name}: {entry['url']}")
                    if has_frag and frag and target in page_ids:
                        self.assertIn(frag, page_ids[target], f"{idx_name}: {entry['url']}")

    def test_python_sources_no_undefined_names(self) -> None:
        """AST guardrail: catch missing imports/undefined names even in unexecuted branches."""
        targets: list[Path] = []
        targets.extend(sorted((REPO_ROOT / "lustyx").glob("*.py")))
        for py in sorted((REPO_ROOT / "web").rglob("*.py")):
            if "dist" not in py.relative_to(REPO_ROOT / "web").parts and "__pycache__" not in py.parts:
                targets.append(py)
        for extra in (VSCODE_DIR / "build_vsix.py", VSCODE_DIR / "py_launcher.py"):
            if extra.is_file():
                targets.append(extra)

        builtin_names = set(dir(builtins)) | {
            "__name__", "__file__", "__doc__", "__package__", "__spec__",
            "__all__", "__annotations__", "__path__", "__builtins__", "__cached__", "__loader__",
        }

        def _is_type_checking_test(node: ast.expr) -> bool:
            if isinstance(node, ast.Name) and node.id == "TYPE_CHECKING":
                return True
            if isinstance(node, ast.Attribute) and node.attr == "TYPE_CHECKING":
                return True
            return False

        def _target_names(node: ast.AST) -> set[str]:
            out: set[str] = set()
            if isinstance(node, ast.Name):
                out.add(node.id)
            elif isinstance(node, (ast.Tuple, ast.List)):
                for elt in node.elts:
                    out |= _target_names(elt)
            elif isinstance(node, ast.Starred):
                out |= _target_names(node.value)
            return out

        def _pattern_names(pat: ast.pattern) -> set[str]:
            out: set[str] = set()
            if isinstance(pat, ast.MatchAs):
                if pat.name:
                    out.add(pat.name)
                if pat.pattern is not None:
                    out |= _pattern_names(pat.pattern)
            elif isinstance(pat, ast.MatchStar):
                if pat.name:
                    out.add(pat.name)
            elif isinstance(pat, ast.MatchMapping):
                if pat.rest:
                    out.add(pat.rest)
                for p in pat.patterns:
                    out |= _pattern_names(p)
            elif isinstance(pat, ast.MatchSequence):
                for p in pat.patterns:
                    out |= _pattern_names(p)
            elif isinstance(pat, ast.MatchClass):
                for p in pat.patterns:
                    out |= _pattern_names(p)
                for p in pat.kwd_patterns:
                    out |= _pattern_names(p)
            elif isinstance(pat, ast.MatchOr):
                for p in pat.patterns:
                    out |= _pattern_names(p)
            return out

        def _collect_defs(stmts: list[ast.stmt], *, into_tc: bool = False) -> tuple[set[str], set[str], set[str]]:
            defs: set[str] = set()
            tc_defs: set[str] = set()
            nonlocals: set[str] = set()

            def _add(name: str, is_tc: bool) -> None:
                if is_tc:
                    tc_defs.add(name)
                else:
                    defs.add(name)

            def _walk_body(body: list[ast.stmt], is_tc: bool) -> None:
                for stmt in body:
                    if isinstance(stmt, ast.If) and _is_type_checking_test(stmt.test):
                        _walk_body(stmt.body, True)
                        _walk_body(stmt.orelse, is_tc)
                        continue
                    if isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                        _add(stmt.name, is_tc)
                        continue
                    if isinstance(stmt, ast.Import):
                        for alias in stmt.names:
                            bound = alias.asname or alias.name.split(".", 1)[0]
                            _add(bound, is_tc)
                    elif isinstance(stmt, ast.ImportFrom):
                        for alias in stmt.names:
                            if alias.name != "*":
                                _add(alias.asname or alias.name, is_tc)
                    elif isinstance(stmt, ast.Assign):
                        for tgt in stmt.targets:
                            for n in _target_names(tgt):
                                _add(n, is_tc)
                    elif isinstance(stmt, ast.AnnAssign):
                        for n in _target_names(stmt.target):
                            _add(n, is_tc)
                    elif isinstance(stmt, ast.AugAssign):
                        for n in _target_names(stmt.target):
                            _add(n, is_tc)
                    elif isinstance(stmt, (ast.For, ast.AsyncFor)):
                        for n in _target_names(stmt.target):
                            _add(n, is_tc)
                        _walk_body(stmt.body, is_tc)
                        _walk_body(stmt.orelse, is_tc)
                    elif isinstance(stmt, (ast.With, ast.AsyncWith)):
                        for item in stmt.items:
                            if item.optional_vars is not None:
                                for n in _target_names(item.optional_vars):
                                    _add(n, is_tc)
                        _walk_body(stmt.body, is_tc)
                    elif isinstance(stmt, ast.If):
                        _walk_body(stmt.body, is_tc)
                        _walk_body(stmt.orelse, is_tc)
                    elif isinstance(stmt, ast.While):
                        _walk_body(stmt.body, is_tc)
                        _walk_body(stmt.orelse, is_tc)
                    elif isinstance(stmt, (ast.Try, ast.TryStar)):
                        _walk_body(stmt.body, is_tc)
                        for h in stmt.handlers:
                            if h.name:
                                _add(h.name, is_tc)
                            _walk_body(h.body, is_tc)
                        _walk_body(stmt.orelse, is_tc)
                        _walk_body(stmt.finalbody, is_tc)
                    elif isinstance(stmt, ast.Match):
                        for case in stmt.cases:
                            for n in _pattern_names(case.pattern):
                                _add(n, is_tc)
                            _walk_body(case.body, is_tc)
                    elif isinstance(stmt, (ast.Global, ast.Nonlocal)):
                        nonlocals.update(stmt.names)
                    # Collect walrus operator targets in expressions (excluding nested funcs/classes/comps)
                    if not isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                        stack: list[ast.AST] = []
                        for child in ast.iter_child_nodes(stmt):
                            if not isinstance(child, ast.stmt):
                                stack.append(child)
                        while stack:
                            cur = stack.pop()
                            if isinstance(cur, (ast.Lambda, ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)):
                                continue
                            if isinstance(cur, ast.NamedExpr) and isinstance(cur.target, ast.Name):
                                _add(cur.target.id, is_tc)
                            stack.extend(ast.iter_child_nodes(cur))

            _walk_body(stmts, into_tc)
            defs -= nonlocals
            return defs, tc_defs, nonlocals

        def _param_names(args: ast.arguments) -> set[str]:
            names = {a.arg for a in (*args.posonlyargs, *args.args, *args.kwonlyargs)}
            if args.vararg:
                names.add(args.vararg.arg)
            if args.kwarg:
                names.add(args.kwarg.arg)
            return names

        missing: list[str] = []

        for py_path in targets:
            rel = py_path.relative_to(REPO_ROOT).as_posix()
            tree = ast.parse(py_path.read_text(encoding="utf-8-sig"), filename=rel)
            mod_defs, mod_tc_defs, _ = _collect_defs(tree.body)
            # Track forward-compatible annotation names (also include all class defs for self-refs)
            has_future_ann = any(
                isinstance(s, ast.ImportFrom) and s.module == "__future__"
                and any(a.name == "annotations" for a in s.names)
                for s in tree.body
            )
            mod_scope = builtin_names | mod_defs

            def _check_node(
                node: ast.AST,
                scopes: list[set[str]],
                *,
                in_ann: bool = False,
                in_tc: bool = False,
            ) -> None:
                if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load):
                    if node.id in mod_scope:
                        return
                    if (in_ann or in_tc) and node.id in mod_tc_defs:
                        return
                    if any(node.id in sc for sc in scopes):
                        return
                    tag = "annotation" if in_ann else "runtime"
                    missing.append(f"{rel}:{getattr(node, 'lineno', '?')}: undefined {tag} name '{node.id}'")
                    return

                if isinstance(node, ast.If) and _is_type_checking_test(node.test):
                    _check_node(node.test, scopes, in_ann=in_ann, in_tc=in_tc)
                    for s in node.body:
                        _check_node(s, scopes, in_ann=True, in_tc=True)
                    for s in node.orelse:
                        _check_node(s, scopes, in_ann=in_ann, in_tc=in_tc)
                    return

                if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    for dec in node.decorator_list:
                        _check_node(dec, scopes, in_ann=in_ann, in_tc=in_tc)
                    for d in (*node.args.defaults, *(x for x in node.args.kw_defaults if x is not None)):
                        _check_node(d, scopes, in_ann=in_ann, in_tc=in_tc)
                    ann_in = True if has_future_ann else in_ann
                    for a in (*node.args.posonlyargs, *node.args.args, *node.args.kwonlyargs):
                        if a.annotation is not None:
                            _check_node(a.annotation, scopes, in_ann=ann_in, in_tc=in_tc)
                    for opt in (node.args.vararg, node.args.kwarg):
                        if opt is not None and opt.annotation is not None:
                            _check_node(opt.annotation, scopes, in_ann=ann_in, in_tc=in_tc)
                    if node.returns is not None:
                        _check_node(node.returns, scopes, in_ann=ann_in, in_tc=in_tc)
                    fn_defs, _, _ = _collect_defs(node.body)
                    fn_scope = _param_names(node.args) | fn_defs
                    new_scopes = [*scopes, fn_scope]
                    for s in node.body:
                        _check_node(s, new_scopes, in_ann=in_ann, in_tc=in_tc)
                    return

                if isinstance(node, ast.Lambda):
                    for d in (*node.args.defaults, *(x for x in node.args.kw_defaults if x is not None)):
                        _check_node(d, scopes, in_ann=in_ann, in_tc=in_tc)
                    lam_scope = _param_names(node.args)
                    stack: list[ast.AST] = [node.body]
                    while stack:
                        cur = stack.pop()
                        if isinstance(cur, (ast.Lambda, ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)):
                            continue
                        if isinstance(cur, ast.NamedExpr) and isinstance(cur.target, ast.Name):
                            lam_scope.add(cur.target.id)
                        stack.extend(ast.iter_child_nodes(cur))
                    _check_node(node.body, [*scopes, lam_scope], in_ann=in_ann, in_tc=in_tc)
                    return

                if isinstance(node, ast.ClassDef):
                    for dec in node.decorator_list:
                        _check_node(dec, scopes, in_ann=in_ann, in_tc=in_tc)
                    for b in node.bases:
                        _check_node(b, scopes, in_ann=in_ann, in_tc=in_tc)
                    for kw in node.keywords:
                        _check_node(kw.value, scopes, in_ann=in_ann, in_tc=in_tc)
                    cls_defs, _, _ = _collect_defs(node.body)
                    # Class body sees cls_defs, but methods/lambdas inside do NOT enclose cls_defs
                    cls_body_scopes = [*scopes, cls_defs]
                    for s in node.body:
                        if isinstance(s, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                            # Decorators/defaults/annotations in class scope see cls_defs
                            if isinstance(s, (ast.FunctionDef, ast.AsyncFunctionDef)):
                                for dec in s.decorator_list:
                                    _check_node(dec, cls_body_scopes, in_ann=in_ann, in_tc=in_tc)
                                for d in (*s.args.defaults, *(x for x in s.args.kw_defaults if x is not None)):
                                    _check_node(d, cls_body_scopes, in_ann=in_ann, in_tc=in_tc)
                                ann_in = True if has_future_ann else in_ann
                                for a in (*s.args.posonlyargs, *s.args.args, *s.args.kwonlyargs):
                                    if a.annotation is not None:
                                        _check_node(a.annotation, cls_body_scopes, in_ann=ann_in, in_tc=in_tc)
                                for opt in (s.args.vararg, s.args.kwarg):
                                    if opt is not None and opt.annotation is not None:
                                        _check_node(opt.annotation, cls_body_scopes, in_ann=ann_in, in_tc=in_tc)
                                if s.returns is not None:
                                    _check_node(s.returns, cls_body_scopes, in_ann=ann_in, in_tc=in_tc)
                                fn_defs, _, _ = _collect_defs(s.body)
                                fn_scope = _param_names(s.args) | fn_defs
                                for bs in s.body:
                                    _check_node(bs, [*scopes, fn_scope], in_ann=in_ann, in_tc=in_tc)
                            else:
                                _check_node(s, scopes, in_ann=in_ann, in_tc=in_tc)
                        else:
                            _check_node(s, cls_body_scopes, in_ann=in_ann, in_tc=in_tc)
                    return

                if isinstance(node, (ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)):
                    comp_scope: set[str] = set()
                    cur_scopes = [*scopes, comp_scope]
                    for i, gen in enumerate(node.generators):
                        _check_node(gen.iter, scopes if i == 0 else cur_scopes, in_ann=in_ann, in_tc=in_tc)
                        comp_scope |= _target_names(gen.target)
                        for if_expr in gen.ifs:
                            _check_node(if_expr, cur_scopes, in_ann=in_ann, in_tc=in_tc)
                    if isinstance(node, ast.DictComp):
                        _check_node(node.key, cur_scopes, in_ann=in_ann, in_tc=in_tc)
                        _check_node(node.value, cur_scopes, in_ann=in_ann, in_tc=in_tc)
                    else:
                        _check_node(node.elt, cur_scopes, in_ann=in_ann, in_tc=in_tc)
                    return

                if isinstance(node, ast.AnnAssign):
                    _check_node(node.target, scopes, in_ann=in_ann, in_tc=in_tc)
                    _check_node(node.annotation, scopes, in_ann=True if has_future_ann else in_ann, in_tc=in_tc)
                    if node.value is not None:
                        _check_node(node.value, scopes, in_ann=in_ann, in_tc=in_tc)
                    return

                for child in ast.iter_child_nodes(node):
                    _check_node(child, scopes, in_ann=in_ann, in_tc=in_tc)

            for stmt in tree.body:
                _check_node(stmt, [])

        self.assertEqual(missing, [], "Undefined Python names detected:\n" + "\n".join(missing))

    def test_python_error_raises_avoid_unsafe_format_lust_value(self) -> None:
        """AST guardrail: require _safe_error_repr() instead of format_lust_value() inside raise."""
        allowed_user_payload_errors = {"SpankError", "SwearError"}
        violations: list[str] = []

        def _call_name(call: ast.Call) -> str | None:
            if isinstance(call.func, ast.Name):
                return call.func.id
            if isinstance(call.func, ast.Attribute):
                return call.func.attr
            return None

        def _scan_exc_expr(rel: str, node: ast.AST, in_allowed_payload: bool) -> None:
            if isinstance(node, ast.Call):
                cname = _call_name(node)
                if cname == "format_lust_value" and not in_allowed_payload:
                    violations.append(
                        f"{rel}:{getattr(node, 'lineno', '?')}: use _safe_error_repr() instead of format_lust_value() inside raise"
                    )
                child_allowed = in_allowed_payload or (cname in allowed_user_payload_errors)
                for child in ast.iter_child_nodes(node):
                    _scan_exc_expr(rel, child, child_allowed)
                return
            for child in ast.iter_child_nodes(node):
                _scan_exc_expr(rel, child, in_allowed_payload)

        for py_path in sorted((REPO_ROOT / "lustyx").glob("*.py")):
            rel = str(py_path.relative_to(REPO_ROOT)).replace("\\", "/")
            tree = ast.parse(py_path.read_text(encoding="utf-8"), filename=rel)
            for node in ast.walk(tree):
                if isinstance(node, ast.Raise) and node.exc is not None:
                    _scan_exc_expr(rel, node.exc, False)

        self.assertEqual(
            violations,
            [],
            "Unsafe format_lust_value() inside raise detected:\n" + "\n".join(violations),
        )

    def test_audit_round2_batch2_invariants(self) -> None:
        """W2/W3/W5/W6 regression invariants in playground app.js and Windows Inno Setup."""
        app_js = (REPO_ROOT / "web" / "src" / "playground" / "app.js").read_text(encoding="utf-8")
        # W2: spawnWorker resets REPL multiline UI
        spawn_idx = app_js.index("function spawnWorker()")
        spawn_body = app_js[spawn_idx : spawn_idx + 500]
        self.assertIn("resetReplMultilineState()", spawn_body)
        self.assertIn("renderReplMultilineUi()", spawn_body)
        # W3: jump-line button gated on Console or real workspace file
        self.assertIn("countOutput || (evt.file && Object.prototype.hasOwnProperty.call(files, evt.file))", app_js)
        # W6: EXAMPLES lookup guarded with hasOwnProperty and path collision checks present
        self.assertNotIn("EXAMPLES[exParam] &&", app_js)
        self.assertIn("Object.prototype.hasOwnProperty.call(EXAMPLES, exParam)", app_js)
        self.assertIn("hasPathCollision", app_js)
        self.assertIn("raw.endsWith('/')", app_js)

        # W5: Admin English setup cleans up HKCU ScriptManagedLang / LUSTYX_LANG
        iss_src = (REPO_ROOT / "installer" / "windows" / "lustyx.iss").read_text(encoding="utf-8")
        self.assertIn("IsAdminInstallMode and RegQueryStringValue(HKCU, 'Software\\Lustyx', 'ScriptManagedLang'", iss_src)

        # W7: stale chamber.safewords removed, 27 exceptions synced, --lang documented in KO CLI tables
        pg_html = (REPO_ROOT / "web" / "src" / "playground" / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("chamber.safewords", pg_html)
        self.assertNotIn("index.html 133번 줄", pg_html)
        cfg_py = (REPO_ROOT / "web" / "builder" / "config.py").read_text(encoding="utf-8")
        tmpl_py = (REPO_ROOT / "web" / "builder" / "templates.py").read_text(encoding="utf-8")
        self.assertIn("27종 커스텀 예외", cfg_py)
        self.assertIn("27-class custom exception", cfg_py)
        self.assertIn("27 Custom Exceptions", tmpl_py)
        self.assertIn("27 커스텀 예외", tmpl_py)
        self.assertIn("--lang", (REPO_ROOT / "docs" / "07-errors-and-repl.md").read_text(encoding="utf-8"))
        self.assertIn("--lang", (REPO_ROOT / "AGENTS.md").read_text(encoding="utf-8"))

        # W8: docs copy-button original label preserved & share-zip handles writer rejections
        docs_js = (REPO_ROOT / "web" / "src" / "docs" / "docs.js").read_text(encoding="utf-8")
        self.assertIn("dataset.origLabel", docs_js)
        self.assertIn("_copyTimer", docs_js)
        share_js = (REPO_ROOT / "web" / "src" / "playground" / "share-zip.js").read_text(encoding="utf-8")
        self.assertIn("writer.write(bytes).catch(", share_js)
        self.assertIn("writer.close().catch(", share_js)

    def test_residual_audit_parity_guardrails(self) -> None:
        """Guardrails for D1 callback param parity, tmLanguage V10, and web W8."""
        # D1: collection callback parameter must be 'f' (not 'fn') across guides and languageData.js
        for rel in (
            "AGENTS.md",
            "docs/AGENTS-users.md",
            "docs/en/AGENTS-users.md",
            "lustyx-vscode/languageData.js",
        ):
            src = (REPO_ROOT / rel).read_text(encoding="utf-8")
            for bad in (".dressup(fn)", ".seduce(fn)", ".melt(fn", ".stroke(fn)", "`dressup(fn)`", "`seduce(fn)`", "`melt(fn", "`stroke(fn)`"):
                self.assertNotIn(bad, src, f"Stale callback param '{bad}' found in {rel}")

        # V10: tmLanguage #declarations and #keywords rules must guard against attribute access after '.'
        tm = json.loads((REPO_ROOT / "lustyx-vscode" / "syntaxes" / "lustyx.tmLanguage.json").read_text(encoding="utf-8"))
        for section in ("declarations", "keywords"):
            for pat in tm["repository"][section]["patterns"]:
                rx = pat.get("match") or pat.get("begin") or ""
                if r"\b" in rx:
                    self.assertIn(r"(?<!\.)", rx, f"tmLanguage {section} rule missing (?<!\\.): {rx}")

        # W8: resetReplBtn updates runtime UI state, worker.js has no dead state===2, docs.js catches writer promises
        app_js = (REPO_ROOT / "web" / "src" / "playground" / "app.js").read_text(encoding="utf-8")
        reset_idx = app_js.index("resetReplBtn.addEventListener(")
        self.assertIn("setRuntimeUiState('running'", app_js[reset_idx : reset_idx + 300])
        worker_js = (REPO_ROOT / "web" / "src" / "playground" / "worker.js").read_text(encoding="utf-8")
        self.assertNotIn("state === 2", worker_js)
        docs_js = (REPO_ROOT / "web" / "src" / "docs" / "docs.js").read_text(encoding="utf-8")
        self.assertIn("writer.write(rawBytes).catch(", docs_js)
        self.assertIn("writer.close().catch(", docs_js)

        # Round-3 guardrails: B11 tmLanguage #builtins/#types (?<!\.), C1 app.js function definition, C6 docs.js openSearch
        for section in ("builtins", "types"):
            for pat in tm["repository"][section]["patterns"]:
                rx = pat.get("match") or pat.get("begin") or ""
                if r"\b" in rx:
                    self.assertIn(r"(?<!\.)", rx, f"tmLanguage {section} rule missing (?<!\\.): {rx}")
        self.assertIn("function hasPathCollision(", app_js)
        self.assertIn("if (!resp.ok) throw", docs_js)
        open_idx = docs_js.index("async function openSearch()")
        open_body = docs_js[open_idx : open_idx + 450]
        self.assertIn("if (!searchBackdrop.classList.contains('open')) return;", open_body)


if __name__ == "__main__":
    unittest.main()
