CREATE TABLE "client_share" (
	"org_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"token_hash" char(64) NOT NULL,
	"show" jsonb NOT NULL,
	"quote_id" uuid,
	"quote" jsonb,
	"files" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "client_share_org_id_id_pk" PRIMARY KEY("org_id","id"),
	CONSTRAINT "client_share_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "share_answer" (
	"org_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"share_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"decision" text NOT NULL,
	"name" text NOT NULL,
	"comment" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_answer_org_id_id_pk" PRIMARY KEY("org_id","id"),
	CONSTRAINT "share_answer_decision_check" CHECK ("share_answer"."decision" IN ('approved', 'changes'))
);
--> statement-breakpoint
ALTER TABLE "client_share" ADD CONSTRAINT "client_share_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_share" ADD CONSTRAINT "client_share_org_id_project_id_project_org_id_id_fk" FOREIGN KEY ("org_id","project_id") REFERENCES "public"."project"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_answer" ADD CONSTRAINT "share_answer_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_answer" ADD CONSTRAINT "share_answer_org_id_share_id_client_share_org_id_id_fk" FOREIGN KEY ("org_id","share_id") REFERENCES "public"."client_share"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "client_share_org_id_project_id_index" ON "client_share" USING btree ("org_id","project_id");--> statement-breakpoint
CREATE INDEX "share_answer_org_id_share_id_index" ON "share_answer" USING btree ("org_id","share_id");--> statement-breakpoint

-- Von Hand ergänzt. Trennung der Studios und Sicherung wie bei allen Tabellen.
ALTER TABLE client_share ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE share_answer ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY same_org ON client_share USING (org_id = app_org_id());
--> statement-breakpoint
CREATE POLICY same_org ON share_answer USING (org_id = app_org_id());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON client_share TO istudio_app;
--> statement-breakpoint
-- Antworten lassen sich weder ändern noch löschen. Sie verschwinden nur mit ihrem Projekt.
GRANT SELECT, INSERT ON share_answer TO istudio_app;
--> statement-breakpoint
GRANT SELECT ON client_share, share_answer TO istudio_backup;
--> statement-breakpoint
CREATE POLICY backup ON client_share FOR SELECT TO istudio_backup USING (true);
--> statement-breakpoint
CREATE POLICY backup ON share_answer FOR SELECT TO istudio_backup USING (true);
--> statement-breakpoint

-- Wer den Schlüssel kennt, sieht genau diesen Link und darf darauf antworten, solange er gilt.
-- Ein Studio ist dabei nie gesetzt: Alle anderen Tabellen bleiben leer, auch die mit Preisen.
CREATE FUNCTION app_share_hash() RETURNS text LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.share_hash', true), '') $$;
--> statement-breakpoint
CREATE POLICY known_link ON client_share FOR SELECT USING (
  token_hash = app_share_hash() AND revoked_at IS NULL AND expires_at > now()
);
--> statement-breakpoint
CREATE POLICY known_link ON share_answer FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM client_share s
    WHERE s.org_id = share_answer.org_id AND s.id = share_answer.share_id
      AND s.token_hash = app_share_hash()
  )
);
--> statement-breakpoint
CREATE POLICY answer_link ON share_answer FOR INSERT WITH CHECK (
  EXISTS (
    SELECT 1 FROM client_share s
    WHERE s.org_id = share_answer.org_id AND s.id = share_answer.share_id
      AND s.token_hash = app_share_hash()
  )
);
--> statement-breakpoint

-- Was ein Link zeigt, steht fest. Ändern lassen sich nur Schlüssel, Frist und Rückzug.
CREATE FUNCTION keep_shared() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.org_id, NEW.id, NEW.project_id, NEW.show, NEW.quote_id, NEW.quote, NEW.files)
    IS DISTINCT FROM (OLD.org_id, OLD.id, OLD.project_id, OLD.show, OLD.quote_id, OLD.quote, OLD.files) THEN
    RAISE EXCEPTION 'Der Inhalt eines Links ist unveränderlich';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER keep_shared BEFORE UPDATE ON client_share
  FOR EACH ROW EXECUTE FUNCTION keep_shared();
--> statement-breakpoint

-- Eine Bestellung bleibt nach dem Bestellen, wie sie ist, bis auf Lieferung, Termin und Notiz.
CREATE FUNCTION order_core(fields jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT (fields - 'status' - 'expectedOn' - 'notes' - 'lines') || jsonb_build_object('lines',
    (SELECT jsonb_agg(line - 'received' ORDER BY place)
     FROM jsonb_array_elements(fields -> 'lines') WITH ORDINALITY AS l(line, place)))
$$;
--> statement-breakpoint
CREATE FUNCTION keep_sent_order() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.fields ->> 'status' <> 'draft'
    AND (NEW.fields ->> 'status' = 'draft' OR order_core(NEW.fields) <> order_core(OLD.fields)) THEN
    RAISE EXCEPTION 'Eine verschickte Bestellung ist unveränderlich';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER keep_sent_order BEFORE UPDATE ON record
  FOR EACH ROW WHEN (OLD.kind = 'order') EXECUTE FUNCTION keep_sent_order();
