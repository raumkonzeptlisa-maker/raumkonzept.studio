import { errorSchema, type ErrorCode } from '@interior-studio/contracts';
import { callServer, type Method, type ServerResponse } from '@/platform/server';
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
  const response = await callServer(method, path, body).catch(() => {
    throw new ApiError('offline');
  });
  return readResponse(response, schema);
}

export const api = {
  get: <T>(path: string, schema: Schema<T>) => send('GET', path, undefined, schema),
  ask: <T>(path: string, body: object, schema: Schema<T>) => send('POST', path, body, schema),
  post: (path: string, body?: object) => send<void>('POST', path, body),
  patch: (path: string, body: object) => send<void>('PATCH', path, body),
  remove: (path: string, body?: object) => send<void>('DELETE', path, body),
};
