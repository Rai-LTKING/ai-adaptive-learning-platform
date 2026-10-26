/**
 * Ánh xạ `link_url` của thông báo (viết cho web, VD `/courses/:id?tab=grades`) sang route của app mobile.
 * Dùng cho trung tâm thông báo và (sau này) thông báo đẩy.
 */
export type DeepLinkTarget = { kind: 'route'; href: string } | { kind: 'external'; url: string } | null;

function parse(link: string): { path: string; query: URLSearchParams } {
  const [pathPart, queryPart = ''] = link.split('?');
  return { path: pathPart.replace(/\/+$/, '') || '/', query: new URLSearchParams(queryPart.split('#')[0]) };
}

const enc = encodeURIComponent;

export function resolveDeepLink(link: string | null | undefined): DeepLinkTarget {
  if (!link || !link.trim()) return null;
  const trimmed = link.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    // Link họp trực tuyến (Jitsi) mở trong phòng họp của app.
    const jitsi = /^https?:\/\/meet\.jit\.si\/([^/?#]+)/i.exec(trimmed);
    if (jitsi) return { kind: 'route', href: `/meeting/${enc(jitsi[1])}` };
    return { kind: 'external', url: trimmed };
  }
  const { path, query } = parse(trimmed.startsWith('/') ? trimmed : `/${trimmed}`);
  const segments = path.split('/').filter(Boolean);

  if (segments[0] === 'courses' && segments[1]) {
    const courseId = segments[1];
    if (segments[2] === 'learn') {
      const lessonId = query.get('lessonId');
      if (lessonId) return { kind: 'route', href: `/lesson/${enc(lessonId)}?courseId=${enc(courseId)}` };
      if (query.get('reviewCards')) return { kind: 'route', href: `/flashcards?courseId=${enc(courseId)}` };
      return { kind: 'route', href: `/course/${enc(courseId)}?tab=content` };
    }
    if (segments[2] === 'quiz' && segments[3]) return { kind: 'route', href: `/quiz/${enc(segments[3])}?courseId=${enc(courseId)}` };
    const assignmentId = query.get('assignmentId');
    if (assignmentId) return { kind: 'route', href: `/assignment/${enc(assignmentId)}` };
    const tab = query.get('tab');
    const mapped = tab === 'assignments' || tab === 'tasks' ? 'tasks' : tab === 'grades' || tab === 'calendar' || tab === 'content' || tab === 'analytics' ? tab : null;
    return { kind: 'route', href: mapped ? `/course/${enc(courseId)}?tab=${mapped}` : `/course/${enc(courseId)}` };
  }
  if (segments[0] === 'workspaces' && segments[1]) return { kind: 'route', href: `/workspace/${enc(segments[1])}` };
  if (segments[0] === 'messages') {
    const conversationId = segments[1] ?? query.get('conversationId') ?? query.get('conversation') ?? query.get('id');
    return { kind: 'route', href: conversationId ? `/chat/${enc(conversationId)}` : '/inbox' };
  }
  if (segments[0] === 'assistant') return { kind: 'route', href: '/tutor' };
  if (segments[0] === 'profile') return { kind: 'route', href: '/account/edit' };
  if (segments[0] === 'student' || segments[0] === 'instructor' || segments[0] === 'admin' || path === '/') return { kind: 'route', href: '/' };
  return null;
}
