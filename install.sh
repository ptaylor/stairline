#!/usr/bin/env bash
# Install the `stairline` command, its virtual environment, and settings.
# Safe to run again: the link is replaced, and existing settings are left alone.
#
# Written with Claude Code (deepseek-flash, effort: high).

set -euo pipefail

repo=$(cd -P "$(dirname "${BASH_SOURCE[0]}")" && pwd)
bin_dir=${STAIRLINE_BIN:-$HOME/bin}
config_dir=${STAIRLINE_CONFIG_DIR:-${XDG_CONFIG_HOME:-$HOME/.config}/stairline}
state_dir=${STAIRLINE_STATE_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/stairline}

python=$(command -v python3 || true)
if [ -z "$python" ]; then
  echo "install: Python 3 was not found." >&2
  exit 1
fi

if [ ! -x "$repo/.venv/bin/python" ]; then
  echo "install: creating $repo/.venv"
  "$python" -m venv "$repo/.venv"
fi
echo "install: installing dependencies"
"$repo/.venv/bin/python" -m pip install --quiet --upgrade pip
"$repo/.venv/bin/python" -m pip install --quiet -r "$repo/requirements-dev.txt"

mkdir -p "$bin_dir"
ln -sfn "$repo/stairline" "$bin_dir/stairline"

mkdir -p "$config_dir" "$state_dir"
if [ -f "$config_dir/settings.json" ]; then
  echo "settings: $config_dir/settings.json (left as it is)"
else
  cp "$repo/settings.example.json" "$config_dir/settings.json"
  echo "settings: $config_dir/settings.json (created; add model slugs there or in Settings)"
fi

echo "command:  $bin_dir/stairline -> $repo/stairline"
echo "settings: $config_dir/settings.json"
echo "state:    $state_dir"
echo
echo "Set the OpenRouter key in your shell (or in $repo/.env):"
echo "  export STAIRLINE_OPENROUTER_API_KEY=..."
echo "  (OPENROUTER_API_KEY is also accepted)"
echo "Then run:  stairline"

case ":$PATH:" in
  *":$bin_dir:"*) ;;
  *)
    echo >&2
    echo "warning: $bin_dir is not on PATH, so \`stairline\` will not be found." >&2
    echo "Add this to ~/.zshrc:  export PATH=\"$bin_dir:\$PATH\"" >&2
    ;;
esac
