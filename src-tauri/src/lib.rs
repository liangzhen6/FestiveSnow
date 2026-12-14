use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::image::Image;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::utils::config::BackgroundThrottlingPolicy;
use tauri::window::Color;
use tauri::{
    AppHandle, Emitter, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_autostart::ManagerExt as AutostartExt;

#[cfg(target_os = "macos")]
use objc::{msg_send, runtime::Object, sel, sel_impl};

mod surfaces;

const PANEL_W: f64 = 420.0;
const PANEL_H: f64 = 700.0;

// ---------- 设置 ----------

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
struct Settings {
    theme: String,
    intensity: String,
    decorations: bool,
    paused: bool,
    music: bool,
    sfx: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            theme: "auto".into(),
            intensity: "medium".into(),
            decorations: true,
            paused: false,
            music: false,
            sfx: true,
        }
    }
}

fn sanitize(mut s: Settings) -> Settings {
    if !matches!(s.theme.as_str(), "auto" | "christmas" | "spring") {
        s.theme = "auto".into();
    }
    if !matches!(s.intensity.as_str(), "light" | "medium" | "heavy") {
        s.intensity = "medium".into();
    }
    s
}

struct AppState {
    settings: Mutex<Settings>,
    monitors_sig: Mutex<String>,
}

fn settings_path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("settings.json"))
}

static LAST_SURFACES_LOG: AtomicU64 = AtomicU64::new(0);
// Windows 枚举明细：窗口集合变化时立即写，纯几何变化最多每 10 秒写一次，
// 避免拖动窗口时把 debug.log 写爆（超过 512KB 会被整体清空）。
struct SurfacesDiagState {
    windows: String,
    full: String,
}
static LAST_SURFACES_DIAG: Mutex<SurfacesDiagState> = Mutex::new(SurfacesDiagState {
    windows: String::new(),
    full: String::new(),
});
static LAST_SURFACES_DIAG_MS: AtomicU64 = AtomicU64::new(0);

/// 把诊断信息追加到应用配置目录下的 debug.log。
/// 只记录尺寸、坐标和错误，不记录窗口标题等用户内容。
fn write_debug(app: &AppHandle, message: &str) {
    if let Ok(dir) = app.path().app_config_dir() {
        let _ = fs::create_dir_all(&dir);
        let path = dir.join("debug.log");
        // 防止长期运行把日志写爆（约保留最近 512 KB）
        if fs::metadata(&path).map(|m| m.len() > 512 * 1024).unwrap_or(false) {
            let _ = fs::remove_file(&path);
        }
        if let Ok(mut file) = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&path)
        {
            use std::io::Write;
            let secs = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0);
            let _ = writeln!(file, "[{secs}] {message}");
        }
    }
}

#[tauri::command]
fn debug_log(app: AppHandle, message: String) {
    write_debug(&app, &message);
}

fn load_settings(app: &AppHandle) -> Settings {
    if let Some(p) = settings_path(app) {
        if let Ok(data) = fs::read_to_string(&p) {
            if let Ok(s) = serde_json::from_str::<Settings>(&data) {
                return sanitize(s);
            }
        }
    }
    Settings::default()
}

fn save_settings(app: &AppHandle, s: &Settings) {
    if let Some(p) = settings_path(app) {
        if let Some(dir) = p.parent() {
            let _ = fs::create_dir_all(dir);
        }
        if let Ok(data) = serde_json::to_string_pretty(s) {
            let _ = fs::write(&p, data);
        }
    }
}

#[derive(Clone, Serialize)]
struct StatePayload {
    settings: Settings,
    login: bool,
    version: String,
}

fn build_payload(app: &AppHandle) -> StatePayload {
    let settings = app
        .state::<AppState>()
        .settings
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default();
    let login = app.autolaunch().is_enabled().unwrap_or(false);
    StatePayload {
        settings,
        login,
        version: app.package_info().version.to_string(),
    }
}

