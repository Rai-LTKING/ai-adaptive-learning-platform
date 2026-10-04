/**
 * Chạy ai-service (FastAPI) bằng Python trong services/ai-service/.venv, trên cả Windows và Linux/macOS.
 *   npm run dev:ai            # có --reload
 *   node scripts/run-ai-service.mjs --no-reload
 * Cài đặt lần đầu: xem services/ai-service/README.md
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serviceDir = path.join(root, 'services', 'ai-service');
const python = process.platform === 'win32'
  ? path.join(serviceDir, '.venv', 'Scripts', 'python.exe')
  : path.join(serviceDir, '.venv', 'bin', 'python');

if (!existsSync(python)) {
  console.error(`Chưa có virtualenv cho ai-service (${python}).\nTạo bằng: cd services/ai-service && python -m venv .venv && .venv/Scripts/pip install -r requirements.txt`);
  process.exit(1);
}

const port = process.env.AI_SERVICE_PORT || '8000';
const args = ['-m', 'uvicorn', 'app.main:app', '--host', '0.0.0.0', '--port', port];
if (!process.argv.includes('--no-reload')) args.push('--reload', '--reload-dir', 'app');

// Log tiếng Việt không lỗi trên console Windows dùng code page khác UTF-8.
const child = spawn(python, args, { cwd: serviceDir, stdio: 'inherit', env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' } });
child.on('exit', (code) => process.exit(code ?? 0));
process.on('SIGINT', () => child.kill('SIGINT'));
process.on('SIGTERM', () => child.kill('SIGTERM'));
