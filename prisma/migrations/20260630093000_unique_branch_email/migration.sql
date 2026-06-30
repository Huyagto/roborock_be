-- Prevent demo branch duplication when seed is run repeatedly.
CREATE UNIQUE INDEX IF NOT EXISTS "uq_branches_email" ON "branches"("email") WHERE "email" IS NOT NULL;
