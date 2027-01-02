import { askMissingSchema, commitSchema, deleteProjectSchema } from '@interior-studio/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  StreamableFile,
} from '@nestjs/common';
import { z } from 'zod';
import { parse } from '../../http/errors';
import { User } from '../../http/session.guard';
import type { SignedIn } from '../identity/identity.service';
import { ProjectsService } from './projects.service';

const id = (value: string) => parse(z.uuid(), value);
const hash = (value: string) => parse(z.string().regex(/^[0-9a-f]{64}$/), value);

@Controller('orgs/:orgId/projects')
export class ProjectsController {
  constructor(@Inject(ProjectsService) private readonly projects: ProjectsService) {}

  @Get()
  async list(@User() user: SignedIn, @Param('orgId') orgId: string) {
    return { projects: await this.projects.list(user, id(orgId)) };
  }

  @Get(':projectId')
  state(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('projectId') project: string,
  ) {
    return this.projects.state(user, id(orgId), id(project));
  }

  @Get(':projectId/revisions')
  async revisions(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('projectId') project: string,
  ) {
    return { revisions: await this.projects.revisions(user, id(orgId), id(project)) };
  }

  @Get(':projectId/revisions/:revision')
  revision(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('projectId') project: string,
    @Param('revision') revision: string,
  ) {
    const number = parse(
      z.coerce
        .number()
        .int()
        .positive()
        .max(2 ** 31 - 1),
      revision,
    );
    return this.projects.state(user, id(orgId), id(project), number);
  }

  @Post(':projectId/revisions')
  @HttpCode(200)
  async commit(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('projectId') project: string,
    @Body() body: unknown,
  ) {
    const commit = parse(commitSchema, body);
    return { revision: await this.projects.commit(user, id(orgId), id(project), commit) };
  }

  @Delete(':projectId')
  @HttpCode(204)
  remove(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('projectId') project: string,
    @Body() body: unknown,
  ) {
    const { revision } = parse(deleteProjectSchema, body);
    return this.projects.remove(user, id(orgId), id(project), revision);
  }
}

@Controller('orgs/:orgId/contents')
export class ContentsController {
  constructor(@Inject(ProjectsService) private readonly projects: ProjectsService) {}

  @Post('missing')
  @HttpCode(200)
  async missing(@User() user: SignedIn, @Param('orgId') orgId: string, @Body() body: unknown) {
    const { hashes } = parse(askMissingSchema, body);
    return { missing: await this.projects.missing(user, id(orgId), hashes) };
  }

  @Put(':sha256')
  @HttpCode(204)
  put(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('sha256') sha256: string,
    @Body() body: unknown,
  ) {
    return this.projects.put(user, id(orgId), hash(sha256), body);
  }

  @Get(':sha256')
  async content(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('sha256') sha256: string,
  ) {
    const { size, stream } = await this.projects.content(user, id(orgId), hash(sha256));
    // Immer als Daten, nie als Seite oder Bild: Der Browser soll hier nichts ausführen.
    return new StreamableFile(stream, { type: 'application/octet-stream', length: size });
  }
}
