CREATE TABLE "appointment" (
	"org_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"title" text NOT NULL,
	"notes" text NOT NULL,
	"client_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"location" text NOT NULL,
	"all_day" boolean NOT NULL,
	"start_on" date,
	"end_on" date,
	"start_at" timestamp with time zone,
	"end_at" timestamp with time zone,
	CONSTRAINT "appointment_org_id_id_pk" PRIMARY KEY("org_id","id"),
	CONSTRAINT "appointment_time_check" CHECK (CASE WHEN "appointment"."all_day"
        THEN num_nonnulls("appointment"."start_on", "appointment"."end_on") = 2 AND "appointment"."start_on" <= "appointment"."end_on"
          AND num_nonnulls("appointment"."start_at", "appointment"."end_at") = 0
        ELSE num_nonnulls("appointment"."start_at", "appointment"."end_at") = 2 AND "appointment"."start_at" <= "appointment"."end_at"
          AND num_nonnulls("appointment"."start_on", "appointment"."end_on") = 0 END)
);
--> statement-breakpoint
CREATE TABLE "task" (
	"org_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"title" text NOT NULL,
	"notes" text NOT NULL,
	"client_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text NOT NULL,
	"due_on" date,
	"assignee_id" uuid,
	CONSTRAINT "task_org_id_id_pk" PRIMARY KEY("org_id","id"),
	CONSTRAINT "task_status_check" CHECK ("task"."status" IN ('open', 'doing', 'done'))
);
--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task" ADD CONSTRAINT "task_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "appointment_org_id_client_id_index" ON "appointment" USING btree ("org_id","client_id");--> statement-breakpoint
CREATE INDEX "task_org_id_client_id_index" ON "task" USING btree ("org_id","client_id");--> statement-breakpoint

-- Von Hand ergänzt: Verschwindet ein Kunde oder Mitglied, wird nur der Verweis leer. Das Studio
-- im Schlüssel bleibt, und kein Verweis kann in ein fremdes Studio zeigen.
ALTER TABLE task
  ADD FOREIGN KEY (org_id, client_id) REFERENCES client (org_id, id)
    ON DELETE SET NULL (client_id),
  ADD FOREIGN KEY (org_id, assignee_id) REFERENCES membership (org_id, user_id)
    ON DELETE SET NULL (assignee_id),
  ADD FOREIGN KEY (org_id, created_by) REFERENCES membership (org_id, user_id)
    ON DELETE SET NULL (created_by);
--> statement-breakpoint
ALTER TABLE appointment
  ADD FOREIGN KEY (org_id, client_id) REFERENCES client (org_id, id)
    ON DELETE SET NULL (client_id),
  ADD FOREIGN KEY (org_id, created_by) REFERENCES membership (org_id, user_id)
    ON DELETE SET NULL (created_by);
--> statement-breakpoint

-- Dieselbe Trennung der Studios wie in 0001_sperre.sql.
ALTER TABLE task ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE appointment ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY same_org ON task USING (org_id = app_org_id());
--> statement-breakpoint
CREATE POLICY same_org ON appointment USING (org_id = app_org_id());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON task, appointment TO istudio_app;
