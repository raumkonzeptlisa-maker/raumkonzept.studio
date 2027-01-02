#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(target_os = "macos")]
mod menu;
mod save;
#[cfg(feature = "selbsttest")]
mod selbsttest;
mod server;

/// Poly Haven verlangt, dass Anfragen den Namen der App erkennen lassen. Unter Windows steht er in
/// der mitgeschickten Herkunft. WebKit schickt von einer Programmadresse aus keine, darum steht er
/// auf dem Mac hinter der üblichen Kennung des Programmfensters.
#[cfg(target_os = "macos")]
fn with_app_name(mut context: tauri::Context) -> tauri::Context {
    const USER_AGENT: &str = concat!(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) ",
        "INTERIOR-STUDIO/",
        env!("CARGO_PKG_VERSION")
    );
    for window in &mut context.config_mut().app.windows {
        window.user_agent = Some(USER_AGENT.into());
    }
    context
}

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

    let context = tauri::generate_context!();
    #[cfg(target_os = "macos")]
    let context = with_app_name(context);

    builder
        .run(context)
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
