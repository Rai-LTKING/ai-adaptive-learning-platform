'use client';

import React from 'react';
import Link from 'next/link';
import { trackClientEvent } from '../../lib/learning-tracker';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CalendarClock,
  Download,
  Edit3,
  Eye,
  File,
  FileCheck,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FileVideo,
  HelpCircle,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  Megaphone,
  Presentation,
  Send,
  Sparkles,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { getCourseQuizDisplay, quizOverviewHref, type CourseQuizAvailability } from '../../lib/course-quiz-status';
import { formatDateTime, materialKind, type MaterialKind } from '../../lib/course-structure';
import type { LessonOption } from './LessonPicker';
import SubmissionTimelineInfo from './SubmissionTimelineInfo';

// ---------------------------------------------------------------------------

/** Ô chọn nhỏ để giảng viên gắn / chuyển nội dung sang bài học khác. */
export function LessonLinkSelect({ value, lessons, onChange }: { value: string | null | undefined; lessons: LessonOption[]; onChange: (lessonId: string | null) => void }) {
  return (
    <select
      value={value ?? ''}
      onChange={(event) => onChange(event.target.value || null)}
      title="Gắn vào bài học"
      aria-label="Gắn vào bài học"
      className="max-w-[170px] px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-600 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
    >
      <option value="">Chung của khóa</option>
      {lessons.map((lesson, index) => (
        <option key={lesson.id} value={lesson.id}>Bài {index + 1}: {lesson.title}</option>
      ))}
    </select>
  );
}

function LessonChip({ label }: { label: string }) {
  return <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold whitespace-nowrap">{label}</span>;
}

const iconButton = 'p-1.5 rounded-lg text-slate-400 transition-colors';

// ---------------------------------------------------------------------------
// Tài liệu

const MATERIAL_STYLES: Record<MaterialKind, { icon: LucideIcon; tone: string; label: string }> = {
  pdf: { icon: FileText, tone: 'bg-rose-50 text-rose-600', label: 'PDF' },
  slide: { icon: Presentation, tone: 'bg-orange-50 text-orange-600', label: 'Slide' },
  doc: { icon: FileText, tone: 'bg-blue-50 text-blue-600', label: 'Văn bản' },
  sheet: { icon: FileSpreadsheet, tone: 'bg-emerald-50 text-emerald-600', label: 'Bảng tính' },
  code: { icon: FileCode2, tone: 'bg-violet-50 text-violet-600', label: 'Mã nguồn' },
  image: { icon: ImageIcon, tone: 'bg-sky-50 text-sky-600', label: 'Hình ảnh' },
  video: { icon: FileVideo, tone: 'bg-fuchsia-50 text-fuchsia-600', label: 'Video' },
  link: { icon: Link2, tone: 'bg-slate-100 text-slate-600', label: 'Liên kết' },
  other: { icon: File, tone: 'bg-slate-100 text-slate-600', label: 'Tài liệu' },
};

export interface MaterialItem {
  id: string;
  lesson_id?: string | null;
  file_name: string;
  file_url: string;
  file_type?: string | null;
  uploaded_at?: string | null;
  parsed_status?: 'PENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED';
  chunk_count?: number;
  parse_error?: string | null;
}

/** Trạng thái tài liệu trong kho tri thức AI (chỉ giảng viên thấy). */
export function MaterialAiBadge({ status, chunkCount, error, onReindex }: {
  status?: MaterialItem['parsed_status'];
  chunkCount?: number | null;
  error?: string | null;
  onReindex?: () => void;
}) {
  if (!status) return null;
  const base = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap border';
  if (status === 'PROCESSED') {
    return <span className={`${base} bg-emerald-50 text-emerald-700 border-emerald-200`} title="AI Tutor và tìm kiếm có thể dùng tài liệu này"><Sparkles className="w-3 h-3" /> Sẵn sàng cho AI{chunkCount ? ` · ${chunkCount} đoạn` : ''}</span>;
  }
  if (status === 'FAILED') {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className={`${base} bg-rose-50 text-rose-700 border-rose-200`} title={error || undefined}><AlertTriangle className="w-3 h-3" /> AI chưa đọc được</span>
        {onReindex && <button type="button" onClick={onReindex} className="text-[10px] font-bold text-slate-500 hover:text-slate-900 underline">Xử lý lại</button>}
      </span>
    );
  }
  return (
    <span className={`${base} bg-slate-50 text-slate-600 border-slate-200`}>
      <Loader2 className={`w-3 h-3 ${status === 'PROCESSING' ? 'animate-spin' : ''}`} /> {status === 'PROCESSING' ? 'Đang xử lý cho AI' : 'Chờ xử lý cho AI'}
    </span>
  );
}

