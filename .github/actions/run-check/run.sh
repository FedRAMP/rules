#!/usr/bin/env bash
set -eu
dir="$RUNNER_TEMP/validation-report"
mkdir "$dir"
cmd=(bun run --silent "$COMMAND")
code=0
case "$COMMAND" in
  check) "${cmd[@]}" > "$dir/check.log" 2>&1 || code=$? ;;
  test:all|test:outputs)
    if [[ $COMMAND == test:outputs ]]; then
      cmd+=(--build "${BUILD:?Supply the prepared candidate directory}")
    fi
    "${cmd[@]}" --format both > "$dir/result.json" 2> "$dir/check.log" || code=$?
    if [[ $code == 0 ]]; then
      # An empty or unrelated successful process is not a completed run.
      python3 -I -B "$(dirname "$0")/check-report.py" "$dir/result.json" "${COMMAND#test:}" \
        2>> "$dir/check.log" || code=2
    fi ;;
  *) echo "Unknown check command" >&2; exit 2 ;;
esac
echo "$code" > "$dir/status"
# Data and test diagnostics may themselves contain workflow commands.
marker=$(python3 -I -c 'import secrets; print(secrets.token_hex(24))')
echo "::stop-commands::$marker"
cat "$dir/check.log"
printf '\n::%s::\n' "$marker"
echo "bun run $COMMAND exited $code"
exit "$code"
