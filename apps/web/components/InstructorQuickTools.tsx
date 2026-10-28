'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  BookPlus,
  CalendarDays,
  FileCode2,
  FileSpreadsheet,
  ListChecks,
  Sheet,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { fetchApi } from '../lib/api';
import { useModal } from '../lib/modal-context';
import type { GradebookAssessment, GradebookStudent } from '../lib/grade-import';
import CoursePickerDialog, { type PickableCourse } from './CoursePickerDialog';
import GradeImportModal from './GradeImportModal';

type PickerTool = 'grade-import' | 'gradebook' | 'new-quiz' | 'bulk-enroll' | 'add-lesson';

interface ToolItem {
  key: PickerTool | 'quiz-library' | 'calendar';
  label: string;
  hint: string;
  icon: LucideIcon;
  tone: string;
}

const TOOLS: ToolItem[] = [
  { key: 'grade-import', label: 'Nhập điểm từ Excel', hint: 'Dán bảng điểm vào ma trận', icon: Sheet, tone: 'bg-emerald-600' },
  { key: 'gradebook', label: 'Sổ điểm', hint: 'Xem & chấm ma trận điểm', icon: FileSpreadsheet, tone: 'bg-blue-600' },
  { key: 'new-quiz', label: 'Tạo đề kiểm tra', hint: 'Quiz, giữa kỳ, cuối kỳ', icon: ListChecks, tone: 'bg-violet-600' },
  { key: 'quiz-library', label: 'Thư viện đề XML', hint: 'Import · chia sẻ · dùng lại', icon: FileCode2, tone: 'bg-indigo-600' },
  { key: 'bulk-enroll', label: 'Ghi danh hàng loạt', hint: 'Thêm học viên từ CSV', icon: UserPlus, tone: 'bg-sky-600' },
  { key: 'add-lesson', label: 'Thêm bài học', hint: 'Video, tài liệu, nội dung', icon: BookPlus, tone: 'bg-brand-600' },
  { key: 'calendar', label: 'Lịch giảng dạy', hint: 'Buổi học & sự kiện', icon: CalendarDays, tone: 'bg-purple-600' },
];

const PICKER_COPY: Record<PickerTool, { title: string; description: string }> = {
  'grade-import': { title: 'Nhập điểm từ Excel', description: 'Chọn khóa học cần nhập điểm vào ma trận.' },
  gradebook: { title: 'Mở sổ điểm', description: 'Chọn khóa học để xem ma trận điểm.' },
  'new-quiz': { title: 'Tạo đề kiểm tra', description: 'Chọn khóa học sẽ chứa đề kiểm tra mới.' },
  'bulk-enroll': { title: 'Ghi danh hàng loạt', description: 'Chọn khóa học cần thêm học viên.' },
  'add-lesson': { title: 'Thêm bài học', description: 'Chọn khóa học cần thêm bài học.' },
};

interface InstructorQuickToolsProps {
  courses: PickableCourse[];
  onBulkEnroll: (course: PickableCourse) => void;
  onAddLesson: (course: PickableCourse) => void;
  onOpenCalendar: () => void;
}

export default function InstructorQuickTools({ courses, onBulkEnroll, onAddLesson, onOpenCalendar }: InstructorQuickToolsProps) {
  const router = useRouter();
  const { showAlert } = useModal();
  const [picking, setPicking] = useState<PickerTool | null>(null);
  const [busyCourseId, setBusyCourseId] = useState<string | null>(null);
  const [gradeImport, setGradeImport] = useState<{
    course: PickableCourse;
    assessments: GradebookAssessment[];
    students: GradebookStudent[];
  } | null>(null);

  const openTool = (key: ToolItem['key']) => {
    if (key === 'quiz-library') return router.push('/instructor/quiz-library');
    if (key === 'calendar') return onOpenCalendar();
    if (!courses.length) {
      showAlert('Bạn chưa có khóa học nào. Hãy tạo khóa học trước.', 'info');
      return;
    }
    setPicking(key);
  };

  const openGradeImport = async (course: PickableCourse) => {
    setBusyCourseId(course.id);
    try {
      const res = await fetchApi(`/courses/${course.id}/grades/gradebook`);
      setGradeImport({ course, assessments: res.data?.assessments ?? [], students: res.data?.students ?? [] });
      setPicking(null);
    } catch (err: any) {
      showAlert(err.message || 'Không thể tải sổ điểm của khóa học.', 'error');
    } finally {
      setBusyCourseId(null);
    }
  };

  const handlePick = (course: PickableCourse) => {
    switch (picking) {
      case 'grade-import':
        openGradeImport(course);
        return;
      case 'gradebook':
        router.push(`/courses/${course.id}?tab=grades`);
        break;
      case 'new-quiz':
        router.push(`/courses/${course.id}/quizzes/new`);
        break;
      case 'bulk-enroll':
        onBulkEnroll(course);
        break;
      case 'add-lesson':
        onAddLesson(course);
        break;
    }
    setPicking(null);
  };

  return (
    <section className="mt-6" aria-labelledby="instructor-tools-heading">
      <h2 id="instructor-tools-heading" className="text-xs font-bold text-slate-500 mb-3">
        Công cụ nhanh
      </h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
        {TOOLS.map((tool) => {
          const Icon = tool.icon;
          return (
            <button
              key={tool.key}
              type="button"
              onClick={() => openTool(tool.key)}
              title={tool.hint}
              className="group h-full text-left p-3.5 rounded-2xl bg-white border border-slate-200/80 shadow-card hover:border-brand-300 hover:shadow-card-hover hover:-translate-y-0.5 transition-ui flex flex-col gap-2.5"
            >
              <span className={`w-10 h-10 rounded-xl text-white flex items-center justify-center shadow-sm transition-transform group-hover:-rotate-3 ${tool.tone}`}>
                <Icon className="w-4 h-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-bold text-slate-900 group-hover:text-brand-700 line-clamp-2">{tool.label}</span>
                <span className="block text-xs text-slate-500 mt-0.5 leading-snug line-clamp-2">{tool.hint}</span>
              </span>
            </button>
          );
        })}
      </div>

      {picking && (
        <CoursePickerDialog
          title={PICKER_COPY[picking].title}
          description={PICKER_COPY[picking].description}
          courses={courses}
          busyCourseId={busyCourseId}
          onPick={handlePick}
          onClose={() => setPicking(null)}
        />
      )}

      {gradeImport && (
        <GradeImportModal
          courseId={gradeImport.course.id}
          courseTitle={gradeImport.course.title}
          assessments={gradeImport.assessments}
          students={gradeImport.students}
          onClose={() => setGradeImport(null)}
          onImported={() => undefined}
        />
      )}
    </section>
  );
}
