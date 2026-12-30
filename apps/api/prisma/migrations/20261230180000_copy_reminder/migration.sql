-- The reminder to export a copy: how many times in a row it was put off, and until when.
ALTER TABLE "Vault" ADD COLUMN "copySkips" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "copySkippedUntil" TIMESTAMP(3);
