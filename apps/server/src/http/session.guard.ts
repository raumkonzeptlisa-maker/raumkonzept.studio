import {
  createParamDecorator,
  Inject,
  Injectable,
  SetMetadata,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { CONFIG } from '../tokens';
import type { Config } from '../config';
import { IdentityService, type SignedIn } from '../modules/identity/identity.service';
import { AppError } from './errors';

const PUBLIC = 'public';
/** Ohne Anmeldung erreichbar. `tests/routes.test.ts` führt die vollständige Liste. */
export const Public = () => SetMetadata(PUBLIC, true);

type WithUser = FastifyRequest & { signedIn?: SignedIn };

/** Gilt für jede Adresse: Ohne Anmeldung keine Antwort, außer sie ist ausdrücklich öffentlich. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<WithUser>();
    // Schutz davor, dass eine fremde Seite im Namen der angemeldeten Person etwas auslöst.
    if (request.method !== 'GET' && request.headers.origin !== this.config.PUBLIC_URL) {
      throw new AppError('forbidden');
    }
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    const reply = context.switchToHttp().getResponse<FastifyReply>();
    request.signedIn = await this.identity.requireSession(request, reply);
    return true;
  }
}

/** Die angemeldete Person. Nur auf Adressen ohne `@Public()` verwendbar. */
export const User = createParamDecorator((_: unknown, context: ExecutionContext): SignedIn => {
  const { signedIn } = context.switchToHttp().getRequest<WithUser>();
  if (!signedIn) throw new AppError('not-signed-in');
  return signedIn;
});