fn update_settings(app: &AppHandle, patch: Value) {
    {
        let state = app.state::<AppState>();
        let mut s = match state.settings.lock() {
            Ok(s) => s,
            Err(_) => return,
        };

        if let Some(v) = patch.get("theme").and_then(|v| v.as_str()) {
            if matches!(v, "auto" | "christmas" | "spring") {
                s.theme = v.to_string();
            }
        }
        if let Some(v) = patch.get("intensity").and_then(|v| v.as_str()) {
            if matches!(v, "light" | "medium" | "heavy") {
                s.intensity = v.to_string();
            }
        }
        if let Some(v) = patch.get("decorations").and_then(|v| v.as_bool()) {
            s.decorations = v;
        }
        if let Some(v) = patch.get("paused").and_then(|v| v.as_bool()) {
            s.paused = v;
        }
        if let Some(v) = patch.get("music").and_then(|v| v.as_bool()) {
            s.music = v;
        }
        if let Some(v) = patch.get("sfx").and_then(|v| v.as_bool()) {
            s.sfx = v;
        }

        write_debug(
            app,
            &format!(
                "settings patch={patch} -> theme={} intensity={} decorations={} paused={} music={} sfx={}",
                s.theme, s.intensity, s.decorations, s.paused, s.music, s.sfx
            ),
        );
        save_settings(app, &s);
    }

    refresh_tray_menu(app);
    let _ = app.emit("settings:changed", build_payload(app));
}

// ---------- 命令 ----------

#[tauri::command]
fn get_state(app: AppHandle) -> StatePayload {
    build_payload(&app)
}

#[tauri::command]
fn set_settings(app: AppHandle, patch: Value) -> Settings {
    update_settings(&app, patch);
    app.state::<AppState>()
        .settings
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default()
}

#[tauri::command]
fn set_login(app: AppHandle, enabled: bool) -> bool {
    let autolaunch = app.autolaunch();
    let result = if enabled {
        autolaunch.enable()
    } else {
        autolaunch.disable()
    };
    if let Err(err) = result {
        eprintln!("[festive] 设置开机自启失败: {err}");
    }
    let actual = autolaunch.is_enabled().unwrap_or(enabled);
    write_debug(
        &app,
        &format!("autostart requested={enabled} actual={actual}"),
    );
    refresh_tray_menu(&app);
    actual
}

#[tauri::command]
fn trigger_effect(app: AppHandle, kind: String) {
    let paused = app
        .state::<AppState>()
        .settings
        .lock()
        .map(|s| s.paused)
        .unwrap_or(false);
    if paused {
        update_settings(&app, json!({ "paused": false }));
    }
    write_debug(&app, &format!("trigger effect: {kind}"));
    let _ = app.emit("effect:trigger", kind);
}

#[tauri::command]
fn set_pointer_capture(app: AppHandle, label: String, active: bool) {
    if !label.starts_with("overlay-") {
        return;
    }
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.set_ignore_cursor_events(!active);
    }
}

#[tauri::command]
fn get_surfaces(app: AppHandle) -> surfaces::SurfacesPayload {
    let payload = surfaces::collect(&monitor_boxes(&app));

    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    // Windows 枚举明细：窗口出现 / 关闭 / 拖动或过滤结果变化时写一次，
    // 最多每秒一次，避免 480ms 轮询把日志写爆。
    if !payload.diagnostics.is_empty() {
        // 窗口集合（id + pile）变化说明有窗口新开 / 关闭 / 改变是否积雪，
        // 这是排查「新窗口没有彩灯和积雪」时最关键的时刻。
        let window_sig = payload
            .displays
            .iter()
            .flat_map(|d| d.windows.iter().map(|w| format!("{}:{}", w.id, w.pile)))
            .collect::<Vec<_>>()
            .join(",");
        let text = payload.diagnostics.join("\n");
        let (structure_changed, text_changed) = LAST_SURFACES_DIAG
            .lock()
            .map(|st| (st.windows != window_sig, st.full != text))
            .unwrap_or((false, false));
        let interval = if structure_changed { 1000 } else { 10_000 };
        if (structure_changed || text_changed)
            && now.saturating_sub(LAST_SURFACES_DIAG_MS.load(Ordering::Relaxed)) >= interval
        {
            if let Ok(mut st) = LAST_SURFACES_DIAG.lock() {
                st.windows = window_sig;
                st.full = text.clone();
            }
            LAST_SURFACES_DIAG_MS.store(now, Ordering::Relaxed);
            write_debug(&app, &format!("windows-surfaces:\n{text}"));
        }
    }

    // 诊断日志：每 8 秒最多记录一次，帮助定位 Windows 上的坐标 / DPI 问题。
    if now.saturating_sub(LAST_SURFACES_LOG.load(Ordering::Relaxed)) > 8000 {
        LAST_SURFACES_LOG.store(now, Ordering::Relaxed);
        let mut line = String::from("surfaces:");
        for (i, d) in payload.displays.iter().enumerate() {
            let dock = d
                .dock
                .as_ref()
                .map(|r| format!("{:.0},{:.0},{:.0}", r.x, r.y, r.w))
                .unwrap_or_else(|| "none".into());
            let sample: Vec<String> = d
                .windows
                .iter()
                .take(3)
                .map(|w| {
                    format!(
                        "{}:{:.0},{:.0},{:.0}x{:.0},{}",
                        w.id, w.x, w.y, w.w, w.h, w.pile
                    )
                })
                .collect();
            line.push_str(&format!(
                " #{i} {:.0}x{:.0} wins={} dock=[{}] sample={:?}",
                d.width,
                d.height,
                d.windows.len(),
                dock,
                sample
            ));
        }
        write_debug(&app, &line);
    }

    payload
}

