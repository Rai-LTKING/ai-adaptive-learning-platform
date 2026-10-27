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
}

const TOOLS: ToolItem[] = [
  { key: 'grade-import', label: 'Nhập điểm từ Excel', hint: 'Dán bảng điểm vào ma trận', icon: Sheet },
  { key: 'gradebook', label: 'Sổ điểm', hint: 'Xem & chấm ma trận điểm', icon: FileSpreadsheet },
  { key: 'new-quiz', label: 'Tạo đề kiểm tra', hint: 'Quiz, giữa kỳ, cuối kỳ', icon: ListChecks },
  { key: 'quiz-library', label: 'Ngân hàng đề', hint: 'Nhập · chia sẻ · dùng lại', icon: FileCode2 },
  { key: 'bulk-enroll', label: 'Ghi danh hàng loạt', hint: 'Thêm học viên từ CSV', icon: UserPlus },
  { key: 'add-lesson', label: 'Thêm bài học', hint: 'Video, tài liệu, nội dung', icon: BookPlus },
  { key: 'calendar', label: 'Lịch giảng dạy', hint: 'Buổi học & sự kiện', icon: CalendarDays },
];

const PICKER_COPY: Record<PickerTool, { title: string; description: string }> = {
  'grade-import': { title: 'Chọn khóa học · Nhập điểm', description: '' },
  gradebook: { title: 'Chọn khóa học · Sổ điểm', description: '' },
  'new-quiz': { title: 'Chọn khóa học · Đề kiểm tra', description: '' },
  'bulk-enroll': { title: 'Chọn khóa học · Ghi danh', description: '' },
  'add-lesson': { title: 'Chọn khóa học · Bài học', description: '' },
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
      showAlert('Tạo khóa học trước.', 'info');
      return;
    }
    // Chỉ một khóa học: bỏ qua bước chọn.
    if (courses.length === 1) {
      handlePickFor(key, courses[0]);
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

  const handlePick = (course: PickableCourse) => handlePickFor(picking, course);

  function handlePickFor(tool: PickerTool | null, course: PickableCourse) {
    switch (tool) {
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
  }

  return (
    <section className="mt-6" aria-labelledby="instructor-tools-heading">
      <h2 id="instructor-tools-heading" className="sr-only">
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
              className="group flex items-center gap-2.5 rounded-chip border border-slate-200 bg-white p-3 text-left transition-colors hover:border-brand-300 hover:bg-brand-50/40"
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-control bg-slate-100 text-slate-600 group-hover:bg-brand-100 group-hover:text-brand-700">
                <Icon className="h-4 w-4" aria-hidden />
              </span>
              <span className="text-xs font-semibold text-slate-800 group-hover:text-brand-700">{tool.label}</span>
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
