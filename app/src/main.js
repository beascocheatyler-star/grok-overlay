// Grok Overlay front end. Talks to the Rust side only through Tauri commands;
// it never sees your API key or Canvas token (those stay in the Keychain).
const { invoke, Channel } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;
const $ = (s) => document.querySelector(s);

let history = [];      // [{role, content}]
let busy = false;
let config = null;
let currentAssignment = null;

// ---------------------------------------------------------------- tabs
function showTab(name) {
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === "tab-" + name));
  if (name === "chat") $("#input").focus();
}
document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
listen("navigate", (e) => showTab(e.payload));

$("#btn-hide").onclick = () => window.__TAURI__.window.getCurrentWindow().hide();
$("#btn-web").onclick = () => invoke("open_grok_web");
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") window.__TAURI__.window.getCurrentWindow().hide();
});

// Links in replies open in the real browser, never inside the overlay.
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-ext]");
  if (a) { e.preventDefault(); invoke("open_url", { url: a.getAttribute("href") }).catch(() => {}); }
  const c = e.target.closest(".copy");
  if (c) { navigator.clipboard.writeText(c.nextElementSibling.textContent); c.textContent = "copied"; setTimeout(() => (c.textContent = "copy"), 1200); }
});

// ---------------------------------------------------------------- chat
function addMsg(role, text) {
  $("#empty")?.remove();
  const el = document.createElement("div");
  el.className = "msg " + role;
  if (role === "assistant") el.innerHTML = window.renderMarkdown(text);
  else el.textContent = text;
  $("#messages").appendChild(el);
  $("#messages").scrollTop = $("#messages").scrollHeight;
  return el;
}

async function send(textOverride) {
  const text = (textOverride ?? $("#input").value).trim();
  if (!text || busy) return;
  busy = true; $("#btn-send").disabled = true; $("#chat-status").textContent = "Grok is thinking…";
  $("#input").value = "";
  showTab("chat");
  addMsg("user", text);
  history.push({ role: "user", content: text });
  const el = addMsg("assistant", "");
  let acc = "";
  const ch = new Channel();
  ch.onmessage = (ev) => {
    if (ev.type === "delta") {
      acc += ev.text;
      el.innerHTML = window.renderMarkdown(acc);
      $("#messages").scrollTop = $("#messages").scrollHeight;
    }
  };
  try {
    await invoke("chat_stream", { messages: history, onEvent: ch });
    history.push({ role: "assistant", content: acc });
    $("#chat-status").textContent = "";
  } catch (err) {
    el.classList.add("error"); el.textContent = String(err);
    history.pop();
    $("#chat-status").textContent = "";
  } finally {
    busy = false; $("#btn-send").disabled = false; $("#input").focus();
  }
}
$("#btn-send").onclick = () => send();
$("#input").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
});
$("#btn-new").onclick = () => {
  history = [];
  $("#messages").innerHTML = '<div class="empty" id="empty"><h2>New chat</h2><p>Ask Grok anything.</p></div>';
  $("#input").focus();
};
// Clipboard is read ONLY when you click the button, and only placed in the box; you still press Send.
$("#btn-clip").onclick = async () => {
  try {
    const t = await window.__TAURI__.clipboardManager.readText();
    if (!t) return;
    const cur = $("#input").value;
    $("#input").value = (cur ? cur + "\n\n" : "Help me with this:\n\n") + "```\n" + t.slice(0, 20000) + "\n```";
    $("#input").focus();
  } catch (e) { $("#chat-status").textContent = "Clipboard: " + e; }
};

// ---------------------------------------------------------------- canvas
const htmlToText = (html) => (html ? new DOMParser().parseFromString(html, "text/html").body.textContent.replace(/\n{3,}/g, "\n\n").trim() : "");
const fmtDue = (d) => (d ? new Date(d).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "no due date");
const cStatus = (t) => ($("#canvas-status").textContent = t);

$("#btn-courses").onclick = async () => {
  cStatus("Loading courses…");
  try {
    const courses = await invoke("canvas_courses");
    const sel = $("#course-select");
    sel.innerHTML = '<option value="">All courses (planner)</option>';
    courses.forEach((c) => { const o = document.createElement("option"); o.value = c.id; o.textContent = c.course_code ? c.course_code + " · " + c.name : c.name; sel.appendChild(o); });
    cStatus(courses.length + " active courses");
  } catch (e) { cStatus(String(e)); }
};

$("#btn-upcoming").onclick = async () => {
  cStatus("Loading upcoming work…");
  const v = $("#course-select").value;
  try {
    const items = await invoke("canvas_upcoming", { courseId: v ? Number(v) : null });
    const ul = $("#upcoming-list"); ul.innerHTML = "";
    items.sort((a, b) => String(a.due_at || "~").localeCompare(String(b.due_at || "~")));
    items.forEach((it) => {
      const li = document.createElement("li");
      li.innerHTML = "<div></div><div class='due'></div>";
      li.firstChild.textContent = it.title || "(untitled)";
      li.lastChild.textContent = [it.context_name, it.type, fmtDue(it.due_at), it.points != null ? it.points + " pts" : ""].filter(Boolean).join(" · ");
      li.onclick = () => openAssignment(it);
      ul.appendChild(li);
    });
    cStatus(items.length ? items.length + " items" : "Nothing upcoming 🎉");
  } catch (e) { cStatus(String(e)); }
};

