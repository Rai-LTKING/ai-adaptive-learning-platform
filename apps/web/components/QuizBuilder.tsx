'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useModal } from '../lib/modal-context';
import { fromLocalInput, toLocalInput } from '../lib/datetime';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, AlertTriangle, ArrowLeft, ArrowRight, BookCopy, Check, CheckCircle2, CloudOff, ListOrdered, Loader2, Repeat, Rocket, Save, Target, Timer, Trophy, X } from 'lucide-react';
import { ApiError, fetchApi, parseQuizFileApi } from '../lib/api';
import { validateQuizBuilderStep } from '../lib/quiz-builder-validation';
import { createEmptyQuestion, createQuizOptionId, hasQuestionContent, mergePersistedQuestionIdentities, normalizeQuestionDraft, QuestionDraft, serializeAnswerCorrectionState, serializeQuestionDraft } from '../lib/quiz-types';
import { QuizTemplateSaveDialog } from './QuizTemplateDialogs';
import { type LessonOption } from './course/LessonPicker';
import QuizSettingsStep, { type QuizSettings } from './quiz-builder/QuizSettingsStep';
import QuizQuestionsStep, { type QuestionSource } from './quiz-builder/QuizQuestionsStep';
import QuizReviewStep from './quiz-builder/QuizReviewStep';
import type { QuestionTag } from './quiz-builder/AiBlueprintDialog';
import AiQuestionDialog from './quiz-builder/AiQuestionDialog';
import { Badge, btnDark, btnPrimary, btnSecondary, formatPoints, Notice } from './quiz-builder/ui';
import type { QuizTaxonomy } from './quiz-builder/taxonomy';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

interface Props { courseId: string; quizId?: string; creationMode?: boolean; initialLessonId?: string }

const initialSettings: QuizSettings = { title: '', timeLimit: 15, passPercentage: 60, quizType: 'REGULAR', startDate: '', dueDate: '', allowRetake: false, maxAttempts: 1, maxTabSwitches: 0, lessonId: null, shuffleOptions: true, shuffleQuestions: true, questionLimit: null, resultVisibility: 'SCORE_ONLY' };

const STEPS = [{ title: 'Thiết lập' }, { title: 'Câu hỏi' }, { title: 'Phát hành' }] as const;

