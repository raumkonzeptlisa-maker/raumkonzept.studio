//! Prüft die App im echten Programmfenster, gesteuert von `selbsttest/run.js`.
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;

use tauri::plugin::{Builder as PluginBuilder, TauriPlugin};
use tauri::{AppHandle, Builder, WebviewWindow, Wry};

pub fn install(builder: Builder<Wry>) -> Builder<Wry> {
    builder.plugin(script()).invoke_handler(tauri::generate_handler![
        crate::save::save_begin,
        crate::save::save_chunk,
        crate::save::save_end,
        crate::server::server_request,
        crate::server::server_upload,
        crate::server::server_download,
        crate::set_menu_state,
        melden,
        beenden,
        fenster_schliessen,
        ordner_setzen,
        datei_lesen,
        #[cfg(target_os = "macos")]
        macos::menue,
        #[cfg(target_os = "macos")]
        macos::taste,
        #[cfg(target_os = "macos")]
        macos::dialog_abbrechen
    ])
}

fn script() -> TauriPlugin<Wry> {
    let schritt = std::env::var("SELBSTTEST_SCHRITT").unwrap_or_default();
    let datei = std::env::var_os("SELBSTTEST_SKRIPT").expect("SELBSTTEST_SKRIPT fehlt");
    let ablauf = std::fs::read_to_string(datei).expect("Ablauf nicht lesbar");
    let zugang = std::env::var("SELBSTTEST_ZUGANG").unwrap_or_else(|_| "{}".into());
    PluginBuilder::new("selbsttest")
        .js_init_script(format!(
            "window.SELBSTTEST_SCHRITT = {schritt:?};\nwindow.SELBSTTEST_ZUGANG = {zugang};\n{ablauf}"
        ))
        .build()
}

/// Unterordner für den nächsten Export und ob dabei der echte Dialog erscheinen soll.
static ZIEL: Mutex<(String, bool)> = Mutex::new((String::new(), false));

fn ordner() -> PathBuf {
    PathBuf::from(std::env::var_os("SELBSTTEST_ORDNER").expect("SELBSTTEST_ORDNER fehlt"))
}

pub fn dialog_ordner() -> PathBuf {
    ordner().join(&ZIEL.lock().unwrap().0)
}

pub fn ordner_ohne_dialog() -> Option<PathBuf> {
    let mit_dialog = ZIEL.lock().unwrap().1;
    (!mit_dialog).then(dialog_ordner)
}

#[tauri::command]
fn ordner_setzen(name: String, mit_dialog: bool) {
    *ZIEL.lock().unwrap() = (name, mit_dialog);
}

