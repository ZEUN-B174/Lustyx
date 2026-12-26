#!/usr/bin/env python3
"""Zero-dependency Python VSIX packager for the Lustyx VS Code extension."""

from __future__ import annotations

import argparse
import fnmatch
import json
import mimetypes
import os
from pathlib import Path
import sys
from xml.sax.saxutils import escape as _sax_escape
import zipfile

EXTENSION_DIR = Path(__file__).resolve().parent

ALWAYS_EXCLUDED_DIRS = {".git", "node_modules", "__pycache__"}
ALWAYS_EXCLUDED_FILES = {
    ".vscodeignore",
    "build_vsix.py",
    "install.ps1",
    "install.sh",
    ".DS_Store",
    "Thumbs.db",
}
ALWAYS_EXCLUDED_SUFFIXES = {".vsix", ".map", ".pyc", ".pyo"}

MIME_TYPES = {
    "vsixmanifest": "text/xml",
    "json": "application/json",
    "code-snippets": "application/json",
    "js": "application/javascript",
    "cjs": "application/javascript",
    "mjs": "application/javascript",
    "md": "text/markdown",
    "txt": "text/plain",
    "svg": "image/svg+xml",
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "css": "text/css",
    "html": "text/html",
    "xml": "text/xml",
    "py": "text/x-python",
}


def _xml_escape(value: str) -> str:
    return _sax_escape(value, {'"': "&quot;", "'": "&apos;"})


def _load_ignore_patterns(source_dir: Path) -> list[str]:
    ignore_file = source_dir / ".vscodeignore"
    if not ignore_file.is_file():
        return []
    patterns: list[str] = []
    for raw_line in ignore_file.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or line.startswith("!"):
            continue
        patterns.append(line.replace("\\", "/").lstrip("/"))
    return patterns


def _match_ignore_pattern(rel_posix: str, pattern: str) -> bool:
    if pattern.endswith("/**"):
        prefix = pattern[:-3].rstrip("/")
        if prefix and (rel_posix == prefix or rel_posix.startswith(prefix + "/")):
            return True
    if pattern.endswith("/"):
        prefix = pattern.rstrip("/")
        if prefix and (rel_posix == prefix or rel_posix.startswith(prefix + "/")):
            return True
    if pattern.startswith("**/"):
        sub = pattern[3:]
        if fnmatch.fnmatch(rel_posix, sub) or fnmatch.fnmatch(Path(rel_posix).name, sub):
            return True
    if "/" not in pattern and fnmatch.fnmatch(Path(rel_posix).name, pattern):
        return True
    return fnmatch.fnmatch(rel_posix, pattern)


def _is_ignored(rel_posix: str, patterns: list[str]) -> bool:
    parts = rel_posix.split("/")
    if any(part in ALWAYS_EXCLUDED_DIRS for part in parts[:-1]):
        return True
    filename = parts[-1]
    if filename in ALWAYS_EXCLUDED_FILES:
        return True
    if Path(filename).suffix.lower() in ALWAYS_EXCLUDED_SUFFIXES:
        return True
    return any(_match_ignore_pattern(rel_posix, pat) for pat in patterns)


def _collect_files(source_dir: Path) -> list[tuple[Path, str]]:
    patterns = _load_ignore_patterns(source_dir)
    collected: list[tuple[Path, str]] = []
    for root, dirs, files in os.walk(source_dir):
        root_path = Path(root)
        dirs[:] = sorted(d for d in dirs if d not in ALWAYS_EXCLUDED_DIRS)
        for filename in sorted(files):
            abs_path = root_path / filename
            rel_posix = abs_path.relative_to(source_dir).as_posix()
            if _is_ignored(rel_posix, patterns):
                continue
            collected.append((abs_path, rel_posix))

    collected.sort(key=lambda item: item[1])
    if not any(rel == "package.json" for _, rel in collected):
        raise FileNotFoundError(f"package.json not found in {source_dir}")
    return collected


def _render_content_types(rel_paths: list[str]) -> str:
    ext_map: dict[str, str] = {"vsixmanifest": MIME_TYPES["vsixmanifest"]}
    for rel in rel_paths:
        ext = Path(rel).suffix.lstrip(".").lower()
        if not ext or ext in ext_map:
            continue
        mime = MIME_TYPES.get(ext) or mimetypes.guess_type("f." + ext)[0] or "application/octet-stream"
        ext_map[ext] = mime

    lines = [
        '<?xml version="1.0" encoding="utf-8"?>',
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    ]
    for ext in sorted(ext_map):
        lines.append(
            f'  <Default Extension="{_xml_escape(ext)}" ContentType="{_xml_escape(ext_map[ext])}"/>'
        )
    lines.append("</Types>")
    return "\n".join(lines) + "\n"


