CREATE TABLE "blob" (
	"org_id" uuid NOT NULL,
	"sha256" char(64) NOT NULL,
	"size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "blob_org_id_sha256_pk" PRIMARY KEY("org_id","sha256")
);
--> statement-breakpoint
CREATE TABLE "project" (
	"org_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"number" text NOT NULL,
	"title" text NOT NULL,
	"status" text NOT NULL,
	"status_before_archive" text,
	"client" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "project_org_id_id_pk" PRIMARY KEY("org_id","id")
);
--> statement-breakpoint
CREATE TABLE "project_revision" (
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"document" char(64) NOT NULL,
	"files" jsonb NOT NULL,
	"client_id" uuid,
	"kept" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_revision_org_id_project_id_revision_pk" PRIMARY KEY("org_id","project_id","revision")
);
--> statement-breakpoint
ALTER TABLE "appointment" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "task" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "blob" ADD CONSTRAINT "blob_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_revision" ADD CONSTRAINT "project_revision_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_revision" ADD CONSTRAINT "project_revision_org_id_project_id_project_org_id_id_fk" FOREIGN KEY ("org_id","project_id") REFERENCES "public"."project"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_revision" ADD CONSTRAINT "project_revision_org_id_document_blob_org_id_sha256_fk" FOREIGN KEY ("org_id","document") REFERENCES "public"."blob"("org_id","sha256") ON DELETE no action ON UPDATE no action;--> statement-breakpoint

-- Von Hand ergänzt: Aufgaben und Termine verschwinden mit ihrem Projekt.
ALTER TABLE task ADD FOREIGN KEY (org_id, project_id) REFERENCES project (org_id, id)
  ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE appointment ADD FOREIGN KEY (org_id, project_id) REFERENCES project (org_id, id)
  ON DELETE CASCADE;
--> statement-breakpoint
CREATE INDEX task_project ON task (org_id, project_id);
--> statement-breakpoint
CREATE INDEX appointment_project ON appointment (org_id, project_id);
--> statement-breakpoint
-- Verlässt jemand das Studio, bleibt der Stand ohne Namen bestehen.
ALTER TABLE project_revision ADD FOREIGN KEY (org_id, created_by)
  REFERENCES membership (org_id, user_id) ON DELETE SET NULL (created_by);
--> statement-breakpoint

-- Dieselbe Trennung der Studios wie in 0001_sperre.sql.
ALTER TABLE blob ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE project ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE project_revision ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY same_org ON blob USING (org_id = app_org_id());
--> statement-breakpoint
CREATE POLICY same_org ON project USING (org_id = app_org_id());
--> statement-breakpoint
CREATE POLICY same_org ON project_revision USING (org_id = app_org_id());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON blob, project, project_revision TO istudio_app;
