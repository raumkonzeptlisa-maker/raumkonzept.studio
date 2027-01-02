import { invoke } from '@tauri-apps/api/core';
import { IS_DESKTOP } from './desktop';

export interface ServerResponse {
  status: number;
  text: string;
}

/** Ein Inhalt als Bytes oder, wenn der Server ablehnt, seine Antwort. */
export type ContentResponse = { content: Blob } | ServerResponse;

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/**
 * Schickt eine Anfrage an den Server. Schlägt fehl, wenn er nicht erreichbar ist.
 * Die Sitzung hält im Browser ein geschütztes Cookie, in der Desktop-App der Rust-Teil.
 */
export async function callServer(
  method: Method,
  path: string,
  body?: object,
): Promise<ServerResponse> {
  if (IS_DESKTOP) {
    const content = method === 'GET' ? null : JSON.stringify(body ?? {});
    return invoke<ServerResponse>('server_request', { method, path, body: content });
  }
  const response = await fetch(`/api/${path}`, {
    method,
    ...(method === 'GET'
      ? {}
      : {
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body ?? {}),
        }),
  });
  return { status: response.status, text: await response.text() };
}

const BINARY = 'application/octet-stream';

export async function uploadContent(path: string, content: Blob): Promise<ServerResponse> {
  if (IS_DESKTOP) {
    const bytes = await content.arrayBuffer();
    return invoke<ServerResponse>('server_upload', bytes, { headers: { path } });
  }
  const response = await fetch(`/api/${path}`, {
    method: 'PUT',
    headers: { 'content-type': BINARY },
    // Ohne eigene Art, sonst gälte die der Datei.
    body: new Blob([content], { type: BINARY }),
  });
  return { status: response.status, text: await response.text() };
}

/** Ein Bild hinter einem Link für Auftraggeber. Solche Links öffnen sich immer im Browser. */
export async function downloadShared(token: string, sha256: string): Promise<Blob | undefined> {
  const response = await fetch('/api/shared/file', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token, sha256 }),
  });
  return response.ok ? response.blob() : undefined;
}

export async function downloadContent(path: string): Promise<ContentResponse> {
  if (IS_DESKTOP) {
    // Bytes kommen roh an, eine Ablehnung als Antwort in Textform.
    const result = await invoke<ArrayBuffer | ServerResponse>('server_download', { path });
    return result instanceof ArrayBuffer ? { content: new Blob([result]) } : result;
  }
  const response = await fetch(`/api/${path}`);
  const binary = response.headers.get('content-type')?.startsWith(BINARY);
  return response.ok && binary
    ? { content: await response.blob() }
    : { status: response.status, text: await response.text() };
}
