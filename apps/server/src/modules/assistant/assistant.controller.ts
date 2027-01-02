import { askAssistantSchema, updateAssistantSchema } from '@interior-studio/contracts';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { parse } from '../../http/errors';
import { User } from '../../http/session.guard';
import type { SignedIn } from '../identity/identity.service';
import { AssistantService } from './assistant.service';

const id = (value: string) => parse(z.uuid(), value);

@Controller('orgs/:orgId/assistant')
export class AssistantController {
  constructor(@Inject(AssistantService) private readonly assistant: AssistantService) {}

  @Get()
  state(@User() user: SignedIn, @Param('orgId') orgId: string) {
    return this.assistant.state(user, id(orgId));
  }

  @Put()
  @HttpCode(204)
  update(@User() user: SignedIn, @Param('orgId') orgId: string, @Body() body: unknown) {
    return this.assistant.update(user, id(orgId), parse(updateAssistantSchema, body));
  }

  @Post('questions')
  @HttpCode(200)
  ask(@User() user: SignedIn, @Param('orgId') orgId: string, @Body() body: unknown) {
    return this.assistant.ask(user, id(orgId), parse(askAssistantSchema, body));
  }
}
