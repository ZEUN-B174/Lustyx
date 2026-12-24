#!/bin/sh
# Global installer and uninstaller for Lustyx (.lx) on macOS and Linux.
#
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.sh | sh
#   curl -fsSL https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.sh | LUSTYX_VERSION=v1.3.0 sh
#   sh install.sh --from-local ./dist/lustyx
#   sh install.sh --uninstall

set -eu

REPO="${LUSTYX_REPO:-ZEUN-B174/Lustyx}"
VERSION="${LUSTYX_VERSION:-latest}"
INSTALL_DIR="${LUSTYX_INSTALL_DIR:-$HOME/.local/bin}"
FROM_LOCAL="${LUSTYX_FROM_LOCAL:-}"
NO_PATH="${LUSTYX_NO_PATH:-0}"
UNINSTALL="${LUSTYX_UNINSTALL:-0}"

print_usage() {
    cat <<'EOF'
Usage: install.sh [OPTIONS]

Options:
  --version <tag>       Release tag to install (default: latest)
  --dir <path>          Install directory (default: $HOME/.local/bin)
  --from-local <path>   Install from a locally built binary
  --repo <owner/name>   GitHub repository (default: ZEUN-B174/Lustyx)
  --no-path             Do not modify shell profile PATH configuration
  --uninstall           Remove lustyx from install directory
  -h, --help            Show this help message
EOF
}

while [ $# -gt 0 ]; do
    case "$1" in
        --version)
            [ $# -ge 2 ] || { echo "[Lustyx] Missing value for --version" >&2; exit 1; }
            VERSION="$2"
            shift 2
            ;;
        --dir)
            [ $# -ge 2 ] || { echo "[Lustyx] Missing value for --dir" >&2; exit 1; }
            INSTALL_DIR="$2"
            shift 2
            ;;
        --from-local)
            [ $# -ge 2 ] || { echo "[Lustyx] Missing value for --from-local" >&2; exit 1; }
            FROM_LOCAL="$2"
            shift 2
            ;;
        --repo)
            [ $# -ge 2 ] || { echo "[Lustyx] Missing value for --repo" >&2; exit 1; }
            REPO="$2"
            shift 2
            ;;
        --no-path)
            NO_PATH=1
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
            echo "[Lustyx] Unknown option: $1" >&2
            print_usage >&2
            exit 1
            ;;
    esac
done

if [ "$UNINSTALL" = "1" ] || [ "$UNINSTALL" = "true" ] || [ "$UNINSTALL" = "yes" ]; then
    target="$INSTALL_DIR/lustyx"
    if [ -e "$target" ] || [ -L "$target" ]; then
        rm -f "$target"
        echo "[Lustyx] Removed: $target"
    fi

    if [ "$(uname -s)" = "Darwin" ]; then
        CACHE_PARENT="$HOME/Library/Caches/Lustyx"
    else
        CACHE_PARENT="${XDG_CACHE_HOME:-$HOME/.cache}/Lustyx"
    fi
    CACHE_DIR="$CACHE_PARENT/cache"
    if [ -d "$CACHE_DIR" ]; then
        rm -rf "$CACHE_DIR"
        echo "[Lustyx] Removed cache: $CACHE_DIR"
        rmdir "$CACHE_PARENT" 2>/dev/null || true
    fi

    echo "[Lustyx] Uninstall complete."
    echo "  (If a '# Lustyx' PATH line was added to your shell profile, you may remove it manually.)"
    exit 0
fi

detect_asset() {
    os_name="$(uname -s)"
    arch_name="$(uname -m)"

    case "$os_name" in
        Linux)
            os_part="linux"
            ;;
        Darwin)
            os_part="macos"
            ;;
        *)
            echo "[Lustyx] Unsupported OS: $os_name" >&2
            echo "  You can still run Lustyx directly with: python3 -m lustyx" >&2
            exit 1
            ;;
    esac

    case "$arch_name" in
        x86_64|amd64)
            arch_part="x64"
            ;;
        aarch64|arm64)
            arch_part="arm64"
            ;;
        *)
            echo "[Lustyx] Unsupported CPU architecture: $arch_name" >&2
            echo "  You can still run Lustyx directly with: python3 -m lustyx" >&2
            exit 1
            ;;
    esac

    printf 'lustyx-%s-%s' "$os_part" "$arch_part"
}

download_file() {
    url="$1"
    dest="$2"
    if command -v curl >/dev/null 2>&1; then
        curl -fsSL "$url" -o "$dest"
    elif command -v wget >/dev/null 2>&1; then
        wget -qO "$dest" "$url"
    else
        echo "[Lustyx] Neither curl nor wget is installed." >&2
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
        echo "[Lustyx] Neither sha256sum nor shasum is available to verify checksum." >&2
        exit 1
    fi
}

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/lustyx-install.XXXXXX")"
cleanup() {
    rm -rf "$TMP_DIR"
}
trap cleanup EXIT INT TERM

STAGED_BIN="$TMP_DIR/lustyx"

if [ -n "$FROM_LOCAL" ]; then
    if [ ! -f "$FROM_LOCAL" ]; then
        echo "[Lustyx] Local binary not found: $FROM_LOCAL" >&2
        exit 1
    fi
    echo "[Lustyx] Installing from local binary: $FROM_LOCAL"
    cp "$FROM_LOCAL" "$STAGED_BIN"
