import {
  createAppointmentSchema,
  createTaskSchema,
  deleteEntrySchema,
  updateAppointmentSchema,
  updateTaskSchema,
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
import { AppointmentsService } from './appointments.service';
import { TasksService } from './tasks.service';

const id = (value: string) => parse(z.uuid(), value);

@Controller('orgs/:orgId/tasks')
export class TasksController {
  constructor(@Inject(TasksService) private readonly tasks: TasksService) {}

  @Get()
  async list(@User() user: SignedIn, @Param('orgId') orgId: string) {
    return { tasks: await this.tasks.list(user, id(orgId)) };
  }

  @Post()
  @HttpCode(204)
  create(@User() user: SignedIn, @Param('orgId') orgId: string, @Body() body: unknown) {
    const entry = parse(createTaskSchema, body);
    return this.tasks.create(user, id(orgId), entry.id, entry.fields);
  }

  @Patch(':entryId')
  @HttpCode(204)
  update(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('entryId') entryId: string,
    @Body() body: unknown,
  ) {
    const { version, fields } = parse(updateTaskSchema, body);
    return this.tasks.update(user, id(orgId), id(entryId), version, fields);
  }

  @Delete(':entryId')
  @HttpCode(204)
  remove(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('entryId') entryId: string,
    @Body() body: unknown,
  ) {
    const { version } = parse(deleteEntrySchema, body);
    return this.tasks.remove(user, id(orgId), id(entryId), version);
  }
}

@Controller('orgs/:orgId/appointments')
export class AppointmentsController {
  constructor(@Inject(AppointmentsService) private readonly appointments: AppointmentsService) {}

  @Get()
  async list(@User() user: SignedIn, @Param('orgId') orgId: string) {
    return { appointments: await this.appointments.list(user, id(orgId)) };
  }

  @Post()
  @HttpCode(204)
  create(@User() user: SignedIn, @Param('orgId') orgId: string, @Body() body: unknown) {
    const entry = parse(createAppointmentSchema, body);
    return this.appointments.create(user, id(orgId), entry.id, entry.fields);
  }

  @Patch(':entryId')
  @HttpCode(204)
  update(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('entryId') entryId: string,
    @Body() body: unknown,
  ) {
    const { version, fields } = parse(updateAppointmentSchema, body);
    return this.appointments.update(user, id(orgId), id(entryId), version, fields);
  }

  @Delete(':entryId')
  @HttpCode(204)
  remove(
    @User() user: SignedIn,
    @Param('orgId') orgId: string,
    @Param('entryId') entryId: string,
    @Body() body: unknown,
  ) {
    const { version } = parse(deleteEntrySchema, body);
    return this.appointments.remove(user, id(orgId), id(entryId), version);
  }
}
