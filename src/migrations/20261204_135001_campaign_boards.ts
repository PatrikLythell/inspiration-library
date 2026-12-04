import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "campaign_boards_items" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"campaign_id" integer NOT NULL,
  	"note" varchar
  );
  
  CREATE TABLE "campaign_boards" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"owner_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "campaign_boards_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"users_id" integer
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "campaign_boards_id" integer;
  ALTER TABLE "campaign_boards_items" ADD CONSTRAINT "campaign_boards_items_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "campaign_boards_items" ADD CONSTRAINT "campaign_boards_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."campaign_boards"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "campaign_boards" ADD CONSTRAINT "campaign_boards_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "campaign_boards_rels" ADD CONSTRAINT "campaign_boards_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."campaign_boards"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "campaign_boards_rels" ADD CONSTRAINT "campaign_boards_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "campaign_boards_items_order_idx" ON "campaign_boards_items" USING btree ("_order");
  CREATE INDEX "campaign_boards_items_parent_id_idx" ON "campaign_boards_items" USING btree ("_parent_id");
  CREATE INDEX "campaign_boards_items_campaign_idx" ON "campaign_boards_items" USING btree ("campaign_id");
  CREATE INDEX "campaign_boards_owner_idx" ON "campaign_boards" USING btree ("owner_id");
  CREATE INDEX "campaign_boards_updated_at_idx" ON "campaign_boards" USING btree ("updated_at");
  CREATE INDEX "campaign_boards_created_at_idx" ON "campaign_boards" USING btree ("created_at");
  CREATE INDEX "campaign_boards_rels_order_idx" ON "campaign_boards_rels" USING btree ("order");
  CREATE INDEX "campaign_boards_rels_parent_idx" ON "campaign_boards_rels" USING btree ("parent_id");
  CREATE INDEX "campaign_boards_rels_path_idx" ON "campaign_boards_rels" USING btree ("path");
  CREATE INDEX "campaign_boards_rels_users_id_idx" ON "campaign_boards_rels" USING btree ("users_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_campaign_boards_fk" FOREIGN KEY ("campaign_boards_id") REFERENCES "public"."campaign_boards"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_campaign_boards_id_idx" ON "payload_locked_documents_rels" USING btree ("campaign_boards_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "campaign_boards_items" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "campaign_boards" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "campaign_boards_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "campaign_boards_items" CASCADE;
  DROP TABLE "campaign_boards" CASCADE;
  DROP TABLE "campaign_boards_rels" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_campaign_boards_fk";
  
  DROP INDEX "payload_locked_documents_rels_campaign_boards_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "campaign_boards_id";`)
}