fn monitor_boxes(app: &AppHandle) -> Vec<surfaces::MonitorBox> {
    app.available_monitors()
        .unwrap_or_default()
        .iter()
        .map(|m| {
            let p = m.position();
            let s = m.size();
            surfaces::MonitorBox {
                x: p.x as f64,
                y: p.y as f64,
                w: s.width as f64,
                h: s.height as f64,
                scale: m.scale_factor(),
            }
        })
        .collect()
}

fn spawn_pointer_watcher(app: AppHandle) {
    std::thread::spawn(move || {
        let mut monitors = monitor_boxes(&app);
        let mut tick: u32 = 0;
        loop {
            std::thread::sleep(Duration::from_millis(16));
            if tick % 45 == 0 {
                monitors = monitor_boxes(&app);
            }
            tick = tick.wrapping_add(1);
            if let Some(p) = surfaces::pointer_position(&monitors) {
                let _ = app.emit(
                    "pointer:move",
                    json!({
                        "x": p.x,
                        "y": p.y,
                        "down": p.down,
                        "local": p.local,
                        "display": p.display
                    }),
                );
            }
        }
    });
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    write_debug(&app, "quit requested");
    app.exit(0);
}

#[tauri::command]
fn hide_panel(app: AppHandle) {
    if let Some(win) = app.get_webview_window("panel") {
        let _ = win.hide();
    }
}

// ---------- macOS 窗口层级 ----------

#[cfg(target_os = "macos")]
fn macos_set_window_level(win: &WebviewWindow, level: i64) {
    if let Ok(ptr) = win.ns_window() {
        unsafe {
            let ns = ptr as *mut Object;
            let _: () = msg_send![ns, setLevel: level];
            // canJoinAllSpaces | stationary | fullScreenAuxiliary
            let behavior: u64 = (1 << 0) | (1 << 4) | (1 << 8);
            let _: () = msg_send![ns, setCollectionBehavior: behavior];
        }
    }
}

// ---------- 窗口 ----------

fn create_panel(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let panel = WebviewWindowBuilder::new(app, "panel", WebviewUrl::App("panel.html".into()))
        .title("节日雪")
        .inner_size(PANEL_W, PANEL_H)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .focused(false)
        .zoom_hotkeys_enabled(false)
        .background_throttling(BackgroundThrottlingPolicy::Disabled)
        .background_color(Color(0, 0, 0, 0))
        .build()?;

    // 强制 100% 页面缩放：部分 Windows 设备会把 WebView2 的 zoom 恢复成
    // 1.37 之类的值，导致 CSS 视口和窗口物理尺寸不一致。
    #[cfg(windows)]
    let _ = panel.set_zoom(1.0);

    let hide_target = panel.clone();
    panel.on_window_event(move |event| {
        if let WindowEvent::Focused(false) = event {
            // 延迟隐藏：给托盘点击留出切换时间，避免“失焦先隐藏、点击又打开”
            let target = hide_target.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(180));
                if !target.is_focused().unwrap_or(false) {
                    let _ = target.hide();
                }
            });
        }
    });

    #[cfg(target_os = "macos")]
    macos_set_window_level(&panel, 1001);

    Ok(panel)
}

