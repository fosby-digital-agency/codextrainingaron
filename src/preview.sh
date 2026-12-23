#!/usr/bin/env bash
set -euo pipefail

export PORT="${PORT:-4173}"
if [[ ! -v PREVIEW_ORIGIN ]]; then
  PREVIEW_ORIGIN="$("$HOME/.local/bin/coder-preview-url" "$PORT")"
fi
export PREVIEW_ORIGIN

exec node src/server.js
