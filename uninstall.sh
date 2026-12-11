#!/usr/bin/env bash
# Removes Grok Overlay. Asks before deleting keys, settings and the source folder.
set -euo pipefail
APP_NAME="Grok Overlay"
APP_DEST="/Applications/$APP_NAME.app"
BUNDLE_ID="com.beascocheatyler.grokoverlay"
KC_SERVICE="grok-overlay"
INSTALL_DIR="${GROK_OVERLAY_DIR:-$HOME/grok-overlay}"

[ "$(uname -s)" = "Darwin" ] || { echo "macOS only"; exit 1; }
yes_no() { local a=""; if { : </dev/tty; } 2>/dev/null; then IFS= read -rp "$1 [y/N] " a </dev/tty; fi; [[ "$a" =~ ^[Yy] ]]; }

osascript -e "tell application \"$APP_NAME\" to quit" >/dev/null 2>&1 || true
pkill -f "$APP_NAME.app/Contents/MacOS" >/dev/null 2>&1 || true
if [ -d "$APP_DEST" ]; then
  SUDO=""
  if [ ! -w /Applications ]; then SUDO="sudo"; fi
  $SUDO rm -rf "$APP_DEST"; echo "✓ removed $APP_DEST"
fi

if yes_no "Delete saved keys from Keychain (xAI API key, Canvas token)?"; then
  for a in xai_api_key canvas_token; do security delete-generic-password -s "$KC_SERVICE" -a "$a" >/dev/null 2>&1 || true; done
  echo "✓ keys deleted"
fi
if yes_no "Delete settings and window position?"; then
  rm -rf "$HOME/Library/Application Support/$BUNDLE_ID" "$HOME/Library/Caches/$BUNDLE_ID" "$HOME/Library/WebKit/$BUNDLE_ID"
  echo "✓ settings deleted"
fi
if [ -d "$HOME/.grok-overlay" ] && yes_no "Delete the page agent's browser profile (~/.grok-overlay)?"; then
  rm -rf "$HOME/.grok-overlay"; echo "✓ browser profile deleted"
fi
if [ -d "$INSTALL_DIR/.git" ] && yes_no "Delete the source folder $INSTALL_DIR?"; then
  rm -rf "$INSTALL_DIR"; echo "✓ source deleted"
fi
echo "Done. If you loaded the Chrome extension, remove it at chrome://extensions."
