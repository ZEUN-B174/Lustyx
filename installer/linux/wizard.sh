#!/bin/sh
# Interactive Linux Setup Wizard for Lustyx (.lx).
# UI backend auto-fallback: zenity / kdialog (GUI) -> whiptail / dialog (TUI) -> POSIX sh (CLI).

set -eu

PAYLOAD_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
UI_MODE="auto"
LANG_UI=""
LANG_EXPLICIT=0
CUSTOM_INSTALL_DIR=""
CUSTOM_BIN_DIR=""
ASSUME_YES=0
DO_UNINSTALL=0
QUIET=0

# Tri-state overrides: "" means use wizard default, "1" means on, "0" means off.
OVERRIDE_PATH=""
OVERRIDE_ASSOC=""
OVERRIDE_MENU=""
OVERRIDE_DESKTOP=""
OVERRIDE_PERSIST_LANG=""

PATH_WIZARD_MARKER="# Lustyx-Wizard-PATH"
LANG_WIZARD_MARKER="# Lustyx-Wizard-Lang"
LEGACY_LANG_MARKER="# Lustyx-Lang"

print_usage() {
    cat <<'EOF'
Usage: wizard.sh [OPTIONS]

Options:
  --payload <dir>       Extracted installer payload directory
  --ui <mode>           UI backend: auto, gui, tui, cli (default: auto)
  --lang <ko|en>        Installer & default REPL language (ko or en)
  --dir <path>          Install directory (default: ~/.local/share/lustyx or /opt/lustyx)
  --bin-dir <path>      Symlink directory (default: ~/.local/bin or /usr/local/bin)
  --no-path             Do not add bin dir to shell profile PATH
  --no-assoc            Do not register .lx MIME type and file association
  --no-menu             Do not create application menu entries
  --desktop-icon        Create a Lustyx REPL shortcut on Desktop (user scope)
  --persist-lang        Save LUSTYX_LANG in shell profile (user scope)
  --no-persist-lang     Do not save LUSTYX_LANG in shell profile
  -y, --yes, --unattended  Run non-interactively using defaults and flags
  --uninstall           Run uninstaller for the target install directory
  --quiet               Suppress informational CLI output in unattended mode
  --version             Print bundled Lustyx version and exit
  -h, --help            Show this help message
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

compare_versions() {
    # Echoes -1 (v1 < v2), 0 (v1 == v2), or 1 (v1 > v2)
    v1="${1#v}"
    v2="${2#v}"
    # Strip pre-release/build metadata for numeric comparison
    v1_num="${v1%%[-+]*}"
    v2_num="${v2%%[-+]*}"

    r1="$v1_num"
    r2="$v2_num"
    while [ -n "$r1" ] || [ -n "$r2" ]; do
        p1="${r1%%.*}"
        if [ "$r1" = "$p1" ]; then r1=""; else r1="${r1#*.}"; fi
        p2="${r2%%.*}"
        if [ "$r2" = "$p2" ]; then r2=""; else r2="${r2#*.}"; fi

        [ -z "$p1" ] && p1=0
        [ -z "$p2" ] && p2=0

        case "$p1" in *[!0-9]*) p1=0 ;; esac
        case "$p2" in *[!0-9]*) p2=0 ;; esac

        if [ "$p1" -lt "$p2" ]; then
            printf '%s' "-1"
            return 0
        elif [ "$p1" -gt "$p2" ]; then
            printf '%s' "1"
            return 0
        fi
    done

    if [ "$v1" = "$v2" ]; then
        printf '0'
    elif [ -n "$v1" ] && [ "$v1" = "$v1_num" ]; then
        printf '1'
    elif [ -n "$v2" ] && [ "$v2" = "$v2_num" ]; then
        printf '%s' "-1"
    else
        printf '0'
    fi
}

while [ $# -gt 0 ]; do
    case "$1" in
        --payload)
            [ $# -ge 2 ] || { echo "[Lustyx] Missing value for --payload" >&2; exit 1; }
            PAYLOAD_DIR="$2"
            shift 2
            ;;
        --ui)
            [ $# -ge 2 ] || { echo "[Lustyx] Missing value for --ui" >&2; exit 1; }
            UI_MODE="$2"
            shift 2
            ;;
        --lang)
            [ $# -ge 2 ] || { echo "[Lustyx] Missing value for --lang" >&2; exit 1; }
            norm_arg="$(normalize_lang "$2")"
            if [ -z "$norm_arg" ]; then
                echo "[Lustyx] Unsupported language: '$2' (expected 'ko' or 'en')." >&2
                exit 1
            fi
            LANG_UI="$norm_arg"
            LANG_EXPLICIT=1
            shift 2
            ;;
        --dir)
            [ $# -ge 2 ] || { echo "[Lustyx] Missing value for --dir" >&2; exit 1; }
            CUSTOM_INSTALL_DIR="$2"
            shift 2
            ;;
        --bin-dir)
            [ $# -ge 2 ] || { echo "[Lustyx] Missing value for --bin-dir" >&2; exit 1; }
            CUSTOM_BIN_DIR="$2"
            shift 2
            ;;
        --no-path)
            OVERRIDE_PATH="0"
            shift
            ;;
        --no-assoc)
            OVERRIDE_ASSOC="0"
            shift
            ;;
        --no-menu)
            OVERRIDE_MENU="0"
            shift
            ;;
        --desktop-icon)
            OVERRIDE_DESKTOP="1"
            shift
            ;;
        --persist-lang)
            OVERRIDE_PERSIST_LANG="1"
            shift
            ;;
        --no-persist-lang)
            OVERRIDE_PERSIST_LANG="0"
            shift
            ;;
        -y|--yes|--unattended)
            ASSUME_YES=1
            shift
            ;;
        --uninstall)
            DO_UNINSTALL=1
            shift
            ;;
        --quiet)
            QUIET=1
            shift
            ;;
        --version)
            if [ -f "$PAYLOAD_DIR/VERSION" ]; then
                ver_txt="$(sed -n '1p' "$PAYLOAD_DIR/VERSION" | tr -d '\r')"
                printf 'Lustyx %s\n' "$ver_txt"
            else
                printf 'Lustyx unknown\n'
            fi
            exit 0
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

# Scope detection based on effective UID
if [ "$(id -u)" -eq 0 ]; then
    SCOPE="system"
    DEFAULT_INSTALL_DIR="/opt/lustyx"
    DEFAULT_BIN_DIR="/usr/local/bin"
    DATA_DIR="/usr/local/share"
else
    SCOPE="user"
    DEFAULT_INSTALL_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/lustyx"
    DEFAULT_BIN_DIR="$HOME/.local/bin"
    DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}"
fi

INSTALL_DIR="${CUSTOM_INSTALL_DIR:-$DEFAULT_INSTALL_DIR}"
BIN_DIR="${CUSTOM_BIN_DIR:-$DEFAULT_BIN_DIR}"

NORM_INSTALL_DIR="$(normalize_abs_path "$INSTALL_DIR" 2>/dev/null || true)"
if [ -n "$NORM_INSTALL_DIR" ]; then
    INSTALL_DIR="$NORM_INSTALL_DIR"
fi
NORM_BIN_DIR="$(normalize_abs_path "$BIN_DIR" 2>/dev/null || true)"
if [ -z "$NORM_BIN_DIR" ] || [ "$NORM_BIN_DIR" = "/" ]; then
    echo "[Lustyx] Invalid binary link directory: $BIN_DIR" >&2
    exit 1
