import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  // Duplicates written before the index existed would make it fail: recount the
  // petitions concerned, then keep each citizen's oldest signature only.
  await db.execute(sql`
   UPDATE "petitions" SET "signature_count" = "kept"."total"
   FROM (
     SELECT "petition_id", count(DISTINCT "citizen_id") AS "total"
     FROM "petition_signatures"
     GROUP BY "petition_id"
     HAVING count(*) > count(DISTINCT "citizen_id")
   ) AS "kept"
   WHERE "petitions"."id" = "kept"."petition_id";

   DELETE FROM "petition_signatures" AS "extra" USING "petition_signatures" AS "first"
   WHERE "extra"."petition_id" = "first"."petition_id"
     AND "extra"."citizen_id" = "first"."citizen_id"
     AND "extra"."id" > "first"."id";

   CREATE UNIQUE INDEX "petition_citizen_idx" ON "petition_signatures" USING btree ("petition_id","citizen_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "petition_citizen_idx";`)
}
