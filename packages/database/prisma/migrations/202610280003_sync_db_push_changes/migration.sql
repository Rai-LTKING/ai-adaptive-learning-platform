-- Catch-up migration: schema changes that were applied with `prisma db push` and never got a migration
-- (generated with `prisma migrate diff --from-migrations ... --to-schema-datamodel schema.prisma`).
-- Databases created with db push already contain all of this: mark it applied with
--   npx prisma migrate resolve --applied 202610280003_sync_db_push_changes
-- A fresh database gets it from `prisma migrate deploy` after 0_init and the older migrations.

-- AlterEnum
ALTER TYPE "ParsedStatus" ADD VALUE 'PROCESSING';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "RecommendationStatus" ADD VALUE 'DONE';
ALTER TYPE "RecommendationStatus" ADD VALUE 'EXPIRED';

-- AlterTable
ALTER TABLE "activity_logs" ADD COLUMN     "actor_role" VARCHAR(20),
ADD COLUMN     "course_id" TEXT,
ADD COLUMN     "event_id" TEXT,
ADD COLUMN     "source" VARCHAR(30);

-- AlterTable
ALTER TABLE "adaptive_learning_paths" ADD COLUMN     "accepted_at" TIMESTAMP(3),
ADD COLUMN     "completed_at" TIMESTAMP(3),
ADD COLUMN     "expires_at" TIMESTAMP(3),
ADD COLUMN     "item_id" TEXT,
ADD COLUMN     "item_type" VARCHAR(20) NOT NULL DEFAULT 'LESSON',
ADD COLUMN     "payload" JSONB,
ADD COLUMN     "reason_code" VARCHAR(20) NOT NULL DEFAULT 'NEXT',
ADD COLUMN     "skipped_at" TIMESTAMP(3),
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "recommended_lesson_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "ai_analytics_predictions" ADD COLUMN     "cutoff_day" INTEGER,
ADD COLUMN     "features" JSONB,
ADD COLUMN     "model_version" VARCHAR(40),
ADD COLUMN     "performance_risk_score" DOUBLE PRECISION,
ADD COLUMN     "top_factors" JSONB;

-- AlterTable
ALTER TABLE "ai_tutor_conversations" ADD COLUMN     "lesson_id" TEXT,
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "ai_tutor_messages" ADD COLUMN     "feedback" INTEGER,
ADD COLUMN     "feedback_comment" TEXT,
ADD COLUMN     "latency_ms" INTEGER,
ADD COLUMN     "mode" VARCHAR(20),
ADD COLUMN     "model" VARCHAR(80),
ADD COLUMN     "status" VARCHAR(20) NOT NULL DEFAULT 'COMPLETED';

-- AlterTable
ALTER TABLE "course_materials" ADD COLUMN     "chunk_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "indexed_at" TIMESTAMP(3),
ADD COLUMN     "parse_error" TEXT;

-- AlterTable
ALTER TABLE "courses" ADD COLUMN     "ai_enabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "flashcards" ADD COLUMN     "course_id" TEXT,
ADD COLUMN     "lapses" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "last_reviewed_at" TIMESTAMP(3),
ADD COLUMN     "repetitions" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "source_card_key" VARCHAR(64),
ADD COLUMN     "source_content_id" TEXT;

