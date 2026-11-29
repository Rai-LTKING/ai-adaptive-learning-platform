import { createApp } from './app';
import { verifySmtpConnection } from './services/mail.service';
import { initRedis } from './services/redis.service';
import { startDeadlineReminders } from './modules/notification/deadline-reminders';

const app = createApp();
const PORT = process.env.PORT || 4000;

app.listen(PORT, async () => {
  console.log(`
🚀 LMS Core & Auth Service running at: http://localhost:${PORT}
📚 API Health Check: http://localhost:${PORT}/api/health
✨ Authentication & Role RBAC (STUDENT, INSTRUCTOR, ADMIN) Ready!
📧 Gmail SMTP OTP Verification Ready!
  `);

  await verifySmtpConnection();
  initRedis();
  startDeadlineReminders();
});