fi
BIN_DIR="$NORM_BIN_DIR"

if [ "$DO_UNINSTALL" -eq 1 ]; then
    UNINST_SCRIPT="$INSTALL_DIR/uninstall.sh"
    if [ ! -f "$UNINST_SCRIPT" ]; then
        echo "[Lustyx] Uninstaller not found: $UNINST_SCRIPT" >&2
        exit 1
    fi
    set -- --ui "$UI_MODE"
    [ "$ASSUME_YES" -eq 1 ] && set -- "$@" --yes
    [ "$QUIET" -eq 1 ] && set -- "$@" --quiet
    [ "$LANG_EXPLICIT" -eq 1 ] && set -- "$@" --lang "$LANG_UI"
    exec sh "$UNINST_SCRIPT" "$@"
fi

# Verify payload files
if [ ! -f "$PAYLOAD_DIR/bundle/lustyx" ] || [ ! -f "$PAYLOAD_DIR/VERSION" ]; then
    echo "[Lustyx] Invalid installer payload directory: $PAYLOAD_DIR" >&2
    exit 1
fi
TARGET_VERSION="$(sed -n '1p' "$PAYLOAD_DIR/VERSION" | tr -d '\r')"

if [ -z "$LANG_UI" ]; then
    LANG_UI="$(detect_system_lang)"
fi

log_msg() {
    if [ "$QUIET" -ne 1 ]; then
        printf '%s\n' "$1"
    fi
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

load_messages() {
    if [ "$LANG_UI" = "ko" ]; then
        MSG_TITLE="Lustyx ${TARGET_VERSION} 설치 마법사"
        MSG_NEXT="다음"
        MSG_BACK="취소"
        MSG_INSTALL="설치"
        MSG_OK="확인"
        MSG_YES="예"
        MSG_NO="아니요"
        MSG_CANCELLED="설치가 취소되었습니다."
        MSG_WELCOME="Lustyx ${TARGET_VERSION} 설치 마법사에 오신 것을 환영합니다."
        MSG_MODE_NEW="설치 모드: 신규 설치 (${TARGET_VERSION})"
        MSG_MODE_UPGRADE="설치 모드: 업데이트 (%s -> %s)"
        MSG_MODE_REINSTALL="설치 모드: 재설치 / 옵션 변경 (%s)"
        MSG_MODE_DOWNGRADE="설치 모드: 이전 버전으로 덮어쓰기 (%s -> %s)"
        MSG_NOTICE_UPGRADE="이미 Lustyx %s 버전이 설치되어 있습니다.\n계속 진행하면 %s 버전으로 업데이트합니다."
        MSG_NOTICE_REINSTALL="이미 동일한 Lustyx %s 버전이 설치되어 있습니다.\n계속 진행하면 기존 설치를 복구하거나 선택한 옵션으로 다시 설정합니다."
        MSG_NOTICE_DOWNGRADE="현재 더 최신 버전인 Lustyx %s 버전이 설치되어 있습니다.\n계속 진행하면 %s 버전으로 덮어씁니다."
        MSG_SCOPE_USER="사용자 전용 (sudo 불필요)"
        MSG_SCOPE_SYSTEM="시스템 전역 (root)"
        MSG_LICENSE_TITLE="라이선스 동의 (MIT)"
        MSG_LICENSE_Q="위 MIT 라이선스 조건에 동의하시겠습니까?"
        MSG_DIR_PROMPT="설치 디렉터리를 입력하세요:"
        MSG_DIR_INVALID="안전하지 않거나 잘못된 설치 경로입니다:"
        MSG_OPT_PROMPT="설치 옵션을 선택하세요:"
        MSG_OPT_PATH="PATH 환경 변수에 Lustyx 추가 (쉘 프로필)"
        MSG_OPT_ASSOC=".lx 파일 연결 및 더블클릭 실행 등록 (아이콘 포함)"
        MSG_OPT_MENU="앱 메뉴에 Lustyx 바로 가기 추가 (REPL · 문서 · 제거)"
        MSG_OPT_DESKTOP="바탕 화면에 Lustyx REPL 바로 가기 만들기"
        MSG_OPT_LANG="쉘 프로필에 LUSTYX_LANG 기본 언어 저장"
        MSG_SUMMARY_TITLE="설치 준비 완료"
        MSG_SUMMARY_PROCEED="이 설정으로 설치를 진행하시겠습니까?"
        MSG_SUMMARY_SCOPE="설치 범위"
        MSG_SUMMARY_DIR="설치 경로"
        MSG_SUMMARY_BIN="실행 링크"
        MSG_SUMMARY_OPTS="선택 옵션"
        MSG_OPT_NONE="(없음)"
        MSG_DONE_TITLE="설치 완료"
        MSG_DONE_BODY="Lustyx ${TARGET_VERSION} 설치가 완료되었습니다."
        MSG_DONE_BIN="실행 파일"
        MSG_DONE_UNINST="제거 명령"
        MSG_DONE_RELOAD="현재 터미널에서 바로 사용하려면 쉘을 다시 열거나 아래 명령을 실행하세요:"
        MSG_DONE_TRY="실행 예시:"
        MSG_PROMPT_CONT="계속하시겠습니까? [Y/n]"
        MSG_PROMPT_AGREE="동의하십니까? [Y/n]"
        MSG_DOCS_NAME="Lustyx 공식 문서"
        MSG_UNINST_NAME="Lustyx 제거"
        MSG_REPL_NAME="Lustyx REPL"
        MSG_RUN_NAME="Lustyx로 실행"
        MSG_LX_COMMENT="Lustyx 스크립트"
        MSG_DOCS_URL="https://zeun-b174.github.io/Lustyx/"
    else
        MSG_TITLE="Lustyx ${TARGET_VERSION} Setup Wizard"
        MSG_NEXT="Next"
        MSG_BACK="Cancel"
        MSG_INSTALL="Install"
        MSG_OK="OK"
        MSG_YES="Yes"
        MSG_NO="No"
        MSG_CANCELLED="Installation cancelled."
        MSG_WELCOME="Welcome to the Lustyx ${TARGET_VERSION} Setup Wizard."
        MSG_MODE_NEW="Install mode: Fresh install (${TARGET_VERSION})"
        MSG_MODE_UPGRADE="Install mode: Update (%s -> %s)"
        MSG_MODE_REINSTALL="Install mode: Reinstall / Modify options (%s)"
        MSG_MODE_DOWNGRADE="Install mode: Overwrite with older version (%s -> %s)"
        MSG_NOTICE_UPGRADE="Lustyx %s is already installed.\nContinuing will update it to version %s."
        MSG_NOTICE_REINSTALL="Lustyx %s (the same version) is already installed.\nContinuing will repair it or apply your selected options."
        MSG_NOTICE_DOWNGRADE="A newer version (Lustyx %s) is already installed.\nContinuing will overwrite it with version %s."
        MSG_SCOPE_USER="Per-user (no sudo required)"
        MSG_SCOPE_SYSTEM="System-wide (root)"
        MSG_LICENSE_TITLE="License Agreement (MIT)"
        MSG_LICENSE_Q="Do you accept the terms of the MIT License?"
        MSG_DIR_PROMPT="Enter the installation directory:"
        MSG_DIR_INVALID="Invalid or unsafe installation directory:"
        MSG_OPT_PROMPT="Select installation options:"
        MSG_OPT_PATH="Add Lustyx to PATH (shell profile)"
        MSG_OPT_ASSOC="Associate .lx files and enable double-click run (with icon)"
        MSG_OPT_MENU="Add Lustyx shortcuts to application menu (REPL, Docs, Uninstall)"
        MSG_OPT_DESKTOP="Create a Desktop shortcut for Lustyx REPL"
        MSG_OPT_LANG="Save LUSTYX_LANG default language in shell profile"
        MSG_SUMMARY_TITLE="Ready to Install"
        MSG_SUMMARY_PROCEED="Proceed with installation using these settings?"
        MSG_SUMMARY_SCOPE="Scope"
        MSG_SUMMARY_DIR="Install dir"
        MSG_SUMMARY_BIN="Binary link"
        MSG_SUMMARY_OPTS="Options"
        MSG_OPT_NONE="(none)"
        MSG_DONE_TITLE="Installation Complete"
        MSG_DONE_BODY="Lustyx ${TARGET_VERSION} has been installed successfully."
        MSG_DONE_BIN="Binary"
        MSG_DONE_UNINST="Uninstall"
        MSG_DONE_RELOAD="Open a new terminal or run:"
        MSG_DONE_TRY="Try running:"
        MSG_PROMPT_CONT="Continue? [Y/n]"
        MSG_PROMPT_AGREE="Do you agree? [Y/n]"
        MSG_DOCS_NAME="Lustyx Documentation"
        MSG_UNINST_NAME="Uninstall Lustyx"
        MSG_REPL_NAME="Lustyx REPL"
        MSG_RUN_NAME="Run with Lustyx"
        MSG_LX_COMMENT="Lustyx Script"
        MSG_DOCS_URL="https://zeun-b174.github.io/Lustyx/en/"
    fi
}

ui_pick_language() {
    if [ "$LANG_UI" = "ko" ]; then
        def_ko="TRUE"
        def_en="FALSE"
        def_tag="ko"
    else
        def_ko="FALSE"
        def_en="TRUE"
        def_tag="en"
    fi

    picked=""
    case "$UI_BACKEND" in
        zenity)
            picked="$(zenity --list --radiolist \
                --title="Lustyx Setup" \
                --text="Select language / 언어를 선택하세요:" \
                --column="" --column="Code" --column="Language" \
                --hide-column=2 --width=380 --height=220 \
                "$def_ko" "ko" "한국어 (Korean)" \
                "$def_en" "en" "English" 2>/dev/null)" || return 1
            ;;
        kdialog)
            picked="$(kdialog --title "Lustyx Setup" \
                --radiolist "Select language / 언어를 선택하세요:" \
                "ko" "한국어 (Korean)" "$([ "$def_tag" = "ko" ] && printf 'on' || printf 'off')" \
                "en" "English" "$([ "$def_tag" = "en" ] && printf 'on' || printf 'off')" 2>/dev/null)" || return 1
            ;;
        whiptail)
            picked="$(whiptail --title "Lustyx Setup" \
                --radiolist "Select language / 언어를 선택하세요:" 13 54 2 \
                "ko" "한국어 (Korean)" "$([ "$def_tag" = "ko" ] && printf 'ON' || printf 'OFF')" \
                "en" "English" "$([ "$def_tag" = "en" ] && printf 'ON' || printf 'OFF')" \
                3>&1 1>&2 2>&3)" || return 1
            ;;
        dialog)
            picked="$(dialog --title "Lustyx Setup" \
                --radiolist "Select language / 언어를 선택하세요:" 13 54 2 \
                "ko" "한국어 (Korean)" "$([ "$def_tag" = "ko" ] && printf 'ON' || printf 'OFF')" \
                "en" "English" "$([ "$def_tag" = "en" ] && printf 'ON' || printf 'OFF')" \
                3>&1 1>&2 2>&3)" || return 1
            ;;
        cli)
            printf 'Select language / 언어를 선택하세요:\n'
            printf '  1) 한국어 (Korean)\n'
            printf '  2) English\n'
            if [ "$def_tag" = "ko" ]; then
                printf 'Choice [1]: '
            else
                printf 'Choice [2]: '
            fi
            IFS= read -r choice || choice=""
            case "$choice" in
                1|ko|KO) picked="ko" ;;
                2|en|EN) picked="en" ;;
                '') picked="$def_tag" ;;
                *) picked="$def_tag" ;;
            esac
            ;;
    esac

    case "$picked" in
        ko|en) LANG_UI="$picked" ;;
        *) LANG_UI="$def_tag" ;;
    esac
    return 0
}

