#!/usr/bin/env bash
# Bun excludes its own lock from npm tarballs. Ship it alongside for the
# independent development install (compilers and the explicit test entry point).
set -eu
dest=${1:?Supply a new directory for the validation package}
mkdir "$dest"
dest=$(cd "$dest" && pwd)
cd "$(dirname "$0")/../validation"
bun pm pack --ignore-scripts --filename "$dest/validator.tgz"
cp bun.lock "$dest/"
