#!/usr/bin/env bash
# Grok Overlay installer for macOS.
#
#   curl -fsSL https://raw.githubusercontent.com/beascocheatyler-star/grok-overlay/main/install.sh | bash
#
# Safe to re-run: it installs only what's missing, updates the repo, rebuilds the app,
# and asks before replacing keys already in your Keychain.
set -euo pipefail

REPO_URL="${GROK_OVERLAY_REPO:-https://github.com/beascocheatyler-star/grok-overlay.git}"
INSTALL_DIR="${GROK_OVERLAY_DIR:-$HOME/grok-overlay}"
APP_NAME="Grok Overlay"
APP_DEST="/Applications/$APP_NAME.app"
BUNDLE_ID="com.beascocheatyler.grokoverlay"
KC_SERVICE="grok-overlay"           # must match app/src-tauri/src/secrets.rs
CONFIG_DIR="$HOME/Library/Application Support/$BUNDLE_ID"
DEFAULT_CANVAS="https://canvas.txstate.edu"

if [ -t 1 ]; then B=$'\033[1m'; G=$'\033[32m'; Y=$'\033[33m'; R=$'\033[31m'; C=$'\033[36m'; N=$'\033[0m'; else B=""; G=""; Y=""; R=""; C=""; N=""; fi
step() { printf "\n%s==>%s %s%s%s\n" "$C" "$N" "$B" "$*" "$N"; }
ok()   { printf "  %s✓%s %s\n" "$G" "$N" "$*"; }
warn() { printf "  %s!%s %s\n" "$Y" "$N" "$*"; }
die()  { printf "%sError:%s %s\n" "$R" "$N" "$*" >&2; exit 1; }

# Interactive prompts read from the terminal even when this script is piped from curl.
HAVE_TTY=0
if { : </dev/tty; } 2>/dev/null; then HAVE_TTY=1; fi
ask() { # ask VAR "prompt" [secret]
  local __v=""
  if [ "$HAVE_TTY" != 1 ]; then printf -v "$1" '%s' ""; return 0; fi
  if [ "${3:-}" = secret ]; then IFS= read -rsp "  $2" __v </dev/tty; echo; else IFS= read -rp "  $2" __v </dev/tty; fi
  printf -v "$1" '%s' "$__v"
}
yes_no() { local a; ask a "$1 [y/N] "; [[ "$a" =~ ^[Yy] ]]; }

printf "%sGrok Overlay installer%s  (Cmd+G Grok for your Mac)\n" "$B" "$N"

# ------------------------------------------------------------------ 1. macOS
step "Checking system"
[ "$(uname -s)" = "Darwin" ] || die "This installer is for macOS. On Linux, see the manual build steps in README.md."
ok "macOS $(sw_vers -productVersion) on $(uname -m)"

# ------------------------------------------------------------------ 2. Xcode Command Line Tools
step "Xcode Command Line Tools"
if xcode-select -p >/dev/null 2>&1; then
  ok "installed ($(xcode-select -p))"
else
  warn "Not installed. A macOS dialog will open: click Install and wait for it to finish."
  xcode-select --install >/dev/null 2>&1 || true
  printf "  waiting"
  for _ in $(seq 1 360); do xcode-select -p >/dev/null 2>&1 && break; printf "."; sleep 10; done
  echo
  xcode-select -p >/dev/null 2>&1 || die "Command Line Tools still missing. Install them, then re-run this command."
  ok "installed"
fi

# ------------------------------------------------------------------ 3. Homebrew
step "Homebrew"
for b in /opt/homebrew/bin/brew /usr/local/bin/brew; do
  if ! command -v brew >/dev/null 2>&1 && [ -x "$b" ]; then eval "$("$b" shellenv)"; fi
done
if command -v brew >/dev/null 2>&1; then
  ok "$(brew --version | head -1)"
else
  warn "Installing Homebrew (it will ask for your Mac password)…"
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)" </dev/tty
  for b in /opt/homebrew/bin/brew /usr/local/bin/brew; do if [ -x "$b" ]; then eval "$("$b" shellenv)"; fi; done
  command -v brew >/dev/null 2>&1 || die "Homebrew install failed."
  ok "Homebrew installed"
fi

# ------------------------------------------------------------------ 4. Rust
step "Rust toolchain"
if [ -f "$HOME/.cargo/env" ]; then . "$HOME/.cargo/env"; fi
if command -v cargo >/dev/null 2>&1; then
  ok "$(cargo --version)"
  if command -v rustup >/dev/null 2>&1; then rustup update stable >/dev/null 2>&1 || true; fi
else
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
  . "$HOME/.cargo/env"
  ok "$(cargo --version)"
fi

# ------------------------------------------------------------------ 5. Node.js (for the Tauri CLI)
step "Node.js"
NODE_MAJOR=0
if command -v node >/dev/null 2>&1; then NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"; fi
if [ "$NODE_MAJOR" -ge 18 ]; then
  ok "node $(node --version)"
else
  brew install node
  ok "node $(node --version)"
fi

# ------------------------------------------------------------------ 6. Get / update the code
step "Getting the code ($INSTALL_DIR)"
if [ -d "$INSTALL_DIR/.git" ]; then
  git -C "$INSTALL_DIR" pull --ff-only || warn "Could not fast-forward (local changes?); building what's there."
  ok "updated"