ui_yesno_default_yes() {
    title="$1"
    body="$2"
    prompt_text="$3"
    case "$UI_BACKEND" in
        zenity)
            zenity --question --no-markup --title="$title" --text="$body" --ok-label="$MSG_NEXT" --cancel-label="$MSG_BACK" --width=500 2>/dev/null
            ;;
        kdialog)
            kdialog --title "$title" --yesno "$body" 2>/dev/null
            ;;
        whiptail)
            whiptail --title "$title" --yesno "$body" 15 68
            ;;
        dialog)
            dialog --title "$title" --yesno "$body" 15 68
            ;;
        cli)
            printf '\n%s\n%s ' "$body" "$prompt_text"
            IFS= read -r ans || ans=""
            case "$ans" in
                n|N|no|NO|No) return 1 ;;
                *) return 0 ;;
            esac
            ;;
    esac
}

ui_license() {
    lic_file="$PAYLOAD_DIR/LICENSE"
    case "$UI_BACKEND" in
        zenity)
            zenity --text-info --title="$MSG_LICENSE_TITLE" --filename="$lic_file" \
                --checkbox="$MSG_LICENSE_Q" --ok-label="$MSG_NEXT" --cancel-label="$MSG_BACK" \
                --width=640 --height=440 2>/dev/null
            ;;
        kdialog)
            kdialog --title "$MSG_LICENSE_TITLE" --textbox "$lic_file" 640 420 2>/dev/null || return 1
            kdialog --title "$MSG_LICENSE_TITLE" --yesno "$MSG_LICENSE_Q" 2>/dev/null
            ;;
        whiptail)
            lic_body="$(cat "$lic_file")

$MSG_LICENSE_Q"
            whiptail --title "$MSG_LICENSE_TITLE" --scrolltext --yesno "$lic_body" 22 76
            ;;
        dialog)
            dialog --title "$MSG_LICENSE_TITLE" --textbox "$lic_file" 20 76 || return 1
            dialog --title "$MSG_LICENSE_TITLE" --yesno "$MSG_LICENSE_Q" 8 60
            ;;
        cli)
            printf '\n=== %s ===\n' "$MSG_LICENSE_TITLE"
            cat "$lic_file"
            printf '\n%s %s ' "$MSG_LICENSE_Q" "$MSG_PROMPT_AGREE"
            IFS= read -r ans || ans=""
            case "$ans" in
                n|N|no|NO|No) return 1 ;;
                *) return 0 ;;
            esac
            ;;
    esac
}

