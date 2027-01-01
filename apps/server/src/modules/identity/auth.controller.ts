import {
  changePasswordSchema,
  codeSchema,
  currentPasswordSchema,
  requestResetSchema,
  resetPasswordSchema,
  signInSchema,
  type SecondFactorSetup,
} from '@interior-studio/contracts';
import { Body, Controller, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { parse } from '../../http/errors';
import { Public } from '../../http/session.guard';
import { IdentityService } from './identity.service';

/**
 * Alle erreichbaren Adressen der Anmeldung. Weitere Adressen der Bibliothek sind nicht offen.
 * Keine Antwort enthält einen Sitzungsschlüssel.
 */
@Controller('auth')
export class AuthController {
  constructor(@Inject(IdentityService) private readonly identity: IdentityService) {}

  @Public()
  @Post('sign-in')
  @HttpCode(200)
  async signIn(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body() body: unknown,
  ) {
    const result = await this.identity.call(
      request,
      reply,
      'sign-in/email',
      parse(signInSchema, body),
    );
    return { secondFactor: result.twoFactorRedirect === true };
  }

  /** Zweiter Schritt der Anmeldung oder, wenn schon angemeldet, Abschluss der Einrichtung. */
  @Public()
  @Post('second-factor/verify')
  @HttpCode(204)
  async verify(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body() body: unknown,
  ) {
    await this.identity.call(request, reply, 'two-factor/verify-totp', parse(codeSchema, body));
  }

  @Public()
  @Post('second-factor/verify-backup')
  @HttpCode(204)
  async verifyBackup(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body() body: unknown,
  ) {
    await this.identity.call(
      request,
      reply,
      'two-factor/verify-backup-code',
      parse(codeSchema, body),
    );
  }

  @Post('second-factor/enable')
  @HttpCode(200)
  async enable(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body() body: unknown,
  ): Promise<SecondFactorSetup> {
    const { password } = parse(currentPasswordSchema, body);
    const result = await this.identity.call(request, reply, 'two-factor/enable', {
      password,
      method: 'totp',
    });
    return { totpUri: result.totpURI as string, backupCodes: result.backupCodes as string[] };
  }

  /** Auch für den Wechsel auf ein neues Gerät. Bis zur neuen Einrichtung fehlt der Studiozugang. */
  @Post('second-factor/disable')
  @HttpCode(204)
  async disable(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body() body: unknown,
  ) {
    await this.identity.call(
      request,
      reply,
      'two-factor/disable',
      parse(currentPasswordSchema, body),
    );
  }

  @Post('second-factor/backup-codes')
  @HttpCode(200)
  async backupCodes(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body() body: unknown,
  ) {
    const result = await this.identity.call(
      request,
      reply,
      'two-factor/generate-backup-codes',
      parse(currentPasswordSchema, body),
    );
    return { backupCodes: result.backupCodes as string[] };
  }

  @Public()
  @Post('request-password-reset')
  @HttpCode(204)
  async requestReset(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body() body: unknown,
  ) {
    const input = parse(requestResetSchema, body);
    await this.identity.call(request, reply, 'request-password-reset', input);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(204)
  async resetPassword(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body() body: unknown,
  ) {
    await this.identity.call(request, reply, 'reset-password', parse(resetPasswordSchema, body));
  }

  /** Beendet zugleich alle anderen Sitzungen. */
  @Post('change-password')
  @HttpCode(204)
  async changePassword(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body() body: unknown,
  ) {
    await this.identity.call(request, reply, 'change-password', {
      ...parse(changePasswordSchema, body),
      revokeOtherSessions: true,
    });
  }

  @Post('sign-out')
  @HttpCode(204)
  async signOut(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    await this.identity.call(request, reply, 'sign-out');
  }

  @Post('sign-out-others')
  @HttpCode(204)
  async signOutOthers(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    await this.identity.call(request, reply, 'revoke-other-sessions');
  }
}
