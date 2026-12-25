// Flow Browser Rust core entry — UNVERIFIED scaffold.
// Measured 2026-12-25: rustc 1.98.1 + cargo present on this machine.
// cargo check fails: missing pkg-config and glib-2.0 headers
// (libwebkit2gtk-4.1-dev / gtk-3-dev). No sudo available to install.
// Kernel/Broker/SQLite land in a later slice behind oracle tests.
// This entry only opens the shell window; do not claim a binary.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Flow Browser");
}
