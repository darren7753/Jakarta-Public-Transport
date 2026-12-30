#!/bin/bash
# Double-click to start the map. The first time it downloads what it needs (uv, Python, two small libraries); after that it starts at once.
cd "$(dirname "$0")" || exit 1
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.cargo/bin:$PATH"

fail() {
    echo
    echo "$1"
    read -n 1 -s -r -p "Press any key to close."
    echo
    exit 1
}

if ! command -v uv >/dev/null; then
    echo "First start: downloading what the map needs. This takes a minute..."
    curl -LsSf https://astral.sh/uv/install.sh | env UV_NO_MODIFY_PATH=1 sh
    command -v uv >/dev/null || fail "The download failed. Check your internet connection and try again."
fi

uv run --frozen live_server.py --open || fail "The map stopped. The message above says why."
