# Grok page agent (optional)

A small read-only helper for sites that have no API. It opens a page in a Chromium window
with a **persistent profile** (so you sign in once), reads the visible text, and asks Grok
to summarize it or answer a question. It never clicks, fills in, or submits anything.

```bash
cd ~/grok-overlay/agent
npm install
npx playwright install chromium

# first time: sign in (e.g. TXST SSO for Canvas), then press Enter in the terminal
node summarize.mjs https://canvas.txstate.edu --login

# afterwards
node summarize.mjs "https://canvas.txstate.edu/courses/123/assignments/456" --ask "What are the requirements and deadline?"
```

The xAI key comes from `$XAI_API_KEY` or the same Keychain item the desktop app uses
(`security find-generic-password -s grok-overlay -a xai_api_key -w`).
The browser profile lives at `~/.grok-overlay/browser-profile`; delete that folder to sign out everywhere.

Prefer the desktop app's Canvas panel for Canvas (official REST API, read-only); use this for pages without an API.
