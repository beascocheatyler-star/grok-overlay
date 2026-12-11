// Grok side panel. Page content is read only when you click a button
// (or use the right-click "Ask Grok" menu), and is sent only to api.x.ai.
const $ = (s) => document.querySelector(s);
const API = "https://api.x.ai/v1/chat/completions";
const SYSTEM = "You are Grok in a Chrome side panel for Tyler, an Electrical & Computer Engineering student at Texas State University. Be concise and use Markdown. When page content is provided, ground your answer in it and say when something isn't on the page. For graded coursework, tutor rather than produce submit-ready answers.";
let history = [];
let busy = false;

async function settings() {
  const { xaiKey = "", model = "grok-4.7" } = await chrome.storage.local.get(["xaiKey", "model"]);
  return { xaiKey, model };
}

$("#toggle-settings").onclick = async () => {
  $("#settings").classList.toggle("hidden");
  const s = await settings();
  $("#model").value = s.model;
  $("#set-status").textContent = s.xaiKey ? "key saved" : "no key yet";
};
$("#save").onclick = async () => {
  const k = $("#key").value.trim();
  const patch = { model: $("#model").value.trim() || "grok-4.7" };
  if (k) patch.xaiKey = k;
  await chrome.storage.local.set(patch);
  $("#key").value = ""; $("#set-status").textContent = "saved";
};
$("#clear").onclick = async () => { await chrome.storage.local.remove("xaiKey"); $("#set-status").textContent = "key removed"; };
$("#open-web").onclick = () => chrome.tabs.create({ url: "https://grok.com" });
$("#new").onclick = () => { history = []; $("#messages").innerHTML = ""; };

function add(role, text) {
  const el = document.createElement("div");
  el.className = "msg " + role;
  if (role === "assistant") el.innerHTML = window.renderMarkdown(text); else el.textContent = text;
  $("#messages").querySelector(".center")?.remove();
  $("#messages").appendChild(el);
  $("#messages").scrollTop = $("#messages").scrollHeight;
  return el;
}

async function ask(userText, display) {
  if (busy || !userText.trim()) return;
  const { xaiKey, model } = await settings();
  if (!xaiKey) { $("#settings").classList.remove("hidden"); add("assistant", "Add your xAI API key in ⚙︎ first (create one at https://console.x.ai)."); return; }
  busy = true; $("#send").disabled = true;
  add("user", display || userText);
  history.push({ role: "user", content: userText });
  const el = add("assistant", "…");
  let acc = "";
  try {
    const res = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + xaiKey },
      body: JSON.stringify({ model, stream: true, messages: [{ role: "system", content: SYSTEM }, ...history] }),
    });
    if (!res.ok) throw new Error("xAI API " + res.status + ": " + (await res.text()).slice(0, 400));
    const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = "";
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim(); if (data === "[DONE]") continue;
        try { const t = JSON.parse(data).choices?.[0]?.delta?.content; if (t) { acc += t; el.innerHTML = window.renderMarkdown(acc); } } catch {}
      }
      $("#messages").scrollTop = $("#messages").scrollHeight;
    }
    history.push({ role: "assistant", content: acc });
  } catch (e) { el.className = "msg error"; el.textContent = String(e.message || e); history.pop(); }
  finally { busy = false; $("#send").disabled = false; }
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

// Read the selection or page text from the active tab. Called only from a button click.
async function readTab(what) {
  const tab = await activeTab();
  if (!tab || !/^https?:/.test(tab.url || "")) throw new Error("Open a normal web page first.");
  const origin = new URL(tab.url).origin + "/*";
  // activeTab covers the tab you opened the panel on; for others, ask once per site.
  const has = await chrome.permissions.contains({ origins: [origin] });
  if (!has) await chrome.permissions.request({ origins: [origin] }).catch(() => false);
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: (w) => (w === "selection" ? String(getSelection()) : document.body.innerText),
    args: [what],
  });
  return { text: (result || "").slice(0, 60000), tab };
}

function q() { return $("#input").value.trim(); }

$("#ask-sel").onclick = async () => {
  try {
    const { text, tab } = await readTab("selection");
    if (!text.trim()) return add("assistant", "Select some text on the page first.");
    const question = q() || "Explain this clearly.";
    $("#input").value = "";
    ask(question + "\n\nSelected text from \"" + tab.title + "\" (" + tab.url + "):\n\"\"\"\n" + text + "\n\"\"\"", question + "  [selection from " + tab.title + "]");
  } catch (e) { add("assistant", String(e.message || e)); }
};
$("#ask-page").onclick = async () => {
  try {
    const { text, tab } = await readTab("page");
    const question = q() || "Summarize this page and list the key points.";
    $("#input").value = "";
    ask(question + "\n\nPage \"" + tab.title + "\" (" + tab.url + "):\n\"\"\"\n" + text + "\n\"\"\"", question + "  [page: " + tab.title + "]");
  } catch (e) { add("assistant", String(e.message || e)); }
};
$("#send").onclick = () => { const t = q(); $("#input").value = ""; ask(t); };
$("#input").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#send").click(); } });
document.addEventListener("click", (e) => {
  const c = e.target.closest(".copy");
  if (c) { navigator.clipboard.writeText(c.nextElementSibling.textContent); c.textContent = "copied"; setTimeout(() => (c.textContent = "copy"), 1200); }
});

// Selection handed over from the right-click menu.
async function checkPending() {
  const { pendingSelection } = await chrome.storage.session.get("pendingSelection");
  if (pendingSelection && Date.now() - pendingSelection.at < 60000) {
    await chrome.storage.session.remove("pendingSelection");
    ask("Explain this clearly.\n\nSelected text from \"" + pendingSelection.title + "\" (" + pendingSelection.url + "):\n\"\"\"\n" + pendingSelection.text + "\n\"\"\"", "Explain: " + pendingSelection.text.slice(0, 200));
  }
}
chrome.storage.session.onChanged.addListener(checkPending);
checkPending();
