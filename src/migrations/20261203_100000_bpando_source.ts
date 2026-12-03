import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/** Adds BP&O (bpando.org, link-only) as a reference source. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`ALTER TYPE "public"."enum_references_source" ADD VALUE IF NOT EXISTS 'bpando' BEFORE 'upload';`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DELETE FROM "references" WHERE "source" = 'bpando';
  ALTER TABLE "references" ALTER COLUMN "source" SET DATA TYPE text;
  DROP TYPE "public"."enum_references_source";
  CREATE TYPE "public"."enum_references_source" AS ENUM('brandarchive', 'visualjournal', 'creativeboom', 'upload');
  ALTER TABLE "references" ALTER COLUMN "source" SET DATA TYPE "public"."enum_references_source" USING "source"::"public"."enum_references_source";
`)
}
