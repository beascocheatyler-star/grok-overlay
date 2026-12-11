#!/usr/bin/env node
// Grok page agent (read-only, user-triggered).
//
//   node summarize.mjs <url> [--ask "question"] [--login] [--headless]
//
// Opens <url> in a Chromium window with a persistent profile (~/.grok-overlay/browser-profile),
// so you can sign in once (e.g. Canvas via TXST SSO) with --login and stay signed in.
// It reads the page's visible text and asks Grok about it. It never clicks, types into,
// or submits anything on the page.
//
// xAI key: $XAI_API_KEY, or the macOS Keychain item the app uses
// (service "grok-overlay", account "xai_api_key").

import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import readline from "node:readline/promises";

const args = process.argv.slice(2);
const url = args.find((a) => /^https?:\/\//.test(a));
const flag = (n) => args.includes(n);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
if (!url) {
  console.error('usage: node summarize.mjs <https://url> [--ask "question"] [--login] [--headless] [--model grok-4.7]');
  process.exit(1);
}

function apiKey() {
  if (process.env.XAI_API_KEY) return process.env.XAI_API_KEY.trim();
  if (process.platform === "darwin") {
    try {
      return execFileSync("security", ["find-generic-password", "-s", "grok-overlay", "-a", "xai_api_key", "-w"], { encoding: "utf8" }).trim();
    } catch {}
  }
  console.error("No xAI API key. Set XAI_API_KEY or run install.sh to store one in the Keychain.");
  process.exit(1);
}

const key = apiKey();
const model = opt("--model") || process.env.GROK_MODEL || "grok-4.7";
const question = opt("--ask") || "Summarize this page. List key points, any deadlines or requirements, and anything I should do next.";
const profile = join(homedir(), ".grok-overlay", "browser-profile");

const ctx = await chromium.launchPersistentContext(profile, { headless: flag("--headless") && !flag("--login") });
try {
  const page = ctx.pages()[0] || (await ctx.newPage());
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  if (flag("--login")) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    await rl.question("Sign in in the browser window if needed, open the page you want, then press Enter here… ");
    rl.close();
  } else {
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  }
  const title = await page.title();
  const text = (await page.evaluate(() => document.body.innerText)).slice(0, 60000);
  console.error("Read " + text.length + " chars from: " + title + " (" + page.url() + ")\n");

  const res = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: "You summarize web pages for Tyler, a Texas State ECE student. Be concise, use Markdown, and only use what's on the page. For graded coursework, explain and guide; don't produce submit-ready answers." },
        { role: "user", content: question + '\n\nPage "' + title + '" (' + page.url() + '):\n"""\n' + text + '\n"""' },
      ],
    }),
  });
  if (!res.ok) throw new Error("xAI API " + res.status + ": " + (await res.text()).slice(0, 400));
  const data = await res.json();
  console.log(data.choices?.[0]?.message?.content ?? JSON.stringify(data));
} finally {
  await ctx.close();
}
