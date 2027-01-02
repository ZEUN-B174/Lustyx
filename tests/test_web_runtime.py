"""Regression tests for web/runtime/web_runner.py and web/build.py (v0.1.3)."""

from __future__ import annotations

import json
import re
import struct
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
WEB_RUNTIME_DIR = REPO_ROOT / "web" / "runtime"
WEB_DIR = REPO_ROOT / "web"

for p in (str(REPO_ROOT), str(WEB_RUNTIME_DIR), str(WEB_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

import lustyx  # noqa: E402
import build as web_build  # noqa: E402
import web_runner  # noqa: E402


class TestWebRuntime(unittest.TestCase):
    def _run_code(
        self,
        files: dict[str, str],
        entry: str = "main.lx",
        debug: bool = True,
        inputs: list[str] | None = None,
    ) -> tuple[dict, list[dict]]:
        events: list[dict] = []
        it = iter(inputs or [])
        with tempfile.TemporaryDirectory() as tmp:
            rt = web_runner.WebRuntime(
                workspace_root=tmp,
                emit_fn=events.append,
                swallow_fn=lambda _prompt: next(it, ""),
                sleep_fn=lambda _s: None,
                single_thread=True,
            )
            res = json.loads(rt.run_workspace(json.dumps(files), entry, debug))
        return res, events

    def test_examples_single_thread_mode(self) -> None:
        hello_code = (REPO_ROOT / "examples" / "hello.lx").read_text(encoding="utf-8-sig")
        res, events = self._run_code({"hello.lx": hello_code}, entry="hello.lx")
        self.assertTrue(res["ok"], res.get("fullError"))
        self.assertEqual([e["text"] for e in events if e["kind"] == "moan"], ["Hello, World!"])

        hw_code = (REPO_ROOT / "examples" / "hello_world.lx").read_text(encoding="utf-8-sig")
        res_hw, events_hw = self._run_code({"hello_world.lx": hw_code}, entry="hello_world.lx", debug=False)
        self.assertTrue(res_hw["ok"], res_hw.get("fullError"))
        self.assertEqual([e["text"] for e in events_hw if e["kind"] == "moan"], ["Hello, World!"])
        self.assertFalse(any(e["kind"] == "whisper" for e in events_hw))
        self.assertTrue(any(e["kind"] == "whimper" for e in events_hw))
        self.assertEqual(len(res_hw["inspector"]["workers"]), 2)
        self.assertTrue(all(w["status"] == "satisfied" for w in res_hw["inspector"]["workers"]))

        demo_code = (REPO_ROOT / "examples" / "demo.lx").read_text(encoding="utf-8-sig")
        res_demo, events_demo = self._run_code({"demo.lx": demo_code}, entry="demo.lx")
        self.assertTrue(res_demo["ok"], res_demo.get("fullError"))
        self.assertFalse(any(e["kind"] == "warning" for e in events_demo))

        trial_code = (REPO_ROOT / "examples" / "trial.lx").read_text(encoding="utf-8-sig")
        res_trial, events_trial = self._run_code(
            {"trial.lx": trial_code},
            entry="trial.lx",
            inputs=["아리하", "1", "2", "3", "4", "safeword"],
        )
        self.assertTrue(res_trial["ok"], res_trial.get("fullError"))
        self.assertTrue(any("시련 결과 및 결산" in e.get("text", "") for e in events_trial if e["kind"] == "moan"))

    def test_multifile_invite_locked_and_concurrency_inspector(self) -> None:
        files = {
            "helper.lx": (
                "chastity TAG = 'Velvet'\n"
                "locked touch secret = 'hidden'\n"
                "pose greet(name) { climax m'[{TAG}] {name}' }\n"
                "foreplay { spank 'skip_on_invite' }\n"
            ),
            "main.lx": (
                "invite './helper.lx' as h\n"
                "from './helper.lx' invite greet\n"
                "invite 'std/session' as s\n"
                "foreplay {\n"
                "  touch lock = cuffs()\n"
                "  touch p = partner('solo', x -> greet(x), 'Aria')\n"
                "  touch pool = orgy(['Luna', 'Sera'])\n"
                "  touch box = [0]\n"
                "  caress i in 1 till 3 {\n"
                "    pool.dispatch(v -> {\n"
                "      lock.tieup(1.0)\n"
                "      beg { box[0] += v } soothe { lock.untie() }\n"
                "      climax v * 10\n"
                "    }, i)\n"
                "  }\n"
                "  moan(s.platform(), p.finish(), pool.finish(), box[0], h.TAG)\n"
                "} aftercare\n"
            ),
        }
        res, events = self._run_code(files, entry="main.lx")
        self.assertTrue(res["ok"], res.get("fullError"))
        moans = [e["text"] for e in events if e["kind"] == "moan"]
        self.assertEqual(moans, ["web [Velvet] Aria [10, 20, 30] 6 Velvet"])

        self.assertFalse(any(e["kind"] == "warning" for e in events))

        ins = res["inspector"]
        self.assertEqual(ins["safewords"]["version"], lustyx.__version__)
        self.assertEqual(ins["safewords"]["platform"], "web")
        self.assertEqual(len(ins["workers"]), 2)
        self.assertEqual([w["kind"] for w in ins["workers"]], ["partner", "orgy"])
        global_names = {g["name"] for g in ins["globals"]}
        self.assertIn("pool", global_names)
        self.assertIn("box", global_names)

        bad_files = {
            "helper.lx": files["helper.lx"],
            "main.lx": "invite './helper.lx' as h\nforeplay { moan(h.secret) } aftercare\n",
        }
        res_bad, events_bad = self._run_code(bad_files, entry="main.lx")
        self.assertFalse(res_bad["ok"])
        self.assertEqual(res_bad["errorType"], "BoundaryViolationError")
        self.assertEqual(res_bad["file"], "main.lx")
        self.assertEqual(res_bad["line"], 2)
        self.assertTrue(any(e["kind"] == "error" and e.get("file") == "main.lx" for e in events_bad))

        helper_err_files = {
            "helper.lx": "pose boom() {\n    spank 'boom'\n}\n",
            "main.lx": "invite './helper.lx' as h\nforeplay {\n    h.boom()\n} aftercare\n",
        }
        res_helper_err, events_helper_err = self._run_code(helper_err_files, entry="main.lx")
        self.assertFalse(res_helper_err["ok"])
        self.assertEqual(res_helper_err["errorType"], "SpankError")
        self.assertEqual(res_helper_err["file"], "helper.lx")
        self.assertEqual(res_helper_err["line"], 2)
        self.assertTrue(any(e["kind"] == "error" and e.get("file") == "helper.lx" for e in events_helper_err))

        blind_files = {
            "main.lx": "@blindfold\npose hidden() {\n    spank 'secret'\n}\nforeplay {\n    hidden()\n} aftercare\n",
        }
        res_blind, events_blind = self._run_code(blind_files, entry="main.lx")
        self.assertFalse(res_blind["ok"])
        self.assertEqual(res_blind["errorType"], "BlindfoldedError")
        self.assertIsNone(res_blind["file"])
        self.assertIsNone(res_blind["line"])
        self.assertTrue(any(e["kind"] == "error" and e.get("file") is None for e in events_blind))

    def test_warnings_errors_and_retreat_exit_code(self) -> None:
        res_w, events_w = self._run_code({"main.lx": "foreplay { moan(1) }\n"})
        self.assertTrue(res_w["ok"])
        self.assertTrue(any(e["kind"] == "warning" and e["name"] == "NoAftercareWarning" for e in events_w))

        res_no_fp, _ = self._run_code({"main.lx": "touch x = 1\npose f() { climax x }\n"})
        self.assertFalse(res_no_fp["ok"])
        self.assertEqual(res_no_fp["errorType"], "LustRuntimeError")

        res_e, _ = self._run_code({"main.lx": "foreplay {\n    touch x = 1\n    touch y = x + 'a'\n} aftercare\n"})
        self.assertFalse(res_e["ok"])
        self.assertEqual(res_e["errorType"], "LustTypeError")
        self.assertEqual(res_e["line"], 3)

        res_exit, _ = self._run_code({"main.lx": "invite 'std/session' as s\nforeplay { s.retreat(5) } aftercare\n"})
        self.assertTrue(res_exit["ok"])
        self.assertEqual(res_exit["exitCode"], 5)

        res_climax_exit, _ = self._run_code({"main.lx": "foreplay { climax 5 } aftercare\n"})
        self.assertTrue(res_climax_exit["ok"])
        self.assertEqual(res_climax_exit["exitCode"], 5)

    def test_repl_multiline_eval_and_reset(self) -> None:
        events: list[dict] = []
        with tempfile.TemporaryDirectory() as tmp:
            rt = web_runner.WebRuntime(workspace_root=tmp, emit_fn=events.append, single_thread=True)

            r1 = json.loads(rt.repl_eval("touch x = 20"))
            self.assertTrue(r1["ok"])
            self.assertFalse(r1["needsMore"])

            r2 = json.loads(rt.repl_eval("x + 22"))
            self.assertTrue(r2["ok"])
            self.assertEqual(r2["value"], "42")
            self.assertEqual(r2["valueType"], "Number")

            r3 = json.loads(rt.repl_eval("pose add1(n) {"))
            self.assertTrue(r3["ok"])
            self.assertTrue(r3["needsMore"])
            self.assertEqual(r3["bufferedLines"], 1)
            self.assertEqual(r3["expectedClosers"], ["}"])
            self.assertEqual(r3["unclosedKind"], "bracket")

            r4 = json.loads(rt.repl_eval("climax n + 1\n}"))
            self.assertTrue(r4["ok"])
            self.assertFalse(r4["needsMore"])

            # Unclosed string & comment inspection + non-destructive repl_cancel
            r_str = json.loads(rt.repl_eval('touch s = "hello'))
            self.assertTrue(r_str["needsMore"])
            self.assertEqual(r_str["expectedClosers"], ['"'])
            self.assertEqual(r_str["unclosedKind"], "string")
            r_cancel_str = json.loads(rt.repl_cancel())
            self.assertTrue(r_cancel_str["ok"])
            self.assertTrue(r_cancel_str["cancelled"])
            self.assertFalse(r_cancel_str["needsMore"])
            self.assertEqual(r_cancel_str["discardedLines"], 1)

            r_cmt = json.loads(rt.repl_eval("/* open comment"))
            self.assertTrue(r_cmt["needsMore"])
            self.assertEqual(r_cmt["expectedClosers"], ["*/"])
            self.assertEqual(r_cmt["unclosedKind"], "comment")
            r_cancel_cmt = json.loads(rt.repl_cancel())
            self.assertTrue(r_cancel_cmt["cancelled"])

            # Session variable must remain intact after repl_cancel
            r_keep = json.loads(rt.repl_eval("x"))
            self.assertTrue(r_keep["ok"])
            self.assertEqual(r_keep["value"], "20")

            # Full multi-line block pasted at once executes immediately
            r_paste = json.loads(rt.repl_eval("pose double(n) {\n  climax n * 2\n}"))
            self.assertTrue(r_paste["ok"])
            self.assertFalse(r_paste["needsMore"])
            self.assertEqual(json.loads(rt.repl_eval("double(6)"))["value"], "12")

            r5 = json.loads(rt.repl_eval("add1(x)"))
            self.assertEqual(r5["value"], "21")

            nested_files = json.dumps(
                {
                    "main.lx": "moan(1)\n",
                    "lib/helper.lx": "pose boom() {\n    spank 'boom'\n}\n",
                }
            )
            r_inv = json.loads(rt.repl_eval('invite "./lib/helper.lx" as h', files_json=nested_files))
            self.assertTrue(r_inv["ok"])

            events.clear()
            r_err = json.loads(rt.repl_eval("h.boom()"))
            self.assertFalse(r_err["ok"])
            self.assertEqual(r_err["errorType"], "SpankError")
            self.assertEqual(r_err["file"], "lib/helper.lx")
            self.assertEqual(r_err["line"], 2)
            self.assertTrue(any(e["kind"] == "error" and e.get("file") == "lib/helper.lx" for e in events))

            r_help = json.loads(rt.repl_eval("help"))
            self.assertTrue(r_help["ok"])
            self.assertIn("REPL 도움말", r_help["help"])

            r_help_en = json.loads(rt.repl_eval(".help", lang="en"))
            self.assertTrue(r_help_en["ok"])
            self.assertIn("REPL Help", r_help_en["help"])

            r_reset = json.loads(rt.repl_eval(".reset"))
            self.assertTrue(r_reset["ok"])
            self.assertTrue(r_reset["reset"])
            self.assertEqual(r_reset["inspector"]["globals"], [])

            # exit / quit and session.retreat(code) reset the Web REPL session cleanly
            self.assertTrue(json.loads(rt.repl_eval("touch stay = 99"))["ok"])
            r_exit = json.loads(rt.repl_eval("exit"))
            self.assertTrue(r_exit["ok"])
            self.assertTrue(r_exit["exited"])
            self.assertEqual(r_exit["exitCode"], 0)
            self.assertEqual(r_exit["inspector"]["globals"], [])

            self.assertTrue(json.loads(rt.repl_eval('invite "std/session" as s\ntouch tmpv = 1'))["ok"])
            r_retreat0 = json.loads(rt.repl_eval("s.retreat(0)"))
            self.assertTrue(r_retreat0["ok"])
            self.assertTrue(r_retreat0["exited"])
            self.assertEqual(r_retreat0["exitCode"], 0)
            self.assertEqual(r_retreat0["inspector"]["globals"], [])

            self.assertTrue(json.loads(rt.repl_eval("touch tmpv2 = 2"))["ok"])
            r_climax5 = json.loads(rt.repl_eval("foreplay { climax 5 } aftercare"))
            self.assertTrue(r_climax5["ok"])
            self.assertTrue(r_climax5["exited"])
            self.assertEqual(r_climax5["exitCode"], 5)
            self.assertEqual(r_climax5["inspector"]["globals"], [])

    def test_build_site_artifacts_and_examples_syntax(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            dist = web_build.build_site(Path(tmp) / "dist", quiet=True)
            self.assertTrue((dist / "index.html").is_file())
            self.assertTrue((dist / "llms.txt").is_file())
            self.assertTrue((dist / "search-index.json").is_file())
            self.assertTrue((dist / "assets" / "alili.css").is_file())
            self.assertTrue((dist / "playground" / "playground.css").is_file())
            self.assertTrue((dist / "playground" / "runtime" / "web_runner.py").is_file())
            self.assertTrue((dist / "playground" / "runtime" / "manifest.json").is_file())
            manifest = json.loads((dist / "playground" / "runtime" / "manifest.json").read_text(encoding="utf-8"))
            self.assertEqual(manifest["version"], lustyx.__version__)
            self.assertEqual(len(manifest["files"]), 19)
            self.assertFalse((dist / "playground" / "runtime" / "lustscript").exists())

            pkg_dir = dist / "playground" / "runtime" / "lustyx"
            self.assertTrue(pkg_dir.is_dir())
            py_files = sorted(p.name for p in pkg_dir.glob("*.py"))
            self.assertEqual(len(py_files), 19)
            self.assertIn("interpreter.py", py_files)
            self.assertIn("loader.py", py_files)
            self.assertIn("oop_exec.py", py_files)
            self.assertIn("spec.py", py_files)
            self.assertIn("methods.py", py_files)
            self.assertIn("stdlib.py", py_files)
            self.assertIn("oop.py", py_files)
            self.assertIn("containers.py", py_files)
            self.assertIn("concurrency.py", py_files)

            for slug in (
                "01-basics",
                "02-control-and-functions",
                "03-data-structures-and-strings",
                "04-oop",
                "05-concurrency-and-safety",
                "06-modules-and-stdlib",
                "07-errors-and-repl",
                "vscode-extension",
                "AGENTS-users",
            ):
                self.assertTrue((dist / "docs" / f"{slug}.html").is_file(), slug)

            self.assertTrue((dist / "en" / "index.html").is_file())
            self.assertTrue((dist / "en" / "download.html").is_file())
            self.assertTrue((dist / "en" / "llms.txt").is_file())
            self.assertTrue((dist / "en" / "search-index.json").is_file())
            for en_slug in (
                "01-basics",
                "02-control-and-functions",
                "03-data-structures-and-strings",
                "04-oop",
                "05-concurrency-and-safety",
                "06-modules-and-stdlib",
                "07-errors-and-repl",
                "mascot",
                "vscode-extension",
                "AGENTS-users",
            ):
                en_doc_html = (dist / "en" / "docs" / f"{en_slug}.html").read_text(encoding="utf-8")
                self.assertNotIn("lang-fallback-note", en_doc_html, en_slug)
            en_home = (dist / "en" / "index.html").read_text(encoding="utf-8")
            self.assertIn('lang="en"', en_home)
            self.assertIn('data-target-lang="ko"', en_home)
            self.assertIn('playground/index.html?lang=en', en_home)
            ko_home = (dist / "index.html").read_text(encoding="utf-8")
            self.assertIn('data-target-lang="en"', ko_home)
            self.assertIn('./en/index.html', ko_home)
            self.assertTrue((dist / "download.html").is_file())
            dl_html = (dist / "download.html").read_text(encoding="utf-8")
            for needle in (
                "lustyx-setup-windows-x64.exe",
                "lustyx-windows-x64.exe",
                "lustyx-setup-linux-x64.run",
                "lustyx-setup-linux-arm64.run",
                "lustyx-vscode.vsix",
                "lustyx-android.apk",
                'data-hero-os="default"',
                'data-hero-os="linux"',
                'data-hero-os="android"',
                'data-hero-os="ios"',
                "setAttribute('data-os'",
                'href="./playground/index.html"',
                'download="AGENTS.md"',
                'data-action="copy-llms"',
                './docs/AGENTS-users.html',
                './llms.txt',
            ):
                self.assertIn(needle, dl_html, needle)
            dl_en_html = (dist / "en" / "download.html").read_text(encoding="utf-8")
            for needle in (
                "lustyx-setup-linux-x64.run",
                "lustyx-setup-linux-arm64.run",
                "lustyx-android.apk",
                'data-hero-os="default"',
                'data-hero-os="linux"',
                'data-hero-os="android"',
                'data-hero-os="ios"',
                "setAttribute('data-os'",
                'href="../playground/index.html?lang=en"',
            ):
                self.assertIn(needle, dl_en_html, needle)

            agents_html = (dist / "docs" / "AGENTS-users.html").read_text(encoding="utf-8")
            for needle in (
                'download="AGENTS.md"',
                'data-action="copy-llms"',
                '../llms.txt',
            ):
                self.assertIn(needle, agents_html, needle)

            for math_slug in (
                "02-control-and-functions",
                "03-data-structures-and-strings",
                "06-modules-and-stdlib",
            ):
                doc_html = (dist / "docs" / f"{math_slug}.html").read_text(encoding="utf-8")
                self.assertIn('<span class="math">', doc_html, math_slug)
                article_m = re.search(r'<article class="markdown-body">(.*?)</article>', doc_html, re.S)
                self.assertIsNotNone(article_m, math_slug)
                prose = re.sub(r'<pre[^>]*><code>.*?</code></pre>|<code>.*?</code>', "", article_m.group(1), flags=re.S)
                self.assertEqual(re.findall(r"\$[^$\n<>]{1,40}\$", prose), [], math_slug)

            examples_js = (dist / "playground" / "examples.js").read_text(encoding="utf-8")
            prefix = "window.LUSTYX_EXAMPLES = "
            start = examples_js.index(prefix) + len(prefix)
            presets = json.loads(examples_js[start:].rstrip().rstrip(";"))
            for key, preset in presets.items():
                for fname, src in preset["files"].items():
                    lustyx.check_syntax(src)
                    self.assertTrue(fname.endswith(".lx"), (key, fname))
                self.assertIn("files_en", preset, key)
                for fname, src in preset["files_en"].items():
                    lustyx.check_syntax(src)
                    self.assertTrue(fname.endswith(".lx"), (key, fname))

    def test_social_preview_metadata_and_og_images(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            dist = web_build.build_site(Path(tmp) / "dist", quiet=True)
            for name in ("og-playground.png", "og-docs.png"):
                img_path = dist / "assets" / name
                self.assertTrue(img_path.is_file(), name)
                raw = img_path.read_bytes()
                self.assertTrue(raw.startswith(b"\x89PNG\r\n\x1a\n"), name)
                self.assertEqual(raw[12:16], b"IHDR", name)
                width, height = struct.unpack(">II", raw[16:24])
                self.assertEqual((width, height), (1200, 630), name)

            pg_html = (dist / "playground" / "index.html").read_text(encoding="utf-8")
            self.assertIn('<link rel="canonical" href="https://zeun-b174.github.io/Lustyx/playground/" />', pg_html)
            self.assertIn('<meta property="og:url" content="https://zeun-b174.github.io/Lustyx/playground/" />', pg_html)
            self.assertIn(
                '<meta property="og:image" content="https://zeun-b174.github.io/Lustyx/assets/og-playground.png" />',
                pg_html,
            )
            self.assertIn('<meta property="og:image:width" content="1200" />', pg_html)
            self.assertIn('<meta property="og:image:height" content="630" />', pg_html)
            self.assertIn('<meta name="twitter:card" content="summary_large_image" />', pg_html)
            self.assertIn(
                '<meta name="twitter:image" content="https://zeun-b174.github.io/Lustyx/assets/og-playground.png" />',
                pg_html,
            )

            home_html = (dist / "index.html").read_text(encoding="utf-8")
            self.assertIn('<link rel="canonical" href="https://zeun-b174.github.io/Lustyx/" />', home_html)
            self.assertIn('<meta property="og:url" content="https://zeun-b174.github.io/Lustyx/" />', home_html)
            self.assertIn(
                '<meta property="og:image" content="https://zeun-b174.github.io/Lustyx/assets/og-docs.png" />',
                home_html,
            )
            self.assertIn('<meta name="twitter:card" content="summary_large_image" />', home_html)
            self.assertIn(
                '<meta name="twitter:image" content="https://zeun-b174.github.io/Lustyx/assets/og-docs.png" />',
                home_html,
            )

            basics_html = (dist / "docs" / "01-basics.html").read_text(encoding="utf-8")
            self.assertIn(
                '<link rel="canonical" href="https://zeun-b174.github.io/Lustyx/docs/01-basics.html" />',
                basics_html,
            )
            self.assertIn(
                '<meta property="og:url" content="https://zeun-b174.github.io/Lustyx/docs/01-basics.html" />',
                basics_html,
            )
            self.assertIn(
                '<meta property="og:image" content="https://zeun-b174.github.io/Lustyx/assets/og-docs.png" />',
                basics_html,
            )
            self.assertIn('<meta name="twitter:card" content="summary_large_image" />', basics_html)
            self.assertIn(
                '<meta name="twitter:image" content="https://zeun-b174.github.io/Lustyx/assets/og-docs.png" />',
                basics_html,
            )

    def test_seo_verification_sitemap_and_robots(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            dist = web_build.build_site(Path(tmp) / "dist", quiet=True)
            expected_meta = (
                '<meta name="google-site-verification" '
                'content="SQCMf-94-kRSaZ7CA9lF3iP7HyTflYq62Da4VXypwgw" />'
            )
            self.assertIn(expected_meta, (dist / "index.html").read_text(encoding="utf-8"))
            self.assertIn(expected_meta, (dist / "playground" / "index.html").read_text(encoding="utf-8"))

            robots_path = dist / "robots.txt"
            self.assertTrue(robots_path.is_file())
            robots_txt = robots_path.read_text(encoding="utf-8")
            self.assertIn("User-agent: *", robots_txt)
            self.assertIn("Allow: /", robots_txt)
            self.assertIn("Sitemap: https://zeun-b174.github.io/Lustyx/sitemap.xml", robots_txt)

            sitemap_path = dist / "sitemap.xml"
            self.assertTrue(sitemap_path.is_file())
            root = ET.fromstring(sitemap_path.read_text(encoding="utf-8"))
            ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
            url_elems = root.findall("sm:url", ns)
            self.assertEqual(len(url_elems), 25)
            en_locs = {u.findtext("{http://www.sitemaps.org/schemas/sitemap/0.9}loc") for u in url_elems}
            self.assertIn(f"{web_build.SITE_BASE_URL}/en/", en_locs)
            self.assertIn(f"{web_build.SITE_BASE_URL}/en/download.html", en_locs)

            locs = [u.findtext("sm:loc", default="", namespaces=ns) for u in url_elems]
            lastmods = [u.findtext("sm:lastmod", default="", namespaces=ns) for u in url_elems]
            expected_locs = [
                f"{web_build.SITE_BASE_URL}/",
                *(
                    f"{web_build.SITE_BASE_URL}/{d.out_rel}"
                    for d in web_build.DOC_SPECS[1:]
                ),
                f"{web_build.SITE_BASE_URL}/download.html",
                f"{web_build.SITE_BASE_URL}/en/",
                *(
                    f"{web_build.SITE_BASE_URL}/{d.out_rel}"
                    for d in web_build.DOC_SPECS_EN[1:]
                ),
                f"{web_build.SITE_BASE_URL}/en/download.html",
                f"{web_build.SITE_BASE_URL}/playground/",
            ]
            self.assertEqual(locs, expected_locs)
            for lm in lastmods:
                self.assertRegex(lm, r"^\d{4}-\d{2}-\d{2}$")

            # #28: favicons, site name meta tags, JSON-LD structured data, single h1 on home
            ico_path = dist / "favicon.ico"
            self.assertTrue(ico_path.is_file())
            self.assertEqual(ico_path.read_bytes()[:4], b"\x00\x00\x01\x00")
            png_fav = dist / "assets" / "favicon.png"
            self.assertTrue(png_fav.is_file())
            self.assertTrue(png_fav.read_bytes().startswith(b"\x89PNG\r\n\x1a\n"))

            json_ld_re = re.compile(
                r'<script type="application/ld\+json">(.*?)</script>', re.S
            )
            page_expectations = (
                ("index.html", {"WebSite", "SoftwareApplication"}, "./favicon.ico"),
                ("download.html", {"WebSite", "SoftwareApplication", "BreadcrumbList"}, "./favicon.ico"),
                ("docs/01-basics.html", {"WebSite", "TechArticle", "BreadcrumbList"}, "../favicon.ico"),
                ("docs/AGENTS-users.html", {"WebSite", "TechArticle", "BreadcrumbList"}, "../favicon.ico"),
                ("playground/index.html", {"WebSite", "WebApplication"}, "../favicon.ico"),
            )
            for rel, expected_types, expected_ico_href in page_expectations:
                page_html = (dist / rel).read_text(encoding="utf-8")
                self.assertIn('<meta name="application-name" content="Lustyx" />', page_html, rel)
                self.assertIn('<meta property="og:site_name" content="Lustyx" />', page_html, rel)
                self.assertIn(f'<link rel="icon" href="{expected_ico_href}" sizes="any" />', page_html, rel)
                m_ld = json_ld_re.search(page_html)
                self.assertIsNotNone(m_ld, f"Missing JSON-LD in {rel}")
                assert m_ld is not None
                data = json.loads(m_ld.group(1))
                graph = data.get("@graph", [])
                types = {node.get("@type") for node in graph}
                self.assertEqual(types, expected_types, rel)
                ws_node = next(n for n in graph if n.get("@type") == "WebSite")
                self.assertEqual(ws_node.get("name"), "Lustyx", rel)
                title_m = re.search(r"<title>(.*?)</title>", page_html, re.S)
                desc_m = re.search(r'<meta name="description" content="([^"]*)"', page_html)
                self.assertIsNotNone(title_m, rel)
                self.assertIsNotNone(desc_m, rel)
                assert title_m is not None and desc_m is not None
                self.assertNotIn(f"v{web_build.LUSTYX_SHORT_VERSION}", title_m.group(1), rel)
                self.assertNotIn(f"v{web_build.LUSTYX_SHORT_VERSION}", desc_m.group(1), rel)
                if rel == "index.html":
                    app_node = next(n for n in graph if n.get("@type") == "SoftwareApplication")
                    self.assertEqual(app_node.get("softwareVersion"), lustyx.__version__)
                    self.assertIn(f'<span class="brand-badge">v{web_build.LUSTYX_SHORT_VERSION}</span>', page_html)
                elif rel == "playground/index.html":
                    self.assertIn(
                        f'<span class="brand-badge">v{web_build.LUSTYX_SHORT_VERSION} Web</span>', page_html
                    )
                    self.assertIn(
                        f'<span id="safewords-summary" class="tab-badge">v{web_build.LUSTYX_SHORT_VERSION}</span>',
                        page_html,
                    )

            home_html = (dist / "index.html").read_text(encoding="utf-8")
            self.assertEqual(len(re.findall(r"<h1\b", home_html)), 1)
            self.assertRegex(home_html, r'<h2 id="lustyx-v[^"]+" class="doc-lead-heading">')
            search_idx = json.loads((dist / "search-index.json").read_text(encoding="utf-8"))
            self.assertFalse(
                any(entry["url"].startswith("index.html#lustyx-v") for entry in search_idx)
            )

    def test_audit_v122_web_regressions(self) -> None:
        # W2 & W8: convert_markdown handles H5/H6/#tag without hanging, and is_table_separator rejects pipe-only lines
        self.assertFalse(web_build.is_table_separator("|"))
        self.assertFalse(web_build.is_table_separator("|   |"))
        self.assertTrue(web_build.is_table_separator("| --- | --- |"))

        dummy_doc = web_build.DocSpec(
            slug="test",
            src_path=REPO_ROOT / "README.md",
            out_rel="docs/test.html",
            nav_num="99",
            nav_title="Test",
            page_title="Test",
            description="Test",
        )
        for sample in (
            "##### Subheading\n",
            "###### Deep heading\n",
            "#tag line\n",
            "#1 item\n",
            "#\n",
            "  # indented\n",
        ):
            html_out, _ = web_build.convert_markdown(sample, dummy_doc)
            self.assertTrue(html_out.strip(), sample)

        # W3: get_inspector_state() must not invoke user voice() (no LustExit crash or side effects)
        events: list[dict] = []
        with tempfile.TemporaryDirectory() as tmp:
            rt = web_runner.WebRuntime(workspace_root=tmp, emit_fn=events.append, single_thread=True)
            code = (
                'invite "std/session" as s\n'
                'role Evil {\n'
                '  exposed pose voice() {\n'
                '    moan("SIDE_EFFECT")\n'
                '    s.retreat(7)\n'
                '  }\n'
                '}\n'
                'foreplay { touch e = Evil(); moan("done") } aftercare\n'
            )
            res = json.loads(rt.run_workspace(json.dumps({"main.lx": code}), "main.lx"))
            self.assertTrue(res["ok"])
            moans = [e["text"] for e in events if e["kind"] == "moan"]
            self.assertEqual(moans, ["done"])
            evil_global = next(g for g in res["inspector"]["globals"] if g["name"] == "e")
            self.assertEqual(evil_global["value"], "<Evil instance>")

        # W5: swallow_fn raising non-LustError must be wrapped into LustRuntimeError and catchable by beg/punish
        events_w5: list[dict] = []
        with tempfile.TemporaryDirectory() as tmp:
            def _boom_swallow(_prompt: str) -> str:
                raise RuntimeError("fake JsException")

            rt = web_runner.WebRuntime(
                workspace_root=tmp,
                emit_fn=events_w5.append,
                swallow_fn=_boom_swallow,
                single_thread=True,
            )
            code_w5 = 'foreplay { beg { swallow() } punish (LustRuntimeError as e) { moan("CAUGHT") } } aftercare\n'
            res_w5 = json.loads(rt.run_workspace(json.dumps({"main.lx": code_w5}), "main.lx"))
            self.assertTrue(res_w5["ok"], res_w5.get("fullError"))
            self.assertEqual([e["text"] for e in events_w5 if e["kind"] == "moan"], ["CAUGHT"])

    def test_audit_v123_web_regressions(self) -> None:
        # W1: run_workspace returns structured JSON error for missing/unsafe entry_file
        with tempfile.TemporaryDirectory() as tmp:
            rt = web_runner.WebRuntime(workspace_root=tmp, single_thread=True)
            res_missing = json.loads(rt.run_workspace(json.dumps({"a.lx": "foreplay {} aftercare"}), "missing.lx"))
            self.assertFalse(res_missing["ok"])
            self.assertEqual(res_missing["errorType"], "LustRuntimeError")

            res_bad = json.loads(rt.run_workspace(json.dumps({"a.lx": "foreplay {} aftercare"}), "../evil.lx"))
            self.assertFalse(res_bad["ok"])
            self.assertEqual(res_bad["errorType"], "LustRuntimeError")

        # W2: highlight_lustyx skips comments containing '}' inside moan-string interpolations
        hl = web_build.highlight_lustyx('m"a { 1 /* } */ }"')
        self.assertIn('<span class="tok-comment">/* } */</span>', hl)
        self.assertNotIn('<span class="tok-string"> */ }', hl)

        # W4: repl_eval tracks cur_line across multiple statements
        events: list[dict] = []
        with tempfile.TemporaryDirectory() as tmp:
            rt = web_runner.WebRuntime(workspace_root=tmp, emit_fn=events.append, single_thread=True)
            res_err = json.loads(rt.repl_eval("touch x = 1\nmoan(1 / 0)"))
            self.assertFalse(res_err["ok"])
            self.assertEqual(res_err["line"], 2)

            # REPL root touch redeclaration allowed, touch->chastity & inner duplicate blocked, ishost file-based
            rt.repl_reset()
            self.assertTrue(json.loads(rt.repl_eval("touch rx = 1"))["ok"])
            self.assertTrue(json.loads(rt.repl_eval("touch rx = 2"))["ok"])
            self.assertFalse(json.loads(rt.repl_eval("chastity rx = 3"))["ok"])
            self.assertFalse(json.loads(rt.repl_eval("probe hard { touch bx = 1; touch bx = 2 }"))["ok"])
            ws_files = json.dumps({'mod.lx': 'invite "std/session" as s\npose mod_host() { climax s.ishost() }\n'})
            r_imp = json.loads(rt.repl_eval('invite "mod" as m\ninvite "std/session" as s', files_json=ws_files))
            self.assertTrue(r_imp["ok"], r_imp.get("fullError"))
            self.assertEqual(json.loads(rt.repl_eval("s.ishost()")).get("value"), "hard")
            self.assertEqual(json.loads(rt.repl_eval("m.mod_host()")).get("value"), "soft")

    def test_inline_details_spoiler_rendering(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            dist = web_build.build_site(Path(tmp) / "dist", quiet=True)
            mascot_html = (dist / "docs" / "mascot.html").read_text(encoding="utf-8")
            self.assertIn('<span class="doc-censor" role="button" tabindex="0" aria-expanded="false"', mascot_html)
            self.assertIn('<span class="doc-censor-text" aria-hidden="true">', mascot_html)
            self.assertNotIn("&lt;details&gt;", mascot_html)
            # Verify Tifinagh webfont is loaded in docs, playground, CSS, and Monaco
            self.assertIn("family=Noto+Sans+Tifinagh", mascot_html)
            en_mascot_html = (dist / "en" / "docs" / "mascot.html").read_text(encoding="utf-8")
            self.assertIn("family=Noto+Sans+Tifinagh", en_mascot_html)
            pg_html = (dist / "playground" / "index.html").read_text(encoding="utf-8")
            self.assertIn("family=Noto+Sans+Tifinagh", pg_html)
            velvet_css = (dist / "assets" / "alili.css").read_text(encoding="utf-8")
            self.assertIn('"Noto Sans Tifinagh"', velvet_css)

            def _rel_luminance(hex_color: str) -> float:
                h = hex_color.lstrip("#")
                channels = [int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4)]
                lin = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
                return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]

            def _contrast_ratio(fg: str, bg: str) -> float:
                l1, l2 = sorted((_rel_luminance(fg), _rel_luminance(bg)), reverse=True)
                return (l1 + 0.05) / (l2 + 0.05)

            def _extract_var(block: str, name: str) -> str:
                m = re.search(rf"{re.escape(name)}\s*:\s*(#[0-9a-fA-F]{{6}})\b", block)
                self.assertIsNotNone(m, f"Missing hex token {name}")
                return m.group(1)

            root_m = re.search(r":root\s*\{([^}]*)\}", velvet_css)
            light_m = re.search(r'html\[data-theme="light"\]\s*\{([^}]*)\}', velvet_css)
            self.assertIsNotNone(root_m, "Missing :root block in alili.css")
            self.assertIsNotNone(light_m, 'Missing html[data-theme="light"] block in alili.css')
            dark_bg = _extract_var(root_m.group(1), "--bg-void")
            dark_censor = _extract_var(root_m.group(1), "--censor-bg")
            light_bg = _extract_var(light_m.group(1), "--bg-table")
            light_censor = _extract_var(light_m.group(1), "--censor-bg")
            self.assertGreaterEqual(_contrast_ratio(dark_censor, dark_bg), 7.0)
            self.assertGreaterEqual(_contrast_ratio(light_censor, light_bg), 7.0)

            censor_rule = re.search(r"\.markdown-body\s+\.doc-censor\s*\{([^}]*)\}", velvet_css)
            censor_text_rule = re.search(r"\.markdown-body\s+\.doc-censor-text\s*\{([^}]*)\}", velvet_css)
            self.assertIsNotNone(censor_rule, "Missing .markdown-body .doc-censor rule")
            self.assertIsNotNone(censor_text_rule, "Missing .markdown-body .doc-censor-text rule")
            self.assertIn("min-width:", censor_rule.group(1))
            self.assertIn("border-radius: 2px;", censor_rule.group(1))
            self.assertIn("color: transparent;", censor_text_rule.group(1))

            monaco_js = (dist / "playground" / "monaco-lustyx.js").read_text(encoding="utf-8")
            self.assertIn('"Noto Sans Tifinagh"', monaco_js)

            # Verify spoiler text is masked out of search-index.json
            search_idx = json.loads((dist / "search-index.json").read_text(encoding="utf-8"))
            mascot_entries = [e for e in search_idx if e["url"].startswith("docs/mascot.html")]
            self.assertTrue(mascot_entries)
            joined = "\n".join(str(e.get("content", "")) for e in mascot_entries)
            self.assertNotIn("자살", joined)
            self.assertIn("[스포일러]", joined)

        dummy_doc = next(d for d in web_build.DOC_SPECS if d.slug == "mascot")
        censor_html = web_build.render_inline('<details><summary>열람 주의</summary>내용</details>', dummy_doc)
        self.assertIn('title="열람 주의"', censor_html)
        self.assertIn('aria-label="열람 주의 (클릭하여 내용 보기)"', censor_html)
        self.assertIn('data-censor-label="열람 주의"', censor_html)
        self.assertIn('<span class="doc-censor-text" aria-hidden="true">내용</span>', censor_html)
        escaped_code = web_build.render_inline("`<details><summary>a</summary>b</details>`", dummy_doc)
        self.assertIn("<code>&lt;details&gt;&lt;summary&gt;a&lt;/summary&gt;b&lt;/details&gt;</code>", escaped_code)
        self.assertNotIn('class="doc-censor"', escaped_code)

    def test_web_accessibility_landmarks(self) -> None:
        from html.parser import HTMLParser

        class _HeadingCollector(HTMLParser):
            def __init__(self) -> None:
                super().__init__()
                self.levels: list[int] = []

            def handle_starttag(self, tag: str, _attrs: list[tuple[str, str | None]]) -> None:
                if len(tag) == 2 and tag[0] == "h" and tag[1].isdigit():
                    self.levels.append(int(tag[1]))

        with tempfile.TemporaryDirectory() as tmp:
            dist = web_build.build_site(Path(tmp) / "dist", quiet=True)
            for rel in ("index.html", "download.html", "docs/01-basics.html"):
                page_html = (dist / rel).read_text(encoding="utf-8")
                self.assertIn('class="skip-link" href="#main-content"', page_html, rel)
                self.assertIn('aria-current="page"', page_html, rel)
                self.assertIn('id="a11y-announcer"', page_html, rel)

            pg_html = (dist / "playground" / "index.html").read_text(encoding="utf-8")
            self.assertIn('class="skip-link" href="#pg-workspace"', pg_html)
            self.assertIn('class="sr-only"', pg_html)
            self.assertIn('id="lang-toggle"', pg_html)
            self.assertIn('<textarea id="repl-input"', pg_html)
            self.assertIn('aria-describedby="repl-hint"', pg_html)
            self.assertIn('id="repl-multiline-bar"', pg_html)
            self.assertIn('id="repl-cancel-btn"', pg_html)
            self.assertIn('id="repl-output" role="log" aria-live="polite"', pg_html)
            self.assertIn('Ctrl+M', pg_html)
            worker_js = (dist / "playground" / "worker.js").read_text(encoding="utf-8")
            self.assertIn("msg.type === 'repl_cancel'", worker_js)

            # Every built HTML page must have >= 1 h1 and no skipped heading levels (e.g. h1 -> h3)
            for hf in sorted(dist.rglob("*.html")):
                hc = _HeadingCollector()
                hc.feed(hf.read_text(encoding="utf-8"))
                self.assertIn(1, hc.levels, str(hf.relative_to(dist)))
                for i in range(1, len(hc.levels)):
                    self.assertLessEqual(
                        hc.levels[i] - hc.levels[i - 1],
                        1,
                        f"Heading level jump in {hf.relative_to(dist)}: {hc.levels}",
                    )

            velvet_css = (dist / "assets" / "alili.css").read_text(encoding="utf-8")
            self.assertIn(":focus-visible", velvet_css)
            self.assertIn("prefers-reduced-motion", velvet_css)
            self.assertIn(".markdown-body a:not(.btn):not(.heading-anchor)", velvet_css)
            self.assertIn("#12080f", velvet_css)

            pg_css = (dist / "playground" / "playground.css").read_text(encoding="utf-8")
            self.assertIn(":focus-visible", pg_css)
            self.assertIn("prefers-reduced-motion", pg_css)


    def test_web_runtime_english_i18n(self) -> None:
        import re as _re

        hangul = _re.compile(r"[가-힣]")
        with tempfile.TemporaryDirectory() as tmp:
            rt = web_runner.WebRuntime(workspace_root=tmp, single_thread=True, lang="en")
            res = json.loads(
                rt.run_workspace(
                    json.dumps({"main.lx": "foreplay { moan(not_defined) } aftercare"}),
                    "main.lx",
                )
            )
            self.assertFalse(res["ok"])
            self.assertEqual(res["errorType"], "LustNameError")
            self.assertIn("Undefined name", res["message"])
            self.assertFalse(hangul.search(res["fullError"]), res["fullError"])

            res_missing = json.loads(
                rt.run_workspace(json.dumps({"a.lx": "foreplay {} aftercare"}), "missing.lx")
            )
            self.assertFalse(res_missing["ok"])
            self.assertIn("not found", res_missing["message"])
            self.assertFalse(hangul.search(res_missing["fullError"]), res_missing["fullError"])

            res_repl = json.loads(rt.repl_eval("climax 1"))
            self.assertFalse(res_repl["ok"])
            self.assertFalse(hangul.search(res_repl["fullError"]), res_repl["fullError"])

            res_ko = json.loads(rt.repl_eval("moan(1 / 0)", lang="ko"))
            self.assertFalse(res_ko["ok"])
            self.assertTrue(hangul.search(res_ko["message"]), res_ko["message"])

            # English example presets in examples.js execute cleanly with zero Hangul output
            examples_js = web_build.build_examples_js()
            prefix = "window.LUSTYX_EXAMPLES = "
            presets = json.loads(examples_js[examples_js.index(prefix) + len(prefix):].rstrip().rstrip(";"))
            for ex_key in ("hello", "hello_world", "demo", "multifile", "concurrency_inspector"):
                ex_events: list[dict] = []
                rt_ex = web_runner.WebRuntime(
                    workspace_root=tmp, emit_fn=ex_events.append, single_thread=True, lang="en"
                )
                ex_res = json.loads(
                    rt_ex.run_workspace(json.dumps(presets[ex_key]["files_en"]), presets[ex_key]["entry"])
                )
                self.assertTrue(ex_res["ok"], (ex_key, ex_res.get("fullError")))
                combined_out = "\n".join(str(e.get("text", "")) for e in ex_events)
                self.assertFalse(hangul.search(combined_out), (ex_key, combined_out))

    def test_web_light_mode_support(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            dist = web_build.build_site(Path(tmp) / "dist", quiet=True)
            self.assertTrue((dist / "assets" / "lustyx-light.svg").is_file())

            for rel in (
                "index.html",
                "en/index.html",
                "download.html",
                "en/download.html",
                "playground/index.html",
            ):
                page_html = (dist / rel).read_text(encoding="utf-8")
                self.assertIn('id="theme-toggle"', page_html, rel)
                self.assertIn("localStorage.getItem('lustyx-theme')", page_html, rel)
                self.assertIn("brand-logo-img", page_html, rel)

            velvet_css = (dist / "assets" / "alili.css").read_text(encoding="utf-8")
            self.assertIn('html[data-theme="light"]', velvet_css)

            pg_css = (dist / "playground" / "playground.css").read_text(encoding="utf-8")
            self.assertIn('html[data-theme="light"]', pg_css)

            monaco_js = (dist / "playground" / "monaco-lustyx.js").read_text(encoding="utf-8")
            self.assertIn("'alili-light'", monaco_js)
            self.assertIn("setTheme:", monaco_js)

    def test_web_asset_cache_busting(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            dist = web_build.build_site(Path(tmp) / "dist", quiet=True)
            for rel in ("index.html", "en/index.html", "download.html", "docs/01-basics.html"):
                page_html = (dist / rel).read_text(encoding="utf-8")
                self.assertRegex(page_html, r"assets/alili\.css\?v=[0-9a-f]{8}", rel)
                self.assertRegex(page_html, r"assets/docs\.js\?v=[0-9a-f]{8}", rel)

            pg_html = (dist / "playground" / "index.html").read_text(encoding="utf-8")
            for pattern in (
                r"\.\./assets/alili\.css\?v=[0-9a-f]{8}",
                r"\./playground\.css\?v=[0-9a-f]{8}",
                r"\./vendor/lustyx-lang\.js\?v=[0-9a-f]{8}",
                r"\./examples\.js\?v=[0-9a-f]{8}",
                r"\./monaco-lustyx\.js\?v=[0-9a-f]{8}",
                r"\./ui-i18n\.js\?v=[0-9a-f]{8}",
                r"\./share-zip\.js\?v=[0-9a-f]{8}",
                r"\./app\.js\?v=[0-9a-f]{8}",
            ):
                self.assertRegex(pg_html, pattern, pattern)

    def test_audit_v131_web_regressions(self) -> None:
        import typing
        from unittest.mock import patch
        from builder import config as wb_config
        from builder import markdown as wb_markdown
        from builder import search as wb_search

        # W1: _KO_SPEC_BY_SLUG imported in search.py; Optional imported in markdown.py
        missing_en = wb_config.DOC_SPECS_EN[0].__class__(
            **{**wb_config.DOC_SPECS_EN[0].__dict__, "src_path": wb_config.REPO_ROOT / "docs" / "en" / "NONEXISTENT.md"}
        )
        sitemap_xml = wb_search.build_sitemap_xml([missing_en])
        self.assertIn("<loc>", sitemap_xml)
        hints = typing.get_type_hints(wb_markdown._read_braced_arg)
        self.assertIn("return", hints)

        with tempfile.TemporaryDirectory() as tmp:
            rt = web_runner.WebRuntime(workspace_root=tmp, single_thread=True)

            # W2: RecursionError converts to OverstimulatedError in both run_workspace & repl_eval
            with patch.object(web_runner.WebInterpreter, "run_file", side_effect=RecursionError("deep")):
                res_ws = json.loads(
                    rt.run_workspace(json.dumps({"main.lx": "foreplay {} aftercare"}), "main.lx")
                )
            self.assertFalse(res_ws["ok"])
            self.assertEqual(res_ws["errorType"], "OverstimulatedError")

            rt.repl_reset()
            with patch.object(web_runner.WebInterpreter, "eval_repl", side_effect=RecursionError("deep")):
                res_repl_rec = json.loads(rt.repl_eval("1 + 1"))
            self.assertFalse(res_repl_rec["ok"])
            self.assertEqual(res_repl_rec["errorType"], "OverstimulatedError")

            # W3: Invalid workspace path in repl_eval returns structured JSON error
            res_bad_ws = json.loads(
                rt.repl_eval("1 + 1", files_json=json.dumps({"../bad.lx": "foreplay {} aftercare"}))
            )
            self.assertFalse(res_bad_ws["ok"])
            self.assertIn("inspector", res_bad_ws)

            # W7: Tracked partners capped at 25 and large collection preview stays bounded
            rt.repl_reset()
            res_partners = json.loads(
                rt.repl_eval(
                    "caress i in 0 edging 30 { touch p = partner(() -> i); p.finish() }"
                )
            )
            self.assertTrue(res_partners["ok"], res_partners.get("fullError"))
            self.assertLessEqual(len(rt._repl_interp._tracked_partners), 25)

            res_big = json.loads(rt.repl_eval("touch big = 1 till 50000"))
            self.assertTrue(res_big["ok"], res_big.get("fullError"))
            big_entry = next(g for g in res_big["inspector"]["globals"] if g["name"] == "big")
            self.assertLessEqual(len(big_entry["value"]), 120)

            # W4: monaco-lustyx.js analysisCache includes lang in cache key
            monaco_src = (REPO_ROOT / "web" / "src" / "playground" / "monaco-lustyx.js").read_text(encoding="utf-8")
            self.assertIn("cached.lang === lang", monaco_src)

            # W8: EN JSON-LD uses /en/ root URL & dist app.js cache-busts worker.js
            dist = web_build.build_site(Path(tmp) / "dist", quiet=True)
            for rel in ("en/index.html", "en/download.html", "en/docs/01-basics.html"):
                page_html = (dist / rel).read_text(encoding="utf-8")
                self.assertIn('"@type": "WebSite"', page_html, rel)
                m = re.search(r'<script type="application/ld\+json">(.*?)</script>', page_html, re.S)
                self.assertIsNotNone(m, rel)
                data = json.loads(m.group(1))
                for node in data["@graph"]:
                    if node["@type"] == "SoftwareApplication" and rel == "en/index.html":
                        self.assertTrue(node["url"].endswith("/en/"), (rel, node["url"]))
                    if node["@type"] == "BreadcrumbList":
                        self.assertTrue(node["itemListElement"][0]["item"].endswith("/en/"), (rel, node))
            app_dist = (dist / "playground" / "app.js").read_text(encoding="utf-8")
            self.assertRegex(app_dist, r"\./worker\.js\?v=[0-9a-f]{8}")

            # W6: markdown inline attribute escaping, unsafe URI blocking & balanced-paren URLs
            ko_doc = wb_config.DOC_SPECS[0]
            img_html = wb_markdown.render_inline("![`code` alt](assets/foo.png)", ko_doc)
            self.assertIn('alt="code alt"', img_html)
            self.assertNotIn('alt="<code>', img_html)
            det_html = wb_markdown.render_inline(
                "<details><summary>See [link](https://example.com)</summary>secret</details>", ko_doc
            )
            self.assertIn('aria-label="See link (클릭하여 내용 보기)"', det_html)
            self.assertNotIn('aria-label="See <a ', det_html)
            self.assertEqual(wb_markdown.rewrite_href("javascript:alert(1)", ko_doc), "#")
            self.assertEqual(wb_markdown.rewrite_href("DATA:text/html,hi", ko_doc), "#")
            wiki_html = wb_markdown.render_inline("[wiki](https://en.wikipedia.org/wiki/Foo_(bar))", ko_doc)
            self.assertIn('href="https://en.wikipedia.org/wiki/Foo_(bar)"', wiki_html)

            # W5: Monaco parity (quote triggerCharacters + shared intellisense duplicate-paren guard)
            self.assertIn("triggerCharacters: ['.', '@', '\"', \"'\"]", monaco_src)
            self.assertIn("Lang.computeCompletions(", monaco_src)
            self.assertIn("Lang.computeHover(", monaco_src)
            self.assertIn("Lang.computeSignatureHelp(", monaco_src)
            intellisense_src = (REPO_ROOT / "lustyx-vscode" / "intellisense.js").read_text(encoding="utf-8")
            self.assertIn("/^\\s*\\(/.test(afterCursor", intellisense_src)

    def test_web_runtime_entrypoint_parity_matrix(self) -> None:
        """Parity matrix: run_workspace and repl_eval must handle the same boundary inputs symmetrically."""
        from unittest.mock import patch

        cases = [
            ("malformed_json", "{bad json", False, None, None),
            ("non_dict_json", "[1, 2]", False, "LustRuntimeError", None),
            ("non_str_value_json", json.dumps({"main.lx": 123}), False, "LustRuntimeError", None),
            ("traversal_path", json.dumps({"../evil.lx": "foreplay {} aftercare"}), False, "LustRuntimeError", None),
            ("recursion_error", None, False, "OverstimulatedError", "recursion"),
            ("lust_exit_7", None, True, None, "exit7"),
            ("lust_type_error", None, False, "LustTypeError", "type_err"),
            ("moan_as_side_effect", None, True, None, "voice"),
        ]

        code_by_mode = {
            "recursion": (
                "foreplay { moan(1) } aftercare",
                "1 + 1",
            ),
            "exit7": (
                'invite "std/session" as s\nforeplay { s.retreat(7) } aftercare',
                'invite "std/session" as s\ns.retreat(7)',
            ),
            "type_err": (
                'foreplay { moan(1 + "a") } aftercare',
                '1 + "a"',
            ),
            "voice": (
                'invite "std/session" as s\n'
                'role Evil { exposed pose voice() { moan("SIDE_EFFECT"); s.retreat(9) } }\n'
                'foreplay { touch e = Evil(); moan("ok") } aftercare',
                'invite "std/session" as s\n'
                'role Evil { exposed pose voice() { moan("SIDE_EFFECT"); s.retreat(9) } }\n'
                'touch e = Evil()\nmoan("ok")',
            ),
        }

        for label, bad_files_json, expect_ok, expect_err_type, mode in cases:
            for entry in ("run_workspace", "repl_eval"):
                events: list[dict] = []
                with self.subTest(case=label, entrypoint=entry), tempfile.TemporaryDirectory() as tmp:
                    rt = web_runner.WebRuntime(workspace_root=tmp, emit_fn=events.append, single_thread=True)
                    if bad_files_json is not None:
                        if entry == "run_workspace":
                            res = json.loads(rt.run_workspace(bad_files_json, "main.lx"))
                        else:
                            res = json.loads(rt.repl_eval("1 + 1", files_json=bad_files_json))
                    else:
                        assert mode is not None
                        ws_code, repl_code = code_by_mode[mode]
                        if mode == "recursion":
                            if entry == "run_workspace":
                                with patch.object(web_runner.WebInterpreter, "run_file", side_effect=RecursionError("deep")):
                                    res = json.loads(rt.run_workspace(json.dumps({"main.lx": ws_code}), "main.lx"))
                            else:
                                with patch.object(web_runner.WebInterpreter, "eval_repl", side_effect=RecursionError("deep")):
                                    res = json.loads(rt.repl_eval(repl_code))
                        elif entry == "run_workspace":
                            res = json.loads(rt.run_workspace(json.dumps({"main.lx": ws_code}), "main.lx"))
                        else:
                            res = json.loads(rt.repl_eval(repl_code))

                    self.assertEqual(res["ok"], expect_ok, (label, entry, res))
                    self.assertIn("inspector", res, (label, entry, res))
                    if expect_err_type is not None:
                        self.assertEqual(res.get("errorType"), expect_err_type, (label, entry, res))
                    if mode == "exit7":
                        self.assertEqual(res.get("exitCode"), 7, (label, entry, res))
                    if mode == "voice":
                        moans = [e["text"] for e in events if e["kind"] == "moan"]
                        self.assertEqual(moans, ["ok"], (label, entry, moans))

        # English inspector pluralization and pendingTasks field for orgy workers
        with tempfile.TemporaryDirectory() as tmp:
            rt_en = web_runner.WebRuntime(workspace_root=tmp, single_thread=True, lang="en")
            code_1 = "foreplay { touch pool = orgy(1); pool.dispatch(() -> 1) } aftercare\n"
            res_1 = json.loads(rt_en.run_workspace(json.dumps({"main.lx": code_1}), "main.lx"))
            self.assertTrue(res_1["ok"], res_1.get("fullError"))
            w1 = res_1["inspector"]["workers"][0]
            self.assertEqual(w1["pendingTasks"], 1)
            self.assertEqual(w1["detail"], "1 pending task")

            code_0 = "foreplay { touch pool = orgy(1); pool.finish() } aftercare\n"
            res_0 = json.loads(rt_en.run_workspace(json.dumps({"main.lx": code_0}), "main.lx"))
            self.assertTrue(res_0["ok"], res_0.get("fullError"))
            w0 = res_0["inspector"]["workers"][0]
            self.assertEqual(w0["pendingTasks"], 0)
            self.assertEqual(w0["detail"], "0 pending tasks")

    def test_std_smut_web_workspace_sandbox(self) -> None:
        with tempfile.TemporaryDirectory() as outer_tmp:
            outer = Path(outer_tmp)
            ws = outer / "workspace"
            sibling = outer / "workspace2"
            sibling.mkdir()
            (sibling / "secret.txt").write_text("TOP_SECRET", encoding="utf-8")
            outside = outer / "outside.txt"
            outside.write_text("NOPE", encoding="utf-8")

            events: list[dict] = []
            rt = web_runner.WebRuntime(workspace_root=str(ws), emit_fn=events.append, single_thread=True)
            files = {
                "data.txt": "hello\nworld\n",
                "main.lx": (
                    'invite "std/smut" as smut\n'
                    "foreplay {\n"
                    '  swear(smut.exists("data.txt"))\n'
                    '  swear(smut.readpages("data.txt") == ["hello", "world"])\n'
                    '  smut.inscribe("gen.txt", "ok")\n'
                    '  smut.scribble("gen.txt", "!")\n'
                    '  swear(smut.devour("gen.txt") == "ok!")\n'
                    '  swear(smut.size("gen.txt") == 3)\n'
                    '  smut.burn("gen.txt")\n'
                    '  swear(not smut.exists("gen.txt"))\n'
                    '  moan("smut-web-ok")\n'
                    "} aftercare\n"
                ),
            }
            res = json.loads(rt.run_workspace(json.dumps(files), "main.lx"))
            self.assertTrue(res["ok"], res.get("fullError"))
            self.assertEqual([e["text"] for e in events if e["kind"] == "moan"], ["smut-web-ok"])

            # Sandbox escapes must raise SmutError (including exists())
            outside_posix = str(outside).replace("\\", "/")
            for bad_path in ("../outside.txt", "../workspace2/secret.txt", "/etc/passwd", outside_posix):
                code_read = f'invite "std/smut" as smut\nforeplay {{ smut.devour({json.dumps(bad_path)}) }} aftercare\n'
                r_bad = json.loads(rt.run_workspace(json.dumps({"main.lx": code_read}), "main.lx"))
                self.assertFalse(r_bad["ok"], bad_path)
                self.assertEqual(r_bad["errorType"], "SmutError", (bad_path, r_bad))

                code_exists = f'invite "std/smut" as smut\nforeplay {{ smut.exists({json.dumps(bad_path)}) }} aftercare\n'
                r_ex = json.loads(rt.run_workspace(json.dumps({"main.lx": code_exists}), "main.lx"))
                self.assertFalse(r_ex["ok"], bad_path)
                self.assertEqual(r_ex["errorType"], "SmutError", (bad_path, r_ex))

            # Web REPL works with std/smut even without files_json
            rt.repl_reset()
            r_w = json.loads(rt.repl_eval('invite "std/smut" as smut\nsmut.inscribe("repl.txt", "hi")'))
            self.assertTrue(r_w["ok"], r_w.get("fullError"))
            r_r = json.loads(rt.repl_eval('smut.devour("repl.txt")'))
            self.assertTrue(r_r["ok"], r_r.get("fullError"))
            self.assertEqual(r_r.get("value"), "hi")

            # W1: Web REPL with files_json on every call preserves std/smut-created files
            # while still incrementally updating/removing editor-owned files.
            rt.repl_reset()
            editor_files = {"main.lx": 'foreplay { moan("v1") } aftercare\n', "notes/a.lx": "chastity A = 1\n"}
            r1 = json.loads(
                rt.repl_eval(
                    'invite "std/smut" as smut\nsmut.inscribe("memo.txt", "hello")',
                    files_json=json.dumps(editor_files),
                )
            )
            self.assertTrue(r1["ok"], r1.get("fullError"))
            r2 = json.loads(
                rt.repl_eval(
                    'smut.devour("memo.txt")',
                    files_json=json.dumps(editor_files),
                )
            )
            self.assertTrue(r2["ok"], r2.get("fullError"))
            self.assertEqual(r2.get("value"), "hello")

            # Removing an editor-owned file removes it and its empty parent dir, without deleting memo.txt
            updated_files = {"main.lx": 'foreplay { moan("v2") } aftercare\n'}
            r3 = json.loads(
                rt.repl_eval(
                    'smut.exists("notes/a.lx")',
                    files_json=json.dumps(updated_files),
                )
            )
            self.assertTrue(r3["ok"], r3.get("fullError"))
            self.assertEqual(r3.get("value"), "soft")
            r4 = json.loads(
                rt.repl_eval(
                    'smut.devour("memo.txt")',
                    files_json=json.dumps(updated_files),
                )
            )
            self.assertTrue(r4["ok"], r4.get("fullError"))
            self.assertEqual(r4.get("value"), "hello")
            self.assertFalse((ws / "notes").exists())

    def test_en_vscode_docs_korean_toggle_link(self) -> None:
        """W4: English VS Code extension page must link '한국어' to ../../docs/vscode-extension.html."""
        web_dir = str(REPO_ROOT / "web")
        if web_dir not in sys.path:
            sys.path.insert(0, web_dir)
        from builder import config, markdown

        en_vscode_doc = next(d for d in config.DOC_SPECS_EN if d.slug == "vscode-extension")
        self.assertEqual(
            markdown.rewrite_href("README.md", en_vscode_doc),
            "../../docs/vscode-extension.html",
        )

    def test_workspace_path_collision_guard(self) -> None:
        """W6: colliding file/directory prefixes must return structured LustRuntimeError (not FileExistsError)."""
        with tempfile.TemporaryDirectory() as tmp:
            rt = web_runner.WebRuntime(workspace_root=Path(tmp) / "ws")
            colliding = json.dumps({"main.lx": "foreplay {} aftercare", "main.lx/sub.lx": "touch a = 1"})
            r_run = json.loads(rt.run_workspace(colliding, entry_file="main.lx"))
            self.assertFalse(r_run["ok"])
            self.assertEqual(r_run["errorType"], "LustRuntimeError")
            r_repl = json.loads(rt.repl_eval("1 + 1", files_json=colliding))
            self.assertFalse(r_repl["ok"])
            self.assertEqual(r_repl["errorType"], "LustRuntimeError")

    def test_round3_web_runner_and_highlighter_regressions(self) -> None:
        """C2, C3, C5 regressions: path escapes/duplicates, atomic incremental sync, buffer state, unicode highlighting."""
        with tempfile.TemporaryDirectory() as tmp:
            ws = Path(tmp) / "ws"
            rt = web_runner.WebRuntime(workspace_root=ws)

            # C2: null byte, trailing slash, drive-letter escape, duplicate normalized paths
            for bad_name in ("main.lx\x00", "main.lx/", "sub\\a.lx/", "D:/outside.lx", "C:rel.lx"):
                with self.subTest(bad_name=bad_name):
                    with self.assertRaises(lustyx.LustRuntimeError):
                        rt._safe_workspace_path(bad_name)
            r_null = json.loads(rt.run_workspace(json.dumps({"main.lx\x00": "foreplay {} aftercare"}), "main.lx"))
            self.assertFalse(r_null["ok"])
            self.assertEqual(r_null["errorType"], "LustRuntimeError")
            r_dup = json.loads(rt.run_workspace(json.dumps({"a.lx": "touch x = 1", "./a.lx": "touch y = 2"}), "a.lx"))
            self.assertFalse(r_dup["ok"])
            self.assertEqual(r_dup["errorType"], "LustRuntimeError")

            # C3: incremental sync collision leaves no orphan files & preserves open REPL buffer needsMore=True
            r_setup = json.loads(rt.repl_eval('invite "std/smut" as smut\nsmut.inscribe("dir", "x")'))
            self.assertTrue(r_setup["ok"], r_setup.get("fullError"))
            r_open = json.loads(rt.repl_eval("pose f() {"))
            self.assertTrue(r_open["ok"])
            self.assertTrue(r_open["needsMore"])
            r_fail = json.loads(
                rt.repl_eval(
                    "}",
                    files_json=json.dumps({"orphan.lx": "touch x = 1", "dir/b.lx": "touch y = 2"}),
                )
            )
            self.assertFalse(r_fail["ok"])
            self.assertEqual(r_fail["errorType"], "LustRuntimeError")
            self.assertTrue(r_fail["needsMore"], "Open REPL buffer must report needsMore=True on sync failure")
            self.assertFalse((ws / "orphan.lx").exists(), "Failed incremental sync must not leave orphan.lx on disk")

        # C5: web highlighter supports Unicode identifiers without splitting trailing keywords/digits
        web_dir = str(REPO_ROOT / "web")
        if web_dir not in sys.path:
            sys.path.insert(0, web_dir)
        from builder import highlighter

        self.assertNotIn('tok-kw-decl">role', highlighter.highlight_lustyx("touch 변수role = 1"))
        self.assertIn("값1 ", highlighter.highlight_lustyx("touch 값1 = 10"))
        self.assertIn('<span class="tok-func">계산</span>', highlighter.highlight_lustyx("계산(1)"))

        # Issue #49: _safe_preview and WebRuntime handle deeply nested lists cleanly
        deep_list: list = [1]
        for _ in range(500):
            deep_list = [deep_list]
        preview = web_runner._safe_preview(deep_list)
        self.assertIn("[...]", preview)
        with tempfile.TemporaryDirectory() as tmp:
            rt = web_runner.WebRuntime(workspace_root=tmp, single_thread=True)
            res = json.loads(
                rt.run_workspace(
                    json.dumps(
                        {
                            "main.lx": (
                                "foreplay {\n"
                                "  touch a = [1]\n"
                                "  caress i in 0 edging 500 { a = [a] }\n"
                                "  moan(a)\n"
                                "} aftercare\n"
                            )
                        }
                    ),
                    "main.lx",
                )
            )
            self.assertFalse(res["ok"])
            self.assertEqual(res["errorType"], "OverstimulatedError")
            self.assertIn("inspector", res)


if __name__ == "__main__":
    unittest.main()
