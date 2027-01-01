import 'reflect-metadata';
import { Module, type DynamicModule, type OnApplicationShutdown, Inject } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Config } from './config';
import { Database } from './db/database';
import { ErrorFilter } from './http/errors';
import { HealthController } from './http/health.controller';
import { SessionGuard } from './http/session.guard';
import { Mailer } from './mailer';
import { createAuth } from './modules/identity/auth';
import { ClientsController } from './modules/clients/clients.controller';
import { ClientsService } from './modules/clients/clients.service';
import { AuthController } from './modules/identity/auth.controller';
import { IdentityService } from './modules/identity/identity.service';
import { InvitationsService } from './modules/orgs/invitations.service';
import { OrgAccess } from './modules/orgs/org-access';
import { OrgsController } from './modules/orgs/orgs.controller';
import { OrgsService } from './modules/orgs/orgs.service';
import { AUTH, CONFIG } from './tokens';

@Module({})
class AppModule implements OnApplicationShutdown {
  constructor(@Inject(Database) private readonly db: Database) {}

  static with(config: Config): DynamicModule {
    const mailer = new Mailer(config.MAIL_FOLDER);
    return {
      module: AppModule,
      controllers: [HealthController, AuthController, OrgsController, ClientsController],
      providers: [
        { provide: CONFIG, useValue: config },
        { provide: Mailer, useValue: mailer },
        { provide: Database, useFactory: () => new Database(config.DATABASE_APP_URL) },
        { provide: AUTH, useFactory: () => createAuth(config, mailer) },
        { provide: APP_GUARD, useClass: SessionGuard },
        { provide: APP_FILTER, useClass: ErrorFilter },
        ClientsService,
        IdentityService,
        InvitationsService,
        OrgAccess,
        OrgsService,
      ],
    };
  }

  onApplicationShutdown(): Promise<void> {
    return this.db.close();
  }
}

export interface Route {
  method: string;
  url: string;
}

/** `routes` nennt alle Adressen des Servers. Ein Test verlangt für jede die passende Ablehnung. */
export async function createApp(
  config: Config,
): Promise<{ app: NestFastifyApplication; routes: Route[] }> {
  const routes: Route[] = [];
  const adapter = new FastifyAdapter({ bodyLimit: 64 * 1024 });
  const fastify = adapter.getInstance();
  fastify.addHook('onRoute', ({ method, url }) => {
    for (const entry of [method].flat()) routes.push({ method: entry, url });
  });
  fastify.addHook('onSend', async (_request, reply) => {
    reply.header('cache-control', 'no-store').header('x-content-type-options', 'nosniff');
  });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule.with(config), adapter, {
    logger: ['error', 'warn'],
    abortOnError: false,
  });
  app.setGlobalPrefix('api');
  return { app, routes };
}
