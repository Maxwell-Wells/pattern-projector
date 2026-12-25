#!/bin/bash
# One-time setup for Pattern Projector on a Mac: installs, builds and puts a
# "Pattern Projector" app on the desktop.
# Double-click it, or in Terminal type "bash " and drag this file in.
cd "$(dirname "$0")/.." || exit 1

finish() {
  echo
  read -r -p "Press Enter to close this window. " _
  exit "$1"
}

NODE="$(command -v node || true)"
if [ -z "$NODE" ]; then
  # A Finder double-click may not have the usual PATH.
  for candidate in /usr/local/bin/node /opt/homebrew/bin/node "$HOME"/.nvm/versions/node/*/bin/node; do
    if [ -x "$candidate" ]; then NODE="$candidate"; fi
  done
fi

if [ -z "$NODE" ]; then
  echo
  echo "Node.js is not installed."
  echo
  echo "Opening https://nodejs.org/en/download in your browser."
  echo "Download the macOS Installer (.pkg) for Node.js 22 LTS, install it,"
  echo "then run this setup again."
  open "https://nodejs.org/en/download" >/dev/null 2>&1 || true
  finish 1
fi

if "$NODE" local/setup.js "$@"; then
  finish 0
else
  echo "Setup did not finish. The messages above say why."
  finish 1
fi
