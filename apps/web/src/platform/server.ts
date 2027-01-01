import { invoke } from '@tauri-apps/api/core';
import { IS_DESKTOP } from './desktop';

export interface ServerResponse {
  status: number;
  text: string;
}

export type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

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
