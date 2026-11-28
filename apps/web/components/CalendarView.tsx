'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { safeHref } from '../lib/safe-href';
import { useRouter } from 'next/navigation';
import { fetchApi } from '../lib/api';
import { quizOverviewHref } from '../lib/course-quiz-status';
import { useAuth } from '../lib/auth-context';
import { useModal } from '../lib/modal-context';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Video,
  FileText,
  HelpCircle,
  Clock,
  Plus,
  X,
  ExternalLink,
  Filter,
  Sparkles,
  AlertCircle,
  Trash2,
  FileCheck,
  LayoutGrid,
  List,
  Search,
  CheckCircle2,
  CalendarDays,
  BookOpen,
  UserCheck,
} from 'lucide-react';
import { useEscapeClose } from './ui/Overlay';
import { AttendanceRollModal, ClassMeetingModal } from './ClassAttendance';
import { SkeletonList } from './ui';

export type CalendarEventType = 'CLASS_SESSION' | 'ASSIGNMENT_DEADLINE' | 'QUIZ_DEADLINE' | 'COURSE_EVENT';

export interface CalendarEventItem {
  id: string;
  course_id: string;
  course_title?: string;
  title: string;
  description?: string | null;
  event_type: CalendarEventType;
  start_time: string;
  end_time: string;
  meeting_url?: string | null;
  assignment_id?: string | null;
  quiz_id?: string | null;
  is_deadline?: boolean;
  metadata?: any;
}

interface CalendarViewProps {
  courseId?: string;
  canManage?: boolean;
  isMini?: boolean;
}

const EVENT_CONFIG: Record<CalendarEventType, { label: string; bg: string; text: string; border: string; badge: string; icon: any }> = {
  CLASS_SESSION: {
    label: 'Lớp học trực tuyến',
    bg: 'bg-purple-50 hover:bg-purple-100',
    text: 'text-purple-700',
    border: 'border-purple-200',
    badge: 'bg-purple-600 text-white',
    icon: Video,
  },
  ASSIGNMENT_DEADLINE: {
    label: 'Hạn nộp bài tập',
    bg: 'bg-amber-50 hover:bg-amber-100',
    text: 'text-amber-700',
    border: 'border-amber-200',
    badge: 'bg-amber-500 text-white',
    icon: FileText,
  },
  QUIZ_DEADLINE: {
    label: 'Hạn bài kiểm tra',
    bg: 'bg-rose-50 hover:bg-rose-100',
    text: 'text-rose-700',
    border: 'border-rose-200',
    badge: 'bg-rose-600 text-white',
    icon: HelpCircle,
  },
  COURSE_EVENT: {
    label: 'Sự kiện khóa học',
    bg: 'bg-blue-50 hover:bg-blue-100',
    text: 'text-blue-700',
    border: 'border-blue-200',
    badge: 'bg-blue-600 text-white',
    icon: CalendarIcon,
  },
};

const WEEKDAYS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];

