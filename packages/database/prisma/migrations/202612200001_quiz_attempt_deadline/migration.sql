-- Server-side deadline of a quiz attempt, fixed when the attempt starts (started_at + time_limit).
-- NULL for quizzes without a time limit and for attempts created before this migration. Idempotent.
ALTER TABLE "quiz_attempts" ADD COLUMN IF NOT EXISTS "deadline_at" TIMESTAMP(3);
