/**
 * Chạy script quản trị của ai-service: node scripts/ai-cli.mjs <tên script> [tham số...]
 *   npm run ai:model -- gemini-3.8-flash      (scripts/use_model.py)
 *   npm run ai:check                          (scripts/check_llm.py)
 */
import { runAiPython } from './ai-python.mjs';

const [name, ...rest] = process.argv.slice(2);
if (!name || !/^[a-z_]+$/.test(name)) {
  console.error('Cách dùng: node scripts/ai-cli.mjs <use_model|check_llm> [tham số...]');
  process.exit(1);
}
runAiPython(['-m', `scripts.${name}`, ...rest]);
