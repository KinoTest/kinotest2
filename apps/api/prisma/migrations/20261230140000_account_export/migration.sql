-- Every export is recorded now, not only those without a password: same table, new name and columns.
ALTER TABLE "PlainExport" RENAME TO "AccountExport";
ALTER TABLE "AccountExport" RENAME CONSTRAINT "PlainExport_pkey" TO "AccountExport_pkey";
ALTER TABLE "AccountExport" RENAME CONSTRAINT "PlainExport_userId_fkey" TO "AccountExport_userId_fkey";
DROP INDEX "PlainExport_userId_idx";

CREATE TYPE "ExportKind" AS ENUM ('protected', 'plain');
ALTER TABLE "AccountExport"
  ADD COLUMN "kind" "ExportKind",
  ADD COLUMN "generation" TEXT,
  ALTER COLUMN "textVersion" DROP NOT NULL;

-- What there is has no password. It belongs to the vault in use if made since its setup; if older, to the one before,
-- whose generation was the userId (see 20261230120000_vault_reset).
UPDATE "AccountExport" SET "kind" = 'plain', "generation" = "userId";
UPDATE "AccountExport" e SET "generation" = v."generation"
  FROM "Vault" v WHERE v."userId" = e."userId" AND v."createdAt" <= e."createdAt";
ALTER TABLE "AccountExport" ALTER COLUMN "kind" SET NOT NULL, ALTER COLUMN "generation" SET NOT NULL;

CREATE INDEX "AccountExport_userId_generation_createdAt_idx" ON "AccountExport"("userId", "generation", "createdAt");
