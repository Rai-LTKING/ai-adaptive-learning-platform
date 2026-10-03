'use client';

import React from 'react';
import { BookOpenCheck, CalendarClock, ClipboardCheck, Eye, EyeOff, FileText, GraduationCap, ListChecks, Lock, Megaphone, NotebookPen, Repeat, ShieldAlert, Timer, Trophy } from 'lucide-react';
import LessonPicker, { type LessonOption } from '../course/LessonPicker';
import { Badge, btnPrimary, Card, CardHeader, ChoiceCard, Field, fieldClass, formatPoints, Notice, StatTile, Toggle } from './ui';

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

export const QUIZ_TYPE_CHOICES: ReadonlyArray<{ value: QuizType; title: string; description: string; icon: typeof NotebookPen }> = [
  { value: 'PRACTICE', title: 'Luyện tập', description: 'Ôn luyện, không tính vào sổ điểm (0%).', icon: NotebookPen },
  { value: 'REGULAR', title: 'Thường xuyên', description: 'Thuộc nhóm điểm thường xuyên (20%).', icon: ClipboardCheck },
  { value: 'MIDTERM', title: 'Giữa kỳ', description: 'Trọng số 30%, mỗi khóa tối đa 1 bài.', icon: BookOpenCheck },
  { value: 'FINAL', title: 'Cuối kỳ', description: 'Trọng số 50%, mỗi khóa tối đa 1 bài.', icon: GraduationCap },
];

const RESULT_CHOICES: ReadonlyArray<{ value: ResultVisibility; title: string; description: string; icon: typeof Eye }> = [
  { value: 'FULL_REVIEW', title: 'Điểm và toàn bộ bài làm', description: 'Sinh viên xem điểm và xem lại bài làm ngay sau khi nộp.', icon: Eye },
  { value: 'SCORE_ONLY', title: 'Chỉ điểm', description: 'Chỉ hiện điểm số, không hiện chi tiết bài làm.', icon: Trophy },
  { value: 'AFTER_DUE_DATE', title: 'Điểm sau khi hết hạn', description: 'Điểm hiện sau thời điểm đóng quiz. Cần đặt “Đóng lúc”.', icon: CalendarClock },
  { value: 'HIDDEN', title: 'Ẩn đến khi công bố', description: 'Giảng viên chủ động công bố điểm sau khi chấm xong.', icon: EyeOff },
];

export const quizTypeLabel = (type: QuizType) => QUIZ_TYPE_CHOICES.find((choice) => choice.value === type)?.title || type;

