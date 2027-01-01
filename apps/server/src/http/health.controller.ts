import { Controller, Get, Inject } from '@nestjs/common';
import { Database } from '../db/database';
import { Public } from './session.guard';

@Controller('health')
export class HealthController {
  constructor(@Inject(Database) private readonly db: Database) {}

  @Public()
  @Get()
  async check() {
    await this.db.ping();
    return { ok: true };
  }
}
