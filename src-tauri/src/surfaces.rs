// 采集桌面上的「积雪承接面」：每个窗口的顶边，以及 Dock / 任务栏的顶面。
//
// 坐标统一换算成「本显示器内的 CSS 像素」：
//   - macOS：CGWindow / CGDisplay 本来就是逻辑点（point），与 WebView 的 CSS 像素一致；
//   - Windows：Win32 返回物理像素，除以该显示器的缩放比。
// 前端只要用 (width, height) 找到自己所在的显示器即可。

use serde::Serialize;

#[derive(Clone, Debug, Serialize)]
pub struct SurfaceRect {
    pub id: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    /// 是否允许承接积雪。false 的窗口只作为遮挡物参与裁剪。
    pub pile: bool,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct DisplaySurfaces {
    /// 显示器在「全局 CSS 坐标」中的原点，供指针坐标换算
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub windows: Vec<SurfaceRect>,
    pub dock: Option<SurfaceRect>,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct SurfacesPayload {
    pub displays: Vec<DisplaySurfaces>,
    /// 枚举明细，只写给后端 debug.log，不序列化给前端。
    /// 记录每个被访问 / 过滤 / 采纳的窗口，方便在 Windows 上定位「新窗口没有雪面」。
    #[serde(skip)]
    pub diagnostics: Vec<String>,
}

/// 一次指针采样。Windows 返回「本屏局部 CSS 坐标」，macOS 返回全局屏幕点。
#[derive(Clone, Copy, Debug)]
pub struct PointerSample {
    pub x: f64,
    pub y: f64,
    pub down: bool,
    pub local: bool,
    pub display: Option<usize>,
}

/// tao 报告的一块显示器（物理像素坐标）。
#[derive(Clone, Copy, Debug)]
pub struct MonitorBox {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub scale: f64,
}

#[cfg(target_os = "macos")]
pub fn collect(_monitors: &[MonitorBox]) -> SurfacesPayload {
    mac::collect()
}

#[cfg(windows)]
pub fn collect(monitors: &[MonitorBox]) -> SurfacesPayload {
    win::collect(monitors)
}

#[cfg(not(any(target_os = "macos", windows)))]
pub fn collect(_monitors: &[MonitorBox]) -> SurfacesPayload {
    SurfacesPayload::default()
}

/// 指针的全局 CSS 坐标（macOS 为屏幕点，Windows 为物理像素 ÷ 缩放）。
#[cfg(target_os = "macos")]
pub fn pointer_position(_monitors: &[MonitorBox]) -> Option<PointerSample> {
    use core_graphics::display::CGDisplay;
    use core_graphics::geometry::CGPoint;
    use objc::{class, msg_send, sel, sel_impl};

    let main = CGDisplay::main().bounds();
    let p: CGPoint = unsafe { msg_send![class!(NSEvent), mouseLocation] };
    let buttons: usize = unsafe { msg_send![class!(NSEvent), pressedMouseButtons] };
    // NSEvent 是左下原点，换成和 CGWindow 一致的左上原点
    Some(PointerSample {
        x: p.x,
        y: main.size.height - p.y,
        down: buttons & 1 != 0,
        local: false,
        display: None,
    })
}

#[cfg(windows)]
pub fn pointer_position(monitors: &[MonitorBox]) -> Option<PointerSample> {
    win::pointer_position(monitors)
}

#[cfg(not(any(target_os = "macos", windows)))]
pub fn pointer_position(_monitors: &[MonitorBox]) -> Option<PointerSample> {
    None
}

// ---------- macOS ----------

#[cfg(target_os = "macos")]
mod mac {
    use super::*;
    use core_foundation::array::CFArray;
    use core_foundation::base::{CFType, TCFType};
    use core_foundation::boolean::CFBoolean;
    use core_foundation::dictionary::{CFDictionary, CFDictionaryRef};
    use core_foundation::number::CFNumber;
    use core_foundation::string::{CFString, CFStringRef};
    use core_graphics::display::CGDisplay;
    use core_graphics::geometry::CGRect;
    use core_graphics::window::{
        copy_window_info, kCGNullWindowID, kCGWindowAlpha, kCGWindowBounds, kCGWindowLayer,
        kCGWindowListExcludeDesktopElements, kCGWindowListOptionOnScreenOnly, kCGWindowNumber,
        kCGWindowOwnerName, kCGWindowOwnerPID, kCGWindowStoreType,
    };
    use objc::{class, msg_send, sel, sel_impl};
    use std::ffi::{c_void, CString};
    use std::os::raw::c_char;

    struct DisplayBox {
        rect: CGRect,
        surface: DisplaySurfaces,
    }

    impl DisplayBox {
        fn local(&self, r: &CGRect) -> SurfaceRect {
            SurfaceRect {
                id: String::new(),
                x: r.origin.x - self.rect.origin.x,
                y: r.origin.y - self.rect.origin.y,
                w: r.size.width,
                h: r.size.height,
                pile: true,
            }
        }
    }

    fn overlap(a: &CGRect, b: &CGRect) -> f64 {
        let x0 = a.origin.x.max(b.origin.x);
        let y0 = a.origin.y.max(b.origin.y);
        let x1 = (a.origin.x + a.size.width).min(b.origin.x + b.size.width);
        let y1 = (a.origin.y + a.size.height).min(b.origin.y + b.size.height);
        if x1 <= x0 || y1 <= y0 {
            0.0
        } else {
            (x1 - x0) * (y1 - y0)
        }
    }

    fn cf_num(dict: &CFDictionary<CFString, CFType>, key: CFStringRef) -> Option<f64> {
        let k = unsafe { CFString::wrap_under_get_rule(key) };
        dict.find(&k).and_then(|v| v.downcast::<CFNumber>()).and_then(|n| n.to_f64())
    }

    fn cf_str(dict: &CFDictionary<CFString, CFType>, key: CFStringRef) -> String {
        let k = unsafe { CFString::wrap_under_get_rule(key) };
        dict.find(&k)
            .and_then(|v| v.downcast::<CFString>())
            .map(|s| s.to_string())
            .unwrap_or_default()
    }

    fn is_system_chrome(owner: &str) -> bool {
        matches!(
            owner,
            "Dock"
                | "程序坞"
                | "Window Server"
                | "WindowServer"
                | "Wallpaper"
                | "WallpaperVideoExtension"
                | "Control Center"
                | "控制中心"
                | "Notification Center"
                | "通知中心"
                | "SystemUIServer"
                | "Spotlight"
                | "screencaptureui"
                | "Screenshot"
                | "截屏"
                | "WindowManager"
        )
    }

    pub fn collect() -> SurfacesPayload {
        let ids = CGDisplay::active_displays().unwrap_or_default();
        let mut displays: Vec<DisplayBox> = ids
            .into_iter()
            .map(|id| {
                let rect = CGDisplay::new(id).bounds();
                DisplayBox {
                    rect,
                    surface: DisplaySurfaces {
                        x: rect.origin.x,
                        y: rect.origin.y,
                        width: rect.size.width,
                        height: rect.size.height,
                        windows: Vec::new(),
                        dock: None,
                    },
                }
            })
            .collect();
        if displays.is_empty() {
            return SurfacesPayload::default();
        }

        let my_pid = std::process::id() as f64;
        let mut seen: Vec<CGRect> = Vec::new();

        if let Some(arr) = copy_window_info(
            kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements,
            kCGNullWindowID,
        ) {
            for item in &arr as &CFArray {
                let raw = *item as *const c_void;
                if raw.is_null() {
                    continue;
                }
                let ty = unsafe { CFType::wrap_under_get_rule(raw) };
                if ty.downcast::<CFDictionary>().is_none() {
                    continue;
                }
                let dict: CFDictionary<CFString, CFType> = unsafe {
                    CFDictionary::wrap_under_get_rule(ty.as_CFTypeRef() as CFDictionaryRef)
                };

                let (k_pid, k_layer, k_store, k_alpha, k_owner, k_bounds, k_number) = unsafe {
                    (
                        kCGWindowOwnerPID,
                        kCGWindowLayer,
                        kCGWindowStoreType,
                        kCGWindowAlpha,
                        kCGWindowOwnerName,
                        kCGWindowBounds,
                        kCGWindowNumber,
                    )
                };

                if cf_num(&dict, k_pid) == Some(my_pid) {
                    continue;
                }
                if cf_num(&dict, k_layer).unwrap_or(-1.0) != 0.0 {
                    continue;
                }
                if cf_num(&dict, k_store).unwrap_or(1.0) == 0.0 {
                    continue;
                }
                if cf_num(&dict, k_alpha).unwrap_or(1.0) < 0.05 {
                    continue;
                }
                let owner = cf_str(&dict, k_owner);
                if is_system_chrome(&owner) {
                    continue;
                }

                let bounds = {
                    let k = unsafe { CFString::wrap_under_get_rule(k_bounds) };
                    dict.find(&k)
                        .and_then(|v| v.downcast::<CFDictionary>())
                        .and_then(|d| CGRect::from_dict_representation(&d))
                };
                let Some(wr) = bounds else { continue };
                if wr.size.width < 90.0 || wr.size.height < 50.0 {
                    continue;
                }

                // 同一块矩形只保留一次，避免隐藏的辅助窗口重复积雪
                let dup = seen.iter().any(|s| {
                    (s.origin.x - wr.origin.x).abs() < 2.0
                        && (s.origin.y - wr.origin.y).abs() < 2.0
                        && (s.size.width - wr.size.width).abs() < 2.0
                        && (s.size.height - wr.size.height).abs() < 2.0
                });
                if dup {
                    continue;
                }

                let Some(host) = displays
                    .iter_mut()
                    .max_by(|a, b| {
                        overlap(&a.rect, &wr)
                            .partial_cmp(&overlap(&b.rect, &wr))
                            .unwrap_or(std::cmp::Ordering::Equal)
                    })
                else {
                    continue;
                };
                if overlap(&host.rect, &wr) <= 0.0 {
                    continue;
                }

                let mut local = host.local(&wr);
                // 顶边躲在菜单栏里（最大化 / 全屏）的窗口不承接积雪，
                // 但仍要交给前端作为遮挡物，避免雪线浮在它前面的窗口上
                local.pile = local.y >= 30.0
                    && !(local.w >= host.surface.width * 0.985
                        && local.h >= host.surface.height * 0.82);

                let id = cf_num(&dict, k_number)
                    .map(|n| format!("w{}", n as i64))
                    .unwrap_or_else(|| format!("w{:.0},{:.0}", local.x, local.y));
                local.id = id;
                seen.push(wr);
                host.surface.windows.push(local);
            }
        }

        if let Some(dock) = dock_rect() {
            if dock.size.width > 60.0 && dock.size.height > 16.0 {
                if let Some(host) = displays.iter_mut().max_by(|a, b| {
                    overlap(&a.rect, &dock)
                        .partial_cmp(&overlap(&b.rect, &dock))
                        .unwrap_or(std::cmp::Ordering::Equal)
                }) {
                    if overlap(&host.rect, &dock) > 0.0 && !dock_hidden_by_autohide(&dock) {
                        let mut local = host.local(&dock);
                        local.id = "dock".into();
                        host.surface.dock = Some(local);
                    }
                }
            }
        }

        SurfacesPayload {
            displays: displays.into_iter().map(|d| d.surface).collect(),
            diagnostics: Vec::new(),
        }
    }

    // CoreDockGetRect / CoreDockGetOrientationAndPinning 是 Dock 进程里的私有 C 函数，
    // 通过 dlsym 读取可以精确拿到 Dock 胶囊外框，且不需要辅助功能权限。
    fn dock_rect() -> Option<CGRect> {
        type RectFn = unsafe extern "C" fn(*mut CGRect);
        type OriFn = unsafe extern "C" fn(*mut i32, *mut i32);

        extern "C" {
            fn dlsym(handle: *mut c_void, symbol: *const c_char) -> *mut c_void;
        }

        const RTLD_DEFAULT: *mut c_void = -2isize as *mut c_void;

        unsafe {
            let sym = dlsym(RTLD_DEFAULT, CString::new("CoreDockGetRect").ok()?.as_ptr());
            let sym_ori = dlsym(
                RTLD_DEFAULT,
                CString::new("CoreDockGetOrientationAndPinning").ok()?.as_ptr(),
            );
            if sym.is_null() || sym_ori.is_null() {
                return None;
            }
            let get_rect: RectFn = std::mem::transmute(sym);
            let get_ori: OriFn = std::mem::transmute(sym_ori);
            let mut rect = CGRect::default();
            let (mut ori, mut pin) = (0i32, 0i32);
            get_rect(&mut rect);
            get_ori(&mut ori, &mut pin);
            // 只处理底部 Dock；左右两侧的 Dock 暂不铺雪
            if ori == 2 && rect.size.width > 60.0 && rect.size.height > 16.0 {
                Some(rect)
            } else {
                None
            }
        }
    }

    fn autohide_enabled() -> bool {
        extern "C" {
            fn CFPreferencesCopyAppValue(key: CFStringRef, app: CFStringRef) -> *const c_void;
        }
        let key = CFString::new("autohide");
        let app = CFString::new("com.apple.dock");
        let val = unsafe {
            CFPreferencesCopyAppValue(
                key.as_concrete_TypeRef(),
                app.as_concrete_TypeRef(),
            )
        };
        if val.is_null() {
            return false;
        }
        let ty = unsafe { CFType::wrap_under_create_rule(val) };
        ty.downcast::<CFBoolean>().map(bool::from).unwrap_or(false)
    }

    /// 自动隐藏的 Dock 在鼠标离开底部时不应显示积雪。
    fn dock_hidden_by_autohide(dock: &CGRect) -> bool {
        if !autohide_enabled() {
            return false;
        }
        let main = CGDisplay::main().bounds();
        let mouse: core_graphics::geometry::CGPoint =
            unsafe { msg_send![class!(NSEvent), mouseLocation] };
        // NSEvent 是左下原点，换算成左上原点
        let mouse_top_y = main.size.height - mouse.y;
        mouse_top_y < dock.origin.y - 96.0
    }
}

// ---------- Windows ----------

#[cfg(windows)]
mod win {
    use super::*;
    use std::ffi::c_void;
    use windows_sys::Win32::Foundation::{HWND, LPARAM, POINT, RECT};
    use windows_sys::Win32::Graphics::Dwm::{
        DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS,
    };
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetClassNameW, GetCursorPos, GetWindowLongW, GetWindowRect,
        GetWindowThreadProcessId, IsIconic, IsWindowVisible, GWL_EXSTYLE, WS_EX_TOOLWINDOW,
    };

    struct RawWin {
        hwnd: HWND,
        rect: RECT,
        class: String,
    }

    struct RawTaskbar {
        rect: RECT,
    }

    /// EnumWindows 的回调没有返回值可以带诊断信息，统一塞进这个 sink。
    #[derive(Default)]
    struct EnumSink {
        wins: Vec<RawWin>,
        bars: Vec<RawTaskbar>,
        diagnostics: Vec<String>,
    }

    impl EnumSink {
        fn skip(&mut self, hwnd: HWND, class: &str, reason: &str) {
            self.diagnostics.push(format!(
                "skip hwnd={} class={class} reason={reason}",
                hwnd as usize
            ));
        }
    }

    unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> i32 {
        let sink = &mut *(lparam as *mut EnumSink);
        let hwnd_id = hwnd as usize;

        let visible = IsWindowVisible(hwnd) != 0;
        let iconic = IsIconic(hwnd) != 0;
        let ex = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        let tool = ex & WS_EX_TOOLWINDOW != 0;
        let mut class_buf = [0u16; 96];
        let n = GetClassNameW(hwnd, class_buf.as_mut_ptr(), class_buf.len() as i32);
        let class = String::from_utf16_lossy(&class_buf[..n.max(0) as usize]);

        let mut cloaked: u32 = 0;
        let cloak_hr = DwmGetWindowAttribute(
            hwnd,
            DWMWA_CLOAKED as u32,
            &mut cloaked as *mut u32 as *mut c_void,
            std::mem::size_of::<u32>() as u32,
        );
        let is_cloaked = cloak_hr >= 0 && cloaked != 0;
        sink.diagnostics.push(format!(
            "win hwnd={hwnd_id} class={class} visible={} iconic={} tool={tool} cloaked={is_cloaked}",
            visible as u8, iconic as u8
        ));

        if !visible {
            sink.skip(hwnd, &class, "hidden");
            return 1;
        }
        if iconic {
            sink.skip(hwnd, &class, "minimized");
            return 1;
        }
        if tool {
            sink.skip(hwnd, &class, "toolwindow");
            return 1;
        }
        if is_cloaked {
            sink.skip(hwnd, &class, "cloaked");
            return 1;
        }
        if matches!(
            class.as_str(),
            "Progman"
                | "WorkerW"
                | "Shell_TrayWnd"
                | "Shell_SecondaryTrayWnd"
                | "Windows.UI.Core.CoreWindow"
                | "ApplicationManager_DesktopShellWindow"
        ) {
            sink.skip(hwnd, &class, "shell-class");
            return 1;
        }

        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == std::process::id() {
            sink.skip(hwnd, &class, "own-process");
            return 1;
        }

        let mut rect = RECT::default();
        let rect_hr = DwmGetWindowAttribute(
            hwnd,
            DWMWA_EXTENDED_FRAME_BOUNDS as u32,
            &mut rect as *mut RECT as *mut c_void,
            std::mem::size_of::<RECT>() as u32,
        );
        let source = if rect_hr < 0 {
            if GetWindowRect(hwnd, &mut rect) == 0 {
                sink.skip(hwnd, &class, "no-rect");
                return 1;
            }
            "GetWindowRect"
        } else {
            "DwmExtendedFrame"
        };
        sink.diagnostics.push(format!(
            "raw hwnd={hwnd_id} class={class} rect={},{},{},{} src={source} dwm_hr={rect_hr:#x}",
            rect.left, rect.top, rect.right, rect.bottom
        ));
        sink.wins.push(RawWin { hwnd, rect, class });
        1
    }

    unsafe extern "system" fn enum_taskbar(hwnd: HWND, lparam: LPARAM) -> i32 {
        let sink = &mut *(lparam as *mut EnumSink);
        if IsWindowVisible(hwnd) == 0 {
            return 1;
        }
        let mut class_buf = [0u16; 96];
        let n = GetClassNameW(hwnd, class_buf.as_mut_ptr(), class_buf.len() as i32);
        let class = String::from_utf16_lossy(&class_buf[..n.max(0) as usize]);
        if class != "Shell_TrayWnd" && class != "Shell_SecondaryTrayWnd" {
            return 1;
        }
        // 任务栏是 Shell 自己画的，GetWindowRect 比 DWM 扩展边框更可靠。
        let mut rect = RECT::default();
        if GetWindowRect(hwnd, &mut rect) == 0 {
            sink.diagnostics
                .push(format!("bar hwnd={} class={class} reason=no-rect", hwnd as usize));
            return 1;
        }
        if rect.right <= rect.left || rect.bottom <= rect.top {
            sink.diagnostics.push(format!(
                "bar hwnd={} class={class} reason=empty-rect rect={},{},{},{}",
                hwnd as usize, rect.left, rect.top, rect.right, rect.bottom
            ));
            return 1;
        }
        sink.diagnostics.push(format!(
            "bar hwnd={} class={class} rect={},{},{},{}",
            hwnd as usize, rect.left, rect.top, rect.right, rect.bottom
        ));
        sink.bars.push(RawTaskbar { rect });
        1
    }

    fn to_css(rect: &RECT, m: &MonitorBox) -> SurfaceRect {
        SurfaceRect {
            id: String::new(),
            x: (rect.left as f64 - m.x) / m.scale,
            y: (rect.top as f64 - m.y) / m.scale,
            w: (rect.right - rect.left) as f64 / m.scale,
            h: (rect.bottom - rect.top) as f64 / m.scale,
            pile: true,
        }
    }

    fn find_monitor<'a>(rect: &RECT, monitors: &'a [MonitorBox]) -> Option<&'a MonitorBox> {
        let cx = (rect.left + rect.right) as f64 / 2.0;
        let cy = (rect.top + rect.bottom) as f64 / 2.0;
        monitors
            .iter()
            .find(|m| cx >= m.x && cx < m.x + m.w && cy >= m.y && cy < m.y + m.h)
            .or_else(|| monitors.first())
    }

    pub fn collect(monitors: &[MonitorBox]) -> SurfacesPayload {
        if monitors.is_empty() {
            return SurfacesPayload::default();
        }
        let mut displays: Vec<DisplaySurfaces> = monitors
            .iter()
            .map(|m| DisplaySurfaces {
                x: m.x / m.scale,
                y: m.y / m.scale,
                width: m.w / m.scale,
                height: m.h / m.scale,
                windows: Vec::new(),
                dock: None,
            })
            .collect();

        let mut diagnostics: Vec<String> = Vec::new();
        for (i, m) in monitors.iter().enumerate() {
            diagnostics.push(format!(
                "mon{i} phys={},{} {}x{} scale={}",
                m.x, m.y, m.w, m.h, m.scale
            ));
        }

        let mut sink = EnumSink::default();
        unsafe {
            EnumWindows(Some(enum_proc), &mut sink as *mut EnumSink as LPARAM);
        }
        unsafe {
            EnumWindows(Some(enum_taskbar), &mut sink as *mut EnumSink as LPARAM);
        }
        let raw = sink.wins;
        let bars = sink.bars;
        diagnostics.extend(sink.diagnostics);

        let mut seen: Vec<RECT> = Vec::new();
        for w in &raw {
            let hwnd_id = w.hwnd as usize;
            let Some(host) = find_monitor(&w.rect, monitors) else {
                diagnostics.push(format!(
                    "reject hwnd={hwnd_id} class={} reason=no-monitor",
                    w.class
                ));
                continue;
            };
            let host_index = monitors
                .iter()
                .position(|m| std::ptr::eq(m, host))
                .unwrap_or(0);
            let mut css = to_css(&w.rect, host);
            if css.w < 90.0 || css.h < 50.0 {
                diagnostics.push(format!(
                    "reject hwnd={hwnd_id} class={} reason=too-small css={:.0},{:.0} {:.0}x{:.0}",
                    w.class, css.x, css.y, css.w, css.h
                ));
                continue;
            }
            let dup = seen.iter().any(|s| {
                (s.left as f64 - w.rect.left as f64).abs() < 2.0
                    && (s.top as f64 - w.rect.top as f64).abs() < 2.0
                    && (s.right as f64 - w.rect.right as f64).abs() < 2.0
                    && (s.bottom as f64 - w.rect.bottom as f64).abs() < 2.0
            });
            if dup {
                diagnostics.push(format!(
                    "reject hwnd={hwnd_id} class={} reason=duplicate-rect",
                    w.class
                ));
                continue;
            }
            let d = &mut displays[host_index];
            // Windows 的最大化窗口顶边就在 y≈0（DWM 还可能给出 -8），
            // 所以只在真正铺满整块屏幕时才排除；普通窗口和最大化窗口都积雪。
            let fullscreen = css.w >= d.width * 0.99 && css.h >= d.height * 0.99;
            css.pile = css.y >= -16.0 && !fullscreen;
            diagnostics.push(format!(
                "accept hwnd={hwnd_id} class={} mon={host_index} css={:.0},{:.0} {:.0}x{:.0} fullscreen={fullscreen} pile={}",
                w.class, css.x, css.y, css.w, css.h, css.pile
            ));
            css.id = format!("w{hwnd_id}");
            seen.push(w.rect);
            d.windows.push(css);
        }

        // 任务栏：主屏 Shell_TrayWnd + 副屏 Shell_SecondaryTrayWnd 都要采集。
        for bar in &bars {
            let Some(host) = find_monitor(&bar.rect, monitors) else {
                diagnostics.push("reject bar reason=no-monitor".into());
                continue;
            };
            let index = monitors
                .iter()
                .position(|m| std::ptr::eq(m, host))
                .unwrap_or(0);
            let bottom_aligned =
                (bar.rect.bottom as f64 - (host.y + host.h) as f64).abs() <= 4.0 * host.scale;
            let top_aligned =
                (bar.rect.top as f64 - host.y as f64).abs() <= 4.0 * host.scale;
            // 只把底部任务栏当作雪面；顶部 / 侧边任务栏不硬贴。
            let accepted = bottom_aligned && !top_aligned;
            diagnostics.push(format!(
                "bar mon={index} bottom={bottom_aligned} top={top_aligned} accepted={accepted}"
            ));
            if accepted {
                let mut css = to_css(&bar.rect, host);
                css.id = "dock".into();
                displays[index].dock = Some(css);
            }
        }

        // 没有可用底部任务栏的屏幕（顶部任务栏 / 自动隐藏 / 检测失败）：
        // 用屏幕底边作为虚拟雪面，保证人物、圣诞树和糖葫芦有落脚点。
        for (i, d) in displays.iter_mut().enumerate() {
            if d.dock.is_none() {
                diagnostics.push(format!("dock-fallback mon={i}"));
                d.dock = Some(SurfaceRect {
                    id: "dock".into(),
                    x: 0.0,
                    y: d.height,
                    w: d.width,
                    h: 0.0,
                    pile: true,
                });
            }
        }

        SurfacesPayload {
            displays,
            diagnostics,
        }
    }

    pub fn pointer_position(monitors: &[MonitorBox]) -> Option<PointerSample> {
        if monitors.is_empty() {
            return None;
        }
        let mut p = POINT { x: 0, y: 0 };
        if unsafe { GetCursorPos(&mut p) } == 0 {
            return None;
        }
        let down = unsafe {
            GetAsyncKeyState(VK_LBUTTON as i32) as u16 & 0x8000 != 0
        };
        let px = p.x as f64;
        let py = p.y as f64;
        let index = monitors
            .iter()
            .position(|m| px >= m.x && px < m.x + m.w && py >= m.y && py < m.y + m.h)
            .or_else(|| {
                // 指针落在显示器拼接空隙时，选中心最近的一块屏
                let mut best = 0usize;
                let mut best_d = f64::INFINITY;
                for (i, m) in monitors.iter().enumerate() {
                    let dx = px - (m.x + m.w / 2.0);
                    let dy = py - (m.y + m.h / 2.0);
                    let d = dx * dx + dy * dy;
                    if d < best_d {
                        best = i;
                        best_d = d;
                    }
                }
                Some(best)
            })?;
        let m = &monitors[index];
        Some(PointerSample {
            x: (px - m.x) / m.scale,
            y: (py - m.y) / m.scale,
            down,
            local: true,
            display: Some(index),
        })
    }
}


