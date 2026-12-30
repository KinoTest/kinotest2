-- CreateTable
CREATE TABLE "PlainExport" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "textVersion" INTEGER NOT NULL,
    "patientId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlainExport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlainExport_userId_idx" ON "PlainExport"("userId");

-- AddForeignKey
ALTER TABLE "PlainExport" ADD CONSTRAINT "PlainExport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
