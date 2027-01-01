//! Das Programmmenü auf dem Mac.
use tauri::menu::{Menu, MenuEvent, MenuItem, MenuItemBuilder, SubmenuBuilder};
use tauri::{AppHandle, Emitter, Manager, Result, Wry};

const NAME: &str = "INTERIOR STUDIO";
const QUIT: &str = "quit";
// Kennungen der Befehle in `commands.ts`.
const UNDO: &str = "undo";
const REDO: &str = "redo";

struct ProjectItems {
    undo: MenuItem<Wry>,
    redo: MenuItem<Wry>,
}

/// Kopieren und Einsetzen müssen im Menü stehen, sonst wirken ihre Kürzel auf dem Mac nicht.
pub fn create(app: &AppHandle) -> Result<Menu<Wry>> {
    let quit = MenuItemBuilder::with_id(QUIT, format!("{NAME} beenden"))
        .accelerator("Cmd+Q")
        .build(app)?;
    let undo = MenuItemBuilder::with_id(UNDO, "Rückgängig")
        .accelerator("Cmd+Z")
        .enabled(false)
        .build(app)?;
    let redo = MenuItemBuilder::with_id(REDO, "Wiederholen")
        .accelerator("Shift+Cmd+Z")
        .enabled(false)
        .build(app)?;
    let program = SubmenuBuilder::new(app, NAME)
        .about_with_text(format!("Über {NAME}"), None)
        .separator()
        .hide_with_text(format!("{NAME} ausblenden"))
        .hide_others_with_text("Andere ausblenden")
        .separator()
        .item(&quit)
        .build()?;
    let edit = SubmenuBuilder::new(app, "Bearbeiten")
        .items(&[&undo, &redo])
        .separator()
        .cut_with_text("Ausschneiden")
        .copy_with_text("Kopieren")
        .paste_with_text("Einsetzen")
        .select_all_with_text("Alles auswählen")
        .build()?;
    let window = SubmenuBuilder::new(app, "Fenster")
        .minimize_with_text("Im Dock ablegen")
        .fullscreen_with_text("Vollbild")
        .build()?;
    app.manage(ProjectItems { undo, redo });
    Menu::with_items(app, &[&program, &edit, &window])
}

pub fn on_event(app: &AppHandle, event: MenuEvent) {
    match event.id().as_ref() {
        // Schließt wie der rote Knopf, damit die Oberfläche vorher speichern oder nachfragen kann.
        // Der eingebaute Menüpunkt würde das Programm sofort beenden.
        QUIT => {
            for window in app.webview_windows().values() {
                let _ = window.close();
            }
        }
        id @ (UNDO | REDO) => {
            let _ = app.emit("menu", id);
        }
        _ => {}
    }
}

pub fn set_state(app: &AppHandle, undo: bool, redo: bool) -> Result<()> {
    if let Some(items) = app.try_state::<ProjectItems>() {
        items.undo.set_enabled(undo)?;
        items.redo.set_enabled(redo)?;
    }
    Ok(())
}
