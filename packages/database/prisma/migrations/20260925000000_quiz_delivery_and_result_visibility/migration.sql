ALTER TABLE "quizzes" ADD COLUMN "shuffle_questions" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "quizzes" ADD COLUMN "question_limit" INTEGER;
ALTER TABLE "quizzes" ADD COLUMN "result_visibility" TEXT NOT NULL DEFAULT 'FULL_REVIEW';
ALTER TABLE "quizzes" ADD COLUMN "grades_released_at" TIMESTAMP(3);
ALTER TABLE "quiz_attempts" ADD COLUMN "selected_question_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_question_limit_check" CHECK ("question_limit" IS NULL OR "question_limit" > 0);
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_result_visibility_check" CHECK ("result_visibility" IN ('FULL_REVIEW', 'SCORE_ONLY', 'AFTER_DUE_DATE', 'HIDDEN'));
