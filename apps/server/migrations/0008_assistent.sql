CREATE TABLE "assistant_setting" (
	"org_id" uuid PRIMARY KEY NOT NULL,
	"provider" text,
	"limit_cents" integer NOT NULL,
	"changed_by" uuid,
	"changed_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assistant_use" (
	"org_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"user_id" uuid,
	"kind" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"cost" bigint NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"state" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_use_org_id_id_pk" PRIMARY KEY("org_id","id")
);
--> statement-breakpoint
ALTER TABLE "assistant_setting" ADD CONSTRAINT "assistant_setting_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_use" ADD CONSTRAINT "assistant_use_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assistant_use_org_id_created_at_index" ON "assistant_use" USING btree ("org_id","created_at");--> statement-breakpoint

-- Von Hand ergänzt. Trennung der Studios und Sicherung wie bei allen Tabellen.
ALTER TABLE assistant_setting ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE assistant_use ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY same_org ON assistant_setting USING (org_id = app_org_id());
--> statement-breakpoint
CREATE POLICY same_org ON assistant_use USING (org_id = app_org_id());
--> statement-breakpoint
-- Ausgaben lassen sich nicht löschen, sonst wäre das Limit umgehbar.
GRANT SELECT, INSERT, UPDATE ON assistant_setting, assistant_use TO istudio_app;
--> statement-breakpoint
GRANT SELECT ON assistant_setting, assistant_use TO istudio_backup;
--> statement-breakpoint
CREATE POLICY backup ON assistant_setting FOR SELECT TO istudio_backup USING (true);
--> statement-breakpoint
CREATE POLICY backup ON assistant_use FOR SELECT TO istudio_backup USING (true);
