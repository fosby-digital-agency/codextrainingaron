#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 || ! -t 0 ]]; then
  echo 'Run npm run preview-account -- EMAIL in an interactive terminal.' >&2
  exit 1
fi

IFS= read -rsp 'Password (at least 15 characters): ' preview_password
printf '\n'
IFS= read -rsp 'Confirm password: ' preview_confirmation
printf '\n'
if [[ "$preview_password" != "$preview_confirmation" ]]; then
  echo 'Passwords do not match.' >&2
  exit 1
fi

printf '%s' "$preview_password" | node src/preview-account.js "$1"
