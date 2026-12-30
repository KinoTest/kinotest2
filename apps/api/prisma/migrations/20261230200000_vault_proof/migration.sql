-- Proof of holding the master key, needed to change its wrapped copies. Null for vaults set up before: the app
-- registers it the next time the data is unlocked.
ALTER TABLE "Vault" ADD COLUMN "proofHash" TEXT;
