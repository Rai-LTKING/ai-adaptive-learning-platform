/** Thống kê và cấu hình AI / LLM cho Admin (ai-service `/api/ai/admin/*`). */
export interface AiDailyRow {
  day: string;
  feature: string;
  calls: number;
  errors: number;
}

export interface AiLlmProviderStatus {
  name: string;
  available: boolean;
}

export interface AiLlmRuntimeStatus {
  configured: boolean;
  providers: AiLlmProviderStatus[];
  models: { chat: string[]; fast: string[] };
  reasoning: { chat: string | null; fast: string | null };
  base_urls?: { proxy?: string; gemini?: string };
  timeout_seconds?: number;
}

export interface AiLlmPreset {
  id: string;
  name: string;
  llm_base_url: string;
  proxy_api_key_masked: string;
  has_proxy_api_key: boolean;
  gemini_base_url: string;
  gemini_api_key_masked: string;
  has_gemini_api_key: boolean;
  llm_model_chat: string;
  llm_model_fast: string;
  llm_model_fallbacks: string;
  llm_reasoning_chat: string;
  llm_reasoning_fast: string;
  llm_timeout_seconds: number;
}

export interface AiLlmConfig {
  llm_base_url: string;
  proxy_api_key_masked: string;
  has_proxy_api_key: boolean;
  gemini_base_url: string;
  gemini_api_key_masked: string;
  has_gemini_api_key: boolean;
  llm_model_chat: string;
  llm_model_fast: string;
  llm_model_fallbacks: string;
  llm_reasoning_chat: string;
  llm_reasoning_fast: string;
  llm_timeout_seconds: number;
  presets: AiLlmPreset[];
  has_custom_override: boolean;
  status: AiLlmRuntimeStatus;
}

export interface AiLlmConfigUpdateInput {
  llm_base_url?: string;
  proxy_api_key?: string;
  clear_proxy_api_key?: boolean;
  gemini_base_url?: string;
  gemini_api_key?: string;
  clear_gemini_api_key?: boolean;
  llm_model_chat?: string;
  llm_model_fast?: string;
  llm_model_fallbacks?: string;
  llm_reasoning_chat?: string;
  llm_reasoning_fast?: string;
  llm_timeout_seconds?: number;
  sync_env?: boolean;
}

export interface AiModelDiscoveryResult {
  providers: Record<string, string[]>;
  errors: Record<string, string>;
  warnings: Record<string, string[]>;
}

export interface AiLlmTestResult {
  ok: boolean;
  role: 'chat' | 'fast';
  provider?: string;
  model?: string;
  latency_ms?: number;
  fallback_used?: boolean;
  truncated?: boolean;
  reply?: string;
  error?: string;
  warnings?: Record<string, string[]>;
}

export interface QuickProviderTemplate {
  id: string;
  label: string;
  description: string;
  llm_base_url?: string;
  gemini_base_url?: string;
  llm_model_chat: string;
  llm_model_fast: string;
  llm_model_fallbacks: string;
  llm_reasoning_chat: string;
  llm_reasoning_fast: string;
}

