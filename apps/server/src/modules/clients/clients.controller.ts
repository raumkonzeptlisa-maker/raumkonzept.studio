import {
  createClientSchema,
  deleteClientSchema,
  updateClientSchema,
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
} from '@nestjs/common';
import { z } from 'zod';
import { parse } from '../../http/errors';
import { User } from '../../http/session.guard';
import type { SignedIn } from '../identity/identity.service';
import { ClientsService } from './clients.service';

const id = (value: string) => parse(z.uuid(), value);

@Controller('orgs/:orgId/clients')
export class ClientsController {
  constructor(@Inject(ClientsService) private readonly clients: ClientsService) {}

  @Get()
  async list(@User() user: SignedIn, @Param('orgId') orgId: string) {
    return { clients: await this.clients.list(user, id(orgId)) };
  }

  @Post()
  @HttpCode(204)
  create(@User() user: SignedIn, @Param('orgId') orgId: string, @Body() body: unknown) {
    return this.clients.create(user, id(orgId), parse(createClientSchema, body));
  }

  @Patch(':clientId')
  @HttpCode(204)
  update(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('clientId') clientId: string,
    @Body() body: unknown,
  ) {
    return this.clients.update(user, id(orgId), id(clientId), parse(updateClientSchema, body));
  }

  @Delete(':clientId')
  @HttpCode(204)
  remove(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('clientId') clientId: string,
    @Body() body: unknown,
  ) {
    const { version } = parse(deleteClientSchema, body);
    return this.clients.remove(user, id(orgId), id(clientId), version);
  }
}
