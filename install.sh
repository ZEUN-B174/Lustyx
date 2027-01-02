#!/bin/sh
# Global installer and uninstaller for Lustyx (.lx) on macOS and Linux.
#
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.sh | sh
#   curl -fsSL https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.sh | LUSTYX_LANG=en sh
#   curl -fsSL https://raw.githubusercontent.com/ZEUN-B174/Lustyx/main/install.sh | LUSTYX_VERSION=v0.1.3 sh
#   sh install.sh --lang en
#   sh install.sh --from-local ./dist/lustyx
#   sh install.sh --uninstall

set -eu

REPO="${LUSTYX_REPO:-ZEUN-B174/Lustyx}"
VERSION="${LUSTYX_VERSION:-latest}"
INSTALL_DIR="${LUSTYX_INSTALL_DIR:-$HOME/.local/bin}"
FROM_LOCAL="${LUSTYX_FROM_LOCAL:-}"
LANG_CHOICE="${LUSTYX_LANG:-}"
LANG_EXPLICIT=0
NO_PATH="${LUSTYX_NO_PATH:-0}"
UNINSTALL="${LUSTYX_UNINSTALL:-0}"

LANG_MARKER="# Lustyx-Lang"
WIZARD_LANG_MARKER="# Lustyx-Wizard-Lang"

print_usage() {
    cat <<'EOF'
Usage: install.sh [OPTIONS]

Options:
  --version <tag>       Release tag to install (default: latest)
  --dir <path>          Install directory (default: $HOME/.local/bin)
  --from-local <path>   Install from a locally built binary
  --lang <ko|en>        Set persistent default CLI language (LUSTYX_LANG)
  --repo <owner/name>   GitHub repository (default: ZEUN-B174/Lustyx)
  --no-path             Do not modify shell profile PATH configuration
  --uninstall           Remove lustyx and managed LUSTYX_LANG setting
  -h, --help            Show this help message
EOF
}

normalize_lang() {
    raw="$(printf '%s' "$1" | tr '[:upper:]_' '[:lower:]-' | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')"
    base="${raw%%-*}"
    case "$base" in
        ko|en)
            printf '%s' "$base"
            return 0
            ;;
        *)
            echo "[Lustyx] Unsupported language: '$1' (expected 'ko' or 'en')." >&2
            exit 1
            ;;
    esac
}

resolve_shell_profile() {
    shell_name="$(basename "${SHELL:-sh}")"
    case "$shell_name" in
        zsh)
            PROFILE_FILE="$HOME/.zshrc"
            PROFILE_SHELL="zsh"
            ;;
        bash)
            if [ "$(uname -s)" = "Darwin" ]; then
                PROFILE_FILE="$HOME/.bash_profile"
            else
                PROFILE_FILE="$HOME/.bashrc"
            fi
            PROFILE_SHELL="bash"
            ;;
        fish)
            PROFILE_FILE="$HOME/.config/fish/config.fish"
            PROFILE_SHELL="fish"
            ;;
        *)
            PROFILE_FILE="$HOME/.profile"
            PROFILE_SHELL="sh"
            ;;
    esac
}

append_line_cleanly() {
    target_file="$1"
    line_text="$2"
    if [ -s "$target_file" ] && [ -n "$(tail -c 1 "$target_file" 2>/dev/null || true)" ]; then
        printf '\n' >> "$target_file"
    fi
    printf '%s\n' "$line_text" >> "$target_file"
}

remove_marked_lines_from_file() {
    target_file="$1"
    marker="$2"
    [ -f "$target_file" ] || return 1
    grep -Fq -- "$marker" "$target_file" || return 1

    tmp_clean="$(mktemp "${TMPDIR:-/tmp}/lustyx-profile.XXXXXX")"
    grep -Fv -- "$marker" "$target_file" > "$tmp_clean" || true
    cat "$tmp_clean" > "$target_file"
    rm -f "$tmp_clean"
    return 0
}

cleanup_managed_lang_profiles() {
    for candidate in \
        "$HOME/.zshrc" \
        "$HOME/.bash_profile" \
        "$HOME/.bashrc" \
        "$HOME/.config/fish/config.fish" \
        "$HOME/.profile"
    do
        if remove_marked_lines_from_file "$candidate" "$LANG_MARKER"; then
            echo "[Lustyx] Removed managed LUSTYX_LANG from: $candidate"
        fi
    done
}

find_wizard_dir_from_link() {
    link_path="$1"
    [ -L "$link_path" ] || return 1
    if command -v readlink >/dev/null 2>&1; then
        resolved="$(readlink -f "$link_path" 2>/dev/null || readlink "$link_path" 2>/dev/null || true)"
    else
        return 1
    fi
    case "$resolved" in
        */bin/lustyx)
            cand_dir="${resolved%/bin/lustyx}"
            if [ -f "$cand_dir/uninstall.sh" ]; then
                printf '%s' "$cand_dir"
                return 0
            fi
            ;;
    esac
    return 1
}

