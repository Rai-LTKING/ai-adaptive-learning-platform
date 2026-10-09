'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronsUpDown,
  Edit3,
  Eye,
  FileText,
  FolderOpen,
  HelpCircle,
  Layers,
  Lock,
  PlayCircle,
  Plus,
  Trash2,
  Video,
} from 'lucide-react';
import type { CourseQuizAvailability } from '../../lib/course-quiz-status';
import type { CourseLessonLike, GroupedCourseContent } from '../../lib/course-structure';
import type { LessonOption } from './LessonPicker';
import { AssignmentRow, MaterialRow, QuizRow, type AssignmentItem, type MaterialItem, type QuizItem } from './CourseItemRows';
import { useMaterialIndexStatus } from '../../lib/use-material-index-status';

export interface CurriculumActions {
  onEnroll: () => void;
  onAddLesson: () => void;
  onEditLesson: (lesson: CourseLessonLike) => void;
  onDeleteLesson: (lesson: CourseLessonLike) => void;
  onAddMaterial: (lessonId: string | null) => void;
  onAddAssignment: (lessonId: string | null) => void;
  onLinkMaterial: (material: MaterialItem, lessonId: string | null) => void;
  onLinkQuiz: (quiz: QuizItem, lessonId: string | null) => void;
  onLinkAssignment: (assignment: AssignmentItem, lessonId: string | null) => void;
  onDeleteMaterial: (material: MaterialItem) => void;
  onDeleteQuiz: (quiz: QuizItem) => void;
  onDeleteAssignment: (assignment: AssignmentItem) => void;
  onReleaseQuiz: (quiz: QuizItem) => void;
  onGradeQuiz: (quiz: QuizItem) => void;
  onGradeAssignment: (assignment: AssignmentItem) => void;
  onSubmitAssignment: (assignment: AssignmentItem) => void;
  onReindexMaterial?: (material: MaterialItem) => Promise<void> | void;
}

interface CourseCurriculumProps {
  courseId: string;
  lessons: CourseLessonLike[];
  grouped: GroupedCourseContent<MaterialItem, QuizItem, AssignmentItem>;
  canManage: boolean;
  isEnrolled: boolean;
  completedLessonIds: Set<string>;
  nextLessonId: string | null;
  quizAvailability: Record<string, CourseQuizAvailability>;
  actions: CurriculumActions;
}

function ItemGroup({ icon: Icon, title, count, tone, children }: { icon: typeof FileText; title: string; count: number; tone: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <p className={`text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 ${tone}`}>
        <Icon className="w-3.5 h-3.5" /> {title} ({count})
      </p>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

function AddButtons({ courseId, lessonId, actions }: { courseId: string; lessonId: string | null; actions: CurriculumActions }) {
  const quizHref = `/courses/${courseId}/quizzes/new${lessonId ? `?lessonId=${lessonId}` : ''}`;
  const base = 'px-3 py-1.5 rounded-xl border border-dashed text-[11px] font-bold inline-flex items-center gap-1 transition-colors';
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => actions.onAddMaterial(lessonId)} className={`${base} border-slate-300 text-slate-600 hover:border-brand-400 hover:text-brand-700 hover:bg-brand-50`}>
        <Plus className="w-3.5 h-3.5" /> Tài liệu
      </button>
      <Link href={quizHref} className={`${base} border-slate-300 text-slate-600 hover:border-amber-400 hover:text-amber-700 hover:bg-amber-50`}>
        <Plus className="w-3.5 h-3.5" /> Bài kiểm tra
      </Link>
      <button type="button" onClick={() => actions.onAddAssignment(lessonId)} className={`${base} border-slate-300 text-slate-600 hover:border-blue-400 hover:text-blue-700 hover:bg-blue-50`}>
        <Plus className="w-3.5 h-3.5" /> Bài tập
      </button>
    </div>
  );
}

