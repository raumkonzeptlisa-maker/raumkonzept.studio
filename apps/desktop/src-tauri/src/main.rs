#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(target_os = "macos")]
mod menu;
mod save;
#[cfg(feature = "selbsttest")]
mod selbsttest;
mod server;

fn main() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(server::Session::default())
        .manage(save::Saves::default());

    #[cfg(target_os = "macos")]
    let builder = builder.menu(menu::create).on_menu_event(menu::on_event);

    #[cfg(not(feature = "selbsttest"))]
    let builder = builder.invoke_handler(tauri::generate_handler![
        save::save_begin,
        save::save_chunk,
        save::save_end,
        server::server_request,
        server::server_upload,
        server::server_download,
        set_menu_state
    ]);
    #[cfg(feature = "selbsttest")]
    let builder = selbsttest::install(builder);

    builder
        .run(tauri::generate_context!())
        .expect("INTERIOR STUDIO konnte nicht starten");
}

/// Die Oberfläche meldet, ob es etwas zum Zurücknehmen oder Wiederholen gibt. Unter Windows hat das
/// Programm kein Menü, dort stehen beide Befehle nur in der Werkzeugleiste.
#[tauri::command]
fn set_menu_state(app: tauri::AppHandle, undo: bool, redo: bool) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    menu::set_state(&app, undo, redo)?;
    #[cfg(not(target_os = "macos"))]
    let _ = (app, undo, redo);
    Ok(())
}