warn_conflicting_wizard_installs() {
    extra_dir="${1:-}"
    if [ "$(uname -s)" != "Linux" ] && [ -z "$extra_dir" ]; then
        return 0
    fi
    seen=""
    found=""
    for cand in "$extra_dir" "${XDG_DATA_HOME:-$HOME/.local/share}/lustyx" "/opt/lustyx"; do
        [ -n "$cand" ] || continue
        [ -f "$cand/uninstall.sh" ] || continue
        case ":$seen:" in
            *":$cand:"*) continue ;;
        esac
        seen="${seen}:${cand}"
        if [ -z "$found" ]; then
            found="  - $cand (uninstall: $cand/uninstall.sh)"
        else
            found="$found
  - $cand (uninstall: $cand/uninstall.sh)"
        fi
    done
    if [ -n "$found" ]; then
        echo ""
        echo "[Lustyx] WARNING: Another Lustyx installation (from Linux Setup Wizard) was detected:" >&2
        printf '%s\n' "$found" >&2
        echo "  To avoid version conflicts between terminal and desktop shortcuts, uninstall the Setup Wizard version with its uninstall.sh." >&2
    fi
}

configure_persistent_lang() {
    lang_val="$1"
    explicit="$2"

    resolve_shell_profile
    if [ "$PROFILE_SHELL" = "fish" ]; then
        mkdir -p "$(dirname "$PROFILE_FILE")"
        LANG_EXPORT_LINE="set -gx LUSTYX_LANG \"$lang_val\" $LANG_MARKER"
    else
        LANG_EXPORT_LINE="export LUSTYX_LANG=\"$lang_val\" $LANG_MARKER"
    fi

    # If LUSTYX_LANG came only from the environment and the user already manages it manually, keep theirs.
    if [ "$explicit" -eq 0 ] && [ -f "$PROFILE_FILE" ]; then
        if ! grep -Fq -- "$LANG_MARKER" "$PROFILE_FILE" && \
           ! grep -Fq -- "$WIZARD_LANG_MARKER" "$PROFILE_FILE" && \
           grep -Eq '^[[:space:]]*(export[[:space:]]+LUSTYX_LANG=|LUSTYX_LANG=|set[[:space:]]+-gx[[:space:]]+LUSTYX_LANG[[:space:]])' "$PROFILE_FILE"; then
            return 1
        fi
    fi

    if [ -f "$PROFILE_FILE" ] && grep -Fq -- "$LANG_EXPORT_LINE" "$PROFILE_FILE" && ! grep -Fq -- "$WIZARD_LANG_MARKER" "$PROFILE_FILE"; then
        LANG_PROFILE_UPDATED="$PROFILE_FILE"
        return 0
    fi

    if [ -f "$PROFILE_FILE" ] && grep -Fq -- "$LANG_MARKER" "$PROFILE_FILE"; then
        remove_marked_lines_from_file "$PROFILE_FILE" "$LANG_MARKER" || true
    fi
    if [ -f "$PROFILE_FILE" ] && grep -Fq -- "$WIZARD_LANG_MARKER" "$PROFILE_FILE"; then
        remove_marked_lines_from_file "$PROFILE_FILE" "$WIZARD_LANG_MARKER" || true
    fi

    append_line_cleanly "$PROFILE_FILE" "$LANG_EXPORT_LINE"
    LANG_PROFILE_UPDATED="$PROFILE_FILE"
    return 0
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
        --lang)
            [ $# -ge 2 ] || { echo "[Lustyx] Missing value for --lang" >&2; exit 1; }
            LANG_CHOICE="$2"
            LANG_EXPLICIT=1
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
    WIZARD_DIR="$(find_wizard_dir_from_link "$target" || true)"
    if [ -n "$WIZARD_DIR" ]; then
        echo "[Lustyx] '$target' is managed by the Linux Setup Wizard ($WIZARD_DIR)."
        echo "  Please run the Setup Wizard uninstaller instead:"
        echo "    \"$WIZARD_DIR/uninstall.sh\""
        echo "  (No files were removed.)"
        exit 0
    fi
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

    cleanup_managed_lang_profiles

    echo "[Lustyx] Uninstall complete."
    echo "  (If a '# Lustyx' PATH line was added to your shell profile, you may remove it manually.)"
    exit 0
fi

NORMALIZED_LANG=""
TRIMMED_LANG="$(printf '%s' "$LANG_CHOICE" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')"
if [ -n "$TRIMMED_LANG" ]; then
    NORMALIZED_LANG="$(normalize_lang "$TRIMMED_LANG")"
elif [ "$LANG_EXPLICIT" -eq 1 ]; then
    echo "[Lustyx] Unsupported language: '$LANG_CHOICE' (expected 'ko' or 'en')." >&2
    exit 1
fi

detect_asset() {
    os_name="$(uname -s)"
    arch_name="$(uname -m)"

    case "$os_name" in
        Linux)
            os_part="linux"
            if command -v ldd >/dev/null 2>&1 && ldd --version 2>&1 | grep -qi musl; then
                echo "[Lustyx] Note: musl libc detected (e.g., Alpine Linux). Prebuilt Linux binaries target glibc 2.35+; if execution fails, run 'python3 -m lustyx'." >&2
            fi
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
TMP_DEST=""
cleanup() {
    if [ -n "${TMP_DEST:-}" ] && [ -e "$TMP_DEST" ]; then
        rm -f "$TMP_DEST"
    fi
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
PREEXISTING_WIZARD_DIR="$(find_wizard_dir_from_link "$DEST_BIN" || true)"

TMP_DEST="$(mktemp "$INSTALL_DIR/.lustyx.tmp.XXXXXX")"
cp "$STAGED_BIN" "$TMP_DEST"
chmod 755 "$TMP_DEST"
mv -f "$TMP_DEST" "$DEST_BIN"
TMP_DEST=""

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

PROFILE_SHELL=""
PROFILE_UPDATED=""
if [ "$PATH_CONFIGURED" -eq 0 ] && [ "$NO_PATH" != "1" ] && [ "$NO_PATH" != "true" ] && [ "$NO_PATH" != "yes" ]; then
    resolve_shell_profile
    SAFE_INSTALL_DIR="$(escape_dq "$INSTALL_DIR")"
    case "$PROFILE_SHELL" in
        fish)
            mkdir -p "$(dirname "$PROFILE_FILE")"
            EXPORT_LINE="fish_add_path \"$SAFE_INSTALL_DIR\" # Lustyx"
            PATH_MATCH_TOKEN="\"$SAFE_INSTALL_DIR\""
            ;;
        *)
            EXPORT_LINE="export PATH=\"$SAFE_INSTALL_DIR:\$PATH\" # Lustyx"
            PATH_MATCH_TOKEN="\"$SAFE_INSTALL_DIR:"
            ;;
    esac

    if [ ! -f "$PROFILE_FILE" ] || { ! grep -Fq -- "$EXPORT_LINE" "$PROFILE_FILE" && ! grep -Fq -- "$PATH_MATCH_TOKEN" "$PROFILE_FILE"; }; then
        append_line_cleanly "$PROFILE_FILE" "$EXPORT_LINE"
        PROFILE_UPDATED="$PROFILE_FILE"
    fi