/// Die einzige Datei im Zielordner.
#[tauri::command]
fn datei_lesen() -> Result<tauri::ipc::Response, String> {
    let lies = || -> std::io::Result<Vec<u8>> {
        let eintrag = std::fs::read_dir(dialog_ordner())?
            .next()
            .ok_or(std::io::ErrorKind::NotFound)??;
        std::fs::read(eintrag.path())
    };
    lies()
        .map(tauri::ipc::Response::new)
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn melden(text: String) {
    println!("{text}");
    let _ = std::io::stdout().flush();
}

#[tauri::command]
fn beenden(app: AppHandle, code: i32) {
    app.exit(code);
}

/// Löst dasselbe Ereignis aus wie der Schließen-Knopf.
#[tauri::command]
fn fenster_schliessen(window: WebviewWindow) {
    let _ = window.close();
}

/// Bedient Menü, Tastatur und Dialog über das System statt über die Seite.
#[cfg(target_os = "macos")]
mod macos {
    use std::sync::mpsc::channel;

    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    use objc2_foundation::{NSArray, NSPoint, NSString};
    use tauri::{AppHandle, WebviewWindow};

    fn auf_hauptfaden<T: Send + 'static>(
        app: &AppHandle,
        aufgabe: impl FnOnce() -> T + Send + 'static,
    ) -> Result<T, String> {
        let (sender, empfaenger) = channel();
        app.run_on_main_thread(move || {
            let _ = sender.send(aufgabe());
        })
        .map_err(|error| error.to_string())?;
        empfaenger.recv().map_err(|error| error.to_string())
    }

    fn programm() -> Retained<AnyObject> {
        // SAFETY: `sharedApplication` gibt es immer, aufgerufen wird nur auf dem Hauptfaden.
        unsafe { msg_send![class!(NSApplication), sharedApplication] }
    }

    /// Wählt einen Menüeintrag, sofern er nicht ausgegraut ist. Liefert, ob er wählbar war.
    #[tauri::command]
    pub async fn menue(
        app: AppHandle,
        menue: String,
        eintrag: String,
        nur_pruefen: bool,
    ) -> Result<bool, String> {
        auf_hauptfaden(&app, move || {
            // SAFETY: öffentliche Methoden von NSMenu und NSMenuItem auf dem Hauptfaden.
            unsafe {
                let haupt: Option<Retained<AnyObject>> = msg_send![&programm(), mainMenu];
                let punkt: Option<Retained<AnyObject>> = msg_send![
                    &haupt.ok_or("kein Menü")?,
                    itemWithTitle: &*NSString::from_str(&menue)
                ];
                let unter: Option<Retained<AnyObject>> =
                    msg_send![&punkt.ok_or("Menü fehlt")?, submenu];
                let unter = unter.ok_or("Untermenü fehlt")?;
                let index: isize =
                    msg_send![&unter, indexOfItemWithTitle: &*NSString::from_str(&eintrag)];
                if index < 0 {
                    return Err("Eintrag fehlt");
                }
                let ziel: Retained<AnyObject> = msg_send![&unter, itemAtIndex: index];
                let waehlbar: bool = msg_send![&ziel, isEnabled];
                if waehlbar && !nur_pruefen {
                    let _: () = msg_send![&unter, performActionForItemAtIndex: index];
                }
                Ok(waehlbar)
            }
        })?
        .map_err(String::from)
    }

    /// Stellt Cmd+Zeichen in die Ereignisschlange des Programms, wie es die Tastatur tut.
    #[tauri::command]
    pub async fn taste(
        app: AppHandle,
        window: WebviewWindow,
        zeichen: String,
        code: u16,
        umschalt: bool,
    ) -> Result<(), String> {
        window.set_focus().map_err(|error| error.to_string())?;
        auf_hauptfaden(&app, move || {
            let text = NSString::from_str(&zeichen);
            let tasten: usize = (1 << 20) | if umschalt { 1 << 17 } else { 0 };
            // SAFETY: öffentliche Methode von NSApplication auf dem Hauptfaden.
            let fenster: Option<Retained<AnyObject>> =
                unsafe { msg_send![&programm(), keyWindow] };
            let fenster = fenster.ok_or("Fenster ist nicht aktiv")?;
            druecke(&fenster, &text, tasten, code)
        })?
        .map_err(|error: &str| error.to_string())
    }

    fn druecke(
        fenster: &AnyObject,
        text: &NSString,
        tasten: usize,
        code: u16,
    ) -> Result<(), &'static str> {
        // SAFETY: öffentliche Methoden von NSEvent und NSApplication auf dem Hauptfaden.
        unsafe {
            let nummer: isize = msg_send![fenster, windowNumber];
            for art in [10usize, 11] {
                let ereignis: Option<Retained<AnyObject>> = msg_send![
                    class!(NSEvent),
                    keyEventWithType: art,
                    location: NSPoint::new(0.0, 0.0),
                    modifierFlags: tasten,
                    timestamp: 0.0f64,
                    windowNumber: nummer,
                    context: std::ptr::null::<AnyObject>(),
                    characters: text,
                    charactersIgnoringModifiers: text,
                    isARepeat: false,
                    keyCode: code
                ];
                let ereignis = ereignis.ok_or("kein Ereignis")?;
                let _: () = msg_send![&programm(), postEvent: &*ereignis, atStart: false];
            }
        }
        Ok(())
    }

    /// Der sichtbare Sichern-Dialog, falls es einen gibt.
    fn offener_dialog() -> Option<Retained<AnyObject>> {
        // SAFETY: öffentliche Methoden von NSApplication und NSWindow auf dem Hauptfaden.
        unsafe {
            let fenster: Retained<NSArray<AnyObject>> = msg_send![&programm(), windows];
            fenster.to_vec().into_iter().find(|eines| {
                let dialog: bool = msg_send![eines, isKindOfClass: class!(NSSavePanel)];
                let sichtbar: bool = msg_send![eines, isVisible];
                dialog && sichtbar
            })
        }
    }

    /// Wartet auf den Sichern-Dialog und bricht ihn ab. „Sichern“ lässt macOS Programme nicht
    /// auslösen, das bleibt eine Prüfung von Hand.
    #[tauri::command]
    pub async fn dialog_abbrechen(app: AppHandle) -> Result<(), String> {
        for _ in 0..50 {
            std::thread::sleep(std::time::Duration::from_millis(200));
            let gefunden = auf_hauptfaden(&app, || {
                let dialog = offener_dialog();
                if let Some(dialog) = &dialog {
                    // SAFETY: Aktion des Knopfs „Abbrechen“ von NSSavePanel.
                    let _: () = unsafe { msg_send![dialog, cancel: std::ptr::null::<AnyObject>()] };
                }
                dialog.is_some()
            })?;
            if gefunden {
                return Ok(());
            }
        }
        Err("Der Dialog ist nicht erschienen".into())
    }
}