ui_input_dir() {
    current="$1"
    case "$UI_BACKEND" in
        zenity)
            zenity --entry --title="$MSG_TITLE" --text="$MSG_DIR_PROMPT" --entry-text="$current" \
                --ok-label="$MSG_NEXT" --cancel-label="$MSG_BACK" --width=500 2>/dev/null
            ;;
        kdialog)
            kdialog --title "$MSG_TITLE" --inputbox "$MSG_DIR_PROMPT" "$current" 2>/dev/null
            ;;
        whiptail)
            whiptail --title "$MSG_TITLE" --inputbox "$MSG_DIR_PROMPT" 10 68 "$current" 3>&1 1>&2 2>&3
            ;;
        dialog)
            dialog --title "$MSG_TITLE" --inputbox "$MSG_DIR_PROMPT" 10 68 "$current" 3>&1 1>&2 2>&3
            ;;
        cli)
            printf '\n%s\n[%s]: ' "$MSG_DIR_PROMPT" "$current" >&2
            IFS= read -r entered || entered=""
            if [ -n "$entered" ]; then
                printf '%s' "$entered"
            else
                printf '%s' "$current"
            fi
            ;;
    esac
}

ui_checklist() {
    sel=""
    case "$UI_BACKEND" in
        zenity)
            if [ "$SCOPE" = "user" ]; then
                sel="$(zenity --list --checklist \
                    --title="$MSG_TITLE" --text="$MSG_OPT_PROMPT" \
                    --column="" --column="ID" --column="Option" \
                    --hide-column=2 --separator="|" --width=580 --height=320 \
                    "$([ "$OPT_PATH" = "1" ] && printf 'TRUE' || printf 'FALSE')" "path" "$MSG_OPT_PATH" \
                    "$([ "$OPT_ASSOC" = "1" ] && printf 'TRUE' || printf 'FALSE')" "assoc" "$MSG_OPT_ASSOC" \
                    "$([ "$OPT_MENU" = "1" ] && printf 'TRUE' || printf 'FALSE')" "menu" "$MSG_OPT_MENU" \
                    "$([ "$OPT_DESKTOP" = "1" ] && printf 'TRUE' || printf 'FALSE')" "desktop" "$MSG_OPT_DESKTOP" \
                    "$([ "$OPT_LANG_PERSIST" = "1" ] && printf 'TRUE' || printf 'FALSE')" "lang" "$MSG_OPT_LANG" \
                    2>/dev/null)" || return 1
            else
                sel="$(zenity --list --checklist \
                    --title="$MSG_TITLE" --text="$MSG_OPT_PROMPT" \
                    --column="" --column="ID" --column="Option" \
                    --hide-column=2 --separator="|" --width=580 --height=260 \
                    "$([ "$OPT_ASSOC" = "1" ] && printf 'TRUE' || printf 'FALSE')" "assoc" "$MSG_OPT_ASSOC" \
                    "$([ "$OPT_MENU" = "1" ] && printf 'TRUE' || printf 'FALSE')" "menu" "$MSG_OPT_MENU" \
                    2>/dev/null)" || return 1
            fi
            sel="$(printf '%s' "$sel" | tr '|' ' ')"
            ;;
        kdialog)
            if [ "$SCOPE" = "user" ]; then
                sel="$(kdialog --title "$MSG_TITLE" --checklist "$MSG_OPT_PROMPT" \
                    "path" "$MSG_OPT_PATH" "$([ "$OPT_PATH" = "1" ] && printf 'on' || printf 'off')" \
                    "assoc" "$MSG_OPT_ASSOC" "$([ "$OPT_ASSOC" = "1" ] && printf 'on' || printf 'off')" \
                    "menu" "$MSG_OPT_MENU" "$([ "$OPT_MENU" = "1" ] && printf 'on' || printf 'off')" \
                    "desktop" "$MSG_OPT_DESKTOP" "$([ "$OPT_DESKTOP" = "1" ] && printf 'on' || printf 'off')" \
                    "lang" "$MSG_OPT_LANG" "$([ "$OPT_LANG_PERSIST" = "1" ] && printf 'on' || printf 'off')" \
                    --separate-output 2>/dev/null)" || return 1
            else
                sel="$(kdialog --title "$MSG_TITLE" --checklist "$MSG_OPT_PROMPT" \
                    "assoc" "$MSG_OPT_ASSOC" "$([ "$OPT_ASSOC" = "1" ] && printf 'on' || printf 'off')" \
                    "menu" "$MSG_OPT_MENU" "$([ "$OPT_MENU" = "1" ] && printf 'on' || printf 'off')" \
                    --separate-output 2>/dev/null)" || return 1
            fi
            sel="$(printf '%s' "$sel" | tr '\n' ' ')"
            ;;
        whiptail|dialog)
            if [ "$SCOPE" = "user" ]; then
                sel="$("$UI_BACKEND" --title "$MSG_TITLE" --checklist "$MSG_OPT_PROMPT" 17 76 5 \
                    "path" "$MSG_OPT_PATH" "$([ "$OPT_PATH" = "1" ] && printf 'ON' || printf 'OFF')" \
                    "assoc" "$MSG_OPT_ASSOC" "$([ "$OPT_ASSOC" = "1" ] && printf 'ON' || printf 'OFF')" \
                    "menu" "$MSG_OPT_MENU" "$([ "$OPT_MENU" = "1" ] && printf 'ON' || printf 'OFF')" \
                    "desktop" "$MSG_OPT_DESKTOP" "$([ "$OPT_DESKTOP" = "1" ] && printf 'ON' || printf 'OFF')" \
                    "lang" "$MSG_OPT_LANG" "$([ "$OPT_LANG_PERSIST" = "1" ] && printf 'ON' || printf 'OFF')" \
                    3>&1 1>&2 2>&3)" || return 1
            else
                sel="$("$UI_BACKEND" --title "$MSG_TITLE" --checklist "$MSG_OPT_PROMPT" 14 76 2 \
                    "assoc" "$MSG_OPT_ASSOC" "$([ "$OPT_ASSOC" = "1" ] && printf 'ON' || printf 'OFF')" \
                    "menu" "$MSG_OPT_MENU" "$([ "$OPT_MENU" = "1" ] && printf 'ON' || printf 'OFF')" \
                    3>&1 1>&2 2>&3)" || return 1
            fi
            sel="$(printf '%s' "$sel" | tr -d '"')"
            ;;
        cli)
            printf '\n%s\n' "$MSG_OPT_PROMPT"
            if [ "$SCOPE" = "user" ]; then
                ask_toggle "$MSG_OPT_PATH" "$OPT_PATH"
                OPT_PATH="$TOGGLE_RESULT"
            fi
            ask_toggle "$MSG_OPT_ASSOC" "$OPT_ASSOC"
            OPT_ASSOC="$TOGGLE_RESULT"
            ask_toggle "$MSG_OPT_MENU" "$OPT_MENU"
            OPT_MENU="$TOGGLE_RESULT"
            if [ "$SCOPE" = "user" ]; then
                ask_toggle "$MSG_OPT_DESKTOP" "$OPT_DESKTOP"
                OPT_DESKTOP="$TOGGLE_RESULT"
                ask_toggle "$MSG_OPT_LANG" "$OPT_LANG_PERSIST"
                OPT_LANG_PERSIST="$TOGGLE_RESULT"
            fi
            return 0
            ;;
    esac

    [ "$SCOPE" = "user" ] && OPT_PATH="0"
    OPT_ASSOC="0"
    OPT_MENU="0"
    OPT_DESKTOP="0"
    OPT_LANG_PERSIST="0"
    for item in $sel; do
        case "$item" in
            path) OPT_PATH="1" ;;
            assoc) OPT_ASSOC="1" ;;
            menu) OPT_MENU="1" ;;
            desktop) OPT_DESKTOP="1" ;;
            lang) OPT_LANG_PERSIST="1" ;;
        esac
    done
    return 0
}