fn position_panel(app: &AppHandle, win: &WebviewWindow) {
    let monitor = win
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| app.primary_monitor().ok().flatten());
    let Some(m) = monitor else { return };

    let scale = m.scale_factor();
    let work = m.work_area();
    let margin = (12.0 * scale) as i32;

    // 面板固定 420×700 逻辑像素，但在小屏 / 高缩放下必须裁到工作区内，
    // 否则窗口顶部会跑到屏幕外，即使内容能滚动也看不到。
    let mut size = PhysicalSize::new(
        (PANEL_W * scale).round() as u32,
        (PANEL_H * scale).round() as u32,
    );
    let max_w = (work.size.width as i32 - margin * 2).max(280);
    let max_h = (work.size.height as i32 - margin * 2).max(320);
    size.width = size.width.min(max_w as u32);
    size.height = size.height.min(max_h as u32);

    let x = work.position.x + work.size.width as i32 - size.width as i32 - margin;
    let y = if cfg!(target_os = "macos") {
        work.position.y + margin
    } else {
        work.position.y + work.size.height as i32 - size.height as i32 - margin
    };

    let _ = win.set_size(PhysicalSize::new(size.width, size.height));
    let _ = win.set_position(PhysicalPosition::new(x, y));

    let inner = win
        .inner_size()
        .map(|s| format!("{}x{}", s.width, s.height))
        .unwrap_or_else(|_| "?".into());
    let outer = win
        .outer_size()
        .map(|s| format!("{}x{}", s.width, s.height))
        .unwrap_or_else(|_| "?".into());
    write_debug(
        app,
        &format!(
            "panel work={},{} {}x{} scale={scale} inner={inner} outer={outer} pos={x},{y}",
            work.position.x, work.position.y, work.size.width, work.size.height
        ),
    );
}

fn show_panel(app: &AppHandle) {
    let Some(win) = app.get_webview_window("panel") else {
        return;
    };
    position_panel(app, &win);
    #[cfg(windows)]
    let _ = win.set_zoom(1.0);
    let _ = win.show();
    let _ = win.set_focus();
    #[cfg(target_os = "macos")]
    macos_set_window_level(&win, 1001);
}

fn toggle_panel(app: &AppHandle) {
    let Some(win) = app.get_webview_window("panel") else {
        return;
    };
    if win.is_visible().unwrap_or(false) {
        write_debug(app, "toggle panel: hide");
        let _ = win.hide();
    } else {
        write_debug(app, "toggle panel: show");
        show_panel(app);
    }
}

fn create_overlay(
    app: &AppHandle,
    m: &Monitor,
    index: usize,
    stamp: u128,
) -> tauri::Result<()> {
    create_layer(app, m, index, stamp, "front")
}

fn create_backdrop(
    app: &AppHandle,
    m: &Monitor,
    index: usize,
    stamp: u128,
) -> tauri::Result<()> {
    create_layer(app, m, index, stamp, "back")
}

