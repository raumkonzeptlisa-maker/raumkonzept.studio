-- INTERIOR STUDIO: Entwurf des Datenbankschemas (PostgreSQL), Architektur v0.5
-- Status: ENTWURF, noch gegen keine PostgreSQL-Instanz ausgeführt.
-- Regeln: UUID v7 vom Client, Längen in mm, Geld als numeric, org_id in jeder Fachtabelle.
-- Alle Verweise zwischen Fachtabellen enthalten org_id, damit keine Verknüpfung über
-- Organisationsgrenzen hinweg möglich ist.

-- ---------- Organisation und Rechte ----------

CREATE TABLE organization (
  id          uuid PRIMARY KEY,
  name        text NOT NULL,
  country     char(2) NOT NULL DEFAULT 'DE',
  currency    char(3) NOT NULL DEFAULT 'EUR',
  settings    jsonb NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app_user (
  id            uuid PRIMARY KEY,
  email         text NOT NULL,
  display_name  text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX app_user_email_key ON app_user (lower(email));

CREATE TABLE membership (
  org_id              uuid NOT NULL REFERENCES organization (id),
  user_id             uuid NOT NULL REFERENCES app_user (id),
  role                text NOT NULL CHECK (role IN ('owner', 'admin', 'designer', 'contributor')),
  can_see_purchasing  boolean NOT NULL DEFAULT false,
  PRIMARY KEY (org_id, user_id)
);

-- ---------- Dateien ----------

CREATE TABLE blob (
  org_id       uuid NOT NULL REFERENCES organization (id),
  sha256       char(64) NOT NULL,
  media_type   text NOT NULL,
  size_bytes   bigint NOT NULL CHECK (size_bytes >= 0),
  storage_key  text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, sha256)
);

-- ---------- Kunden und Projekte ----------

CREATE TABLE client (
  id           uuid PRIMARY KEY,
  org_id       uuid NOT NULL REFERENCES organization (id),
  kind         text NOT NULL CHECK (kind IN ('private', 'business')),
  name         text NOT NULL,
  company      text,
  email        text,
  phone        text,
  address      jsonb NOT NULL DEFAULT '{}',
  notes        text,
  archived_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id)
);

CREATE TABLE project (
  id                 uuid PRIMARY KEY,
  org_id             uuid NOT NULL REFERENCES organization (id),
  client_id          uuid,
  number             text NOT NULL,
  title              text NOT NULL,
  status             text NOT NULL CHECK (status IN
                       ('draft', 'offer', 'ordered', 'production', 'installed', 'archived')),
  price_date         date NOT NULL,
  budget_net         numeric(14, 2),
  currency           char(3) NOT NULL DEFAULT 'EUR',
  current_revision   integer NOT NULL DEFAULT 0,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id),
  UNIQUE (org_id, number),
  FOREIGN KEY (org_id, client_id) REFERENCES client (org_id, id)
);

-- Speicherstände des Projektdokuments. Unveränderlich, base_revision erkennt Konflikte.
CREATE TABLE document_revision (
  org_id           uuid NOT NULL,
  project_id       uuid NOT NULL,
  revision         integer NOT NULL CHECK (revision > 0),
  base_revision    integer NOT NULL CHECK (base_revision >= 0 AND base_revision < revision),
  schema_version   integer NOT NULL,
  document_sha256  char(64) NOT NULL,
  label            text,
  created_by       uuid REFERENCES app_user (id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, revision),
  FOREIGN KEY (org_id, project_id) REFERENCES project (org_id, id),
  FOREIGN KEY (org_id, document_sha256) REFERENCES blob (org_id, sha256)
);

CREATE TABLE task (
  id           uuid PRIMARY KEY,
  org_id       uuid NOT NULL REFERENCES organization (id),
  project_id   uuid,
  title        text NOT NULL,
  status       text NOT NULL CHECK (status IN ('open', 'doing', 'done')),
  assignee_id  uuid REFERENCES app_user (id),
  due_at       timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (org_id, project_id) REFERENCES project (org_id, id)
);

