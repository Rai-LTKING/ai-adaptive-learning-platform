-- Keep published quiz revisions immutable for attempts that already started.
ALTER TABLE "quizzes" ADD COLUMN "current_version" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "questions" ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "quiz_attempts" ADD COLUMN "quiz_version_id" TEXT;

CREATE TABLE "quiz_versions" (
    "id" TEXT NOT NULL,
    "quiz_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "created_by" TEXT,
    "change_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "quiz_versions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "quiz_versions_quiz_id_version_key" ON "quiz_versions"("quiz_id", "version");
CREATE INDEX "quiz_versions_quiz_id_created_at_idx" ON "quiz_versions"("quiz_id", "created_at");
CREATE INDEX "quiz_attempts_quiz_version_id_idx" ON "quiz_attempts"("quiz_version_id");

ALTER TABLE "quiz_versions" ADD CONSTRAINT "quiz_versions_quiz_id_fkey"
FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_quiz_version_id_fkey"
FOREIGN KEY ("quiz_version_id") REFERENCES "quiz_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