fi

LANG_PROFILE_UPDATED=""
if [ -n "$NORMALIZED_LANG" ]; then
    configure_persistent_lang "$NORMALIZED_LANG" "$LANG_EXPLICIT" || true
fi

warn_conflicting_wizard_installs "$PREEXISTING_WIZARD_DIR"

echo ""
echo "[Lustyx] Installation complete!"
echo "  Binary : $DEST_BIN"
if [ -n "$PROFILE_UPDATED" ]; then
    echo "  PATH   : Added to $PROFILE_UPDATED"
fi
if [ -n "$LANG_PROFILE_UPDATED" ]; then
    echo "  Lang   : LUSTYX_LANG=$NORMALIZED_LANG (saved to $LANG_PROFILE_UPDATED)"
fi
if [ -n "$PROFILE_UPDATED" ] || [ -n "$LANG_PROFILE_UPDATED" ]; then
    echo ""
    echo "Reload your shell or run:"
    if [ -n "$PROFILE_UPDATED" ]; then
        if [ "$PROFILE_SHELL" = "fish" ]; then
            echo "  fish_add_path \"$INSTALL_DIR\""
        else
            echo "  export PATH=\"$INSTALL_DIR:\$PATH\""
        fi
    fi
    if [ -n "$LANG_PROFILE_UPDATED" ]; then
        if [ "$PROFILE_SHELL" = "fish" ]; then
            echo "  set -gx LUSTYX_LANG \"$NORMALIZED_LANG\""
        else
            echo "  export LUSTYX_LANG=\"$NORMALIZED_LANG\""
        fi
    fi
fi
echo ""
echo "Try running:"
echo "  lustyx --version"
echo "  lustyx --help"
echo "  lustyx --lang en         # Interactive REPL in English (or export LUSTYX_LANG=en)"
echo "  lustyx --lang en hello.lx"