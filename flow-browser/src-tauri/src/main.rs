// Flow Browser Rust core entry — UNVERIFIED scaffold, not compiled
// (rustc/cargo absent on build machine 2026-12-17). Kernel/Broker/SQLite
// land in the next slice behind oracle tests; this entry only opens the
// shell window so the structure is honest, not a claimed binary.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Flow Browser");
}
