'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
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
  Sparkles,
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
  { value: '', label: 'Mặc định theo model' },
  { value: 'none', label: 'none (Tắt suy nghĩ - nhanh nhất)' },
  { value: 'low', label: 'low (Suy nghĩ ngắn - khuyên dùng)' },
  { value: 'medium', label: 'medium (Suy nghĩ vừa)' },
  { value: 'high', label: 'high (Suy nghĩ sâu - tốn token)' },
];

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
      setEndpointNotice({ type: 'err', text: 'Vui lòng nhập địa chỉ URL của máy chủ AI (vd: https://ai.example.com hoặc http://localhost:8000).' });
      return;
    }
    const probe = await checkHealth(normalized);
    const applied = setCustomAiBaseUrl(normalized);
    setActiveAiUrl(applied);
    setCustomAiUrlInput(applied);
    setIsCustomEndpoint(applied !== DEFAULT_AI_BASE_URL);
    if (probe.ok) {
      setEndpointNotice({ type: 'ok', text: `Đã chuyển máy chủ AI sang ${applied} (${probe.latencyMs}ms).` });
      await loadLlmConfig();
      onConfigChanged?.();
    } else {
      setEndpointNotice({
        type: 'err',
        text: `Đã lưu địa chỉ ${applied} nhưng máy chủ chưa phản hồi /health (${probe.error || 'không rõ lỗi'}).`,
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
        ? `Đã khôi phục về máy chủ AI mặc định (${applied}).`
        : `Đã quay về địa chỉ mặc định (${applied}) nhưng máy chủ chưa phản hồi.`,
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
      text: `Đã điền mẫu "${tpl.label}". Hãy nhập API Key (nếu cần) rồi bấm "Test thử LLM" hoặc "Lưu & Áp dụng ngay".`,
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
        setLlmNotice({ type: 'ok', text: `Tìm thấy ${total} model khả dụng từ nhà cung cấp.` });
      } else {
        const errText = Object.entries(res.errors || {})
          .map(([k, v]) => `${k}: ${v}`)
          .join(' | ');
        setLlmNotice({ type: 'err', text: errText || 'Không tìm thấy model nào từ nhà cung cấp.' });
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
        text: 'Đã lưu và nạp nóng (Hot-Reload) cấu hình LLM thành công! Mọi yêu cầu AI áp dụng ngay lập tức.',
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
      setLlmNotice({ type: 'ok', text: 'Đã khôi phục cấu hình LLM về mặc định của file .env.' });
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
      setLlmNotice({ type: 'err', text: 'Nhập tên Preset (vd: "Proxy CatieCLI dự phòng" hoặc "Gemini Key 2") trước khi lưu.' });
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
      setLlmNotice({ type: 'ok', text: `Đã lưu Preset "${presetName.trim()}" vào danh sách dự phòng.` });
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
        text: `Đã kích hoạt Preset "${preset.name}" và nạp nóng vào AI Service!`,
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
      setLlmNotice({ type: 'ok', text: 'Đã xóa Preset dự phòng.' });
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

  const runtimeStatus = llmConfig?.status;

  return (
    <div className="space-y-5">
      {/* KHỐI 1: ĐỊA CHỈ MÁY CHỦ AI SERVICE (FRONTEND ENDPOINT SWITCHER) */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Server className="w-5 h-5 text-violet-600" />
              <h3 className="text-base font-bold text-slate-900">Kết nối Máy chủ AI Service (Endpoint & Failover)</h3>
              {isCustomEndpoint ? (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                  Đang dùng URL tùy chỉnh
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600">
                  Mặc định ({DEFAULT_AI_BASE_URL})
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Nếu máy chủ AI chính bảo trì hoặc đổi sang Tunnel / Cloud khác (ngrok, Cloudflare Tunnel, Render, VPS dự phòng), bạn có thể đổi trực tiếp địa chỉ tại đây mà không cần build lại Frontend.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {healthProbe ? (
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                  healthProbe.ok ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${healthProbe.ok ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                {healthProbe.ok ? `AI Server Online (${healthProbe.latencyMs}ms)` : 'AI Server Không phản hồi'}
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => void checkHealth(customAiUrlInput)}
              disabled={probingHealth}
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5"
            >
              {probingHealth ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5 text-violet-600" />}
              Ping /health
            </button>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="relative">
            <Globe className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={customAiUrlInput}
              onChange={(e) => setCustomAiUrlInput(e.target.value)}
              placeholder="Ví dụ: http://localhost:8000/api/ai hoặc https://ai-backup.trycloudflare.com/api/ai"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleApplyAiEndpoint()}
              disabled={probingHealth}
              className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Zap className="w-3.5 h-3.5" /> Đổi sang AI Server này
            </button>
            {isCustomEndpoint && (
              <button
                type="button"
                onClick={() => void handleResetAiEndpoint()}
                disabled={probingHealth}
                className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Mặc định
              </button>
            )}
          </div>
        </div>

        {healthProbe?.data && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 px-3 py-2">
              <p className="text-[11px] font-semibold text-slate-500">Cơ sở dữ liệu & Vector</p>
              <p className="text-xs font-bold text-slate-800 mt-0.5">
                PG: <span className={healthProbe.data.database === 'ok' ? 'text-emerald-600' : 'text-rose-600'}>{healthProbe.data.database || '—'}</span>
                {' · '}
                Qdrant: <span className={healthProbe.data.qdrant === 'ok' ? 'text-emerald-600' : 'text-rose-600'}>{healthProbe.data.qdrant || '—'}</span>
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 px-3 py-2">
              <p className="text-[11px] font-semibold text-slate-500">Embedding Local</p>
              <p className="text-xs font-bold text-slate-800 mt-0.5 truncate" title={healthProbe.data.embedding?.model}>
                {healthProbe.data.embedding?.model || '—'} ({healthProbe.data.embedding?.status || '—'})
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 px-3 py-2">
              <p className="text-[11px] font-semibold text-slate-500">LLM Providers đang bật</p>
              <p className="text-xs font-bold text-slate-800 mt-0.5">
                {(healthProbe.data.llm?.providers || []).length
                  ? (healthProbe.data.llm.providers as Array<{ name: string; available: boolean }>)
                      .map((p) => `${p.name} (${p.available ? 'OK' : 'tạm ngắt'})`)
                      .join(', ')
                  : 'Chưa cấu hình key'}
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 px-3 py-2">
              <p className="text-[11px] font-semibold text-slate-500">Model Chat & Risk ML</p>
              <p className="text-xs font-bold text-slate-800 mt-0.5 truncate">
                {healthProbe.data.llm?.models?.chat?.[0] || 'Chưa chọn'} · ML: {healthProbe.data.risk_model || '—'}
              </p>
            </div>
          </div>
        )}

        {endpointNotice && (
          <div
            className={`rounded-2xl px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 ${
              endpointNotice.type === 'ok' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
            }`}
          >
            {endpointNotice.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>{endpointNotice.text}</span>
          </div>
        )}
      </div>

      {/* KHỐI 2: CẤU HÌNH ĐỘNG LLM PROVIDER, API KEY, MODEL & PRESET DỰ PHÒNG */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Cpu className="w-5 h-5 text-indigo-600" />
              <h3 className="text-base font-bold text-slate-900">Tùy chỉnh LLM Provider, API Key & Model (Hot-Reload)</h3>
              {llmConfig?.has_custom_override ? (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800">
                  Đã lưu trong DB & .env
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600">
                  Theo file .env gốc
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Đổi trực tiếp Base URL của Proxy (OpenAI-compatible), Gemini API Key, Model chính/phụ/dự phòng ngay trên trình duyệt. Khi một Proxy hết lượt hoặc sập, chuyển sang Proxy hoặc Key khác trong 1 giây mà không cần khởi động lại server.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadLlmConfig()}
            disabled={loadingLlm}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingLlm ? 'animate-spin' : ''}`} /> Làm mới cấu hình
          </button>
        </div>

        {/* Thanh chọn Mẫu nhà cung cấp nhanh (Quick Provider Templates) */}
        <div className="space-y-2">
          <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" /> Điền nhanh mẫu nhà cung cấp (OpenAI-compatible / Gemini):
          </p>
          <div className="flex flex-wrap gap-2">
            {QUICK_PROVIDER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleApplyQuickTemplate(tpl)}
                title={tpl.description}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 text-xs font-bold text-slate-700 transition-colors"
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </div>

        {/* Danh sách Preset dự phòng đã lưu trên Server */}
        {llmConfig?.presets && llmConfig.presets.length > 0 && (
          <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3.5 space-y-2.5">
            <p className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-indigo-600" /> Cấu hình dự phòng đã lưu (Chuyển nhanh 1 cú nhấp khi Proxy đang dùng gặp sự cố):
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {llmConfig.presets.map((preset) => (
                <div
                  key={preset.id}
                  className="bg-white rounded-xl border border-indigo-100 p-3 flex items-center justify-between gap-2 shadow-2xs"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{preset.name}</p>
                    <p className="text-[11px] text-slate-500 font-mono truncate">
                      {preset.llm_base_url || preset.gemini_base_url} · {preset.llm_model_chat || '(chưa đặt model)'}
                    </p>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Proxy Key: <span className="font-mono">{preset.proxy_api_key_masked || 'trống'}</span>
                      {preset.has_gemini_api_key ? ` · Gemini Key: ${preset.gemini_api_key_masked}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleActivatePreset(preset)}
                      disabled={activatingPresetId === preset.id}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
                    >
                      {activatingPresetId === preset.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Zap className="w-3 h-3" />}
                      Kích hoạt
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
                      className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-bold"
                    >
                      Nạp form
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeletePreset(preset.id)}
                      disabled={deletingPresetId === preset.id}
                      className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                      aria-label="Xóa preset"
                    >
                      {deletingPresetId === preset.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Form cấu hình 2 Provider: Proxy chính & Gemini dự phòng */}
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Provider 1: OpenAI-Compatible Proxy */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-slate-50/50">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-violet-600" />
                1. Provider chính (OpenAI-Compatible Proxy / Custom API)
              </p>
              {llmConfig?.has_proxy_api_key ? (
                <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[11px] font-mono font-bold">
                  Key: {llmConfig.proxy_api_key_masked}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-600 text-[11px] font-bold">
                  Chưa lưu key
                </span>
              )}
            </div>

            <label className="block text-xs font-bold text-slate-600">
              LLM Base URL (`LLM_BASE_URL`)
              <input
                type="text"
                value={llmBaseUrl}
                onChange={(e) => setLlmBaseUrl(e.target.value)}
                placeholder="https://gcli.ggchan.dev/v1 hoặc https://catiecli.sukaka.top/v1"
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-800"
              />
              <span className="text-[11px] font-normal text-slate-500">
                Nếu chỉ nhập tên miền gốc (vd: `https://catiecli.sukaka.top`), hệ thống tự động chuẩn hóa thành `/v1`.
              </span>
            </label>

            <label className="block text-xs font-bold text-slate-600">
              Proxy API Key (`PROXY_API_KEY`)
              <div className="mt-1 relative flex items-center">
                <input
                  type={showProxyKey ? 'text' : 'password'}
                  value={proxyApiKey}
                  onChange={(e) => {
                    setProxyApiKey(e.target.value);
                    if (e.target.value) setClearProxyKey(false);
                  }}
                  placeholder={
                    clearProxyKey
                      ? 'Sẽ xóa key hiện tại khi bấm Lưu'
                      : llmConfig?.has_proxy_api_key
                        ? `Để trống để giữ key hiện tại (${llmConfig.proxy_api_key_masked})`
                        : 'Nhập API Key của Proxy (vd: gg-gcli-... hoặc cat-...)'
                  }
                  className="w-full pl-3 pr-9 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-800"
                />
                <button
                  type="button"
                  onClick={() => setShowProxyKey((v) => !v)}
                  className="absolute right-2.5 text-slate-400 hover:text-slate-600"
                  aria-label="Hiện/ẩn Proxy API Key"
                >
                  {showProxyKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            {llmConfig?.has_proxy_api_key && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearProxyKey}
                  onChange={(e) => {
                    setClearProxyKey(e.target.checked);
                    if (e.target.checked) setProxyApiKey('');
                  }}
                  className="rounded border-slate-300"
                />
                <span>Xóa Proxy API Key đang lưu (chỉ dùng Gemini Direct)</span>
              </label>
            )}
          </div>

          {/* Provider 2: Google Gemini Direct / Backup */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-slate-50/50">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-sky-600" />
                2. Provider dự phòng (Google Gemini Direct / Backup Server)
              </p>
              {llmConfig?.has_gemini_api_key ? (
                <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[11px] font-mono font-bold">
                  Key: {llmConfig.gemini_api_key_masked}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-600 text-[11px] font-bold">
                  Chưa lưu key
                </span>
              )}
            </div>

            <label className="block text-xs font-bold text-slate-600">
              Gemini / Backup Base URL (`GEMINI_BASE_URL`)
              <input
                type="text"
                value={geminiBaseUrl}
                onChange={(e) => setGeminiBaseUrl(e.target.value)}
                placeholder="https://generativelanguage.googleapis.com/v1beta/openai/"
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-800"
              />
              <span className="text-[11px] font-normal text-slate-500">
                Tự động tiếp quản khi Provider 1 lỗi, hết hạn mức hoặc bị ngắt bởi Circuit Breaker.
              </span>
            </label>

            <label className="block text-xs font-bold text-slate-600">
              Gemini / Backup API Key (`GEMINI_API_KEY`)
              <div className="mt-1 relative flex items-center">
                <input
                  type={showGeminiKey ? 'text' : 'password'}
                  value={geminiApiKey}
                  onChange={(e) => {
                    setGeminiApiKey(e.target.value);
                    if (e.target.value) setClearGeminiKey(false);
                  }}
                  placeholder={
                    clearGeminiKey
                      ? 'Sẽ xóa key dự phòng khi bấm Lưu'
                      : llmConfig?.has_gemini_api_key
                        ? `Để trống để giữ key hiện tại (${llmConfig.gemini_api_key_masked})`
                        : 'Nhập Gemini API Key từ Google AI Studio (AIza...)'
                  }
                  className="w-full pl-3 pr-9 py-2 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-800"
                />
                <button
                  type="button"
                  onClick={() => setShowGeminiKey((v) => !v)}
                  className="absolute right-2.5 text-slate-400 hover:text-slate-600"
                  aria-label="Hiện/ẩn Gemini API Key"
                >
                  {showGeminiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            {llmConfig?.has_gemini_api_key && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearGeminiKey}
                  onChange={(e) => {
                    setClearGeminiKey(e.target.checked);
                    if (e.target.checked) setGeminiApiKey('');
                  }}
                  className="rounded border-slate-300"
                />
                <span>Xóa Gemini API Key dự phòng</span>
              </label>
            )}
          </div>
        </div>

        {/* Khối chọn Model & Lấy danh sách Model trực tiếp từ Provider */}
        <div className="rounded-2xl border border-slate-200 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-slate-900">3. Cấu hình Model theo vai trò & Mức suy luận (Reasoning)</p>
              <p className="text-[11px] text-slate-500">
                Nếu Model chính gặp lỗi 404/429/5xx, hệ thống tự động xoay vòng qua danh sách Model dự phòng.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleDiscoverModels()}
              disabled={discoveringModels}
              className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {discoveringModels ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              Lấy danh sách Model từ Server/Proxy
            </button>
          </div>

          {discovered && (
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <span>Nhấp vào model bên dưới để gán vào:</span>
                  {(
                    [
                      { id: 'chat', label: 'Model chính (Chat)' },
                      { id: 'fast', label: 'Model phụ (Fast)' },
                      { id: 'fallback', label: '+ Thêm vào Dự phòng' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setModelTargetRole(tab.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                        modelTargetRole === tab.id ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-200 text-slate-600'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder="Lọc tên model (vd: gemini, flash, pro...)"
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs w-56"
                />
              </div>

              <div className="max-h-40 overflow-y-auto flex flex-wrap gap-1.5 pt-1">
                {filteredModels.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">Không có model khớp bộ lọc.</p>
                ) : (
                  filteredModels.map(({ provider, model, warnings }) => {
                    const isSelectedChat = modelChat.trim() === model;
                    const isSelectedFast = modelFast.trim() === model;
                    return (
                      <button
                        key={`${provider}:${model}`}
                        type="button"
                        onClick={() => handlePickDiscoveredModel(model)}
                        title={warnings.length ? `Lưu ý: ${warnings.join('; ')}` : `Provider: ${provider}`}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition-colors inline-flex items-center gap-1 ${
                          isSelectedChat
                            ? 'bg-violet-600 text-white border-violet-600 font-bold'
                            : isSelectedFast
                              ? 'bg-sky-600 text-white border-sky-600 font-bold'
                              : 'bg-white hover:bg-indigo-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        <span className="opacity-70">[{provider}]</span> {model}
                        {warnings.length > 0 && <span className="text-amber-500 font-sans">⚠</span>}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs font-bold text-slate-600">
              Model chính (`LLM_MODEL_CHAT`)
              <input
                type="text"
                value={modelChat}
                onChange={(e) => setModelChat(e.target.value)}
                placeholder="pg-gemini-3.8-flash"
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono text-slate-800"
              />
              <span className="text-[11px] font-normal text-slate-500">Dùng cho AI Tutor, tóm tắt bài, sinh câu hỏi quiz.</span>
            </label>

            <label className="block text-xs font-bold text-slate-600">
              Model tác vụ phụ (`LLM_MODEL_FAST`)
              <input
                type="text"
                value={modelFast}
                onChange={(e) => setModelFast(e.target.value)}
                placeholder="Để trống = dùng Model chính"
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono text-slate-800"
              />
              <span className="text-[11px] font-normal text-slate-500">Dùng để viết lại câu hỏi ngắn theo ngữ cảnh hội thoại.</span>
            </label>

            <label className="block text-xs font-bold text-slate-600">
              Model dự phòng (`LLM_MODEL_FALLBACKS`)
              <input
                type="text"
                value={modelFallbacks}
                onChange={(e) => setModelFallbacks(e.target.value)}
                placeholder="gemini-2.5-flash, gemini-2.5-pro"
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono text-slate-800"
              />
              <span className="text-[11px] font-normal text-slate-500">Cách nhau dấu phẩy, tự chuyển khi model chính lỗi.</span>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs font-bold text-slate-600">
              Mức suy luận Model chính (`LLM_REASONING_CHAT`)
              <select
                value={reasoningChat}
                onChange={(e) => setReasoningChat(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800"
              >
                {REASONING_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-bold text-slate-600">
              Mức suy luận Model phụ (`LLM_REASONING_FAST`)
              <select
                value={reasoningFast}
                onChange={(e) => setReasoningFast(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800"
              >
                {REASONING_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-bold text-slate-600">
              Thời gian chờ tối đa (`LLM_TIMEOUT_SECONDS`)
              <input
                type="number"
                min={5}
                max={300}
                value={timeoutSeconds}
                onChange={(e) => setTimeoutSeconds(Number(e.target.value) || 60)}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-800"
              />
            </label>
          </div>
        </div>

        {/* Khối Test kết nối trực tiếp & Lưu Preset dự phòng */}
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 p-3.5 space-y-2.5 bg-slate-50/40">
            <p className="text-xs font-bold text-slate-800">Kiểm tra phản hồi LLM (Test với cấu hình đang nhập trên form)</p>
            <div className="flex gap-2">
              <input
                type="text"
                value={testPrompt}
                onChange={(e) => setTestPrompt(e.target.value)}
                placeholder="Câu hỏi thử nghiệm gửi tới LLM..."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              />
              <button
                type="button"
                onClick={() => void handleTestLlm('chat')}
                disabled={testingLlm}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                {testingLlm ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                Test thử LLM
              </button>
            </div>

            {testResult && (
              <div
                className={`rounded-xl p-3 text-xs space-y-1 border ${
                  testResult.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {testResult.ok ? (
                  <>
                    <p className="font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      Thành công: [{testResult.provider}] {testResult.model} · {testResult.latency_ms}ms
                      {testResult.fallback_used ? ' (Đã tự chuyển sang dự phòng)' : ''}
                    </p>
                    <p className="text-slate-700 bg-white/80 rounded-lg p-2 border border-emerald-100">{testResult.reply}</p>
                  </>
                ) : (
                  <p className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    Lỗi kết nối LLM: {testResult.error}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 p-3.5 space-y-2.5 bg-slate-50/40">
            <p className="text-xs font-bold text-slate-800">Lưu cấu hình trên form thành Preset dự phòng</p>
            <div className="flex gap-2">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Tên Preset (vd: CatieCLI Backup, Gemini Key 2...)"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
              />
              <button
                type="button"
                onClick={() => void handleSavePreset()}
                disabled={savingPreset}
                className="px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                {savingPreset ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                Lưu Preset
              </button>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={syncEnv}
                onChange={(e) => setSyncEnv(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Đồng bộ cả vào file `services/ai-service/.env` trên máy chủ (nếu có quyền ghi)</span>
            </label>
          </div>
        </div>

        {llmNotice && (
          <div
            className={`rounded-2xl px-4 py-3 text-xs font-semibold flex items-center gap-2 ${
              llmNotice.type === 'ok' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
            }`}
          >
            {llmNotice.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>{llmNotice.text}</span>
          </div>
        )}

        {/* Thanh nút Lưu & Khôi phục */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="text-xs text-slate-500">
            {runtimeStatus ? (
              <span>
                Đang chạy:{' '}
                <strong className="text-slate-800">
                  {runtimeStatus.models.chat[0] || '(chưa đặt model)'}
                </strong>{' '}
                · Providers:{' '}
                <strong className="text-slate-800">
                  {runtimeStatus.providers.map((p) => p.name).join(', ') || 'chưa có'}
                </strong>
              </span>
            ) : (
              <span>Đang kiểm tra trạng thái LLM...</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleResetLlmConfig()}
              disabled={resettingLlm || savingLlm}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {resettingLlm ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
              Khôi phục mặc định .env
            </button>
            <button
              type="button"
              onClick={() => void handleSaveLlmConfig()}
              disabled={savingLlm}
              className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm disabled:opacity-50"
            >
              {savingLlm ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Lưu & Áp dụng ngay (Hot-Reload)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