fn create_layer(
    app: &AppHandle,
    m: &Monitor,
    index: usize,
    stamp: u128,
    layer: &str,
) -> tauri::Result<()> {
    let prefix = if layer == "back" { "backdrop" } else { "overlay" };
    let label = format!("{prefix}-{stamp}-{index}");
    let pos = m.position();
    let size = m.size();
    let work = m.work_area();
    let scale = m.scale_factor();

    // 前端使用 CSS 像素，工作区 inset 是物理像素，先除以缩放比。
    let mut inset_top =
        ((work.position.y - pos.y).max(0) as f64 / scale).round() as i32;
    if cfg!(target_os = "macos") {
        // macOS 上若拿不到有效工作区，仍给菜单栏留出空间
        inset_top = inset_top.max(28);
    }
    let inset_bottom = (((pos.y + size.height as i32)
        - (work.position.y + work.size.height as i32))
        .max(0) as f64
        / scale)
        .round() as i32;

    let meta = json!({
        "index": index,
        "label": label,
        "layer": layer,
        "platform": std::env::consts::OS,
        "insetTop": inset_top,
        "insetBottom": inset_bottom,
        "scaleFactor": scale,
        "name": m.name(),
        "width": size.width,
        "height": size.height,
    });
    let script = format!("window.__OVERLAY_META__ = {meta};");

    // builder 的 position / inner_size 使用逻辑像素；直接传物理值会在
    // 125% / 150% 缩放下把窗口放大，所以先换算，创建后再按物理像素精确设置。
    let base = WebviewWindowBuilder::new(app, &label, WebviewUrl::App("overlay.html".into()))
        .title("节日雪")
        .position(pos.x as f64 / scale, pos.y as f64 / scale)
        .inner_size(size.width as f64 / scale, size.height as f64 / scale)
        .transparent(true)
        .decorations(false)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .skip_taskbar(true);
    // 背景层（春联、横幅、灯笼）压在所有普通窗口之下；
    // 前景层继续置顶，负责雪、人物和积雪。
    let base = if layer == "back" {
        base.always_on_top(false).always_on_bottom(true)
    } else {
        base.always_on_top(true)
    };
    let win = base
        .focusable(false)
        .focused(false)
        .visible(false)
        .zoom_hotkeys_enabled(false)
        .shadow(false)
        .background_throttling(BackgroundThrottlingPolicy::Disabled)
        .background_color(Color(0, 0, 0, 0))
        .initialization_script(script)
        .build()?;

    #[cfg(windows)]
    let _ = win.set_zoom(1.0);

    // 这些调用失败不应让整个覆盖层消失：builder 已经给了正确尺寸，
    // 后面还会再设一次；穿透失败也可以继续渲染。
    if let Err(err) = win.set_size(PhysicalSize::new(size.width, size.height)) {
        write_debug(app, &format!("layer {label} set_size failed: {err}"));
    }
    if let Err(err) = win.set_position(PhysicalPosition::new(pos.x, pos.y)) {
        write_debug(app, &format!("layer {label} set_position failed: {err}"));
    }
    if let Err(err) = win.set_ignore_cursor_events(true) {
        write_debug(app, &format!("layer {label} click-through failed: {err}"));
    }

    #[cfg(target_os = "macos")]
    {
        if layer != "back" {
            macos_set_window_level(&win, 1000);
        }
        let _ = win.set_visible_on_all_workspaces(true);
    }

    win.show()?;
    // Windows 上隐藏窗口的第一次 set_size 偶尔会被 WebView2 忽略，
    // show 之后再设一次，确保画布真的铺满整块屏幕。
    let _ = win.set_size(PhysicalSize::new(size.width, size.height));
    let _ = win.set_position(PhysicalPosition::new(pos.x, pos.y));
    // WebView2 可能在页面加载后恢复上次的 zoom，这里再归一次。
    #[cfg(windows)]
    let _ = win.set_zoom(1.0);

    let inner = win
        .inner_size()
        .map(|s| format!("{}x{}", s.width, s.height))
        .unwrap_or_else(|_| "?".into());
    let outer = win
        .outer_size()
        .map(|s| format!("{}x{}", s.width, s.height))
        .unwrap_or_else(|_| "?".into());
    let wpos = win
        .outer_position()
        .map(|p| format!("{},{}", p.x, p.y))
        .unwrap_or_else(|_| "?".into());
    write_debug(
        app,
        &format!(
            "layer {label} monitor#{index} mon_pos={},{} mon_size={}x{} scale={} inset_top={inset_top} inset_bottom={inset_bottom} win_pos={wpos} inner={inner} outer={outer}",
            pos.x,
            pos.y,
            size.width,
            size.height,
            m.scale_factor()
        ),
    );
    Ok(())
}

fn close_overlays(app: &AppHandle) {
    for (label, win) in app.webview_windows() {
        if label.starts_with("overlay-") || label.starts_with("backdrop-") {
            let _ = win.close();
        }
    }
}

fn rebuild_overlays(app: &AppHandle) -> tauri::Result<()> {
    close_overlays(app);
    let monitors = app.available_monitors()?;
    write_debug(app, &format!("rebuild overlays: monitors={}", monitors.len()));
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    for (i, m) in monitors.iter().enumerate() {
        if let Err(err) = create_backdrop(app, m, i, stamp) {
            eprintln!("[festive] 创建背景层 {i} 失败: {err}");
            write_debug(app, &format!("create backdrop #{i} failed: {err}"));
        }
        if let Err(err) = create_overlay(app, m, i, stamp) {
            eprintln!("[festive] 创建覆盖层 {i} 失败: {err}");
            write_debug(app, &format!("create overlay #{i} failed: {err}"));
        }
    }
    Ok(())
}

