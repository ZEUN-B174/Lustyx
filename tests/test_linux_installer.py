"""Execution tests for the Linux self-extracting (.run) Setup Wizard."""

from __future__ import annotations

import importlib.util
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
LINUX_INSTALLER_DIR = REPO_ROOT / "installer" / "linux"
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
EXPECTED_ICON_SIZES = (16, 24, 32, 48, 64, 128, 256)


def _load_builder():
    builder_path = LINUX_INSTALLER_DIR / "build_installer.py"
    spec = importlib.util.spec_from_file_location("lustyx_linux_builder", builder_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _create_mock_bundle(bundle_dir: Path, version: str, extra_so: str = "libmock.so") -> None:
    bundle_dir.mkdir(parents=True, exist_ok=True)
    bin_path = bundle_dir / "lustyx"
    bin_path.write_text(
        f"""#!/bin/sh
if [ "${{1:-}}" = "--version" ]; then
    echo "Lustyx {version}"
    exit 0
fi
if [ "${{1:-}}" = "--fail" ]; then
    exit 7
fi
echo "MOCK_LUSTYX {version} $*"
""",
        encoding="utf-8",
    )
    os.chmod(bin_path, 0o755)
    (bundle_dir / extra_so).write_bytes(b"mock-shared-lib")


def _make_isolated_env(home_dir: Path, *, shell: str = "/bin/bash", lang: str = "en_US.UTF-8") -> dict[str, str]:
    data_home = home_dir / ".local" / "share"
    cache_home = home_dir / ".cache"
    return {
        "PATH": "/usr/local/bin:/usr/bin:/bin",
        "HOME": str(home_dir),
        "XDG_DATA_HOME": str(data_home),
        "XDG_CACHE_HOME": str(cache_home),
        "SHELL": shell,
        "LANG": lang,
        "LC_ALL": lang,
        "LUSTYX_RUN_NO_PAUSE": "1",
    }


@unittest.skipIf(sys.platform == "win32", "Linux installer execution tests require a POSIX environment")
class TestLinuxInstaller(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp_root = Path(self._tmp.name)
        self.builder = _load_builder()

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _build_run(self, version: str = "0.1.3", arch: str = "x64", extra_so: str = "libmock.so") -> Path:
        bundle_dir = self.tmp_root / f"bundle-{version}"
        _create_mock_bundle(bundle_dir, version=version, extra_so=extra_so)
        out_run = self.tmp_root / f"lustyx-setup-linux-{arch}-{version}.run"
        return self.builder.build_linux_installer(
            source_dir=bundle_dir,
            output_path=out_run,
            version=version,
            arch=arch,
            repo_root=REPO_ROOT,
        )

    def test_shell_scripts_pass_posix_syntax_check(self) -> None:
        scripts = [
            str(LINUX_INSTALLER_DIR / "wizard.sh"),
            str(LINUX_INSTALLER_DIR / "uninstall.sh"),
            str(LINUX_INSTALLER_DIR / "lustyx-run.sh"),
        ]
        proc = subprocess.run(["sh", "-n", *scripts], capture_output=True, text=True)
        self.assertEqual(proc.returncode, 0, proc.stderr)

    def test_self_extractor_check_version_help_and_extract(self) -> None:
        run_file = self._build_run(version="0.1.3", arch="x64")

        ver = subprocess.run([str(run_file), "--version"], capture_output=True, text=True)
        self.assertEqual(ver.returncode, 0, ver.stderr)
        self.assertIn("Lustyx 0.1.3 (x64 installer)", ver.stdout)

        hlp = subprocess.run([str(run_file), "--help"], capture_output=True, text=True)
        self.assertEqual(hlp.returncode, 0, hlp.stderr)
        self.assertIn("--extract-only", hlp.stdout)

        chk = subprocess.run([str(run_file), "--check"], capture_output=True, text=True)
        self.assertEqual(chk.returncode, 0, chk.stderr)
        self.assertIn("SHA-256 OK", chk.stdout)

        extract_dir = self.tmp_root / "extracted"
        ext = subprocess.run([str(run_file), "--extract-only", str(extract_dir)], capture_output=True, text=True)
        self.assertEqual(ext.returncode, 0, ext.stderr)
        self.assertTrue((extract_dir / "wizard.sh").is_file())
        self.assertTrue((extract_dir / "uninstall.sh").is_file())
        self.assertTrue((extract_dir / "lustyx-run.sh").is_file())
        self.assertTrue((extract_dir / "bundle" / "lustyx").is_file())
        self.assertEqual((extract_dir / "VERSION").read_text(encoding="utf-8").strip(), "0.1.3")

        # Flip one byte in the embedded payload and confirm --check fails
        corrupted = self.tmp_root / "corrupted.run"
        raw = bytearray(run_file.read_bytes())
        raw[-1] ^= 0xFF
        corrupted.write_bytes(bytes(raw))
        os.chmod(corrupted, 0o755)
        bad_chk = subprocess.run([str(corrupted), "--check"], capture_output=True, text=True)
        self.assertNotEqual(bad_chk.returncode, 0)
        self.assertIn("mismatch", bad_chk.stderr.lower())

    def test_unattended_install_en_desktop_and_uninstall(self) -> None:
        run_file = self._build_run(version="0.1.3", arch="x64")
        home = self.tmp_root / "home-en"
        home.mkdir()
        bashrc = home / ".bashrc"
        bashrc.write_text("# user personal config\nexport FOO=bar\n", encoding="utf-8")
        env = _make_isolated_env(home)

        install = subprocess.run(
            [str(run_file), "--yes", "--lang", "en", "--desktop-icon"],
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertEqual(install.returncode, 0, install.stdout + install.stderr)

        install_dir = home / ".local" / "share" / "lustyx"
        data_dir = home / ".local" / "share"
        bin_link = home / ".local" / "bin" / "lustyx"
        self.assertTrue(bin_link.is_symlink())
        self.assertTrue((install_dir / "bin" / "lustyx").is_file())
        self.assertTrue((install_dir / "bin" / "lustyx-run.sh").is_file())
        self.assertTrue((install_dir / "uninstall.sh").is_file())
        self.assertTrue((install_dir / "LICENSE").is_file())
        self.assertEqual((install_dir / "VERSION").read_text(encoding="utf-8").strip(), "0.1.3")
        self.assertTrue((install_dir / "install-manifest.env").is_file())

        # Symlink execution works
        exec_res = subprocess.run([str(bin_link), "--version"], env=env, capture_output=True, text=True)
        self.assertEqual(exec_res.returncode, 0, exec_res.stderr)
        self.assertEqual(exec_res.stdout.strip(), "Lustyx 0.1.3")

        # lustyx-run.sh forwards exit code 0 and non-zero without hanging
        run_ok = subprocess.run(
            [str(install_dir / "bin" / "lustyx-run.sh"), "hello.lx"],
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertEqual(run_ok.returncode, 0, run_ok.stderr)
        self.assertIn("Execution finished.", run_ok.stdout)

        run_fail = subprocess.run(
            [str(install_dir / "bin" / "lustyx-run.sh"), "--fail"],
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertEqual(run_fail.returncode, 7)
        self.assertIn("exited with code 7", run_fail.stdout)

        # Icons installed for all 7 sizes with valid PNG headers
        for size in EXPECTED_ICON_SIZES:
            app_png = data_dir / "icons" / "hicolor" / f"{size}x{size}" / "apps" / "lustyx.png"
            mime_png = data_dir / "icons" / "hicolor" / f"{size}x{size}" / "mimetypes" / "text-x-lustyx.png"
            self.assertTrue(app_png.is_file(), str(app_png))
            self.assertTrue(app_png.read_bytes().startswith(PNG_SIGNATURE))
            self.assertTrue(mime_png.is_file(), str(mime_png))
            self.assertTrue(mime_png.read_bytes().startswith(PNG_SIGNATURE))

        # MIME XML and .desktop files
        mime_xml = (data_dir / "mime" / "packages" / "lustyx.xml").read_text(encoding="utf-8")
        self.assertIn("text/x-lustyx", mime_xml)
        self.assertIn('<generic-icon name="text-x-lustyx"/>', mime_xml)
        self.assertIn('pattern="*.lx"', mime_xml)

        repl_desktop = (data_dir / "applications" / "lustyx-repl.desktop").read_text(encoding="utf-8")
        self.assertIn("--lang en", repl_desktop)
        docs_desktop = (data_dir / "applications" / "lustyx-docs.desktop").read_text(encoding="utf-8")
        self.assertIn("https://zeun-b174.github.io/Lustyx/en/", docs_desktop)
        self.assertTrue((data_dir / "applications" / "lustyx-run.desktop").is_file())
        self.assertTrue((data_dir / "applications" / "lustyx-uninstall.desktop").is_file())
        self.assertTrue((home / "Desktop" / "lustyx-repl.desktop").is_file())

        # Shell profile markers added while keeping user config
        rc_text = bashrc.read_text(encoding="utf-8")
        self.assertIn("export FOO=bar", rc_text)
        self.assertIn("# Lustyx-Wizard-PATH", rc_text)
        self.assertIn('export LUSTYX_LANG="en" # Lustyx-Wizard-Lang', rc_text)

        # Uninstall via installer --uninstall --yes
        uninst = subprocess.run(
            [str(run_file), "--uninstall", "--yes"],
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertEqual(uninst.returncode, 0, uninst.stdout + uninst.stderr)
        self.assertFalse(install_dir.exists())
        self.assertFalse(bin_link.exists())
        self.assertFalse((data_dir / "mime" / "packages" / "lustyx.xml").exists())
        self.assertFalse((data_dir / "applications" / "lustyx-repl.desktop").exists())
        self.assertFalse((data_dir / "applications" / "lustyx-run.desktop").exists())
        self.assertFalse((data_dir / "applications" / "lustyx-docs.desktop").exists())
        self.assertFalse((data_dir / "applications" / "lustyx-uninstall.desktop").exists())
        self.assertFalse((home / "Desktop" / "lustyx-repl.desktop").exists())
        for size in EXPECTED_ICON_SIZES:
            self.assertFalse((data_dir / "icons" / "hicolor" / f"{size}x{size}" / "apps" / "lustyx.png").exists())
            self.assertFalse((data_dir / "icons" / "hicolor" / f"{size}x{size}" / "mimetypes" / "text-x-lustyx.png").exists())

        rc_after = bashrc.read_text(encoding="utf-8")
        self.assertIn("export FOO=bar", rc_after)
        self.assertNotIn("# Lustyx-Wizard-PATH", rc_after)
        self.assertNotIn("# Lustyx-Wizard-Lang", rc_after)

    def test_korean_install_preserves_unmanaged_lang_and_cleans_legacy_script(self) -> None:
        run_file = self._build_run(version="0.1.3", arch="x64")

        # 1. Unmanaged LUSTYX_LANG is NOT overwritten by English install
        home_manual = self.tmp_root / "home-manual"
        home_manual.mkdir()
        rc_manual = home_manual / ".bashrc"
        rc_manual.write_text('export LUSTYX_LANG="ko"\n', encoding="utf-8")
        env_manual = _make_isolated_env(home_manual)
        res = subprocess.run([str(run_file), "--yes", "--lang", "en"], env=env_manual, capture_output=True, text=True)
        self.assertEqual(res.returncode, 0, res.stderr)
        self.assertEqual(rc_manual.read_text(encoding="utf-8").count("LUSTYX_LANG"), 1)
        self.assertIn('export LUSTYX_LANG="ko"', rc_manual.read_text(encoding="utf-8"))
        self.assertNotIn("# Lustyx-Wizard-Lang", rc_manual.read_text(encoding="utf-8"))

        # 2. Legacy install.sh binary + cache + # Lustyx-Lang cleaned when migrating via Korean install
        home_legacy = self.tmp_root / "home-legacy"
        legacy_bin = home_legacy / ".local" / "bin" / "lustyx"
        legacy_bin.parent.mkdir(parents=True)
        legacy_bin.write_text('#!/bin/sh\necho "Lustyx 0.1.1"\n', encoding="utf-8")
        os.chmod(legacy_bin, 0o755)
        cache_dir = home_legacy / ".cache" / "Lustyx" / "cache" / "0.1.1"
        cache_dir.mkdir(parents=True)
        (cache_dir / "data").write_text("old", encoding="utf-8")
        rc_legacy = home_legacy / ".bashrc"
        rc_legacy.write_text('export LUSTYX_LANG="en" # Lustyx-Lang\n', encoding="utf-8")
        env_legacy = _make_isolated_env(home_legacy, lang="ko_KR.UTF-8")

        mig = subprocess.run([str(run_file), "--yes", "--lang", "ko"], env=env_legacy, capture_output=True, text=True)
        self.assertEqual(mig.returncode, 0, mig.stdout + mig.stderr)
        self.assertTrue(legacy_bin.is_symlink())
        self.assertFalse(cache_dir.exists())
        self.assertNotIn("# Lustyx-Lang", rc_legacy.read_text(encoding="utf-8"))
        docs_desktop = (home_legacy / ".local" / "share" / "applications" / "lustyx-docs.desktop").read_text(encoding="utf-8")
        self.assertIn("https://zeun-b174.github.io/Lustyx/\n", docs_desktop)
        self.assertNotIn("/en/", docs_desktop)

    def test_upgrade_reinstall_downgrade_stale_cleanup_and_option_toggle(self) -> None:
        home = self.tmp_root / "home-ver"
        home.mkdir()
        env = _make_isolated_env(home)
        install_dir = home / ".local" / "share" / "lustyx"

        v_old = self._build_run(version="0.1.0", extra_so="libold.so")
        v_cur = self._build_run(version="0.1.3", extra_so="libcur.so")
        v_new = self._build_run(version="9.9.9", extra_so="libnew.so")

        r1 = subprocess.run([str(v_old), "--yes", "--lang", "en"], env=env, capture_output=True, text=True)
        self.assertEqual(r1.returncode, 0, r1.stderr)
        self.assertIn("Fresh install (0.1.0)", r1.stdout)
        self.assertTrue((install_dir / "bin" / "libold.so").is_file())

        # Upgrade 0.1.0 -> 0.1.3 clears stale libold.so
        r2 = subprocess.run([str(v_cur), "--yes", "--lang", "en"], env=env, capture_output=True, text=True)
        self.assertEqual(r2.returncode, 0, r2.stderr)
        self.assertIn("Update (0.1.0 -> 0.1.3)", r2.stdout)
        self.assertFalse((install_dir / "bin" / "libold.so").exists())
        self.assertTrue((install_dir / "bin" / "libcur.so").is_file())

        # Reinstall with options disabled removes MIME, menu, and PATH marker
        r3 = subprocess.run(
            [str(v_cur), "--yes", "--lang", "en", "--no-assoc", "--no-menu", "--no-path"],
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertEqual(r3.returncode, 0, r3.stderr)
        self.assertIn("Reinstall / Modify options (0.1.3)", r3.stdout)
        self.assertFalse((home / ".local" / "share" / "mime" / "packages" / "lustyx.xml").exists())
        self.assertFalse((home / ".local" / "share" / "applications" / "lustyx-repl.desktop").exists())
        self.assertNotIn("# Lustyx-Wizard-PATH", (home / ".bashrc").read_text(encoding="utf-8"))

        # Install 9.9.9 then downgrade to 0.1.3
        r4 = subprocess.run([str(v_new), "--yes", "--lang", "en"], env=env, capture_output=True, text=True)
        self.assertEqual(r4.returncode, 0, r4.stderr)
        r5 = subprocess.run([str(v_cur), "--yes", "--lang", "en"], env=env, capture_output=True, text=True)
        self.assertEqual(r5.returncode, 0, r5.stderr)
        self.assertIn("Overwrite with older version (9.9.9 -> 0.1.3)", r5.stdout)

    def test_interactive_cli_wizard_end_to_end(self) -> None:
        run_file = self._build_run(version="0.1.3", arch="x64")
        home = self.tmp_root / "home-cli"
        home.mkdir()
        custom_dir = home / "custom-lustyx"
        env = _make_isolated_env(home)

        # Answers: lang=2(en), proceed=Y, agree=Y, dir=custom_dir,
        #          path=Y, assoc=Y, menu=Y, desktop=y, lang_persist=Y, ready=Y
        answers = f"2\nY\nY\n{custom_dir}\nY\nY\nY\ny\nY\nY\n"
        res = subprocess.run(
            [str(run_file), "--ui", "cli"],
            env=env,
            input=answers,
            capture_output=True,
            text=True,
        )
        self.assertEqual(res.returncode, 0, res.stdout + res.stderr)
        self.assertTrue((custom_dir / "bin" / "lustyx").is_file())
        self.assertTrue((home / ".local" / "bin" / "lustyx").is_symlink())
        self.assertTrue((home / "Desktop" / "lustyx-repl.desktop").is_file())

        uninst = subprocess.run(
            [str(custom_dir / "uninstall.sh"), "--yes"],
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertEqual(uninst.returncode, 0, uninst.stdout + uninst.stderr)
        self.assertFalse(custom_dir.exists())

    def test_custom_bin_dir_cleans_legacy_default_cli_install(self) -> None:
        run_file = self._build_run(version="0.1.3", arch="x64")
        home = self.tmp_root / "home-custom-bin"
        legacy_bin = home / ".local" / "bin" / "lustyx"
        legacy_bin.parent.mkdir(parents=True)
        legacy_bin.write_text('#!/bin/sh\necho "Lustyx 0.1.1"\n', encoding="utf-8")
        os.chmod(legacy_bin, 0o755)
        cache_dir = home / ".cache" / "Lustyx" / "cache" / "0.1.1"
        cache_dir.mkdir(parents=True)
        (cache_dir / "data").write_text("old", encoding="utf-8")
        bashrc = home / ".bashrc"
        bashrc.write_text('export LUSTYX_LANG="en" # Lustyx-Lang\n', encoding="utf-8")

        custom_bin = home / "custom-bin"
        env = _make_isolated_env(home, lang="ko_KR.UTF-8")

        res = subprocess.run(
            [str(run_file), "--yes", "--lang", "ko", "--bin-dir", str(custom_bin)],
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertEqual(res.returncode, 0, res.stdout + res.stderr)
        self.assertFalse(legacy_bin.exists())
        self.assertFalse(cache_dir.exists())
        self.assertNotIn("# Lustyx-Lang", bashrc.read_text(encoding="utf-8"))

        new_link = custom_bin / "lustyx"
        self.assertTrue(new_link.is_symlink())
        ver = subprocess.run([str(new_link), "--version"], env=env, capture_output=True, text=True)
        self.assertEqual(ver.returncode, 0, ver.stderr)
        self.assertEqual(ver.stdout.strip(), "Lustyx 0.1.3")

    def test_path_normalization_safety_and_desktop_exec_escaping(self) -> None:
        run_file = self._build_run(version="0.1.3", arch="x64")
        home = self.tmp_root / "home-paths"
        home.mkdir()
        env = _make_isolated_env(home)

        # 1. Trailing slash and dotdot resolving to $HOME must be rejected
        for bad_dir in (f"{home}/", f"{home}/sub/.."):
            bad = subprocess.run(
                [str(run_file), "--yes", "--lang", "en", "--dir", bad_dir],
                env=env,
                capture_output=True,
                text=True,
            )
            self.assertNotEqual(bad.returncode, 0, f"Expected failure for {bad_dir}")
            self.assertFalse((home / "bin").exists())
            self.assertFalse((home / "install-manifest.env").exists())

        # 2. Relative --dir and --bin-dir resolve to absolute paths (no broken relative symlink)
        work_dir = self.tmp_root / "rel-cwd"
        work_dir.mkdir()
        rel_res = subprocess.run(
            [str(run_file), "--yes", "--lang", "en", "--dir", "./rel-lustyx", "--bin-dir", "./rel-bin"],
            cwd=work_dir,
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertEqual(rel_res.returncode, 0, rel_res.stdout + rel_res.stderr)
        rel_link = work_dir / "rel-bin" / "lustyx"
        self.assertTrue(rel_link.is_symlink())
        self.assertTrue(os.path.isabs(os.readlink(rel_link)), os.readlink(rel_link))
        self.assertTrue(rel_link.exists())
        repl_desktop = (home / ".local" / "share" / "applications" / "lustyx-repl.desktop").read_text(encoding="utf-8")
        self.assertIn(f'Exec="{(work_dir / "rel-lustyx" / "bin" / "lustyx")}"', repl_desktop)

        # 3. Tilde expansion ~/tilde-lustyx installs under $HOME
        tilde_res = subprocess.run(
            [str(run_file), "--yes", "--lang", "en", "--dir", "~/tilde-lustyx"],
            cwd=work_dir,
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertEqual(tilde_res.returncode, 0, tilde_res.stdout + tilde_res.stderr)
        self.assertTrue((home / "tilde-lustyx" / "bin" / "lustyx").is_file())
        self.assertFalse((work_dir / "~").exists())

        # 4. Special characters (spaces, %, $) are escaped properly in .desktop Exec=
        special_dir = home / "lustyx 100% $dir"
        sp_res = subprocess.run(
            [str(run_file), "--yes", "--lang", "en", "--dir", str(special_dir)],
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertEqual(sp_res.returncode, 0, sp_res.stdout + sp_res.stderr)
        run_desktop = (home / ".local" / "share" / "applications" / "lustyx-run.desktop").read_text(encoding="utf-8")
        self.assertIn("100%%", run_desktop)
        self.assertIn(r"\$dir", run_desktop)
        repl_sp = (home / ".local" / "share" / "applications" / "lustyx-repl.desktop").read_text(encoding="utf-8")
        self.assertIn("100%%", repl_sp)
        self.assertIn(r"\$dir", repl_sp)
        uninst_sp = (home / ".local" / "share" / "applications" / "lustyx-uninstall.desktop").read_text(encoding="utf-8")
        self.assertIn("100%%", uninst_sp)
        self.assertIn(r"\$dir", uninst_sp)

        uninst = subprocess.run(
            [str(special_dir / "uninstall.sh"), "--yes"],
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertEqual(uninst.returncode, 0, uninst.stdout + uninst.stderr)
        self.assertFalse(special_dir.exists())

    def test_corrupted_installer_fails_before_extract_on_normal_run(self) -> None:
        run_file = self._build_run(version="0.1.3", arch="x64")
        corrupted = self.tmp_root / "corrupted-exec.run"
        raw = bytearray(run_file.read_bytes())
        raw[-1] ^= 0xFF
        corrupted.write_bytes(bytes(raw))
        os.chmod(corrupted, 0o755)

        home = self.tmp_root / "home-corrupt"
        home.mkdir()
        env = _make_isolated_env(home)
        res = subprocess.run([str(corrupted), "--yes", "--lang", "en"], env=env, capture_output=True, text=True)
        self.assertNotEqual(res.returncode, 0)
        self.assertIn("mismatch", res.stderr.lower())
        self.assertFalse((home / ".local" / "share" / "lustyx").exists())

    def test_ui_escaping_invariants_for_zenity_and_whiptail(self) -> None:
        wizard_src = (LINUX_INSTALLER_DIR / "wizard.sh").read_text(encoding="utf-8")
        uninst_src = (LINUX_INSTALLER_DIR / "uninstall.sh").read_text(encoding="utf-8")
        for flag in ("--question", "--error", "--info"):
            self.assertIn(f"zenity {flag} --no-markup", wizard_src)
        for flag in ("--question", "--info"):
            self.assertIn(f"zenity {flag} --no-markup", uninst_src)
        self.assertNotIn(r'$(cat "$lic_file")\n\n', wizard_src)

    def test_mimeapps_cleanup_on_no_assoc_and_uninstall(self) -> None:
        run_file = self._build_run(version="0.1.3", arch="x64")
        home = self.tmp_root / "home-mimeapps"
        config_home = home / ".config"
        config_home.mkdir(parents=True)
        mimeapps = config_home / "mimeapps.list"
        env = _make_isolated_env(home)
        env["XDG_CONFIG_HOME"] = str(config_home)

        initial_content = "[Default Applications]\ntext/plain=org.example.Editor.desktop\ntext/x-lustyx=lustyx-run.desktop\n"
        mimeapps.write_text(initial_content, encoding="utf-8")

        # 1. Reinstall with --no-assoc cleans only text/x-lustyx entry
        res1 = subprocess.run([str(run_file), "--yes", "--lang", "en", "--no-assoc"], env=env, capture_output=True, text=True)
        self.assertEqual(res1.returncode, 0, res1.stderr)
        after_no_assoc = mimeapps.read_text(encoding="utf-8")
        self.assertIn("text/plain=org.example.Editor.desktop", after_no_assoc)
        self.assertNotIn("text/x-lustyx=lustyx-run.desktop", after_no_assoc)

        # 2. Seed again and verify uninstall.sh cleans only text/x-lustyx entry
        mimeapps.write_text(initial_content, encoding="utf-8")
        uninst = subprocess.run([str(home / ".local" / "share" / "lustyx" / "uninstall.sh"), "--yes"], env=env, capture_output=True, text=True)
        self.assertEqual(uninst.returncode, 0, uninst.stderr)
        after_uninst = mimeapps.read_text(encoding="utf-8")
        self.assertIn("text/plain=org.example.Editor.desktop", after_uninst)
        self.assertNotIn("text/x-lustyx=lustyx-run.desktop", after_uninst)

    def test_install_sh_wizard_conflict_detection_and_lang_dedup(self) -> None:
        run_file = self._build_run(version="0.1.3", arch="x64")
        install_sh = REPO_ROOT / "install.sh"
        home = self.tmp_root / "home-conflict"
        home.mkdir()
        bashrc = home / ".bashrc"
        bashrc.write_text("# user header\n", encoding="utf-8")
        env = _make_isolated_env(home)

        # Install wizard in English (writes # Lustyx-Wizard-Lang)
        wiz = subprocess.run([str(run_file), "--yes", "--lang", "en"], env=env, capture_output=True, text=True)
        self.assertEqual(wiz.returncode, 0, wiz.stderr)
        bin_link = home / ".local" / "bin" / "lustyx"
        self.assertTrue(bin_link.is_symlink())
        self.assertIn("# Lustyx-Wizard-Lang", bashrc.read_text(encoding="utf-8"))

        # install.sh --uninstall must refuse to orphan wizard files
        uninst = subprocess.run(["sh", str(install_sh), "--uninstall"], env=env, capture_output=True, text=True)
        self.assertEqual(uninst.returncode, 0, uninst.stdout + uninst.stderr)
        self.assertIn("uninstall.sh", uninst.stdout)
        self.assertTrue(bin_link.is_symlink())
        self.assertTrue((home / ".local" / "share" / "lustyx" / "uninstall.sh").is_file())

        # install.sh --from-local --lang ko warns about wizard and replaces # Lustyx-Wizard-Lang without duplicating
        mock_bin = self.tmp_root / "mock-cli-lustyx"
        mock_bin.write_text('#!/bin/sh\necho "Lustyx 0.1.4"\n', encoding="utf-8")
        os.chmod(mock_bin, 0o755)
        cli_inst = subprocess.run(
            ["sh", str(install_sh), "--from-local", str(mock_bin), "--lang", "ko"],
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertEqual(cli_inst.returncode, 0, cli_inst.stdout + cli_inst.stderr)
        self.assertIn("WARNING: Another Lustyx installation (from Linux Setup Wizard) was detected", cli_inst.stderr)
        self.assertIn("uninstall.sh", cli_inst.stderr)

        rc_text = bashrc.read_text(encoding="utf-8")
        self.assertEqual(rc_text.count("LUSTYX_LANG="), 1, rc_text)
        self.assertNotIn("# Lustyx-Wizard-Lang", rc_text)
        self.assertIn('export LUSTYX_LANG="ko" # Lustyx-Lang', rc_text)

    def test_fish_shell_spaces_symlinks_and_backslash_path(self) -> None:
        # Mock Nuitka standalone bundle with subdir and shared-lib symlink
        bundle_dir = self.tmp_root / "bundle-sym"
        (bundle_dir / "sub").mkdir(parents=True)
        _create_mock_bundle(bundle_dir, version="0.1.3")
        (bundle_dir / "libfoo.so.1.0").write_bytes(b"ELF-mock")
        os.symlink("libfoo.so.1.0", bundle_dir / "libfoo.so.1")
        (bundle_dir / "sub" / "helper.so").write_bytes(b"helper")

        run_file = self.builder.build_linux_installer(
            source_dir=bundle_dir,
            output_path=self.tmp_root / "lustyx setup x64.run",
            version="0.1.3",
            arch="x64",
            repo_root=REPO_ROOT,
        )

        home_fish = self.tmp_root / "home with space & eq=1"
        home_fish.mkdir()
        env_fish = _make_isolated_env(home_fish, shell="/usr/bin/fish")
        env_fish["XDG_CONFIG_HOME"] = str(home_fish / ".config")

        inst = subprocess.run([str(run_file), "--yes", "--lang", "en"], env=env_fish, capture_output=True, text=True)
        self.assertEqual(inst.returncode, 0, inst.stdout + inst.stderr)

        fish_cfg = home_fish / ".config" / "fish" / "config.fish"
        cfg_text = fish_cfg.read_text(encoding="utf-8")
        self.assertIn("# Lustyx-Wizard-PATH", cfg_text)
        self.assertIn('set -gx LUSTYX_LANG "en" # Lustyx-Wizard-Lang', cfg_text)

        inst_so = home_fish / ".local" / "share" / "lustyx" / "bin" / "libfoo.so.1"
        self.assertTrue(inst_so.is_symlink())
        self.assertEqual(os.readlink(inst_so), "libfoo.so.1.0")
        self.assertTrue((home_fish / ".local" / "share" / "lustyx" / "bin" / "sub" / "helper.so").is_file())

        uninst = subprocess.run(
            [str(home_fish / ".local" / "share" / "lustyx" / "uninstall.sh"), "--yes"],
            env=env_fish,
            capture_output=True,
            text=True,
        )
        self.assertEqual(uninst.returncode, 0, uninst.stdout + uninst.stderr)
        self.assertFalse((home_fish / ".local" / "share" / "lustyx").exists())
        self.assertNotIn("# Lustyx-Wizard-PATH", fish_cfg.read_text(encoding="utf-8"))
        self.assertNotIn("# Lustyx-Wizard-Lang", fish_cfg.read_text(encoding="utf-8"))

        # Literal backslash + t in --dir must NOT be interpreted as a tab by awk
        home_bs = self.tmp_root / "home-bs"
        home_bs.mkdir()
        bs_dir = home_bs / r"dir\tname"
        env_bs = _make_isolated_env(home_bs)
        rb = subprocess.run(
            [str(run_file), "--yes", "--lang", "en", "--dir", str(bs_dir)],
            env=env_bs,
            capture_output=True,
            text=True,
        )
        self.assertEqual(rb.returncode, 0, rb.stdout + rb.stderr)
        self.assertTrue(bs_dir.is_dir(), [p.name for p in home_bs.iterdir()])
        self.assertFalse((home_bs / "dir\tname").exists())
        ru = subprocess.run([str(bs_dir / "uninstall.sh"), "--yes"], env=env_bs, capture_output=True, text=True)
        self.assertEqual(ru.returncode, 0, ru.stdout + ru.stderr)
        self.assertFalse(bs_dir.exists())

    def test_mocked_gui_and_tui_backends_and_cancel(self) -> None:
        run_file = self._build_run(version="0.1.3", arch="x64")

        def _make_minimal_bin(target_dir: Path) -> None:
            target_dir.mkdir(parents=True)
            for cmd in (
                "sh", "awk", "sed", "grep", "cat", "cp", "mv", "rm", "mkdir", "chmod",
                "ln", "mktemp", "tail", "tar", "gzip", "tr", "id", "basename", "dirname",
                "sha256sum", "readlink", "rmdir",
            ):
                found = shutil.which(cmd)
                if found:
                    os.symlink(found, target_dir / cmd)

        # 1. zenity (full flow + cancel)
        fake_zen = self.tmp_root / "fake-zenity"
        _make_minimal_bin(fake_zen)
        h_zen = self.tmp_root / "home-zenity"
        h_zen.mkdir()
        zen_script = fake_zen / "zenity"
        zen_script.write_text(
            f"""#!/bin/sh
case "$1" in
  --list)
    case "$*" in
      *--radiolist*) echo "en" ;;
      *--checklist*) echo "path|assoc|menu" ;;
    esac
    ;;
  --entry) echo "{h_zen}/zen-lustyx" ;;
esac
exit 0
""",
            encoding="utf-8",
        )
        os.chmod(zen_script, 0o755)
        env_zen = _make_isolated_env(h_zen)
        env_zen["PATH"] = f"{fake_zen}:/usr/bin:/bin"
        env_zen["DISPLAY"] = ":0"
        env_zen["XDG_CURRENT_DESKTOP"] = "GNOME"
        rz = subprocess.run([str(run_file), "--ui", "gui"], env=env_zen, capture_output=True, text=True)
        self.assertEqual(rz.returncode, 0, rz.stdout + rz.stderr)
        self.assertTrue((h_zen / "zen-lustyx" / "bin" / "lustyx").is_file())

        # Cancel at step 1 exits 0 without installing anything
        fake_zen_c = self.tmp_root / "fake-zenity-cancel"
        _make_minimal_bin(fake_zen_c)
        zen_cancel = fake_zen_c / "zenity"
        zen_cancel.write_text("#!/bin/sh\nexit 1\n", encoding="utf-8")
        os.chmod(zen_cancel, 0o755)
        h_cancel = self.tmp_root / "home-cancel"
        h_cancel.mkdir()
        env_cancel = _make_isolated_env(h_cancel)
        env_cancel["PATH"] = str(fake_zen_c)
        env_cancel["DISPLAY"] = ":0"
        rc = subprocess.run([str(run_file), "--ui", "gui"], env=env_cancel, capture_output=True, text=True)
        self.assertEqual(rc.returncode, 0, rc.stdout + rc.stderr)
        self.assertFalse((h_cancel / ".local" / "share" / "lustyx").exists())

        # 2. kdialog (full flow)
        fake_kde = self.tmp_root / "fake-kdialog"
        _make_minimal_bin(fake_kde)
        h_kde = self.tmp_root / "home-kdialog"
        h_kde.mkdir()
        kde_script = fake_kde / "kdialog"
        kde_script.write_text(
            f"""#!/bin/sh
case "$*" in
  *--radiolist*) echo "en" ;;
  *--checklist*) printf "path\\nassoc\\nmenu\\n" ;;
  *--inputbox*) echo "{h_kde}/kde-lustyx" ;;
esac
exit 0
""",
            encoding="utf-8",
        )
        os.chmod(kde_script, 0o755)
        env_kde = _make_isolated_env(h_kde)
        env_kde["PATH"] = str(fake_kde)
        env_kde["DISPLAY"] = ":0"
        env_kde["XDG_CURRENT_DESKTOP"] = "KDE"
        rk = subprocess.run([str(run_file), "--ui", "gui"], env=env_kde, capture_output=True, text=True)
        self.assertEqual(rk.returncode, 0, rk.stdout + rk.stderr)
        self.assertTrue((h_kde / "kde-lustyx" / "bin" / "lustyx").is_file())

        # 3. whiptail & dialog via real PTY (output on stderr)
        import pty

        for tool in ("whiptail", "dialog"):
            fake_tui = self.tmp_root / f"fake-{tool}"
            _make_minimal_bin(fake_tui)
            h_tui = self.tmp_root / f"home-{tool}"
            h_tui.mkdir()
            tui_script = fake_tui / tool
            tui_script.write_text(
                f"""#!/bin/sh
case "$*" in
  *--radiolist*) echo "en" >&2 ;;
  *--checklist*) echo '"path" "assoc" "menu"' >&2 ;;
  *--inputbox*) echo "{h_tui}/{tool}-lustyx" >&2 ;;
esac
exit 0
""",
                encoding="utf-8",
            )
            os.chmod(tui_script, 0o755)
            env_tui = _make_isolated_env(h_tui)
            env_tui["PATH"] = str(fake_tui)
            pid, fd = pty.fork()
            if pid == 0:
                os.execve(str(run_file), [str(run_file), "--ui", "tui"], env_tui)
            try:
                while True:
                    try:
                        if not os.read(fd, 4096):
                            break
                    except OSError:
                        break
            finally:
                os.close(fd)
            _, status = os.waitpid(pid, 0)
            self.assertEqual(os.waitstatus_to_exitcode(status), 0, f"{tool} exited non-zero")
            self.assertTrue((h_tui / f"{tool}-lustyx" / "bin" / "lustyx").is_file(), tool)


if __name__ == "__main__":
    unittest.main()
