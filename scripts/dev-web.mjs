/**
 * Chạy web ở chế độ dev rồi "làm nóng" các trang: `next dev` chỉ biên dịch một trang khi nó được mở lần đầu
 * (1–7 giây mỗi trang), nên lần bấm đầu tiên vào mỗi trang rất chậm. Script mở trước mọi trang chính để khi
 * người dùng bấm thì trang đã biên dịch xong.
 *
 *   npm run dev:web              # dev + làm nóng (mặc định)
 *   WARM=0 npm run dev:web       # chỉ chạy dev, không làm nóng
 *   npm run dev:web:cold         # như trên
 *
 * Demo / dùng thật: `npm run preview:web` (bản production, chuyển trang ~10–40ms).
 */
import { spawn } from 'node:child_process';
import net from 'node:net';

const PORT = Number(process.env.PORT || 3000);
const BASE = `http://localhost:${PORT}`;
// Route động dùng id giả: Next chỉ cần biên dịch mẫu route, trang tự báo "không tìm thấy" là đủ.
const ID = '00000000-0000-0000-0000-000000000000';
const ROUTES = [
  '/',
  '/login',
  '/student',
  `/courses/${ID}`,
  `/courses/${ID}/learn`,
  `/courses/${ID}/quiz/${ID}`,
  `/courses/${ID}/quiz/${ID}/take`,
  '/profile',
  `/profile/${ID}`,
  '/workspaces',
  `/workspaces/${ID}`,
  '/messages',
  '/assistant',
  '/instructor',
  '/instructor/quiz-library',
  `/courses/${ID}/quizzes/new`,
  `/courses/${ID}/quizzes/${ID}/edit`,
  '/admin',
  '/register',
  '/forgot-password',
  '/first-login-setup',
  '/already-logged-in',
];

/** Cổng đã có tiến trình khác giữ (thường là một dev server cũ chưa tắt) thì báo rõ thay vì để Next in stack trace. */
async function portInUse(port) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', (error) => resolve(error.code === 'EADDRINUSE'));
    probe.once('listening', () => probe.close(() => resolve(false)));
    probe.listen(port);
  });
}

if (await portInUse(PORT)) {
  console.error(
    `\nCổng ${PORT} đang bị một tiến trình khác dùng (thường là dev server cũ chưa tắt).\n` +
      `  Xem tiến trình:  netstat -ano | findstr :${PORT}\n` +
      `  Tắt tiến trình:  taskkill /PID <PID> /T /F\n` +
      `Sau đó chạy lại npm run dev:web.\n`,
  );
  process.exit(1);
}

const child = spawn('npm', ['run', 'dev', '--workspace=apps/web'], { stdio: 'inherit', shell: true });
const stop = () => {
  child.kill('SIGINT');
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
child.on('exit', (code) => process.exit(code ?? 0));

async function waitForServer() {
  for (let i = 0; i < 120; i += 1) {
    try {
      await fetch(`${BASE}/favicon.ico`, { signal: AbortSignal.timeout(2000) });
      return true;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  return false;
}

/**
 * Làm nóng kiểu "ưu tiên rồi song song" (đo trên máy dev: tuần tự 54s; kiểu này 39s, trang đăng nhập và bảng học tập
 * dùng được sau ~21s). Gửi nhiều yêu cầu cùng lúc để webpack gom vào một lượt biên dịch thay vì biên dịch lại phần chung.
 * Thời gian này chỉ là biên dịch mã một lần khi bật dev, không phụ thuộc lượng dữ liệu.
 */
// Trang đầu tiên của từng vai trò: đăng nhập, bảng học tập (SV), dashboard giảng viên, quản trị.
const PRIORITY = ['/login', '/student', '/instructor', '/admin'];

async function hit(routes) {
  const results = await Promise.allSettled(routes.map((route) => fetch(`${BASE}${route}`, { signal: AbortSignal.timeout(180_000) })));
  return results.filter((r) => r.status === 'fulfilled').length;
}

async function warm() {
  if (process.env.WARM === '0') return;
  if (!(await waitForServer())) return;
  const started = Date.now();
  const seconds = () => Math.round((Date.now() - started) / 1000);
  const first = await hit(PRIORITY);
  console.log(`
[warm] Trang đăng nhập và trang chủ của sinh viên, giảng viên, admin đã sẵn sàng (${seconds()}s). Đang biên dịch các trang còn lại ở nền…
`);
  const rest = await hit(ROUTES.filter((route) => !PRIORITY.includes(route)));
  console.log(`
[warm] Đã biên dịch sẵn ${first + rest}/${ROUTES.length} trang trong ${seconds()}s — chuyển trang giờ sẽ nhanh.
`);
}

void warm();
