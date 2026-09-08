'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { fetchApi } from '../lib/api';
import { useAuth } from '../lib/auth-context';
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
} from 'lucide-react';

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

export default function CalendarView({ courseId, canManage }: CalendarViewProps) {
  const { user } = useAuth();
  const isInstructorOrAdmin = user?.role === 'INSTRUCTOR' || user?.role === 'ADMIN' || canManage;

  const today = new Date();
  const [currentYear, setCurrentYear] = useState<number>(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState<number>(today.getMonth() + 1); // 1-indexed

  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [courses, setCourses] = useState<{ id: string; title: string }[]>([]);
  const [selectedCourseFilter, setSelectedCourseFilter] = useState<string>(courseId || 'ALL');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState<boolean>(true);

  // Selected event for detail modal
  const [activeEvent, setActiveEvent] = useState<CalendarEventItem | null>(null);

  // Create event modal state
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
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
      q.set('month', String(currentMonth));
      q.set('year', String(currentYear));
      if (courseId) {
        q.set('course_id', courseId);
      } else if (selectedCourseFilter !== 'ALL') {
        q.set('course_id', selectedCourseFilter);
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

  // Ensure courses list is always populated for event creation
  useEffect(() => {
    const fetchCoursesList = async () => {
      try {
        const res = await fetchApi('/courses');
        if (res.success && res.data?.courses && res.data.courses.length > 0) {
          setCourses(res.data.courses);
          if (!newEventCourseId) {
            setNewEventCourseId(res.data.courses[0].id);
          }
        }
      } catch (e) {
        // Silent catch
      }
    };
    fetchCoursesList();
  }, []);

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
  };

  // Build calendar matrix (Monday to Sunday)
  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(currentYear, currentMonth - 1, 1);
    const lastDayOfMonth = new Date(currentYear, currentMonth, 0);

    // In JS, getDay() returns 0 for Sunday, 1 for Monday...
    // We want Monday = 0, Sunday = 6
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
        dateString: date.toISOString().split('T')[0],
      });
    }

    // Current month days
    for (let d = 1; d <= totalDaysInMonth; d++) {
      const date = new Date(currentYear, currentMonth - 1, d);
      days.push({
        date,
        isCurrentMonth: true,
        dayNumber: d,
        dateString: date.toISOString().split('T')[0],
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
        dateString: date.toISOString().split('T')[0],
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
      const d = new Date(ev.start_time);
      // Format local YYYY-MM-DD
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const key = `${y}-${m}-${day}`;
      if (!map[key]) map[key] = [];
      map[key].push(ev);
    }
    return map;
  }, [filteredEvents]);

  // Upcoming events in the next 14 days
  const upcomingEvents = useMemo(() => {
    const now = new Date().getTime();
    return [...filteredEvents]
      .filter((e) => new Date(e.end_time || e.start_time).getTime() >= now)
      .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
      .slice(0, 5);
  }, [filteredEvents]);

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
    if (!confirm('Bạn có chắc chắn muốn xóa sự kiện này khỏi lịch học?')) return;
    try {
      const res = await fetchApi(`/calendar/events/${eventId}`, { method: 'DELETE' });
      if (res.success) {
        setActiveEvent(null);
        loadEvents();
      }
    } catch (err: any) {
      alert(err.message || 'Không thể xóa sự kiện.');
    }
  };

  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  return (
    <div className="space-y-6">
      {/* Calendar Top Toolbar */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-5 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        {/* Left: Month / Year switcher & Today */}
        <div className="flex items-center gap-3">
          <div className="flex items-center bg-slate-100 p-1 rounded-2xl border border-slate-200">
            <button
              onClick={handlePrevMonth}
              aria-label="Tháng trước"
              className="p-2 hover:bg-white rounded-xl text-slate-700 transition-colors shadow-sm"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <span className="px-4 text-sm font-black text-slate-800 tracking-wide">
              Tháng {currentMonth} / {currentYear}
            </span>
            <button
              onClick={handleNextMonth}
              aria-label="Tháng sau"
              className="p-2 hover:bg-white rounded-xl text-slate-700 transition-colors shadow-sm"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          <button
            onClick={handleToday}
            className="px-3.5 py-2 text-xs font-bold text-brand-700 bg-brand-50 hover:bg-brand-100 rounded-xl border border-brand-200 transition-colors"
          >
            Hôm nay
          </button>
        </div>

        {/* Right: Filters & Action Button */}
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {/* Course filter if not locked */}
          {!courseId && courses.length > 0 && (
            <div className="flex items-center gap-1.5 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200 text-xs">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={selectedCourseFilter}
                onChange={(e) => setSelectedCourseFilter(e.target.value)}
                className="bg-transparent border-none text-slate-700 font-semibold focus:outline-none cursor-pointer pr-1"
              >
                <option value="ALL">Tất cả khóa học</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title.length > 28 ? c.title.substring(0, 28) + '...' : c.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Event type filter */}
          <div className="flex items-center gap-1.5 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200 text-xs">
            <select
              value={selectedTypeFilter}
              onChange={(e) => setSelectedTypeFilter(e.target.value)}
              className="bg-transparent border-none text-slate-700 font-semibold focus:outline-none cursor-pointer pr-1"
            >
              <option value="ALL">Tất cả loại sự kiện</option>
              <option value="CLASS_SESSION">🟣 Lớp học trực tuyến</option>
              <option value="ASSIGNMENT_DEADLINE">🟠 Hạn nộp bài tập</option>
              <option value="QUIZ_DEADLINE">🔴 Hạn làm Quiz</option>
              <option value="COURSE_EVENT">🔵 Sự kiện chung</option>
            </select>
          </div>

          {/* Instructor / Admin Add Event button */}
          {isInstructorOrAdmin && (
            <button
              onClick={() => {
                setShowCreateModal(true);
                setActionError(null);
              }}
              className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-xl shadow-md shadow-brand-500/20 transition-all flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Tạo Lịch Học / Sự Kiện
            </button>
          )}
        </div>
      </div>

      {/* Main Calendar Viewport with Sidebar Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Left 3 cols: Calendar Grid */}
        <div className="lg:col-span-3 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 overflow-hidden">
          {/* Weekday headers */}
          <div className="grid grid-cols-7 gap-2 pb-3 mb-2 border-b border-slate-100 text-center">
            {WEEKDAYS.map((wd, idx) => (
              <div
                key={wd}
                className={`text-xs font-bold uppercase tracking-wider ${
                  idx >= 5 ? 'text-amber-600' : 'text-slate-500'
                }`}
              >
                {wd}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          {loading ? (
            <div className="py-32 flex flex-col items-center justify-center text-slate-400 gap-2">
              <div className="w-8 h-8 border-2 border-brand-600 border-t-transparent rounded-full animate-spin" />
              <span className="text-xs font-semibold">Đang cập nhật lịch học...</span>
            </div>
          ) : (
            <div className="grid grid-cols-7 gap-2">
              {calendarDays.map((dayObj, index) => {
                const dayEvents = eventsByDay[dayObj.dateString] || [];
                const isToday = dayObj.dateString === todayStr;

                return (
                  <div
                    key={index}
                    className={`min-h-[105px] sm:min-h-[120px] p-2 rounded-2xl border transition-all flex flex-col justify-between ${
                      dayObj.isCurrentMonth
                        ? isToday
                          ? 'bg-brand-50/40 border-brand-400 shadow-sm ring-1 ring-brand-300'
                          : 'bg-white border-slate-100 hover:border-slate-300 hover:bg-slate-50/50'
                        : 'bg-slate-50/40 border-slate-100/60 opacity-45'
                    }`}
                  >
                    {/* Day number */}
                    <div className="flex items-center justify-between mb-1">
                      <span
                        className={`text-xs font-black inline-flex items-center justify-center w-6 h-6 rounded-lg ${
                          isToday
                            ? 'bg-brand-600 text-white shadow-sm shadow-brand-500/30'
                            : dayObj.isCurrentMonth
                            ? 'text-slate-700'
                            : 'text-slate-400'
                        }`}
                      >
                        {dayObj.dayNumber}
                      </span>

                      {dayEvents.length > 0 && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          {dayEvents.length}
                        </span>
                      )}
                    </div>

                    {/* Event Badges */}
                    <div className="space-y-1 overflow-hidden flex-1 flex flex-col justify-start">
                      {dayEvents.slice(0, 2).map((ev) => {
                        const cfg = EVENT_CONFIG[ev.event_type] || EVENT_CONFIG.COURSE_EVENT;
                        const IconComponent = cfg.icon;

                        return (
                          <button
                            key={ev.id}
                            onClick={() => setActiveEvent(ev)}
                            className={`w-full text-left px-2 py-1 rounded-lg border text-[11px] font-bold transition-all truncate flex items-center gap-1.5 ${cfg.bg} ${cfg.text} ${cfg.border} shadow-2xs`}
                            title={ev.title}
                          >
                            <IconComponent className="w-3 h-3 flex-shrink-0" />
                            <span className="truncate">{ev.title}</span>
                          </button>
                        );
                      })}

                      {dayEvents.length > 2 && (
                        <button
                          onClick={() => setActiveEvent(dayEvents[2])}
                          className="text-left text-[10px] font-bold text-slate-500 hover:text-brand-600 px-1"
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

        {/* Right 1 col: Upcoming Events & Quick Links */}
        <div className="space-y-6">
          <div className="bg-white rounded-3xl border border-slate-200/80 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-black text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <Clock className="w-4 h-4 text-brand-600" />
                Sự Kiện Sắp Tới
              </h3>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700">
                {upcomingEvents.length}
              </span>
            </div>

            {upcomingEvents.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400 font-medium">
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
                      onClick={() => setActiveEvent(ev)}
                      className={`p-3 rounded-2xl border transition-all cursor-pointer hover:shadow-sm ${cfg.bg} ${cfg.border}`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${cfg.badge}`}>
                          {cfg.label}
                        </span>
                        <span className="text-[11px] font-bold text-slate-500">{timeFormatted}</span>
                      </div>
                      <h4 className="text-xs font-bold text-slate-900 line-clamp-1">{ev.title}</h4>
                      {ev.course_title && (
                        <p className="text-[10px] text-slate-500 mt-1 line-clamp-1">{ev.course_title}</p>
                      )}

                      <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-slate-200/50 text-[11px] font-bold">
                        <span className="text-slate-400">Hoạt động khóa học</span>
                        <span className={`flex items-center gap-1 ${cfg.text} hover:underline`}>
                          Mở chi tiết & làm bài →
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Collaborative Classroom Card */}
          <div className="bg-gradient-to-br from-indigo-900 via-indigo-800 to-purple-900 rounded-3xl p-5 text-white shadow-lg shadow-indigo-950/20 space-y-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 backdrop-blur-md flex items-center justify-center border border-white/20">
              <Video className="w-5 h-5 text-indigo-200" />
            </div>
            <h4 className="text-sm font-black">Lớp Học Trực Tuyến Tương Tác</h4>
            <p className="text-xs text-indigo-200 leading-relaxed">
              Tích hợp phòng học video tương tác Jitsi Meet trực tiếp từ lịch học, kèm bảng trắng cộng tác và điểm danh tự động.
            </p>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 1. EVENT DETAIL MODAL */}
      {/* ========================================================================= */}
      {activeEvent && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5 animate-in fade-in zoom-in duration-150">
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
                    className={`inline-block text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                      EVENT_CONFIG[activeEvent.event_type]?.badge
                    } mb-1`}
                  >
                    {EVENT_CONFIG[activeEvent.event_type]?.label}
                  </span>
                  <h3 className="text-base font-black text-slate-900 leading-snug">{activeEvent.title}</h3>
                </div>
              </div>
              <button
                onClick={() => setActiveEvent(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100 transition-colors"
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
                <span className="font-semibold text-slate-500">Kết thúc / Hạn nộp:</span>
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
            </div>

            {/* Description */}
            {activeEvent.description && (
              <div className="space-y-1">
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Mô tả chi tiết</p>
                <p className="text-xs text-slate-700 bg-slate-50/60 p-3 rounded-xl border border-slate-100 leading-relaxed whitespace-pre-line">
                  {activeEvent.description}
                </p>
              </div>
            )}

            {/* Quick Action Navigation Card & Buttons */}
            {(() => {
              const titleLower = (activeEvent.title || '').toLowerCase();
              const isQuiz =
                activeEvent.event_type === 'QUIZ_DEADLINE' ||
                Boolean(activeEvent.quiz_id) ||
                Boolean(activeEvent.metadata?.quiz_id) ||
                titleLower.includes('quiz') ||
                titleLower.includes('trắc nghiệm') ||
                titleLower.includes('kiểm tra');

              const isAssignment =
                activeEvent.event_type === 'ASSIGNMENT_DEADLINE' ||
                Boolean(activeEvent.assignment_id) ||
                Boolean(activeEvent.metadata?.assignment_id) ||
                titleLower.includes('bài tập') ||
                titleLower.includes('hạn nộp') ||
                titleLower.includes('nộp bài');

              const isClassSession =
                activeEvent.event_type === 'CLASS_SESSION' ||
                titleLower.includes('lớp học') ||
                titleLower.includes('buổi học');

              const quizId = activeEvent.quiz_id || activeEvent.metadata?.quiz_id;
              const assignmentId = activeEvent.assignment_id || activeEvent.metadata?.assignment_id;
              const meetingUrl = activeEvent.meeting_url || activeEvent.metadata?.meeting_url;
              const courseId = activeEvent.course_id;

              return (
                <>
                  {/* Action Banner inside modal */}
                  <div className="p-4 rounded-2xl bg-gradient-to-r from-slate-50 to-brand-50/40 border border-slate-200 flex items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                        <ExternalLink className="w-4 h-4 text-brand-600" />
                        Chuyển nhanh đến hoạt động này
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {isQuiz
                          ? 'Bấm nút để mở đề kiểm tra trắc nghiệm của khóa học'
                          : isAssignment
                          ? 'Bấm nút để mở trang nộp bài tập và xem yêu cầu chi tiết'
                          : isClassSession && meetingUrl
                          ? 'Bấm nút để tham gia lớp học trực tuyến'
                          : 'Bấm nút để đi đến trang quản lý khóa học tương ứng'}
                      </p>
                    </div>

                    {isQuiz && (
                      <a
                        href={quizId ? `/courses/${courseId}/quiz/${quizId}` : `/courses/${courseId}?tab=quizzes`}
                        className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-md shadow-rose-500/20 transition-all flex items-center gap-1.5 shrink-0"
                      >
                        <HelpCircle className="w-4 h-4" />
                        Làm Quiz Ngay
                      </a>
                    )}

                    {isAssignment && (
                      <a
                        href={`/courses/${courseId}?tab=assignments${
                          assignmentId ? `&action=submit&assignmentId=${assignmentId}` : ''
                        }`}
                        className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-500/20 transition-all flex items-center gap-1.5 shrink-0"
                      >
                        <FileCheck className="w-4 h-4" />
                        Nộp Bài Ngay
                      </a>
                    )}

                    {isClassSession && meetingUrl && (
                      <a
                        href={meetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-4 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-md shadow-purple-500/20 transition-all flex items-center gap-1.5 shrink-0"
                      >
                        <Video className="w-4 h-4" />
                        Vào Lớp Ngay
                      </a>
                    )}

                    {!isQuiz && !isAssignment && (!isClassSession || !meetingUrl) && courseId && (
                      <a
                        href={`/courses/${courseId}`}
                        className="px-4 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-bold shadow-md shadow-brand-500/20 transition-all flex items-center gap-1.5 shrink-0"
                      >
                        Vào Khóa Học
                      </a>
                    )}
                  </div>

                  {/* Modal Footer Actions */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between pt-3 gap-3 border-t border-slate-100">
                    {/* Delete button if instructor/admin & not auto-generated deadline */}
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

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {courseId && (
                        <a
                          href={`/courses/${courseId}`}
                          className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5"
                        >
                          Trang Khóa Học
                        </a>
                      )}

                      {isQuiz && (
                        <a
                          href={quizId ? `/courses/${courseId}/quiz/${quizId}` : `/courses/${courseId}?tab=quizzes`}
                          className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-md shadow-rose-500/20 transition-all flex items-center gap-1.5"
                        >
                          <HelpCircle className="w-4 h-4" />
                          Làm Bài Kiểm Tra
                        </a>
                      )}

                      {isAssignment && (
                        <a
                          href={`/courses/${courseId}?tab=assignments${
                            assignmentId ? `&action=submit&assignmentId=${assignmentId}` : ''
                          }`}
                          className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-md shadow-emerald-500/20 transition-all flex items-center gap-1.5"
                        >
                          <FileCheck className="w-4 h-4" />
                          Nộp Bài Ngay
                        </a>
                      )}

                      {meetingUrl && (
                        <a
                          href={meetingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-4 py-2.5 bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold rounded-xl shadow-md shadow-purple-500/20 transition-all flex items-center gap-1.5"
                        >
                          <Video className="w-4 h-4" />
                          Vào Học Trực Tuyến
                        </a>
                      )}

                      <button
                        onClick={() => setActiveEvent(null)}
                        className="px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
                      >
                        Đóng
                      </button>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. CREATE EVENT MODAL (INSTRUCTOR / ADMIN) */}
      {/* ========================================================================= */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5 animate-in fade-in zoom-in duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center border border-brand-200">
                  <CalendarIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">Tạo Lịch Học / Sự Kiện Mới</h3>
                  <p className="text-xs text-slate-500">Thêm buổi học trực tuyến hoặc lịch hẹn cho học viên</p>
                </div>
              </div>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100"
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

              {/* Event Type & Title */}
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
                    placeholder="VD: Buổi 01: Giới thiệu môn học & Đồ án"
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
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    Link phòng học trực tuyến (Jitsi Meet / Google Meet / Zoom)
                  </label>
                  <input
                    type="url"
                    placeholder="VD: https://meet.jit.si/LMS_Class_2026"
                    value={newEventMeetingUrl}
                    onChange={(e) => setNewEventMeetingUrl(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 text-xs font-mono"
                  />
                </div>
              )}

              {/* Description */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Ghi chú / Nội dung chuẩn bị</label>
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
                  className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold text-xs shadow-md shadow-brand-500/20 transition-all disabled:opacity-50"
                >
                  {creating ? 'Đang tạo...' : 'Xác Nhận Tạo Lịch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
