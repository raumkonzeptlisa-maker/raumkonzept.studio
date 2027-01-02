//! Verbindung zum Server. Der Sitzungsschlüssel bleibt hier und im Schlüsselspeicher des Systems,
//! die Oberfläche bekommt ihn nie zu sehen.
use std::collections::BTreeMap;
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use keyring::v1::{Entry, Error as KeyringError};
use serde::Serialize;
use tauri::ipc::{self, IpcResponse};
use tauri::{AppHandle, Manager};
use ureq::http::{HeaderMap, Method, Request, header};
use ureq::tls::{RootCerts, TlsConfig, TlsProvider};

/// Steht beim Bauen fest. Die Oberfläche kann keine andere Adresse vorgeben. Fehlt sie, zeigt die
/// App nichts, was ein Konto braucht.
const SERVER: Option<&str> = option_env!("ISTUDIO_SERVER_URL");
const SESSION: &str = "session_token";
const BINARY: &str = "application/octet-stream";
const TIMEOUT: Duration = Duration::from_secs(30);
/// Ein großer Inhalt braucht auf einer langsamen Leitung Minuten.
const CONTENT_TIMEOUT: Duration = Duration::from_secs(600);
/// Etwas mehr, als der Server je Inhalt annimmt.
const ANSWER_LIMIT: u64 = 32 * 1024 * 1024;

/// Nur `session_token` überdauert das Beenden. Der Rest gilt für eine laufende Anmeldung.
#[derive(Default)]
struct Cookies(BTreeMap<String, String>);

impl Cookies {
    fn header(&self) -> String {
        let pairs: Vec<_> = self.0.iter().map(|(name, value)| format!("{name}={value}")).collect();
        pairs.join("; ")
    }

    fn session(&self) -> Option<String> {
        let (name, value) = self.0.iter().find(|(name, _)| name.ends_with(SESSION))?;
        Some(format!("{name}={value}"))
    }

    fn restore(stored: &str) -> Self {
        let pair = stored.split_once('=').map(|(name, value)| (name.into(), value.into()));
        Self(pair.into_iter().collect())
    }

    fn update(&mut self, headers: &HeaderMap) {
        for line in headers.get_all(header::SET_COOKIE) {
            let Ok(line) = line.to_str() else { continue };
            let mut parts = line.split(';').map(str::trim);
            let Some((name, value)) = parts.next().and_then(|pair| pair.split_once('=')) else {
                continue;
            };
            if value.is_empty() || parts.any(|part| part.eq_ignore_ascii_case("max-age=0")) {
                self.0.remove(name);
            } else {
                self.0.insert(name.into(), value.into());
            }
        }
    }
}

/// Erst die erste Anfrage liest den Schlüsselspeicher.
#[derive(Default)]
pub struct Session(Mutex<Option<Cookies>>);

