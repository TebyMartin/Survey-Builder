-- DropForeignKey
ALTER TABLE "sections" DROP CONSTRAINT "sections_surveyId_fkey";

-- AddForeignKey
ALTER TABLE "sections" ADD CONSTRAINT "sections_surveyId_fkey" FOREIGN KEY ("surveyId") REFERENCES "surveys"("id") ON DELETE CASCADE ON UPDATE CASCADE;