export default function QuizBuilder({ courseId, quizId: initialQuizId, creationMode = false, initialLessonId }: Props) {
  const router = useRouter();
  const { showConfirm } = useModal();
  const [step, setStep] = useState(1);
  const [quizId, setQuizId] = useState(initialQuizId || '');
  const [status, setStatus] = useState<'DRAFT' | 'PUBLISHED' | 'CLOSED'>('DRAFT');
  const [settings, setSettings] = useState<QuizSettings>({ ...initialSettings, lessonId: initialLessonId || null });
  const [courseLessons, setCourseLessons] = useState<LessonOption[]>([]);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiMode, setAiMode] = useState<'source' | 'blueprint'>('source');
  const [questions, setQuestions] = useState<QuestionDraft[]>([createEmptyQuestion()]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [source, setSource] = useState<QuestionSource>('editor');
  const [loading, setLoading] = useState(Boolean(initialQuizId));
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveMessage, setSaveMessage] = useState('');
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importNotice, setImportNotice] = useState('');
  const [previewValue, setPreviewValue] = useState<any>({});
  const [revision, setRevision] = useState(0);
  const [correctionReason, setCorrectionReason] = useState('');
  const [showTemplateDialog, setShowTemplateDialog] = useState(false);
  const [gradesReleasedAt, setGradesReleasedAt] = useState<string | null>(null);
  const [stepIssues, setStepIssues] = useState<string[]>([]);
  const [taxonomy, setTaxonomy] = useState<QuizTaxonomy>({ topics: [], outcomes: [] });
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
  const stepDone = useMemo(() => [validateQuizBuilderStep(1, settings, questions).length === 0, validateQuizBuilderStep(2, settings, questions).length === 0, false], [questions, settings]);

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
          quizType: quiz.quiz_type || 'REGULAR', startDate: toLocalInput(quiz.start_date), dueDate: toLocalInput(quiz.due_date),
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

  const loadTaxonomy = useCallback(async () => {
    if (!quizId) return;
    try {
      const response = await fetchApi(`/quizzes/${quizId}/taxonomy`);
      setTaxonomy({ topics: response.data.topics || [], outcomes: response.data.outcomes || [] });
    } catch {
      setTaxonomy({ topics: [], outcomes: [] });
    }
  }, [quizId]);

  useEffect(() => { void loadTaxonomy(); }, [loadTaxonomy]);

  const payload = useCallback(() => ({
    title: settings.title.trim(), time_limit: settings.timeLimit, pass_percentage: settings.passPercentage,
    quiz_type: settings.quizType, start_date: fromLocalInput(settings.startDate),
    due_date: fromLocalInput(settings.dueDate), allow_retake: settings.allowRetake,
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

  /** Thêm câu AI đã chọn: lưu bản đang sửa trước, lms-api thêm câu (kiểm tra lại hợp đồng câu hỏi), rồi nạp lại danh sách
   * từ server để lần tự động lưu sau không ghi đè mất các câu vừa thêm. */
  const insertAiDrafts = async (jobId: string, indices: number[]) => {
    const currentId = await saveDraftRef.current(true);
    if (!currentId) throw new Error('Chưa lưu được quiz, hãy kiểm tra tiêu đề rồi thử lại.');
    const response = await fetchApi(`/quizzes/${currentId}/ai-drafts`, { method: 'POST', body: JSON.stringify({ job_id: jobId, indices }) });
    const reloaded = await fetchApi(`/quizzes/${currentId}`);
    const persisted = (reloaded.data.quiz.questions || []).map(normalizeQuestionDraft);
    savedAnswerStates.current = new Map(persisted.flatMap((question: QuestionDraft) => question.id ? [[question.id, serializeAnswerCorrectionState(question)] as const] : []));
    lastSavedRevision.current = revisionRef.current;
    setQuestions(persisted);
    setSource('editor');
    setSelectedIndex(Math.max(0, persisted.length - response.data.created));
    setLastSavedAt(new Date()); setSaveState('saved');
    return { created: response.data.created as number, rejected: (response.data.rejected || []) as Array<{ index: number; reason: string }> };
  };

  /** Trước khi AI đọc quiz (lập ma trận): lưu nếu còn thay đổi chưa lưu, để AI thấy đúng đề đang soạn. */
  const flushUnsaved = async () => {
    if (revisionRef.current === lastSavedRevision.current && quizId) return;
    if (!(await saveDraftRef.current(true))) throw new Error('Chưa lưu được quiz, hãy kiểm tra tiêu đề rồi thử lại.');
  };

  /** Gắn nhãn AI đề xuất (chủ đề / CLO / Bloom / độ khó) vào câu hỏi rồi lưu. Khớp theo id, nếu id đã đổi (quiz vừa lưu
   * phiên bản mới) thì theo thứ tự câu. */
  const applyQuestionTags = async (tags: QuestionTag[]) => {
    const byId = new Map(tags.map((tag) => [tag.id, tag]));
    const byNumber = new Map(tags.map((tag) => [tag.number, tag]));
    setQuestions((current) => {
      let number = 0;
      return current.map((question) => {
        if (!hasQuestionContent(question)) return question;
        number += 1;
        const tag = (question.id && byId.get(question.id)) || byNumber.get(number);
        return tag ? { ...question, topic_id: tag.topic_id, learning_outcome_id: tag.learning_outcome_id, bloom_level: tag.bloom_level, difficulty: tag.difficulty } : question;
      });
    });
    markDirty();
    // Chờ React vẽ lại để saveDraftRef trỏ tới bản có nhãn mới rồi mới lưu.
    await new Promise((resolve) => window.setTimeout(resolve, 50));
    await saveDraftRef.current(true);
  };

  useEffect(() => {
    if (!revision || revision === lastSavedRevision.current || !hydrated.current) return;
    const timer = window.setTimeout(() => {
      if (revision !== lastSavedRevision.current) void saveDraftRef.current(false);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [revision]);

  const markDirty = () => { revisionRef.current += 1; setRevision(revisionRef.current); setStepIssues([]); };
  const updateSettings = <K extends keyof QuizSettings>(key: K, value: QuizSettings[K]) => { setSettings((current) => ({ ...current, [key]: value })); markDirty(); };
  const updateQuestion = (index: number, question: QuestionDraft) => { setQuestions((current) => current.map((item, itemIndex) => itemIndex === index ? question : item)); markDirty(); };
  const addQuestions = (items: QuestionDraft[]) => { setQuestions((current) => [...current.filter(hasQuestionContent), ...items]); setSource('editor'); setSelectedIndex(Math.max(0, meaningfulQuestions.length)); markDirty(); };
  const addEmptyQuestion = () => { setQuestions((items) => [...items, createEmptyQuestion()]); setSelectedIndex(questions.length); setSource('editor'); markDirty(); };
  const removeQuestion = async (index: number) => {
    const question = questions[index];
    if (
      question &&
      hasQuestionContent(question) &&
      !(await showConfirm({ title: 'Xóa câu hỏi?', message: isPublished ? 'Câu hỏi bị loại khỏi phiên bản mới; lượt làm cũ vẫn giữ.' : '', type: 'danger', confirmText: 'Xóa' }))
    )
      return;
    setQuestions((current) => current.filter((_, itemIndex) => itemIndex !== index));
    setSelectedIndex((current) => Math.max(0, Math.min(current, questions.length - 2)));
    markDirty();
  };
  const duplicateQuestion = (index: number) => {
    const original = questions[index];
    if (!original) return;
    const copy: QuestionDraft = { ...JSON.parse(JSON.stringify(original)), id: undefined, bank_revision_id: undefined, client_key: createQuizOptionId() };
    setQuestions((current) => [...current.slice(0, index + 1), copy, ...current.slice(index + 1)]);
    setSelectedIndex(index + 1);
    markDirty();
  };
  const moveQuestion = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= questions.length) return;
    setQuestions((current) => { const next = [...current]; [next[index], next[target]] = [next[target], next[index]]; return next; });
    setSelectedIndex(target);
    markDirty();
  };
  const editQuestion = (clientKey: string) => {
    const index = questions.findIndex((question) => question.client_key === clientKey);
    if (index < 0) return;
    setSelectedIndex(index); setSource('editor'); setStepIssues([]); setStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goToStep = (target: number) => {
    if (target <= step) { setStepIssues([]); setStep(target); return; }
    const issues = [
      ...(target > 1 ? validateQuizBuilderStep(1, settings, questions) : []),
      ...(target > 2 ? validateQuizBuilderStep(2, settings, questions) : []),
    ];
    if (issues.length) { setStepIssues(Array.from(new Set(issues))); return; }
    setStepIssues([]); setStep(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const importFile = async (file?: File) => {
    if (!file) return;
    setImporting(true); setImportNotice('');
    try {
      const response = await parseQuizFileApi(file);
      const parsed = response.data?.questions || response.data?.items || [];
      addQuestions(parsed.map(normalizeQuestionDraft));
      setImportNotice(`Đã nhập ${parsed.length} câu hỏi từ “${file.name}”. Hãy kiểm tra lại đáp án được nhận diện.`);
    } catch (error: any) { setSaveState('error'); setSaveMessage(error.message || 'Không thể nhập tệp câu hỏi.'); }
    finally { setImporting(false); if (fileRef.current) fileRef.current.value = ''; }
  };

  const publish = async () => {
    if (reviewIssues.length) { setStepIssues(reviewIssues); return; }
    setPublishing(true); setSaveMessage('');
    try {
      const currentId = await saveDraft(true);
      if (!currentId) return;
      try {
        await fetchApi(`/quizzes/${currentId}/publish`, { method: 'POST', body: JSON.stringify({}) });
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== 'BLUEPRINT_MISMATCH') throw error;
        if (!(await showConfirm({ title: 'Phát hành khi đề chưa khớp ma trận?', message: 'Số câu hoặc điểm một số dòng khác ma trận đã khai báo.', confirmText: 'Vẫn phát hành' }))) return;
        await fetchApi(`/quizzes/${currentId}/publish`, { method: 'POST', body: JSON.stringify({ acknowledge_blueprint_mismatch: true }) });
      }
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

  const releaseGrades = async () => {
    try {
      const response = await fetchApi(`/quizzes/${quizId}/results/release`, { method: 'POST' });
      setGradesReleasedAt(response.data.gradesReleasedAt);
    } catch (error: any) { setSaveState('error'); setSaveMessage(error.message || 'Không thể công bố điểm.'); }
  };

  /** Lấy câu hỏi từ một đề trong ngân hàng: thêm vào sau câu đang có (hoặc thay các câu đang có), giữ nguyên tiêu đề và
   * thiết lập của quiz, rồi nạp lại danh sách câu ngay tại bước Câu hỏi. */
  const useTemplate = async (templateId: string, replace: boolean) => {
    if (isPublished) throw new Error('Quiz đã phát hành không lấy thêm câu từ ngân hàng được. Hãy tạo một quiz mới.');
    if (replace && meaningfulQuestions.length > 0 && !(await showConfirm({
      title: 'Thay các câu đang có?',
      message: `${meaningfulQuestions.length} câu hiện tại sẽ bị xóa và thay bằng câu của đề đã chọn. Thiết lập quiz vẫn giữ nguyên.`,
      confirmText: 'Thay câu',
    }))) return;
    const currentId = await saveDraft(true);
    if (!currentId) throw new Error('Hãy lưu thiết lập quiz (nhập tiêu đề) trước khi chọn đề.');
    await fetchApi(`/quiz-templates/${templateId}/copy`, {
      method: 'POST',
      body: JSON.stringify({ course_id: courseId, target_quiz_id: currentId, questions_only: true, replace_questions: replace }),
    });
    const reloaded = await fetchApi(`/quizzes/${currentId}`);
    const persisted = (reloaded.data.quiz.questions || []).map(normalizeQuestionDraft);
    savedAnswerStates.current = new Map(persisted.flatMap((question: QuestionDraft) => question.id ? [[question.id, serializeAnswerCorrectionState(question)] as const] : []));
    lastSavedRevision.current = revisionRef.current;
    const added = persisted.length - (replace ? 0 : meaningfulQuestions.length);
    setQuestions(persisted);
    setSource('editor');
    setSelectedIndex(Math.max(0, persisted.length - added));
    setLastSavedAt(new Date()); setSaveState('saved');
    setImportNotice(`Đã ${replace ? 'thay bằng' : 'thêm'} ${added} câu từ ngân hàng đề. Thiết lập quiz giữ nguyên.`);
    void loadTaxonomy();
  };

  if (loading) return <div className="flex-1 grid place-items-center py-32" role="status" aria-label="Đang tải"><Loader2 className="w-8 h-8 animate-spin text-brand-600" /></div>;

  const heading = creationMode || !initialQuizId ? 'Tạo quiz mới' : 'Chỉnh sửa quiz';
  const attemptsLabel = !settings.allowRetake ? '1 lượt' : settings.maxAttempts > 0 ? `${settings.maxAttempts} lượt` : 'Không giới hạn lượt';
  const summary = [
    { icon: Timer, text: `${settings.timeLimit || 0} phút` },
    { icon: ListOrdered, text: `${meaningfulQuestions.length} câu` },
    { icon: Trophy, text: `${formatPoints(totalPoints)} điểm` },
    { icon: Target, text: `Đạt ${settings.passPercentage}%` },
    { icon: Repeat, text: attemptsLabel },
  ];

  return <div className="flex-1 text-slate-900">
    {/* Thanh điều khiển duy nhất: tiêu đề + lưu (hàng 1), các bước + tóm tắt + hành động chính (hàng 2) */}
    <div className="md:sticky md:top-16 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link href={`/courses/${courseId}?tab=quizzes`} aria-label="Quay lại khóa học" title="Quay lại khóa học" className="group w-10 h-10 shrink-0 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 grid place-items-center text-slate-600"><ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" /></Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">{settings.title.trim() || heading}</h1>
              <Badge tone={isPublished ? 'emerald' : status === 'CLOSED' ? 'slate' : 'amber'}>{isPublished ? 'Đã phát hành' : status === 'CLOSED' ? 'Đã đóng' : 'Bản nháp'}</Badge>
            </div>
            {isPublished ? <p className="text-xs text-slate-500 truncate">Sửa nội dung sẽ tạo phiên bản mới</p> : null}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <SaveIndicator state={saveState} hasQuiz={Boolean(quizId)} lastSavedAt={lastSavedAt} />
          <button type="button" disabled={saveState === 'saving'} onClick={() => void openTemplateDialog()} className={`${btnSecondary} hidden lg:inline-flex`}><BookCopy className="w-4 h-4" /> Lưu vào ngân hàng</button>
          <button type="button" disabled={saveState === 'saving'} onClick={() => void saveDraft(true)} className={btnDark}><Save className="w-4 h-4" /> Lưu</button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-3 flex flex-wrap items-center gap-3">
        <nav aria-label="Các bước tạo quiz">
          <ol className="flex items-center gap-1 rounded-2xl border border-slate-200 bg-slate-50 p-1">
            {STEPS.map((item, index) => {
              const number = index + 1;
              const active = step === number;
              const done = !active && stepDone[index] && number < 3;
              return (
                <li key={item.title}>
                  <button
                    type="button"
                    onClick={() => goToStep(number)}
                    aria-current={active ? 'step' : undefined}
                    className={`flex items-center gap-2 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold transition-ui ${active ? 'bg-white text-brand-700 shadow-sm ring-1 ring-brand-200' : 'text-slate-600 hover:bg-white/70'}`}
                  >
                    <span className={`grid h-5 w-5 place-items-center rounded-full text-xs ${active ? 'bg-brand-600 text-white' : done ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-600'}`}>{done ? <Check className="h-3 w-3" /> : number}</span>
                    {item.title}
                    {number === 2 && meaningfulQuestions.length > 0 ? <span className="rounded-full bg-slate-200/70 px-1.5 text-xs text-slate-600 tabular-nums">{meaningfulQuestions.length}</span> : null}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <ul className="hidden md:flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500" aria-label="Tóm tắt quiz">
          {summary.map(({ icon: Icon, text }) => (
            <li key={text} className="inline-flex items-center gap-1 whitespace-nowrap"><Icon className="h-3.5 w-3.5 text-slate-400" />{text}</li>
          ))}
        </ul>

        <div className="ml-auto flex items-center gap-2">
          {step > 1 && <button type="button" onClick={() => goToStep(step - 1)} className={`${btnSecondary} py-2`}><ArrowLeft className="w-4 h-4" /> <span className="hidden sm:inline">{STEPS[step - 2].title}</span></button>}
          {step < 3 ? (
            <button type="button" onClick={() => goToStep(step + 1)} className={`${btnPrimary} py-2`}>Tiếp: {STEPS[step].title} <ArrowRight className="w-4 h-4" /></button>
          ) : isPublished ? (
            <button type="button" disabled={saveState === 'saving'} onClick={() => void savePublishedVersion()} className={`${btnPrimary} py-2`}><Save className="w-4 h-4" /> Lưu phiên bản mới</button>
          ) : (
            <button type="button" disabled={publishing || reviewIssues.length > 0} onClick={() => void publish()} title={reviewIssues.length ? 'Còn mục cần sửa trước khi phát hành' : undefined} className={`${btnPrimary} py-2 bg-gradient-to-r from-brand-600 to-violet-600 shadow-glow-brand`}>
              {publishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Rocket className="w-4 h-4" />} Phát hành
            </button>
          )}
        </div>
      </div>
    </div>

    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {stepIssues.length > 0 && <Notice tone="amber" icon={AlertTriangle} role="alert" title="Cần sửa trước khi tiếp tục"><ul className="list-disc pl-4 space-y-0.5">{stepIssues.map((issue) => <li key={issue}>{issue}</li>)}</ul></Notice>}
      {saveState === 'error' && saveMessage && <Notice tone="rose" icon={AlertCircle} role="alert">{saveMessage}</Notice>}
      {importNotice && <div className="relative"><Notice tone="emerald" icon={CheckCircle2} role="status">{importNotice}</Notice><button type="button" onClick={() => setImportNotice('')} aria-label="Đóng thông báo" className="absolute right-3 top-3 text-emerald-700/70 hover:text-emerald-900"><X className="w-4 h-4" /></button></div>}
      {isPublished && hasAnswerCorrection && (
        <div className="rounded-3xl border border-amber-300 bg-amber-50 p-5 space-y-2">
          <label className="block text-sm font-bold text-amber-950" htmlFor="answer-correction-reason">Lý do đính chính đáp án</label>
          <textarea id="answer-correction-reason" rows={2} value={correctionReason} onChange={(event) => { setCorrectionReason(event.target.value); markDirty(); }} placeholder="Ít nhất 10 ký tự" className="w-full rounded-xl border border-amber-300 bg-white px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30" />
          <p className="text-xs text-amber-800">Lưu sẽ chấm lại các lượt đã nộp.</p>
        </div>
      )}

      {step === 1 && <QuizSettingsStep settings={settings} updateSettings={updateSettings} isLocked={isLocked} courseLessons={courseLessons} isPublished={isPublished} quizId={quizId} gradesReleasedAt={gradesReleasedAt} onReleaseGrades={() => void releaseGrades()} questionCount={meaningfulQuestions.length} totalPoints={totalPoints} onContinue={() => goToStep(2)} />}

      {step === 2 && <QuizQuestionsStep
        questions={questions}
        selectedIndex={selectedIndex}
        onSelect={setSelectedIndex}
        source={source}
        onSourceChange={setSource}
        onAdd={addEmptyQuestion}
        onUpdate={updateQuestion}
        onRemove={removeQuestion}
        onDuplicate={duplicateQuestion}
        onMove={moveQuestion}
        onImportClick={() => fileRef.current?.click()}
        importing={importing}
        onUseTemplate={useTemplate}
        previewValue={previewValue}
        onPreviewChange={setPreviewValue}
        taxonomy={taxonomy}
        isLocked={isLocked}
        isPublished={isPublished}
        questionCount={meaningfulQuestions.length}
        totalPoints={totalPoints}
        onAiClick={() => { setAiMode('source'); setAiOpen(true); }}
      />}

      {step === 3 && <QuizReviewStep
        settings={settings}
        isPublished={isPublished}
        reviewIssues={reviewIssues}
        questions={meaningfulQuestions}
        totalPoints={totalPoints}
        onEditQuestion={editQuestion}
        onPublish={() => void publish()}
        onSaveVersion={() => void savePublishedVersion()}
        onSaveToBank={() => void openTemplateDialog()}
        publishing={publishing}
        saving={saveState === 'saving'}
        quizId={quizId}
        taxonomy={taxonomy}
        onTaxonomyChanged={loadTaxonomy}
        onBeforeAiBlueprint={flushUnsaved}
        onApplyQuestionTags={applyQuestionTags}
        onGenerateFromBlueprint={() => { setAiMode('blueprint'); setAiOpen(true); }}
      />}

    </div>

    <input ref={fileRef} type="file" accept=".docx,.txt,.csv,.json" className="hidden" onChange={(event) => void importFile(event.target.files?.[0])} />
    <AiQuestionDialog
      open={aiOpen}
      onClose={() => setAiOpen(false)}
      courseId={courseId}
      quizId={quizId}
      lessons={courseLessons}
      topics={taxonomy.topics.map((topic: any) => ({ id: topic.id, name: topic.name }))}
      defaultLessonId={settings.lessonId}
      onInsert={insertAiDrafts}
      initialMode={aiMode}
    />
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
  </div>;
}

function SaveIndicator({ state, hasQuiz, lastSavedAt }: { state: SaveState; hasQuiz: boolean; lastSavedAt: Date | null }) {
  const base = 'hidden md:inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold';
  if (state === 'saving') return <span className={`${base} bg-amber-50 text-amber-700`}><Loader2 className="w-3.5 h-3.5 animate-spin" /> Đang lưu...</span>;
  if (state === 'saved') return <span className={`${base} bg-emerald-50 text-emerald-700`}><Check className="w-3.5 h-3.5" /> Đã lưu {lastSavedAt?.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span>;
  if (state === 'error') return <span className={`${base} bg-rose-50 text-rose-700`}><AlertCircle className="w-3.5 h-3.5" /> Chưa lưu được</span>;
  if (!hasQuiz) return <span className={`${base} bg-slate-100 text-slate-500`}><CloudOff className="w-3.5 h-3.5" /> Chưa lưu</span>;
  return <span className={`${base} bg-slate-100 text-slate-500`}><Check className="w-3.5 h-3.5" /> Tự động lưu</span>;
}
