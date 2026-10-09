/** Tìm Python trong services/ai-service/.venv (Windows / Linux / macOS) và chạy với UTF-8. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const serviceDir = path.join(rootDir, 'services', 'ai-service');

export function aiPython() {
  const python = process.platform === 'win32'
    ? path.join(serviceDir, '.venv', 'Scripts', 'python.exe')
    : path.join(serviceDir, '.venv', 'bin', 'python');
  if (!existsSync(python)) {
    console.error(`Chưa có virtualenv cho ai-service (${python}).\nXem hướng dẫn cài đặt: services/ai-service/README.md`);
    process.exit(1);
  }
  return python;
}

/**
 * Chạy Python của ai-service (dùng chung console); log tiếng Việt không lỗi trên console Windows
 * dùng code page khác UTF-8.
 *
 * Ctrl+C: Python ở cùng console / process group nên tự nhận tín hiệu — Node không chuyển tiếp hay
 * kill tiến trình con. Quan trọng với `uvicorn --reload` trên Windows: khi reload, uvicorn phát
 * CTRL_C_EVENT cho cả console để dừng worker cũ; nếu Node kill tiến trình con khi nhận tín hiệu này,
 * cả service sẽ tắt hẳn thay vì khởi động lại.
 */
export function runAiPython(args) {
  const child = spawn(aiPython(), args, {
    cwd: serviceDir,
    stdio: 'inherit',
    env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
  });
  child.on('exit', (code) => process.exit(code ?? 0));
  process.on('SIGINT', () => {});
  process.on('SIGTERM', () => child.kill('SIGTERM'));
  return child;
}
