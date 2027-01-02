#!/bin/sh
# Wrapper script for launching .lx scripts from Linux desktop file managers.
# Keeps the terminal window open after execution so output/errors remain readable.

set -eu

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"

if [ -t 1 ] && [ $# -ge 1 ]; then
    SCRIPT_NAME="$(basename -- "$1")"
    printf '\033]0;Lustyx - %s\007' "$SCRIPT_NAME"
fi

EXIT_CODE=0
"$SCRIPT_DIR/lustyx" "$@" || EXIT_CODE=$?

printf '\n'
if [ "$EXIT_CODE" -ne 0 ]; then
    printf '[Lustyx] Process exited with code %s.\n' "$EXIT_CODE"
else
    printf '[Lustyx] Execution finished.\n'
fi

if [ "${LUSTYX_RUN_NO_PAUSE:-0}" != "1" ] && [ -t 0 ]; then
    printf 'Press Enter to close...'
    IFS= read -r _ || true
fi

exit "$EXIT_CODE"
