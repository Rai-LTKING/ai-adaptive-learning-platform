import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';

// Load environment variables from local or root
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import authRoutes from './routes/auth.routes';
import categoryRoutes from './routes/category.routes';
import courseRoutes from './routes/course.routes';
import lessonRoutes from './routes/lesson.routes';
import quizRoutes from './routes/quiz.routes';
import enrollmentRoutes from './routes/enrollment.routes';
import activityRoutes from './routes/activity.routes';
import { uploadRouter } from './routes/upload.routes';
import { calendarRouter } from './routes/calendar.routes';
import { statsRouter } from './routes/stats.routes';
import { assignmentRouter } from './routes/assignment.routes';
import { gradeRouter } from './routes/grade.routes';
import { notificationRouter } from './routes/notification.routes';
import { quizTemplateRouter } from './routes/quiz-template.routes';
import { quizAuthoringRouter } from './routes/quiz-authoring.routes';
import { quizAttemptRouter } from './routes/quiz-attempt.routes';
import { gradingRouter } from './routes/grading.routes';
import { queryStats } from './prisma';
import { jsonResponse } from './middlewares/json-response';
import { invalidateCatalogOnWrite } from './modules/cache/catalog-cache';

/**
 * Ứng dụng Express của lms-api (không lắng nghe cổng): index.ts dùng để chạy server, test route dựng app trên
 * cổng ngẫu nhiên với database `_test`.
 */
export function createApp() {
  const app = express();

  // Middlewares
  app.use(cors({
    origin: '*',
    credentials: true
  }));
  app.use(jsonResponse());
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  // Request logging in dev (tắt khi chạy test để log không lấn kết quả).
  if (process.env.NODE_ENV !== 'test') {
    app.use((req, res, next) => {
      console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
      next();
    });
  }

  // Health check
  app.get('/api/health', (req: Request, res: Response) => {
    res.json({
      status: 'healthy',
      service: 'LMS Core & Auth API Service',
      timestamp: new Date().toISOString()
    });
  });

  // Chỉ khi QUERY_STATS=1 (script đo hiệu năng): số câu SQL đã chạy kể từ khi khởi động.
  if (queryStats.enabled) {
    app.get('/__debug/query-count', (_req, res) => {
      res.json({ count: queryStats.count });
    });
  }

  // Ghi của giảng viên/admin vào nội dung khóa học làm mới cache danh mục & chi tiết khóa.
  app.use(['/api/courses', '/api/categories', '/api/lessons', '/api/quizzes'], invalidateCatalogOnWrite());

  // Register routes
  app.use('/api/auth', authRoutes);
  app.use('/api/categories', categoryRoutes);
  app.use('/api/stats', statsRouter);
  app.use('/api/grades', gradeRouter);
  app.use('/api/courses', gradeRouter);
  app.use('/api/courses', courseRoutes);
  app.use('/api/lessons', lessonRoutes);
  app.use('/api/quizzes', quizAttemptRouter);
  app.use('/api/quizzes', quizRoutes);
  app.use('/api/quizzes', quizAuthoringRouter);
  app.use('/api/quiz-templates', quizTemplateRouter);
  app.use('/api/enrollments', enrollmentRoutes);
  app.use('/api/activity-logs', activityRoutes);
  app.use('/api/upload', uploadRouter);
  app.use('/api/calendar', calendarRouter);
  app.use('/api/notifications', notificationRouter);
  app.use('/api/grading', gradingRouter);
  app.use('/api', assignmentRouter);

  // Global Error Handler
  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    console.error('Unhandled Server Error:', err);
    if (err.type === 'entity.too.large' || err.status === 413) {
      return res.status(413).json({
        success: false,
        message: 'Dung lượng dữ liệu bài học gửi lên quá lớn (vượt quá giới hạn 50MB).',
      });
    }
    res.status(err.status || 500).json({
      success: false,
      message: err.message || 'Đã xảy ra lỗi máy chủ nội bộ.',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  });

  return app;
}
