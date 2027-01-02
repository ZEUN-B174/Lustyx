#!/usr/bin/env python3
"""Build a self-extracting Linux (.run) Setup Wizard for Lustyx (.lx)."""

from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import os
import struct
import sys
import tarfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
ARCHIVE_MARKER = "__LUSTYX_ARCHIVE_BELOW__"


def extract_ico_pngs(ico_path: Path) -> dict[int, bytes]:
    """Extract embedded PNG frames from a Windows .ico file keyed by pixel size."""
    data = ico_path.read_bytes()
    if len(data) < 22:
        raise ValueError(f"ICO file too small: {ico_path}")
    reserved, ico_type, count = struct.unpack_from("<HHH", data, 0)
    if reserved != 0 or ico_type != 1 or count < 1:
        raise ValueError(f"Invalid ICO header: {ico_path}")

    frames: dict[int, bytes] = {}
    for idx in range(count):
        entry_off = 6 + idx * 16
        w, h, _colors, _res, _planes, _bpp, size, offset = struct.unpack_from("<BBBBHHII", data, entry_off)
        width = 256 if w == 0 else w
        height = 256 if h == 0 else h
        if width != height:
            continue
        frame = data[offset : offset + size]
        if len(frame) != size or not frame.startswith(PNG_SIGNATURE):
            raise ValueError(f"ICO frame {idx} ({width}x{height}) in {ico_path} is not a valid PNG")
        frames[width] = frame
    if not frames:
        raise ValueError(f"No square PNG frames found in ICO file: {ico_path}")
    return frames


def _add_bytes(tf: tarfile.TarFile, arcname: str, data: bytes, mode: int = 0o644) -> None:
    info = tarfile.TarInfo(name=arcname)
    info.size = len(data)
    info.mode = mode
    info.uid = 0
    info.gid = 0
    info.uname = "root"
    info.gname = "root"
    info.mtime = 0
    tf.addfile(info, io.BytesIO(data))


def _add_file(tf: tarfile.TarFile, path: Path, arcname: str, mode: int | None = None) -> None:
    if path.is_symlink():
        info = tarfile.TarInfo(name=arcname)
        info.type = tarfile.SYMTYPE
        info.linkname = os.readlink(path)
        info.mode = 0o777
        info.uid = 0
        info.gid = 0
        info.uname = "root"
        info.gname = "root"
        info.mtime = 0
        tf.addfile(info)
        return

    raw = path.read_bytes()
    file_mode = mode
    if file_mode is None:
        st_mode = path.stat().st_mode & 0o777
        file_mode = 0o755 if (st_mode & 0o111) else 0o644
    _add_bytes(tf, arcname, raw, mode=file_mode)


def _render_stub(version: str, arch: str, payload_sha256: str) -> bytes:
    stub = f"""#!/bin/sh
# Self-extracting Linux Setup Wizard for Lustyx (.lx) v{version} ({arch}).
set -eu

LUSTYX_VERSION="{version}"
LUSTYX_ARCH="{arch}"
PAYLOAD_SHA256="{payload_sha256}"

print_stub_usage() {{
    cat <<'EOF'
Lustyx Linux Setup Wizard v{version} ({arch})

Usage: <installer>.run [OPTIONS]

Wrapper options:
  --check               Verify embedded payload SHA-256 checksum
  --extract-only <dir>  Extract payload to <dir> without running the wizard
  --version             Print installer version and exit

Wizard options are forwarded directly (e.g. --yes, --lang ko|en, --ui gui|tui|cli, --dir <path>, --uninstall).
EOF
}}

find_archive_line() {{
    awk '/^__LUSTYX_ARCHIVE_''BELOW__$/{{print NR + 1; exit 0}}' "$0"
}}

compute_stream_sha256() {{
    if command -v sha256sum >/dev/null 2>&1; then
        sha256sum | awk '{{print $1}}'
    elif command -v shasum >/dev/null 2>&1; then
        shasum -a 256 | awk '{{print $1}}'
    else
        echo "[Lustyx] Neither sha256sum nor shasum is available." >&2
        exit 1
    fi
}}

verify_payload_checksum() {{
    archive_line="$1"
    require_tool="$2"
    if ! command -v sha256sum >/dev/null 2>&1 && ! command -v shasum >/dev/null 2>&1; then
        if [ "$require_tool" -eq 1 ]; then
            echo "[Lustyx] Neither sha256sum nor shasum is available." >&2
            exit 1
        fi
        return 0
    fi
    ACTUAL_SHA="$(tail -n "+$archive_line" "$0" | compute_stream_sha256 | tr '[:upper:]' '[:lower:]')"
    if [ "$ACTUAL_SHA" != "$PAYLOAD_SHA256" ]; then
        echo "[Lustyx] Payload checksum mismatch (expected $PAYLOAD_SHA256, got $ACTUAL_SHA)." >&2
        exit 1
    fi
    return 0
}}

if [ $# -ge 1 ]; then
    case "$1" in
        --version)
            printf 'Lustyx %s (%s installer)\\n' "$LUSTYX_VERSION" "$LUSTYX_ARCH"
            exit 0
            ;;
        --check)
            ARCHIVE_LINE="$(find_archive_line)"
            if [ -z "$ARCHIVE_LINE" ]; then
                echo "[Lustyx] Installer archive marker not found." >&2
                exit 1
            fi
            verify_payload_checksum "$ARCHIVE_LINE" 1
            echo "[Lustyx] Installer payload verified (SHA-256 OK)."
            exit 0
            ;;
        --extract-only)
            if [ $# -lt 2 ]; then
                echo "[Lustyx] Missing directory for --extract-only." >&2
                exit 1
            fi
            OUT_DIR="$2"
            ARCHIVE_LINE="$(find_archive_line)"
            if [ -z "$ARCHIVE_LINE" ]; then
                echo "[Lustyx] Installer archive marker not found." >&2
                exit 1
            fi
            verify_payload_checksum "$ARCHIVE_LINE" 0
            mkdir -p "$OUT_DIR"
            tail -n "+$ARCHIVE_LINE" "$0" | tar -xzf - -C "$OUT_DIR"
            echo "[Lustyx] Extracted payload to: $OUT_DIR"
            exit 0
            ;;
        -h|--help)
            print_stub_usage
            exit 0
            ;;
    esac
fi

ARCHIVE_LINE="$(find_archive_line)"
if [ -z "$ARCHIVE_LINE" ]; then
    echo "[Lustyx] Installer archive marker not found." >&2
    exit 1
fi
verify_payload_checksum "$ARCHIVE_LINE" 0

TMP_DIR="$(mktemp -d "${{TMPDIR:-/tmp}}/lustyx-setup.XXXXXX")"
cleanup() {{
    rm -rf "$TMP_DIR"
}}
trap cleanup EXIT INT TERM

tail -n "+$ARCHIVE_LINE" "$0" | tar -xzf - -C "$TMP_DIR"
sh "$TMP_DIR/wizard.sh" --payload "$TMP_DIR" "$@"
exit $?

{ARCHIVE_MARKER}
"""
    return stub.replace("\r\n", "\n").encode("utf-8")


