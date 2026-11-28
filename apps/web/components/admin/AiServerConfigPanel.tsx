'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Server,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_AI_BASE_URL,
  fetchAi,
  getAiBaseUrl,
  getCustomAiBaseUrl,
  normalizeAiBaseUrl,
  probeAiServerHealth,
  setCustomAiBaseUrl,
  type AiHealthProbeResult,
} from '../../lib/ai-api';
import {
  QUICK_PROVIDER_TEMPLATES,
  type AiLlmConfig,
  type AiLlmPreset,
  type AiLlmTestResult,
  type AiModelDiscoveryResult,
  type QuickProviderTemplate,
} from '../../lib/ai-admin';

interface Props {
  initialLlm?: AiLlmConfig | null;
  onConfigChanged?: () => void;
}

const REASONING_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Mặc định' },
  { value: 'none', label: 'Tắt' },
  { value: 'low', label: 'Thấp' },
  { value: 'medium', label: 'Vừa' },
  { value: 'high', label: 'Cao' },
];

const inputCls =
  'w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500';
const labelCls = 'block text-[11px] font-semibold text-slate-500 space-y-1';
const ghostBtn =
  'px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-50';

type ChipTone = 'ok' | 'bad' | 'muted';
const CHIP_TONE: Record<ChipTone, string> = {
  ok: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  bad: 'bg-rose-50 text-rose-700 border-rose-200',
  muted: 'bg-slate-50 text-slate-600 border-slate-200',
};

function StatusChip({ label, value, tone, title }: { label: string; value: string; tone: ChipTone; title?: string }) {
  return (
    <span title={title} className={`inline-flex max-w-full items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] ${CHIP_TONE[tone]}`}>
      <span className="opacity-70">{label}</span>
      <span className="font-semibold truncate">{value}</span>
    </span>
  );
}

