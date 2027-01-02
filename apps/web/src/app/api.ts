import { errorSchema, type ErrorCode } from '@interior-studio/contracts';
import {
  callServer,
  downloadContent,
  uploadContent,
  type Method,
  type ServerResponse,
} from '@/platform/server';
import { API_ERRORS } from './texts';

/** Der Text ist für die Oberfläche bestimmt, der Schlüssel für den Code. */
export class ApiError extends Error {
  constructor(readonly code: ErrorCode | 'offline') {
    super(API_ERRORS[code]);
    this.name = 'ApiError';
  }
}

interface Schema<T> {
  safeParse: (value: unknown) => { success: true; data: T } | { success: false };
}

function json(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Deutet die Antwort. Alles, was nicht vom eigenen Server stammt, zählt als nicht erreichbar. */
export function readResponse<T>({ status, text }: ServerResponse, schema?: Schema<T>): T {
  if (status === 204 && !schema) return undefined as T;
  const value = json(text);
  const failure = errorSchema.safeParse(value);
  if (failure.success) throw new ApiError(failure.data.error);
  const result = status === 200 ? schema?.safeParse(value) : undefined;
  if (!result?.success) throw new ApiError('offline');
  return result.data;
}

async function send<T>(
  method: Method,
  path: string,
  body?: object,
  schema?: Schema<T>,
): Promise<T> {
  return readResponse(await reach(callServer(method, path, body)), schema);
}

/** Jeder Abbruch der Verbindung heißt für die App dasselbe. */
const reach = <T>(request: Promise<T>): Promise<T> =>
  request.catch(() => {
    throw new ApiError('offline');
  });

export const api = {
  get: <T>(path: string, schema: Schema<T>) => send('GET', path, undefined, schema),
  ask: <T>(path: string, body: object, schema: Schema<T>) => send('POST', path, body, schema),
  post: (path: string, body?: object) => send<void>('POST', path, body),
  put: (path: string, body: object) => send<void>('PUT', path, body),
  patch: (path: string, body: object) => send<void>('PATCH', path, body),
  remove: (path: string, body?: object) => send<void>('DELETE', path, body),
  upload: async (path: string, content: Blob) =>
    readResponse<void>(await reach(uploadContent(path, content))),
  download: async (path: string): Promise<Blob> => {
    const response = await reach(downloadContent(path));
    return 'content' in response ? response.content : readResponse<Blob>(response);
  },
};
