#!/usr/bin/env bash
set -eu
dir=$(mktemp -d "$RUNNER_TEMP/validation-report.XXXXXXXX")
cmd=(bun run --silent "$COMMAND")
code=0
case "$COMMAND" in
  test:all|test:full|test:outputs)
    if [[ $COMMAND == test:outputs ]]; then
      cmd+=(--build "${BUILD:?Supply the prepared candidate directory}")
    fi
    "${cmd[@]}" --format both > "$dir/result.json" 2> "$dir/check.log" || code=$?
    if [[ $code == 0 ]]; then
      # An empty or unrelated successful process is not a completed run.
      bun --no-install --no-env-file ./ci/report.ts check "$dir/result.json" "${COMMAND#test:}" \
        2>> "$dir/check.log" || code=2
    fi ;;
  *) echo "Unknown check command" >&2; exit 2 ;;
esac
echo "$code" > "$dir/status"
if [[ -n ${GITHUB_OUTPUT:-} ]]; then
  echo "report=${dir##*/}" >> "$GITHUB_OUTPUT"
fi
# Data and test diagnostics may themselves contain workflow commands.
marker=$(bun --no-install --no-env-file -e 'console.log(crypto.randomUUID())')
echo "::stop-commands::$marker"
cat "$dir/check.log"
printf '\n::%s::\n' "$marker"
echo "bun run $COMMAND exited $code"
exit "$code"