ask_toggle() {
    label="$1"
    cur="$2"
    if [ "$cur" = "1" ]; then
        hint="[Y/n]"
    else
        hint="[y/N]"
    fi
    printf '  - %s %s: ' "$label" "$hint"
    IFS= read -r ans || ans=""
    case "$ans" in
        '') TOGGLE_RESULT="$cur" ;;
        y|Y|yes|YES|Yes) TOGGLE_RESULT="1" ;;
        n|N|no|NO|No) TOGGLE_RESULT="0" ;;
        *) TOGGLE_RESULT="$cur" ;;
    esac
}

ui_show_error() {
    text="$1"
    case "$UI_BACKEND" in
        zenity) zenity --error --no-markup --title="$MSG_TITLE" --text="$text" --width=440 2>/dev/null || true ;;
        kdialog) kdialog --title "$MSG_TITLE" --error "$text" 2>/dev/null || true ;;
        whiptail) whiptail --title "$MSG_TITLE" --msgbox "$text" 10 64 || true ;;
        dialog) dialog --title "$MSG_TITLE" --msgbox "$text" 10 64 || true ;;
        cli) echo "[Lustyx] $text" >&2 ;;
    esac
}

ui_show_complete() {
    text="$1"
    if [ "$QUIET" -eq 1 ] && [ "$ASSUME_YES" -eq 1 ]; then
        return 0
    fi
    case "$UI_BACKEND" in
        zenity) zenity --info --no-markup --title="$MSG_DONE_TITLE" --text="$text" --ok-label="$MSG_OK" --width=520 2>/dev/null || true ;;
        kdialog) kdialog --title "$MSG_DONE_TITLE" --msgbox "$text" 2>/dev/null || true ;;
        whiptail) whiptail --title "$MSG_DONE_TITLE" --msgbox "$text" 18 72 || true ;;
        dialog) dialog --title "$MSG_DONE_TITLE" --msgbox "$text" 18 72 || true ;;
        cli) printf '\n%s\n' "$text" ;;
    esac
}

detect_installed_version() {
    check_dir="$1"
    INSTALLED_VERSION=""
    if [ -f "$check_dir/VERSION" ]; then
        INSTALLED_VERSION="$(sed -n '1p' "$check_dir/VERSION" | tr -d '\r' | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')"
        return 0
    fi
    if [ -L "$BIN_DIR/lustyx" ] && command -v readlink >/dev/null 2>&1; then
        resolved_bin="$(readlink -f "$BIN_DIR/lustyx" 2>/dev/null || true)"
        if [ "$resolved_bin" = "$check_dir/bin/lustyx" ] && [ -x "$resolved_bin" ]; then
            ver_out="$("$resolved_bin" --version 2>/dev/null || true)"
            case "$ver_out" in
                *"Lustyx "*)
                    INSTALLED_VERSION="${ver_out#*Lustyx }"
                    INSTALLED_VERSION="${INSTALLED_VERSION%% *}"
                    ;;
            esac
        fi
    fi
}

resolve_shell_profile() {
    shell_name="$(basename "${SHELL:-sh}")"
    case "$shell_name" in
        zsh)
            PROFILE_FILE="$HOME/.zshrc"
            PROFILE_SHELL="zsh"
            ;;
        bash)
            PROFILE_FILE="$HOME/.bashrc"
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
    mkdir -p "$(dirname "$target_file")"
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

cleanup_profiles_for_home() {
    target_home="$1"
    marker="$2"
    [ -n "$target_home" ] || return 0
    for candidate in \
        "$target_home/.zshrc" \
        "$target_home/.bash_profile" \
        "$target_home/.bashrc" \
        "$target_home/.config/fish/config.fish" \
        "$target_home/.profile"
    do
        remove_marked_lines_from_file "$candidate" "$marker" >/dev/null 2>&1 || true
    done
}

cleanup_profiles() {
    cleanup_profiles_for_home "$HOME" "$1"
}

resolve_legacy_home() {
    LEGACY_HOME=""
    if [ "$SCOPE" = "user" ]; then
        LEGACY_HOME="$HOME"
    elif [ "$SCOPE" = "system" ] && [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != "root" ]; then
        if command -v getent >/dev/null 2>&1; then
            LEGACY_HOME="$(getent passwd "$SUDO_USER" 2>/dev/null | cut -d: -f6 || true)"
        fi
        if [ -z "$LEGACY_HOME" ] && [ -f /etc/passwd ]; then
            LEGACY_HOME="$(awk -F: -v u="$SUDO_USER" '$1 == u { print $6; exit }' /etc/passwd 2>/dev/null || true)"
        fi
    fi
}

cleanup_legacy_cli_at() {
    legacy_bin="$1"
    cache_parent="$2"
    if [ -f "$legacy_bin" ] && [ ! -L "$legacy_bin" ]; then
        legacy_ver="$("$legacy_bin" --version 2>/dev/null || true)"
        case "$legacy_ver" in
            *"Lustyx "*)
                rm -f "$legacy_bin"
                LEGACY_SCRIPT_CLEANED=1
                if [ -n "$cache_parent" ] && [ -d "$cache_parent/cache" ]; then
                    rm -rf "$cache_parent/cache" 2>/dev/null || true
                    rmdir "$cache_parent" 2>/dev/null || true
                fi
                log_msg "[Lustyx] Removed legacy install.sh binary: $legacy_bin"
                ;;
        esac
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

escape_dq() {
    printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g; s/\$/\\$/g; s/`/\\`/g'
}

escape_desktop_exec_arg() {
    printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g; s/`/\\`/g; s/\$/\\$/g; s/%/%%/g'
}

resolve_desktop_dir() {
    DESKTOP_DIR=""
    if command -v xdg-user-dir >/dev/null 2>&1; then
        detected="$(xdg-user-dir DESKTOP 2>/dev/null || true)"
        if [ -n "$detected" ] && [ "$detected" != "$HOME" ]; then
            DESKTOP_DIR="$detected"
        fi
    fi
    if [ -z "$DESKTOP_DIR" ]; then
        DESKTOP_DIR="$HOME/Desktop"
    fi
}

select_ui_backend

# Step 1: Language picker (interactive when --lang not explicitly provided)
if [ "$ASSUME_YES" -ne 1 ] && [ "$LANG_EXPLICIT" -eq 0 ]; then
    if ! ui_pick_language; then
        echo "[Lustyx] Installation cancelled."
        exit 0
    fi
fi

load_messages

# Compute initial option defaults
if [ "$SCOPE" = "user" ]; then
    OPT_PATH="${OVERRIDE_PATH:-1}"
    OPT_DESKTOP="${OVERRIDE_DESKTOP:-0}"
    if [ -n "$OVERRIDE_PERSIST_LANG" ]; then
        OPT_LANG_PERSIST="$OVERRIDE_PERSIST_LANG"
    elif [ "$LANG_UI" = "en" ]; then
        OPT_LANG_PERSIST="1"
    else
        OPT_LANG_PERSIST="0"
    fi
else
    OPT_PATH="0"
    OPT_DESKTOP="0"
    OPT_LANG_PERSIST="0"
fi
OPT_ASSOC="${OVERRIDE_ASSOC:-1}"
OPT_MENU="${OVERRIDE_MENU:-1}"