fn monitors_signature(app: &AppHandle) -> String {
    let mut parts = Vec::new();
    if let Ok(monitors) = app.available_monitors() {
        for m in monitors.iter() {
            let p = m.position();
            let s = m.size();
            let w = m.work_area();
            parts.push(format!(
                "{}x{}@{},{}|work:{},{} {}x{}|{}",
                s.width,
                s.height,
                p.x,
                p.y,
                w.position.x,
                w.position.y,
                w.size.width,
                w.size.height,
                m.scale_factor()
            ));
        }
    }
    parts.sort();
    parts.join(";")
}

fn spawn_monitor_watcher(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(2500));

        let sig = monitors_signature(&app);
        {
            let state = app.state::<AppState>();
            let current = match state.monitors_sig.lock() {
                Ok(c) => c,
                Err(_) => continue,
            };
            if *current == sig {
                continue;
            }
        }

        write_debug(&app, &format!("monitors changed: {sig}"));
        let handle = app.clone();
        let sig_for_main = sig.clone();
        let _ = app.run_on_main_thread(move || {
            match rebuild_overlays(&handle) {
                Ok(()) => {
                    if let Ok(mut current) = handle.state::<AppState>().monitors_sig.lock() {
                        *current = sig_for_main;
                    }
                }
                Err(err) => eprintln!("[festive] 重建覆盖层失败（稍后重试）: {err}"),
            }
        });
    });
}

// ---------- 托盘 ----------

fn build_tray_menu(app: &AppHandle, s: &Settings) -> tauri::Result<Menu<tauri::Wry>> {
    let open = MenuItem::with_id(app, "open_panel", "打开控制面板", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;

    let theme_auto = CheckMenuItem::with_id(
        app,
        "theme:auto",
        "自动（随节日切换）",
        true,
        s.theme == "auto",
        None::<&str>,
    )?;
    let theme_christmas = CheckMenuItem::with_id(
        app,
        "theme:christmas",
        "圣诞节",
        true,
        s.theme == "christmas",
        None::<&str>,
    )?;
    let theme_spring = CheckMenuItem::with_id(
        app,
        "theme:spring",
        "春节",
        true,
        s.theme == "spring",
        None::<&str>,
    )?;
    let theme_menu = Submenu::with_items(
        app,
        "主题",
        true,
        &[&theme_auto, &theme_christmas, &theme_spring],
    )?;

    let snow_light = CheckMenuItem::with_id(
        app,
        "intensity:light",
        "小雪",
        true,
        s.intensity == "light",
        None::<&str>,
    )?;
    let snow_medium = CheckMenuItem::with_id(
        app,
        "intensity:medium",
        "中雪",
        true,
        s.intensity == "medium",
        None::<&str>,
    )?;
    let snow_heavy = CheckMenuItem::with_id(
        app,
        "intensity:heavy",
        "大雪",
        true,
        s.intensity == "heavy",
        None::<&str>,
    )?;
    let snow_menu = Submenu::with_items(
        app,
        "雪量",
        true,
        &[&snow_light, &snow_medium, &snow_heavy],
    )?;

    let decorations = CheckMenuItem::with_id(
        app,
        "toggle:decorations",
        "显示节日装饰",
        true,
        s.decorations,
        None::<&str>,
    )?;
    let paused = CheckMenuItem::with_id(
        app,
        "toggle:paused",
        "暂停飘雪",
        true,
        s.paused,
        None::<&str>,
    )?;

    let effect_sky = MenuItem::with_id(app, "effect:sky", "触发当前主题特效", true, None::<&str>)?;
    let effect_plow = MenuItem::with_id(app, "effect:plow", "清扫积雪", true, None::<&str>)?;
    let effect_menu = Submenu::with_items(app, "节日效果", true, &[&effect_sky, &effect_plow])?;

    let sep2 = PredefinedMenuItem::separator(app)?;

    let login_enabled = app.autolaunch().is_enabled().unwrap_or(false);
    let login = CheckMenuItem::with_id(
        app,
        "toggle:login",
        "开机自启",
        !cfg!(debug_assertions),
        login_enabled,
        None::<&str>,
    )?;

    let sep3 = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "退出节日雪", true, None::<&str>)?;

    Menu::with_items(
        app,
        &[
            &open,
            &sep1,
            &theme_menu,
            &snow_menu,
            &decorations,
            &paused,
            &effect_menu,
            &sep2,
            &login,
            &sep3,
            &quit,
        ],
    )
}