CREATE TABLE appointment (
  id          uuid PRIMARY KEY,
  org_id      uuid NOT NULL REFERENCES organization (id),
  project_id  uuid,
  title       text NOT NULL,
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz NOT NULL CHECK (ends_at >= starts_at),
  location    text,
  FOREIGN KEY (org_id, project_id) REFERENCES project (org_id, id)
);

CREATE TABLE project_file (
  id          uuid PRIMARY KEY,
  org_id      uuid NOT NULL,
  project_id  uuid NOT NULL,
  name        text NOT NULL,
  version     integer NOT NULL DEFAULT 1,
  sha256      char(64) NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, name, version),
  FOREIGN KEY (org_id, project_id) REFERENCES project (org_id, id),
  FOREIGN KEY (org_id, sha256) REFERENCES blob (org_id, sha256)
);

-- ---------- Bibliothek ----------

CREATE TABLE manufacturer (
  id       uuid PRIMARY KEY,
  org_id   uuid NOT NULL REFERENCES organization (id),
  name     text NOT NULL,
  website  text,
  UNIQUE (org_id, id),
  UNIQUE (org_id, name)
);

CREATE TABLE supplier (
  id               uuid PRIMARY KEY,
  org_id           uuid NOT NULL REFERENCES organization (id),
  name             text NOT NULL,
  customer_number  text,
  contact          jsonb NOT NULL DEFAULT '{}',
  UNIQUE (org_id, id)
);

CREATE TABLE category (
  id                uuid PRIMARY KEY,
  org_id            uuid NOT NULL REFERENCES organization (id),
  parent_id         uuid,
  name              text NOT NULL,
  attribute_schema  jsonb NOT NULL DEFAULT '{}',
  UNIQUE (org_id, id),
  FOREIGN KEY (org_id, parent_id) REFERENCES category (org_id, id)
);

CREATE TABLE product (
  id               uuid PRIMARY KEY,
  org_id           uuid NOT NULL REFERENCES organization (id),
  kind             text NOT NULL CHECK (kind IN
                     ('product', 'sheet', 'edge', 'profile', 'hardware', 'accessory', 'labor', 'service')),
  manufacturer_id  uuid,
  category_id      uuid,
  article_number   text,
  gtin             text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id),
  UNIQUE (org_id, manufacturer_id, article_number),
  FOREIGN KEY (org_id, manufacturer_id) REFERENCES manufacturer (org_id, id),
  FOREIGN KEY (org_id, category_id) REFERENCES category (org_id, id)
);

-- Nach status = 'released' unveränderlich (wird per Trigger erzwungen).
CREATE TABLE product_revision (
  org_id       uuid NOT NULL,
  product_id   uuid NOT NULL,
  rev          integer NOT NULL CHECK (rev > 0),
  status       text NOT NULL CHECK (status IN ('draft', 'released', 'deprecated')),
  name         text NOT NULL,
  description  text,
  width_mm     double precision CHECK (width_mm > 0),
  depth_mm     double precision CHECK (depth_mm > 0),
  height_mm    double precision CHECK (height_mm > 0),
  attributes   jsonb NOT NULL DEFAULT '{}',
  definition   jsonb,
  source_url   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, product_id, rev),
  FOREIGN KEY (org_id, product_id) REFERENCES product (org_id, id)
);

CREATE TABLE material (
  id           uuid PRIMARY KEY,
  org_id       uuid NOT NULL REFERENCES organization (id),
  category_id  uuid,
  UNIQUE (org_id, id),
  FOREIGN KEY (org_id, category_id) REFERENCES category (org_id, id)
);

-- Aussehen (pbr) und Einkauf (purchase: Verweise auf product) sind bewusst getrennt.
CREATE TABLE material_revision (
  org_id       uuid NOT NULL,
  material_id  uuid NOT NULL,
  rev          integer NOT NULL CHECK (rev > 0),
  status       text NOT NULL CHECK (status IN ('draft', 'released', 'deprecated')),
  name         text NOT NULL,
  pbr          jsonb NOT NULL DEFAULT '{}',
  purchase     jsonb NOT NULL DEFAULT '[]',
  PRIMARY KEY (org_id, material_id, rev),
  FOREIGN KEY (org_id, material_id) REFERENCES material (org_id, id)
);

