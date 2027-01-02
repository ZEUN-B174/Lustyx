#!/bin/sh
# Uninstaller for Lustyx (.lx) Linux Setup Wizard installations.

set -eu

INSTALL_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
MANIFEST_FILE="$INSTALL_DIR/install-manifest.env"

ASSUME_YES=0
QUIET=0
UI_MODE="auto"
LANG_OVERRIDE=""

LANG_WIZARD_MARKER="# Lustyx-Wizard-Lang"
PATH_WIZARD_MARKER="# Lustyx-Wizard-PATH"

print_usage() {
    cat <<'EOF'
Usage: uninstall.sh [OPTIONS]

Options:
  -y, --yes         Uninstall without interactive confirmation
  --quiet           Suppress informational output
  --ui <mode>       UI backend: auto, gui, tui, cli (default: auto)
  --lang <ko|en>    Message language: ko or en
  -h, --help        Show this help message
EOF
}

normalize_lang() {
    raw="$(printf '%s' "$1" | tr '[:upper:]_' '[:lower:]-' | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')"
    base="${raw%%-*}"
    case "$base" in
        ko) printf 'ko' ;;
        en) printf 'en' ;;
        *) printf '' ;;
    esac
}

detect_system_lang() {
    raw_env="${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}"
    norm="$(normalize_lang "$raw_env")"
    if [ "$norm" = "ko" ]; then
        printf 'ko'
    else
        printf 'en'
    fi
}

