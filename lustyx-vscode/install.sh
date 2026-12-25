#!/bin/sh
# Installer and uninstaller for the Lustyx (.lx) VS Code extension.
#
# Usage:
#   sh lustyx-vscode/install.sh
#   sh lustyx-vscode/install.sh --build-only
#   curl -fsSL https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/lustyx-vscode/install.sh | sh
#   sh lustyx-vscode/install.sh --uninstall

set -eu

REPO="${LUSTYX_REPO:-ZEUN-B174/Lustyx}"
VERSION="${LUSTYX_VERSION:-latest}"
FROM_LOCAL="${LUSTYX_VSIX_LOCAL:-}"
EDITOR_CLI="${LUSTYX_VSCODE_CLI:-code}"
FROM_RELEASE="${LUSTYX_VSIX_FROM_RELEASE:-0}"
BUILD_ONLY=0
KEEP_LEGACY_FOLDER=0
UNINSTALL="${LUSTYX_UNINSTALL:-0}"

EXTENSION_ID="ZEUN.lustyx-lang"
LEGACY_EXTENSION_IDS="lustyx.lustyx-lang ZEUN-B174.lustyx-lang"
ASSET_NAME="lustyx-vscode.vsix"

print_usage() {
    cat <<'EOF'
Usage: install.sh [OPTIONS]

Options:
  --version <tag>       Release tag to install (default: latest)
  --from-local <path>   Install from a local .vsix file
  --editor <cmd|path>   Editor CLI command or path (default: code)
  --repo <owner/name>   GitHub repository (default: ZEUN-B174/Lustyx)
  --from-release        Download lustyx-vscode.vsix from GitHub Releases even in a local repo
  --build-only          Only build lustyx-lang-<version>.vsix in lustyx-vscode/
  --keep-legacy-folder  Do not remove ~/.vscode/extensions/lustyx-vscode
  --uninstall           Uninstall ZEUN.lustyx-lang from the editor
  -h, --help            Show this help message
EOF
}

while [ $# -gt 0 ]; do
    case "$1" in
        --version)
            [ $# -ge 2 ] || { echo "[Lustyx VS Code] Missing value for --version" >&2; exit 1; }
            VERSION="$2"
            shift 2
            ;;
        --from-local)
            [ $# -ge 2 ] || { echo "[Lustyx VS Code] Missing value for --from-local" >&2; exit 1; }
            FROM_LOCAL="$2"
            shift 2
            ;;
        --editor)
            [ $# -ge 2 ] || { echo "[Lustyx VS Code] Missing value for --editor" >&2; exit 1; }
            EDITOR_CLI="$2"
            shift 2
            ;;
        --repo)
            [ $# -ge 2 ] || { echo "[Lustyx VS Code] Missing value for --repo" >&2; exit 1; }
            REPO="$2"
            shift 2
            ;;
        --from-release)
            FROM_RELEASE=1
            shift
            ;;
        --build-only)
            BUILD_ONLY=1
            shift
            ;;
        --keep-legacy-folder)
            KEEP_LEGACY_FOLDER=1
            shift
            ;;
        --uninstall)
            UNINSTALL=1
            shift
            ;;
        -h|--help)
            print_usage
            exit 0
            ;;
        *)
            echo "[Lustyx VS Code] Unknown option: $1" >&2
            print_usage >&2
            exit 1
            ;;
    esac
done

resolve_editor_cli() {
    cand="$1"
    if [ -x "$cand" ] && [ ! -d "$cand" ]; then
        printf '%s' "$cand"
        return 0
    fi
    if command -v "$cand" >/dev/null 2>&1; then
        command -v "$cand"
        return 0
    fi
    if [ "$cand" = "code" ] && [ "$(uname -s)" = "Darwin" ]; then
        mac_code="/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code"
        if [ -x "$mac_code" ]; then
            printf '%s' "$mac_code"
            return 0
        fi
    fi
    echo "[Lustyx VS Code] Editor CLI '$cand' was not found. Ensure VS Code is installed and '$cand' is on PATH (or pass --editor <path>)." >&2
    exit 1
}

