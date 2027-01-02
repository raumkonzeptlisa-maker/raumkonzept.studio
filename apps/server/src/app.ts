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
import { AssistantController } from './modules/assistant/assistant.controller';
import { AssistantService } from './modules/assistant/assistant.service';
import type { AiProvider } from './modules/assistant/provider';
import { createAuth } from './modules/identity/auth';
import { ClientsController } from './modules/clients/clients.controller';
import { ClientsService } from './modules/clients/clients.service';
import { AppointmentsController, TasksController } from './modules/planning/planning.controller';
import { AppointmentsService } from './modules/planning/appointments.service';
import { TasksService } from './modules/planning/tasks.service';
import { AuthController } from './modules/identity/auth.controller';
import { IdentityService } from './modules/identity/identity.service';
import { InvitationsService } from './modules/orgs/invitations.service';
import { OrgAccess } from './modules/orgs/org-access';
import { OrgsController } from './modules/orgs/orgs.controller';
import { OrgsService } from './modules/orgs/orgs.service';
import { ContentsController, ProjectsController } from './modules/projects/projects.controller';
import { ProjectsService } from './modules/projects/projects.service';
import { RecordsController } from './modules/records/records.controller';
import { RecordsService } from './modules/records/records.service';
import { SharedController, SharesController } from './modules/shares/shares.controller';
import { SharesService } from './modules/shares/shares.service';
import { ContentStorage, FolderStorage } from './storage';
import { AI_PROVIDER, AUTH, CONFIG } from './tokens';

/** Was erst der Start festlegt. */
export interface Extras {
  /** Ohne Anbieter erscheint der KI-Assistent nirgends (ADR-0029). */
  ai?: AiProvider;
}

@Module({})
class AppModule implements OnApplicationShutdown {
  constructor(@Inject(Database) private readonly db: Database) {}

  static with(config: Config, { ai }: Extras): DynamicModule {
    const mailer = new Mailer(config.MAIL_FOLDER);
    return {
      module: AppModule,
      controllers: [
        HealthController,
        AuthController,
        OrgsController,
        ClientsController,
        TasksController,
        AppointmentsController,
        ProjectsController,
        ContentsController,
        RecordsController,
        SharesController,
        SharedController,
        AssistantController,
      ],
      providers: [
        { provide: CONFIG, useValue: config },
        { provide: Mailer, useValue: mailer },
        { provide: ContentStorage, useValue: new FolderStorage(config.FILES_FOLDER) },
        { provide: Database, useFactory: () => new Database(config.DATABASE_APP_URL) },
        { provide: AUTH, useFactory: () => createAuth(config, mailer) },
        { provide: AI_PROVIDER, useValue: ai },
        { provide: APP_GUARD, useClass: SessionGuard },
        { provide: APP_FILTER, useClass: ErrorFilter },
        AppointmentsService,
        AssistantService,
        ClientsService,
        TasksService,
        IdentityService,
        InvitationsService,
        OrgAccess,
        OrgsService,
        ProjectsService,
        RecordsService,
        SharesService,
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
  extras: Extras = {},
): Promise<{ app: NestFastifyApplication; routes: Route[] }> {
  const routes: Route[] = [];
  const adapter = new FastifyAdapter({
    bodyLimit: 2 ** 20,
    // Der Webserver auf demselben Rechner nennt die Adresse der Person. Ohne sie zählten alle als eine,
    // und jemand Fremdes könnte mit falschen Passwörtern alle aussperren. Sonst zählt die Angabe nicht.
    trustProxy: 'loopback',
  });
  const fastify = adapter.getInstance();
  fastify.addHook('onRoute', ({ method, url }) => {
    for (const entry of [method].flat()) routes.push({ method: entry, url });
  });
  // Große Inhalte kommen als Datenstrom an. Gelesen wird er erst nach der Anmeldeprüfung.
  fastify.addContentTypeParser('application/octet-stream', (_request, payload, done) =>
    done(null, payload),
  );
  fastify.addHook('onSend', async (_request, reply) => {
    reply
      .header('cache-control', 'no-store')
      .header('x-content-type-options', 'nosniff')
      // Antworten sind Daten, nie eine Seite.
      .header('content-security-policy', "default-src 'none'; frame-ancestors 'none'");
  });
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.with(config, extras),
    adapter,
    {
      logger: ['error', 'warn'],
      abortOnError: false,
    },
  );
  app.setGlobalPrefix('api');
  return { app, routes };
}