CREATE TABLE product_variant (
  id            uuid PRIMARY KEY,
  org_id        uuid NOT NULL,
  product_id    uuid NOT NULL,
  rev           integer NOT NULL,
  sku           text,
  options       jsonb NOT NULL DEFAULT '{}',
  material_id   uuid,
  material_rev  integer,
  UNIQUE (org_id, id),
  FOREIGN KEY (org_id, product_id, rev) REFERENCES product_revision (org_id, product_id, rev),
  FOREIGN KEY (org_id, material_id, material_rev)
    REFERENCES material_revision (org_id, material_id, rev),
  CHECK ((material_id IS NULL) = (material_rev IS NULL))
);

CREATE TABLE product_asset (
  id          uuid PRIMARY KEY,
  org_id      uuid NOT NULL,
  product_id  uuid NOT NULL,
  rev         integer NOT NULL,
  role        text NOT NULL CHECK (role IN ('image', 'model3d', 'symbol2d', 'datasheet', 'photometry')),
  sha256      char(64) NOT NULL,
  license     text NOT NULL,
  source      text NOT NULL,
  position    integer NOT NULL DEFAULT 0,
  FOREIGN KEY (org_id, product_id, rev) REFERENCES product_revision (org_id, product_id, rev),
  FOREIGN KEY (org_id, sha256) REFERENCES blob (org_id, sha256)
);

CREATE TABLE price_list (
  id           uuid PRIMARY KEY,
  org_id       uuid NOT NULL REFERENCES organization (id),
  supplier_id  uuid,
  name         text NOT NULL,
  currency     char(3) NOT NULL DEFAULT 'EUR',
  valid_from   date NOT NULL,
  valid_to     date CHECK (valid_to >= valid_from),
  UNIQUE (org_id, id),
  FOREIGN KEY (org_id, supplier_id) REFERENCES supplier (org_id, id)
);

CREATE TABLE price_entry (
  id              uuid PRIMARY KEY,
  org_id          uuid NOT NULL,
  price_list_id   uuid NOT NULL,
  product_id      uuid NOT NULL,
  variant_id      uuid,
  unit            text NOT NULL CHECK (unit IN ('piece', 'm', 'm2', 'l', 'h', 'flat')),
  min_quantity    numeric(14, 4) NOT NULL DEFAULT 1,
  purchase_price  numeric(14, 4) CHECK (purchase_price >= 0),
  sales_price     numeric(14, 4) CHECK (sales_price >= 0),
  CHECK (purchase_price IS NOT NULL OR sales_price IS NOT NULL),
  FOREIGN KEY (org_id, price_list_id) REFERENCES price_list (org_id, id),
  FOREIGN KEY (org_id, product_id) REFERENCES product (org_id, id),
  FOREIGN KEY (org_id, variant_id) REFERENCES product_variant (org_id, id)
);

-- ---------- Brücke zwischen Zeichnung und Datenbank ----------

-- Suchindex aus dem aktuellen Dokumentstand. Nie von Hand ändern, jederzeit neu aufbaubar.
CREATE TABLE project_item (
  org_id        uuid NOT NULL,
  project_id    uuid NOT NULL,
  entity_id     uuid NOT NULL,
  doc_revision  integer NOT NULL,
  space_id      uuid,
  product_id    uuid NOT NULL,
  product_rev   integer NOT NULL,
  quantity      numeric(14, 4) NOT NULL,
  unit          text NOT NULL,
  PRIMARY KEY (project_id, entity_id, product_id),
  FOREIGN KEY (project_id, doc_revision) REFERENCES document_revision (project_id, revision),
  FOREIGN KEY (org_id, project_id) REFERENCES project (org_id, id),
  FOREIGN KEY (org_id, product_id, product_rev)
    REFERENCES product_revision (org_id, product_id, rev)
);

-- ---------- Design Studio und Freigaben ----------

