import {
  archiveRecordSchema,
  deleteEntrySchema,
  findRecordsSchema,
  saveRecordsSchema,
} from '@interior-studio/contracts';
import { RECORD_KINDS } from '@interior-studio/core';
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
  Put,
} from '@nestjs/common';
import { z } from 'zod';
import { parse } from '../../http/errors';
import { User } from '../../http/session.guard';
import type { SignedIn } from '../identity/identity.service';
import { RecordsService } from './records.service';

const id = (value: string) => parse(z.uuid(), value);
const kindOf = (value: string) => parse(z.enum(RECORD_KINDS), value);

@Controller('orgs/:orgId/records/:kind')
export class RecordsController {
  constructor(@Inject(RecordsService) private readonly records: RecordsService) {}

  /** Eine Suche, aber als POST: Suchworte und Kennungen gehören nicht in Adressen. */
  @Post('find')
  @HttpCode(200)
  find(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('kind') kind: string,
    @Body() body: unknown,
  ) {
    return this.records.find(user, id(orgId), kindOf(kind), parse(findRecordsSchema, body));
  }

  @Get('categories')
  async categories(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('kind') kind: string,
  ) {
    return { categories: await this.records.categories(user, id(orgId), kindOf(kind)) };
  }

  @Put()
  @HttpCode(204)
  save(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('kind') name: string,
    @Body() body: unknown,
  ) {
    const kind = kindOf(name);
    const { records } = parse(saveRecordsSchema(kind), body);
    return this.records.save(user, id(orgId), kind, records);
  }

  @Patch(':recordId')
  @HttpCode(204)
  archive(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('kind') kind: string,
    @Param('recordId') record: string,
    @Body() body: unknown,
  ) {
    const { version, archived } = parse(archiveRecordSchema, body);
    return this.records.archive(user, id(orgId), kindOf(kind), id(record), version, archived);
  }

  @Delete(':recordId')
  @HttpCode(204)
  remove(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('kind') kind: string,
    @Param('recordId') record: string,
    @Body() body: unknown,
  ) {
    const { version } = parse(deleteEntrySchema, body);
    return this.records.remove(user, id(orgId), kindOf(kind), id(record), version);
  }
}
