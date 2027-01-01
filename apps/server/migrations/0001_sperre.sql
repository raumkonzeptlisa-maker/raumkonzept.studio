-- Trennung der Studios in der Datenbank. Der Server setzt je Transaktion, wer fragt und für
-- welches Studio. Fehlt die Angabe, ist sie NULL, und es kommt keine Zeile zurück.
CREATE FUNCTION app_org_id() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.org_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE FUNCTION app_invitation_hash() RETURNS text LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.invitation_hash', true), '') $$;
--> statement-breakpoint

-- FORCE, damit die Sperre auch für den Besitzer der Tabellen gilt.
ALTER TABLE organization ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE membership ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE invitation ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY same_org ON organization USING (id = app_org_id());
--> statement-breakpoint
CREATE POLICY same_org ON membership USING (org_id = app_org_id());
--> statement-breakpoint
CREATE POLICY same_org ON invitation USING (org_id = app_org_id());
--> statement-breakpoint
CREATE POLICY same_org ON audit_log USING (org_id = app_org_id());
--> statement-breakpoint

-- Zusätzlich nur zum Lesen: eigene Mitgliedschaften und deren Studios.
CREATE POLICY own_membership ON membership FOR SELECT USING (user_id = app_user_id());
--> statement-breakpoint
CREATE POLICY own_org ON organization FOR SELECT USING (
  EXISTS (SELECT 1 FROM membership m WHERE m.org_id = organization.id AND m.user_id = app_user_id())
);
--> statement-breakpoint
-- Wer den Schlüssel einer Einladung kennt, sieht diese Einladung und den Namen des Studios.
CREATE POLICY known_token ON invitation FOR SELECT USING (token_hash = app_invitation_hash());
--> statement-breakpoint
CREATE POLICY invited ON organization FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM invitation i
    WHERE i.org_id = organization.id AND i.token_hash = app_invitation_hash()
  )
);
--> statement-breakpoint

CREATE VIEW app_user WITH (security_barrier = true) AS
  SELECT u.id, u.name, u.email FROM auth."user" u
  WHERE u.id = app_user_id()
    OR EXISTS (SELECT 1 FROM membership m WHERE m.user_id = u.id AND m.org_id = app_org_id());
--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON organization, membership, invitation TO istudio_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON audit_log TO istudio_app;
--> statement-breakpoint
GRANT SELECT ON app_user TO istudio_app;
--> statement-breakpoint
GRANT USAGE ON SCHEMA auth TO istudio_auth;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA auth TO istudio_auth;
