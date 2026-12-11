//! User settings, stored as JSON in the app config dir
//! (macOS: ~/Library/Application Support/com.beascocheatyler.grokoverlay/config.json).
//! Never put secrets here: API keys and tokens go to the Keychain (see secrets.rs).

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    /// Hotkey toggles the floating overlay that talks to the xAI API.
    Overlay,
    /// Hotkey opens grok.com in your browser (uses your SuperGrok / X subscription login).
    Browser,
    /// Hotkey toggles an always-on-top app window that loads grok.com.
    Webview,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct AppConfig {
    pub hotkey: String,
    pub fallback_hotkey: String,
    pub mode: Mode,
    pub model: String,
    pub api_base_url: String,
    pub system_prompt: String,
    /// macOS app name to open grok.com with, e.g. "Google Chrome". Empty = default browser.
    pub browser_app: String,
    /// macOS only: hide the Dock icon (menu-bar app). Takes effect on next launch.
    pub hide_dock_icon: bool,
    pub canvas_base_url: String,
}

pub const DEFAULT_SYSTEM_PROMPT: &str = "You are Grok, running in Tyler's desktop overlay. Tyler is an Electrical & Computer Engineering student at Texas State University (C++, Java, data structures, computer architecture, signals). Be direct and concise and use Markdown; show math step by step and put code in fenced blocks. For graded coursework, act as a tutor: explain concepts, suggest approaches, quiz him and give feedback on drafts he wrote, but do not write submit-ready answers to graded work. Point him to the idea and let him do it.";

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            hotkey: "CommandOrControl+G".into(),
            fallback_hotkey: "Control+Alt+G".into(),
            mode: Mode::Overlay,
            model: "grok-4.7".into(),
            api_base_url: "https://api.x.ai/v1".into(),
            system_prompt: DEFAULT_SYSTEM_PROMPT.into(),
            browser_app: String::new(),
            hide_dock_icon: true,
            canvas_base_url: "https://canvas.txstate.edu".into(),
        }
    }
}

fn path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    Ok(dir.join("config.json"))
}

pub fn load(app: &AppHandle) -> AppConfig {
    let Ok(p) = path(app) else { return AppConfig::default() };
    match std::fs::read_to_string(&p) {
        Ok(s) => serde_json::from_str(&s).unwrap_or_else(|e| {
            eprintln!("config.json is invalid ({e}); using defaults");
            AppConfig::default()
        }),
        Err(_) => {
            let c = AppConfig::default();
            let _ = save(app, &c);
            c
        }
    }
}

pub fn save(app: &AppHandle, c: &AppConfig) -> Result<(), String> {
    let p = path(app)?;
    if let Some(dir) = p.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let s = serde_json::to_string_pretty(c).map_err(|e| e.to_string())?;
    std::fs::write(&p, s).map_err(|e| e.to_string())
}
