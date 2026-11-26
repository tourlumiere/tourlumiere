#!/bin/bash
# Double-click to open La machine de Moles.
# First launch sets up a private Python environment in this folder (several minutes).
cd "$(dirname "$0")"

if ! command -v python3 >/dev/null 2>&1; then
  osascript -e 'display dialog "Python 3 is not installed. Download it from python.org, install it, then double-click Machine de Moles again." buttons {"OK"} with title "La machine de Moles"'
  open "https://www.python.org/downloads/macos/"
  exit 1
fi

if [ ! -d ".venv" ]; then
  echo "First launch: installing the machine's libraries (this takes a few minutes)…"
  python3 -m venv .venv || exit 1
  ./.venv/bin/pip install --upgrade pip -q
  ./.venv/bin/pip install numpy scipy pillow scikit-learn torch open_clip_torch -q || {
    echo "CLIP libraries failed to install; installing the core only (use without the semantic channel)."
    ./.venv/bin/pip install numpy scipy pillow scikit-learn -q
  }
fi

./.venv/bin/python moles_gui.py