detect_installed_version "$INSTALL_DIR"
MODE_LINE="$MSG_MODE_NEW"
NOTICE_TEXT="$MSG_WELCOME"
if [ -n "$INSTALLED_VERSION" ]; then
    VER_CMP="$(compare_versions "$INSTALLED_VERSION" "$TARGET_VERSION")"
    if [ "$VER_CMP" -lt 0 ]; then
        MODE_LINE="$(printf "$MSG_MODE_UPGRADE" "$INSTALLED_VERSION" "$TARGET_VERSION")"
        NOTICE_TEXT="$(printf "$MSG_NOTICE_UPGRADE" "$INSTALLED_VERSION" "$TARGET_VERSION")"
    elif [ "$VER_CMP" -eq 0 ]; then
        MODE_LINE="$(printf "$MSG_MODE_REINSTALL" "$INSTALLED_VERSION")"
        NOTICE_TEXT="$(printf "$MSG_NOTICE_REINSTALL" "$INSTALLED_VERSION")"
    else
        MODE_LINE="$(printf "$MSG_MODE_DOWNGRADE" "$INSTALLED_VERSION" "$TARGET_VERSION")"
        NOTICE_TEXT="$(printf "$MSG_NOTICE_DOWNGRADE" "$INSTALLED_VERSION" "$TARGET_VERSION")"
    fi
fi

if [ "$SCOPE" = "system" ]; then
    SCOPE_LABEL="$MSG_SCOPE_SYSTEM"
else
    SCOPE_LABEL="$MSG_SCOPE_USER"
fi

# Interactive wizard flow
if [ "$ASSUME_YES" -ne 1 ]; then
    # Step 2: Welcome / existing installation notice
    WELCOME_BODY="${NOTICE_TEXT}

${MODE_LINE}
${MSG_SUMMARY_SCOPE}: ${SCOPE_LABEL}"
    if ! ui_yesno_default_yes "$MSG_TITLE" "$WELCOME_BODY" "$MSG_PROMPT_CONT"; then
        log_msg "[Lustyx] $MSG_CANCELLED"
        exit 0
    fi

    # Step 3: License agreement
    if ! ui_license; then
        log_msg "[Lustyx] $MSG_CANCELLED"
        exit 0
    fi

    # Step 4: Install directory
    while true; do
        entered_dir="$(ui_input_dir "$INSTALL_DIR")" || {
            log_msg "[Lustyx] $MSG_CANCELLED"
            exit 0
        }
        entered_dir="$(printf '%s' "$entered_dir" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')"
        norm_entered="$(normalize_abs_path "$entered_dir" 2>/dev/null || true)"
        if [ -n "$norm_entered" ] && is_safe_target_dir "$norm_entered"; then
            INSTALL_DIR="$norm_entered"
            break
        fi
        ui_show_error "${MSG_DIR_INVALID} ${entered_dir}"
    done

    # Re-evaluate existing installation notice if user changed directory
    detect_installed_version "$INSTALL_DIR"
    MODE_LINE="$MSG_MODE_NEW"
    if [ -n "$INSTALLED_VERSION" ]; then
        VER_CMP="$(compare_versions "$INSTALLED_VERSION" "$TARGET_VERSION")"
        if [ "$VER_CMP" -lt 0 ]; then
            MODE_LINE="$(printf "$MSG_MODE_UPGRADE" "$INSTALLED_VERSION" "$TARGET_VERSION")"
        elif [ "$VER_CMP" -eq 0 ]; then
            MODE_LINE="$(printf "$MSG_MODE_REINSTALL" "$INSTALLED_VERSION")"
        else
            MODE_LINE="$(printf "$MSG_MODE_DOWNGRADE" "$INSTALLED_VERSION" "$TARGET_VERSION")"
        fi
    fi

    # Step 5: Task checklist
    if ! ui_checklist; then
        log_msg "[Lustyx] $MSG_CANCELLED"
        exit 0
    fi

    # Step 6: Summary / Ready confirmation
    OPTS_SUMMARY=""
    [ "$OPT_PATH" = "1" ] && OPTS_SUMMARY="${OPTS_SUMMARY}  - ${MSG_OPT_PATH}\n"
    [ "$OPT_ASSOC" = "1" ] && OPTS_SUMMARY="${OPTS_SUMMARY}  - ${MSG_OPT_ASSOC}\n"
    [ "$OPT_MENU" = "1" ] && OPTS_SUMMARY="${OPTS_SUMMARY}  - ${MSG_OPT_MENU}\n"
    [ "$OPT_DESKTOP" = "1" ] && OPTS_SUMMARY="${OPTS_SUMMARY}  - ${MSG_OPT_DESKTOP}\n"
    [ "$OPT_LANG_PERSIST" = "1" ] && OPTS_SUMMARY="${OPTS_SUMMARY}  - ${MSG_OPT_LANG} (${LANG_UI})\n"
    if [ -z "$OPTS_SUMMARY" ]; then
        OPTS_SUMMARY="  ${MSG_OPT_NONE}\n"
    fi

    SUMMARY_BODY="$(printf '%s\n%s: %s\n%s: %s\n%s: %s/lustyx\n\n%s:\n%b\n%s' \
        "$MODE_LINE" \
        "$MSG_SUMMARY_SCOPE" "$SCOPE_LABEL" \
        "$MSG_SUMMARY_DIR" "$INSTALL_DIR" \
        "$MSG_SUMMARY_BIN" "$BIN_DIR" \
        "$MSG_SUMMARY_OPTS" "$OPTS_SUMMARY" \
        "$MSG_SUMMARY_PROCEED")"
    if ! ui_yesno_default_yes "$MSG_SUMMARY_TITLE" "$SUMMARY_BODY" "$MSG_PROMPT_CONT"; then
        log_msg "[Lustyx] $MSG_CANCELLED"
        exit 0
    fi
fi

# Validate final install directory (also applies to unattended --dir)
if ! is_safe_target_dir "$INSTALL_DIR"; then
    echo "[Lustyx] ${MSG_DIR_INVALID} ${INSTALL_DIR}" >&2
    exit 1
fi

log_msg "[Lustyx] $MODE_LINE"

# 1. Cleanup legacy install.sh standalone binary (user & sudo/custom --bin-dir parity)
LEGACY_SCRIPT_CLEANED=0
resolve_legacy_home
if [ "$SCOPE" = "user" ]; then
    cleanup_legacy_cli_at "$BIN_DIR/lustyx" "${XDG_CACHE_HOME:-$HOME/.cache}/Lustyx"
fi
if [ -n "$LEGACY_HOME" ] && [ "$LEGACY_HOME/.local/bin" != "$BIN_DIR" ]; then
    if [ "$SCOPE" = "user" ]; then
        LEGACY_CACHE_PARENT="${XDG_CACHE_HOME:-$HOME/.cache}/Lustyx"
    else
        LEGACY_CACHE_PARENT="$LEGACY_HOME/.cache/Lustyx"
    fi
    cleanup_legacy_cli_at "$LEGACY_HOME/.local/bin/lustyx" "$LEGACY_CACHE_PARENT"
fi

# 2. Atomic staging into <INSTALL_DIR>/.staging.<pid>
mkdir -p "$INSTALL_DIR"
STAGE_DIR="$INSTALL_DIR/.staging.$$"
OLD_BIN_DIR="$INSTALL_DIR/.bin.old.$$"
cleanup_stage() {
    if [ -d "$STAGE_DIR" ]; then
        rm -rf "$STAGE_DIR" 2>/dev/null || true
    fi
    if [ -d "$OLD_BIN_DIR" ]; then
        rm -rf "$OLD_BIN_DIR" 2>/dev/null || true
    fi
}
trap cleanup_stage EXIT INT TERM

