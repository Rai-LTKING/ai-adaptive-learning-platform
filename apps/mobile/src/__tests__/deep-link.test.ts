import { resolveDeepLink } from '@/lib/deep-link';

describe('resolveDeepLink (web link_url → mobile route)', () => {
  it('maps course pages and tabs', () => {
    expect(resolveDeepLink('/courses/c1')).toEqual({ kind: 'route', href: '/course/c1' });
    expect(resolveDeepLink('/courses/c1?tab=grades')).toEqual({ kind: 'route', href: '/course/c1?tab=grades' });
    expect(resolveDeepLink('/courses/c1?tab=assignments')).toEqual({ kind: 'route', href: '/course/c1?tab=tasks' });
    expect(resolveDeepLink('/courses/c1?tab=calendar')).toEqual({ kind: 'route', href: '/course/c1?tab=calendar' });
    expect(resolveDeepLink('/courses/c1?tab=unknown')).toEqual({ kind: 'route', href: '/course/c1' });
  });

  it('opens a specific assignment when the link carries assignmentId', () => {
    expect(resolveDeepLink('/courses/c1?tab=assignments&action=view_submissions&assignmentId=a9')).toEqual({ kind: 'route', href: '/assignment/a9' });
  });

  it('maps the learn page to a lesson, flashcards or the course content', () => {
    expect(resolveDeepLink('/courses/c1/learn?lessonId=l2')).toEqual({ kind: 'route', href: '/lesson/l2?courseId=c1' });
    expect(resolveDeepLink('/courses/c1/learn?reviewCards=1')).toEqual({ kind: 'route', href: '/flashcards?courseId=c1' });
    expect(resolveDeepLink('/courses/c1/learn')).toEqual({ kind: 'route', href: '/course/c1?tab=content' });
  });

  it('maps quizzes, workspaces and messages', () => {
    expect(resolveDeepLink('/courses/c1/quiz/q7')).toEqual({ kind: 'route', href: '/quiz/q7?courseId=c1' });
    expect(resolveDeepLink('/workspaces/w1')).toEqual({ kind: 'route', href: '/workspace/w1' });
    expect(resolveDeepLink('/messages?conversationId=k3')).toEqual({ kind: 'route', href: '/chat/k3' });
    expect(resolveDeepLink('/messages')).toEqual({ kind: 'route', href: '/inbox' });
  });

  it('sends instructors and admins to the management screens, not the student course page', () => {
    expect(resolveDeepLink('/courses/c1?tab=analytics&risk=HIGH', 'INSTRUCTOR')).toEqual({ kind: 'route', href: '/(instructor)/(tabs)/analytics?courseId=c1' });
    expect(resolveDeepLink('/courses/c1?tab=analytics&risk=HIGH', 'ADMIN')).toEqual({ kind: 'route', href: '/manage/course/c1?tab=students' });
    expect(resolveDeepLink('/courses/c1?tab=assignments&action=view_submissions&assignmentId=a9', 'INSTRUCTOR')).toEqual({ kind: 'route', href: '/manage/assignment/a9' });
    expect(resolveDeepLink('/courses/c1?tab=students', 'INSTRUCTOR')).toEqual({ kind: 'route', href: '/manage/course/c1?tab=students' });
    expect(resolveDeepLink('/courses/c1/quiz/q7', 'INSTRUCTOR')).toEqual({ kind: 'route', href: '/manage/quiz/q7' });
    expect(resolveDeepLink('/courses/c1', 'INSTRUCTOR')).toEqual({ kind: 'route', href: '/manage/course/c1' });
    // Sinh viên giữ nguyên trang học.
    expect(resolveDeepLink('/courses/c1?tab=grades', 'STUDENT')).toEqual({ kind: 'route', href: '/course/c1?tab=grades' });
    // Link không phải khóa học: như nhau cho mọi vai.
    expect(resolveDeepLink('/workspaces/w1', 'INSTRUCTOR')).toEqual({ kind: 'route', href: '/workspace/w1' });
  });

  it('opens Jitsi rooms in-app and other URLs externally', () => {
    expect(resolveDeepLink('https://meet.jit.si/smartlms-web-react')).toEqual({ kind: 'route', href: '/meeting/smartlms-web-react' });
    expect(resolveDeepLink('https://zoom.us/j/123')).toEqual({ kind: 'external', url: 'https://zoom.us/j/123' });
  });

  it('handles home links, empty and unknown values', () => {
    expect(resolveDeepLink('/student')).toEqual({ kind: 'route', href: '/' });
    expect(resolveDeepLink('/courses/c1/')).toEqual({ kind: 'route', href: '/course/c1' });
    expect(resolveDeepLink('')).toBeNull();
    expect(resolveDeepLink(null)).toBeNull();
    expect(resolveDeepLink('/something-else')).toBeNull();
  });

  it('encodes ids safely', () => {
    expect(resolveDeepLink('/courses/a b?tab=grades')).toEqual({ kind: 'route', href: '/course/a%20b?tab=grades' });
  });
});