export function MaterialRow({ material, courseId, canManage, lessons = [], onLink, onDelete, aiStatus, onReindex }: {
  material: MaterialItem;
  /** Trạng thái realtime ghi đè giá trị đọc từ API (giảng viên). */
  aiStatus?: { status: NonNullable<MaterialItem['parsed_status']>; chunk_count?: number | null; error?: string | null };
  onReindex?: () => void;
  /** Có courseId thì ghi nhận MATERIAL_OPEN khi người học mở tài liệu. */
  courseId?: string;
  canManage?: boolean;
  lessons?: LessonOption[];
  onLink?: (lessonId: string | null) => void;
  onDelete?: () => void;
}) {
  const style = MATERIAL_STYLES[materialKind(material.file_type, material.file_name, material.file_url)];
  const Icon = style.icon;
  const trackOpen = () => {
    if (courseId && !canManage) trackClientEvent({ event_type: 'MATERIAL_OPEN', course_id: courseId, entity_id: material.id, metadata: { file_type: style.label } });
  };
  return (
    <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 p-3 rounded-2xl bg-white border border-slate-200 hover:border-slate-300 transition-colors">
      <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${style.tone}`}>
        <Icon className="w-4 h-4" />
      </span>
      <div className="min-w-0 flex-1">
        <a href={material.file_url} target="_blank" rel="noopener noreferrer" onClick={trackOpen} className="block text-xs font-bold text-slate-900 hover:text-brand-700 truncate" title={material.file_name}>
          {material.file_name}
        </a>
        <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>
            {style.label}
            {material.uploaded_at && ` · ${new Date(material.uploaded_at).toLocaleDateString('vi-VN')}`}
          </span>
          {canManage && (
            <MaterialAiBadge
              status={aiStatus?.status ?? material.parsed_status}
              chunkCount={aiStatus ? aiStatus.chunk_count : material.chunk_count}
              error={aiStatus ? aiStatus.error : material.parse_error}
              onReindex={onReindex}
            />
          )}
        </p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <a
          href={material.file_url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={trackOpen}
          className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1"
        >
          <Download className="w-3.5 h-3.5" /> Mở / tải
        </a>
        {canManage && onLink && <LessonLinkSelect value={material.lesson_id} lessons={lessons} onChange={onLink} />}
        {canManage && onDelete && (
          <button type="button" onClick={onDelete} className={`${iconButton} hover:text-rose-600 hover:bg-rose-50`} title="Xóa tài liệu">
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Quiz / bài kiểm tra

export interface QuizItem {
  id: string;
  lesson_id?: string | null;
  title: string;
  status?: string;
  time_limit?: number;
  pass_percentage?: number;
  question_limit?: number | null;
  due_date?: string | null;
  is_ai_generated?: boolean;
  result_visibility?: string;
  grades_released_at?: string | null;
  questions?: unknown[];
  _count?: { questions?: number };
}

function quizQuestionCount(quiz: QuizItem): number {
  const total = quiz._count?.questions ?? quiz.questions?.length ?? 0;
  return quiz.question_limit ? Math.min(quiz.question_limit, total || quiz.question_limit) : total;
}

export function QuizRow({ quiz, courseId, canManage, availability, locked, lessonLabel, lessons = [], onLink, onGrade, onDelete, onRelease, onLocked }: {
  quiz: QuizItem;
  courseId: string;
  canManage?: boolean;
  availability?: CourseQuizAvailability;
  /** Chưa ghi danh: không thể làm bài. */
  locked?: boolean;
  lessonLabel?: string;
  lessons?: LessonOption[];
  onLink?: (lessonId: string | null) => void;
  onGrade?: () => void;
  onDelete?: () => void;
  onRelease?: () => void;
  onLocked?: () => void;
}) {
  const display = getCourseQuizDisplay(availability);
  const questionCount = quizQuestionCount(quiz);
  const isDraft = Boolean(quiz.status && quiz.status !== 'PUBLISHED');
  return (
    <div className={`flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-2xl border transition-colors ${!canManage && display.kind === 'resume' ? 'bg-amber-50/50 border-amber-200' : 'bg-white border-slate-200 hover:border-slate-300'}`}>
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
          <HelpCircle className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-bold text-slate-900">{quiz.title}</span>
            {canManage && isDraft && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">Bản nháp</span>}
            {!canManage && display.badge && <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${display.kind === 'resume' ? 'bg-amber-100 text-amber-800' : display.kind === 'locked' ? 'bg-slate-200 text-slate-700' : 'bg-blue-100 text-blue-700'}`}>{display.badge}</span>}
            {quiz.is_ai_generated && <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-700 inline-flex items-center gap-0.5"><Sparkles className="w-2.5 h-2.5" /> AI</span>}
            {lessonLabel && <LessonChip label={lessonLabel} />}
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {quiz.time_limit || 15} phút · đạt {quiz.pass_percentage ?? 60}%{questionCount ? ` · ${questionCount} câu` : ''}
            {quiz.due_date && <> · <span className="inline-flex items-center gap-0.5"><CalendarClock className="w-3 h-3" /> hạn {formatDateTime(quiz.due_date)}</span></>}
          </p>
          {!canManage && display.explanation && <p className="text-[11px] text-slate-500 mt-0.5">{display.explanation}</p>}
        </div>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap sm:justify-end shrink-0">
        {canManage ? (
          <>
            {onRelease && quiz.status === 'PUBLISHED' && quiz.result_visibility === 'HIDDEN' && !quiz.grades_released_at && (
              <button type="button" onClick={onRelease} className="px-2.5 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 text-[11px] font-bold text-indigo-700 inline-flex items-center gap-1">
                <Megaphone className="w-3.5 h-3.5" /> Công bố điểm
              </button>
            )}
            {onGrade && (
              <button type="button" onClick={onGrade} className={`${iconButton} hover:text-indigo-600 hover:bg-indigo-50`} title="Xem và chấm bài làm">
                <FileCheck className="w-4 h-4" />
              </button>
            )}
            <Link href={`/courses/${courseId}/quizzes/${quiz.id}/edit`} className={`${iconButton} hover:text-amber-600 hover:bg-amber-50`} title="Chỉnh sửa bài kiểm tra">
              <Edit3 className="w-4 h-4" />
            </Link>
            {onDelete && (
              <button type="button" onClick={onDelete} className={`${iconButton} hover:text-rose-600 hover:bg-rose-50`} title="Xóa bài kiểm tra">
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            {onLink && <LessonLinkSelect value={quiz.lesson_id} lessons={lessons} onChange={onLink} />}
            <Link href={quizOverviewHref(courseId, quiz.id)} className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold inline-flex items-center gap-1">
              <Eye className="w-3.5 h-3.5" /> Xem trước
            </Link>
          </>
        ) : locked ? (
          <button type="button" onClick={onLocked} className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold inline-flex items-center gap-1 border border-slate-200">
            <Lock className="w-3.5 h-3.5" /> Đăng ký để làm
          </button>
        ) : (
          <Link
            href={quizOverviewHref(courseId, quiz.id)}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 ${display.canStart ? 'bg-amber-500 hover:bg-amber-600 text-white shadow-sm' : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
          >
            {display.canStart ? display.action : 'Xem thông tin'} <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Bài tập

export interface AssignmentItem {
  id: string;
  lesson_id?: string | null;
  title: string;
  description?: string | null;
  due_date: string;
  max_score?: number;
  weight?: number;
  attachments?: Array<{ url: string; name?: string }> | null;
  my_submission?: {
    content?: string | null;
    file_url?: string | null;
    status?: string;
    score?: number | null;
    submitted_at?: string | null;
    first_submitted_at?: string | null;
    last_edited_at?: string | null;
    edit_count?: number | null;
    graded_at?: string | null;
  } | null;
  submissions_count?: number;
  pending_count?: number;
  total_enrolled?: number;
}

function studentAssignmentStatus(assignment: AssignmentItem): { label: string; tone: string } {
  const sub = assignment.my_submission;
  const submitted = Boolean(sub && (sub.content || sub.file_url));
  if (sub && sub.score !== null && sub.score !== undefined) {
    return { label: `Đã chấm ${sub.score}/${assignment.max_score ?? 10}`, tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  if (submitted) {
    return sub?.status === 'LATE'
      ? { label: 'Đã nộp (muộn)', tone: 'bg-orange-50 text-orange-700 border-orange-200' }
      : { label: 'Đã nộp · chờ chấm', tone: 'bg-blue-50 text-blue-700 border-blue-200' };
  }
  if (new Date(assignment.due_date).getTime() < Date.now()) return { label: 'Quá hạn · chưa nộp', tone: 'bg-rose-50 text-rose-700 border-rose-200' };
  return { label: 'Chưa nộp', tone: 'bg-amber-50 text-amber-700 border-amber-200' };
}

export function AssignmentRow({ assignment, canManage, locked, lessonLabel, lessons = [], onLink, onSubmit, onGrade, onDelete, onLocked }: {
  assignment: AssignmentItem;
  canManage?: boolean;
  locked?: boolean;
  lessonLabel?: string;
  lessons?: LessonOption[];
  onLink?: (lessonId: string | null) => void;
  onSubmit?: () => void;
  onGrade?: () => void;
  onDelete?: () => void;
  onLocked?: () => void;
}) {
  const sub = assignment.my_submission;
  const submitted = Boolean(sub && (sub.content || sub.file_url));
  const overdue = new Date(assignment.due_date).getTime() < Date.now();
  const status = studentAssignmentStatus(assignment);
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-2xl bg-white border border-slate-200 hover:border-slate-300 transition-colors">
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <span className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
          <FileText className="w-4 h-4" />
        </span>
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-bold text-slate-900">{assignment.title}</span>
            {!canManage && !locked && <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${status.tone}`}>{status.label}</span>}
            {lessonLabel && <LessonChip label={lessonLabel} />}
          </div>
          <p className={`text-[11px] ${overdue && !submitted && !canManage ? 'text-rose-600 font-semibold' : 'text-slate-500'}`}>
            <CalendarClock className="w-3 h-3 inline -mt-0.5" /> Hạn nộp {formatDateTime(assignment.due_date)}
            {assignment.max_score ? ` · thang ${assignment.max_score} điểm` : ''}
          </p>
          {assignment.description && <p className="text-[11px] text-slate-500 line-clamp-1">{assignment.description}</p>}
          {!canManage && submitted && <SubmissionTimelineInfo submission={sub} dueDate={assignment.due_date} />}
        </div>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap sm:justify-end shrink-0">
        {canManage ? (
          <>
            <span className="px-2 py-1 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
              {assignment.submissions_count || 0}/{assignment.total_enrolled || 0} đã nộp
            </span>
            {(assignment.pending_count || 0) > 0 && (
              <span className="px-2 py-1 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">{assignment.pending_count} chờ chấm</span>
            )}
            {onDelete && (
              <button type="button" onClick={onDelete} className={`${iconButton} hover:text-rose-600 hover:bg-rose-50`} title="Xóa bài tập">
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            {onLink && <LessonLinkSelect value={assignment.lesson_id} lessons={lessons} onChange={onLink} />}
            {onGrade && (
              <button type="button" onClick={onGrade} className="px-3 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 text-[11px] font-bold inline-flex items-center gap-1">
                <Award className="w-3.5 h-3.5" /> Bài nộp & chấm
              </button>
            )}
          </>
        ) : locked ? (
          <button type="button" onClick={onLocked} className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold inline-flex items-center gap-1 border border-slate-200">
            <Lock className="w-3.5 h-3.5" /> Đăng ký để nộp
          </button>
        ) : (
          onSubmit && (
            <button
              type="button"
              onClick={onSubmit}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 ${submitted ? 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50' : 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm'}`}
            >
              <Send className="w-3.5 h-3.5" /> {submitted ? 'Xem / sửa bài nộp' : 'Nộp bài'}
            </button>
          )
        )}
      </div>
    </div>
  );
}
