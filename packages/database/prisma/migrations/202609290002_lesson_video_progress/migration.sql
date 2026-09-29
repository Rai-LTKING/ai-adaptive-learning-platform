CREATE TABLE "lesson_video_progress" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "lesson_id" TEXT NOT NULL,
    "video_url" TEXT NOT NULL,
    "duration_seconds" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "watched_seconds" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "last_position" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "last_heartbeat_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lesson_video_progress_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "lesson_video_progress_user_id_lesson_id_key" ON "lesson_video_progress"("user_id", "lesson_id");

ALTER TABLE "lesson_video_progress" ADD CONSTRAINT "lesson_video_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lesson_video_progress" ADD CONSTRAINT "lesson_video_progress_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
