#!/usr/bin/env bash
# Keep both independent locks. The validator is also shipped without this host.
set -eu
cd "$(dirname "$0")/.."
if [[ $# -gt 1 || ( $# == 1 && "$1" != --offline ) ]]; then
  echo "Usage: bun run setup:validation [--offline]" >&2
  exit 2
fi
bun install --frozen-lockfile --ignore-scripts "$@"
(cd validation && bun install --frozen-lockfile --ignore-scripts "$@")