function Notice({ notice }: { notice: { type: 'ok' | 'err'; text: string } | null }) {
  if (!notice) return null;
  const ok = notice.type === 'ok';
  return (
    <div
      className={`rounded-xl px-3 py-2 text-xs font-medium flex items-start gap-2 border ${
        ok ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'
      }`}
    >
      {ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
      <span className="break-words min-w-0">{notice.text}</span>
    </div>
  );
}

function KeyField({
  label,
  value,
  onChange,
  show,
  onToggleShow,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  onToggleShow: () => void;
  placeholder: string;
}) {
  return (
    <label className={labelCls}>
      <span>{label}</span>
      <div className="relative flex items-center">
        <input
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete="off"
          className={`${inputCls} pr-9 font-mono`}
        />
        <button
          type="button"
          onClick={onToggleShow}
          className="absolute right-2.5 text-slate-400 hover:text-slate-600"
          aria-label={show ? 'Ẩn key' : 'Hiện key'}
        >
          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </label>
  );
}

export default function AiServerConfigPanel({ initialLlm, onConfigChanged }: Props) {
  // 1. Địa chỉ máy chủ AI Service (Frontend Endpoint Override)
  const [activeAiUrl, setActiveAiUrl] = useState<string>(() => getAiBaseUrl());
  const [customAiUrlInput, setCustomAiUrlInput] = useState<string>(() => getCustomAiBaseUrl() || getAiBaseUrl());
  const [isCustomEndpoint, setIsCustomEndpoint] = useState<boolean>(() => Boolean(getCustomAiBaseUrl()));
  const [healthProbe, setHealthProbe] = useState<AiHealthProbeResult | null>(null);
  const [probingHealth, setProbingHealth] = useState<boolean>(false);
  const [endpointNotice, setEndpointNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // 2. Cấu hình LLM trên AI Service
  const [llmConfig, setLlmConfig] = useState<AiLlmConfig | null>(initialLlm ?? null);
  const [loadingLlm, setLoadingLlm] = useState<boolean>(!initialLlm);

  const [llmBaseUrl, setLlmBaseUrl] = useState<string>('https://gcli.ggchan.dev/v1');
  const [proxyApiKey, setProxyApiKey] = useState<string>('');
  const [showProxyKey, setShowProxyKey] = useState<boolean>(false);
  const [clearProxyKey, setClearProxyKey] = useState<boolean>(false);

  const [geminiBaseUrl, setGeminiBaseUrl] = useState<string>('https://generativelanguage.googleapis.com/v1beta/openai/');
  const [geminiApiKey, setGeminiApiKey] = useState<string>('');
  const [showGeminiKey, setShowGeminiKey] = useState<boolean>(false);
  const [clearGeminiKey, setClearGeminiKey] = useState<boolean>(false);

  const [modelChat, setModelChat] = useState<string>('');
  const [modelFast, setModelFast] = useState<string>('');
  const [modelFallbacks, setModelFallbacks] = useState<string>('');
  const [reasoningChat, setReasoningChat] = useState<string>('low');
  const [reasoningFast, setReasoningFast] = useState<string>('none');
  const [timeoutSeconds, setTimeoutSeconds] = useState<number>(60);
  const [syncEnv, setSyncEnv] = useState<boolean>(true);

  // 3. Khám phá danh sách Model, Test kết nối & Preset
  const [discoveringModels, setDiscoveringModels] = useState<boolean>(false);
  const [discovered, setDiscovered] = useState<AiModelDiscoveryResult | null>(null);
  const [modelSearch, setModelSearch] = useState<string>('');
  const [modelTargetRole, setModelTargetRole] = useState<'chat' | 'fast' | 'fallback'>('chat');

  const [testingLlm, setTestingLlm] = useState<boolean>(false);
  const [testPrompt, setTestPrompt] = useState<string>('Trả lời đúng 1 câu ngắn gọn bằng tiếng Việt: Hệ thống LMS thích ứng là gì?');
  const [testResult, setTestResult] = useState<AiLlmTestResult | null>(null);

  const [presetName, setPresetName] = useState<string>('');
  const [savingPreset, setSavingPreset] = useState<boolean>(false);
  const [activatingPresetId, setActivatingPresetId] = useState<string | null>(null);
  const [deletingPresetId, setDeletingPresetId] = useState<string | null>(null);

  const [savingLlm, setSavingLlm] = useState<boolean>(false);
  const [resettingLlm, setResettingLlm] = useState<boolean>(false);
  const [llmNotice, setLlmNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Giao diện: khung đổi máy chủ và form LLM chỉ mở khi cần.
  const [showEndpoint, setShowEndpoint] = useState<boolean>(false);
  const [showLlm, setShowLlm] = useState<boolean>(false);

  const populateForm = useCallback((cfg: AiLlmConfig) => {
    setLlmConfig(cfg);
    setLlmBaseUrl(cfg.llm_base_url || 'https://gcli.ggchan.dev/v1');
    setProxyApiKey('');
    setClearProxyKey(false);
    setGeminiBaseUrl(cfg.gemini_base_url || 'https://generativelanguage.googleapis.com/v1beta/openai/');
    setGeminiApiKey('');
    setClearGeminiKey(false);
    setModelChat(cfg.llm_model_chat || '');
    setModelFast(cfg.llm_model_fast || '');
    setModelFallbacks(cfg.llm_model_fallbacks || '');
    setReasoningChat(cfg.llm_reasoning_chat || '');
    setReasoningFast(cfg.llm_reasoning_fast || '');
    setTimeoutSeconds(Number(cfg.llm_timeout_seconds) || 60);
  }, []);

  useEffect(() => {
    if (initialLlm) {
      populateForm(initialLlm);
      setLoadingLlm(false);
    }
  }, [initialLlm, populateForm]);

  const checkHealth = useCallback(async (candidate?: string) => {
    setProbingHealth(true);
    try {
      const res = await probeAiServerHealth(candidate);
      setHealthProbe(res);
      return res;
    } finally {
      setProbingHealth(false);
    }
  }, []);

  const loadLlmConfig = useCallback(async () => {
    setLoadingLlm(true);
    try {
      const res = await fetchAi<{ llm: AiLlmConfig }>('/admin/llm');
      if (res?.llm) {
        populateForm(res.llm);
      }
    } catch (err: any) {
      setLlmNotice({ type: 'err', text: err.message || 'Không tải được cấu hình LLM từ máy chủ AI.' });
    } finally {
      setLoadingLlm(false);
    }
  }, [populateForm]);

  useEffect(() => {
    void checkHealth();
    if (!initialLlm) {
      void loadLlmConfig();
    }
  }, [checkHealth, initialLlm, loadLlmConfig]);

  const buildDraftPayload = () => ({
    llm_base_url: llmBaseUrl.trim(),
    proxy_api_key: proxyApiKey.trim() || undefined,
    clear_proxy_api_key: clearProxyKey,
    gemini_base_url: geminiBaseUrl.trim(),
    gemini_api_key: geminiApiKey.trim() || undefined,
    clear_gemini_api_key: clearGeminiKey,
    llm_model_chat: modelChat.trim(),
    llm_model_fast: modelFast.trim(),
    llm_model_fallbacks: modelFallbacks.trim(),
    llm_reasoning_chat: reasoningChat,
    llm_reasoning_fast: reasoningFast,
    llm_timeout_seconds: Number(timeoutSeconds) || 60,
    sync_env: syncEnv,
  });

  // --- Xử lý đổi địa chỉ AI Server trên Frontend ---
  const handleApplyAiEndpoint = async () => {
    setEndpointNotice(null);
    const normalized = normalizeAiBaseUrl(customAiUrlInput);
    if (!normalized) {
      setEndpointNotice({ type: 'err', text: 'Nhập URL máy chủ AI.' });
      return;
    }
    const probe = await checkHealth(normalized);
    const applied = setCustomAiBaseUrl(normalized);
    setActiveAiUrl(applied);
    setCustomAiUrlInput(applied);
    setIsCustomEndpoint(applied !== DEFAULT_AI_BASE_URL);
    if (probe.ok) {
      setEndpointNotice({ type: 'ok', text: `Đã chuyển sang ${applied} (${probe.latencyMs}ms).` });
      await loadLlmConfig();
      onConfigChanged?.();
    } else {
      setEndpointNotice({
        type: 'err',
        text: `Đã lưu ${applied} nhưng máy chủ chưa phản hồi (${probe.error || 'không rõ lỗi'}).`,
      });
    }
  };

  const handleResetAiEndpoint = async () => {
    setEndpointNotice(null);
    const applied = setCustomAiBaseUrl(null);
    setActiveAiUrl(applied);
    setCustomAiUrlInput(applied);
    setIsCustomEndpoint(false);
    const probe = await checkHealth(applied);
    setEndpointNotice({
      type: probe.ok ? 'ok' : 'err',
      text: probe.ok
        ? 'Đã về máy chủ mặc định.'
        : 'Đã về máy chủ mặc định nhưng chưa phản hồi.',
    });
    if (probe.ok) {
      await loadLlmConfig();
      onConfigChanged?.();
    }
  };

  // --- Xử lý chọn Template nhanh ---
  const handleApplyQuickTemplate = (tpl: QuickProviderTemplate) => {
    if (tpl.llm_base_url) setLlmBaseUrl(tpl.llm_base_url);
    if (tpl.gemini_base_url) setGeminiBaseUrl(tpl.gemini_base_url);
    setModelChat(tpl.llm_model_chat);
    setModelFast(tpl.llm_model_fast);
    setModelFallbacks(tpl.llm_model_fallbacks);
    setReasoningChat(tpl.llm_reasoning_chat);
    setReasoningFast(tpl.llm_reasoning_fast);
    setLlmNotice({
      type: 'ok',
      text: `Đã điền mẫu ${tpl.label}. Nhập key nếu cần rồi Test hoặc Lưu.`,
    });
  };

  // --- Khám phá danh sách Model từ Proxy / Gemini ---
  const handleDiscoverModels = async () => {
    setDiscoveringModels(true);
    setLlmNotice(null);
    try {
      const res = await fetchAi<AiModelDiscoveryResult>('/admin/llm/models', {
        method: 'POST',
        body: JSON.stringify(buildDraftPayload()),
      });
      setDiscovered(res);
      const total = Object.values(res.providers || {}).reduce((acc, list) => acc + list.length, 0);
      if (total > 0) {
        setLlmNotice({ type: 'ok', text: `Tìm thấy ${total} model.` });
      } else {
        const errText = Object.entries(res.errors || {})
          .map(([k, v]) => `${k}: ${v}`)
          .join(' | ');
        setLlmNotice({ type: 'err', text: errText || 'Không tìm thấy model nào.' });
      }
    } catch (err: any) {
      setLlmNotice({ type: 'err', text: err.message || 'Không lấy được danh sách model.' });
    } finally {
      setDiscoveringModels(false);
    }
  };

  const handlePickDiscoveredModel = (modelName: string) => {
    if (modelTargetRole === 'chat') {
      setModelChat(modelName);
      if (!modelFast) setModelFast(modelName);
    } else if (modelTargetRole === 'fast') {
      setModelFast(modelName);
    } else {
      const existing = modelFallbacks
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (!existing.includes(modelName)) {
        setModelFallbacks([...existing, modelName].join(', '));
      }
    }
  };

  // --- Test kết nối LLM ---
  const handleTestLlm = async (role: 'chat' | 'fast' = 'chat') => {
    setTestingLlm(true);
    setTestResult(null);
    setLlmNotice(null);
    try {
      const res = await fetchAi<AiLlmTestResult>('/admin/llm/test', {
        method: 'POST',
        body: JSON.stringify({
          ...buildDraftPayload(),
          role,
          prompt: testPrompt.trim() || 'Trả lời đúng 1 câu ngắn gọn: Hệ thống LMS thích ứng là gì?',
        }),
      });
      setTestResult(res);
    } catch (err: any) {
      setTestResult({
        ok: false,
        role,
        error: err.message || 'Không gọi được API kiểm tra LLM.',
      });
    } finally {
      setTestingLlm(false);
    }
  };

  // --- Lưu cấu hình LLM (Hot-Reload) ---
  const handleSaveLlmConfig = async () => {
    setSavingLlm(true);
    setLlmNotice(null);
    try {
      const res = await fetchAi<{ llm: AiLlmConfig }>('/admin/llm', {
        method: 'PUT',
        body: JSON.stringify(buildDraftPayload()),
      });
      if (res?.llm) {
        populateForm(res.llm);
      }
      await checkHealth();
      setLlmNotice({
        type: 'ok',
        text: 'Đã lưu và áp dụng cấu hình LLM.',
      });
      onConfigChanged?.();
    } catch (err: any) {
      setLlmNotice({ type: 'err', text: err.message || 'Không lưu được cấu hình LLM.' });
    } finally {
      setSavingLlm(false);
    }
  };

  // --- Khôi phục mặc định .env ---
  const handleResetLlmConfig = async () => {
    setResettingLlm(true);
    setLlmNotice(null);
    try {
      const res = await fetchAi<{ llm: AiLlmConfig }>('/admin/llm/reset', {
        method: 'POST',
      });
      if (res?.llm) {
        populateForm(res.llm);
      }
      await checkHealth();
      setLlmNotice({ type: 'ok', text: 'Đã khôi phục cấu hình theo .env.' });
      onConfigChanged?.();
    } catch (err: any) {
      setLlmNotice({ type: 'err', text: err.message || 'Không khôi phục được cấu hình mặc định.' });
    } finally {
      setResettingLlm(false);
    }
  };

  // --- Quản lý Preset dự phòng ---
  const handleSavePreset = async () => {
    if (!presetName.trim()) {
      setLlmNotice({ type: 'err', text: 'Nhập tên preset trước khi lưu.' });
      return;
    }
    setSavingPreset(true);
    setLlmNotice(null);
    try {
      const res = await fetchAi<{ llm: AiLlmConfig }>('/admin/llm/presets', {
        method: 'POST',
        body: JSON.stringify({
          ...buildDraftPayload(),
          name: presetName.trim(),
        }),
      });
      if (res?.llm) {
        populateForm(res.llm);
      }
      setPresetName('');
      setLlmNotice({ type: 'ok', text: `Đã lưu preset "${presetName.trim()}".` });
    } catch (err: any) {
      setLlmNotice({ type: 'err', text: err.message || 'Không lưu được Preset.' });
    } finally {
      setSavingPreset(false);
    }
  };

  const handleActivatePreset = async (preset: AiLlmPreset) => {
    setActivatingPresetId(preset.id);
    setLlmNotice(null);
    try {
      const res = await fetchAi<{ llm: AiLlmConfig }>(`/admin/llm/presets/${encodeURIComponent(preset.id)}/activate`, {
        method: 'POST',
      });
      if (res?.llm) {
        populateForm(res.llm);
      }
      await checkHealth();
      setLlmNotice({
        type: 'ok',
        text: `Đã kích hoạt preset "${preset.name}".`,
      });
      onConfigChanged?.();
    } catch (err: any) {
      setLlmNotice({ type: 'err', text: err.message || 'Không kích hoạt được Preset.' });
    } finally {
      setActivatingPresetId(null);
    }
  };

  const handleDeletePreset = async (presetId: string) => {
    setDeletingPresetId(presetId);
    setLlmNotice(null);
    try {
      const res = await fetchAi<{ llm: AiLlmConfig }>(`/admin/llm/presets/${encodeURIComponent(presetId)}`, {
        method: 'DELETE',
      });
      if (res?.llm) {
        setLlmConfig(res.llm);
      }
      setLlmNotice({ type: 'ok', text: 'Đã xóa preset.' });
    } catch (err: any) {
      setLlmNotice({ type: 'err', text: err.message || 'Không xóa được Preset.' });
    } finally {
      setDeletingPresetId(null);
    }
  };

  const filteredModels = useMemo(() => {
    if (!discovered) return [];
    const q = modelSearch.trim().toLowerCase();
    const entries: Array<{ provider: string; model: string; warnings: string[] }> = [];
    for (const [provider, list] of Object.entries(discovered.providers || {})) {
      for (const model of list) {
        if (!q || model.toLowerCase().includes(q) || provider.toLowerCase().includes(q)) {
          entries.push({ provider, model, warnings: discovered.warnings?.[model] || [] });
        }
      }
    }
    return entries;
  }, [discovered, modelSearch]);

  const health = healthProbe?.data;
  const providers = (health?.llm?.providers || []) as Array<{ name: string; available: boolean }>;
  const chatModel = health?.llm?.models?.chat?.[0] || llmConfig?.status?.models?.chat?.[0] || '';
  const okTone = (v?: string): ChipTone => (v === 'ok' || v === 'ready' ? 'ok' : v ? 'bad' : 'muted');

  return (
    <div className="space-y-4">
      {/* Trạng thái máy chủ AI */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Server className="w-4 h-4 text-violet-600 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900">Máy chủ AI</h3>
            {healthProbe && (
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  healthProbe.ok ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${healthProbe.ok ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                {healthProbe.ok ? `Online · ${healthProbe.latencyMs}ms` : 'Không phản hồi'}
              </span>
            )}
            {isCustomEndpoint && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">URL tùy chỉnh</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void checkHealth(activeAiUrl)} disabled={probingHealth} className={ghostBtn}>
              {probingHealth ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
              Kiểm tra
            </button>
            <button
              type="button"
              onClick={() => setShowEndpoint((v) => !v)}
              aria-expanded={showEndpoint}
              className={`${ghostBtn} ${showEndpoint ? 'border-violet-300 bg-violet-50 text-violet-700' : ''}`}
            >
              <Globe className="w-3.5 h-3.5" /> Đổi máy chủ
            </button>
            <button
              type="button"
              onClick={() => setShowLlm((v) => !v)}
              aria-expanded={showLlm}
              className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Cpu className="w-3.5 h-3.5" /> Cấu hình LLM
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showLlm ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {health && (
          <div className="flex flex-wrap gap-1.5">
            <StatusChip label="Postgres" value={health.database || '—'} tone={okTone(health.database)} />
            <StatusChip label="Qdrant" value={health.qdrant || '—'} tone={okTone(health.qdrant)} />
            <StatusChip
              label="Embedding"
              value={health.embedding?.status || '—'}
              tone={okTone(health.embedding?.status)}
              title={health.embedding?.model}
            />
            <StatusChip
              label="LLM"
              value={providers.length ? providers.map((p) => p.name).join(', ') : 'chưa có key'}
              tone={providers.length ? (providers.some((p) => p.available) ? 'ok' : 'bad') : 'bad'}
            />
            <StatusChip label="Model" value={chatModel || '—'} tone={chatModel ? 'muted' : 'bad'} />
            <StatusChip label="Risk ML" value={health.risk_model || '—'} tone="muted" />
          </div>
        )}

        {showEndpoint && (
          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <input
              type="url"
              value={customAiUrlInput}
              onChange={(e) => setCustomAiUrlInput(e.target.value)}
              placeholder="https://…/api/ai"
              aria-label="URL máy chủ AI"
              className={`${inputCls} font-mono flex-1`}
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleApplyAiEndpoint()}
                disabled={probingHealth}
                className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Zap className="w-3.5 h-3.5" /> Áp dụng
              </button>
              {isCustomEndpoint && (
                <button type="button" onClick={() => void handleResetAiEndpoint()} disabled={probingHealth} className={ghostBtn}>
                  <RotateCcw className="w-3.5 h-3.5" /> Mặc định
                </button>
              )}
            </div>
          </div>
        )}

        <Notice notice={endpointNotice} />
      </section>

      {/* Cấu hình LLM (mở khi cần) */}
      {showLlm && (
        <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">Cấu hình LLM</h3>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  llmConfig?.has_custom_override ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {llmConfig?.has_custom_override ? 'Đã tùy chỉnh' : 'Theo .env'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void loadLlmConfig()}
              disabled={loadingLlm}
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-500"
              aria-label="Tải lại cấu hình"
              title="Tải lại cấu hình"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLlm ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Mẫu nhanh */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 mr-1">Mẫu nhanh</span>
            {QUICK_PROVIDER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleApplyQuickTemplate(tpl)}
                title={tpl.description}
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-violet-50 hover:border-violet-200 hover:text-violet-700 text-[11px] font-semibold text-slate-700 transition-colors"
              >
                {tpl.label}
              </button>
            ))}
          </div>

          {/* Preset đã lưu */}
          {llmConfig?.presets && llmConfig.presets.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" /> Preset đã lưu
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {llmConfig.presets.map((preset) => (
                  <div key={preset.id} className="rounded-xl border border-slate-200 px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{preset.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono truncate" title={preset.llm_base_url || preset.gemini_base_url}>
                        {preset.llm_model_chat || '—'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleActivatePreset(preset)}
                        disabled={activatingPresetId === preset.id}
                        className="px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        {activatingPresetId === preset.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Zap className="w-3 h-3" />}
                        Dùng
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLlmBaseUrl(preset.llm_base_url || llmBaseUrl);
                          setGeminiBaseUrl(preset.gemini_base_url || geminiBaseUrl);
                          setModelChat(preset.llm_model_chat || '');
                          setModelFast(preset.llm_model_fast || '');
                          setModelFallbacks(preset.llm_model_fallbacks || '');
                          setReasoningChat(preset.llm_reasoning_chat || '');
                          setReasoningFast(preset.llm_reasoning_fast || '');
                          setTimeoutSeconds(Number(preset.llm_timeout_seconds) || 60);
                          setPresetName(preset.name);
                        }}
                        className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold"
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeletePreset(preset.id)}
                        disabled={deletingPresetId === preset.id}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        aria-label={`Xóa preset ${preset.name}`}
                      >
                        {deletingPresetId === preset.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Provider */}
          <div className="grid gap-3 lg:grid-cols-2">
            <fieldset className="rounded-xl border border-slate-200 p-3 space-y-2.5">
              <legend className="px-1 text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-violet-600" /> Provider chính
                <span className="font-mono font-normal text-[11px] text-slate-500">
                  {llmConfig?.has_proxy_api_key ? `· ${llmConfig.proxy_api_key_masked}` : '· chưa có key'}
                </span>
              </legend>
              <label className={labelCls}>
                <span>Base URL</span>
                <input
                  type="text"
                  value={llmBaseUrl}
                  onChange={(e) => setLlmBaseUrl(e.target.value)}
                  placeholder="https://…/v1"
                  className={`${inputCls} font-mono`}
                />
              </label>
              <KeyField
                label="API key"
                value={proxyApiKey}
                onChange={(v) => {
                  setProxyApiKey(v);
                  if (v) setClearProxyKey(false);
                }}
                show={showProxyKey}
                onToggleShow={() => setShowProxyKey((v) => !v)}
                placeholder={clearProxyKey ? 'Sẽ xóa khi lưu' : llmConfig?.has_proxy_api_key ? 'Để trống = giữ key cũ' : 'Nhập key'}
              />
              {llmConfig?.has_proxy_api_key && (
                <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearProxyKey}
                    onChange={(e) => {
                      setClearProxyKey(e.target.checked);
                      if (e.target.checked) setProxyApiKey('');
                    }}
                    className="rounded border-slate-300"
                  />
                  Xóa key đang lưu
                </label>
              )}
            </fieldset>

            <fieldset className="rounded-xl border border-slate-200 p-3 space-y-2.5">
              <legend className="px-1 text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-sky-600" /> Dự phòng (Gemini)
                <span className="font-mono font-normal text-[11px] text-slate-500">
                  {llmConfig?.has_gemini_api_key ? `· ${llmConfig.gemini_api_key_masked}` : '· chưa có key'}
                </span>
              </legend>
              <label className={labelCls}>
                <span>Base URL</span>
                <input
                  type="text"
                  value={geminiBaseUrl}
                  onChange={(e) => setGeminiBaseUrl(e.target.value)}
                  placeholder="https://generativelanguage.googleapis.com/v1beta/openai/"
                  className={`${inputCls} font-mono`}
                />
              </label>
              <KeyField
                label="API key"
                value={geminiApiKey}
                onChange={(v) => {
                  setGeminiApiKey(v);
                  if (v) setClearGeminiKey(false);
                }}
                show={showGeminiKey}
                onToggleShow={() => setShowGeminiKey((v) => !v)}
                placeholder={clearGeminiKey ? 'Sẽ xóa khi lưu' : llmConfig?.has_gemini_api_key ? 'Để trống = giữ key cũ' : 'AIza…'}
              />
              {llmConfig?.has_gemini_api_key && (
                <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearGeminiKey}
                    onChange={(e) => {
                      setClearGeminiKey(e.target.checked);
                      if (e.target.checked) setGeminiApiKey('');
                    }}
                    className="rounded border-slate-300"
                  />
                  Xóa key đang lưu
                </label>
              )}
            </fieldset>
          </div>

          {/* Model */}
          <div className="rounded-xl border border-slate-200 p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800">Model</p>
              <button type="button" onClick={() => void handleDiscoverModels()} disabled={discoveringModels} className={ghostBtn}>
                {discoveringModels ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                Lấy danh sách
              </button>
            </div>

            {discovered && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="group" aria-label="Gán model vào">
                    {(
                      [
                        { id: 'chat', label: 'Chính' },
                        { id: 'fast', label: 'Phụ' },
                        { id: 'fallback', label: 'Dự phòng' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setModelTargetRole(tab.id)}
                        aria-pressed={modelTargetRole === tab.id}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                          modelTargetRole === tab.id ? 'bg-violet-600 text-white' : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="search"
                    value={modelSearch}
                    onChange={(e) => setModelSearch(e.target.value)}
                    placeholder="Lọc model…"
                    aria-label="Lọc model"
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs w-44"
                  />
                </div>
                <div className="max-h-36 overflow-y-auto flex flex-wrap gap-1.5">
                  {filteredModels.length === 0 ? (
                    <p className="text-xs text-slate-500 py-1">Không có model.</p>
                  ) : (
                    filteredModels.map(({ provider, model, warnings }) => {
                      const isChat = modelChat.trim() === model;
                      const isFast = modelFast.trim() === model;
                      return (
                        <button
                          key={`${provider}:${model}`}
                          type="button"
                          onClick={() => handlePickDiscoveredModel(model)}
                          title={warnings.length ? warnings.join('; ') : provider}
                          className={`px-2 py-1 rounded-md text-[11px] font-mono border transition-colors ${
                            isChat
                              ? 'bg-violet-600 text-white border-violet-600'
                              : isFast
                                ? 'bg-sky-600 text-white border-sky-600'
                                : 'bg-white hover:bg-violet-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          {model}
                          {warnings.length > 0 && <span className="ml-1 text-amber-500">⚠</span>}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <label className={labelCls}>
                <span>Model chính</span>
                <input type="text" value={modelChat} onChange={(e) => setModelChat(e.target.value)} placeholder="gemini-2.5-flash" className={`${inputCls} font-mono`} />
              </label>
              <label className={labelCls}>
                <span>Model phụ</span>
                <input type="text" value={modelFast} onChange={(e) => setModelFast(e.target.value)} placeholder="Trống = dùng model chính" className={`${inputCls} font-mono`} />
              </label>
              <label className={labelCls}>
                <span>Model dự phòng</span>
                <input type="text" value={modelFallbacks} onChange={(e) => setModelFallbacks(e.target.value)} placeholder="model-a, model-b" className={`${inputCls} font-mono`} />
              </label>
              <label className={labelCls}>
                <span>Suy luận · chính</span>
                <select value={reasoningChat} onChange={(e) => setReasoningChat(e.target.value)} className={inputCls}>
                  {REASONING_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelCls}>
                <span>Suy luận · phụ</span>
                <select value={reasoningFast} onChange={(e) => setReasoningFast(e.target.value)} className={inputCls}>
                  {REASONING_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelCls}>
                <span>Timeout (giây)</span>
                <input
                  type="number"
                  min={5}
                  max={300}
                  value={timeoutSeconds}
                  onChange={(e) => setTimeoutSeconds(Number(e.target.value) || 60)}
                  className={inputCls}
                />
              </label>
            </div>
          </div>

          {/* Test */}
          <div className="space-y-2">
            <div className="flex gap-2">
              <input
                type="text"
                value={testPrompt}
                onChange={(e) => setTestPrompt(e.target.value)}
                placeholder="Câu hỏi thử…"
                aria-label="Câu hỏi thử"
                className={`${inputCls} flex-1`}
              />
              <button
                type="button"
                onClick={() => void handleTestLlm('chat')}
                disabled={testingLlm}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                {testingLlm ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                Test
              </button>
            </div>
            {testResult &&
              (testResult.ok ? (
                <div className="rounded-xl p-3 text-xs space-y-1.5 border bg-emerald-50 border-emerald-200 text-emerald-900">
                  <p className="font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    {testResult.provider} · {testResult.model} · {testResult.latency_ms}ms
                    {testResult.fallback_used ? ' · đã dùng dự phòng' : ''}
                  </p>
                  <p className="text-slate-700">{testResult.reply}</p>
                </div>
              ) : (
                <Notice notice={{ type: 'err', text: testResult.error || 'Test thất bại.' }} />
              ))}
          </div>

          <Notice notice={llmNotice} />

          {/* Thanh lưu */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-3 border-t border-slate-100">
            <div className="flex gap-2 lg:max-w-sm w-full">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Tên preset"
                aria-label="Tên preset"
                className={`${inputCls} flex-1`}
              />
              <button type="button" onClick={() => void handleSavePreset()} disabled={savingPreset} className={`${ghostBtn} shrink-0`}>
                {savingPreset ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                Lưu preset
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 justify-end">
              <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer mr-1" title="Ghi cả vào services/ai-service/.env nếu máy chủ cho phép">
                <input type="checkbox" checked={syncEnv} onChange={(e) => setSyncEnv(e.target.checked)} className="rounded border-slate-300" />
                Ghi vào .env
              </label>
              <button type="button" onClick={() => void handleResetLlmConfig()} disabled={resettingLlm || savingLlm} className={ghostBtn}>
                {resettingLlm ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                Khôi phục .env
              </button>
              <button
                type="button"
                onClick={() => void handleSaveLlmConfig()}
                disabled={savingLlm}
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm disabled:opacity-50"
              >
                {savingLlm ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Lưu & áp dụng
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