export const QUICK_PROVIDER_TEMPLATES: QuickProviderTemplate[] = [
  {
    id: 'gcli',
    label: 'GCLI Proxy',
    description: 'Proxy Gemini CLI chuẩn OpenAI-compatible (gcli.ggchan.dev)',
    llm_base_url: 'https://gcli.ggchan.dev/v1',
    llm_model_chat: 'pg-gemini-3.8-flash',
    llm_model_fast: 'pg-gemini-3.8-flash',
    llm_model_fallbacks: 'pg-gemini-3.8-flash',
    llm_reasoning_chat: 'low',
    llm_reasoning_fast: 'none',
  },
  {
    id: 'catiecli',
    label: 'CatieCLI Proxy',
    description: 'Proxy Gemini CLI dự phòng (catiecli.sukaka.top)',
    llm_base_url: 'https://catiecli.sukaka.top/v1',
    llm_model_chat: 'build-抗截断-gemini-3.8-flash',
    llm_model_fast: 'build-抗截断-gemini-3.8-flash',
    llm_model_fallbacks: 'build-抗截断-gemini-3.8-flash',
    llm_reasoning_chat: 'low',
    llm_reasoning_fast: 'none',
  },
  {
    id: 'gemini-direct',
    label: 'Google AI Studio',
    description: 'Gemini API chính thức trực tiếp từ Google (generativelanguage.googleapis.com)',
    gemini_base_url: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    llm_model_chat: 'gemini-2.5-flash',
    llm_model_fast: 'gemini-2.5-flash',
    llm_model_fallbacks: 'gemini-2.5-flash-lite',
    llm_reasoning_chat: 'low',
    llm_reasoning_fast: 'none',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    description: 'Cổng tổng hợp đa model OpenAI-compatible (openrouter.ai)',
    llm_base_url: 'https://openrouter.ai/api/v1',
    llm_model_chat: 'google/gemini-2.5-flash',
    llm_model_fast: 'google/gemini-2.5-flash',
    llm_model_fallbacks: 'openai/gpt-4o-mini',
    llm_reasoning_chat: '',
    llm_reasoning_fast: '',
  },
  {
    id: 'groq',
    label: 'Groq Cloud',
    description: 'Suy luận tốc độ cao LPU (api.groq.com)',
    llm_base_url: 'https://api.groq.com/openai/v1',
    llm_model_chat: 'llama-3.3-70b-versatile',
    llm_model_fast: 'llama-3.1-8b-instant',
    llm_model_fallbacks: 'llama-3.1-8b-instant',
    llm_reasoning_chat: '',
    llm_reasoning_fast: '',
  },
];

export const FEATURE_LABELS: Record<string, string> = {
  TUTOR: 'AI Tutor',
  TUTOR_CONDENSE: 'Tutor (viết lại câu hỏi)',
  SEARCH: 'Tìm kiếm ngữ nghĩa',
  GEN_SUMMARY: 'Tóm tắt bài',
  GEN_NOTES: 'Ghi chú học tập',
  GEN_QUIZ: 'Sinh câu hỏi quiz',
  GEN_PRACTICE: 'Câu luyện tập',
  GEN_FLASHCARDS: 'Thẻ ghi nhớ',
};

export function featureLabel(feature: string): string {
  return FEATURE_LABELS[feature] || feature;
}

/** Gom dòng (ngày, chức năng) thành một dòng mỗi ngày cho biểu đồ cột chồng; ngày không có dữ liệu = 0. */
export function pivotDaily(rows: AiDailyRow[], days: number, today = new Date()): { data: Array<Record<string, number | string>>; features: string[] } {
  const features = Array.from(new Set(rows.map((row) => row.feature))).sort();
  const byDay = new Map<string, Record<string, number | string>>();
  for (let offset = days - 1; offset >= 0; offset--) {
    const date = new Date(today.getTime() + 7 * 3600_000 - offset * 86400_000).toISOString().slice(0, 10);
    byDay.set(date, { day: date.slice(5), ...Object.fromEntries(features.map((feature) => [feature, 0])) });
  }
  for (const row of rows) {
    const entry = byDay.get(row.day);
    if (entry) entry[row.feature] = Number(entry[row.feature] || 0) + Number(row.calls);
  }
  return { data: Array.from(byDay.values()), features };
}

export function percent(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${Math.round(value * 1000) / 10}%`;
}

/**
 * Chuẩn hóa URL của ai-service:
 * - Bỏ khoảng trắng và dấu `/` cuối.
 * - Nếu chỉ nhập origin (vd. `http://localhost:8000` hoặc `https://ai-backup.onrender.com`), tự động nối `/api/ai`.
 */
export function normalizeAiBaseUrl(input: string | null | undefined): string {
  const cleaned = (input ?? '').trim().replace(/\/+$/, '');
  if (!cleaned) return '';
  if (cleaned.endsWith('/api/ai')) return cleaned;
  if (cleaned.endsWith('/api')) return `${cleaned}/ai`;
  return `${cleaned}/api/ai`;
}

export function compactNumber(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(value);
}
