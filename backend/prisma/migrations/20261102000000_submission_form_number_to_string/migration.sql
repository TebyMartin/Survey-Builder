ALTER TABLE "submissions"
ALTER COLUMN "formNumber" TYPE TEXT
USING "formNumber"::TEXT;