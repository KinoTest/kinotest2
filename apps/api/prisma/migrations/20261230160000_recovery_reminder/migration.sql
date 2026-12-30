-- The check of the recovery key, twice a year: how many times in a row it was put off, and until when.
ALTER TABLE "Vault" ADD COLUMN "recoverySkips" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "recoverySkippedUntil" TIMESTAMP(3);