const formatLocalDateKey = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export default function CalendarView({ courseId, canManage, isMini = false }: CalendarViewProps) {
  const router = useRouter();
  const { user } = useAuth();
  const { showAlert, showConfirm } = useModal();
  const isInstructorOrAdmin = user?.role === 'INSTRUCTOR' || user?.role === 'ADMIN' || canManage;


  const today = new Date();
  const todayStr = formatLocalDateKey(today);

  // View mode: 'calendar' (Grid) or 'list' (Agenda/Timeline)
  const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar');
  const [selectedDayKey, setSelectedDayKey] = useState<string>(todayStr);
  const [listFilter, setListFilter] = useState<'all' | 'upcoming' | 'past'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [currentYear, setCurrentYear] = useState<number>(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState<number>(today.getMonth() + 1); // 1-indexed

  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [courses, setCourses] = useState<{ id: string; title: string }[]>([]);
  const [selectedCourseFilter, setSelectedCourseFilter] = useState<string>(courseId || 'ALL');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState<boolean>(true);

  // Selected event for detail modal
  const [activeEvent, setActiveEvent] = useState<CalendarEventItem | null>(null);
  useEscapeClose(Boolean(activeEvent), () => setActiveEvent(null));

  // Buổi học trực tuyến: sinh viên vào lớp (có điểm danh) / giảng viên xem điểm danh
  const [meetingEvent, setMeetingEvent] = useState<CalendarEventItem | null>(null);
  const [rollEvent, setRollEvent] = useState<CalendarEventItem | null>(null);
  const openMeeting = (ev: CalendarEventItem) => {
    setActiveEvent(null);
    setMeetingEvent(ev);
  };
  const openRoll = (ev: CalendarEventItem) => {
    setActiveEvent(null);
    setRollEvent(ev);
  };

  const openEvent = (event: CalendarEventItem) => {
    const quizId = event.quiz_id || event.metadata?.quiz_id;
    if (quizId && event.course_id) {
      router.push(quizOverviewHref(event.course_id, quizId));
    } else {
      setActiveEvent(event);
    }
  };

  // Create event modal state
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  useEscapeClose(showCreateModal, () => setShowCreateModal(false));
  const [newEventCourseId, setNewEventCourseId] = useState<string>(courseId || '');
  const [newEventTitle, setNewEventTitle] = useState<string>('');
  const [newEventDesc, setNewEventDesc] = useState<string>('');
  const [newEventType, setNewEventType] = useState<CalendarEventType>('CLASS_SESSION');
  const [newEventStart, setNewEventStart] = useState<string>('');
  const [newEventEnd, setNewEventEnd] = useState<string>('');
  const [newEventMeetingUrl, setNewEventMeetingUrl] = useState<string>('');
  const [creating, setCreating] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Load events
  const loadEvents = async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (courseId) {
        q.set('course_id', courseId);
        q.set('all', 'true');
      } else {
        q.set('month', String(currentMonth));
        q.set('year', String(currentYear));
        if (selectedCourseFilter !== 'ALL') {
          q.set('course_id', selectedCourseFilter);
        }
      }

      const res = await fetchApi(`/calendar/events?${q.toString()}`);
      if (res.success && res.data) {
        setEvents(res.data.events || []);
        if (res.data.courses && res.data.courses.length > 0) {
          setCourses(res.data.courses);
          if (!newEventCourseId) {
            setNewEventCourseId(res.data.courses[0].id);
          }
        }
      }
    } catch (err) {
      console.error('Lỗi khi tải lịch học:', err);
    } finally {
      setLoading(false);
    }
  };

  // Ensure courses list is populated for event creation
  useEffect(() => {
    const fetchCoursesList = async () => {
      try {
        // SV chỉ lọc theo khóa đã ghi danh; GV theo khóa mình dạy; admin theo toàn bộ danh mục.
        const endpoint = user?.role === 'INSTRUCTOR'
          ? '/courses/instructor/my-created'
          : user?.role === 'STUDENT' ? '/enrollments/my-courses' : '/courses';
        const res = await fetchApi(endpoint);
        const list: { id: string; title: string }[] = user?.role === 'STUDENT'
          ? (res.data?.enrollments || []).map((item: any) => item.course).filter(Boolean)
          : res.data?.courses || [];
        if (list.length > 0) {
          setCourses(list);
          if (!newEventCourseId) {
            setNewEventCourseId(courseId || list[0].id);
          }
        }
      } catch (e) {
        // Silent catch
      }
    };
    if (user) {
      fetchCoursesList();
    }
  }, [user, courseId]);

  useEffect(() => {
    loadEvents();
  }, [currentMonth, currentYear, selectedCourseFilter, courseId]);

  // Navigate months
  const handlePrevMonth = () => {
    if (currentMonth === 1) {
      setCurrentMonth(12);
      setCurrentYear((y) => y - 1);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 12) {
      setCurrentMonth(1);
      setCurrentYear((y) => y + 1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  const handleToday = () => {
    setCurrentMonth(today.getMonth() + 1);
    setCurrentYear(today.getFullYear());
    setSelectedDayKey(todayStr);
  };

  // Build calendar matrix (Monday to Sunday)
  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(currentYear, currentMonth - 1, 1);
    const lastDayOfMonth = new Date(currentYear, currentMonth, 0);

    let startDayOfWeek = firstDayOfMonth.getDay() - 1;
    if (startDayOfWeek === -1) startDayOfWeek = 6;

    const totalDaysInMonth = lastDayOfMonth.getDate();
    const days: { date: Date; isCurrentMonth: boolean; dayNumber: number; dateString: string }[] = [];

    // Previous month padding
    const prevMonthLastDay = new Date(currentYear, currentMonth - 1, 0).getDate();
    for (let i = startDayOfWeek - 1; i >= 0; i--) {
      const d = prevMonthLastDay - i;
      const date = new Date(currentYear, currentMonth - 2, d);
      days.push({
        date,
        isCurrentMonth: false,
        dayNumber: d,
        dateString: formatLocalDateKey(date),
      });
    }

    // Current month days
    for (let d = 1; d <= totalDaysInMonth; d++) {
      const date = new Date(currentYear, currentMonth - 1, d);
      days.push({
        date,
        isCurrentMonth: true,
        dayNumber: d,
        dateString: formatLocalDateKey(date),
      });
    }

    // Next month padding to reach full rows of 7
    const remaining = (7 - (days.length % 7)) % 7;
    for (let d = 1; d <= remaining; d++) {
      const date = new Date(currentYear, currentMonth, d);
      days.push({
        date,
        isCurrentMonth: false,
        dayNumber: d,
        dateString: formatLocalDateKey(date),
      });
    }

    return days;
  }, [currentYear, currentMonth]);

  // Filter events by type
  const filteredEvents = useMemo(() => {
    return events.filter((e) => {
      if (selectedTypeFilter !== 'ALL' && e.event_type !== selectedTypeFilter) return false;
      return true;
    });
  }, [events, selectedTypeFilter]);

  // Group events by day "YYYY-MM-DD"
  const eventsByDay = useMemo(() => {
    const map: Record<string, CalendarEventItem[]> = {};
    for (const ev of filteredEvents) {
      const isDeadline =
        ev.event_type === 'ASSIGNMENT_DEADLINE' ||
        ev.event_type === 'QUIZ_DEADLINE' ||
        ev.is_deadline ||
        (ev.title || '').toLowerCase().includes('hạn');

      const targetTime = isDeadline ? (ev.end_time || ev.start_time) : ev.start_time;
      const d = new Date(targetTime);
      const key = formatLocalDateKey(d);
      if (!map[key]) map[key] = [];
      map[key].push(ev);
    }
    return map;
  }, [filteredEvents]);

  // Selected Day's events
  const selectedDayEvents = useMemo(() => {
    return eventsByDay[selectedDayKey] || [];
  }, [eventsByDay, selectedDayKey]);

  // Upcoming events in the next 14 days
  const upcomingEvents = useMemo(() => {
    const now = new Date().getTime();
    return [...filteredEvents]
      .filter((e) => new Date(e.end_time || e.start_time).getTime() >= now)
      .sort((a, b) => {
        const timeA = (a.event_type === 'ASSIGNMENT_DEADLINE' || a.event_type === 'QUIZ_DEADLINE')
          ? new Date(a.end_time || a.start_time).getTime()
          : new Date(a.start_time).getTime();
        const timeB = (b.event_type === 'ASSIGNMENT_DEADLINE' || b.event_type === 'QUIZ_DEADLINE')
          ? new Date(b.end_time || b.start_time).getTime()
          : new Date(b.start_time).getTime();
        return timeA - timeB;
      })
      .slice(0, 5);
  }, [filteredEvents]);

  // List View: Filtered & sorted events
  const sortedListEvents = useMemo(() => {
    let list = [...filteredEvents];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (e) =>
          (e.title || '').toLowerCase().includes(q) ||
          (e.description || '').toLowerCase().includes(q) ||
          (e.course_title || '').toLowerCase().includes(q)
      );
    }

    const now = Date.now();
    if (listFilter === 'upcoming') {
      list = list.filter((e) => new Date(e.end_time || e.start_time).getTime() >= now - 15 * 60 * 1000);
    } else if (listFilter === 'past') {
      list = list.filter((e) => new Date(e.end_time || e.start_time).getTime() < now - 15 * 60 * 1000);
    }

    return list.sort((a, b) => {
      const isDeadA = a.event_type === 'ASSIGNMENT_DEADLINE' || a.event_type === 'QUIZ_DEADLINE';
      const isDeadB = b.event_type === 'ASSIGNMENT_DEADLINE' || b.event_type === 'QUIZ_DEADLINE';
      const timeA = new Date(isDeadA ? a.end_time || a.start_time : a.start_time).getTime();
      const timeB = new Date(isDeadB ? b.end_time || b.start_time : b.start_time).getTime();
      return timeA - timeB;
    });
  }, [filteredEvents, searchQuery, listFilter]);

  // Grouped list events by date
  const groupedListEvents = useMemo(() => {
    const groups: { dateKey: string; dateLabel: string; isToday: boolean; events: CalendarEventItem[] }[] = [];
    const map = new Map<string, CalendarEventItem[]>();

    for (const ev of sortedListEvents) {
      const isDeadline =
        ev.event_type === 'ASSIGNMENT_DEADLINE' ||
        ev.event_type === 'QUIZ_DEADLINE' ||
        ev.is_deadline ||
        (ev.title || '').toLowerCase().includes('hạn');
      const targetTime = isDeadline ? (ev.end_time || ev.start_time) : ev.start_time;
      const key = formatLocalDateKey(new Date(targetTime));
      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(ev);
    }

    map.forEach((evList, dateKey) => {
      const d = new Date(dateKey + 'T00:00:00');
      const isToday = dateKey === todayStr;
      const weekdayIdx = d.getDay() === 0 ? 6 : d.getDay() - 1;
      const weekdayName = WEEKDAYS[weekdayIdx];
      const dateLabel = `${weekdayName}, ngày ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
      groups.push({
        dateKey,
        dateLabel,
        isToday,
        events: evList,
      });
    });

    return groups;
  }, [sortedListEvents, todayStr]);

  const upcomingCount = useMemo(() => {
    const now = Date.now();
    return filteredEvents.filter((e) => new Date(e.end_time || e.start_time).getTime() >= now - 15 * 60 * 1000).length;
  }, [filteredEvents]);

  const pastCount = useMemo(() => {
    const now = Date.now();
    return filteredEvents.filter((e) => new Date(e.end_time || e.start_time).getTime() < now - 15 * 60 * 1000).length;
  }, [filteredEvents]);

  // Helper to render action buttons for any event
  const renderEventActionButtons = (ev: CalendarEventItem, isMini: boolean = false) => {
    const titleLower = (ev.title || '').toLowerCase();
    const isQuiz =
      ev.event_type === 'QUIZ_DEADLINE' ||
      Boolean(ev.quiz_id) ||
      Boolean(ev.metadata?.quiz_id) ||
      titleLower.includes('quiz') ||
      titleLower.includes('trắc nghiệm') ||
      titleLower.includes('kiểm tra');

    const isAssignment =
      ev.event_type === 'ASSIGNMENT_DEADLINE' ||
      Boolean(ev.assignment_id) ||
      Boolean(ev.metadata?.assignment_id) ||
      titleLower.includes('bài tập') ||
      titleLower.includes('hạn nộp') ||
      titleLower.includes('nộp bài');

    const quizId = ev.quiz_id || ev.metadata?.quiz_id;
    const assignmentId = ev.assignment_id || ev.metadata?.assignment_id;
    const meetingUrl = ev.meeting_url || ev.metadata?.meeting_url;
    const evCourseId = ev.course_id;

    if (isQuiz) {
      const isSubmitted = !!(
        ev.metadata?.is_submitted ||
        (ev.metadata?.attempts_count && ev.metadata.attempts_count > 0)
      );
      const hasScore = ev.metadata?.score !== null && ev.metadata?.score !== undefined;
      const isPassed = ev.metadata?.is_passed;

      return (
        <a
          href={quizId ? quizOverviewHref(evCourseId, quizId) : `/courses/${evCourseId}?tab=quizzes`}
          className={`px-3 py-1.5 ${
            isInstructorOrAdmin
              ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-500/10'
              : hasScore
              ? isPassed
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-500/10'
                : 'bg-rose-600 hover:bg-rose-700 text-white shadow-rose-500/10'
              : isSubmitted
              ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-500/10'
              : 'bg-rose-600 hover:bg-rose-700 text-white shadow-rose-500/10'
          } font-bold rounded-xl shadow-xs transition-ui flex items-center gap-1.5 ${isMini ? 'text-xs' : 'text-xs'}`}
        >
          <HelpCircle className="w-3.5 h-3.5" />
          {isInstructorOrAdmin
            ? 'Xem trước đề thi'
            : hasScore
            ? `Đã làm: ${ev.metadata.score}đ`
            : isSubmitted
            ? 'Đã nộp'
            : 'Làm bài kiểm tra'}
        </a>
      );
    }

    if (isAssignment) {
      const isSubmitted = !!(
        ev.metadata?.is_submitted ||
        (ev.metadata?.submission_status && ev.metadata?.submission_status !== 'NOT_SUBMITTED')
      );
      const isGraded = ev.metadata?.score !== null && ev.metadata?.score !== undefined;

      return (
        <a
          href={
            isInstructorOrAdmin
              ? `/courses/${evCourseId}?tab=assignments${assignmentId ? `&action=grade&assignmentId=${assignmentId}` : ''}`
              : `/courses/${evCourseId}?tab=assignments${assignmentId ? `&action=submit&assignmentId=${assignmentId}` : ''}`
          }
          className={`px-3 py-1.5 ${
            isInstructorOrAdmin
              ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-500/10'
              : isGraded
              ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-500/10'
              : isSubmitted
              ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-500/10'
              : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-500/10'
          } font-bold rounded-xl shadow-xs transition-ui flex items-center gap-1.5 ${isMini ? 'text-xs' : 'text-xs'}`}
        >
          <FileCheck className="w-3.5 h-3.5" />
          {isInstructorOrAdmin
            ? 'Xem danh sách bài nộp'
            : isGraded
            ? `Đã chấm: ${ev.metadata.score}đ`
            : isSubmitted
            ? 'Đã nộp (Cập nhật)'
            : 'Nộp bài ngay'}
        </a>
      );
    }

    if (meetingUrl) {
      const btn = `px-3 py-1.5 text-white font-bold rounded-xl shadow-xs transition-ui flex items-center gap-1.5 text-xs`;
      // Buổi học trên lịch (CLASS_SESSION) có điểm danh; link họp trong metadata của mục khác thì chỉ mở link.
      const isClassSession = ev.event_type === 'CLASS_SESSION' && !ev.is_deadline && /^https?:\/\//i.test(String(meetingUrl));
      if (!isClassSession || isInstructorOrAdmin) {
        return (
          <>
            <a href={safeHref(meetingUrl)} target="_blank" rel="noopener noreferrer" className={`${btn} bg-purple-600 hover:bg-purple-700`}>
              <Video className="w-3.5 h-3.5" />
              Vào lớp trực tuyến
            </a>
            {isClassSession && (
              <button type="button" onClick={() => openRoll(ev)} className={`${btn} bg-emerald-600 hover:bg-emerald-700`}>
                <UserCheck className="w-3.5 h-3.5" />
                Điểm danh
              </button>
            )}
          </>
        );
      }
      return (
        <button type="button" onClick={() => openMeeting(ev)} className={`${btn} bg-purple-600 hover:bg-purple-700`}>
          <Video className="w-3.5 h-3.5" />
          Vào lớp trực tuyến
        </button>
      );
    }

    if (evCourseId) {
      return (
        <a
          href={`/courses/${evCourseId}`}
          className={`px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl shadow-xs transition-ui flex items-center gap-1.5 ${isMini ? 'text-xs' : 'text-xs'}`}
        >
          Trang khóa học
        </a>
      );
    }

    return null;
  };

  // Create event handler
  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);

    if (!newEventCourseId) {
      setActionError('Vui lòng chọn khóa học.');
      return;
    }
    if (!newEventTitle.trim()) {
      setActionError('Vui lòng nhập tiêu đề sự kiện.');
      return;
    }
    if (!newEventStart || !newEventEnd) {
      setActionError('Vui lòng chọn thời gian bắt đầu và kết thúc.');
      return;
    }
    if (new Date(newEventEnd) <= new Date(newEventStart)) {
      setActionError('Thời gian kết thúc phải diễn ra sau thời gian bắt đầu.');
      return;
    }

    setCreating(true);
    try {
      const res = await fetchApi('/calendar/events', {
        method: 'POST',
        body: JSON.stringify({
          course_id: newEventCourseId,
          title: newEventTitle.trim(),
          description: newEventDesc.trim() || undefined,
          event_type: newEventType,
          start_time: new Date(newEventStart).toISOString(),
          end_time: new Date(newEventEnd).toISOString(),
          meeting_url: newEventMeetingUrl.trim() || undefined,
        }),
      });

      if (res.success) {
        setShowCreateModal(false);
        setNewEventTitle('');
        setNewEventDesc('');
        setNewEventMeetingUrl('');
        setNewEventStart('');
        setNewEventEnd('');
        loadEvents();
      }
    } catch (err: any) {
      setActionError(err.message || 'Không thể tạo sự kiện.');
    } finally {
      setCreating(false);
    }
  };

  // Delete event handler
  const handleDeleteEvent = async (eventId: string) => {
    const confirmed = await showConfirm({
      title: 'Xác nhận xóa sự kiện',
      message: 'Bạn có chắc chắn muốn xóa sự kiện này khỏi lịch học?',
      type: 'danger',
      confirmText: 'Xóa sự kiện',
    });
    if (!confirmed) return;

    try {
      const res = await fetchApi(`/calendar/events/${eventId}`, { method: 'DELETE' });
      if (res.success) {
        setActiveEvent(null);
        loadEvents();
        showAlert('Đã xóa sự kiện thành công!', 'success');
      }
    } catch (err: any) {
      showAlert(err.message || 'Không thể xóa sự kiện.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Calendar Top Toolbar */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-3 sm:p-4 shadow-sm flex flex-wrap items-center gap-2 sm:gap-3">
        {/* Chế độ xem */}
        <div role="tablist" aria-label="Chế độ xem" className="flex h-9 items-center rounded-xl border border-slate-200 bg-slate-100 p-0.5">
          {([['calendar', LayoutGrid, 'Dạng lịch'], ['list', List, `Danh sách (${filteredEvents.length})`]] as const).map(([mode, Icon, label]) => (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={viewMode === mode}
              onClick={() => setViewMode(mode)}
              className={`flex h-full items-center gap-1.5 whitespace-nowrap rounded-[10px] px-3 text-xs font-bold transition-ui ${
                viewMode === mode ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Điều hướng tháng (chỉ ở dạng lịch) */}
        {viewMode === 'calendar' && (
          <div className="flex items-center gap-2">
            <div className="flex h-9 items-center rounded-xl border border-slate-200 bg-white">
              <button type="button" onClick={handlePrevMonth} aria-label="Tháng trước" className="grid h-full w-8 place-items-center rounded-l-xl text-slate-600 hover:bg-slate-50">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="min-w-[7.5rem] text-center text-xs font-bold text-slate-800 tabular-nums whitespace-nowrap">
                Tháng {currentMonth} / {currentYear}
              </span>
              <button type="button" onClick={handleNextMonth} aria-label="Tháng sau" className="grid h-full w-8 place-items-center rounded-r-xl text-slate-600 hover:bg-slate-50">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={handleToday}
              className="h-9 whitespace-nowrap rounded-xl border border-brand-200 bg-brand-50 px-3 text-xs font-bold text-brand-700 transition-colors hover:bg-brand-100"
            >
              Hôm nay
            </button>
          </div>
        )}

        {/* Bộ lọc + tạo mới: dồn sang phải, xuống hàng gọn gàng trên màn hẹp */}
        <div className="ml-auto flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {!courseId && courses.length > 0 && (
            <label className="relative flex min-w-0 flex-1 items-center sm:flex-none">
              <Filter className="pointer-events-none absolute left-3 w-3.5 h-3.5 text-slate-400" />
              <span className="sr-only">Lọc theo khóa học</span>
              <select
                value={selectedCourseFilter}
                onChange={(e) => setSelectedCourseFilter(e.target.value)}
                className="h-9 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 w-full cursor-pointer truncate pl-8 pr-8 sm:w-52 focus:outline-none focus:ring-2 focus:ring-brand-500/40"
              >
                <option value="ALL">Tất cả khóa học</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title.length > 28 ? c.title.substring(0, 28) + '...' : c.title}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="flex min-w-0 flex-1 items-center sm:flex-none">
            <span className="sr-only">Lọc theo loại sự kiện</span>
            <select
              value={selectedTypeFilter}
              onChange={(e) => setSelectedTypeFilter(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 w-full cursor-pointer px-3 pr-8 sm:w-44 focus:outline-none focus:ring-2 focus:ring-brand-500/40"
            >
              <option value="ALL">Tất cả loại sự kiện</option>
              <option value="CLASS_SESSION">🟣 Lớp học trực tuyến</option>
              <option value="ASSIGNMENT_DEADLINE">🟠 Hạn nộp bài tập</option>
              <option value="QUIZ_DEADLINE">🔴 Hạn làm Quiz</option>
              <option value="COURSE_EVENT">🔵 Sự kiện chung</option>
            </select>
          </label>

          {isInstructorOrAdmin && (
            <button
              type="button"
              onClick={() => {
                setShowCreateModal(true);
                setActionError(null);
              }}
              className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl bg-gradient-to-r from-brand-600 to-violet-600 px-4 text-xs font-bold text-white shadow-glow-brand transition-ui hover:from-brand-500 hover:to-violet-500"
            >
              <Plus className="w-4 h-4" />
              Tạo lịch / sự kiện
            </button>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* MODE 1: DẠNG DANH SÁCH (SESSION LIST & TIMELINE) */}
      {/* ========================================================================= */}
      {viewMode === 'list' ? (
        <div className="space-y-6">
          {/* List View Controls: Search & status Filters */}
          <div className="bg-white rounded-3xl border border-slate-200/80 p-4 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
            {/* Filter Tabs */}
            <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-2xl border border-slate-200/80 w-full sm:w-auto overflow-x-auto">
              <button
                type="button"
                onClick={() => setListFilter('all')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-ui whitespace-nowrap ${
                  listFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tất cả các buổi ({filteredEvents.length})
              </button>
              <button
                type="button"
                onClick={() => setListFilter('upcoming')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-ui whitespace-nowrap ${
                  listFilter === 'upcoming'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sắp diễn ra ({upcomingCount})
              </button>
              <button
                type="button"
                onClick={() => setListFilter('past')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-ui whitespace-nowrap ${
                  listFilter === 'past'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Đã kết thúc ({pastCount})
              </button>
            </div>

            {/* Search Input */}
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm kiếm buổi học, bài tập..."
                className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-ui"
              />
            </div>
          </div>

          {/* Grouped Events List */}
          {loading ? (
            <div className="rounded-3xl border border-slate-200/80 bg-white p-5"><SkeletonList count={4} /></div>
          ) : groupedListEvents.length === 0 ? (
            <div className="py-16 text-center bg-white rounded-3xl border border-dashed border-slate-200 space-y-2">
              <CalendarDays className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">Không có lịch học hoặc hoạt động nào phù hợp.</p>
              <p className="text-xs text-slate-500">Thử đổi bộ lọc.</p>
            </div>
          ) : (
            <div className="space-y-6">
              {groupedListEvents.map((group) => (
                <div key={group.dateKey} className="space-y-3">
                  {/* Date Header */}
                  <div className="flex items-center gap-3">
                    <span
                      className={`text-xs font-bold px-3.5 py-1.5 rounded-xl flex items-center gap-1.5 shadow-2xs ${
                        group.isToday
                          ? 'bg-brand-600 text-white shadow-brand-500/20'
                          : 'bg-slate-200/80 text-slate-800'
                      }`}
                    >
                      <CalendarDays className="w-3.5 h-3.5" />
                      {group.dateLabel}
                      {group.isToday && (
                        <span className="text-xs font-bold bg-white/20 px-1.5 py-0.5 rounded-md ml-1">
                          Hôm nay
                        </span>
                      )}
                    </span>
                    <span className="text-xs font-bold text-slate-500">({group.events.length} hoạt động)</span>
                    <div className="h-px flex-1 bg-slate-200/80" />
                  </div>

                  {/* Sessions on this date */}
                  <div className="grid grid-cols-1 gap-3">
                    {group.events.map((ev) => {
                      const cfg = EVENT_CONFIG[ev.event_type] || EVENT_CONFIG.COURSE_EVENT;
                      const IconComp = cfg.icon;
                      const start = new Date(ev.start_time);
                      const end = new Date(ev.end_time);
                      const isSameDay = ev.start_time.slice(0, 10) === ev.end_time.slice(0, 10);
                      const timeString = isSameDay
                        ? `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')} - ${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`
                        : `Từ ${start.toLocaleDateString('vi-VN')} đến ${end.toLocaleDateString('vi-VN')}`;

                      return (
                        <div
                          key={ev.id}
                          className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-sm hover:shadow-md transition-ui flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
                        >
                          <div className="flex items-start gap-4">
                            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 ${cfg.bg} border ${cfg.border}`}>
                              <IconComp className={`w-6 h-6 ${cfg.text}`} />
                            </div>
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${cfg.badge}`}>
                                  {cfg.label}
                                </span>
                                <span className="text-xs font-bold text-slate-600 flex items-center gap-1">
                                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                                  {timeString}
                                </span>
                                {ev.course_title && (
                                  <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                                    {ev.course_title}
                                  </span>
                                )}
                              </div>
                              <h4 className="text-sm font-bold text-slate-900">{ev.title}</h4>
                              {ev.description && (
                                <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{ev.description}</p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 w-full sm:w-auto justify-end pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 flex-shrink-0">
                            {renderEventActionButtons(ev)}
                            <button
                              type="button"
                              onClick={() => openEvent(ev)}
                              className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 rounded-xl text-xs font-semibold border border-slate-200 transition-colors"
                            >
                              Chi tiết
                            </button>
                            {isInstructorOrAdmin && !ev.is_deadline && (
                              <button
                                type="button"
                                onClick={() => handleDeleteEvent(ev.id)}
                                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors border border-transparent hover:border-rose-200"
                                title="Xóa lịch này"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* ========================================================================= */
        /* MODE 2: DẠNG LỊCH THÁNG (CALENDAR GRID) */
        /* ========================================================================= */
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Left 3 cols: Calendar Grid + Selected Day Agenda */}
          <div className="lg:col-span-3 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 overflow-hidden flex flex-col justify-between">
            <div>
              {/* Weekday headers */}
              <div className="grid grid-cols-7 gap-2 pb-3 mb-2 border-b border-slate-100 text-center">
                {WEEKDAYS.map((wd, idx) => (
                  <div
                    key={wd}
                    className={`text-xs font-bold ${
                      idx >= 5 ? 'text-amber-600' : 'text-slate-500'
                    }`}
                  >
                    {wd}
                  </div>
                ))}
              </div>

              {/* Days Grid */}
              {loading ? (
                <div className="py-32 flex flex-col items-center justify-center text-slate-500 gap-2">
                  <div className="w-8 h-8 border-2 border-brand-600 border-t-transparent rounded-full animate-spin" />
                  <span className="text-xs font-semibold">Đang cập nhật lịch học...</span>
                </div>
              ) : (
                <div className="grid grid-cols-7 gap-2">
                  {calendarDays.map((dayObj, index) => {
                    const dayEvents = eventsByDay[dayObj.dateString] || [];
                    const isToday = dayObj.dateString === todayStr;
                    const isSelected = selectedDayKey === dayObj.dateString;

                    return (
                                            <div
                        key={index}
                        role="button"
                        tabIndex={0}
                        aria-pressed={isSelected}
                        aria-label={`Ngày ${dayObj.dayNumber}${isToday ? ' (hôm nay)' : ''}: ${dayEvents.length ? `${dayEvents.length} sự kiện` : 'không có sự kiện'}`}
                        onClick={() => setSelectedDayKey(dayObj.dateString)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setSelectedDayKey(dayObj.dateString);
                          }
                        }}
                        className={`min-h-[64px] sm:min-h-[120px] p-1.5 sm:p-2 rounded-xl sm:rounded-2xl border transition-ui flex flex-col justify-between cursor-pointer focus-visible:ring-2 focus-visible:ring-brand-500/50 ${
                          dayObj.isCurrentMonth
                            ? isSelected
                              ? 'bg-brand-50/60 border-brand-500 shadow-sm ring-2 ring-brand-400/40'
                                                            : isToday
                              ? 'bg-brand-50/40 border-brand-400 shadow-2xs ring-1 ring-brand-300/60'
                              : 'bg-white border-slate-100 hover:border-slate-300 hover:bg-slate-50/50'
                            : 'bg-slate-50/40 border-slate-100/60 opacity-45'
                        }`}
                      >
                        {/* Day number */}
                        <div className="flex items-center justify-between mb-1">
                          <span
                            className={`text-xs font-bold inline-flex items-center justify-center w-6 h-6 rounded-lg ${
                              isToday
                                ? 'bg-brand-600 text-white shadow-sm shadow-brand-500/30'
                                : isSelected
                                ? 'bg-slate-900 text-white shadow-xs'
                                : dayObj.isCurrentMonth
                                ? 'text-slate-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {dayObj.dayNumber}
                          </span>

                                                    {dayEvents.length > 0 && (
                            <span className="hidden sm:inline text-xs font-bold px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200/60 tabular-nums">
                              {dayEvents.length}
                            </span>
                          )}
                        </div>

                                                {/* Màn hẹp (ô ~40px): chỉ hiện chấm màu theo loại sự kiện */}
                        {dayEvents.length > 0 && (
                          <div className="flex flex-wrap gap-0.5 sm:hidden" aria-hidden>
                            {dayEvents.slice(0, 4).map((ev) => {
                              const cfg = EVENT_CONFIG[ev.event_type] || EVENT_CONFIG.COURSE_EVENT;
                              return <span key={ev.id} className={`h-1.5 w-1.5 rounded-full bg-current ${cfg.text}`} />;
                            })}
                          </div>
                        )}

                        {/* Event Badges */}
                        <div className="hidden sm:flex space-y-1 overflow-hidden flex-1 flex-col justify-start">
                          {dayEvents.slice(0, 2).map((ev) => {
                            const cfg = EVENT_CONFIG[ev.event_type] || EVENT_CONFIG.COURSE_EVENT;
                            const IconComponent = cfg.icon;

                            return (
                              <button
                                key={ev.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEvent(ev);
                                }}
                                className={`w-full text-left px-2 py-1 rounded-lg border text-xs font-bold transition-ui truncate flex items-center gap-1.5 ${cfg.bg} ${cfg.text} ${cfg.border} shadow-2xs`}
                                title={ev.title}
                              >
                                <IconComponent className="w-3 h-3 flex-shrink-0" />
                                <span className="truncate">{ev.title}</span>
                              </button>
                            );
                          })}

                          {dayEvents.length > 2 && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDayKey(dayObj.dateString);
                              }}
                              className="text-left text-xs font-bold text-slate-500 hover:text-brand-600 px-1"
                            >
                              +{dayEvents.length - 2} sự kiện khác
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Color Legend */}
              <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-center gap-4 text-xs">
                {Object.entries(EVENT_CONFIG).map(([key, cfg]) => {
                  const IconComp = cfg.icon;
                  return (
                    <div key={key} className="flex items-center gap-1.5">
                      <span className={`w-2.5 h-2.5 rounded-full ${cfg.badge.split(' ')[0]}`} />
                      <span className="text-slate-600 font-medium">{cfg.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Selected Day Agenda Section */}
            <div className="mt-6 pt-5 border-t border-slate-100 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-800 flex items-center gap-2">
                  <CalendarDays className="w-4 h-4 text-brand-600" />
                  Lịch học & hoạt động ngày {(() => {
                    const parts = selectedDayKey.split('-');
                    return `${parts[2]}/${parts[1]}/${parts[0]}`;
                  })()} ({selectedDayEvents.length} hoạt động)
                </h4>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className="text-xs font-bold text-brand-600 hover:text-brand-700 flex items-center gap-1 hover:underline"
                >
                  Xem toàn bộ danh sách &rarr;
                </button>
              </div>

              {selectedDayEvents.length === 0 ? (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 text-xs text-slate-500 font-medium text-center">
                  Không có lịch trong ngày này.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {selectedDayEvents.map((ev) => {
                    const cfg = EVENT_CONFIG[ev.event_type] || EVENT_CONFIG.COURSE_EVENT;
                    const IconComp = cfg.icon;
                    const start = new Date(ev.start_time);
                    const end = new Date(ev.end_time);
                    const isSameDay = ev.start_time.slice(0, 10) === ev.end_time.slice(0, 10);
                    const timeFormatted = isSameDay
                      ? `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')} - ${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`
                      : `Từ ${start.toLocaleDateString('vi-VN')} đến ${end.toLocaleDateString('vi-VN')}`;

                    return (
                      <div
                        key={ev.id}
                        className="p-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/60 hover:bg-slate-50 transition-colors flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3">
                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${cfg.bg} border ${cfg.border}`}>
                            <IconComp className={`w-4 h-4 ${cfg.text}`} />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className={`text-xs font-bold px-2 py-0.5 rounded-md ${cfg.badge}`}>
                                {cfg.label}
                              </span>
                              <span className="text-xs font-bold text-slate-500">
                                {timeFormatted}
                              </span>
                            </div>
                            <h5 className="text-xs font-bold text-slate-900 mt-0.5">{ev.title}</h5>
                            {ev.description && (
                              <p className="text-xs text-slate-600 line-clamp-1 mt-0.5">{ev.description}</p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-center">
                          {renderEventActionButtons(ev, true)}
                          <button
                            type="button"
                            onClick={() => openEvent(ev)}
                            className="px-3 py-1.5 text-slate-600 hover:bg-slate-200 rounded-xl text-xs font-semibold border border-slate-200 transition-colors"
                          >
                            Chi tiết
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right 1 col: Upcoming Events & quick Links */}
          <div className="space-y-6">
            <div className="bg-white rounded-3xl border border-slate-200/80 p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-brand-600" />
                  Sự kiện sắp tới
                </h3>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700">
                  {upcomingEvents.length}
                </span>
              </div>

              {upcomingEvents.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 font-medium">
                  Không có sự kiện hoặc hạn nộp nào sắp tới.
                </div>
              ) : (
                <div className="space-y-3">
                  {upcomingEvents.map((ev) => {
                    const cfg = EVENT_CONFIG[ev.event_type] || EVENT_CONFIG.COURSE_EVENT;
                    const IconComp = cfg.icon;
                    const start = new Date(ev.start_time);
                    const timeFormatted = `${String(start.getHours()).padStart(2, '0')}:${String(
                      start.getMinutes()
                    ).padStart(2, '0')}, ${start.getDate()}/${start.getMonth() + 1}`;

                    return (
                      <div
                        key={ev.id}
                        onClick={() => openEvent(ev)}
                        className={`p-3 rounded-2xl border transition-ui cursor-pointer hover:shadow-sm ${cfg.bg} ${cfg.border}`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className={`text-xs font-bold px-2 py-0.5 rounded-md ${cfg.badge}`}>
                            {cfg.label}
                          </span>
                          <span className="text-xs font-bold text-slate-500">{timeFormatted}</span>
                        </div>
                        <h4 className="text-xs font-bold text-slate-900 line-clamp-1">{ev.title}</h4>
                        {ev.course_title && (
                          <p className="text-xs text-slate-500 mt-1 line-clamp-1">{ev.course_title}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 1. EVENT DETAIL MODAL */}
      {/* ========================================================================= */}
      {activeEvent && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5 animate-pop duration-150">
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                    EVENT_CONFIG[activeEvent.event_type]?.bg
                  } border ${EVENT_CONFIG[activeEvent.event_type]?.border}`}
                >
                  {React.createElement(EVENT_CONFIG[activeEvent.event_type]?.icon || CalendarIcon, {
                    className: `w-6 h-6 ${EVENT_CONFIG[activeEvent.event_type]?.text}`,
                  })}
                </div>
                <div>
                  <span
                    className={`inline-block text-xs font-bold px-2.5 py-0.5 rounded-full ${
                      EVENT_CONFIG[activeEvent.event_type]?.badge
                    } mb-1`}
                  >
                    {EVENT_CONFIG[activeEvent.event_type]?.label}
                  </span>
                  <h3 className="text-base font-bold text-slate-900 leading-snug">{activeEvent.title}</h3>
                </div>
              </div>
              <button
                onClick={() => setActiveEvent(null)}
                className="text-slate-500 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Info rows */}
            <div className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-100 text-xs text-slate-600">
              {activeEvent.course_title && (
                <div className="flex justify-between items-center py-1 border-b border-slate-200/60">
                  <span className="font-semibold text-slate-500">Khóa học:</span>
                  <span className="font-bold text-slate-800 text-right">{activeEvent.course_title}</span>
                </div>
              )}

              <div className="flex justify-between items-center py-1 border-b border-slate-200/60">
                <span className="font-semibold text-slate-500">Bắt đầu:</span>
                <span className="font-bold text-slate-800">
                  {new Date(activeEvent.start_time).toLocaleString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                  })}
                </span>
              </div>

              <div className="flex justify-between items-center py-1">
                <span className="font-semibold text-slate-500">Kết thúc / hạn nộp:</span>
                <span className="font-bold text-slate-800">
                  {new Date(activeEvent.end_time).toLocaleString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                  })}
                </span>
              </div>

              {activeEvent.metadata?.assignment_id && !isInstructorOrAdmin && (
                <div className="flex justify-between items-center py-1 border-t border-slate-200/60 pt-2">
                  <span className="font-semibold text-slate-500">Trạng thái nộp bài:</span>
                  {activeEvent.metadata?.is_submitted || (activeEvent.metadata?.submission_status && activeEvent.metadata?.submission_status !== 'NOT_SUBMITTED') ? (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800 border border-blue-200 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-blue-600" />
                      Đã nộp bài
                      {activeEvent.metadata?.score !== null && activeEvent.metadata?.score !== undefined && ` • Điểm: ${activeEvent.metadata.score}đ`}
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
                      Chưa nộp bài
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Description */}
            {activeEvent.description && (
              <div className="space-y-1">
                <p className="text-xs font-bold text-slate-500">Mô tả chi tiết</p>
                <p className="text-xs text-slate-700 bg-slate-50/60 p-3 rounded-xl border border-slate-100 leading-relaxed whitespace-pre-line">
                  {activeEvent.description}
                </p>
              </div>
            )}

            {/* Quick Action Navigation Card & buttons */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between pt-3 gap-3 border-t border-slate-100">
              {isInstructorOrAdmin && !activeEvent.is_deadline ? (
                <button
                  onClick={() => handleDeleteEvent(activeEvent.id)}
                  className="px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 rounded-xl border border-rose-200 transition-colors flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-4 h-4" />
                  Xóa sự kiện
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center justify-end gap-2.5">
                {renderEventActionButtons(activeEvent)}
                <button
                  onClick={() => setActiveEvent(null)}
                  className="px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {meetingEvent && <ClassMeetingModal session={meetingEvent} onClose={() => setMeetingEvent(null)} />}
      {rollEvent && <AttendanceRollModal session={rollEvent} onClose={() => setRollEvent(null)} />}

      {/* ========================================================================= */}
      {/* 2. CREATE EVENT MODAL (INSTRUCTOR / ADMIN) */}
      {/* ========================================================================= */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5 animate-pop duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-200">
                  <CalendarIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Tạo lịch học / sự kiện mới</h3>
                  <p className="text-xs text-slate-500">Thêm buổi học trực tuyến hoặc lịch hẹn cho học viên</p>
                </div>
              </div>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-slate-500 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {actionError && (
              <div className="p-3.5 bg-rose-50 text-rose-700 text-xs font-semibold rounded-2xl border border-rose-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                {actionError}
              </div>
            )}

            <form onSubmit={handleCreateEvent} className="space-y-4 text-xs">
              {/* Select Course */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Khóa học áp dụng *</label>
                <select
                  value={newEventCourseId}
                  onChange={(e) => setNewEventCourseId(e.target.value)}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs font-semibold"
                >
                  <option value="" disabled>
                    -- Chọn khóa học --
                  </option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>

              {/* Event Type & title */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-1">
                  <label className="block font-bold text-slate-700 mb-1.5">Loại sự kiện *</label>
                  <select
                    value={newEventType}
                    onChange={(e) => setNewEventType(e.target.value as CalendarEventType)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs font-semibold"
                  >
                    <option value="CLASS_SESSION">Lớp học trực tuyến</option>
                    <option value="COURSE_EVENT">Sự kiện chung</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1.5">Tiêu đề sự kiện *</label>
                  <input
                    type="text"
                    required
                    placeholder="VD: Buổi 01: Giới thiệu môn học & đồ án"
                    value={newEventTitle}
                    onChange={(e) => setNewEventTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs"
                  />
                </div>
              </div>

              {/* Start and End Time */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Thời gian bắt đầu *</label>
                  <input
                    type="datetime-local"
                    required
                    value={newEventStart}
                    onChange={(e) => setNewEventStart(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Thời gian kết thúc *</label>
                  <input
                    type="datetime-local"
                    required
                    value={newEventEnd}
                    onChange={(e) => setNewEventEnd(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs"
                  />
                </div>
              </div>

              {/* Meeting URL */}
              {newEventType === 'CLASS_SESSION' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block font-bold text-slate-700">
                      Link phòng học trực tuyến (Jitsi Meet / google Meet / zoom)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const roomCode = `LMS-${(newEventCourseId || 'online').slice(0, 6)}-${Math.floor(1000 + Math.random() * 9000)}`;
                        setNewEventMeetingUrl(`https://meet.jit.si/${roomCode}`);
                      }}
                      className="text-xs font-bold text-brand-600 hover:text-brand-700 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3 text-amber-500" />
                      Tự động tạo link phòng học Jitsi
                    </button>
                  </div>
                  <input
                    type="url"
                    placeholder="VD: https://meet.jit.si/LMS_Class_2026 hoặc link Google Meet / zoom"
                    value={newEventMeetingUrl}
                    onChange={(e) => setNewEventMeetingUrl(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs font-mono"
                  />
                </div>
              )}

              {/* Description */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Ghi chú / nội dung chuẩn bị</label>
                <textarea
                  rows={3}
                  placeholder="Yêu cầu sinh viên chuẩn bị tài liệu hoặc cài đặt môi trường trước buổi học..."
                  value={newEventDesc}
                  onChange={(e) => setNewEventDesc(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs"
                />
              </div>

              {/* Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-bold text-xs"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold text-xs shadow-md shadow-brand-500/20 transition-ui disabled:opacity-50"
                >
                  {creating ? 'Đang tạo...' : 'Xác nhận tạo lịch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
