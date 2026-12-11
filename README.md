# Grok Overlay

**Press ⌘G anywhere on your Mac and Grok appears.** A small, fast Rust/Tauri app that puts Grok one keystroke away: as a floating always-on-top chat window (xAI API), or by opening **grok.com** with your SuperGrok account. It also has a read-only Canvas LMS study panel, a Chrome side-panel extension, and an optional page-reading agent.

Built for macOS first (Apple Silicon and Intel). Made by Tyler Beascochea, EE/CE @ Texas State.

~~~bash
curl -fsSL https://raw.githubusercontent.com/beascocheatyler-star/grok-overlay/main/install.sh | bash
~~~

---

## What you get

| Piece | What it does | Where |
|---|---|---|
| **Desktop overlay** (Rust + Tauri v2) | ⌘G toggles a frameless, always-on-top, resizable Grok window that remembers its position and lives in the menu bar | `app/` |
| **Three hotkey modes** | **overlay**: chat via the xAI API · **browser**: open grok.com in your browser (your SuperGrok login, every grok.com feature) · **webview**: grok.com in a floating app window | Settings tab |
| **Canvas study panel** | Lists your courses and upcoming work, pulls an assignment's description and rubric, and sends it to Grok to **explain, outline an approach, quiz you, or review your own draft**. Read-only. | Canvas tab |
| **Chrome side panel** (MV3) | Grok in Chrome's side panel with "Ask about selection" and "Ask about this page" buttons. Nothing from the page is sent until you click. | `extension/` |
| **Page agent** (optional, Playwright) | Opens a page with a persistent browser profile, reads the text and asks Grok to summarize it. Read-only. | `agent/` |
| **One-line installer** | Installs Xcode CLT, Homebrew, Rust and Node if they're missing, builds the app, copies it to /Applications, saves your keys in Keychain, and launches it | `install.sh` |

## SuperGrok vs. the xAI API (read this)

These are **two separate products with separate billing**:

