import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_campaigns_source" ADD VALUE 'contentawards' BEFORE 'upload';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "campaigns" ALTER COLUMN "source" SET DATA TYPE text;
  DROP TYPE "public"."enum_campaigns_source";
  CREATE TYPE "public"."enum_campaigns_source" AS ENUM('adsoftheworld', '100wattaren', 'guldagget', 'upload');
  ALTER TABLE "campaigns" ALTER COLUMN "source" SET DATA TYPE "public"."enum_campaigns_source" USING "source"::"public"."enum_campaigns_source";`)
}