-- AlterTable
ALTER TABLE "lessons" ADD COLUMN     "summary_source" VARCHAR(10),
ADD COLUMN     "summary_source_hash" VARCHAR(64),
ADD COLUMN     "summary_updated_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "questions" ADD COLUMN     "ai_source" JSONB,
ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "quizzes" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "vector_store_chunks" ADD COLUMN     "course_id" TEXT,
ADD COLUMN     "embedding_model" VARCHAR(120),
ADD COLUMN     "lesson_id" TEXT,
ADD COLUMN     "page" INTEGER,
ADD COLUMN     "source_type" VARCHAR(20) NOT NULL DEFAULT 'MATERIAL',
ALTER COLUMN "material_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "learning_daily_stats" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "course_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "events" INTEGER NOT NULL DEFAULT 0,
    "active_minutes" INTEGER NOT NULL DEFAULT 0,
    "video_seconds" INTEGER NOT NULL DEFAULT 0,
    "lesson_views" INTEGER NOT NULL DEFAULT 0,
    "lessons_completed" INTEGER NOT NULL DEFAULT 0,
    "materials_opened" INTEGER NOT NULL DEFAULT 0,
    "quiz_starts" INTEGER NOT NULL DEFAULT 0,
    "quiz_submits" INTEGER NOT NULL DEFAULT 0,
    "assignment_submits" INTEGER NOT NULL DEFAULT 0,
    "collab_actions" INTEGER NOT NULL DEFAULT 0,
    "ai_questions" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "learning_daily_stats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_course_metrics" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "course_id" TEXT NOT NULL,
    "engagement_score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "engagement_level" VARCHAR(10) NOT NULL DEFAULT 'LOW',
    "engagement_breakdown" JSONB,
    "progress_percentage" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "expected_progress" DOUBLE PRECISION,
    "avg_score" DOUBLE PRECISION,
    "visible_avg_score" DOUBLE PRECISION,
    "on_time_rate" DOUBLE PRECISION,
    "submitted_count" INTEGER NOT NULL DEFAULT 0,
    "due_count" INTEGER NOT NULL DEFAULT 0,
    "active_days_14d" INTEGER NOT NULL DEFAULT 0,
    "active_minutes_14d" INTEGER NOT NULL DEFAULT 0,
    "last_active_at" TIMESTAMP(3),
    "dropout_risk" DOUBLE PRECISION,
    "performance_risk" DOUBLE PRECISION,
    "risk_level" "RiskLevel",
    "risk_factors" JSONB,
    "risk_model_version" VARCHAR(40),
    "risk_updated_at" TIMESTAMP(3),
    "risk_below_count" INTEGER NOT NULL DEFAULT 0,
    "risk_alerted_level" "RiskLevel",
    "risk_alerted_at" TIMESTAMP(3),
    "projected_completion" DOUBLE PRECISION,
    "computed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_course_metrics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "risk_interventions" (
    "id" TEXT NOT NULL,
    "course_id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "instructor_id" TEXT NOT NULL,
    "prediction_id" TEXT,
    "action" VARCHAR(20) NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "risk_interventions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_usage_logs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "course_id" TEXT,
    "feature" VARCHAR(30) NOT NULL,
    "provider" VARCHAR(20),
    "model" VARCHAR(80),
    "status" VARCHAR(20) NOT NULL,
    "prompt_tokens" INTEGER,
    "completion_tokens" INTEGER,
    "latency_ms" INTEGER,
    "error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_usage_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson_topics" (
    "lesson_id" TEXT NOT NULL,
    "topic_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lesson_topics_pkey" PRIMARY KEY ("lesson_id","topic_id")
);