def _render_vsix_manifest(pkg: dict, rel_paths: list[str]) -> str:
    name = pkg["name"]
    publisher = pkg["publisher"]
    version = pkg["version"]
    display_name = str(pkg.get("displayName") or name)
    description = str(pkg.get("description") or "")
    engine = pkg["engines"]["vscode"]
    tags = ",".join(str(x) for x in pkg.get("keywords", []) if str(x))
    categories = ",".join(str(x) for x in pkg.get("categories", []) if str(x))
    ext_deps = ",".join(str(x) for x in pkg.get("extensionDependencies", []) if str(x))
    ext_pack = ",".join(str(x) for x in pkg.get("extensionPack", []) if str(x))
    raw_kind = pkg.get("extensionKind")
    if isinstance(raw_kind, list):
        ext_kind = ",".join(str(x).strip() for x in raw_kind if str(x).strip()) or "ui,workspace"
    elif isinstance(raw_kind, str) and raw_kind.strip():
        ext_kind = raw_kind.strip()
    else:
        ext_kind = "ui,workspace"

    rel_set = set(rel_paths)
    license_rel = next(
        (rel for rel in rel_paths if "/" not in rel and rel.lower() in {"license", "license.md", "license.txt"}),
        None,
    )
    raw_icon = pkg.get("icon")
    norm_icon = raw_icon.replace("\\", "/") if isinstance(raw_icon, str) else ""
    while norm_icon.startswith("./"):
        norm_icon = norm_icon[2:]
    icon_rel = norm_icon if norm_icon and norm_icon in rel_set else None

    metadata_lines = [
        f'    <Identity Language="en-US" Id="{_xml_escape(name)}" Version="{_xml_escape(version)}" Publisher="{_xml_escape(publisher)}"/>',
        f"    <DisplayName>{_xml_escape(display_name)}</DisplayName>",
        f'    <Description xml:space="preserve">{_xml_escape(description)}</Description>',
        f"    <Tags>{_xml_escape(tags)}</Tags>",
        f"    <Categories>{_xml_escape(categories)}</Categories>",
        "    <GalleryFlags>Public</GalleryFlags>",
    ]
    if license_rel:
        metadata_lines.append(f"    <License>extension/{_xml_escape(license_rel)}</License>")

    metadata_lines.extend(
        [
            "    <Properties>",
            f'      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="{_xml_escape(engine)}"/>',
            f'      <Property Id="Microsoft.VisualStudio.Code.ExtensionDependencies" Value="{_xml_escape(ext_deps)}"/>',
            f'      <Property Id="Microsoft.VisualStudio.Code.ExtensionPack" Value="{_xml_escape(ext_pack)}"/>',
            f'      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="{_xml_escape(ext_kind)}"/>',
            "    </Properties>",
        ]
    )

    asset_lines = [
        '    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/>',
    ]
    if "README.md" in rel_set:
        asset_lines.append(
            '    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true"/>'
        )
    if license_rel:
        asset_lines.append(
            f'    <Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/{_xml_escape(license_rel)}" Addressable="true"/>'
        )
    if icon_rel:
        asset_lines.append(
            f'    <Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/{_xml_escape(icon_rel)}" Addressable="true"/>'
        )

    lines = [
        '<?xml version="1.0" encoding="utf-8"?>',
        '<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">',
        "  <Metadata>",
        *metadata_lines,
        "  </Metadata>",
        "  <Installation>",
        '    <InstallationTarget Id="Microsoft.VisualStudio.Code"/>',
        "  </Installation>",
        "  <Dependencies/>",
        "  <Assets>",
        *asset_lines,
        "  </Assets>",
        "</PackageManifest>",
    ]
    return "\n".join(lines) + "\n"


def _make_zip_info(arcname: str, mode: int = 0o644) -> zipfile.ZipInfo:
    info = zipfile.ZipInfo(arcname, date_time=(2026, 1, 1, 0, 0, 0))
    info.compress_type = zipfile.ZIP_DEFLATED
    info.external_attr = (mode & 0xFFFF) << 16
    return info


def build_vsix(source_dir: Path = EXTENSION_DIR, output_path: Path | None = None) -> Path:
    source_dir = Path(source_dir).resolve()
    pkg_path = source_dir / "package.json"
    if not pkg_path.is_file():
        raise FileNotFoundError(f"package.json not found in {source_dir}")

    pkg = json.loads(pkg_path.read_text(encoding="utf-8"))
    for key in ("name", "publisher", "version"):
        val = pkg.get(key)
        if not isinstance(val, str) or not val.strip():
            raise ValueError(f"package.json missing valid '{key}' field")
    engines = pkg.get("engines")
    if not isinstance(engines, dict) or not isinstance(engines.get("vscode"), str) or not engines["vscode"].strip():
        raise ValueError("package.json missing valid 'engines.vscode' field")

    default_name = f"{pkg['name']}-{pkg['version']}.vsix"
    if output_path is None:
        dest = source_dir / default_name
    else:
        candidate = Path(output_path)
        dest = (candidate / default_name) if candidate.is_dir() else candidate
    dest = dest.resolve()
    dest.parent.mkdir(parents=True, exist_ok=True)

    files = _collect_files(source_dir)
    rel_paths = [rel for _, rel in files]
    content_types_xml = _render_content_types(rel_paths).encode("utf-8")
    vsix_manifest_xml = _render_vsix_manifest(pkg, rel_paths).encode("utf-8")

    with zipfile.ZipFile(dest, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(_make_zip_info("[Content_Types].xml"), content_types_xml)
        zf.writestr(_make_zip_info("extension.vsixmanifest"), vsix_manifest_xml)
        for abs_path, rel_posix in files:
            zf.writestr(_make_zip_info(f"extension/{rel_posix}"), abs_path.read_bytes())

    return dest


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Package lustyx-vscode into a .vsix archive without Node/vsce."
    )
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        default=None,
        help="Output .vsix file path or directory (default: <source>/<name>-<version>.vsix)",
    )
    parser.add_argument(
        "--source",
        type=Path,
        default=EXTENSION_DIR,
        help="Extension source directory containing package.json",
    )
    parser.add_argument(
        "-q",
        "--quiet",
        action="store_true",
        help="Print only the generated .vsix path",
    )
    args = parser.parse_args(argv)

    out_path = build_vsix(source_dir=args.source, output_path=args.output)
    if args.quiet:
        print(out_path)
    else:
        size_kb = out_path.stat().st_size / 1024.0
        print(f"[Lustyx VSIX] Built {out_path} ({size_kb:.1f} KiB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
