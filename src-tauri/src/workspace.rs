//! The custom shell around the dictation engine: the app's own name and color,
//! the floating side panel, and sending text to the app the user was in.

use crate::settings::{self, PanelSide, PanelSpot, WindowView};
use crate::utils;
use log::{debug, warn};
use serde::{Deserialize, Serialize};
use specta::Type;
use std::sync::Mutex;
use tauri::{AppHandle, LogicalSize, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

/// Sizes in logical pixels; the frontend lays out to these.
const TOOLBAR_SIZE: (f64, f64) = (52.0, 236.0);
const PANEL_MIN_SIZE: (f64, f64) = (290.0, 340.0);
/// Between the panel and the screen's edge until the user moves it.
const PANEL_GAP: f64 = 12.0;
/// How the full window opens before the user has sized it.
const FULL_SIZE: (f64, f64) = (1040.0, 720.0);
const MAX_NAME_CHARS: usize = 22;

/// The full window's last bounds this run, to return to from the panel.
#[derive(Default)]
pub struct FullWindowBounds(Mutex<Option<(PhysicalPosition<i32>, PhysicalSize<u32>)>>);

#[derive(Clone, Debug, Serialize, Deserialize, Type, tauri_specta::Event)]
pub struct AppearanceChanged {
    pub app_name: String,
    pub accent_color: String,
}

/// Which app a dictation went to, recorded with its transcript.
pub const OWN_APP: &str = "~";

fn announce_appearance(app: &AppHandle, settings: &settings::AppSettings) {
    use tauri_specta::Event;
    let event = AppearanceChanged {
        app_name: settings.app_name.clone(),
        accent_color: settings.accent_color.clone(),
    };
    if let Err(e) = event.emit(app) {
        warn!("Failed to announce the new appearance: {e}");
    }
}

/// A usable app name: trimmed, one line, and never blank.
fn clean_name(name: &str) -> String {
    let name: String = name
        .trim()
        .chars()
        .filter(|c| !c.is_control())
        .take(MAX_NAME_CHARS)
        .collect();
    let name = name.trim();
    if name.is_empty() {
        settings::default_app_name()
    } else {
        name.to_string()
    }
}

fn is_hex_color(color: &str) -> bool {
    color
        .strip_prefix('#')
        .is_some_and(|hex| hex.len() == 6 && hex.chars().all(|c| c.is_ascii_hexdigit()))
}

#[tauri::command]
#[specta::specta]
pub fn change_app_name_setting(app: AppHandle, name: String) -> Result<(), String> {
    let mut settings = settings::get_settings(&app);
    settings.app_name = clean_name(&name);
    settings::write_settings(&app, settings.clone());
    if let Some(window) = app.get_webview_window("main") {
        window
            .set_title(&settings.app_name)
            .map_err(|e| e.to_string())?;
    }
    crate::tray::rebuild_tray_menu(&app);
    announce_appearance(&app, &settings);
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub fn change_accent_color_setting(app: AppHandle, color: String) -> Result<(), String> {
    if !is_hex_color(&color) {
        return Err(format!("Invalid color: {color}"));
    }
    let mut settings = settings::get_settings(&app);
    settings.accent_color = color;
    settings::write_settings(&app, settings.clone());
    announce_appearance(&app, &settings);
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub fn change_panel_side_setting(app: AppHandle, side: PanelSide) -> Result<(), String> {
    let mut settings = settings::get_settings(&app);
    settings.panel_side = side;
    // Back to the edge, wherever it was moved to.
    settings.panel_spot = None;
    settings::write_settings(&app, settings.clone());
    if settings.window_view != WindowView::Full {
        place_window(&app, settings.window_view)?;
    }
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub fn change_panel_on_top_setting(app: AppHandle, enabled: bool) -> Result<(), String> {
    let mut settings = settings::get_settings(&app);
    settings.panel_on_top = enabled;
    settings::write_settings(&app, settings.clone());
    if settings.window_view != WindowView::Full {
        if let Some(window) = app.get_webview_window("main") {
            window
                .set_always_on_top(enabled)
                .map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// Switches the main window between the docked panel, its slim rail and the
/// full window, and remembers the choice for the next launch.
#[tauri::command]
#[specta::specta]
pub fn set_window_view(app: AppHandle, view: WindowView) -> Result<(), String> {
    let mut settings = settings::get_settings(&app);
    if settings.window_view == WindowView::Full && view != WindowView::Full {
        remember_full_bounds(&app);
    }
    settings.window_view = view;
    settings::write_settings(&app, settings);
    place_window(&app, view)
}

/// Closes the main window the way its title bar would, which the panel hasn't.
#[tauri::command]
#[specta::specta]
pub fn close_main_window(app: AppHandle) -> Result<(), String> {
    match app.get_webview_window("main") {
        Some(window) => window.close().map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

fn remember_full_bounds(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    if window.is_maximized().unwrap_or(false) || window.is_minimized().unwrap_or(false) {
        return;
    }
    if let (Ok(position), Ok(size)) = (window.outer_position(), window.inner_size()) {
        *app.state::<FullWindowBounds>().0.lock().unwrap() = Some((position, size));
    }
}

/// Which part of a screen is free for windows.
#[derive(Clone, Copy)]
struct Area {
    position: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
    scale: f64,
}

impl Area {
    fn of(monitor: &tauri::Monitor) -> Self {
        let work_area = monitor.work_area();
        Self {
            position: work_area.position,
            size: work_area.size,
            scale: monitor.scale_factor(),
        }
    }

    fn right(&self) -> i32 {
        self.position.x + self.size.width as i32
    }

    fn bottom(&self) -> i32 {
        self.position.y + self.size.height as i32
    }

    fn contains(&self, spot: PanelSpot) -> bool {
        // Inclusive: a panel can sit flush against the right edge.
        (self.position.x..=self.right()).contains(&spot.x)
            && (self.position.y..self.bottom()).contains(&spot.y)
    }
}

/// The rectangle of the panel or its toolbar: where the user put it, or
/// halfway up the chosen side. Always wholly on the screen.
fn floating_bounds(
    area: Area,
    logical_size: (f64, f64),
    side: PanelSide,
    spot: Option<PanelSpot>,
) -> (PhysicalPosition<i32>, PhysicalSize<u32>) {
    let px = |logical: f64| (logical * area.scale).round() as u32;
    let width = px(logical_size.0).min(area.size.width);
    let height = px(logical_size.1).min(area.size.height);
    let gap = px(PANEL_GAP) as i32;
    let spot = spot.unwrap_or(PanelSpot {
        x: match side {
            PanelSide::Left => area.position.x + gap,
            PanelSide::Right => area.right() - gap,
        },
        y: area.position.y + ((area.size.height - height) / 2) as i32,
    });
    let x = match side {
        PanelSide::Left => spot.x,
        PanelSide::Right => spot.x - width as i32,
    };
    (
        PhysicalPosition::new(
            x.clamp(area.position.x, area.right() - width as i32),
            spot.y.clamp(area.position.y, area.bottom() - height as i32),
        ),
        PhysicalSize::new(width, height),
    )
}

/// The side and spot that bring a window back to where it was dropped.
fn spot_of(
    area: Area,
    position: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
) -> (PanelSide, PanelSpot) {
    let width = size.width as i32;
    let middle = area.position.x + area.size.width as i32 / 2;
    if position.x + width / 2 < middle {
        let spot = PanelSpot {
            x: position.x,
            y: position.y,
        };
        (PanelSide::Left, spot)
    } else {
        let spot = PanelSpot {
            x: position.x + width,
            y: position.y,
        };
        (PanelSide::Right, spot)
    }
}

/// Unlocks the panel or its toolbar for moving (and, for the panel, resizing),
/// or locks it again and remembers where it was left.
#[tauri::command]
#[specta::specta]
pub fn set_panel_arranging(app: AppHandle, arranging: bool) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or("The main window is missing")?;
    let mut settings = settings::get_settings(&app);
    let is_panel = settings.window_view == WindowView::Panel;
    if arranging {
        if is_panel {
            let min = LogicalSize::new(PANEL_MIN_SIZE.0, PANEL_MIN_SIZE.1);
            window
                .set_min_size(Some(min))
                .and_then(|()| window.set_resizable(true))
                .map_err(|e| e.to_string())?;
        }
        return Ok(());
    }

    let position = window.outer_position().map_err(|e| e.to_string())?;
    let size = window.inner_size().map_err(|e| e.to_string())?;
    if let Some(monitor) = window.current_monitor().map_err(|e| e.to_string())? {
        let area = Area::of(&monitor);
        let (side, spot) = spot_of(area, position, size);
        settings.panel_side = side;
        // Kept on the screen, so the spot is found again next time.
        settings.panel_spot = Some(PanelSpot {
            x: spot.x.clamp(area.position.x, area.right()),
            y: spot.y.clamp(area.position.y, area.bottom() - 1),
        });
        if is_panel {
            let size = size.to_logical::<f64>(area.scale);
            settings.panel_width = size.width.max(PANEL_MIN_SIZE.0);
            settings.panel_height = size.height.max(PANEL_MIN_SIZE.1);
        }
        settings::write_settings(&app, settings.clone());
    }
    place_window(&app, settings.window_view)
}

/// Puts the panel back at the side of the screen in its original size.
#[tauri::command]
#[specta::specta]
pub fn reset_panel_place(app: AppHandle) -> Result<(), String> {
    let mut settings = settings::get_settings(&app);
    settings.panel_spot = None;
    settings.panel_width = settings::default_panel_width();
    settings.panel_height = settings::default_panel_height();
    settings::write_settings(&app, settings.clone());
    place_window(&app, settings.window_view)
}

/// The full window's first rectangle: centered, and never past the work area.
fn centered_bounds(
    area_position: PhysicalPosition<i32>,
    area_size: PhysicalSize<u32>,
    scale: f64,
) -> (PhysicalPosition<i32>, PhysicalSize<u32>) {
    let size = LogicalSize::new(FULL_SIZE.0, FULL_SIZE.1).to_physical::<u32>(scale);
    let width = size.width.min(area_size.width);
    let height = size.height.min(area_size.height);
    (
        PhysicalPosition::new(
            area_position.x + ((area_size.width - width) / 2) as i32,
            area_position.y + ((area_size.height - height) / 2) as i32,
        ),
        PhysicalSize::new(width, height),
    )
}

/// Gives the main window the size, frame and place of `view`.
pub fn place_window(app: &AppHandle, view: WindowView) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or("The main window is missing")?;
    match view {
        WindowView::Full => place_full(app, &window),
        WindowView::Panel | WindowView::Slim => place_floating(app, &window, view),
    }
    .map_err(|e| e.to_string())
}

fn place_floating(app: &AppHandle, window: &WebviewWindow, view: WindowView) -> tauri::Result<()> {
    let settings = settings::get_settings(app);
    if window.is_maximized()? {
        window.unmaximize()?;
    }
    // The spot's own screen, unless that one has been unplugged.
    let mut spot = settings.panel_spot;
    let spot_area = spot.and_then(|spot| {
        let monitors = window.available_monitors().unwrap_or_default();
        monitors
            .iter()
            .map(Area::of)
            .find(|area| area.contains(spot))
    });
    if spot_area.is_none() {
        spot = None;
    }
    let area = match spot_area {
        Some(area) => area,
        None => match window.current_monitor()?.or(window.primary_monitor()?) {
            Some(monitor) => Area::of(&monitor),
            None => {
                warn!("No monitor to put the panel on");
                return Ok(());
            }
        },
    };
    let logical_size = match view {
        WindowView::Slim => TOOLBAR_SIZE,
        _ => (settings.panel_width, settings.panel_height),
    };
    let (position, size) = floating_bounds(area, logical_size, settings.panel_side, spot);
    // The full window's minimum is wider than the panel, so it goes first.
    window.set_min_size(None::<LogicalSize<f64>>)?;
    window.set_decorations(false)?;
    window.set_shadow(false)?;
    window.set_resizable(false)?;
    // Or dragging it to the top of the screen would maximize it.
    window.set_maximizable(false)?;
    set_bounds(window, position, size)?;
    window.set_always_on_top(settings.panel_on_top)
}

/// Moves and sizes in one step. Done separately, a window near a screen's edge
/// can sit mostly on the next monitor in between, and take on its scale.
#[cfg(target_os = "windows")]
fn set_bounds(
    window: &WebviewWindow,
    position: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
) -> tauri::Result<()> {
    use windows::Win32::UI::WindowsAndMessaging::{SetWindowPos, SWP_NOACTIVATE, SWP_NOZORDER};
    let hwnd = window.hwnd()?;
    // Twice: arriving on a monitor with another scale resizes the window.
    for _ in 0..2 {
        // SAFETY: the handle is the live main window's.
        let moved = unsafe {
            SetWindowPos(
                hwnd,
                None,
                position.x,
                position.y,
                size.width as i32,
                size.height as i32,
                SWP_NOZORDER | SWP_NOACTIVATE,
            )
        };
        moved.map_err(|e| tauri::Error::Io(std::io::Error::other(e)))?;
    }
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn set_bounds(
    window: &WebviewWindow,
    position: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
) -> tauri::Result<()> {
    window.set_position(position)?;
    window.set_size(size)
}

fn place_full(app: &AppHandle, window: &WebviewWindow) -> tauri::Result<()> {
    let (min_width, min_height) = utils::MAIN_WINDOW_SIZE;
    // Read before resizing: a panel growing from the screen's right edge would
    // mostly sit on the next monitor by the time it's centered.
    let monitor = window.current_monitor()?.or(window.primary_monitor()?);
    window.set_always_on_top(false)?;
    window.set_resizable(true)?;
    window.set_maximizable(true)?;
    window.set_shadow(true)?;
    window.set_decorations(true)?;
    let remembered = *app.state::<FullWindowBounds>().0.lock().unwrap();
    let bounds = remembered.or_else(|| {
        monitor.map(|monitor| {
            let area = monitor.work_area();
            centered_bounds(area.position, area.size, monitor.scale_factor())
        })
    });
    if let Some((position, size)) = bounds {
        // Moved first: crossing to a monitor with another scale resizes it.
        window.set_position(position)?;
        window.set_size(size)?;
    }
    window.set_min_size(Some(LogicalSize::new(min_width, min_height)))
}

/// Starts or stops a dictation from a button in the app's own window.
///
/// Pressing the button takes focus from the app being written in, so unless
/// the words belong in this window (`keep_focus`), focus goes back there first.
#[tauri::command]
#[specta::specta]
pub async fn toggle_dictation(app: AppHandle, keep_focus: bool) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !keep_focus {
            // With nowhere to go back to, the transcript is still saved.
            let _ = focus_previous_app();
        }
        crate::signal_handle::send_transcription_input(&app, "transcribe", "panel");
    })
    .await
    .map_err(|e| e.to_string())
}

/// Puts `text` into the app the user was in before this window. Returns false
/// when there is no app to put it in, or it doesn't accept input.
#[tauri::command]
#[specta::specta]
pub async fn insert_into_previous_app(app: AppHandle, text: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !focus_previous_app() {
            return Ok(false);
        }
        utils::insert(text, app).map(|outcome| outcome == utils::PasteOutcome::Pasted)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(not(target_os = "windows"))]
fn focus_previous_app() -> bool {
    false
}

/// The name of the focused app, or [`OWN_APP`] for this one.
#[cfg(not(target_os = "windows"))]
pub fn focused_app_name() -> Option<String> {
    None
}

#[cfg(target_os = "windows")]
use windows_focus::focus_previous_app;
#[cfg(target_os = "windows")]
pub use windows_focus::focused_app_name;

#[cfg(target_os = "windows")]
mod windows_focus {
    use super::{debug, OWN_APP};
    use std::path::Path;
    use std::time::{Duration, Instant};
    use windows::core::{w, BOOL, PCWSTR, PWSTR};
    use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM};
    use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
    use windows::Win32::Storage::FileSystem::{
        GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW,
    };
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetClassNameW, GetForegroundWindow, GetWindowLongPtrW, GetWindowTextLengthW,
        GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindowVisible, SetForegroundWindow,
        GWL_EXSTYLE, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST,
    };

    fn process_id(window: HWND) -> u32 {
        let mut id = 0u32;
        // SAFETY: a stale handle only makes this return 0.
        unsafe { GetWindowThreadProcessId(window, Some(&mut id)) };
        id
    }

    /// Whether the user could have been typing in `window`.
    fn is_app_window(window: HWND) -> bool {
        // SAFETY: read-only queries on a handle EnumWindows just returned.
        unsafe {
            if !IsWindowVisible(window).as_bool()
                || IsIconic(window).as_bool()
                || GetWindowTextLengthW(window) == 0
                || process_id(window) == std::process::id()
            {
                return false;
            }
            let style = GetWindowLongPtrW(window, GWL_EXSTYLE) as u32;
            // Topmost windows sort above everything, however long ago they
            // were used, so they say nothing about the last app.
            if style & (WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0 | WS_EX_TOPMOST.0) != 0 {
                return false;
            }
            // Suspended store apps stay "visible" but cloaked.
            let mut cloaked = 0u32;
            let _ = DwmGetWindowAttribute(
                window,
                DWMWA_CLOAKED,
                (&mut cloaked as *mut u32).cast(),
                std::mem::size_of::<u32>() as u32,
            );
            if cloaked != 0 {
                return false;
            }
            let mut class = [0u16; 64];
            let length = GetClassNameW(window, &mut class) as usize;
            // The desktop itself.
            String::from_utf16_lossy(&class[..length]) != "Progman"
        }
    }

    unsafe extern "system" fn first_app_window(window: HWND, found: LPARAM) -> BOOL {
        if is_app_window(window) {
            // SAFETY: `found` is the `HWND` in `previous_app_window`, alive
            // for the whole enumeration.
            unsafe { *(found.0 as *mut HWND) = window };
            return false.into();
        }
        true.into()
    }

    /// Windows lists windows front to back, so the first that isn't ours is
    /// the one last used.
    fn previous_app_window() -> Option<HWND> {
        let mut found = HWND::default();
        // SAFETY: see `first_app_window`. Stopping early reports an error.
        unsafe {
            let _ = EnumWindows(
                Some(first_app_window),
                LPARAM(&mut found as *mut HWND as isize),
            );
        }
        (!found.is_invalid()).then_some(found)
    }

    /// Hands focus back to the app the user was in. True once it has it.
    pub fn focus_previous_app() -> bool {
        // SAFETY: plain queries; handles are only compared.
        let foreground = unsafe { GetForegroundWindow() };
        if !foreground.is_invalid()
            && process_id(foreground) != std::process::id()
            && is_app_window(foreground)
        {
            return true;
        }
        let Some(window) = previous_app_window() else {
            debug!("No other app to return focus to");
            return false;
        };
        // SAFETY: a handle that went stale since makes this fail.
        unsafe {
            let _ = SetForegroundWindow(window);
        }
        let deadline = Instant::now() + Duration::from_millis(500);
        while Instant::now() < deadline {
            if unsafe { GetForegroundWindow() } == window {
                // Let the app give focus back to the field it was in.
                std::thread::sleep(Duration::from_millis(80));
                return true;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        debug!("The previous app didn't take focus");
        false
    }

    pub fn focused_app_name() -> Option<String> {
        // SAFETY: plain query.
        let window = unsafe { GetForegroundWindow() };
        if window.is_invalid() {
            return None;
        }
        let id = process_id(window);
        if id == std::process::id() {
            return Some(OWN_APP.to_string());
        }
        let path = process_path(id)?;
        let stem = Path::new(&path).file_stem()?.to_string_lossy().to_string();
        // Store apps all run inside this host; their window title is the name.
        if stem.eq_ignore_ascii_case("ApplicationFrameHost") {
            return window_title(window);
        }
        Some(file_description(&path).unwrap_or(stem))
    }

    fn window_title(window: HWND) -> Option<String> {
        let mut title = [0u16; 128];
        // SAFETY: the buffer's length is passed with it.
        let length = unsafe { GetWindowTextW(window, &mut title) } as usize;
        (length > 0).then(|| String::from_utf16_lossy(&title[..length]))
    }

    fn process_path(id: u32) -> Option<String> {
        let mut path = [0u16; 1024];
        let mut length = path.len() as u32;
        // SAFETY: the handle is closed below and the buffer length is passed.
        unsafe {
            let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, id).ok()?;
            let result = QueryFullProcessImageNameW(
                process,
                PROCESS_NAME_WIN32,
                PWSTR(path.as_mut_ptr()),
                &mut length,
            );
            let _ = CloseHandle(process);
            result.ok()?;
        }
        Some(String::from_utf16_lossy(&path[..length as usize]))
    }

    /// The name the app's maker gave it, such as "Google Chrome" for chrome.exe.
    fn file_description(path: &str) -> Option<String> {
        let path: Vec<u16> = path.encode_utf16().chain([0]).collect();
        let path = PCWSTR(path.as_ptr());
        // SAFETY: `data` outlives every pointer VerQueryValueW returns into it,
        // and each length is checked before the memory is read.
        unsafe {
            let size = GetFileVersionInfoSizeW(path, None);
            if size == 0 {
                return None;
            }
            let mut data = vec![0u8; size as usize];
            GetFileVersionInfoW(path, None, size, data.as_mut_ptr().cast()).ok()?;

            let mut value = std::ptr::null_mut();
            let mut length = 0u32;
            let found = VerQueryValueW(
                data.as_ptr().cast(),
                w!("\\VarFileInfo\\Translation"),
                &mut value,
                &mut length,
            );
            if !found.as_bool() || length < 4 {
                return None;
            }
            let [language, codepage] = std::ptr::read_unaligned(value.cast::<[u16; 2]>());

            let key: Vec<u16> =
                format!("\\StringFileInfo\\{language:04x}{codepage:04x}\\FileDescription")
                    .encode_utf16()
                    .chain([0])
                    .collect();
            let found = VerQueryValueW(
                data.as_ptr().cast(),
                PCWSTR(key.as_ptr()),
                &mut value,
                &mut length,
            );
            if !found.as_bool() || length == 0 {
                return None;
            }
            let text = std::slice::from_raw_parts(value.cast::<u16>(), length as usize);
            let text = String::from_utf16_lossy(text);
            let text = text.trim_end_matches('\0').trim();
            (!text.is_empty()).then(|| text.to_string())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_blank_name_falls_back_to_the_default() {
        assert_eq!(clean_name("  \n "), settings::default_app_name());
        assert_eq!(clean_name("  My Voice "), "My Voice");
        assert_eq!(clean_name(&"x".repeat(60)).len(), MAX_NAME_CHARS);
    }

    #[test]
    fn only_hex_colors_are_accepted() {
        assert!(is_hex_color("#4c8dff"));
        for bad in ["4c8dff", "#4c8", "#4c8dfg", "red;}", "#4c8dff0"] {
            assert!(!is_hex_color(bad), "{bad}");
        }
    }

    #[test]
    fn the_full_window_opens_centered_on_its_own_monitor() {
        let (position, size) = centered_bounds(
            PhysicalPosition::new(3440, 0),
            PhysicalSize::new(1920, 1080),
            1.0,
        );
        assert_eq!(position, PhysicalPosition::new(3880, 180));
        assert_eq!(size, PhysicalSize::new(1040, 720));
    }

    const SCREEN: Area = Area {
        position: PhysicalPosition::new(1000, 0),
        size: PhysicalSize::new(2000, 1000),
        scale: 1.0,
    };

    #[test]
    fn the_panel_floats_halfway_up_its_side() {
        let (position, size) = floating_bounds(SCREEN, (300.0, 500.0), PanelSide::Right, None);
        assert_eq!(position, PhysicalPosition::new(2688, 250));
        assert_eq!(size, PhysicalSize::new(300, 500));
        let (position, _) = floating_bounds(SCREEN, (300.0, 500.0), PanelSide::Left, None);
        assert_eq!(position, PhysicalPosition::new(1012, 250));
    }

    #[test]
    fn the_panel_scales_on_a_second_monitor() {
        // To the left at 150%, with a 60px taskbar.
        let area = Area {
            position: PhysicalPosition::new(-2560, 0),
            size: PhysicalSize::new(2560, 1380),
            scale: 1.5,
        };
        let (position, size) = floating_bounds(area, (320.0, 520.0), PanelSide::Right, None);
        assert_eq!(size, PhysicalSize::new(480, 780));
        assert_eq!(position, PhysicalPosition::new(-498, 300));
    }

    #[test]
    fn a_moved_panel_returns_to_where_it_was_dropped() {
        let size = PhysicalSize::new(300, 500);
        for x in [1100, 2500] {
            let dropped = PhysicalPosition::new(x, 40);
            let (side, spot) = spot_of(SCREEN, dropped, size);
            let (position, _) = floating_bounds(SCREEN, (300.0, 500.0), side, Some(spot));
            assert_eq!(position, dropped);
        }
    }

    #[test]
    fn the_toolbar_keeps_the_panels_outer_corner() {
        let spot = Some(PanelSpot { x: 2900, y: 40 });
        let (position, size) = floating_bounds(SCREEN, TOOLBAR_SIZE, PanelSide::Right, spot);
        assert_eq!(position.x + size.width as i32, 2900);
        assert_eq!(position.y, 40);
    }

    #[test]
    fn the_panel_never_leaves_the_screen() {
        let spot = Some(PanelSpot { x: 3000, y: 900 });
        let (position, _) = floating_bounds(SCREEN, (300.0, 500.0), PanelSide::Right, spot);
        assert_eq!(position, PhysicalPosition::new(2700, 500));
    }
}
