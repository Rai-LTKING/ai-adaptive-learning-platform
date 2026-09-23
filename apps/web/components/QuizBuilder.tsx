'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, ArrowRight, Check, CheckCircle2, FileUp, Loader2, Plus, Save, Send, Settings2 } from 'lucide-react';
import { ApiError, fetchApi, parseQuizFileApi } from '../lib/api';
import { createEmptyQuestion, hasQuestionContent, normalizeQuestionDraft, QuestionDraft, serializeQuestionDraft } from '../lib/quiz-types';
import QuestionBankPicker from './QuestionBankPicker';
import QuestionContentRenderer from './QuestionContentRenderer';
import QuestionResponseInput from './QuestionResponseInput';
import QuizQuestionEditorCard from './QuizQuestionEditorCard';

type QuizType = 'PRACTICE' | 'REGULAR' | 'MIDTERM' | 'FINAL';
type SaveState = 'idle' | 'saving' | 'saved' | 'error';

interface Props { courseId: string; quizId?: string }

interface Settings {
  title: string;
  timeLimit: number;
  passPercentage: number;
  quizType: QuizType;
  startDate: string;
  dueDate: string;
  allowRetake: boolean;
  maxAttempts: number;
  shuffleOptions: boolean;
}

const initialSettings: Settings = { title: '', timeLimit: 15, passPercentage: 60, quizType: 'REGULAR', startDate: '', dueDate: '', allowRetake: true, maxAttempts: 0, shuffleOptions: false };

function toLocalDate(value?: string | null) {
  return value ? new Date(value).toISOString().slice(0, 16) : '';
}

function previewQuestion(question: QuestionDraft) {
  return {
    ...question,
    contentBlocks: question.content_blocks,
    interactionConfig: question.interaction_config,
    options: question.options.map((text, index) => ({
      originalLetter: String.fromCharCode(65 + index),
      displayLetter: String.fromCharCode(65 + index),
      rawText: text,
      cleanedText: text,
      imageUrl: question.interaction_config?.optionImages?.[index],
    })),
  };
}

