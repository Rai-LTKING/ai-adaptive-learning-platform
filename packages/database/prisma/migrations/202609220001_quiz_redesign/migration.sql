-- CreateEnum
CREATE TYPE "QuizStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CLOSED');

-- CreateEnum
CREATE TYPE "AttemptStatus" AS ENUM ('IN_PROGRESS', 'AUTO_GRADING', 'PENDING_MANUAL', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "DifficultyLevel" AS ENUM ('EASY', 'MEDIUM', 'HARD');

-- CreateEnum
CREATE TYPE "BloomLevel" AS ENUM ('REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYZE', 'EVALUATE', 'CREATE');

-- CreateEnum
CREATE TYPE "XmlSnapshotKind" AS ENUM ('BLUEPRINT', 'QUIZ_PACKAGE');

-- CreateEnum
CREATE TYPE "TemplateVisibility" AS ENUM ('PRIVATE', 'RESTRICTED', 'PUBLIC');

-- CreateEnum
CREATE TYPE "TemplateStatus" AS ENUM ('ACTIVE', 'HIDDEN', 'REMOVED');

-- CreateEnum
CREATE TYPE "TemplateReportStatus" AS ENUM ('OPEN', 'RESOLVED', 'DISMISSED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "QuestionType" ADD VALUE 'SINGLE_CHOICE';
ALTER TYPE "QuestionType" ADD VALUE 'MULTIPLE_CHOICE';
ALTER TYPE "QuestionType" ADD VALUE 'YES_NO';
ALTER TYPE "QuestionType" ADD VALUE 'FILL_BLANK';
ALTER TYPE "QuestionType" ADD VALUE 'ESSAY';
ALTER TYPE "QuestionType" ADD VALUE 'NUMERIC';
ALTER TYPE "QuestionType" ADD VALUE 'MATCHING';
ALTER TYPE "QuestionType" ADD VALUE 'ORDERING';
ALTER TYPE "QuestionType" ADD VALUE 'DROPDOWN';
ALTER TYPE "QuestionType" ADD VALUE 'RATING';
ALTER TYPE "QuestionType" ADD VALUE 'LIKERT';
ALTER TYPE "QuestionType" ADD VALUE 'IMAGE_CHOICE';
ALTER TYPE "QuestionType" ADD VALUE 'HOTSPOT';
ALTER TYPE "QuestionType" ADD VALUE 'DRAG_DROP';
ALTER TYPE "QuestionType" ADD VALUE 'CODE';
ALTER TYPE "QuestionType" ADD VALUE 'FILE_UPLOAD';

-- AlterTable
ALTER TABLE "questions" ADD COLUMN     "answer_key" JSONB,
ADD COLUMN     "bank_revision_id" TEXT,
ADD COLUMN     "bloom_level" "BloomLevel",
ADD COLUMN     "content_blocks" JSONB,
ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "difficulty" "DifficultyLevel",
ADD COLUMN     "grading_config" JSONB,
ADD COLUMN     "interaction_config" JSONB,
ADD COLUMN     "learning_outcome_id" TEXT,
ADD COLUMN     "order_index" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "points" DOUBLE PRECISION NOT NULL DEFAULT 1,
ADD COLUMN     "topic_id" TEXT,
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "correct_answer" DROP NOT NULL;

-- AlterTable
ALTER TABLE "quiz_attempts" ADD COLUMN     "earned_points" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "grading_error" TEXT,
ADD COLUMN     "provisional_score" DOUBLE PRECISION,
ADD COLUMN     "status" "AttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
ADD COLUMN     "submitted_at" TIMESTAMP(3),
ADD COLUMN     "total_points" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "quizzes" ADD COLUMN     "status" "QuizStatus" NOT NULL DEFAULT 'DRAFT',
ADD COLUMN     "total_points" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Backfill the legacy quiz data before the new API starts using structured answers.
UPDATE "questions"
SET "content_blocks" = jsonb_build_array(jsonb_build_object('id', 'text-1', 'type', 'text', 'text', "content")),
    "grading_config" = '{}'::jsonb,
    "answer_key" = CASE
      WHEN "type" = 'MCQ' THEN jsonb_build_object('optionId', "correct_answer")
      WHEN "type" IN ('TRUE_FALSE') THEN jsonb_build_object('value', lower("correct_answer"))
      ELSE jsonb_build_object('acceptedAnswers', jsonb_build_array("correct_answer"))
    END
WHERE "correct_answer" IS NOT NULL;

UPDATE "quizzes" q
SET "status" = 'PUBLISHED',
    "total_points" = COALESCE((SELECT SUM("points") FROM "questions" WHERE "quiz_id" = q."id"), 0);

UPDATE "quiz_attempts"
SET "status" = 'COMPLETED',
    "submitted_at" = COALESCE("finished_at", "started_at"),
    "provisional_score" = "score";

-- CreateTable
CREATE TABLE "course_question_topics" (
    "id" TEXT NOT NULL,
    "course_id" TEXT NOT NULL,
    "parent_id" TEXT,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "order_index" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "course_question_topics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "course_learning_outcomes" (
    "id" TEXT NOT NULL,
    "course_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "course_learning_outcomes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_bank_items" (
    "id" TEXT NOT NULL,
    "course_id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "current_version" INTEGER NOT NULL DEFAULT 1,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "question_bank_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_bank_revisions" (
    "id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "type" "QuestionType" NOT NULL,
    "content" TEXT NOT NULL,
    "content_blocks" JSONB,
    "options" JSONB,
    "interaction_config" JSONB,
    "answer_key" JSONB NOT NULL,
    "grading_config" JSONB NOT NULL,
    "explanation" TEXT,
    "explanation_blocks" JSONB,
    "points" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "topic_id" TEXT,
    "learning_outcome_id" TEXT,
    "bloom_level" "BloomLevel",
    "difficulty" "DifficultyLevel",
    "tags" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_bank_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_blueprints" (
    "id" TEXT NOT NULL,
    "quiz_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "title" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quiz_blueprints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_blueprint_rows" (
    "id" TEXT NOT NULL,
    "blueprint_id" TEXT NOT NULL,
    "topic_id" TEXT,
    "learning_outcome_id" TEXT,
    "bloom_level" "BloomLevel",
    "difficulty" "DifficultyLevel",
    "question_type" "QuestionType",
    "target_count" INTEGER NOT NULL,
    "points_per_question" DOUBLE PRECISION NOT NULL,
    "order_index" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "quiz_blueprint_rows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_xml_snapshots" (
    "id" TEXT NOT NULL,
    "quiz_id" TEXT,
    "kind" "XmlSnapshotKind" NOT NULL,
    "schema_version" TEXT NOT NULL DEFAULT '1.0',
    "version" INTEGER NOT NULL,
    "storage_url" TEXT NOT NULL,
    "storage_public_id" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quiz_xml_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_attempt_answers" (
    "id" TEXT NOT NULL,
    "attempt_id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "answer_payload" JSONB,
    "auto_score" DOUBLE PRECISION,
    "manual_score" DOUBLE PRECISION,
    "final_score" DOUBLE PRECISION,
    "is_correct" BOOLEAN,
    "feedback" TEXT,
    "graded_by" TEXT,
    "graded_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quiz_attempt_answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "answer_key_revisions" (
    "id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "changed_by" TEXT NOT NULL,
    "previous_key" JSONB,
    "new_key" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "affected_attempts" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "answer_key_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shared_quiz_templates" (
    "id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "course_id" TEXT,
    "source_quiz_id" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "subject" TEXT,
    "tags" JSONB,
    "visibility" "TemplateVisibility" NOT NULL DEFAULT 'PRIVATE',
    "status" "TemplateStatus" NOT NULL DEFAULT 'ACTIVE',
    "current_version" INTEGER NOT NULL DEFAULT 1,
    "view_count" INTEGER NOT NULL DEFAULT 0,
    "download_count" INTEGER NOT NULL DEFAULT 0,
    "use_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shared_quiz_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shared_quiz_template_versions" (
    "id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "xml_snapshot_id" TEXT NOT NULL,
    "question_count" INTEGER NOT NULL,
    "total_points" DOUBLE PRECISION NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shared_quiz_template_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shared_quiz_template_access" (
    "id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "grantee_id" TEXT,
    "link_token_hash" TEXT,
    "expires_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shared_quiz_template_access_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shared_quiz_template_reports" (
    "id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "reporter_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "TemplateReportStatus" NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMP(3),

    CONSTRAINT "shared_quiz_template_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shared_quiz_template_copies" (
    "id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "template_version_id" TEXT NOT NULL,
    "target_quiz_id" TEXT NOT NULL,
    "copied_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shared_quiz_template_copies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "course_question_topics_course_id_code_key" ON "course_question_topics"("course_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "course_learning_outcomes_course_id_code_key" ON "course_learning_outcomes"("course_id", "code");

-- CreateIndex
CREATE INDEX "question_bank_items_course_id_is_archived_idx" ON "question_bank_items"("course_id", "is_archived");

-- CreateIndex
CREATE INDEX "question_bank_revisions_type_difficulty_bloom_level_idx" ON "question_bank_revisions"("type", "difficulty", "bloom_level");

-- CreateIndex
CREATE UNIQUE INDEX "question_bank_revisions_item_id_version_key" ON "question_bank_revisions"("item_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_blueprints_quiz_id_key" ON "quiz_blueprints"("quiz_id");

-- CreateIndex
CREATE INDEX "quiz_blueprint_rows_blueprint_id_order_index_idx" ON "quiz_blueprint_rows"("blueprint_id", "order_index");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_xml_snapshots_quiz_id_kind_version_key" ON "quiz_xml_snapshots"("quiz_id", "kind", "version");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_attempt_answers_attempt_id_question_id_key" ON "quiz_attempt_answers"("attempt_id", "question_id");

-- CreateIndex
CREATE INDEX "answer_key_revisions_question_id_created_at_idx" ON "answer_key_revisions"("question_id", "created_at");

-- CreateIndex
CREATE INDEX "shared_quiz_templates_visibility_status_updated_at_idx" ON "shared_quiz_templates"("visibility", "status", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "shared_quiz_template_versions_template_id_version_key" ON "shared_quiz_template_versions"("template_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "shared_quiz_template_access_link_token_hash_key" ON "shared_quiz_template_access"("link_token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "shared_quiz_template_access_template_id_grantee_id_key" ON "shared_quiz_template_access"("template_id", "grantee_id");

-- CreateIndex
CREATE UNIQUE INDEX "shared_quiz_template_reports_template_id_reporter_id_key" ON "shared_quiz_template_reports"("template_id", "reporter_id");

-- CreateIndex
CREATE UNIQUE INDEX "shared_quiz_template_copies_template_version_id_target_quiz_key" ON "shared_quiz_template_copies"("template_version_id", "target_quiz_id");

-- CreateIndex
CREATE INDEX "questions_quiz_id_order_index_idx" ON "questions"("quiz_id", "order_index");

-- CreateIndex
CREATE INDEX "questions_bank_revision_id_idx" ON "questions"("bank_revision_id");

-- CreateIndex
CREATE INDEX "quiz_attempts_quiz_id_user_id_started_at_idx" ON "quiz_attempts"("quiz_id", "user_id", "started_at");

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_bank_revision_id_fkey" FOREIGN KEY ("bank_revision_id") REFERENCES "question_bank_revisions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "course_question_topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_learning_outcome_id_fkey" FOREIGN KEY ("learning_outcome_id") REFERENCES "course_learning_outcomes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_question_topics" ADD CONSTRAINT "course_question_topics_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_question_topics" ADD CONSTRAINT "course_question_topics_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "course_question_topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_learning_outcomes" ADD CONSTRAINT "course_learning_outcomes_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_bank_items" ADD CONSTRAINT "question_bank_items_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_bank_items" ADD CONSTRAINT "question_bank_items_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_bank_revisions" ADD CONSTRAINT "question_bank_revisions_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "question_bank_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_bank_revisions" ADD CONSTRAINT "question_bank_revisions_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "course_question_topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_bank_revisions" ADD CONSTRAINT "question_bank_revisions_learning_outcome_id_fkey" FOREIGN KEY ("learning_outcome_id") REFERENCES "course_learning_outcomes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_blueprints" ADD CONSTRAINT "quiz_blueprints_quiz_id_fkey" FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_blueprint_rows" ADD CONSTRAINT "quiz_blueprint_rows_blueprint_id_fkey" FOREIGN KEY ("blueprint_id") REFERENCES "quiz_blueprints"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_blueprint_rows" ADD CONSTRAINT "quiz_blueprint_rows_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "course_question_topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_blueprint_rows" ADD CONSTRAINT "quiz_blueprint_rows_learning_outcome_id_fkey" FOREIGN KEY ("learning_outcome_id") REFERENCES "course_learning_outcomes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_xml_snapshots" ADD CONSTRAINT "quiz_xml_snapshots_quiz_id_fkey" FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_attempt_answers" ADD CONSTRAINT "quiz_attempt_answers_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "quiz_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_attempt_answers" ADD CONSTRAINT "quiz_attempt_answers_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer_key_revisions" ADD CONSTRAINT "answer_key_revisions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answer_key_revisions" ADD CONSTRAINT "answer_key_revisions_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_quiz_templates" ADD CONSTRAINT "shared_quiz_templates_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_quiz_templates" ADD CONSTRAINT "shared_quiz_templates_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_quiz_templates" ADD CONSTRAINT "shared_quiz_templates_source_quiz_id_fkey" FOREIGN KEY ("source_quiz_id") REFERENCES "quizzes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_quiz_template_versions" ADD CONSTRAINT "shared_quiz_template_versions_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "shared_quiz_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_quiz_template_versions" ADD CONSTRAINT "shared_quiz_template_versions_xml_snapshot_id_fkey" FOREIGN KEY ("xml_snapshot_id") REFERENCES "quiz_xml_snapshots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_quiz_template_access" ADD CONSTRAINT "shared_quiz_template_access_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "shared_quiz_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_quiz_template_access" ADD CONSTRAINT "shared_quiz_template_access_grantee_id_fkey" FOREIGN KEY ("grantee_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_quiz_template_reports" ADD CONSTRAINT "shared_quiz_template_reports_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "shared_quiz_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_quiz_template_reports" ADD CONSTRAINT "shared_quiz_template_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_quiz_template_copies" ADD CONSTRAINT "shared_quiz_template_copies_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "shared_quiz_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_quiz_template_copies" ADD CONSTRAINT "shared_quiz_template_copies_template_version_id_fkey" FOREIGN KEY ("template_version_id") REFERENCES "shared_quiz_template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_quiz_template_copies" ADD CONSTRAINT "shared_quiz_template_copies_target_quiz_id_fkey" FOREIGN KEY ("target_quiz_id") REFERENCES "quizzes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

