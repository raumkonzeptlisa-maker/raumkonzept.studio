use std::fs::{self, File};
use std::io::{Error, ErrorKind, Write};
use std::path::{Path, PathBuf};

use percent_encoding::percent_decode_str;
use tauri::AppHandle;
use tauri::ipc::{InvokeBody, Request};
use tauri_plugin_dialog::DialogExt;

/// Speichert eine Datei an einem Ort, den die Person im Dialog des Systems wählt. Die Oberfläche
/// kann keinen Pfad vorgeben. Liefert `false`, wenn der Dialog abgebrochen wurde.
#[tauri::command]
pub async fn save_file(app: AppHandle, request: Request<'_>) -> Result<bool, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Inhalt fehlt".into());
    };
    let name = request
        .headers()
        .get("file-name")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| percent_decode_str(value).decode_utf8().ok())
        .ok_or("Dateiname fehlt")?;
    let Some(path) = choose_path(&app, &name) else {
        return Ok(false);
    };
    write_whole(&path, bytes).map_err(|error| error_code(&error))?;
    Ok(true)
}

fn choose_path(app: &AppHandle, name: &str) -> Option<PathBuf> {
    #[cfg(feature = "selbsttest")]
    if let Some(folder) = crate::selbsttest::ordner_ohne_dialog() {
        return Some(folder.join(name));
    }
    let (kind, extension) = file_kind(name);
    let dialog = app
        .dialog()
        .file()
        .set_file_name(name)
        .add_filter(kind, &[extension]);
    #[cfg(feature = "selbsttest")]
    let dialog = dialog.set_directory(crate::selbsttest::dialog_ordner());
    dialog
        .blocking_save_file()
        .and_then(|path| path.into_path().ok())
}

/// Projekte, oder die Auskunft über einen Kunden. Anderes speichert die App nicht.
fn file_kind(name: &str) -> (&'static str, &'static str) {
    if name.ends_with(".json") {
        ("JSON", "json")
    } else {
        ("INTERIOR STUDIO", "istudio")
    }
}

/// Schlüssel für die Oberfläche. Die Texte dazu stehen in `texts.ts`.
fn error_code(error: &Error) -> String {
    match error.kind() {
        ErrorKind::PermissionDenied | ErrorKind::ReadOnlyFilesystem => "denied".into(),
        ErrorKind::NotFound | ErrorKind::NotADirectory => "not-found".into(),
        ErrorKind::StorageFull | ErrorKind::QuotaExceeded => "full".into(),
        other => format!("{other:?}"),
    }
}

/// Schreibt zuerst daneben und tauscht dann aus. Ein Abbruch lässt eine vorhandene Datei heil.
fn write_whole(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let mut temporary = path.as_os_str().to_owned();
    temporary.push(".teil");
    let temporary = PathBuf::from(temporary);
    let result = File::create(&temporary)
        .and_then(|mut file| {
            file.write_all(bytes)?;
            file.sync_all()
        })
        .and_then(|()| fs::rename(&temporary, path));
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::{error_code, file_kind, write_whole};
    use std::fs;
    use std::io::{Error, ErrorKind};

    #[test]
    fn waehlt_die_dateiart_nach_dem_namen() {
        assert_eq!(file_kind("2027-001 Küche.istudio").1, "istudio");
        assert_eq!(file_kind("Kim Beispiel.json").1, "json");
        assert_eq!(file_kind("programm.exe").1, "istudio");
    }

    #[test]
    fn ersetzt_eine_datei_vollstaendig_und_laesst_nichts_liegen() {
        let folder = std::env::temp_dir().join(format!("istudio-{}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        let path = folder.join("Küche.istudio");
        write_whole(&path, b"ein langer alter Inhalt").unwrap();
        write_whole(&path, b"neu").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"neu");
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);
        let missing = write_whole(&folder.join("fehlt/x.istudio"), b"x").unwrap_err();
        assert_eq!(error_code(&missing), "not-found");
    }

    #[test]
    fn nennt_den_grund_als_schluessel() {
        assert_eq!(error_code(&ErrorKind::PermissionDenied.into()), "denied");
        assert_eq!(error_code(&ErrorKind::StorageFull.into()), "full");
        assert_eq!(error_code(&Error::other("x")), "Other");
        // So meldet das System selbst einen vollen Datenträger.
        let full = if cfg!(windows) { 112 } else { 28 };
        assert_eq!(error_code(&Error::from_raw_os_error(full)), "full");
    }
}
