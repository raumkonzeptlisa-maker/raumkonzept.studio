import {
  answerShareSchema,
  createShareSchema,
  openShareSchema,
  renewShareSchema,
  shareFileSchema,
} from '@interior-studio/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  StreamableFile,
} from '@nestjs/common';
import { z } from 'zod';
import { parse } from '../../http/errors';
import { Public, User } from '../../http/session.guard';
import type { SignedIn } from '../identity/identity.service';
import { SharesService } from './shares.service';

const id = (value: string) => parse(z.uuid(), value);

@Controller('orgs/:orgId')
export class SharesController {
  constructor(@Inject(SharesService) private readonly shares: SharesService) {}

  @Get('projects/:projectId/shares')
  async list(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
  ) {
    return { shares: await this.shares.list(user, id(orgId), id(projectId)) };
  }

  @Post('projects/:projectId/shares')
  @HttpCode(200)
  async create(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @Body() body: unknown,
  ) {
    const input = parse(createShareSchema, body);
    return { link: await this.shares.create(user, id(orgId), id(projectId), input) };
  }

  @Post('shares/:shareId/link')
  @HttpCode(200)
  async renew(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('shareId') shareId: string,
    @Body() body: unknown,
  ) {
    const { days } = parse(renewShareSchema, body);
    return { link: await this.shares.renew(user, id(orgId), id(shareId), days) };
  }

  @Delete('shares/:shareId')
  @HttpCode(204)
  revoke(@User() user: SignedIn, @Param('orgId') orgId: string, @Param('shareId') shareId: string) {
    return this.shares.revoke(user, id(orgId), id(shareId));
  }
}

/** Für Auftraggeber ohne Konto. Immer als POST, damit der Schlüssel in keinem Protokoll landet. */
@Public()
@Controller('shared')
export class SharedController {
  constructor(@Inject(SharesService) private readonly shares: SharesService) {}

  @Post('open')
  @HttpCode(200)
  open(@Body() body: unknown) {
    return this.shares.open(parse(openShareSchema, body).token);
  }

  @Post('file')
  @HttpCode(200)
  async file(@Body() body: unknown) {
    const { token, sha256 } = parse(shareFileSchema, body);
    const stream = await this.shares.file(token, sha256);
    return new StreamableFile(stream, { type: 'application/octet-stream' });
  }

  @Post('answer')
  @HttpCode(204)
  answer(@Body() body: unknown) {
    return this.shares.answer(parse(answerShareSchema, body));
  }
}
