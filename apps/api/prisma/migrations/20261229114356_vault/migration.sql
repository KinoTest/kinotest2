-- CreateEnum
CREATE TYPE "KeyWrapKind" AS ENUM ('passphrase', 'prf', 'recovery', 'pin');

-- CreateTable
CREATE TABLE "Vault" (
    "userId" TEXT NOT NULL,
    "quizVersion" INTEGER NOT NULL,
    "quizAnsweredAt" TIMESTAMP(3) NOT NULL,
    "recoveryCheckedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vault_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "KeyWrap" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "KeyWrapKind" NOT NULL,
    "ref" TEXT NOT NULL DEFAULT '',
    "wrapped" TEXT NOT NULL,
    "salt" TEXT,
    "params" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KeyWrap_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VaultPatient" (
    "id" TEXT NOT NULL,
    "therapistId" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VaultPatient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VaultSession" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "data" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VaultSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "KeyWrap_userId_kind_ref_key" ON "KeyWrap"("userId", "kind", "ref");

-- CreateIndex
CREATE INDEX "VaultPatient_therapistId_idx" ON "VaultPatient"("therapistId");

-- CreateIndex
CREATE INDEX "VaultSession_patientId_date_idx" ON "VaultSession"("patientId", "date");

-- AddForeignKey
ALTER TABLE "Vault" ADD CONSTRAINT "Vault_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KeyWrap" ADD CONSTRAINT "KeyWrap_userId_fkey" FOREIGN KEY ("userId") REFERENCES "Vault"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VaultPatient" ADD CONSTRAINT "VaultPatient_therapistId_fkey" FOREIGN KEY ("therapistId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VaultSession" ADD CONSTRAINT "VaultSession_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "VaultPatient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