- **SuperGrok** (the ~$30/mo plan) is your subscription for **grok.com and the Grok apps**. To use it here, set **Mode → browser** (or **webview**). ⌘G then opens grok.com signed in as you, with everything grok.com offers.
- The **xAI API** (used by **overlay** mode, the Chrome extension and the agent) is billed separately in the **xAI Console** with prepaid credits or a monthly invoice ([billing docs](https://docs.x.ai/docs/key-information/billing), [billing FAQ](https://docs.x.ai/console/faq/billing)). Create a key at [console.x.ai](https://console.x.ai). A SuperGrok subscription doesn't come with API credits.

Without an API key, use browser mode. It needs no key at all.

## Install

### One line (recommended)

~~~bash
curl -fsSL https://raw.githubusercontent.com/beascocheatyler-star/grok-overlay/main/install.sh | bash
~~~

What it does, step by step (it's safe to re-run, and re-running it is also how you update):

1. Checks you're on macOS.
2. Installs **Xcode Command Line Tools** if they're missing (a macOS dialog pops up; click Install).
3. Installs **Homebrew** if it's missing (it asks for your Mac password).
4. Installs **Rust** via rustup if it's missing.
5. Installs **Node.js** via Homebrew if it's missing (needed for the Tauri CLI).
6. Clones this repo to `~/grok-overlay`, or pulls the latest version.
7. Builds the release app (`npx tauri build --bundles app`). The first build takes about 3–8 minutes.
8. Copies **Grok Overlay.app** to `/Applications`.
9. Asks for your **xAI API key** and, optionally, your **Canvas URL + token**, and saves them in the macOS **Keychain**.
10. Launches the app.

### Manual

~~~bash
xcode-select --install                      # if needed
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
brew install node
git clone https://github.com/beascocheatyler-star/grok-overlay.git ~/grok-overlay
cd ~/grok-overlay/app
npm install
npx tauri dev                               # run in dev mode, or:
npx tauri build --bundles app               # -> src-tauri/target/release/bundle/macos/Grok Overlay.app
cp -R "src-tauri/target/release/bundle/macos/Grok Overlay.app" /Applications/
~~~

To store keys yourself (or use the Settings tab in the app):

~~~bash
security add-generic-password -U -s grok-overlay -a xai_api_key  -w 'xai-...'
security add-generic-password -U -s grok-overlay -a canvas_token -w '...'
~~~

**Linux** builds also work (install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/), then run the manual steps), but macOS is the focus.

### Prebuilt app from CI

Every push builds the macOS app on GitHub Actions (see the **Actions** tab). Download the `Grok-Overlay-macOS` artifact, unzip it, move the app to /Applications, and run:

~~~bash
xattr -dr com.apple.quarantine "/Applications/Grok Overlay.app"
~~~

The app is unsigned, so Gatekeeper blocks downloaded copies until you clear the quarantine flag. Copies you build yourself aren't quarantined.

## Usage

| Action | How |
|---|---|
| Show / hide Grok | **⌘G** (fallback **⌃⌥G** if another app owns ⌘G) |
| Hide | **Esc**, the ✕ button, or ⌘G again |
| Send / newline | **Enter** / **Shift+Enter** |
| Open grok.com | ↗ button in the header, or the menu-bar icon → *Open grok.com* |
| Ask about something you copied | **📋 Use clipboard** puts it in the message box; nothing is sent until you press Send |
| Canvas | Canvas tab → *Load courses* → *Upcoming* → click an item → Explain / Outline / Quiz me / Review my draft |
| Settings | Settings tab, or the menu-bar icon → *Settings…* |
| Quit | Menu-bar icon → *Quit Grok Overlay* (closing the window only hides it) |

**Chrome extension:** open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose `~/grok-overlay/extension`. Open it with the toolbar icon or **⌃⇧G** on Mac (Alt+Shift+G on other systems). Change the shortcut at `chrome://extensions/shortcuts`. Add your API key under ⚙︎. ⌘G isn't used here because Chrome reserves ⌘G and ⌘⇧G for Find Next/Previous, and the desktop app already owns ⌘G system-wide.

**Page agent:** see [agent/README.md](agent/README.md).

## Configuration

Settings are saved to `~/Library/Application Support/com.beascocheatyler.grokoverlay/config.json`. Secrets never go in this file.

| Key | Default | Notes |
|---|---|---|
| `hotkey` | `CommandOrControl+G` | Any [Tauri accelerator](https://v2.tauri.app/plugin/global-shortcut/), e.g. `Command+Shift+Space`, `Alt+G` |
| `fallback_hotkey` | `Control+Alt+G` | Used if the main hotkey can't be registered |
| `mode` | `overlay` | `overlay` · `browser` · `webview` |
| `model` | `grok-4.7` | Any id from [docs.x.ai/docs/models](https://docs.x.ai/docs/models), e.g. `grok-4.20-non-reasoning` for speed |
| `api_base_url` | `https://api.x.ai/v1` | OpenAI-compatible endpoint |
| `system_prompt` | tutor-style prompt | See [docs/PROMPTS.md](docs/PROMPTS.md) |
| `browser_app` | `""` | e.g. `Google Chrome`, `Safari`, `Arc`; empty means your default browser |
| `hide_dock_icon` | `true` | Menu-bar-only app (applies after restart) |
| `canvas_base_url` | `https://canvas.txstate.edu` | TXST's Canvas; any Canvas instance works |

## Security & privacy

- **Keys live in the macOS Keychain** (service `grok-overlay`, accounts `xai_api_key` / `canvas_token`) through the [keyring](https://docs.rs/keyring) crate. They're never written to disk in plain text or logged, and they're never sent to the web UI: the UI only learns whether a key is set.
- **Credentials only go where they belong**: the xAI key goes to `api.x.ai` and the Canvas token to your Canvas host. Canvas pagination links are followed only on the same host, so the token can't leak to another domain.
- **Nothing is sent without you.** The overlay sends only what you type or explicitly paste. The extension reads page text only when you click *Ask about selection/page*. The agent reads a page only when you run it.
- **Least privilege**: the grok.com window loads a remote site and gets **no** Tauri capabilities ([capabilities docs](https://v2.tauri.app/security/capabilities/)). The overlay UI uses a strict CSP and an HTML-escaping Markdown renderer, so model output can't inject scripts.
- **Read-only Canvas**: only GET requests are implemented.
- The Chrome extension keeps its key in `chrome.storage.local` (in your browser profile, not synced) and talks only to `api.x.ai`.

## Academic integrity

This tool is a **study partner, not a ghostwriter**, and that's deliberate.

Texas State's Honor Code ([UPPS 07.10.01](https://policies.txst.edu/university-policies/07-10-01.html), [Honor Code Council](https://www.txst.edu/honorcodecouncil.html), [Academic Integrity](https://www.txst.edu/honorcodecouncil/academic-integrity.html)) expects that *"all academic work will be done by the individual to whom it's assigned, without unauthorized aid of any kind."* Having an AI complete and submit graded work counts as academic misconduct, and the penalties run from failing the assignment up to suspension.

So, by design:

- ❌ No submitting assignments, quizzes, or discussion posts. There's no code for it, and the Canvas client is GET-only.
- ❌ No auto-completing graded work or "do my homework" automation.
- ✅ Explain the assignment, outline an approach, quiz you on the concepts, and give feedback on **your own** draft.
- ✅ Grok is prompted to tutor on graded coursework ([docs/PROMPTS.md](docs/PROMPTS.md)).

Each course's syllabus sets its own AI policy. When in doubt, ask your instructor.

## Troubleshooting

| Problem | Fix |
|---|---|
| ⌘G does nothing | Another app may already own ⌘G. The app falls back to ⌃⌥G automatically; set a different hotkey in Settings. Check the Settings status line for the active hotkey. |
| macOS asks for Accessibility / Input Monitoring | Allow **Grok Overlay** in System Settings → Privacy & Security, then quit and reopen. (Tauri's global shortcut uses the Carbon hotkey API, which usually needs no permission.) |
| "Grok Overlay can't be opened" / "damaged" | `xattr -dr com.apple.quarantine "/Applications/Grok Overlay.app"` (unsigned app) |
| Keychain asks "Grok Overlay wants to use…" | Click **Always Allow**. This can happen again after a rebuild, because the app's ad-hoc signature changes. |
| `xAI API error 401/403` | Wrong or expired key, or no API credits. Check [console.x.ai](https://console.x.ai). SuperGrok doesn't include API credits. |
| `xAI API error 404` | The model id changed. Pick one from [docs.x.ai/docs/models](https://docs.x.ai/docs/models). |
| Canvas `401` | Token expired or wrong URL. Make a new token under Canvas → Account → Settings → *New Access Token* ([how-to](https://community.canvaslms.com/t5/Canvas-Basics-Guide/How-do-I-manage-API-access-tokens-in-my-user-account/ta-p/615312)). Some schools restrict student tokens; if so, use the extension or agent on the Canvas page instead. |
| Signing in to grok.com in **webview** mode fails | Some sign-in providers block embedded browsers. Use **browser** mode. |
| Build fails | Run `xcode-select --install` and `rustup update`, then re-run the installer. Logs are in the terminal. |

## Project layout

~~~
grok-overlay/
├── install.sh / uninstall.sh   one-line installer & uninstaller (macOS)
├── app/                        Tauri v2 desktop app
│   ├── src/                    plain HTML/CSS/JS UI (chat, Canvas, settings, markdown)
│   └── src-tauri/              Rust: hotkey, tray, windows, xAI streaming, Canvas, Keychain
├── extension/                  Chrome MV3 side panel
├── agent/                      optional Playwright page reader
├── docs/ARCHITECTURE.md        design, diagrams, stack, token handling
├── docs/PROMPTS.md             system & study prompts
└── .github/workflows/          macOS CI build
~~~

## Roadmap

- [ ] Signed + notarized DMG releases ([Tauri macOS signing](https://v2.tauri.app/distribute/sign/macos/)) so Gatekeeper is happy
- [ ] Auto-update via `tauri-plugin-updater`
- [ ] Hotkey recorder in Settings (press keys instead of typing them)
- [ ] Screenshot → Grok vision (user-triggered region capture)
- [ ] Local chat history (encrypted), multiple conversations
- [ ] Desktop app ↔ extension bridge (send page context to the overlay over a localhost socket with a pairing token)
- [ ] Canvas: course files/modules browser, calendar export (read-only)
- [ ] Voice input

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#roadmap) for details.

## License

MIT. See [LICENSE](LICENSE). Not affiliated with xAI, X Corp., Instructure, or Texas State University.
