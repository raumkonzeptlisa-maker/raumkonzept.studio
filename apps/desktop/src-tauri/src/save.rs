use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Error, ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

/// Begonnene Dateien. Große Dateien kommen in Teilstücken, damit sie nie ganz im Speicher liegen.
#[derive(Default)]
pub struct Saves(Mutex<(u32, HashMap<u32, Pending>)>);

impl Saves {
    fn lock(&self) -> MutexGuard<'_, (u32, HashMap<u32, Pending>)> {
        self.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

/// Beginnt eine Datei an einem Ort, den die Person im Dialog des Systems wählt. Die Oberfläche
/// kann keinen Pfad vorgeben. Liefert nichts, wenn der Dialog abgebrochen wurde.
#[tauri::command]
pub async fn save_begin(
    app: AppHandle,
    saves: State<'_, Saves>,
    name: String,
) -> Result<Option<u32>, String> {
    let kind = file_kind(&name).ok_or("type")?;
    let Some(path) = choose_path(&app, &name, kind) else {
        return Ok(None);
    };
    let pending = Pending::create(&path).map_err(|error| error_code(&error))?;
    let mut saves = saves.lock();
    saves.0 += 1;
    let id = saves.0;
    saves.1.insert(id, pending);
    Ok(Some(id))
}

/// Hängt ein Teilstück an. Scheitert das, bleibt nichts von der Datei liegen.
#[tauri::command]
pub async fn save_chunk(saves: State<'_, Saves>, request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Inhalt fehlt".into());
    };
    let id = request
        .headers()
        .get("save-id")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse().ok())
        .ok_or("Kennung fehlt")?;
    let mut pending = saves.lock().1.remove(&id).ok_or("Datei nicht begonnen")?;
    pending.file.write_all(bytes).map_err(|error| error_code(&error))?;
    saves.lock().1.insert(id, pending);
    Ok(())
}

/// Erst jetzt erscheint die Datei unter ihrem Namen. Ohne `complete` wird sie verworfen.
#[tauri::command]
pub async fn save_end(saves: State<'_, Saves>, id: u32, complete: bool) -> Result<(), String> {
    let pending = saves.lock().1.remove(&id);
    match pending {
        Some(pending) if complete => pending.finish().map_err(|error| error_code(&error)),
        None if complete => Err("Datei nicht begonnen".into()),
        _ => Ok(()),
    }
}

fn choose_path(app: &AppHandle, name: &str, (kind, extension): (&str, &str)) -> Option<PathBuf> {
    #[cfg(feature = "selbsttest")]
    if let Some(folder) = crate::selbsttest::ordner_ohne_dialog() {
        return Some(folder.join(name));
    }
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

/// Dieselbe Liste wie in `packages/core/src/files.ts`, ein Test vergleicht beide. Programme und
/// Skripte stehen bewusst nicht darin.
const FILES: &str = "pdf jpg jpeg png webp gif heic heif tif tiff bmp docx xlsx pptx doc xls ppt odt \
     ods odp txt csv dxf dwg skp ifc glb zip";

/// Bezeichnung und Endung für den Dialog. Andere Arten speichert die App nicht.
fn file_kind(name: &str) -> Option<(&'static str, &str)> {
    let extension = Path::new(name).extension()?.to_str()?;
    match extension {
        "istudio" => Some(("INTERIOR STUDIO", extension)),
        "json" => Some(("JSON", extension)),
        "ics" => Some(("Kalender", extension)),
        // Gibt die App aus, nimmt sie aber nicht als Datei ins Projekt auf.
        "step" | "stl" | "usdz" => Some(("3D-Modell", extension)),
        _ => FILES
            .split_whitespace()
            .any(|known| known.eq_ignore_ascii_case(extension))
            .then_some(("Datei", extension)),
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
struct Pending {
    file: File,
    temporary: Leftover,
    path: PathBuf,
}

impl Pending {
    fn create(path: &Path) -> std::io::Result<Self> {
        let mut temporary = path.as_os_str().to_owned();
        temporary.push(".teil");
        let temporary = PathBuf::from(temporary);
        let file = File::create(&temporary)?;
        Ok(Self { file, temporary: Leftover(temporary), path: path.to_owned() })
    }

    fn finish(self) -> std::io::Result<()> {
        let Self { file, temporary, path } = self;
        file.sync_all()?;
        // Windows benennt keine offene Datei um.
        drop(file);
        fs::rename(&temporary.0, path)
    }
}

/// Räumt die halbe Datei weg. Nach dem Umbenennen gibt es sie nicht mehr.
struct Leftover(PathBuf);

impl Drop for Leftover {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

#[cfg(test)]
mod tests {
    use super::{FILES, Pending, error_code, file_kind};
    use std::fs;
    use std::io::{Error, ErrorKind, Write};

    #[test]
    fn waehlt_die_dateiart_nach_dem_namen() {
        assert_eq!(file_kind("2027-001 Küche.istudio").unwrap().1, "istudio");
        assert_eq!(file_kind("Kim Beispiel.json").unwrap().0, "JSON");
        assert_eq!(file_kind("Aufmaß.v2.PDF"), Some(("Datei", "PDF")));
        for model in ["Schrank.step", "Schrank.stl", "Schrank.usdz"] {
            assert_eq!(file_kind(model).unwrap().0, "3D-Modell", "{model}");
        }
        for refused in ["programm.exe", "skript.command", "seite.html", "ohne", ".pdf"] {
            assert_eq!(file_kind(refused), None, "{refused}");
        }
        assert_eq!(FILES.split_whitespace().count(), 28);
    }

    #[test]
    fn ersetzt_eine_datei_erst_am_ende_und_laesst_nichts_liegen() {
        let folder = std::env::temp_dir().join(format!("istudio-{}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        let path = folder.join("Küche.istudio");
        fs::write(&path, b"ein langer alter Inhalt").unwrap();

        let mut aborted = Pending::create(&path).unwrap();
        aborted.file.write_all(b"halb").unwrap();
        drop(aborted);
        assert_eq!(fs::read(&path).unwrap(), b"ein langer alter Inhalt");
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);

        let mut pending = Pending::create(&path).unwrap();
        pending.file.write_all(b"ne").unwrap();
        pending.file.write_all(b"u").unwrap();
        pending.finish().unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"neu");
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1);

        let missing = Pending::create(&folder.join("fehlt/x.istudio")).err().unwrap();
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