fn refresh_tray_menu(app: &AppHandle) {
    let settings = app
        .state::<AppState>()
        .settings
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default();
    if let Ok(menu) = build_tray_menu(app, &settings) {
        if let Some(tray) = app.tray_by_id("main") {
            let _ = tray.set_menu(Some(menu));
        }
    }
}

fn handle_menu_event(app: &AppHandle, id: &str) {
    write_debug(app, &format!("menu: {id}"));
    match id {
        "open_panel" => toggle_panel(app),
        "quit" => app.exit(0),
        "effect:sky" => trigger_effect(app.clone(), "sky".into()),
        "effect:plow" => trigger_effect(app.clone(), "plow".into()),
        "toggle:decorations" => {
            let current = app
                .state::<AppState>()
                .settings
                .lock()
                .map(|s| s.decorations)
                .unwrap_or(true);
            update_settings(app, json!({ "decorations": !current }));
        }
        "toggle:paused" => {
            let current = app
                .state::<AppState>()
                .settings
                .lock()
                .map(|s| s.paused)
                .unwrap_or(false);
            update_settings(app, json!({ "paused": !current }));
        }
        "toggle:login" => {
            let enabled = !app.autolaunch().is_enabled().unwrap_or(false);
            let _ = set_login(app.clone(), enabled);
        }
        other => {
            if let Some(theme) = other.strip_prefix("theme:") {
                update_settings(app, json!({ "theme": theme }));
            } else if let Some(level) = other.strip_prefix("intensity:") {
                update_settings(app, json!({ "intensity": level }));
            }
        }
    }
}

#[allow(deprecated)]
fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    let settings = app
        .state::<AppState>()
        .settings
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default();
    let menu = build_tray_menu(app, &settings)?;

    #[cfg(target_os = "macos")]
    let icon_bytes: &[u8] = include_bytes!("../icons/trayTemplate.png");
    #[cfg(not(target_os = "macos"))]
    let icon_bytes: &[u8] = include_bytes!("../icons/tray.png");

    let icon = Image::from_bytes(icon_bytes)?;

    TrayIconBuilder::with_id("main")
        .icon(icon)
        .icon_as_template(cfg!(target_os = "macos"))
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip("节日雪 · FestiveSnow")
        .on_menu_event(|app, event| handle_menu_event(app, event.id().as_ref()))
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_panel(tray.app_handle());
            }
        })
        .build(app)?;

    Ok(())
}

// ---------- 入口 ----------

pub fn run() {
    tauri::Builder::default()
        // 单实例插件必须第一个注册；第二次启动会退出，并把已运行的 panel 调出来。
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            write_debug(app, "single-instance: second launch -> show panel");
            show_panel(app);
        }))
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, None))
        .setup(|app| {
            // 和普通 app 一样出现在 Dock / Cmd+Tab 里；
            // 点击 Dock 图标会触发 applicationShouldHandleReopen，
            // 由下面的 RunEvent::Reopen 把控制面板唤出来。
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Regular);

            let handle = app.handle().clone();
            let settings = load_settings(&handle);
            write_debug(
                &handle,
                &format!(
                    "boot settings theme={} intensity={} decorations={} paused={} music={} sfx={}",
                    settings.theme,
                    settings.intensity,
                    settings.decorations,
                    settings.paused,
                    settings.music,
                    settings.sfx
                ),
            );
            app.manage(AppState {
                settings: Mutex::new(settings),
                monitors_sig: Mutex::new(String::new()),
            });

            create_panel(&handle)?;
            create_tray(&handle)?;

            let sig = monitors_signature(&handle);
            if let Ok(mut current) = handle.state::<AppState>().monitors_sig.lock() {
                *current = sig;
            }

            rebuild_overlays(&handle)?;
            spawn_monitor_watcher(handle.clone());
            spawn_pointer_watcher(handle.clone());

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_state,
            get_surfaces,
            debug_log,
            set_pointer_capture,
            set_settings,
            set_login,
            trigger_effect,
            quit_app,
            hide_panel
        ])
        .build(tauri::generate_context!())
        .expect("error while building 节日雪")
        .run(|app, event| {
            // macOS 双击已运行的 app 不会产生新进程，只会触发 Reopen；
            // 与单实例回调保持一致，这时把面板唤出来。
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event {
                show_panel(app);
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app, event);
        });
}