CREATE TABLE board (
  id          uuid PRIMARY KEY,
  org_id      uuid NOT NULL,
  project_id  uuid,
  kind        text NOT NULL CHECK (kind IN ('moodboard', 'palette', 'collection', 'presentation')),
  title       text NOT NULL,
  layout      jsonb NOT NULL DEFAULT '{}',
  UNIQUE (org_id, id),
  FOREIGN KEY (org_id, project_id) REFERENCES project (org_id, id)
);

CREATE TABLE board_item (
  id            uuid PRIMARY KEY,
  org_id        uuid NOT NULL,
  board_id      uuid NOT NULL,
  product_id    uuid,
  product_rev   integer,
  material_id   uuid,
  material_rev  integer,
  sha256        char(64),
  content       jsonb NOT NULL DEFAULT '{}',
  CHECK ((product_id IS NULL) = (product_rev IS NULL)),
  CHECK ((material_id IS NULL) = (material_rev IS NULL)),
  FOREIGN KEY (org_id, board_id) REFERENCES board (org_id, id),
  FOREIGN KEY (org_id, product_id, product_rev)
    REFERENCES product_revision (org_id, product_id, rev),
  FOREIGN KEY (org_id, material_id, material_rev)
    REFERENCES material_revision (org_id, material_id, rev),
  FOREIGN KEY (org_id, sha256) REFERENCES blob (org_id, sha256)
);

-- Kundenfreigabe über Link. Gespeichert wird nur der Hash des Zugangsschlüssels.
CREATE TABLE approval (
  id            uuid PRIMARY KEY,
  org_id        uuid NOT NULL,
  project_id    uuid NOT NULL,
  subject_type  text NOT NULL CHECK (subject_type IN ('board', 'quote', 'document_revision')),
  snapshot      jsonb NOT NULL,
  token_hash    text NOT NULL UNIQUE,
  status        text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'revoked')),
  comment       text,
  expires_at    timestamptz NOT NULL,
  decided_at    timestamptz,
  FOREIGN KEY (org_id, project_id) REFERENCES project (org_id, id)
);

-- ---------- Kaufmännischer Teil ----------

CREATE TABLE cost_model (
  id      uuid PRIMARY KEY,
  org_id  uuid NOT NULL REFERENCES organization (id),
  name    text NOT NULL,
  rules   jsonb NOT NULL,
  UNIQUE (org_id, id)
);

-- Nach dem Versand unveränderlich (wird per Trigger erzwungen).
CREATE TABLE quote (
  id             uuid PRIMARY KEY,
  org_id         uuid NOT NULL,
  project_id     uuid NOT NULL,
  cost_model_id  uuid,
  doc_revision   integer NOT NULL,
  number         text NOT NULL,
  version        integer NOT NULL DEFAULT 1,
  status         text NOT NULL CHECK (status IN ('draft', 'sent', 'accepted', 'rejected', 'superseded')),
  currency       char(3) NOT NULL DEFAULT 'EUR',
  net_total      numeric(14, 2) NOT NULL,
  tax_total      numeric(14, 2) NOT NULL,
  gross_total    numeric(14, 2) NOT NULL,
  snapshot       jsonb NOT NULL,
  sent_at        timestamptz,
  UNIQUE (org_id, id),
  UNIQUE (org_id, number, version),
  CHECK (gross_total = net_total + tax_total),
  FOREIGN KEY (org_id, project_id) REFERENCES project (org_id, id),
  FOREIGN KEY (project_id, doc_revision) REFERENCES document_revision (project_id, revision),
  FOREIGN KEY (org_id, cost_model_id) REFERENCES cost_model (org_id, id)
);

CREATE TABLE quote_line (
  id            uuid PRIMARY KEY,
  org_id        uuid NOT NULL,
  quote_id      uuid NOT NULL,
  position      integer NOT NULL,
  entity_id     uuid,
  product_id    uuid,
  text          text NOT NULL,
  quantity      numeric(14, 4) NOT NULL,
  unit          text NOT NULL,
  unit_cost     numeric(14, 4),
  unit_price    numeric(14, 4) NOT NULL,
  tax_rate      numeric(5, 2) NOT NULL,
  line_net      numeric(14, 2) NOT NULL,
  UNIQUE (quote_id, position),
  FOREIGN KEY (org_id, quote_id) REFERENCES quote (org_id, id),
  FOREIGN KEY (org_id, product_id) REFERENCES product (org_id, id)
);

