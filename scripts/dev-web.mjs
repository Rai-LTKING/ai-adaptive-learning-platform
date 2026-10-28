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

async function warm() {
  if (process.env.WARM === '0') return;
  if (!(await waitForServer())) return;
  const started = Date.now();
  let ok = 0;
  for (const route of ROUTES) {
    try {
      await fetch(`${BASE}${route}`, { signal: AbortSignal.timeout(120_000) });
      ok += 1;
    } catch {
      /* trang lỗi khi làm nóng không chặn dev server */
    }
  }
  console.log(`\n[warm] Đã biên dịch sẵn ${ok}/${ROUTES.length} trang trong ${Math.round((Date.now() - started) / 1000)}s — chuyển trang giờ sẽ nhanh.\n`);
}

void warm();