-- CreateTable
CREATE TABLE "student_topic_mastery" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "course_id" TEXT NOT NULL,
    "unit_key" VARCHAR(80) NOT NULL,
    "topic_id" TEXT,
    "lesson_id" TEXT,
    "mastery" DOUBLE PRECISION NOT NULL,
    "correct_weight" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total_weight" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "evidence_count" INTEGER NOT NULL DEFAULT 0,
    "last_evidence_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_topic_mastery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_generated_contents" (
    "id" TEXT NOT NULL,
    "course_id" TEXT NOT NULL,
    "lesson_id" TEXT,
    "quiz_id" TEXT,
    "kind" VARCHAR(20) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'QUEUED',
    "source_hash" VARCHAR(64) NOT NULL,
    "params" JSONB,
    "content" JSONB,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "model" VARCHAR(80),
    "requested_by" TEXT NOT NULL,
    "approved_by" TEXT,
    "approved_at" TIMESTAMP(3),
    "error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_generated_contents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "practice_sessions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "course_id" TEXT NOT NULL,
    "topic_id" TEXT,
    "lesson_id" TEXT,
    "source" VARCHAR(10) NOT NULL,
    "questions" JSONB NOT NULL,
    "answers" JSONB,
    "reports" JSONB,
    "score" DOUBLE PRECISION,
    "correct_count" INTEGER,
    "status" VARCHAR(20) NOT NULL DEFAULT 'IN_PROGRESS',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "practice_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_settings" (
    "key" VARCHAR(80) NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "learning_daily_stats_course_id_date_idx" ON "learning_daily_stats"("course_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "learning_daily_stats_user_id_course_id_date_key" ON "learning_daily_stats"("user_id", "course_id", "date");

-- CreateIndex
CREATE INDEX "student_course_metrics_course_id_engagement_score_idx" ON "student_course_metrics"("course_id", "engagement_score");

-- CreateIndex
CREATE UNIQUE INDEX "student_course_metrics_user_id_course_id_key" ON "student_course_metrics"("user_id", "course_id");

-- CreateIndex
CREATE INDEX "risk_interventions_course_id_student_id_created_at_idx" ON "risk_interventions"("course_id", "student_id", "created_at");

-- CreateIndex
CREATE INDEX "ai_usage_logs_created_at_idx" ON "ai_usage_logs"("created_at");

-- CreateIndex
CREATE INDEX "ai_usage_logs_feature_created_at_idx" ON "ai_usage_logs"("feature", "created_at");

-- CreateIndex
CREATE INDEX "ai_usage_logs_user_id_created_at_idx" ON "ai_usage_logs"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "lesson_topics_topic_id_idx" ON "lesson_topics"("topic_id");

-- CreateIndex
CREATE INDEX "student_topic_mastery_course_id_unit_key_idx" ON "student_topic_mastery"("course_id", "unit_key");

-- CreateIndex
CREATE UNIQUE INDEX "student_topic_mastery_user_id_course_id_unit_key_key" ON "student_topic_mastery"("user_id", "course_id", "unit_key");

-- CreateIndex
CREATE INDEX "ai_generated_contents_lesson_id_kind_source_hash_idx" ON "ai_generated_contents"("lesson_id", "kind", "source_hash");

-- CreateIndex
CREATE INDEX "ai_generated_contents_course_id_kind_created_at_idx" ON "ai_generated_contents"("course_id", "kind", "created_at");

-- CreateIndex
CREATE INDEX "practice_sessions_user_id_course_id_created_at_idx" ON "practice_sessions"("user_id", "course_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "activity_logs_event_id_key" ON "activity_logs"("event_id");

-- CreateIndex
CREATE INDEX "activity_logs_course_id_created_at_idx" ON "activity_logs"("course_id", "created_at");

-- CreateIndex
CREATE INDEX "activity_logs_user_id_course_id_created_at_idx" ON "activity_logs"("user_id", "course_id", "created_at");

-- CreateIndex
CREATE INDEX "adaptive_learning_paths_user_id_course_id_status_idx" ON "adaptive_learning_paths"("user_id", "course_id", "status");

-- CreateIndex
CREATE INDEX "ai_analytics_predictions_course_id_computed_at_idx" ON "ai_analytics_predictions"("course_id", "computed_at");

-- CreateIndex
CREATE INDEX "ai_analytics_predictions_user_id_course_id_computed_at_idx" ON "ai_analytics_predictions"("user_id", "course_id", "computed_at");

-- CreateIndex
CREATE INDEX "ai_tutor_conversations_user_id_course_id_updated_at_idx" ON "ai_tutor_conversations"("user_id", "course_id", "updated_at");

-- CreateIndex
CREATE INDEX "ai_tutor_messages_conversation_id_created_at_idx" ON "ai_tutor_messages"("conversation_id", "created_at");

-- CreateIndex
CREATE INDEX "flashcards_user_id_next_review_at_idx" ON "flashcards"("user_id", "next_review_at");

-- CreateIndex
CREATE UNIQUE INDEX "flashcards_user_id_source_content_id_source_card_key_key" ON "flashcards"("user_id", "source_content_id", "source_card_key");

-- CreateIndex
CREATE INDEX "vector_store_chunks_material_id_idx" ON "vector_store_chunks"("material_id");

-- CreateIndex
CREATE INDEX "vector_store_chunks_lesson_id_source_type_idx" ON "vector_store_chunks"("lesson_id", "source_type");

-- CreateIndex
CREATE INDEX "vector_store_chunks_course_id_idx" ON "vector_store_chunks"("course_id");

-- AddForeignKey
ALTER TABLE "learning_daily_stats" ADD CONSTRAINT "learning_daily_stats_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_daily_stats" ADD CONSTRAINT "learning_daily_stats_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_course_metrics" ADD CONSTRAINT "student_course_metrics_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_course_metrics" ADD CONSTRAINT "student_course_metrics_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_interventions" ADD CONSTRAINT "risk_interventions_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_interventions" ADD CONSTRAINT "risk_interventions_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_interventions" ADD CONSTRAINT "risk_interventions_instructor_id_fkey" FOREIGN KEY ("instructor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_interventions" ADD CONSTRAINT "risk_interventions_prediction_id_fkey" FOREIGN KEY ("prediction_id") REFERENCES "ai_analytics_predictions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_usage_logs" ADD CONSTRAINT "ai_usage_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_usage_logs" ADD CONSTRAINT "ai_usage_logs_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_topics" ADD CONSTRAINT "lesson_topics_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_topics" ADD CONSTRAINT "lesson_topics_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "course_question_topics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_topic_mastery" ADD CONSTRAINT "student_topic_mastery_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_topic_mastery" ADD CONSTRAINT "student_topic_mastery_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_topic_mastery" ADD CONSTRAINT "student_topic_mastery_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "course_question_topics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_topic_mastery" ADD CONSTRAINT "student_topic_mastery_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_generated_contents" ADD CONSTRAINT "ai_generated_contents_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_generated_contents" ADD CONSTRAINT "ai_generated_contents_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_generated_contents" ADD CONSTRAINT "ai_generated_contents_quiz_id_fkey" FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_generated_contents" ADD CONSTRAINT "ai_generated_contents_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_generated_contents" ADD CONSTRAINT "ai_generated_contents_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_sessions" ADD CONSTRAINT "practice_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_sessions" ADD CONSTRAINT "practice_sessions_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_sessions" ADD CONSTRAINT "practice_sessions_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "course_question_topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_sessions" ADD CONSTRAINT "practice_sessions_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flashcards" ADD CONSTRAINT "flashcards_source_content_id_fkey" FOREIGN KEY ("source_content_id") REFERENCES "ai_generated_contents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_tutor_conversations" ADD CONSTRAINT "ai_tutor_conversations_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

