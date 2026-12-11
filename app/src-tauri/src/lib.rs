//! Grok Overlay: a Cmd+G floating Grok window for macOS (Tauri v2).
//!
//! Hotkey behaviour depends on Settings > Mode:
//!   overlay -> toggle the floating chat window (xAI API)
//!   browser -> open https://grok.com in your browser (your SuperGrok login)
//!   webview -> toggle an always-on-top window that loads grok.com

mod canvas;
mod config;
mod grok;
mod secrets;

use config::{AppConfig, Mode};
use serde_json::Value;
use std::sync::Mutex;
use tauri::{
    ipc::Channel,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use tauri_plugin_opener::OpenerExt;

pub const GROK_WEB_URL: &str = "https://grok.com";

pub struct AppState {
    config: Mutex<AppConfig>,
    http: reqwest::Client,
    active_hotkey: Mutex<String>,
}

fn cfg(app: &AppHandle) -> AppConfig {
    app.state::<AppState>().config.lock().unwrap().clone()
}

// ---------------------------------------------------------------- windows

fn toggle(w: &WebviewWindow) {
    let visible = w.is_visible().unwrap_or(false);
    let focused = w.is_focused().unwrap_or(false);
    if visible && focused {
        let _ = w.hide();
    } else {
        reveal(w);
    }
}

fn reveal(w: &WebviewWindow) {
    let _ = w.unminimize();
    let _ = w.show();
    let _ = w.set_focus();
}

fn show_main(app: &AppHandle, tab: Option<&str>) {
    if let Some(w) = app.get_webview_window("main") {
        reveal(&w);
        if let Some(t) = tab {
            let _ = w.emit("navigate", t);
        }
    }
}

fn toggle_grok_webview(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("grok") {
        toggle(&w);
        return;
    }
    let url = GROK_WEB_URL.parse().expect("valid url");
    // A remote page: it gets NO Tauri capabilities (see capabilities/default.json).
    match WebviewWindowBuilder::new(app, "grok", WebviewUrl::External(url))
        .title("Grok")
        .inner_size(1000.0, 780.0)
        .always_on_top(true)
        .build()
    {
        Ok(w) => reveal(&w),
        Err(e) => eprintln!("could not open grok.com window: {e}"),
    }
}

fn open_grok_in_browser(app: &AppHandle) {
    let browser = cfg(app).browser_app;
    let res = if browser.trim().is_empty() {
        app.opener().open_url(GROK_WEB_URL, None::<&str>)
    } else {
        app.opener().open_url(GROK_WEB_URL, Some(browser.trim()))
    };
    if let Err(e) = res {
        eprintln!("could not open browser: {e}");
    }
}

fn on_hotkey(app: &AppHandle) {
    match cfg(app).mode {
        Mode::Overlay => {
            if let Some(w) = app.get_webview_window("main") {
                toggle(&w);
            }
        }
        Mode::Browser => open_grok_in_browser(app),
        Mode::Webview => toggle_grok_webview(app),
    }
}

/// Register the configured hotkey, falling back to the fallback hotkey if the OS refuses it.
fn register_hotkeys(app: &AppHandle) -> Result<String, String> {
    let c = cfg(app);
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let mut errors = Vec::new();
    for candidate in [c.hotkey.as_str(), c.fallback_hotkey.as_str()] {
        if candidate.trim().is_empty() {
            continue;
        }
        match candidate.parse::<Shortcut>() {
            Ok(sc) => match gs.register(sc) {
                Ok(()) => {
                    *app.state::<AppState>().active_hotkey.lock().unwrap() = candidate.to_string();
                    return Ok(candidate.to_string());
                }
                Err(e) => errors.push(format!("{candidate}: {e}")),
            },
            Err(e) => errors.push(format!("{candidate}: invalid shortcut ({e})")),
        }
    }
    Err(format!("no hotkey could be registered: {}", errors.join("; ")))
}

// ---------------------------------------------------------------- commands

#[derive(serde::Serialize)]
struct Status {
    xai_key_set: bool,
    canvas_token_set: bool,
    active_hotkey: String,
}

#[tauri::command]
fn get_config(state: State<'_, AppState>) -> AppConfig {
    state.config.lock().unwrap().clone()
}

#[tauri::command]
fn save_config(app: AppHandle, state: State<'_, AppState>, config: AppConfig) -> Result<String, String> {
    config::save(&app, &config)?;
    *state.config.lock().unwrap() = config;
    register_hotkeys(&app)
}

#[tauri::command]
fn status(state: State<'_, AppState>) -> Status {
    Status {
        xai_key_set: secrets::is_set(secrets::XAI_API_KEY),
        canvas_token_set: secrets::is_set(secrets::CANVAS_TOKEN),
        active_hotkey: state.active_hotkey.lock().unwrap().clone(),
    }
}

#[tauri::command]
fn set_secret(name: String, value: String) -> Result<(), String> {
    secrets::set(&name, &value)
}

#[tauri::command]
fn delete_secret(name: String) -> Result<(), String> {
    secrets::delete(&name)
}

#[tauri::command]
async fn chat_stream(
    state: State<'_, AppState>,
    messages: Vec<grok::ChatMessage>,
    on_event: Channel<grok::StreamEvent>,
) -> Result<(), String> {
    let c = state.config.lock().unwrap().clone();
    let key = secrets::get(secrets::XAI_API_KEY)?
        .ok_or("No xAI API key yet. Add one in Settings (create it at https://console.x.ai).")?;
    let mut all = Vec::with_capacity(messages.len() + 1);
    if !c.system_prompt.trim().is_empty() {
        all.push(grok::ChatMessage { role: "system".into(), content: c.system_prompt.clone() });
    }
    all.extend(messages);
    grok::stream_chat(&state.http, &c.api_base_url, &key, &c.model, all, &on_event).await
}

fn canvas_ctx(state: &State<'_, AppState>) -> Result<(String, String), String> {
    let base = state.config.lock().unwrap().canvas_base_url.clone();
    let token = secrets::get(secrets::CANVAS_TOKEN)?
        .ok_or("No Canvas token yet. Add one in Settings (Canvas > Account > Settings > New Access Token).")?;
    Ok((base, token))
}

#[tauri::command]
async fn canvas_courses(state: State<'_, AppState>) -> Result<Value, String> {
    let (b, t) = canvas_ctx(&state)?;
    canvas::courses(&state.http, &b, &t).await
}

#[tauri::command]
async fn canvas_upcoming(state: State<'_, AppState>, course_id: Option<u64>) -> Result<Value, String> {
    let (b, t) = canvas_ctx(&state)?;
    canvas::upcoming(&state.http, &b, &t, course_id).await
}

#[tauri::command]
async fn canvas_assignment(state: State<'_, AppState>, course_id: u64, assignment_id: u64) -> Result<Value, String> {
    let (b, t) = canvas_ctx(&state)?;
    canvas::assignment(&state.http, &b, &t, course_id, assignment_id).await
}

#[tauri::command]
fn open_grok_web(app: AppHandle) {
    open_grok_in_browser(&app);
}

#[tauri::command]
fn open_url(app: AppHandle, url: String) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("only https links are opened".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

// ---------------------------------------------------------------- app

fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Show Overlay", true, None::<&str>)?;
    let web = MenuItem::with_id(app, "grok_web", "Open grok.com", true, None::<&str>)?;
    let canvas = MenuItem::with_id(app, "canvas", "Canvas", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "Settings…", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Grok Overlay", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &web, &canvas, &settings, &sep, &quit])?;

    let mut tray = TrayIconBuilder::with_id("main-tray")
        .tooltip("Grok Overlay")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_main(app, Some("chat")),
            "grok_web" => open_grok_in_browser(app),
            "canvas" => show_main(app, Some("canvas")),
            "settings" => show_main(app, Some("settings")),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                if let Some(w) = tray.app_handle().get_webview_window("main") {
                    toggle(&w);
                }
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    #[cfg(target_os = "macos")]
    {
        tray = tray.icon_as_template(false);
    }
    tray.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    use tauri_plugin_window_state::StateFlags;

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                // remember size/position, but let the app decide visibility
                .with_state_flags(StateFlags::all() & !StateFlags::VISIBLE)
                .build(),
        )
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        on_hotkey(app);
                    }
                })
                .build(),
        )
        .setup(|app| {
            let handle = app.handle().clone();
            let config = config::load(&handle);

            #[cfg(target_os = "macos")]
            if config.hide_dock_icon {
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            }

            app.manage(AppState {
                config: Mutex::new(config),
                http: reqwest::Client::builder()
                    .user_agent(concat!("grok-overlay/", env!("CARGO_PKG_VERSION")))
                    .build()?,
                active_hotkey: Mutex::new(String::new()),
            });

            build_tray(app)?;

            match register_hotkeys(&handle) {
                Ok(k) => println!("hotkey registered: {k}"),
                Err(e) => eprintln!("{e}"),
            }

            if let Some(w) = app.get_webview_window("main") {
                #[cfg(target_os = "macos")]
                let _ = w.set_visible_on_all_workspaces(true);
                // Show once on launch so you know it's running; afterwards use the hotkey.
                reveal(&w);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the overlay hides it to the tray instead of quitting.
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_config,
            save_config,
            status,
            set_secret,
            delete_secret,
            chat_stream,
            canvas_courses,
            canvas_upcoming,
            canvas_assignment,
            open_grok_web,
            open_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running Grok Overlay");
}
