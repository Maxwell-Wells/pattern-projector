#!/usr/bin/env bash
# One-time setup for Pattern Projector on Linux: installs, builds and puts a
# "Pattern Projector" icon on the desktop and in the applications menu.
# Run it from a terminal:  bash local/setup-linux.sh
cd "$(dirname "$0")/.." || exit 1

NODE="$(command -v node || true)"
if [ -z "$NODE" ]; then
  for candidate in /usr/local/bin/node /usr/bin/node "$HOME"/.nvm/versions/node/*/bin/node; do
    if [ -x "$candidate" ]; then NODE="$candidate"; fi
  done
fi

if [ -z "$NODE" ]; then
  echo
  echo "Node.js is not installed."
  echo
  echo "Install the LTS version of Node.js 22 from https://nodejs.org/en/download"
  echo "(or with your distribution's package manager), then run this setup again."
  echo
  xdg-open "https://nodejs.org/en/download" >/dev/null 2>&1 || true
  exit 1
fi

"$NODE" local/setup.js "$@"