resolve_python_cmd() {
    for cand in python3 python; do
        if command -v "$cand" >/dev/null 2>&1; then
            if "$cand" -c "import sys; raise SystemExit(0 if sys.version_info[0] >= 3 else 1)" >/dev/null 2>&1; then
                printf '%s' "$cand"
                return 0
            fi
        fi
    done
    return 1
}

remove_legacy_folder() {
    resolved_cli="$1"
    if [ "$KEEP_LEGACY_FOLDER" -eq 1 ]; then
        return 0
    fi
    case "$(basename "$resolved_cli")" in
        code|code.cmd|code.exe)
            legacy_dir="$HOME/.vscode/extensions/lustyx-vscode"
            if [ -d "$legacy_dir" ]; then
                rm -rf "$legacy_dir"
                echo "[Lustyx VS Code] Removed legacy unpacked folder: $legacy_dir"
            fi
            ;;
    esac
}

download_file() {
    url="$1"
    dest="$2"
    if command -v curl >/dev/null 2>&1; then
        curl -fsSL "$url" -o "$dest"
    elif command -v wget >/dev/null 2>&1; then
        wget -qO "$dest" "$url"
    else
        echo "[Lustyx VS Code] Neither curl nor wget is installed." >&2
        exit 1
    fi
}

compute_sha256() {
    file_path="$1"
    if command -v sha256sum >/dev/null 2>&1; then
        sha256sum "$file_path" | awk '{print $1}'
    elif command -v shasum >/dev/null 2>&1; then
        shasum -a 256 "$file_path" | awk '{print $1}'
    else
        echo "[Lustyx VS Code] Neither sha256sum nor shasum is available to verify checksum." >&2
        exit 1
    fi
}

IS_LOCAL_REPO=0
SCRIPT_DIR=""
if [ -n "${0:-}" ] && [ -f "$0" ]; then
    SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
    if [ -f "$SCRIPT_DIR/package.json" ] && [ -f "$SCRIPT_DIR/build_vsix.py" ]; then
        IS_LOCAL_REPO=1
    fi
fi

if [ "$UNINSTALL" = "1" ] || [ "$UNINSTALL" = "true" ] || [ "$UNINSTALL" = "yes" ]; then
    RESOLVED_EDITOR="$(resolve_editor_cli "$EDITOR_CLI")"
    echo "[Lustyx VS Code] Uninstalling $EXTENSION_ID via $RESOLVED_EDITOR..."
    "$RESOLVED_EDITOR" --uninstall-extension "$EXTENSION_ID" || true
    for legacy_id in $LEGACY_EXTENSION_IDS; do
        "$RESOLVED_EDITOR" --uninstall-extension "$legacy_id" >/dev/null 2>&1 || true
    done
    remove_legacy_folder "$RESOLVED_EDITOR"
    echo "[Lustyx VS Code] Uninstall complete."
    exit 0
fi

if [ "$BUILD_ONLY" -eq 1 ]; then
    if [ "$IS_LOCAL_REPO" -ne 1 ]; then
        echo "[Lustyx VS Code] --build-only requires running from the local lustyx-vscode directory." >&2
        exit 1
    fi
    PY_CMD="$(resolve_python_cmd || true)"
    if [ -z "$PY_CMD" ]; then
        echo "[Lustyx VS Code] Python 3 is required to build the .vsix package." >&2
        exit 1
    fi
    "$PY_CMD" "$SCRIPT_DIR/build_vsix.py"
    exit 0
fi

RESOLVED_EDITOR="$(resolve_editor_cli "$EDITOR_CLI")"
TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/lustyx-vscode.XXXXXX")"
cleanup() {
    rm -rf "$TMP_DIR"
}
trap cleanup EXIT INT TERM

