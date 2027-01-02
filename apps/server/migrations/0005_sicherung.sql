-- Konto für die Sicherung: liest alles, ändert nichts. Eine Regel je Tabelle statt eines
-- Kontos, das die Zeilensperre umgehen darf.
DO $$ BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO istudio_backup', current_database());
END $$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public, auth, drizzle TO istudio_backup;
--> statement-breakpoint
GRANT SELECT ON drizzle.__drizzle_migrations TO istudio_backup;
--> statement-breakpoint
GRANT SELECT ON organization, membership, invitation, audit_log, client, task, appointment,
  blob, project, project_revision TO istudio_backup;
--> statement-breakpoint
-- Sitzungen, angeforderte Links und die Anmeldebremse gehören nicht in eine Sicherung.
GRANT SELECT ON auth."user", auth.account, auth.two_factor TO istudio_backup;
--> statement-breakpoint
CREATE POLICY backup ON organization FOR SELECT TO istudio_backup USING (true);
--> statement-breakpoint
CREATE POLICY backup ON membership FOR SELECT TO istudio_backup USING (true);
--> statement-breakpoint
CREATE POLICY backup ON invitation FOR SELECT TO istudio_backup USING (true);
--> statement-breakpoint
CREATE POLICY backup ON audit_log FOR SELECT TO istudio_backup USING (true);
--> statement-breakpoint
CREATE POLICY backup ON client FOR SELECT TO istudio_backup USING (true);
--> statement-breakpoint
CREATE POLICY backup ON task FOR SELECT TO istudio_backup USING (true);
--> statement-breakpoint
CREATE POLICY backup ON appointment FOR SELECT TO istudio_backup USING (true);
--> statement-breakpoint
CREATE POLICY backup ON blob FOR SELECT TO istudio_backup USING (true);
--> statement-breakpoint
CREATE POLICY backup ON project FOR SELECT TO istudio_backup USING (true);
--> statement-breakpoint
CREATE POLICY backup ON project_revision FOR SELECT TO istudio_backup USING (true);
