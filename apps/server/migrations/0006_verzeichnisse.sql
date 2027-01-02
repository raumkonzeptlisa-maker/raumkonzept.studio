CREATE TABLE "record" (
	"org_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"fields" jsonb NOT NULL,
	"search" text NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"article" text,
	"unique_key" text,
	"project_id" uuid,
	"files" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "record_org_id_kind_id_pk" PRIMARY KEY("org_id","kind","id")
);
--> statement-breakpoint
ALTER TABLE "record" ADD CONSTRAINT "record_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record" ADD CONSTRAINT "record_org_id_project_id_project_org_id_id_fk" FOREIGN KEY ("org_id","project_id") REFERENCES "public"."project"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "record_org_id_kind_unique_key_index" ON "record" USING btree ("org_id","kind","unique_key");--> statement-breakpoint
CREATE INDEX "record_org_id_kind_name_id_index" ON "record" USING btree ("org_id","kind","name","id");--> statement-breakpoint
CREATE INDEX "record_org_id_kind_article_index" ON "record" USING btree ("org_id","kind","article");--> statement-breakpoint
CREATE INDEX "record_org_id_project_id_index" ON "record" USING btree ("org_id","project_id");--> statement-breakpoint

-- Von Hand ergänzt. Dieselbe Trennung der Studios wie in 0001_sperre.sql, dazu die Sicherung.
ALTER TABLE record ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY same_org ON record USING (org_id = app_org_id());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON record TO istudio_app;
--> statement-breakpoint
GRANT SELECT ON record TO istudio_backup;
--> statement-breakpoint
CREATE POLICY backup ON record FOR SELECT TO istudio_backup USING (true);
--> statement-breakpoint

-- Ein verschicktes Angebot ändert nur noch seinen Status, auch wenn der Server einen Fehler hat.
CREATE FUNCTION keep_sent_quote() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.fields ->> 'status' <> 'draft'
    AND (NEW.fields ->> 'status' = 'draft' OR NEW.fields - 'status' <> OLD.fields - 'status') THEN
    RAISE EXCEPTION 'Ein verschicktes Angebot ist unveränderlich';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER keep_sent_quote BEFORE UPDATE ON record
  FOR EACH ROW WHEN (OLD.kind = 'quote') EXECUTE FUNCTION keep_sent_quote();
