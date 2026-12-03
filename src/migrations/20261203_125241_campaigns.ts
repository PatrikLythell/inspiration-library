import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_campaigns_source" AS ENUM('adsoftheworld', '100wattaren', 'upload');
  CREATE TYPE "public"."enum_campaigns_status" AS ENUM('active', 'hidden', 'duplicate', 'dead-link');
  CREATE TABLE "campaigns" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"source_key" varchar NOT NULL,
  	"source" "enum_campaigns_source" NOT NULL,
  	"status" "enum_campaigns_status" DEFAULT 'active',
  	"title" varchar NOT NULL,
  	"brand" varchar,
  	"agency" varchar,
  	"year" numeric,
  	"country" varchar,
  	"region" varchar,
  	"industries" jsonb,
  	"channels" jsonb,
  	"awards" jsonb,
  	"category" varchar,
  	"description" varchar,
  	"idea_idea" varchar,
  	"idea_insight" varchar,
  	"idea_abstract_idea" varchar,
  	"idea_mechanics" jsonb,
  	"idea_strategic_role" varchar,
  	"idea_tone" varchar,
  	"idea_themes" jsonb,
  	"idea_results" varchar,
  	"images" jsonb,
  	"videos" jsonb,
  	"credits" varchar,
  	"source_url" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"emb_card" halfvec(1536),
  	"emb_abstract" halfvec(1536)
  );
  
  CREATE TABLE "campaigns_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"users_id" integer
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "campaigns_id" integer;
  ALTER TABLE "campaigns_rels" ADD CONSTRAINT "campaigns_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "campaigns_rels" ADD CONSTRAINT "campaigns_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  CREATE UNIQUE INDEX "campaigns_source_key_idx" ON "campaigns" USING btree ("source_key");
  CREATE INDEX "campaigns_source_idx" ON "campaigns" USING btree ("source");
  CREATE INDEX "campaigns_status_idx" ON "campaigns" USING btree ("status");
  CREATE INDEX "campaigns_brand_idx" ON "campaigns" USING btree ("brand");
  CREATE INDEX "campaigns_year_idx" ON "campaigns" USING btree ("year");
  CREATE INDEX "campaigns_updated_at_idx" ON "campaigns" USING btree ("updated_at");
  CREATE INDEX "campaigns_created_at_idx" ON "campaigns" USING btree ("created_at");
  CREATE INDEX "campaigns_emb_card_hnsw" ON "campaigns" USING hnsw ("emb_card" halfvec_cosine_ops);
  CREATE INDEX "campaigns_emb_abstract_hnsw" ON "campaigns" USING hnsw ("emb_abstract" halfvec_cosine_ops);
  CREATE INDEX "campaigns_rels_order_idx" ON "campaigns_rels" USING btree ("order");
  CREATE INDEX "campaigns_rels_parent_idx" ON "campaigns_rels" USING btree ("parent_id");
  CREATE INDEX "campaigns_rels_path_idx" ON "campaigns_rels" USING btree ("path");
  CREATE INDEX "campaigns_rels_users_id_idx" ON "campaigns_rels" USING btree ("users_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_campaigns_fk" FOREIGN KEY ("campaigns_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_campaigns_id_idx" ON "payload_locked_documents_rels" USING btree ("campaigns_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "campaigns" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "campaigns_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "campaigns" CASCADE;
  DROP TABLE "campaigns_rels" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_campaigns_fk";
  
  DROP INDEX "payload_locked_documents_rels_campaigns_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "campaigns_id";
  DROP TYPE "public"."enum_campaigns_source";
  DROP TYPE "public"."enum_campaigns_status";`)
}
