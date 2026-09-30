'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, ArrowRight, BookCopy, Check, CheckCircle2, FileUp, Loader2, Plus, Save, Send, Settings2, Trash2 } from 'lucide-react';
import { ApiError, fetchApi, parseQuizFileApi } from '../lib/api';
import { validateQuizBuilderStep } from '../lib/quiz-builder-validation';
import { createEmptyQuestion, hasQuestionContent, mergePersistedQuestionIdentities, normalizeQuestionDraft, QuestionDraft, serializeAnswerCorrectionState, serializeQuestionDraft } from '../lib/quiz-types';
import QuizTemplatePicker from './QuizTemplatePicker';
import QuestionContentRenderer from './QuestionContentRenderer';
import QuestionResponseInput from './QuestionResponseInput';
import QuizQuestionEditorCard from './QuizQuestionEditorCard';
import { QuizTemplateSaveDialog } from './QuizTemplateDialogs';
import LessonPicker, { type LessonOption } from './course/LessonPicker';

type QuizType = 'PRACTICE' | 'REGULAR' | 'MIDTERM' | 'FINAL';
type ResultVisibility = 'FULL_REVIEW' | 'SCORE_ONLY' | 'AFTER_DUE_DATE' | 'HIDDEN';
type SaveState = 'idle' | 'saving' | 'saved' | 'error';

interface Props { courseId: string; quizId?: string; creationMode?: boolean; initialLessonId?: string }

interface Settings {
  title: string;
  timeLimit: number;
  passPercentage: number;
  quizType: QuizType;
  startDate: string;
  dueDate: string;
  allowRetake: boolean;
  maxAttempts: number;
  maxTabSwitches: number;
  lessonId: string | null;
  shuffleOptions: boolean;
  shuffleQuestions: boolean;
  questionLimit: number | null;
  resultVisibility: ResultVisibility;
}

const initialSettings: Settings = { title: '', timeLimit: 15, passPercentage: 60, quizType: 'REGULAR', startDate: '', dueDate: '', allowRetake: true, maxAttempts: 0, maxTabSwitches: 0, lessonId: null, shuffleOptions: false, shuffleQuestions: false, questionLimit: null, resultVisibility: 'FULL_REVIEW' };

function toLocalDate(value?: string | null) {
  return value ? new Date(value).toISOString().slice(0, 16) : '';
}

function previewQuestion(question: QuestionDraft) {
  return {
    ...question,
    contentBlocks: question.content_blocks,
    interactionConfig: question.interaction_config,
    options: question.options.map((option, index) => ({
      id: option.id,
      originalLetter: option.id,
      displayLetter: String.fromCharCode(65 + index),
      rawText: option.text,
      cleanedText: option.text,
      imageUrl: option.imageUrl,
    })),
  };
}

