-- Patients and sessions are now end-to-end encrypted (VaultPatient, VaultSession). The plaintext tables only held
-- test data and are not migrated: the API cannot encrypt, only the therapist's app can.

-- DropTable
DROP TABLE "TherapySession";

-- DropTable
DROP TABLE "Patient";