else
  if [ -e "$INSTALL_DIR" ]; then die "$INSTALL_DIR exists but isn't a git checkout. Move it away or set GROK_OVERLAY_DIR."; fi
  git clone --depth 1 "$REPO_URL" "$INSTALL_DIR"
  ok "cloned"
fi

# ------------------------------------------------------------------ 7. Build
step "Building $APP_NAME (first build takes a few minutes)"
cd "$INSTALL_DIR/app"
npm install --no-fund --no-audit --loglevel=error
npx tauri build --bundles app
BUILT="$INSTALL_DIR/app/src-tauri/target/release/bundle/macos/$APP_NAME.app"
[ -d "$BUILT" ] || die "Build finished but $BUILT is missing."
ok "built"

# ------------------------------------------------------------------ 8. Install into /Applications
step "Installing to /Applications"
osascript -e "tell application \"$APP_NAME\" to quit" >/dev/null 2>&1 || true
pkill -f "$APP_NAME.app/Contents/MacOS" >/dev/null 2>&1 || true
sleep 1
SUDO=""
if [ ! -w /Applications ]; then SUDO="sudo"; fi
$SUDO rm -rf "$APP_DEST"
$SUDO cp -R "$BUILT" "$APP_DEST"
# Built locally so it isn't quarantined, but clear the flag anyway (unsigned app).
$SUDO xattr -dr com.apple.quarantine "$APP_DEST" 2>/dev/null || true
ok "$APP_DEST"

# ------------------------------------------------------------------ 9. Keys -> Keychain
step "API keys (stored in your macOS Keychain, never in files)"
kc_has() { security find-generic-password -s "$KC_SERVICE" -a "$1" >/dev/null 2>&1; }
kc_set() { # kc_set account value
  security delete-generic-password -s "$KC_SERVICE" -a "$1" >/dev/null 2>&1 || true
  # -T lets the app read the item without a password prompt.
  security add-generic-password -s "$KC_SERVICE" -a "$1" -l "Grok Overlay ($1)" -w "$2" -T "$APP_DEST" -T /usr/bin/security >/dev/null
}

if [ "$HAVE_TTY" != 1 ]; then
  warn "No terminal for prompts; add keys later in the app's Settings tab."
else
  if kc_has xai_api_key && ! yes_no "An xAI API key is already saved. Replace it?"; then
    ok "keeping saved xAI API key"
  else
    echo "  Create a key at https://console.x.ai (API billing is separate from SuperGrok)."
    ask XAI_KEY "xAI API key (Enter to skip; browser mode works without one): " secret
    if [ -n "$XAI_KEY" ]; then kc_set xai_api_key "$XAI_KEY"; ok "xAI API key saved"; else warn "skipped (overlay chat needs it; browser mode doesn't)"; fi
    unset XAI_KEY
  fi

  if yes_no "Set up Canvas (read-only study panel) now?"; then
    ask CANVAS_URL "Canvas URL [$DEFAULT_CANVAS]: "
    CANVAS_URL="${CANVAS_URL:-$DEFAULT_CANVAS}"
    echo "  Make a token in Canvas: Account > Settings > + New Access Token."
    ask CANVAS_TOKEN "Canvas access token: " secret
    if [ -n "$CANVAS_TOKEN" ]; then kc_set canvas_token "$CANVAS_TOKEN"; ok "Canvas token saved"; fi
    unset CANVAS_TOKEN
    mkdir -p "$CONFIG_DIR"
    CANVAS_URL="$CANVAS_URL" CFG="$CONFIG_DIR/config.json" node -e '
      const fs=require("fs"); const p=process.env.CFG; let c={};
      try { c=JSON.parse(fs.readFileSync(p,"utf8")); } catch {}
      c.canvas_base_url=process.env.CANVAS_URL.replace(/\/+$/,"");
      fs.writeFileSync(p, JSON.stringify(c,null,2));'
    ok "Canvas URL set to $CANVAS_URL"
  fi
fi

# ------------------------------------------------------------------ 10. Launch
step "Launching"
open "$APP_DEST"
ok "$APP_NAME is running (look for its icon in the menu bar)"

cat <<EOF

${G}${B}All set.${N}

  ${B}⌘G${N}  show or hide Grok anywhere  (Settings > Mode: overlay chat / grok.com in browser / grok.com window)
  ${B}Esc${N} hide the overlay           menu-bar icon: Show · Open grok.com · Canvas · Settings · Quit

  ${B}If ⌘G does nothing${N}
    • Another app may own ⌘G (many apps use it for "Find Next"). Pick another hotkey in Settings;
      the fallback ⌃⌥G is registered automatically if ⌘G is taken.
    • If macOS asks for Accessibility / Input Monitoring access, allow it in
      System Settings > Privacy & Security, then quit and reopen the app.
    • "App can't be opened": run  xattr -dr com.apple.quarantine "$APP_DEST"

  ${B}Chrome side panel${N} (optional)
    1. Open chrome://extensions and turn on Developer mode
    2. Load unpacked → $INSTALL_DIR/extension
    3. Press ⌃⇧G (or the toolbar icon); change keys at chrome://extensions/shortcuts

  ${B}Update${N}: re-run the install command.   ${B}Uninstall${N}: bash $INSTALL_DIR/uninstall.sh
EOF
