-- AlterTable: which setup of the encryption the data belongs to. The vaults that exist keep the user id, which is
-- what the ids of the records they imported were derived from (importedId, apps/mobile/src/lib/transferFile.ts).
ALTER TABLE "Vault" ADD COLUMN "generation" TEXT;
UPDATE "Vault" SET "generation" = "userId";
ALTER TABLE "Vault" ALTER COLUMN "generation" SET NOT NULL;

-- AlterTable
ALTER TABLE "VaultPatient" ADD COLUMN "archiveId" TEXT,
ALTER COLUMN "therapistId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "VaultArchive" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "wraps" JSONB NOT NULL,
    "archivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VaultArchive_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VaultResetToken" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "generation" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VaultResetToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VaultArchive_userId_idx" ON "VaultArchive"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "VaultResetToken_tokenHash_key" ON "VaultResetToken"("tokenHash");

-- CreateIndex
CREATE INDEX "VaultResetToken_userId_createdAt_idx" ON "VaultResetToken"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "VaultPatient_archiveId_idx" ON "VaultPatient"("archiveId");

-- AddForeignKey
ALTER TABLE "VaultPatient" ADD CONSTRAINT "VaultPatient_archiveId_fkey" FOREIGN KEY ("archiveId") REFERENCES "VaultArchive"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VaultArchive" ADD CONSTRAINT "VaultArchive_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VaultResetToken" ADD CONSTRAINT "VaultResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A patient is either in use (therapist) or set aside (archive), never both nor neither.
ALTER TABLE "VaultPatient" ADD CONSTRAINT "VaultPatient_owner_check" CHECK (("therapistId" IS NULL) <> ("archiveId" IS NULL));
