import {
  acceptInvitationSchema,
  deleteOrgSchema,
  invitationTokenSchema,
  inviteSchema,
  updateMemberSchema,
  updateOrgSchema,
} from '@interior-studio/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { parse } from '../../http/errors';
import { Public, User } from '../../http/session.guard';
import { IdentityService, type SignedIn } from '../identity/identity.service';
import { InvitationsService } from './invitations.service';
import { OrgsService } from './orgs.service';

const id = (value: string) => parse(z.uuid(), value);

@Controller()
export class OrgsController {
  constructor(
    @Inject(OrgsService) private readonly orgs: OrgsService,
    @Inject(InvitationsService) private readonly invitations: InvitationsService,
    @Inject(IdentityService) private readonly identity: IdentityService,
  ) {}

  @Public()
  @Get('session')
  async session(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return { signedIn: (await this.identity.findSession(request, reply)) !== undefined };
  }

  @Get('me')
  me(@User() user: SignedIn) {
    return this.orgs.me(user);
  }

  @Patch('orgs/:orgId')
  @HttpCode(204)
  rename(@User() user: SignedIn, @Param('orgId') orgId: string, @Body() body: unknown) {
    return this.orgs.rename(user, id(orgId), parse(updateOrgSchema, body).name);
  }

  @Delete('orgs/:orgId')
  @HttpCode(204)
  remove(@User() user: SignedIn, @Param('orgId') orgId: string, @Body() body: unknown) {
    return this.orgs.remove(user, id(orgId), parse(deleteOrgSchema, body).confirmName);
  }

  @Get('orgs/:orgId/members')
  members(@User() user: SignedIn, @Param('orgId') orgId: string) {
    return this.orgs.members(user, id(orgId));
  }

  @Patch('orgs/:orgId/members/:userId')
  @HttpCode(204)
  updateMember(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
  ) {
    return this.orgs.updateMember(user, id(orgId), id(userId), parse(updateMemberSchema, body));
  }

  @Delete('orgs/:orgId/members/:userId')
  @HttpCode(204)
  removeMember(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('userId') userId: string,
  ) {
    return this.orgs.removeMember(user, id(orgId), id(userId));
  }

  @Post('orgs/:orgId/invitations')
  @HttpCode(204)
  invite(@User() user: SignedIn, @Param('orgId') orgId: string, @Body() body: unknown) {
    return this.invitations.invite(user, id(orgId), parse(inviteSchema, body));
  }

  @Delete('orgs/:orgId/invitations/:invitationId')
  @HttpCode(204)
  revoke(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('invitationId') invitationId: string,
  ) {
    return this.invitations.revoke(user, id(orgId), id(invitationId));
  }

  /** Als POST, damit der Schlüssel der Einladung nicht in Adressen und Protokollen landet. */
  @Public()
  @Post('invitations/preview')
  @HttpCode(200)
  preview(@Body() body: unknown) {
    return this.invitations.preview(parse(invitationTokenSchema, body).token);
  }

  @Public()
  @Post('invitations/accept')
  @HttpCode(204)
  async accept(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Body() body: unknown,
  ) {
    const input = parse(acceptInvitationSchema, body);
    await this.invitations.accept(await this.identity.findSession(request, reply), input);
  }
}