normalize_abs_path() {
    raw_path="$1"
    [ -n "$raw_path" ] || return 1
    case "$raw_path" in
        *'
'*) return 1 ;;
    esac
    case "$raw_path" in
        "~")
            [ -n "${HOME:-}" ] || return 1
            raw_path="$HOME"
            ;;
        "~/"*)
            [ -n "${HOME:-}" ] || return 1
            raw_path="$HOME/${raw_path#"~/"}"
            ;;
        /*) ;;
        *)
            raw_path="$(pwd)/$raw_path"
            ;;
    esac
    LUSTYX_NORM_PATH="$raw_path" awk 'BEGIN {
        p = ENVIRON["LUSTYX_NORM_PATH"]
        n = split(p, parts, "/")
        top = 0
        for (i = 1; i <= n; i++) {
            seg = parts[i]
            if (seg == "" || seg == ".") continue
            if (seg == "..") {
                if (top > 0) top--
                continue
            }
            stack[++top] = seg
        }
        if (top == 0) {
            print "/"
        } else {
            out = ""
            for (i = 1; i <= top; i++) out = out "/" stack[i]
            print out
        }
    }'
}

is_safe_target_dir() {
    dir="$(normalize_abs_path "$1" 2>/dev/null || true)"
    [ -n "$dir" ] || return 1
    case "$dir" in
        /|/bin|/boot|/dev|/etc|/home|/lib|/lib64|/opt|/proc|/root|/run|/sbin|/sys|/tmp|/usr|/usr/bin|/usr/local|/usr/local/bin|/usr/local/share|/usr/share|/var)
            return 1
            ;;
    esac
    if [ -n "${HOME:-}" ]; then
        norm_home="$(normalize_abs_path "$HOME" 2>/dev/null || printf '%s' "$HOME")"
        if [ "$dir" = "$norm_home" ]; then
            return 1
        fi
    fi
    return 0
}

while [ $# -gt 0 ]; do
    case "$1" in
        -y|--yes)
            ASSUME_YES=1
            shift
            ;;
        --quiet)
            QUIET=1
            shift
            ;;
        --ui)
            [ $# -ge 2 ] || { echo "[Lustyx] Missing value for --ui" >&2; exit 1; }
            UI_MODE="$2"
            shift 2
            ;;
        --lang)
            [ $# -ge 2 ] || { echo "[Lustyx] Missing value for --lang" >&2; exit 1; }
            LANG_OVERRIDE="$2"
            shift 2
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

# Default state before reading manifest
if [ "$(id -u)" -eq 0 ]; then
    SCOPE="system"
    BIN_DIR="/usr/local/bin"
    DATA_DIR="/usr/local/share"
    DESKTOP_DIR=""
else
    SCOPE="user"
    BIN_DIR="$HOME/.local/bin"
    DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}"
    DESKTOP_DIR=""
fi
VERSION=""
LANG_UI=""
MANAGED_LANG="0"

if [ -f "$MANIFEST_FILE" ]; then
    while IFS='=' read -r m_key m_val || [ -n "$m_key" ]; do
        case "$m_key" in
            ''|'#'*) continue ;;
            SCOPE) SCOPE="$m_val" ;;
            BIN_DIR) BIN_DIR="$m_val" ;;
            DATA_DIR) DATA_DIR="$m_val" ;;
            DESKTOP_DIR) DESKTOP_DIR="$m_val" ;;
            VERSION) VERSION="$m_val" ;;
            LANG_UI) LANG_UI="$m_val" ;;
            MANAGED_LANG) MANAGED_LANG="$m_val" ;;
        esac
    done < "$MANIFEST_FILE"
fi

if [ -n "$LANG_OVERRIDE" ]; then
    norm_override="$(normalize_lang "$LANG_OVERRIDE")"
    if [ -z "$norm_override" ]; then
        echo "[Lustyx] Unsupported language: '$LANG_OVERRIDE' (expected 'ko' or 'en')." >&2
        exit 1
    fi
    LANG_UI="$norm_override"
fi
if [ -z "$LANG_UI" ]; then
    LANG_UI="$(detect_system_lang)"
fi

if [ "$LANG_UI" = "ko" ]; then
    MSG_TITLE="Lustyx 제거"
    MSG_CONFIRM="Lustyx를 제거하시겠습니까?"
    MSG_CANCEL="제거가 취소되었습니다."
    MSG_DONE="Lustyx 제거가 완료되었습니다."
    MSG_UNSAFE="안전하지 않은 설치 경로여서 제거를 중단합니다:"
    MSG_PROMPT_YN="[y/N]"
    MSG_OK="확인"
    MSG_YES="예"
    MSG_NO="아니요"
    MSG_PATH_LABEL="설치 경로"
    MSG_SCOPE_LABEL="설치 범위"
else
    MSG_TITLE="Uninstall Lustyx"
    MSG_CONFIRM="Remove Lustyx from your system?"
    MSG_CANCEL="Uninstall cancelled."
    MSG_DONE="Lustyx has been uninstalled."
    MSG_UNSAFE="Refusing to remove unsafe install directory:"
    MSG_PROMPT_YN="[y/N]"
    MSG_OK="OK"
    MSG_YES="Yes"
    MSG_NO="No"
    MSG_PATH_LABEL="Install dir"
    MSG_SCOPE_LABEL="Scope"
fi

if ! is_safe_target_dir "$INSTALL_DIR"; then
    echo "[Lustyx] $MSG_UNSAFE $INSTALL_DIR" >&2
    exit 1
fi

log_msg() {
    if [ "$QUIET" -ne 1 ]; then
        printf '%s\n' "$1"
    fi
}

cleanup_mimeapps_default() {
    [ "$SCOPE" = "user" ] || return 0
    mimeapps_file="${XDG_CONFIG_HOME:-$HOME/.config}/mimeapps.list"
    [ -f "$mimeapps_file" ] || return 0
    grep -Eq '^text/x-lustyx=lustyx-run\.desktop;?$' "$mimeapps_file" || return 0

    tmp_mime="$(mktemp "${TMPDIR:-/tmp}/lustyx-mimeapps.XXXXXX")"
    grep -Ev '^text/x-lustyx=lustyx-run\.desktop;?$' "$mimeapps_file" > "$tmp_mime" || true
    cat "$tmp_mime" > "$mimeapps_file"
    rm -f "$tmp_mime"
}

select_ui_backend() {
    if [ "$ASSUME_YES" -eq 1 ]; then
        UI_BACKEND="cli"
        return 0
    fi

    has_gui=0
    if [ -n "${DISPLAY:-}" ] || [ -n "${WAYLAND_DISPLAY:-}" ]; then
        has_gui=1
    fi

    case "$UI_MODE" in
        gui)
            if [ "$has_gui" -eq 1 ]; then
                case ":${XDG_CURRENT_DESKTOP:-}:" in
                    *KDE*|*kde*)
                        if command -v kdialog >/dev/null 2>&1; then
                            UI_BACKEND="kdialog"
                            return 0
                        fi
                        ;;
                esac
                if command -v zenity >/dev/null 2>&1; then
                    UI_BACKEND="zenity"
                    return 0
                fi
                if command -v kdialog >/dev/null 2>&1; then
                    UI_BACKEND="kdialog"
                    return 0
                fi
            fi
            UI_BACKEND="cli"
            ;;
        tui)
            if [ -t 0 ] && [ -t 1 ]; then
                if command -v whiptail >/dev/null 2>&1; then
                    UI_BACKEND="whiptail"
                    return 0
                fi
                if command -v dialog >/dev/null 2>&1; then
                    UI_BACKEND="dialog"
                    return 0
                fi
            fi
            UI_BACKEND="cli"
            ;;
        cli)
            UI_BACKEND="cli"
            ;;
        auto|*)
            if [ "$has_gui" -eq 1 ]; then
                case ":${XDG_CURRENT_DESKTOP:-}:" in
                    *KDE*|*kde*)
                        if command -v kdialog >/dev/null 2>&1; then
                            UI_BACKEND="kdialog"
                            return 0
                        fi
                        ;;
                esac
                if command -v zenity >/dev/null 2>&1; then
                    UI_BACKEND="zenity"
                    return 0
                fi
                if command -v kdialog >/dev/null 2>&1; then
                    UI_BACKEND="kdialog"
                    return 0
                fi
            fi
            if [ -t 0 ] && [ -t 1 ]; then
                if command -v whiptail >/dev/null 2>&1; then
                    UI_BACKEND="whiptail"
                    return 0
                fi
                if command -v dialog >/dev/null 2>&1; then
                    UI_BACKEND="dialog"
                    return 0
                fi
            fi
            UI_BACKEND="cli"
            ;;
    esac
}

confirm_uninstall() {
    body="${MSG_CONFIRM}

${MSG_PATH_LABEL}: ${INSTALL_DIR}
${MSG_SCOPE_LABEL}: ${SCOPE}"
    if [ -n "$VERSION" ]; then
        body="${body} (v${VERSION})"
    fi

    case "$UI_BACKEND" in
        zenity)
            zenity --question --no-markup --title="$MSG_TITLE" --text="$body" --ok-label="$MSG_YES" --cancel-label="$MSG_NO" --width=440 2>/dev/null
            ;;
        kdialog)
            kdialog --title "$MSG_TITLE" --yesno "$body" 2>/dev/null
            ;;
        whiptail)
            whiptail --title "$MSG_TITLE" --yesno "$body" 12 64
            ;;
        dialog)
            dialog --title "$MSG_TITLE" --yesno "$body" 12 64
            ;;
        cli)
            printf '%s\n%s ' "$body" "$MSG_PROMPT_YN"
            IFS= read -r answer || answer=""
            case "$answer" in
                y|Y|yes|YES|Yes) return 0 ;;
                *) return 1 ;;
            esac
            ;;
    esac
}

show_info() {
    text="$1"
    if [ "$QUIET" -eq 1 ] && [ "$ASSUME_YES" -eq 1 ]; then
        return 0
    fi
    case "$UI_BACKEND" in
        zenity)
            zenity --info --no-markup --title="$MSG_TITLE" --text="$text" --ok-label="$MSG_OK" --width=400 2>/dev/null || true
            ;;
        kdialog)
            kdialog --title "$MSG_TITLE" --msgbox "$text" 2>/dev/null || true
            ;;
        whiptail)
            whiptail --title "$MSG_TITLE" --msgbox "$text" 10 60 || true
            ;;
        dialog)
            dialog --title "$MSG_TITLE" --msgbox "$text" 10 60 || true
            ;;
        cli)
            log_msg "[Lustyx] $text"
            ;;
    esac
}

is_managed_symlink() {
    link_path="$1"
    expected_target="$2"
    [ -L "$link_path" ] || return 1
    if command -v readlink >/dev/null 2>&1; then
        resolved="$(readlink -f "$link_path" 2>/dev/null || true)"
        expected_resolved="$(readlink -f "$expected_target" 2>/dev/null || printf '%s' "$expected_target")"
        if [ -n "$resolved" ] && [ "$resolved" = "$expected_resolved" ]; then
            return 0
        fi
        raw_target="$(readlink "$link_path" 2>/dev/null || true)"
        if [ "$raw_target" = "$expected_target" ]; then
            return 0
        fi
    fi
    return 1
}

remove_marked_lines_from_file() {
    target_file="$1"
    marker="$2"
    [ -f "$target_file" ] || return 1
    grep -Fq -- "$marker" "$target_file" || return 1

    tmp_clean="$(mktemp "${TMPDIR:-/tmp}/lustyx-uninst-profile.XXXXXX")"
    grep -Fv -- "$marker" "$target_file" > "$tmp_clean" || true
    cat "$tmp_clean" > "$target_file"
    rm -f "$tmp_clean"
    return 0
}

cleanup_profiles() {
    marker="$1"
    for candidate in \
        "$HOME/.zshrc" \
        "$HOME/.bash_profile" \
        "$HOME/.bashrc" \
        "$HOME/.config/fish/config.fish" \
        "$HOME/.profile"
    do
        if remove_marked_lines_from_file "$candidate" "$marker"; then
            log_msg "[Lustyx] Cleaned $marker from: $candidate"
        fi
    done
}

select_ui_backend

if [ "$ASSUME_YES" -ne 1 ]; then
    if ! confirm_uninstall; then
        log_msg "[Lustyx] $MSG_CANCEL"
        exit 0
    fi
fi

# 1. Remove symlink only if it points to this installation's binary
SYMLINK_PATH="$BIN_DIR/lustyx"
EXPECTED_BIN="$INSTALL_DIR/bin/lustyx"
if is_managed_symlink "$SYMLINK_PATH" "$EXPECTED_BIN"; then
    rm -f "$SYMLINK_PATH"
    log_msg "[Lustyx] Removed symlink: $SYMLINK_PATH"
fi

# 2. Remove .desktop menu entries
for desktop_name in lustyx-repl.desktop lustyx-run.desktop lustyx-docs.desktop lustyx-uninstall.desktop; do
    df="$DATA_DIR/applications/$desktop_name"
    if [ -f "$df" ] || [ -L "$df" ]; then
        rm -f "$df"
    fi
done

# 3. Remove Desktop shortcut if recorded
if [ -n "$DESKTOP_DIR" ] && [ -f "$DESKTOP_DIR/lustyx-repl.desktop" ]; then
    rm -f "$DESKTOP_DIR/lustyx-repl.desktop"
fi

# 4. Remove MIME package definition
if [ -f "$DATA_DIR/mime/packages/lustyx.xml" ]; then
    rm -f "$DATA_DIR/mime/packages/lustyx.xml"
fi

# 5. Remove installed icons
for icon_size in 16 24 32 48 64 128 256; do
    app_icon="$DATA_DIR/icons/hicolor/${icon_size}x${icon_size}/apps/lustyx.png"
    mime_icon="$DATA_DIR/icons/hicolor/${icon_size}x${icon_size}/mimetypes/text-x-lustyx.png"
    [ -f "$app_icon" ] && rm -f "$app_icon"
    [ -f "$mime_icon" ] && rm -f "$mime_icon"
done

# 6. Refresh desktop caches best-effort
if command -v update-mime-database >/dev/null 2>&1 && [ -d "$DATA_DIR/mime" ]; then
    update-mime-database "$DATA_DIR/mime" >/dev/null 2>&1 || true
fi
if command -v update-desktop-database >/dev/null 2>&1 && [ -d "$DATA_DIR/applications" ]; then
    update-desktop-database "$DATA_DIR/applications" >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1 && [ -d "$DATA_DIR/icons/hicolor" ]; then
    gtk-update-icon-cache -f -t "$DATA_DIR/icons/hicolor" >/dev/null 2>&1 || true
fi

# 7. User-scope cache and shell profile cleanup
if [ "$SCOPE" = "user" ]; then
    CACHE_PARENT="${XDG_CACHE_HOME:-$HOME/.cache}/Lustyx"
    CACHE_DIR="$CACHE_PARENT/cache"
    if [ -d "$CACHE_DIR" ]; then
        rm -rf "$CACHE_DIR" 2>/dev/null || true
        rmdir "$CACHE_PARENT" 2>/dev/null || true
    fi
    cleanup_profiles "$PATH_WIZARD_MARKER"
    if [ "$MANAGED_LANG" = "1" ]; then
        cleanup_profiles "$LANG_WIZARD_MARKER"
    fi
    cleanup_mimeapps_default
fi

# 8. Remove install directory itself (run from outside the directory)
cd /
rm -rf "$INSTALL_DIR"

show_info "$MSG_DONE"