mkdir -p "$STAGE_DIR/bin" "$STAGE_DIR/assets"
cp -R "$PAYLOAD_DIR/bundle/." "$STAGE_DIR/bin/"
cp "$PAYLOAD_DIR/lustyx-run.sh" "$STAGE_DIR/bin/lustyx-run.sh"
chmod 755 "$STAGE_DIR/bin/lustyx" "$STAGE_DIR/bin/lustyx-run.sh"

cp "$PAYLOAD_DIR/uninstall.sh" "$STAGE_DIR/uninstall.sh"
chmod 755 "$STAGE_DIR/uninstall.sh"
cp "$PAYLOAD_DIR/LICENSE" "$STAGE_DIR/LICENSE"
cp "$PAYLOAD_DIR/VERSION" "$STAGE_DIR/VERSION"
if [ -f "$PAYLOAD_DIR/icons/apps/256.png" ]; then
    cp "$PAYLOAD_DIR/icons/apps/256.png" "$STAGE_DIR/assets/lustyx.png"
fi
if [ -f "$PAYLOAD_DIR/icons/mimetypes/256.png" ]; then
    cp "$PAYLOAD_DIR/icons/mimetypes/256.png" "$STAGE_DIR/assets/lustyx-file.png"
fi

# Replace previous bin/ cleanly so stale shared libraries do not linger
if [ -d "$INSTALL_DIR/bin" ]; then
    mv "$INSTALL_DIR/bin" "$OLD_BIN_DIR"
fi
mv "$STAGE_DIR/bin" "$INSTALL_DIR/bin"
if [ -d "$OLD_BIN_DIR" ]; then
    rm -rf "$OLD_BIN_DIR"
fi

rm -rf "$INSTALL_DIR/assets"
mv "$STAGE_DIR/assets" "$INSTALL_DIR/assets"
mv "$STAGE_DIR/uninstall.sh" "$INSTALL_DIR/uninstall.sh"
mv "$STAGE_DIR/LICENSE" "$INSTALL_DIR/LICENSE"
mv "$STAGE_DIR/VERSION" "$INSTALL_DIR/VERSION"
rm -rf "$STAGE_DIR"

# 3. Create symlink <BIN_DIR>/lustyx -> <INSTALL_DIR>/bin/lustyx atomically
mkdir -p "$BIN_DIR"
TMP_LINK="$BIN_DIR/.lustyx.link.$$"
rm -f "$TMP_LINK"
ln -s "$INSTALL_DIR/bin/lustyx" "$TMP_LINK"
mv -f "$TMP_LINK" "$BIN_DIR/lustyx"

# 4. Install or remove PNG icons
if [ "$OPT_MENU" = "1" ] || [ "$OPT_ASSOC" = "1" ] || [ "$OPT_DESKTOP" = "1" ]; then
    for icon_size in 16 24 32 48 64 128 256; do
        src_app="$PAYLOAD_DIR/icons/apps/${icon_size}.png"
        if [ -f "$src_app" ]; then
            dst_dir="$DATA_DIR/icons/hicolor/${icon_size}x${icon_size}/apps"
            mkdir -p "$dst_dir"
            cp "$src_app" "$dst_dir/lustyx.png"
        fi
    done
else
    for icon_size in 16 24 32 48 64 128 256; do
        rm -f "$DATA_DIR/icons/hicolor/${icon_size}x${icon_size}/apps/lustyx.png"
    done
fi

# 5. .lx MIME type & file association
if [ "$OPT_ASSOC" = "1" ]; then
    for icon_size in 16 24 32 48 64 128 256; do
        src_mime="$PAYLOAD_DIR/icons/mimetypes/${icon_size}.png"
        if [ -f "$src_mime" ]; then
            dst_dir="$DATA_DIR/icons/hicolor/${icon_size}x${icon_size}/mimetypes"
            mkdir -p "$dst_dir"
            cp "$src_mime" "$dst_dir/text-x-lustyx.png"
        fi
    done

    mkdir -p "$DATA_DIR/mime/packages"
    cat > "$DATA_DIR/mime/packages/lustyx.xml" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<mime-info xmlns="http://www.freedesktop.org/standards/shared-mime-info">
  <mime-type type="text/x-lustyx">
    <comment>${MSG_LX_COMMENT}</comment>
    <sub-class-of type="text/plain"/>
    <icon name="text-x-lustyx"/>
    <generic-icon name="text-x-lustyx"/>
    <glob pattern="*.lx"/>
  </mime-type>
</mime-info>
EOF

    mkdir -p "$DATA_DIR/applications"
    ESC_RUN_SH="$(escape_desktop_exec_arg "${INSTALL_DIR}/bin/lustyx-run.sh")"
    cat > "$DATA_DIR/applications/lustyx-run.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=${MSG_RUN_NAME}
Comment=${MSG_LX_COMMENT}
Exec="${ESC_RUN_SH}" %f
Icon=lustyx
Terminal=true
NoDisplay=true
MimeType=text/x-lustyx;
Categories=Development;
EOF
    chmod 644 "$DATA_DIR/applications/lustyx-run.desktop"
else
    rm -f "$DATA_DIR/mime/packages/lustyx.xml"
    rm -f "$DATA_DIR/applications/lustyx-run.desktop"
    for icon_size in 16 24 32 48 64 128 256; do
        rm -f "$DATA_DIR/icons/hicolor/${icon_size}x${icon_size}/mimetypes/text-x-lustyx.png"
    done
    cleanup_mimeapps_default
fi

# 6. Application menu entries
ESC_LUSTYX_BIN="$(escape_desktop_exec_arg "${INSTALL_DIR}/bin/lustyx")"
ESC_UNINST_SH="$(escape_desktop_exec_arg "${INSTALL_DIR}/uninstall.sh")"
REPL_EXEC="\"${ESC_LUSTYX_BIN}\""
if [ "$LANG_UI" = "en" ]; then
    REPL_EXEC="\"${ESC_LUSTYX_BIN}\" --lang en"
fi

if [ "$OPT_MENU" = "1" ]; then
    mkdir -p "$DATA_DIR/applications"
    cat > "$DATA_DIR/applications/lustyx-repl.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=${MSG_REPL_NAME}
Comment=Lustyx Interactive REPL
Exec=${REPL_EXEC}
Icon=lustyx
Terminal=true
Categories=Development;ConsoleOnly;
EOF

    cat > "$DATA_DIR/applications/lustyx-docs.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=${MSG_DOCS_NAME}
Comment=Lustyx Official Documentation
Exec=xdg-open ${MSG_DOCS_URL}
Icon=lustyx
Terminal=false
Categories=Development;Documentation;
EOF

    cat > "$DATA_DIR/applications/lustyx-uninstall.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=${MSG_UNINST_NAME}
Comment=Remove Lustyx
Exec="${ESC_UNINST_SH}"
Icon=lustyx
Terminal=false
Categories=Development;Utility;
EOF
    chmod 644 \
        "$DATA_DIR/applications/lustyx-repl.desktop" \
        "$DATA_DIR/applications/lustyx-docs.desktop" \
        "$DATA_DIR/applications/lustyx-uninstall.desktop"
else
    rm -f \
        "$DATA_DIR/applications/lustyx-repl.desktop" \
        "$DATA_DIR/applications/lustyx-docs.desktop" \
        "$DATA_DIR/applications/lustyx-uninstall.desktop"
fi