export default function QuizBuilder({ courseId, quizId: initialQuizId }: Props) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [quizId, setQuizId] = useState(initialQuizId || '');
  const [status, setStatus] = useState<'DRAFT' | 'PUBLISHED' | 'CLOSED'>('DRAFT');
  const [settings, setSettings] = useState<Settings>(initialSettings);
  const [questions, setQuestions] = useState<QuestionDraft[]>([createEmptyQuestion()]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [source, setSource] = useState<'editor' | 'bank'>('editor');
  const [loading, setLoading] = useState(Boolean(initialQuizId));
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveMessage, setSaveMessage] = useState('');
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [previewValue, setPreviewValue] = useState<any>({});
  const [revision, setRevision] = useState(0);
  const hydrated = useRef(!initialQuizId);
  const saveInFlight = useRef(false);
  const pendingSave = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const isLocked = status !== 'DRAFT';
  const meaningfulQuestions = useMemo(() => questions.filter(hasQuestionContent), [questions]);
  const totalPoints = meaningfulQuestions.reduce((sum, question) => sum + Number(question.points || 0), 0);
  const reviewIssues = useMemo(() => {
    const issues: string[] = [];
    if (settings.title.trim().length < 3) issues.push('Tiêu đề phải có ít nhất 3 ký tự.');
    if (!meaningfulQuestions.length) issues.push('Quiz phải có ít nhất một câu hỏi.');
    if (settings.startDate && settings.dueDate && new Date(settings.startDate) >= new Date(settings.dueDate)) issues.push('Thời gian đóng phải sau thời gian mở.');
    questions.forEach((question, index) => {
      if (hasQuestionContent(question) && Number(question.points) <= 0) issues.push(`Câu ${index + 1} phải có điểm lớn hơn 0.`);
    });
    return issues;
  }, [meaningfulQuestions.length, questions, settings]);

  useEffect(() => {
    if (!initialQuizId) return;
    (async () => {
      try {
        const response = await fetchApi(`/quizzes/${initialQuizId}`);
        const quiz = response.data.quiz;
        setStatus(quiz.status);
        setSettings({
          title: quiz.title || '', timeLimit: quiz.time_limit || 15, passPercentage: quiz.pass_percentage ?? 60,
          quizType: quiz.quiz_type || 'REGULAR', startDate: toLocalDate(quiz.start_date), dueDate: toLocalDate(quiz.due_date),
          allowRetake: quiz.allow_retake !== false, maxAttempts: quiz.max_attempts || 0, shuffleOptions: Boolean(quiz.shuffle_options),
        });
        setQuestions(quiz.questions?.length ? quiz.questions.map(normalizeQuestionDraft) : [createEmptyQuestion()]);
      } catch (error: any) {
        setSaveMessage(error.message || 'Không thể tải quiz.'); setSaveState('error');
      } finally { hydrated.current = true; setLoading(false); }
    })();
  }, [initialQuizId]);

  const payload = useCallback(() => ({
    title: settings.title.trim(), time_limit: settings.timeLimit, pass_percentage: settings.passPercentage,
    quiz_type: settings.quizType, start_date: settings.startDate ? new Date(settings.startDate).toISOString() : null,
    due_date: settings.dueDate ? new Date(settings.dueDate).toISOString() : null, allow_retake: settings.allowRetake,
    max_attempts: settings.maxAttempts, shuffle_options: settings.shuffleOptions,
    questions: meaningfulQuestions.map(serializeQuestionDraft),
  }), [meaningfulQuestions, settings]);

  const saveDraft = useCallback(async (showValidation = false): Promise<string | null> => {
    if (isLocked || !hydrated.current) return quizId || null;
    if (settings.title.trim().length < 3) {
      if (showValidation) { setSaveState('error'); setSaveMessage('Nhập tiêu đề ít nhất 3 ký tự để lưu bản nháp.'); }
      return null;
    }
    if (saveInFlight.current) { pendingSave.current = true; return quizId || null; }
    saveInFlight.current = true; setSaveState('saving'); setSaveMessage('');
    try {
      let currentId = quizId;
      if (!currentId) {
        const response = await fetchApi(`/courses/${courseId}/quizzes`, { method: 'POST', body: JSON.stringify({ ...payload(), questions: [], status: 'DRAFT' }) });
        currentId = response.data.quiz.id;
        setQuizId(currentId);
        window.history.replaceState(null, '', `/courses/${courseId}/quizzes/${currentId}/edit`);
      }
      await fetchApi(`/courses/${courseId}/quizzes/${currentId}`, { method: 'PUT', body: JSON.stringify(payload()) });
      setLastSavedAt(new Date()); setSaveState('saved');
      return currentId;
    } catch (error: any) {
      setSaveState('error'); setSaveMessage(error.message || 'Không thể lưu bản nháp.'); return null;
    } finally {
      saveInFlight.current = false;
      if (pendingSave.current) { pendingSave.current = false; setRevision((value) => value + 1); }
    }
  }, [courseId, isLocked, payload, quizId, settings.title]);

  useEffect(() => {
    if (!hydrated.current || isLocked || settings.title.trim().length < 3) return;
    const timer = window.setTimeout(() => { void saveDraft(false); }, 1000);
    return () => window.clearTimeout(timer);
  }, [revision, settings, questions, isLocked, saveDraft]);

  const updateSettings = <K extends keyof Settings>(key: K, value: Settings[K]) => setSettings((current) => ({ ...current, [key]: value }));
  const updateQuestion = (index: number, question: QuestionDraft) => setQuestions((current) => current.map((item, itemIndex) => itemIndex === index ? question : item));
  const addQuestions = (items: QuestionDraft[]) => { setQuestions((current) => [...current.filter(hasQuestionContent), ...items]); setSource('editor'); setSelectedIndex(Math.max(0, meaningfulQuestions.length)); };

  const importFile = async (file?: File) => {
    if (!file) return;
    setSaveState('saving');
    try {
      const response = await parseQuizFileApi(file);
      const parsed = response.data?.questions || response.data?.items || [];
      addQuestions(parsed.map(normalizeQuestionDraft)); setSaveState('idle');
    } catch (error: any) { setSaveState('error'); setSaveMessage(error.message || 'Không thể nhập tệp câu hỏi.'); }
    finally { if (fileRef.current) fileRef.current.value = ''; }
  };

  const publish = async () => {
    if (reviewIssues.length) return;
    setPublishing(true); setSaveMessage('');
    try {
      const currentId = await saveDraft(true);
      if (!currentId) return;
      await fetchApi(`/quizzes/${currentId}/publish`, { method: 'POST', body: JSON.stringify({}) });
      setStatus('PUBLISHED'); router.push(`/courses/${courseId}?tab=quizzes`); router.refresh();
    } catch (error: any) {
      const apiError = error as ApiError;
      const details = apiError.details as { issues?: Array<{ questionNumber: number; message: string }> } | undefined;
      setSaveState('error'); setSaveMessage(details?.issues?.map((issue) => `Câu ${issue.questionNumber}: ${issue.message}`).join(' ') || apiError.message);
    } finally { setPublishing(false); }
  };

  if (loading) return <main className="min-h-screen grid place-items-center bg-slate-50"><Loader2 className="w-8 h-8 animate-spin text-brand-600" /></main>;

  const current = questions[Math.min(selectedIndex, questions.length - 1)] || createEmptyQuestion();
  return <main className="min-h-screen bg-slate-50 text-slate-900">
    <header className="sticky top-0 z-30 border-b bg-white/95 backdrop-blur px-4 py-3">
      <div className="max-w-[1500px] mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><Link href={`/courses/${courseId}?tab=quizzes`} aria-label="Quay lại khóa học" className="p-2 rounded-xl border hover:bg-slate-50"><ArrowLeft className="w-4 h-4" /></Link><div><h1 className="font-black">{initialQuizId ? 'Chỉnh sửa quiz' : 'Tạo quiz mới'}</h1><p className="text-xs text-slate-500">{isLocked ? 'Quiz đã phát hành — nội dung đang được khóa' : quizId ? 'Bản nháp trên máy chủ' : 'Bản nháp sẽ được tạo khi có tiêu đề'}</p></div></div>
        <div className="flex items-center gap-2 text-xs">{saveState === 'saving' && <span className="text-amber-700 flex gap-1"><Loader2 className="w-4 h-4 animate-spin" /> Đang lưu</span>}{saveState === 'saved' && <span className="text-emerald-700 flex gap-1"><Check className="w-4 h-4" /> Đã lưu {lastSavedAt?.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span>}<button type="button" disabled={isLocked || saveState === 'saving'} onClick={() => void saveDraft(true)} className="px-3 py-2 border rounded-xl font-bold flex gap-1 disabled:opacity-40"><Save className="w-4 h-4" /> Lưu</button></div>
      </div>
    </header>

    <div className="max-w-[1500px] mx-auto p-4 sm:p-6 space-y-5">
      <nav aria-label="Các bước tạo quiz" className="grid grid-cols-3 rounded-2xl border bg-white overflow-hidden">{[['1', 'Thiết lập'], ['2', 'Câu hỏi'], ['3', 'Rà soát & phát hành']].map(([number, label], index) => <button key={number} type="button" onClick={() => setStep(index + 1)} className={`p-3 text-xs sm:text-sm font-bold border-r last:border-r-0 ${step === index + 1 ? 'bg-brand-50 text-brand-700' : 'text-slate-500'}`}><span className="hidden sm:inline mr-2">{number}.</span>{label}</button>)}</nav>
      {saveState === 'error' && saveMessage && <div role="alert" className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-sm text-rose-700 flex gap-2"><AlertCircle className="w-5 h-5 shrink-0" />{saveMessage}</div>}

      {step === 1 && <section className="max-w-4xl mx-auto rounded-3xl border bg-white p-5 sm:p-8 space-y-5">
        <div><h2 className="text-xl font-black">Thiết lập cơ bản</h2><p className="text-sm text-slate-500">Các tùy chọn thường dùng được đặt trước; cấu hình nâng cao có thể mở khi cần.</p></div>
        <label className="block text-sm font-bold">Tiêu đề quiz<input autoFocus disabled={isLocked} value={settings.title} onChange={(event) => updateSettings('title', event.target.value)} placeholder="Ví dụ: Ôn tập chương 1" className="mt-1 w-full px-4 py-3 border rounded-xl disabled:bg-slate-100" /></label>
        <div className="grid sm:grid-cols-3 gap-4"><label className="text-sm font-bold">Loại quiz<select disabled={isLocked} value={settings.quizType} onChange={(event) => updateSettings('quizType', event.target.value as QuizType)} className="mt-1 w-full px-3 py-3 border rounded-xl bg-white disabled:bg-slate-100"><option value="PRACTICE">Luyện tập</option><option value="REGULAR">Thường xuyên</option><option value="MIDTERM">Giữa kỳ</option><option value="FINAL">Cuối kỳ</option></select></label><NumberInput label="Thời gian (phút)" value={settings.timeLimit} disabled={isLocked} min={1} onChange={(value) => updateSettings('timeLimit', value)} /><NumberInput label="Điểm đạt (%)" value={settings.passPercentage} disabled={isLocked} min={0} max={100} onChange={(value) => updateSettings('passPercentage', value)} /></div>
        <div className="grid sm:grid-cols-2 gap-4"><DateInput label="Mở từ" value={settings.startDate} disabled={isLocked} onChange={(value) => updateSettings('startDate', value)} /><DateInput label="Đóng lúc" value={settings.dueDate} disabled={isLocked} onChange={(value) => updateSettings('dueDate', value)} /></div>
        <details className="rounded-2xl border"><summary className="cursor-pointer p-4 font-bold text-sm flex gap-2"><Settings2 className="w-4 h-4" /> Tùy chọn nâng cao</summary><div className="p-4 pt-0 grid sm:grid-cols-3 gap-4"><label className="text-sm font-bold flex items-center gap-2"><input type="checkbox" disabled={isLocked} checked={settings.allowRetake} onChange={(event) => updateSettings('allowRetake', event.target.checked)} /> Cho phép làm lại</label><label className="text-sm font-bold flex items-center gap-2"><input type="checkbox" disabled={isLocked} checked={settings.shuffleOptions} onChange={(event) => updateSettings('shuffleOptions', event.target.checked)} /> Đảo đáp án</label><NumberInput label="Số lượt (0 = không giới hạn)" value={settings.maxAttempts} disabled={isLocked} min={0} onChange={(value) => updateSettings('maxAttempts', value)} /></div></details>
      </section>}

      {step === 2 && <section className="space-y-3">
        <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setSource('editor')} className={`px-4 py-2 rounded-xl text-xs font-bold border ${source === 'editor' ? 'bg-slate-900 text-white' : 'bg-white'}`}>Soạn trực tiếp</button><button type="button" onClick={() => setSource('bank')} className={`px-4 py-2 rounded-xl text-xs font-bold border ${source === 'bank' ? 'bg-indigo-600 text-white' : 'bg-white'}`}>Chọn từ ngân hàng</button><button type="button" disabled={isLocked} onClick={() => fileRef.current?.click()} className="px-4 py-2 rounded-xl text-xs font-bold border bg-white flex gap-1"><FileUp className="w-4 h-4" /> Import tệp</button><input ref={fileRef} type="file" accept=".docx,.txt,.csv,.json" className="hidden" onChange={(event) => void importFile(event.target.files?.[0])} /></div>
        {source === 'bank' ? <div className="rounded-3xl border bg-white overflow-hidden"><QuestionBankPicker courseId={courseId} onAdd={addQuestions} /></div> : <div className="grid lg:grid-cols-[230px_minmax(0,1fr)_minmax(300px,0.8fr)] gap-4 items-start">
          <aside className="rounded-2xl border bg-white p-3 lg:sticky lg:top-24"><div className="flex items-center justify-between mb-2"><strong className="text-sm">Câu hỏi</strong><button type="button" disabled={isLocked} onClick={() => { setQuestions((items) => [...items, createEmptyQuestion()]); setSelectedIndex(questions.length); }} className="p-1.5 rounded-lg bg-brand-50 text-brand-700 disabled:opacity-40" aria-label="Thêm câu hỏi"><Plus className="w-4 h-4" /></button></div><div className="space-y-1 max-h-[65vh] overflow-y-auto">{questions.map((question, index) => <button type="button" key={question.id || index} onClick={() => setSelectedIndex(index)} className={`w-full p-2.5 rounded-xl text-left text-xs ${selectedIndex === index ? 'bg-brand-600 text-white' : 'hover:bg-slate-100'}`}><strong>Câu {index + 1}</strong><span className="block truncate opacity-75">{question.content || 'Chưa có nội dung'}</span></button>)}</div></aside>
          <div><QuizQuestionEditorCard question={current} index={selectedIndex} totalQuestions={questions.length} layout="create" contentLocked={isLocked} onChange={(question) => updateQuestion(selectedIndex, question)} onRemove={() => { const next = questions.filter((_, index) => index !== selectedIndex); setQuestions(next.length ? next : [createEmptyQuestion()]); setSelectedIndex(Math.max(0, selectedIndex - 1)); }} /></div>
          <aside className="rounded-2xl border bg-white p-5 lg:sticky lg:top-24"><p className="text-[11px] font-black uppercase tracking-wide text-slate-500 mb-3">Xem trước cho sinh viên</p><QuestionContentRenderer content={current.content} blocks={current.content_blocks} /><div className="mt-4"><QuestionResponseInput question={previewQuestion(current)} value={previewValue} onChange={setPreviewValue} /></div></aside>
        </div>}
      </section>}

      {step === 3 && <section className="max-w-5xl mx-auto grid md:grid-cols-[1fr_320px] gap-5"><div className="rounded-3xl border bg-white p-6 space-y-5"><div><h2 className="text-xl font-black">Rà soát trước khi phát hành</h2><p className="text-sm text-slate-500">Kiểm tra cấu hình, câu hỏi và tổng điểm. API sẽ xác thực hợp đồng của cả 18 loại trước khi phát hành.</p></div>{reviewIssues.length ? <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><strong className="text-sm text-amber-900">Cần hoàn thiện</strong><ul className="mt-2 list-disc pl-5 text-sm text-amber-800 space-y-1">{reviewIssues.map((issue) => <li key={issue}>{issue}</li>)}</ul></div> : <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800 flex gap-2"><CheckCircle2 className="w-5 h-5" /><span className="text-sm font-bold">Đã sẵn sàng để phát hành.</span></div>}<div className="divide-y border rounded-2xl">{meaningfulQuestions.map((question, index) => <button type="button" key={question.id || index} onClick={() => { setSelectedIndex(index); setStep(2); }} className="w-full p-3 flex items-center justify-between text-left hover:bg-slate-50"><span className="text-sm font-bold truncate">{index + 1}. {question.content || question.type}</span><span className="text-xs text-slate-500 shrink-0 ml-2">{question.points} điểm</span></button>)}</div></div><aside className="rounded-3xl border bg-white p-6 h-fit space-y-4"><Summary label="Trạng thái" value={status === 'DRAFT' ? 'Bản nháp' : 'Đã phát hành'} /><Summary label="Số câu" value={String(meaningfulQuestions.length)} /><Summary label="Tổng điểm" value={String(totalPoints)} /><Summary label="Thời gian" value={`${settings.timeLimit} phút`} />{isLocked ? <div className="p-3 bg-slate-100 rounded-xl text-sm">Quiz đã phát hành. Hãy nhân bản nếu cần thay đổi nội dung.</div> : <button type="button" disabled={publishing || saveState === 'saving' || reviewIssues.length > 0} onClick={() => void publish()} className="w-full px-4 py-3 bg-emerald-600 text-white rounded-xl font-black flex items-center justify-center gap-2 disabled:opacity-40">{publishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Phát hành quiz</button>}</aside></section>}

      <div className="flex justify-between"><button type="button" disabled={step === 1} onClick={() => setStep((value) => Math.max(1, value - 1))} className="px-4 py-2 border bg-white rounded-xl text-sm font-bold disabled:opacity-30"><ArrowLeft className="inline w-4 h-4" /> Quay lại</button><button type="button" disabled={step === 3} onClick={() => setStep((value) => Math.min(3, value + 1))} className="px-4 py-2 bg-slate-900 text-white rounded-xl text-sm font-bold disabled:opacity-30">Tiếp tục <ArrowRight className="inline w-4 h-4" /></button></div>
    </div>
  </main>;
}

function NumberInput({ label, value, onChange, min, max, disabled }: { label: string; value: number; onChange: (value: number) => void; min?: number; max?: number; disabled?: boolean }) {
  return <label className="text-sm font-bold">{label}<input type="number" value={value} min={min} max={max} disabled={disabled} onChange={(event) => onChange(Number(event.target.value))} className="mt-1 w-full px-3 py-3 border rounded-xl disabled:bg-slate-100" /></label>;
}
function DateInput({ label, value, onChange, disabled }: { label: string; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  return <label className="text-sm font-bold">{label}<input type="datetime-local" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} className="mt-1 w-full px-3 py-3 border rounded-xl disabled:bg-slate-100" /></label>;
}
function Summary({ label, value }: { label: string; value: string }) { return <div className="flex justify-between text-sm"><span className="text-slate-500">{label}</span><strong>{value}</strong></div>; }