async function openAssignment(it) {
  if (!it.course_id || !it.assignment_id) {
    currentAssignment = { name: it.title, html_url: it.html_url, text: it.title };
    renderAssignment(currentAssignment, "This item isn't an assignment (no details to fetch).");
    return;
  }
  cStatus("Fetching assignment…");
  try {
    const a = await invoke("canvas_assignment", { courseId: Number(it.course_id), assignmentId: Number(it.assignment_id) });
    const desc = htmlToText(a.description_html);
    const rubric = Array.isArray(a.rubric) ? a.rubric.map((r) => "- " + r.description + " (" + r.points + " pts)" + (r.long_description ? ": " + r.long_description : "")).join("\n") : "";
    a.text = "Title: " + a.name + "\nDue: " + fmtDue(a.due_at) + "\nPoints: " + (a.points_possible ?? "?") + "\nSubmission type: " + (a.submission_types || []).join(", ") + "\n\nDescription:\n" + (desc || "(none)") + (rubric ? "\n\nRubric:\n" + rubric : "");
    currentAssignment = a;
    renderAssignment(a);
    cStatus("");
  } catch (e) { cStatus(String(e)); }
}

function renderAssignment(a, note) {
  $("#assignment").classList.remove("hidden");
  $("#a-title").textContent = a.name || "";
  $("#a-meta").textContent = note || (fmtDue(a.due_at) + (a.points_possible != null ? " · " + a.points_possible + " pts" : ""));
  $("#a-body").textContent = a.text || "";
  $("#draft").classList.add("hidden");
}

document.querySelectorAll("[data-study]").forEach((b) => b.addEventListener("click", () => {
  if (!currentAssignment) return;
  const kind = b.dataset.study;
  if (kind === "review") {
    const d = $("#draft");
    if (d.classList.contains("hidden") || !d.value.trim()) { d.classList.remove("hidden"); d.focus(); return; }
    send(window.STUDY_PROMPTS.review(currentAssignment.text, d.value.trim()));
    return;
  }
  send(window.STUDY_PROMPTS[kind](currentAssignment.text));
}));
$("#btn-open-canvas").onclick = () => currentAssignment?.html_url && invoke("open_url", { url: currentAssignment.html_url });

// ---------------------------------------------------------------- settings
async function refreshStatus() {
  const s = await invoke("status");
  $("#xai-status").textContent = s.xai_key_set ? "✓ API key saved in Keychain" : "No API key saved yet";
  $("#canvas-token-status").textContent = s.canvas_token_set ? "✓ Canvas token saved in Keychain" : "No Canvas token saved yet";
  const hk = s.active_hotkey || (config && config.hotkey) || "";
  $("#hotkey-hint") && ($("#hotkey-hint").textContent = hk.replace("CommandOrControl", navigator.platform.includes("Mac") ? "⌘" : "Ctrl").replace("Command", "⌘").replace(/\+/g, ""));
  if (!s.xai_key_set && config && config.mode === "overlay") $("#chat-status").textContent = "Add your xAI API key in Settings to chat here.";
}

async function loadSettings() {
  config = await invoke("get_config");
  $("#mode").value = config.mode; $("#hotkey").value = config.hotkey; $("#fallback").value = config.fallback_hotkey;
  $("#browser-app").value = config.browser_app; $("#hide-dock").checked = config.hide_dock_icon;
  $("#model").value = config.model; $("#api-base").value = config.api_base_url; $("#system-prompt").value = config.system_prompt;
  $("#canvas-url").value = config.canvas_base_url; $("#mode-badge").textContent = config.mode;
  await refreshStatus();
}

$("#settings").addEventListener("submit", async (e) => {
  e.preventDefault();
  const next = { ...config,
    mode: $("#mode").value, hotkey: $("#hotkey").value.trim(), fallback_hotkey: $("#fallback").value.trim(),
    browser_app: $("#browser-app").value.trim(), hide_dock_icon: $("#hide-dock").checked,
    model: $("#model").value.trim() || "grok-4.7", api_base_url: $("#api-base").value.trim() || "https://api.x.ai/v1",
    system_prompt: $("#system-prompt").value, canvas_base_url: $("#canvas-url").value.trim().replace(/\/+$/, "") };
  try {
    const hk = await invoke("save_config", { config: next });
    config = next; $("#mode-badge").textContent = config.mode;
    $("#settings-status").textContent = "Saved. Active hotkey: " + hk;
  } catch (err) { config = next; $("#settings-status").textContent = String(err); }
  refreshStatus();
});

async function saveSecret(name, input, statusEl) {
  const v = $(input).value.trim();
  if (!v) return;
  try { await invoke("set_secret", { name, value: v }); $(input).value = ""; } catch (e) { $(statusEl).textContent = String(e); return; }
  refreshStatus();
}
$("#save-xai").onclick = () => saveSecret("xai_api_key", "#xai-key", "#xai-status");
$("#save-canvas").onclick = () => saveSecret("canvas_token", "#canvas-token", "#canvas-token-status");
$("#del-xai").onclick = async () => { await invoke("delete_secret", { name: "xai_api_key" }); refreshStatus(); };
$("#del-canvas").onclick = async () => { await invoke("delete_secret", { name: "canvas_token" }); refreshStatus(); };

loadSettings().catch((e) => console.error(e));
