import type { ErrorCode } from '@interior-studio/contracts';
import { Catch, HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import type { z } from 'zod';
import { logError } from '../log';

const STATUS: Record<ErrorCode, number> = {
  'invalid-input': 400,
  'not-signed-in': 401,
  'invalid-credentials': 401,
  'invalid-code': 401,
  'sign-in-expired': 401,
  'sign-in-required': 401,
  forbidden: 403,
  'second-factor-required': 403,
  'not-found': 404,
  'invitation-invalid': 404,
  'share-invalid': 404,
  'reset-invalid': 404,
  'last-owner': 409,
  'already-member': 409,
  'name-mismatch': 409,
  conflict: 409,
  'content-missing': 409,
  'catalog-empty': 409,
  'assistant-off': 409,
  'assistant-limit': 409,
  'assistant-refused': 422,
  'assistant-failed': 502,
  'too-many-requests': 429,
  internal: 500,
};

/** Eine erwartete Ablehnung. Alles andere gilt als Fehler des Servers. */
export class AppError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
    this.name = 'AppError';
  }
}

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError('invalid-input');
  return result.data;
}

function codeOf(error: unknown): ErrorCode {
  if (error instanceof AppError) return error.code;
  // Ablehnungen von NestJS und Fastify, zum Beispiel unbekannte Adresse oder ungültiges JSON.
  const status =
    error instanceof HttpException
      ? error.getStatus()
      : (error as { statusCode?: number }).statusCode;
  if (status === 404) return 'not-found';
  return status && status >= 400 && status < 500 ? 'invalid-input' : 'internal';
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const code = codeOf(error);
    if (code === 'internal') logError('Anfrage fehlgeschlagen', error);
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    void reply.status(STATUS[code]).send({ error: code });
  }
}
