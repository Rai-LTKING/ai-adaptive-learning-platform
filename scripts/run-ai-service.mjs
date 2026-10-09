/**
 * Chạy ai-service (FastAPI) bằng Python trong services/ai-service/.venv, trên cả Windows và Linux/macOS.
 *   npm run dev:ai            # có --reload
 *   node scripts/run-ai-service.mjs --no-reload
 * Cài đặt lần đầu: xem services/ai-service/README.md
 */
import { runAiPython } from './ai-python.mjs';

const port = process.env.AI_SERVICE_PORT || '8000';
const args = ['-m', 'uvicorn', 'app.main:app', '--host', '0.0.0.0', '--port', port];
if (!process.argv.includes('--no-reload')) args.push('--reload', '--reload-dir', 'app');

runAiPython(args);
