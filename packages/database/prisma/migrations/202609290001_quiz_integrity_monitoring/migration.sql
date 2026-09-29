ALTER TABLE "quizzes" ADD COLUMN "max_tab_switches" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_max_tab_switches_check" CHECK ("max_tab_switches" >= 0);
ALTER TABLE "quiz_attempts" ADD COLUMN "tab_switch_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "quiz_attempts" ADD COLUMN "integrity_events" JSONB NOT NULL DEFAULT '[]';
