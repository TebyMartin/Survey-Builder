UPDATE "questions" AS dependent
SET "showWhenQuestionId" = NULL,
    "showWhenValue" = NULL
WHERE dependent."showWhenQuestionId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM "questions" AS controlling
    WHERE controlling."id" = dependent."showWhenQuestionId"
      AND controlling."sectionId" = dependent."sectionId"
      AND controlling."id" <> dependent."id"
  );

-- AddForeignKey
ALTER TABLE "questions"
ADD CONSTRAINT "questions_showWhenQuestionId_fkey"
FOREIGN KEY ("showWhenQuestionId") REFERENCES "questions"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "questions_showWhenQuestionId_idx"
ON "questions"("showWhenQuestionId");
