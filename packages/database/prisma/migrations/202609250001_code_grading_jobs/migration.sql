CREATE TYPE "CodeGradingJobStatus" AS ENUM ('QUEUED', 'RUNNING', 'RETRY_WAIT', 'SUCCEEDED', 'FAILED', 'CANCELLED');

CREATE TABLE "code_grading_jobs" (
    "id" TEXT NOT NULL,
    "attempt_id" TEXT NOT NULL,
    "attempt_answer_id" TEXT NOT NULL,
    "generation" INTEGER NOT NULL DEFAULT 1,
    "status" "CodeGradingJobStatus" NOT NULL DEFAULT 'QUEUED',
    "snapshot" JSONB NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_run_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lease_token" TEXT,
    "lease_expires_at" TIMESTAMP(3),
    "error_code" TEXT,
    "error_message" TEXT,
    "result" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "finished_at" TIMESTAMP(3),
    CONSTRAINT "code_grading_jobs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "code_grading_jobs_attempt_answer_id_generation_key" ON "code_grading_jobs"("attempt_answer_id", "generation");
CREATE INDEX "code_grading_jobs_status_next_run_at_created_at_idx" ON "code_grading_jobs"("status", "next_run_at", "created_at");
CREATE INDEX "code_grading_jobs_status_lease_expires_at_idx" ON "code_grading_jobs"("status", "lease_expires_at");
CREATE INDEX "code_grading_jobs_attempt_id_status_idx" ON "code_grading_jobs"("attempt_id", "status");

ALTER TABLE "code_grading_jobs" ADD CONSTRAINT "code_grading_jobs_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "quiz_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "code_grading_jobs" ADD CONSTRAINT "code_grading_jobs_attempt_answer_id_fkey" FOREIGN KEY ("attempt_answer_id") REFERENCES "quiz_attempt_answers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
