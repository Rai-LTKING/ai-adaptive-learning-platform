'use client';

import React from 'react';
import { CalendarClock, Eye, EyeOff, FileText, ListChecks, Lock, Megaphone, Timer, Trophy } from 'lucide-react';
import { ASSESSMENT_META } from '@khoaluanlms/ui-semantics';
import LessonPicker, { type LessonOption } from '../course/LessonPicker';
import { Disclosure, InfoTip, Switch } from '../ui';
import { Badge, btnPrimary, Card, CardHeader, Field, fieldClass, formatPoints, StatTile } from './ui';

export type QuizType = 'PRACTICE' | 'REGULAR' | 'MIDTERM' | 'FINAL';
export type ResultVisibility = 'FULL_REVIEW' | 'SCORE_ONLY' | 'AFTER_DUE_DATE' | 'HIDDEN';

export interface QuizSettings {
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

// Loại bài kiểm tra = loại đánh giá trong sổ điểm (nhãn & trọng số chung với bài tập và mobile).
export const QUIZ_TYPE_CHOICES: ReadonlyArray<{ value: QuizType; title: string; weight: number }> = (['REGULAR', 'MIDTERM', 'FINAL', 'PRACTICE'] as const).map((value) => ({
  value,
  title: ASSESSMENT_META[value].label,
  weight: ASSESSMENT_META[value].weight,
}));

const RESULT_CHOICES: ReadonlyArray<{ value: ResultVisibility; title: string; hint: string; icon: typeof Eye }> = [
  { value: 'SCORE_ONLY', title: 'Chỉ điểm', hint: 'Không hiện chi tiết bài làm.', icon: Trophy },
  { value: 'FULL_REVIEW', title: 'Điểm và bài làm', hint: 'Xem lại bài làm ngay sau khi nộp.', icon: Eye },
  { value: 'AFTER_DUE_DATE', title: 'Sau khi đóng', hint: 'Điểm hiện sau thời điểm đóng quiz.', icon: CalendarClock },
  { value: 'HIDDEN', title: 'Ẩn đến khi công bố', hint: 'Giảng viên công bố sau khi chấm xong.', icon: EyeOff },
];

export const quizTypeLabel = (type: QuizType) => QUIZ_TYPE_CHOICES.find((choice) => choice.value === type)?.title || type;

const formatDateTime = (value: string) => (value ? new Date(value).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

interface Props {
  settings: QuizSettings;
  updateSettings: <K extends keyof QuizSettings>(key: K, value: QuizSettings[K]) => void;
  isLocked: boolean;
  courseLessons: LessonOption[];
  isPublished: boolean;
  quizId: string;
  gradesReleasedAt: string | null;
  onReleaseGrades: () => void;
  questionCount: number;
  totalPoints: number;
  onContinue: () => void;
}

export default function QuizSettingsStep({ settings, updateSettings, isLocked, courseLessons, isPublished, quizId, gradesReleasedAt, onReleaseGrades, questionCount, totalPoints, onContinue }: Props) {
  const lesson = courseLessons.find((item) => item.id === settings.lessonId);
  // Lỗi hiện ngay cạnh ô, thay cho các dòng hướng dẫn luôn hiện.
  const dueBeforeStart = settings.startDate && settings.dueDate && new Date(settings.dueDate) <= new Date(settings.startDate);
  const needsDue = settings.resultVisibility === 'AFTER_DUE_DATE' && !settings.dueDate;
  const attempts = !settings.allowRetake ? '1' : settings.maxAttempts > 0 ? String(settings.maxAttempts) : '∞';
  const resultTitle = RESULT_CHOICES.find((choice) => choice.value === settings.resultVisibility)?.title ?? '';
  const advancedSummary = (
    <span>
      Nâng cao <span className="font-normal text-slate-500">· {attempts} lượt · {settings.shuffleQuestions ? 'đảo câu' : 'giữ thứ tự'} · {resultTitle}</span>
    </span>
  );

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-6">
        <Card className="space-y-5 p-6">
          <CardHeader icon={FileText} title="Thông tin" />
          <Field label={<>Tiêu đề <span className="text-rose-500">*</span></>}>
            <input autoFocus disabled={isLocked} value={settings.title} onChange={(event) => updateSettings('title', event.target.value)} placeholder="VD: Kiểm tra chương 1" className={`${fieldClass} py-3 text-base font-bold`} />
          </Field>
          <div>
            <span className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-700">
              Loại
              <InfoTip label="Trọng số">Thường kỳ 20%, Giữa kỳ 30%, Cuối kỳ 50% điểm học phần; mỗi khóa có tối đa một bài giữa kỳ và một bài cuối kỳ. Ôn tập không tính điểm.</InfoTip>
            </span>
            <div role="radiogroup" aria-label="Loại bài kiểm tra" className="inline-flex flex-wrap gap-1 rounded-chip bg-slate-100 p-1">
              {QUIZ_TYPE_CHOICES.map((choice) => {
                const active = settings.quizType === choice.value;
                return (
                  <button
                    key={choice.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={isLocked}
                    onClick={() => updateSettings('quizType', choice.value)}
                    className={`rounded-control px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
                  >
                    {choice.title} <span className="text-slate-500">{choice.weight}%</span>
                  </button>
                );
              })}
            </div>
          </div>
          {courseLessons.length > 0 ? (
            <div className="text-xs">
              <LessonPicker lessons={courseLessons} value={settings.lessonId} disabled={isLocked} onChange={(value) => updateSettings('lessonId', value)} label="Bài học" />
            </div>
          ) : null}
        </Card>

        <Card className="space-y-5 p-6">
          <CardHeader icon={Timer} tone="sky" title="Thời gian" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Thời gian làm bài">
              <SuffixInput suffix="phút" value={settings.timeLimit} min={1} disabled={isLocked} onChange={(value) => updateSettings('timeLimit', value)} />
            </Field>
            <Field label="Điểm đạt">
              <SuffixInput suffix="%" value={settings.passPercentage} min={0} max={100} disabled={isLocked} onChange={(value) => updateSettings('passPercentage', value)} />
            </Field>
            <Field label="Mở từ">
              <input type="datetime-local" value={settings.startDate} disabled={isLocked} onChange={(event) => updateSettings('startDate', event.target.value)} className={fieldClass} aria-describedby="quiz-open-hint" />
              {!settings.startDate ? <span id="quiz-open-hint" className="mt-1 block text-xs text-slate-500">Trống = mở khi phát hành</span> : null}
            </Field>
            <Field label="Đóng lúc">
              <input type="datetime-local" value={settings.dueDate} disabled={isLocked} onChange={(event) => updateSettings('dueDate', event.target.value)} className={`${fieldClass} ${dueBeforeStart || needsDue ? 'border-rose-400' : ''}`} aria-invalid={Boolean(dueBeforeStart || needsDue)} />
              {dueBeforeStart ? <span className="mt-1 block text-xs text-rose-600">Phải sau thời điểm mở.</span> : needsDue ? <span className="mt-1 block text-xs text-rose-600">Cần cho chế độ “Sau khi đóng”.</span> : null}
            </Field>
          </div>
        </Card>

        <Disclosure summary={advancedSummary}>
          <div className="space-y-5">
            <div className="grid gap-x-6 gap-y-1 md:grid-cols-2">
              <Switch checked={settings.allowRetake} disabled={isLocked} onChange={(checked) => updateSettings('allowRetake', checked)} label="Cho làm lại" />
              <Switch checked={settings.shuffleQuestions} onChange={(checked) => updateSettings('shuffleQuestions', checked)} label="Đảo thứ tự câu" />
              <Switch checked={settings.shuffleOptions} disabled={isLocked} onChange={(checked) => updateSettings('shuffleOptions', checked)} label="Đảo thứ tự đáp án" />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Số lượt tối đa">
                <SuffixInput suffix="lượt" value={settings.allowRetake ? settings.maxAttempts : 1} min={0} disabled={isLocked || !settings.allowRetake} onChange={(value) => updateSettings('maxAttempts', value)} />
                {settings.allowRetake && settings.maxAttempts === 0 ? <span className="mt-1 block text-xs text-slate-500">0 = không giới hạn</span> : null}
              </Field>
              <Field label="Số câu mỗi lượt">
                <input type="number" min={1} value={settings.questionLimit ?? ''} onChange={(event) => updateSettings('questionLimit', event.target.value === '' ? null : Number(event.target.value))} placeholder={`Tất cả (${questionCount})`} className={fieldClass} />
              </Field>
              <Field label={<span className="inline-flex items-center gap-1">Tự nộp khi rời trang quá <InfoTip label="Giám sát">Mỗi lần rời trang đều được ghi lại. 0 = chỉ ghi lại, không tự nộp; tối đa 50.</InfoTip></span>}>
                <SuffixInput suffix="lần" value={settings.maxTabSwitches} min={0} max={50} disabled={isLocked} onChange={(value) => updateSettings('maxTabSwitches', Math.min(50, Math.max(0, Math.trunc(value) || 0)))} />
              </Field>
            </div>
            <div>
              <span className="mb-1.5 block text-xs font-bold text-slate-700">Sinh viên xem sau khi nộp</span>
              <div role="radiogroup" aria-label="Sinh viên xem sau khi nộp" className="grid gap-2 sm:grid-cols-2">
                {RESULT_CHOICES.map(({ value, title, hint, icon: Icon }) => {
                  const active = settings.resultVisibility === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      title={hint}
                      onClick={() => updateSettings('resultVisibility', value)}
                      className={`flex items-center gap-2 rounded-chip border px-3 py-2.5 text-left text-xs font-semibold transition-colors ${active ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden />
                      {title}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </Disclosure>

        {isPublished && settings.resultVisibility === 'HIDDEN' ? (
          <div className="flex flex-col justify-between gap-3 rounded-card border border-slate-200 bg-white px-4 py-3 sm:flex-row sm:items-center">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
              <Megaphone className="h-4 w-4 text-brand-600" aria-hidden />
              {gradesReleasedAt ? 'Đã công bố điểm' : 'Điểm đang ẩn với sinh viên'}
            </p>
            {!gradesReleasedAt ? (
              <button type="button" disabled={!quizId} onClick={onReleaseGrades} className={btnPrimary}>
                Công bố điểm
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-40">
        <Card className="space-y-4 p-5" as="div">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ListChecks className="h-4 w-4 text-brand-600" aria-hidden /> Tóm tắt
            </h3>
            {isLocked ? (
              <Badge tone="amber">
                <Lock className="h-3 w-3" aria-hidden /> Đã khóa
              </Badge>
            ) : null}
          </div>
          <p className={`text-sm font-bold leading-snug ${settings.title.trim() ? 'text-slate-900' : 'font-semibold italic text-slate-500'}`}>{settings.title.trim() || 'Chưa có tiêu đề'}</p>
          <div className="grid grid-cols-2 gap-2.5">
            <StatTile label="Loại" value={quizTypeLabel(settings.quizType)} tone="brand" />
            <StatTile label="Thời gian" value={`${settings.timeLimit || 0} phút`} />
            <StatTile label="Điểm đạt" value={`${settings.passPercentage}%`} />
            <StatTile label="Lượt làm" value={attempts} />
            <StatTile label="Câu hỏi" value={settings.questionLimit ? `${settings.questionLimit}/${questionCount}` : questionCount} />
            <StatTile label="Tổng điểm" value={formatPoints(totalPoints)} />
          </div>
          <dl className="space-y-2 border-t border-slate-100 pt-4 text-xs">
            <SummaryRow label="Bài học" value={lesson ? lesson.title : 'Chung của khóa'} />
            <SummaryRow label="Mở" value={formatDateTime(settings.startDate) || 'Khi phát hành'} />
            <SummaryRow label="Đóng" value={formatDateTime(settings.dueDate) || 'Không giới hạn'} />
          </dl>
          <button type="button" onClick={onContinue} className={`${btnPrimary} w-full`}>
            Soạn câu hỏi
          </button>
        </Card>
      </aside>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 truncate text-right font-semibold text-slate-800" title={value}>
        {value}
      </dd>
    </div>
  );
}

function SuffixInput({ value, onChange, suffix, min, max, disabled, className = '' }: { value: number; onChange: (value: number) => void; suffix: string; min?: number; max?: number; disabled?: boolean; className?: string }) {
  return (
    <div className={`relative ${className}`}>
      <input type="number" value={value} min={min} max={max} disabled={disabled} onChange={(event) => onChange(Number(event.target.value))} className={`${fieldClass} pr-14`} />
      <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-xs font-bold text-slate-500">{suffix}</span>
    </div>
  );
}