CREATE TABLE purchase_order (
  id           uuid PRIMARY KEY,
  org_id       uuid NOT NULL,
  supplier_id  uuid NOT NULL,
  number       text NOT NULL,
  status       text NOT NULL CHECK (status IN ('draft', 'sent', 'confirmed', 'delivered', 'cancelled')),
  currency     char(3) NOT NULL DEFAULT 'EUR',
  sent_at      timestamptz,
  UNIQUE (org_id, id),
  UNIQUE (org_id, number),
  FOREIGN KEY (org_id, supplier_id) REFERENCES supplier (org_id, id)
);

-- Einkaufsliste. entity_id zeigt auf das Objekt in der Zeichnung und ist leer bei Handeinträgen.
CREATE TABLE procurement_item (
  id                 uuid PRIMARY KEY,
  org_id             uuid NOT NULL,
  project_id         uuid NOT NULL,
  entity_id          uuid,
  product_id         uuid NOT NULL,
  product_rev        integer NOT NULL,
  quantity           numeric(14, 4) NOT NULL CHECK (quantity > 0),
  unit               text NOT NULL,
  unit_cost          numeric(14, 4),
  purchase_order_id  uuid,
  status             text NOT NULL CHECK (status IN ('planned', 'ordered', 'delivered', 'installed', 'cancelled')),
  FOREIGN KEY (org_id, project_id) REFERENCES project (org_id, id),
  FOREIGN KEY (org_id, product_id, product_rev)
    REFERENCES product_revision (org_id, product_id, rev),
  FOREIGN KEY (org_id, purchase_order_id) REFERENCES purchase_order (org_id, id)
);

-- ---------- Nachvollziehbarkeit ----------

CREATE TABLE audit_log (
  id           uuid PRIMARY KEY,
  org_id       uuid NOT NULL REFERENCES organization (id),
  user_id      uuid REFERENCES app_user (id),
  entity_type  text NOT NULL,
  entity_id    uuid NOT NULL,
  action       text NOT NULL,
  changes      jsonb NOT NULL DEFAULT '{}',
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notification (
  id          uuid PRIMARY KEY,
  org_id      uuid NOT NULL REFERENCES organization (id),
  user_id     uuid NOT NULL REFERENCES app_user (id),
  kind        text NOT NULL,
  payload     jsonb NOT NULL DEFAULT '{}',
  read_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE favorite (
  org_id       uuid NOT NULL REFERENCES organization (id),
  user_id      uuid NOT NULL REFERENCES app_user (id),
  target_type  text NOT NULL CHECK (target_type IN ('project', 'client', 'product', 'material', 'board')),
  target_id    uuid NOT NULL,
  PRIMARY KEY (org_id, user_id, target_type, target_id)
);

-- ---------- Indizes für häufige Abfragen ----------

CREATE INDEX project_client_idx ON project (org_id, client_id);
CREATE INDEX project_status_idx ON project (org_id, status, updated_at DESC);
CREATE INDEX task_open_idx ON task (org_id, due_at) WHERE status <> 'done';
CREATE INDEX project_item_product_idx ON project_item (org_id, product_id);
CREATE INDEX price_entry_product_idx ON price_entry (org_id, product_id);
CREATE INDEX product_revision_attributes_idx ON product_revision USING gin (attributes);
CREATE INDEX product_revision_search_idx ON product_revision
  USING gin (to_tsvector('german', name || ' ' || coalesce(description, '')));
CREATE INDEX audit_entity_idx ON audit_log (org_id, entity_type, entity_id, created_at DESC);

-- Row Level Security wird in der ersten Migration für jede Tabelle mit org_id aktiviert.
-- Muster:
--   ALTER TABLE project ENABLE ROW LEVEL SECURITY;
--   CREATE POLICY org_isolation ON project
--     USING (org_id = current_setting('app.org_id')::uuid);