impl Session {
    fn lock(&self) -> MutexGuard<'_, Option<Cookies>> {
        self.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

#[derive(Serialize)]
pub struct Response {
    status: u16,
    text: String,
}

/// Fehler sind nur Schlüssel für die Oberfläche: Sie kennt „nicht erreichbar“, mehr braucht sie nicht.
#[tauri::command]
pub async fn server_request(
    app: AppHandle,
    method: String,
    path: String,
    body: Option<String>,
) -> Result<Response, String> {
    let server = SERVER.ok_or("no-server")?;
    let url = address(server, &path).ok_or("invalid-path")?;
    let method: Method = method.parse().map_err(|_| "invalid-method")?;
    tauri::async_runtime::spawn_blocking(move || {
        let body = body.map(String::into_bytes);
        exchange(&app, server, method, &url, body, "application/json")?.into_text()
    })
    .await
    .map_err(|error| error.to_string())?
}

/// Schickt einen Inhalt aus einem Projekt. Die Bytes kommen roh, der Pfad in der Kopfzeile.
#[tauri::command]
pub async fn server_upload(app: AppHandle, request: ipc::Request<'_>) -> Result<Response, String> {
    let ipc::InvokeBody::Raw(content) = request.body() else {
        return Err("invalid-request".into());
    };
    let path = request.headers().get("path").and_then(|path| path.to_str().ok());
    let server = SERVER.ok_or("no-server")?;
    let url = path.and_then(|path| address(server, path)).ok_or("invalid-path")?;
    let content = content.clone();
    tauri::async_runtime::spawn_blocking(move || {
        exchange(&app, server, Method::PUT, &url, Some(content), BINARY)?.into_text()
    })
    .await
    .map_err(|error| error.to_string())?
}

/// Liefert den Inhalt als rohe Bytes. Lehnt der Server ab, kommt seine Antwort als Text.
#[tauri::command]
pub async fn server_download(app: AppHandle, path: String) -> Result<ipc::Response, String> {
    let server = SERVER.ok_or("no-server")?;
    let url = address(server, &path).ok_or("invalid-path")?;
    tauri::async_runtime::spawn_blocking(move || {
        let answer = exchange(&app, server, Method::GET, &url, None, BINARY)?;
        if answer.status == 200 && answer.binary {
            return Ok(ipc::Response::new(answer.content));
        }
        let refusal = answer.into_text()?.body().map_err(|error| error.to_string())?;
        Ok(ipc::Response::new(refusal))
    })
    .await
    .map_err(|error| error.to_string())?
}

/// Lässt nur die Form der eigenen Adressen zu, damit keine Anfrage woanders landet.
fn address(server: &str, path: &str) -> Option<String> {
    let allowed = |char: char| char.is_ascii_alphanumeric() || char == '-' || char == '/';
    let local = ["http://localhost:", "http://127.0.0.1:"];
    let secure = server.starts_with("https://") || local.iter().any(|start| server.starts_with(start));
    (secure && !path.is_empty() && path.chars().all(allowed)).then(|| format!("{server}/api/{path}"))
}

struct Answer {
    status: u16,
    binary: bool,
    content: Vec<u8>,
}

impl Answer {
    fn into_text(self) -> Result<Response, String> {
        let text = String::from_utf8(self.content).map_err(|_| "unreachable")?;
        Ok(Response { status: self.status, text })
    }
}

fn exchange(
    app: &AppHandle,
    server: &str,
    method: Method,
    url: &str,
    body: Option<Vec<u8>>,
    content_type: &str,
) -> Result<Answer, String> {
    let session = app.state::<Session>();
    let entry = Entry::new(&app.config().identifier, server);
    let cookies = session
        .lock()
        .get_or_insert_with(|| {
            let stored = entry.as_ref().ok().and_then(|entry| entry.get_password().ok());
            stored.map(|stored| Cookies::restore(&stored)).unwrap_or_default()
        })
        .header();

    let request = Request::builder()
        .method(method)
        .uri(url)
        .header(header::ORIGIN, server)
        .header(header::COOKIE, cookies)
        .header(header::USER_AGENT, concat!("INTERIOR STUDIO ", env!("CARGO_PKG_VERSION")))
        .header(header::CONTENT_TYPE, content_type);
    let agent = agent(if content_type == BINARY { CONTENT_TIMEOUT } else { TIMEOUT });
    let result = match body {
        Some(body) => request.body(body).map(|request| {
            // Auch DELETE trägt hier einen Inhalt.
            agent.run(agent.configure_request(request).allow_non_standard_methods(true).build())
        }),
        None => request.body(()).map(|request| agent.run(request)),
    };
    let mut response =
        result.map_err(|_| "invalid-request")?.map_err(|_| String::from("unreachable"))?;

    let mut guard = session.lock();
    let cookies = guard.get_or_insert_default();
    let before = cookies.session();
    cookies.update(response.headers());
    let after = cookies.session();
    if before != after
        && let Ok(entry) = entry
    {
        store(&entry, after.as_deref());
    }
    drop(guard);
    let status = response.status().as_u16();
    let kind = response.headers().get(header::CONTENT_TYPE);
    let binary = kind.is_some_and(|kind| kind.as_bytes().starts_with(BINARY.as_bytes()));
    let content = response
        .body_mut()
        .with_config()
        .limit(ANSWER_LIMIT)
        .read_to_vec()
        .map_err(|_| "unreachable")?;
    Ok(Answer { status, binary, content })
}

fn agent(timeout: Duration) -> ureq::Agent {
    let tls = TlsConfig::builder()
        .provider(TlsProvider::NativeTls)
        .root_certs(RootCerts::PlatformVerifier)
        .build();
    ureq::Agent::config_builder()
        .tls_config(tls)
        .timeout_global(Some(timeout))
        // Eine Umleitung könnte den Sitzungsschlüssel an einen fremden Server tragen.
        .max_redirects(0)
        .http_status_as_error(false)
        .build()
        .into()
}

/// Verweigert das System den Schlüsselspeicher, gilt die Anmeldung nur bis zum Beenden.
fn store(entry: &Entry, session: Option<&str>) {
    let result = match session {
        Some(session) => entry.set_password(session),
        None => match entry.delete_credential() {
            Err(KeyringError::NoEntry) => Ok(()),
            other => other,
        },
    };
    if let Err(error) = result {
        eprintln!("Schlüsselspeicher: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::{Cookies, address};
    use ureq::http::{HeaderMap, HeaderValue, header::SET_COOKIE};

    fn headers(lines: &[&'static str]) -> HeaderMap {
        let mut headers = HeaderMap::new();
        for line in lines {
            headers.append(SET_COOKIE, HeaderValue::from_static(line));
        }
        headers
    }

    #[test]
    fn merkt_sich_cookies_und_bewahrt_nur_die_sitzung_auf() {
        let mut cookies = Cookies::default();
        cookies.update(&headers(&[
            "__Secure-istudio.session_token=abc%2E1=; Max-Age=604800; Path=/; HttpOnly",
            "__Secure-istudio.two_factor=zwei; Max-Age=600; Path=/",
        ]));
        assert_eq!(
            cookies.header(),
            "__Secure-istudio.session_token=abc%2E1=; __Secure-istudio.two_factor=zwei"
        );
        let stored = cookies.session().unwrap();
        assert_eq!(Cookies::restore(&stored).header(), "__Secure-istudio.session_token=abc%2E1=");
    }

    #[test]
    fn vergisst_geloeschte_cookies() {
        let mut cookies = Cookies::restore("istudio.session_token=abc");
        cookies.update(&headers(&["istudio.session_token=; Max-Age=0; Path=/"]));
        assert_eq!(cookies.session(), None);
        assert_eq!(cookies.header(), "");
    }

    #[test]
    fn baut_nur_adressen_des_eigenen_servers() {
        let server = "https://studio.example";
        assert_eq!(
            address(server, "orgs/0a-1/members").unwrap(),
            "https://studio.example/api/orgs/0a-1/members"
        );
        for path in ["", "../x", "a?b=c", "a#b", "a@b", "a:b", "a\\b", "a%2fb", "a b"] {
            assert_eq!(address(server, path), None, "{path}");
        }
        assert_eq!(address("http://studio.example", "me"), None);
        assert!(address("http://localhost:4180", "me").is_some());
        assert_eq!(address("http://localhost.fremd.example", "me"), None);
    }
}
