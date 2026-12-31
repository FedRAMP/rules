#!/usr/bin/env bash
set -eu

# Preserve the validator's report and replay options. Bun would otherwise
# interpret values like "json" and build directories as test file filters.
for arg in "$@"; do
  case "${arg%%=*}" in
    --format|--project|--build|--keep-build|--seed) exec bun run --silent test:all "$@" ;;
  esac
done
exec bun test "$@"