else
    ASSET_NAME="$(detect_asset)"
    if [ "$VERSION" = "latest" ]; then
        BASE_URL="https://github.com/$REPO/releases/latest/download"
    else
        BASE_URL="https://github.com/$REPO/releases/download/$VERSION"
    fi

    echo "[Lustyx] Downloading $ASSET_NAME ($VERSION)..."
    download_file "$BASE_URL/$ASSET_NAME" "$STAGED_BIN"

    echo "[Lustyx] Verifying SHA-256 checksum..."
    SUMS_FILE="$TMP_DIR/SHA256SUMS.txt"
    download_file "$BASE_URL/SHA256SUMS.txt" "$SUMS_FILE"

    EXPECTED_HASH="$(awk -v name="$ASSET_NAME" '$2 == name || $2 == "*" name { print tolower($1); exit }' "$SUMS_FILE")"
    if [ -z "$EXPECTED_HASH" ]; then
        echo "[Lustyx] Checksum entry for '$ASSET_NAME' not found in SHA256SUMS.txt." >&2
        exit 1
    fi

    ACTUAL_HASH="$(compute_sha256 "$STAGED_BIN" | tr '[:upper:]' '[:lower:]')"
    if [ "$ACTUAL_HASH" != "$EXPECTED_HASH" ]; then
        echo "[Lustyx] SHA-256 mismatch for $ASSET_NAME (expected $EXPECTED_HASH, got $ACTUAL_HASH)." >&2
        exit 1
    fi
    echo "[Lustyx] Checksum verified."
fi

mkdir -p "$INSTALL_DIR"
DEST_BIN="$INSTALL_DIR/lustyx"

chmod 755 "$STAGED_BIN"
mv -f "$STAGED_BIN" "$DEST_BIN"

if [ "$(uname -s)" = "Darwin" ]; then
    CACHE_PARENT="$HOME/Library/Caches/Lustyx"
else
    CACHE_PARENT="${XDG_CACHE_HOME:-$HOME/.cache}/Lustyx"
fi
CACHE_DIR="$CACHE_PARENT/cache"
if [ -d "$CACHE_DIR" ]; then
    rm -rf "$CACHE_DIR" 2>/dev/null || true
    if [ ! -d "$CACHE_DIR" ]; then
        echo "[Lustyx] Cleared previous runtime cache: $CACHE_DIR"
    fi
fi

if [ "$(uname -s)" = "Darwin" ] && command -v xattr >/dev/null 2>&1; then
    xattr -d com.apple.quarantine "$DEST_BIN" 2>/dev/null || true
fi

PATH_CONFIGURED=0
case ":${PATH:-}:" in
    *":$INSTALL_DIR:"*)
        PATH_CONFIGURED=1
        ;;
esac

escape_dq() {
    printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g; s/\$/\\$/g; s/`/\\`/g'
}

PROFILE_UPDATED=""
if [ "$PATH_CONFIGURED" -eq 0 ] && [ "$NO_PATH" != "1" ] && [ "$NO_PATH" != "true" ] && [ "$NO_PATH" != "yes" ]; then
    SHELL_NAME="$(basename "${SHELL:-sh}")"
    SAFE_INSTALL_DIR="$(escape_dq "$INSTALL_DIR")"
    case "$SHELL_NAME" in
        zsh)
            PROFILE_FILE="$HOME/.zshrc"
            EXPORT_LINE="export PATH=\"$SAFE_INSTALL_DIR:\$PATH\" # Lustyx"
            PATH_MATCH_TOKEN="\"$SAFE_INSTALL_DIR:"
            ;;
        bash)
            if [ "$(uname -s)" = "Darwin" ]; then
                PROFILE_FILE="$HOME/.bash_profile"
            else
                PROFILE_FILE="$HOME/.bashrc"
            fi
            EXPORT_LINE="export PATH=\"$SAFE_INSTALL_DIR:\$PATH\" # Lustyx"
            PATH_MATCH_TOKEN="\"$SAFE_INSTALL_DIR:"
            ;;
        fish)
            PROFILE_FILE="$HOME/.config/fish/config.fish"
            mkdir -p "$(dirname "$PROFILE_FILE")"
            EXPORT_LINE="fish_add_path \"$SAFE_INSTALL_DIR\" # Lustyx"
            PATH_MATCH_TOKEN="\"$SAFE_INSTALL_DIR\""
            ;;
        *)
            PROFILE_FILE="$HOME/.profile"
            EXPORT_LINE="export PATH=\"$SAFE_INSTALL_DIR:\$PATH\" # Lustyx"
            PATH_MATCH_TOKEN="\"$SAFE_INSTALL_DIR:"
            ;;
    esac

    if [ ! -f "$PROFILE_FILE" ] || { ! grep -Fq -- "$EXPORT_LINE" "$PROFILE_FILE" && ! grep -Fq -- "$PATH_MATCH_TOKEN" "$PROFILE_FILE"; }; then
        printf '\n%s\n' "$EXPORT_LINE" >> "$PROFILE_FILE"
        PROFILE_UPDATED="$PROFILE_FILE"
    fi
fi

echo ""
echo "[Lustyx] Installation complete!"
echo "  Binary : $DEST_BIN"
if [ -n "$PROFILE_UPDATED" ]; then
    echo "  PATH   : Added to $PROFILE_UPDATED"
    echo ""
    echo "Reload your shell or run:"
    echo "  export PATH=\"$INSTALL_DIR:\$PATH\""
fi
echo ""
echo "Try running:"
echo "  lustyx --version"
echo "  lustyx --help"
echo "  lustyx --lang en         # Interactive REPL in English (or export LUSTYX_LANG=en)"
echo "  lustyx --lang en hello.lx"