STAGED_VSIX="$TMP_DIR/$ASSET_NAME"

if [ -n "$FROM_LOCAL" ]; then
    if [ ! -f "$FROM_LOCAL" ]; then
        echo "[Lustyx VS Code] Local .vsix file not found: $FROM_LOCAL" >&2
        exit 1
    fi
    echo "[Lustyx VS Code] Installing from local .vsix: $FROM_LOCAL"
    cp "$FROM_LOCAL" "$STAGED_VSIX"
elif [ "$IS_LOCAL_REPO" -eq 1 ] && [ "$FROM_RELEASE" != "1" ] && [ "$FROM_RELEASE" != "true" ] && [ "$FROM_RELEASE" != "yes" ] && [ "$VERSION" = "latest" ]; then
    PY_CMD="$(resolve_python_cmd || true)"
    if [ -n "$PY_CMD" ]; then
        echo "[Lustyx VS Code] Building .vsix from local lustyx-vscode..."
        "$PY_CMD" "$SCRIPT_DIR/build_vsix.py" --output "$STAGED_VSIX"
    else
        PREBUILT="$(ls -t "$SCRIPT_DIR"/lustyx-lang-*.vsix 2>/dev/null | head -n 1 || true)"
        if [ -n "$PREBUILT" ] && [ -f "$PREBUILT" ]; then
            echo "[Lustyx VS Code] Python not found; using existing package: $PREBUILT"
            cp "$PREBUILT" "$STAGED_VSIX"
        else
            echo "[Lustyx VS Code] Python 3 was not found and no pre-built lustyx-lang-*.vsix exists in lustyx-vscode/." >&2
            exit 1
        fi
    fi
else
    if [ "$VERSION" = "latest" ]; then
        BASE_URL="https://github.com/$REPO/releases/latest/download"
    else
        BASE_URL="https://github.com/$REPO/releases/download/$VERSION"
    fi

    echo "[Lustyx VS Code] Downloading $ASSET_NAME ($VERSION)..."
    download_file "$BASE_URL/$ASSET_NAME" "$STAGED_VSIX"

    echo "[Lustyx VS Code] Verifying SHA-256 checksum..."
    SUMS_FILE="$TMP_DIR/SHA256SUMS.txt"
    download_file "$BASE_URL/SHA256SUMS.txt" "$SUMS_FILE"

    EXPECTED_HASH="$(awk -v name="$ASSET_NAME" '$2 == name || $2 == "*" name { print tolower($1); exit }' "$SUMS_FILE")"
    if [ -z "$EXPECTED_HASH" ]; then
        echo "[Lustyx VS Code] Checksum entry for '$ASSET_NAME' not found in SHA256SUMS.txt." >&2
        exit 1
    fi

    ACTUAL_HASH="$(compute_sha256 "$STAGED_VSIX" | tr '[:upper:]' '[:lower:]')"
    if [ "$ACTUAL_HASH" != "$EXPECTED_HASH" ]; then
        echo "[Lustyx VS Code] SHA-256 mismatch for $ASSET_NAME (expected $EXPECTED_HASH, got $ACTUAL_HASH)." >&2
        exit 1
    fi
    echo "[Lustyx VS Code] Checksum verified."
fi

echo "[Lustyx VS Code] Installing extension via $RESOLVED_EDITOR..."
"$RESOLVED_EDITOR" --install-extension "$STAGED_VSIX" --force
for legacy_id in $LEGACY_EXTENSION_IDS; do
    "$RESOLVED_EDITOR" --uninstall-extension "$legacy_id" >/dev/null 2>&1 || true
done

remove_legacy_folder "$RESOLVED_EDITOR"

echo ""
echo "[Lustyx VS Code] Installation complete!"
echo "  Extension : $EXTENSION_ID"
echo "  Next step : Reload VS Code if open (Ctrl+Shift+P -> Developer: Reload Window)"