const formatDateTime = (value: string) => value ? new Date(value).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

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
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
      <div className="space-y-6 min-w-0">
        <Card className="p-6 space-y-5">
          <CardHeader icon={FileText} title="Thông tin chung" description="Tiêu đề, loại bài kiểm tra và vị trí của quiz trong khóa học." />
          <Field label={<>Tiêu đề quiz <span className="text-rose-500">*</span></>} hint="Bản nháp được tự động lưu khi tiêu đề có từ 3 ký tự.">
            <input autoFocus disabled={isLocked} value={settings.title} onChange={(event) => updateSettings('title', event.target.value)} placeholder="Ví dụ: Kiểm tra chương 1 – Cấu trúc dữ liệu" className={`${fieldClass} text-base font-bold py-3`} />
          </Field>
          <div>
            <span className="block text-xs font-bold text-slate-700 mb-1.5">Loại bài kiểm tra</span>
            <div role="radiogroup" aria-label="Loại bài kiểm tra" className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
              {QUIZ_TYPE_CHOICES.map((choice) => <ChoiceCard key={choice.value} selected={settings.quizType === choice.value} disabled={isLocked} onSelect={() => updateSettings('quizType', choice.value)} title={choice.title} description={choice.description} icon={choice.icon} />)}
            </div>
          </div>
          {courseLessons.length > 0 && <div className="text-xs"><LessonPicker lessons={courseLessons} value={settings.lessonId} disabled={isLocked} onChange={(value) => updateSettings('lessonId', value)} label="Thuộc bài học" hint="Quiz gắn với bài học sẽ hiện ngay trong bài; đạt quiz cũng giúp hoàn thành bài học đó." /></div>}
        </Card>

        <Card className="p-6 space-y-5">
          <CardHeader icon={Timer} tone="sky" title="Thời gian & lịch mở" description="Thời lượng mỗi lượt làm, điểm đạt và khoảng thời gian sinh viên được làm bài." />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Thời gian làm bài">
              <SuffixInput suffix="phút" value={settings.timeLimit} min={1} disabled={isLocked} onChange={(value) => updateSettings('timeLimit', value)} />
            </Field>
            <Field label="Điểm đạt">
              <SuffixInput suffix="%" value={settings.passPercentage} min={0} max={100} disabled={isLocked} onChange={(value) => updateSettings('passPercentage', value)} />
            </Field>
            <Field label="Mở từ" hint="Để trống để mở ngay khi phát hành.">
              <input type="datetime-local" value={settings.startDate} disabled={isLocked} onChange={(event) => updateSettings('startDate', event.target.value)} className={fieldClass} />
            </Field>
            <Field label="Đóng lúc" hint="Để trống nếu không giới hạn hạn nộp.">
              <input type="datetime-local" value={settings.dueDate} disabled={isLocked} onChange={(event) => updateSettings('dueDate', event.target.value)} className={fieldClass} />
            </Field>
          </div>
        </Card>

        <Card className="p-6 space-y-5">
          <CardHeader icon={Repeat} tone="violet" title="Lượt làm & cách ra đề" description="Số lần làm lại, đảo câu hỏi/đáp án và số câu rút ra cho mỗi lượt." />
          <div className="grid gap-3 md:grid-cols-2">
            <Toggle checked={settings.allowRetake} disabled={isLocked} onChange={(checked) => updateSettings('allowRetake', checked)} label="Cho phép làm lại" description="Tắt để mỗi sinh viên chỉ được làm 1 lượt." />
            <Field label="Số lượt tối đa" hint={settings.allowRetake ? '0 = không giới hạn số lượt.' : 'Đã khóa còn 1 lượt vì không cho làm lại.'}>
              <SuffixInput suffix="lượt" value={settings.allowRetake ? settings.maxAttempts : 1} min={0} disabled={isLocked || !settings.allowRetake} onChange={(value) => updateSettings('maxAttempts', value)} />
            </Field>
            <Toggle checked={settings.shuffleQuestions} onChange={(checked) => updateSettings('shuffleQuestions', checked)} label="Đảo thứ tự câu hỏi" description="Mỗi lượt làm có thứ tự câu hỏi khác nhau." />
            <Toggle checked={settings.shuffleOptions} disabled={isLocked} onChange={(checked) => updateSettings('shuffleOptions', checked)} label="Đảo thứ tự đáp án" description="Áp dụng cho câu hỏi có danh sách lựa chọn." />
          </div>
          <Field label="Số câu ra đề cho mỗi lượt" hint={`Để trống = dùng tất cả ${questionCount} câu. Nếu nhập số nhỏ hơn, hệ thống rút ngẫu nhiên đủ số câu.`}>
            <input type="number" min={1} value={settings.questionLimit ?? ''} onChange={(event) => updateSettings('questionLimit', event.target.value === '' ? null : Number(event.target.value))} placeholder="Tất cả câu hỏi" className={`${fieldClass} sm:max-w-xs`} />
          </Field>
        </Card>

        <Card className="p-6 space-y-5">
          <CardHeader icon={ShieldAlert} tone="rose" title="Giám sát khi làm bài" description="Hệ thống ghi nhận mỗi lần sinh viên rời khỏi trang làm bài." />
          <Field label="Tự nộp bài khi rời trang quá" hint="0 = chỉ cảnh báo, không tự nộp. Tối đa 50 lần.">
            <SuffixInput suffix="lần" value={settings.maxTabSwitches} min={0} max={50} disabled={isLocked} onChange={(value) => updateSettings('maxTabSwitches', Math.min(50, Math.max(0, Math.trunc(value) || 0)))} className="sm:max-w-xs" />
          </Field>
        </Card>

        <Card className="p-6 space-y-5">
          <CardHeader icon={Eye} tone="emerald" title="Kết quả cho sinh viên" description="Sau khi nộp bài, sinh viên được xem những gì." />
          <div role="radiogroup" aria-label="Sau khi nộp bài, sinh viên được xem gì?" className="grid gap-2.5 sm:grid-cols-2">
            {RESULT_CHOICES.map((choice) => <ChoiceCard key={choice.value} selected={settings.resultVisibility === choice.value} onSelect={() => updateSettings('resultVisibility', choice.value)} title={choice.title} description={choice.description} icon={choice.icon} />)}
          </div>
          {settings.resultVisibility === 'AFTER_DUE_DATE' && !settings.dueDate && <Notice tone="amber" icon={CalendarClock} role="alert">Cần đặt <strong>Đóng lúc</strong> ở mục “Thời gian & lịch mở” để dùng chế độ này.</Notice>}
          {isPublished && settings.resultVisibility === 'HIDDEN' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-brand-100 bg-brand-50/60 px-4 py-3">
              <div>
                <p className="text-xs font-bold text-brand-900 flex items-center gap-1.5"><Megaphone className="w-4 h-4" /> Công bố điểm</p>
                <p className="text-[11px] text-brand-800/80 mt-0.5">Khi công bố, sinh viên sẽ thấy điểm và bảng điểm, nhưng không thấy đáp án chi tiết.</p>
              </div>
              <button type="button" disabled={!quizId || Boolean(gradesReleasedAt)} onClick={onReleaseGrades} className={btnPrimary}>{gradesReleasedAt ? 'Đã công bố điểm' : 'Công bố điểm cho sinh viên'}</button>
            </div>
          )}
        </Card>
      </div>

      <aside className="lg:sticky lg:top-40 space-y-4">
        <Card className="p-5 space-y-4" as="div">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black text-slate-900 flex items-center gap-2"><ListChecks className="w-4 h-4 text-brand-600" /> Tóm tắt quiz</h3>
            {isLocked && <Badge tone="amber"><Lock className="w-3 h-3" /> Đã khóa</Badge>}
          </div>
          <p className={`text-sm font-black leading-snug ${settings.title.trim() ? 'text-slate-900' : 'text-slate-400 italic font-semibold'}`}>{settings.title.trim() || 'Chưa có tiêu đề'}</p>
          <div className="grid grid-cols-2 gap-2.5">
            <StatTile label="Loại" value={quizTypeLabel(settings.quizType)} tone="brand" />
            <StatTile label="Thời gian" value={`${settings.timeLimit || 0} phút`} />
            <StatTile label="Điểm đạt" value={`${settings.passPercentage}%`} />
            <StatTile label="Lượt làm" value={!settings.allowRetake ? '1' : settings.maxAttempts > 0 ? String(settings.maxAttempts) : '∞'} />
            <StatTile label="Câu hỏi" value={settings.questionLimit ? `${settings.questionLimit}/${questionCount}` : questionCount} />
            <StatTile label="Tổng điểm" value={formatPoints(totalPoints)} />
          </div>
          <dl className="space-y-2 text-xs border-t border-slate-100 pt-4">
            <SummaryRow label="Bài học" value={lesson ? lesson.title : 'Chung của khóa học'} />
            <SummaryRow label="Mở từ" value={formatDateTime(settings.startDate) || 'Ngay khi phát hành'} />
            <SummaryRow label="Đóng lúc" value={formatDateTime(settings.dueDate) || 'Không giới hạn'} />
            <SummaryRow label="Kết quả" value={RESULT_CHOICES.find((choice) => choice.value === settings.resultVisibility)?.title || ''} />
          </dl>
          <button type="button" onClick={onContinue} className={`${btnPrimary} w-full`}>Tiếp tục: Soạn câu hỏi</button>
        </Card>
      </aside>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between gap-3"><dt className="text-slate-500 shrink-0">{label}</dt><dd className="font-semibold text-slate-800 text-right min-w-0 truncate" title={value}>{value}</dd></div>;
}

function SuffixInput({ value, onChange, suffix, min, max, disabled, className = '' }: { value: number; onChange: (value: number) => void; suffix: string; min?: number; max?: number; disabled?: boolean; className?: string }) {
  return (
    <div className={`relative ${className}`}>
      <input type="number" value={value} min={min} max={max} disabled={disabled} onChange={(event) => onChange(Number(event.target.value))} className={`${fieldClass} pr-14`} />
      <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-xs font-bold text-slate-400">{suffix}</span>
    </div>
  );
}