export default function QuizBuilder({ courseId, quizId: initialQuizId, creationMode = false, initialLessonId }: Props) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [quizId, setQuizId] = useState(initialQuizId || '');
  const [status, setStatus] = useState<'DRAFT' | 'PUBLISHED' | 'CLOSED'>('DRAFT');
  const [settings, setSettings] = useState<Settings>({ ...initialSettings, lessonId: initialLessonId || null });
  const [courseLessons, setCourseLessons] = useState<LessonOption[]>([]);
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
  const [correctionReason, setCorrectionReason] = useState('');
  const [showTemplateDialog, setShowTemplateDialog] = useState(false);
  const [gradesReleasedAt, setGradesReleasedAt] = useState<string | null>(null);
  const [stepIssues, setStepIssues] = useState<string[]>([]);
  const hydrated = useRef(!initialQuizId);
  const savedAnswerStates = useRef(new Map<string, string>());
  const saveInFlight = useRef(false);
  const saveCompletion = useRef<Promise<void> | null>(null);
  const finishSave = useRef<(() => void) | null>(null);
  const pendingSave = useRef(false);
  const revisionRef = useRef(0);
  const lastSavedRevision = useRef(0);
  const saveDraftRef = useRef<(showValidation?: boolean) => Promise<string | null>>(async () => null);
  const fileRef = useRef<HTMLInputElement>(null);

  const isPublished = status === 'PUBLISHED';
  const isLocked = false;
  const meaningfulQuestions = useMemo(() => questions.filter(hasQuestionContent), [questions]);
  const totalPoints = meaningfulQuestions.reduce((sum, question) => sum + Number(question.points || 0), 0);
  const reviewIssues = useMemo(() => validateQuizBuilderStep(3, settings, questions), [questions, settings]);

  useEffect(() => {
    fetchApi(`/courses/${courseId}`)
      .then((response) => setCourseLessons((response.data?.course?.lessons || []).map((lesson: any) => ({ id: lesson.id, title: lesson.title }))))
      .catch(() => setCourseLessons([]));
  }, [courseId]);

  useEffect(() => {
    if (!initialQuizId) return;
    (async () => {
      try {
        const response = await fetchApi(`/quizzes/${initialQuizId}`);
        const quiz = response.data.quiz;
        setStatus(quiz.status);
        setGradesReleasedAt(quiz.grades_released_at || null);
        setSettings({
          title: quiz.title || '', timeLimit: quiz.time_limit || 15, passPercentage: quiz.pass_percentage ?? 60,
          quizType: quiz.quiz_type || 'REGULAR', startDate: toLocalDate(quiz.start_date), dueDate: toLocalDate(quiz.due_date),
          allowRetake: quiz.allow_retake !== false, maxAttempts: quiz.max_attempts || 0, maxTabSwitches: quiz.max_tab_switches || 0, lessonId: quiz.lesson_id || null, shuffleOptions: Boolean(quiz.shuffle_options),
          shuffleQuestions: Boolean(quiz.shuffle_questions), questionLimit: quiz.question_limit ?? null, resultVisibility: quiz.result_visibility || 'FULL_REVIEW',
        });
        const normalizedQuestions = quiz.questions?.length ? quiz.questions.map(normalizeQuestionDraft) : [];
        setQuestions(normalizedQuestions);
        savedAnswerStates.current = new Map(normalizedQuestions.flatMap((question: QuestionDraft) => question.id ? [[question.id, serializeAnswerCorrectionState(question)] as const] : []));
      } catch (error: any) {
        setSaveMessage(error.message || 'Không thể tải quiz.'); setSaveState('error');
      } finally { hydrated.current = true; setLoading(false); }
    })();
  }, [initialQuizId]);

  const payload = useCallback(() => ({
    title: settings.title.trim(), time_limit: settings.timeLimit, pass_percentage: settings.passPercentage,
    quiz_type: settings.quizType, start_date: settings.startDate ? new Date(settings.startDate).toISOString() : null,
    due_date: settings.dueDate ? new Date(settings.dueDate).toISOString() : null, allow_retake: settings.allowRetake,
    max_attempts: settings.allowRetake ? settings.maxAttempts : 1, max_tab_switches: settings.maxTabSwitches, lesson_id: settings.lessonId, shuffle_options: settings.shuffleOptions,
    shuffle_questions: settings.shuffleQuestions, question_limit: settings.questionLimit, result_visibility: settings.resultVisibility,
    questions: meaningfulQuestions.map(serializeQuestionDraft),
    ...(correctionReason.trim() ? { answer_correction_reason: correctionReason.trim() } : {}),
  }), [correctionReason, meaningfulQuestions, settings]);

  const hasAnswerCorrection = useMemo(() => isPublished && questions.some((question) => question.id && savedAnswerStates.current.has(question.id) && savedAnswerStates.current.get(question.id) !== serializeAnswerCorrectionState(question)), [isPublished, questions]);

  const saveDraft = useCallback(async (showValidation = false): Promise<string | null> => {
    if (!hydrated.current) return quizId || null;
    if (settings.title.trim().length < 3) {
      if (showValidation) { setSaveState('error'); setSaveMessage('Nhập tiêu đề ít nhất 3 ký tự để lưu bản nháp.'); }
      return null;
    }
    if (hasAnswerCorrection && correctionReason.trim().length < 10) {
      if (showValidation) { setSaveState('error'); setSaveMessage('Hãy nhập lý do đính chính đáp án ít nhất 10 ký tự. Các bài đã nộp sẽ được chấm lại.'); }
      return null;
    }
    if (saveInFlight.current) {
      if (!showValidation) { pendingSave.current = true; return quizId || null; }
      await saveCompletion.current;
      return saveDraftRef.current(true);
    }
    const submittedRevision = revisionRef.current;
    const submittedQuestions = meaningfulQuestions;
    saveInFlight.current = true;
    saveCompletion.current = new Promise<void>((resolve) => { finishSave.current = resolve; });
    setSaveState('saving'); setSaveMessage('');
    try {
      let currentId = quizId;
      if (!currentId) {
        const response = await fetchApi(`/courses/${courseId}/quizzes`, { method: 'POST', body: JSON.stringify({ ...payload(), questions: [], status: 'DRAFT' }) });
        currentId = response.data.quiz.id;
        setQuizId(currentId);
        window.history.replaceState(null, '', `/courses/${courseId}/quizzes/${currentId}/edit`);
      }
      const updateResponse = await fetchApi(`/courses/${courseId}/quizzes/${currentId}`, { method: 'PUT', body: JSON.stringify(payload()) });
      const persistedQuestions = (updateResponse.data.quiz?.questions || []).map(normalizeQuestionDraft);
      savedAnswerStates.current = new Map(persistedQuestions.flatMap((question: QuestionDraft) => question.id ? [[question.id, serializeAnswerCorrectionState(question)] as const] : []));
      lastSavedRevision.current = submittedRevision;
      setQuestions((current) => mergePersistedQuestionIdentities(current, submittedQuestions, persistedQuestions));
      if (revisionRef.current === submittedRevision) {
        setCorrectionReason('');
        setLastSavedAt(new Date()); setSaveState('saved');
      } else {
        setSaveState('idle');
      }
      return currentId;
    } catch (error: any) {
      setSaveState('error'); setSaveMessage(error.message || 'Không thể lưu bản nháp.'); return null;
    } finally {
      saveInFlight.current = false;
      finishSave.current?.(); finishSave.current = null; saveCompletion.current = null;
      if (pendingSave.current) { pendingSave.current = false; window.setTimeout(() => { void saveDraftRef.current(false); }, 0); }
    }
  }, [correctionReason, courseId, hasAnswerCorrection, meaningfulQuestions, payload, quizId, settings.title]);

  saveDraftRef.current = saveDraft;

  useEffect(() => {
    if (!revision || revision === lastSavedRevision.current || !hydrated.current) return;
    const timer = window.setTimeout(() => {
      if (revision !== lastSavedRevision.current) void saveDraftRef.current(false);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [revision]);

  const markDirty = () => { revisionRef.current += 1; setRevision(revisionRef.current); setStepIssues([]); };
  const updateSettings = <K extends keyof Settings>(key: K, value: Settings[K]) => { setSettings((current) => ({ ...current, [key]: value })); markDirty(); };
  const updateQuestion = (index: number, question: QuestionDraft) => { setQuestions((current) => current.map((item, itemIndex) => itemIndex === index ? question : item)); markDirty(); };
  const addQuestions = (items: QuestionDraft[]) => { setQuestions((current) => [...current.filter(hasQuestionContent), ...items]); setSource('editor'); setSelectedIndex(Math.max(0, meaningfulQuestions.length)); markDirty(); };
  const removeQuestion = (index: number) => {
    const question = questions[index];
    if (question && hasQuestionContent(question) && !window.confirm(isPublished ? 'Câu hỏi sẽ bị loại khỏi version mới. Các lượt làm cũ vẫn giữ câu này. Tiếp tục?' : 'Xóa câu hỏi này?')) return;
    setQuestions((current) => current.filter((_, itemIndex) => itemIndex !== index));
    setSelectedIndex((current) => Math.max(0, Math.min(current, questions.length - 2)));
    markDirty();
  };

  const goToStep = (target: number) => {
    if (target <= step) { setStepIssues([]); setStep(target); return; }
    const issues = [
      ...(target > 1 ? validateQuizBuilderStep(1, settings, questions) : []),
      ...(target > 2 ? validateQuizBuilderStep(2, settings, questions) : []),
    ];
    if (issues.length) { setStepIssues(Array.from(new Set(issues))); return; }
    setStepIssues([]); setStep(target);
  };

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
    if (reviewIssues.length) { setStepIssues(reviewIssues); return; }
    setPublishing(true); setSaveMessage('');
    try {
      const currentId = await saveDraft(true);
      if (!currentId) return;
      await fetchApi(`/quizzes/${currentId}/publish`, { method: 'POST', body: JSON.stringify({}) });
      setStatus('PUBLISHED'); router.replace(`/courses/${courseId}?tab=quizzes`); router.refresh();
    } catch (error: any) {
      const apiError = error as ApiError;
      const details = apiError.details as { issues?: Array<{ questionNumber: number; message: string }> } | undefined;
      setSaveState('error'); setSaveMessage(details?.issues?.map((issue) => `Câu ${issue.questionNumber}: ${issue.message}`).join(' ') || apiError.message);
    } finally { setPublishing(false); }
  };

  const openTemplateDialog = async () => {
    if (reviewIssues.length) { setStepIssues(reviewIssues); return; }
    const currentId = await saveDraft(true);
    if (currentId) setShowTemplateDialog(true);
  };

  const savePublishedVersion = async () => {
    if (reviewIssues.length) { setStepIssues(reviewIssues); return; }
    const currentId = await saveDraft(true);
    if (currentId) { router.replace(`/courses/${courseId}?tab=quizzes`); router.refresh(); }
  };

  const useTemplate = async (templateId: string) => {
    if (isPublished) throw new Error('Không thể thay toàn bộ đề của quiz đã phát hành. Hãy tạo một quiz mới từ ngân hàng đề.');
    const currentId = await saveDraft(true);
    if (!currentId) throw new Error('Hãy lưu thiết lập quiz trước khi chọn đề XML.');
    hydrated.current = false;
    pendingSave.current = false;
    try {
      await fetchApi(`/quiz-templates/${templateId}/copy`, {
        method: 'POST',
        body: JSON.stringify({ course_id: courseId, target_quiz_id: currentId }),
      });
      window.location.assign(`/courses/${courseId}/quizzes/${currentId}/edit`);
    } catch (error) {
      hydrated.current = true;
      throw error;
    }
  };

  if (loading) return <main className="min-h-screen grid place-items-center bg-slate-50"><Loader2 className="w-8 h-8 animate-spin text-brand-600" /></main>;

  const current = questions[Math.min(selectedIndex, questions.length - 1)] || createEmptyQuestion();
  return <main className="min-h-screen bg-slate-50 text-slate-900">
    <header className="sticky top-0 z-30 border-b bg-white/95 backdrop-blur px-4 py-3">
      <div className="max-w-[1500px] mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><Link href={`/courses/${courseId}?tab=quizzes`} aria-label="Quay lại khóa học" className="p-2 rounded-xl border hover:bg-slate-50"><ArrowLeft className="w-4 h-4" /></Link><div><h1 className="font-black">{creationMode || !initialQuizId ? 'Tạo quiz mới' : 'Chỉnh sửa quiz'}</h1><p className="text-xs text-slate-500">{isPublished ? 'Thay đổi nội dung sẽ tạo version mới; lượt cũ giữ nguyên đề đã làm' : quizId ? 'Bản nháp trên máy chủ' : 'Bản nháp sẽ được tạo khi có tiêu đề'}</p></div></div>
        <div className="flex items-center gap-2 text-xs">{saveState === 'saving' && <span className="text-amber-700 flex gap-1"><Loader2 className="w-4 h-4 animate-spin" /> Đang lưu</span>}{saveState === 'saved' && <span className="text-emerald-700 flex gap-1"><Check className="w-4 h-4" /> Đã lưu {lastSavedAt?.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span>}<button type="button" disabled={saveState === 'saving'} onClick={() => void openTemplateDialog()} className="px-3 py-2 border rounded-xl font-bold flex gap-1 disabled:opacity-40"><BookCopy className="w-4 h-4" /> Ngân hàng đề</button><button type="button" disabled={saveState === 'saving'} onClick={() => void saveDraft(true)} className="px-3 py-2 border rounded-xl font-bold flex gap-1 disabled:opacity-40"><Save className="w-4 h-4" /> Lưu</button></div>
      </div>
    </header>

    <div className="max-w-[1500px] mx-auto p-4 sm:p-6 space-y-5">
      <nav aria-label="Các bước tạo quiz" className="grid grid-cols-3 rounded-2xl border bg-white overflow-hidden">{[['1', 'Thiết lập'], ['2', 'Câu hỏi'], ['3', 'Rà soát & phát hành']].map(([number, label], index) => <button key={number} type="button" onClick={() => goToStep(index + 1)} className={`p-3 text-xs sm:text-sm font-bold border-r last:border-r-0 ${step === index + 1 ? 'bg-brand-50 text-brand-700' : 'text-slate-500'}`}><span className="hidden sm:inline mr-2">{number}.</span>{label}</button>)}</nav>
      {stepIssues.length > 0 && <div role="alert" className="p-4 rounded-xl border border-amber-200 bg-amber-50 text-sm text-amber-800"><strong>Hãy hoàn thiện bước hiện tại trước khi tiếp tục:</strong><ul className="mt-2 list-disc pl-5 space-y-1">{stepIssues.map((issue) => <li key={issue}>{issue}</li>)}</ul></div>}
      {saveState === 'error' && saveMessage && <div role="alert" className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-sm text-rose-700 flex gap-2"><AlertCircle className="w-5 h-5 shrink-0" />{saveMessage}</div>}
      {isPublished && hasAnswerCorrection && <label className="block rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-bold text-amber-950">Lý do đính chính đáp án<textarea rows={2} value={correctionReason} onChange={(event) => { setCorrectionReason(event.target.value); markDirty(); }} placeholder="Mô tả lỗi đáp án và lý do cần chấm lại các bài đã nộp (ít nhất 10 ký tự)" className="mt-2 w-full rounded-xl border border-amber-300 bg-white px-3 py-2 font-normal" /><span className="mt-1 block text-xs font-normal">Khi lưu, hệ thống sẽ chấm lại các lượt đã nộp và thông báo nếu điểm thay đổi.</span></label>}

      {step === 1 && <section className="max-w-4xl mx-auto rounded-3xl border bg-white p-5 sm:p-8 space-y-5">
        <div><h2 className="text-xl font-black">Thiết lập cơ bản</h2><p className="text-sm text-slate-500">Các tùy chọn thường dùng được đặt trước; cấu hình nâng cao có thể mở khi cần.</p></div>
        <label className="block text-sm font-bold">Tiêu đề quiz<input autoFocus disabled={isLocked} value={settings.title} onChange={(event) => updateSettings('title', event.target.value)} placeholder="Ví dụ: Ôn tập chương 1" className="mt-1 w-full px-4 py-3 border rounded-xl disabled:bg-slate-100" /></label>
        <div className="grid sm:grid-cols-3 gap-4"><label className="text-sm font-bold">Loại quiz<select disabled={isLocked} value={settings.quizType} onChange={(event) => updateSettings('quizType', event.target.value as QuizType)} className="mt-1 w-full px-3 py-3 border rounded-xl bg-white disabled:bg-slate-100"><option value="PRACTICE">Luyện tập</option><option value="REGULAR">Thường xuyên</option><option value="MIDTERM">Giữa kỳ</option><option value="FINAL">Cuối kỳ</option></select></label><NumberInput label="Thời gian (phút)" value={settings.timeLimit} disabled={isLocked} min={1} onChange={(value) => updateSettings('timeLimit', value)} /><NumberInput label="Điểm đạt (%)" value={settings.passPercentage} disabled={isLocked} min={0} max={100} onChange={(value) => updateSettings('passPercentage', value)} /></div>
        {courseLessons.length > 0 && <div className="text-sm"><LessonPicker lessons={courseLessons} value={settings.lessonId} disabled={isLocked} onChange={(value) => updateSettings('lessonId', value)} label="Thuộc bài học" hint="Quiz gắn với bài học sẽ hiện ngay trong bài; đạt quiz cũng giúp hoàn thành bài học đó." /></div>}
        <div className="grid sm:grid-cols-2 gap-4"><DateInput label="Mở từ" value={settings.startDate} disabled={isLocked} onChange={(value) => updateSettings('startDate', value)} /><DateInput label="Đóng lúc" value={settings.dueDate} disabled={isLocked} onChange={(value) => updateSettings('dueDate', value)} /></div>
        <details className="rounded-2xl border"><summary className="cursor-pointer p-4 font-bold text-sm flex gap-2"><Settings2 className="w-4 h-4" /> Tùy chọn nâng cao</summary><div className="p-4 pt-0 grid sm:grid-cols-3 gap-4"><label className="text-sm font-bold flex items-center gap-2"><input type="checkbox" disabled={isLocked} checked={settings.allowRetake} onChange={(event) => updateSettings('allowRetake', event.target.checked)} /> Cho phép làm lại</label><label className="text-sm font-bold flex items-center gap-2"><input type="checkbox" disabled={isLocked} checked={settings.shuffleOptions} onChange={(event) => updateSettings('shuffleOptions', event.target.checked)} /> Đảo đáp án</label><NumberInput label={settings.allowRetake ? 'Số lượt (0 = không giới hạn)' : 'Số lượt (đã khóa còn 1)'} value={settings.allowRetake ? settings.maxAttempts : 1} disabled={isLocked || !settings.allowRetake} min={0} onChange={(value) => updateSettings('maxAttempts', value)} /><NumberInput label="Tự nộp bài khi rời trang quá (lần, 0 = chỉ cảnh báo)" value={settings.maxTabSwitches} disabled={isLocked} min={0} max={50} onChange={(value) => updateSettings('maxTabSwitches', Math.min(50, Math.max(0, Math.trunc(value) || 0)))} /></div></details>
      </section>}

      {step === 1 && <section className="max-w-4xl mx-auto rounded-3xl border bg-white p-5 sm:p-8 space-y-4">
        <h2 className="text-lg font-black">Cách ra đề và xem kết quả</h2>
        <label className="block text-sm font-bold">Sau khi nộp bài, sinh viên được xem gì?
          <select value={settings.resultVisibility} onChange={(event) => updateSettings('resultVisibility', event.target.value as ResultVisibility)} className="mt-2 w-full rounded-xl border bg-white px-3 py-3">
            <option value="FULL_REVIEW">Điểm và toàn bộ bài làm</option>
            <option value="SCORE_ONLY">Chỉ điểm</option>
            <option value="AFTER_DUE_DATE">Điểm sau khi hết hạn làm bài</option>
            <option value="HIDDEN">Ẩn điểm đến khi giảng viên công bố</option>
          </select>
        </label>
        {settings.resultVisibility === 'AFTER_DUE_DATE' && <p className="text-xs text-amber-700">Cần đặt hạn đóng ở trên để dùng chế độ này.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={settings.shuffleQuestions} onChange={(event) => updateSettings('shuffleQuestions', event.target.checked)} /> Đảo thứ tự câu hỏi theo lượt làm</label>
          <label className="text-sm font-bold">Số câu ra đề (để trống = tất cả)
            <input type="number" min={1} value={settings.questionLimit ?? ''} onChange={(event) => updateSettings('questionLimit', event.target.value === '' ? null : Number(event.target.value))} className="mt-2 w-full rounded-xl border px-3 py-3" />
          </label>
        </div>
      </section>}

      {step === 1 && isPublished && settings.resultVisibility === 'HIDDEN' && <section className="max-w-4xl mx-auto rounded-3xl border bg-white p-5 sm:p-8">
        <h2 className="font-black">Công bố điểm</h2>
        <p className="mt-1 text-sm text-slate-500">Khi công bố, sinh viên sẽ thấy điểm và bảng điểm, nhưng không thấy đáp án chi tiết.</p>
        <button type="button" disabled={!quizId || Boolean(gradesReleasedAt)} onClick={async () => {
          try {
            const response = await fetchApi(`/quizzes/${quizId}/results/release`, { method: 'POST' });
            setGradesReleasedAt(response.data.gradesReleasedAt);
          } catch (error: any) { setSaveState('error'); setSaveMessage(error.message || 'Không thể công bố điểm.'); }
        }} className="mt-4 rounded-xl bg-brand-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{gradesReleasedAt ? 'Đã công bố điểm' : 'Công bố điểm cho sinh viên'}</button>
      </section>}

      {step === 2 && <section className="space-y-3">
        <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setSource('editor')} className={`px-4 py-2 rounded-xl text-xs font-bold border ${source === 'editor' ? 'bg-slate-900 text-white' : 'bg-white'}`}>Soạn trực tiếp</button><button type="button" onClick={() => setSource('bank')} className={`px-4 py-2 rounded-xl text-xs font-bold border ${source === 'bank' ? 'bg-indigo-600 text-white' : 'bg-white'}`}>Chọn từ ngân hàng</button><button type="button" disabled={isLocked} onClick={() => fileRef.current?.click()} className="px-4 py-2 rounded-xl text-xs font-bold border bg-white flex gap-1"><FileUp className="w-4 h-4" /> Import tệp</button><input ref={fileRef} type="file" accept=".docx,.txt,.csv,.json" className="hidden" onChange={(event) => void importFile(event.target.files?.[0])} /></div>
        {source === 'bank' ? <div className="rounded-3xl border bg-white overflow-hidden"><QuizTemplatePicker onUse={useTemplate} /></div> : <div className="grid lg:grid-cols-[230px_minmax(0,1fr)_minmax(300px,0.8fr)] gap-4 items-start">
          <aside className="rounded-2xl border bg-white p-3 lg:sticky lg:top-24"><div className="flex items-center justify-between mb-2"><strong className="text-sm">Câu hỏi</strong><button type="button" disabled={isLocked} onClick={() => { setQuestions((items) => [...items, createEmptyQuestion()]); setSelectedIndex(questions.length); markDirty(); }} className="p-1.5 rounded-lg bg-brand-50 text-brand-700 disabled:opacity-40" aria-label="Thêm câu hỏi"><Plus className="w-4 h-4" /></button></div><div className="space-y-1 max-h-[65vh] overflow-y-auto">{questions.map((question, index) => <div key={question.client_key} className={`flex items-stretch rounded-xl ${selectedIndex === index ? 'bg-brand-600 text-white' : 'hover:bg-slate-100'}`}><button type="button" onClick={() => setSelectedIndex(index)} className="min-w-0 flex-1 p-2.5 text-left text-xs"><strong>Câu {index + 1}</strong><span className="block truncate opacity-75">{question.content || 'Chưa có nội dung'}</span></button><button type="button" onClick={() => removeQuestion(index)} className={`px-2.5 rounded-r-xl ${selectedIndex === index ? 'text-white/80 hover:bg-white/15' : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'}`} aria-label={`Xóa câu ${index + 1}`} title="Xóa câu hỏi"><Trash2 className="w-4 h-4" /></button></div>)}</div></aside>
          <div>{questions.length > 0 ? <QuizQuestionEditorCard question={current} index={selectedIndex} totalQuestions={questions.length} layout="create" contentLocked={false} onChange={(question) => updateQuestion(selectedIndex, question)} onRemove={() => removeQuestion(selectedIndex)} /> : <div className="rounded-3xl border-2 border-dashed bg-white p-10 text-center"><p className="font-bold text-slate-700">Quiz chưa có câu hỏi</p><p className="mt-1 text-sm text-slate-500">Bạn có thể tạo câu mới, chọn từ ngân hàng hoặc import.</p><button type="button" onClick={() => { setQuestions([createEmptyQuestion()]); setSelectedIndex(0); markDirty(); }} className="mt-4 px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-bold"><Plus className="inline w-4 h-4" /> Thêm câu hỏi</button></div>}</div>
          <aside className="rounded-2xl border bg-white p-5 lg:sticky lg:top-24"><p className="text-[11px] font-black uppercase tracking-wide text-slate-500 mb-3">Xem trước cho sinh viên</p>{questions.length > 0 ? <><QuestionContentRenderer content={current.content} blocks={current.content_blocks} /><div className="mt-4"><QuestionResponseInput question={previewQuestion(current)} value={previewValue} onChange={setPreviewValue} /></div></> : <p className="text-sm text-slate-400">Thêm câu hỏi để xem trước.</p>}</aside>
        </div>}
      </section>}

      {step === 3 && <section className="max-w-5xl mx-auto grid md:grid-cols-[1fr_320px] gap-5"><div className="rounded-3xl border bg-white p-6 space-y-5"><div><h2 className="text-xl font-black">{isPublished ? 'Rà soát version mới' : 'Rà soát trước khi phát hành'}</h2><p className="text-sm text-slate-500">Kiểm tra cấu hình, câu hỏi và tổng điểm. API sẽ xác thực hợp đồng của cả 18 loại.</p></div>{reviewIssues.length ? <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><strong className="text-sm text-amber-900">Cần hoàn thiện</strong><ul className="mt-2 list-disc pl-5 text-sm text-amber-800 space-y-1">{reviewIssues.map((issue) => <li key={issue}>{issue}</li>)}</ul></div> : <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800 flex gap-2"><CheckCircle2 className="w-5 h-5" /><span className="text-sm font-bold">{isPublished ? 'Version mới hợp lệ để lưu.' : 'Đã sẵn sàng để phát hành.'}</span></div>}<div className="divide-y border rounded-2xl">{meaningfulQuestions.map((question, index) => <button type="button" key={question.id || index} onClick={() => { setSelectedIndex(index); setStep(2); }} className="w-full p-3 flex items-center justify-between text-left hover:bg-slate-50"><span className="text-sm font-bold truncate">{index + 1}. {question.content || question.type}</span><span className="text-xs text-slate-500 shrink-0 ml-2">{question.points} điểm</span></button>)}</div></div><aside className="rounded-3xl border bg-white p-6 h-fit space-y-4"><Summary label="Trạng thái" value={status === 'DRAFT' ? 'Bản nháp' : 'Đã phát hành'} /><Summary label="Số câu" value={String(meaningfulQuestions.length)} /><Summary label="Tổng điểm" value={String(totalPoints)} /><Summary label="Thời gian" value={`${settings.timeLimit} phút`} />{isPublished ? <button type="button" disabled={saveState === 'saving' || reviewIssues.length > 0} onClick={() => void savePublishedVersion()} className="w-full px-4 py-3 bg-brand-600 text-white rounded-xl font-black flex items-center justify-center gap-2 disabled:opacity-40"><Save className="w-4 h-4" /> Lưu version mới</button> : <button type="button" disabled={publishing || saveState === 'saving' || reviewIssues.length > 0} onClick={() => void publish()} className="w-full px-4 py-3 bg-emerald-600 text-white rounded-xl font-black flex items-center justify-center gap-2 disabled:opacity-40">{publishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Phát hành quiz</button>}<button type="button" onClick={() => void openTemplateDialog()} className="w-full px-4 py-3 border rounded-xl font-bold flex items-center justify-center gap-2"><BookCopy className="w-4 h-4" /> Lưu vào ngân hàng đề</button></aside></section>}

      <div className="flex justify-between"><button type="button" disabled={step === 1} onClick={() => goToStep(Math.max(1, step - 1))} className="px-4 py-2 border bg-white rounded-xl text-sm font-bold disabled:opacity-30"><ArrowLeft className="inline w-4 h-4" /> Quay lại</button>{step < 3 && <button type="button" onClick={() => goToStep(step + 1)} className="px-4 py-2 bg-slate-900 text-white rounded-xl text-sm font-bold">Tiếp tục <ArrowRight className="inline w-4 h-4" /></button>}</div>
    </div>
    <QuizTemplateSaveDialog
      open={showTemplateDialog}
      onClose={() => setShowTemplateDialog(false)}
      quizId={quizId}
      defaultTitle={settings.title}
      onSaved={() => {
        setLastSavedAt(new Date());
        setSaveState('saved');
      }}
      onError={(message) => { setSaveState('error'); setSaveMessage(message); }}
    />
  </main>;
}

function NumberInput({ label, value, onChange, min, max, disabled }: { label: string; value: number; onChange: (value: number) => void; min?: number; max?: number; disabled?: boolean }) {
  return <label className="text-sm font-bold">{label}<input type="number" value={value} min={min} max={max} disabled={disabled} onChange={(event) => onChange(Number(event.target.value))} className="mt-1 w-full px-3 py-3 border rounded-xl disabled:bg-slate-100" /></label>;
}
function DateInput({ label, value, onChange, disabled }: { label: string; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  return <label className="text-sm font-bold">{label}<input type="datetime-local" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} className="mt-1 w-full px-3 py-3 border rounded-xl disabled:bg-slate-100" /></label>;
}
function Summary({ label, value }: { label: string; value: string }) { return <div className="flex justify-between text-sm"><span className="text-slate-500">{label}</span><strong>{value}</strong></div>; }