# 7. Desktop shortcut (user scope)
DESKTOP_DIR=""
if [ "$SCOPE" = "user" ]; then
    resolve_desktop_dir
    if [ "$OPT_DESKTOP" = "1" ]; then
        mkdir -p "$DESKTOP_DIR"
        cat > "$DESKTOP_DIR/lustyx-repl.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=${MSG_REPL_NAME}
Comment=Lustyx Interactive REPL
Exec=${REPL_EXEC}
Icon=lustyx
Terminal=true
Categories=Development;ConsoleOnly;
EOF
        chmod 755 "$DESKTOP_DIR/lustyx-repl.desktop"
        if command -v gio >/dev/null 2>&1; then
            gio set "$DESKTOP_DIR/lustyx-repl.desktop" metadata::trusted true >/dev/null 2>&1 || true
        fi
    else
        rm -f "$DESKTOP_DIR/lustyx-repl.desktop"
    fi
fi

# Refresh desktop/MIME/icon databases best-effort
if command -v update-mime-database >/dev/null 2>&1 && [ -d "$DATA_DIR/mime" ]; then
    update-mime-database "$DATA_DIR/mime" >/dev/null 2>&1 || true
fi
if command -v update-desktop-database >/dev/null 2>&1 && [ -d "$DATA_DIR/applications" ]; then
    update-desktop-database "$DATA_DIR/applications" >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1 && [ -d "$DATA_DIR/icons/hicolor" ]; then
    gtk-update-icon-cache -f -t "$DATA_DIR/icons/hicolor" >/dev/null 2>&1 || true
fi
if [ "$SCOPE" = "user" ] && [ "$OPT_ASSOC" = "1" ] && command -v xdg-mime >/dev/null 2>&1; then
    xdg-mime default lustyx-run.desktop text/x-lustyx >/dev/null 2>&1 || true
fi

# 8. Shell profile PATH and LUSTYX_LANG (user scope only)
PROFILE_UPDATED=""
LANG_PROFILE_UPDATED=""
MANAGED_LANG="0"
PROFILE_SHELL=""

if [ "$SCOPE" = "user" ]; then
    resolve_shell_profile
    if [ "$OPT_PATH" = "1" ]; then
        PATH_CONFIGURED=0
        case ":${PATH:-}:" in
            *":$BIN_DIR:"*) PATH_CONFIGURED=1 ;;
        esac
        if [ "$PATH_CONFIGURED" -eq 0 ]; then
            SAFE_BIN_DIR="$(escape_dq "$BIN_DIR")"
            if [ "$PROFILE_SHELL" = "fish" ]; then
                EXPORT_LINE="fish_add_path \"$SAFE_BIN_DIR\" $PATH_WIZARD_MARKER"
                PATH_MATCH_TOKEN="\"$SAFE_BIN_DIR\""
            else
                EXPORT_LINE="export PATH=\"$SAFE_BIN_DIR:\$PATH\" $PATH_WIZARD_MARKER"
                PATH_MATCH_TOKEN="\"$SAFE_BIN_DIR:"
            fi
            if [ ! -f "$PROFILE_FILE" ] || { ! grep -Fq -- "$EXPORT_LINE" "$PROFILE_FILE" && ! grep -Fq -- "$PATH_MATCH_TOKEN" "$PROFILE_FILE"; }; then
                append_line_cleanly "$PROFILE_FILE" "$EXPORT_LINE"
                PROFILE_UPDATED="$PROFILE_FILE"
            fi
        fi
    else
        cleanup_profiles "$PATH_WIZARD_MARKER"
    fi

    if [ "$OPT_LANG_PERSIST" = "1" ]; then
        HAS_UNMANAGED_LANG=0
        if [ -f "$PROFILE_FILE" ]; then
            if ! grep -Fq -- "$LANG_WIZARD_MARKER" "$PROFILE_FILE" && \
               ! grep -Fq -- "$LEGACY_LANG_MARKER" "$PROFILE_FILE" && \
               grep -Eq '^[[:space:]]*(export[[:space:]]+LUSTYX_LANG=|LUSTYX_LANG=|set[[:space:]]+-gx[[:space:]]+LUSTYX_LANG[[:space:]])' "$PROFILE_FILE"; then
                HAS_UNMANAGED_LANG=1
            fi
        fi
        if [ "$HAS_UNMANAGED_LANG" -eq 0 ]; then
            remove_marked_lines_from_file "$PROFILE_FILE" "$LANG_WIZARD_MARKER" >/dev/null 2>&1 || true
            remove_marked_lines_from_file "$PROFILE_FILE" "$LEGACY_LANG_MARKER" >/dev/null 2>&1 || true
            if [ "$PROFILE_SHELL" = "fish" ]; then
                LANG_LINE="set -gx LUSTYX_LANG \"$LANG_UI\" $LANG_WIZARD_MARKER"
            else
                LANG_LINE="export LUSTYX_LANG=\"$LANG_UI\" $LANG_WIZARD_MARKER"
            fi
            append_line_cleanly "$PROFILE_FILE" "$LANG_LINE"
            LANG_PROFILE_UPDATED="$PROFILE_FILE"
            MANAGED_LANG="1"
        fi
    else
        cleanup_profiles "$LANG_WIZARD_MARKER"
        if [ "$LEGACY_SCRIPT_CLEANED" -eq 1 ]; then
            cleanup_profiles "$LEGACY_LANG_MARKER"
        fi
        MANAGED_LANG="0"
    fi
elif [ "$LEGACY_SCRIPT_CLEANED" -eq 1 ] && [ -n "$LEGACY_HOME" ]; then
    cleanup_profiles_for_home "$LEGACY_HOME" "$LEGACY_LANG_MARKER"
fi

# 9. Write installation manifest for uninstaller
cat > "$INSTALL_DIR/install-manifest.env" <<EOF
SCOPE=${SCOPE}
VERSION=${TARGET_VERSION}
LANG_UI=${LANG_UI}
INSTALL_DIR=${INSTALL_DIR}
BIN_DIR=${BIN_DIR}
DATA_DIR=${DATA_DIR}
DESKTOP_DIR=${DESKTOP_DIR}
MANAGED_LANG=${MANAGED_LANG}
EOF

# 10. Completion summary
DONE_TEXT="${MSG_DONE_BODY}

${MSG_DONE_BIN}: ${BIN_DIR}/lustyx
${MSG_DONE_UNINST}: ${INSTALL_DIR}/uninstall.sh"

if [ -n "$PROFILE_UPDATED" ] || [ -n "$LANG_PROFILE_UPDATED" ]; then
    DONE_TEXT="${DONE_TEXT}

${MSG_DONE_RELOAD}"
    if [ -n "$PROFILE_UPDATED" ]; then
        if [ "$PROFILE_SHELL" = "fish" ]; then
            DONE_TEXT="${DONE_TEXT}
  fish_add_path \"${BIN_DIR}\""
        else
            DONE_TEXT="${DONE_TEXT}
  export PATH=\"${BIN_DIR}:\$PATH\""
        fi
    fi
    if [ -n "$LANG_PROFILE_UPDATED" ]; then
        if [ "$PROFILE_SHELL" = "fish" ]; then
            DONE_TEXT="${DONE_TEXT}
  set -gx LUSTYX_LANG \"${LANG_UI}\""
        else
            DONE_TEXT="${DONE_TEXT}
  export LUSTYX_LANG=\"${LANG_UI}\""
        fi
    fi
fi

DONE_TEXT="${DONE_TEXT}

${MSG_DONE_TRY}
  lustyx --version
  lustyx hello.lx"

ui_show_complete "$DONE_TEXT"