export default function CourseCurriculum({
  courseId,
  lessons,
  grouped,
  canManage,
  isEnrolled,
  completedLessonIds,
  nextLessonId,
  quizAvailability,
  actions,
}: CourseCurriculumProps) {
  const lessonOptions: LessonOption[] = useMemo(() => lessons.map((lesson) => ({ id: lesson.id, title: lesson.title })), [lessons]);
  const materialIndex = useMaterialIndexStatus(courseId, canManage);
  const [openIds, setOpenIds] = useState<Set<string>>(() => {
    if (lessons.length <= 3) return new Set(lessons.map((lesson) => lesson.id));
    const focus = nextLessonId || lessons[0]?.id;
    return new Set(focus ? [focus] : []);
  });
  const allOpen = lessons.length > 0 && lessons.every((lesson) => openIds.has(lesson.id));
  const toggle = (lessonId: string) => {
    setOpenIds((current) => {
      const next = new Set(current);
      if (next.has(lessonId)) next.delete(lessonId);
      else next.add(lessonId);
      return next;
    });
  };

  const totals = {
    materials: grouped.sections.reduce((sum, section) => sum + section.materials.length, grouped.general.materials.length),
    quizzes: grouped.sections.reduce((sum, section) => sum + section.quizzes.length, grouped.general.quizzes.length),
    assignments: grouped.sections.reduce((sum, section) => sum + section.assignments.length, grouped.general.assignments.length),
  };
  const doneCount = lessons.filter((lesson) => completedLessonIds.has(lesson.id)).length;
  const lockedItems = !canManage && !isEnrolled;
  const nextLesson = lessons.find((lesson) => lesson.id === nextLessonId) || null;
  const nextPosition = nextLesson ? lessons.indexOf(nextLesson) + 1 : 0;
  const general = grouped.general;
  const hasGeneral = general.materials.length + general.quizzes.length + general.assignments.length > 0;

  const renderItems = (materials: MaterialItem[], quizzes: QuizItem[], assignments: AssignmentItem[]) => (
    <>
      {materials.length > 0 && (
        <ItemGroup icon={FolderOpen} title="Tài liệu" count={materials.length} tone="text-slate-500">
          {materials.map((material) => (
            <MaterialRow
              key={material.id}
              material={material}
              courseId={courseId}
              canManage={canManage}
              aiStatus={materialIndex.live[material.id]}
              onReindex={canManage && actions.onReindexMaterial ? () => { materialIndex.markPending(material.id); void actions.onReindexMaterial?.(material); } : undefined}
              lessons={lessonOptions}
              onLink={canManage ? (lessonId) => actions.onLinkMaterial(material, lessonId) : undefined}
              onDelete={canManage ? () => actions.onDeleteMaterial(material) : undefined}
            />
          ))}
        </ItemGroup>
      )}
      {quizzes.length > 0 && (
        <ItemGroup icon={HelpCircle} title="Bài kiểm tra" count={quizzes.length} tone="text-amber-700">
          {quizzes.map((quiz) => (
            <QuizRow
              key={quiz.id}
              quiz={quiz}
              courseId={courseId}
              canManage={canManage}
              availability={quizAvailability[quiz.id]}
              locked={lockedItems}
              lessons={lessonOptions}
              onLocked={actions.onEnroll}
              onLink={canManage ? (lessonId) => actions.onLinkQuiz(quiz, lessonId) : undefined}
              onGrade={canManage ? () => actions.onGradeQuiz(quiz) : undefined}
              onDelete={canManage ? () => actions.onDeleteQuiz(quiz) : undefined}
              onRelease={canManage ? () => actions.onReleaseQuiz(quiz) : undefined}
            />
          ))}
        </ItemGroup>
      )}
      {assignments.length > 0 && (
        <ItemGroup icon={FileText} title="Bài tập" count={assignments.length} tone="text-blue-700">
          {assignments.map((assignment) => (
            <AssignmentRow
              key={assignment.id}
              assignment={assignment}
              canManage={canManage}
              locked={lockedItems}
              lessons={lessonOptions}
              onLocked={actions.onEnroll}
              onLink={canManage ? (lessonId) => actions.onLinkAssignment(assignment, lessonId) : undefined}
              onSubmit={() => actions.onSubmitAssignment(assignment)}
              onGrade={canManage ? () => actions.onGradeAssignment(assignment) : undefined}
              onDelete={canManage ? () => actions.onDeleteAssignment(assignment) : undefined}
            />
          ))}
        </ItemGroup>
      )}
    </>
  );

  return (
    <div className="space-y-4">
      {/* Tổng quan nội dung */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
            <Layers className="w-5 h-5 text-brand-600" /> Nội dung khóa học
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            {lessons.length} bài học · {totals.materials} tài liệu · {totals.quizzes} bài kiểm tra · {totals.assignments} bài tập
          </p>
          {isEnrolled && !canManage && lessons.length > 0 && (
            <div className="mt-3 max-w-xs">
              <div className="flex justify-between text-[11px] font-bold text-slate-600 mb-1">
                <span>Đã hoàn thành {doneCount}/{lessons.length} bài học</span>
                <span className="text-emerald-600">{Math.round((doneCount / lessons.length) * 100)}%</span>
              </div>
              <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${(doneCount / lessons.length) * 100}%` }} />
              </div>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isEnrolled && !canManage && nextLesson && (
            <Link href={`/courses/${courseId}/learn?lessonId=${nextLesson.id}`} className="px-4 py-2.5 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-md shadow-brand-500/20 inline-flex items-center gap-1.5">
              <PlayCircle className="w-4 h-4" /> {doneCount > 0 ? 'Học tiếp' : 'Bắt đầu học'}: Bài {nextPosition}
            </Link>
          )}
          {canManage && (
            <button type="button" onClick={actions.onAddLesson} className="px-4 py-2.5 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-md shadow-brand-500/20 inline-flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Thêm bài học
            </button>
          )}
          {lessons.length > 1 && (
            <button
              type="button"
              onClick={() => setOpenIds(allOpen ? new Set() : new Set(lessons.map((lesson) => lesson.id)))}
              className="px-3 py-2.5 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <ChevronsUpDown className="w-4 h-4" /> {allOpen ? 'Thu gọn tất cả' : 'Mở rộng tất cả'}
            </button>
          )}
        </div>
      </div>

      {lessons.length === 0 && (
        <div className="py-14 px-4 text-center rounded-3xl border-2 border-dashed border-slate-200 bg-white space-y-3">
          <BookOpen className="w-10 h-10 mx-auto text-brand-500" />
          <h4 className="text-sm font-black text-slate-800">Khóa học chưa có bài học nào</h4>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {canManage ? 'Thêm bài học đầu tiên, rồi gắn tài liệu, bài kiểm tra và bài tập vào từng bài.' : 'Giảng viên đang biên soạn nội dung cho học phần này.'}
          </p>
        </div>
      )}

      {/* Danh sách bài học */}
      {grouped.sections.map(({ lesson, position, materials, quizzes, assignments }) => {
        const open = openIds.has(lesson.id);
        const done = completedLessonIds.has(lesson.id);
        const isNext = !canManage && isEnrolled && lesson.id === nextLessonId;
        const accessible = canManage || isEnrolled || Boolean(lesson.is_preview);
        const itemCount = materials.length + quizzes.length + assignments.length;
        const learnHref = `/courses/${courseId}/learn?lessonId=${lesson.id}`;
        const learnLabel = canManage ? 'Xem bài giảng' : !isEnrolled ? 'Học thử' : done ? 'Học lại' : isNext ? 'Học tiếp' : 'Vào học';
        return (
          <section
            key={lesson.id}
            className={`bg-white rounded-3xl border shadow-sm overflow-hidden transition-colors ${isNext ? 'border-brand-300 ring-2 ring-brand-100' : 'border-slate-200/80'}`}
          >
            <div className="flex items-center gap-3 sm:gap-4 p-4 sm:p-5">
              <button type="button" onClick={() => toggle(lesson.id)} className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1 text-left" aria-expanded={open}>
                <span
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 text-sm font-black border ${
                    done ? 'bg-emerald-50 text-emerald-600 border-emerald-200' : !accessible ? 'bg-slate-50 text-slate-400 border-slate-200' : isNext ? 'bg-brand-600 text-white border-brand-600' : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  {done ? <CheckCircle2 className="w-5 h-5" /> : !accessible ? <Lock className="w-4 h-4" /> : position}
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Bài {position}</span>
                    {isNext && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-50 text-brand-700 border border-brand-200">Học tiếp</span>}
                    {done && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">Đã hoàn thành</span>}
                    {lesson.is_preview && !isEnrolled && !canManage && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">Học thử miễn phí</span>}
                  </span>
                  <span className="block text-sm sm:text-base font-bold text-slate-900 truncate">{lesson.title}</span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5 text-[11px] text-slate-500">
                    {lesson.video_url && <span className="inline-flex items-center gap-1"><Video className="w-3 h-3" /> Video</span>}
                    {materials.length > 0 && <span className="inline-flex items-center gap-1"><FolderOpen className="w-3 h-3" /> {materials.length} tài liệu</span>}
                    {quizzes.length > 0 && <span className="inline-flex items-center gap-1 text-amber-700"><HelpCircle className="w-3 h-3" /> {quizzes.length} kiểm tra</span>}
                    {assignments.length > 0 && <span className="inline-flex items-center gap-1 text-blue-700"><FileText className="w-3 h-3" /> {assignments.length} bài tập</span>}
                    {!lesson.video_url && itemCount === 0 && <span>Bài đọc</span>}
                  </span>
                </span>
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                {accessible ? (
                  <Link
                    href={learnHref}
                    className={`hidden sm:inline-flex px-3.5 py-2 rounded-xl text-xs font-bold items-center gap-1.5 ${canManage ? 'bg-slate-800 hover:bg-slate-900 text-white' : isNext ? 'bg-brand-600 hover:bg-brand-700 text-white shadow-sm' : 'bg-slate-100 hover:bg-slate-200 text-slate-800'}`}
                  >
                    {canManage ? <Eye className="w-3.5 h-3.5" /> : <PlayCircle className="w-3.5 h-3.5" />} {learnLabel}
                  </Link>
                ) : (
                  <button type="button" onClick={actions.onEnroll} className="hidden sm:inline-flex px-3.5 py-2 rounded-xl bg-slate-100 text-slate-500 text-xs font-bold items-center gap-1.5 border border-slate-200" title="Đăng ký khóa học để mở khóa bài học này">
                    <Lock className="w-3.5 h-3.5" /> Cần đăng ký
                  </button>
                )}
                {canManage && (
                  <>
                    <button type="button" onClick={() => actions.onEditLesson(lesson)} className="p-2 rounded-lg text-slate-400 hover:text-brand-600 hover:bg-brand-50" title="Sửa bài học">
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => actions.onDeleteLesson(lesson)} className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="Xóa bài học">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
                <button type="button" onClick={() => toggle(lesson.id)} className="p-2 rounded-lg text-slate-400 hover:bg-slate-100" aria-label={open ? 'Thu gọn' : 'Mở rộng'}>
                  <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>
              </div>
            </div>

            {open && (
              <div className="border-t border-slate-100 bg-slate-50/50 px-4 sm:px-5 py-4 space-y-4">
                {lesson.summary && <p className="text-xs text-slate-600 leading-relaxed">{lesson.summary}</p>}
                {accessible && (
                  <Link href={learnHref} className="sm:hidden flex items-center justify-between px-4 py-2.5 rounded-xl bg-brand-600 text-white text-xs font-bold">
                    {learnLabel} <ArrowRight className="w-4 h-4" />
                  </Link>
                )}
                {renderItems(materials, quizzes, assignments)}
                {itemCount === 0 && (
                  <p className="text-[11px] text-slate-400 italic">
                    {canManage ? 'Bài học chưa có tài liệu, bài kiểm tra hay bài tập đi kèm. Thêm ngay bên dưới hoặc gắn nội dung có sẵn từ mục "Tài nguyên chung".' : 'Bài học này không có tài liệu, bài kiểm tra hay bài tập đi kèm.'}
                  </p>
                )}
                {canManage && <AddButtons courseId={courseId} lessonId={lesson.id} actions={actions} />}
              </div>
            )}
          </section>
        );
      })}

      {/* Tài nguyên chung của khóa học */}
      {(hasGeneral || canManage) && (
        <section className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-4 sm:p-5 space-y-4">
          <div>
            <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-slate-500" /> Tài nguyên chung của khóa học
            </h4>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Tài liệu, bài kiểm tra và bài tập dùng cho cả khóa, không thuộc riêng bài học nào (VD: đề cương, thi giữa kỳ, cuối kỳ).
              {canManage && ' Dùng ô "Chung của khóa" ở mỗi dòng để gắn nội dung vào bài học.'}
            </p>
          </div>
          {renderItems(general.materials, general.quizzes, general.assignments)}
          {!hasGeneral && <p className="text-[11px] text-slate-400 italic">Chưa có nội dung chung.</p>}
          {canManage && <AddButtons courseId={courseId} lessonId={null} actions={actions} />}
        </section>
      )}
    </div>
  );
}
