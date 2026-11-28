import express, { Request, Response, NextFunction } from 'express';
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
import { securityMiddleware } from './middlewares/security';
import { describeServerError } from './middlewares/server-error';
import { invalidateCatalogOnWrite } from './modules/cache/catalog-cache';

/**
 * Ứng dụng Express của lms-api (không lắng nghe cổng): index.ts dùng để chạy server, test route dựng app trên
 * cổng ngẫu nhiên với database `_test`.
 */
export function createApp() {
  const app = express();

  // Middlewares
  app.disable('x-powered-by');
  app.use(securityMiddleware());
  app.use(jsonResponse());
  // Nội dung bài học (HTML có bảng, ảnh nhúng) và bộ câu hỏi quiz được phép lớn hơn; còn lại 1MB là đủ.
  app.use('/api/lessons', express.json({ limit: '10mb' }));
  app.use('/api/quizzes', express.json({ limit: '5mb' }));
  app.use('/api/quiz-templates', express.json({ limit: '5mb' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ limit: '1mb', extended: true }));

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

  // Đường dẫn API không tồn tại: trả JSON như mọi lỗi khác (trước đây là trang HTML "Cannot GET" của Express).
  app.use('/api', (req: Request, res: Response) => {
    res.status(404).json({ success: false, message: 'Không tìm thấy API này.' });
  });

  // Global Error Handler
  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    if (err.type === 'entity.too.large' || err.status === 413) {
      return res.status(413).json({ success: false, message: 'Dữ liệu gửi lên quá lớn.' });
    }
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ success: false, message: 'Dữ liệu JSON không hợp lệ.' });
    }
    const { status, body } = describeServerError(err);
    if (status >= 500) console.error('Unhandled Server Error:', req.method, req.originalUrl, err);
    res.status(status).json(body);
  });

  return app;
}
