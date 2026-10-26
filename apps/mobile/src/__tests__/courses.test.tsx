import { fireEvent, render, screen } from '@testing-library/react-native';
import { Curriculum } from '@/components/course/Curriculum';
import { lessonState, neighbours, nextLessonId } from '@/lib/course-progress';
import { materialHref } from '@/lib/links';
import * as db from '@/mocks/data';
import { assignmentState, weightedAverage } from '@/services/assignments';

const lessons = [
  { id: 'l3', order_index: 2, is_preview: false, title: 'Ba' },
  { id: 'l1', order_index: 0, is_preview: true, title: 'Một' },
  { id: 'l2', order_index: 1, is_preview: false, title: 'Hai' },
];

describe('course progress helpers', () => {
  it('finds the first unfinished lesson in order', () => {
    expect(nextLessonId(lessons, new Set(['l1']))).toBe('l2');
    expect(nextLessonId(lessons, new Set(['l1', 'l2', 'l3']))).toBe('l1');
    expect(nextLessonId([], new Set())).toBeNull();
  });

  it('locks everything but preview lessons before enrolment', () => {
    expect(lessonState(lessons[1], { enrolled: false, completed: new Set(), currentId: null })).toBe('open');
    expect(lessonState(lessons[2], { enrolled: false, completed: new Set(), currentId: null })).toBe('locked');
    expect(lessonState(lessons[2], { enrolled: true, completed: new Set(['l2']), currentId: 'l3' })).toBe('done');
    expect(lessonState(lessons[0], { enrolled: true, completed: new Set(), currentId: 'l3' })).toBe('current');
  });

  it('returns previous and next lessons', () => {
    expect(neighbours(lessons, 'l2')).toEqual({ prev: lessons[1], next: lessons[0] });
    expect(neighbours(lessons, 'l1').prev).toBeNull();
    expect(neighbours(lessons, 'l3').next).toBeNull();
  });

  it('encodes material links for the in-app viewer', () => {
    expect(materialHref({ file_url: 'https://x.vn/a b.pdf', file_name: 'Slide 1.pdf' })).toBe('/viewer?url=https%3A%2F%2Fx.vn%2Fa%20b.pdf&title=Slide%201.pdf');
  });
});

describe('assignment helpers', () => {
  const now = new Date('2026-10-26T10:00:00Z');
  it('derives the student-facing status', () => {
    expect(assignmentState({ due_date: '2026-10-27T00:00:00Z', my_submission: null }, now)).toBe('todo');
    expect(assignmentState({ due_date: '2026-10-20T00:00:00Z', my_submission: null }, now)).toBe('missed');
    expect(assignmentState({ due_date: '2026-10-27T00:00:00Z', my_submission: { status: 'SUBMITTED', score: null } as never }, now)).toBe('submitted');
    expect(assignmentState({ due_date: '2026-10-20T00:00:00Z', my_submission: { status: 'LATE', score: null } as never }, now)).toBe('late');
    expect(assignmentState({ due_date: '2026-10-20T00:00:00Z', my_submission: { status: 'GRADED', score: 9 } as never }, now)).toBe('graded');
  });

  it('computes a weighted average on a 10-point scale, ignoring ungraded columns', () => {
    expect(weightedAverage(db.grades['c-se'].columns)).toEqual({ average: 7.65, coveredWeight: 100 });
    expect(weightedAverage([{ weight: 20, max_score: 20, score: 15 }, { weight: 80, max_score: 10, score: null }])).toEqual({ average: 7.5, coveredWeight: 20 });
    expect(weightedAverage([])).toEqual({ average: null, coveredWeight: 0 });
  });
});

describe('Curriculum', () => {
  const course = db.courses[0];

  it('opens unlocked lessons and asks to enrol for locked ones', async () => {
    const onOpenLesson = jest.fn();
    const onLocked = jest.fn();
    await render(
      <Curriculum
        lessons={course.lessons}
        materials={course.materials}
        quizzes={course.quizzes}
        assignments={[]}
        enrolled={false}
        completed={new Set()}
        currentId={null}
        onOpenLesson={onOpenLesson}
        onOpenQuiz={jest.fn()}
        onOpenMaterial={jest.fn()}
        onOpenAssignment={jest.fn()}
        onLocked={onLocked}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: /Bài 1: Tổng quan kiến trúc Web\. Chưa học/ }));
    expect(onOpenLesson).toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: /Bài 2: .*Cần ghi danh/ }));
    expect(onLocked).toHaveBeenCalled();
  });
});
