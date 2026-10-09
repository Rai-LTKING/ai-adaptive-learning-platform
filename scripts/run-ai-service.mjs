/**
 * Chạy ai-service (FastAPI) bằng Python trong services/ai-service/.venv, trên cả Windows và Linux/macOS.
 *   npm run dev:ai                 # Linux/macOS: tự reload khi sửa code; Windows: không reload (xem dưới)
 *   npm run dev:ai -- --reload     # bật reload kể cả trên Windows
 *   npm run dev:ai -- --no-reload  # tắt reload
 *
 * Trên Windows, `uvicorn --reload` dừng worker cũ bằng CTRL_C_EVENT gửi cho cả console; với Python cài
 * từ Microsoft Store + venv, worker thường không nhận được nên reload bị treo. Vì vậy mặc định tắt:
 * sửa code Python thì Ctrl+C rồi chạy lại. Đổi model / key trong .env vẫn có hiệu lực ngay, không cần restart.
 * Cài đặt lần đầu: xem services/ai-service/README.md
 */
import { runAiPython } from './ai-python.mjs';

const port = process.env.AI_SERVICE_PORT || '8000';
const args = ['-m', 'uvicorn', 'app.main:app', '--host', '0.0.0.0', '--port', port];
const wantsReload = process.argv.includes('--reload') || (process.platform !== 'win32' && !process.argv.includes('--no-reload'));
if (wantsReload) args.push('--reload', '--reload-dir', 'app');

runAiPython(args);