def build_linux_installer(
    source_dir: Path,
    output_path: Path,
    version: str,
    arch: str = "x64",
    repo_root: Path = REPO_ROOT,
) -> Path:
    source_dir = source_dir.resolve()
    output_path = output_path.resolve()
    bundle_bin = source_dir / "lustyx"
    if not bundle_bin.is_file():
        raise FileNotFoundError(f"Standalone binary not found: {bundle_bin}")

    installer_dir = repo_root / "installer" / "linux"
    wizard_sh = installer_dir / "wizard.sh"
    uninstall_sh = installer_dir / "uninstall.sh"
    run_sh = installer_dir / "lustyx-run.sh"
    license_file = repo_root / "LICENSE"
    app_ico = repo_root / "assets" / "lustyx.ico"
    file_ico = repo_root / "assets" / "lustyx-file.ico"

    for req in (wizard_sh, uninstall_sh, run_sh, license_file, app_ico, file_ico):
        if not req.is_file():
            raise FileNotFoundError(f"Required installer input not found: {req}")

    app_pngs = extract_ico_pngs(app_ico)
    mime_pngs = extract_ico_pngs(file_ico)

    tar_buf = io.BytesIO()
    with tarfile.open(fileobj=tar_buf, mode="w", format=tarfile.GNU_FORMAT) as tf:
        # Scripts and metadata
        _add_file(tf, wizard_sh, "wizard.sh", mode=0o755)
        _add_file(tf, uninstall_sh, "uninstall.sh", mode=0o755)
        _add_file(tf, run_sh, "lustyx-run.sh", mode=0o755)
        _add_file(tf, license_file, "LICENSE", mode=0o644)
        _add_bytes(tf, "VERSION", f"{version}\n".encode("utf-8"), mode=0o644)

        # Icons
        for size in sorted(app_pngs):
            _add_bytes(tf, f"icons/apps/{size}.png", app_pngs[size], mode=0o644)
        for size in sorted(mime_pngs):
            _add_bytes(tf, f"icons/mimetypes/{size}.png", mime_pngs[size], mode=0o644)

        # Standalone bundle tree (sorted for deterministic output)
        entries = sorted(source_dir.rglob("*"), key=lambda p: p.relative_to(source_dir).as_posix())
        for entry in entries:
            rel = entry.relative_to(source_dir).as_posix()
            if entry.is_dir() and not entry.is_symlink():
                info = tarfile.TarInfo(name=f"bundle/{rel}")
                info.type = tarfile.DIRTYPE
                info.mode = 0o755
                info.uid = 0
                info.gid = 0
                info.uname = "root"
                info.gname = "root"
                info.mtime = 0
                tf.addfile(info)
            else:
                mode = 0o755 if rel == "lustyx" else None
                _add_file(tf, entry, f"bundle/{rel}", mode=mode)

    gz_buf = io.BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=gz_buf, mtime=0, compresslevel=9) as gz:
        gz.write(tar_buf.getvalue())
    payload_bytes = gz_buf.getvalue()
    payload_sha256 = hashlib.sha256(payload_bytes).hexdigest()

    stub_bytes = _render_stub(version=version, arch=arch, payload_sha256=payload_sha256)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_bytes(stub_bytes + payload_bytes)
    os.chmod(output_path, 0o755)
    return output_path


def _default_version() -> str:
    if str(REPO_ROOT) not in sys.path:
        sys.path.insert(0, str(REPO_ROOT))
    import lustyx

    return lustyx.__version__


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build Lustyx self-extracting Linux (.run) Setup Wizard.")
    parser.add_argument("--source-dir", required=True, help="Directory containing standalone lustyx binary and libs.")
    parser.add_argument("--output", required=True, help="Output .run installer path.")
    parser.add_argument("--version", default=None, help="Lustyx version string (defaults to lustyx.__version__).")
    parser.add_argument("--arch", default="x64", help="Target architecture label (e.g. x64, arm64).")
    args = parser.parse_args(argv)

    version = args.version or _default_version()
    built = build_linux_installer(
        source_dir=Path(args.source_dir),
        output_path=Path(args.output),
        version=version,
        arch=args.arch,
    )
    print(f"Built Linux installer: {built} ({built.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
